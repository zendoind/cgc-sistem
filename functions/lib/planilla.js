// Lee las planillas del taller (Excel) y las convierte en pedidos y gastos.
// Acepta la hoja Pedidos (encabezados en la fila 1) y el maestro
// (encabezados en la fila 2, varias hojas). No borra nada: si el mismo
// pedido aparece dos veces, se queda el que tiene más datos de pago.

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const PRENDAS = new Set(['Gorra', 'Chomba', 'Remera', 'Parche', 'Buzo', 'Otra']);
const CANALES = new Map([
  ['whatsapp', 'WhatsApp'],
  ['instagram', 'Instagram'],
  ['instagram / whatsapp', 'Instagram'],
  ['facebook / whatsapp', 'WhatsApp'],
  ['fb ads', 'Facebook Ads'],
  ['facebook ads', 'Facebook Ads'],
  ['facebook marketplace', 'Facebook Marketplace'],
  ['tienda', 'Presencial'],
  ['presencial', 'Presencial'],
  ['tiktok', 'TikTok'],
  ['fan page', 'Fan page'],
  ['cliente frecuente', 'Cliente frecuente'],
  ['recomendacion', 'Recomendación'],
]);
const ESTACIONALIDAD = new Map([
  ['tendencia nueva', 'Tendencia nueva'],
  ['evento', 'Evento'],
  ['ciclo laboral', 'Ciclo laboral'],
  ['por epoca del ano', 'Por época del año'],
  ['comercial', 'Comercial'],
  ['festividad', 'Festividad'],
  ['mascota', 'Mascota'],
]);

export function normalizar(valor) {
  return String(valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[–—]/g, '-')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/^[^a-z0-9<]+/, '')
    .trim();
}

export function hoyTucuman(fecha = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Tucuman' }).format(fecha);
}

function pad(numero) {
  return String(numero).padStart(2, '0');
}

export function aFecha(valor) {
  if (valor == null || valor === '') return '';
  if (valor instanceof Date && !Number.isNaN(valor.getTime())) {
    const utcMedianoche = valor.getUTCHours() === 0 && valor.getUTCMinutes() === 0 && valor.getUTCSeconds() === 0;
    if (utcMedianoche) return valor.toISOString().slice(0, 10);
    return `${valor.getFullYear()}-${pad(valor.getMonth() + 1)}-${pad(valor.getDate())}`;
  }
  if (typeof valor === 'number' && Number.isFinite(valor) && valor > 20000 && valor < 80000) {
    const ms = Math.round((Math.floor(valor) - 25569) * 86400 * 1000);
    return new Date(ms).toISOString().slice(0, 10);
  }
  const texto = String(valor).trim();
  if (!texto || texto.startsWith('=')) return '';
  const iso = texto.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const diaMes = texto.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (!diaMes) return '';
  let anio = diaMes[3];
  if (anio.length === 2) anio = `${Number(anio) > 50 ? '19' : '20'}${anio}`;
  return `${anio}-${pad(diaMes[2])}-${pad(diaMes[1])}`;
}

export function fechaDesdeMes(texto) {
  const limpio = normalizar(texto);
  const encontrado = limpio.match(/^(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)(?:\s+(20\d{2}))?$/);
  if (!encontrado) return '';
  const mes = MESES.indexOf(encontrado[1]) + 1;
  const anio = encontrado[2] ? Number(encontrado[2]) : (encontrado[1] === 'diciembre' ? 2025 : 2026);
  return `${anio}-${pad(mes)}-01`;
}

export function fechaDesdeHoja(nombre) {
  return fechaDesdeMes(String(nombre || '').replace(/[_-]+/g, ' '));
}

