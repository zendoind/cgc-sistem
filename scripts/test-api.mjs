import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { handle } from '../functions/lib/handler.mjs';
import { createD1Store } from '../functions/lib/store-d1.mjs';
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
  assert.equal(creada.cuerpo.costoEstimado, undefined);
  assert.equal(creada.cuerpo.mail, '');

  const repetida = await json(await llamar(store, '/api/cotizaciones', { method: 'POST', token: empleado, body: cotizacion(solicitud, 1) }));
  assert.equal(repetida.cuerpo.numero, 4644);
  assert.equal(repetida.cuerpo.items[0].lineas[0].precio, 1500.5);

  const editada = await json(await llamar(store, '/api/cotizaciones/4644', {
    method: 'PATCH', token: empleado, body: cotizacion(solicitud, 2000),
  }));
  assert.equal(editada.cuerpo.numero, 4644);
  assert.equal(editada.cuerpo.items[0].lineas[0].precio, 2000);
  assert.equal(editada.cuerpo.total, 23000);
  assert.equal(editada.cuerpo.costoEstimado, undefined);

  const conContacto = await json(await llamar(store, '/api/cotizaciones/4644', {
    method: 'PATCH', token: empleado, body: { ...cotizacion(solicitud, 2000), telefono: '3815550000', whatsapp: '3815551111', mail: '' },
  }));
  assert.equal(conContacto.cuerpo.telefono, '3815550000');
  assert.equal(conContacto.cuerpo.whatsapp, '3815551111');
  assert.equal(conContacto.cuerpo.mail, '');
  assert.equal(conContacto.cuerpo.numero, 4644);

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
  assert.equal(pedido.cuerpo.saldo, 18000);
  assert.equal(pedido.cuerpo.pago, 'sena');
  assert.equal(pedido.cuerpo.costo, undefined);
  assert.equal(pedido.cuerpo.cobrado, undefined);
  assert.equal((await json(await llamar(store, '/api/cotizaciones/4644', { token: empleado }))).cuerpo.estado, 'convertida');

  const entregado = await json(await llamar(store, '/api/pedidos', {
    method: 'PUT', token: empleado, body: { ...pedido.cuerpo, estado: 'Entregado', pago: 'pendiente', abonado: 0 },
  }));
  assert.equal(entregado.cuerpo.estado, 'Entregado');
  assert.equal(entregado.cuerpo.pago, 'pagado');
  assert.equal(entregado.cuerpo.abonado, 23000);
  assert.equal(entregado.cuerpo.saldo, 0);
  assert.ok(entregado.cuerpo.fentregado);

  const vistaEmpleado = await json(await llamar(store, '/api/datos', { token: empleado }));
  assert.equal(vistaEmpleado.cuerpo.pedidos.length, 1);
  assert.equal(vistaEmpleado.cuerpo.pedidos[0].estado, 'Entregado');
  assert.equal(vistaEmpleado.cuerpo.pedidos[0].total, 23000);
  assert.equal(vistaEmpleado.cuerpo.pedidos[0].saldo, 0);
  assert.equal(vistaEmpleado.cuerpo.pedidos[0].pago, 'pagado');
  assert.equal(vistaEmpleado.cuerpo.gastos, undefined);
  assert.equal(vistaEmpleado.cuerpo.costos, undefined);
  const clavesEmpleado = new Set();
  JSON.stringify(vistaEmpleado.cuerpo, (clave, valor) => { if (clave) clavesEmpleado.add(clave); return valor; });
  for (const prohibida of ['costo', 'cobrado', 'costoEstimado', 'costos', 'gastos', 'ganancia', 'ganado']) {
    assert.equal(clavesEmpleado.has(prohibida), false, prohibida);
  }
  assert.equal((await json(await llamar(store, '/api/gastos', { method: 'POST', token: empleado, body: { concepto: 'Hilo', monto: 1000, tipo: 'materiales' } }))).status, 403);
  const retocado = await json(await llamar(store, '/api/pedidos', { method: 'PUT', token: empleado, body: { ...entregado.cuerpo, costo: 1, notas: 'cobro anotado' } }));
  assert.equal(retocado.status, 200);
  assert.equal(retocado.cuerpo.costo, undefined);
  assert.equal(retocado.cuerpo.notas, 'cobro anotado');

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
  const conCosto = await json(await llamar(store, '/api/pedidos', {
    method: 'PUT', token: dueno, body: { ...completo.cuerpo.pedidos[0], costo: 9000 },
  }));
  assert.equal(conCosto.cuerpo.costo, 9000);
  const oculto = await json(await llamar(store, '/api/datos', { token: empleado }));
  assert.equal(oculto.cuerpo.pedidos[0].costo, undefined);
  assert.equal((await json(await llamar(store, '/api/datos', { token: dueno }))).cuerpo.pedidos[0].costo, 9000);
  const otraVez = await json(await llamar(store, '/api/pedidos', {
    method: 'PUT', token: empleado, body: { ...oculto.cuerpo.pedidos[0], costo: 1, notas: 'sin costo' },
  }));
  assert.equal(otraVez.cuerpo.costo, undefined);
  assert.equal((await json(await llamar(store, '/api/datos', { token: dueno }))).cuerpo.pedidos[0].costo, 9000);
});

