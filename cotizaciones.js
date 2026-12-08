const byId = id => document.getElementById(`cot-${id}`);
const form = byId('form');
const prendas = byId('prendas');
const preview = byId('preview');
const direccionTaller = byId('direccion').textContent;
const whatsappTaller = byId('whatsapp').textContent;
const avisoCobertura = byId('seguro-aviso').textContent;
const ubicaciones = new Map([
  ['Pecho izquierdo', 'el pecho izquierdo'], ['Corazón', 'el corazón'], ['Pecho derecho', 'el pecho derecho'],
  ['Espalda', 'la espalda'], ['Manga izquierda', 'la manga izquierda'], ['Manga derecha', 'la manga derecha'],
  ['Frente de gorra', 'el frente de la gorra'], ['Lateral de gorra', 'el lateral de la gorra'], ['Nuca', 'la nuca'], ['Otro', ''],
]);
const tiposPrenda = ['Remera', 'Chomba', 'Gorra', 'Delantal', 'Musculosa', 'Buzo'];
const fechaLocal = new Intl.DateTimeFormat('es-AR', { timeZone: 'America/Argentina/Tucuman', day: '2-digit', month: '2-digit', year: 'numeric' });
const fechaIso = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Tucuman' });
const formatoMonto = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });
const formatoMedida = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 });
const pesos = centavos => `$${formatoMonto.format(centavos / 100)}`;
const cantidad = input => Math.max(0, Math.trunc(input.valueAsNumber || 0));
const centavos = input => Math.max(0, Math.round((input.valueAsNumber || 0) * 100));
let emitida;
let solicitud;
let editando = false;
let logo;
let identificador = 0;

function htmlLinea() {
  const id = `cot-bordado-${++identificador}`;
  return `<div class="bd cot-linea">
    <div class="cot-linea-cab"><strong></strong><button type="button" class="s" data-quitar>Quitar</button></div>
    <div data-combinada hidden><label class="cot-combo"><input type="checkbox" data-campo="incluyePrenda" disabled><span><strong>Incluir la prenda en este precio</strong><small>Un solo precio unitario por la prenda y este bordado.</small></span></label></div>
    <div class="g">
      <div><label for="${id}-ubicacion">Ubicación</label><select id="${id}-ubicacion" data-campo="ubicacion">${[...ubicaciones.keys()].map(zona => `<option>${zona}</option>`).join('')}</select></div>
      <div data-manual hidden><label for="${id}-otra">Especificá la ubicación</label><input id="${id}-otra" data-campo="otra" maxlength="80" placeholder="Ej. Bolsillo lateral" required disabled></div>
      <div><label for="${id}-tamano">Tamaño (cm)</label><input id="${id}-tamano" data-campo="tamano" type="number" min="0.1" max="999" step="0.1" placeholder="Ej. 8" required></div>
      <div><label for="${id}-cantidad" data-etiqueta-cantidad>Cantidad de bordados</label><input id="${id}-cantidad" data-campo="cantidad" type="number" min="1" max="99999" value="1" required></div>
      <div><label for="${id}-precio" data-etiqueta-precio>Precio por bordado ($)</label><input id="${id}-precio" data-campo="precio" type="number" min="0" max="9999999.99" step="0.01" value="0" required></div>
    </div>
    <div class="cot-linea-total">Subtotal <output>$0</output></div>
  </div>`;
}