function numero(valor) {
  if (valor == null || valor === '' || valor instanceof Date) return null;
  if (typeof valor === 'number') return Number.isFinite(valor) ? valor : null;
  let texto = String(valor).trim();
  if (!texto || texto.startsWith('=')) return null;
  texto = texto.replace(/\$/g, '').replace(/\s/g, '');
  if (texto.includes(',') && texto.includes('.')) {
    texto = texto.lastIndexOf(',') > texto.lastIndexOf('.')
      ? texto.replace(/\./g, '').replace(',', '.')
      : texto.replace(/,/g, '');
  } else if (texto.includes(',')) {
    texto = texto.replace(',', '.');
  }
  const n = Number(texto);
  return Number.isFinite(n) ? n : null;
}

function pesos(valor) {
  const n = numero(valor);
  return n == null ? 0 : Math.max(0, Math.round(n));
}

function plata(valor) {
  const n = numero(valor);
  return n == null ? null : Math.max(0, Math.round(n * 100) / 100);
}

function texto(valor, maximo = 400) {
  if (valor == null || valor instanceof Date) return '';
  const limpio = String(valor).trim();
  if (!limpio || limpio.startsWith('=')) return '';
  return limpio.slice(0, maximo);
}

function mapaEncabezado(fila) {
  const mapa = new Map();
  (Array.isArray(fila) ? fila : []).forEach((valor, indice) => {
    const nombre = normalizar(valor);
    if (nombre && !mapa.has(nombre)) mapa.set(nombre, indice);
  });
  return mapa;
}

function idx(mapa, ...nombres) {
  const claves = nombres.map(normalizar).filter(Boolean);
  for (const clave of claves) if (mapa.has(clave)) return mapa.get(clave);
  for (const clave of claves) {
    for (const [nombre, indice] of mapa) if (nombre.startsWith(clave)) return indice;
  }
  return -1;
}

function celda(fila, indice) {
  if (indice < 0 || !Array.isArray(fila) || indice >= fila.length) return null;
  return fila[indice];
}

function puntajePedido(mapa) {
  let puntaje = 0;
  if (idx(mapa, 'cliente') >= 0) puntaje += 3;
  if (idx(mapa, 'ticket') >= 0) puntaje += 3;
  if (idx(mapa, 'producto', '<') >= 0) puntaje += 2;
  if (idx(mapa, 'fecha de pago', 'fecha de seña') >= 0) puntaje += 2;
  if (idx(mapa, 'fecha de primer contacto', 'primer contacto') >= 0) puntaje += 1;
  if (idx(mapa, 'fecha de entrega') >= 0) puntaje += 1;
  return puntaje;
}

function esHojaGastos(mapa) {
  return idx(mapa, 'fecha') >= 0
    && idx(mapa, 'concepto') >= 0
    && idx(mapa, 'monto') >= 0
    && idx(mapa, 'ticket') < 0
    && idx(mapa, 'cliente') < 0;
}

function buscarEncabezado(filas) {
  let mejor = null;
  const tope = Math.min(filas.length, 20);
  for (let i = 0; i < tope; i += 1) {
    const mapa = mapaEncabezado(filas[i]);
    if (esHojaGastos(mapa)) return { fila: i, mapa, tipo: 'gastos', puntaje: 10 };
    const puntaje = puntajePedido(mapa);
    if (puntaje >= 8 && (!mejor || puntaje > mejor.puntaje)) mejor = { fila: i, mapa, tipo: 'pedidos', puntaje };
  }
  return mejor;
}

function esMaestro(nombre) {
  return normalizar(nombre).includes('maestro');
}

function esNombreCorto(valor) {
  const t = texto(valor, 80);
  if (!t || t.length > 40) return false;
  if (/[:|]|\d{1,2}\/\d{1,2}|pedido |ficha /i.test(t)) return false;
  return true;
}

function canalDe(valor) {
  const crudo = texto(valor, 80);
  if (!crudo) return 'Presencial';
  const mapeado = CANALES.get(normalizar(crudo)) || crudo;
  if (normalizar(mapeado) === 'marketplace') return 'Facebook Marketplace';
  return mapeado.slice(0, 40);
}

function estacionalidadDe(valor) {
  const crudo = texto(valor, 80);
  if (!crudo) return '';
  return ESTACIONALIDAD.get(normalizar(crudo)) || crudo.slice(0, 40);
}

