// Repara pedidos históricos incompletos y unifica alias viejos (prendas/cantidad/lineas)
// para que un cambio de estado, pago o seña no falle la validación de prendas.

function entero(valor, minimo = 0) {
  return Math.max(minimo, Math.trunc(Number(valor) || 0));
}

function texto(valor, maximo) {
  return String(valor ?? '').slice(0, maximo);
}

export function itemsDe(cuerpo) {
  if (Array.isArray(cuerpo?.items)) return cuerpo.items;
  if (Array.isArray(cuerpo?.prendas)) return cuerpo.prendas;
  return [];
}

export function itemsUtilizables(items) {
  return Array.isArray(items) && items.length > 0 && items.every(item => bordadosDe(item).length > 0);
}

export function itemsIncompletos(items) {
  return !itemsUtilizables(items);
}

function bordadosDe(item) {
  if (Array.isArray(item?.bs) && item.bs.length) return item.bs;
  if (Array.isArray(item?.lineas) && item.lineas.length) {
    return item.lineas.map(linea => ({
      zona: texto(linea?.ubicacion || linea?.zona, 80).trim() || 'Otra',
      zonaOtra: '',
      cat: 'Diseño nuevo',
      ancho: linea?.tamano ?? linea?.ancho ?? '',
      alto: '',
      hilos: '',
      precio: entero(linea?.precio),
      nota: texto(linea?.descripcion || linea?.nota, 400),
      imgs: [],
    }));
  }
  return [];
}

function itemNormalizado(item) {
  const nombre = texto(item?.prenda, 80).trim() || 'Remera';
  return {
    prenda: nombre,
    prendaOtra: texto(item?.prendaOtra, 100).trim(),
    marca: texto(item?.marca, 80).trim(),
    color: texto(item?.color, 60).trim(),
    colorModo: item?.colorModo === 'Por grilla' ? 'Por grilla' : 'A elección',
    tipoServicio: item?.tipoServicio === 'propia' ? 'propia' : 'tercero',
    cant: Math.max(1, entero(item?.cant ?? item?.cantidad, 1)),
    nota: texto(item?.nota || item?.observaciones, 400),
    grilla: Array.isArray(item?.grilla) ? item.grilla : [],
    bs: bordadosDe(item).map(bordado => ({
      zona: texto(bordado?.zona, 80).trim() || 'Otra',
      zonaOtra: texto(bordado?.zonaOtra, 100).trim(),
      cat: ['Catálogo', 'Aplique', 'Diseño nuevo'].includes(bordado?.cat) ? bordado.cat : 'Catálogo',
      ancho: bordado?.ancho === '' || bordado?.ancho == null ? '' : Number(bordado.ancho),
      alto: bordado?.alto === '' || bordado?.alto == null ? '' : Number(bordado.alto),
      hilos: texto(bordado?.hilos, 120),
      precio: entero(bordado?.precio),
      nota: texto(bordado?.nota, 400),
      imgs: Array.isArray(bordado?.imgs) ? bordado.imgs : [],
    })),
  };
}

function itemsDesdeCotizacion(cotizacion) {
  return (cotizacion?.items || []).map(item => itemNormalizado({
    ...item,
    cant: item.cantidad ?? item.cant,
    nota: [item.observaciones, item.talle && `Talles: ${item.talle}`].filter(Boolean).join('. '),
    bs: item.lineas,
  }));
}

function bordadoHueco(precio) {
  return {
    zona: 'Otra',
    zonaOtra: '',
    cat: 'Catálogo',
    ancho: '',
    alto: '',
    hilos: '',
    precio: entero(precio),
    nota: '',
    imgs: [],
  };
}

function subtotal(items) {
  return items.reduce((suma, item) => suma + item.cant * item.bs.reduce((parcial, bordado) => parcial + entero(bordado.precio), 0), 0);
}

