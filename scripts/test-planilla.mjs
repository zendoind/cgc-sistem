import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import test from 'node:test';
import XLSX from 'xlsx';
import { handle } from '../functions/lib/handler.mjs';
import { hojasDesdeBuffer, hojasDesdeArchivo } from '../functions/lib/leer-xlsx.js';
import { createMemoryStore } from '../functions/lib/store-memory.mjs';
import { clavePedido, interpretarArchivos, interpretarHojas } from '../functions/lib/planilla.js';

const HOY = '2026-12-09';
const ORIGINAL = '/home/ubuntu/.cursor/projects/agent-repos-cgc-sistem/uploads/original_8311.xlsx';
const NUEVO = '/home/ubuntu/.cursor/projects/agent-repos-cgc-sistem/uploads/nuevo_a641.xlsx';

async function existe(ruta) {
  try { await access(ruta); return true; } catch { return false; }
}

async function llamar(store, ruta, { method = 'GET', token, body } = {}) {
  return handle(new Request(`http://local${ruta}`, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  }), { store, env: {} });
}

async function json(respuesta) {
  return { status: respuesta.status, cuerpo: await respuesta.json() };
}

function libro(hojas) {
  const wb = XLSX.utils.book_new();
  for (const hoja of hojas) {
    const ws = XLSX.utils.aoa_to_sheet(hoja.filas);
    XLSX.utils.book_append_sheet(wb, ws, hoja.nombre);
  }
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

test('la planilla con encabezados en la fila 2 y celdas vacías no se duplica', async () => {
  const buffer = libro([
    {
      nombre: 'MAESTRO DE OP',
      filas: [
        ['N°'],
        ['PRODUCTO', 'MES', 'CLIENTE', 'DISEÑO', 'CATEGORIA', 'UNIDADES', 'COMPLEJIDAD', 'TOTAL PUNTADAS X PEDIDO', 'TICKET', 'COSTO', 'ESTACIONALIDAD', 'CANAL DE VENTA', 'FECHA DE PRIMER CONTACTO', 'FECHA DE PAGO', 'FECHA DE ENTREGA'],
        ['Gorra', 'AGOSTO', 'Ana', 'Logo', 'Relleno', 2, 1000, null, 30000, 8000, 'CICLO LABORAL', 'WhatsApp', new Date(Date.UTC(2026, 7, 1)), new Date(Date.UTC(2026, 7, 1)), new Date(Date.UTC(2026, 7, 5))],
        ['Gorra', 'AGOSTO', '', '', '', null, null, null, null, null, '', '', null, null, null],
      ],
    },
    {
      nombre: 'Pedidos',
      filas: [
        ['PRODUCTO', 'MES', 'CLIENTE', 'CATEGORÍA', 'UNIDADES', 'COMPLEJIDAD (puntadas/u.)', 'TOTAL PUNTADAS', 'PRECIO DE MATRIZ', 'TICKET', 'COSTO', 'MARGEN FINAL', 'ESTACIONALIDAD', 'RUBRO', 'CANAL DE VENTA', 'PRIMER CONTACTO', 'FECHA DE SEÑA', 'FECHA DE ENTREGA', 'LEAD TIME (días)', 'PAGO', 'ABONADO', 'SALDO'],
        ['Gorra', 'Agosto', 'Ana', '', 2, 1000, 2000, null, 30000, 8000, 22000, 'Ciclo laboral', 'Fútbol', 'WhatsApp', new Date(Date.UTC(2026, 7, 1)), new Date(Date.UTC(2026, 7, 1)), new Date(Date.UTC(2026, 7, 5)), 4, 'total', 30000, 0],
        ['Remera', 'Noviembre', 'Beto', '', 1, 500, 500, '', 15000, 4000, '', '', '', 'facebook marketplace', null, new Date(Date.UTC(2026, 10, 2)), new Date(Date.UTC(2026, 10, 4)), 2, 'sena', 5000, 10000],
      ],
    },
    {
      nombre: 'GASTOS',
      filas: [
        ['FECHA', 'CONCEPTO', 'CONTRAPARTE', 'MONTO', 'CATEGORÍA', 'FUENTE', '¿Del negocio?', 'NOTAS'],
        [new Date(Date.UTC(2026, 7, 8)), 'Pago con QR Andreani', 'Andreani', 11042.5, 'Insumos / envíos (posible negocio)', 'MP', 'A confirmar', ''],
        [new Date(Date.UTC(2026, 7, 8)), 'Pago con QR Andreani', 'Andreani', 11042.5, 'Insumos / envíos (posible negocio)', 'MP', 'A confirmar', ''],
      ],
    },
  ]);
  const hojas = hojasDesdeBuffer(buffer);
  const carga = interpretarArchivos([{ nombre: 'prueba.xlsx', hojas }], { hoy: HOY });
  assert.equal(carga.pedidos.length, 2);
  const ana = carga.pedidos.find(pedido => pedido.cliente === 'Ana');
  assert.equal(ana.estado, 'Entregado');
  assert.equal(ana.pago, 'pagado');
  assert.equal(ana.total, 30000);
  assert.equal(ana.fecha, '2026-08-01');
  assert.equal(ana.canal, 'WhatsApp');
  const beto = carga.pedidos.find(pedido => pedido.cliente === 'Beto');
  assert.equal(beto.estado, 'Pendiente');
  assert.equal(beto.pago, 'sena');
  assert.equal(beto.abonado, 5000);
  assert.equal(beto.canal, 'Facebook Marketplace');
  assert.equal(carga.gastos.length, 1);
  assert.equal(carga.gastos[0].tipo, 'envio');
  assert.equal(carga.gastos[0].monto, 11042.5);

  const store = createMemoryStore();
  const dueno = (await json(await llamar(store, '/api/sesion', { method: 'POST', body: { clave: 'cgc' } }))).cuerpo.token;
  const primera = await json(await llamar(store, '/api/importar', {
    method: 'POST', token: dueno, body: { planilla: true, pedidos: carga.pedidos.map(({ _prioridad, _mes, _archivo, _hoja, ...pedido }) => pedido), gastos: carga.gastos },
  }));
  assert.equal(primera.cuerpo.subidos, 2);
  assert.equal(primera.cuerpo.omitidos, 0);
  assert.equal(primera.cuerpo.gastosSubidos, 1);
  const segunda = await json(await llamar(store, '/api/importar', {
    method: 'POST', token: dueno, body: { planilla: true, pedidos: carga.pedidos, gastos: carga.gastos },
  }));
  assert.equal(segunda.cuerpo.subidos, 0);
  assert.equal(segunda.cuerpo.omitidos, 2);
  assert.equal(segunda.cuerpo.gastosOmitidos, 1);
  const datos = await json(await llamar(store, '/api/datos', { token: dueno }));
  assert.equal(datos.cuerpo.pedidos.length, 2);
  assert.equal(datos.cuerpo.gastos.length, 1);
  assert.equal(new Set(datos.cuerpo.pedidos.map(clavePedido)).size, 2);
});

test('encabezado en la fila 1, fecha de Excel y celda vacía', () => {
  const filas = [
    ['PRODUCTO', 'CLIENTE', 'UNIDADES', 'TICKET', 'FECHA DE SEÑA', 'FECHA DE ENTREGA', 'PAGO', 'ABONADO'],
    ['Gorra', 'Luz', '', 10000, 46000, null, '', null],
  ];
  // 46000 no es una fecha de 2025; el serial de 2026-08-01 es 46235. Probamos el serial real.
  filas[1][4] = 46235;
  const resultado = interpretarHojas([{ nombre: 'Pedidos', filas }], { hoy: HOY, archivo: 'mini.xlsx' });
  assert.equal(resultado.pedidos.length, 1);
  assert.equal(resultado.pedidos[0].cliente, 'Luz');
  assert.equal(resultado.pedidos[0].fecha, '2026-08-01');
  assert.equal(resultado.pedidos[0].items[0].cant, 1);
  assert.equal(resultado.pedidos[0].total, 10000);
  assert.equal(resultado.pedidos[0].estado, 'Pendiente');
});

test('las dos planillas reales se deduplican entre sí', async () => {
  if (!await existe(ORIGINAL) || !await existe(NUEVO)) return;
  const nuevo = interpretarHojas(await hojasDesdeArchivo(NUEVO), { hoy: HOY, archivo: 'nuevo.xlsx' });
  const original = interpretarHojas(await hojasDesdeArchivo(ORIGINAL), { hoy: HOY, archivo: 'original.xlsx' });
  const junto = interpretarArchivos([
    { nombre: 'nuevo.xlsx', hojas: await hojasDesdeArchivo(NUEVO) },
    { nombre: 'original.xlsx', hojas: await hojasDesdeArchivo(ORIGINAL) },
  ], { hoy: HOY });
  const claves = junto.pedidos.map(clavePedido);
  assert.equal(new Set(claves).size, claves.length);
  assert.ok(junto.omitidosEntreArchivos > 0);
  assert.ok(nuevo.pedidos.length >= 200 && nuevo.pedidos.length <= 260);
  const nicolas = junto.pedidos.filter(pedido => clavePedido(pedido).includes('nicolas fernandez') && pedido.total === 30000);
  assert.equal(nicolas.length, 1);
  assert.equal(nicolas[0].estado, 'Entregado');
  assert.equal(nicolas[0].pago, 'pagado');
  const pro = junto.pedidos.filter(pedido => pedido.cliente.toLowerCase() === 'pro' && pedido.total === 12000);
  assert.equal(pro.length, 2);
  const solves = junto.pedidos.filter(pedido => pedido.total === 428000);
  assert.equal(solves.length, 1);
  assert.equal(solves[0].cliente.toLowerCase(), 'solves group');
  assert.equal(junto.gastos.length, 648);
  const mesesNuevo = new Set(nuevo.informe.porMes.map(fila => fila.mes));
  const mesesOriginal = new Set(original.informe.porMes.map(fila => fila.mes));
  assert.ok(mesesNuevo.has('2026-08'));
  assert.ok(mesesOriginal.has('2026-08'));
  assert.ok(mesesOriginal.has('2026-11'));
  assert.equal(junto.pedidos.length, 382);
  assert.equal(junto.omitidosEntreArchivos, 224);
  assert.equal(junto.pedidos.filter(pedido => pedido.estado === 'Entregado').length, 154);
  assert.equal(junto.porMes.find(fila => fila.mes === '2026-08').pedidos, 28);
});
