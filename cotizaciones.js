const byId = id => document.getElementById(`cot-${id}`);
const form = byId('form');
const lineas = byId('lineas');
const preview = byId('preview');
const direccionTaller = byId('direccion').textContent;
const whatsappTaller = byId('whatsapp').textContent;
const avisoCobertura = byId('seguro-aviso').textContent;
const ubicaciones = new Map([
  ['Pecho izquierdo', 'el pecho izquierdo'], ['Corazón', 'el corazón'], ['Pecho derecho', 'el pecho derecho'],
  ['Espalda', 'la espalda'], ['Manga izquierda', 'la manga izquierda'], ['Manga derecha', 'la manga derecha'],
  ['Frente de gorra', 'el frente de la gorra'], ['Lateral de gorra', 'el lateral de la gorra'], ['Nuca', 'la nuca'], ['Otro', ''],
]);
const fechaLocal = new Intl.DateTimeFormat('es-AR', { timeZone: 'America/Argentina/Tucuman', day: '2-digit', month: '2-digit', year: 'numeric' });
const formatoMonto = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });
const formatoMedida = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 });
const pesos = centavos => `$${formatoMonto.format(centavos / 100)}`;
const cantidad = input => Math.max(0, Math.trunc(input.valueAsNumber || 0));
const centavos = input => Math.max(0, Math.round((input.valueAsNumber || 0) * 100));
let emitida;
let solicitud;
let logo;
let identificadorLinea = 0;

function agregarLinea(enfocar = false) {
  const identificador = `cot-bordado-${++identificadorLinea}`;
  const linea = document.createElement('div');
  linea.className = 'bd cot-linea';
  linea.innerHTML = `
    <div class="cot-linea-cab"><strong></strong><button type="button" class="s" data-quitar>Quitar</button></div>
    <div data-combinada hidden><label class="cot-combo"><input type="checkbox" data-campo="incluyePrenda" aria-describedby="${identificador}-incluye-ayuda" disabled><span><strong>Incluir la prenda en este precio</strong><small id="${identificador}-incluye-ayuda">Un solo precio unitario por la prenda y este bordado.</small></span></label></div>
    <div class="g">
      <div><label for="${identificador}-ubicacion">Ubicación</label><select id="${identificador}-ubicacion" data-campo="ubicacion">${[...ubicaciones.keys()].map(zona => `<option>${zona}</option>`).join('')}</select></div>
      <div data-manual hidden><label for="${identificador}-otra">Especificá la ubicación</label><input id="${identificador}-otra" data-campo="otra" maxlength="80" placeholder="Ej. Bolsillo lateral" required disabled></div>
      <div><label for="${identificador}-tamano">Tamaño (cm)</label><input id="${identificador}-tamano" data-campo="tamano" type="number" min="0.1" max="999" step="0.1" placeholder="Ej. 8" required></div>
      <div><label for="${identificador}-cantidad" data-etiqueta-cantidad>Cantidad de bordados</label><input id="${identificador}-cantidad" data-campo="cantidad" type="number" min="1" max="99999" value="1" required></div>
      <div><label for="${identificador}-precio" data-etiqueta-precio>Precio por bordado ($)</label><input id="${identificador}-precio" data-campo="precio" type="number" min="0" max="9999999.99" step="0.01" value="0" required></div>
    </div>
    <div class="cot-linea-total">Subtotal <output>$0</output></div>`;
  lineas.append(linea);
  actualizar();
  if (enfocar) linea.querySelector('select').focus();
}

function mostrar(contenedor, visible) {
  contenedor.hidden = !visible;
  contenedor.querySelectorAll('input, select').forEach(control => { control.disabled = !visible; });
}

