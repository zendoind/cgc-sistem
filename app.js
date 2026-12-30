const $=id=>document.getElementById(id);
const PEDIDO_INICIAL=1330;
const LOGO='/logo.webp';
$('logo').src=LOGO;$('loginLogo').src=LOGO;
function pintarHtml(el,html){if(!el)return;if(el.__html===html)return;el.__html=html;el.innerHTML=html}
function cargarScript(src){return new Promise((resolver,rechazar)=>{const s=document.createElement('script');s.src=src;s.onload=()=>resolver();s.onerror=()=>rechazar(new Error('No se pudo cargar el lector de Excel.'));document.head.appendChild(s)})}
let cargaPlanilla;
function asegurarPlanilla(){
 if(window.cgcPlanilla&&window.XLSX)return Promise.resolve();
 if(!cargaPlanilla)cargaPlanilla=(async()=>{
  if(!window.XLSX)await cargarScript(window.CGC_XLSX||'/xlsx.full.min.js');
  if(!window.cgcPlanilla)await import(window.CGC_PLANILLA||'/planilla-browser.js');
 })().catch(err=>{cargaPlanilla=null;throw err});
 return cargaPlanilla;
}
const TRASH='<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6"/></svg>';
const PRENDAS=['Gorra','Chomba','Remera','Parche','Buzo','Otra'];
const CATS=['Catálogo','Aplique','Diseño nuevo'];
const ESTADOS=['Pendiente','En taller','Listo','Entregado'];
let ZONAS=[{n:'Pecho izquierdo'},{n:'Pecho centro'},{n:'Espalda',mw:24,mh:36},{n:'Manga izquierda'},{n:'Manga derecha'},{n:'Frente gorra'},{n:'Lateral gorra'},{n:'Otra'}];
const $$=n=>{n=Math.round(n||0);return(n<0?'-':'')+'$'+Math.abs(n).toLocaleString('es-AR')};
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const esOtro=valor=>/^otr[oa]$/i.test(String(valor??'').trim());
const nombrePrenda=it=>(esOtro(it.prenda)&&it.prendaOtra?.trim())||it.prenda;
const nombreZona=b=>(esOtro(b.zona)&&b.zonaOtra?.trim())||b.zona;
const load=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))||d}catch(e){return d}};
let colaNube=Promise.resolve();
function errorNube(e){ask('No se pudo guardar en la nube ('+(e&&e.message||e)+'). Los datos de esta pantalla no se perdieron: reintentá.',{info:1})}
function save(k){
 relojNube++;
 const trabajo=(async()=>{await colaNube.catch(()=>{});await persistirClave(k)})();
 colaNube=trabajo.catch(()=>{});
 trabajo.catch(errorNube);
 return trabajo;
}
async function persistirClave(k){
 if(k==='pedidos_bordados')return persistirPedidos();
 if(k==='zonas_bordados')return cgc.guardarZonas(ZONAS);
 if(k==='costos_bordados')return cgc.guardarCostos(COSTOS);
 if(k==='panel_cfg_bordados')return cgc.guardarConfig(PCFG);
}
async function persistirPedidos(){
 const previos=new Map(JSON.parse(pedidosSnapshot||'[]').map(p=>[p.id,JSON.stringify(p)]));
 const idsABorrar=[...previos.keys()].filter(id=>id!=null&&!pedidos.some(p=>p.id===id));
 if(!pedidos.length&&idsABorrar.length>1)throw new Error('La lista llegó vacía y no se borraron los pedidos de la nube.');
 let fallo=null;
 for(const p of pedidos){
  if(p.id==null||previos.get(p.id)!==JSON.stringify(p)){
   try{
    const guardado=await cgc.guardarPedido(p);
    Object.assign(p,guardado);(p.items||[]).forEach(norm);normPedido(p);
    previos.set(p.id,JSON.stringify(p));
   }catch(e){fallo=e}
  }
 }
 for(const id of previos.keys())if(id!=null&&!pedidos.some(p=>p.id===id))await cgc.borrarPedido(id);
 /* Los que fallaron siguen distintos del snapshot para reintentarlos; el resto ya quedó guardado. */
 pedidosSnapshot=JSON.stringify(pedidos.map(p=>{
  if(fallo&&p.id!=null&&previos.get(p.id)!==JSON.stringify(p))return JSON.parse(previos.get(p.id)||'null')||p;
  return p;
 }));
 if(fallo)throw fallo;
}
const newB=()=>({zona:ZONAS[0].n,cat:'Catálogo',ancho:'',alto:'',hilos:'',precio:0,nota:'',imgs:[]});
const newItem=()=>({prenda:'Remera',marca:'',color:'',colorModo:'A elección',tipoServicio:'tercero',grilla:[{color:'',cant:''}],cant:1,nota:'',bs:[newB()]});
const norm=it=>{if(it.bs)it.bs.forEach(b=>{if(b.cat==='Diseño nuevo (con matriz)')b.cat='Diseño nuevo'});if(!it.bs)it.bs=[{zona:it.ubic||'Otra',cat:it.cat||'Catálogo',ancho:it.ancho||'',alto:it.alto||'',hilos:it.hilos||'',precio:it.precio||0,nota:'',imgs:(it.imgs||(it.logo?[{src:it.logo}]:[])).map(m=>m.src||m)}];it.colorModo=it.colorModo||'A elección';it.tipoServicio=it.tipoServicio==='propia'?'propia':'tercero';it.grilla=it.grilla||[];return it};
function normPedido(p){if(!Array.isArray(p.items))p.items=[];p.items.forEach(norm);if(p.abonado==null)p.abonado=p.cobrado?(p.total||0):(p.sena||0);if(!p.pago)p.pago=p.cobrado?'pagado':(p.abonado>0?(p.abonado>=(p.total||0)?'pagado':'sena'):'pendiente');p.cobrado=p.pago==='pagado';return p}
let pedidos=[],items=[],mocks=[],editId=null,cotizacionVinculo=null,cotizacionesNube=[],gastos=[],pedidosSnapshot='[]',datosListos=false;
let COSTOS={},PCFG={mm:30};
const opts=(a,v)=>a.map(x=>`<option${x===v?' selected':''}>${esc(x)}</option>`).join('');
const sub=it=>Math.round((+it.cant||0)*it.bs.reduce((s,b)=>s+(+b.precio||0),0));
const total=a=>a.reduce((s,it)=>s+sub(it),0);
const abonadoDe=p=>p.abonado!=null?+p.abonado||0:(p.cobrado?(p.total||0):(p.sena||0));
const saldo=p=>Math.max(0,(p.total||0)-Math.max(abonadoDe(p),+p.sena||0));
const PAGOS=[['pendiente','Pendiente'],['sena','Seña'],['parcial','Parcial'],['pagado','Pagado']];
const MEDIOS=[['efectivo','Efectivo'],['transferencia','Transferencia'],['tarjeta','Tarjeta de crédito']];
const medioTxt=v=>(MEDIOS.find(x=>x[0]===v)||['',v||'—'])[1];
const esDueno=()=>document.body.dataset.rol==='dueno';
let relojNube=0;

/* ---------- Diálogos propios ---------- */
function ask(msg,o={}){return new Promise(res=>{
 const d=document.createElement('div');
 d.style.cssText='position:fixed;inset:0;background:#050c1acc;backdrop-filter:blur(3px);display:flex;align-items:center;justify-content:center;padding:16px;z-index:99';
 d.innerHTML=`<div class="card dlg" style="max-width:420px;width:100%;margin:0"><p style="white-space:pre-line;margin-top:0">${esc(msg)}</p>${o.input?'<input id="dlgIn">':''}<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px">${o.info?'':`<button class="s" data-r="0">${o.no||'Cancelar'}</button>`}<button data-r="1">${o.ok||'Aceptar'}</button></div></div>`;
 d.onclick=e=>{const r=e.target.dataset.r;if(r===undefined)return;const v=o.input?d.querySelector('#dlgIn').value:'';d.remove();res(r==='1'?(o.input?v:true):(o.input?null:false))};
 document.body.appendChild(d);const f=d.querySelector('input,button[data-r="1"]');if(f)f.focus()})}
window.addEventListener('error',e=>ask('Error: '+e.message,{info:1}));
window.addEventListener('unhandledrejection',e=>ask('Error: '+((e.reason&&e.reason.message)||e.reason),{info:1}));

/* ---------- Formulario ---------- */
const bHtml=(i,j,b)=>{const d=`data-i="${i}" data-j="${j}"`,zn=ZONAS.map(z=>z.n);return `<div class="bd"><b>Ubicación ${j+1}</b><div class="g">
 <div><label>Zona</label><select ${d} data-k="zona">${opts(zn.includes(b.zona)?zn:[...zn,b.zona],b.zona)}</select></div>
 <div data-otro="zona" ${esOtro(b.zona)?'':'hidden'}><label for="zona-otra-${i}-${j}">Especificá la ubicación</label><input id="zona-otra-${i}-${j}" ${d} data-k="zonaOtra" maxlength="100" value="${esc(b.zonaOtra)}" placeholder="Ej. Bolsillo lateral"></div>
 <div><label>Categoría</label><select ${d} data-k="cat">${opts(CATS,b.cat)}</select></div>
 <div><label>Ancho (cm)</label><input type="number" min="0" step="0.1" ${d} data-k="ancho" value="${b.ancho}"></div>
 <div><label>Alto (cm)</label><input type="number" min="0" step="0.1" ${d} data-k="alto" value="${b.alto}"></div>
 <div><label>Colores / hilos</label><input ${d} data-k="hilos" value="${esc(b.hilos)}"></div>
 <div><label>Precio unit. ($)</label><input type="number" min="0" ${d} data-k="precio" value="${b.precio}"></div></div>
 <div class="w" id="w${i}_${j}"></div>
 <label>Observaciones</label><input ${d} data-k="nota" value="${esc(b.nota)}">
 <div>${b.imgs.map((m,k)=>`<span class="th"><img class="lg" src="${m}"><br><button class="s" data-a="rmImg" ${d} data-m="${k}">Quitar</button></span>`).join('')}</div>
 <label>Imágenes de este diseño (podés elegir varias)</label><input type="file" accept="image/*" multiple data-a="img" ${d}>
 ${items[i].bs.length>1?`<button class="s" data-a="delB" ${d}>Quitar esta ubicación</button>`:''}</div>`};
function renderItems(){
 $('items').innerHTML=items.map((it,i)=>`<div class="item"><div class="ih">Prenda ${i+1}</div><div class="g">
 <div><label>Prenda</label><select data-i="${i}" data-k="prenda">${opts(PRENDAS,it.prenda)}</select></div>
 <div><label>Servicio</label><select data-i="${i}" data-k="tipoServicio"><option value="tercero"${it.tipoServicio!=='propia'?' selected':''}>Prenda de tercero</option><option value="propia"${it.tipoServicio==='propia'?' selected':''}>Fabricación propia</option></select></div>
 <div data-otro="prenda" ${esOtro(it.prenda)?'':'hidden'}><label for="prenda-otra-${i}">Especificá la prenda</label><input id="prenda-otra-${i}" data-i="${i}" data-k="prendaOtra" maxlength="100" value="${esc(it.prendaOtra)}" placeholder="Ej. Campera softshell"></div>
 <div><label>Marca</label><input data-i="${i}" data-k="marca" value="${esc(it.marca)}"></div>
 <div><label>Color</label><select data-i="${i}" data-k="colorModo">${opts(['A elección','Por grilla'],it.colorModo)}</select></div>
 ${it.colorModo==='Por grilla'?'':`<div><label>Color elegido</label><input data-i="${i}" data-k="color" value="${esc(it.color)}"></div>`}
 <div><label>Cantidad</label><input type="number" min="1" data-i="${i}" data-k="cant" value="${it.cant}"></div></div>
 <label>Observaciones de la prenda</label><input data-i="${i}" data-k="nota" value="${esc(it.nota)}">
 ${it.colorModo==='Por grilla'?`<div class="bd"><b>Grilla de colores</b> <span class="w" id="gs${i}"></span>
 ${it.grilla.map((c,k)=>`<div class="g" style="grid-template-columns:2fr 1fr auto;align-items:end"><div><label>Color</label><input data-i="${i}" data-g="${k}" data-k="color" value="${esc(c.color)}"></div><div><label>Cantidad</label><input type="number" min="0" data-i="${i}" data-g="${k}" data-k="cant" value="${c.cant}"></div><button class="s" data-a="delG" data-i="${i}" data-g="${k}">Quitar</button></div>`).join('')}
 <button class="s" data-a="addG" data-i="${i}">+ Agregar color</button></div>`:''}
 ${it.bs.map((b,j)=>bHtml(i,j,b)).join('')}
 <button class="s" data-a="addB" data-i="${i}">+ Agregar ubicación de bordado</button>
 ${items.length>1?`<button class="s" data-a="delI" data-i="${i}">Eliminar prenda</button>`:''}</div>`).join('');
 items.forEach((it,i)=>{it.bs.forEach((_,j)=>warn(i,j));gstat(i)});totals();
}
function gstat(i){const it=items[i],e=$('gs'+i);if(!e)return;
 const t=it.grilla.reduce((s,c)=>s+(+c.cant||0),0),n=+it.cant||0;
 e.textContent=`Suma ${t} de ${n} unidades`+(t===n?' ✓':' ⚠');e.style.color=t===n?'var(--mu)':'var(--wr)'}
function warn(i,j){
 const b=items[i].bs[j],z=ZONAS.find(z=>z.n===b.zona),e=$('w'+i+'_'+j);if(!e)return;
 if(!z||(!z.mw&&!z.mh)){e.textContent='';return}
 const x=(z.mw&&+b.ancho>z.mw)||(z.mh&&+b.alto>z.mh);
 e.textContent=(x?'⚠ Supera el máximo':'Máximo')+` de ${z.n}: ${z.mw||'—'} × ${z.mh||'—'} cm`;
 e.style.color=x?'var(--wr)':'var(--mu)';
}
function totals(){
 const t=total(items)+Math.round(+$('matriz').value||0),pago=$('pago').value,sena=Math.round(+$('sena').value||0);
 if(pago==='pagado')$('abonado').value=t;
 else if(pago==='sena'||pago==='pendiente')$('abonado').value=sena;
 const a=Math.max(Math.round(+$('abonado').value||0),sena);
 $('tTot').textContent=$$(t);$('tSal').textContent=$$(Math.max(0,t-a));
}
$('sena').oninput=totals;$('matriz').oninput=totals;$('pago').onchange=totals;$('abonado').oninput=()=>{$('pago').value='parcial';const t=total(items)+Math.round(+$('matriz').value||0),a=Math.max(Math.round(+$('abonado').value||0),Math.round(+$('sena').value||0));$('tTot').textContent=$$(t);$('tSal').textContent=$$(Math.max(0,t-a))};
const canalConAnuncio=c=>c==='WhatsApp'||c==='Instagram'||c==='Fan page'||c==='Facebook';
function mostrarMarketplace(){$('mktW').hidden=$('canal').value!=='Marketplace';$('anuncioW').hidden=!canalConAnuncio($('canal').value)}
$('canal').addEventListener('change',()=>{mostrarMarketplace();if($('canal').value==='Marketplace')$('mktPub').focus();else if(!$('anuncioW').hidden)$('anuncio').focus()});
$('items').addEventListener('input',e=>{const g=e.target.dataset;if(g.k===undefined)return;
 const it=items[g.i],o=g.g!==undefined?it.grilla[g.g]:g.j!==undefined?it.bs[g.j]:it;o[g.k]=e.target.value;
 if(g.k==='colorModo'){renderItems();return}
 if(g.k==='prenda'||g.k==='zona')e.target.parentElement.nextElementSibling.hidden=!esOtro(e.target.value);
 if(g.j!==undefined)warn(g.i,g.j);gstat(g.i);totals()});
$('items').addEventListener('change',e=>{const g=e.target.dataset;if(g.a!=='img'||!e.target.files.length)return;
 const b=items[g.i].bs[g.j];
 Promise.all([...e.target.files].map(f=>new Promise(r=>resize(f,r)))).then(a=>{b.imgs.push(...a);renderItems()})});
$('items').addEventListener('click',e=>{const g=e.target.dataset;if(!g.a||g.a==='img')return;const it=items[g.i];
 if(g.a==='addB')it.bs.push(newB());
 if(g.a==='delB')it.bs.splice(g.j,1);
 if(g.a==='delI')items.splice(g.i,1);
 if(g.a==='rmImg')it.bs[g.j].imgs.splice(g.m,1);
 if(g.a==='addG')it.grilla.push({color:'',cant:''});
 if(g.a==='delG')it.grilla.splice(g.g,1);
 renderItems()});
