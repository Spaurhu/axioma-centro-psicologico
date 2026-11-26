import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CrearPsicologoDto } from './dto/crear-psicologo.dto';
import { ActualizarPsicologoDto } from './dto/actualizar-psicologo.dto';
import * as bcrypt from 'bcrypt';
import { DiaSemana, EstadoCita, Rol } from '@prisma/client';

@Injectable()
export class PsicologosService {
  constructor(private readonly prisma: PrismaService) {}

  async crear(dto: CrearPsicologoDto) {
    const existeCorreo = await this.prisma.usuario.findUnique({
      where: { correo: dto.correo },
    });
    if (existeCorreo) {
      throw new BadRequestException('El correo ya está registrado en el sistema');
    }

    const existeDni = await this.prisma.psicologo.findUnique({
      where: { dni: dto.dni },
    });
    if (existeDni) {
      throw new BadRequestException('Ya existe un psicólogo registrado con este DNI');
    }

    const salt = await bcrypt.genSalt(10);
    const contrasenaHash = await bcrypt.hash(dto.contrasena, salt);

    return this.prisma.$transaction(async (tx) => {
      const nuevoUsuario = await tx.usuario.create({
        data: {
          correo: dto.correo,
          contrasenaHash,
          rol: Rol.PSICOLOGO,
        },
      });

      const nuevoPsicologo = await tx.psicologo.create({
        data: {
          usuarioId: nuevoUsuario.id,
          dni: dto.dni,
          nombres: dto.nombres,
          apellidos: dto.apellidos,
          telefono: dto.telefono,
          numeroColegiatura: dto.numeroColegiatura,
          especialidad: dto.especialidad,
          tarifaPorSesion: dto.tarifaPorSesion,
          biografia: dto.biografia,
          fotoUrl: dto.fotoUrl,
        },
      });

      // Crear disponibilidad de horario (HU-02 / RN-35)
      const dias = dto.diasAtencion && dto.diasAtencion.length > 0
        ? dto.diasAtencion
        : ['LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO'];

      const horaInicioLV = dto.horaInicioLV || '09:00';
      const horaFinLV = dto.horaFinLV || '18:00';
      const horaInicioSab = dto.horaInicioSabado || '09:00';
      const horaFinSab = dto.horaFinSabado || '13:00';

      const disponibilidadesData = dias
        .filter((d) => d in DiaSemana && d !== 'DOMINGO')
        .map((diaStr) => {
          const diaSemana = diaStr as DiaSemana;
          const esSabado = diaSemana === DiaSemana.SABADO;
          return {
            psicologoId: nuevoPsicologo.id,
            diaSemana,
            horaInicio: esSabado ? horaInicioSab : horaInicioLV,
            horaFin: esSabado ? horaFinSab : horaFinLV,
            estaActivo: true,
          };
        });

      if (disponibilidadesData.length > 0) {
        await tx.disponibilidadPsicologo.createMany({
          data: disponibilidadesData,
        });
      }

      return tx.psicologo.findUnique({
        where: { id: nuevoPsicologo.id },
        include: {
          usuario: {
            select: { id: true, correo: true, rol: true, estaActivo: true },
          },
          disponibilidades: true,
        },
      });
    });
  }

  async listar(soloActivos = false) {
    return this.prisma.psicologo.findMany({
      where: soloActivos ? { estaActivo: true } : undefined,
      include: {
        usuario: {
          select: { id: true, correo: true, rol: true, estaActivo: true },
        },
        disponibilidades: true,
      },
      orderBy: { apellidos: 'asc' },
    });
  }

  async buscarPorId(id: string) {
    const psicologo = await this.prisma.psicologo.findUnique({
      where: { id },
      include: {
        usuario: {
          select: { id: true, correo: true, rol: true, estaActivo: true },
        },
        disponibilidades: true,
      },
    });

    if (!psicologo) {
      throw new NotFoundException('Psicólogo no encontrado');
    }

    return psicologo;
  }

  private normalizarHora(horaStr: string): string {
    const partes = String(horaStr || '').trim().split(':');
    const hh = (partes[0] || '00').padStart(2, '0');
    const mm = (partes[1] || '00').padStart(2, '0');
    return `${hh}:${mm}`;
  }