function agregarPrenda(enfocar = false) {
  const id = ++identificador;
  const tarjeta = document.createElement('div');
  tarjeta.className = 'card cot-prenda';
  tarjeta.dataset.prenda = '';
  tarjeta.innerHTML = `
    <div class="cot-linea-cab"><h2>Prenda</h2><button type="button" class="s" data-quitar-prenda>Quitar prenda</button></div>
    <fieldset class="cot-toggle"><legend>¿Quién provee la prenda?</legend>
      <label><input type="radio" name="cot-tipo-${id}" value="tercero" checked><span><strong>Prenda de tercero</strong><small>La trae el cliente</small></span></label>
      <label><input type="radio" name="cot-tipo-${id}" value="propia"><span><strong>Fabricación propia</strong><small>La provee CGC Bordados</small></span></label>
    </fieldset>
    <div class="g">
      <div><label for="cot-prenda-${id}">Tipo de prenda</label><select id="cot-prenda-${id}" data-campo="prenda">${tiposPrenda.map(tipo => `<option>${tipo}</option>`).join('')}<option value="otro">Otro</option></select></div>
      <div data-cantidad-manual><label for="cot-cantidad-${id}">Cantidad de prendas</label><input id="cot-cantidad-${id}" data-campo="cantidad" type="number" value="1" required min="1" max="99999"></div>
      <div data-cantidad-combinada hidden><label>Cantidad de prendas</label><output data-cantidad-calculada></output><small class="w">Se calcula a partir de las líneas que incluyen la prenda.</small></div>
    </div>
    <div data-prenda-manual hidden><label for="cot-otra-${id}">Especificá el tipo de prenda</label><input id="cot-otra-${id}" data-campo="otraPrenda" maxlength="80" placeholder="Ej. Campera softshell" required disabled></div>
    <div data-tercero class="cot-coverage"><label for="cot-seguro-${id}">Cobertura por unidad ($)</label><input id="cot-seguro-${id}" data-campo="seguro" type="number" value="0" min="0" max="9999999.99" step="0.01"><p class="w">Es un respaldo por cada prenda. No se suma al importe a abonar.</p><p class="cot-note">${avisoCobertura}</p></div>
    <div data-propia class="g" hidden>
      <div><label for="cot-color-${id}">Color (opcional)</label><input id="cot-color-${id}" data-campo="color" maxlength="60" placeholder="Ej. Negro" disabled></div>
      <div><label for="cot-talle-${id}">Talles (opcional)</label><select id="cot-talle-${id}" data-campo="talle" disabled><option value="">Sin especificar</option><option>S-M-L-XL-XXL</option><option>TALLES ESPECIALES</option><option>S AL 4XL</option></select></div>
    </div>
    <label for="cot-obs-${id}">Observaciones de la prenda</label><textarea id="cot-obs-${id}" data-campo="obs" rows="2" maxlength="200" placeholder="Detalles para el cliente (opcional)"></textarea>
    <div data-lineas></div>
    <button type="button" class="s" data-agregar-linea>+ Agregar bordado</button>`;
  prendas.append(tarjeta);
  agregarLinea(tarjeta, enfocar);
  actualizar();
  if (enfocar) tarjeta.querySelector('select').focus();
}

function agregarLinea(tarjeta, enfocar = false) {
  const contenedor = tarjeta.querySelector('[data-lineas]');
  const linea = document.createElement('div');
  linea.innerHTML = htmlLinea();
  const nodo = linea.firstElementChild;
  contenedor.append(nodo);
  actualizar();
  if (enfocar) nodo.querySelector('select').focus();
}

function mostrar(contenedor, visible) {
  if (!contenedor) return;
  contenedor.hidden = !visible;
  contenedor.querySelectorAll('input, select, textarea').forEach(control => { control.disabled = !visible; });
}