const LADO_MAX_IMG=1100,CALIDAD_IMG=.72,LIMITE_JSON_IMGS=900000;
function canvasJpeg(im){
 const k=Math.min(1,LADO_MAX_IMG/Math.max(im.width,im.height)),c=document.createElement('canvas');
 c.width=Math.max(1,Math.round(im.width*k));c.height=Math.max(1,Math.round(im.height*k));
 const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(im,0,0,c.width,c.height);
 return c.toDataURL('image/jpeg',CALIDAD_IMG);
}
function resize(file,cb){
 const r=new FileReader();
 r.onload=()=>{const im=new Image();im.onload=()=>cb(canvasJpeg(im));im.src=r.result};
 r.readAsDataURL(file);
}
function cargarImagenLocal(src){return new Promise(res=>{const im=new Image();im.onload=()=>res(im);im.onerror=()=>res(null);im.src=src})}
async function recomprimirSrc(src){
 if(!src||typeof src!=='string'||!src.startsWith('data:image'))return src;
 const im=await cargarImagenLocal(src);
 if(!im)return src;
 if(Math.max(im.width,im.height)<=LADO_MAX_IMG&&src.length<=180000&&src.startsWith('data:image/jpeg'))return src;
 return canvasJpeg(im);
}
async function recomprimirPedido(p){
 p.mockups=await Promise.all((p.mockups||[]).map(recomprimirSrc));
 for(const it of p.items||[])for(const b of it.bs||[])b.imgs=await Promise.all((b.imgs||[]).map(recomprimirSrc));
 return p;
}
const LADO_MINI=180,CALIDAD_MINI=.6;
function canvasMini(im){
 const k=Math.min(1,LADO_MINI/Math.max(im.width,im.height)),c=document.createElement('canvas');
 c.width=Math.max(1,Math.round(im.width*k));c.height=Math.max(1,Math.round(im.height*k));
 const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(im,0,0,c.width,c.height);
 return c.toDataURL('image/jpeg',CALIDAD_MINI);
}
function fuenteMiniatura(p){
 const mock=(p.mockups||[]).find(u=>typeof u==='string'&&u.startsWith('data:image'));
 if(mock)return mock;
 for(const it of p.items||[])for(const b of it.bs||[]){
  const img=(b.imgs||[]).find(u=>typeof u==='string'&&u.startsWith('data:image'));
  if(img)return img;
 }
 return '';
}
async function generarMiniatura(p){
 const src=fuenteMiniatura(p);
 if(!src)return '';
 const im=await cargarImagenLocal(src);
 if(!im)return '';
 return canvasMini(im);
}
let cacheMiniaturas=null;
function recordarMiniatura(id,miniatura){
 if(id==null)return;
 if(!cacheMiniaturas)cacheMiniaturas=new Map();
 cacheMiniaturas.set(Number(id),miniatura==null?null:miniatura);
}
function fotosPedidoPesadas(p){
 if(JSON.stringify(p.mockups||[]).length>LIMITE_JSON_IMGS)return true;
 for(const it of p.items||[])for(const b of it.bs||[])if(JSON.stringify(b.imgs||[]).length>LIMITE_JSON_IMGS)return true;
 return JSON.stringify(p).length>4000000;
}
$('addI').onclick=()=>{items.push(newItem());renderItems()};
function rubVis(){$('rubW').style.display=$('est').value==='Ciclo laboral'?'':'none';
 $('rubL').innerHTML=uniq(pedidos.map(x=>(x.rubro||'').trim())).sort().map(r=>`<option value="${esc(r)}">`).join('')}
$('est').addEventListener('change',rubVis);
function limpiar(){
 editId=null;cotizacionVinculo=null;items=[newItem()];mocks=[];renderMock();subT('ped');
 ['cli','tel','fcon','ent','fsena','notas','matriz','cotN','mktPub','anuncio'].forEach(i=>$(i).value='');
 $('canal').selectedIndex=0;mostrarMarketplace();$('est').selectedIndex=0;$('rub').value='';rubVis();$('sena').value=0;$('costo').value=0;$('medio').value='';$('pago').value='pendiente';$('abonado').value=0;$('cotFillMsg').textContent='';
 $('save').textContent='Guardar pedido';renderItems();
}
$('clr').onclick=limpiar;
$('cotFill').onclick=async()=>{
 const n=Math.trunc(+$('cotN').value);
 if(!n){$('cotFillMsg').textContent='Escribí el número de cotización.';return}
 $('cotFillMsg').textContent='Buscando…';
 try{
  const q=await cgc.obtenerCotizacion(n);
  if(q.pedidoNumero&&q.pedidoNumero!==editId){
   $('cotFillMsg').textContent='La cotización N° '+q.numero+' ya está vinculada al pedido N° '+q.pedidoNumero+'. No se creó otro pedido.';
   return;
  }
  $('cli').value=q.cliente||'';$('tel').value=q.telefono||'';
  items=(q.items||[]).map(it=>{
   const conocida=PRENDAS.includes(it.prenda);
   return norm({prenda:conocida?it.prenda:'Otra',prendaOtra:conocida?'':it.prenda,cant:it.cantidad||1,color:it.color||'',colorModo:it.color?'A elección':'A elección',tipoServicio:it.tipoServicio==='propia'?'propia':'tercero',nota:[it.observaciones,it.talle&&('Talles: '+it.talle)].filter(Boolean).join('. '),
    bs:(it.lineas||[]).map(ln=>({zona:zonaDesdeCotizacion(ln.ubicacion),cat:'Diseño nuevo',ancho:ln.tamano||'',alto:'',hilos:'',precio:Math.round(+ln.precio||0),nota:ln.descripcion||'',imgs:[]}))});
  });
  if(!items.length)items=[newItem()];
  $('matriz').value=Math.round(+q.matriz||0);cotizacionVinculo=q.numero;
  $('cotFillMsg').textContent='Se completó con la cotización N° '+q.numero+(q.cliente?' de '+q.cliente:'')+'.';
  renderItems();
 }catch(e){$('cotFillMsg').textContent=e.message||'No se encontró esa cotización.'}
};
function zonaDesdeCotizacion(nombre){
 const mapa={'Pecho izquierdo':'Pecho izquierdo','Corazón':'Pecho centro','Pecho derecho':'Pecho centro','Espalda':'Espalda','Manga izquierda':'Manga izquierda','Manga derecha':'Manga derecha','Frente de gorra':'Frente gorra','Lateral de gorra':'Lateral gorra','Nuca':'Otra'};
 return ZONAS.some(z=>z.n===(mapa[nombre]||nombre))? (mapa[nombre]||nombre) : 'Otra';
}
$('save').onclick=async()=>{
 if(!$('cli').value.trim()){ask('Falta el nombre del cliente.',{info:1});return}
 if($('canal').value==='Marketplace'&&!$('mktPub').value.trim()){mostrarMarketplace();ask('Indicá qué publicación de Marketplace.',{info:1});$('mktPub').focus();return}
 const boton=$('save'),textoBoton=boton.textContent;
 boton.disabled=true;boton.textContent='Guardando…';
 const old=pedidos.find(p=>p.id===editId);
 const pago=$('pago').value;
 const p={id:editId||null,
  fecha:old?old.fecha:new Date().toLocaleDateString('en-CA'),
  cliente:$('cli').value.trim(),tel:$('tel').value.trim(),canal:$('canal').value,publicacion:$('canal').value==='Marketplace'?$('mktPub').value.trim():'',anuncio:canalConAnuncio($('canal').value)?$('anuncio').value.trim():'',est:$('est').value,rubro:$('est').value==='Ciclo laboral'?$('rub').value.trim():'',
  mockups:[...mocks],contacto:$('fcon').value,entrega:$('ent').value,fsena:$('fsena').value,items:JSON.parse(JSON.stringify(items)),
  matriz:Math.round(+$('matriz').value||0),sena:Math.round(+$('sena').value||0),medioPago:$('medio').value,medioPagoFinal:old?.medioPagoFinal||'',costo:esDueno()?Math.round(+$('costo').value||0):(old?.costo||0),notas:$('notas').value,
  estado:old?old.estado:'Pendiente',pago,abonado:Math.round(+$('abonado').value||0),cobrado:pago==='pagado',cotizacion:cotizacionVinculo||old?.cotizacion||null,imagenesCargadas:true,
  puntadas:old?old.puntadas||0:0,fentregado:old?.fentregado||'',fcanc:old?.fcanc||'',motivo:old?.motivo||'',prev:old?.prev||''};
 p.total=total(p.items)+p.matriz;
 if(p.estado==='Entregado'){p.abonado=p.total;p.pago='pagado';p.cobrado=true}
 let guardadoOk=false;
 try{
  await recomprimirPedido(p);
  mocks=[...p.mockups];items=JSON.parse(JSON.stringify(p.items));
  if(fotosPedidoPesadas(p)){ask('Hay demasiadas fotos o siguen muy pesadas incluso comprimidas. Sacá alguna imagen e intentá de nuevo.',{info:1});return}
  p.miniatura=await generarMiniatura(p);
  if(old)Object.assign(old,p);else pedidos.push(p);
  await save('pedidos_bordados');const guardado=pedidos.find(x=>x===p)||p;
  recordarMiniatura(guardado.id,guardado.miniatura??p.miniatura);
  guardadoOk=true;
  limpiar();show(guardado.estado==='Entregado'?'entregados':'lista');
  ask('Pedido N° '+guardado.id+' guardado.',{info:1,ok:'Listo'});
 }catch(e){if(!old)pedidos=pedidos.filter(x=>x!==p)}
 finally{boton.disabled=false;if(!guardadoOk)boton.textContent=textoBoton}
};

function subT(t){$('sPed').style.display=t==='ped'?'':'none';$('sMock').style.display=t==='mock'?'':'none';
 document.querySelectorAll('.sub').forEach(b=>b.classList.toggle('on',b.dataset.s===t))}
document.querySelectorAll('.sub').forEach(b=>b.onclick=()=>subT(b.dataset.s));
function renderMock(){
 $('mockList').innerHTML=mocks.map((m,k)=>`<span class="th"><img class="lg" style="max-height:150px" src="${m}"><br><button class="s" data-m="${k}">Quitar</button></span>`).join('')||'<p style="color:var(--mu);margin:0">Todavía no hay mockups cargados.</p>';
 document.querySelector('.sub[data-s=mock]').textContent='Mockup'+(mocks.length?' ('+mocks.length+')':'')}
$('mockIn').onchange=e=>{Promise.all([...e.target.files].map(f=>new Promise(r=>resize(f,r)))).then(a=>{mocks.push(...a);e.target.value='';renderMock()})};
$('mockList').onclick=e=>{const k=e.target.dataset.m;if(k!==undefined){mocks.splice(k,1);renderMock()}};

/* Lista con buscador sobre todos los registros y botón + Ver más.
   Cada fila es {texto, html}. La búsqueda no se limita a lo que está a la vista. */