  private extraerHoraLima(fecha: Date): string {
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

  async actualizar(id: string, dto: ActualizarPsicologoDto) {
    const psicologoActual = await this.buscarPorId(id);

    const {
      diasAtencion,
      horaInicioLV,
      horaFinLV,
      horaInicioSabado,
      horaFinSabado,
      ...datosPerfil
    } = dto;

    const actualizaHorario =
      diasAtencion !== undefined ||
      horaInicioLV !== undefined ||
      horaFinLV !== undefined ||
      horaInicioSabado !== undefined ||
      horaFinSabado !== undefined;

    if (!actualizaHorario) {
      return this.prisma.psicologo.update({
        where: { id },
        data: datosPerfil,
        include: {
          usuario: {
            select: { id: true, correo: true, rol: true, estaActivo: true },
          },
          disponibilidades: true,
        },
      });
    }

    const dispActuales = psicologoActual.disponibilidades || [];
    const dispLvActual = dispActuales.find((d: any) => d.diaSemana !== DiaSemana.SABADO);
    const dispSabActual = dispActuales.find((d: any) => d.diaSemana === DiaSemana.SABADO);

    const inicioLV = this.normalizarHora(horaInicioLV || dispLvActual?.horaInicio || '09:00');
    const finLV = this.normalizarHora(horaFinLV || dispLvActual?.horaFin || '18:00');
    const inicioSab = this.normalizarHora(horaInicioSabado || dispSabActual?.horaInicio || '09:00');
    const finSab = this.normalizarHora(horaFinSabado || dispSabActual?.horaFin || '13:00');

    if (inicioLV >= finLV) {
      throw new BadRequestException('La hora de inicio de Lunes a Viernes debe ser anterior a la hora de fin');
    }
    if (inicioLV < '09:00' || finLV > '18:00') {
      throw new BadRequestException('El horario de Lunes a Viernes debe estar dentro del rango del centro (09:00 a 18:00)');
    }
    if (inicioSab >= finSab) {
      throw new BadRequestException('La hora de inicio del Sábado debe ser anterior a la hora de fin');
    }
    if (inicioSab < '09:00' || finSab > '13:00') {
      throw new BadRequestException('El horario del Sábado debe estar dentro del rango del centro (09:00 a 13:00)');
    }

    const diasBase =
      diasAtencion !== undefined
        ? diasAtencion
        : dispActuales.length > 0
          ? dispActuales.map((d: any) => String(d.diaSemana))
          : ['LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO'];

    // Deduplicar días y excluir DOMINGO para evitar bloques duplicados por (psicologoId, diaSemana)
    const diasUnicos = Array.from(
      new Set(
        diasBase
          .map((d) => String(d || '').trim().toUpperCase())
          .filter((d) => d in DiaSemana && d !== 'DOMINGO'),
      ),
    ) as DiaSemana[];

    if (diasUnicos.length === 0) {
      throw new BadRequestException('Debe seleccionar al menos un día hábil de atención para el psicólogo');
    }

    const mapaNuevoHorario = new Map<DiaSemana, { horaInicio: string; horaFin: string }>();
    for (const diaSemana of diasUnicos) {
      const esSabado = diaSemana === DiaSemana.SABADO;
      mapaNuevoHorario.set(diaSemana, {
        horaInicio: esSabado ? inicioSab : inicioLV,
        horaFin: esSabado ? finSab : finLV,
      });
    }

    return this.prisma.$transaction(async (tx) => {
      // Verificar que el cambio de horario no deje fuera citas futuras activas (PROGRAMADA o CONFIRMADA)
      if (tx.cita?.findMany) {
        const citasFuturasActivas = await tx.cita.findMany({
          where: {
            psicologoId: id,
            estado: { in: [EstadoCita.PROGRAMADA, EstadoCita.CONFIRMADA] },
            fechaHoraInicio: { gte: new Date() },
          },
          select: {
            id: true,
            fechaHoraInicio: true,
            fechaHoraFin: true,
            estado: true,
          },
        });

        const diaSemanaMap: Record<number, DiaSemana> = {
          0: DiaSemana.DOMINGO,
          1: DiaSemana.LUNES,
          2: DiaSemana.MARTES,
          3: DiaSemana.MIERCOLES,
          4: DiaSemana.JUEVES,
          5: DiaSemana.VIERNES,
          6: DiaSemana.SABADO,
        };

        for (const cita of citasFuturasActivas) {
          const inicioCita = new Date(cita.fechaHoraInicio);
          const finCita = new Date(cita.fechaHoraFin);
          const fechaLima = new Date(inicioCita.toLocaleString('en-US', { timeZone: 'America/Lima' }));
          const diaCita = diaSemanaMap[fechaLima.getDay()];
          const nuevoRango = mapaNuevoHorario.get(diaCita);

          const horaInicioCita = this.extraerHoraLima(inicioCita);
          const horaFinCita = this.extraerHoraLima(finCita);

          if (!nuevoRango || horaInicioCita < nuevoRango.horaInicio || horaFinCita > nuevoRango.horaFin) {
            throw new BadRequestException(
              `No se puede modificar el horario porque entra en conflicto con una cita futura activa (${diaCita} ${horaInicioCita} - ${horaFinCita})`,
            );
          }
        }
      }

      if (Object.keys(datosPerfil).length > 0) {
        await tx.psicologo.update({
          where: { id },
          data: datosPerfil,
        });
      }

      await tx.disponibilidadPsicologo.deleteMany({
        where: { psicologoId: id },
      });

      const disponibilidadesData = diasUnicos.map((diaSemana) => {
        const rango = mapaNuevoHorario.get(diaSemana)!;
        return {
          psicologoId: id,
          diaSemana,
          horaInicio: rango.horaInicio,
          horaFin: rango.horaFin,
          estaActivo: true,
        };
      });

      await tx.disponibilidadPsicologo.createMany({
        data: disponibilidadesData,
      });

      return tx.psicologo.findUnique({
        where: { id },
        include: {
          usuario: {
            select: { id: true, correo: true, rol: true, estaActivo: true },
          },
          disponibilidades: true,
        },
      });
    });
  }

  async cambiarEstado(id: string, estaActivo: boolean) {
    const psicologo = await this.buscarPorId(id);

    return this.prisma.$transaction(async (tx) => {
      await tx.usuario.update({
        where: { id: psicologo.usuarioId },
        data: { estaActivo },
      });

      return tx.psicologo.update({
        where: { id },
        data: { estaActivo },
      });
    });
  }
}