test('marketplace, contacto de cotización y subida sin duplicar', async () => {
  const store = createMemoryStore();
  const dueno = (await json(await llamar(store, '/api/sesion', { method: 'POST', body: { clave: 'cgc' } }))).cuerpo.token;
  const empleado = (await json(await llamar(store, '/api/sesion', { method: 'POST', body: { clave: 'zendo' } }))).cuerpo.token;
  const base = {
    cliente: 'Local', tel: '381', canal: 'Marketplace', est: '', pago: 'sena', sena: 2000, abonado: 2000, medioPago: 'transferencia',
    items: [{ prenda: 'Gorra', cant: 1, bs: [{ zona: 'Frente gorra', precio: 8000 }] }],
  };
  assert.equal((await json(await llamar(store, '/api/pedidos', { method: 'PUT', token: empleado, body: base }))).status, 400);
  const creado = await json(await llamar(store, '/api/pedidos', {
    method: 'PUT', token: empleado, body: { ...base, publicacion: 'Gorra bordada del catálogo', medioPagoFinal: 'efectivo', estado: 'Listo' },
  }));
  assert.equal(creado.status, 200);
  assert.equal(creado.cuerpo.publicacion, 'Gorra bordada del catálogo');
  assert.equal(creado.cuerpo.medioPago, 'transferencia');
  assert.equal(creado.cuerpo.saldo, 6000);
  assert.equal(creado.cuerpo.estado, 'Listo');

  const solicitud = crypto.randomUUID();
  const cot = await json(await llamar(store, '/api/cotizaciones', { method: 'POST', token: dueno, body: { ...cotizacion(solicitud), mail: 'ana@taller.com', whatsapp: '381400' } }));
  assert.equal(cot.cuerpo.mail, 'ana@taller.com');
  const convertida = await json(await llamar(store, '/api/pedidos', {
    method: 'PUT', token: dueno, body: { ...base, publicacion: 'Otra', cotizacion: cot.cuerpo.numero, cliente: 'María Pérez' },
  }));
  assert.equal(convertida.status, 200);
  const soloContacto = await json(await llamar(store, '/api/cotizaciones/' + cot.cuerpo.numero, {
    method: 'PATCH', token: empleado, body: { ...cotizacion(solicitud, 9999), mail: '', whatsapp: '381999', telefono: '3815550000' },
  }));
  assert.equal(soloContacto.status, 200);
  assert.equal(soloContacto.cuerpo.whatsapp, '381999');
  assert.equal(soloContacto.cuerpo.mail, '');
  assert.equal(soloContacto.cuerpo.estado, 'convertida');
  assert.equal(soloContacto.cuerpo.items[0].lineas[0].precio, 1500.5);

  const local = { ...creado.cuerpo, costo: 4000 };
  const primera = await json(await llamar(store, '/api/importar', { method: 'POST', token: dueno, body: { pedidos: [local] } }));
  assert.equal(primera.cuerpo.subidos, 0);
  assert.equal(primera.cuerpo.omitidos, 1);
  const choque = await json(await llamar(store, '/api/importar', {
    method: 'POST', token: dueno, body: { pedidos: [{ ...local, cliente: 'Otro cliente del navegador', tel: '382' }] },
  }));
  assert.equal(choque.cuerpo.subidos, 1);
  const todos = await json(await llamar(store, '/api/datos', { token: empleado }));
  assert.equal(todos.cuerpo.pedidos.filter(item => item.cliente === 'Otro cliente del navegador').length, 1);
  assert.equal(todos.cuerpo.pedidos.filter(item => item.cliente === 'Local').length, 1);
  assert.equal(todos.cuerpo.pedidos.some(item => item.costo != null), false);
});

