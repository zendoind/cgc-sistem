import { createClient } from '@supabase/supabase-js';
import { centavosAPesos, hoyTucuman, pesosACentavos } from './dinero.mjs';

const DIAS_ARCHIVO = 14;

const COLUMNAS_NUEVAS = ['medio_pago', 'medio_pago_final', 'publicacion_marketplace', 'anuncio', 'whatsapp', 'mail'];

function selectPedido(completo, conImagenes = true) {
  const cliente = completo ? 'nombre, telefono, whatsapp, mail' : 'nombre, telefono';
  const extras = completo ? 'medio_pago, medio_pago_final, publicacion_marketplace, anuncio,' : '';
  const mockups = conImagenes ? 'mockups,' : '';
  const imagenes = conImagenes ? ', imagenes' : '';
  return `
  id, numero, fecha, canal, ${extras} estacionalidad, rubro, contacto, entrega, fecha_sena,
  fecha_entregado, fecha_cancelado, estado, estado_previo, motivo_cancelacion,
  matriz_centavos, sena_centavos, costo_centavos, abonado_centavos, total_centavos,
  pago, notas, puntadas, ${mockups}
  cliente:clientes(${cliente}),
  cotizacion:cotizaciones(numero),
  prendas:pedido_prendas(
    orden, prenda, prenda_otra, marca, color, color_modo, tipo_servicio, cantidad, nota, grilla,
    bordados:pedido_bordados(
      orden, zona, zona_otra, categoria, ancho_cm, alto_cm, hilos, precio_centavos, nota${imagenes}
    )
  )
`;
}

function imagenesArchivadas(fecha) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || '')) return false;
  const [anio, mes, dia] = fecha.split('-').map(Number);
  const [hoyAnio, hoyMes, hoyDia] = hoyTucuman().split('-').map(Number);
  const dias = Math.round((Date.UTC(hoyAnio, hoyMes - 1, hoyDia) - Date.UTC(anio, mes - 1, dia)) / 86400000);
  return dias > DIAS_ARCHIVO;
}

function selectCotizacion(completo) {
  const cliente = completo ? 'nombre, telefono, whatsapp, mail' : 'nombre, telefono';
  const extras = completo ? 'whatsapp, mail,' : '';
  return `
  id, numero, solicitud, fecha, ${extras} datos_cliente, costo_estimado_centavos, matriz_centavos,
  total_centavos, estado,
  cliente:clientes(${cliente}),
  pedido:pedidos(numero),
  prendas:cotizacion_prendas(
    orden, tipo_servicio, prenda, cantidad, color, talle, observaciones, seguro_centavos,
    lineas:cotizacion_lineas(
      orden, ubicacion, tamano_cm, cantidad, precio_centavos, incluye_prenda, descripcion
    )
  )
`;
}

function detalleError(error) {
  if (!error) return '';
  return [error.message, error.details, error.hint, error.code].filter(Boolean).join(' — ');
}

function traducir(error, accion) {
  const detalle = detalleError(error) || String(error);
  console.error(accion, detalle);
  const fallo = new Error(`No se pudo ${accion}: ${detalle}`);
  fallo.status = 500;
  throw fallo;
}

function datos(resultado, accion) {
  if (resultado.error) traducir(resultado.error, accion);
  return resultado.data;
}

function medida(valor) {
  if (valor === '' || valor == null) return null;
  const numero = Number(valor);
  return Number.isFinite(numero) ? numero : null;
}

function columnaAusente(error) {
  if (!error) return false;
  const codigo = String(error.code || '');
  const mensaje = [error.message, error.details, error.hint].filter(Boolean).join(' ');
  return codigo === 'PGRST204' || codigo === '42703' || /schema cache/i.test(mensaje) || /column .* does not exist/i.test(mensaje);
}

function sinColumnasNuevas(fila) {
  const copia = { ...fila };
  for (const clave of COLUMNAS_NUEVAS) delete copia[clave];
  return copia;
}

async function enviar(armar, accion) {
  let resultado = await armar(true);
  if (resultado?.error && columnaAusente(resultado.error)) {
    const segundo = await armar(false);
    if (segundo) resultado = segundo;
  }
  return datos(resultado, accion);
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
        incluyePrenda: linea.incluye_prenda,
        descripcion: linea.descripcion || '',
      })),
    })),
  };
}

