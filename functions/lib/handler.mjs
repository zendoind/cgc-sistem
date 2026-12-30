import { compararSecreto, entornoEfectivo, firmarSesion, leerSesion } from './auth.mjs';
import { fechaONull, hoyTucuman } from './dinero.mjs';
import { completarCuerpoPedido, itemsDe, repararPedidoLeido } from './pedido-items.mjs';
import { claveGasto, clavePedido } from './planilla.js';

const ESTADOS = new Set(['Pendiente', 'En taller', 'Listo', 'Entregado', 'Cancelado']);
const PAGOS = new Set(['pagado', 'parcial', 'pendiente', 'sena']);
const MEDIOS = new Set(['', 'efectivo', 'transferencia', 'tarjeta']);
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

function medioPago(valor) {
  const limpio = texto(valor, 20).trim();
  if (!MEDIOS.has(limpio)) fallar('El medio de pago tiene que ser efectivo, transferencia o tarjeta de crédito.');
  return limpio;
}

function saldoDe(pedido) {
  const pagado = Math.max(Number(pedido?.abonado) || 0, Number(pedido?.sena) || 0);
  return Math.max(0, (Number(pedido?.total) || 0) - pagado);
}

function presentarPedido(pedido, rol) {
  const copia = { ...pedido, saldo: saldoDe(pedido) };
  if (rol === 'empleado') {
    delete copia.costo;
    delete copia.cobrado;
  }
  return copia;
}

function presentarCotizacion(cotizacion, rol) {
  if (rol !== 'empleado' || !cotizacion) return cotizacion;
  const copia = { ...cotizacion };
  delete copia.costoEstimado;
  return copia;
}

const LIMITE_MINIATURA = 80_000;

function miniaturaValida(valor, { permitirVacia = true } = {}) {
  if (valor == null) return null;
  const textoMini = String(valor);
  if (textoMini === '') {
    if (!permitirVacia) fallar('La miniatura no es válida.');
    return '';
  }
  if (textoMini.length > LIMITE_MINIATURA) fallar('La miniatura es demasiado pesada.', 413);
  if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(textoMini)) fallar('La miniatura tiene que ser un JPEG liviano.');
  return textoMini;
}

function pedidoSinImagenes(pedido) {
  const fecha = pedido?.fecha;
  let archivadas = pedido?.imagenesArchivadas === true;
  if (pedido?.imagenesArchivadas == null && /^\d{4}-\d{2}-\d{2}$/.test(fecha || '')) {
    const [anio, mes, dia] = fecha.split('-').map(Number);
    const [hoyAnio, hoyMes, hoyDia] = hoyTucuman().split('-').map(Number);
    const dias = Math.round((Date.UTC(hoyAnio, hoyMes - 1, hoyDia) - Date.UTC(anio, mes - 1, dia)) / 86400000);
    archivadas = dias > 14;
  }
  const copia = {
    ...pedido,
    mockups: [],
    imagenesCargadas: false,
    imagenesArchivadas: archivadas,
    items: (pedido.items || []).map(item => ({
      ...item,
      bs: (item.bs || []).map(bordado => ({ ...bordado, imgs: [] })),
    })),
  };
  delete copia.miniatura;
  return copia;
}

function presentarListado(todo, rol) {
  const pedidos = (todo.pedidos || []).map(pedido => presentarPedido(pedidoSinImagenes(pedido), rol));
  // El listado ya viene sin fotos; las prendas tienen que viajar igual para poder cambiar estado o pago.
  const cotizaciones = (todo.cotizaciones || []).map(cotizacion => presentarCotizacion(cotizacion, rol));
  if (rol === 'empleado') return { rol, pedidos, cotizaciones, zonas: todo.zonas || [] };
  return { ...todo, rol: 'dueno', pedidos, cotizaciones };
}

