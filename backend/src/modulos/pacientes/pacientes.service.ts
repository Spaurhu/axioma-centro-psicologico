import { Injectable, BadRequestException, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CrearPacienteDto } from './dto/crear-paciente.dto';
import { ActualizarPacienteDto } from './dto/actualizar-paciente.dto';
import { Rol } from '@prisma/client';

const PACIENTE_CAMPOS_SEGUROS = {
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
  creadoEn: true,
  actualizadoEn: true,
} as const;

const PSICOLOGO_CAMPOS_SEGUROS = {
  id: true,
  dni: true,
  nombres: true,
  apellidos: true,
  telefono: true,
  numeroColegiatura: true,
  especialidad: true,
  tarifaPorSesion: true,
  estaActivo: true,
} as const;

@Injectable()
export class PacientesService {
  constructor(private readonly prisma: PrismaService) {}

  async crear(dto: CrearPacienteDto) {
    const existeDni = await this.prisma.paciente.findUnique({
      where: { dni: dto.dni },
      select: { id: true },
    });
    if (existeDni) {
      throw new BadRequestException('Ya existe un paciente con este DNI');
    }

    return this.prisma.paciente.create({
      data: {
        dni: dto.dni,
        nombres: dto.nombres,
        apellidos: dto.apellidos,
        telefono: dto.telefono,
        correo: dto.correo,
        fechaNacimiento: dto.fechaNacimiento ? new Date(dto.fechaNacimiento) : null,
        genero: dto.genero,
        direccion: dto.direccion,
        nombreApoderado: dto.nombreApoderado,
        dniApoderado: dto.dniApoderado,
        telefonoApoderado: dto.telefonoApoderado,
      },
      select: PACIENTE_CAMPOS_SEGUROS,
    });
  }

  async listar(termino?: string, user?: any) {
    if (user?.rol === Rol.PACIENTE) {
      throw new ForbiddenException('No tiene permiso para listar el directorio de pacientes');
    }

    await this.prisma.paquetePaciente.updateMany({
      where: {
        estado: 'ACTIVO',
        fechaExpiracion: { lt: new Date() },
      },
      data: {
        estado: 'VENCIDO',
      },
    });

    const filtroTermino = termino
      ? {
          OR: [
            { dni: { contains: termino, mode: 'insensitive' as const } },
            { nombres: { contains: termino, mode: 'insensitive' as const } },
            { apellidos: { contains: termino, mode: 'insensitive' as const } },
          ],
        }
      : undefined;

    // Si es PSICOLOGO, solo puede listar pacientes cuya atención tenga autorizada
    const whereClause =
      user?.rol === Rol.PSICOLOGO && user?.psicologo?.id
        ? {
            AND: [
              ...(filtroTermino ? [filtroTermino] : []),
              {
                OR: [
                  { citas: { some: { psicologoId: user.psicologo.id } } },
                  { paquetesPaciente: { some: { psicologoId: user.psicologo.id } } },
                  { evolucionesClinicas: { some: { psicologoId: user.psicologo.id } } },
                ],
              },
            ],
          }
        : filtroTermino;

    return this.prisma.paciente.findMany({
      where: whereClause,
      select: {
        ...PACIENTE_CAMPOS_SEGUROS,
        paquetesPaciente: {
          select: {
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
            psicologo: { select: PSICOLOGO_CAMPOS_SEGUROS },
          },
          orderBy: { fechaCompra: 'desc' },
        },
      },
      orderBy: { apellidos: 'asc' },
    });
  }

  async buscarPorDni(dni: string, user?: any) {
    if (user?.rol === Rol.PACIENTE) {
      throw new ForbiddenException('No tiene permiso para consultar expedientes internos por DNI');
    }

    const paciente = await this.prisma.paciente.findUnique({
      where: { dni },
      select: {
        ...PACIENTE_CAMPOS_SEGUROS,
        paquetesPaciente: {
          select: {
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
            psicologo: { select: PSICOLOGO_CAMPOS_SEGUROS },
          },
        },
        citas: {
          where:
            user?.rol === Rol.PSICOLOGO && user?.psicologo?.id
              ? { psicologoId: user.psicologo.id }
              : undefined,
          select: {
            id: true,
            psicologoId: true,
            paquetePacienteId: true,
            tipoCita: true,
            modalidad: true,
            fechaHoraInicio: true,
            fechaHoraFin: true,
            estado: true,
            psicologo: { select: PSICOLOGO_CAMPOS_SEGUROS },
          },
          orderBy: { fechaHoraInicio: 'desc' },
          take: 5,
        },
      },
    });

    if (!paciente) {
      throw new NotFoundException(`No se encontró paciente con DNI: ${dni}`);
    }

    if (user?.rol === Rol.PSICOLOGO) {
      if (!user?.psicologo?.id) {
        throw new ForbiddenException('Perfil de psicólogo no válido');
      }
      const autorizado = await this.verificarAtencionAutorizadaPsicologo(paciente.id, user.psicologo.id);
      if (!autorizado) {
        throw new ForbiddenException(
          'No tiene autorización para acceder a la información clínica de un paciente ajeno',
        );
      }
    }

    return paciente;
  }

