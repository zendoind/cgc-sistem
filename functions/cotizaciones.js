export async function onRequest(context) {
  const destino = new URL('/', context.request.url);
  const origen = context.env.ASSETS?.fetch
    ? await context.env.ASSETS.fetch(new Request(destino, { headers: context.request.headers }))
    : await fetch(destino, { headers: context.request.headers });
  return new Response(origen.body, { status: 200, headers: origen.headers });
}