function leerBorrador() {
  const texto = id => byId(id).value.trim();
  const propia = form.elements['cot-tipo'].value === 'propia';
  const otraPrenda = byId('prenda').value === 'otro';
  mostrar(byId('prenda-manual'), otraPrenda);
  mostrar(byId('propia'), propia);
  mostrar(byId('tercero'), !propia);
  const nombrePrenda = (otraPrenda ? texto('otra-prenda') : texto('prenda')) || 'Prenda por definir';
  const matriz = centavos(byId('matriz'));
  const filas = [];
  [...lineas.children].forEach((linea, indice) => {
    const campo = clave => linea.querySelector(`[data-campo="${clave}"]`);
    const ubicacion = campo('ubicacion').value;
    const manual = ubicacion === 'Otro';
    mostrar(linea.querySelector('[data-manual]'), manual);
    mostrar(linea.querySelector('[data-combinada]'), propia);
    const incluyePrenda = propia && campo('incluyePrenda').checked;
    linea.querySelector('.cot-linea-cab strong').textContent = `${incluyePrenda ? 'Prenda con bordado' : 'Bordado'} ${indice + 1}`;
    linea.querySelector('[data-etiqueta-cantidad]').textContent = incluyePrenda ? 'Cantidad de prendas bordadas' : 'Cantidad de bordados';
    linea.querySelector('[data-etiqueta-precio]').textContent = incluyePrenda ? 'Precio por prenda con bordado ($)' : 'Precio por bordado ($)';
    const quitar = linea.querySelector('[data-quitar]');
    quitar.hidden = lineas.children.length === 1;
    quitar.setAttribute('aria-label', `Quitar bordado ${indice + 1}`);
    const zona = manual ? campo('otra').value.trim() : ubicacion;
    const tamano = campo('tamano').valueAsNumber;
    const unidades = cantidad(campo('cantidad'));
    const precio = centavos(campo('precio'));
    linea.querySelector('output').textContent = pesos(unidades * precio);
    const descripcion = incluyePrenda
      ? `${nombrePrenda} con bordado${zona ? ` en ${ubicaciones.get(ubicacion) || zona}` : ' (ubicación por definir)'}`
      : `Bordado · ${zona || 'Ubicación por definir'}`;
    filas.push({ descripcion: `${descripcion}${tamano > 0 ? ` (hasta ${formatoMedida.format(tamano)} cm)` : ''}`, unidades, precio, incluyePrenda });
  });
  const combinadas = filas.filter(fila => fila.incluyePrenda);
  const cantidadPrendas = combinadas.length ? combinadas.reduce((suma, fila) => suma + fila.unidades, 0) : cantidad(byId('cantidad'));
  mostrar(byId('cantidad-manual'), !combinadas.length);
  byId('cantidad-combinada').hidden = !combinadas.length;
  byId('cantidad-calculada').textContent = formatoMonto.format(cantidadPrendas);
  byId('agregar').disabled = lineas.children.length >= 20;
  filas.push({ descripcion: 'Matriz / digitalización', unidades: 1, precio: matriz });
  return {
    fecha: fechaLocal.format(new Date()), propia, nombrePrenda, cantidadPrendas, filas,
    total: filas.reduce((suma, fila) => suma + fila.unidades * fila.precio, 0),
    cliente: texto('cliente'), telefono: texto('tel'), datos: texto('datos'),
    observaciones: texto('obs'), seguro: propia ? 0 : centavos(byId('seguro')),
    color: propia ? texto('color') : '', talle: propia ? texto('talle') : '',
  };
}

function actualizar() {
  const datos = emitida || leerBorrador();
  byId('fecha').textContent = datos.fecha;
  byId('numero').textContent = datos.numero ? `N° ${datos.numero}` : 'Sin emitir';
  byId('total').textContent = pesos(datos.total);
  preview.setAttribute('aria-label', `Vista previa de ${datos.numero ? `la cotización N° ${datos.numero}` : 'un borrador'} de CGC Bordados. Total a abonar: ${pesos(datos.total)}.`);
  dibujar(datos);
}

