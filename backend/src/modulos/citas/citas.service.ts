import { Injectable, BadRequestException, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { MlService } from '../ml/ml.service';
import { NotificacionesService } from '../../comun/notificaciones.service';
import { CrearCitaDto } from './dto/crear-cita.dto';
import { ReprogramarCitaDto } from './dto/reprogramar-cita.dto';
import { GuardarEvolucionDto } from './dto/guardar-evolucion.dto';
import { ActualizarEnlaceVideoDto, esUrlGoogleMeetValida } from './dto/actualizar-enlace-video.dto';
import { EstadoCita, EstadoPaquete, DiaSemana, TipoCita, TipoMovimientoSesion, Rol, ModalidadCita, NivelRiesgo } from '@prisma/client';
import { randomUUID } from 'crypto';

interface ValidarHorarioYCrucesParams {
  psicologoId: string;
  pacienteId: string;
  fechaHoraInicio: Date;
  fechaHoraFin: Date;
  citaIdExcluir?: string;
}

export interface FiltrosAuditoriaDto {
  fechaDesde?: string;
  fechaHasta?: string;
  accion?: string;
  usuarioId?: string;
  entidadAfectada?: string;
}

const PACIENTE_CITA_SELECT = {
  id: true,
  dni: true,
  nombres: true,
  apellidos: true,
  telefono: true,
  correo: true,
  fechaNacimiento: true,
  genero: true,
  direccion: true,
  nombreApoderado: true,
  dniApoderado: true,
  telefonoApoderado: true,
  estaActivo: true,
} as const;

const PSICOLOGO_CITA_SELECT = {
  id: true,
  dni: true,
  nombres: true,
  apellidos: true,
  telefono: true,
  numeroColegiatura: true,
  especialidad: true,
  tarifaPorSesion: true,
  biografia: true,
  fotoUrl: true,
  estaActivo: true,
} as const;

const PAQUETE_PACIENTE_CITA_SELECT = {
  id: true,
  pacienteId: true,
  paqueteId: true,
  psicologoId: true,
  sesionesTotales: true,
  sesionesConsumidas: true,
  sesionesRestantes: true,
  estado: true,
  fechaCompra: true,
  fechaExpiracion: true,
  paquete: {
    select: {
      id: true,
      nombre: true,
      cantidadSesiones: true,
      precio: true,
      vigenciaDias: true,
    },
  },
} as const;

const PAGO_CITA_SELECT = {
  id: true,
  citaId: true,
  monto: true,
  metodoPago: true,
  fechaPago: true,
  notas: true,
} as const;

@Injectable()
export class CitasService {
  private static readonly colasReserva = new Map<string, Promise<any>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly mlService: MlService,
    private readonly notificacionesService: NotificacionesService,
  ) {}

  /**
   * Normaliza, deduplica y ordena lexicográficamente las llaves de bloqueo
   * (por ejemplo ['pac:<pacienteId>', 'psi:<psicologoId>']) para impedir interbloqueos (deadlocks).
   */
  private normalizarLlavesBloqueo(llaves: Array<string | undefined | null>): string[] {
    return Array.from(
      new Set(
        llaves
          .map((k) => String(k || '').trim())
          .filter((k) => k.length > 0),
      ),
    ).sort();
  }

  private async ejecutarConBloqueoSimple<T>(
    clave: string,
    operacion: () => Promise<T>,
  ): Promise<T> {
    const previa = CitasService.colasReserva.get(clave) || Promise.resolve();
    let liberar!: () => void;
    const actual = new Promise<void>((resolve) => {
      liberar = resolve;
    });
    const encadenada = previa.then(() => actual, () => actual);
    CitasService.colasReserva.set(clave, encadenada);

    await previa.catch(() => {});
    try {
      return await operacion();
    } finally {
      liberar();
      if (CitasService.colasReserva.get(clave) === encadenada) {
        CitasService.colasReserva.delete(clave);
      }
    }
  }

  /**
   * Serializa de forma ordenada y sin deadlocks todas las llaves involucradas en una reserva
   * o reprogramación (paciente + psicólogo de origen/destino). Reservas que no comparten
   * paciente ni psicólogo se ejecutan en paralelo sin bloquearse entre sí.
   */
  private async ejecutarConBloqueoMultiple<T>(
    llavesCrudas: Array<string | undefined | null>,
    operacion: (llavesOrdenadas: string[]) => Promise<T>,
  ): Promise<T> {
    const llavesOrdenadas = this.normalizarLlavesBloqueo(llavesCrudas);
    if (llavesOrdenadas.length === 0) {
      return operacion([]);
    }

    const adquirirRecursivo = async (indice: number): Promise<T> => {
      if (indice >= llavesOrdenadas.length) {
        return operacion(llavesOrdenadas);
      }
      return this.ejecutarConBloqueoSimple(llavesOrdenadas[indice], () =>
        adquirirRecursivo(indice + 1),
      );
    };

    return adquirirRecursivo(0);
  }

  async crear(dto: CrearCitaDto, user?: any) {
    const llavesReserva = [`pac:${dto.pacienteId}`, `psi:${dto.psicologoId}`];
    return this.ejecutarConBloqueoMultiple(llavesReserva, async (llavesOrdenadas) => {
      if (user?.rol === Rol.PACIENTE && user?.paciente?.id && dto.pacienteId !== user.paciente.id) {
        throw new ForbiddenException('No tienes permiso para agendar citas a nombre de otro paciente');
      }
      const inicio = this.parsearFechaLima(dto.fechaHoraInicio);
      const fin = this.parsearFechaLima(dto.fechaHoraFin);
      const ahora = new Date();

      if (inicio < ahora) {
        throw new BadRequestException('No se puede registrar una cita en una fecha u hora pasada');
      }

      if (fin <= inicio) {
        throw new BadRequestException('La hora de fin debe ser posterior a la hora de inicio');
      }

      // 1. Validar que el psicólogo exista y esté activo
      const psicologo = await this.prisma.psicologo.findUnique({
        where: { id: dto.psicologoId },
      });
      if (!psicologo || !psicologo.estaActivo) {
        throw new BadRequestException('Psicólogo no disponible o inactivo');
      }

      // 2. Validar que el paciente exista
      const paciente = await this.prisma.paciente.findUnique({
        where: { id: dto.pacienteId },
        include: {
          citas: {
            select: { estado: true, tipoCita: true },
          },
        },
      });
      if (!paciente) {
        throw new NotFoundException('Paciente no encontrado');
      }

      const modalidad = dto.modalidad === ModalidadCita.VIRTUAL ? ModalidadCita.VIRTUAL : ModalidadCita.PRESENCIAL;
      let enlaceVideo: string | null = null;
      if (dto.enlaceVideo !== undefined && dto.enlaceVideo !== null && String(dto.enlaceVideo).trim() !== '') {
        const urlLimpia = String(dto.enlaceVideo).trim();
        if (!esUrlGoogleMeetValida(urlLimpia)) {
          throw new BadRequestException(
            'El enlace de videollamada debe ser una URL HTTPS válida del dominio permitido meet.google.com (ej. https://meet.google.com/abc-defg-hij)',
          );
        }
        if (user?.rol === Rol.PACIENTE) {
          throw new ForbiddenException(
            'El enlace de Google Meet debe ser asignado por el psicólogo o el personal del centro',
          );
        }
        if (modalidad === ModalidadCita.VIRTUAL) {
          enlaceVideo = urlLimpia;
        }
      }

      // 3. Ejecutar adquisición de advisory locks, validación de horario/cruces (con tx),
      //    validación de paquete y creación de la cita DENTRO de la misma transacción PostgreSQL.
      const ejecutarTransaccionCreacion = async (tx: any) => {
        if (typeof tx?.$executeRawUnsafe === 'function') {
          for (const llave of llavesOrdenadas) {
            await tx.$executeRawUnsafe(
              'SELECT pg_advisory_xact_lock(hashtext($1))',
              llave,
            );
          }
        }

        // Validación de horarios del centro, refrigerio, feriados, disponibilidad y cruces (psicólogo y paciente) usando tx
        await this.validarHorarioYCruces(
          {
            psicologoId: dto.psicologoId,
            pacienteId: dto.pacienteId,
            fechaHoraInicio: inicio,
            fechaHoraFin: fin,
          },
          tx,
        );

        let paquetePacienteId = dto.paquetePacienteId;
        let tienePaqueteActivo = false;

        if (paquetePacienteId) {
          const paquete = await tx.paquetePaciente.findUnique({
            where: { id: paquetePacienteId },
          });
          // 1. Validar primero existencia y pertenencia al paciente antes de evaluar estado o vencimiento
          if (!paquete || paquete.pacienteId !== dto.pacienteId) {
            throw new BadRequestException('El paquete seleccionado no es válido o no pertenece al paciente');
          }
          // 2. Validar estado de pago, expiración y disponibilidad de sesiones
          if (paquete.estado === EstadoPaquete.PENDIENTE_PAGO) {
            throw new BadRequestException(
              'El paquete del paciente está pendiente de pago. No se pueden agendar sesiones hasta confirmar el pago',
            );
          }
          if (paquete.fechaExpiracion && paquete.fechaExpiracion < new Date()) {
            await tx.paquetePaciente.update({
              where: { id: paquete.id },
              data: { estado: EstadoPaquete.VENCIDO },
            });
            throw new BadRequestException('El paquete del paciente ha expirado. Por favor, adquiera uno nuevo.');
          }
          if (paquete.estado === EstadoPaquete.VENCIDO) {
            throw new BadRequestException('El paquete del paciente ha expirado. Por favor, adquiera uno nuevo.');
          }
          if (paquete.estado !== EstadoPaquete.ACTIVO || paquete.sesionesRestantes <= 0) {
            throw new BadRequestException('El paquete seleccionado no es válido o no cuenta con sesiones disponibles');
          }
          if (paquete.psicologoId && paquete.psicologoId !== dto.psicologoId) {
            throw new BadRequestException(
              'El paquete de sesiones está vinculado al psicólogo tratante original. Para cambiar de terapeuta, solicite una transferencia de caso en recepción.',
            );
          }
          if (!paquete.psicologoId) {
            await tx.paquetePaciente.update({
              where: { id: paquete.id },
              data: { psicologoId: dto.psicologoId },
            });
          }
          tienePaqueteActivo = true;
        } else {
          const paquetePendiente = await tx.paquetePaciente.findFirst({
            where: {
              pacienteId: dto.pacienteId,
              estado: EstadoPaquete.PENDIENTE_PAGO,
            },
          });

          const paqueteDisponible = await tx.paquetePaciente.findFirst({
            where: {
              pacienteId: dto.pacienteId,
              estado: EstadoPaquete.ACTIVO,
              sesionesRestantes: { gt: 0 },
            },
            orderBy: { fechaCompra: 'asc' },
          });

          if (paqueteDisponible) {
            if (paqueteDisponible.fechaExpiracion && paqueteDisponible.fechaExpiracion < new Date()) {
              await tx.paquetePaciente.update({
                where: { id: paqueteDisponible.id },
                data: { estado: EstadoPaquete.VENCIDO },
              });
              throw new BadRequestException('El paquete del paciente ha expirado. Por favor, adquiera uno nuevo.');
            }
            if (paqueteDisponible.psicologoId && paqueteDisponible.psicologoId !== dto.psicologoId) {
              throw new BadRequestException(
                'El paquete de sesiones está vinculado al psicólogo tratante original. Para cambiar de terapeuta, solicite una transferencia de caso en recepción.',
              );
            }
            if (!paqueteDisponible.psicologoId) {
              await tx.paquetePaciente.update({
                where: { id: paqueteDisponible.id },
                data: { psicologoId: dto.psicologoId },
              });
            }
            paquetePacienteId = paqueteDisponible.id;
            tienePaqueteActivo = true;
          } else if (paquetePendiente) {
            throw new BadRequestException(
              'El paquete del paciente está pendiente de pago. No se pueden agendar sesiones hasta confirmar el pago',
            );
          } else {
            const paqueteVencido = await tx.paquetePaciente.findFirst({
              where: {
                pacienteId: dto.pacienteId,
                OR: [
                  { estado: EstadoPaquete.VENCIDO },
                  { estado: EstadoPaquete.ACTIVO, fechaExpiracion: { lt: new Date() } },
                ],
              },
            });
            if (paqueteVencido) {
              if (paqueteVencido.estado !== EstadoPaquete.VENCIDO) {
                await tx.paquetePaciente.update({
                  where: { id: paqueteVencido.id },
                  data: { estado: EstadoPaquete.VENCIDO },
                });
              }
              throw new BadRequestException('El paquete del paciente ha expirado. Por favor, adquiera uno nuevo.');
            }

            const yaTieneEvaluacion = (paciente.citas || []).some(
              (c: any) =>
                c.tipoCita === TipoCita.EVALUACION &&
                (c.estado === EstadoCita.PROGRAMADA || c.estado === EstadoCita.ATENDIDA),
            );
            if (yaTieneEvaluacion) {
              throw new BadRequestException(
                'Ya tienes una evaluación registrada. Para continuar, adquiere un paquete en recepción.',
              );
            }
          }
        }

        // Inferencia de Machine Learning (No-Show Prediction)
        const hoy = new Date();
        const diffDias = Math.max(0, Math.ceil((inicio.getTime() - hoy.getTime()) / (1000 * 60 * 60 * 24)));
        const fechaLimaMl = new Date(inicio.toLocaleString('en-US', { timeZone: 'America/Lima' }));
        const diaSemanaIndex = (fechaLimaMl.getDay() + 6) % 7; // 0: Lunes, 6: Domingo
        const hora = fechaLimaMl.getHours();
        const turno = hora < 13 ? 0 : hora < 18 ? 1 : 2;

        const inasistenciasPrevias = (paciente.citas || []).filter((c: any) => c.estado === EstadoCita.NO_ASISTIO).length;
        const citasPrevias = (paciente.citas || []).filter((c: any) => c.estado === EstadoCita.ATENDIDA).length;

        const prediccionMl = this.mlService.predecirInasistencia({
          diasAnticipacion: diffDias,
          tienePaquete: tienePaqueteActivo,
          inasistenciasPrevias,
          citasPrevias,
          diaSemana: diaSemanaIndex,
          turno,
        });

        const tipoCita =
          dto.tipoCita ?? (tienePaqueteActivo ? TipoCita.TERAPIA : TipoCita.EVALUACION);
        const citaId = randomUUID();

        const creada = await tx.cita.create({
          data: {
            id: citaId,
            tipoCita,
            modalidad,
            enlaceVideo,
            pacienteId: dto.pacienteId,
            psicologoId: dto.psicologoId,
            paquetePacienteId: paquetePacienteId || null,
            fechaHoraInicio: inicio,
            fechaHoraFin: fin,
            estado: EstadoCita.PROGRAMADA,
            motivoConsulta: dto.motivoConsulta,
            probabilidadInasistencia: prediccionMl.probabilidad,
            nivelRiesgoInasistencia: prediccionMl.nivelRiesgo,
          },
          include: {
            paciente: { select: PACIENTE_CITA_SELECT },
            psicologo: { select: PSICOLOGO_CITA_SELECT },
            paquetePaciente: { select: PAQUETE_PACIENTE_CITA_SELECT },
          },
        });

        return { creada, prediccionMl };
      };

      const { creada: citaCreada, prediccionMl } =
        typeof (this.prisma as any).$transaction === 'function'
          ? await this.prisma.$transaction(async (tx) => ejecutarTransaccionCreacion(tx))
          : await ejecutarTransaccionCreacion(this.prisma);

      // Notificación inmediata al paciente (Consola + Telegram)
      this.notificacionesService.enviarConfirmacion(paciente, citaCreada);

      // Acción automática ML: Si el riesgo de inasistencia es ALTO (o probabilidad > 0.60), enviar correo de confirmación obligatoria
      if (
        prediccionMl.nivelRiesgo === NivelRiesgo.ALTO ||
        Number(prediccionMl.probabilidad) > 0.6
      ) {
        this.notificacionesService.enviarConfirmacionObligatoria(paciente, citaCreada);
      }

      return citaCreada;
    });
  }

  async enviarRecordatorioManual(id: string, user?: any) {
    if (user?.rol === Rol.PACIENTE) {
      throw new ForbiddenException('El paciente no tiene permiso para enviar recordatorios administrativos');
    }

    const cita = await this.prisma.cita.findUnique({
      where: { id },
      include: {
        paciente: true,
        psicologo: true,
        paquetePaciente: { include: { paquete: true } },
      },
    });

    if (!cita) {
      throw new NotFoundException('Cita no encontrada');
    }

    if (user?.rol === Rol.PSICOLOGO && (!user?.psicologo?.id || cita.psicologoId !== user.psicologo.id)) {
      throw new ForbiddenException('Solo puede enviar recordatorios de citas de su propia agenda');
    }

    await this.notificacionesService.enviarConfirmacionObligatoria(cita.paciente, cita);

    return {
      mensaje: 'Recordatorio de confirmación obligatoria enviado exitosamente.',
      citaId: cita.id,
    };
  }

  async actualizarEnlaceVideo(id: string, dto: ActualizarEnlaceVideoDto, user?: any) {
    if (!user || user.rol === Rol.PACIENTE) {
      throw new ForbiddenException('No tiene permiso para registrar o modificar enlaces de videollamada');
    }

    const cita = await this.prisma.cita.findUnique({
      where: { id },
      select: {
        id: true,
        psicologoId: true,
        modalidad: true,
        estado: true,
      },
    });

    if (!cita) {
      throw new NotFoundException('Cita no encontrada');
    }

    if (user.rol === Rol.PSICOLOGO && (!user.psicologo?.id || cita.psicologoId !== user.psicologo.id)) {
      throw new ForbiddenException('Solo puede configurar enlaces de videollamada en citas de su propia agenda');
    }

    let enlaceLimpio: string | null = null;
    if (dto?.enlaceVideo !== undefined && dto?.enlaceVideo !== null && String(dto.enlaceVideo).trim() !== '') {
      enlaceLimpio = String(dto.enlaceVideo).trim();
      if (!esUrlGoogleMeetValida(enlaceLimpio)) {
        throw new BadRequestException(
          'El enlace de videollamada debe ser una URL HTTPS válida del dominio permitido meet.google.com (ej. https://meet.google.com/abc-defg-hij)',
        );
      }
    }

    return this.prisma.cita.update({
      where: { id },
      data: {
        enlaceVideo: enlaceLimpio,
        ...(enlaceLimpio ? { modalidad: ModalidadCita.VIRTUAL } : {}),
      },
      select: {
        id: true,
        modalidad: true,
        enlaceVideo: true,
        psicologoId: true,
        pacienteId: true,
      },
    });
  }

  async listarPorFecha(fechaStr?: string, psicologoId?: string, user?: any) {
    let whereClause: any = {};

    if (fechaStr) {
      const fechaBase = fechaStr.split('T')[0];
      const inicioDia = new Date(`${fechaBase}T00:00:00.000-05:00`);
      const finDia = new Date(`${fechaBase}T23:59:59.999-05:00`);

      whereClause.fechaHoraInicio = {
        gte: inicioDia,
        lte: finDia,
      };
    }

    if (user?.rol === Rol.PSICOLOGO) {
      if (!user?.psicologo?.id) {
        throw new ForbiddenException('Perfil de psicólogo no válido');
      }
      whereClause.psicologoId = user.psicologo.id;
    } else if (user?.rol === Rol.PACIENTE) {
      if (!user?.paciente?.id) {
        throw new ForbiddenException('Perfil de paciente no válido');
      }
      whereClause.pacienteId = user.paciente.id;
    } else if (psicologoId) {
      whereClause.psicologoId = psicologoId;
    }

    // RECEPCIONISTA y PACIENTE nunca reciben evolucionClinica en GET /citas.
    // PSICOLOGO y ADMINISTRADOR solo reciben el identificador/indicador (sin contenido clínico SOAP),
    // manteniendo el acceso al contenido exclusivamente mediante GET /citas/:id/evolucion.
    const puedeRecibirIndicadorEvolucion =
      user?.rol === Rol.PSICOLOGO || user?.rol === Rol.ADMINISTRADOR;
    const esPaciente = user?.rol === Rol.PACIENTE;

    return this.prisma.cita.findMany({
      where: whereClause,
      select: {
        id: true,
        pacienteId: true,
        psicologoId: true,
        paquetePacienteId: true,
        tipoCita: true,
        modalidad: true,
        enlaceVideo: true,
        fechaHoraInicio: true,
        fechaHoraFin: true,
        estado: true,
        motivoConsulta: true,
        notaCancelacion: true,
        ...(!esPaciente
          ? {
              probabilidadInasistencia: true,
              nivelRiesgoInasistencia: true,
            }
          : {}),
        creadoEn: true,
        actualizadoEn: true,
        paciente: { select: PACIENTE_CITA_SELECT },
        psicologo: { select: PSICOLOGO_CITA_SELECT },
        paquetePaciente: { select: PAQUETE_PACIENTE_CITA_SELECT },
        pago: { select: PAGO_CITA_SELECT },
        ...(puedeRecibirIndicadorEvolucion
          ? {
              evolucionClinica: {
                select: {
                  id: true,
                  citaId: true,
                  fechaSesion: true,
                },
              },
            }
          : {}),
      },
      orderBy: { fechaHoraInicio: 'asc' },
    });
  }

  async listarHorariosOcupados(fechaStr?: string, psicologoId?: string) {
    const whereClause: any = {
      estado: { notIn: [EstadoCita.CANCELADA, EstadoCita.REPROGRAMADA] },
    };

    if (fechaStr) {
      const fechaBase = fechaStr.split('T')[0];
      const inicioDia = new Date(`${fechaBase}T00:00:00.000-05:00`);
      const finDia = new Date(`${fechaBase}T23:59:59.999-05:00`);
      whereClause.fechaHoraInicio = {
        gte: inicioDia,
        lte: finDia,
      };
    }

    if (psicologoId) {
      whereClause.psicologoId = psicologoId;
    }

    return this.prisma.cita.findMany({
      where: whereClause,
      select: {
        id: true,
        psicologoId: true,
        fechaHoraInicio: true,
        fechaHoraFin: true,
        estado: true,
      },
      orderBy: { fechaHoraInicio: 'asc' },
    });
  }

  async obtenerEstadisticasPsicologo(user?: any, psicologoIdQuery?: string) {
    if (user?.rol === Rol.PSICOLOGO) {
      if (!user?.psicologo?.id) {
        throw new ForbiddenException('Perfil de psicólogo no válido');
      }
      if (psicologoIdQuery && psicologoIdQuery !== user.psicologo.id) {
        throw new ForbiddenException('No tiene permiso para acceder a estadísticas ni evoluciones de otro psicólogo');
      }
    }

    const targetPsicologoId =
      user?.rol === Rol.PSICOLOGO
        ? user.psicologo.id
        : psicologoIdQuery || undefined;

    const whereClause = targetPsicologoId ? { psicologoId: targetPsicologoId } : {};

    const todasCitas = await this.prisma.cita.findMany({
      where: whereClause,
      select: {
        id: true,
        pacienteId: true,
        psicologoId: true,
        paquetePacienteId: true,
        tipoCita: true,
        modalidad: true,
        enlaceVideo: true,
        fechaHoraInicio: true,
        fechaHoraFin: true,
        estado: true,
        motivoConsulta: true,
        notaCancelacion: true,
        probabilidadInasistencia: true,
        nivelRiesgoInasistencia: true,
        paciente: { select: PACIENTE_CITA_SELECT },
        psicologo: { select: PSICOLOGO_CITA_SELECT },
        paquetePaciente: { select: PAQUETE_PACIENTE_CITA_SELECT },
        // En el endpoint de estadísticas solo se expone metadato no clínico de la evolución
        // (sin notaEvolucion, observacionesConductuales, tecnicasUtilizadas ni tareasCasa).
        // El acceso al contenido clínico SOAP se realiza exclusivamente por los endpoints auditados.
        evolucionClinica: {
          select: {
            id: true,
            citaId: true,
            pacienteId: true,
            psicologoId: true,
            fechaSesion: true,
            creadoEn: true,
            actualizadoEn: true,
          },
        },
      },
      orderBy: { fechaHoraInicio: 'desc' },
    });

    const ahora = new Date();
    const inicioMes = new Date(ahora.getFullYear(), ahora.getMonth(), 1, 0, 0, 0, 0);
    const finMes = new Date(ahora.getFullYear(), ahora.getMonth() + 1, 0, 23, 59, 59, 999);

    const sesionesAtendidasMes = todasCitas.filter((c) => {
      const f = new Date(c.fechaHoraInicio);
      return c.estado === EstadoCita.ATENDIDA && f >= inicioMes && f <= finMes;
    }).length;

    const pacientesUnicosMap = new Map<string, any>();
    for (const c of todasCitas) {
      if (!c.paciente) continue;
      if (!pacientesUnicosMap.has(c.pacienteId)) {
        pacientesUnicosMap.set(c.pacienteId, {
          paciente: c.paciente,
          totalCitas: 0,
          citasAtendidas: 0,
          inasistencias: 0,
          ultimaCita: c.fechaHoraInicio,
          citas: [],
          notasSoap: [],
        });
      }
      const item = pacientesUnicosMap.get(c.pacienteId);
      item.totalCitas += 1;
      if (c.estado === EstadoCita.ATENDIDA) item.citasAtendidas += 1;
      if (c.estado === EstadoCita.NO_ASISTIO) item.inasistencias += 1;
      item.citas.push(c);
      if (c.evolucionClinica) {
        item.notasSoap.push({
          ...c.evolucionClinica,
          cita: c,
          fechaHoraInicio: c.fechaHoraInicio,
          fechaHoraFin: c.fechaHoraFin,
          tipoCita: c.tipoCita,
        });
      }
    }

    const pacientesActivos = pacientesUnicosMap.size;
    const totalInasistencias = todasCitas.filter((c) => c.estado === EstadoCita.NO_ASISTIO).length;
    const totalAtendidas = todasCitas.filter((c) => c.estado === EstadoCita.ATENDIDA).length;
    const baseTasa = totalAtendidas + totalInasistencias;
    const tasaInasistencia = baseTasa > 0 ? Math.round((totalInasistencias / baseTasa) * 100) : 0;

    const sesionesPorSemana: {
      etiqueta: string;
      rango: string;
      atendidas: number;
      programadas: number;
      noAsistio: number;
      total: number;
    }[] = [];

    const diaActual = ahora.getDay();
    const diffLunes = ahora.getDate() - diaActual + (diaActual === 0 ? -6 : 1);
    const lunesActual = new Date(ahora.getFullYear(), ahora.getMonth(), diffLunes, 0, 0, 0, 0);

    for (let i = 3; i >= 0; i--) {
      const inicioSem = new Date(lunesActual);
      inicioSem.setDate(inicioSem.getDate() - i * 7);
      const finSem = new Date(inicioSem);
      finSem.setDate(finSem.getDate() + 6);
      finSem.setHours(23, 59, 59, 999);

      const citasSem = todasCitas.filter((c) => {
        const f = new Date(c.fechaHoraInicio);
        return f >= inicioSem && f <= finSem;
      });

      const atendidasSem = citasSem.filter((c) => c.estado === EstadoCita.ATENDIDA).length;
      const programadasSem = citasSem.filter(
        (c) => c.estado === EstadoCita.PROGRAMADA || c.estado === EstadoCita.CONFIRMADA,
      ).length;
      const noAsistioSem = citasSem.filter((c) => c.estado === EstadoCita.NO_ASISTIO).length;
      const rangoStr = `${inicioSem.toLocaleDateString('es-PE', { day: '2-digit', month: 'short' })} - ${finSem.toLocaleDateString('es-PE', { day: '2-digit', month: 'short' })}`;

      sesionesPorSemana.push({
        etiqueta: i === 0 ? 'Esta semana' : `Hace ${i} sem.`,
        rango: rangoStr,
        atendidas: atendidasSem,
        programadas: programadasSem,
        noAsistio: noAsistioSem,
        total: atendidasSem + programadasSem + noAsistioSem,
      });
    }

    return {
      sesionesAtendidasMes,
      pacientesActivos,
      tasaInasistencia,
      totalInasistencias,
      totalAtendidas,
      totalCitas: todasCitas.length,
      sesionesPorSemana,
      pacientes: Array.from(pacientesUnicosMap.values()),
    };
  }

  async obtenerPorId(id: string, user?: any) {
    const cita = await this.prisma.cita.findUnique({
      where: { id },
      select: {
        id: true,
        pacienteId: true,
        psicologoId: true,
        paquetePacienteId: true,
        tipoCita: true,
        modalidad: true,
        enlaceVideo: true,
        fechaHoraInicio: true,
        fechaHoraFin: true,
        estado: true,
        motivoConsulta: true,
        notaCancelacion: true,
        probabilidadInasistencia: true,
        nivelRiesgoInasistencia: true,
        creadoEn: true,
        actualizadoEn: true,
        paciente: { select: PACIENTE_CITA_SELECT },
        psicologo: { select: PSICOLOGO_CITA_SELECT },
        paquetePaciente: { select: PAQUETE_PACIENTE_CITA_SELECT },
        pago: { select: PAGO_CITA_SELECT },
        movimientosSesion: {
          select: {
            id: true,
            paquetePacienteId: true,
            citaId: true,
            tipo: true,
            cantidad: true,
            fecha: true,
            motivo: true,
          },
        },
      },
    });

    if (!cita) {
      throw new NotFoundException('Cita no encontrada');
    }

    if (user?.rol === Rol.PSICOLOGO && (!user?.psicologo?.id || cita.psicologoId !== user.psicologo.id)) {
      throw new ForbiddenException('No tiene permiso para ver esta cita');
    }

    if (user?.rol === Rol.PACIENTE && (!user?.paciente?.id || cita.pacienteId !== user.paciente.id)) {
      throw new ForbiddenException('No tiene permiso para ver esta cita');
    }

    return cita;
  }

  async reprogramar(id: string, dto: ReprogramarCitaDto, user?: any) {
    const cita = await this.prisma.cita.findUnique({ where: { id } });
    if (!cita) {
      throw new NotFoundException('Cita no encontrada');
    }

    if (user?.rol === Rol.PACIENTE) {
      if (!user?.paciente?.id || cita.pacienteId !== user.paciente.id) {
        throw new ForbiddenException('No tiene permiso para reprogramar la cita de otro paciente');
      }
      if (cita.estado !== EstadoCita.PROGRAMADA && cita.estado !== EstadoCita.CONFIRMADA) {
        throw new BadRequestException('Solo se pueden reprogramar citas en estado PROGRAMADA o CONFIRMADA');
      }
      const tiempoHastaInicio = new Date(cita.fechaHoraInicio).getTime() - Date.now();
      if (tiempoHastaInicio < 24 * 60 * 60 * 1000) {
        throw new BadRequestException(
          'Las reprogramaciones por parte del paciente deben realizarse con al menos 24 horas de anticipación',
        );
      }
    } else if (user?.rol === Rol.PSICOLOGO) {
      if (!user?.psicologo?.id || cita.psicologoId !== user.psicologo.id) {
        throw new ForbiddenException('Solo puede reprogramar citas de su propia agenda');
      }
    }

    if (cita.estado === EstadoCita.CANCELADA || cita.estado === EstadoCita.ATENDIDA || cita.estado === EstadoCita.NO_ASISTIO) {
      throw new BadRequestException(`No se puede reprogramar una cita en estado ${cita.estado}`);
    }

    const nuevaInicio = this.parsearFechaLima(dto.nuevaFechaHoraInicio);
    const nuevaFin = this.parsearFechaLima(dto.nuevaFechaHoraFin);
    const ahora = new Date();

    if (nuevaInicio < ahora) {
      throw new BadRequestException('No se puede reprogramar una cita a una fecha u hora pasada');
    }

    if (nuevaFin <= nuevaInicio) {
      throw new BadRequestException('La nueva hora de fin debe ser posterior a la de inicio');
    }

    // Considerar tanto el psicólogo de origen como el de destino (si se especificara), además del paciente.
    // Normalizar, deduplicar y ordenar lexicográficamente las llaves antes de adquirir los bloqueos.
    const psicologoOrigenId = cita.psicologoId;
    const psicologoDestinoId = (dto as any)?.nuevoPsicologoId || (dto as any)?.psicologoId || cita.psicologoId;
    const llavesReprogramacion = [
      `pac:${cita.pacienteId}`,
      `psi:${psicologoOrigenId}`,
      `psi:${psicologoDestinoId}`,
    ];

    return this.ejecutarConBloqueoMultiple(llavesReprogramacion, async (llavesOrdenadas) => {
      const actualizarCitaFn = async (tx: any) => {
        if (typeof tx?.$executeRawUnsafe === 'function') {
          for (const llave of llavesOrdenadas) {
            await tx.$executeRawUnsafe(
              'SELECT pg_advisory_xact_lock(hashtext($1))',
              llave,
            );
          }
        }

        // Ejecutar validación de horarios y cruces (psicólogo y paciente) DENTRO de la transacción usando tx
        await this.validarHorarioYCruces(
          {
            psicologoId: psicologoDestinoId,
            pacienteId: cita.pacienteId,
            fechaHoraInicio: nuevaInicio,
            fechaHoraFin: nuevaFin,
            citaIdExcluir: id,
          },
          tx,
        );

        return tx.cita.update({
          where: { id },
          data: {
            psicologoId: psicologoDestinoId,
            fechaHoraInicio: nuevaInicio,
            fechaHoraFin: nuevaFin,
            estado: EstadoCita.PROGRAMADA,
            notaCancelacion: dto.motivoReprogramacion
              ? `Reprogramada: ${dto.motivoReprogramacion}`
              : cita.notaCancelacion,
          },
          include: {
            paciente: { select: PACIENTE_CITA_SELECT },
            psicologo: { select: PSICOLOGO_CITA_SELECT },
          },
        });
      };

      return typeof (this.prisma as any).$transaction === 'function'
        ? await this.prisma.$transaction(async (tx) => actualizarCitaFn(tx))
        : await actualizarCitaFn(this.prisma);
    });
  }

  async confirmarCita(id: string, user?: any) {
    const cita = await this.prisma.cita.findUnique({
      where: { id },
      include: {
        paciente: { select: PACIENTE_CITA_SELECT },
        psicologo: { select: PSICOLOGO_CITA_SELECT },
      },
    });

    if (!cita) {
      throw new NotFoundException('Cita no encontrada');
    }

    if (user?.rol === Rol.PACIENTE) {
      if (!user?.paciente?.id || cita.pacienteId !== user.paciente.id) {
        throw new ForbiddenException('No tiene permiso para confirmar la cita de otro paciente');
      }
    } else if (user?.rol === Rol.PSICOLOGO) {
      if (!user?.psicologo?.id || cita.psicologoId !== user.psicologo.id) {
        throw new ForbiddenException('No tiene permiso para confirmar una cita ajena');
      }
    }

    if (cita.estado === EstadoCita.CONFIRMADA) {
      return cita;
    }

    if (cita.estado !== EstadoCita.PROGRAMADA) {
      throw new BadRequestException(`Solo se pueden confirmar citas programadas (estado actual: ${cita.estado})`);
    }

    return this.prisma.cita.update({
      where: { id },
      data: { estado: EstadoCita.CONFIRMADA },
      include: {
        paciente: { select: PACIENTE_CITA_SELECT },
        psicologo: { select: PSICOLOGO_CITA_SELECT },
      },
    });
  }

  async cancelar(id: string, motivo: string, usuarioId?: string, user?: any) {
    const cita = await this.prisma.cita.findUnique({
      where: { id },
      include: {
        paquetePaciente: true,
        movimientosSesion: true,
      },
    });
    if (!cita) {
      throw new NotFoundException('Cita no encontrada');
    }
    if (user?.rol === Rol.PACIENTE) {
      if (!user?.paciente?.id || cita.pacienteId !== user.paciente.id) {
        throw new ForbiddenException('No tiene permiso para cancelar la cita de otro paciente');
      }
    } else if (user?.rol === Rol.PSICOLOGO) {
      if (!user?.psicologo?.id || cita.psicologoId !== user.psicologo.id) {
        throw new ForbiddenException('Solo puede cancelar citas de su propia agenda');
      }
    }
    if (cita.estado === EstadoCita.CANCELADA) {
      throw new BadRequestException('La cita ya se encuentra cancelada');
    }
    if (cita.estado === EstadoCita.ATENDIDA || cita.estado === EstadoCita.NO_ASISTIO) {
      throw new BadRequestException(`No se puede cancelar una cita en estado ${cita.estado}`);
    }

    const ahora = Date.now();
    const tiempoHastaInicio = new Date(cita.fechaHoraInicio).getTime() - ahora;
    const esCancelacionTardia = tiempoHastaInicio < 24 * 60 * 60 * 1000;

    const yaPenalizadaOConsumida = cita.movimientosSesion.some(
      (m) => m.tipo === TipoMovimientoSesion.PENALIZACION || m.tipo === TipoMovimientoSesion.CONSUMO,
    );

    // RN-22b & RN-23: Si cancela con menos de 24 horas y es terapia con paquete, aplica penalización
    if (esCancelacionTardia && cita.tipoCita === TipoCita.TERAPIA && cita.paquetePacienteId && cita.paquetePaciente) {
      return this.prisma.$transaction(async (tx) => {
        if (!yaPenalizadaOConsumida && cita.paquetePaciente!.sesionesRestantes > 0) {
          await tx.movimientoSesion.create({
            data: {
              paquetePacienteId: cita.paquetePacienteId!,
              citaId: id,
              tipo: TipoMovimientoSesion.PENALIZACION,
              cantidad: -1,
              motivo: 'Cancelación tardía (<24h)',
            },
          });

          const consumidas = cita.paquetePaciente!.sesionesConsumidas + 1;
          const restantes = Math.max(0, cita.paquetePaciente!.sesionesRestantes - 1);
          const estado = restantes === 0 ? EstadoPaquete.AGOTADO : EstadoPaquete.ACTIVO;

          await tx.paquetePaciente.update({
            where: { id: cita.paquetePacienteId! },
            data: {
              sesionesConsumidas: consumidas,
              sesionesRestantes: restantes,
              estado,
            },
          });
        }

        return tx.cita.update({
          where: { id },
          data: {
            estado: EstadoCita.CANCELADA,
            notaCancelacion: motivo ? `Cancelación tardía (<24h): ${motivo}` : 'Cancelación tardía (<24h)',
          },
          include: {
            paciente: { select: PACIENTE_CITA_SELECT },
            psicologo: { select: PSICOLOGO_CITA_SELECT },
            paquetePaciente: { select: PAQUETE_PACIENTE_CITA_SELECT },
          },
        });
      });
    }

    return this.prisma.cita.update({
      where: { id },
      data: {
        estado: EstadoCita.CANCELADA,
        notaCancelacion: motivo,
      },
      include: {
        paciente: { select: PACIENTE_CITA_SELECT },
        psicologo: { select: PSICOLOGO_CITA_SELECT },
        paquetePaciente: { select: PAQUETE_PACIENTE_CITA_SELECT },
      },
    });
  }

  async marcarAsistencia(id: string, usuarioId?: string, user?: any) {
    if (user?.rol === Rol.PACIENTE) {
      throw new ForbiddenException('El paciente no tiene permiso para registrar asistencia');
    }

    const cita = await this.prisma.cita.findUnique({
      where: { id },
      include: {
        paquetePaciente: true,
        movimientosSesion: true,
      },
    });

    if (!cita) {
      throw new NotFoundException('Cita no encontrada');
    }

    if (user?.rol === Rol.PSICOLOGO && (!user?.psicologo?.id || cita.psicologoId !== user.psicologo.id)) {
      throw new ForbiddenException(
        'No tiene permiso para registrar la asistencia de una cita perteneciente a otro psicólogo',
      );
    }

    if (cita.estado === EstadoCita.ATENDIDA) {
      throw new BadRequestException('La cita ya fue marcada como atendida');
    }
    if (cita.estado !== EstadoCita.PROGRAMADA && cita.estado !== EstadoCita.CONFIRMADA) {
      throw new BadRequestException('Solo se puede marcar asistencia en citas programadas o confirmadas');
    }

    const ahora = new Date();
    const tiempoHastaInicio = new Date(cita.fechaHoraInicio).getTime() - ahora.getTime();
    const margenPermitidoMs = 30 * 60 * 1000; // 30 minutos

    if (tiempoHastaInicio > margenPermitidoMs) {
      throw new BadRequestException(
        'No se puede marcar asistencia anticipada. La cita está programada para una fecha u hora futura.',
      );
    }

    // RN-02: La sesión de evaluación NO descuenta sesiones de paquete
    if (cita.tipoCita === TipoCita.EVALUACION) {
      return this.prisma.cita.update({
        where: { id },
        data: { estado: EstadoCita.ATENDIDA },
        include: {
          paciente: { select: PACIENTE_CITA_SELECT },
          psicologo: { select: PSICOLOGO_CITA_SELECT },
          paquetePaciente: { select: PAQUETE_PACIENTE_CITA_SELECT },
        },
      });
    }

    // RN-46: Anti-doble descuento para citas de TERAPIA
    const movimientoPrevio = cita.movimientosSesion.find(
      (m) => m.tipo === TipoMovimientoSesion.CONSUMO || m.tipo === TipoMovimientoSesion.PENALIZACION,
    );

    if (cita.paquetePacienteId && cita.paquetePaciente) {
      if (cita.paquetePaciente.estado === EstadoPaquete.PENDIENTE_PAGO) {
        throw new BadRequestException('El paquete del paciente está pendiente de pago. No se pueden procesar asistencias hasta confirmar el pago');
      }
      if (cita.paquetePaciente.fechaExpiracion && cita.paquetePaciente.fechaExpiracion < new Date()) {
        await this.prisma.paquetePaciente.update({
          where: { id: cita.paquetePaciente.id },
          data: { estado: EstadoPaquete.VENCIDO },
        });
        throw new BadRequestException('El paquete del paciente ha expirado. Por favor, adquiera uno nuevo.');
      }
      if (cita.paquetePaciente.estado === EstadoPaquete.VENCIDO) {
        throw new BadRequestException('El paquete del paciente ha expirado. Por favor, adquiera uno nuevo.');
      }
      if (!movimientoPrevio && cita.paquetePaciente.sesionesRestantes <= 0) {
        throw new BadRequestException('El paquete de sesiones no cuenta con saldo disponible');
      }

      return this.prisma.$transaction(async (tx) => {
        if (!movimientoPrevio) {
          await tx.movimientoSesion.create({
            data: {
              paquetePacienteId: cita.paquetePacienteId!,
              citaId: id,
              tipo: TipoMovimientoSesion.CONSUMO,
              cantidad: -1,
              motivo: 'Asistencia a terapia',
            },
          });

          const consumidas = cita.paquetePaciente!.sesionesConsumidas + 1;
          const restantes = Math.max(0, cita.paquetePaciente!.sesionesRestantes - 1);
          const estado = restantes === 0 ? EstadoPaquete.AGOTADO : EstadoPaquete.ACTIVO;

          await tx.paquetePaciente.update({
            where: { id: cita.paquetePacienteId! },
            data: {
              sesionesConsumidas: consumidas,
              sesionesRestantes: restantes,
              estado,
            },
          });
        }

        return tx.cita.update({
          where: { id },
          data: { estado: EstadoCita.ATENDIDA },
          include: {
            paciente: { select: PACIENTE_CITA_SELECT },
            psicologo: { select: PSICOLOGO_CITA_SELECT },
            paquetePaciente: { select: PAQUETE_PACIENTE_CITA_SELECT },
          },
        });
      });
    }

    // Si es terapia sin paquete (pago individual / pendiente)
    return this.prisma.cita.update({
      where: { id },
      data: { estado: EstadoCita.ATENDIDA },
      include: {
        paciente: { select: PACIENTE_CITA_SELECT },
        psicologo: { select: PSICOLOGO_CITA_SELECT },
        paquetePaciente: { select: PAQUETE_PACIENTE_CITA_SELECT },
      },
    });
  }

  async marcarNoAsistio(id: string, usuarioId?: string, user?: any) {
    if (user?.rol === Rol.PACIENTE) {
      throw new ForbiddenException('El paciente no tiene permiso para registrar inasistencias');
    }

    const cita = await this.prisma.cita.findUnique({
      where: { id },
      include: {
        paquetePaciente: true,
        movimientosSesion: true,
      },
    });

    if (!cita) {
      throw new NotFoundException('Cita no encontrada');
    }

    if (user?.rol === Rol.PSICOLOGO && (!user?.psicologo?.id || cita.psicologoId !== user.psicologo.id)) {
      throw new ForbiddenException(
        'No tiene permiso para registrar la inasistencia de una cita perteneciente a otro psicólogo',
      );
    }
    if (cita.estado === EstadoCita.NO_ASISTIO) {
      throw new BadRequestException('La cita ya fue marcada como no asistida');
    }
    if (cita.estado !== EstadoCita.PROGRAMADA && cita.estado !== EstadoCita.CONFIRMADA) {
      throw new BadRequestException('Solo se puede marcar inasistencia en citas programadas o confirmadas');
    }

    const tienePenalizacion = cita.movimientosSesion.some(
      (m) => m.tipo === TipoMovimientoSesion.PENALIZACION || m.tipo === TipoMovimientoSesion.CONSUMO,
    );

    if (cita.tipoCita === TipoCita.TERAPIA && cita.paquetePacienteId && cita.paquetePaciente) {
      return this.prisma.$transaction(async (tx) => {
        if (!tienePenalizacion && cita.paquetePaciente!.sesionesRestantes > 0) {
          await tx.movimientoSesion.create({
            data: {
              paquetePacienteId: cita.paquetePacienteId!,
              citaId: id,
              tipo: TipoMovimientoSesion.PENALIZACION,
              cantidad: -1,
              motivo: 'Inasistencia a terapia',
            },
          });

          const consumidas = cita.paquetePaciente!.sesionesConsumidas + 1;
          const restantes = Math.max(0, cita.paquetePaciente!.sesionesRestantes - 1);
          const estado = restantes === 0 ? EstadoPaquete.AGOTADO : EstadoPaquete.ACTIVO;

          await tx.paquetePaciente.update({
            where: { id: cita.paquetePacienteId! },
            data: {
              sesionesConsumidas: consumidas,
              sesionesRestantes: restantes,
              estado,
            },
          });
        }

        return tx.cita.update({
          where: { id },
          data: { estado: EstadoCita.NO_ASISTIO },
          include: {
            paciente: { select: PACIENTE_CITA_SELECT },
            psicologo: { select: PSICOLOGO_CITA_SELECT },
            paquetePaciente: { select: PAQUETE_PACIENTE_CITA_SELECT },
          },
        });
      });
    }

    return this.prisma.cita.update({
      where: { id },
      data: { estado: EstadoCita.NO_ASISTIO },
      include: {
        paciente: { select: PACIENTE_CITA_SELECT },
        psicologo: { select: PSICOLOGO_CITA_SELECT },
        paquetePaciente: { select: PAQUETE_PACIENTE_CITA_SELECT },
      },
    });
  }

  async revertirCita(id: string, usuarioId?: string, user?: any, ipCliente?: string) {
    if (user && user.rol !== Rol.ADMINISTRADOR) {
      throw new ForbiddenException('Solo el administrador puede revertir citas');
    }

    const cita = await this.prisma.cita.findUnique({
      where: { id },
      include: {
        paquetePaciente: true,
        movimientosSesion: true,
      },
    });

    if (!cita) {
      throw new NotFoundException('Cita no encontrada');
    }

    const movimientoConsumoOPenalizacion = cita.movimientosSesion.find(
      (m) => m.tipo === TipoMovimientoSesion.CONSUMO || m.tipo === TipoMovimientoSesion.PENALIZACION,
    );

    if (!movimientoConsumoOPenalizacion) {
      throw new BadRequestException('La cita no tiene movimientos de consumo o penalización para revertir');
    }

    const yaRevertida = cita.movimientosSesion.some(
      (m) => m.tipo === TipoMovimientoSesion.REVERSION,
    );

    if (yaRevertida) {
      throw new BadRequestException('La cita ya fue revertida anteriormente');
    }

    if (!cita.paquetePacienteId || !cita.paquetePaciente) {
      throw new BadRequestException('La cita no cuenta con un paquete de sesiones asociado');
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.movimientoSesion.create({
        data: {
          paquetePacienteId: cita.paquetePacienteId!,
          citaId: id,
          tipo: TipoMovimientoSesion.REVERSION,
          cantidad: 1,
          motivo: 'Reversión administrativa',
        },
      });

      const consumidas = Math.max(0, cita.paquetePaciente!.sesionesConsumidas - 1);
      const restantes = cita.paquetePaciente!.sesionesRestantes + 1;

      await tx.paquetePaciente.update({
        where: { id: cita.paquetePacienteId! },
        data: {
          sesionesConsumidas: consumidas,
          sesionesRestantes: restantes,
          estado: EstadoPaquete.ACTIVO,
        },
      });

      const citaActualizada = await tx.cita.update({
        where: { id },
        data: { estado: EstadoCita.PROGRAMADA },
        include: {
          paciente: { select: PACIENTE_CITA_SELECT },
          psicologo: { select: PSICOLOGO_CITA_SELECT },
          paquetePaciente: { select: PAQUETE_PACIENTE_CITA_SELECT },
        },
      });

      if (usuarioId) {
        await tx.logAuditoria.create({
          data: {
            usuarioId,
            accion: 'REVERTIR_CITA',
            entidadAfectada: 'Cita',
            entidadId: id,
            detalles: `Reversión administrativa de cita ${id}: restituida 1 sesión al paquete ${cita.paquetePacienteId}`,
            ip: ipCliente || null,
          },
        });
      }

      return citaActualizada;
    });
  }

  async guardarEvolucion(citaId: string, dto: GuardarEvolucionDto, user?: any, ipCliente?: string) {
    if (!user || user.rol !== Rol.PSICOLOGO) {
      throw new ForbiddenException('Solo un psicólogo autorizado puede registrar o modificar notas clínicas');
    }

    if (!dto || typeof dto !== 'object' || Array.isArray(dto)) {
      throw new BadRequestException('Los datos de la evolución clínica no son válidos');
    }

    const camposPermitidos = new Set([
      'motivoConsulta',
      'notaEvolucion',
      'tecnicasUtilizadas',
      'observacionesConductuales',
      'tareasCasa',
      'fechaSesion',
    ]);
    for (const k of Object.keys(dto)) {
      if (!camposPermitidos.has(k)) {
        throw new BadRequestException(`Propiedad no permitida en evolución clínica: ${k}`);
      }
    }

    if (
      typeof dto.motivoConsulta !== 'string' ||
      dto.motivoConsulta.trim().length < 3 ||
      dto.motivoConsulta.trim().length > 1000
    ) {
      throw new BadRequestException(
        'El motivo de consulta es obligatorio y debe tener entre 3 y 1000 caracteres',
      );
    }

    if (
      typeof dto.notaEvolucion !== 'string' ||
      dto.notaEvolucion.trim().length < 5 ||
      dto.notaEvolucion.trim().length > 10000
    ) {
      throw new BadRequestException(
        'La nota de evolución SOAP es obligatoria y debe tener entre 5 y 10000 caracteres',
      );
    }

    const camposOpcionalesTexto: Array<keyof GuardarEvolucionDto> = [
      'tecnicasUtilizadas',
      'observacionesConductuales',
      'tareasCasa',
    ];
    for (const campo of camposOpcionalesTexto) {
      const valor = dto[campo];
      if (valor !== undefined && valor !== null) {
        if (typeof valor !== 'string' || valor.length > 2000) {
          throw new BadRequestException(
            `El campo ${campo} debe ser texto y no exceder los 2000 caracteres`,
          );
        }
      }
    }

    let fechaSesionValidada: Date | undefined = undefined;
    if (dto.fechaSesion !== undefined && dto.fechaSesion !== null) {
      if (typeof dto.fechaSesion !== 'string' || dto.fechaSesion.trim().length === 0) {
        throw new BadRequestException('La fecha de sesión debe tener un formato ISO8601 válido');
      }
      const fechaStr = dto.fechaSesion.trim();
      const formatoIsoRegex =
        /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])(?:T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)?)?$/;
      const parsedMs = Date.parse(fechaStr);
      if (!formatoIsoRegex.test(fechaStr) || Number.isNaN(parsedMs)) {
        throw new BadRequestException('La fecha de sesión debe tener un formato ISO8601 válido');
      }
      fechaSesionValidada = new Date(parsedMs);
    }

    const datosLimpios: {
      motivoConsulta: string;
      notaEvolucion: string;
      tecnicasUtilizadas: string | null;
      observacionesConductuales: string | null;
      tareasCasa: string | null;
      fechaSesion?: Date;
    } = {
      motivoConsulta: dto.motivoConsulta.trim(),
      notaEvolucion: dto.notaEvolucion.trim(),
      tecnicasUtilizadas: dto.tecnicasUtilizadas ? dto.tecnicasUtilizadas.trim() : null,
      observacionesConductuales: dto.observacionesConductuales
        ? dto.observacionesConductuales.trim()
        : null,
      tareasCasa: dto.tareasCasa ? dto.tareasCasa.trim() : null,
      ...(fechaSesionValidada ? { fechaSesion: fechaSesionValidada } : {}),
    };

    // Transacción atómica: garantiza que la creación/actualización de la evolución clínica
    // y su registro en logs_auditoria se confirmen o reviertan juntos.
    return this.prisma.$transaction(async (tx) => {
      const cita = await tx.cita.findUnique({
        where: { id: citaId },
        include: { evolucionClinica: true },
      });

      if (!cita) {
        throw new NotFoundException('Cita no encontrada');
      }

      if (!user.psicologo?.id || cita.psicologoId !== user.psicologo.id) {
        throw new ForbiddenException('Solo el psicólogo tratante puede acceder a esta nota');
      }

      if (cita.evolucionClinica) {
        const evolucion = await tx.evolucionClinica.update({
          where: { id: cita.evolucionClinica.id },
          data: datosLimpios,
        });

        await tx.logAuditoria.create({
          data: {
            usuarioId: user.id,
            accion: 'MODIFICAR_EVOLUCION',
            entidadAfectada: 'EvolucionClinica',
            entidadId: evolucion.id,
            detalles: `Modificación de nota clínica SOAP para cita ${citaId}`,
            ip: ipCliente || null,
          },
        });

        return evolucion;
      }

      const evolucion = await tx.evolucionClinica.create({
        data: {
          citaId,
          pacienteId: cita.pacienteId,
          psicologoId: cita.psicologoId,
          ...datosLimpios,
        },
      });

      await tx.logAuditoria.create({
        data: {
          usuarioId: user.id,
          accion: 'CREAR_EVOLUCION',
          entidadAfectada: 'EvolucionClinica',
          entidadId: evolucion.id,
          detalles: `Creación de nota clínica SOAP para cita ${citaId}`,
          ip: ipCliente || null,
        },
      });

      return evolucion;
    });
  }

  async obtenerEvolucion(citaId: string, user?: any, ipCliente?: string) {
    if (!user || user.rol !== Rol.PSICOLOGO) {
      throw new ForbiddenException(
        'Conforme a RN-26 y RN-49, el contenido clínico de las notas SOAP es confidencial y exclusivo del psicólogo tratante. El administrador solo tiene acceso a los registros de auditoría.',
      );
    }

    const cita = await this.prisma.cita.findUnique({
      where: { id: citaId },
      select: {
        id: true,
        psicologoId: true,
        pacienteId: true,
        evolucionClinica: {
          select: {
            id: true,
            citaId: true,
            pacienteId: true,
            psicologoId: true,
            fechaSesion: true,
            motivoConsulta: true,
            tecnicasUtilizadas: true,
            observacionesConductuales: true,
            notaEvolucion: true,
            tareasCasa: true,
            creadoEn: true,
            actualizadoEn: true,
          },
        },
      },
    });

    if (!cita) {
      throw new NotFoundException('Cita no encontrada');
    }

    if (!user.psicologo?.id || cita.psicologoId !== user.psicologo.id) {
      throw new ForbiddenException('Solo el psicólogo tratante puede acceder a esta nota');
    }

    if (user?.id && cita.evolucionClinica) {
      await this.prisma.logAuditoria.create({
        data: {
          usuarioId: user.id,
          accion: 'LEER_EVOLUCION',
          entidadAfectada: 'EvolucionClinica',
          entidadId: cita.evolucionClinica.id,
          detalles: `Lectura de nota clínica SOAP para cita ${citaId}`,
          ip: ipCliente || null,
        },
      });
    }

    return cita.evolucionClinica;
  }

  async listarLogsAuditoria(filtros: FiltrosAuditoriaDto = {}, user?: any) {
    if (!user || user.rol !== Rol.ADMINISTRADOR) {
      throw new ForbiddenException('Solo el administrador tiene permiso para consultar los registros de auditoría');
    }

    const whereClause: any = {};

    if (filtros.accion && filtros.accion.trim()) {
      whereClause.accion = filtros.accion.trim();
    }

    if (filtros.usuarioId && filtros.usuarioId.trim()) {
      whereClause.usuarioId = filtros.usuarioId.trim();
    }

    if (filtros.entidadAfectada && filtros.entidadAfectada.trim()) {
      whereClause.entidadAfectada = filtros.entidadAfectada.trim();
    }

    if ((filtros.fechaDesde && filtros.fechaDesde.trim()) || (filtros.fechaHasta && filtros.fechaHasta.trim())) {
      whereClause.fecha = {};
      if (filtros.fechaDesde && filtros.fechaDesde.trim()) {
        const base = filtros.fechaDesde.trim().split('T')[0];
        whereClause.fecha.gte = new Date(`${base}T00:00:00.000-05:00`);
      }
      if (filtros.fechaHasta && filtros.fechaHasta.trim()) {
        const base = filtros.fechaHasta.trim().split('T')[0];
        whereClause.fecha.lte = new Date(`${base}T23:59:59.999-05:00`);
      }
    }

    return this.prisma.logAuditoria.findMany({
      where: whereClause,
      select: {
        id: true,
        usuarioId: true,
        accion: true,
        entidadAfectada: true,
        entidadId: true,
        detalles: true,
        ip: true,
        fecha: true,
        usuario: {
          select: {
            id: true,
            correo: true,
            rol: true,
          },
        },
      },
      orderBy: { fecha: 'desc' },
      take: 250,
    });
  }

  private parsearFechaLima(fechaStr: string): Date {
    const limpio = String(fechaStr || '').trim();
    const tieneZona = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(limpio);
    return new Date(tieneZona ? limpio : `${limpio}-05:00`);
  }

  private normalizarHoraConfig(horaStr: string): string {
    const partes = String(horaStr || '').trim().split(':');
    const hh = (partes[0] || '00').padStart(2, '0');
    const mm = (partes[1] || '00').padStart(2, '0');
    return `${hh}:${mm}`;
  }

  private extraerHoraString(fecha: Date): string {
    const formatter = new Intl.DateTimeFormat('es-PE', {
      timeZone: 'America/Lima',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      hourCycle: 'h23',
    });
    const partes = formatter.formatToParts(fecha);
    const hh = (partes.find((p) => p.type === 'hour')?.value || '00').padStart(2, '0');
    const mm = (partes.find((p) => p.type === 'minute')?.value || '00').padStart(2, '0');
    return `${hh === '24' ? '00' : hh}:${mm}`;
  }

  private async validarHorarioYCruces(
    params: ValidarHorarioYCrucesParams,
    clientePrisma: any = this.prisma,
  ) {
    const { psicologoId, pacienteId, fechaHoraInicio: inicio, fechaHoraFin: fin, citaIdExcluir } = params;
    const db = clientePrisma || this.prisma;

    // Convertir a zona horaria de Lima para todas las validaciones
    const fechaLima = new Date(inicio.toLocaleString('en-US', { timeZone: 'America/Lima' }));

    // 1. VALIDACIÓN DE DOMINGOS (RN-36)
    if (fechaLima.getDay() === 0) {
      throw new BadRequestException('El centro psicológico no atiende los domingos');
    }

    // 2. VALIDACIÓN DE FERIADOS (RN-40, RN-42)
    const year = fechaLima.getFullYear();
    const month = String(fechaLima.getMonth() + 1).padStart(2, '0');
    const day = String(fechaLima.getDate()).padStart(2, '0');
    const feriado = await db.feriado.findFirst({
      where: {
        activo: true,
        fecha: new Date(`${year}-${month}-${day}T05:00:00.000Z`),
      },
    });

    if (feriado) {
      throw new BadRequestException(`La fecha seleccionada corresponde al feriado: ${feriado.descripcion}`);
    }

    // 3. VALIDACIÓN DE HORARIO DEL CENTRO (RN-34, RN-35, RN-38)
    const diaSemanaMap: Record<number, DiaSemana> = {
      0: DiaSemana.DOMINGO,
      1: DiaSemana.LUNES,
      2: DiaSemana.MARTES,
      3: DiaSemana.MIERCOLES,
      4: DiaSemana.JUEVES,
      5: DiaSemana.VIERNES,
      6: DiaSemana.SABADO,
    };
    const diaSemana = diaSemanaMap[fechaLima.getDay()];

    const configHorario = await db.configuracionHorario.findUnique({
      where: { diaSemana },
    });

    if (!configHorario || !configHorario.activo) {
      throw new BadRequestException('El centro no atiende ese día');
    }

    const horaInicioCita = this.extraerHoraString(inicio);
    const horaFinCita = this.extraerHoraString(fin);

    if (
      configHorario.horaInicio &&
      configHorario.horaFin &&
      (
        horaInicioCita < this.normalizarHoraConfig(configHorario.horaInicio) ||
        horaFinCita > this.normalizarHoraConfig(configHorario.horaFin)
      )
    ) {
      throw new BadRequestException(
        `La cita debe estar dentro del horario de atención: ${configHorario.horaInicio} - ${configHorario.horaFin}`,
      );
    }

    // 4. VALIDACIÓN DE REFRIGERIO (RN-37, RN-39)
    if (
      configHorario.tieneRefrigerio &&
      configHorario.horaInicioRefrigerio &&
      configHorario.horaFinRefrigerio
    ) {
      const refrigInicio = this.normalizarHoraConfig(configHorario.horaInicioRefrigerio);
      const refrigFin = this.normalizarHoraConfig(configHorario.horaFinRefrigerio);

      if (horaInicioCita < refrigFin && horaFinCita > refrigInicio) {
        throw new BadRequestException('El horario seleccionado coincide con el receso de refrigerio (13:00 - 14:00)');
      }
    }

    // 5. VALIDACIÓN DE DISPONIBILIDAD DEL PSICÓLOGO (RN-12)
    const disponibilidad = await db.disponibilidadPsicologo.findFirst({
      where: {
        psicologoId,
        diaSemana,
        estaActivo: true,
      },
    });

    if (!disponibilidad) {
      throw new BadRequestException('El psicólogo no tiene disponibilidad para ese día');
    }

    const dispInicio = this.normalizarHoraConfig(disponibilidad.horaInicio);
    const dispFin = this.normalizarHoraConfig(disponibilidad.horaFin);

    if (horaInicioCita < dispInicio || horaFinCita > dispFin) {
      throw new BadRequestException(
        `El psicólogo solo atiende de ${disponibilidad.horaInicio} a ${disponibilidad.horaFin}`,
      );
    }

    // 6. VALIDACIÓN DE CRUCE CON EL PSICÓLOGO (RN-11)
    const crucePsicologo = await db.cita.findFirst({
      where: {
        id: citaIdExcluir ? { not: citaIdExcluir } : undefined,
        psicologoId,
        estado: { notIn: [EstadoCita.CANCELADA, EstadoCita.REPROGRAMADA] },
        AND: [
          { fechaHoraInicio: { lt: fin } },
          { fechaHoraFin: { gt: inicio } },
        ],
      },
    });

    if (crucePsicologo) {
      throw new BadRequestException('El psicólogo ya tiene una cita en ese horario');
    }

    // 7. VALIDACIÓN DE CRUCE CON EL PACIENTE (RN-11 / Integridad por paciente)
    const crucePaciente = await db.cita.findFirst({
      where: {
        id: citaIdExcluir ? { not: citaIdExcluir } : undefined,
        pacienteId,
        estado: { notIn: [EstadoCita.CANCELADA, EstadoCita.REPROGRAMADA] },
        AND: [
          { fechaHoraInicio: { lt: fin } },
          { fechaHoraFin: { gt: inicio } },
        ],
      },
    });

    if (crucePaciente) {
      throw new BadRequestException('El paciente ya tiene una cita en ese horario');
    }
  }
}
