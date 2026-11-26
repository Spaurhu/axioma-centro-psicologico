import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { EstadoCita, Rol, TipoCita } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { RegistrarPagoCitaDto } from './dto/registrar-pago-cita.dto';

export const TARIFA_EVALUACION_SOLES = 80;
export const TARIFA_TERAPIA_INDIVIDUAL_SOLES = 70;

const PACIENTE_PAGO_SELECT = {
  id: true,
  dni: true,
  nombres: true,
  apellidos: true,
  correo: true,
  telefono: true,
} as const;

const PSICOLOGO_PAGO_SELECT = {
  id: true,
  dni: true,
  nombres: true,
  apellidos: true,
  especialidad: true,
  numeroColegiatura: true,
} as const;

const PAGO_SEGURO_SELECT = {
  id: true,
  paquetePacienteId: true,
  citaId: true,
  monto: true,
  metodoPago: true,
  fechaPago: true,
  notas: true,
} as const;

@Injectable()
export class PagosService {
  private static readonly colasPagoCita = new Map<string, Promise<any>>();

  constructor(private readonly prisma: PrismaService) {}

  private async ejecutarConBloqueoPagoCita<T>(
    citaId: string,
    operacion: () => Promise<T>,
  ): Promise<T> {
    const clave = String(citaId || '').trim();
    const previa = PagosService.colasPagoCita.get(clave) || Promise.resolve();
    let liberar!: () => void;
    const actual = new Promise<void>((resolve) => {
      liberar = resolve;
    });
    const encadenada = previa.then(() => actual, () => actual);
    PagosService.colasPagoCita.set(clave, encadenada);

    await previa.catch(() => {});
    try {
      return await operacion();
    } finally {
      liberar();
      if (PagosService.colasPagoCita.get(clave) === encadenada) {
        PagosService.colasPagoCita.delete(clave);
      }
    }
  }

  /**
   * Determina en el backend la tarifa oficial según el tipo de cita individual (RN-01, RN-10, RN-30):
   * - EVALUACION: S/. 80.00
   * - TERAPIA individual (sin paquete): S/. 70.00
   * Ignora cualquier monto que intente enviar el cliente.
   */
  calcularMontoOficialCita(tipoCita: TipoCita): number {
    return tipoCita === TipoCita.EVALUACION
      ? TARIFA_EVALUACION_SOLES
      : TARIFA_TERAPIA_INDIVIDUAL_SOLES;
  }

