import { compararSecreto, firmarSesion, leerSesion } from './auth.mjs';
import { fechaONull, hoyTucuman } from './dinero.mjs';

const ESTADOS = new Set(['Pendiente', 'En taller', 'Listo', 'Entregado', 'Cancelado']);
const PAGOS = new Set(['pagado', 'parcial', 'pendiente', 'sena']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function json(cuerpo, status = 200) {
  return new Response(JSON.stringify(cuerpo), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function fallar(mensaje, status = 400) {
  const error = new Error(mensaje);
  error.status = status;
  throw error;
}

function texto(valor, maximo) {
  return String(valor ?? '').slice(0, maximo);
}

function dinero(valor) {
  return Math.max(0, Math.round((Number(valor) || 0) * 100) / 100);
}

function entero(valor, minimo = 0) {
  return Math.max(minimo, Math.trunc(Number(valor) || 0));
}

function pesosEnteros(valor) {
  return Math.max(0, Math.round(Number(valor) || 0));
}

async function leerCuerpo(request) {
  const crudo = await request.text();
  if (crudo.length > 4_500_000) fallar('El archivo es demasiado grande para subirlo. Sacá alguna imagen e intentá de nuevo.', 413);
  if (!crudo) return {};
  try {
    return JSON.parse(crudo);
  } catch {
    fallar('Los datos enviados no se pudieron leer.');
  }
}

function validarCotizacion(cuerpo) {
  if (!UUID.test(String(cuerpo?.solicitud || ''))) fallar('Falta el identificador de la cotización.');
  const items = Array.isArray(cuerpo.items) ? cuerpo.items : [];
  if (!items.length || items.length > 20) fallar('La cotización necesita entre 1 y 20 prendas.');
  const limpios = items.map((item, indice) => {
    const prenda = texto(item?.prenda, 80).trim();
    if (!prenda) fallar(`Falta el tipo de prenda en el ítem ${indice + 1}.`);
    const lineas = (Array.isArray(item.lineas) ? item.lineas : []).slice(0, 20).map(linea => ({
      ubicacion: texto(linea?.ubicacion, 80).trim(),
      tamano: linea?.tamano == null || linea.tamano === '' ? null : Number(linea.tamano),
      cantidad: Math.max(1, entero(linea?.cantidad, 1)),
      precio: dinero(linea?.precio),
      incluyePrenda: Boolean(linea?.incluyePrenda),
      descripcion: texto(linea?.descripcion, 240),
    }));
    return {
      tipoServicio: item?.tipoServicio === 'propia' ? 'propia' : 'tercero',
      prenda,
      cantidad: Math.max(1, entero(item?.cantidad, 1)),
      color: texto(item?.color, 60).trim(),
      talle: texto(item?.talle, 40).trim(),
      observaciones: texto(item?.observaciones, 200).trim(),
      seguro: dinero(item?.seguro),
      lineas,
    };
  });
  const matriz = dinero(cuerpo.matriz);
  const total = dinero(matriz + limpios.reduce((suma, item) => suma + item.lineas.reduce((parcial, linea) => parcial + linea.cantidad * linea.precio, 0), 0));
  return {
    solicitud: String(cuerpo.solicitud),
    fecha: fechaONull(cuerpo.fecha) || hoyTucuman(),
    cliente: texto(cuerpo.cliente, 100).trim(),
    telefono: texto(cuerpo.telefono, 35).trim(),
    datos: texto(cuerpo.datos, 240).trim(),
    costoEstimado: cuerpo.costoEstimado == null || cuerpo.costoEstimado === '' ? null : dinero(cuerpo.costoEstimado),
    matriz,
    total,
    items: limpios,
  };
}

function validarPedido(cuerpo) {
  const cliente = texto(cuerpo?.cliente, 120).trim();
  if (!cliente) fallar('Falta el nombre del cliente.');
  const items = Array.isArray(cuerpo?.items) ? cuerpo.items : [];
  if (!items.length || items.length > 30) fallar('El pedido necesita al menos una prenda.');
  const limpios = items.map(item => ({
    prenda: texto(item?.prenda, 80).trim() || 'Remera',
    prendaOtra: texto(item?.prendaOtra, 100).trim(),
    marca: texto(item?.marca, 80).trim(),
    color: texto(item?.color, 60).trim(),
    colorModo: item?.colorModo === 'Por grilla' ? 'Por grilla' : 'A elección',
    tipoServicio: item?.tipoServicio === 'propia' ? 'propia' : 'tercero',
    cant: Math.max(1, entero(item?.cant, 1)),
    nota: texto(item?.nota, 400),
    grilla: (Array.isArray(item?.grilla) ? item.grilla : []).slice(0, 40).map(fila => ({
      color: texto(fila?.color, 40),
      cant: texto(fila?.cant, 8),
    })),
    bs: (Array.isArray(item?.bs) ? item.bs : []).slice(0, 20).map(bordado => ({
      zona: texto(bordado?.zona, 80).trim() || 'Otra',
      zonaOtra: texto(bordado?.zonaOtra, 100).trim(),
      cat: ['Catálogo', 'Aplique', 'Diseño nuevo'].includes(bordado?.cat) ? bordado.cat : 'Catálogo',
      ancho: bordado?.ancho === '' || bordado?.ancho == null ? '' : Number(bordado.ancho),
      alto: bordado?.alto === '' || bordado?.alto == null ? '' : Number(bordado.alto),
      hilos: texto(bordado?.hilos, 120),
      precio: pesosEnteros(bordado?.precio),
      nota: texto(bordado?.nota, 400),
      imgs: (Array.isArray(bordado?.imgs) ? bordado.imgs : []).slice(0, 8).map(imagen => String(imagen).slice(0, 500_000)),
    })),
  }));
  if (limpios.some(item => !item.bs.length)) fallar('Cada prenda necesita al menos una ubicación de bordado.');
  const matriz = pesosEnteros(cuerpo.matriz);
  const total = matriz + limpios.reduce((suma, item) => suma + item.cant * item.bs.reduce((parcial, bordado) => parcial + bordado.precio, 0), 0);
  const pago = PAGOS.has(cuerpo.pago) ? cuerpo.pago : 'pendiente';
  let abonado = pesosEnteros(cuerpo.abonado);
  if (pago === 'pagado') abonado = total;
  if (pago === 'pendiente') abonado = 0;
  const estado = ESTADOS.has(cuerpo.estado) ? cuerpo.estado : 'Pendiente';
  const id = cuerpo.id == null || cuerpo.id === '' ? null : Math.trunc(Number(cuerpo.id));
  if (id != null && (!Number.isInteger(id) || id < 1)) fallar('El número de pedido no es válido.');
  const cotizacion = cuerpo.cotizacion == null || cuerpo.cotizacion === '' ? null : Math.trunc(Number(cuerpo.cotizacion));
  if (cotizacion != null && (!Number.isInteger(cotizacion) || cotizacion < 1)) fallar('El número de cotización no es válido.');
  return {
    id,
    fecha: fechaONull(cuerpo.fecha) || hoyTucuman(),
    cliente,
    tel: texto(cuerpo.tel, 40).trim(),
    canal: texto(cuerpo.canal, 40).trim() || 'Presencial',
    est: texto(cuerpo.est, 40).trim(),
    rubro: texto(cuerpo.rubro, 80).trim(),
    mockups: (Array.isArray(cuerpo.mockups) ? cuerpo.mockups : []).slice(0, 8).map(imagen => String(imagen).slice(0, 500_000)),
    contacto: fechaONull(cuerpo.contacto) || '',
    entrega: fechaONull(cuerpo.entrega) || '',
    fsena: fechaONull(cuerpo.fsena) || '',
    items: limpios,
    matriz,
    sena: pesosEnteros(cuerpo.sena),
    costo: pesosEnteros(cuerpo.costo),
    notas: texto(cuerpo.notas, 2000),
    estado,
    total,
    puntadas: pesosEnteros(cuerpo.puntadas),
    fentregado: estado === 'Entregado' ? (fechaONull(cuerpo.fentregado) || hoyTucuman()) : '',
    fcanc: estado === 'Cancelado' ? (fechaONull(cuerpo.fcanc) || hoyTucuman()) : '',
    motivo: texto(cuerpo.motivo, 400).trim(),
    prev: ESTADOS.has(cuerpo.prev) ? cuerpo.prev : '',
    pago,
    abonado,
    cobrado: pago === 'pagado',
    cotizacion,
  };
}

function validarZonas(cuerpo) {
  const zonas = Array.isArray(cuerpo?.zonas) ? cuerpo.zonas : null;
  if (!zonas?.length || zonas.length > 40) fallar('Tiene que quedar al menos una zona.');
  return zonas.map(zona => {
    const nombre = texto(zona?.n, 80).trim();
    if (!nombre) fallar('Hay una zona sin nombre.');
    const limpia = { n: nombre };
    if (zona?.mw) limpia.mw = Math.max(0, Number(zona.mw) || 0);
    if (zona?.mh) limpia.mh = Math.max(0, Number(zona.mh) || 0);
    return limpia;
  });
}

function validarCostos(cuerpo) {
  if (!cuerpo?.costos || typeof cuerpo.costos !== 'object' || Array.isArray(cuerpo.costos)) fallar('Los costos no tienen el formato esperado.');
  const limpio = {};
  for (const [periodo, lista] of Object.entries(cuerpo.costos)) {
    if (!/^\d{4}-\d{2}$/.test(periodo) || !Array.isArray(lista)) continue;
    limpio[periodo] = lista.slice(0, 80).map(costo => ({
      n: texto(costo?.n, 80),
      m: pesosEnteros(costo?.m),
      nc: costo?.nc ? 1 : 0,
      ipc: costo?.ipc ? 1 : 0,
    }));
  }
  return limpio;
}

function soloDueno(sesion) {
  if (sesion.rol !== 'dueno') fallar('Esta sección es solo para el dueño.', 403);
}

async function sesionDe(request, env) {
  const encabezado = request.headers.get('authorization') || '';
  const token = encabezado.toLowerCase().startsWith('bearer ') ? encabezado.slice(7).trim() : '';
  return leerSesion(token, env.CGC_SESION_SECRETO);
}

export async function handle(request, { store, env }) {
  const url = new URL(request.url);
  let ruta = url.pathname;
  if (ruta.length > 1 && ruta.endsWith('/')) ruta = ruta.slice(0, -1);

  try {
    if (!env.CGC_CLAVE_DUENO || !env.CGC_CLAVE_EMPLEADO || !env.CGC_SESION_SECRETO) {
      return json({ error: 'Faltan las contraseñas en la configuración del sitio.' }, 503);
    }
    if (ruta === '/api/salud' && request.method === 'GET') return json({ ok: true });
    if (ruta === '/api/sesion' && request.method === 'POST') {
      const cuerpo = await leerCuerpo(request);
      const clave = String(cuerpo.clave ?? '');
      const rol = await compararSecreto(clave, env.CGC_CLAVE_DUENO)
        ? 'dueno'
        : await compararSecreto(clave, env.CGC_CLAVE_EMPLEADO) ? 'empleado' : null;
      if (!rol) return json({ error: 'Contraseña incorrecta.' }, 401);
      return json({ token: await firmarSesion(rol, env.CGC_SESION_SECRETO), rol, nombre: rol === 'dueno' ? 'Walt' : 'Equipo' });
    }

    const sesion = await sesionDe(request, env);
    if (!sesion) return json({ error: 'Tenés que ingresar de nuevo.' }, 401);

    if (ruta === '/api/datos' && request.method === 'GET') {
      const todo = await store.listar();
      if (sesion.rol === 'empleado') {
        return json({
          rol: 'empleado',
          pedidos: todo.pedidos.filter(pedido => pedido.estado !== 'Entregado'),
          cotizaciones: todo.cotizaciones,
          zonas: todo.zonas,
          costos: {},
          config: { mm: 30 },
          gastos: [],
        });
      }
      return json({ rol: 'dueno', ...todo });
    }

    if (ruta === '/api/pedidos' && request.method === 'PUT') {
      const pedido = validarPedido(await leerCuerpo(request));
      if (pedido.id) {
        const existente = await store.obtenerPedido(pedido.id);
        if (existente && sesion.rol === 'empleado' && existente.estado === 'Entregado') {
          fallar('Los pedidos entregados los revisa el dueño.', 403);
        }
      }
      return json(await store.guardarPedido(pedido));
    }

    const pedidoRuta = ruta.match(/^\/api\/pedidos\/(\d+)$/);
    if (pedidoRuta && request.method === 'DELETE') {
      const numero = Number(pedidoRuta[1]);
      const existente = await store.obtenerPedido(numero);
      if (existente && sesion.rol === 'empleado' && existente.estado === 'Entregado') {
        fallar('Los pedidos entregados los revisa el dueño.', 403);
      }
      await store.borrarPedido(numero);
      return json({ ok: true });
    }

    if (ruta === '/api/zonas' && request.method === 'PUT') {
      soloDueno(sesion);
      return json({ zonas: await store.guardarZonas(validarZonas(await leerCuerpo(request))) });
    }
    if (ruta === '/api/costos' && request.method === 'PUT') {
      soloDueno(sesion);
      return json({ costos: await store.guardarCostos(validarCostos(await leerCuerpo(request))) });
    }
    if (ruta === '/api/config' && request.method === 'PUT') {
      soloDueno(sesion);
      const cuerpo = await leerCuerpo(request);
      const mm = Math.max(0, Math.min(100, Math.round(Number(cuerpo.mm) || 0)));
      return json(await store.guardarConfig({ mm }));
    }

    if (ruta === '/api/cotizaciones' && request.method === 'POST') {
      return json(await store.crearCotizacion(validarCotizacion(await leerCuerpo(request))), 201);
    }
    const cotizacionRuta = ruta.match(/^\/api\/cotizaciones\/(\d+)$/);
    if (cotizacionRuta && request.method === 'GET') {
      const cotizacion = await store.obtenerCotizacion(Number(cotizacionRuta[1]));
      if (!cotizacion) return json({ error: 'No existe esa cotización.' }, 404);
      return json(cotizacion);
    }
    if (cotizacionRuta && request.method === 'PATCH') {
      const actualizada = await store.actualizarCotizacion(Number(cotizacionRuta[1]), validarCotizacion(await leerCuerpo(request)));
      if (!actualizada) return json({ error: 'No existe esa cotización.' }, 404);
      return json(actualizada);
    }

    if (ruta === '/api/gastos' && request.method === 'POST') {
      soloDueno(sesion);
      const cuerpo = await leerCuerpo(request);
      const concepto = texto(cuerpo.concepto, 160).trim();
      if (!concepto) fallar('Falta el concepto del gasto.');
      const tipos = ['materiales', 'mano_de_obra', 'envio', 'otro'];
      return json(await store.crearGasto({
        fecha: fechaONull(cuerpo.fecha) || hoyTucuman(),
        tipo: tipos.includes(cuerpo.tipo) ? cuerpo.tipo : 'otro',
        concepto,
        monto: pesosEnteros(cuerpo.monto),
        pedido: cuerpo.pedido ? Math.trunc(Number(cuerpo.pedido)) : null,
        notas: texto(cuerpo.notas, 400).trim(),
      }), 201);
    }
    const gastoRuta = ruta.match(/^\/api\/gastos\/(\d+)$/);
    if (gastoRuta && request.method === 'DELETE') {
      soloDueno(sesion);
      await store.borrarGasto(Number(gastoRuta[1]));
      return json({ ok: true });
    }

    return json({ error: 'No encontrado.' }, 404);
  } catch (error) {
    const status = error.status || 500;
    if (status >= 500) console.error(error);
    return json({ error: status >= 500 ? 'No se pudo completar la operación. Probá de nuevo.' : error.message }, status);
  }
}
