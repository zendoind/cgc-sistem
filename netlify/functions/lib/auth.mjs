import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const DIA = 24 * 60 * 60 * 1000;

export function compararSecreto(ingresada, esperada) {
  const a = createHash('sha256').update(String(ingresada ?? '')).digest();
  const b = createHash('sha256').update(String(esperada ?? '')).digest();
  return timingSafeEqual(a, b);
}

export function firmarSesion(rol, secreto, ahora = Date.now()) {
  const cuerpo = Buffer.from(JSON.stringify({ rol, exp: ahora + 14 * DIA })).toString('base64url');
  const firma = createHmac('sha256', secreto).update(cuerpo).digest('base64url');
  return `${cuerpo}.${firma}`;
}

export function leerSesion(token, secreto, ahora = Date.now()) {
  if (!token || !secreto || !token.includes('.')) return null;
  const [cuerpo, firma] = token.split('.');
  if (!cuerpo || !firma) return null;
  const esperada = createHmac('sha256', secreto).update(cuerpo).digest('base64url');
  const a = Buffer.from(firma);
  const b = Buffer.from(esperada);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const datos = JSON.parse(Buffer.from(cuerpo, 'base64url').toString());
    if ((datos.rol !== 'dueno' && datos.rol !== 'empleado') || typeof datos.exp !== 'number' || datos.exp < ahora) return null;
    return { rol: datos.rol };
  } catch {
    return null;
  }
}

export function exigirEntorno(env) {
  const faltan = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'CGC_CLAVE_DUENO', 'CGC_CLAVE_EMPLEADO', 'CGC_SESION_SECRETO']
    .filter(nombre => !env[nombre]);
  return faltan;
}