function dibujar(datos) {
  const ancho = 820;
  const margen = 44;
  const derecha = ancho - margen;
  const cuerpo = derecha - margen;
  const tinta = '#142644';
  const azul = '#0055a4';
  const marino = '#12335b';
  const tenue = '#4d5d77';
  const borde = '#d3dbea';
  const fondo = '#f1f5fb';
  const naranja = '#fc8602';
  const contexto = preview.getContext('2d');
  const tipografia = 'system-ui, sans-serif';
  const editorial = 'Georgia, "Times New Roman", serif';
  const tipografiaImporte = 'Baskerville, "Times New Roman", serif';
  const fuente = (tamano, peso, familia = tipografia, estilo = 'normal') => { contexto.font = `${estilo} ${peso} ${tamano}px ${familia}`; };

  function componer(medir) {
    let altura = 0;
    const caja = (izquierda, arriba, anchoCaja, altoCaja, color) => {
      if (medir) return;
      contexto.fillStyle = color;
      contexto.fillRect(izquierda, arriba, anchoCaja, altoCaja);
    };
    const escribir = (valor, izquierda, arriba, { tamano = 19, peso = 400, color = tinta, alinear = 'left', familia, estilo } = {}) => {
      if (medir) return;
      fuente(tamano, peso, familia, estilo);
      contexto.textAlign = alinear;
      contexto.fillStyle = color;
      contexto.fillText(valor, izquierda, arriba);
    };
    const parrafo = (valor, izquierda, arriba, limite, estilo = {}) => {
      const tamano = estilo.tamano || 19;
      const paso = Math.ceil(tamano * 1.36);
      fuente(tamano, estilo.peso || 400, estilo.familia);
      for (const parte of valor.split('\n')) {
        let linea = '';
        for (const palabra of parte.trim().split(/\s+/u)) {
          const siguiente = linea ? `${linea} ${palabra}` : palabra;
          if (contexto.measureText(siguiente).width <= limite) { linea = siguiente; continue; }
          if (linea) { escribir(linea, izquierda, arriba, estilo); arriba += paso; linea = ''; }
          for (const letra of palabra) {
            if (linea && contexto.measureText(linea + letra).width > limite) {
              escribir(linea, izquierda, arriba, estilo);
              arriba += paso;
              linea = '';
            }
            linea += letra;
          }
        }
        escribir(linea, izquierda, arriba, estilo);
        arriba += paso;
      }
      return arriba;
    };
    const epigrafe = (texto, arriba) => escribir(texto, margen, arriba, { tamano: 14, peso: 700, color: azul });

    caja(0, 0, ancho, 136, marino);
    caja(0, 136, ancho, 3, naranja);
    if (!medir && logo) {
      contexto.save();
      contexto.beginPath();
      contexto.arc(85, 68, 40, 0, Math.PI * 2);
      contexto.clip();
      contexto.drawImage(logo, 45, 28, 80, 80);
      contexto.restore();
    }
    const marca = logo ? 147 : margen;
    escribir('CGC Bordados', marca, 24, { tamano: 37, peso: 700, color: '#fff', familia: editorial });
    escribir('Producción de indumentaria y bordado industrial', marca, 72, { tamano: 18, color: '#e4eefc' });
    escribir('San Miguel de Tucumán', marca, 99, { tamano: 15, color: '#e4eefc' });

    const inicioDatos = 166;
    const separadorDatos = derecha - 226;
    const anchoDestinatario = separadorDatos - margen - 24;
    const datoDerecho = { tamano: 16, color: tenue, alinear: 'right' };
    escribir('Presupuesto comercial', margen, inicioDatos, { tamano: 26, peso: 700, color: marino });
    escribir(datos.numero ? `Cotización N.º ${datos.numero}` : 'Cotización · Borrador', derecha, inicioDatos + 2, { tamano: 20, color: marino, alinear: 'right', familia: editorial, estilo: 'italic' });
    escribir(`Emisión: ${datos.fecha}`, derecha, inicioDatos + 35, datoDerecho);
    escribir('Validez: 5 días', derecha, inicioDatos + 59, datoDerecho);
    altura = inicioDatos + 44;
    if (datos.cliente || datos.telefono || datos.datos) {
      epigrafe('DESTINATARIO', altura);
      altura += 22;
      if (datos.cliente) altura = parrafo(datos.cliente, margen, altura, anchoDestinatario, { tamano: 20, peso: 700 });
      if (datos.telefono) altura = parrafo(`Teléfono / WhatsApp: ${datos.telefono}`, margen, altura, anchoDestinatario, { tamano: 16, color: tenue });
      if (datos.datos) altura = parrafo(datos.datos, margen, altura, anchoDestinatario, { tamano: 16, color: tenue });
    }
    const finDatos = Math.max(altura, inicioDatos + 82);
    caja(separadorDatos, inicioDatos, 1, finDatos - inicioDatos, borde);
    caja(margen, finDatos + 16, cuerpo, 1, borde);
    altura = finDatos + 35;
    epigrafe('DETALLE DEL PEDIDO', altura);
    altura += 23;
    altura = parrafo(`${datos.nombrePrenda} · ${datos.cantidadPrendas} u`, margen, altura, cuerpo, { tamano: 22, peso: 750 });
    altura = parrafo(datos.propia ? 'Prenda de fabricación propia' : 'Servicio de bordado · Prenda provista por el cliente', margen, altura, cuerpo, { tamano: 17, color: tenue });
    const detalle = [datos.color && `Color: ${datos.color}`, datos.talle && `Talles: ${datos.talle}`, datos.observaciones].filter(Boolean).join('\n');
    if (detalle) altura = parrafo(detalle, margen, altura, cuerpo, { tamano: 17, color: tenue });
    altura += 19;

    const columnas = [[margen + 14, 'Descripción'], [margen + 402, 'Cant.'], [margen + 539, 'P. unitario'], [derecha - 14, 'Subtotal']];
    caja(margen, altura, cuerpo, 43, fondo);
    columnas.forEach(([inicio, etiqueta], indice) => escribir(etiqueta, inicio, altura + 11, { tamano: 15, peso: 800, color: azul, alinear: indice ? 'right' : 'left' }));
    altura += 43;
    for (const fila of datos.filas) {
      const top = altura + 12;
      const fin = parrafo(fila.descripcion, columnas[0][0], top, 304, { tamano: 17, peso: 650 });
      [formatoMonto.format(fila.unidades), pesos(fila.precio), pesos(fila.unidades * fila.precio)].forEach((valor, indice) => {
        escribir(valor, columnas[indice + 1][0], top, { tamano: 16, peso: indice === 2 ? 750 : 450, alinear: 'right' });
      });
      altura = fin + 10;
      caja(margen, altura, cuerpo, 1, borde);
    }
    altura += 18;
    caja(margen, altura, cuerpo, 70, marino);
    caja(margen, altura, 3, 70, naranja);
    escribir('TOTAL A ABONAR · ARS', margen + 20, altura + 25, { tamano: 16, peso: 700, color: '#e4eefc' });
    escribir(pesos(datos.total), derecha - 18, altura + 12, { tamano: 38, color: '#fff', alinear: 'right', familia: tipografiaImporte });
    altura += 94;

    if (!datos.propia) {
      const estiloAviso = { tamano: 16, color: tenue };
      const posicionAviso = altura + 69;
      const fin = medir ? parrafo(avisoCobertura, margen + 17, posicionAviso, cuerpo - 34, estiloAviso) : finAvisoCobertura;
      if (medir) finAvisoCobertura = fin;
      caja(margen, altura, cuerpo, fin - altura + 12, '#fff7ed');
      caja(margen, altura, 3, fin - altura + 12, naranja);
      escribir('COBERTURA DE RESPALDO · NO SE COBRA', margen + 17, altura + 13, { tamano: 14, peso: 750, color: '#874100' });
      escribir(`${pesos(datos.seguro)} por unidad`, margen + 17, altura + 36, { tamano: 19, peso: 700 });
      if (!medir) parrafo(avisoCobertura, margen + 17, posicionAviso, cuerpo - 34, estiloAviso);
      altura = fin + 34;
    }
    epigrafe('CONDICIONES', altura);
    altura += 25;
    altura = parrafo('• Validez: 5 días desde la emisión.\n• Seña del 50% para iniciar la producción. Saldo contra entrega.\n• Hilos de poliéster industriales.', margen, altura, cuerpo, { tamano: 17, color: tenue });
    altura += 18;
    escribir(datos.propia ? 'Prenda de fabricación propia:' : '¿Qué es una prenda de tercero?', margen, altura, { tamano: 17, peso: 800 });
    altura += 25;
    altura = parrafo(datos.propia
      ? 'La prenda es provista por CGC Bordados. Por lo tanto, no aplica seguro de prenda de tercero.'
      : 'Es la prenda que el cliente entrega al taller para ser bordada. CGC Bordados cuenta con un seguro de reposición en efectivo ante daños accidentales de fábrica o máquina. El valor del seguro no se cobra como ítem adicional dentro del presupuesto: actúa exclusivamente como respaldo del taller para cubrir imprevistos sobre la prenda del cliente.', margen, altura, cuerpo, { tamano: 16, color: tenue });
    altura += 20;
    caja(0, altura, ancho, 98, fondo);
    caja(margen, altura, cuerpo, 1, borde);
    escribir('CGC Bordados · San Miguel de Tucumán', margen, altura + 16, { tamano: 16, peso: 700, color: marino });
    escribir(direccionTaller, margen, altura + 41, { tamano: 16, color: tenue });
    escribir(`WhatsApp: ${whatsappTaller}`, margen, altura + 64, { tamano: 16, peso: 600, color: marino });
    return altura + 98;
  }

  let finAvisoCobertura;
  const alto = componer(true);
  preview.width = ancho * 2;
  preview.height = alto * 2;
  contexto.scale(2, 2);
  contexto.textBaseline = 'top';
  contexto.fillStyle = '#fff';
  contexto.fillRect(0, 0, ancho, alto);
  componer(false);
}

