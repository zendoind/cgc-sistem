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
  const publicados = await Promise.all(['index.html', 'cotizaciones.js', 'cgc-api.js'].map(archivo => readFile(new URL(`../${archivo}`, import.meta.url), 'utf8')));
  for (const fuente of publicados) assert.doesNotMatch(fuente, /zendo|sb_secret|service_role/i);
  const pagina = publicados[0];
  assert.doesNotMatch(pagina, /setInterval\(\(\)=>\{if\(document\.visibilityState==='visible'\)refrescarNube\(\)\},4000\)/);
  assert.match(pagina, /visibilitychange/);
  assert.match(pagina, /usarLista\('entregados',20\)/);
  assert.match(pagina, /imagenesCargadas:true/);
  const almacen = await readFile(new URL('../functions/lib/store-supabase.mjs', import.meta.url), 'utf8');
  assert.match(almacen, /selectPedido\(completo, false\)/);
  assert.match(almacen, /exigirCotizacionLibre/);
  assert.match(almacen, /conservarImagenes/);
  assert.match(almacen, /deshacerPedidoNuevo/);
});
