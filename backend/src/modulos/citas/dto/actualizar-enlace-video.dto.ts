import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength, ValidateBy, ValidateIf } from 'class-validator';

/**
 * Valida que una URL corresponda estrictamente a una sala HTTPS real de Google Meet
 * (https://meet.google.com/...) y no sea un enlace ficticio autogenerado ni de otro dominio.
 */
export function esUrlGoogleMeetValida(valor: unknown): boolean {
  if (typeof valor !== 'string') return false;
  const limpio = valor.trim();
  if (!limpio || limpio.length > 255) return false;

  let parsed: URL;
  try {
    parsed = new URL(limpio);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:') return false;
  if (parsed.hostname.toLowerCase() !== 'meet.google.com') return false;
  if (parsed.username || parsed.password) return false;

  const pathname = parsed.pathname.replace(/^\/+|\/+$/g, '');
  if (!pathname) return false;

  // Rechazar enlaces ficticios antiguos del tipo /axioma-...
  if (/^axioma-/i.test(pathname)) return false;

  // Aceptar código estándar de Google Meet (xxx-xxxx-xxx) o ruta válida de sala en meet.google.com
  const esCodigoReunion = /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/i.test(pathname);
  const esLookupReunion = /^lookup\/[a-z0-9-]+$/i.test(pathname);
  const esSalaAlfanumerica = /^[a-z0-9]{3,15}(?:-[a-z0-9]{3,15}){1,3}$/i.test(pathname);

  return esCodigoReunion || esLookupReunion || esSalaAlfanumerica;
}

export class ActualizarEnlaceVideoDto {
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @ValidateIf((o) => o.enlaceVideo !== undefined && o.enlaceVideo !== null && o.enlaceVideo !== '')
  @IsString({ message: 'El enlace de videollamada debe ser una cadena de texto' })
  @MaxLength(255, { message: 'El enlace de videollamada no puede exceder los 255 caracteres' })
  @ValidateBy({
    name: 'esUrlGoogleMeetValida',
    validator: {
      validate: (value) => esUrlGoogleMeetValida(value),
      defaultMessage: () =>
        'El enlace de videollamada debe ser una URL HTTPS válida del dominio permitido meet.google.com (ej. https://meet.google.com/abc-defg-hij)',
    },
  })
  enlaceVideo?: string | null;
}