const listasPagina=new Map();
function sinAcento(valor){return String(valor??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()}
function usarLista(clave,tamano){
 let est=listasPagina.get(clave);
 if(!est){est={q:'',n:tamano,tamano,repintar:null};listasPagina.set(clave,est)}
 est.tamano=tamano;
 return est;
}
function cortarLista(clave,tamano,filas,consulta){
 const est=usarLista(clave,tamano);
 if(consulta!==undefined)est.q=consulta;
 const q=sinAcento(est.q.trim());
 const filtradas=q?filas.filter(fila=>sinAcento(fila.texto).includes(q)):filas;
 return {est,filtradas,visibles:filtradas.slice(0,est.n),hayMas:est.n<filtradas.length};
}
function pintarCorte(meta,boton,corte){
 if(meta)meta.textContent=corte.filtradas.length?`Mostrando ${corte.visibles.length} de ${corte.filtradas.length}`:'';
 if(boton)boton.hidden=!corte.hayMas;
}
function botonMas(clave){return document.querySelector(`.ver-mas[data-lista="${clave}"]`)}
document.addEventListener('input',e=>{
 const clave=e.target.dataset&&e.target.dataset.lista;
 if(!clave||!e.target.classList.contains('lista-q'))return;
 const est=listasPagina.get(clave);
 if(!est||!est.repintar)return;
 est.q=e.target.value;est.n=est.tamano;est.repintar();
});
document.addEventListener('click',e=>{
 const boton=e.target.closest&&e.target.closest('.ver-mas');
 if(!boton||!boton.dataset.lista)return;
 const est=listasPagina.get(boton.dataset.lista);
 if(!est||!est.repintar)return;
 est.n+=est.tamano;est.repintar();
});
function resetPaginasFin(){
 ['ft','prenda','cliente','coti','gastos'].forEach(clave=>{const est=listasPagina.get(clave);if(est)est.n=est.tamano});
}

/* ---------- Lista ---------- */
function mediosDe(p){
 const partes=[];
 if(p.medioPago)partes.push('Seña: '+medioTxt(p.medioPago));
 if(p.medioPagoFinal)partes.push('Final: '+medioTxt(p.medioPagoFinal));
 if(p.canal==='Marketplace'&&p.publicacion)partes.push(esc(p.publicacion));
 if(p.anuncio)partes.push(esc(p.anuncio));
 return partes.join('<br>')||'—';
}
function botonesPedido(p){
 const eliminar=esDueno()||p.estado!=='Entregado'?`<button type="button" class="s" data-x>Eliminar</button>`:'';
 if(p.estado==='Cancelado')return `<div class="acc"><div class="acc-g"><span class="acc-l">Pedido</span><button type="button" class="s" data-re>Reactivar</button>${eliminar}</div></div>`;
 const cancelar=p.estado==='Entregado'?'':`<button type="button" class="s" data-cn>Cancelar</button>`;
 const negocio=esDueno()?`<button type="button" class="s" data-rn>Recibo del negocio</button>`:'';
 return `<div class="acc"><div class="acc-g"><span class="acc-l">Pedido</span><button type="button" class="s" data-ed>Editar</button>${cancelar}${eliminar}</div>
 <div class="acc-g"><span class="acc-l">Fichas</span><button type="button" class="s" data-rc>Ficha del cliente</button>${negocio}</div>
 <div class="acc-g"><span class="acc-l">Contacto</span><button type="button" class="s" data-wa>WhatsApp</button></div></div>`;
}
function filaPedido(p){
 const pago=PAGOS.map(([v,n])=>`<option value="${v}"${p.pago===v?' selected':''}>${n}</option>`).join('');
 const cot=p.cotizacion?`<small>Cot. N° ${esc(p.cotizacion)}</small>`:'';
 const cancelado=p.estado==='Cancelado';
 const estado=cancelado?`<b class="mal">Cancelado</b><small>${esc(p.fcanc||'')} ${esc(p.motivo||'')}</small>`:`<select data-e data-st="${esc(p.estado)}">${opts(ESTADOS,p.estado)}</select>`;
 return `<article class="pedido${cancelado?' cancelado':''}" data-id="${esc(p.id)}">
 <div class="pedido-top"><strong>N° ${esc(p.id)}</strong><span>${esc(p.cliente)}</span>${p.tel?`<small>${esc(p.tel)}</small>`:''}${cot}<span>Entrega ${esc(fd(p.entrega))}</span></div>
 <div class="pedido-datos">
 <div><small>Total</small><b>${cancelado?`<s>${$$(p.total)}</s>`:$$(p.total)}</b></div>
 <div><small>Seña</small><b>${$$(p.sena||0)}</b></div>
 <div><small>Saldo</small><b>${cancelado?'—':$$(saldo(p))}</b></div>
 <div><small>Estado</small>${estado}</div>
 <div><small>Pago</small>${cancelado?'—':`<select data-pago>${pago}</select>`}</div>
 <div><small>Medio</small><span>${mediosDe(p)}</span></div>
 </div>${botonesPedido(p)}</article>`;
}
function renderLista(){
 if(!datosListos){pintarHtml($('tb'),'<p class="vacio">Cargando datos…</p>');return}
 const q=$('q').value.toLowerCase(),hc=$('hc').checked;
 const lista=pedidos.filter(p=>p.estado!=='Entregado'&&!(hc&&p.estado==='Cancelado')&&(!q||p.cliente.toLowerCase().includes(q)||String(p.id)===q)).sort((a,b)=>b.id-a.id);
 pintarHtml($('tb'),lista.map(filaPedido).join('')||'<p class="vacio">Sin pedidos en curso.</p>');
 renderAvisosEntrada();
}
function renderEntregados(){
 const est=usarLista('entregados',20);
 est.repintar=renderEntregados;
 est.q=$('qE').value;
 const q=sinAcento(est.q.trim());
 const lista=pedidos.filter(p=>p.estado==='Entregado'&&(!q||sinAcento(p.cliente).includes(q)||sinAcento(p.tel).includes(q)||String(p.id)===est.q.trim()||sinAcento(String(p.id)).includes(q))).sort((a,b)=>b.id-a.id);
 const corte={filtradas:lista,visibles:lista.slice(0,est.n),hayMas:est.n<lista.length};
 pintarHtml($('tbE'),corte.visibles.map(filaPedido).join('')||'<p class="vacio">Todavía no hay pedidos entregados.</p>');
 pintarCorte($('metaE'),botonMas('entregados'),corte);
 renderAvisosEntrada();
}
$('q').oninput=renderLista;$('hc').onchange=renderLista;
function pedirCobro(falta){return new Promise(res=>{
 const d=document.createElement('div');
 d.style.cssText='position:fixed;inset:0;background:#050c1acc;backdrop-filter:blur(3px);display:flex;align-items:center;justify-content:center;padding:16px;z-index:99';
 d.innerHTML=`<div class="card dlg" style="max-width:420px;width:100%;margin:0"><h2>Cobro final</h2><p style="margin-top:0">Al marcarlo entregado, registrá lo que se cobra ahora. El saldo queda en el total menos la seña y este pago.</p><label for="dlgMonto">Monto que se cobra ahora ($)</label><input id="dlgMonto" type="number" min="0" value="${falta}"><label for="dlgMedio">Medio de pago</label><select id="dlgMedio">${MEDIOS.map(([v,n])=>`<option value="${v}">${n}</option>`).join('')}</select><p id="dlgMal" class="mal"></p><div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px"><button class="s" data-r="0">Cancelar</button><button data-r="1">Marcar entregado</button></div></div>`;
 d.onclick=e=>{if(e.target.dataset.r==='0'){d.remove();res(null);return}if(e.target.dataset.r!=='1')return;const medio=d.querySelector('#dlgMedio').value;if(!medio){d.querySelector('#dlgMal').textContent='Elegí el medio de pago.';return}const monto=Math.max(0,Math.round(+d.querySelector('#dlgMonto').value||0));d.remove();res({monto,medio})};
 document.body.appendChild(d);d.querySelector('#dlgMedio').focus()})}
async function cambioPedido(e){
 const id=e.target.closest('[data-id]')?.dataset.id;const p=pedidos.find(x=>String(x.id)===String(id));if(!p)return;
 relojNube++;
 if(e.target.dataset.e!==undefined){
  const nuevo=e.target.value;
  if(nuevo==='Entregado'&&p.estado!=='Entregado'){
   const cobro=await pedirCobro(saldo(p));
   const actual=pedidos.find(x=>String(x.id)===String(id))||p;
   if(!cobro){e.target.value=actual.estado;e.target.dataset.st=actual.estado;return}
   actual.abonado=actual.total||0;
   actual.medioPagoFinal=cobro.medio;
   actual.estado='Entregado';
   if(!actual.fentregado)actual.fentregado=PHoy();
   actual.pago='pagado';
   actual.cobrado=true;
  }else{p.estado=nuevo;if(p.estado==='Entregado'){if(!p.fentregado)p.fentregado=PHoy()}else{p.fentregado='';p.medioPagoFinal=''}}
 }
 if(e.target.dataset.pago!==undefined){p.pago=e.target.value;if(p.pago==='pagado')p.abonado=p.total||0;if(p.pago==='pendiente')p.abonado=p.sena||0;if(p.pago==='sena')p.abonado=Math.max(p.sena||0,p.abonado||0);p.cobrado=p.pago==='pagado'}
 save('pedidos_bordados');renderLista();renderEntregados();
}
async function clickPedido(e){
 const tr=e.target.closest('[data-id]');if(!tr||!tr.dataset.id||e.target.closest('.ver-mas'))return;
 const p=pedidos.find(x=>String(x.id)===String(tr.dataset.id)),g=e.target.dataset;if(!p)return;
 if(g.ed!==undefined){
  const boton=e.target.closest('button'),textoBoton=boton?boton.textContent:'Editar';
  if(boton){boton.disabled=true;boton.textContent='Cargando…'}
  let completo=p;
  try{completo=await pedidoConImagenes(p)}catch(err){errorNube(err);if(boton){boton.disabled=false;boton.textContent=textoBoton}return}
  if(boton){boton.disabled=false;boton.textContent=textoBoton}
  editId=completo.id;cotizacionVinculo=completo.cotizacion||null;items=JSON.parse(JSON.stringify(completo.items||[])).map(norm);if(!items.length)items=[newItem()];mocks=[...(completo.mockups||[])];renderMock();subT('ped');
  $('cli').value=completo.cliente;$('tel').value=completo.tel;$('canal').value=completo.canal||'Presencial';$('mktPub').value=completo.publicacion||'';$('anuncio').value=completo.anuncio||'';mostrarMarketplace();$('est').value=completo.est;$('rub').value=completo.rubro||'';rubVis();
  $('fcon').value=completo.contacto||'';$('ent').value=completo.entrega;$('fsena').value=completo.fsena||'';
  $('matriz').value=completo.matriz||'';$('sena').value=completo.sena;$('medio').value=completo.medioPago||'';$('costo').value=esDueno()?(completo.costo||0):'';$('notas').value=completo.notas;
  $('pago').value=completo.pago||'pendiente';$('abonado').value=abonadoDe(completo);$('cotN').value=completo.cotizacion||'';
  $('save').textContent='Guardar cambios (N° '+p.id+')';show('nuevo');
 }
 if(g.cn!==undefined){
  const m=await ask('Cancelar el pedido N° '+p.id+' de '+p.cliente+'.\nMotivo (opcional):',{input:1,ok:'Cancelar pedido',no:'Volver'});if(m===null)return;
  p.prev=p.estado;p.estado='Cancelado';p.motivo=m.trim();p.fcanc=new Date().toLocaleDateString('en-CA');
  save('pedidos_bordados');renderLista();
  if(p.sena>0)ask('Este pedido tiene una seña de '+$$(p.sena)+'. Recordá definir si se devuelve o queda a favor del cliente.',{info:1});
 }
 if(g.re!==undefined){p.estado=p.prev&&p.prev!=='Cancelado'?p.prev:'Pendiente';p.motivo='';p.fcanc='';p.prev='';save('pedidos_bordados');renderLista()}
 if(g.rc!==undefined)bajarComp(p,tipoDef(p),'cli');
 if(g.rn!==undefined)bajarComp(p,tipoDef(p),'neg');
 if(g.wa!==undefined)waDialog(p);
 if(g.x!==undefined&&await ask('¿Eliminar el pedido N° '+p.id+'?',{ok:'Eliminar'})){pedidos=pedidos.filter(x=>x!==p);save('pedidos_bordados');renderLista();renderEntregados()}
}
$('tb').addEventListener('change',cambioPedido);$('tbE').addEventListener('change',cambioPedido);
$('tb').addEventListener('click',clickPedido);$('tbE').addEventListener('click',clickPedido);

/* ---------- WhatsApp y comprobantes ---------- */
const tipoDef=p=>p.cobrado?'total':(p.sena>0?'sena':'saldo');
const WA_T={sena:'Seña recibida',saldo:'Saldo restante',total:'Pago total'};
const waTel=t=>{let d=String(t||'').replace(/\D/g,'');if(!d)return'';
 if(d.startsWith('54'))return d.startsWith('549')?d:'549'+d.slice(2);
 d=d.replace(/^0+/,'');
 if(d.length>10)d=d.replace(/^(\d{2,4})15(\d+)$/,(m,a,b)=>(a+b).length===10?a+b:m);
 return '549'+d};
function waMsg(p,t){
 const nom=String(p.cliente||'').trim().split(' ')[0],sd=saldo(p);
 const its=p.items.map(it=>`• ${it.cant} x ${nombrePrenda(it)}${it.marca?' '+it.marca:''}`).join('\n');
 const ent=p.entrega?`\nFecha de entrega: ${fd(p.entrega)}`:'';
 if(t==='sena')return `¡Hola ${nom}! 👋\nTe confirmamos que recibimos tu seña de ${$$(p.sena)} por el pedido N° ${p.id}. ¡Gracias!\n\n${its}\n\nTotal: ${$$(p.total)}\nSeña recibida: ${$$(p.sena)}\nSaldo restante: ${$$(sd)}${ent}\n\nTe adjuntamos el comprobante.`;
 if(t==='saldo')return `¡Hola ${nom}! 👋\nTe escribimos por tu pedido N° ${p.id}. El saldo restante es de ${$$(sd)}.\n\n${its}\n\nTotal: ${$$(p.total)}\nAbonado: ${$$(abonadoDe(p))}\nSaldo a abonar: ${$$(sd)}${ent}\n\nCualquier duda, avisanos. ¡Gracias!`;
 return `¡Hola ${nom}! ✅\nConfirmamos el pago total de tu pedido N° ${p.id} por ${$$(p.total)}. ¡Muchas gracias por tu compra!\n\n${its}\n\nTotal abonado: ${$$(p.total)}${ent}\n\nTe adjuntamos el comprobante.`}

/* ---------- Comprobantes en JPEG (cliente y negocio) ---------- */
const CFONT='"Zen Kaku Gothic New","Hiragino Sans","Yu Gothic UI","Segoe UI",system-ui,sans-serif';
const CC={bl:'#0055a4',or:'#fc8602',ink:'#0e1a33',gr:'#5a6785',tn:'#eaf0f8',ln:'#d3dbea',wh:'#ffffff'};
const loadImg=u=>new Promise(r=>{const i=new Image();i.onload=()=>r(i);i.onerror=()=>r(null);i.src=u});
const fdt=s=>s?String(s).split('-').reverse().join('/'):'-';
const WA_TITLE={sena:'Comprobante de seña',saldo:'Saldo pendiente',total:'Comprobante de pago total'};

async function jpgComprobante(p,t,modo){
 const neg=modo==='neg',W=1080,M=56,CW=W-2*M;
 const sd=(t==='total'||p.cobrado)?0:saldo(p);
 try{await Promise.all(['400','700','900'].map(w=>document.fonts.load(`${w} 24px "Zen Kaku Gothic New"`)))}catch(e){}
 const logo=await loadImg(LOGO),imgs=new Map();
 {const all=[...(p.mockups||[]),...p.items.flatMap(it=>it.bs.flatMap(b=>b.imgs||[]))];
  await Promise.all([...new Set(all)].map(async u=>imgs.set(u,await loadImg(u))))}

 const draw=(ctx,dry)=>{
  let y=0;
  const setF=(w,px)=>{ctx.font=`${w} ${px}px ${CFONT}`};
  const T=(s,x,yy,px,w,col,al)=>{if(dry)return;setF(w,px);ctx.fillStyle=col;ctx.textAlign=al||'left';ctx.textBaseline='alphabetic';ctx.fillText(s,x,yy)};
  const R=(x,yy,w,h,col)=>{if(dry)return;ctx.fillStyle=col;ctx.fillRect(x,yy,w,h)};
  const wrapL=(s,px,w,maxW)=>{setF(w,px);const out=[];String(s??'').split('\n').forEach(par=>{let l='';par.split(' ').forEach(wd=>{const tt=l?l+' '+wd:wd;if(ctx.measureText(tt).width>maxW&&l){out.push(l);l=wd}else l=tt});out.push(l)});return out};
  const P=(s,x,px,w,col,lh=1.38)=>{wrapL(s,px,w,W-M-x).forEach(l=>{y+=px*lh;T(l,x,y,px,w,col)})};
  const bar=(title,right)=>{y+=40;R(M,y,CW,64,CC.bl);R(M,y,12,64,CC.or);T(title,M+36,y+43,32,700,CC.wh);
   if(right){R(W-M-190,y,190,64,CC.or);T(right,W-M-95,y+44,34,900,CC.ink,'center')}y+=64};
  const sub=(title,x=M+12)=>{y+=44;T(title,x,y,26,700,CC.bl)};
  const grid=(cells,cols)=>{const cw=CW/cols;for(let i=0;i<cells.length;i+=cols){const row=cells.slice(i,i+cols);
   const ls=row.map(c=>wrapL(c[1]||'-',31,700,cw-24)),h=Math.max(...ls.map(a=>a.length));
   row.forEach((c,k)=>{const x=M+k*cw;T(c[0],x,y+30,23,400,CC.gr);ls[k].forEach((l,j)=>T(l,x,y+72+j*40,31,700,CC.ink))});
   y+=72+(h-1)*40+26}};
  const imgRow=(list,per=3,mw=290,mxh=230)=>{for(let k=0;k<list.length;k+=per){let mh=0,x=M+24;list.slice(k,k+per).forEach(u=>{const im=imgs.get(u);if(!im)return;
    const sc=Math.min(mw/im.width,mxh/im.height),w=im.width*sc,h=im.height*sc;
    if(!dry){ctx.drawImage(im,x,y+10,w,h);ctx.strokeStyle=CC.ln;ctx.lineWidth=2;ctx.strokeRect(x,y+10,w,h)}mh=Math.max(mh,h);x+=w+24});y+=mh+28}};

  /* encabezado */
  R(0,0,W,230,CC.bl);
  if(!dry&&logo){const d=150,cx=M+d/2,cy=115;ctx.save();ctx.beginPath();ctx.arc(cx,cy,d/2,0,7);ctx.clip();ctx.drawImage(logo,cx-d/2,cy-d/2,d,d);ctx.restore()}
  T(neg?'Comprobante del negocio - uso interno':WA_TITLE[t],M+190,98,30,400,'#c7daf2');
  T('Pedido N° '+p.id,M+190,174,72,900,CC.wh);
  R(0,230,W,150,CC.or);
  T('Fecha de entrega',M,274,28,700,CC.ink);
  T(p.entrega?fdt(p.entrega):'A definir',M,350,70,900,CC.ink);
  if(neg){T('Estado',W-M-380,274,28,700,CC.ink);T(p.estado||'-',W-M-380,340,46,900,CC.ink)}
  else{setF(500,22);wrapL('Puede tener un retraso de 48 horas hábiles desde la fecha de entrega del pedido.',22,500,400).forEach((l,i)=>T(l,W-M-400,286+i*30,22,500,CC.ink))}
  y=380;

  if(!neg){
   y+=30;grid([['Cliente',p.cliente]],1);
   grid([['Fecha del pedido',fdt(p.fecha)]],1);
   if((p.mockups||[]).length){const un=p.mockups.length===1;bar('Mockup del diseño');y+=6;imgRow(p.mockups,un?1:2,un?CW-48:(CW-72)/2,un?560:400);y+=10}
   p.items.forEach(it=>{
    bar(nombrePrenda(it),'x '+it.cant);
    sub('Ubicaciones de los bordados');
    it.bs.forEach(b=>{P('• '+nombreZona(b)+((b.ancho||b.alto)?` - ${b.ancho||'-'} x ${b.alto||'-'} cm`:''),M+24,29,700,CC.ink);if((b.imgs||[]).length)imgRow(b.imgs)});
    if(it.colorModo==='Por grilla'){const g=it.grilla.filter(c=>c.color||+c.cant).map(c=>`${c.color||'-'} x ${c.cant||0}`).join(', ');
     if(g){y+=10;sub('Cantidades por color');P('• '+g,M+24,29,400,CC.ink)}}
    const obs=[it.nota,...it.bs.map(b=>b.nota?`${nombreZona(b)}: ${b.nota}`:'')].filter(Boolean);
    if(obs.length){y+=10;sub('Observaciones');obs.forEach(o=>P('• '+o,M+24,29,400,CC.ink))}
    y+=14});
   if(p.notas){bar('Nota');P(p.notas,M+12,29,400,CC.ink)}
   y+=44;const h=150,x2=M+CW/2;
   R(M,y,CW,h,CC.tn);R(x2,y,CW/2,h,CC.or);
   T('Abonado',M+36,y+52,26,700,CC.gr);T($$(abonadoDe(p)),M+36,y+120,58,900,CC.bl);
   T('Saldo a pagar',x2+36,y+52,26,700,CC.ink);T($$(sd),x2+36,y+120,58,900,CC.ink);y+=h;
   if(t==='total'){y+=58;T('PAGO TOTAL - ¡Gracias por tu compra!',M,y,36,900,CC.bl)}
  }else{
   y+=30;
   grid([['Cliente',p.cliente],['Teléfono / WhatsApp',p.tel]],2);
   grid([['Canal',p.canal],['Estacionalidad',p.est+(p.rubro?' - '+p.rubro:'')],['Primer contacto',fdt(p.contacto)]],3);
   grid([['Fecha del pedido',fdt(p.fecha)],['Fecha de seña',fdt(p.fsena)],['Saldo cobrado',p.cobrado?'Sí':'No']],3);
   p.items.forEach((it,i)=>{
    bar(`${i+1}. ${nombrePrenda(it)}`,'x '+it.cant);y+=8;
    P(`Marca: ${it.marca||'-'}   |   Color: ${it.colorModo==='Por grilla'?'por grilla':(it.color||'-')}`,M+12,29,700,CC.ink);
    if(it.colorModo==='Por grilla')P('Grilla de colores: '+(it.grilla.filter(c=>c.color||+c.cant).map(c=>`${c.color||'-'} x ${c.cant||0}`).join(' / ')||'-'),M+12,27,400,CC.ink);
    if(it.nota)P('Obs. de la prenda: '+it.nota,M+12,27,400,CC.ink);
    it.bs.forEach((b,j)=>{
     y+=22;wrapL(`Ubicación ${j+1}: ${nombreZona(b)} - ${b.cat} - ${b.ancho||'-'} x ${b.alto||'-'} cm`,31,900,W-M-(M+44)).forEach((l,k)=>{y+=40;if(k===0)R(M+12,y-22,20,20,CC.or);T(l,M+44,y,31,900,CC.bl)});
     P('Colores / hilos: '+(b.hilos||'-'),M+44,28,700,CC.ink);
    if(neg)P('Precio unit.: '+$$(b.precio),M+44,27,400,CC.ink);
     if(b.nota)P('Obs.: '+b.nota,M+44,27,400,CC.ink);
     if((b.imgs||[]).length)imgRow(b.imgs)});
    if(neg){y+=10;P('Subtotal prenda: '+$$(sub_(it)),M+12,30,900,CC.bl)}y+=6});
   if((p.mockups||[]).length){bar('Mockup');y+=6;imgRow(p.mockups)}
   if(p.notas){bar('Notas generales');P(p.notas,M+12,29,400,CC.ink)}
   if(neg){y+=44;const h=150,cw3=CW/3;
   R(M,y,CW,h,CC.tn);R(M+2*cw3,y,cw3,h,CC.or);
   [['Total',$$(p.total),CC.bl],['Abonado'+(p.fsena?' - '+fdt(p.fsena):''),$$(abonadoDe(p)),CC.bl],['Saldo',$$(saldo(p)),CC.ink]].forEach((c,k)=>{
    T(c[0],M+k*cw3+28,y+52,25,700,k===2?CC.ink:CC.gr);T(c[1],M+k*cw3+28,y+118,50,900,c[2])});y+=h;
   y+=14;const pagoTxt=(PAGOS.find(x=>x[0]===p.pago)||['',p.pago||'—'])[1];
   const fin=[['Seña',$$(p.sena||0)],['Estado de pago',pagoTxt],['Medio de pago de la seña',p.medioPago?medioTxt(p.medioPago):'—'],['Medio del cobro final',p.medioPagoFinal?medioTxt(p.medioPagoFinal):'—'],['Precio de matriz',$$(p.matriz||0)]];
   if(p.costo!=null)fin.push(['Costo de la prenda para bordar',$$(p.costo)]);
   grid(fin,2)}
  }
  y+=56;R(M,y,CW,2,CC.ln);y+=44;
  T(neg?'Uso interno - datos privados, no enviar al cliente':'Comprobante de pedido - No válido como factura',M,y,22,400,CC.gr);
  T('Emitido el '+new Date().toLocaleDateString('es-AR'),W-M,y,22,400,CC.gr,'right');
  return y+44};

 const sub_=sub; /* alias: la función 'sub' del pedido queda tapada dentro de draw */
 const m=document.createElement('canvas').getContext('2d'),H=Math.ceil(draw(m,true));
 const cv=document.createElement('canvas');cv.width=W;cv.height=H;
 const ctx=cv.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);draw(ctx,false);
 return new Promise(r=>cv.toBlob(r,'image/jpeg',.92))}

