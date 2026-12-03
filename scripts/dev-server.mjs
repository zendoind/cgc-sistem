import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { handle } from '../netlify/functions/lib/handler.mjs';
import { createMemoryStore } from '../netlify/functions/lib/store-memory.mjs';

const store = createMemoryStore();
const env = {
  CGC_CLAVE_DUENO: process.env.CGC_CLAVE_DUENO || 'cgc',
  CGC_CLAVE_EMPLEADO: process.env.CGC_CLAVE_EMPLEADO || 'zendo',
  CGC_SESION_SECRETO: process.env.CGC_SESION_SECRETO || 'solo-desarrollo-local',
};
const tipos = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};
const raiz = normalize(new URL('..', import.meta.url).pathname);
const puerto = Number(process.env.PORT || 4173);

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://127.0.0.1:${puerto}`);
    if (url.pathname.startsWith('/api/')) {
      const trozos = [];
      for await (const trozo of req) trozos.push(trozo);
      const cuerpo = Buffer.concat(trozos);
      const respuesta = await handle(new Request(url, {
        method: req.method,
        headers: req.headers,
        body: req.method === 'GET' || req.method === 'HEAD' ? undefined : cuerpo,
      }), { store, env });
      res.writeHead(respuesta.status, Object.fromEntries(respuesta.headers));
      res.end(Buffer.from(await respuesta.arrayBuffer()));
      return;
    }
    const pedido = url.pathname === '/' || url.pathname === '/cotizaciones' ? '/index.html' : decodeURIComponent(url.pathname);
    const archivo = normalize(join(raiz, pedido));
    if (!archivo.startsWith(raiz)) {
      res.writeHead(403).end('No permitido');
      return;
    }
    const contenido = await readFile(archivo);
    res.writeHead(200, { 'Content-Type': tipos[extname(archivo)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(contenido);
  } catch (error) {
    res.writeHead(error?.code === 'ENOENT' ? 404 : 500).end(error?.code === 'ENOENT' ? 'No encontrado' : 'Error');
  }
}).listen(puerto, '127.0.0.1', () => {
  console.log(`CGC Bordados en http://127.0.0.1:${puerto}`);
});