function ajustarAlTotal(items, pedido) {
  if (!items.length) return items;
  const objetivo = Math.max(0, entero(pedido?.total) - entero(pedido?.matriz));
  const actual = subtotal(items);
  if (actual === objetivo) return items;
  const ultimo = items[items.length - 1];
  const bordado = ultimo.bs[ultimo.bs.length - 1];
  if (!bordado) return items;
  const sinUltimo = actual - ultimo.cant * entero(bordado.precio);
  const resto = Math.max(0, objetivo - sinUltimo);
  bordado.precio = ultimo.cant > 0 ? Math.round(resto / ultimo.cant) : resto;
  return items;
}

function completarBordadosFaltantes(items, pedido) {
  const reparados = items.map(item => ({ ...item, bs: [...(item.bs || [])] }));
  const faltan = reparados.filter(item => !item.bs.length);
  if (!faltan.length) return reparados;
  const cubierto = subtotal(reparados);
  const objetivo = Math.max(0, entero(pedido?.total) - entero(pedido?.matriz));
  let resto = Math.max(0, objetivo - cubierto);
  faltan.forEach((item, indice) => {
    const parte = indice === faltan.length - 1 ? resto : Math.floor(resto / (faltan.length - indice));
    const precio = item.cant > 0 ? Math.round(parte / item.cant) : parte;
    item.bs = [bordadoHueco(precio)];
    resto = Math.max(0, resto - item.cant * precio);
  });
  return reparados;
}

export function repararItems(pedido, cotizacion) {
  let items = itemsDe(pedido).map(itemNormalizado);
  if (!items.length && cotizacion) items = itemsDesdeCotizacion(cotizacion);
  if (!items.length) {
    items = [itemNormalizado({
      prenda: 'Otra',
      prendaOtra: 'Sin detalle',
      cant: 1,
      bs: [bordadoHueco(Math.max(0, entero(pedido?.total) - entero(pedido?.matriz)))],
    })];
  }
  items = completarBordadosFaltantes(items, pedido);
  return ajustarAlTotal(items, pedido);
}

export function fusionarItems(entrantes, reparados) {
  if (!entrantes.length) return reparados;
  return entrantes.map((item, indice) => {
    const base = itemNormalizado(item);
    if (base.bs.length) return base;
    const respaldo = reparados[indice] || reparados[0];
    return { ...base, bs: respaldo?.bs?.length ? respaldo.bs : [bordadoHueco(0)] };
  });
}

export async function completarCuerpoPedido(store, cuerpo) {
  const id = cuerpo?.id == null || cuerpo.id === '' ? null : Math.trunc(Number(cuerpo.id));
  const entrantes = itemsDe(cuerpo).map(itemNormalizado);
  // Las fotos del pedido previo solo hacen falta si hay que reconstruir ítems y el PUT trae imágenes.
  const necesitaFotos = cuerpo?.imagenesCargadas === true && itemsIncompletos(entrantes);
  const previo = Number.isInteger(id) && id > 0 ? await store.obtenerPedido(id, necesitaFotos) : null;
  const cotizacionNumero = cuerpo?.cotizacion || previo?.cotizacion || null;
  const cotizacion = cotizacionNumero ? await store.obtenerCotizacion(cotizacionNumero) : null;
  if (!previo) return { ...cuerpo, items: entrantes };
  const reparados = repararItems({ ...previo, total: cuerpo?.total ?? previo.total, matriz: cuerpo?.matriz ?? previo.matriz }, cotizacion);
  const items = itemsUtilizables(entrantes) ? entrantes : fusionarItems(entrantes, reparados);
  return {
    ...cuerpo,
    items: itemsUtilizables(items) ? items : reparados,
    total: cuerpo?.total ?? previo.total,
    matriz: cuerpo?.matriz ?? previo.matriz,
  };
}

export async function repararPedidoLeido(store, pedido) {
  if (!pedido || !itemsIncompletos(pedido.items)) return pedido;
  const cotizacion = pedido.cotizacion ? await store.obtenerCotizacion(pedido.cotizacion) : null;
  return { ...pedido, items: repararItems(pedido, cotizacion) };
}