function leerPrenda(tarjeta, indice) {
  const campo = clave => tarjeta.querySelector(`[data-campo="${clave}"]`);
  const propia = tarjeta.querySelector('input[type="radio"]:checked')?.value === 'propia';
  const otraPrenda = campo('prenda').value === 'otro';
  mostrar(tarjeta.querySelector('[data-prenda-manual]'), otraPrenda);
  mostrar(tarjeta.querySelector('[data-propia]'), propia);
  mostrar(tarjeta.querySelector('[data-tercero]'), !propia);
  const nombrePrenda = (otraPrenda ? campo('otraPrenda').value.trim() : campo('prenda').value.trim()) || 'Prenda por definir';
  const filas = [];
  const lineas = [];
  [...tarjeta.querySelectorAll('.cot-linea')].forEach((linea, numero) => {
    const dato = clave => linea.querySelector(`[data-campo="${clave}"]`);
    const ubicacion = dato('ubicacion').value;
    const manual = ubicacion === 'Otro';
    mostrar(linea.querySelector('[data-manual]'), manual);
    mostrar(linea.querySelector('[data-combinada]'), propia);
    const incluyePrenda = propia && dato('incluyePrenda').checked;
    linea.querySelector('.cot-linea-cab strong').textContent = `${incluyePrenda ? 'Prenda con bordado' : 'Bordado'} ${numero + 1}`;
    linea.querySelector('[data-etiqueta-cantidad]').textContent = incluyePrenda ? 'Cantidad de prendas bordadas' : 'Cantidad de bordados';
    linea.querySelector('[data-etiqueta-precio]').textContent = incluyePrenda ? 'Precio por prenda con bordado ($)' : 'Precio por bordado ($)';
    const quitar = linea.querySelector('[data-quitar]');
    quitar.hidden = tarjeta.querySelectorAll('.cot-linea').length === 1;
    const zona = manual ? dato('otra').value.trim() : ubicacion;
    const tamano = dato('tamano').valueAsNumber;
    const unidades = cantidad(dato('cantidad'));
    const precio = centavos(dato('precio'));
    linea.querySelector('output').textContent = pesos(unidades * precio);
    const descripcionBase = incluyePrenda
      ? `${nombrePrenda} con bordado${zona ? ` en ${ubicaciones.get(ubicacion) || zona}` : ' (ubicación por definir)'}`
      : `Bordado · ${zona || 'Ubicación por definir'}`;
    const descripcion = `${descripcionBase}${tamano > 0 ? ` (hasta ${formatoMedida.format(tamano)} cm)` : ''}`;
    filas.push({ descripcion, unidades, precio, incluyePrenda });
    lineas.push({
      ubicacion: zona,
      tamano: tamano > 0 ? tamano : null,
      cantidad: unidades,
      precio: precio / 100,
      incluyePrenda,
      descripcion,
    });
  });
  const combinadas = filas.filter(fila => fila.incluyePrenda);
  const cantidadPrendas = combinadas.length ? combinadas.reduce((suma, fila) => suma + fila.unidades, 0) : cantidad(campo('cantidad'));
  mostrar(tarjeta.querySelector('[data-cantidad-manual]'), !combinadas.length);
  const combinada = tarjeta.querySelector('[data-cantidad-combinada]');
  combinada.hidden = !combinadas.length;
  tarjeta.querySelector('[data-cantidad-calculada]').textContent = formatoMonto.format(cantidadPrendas);
  tarjeta.querySelector('h2').textContent = `Prenda ${indice + 1}`;
  const quitarPrenda = tarjeta.querySelector('[data-quitar-prenda]');
  quitarPrenda.hidden = prendas.children.length === 1;
  return {
    propia, nombrePrenda, cantidadPrendas, filas, lineas,
    observaciones: campo('obs').value.trim(),
    seguro: propia ? 0 : centavos(campo('seguro')),
    seguroPesos: propia ? 0 : centavos(campo('seguro')) / 100,
    color: propia ? campo('color').value.trim() : '',
    talle: propia ? campo('talle').value.trim() : '',
  };
}

function leerBorrador() {
  const lista = [...prendas.children].map(leerPrenda);
  const filas = [];
  for (const prenda of lista) {
    const detalle = [prenda.color && `Color: ${prenda.color}`, prenda.talle && `Talles: ${prenda.talle}`, prenda.observaciones].filter(Boolean).join(' · ');
    filas.push({
      titulo: true,
      descripcion: `${prenda.nombrePrenda} · ${prenda.cantidadPrendas} u · ${prenda.propia ? 'Fabricación propia' : 'Prenda de tercero'}${detalle ? ` · ${detalle}` : ''}`,
    });
    filas.push(...prenda.filas);
  }
  const matriz = centavos(byId('matriz'));
  if (matriz > 0) filas.push({ descripcion: 'Matriz / digitalización', unidades: 1, precio: matriz, incluyePrenda: false });
  byId('agregar-prenda').disabled = lista.length >= 10;
  const costo = byId('costo').value === '' ? null : Math.max(0, byId('costo').valueAsNumber || 0);
  return {
    fecha: emitida?.fecha || fechaLocal.format(new Date()),
    fechaISO: emitida?.fechaISO || fechaIso.format(new Date()),
    prendas: lista,
    filas,
    total: filas.reduce((suma, fila) => suma + (fila.titulo ? 0 : fila.unidades * fila.precio), 0),
    cliente: byId('cliente').value.trim(),
    telefono: byId('tel').value.trim(),
    whatsapp: byId('wa').value.trim(),
    mail: byId('mail').value.trim(),
    datos: byId('datos').value.trim(),
    matrizPesos: matriz / 100,
    costoEstimado: costo,
    numero: emitida?.numero,
  };
}

