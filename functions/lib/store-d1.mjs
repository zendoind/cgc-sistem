import { centavosAPesos, hoyTucuman, pesosACentavos } from './dinero.mjs';

const DIAS_ARCHIVO = 14;
const TAMANO_IN = 80;
const LIMITE_JSON_FOTOS = 900_000;
const REINTENTOS_D1 = 2;

function fallar(mensaje, status = 500) {
  const error = new Error(mensaje);
  error.status = status;
  throw error;
}

function detalleError(error) {
  return error?.message || String(error);
}

function esTransitorio(error) {
  return /Network connection lost|network connection|SQLITE_BUSY|database is locked|D1_ERROR: Network|overloaded|timed out|timeout/i.test(detalleError(error));
}

function esDemasiadoGrande(error) {
  return /too big|SQLITE_TOOBIG|string or blob too big|statement too long|payload too large|too large/i.test(detalleError(error));
}

function traducir(error, accion) {
  const detalle = detalleError(error);
  console.error(accion, detalle);
  if (esDemasiadoGrande(error)) {
    fallar('Las fotos del pedido son demasiado pesadas para guardarlas. Sacá alguna imagen e intentá de nuevo.', 413);
  }
  fallar(`No se pudo ${accion}: ${detalle}`);
}

function esperar(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function conReintento(ejecutar, reintentar) {
  let ultimo;
  const tope = reintentar ? REINTENTOS_D1 : 0;
  for (let intento = 0; intento <= tope; intento += 1) {
    try {
      return await ejecutar();
    } catch (error) {
      ultimo = error;
      if (!reintentar || !esTransitorio(error) || intento === tope) throw error;
      await esperar(40 * (intento + 1));
    }
  }
  throw ultimo;
}

function exigirFotosLivianas(texto, donde) {
  if (String(texto || '').length > LIMITE_JSON_FOTOS) {
    fallar(`Las fotos de ${donde} son demasiado pesadas para guardarlas. Sacá alguna imagen e intentá de nuevo.`, 413);
  }
}

function exigirFotosPedido(items, mockups) {
  exigirFotosLivianas(JSON.stringify(mockups ?? []), 'los mockups');
  for (const item of items || []) {
    for (const bordado of item.bs || []) {
      exigirFotosLivianas(JSON.stringify(bordado.imgs ?? []), 'un bordado');
    }
  }
}

function jsonParse(valor, fallback) {
  if (valor == null || valor === '') return fallback;
  if (typeof valor !== 'string') return valor;
  try {
    return JSON.parse(valor);
  } catch {
    return fallback;
  }
}

function jsonTexto(valor, fallback) {
  return JSON.stringify(valor ?? fallback);
}

function boolUi(valor) {
  return valor === true || valor === 1 || valor === '1';
}

function boolDb(valor) {
  return valor ? 1 : 0;
}

function medida(valor) {
  if (valor === '' || valor == null) return null;
  const numero = Number(valor);
  return Number.isFinite(numero) ? numero : null;
}

function imagenesArchivadas(fecha) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || '')) return false;
  const [anio, mes, dia] = fecha.split('-').map(Number);
  const [hoyAnio, hoyMes, hoyDia] = hoyTucuman().split('-').map(Number);
  const dias = Math.round((Date.UTC(hoyAnio, hoyMes - 1, hoyDia) - Date.UTC(anio, mes - 1, dia)) / 86400000);
  return dias > DIAS_ARCHIVO;
}

function pedidoUi(fila, conImagenes = true) {
  return {
    id: fila.numero,
    fecha: fila.fecha,
    cliente: fila.cliente?.nombre || '',
    tel: fila.cliente?.telefono || '',
    canal: fila.canal,
    est: fila.estacionalidad || '',
    rubro: fila.rubro || '',
    mockups: conImagenes ? (fila.mockups || []) : [],
    imagenesCargadas: conImagenes,
    imagenesArchivadas: imagenesArchivadas(fila.fecha),
    ...(Object.prototype.hasOwnProperty.call(fila, 'miniatura') ? { miniatura: fila.miniatura } : {}),
    contacto: fila.contacto || '',
    entrega: fila.entrega || '',
    fsena: fila.fecha_sena || '',
    items: [...(fila.prendas || [])].sort((a, b) => a.orden - b.orden).map(prenda => ({
      prenda: prenda.prenda,
      prendaOtra: prenda.prenda_otra || '',
      marca: prenda.marca || '',
      color: prenda.color || '',
      colorModo: prenda.color_modo || 'A elección',
      tipoServicio: prenda.tipo_servicio || 'tercero',
      cant: prenda.cantidad,
      nota: prenda.nota || '',
      grilla: prenda.grilla || [],
      bs: [...(prenda.bordados || [])].sort((a, b) => a.orden - b.orden).map(bordado => ({
        zona: bordado.zona,
        zonaOtra: bordado.zona_otra || '',
        cat: bordado.categoria,
        ancho: bordado.ancho_cm ?? '',
        alto: bordado.alto_cm ?? '',
        hilos: bordado.hilos || '',
        precio: centavosAPesos(bordado.precio_centavos),
        nota: bordado.nota || '',
        imgs: conImagenes ? (bordado.imagenes || []) : [],
      })),
    })),
    matriz: centavosAPesos(fila.matriz_centavos),
    sena: centavosAPesos(fila.sena_centavos),
    costo: centavosAPesos(fila.costo_centavos),
    abonado: centavosAPesos(fila.abonado_centavos),
    total: centavosAPesos(fila.total_centavos),
    notas: fila.notas || '',
    estado: fila.estado,
    prev: fila.estado_previo || '',
    motivo: fila.motivo_cancelacion || '',
    fentregado: fila.fecha_entregado || '',
    fcanc: fila.fecha_cancelado || '',
    puntadas: fila.puntadas || 0,
    pago: fila.pago,
    cobrado: fila.pago === 'pagado',
    cotizacion: fila.cotizacion?.numero || null,
    medioPago: fila.medio_pago || '',
    medioPagoFinal: fila.medio_pago_final || '',
    publicacion: fila.publicacion_marketplace || '',
    anuncio: fila.anuncio || '',
  };
}