const compNombre=(p,t,modo)=>`comprobante_${modo==='neg'?'negocio':'cliente'}_${t}_pedido_${p.id}_${String(p.cliente).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\W+/g,'_')}.jpg`;
async function pedidoConImagenes(p){
 if(!p||p.id==null||p.imagenesCargadas===true)return p;
 const completo=await cgc.obtenerPedido(p.id);
 if(completo)completo.imagenesCargadas=true;
 return completo||p;
}
async function bajarComp(p,t,modo){
 let completo=p;
 try{completo=await pedidoConImagenes(p)}catch(e){errorNube(e);return}
 const a=document.createElement('a');a.href=URL.createObjectURL(await jpgComprobante(completo,t,modo));a.download=compNombre(completo,t,modo);document.body.appendChild(a);a.click();a.remove()
}

function waDialog(p){
 let t=tipoDef(p),seq=0,prevUrl='';
 const canShare=!!(navigator.canShare&&navigator.share&&navigator.canShare({files:[new File(['a'],'a.jpg',{type:'image/jpeg'})]}));
 const d=document.createElement('div');
 d.style.cssText='position:fixed;inset:0;background:#050c1acc;backdrop-filter:blur(3px);display:flex;align-items:center;justify-content:center;padding:16px;z-index:99';
 d.innerHTML=`<div class="card dlg" style="max-width:600px;width:100%;margin:0;max-height:94vh;overflow:auto">
 <h2>Enviar por WhatsApp</h2>
 <p style="margin:0 0 12px;color:var(--mu)">Pedido N° ${p.id} · ${esc(p.cliente)}</p>
 <div class="seg" id="waT">${Object.keys(WA_T).map(k=>`<button class="s${k===t?' on':''}" data-t="${k}">${WA_T[k]}</button>`).join('')}</div>
 <div class="wa-note wa-warn" id="waW"></div>
 <label>Teléfono del cliente (con código de país)</label><input id="waTel" inputmode="tel" value="${esc(waTel(p.tel))}" placeholder="5493815551234">
 <label>Mensaje (podés editarlo)</label><textarea id="waMsg" rows="10"></textarea>
 <label>Comprobante para el cliente (imagen JPG)</label><img class="wa-prev" id="waPrev" alt="Vista previa del comprobante del cliente">
 <p class="wa-note">WhatsApp no permite adjuntar archivos desde un enlace: ${canShare?'usá <b>Compartir imagen</b> para mandar el comprobante junto al mensaje, o ':''}descargá la imagen del cliente y adjuntala en el chat. El comprobante del negocio es de uso interno: no lo envíes al cliente.</p>
 <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;margin-top:14px">
  <button class="s" data-a="close">Cerrar</button>${esDueno()?'<button class="s" data-a="neg">JPG del negocio</button>':''}<button class="s" data-a="cli">JPG del cliente</button>${canShare?'<button class="s" data-a="share">Compartir imagen</button>':''}<button data-a="open">Abrir WhatsApp</button></div></div>`;
 const msg=d.querySelector('#waMsg'),W_=d.querySelector('#waW'),img=d.querySelector('#waPrev');
 const upd=async()=>{msg.value=waMsg(p,t);
  W_.textContent=t==='sena'&&!(p.sena>0)?'Este pedido no tiene seña cargada.':t==='total'&&saldo(p)>0?'Este pedido figura con saldo pendiente (cambiá el estado de pago si ya lo pagó).':t==='saldo'&&p.cobrado?'El saldo de este pedido ya figura como cobrado.':'';
  const k=++seq;try{const b=await jpgComprobante(p,t,'cli');if(k!==seq)return;if(prevUrl)URL.revokeObjectURL(prevUrl);prevUrl=URL.createObjectURL(b);img.src=prevUrl}catch(e){}};
 const cerrar=()=>{seq++;if(prevUrl)URL.revokeObjectURL(prevUrl);d.remove()};
 upd();
 d.onclick=async e=>{
  if(e.target===d){cerrar();return}
  const g=e.target.dataset;
  if(g.t){t=g.t;d.querySelectorAll('#waT button').forEach(b=>b.classList.toggle('on',b.dataset.t===t));upd()}
  if(g.a==='close')cerrar();
  if(g.a==='cli'||g.a==='neg')bajarComp(p,t,g.a);
  if(g.a==='share'){const f=new File([await jpgComprobante(p,t,'cli')],compNombre(p,t,'cli'),{type:'image/jpeg'});
   try{await navigator.share({files:[f],text:msg.value})}catch(err){if(err.name!=='AbortError')ask('No se pudo compartir: '+err.message,{info:1})}}
  if(g.a==='open'){const n=d.querySelector('#waTel').value.replace(/\D/g,'');
   window.open('https://wa.me/'+n+'?text='+encodeURIComponent(msg.value),'_blank')}};
 document.body.appendChild(d)}

/* ---------- Zonas ---------- */
function renderZonas(){
 $('tz').innerHTML='<tr><th>Zona</th><th>Ancho máx. (cm)</th><th>Alto máx. (cm)</th><th></th></tr>'+ZONAS.map((z,i)=>`<tr>
 <td><input data-z="${i}" data-k="n" value="${esc(z.n)}"></td>
 <td><input type="number" min="0" data-z="${i}" data-k="mw" value="${z.mw||''}"></td>
 <td><input type="number" min="0" data-z="${i}" data-k="mh" value="${z.mh||''}"></td>
 <td><button class="s" data-z="${i}" data-a="delZ" title="Quitar zona">${TRASH}</button></td></tr>`).join('');
}
$('tz').addEventListener('input',e=>{const g=e.target.dataset;if(g.k===undefined)return;
 ZONAS[g.z][g.k]=g.k==='n'?e.target.value:(+e.target.value||0);save('zonas_bordados',ZONAS)});
$('tz').addEventListener('click',async e=>{const g=e.target.dataset;
 if(g.a==='delZ'&&ZONAS.length>1&&await ask('¿Quitar esta zona de la lista?',{ok:'Quitar'})){ZONAS.splice(g.z,1);save('zonas_bordados',ZONAS);renderZonas()}});
$('addZ').onclick=()=>{ZONAS.push({n:'Nueva zona'});save('zonas_bordados',ZONAS);renderZonas()};