function pagoDe(valor, abonado, total) {
  const p = normalizar(valor);
  if (['total', 'pagado', 'pago total', 'pago completo'].includes(p)) return 'pagado';
  if (p === 'sena' || p === 'seña') return 'sena';
  if (p === 'parcial') return 'parcial';
  if (p === 'pendiente') return 'pendiente';
  if (total > 0 && abonado >= total) return 'pagado';
  if (abonado > 0) return 'parcial';
  return 'pendiente';
}

function tipoGasto(categoria, concepto) {
  const t = normalizar(`${categoria} ${concepto}`);
  if (/andreani|\benvio\b|correo|\boca\b/.test(t)) return 'envio';
  if (/mano de obra|sueldo|salario/.test(t)) return 'mano_de_obra';
  if (/insumo|hilo|tela|lonera|polim|repostero|transpac/.test(t)) return 'materiales';
  return 'otro';
}

function registroPedido(fila, mapa, hoja, maestro) {
  const cliente = texto(celda(fila, idx(mapa, 'cliente')), 120);
  const producto = texto(celda(fila, idx(mapa, 'producto', '<')), 120);
  const ticket = numero(celda(fila, idx(mapa, 'ticket')));
  const contacto = aFecha(celda(fila, idx(mapa, 'fecha de primer contacto', 'primer contacto')));
  const pagoFecha = aFecha(celda(fila, idx(mapa, 'fecha de pago', 'fecha de seña')));
  const entrega = aFecha(celda(fila, idx(mapa, 'fecha de entrega')));
  const mes = texto(celda(fila, idx(mapa, 'mes')), 40);
  if (!cliente && ticket == null) return null;
  if (!cliente && !producto && !contacto && !pagoFecha && !entrega && !mes) return null;
  if (['cliente', 'producto'].includes(normalizar(cliente)) || normalizar(producto) === 'producto') return null;
  const diseno = texto(celda(fila, idx(mapa, 'diseño', 'diseno')), 120);
  const resumen = texto(celda(fila, idx(mapa, 'texto resumido')), 400);
  const fecha = pagoFecha || contacto || entrega || fechaDesdeMes(mes) || fechaDesdeHoja(hoja) || '';
  let clienteFinal = cliente;
  if (!clienteFinal && esNombreCorto(resumen)) clienteFinal = resumen;
  if (!clienteFinal && maestro && esNombreCorto(diseno)) clienteFinal = diseno;
  if (!clienteFinal) clienteFinal = 'Sin cliente';
  return {
    hoja,
    maestro,
    cliente: clienteFinal.slice(0, 120),
    producto: producto || 'Sin producto',
    diseno,
    categoria: texto(celda(fila, idx(mapa, 'categoría', 'categoria')), 40),
    unidades: numero(celda(fila, idx(mapa, 'unidades'))),
    complejidad: numero(celda(fila, idx(mapa, 'complejidad', 'complejidad x 1', 'complejidad (puntadas/u.)'))),
    totalPuntadas: numero(celda(fila, idx(mapa, 'total puntadas x pedido', 'total puntadas'))),
    ticket,
    matriz: numero(celda(fila, idx(mapa, 'precio de matriz'))),
    costo: numero(celda(fila, idx(mapa, 'costo'))),
    rubro: texto(celda(fila, idx(mapa, 'rubro')), 80),
    estacionalidad: texto(celda(fila, idx(mapa, 'estacionalidad')), 80),
    canal: texto(celda(fila, idx(mapa, 'canal de venta')), 80),
    contacto,
    pagoFecha,
    entrega,
    mes,
    fecha,
    pago: texto(celda(fila, idx(mapa, 'pago')), 40),
    abonado: numero(celda(fila, idx(mapa, 'abonado'))),
    abonadoMp: numero(celda(fila, idx(mapa, 'abonado vía mp', 'abonado via mp'))),
    abonadoOtro: numero(celda(fila, idx(mapa, 'abonado fuera de mp (efectivo u otro)', 'abonado fuera de mp'))),
    notas: texto(celda(fila, idx(mapa, 'notas / supuestos', 'notas')), 2000),
    fuentes: texto(celda(fila, idx(mapa, 'fuentes que lo confirman')), 400),
    resumen,
    whatsapp: texto(celda(fila, idx(mapa, 'fuente whatsapp (fecha/hora)', 'fuente whatsapp')), 200),
  };
}

