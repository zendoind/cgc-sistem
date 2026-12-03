import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { handle } from '../functions/lib/handler.mjs';
import { createMemoryStore } from '../functions/lib/store-memory.mjs';

const env = {
  CGC_CLAVE_DUENO: 'cgc',
  CGC_CLAVE_EMPLEADO: 'zendo',
  CGC_SESION_SECRETO: 'secreto-de-prueba',
};

function llamar(store, ruta, { method = 'GET', token, body } = {}) {
  return handle(new Request(`http://taller.local${ruta}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body == null ? undefined : JSON.stringify(body),
  }), { store, env });
}

async function json(respuesta) {
  return { status: respuesta.status, cuerpo: await respuesta.json() };
}

function cotizacion(solicitud, precio = 1500.5) {
  return {
    solicitud,
    fecha: '2026-12-03',
    cliente: 'María Pérez',
    telefono: '3815550000',
    datos: 'Local 44',
    costoEstimado: 8000,
    matriz: 15000,
    items: [
      {
        tipoServicio: 'tercero', prenda: 'Remera', cantidad: 2, seguro: 1000, observaciones: 'Algodón',
        lineas: [{ ubicacion: 'Pecho izquierdo', tamano: 8, cantidad: 2, precio, incluyePrenda: false, descripcion: 'Bordado remera' }],
      },
      {
        tipoServicio: 'propia', prenda: 'Gorra', cantidad: 1, color: 'Negro', talle: 'S AL 4XL', seguro: 0,
        lineas: [{ ubicacion: 'Frente de gorra', tamano: 6, cantidad: 1, precio: 4000, incluyePrenda: true, descripcion: 'Gorra con bordado' }],
      },
    ],
  };
}

test('sin variables de entorno igual distingue los roles', async () => {
  const store = createMemoryStore();
  const malo = await json(await handle(new Request('http://taller.local/api/sesion', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clave: 'otra' }),
  }), { store, env: {} }));
  const dueno = await json(await handle(new Request('http://taller.local/api/sesion', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clave: 'cgc' }),
  }), { store, env: { SUPABASE_URL: '' } }));
  assert.equal(malo.status, 401);
  assert.equal(dueno.cuerpo.rol, 'dueno');
  assert.equal(dueno.status, 200);
});

test('la contraseña incorrecta no entra y la correcta distingue los roles', async () => {
  const store = createMemoryStore();
  assert.equal((await json(await llamar(store, '/api/sesion', { method: 'POST', body: { clave: 'otra' } }))).status, 401);
  const dueno = await json(await llamar(store, '/api/sesion', { method: 'POST', body: { clave: 'cgc' } }));
  const empleado = await json(await llamar(store, '/api/sesion', { method: 'POST', body: { clave: 'zendo' } }));
  assert.equal(dueno.cuerpo.rol, 'dueno');
  assert.equal(dueno.cuerpo.nombre, 'Walt');
  assert.equal(empleado.cuerpo.rol, 'empleado');
  assert.equal((await json(await llamar(store, '/api/datos'))).status, 401);
});

test('cotizaciones, pedidos, historial y finanzas quedan en la nube según el rol', async () => {
  const store = createMemoryStore();
  const dueno = (await json(await llamar(store, '/api/sesion', { method: 'POST', body: { clave: 'cgc' } }))).cuerpo.token;
  const empleado = (await json(await llamar(store, '/api/sesion', { method: 'POST', body: { clave: 'zendo' } }))).cuerpo.token;
  const solicitud = crypto.randomUUID();

  const creada = await json(await llamar(store, '/api/cotizaciones', { method: 'POST', token: empleado, body: cotizacion(solicitud) }));
  assert.equal(creada.status, 201);
  assert.equal(creada.cuerpo.numero, 4644);
  assert.equal(creada.cuerpo.items.length, 2);
  assert.equal(creada.cuerpo.items[0].lineas[0].precio, 1500.5);
  assert.equal(creada.cuerpo.total, 22001);
  assert.equal(creada.cuerpo.cliente, 'María Pérez');

  const repetida = await json(await llamar(store, '/api/cotizaciones', { method: 'POST', token: empleado, body: cotizacion(solicitud, 1) }));
  assert.equal(repetida.cuerpo.numero, 4644);
  assert.equal(repetida.cuerpo.items[0].lineas[0].precio, 1500.5);

  const editada = await json(await llamar(store, '/api/cotizaciones/4644', {
    method: 'PATCH', token: empleado, body: cotizacion(solicitud, 2000),
  }));
  assert.equal(editada.cuerpo.numero, 4644);
  assert.equal(editada.cuerpo.items[0].lineas[0].precio, 2000);
  assert.equal(editada.cuerpo.total, 23000);

  const segunda = await json(await llamar(store, '/api/cotizaciones', { method: 'POST', token: dueno, body: cotizacion(crypto.randomUUID(), 10) }));
  assert.equal(segunda.cuerpo.numero, 4645);

  const pedido = await json(await llamar(store, '/api/pedidos', {
    method: 'PUT', token: empleado, body: {
      cliente: 'María Pérez', tel: '3815550000', canal: 'WhatsApp', est: 'Evento',
      cotizacion: 4644, matriz: 15000, sena: 5000, costo: 8000, pago: 'sena', abonado: 5000,
      items: [
        { prenda: 'Remera', cant: 2, tipoServicio: 'tercero', bs: [{ zona: 'Pecho izquierdo', cat: 'Catálogo', ancho: 8, precio: 2000 }] },
        { prenda: 'Gorra', cant: 1, tipoServicio: 'propia', color: 'Negro', bs: [{ zona: 'Frente gorra', cat: 'Diseño nuevo', ancho: 6, precio: 4000 }] },
      ],
    },
  }));
  assert.equal(pedido.status, 200);
  assert.equal(pedido.cuerpo.id, 1330);
  assert.equal(pedido.cuerpo.cotizacion, 4644);
  assert.equal(pedido.cuerpo.cliente, 'María Pérez');
  assert.equal(pedido.cuerpo.items.length, 2);
  assert.equal(pedido.cuerpo.total, 23000);
  assert.equal(pedido.cuerpo.pago, 'sena');
  assert.equal((await json(await llamar(store, '/api/cotizaciones/4644', { token: empleado }))).cuerpo.estado, 'convertida');

  const entregado = await json(await llamar(store, '/api/pedidos', {
    method: 'PUT', token: empleado, body: { ...pedido.cuerpo, estado: 'Entregado', pago: 'pendiente', abonado: 0 },
  }));
  assert.equal(entregado.cuerpo.estado, 'Entregado');
  assert.equal(entregado.cuerpo.pago, 'pendiente');
  assert.ok(entregado.cuerpo.fentregado);

  const vistaEmpleado = await json(await llamar(store, '/api/datos', { token: empleado }));
  assert.equal(vistaEmpleado.cuerpo.pedidos.length, 0);
  assert.deepEqual(vistaEmpleado.cuerpo.gastos, []);
  assert.deepEqual(vistaEmpleado.cuerpo.costos, {});
  assert.equal((await json(await llamar(store, '/api/gastos', { method: 'POST', token: empleado, body: { concepto: 'Hilo', monto: 1000, tipo: 'materiales' } }))).status, 403);
  assert.equal((await json(await llamar(store, '/api/pedidos', { method: 'PUT', token: empleado, body: { ...entregado.cuerpo, notas: 'cambio' } }))).status, 403);

  const vistaDueno = await json(await llamar(store, '/api/datos', { token: dueno }));
  assert.equal(vistaDueno.cuerpo.pedidos.length, 1);
  assert.equal(vistaDueno.cuerpo.pedidos[0].estado, 'Entregado');
  const gasto = await json(await llamar(store, '/api/gastos', {
    method: 'POST', token: dueno, body: { concepto: 'Hilo', monto: 2500, tipo: 'materiales', pedido: 1330, fecha: '2026-12-03' },
  }));
  assert.equal(gasto.status, 201);
  const costos = await json(await llamar(store, '/api/costos', {
    method: 'PUT', token: dueno, body: { costos: { '2026-12': [{ n: 'Alquiler', m: 120000, nc: 0, ipc: 1 }] } },
  }));
  assert.equal(costos.status, 200);
  const completo = await json(await llamar(store, '/api/datos', { token: dueno }));
  assert.equal(completo.cuerpo.gastos[0].monto, 2500);
  assert.equal(completo.cuerpo.costos['2026-12'][0].m, 120000);
  assert.equal(completo.cuerpo.cotizaciones.find(item => item.numero === 4644).pedidoNumero, 1330);
});

test('el SQL deja la base cerrada para anon y authenticated', async () => {
  const sql = await readFile(new URL('../supabase/migrations/20261203220000_esquema_cgc.sql', import.meta.url), 'utf8');
  for (const tabla of ['clientes', 'cotizaciones', 'cotizacion_prendas', 'cotizacion_lineas', 'pedidos', 'pedido_prendas', 'pedido_bordados', 'gastos', 'costos_fijos', 'zonas', 'configuracion', 'secuencias']) {
    assert.match(sql, new RegExp(`alter table public\\.${tabla} enable row level security`));
    assert.match(sql, new RegExp(`alter table public\\.${tabla} force row level security`));
  }
  assert.match(sql, /revoke all on table[\s\S]*from anon, authenticated/);
  assert.match(sql, /grant select, insert, update, delete on all tables in schema public to service_role/);
  assert.match(sql, /security_invoker = true/);
  assert.doesNotMatch(sql, /create policy/i);
  assert.doesNotMatch(sql, /to anon/i);
  const publicados = await Promise.all(['index.html', 'cotizaciones.js', 'cgc-api.js'].map(archivo => readFile(new URL(`../${archivo}`, import.meta.url), 'utf8')));
  for (const fuente of publicados) assert.doesNotMatch(fuente, /zendo|sb_secret|service_role/i);
});
