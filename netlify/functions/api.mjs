import { exigirEntorno } from './lib/auth.mjs';
import { handle } from './lib/handler.mjs';
import { createSupabaseStore } from './lib/store-supabase.mjs';

export default async function handler(request) {
  const faltan = exigirEntorno(process.env);
  if (faltan.length) {
    return Response.json(
      { error: `Falta configurar en Netlify: ${faltan.join(', ')}.` },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  const store = createSupabaseStore({
    url: process.env.SUPABASE_URL,
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  });
  return handle(request, { store, env: process.env });
}

export const config = { path: '/api/*' };
