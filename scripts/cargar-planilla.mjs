// Carga las planillas del taller en Supabase. Solo inserta.
// Si el pedido ya está (mismo cliente, fecha, producto y total), lo saltea.
import { entornoEfectivo } from '../functions/lib/auth.mjs';
import { handle } from '../functions/lib/handler.mjs';
import { hojasDesdeArchivo } from '../functions/lib/leer-xlsx.js';
import { gastoParaApi, interpretarArchivos, pedidoParaApi } from '../functions/lib/planilla.js';
import { createSupabaseStore } from '../functions/lib/store-supabase.mjs';

const HOY = '2026-12-09';
const archivos = process.argv.slice(2);
if (!archivos.length) {
  console.error('Uso: node scripts/cargar-planilla.mjs archivo1.xlsx archivo2.xlsx');
  process.exit(1);
}

const env = entornoEfectivo(process.env);
const store = createSupabaseStore({ url: env.SUPABASE_URL, serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY });

async function llamar(ruta, { method = 'GET', token, body } = {}) {
  const respuesta = await handle(new Request(`http://local${ruta}`, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  }), { store, env });
  const cuerpo = await respuesta.json();
  if (!respuesta.ok) throw new Error(cuerpo.error || `Error ${respuesta.status}`);
  return cuerpo;
}

const antes = await store.listar();
console.log(`Antes: ${antes.pedidos.length} pedidos, ${antes.gastos.length} gastos.`);

const carga = interpretarArchivos(await Promise.all(archivos.map(async ruta => ({
  nombre: ruta.split('/').pop(),
  hojas: await hojasDesdeArchivo(ruta),
}))), { hoy: HOY });

for (const informe of carga.archivos) {
  console.log(`\n${informe.archivo}: ${informe.pedidos} pedidos, ${informe.gastos} gastos, ${informe.omitidos} filas repetidas dentro del archivo.`);
  for (const mes of informe.porMes) console.log(`  ${mes.mes}: ${mes.pedidos} (${mes.entregados} entregados, ${mes.enCurso} en curso)`);
}
console.log(`\nEntre archivos se pisaron ${carga.omitidosEntreArchivos} pedidos. Quedan ${carga.pedidos.length} pedidos y ${carga.gastos.length} gastos para revisar contra la base.`);
for (const mes of carga.porMes) console.log(`  ${mes.mes}: ${mes.pedidos} (${mes.entregados} entregados, ${mes.enCurso} en curso)`);

const dueno = (await llamar('/api/sesion', { method: 'POST', body: { clave: env.CGC_CLAVE_DUENO } })).token;
const pedidos = carga.pedidos.map(pedidoParaApi);
const gastos = carga.gastos.map(gastoParaApi);
let subidos = 0;
let omitidos = 0;
let rechazados = 0;
let gastosSubidos = 0;
let gastosOmitidos = 0;
let gastosRechazados = 0;
const paso = 20;
for (let i = 0; i < pedidos.length; i += paso) {
  const res = await llamar('/api/importar', {
    method: 'POST', token: dueno, body: { planilla: true, pedidos: pedidos.slice(i, i + paso) },
  });
  subidos += res.subidos || 0;
  omitidos += res.omitidos || 0;
  rechazados += res.rechazados || 0;
  console.log(`Pedidos ${Math.min(i + paso, pedidos.length)}/${pedidos.length}: +${res.subidos} nuevos, ${res.omitidos} ya estaban${res.rechazados ? `, ${res.rechazados} con error` : ''}`);
  if (res.errores?.length) console.log(res.errores.join('\n'));
}
for (let i = 0; i < gastos.length; i += paso) {
  const res = await llamar('/api/importar', {
    method: 'POST', token: dueno, body: { planilla: true, pedidos: [], gastos: gastos.slice(i, i + paso) },
  });
  gastosSubidos += res.gastosSubidos || 0;
  gastosOmitidos += res.gastosOmitidos || 0;
  gastosRechazados += res.gastosRechazados || 0;
  if ((i / paso) % 5 === 0 || i + paso >= gastos.length) {
    console.log(`Gastos ${Math.min(i + paso, gastos.length)}/${gastos.length}: +${gastosSubidos} nuevos, ${gastosOmitidos} ya estaban`);
  }
  if (res.errores?.length) console.log(res.errores.join('\n'));
}

const despues = await store.listar();
console.log(JSON.stringify({
  subidos, omitidos, rechazados, gastosSubidos, gastosOmitidos, gastosRechazados,
  pedidosAntes: antes.pedidos.length,
  pedidosDespues: despues.pedidos.length,
  gastosAntes: antes.gastos.length,
  gastosDespues: despues.gastos.length,
}, null, 2));
