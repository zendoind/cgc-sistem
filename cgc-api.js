(function () {
  // La sesión vive solo en esta pestaña. Recargar, cerrar o volver a abrir pide la contraseña.
  // Los pedidos locales pendientes siguen en localStorage: no se tocan acá.
  let sesionActual = null;
  try { localStorage.removeItem('cgc_sesion'); } catch { /* sin almacenamiento: igual no hay sesión */ }

  function sesion() {
    return sesionActual;
  }

  function pedirClave() {
    sesionActual = null;
    const login = document.getElementById('login');
    if (login) login.hidden = false;
  }

  window.addEventListener('pageshow', evento => {
    if (evento.persisted) pedirClave();
  });

  async function pedir(ruta, opciones = {}) {
    const actual = sesion();
    const respuesta = await fetch(ruta, {
      method: opciones.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(actual?.token ? { Authorization: `Bearer ${actual.token}` } : {}),
      },
      body: opciones.body,
      cache: 'no-store',
    });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (respuesta.status === 401 && ruta !== '/api/sesion') {
      pedirClave();
      throw new Error('Tenés que ingresar de nuevo.');
    }
    if (!respuesta.ok) throw new Error(cuerpo.error || 'No se pudo conectar con la nube.');
    return cuerpo;
  }

  window.cgc = {
    sesion,
    async entrar(clave) {
      const datos = await pedir('/api/sesion', { method: 'POST', body: JSON.stringify({ clave }) });
      sesionActual = { token: datos.token, rol: datos.rol, nombre: datos.nombre };
      return sesionActual;
    },
    salir() {
      sesionActual = null;
      location.reload();
    },
    cargar: () => pedir('/api/datos'),
    guardarPedido: pedido => pedir('/api/pedidos', { method: 'PUT', body: JSON.stringify(pedido) }),
    obtenerPedido: numero => pedir(`/api/pedidos/${numero}`),
    miniaturasEnCurso: () => pedir('/api/pedidos/miniaturas?en_curso=1'),
    guardarMiniatura: (numero, miniatura) => pedir(`/api/pedidos/${numero}/miniatura`, { method: 'PUT', body: JSON.stringify({ miniatura }) }),
    borrarPedido: numero => pedir(`/api/pedidos/${numero}`, { method: 'DELETE' }),
    guardarZonas: zonas => pedir('/api/zonas', { method: 'PUT', body: JSON.stringify({ zonas }) }),
    guardarCostos: costos => pedir('/api/costos', { method: 'PUT', body: JSON.stringify({ costos }) }),
    guardarConfig: config => pedir('/api/config', { method: 'PUT', body: JSON.stringify(config) }),
    emitirCotizacion: cotizacion => pedir('/api/cotizaciones', { method: 'POST', body: JSON.stringify(cotizacion) }),
    editarCotizacion: (numero, cotizacion) => pedir(`/api/cotizaciones/${numero}`, { method: 'PATCH', body: JSON.stringify(cotizacion) }),
    obtenerCotizacion: numero => pedir(`/api/cotizaciones/${numero}`),
    importar: datos => pedir('/api/importar', { method: 'POST', body: JSON.stringify(datos) }),
    agregarGasto: gasto => pedir('/api/gastos', { method: 'POST', body: JSON.stringify(gasto) }),
    borrarGasto: id => pedir(`/api/gastos/${id}`, { method: 'DELETE' }),
  };
})();