function firmaPedido(pedido) {
  const items = (pedido.items || []).map(item => [
    item.prenda,
    item.prendaOtra || '',
    item.cant,
    ...(item.bs || []).map(bordado => [bordado.zona, bordado.precio]),
  ]);
  return JSON.stringify([pedido.cliente, pedido.fecha, pedido.total, pedido.tel || '', pedido.cotizacion || null, items]);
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
    whatsapp: texto(cuerpo.whatsapp, 35).trim(),
    mail: texto(cuerpo.mail, 120).trim(),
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
  // Un pedido nuevo sigue exigiendo prendas. Los existentes se completan antes, en completarCuerpoPedido.
  const items = itemsDe(cuerpo);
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
  let pago = PAGOS.has(cuerpo.pago) ? cuerpo.pago : 'pendiente';
  const sena = pesosEnteros(cuerpo.sena);
  let abonado = pesosEnteros(cuerpo.abonado);
  if (pago === 'pagado') abonado = total;
  else if (abonado < sena) abonado = sena;
  const canal = texto(cuerpo.canal, 40).trim() || 'Presencial';
  const publicacion = texto(cuerpo.publicacion, 200).trim();
  if (canal === 'Marketplace' && !publicacion) fallar('Indicá qué publicación de Marketplace.');
  const anuncio = texto(cuerpo.anuncio, 200).trim();
  const canalConAnuncio = canal === 'WhatsApp' || canal === 'Instagram' || canal === 'Fan page' || canal === 'Facebook';
  const estado = ESTADOS.has(cuerpo.estado) ? cuerpo.estado : 'Pendiente';
  if (estado === 'Entregado') {
    pago = 'pagado';
    abonado = total;
  }
  const id = cuerpo.id == null || cuerpo.id === '' ? null : Math.trunc(Number(cuerpo.id));
  if (id != null && (!Number.isInteger(id) || id < 1)) fallar('El número de pedido no es válido.');
  const cotizacion = cuerpo.cotizacion == null || cuerpo.cotizacion === '' ? null : Math.trunc(Number(cuerpo.cotizacion));
  if (cotizacion != null && (!Number.isInteger(cotizacion) || cotizacion < 1)) fallar('El número de cotización no es válido.');
  return {
    id,
    fecha: fechaONull(cuerpo.fecha) || hoyTucuman(),
    cliente,
    tel: texto(cuerpo.tel, 40).trim(),
    canal,
    publicacion: canal === 'Marketplace' ? publicacion : '',
    anuncio: canalConAnuncio ? anuncio : '',
    medioPago: medioPago(cuerpo.medioPago),
    medioPagoFinal: medioPago(cuerpo.medioPagoFinal),
    est: texto(cuerpo.est, 40).trim(),
    rubro: texto(cuerpo.rubro, 80).trim(),
    mockups: (Array.isArray(cuerpo.mockups) ? cuerpo.mockups : []).slice(0, 8).map(imagen => String(imagen).slice(0, 500_000)),
    contacto: fechaONull(cuerpo.contacto) || '',
    entrega: fechaONull(cuerpo.entrega) || '',
    fsena: fechaONull(cuerpo.fsena) || '',
    items: limpios,
    matriz,
    sena,
    costo: pesosEnteros(cuerpo.costo),
    notas: texto(cuerpo.notas, 4000),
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
    imagenesCargadas: cuerpo.imagenesCargadas === true,
    miniatura: Object.prototype.hasOwnProperty.call(cuerpo, 'miniatura')
      ? miniaturaValida(cuerpo.miniatura)
      : undefined,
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

export async function handle(request, { store, env: entorno }) {
  const env = entornoEfectivo(entorno);
  const url = new URL(request.url);
  let ruta = url.pathname;
  if (ruta.length > 1 && ruta.endsWith('/')) ruta = ruta.slice(0, -1);

  try {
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
      todo.pedidos = await Promise.all((todo.pedidos || []).map(pedido => repararPedidoLeido(store, pedido)));
      return json(presentarListado(todo, sesion.rol));
    }

    if (ruta === '/api/pedidos/miniaturas' && request.method === 'GET') {
      const enCurso = url.searchParams.get('en_curso') === '1';
      const miniaturas = await store.listarMiniaturas({ enCurso });
      return json({
        miniaturas: (miniaturas || []).map(fila => ({
          id: fila.id,
          miniatura: fila.miniatura == null ? null : String(fila.miniatura),
        })),
      });
    }

    if (ruta === '/api/pedidos' && request.method === 'PUT') {
      // Completa prendas faltantes de pedidos ya guardados (migración, cotización o bordado vacío).
      let pedido = validarPedido(await completarCuerpoPedido(store, await leerCuerpo(request)));
      if (sesion.rol === 'empleado') {
        const previo = pedido.id ? await store.obtenerPedido(pedido.id, false) : null;
        pedido = { ...pedido, costo: previo?.costo || 0 };
      }
      return json(presentarPedido(await repararPedidoLeido(store, await store.guardarPedido(pedido)), sesion.rol));
    }

    if (ruta === '/api/importar' && request.method === 'POST') {
      const cuerpo = await leerCuerpo(request);
      const planilla = cuerpo.planilla === true;
      const lista = Array.isArray(cuerpo.pedidos) ? cuerpo.pedidos.slice(0, planilla ? 2000 : 500) : [];
      const actual = await store.listar();
      const actuales = actual.pedidos;
      const claves = new Set(actuales.map(clavePedido));
      const clavesGasto = new Set((actual.gastos || []).map(claveGasto));
      let subidos = 0;
      let omitidos = 0;
      let rechazados = 0;
      const errores = [];
      for (const crudo of lista) {
        let pedido;
        try {
          pedido = validarPedido(await completarCuerpoPedido(store, crudo));
        } catch {
          rechazados += 1;
          continue;
        }
        if (sesion.rol !== 'dueno') pedido = { ...pedido, costo: 0 };
        if (planilla) {
          const clave = clavePedido(pedido);
          if (claves.has(clave)) {
            omitidos += 1;
            continue;
          }
          try {
            const guardado = await store.guardarPedido({ ...pedido, id: null, cotizacion: null });
            claves.add(clavePedido(guardado));
            actuales.push(guardado);
            subidos += 1;
          } catch (error) {
            rechazados += 1;
            if (errores.length < 8) errores.push(error.message || 'No se pudo guardar un pedido.');
          }
          continue;
        }
        const porId = pedido.id ? actuales.find(item => item.id === pedido.id) : null;
        const porCotizacion = pedido.cotizacion ? actuales.find(item => item.cotizacion === pedido.cotizacion) : null;
        if ((porId && firmaPedido(porId) === firmaPedido(pedido)) || (porCotizacion && firmaPedido(porCotizacion) === firmaPedido(pedido))) {
          omitidos += 1;
          continue;
        }
        let copia = pedido;
        if (porId) {
          copia = {
            ...copia,
            id: null,
            cotizacion: porCotizacion ? null : copia.cotizacion,
            notas: [copia.notas, `Importado desde un navegador. El número local ${crudo.id} ya existía en la nube.`].filter(Boolean).join('\n'),
          };
        } else if (porCotizacion) {
          copia = { ...copia, cotizacion: null };
        }
        let guardado;
        try {
          guardado = await store.guardarPedido(copia);
        } catch (error) {
          if (!copia.cotizacion || error.status !== 404) throw error;
          guardado = await store.guardarPedido({ ...copia, cotizacion: null });
        }
        actuales.push(guardado);
        subidos += 1;
      }
      let gastosSubidos = 0;
      let gastosOmitidos = 0;
      let gastosRechazados = 0;
      if (planilla && sesion.rol === 'dueno' && Array.isArray(cuerpo.gastos)) {
        for (const crudo of cuerpo.gastos.slice(0, 2000)) {
          const concepto = texto(crudo?.concepto, 240).trim();
          const monto = Math.max(0, Math.round((Number(crudo?.monto) || 0) * 100) / 100);
          const fecha = fechaONull(crudo?.fecha);
          if (!concepto || !fecha) {
            gastosRechazados += 1;
            continue;
          }
          const tipos = ['materiales', 'mano_de_obra', 'envio', 'otro'];
          const gasto = {
            fecha,
            tipo: tipos.includes(crudo?.tipo) ? crudo.tipo : 'otro',
            concepto,
            monto,
            pedido: null,
            notas: texto(crudo?.notas, 800).trim(),
          };
          const clave = claveGasto(gasto);
          if (clavesGasto.has(clave)) {
            gastosOmitidos += 1;
            continue;
          }
          try {
            await store.crearGasto(gasto);
            clavesGasto.add(clave);
            gastosSubidos += 1;
          } catch (error) {
            gastosRechazados += 1;
            if (errores.length < 8) errores.push(error.message || 'No se pudo guardar un gasto.');
          }
        }
      }
      let costosGuardados = false;
      if (sesion.rol === 'dueno' && cuerpo.costos && typeof cuerpo.costos === 'object' && !Array.isArray(cuerpo.costos) && !Object.keys(actual.costos || {}).length && Object.keys(cuerpo.costos).length) {
        await store.guardarCostos(validarCostos({ costos: cuerpo.costos }));
        costosGuardados = true;
      }
      return json({ subidos, omitidos, rechazados, costosGuardados, gastosSubidos, gastosOmitidos, gastosRechazados, errores });
    }

    const miniaturaRuta = ruta.match(/^\/api\/pedidos\/(\d+)\/miniatura$/);
    if (miniaturaRuta && request.method === 'PUT') {
      const numero = Number(miniaturaRuta[1]);
      const existente = await store.obtenerPedido(numero, false);
      if (!existente) return json({ error: 'No existe ese pedido.' }, 404);
      const cuerpo = await leerCuerpo(request);
      const miniatura = miniaturaValida(cuerpo.miniatura);
      if (miniatura == null) fallar('Falta la miniatura.');
      const guardada = await store.guardarMiniatura(numero, miniatura);
      return json({ id: guardada.id, miniatura: guardada.miniatura });
    }

    const pedidoRuta = ruta.match(/^\/api\/pedidos\/(\d+)$/);
    if (pedidoRuta && request.method === 'GET') {
      const pedido = await repararPedidoLeido(store, await store.obtenerPedido(Number(pedidoRuta[1])));
      if (!pedido) return json({ error: 'No existe ese pedido.' }, 404);
      return json(presentarPedido({ ...pedido, imagenesCargadas: true }, sesion.rol));
    }
    if (pedidoRuta && request.method === 'DELETE') {
      const numero = Number(pedidoRuta[1]);
      const existente = await store.obtenerPedido(numero, false);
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
      let cotizacion = validarCotizacion(await leerCuerpo(request));
      if (sesion.rol === 'empleado') cotizacion = { ...cotizacion, costoEstimado: null };
      return json(presentarCotizacion(await store.crearCotizacion(cotizacion), sesion.rol), 201);
    }
    const cotizacionRuta = ruta.match(/^\/api\/cotizaciones\/(\d+)$/);
    if (cotizacionRuta && request.method === 'GET') {
      const cotizacion = await store.obtenerCotizacion(Number(cotizacionRuta[1]));
      if (!cotizacion) return json({ error: 'No existe esa cotización.' }, 404);
      return json(presentarCotizacion(cotizacion, sesion.rol));
    }
    if (cotizacionRuta && request.method === 'PATCH') {
      const numero = Number(cotizacionRuta[1]);
      let cotizacion = validarCotizacion(await leerCuerpo(request));
      if (sesion.rol === 'empleado') {
        const previa = await store.obtenerCotizacion(numero);
        cotizacion = { ...cotizacion, costoEstimado: previa?.costoEstimado ?? null };
      }
      const actualizada = await store.actualizarCotizacion(numero, cotizacion);
      if (!actualizada) return json({ error: 'No existe esa cotización.' }, 404);
      return json(presentarCotizacion(actualizada, sesion.rol));
    }

    if (ruta === '/api/gastos' && request.method === 'POST') {
      soloDueno(sesion);
      const cuerpo = await leerCuerpo(request);
      const concepto = texto(cuerpo.concepto, 240).trim();
      if (!concepto) fallar('Falta el concepto del gasto.');
      const tipos = ['materiales', 'mano_de_obra', 'envio', 'otro'];
      return json(await store.crearGasto({
        fecha: fechaONull(cuerpo.fecha) || hoyTucuman(),
        tipo: tipos.includes(cuerpo.tipo) ? cuerpo.tipo : 'otro',
        concepto,
        monto: pesosEnteros(cuerpo.monto),
        pedido: cuerpo.pedido ? Math.trunc(Number(cuerpo.pedido)) : null,
        notas: texto(cuerpo.notas, 800).trim(),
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
    console.error(error);
    const detalle = error?.message || String(error);
    return json({ error: detalle }, status);
  }
}
