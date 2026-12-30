import { entornoEfectivo } from '../lib/auth.mjs';
import { handle } from '../lib/handler.mjs';
import { createD1Store } from '../lib/store-d1.mjs';
import { createMemoryStore } from '../lib/store-memory.mjs';

const almacenMemoria = createMemoryStore();

export async function onRequest(context) {
  const env = entornoEfectivo(context.env);
  if (env.CGC_ALMACEN === 'memoria') {
    return handle(context.request, { store: almacenMemoria, env });
  }
  if (!context.env?.DB) {
    return new Response(JSON.stringify({ error: 'Falta el binding D1 (DB).' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }
  return handle(context.request, {
    store: createD1Store(context.env.DB),
    env,
  });
}