/* ---------- Finanzas ---------- */
const MESES=['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
const FH=['PRODUCTO','MES','CLIENTE','CATEGORÍA','UNIDADES','COMPLEJIDAD (puntadas/u.)','TOTAL PUNTADAS','PRECIO DE MATRIZ','TICKET','COSTO','MARGEN FINAL','ESTACIONALIDAD','RUBRO','CANAL DE VENTA','PRIMER CONTACTO','FECHA DE SEÑA','FECHA DE ENTREGA','LEAD TIME (días)','PAGO','ABONADO','SALDO'];
const fd=s=>s?s.split('-').reverse().join('/'):'—';
const uniq=a=>[...new Set(a.filter(Boolean))];
const sum=(a,k)=>a.reduce((s,r)=>s+r[k],0);
const ltsDe=x=>x.map(r=>r.lt).filter(v=>v!==null);
const avg=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
const nf=v=>v===null?'—':(Math.round(v*10)/10).toLocaleString('es-AR');
function filaFin(p){
 const u=p.items.reduce((s,it)=>s+(+it.cant||0),0),pu=+p.puntadas||0;
 return{p,anio:+p.fecha.slice(0,4),mes:+p.fecha.slice(5,7)-1,prod:uniq(p.items.map(i=>nombrePrenda(i))).join(', '),
  cat:uniq(p.items.flatMap(i=>i.bs.map(b=>b.cat))).join(', '),u,pu,tp:pu*u,matriz:p.matriz||0,ticket:p.total||0,costo:p.costo||0,
  margen:(p.total||0)-(p.costo||0),lt:p.contacto&&p.entrega?Math.round((new Date(p.entrega)-new Date(p.contacto))/864e5):null}}
let finView=[],ticketTiposCache=[],ticketPeriodoTxt='';
function promedioTicket(lista){return lista.length?lista.reduce((s,r)=>s+(r.ticket||0),0)/lista.length:null}
function tiposProducto(rows){
 const map=new Map();
 rows.forEach(r=>{const vistos=new Set();(r.p.items||[]).forEach(it=>{
  const n=(nombrePrenda(it)||'').trim()||'Sin tipo';
  let o=map.get(n);if(!o){o={n,pedidos:0,u:0,facturado:0};map.set(n,o)}
  o.u+=+it.cant||0;o.facturado+=sub(it);if(!vistos.has(n)){o.pedidos+=1;vistos.add(n)}
 })});
 return [...map.values()].sort((a,b)=>b.facturado-a.facturado||a.n.localeCompare(b.n,'es'));
}
function kpiTicket(titulo,valor,cantidad,detalle){
 const sub=cantidad?`sobre ${cantidad} ${cantidad===1?'pedido':'pedidos'}`:(detalle||'');
 return `<div class="kpi"><small>${esc(titulo)}</small><b>${valor==null?'—':$$(valor)}</b>${sub?`<span style="display:block;margin:0">${esc(sub)}</span>`:''}</div>`;
}
function htmlFilaDetallada(r){
 const celdas=[esc(r.prod),MESES[r.mes],esc(r.p.cliente),esc(r.cat),r.u,
  `<input type="number" min="0" data-pid="${r.p.id}" value="${r.p.puntadas||''}" style="width:90px">`,
  r.tp.toLocaleString('es-AR'),$$(r.matriz),$$(r.ticket),$$(r.costo),$$(r.margen),
  esc(r.p.est)||'—',esc(r.p.rubro)||'—',esc(r.p.canal),fd(r.p.contacto),fd(r.p.fsena),fd(r.p.entrega),
  r.lt===null?'—':r.lt,(PAGOS.find(x=>x[0]===r.p.pago)||['',r.p.pago||'—'])[1],$$(abonadoDe(r.p)),$$(saldo(r.p))];
 return '<tr>'+celdas.map(x=>`<td>${x}</td>`).join('')+'</tr>';
}
function pintarPaginada(clave,tamano,input,meta,tablaId,cabezas,filas,vacioBusqueda){
 usarLista(clave,tamano).repintar=renderFin;
 const corte=cortarLista(clave,tamano,filas,input?input.value:'');
 const vacio=filas.length?vacioBusqueda:'Sin datos en este período.';
 $(tablaId).innerHTML=corte.visibles.length?'<tr>'+cabezas.map(h=>`<th>${h}</th>`).join('')+'</tr>'+corte.visibles.map(f=>f.html).join(''):`<tr><td colspan="${cabezas.length}">${vacio}</td></tr>`;
 pintarCorte(meta,botonMas(clave),corte);
 return corte;
}
$('fm').innerHTML='<option value="">Todos los meses</option>'+MESES.map((m,i)=>`<option value="${i}">${m}</option>`).join('');
function pasaFin(p){
 const d=p.fecha||'';
 if($('fdesde').value&&d<$('fdesde').value)return false;
 if($('fhasta').value&&d>$('fhasta').value)return false;
 const cli=$('fcli').value.trim().toLowerCase();
 if(cli&&!(p.cliente||'').toLowerCase().includes(cli))return false;
 if($('fsrv').value&&!(p.items||[]).some(it=>(it.tipoServicio||'tercero')===$('fsrv').value))return false;
 return true;
}
function renderFin(){
 const all=pedidos.filter(p=>p.estado!=='Cancelado'&&pasaFin(p)).map(filaFin),cy=$('fy').value||String(new Date().getFullYear()),cm=$('fm').value;
 $('fy').innerHTML=uniq([...all.map(r=>r.anio),new Date().getFullYear()]).sort().map(y=>`<option${String(y)===cy?' selected':''}>${y}</option>`).join('');
 const ry=all.filter(r=>r.anio==cy),rows=(cm===''?ry:ry.filter(r=>r.mes==cm)).sort((a,b)=>a.p.id-b.p.id);finView=rows;
 const L=ltsDe(rows);
 renderRubros(rows);
 $('fk').innerHTML=[['Lead time promedio',nf(avg(L)),'días'],['Más corto',L.length?Math.min(...L):'—','días'],['Más largo',L.length?Math.max(...L):'—','días'],['Pedidos con lead time',L.length+' de '+rows.length,'']]
  .map(k=>`<div class="kpi"><small>${k[0]}</small><b>${k[1]}</b>${k[2]?`<span>${k[2]}</span>`:''}</div>`).join('');
 const promAnio=promedioTicket(ry),mensual=cm!=='',promMes=mensual?promedioTicket(rows):null;
 $('fTicket').innerHTML=kpiTicket('Ticket promedio anual',promAnio,ry.length,ry.length?'':`Sin pedidos en ${cy}`)
  +kpiTicket('Ticket promedio mensual',mensual?promMes:null,mensual?rows.length:0,mensual?(rows.length?'':`Sin pedidos en ${MESES[+cm]}`):'Elegí un mes arriba');
 ticketPeriodoTxt=mensual?`${MESES[+cm]} ${cy}`:`Año ${cy} (todos los meses)`;
 ticketTiposCache=tiposProducto(rows);
 if(document.getElementById('dlgTipos')&&listasPagina.get('tipos')?.repintar)listasPagina.get('tipos').repintar();
 usarLista('ft',20).repintar=renderFin;
 const filasDet=rows.map(r=>({texto:[r.prod,MESES[r.mes],r.p.cliente,r.p.id,r.cat,r.u,r.p.puntadas,r.tp,r.matriz,r.ticket,r.costo,r.margen,r.p.est,r.p.rubro,r.p.canal,r.p.contacto,r.p.fsena,r.p.entrega,r.lt,r.p.pago].join(' '),html:htmlFilaDetallada(r),r}));
 const corteFt=cortarLista('ft',20,filasDet,$('qFt').value);
 $('ft').querySelector('thead').innerHTML='<tr>'+FH.map(h=>`<th>${h}</th>`).join('')+'</tr>';
 $('ftBody').innerHTML=corteFt.visibles.length?corteFt.visibles.map(f=>f.html).join(''):`<tr><td colspan="${FH.length}">${rows.length?'Ningún pedido coincide con la búsqueda.':'Sin pedidos en este período.'}</td></tr>`;
 const base=corteFt.filtradas.map(f=>f.r),Lt=ltsDe(base),td=a=>a.map(x=>`<td>${x}</td>`).join('');
 $('ftFoot').innerHTML=base.length?'<tr style="font-weight:600">'+td(['TOTAL','','','',sum(base,'u'),'',sum(base,'tp').toLocaleString('es-AR'),$$(sum(base,'matriz')),$$(sum(base,'ticket')),$$(sum(base,'costo')),$$(sum(base,'margen')),'','','','','','',Lt.length?nf(avg(Lt))+' prom.':'','','',''])+'</tr>':'';
 pintarCorte($('metaFt'),botonMas('ft'),corteFt);
 const fila=(n,x)=>td([n,x.length,sum(x,'u'),sum(x,'tp').toLocaleString('es-AR'),$$(sum(x,'ticket')),$$(sum(x,'costo')),$$(sum(x,'margen')),nf(avg(ltsDe(x)))]);
 $('fr').innerHTML='<tr>'+['MES','PEDIDOS','UNIDADES','TOTAL PUNTADAS','TICKET','COSTO','MARGEN','LEAD TIME PROM. (días)'].map(h=>`<th>${h}</th>`).join('')+'</tr>'
  +MESES.map((m,i)=>'<tr>'+fila(m,ry.filter(r=>r.mes===i))+'</tr>').join('')+'<tr style="font-weight:600">'+fila('TOTAL '+cy,ry)+'</tr>';
 renderFinExtra(rows);
}
function renderRubros(rows){
 const key=v=>String(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim(),m=new Map();
 rows.filter(r=>r.p.est==='Ciclo laboral').forEach(r=>{const n=(r.p.rubro||'').trim()||'Sin rubro',k=key(n);
  if(!m.has(k))m.set(k,{n,x:[]});m.get(k).x.push(r)});
 const g=[...m.values()].sort((a,b)=>b.x.length-a.x.length||sum(b.x,'ticket')-sum(a.x,'ticket')),tot=g.reduce((s,o)=>s+o.x.length,0);
 $('fru').innerHTML=g.length?'<tr>'+['#','RUBRO','PEDIDOS','% DEL CICLO LABORAL','UNIDADES','TICKET','MARGEN'].map(h=>`<th>${h}</th>`).join('')+'</tr>'
  +g.map((o,i)=>'<tr>'+[i+1,esc(o.n),o.x.length,Math.round(o.x.length*100/tot)+'%',sum(o.x,'u'),$$(sum(o.x,'ticket')),$$(sum(o.x,'margen'))].map(v=>`<td>${v}</td>`).join('')+'</tr>').join('')
  :'<tr><td>Todavía no hay pedidos de ciclo laboral con rubro en este período.</td></tr>'}
function renderFinExtra(rows){
 const porPrenda=new Map(),porCliente=new Map();
 rows.forEach(r=>{(r.p.items||[]).forEach(it=>{const n=nombrePrenda(it)||'Sin prenda';if(!porPrenda.has(n))porPrenda.set(n,{n,u:0,ticket:0});const o=porPrenda.get(n);o.u+=+it.cant||0;o.ticket+=sub(it)});
  const c=r.p.cliente||'Sin cliente';if(!porCliente.has(c))porCliente.set(c,{n:c,pedidos:0,ticket:0,saldo:0});const o=porCliente.get(c);o.pedidos++;o.ticket+=r.ticket;o.saldo+=saldo(r.p)});
 const tabla=(el,cabezas,filas)=>$(el).innerHTML=filas.length?'<tr>'+cabezas.map(h=>`<th>${h}</th>`).join('')+'</tr>'+filas.join(''):'<tr><td>Sin datos en este período.</td></tr>';
 pintarPaginada('prenda',20,$('qPrenda'),$('metaPrenda'),'fPrenda',['PRENDA','UNIDADES','FACTURADO'],[...porPrenda.values()].sort((a,b)=>b.ticket-a.ticket).map(o=>({texto:[o.n,o.u,o.ticket].join(' '),html:'<tr>'+[esc(o.n),o.u,$$(o.ticket)].map(v=>`<td>${v}</td>`).join('')+'</tr>'})),'Ninguna prenda coincide con la búsqueda.');
 pintarPaginada('cliente',20,$('qCliente'),$('metaCliente'),'fCliente',['CLIENTE','PEDIDOS','FACTURADO','SALDO'],[...porCliente.values()].sort((a,b)=>b.ticket-a.ticket).map(o=>({texto:[o.n,o.pedidos,o.ticket,o.saldo].join(' '),html:'<tr>'+[esc(o.n),o.pedidos,$$(o.ticket),$$(o.saldo)].map(v=>`<td>${v}</td>`).join('')+'</tr>'})),'Ningún cliente coincide con la búsqueda.');
 const pagos=PAGOS.map(([v,n])=>{const lista=rows.filter(r=>r.p.pago===v);return {n,c:lista.length,t:lista.reduce((s,r)=>s+r.ticket,0)}});
 tabla('fPago',['ESTADO','PEDIDOS','FACTURADO'],pagos.map(o=>'<tr>'+[o.n,o.c,$$(o.t)].map(v=>`<td>${v}</td>`).join('')+'</tr>'));
 const cobrar=pedidos.filter(p=>p.estado==='Entregado'&&saldo(p)>0&&pasaFin(p));
 tabla('fCobrar',['N°','CLIENTE','ENTREGADO','TOTAL','ABONADO','SALDO','PAGO'],cobrar.map(p=>'<tr>'+[p.id,esc(p.cliente),fd(p.fentregado),$$(p.total),$$(abonadoDe(p)),$$(saldo(p)),(PAGOS.find(x=>x[0]===p.pago)||['',p.pago])[1]].map(v=>`<td>${v}</td>`).join('')+'</tr>'));
 const enFecha=c=>!c.fecha||(($('fy').value?c.fecha.slice(0,4)===$('fy').value:true)&&($('fm').value===''||+c.fecha.slice(5,7)-1===+$('fm').value)&&(!$('fdesde').value||c.fecha>=$('fdesde').value)&&(!$('fhasta').value||c.fecha<=$('fhasta').value)&&(!$('fcli').value.trim()||(c.cliente||'').toLowerCase().includes($('fcli').value.trim().toLowerCase())));
 const cotis=(cotizacionesNube||[]).filter(enFecha);
 const convertidas=cotis.filter(c=>c.estado==='convertida').length;
 $('fConv').textContent=cotis.length?`Conversión: ${convertidas} de ${cotis.length} cotizaciones se hicieron pedido (${Math.round(convertidas*100/cotis.length)}%).`:'Todavía no hay cotizaciones en este período.';
 const hoy=PHoy();
 pintarPaginada('coti',20,$('qCoti'),$('metaCoti'),'fCoti',['N°','CLIENTE','FECHA','TOTAL','COSTO EST.','MARGEN','ESTADO'],cotis.map(c=>{const costo=c.costoEstimado==null?null:+c.costoEstimado;const margen=costo==null?null:(+c.total||0)-costo;const vencida=c.estado==='emitida'&&c.fecha&&sumaDias(c.fecha,5)<hoy;const estado=c.estado==='convertida'?'Convertida':vencida?'Vencida':'Vigente';return {texto:[c.numero,c.cliente,c.fecha,c.total,estado].join(' '),html:'<tr>'+[c.numero,esc(c.cliente)||'—',fd(c.fecha),$$(c.total),costo==null?'—':$$(costo),margen==null?'—':$$(margen),estado].map(v=>`<td>${v}</td>`).join('')+'</tr>'}}),'Ninguna cotización coincide con la búsqueda.');
 const gastosPeriodo=gastos.filter(g=>enFecha({fecha:g.fecha,cliente:''}));
 const tipos={materiales:'Materiales',mano_de_obra:'Mano de obra',envio:'Envío',otro:'Otro'};
 usarLista('gastos',20).repintar=renderFin;
 const filasGasto=gastosPeriodo.map(g=>({texto:[g.fecha,tipos[g.tipo]||g.tipo,g.concepto,g.monto,g.pedido].join(' '),html:`<tr><td>${fd(g.fecha)}</td><td>${esc(tipos[g.tipo]||g.tipo)}</td><td>${esc(g.concepto)}</td><td>${$$(g.monto)}</td><td>${esc(g.pedido)||'—'}</td><td><button type="button" class="s" data-gasto="${esc(g.id)}">Quitar</button></td></tr>`}));
 const corteGastos=cortarLista('gastos',20,filasGasto,$('qGastos').value);
 $('gBody').innerHTML=corteGastos.visibles.length?corteGastos.visibles.map(f=>f.html).join(''):`<tr><td colspan="6">${gastosPeriodo.length?'Ningún gasto coincide con la búsqueda.':'Sin gastos en este período.'}</td></tr>`;
 pintarCorte($('metaGastos'),botonMas('gastos'),corteGastos);
 const sumaGastos=gastosPeriodo.reduce((s,g)=>s+(+g.monto||0),0);
 const facturado=rows.reduce((s,r)=>s+r.ticket,0),costoPrendas=rows.reduce((s,r)=>s+r.costo,0);
 const clave=$('fy').value+'-'+($('fm').value===''?'':String(+$('fm').value+1).padStart(2,'0'));
 const fijos=$('fm').value===''?Object.entries(COSTOS).filter(([k])=>k.startsWith($('fy').value+'-')).flatMap(([,v])=>v): (COSTOS[clave]||[]);
 const fijosTot=cTot(fijos).t;
 $('fExtra').innerHTML=[['Facturado',facturado],['Gastos del período',sumaGastos],['Margen real',facturado-costoPrendas-sumaGastos-fijosTot]].map(k=>`<div class="kpi${k[0]==='Margen real'&&k[1]<0?' neg':''}"><small>${k[0]}</small><b>${$$(k[1])}</b></div>`).join('');
 const alertas=cobrar.map(p=>`Pedido N° ${p.id} de ${p.cliente} entregado con saldo ${$$(saldo(p))}.`);
 $('fAlertas').innerHTML=alertas.length?alertas.map(a=>`<div class="alert">${esc(a)}</div>`).join(''):'<p class="pok">Sin cuentas por cobrar en este período.</p>';
}
$('fy').onchange=$('fm').onchange=()=>{resetPaginasFin();renderFin()};
['fdesde','fhasta','fcli','fsrv'].forEach(id=>$(id).addEventListener('input',()=>{resetPaginasFin();renderFin()}));
$('fpdf').onclick=()=>{
 const prev=[...listasPagina.entries()].map(([k,e])=>[k,e.n]);
 ['ft','prenda','cliente','coti','gastos'].forEach(clave=>{const est=listasPagina.get(clave);if(est)est.n=1e9});
 renderFin();$('fin').classList.add('imprimir');print();$('fin').classList.remove('imprimir');
 for(const [k,n] of prev){const est=listasPagina.get(k);if(est)est.n=n}
 renderFin();
};
function abrirTicketTipos(){
 document.getElementById('dlgTipos')?.remove();
 const est=usarLista('tipos',20);est.q='';est.n=20;
 const d=document.createElement('div');d.id='dlgTipos';
 d.style.cssText='position:fixed;inset:0;background:#050c1acc;backdrop-filter:blur(3px);display:flex;align-items:center;justify-content:center;padding:16px;z-index:99';
 d.innerHTML=`<div class="card dlg" style="max-width:760px;width:100%;margin:0;max-height:94vh;overflow:auto"><h2>Ticket promedio por tipo de producto</h2>
 <p class="w" id="tiposPeriodo"></p><p class="w">Cada tipo suma lo facturado en esa prenda. La matriz no se reparte. El promedio es ese total dividido la cantidad de pedidos que incluyen la prenda. Se muestran 20. + Ver más carga otras 20 y el buscador mira todos los tipos.</p>
 <input class="lista-q" data-lista="tipos" placeholder="Buscar tipo de producto…" autocomplete="off"><p class="w lista-meta"></p>
 <div class="scroll"><table><thead><tr><th>TIPO DE PRODUCTO</th><th>PEDIDOS</th><th>UNIDADES</th><th>FACTURADO</th><th>TICKET PROMEDIO</th></tr></thead><tbody></tbody></table></div>
 <div style="display:flex;gap:8px;justify-content:space-between;flex-wrap:wrap;margin-top:12px"><button type="button" class="s ver-mas" data-lista="tipos" hidden>+ Ver más</button><button type="button" class="s" data-a="cerrar">Cerrar</button></div></div>`;
 const pintar=()=>{
  const input=d.querySelector('.lista-q');
  if(input&&document.activeElement!==input)input.value=est.q;
  if(input)est.q=input.value;
  const filas=ticketTiposCache.map(o=>({texto:[o.n,o.pedidos,o.u,o.facturado].join(' '),o}));
  const corte=cortarLista('tipos',20,filas,est.q);
  d.querySelector('#tiposPeriodo').textContent='Período: '+ticketPeriodoTxt+'.';
  d.querySelector('tbody').innerHTML=corte.visibles.length?corte.visibles.map(({o})=>'<tr>'+[esc(o.n),o.pedidos,o.u,$$(o.facturado),$$(o.pedidos?o.facturado/o.pedidos:0)].map(v=>`<td>${v}</td>`).join('')+'</tr>').join(''):`<tr><td colspan="5">${ticketTiposCache.length?'Ningún tipo coincide con la búsqueda.':'No hay prendas en este período.'}</td></tr>`;
  pintarCorte(d.querySelector('.lista-meta'),d.querySelector('.ver-mas'),corte);
 };
 est.repintar=pintar;
 const tecla=e=>{if(e.key==='Escape')cerrar()};
 const cerrar=()=>{if(listasPagina.get('tipos')?.repintar===pintar)listasPagina.get('tipos').repintar=null;document.removeEventListener('keydown',tecla);d.remove()};
 d.addEventListener('click',e=>{if(e.target===d||e.target.dataset.a==='cerrar')cerrar()});
 document.addEventListener('keydown',tecla);document.body.appendChild(d);pintar();d.querySelector('.lista-q').focus();
}
$('fTicketTipos').onclick=abrirTicketTipos;
$('gFecha').value=new Date().toLocaleDateString('en-CA');
$('gAdd').onclick=async()=>{
 const concepto=$('gConcepto').value.trim();
 if(!concepto){ask('Falta el concepto del gasto.',{info:1});return}
 try{const g=await cgc.agregarGasto({fecha:$('gFecha').value||PHoy(),tipo:$('gTipo').value,concepto,monto:Math.round(+$('gMonto').value||0),pedido:$('gPedido').value||null});
  gastos.unshift(g);$('gConcepto').value='';$('gMonto').value=0;$('gPedido').value='';renderFin();
 }catch(e){errorNube(e)}
};
$('gTabla').onclick=async e=>{const id=e.target.dataset.gasto;if(!id)return;if(!await ask('¿Quitar este gasto?',{ok:'Quitar'}))return;
 try{await cgc.borrarGasto(id);gastos=gastos.filter(g=>String(g.id)!==String(id));renderFin()}catch(err){errorNube(err)}};
$('ft').addEventListener('change',e=>{const id=e.target.dataset.pid;if(id===undefined)return;
 const p=pedidos.find(x=>x.id==id);p.puntadas=Math.max(0,Math.round(+e.target.value||0));save('pedidos_bordados',pedidos);renderFin()});
$('fcsv').onclick=()=>{const q=v=>'"'+String(v).replace(/"/g,'""')+'"';
 const L=[FH.map(q).join(';'),...finView.map(r=>[r.prod,MESES[r.mes],r.p.cliente,r.cat,r.u,r.p.puntadas||0,r.tp,r.matriz,r.ticket,r.costo,r.margen,r.p.est||'',r.p.rubro||'',r.p.canal,r.p.contacto||'',r.p.fsena||'',r.p.entrega||'',r.lt===null?'':r.lt,r.p.pago||'',abonadoDe(r.p),saldo(r.p)].map(q).join(';')),'', 'GASTOS', ...gastos.map(g=>[g.fecha,g.tipo,g.concepto,g.monto,g.pedido||''].map(q).join(';'))];
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+L.join('\r\n')],{type:'text/csv;charset=utf-8'}));
 a.download='finanzas_'+$('fy').value+($('fm').value===''?'':'_'+MESES[$('fm').value])+'.csv';document.body.appendChild(a);a.click();a.remove()};