async function clienteId(supabase, nombre, telefono, datosCliente, extra = {}) {
  const limpio = nombre.trim();
  if (!limpio) return null;
  const tel = telefono.trim();
  const busqueda = await supabase.from('clientes').select('id, datos').eq('nombre_clave', limpio.toLowerCase()).eq('telefono', tel).maybeSingle();
  const existente = datos(busqueda, 'buscar el cliente');
  const contacto = {
    ...(datosCliente ? { datos: datosCliente } : {}),
    ...(extra.whatsapp ? { whatsapp: extra.whatsapp } : {}),
    ...(extra.mail ? { mail: extra.mail } : {}),
  };
  if (existente) {
    if (contacto.datos && contacto.datos === existente.datos) delete contacto.datos;
    if (Object.keys(contacto).length) {
      await enviar(
        completo => {
          const fila = completo ? contacto : sinColumnasNuevas(contacto);
          if (!Object.keys(fila).length) return { data: null, error: null };
          return supabase.from('clientes').update(fila).eq('id', existente.id);
        },
        'actualizar el cliente',
      );
    }
    return existente.id;
  }
  const creado = await enviar(
    completo => supabase.from('clientes').insert(completo
      ? { nombre: limpio, telefono: tel, datos: datosCliente || '', whatsapp: extra.whatsapp || '', mail: extra.mail || '' }
      : { nombre: limpio, telefono: tel, datos: datosCliente || '' }).select('id').single(),
    'crear el cliente',
  );
  return creado.id;
}

