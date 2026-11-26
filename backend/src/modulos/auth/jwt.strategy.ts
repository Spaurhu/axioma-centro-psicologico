import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../../prisma/prisma.service';
import { obtenerJwtSecretObligatorio } from './jwt-config';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: obtenerJwtSecretObligatorio(),
    });
  }

  async validate(payload: { sub: string; correo: string; rol: string }) {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        correo: true,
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

    if (!usuario || !usuario.estaActivo) {
      throw new UnauthorizedException('Usuario no autorizado o inactivo');
    }

    return usuario;
  }
}
