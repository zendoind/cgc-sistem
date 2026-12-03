import { entornoEfectivo } from '../lib/auth.mjs';
import { handle } from '../lib/handler.mjs';
import { createMemoryStore } from '../lib/store-memory.mjs';
import { createSupabaseStore } from '../lib/store-supabase.mjs';

export async function onRequest(context) {
  const env = entornoEfectivo(context.env);
  if (env.CGC_ALMACEN === 'memoria') {
    return handle(context.request, { store: createMemoryStore(), env });
  }
  return handle(context.request, {
    store: createSupabaseStore({
      url: env.SUPABASE_URL,
      serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY,
    }),
    env,
  });
}