export function createSupabaseStore({ url, serviceRoleKey }) {
  const supabase = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch },
  });

  async function leerPedido(numero, conImagenes = true) {
    const fila = await enviar(
      completo => supabase.from('pedidos').select(selectPedido(completo, conImagenes)).eq('numero', numero).maybeSingle(),
      'leer el pedido',
    );
    return fila ? pedidoUi(fila, conImagenes) : null;
  }

  async function exigirCotizacionLibre(cotizacion, numeroPedido) {
    if (!cotizacion) return;
    const ocupada = datos(
      await supabase.from('pedidos').select('numero').eq('cotizacion_id', cotizacion.id).maybeSingle(),
      'revisar la cotización',
    );
    if (ocupada && ocupada.numero !== numeroPedido) {
      const error = new Error(`La cotización N° ${cotizacion.numero} ya está vinculada al pedido N° ${ocupada.numero}.`);
      error.status = 409;
      throw error;
    }
  }

  function aclararCotizacionDuplicada(error, cotizacion) {
    const texto = String(error?.message || '');
    if (error?.status === 409) return error;
    if (/pedidos_cotizacion_unica|duplicate key|llave duplicada|23505/i.test(texto)) {
      const claro = new Error(`La cotización N° ${cotizacion?.numero ?? ''} ya está vinculada a otro pedido.`);
      claro.status = 409;
      return claro;
    }
    return error;
  }

  async function deshacerPedidoNuevo(id, cotizacionId) {
    if (!id) return;
    if (cotizacionId) {
      await supabase.from('cotizaciones').update({ estado: 'emitida' }).eq('id', cotizacionId);
    }
    await supabase.from('pedidos').delete().eq('id', id);
  }

  async function idPedido(numero) {
    const fila = datos(await supabase.from('pedidos').select('id, cotizacion_id').eq('numero', numero).maybeSingle(), 'buscar el pedido');
    return fila;
  }

  async function idCotizacion(numero) {
    if (!numero) return null;
    const fila = datos(await supabase.from('cotizaciones').select('id, numero, estado').eq('numero', numero).maybeSingle(), 'buscar la cotización');
    return fila;
  }

  async function guardarPrendasPedido(pedidoId, items) {
    datos(await supabase.from('pedido_prendas').delete().eq('pedido_id', pedidoId), 'actualizar las prendas del pedido');
    for (const [orden, item] of items.entries()) {
      const prenda = datos(await supabase.from('pedido_prendas').insert({
        pedido_id: pedidoId,
        orden,
        prenda: item.prenda,
        prenda_otra: item.prendaOtra || '',
        marca: item.marca || '',
        color: item.color || '',
        color_modo: item.colorModo || 'A elección',
        tipo_servicio: item.tipoServicio || 'tercero',
        cantidad: item.cant,
        nota: item.nota || '',
        grilla: item.grilla || [],
      }).select('id').single(), 'guardar una prenda del pedido');
      if (!item.bs?.length) continue;
      datos(await supabase.from('pedido_bordados').insert(item.bs.map((bordado, indice) => ({
        prenda_id: prenda.id,
        orden: indice,
        zona: bordado.zona,
        zona_otra: bordado.zonaOtra || '',
        categoria: bordado.cat || 'Catálogo',
        ancho_cm: medida(bordado.ancho),
        alto_cm: medida(bordado.alto),
        hilos: bordado.hilos || '',
        precio_centavos: pesosACentavos(bordado.precio),
        nota: bordado.nota || '',
        imagenes: bordado.imgs || [],
      }))), 'guardar los bordados');
    }
  }

  async function completarPrendasSiFaltan(pedidoId, items) {
    if (!Array.isArray(items) || !items.length) return;
    const prendas = datos(await supabase.from('pedido_prendas').select('id, orden, bordados:pedido_bordados(id)').eq('pedido_id', pedidoId).order('orden'), 'revisar las prendas del pedido') || [];
    if (!prendas.length) {
      await guardarPrendasPedido(pedidoId, items);
      return;
    }
    for (const prenda of prendas) {
      if (prenda.bordados?.length) continue;
      const item = items[prenda.orden] || items[0];
      if (!item?.bs?.length) continue;
      datos(await supabase.from('pedido_bordados').insert(item.bs.map((bordado, indice) => ({
        prenda_id: prenda.id,
        orden: indice,
        zona: bordado.zona,
        zona_otra: bordado.zonaOtra || '',
        categoria: bordado.cat || 'Catálogo',
        ancho_cm: medida(bordado.ancho),
        alto_cm: medida(bordado.alto),
        hilos: bordado.hilos || '',
        precio_centavos: pesosACentavos(bordado.precio),
        nota: bordado.nota || '',
        imagenes: bordado.imgs || [],
      }))), 'completar los bordados faltantes');
    }
  }

  async function guardarPrendasCotizacion(cotizacionId, items) {
    datos(await supabase.from('cotizacion_prendas').delete().eq('cotizacion_id', cotizacionId), 'actualizar las prendas de la cotización');
    for (const [orden, item] of items.entries()) {
      const prenda = datos(await supabase.from('cotizacion_prendas').insert({
        cotizacion_id: cotizacionId,
        orden,
        tipo_servicio: item.tipoServicio,
        prenda: item.prenda,
        cantidad: item.cantidad,
        color: item.color || '',
        talle: item.talle || '',
        observaciones: item.observaciones || '',
        seguro_centavos: pesosACentavos(item.seguro),
      }).select('id').single(), 'guardar una prenda de la cotización');
      if (!item.lineas?.length) continue;
      datos(await supabase.from('cotizacion_lineas').insert(item.lineas.map((linea, indice) => ({
        prenda_id: prenda.id,
        orden: indice,
        ubicacion: linea.ubicacion || '',
        tamano_cm: linea.tamano || null,
        cantidad: linea.cantidad,
        precio_centavos: pesosACentavos(linea.precio),
        incluye_prenda: Boolean(linea.incluyePrenda),
        descripcion: linea.descripcion || '',
      }))), 'guardar las líneas de la cotización');
    }
  }

  async function leerCotizacion(numero) {
    const fila = await enviar(
      completo => supabase.from('cotizaciones').select(selectCotizacion(completo)).eq('numero', numero).maybeSingle(),
      'leer la cotización',
    );
    return fila ? cotizacionUi(fila) : null;
  }

  return {
    async listar() {
      const [pedidos, cotizaciones, zonas, costos, config, gastos] = await Promise.all([
        enviar(completo => supabase.from('pedidos').select(selectPedido(completo, false)).order('numero', { ascending: false }), 'leer los pedidos'),
        enviar(completo => supabase.from('cotizaciones').select(selectCotizacion(completo)).order('numero', { ascending: false }), 'leer las cotizaciones'),
        supabase.from('zonas').select('orden, nombre, ancho_max_cm, alto_max_cm').order('orden'),
        supabase.from('costos_fijos').select('anio, mes, orden, concepto, monto_centavos, es_depreciacion, ipc_trimestral').order('orden'),
        supabase.from('configuracion').select('valor').eq('clave', 'panel').maybeSingle(),
        supabase.from('gastos').select('id, fecha, tipo, concepto, monto_centavos, notas, pedido:pedidos(numero)').order('fecha', { ascending: false }),
      ]);
      const filasCostos = datos(costos, 'leer los costos');
      const mapa = {};
      for (const fila of filasCostos) {
        const clave = `${fila.anio}-${String(fila.mes).padStart(2, '0')}`;
        (mapa[clave] ||= []).push({
          n: fila.concepto,
          m: centavosAPesos(fila.monto_centavos),
          nc: fila.es_depreciacion ? 1 : 0,
          ipc: fila.ipc_trimestral ? 1 : 0,
        });
      }
      return {
        pedidos: (pedidos || []).map(fila => pedidoUi(fila, false)),
        cotizaciones: (cotizaciones || []).map(cotizacionUi),
        zonas: datos(zonas, 'leer las zonas').map(zona => ({
          n: zona.nombre,
          ...(zona.ancho_max_cm ? { mw: Number(zona.ancho_max_cm) } : {}),
          ...(zona.alto_max_cm ? { mh: Number(zona.alto_max_cm) } : {}),
        })),
        costos: mapa,
        config: datos(config, 'leer la configuración')?.valor || { mm: 30 },
        gastos: datos(gastos, 'leer los gastos').map(gasto => ({
          id: gasto.id,
          fecha: gasto.fecha,
          tipo: gasto.tipo,
          concepto: gasto.concepto,
          monto: centavosAPesos(gasto.monto_centavos),
          pedido: (Array.isArray(gasto.pedido) ? gasto.pedido[0] : gasto.pedido)?.numero || null,
          notas: gasto.notas || '',
        })),
      };
    },
    async obtenerPedido(numero, conImagenes = true) {
      return leerPedido(numero, conImagenes);
    },
    async listarMiniaturas({ enCurso = false } = {}) {
      let consulta = supabase.from('pedidos').select('numero, miniatura').order('numero');
      if (enCurso) consulta = consulta.neq('estado', 'Entregado');
      const filas = datos(await consulta, 'leer las miniaturas');
      return (filas || []).map(fila => ({
        id: fila.numero,
        miniatura: fila.miniatura == null ? null : fila.miniatura,
      }));
    },
    async guardarMiniatura(numero, miniatura) {
      const interno = await idPedido(numero);
      if (!interno) return null;
      datos(await supabase.from('pedidos').update({ miniatura }).eq('id', interno.id), 'guardar la miniatura');
      return { id: numero, miniatura };
    },
    async guardarPedido(pedido) {
      const cliente = await clienteId(supabase, pedido.cliente, pedido.tel || '', '');
      const cotizacion = await idCotizacion(pedido.cotizacion);
      if (pedido.cotizacion && !cotizacion) {
        const error = new Error(`No existe la cotización N° ${pedido.cotizacion}.`);
        error.status = 404;
        throw error;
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
        mockups: pedido.mockups || [],
        miniatura: pedido.miniatura,
        medio_pago: pedido.medioPago || '',
        medio_pago_final: pedido.medioPagoFinal || '',
        publicacion_marketplace: pedido.publicacion || '',
        anuncio: pedido.anuncio || '',
      };
      let interno = pedido.id ? await idPedido(pedido.id) : null;
      const conservarImagenes = Boolean(interno) && pedido.imagenesCargadas === false;
      const filaPara = completo => {
        const base = completo ? { ...fila } : sinColumnasNuevas(fila);
        if (conservarImagenes) {
          delete base.mockups;
          delete base.miniatura;
        } else if (pedido.miniatura === undefined) {
          delete base.miniatura;
        }
        return base;
      };
      let creadoAhora = null;
      try {
        if (pedido.id && interno && interno.cotizacion_id && interno.cotizacion_id !== fila.cotizacion_id) {
          datos(await supabase.from('cotizaciones').update({ estado: 'emitida' }).eq('id', interno.cotizacion_id), 'soltar la cotización anterior');
        }
        if (!interno && pedido.id) {
          const creado = await enviar(
            completo => supabase.from('pedidos').insert({ ...filaPara(completo), numero: pedido.id }).select('id').single(),
            'importar el pedido',
          );
          creadoAhora = creado.id;
          interno = { id: creado.id, cotizacion_id: fila.cotizacion_id };
          datos(await supabase.rpc('asegurar_secuencia', { cual: 'pedido', minimo: pedido.id }), 'actualizar la numeración de pedidos');
        } else if (!interno) {
          const numero = datos(await supabase.rpc('tomar_numero', { cual: 'pedido' }), 'numerar el pedido');
          const creado = await enviar(
            completo => supabase.from('pedidos').insert({ ...filaPara(completo), numero }).select('id, numero').single(),
            'crear el pedido',
          );
          creadoAhora = creado.id;
          interno = creado;
          pedido = { ...pedido, id: creado.numero };
        } else {
          await enviar(
            completo => supabase.from('pedidos').update(filaPara(completo)).eq('id', interno.id),
            'actualizar el pedido',
          );
        }
        if (cotizacion) {
          const ocupada = datos(await supabase.from('pedidos').select('numero').eq('cotizacion_id', cotizacion.id).neq('id', interno.id).maybeSingle(), 'revisar la cotización');
          if (ocupada) {
            const error = new Error(`La cotización N° ${cotizacion.numero} ya está vinculada al pedido N° ${ocupada.numero}.`);
            error.status = 409;
            throw error;
          }
          datos(await supabase.from('cotizaciones').update({ estado: 'convertida' }).eq('id', cotizacion.id), 'vincular la cotización');
        }
        if (!conservarImagenes) await guardarPrendasPedido(interno.id, pedido.items);
        else await completarPrendasSiFaltan(interno.id, pedido.items);
        return leerPedido(pedido.id, false);
      } catch (error) {
        if (creadoAhora) await deshacerPedidoNuevo(creadoAhora, cotizacion?.id || null);
        throw aclararCotizacionDuplicada(error, cotizacion);
      }
    },
    async borrarPedido(numero) {
      const interno = await idPedido(numero);
      if (!interno) return;
      if (interno.cotizacion_id) datos(await supabase.from('cotizaciones').update({ estado: 'emitida' }).eq('id', interno.cotizacion_id), 'reabrir la cotización');
      datos(await supabase.from('pedidos').delete().eq('id', interno.id), 'eliminar el pedido');
    },
    async guardarZonas(zonas) {
      datos(await supabase.from('zonas').delete().gte('orden', 0), 'reemplazar las zonas');
      datos(await supabase.from('zonas').insert(zonas.map((zona, orden) => ({
        orden,
        nombre: zona.n,
        ancho_max_cm: zona.mw || null,
        alto_max_cm: zona.mh || null,
      }))), 'guardar las zonas');
      return zonas;
    },
    async guardarCostos(costos) {
      datos(await supabase.from('costos_fijos').delete().gte('id', 1), 'reemplazar los costos');
      const filas = [];
      for (const [periodo, lista] of Object.entries(costos)) {
        const [anio, mes] = periodo.split('-').map(Number);
        lista.forEach((costo, orden) => filas.push({
          anio, mes, orden,
          concepto: costo.n || '',
          monto_centavos: pesosACentavos(costo.m),
          es_depreciacion: Boolean(costo.nc),
          ipc_trimestral: Boolean(costo.ipc),
        }));
      }
      if (filas.length) datos(await supabase.from('costos_fijos').insert(filas), 'guardar los costos');
      return costos;
    },
    async guardarConfig(config) {
      datos(await supabase.from('configuracion').upsert({ clave: 'panel', valor: { mm: config.mm } }), 'guardar la configuración');
      return { mm: config.mm };
    },
    async obtenerCotizacion(numero) {
      return leerCotizacion(numero);
    },
    async crearCotizacion(cotizacion) {
      const previa = await enviar(
        completo => supabase.from('cotizaciones').select(selectCotizacion(completo)).eq('solicitud', cotizacion.solicitud).maybeSingle(),
        'buscar la cotización',
      );
      if (previa) return cotizacionUi(previa);
      const numero = datos(await supabase.rpc('tomar_numero', { cual: 'cotizacion' }), 'numerar la cotización');
      const cliente = await clienteId(supabase, cotizacion.cliente, cotizacion.telefono, cotizacion.datos, { whatsapp: cotizacion.whatsapp, mail: cotizacion.mail });
      const fila = {
        numero,
        solicitud: cotizacion.solicitud,
        cliente_id: cliente,
        fecha: cotizacion.fecha,
        datos_cliente: cotizacion.datos || '',
        whatsapp: cotizacion.whatsapp || '',
        mail: cotizacion.mail || '',
        costo_estimado_centavos: cotizacion.costoEstimado == null ? null : pesosACentavos(cotizacion.costoEstimado),
        matriz_centavos: pesosACentavos(cotizacion.matriz),
        total_centavos: pesosACentavos(cotizacion.total),
        estado: 'emitida',
      };
      let insercion = await supabase.from('cotizaciones').insert(fila).select('id').single();
      if (insercion.error && columnaAusente(insercion.error)) {
        insercion = await supabase.from('cotizaciones').insert(sinColumnasNuevas(fila)).select('id').single();
      }
      if (insercion.error?.code === '23505') {
        const repetida = await leerCotizacionPorSolicitud(cotizacion.solicitud);
        if (repetida) return repetida;
        traducir(insercion.error, 'crear la cotización');
      }
      const creada = datos(insercion, 'crear la cotización');
      try {
        await guardarPrendasCotizacion(creada.id, cotizacion.items);
      } catch (error) {
        await supabase.from('cotizaciones').delete().eq('id', creada.id);
        throw error;
      }
      return leerCotizacion(numero);
    },
    async actualizarCotizacion(numero, cotizacion) {
      const actual = datos(await supabase.from('cotizaciones').select('id, estado, solicitud, fecha').eq('numero', numero).maybeSingle(), 'buscar la cotización');
      if (!actual) return null;
      const cliente = await clienteId(supabase, cotizacion.cliente, cotizacion.telefono, cotizacion.datos, { whatsapp: cotizacion.whatsapp, mail: cotizacion.mail });
      const contacto = {
        cliente_id: cliente,
        datos_cliente: cotizacion.datos || '',
        whatsapp: cotizacion.whatsapp || '',
        mail: cotizacion.mail || '',
      };
      const cambios = actual.estado === 'convertida' ? contacto : {
        ...contacto,
        costo_estimado_centavos: cotizacion.costoEstimado == null ? null : pesosACentavos(cotizacion.costoEstimado),
        matriz_centavos: pesosACentavos(cotizacion.matriz),
        total_centavos: pesosACentavos(cotizacion.total),
      };
      await enviar(
        completo => supabase.from('cotizaciones').update(completo ? cambios : sinColumnasNuevas(cambios)).eq('id', actual.id),
        'actualizar la cotización',
      );
      if (actual.estado !== 'convertida') await guardarPrendasCotizacion(actual.id, cotizacion.items);
      return leerCotizacion(numero);
    },
    async crearGasto(gasto) {
      let pedidoId = null;
      if (gasto.pedido) {
        const pedido = await idPedido(gasto.pedido);
        pedidoId = pedido?.id || null;
      }
      const creado = datos(await supabase.from('gastos').insert({
        fecha: gasto.fecha,
        tipo: gasto.tipo,
        concepto: gasto.concepto,
        monto_centavos: pesosACentavos(gasto.monto),
        pedido_id: pedidoId,
        notas: gasto.notas || '',
      }).select('id').single(), 'guardar el gasto');
      return { ...gasto, id: creado.id };
    },
    async borrarGasto(id) {
      datos(await supabase.from('gastos').delete().eq('id', id), 'eliminar el gasto');
    },
  };

  async function leerCotizacionPorSolicitud(solicitud) {
    const fila = await enviar(
      completo => supabase.from('cotizaciones').select(selectCotizacion(completo)).eq('solicitud', solicitud).maybeSingle(),
      'leer la cotización',
    );
    return fila ? cotizacionUi(fila) : null;
  }
}