/* ---------- Costos fijos ---------- */
/* costos en la nube */
const CBASE=[['Alquiler',120000,0,1],['Sueldos',4000000,0,0],['Servicios',540000,0,0],['Mantenimiento',50000,0,0],['Depreciación de máquinas',237000,1,0],['Software',8000,0,0],['Teléfono',40000,0,0]];
const cKey=()=>$('cy').value+'-'+String(+$('cm').value+1).padStart(2,'0');
const cTot=a=>{const t=a.reduce((s,c)=>s+(+c.m||0),0),d=a.filter(c=>c.nc).reduce((s,c)=>s+(+c.m||0),0);return{t,d,caja:t-d}};
const cSave=()=>save('costos_bordados',COSTOS);
$('cm').innerHTML=MESES.map((m,i)=>`<option value="${i}">${m}</option>`).join('');$('cm').value=new Date().getMonth();
function cResumen(){
 const a=COSTOS[cKey()]||[],T=cTot(a);
 $('ck').innerHTML=[['Total del mes',$$(T.t)],['Gastos de caja (sale plata)',$$(T.caja)],['Depreciación (no es caja)',$$(T.d)],['Conceptos cargados',a.length]].map(k=>`<div class="kpi"><small>${k[0]}</small><b>${k[1]}</b></div>`).join('');
 const tc=$('ctTot');if(tc)tc.textContent=$$(T.t);
 const y=$('cy').value,fila=(n,x)=>'<tr'+(x==='T'?' style="font-weight:600"':'')+'>'+[n,...x.map(v=>v)].map(v=>`<td>${v}</td>`).join('')+'</tr>';
 let ty=0,tcj=0,td=0;
 $('cr').innerHTML='<tr>'+['MES','TOTAL','GASTOS DE CAJA','DEPRECIACIÓN'].map(h=>`<th>${h}</th>`).join('')+'</tr>'
  +MESES.map((m,i)=>{const l=COSTOS[y+'-'+String(i+1).padStart(2,'0')]||[];if(!l.length)return fila(m,['—','—','—']);const t=cTot(l);ty+=t.t;tcj+=t.caja;td+=t.d;return fila(m,[$$(t.t),$$(t.caja),$$(t.d)])}).join('')
  +fila('TOTAL '+y,[$$(ty),$$(tcj),$$(td)]).replace('<tr>','<tr style="font-weight:600">')}
function renderCostos(){
 const cur=$('cy').value||String(new Date().getFullYear()),ny=new Date().getFullYear();
 $('cy').innerHTML=uniq([...Object.keys(COSTOS).map(k=>k.slice(0,4)),String(ny),String(ny+1)]).sort().map(y=>`<option${y===cur?' selected':''}>${y}</option>`).join('');
 const a=COSTOS[cKey()]||[];
 $('ct').innerHTML=a.length?'<tr><th>Concepto</th><th>Monto mensual ($)</th><th>Tipo</th><th>IPC trimestral</th><th></th></tr>'
  +a.map((c,i)=>`<tr><td><input data-i="${i}" data-k="n" value="${esc(c.n)}" placeholder="Ej: Alquiler"></td>
 <td><input type="number" min="0" data-i="${i}" data-k="m" value="${c.m||''}" style="min-width:110px"></td>
 <td><select data-i="${i}" data-k="nc"><option value="0"${c.nc?'':' selected'}>Gasto de caja</option><option value="1"${c.nc?' selected':''}>Depreciación (no es caja)</option></select></td>
 <td style="text-align:center"><input type="checkbox" data-i="${i}" data-k="ipc"${c.ipc?' checked':''} style="width:auto"></td>
 <td><button class="s" data-i="${i}" data-a="del" title="Quitar costo">${TRASH}</button></td></tr>`).join('')
  +'<tr style="font-weight:600"><td>TOTAL DEL MES</td><td id="ctTot"></td><td></td><td></td><td></td></tr>'
  :'<tr><td>Todavía no hay costos cargados en este mes. Podés <b>agregar</b> uno, <b>copiar el mes anterior</b> o <button class="s" data-a="base">cargar los conceptos habituales</button>.</td></tr>';
 cResumen()}
$('cy').onchange=$('cm').onchange=renderCostos;
$('ct').addEventListener('input',e=>{const g=e.target.dataset;if(g.i===undefined||e.target.tagName==='SELECT'||e.target.type==='checkbox')return;
 const c=COSTOS[cKey()][g.i];c[g.k]=g.k==='m'?Math.max(0,Math.round(+e.target.value||0)):e.target.value;cSave();cResumen()});
$('ct').addEventListener('change',e=>{const g=e.target.dataset;if(g.i===undefined||!(e.target.tagName==='SELECT'||e.target.type==='checkbox'))return;
 const c=COSTOS[cKey()][g.i];c[g.k]=g.k==='nc'?+e.target.value:(e.target.checked?1:0);cSave();renderCostos()});
$('ct').addEventListener('click',async e=>{const g=e.target.closest('button');if(!g)return;const k=cKey(),a=COSTOS[k]||[];
 if(g.dataset.a==='base'){COSTOS[k]=CBASE.map(([n,m,nc,ipc])=>({n,m,nc,ipc}));cSave();renderCostos()}
 if(g.dataset.a==='del'&&await ask('¿Quitar este costo de '+MESES[+$('cm').value]+' '+$('cy').value+'?',{ok:'Quitar'})){a.splice(+g.dataset.i,1);if(!a.length)delete COSTOS[k];cSave();renderCostos()}});
$('cAdd').onclick=()=>{const k=cKey();(COSTOS[k]||(COSTOS[k]=[])).push({n:'',m:0,nc:0,ipc:0});cSave();renderCostos();
 const r=[...document.querySelectorAll('#ct input[data-k=n]')].pop();if(r)r.focus()};
$('cCopy').onclick=async()=>{
 let y=+$('cy').value,m=+$('cm').value-1;if(m<0){m=11;y--}
 const src=COSTOS[y+'-'+String(m+1).padStart(2,'0')],k=cKey();
 if(!src||!src.length){ask('No hay costos cargados en '+MESES[m]+' '+y+'.',{info:1});return}
 if((COSTOS[k]||[]).length&&!await ask('Este mes ya tiene costos cargados. ¿Reemplazarlos por los de '+MESES[m]+' '+y+'?',{ok:'Reemplazar'}))return;
 let pct=0;
 if(src.some(c=>c.ipc)){const r=await ask('Aumento por IPC (%) para los conceptos marcados con IPC trimestral (por ejemplo, el alquiler).\nDejá vacío si este mes no hay aumento.',{input:1,ok:'Copiar'});if(r===null)return;pct=parseFloat(String(r).replace(',','.'))||0}
 COSTOS[k]=src.map(c=>({...c,m:c.ipc?Math.round(c.m*(1+pct/100)):c.m}));cSave();renderCostos()};