function claveRegistro(reg) {
  const ticket = reg.ticket == null ? '' : String(Math.round(reg.ticket));
  return [normalizar(reg.cliente), reg.fecha || '', normalizar(reg.producto), ticket].join('|');
}

function indiceDe(registros) {
  const porClave = new Map();
  const porTicketFecha = new Map();
  const porClienteTicket = new Map();
  for (const reg of registros) {
    porClave.set(claveRegistro(reg), reg);
    if (reg.ticket != null && reg.fecha) {
      const clave = `${Math.round(reg.ticket)}|${reg.fecha}`;
      if (!porTicketFecha.has(clave)) porTicketFecha.set(clave, []);
      porTicketFecha.get(clave).push(reg);
    }
    if (reg.cliente && reg.cliente !== 'Sin cliente' && reg.ticket != null) {
      const clave = `${normalizar(reg.cliente)}|${Math.round(reg.ticket)}`;
      if (!porClienteTicket.has(clave)) porClienteTicket.set(clave, []);
      porClienteTicket.get(clave).push(reg);
    }
  }
  return { porClave, porTicketFecha, porClienteTicket };
}

function duplicaMaestro(reg, indice) {
  if (!indice) return false;
  if (indice.porClave.has(claveRegistro(reg))) return true;
  if (reg.ticket != null && reg.fecha && indice.porTicketFecha.has(`${Math.round(reg.ticket)}|${reg.fecha}`)) return true;
  if ((!reg.cliente || reg.cliente === 'Sin cliente') && !reg.fecha) return true;
  if (reg.cliente && reg.cliente !== 'Sin cliente' && reg.ticket != null) {
    const candidatos = indice.porClienteTicket.get(`${normalizar(reg.cliente)}|${Math.round(reg.ticket)}`) || [];
    if (!reg.fecha && candidatos.length) return true;
    if (reg.fecha && candidatos.some(otro => !otro.fecha || otro.fecha.slice(0, 7) === reg.fecha.slice(0, 7))) return true;
  }
  return false;
}

function armarItem(reg) {
  const nombre = reg.producto || 'Sin producto';
  const conocida = PRENDAS.has(nombre);
  const unidades = reg.unidades == null ? 0 : Math.round(reg.unidades);
  const cant = Math.max(1, unidades || 1);
  const total = reg.ticket == null ? 0 : Math.max(0, Math.round(reg.ticket));
  let matriz = reg.matriz == null ? 0 : Math.max(0, Math.round(reg.matriz));
  if (matriz > total) matriz = total;
  const bordado = total - matriz;
  const base = Math.floor(bordado / cant);
  const resto = bordado - base * cant;
  const tecnica = reg.categoria ? `Técnica: ${reg.categoria.trim()}` : '';
  const diseno = reg.diseno ? `Diseño: ${reg.diseno}` : '';
  const unidadesNota = unidades > 0 ? '' : 'Unidades no informadas';
  return {
    matriz: matriz + resto,
    item: {
      prenda: conocida ? nombre : 'Otra',
      prendaOtra: conocida ? '' : nombre.slice(0, 100),
      marca: '',
      color: '',
      colorModo: 'A elección',
      tipoServicio: 'tercero',
      cant,
      nota: [diseno, unidadesNota].filter(Boolean).join('. ').slice(0, 400),
      grilla: [],
      bs: [{
        zona: 'Otra',
        zonaOtra: '',
        cat: 'Catálogo',
        ancho: '',
        alto: '',
        hilos: '',
        precio: base,
        nota: tecnica.slice(0, 400),
        imgs: [],
      }],
    },
  };
}

