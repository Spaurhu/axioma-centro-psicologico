import { Module, NestModule, MiddlewareConsumer } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './modulos/auth/auth.module';
import { PsicologosModule } from './modulos/psicologos/psicologos.module';
import { PacientesModule } from './modulos/pacientes/pacientes.module';
import { PaquetesModule } from './modulos/paquetes/paquetes.module';
import { CitasModule } from './modulos/citas/citas.module';
import { MlModule } from './modulos/ml/ml.module';
import { PagosModule } from './modulos/pagos/pagos.module';
import { AppController } from './app.controller';
import { HelmetMiddleware } from './comun/helmet.middleware';
import { RateLimitGuard } from './comun/rate-limit.guard';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    PsicologosModule,
    PacientesModule,
    PaquetesModule,
    CitasModule,
    MlModule,
    PagosModule,
  ],
  controllers: [AppController],
  providers: [
    {
      provide: APP_GUARD,
      useClass: RateLimitGuard,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(HelmetMiddleware).forRoutes('*');
  }
}
