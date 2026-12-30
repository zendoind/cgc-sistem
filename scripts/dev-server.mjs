import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { handle } from '../functions/lib/handler.mjs';
import { createMemoryStore } from '../functions/lib/store-memory.mjs';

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
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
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
    const candidatos = [join(raiz, pedido), join(raiz, 'public', pedido)];
    if (pedido === '/planilla.js') candidatos.push(join(raiz, 'functions/lib/planilla.js'));
    if (pedido === '/xlsx.full.min.js') candidatos.push(join(raiz, 'node_modules/xlsx/dist/xlsx.full.min.js'));
    let contenido;
    let tipo = 'application/octet-stream';
    let encontrado = false;
    for (const candidato of candidatos) {
      const archivo = normalize(candidato);
      if (!archivo.startsWith(raiz)) continue;
      try {
        contenido = await readFile(archivo);
        tipo = tipos[extname(archivo)] || tipo;
        encontrado = true;
        break;
      } catch { /* se prueba el siguiente lugar */ }
    }
    if (!encontrado) {
      res.writeHead(404).end('No encontrado');
      return;
    }
    res.writeHead(200, { 'Content-Type': tipo, 'Cache-Control': 'no-store' });
    res.end(contenido);
  } catch (error) {
    res.writeHead(error?.code === 'ENOENT' ? 404 : 500).end(error?.code === 'ENOENT' ? 'No encontrado' : 'Error');
  }
}).listen(puerto, '127.0.0.1', () => {
  console.log(`CGC Bordados en http://127.0.0.1:${puerto}`);
});