function puntadasDe(reg, unidades) {
  if (reg.complejidad != null && reg.complejidad >= 0) return Math.round(reg.complejidad);
  const u = Math.max(1, Math.round(unidades || 0) || 1);
  if (reg.totalPuntadas != null && reg.totalPuntadas >= 0) return Math.round(reg.totalPuntadas / u);
  return 0;
}

function notasDe(reg, archivo) {
  const mp = [];
  if (reg.abonadoMp) mp.push(`Abonado por Mercado Pago: $${Math.round(reg.abonadoMp)}`);
  if (reg.abonadoOtro) mp.push(`Abonado por fuera de Mercado Pago: $${Math.round(reg.abonadoOtro)}`);
  const partes = [
    archivo ? `Planilla ${archivo}, hoja ${reg.hoja}.` : '',
    reg.notas,
    reg.fuentes ? `Fuentes: ${reg.fuentes}` : '',
    reg.resumen && reg.resumen !== reg.cliente ? `Resumen: ${reg.resumen}` : '',
    reg.whatsapp ? `WhatsApp: ${reg.whatsapp}` : '',
    mp.join('. '),
  ].filter(Boolean);
  return partes.join('\n').slice(0, 3900);
}

function pedidoDesde(reg, archivo, hoy) {
  if (!reg.fecha) return null;
  const armado = armarItem(reg);
  const total = armado.matriz + armado.item.cant * armado.item.bs[0].precio;
  const abonado = reg.abonado == null ? 0 : Math.max(0, Math.round(reg.abonado));
  const pago = pagoDe(reg.pago, abonado, total);
  const entrega = reg.entrega || '';
  const entregado = pago === 'pagado' && entrega && entrega < hoy;
  const mp = reg.abonadoMp || 0;
  const otro = reg.abonadoOtro || 0;
  let medio = '';
  if (mp > 0 && otro <= 0) medio = 'transferencia';
  else if (otro > 0 && mp <= 0) medio = 'efectivo';
  const sena = pago === 'sena' || pago === 'parcial' ? abonado : 0;
  const pedido = {
    fecha: reg.fecha,
    cliente: reg.cliente,
    tel: '',
    canal: canalDe(reg.canal),
    publicacion: '',
    medioPago: medio,
    medioPagoFinal: entregado ? medio : '',
    est: estacionalidadDe(reg.estacionalidad),
    rubro: texto(reg.rubro, 80),
    mockups: [],
    contacto: reg.contacto || '',
    entrega,
    fsena: reg.pagoFecha || '',
    items: [armado.item],
    matriz: armado.matriz,
    sena,
    costo: pesos(reg.costo),
    notas: notasDe(reg, archivo),
    estado: entregado ? 'Entregado' : 'Pendiente',
    total,
    puntadas: puntadasDe(reg, armado.item.cant),
    fentregado: entregado ? entrega : '',
    pago,
    abonado: pago === 'pagado' ? total : abonado,
    _prioridad: 0,
    _mes: reg.fecha.slice(0, 7),
    _archivo: archivo || '',
    _hoja: reg.hoja,
  };
  pedido._prioridad = (pago === 'pagado' ? 50 : 0)
    + (abonado > 0 ? 20 : 0)
    + (entrega ? 5 : 0)
    + (pedido.costo > 0 ? 2 : 0)
    + (pedido.notas.length > 100 ? 3 : 0)
    + (reg.maestro ? 1 : 0);
  return pedido;
}