  private async verificarAtencionAutorizadaPsicologo(
    pacienteId: string,
    psicologoId: string,
  ): Promise<boolean> {
    const [cita, paquete, evolucion] = await Promise.all([
      this.prisma.cita.findFirst({
        where: { pacienteId, psicologoId },
        select: { id: true },
      }),
      this.prisma.paquetePaciente.findFirst({
        where: { pacienteId, psicologoId },
        select: { id: true },
      }),
      this.prisma.evolucionClinica.findFirst({
        where: { pacienteId, psicologoId },
        select: { id: true },
      }),
    ]);

    return Boolean(cita || paquete || evolucion);
  }

  async buscarPorId(id: string, user?: any, ipCliente?: string) {
    if (!user || user.rol === Rol.PACIENTE) {
      throw new ForbiddenException(
        'No tiene permiso para acceder a información clínica interna de pacientes',
      );
    }

    const existe = await this.prisma.paciente.findUnique({
      where: { id },
      select: { id: true },
    });

    if (!existe) {
      throw new NotFoundException('Paciente no encontrado');
    }

    // Si es PSICOLOGO: verificar que tenga autorizada la atención del paciente
    if (user.rol === Rol.PSICOLOGO) {
      if (!user.psicologo?.id) {
        throw new ForbiddenException('Perfil de psicólogo no válido');
      }
      const autorizado = await this.verificarAtencionAutorizadaPsicologo(id, user.psicologo.id);
      if (!autorizado) {
        throw new ForbiddenException(
          'No tiene autorización para acceder a la información clínica de un paciente ajeno',
        );
      }
    }

    const esRecepcionista = user.rol === Rol.RECEPCIONISTA;
    const esPsicologo = user.rol === Rol.PSICOLOGO;
    const esAdministrador = user.rol === Rol.ADMINISTRADOR;

    const paciente = await this.prisma.paciente.findUnique({
      where: { id },
      select: {
        ...PACIENTE_CAMPOS_SEGUROS,
        paquetesPaciente: {
          select: {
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
            psicologo: { select: PSICOLOGO_CAMPOS_SEGUROS },
          },
        },
        citas: {
          where: esPsicologo ? { psicologoId: user.psicologo.id } : undefined,
          select: {
            id: true,
            psicologoId: true,
            paquetePacienteId: true,
            tipoCita: true,
            modalidad: true,
            enlaceVideo: true,
            fechaHoraInicio: true,
            fechaHoraFin: true,
            estado: true,
            motivoConsulta: !esRecepcionista,
            psicologo: { select: PSICOLOGO_CAMPOS_SEGUROS },
            pago: {
              select: {
                id: true,
                citaId: true,
                monto: true,
                metodoPago: true,
                fechaPago: true,
                notas: true,
              },
            },
          },
          orderBy: { fechaHoraInicio: 'desc' },
        },
        // RN-26 y RN-49: RECEPCIONISTA jamás recibe evolucionesClinicas.
        // El PSICOLOGO tratante recibe el contenido clínico completo de sus notas SOAP.
        // El ADMINISTRADOR solo recibe metadatos de trazabilidad (sin texto clínico SOAP).
        ...(esPsicologo
          ? {
              evolucionesClinicas: {
                where: { psicologoId: user.psicologo.id },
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
                  psicologo: { select: PSICOLOGO_CAMPOS_SEGUROS },
                },
                orderBy: { fechaSesion: 'desc' },
              },
            }
          : esAdministrador
            ? {
                evolucionesClinicas: {
                  select: {
                    id: true,
                    citaId: true,
                    pacienteId: true,
                    psicologoId: true,
                    fechaSesion: true,
                    creadoEn: true,
                    actualizadoEn: true,
                    psicologo: { select: PSICOLOGO_CAMPOS_SEGUROS },
                  },
                  orderBy: { fechaSesion: 'desc' },
                },
              }
            : {}),
      },
    });

    if (esAdministrador && user.id && (paciente as any)?.evolucionesClinicas?.length > 0) {
      await this.prisma.logAuditoria.create({
        data: {
          usuarioId: user.id,
          accion: 'LEER_HISTORIA_CLINICA',
          entidadAfectada: 'Paciente',
          entidadId: id,
          detalles: `Auditoría administrativa de metadatos de expediente del paciente ${id}`,
          ip: ipCliente || null,
        },
      });
    }

    return paciente;
  }

  async actualizar(id: string, dto: ActualizarPacienteDto) {
    const existe = await this.prisma.paciente.findUnique({
      where: { id },
      select: { id: true },
    });

    if (!existe) {
      throw new NotFoundException('Paciente no encontrado');
    }

    return this.prisma.paciente.update({
      where: { id },
      data: {
        ...dto,
        fechaNacimiento: dto.fechaNacimiento ? new Date(dto.fechaNacimiento) : undefined,
      },
      select: PACIENTE_CAMPOS_SEGUROS,
    });
  }
}
