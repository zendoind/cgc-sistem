import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/netlify-db';

const db = drizzle();
const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default async function handler(request: Request) {
  if (new URL(request.url).pathname !== '/api/cotizaciones') {
    return new Response(null, { status: 404 });
  }
  if (request.method !== 'POST') {
    return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  }
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    return new Response(null, { status: 415 });
  }

  try {
    const body = await request.text();
    if (body.length > 96) return new Response(null, { status: 413 });
    const solicitud = JSON.parse(body)?.solicitud;
    if (typeof solicitud !== 'string' || !uuidV4.test(solicitud)) {
      return new Response(null, { status: 400 });
    }
    const { rows } = await db.execute<{ numero: number }>(
      sql`select public.emitir_cotizacion(${solicitud}::uuid) as numero`,
    );
    return Response.json(rows[0], { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof SyntaxError) return new Response(null, { status: 400 });
    return new Response(null, { status: 503 });
  }
}
