import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const salida = join(raiz, 'public');

function hashDe(contenido) {
  return createHash('sha256').update(contenido).digest('hex').slice(0, 10);
}

async function minificarJs(contenido, opciones = {}) {
  const resultado = await build({
    stdin: { contents: contenido, loader: opciones.loader || 'js', sourcefile: opciones.sourcefile || 'archivo.js' },
    minify: true,
    write: false,
    target: 'es2018',
    format: opciones.format,
    legalComments: 'none',
  });
  return resultado.outputFiles[0].text;
}

async function minificarCss(contenido) {
  const resultado = await build({
    stdin: { contents: contenido, loader: 'css', sourcefile: 'estilos.css' },
    minify: true,
    write: false,
    legalComments: 'none',
  });
  return resultado.outputFiles[0].text;
}

async function emitir(nombre, contenido) {
  const hash = hashDe(contenido);
  const punto = nombre.lastIndexOf('.');
  const base = punto >= 0 ? nombre.slice(0, punto) : nombre;
  const ext = punto >= 0 ? nombre.slice(punto) : '';
  const finalNombre = `${base}.${hash}${ext}`;
  await writeFile(join(salida, 'assets', finalNombre), contenido);
  return `/assets/${finalNombre}`;
}

await rm(salida, { recursive: true, force: true });
await mkdir(join(salida, 'assets'), { recursive: true });

const [
  html,
  app,
  api,
  cotJs,
  cotCss,
  estilos,
  planillaBrowser,
  planilla,
  xlsx,
  logo,
] = await Promise.all([
  readFile(join(raiz, 'index.html'), 'utf8'),
  readFile(join(raiz, 'app.js'), 'utf8'),
  readFile(join(raiz, 'cgc-api.js'), 'utf8'),
  readFile(join(raiz, 'cotizaciones.js'), 'utf8'),
  readFile(join(raiz, 'cotizaciones.css'), 'utf8'),
  readFile(join(raiz, 'estilos.css'), 'utf8'),
  readFile(join(raiz, 'planilla-browser.js'), 'utf8'),
  readFile(join(raiz, 'functions/lib/planilla.js'), 'utf8'),
  readFile(join(raiz, 'node_modules/xlsx/dist/xlsx.full.min.js')),
  readFile(join(raiz, 'logo.webp')),
]);

const rutaLogo = await emitir('logo.webp', logo);
const rutaEstilos = await emitir('estilos.css', await minificarCss(estilos));
const rutaCotCss = await emitir('cotizaciones.css', await minificarCss(cotCss));
const rutaApi = await emitir('cgc-api.js', await minificarJs(api, { sourcefile: 'cgc-api.js' }));
const rutaCotJs = await emitir('cotizaciones.js', await minificarJs(cotJs, { sourcefile: 'cotizaciones.js', format: 'esm' }));
const rutaXlsx = await emitir('xlsx.full.min.js', xlsx);
const rutaPlanilla = await emitir('planilla.js', await minificarJs(planilla, { sourcefile: 'planilla.js', format: 'esm' }));
const planillaBrowserListo = planillaBrowser.replace("from '/planilla.js'", `from '${rutaPlanilla}'`);
const rutaPlanillaBrowser = await emitir(
  'planilla-browser.js',
  await minificarJs(planillaBrowserListo, { sourcefile: 'planilla-browser.js', format: 'esm' }),
);
const appListo = `window.CGC_XLSX=${JSON.stringify(rutaXlsx)};window.CGC_PLANILLA=${JSON.stringify(rutaPlanillaBrowser)};\n${app.replaceAll('/logo.webp', rutaLogo)}`;
const rutaApp = await emitir('app.js', await minificarJs(appListo, { sourcefile: 'app.js' }));

let pagina = html
  .replaceAll('/logo.webp', rutaLogo)
  .replace('/estilos.css', rutaEstilos)
  .replace('/cotizaciones.css', rutaCotCss)
  .replace('/cgc-api.js', rutaApi)
  .replace('/app.js', rutaApp)
  .replace('/cotizaciones.js', rutaCotJs);

await writeFile(join(salida, 'index.html'), pagina);
await writeFile(join(salida, '_headers'), await readFile(join(raiz, '_headers')));
console.log('Build listo en public/');