test('una cotización ya vinculada no crea otro pedido ni deja uno vacío', async () => {
  const store = createMemoryStore();
  const dueno = (await json(await llamar(store, '/api/sesion', { method: 'POST', body: { clave: 'cgc' } }))).cuerpo.token;
  const solicitud = crypto.randomUUID();
  const cot = await json(await llamar(store, '/api/cotizaciones', { method: 'POST', token: dueno, body: cotizacion(solicitud) }));
  const cuerpo = {
    cliente: 'María Pérez', tel: '3815550000', canal: 'WhatsApp', cotizacion: cot.cuerpo.numero,
    items: [{ prenda: 'Remera', cant: 1, bs: [{ zona: 'Pecho izquierdo', precio: 2000, imgs: ['data:image/jpeg;base64,abc'] }] }],
    mockups: ['data:image/jpeg;base64,mock'],
  };
  const primero = await json(await llamar(store, '/api/pedidos', { method: 'PUT', token: dueno, body: cuerpo }));
  assert.equal(primero.status, 200);
  assert.equal(primero.cuerpo.items.length, 1);
  assert.equal(primero.cuerpo.mockups[0], 'data:image/jpeg;base64,mock');
  const repetido = await json(await llamar(store, '/api/pedidos', { method: 'PUT', token: dueno, body: { ...cuerpo, cliente: 'Otro' } }));
  assert.equal(repetido.status, 409);
  assert.match(repetido.cuerpo.error, /ya está vinculada al pedido N° 1330/);
  const lista = await json(await llamar(store, '/api/datos', { token: dueno }));
  assert.equal(lista.cuerpo.pedidos.length, 1);
  assert.equal(lista.cuerpo.pedidos[0].cliente, 'María Pérez');
  assert.equal(lista.cuerpo.pedidos[0].items.length, 1);
  assert.equal(lista.cuerpo.pedidos[0].imagenesCargadas, false);
  assert.equal(Object.prototype.hasOwnProperty.call(lista.cuerpo.pedidos[0], 'imagenesArchivadas'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(lista.cuerpo.pedidos[0], 'miniatura'), false);
  assert.deepEqual(lista.cuerpo.pedidos[0].mockups, []);
  assert.deepEqual(lista.cuerpo.pedidos[0].items[0].bs[0].imgs, []);
  assert.equal((await json(await llamar(store, '/api/cotizaciones/' + cot.cuerpo.numero, { token: dueno }))).cuerpo.estado, 'convertida');
  const detalle = await json(await llamar(store, '/api/pedidos/1330', { token: dueno }));
  assert.equal(detalle.status, 200);
  assert.equal(detalle.cuerpo.imagenesCargadas, true);
  assert.equal(detalle.cuerpo.items[0].bs[0].imgs[0], 'data:image/jpeg;base64,abc');
  const liviano = {
    ...detalle.cuerpo,
    imagenesCargadas: false,
    mockups: [],
    items: detalle.cuerpo.items.map(item => ({ ...item, bs: item.bs.map(bordado => ({ ...bordado, imgs: [] })) })),
    notas: 'solo el estado',
    estado: 'En taller',
  };
  const tocado = await json(await llamar(store, '/api/pedidos', { method: 'PUT', token: dueno, body: liviano }));
  assert.equal(tocado.status, 200);
  assert.equal(tocado.cuerpo.estado, 'En taller');
  assert.equal(tocado.cuerpo.notas, 'solo el estado');
  assert.equal(tocado.cuerpo.mockups[0], 'data:image/jpeg;base64,mock');
  assert.equal(tocado.cuerpo.items[0].bs[0].imgs[0], 'data:image/jpeg;base64,abc');
  const mismo = await json(await llamar(store, '/api/pedidos', {
    method: 'PUT', token: dueno, body: { ...detalle.cuerpo, imagenesCargadas: true, notas: 'con fotos' },
  }));
  assert.equal(mismo.status, 200);
  assert.equal(mismo.cuerpo.notas, 'con fotos');
  assert.equal(mismo.cuerpo.cotizacion, cot.cuerpo.numero);
});

test('un pedido existente se puede actualizar aunque falten prendas o bordados', async () => {
  const store = createMemoryStore();
  const dueno = (await json(await llamar(store, '/api/sesion', { method: 'POST', body: { clave: 'cgc' } }))).cuerpo.token;

  const sinPrendas = await json(await llamar(store, '/api/pedidos', {
    method: 'PUT', token: dueno, body: { cliente: 'Nuevo', items: [] },
  }));
  assert.equal(sinPrendas.status, 400);
  assert.match(sinPrendas.cuerpo.error, /al menos una prenda/);

  const creado = await json(await llamar(store, '/api/pedidos', {
    method: 'PUT', token: dueno, body: {
      cliente: 'Taller', tel: '381', canal: 'Presencial', matriz: 1000, sena: 2000, pago: 'sena', abonado: 2000,
      items: [{ prenda: 'Remera', cant: 2, bs: [{ zona: 'Pecho izquierdo', precio: 3000, imgs: ['data:image/jpeg;base64,foto'] }] }],
    },
  }));
  assert.equal(creado.status, 200);
  const totalOriginal = creado.cuerpo.total;

  const sinItems = await json(await llamar(store, '/api/pedidos', {
    method: 'PUT', token: dueno, body: { ...creado.cuerpo, items: [], estado: 'En taller', imagenesCargadas: false },
  }));
  assert.equal(sinItems.status, 200);
  assert.equal(sinItems.cuerpo.estado, 'En taller');
  assert.equal(sinItems.cuerpo.items.length, 1);
  assert.equal(sinItems.cuerpo.items[0].bs[0].precio, 3000);
  assert.equal(sinItems.cuerpo.total, totalOriginal);
  assert.equal((await store.obtenerPedido(creado.cuerpo.id)).items[0].bs[0].imgs[0], 'data:image/jpeg;base64,foto');

  const alias = await json(await llamar(store, '/api/pedidos', {
    method: 'PUT', token: dueno, body: {
      ...creado.cuerpo,
      items: undefined,
      prendas: [{ prenda: 'Remera', cantidad: 2, lineas: [{ ubicacion: 'Espalda', precio: 3000 }] }],
      estado: 'Listo',
      imagenesCargadas: true,
    },
  }));
  assert.equal(alias.status, 200);
  assert.equal(alias.cuerpo.estado, 'Listo');
  assert.equal(alias.cuerpo.items[0].cant, 2);
  assert.equal(alias.cuerpo.items[0].bs[0].zona, 'Espalda');

  const solicitud = crypto.randomUUID();
  const cot = await json(await llamar(store, '/api/cotizaciones', {
    method: 'POST', token: dueno, body: {
      ...cotizacion(solicitud),
      matriz: 2500,
      items: [{
        tipoServicio: 'propia', prenda: 'Chomba', cantidad: 1,
        lineas: [
          { ubicacion: 'Pecho izquierdo', tamano: 12, cantidad: 1, precio: 38000, descripcion: 'Pecho' },
          { ubicacion: 'Espalda', tamano: 24, cantidad: 1, precio: 14000, descripcion: 'Espalda' },
        ],
      }],
    },
  }));
  assert.equal(cot.status, 201);

  await store.guardarPedido({
    cliente: 'MIGUEL AVELLANEDA', tel: '3812011385', canal: 'Presencial', fecha: '2026-12-14',
    items: [], matriz: 2500, sena: 20000, abonado: 20000, pago: 'sena', estado: 'Pendiente',
    total: 40500, cotizacion: cot.cuerpo.numero, mockups: [], costo: 0, notas: '', puntadas: 0,
  });
  const historico = (await store.listar()).pedidos.find(pedido => pedido.cliente === 'MIGUEL AVELLANEDA');
  const lista = await json(await llamar(store, '/api/datos', { token: dueno }));
  const visto = lista.cuerpo.pedidos.find(pedido => pedido.id === historico.id);
  assert.equal(visto.items.length, 1);
  assert.equal(visto.items[0].prenda, 'Chomba');
  assert.equal(visto.items[0].bs.length, 2);
  assert.equal(visto.total, 40500);

  const marcado = await json(await llamar(store, '/api/pedidos', {
    method: 'PUT', token: dueno, body: { ...visto, estado: 'En taller', items: [], imagenesCargadas: false },
  }));
  assert.equal(marcado.status, 200);
  assert.equal(marcado.cuerpo.estado, 'En taller');
  assert.equal(marcado.cuerpo.items[0].prenda, 'Chomba');
  assert.equal(marcado.cuerpo.total, 40500);
  const persistido = await store.obtenerPedido(historico.id);
  assert.equal(persistido.items.length, 1);
  assert.equal(persistido.items[0].bs.length, 2);

  await store.guardarPedido({
    cliente: 'Sin bordado', tel: '382', canal: 'Presencial', fecha: '2026-12-14',
    items: [{ prenda: 'Gorra', cant: 1, bs: [] }], matriz: 0, sena: 18500, abonado: 18500,
    pago: 'sena', estado: 'Pendiente', total: 49000, mockups: [], costo: 0, notas: '', puntadas: 0,
  });
  const gorra = (await store.listar()).pedidos.find(pedido => pedido.cliente === 'Sin bordado');
  const lista2 = await json(await llamar(store, '/api/datos', { token: dueno }));
  const gorraVista = lista2.cuerpo.pedidos.find(pedido => pedido.id === gorra.id);
  assert.equal(gorraVista.items[0].bs.length, 1);
  assert.equal(gorraVista.items[0].bs[0].precio, 49000);
  const gorraPago = await json(await llamar(store, '/api/pedidos', {
    method: 'PUT', token: dueno, body: { ...gorraVista, pago: 'pagado', abonado: 49000, imagenesCargadas: false },
  }));
  assert.equal(gorraPago.status, 200);
  assert.equal(gorraPago.cuerpo.pago, 'pagado');
  assert.equal((await store.obtenerPedido(gorra.id)).items[0].bs.length, 1);
  assert.equal(gorraPago.cuerpo.total, 49000);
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
  const nueva = await readFile(new URL('../supabase/migrations/20261208220000_contacto_cobro_marketplace.sql', import.meta.url), 'utf8');
  assert.match(nueva, /add column if not exists whatsapp/i);
  assert.match(nueva, /add column if not exists mail/i);
  assert.match(nueva, /medio_pago_final/);
  assert.match(nueva, /publicacion_marketplace/);
  assert.doesNotMatch(nueva, /drop table|drop column|delete from/i);
  const publicados = await Promise.all(['index.html', 'app.js', 'cotizaciones.js', 'cgc-api.js'].map(archivo => readFile(new URL(`../${archivo}`, import.meta.url), 'utf8')));
  for (const fuente of publicados) assert.doesNotMatch(fuente, /zendo|sb_secret|service_role/i);
  const pagina = publicados[0] + '\n' + publicados[1];
  assert.doesNotMatch(pagina, /setInterval\(\(\)=>\{if\(document\.visibilityState==='visible'\)refrescarNube\(\)\},4000\)/);
  assert.match(pagina, /visibilitychange/);
  assert.doesNotMatch(publicados[0], /xlsx\.full\.min\.js/);
  assert.match(publicados[1], /asegurarPlanilla/);
  assert.match(pagina, /usarLista\('entregados',20\)/);
  assert.match(pagina, /imagenesCargadas:true/);
  assert.match(pagina, /Cargando datos/);
  assert.match(pagina, /Guardando/);
  assert.match(pagina, /recomprimirPedido/);
  assert.match(pagina, /generarMiniatura/);
  assert.match(pagina, /miniaturasEnCurso/);
  assert.match(pagina, /Ficha del cliente/);
  assert.match(pagina, /Recibo del negocio/);
  assert.doesNotMatch(pagina, /data-ft/);
  assert.doesNotMatch(pagina, /Ficha de taller/);
  assert.doesNotMatch(pagina, /ficha_taller/);
  const migracionMini = await readFile(new URL('../migrations/0002_miniatura_pedidos.sql', import.meta.url), 'utf8');
  assert.match(migracionMini, /ALTER TABLE pedidos ADD COLUMN miniatura TEXT/);
  assert.doesNotMatch(migracionMini, /drop table|drop column|delete from/i);
  assert.match(pagina, /subirLocales\(\)/);
  assert.match(pagina, /if\(subio\)aplicarDatos/);
  const d1 = await readFile(new URL('../functions/lib/store-d1.mjs', import.meta.url), 'utf8');
  assert.match(d1, /WHERE pedido_id/);
  assert.match(d1, /WHERE prenda_id/);
  assert.match(d1, /WHERE cotizacion_id/);
  assert.match(d1, /db\.batch/);
  const almacen = await readFile(new URL('../functions/lib/store-supabase.mjs', import.meta.url), 'utf8');
  assert.match(almacen, /selectPedido\(completo, false\)/);
  assert.match(almacen, /exigirCotizacionLibre/);
  assert.match(almacen, /conservarImagenes/);
  assert.match(almacen, /deshacerPedidoNuevo/);
});

async function crearD1Local() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(await readFile(new URL('../migrations/0001_schema_d1.sql', import.meta.url), 'utf8'));
  sqlite.exec(await readFile(new URL('../migrations/0002_miniatura_pedidos.sql', import.meta.url), 'utf8'));
  sqlite.exec("INSERT INTO secuencias (nombre, valor) VALUES ('pedido', 1329), ('cotizacion', 4643)");
  const consultas = [];
  function sentencia(sql, params = []) {
    const stmt = sqlite.prepare(sql);
    const bound = {
      bind(...nuevos) { return sentencia(sql, nuevos); },
      async all() {
        consultas.push({ sql, params });
        return { results: stmt.all(...params) };
      },
      async first() {
        consultas.push({ sql, params });
        return stmt.get(...params) ?? null;
      },
      async run() {
        consultas.push({ sql, params });
        stmt.run(...params);
        return { success: true };
      },
    };
    return bound;
  }
  const db = {
    consultas,
    sqlite,
    prepare(sql) { return sentencia(sql); },
    async batch(statements) {
      sqlite.exec('BEGIN');
      try {
        const resultados = [];
        for (const statement of statements) resultados.push(await statement.run());
        sqlite.exec('COMMIT');
        return resultados;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  };
  return { db, store: createD1Store(db) };
}

function pedidoBase(extra = {}) {
  return {
    cliente: 'Taller', tel: '381', canal: 'Presencial', fecha: '2026-12-14',
    items: [{ prenda: 'Remera', cant: 2, bs: [{ zona: 'Pecho izquierdo', precio: 3000, imgs: ['data:image/jpeg;base64,foto-uno'] }] }],
    matriz: 1000, sena: 2000, abonado: 2000, pago: 'sena', estado: 'Pendiente',
    total: 7000, mockups: ['data:image/jpeg;base64,mock-uno'], costo: 500, notas: '', puntadas: 0,
    imagenesCargadas: true,
    ...extra,
  };
}

test('D1 lee un pedido sin recorrer las fotos de los demás', async () => {
  const { db, store } = await crearD1Local();
  const primero = await store.guardarPedido(pedidoBase());
  const segundo = await store.guardarPedido(pedidoBase({
    cliente: 'Otro',
    items: [{ prenda: 'Gorra', cant: 1, bs: [{ zona: 'Frente gorra', precio: 4000, imgs: ['data:image/jpeg;base64,foto-dos'] }] }],
    mockups: ['data:image/jpeg;base64,mock-dos'],
    total: 4000,
  }));
  db.consultas.length = 0;
  const leido = await store.obtenerPedido(primero.id, true);
  assert.equal(leido.id, primero.id);
  assert.equal(leido.items[0].bs[0].imgs[0], 'data:image/jpeg;base64,foto-uno');
  assert.equal(leido.mockups[0], 'data:image/jpeg;base64,mock-uno');
  assert.equal(leido.total, 7000);
  const lecturas = db.consultas.filter(item => /^\s*SELECT/i.test(item.sql));
  assert.ok(lecturas.some(item => /FROM pedido_prendas WHERE pedido_id IN/i.test(item.sql)));
  assert.ok(lecturas.some(item => /FROM pedido_bordados WHERE prenda_id IN/i.test(item.sql)));
  assert.equal(lecturas.some(item => /FROM pedido_bordados\s*$/i.test(item.sql.trim())), false);
  assert.equal(lecturas.some(item => /FROM pedido_prendas\s*$/i.test(item.sql.trim())), false);
  const fotosAjenas = lecturas.filter(item => /imagenes/i.test(item.sql) && /FROM pedido_bordados/i.test(item.sql));
  assert.ok(fotosAjenas.length >= 1);
  const otro = await store.obtenerPedido(segundo.id, true);
  assert.equal(otro.items[0].bs[0].imgs[0], 'data:image/jpeg;base64,foto-dos');

  const cotizacion = await store.crearCotizacion({
    solicitud: crypto.randomUUID(), fecha: '2026-12-14', cliente: 'Taller', telefono: '381',
    datos: '', whatsapp: '', mail: '', costoEstimado: null, matriz: 0, total: 1500,
    items: [{ tipoServicio: 'tercero', prenda: 'Remera', cantidad: 1, color: '', talle: '', observaciones: '', seguro: 0, lineas: [{ ubicacion: 'Pecho', tamano: 8, cantidad: 1, precio: 1500, incluyePrenda: false, descripcion: '' }] }],
  });
  db.consultas.length = 0;
  const leida = await store.obtenerCotizacion(cotizacion.numero);
  assert.equal(leida.items[0].lineas[0].precio, 1500);
  const lecturasCot = db.consultas.filter(item => /^\s*SELECT/i.test(item.sql));
  assert.ok(lecturasCot.some(item => /FROM cotizacion_prendas WHERE cotizacion_id IN/i.test(item.sql)));
  assert.ok(lecturasCot.some(item => /FROM cotizacion_lineas WHERE prenda_id IN/i.test(item.sql)));
});

test('D1 guarda prendas y bordados sin perder fotos ni totales', async () => {
  const { db, store } = await crearD1Local();
  const creado = await store.guardarPedido(pedidoBase());
  assert.equal(creado.total, 7000);
  assert.equal(creado.items[0].bs[0].imgs[0], 'data:image/jpeg;base64,foto-uno');

  const liviano = await store.guardarPedido({
    ...creado,
    estado: 'En taller',
    imagenesCargadas: false,
    mockups: [],
    items: creado.items.map(item => ({ ...item, bs: item.bs.map(bordado => ({ ...bordado, imgs: [] })) })),
  });
  assert.equal(liviano.estado, 'En taller');
  assert.equal(liviano.total, 7000);
  const persistido = await store.obtenerPedido(creado.id, true);
  assert.equal(persistido.items[0].bs[0].imgs[0], 'data:image/jpeg;base64,foto-uno');
  assert.equal(persistido.mockups[0], 'data:image/jpeg;base64,mock-uno');
  assert.equal(persistido.total, 7000);

  const actualizado = await store.guardarPedido({
    ...persistido,
    notas: 'con fotos nuevas',
    imagenesCargadas: true,
    items: [{ prenda: 'Remera', cant: 2, bs: [{ zona: 'Espalda', precio: 3000, imgs: ['data:image/jpeg;base64,foto-tres'] }] }],
  });
  assert.equal(actualizado.notas, 'con fotos nuevas');
  assert.equal(actualizado.total, 7000);
  assert.equal(actualizado.items[0].bs[0].zona, 'Espalda');
  assert.equal(actualizado.items[0].bs[0].imgs[0], 'data:image/jpeg;base64,foto-tres');

  const batchOriginal = db.batch.bind(db);
  db.batch = async () => { throw new Error('D1_ERROR: Network connection lost.'); };
  await assert.rejects(
    () => store.guardarPedido({
      ...actualizado,
      imagenesCargadas: true,
      items: [{ prenda: 'Chomba', cant: 1, bs: [{ zona: 'Pecho centro', precio: 3000, imgs: ['data:image/jpeg;base64,no'] }] }],
    }),
    /No se pudo guardar las prendas y bordados/,
  );
  db.batch = batchOriginal;
  const intacto = await store.obtenerPedido(creado.id, true);
  assert.equal(intacto.items[0].prenda, 'Remera');
  assert.equal(intacto.items[0].bs[0].imgs[0], 'data:image/jpeg;base64,foto-tres');
  assert.equal(intacto.total, 7000);

  let fallos = 1;
  db.batch = async statements => {
    if (fallos > 0) {
      fallos -= 1;
      throw new Error('D1_ERROR: Network connection lost.');
    }
    return batchOriginal(statements);
  };
  const reintentado = await store.guardarPedido({
    ...intacto,
    imagenesCargadas: true,
    notas: 'reintento',
  });
  assert.equal(reintentado.notas, 'reintento');
  assert.equal(reintentado.items[0].bs[0].imgs[0], 'data:image/jpeg;base64,foto-tres');
  assert.equal(reintentado.total, 7000);
});

test('store-memory puede leer un pedido sin devolver fotos', async () => {
  const store = createMemoryStore();
  const creado = await store.guardarPedido(pedidoBase());
  const liviano = await store.obtenerPedido(creado.id, false);
  assert.equal(liviano.imagenesCargadas, false);
  assert.deepEqual(liviano.mockups, []);
  assert.deepEqual(liviano.items[0].bs[0].imgs, []);
  assert.equal(liviano.total, creado.total);
  const completo = await store.obtenerPedido(creado.id, true);
  assert.equal(completo.items[0].bs[0].imgs[0], 'data:image/jpeg;base64,foto-uno');
});

test('PUT de un pedido existente no pide las fotos si no hacen falta', async () => {
  const store = createMemoryStore();
  const lecturas = [];
  const original = store.obtenerPedido.bind(store);
  store.obtenerPedido = async (numero, conImagenes = true) => {
    lecturas.push({ numero, conImagenes });
    return original(numero, conImagenes);
  };
  const dueno = (await json(await llamar(store, '/api/sesion', { method: 'POST', body: { clave: 'cgc' } }))).cuerpo.token;
  const empleado = (await json(await llamar(store, '/api/sesion', { method: 'POST', body: { clave: 'zendo' } }))).cuerpo.token;
  const creado = await json(await llamar(store, '/api/pedidos', { method: 'PUT', token: dueno, body: pedidoBase() }));
  lecturas.length = 0;
  const tocado = await json(await llamar(store, '/api/pedidos', {
    method: 'PUT', token: empleado, body: {
      ...creado.cuerpo,
      imagenesCargadas: false,
      mockups: [],
      items: creado.cuerpo.items.map(item => ({ ...item, bs: item.bs.map(bordado => ({ ...bordado, imgs: [] })) })),
      estado: 'En taller',
    },
  }));
  assert.equal(tocado.status, 200);
  assert.equal(tocado.cuerpo.estado, 'En taller');
  assert.ok(lecturas.length >= 1);
  assert.equal(lecturas.every(item => item.conImagenes === false), true);
  assert.equal((await store.obtenerPedido(creado.cuerpo.id, true)).items[0].bs[0].imgs[0], 'data:image/jpeg;base64,foto-uno');
});

const MINI_JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/2wBDARESEhgVGC8aT8LBkj0zNT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09P/wAARCAABAAEDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0Z3V5eof/2Q==';

test('las miniaturas se piden aparte, el listado no las trae y el vendedor no ve costos', async () => {
  const store = createMemoryStore();
  const dueno = (await json(await llamar(store, '/api/sesion', { method: 'POST', body: { clave: 'cgc' } }))).cuerpo.token;
  const empleado = (await json(await llamar(store, '/api/sesion', { method: 'POST', body: { clave: 'zendo' } }))).cuerpo.token;
  assert.equal((await json(await llamar(store, '/api/pedidos/miniaturas?en_curso=1'))).status, 401);

  const enCurso = await json(await llamar(store, '/api/pedidos', {
    method: 'PUT', token: dueno, body: pedidoBase({ miniatura: MINI_JPEG, entrega: '2026-12-20' }),
  }));
  assert.equal(enCurso.status, 200);
  const entregado = await json(await llamar(store, '/api/pedidos', {
    method: 'PUT', token: dueno, body: pedidoBase({
      cliente: 'Ya entregado', estado: 'Entregado', pago: 'pagado', abonado: 7000, miniatura: MINI_JPEG,
    }),
  }));
  assert.equal(entregado.status, 200);

  const listaDueno = await json(await llamar(store, '/api/datos', { token: dueno }));
  const listaEmpleado = await json(await llamar(store, '/api/datos', { token: empleado }));
  assert.equal(listaDueno.cuerpo.pedidos.every(pedido => !Object.prototype.hasOwnProperty.call(pedido, 'miniatura')), true);
  assert.equal(listaEmpleado.cuerpo.pedidos.every(pedido => !Object.prototype.hasOwnProperty.call(pedido, 'miniatura')), true);
  assert.equal(listaEmpleado.cuerpo.pedidos.some(pedido => pedido.costo != null), false);
  assert.equal(listaDueno.cuerpo.pedidos.find(pedido => pedido.id === enCurso.cuerpo.id).costo, 500);

  const miniaturasDueno = await json(await llamar(store, '/api/pedidos/miniaturas?en_curso=1', { token: dueno }));
  const miniaturasEmpleado = await json(await llamar(store, '/api/pedidos/miniaturas?en_curso=1', { token: empleado }));
  assert.equal(miniaturasDueno.status, 200);
  assert.equal(miniaturasEmpleado.status, 200);
  assert.deepEqual(miniaturasDueno.cuerpo.miniaturas.map(fila => fila.id), [enCurso.cuerpo.id]);
  assert.equal(miniaturasDueno.cuerpo.miniaturas[0].miniatura, MINI_JPEG);
  assert.deepEqual(Object.keys(miniaturasEmpleado.cuerpo.miniaturas[0]).sort(), ['id', 'miniatura']);
  assert.equal(miniaturasEmpleado.cuerpo.miniaturas.some(fila => fila.id === entregado.cuerpo.id), false);

  const liviano = await json(await llamar(store, '/api/pedidos', {
    method: 'PUT', token: empleado, body: {
      ...enCurso.cuerpo,
      imagenesCargadas: false,
      mockups: [],
      items: enCurso.cuerpo.items.map(item => ({ ...item, bs: item.bs.map(bordado => ({ ...bordado, imgs: [] })) })),
      estado: 'En taller',
    },
  }));
  assert.equal(liviano.status, 200);
  assert.equal((await store.obtenerPedido(enCurso.cuerpo.id, true)).miniatura, MINI_JPEG);
  assert.equal((await store.obtenerPedido(enCurso.cuerpo.id, true)).items[0].bs[0].imgs[0], 'data:image/jpeg;base64,foto-uno');

  const otra = MINI_JPEG.replace('/9j/', '/9j/');
  const guardada = await json(await llamar(store, `/api/pedidos/${enCurso.cuerpo.id}/miniatura`, {
    method: 'PUT', token: empleado, body: { miniatura: otra },
  }));
  assert.equal(guardada.status, 200);
  assert.equal(guardada.cuerpo.miniatura, otra);
  const persistido = await store.obtenerPedido(enCurso.cuerpo.id, true);
  assert.equal(persistido.miniatura, otra);
  assert.equal(persistido.items[0].bs[0].imgs[0], 'data:image/jpeg;base64,foto-uno');
  assert.equal(persistido.mockups[0], 'data:image/jpeg;base64,mock-uno');
  assert.equal(persistido.notas, '');
});

test('D1 guarda y lee miniaturas sin meterlas en el listado', async () => {
  const { db, store } = await crearD1Local();
  const creado = await store.guardarPedido(pedidoBase({ miniatura: MINI_JPEG }));
  assert.equal(creado.miniatura, MINI_JPEG);
  const lista = await store.listar();
  assert.equal(Object.prototype.hasOwnProperty.call(lista.pedidos[0], 'miniatura'), false);
  const miniaturas = await store.listarMiniaturas({ enCurso: true });
  assert.equal(miniaturas.length, 1);
  assert.equal(miniaturas[0].id, creado.id);
  assert.equal(miniaturas[0].miniatura, MINI_JPEG);

  await store.guardarPedido({
    ...creado,
    estado: 'En taller',
    imagenesCargadas: false,
    mockups: [],
    items: creado.items.map(item => ({ ...item, bs: item.bs.map(bordado => ({ ...bordado, imgs: [] })) })),
  });
  const persistido = await store.obtenerPedido(creado.id, true);
  assert.equal(persistido.miniatura, MINI_JPEG);
  assert.equal(persistido.items[0].bs[0].imgs[0], 'data:image/jpeg;base64,foto-uno');

  await store.guardarMiniatura(creado.id, '');
  assert.equal((await store.listarMiniaturas({ enCurso: true }))[0].miniatura, '');
  const lecturas = db.consultas.filter(item => /FROM pedidos/i.test(item.sql) && /miniatura/i.test(item.sql));
  assert.ok(lecturas.some(item => /SELECT p\.numero AS id, p\.miniatura FROM pedidos/i.test(item.sql)));
  const listado = db.consultas.filter(item => /FROM pedidos p/i.test(item.sql) && /ORDER BY p\.numero DESC/i.test(item.sql));
  assert.equal(listado.some(item => /miniatura/i.test(item.sql)), false);
});