function estado(mensaje, error = false) {
  const salida = byId('estado');
  salida.textContent = mensaje;
  salida.toggleAttribute('data-error', error);
}

function descargar() {
  return new Promise((resolver, rechazar) => {
    preview.toBlob(archivo => {
      if (!archivo) { rechazar(new Error('PNG')); return; }
      const enlace = document.createElement('a');
      const url = URL.createObjectURL(archivo);
      enlace.href = url;
      enlace.download = `CGC-Cotizacion-${emitida.numero}.png`;
      enlace.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      resolver();
    }, 'image/png');
  });
}

form.addEventListener('input', () => {
  if (emitida) return;
  form.querySelectorAll('[data-manual] input, #cot-otra-prenda').forEach(input => input.setCustomValidity(''));
  actualizar();
});

lineas.addEventListener('click', evento => {
  const boton = evento.target.closest('[data-quitar]');
  if (!boton || lineas.children.length <= 1) return;
  boton.closest('.cot-linea').remove();
  actualizar();
  byId('agregar').focus();
});

byId('agregar').addEventListener('click', () => agregarLinea(true));

form.addEventListener('submit', async evento => {
  evento.preventDefault();
  const boton = byId('exportar');
  if (boton.disabled) return;
  if (!emitida) {
    const manuales = [...form.querySelectorAll('[data-manual] input, #cot-otra-prenda')];
    const incompleto = manuales.find(input => !input.disabled && !input.value.trim());
    if (incompleto) {
      incompleto.setCustomValidity('Completá este campo para la opción Otro.');
      incompleto.reportValidity();
      return;
    }
  }
  boton.disabled = true;
  byId('nueva').disabled = true;
  try {
    if (!emitida) {
      const borrador = leerBorrador();
      byId('fields').disabled = true;
      estado('Asignando el número de cotización…');
      solicitud ||= crypto.randomUUID();
      const respuesta = await fetch('/api/cotizaciones', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ solicitud }), signal: AbortSignal.timeout(15000),
      });
      if (!respuesta.ok) throw new Error('Numeración');
      const { numero } = await respuesta.json();
      if (!Number.isInteger(numero) || numero < 4644) throw new Error('Numeración');
      emitida = { ...borrador, numero };
      boton.textContent = 'Descargar PNG nuevamente';
      byId('nueva').hidden = false;
      actualizar();
    }
    await descargar();
    estado(`Cotización N° ${emitida.numero} emitida. Podés descargarla nuevamente sin cambiar el número.`);
  } catch {
    estado(emitida ? 'La cotización se emitió, pero no se pudo descargar. Volvé a intentar.' : 'No se pudo confirmar el número. El borrador sigue intacto; volvé a intentar.', true);
  } finally {
    boton.disabled = false;
    byId('nueva').disabled = false;
    byId('fields').disabled = Boolean(emitida);
  }
});

byId('nueva').addEventListener('click', () => {
  emitida = solicitud = undefined;
  byId('fields').disabled = false;
  form.reset();
  lineas.replaceChildren();
  agregarLinea();
  byId('exportar').textContent = 'Emitir y descargar PNG';
  byId('nueva').hidden = true;
  estado('El número se asigna al emitir, no al editar el borrador.');
  byId('cliente').focus();
});

const marca = document.getElementById('logo');
const cargarLogo = () => { logo = marca; actualizar(); };
if (marca.complete && marca.naturalWidth) logo = marca;
else marca.addEventListener('load', cargarLogo, { once: true });
agregarLinea();
document.querySelector('[data-t="cotizaciones"]').addEventListener('click', actualizar);