/* ---------- Panel de control ---------- */
$('pm').innerHTML=MESES.map((m,i)=>`<option value="${i}">${m}</option>`).join('');$('pm').value=new Date().getMonth();
const PHoy=()=>new Date().toLocaleDateString('en-CA');
function sumaDias(iso,n){const d=new Date(iso+'T12:00:00');d.setDate(d.getDate()+n);return d.toLocaleDateString('en-CA')}
const Pdias=(a,b)=>Math.round((new Date(a)-new Date(b))/864e5);
/* configuración del panel en la nube */
$('pmm').value=PCFG.mm;
$('pmm').oninput=()=>{PCFG.mm=Math.max(0,Math.min(100,+$('pmm').value||0));save('panel_cfg_bordados',PCFG);renderPanel()};
function renderPanel(){
 const ny=new Date().getFullYear(),cur=$('py').value||String(ny);
 $('py').innerHTML=uniq([...pedidos.map(p=>p.fecha.slice(0,4)),...Object.keys(COSTOS).map(k=>k.slice(0,4)),String(ny)]).sort().map(y=>`<option${y===cur?' selected':''}>${y}</option>`).join('');
 const y=+$('py').value,m=+$('pm').value;
 const ps=pedidos.filter(p=>p.estado!=='Cancelado'&&+p.fecha.slice(0,4)===y&&+p.fecha.slice(5,7)-1===m);
 const fact=ps.reduce((s,p)=>s+(p.total||0),0),cob=ps.reduce((s,p)=>s+Math.min(abonadoDe(p),p.total||0),0),
  costoP=ps.reduce((s,p)=>s+(p.costo||0),0),bruta=fact-costoP,
  gastosMes=gastos.filter(g=>(g.fecha||'').startsWith(y+'-'+String(m+1).padStart(2,'0'))).reduce((s,g)=>s+(+g.monto||0),0),
  cf=cTot(COSTOS[y+'-'+String(m+1).padStart(2,'0')]||[]),neta=bruta-cf.t-gastosMes,netaCaja=bruta-cf.caja-gastosMes;
 const K=(t,v,sub,cl)=>`<div class="kpi ${cl||''}"><small>${t}</small><b>${$$(v)}</b>${sub?`<span style="display:block;margin:0">${sub}</span>`:''}</div>`;
 const sinCf=cf.t===0;
 $('pk1').innerHTML=K('Facturado',fact,ps.length+(ps.length===1?' pedido':' pedidos'),'big')
  +K('Costos fijos del mes',cf.t,sinCf?'⚠ no hay costos fijos cargados en este mes':'caja '+$$(cf.caja)+' · depreciación '+$$(cf.d),'big')
  +K('Ganado (costos fijos y gastos)',neta,'facturado − prendas − gastos ('+$$(gastosMes)+') − costos fijos · sin depreciación: '+$$(netaCaja),'big'+(neta<0?' neg':''));
 $('pk2').innerHTML=K('Cobrado',cob,'ya entró (señas + saldos cobrados)')+K('Por cobrar',fact-cob,'saldos pendientes')+K('Ganancia bruta',bruta,'facturado − costo de prendas, antes de costos fijos');
 const pc=cf.t>0?Math.min(100,Math.max(0,Math.round(bruta*100/cf.t))):null;
 $('pBar').innerHTML=cf.t>0?`<div class="pbar"><i style="width:${pc}%"></i></div><p style="margin:8px 0 0">${bruta>=cf.t?'Ya cubriste los costos fijos de '+MESES[m]+'. Ganancia neta: '+$$(neta)+'.':'La ganancia bruta cubre el '+pc+'% de los costos fijos. Faltan '+$$(cf.t-bruta)+' para cubrirlos.'}</p>`
  :'<p style="margin:0;color:var(--mu)">Todavía no cargaste costos fijos para este mes (pestaña Costos fijos).</p>';
 $('pNota').textContent='Los pedidos cuentan en el mes de su fecha de pedido; los cancelados no entran. Los atrasados se revisan en todos los meses. Se actualiza solo al cambiar cualquier dato.';

 /* --- margen por pedido, entregas y atrasos --- */
 const hoy=PHoy(),mm=PCFG.mm,K2=(t,v,sub,cl)=>`<div class="kpi ${cl||''}"><small>${t}</small><b>${v}</b>${sub?`<span style="display:block;margin:0">${sub}</span>`:''}</div>`;
 const fil=ps.map(p=>{const t=p.total||0,c=p.costo||0;return{p,t,c,mg:t-c,mp:t>0?(t-c)*100/t:null,sc:!(c>0)}});
 const bajos=fil.filter(r=>!r.sc&&r.mp!==null&&r.mp<mm),sinC=fil.filter(r=>r.sc&&r.t>0);
 const atr=pedidos.filter(p=>p.estado!=='Cancelado'&&p.estado!=='Entregado'&&p.entrega&&p.entrega<hoy).map(p=>({p,d:Pdias(hoy,p.entrega)})).sort((a,b)=>b.d-a.d);
 const ent=ps.filter(p=>p.estado==='Entregado'&&p.entrega&&p.fentregado),okT=ent.filter(p=>p.fentregado<=p.entrega).length,sinF=ps.filter(p=>p.estado==='Entregado'&&!(p.entrega&&p.fentregado)).length;
 const lt=p=>p.contacto&&p.entrega?Pdias(p.entrega,p.contacto):null,ltAll=ps.map(lt).filter(v=>v!==null);
 const f1=v=>(Math.round(v*10)/10).toLocaleString('es-AR')+'%';

 /* alertas */
 const A=[],nw=new Date(),mesAct=y===nw.getFullYear()&&m===nw.getMonth(),mesPas=y*12+m<nw.getFullYear()*12+nw.getMonth();
 if(cf.t>0){const cov=Math.round(bruta*100/cf.t),esp=mesPas?100:(mesAct?Math.round(nw.getDate()*100/new Date(y,m+1,0).getDate()):0);
  if(cov<esp)A.push(['','Cobertura de costos fijos baja: la ganancia bruta cubre el '+cov+'%'+(mesAct?' y a esta altura del mes debería ir en '+esp+'%':' y el mes ya terminó')+'. Faltan '+$$(Math.max(0,cf.t-bruta))+'.'])}
 atr.slice(0,5).forEach(r=>A.push(['','Pedido N° '+r.p.id+' ('+esc(r.p.cliente)+') atrasado '+r.d+(r.d===1?' día':' días')+'. Entrega prevista: '+fd(r.p.entrega)+'.']));
 if(atr.length>5)A.push(['','Y '+(atr.length-5)+' pedidos más atrasados (ver la tabla de abajo).']);
 $('pAl').innerHTML=A.length?A.map(a=>`<div class="alert ${a[0]}">${a[1]}</div>`).join(''):'<p class="pok">Sin alertas ✓</p>';

 /* indicadores */
 $('pk3').innerHTML=K2('Entregados a tiempo',ent.length?Math.round(okT*100/ent.length)+'%':'—',ent.length?okT+' de '+ent.length+' entregados'+(sinF?' · '+sinF+' sin fecha real':''):(sinF?sinF+' entregados sin fecha real (se registra al marcar "Entregado")':'todavía no hay entregas en este mes'),ent.length&&okT/ent.length<.8?'neg':'')
  +K2('Pedidos atrasados',atr.length,'abiertos con entrega vencida (todos los meses)',atr.length?'neg':'')
  +K2('Lead time promedio',ltAll.length?nf(avg(ltAll))+'<span>días</span>':'—','primer contacto → fecha de entrega');

 /* por rubro */
 const key=v=>String(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim(),G=new Map();
 ps.forEach(p=>{const n=(p.rubro||'').trim()||(p.est||'').trim()||'Sin rubro',k=key(n);if(!G.has(k))G.set(k,{n,x:[]});G.get(k).x.push(p)});
 const gr=[...G.values()].sort((a,b)=>b.x.length-a.x.length);
 $('pRub').innerHTML=gr.length?'<tr>'+['RUBRO','PEDIDOS','FACTURADO','MARGEN %','LEAD TIME PROM. (días)'].map(h=>`<th>${h}</th>`).join('')+'</tr>'
  +gr.map(o=>{const c=o.x.filter(p=>(p.costo||0)>0&&(p.total||0)>0),tt=c.reduce((s,p)=>s+p.total,0),mg=c.reduce((s,p)=>s+p.total-p.costo,0),mp=tt>0?mg*100/tt:null,l=o.x.map(lt).filter(v=>v!==null);
   return '<tr>'+[esc(o.n),o.x.length,$$(o.x.reduce((s,p)=>s+(p.total||0),0)),mp===null?'—':(mp<mm?`<span class="mal">${f1(mp)}</span>`:f1(mp)),l.length?nf(avg(l)):'—'].map(v=>`<td>${v}</td>`).join('')+'</tr>'}).join('')
  :'<tr><td>No hay pedidos en este mes.</td></tr>';

 /* margen de cada pedido */
 $('pMar').innerHTML=fil.length?'<tr>'+['N°','CLIENTE','RUBRO / TIPO','TOTAL','COSTO','MARGEN $','MARGEN %','ESTADO'].map(h=>`<th>${h}</th>`).join('')+'</tr>'
  +[...fil].sort((a,b)=>(a.mp===null||a.sc?1e9:a.mp)-(b.mp===null||b.sc?1e9:b.mp)).map(r=>'<tr>'+[r.p.id,esc(r.p.cliente),esc((r.p.rubro||'').trim()||r.p.est||'—'),$$(r.t),$$(r.c),r.sc?'—':$$(r.mg),
   r.sc?'<span style="color:var(--mu)">sin costo</span>':(r.mp===null?'—':(r.mp<mm?`<span class="mal">${f1(r.mp)}</span>`:f1(r.mp))),esc(r.p.estado)].map(v=>`<td>${v}</td>`).join('')+'</tr>').join('')
  :'<tr><td>No hay pedidos en este mes.</td></tr>';

 /* atrasados */
 $('pAtr').innerHTML=atr.length?'<tr>'+['N°','CLIENTE','ENTREGA PREVISTA','DÍAS DE ATRASO','ESTADO','SALDO'].map(h=>`<th>${h}</th>`).join('')+'</tr>'
  +atr.map(r=>'<tr>'+[r.p.id,esc(r.p.cliente),fd(r.p.entrega),`<span class="mal">${r.d}</span>`,esc(r.p.estado),$$(saldo(r.p))].map(v=>`<td>${v}</td>`).join('')+'</tr>').join('')
  :'<tr><td>No hay pedidos atrasados ✓</td></tr>'}
$('py').onchange=$('pm').onchange=renderPanel;

/* ---------- Alertas al entrar y exportación de pedidos en curso ---------- */
let avisosOcultos=false;
function pedidoEnCurso(p){return !!(p&&p.estado!=='Entregado'&&p.estado!=='Cancelado')}
function renderAvisosEntrada(){
 const caja=$('avisosEntrada');if(!caja)return;
 if(avisosOcultos||!$('login').hidden||!document.body.dataset.rol){if(avisosOcultos)caja.hidden=true;return}
 const hoy=PHoy(),limite=sumaDias(hoy,2);
 const porFecha=(a,b)=>a.entrega<b.entrega?-1:a.entrega>b.entrega?1:(a.id||0)-(b.id||0);
 const proximos=pedidos.filter(p=>pedidoEnCurso(p)&&p.entrega&&p.entrega>=hoy&&p.entrega<=limite).sort(porFecha);
 const vencidos=pedidos.filter(p=>pedidoEnCurso(p)&&p.entrega&&p.entrega<hoy).sort(porFecha);
 const linea=(p,extra)=>`<li>Pedido N° ${esc(p.id)} de ${esc(p.cliente||'sin cliente')}: entrega ${esc(fd(p.entrega))}${extra} (${esc(p.estado||'sin estado')}).</li>`;
 const entHtml=proximos.length?'<ul>'+proximos.map(p=>linea(p,'')).join('')+'</ul>':'<p>No hay pedidos en curso con entrega hoy ni en los dos días que siguen.</p>';
 const venHtml=vencidos.length?'<ul>'+vencidos.map(p=>{const d=Pdias(hoy,p.entrega);return linea(p,`, vencida hace ${d} ${d===1?'día':'días'}`)}).join('')+'</ul>':'<p>No hay pedidos en curso con la fecha de entrega vencida.</p>';
 $('avisosEntradaLista').innerHTML=`<div class="aviso-bloque"><h3>Entregas próximas</h3><p class="w">Hoy y los dos días que siguen. Solo pedidos en curso: no incluye los entregados ni los cancelados.</p>${entHtml}</div><div class="aviso-bloque"><h3>Entregas vencidas</h3><p class="w">Pedidos en curso cuya fecha de entrega ya pasó. Tampoco incluye entregados ni cancelados.</p>${venHtml}</div>`;
 caja.hidden=false;
}
$('avisosOcultar').onclick=()=>{avisosOcultos=true;$('avisosEntrada').hidden=true};
function ordenEntrega(a,b){
 const fa=a.entrega||'',fb=b.entrega||'';
 if(fa&&fb&&fa!==fb)return fa<fb?-1:1;
 if(fa&&!fb)return -1;if(!fa&&fb)return 1;
 return (Number(a.id)||0)-(Number(b.id)||0);
}
function listaEnCurso(){return pedidos.filter(p=>p.estado!=='Entregado').sort(ordenEntrega)}
function colorTallesPrenda(it){
 if(it.colorModo==='Por grilla'){
  const g=(it.grilla||[]).filter(c=>c.color||+c.cant).map(c=>`${c.color||'-'} x ${c.cant||0}`).join(', ');
  return g||'por grilla';
 }
 return it.color||'—';
}
function detallePrendaExport(it){
 const partes=[`${+it.cant||0} ${nombrePrenda(it)||'Prenda'}`];
 if(it.marca)partes.push(it.marca);
 partes.push('color/talles: '+colorTallesPrenda(it));
 if(it.nota)partes.push(it.nota);
 return partes.join(' · ');
}
function detalleBordadoExport(b){
 const medidas=(b.ancho||b.alto)?`${b.ancho||'-'} x ${b.alto||'-'} cm`:'sin medidas';
 return `${nombreZona(b)||'Zona'} · ${medidas} · hilos: ${b.hilos||'—'}${b.nota?' · '+b.nota:''}`;
}
function lineasPedidoExport(p,dueno){
 const pago=(PAGOS.find(x=>x[0]===p.pago)||['',p.pago||'—'])[1];
 const lineas=[];
 lineas.push({t:`N° ${p.id}  ·  ${p.cliente||'Sin cliente'}${p.tel?'  ·  '+p.tel:''}`,px:28,w:900,c:CC.bl});
 lineas.push({t:`Entrega: ${p.entrega?fd(p.entrega):'Sin fecha'}`,px:34,w:900,c:CC.orx||'#b85700'});
 lineas.push({t:`Estado: ${p.estado||'—'}  ·  Pago: ${pago}`,px:22,w:700,c:CC.ink});
 (p.items||[]).forEach(it=>{
  lineas.push({t:'Prenda: '+detallePrendaExport(it),px:22,w:700,c:CC.ink});
  (it.bs||[]).forEach(b=>lineas.push({t:'Bordado: '+detalleBordadoExport(b),px:20,w:500,c:CC.ink}));
 });
 if(p.notas)lineas.push({t:'Notas: '+p.notas,px:20,w:500,c:CC.ink});
 const plata=[`Total ${$$(p.total)}`,`Seña ${$$(p.sena||0)}`,`Saldo ${$$(saldo(p))}`];
 if(dueno)plata.push(`Costo ${$$(p.costo||0)}`,`Margen ${$$((p.total||0)-(+p.costo||0))}`);
 lineas.push({t:plata.join('   ·   '),px:22,w:700,c:CC.ink});
 return lineas;
}
const LISTA_W=1500,LISTA_H=2000,LISTA_M=40,MINI_LADO=168;
function cupoTexto(ctx,texto,max){
 if(ctx.measureText(texto).width<=max)return texto;
 let corte=texto;while(corte.length>1&&ctx.measureText(corte+'…').width>max)corte=corte.slice(0,-1);
 return (corte||String(texto).slice(0,1))+'…';
}
function partirTexto(ctx,texto,max){
 const palabras=(String(texto??'').trim()||'—').split(/\s+/),lineas=[];let linea='';
 for(const palabra of palabras){
  const token=ctx.measureText(palabra).width>max?cupoTexto(ctx,palabra,max):palabra;
  const prueba=linea?linea+' '+token:token;
  if(linea&&ctx.measureText(prueba).width>max){lineas.push(linea);linea=token}else linea=prueba;
 }
 if(linea)lineas.push(linea);
 return lineas.length?lineas:['—'];
}
function medirTarjeta(ctx,p,dueno,anchoTexto){
 const bloques=lineasPedidoExport(p,dueno).map(bl=>{
  ctx.font=`${bl.w} ${bl.px}px ${CFONT}`;
  const partes=partirTexto(ctx,bl.t,anchoTexto);
  return {bl,partes,alto:partes.length*(bl.px+8)};
 });
 const textoAlto=bloques.reduce((s,b)=>s+b.alto,0);
 return {bloques,alto:Math.max(MINI_LADO+28,textoAlto+28)};
}
function dibujarTarjeta(ctx,p,y,W,M,med,img){
 ctx.fillStyle='#f4f7fc';ctx.fillRect(M,y,W-2*M,med.alto);
 ctx.fillStyle=CC.or;ctx.fillRect(M,y,8,med.alto);
 const xImg=M+20,yImg=y+14;
 ctx.fillStyle='#fff';ctx.fillRect(xImg,yImg,MINI_LADO,MINI_LADO);
 ctx.strokeStyle=CC.ln;ctx.lineWidth=2;ctx.strokeRect(xImg,yImg,MINI_LADO,MINI_LADO);
 if(img){
  const sc=Math.min(MINI_LADO/img.width,MINI_LADO/img.height),w=img.width*sc,h=img.height*sc;
  ctx.drawImage(img,xImg+(MINI_LADO-w)/2,yImg+(MINI_LADO-h)/2,w,h);
 }else{
  ctx.fillStyle=CC.gr;ctx.font=`500 18px ${CFONT}`;ctx.textAlign='center';
  ctx.fillText('Sin foto',xImg+MINI_LADO/2,yImg+MINI_LADO/2-8);ctx.textAlign='left';
 }
 let ty=y+16;const x=M+20+MINI_LADO+20;
 med.bloques.forEach(bloque=>{
  ctx.font=`${bloque.bl.w} ${bloque.bl.px}px ${CFONT}`;ctx.fillStyle=bloque.bl.c;
  bloque.partes.forEach(linea=>{ctx.fillText(linea,x,ty);ty+=bloque.bl.px+8});
 });
}
function dibujarPaginaLista({W,H,M,lista,medidas,imagenes,indices,n,total,dueno,logo,cantidad}){
 const cv=document.createElement('canvas');cv.width=W;cv.height=H;const ctx=cv.getContext('2d');
 ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);ctx.textBaseline='top';
 ctx.fillStyle=CC.bl;ctx.fillRect(0,0,W,168);ctx.fillStyle=CC.or;ctx.fillRect(0,168,W,8);
 if(logo){ctx.save();ctx.beginPath();ctx.arc(M+42,84,36,0,7);ctx.clip();ctx.drawImage(logo,M+6,48,72,72);ctx.restore()}
 const xTit=M+(logo?108:0);
 ctx.fillStyle='#fff';ctx.font=`900 40px ${CFONT}`;ctx.fillText('Pedidos en curso',xTit,48);
 ctx.font=`500 22px ${CFONT}`;ctx.fillStyle='#d6e6f8';
 ctx.fillText('Ordenados por fecha de entrega, la más cercana primero',xTit,98);
 ctx.fillText((dueno?'Incluye fotos, detalle, totales, costo y margen. ':'Sin costos ni márgenes. Incluye foto y detalle de cada pedido. ')+cantidad+(cantidad===1?' pedido':' pedidos')+' · página '+(n+1)+' de '+total,xTit,128);
 let y=196;
 if(!indices.length){ctx.fillStyle=CC.ink;ctx.font=`500 26px ${CFONT}`;ctx.fillText('No hay pedidos en curso.',M,y)}
 else indices.forEach(i=>{
  dibujarTarjeta(ctx,lista[i],y,W,M,medidas[i],imagenes[i]);
  y+=medidas[i].alto+12;
 });
 ctx.fillStyle=CC.gr;ctx.font=`400 18px ${CFONT}`;
 const pie=dueno?'Emitido el '+new Date().toLocaleString('es-AR'):'Emitido el '+new Date().toLocaleString('es-AR')+' · sin costos ni márgenes';
 ctx.fillText(pie,M,H-36);
 return cv;
}
async function mapaMiniaturasEnCurso(lista){
 if(!cacheMiniaturas){
  const datos=await cgc.miniaturasEnCurso();
  cacheMiniaturas=new Map((datos.miniaturas||[]).map(f=>[Number(f.id),f.miniatura]));
 }else if(lista.some(p=>!cacheMiniaturas.has(Number(p.id)))){
  const datos=await cgc.miniaturasEnCurso();
  for(const f of datos.miniaturas||[])cacheMiniaturas.set(Number(f.id),f.miniatura);
 }
 for(const p of lista){
  const id=Number(p.id);
  if(cacheMiniaturas.get(id)!=null)continue;
  try{
   const completo=await cgc.obtenerPedido(id);
   const mini=await generarMiniatura(completo);
   await cgc.guardarMiniatura(id,mini);
   cacheMiniaturas.set(id,mini);
  }catch(e){cacheMiniaturas.set(id,'')}
 }
 return cacheMiniaturas;
}
async function lienzosEnCurso(planilla){
 try{await Promise.all(['500','700','900'].map(w=>document.fonts.load(`${w} 22px "Zen Kaku Gothic New"`)))}catch(e){}
 const logo=await loadImg(LOGO),{lista,dueno,cantidad,miniaturas}=planilla,W=LISTA_W,H=LISTA_H,M=LISTA_M;
 const anchoTexto=W-2*M-MINI_LADO-56;
 const ctxM=document.createElement('canvas').getContext('2d');
 const medidas=lista.map(p=>medirTarjeta(ctxM,p,dueno,anchoTexto));
 const imagenes=await Promise.all(lista.map(p=>{const src=miniaturas.get(Number(p.id));return src?loadImg(src):Promise.resolve(null)}));
 const limite=H-196-48,paginas=[];let actual=[],usado=0;
 medidas.forEach((med,i)=>{
  const alto=med.alto+12;
  if(actual.length&&usado+alto>limite){paginas.push(actual);actual=[];usado=0}
  actual.push(i);usado+=alto;
 });
 if(actual.length||!paginas.length)paginas.push(actual);
 return paginas.map((indices,n)=>dibujarPaginaLista({W,H,M,lista,medidas,imagenes,indices,n,total:paginas.length,dueno,logo,cantidad}));
}
function pdfDeJpegs(jpegs,anchoPx,altoPx){
 const encoder=new TextEncoder(),anchoPt='595.28',altoPt=(595.28*altoPx/anchoPx).toFixed(2),chunks=[],offsets=[0];
 let pos=0;const push=parte=>{const bytes=typeof parte==='string'?encoder.encode(parte):parte;chunks.push(bytes);pos+=bytes.length};
 const marcar=()=>offsets.push(pos);
 push('%PDF-1.4\n');
 const ids=[],piezas=[];let siguiente=3;
 for(const jpeg of jpegs){
  const idImagen=siguiente++,idContenido=siguiente++,idPagina=siguiente++;ids.push(idPagina);
  const stream=`q\n${anchoPt} 0 0 ${altoPt} 0 0 cm\n/Im${idImagen} Do\nQ\n`;
  piezas.push({id:idImagen,dict:`<< /Type /XObject /Subtype /Image /Width ${anchoPx} /Height ${altoPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`,stream:jpeg});
  piezas.push({id:idContenido,dict:`<< /Length ${encoder.encode(stream).length} >>`,stream:encoder.encode(stream)});
  piezas.push({id:idPagina,texto:`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${anchoPt} ${altoPt}] /Contents ${idContenido} 0 R /Resources << /XObject << /Im${idImagen} ${idImagen} 0 R >> >> >>`});
 }
 const objetos=new Map([[1,'<< /Type /Catalog /Pages 2 0 R >>'],[2,`<< /Type /Pages /Kids [${ids.map(id=>id+' 0 R').join(' ')}] /Count ${ids.length} >>`]]);
 for(const pieza of piezas)objetos.set(pieza.id,pieza.texto?{texto:pieza.texto}:pieza);
 const total=siguiente-1;
 for(let id=1;id<=total;id++){
  marcar();push(id+' 0 obj\n');const obj=objetos.get(id);
  if(typeof obj==='string')push(obj+'\nendobj\n');
  else if(obj.texto)push(obj.texto+'\nendobj\n');
  else{push(obj.dict+'\nstream\n');push(obj.stream);push('\nendstream\nendobj\n')}
 }
 const inicio=pos;push(`xref\n0 ${total+1}\n0000000000 65535 f \n`);
 for(let i=1;i<=total;i++)push(String(offsets[i]).padStart(10,'0')+' 00000 n \n');
 push(`trailer\n<< /Size ${total+1} /Root 1 0 R >>\nstartxref\n${inicio}\n%%EOF`);
 const out=new Uint8Array(chunks.reduce((s,c)=>s+c.length,0));let o=0;for(const c of chunks){out.set(c,o);o+=c.length}return out;
}
function bajarBlob(blob,nombre){
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=nombre;document.body.appendChild(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
async function pngsDeLienzos(lienzos){
 const grupos=[];let lote=[],alto=0;
 for(const lienzo of lienzos){
  if(lote.length&&alto+lienzo.height>14000){grupos.push(lote);lote=[];alto=0}
  lote.push(lienzo);alto+=lienzo.height;
 }
 if(lote.length)grupos.push(lote);
 const blobs=[];
 for(const grupo of grupos){
  const cv=document.createElement('canvas');cv.width=grupo[0].width;cv.height=grupo.reduce((s,c)=>s+c.height,0);
  const ctx=cv.getContext('2d');let y=0;for(const l of grupo){ctx.drawImage(l,0,y);y+=l.height}
  blobs.push(await new Promise(r=>cv.toBlob(r,'image/png')));
 }
 return blobs;
}
async function exportarEnCurso(){
 const lista=listaEnCurso(),miniaturas=await mapaMiniaturasEnCurso(lista);
 const planilla={lista,dueno:esDueno(),cantidad:lista.length,miniaturas};
 const lienzos=await lienzosEnCurso(planilla),jpegs=[];
 for(const cv of lienzos)jpegs.push(new Uint8Array(await (await new Promise(r=>cv.toBlob(r,'image/jpeg',.92))).arrayBuffer()));
 const fecha=new Date().toLocaleDateString('en-CA');
 bajarBlob(new Blob([pdfDeJpegs(jpegs,lienzos[0].width,lienzos[0].height)],{type:'application/pdf'}),'pedidos_en_curso_'+fecha+'.pdf');
 await new Promise(r=>setTimeout(r,250));
 const pngs=await pngsDeLienzos(lienzos);
 for(let i=0;i<pngs.length;i++){
  bajarBlob(pngs[i],pngs.length===1?'pedidos_en_curso_'+fecha+'.png':'pedidos_en_curso_'+fecha+'_'+(i+1)+'.png');
  await new Promise(r=>setTimeout(r,250));
 }
}
$('expCurso').onclick=async()=>{
 const boton=$('expCurso');boton.disabled=true;const texto=boton.textContent;boton.textContent='Preparando miniaturas…';
 try{await exportarEnCurso()}catch(e){ask('No se pudo armar la lista: '+(e&&e.message||e),{info:1})}
 boton.disabled=false;boton.textContent=texto;
};

/* ---------- Navegación y copias ---------- */
async function show(t){
 if(document.body.dataset.rol==='empleado'&&!['nuevo','cotizaciones','lista','entregados'].includes(t))t='nuevo';
 ['panel','nuevo','cotizaciones','lista','entregados','fin','costos','zonas'].forEach(s=>$(s).style.display=s===t?'':'none');
 document.querySelectorAll('.tab').forEach(b=>b.classList.toggle('on',b.dataset.t===t));
 if(t==='lista')renderLista();if(t==='entregados')renderEntregados();if(t==='zonas')renderZonas();if(t==='panel')renderPanel();if(t==='fin')renderFin();if(t==='costos')renderCostos();if(t==='nuevo')renderItems();
 renderAvisosEntrada();
}
document.querySelectorAll('.tab').forEach(b=>b.onclick=()=>show(b.dataset.t));
$('exp').onclick=()=>{const a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob([JSON.stringify({pedidos,zonas:ZONAS,costos:COSTOS,cotizaciones:cotizacionesNube,gastos})],{type:'application/json'}));
 a.download='pedidos_bordados_'+new Date().toLocaleDateString('en-CA')+'.json';a.click()};
$('impB').onclick=()=>{asegurarPlanilla().catch(()=>{});$('imp').click()};
async function repintar(){
 const visible=['panel','lista','entregados','fin','costos','zonas'].find(id=>$(id).style.display!=='none');
 if(visible==='lista'||visible==='entregados'){renderLista();renderEntregados()}
 else if(visible==='panel')renderPanel();
 else if(visible==='fin')renderFin();
 else if(visible==='costos')renderCostos();
 else if(visible==='zonas')renderZonas();
 renderAvisosEntrada();
}
async function importarExcel(archivo){
 try{await asegurarPlanilla()}catch(e){ask('El lector de Excel todavía se está cargando. Esperá un segundo y volvé a intentar.',{info:1});return}
 if(!window.cgcPlanilla){ask('El lector de Excel todavía se está cargando. Esperá un segundo y volvé a intentar.',{info:1});return}
 avisar('Leyendo '+archivo.name+'…');
 const carga=window.cgcPlanilla.leer(await archivo.arrayBuffer(), archivo.name);
 const pedidosPlanilla=carga.pedidos||[];
 const gastosPlanilla=carga.gastos||[];
 if(!pedidosPlanilla.length&&!gastosPlanilla.length){
  avisar('');
  ask('No encontré pedidos ni gastos. La hoja tiene que tener columnas como Producto, Cliente y Ticket (encabezados en la fila 1 o 2), o Fecha, Concepto y Monto.',{info:1});
  return;
 }
 const repetidos=carga.informe&&carga.informe.omitidos?` En el archivo había ${carga.informe.omitidos} filas repetidas y no se cargan dos veces.`:'' ;
 const pregunta=`${archivo.name}: ${pedidosPlanilla.length} pedidos`+(gastosPlanilla.length?` y ${gastosPlanilla.length} gastos`:'')+'.'+repetidos+'\nNo se borra nada de lo que ya está. Si el pedido ya estaba, se saltea.';
 if(!await ask(pregunta,{ok:'Importar'})){avisar('');return}
 let subidos=0,omitidos=0,rechazados=0,gSub=0,gOmi=0,gRec=0;
 const paso=30;
 for(let i=0;i<pedidosPlanilla.length;i+=paso){
  avisar('Subiendo pedidos… '+Math.min(i+paso,pedidosPlanilla.length)+' de '+pedidosPlanilla.length);
  const res=await cgc.importar({pedidos:pedidosPlanilla.slice(i,i+paso),planilla:true});
  subidos+=res.subidos||0;omitidos+=res.omitidos||0;rechazados+=res.rechazados||0;
 }
 for(let i=0;i<gastosPlanilla.length;i+=paso){
  avisar('Subiendo gastos… '+Math.min(i+paso,gastosPlanilla.length)+' de '+gastosPlanilla.length);
  const res=await cgc.importar({pedidos:[],gastos:gastosPlanilla.slice(i,i+paso),planilla:true});
  gSub+=res.gastosSubidos||0;gOmi+=res.gastosOmitidos||0;gRec+=res.gastosRechazados||0;
 }
 try{aplicarDatos(await cgc.cargar());repintar()}catch(e){}
 const msg='Pedidos: '+subidos+' importados, '+omitidos+' omitidos'+(rechazados?', '+rechazados+' con error':'')+(gastosPlanilla.length?'.\nGastos: '+gSub+' importados, '+gOmi+' omitidos'+(gRec?', '+gRec+' con error':''):'');
 avisar(msg.replace(/\n/g,' '));
 ask(msg,{info:1,ok:'Listo'});
}
$('imp').onchange=e=>{const f=e.target.files&&e.target.files[0];e.target.value='';if(!f)return;
 const nombre=f.name.toLowerCase();
 if(nombre.endsWith('.xlsx')||nombre.endsWith('.xlsm')||nombre.endsWith('.xls')){importarExcel(f).catch(err=>ask(err.message||'No se pudo importar el Excel.',{info:1}));return}
 const r=new FileReader();
 r.onload=async()=>{try{const d=JSON.parse(r.result),a=Array.isArray(d)?d:d.pedidos;if(!Array.isArray(a))throw 0;
  if(await ask('Esto reemplaza los pedidos de la nube por los del archivo. ¿Continuar?',{ok:'Reemplazar'})){
   const anteriores=pedidos.map(p=>p.id);
   pedidos=a.map(p=>{normPedido(p);return p});
   if(d.zonas)ZONAS=d.zonas;if(d.costos)COSTOS=d.costos;
   pedidosSnapshot=JSON.stringify(anteriores.map(id=>({id})));
   await save('pedidos_bordados');if(d.zonas)await save('zonas_bordados');if(d.costos)await save('costos_bordados');renderLista()}}catch(x){ask('Archivo inválido. Para la planilla del taller elegí el Excel (.xlsx).',{info:1})}};
 r.readAsText(f)};
let firmaNube='';
function aplicarDatos(datos){
 firmaNube=JSON.stringify(datos);
 pedidos=(datos.pedidos||[]).map(normPedido);
 cotizacionesNube=datos.cotizaciones||[];
 if(datos.rol==='dueno'){gastos=datos.gastos||[];COSTOS=datos.costos||{};if(datos.config&&datos.config.mm!=null)PCFG.mm=+datos.config.mm||0}
 if(datos.zonas?.length)ZONAS=datos.zonas;
 pedidosSnapshot=JSON.stringify(pedidos);
 if($('pmm'))$('pmm').value=PCFG.mm;
 window.__cgcDatos=datos;
 document.dispatchEvent(new CustomEvent('cgc-datos',{detail:datos}));
}
function aplicarRol(rol){
 document.body.dataset.rol=rol;
 document.querySelectorAll('.tab').forEach(b=>{b.hidden=rol!=='dueno'&&!['nuevo','cotizaciones','lista','entregados'].includes(b.dataset.t)});
 $('exp').hidden=$('impB').hidden=rol!=='dueno';
 $('costoW').hidden=rol!=='dueno';
 const costoCot=$('cot-costo-wrap');if(costoCot)costoCot.hidden=rol!=='dueno';
 const nota=$('expCursoNota');
 if(nota)nota.textContent=rol==='dueno'
  ?'Arma un PDF y un PNG con los pedidos que todavía no se entregaron, del más próximo a entregar al más lejano. Incluye foto chica, detalle de prendas y bordados, totales, costo y margen.'
  :'Arma un PDF y un PNG con los pedidos que todavía no se entregaron, del más próximo a entregar al más lejano. Incluye foto chica y el detalle de prendas y bordados. No incluye costos, márgenes ni otros datos internos de finanzas.';
}
function avisar(texto){const el=$('avisoSync');el.hidden=!texto;el.textContent=texto||''}
function pedidosGuardadosEn(valor){
 if(Array.isArray(valor))return valor.filter(p=>p&&typeof p==='object'&&(p.cliente||p.items));
 if(valor&&Array.isArray(valor.pedidos))return valor.pedidos.filter(p=>p&&typeof p==='object'&&(p.cliente||p.items));
 return [];
}
async function leerIndexed(){
 if(!indexedDB?.databases)return [];
 const encontrados=[];
 let bases=[];
 try{bases=await indexedDB.databases()}catch(e){return []}
 for(const info of bases){
  if(!info?.name||!/cgc|pedido|bordado/i.test(info.name))continue;
  try{
   const db=await new Promise((res,rej)=>{const req=indexedDB.open(info.name);req.onsuccess=()=>res(req.result);req.onerror=()=>rej(req.error)});
   for(const nombre of db.objectStoreNames){
    const filas=await new Promise(res=>{const tx=db.transaction(nombre,'readonly');const q=tx.objectStore(nombre).getAll();q.onsuccess=()=>res(q.result||[]);q.onerror=()=>res([])});
    encontrados.push(...pedidosGuardadosEn(filas));
   }
   db.close();
  }catch(e){}
 }
 return encontrados;
}
async function subirLocales(){
 const claves=[];
 const pedidosLocal=[];
 for(let i=0;i<localStorage.length;i++)claves.push(localStorage.key(i));
 const usadas=[];
 for(const clave of claves){
  if(!clave||clave==='cgc_sesion')continue;
  const lista=pedidosGuardadosEn(load(clave,null));
  if(!lista.length)continue;
  pedidosLocal.push(...lista);
  usadas.push(clave);
 }
 try{pedidosLocal.push(...await leerIndexed())}catch(e){}
 const vistos=new Set();
 const unicos=pedidosLocal.filter(p=>{const id=p.id??p.numero??JSON.stringify([p.cliente,p.fecha,p.total]);if(vistos.has(id))return false;vistos.add(id);return true});
 const costosLocal=esDueno()?load('costos_bordados',null):null;
 if(!unicos.length&&!(costosLocal&&typeof costosLocal==='object'&&Object.keys(costosLocal).length)){
  usadas.forEach(clave=>localStorage.removeItem(clave));
  localStorage.removeItem('cgc_nube_importado');
  return false;
 }
 let subidos=0,omitidos=0,costosGuardados=false;
 const fallidos=[];
 for(const pedido of unicos){
  try{
   const res=await cgc.importar({pedidos:[pedido]});
   subidos+=res.subidos||0;omitidos+=res.omitidos||0;
   if(res.rechazados)fallidos.push(pedido);
  }catch(e){fallidos.push(pedido)}
 }
 if(esDueno()&&costosLocal&&typeof costosLocal==='object'&&Object.keys(costosLocal).length){
  try{const res=await cgc.importar({pedidos:[],costos:costosLocal});if(res.costosGuardados){costosGuardados=true;localStorage.removeItem('costos_bordados')}}catch(e){}
 }
 if(fallidos.length){usadas.filter(clave=>clave!=='pedidos_bordados').forEach(clave=>localStorage.removeItem(clave));localStorage.setItem('pedidos_bordados',JSON.stringify(fallidos))}
 else{usadas.forEach(clave=>localStorage.removeItem(clave));if(indexedDB?.databases)indexedDB.databases().then(bases=>bases.forEach(info=>{if(info?.name&&/cgc|pedido|bordado/i.test(info.name))indexedDB.deleteDatabase(info.name)})).catch(()=>{})}
 localStorage.removeItem('cgc_nube_importado');
 if(subidos>0)avisar(subidos===1?'Se subió 1 pedido local.':'Se subieron '+subidos+' pedidos locales.');
 else if(fallidos.length)avisar('Hay pedidos de este navegador que no se pudieron subir. Quedan guardados en este equipo.');
 return subidos>0||costosGuardados;
}
async function refrescarNube(){
 if(!cgc.sesion()||!$('login').hidden||editId!=null)return;
 const marca=++relojNube;
 await colaNube.catch(()=>{});
 if(marca!==relojNube||editId!=null)return;
 try{
  const datos=await cgc.cargar();
  if(marca!==relojNube||editId!=null)return;
  if(JSON.stringify(datos)===firmaNube)return;
  aplicarDatos(datos);
  const visible=['panel','lista','entregados','fin','costos','zonas'].find(id=>$(id).style.display!=='none');
  if(visible==='lista')renderLista();
  else if(visible==='entregados')renderEntregados();
  else if(visible==='panel')renderPanel();
  else if(visible==='fin')renderFin();
  else if(visible==='costos')renderCostos();
  else if(visible==='zonas')renderZonas();
  renderAvisosEntrada();
 }catch(e){}
}
async function boot(){
 const s=cgc.sesion();
 if(!s){$('login').hidden=false;return}
 $('login').hidden=true;aplicarRol(s.rol);
 datosListos=false;avisar('Cargando datos…');renderLista();
 if(navigator.serviceWorker)navigator.serviceWorker.getRegistrations().then(lista=>lista.forEach(reg=>reg.unregister())).catch(()=>{});
 if(window.caches)caches.keys().then(claves=>claves.forEach(clave=>caches.delete(clave))).catch(()=>{});
 try{
  aplicarDatos(await cgc.cargar());
  const subio=await subirLocales();
  if(subio)aplicarDatos(await cgc.cargar());
  datosListos=true;
  if($('avisoSync').textContent==='Cargando datos…')avisar('');
 }catch(e){datosListos=true;ask('No se pudo leer la nube ('+e.message+').',{info:1})}
 limpiar();
 show(location.pathname.replace(/\/$/,'')==='/cotizaciones'?'cotizaciones':(s.rol==='dueno'?'panel':'nuevo'));
}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refrescarNube()});
$('loginForm').onsubmit=async e=>{e.preventDefault();$('loginErr').textContent='Ingresando…';
 try{await cgc.entrar($('clave').value);$('clave').value='';$('loginErr').textContent='';await boot()}
 catch(err){$('loginErr').textContent=err.message||'No se pudo ingresar.'}};
$('salir').onclick=()=>cgc.salir();
boot();