function registroGasto(fila, mapa) {
  const concepto = texto(celda(fila, idx(mapa, 'concepto')), 500);
  const monto = plata(celda(fila, idx(mapa, 'monto')));
  const fecha = aFecha(celda(fila, idx(mapa, 'fecha')));
  if (!concepto || monto == null || !fecha) return null;
  if (normalizar(concepto) === 'concepto') return null;
  const contraparter = texto(celda(fila, idx(mapa, 'contraparte')), 120);
  const categoria = texto(celda(fila, idx(mapa, 'categoría', 'categoria')), 80);
  const fuente = texto(celda(fila, idx(mapa, 'fuente')), 160);
  const negocio = texto(celda(fila, idx(mapa, 'del negocio', 'negocio')), 40);
  const notasPropias = texto(celda(fila, idx(mapa, 'notas')), 400);
  const conceptoFinal = (contraparter && !normalizar(concepto).includes(normalizar(contraparter))
    ? `${concepto} (${contraparter})`
    : concepto).slice(0, 240);
  const notas = [categoria && `Categoría: ${categoria}`, fuente && `Fuente: ${fuente}`, negocio && `¿Del negocio?: ${negocio}`, notasPropias]
    .filter(Boolean)
    .join('. ')
    .slice(0, 800);
  return {
    fecha,
    tipo: tipoGasto(categoria, concepto),
    concepto: conceptoFinal,
    monto,
    notas,
    _mes: fecha.slice(0, 7),
  };
}

export function clavePedido(pedido) {
  const producto = (pedido.items || []).map(item => {
    const otra = /^otr[oa]$/i.test(item?.prenda || '') ? (item.prendaOtra || '') : '';
    return normalizar(otra || item?.prenda || '');
  }).filter(Boolean).join(' + ');
  return [normalizar(pedido.cliente), pedido.fecha || '', producto, String(Math.round(Number(pedido.total) || 0))].join('|');
}

export function claveGasto(gasto) {
  return [gasto.fecha || '', normalizar(gasto.concepto), String(Math.round((Number(gasto.monto) || 0) * 100))].join('|');
}

export function pedidoParaApi(pedido) {
  const copia = { ...pedido };
  for (const clave of Object.keys(copia)) if (clave.startsWith('_')) delete copia[clave];
  return copia;
}

export function gastoParaApi(gasto) {
  return pedidoParaApi(gasto);
}

function unirPorClave(lista, claveDe, prioridadDe) {
  const mapa = new Map();
  let omitidos = 0;
  for (const item of lista) {
    const clave = claveDe(item);
    const previo = mapa.get(clave);
    if (!previo) {
      mapa.set(clave, item);
      continue;
    }
    omitidos += 1;
    if ((prioridadDe(item) || 0) > (prioridadDe(previo) || 0)) mapa.set(clave, item);
  }
  return { lista: [...mapa.values()], omitidos };
}

function contarMeses(pedidos) {
  const mapa = new Map();
  for (const pedido of pedidos) {
    const mes = pedido._mes || (pedido.fecha || '').slice(0, 7) || 'sin fecha';
    if (!mapa.has(mes)) mapa.set(mes, { mes, pedidos: 0, entregados: 0, enCurso: 0 });
    const fila = mapa.get(mes);
    fila.pedidos += 1;
    if (pedido.estado === 'Entregado') fila.entregados += 1;
    else fila.enCurso += 1;
  }
  return [...mapa.values()].sort((a, b) => a.mes.localeCompare(b.mes));
}