function cotizacionUi(fila) {
  const pedido = Array.isArray(fila.pedido) ? fila.pedido[0] : fila.pedido;
  return {
    numero: fila.numero,
    solicitud: fila.solicitud,
    fecha: fila.fecha,
    cliente: fila.cliente?.nombre || '',
    telefono: fila.cliente?.telefono || '',
    whatsapp: fila.whatsapp || '',
    mail: fila.mail || '',
    datos: fila.datos_cliente || '',
    costoEstimado: fila.costo_estimado_centavos == null ? null : centavosAPesos(fila.costo_estimado_centavos),
    matriz: centavosAPesos(fila.matriz_centavos),
    total: centavosAPesos(fila.total_centavos),
    estado: fila.estado,
    pedidoNumero: pedido?.numero ?? null,
    items: [...(fila.prendas || [])].sort((a, b) => a.orden - b.orden).map(prenda => ({
      tipoServicio: prenda.tipo_servicio,
      prenda: prenda.prenda,
      cantidad: prenda.cantidad,
      color: prenda.color || '',
      talle: prenda.talle || '',
      observaciones: prenda.observaciones || '',
      seguro: centavosAPesos(prenda.seguro_centavos),
      lineas: [...(prenda.lineas || [])].sort((a, b) => a.orden - b.orden).map(linea => ({
        ubicacion: linea.ubicacion || '',
        tamano: linea.tamano_cm == null ? null : Number(linea.tamano_cm),
        cantidad: linea.cantidad,
        precio: centavosAPesos(linea.precio_centavos),
        incluyePrenda: boolUi(linea.incluye_prenda),
        descripcion: linea.descripcion || '',
      })),
    })),
  };
}

function agrupar(filas, clave) {
  const mapa = new Map();
  for (const fila of filas) {
    const id = fila[clave];
    if (!mapa.has(id)) mapa.set(id, []);
    mapa.get(id).push(fila);
  }
  return mapa;
}

