import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { EstadoCita, Rol, TipoCita } from '@prisma/client';
import {
  PagosService,
  TARIFA_EVALUACION_SOLES,
  TARIFA_TERAPIA_INDIVIDUAL_SOLES,
} from '../src/modulos/pagos/pagos.service';
import { PagosController } from '../src/modulos/pagos/pagos.controller';
import { RegistrarPagoCitaDto } from '../src/modulos/pagos/dto/registrar-pago-cita.dto';

async function ejecutarSuitePagosIndividualesFase7() {
  console.log('=========================================================================');
  console.log(' EJECUTANDO SUITE DE PRUEBAS — FASE 7 BLOQUE 1: PAGOS INDIVIDUALES (8 TESTS)');
  console.log('=========================================================================\n');

  let pruebasPasadas = 0;

  const estado = {
    citas: new Map<string, any>([
      [
        'cita-eval-01',
        {
          id: 'cita-eval-01',
          pacienteId: 'pac-01',
          psicologoId: 'psi-01',
          paquetePacienteId: null,
          tipoCita: TipoCita.EVALUACION,
          estado: EstadoCita.PROGRAMADA,
          fechaHoraInicio: new Date('2026-11-26T10:00:00.000Z'),
          fechaHoraFin: new Date('2026-11-26T10:50:00.000Z'),
          paciente: {
            id: 'pac-01',
            dni: '71112222',
            nombres: 'Mateo',
            apellidos: 'Vargas',
            correo: 'mateo@axioma.pe',
            telefono: '987111222',
            usuarioId: 'usr-pac-secreto',
          },
          psicologo: {
            id: 'psi-01',
            dni: '41112222',
            nombres: 'Elena',
            apellidos: 'Soto',
            especialidad: 'Psicología Clínica',
            numeroColegiatura: 'C.Ps.P. 11223',
            usuarioId: 'usr-psi-secreto',
          },
        },
      ],
      [
        'cita-terapia-ind-01',
        {
          id: 'cita-terapia-ind-01',
          pacienteId: 'pac-01',
          psicologoId: 'psi-01',
          paquetePacienteId: null,
          tipoCita: TipoCita.TERAPIA,
          estado: EstadoCita.ATENDIDA,
          fechaHoraInicio: new Date('2026-11-25T15:00:00.000Z'),
          fechaHoraFin: new Date('2026-11-25T15:50:00.000Z'),
          paciente: {
            id: 'pac-01',
            dni: '71112222',
            nombres: 'Mateo',
            apellidos: 'Vargas',
            correo: 'mateo@axioma.pe',
            telefono: '987111222',
          },
          psicologo: {
            id: 'psi-01',
            dni: '41112222',
            nombres: 'Elena',
            apellidos: 'Soto',
            especialidad: 'Psicología Clínica',
            numeroColegiatura: 'C.Ps.P. 11223',
          },
        },
      ],
      [
        'cita-con-paquete-01',
        {
          id: 'cita-con-paquete-01',
          pacienteId: 'pac-01',
          psicologoId: 'psi-01',
          paquetePacienteId: 'paq-pac-01',
          tipoCita: TipoCita.TERAPIA,
          estado: EstadoCita.PROGRAMADA,
          fechaHoraInicio: new Date('2026-11-27T11:00:00.000Z'),
          fechaHoraFin: new Date('2026-11-27T11:50:00.000Z'),
          paciente: { id: 'pac-01', dni: '71112222', nombres: 'Mateo', apellidos: 'Vargas' },
          psicologo: { id: 'psi-01', dni: '41112222', nombres: 'Elena', apellidos: 'Soto' },
        },
      ],
      [
        'cita-cancelada-01',
        {
          id: 'cita-cancelada-01',
          pacienteId: 'pac-01',
          psicologoId: 'psi-01',
          paquetePacienteId: null,
          tipoCita: TipoCita.EVALUACION,
          estado: EstadoCita.CANCELADA,
          fechaHoraInicio: new Date('2026-11-28T11:00:00.000Z'),
          fechaHoraFin: new Date('2026-11-28T11:50:00.000Z'),
          paciente: { id: 'pac-01', dni: '71112222', nombres: 'Mateo', apellidos: 'Vargas' },
          psicologo: { id: 'psi-01', dni: '41112222', nombres: 'Elena', apellidos: 'Soto' },
        },
      ],
    ]),
    pagosPorCita: new Map<string, any>(),
    pagos: [] as any[],
    logsAuditoria: [] as any[],
  };

  const prismaPagosMock: any = {
    $transaction: async (fn: any) => fn(prismaPagosMock),
    $executeRawUnsafe: async () => 1,
    cita: {
      findUnique: async (args: any) => {
        await new Promise((r) => setTimeout(r, 15));
        const c = estado.citas.get(args.where.id);
        if (!c) return null;
        return {
          ...c,
          pago: estado.pagosPorCita.get(c.id) || null,
        };
      },
    },
    pago: {
      findUnique: async (args: any) => {
        if (args.where?.citaId) {
          return estado.pagosPorCita.get(args.where.citaId) || null;
        }
        return null;
      },
      create: async (args: any) => {
        // Verificar invariante XOR: paquetePacienteId XOR citaId
        const tienePaq = Boolean(args.data.paquetePacienteId);
        const tieneCita = Boolean(args.data.citaId);
        assert.notEqual(
          tienePaq,
          tieneCita,
          'Un pago debe tener exclusivamente paquetePacienteId o citaId (XOR)',
        );
        if (args.data.citaId && estado.pagosPorCita.has(args.data.citaId)) {
          const err: any = new Error('Unique constraint failed on the fields: (`cita_id`)');
          err.code = 'P2002';
          throw err;
        }
        const cita = estado.citas.get(args.data.citaId);
        const pago = {
          id: `pago-${estado.pagos.length + 1}`,
          paquetePacienteId: args.data.paquetePacienteId,
          citaId: args.data.citaId,
          monto: args.data.monto,
          metodoPago: args.data.metodoPago,
          fechaPago: new Date(),
          notas: args.data.notas,
          cita: cita
            ? {
                id: cita.id,
                tipoCita: cita.tipoCita,
                estado: cita.estado,
                fechaHoraInicio: cita.fechaHoraInicio,
                fechaHoraFin: cita.fechaHoraFin,
                paciente: {
                  id: cita.paciente.id,
                  dni: cita.paciente.dni,
                  nombres: cita.paciente.nombres,
                  apellidos: cita.paciente.apellidos,
                  correo: cita.paciente.correo,
                  telefono: cita.paciente.telefono,
                },
                psicologo: {
                  id: cita.psicologo.id,
                  dni: cita.psicologo.dni,
                  nombres: cita.psicologo.nombres,
                  apellidos: cita.psicologo.apellidos,
                  especialidad: cita.psicologo.especialidad,
                  numeroColegiatura: cita.psicologo.numeroColegiatura,
                },
              }
            : null,
        };
        estado.pagos.push(pago);
        if (pago.citaId) {
          estado.pagosPorCita.set(pago.citaId, pago);
        }
        return pago;
      },
      findMany: async () => estado.pagos,
    },
    logAuditoria: {
      create: async (args: any) => {
        const log = { id: `log-${estado.logsAuditoria.length + 1}`, ...args.data };
        estado.logsAuditoria.push(log);
        return log;
      },
    },
  };

  const pagosService = new PagosService(prismaPagosMock);
  const pagosController = new PagosController(pagosService);

  const userAdmin = { id: 'usr-adm-01', correo: 'admin@axioma.pe', rol: Rol.ADMINISTRADOR };
  const userRecep = { id: 'usr-rec-01', correo: 'recepcion@axioma.pe', rol: Rol.RECEPCIONISTA };
  const userPsico = { id: 'usr-psi-01', correo: 'psico@axioma.pe', rol: Rol.PSICOLOGO };
  const userPac = { id: 'usr-pac-01', correo: 'pac@axioma.pe', rol: Rol.PACIENTE };

  // 1. Cobro de sesión de EVALUACION fija monto en S/. 80 en backend (no confía en monto del frontend)
  const dtoConMontoManipulado = plainToInstance(RegistrarPagoCitaDto, {
    metodoPago: 'Yape / Plin',
    notas: 'Op. 998877',
    monto: 1, // Propiedad no permitida que intenta manipular la tarifa
  } as any);
  const erroresWhitelist = await validate(dtoConMontoManipulado, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  assert.ok(
    erroresWhitelist.length > 0,
    'RegistrarPagoCitaDto con forbidNonWhitelisted debe rechazar cualquier campo monto enviado por el cliente',
  );

  const resEval = await pagosController.registrarPagoCita(
    'cita-eval-01',
    { metodoPago: 'Yape / Plin', notas: 'Op. 998877' },
    userRecep,
    { socket: { remoteAddress: '192.168.1.50' }, headers: {} },
  );
  assert.equal(resEval.monto, TARIFA_EVALUACION_SOLES);
  assert.equal(resEval.monto, 80);
  assert.equal(resEval.concepto, 'EVALUACION');
  assert.equal(resEval.pago.paquetePacienteId, null);
  assert.equal(resEval.pago.citaId, 'cita-eval-01');
  pruebasPasadas++;
  console.log('✓ [PASS 01/08] Evaluación individual cobra tarifa oficial de backend (S/. 80) y rechaza manipulación de monto');

  // 2. Cobro de sesión de TERAPIA individual fija monto en S/. 70 en backend
  const resTerapiaInd = await pagosController.registrarPagoCita(
    'cita-terapia-ind-01',
    { metodoPago: 'Efectivo en recepción', notas: 'Boleta 002' },
    userAdmin,
    { socket: { remoteAddress: '10.0.0.12' }, headers: {} },
  );
  assert.equal(resTerapiaInd.monto, TARIFA_TERAPIA_INDIVIDUAL_SOLES);
  assert.equal(resTerapiaInd.monto, 70);
  assert.equal(resTerapiaInd.concepto, 'SESION_INDIVIDUAL');
  assert.equal(resTerapiaInd.pago.paquetePacienteId, null);
  assert.equal(resTerapiaInd.pago.citaId, 'cita-terapia-ind-01');
  pruebasPasadas++;
  console.log('✓ [PASS 02/08] Terapia individual cobra tarifa oficial de backend (S/. 70) con relación exclusiva a cita');

  // 3. Trazabilidad en LogAuditoria e ausencia de usuarioId / contrasenaHash en respuestas
  assert.equal(estado.logsAuditoria.length, 2);
  assert.equal(estado.logsAuditoria[0].accion, 'REGISTRAR_PAGO_CITA');
  assert.equal(estado.logsAuditoria[0].entidadAfectada, 'Pago');
  assert.equal(estado.logsAuditoria[0].ip, '192.168.1.50');
  const serializadoRespuestas = JSON.stringify({ resEval, resTerapiaInd });
  assert.equal(serializadoRespuestas.includes('usuarioId'), false);
  assert.equal(serializadoRespuestas.includes('contrasenaHash'), false);
  pruebasPasadas++;
  console.log('✓ [PASS 03/08] Cobros individuales quedan auditados en LogAuditoria con IP y sin exponer usuarioId ni contrasenaHash');

  // 4. Anti-duplicidad secuencial y concurrente (dos intentos simultáneos de cobrar la misma cita)
  await assert.rejects(
    async () =>
      pagosController.registrarPagoCita(
        'cita-eval-01',
        { metodoPago: 'Efectivo' },
        userRecep,
      ),
    (err: any) =>
      err instanceof BadRequestException &&
      String(err.message).includes('ya cuenta con un pago registrado'),
  );

  // Preparar una nueva cita individual para probar concurrencia en cobro
  estado.citas.set('cita-conc-pago-01', {
    ...estado.citas.get('cita-eval-01'),
    id: 'cita-conc-pago-01',
  });

  const resultadosCobroSimultaneo = await Promise.allSettled([
    pagosController.registrarPagoCita(
      'cita-conc-pago-01',
      { metodoPago: 'Yape' },
      userRecep,
    ),
    pagosController.registrarPagoCita(
      'cita-conc-pago-01',
      { metodoPago: 'Efectivo' },
      userAdmin,
    ),
  ]);
  const cobrosExitosos = resultadosCobroSimultaneo.filter((r) => r.status === 'fulfilled');
  const cobrosRechazados = resultadosCobroSimultaneo.filter((r) => r.status === 'rejected');
  assert.equal(cobrosExitosos.length, 1, 'Solo 1 cobro concurrente debe completarse');
  assert.equal(cobrosRechazados.length, 1, 'El segundo cobro concurrente debe ser rechazado');
  pruebasPasadas++;
  console.log('✓ [PASS 04/08] Anti-duplicidad bloquea cobros repetidos tanto secuenciales como simultáneos (concurrencia)');

  // 5. Rechazo de pago individual en citas cubiertas por paquete o en estado CANCELADA / inexistente
  await assert.rejects(
    async () =>
      pagosController.registrarPagoCita(
        'cita-con-paquete-01',
        { metodoPago: 'Efectivo' },
        userRecep,
      ),
    (err: any) =>
      err instanceof BadRequestException &&
      String(err.message).includes('pertenece a un paquete prepagado'),
  );
  await assert.rejects(
    async () =>
      pagosController.registrarPagoCita(
        'cita-cancelada-01',
        { metodoPago: 'Efectivo' },
        userRecep,
      ),
    (err: any) =>
      err instanceof BadRequestException &&
      String(err.message).includes('estado CANCELADA'),
  );
  await assert.rejects(
    async () =>
      pagosController.registrarPagoCita(
        'cita-no-existe',
        { metodoPago: 'Efectivo' },
        userRecep,
      ),
    (err: any) => err instanceof NotFoundException,
  );
  pruebasPasadas++;
  console.log('✓ [PASS 05/08] Rechazo de cobro individual para citas con paquete activo, canceladas o inexistentes');

  // 6. Control de acceso por rol: PSICOLOGO y PACIENTE reciben 403 Forbidden
  for (const actorNoAutorizado of [userPsico, userPac]) {
    await assert.rejects(
      async () =>
        pagosController.registrarPagoCita(
          'cita-eval-01',
          { metodoPago: 'Efectivo' },
          actorNoAutorizado,
        ),
      (err: any) => err instanceof ForbiddenException,
    );
  }
  pruebasPasadas++;
  console.log('✓ [PASS 06/08] PSICOLOGO y PACIENTE reciben 403 Forbidden al intentar registrar pagos de citas');

  // 7. Reporte mensual de ingresos (GET /pagos) consolida paquetes y citas individuales
  const reporteMes = await pagosController.obtenerIngresosDelMes();
  assert.equal(reporteMes.totalMes, 80 + 70 + 80); // 2 evaluaciones + 1 terapia individual
  assert.equal(reporteMes.desglose.citasIndividuales, 3);
  pruebasPasadas++;
  console.log('✓ [PASS 07/08] GET /pagos consolida correctamente los ingresos de sesiones individuales y evaluaciones');

  // 8. Verificación de restricción CHECK XOR en la migración SQL de Prisma
  const sqlMigracion = fs.readFileSync(
    path.resolve(
      __dirname,
      '../prisma/migrations/20261125154000_add_pago_cita_relation/migration.sql',
    ),
    'utf-8',
  );
  assert.ok(sqlMigracion.includes('pagos_origen_exclusivo_chk'));
  assert.ok(sqlMigracion.includes('paquete_paciente_id" IS NOT NULL AND "cita_id" IS NULL'));
  assert.ok(sqlMigracion.includes('paquete_paciente_id" IS NULL AND "cita_id" IS NOT NULL'));
  pruebasPasadas++;
  console.log('✓ [PASS 08/08] Migración SQL incluye restricción CHECK XOR (paquete_paciente_id XOR cita_id)');

  console.log('\n=========================================================================');
  console.log(` RESULTADO BLOQUE 1 (PAGOS): ${pruebasPasadas}/8 PRUEBAS SUPERADAS`);
  console.log('=========================================================================');
}

ejecutarSuitePagosIndividualesFase7().catch((err) => {
  console.error('\n❌ FALLO EN LA SUITE DE PAGOS INDIVIDUALES:', err);
  process.exit(1);
});