export function interpretarHojas(hojas, opciones = {}) {
  const hoy = opciones.hoy || hoyTucuman();
  const archivo = opciones.archivo || '';
  const detalle = [];
  const registros = [];
  const gastosCrudos = [];
  let sinFecha = 0;

  for (const hoja of hojas || []) {
    const filas = Array.isArray(hoja?.filas) ? hoja.filas : [];
    const encabezado = buscarEncabezado(filas);
    if (!encabezado) {
      detalle.push({ nombre: hoja?.nombre || '', tipo: 'omitida', filas: 0, motivo: 'No tiene columnas de pedidos ni de gastos.' });
      continue;
    }
    if (encabezado.tipo === 'gastos') {
      const gastos = [];
      for (let i = encabezado.fila + 1; i < filas.length; i += 1) {
        const gasto = registroGasto(filas[i], encabezado.mapa);
        if (gasto) gastos.push(gasto);
      }
      gastosCrudos.push(...gastos);
      detalle.push({ nombre: hoja.nombre, tipo: 'gastos', filas: gastos.length });
      continue;
    }
    const maestro = esMaestro(hoja.nombre);
    const leidos = [];
    for (let i = encabezado.fila + 1; i < filas.length; i += 1) {
      const reg = registroPedido(filas[i], encabezado.mapa, hoja.nombre, maestro);
      if (reg) leidos.push(reg);
    }
    registros.push({ nombre: hoja.nombre, maestro, tienePago: encabezado.mapa.has('pago'), leidos });
    detalle.push({ nombre: hoja.nombre, tipo: 'pedidos', filas: leidos.length });
  }

  const hayMaestro = registros.some(hoja => hoja.maestro);
  const maestroRegs = registros.filter(hoja => hoja.maestro).flatMap(hoja => hoja.leidos);
  const indice = maestroRegs.length ? indiceDe(maestroRegs) : null;
  const elegidos = [];
  let omitidosHojas = 0;
  for (const hoja of registros) {
    // El maestro ya junta los meses. Las otras hojas del mismo archivo
    // repiten esos pedidos, a veces sin cliente. Si una hoja trae la
    // columna PAGO, sí se mezcla: es la planilla que tiene el cobro.
    if (hayMaestro && !hoja.maestro && !hoja.tienePago) {
      omitidosHojas += hoja.leidos.length;
      continue;
    }
    for (const reg of hoja.leidos) {
      if (!hoja.maestro && !hoja.tienePago && duplicaMaestro(reg, indice)) {
        omitidosHojas += 1;
        continue;
      }
      if (!reg.fecha) {
        sinFecha += 1;
        continue;
      }
      elegidos.push(reg);
    }
  }

  const pedidos = [];
  for (const reg of elegidos) {
    const pedido = pedidoDesde(reg, archivo, hoy);
    if (pedido) pedidos.push(pedido);
    else sinFecha += 1;
  }

  const unidos = unirPorClave(pedidos, clavePedido, pedido => pedido._prioridad);
  const gastosUnidos = unirPorClave(gastosCrudos, claveGasto, () => 1);
  return {
    pedidos: unidos.lista,
    gastos: gastosUnidos.lista,
    informe: {
      archivo,
      hojas: detalle,
      filas: registros.reduce((suma, hoja) => suma + hoja.leidos.length, 0) + gastosCrudos.length,
      pedidos: unidos.lista.length,
      omitidos: omitidosHojas + unidos.omitidos,
      omitidosEntreHojas: omitidosHojas,
      repetidos: unidos.omitidos,
      sinFecha,
      gastos: gastosUnidos.lista.length,
      gastosRepetidos: gastosUnidos.omitidos,
      porMes: contarMeses(unidos.lista),
    },
  };
}

export function interpretarArchivos(archivos, opciones = {}) {
  const parciales = (archivos || []).map(archivo => interpretarHojas(archivo.hojas, { ...opciones, archivo: archivo.nombre }));
  const unidos = unirPorClave(parciales.flatMap(parte => parte.pedidos), clavePedido, pedido => pedido._prioridad);
  const gastos = unirPorClave(parciales.flatMap(parte => parte.gastos), claveGasto, () => 1);
  const clavesPorArchivo = parciales.map(parte => new Set(parte.pedidos.map(clavePedido)));
  let enMasDeUnArchivo = 0;
  if (clavesPorArchivo.length > 1) {
    const [primero, ...resto] = clavesPorArchivo;
    for (const clave of primero) if (resto.some(conjunto => conjunto.has(clave))) enMasDeUnArchivo += 1;
  }
  return {
    pedidos: unidos.lista,
    gastos: gastos.lista,
    omitidosEntreArchivos: unidos.omitidos,
    enMasDeUnArchivo,
    archivos: parciales.map(parte => parte.informe),
    porMes: contarMeses(unidos.lista),
  };
}
