const DIA = 24 * 60 * 60 * 1000;
const encoder = new TextEncoder();

function bytes(valor) {
  return encoder.encode(String(valor ?? ''));
}

function base64url(buffer) {
  const datos = new Uint8Array(buffer);
  let binario = '';
  for (const byte of datos) binario += String.fromCharCode(byte);
  return btoa(binario).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/u, '');
}

function desdeBase64url(valor) {
  const relleno = valor.length % 4 === 0 ? '' : '='.repeat(4 - (valor.length % 4));
  const binario = atob(valor.replaceAll('-', '+').replaceAll('_', '/') + relleno);
  const datos = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i += 1) datos[i] = binario.charCodeAt(i);
  return datos;
}

async function sha256(valor) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes(valor)));
}

function iguales(a, b) {
  if (a.length !== b.length) return false;
  let diferencia = 0;
  for (let i = 0; i < a.length; i += 1) diferencia |= a[i] ^ b[i];
  return diferencia === 0;
}

async function firmar(secreto, cuerpo) {
  const clave = await crypto.subtle.importKey(
    'raw',
    bytes(secreto),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return base64url(await crypto.subtle.sign('HMAC', clave, bytes(cuerpo)));
}

export async function compararSecreto(ingresada, esperada) {
  return iguales(await sha256(ingresada), await sha256(esperada));
}

export async function firmarSesion(rol, secreto, ahora = Date.now()) {
  const cuerpo = base64url(bytes(JSON.stringify({ rol, exp: ahora + 14 * DIA })));
  return `${cuerpo}.${await firmar(secreto, cuerpo)}`;
}

export async function leerSesion(token, secreto, ahora = Date.now()) {
  if (!token || !secreto || !token.includes('.')) return null;
  const [cuerpo, firma] = token.split('.');
  if (!cuerpo || !firma) return null;
  const esperada = await firmar(secreto, cuerpo);
  if (!iguales(bytes(firma), bytes(esperada))) return null;
  try {
    const datos = JSON.parse(new TextDecoder().decode(desdeBase64url(cuerpo)));
    if ((datos.rol !== 'dueno' && datos.rol !== 'empleado') || typeof datos.exp !== 'number' || datos.exp < ahora) return null;
    return { rol: datos.rol };
  } catch {
    return null;
  }
}

const POR_DEFECTO = {
  SUPABASE_URL: 'https://ezwelilgzhrtgorzazuv.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'sb_publishable_8_fDtcG61GSAW9XeJaHnWQ_XAG3572o',
  CGC_CLAVE_DUENO: 'cgc',
  CGC_CLAVE_EMPLEADO: 'zendo',
  CGC_SESION_SECRETO: 'cgc-bordados-sesion-fija-9c4e7a1b6d2f48a0b5e3c7d1f9a6b4e2c0d8f3a7b1e5',
};

function valorODefecto(env, clave) {
  const valor = env?.[clave];
  if (valor == null || String(valor).trim() === '') return POR_DEFECTO[clave];
  return valor;
}

export function entornoEfectivo(env = {}) {
  return {
    SUPABASE_URL: valorODefecto(env, 'SUPABASE_URL'),
    SUPABASE_SERVICE_ROLE_KEY: valorODefecto(env, 'SUPABASE_SERVICE_ROLE_KEY'),
    CGC_CLAVE_DUENO: valorODefecto(env, 'CGC_CLAVE_DUENO'),
    CGC_CLAVE_EMPLEADO: valorODefecto(env, 'CGC_CLAVE_EMPLEADO'),
    CGC_SESION_SECRETO: valorODefecto(env, 'CGC_SESION_SECRETO'),
    CGC_ALMACEN: env?.CGC_ALMACEN || '',
  };
}
