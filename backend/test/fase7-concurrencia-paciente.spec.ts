import * as assert from 'node:assert/strict';
import { BadRequestException } from '@nestjs/common';
import { DiaSemana, EstadoCita, EstadoPaquete } from '@prisma/client';
import { CitasService } from '../src/modulos/citas/citas.service';

async function ejecutarSuiteConcurrenciaPacienteFase7() {
  console.log('=========================================================================');
  console.log(' EJECUTANDO SUITE DE PRUEBAS — FASE 7 BLOQUE 3: CONCURRENCIA PACIENTE (6 TESTS)');
  console.log('=========================================================================\n');

  let pruebasPasadas = 0;

  const crearEntornoConcurrencia = () => {
    const estado = {
      citas: [] as any[],
      llavesAdquiridas: [] as string[][],
    };

    const prismaMock: any = {
      $transaction: async (fn: any) => {
        const snapshotLock: string[] = [];
        const tx: any = {
          ...prismaMock,
          $executeRawUnsafe: async (_sql: string, llave: string) => {
            snapshotLock.push(llave);
            return 1;
          },
        };
        const res = await fn(tx);
        estado.llavesAdquiridas.push(snapshotLock);
        return res;
      },
      psicologo: {
        findUnique: async (args: any) => ({
          id: args.where.id,
          dni: '40000001',
          nombres: 'Psicologo',
          apellidos: args.where.id,
          estaActivo: true,
        }),
      },
      paciente: {
        findUnique: async (args: any) => ({
          id: args.where.id,
          dni: '70000001',
          nombres: 'Paciente',
          apellidos: args.where.id,
          estaActivo: true,
          citas: [],
        }),
      },
      feriado: {
        findFirst: async () => null,
      },
      configuracionHorario: {
        findUnique: async () => ({
          diaSemana: DiaSemana.LUNES,
          activo: true,
          horaInicio: '09:00',
          horaFin: '18:00',
          tieneRefrigerio: true,
          horaInicioRefrigerio: '13:00',
          horaFinRefrigerio: '14:00',
        }),
      },
      disponibilidadPsicologo: {
        findFirst: async (args: any) => ({
          psicologoId: args.where.psicologoId,
          diaSemana: DiaSemana.LUNES,
          horaInicio: '09:00',
          horaFin: '18:00',
          estaActivo: true,
        }),
      },
      paquetePaciente: {
        findUnique: async (args: any) => ({
          id: args.where.id,
          pacienteId: args.where.id.startsWith('paq-pac-1') ? 'pac-01' : 'pac-02',
          psicologoId: null,
          estado: EstadoPaquete.ACTIVO,
          sesionesRestantes: 4,
          sesionesTotales: 4,
          sesionesConsumidas: 0,
        }),
        update: async (args: any) => ({ id: args.where.id, ...args.data }),
      },
      cita: {
        findUnique: async (args: any) => {
          return estado.citas.find((c) => c.id === args.where.id) || null;
        },
        findFirst: async (args: any) => {
          // Simular latencia real de I/O en PostgreSQL para exponer condiciones de carrera TOCTOU
          await new Promise((r) => setTimeout(r, 25));
          const idExcluir = args?.where?.id?.not;
          const ltFin = args?.where?.AND?.[0]?.fechaHoraInicio?.lt;
          const gtInicio = args?.where?.AND?.[1]?.fechaHoraFin?.gt;

          if (args?.where?.psicologoId) {
            return (
              estado.citas.find(
                (c) =>
                  c.id !== idExcluir &&
                  c.psicologoId === args.where.psicologoId &&
                  c.estado !== EstadoCita.CANCELADA &&
                  c.estado !== EstadoCita.REPROGRAMADA &&
                  c.fechaHoraInicio < ltFin &&
                  c.fechaHoraFin > gtInicio,
              ) || null
            );
          }

          if (args?.where?.pacienteId) {
            return (
              estado.citas.find(
                (c) =>
                  c.id !== idExcluir &&
                  c.pacienteId === args.where.pacienteId &&
                  c.estado !== EstadoCita.CANCELADA &&
                  c.estado !== EstadoCita.REPROGRAMADA &&
                  c.fechaHoraInicio < ltFin &&
                  c.fechaHoraFin > gtInicio,
              ) || null
            );
          }

          return null;
        },
        create: async (args: any) => {
          await new Promise((r) => setTimeout(r, 10));
          const nueva = { ...args.data };
          estado.citas.push(nueva);
          return nueva;
        },
        update: async (args: any) => {
          await new Promise((r) => setTimeout(r, 10));
          const idx = estado.citas.findIndex((c) => c.id === args.where.id);
          if (idx < 0) throw new Error('Cita no encontrada');
          estado.citas[idx] = { ...estado.citas[idx], ...args.data };
          return estado.citas[idx];
        },
      },
    };

    const mlMock: any = {
      predecirInasistencia: () => ({
        probabilidad: 0.15,
        nivelRiesgo: 'BAJO',
        factoresClave: [],
      }),
    };
    const notifMock: any = {
      enviarConfirmacion: async () => {},
      enviarConfirmacionObligatoria: async () => {},
    };

    return {
      estado,
      citasService: new CitasService(prismaMock, mlMock, notifMock),
    };
  };

  // 1. Mismo paciente envía dos solicitudes simultáneas para el mismo horario con PSICÓLOGOS DISTINTOS
  {
    const { estado, citasService } = crearEntornoConcurrencia();
    // 2027-06-14 es Lunes (10:00 a 10:50 Lima)
    const resultados = await Promise.allSettled([
      citasService.crear({
        pacienteId: 'pac-01',
        psicologoId: 'psi-A',
        paquetePacienteId: 'paq-pac-1A',
        fechaHoraInicio: '2027-06-14T10:00:00',
        fechaHoraFin: '2027-06-14T10:50:00',
        motivoConsulta: 'Reserva simultánea del mismo paciente con Psicólogo A',
      }),
      citasService.crear({
        pacienteId: 'pac-01',
        psicologoId: 'psi-B',
        paquetePacienteId: 'paq-pac-1B',
        fechaHoraInicio: '2027-06-14T10:00:00',
        fechaHoraFin: '2027-06-14T10:50:00',
        motivoConsulta: 'Reserva simultánea del mismo paciente con Psicólogo B',
      }),
    ]);

    const exitosas = resultados.filter((r) => r.status === 'fulfilled');
    const rechazadas = resultados.filter((r): r is PromiseRejectedResult => r.status === 'rejected');

    assert.equal(exitosas.length, 1, 'Solo 1 reserva del mismo paciente debe confirmarse');
    assert.equal(rechazadas.length, 1, 'La segunda reserva simultánea del mismo paciente debe rechazarse');
    assert.ok(rechazadas[0].reason instanceof BadRequestException);
    assert.match(String(rechazadas[0].reason.message), /El paciente ya tiene una cita en ese horario/);
    assert.equal(estado.citas.length, 1);
    pruebasPasadas++;
    console.log('✓ [PASS 01/06] Mismo paciente con psicólogos distintos en simultáneo: 1 éxito y 1 rechazo por cruce de paciente');
  }

  // 2. Mismo psicólogo con pacientes distintos en simultáneo mantiene protección
  {
    const { estado, citasService } = crearEntornoConcurrencia();
    const resultados = await Promise.allSettled([
      citasService.crear({
        pacienteId: 'pac-01',
        psicologoId: 'psi-A',
        paquetePacienteId: 'paq-pac-1A',
        fechaHoraInicio: '2027-06-14T11:00:00',
        fechaHoraFin: '2027-06-14T11:50:00',
        motivoConsulta: 'Paciente 1 con Psicólogo A',
      }),
      citasService.crear({
        pacienteId: 'pac-02',
        psicologoId: 'psi-A',
        paquetePacienteId: 'paq-pac-2A',
        fechaHoraInicio: '2027-06-14T11:00:00',
        fechaHoraFin: '2027-06-14T11:50:00',
        motivoConsulta: 'Paciente 2 con Psicólogo A',
      }),
    ]);

    const exitosas = resultados.filter((r) => r.status === 'fulfilled');
    const rechazadas = resultados.filter((r): r is PromiseRejectedResult => r.status === 'rejected');

    assert.equal(exitosas.length, 1);
    assert.equal(rechazadas.length, 1);
    assert.match(String(rechazadas[0].reason.message), /El psicólogo ya tiene una cita en ese horario/);
    assert.equal(estado.citas.length, 1);
    pruebasPasadas++;
    console.log('✓ [PASS 02/06] Mismo psicólogo con pacientes distintos en simultáneo: 1 éxito y 1 rechazo por cruce de psicólogo');
  }

  // 3. Deduplicación y ordenamiento lexicográfico de llaves de bloqueo (prevención de deadlocks)
  {
    const { estado, citasService } = crearEntornoConcurrencia();
    await citasService.crear({
      pacienteId: 'pac-01',
      psicologoId: 'psi-A',
      paquetePacienteId: 'paq-pac-1A',
      fechaHoraInicio: '2027-06-14T09:00:00',
      fechaHoraFin: '2027-06-14T09:50:00',
      motivoConsulta: 'Verificación de orden de llaves',
    });

    assert.equal(estado.llavesAdquiridas.length, 1);
    assert.deepEqual(
      estado.llavesAdquiridas[0],
      ['pac:pac-01', 'psi:psi-A'],
      'Las llaves deben adquirirse en estricto orden lexicográfico (pac:... antes de psi:...)',
    );
    pruebasPasadas++;
    console.log('✓ [PASS 03/06] Llaves de bloqueo deduplicadas y ordenadas lexicográficamente dentro de la transacción');
  }

  // 4. Reprogramación concurrente: el mismo paciente reprograma dos citas con psicólogos distintos hacia el mismo horario
  {
    const { estado, citasService } = crearEntornoConcurrencia();
    estado.citas.push(
      {
        id: 'cita-rep-1',
        pacienteId: 'pac-01',
        psicologoId: 'psi-A',
        fechaHoraInicio: new Date('2027-06-14T09:00:00.000-05:00'),
        fechaHoraFin: new Date('2027-06-14T09:50:00.000-05:00'),
        estado: EstadoCita.PROGRAMADA,
      },
      {
        id: 'cita-rep-2',
        pacienteId: 'pac-01',
        psicologoId: 'psi-B',
        fechaHoraInicio: new Date('2027-06-14T11:00:00.000-05:00'),
        fechaHoraFin: new Date('2027-06-14T11:50:00.000-05:00'),
        estado: EstadoCita.PROGRAMADA,
      },
    );

    const resultadosReprog = await Promise.allSettled([
      citasService.reprogramar('cita-rep-1', {
        nuevaFechaHoraInicio: '2027-06-14T15:00:00',
        nuevaFechaHoraFin: '2027-06-14T15:50:00',
        motivoReprogramacion: 'Mover cita 1 a las 15:00',
      }),
      citasService.reprogramar('cita-rep-2', {
        nuevaFechaHoraInicio: '2027-06-14T15:00:00',
        nuevaFechaHoraFin: '2027-06-14T15:50:00',
        motivoReprogramacion: 'Mover cita 2 a las 15:00',
      }),
    ]);

    const exitosas = resultadosReprog.filter((r) => r.status === 'fulfilled');
    const rechazadas = resultadosReprog.filter((r): r is PromiseRejectedResult => r.status === 'rejected');

    assert.equal(exitosas.length, 1);
    assert.equal(rechazadas.length, 1);
    assert.match(String(rechazadas[0].reason.message), /El paciente ya tiene una cita en ese horario/);
    pruebasPasadas++;
    console.log('✓ [PASS 04/06] Reprogramaciones simultáneas del mismo paciente hacia el mismo horario: 1 éxito y 1 rechazo');
  }

  // 5. Reprogramación con psicólogo origen y destino incluye y deduplica ambas llaves de psicólogo + paciente
  {
    const { estado, citasService } = crearEntornoConcurrencia();
    estado.citas.push({
      id: 'cita-rep-origen-destino',
      pacienteId: 'pac-01',
      psicologoId: 'psi-origen',
      fechaHoraInicio: new Date('2027-06-14T09:00:00.000-05:00'),
      fechaHoraFin: new Date('2027-06-14T09:50:00.000-05:00'),
      estado: EstadoCita.PROGRAMADA,
    });

    await citasService.reprogramar('cita-rep-origen-destino', {
      nuevaFechaHoraInicio: '2027-06-14T16:00:00',
      nuevaFechaHoraFin: '2027-06-14T16:50:00',
      nuevoPsicologoId: 'psi-destino',
    } as any);

    assert.deepEqual(estado.llavesAdquiridas[0], [
      'pac:pac-01',
      'psi:psi-destino',
      'psi:psi-origen',
    ]);
    pruebasPasadas++;
    console.log('✓ [PASS 05/06] Reprogramación bloquea ordenadamente paciente, psicólogo de origen y psicólogo de destino');
  }

  // 6. Reservas independientes (pacientes distintos y psicólogos distintos en el mismo horario) no se bloquean
  {
    const { estado, citasService } = crearEntornoConcurrencia();
    const resultadosIndep = await Promise.allSettled([
      citasService.crear({
        pacienteId: 'pac-01',
        psicologoId: 'psi-A',
        paquetePacienteId: 'paq-pac-1A',
        fechaHoraInicio: '2027-06-14T17:00:00',
        fechaHoraFin: '2027-06-14T17:50:00',
        motivoConsulta: 'Reserva paralela independiente 1',
      }),
      citasService.crear({
        pacienteId: 'pac-02',
        psicologoId: 'psi-B',
        paquetePacienteId: 'paq-pac-2B',
        fechaHoraInicio: '2027-06-14T17:00:00',
        fechaHoraFin: '2027-06-14T17:50:00',
        motivoConsulta: 'Reserva paralela independiente 2',
      }),
    ]);

    assert.equal(resultadosIndep[0].status, 'fulfilled');
    assert.equal(resultadosIndep[1].status, 'fulfilled');
    assert.equal(estado.citas.length, 2);
    pruebasPasadas++;
    console.log('✓ [PASS 06/06] Reservas simultáneas sin paciente ni psicólogo en común se completan en paralelo ([201, 201])');

  }

  console.log('\n=========================================================================');
  console.log(` RESULTADO BLOQUE 3 (CONCURRENCIA PACIENTE): ${pruebasPasadas}/6 PRUEBAS SUPERADAS`);
  console.log('=========================================================================');
}

ejecutarSuiteConcurrenciaPacienteFase7().catch((err) => {
  console.error('\n❌ FALLO EN LA SUITE DE CONCURRENCIA POR PACIENTE:', err);
  process.exit(1);
});
