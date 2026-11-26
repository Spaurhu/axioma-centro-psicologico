import { Injectable, UnauthorizedException, BadRequestException, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { createHash, randomInt, timingSafeEqual } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificacionesService } from '../../comun/notificaciones.service';
import { LoginDto } from './dto/login.dto';
import { RegistroPacienteDto } from './dto/registro-paciente.dto';
import { SolicitarVinculacionDto, ConfirmarVinculacionDto } from './dto/vincular-paciente.dto';
import { Rol } from '@prisma/client';

export interface RegistroTokenVinculacion {
  pacienteId: string;
  dni: string;
  correo: string;
  tokenHash: string;
  expiraEn: number;
  usado: boolean;
  intentosFallidos: number;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  // Almacén en memoria de tokens OTP de un solo uso (con hash SHA-256, vencimiento y control de reutilización)
  private readonly tokensVinculacion = new Map<string, RegistroTokenVinculacion>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly notificacionesService?: NotificacionesService,
  ) {}

  async login(loginDto: LoginDto) {
    const { correo, contrasena } = loginDto;

    const usuario = await this.prisma.usuario.findUnique({
      where: { correo },
      select: {
        id: true,
        correo: true,
        contrasenaHash: true,
        rol: true,
        estaActivo: true,
        psicologo: {
          select: {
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
          },
        },
        paciente: {
          select: {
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
          },
        },
      },
    });

    if (!usuario) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    if (!usuario.estaActivo) {
      throw new UnauthorizedException('Su cuenta se encuentra inactiva');
    }

    const contrasenaValida = await bcrypt.compare(contrasena, usuario.contrasenaHash);
    if (!contrasenaValida) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    const payload = {
      sub: usuario.id,
      correo: usuario.correo,
      rol: usuario.rol,
    };

    const token = this.jwtService.sign(payload);

    return {
      token,
      usuario: {
        id: usuario.id,
        correo: usuario.correo,
        rol: usuario.rol,
        perfil: usuario.psicologo || usuario.paciente || null,
      },
    };
  }

  async registrarPaciente(dto: RegistroPacienteDto) {
    // 1. Verificar si el correo o DNI ya existen (sin permitir acceso directo a expedientes existentes ni enumeración detallada)
    const [existeCorreo, existeDni] = await Promise.all([
      this.prisma.usuario.findUnique({
        where: { correo: dto.correo },
        select: { id: true },
      }),
      this.prisma.paciente.findUnique({
        where: { dni: dto.dni },
        select: { id: true, usuarioId: true },
      }),
    ]);

    if (existeCorreo || existeDni) {
      throw new BadRequestException(
        'No fue posible completar el registro directo con los datos ingresados. Si ya cuenta con un expediente creado en recepción, utilice la opción de vinculación verificada.',
      );
    }

    // 2. Hashear contraseña
    const salt = await bcrypt.genSalt(10);
    const contrasenaHash = await bcrypt.hash(dto.contrasena, salt);

    // 3. Crear usuario y paciente en una sola transacción
    return this.prisma.$transaction(async (tx) => {
      const nuevoUsuario = await tx.usuario.create({
        data: {
          correo: dto.correo,
          contrasenaHash,
          rol: Rol.PACIENTE,
        },
      });

      const nuevoPaciente = await tx.paciente.create({
        data: {
          usuarioId: nuevoUsuario.id,
          dni: dto.dni,
          nombres: dto.nombres,
          apellidos: dto.apellidos,
          telefono: dto.telefono,
          correo: dto.correo,
          fechaNacimiento: dto.fechaNacimiento ? new Date(dto.fechaNacimiento) : null,
          genero: dto.genero,
          direccion: dto.direccion,
        },
        select: {
          id: true,
          dni: true,
          nombres: true,
          apellidos: true,
          telefono: true,
          correo: true,
          fechaNacimiento: true,
          genero: true,
          direccion: true,
          estaActivo: true,
        },
      });

      const payload = {
        sub: nuevoUsuario.id,
        correo: nuevoUsuario.correo,
        rol: nuevoUsuario.rol,
      };

      const token = this.jwtService.sign(payload);

      return {
        token,
        usuario: {
          id: nuevoUsuario.id,
          correo: nuevoUsuario.correo,
          rol: nuevoUsuario.rol,
          perfil: nuevoPaciente,
        },
      };
    });
  }

  private hashTokenVinculacion(tokenPlano: string): string {
    return createHash('sha256').update(String(tokenPlano).trim()).digest('hex');
  }

  /**
   * Emite un código de verificación de un solo uso para vincular un expediente con `usuarioId: null`.
   * Método interno utilizado por `solicitarVinculacion` y verificable en pruebas automatizadas.
   */
  emitirTokenVinculacion(params: {
    pacienteId: string;
    dni: string;
    correo: string;
    ttlMs?: number;
    codigoPersonalizado?: string;
  }): string {
    const codigo =
      params.codigoPersonalizado || String(randomInt(100000, 999999));
    const ttl = params.ttlMs !== undefined ? params.ttlMs : 10 * 60 * 1000; // 10 minutos por defecto
    const clave = `${params.dni.trim()}:${params.correo.trim().toLowerCase()}`;

    this.tokensVinculacion.set(clave, {
      pacienteId: params.pacienteId,
      dni: params.dni.trim(),
      correo: params.correo.trim().toLowerCase(),
      tokenHash: this.hashTokenVinculacion(codigo),
      expiraEn: Date.now() + ttl,
      usado: false,
      intentosFallidos: 0,
    });

    return codigo;
  }

  /**
   * Paso 1 de vinculación segura:
   * Verifica si existe un paciente con `usuarioId: null` cuyo DNI y correo coincidan con lo registrado en recepción.
   * Devuelve SIEMPRE la misma respuesta genérica e indistinguible (tanto para expedientes existentes como inexistentes,
   * y tanto si Brevo está configurado como si presenta fallos), evitando cualquier oráculo de enumeración de pacientes.
   */
  async solicitarVinculacion(dto: SolicitarVinculacionDto) {
    const dniLimpio = dto.dni.trim();
    const correoLimpio = dto.correo.trim().toLowerCase();

    const respuestaGenerica = {
      mensaje:
        'Solicitud procesada. Si los datos coinciden con un expediente pendiente de activación web y el servicio de notificaciones está disponible, se enviará un código de verificación de un solo uso al correo registrado en recepción.',
    };

    const paciente = await this.prisma.paciente.findUnique({
      where: { dni: dniLimpio },
      select: {
        id: true,
        dni: true,
        nombres: true,
        apellidos: true,
        correo: true,
        usuarioId: true,
        estaActivo: true,
      },
    });

    // Si no existe, ya tiene usuario vinculado, está inactivo o el correo no coincide exactamente con el registrado en recepción:
    // devolver respuesta genérica idéntica para evitar enumeración de pacientes por DNI.
    if (
      !paciente ||
      !paciente.estaActivo ||
      paciente.usuarioId !== null ||
      !paciente.correo ||
      paciente.correo.trim().toLowerCase() !== correoLimpio
    ) {
      return respuestaGenerica;
    }

    const usuarioConMismoCorreo = await this.prisma.usuario.findUnique({
      where: { correo: correoLimpio },
      select: { id: true },
    });

    if (usuarioConMismoCorreo) {
      return respuestaGenerica;
    }

    const codigoOtp = this.emitirTokenVinculacion({
      pacienteId: paciente.id,
      dni: dniLimpio,
      correo: correoLimpio,
      ttlMs: 10 * 60 * 1000,
    });

    let enviado = false;
    try {
      enviado = this.notificacionesService
        ? await this.notificacionesService.enviarCodigoVinculacion({
            correoDestino: paciente.correo.trim(),
            nombreDestino: `${paciente.nombres} ${paciente.apellidos}`.trim(),
            codigoOtp,
            minutosVigencia: 10,
          })
        : false;
    } catch {
      enviado = false;
    }

    if (!enviado) {
      // Invalidar el token emitido si el proveedor de correo no está configurado o falló,
      // registrando el incidente de forma segura (sin OTP, sin DNI, sin correo ni datos clínicos)
      // y devolviendo la misma respuesta pública indistinguible para impedir enumeración.
      this.tokensVinculacion.delete(`${dniLimpio}:${correoLimpio}`);
      this.logger.warn(
        '[VINCULACIÓN PACIENTE] No fue posible despachar el correo de verificación por falta de configuración o error del proveedor externo.',
      );
      return respuestaGenerica;
    }

    return respuestaGenerica;
  }

  /**
   * Paso 2 de vinculación segura:
   * Valida y consume sincrónicamente el token de un solo uso ANTES de cualquier operación asíncrona
   * para impedir condiciones de carrera (TOCTOU) ante solicitudes concurrentes.
   */
  async confirmarVinculacion(dto: ConfirmarVinculacionDto, usuarioExistenteId?: string) {
    const dniLimpio = dto.dni.trim();
    const correoLimpio = dto.correo.trim().toLowerCase();
    const clave = `${dniLimpio}:${correoLimpio}`;

    const registroToken = this.tokensVinculacion.get(clave);
    if (!registroToken) {
      throw new BadRequestException('El código de verificación es inválido o no existe una solicitud activa');
    }

    if (registroToken.usado) {
      throw new BadRequestException('Este código de verificación ya fue utilizado anteriormente');
    }

    if (Date.now() > registroToken.expiraEn) {
      this.tokensVinculacion.delete(clave);
      throw new BadRequestException('El código de verificación ha expirado. Solicite un nuevo código');
    }

    const hashRecibido = this.hashTokenVinculacion(dto.tokenVerificacion);
    const bufRecibido = Buffer.from(hashRecibido, 'hex');
    const bufEsperado = Buffer.from(registroToken.tokenHash, 'hex');
    const coincideHash =
      bufRecibido.length === bufEsperado.length &&
      timingSafeEqual(bufRecibido, bufEsperado);

    if (!coincideHash) {
      registroToken.intentosFallidos += 1;
      if (registroToken.intentosFallidos >= 3) {
        this.tokensVinculacion.delete(clave);
      }
      throw new BadRequestException('El código de verificación es inválido');
    }

    // Consumo atómico y sincrónico del OTP ANTES del primer `await` (elimina ventana TOCTOU).
    // Una segunda solicitud concurrente que llegue en el mismo tick verá `registroToken.usado === true`
    // y será rechazada de inmediato sin poder reutilizar el código.
    registroToken.usado = true;

    // Si se intenta asociar una cuenta ya existente, verificar que no esté ya vinculada a otro paciente
    if (usuarioExistenteId) {
      const pacienteYaAsociadoAUsuario = await this.prisma.paciente.findUnique({
        where: { usuarioId: usuarioExistenteId },
        select: { id: true },
      });
      if (pacienteYaAsociadoAUsuario) {
        throw new BadRequestException(
          'Esta cuenta de usuario ya se encuentra vinculada a un expediente de paciente y no puede asociarse a otro',
        );
      }
    }

    const paciente = await this.prisma.paciente.findUnique({
      where: { id: registroToken.pacienteId },
      select: {
        id: true,
        dni: true,
        correo: true,
        usuarioId: true,
        estaActivo: true,
      },
    });

    if (
      !paciente ||
      !paciente.estaActivo ||
      paciente.dni !== dniLimpio ||
      (paciente.correo || '').trim().toLowerCase() !== correoLimpio
    ) {
      throw new BadRequestException('No se pudo verificar la integridad del expediente a vincular');
    }

    if (paciente.usuarioId !== null) {
      throw new BadRequestException(
        'El expediente del paciente ya se encuentra vinculado a una cuenta de usuario',
      );
    }

    const correoOcupado = await this.prisma.usuario.findUnique({
      where: { correo: correoLimpio },
      select: { id: true },
    });

    if (correoOcupado && correoOcupado.id !== usuarioExistenteId) {
      throw new BadRequestException(
        'El correo electrónico ya se encuentra asociado a otra cuenta de usuario',
      );
    }

    const salt = await bcrypt.genSalt(10);
    const contrasenaHash = await bcrypt.hash(dto.contrasena, salt);

    return this.prisma.$transaction(async (tx) => {
      const usuarioFinal = usuarioExistenteId
        ? await tx.usuario.update({
            where: { id: usuarioExistenteId },
            data: { contrasenaHash, rol: Rol.PACIENTE },
          })
        : await tx.usuario.create({
            data: {
              correo: correoLimpio,
              contrasenaHash,
              rol: Rol.PACIENTE,
            },
          });

      const actualizacion = await tx.paciente.updateMany({
        where: {
          id: paciente.id,
          usuarioId: null,
        },
        data: {
          usuarioId: usuarioFinal.id,
        },
      });

      if (actualizacion.count === 0) {
        throw new BadRequestException('El expediente ya fue vinculado por otra operación');
      }

      const pacienteVinculado = await tx.paciente.findUnique({
        where: { id: paciente.id },
        select: {
          id: true,
          dni: true,
          nombres: true,
          apellidos: true,
          telefono: true,
          correo: true,
          fechaNacimiento: true,
          genero: true,
          direccion: true,
          estaActivo: true,
        },
      });

      const payload = {
        sub: usuarioFinal.id,
        correo: usuarioFinal.correo,
        rol: usuarioFinal.rol,
      };

      const token = this.jwtService.sign(payload);

      return {
        token,
        usuario: {
          id: usuarioFinal.id,
          correo: usuarioFinal.correo,
          rol: usuarioFinal.rol,
          perfil: pacienteVinculado,
        },
      };
    });
  }
}