  async registrarPagoCita(
    citaId: string,
    dto: RegistrarPagoCitaDto,
    user?: any,
    ipCliente?: string,
  ) {
    if (!user || (user.rol !== Rol.ADMINISTRADOR && user.rol !== Rol.RECEPCIONISTA)) {
      throw new ForbiddenException(
        'Solo el personal de recepción o administración puede registrar pagos de citas',
      );
    }

    if (!citaId || typeof citaId !== 'string' || !citaId.trim()) {
      throw new BadRequestException('El identificador de la cita es obligatorio');
    }

    if (
      !dto ||
      typeof dto.metodoPago !== 'string' ||
      dto.metodoPago.trim().length === 0 ||
      dto.metodoPago.trim().length > 50
    ) {
      throw new BadRequestException(
        'El método de pago es obligatorio y no debe exceder 50 caracteres',
      );
    }

    if (dto.notas !== undefined && dto.notas !== null) {
      if (typeof dto.notas !== 'string' || dto.notas.length > 500) {
        throw new BadRequestException('Las notas no deben exceder los 500 caracteres');
      }
    }

    const metodoPagoLimpio = dto.metodoPago.trim();
    const notasLimpias = dto.notas ? dto.notas.trim() : null;

    return this.ejecutarConBloqueoPagoCita(citaId, async () => {
      try {
        return await this.prisma.$transaction(async (tx) => {
          if (typeof (tx as any).$executeRawUnsafe === 'function') {
            await (tx as any).$executeRawUnsafe(
              'SELECT pg_advisory_xact_lock(hashtext($1))',
              `pago_cita:${citaId}`,
            );
          }

          const cita = await tx.cita.findUnique({
            where: { id: citaId },
            select: {
              id: true,
              pacienteId: true,
              psicologoId: true,
              paquetePacienteId: true,
              tipoCita: true,
              estado: true,
              fechaHoraInicio: true,
              fechaHoraFin: true,
              paciente: { select: PACIENTE_PAGO_SELECT },
              psicologo: { select: PSICOLOGO_PAGO_SELECT },
              pago: { select: { id: true } },
            },
          });

          if (!cita) {
            throw new NotFoundException('Cita no encontrada');
          }

          if (cita.paquetePacienteId) {
            throw new BadRequestException(
              'Esta cita pertenece a un paquete prepagado. El pago debe gestionarse sobre el paquete, no como cita individual',
            );
          }

          if (cita.estado === EstadoCita.CANCELADA || cita.estado === EstadoCita.REPROGRAMADA) {
            throw new BadRequestException(
              `No se puede registrar el pago de una cita en estado ${cita.estado}`,
            );
          }

          if (cita.pago) {
            throw new BadRequestException(
              'Esta cita individual ya cuenta con un pago registrado',
            );
          }

          const pagoExistente = await tx.pago.findUnique({
            where: { citaId },
            select: { id: true },
          });

          if (pagoExistente) {
            throw new BadRequestException(
              'Esta cita individual ya cuenta con un pago registrado',
            );
          }

          const montoOficial = this.calcularMontoOficialCita(cita.tipoCita);
          const conceptoTexto =
            cita.tipoCita === TipoCita.EVALUACION
              ? 'Sesión de Evaluación Inicial (RN-01)'
              : 'Sesión de Terapia Individual (RN-10)';

          const pagoCreado = await tx.pago.create({
            data: {
              paquetePacienteId: null,
              citaId: cita.id,
              monto: montoOficial,
              metodoPago: metodoPagoLimpio,
              usuarioId: user.id || null,
              notas: notasLimpias
                ? `${conceptoTexto} — ${notasLimpias}`
                : `${conceptoTexto}`,
            },
            select: {
              ...PAGO_SEGURO_SELECT,
              cita: {
                select: {
                  id: true,
                  tipoCita: true,
                  estado: true,
                  fechaHoraInicio: true,
                  fechaHoraFin: true,
                  paciente: { select: PACIENTE_PAGO_SELECT },
                  psicologo: { select: PSICOLOGO_PAGO_SELECT },
                },
              },
            },
          });

          if (user.id) {
            await tx.logAuditoria.create({
              data: {
                usuarioId: user.id,
                accion: 'REGISTRAR_PAGO_CITA',
                entidadAfectada: 'Pago',
                entidadId: pagoCreado.id,
                detalles: `Cobro registrado de ${conceptoTexto} por S/. ${montoOficial.toFixed(2)} (${metodoPagoLimpio}) para cita ${cita.id}`,
                ip: ipCliente || null,
              },
            });
          }

          return {
            mensaje: `Pago de ${conceptoTexto} (S/. ${montoOficial.toFixed(2)}) registrado exitosamente.`,
            concepto: cita.tipoCita === TipoCita.EVALUACION ? 'EVALUACION' : 'SESION_INDIVIDUAL',
            monto: montoOficial,
            pago: pagoCreado,
          };
        });
      } catch (err: any) {
        if (err?.code === 'P2002') {
          throw new BadRequestException(
            'Esta cita individual ya cuenta con un pago registrado',
          );
        }
        throw err;
      }
    });
  }

  async obtenerIngresosDelMes() {
    const ahora = new Date();
    const inicioMes = new Date(ahora.getFullYear(), ahora.getMonth(), 1, 0, 0, 0, 0);
    const finMes = new Date(ahora.getFullYear(), ahora.getMonth() + 1, 0, 23, 59, 59, 999);

    const pagos = await this.prisma.pago.findMany({
      where: {
        fechaPago: {
          gte: inicioMes,
          lte: finMes,
        },
      },
      select: {
        ...PAGO_SEGURO_SELECT,
        usuario: {
          select: {
            id: true,
            correo: true,
            rol: true,
            estaActivo: true,
          },
        },
        paquetePaciente: {
          select: {
            id: true,
            pacienteId: true,
            paqueteId: true,
            sesionesTotales: true,
            sesionesConsumidas: true,
            sesionesRestantes: true,
            estado: true,
            fechaCompra: true,
            fechaExpiracion: true,
            paciente: { select: PACIENTE_PAGO_SELECT },
            paquete: {
              select: {
                id: true,
                nombre: true,
                cantidadSesiones: true,
                precio: true,
                vigenciaDias: true,
              },
            },
          },
        },
        cita: {
          select: {
            id: true,
            tipoCita: true,
            modalidad: true,
            estado: true,
            fechaHoraInicio: true,
            fechaHoraFin: true,
            paciente: { select: PACIENTE_PAGO_SELECT },
            psicologo: { select: PSICOLOGO_PAGO_SELECT },
          },
        },
      },
      orderBy: { fechaPago: 'desc' },
    });

    const totalMes = pagos.reduce((acc, p) => acc + Number(p.monto), 0);
    const pagosPaquetes = pagos.filter((p) => Boolean(p.paquetePacienteId)).length;
    const pagosCitasIndividuales = pagos.filter((p) => Boolean(p.citaId)).length;

    return {
      totalMes,
      conteo: pagos.length,
      desglose: {
        paquetes: pagosPaquetes,
        citasIndividuales: pagosCitasIndividuales,
      },
      inicioMes,
      finMes,
      pagos,
    };
  }
}