export function createD1Store(db) {
  if (!db?.prepare) fallar('Falta el binding D1 (DB).');

  async function all(sql, params, accion) {
    try {
      const resultado = await conReintento(
        () => db.prepare(sql).bind(...params).all(),
        true,
      );
      return resultado.results || [];
    } catch (error) {
      traducir(error, accion);
    }
  }

  async function first(sql, params, accion) {
    const lectura = /^\s*SELECT\b/i.test(sql);
    try {
      return await conReintento(
        () => db.prepare(sql).bind(...params).first(),
        lectura,
      );
    } catch (error) {
      traducir(error, accion);
    }
  }

  async function run(sql, params, accion) {
    try {
      return await db.prepare(sql).bind(...params).run();
    } catch (error) {
      traducir(error, accion);
    }
  }

  async function allPorIds(sqlAntesDelIn, ids, accion) {
    const unicos = [...new Set((ids || []).filter(id => id != null))];
    if (!unicos.length) return [];
    const filas = [];
    for (let i = 0; i < unicos.length; i += TAMANO_IN) {
      const trozo = unicos.slice(i, i + TAMANO_IN);
      filas.push(...await all(
        `${sqlAntesDelIn} IN (${trozo.map(() => '?').join(',')})`,
        trozo,
        accion,
      ));
    }
    return filas;
  }

  async function batch(armar, accion) {
    try {
      return await conReintento(async () => {
        const statements = armar();
        if (!statements.length) return [];
        if (typeof db.batch === 'function') return db.batch(statements);
        const resultados = [];
        for (const stmt of statements) resultados.push(await stmt.run());
        return resultados;
      }, true);
    } catch (error) {
      traducir(error, accion);
    }
  }

  async function tomarNumero(cual) {
    if (cual !== 'cotizacion' && cual !== 'pedido') fallar('secuencia desconocida', 400);
    const fila = await first(
      'UPDATE secuencias SET valor = valor + 1 WHERE nombre = ? RETURNING valor',
      [cual],
      'numerar',
    );
    if (!fila) fallar('secuencia desconocida', 400);
    return fila.valor;
  }

  async function asegurarSecuencia(cual, minimo) {
    if (cual !== 'cotizacion' && cual !== 'pedido') fallar('secuencia desconocida', 400);
    await run(
      'UPDATE secuencias SET valor = max(valor, ?) WHERE nombre = ?',
      [minimo, cual],
      'actualizar la numeración',
    );
  }

  async function clienteId(nombre, telefono, datosCliente, extra = {}) {
    const limpio = nombre.trim();
    if (!limpio) return null;
    const tel = telefono.trim();
    const existente = await first(
      'SELECT id, datos FROM clientes WHERE nombre_clave = ? AND telefono = ?',
      [limpio.toLowerCase(), tel],
      'buscar el cliente',
    );
    const contacto = {
      ...(datosCliente ? { datos: datosCliente } : {}),
      ...(extra.whatsapp ? { whatsapp: extra.whatsapp } : {}),
      ...(extra.mail ? { mail: extra.mail } : {}),
    };
    if (existente) {
      if (contacto.datos && contacto.datos === existente.datos) delete contacto.datos;
      const claves = Object.keys(contacto);
      if (claves.length) {
        const sets = claves.map(clave => `${clave} = ?`).join(', ');
        await run(
          `UPDATE clientes SET ${sets} WHERE id = ?`,
          [...claves.map(clave => contacto[clave]), existente.id],
          'actualizar el cliente',
        );
      }
      return existente.id;
    }
    const creado = await first(
      `INSERT INTO clientes (nombre, telefono, datos, whatsapp, mail)
       VALUES (?, ?, ?, ?, ?) RETURNING id`,
      [limpio, tel, datosCliente || '', extra.whatsapp || '', extra.mail || ''],
      'crear el cliente',
    );
    return creado.id;
  }

  async function idPedido(numero) {
    return first(
      'SELECT id, cotizacion_id FROM pedidos WHERE numero = ?',
      [numero],
      'buscar el pedido',
    );
  }

  async function idCotizacion(numero) {
    if (!numero) return null;
    return first(
      'SELECT id, numero, estado FROM cotizaciones WHERE numero = ?',
      [numero],
      'buscar la cotización',
    );
  }

  async function exigirCotizacionLibre(cotizacion, numeroPedido) {
    if (!cotizacion) return;
    const ocupada = await first(
      'SELECT numero FROM pedidos WHERE cotizacion_id = ?',
      [cotizacion.id],
      'revisar la cotización',
    );
    if (ocupada && ocupada.numero !== numeroPedido) {
      fallar(`La cotización N° ${cotizacion.numero} ya está vinculada al pedido N° ${ocupada.numero}.`, 409);
    }
  }

  function aclararCotizacionDuplicada(error, cotizacion) {
    const texto = String(error?.message || '');
    if (error?.status === 409) return error;
    if (/pedidos_cotizacion_unica|UNIQUE constraint failed: pedidos.cotizacion_id/i.test(texto)) {
      const claro = new Error(`La cotización N° ${cotizacion?.numero ?? ''} ya está vinculada a otro pedido.`);
      claro.status = 409;
      return claro;
    }
    return error;
  }

  async function deshacerPedidoNuevo(id, cotizacionId) {
    if (!id) return;
    if (cotizacionId) {
      await run('UPDATE cotizaciones SET estado = ? WHERE id = ?', ['emitida', cotizacionId], 'reabrir la cotización');
    }
    await run('DELETE FROM pedidos WHERE id = ?', [id], 'deshacer el pedido');
  }

  function sentenciasPrendasPedido(pedidoId, items) {
    const statements = [
      db.prepare('DELETE FROM pedido_prendas WHERE pedido_id = ?').bind(pedidoId),
    ];
    for (const [orden, item] of items.entries()) {
      statements.push(db.prepare(
        `INSERT INTO pedido_prendas (
          pedido_id, orden, prenda, prenda_otra, marca, color, color_modo,
          tipo_servicio, cantidad, nota, grilla
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        pedidoId,
        orden,
        item.prenda,
        item.prendaOtra || '',
        item.marca || '',
        item.color || '',
        item.colorModo || 'A elección',
        item.tipoServicio || 'tercero',
        item.cant,
        item.nota || '',
        jsonTexto(item.grilla, []),
      ));
      for (const [indice, bordado] of (item.bs || []).entries()) {
        statements.push(db.prepare(
          `INSERT INTO pedido_bordados (
            prenda_id, orden, zona, zona_otra, categoria, ancho_cm, alto_cm,
            hilos, precio_centavos, nota, imagenes
          )
          SELECT id, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
            FROM pedido_prendas
           WHERE pedido_id = ? AND orden = ?`,
        ).bind(
          indice,
          bordado.zona,
          bordado.zonaOtra || '',
          bordado.cat || 'Catálogo',
          medida(bordado.ancho),
          medida(bordado.alto),
          bordado.hilos || '',
          pesosACentavos(bordado.precio),
          bordado.nota || '',
          jsonTexto(bordado.imgs, []),
          pedidoId,
          orden,
        ));
      }
    }
    return statements;
  }

  async function respaldarPrendasPedido(pedidoId) {
    const prendas = await all(
      `SELECT id, orden, prenda, prenda_otra, marca, color, color_modo,
              tipo_servicio, cantidad, nota, grilla
         FROM pedido_prendas WHERE pedido_id = ? ORDER BY orden`,
      [pedidoId],
      'respaldar las prendas del pedido',
    );
    const bordados = await allPorIds(
      `SELECT prenda_id, orden, zona, zona_otra, categoria, ancho_cm, alto_cm,
              hilos, precio_centavos, nota, imagenes
         FROM pedido_bordados WHERE prenda_id`,
      prendas.map(prenda => prenda.id),
      'respaldar los bordados',
    );
    const porPrenda = agrupar(bordados, 'prenda_id');
    return prendas.map(prenda => ({ ...prenda, bordados: porPrenda.get(prenda.id) || [] }));
  }

  async function restaurarPrendasPedido(pedidoId, respaldo) {
    await run('DELETE FROM pedido_prendas WHERE pedido_id = ?', [pedidoId], 'restaurar las prendas del pedido');
    for (const prenda of respaldo) {
      const creada = await first(
        `INSERT INTO pedido_prendas (
          pedido_id, orden, prenda, prenda_otra, marca, color, color_modo,
          tipo_servicio, cantidad, nota, grilla
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
        [
          pedidoId, prenda.orden, prenda.prenda, prenda.prenda_otra, prenda.marca, prenda.color,
          prenda.color_modo, prenda.tipo_servicio, prenda.cantidad, prenda.nota, prenda.grilla,
        ],
        'restaurar una prenda del pedido',
      );
      for (const bordado of prenda.bordados) {
        await run(
          `INSERT INTO pedido_bordados (
            prenda_id, orden, zona, zona_otra, categoria, ancho_cm, alto_cm,
            hilos, precio_centavos, nota, imagenes
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            creada.id, bordado.orden, bordado.zona, bordado.zona_otra, bordado.categoria,
            bordado.ancho_cm, bordado.alto_cm, bordado.hilos, bordado.precio_centavos,
            bordado.nota, bordado.imagenes,
          ],
          'restaurar los bordados',
        );
      }
    }
  }

  async function guardarPrendasPedido(pedidoId, items) {
    exigirFotosPedido(items, []);
    if (typeof db.batch === 'function') {
      await batch(() => sentenciasPrendasPedido(pedidoId, items), 'guardar las prendas y bordados');
      return;
    }
    const respaldo = await respaldarPrendasPedido(pedidoId);
    try {
      await batch(() => sentenciasPrendasPedido(pedidoId, items), 'guardar las prendas y bordados');
    } catch (error) {
      try {
        await restaurarPrendasPedido(pedidoId, respaldo);
      } catch (restaurarError) {
        console.error('restaurar las prendas del pedido', detalleError(restaurarError));
      }
      throw error;
    }
  }

  // Si el pedido ya existe pero le faltan prendas o bordados, se completan sin borrar las fotos guardadas.
  async function completarPrendasSiFaltan(pedidoId, items) {
    if (!Array.isArray(items) || !items.length) return;
    const prendas = await all(
      'SELECT id, orden FROM pedido_prendas WHERE pedido_id = ? ORDER BY orden',
      [pedidoId],
      'revisar las prendas del pedido',
    );
    if (!prendas.length) {
      await guardarPrendasPedido(pedidoId, items);
      return;
    }
    for (const prenda of prendas) {
      const existente = await first(
        'SELECT id FROM pedido_bordados WHERE prenda_id = ? LIMIT 1',
        [prenda.id],
        'revisar los bordados',
      );
      if (existente) continue;
      const item = items[prenda.orden] || items[0];
      for (const [indice, bordado] of (item?.bs || []).entries()) {
        await run(
          `INSERT INTO pedido_bordados (
            prenda_id, orden, zona, zona_otra, categoria, ancho_cm, alto_cm,
            hilos, precio_centavos, nota, imagenes
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            prenda.id,
            indice,
            bordado.zona,
            bordado.zonaOtra || '',
            bordado.cat || 'Catálogo',
            medida(bordado.ancho),
            medida(bordado.alto),
            bordado.hilos || '',
            pesosACentavos(bordado.precio),
            bordado.nota || '',
            jsonTexto(bordado.imgs, []),
          ],
          'completar los bordados faltantes',
        );
      }
    }
  }

  async function guardarPrendasCotizacion(cotizacionId, items) {
    await run('DELETE FROM cotizacion_prendas WHERE cotizacion_id = ?', [cotizacionId], 'actualizar las prendas de la cotización');
    for (const [orden, item] of items.entries()) {
      const prenda = await first(
        `INSERT INTO cotizacion_prendas (
          cotizacion_id, orden, tipo_servicio, prenda, cantidad, color, talle,
          observaciones, seguro_centavos
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
        [
          cotizacionId,
          orden,
          item.tipoServicio,
          item.prenda,
          item.cantidad,
          item.color || '',
          item.talle || '',
          item.observaciones || '',
          pesosACentavos(item.seguro),
        ],
        'guardar una prenda de la cotización',
      );
      for (const [indice, linea] of (item.lineas || []).entries()) {
        await run(
          `INSERT INTO cotizacion_lineas (
            prenda_id, orden, ubicacion, tamano_cm, cantidad, precio_centavos,
            incluye_prenda, descripcion
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            prenda.id,
            indice,
            linea.ubicacion || '',
            linea.tamano || null,
            linea.cantidad,
            pesosACentavos(linea.precio),
            boolDb(linea.incluyePrenda),
            linea.descripcion || '',
          ],
          'guardar las líneas de la cotización',
        );
      }
    }
  }

  async function armarPedidos(filas, conImagenes) {
    if (!filas.length) return [];
    const ids = filas.map(fila => fila.id);
    const prendas = await allPorIds(
      `SELECT id, pedido_id, orden, prenda, prenda_otra, marca, color, color_modo,
              tipo_servicio, cantidad, nota, grilla
         FROM pedido_prendas WHERE pedido_id`,
      ids,
      'leer las prendas del pedido',
    );
    const imagenes = conImagenes ? ', imagenes' : '';
    const bordados = await allPorIds(
      `SELECT prenda_id, orden, zona, zona_otra, categoria, ancho_cm, alto_cm,
              hilos, precio_centavos, nota${imagenes}
         FROM pedido_bordados WHERE prenda_id`,
      prendas.map(prenda => prenda.id),
      'leer los bordados',
    );
    const bordadosPorPrenda = agrupar(bordados, 'prenda_id');
    const prendasPorPedido = agrupar(
      prendas.map(prenda => ({
        ...prenda,
        grilla: jsonParse(prenda.grilla, []),
        bordados: (bordadosPorPrenda.get(prenda.id) || []).map(bordado => ({
          ...bordado,
          imagenes: conImagenes ? jsonParse(bordado.imagenes, []) : [],
        })),
      })),
      'pedido_id',
    );
    return filas.map(fila => pedidoUi({
      ...fila,
      mockups: conImagenes ? jsonParse(fila.mockups, []) : [],
      cliente: { nombre: fila.cliente_nombre, telefono: fila.cliente_telefono },
      cotizacion: fila.cotizacion_numero ? { numero: fila.cotizacion_numero } : null,
      prendas: prendasPorPedido.get(fila.id) || [],
    }, conImagenes));
  }

  async function armarCotizaciones(filas) {
    if (!filas.length) return [];
    const ids = filas.map(fila => fila.id);
    const prendas = await allPorIds(
      `SELECT id, cotizacion_id, orden, tipo_servicio, prenda, cantidad, color, talle,
              observaciones, seguro_centavos
         FROM cotizacion_prendas WHERE cotizacion_id`,
      ids,
      'leer las prendas de la cotización',
    );
    const lineas = await allPorIds(
      `SELECT prenda_id, orden, ubicacion, tamano_cm, cantidad, precio_centavos,
              incluye_prenda, descripcion
         FROM cotizacion_lineas WHERE prenda_id`,
      prendas.map(prenda => prenda.id),
      'leer las líneas de la cotización',
    );
    const lineasPorPrenda = agrupar(lineas, 'prenda_id');
    const prendasPorCotizacion = agrupar(
      prendas.map(prenda => ({
        ...prenda,
        lineas: lineasPorPrenda.get(prenda.id) || [],
      })),
      'cotizacion_id',
    );
    return filas.map(fila => cotizacionUi({
      ...fila,
      cliente: fila.cliente_nombre
        ? { nombre: fila.cliente_nombre, telefono: fila.cliente_telefono }
        : null,
      pedido: fila.pedido_numero ? { numero: fila.pedido_numero } : null,
      prendas: prendasPorCotizacion.get(fila.id) || [],
    }));
  }

  const SELECT_PEDIDO = `
    SELECT p.id, p.numero, p.fecha, p.canal, p.medio_pago, p.medio_pago_final,
           p.publicacion_marketplace, p.anuncio, p.estacionalidad, p.rubro, p.contacto,
           p.entrega, p.fecha_sena, p.fecha_entregado, p.fecha_cancelado, p.estado,
           p.estado_previo, p.motivo_cancelacion, p.matriz_centavos, p.sena_centavos,
           p.costo_centavos, p.abonado_centavos, p.total_centavos, p.pago, p.notas,
           p.puntadas,
           c.nombre AS cliente_nombre, c.telefono AS cliente_telefono,
           k.numero AS cotizacion_numero
      FROM pedidos p
      JOIN clientes c ON c.id = p.cliente_id
      LEFT JOIN cotizaciones k ON k.id = p.cotizacion_id
  `;

  const SELECT_PEDIDO_CON_IMAGENES = `
    SELECT p.id, p.numero, p.fecha, p.canal, p.medio_pago, p.medio_pago_final,
           p.publicacion_marketplace, p.anuncio, p.estacionalidad, p.rubro, p.contacto,
           p.entrega, p.fecha_sena, p.fecha_entregado, p.fecha_cancelado, p.estado,
           p.estado_previo, p.motivo_cancelacion, p.matriz_centavos, p.sena_centavos,
           p.costo_centavos, p.abonado_centavos, p.total_centavos, p.pago, p.notas,
           p.puntadas, p.mockups, p.miniatura,
           c.nombre AS cliente_nombre, c.telefono AS cliente_telefono,
           k.numero AS cotizacion_numero
      FROM pedidos p
      JOIN clientes c ON c.id = p.cliente_id
      LEFT JOIN cotizaciones k ON k.id = p.cotizacion_id
  `;

  const SELECT_COTIZACION = `
    SELECT k.id, k.numero, k.solicitud, k.fecha, k.whatsapp, k.mail, k.datos_cliente,
           k.costo_estimado_centavos, k.matriz_centavos, k.total_centavos, k.estado,
           c.nombre AS cliente_nombre, c.telefono AS cliente_telefono,
           p.numero AS pedido_numero
      FROM cotizaciones k
      LEFT JOIN clientes c ON c.id = k.cliente_id
      LEFT JOIN pedidos p ON p.cotizacion_id = k.id
  `;

  async function leerPedido(numero, conImagenes = true) {
    const sql = conImagenes ? SELECT_PEDIDO_CON_IMAGENES : SELECT_PEDIDO;
    const fila = await first(`${sql} WHERE p.numero = ?`, [numero], 'leer el pedido');
    if (!fila) return null;
    const [pedido] = await armarPedidos([fila], conImagenes);
    return pedido;
  }

  async function leerCotizacion(numero) {
    const fila = await first(`${SELECT_COTIZACION} WHERE k.numero = ?`, [numero], 'leer la cotización');
    if (!fila) return null;
    const [cotizacion] = await armarCotizaciones([fila]);
    return cotizacion;
  }

  async function leerCotizacionPorSolicitud(solicitud) {
    const fila = await first(`${SELECT_COTIZACION} WHERE k.solicitud = ?`, [solicitud], 'leer la cotización');
    if (!fila) return null;
    const [cotizacion] = await armarCotizaciones([fila]);
    return cotizacion;
  }

  return {
    async listar() {
      const [pedidos, cotizaciones, zonas, costos, config, gastos] = await Promise.all([
        all(`${SELECT_PEDIDO} ORDER BY p.numero DESC`, [], 'leer los pedidos'),
        all(`${SELECT_COTIZACION} ORDER BY k.numero DESC`, [], 'leer las cotizaciones'),
        all('SELECT orden, nombre, ancho_max_cm, alto_max_cm FROM zonas ORDER BY orden', [], 'leer las zonas'),
        all(
          'SELECT anio, mes, orden, concepto, monto_centavos, es_depreciacion, ipc_trimestral FROM costos_fijos ORDER BY orden',
          [],
          'leer los costos',
        ),
        first("SELECT valor FROM configuracion WHERE clave = 'panel'", [], 'leer la configuración'),
        all(
          `SELECT g.id, g.fecha, g.tipo, g.concepto, g.monto_centavos, g.notas, p.numero AS pedido_numero
             FROM gastos g LEFT JOIN pedidos p ON p.id = g.pedido_id
             ORDER BY g.fecha DESC`,
          [],
          'leer los gastos',
        ),
      ]);
      const mapa = {};
      for (const fila of costos) {
        const clave = `${fila.anio}-${String(fila.mes).padStart(2, '0')}`;
        (mapa[clave] ||= []).push({
          n: fila.concepto,
          m: centavosAPesos(fila.monto_centavos),
          nc: boolUi(fila.es_depreciacion) ? 1 : 0,
          ipc: boolUi(fila.ipc_trimestral) ? 1 : 0,
        });
      }
      return {
        pedidos: await armarPedidos(pedidos, false),
        cotizaciones: await armarCotizaciones(cotizaciones),
        zonas: zonas.map(zona => ({
          n: zona.nombre,
          ...(zona.ancho_max_cm ? { mw: Number(zona.ancho_max_cm) } : {}),
          ...(zona.alto_max_cm ? { mh: Number(zona.alto_max_cm) } : {}),
        })),
        costos: mapa,
        config: jsonParse(config?.valor, { mm: 30 }),
        gastos: gastos.map(gasto => ({
          id: gasto.id,
          fecha: gasto.fecha,
          tipo: gasto.tipo,
          concepto: gasto.concepto,
          monto: centavosAPesos(gasto.monto_centavos),
          pedido: gasto.pedido_numero || null,
          notas: gasto.notas || '',
        })),
      };
    },
    async obtenerPedido(numero, conImagenes = true) {
      return leerPedido(numero, conImagenes);
    },
    async listarMiniaturas({ enCurso = false } = {}) {
      const filtro = enCurso ? ` WHERE p.estado NOT IN ('Entregado')` : '';
      const filas = await all(
        `SELECT p.numero AS id, p.miniatura FROM pedidos p${filtro} ORDER BY p.numero`,
        [],
        'leer las miniaturas',
      );
      return filas.map(fila => ({ id: fila.id, miniatura: fila.miniatura == null ? null : fila.miniatura }));
    },
    async guardarMiniatura(numero, miniatura) {
      const interno = await idPedido(numero);
      if (!interno) return null;
      await run(
        'UPDATE pedidos SET miniatura = ? WHERE id = ?',
        [miniatura, interno.id],
        'guardar la miniatura',
      );
      return { id: numero, miniatura };
    },
    async guardarPedido(pedido) {
      const cliente = await clienteId(pedido.cliente, pedido.tel || '', '');
      const cotizacion = await idCotizacion(pedido.cotizacion);
      if (pedido.cotizacion && !cotizacion) {
        fallar(`No existe la cotización N° ${pedido.cotizacion}.`, 404);
      }
      await exigirCotizacionLibre(cotizacion, pedido.id);
      const fila = {
        cliente_id: cliente,
        cotizacion_id: cotizacion?.id || null,
        fecha: pedido.fecha,
        canal: pedido.canal,
        estacionalidad: pedido.est || '',
        rubro: pedido.rubro || '',
        contacto: pedido.contacto || null,
        entrega: pedido.entrega || null,
        fecha_sena: pedido.fsena || null,
        fecha_entregado: pedido.fentregado || null,
        fecha_cancelado: pedido.fcanc || null,
        estado: pedido.estado,
        estado_previo: pedido.prev || null,
        motivo_cancelacion: pedido.motivo || '',
        matriz_centavos: pesosACentavos(pedido.matriz),
        sena_centavos: pesosACentavos(pedido.sena),
        costo_centavos: pesosACentavos(pedido.costo),
        abonado_centavos: pesosACentavos(pedido.abonado),
        total_centavos: pesosACentavos(pedido.total),
        pago: pedido.pago,
        notas: pedido.notas || '',
        puntadas: pedido.puntadas || 0,
        mockups: jsonTexto(pedido.mockups, []),
        miniatura: pedido.miniatura,
        medio_pago: pedido.medioPago || '',
        medio_pago_final: pedido.medioPagoFinal || '',
        publicacion_marketplace: pedido.publicacion || '',
        anuncio: pedido.anuncio || '',
      };
      let interno = pedido.id ? await idPedido(pedido.id) : null;
      // El listado manda imagenesCargadas=false: no hay que reescribir fotos. Si faltan prendas, sí se completan.
      const conservarImagenes = Boolean(interno) && pedido.imagenesCargadas === false;
      if (!conservarImagenes) exigirFotosPedido(pedido.items, pedido.mockups);
      if (pedido.miniatura != null && String(pedido.miniatura).length > 80_000) {
        fallar('La miniatura es demasiado pesada.', 413);
      }
      let creadoAhora = null;
      try {
        if (pedido.id && interno && interno.cotizacion_id && interno.cotizacion_id !== fila.cotizacion_id) {
          await run(
            'UPDATE cotizaciones SET estado = ? WHERE id = ?',
            ['emitida', interno.cotizacion_id],
            'soltar la cotización anterior',
          );
        }
        if (!interno && pedido.id) {
          const creado = await first(
            `INSERT INTO pedidos (
              numero, cliente_id, cotizacion_id, fecha, canal, estacionalidad, rubro,
              contacto, entrega, fecha_sena, fecha_entregado, fecha_cancelado, estado,
              estado_previo, motivo_cancelacion, matriz_centavos, sena_centavos,
              costo_centavos, abonado_centavos, total_centavos, pago, notas, puntadas,
              mockups, miniatura, medio_pago, medio_pago_final, publicacion_marketplace, anuncio
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            RETURNING id`,
            [
              pedido.id, fila.cliente_id, fila.cotizacion_id, fila.fecha, fila.canal,
              fila.estacionalidad, fila.rubro, fila.contacto, fila.entrega, fila.fecha_sena,
              fila.fecha_entregado, fila.fecha_cancelado, fila.estado, fila.estado_previo,
              fila.motivo_cancelacion, fila.matriz_centavos, fila.sena_centavos,
              fila.costo_centavos, fila.abonado_centavos, fila.total_centavos, fila.pago,
              fila.notas, fila.puntadas, fila.mockups, fila.miniatura ?? null, fila.medio_pago, fila.medio_pago_final,
              fila.publicacion_marketplace, fila.anuncio,
            ],
            'importar el pedido',
          );
          creadoAhora = creado.id;
          interno = { id: creado.id, cotizacion_id: fila.cotizacion_id };
          await asegurarSecuencia('pedido', pedido.id);
        } else if (!interno) {
          const numero = await tomarNumero('pedido');
          const creado = await first(
            `INSERT INTO pedidos (
              numero, cliente_id, cotizacion_id, fecha, canal, estacionalidad, rubro,
              contacto, entrega, fecha_sena, fecha_entregado, fecha_cancelado, estado,
              estado_previo, motivo_cancelacion, matriz_centavos, sena_centavos,
              costo_centavos, abonado_centavos, total_centavos, pago, notas, puntadas,
              mockups, miniatura, medio_pago, medio_pago_final, publicacion_marketplace, anuncio
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            RETURNING id, numero`,
            [
              numero, fila.cliente_id, fila.cotizacion_id, fila.fecha, fila.canal,
              fila.estacionalidad, fila.rubro, fila.contacto, fila.entrega, fila.fecha_sena,
              fila.fecha_entregado, fila.fecha_cancelado, fila.estado, fila.estado_previo,
              fila.motivo_cancelacion, fila.matriz_centavos, fila.sena_centavos,
              fila.costo_centavos, fila.abonado_centavos, fila.total_centavos, fila.pago,
              fila.notas, fila.puntadas, fila.mockups, fila.miniatura ?? null, fila.medio_pago, fila.medio_pago_final,
              fila.publicacion_marketplace, fila.anuncio,
            ],
            'crear el pedido',
          );
          creadoAhora = creado.id;
          interno = creado;
          pedido = { ...pedido, id: creado.numero };
        } else {
          const campos = [
            'cliente_id', 'cotizacion_id', 'fecha', 'canal', 'estacionalidad', 'rubro',
            'contacto', 'entrega', 'fecha_sena', 'fecha_entregado', 'fecha_cancelado',
            'estado', 'estado_previo', 'motivo_cancelacion', 'matriz_centavos',
            'sena_centavos', 'costo_centavos', 'abonado_centavos', 'total_centavos',
            'pago', 'notas', 'puntadas', 'medio_pago', 'medio_pago_final',
            'publicacion_marketplace', 'anuncio',
          ];
          if (!conservarImagenes) campos.push('mockups');
          if (!conservarImagenes && pedido.miniatura !== undefined) campos.push('miniatura');
          await run(
            `UPDATE pedidos SET ${campos.map(campo => `${campo} = ?`).join(', ')} WHERE id = ?`,
            [...campos.map(campo => (campo === 'miniatura' ? (fila.miniatura ?? null) : fila[campo])), interno.id],
            'actualizar el pedido',
          );
        }
        if (cotizacion) {
          const ocupada = await first(
            'SELECT numero FROM pedidos WHERE cotizacion_id = ? AND id <> ?',
            [cotizacion.id, interno.id],
            'revisar la cotización',
          );
          if (ocupada) {
            fallar(`La cotización N° ${cotizacion.numero} ya está vinculada al pedido N° ${ocupada.numero}.`, 409);
          }
          await run(
            'UPDATE cotizaciones SET estado = ? WHERE id = ?',
            ['convertida', cotizacion.id],
            'vincular la cotización',
          );
        }
        if (!conservarImagenes) await guardarPrendasPedido(interno.id, pedido.items);
        else await completarPrendasSiFaltan(interno.id, pedido.items);
        // Devolver las fotos evita que el navegador pise el pedido recién guardado con imgs vacías.
        return leerPedido(pedido.id, true);
      } catch (error) {
        if (creadoAhora) await deshacerPedidoNuevo(creadoAhora, cotizacion?.id || null);
        throw aclararCotizacionDuplicada(error, cotizacion);
      }
    },
    async borrarPedido(numero) {
      const interno = await idPedido(numero);
      if (!interno) return;
      if (interno.cotizacion_id) {
        await run(
          'UPDATE cotizaciones SET estado = ? WHERE id = ?',
          ['emitida', interno.cotizacion_id],
          'reabrir la cotización',
        );
      }
      await run('DELETE FROM pedidos WHERE id = ?', [interno.id], 'eliminar el pedido');
    },
    async guardarZonas(zonas) {
      await run('DELETE FROM zonas WHERE orden >= 0', [], 'reemplazar las zonas');
      for (const [orden, zona] of zonas.entries()) {
        await run(
          'INSERT INTO zonas (orden, nombre, ancho_max_cm, alto_max_cm) VALUES (?, ?, ?, ?)',
          [orden, zona.n, zona.mw || null, zona.mh || null],
          'guardar las zonas',
        );
      }
      return zonas;
    },
    async guardarCostos(costos) {
      await run('DELETE FROM costos_fijos WHERE id >= 1', [], 'reemplazar los costos');
      for (const [periodo, lista] of Object.entries(costos)) {
        const [anio, mes] = periodo.split('-').map(Number);
        for (const [orden, costo] of lista.entries()) {
          await run(
            `INSERT INTO costos_fijos (
              anio, mes, orden, concepto, monto_centavos, es_depreciacion, ipc_trimestral
            ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
              anio,
              mes,
              orden,
              costo.n || '',
              pesosACentavos(costo.m),
              boolDb(costo.nc),
              boolDb(costo.ipc),
            ],
            'guardar los costos',
          );
        }
      }
      return costos;
    },
    async guardarConfig(config) {
      await run(
        `INSERT INTO configuracion (clave, valor) VALUES ('panel', ?)
         ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor`,
        [jsonTexto({ mm: config.mm }, { mm: 30 })],
        'guardar la configuración',
      );
      return { mm: config.mm };
    },
    async obtenerCotizacion(numero) {
      return leerCotizacion(numero);
    },
    async crearCotizacion(cotizacion) {
      const previa = await leerCotizacionPorSolicitud(cotizacion.solicitud);
      if (previa) return previa;
      const numero = await tomarNumero('cotizacion');
      const cliente = await clienteId(
        cotizacion.cliente,
        cotizacion.telefono,
        cotizacion.datos,
        { whatsapp: cotizacion.whatsapp, mail: cotizacion.mail },
      );
      let creada;
      try {
        creada = await first(
          `INSERT INTO cotizaciones (
            numero, solicitud, cliente_id, fecha, datos_cliente, whatsapp, mail,
            costo_estimado_centavos, matriz_centavos, total_centavos, estado
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'emitida') RETURNING id`,
          [
            numero,
            cotizacion.solicitud,
            cliente,
            cotizacion.fecha,
            cotizacion.datos || '',
            cotizacion.whatsapp || '',
            cotizacion.mail || '',
            cotizacion.costoEstimado == null ? null : pesosACentavos(cotizacion.costoEstimado),
            pesosACentavos(cotizacion.matriz),
            pesosACentavos(cotizacion.total),
          ],
          'crear la cotización',
        );
      } catch (error) {
        if (/UNIQUE constraint failed: cotizaciones.solicitud/i.test(String(error?.message || ''))) {
          const repetida = await leerCotizacionPorSolicitud(cotizacion.solicitud);
          if (repetida) return repetida;
        }
        throw error;
      }
      try {
        await guardarPrendasCotizacion(creada.id, cotizacion.items);
      } catch (error) {
        await run('DELETE FROM cotizaciones WHERE id = ?', [creada.id], 'deshacer la cotización');
        throw error;
      }
      return leerCotizacion(numero);
    },
    async actualizarCotizacion(numero, cotizacion) {
      const actual = await first(
        'SELECT id, estado, solicitud, fecha FROM cotizaciones WHERE numero = ?',
        [numero],
        'buscar la cotización',
      );
      if (!actual) return null;
      const cliente = await clienteId(
        cotizacion.cliente,
        cotizacion.telefono,
        cotizacion.datos,
        { whatsapp: cotizacion.whatsapp, mail: cotizacion.mail },
      );
      if (actual.estado === 'convertida') {
        await run(
          `UPDATE cotizaciones
              SET cliente_id = ?, datos_cliente = ?, whatsapp = ?, mail = ?
            WHERE id = ?`,
          [cliente, cotizacion.datos || '', cotizacion.whatsapp || '', cotizacion.mail || '', actual.id],
          'actualizar la cotización',
        );
      } else {
        await run(
          `UPDATE cotizaciones
              SET cliente_id = ?, datos_cliente = ?, whatsapp = ?, mail = ?,
                  costo_estimado_centavos = ?, matriz_centavos = ?, total_centavos = ?
            WHERE id = ?`,
          [
            cliente,
            cotizacion.datos || '',
            cotizacion.whatsapp || '',
            cotizacion.mail || '',
            cotizacion.costoEstimado == null ? null : pesosACentavos(cotizacion.costoEstimado),
            pesosACentavos(cotizacion.matriz),
            pesosACentavos(cotizacion.total),
            actual.id,
          ],
          'actualizar la cotización',
        );
        await guardarPrendasCotizacion(actual.id, cotizacion.items);
      }
      return leerCotizacion(numero);
    },
    async crearGasto(gasto) {
      let pedidoId = null;
      if (gasto.pedido) {
        const pedido = await idPedido(gasto.pedido);
        pedidoId = pedido?.id || null;
      }
      const creado = await first(
        `INSERT INTO gastos (fecha, tipo, concepto, monto_centavos, pedido_id, notas)
         VALUES (?, ?, ?, ?, ?, ?) RETURNING id`,
        [
          gasto.fecha,
          gasto.tipo,
          gasto.concepto,
          pesosACentavos(gasto.monto),
          pedidoId,
          gasto.notas || '',
        ],
        'guardar el gasto',
      );
      return { ...gasto, id: creado.id };
    },
    async borrarGasto(id) {
      await run('DELETE FROM gastos WHERE id = ?', [id], 'eliminar el gasto');
    },
  };
}
