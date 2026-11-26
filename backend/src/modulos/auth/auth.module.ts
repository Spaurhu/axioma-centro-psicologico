import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtStrategy } from './jwt.strategy';
import { obtenerJwtSecretObligatorio } from './jwt-config';
import { NotificacionesService } from '../../comun/notificaciones.service';

@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      useFactory: () => ({
        secret: obtenerJwtSecretObligatorio(),
        signOptions: { expiresIn: (process.env.JWT_EXPIRES_IN || '12h') as any },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy, NotificacionesService],
  exports: [AuthService, JwtModule, PassportModule],
})
export class AuthModule {}
