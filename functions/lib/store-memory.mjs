const ZONAS_INICIALES = [
  { n: 'Pecho izquierdo' }, { n: 'Pecho centro' }, { n: 'Espalda', mw: 24, mh: 36 },
  { n: 'Manga izquierda' }, { n: 'Manga derecha' }, { n: 'Frente gorra' }, { n: 'Lateral gorra' }, { n: 'Otra' },
];

function clonar(valor) {
  return structuredClone(valor);
}

export function createMemoryStore() {
  const db = {
    cotizacion: 4643,
    pedido: 1329,
    gasto: 0,
    pedidos: [],
    cotizaciones: [],
    zonas: clonar(ZONAS_INICIALES),
    costos: {},
    config: { mm: 30 },
    gastos: [],
  };

  function tomar(cual) {
    db[cual] += 1;
    return db[cual];
  }

  function asegurar(cual, minimo) {
    if (minimo > db[cual]) db[cual] = minimo;
  }

  function vincular(pedido) {
    for (const cotizacion of db.cotizaciones) {
      if (cotizacion.pedidoNumero === pedido.id && cotizacion.numero !== pedido.cotizacion) {
        cotizacion.estado = 'emitida';
        cotizacion.pedidoNumero = null;
      }
    }
    if (!pedido.cotizacion) return;
    const cotizacion = db.cotizaciones.find(item => item.numero === pedido.cotizacion);
    if (!cotizacion) {
      const error = new Error(`No existe la cotización N° ${pedido.cotizacion}.`);
      error.status = 404;
      throw error;
    }
    if (cotizacion.pedidoNumero && cotizacion.pedidoNumero !== pedido.id) {
      const error = new Error(`La cotización N° ${cotizacion.numero} ya está vinculada al pedido N° ${cotizacion.pedidoNumero}.`);
      error.status = 409;
      throw error;
    }
    cotizacion.estado = 'convertida';
    cotizacion.pedidoNumero = pedido.id;
  }

  return {
    async listar() {
      return {
        pedidos: clonar(db.pedidos),
        cotizaciones: clonar(db.cotizaciones),
        zonas: clonar(db.zonas),
        costos: clonar(db.costos),
        config: clonar(db.config),
        gastos: clonar(db.gastos),
      };
    },
    async obtenerPedido(numero, conImagenes = true) {
      const pedido = db.pedidos.find(item => item.id === numero);
      if (!pedido) return null;
      const copia = clonar(pedido);
      if (conImagenes === false) {
        copia.mockups = [];
        copia.imagenesCargadas = false;
        copia.items = (copia.items || []).map(item => ({
          ...item,
          bs: (item.bs || []).map(bordado => ({ ...bordado, imgs: [] })),
        }));
      }
      return copia;
    },
    async listarMiniaturas({ enCurso = false } = {}) {
      return db.pedidos
        .filter(pedido => !enCurso || pedido.estado !== 'Entregado')
        .map(pedido => ({
          id: pedido.id,
          miniatura: pedido.miniatura == null ? null : pedido.miniatura,
        }));
    },
    async guardarMiniatura(numero, miniatura) {
      const pedido = db.pedidos.find(item => item.id === numero);
      if (!pedido) return null;
      pedido.miniatura = miniatura;
      return { id: numero, miniatura };
    },
    async guardarPedido(pedido) {
      const copia = clonar(pedido);
      const indice = copia.id == null ? -1 : db.pedidos.findIndex(item => item.id === copia.id);
      if (copia.id == null) copia.id = tomar('pedido');
      else asegurar('pedido', copia.id);
      try {
        vincular(copia);
      } catch (error) {
        if (copia.id != null && indice < 0 && pedido.id == null) db.pedido -= 1;
        throw error;
      }
      if (indice >= 0 && pedido.imagenesCargadas === false) {
        const previo = db.pedidos[indice];
        copia.mockups = clonar(previo.mockups || []);
        copia.miniatura = previo.miniatura;
        const previosIncompletos = !(previo.items || []).length
          || (previo.items || []).some(item => !(item.bs || []).length);
        if (!previosIncompletos) copia.items = clonar(previo.items || []);
        else if ((previo.items || []).length) {
          // Conserva fotos de las prendas que ya tenían bordado y completa las vacías.
          copia.items = (pedido.items || []).map((item, indiceItem) => {
            const anterior = previo.items[indiceItem];
            if (!anterior) return clonar(item);
            return {
              ...clonar(item),
              bs: (item.bs || []).map((bordado, indiceBordado) => ({
                ...bordado,
                imgs: anterior.bs?.[indiceBordado]?.imgs?.length ? clonar(anterior.bs[indiceBordado].imgs) : (bordado.imgs || []),
              })),
            };
          });
        }
      }
      delete copia.imagenesCargadas;
      if (indice >= 0 && pedido.imagenesCargadas !== false && pedido.miniatura === undefined) {
        copia.miniatura = db.pedidos[indice].miniatura;
      }
      if (indice < 0) db.pedidos.push(copia);
      else db.pedidos[indice] = copia;
      return clonar(copia);
    },
    async borrarPedido(numero) {
      const pedido = db.pedidos.find(item => item.id === numero);
      db.pedidos = db.pedidos.filter(item => item.id !== numero);
      if (pedido?.cotizacion) {
        const cotizacion = db.cotizaciones.find(item => item.numero === pedido.cotizacion && item.pedidoNumero === numero);
        if (cotizacion) {
          cotizacion.estado = 'emitida';
          cotizacion.pedidoNumero = null;
        }
      }
    },
    async guardarZonas(zonas) {
      db.zonas = clonar(zonas);
      return clonar(db.zonas);
    },
    async guardarCostos(costos) {
      db.costos = clonar(costos);
      return clonar(db.costos);
    },
    async guardarConfig(config) {
      db.config = { mm: config.mm };
      return clonar(db.config);
    },
    async obtenerCotizacion(numero) {
      const cotizacion = db.cotizaciones.find(item => item.numero === numero);
      return cotizacion ? clonar(cotizacion) : null;
    },
    async crearCotizacion(cotizacion) {
      const previa = db.cotizaciones.find(item => item.solicitud === cotizacion.solicitud);
      if (previa) return clonar(previa);
      const creada = { ...clonar(cotizacion), numero: tomar('cotizacion'), estado: 'emitida', pedidoNumero: null };
      db.cotizaciones.push(creada);
      return clonar(creada);
    },
    async actualizarCotizacion(numero, cotizacion) {
      const actual = db.cotizaciones.find(item => item.numero === numero);
      if (!actual) return null;
      if (actual.estado === 'convertida') {
        actual.cliente = cotizacion.cliente;
        actual.telefono = cotizacion.telefono;
        actual.whatsapp = cotizacion.whatsapp || '';
        actual.mail = cotizacion.mail || '';
        actual.datos = cotizacion.datos;
        return clonar(actual);
      }
      Object.assign(actual, clonar(cotizacion), {
        numero,
        solicitud: actual.solicitud,
        fecha: actual.fecha,
        estado: actual.estado,
        pedidoNumero: actual.pedidoNumero,
      });
      return clonar(actual);
    },
    async crearGasto(gasto) {
      const creado = { ...clonar(gasto), id: ++db.gasto };
      db.gastos.push(creado);
      return clonar(creado);
    },
    async borrarGasto(id) {
      db.gastos = db.gastos.filter(item => item.id !== id);
    },
  };
}
