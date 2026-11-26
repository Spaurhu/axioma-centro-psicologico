import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as http from 'node:http';
import { Duplex } from 'node:stream';
import * as bcrypt from 'bcrypt';
import {
  BadRequestException,
  ForbiddenException,
  ValidationPipe,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { EstadoCita, EstadoPaquete, ModalidadCita, Rol, TipoCita, DiaSemana } from '@prisma/client';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { CitasService } from '../src/modulos/citas/citas.service';
import { CitasController } from '../src/modulos/citas/citas.controller';
import { PacientesService } from '../src/modulos/pacientes/pacientes.service';
import { PacientesController } from '../src/modulos/pacientes/pacientes.controller';
import { PaquetesService } from '../src/modulos/paquetes/paquetes.service';
import { PsicologosService } from '../src/modulos/psicologos/psicologos.service';
import { ActualizarPsicologoDto } from '../src/modulos/psicologos/dto/actualizar-psicologo.dto';
import { AuthService } from '../src/modulos/auth/auth.service';
import { JwtStrategy } from '../src/modulos/auth/jwt.strategy';
import { obtenerJwtSecretObligatorio } from '../src/modulos/auth/jwt-config';
import { GuardarEvolucionDto } from '../src/modulos/citas/dto/guardar-evolucion.dto';
import { CrearCitaDto } from '../src/modulos/citas/dto/crear-cita.dto';
import { esUrlGoogleMeetValida } from '../src/modulos/citas/dto/actualizar-enlace-video.dto';
import { RateLimitGuard } from '../src/comun/rate-limit.guard';

// Helper que emula el filtro exacto de `select` e `include` de Prisma
function proyectarSelectPrisma(objeto: any, args?: any): any {
  if (!objeto || !args) return objeto;
  if (Array.isArray(objeto)) {
    return objeto.map((item) => proyectarSelectPrisma(item, args));
  }
  if (args.select) {
    const resultado: any = {};
    for (const [clave, valorSpec] of Object.entries(args.select)) {
      if (!valorSpec || !(clave in objeto)) continue;
      const valorOriginal = objeto[clave];
      if (valorSpec === true) {
        resultado[clave] = valorOriginal;
      } else if (typeof valorSpec === 'object') {
        if (Array.isArray(valorOriginal)) {
          let lista = valorOriginal;
          if ((valorSpec as any).where?.psicologoId) {
            lista = lista.filter(
              (item) => item.psicologoId === (valorSpec as any).where.psicologoId,
            );
          }
          resultado[clave] = lista.map((item) =>
            proyectarSelectPrisma(item, valorSpec),
          );
        } else if (valorOriginal !== null && typeof valorOriginal === 'object') {
          resultado[clave] = proyectarSelectPrisma(valorOriginal, valorSpec);
        } else {
          resultado[clave] = valorOriginal;
        }
      }
    }
    return resultado;
  }
  if (args.include) {
    const resultado: any = { ...objeto };
    for (const [clave, valorSpec] of Object.entries(args.include)) {
      if (!valorSpec || !(clave in objeto)) continue;
      if (typeof valorSpec === 'object') {
        resultado[clave] = proyectarSelectPrisma(objeto[clave], valorSpec);
      }
    }
    return resultado;
  }
  return objeto;
}

// Ejecuta una petición HTTP contra el adaptador Express/NestJS real
async function invocarHttpNest(
  app: any,
  metodo: string,
  ruta: string,
  token?: string | null,
  bodyObj?: any,
  ipSocket = '127.0.0.1',
  xForwardedFor?: string,
): Promise<{ status: number; headers: Record<string, any>; body: any }> {
  const expressApp = app.getHttpAdapter().getInstance();
  const bodyStr = bodyObj ? JSON.stringify(bodyObj) : '';

  return new Promise((resolve) => {
    const socket = new Duplex({
      read() {},
      write(_chunk, _enc, cb) {
        cb();
      },
    }) as any;
    socket.remoteAddress = ipSocket;

    const req = new http.IncomingMessage(socket);
    req.method = metodo;
    req.url = ruta;
    req.headers = {
      'content-type': 'application/json',
      'content-length': Buffer.byteLength(bodyStr).toString(),
      ...(xForwardedFor ? { 'x-forwarded-for': xForwardedFor } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    };
    if (bodyStr) {
      req.push(bodyStr);
    }
    req.push(null);

    const res = new http.ServerResponse(req);
    res.assignSocket(socket);

    const chunks: Buffer[] = [];
    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);

    res.write = (chunk: any, ...rest: any[]) => {
      if (chunk) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      return origWrite(chunk, ...rest);
    };

    (res as any).end = (chunk: any, ...rest: any[]) => {
      if (chunk) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      const ret = origEnd(chunk, ...rest);
      const raw = Buffer.concat(chunks).toString('utf8');
      const parts = raw.split('\r\n\r\n');
      const jsonPart = parts.length > 1 ? parts.slice(1).join('\r\n\r\n') : raw;
      let parsed: any = null;
      try {
        parsed = JSON.parse(jsonPart);
      } catch {
        parsed = jsonPart;
      }
      resolve({
        status: res.statusCode,
        headers: res.getHeaders() as Record<string, any>,
        body: parsed,
      });
      return ret;
    };

    expressApp(req, res);
  });
}

async function ejecutarSuiteCompletaFase5Ay5B() {
  console.log('=========================================================================');
  console.log(' EJECUTANDO SUITE INTEGRAL DE SEGURIDAD — FASES 5A, 5B Y 5B-FIX (45 TESTS)');
  console.log('=========================================================================\n');

  let pruebasPasadas = 0;

  const notaSoapSecreta = {
    id: 'evol-001',
    citaId: 'cita-001',
    pacienteId: 'pac-001',
    psicologoId: 'psi-tratante',
    fechaSesion: new Date('2026-10-10T15:00:00Z'),
    motivoConsulta: 'MOTIVO CONFIDENCIAL: Episodio depresivo moderado',
    tecnicasUtilizadas: 'Reestructuración cognitiva profunda',
    observacionesConductuales: 'Afecto lábil | Lenguaje pausado | Conducta reservada',
    notaEvolucion: 'S: Relato clínico estrictamente confidencial. A: CIE-10 F32.1. Plan: Terapia semanal.',
    tareasCasa: 'Registro diario de estado de ánimo',
    creadoEn: new Date('2026-10-10T16:00:00Z'),
    actualizadoEn: new Date('2026-10-10T16:00:00Z'),
  };

  const citaBase: any = {
    id: 'cita-001',
    pacienteId: 'pac-001',
    psicologoId: 'psi-tratante',
    paquetePacienteId: 'paq-pac-001',
    tipoCita: TipoCita.EVALUACION,
    modalidad: ModalidadCita.PRESENCIAL,
    enlaceVideo: null,
    fechaHoraInicio: new Date(Date.now() - 10 * 60 * 1000),
    fechaHoraFin: new Date(Date.now() + 40 * 60 * 1000),
    estado: EstadoCita.PROGRAMADA,
    motivoConsulta: 'Sesión psicoterapéutica',
    notaCancelacion: null,
    probabilidadInasistencia: 0.12,
    nivelRiesgoInasistencia: 'BAJO',
    creadoEn: new Date('2026-10-01T10:00:00Z'),
    actualizadoEn: new Date('2026-10-10T16:00:00Z'),
    movimientosSesion: [
      {
        id: 'mov-001',
        paquetePacienteId: 'paq-pac-001',
        citaId: 'cita-001',
        tipo: 'CONSUMO',
        cantidad: -1,
        fecha: new Date(),
        motivo: 'Asistencia',
      },
    ],
    paciente: {
      id: 'pac-001',
      usuarioId: 'usr-pac-001',
      dni: '72345678',
      nombres: 'Carlos',
      apellidos: 'Ramírez',
      telefono: '912345678',
      correo: 'cliente@axioma.pe',
      fechaNacimiento: new Date('1998-05-15'),
      genero: 'Masculino',
      direccion: 'Av. Arequipa 2450',
      nombreApoderado: null,
      dniApoderado: null,
      telefonoApoderado: null,
      estaActivo: true,
    },
    psicologo: {
      id: 'psi-tratante',
      usuarioId: 'usr-psi-001',
      dni: '44556677',
      nombres: 'Diana',
      apellidos: 'Valdez',
      telefono: '987654321',
      numeroColegiatura: 'C.Ps.P. 28419',
      especialidad: 'TCC',
      tarifaPorSesion: 80,
      biografia: 'Especialista TCC',
      fotoUrl: null,
      estaActivo: true,
    },
    paquetePaciente: {
      id: 'paq-pac-001',
      pacienteId: 'pac-001',
      paqueteId: 'paq-001',
      psicologoId: 'psi-tratante',
      sesionesTotales: 4,
      sesionesConsumidas: 1,
      sesionesRestantes: 3,
      estado: 'ACTIVO',
      fechaCompra: new Date('2026-10-01T00:00:00Z'),
      fechaExpiracion: new Date(Date.now() + 60 * 24 * 3600 * 1000),
      paquete: {
        id: 'paq-001',
        nombre: 'Paquete 4 Sesiones',
        cantidadSesiones: 4,
        precio: 280,
        vigenciaDias: 90,
      },
    },
    evolucionClinica: notaSoapSecreta,
  };

  const paqueteAjenoPendientePago = {
    id: 'paq-ajeno-999',
    pacienteId: 'pac-otro-999',
    paqueteId: 'paq-001',
    psicologoId: 'psi-tratante',
    sesionesTotales: 4,
    sesionesConsumidas: 0,
    sesionesRestantes: 4,
    estado: EstadoPaquete.PENDIENTE_PAGO,
    fechaCompra: new Date(),
    fechaExpiracion: new Date(Date.now() - 86400000), // También vencido para probar que no se actualiza ni filtra estado
  };

  const logsAuditoriaCreados: any[] = [];
  let ultimaCitaCreadaData: any = null;
  let paqueteAjenoFueActualizado = false;

  const prismaMock: any = {
    $transaction: async (fn: any) => fn(prismaMock),
    cita: {
      findMany: async (args: any) => [proyectarSelectPrisma(citaBase, args)],
      findUnique: async (args: any) => {
        if (args?.where?.id !== citaBase.id) return null;
        return proyectarSelectPrisma({ ...citaBase }, args);
      },
      findFirst: async (args: any) => {
        if (args?.where?.pacienteId === 'pac-001' && args?.where?.psicologoId === 'psi-tratante') {
          return { id: citaBase.id };
        }
        return null;
      },
      create: async (args: any) => {
        ultimaCitaCreadaData = args.data;
        const rawCreated = {
          ...args.data,
          paciente: citaBase.paciente,
          psicologo: citaBase.psicologo,
          paquetePaciente: citaBase.paquetePaciente,
        };
        return proyectarSelectPrisma(rawCreated, args);
      },
      update: async (args: any) => {
        const rawUpdated = {
          ...citaBase,
          ...args.data,
        };
        return proyectarSelectPrisma(rawUpdated, args);
      },
    },
    psicologo: {
      findUnique: async (args: any) =>
        args?.where?.id === 'psi-tratante' ? citaBase.psicologo : null,
    },
    feriado: {
      findFirst: async () => null,
    },
    configuracionHorario: {
      findUnique: async () => ({
        diaSemana: 'LUNES',
        horaInicio: '08:00',
        horaFin: '20:00',
        tieneRefrigerio: true,
        horaInicioRefrigerio: '13:00',
        horaFinRefrigerio: '14:00',
        activo: true,
      }),
    },
    disponibilidadPsicologo: {
      findFirst: async () => ({
        psicologoId: 'psi-tratante',
        horaInicio: '08:00',
        horaFin: '20:00',
        estaActivo: true,
      }),
    },
    paquetePaciente: {
      findUnique: async (args: any) => {
        if (args?.where?.id === 'paq-pac-001') return citaBase.paquetePaciente;
        if (args?.where?.id === 'paq-ajeno-999') return paqueteAjenoPendientePago;
        return null;
      },
      findFirst: async (args: any) => {
        if (args?.where?.pacienteId === 'pac-001' && args?.where?.psicologoId === 'psi-tratante') {
          return citaBase.paquetePaciente;
        }
        if (args?.where?.pacienteId === 'pac-001' && args?.where?.estado === 'ACTIVO') {
          return citaBase.paquetePaciente;
        }
        return null;
      },
      update: async (args: any) => {
        if (args?.where?.id === 'paq-ajeno-999') {
          paqueteAjenoFueActualizado = true;
        }
        return { ...citaBase.paquetePaciente, ...args.data };
      },
      updateMany: async () => ({ count: 0 }),
    },
    movimientoSesion: {
      create: async (args: any) => ({ id: 'mov-new', ...args.data }),
    },
    evolucionClinica: {
      findFirst: async (args: any) => {
        if (args?.where?.pacienteId === 'pac-001' && args?.where?.psicologoId === 'psi-tratante') {
          return { id: notaSoapSecreta.id };
        }
        return null;
      },
      update: async (args: any) => ({ ...notaSoapSecreta, ...args.data }),
      create: async (args: any) => ({ id: 'evol-new', ...args.data }),
    },
    paciente: {
      findUnique: async (args: any) => {
        if (args?.where?.id === 'pac-001' || args?.where?.dni === '72345678') {
          const pacCompleto = {
            ...citaBase.paciente,
            creadoEn: new Date('2026-09-01T10:00:00Z'),
            actualizadoEn: new Date('2026-10-01T10:00:00Z'),
            citas: [citaBase],
            paquetesPaciente: [{ ...citaBase.paquetePaciente, psicologo: citaBase.psicologo }],
            evolucionesClinicas: [{ ...notaSoapSecreta, psicologo: citaBase.psicologo }],
          };
          return proyectarSelectPrisma(pacCompleto, args);
        }
        return null;
      },
    },
    logAuditoria: {
      create: async (args: any) => {
        logsAuditoriaCreados.push(args.data);
        return { id: `log-${logsAuditoriaCreados.length}`, ...args.data };
      },
    },
  };

  const mlServiceMock: any = {
    predecirInasistencia: () => ({
      probabilidad: 0.15,
      nivelRiesgo: 'BAJO',
      factoresClave: [],
    }),
  };

  const notificacionesMock: any = {
    enviarConfirmacion: async () => {},
    enviarConfirmacionObligatoria: async () => {},
    enviarCodigoVinculacion: async () => true,
  };

  const citasService = new CitasService(prismaMock, mlServiceMock, notificacionesMock);
  const citasController = new CitasController(citasService);
  const pacientesService = new PacientesService(prismaMock);
  const pacientesController = new PacientesController(pacientesService);

  const userRecepcionista = { id: 'usr-rec-001', correo: 'recepcion@axioma.pe', rol: Rol.RECEPCIONISTA };
  const userPaciente = { id: 'usr-pac-001', correo: 'cliente@axioma.pe', rol: Rol.PACIENTE, paciente: { id: 'pac-001' } };
  const userPsicologoTratante = { id: 'usr-psi-001', correo: 'psicologo@axioma.pe', rol: Rol.PSICOLOGO, psicologo: { id: 'psi-tratante' } };
  const userPsicologoAjeno = { id: 'usr-psi-002', correo: 'ajeno@axioma.pe', rol: Rol.PSICOLOGO, psicologo: { id: 'psi-ajeno-999' } };
  const userAdmin = { id: 'usr-adm-001', correo: 'admin@axioma.pe', rol: Rol.ADMINISTRADOR };

  // =========================================================================
  // BLOQUE 1: REGRESIÓN FASE 5A (PRUEBAS 1 A 7)
  // =========================================================================
  {
    const citasRec: any[] = await citasController.listar(undefined, undefined, userRecepcionista);
    assert.equal(citasRec[0].evolucionClinica, undefined);
    pruebasPasadas++;
    console.log('✓ [PASS 01/35] FASE 5A: RECEPCIONISTA no puede obtener notas SOAP mediante GET /citas');

    const citasPac: any[] = await citasController.listar(undefined, undefined, userPaciente);
    assert.equal(citasPac[0].evolucionClinica, undefined);
    assert.equal(citasPac[0].probabilidadInasistencia, undefined);
    pruebasPasadas++;
    console.log('✓ [PASS 02/35] FASE 5A: PACIENTE no puede obtener notas SOAP mediante GET /citas');

    const expRec: any = await pacientesController.buscarPorId('pac-001', userRecepcionista);
    assert.equal(expRec.evolucionesClinicas, undefined);
    pruebasPasadas++;
    console.log('✓ [PASS 03/35] FASE 5A: RECEPCIONISTA no puede obtener evoluciones clínicas mediante GET /pacientes/:id');

    await assert.rejects(
      async () => pacientesController.buscarPorId('pac-001', userPsicologoAjeno),
      (err: any) => err instanceof ForbiddenException,
    );
    await assert.rejects(
      async () => citasController.obtenerEvolucion('cita-001', userPsicologoAjeno),
      (err: any) => err instanceof ForbiddenException,
    );
    pruebasPasadas++;
    console.log('✓ [PASS 04/35] FASE 5A: Psicólogo ajeno bloqueado en GET /pacientes/:id y GET /citas/:id/evolucion');

    const evolAutorizada: any = await citasController.obtenerEvolucion('cita-001', userPsicologoTratante);
    assert.equal(evolAutorizada.notaEvolucion, notaSoapSecreta.notaEvolucion);
    pruebasPasadas++;
    console.log('✓ [PASS 05/35] FASE 5A: Endpoint clínico autorizado funciona para psicólogo tratante y registra auditoría');

    assert.throws(() => obtenerJwtSecretObligatorio({}), /JWT_SECRET es obligatoria/);
    assert.throws(() => obtenerJwtSecretObligatorio({ JWT_SECRET: 'corto' }), /al menos 16 caracteres/);
    pruebasPasadas++;
    console.log('✓ [PASS 06/35] FASE 5A: El backend no inicia si falta JWT_SECRET o es menor a 16 caracteres');

    const dirSrc = path.resolve(__dirname, '../src');
    const recolectarTs = (d: string): string[] =>
      fs.readdirSync(d, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? recolectarTs(path.join(d, e.name)) : e.name.endsWith('.ts') ? [path.join(d, e.name)] : [],
      );
    for (const f of recolectarTs(dirSrc)) {
      const txt = fs.readFileSync(f, 'utf-8');
      assert.equal(txt.includes('axioma_super_secret_jwt_key_2026_seguro'), false);
      assert.equal(/process\.env\.JWT_SECRET\s*\|\|/.test(txt), false);
    }
    pruebasPasadas++;
    console.log('✓ [PASS 07/35] FASE 5A: 0 fallbacks de JWT_SECRET en backend/src');
  }

  // =========================================================================
  // BLOQUE 2: EVOLUCIONES CLÍNICAS — DTO Y VALIDACIONES (PRUEBAS 8 A 11)
  // =========================================================================
  {
    const dtoValido = plainToInstance(GuardarEvolucionDto, {
      motivoConsulta: 'Ansiedad laboral y manejo de estrés',
      notaEvolucion: 'S: Paciente refiere mejoría. A: CIE-10 F41.1. Plan: Semanal.',
      tecnicasUtilizadas: 'Reestructuración cognitiva',
      observacionesConductuales: 'Afecto: Eutímico | Lenguaje: Fluido | Conducta: Colaborador',
      tareasCasa: 'Registro ABC',
    });
    const erroresValido = await validate(dtoValido, { whitelist: true, forbidNonWhitelisted: true });
    assert.equal(erroresValido.length, 0);
    const guardado = await citasController.guardarEvolucion('cita-001', dtoValido, userPsicologoTratante);
    assert.ok(guardado);
    pruebasPasadas++;
    console.log('✓ [PASS 08/35] ALTO-01: GuardarEvolucionDto acepta datos clínicos SOAP válidos');

    const dtoTiposIncorrectos = plainToInstance(GuardarEvolucionDto, {
      motivoConsulta: 12345 as any,
      notaEvolucion: { objetoInvalido: true } as any,
    });
    const erroresTipos = await validate(dtoTiposIncorrectos);
    assert.ok(erroresTipos.length >= 2);
    await assert.rejects(
      async () => citasService.guardarEvolucion('cita-001', dtoTiposIncorrectos, userPsicologoTratante),
      (err: any) => err instanceof BadRequestException,
    );
    pruebasPasadas++;
    console.log('✓ [PASS 09/35] ALTO-01: GuardarEvolucionDto y servicio rechazan tipos incorrectos');

    const dtoExcesivo = plainToInstance(GuardarEvolucionDto, {
      motivoConsulta: 'A'.repeat(1005),
      notaEvolucion: 'B'.repeat(10005),
    });
    const erroresLongitud = await validate(dtoExcesivo);
    assert.ok(erroresLongitud.length >= 2);
    await assert.rejects(
      async () => citasService.guardarEvolucion('cita-001', dtoExcesivo, userPsicologoTratante),
      (err: any) => err instanceof BadRequestException,
    );
    pruebasPasadas++;
    console.log('✓ [PASS 10/35] ALTO-01: GuardarEvolucionDto y servicio rechazan campos excesivamente largos');

    const dtoPropNoPermitida = plainToInstance(GuardarEvolucionDto, {
      motivoConsulta: 'Motivo válido',
      notaEvolucion: 'Nota SOAP válida de prueba',
      campoIntruso: 'intento de inyección',
    } as any);
    const erroresWhitelist = await validate(dtoPropNoPermitida, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });
    assert.ok(erroresWhitelist.length > 0);
    await assert.rejects(
      async () => citasService.guardarEvolucion('cita-001', dtoPropNoPermitida, userPsicologoTratante),
      (err: any) => err instanceof BadRequestException,
    );
    pruebasPasadas++;
    console.log('✓ [PASS 11/35] ALTO-01: GuardarEvolucionDto y servicio rechazan propiedades no permitidas');
  }

  // =========================================================================
  // BLOQUE 3: AUTORIZACIÓN DE ASISTENCIA, NO-SHOW Y CITAS (PRUEBAS 12 A 16)
  // =========================================================================
  {
    const asistPsico = await citasController.marcarAsistencia('cita-001', userPsicologoTratante);
    assert.equal(asistPsico.estado, EstadoCita.ATENDIDA);
    const noAsistPsico = await citasController.marcarNoAsistio('cita-001', userPsicologoTratante);
    assert.equal(noAsistPsico.estado, EstadoCita.NO_ASISTIO);
    pruebasPasadas++;
    console.log('✓ [PASS 12/35] ALTO-06: Psicólogo tratante puede registrar asistencia e inasistencia en sus citas');

    await assert.rejects(
      async () => citasController.marcarAsistencia('cita-001', userPsicologoAjeno),
      (err: any) => err instanceof ForbiddenException,
    );
    await assert.rejects(
      async () => citasController.marcarNoAsistio('cita-001', userPsicologoAjeno),
      (err: any) => err instanceof ForbiddenException,
    );
    await assert.rejects(
      async () => citasController.cancelar('cita-001', { motivo: 'Intento ajeno' }, userPsicologoAjeno),
      (err: any) => err instanceof ForbiddenException,
    );
    await assert.rejects(
      async () =>
        citasController.reprogramar(
          'cita-001',
          { nuevaFechaHoraInicio: '2026-12-10T10:00:00', nuevaFechaHoraFin: '2026-12-10T10:50:00' },
          userPsicologoAjeno,
        ),
      (err: any) => err instanceof ForbiddenException,
    );
    await assert.rejects(
      async () => citasController.enviarRecordatorio('cita-001', userPsicologoAjeno),
      (err: any) => err instanceof ForbiddenException,
    );
    await assert.rejects(
      async () =>
        citasController.actualizarEnlaceVideo(
          'cita-001',
          { enlaceVideo: 'https://meet.google.com/abc-defg-hij' },
          userPsicologoAjeno,
        ),
      (err: any) => err instanceof ForbiddenException,
    );
    pruebasPasadas++;
    console.log('✓ [PASS 13/35] ALTO-06: Psicólogo NO tratante recibe 403 Forbidden en todas las operaciones sobre citas ajenas');

    await assert.rejects(
      async () => citasController.marcarAsistencia('cita-001', userPaciente),
      (err: any) => err instanceof ForbiddenException,
    );
    await assert.rejects(
      async () => citasController.marcarNoAsistio('cita-001', userPaciente),
      (err: any) => err instanceof ForbiddenException,
    );
    await assert.rejects(
      async () => citasController.revertirCita('cita-001', userPaciente),
      (err: any) => err instanceof ForbiddenException,
    );
    pruebasPasadas++;
    console.log('✓ [PASS 14/35] ALTO-06: Paciente bloqueado con 403 al intentar marcar asistencia, inasistencia o reversión');

    const asistAdmin = await citasController.marcarAsistencia('cita-001', userAdmin);
    assert.equal(asistAdmin.estado, EstadoCita.ATENDIDA);
    const revAdmin = await citasController.revertirCita('cita-001', userAdmin);
    assert.equal(revAdmin.estado, EstadoCita.PROGRAMADA);
    pruebasPasadas++;
    console.log('✓ [PASS 15/35] ALTO-06: Administrador conserva sus permisos administrativos de asistencia y reversión');

    const asistRec = await citasController.marcarAsistencia('cita-001', userRecepcionista);
    assert.equal(asistRec.estado, EstadoCita.ATENDIDA);
    await assert.rejects(
      async () => citasController.revertirCita('cita-001', userRecepcionista),
      (err: any) => err instanceof ForbiddenException,
    );
    pruebasPasadas++;
    console.log('✓ [PASS 16/35] ALTO-06: Recepción conserva sus permisos operativos sin acceso a reversión administrativa');
  }

  // =========================================================================
  // BLOQUE 4: VINCULACIÓN SEGURA, CONCURRENCIA OTP Y ANTI-ENUMERACIÓN BREVO (17 A 25)
  // =========================================================================
  {
    const crearEntornoVinculacion = (notificacionesImpl: any) => {
      const estado = {
        pacienteRecepcion: {
          id: 'pac-recep-01',
          dni: '70112233',
          nombres: 'Lucía',
          apellidos: 'Mendoza',
          telefono: '988776655',
          correo: 'lucia.mendoza@axioma.pe',
          fechaNacimiento: null,
          genero: 'Femenino',
          direccion: 'Lima',
          usuarioId: null as string | null,
          estaActivo: true,
        },
        usuarios: new Map<string, any>(),
        usuarioYaVinculadoId: 'usr-ya-vinculado',
      };

      const prismaAuthMock: any = {
        $transaction: async (fn: any) => fn(prismaAuthMock),
        usuario: {
          findUnique: async (args: any) => {
            // Pequeña pausa asíncrona para simular latencia real de I/O de BD y poner a prueba condiciones de carrera (TOCTOU)
            await new Promise((r) => setTimeout(r, 15));
            if (args.where?.correo) {
              return estado.usuarios.get(args.where.correo) || null;
            }
            return null;
          },
          create: async (args: any) => {
            const nuevo = { id: `usr-${Date.now()}-${Math.random()}`, ...args.data };
            estado.usuarios.set(nuevo.correo, nuevo);
            return nuevo;
          },
        },
        paciente: {
          findUnique: async (args: any) => {
            await new Promise((r) => setTimeout(r, 15));
            if (args.where?.usuarioId === estado.usuarioYaVinculadoId) {
              return { id: 'pac-otro-existente' };
            }
            if (
              args.where?.dni === estado.pacienteRecepcion.dni ||
              args.where?.id === estado.pacienteRecepcion.id
            ) {
              return { ...estado.pacienteRecepcion };
            }
            return null;
          },
          updateMany: async (args: any) => {
            if (
              args.where?.id === estado.pacienteRecepcion.id &&
              estado.pacienteRecepcion.usuarioId === null
            ) {
              estado.pacienteRecepcion.usuarioId = args.data.usuarioId;
              return { count: 1 };
            }
            return { count: 0 };
          },
        },
      };

      const jwtMock: any = { sign: () => 'jwt-token-valido' };
      return {
        estado,
        authService: new AuthService(prismaAuthMock, jwtMock, notificacionesImpl),
      };
    };

    const { estado: estadoBase, authService } = crearEntornoVinculacion(notificacionesMock);

    // 17. DNI conocido sin verificación no permite acceder al expediente
    await assert.rejects(
      async () =>
        authService.registrarPaciente({
          dni: '70112233',
          nombres: 'Intruso',
          apellidos: 'Conocedor DNI',
          correo: 'lucia.mendoza@axioma.pe',
          contrasena: 'password123',
        }),
      (err: any) => err instanceof BadRequestException,
    );
    await assert.rejects(
      async () =>
        authService.confirmarVinculacion({
          dni: '70112233',
          correo: 'lucia.mendoza@axioma.pe',
          tokenVerificacion: '000000',
          contrasena: 'password123',
        }),
      (err: any) => err instanceof BadRequestException,
    );
    pruebasPasadas++;
    console.log('✓ [PASS 17/35] ALTO-03: DNI conocido sin verificación es rechazado y no permite acceso al expediente');

    // 18. Token vencido es rechazado
    const tokenExpirado = authService.emitirTokenVinculacion({
      pacienteId: 'pac-recep-01',
      dni: '70112233',
      correo: 'lucia.mendoza@axioma.pe',
      ttlMs: -5000,
    });
    await assert.rejects(
      async () =>
        authService.confirmarVinculacion({
          dni: '70112233',
          correo: 'lucia.mendoza@axioma.pe',
          tokenVerificacion: tokenExpirado,
          contrasena: 'password123',
        }),
      (err: any) => err instanceof BadRequestException && /expirado/i.test(err.message),
    );
    pruebasPasadas++;
    console.log('✓ [PASS 18/35] ALTO-03: Token de vinculación vencido es rechazado');

    // 19. Máximo de 3 intentos fallidos invalida el token activo
    const tokenTresIntentos = authService.emitirTokenVinculacion({
      pacienteId: 'pac-recep-01',
      dni: '70112233',
      correo: 'lucia.mendoza@axioma.pe',
      ttlMs: 60_000,
    });
    for (let i = 1; i <= 3; i++) {
      await assert.rejects(
        async () =>
          authService.confirmarVinculacion({
            dni: '70112233',
            correo: 'lucia.mendoza@axioma.pe',
            tokenVerificacion: '999999',
            contrasena: 'password123',
          }),
        (err: any) => err instanceof BadRequestException,
      );
    }
    // Al 4to intento, aunque envíe el código correcto, el token ya fue destruido
    await assert.rejects(
      async () =>
        authService.confirmarVinculacion({
          dni: '70112233',
          correo: 'lucia.mendoza@axioma.pe',
          tokenVerificacion: tokenTresIntentos,
          contrasena: 'password123',
        }),
      (err: any) => err instanceof BadRequestException && /no existe una solicitud activa/i.test(err.message),
    );
    pruebasPasadas++;
    console.log('✓ [PASS 19/35] ALTO-03: Límite de 3 intentos fallidos destruye el OTP e impide fuerza bruta');

    // 20. Una cuenta ya vinculada no puede asociarse a otro paciente
    const { estado: estadoCuentaVinculada, authService: authServiceCuentaVinculada } =
      crearEntornoVinculacion(notificacionesMock);
    const tokenParaCuentaVinculada = authServiceCuentaVinculada.emitirTokenVinculacion({
      pacienteId: 'pac-recep-01',
      dni: '70112233',
      correo: 'lucia.mendoza@axioma.pe',
      ttlMs: 60_000,
    });
    await assert.rejects(
      async () =>
        authServiceCuentaVinculada.confirmarVinculacion(
          {
            dni: '70112233',
            correo: 'lucia.mendoza@axioma.pe',
            tokenVerificacion: tokenParaCuentaVinculada,
            contrasena: 'password123',
          },
          estadoCuentaVinculada.usuarioYaVinculadoId,
        ),
      (err: any) => err instanceof BadRequestException && /ya se encuentra vinculada/i.test(err.message),
    );
    pruebasPasadas++;
    console.log('✓ [PASS 20/35] ALTO-03: Una cuenta ya vinculada no puede asociarse a otro paciente');

    // 21. MEDIO-01: Dos solicitudes CONCURRENTES con el mismo OTP (solo una prospera, la otra es rechazada antes del primer await)
    const { estado: estadoConcurrente, authService: authServiceConcurrente } =
      crearEntornoVinculacion(notificacionesMock);
    const tokenConcurrente = authServiceConcurrente.emitirTokenVinculacion({
      pacienteId: 'pac-recep-01',
      dni: '70112233',
      correo: 'lucia.mendoza@axioma.pe',
      ttlMs: 60_000,
    });

    const resultadosConcurrentes = await Promise.allSettled([
      authServiceConcurrente.confirmarVinculacion({
        dni: '70112233',
        correo: 'lucia.mendoza@axioma.pe',
        tokenVerificacion: tokenConcurrente,
        contrasena: 'passwordUno123',
      }),
      authServiceConcurrente.confirmarVinculacion({
        dni: '70112233',
        correo: 'lucia.mendoza@axioma.pe',
        tokenVerificacion: tokenConcurrente,
        contrasena: 'passwordDos123',
      }),
    ]);

    const exitosas = resultadosConcurrentes.filter((r) => r.status === 'fulfilled');
    const rechazadas = resultadosConcurrentes.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
    assert.equal(exitosas.length, 1, 'Exactamente 1 solicitud concurrente debe tener éxito');
    assert.equal(rechazadas.length, 1, 'La segunda solicitud concurrente debe ser rechazada');
    assert.match(rechazadas[0].reason?.message || '', /utilizado anteriormente/i);
    assert.ok(estadoConcurrente.pacienteRecepcion.usuarioId);
    pruebasPasadas++;
    console.log('✓ [PASS 21/35] MEDIO-01: Dos solicitudes concurrentes con el mismo OTP rechazan la segunda sincrónicamente');

    // 22. Reutilización posterior de OTP ya consumido es rechazada
    await assert.rejects(
      async () =>
        authServiceConcurrente.confirmarVinculacion({
          dni: '70112233',
          correo: 'lucia.mendoza@axioma.pe',
          tokenVerificacion: tokenConcurrente,
          contrasena: 'passwordTres123',
        }),
      (err: any) => err instanceof BadRequestException && /utilizado anteriormente/i.test(err.message),
    );
    pruebasPasadas++;
    console.log('✓ [PASS 22/35] MEDIO-01: Reutilización de OTP consumido es rechazada');

    // 23. MEDIO-02: Brevo sin API key devuelve respuesta idéntica e indistinguible y limpia el OTP
    const { authService: authSinBrevo } = crearEntornoVinculacion({
      enviarCodigoVinculacion: async () => false,
    });
    const respInexistenteSinBrevo = await authSinBrevo.solicitarVinculacion({
      dni: '99999999',
      correo: 'noexiste@axioma.pe',
    });
    const respExistenteSinBrevo = await authSinBrevo.solicitarVinculacion({
      dni: '70112233',
      correo: 'lucia.mendoza@axioma.pe',
    });
    assert.deepEqual(
      respExistenteSinBrevo,
      respInexistenteSinBrevo,
      'La respuesta cuando Brevo no tiene API key debe ser idéntica para pacientes existentes e inexistentes',
    );
    pruebasPasadas++;
    console.log('✓ [PASS 23/35] MEDIO-02: Brevo sin API key mantiene respuesta indistinguible (sin error 503 diferenciador)');

    // 24. MEDIO-02: Brevo con error de envío (excepción de red) mantiene respuesta indistinguible
    const { authService: authErrorBrevo } = crearEntornoVinculacion({
      enviarCodigoVinculacion: async () => {
        throw new Error('Error interno SMTP Brevo');
      },
    });
    const respExistenteErrorBrevo = await authErrorBrevo.solicitarVinculacion({
      dni: '70112233',
      correo: 'lucia.mendoza@axioma.pe',
    });
    const respInexistenteErrorBrevo = await authErrorBrevo.solicitarVinculacion({
      dni: '00000000',
      correo: 'otro@axioma.pe',
    });
    assert.deepEqual(respExistenteErrorBrevo, respInexistenteErrorBrevo);
    pruebasPasadas++;
    console.log('✓ [PASS 24/35] MEDIO-02: Brevo con fallo de red mantiene respuesta pública indistinguible');

    // 25. MEDIO-02: Brevo operativo devuelve exactamente la misma respuesta pública para existente e inexistente
    const { authService: authBrevoOk } = crearEntornoVinculacion({
      enviarCodigoVinculacion: async () => true,
    });
    const respExistenteOk = await authBrevoOk.solicitarVinculacion({
      dni: '70112233',
      correo: 'lucia.mendoza@axioma.pe',
    });
    const respInexistenteOk = await authBrevoOk.solicitarVinculacion({
      dni: '11111111',
      correo: 'nadie@axioma.pe',
    });
    assert.deepEqual(respExistenteOk, respInexistenteOk);
    pruebasPasadas++;
    console.log('✓ [PASS 25/35] MEDIO-02: Respuestas indistinguibles para DNI/correo existentes e inexistentes');
  }

  // =========================================================================
  // BLOQUE 5: BAJO-01 (PERTENENCIA DE PAQUETE) Y BAJO-02 (SIN USUARIOID) (26 A 27)
  // =========================================================================
  const manana = new Date(Date.now() + 48 * 3600 * 1000);
  while (manana.getDay() === 0 || manana.getDay() === 6) {
    manana.setDate(manana.getDate() + 1);
  }
  const yyyy = manana.getFullYear();
  const mm = String(manana.getMonth() + 1).padStart(2, '0');
  const dd = String(manana.getDate()).padStart(2, '0');
  const inicioValido = `${yyyy}-${mm}-${dd}T10:00:00`;
  const finValido = `${yyyy}-${mm}-${dd}T10:50:00`;

  {
    // 26. BAJO-01: Validación de pertenencia de paquetes antes de consultar su estado de pago o vencimiento
    paqueteAjenoFueActualizado = false;
    await assert.rejects(
      async () =>
        citasService.crear(
          {
            pacienteId: 'pac-001',
            psicologoId: 'psi-tratante',
            paquetePacienteId: 'paq-ajeno-999', // Pertenece a pac-otro-999 y está en PENDIENTE_PAGO y vencido
            fechaHoraInicio: inicioValido,
            fechaHoraFin: finValido,
            modalidad: ModalidadCita.PRESENCIAL,
          },
          userPaciente,
        ),
      (err: any) =>
        err instanceof BadRequestException &&
        /no pertenece al paciente/i.test(err.message) &&
        !/pendiente de pago/i.test(err.message) &&
        !/expirado/i.test(err.message),
      'Debe rechazar por no pertenencia sin revelar si el paquete ajeno está pendiente de pago o vencido',
    );
    assert.equal(paqueteAjenoFueActualizado, false, 'No debe modificar el estado de un paquete ajeno');
    pruebasPasadas++;
    console.log('✓ [PASS 26/35] BAJO-01: Validación de pertenencia de paquete ocurre antes de consultar estado o vencimiento');

    // 27. BAJO-02: Ausencia de `usuarioId` en respuestas de creación y modificación de citas
    const resCrear = await citasService.crear(
      {
        pacienteId: 'pac-001',
        psicologoId: 'psi-tratante',
        fechaHoraInicio: inicioValido,
        fechaHoraFin: finValido,
        modalidad: ModalidadCita.PRESENCIAL,
      },
      userAdmin,
    );
    const resConfirmar = await citasService.confirmarCita('cita-001', userAdmin);
    const resReprog = await citasService.reprogramar(
      'cita-001',
      { nuevaFechaHoraInicio: inicioValido, nuevaFechaHoraFin: finValido },
      userAdmin,
    );
    const resAsist = await citasService.marcarAsistencia('cita-001', userAdmin.id, userAdmin);
    const resNoAsist = await citasService.marcarNoAsistio('cita-001', userAdmin.id, userAdmin);
    const resRevertir = await citasService.revertirCita('cita-001', userAdmin.id, userAdmin);
    const resCancelar = await citasService.cancelar('cita-001', 'Motivo prueba', userAdmin.id, userAdmin);

    for (const [nombreOp, payload] of [
      ['crear', resCrear],
      ['confirmarCita', resConfirmar],
      ['reprogramar', resReprog],
      ['marcarAsistencia', resAsist],
      ['marcarNoAsistio', resNoAsist],
      ['revertirCita', resRevertir],
      ['cancelar', resCancelar],
    ] as const) {
      const serializado = JSON.stringify(payload);
      assert.equal(
        serializado.includes('usuarioId'),
        false,
        `La respuesta de ${nombreOp} no debe exponer usuarioId`,
      );
      assert.ok((payload as any).paciente?.nombres, `${nombreOp} debe conservar paciente.nombres`);
      assert.ok((payload as any).psicologo?.nombres, `${nombreOp} debe conservar psicologo.nombres`);
    }
    pruebasPasadas++;
    console.log('✓ [PASS 27/35] BAJO-02: Ausencia comprobada de usuarioId en todas las respuestas de creación y mutación de citas');
  }

  // =========================================================================
  // BLOQUE 6: GOOGLE MEET — VALIDACIÓN Y AUSENCIA DE ENLACES FICTICIOS (28 A 31)
  // =========================================================================
  {
    assert.equal(esUrlGoogleMeetValida('https://meet.google.com/abc-defg-hij'), true);
    const citaConMeetValido = await citasService.crear(
      {
        pacienteId: 'pac-001',
        psicologoId: 'psi-tratante',
        fechaHoraInicio: inicioValido,
        fechaHoraFin: finValido,
        modalidad: ModalidadCita.VIRTUAL,
        enlaceVideo: 'https://meet.google.com/abc-defg-hij',
      },
      userAdmin,
    );
    assert.equal(citaConMeetValido.enlaceVideo, 'https://meet.google.com/abc-defg-hij');
    pruebasPasadas++;
    console.log('✓ [PASS 28/35] ALTO-04: URL HTTPS válida de Google Meet es aceptada');

    const urlsInvalidas = [
      'https://zoom.us/j/123456789',
      'https://evil.com/abc-defg-hij',
      'http://meet.google.com/abc-defg-hij',
      'https://meet.google.com/axioma-12345678-99999',
    ];
    for (const urlMaliciosa of urlsInvalidas) {
      assert.equal(esUrlGoogleMeetValida(urlMaliciosa), false);
      const dtoInvalido = plainToInstance(CrearCitaDto, {
        pacienteId: 'pac-001',
        psicologoId: 'psi-tratante',
        fechaHoraInicio: inicioValido,
        fechaHoraFin: finValido,
        modalidad: ModalidadCita.VIRTUAL,
        enlaceVideo: urlMaliciosa,
      });
      const errs = await validate(dtoInvalido);
      assert.ok(errs.length > 0);
    }
    pruebasPasadas++;
    console.log('✓ [PASS 29/35] ALTO-04: URLs de dominios no permitidos, HTTP o ficticias son rechazadas');

    const citaPresencial = await citasService.crear(
      {
        pacienteId: 'pac-001',
        psicologoId: 'psi-tratante',
        fechaHoraInicio: inicioValido,
        fechaHoraFin: finValido,
        modalidad: ModalidadCita.PRESENCIAL,
      },
      userAdmin,
    );
    assert.equal(citaPresencial.enlaceVideo, null);
    pruebasPasadas++;
    console.log('✓ [PASS 30/35] ALTO-04: Una cita presencial funciona correctamente sin enlace');

    const citaVirtualSinEnlace = await citasService.crear(
      {
        pacienteId: 'pac-001',
        psicologoId: 'psi-tratante',
        fechaHoraInicio: inicioValido,
        fechaHoraFin: finValido,
        modalidad: ModalidadCita.VIRTUAL,
      },
      userPaciente,
    );
    assert.equal(citaVirtualSinEnlace.enlaceVideo, null);
    assert.equal(ultimaCitaCreadaData.enlaceVideo, null);
    pruebasPasadas++;
    console.log('✓ [PASS 31/35] ALTO-04: No se generan enlaces ficticios en citas virtuales sin sala asignada');
  }

  // =========================================================================
  // BLOQUE 7: PROTECCIÓN DE API, HELMET Y RATE LIMITING AVANZADO (32 A 35)
  // =========================================================================
  {
    const hashDemo = await bcrypt.hash('password123', 10);

    PrismaService.prototype.onModuleInit = async function () {
      (this as any).usuario = {
        findUnique: async (args: any) => {
          if (args.where?.correo === 'admin@axioma.pe' || args.where?.id === 'usr-adm-001') {
            return proyectarSelectPrisma(
              {
                id: 'usr-adm-001',
                correo: 'admin@axioma.pe',
                contrasenaHash: hashDemo,
                rol: Rol.ADMINISTRADOR,
                estaActivo: true,
                psicologo: null,
                paciente: null,
              },
              args,
            );
          }
          return null;
        },
      };
      (this as any).cita = prismaMock.cita;
      (this as any).paciente = prismaMock.paciente;
      (this as any).psicologo = prismaMock.psicologo;
      (this as any).paquetePaciente = prismaMock.paquetePaciente;
      (this as any).evolucionClinica = prismaMock.evolucionClinica;
      (this as any).logAuditoria = prismaMock.logAuditoria;
    };
    PrismaService.prototype.$disconnect = async function () {};

    RateLimitGuard.limpiarContadores();
    const app = await NestFactory.create(AppModule, { logger: false });
    const expressInstance = app.getHttpAdapter().getInstance();
    expressInstance.set('trust proxy', false);
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    try {
      // 32. Helmet añade las cabeceras de seguridad esperadas
      const resEstado = await invocarHttpNest(app, 'GET', '/api');
      assert.equal(resEstado.status, 200);
      assert.equal(resEstado.headers['x-content-type-options'], 'nosniff');
      assert.equal(resEstado.headers['x-frame-options'], 'SAMEORIGIN');
      assert.equal(resEstado.headers['referrer-policy'], 'no-referrer');
      assert.ok(String(resEstado.headers['strict-transport-security']).includes('max-age='));
      assert.ok(String(resEstado.headers['content-security-policy']).includes("default-src 'self'"));
      assert.equal(resEstado.headers['x-powered-by'], undefined);
      pruebasPasadas++;
      console.log('✓ [PASS 32/35] ALTO-05: Helmet añade las cabeceras HTTP de seguridad y oculta X-Powered-By');

      // 33. Autenticación JWT funciona con JWT_SECRET obligatorio
      const resLoginOk = await invocarHttpNest(
        app,
        'POST',
        '/api/auth/login',
        null,
        { correo: 'admin@axioma.pe', contrasena: 'password123' },
        '10.0.0.1',
      );
      assert.equal(resLoginOk.status, 201);
      assert.ok(resLoginOk.body?.token);
      pruebasPasadas++;
      console.log('✓ [PASS 33/35] ALTO-05: Autenticación JWT funciona de extremo a extremo con JWT_SECRET obligatorio');

      // 34. ALTO-01 (FIX): Rate limiting NO puede evadirse manipulando la cabecera X-Forwarded-For
      RateLimitGuard.limpiarContadores();
      let ultimoStatusSpoof = 200;
      let cabecerasSpoof: Record<string, any> = {};
      for (let intento = 1; intento <= 9; intento++) {
        // El atacante mantiene la misma conexión (ipSocket = '198.51.100.44') pero cambia X-Forwarded-For en cada petición
        const r = await invocarHttpNest(
          app,
          'POST',
          '/api/auth/login',
          null,
          { correo: 'admin@axioma.pe', contrasena: 'password123' },
          '198.51.100.44',
          `203.0.113.${intento}`,
        );
        ultimoStatusSpoof = r.status;
        cabecerasSpoof = r.headers;
      }
      assert.equal(
        ultimoStatusSpoof,
        429,
        'El intento #9 desde el mismo socket debe bloquearse con 429 aunque falsifique X-Forwarded-For en cada petición',
      );
      assert.equal(cabecerasSpoof['x-ratelimit-limit'], '8');
      assert.equal(cabecerasSpoof['x-ratelimit-remaining'], '0');
      assert.ok(cabecerasSpoof['retry-after']);
      pruebasPasadas++;
      console.log('✓ [PASS 34/35] ALTO-01 FIX: Rate Limiting resiste manipulación de cabeceras X-Forwarded-For y bloquea con 429');

      // 35. ALTO-01 (FIX): Limpieza de entradas expiradas del Map sin reiniciar contadores activos vigentes
      const claveActiva = '198.51.100.44:POST:AuthController:login';
      const registroActivoAntes = RateLimitGuard.obtenerRegistro(claveActiva);
      assert.ok(registroActivoAntes);
      assert.equal(registroActivoAntes.conteo, 9);

      // Simulamos que pasan 20 segundos (la ventana de 60s de claveActiva sigue ACTIVA),
      // y ejecutamos limpieza en el futuro para otra entrada ya expirada
      const eliminadas = RateLimitGuard.limpiarEntradasExpiradas(Date.now() + 10_000);
      assert.equal(eliminadas, 0, 'No debe eliminar una entrada cuya ventana de 60s aún no ha expirado');
      const registroActivoDespues = RateLimitGuard.obtenerRegistro(claveActiva);
      assert.ok(registroActivoDespues, 'La entrada activa debe permanecer en el Map');
      assert.equal(registroActivoDespues.conteo, 9, 'El contador activo no debe haberse reiniciado');

      // Cuando el tiempo supera los 60s (ventana expirada), la limpieza sí purga la entrada de memoria
      const eliminadasTrasExpirar = RateLimitGuard.limpiarEntradasExpiradas(Date.now() + 65_000);
      assert.ok(eliminadasTrasExpirar >= 1, 'Debe eliminar las entradas cuya ventana ya expiró');
      assert.equal(RateLimitGuard.obtenerTamanoAlmacen(), 0);
      pruebasPasadas++;
      console.log('✓ [PASS 35/45] ALTO-01 FIX: Limpieza de entradas expiradas libera memoria sin reiniciar límites activos');
    } finally {
      await app.close();
    }
  }

  // =========================================================================
  // BLOQUE 8: PRUEBAS OBLIGATORIAS FASE 5B-FIX FINAL (CASOS A - H + ESTADÍSTICAS + PAQUETES) (36 A 45)
  // =========================================================================
  {
    const psicologoA = {
      id: 'usr-psico-A',
      correo: 'psicologo.a@axioma.pe',
      rol: Rol.PSICOLOGO,
      psicologo: { id: 'psi-A', nombres: 'Ana', apellidos: 'Torres' },
    };
    const psicologoB = {
      id: 'usr-psico-B',
      correo: 'psicologo.b@axioma.pe',
      rol: Rol.PSICOLOGO,
      psicologo: { id: 'psi-B', nombres: 'Bruno', apellidos: 'Salazar' },
    };

    // Estado transaccional aislado con dos citas (cita-psi-B con evolución existente, y cita-psi-A sin evolución inicial)
    const estadoAislado = {
      evoluciones: new Map<string, any>([
        [
          'cita-psi-B',
          {
            id: 'evol-psi-B-001',
            citaId: 'cita-psi-B',
            pacienteId: 'pac-B',
            psicologoId: 'psi-B',
            fechaSesion: new Date('2026-10-12T15:00:00.000Z'),
            motivoConsulta: 'Motivo original confidencial de Psicólogo B',
            notaEvolucion: 'S: Texto original de Psicólogo B. A: F41.1. Plan: Semanal.',
            tecnicasUtilizadas: 'TCC original',
            observacionesConductuales: 'Afecto modulado',
            tareasCasa: 'Tarea original',
            creadoEn: new Date('2026-10-12T16:00:00.000Z'),
            actualizadoEn: new Date('2026-10-12T16:00:00.000Z'),
          },
        ],
      ]),
      logs: [] as any[],
      fallarAuditoria: false,
    };

    const crearCitaFixture = (citaId: string, psicologoId: string, pacienteId: string) => ({
      id: citaId,
      pacienteId,
      psicologoId,
      paquetePacienteId: null,
      tipoCita: TipoCita.TERAPIA,
      modalidad: ModalidadCita.PRESENCIAL,
      enlaceVideo: null,
      fechaHoraInicio: new Date('2026-10-12T15:00:00.000Z'),
      fechaHoraFin: new Date('2026-10-12T15:50:00.000Z'),
      estado: EstadoCita.ATENDIDA,
      motivoConsulta: 'Consulta clínica',
      notaCancelacion: null,
      probabilidadInasistencia: 0.1,
      nivelRiesgoInasistencia: 'BAJO',
      paciente: citaBase.paciente,
      psicologo: citaBase.psicologo,
      paquetePaciente: null,
      evolucionClinica: estadoAislado.evoluciones.get(citaId)
        ? { ...estadoAislado.evoluciones.get(citaId) }
        : null,
    });

    const prismaTransaccionalMock: any = {
      $transaction: async (fn: any) => {
        // Snapshot antes de la transacción para emular el rollback real de PostgreSQL si ocurre una excepción
        const backupEvoluciones = new Map<string, any>();
        for (const [k, v] of estadoAislado.evoluciones.entries()) {
          backupEvoluciones.set(k, { ...v });
        }
        const backupLogs = [...estadoAislado.logs];

        try {
          return await fn(prismaTransaccionalMock);
        } catch (err) {
          estadoAislado.evoluciones = backupEvoluciones;
          estadoAislado.logs = backupLogs;
          throw err;
        }
      },
      cita: {
        findUnique: async (args: any) => {
          const id = args?.where?.id;
          let c: any = null;
          if (id === 'cita-psi-B') c = crearCitaFixture('cita-psi-B', 'psi-B', 'pac-B');
          else if (id === 'cita-psi-A') c = crearCitaFixture('cita-psi-A', 'psi-A', 'pac-A');
          if (!c) return null;
          return proyectarSelectPrisma(c, args);
        },
        findMany: async (args: any) => {
          const todas = [
            crearCitaFixture('cita-psi-B', 'psi-B', 'pac-B'),
            crearCitaFixture('cita-psi-A', 'psi-A', 'pac-A'),
          ];
          const filtradas = args?.where?.psicologoId
            ? todas.filter((x) => x.psicologoId === args.where.psicologoId)
            : todas;
          return filtradas.map((item) => proyectarSelectPrisma(item, args));
        },
      },
      evolucionClinica: {
        create: async (args: any) => {
          const nueva = {
            id: `evol-${Date.now()}`,
            fechaSesion: args.data.fechaSesion || new Date('2026-10-20T15:00:00.000Z'),
            creadoEn: new Date(),
            actualizadoEn: new Date(),
            ...args.data,
          };
          estadoAislado.evoluciones.set(args.data.citaId, nueva);
          return { ...nueva };
        },
        update: async (args: any) => {
          let encontradaKey: string | null = null;
          for (const [k, v] of estadoAislado.evoluciones.entries()) {
            if (v.id === args.where.id) {
              encontradaKey = k;
              break;
            }
          }
          if (!encontradaKey) throw new Error('Evolución no encontrada');
          const actual = estadoAislado.evoluciones.get(encontradaKey);
          const actualizada = {
            ...actual,
            ...args.data,
            actualizadoEn: new Date(),
          };
          estadoAislado.evoluciones.set(encontradaKey, actualizada);
          return { ...actualizada };
        },
      },
      logAuditoria: {
        create: async (args: any) => {
          if (estadoAislado.fallarAuditoria) {
            throw new Error('Error simulado de escritura en tabla logs_auditoria');
          }
          const log = { id: `log-${estadoAislado.logs.length + 1}`, ...args.data };
          estadoAislado.logs.push(log);
          return log;
        },
      },
    };

    const citasServiceAislado = new CitasService(
      prismaTransaccionalMock,
      mlServiceMock,
      notificacionesMock,
    );
    const citasControllerAislado = new CitasController(citasServiceAislado);

    // 36. CASO A: Psicólogo A intenta consultar evolución de Psicólogo B -> 403 Forbidden
    await assert.rejects(
      async () => citasControllerAislado.obtenerEvolucion('cita-psi-B', psicologoA),
      (err: any) => err instanceof ForbiddenException,
      'Psicólogo A debe recibir 403 Forbidden al intentar consultar la evolución de Psicólogo B',
    );
    pruebasPasadas++;
    console.log('✓ [PASS 36/45] CASO A: Psicólogo A recibe 403 Forbidden al consultar evolución de Psicólogo B');

    // 37. CASO B: Psicólogo A intenta modificar evolución de Psicólogo B -> 403 Forbidden y sin modificar datos
    const textoAntesIntentoA = estadoAislado.evoluciones.get('cita-psi-B').notaEvolucion;
    await assert.rejects(
      async () =>
        citasControllerAislado.guardarEvolucion(
          'cita-psi-B',
          {
            motivoConsulta: 'Intento de alteración por Psicólogo A',
            notaEvolucion: 'S: Intento no autorizado de sobrescribir nota de Psicólogo B',
          },
          psicologoA,
        ),
      (err: any) => err instanceof ForbiddenException,
      'Psicólogo A debe recibir 403 Forbidden al intentar modificar evolución de Psicólogo B',
    );
    assert.equal(
      estadoAislado.evoluciones.get('cita-psi-B').notaEvolucion,
      textoAntesIntentoA,
      'La evolución de Psicólogo B debe permanecer intacta tras el intento rechazado',
    );
    pruebasPasadas++;
    console.log('✓ [PASS 37/45] CASO B: Psicólogo A recibe 403 Forbidden al intentar modificar evolución de Psicólogo B');

    // 38. CASO C: PACIENTE consulta endpoint dedicado de evolución -> 403 Forbidden
    await assert.rejects(
      async () => citasControllerAislado.obtenerEvolucion('cita-psi-B', userPaciente),
      (err: any) => err instanceof ForbiddenException,
      'PACIENTE debe recibir 403 Forbidden en GET /citas/:id/evolucion',
    );
    pruebasPasadas++;
    console.log('✓ [PASS 38/45] CASO C: PACIENTE recibe 403 Forbidden al consultar GET /citas/:id/evolucion');

    // 39. CASO D: RECEPCIONISTA consulta endpoint dedicado de evolución -> 403 Forbidden
    await assert.rejects(
      async () => citasControllerAislado.obtenerEvolucion('cita-psi-B', userRecepcionista),
      (err: any) => err instanceof ForbiddenException,
      'RECEPCIONISTA debe recibir 403 Forbidden en GET /citas/:id/evolucion',
    );
    pruebasPasadas++;
    console.log('✓ [PASS 39/45] CASO D: RECEPCIONISTA recibe 403 Forbidden al consultar GET /citas/:id/evolucion');

    // 40. CASO E: Creación de evolución inserta CREAR_EVOLUCION en logs_auditoria
    const fechaExplicita = '2026-10-18T14:30:00.000Z';
    const logsAntesCreacion = estadoAislado.logs.length;
    const nuevaEvolA = await citasControllerAislado.guardarEvolucion(
      'cita-psi-A',
      {
        motivoConsulta: 'Primera sesión de terapia cognitiva',
        notaEvolucion: 'S: Paciente colaborador. A: CIE-10 F41.1. Plan: Semanal.',
        tecnicasUtilizadas: 'Psicoeducación',
        observacionesConductuales: 'Afecto: Eutímico',
        tareasCasa: 'Autoregistro',
        fechaSesion: fechaExplicita,
      },
      psicologoA,
    );
    assert.ok(nuevaEvolA.id);
    assert.equal(estadoAislado.logs.length, logsAntesCreacion + 1);
    const ultimoLogCreacion = estadoAislado.logs[estadoAislado.logs.length - 1];
    assert.equal(ultimoLogCreacion.accion, 'CREAR_EVOLUCION');
    assert.equal(ultimoLogCreacion.entidadAfectada, 'EvolucionClinica');
    assert.equal(ultimoLogCreacion.entidadId, nuevaEvolA.id);
    assert.equal(ultimoLogCreacion.usuarioId, psicologoA.id);
    pruebasPasadas++;
    console.log('✓ [PASS 40/45] CASO E: Creación de evolución registra CREAR_EVOLUCION dentro de la transacción');

    // 41. CASO F: Modificación de evolución inserta MODIFICAR_EVOLUCION en logs_auditoria
    const logsAntesMod = estadoAislado.logs.length;
    const evolModificadaA = await citasControllerAislado.guardarEvolucion(
      'cita-psi-A',
      {
        motivoConsulta: 'Primera sesión de terapia cognitiva (actualizada)',
        notaEvolucion: 'S: Paciente colaborador con avances. A: CIE-10 F41.1. Plan: Quincenal.',
      },
      psicologoA,
    );
    assert.equal(
      evolModificadaA.notaEvolucion,
      'S: Paciente colaborador con avances. A: CIE-10 F41.1. Plan: Quincenal.',
    );
    assert.equal(estadoAislado.logs.length, logsAntesMod + 1);
    const ultimoLogMod = estadoAislado.logs[estadoAislado.logs.length - 1];
    assert.equal(ultimoLogMod.accion, 'MODIFICAR_EVOLUCION');
    assert.equal(ultimoLogMod.entidadId, evolModificadaA.id);
    assert.equal(ultimoLogMod.usuarioId, psicologoA.id);
    pruebasPasadas++;
    console.log('✓ [PASS 41/45] CASO F: Modificación de evolución registra MODIFICAR_EVOLUCION dentro de la transacción');

    // 42. CASO G: Fallo al registrar auditoría revierte (rollback) la creación o modificación SOAP
    estadoAislado.fallarAuditoria = true;
    const notaAntesDeFalloAuditoria = estadoAislado.evoluciones.get('cita-psi-A').notaEvolucion;
    await assert.rejects(
      async () =>
        citasControllerAislado.guardarEvolucion(
          'cita-psi-A',
          {
            motivoConsulta: 'Cambio que debe revertirse si falla auditoría',
            notaEvolucion: 'S: Esta nota NO debe persistir porque falló logAuditoria.create',
          },
          psicologoA,
        ),
      /Error simulado de escritura en tabla logs_auditoria/,
    );
    assert.equal(
      estadoAislado.evoluciones.get('cita-psi-A').notaEvolucion,
      notaAntesDeFalloAuditoria,
      'El rollback de $transaction debe revertir el cambio en evolucionClinica cuando falla logAuditoria.create',
    );
    estadoAislado.fallarAuditoria = false;
    pruebasPasadas++;
    console.log('✓ [PASS 42/45] CASO G: Fallo en logAuditoria.create revierte atómicamente la modificación SOAP');

    // 43. CASO H: fechaSesion válida, ausencia de campo (preserva fecha existente) y fecha inválida (rechazada)
    assert.equal(
      new Date(estadoAislado.evoluciones.get('cita-psi-A').fechaSesion).toISOString(),
      fechaExplicita,
      'La actualización sin fechaSesion en el Caso F debió conservar la fechaSesion original sin sobrescribirla',
    );
    const dtoFechaInvalida = plainToInstance(GuardarEvolucionDto, {
      motivoConsulta: 'Motivo válido',
      notaEvolucion: 'Nota SOAP válida',
      fechaSesion: '2026-99-99-no-es-fecha',
    });
    const erroresFechaDto = await validate(dtoFechaInvalida);
    assert.ok(erroresFechaDto.length > 0, 'GuardarEvolucionDto debe rechazar fechaSesion inválida');
    await assert.rejects(
      async () =>
        citasControllerAislado.guardarEvolucion('cita-psi-A', dtoFechaInvalida, psicologoA),
      (err: any) => err instanceof BadRequestException,
      'CitasService.guardarEvolucion debe rechazar fechaSesion inválida con BadRequestException',
    );
    pruebasPasadas++;
    console.log('✓ [PASS 43/45] CASO H: fechaSesion válida persistida, ausencia preservada y fecha inválida rechazada');

    // 44. Estadísticas del psicólogo NO exponen contenido textual SOAP a ADMINISTRADOR ni PSICOLOGO
    const statsAdmin = await citasControllerAislado.obtenerEstadisticasPsicologo(undefined, userAdmin);
    const jsonStatsAdmin = JSON.stringify(statsAdmin);
    assert.equal(
      jsonStatsAdmin.includes('Texto original de Psicólogo B'),
      false,
      'obtenerEstadisticasPsicologo no debe exponer notaEvolucion textual al administrador',
    );
    assert.equal(
      jsonStatsAdmin.includes('Motivo original confidencial'),
      false,
      'obtenerEstadisticasPsicologo no debe exponer motivoConsulta de evolucionClinica',
    );
    assert.ok(statsAdmin.pacientes.length >= 1, 'Debe conservar la lista de pacientes y conteo de notasSoap');
    assert.equal(statsAdmin.pacientes[0].notasSoap[0].notaEvolucion, undefined);
    pruebasPasadas++;
    console.log('✓ [PASS 44/45] ESTADÍSTICAS: GET /citas/estadisticas-psicologo no expone texto clínico SOAP sin auditar');

    // 45. PaquetesService.asignarAPaciente y registrarPago no exponen usuarioId interno
    const prismaPaquetesMock: any = {
      $transaction: async (fn: any) => fn(prismaPaquetesMock),
      paquete: {
        findUnique: async () => ({
          id: 'paq-001',
          nombre: 'Paquete 4 Sesiones',
          cantidadSesiones: 4,
          precio: 280,
          vigenciaDias: 90,
        }),
      },
      paciente: {
        findUnique: async () => ({ ...citaBase.paciente }),
      },
      paquetePaciente: {
        create: async (args: any) =>
          proyectarSelectPrisma(
            {
              id: 'paq-pac-nuevo',
              ...args.data,
              paquete: citaBase.paquetePaciente.paquete,
              paciente: citaBase.paciente,
            },
            args,
          ),
        findUnique: async (args: any) =>
          proyectarSelectPrisma(
            {
              ...citaBase.paquetePaciente,
              estado: EstadoPaquete.PENDIENTE_PAGO,
              paciente: citaBase.paciente,
              pagos: [
                {
                  id: 'pago-1',
                  paquetePacienteId: 'paq-pac-001',
                  monto: 280,
                  metodoPago: 'Yape',
                  usuarioId: 'usr-adm-001',
                  fechaPago: new Date(),
                  notas: 'Pago',
                },
              ],
            },
            args,
          ),
        updateMany: async () => ({ count: 1 }),
      },
      pago: {
        create: async (args: any) => ({ id: 'pago-1', ...args.data }),
      },
      movimientoSesion: {
        create: async (args: any) => ({ id: 'mov-1', ...args.data }),
      },
    };
    const paquetesService = new PaquetesService(prismaPaquetesMock);
    const resAsignar = await paquetesService.asignarAPaciente({
      pacienteId: 'pac-001',
      paqueteId: 'paq-001',
    });
    const resPagoPaquete = await paquetesService.registrarPago(
      'paq-pac-001',
      280,
      'Yape',
      'usr-adm-001',
    );
    assert.equal(
      JSON.stringify(resAsignar).includes('usuarioId'),
      false,
      'asignarAPaciente no debe exponer usuarioId en paciente',
    );
    assert.equal(
      JSON.stringify(resPagoPaquete.paquetePaciente).includes('usuarioId'),
      false,
      'registrarPago no debe exponer usuarioId en paquetePaciente.paciente ni en pagos',
    );
    pruebasPasadas++;
    console.log('✓ [PASS 45/52] PAQUETES: asignarAPaciente y registrarPago no exponen usuarioId interno');
  }

  // =========================================================================
  // BLOQUE 8: FASE 6 — CIERRE OPERATIVO Y CORRECCIONES PRIORITARIAS (46 A 52)
  // =========================================================================
  {
    // 46. Bloque 1 (RN-26, RN-49): ADMINISTRADOR bloqueado en GET /citas/:id/evolucion y sin texto SOAP en GET /pacientes/:id
    await assert.rejects(
      async () => citasController.obtenerEvolucion('cita-001', userAdmin),
      (err: any) => err instanceof ForbiddenException,
      'ADMINISTRADOR debe recibir 403 Forbidden al intentar leer el contenido textual SOAP en GET /citas/:id/evolucion (RN-26 y RN-49)',
    );
    const expAdmin: any = await pacientesController.buscarPorId('pac-001', userAdmin, {
      socket: { remoteAddress: '10.10.20.30' },
      headers: {},
    });
    assert.ok(Array.isArray(expAdmin.evolucionesClinicas), 'ADMINISTRADOR recibe metadatos de evolucionesClinicas');
    assert.equal(
      expAdmin.evolucionesClinicas[0].notaEvolucion,
      undefined,
      'ADMINISTRADOR no debe recibir notaEvolucion textual en GET /pacientes/:id',
    );
    assert.equal(
      expAdmin.evolucionesClinicas[0].motivoConsulta,
      undefined,
      'ADMINISTRADOR no debe recibir motivoConsulta de evolucionClinica en GET /pacientes/:id',
    );
    const expPsicoTratante: any = await pacientesController.buscarPorId('pac-001', userPsicologoTratante);
    assert.equal(
      expPsicoTratante.evolucionesClinicas[0].notaEvolucion,
      notaSoapSecreta.notaEvolucion,
      'PSICOLOGO tratante conserva acceso íntegro al contenido clínico SOAP',
    );
    pruebasPasadas++;
    console.log('✓ [PASS 46/52] FASE 6 (Bloque 1): RN-26 y RN-49 cumplidos — Admin sin acceso a texto SOAP y Psicólogo tratante con acceso clínico');

    // 47. Bloque 1 (HU-35): Endpoint GET /citas/auditoria exclusivo para ADMINISTRADOR, con filtros, IP confiable y sin datos clínicos
    const logsBaseAuditoria: any[] = [
      {
        id: 'log-aud-1',
        usuarioId: 'usr-psi-001',
        accion: 'CREAR_EVOLUCION',
        entidadAfectada: 'EvolucionClinica',
        entidadId: 'evol-001',
        detalles: 'Creación de nota clínica SOAP para cita cita-001',
        ip: '192.168.10.45',
        fecha: new Date('2026-10-20T15:00:00.000Z'),
        usuario: {
          id: 'usr-psi-001',
          correo: 'psicologo@axioma.pe',
          rol: Rol.PSICOLOGO,
          contrasenaHash: '$2b$10$hashSecretoNoExponer',
        },
      },
      {
        id: 'log-aud-2',
        usuarioId: 'usr-adm-001',
        accion: 'REVERTIR_CITA',
        entidadAfectada: 'Cita',
        entidadId: 'cita-001',
        detalles: 'Reversión administrativa de cita cita-001: restituida 1 sesión al paquete paq-pac-001',
        ip: '10.0.0.15',
        fecha: new Date('2026-10-21T16:00:00.000Z'),
        usuario: {
          id: 'usr-adm-001',
          correo: 'admin@axioma.pe',
          rol: Rol.ADMINISTRADOR,
          contrasenaHash: '$2b$10$hashSecretoAdmin',
        },
      },
    ];

    prismaMock.logAuditoria.findMany = async (args: any) => {
      let filtrados = [...logsBaseAuditoria];
      if (args?.where?.accion) {
        filtrados = filtrados.filter((l) => l.accion === args.where.accion);
      }
      if (args?.where?.usuarioId) {
        filtrados = filtrados.filter((l) => l.usuarioId === args.where.usuarioId);
      }
      if (args?.where?.entidadAfectada) {
        filtrados = filtrados.filter((l) => l.entidadAfectada === args.where.entidadAfectada);
      }
      return filtrados.map((l) => proyectarSelectPrisma(l, args));
    };

    const reqConIpSpoof = {
      socket: { remoteAddress: '203.0.113.55' },
      headers: { 'x-forwarded-for': '1.2.3.4' },
    };
    await citasController.guardarEvolucion(
      'cita-001',
      {
        motivoConsulta: 'Motivo de prueba para auditoría con IP',
        notaEvolucion: 'S: Contenido clínico confidencial que no va al log. A: F41.1.',
      },
      userPsicologoTratante,
      reqConIpSpoof,
    );
    const ultimoLogConIp = logsAuditoriaCreados[logsAuditoriaCreados.length - 1];
    assert.equal(ultimoLogConIp.ip, '203.0.113.55', 'Debe registrar la IP real del socket e ignorar X-Forwarded-For falso');
    assert.equal(
      String(ultimoLogConIp.detalles).includes('Contenido clínico confidencial'),
      false,
      'El registro de auditoría nunca debe contener texto clínico de la nota SOAP',
    );

    const resAuditoriaAdmin: any[] = await citasController.listarLogsAuditoria(
      '2026-10-01',
      '2026-10-31',
      'CREAR_EVOLUCION',
      'usr-psi-001',
      'EvolucionClinica',
      userAdmin,
    );
    assert.equal(resAuditoriaAdmin.length, 1);
    assert.equal(resAuditoriaAdmin[0].accion, 'CREAR_EVOLUCION');
    assert.equal(resAuditoriaAdmin[0].ip, '192.168.10.45');
    assert.equal((resAuditoriaAdmin[0].usuario as any).contrasenaHash, undefined);

    for (const actorNoAdmin of [userPsicologoTratante, userRecepcionista, userPaciente]) {
      await assert.rejects(
        async () =>
          citasController.listarLogsAuditoria(undefined, undefined, undefined, undefined, undefined, actorNoAdmin),
        (err: any) => err instanceof ForbiddenException,
      );
    }
    pruebasPasadas++;
    console.log('✓ [PASS 47/52] FASE 6 (Bloque 1): GET /citas/auditoria filtra por fecha/acción/usuario/entidad, registra IP segura y bloquea roles no admin');

    // 48. Bloque 2: PATCH /citas/:id/enlace-video actualiza enlace para psicólogo tratante/admin/recepción y rechaza terceros o dominios inválidos
    const resMeetPsico = await citasController.actualizarEnlaceVideo(
      'cita-001',
      { enlaceVideo: 'https://meet.google.com/axi-oma-2026' },
      userPsicologoTratante,
    );
    assert.equal(resMeetPsico.enlaceVideo, 'https://meet.google.com/axi-oma-2026');
    assert.equal(resMeetPsico.modalidad, ModalidadCita.VIRTUAL);

    const resMeetRec = await citasController.actualizarEnlaceVideo(
      'cita-001',
      { enlaceVideo: 'https://meet.google.com/rec-epc-ion' },
      userRecepcionista,
    );
    assert.equal(resMeetRec.enlaceVideo, 'https://meet.google.com/rec-epc-ion');

    await assert.rejects(
      async () =>
        citasController.actualizarEnlaceVideo(
          'cita-001',
          { enlaceVideo: 'https://zoom.us/j/999999' },
          userPsicologoTratante,
        ),
      (err: any) => err instanceof BadRequestException,
    );
    await assert.rejects(
      async () =>
        citasController.actualizarEnlaceVideo(
          'cita-001',
          { enlaceVideo: 'https://meet.google.com/abc-defg-hij' },
          userPaciente,
        ),
      (err: any) => err instanceof ForbiddenException,
    );
    pruebasPasadas++;
    console.log('✓ [PASS 48/52] FASE 6 (Bloque 2): PATCH /citas/:id/enlace-video valida permisos por rol/pertenencia y dominio HTTPS meet.google.com');

    // 49. Bloque 3 (HU-07): PsicologosService.actualizar actualiza horario atómicamente y evita duplicados por día
    const estadoPsicologoMock = {
      perfil: {
        id: 'psi-horario-01',
        usuarioId: 'usr-psi-001',
        dni: '44556677',
        nombres: 'Valeria',
        apellidos: 'Rojas',
        telefono: '987654321',
        numeroColegiatura: 'C.Ps.P. 54321',
        especialidad: 'Psicoterapia Cognitivo-Conductual',
        tarifaPorSesion: 90,
        estaActivo: true,
        usuario: { id: 'usr-psi-001', correo: 'valeria@axioma.pe', rol: Rol.PSICOLOGO, estaActivo: true },
      },
      disponibilidades: [
        { id: 'd-1', psicologoId: 'psi-horario-01', diaSemana: DiaSemana.LUNES, horaInicio: '09:00', horaFin: '18:00', estaActivo: true },
        { id: 'd-2', psicologoId: 'psi-horario-01', diaSemana: DiaSemana.MARTES, horaInicio: '09:00', horaFin: '18:00', estaActivo: true },
      ] as any[],
      citasFuturas: [] as any[],
    };

    const prismaPsicologoMock: any = {
      $transaction: async (fn: any) => fn(prismaPsicologoMock),
      psicologo: {
        findUnique: async () => ({
          ...estadoPsicologoMock.perfil,
          disponibilidades: [...estadoPsicologoMock.disponibilidades],
        }),
        update: async (args: any) => {
          estadoPsicologoMock.perfil = { ...estadoPsicologoMock.perfil, ...args.data };
          return {
            ...estadoPsicologoMock.perfil,
            disponibilidades: [...estadoPsicologoMock.disponibilidades],
          };
        },
      },
      disponibilidadPsicologo: {
        deleteMany: async () => {
          const count = estadoPsicologoMock.disponibilidades.length;
          estadoPsicologoMock.disponibilidades = [];
          return { count };
        },
        createMany: async (args: any) => {
          estadoPsicologoMock.disponibilidades = args.data.map((d: any, i: number) => ({
            id: `disp-new-${i + 1}`,
            ...d,
          }));
          return { count: estadoPsicologoMock.disponibilidades.length };
        },
      },
      cita: {
        findMany: async () => estadoPsicologoMock.citasFuturas,
      },
    };

    const psicologosService = new PsicologosService(prismaPsicologoMock);
    const dtoActualizarHorario = plainToInstance(ActualizarPsicologoDto, {
      tarifaPorSesion: 100,
      diasAtencion: ['LUNES', 'LUNES', 'MIERCOLES', 'SABADO', 'SABADO'],
      horaInicioLV: '10:00',
      horaFinLV: '17:00',
      horaInicioSabado: '09:00',
      horaFinSabado: '12:00',
    });
    const erroresDtoHorario = await validate(dtoActualizarHorario);
    assert.equal(erroresDtoHorario.length, 0);

    const psiActualizado: any = await psicologosService.actualizar('psi-horario-01', dtoActualizarHorario);
    assert.equal(psiActualizado.tarifaPorSesion, 100);
    assert.equal(psiActualizado.disponibilidades.length, 3, 'Debe deduplicar días repetidos y guardar exactamente 3 bloques (LUNES, MIERCOLES, SABADO)');
    const dispLunes = psiActualizado.disponibilidades.find((d: any) => d.diaSemana === DiaSemana.LUNES);
    const dispSab = psiActualizado.disponibilidades.find((d: any) => d.diaSemana === DiaSemana.SABADO);
    assert.equal(dispLunes.horaInicio, '10:00');
    assert.equal(dispLunes.horaFin, '17:00');
    assert.equal(dispSab.horaInicio, '09:00');
    assert.equal(dispSab.horaFin, '12:00');
    pruebasPasadas++;
    console.log('✓ [PASS 49/52] FASE 6 (Bloque 3): PsicologosService.actualizar persiste horarios atómicamente y deduplica bloques por día');

    // 50. Bloque 3 (HU-07): PsicologosService.actualizar rechaza cambios de horario que entren en conflicto con citas futuras activas
    // 2027-05-10 es Lunes (16:00 a 16:50 Lima)
    estadoPsicologoMock.citasFuturas = [
      {
        id: 'cita-futura-lunes-16h',
        psicologoId: 'psi-horario-01',
        fechaHoraInicio: new Date('2027-05-10T16:00:00.000-05:00'),
        fechaHoraFin: new Date('2027-05-10T16:50:00.000-05:00'),
        estado: EstadoCita.PROGRAMADA,
      },
    ];
    await assert.rejects(
      async () =>
        psicologosService.actualizar('psi-horario-01', {
          diasAtencion: ['LUNES', 'MIERCOLES'],
          horaInicioLV: '09:00',
          horaFinLV: '15:00', // Deja fuera la cita futura de las 16:00
        }),
      (err: any) =>
        err instanceof BadRequestException &&
        String(err.message).includes('conflicto con una cita futura activa'),
      'Debe rechazar la reducción de horario si deja fuera una cita futura activa',
    );
    await assert.rejects(
      async () =>
        psicologosService.actualizar('psi-horario-01', {
          diasAtencion: ['MARTES', 'MIERCOLES'], // Quita LUNES donde hay cita futura
          horaInicioLV: '09:00',
          horaFinLV: '18:00',
        }),
      (err: any) =>
        err instanceof BadRequestException &&
        String(err.message).includes('conflicto con una cita futura activa'),
      'Debe rechazar la eliminación de un día de atención si tiene citas futuras activas',
    );
    pruebasPasadas++;
    console.log('✓ [PASS 50/52] FASE 6 (Bloque 3): PsicologosService.actualizar impide cambios de horario en conflicto con citas futuras activas');

    // 51. Bloque 4: Integridad de reservas concurrentes (dos solicitudes simultáneas para el mismo psicólogo y horario)
    const citasPersistidasConcurrentes: any[] = [];
    const prismaConcurrenciaCitasMock: any = {
      $transaction: async (fn: any) => fn(prismaConcurrenciaCitasMock),
      psicologo: {
        findUnique: async () => ({ ...citaBase.psicologo, id: 'psi-concurrencia-01', estaActivo: true }),
      },
      paciente: {
        findUnique: async (args: any) => ({
          ...citaBase.paciente,
          id: args.where.id,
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
        findFirst: async () => ({
          psicologoId: 'psi-concurrencia-01',
          diaSemana: DiaSemana.LUNES,
          horaInicio: '09:00',
          horaFin: '18:00',
          estaActivo: true,
        }),
      },
      paquetePaciente: {
        findUnique: async (args: any) => ({
          ...citaBase.paquetePaciente,
          id: args.where.id,
          pacienteId: args.where.id === 'paq-pac-A' ? 'pac-A' : 'pac-B',
          psicologoId: 'psi-concurrencia-01',
          estado: EstadoPaquete.ACTIVO,
          sesionesRestantes: 3,
        }),
      },
      cita: {
        findFirst: async (args: any) => {
          // Simular latencia real de I/O en base de datos para provocar condición de carrera si no existiera bloqueo
          await new Promise((r) => setTimeout(r, 25));
          if (args?.where?.psicologoId) {
            return (
              citasPersistidasConcurrentes.find(
                (c) =>
                  c.psicologoId === args.where.psicologoId &&
                  c.fechaHoraInicio < args.where.AND[0].fechaHoraInicio.lt &&
                  c.fechaHoraFin > args.where.AND[1].fechaHoraFin.gt,
              ) || null
            );
          }
          return null;
        },
        create: async (args: any) => {
          await new Promise((r) => setTimeout(r, 10));
          const creada = {
            ...args.data,
            paciente: citaBase.paciente,
            psicologo: citaBase.psicologo,
            paquetePaciente: citaBase.paquetePaciente,
          };
          citasPersistidasConcurrentes.push(creada);
          return creada;
        },
      },
    };

    const citasServiceConcurrente = new CitasService(
      prismaConcurrenciaCitasMock,
      mlServiceMock,
      notificacionesMock,
    );

    // 2027-05-17 es Lunes (10:00 a 10:50 Lima)
    const resultadosReservaSimultanea = await Promise.allSettled([
      citasServiceConcurrente.crear({
        pacienteId: 'pac-A',
        psicologoId: 'psi-concurrencia-01',
        paquetePacienteId: 'paq-pac-A',
        fechaHoraInicio: '2027-05-17T10:00:00',
        fechaHoraFin: '2027-05-17T10:50:00',
        motivoConsulta: 'Solicitud concurrente A',
      }),
      citasServiceConcurrente.crear({
        pacienteId: 'pac-B',
        psicologoId: 'psi-concurrencia-01',
        paquetePacienteId: 'paq-pac-B',
        fechaHoraInicio: '2027-05-17T10:00:00',
        fechaHoraFin: '2027-05-17T10:50:00',
        motivoConsulta: 'Solicitud concurrente B',
      }),
    ]);

    const exitosas = resultadosReservaSimultanea.filter((r) => r.status === 'fulfilled');
    const rechazadas = resultadosReservaSimultanea.filter(
      (r): r is PromiseRejectedResult => r.status === 'rejected',
    );
    assert.equal(exitosas.length, 1, 'Exactamente 1 reserva concurrente debe completarse');
    assert.equal(rechazadas.length, 1, 'La segunda reserva concurrente para el mismo horario debe ser rechazada');
    assert.ok(rechazadas[0].reason instanceof BadRequestException);
    assert.match(String(rechazadas[0].reason.message), /El psicólogo ya tiene una cita en ese horario/);
    assert.equal(citasPersistidasConcurrentes.length, 1);
    pruebasPasadas++;
    console.log('✓ [PASS 51/52] FASE 6 (Bloque 4): Reservas concurrentes para el mismo psicólogo y horario serializadas (1 éxito, 1 rechazo por cruce)');

    // 52. Bloque 5 (HU-18, RN-09): Verificación de alertas de paquetes con <= 2 sesiones disponibles en las vistas autorizadas
    const htmlPaciente = fs.readFileSync(
      path.resolve(__dirname, '../../frontend/src/app/paciente/page.tsx'),
      'utf-8',
    );
    const htmlRecepcion = fs.readFileSync(
      path.resolve(__dirname, '../../frontend/src/app/recepcion/page.tsx'),
      'utf-8',
    );
    const htmlPanel = fs.readFileSync(
      path.resolve(__dirname, '../../frontend/src/app/panel/page.tsx'),
      'utf-8',
    );
    assert.ok(htmlPaciente.includes('sesionesRestantes <= 2'), 'Vista /paciente debe alertar cuando sesionesRestantes <= 2');
    assert.ok(htmlRecepcion.includes('sesionesRestantes <= 2'), 'Vista /recepcion debe alertar cuando sesionesRestantes <= 2');
    assert.ok(htmlPanel.includes('sesionesRestantes <= 2'), 'Vista /panel debe alertar cuando sesionesRestantes <= 2');
    pruebasPasadas++;
    console.log('✓ [PASS 52/52] FASE 6 (Bloque 5): Alerta de paquetes con <= 2 sesiones disponibles activa en /paciente, /recepcion y /panel');
  }

  console.log('\n=========================================================================');
  console.log(` RESULTADO FINAL: ${pruebasPasadas}/52 PRUEBAS AUTOMATIZADAS SUPERADAS`);
  console.log('=========================================================================');
}

ejecutarSuiteCompletaFase5Ay5B().catch((err) => {
  console.error('\n❌ FALLO EN LA SUITE DE PRUEBAS:', err);
  process.exit(1);
});
