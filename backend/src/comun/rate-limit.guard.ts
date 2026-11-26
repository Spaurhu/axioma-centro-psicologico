import {
  Injectable,
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

export const RATE_LIMIT_KEY = 'axioma_rate_limit';

export interface OpcionesRateLimit {
  limit: number;
  ttlMs: number;
}

export const RateLimit = (opciones: OpcionesRateLimit) =>
  SetMetadata(RATE_LIMIT_KEY, opciones);

export interface RegistroVentana {
  conteo: number;
  reinicioEn: number;
}

const PROXIES_LOCALES_CONFIABLES = new Set([
  '127.0.0.1',
  '::1',
  '::ffff:127.0.0.1',
]);

@Injectable()
export class RateLimitGuard implements CanActivate {
  private static readonly almacenes = new Map<string, RegistroVentana>();
  private static ultimaLimpieza = Date.now();

  public static readonly MAX_ENTRADAS_ALMACEN = 5000;
  public static readonly INTERVALO_LIMPIEZA_MS = 30_000;

  // Límite global amplio para no bloquear la carga simultánea de paneles (120 peticiones / min por ruta)
  private readonly limiteGlobalPorDefecto: OpcionesRateLimit = {
    limit: 120,
    ttlMs: 60_000,
  };

  constructor(private readonly reflector: Reflector) {}

  static limpiarContadores(): void {
    RateLimitGuard.almacenes.clear();
    RateLimitGuard.ultimaLimpieza = Date.now();
  }

  static obtenerTamanoAlmacen(): number {
    return RateLimitGuard.almacenes.size;
  }

  static obtenerRegistro(clave: string): RegistroVentana | undefined {
    return RateLimitGuard.almacenes.get(clave);
  }

  /**
   * Purga únicamente las entradas cuya ventana de tiempo ya expiró (ahora >= reinicioEn).
   * Nunca elimina ni reinicia contadores de ventanas activas vigentes.
   */
  static limpiarEntradasExpiradas(ahora: number = Date.now()): number {
    let eliminadas = 0;
    for (const [clave, registro] of RateLimitGuard.almacenes.entries()) {
      if (ahora >= registro.reinicioEn) {
        RateLimitGuard.almacenes.delete(clave);
        eliminadas += 1;
      }
    }
    RateLimitGuard.ultimaLimpieza = ahora;
    return eliminadas;
  }

  /**
   * Obtiene la IP real del cliente sin confiar en cabeceras X-Forwarded-For manipuladas por el usuario.
   * - Si Express tiene configurado `trust proxy`, `req.ip` ya fue resuelto de forma segura por Express.
   * - Nunca lee directamente `X-Forwarded-For` salvo que `TRUST_PROXY` esté explícitamente habilitado
   *   y la conexión provenga de un proxy inverso confiable configurado.
   */
  static extraerIpClienteConfiable(req: any): string {
    const ipSocket = req?.socket?.remoteAddress || req?.connection?.remoteAddress;

    // 1. Si Express ya calculó req.ip (respetando su configuración `trust proxy`), usarla si no hubo manipulación
    const trustProxyConfig = process.env.TRUST_PROXY?.trim();
    const proxyConfiableHabilitado =
      Boolean(trustProxyConfig) &&
      trustProxyConfig !== 'false' &&
      trustProxyConfig !== '0';

    if (proxyConfiableHabilitado && ipSocket && RateLimitGuard.esProxyConfiable(ipSocket, trustProxyConfig!)) {
      const xff = req?.headers?.['x-forwarded-for'];
      if (typeof xff === 'string' && xff.trim().length > 0) {
        const partes = xff
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean);
        if (partes.length > 0) {
          // Tomar el último salto externo agregado por el proxy confiable
          return partes[partes.length - 1];
        }
      }
    }

    if (typeof req?.ip === 'string' && req.ip.trim().length > 0) {
      return req.ip.trim();
    }

    if (typeof ipSocket === 'string' && ipSocket.trim().length > 0) {
      return ipSocket.trim();
    }

    return '127.0.0.1';
  }

  private static esProxyConfiable(ipSocket: string, config: string): boolean {
    const normalizada = ipSocket.trim();
    if (config === 'true' || config === 'loopback' || config === '1') {
      return PROXIES_LOCALES_CONFIABLES.has(normalizada);
    }
    const lista = config
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    if (lista.includes('loopback') && PROXIES_LOCALES_CONFIABLES.has(normalizada)) {
      return true;
    }
    return lista.includes(normalizada);
  }

  canActivate(context: ExecutionContext): boolean {
    const opciones =
      this.reflector.getAllAndOverride<OpcionesRateLimit>(RATE_LIMIT_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) || this.limiteGlobalPorDefecto;

    const http = context.switchToHttp();
    const req = http.getRequest();
    const res = http.getResponse();

    const ahora = Date.now();

    if (
      ahora - RateLimitGuard.ultimaLimpieza >= RateLimitGuard.INTERVALO_LIMPIEZA_MS ||
      RateLimitGuard.almacenes.size >= RateLimitGuard.MAX_ENTRADAS_ALMACEN
    ) {
      RateLimitGuard.limpiarEntradasExpiradas(ahora);
    }

    const ip = RateLimitGuard.extraerIpClienteConfiable(req);
    const metodo = req?.method || 'GET';
    const rutaHandler = `${context.getClass().name}:${context.getHandler().name}`;
    const clave = `${ip}:${metodo}:${rutaHandler}`;

    let registro = RateLimitGuard.almacenes.get(clave);

    if (!registro || ahora >= registro.reinicioEn) {
      // Si el almacén alcanzó el límite máximo de entradas activas y es una clave nueva,
      // rechazar preventivamente con 429 sin desalojar ni reiniciar contadores activos existentes.
      if (
        !RateLimitGuard.almacenes.has(clave) &&
        RateLimitGuard.almacenes.size >= RateLimitGuard.MAX_ENTRADAS_ALMACEN
      ) {
        if (res && typeof res.setHeader === 'function') {
          res.setHeader('Retry-After', '30');
        }
        throw new HttpException(
          'El servidor está procesando un alto volumen de solicitudes. Por favor, inténtelo nuevamente en unos segundos.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      registro = {
        conteo: 0,
        reinicioEn: ahora + opciones.ttlMs,
      };
    }

    registro.conteo += 1;
    RateLimitGuard.almacenes.set(clave, registro);

    const restantes = Math.max(0, opciones.limit - registro.conteo);
    const segundosRestantes = Math.max(1, Math.ceil((registro.reinicioEn - ahora) / 1000));

    if (res && typeof res.setHeader === 'function') {
      res.setHeader('X-RateLimit-Limit', String(opciones.limit));
      res.setHeader('X-RateLimit-Remaining', String(restantes));
      res.setHeader('X-RateLimit-Reset', String(segundosRestantes));
    }

    if (registro.conteo > opciones.limit) {
      if (res && typeof res.setHeader === 'function') {
        res.setHeader('Retry-After', String(segundosRestantes));
      }
      throw new HttpException(
        'Demasiadas solicitudes en un corto periodo. Por favor, espere unos segundos antes de volver a intentarlo.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return true;
  }
}