function actualizar() {
  if (!prendas) return;
  const datos = emitida && !editando ? { ...emitida, fecha: emitida.fecha } : leerBorrador();
  if (emitida && !editando) {
    byId('fecha').textContent = emitida.fecha;
    byId('numero').textContent = `N° ${emitida.numero}`;
    byId('total').textContent = pesos(emitida.total);
    preview.setAttribute('aria-label', `Vista previa de la cotización N° ${emitida.numero} de CGC Bordados. Total a abonar: ${pesos(emitida.total)}.`);
    dibujar(emitida);
    return;
  }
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
  let altoSeguro = 0;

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
      for (const parte of String(valor).split('\n')) {
        let linea = '';
        for (const palabra of parte.trim().split(/\s+/u).filter(Boolean)) {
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
    if (datos.cliente || datos.telefono || datos.whatsapp || datos.mail || datos.datos) {
      epigrafe('DESTINATARIO', altura);
      altura += 22;
      if (datos.cliente) altura = parrafo(datos.cliente, margen, altura, anchoDestinatario, { tamano: 20, peso: 700 });
      if (datos.telefono) altura = parrafo(`Teléfono: ${datos.telefono}`, margen, altura, anchoDestinatario, { tamano: 16, color: tenue });
      if (datos.whatsapp) altura = parrafo(`WhatsApp: ${datos.whatsapp}`, margen, altura, anchoDestinatario, { tamano: 16, color: tenue });
      if (datos.mail) altura = parrafo(`Mail: ${datos.mail}`, margen, altura, anchoDestinatario, { tamano: 16, color: tenue });
      if (datos.datos) altura = parrafo(datos.datos, margen, altura, anchoDestinatario, { tamano: 16, color: tenue });
    }
    const finDatos = Math.max(altura, inicioDatos + 82);
    caja(separadorDatos, inicioDatos, 1, finDatos - inicioDatos, borde);
    caja(margen, finDatos + 16, cuerpo, 1, borde);
    altura = finDatos + 35;
    epigrafe('DETALLE DEL PEDIDO', altura);
    altura += 23;
    const resumen = datos.prendas.length === 1
      ? `${datos.prendas[0].nombrePrenda} · ${datos.prendas[0].cantidadPrendas} u`
      : `${datos.prendas.length} prendas en el mismo presupuesto`;
    altura = parrafo(resumen, margen, altura, cuerpo, { tamano: 22, peso: 750 });
    const tipos = [...new Set(datos.prendas.map(prenda => prenda.propia ? 'Prenda de fabricación propia' : 'Servicio de bordado · Prenda provista por el cliente'))];
    altura = parrafo(tipos.join('\n'), margen, altura, cuerpo, { tamano: 17, color: tenue });
    altura += 19;
    const columnas = [[margen + 14, 'Descripción'], [margen + 402, 'Cant.'], [margen + 539, 'P. unitario'], [derecha - 14, 'Subtotal']];
    caja(margen, altura, cuerpo, 43, fondo);
    columnas.forEach(([inicio, etiqueta], indice) => escribir(etiqueta, inicio, altura + 11, { tamano: 15, peso: 800, color: azul, alinear: indice ? 'right' : 'left' }));
    altura += 43;
    const notaMatriz = 'Es la preparación digital de tu logo o diseño para que la máquina bordadora pueda leerlo y bordarlo. Se paga una sola vez por logo: en tus próximos pedidos con el mismo diseño no se vuelve a cobrar.';
    const hayMatriz = Number(datos.matrizPesos) > 0 || datos.filas.some(fila => fila.descripcion === 'Matriz / digitalización' && fila.precio > 0);
    for (const fila of datos.filas) {
      if (!fila.titulo && fila.descripcion === 'Matriz / digitalización' && !(fila.precio > 0)) continue;
      if (fila.titulo) {
        altura += 8;
        const finTitulo = medir
          ? parrafo(fila.descripcion, margen + 12, altura + 8, cuerpo - 24, { tamano: 16, peso: 800, color: marino })
          : altura + (fila.altoTitulo || 32);
        const altoTitulo = Math.max(32, (medir ? finTitulo : altura + fila.altoTitulo) - altura);
        if (medir) fila.altoTitulo = altoTitulo;
        caja(margen, altura, cuerpo, fila.altoTitulo || altoTitulo, '#fff7ed');
        if (!medir) parrafo(fila.descripcion, margen + 12, altura + 8, cuerpo - 24, { tamano: 16, peso: 800, color: marino });
        altura += fila.altoTitulo || altoTitulo;
        continue;
      }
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
    const terceros = datos.prendas.filter(prenda => !prenda.propia);
    if (terceros.length) {
      const textoSeguro = `${terceros.map(prenda => `${prenda.nombrePrenda}: ${pesos(prenda.seguro)} por unidad`).join('\n')}\n${avisoCobertura}`;
      if (medir) {
        const fin = parrafo(textoSeguro, margen + 17, altura + 40, cuerpo - 34, { tamano: 16, color: tenue });
        altoSeguro = fin - altura + 16;
      }
      caja(margen, altura, cuerpo, altoSeguro, '#fff7ed');
      caja(margen, altura, 3, altoSeguro, naranja);
      escribir('COBERTURA DE RESPALDO · NO SE COBRA', margen + 17, altura + 13, { tamano: 14, peso: 750, color: '#874100' });
      if (!medir) parrafo(textoSeguro, margen + 17, altura + 40, cuerpo - 34, { tamano: 16, color: tenue });
      altura += altoSeguro + 22;
    }
    epigrafe('CONDICIONES', altura);
    altura += 25;
    altura = parrafo('• Validez: 5 días desde la emisión.\n• Seña del 50% para iniciar la producción. Saldo contra entrega.\n• Hilos de poliéster industriales.', margen, altura, cuerpo, { tamano: 17, color: tenue });
    altura += 18;
    const hayPropia = datos.prendas.some(prenda => prenda.propia);
    const hayTercero = terceros.length > 0;
    if (hayPropia) {
      escribir('Prenda de fabricación propia:', margen, altura, { tamano: 17, peso: 800 });
      altura += 25;
      altura = parrafo('La prenda es provista por CGC Bordados. Por lo tanto, no aplica seguro de prenda de tercero.', margen, altura, cuerpo, { tamano: 16, color: tenue });
      altura += 12;
    }
    if (hayTercero) {
      escribir('¿Qué es una prenda de tercero?', margen, altura, { tamano: 17, peso: 800 });
      altura += 25;
      altura = parrafo('Es la prenda que el cliente entrega al taller para ser bordada. CGC Bordados cuenta con un seguro de reposición en efectivo ante daños accidentales de fábrica o máquina. El valor del seguro no se cobra como ítem adicional dentro del presupuesto: actúa exclusivamente como respaldo del taller para cubrir imprevistos sobre la prenda del cliente.', margen, altura, cuerpo, { tamano: 16, color: tenue });
    }
    if (hayMatriz) {
      altura += 18;
      escribir('¿Qué es la matriz de bordado?', margen, altura, { tamano: 17, peso: 800 });
      altura += 25;
      altura = parrafo(notaMatriz, margen, altura, cuerpo, { tamano: 16, color: tenue });
    }
    altura += 20;
    caja(0, altura, ancho, 98, fondo);
    caja(margen, altura, cuerpo, 1, borde);
    escribir('CGC Bordados · San Miguel de Tucumán', margen, altura + 16, { tamano: 16, peso: 700, color: marino });
    escribir(direccionTaller, margen, altura + 41, { tamano: 16, color: tenue });
    escribir(`WhatsApp: ${whatsappTaller}`, margen, altura + 64, { tamano: 16, peso: 600, color: marino });
    return altura + 98;
  }

  const alto = componer(true);
  preview.width = ancho * 2;
  preview.height = alto * 2;
  contexto.setTransform(1, 0, 0, 1, 0, 0);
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

function mostrarAcciones(emitido) {
  byId('descargar').hidden = !emitido || editando;
  byId('editar').hidden = !emitido || editando;
  byId('nueva').hidden = !emitido;
  byId('exportar').textContent = !emitido ? 'Emitir cotización' : editando ? 'Guardar cambios' : 'Emitir cotización';
  byId('exportar').hidden = Boolean(emitido && !editando);
}

function payload(borrador) {
  return {
    solicitud,
    fecha: borrador.fechaISO,
    cliente: borrador.cliente,
    telefono: borrador.telefono,
    whatsapp: borrador.whatsapp,
    mail: borrador.mail,
    datos: borrador.datos,
    costoEstimado: borrador.costoEstimado,
    matriz: borrador.matrizPesos,
    items: borrador.prendas.map(prenda => ({
      tipoServicio: prenda.propia ? 'propia' : 'tercero',
      prenda: prenda.nombrePrenda,
      cantidad: Math.max(1, prenda.cantidadPrendas),
      color: prenda.color,
      talle: prenda.talle,
      observaciones: prenda.observaciones,
      seguro: prenda.seguroPesos,
      lineas: prenda.lineas,
    })),
  };
}

function fijarEmitida(borrador, guardada) {
  emitida = {
    ...borrador,
    numero: guardada.numero,
    total: Math.round(guardada.total * 100),
    fecha: borrador.fecha,
    fechaISO: guardada.fecha,
  };
  editando = false;
  mostrarAcciones(true);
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

function incompleto() {
  const manuales = [...form.querySelectorAll('[data-manual] input, [data-campo="otraPrenda"]')];
  const campo = manuales.find(input => !input.disabled && !input.value.trim());
  if (!campo) return false;
  campo.setCustomValidity('Completá este campo para la opción Otro.');
  campo.reportValidity();
  return true;
}

form.addEventListener('input', () => {
  form.querySelectorAll('[data-manual] input, [data-campo="otraPrenda"]').forEach(input => input.setCustomValidity(''));
  if (emitida && !editando) return;
  actualizar();
});

prendas.addEventListener('click', evento => {
  const quitarLinea = evento.target.closest('[data-quitar]');
  if (quitarLinea) {
    const tarjeta = quitarLinea.closest('[data-prenda]');
    if (tarjeta.querySelectorAll('.cot-linea').length <= 1) return;
    quitarLinea.closest('.cot-linea').remove();
    actualizar();
    return;
  }
  const quitarPrenda = evento.target.closest('[data-quitar-prenda]');
  if (quitarPrenda && prendas.children.length > 1) {
    quitarPrenda.closest('[data-prenda]').remove();
    actualizar();
    return;
  }
  const agregar = evento.target.closest('[data-agregar-linea]');
  if (agregar) agregarLinea(agregar.closest('[data-prenda]'), true);
});

byId('agregar-prenda').addEventListener('click', () => agregarPrenda(true));

form.addEventListener('submit', async evento => {
  evento.preventDefault();
  const boton = byId('exportar');
  if (boton.disabled || boton.hidden) return;
  if (incompleto()) return;
  boton.disabled = true;
  try {
    const borrador = leerBorrador();
    solicitud ||= crypto.randomUUID();
    if (!emitida) {
      estado('Guardando la cotización…');
      const guardada = await window.cgc.emitirCotizacion(payload(borrador));
      fijarEmitida(borrador, guardada);
      byId('fields').disabled = true;
      actualizar();
      recordarCotizacion(guardada);
      estado(`Cotización N° ${guardada.numero} guardada. Podés descargarla, empezar otra o editar esta.`);
    } else if (editando) {
      estado('Guardando los cambios…');
      const guardada = await window.cgc.editarCotizacion(emitida.numero, payload({ ...borrador, fechaISO: emitida.fechaISO }));
      fijarEmitida({ ...borrador, fecha: emitida.fecha, fechaISO: emitida.fechaISO }, guardada);
      byId('fields').disabled = true;
      actualizar();
      recordarCotizacion(guardada);
      estado(`Cotización N° ${guardada.numero} actualizada. El número no cambió.`);
    }
  } catch (error) {
    estado(error.message || 'No se pudo guardar. El borrador sigue en esta pantalla.', true);
  } finally {
    boton.disabled = false;
  }
});

byId('descargar').addEventListener('click', async () => {
  const boton = byId('descargar');
  boton.disabled = true;
  try {
    await descargar();
    estado(`Cotización N° ${emitida.numero} descargada.`);
  } catch {
    estado('La cotización está guardada, pero no se pudo descargar. Volvé a intentar.', true);
  } finally {
    boton.disabled = false;
  }
});

function habilitarComercial(activo) {
  document.querySelectorAll('#cot-prendas input, #cot-prendas select, #cot-prendas textarea, #cot-prendas button, #cot-matriz, #cot-costo, #cot-agregar-prenda').forEach(control => { control.disabled = !activo; });
}

function cargarItem(item) {
  agregarPrenda(false);
  const tarjeta = prendas.lastElementChild;
  const campo = clave => tarjeta.querySelector(`[data-campo="${clave}"]`);
  const propia = item.tipoServicio === 'propia';
  const radio = tarjeta.querySelector(`input[value="${propia ? 'propia' : 'tercero'}"]`);
  if (radio) radio.checked = true;
  const conocida = tiposPrenda.includes(item.prenda);
  campo('prenda').value = conocida ? item.prenda : 'otro';
  if (!conocida) campo('otraPrenda').value = item.prenda || '';
  campo('cantidad').value = item.cantidad || 1;
  campo('seguro').value = item.seguro || 0;
  campo('color').value = item.color || '';
  if (item.talle && ![...campo('talle').options].some(opcion => opcion.value === item.talle)) {
    const extra = document.createElement('option');
    extra.value = item.talle;
    extra.textContent = item.talle;
    campo('talle').append(extra);
  }
  campo('talle').value = item.talle || '';
  campo('obs').value = item.observaciones || '';
  const lineas = item.lineas?.length ? item.lineas : [{ ubicacion: 'Pecho izquierdo', cantidad: 1, precio: 0 }];
  lineas.forEach((linea, indice) => {
    if (indice > 0) agregarLinea(tarjeta, false);
    const nodo = tarjeta.querySelectorAll('.cot-linea')[indice];
    const dato = clave => nodo.querySelector(`[data-campo="${clave}"]`);
    const conocidaZona = ubicaciones.has(linea.ubicacion);
    dato('ubicacion').value = conocidaZona ? linea.ubicacion : 'Otro';
    if (!conocidaZona) dato('otra').value = linea.ubicacion || '';
    dato('tamano').value = linea.tamano ?? '';
    dato('cantidad').value = linea.cantidad || 1;
    dato('precio').value = linea.precio || 0;
    dato('incluyePrenda').checked = Boolean(linea.incluyePrenda);
  });
}

function recordarCotizacion(guardada) {
  const datos = window.__cgcDatos || { cotizaciones: [] };
  const lista = datos.cotizaciones || [];
  const indice = lista.findIndex(item => item.numero === guardada.numero);
  if (indice >= 0) lista[indice] = { ...lista[indice], ...guardada };
  else lista.unshift(guardada);
  datos.cotizaciones = lista;
  window.__cgcDatos = datos;
  pintarCotizaciones();
}

function volcarCotizacion(guardada) {
  editando = true;
  solicitud = guardada.solicitud;
  byId('fields').disabled = false;
  habilitarComercial(true);
  form.reset();
  prendas.replaceChildren();
  byId('cliente').value = guardada.cliente || '';
  byId('tel').value = guardada.telefono || '';
  byId('wa').value = guardada.whatsapp || '';
  byId('mail').value = guardada.mail || '';
  byId('datos').value = guardada.datos || '';
  byId('matriz').value = guardada.matriz ?? 0;
  if (guardada.costoEstimado != null && byId('costo')) byId('costo').value = guardada.costoEstimado;
  (guardada.items || []).forEach(cargarItem);
  if (!prendas.children.length) agregarPrenda();
  const fecha = new Date(`${guardada.fecha}T12:00:00`);
  emitida = {
    numero: guardada.numero,
    fecha: Number.isNaN(fecha.getTime()) ? guardada.fecha : fechaLocal.format(fecha),
    fechaISO: guardada.fecha,
    total: Math.round((guardada.total || 0) * 100),
  };
  const convertida = guardada.estado === 'convertida';
  if (convertida) habilitarComercial(false);
  mostrarAcciones(true);
  if (convertida) byId('exportar').textContent = 'Guardar contacto';
  actualizar();
  estado(convertida
    ? `La cotización N° ${guardada.numero} ya es un pedido. Podés completar teléfono, WhatsApp y mail.`
    : `Estás editando la cotización N° ${guardada.numero}. El número no cambia.`);
  byId('cliente').focus();
}

async function abrirNumero(numero) {
  const mensaje = document.getElementById('cot-abrir-msg');
  if (!numero) {
    if (mensaje) mensaje.textContent = 'Escribí el número de cotización.';
    return;
  }
  if (mensaje) mensaje.textContent = 'Buscando…';
  try {
    const guardada = await window.cgc.obtenerCotizacion(numero);
    volcarCotizacion(guardada);
    if (mensaje) mensaje.textContent = '';
  } catch (error) {
    if (mensaje) mensaje.textContent = error.message || 'No se encontró esa cotización.';
  }
}

function escaparCot(valor) {
  return String(valor ?? '').replace(/[&<>"]/g, caracter => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[caracter]));
}

let filtroNumero = null;
let cotizacionBuscada = null;

function cotizacionesOrdenadas() {
  return [...(window.__cgcDatos?.cotizaciones || [])].sort((a, b) => Number(b.numero) - Number(a.numero));
}

function pintarCotizaciones() {
  const cuerpo = document.getElementById('cot-lista');
  if (!cuerpo) return;
  const todas = cotizacionesOrdenadas();
  const encontrada = filtroNumero == null ? null : todas.find(item => Number(item.numero) === filtroNumero) || (Number(cotizacionBuscada?.numero) === filtroNumero ? cotizacionBuscada : null);
  const lista = filtroNumero == null ? todas.slice(0, 5) : (encontrada ? [encontrada] : []);
  const contacto = item => [item.telefono, item.whatsapp && `WhatsApp ${item.whatsapp}`, item.mail].filter(Boolean).join(' · ') || '—';
  cuerpo.innerHTML = lista.length
    ? lista.map(item => `<tr><td>${item.numero}</td><td>${escaparCot(item.cliente) || '—'}</td><td>${escaparCot(contacto(item))}</td><td>$${Number(item.total || 0).toLocaleString('es-AR')}</td><td>${item.estado === 'convertida' ? 'Es un pedido' : 'Emitida'}</td><td><button type="button" class="s" data-cot="${item.numero}">Editar</button></td></tr>`).join('')
    : `<tr><td colspan="6">${filtroNumero == null ? 'Todavía no hay cotizaciones guardadas.' : 'No hay una cotización con ese número.'}</td></tr>`;
}

async function buscarCotizacion() {
  const entrada = document.getElementById('cot-abrir-n');
  const mensaje = document.getElementById('cot-abrir-msg');
  const crudo = (entrada?.value || '').trim();
  if (!crudo) {
    filtroNumero = null;
    cotizacionBuscada = null;
    if (mensaje) mensaje.textContent = '';
    pintarCotizaciones();
    return;
  }
  const numero = Math.trunc(Number(crudo));
  if (!Number.isInteger(numero) || numero < 1) {
    if (mensaje) mensaje.textContent = 'Escribí el número de cotización.';
    return;
  }
  filtroNumero = numero;
  if (cotizacionesOrdenadas().some(item => Number(item.numero) === numero)) {
    cotizacionBuscada = null;
    if (mensaje) mensaje.textContent = '';
    pintarCotizaciones();
    return;
  }
  if (mensaje) mensaje.textContent = 'Buscando…';
  try {
    cotizacionBuscada = await window.cgc.obtenerCotizacion(numero);
    if (mensaje) mensaje.textContent = '';
  } catch (error) {
    cotizacionBuscada = null;
    if (mensaje) mensaje.textContent = error.message || 'No hay una cotización con ese número.';
  }
  pintarCotizaciones();
}

byId('editar').addEventListener('click', () => {
  editando = true;
  byId('fields').disabled = false;
  habilitarComercial(true);
  mostrarAcciones(true);
  actualizar();
  estado(`Estás editando la cotización N° ${emitida.numero}. El número no cambia.`);
  byId('cliente').focus();
});

byId('nueva').addEventListener('click', () => {
  emitida = solicitud = undefined;
  editando = false;
  byId('fields').disabled = false;
  habilitarComercial(true);
  form.reset();
  prendas.replaceChildren();
  agregarPrenda();
  mostrarAcciones(false);
  estado('El número se asigna al emitir, no al editar el borrador.');
  byId('cliente').focus();
});

document.getElementById('cot-abrir')?.addEventListener('click', () => { buscarCotizacion(); });
document.getElementById('cot-abrir-n')?.addEventListener('keydown', evento => {
  if (evento.key !== 'Enter') return;
  evento.preventDefault();
  buscarCotizacion();
});
document.getElementById('cot-abrir-n')?.addEventListener('input', () => {
  if (document.getElementById('cot-abrir-n').value.trim() || filtroNumero == null) return;
  filtroNumero = null;
  cotizacionBuscada = null;
  const mensaje = document.getElementById('cot-abrir-msg');
  if (mensaje) mensaje.textContent = '';
  pintarCotizaciones();
});
document.getElementById('cot-lista')?.addEventListener('click', evento => {
  const boton = evento.target.closest('[data-cot]');
  if (boton) abrirNumero(Number(boton.dataset.cot));
});
document.addEventListener('cgc-datos', pintarCotizaciones);
pintarCotizaciones();

const marca = document.getElementById('logo');
const cargarLogo = () => { logo = marca; actualizar(); };
if (marca.complete && marca.naturalWidth) logo = marca;
else marca.addEventListener('load', cargarLogo, { once: true });
mostrarAcciones(false);
agregarPrenda();
document.querySelector('[data-t="cotizaciones"]').addEventListener('click', actualizar);
