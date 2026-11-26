import * as fs from 'fs';
import * as path from 'path';

let dotenvCargado = false;

function cargarEnvLocalSiExiste(): void {
  if (dotenvCargado || process.env.IGNORE_ENV_FILE === 'true') {
    return;
  }
  dotenvCargado = true;

  const posiblesRutas = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), 'backend/.env'),
  ];

  for (const ruta of posiblesRutas) {
    if (fs.existsSync(ruta)) {
      const contenido = fs.readFileSync(ruta, 'utf-8');
      for (const linea of contenido.split(/\r?\n/)) {
        const limpia = linea.trim();
        if (!limpia || limpia.startsWith('#')) continue;
        const idx = limpia.indexOf('=');
        if (idx === -1) continue;
        const clave = limpia.slice(0, idx).trim();
        let valor = limpia.slice(idx + 1).trim();
        if (
          (valor.startsWith('"') && valor.endsWith('"')) ||
          (valor.startsWith("'") && valor.endsWith("'"))
        ) {
          valor = valor.slice(1, -1);
        }
        if (process.env[clave] === undefined) {
          process.env[clave] = valor;
        }
      }
      break;
    }
  }
}

export const LONGITUD_MINIMA_JWT_SECRET = 16;

export function obtenerJwtSecretObligatorio(
  envSource: NodeJS.ProcessEnv = process.env,
): string {
  if (envSource === process.env) {
    cargarEnvLocalSiExiste();
  }

  const secret = envSource.JWT_SECRET?.trim();

  if (!secret) {
    throw new Error(
      'ERROR CRÍTICO DE SEGURIDAD: La variable de entorno JWT_SECRET es obligatoria y no está definida. El servidor no puede iniciar.',
    );
  }

  if (secret.length < LONGITUD_MINIMA_JWT_SECRET) {
    throw new Error(
      `ERROR CRÍTICO DE SEGURIDAD: La variable de entorno JWT_SECRET debe tener al menos ${LONGITUD_MINIMA_JWT_SECRET} caracteres.`,
    );
  }

  return secret;
}
