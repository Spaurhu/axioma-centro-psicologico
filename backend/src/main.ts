import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe, Logger } from '@nestjs/common';
import { obtenerJwtSecretObligatorio } from './modulos/auth/jwt-config';
import { aplicarCabecerasHelmet } from './comun/helmet.middleware';

async function bootstrap() {
  // Validar que JWT_SECRET esté presente y sea seguro antes de levantar la aplicación
  obtenerJwtSecretObligatorio();

  const app = await NestFactory.create(AppModule);
  const logger = new Logger('Bootstrap');

  // Configuración explícita de proxy inverso en Express para extracción confiable de IP en RateLimitGuard.
  // Por defecto está deshabilitado (false) para impedir falsificación de X-Forwarded-For en conexión directa.
  // En producción detrás de un proxy inverso conocido (ej. Nginx/Cloudflare local), definir TRUST_PROXY="loopback" o el número de saltos confiables.
  const expressInstance = app.getHttpAdapter().getInstance();
  if (expressInstance && typeof expressInstance.set === 'function') {
    const trustProxyEnv = process.env.TRUST_PROXY?.trim();
    if (!trustProxyEnv || trustProxyEnv === 'false' || trustProxyEnv === '0') {
      expressInstance.set('trust proxy', false);
    } else if (trustProxyEnv === 'true') {
      expressInstance.set('trust proxy', 'loopback');
    } else if (/^\d+$/.test(trustProxyEnv)) {
      expressInstance.set('trust proxy', Number(trustProxyEnv));
    } else {
      expressInstance.set('trust proxy', trustProxyEnv);
    }
  }

  // Cabeceras HTTP de seguridad (Helmet)
  app.use(aplicarCabecerasHelmet);

  // Prefijo global de API
  app.setGlobalPrefix('api');

  // Configuración de validación global con class-validator
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // Configuración de CORS para el Frontend Next.js
  app.enableCors({
    origin: process.env.FRONTEND_URL || 'http://localhost:3000',
    credentials: true,
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
  });

  const port = process.env.PORT || 4000;
  await app.listen(port);
  logger.log(` Servidor Backend Axioma corriendo en: http://localhost:${port}/api`);
}

bootstrap();
