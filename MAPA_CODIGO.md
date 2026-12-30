# Mapa rápido de CGC Bordados

Sitio estático + Pages Function `/api`. El navegador no habla con D1: `cgc-api.js` llama a `/api`, `functions/api/[[path]].js` elige store D1 (o memoria si `CGC_ALMACEN=memoria`) y `functions/lib/handler.mjs` atiende las rutas.

## Archivos

| Archivo | Rol |
| --- | --- |
| `index.html` | Cáscara HTML. El CSS y el JS de la UI van en archivos aparte |
| `estilos.css` | Estilos de pedidos, lista, finanzas y panel |
| `app.js` | UI de pedidos, lista, entregados, finanzas, importación, exportación |
| `cgc-api.js` | Cliente `/api` y sesión en memoria |
| `cotizaciones.js` | Alta/edición de cotizaciones (`defer`) |
| `logo.webp` | Logo 192×192 para encabezado, login, favicon y comprobantes |
| `planilla-browser.js` | Lector de Excel en el navegador; se carga solo al importar |
| `scripts/build.mjs` | `npm run build`: minifica, versiona con hash y escribe `public/` |
| `functions/lib/handler.mjs` | Auth, validación, roles, rutas |
| `functions/lib/pedido-items.mjs` | Repara prendas/bordados faltantes y alias `prendas`/`lineas` |
| `functions/lib/store-d1.mjs` | Persistencia D1 (`pedido_prendas`, `pedido_bordados`) |
| `functions/lib/store-memory.mjs` | Store de `npm test` |
| `migrations/0001_schema_d1.sql` | Esquema D1 |
| `migrations/0002_miniatura_pedidos.sql` | Columna aditiva `pedidos.miniatura` |
| `scripts/test-api.mjs` | Pruebas de API |

## Carga y caché

- `npm run build` minifica JS/CSS, pone hash en el nombre (`/assets/app.<hash>.js`, etc.) y reescribe `index.html`.
- `_headers`: `/assets/*` con `Cache-Control: public, max-age=31536000, immutable`. `index.html`, `/` y `/cotizaciones` van con `no-cache`. `/api/*` sigue en `no-store`.
- Cloudflare Pages ya sirve Brotli/gzip. El ahorro de egreso en visitas repetidas viene de no volver a bajar los assets versionados.
- `xlsx.full.min.js`, `planilla.js` y `planilla-browser.js` no entran en la carga inicial: se piden al pulsar **Importar Excel** o al elegir un `.xlsx`.
- Las listas de pedidos en curso y entregados no se vuelven a pintar si el HTML no cambió. `refrescarNube()` no repinta si `/api/datos` devolvió lo mismo.

## `index.html` / `app.js`

- Login y `boot()`: muestra `Cargando datos…`, carga `/api/datos` una vez y solo vuelve a pedirla si `subirLocales()` subió pedidos o costos.
- Formulario `#items` / `$('save')`: crea o edita un pedido (`imagenesCargadas: true`). Antes de guardar recomprime fotos (JPEG, lado máx. 1100 px, calidad 0.72) y avisa si el JSON sigue pesado. También arma `miniatura` (JPEG, lado máx. 180 px, calidad 0.6) con el primer mockup o, si no hay, la primera foto de bordado.
- `#cotFill`: autocompleta el formulario desde una cotización (`lineas` → `bs`).
- `persistirPedidos()`: PUT de cada pedido sucio. Lo usan cambio de estado/pago, cancelar, reactivar, puntadas e import JSON. Un PUT liviano (`imagenesCargadas: false`) no pisa fotos ni miniatura.
- `cambioPedido()`: estado, Entregado (pide cobro) y pago.
- `pedidoConImagenes()`: GET `/api/pedidos/:id` antes de editar o bajar fichas. El botón Editar muestra `Cargando…`.
- Fichas: **Ficha del cliente** y, solo dueño, **Recibo del negocio** (incluye costos, matriz, seña, saldo y medios de pago).
- Exportar PDF y PNG (`#expCurso`): pide `GET /api/pedidos/miniaturas?en_curso=1` solo al exportar, cachea en memoria de la sesión y, si un pedido viejo todavía no tiene miniatura, baja ese detalle una vez, achica la foto en el navegador y la guarda con `PUT /api/pedidos/:id/miniatura`. Orden: fecha de entrega más cercana arriba; sin fecha, al final. El vendedor no ve costo ni margen.
- Finanzas / panel: dueño; el vendedor no recibe costos.

## Guardar un pedido

1. UI arma el pedido (`items[].bs[]`) y `PUT /api/pedidos`.
2. `completarCuerpoPedido`: si el pedido ya existe y llegan `items` vacíos o sin bordados, reusa lo guardado, la cotización vinculada o un bordado mínimo. Un pedido **nuevo** sin prendas sigue siendo 400 `El pedido necesita al menos una prenda.` Lee el pedido previo **sin fotos**, salvo que haya que reconstruir ítems y el PUT traiga `imagenesCargadas: true`.
3. `validarPedido`: cliente, 1–30 prendas, cada una con al menos un bordado, Marketplace, totales, Entregado ⇒ pagado.
4. `store.guardarPedido`: actualiza cabecera. Si `imagenesCargadas === false`, no pisa fotos ni miniatura; si faltaban prendas/bordados, los completa.
5. Listado `GET /api/datos`: sin imágenes, **sin** miniaturas, **sin** `imagenesArchivadas`, **con** `items`. El detalle sí trae fotos. Finanzas, el panel, el buscador de entregados y **Exportar copia** siguen necesitando todos los pedidos, así que el listado no pagina entregados.

## Miniaturas y egreso

- Las fotos grandes siguen en `pedidos.mockups` y `pedido_bordados.imagenes`. La exportación no las baja todas: usa la miniatura de unos pocos KB.
- `GET /api/datos` no incluye `miniatura`.
- `GET /api/pedidos/miniaturas?en_curso=1` devuelve solo `{id, miniatura}` de pedidos no entregados (`null` = todavía no generada, `''` = sin foto).
- `PUT /api/pedidos/:id/miniatura` guarda solo esa columna.

## D1

- `pedidos.numero` es el N° visible; `pedido_prendas.pedido_id` apunta a `pedidos.id`.
- Al leer un pedido o una cotización, `armarPedidos` / `armarCotizaciones` filtran `WHERE pedido_id IN (...)` y `WHERE prenda_id IN (...)` (tandas de 80). No recorren las fotos de todos los pedidos.
- Reemplazo de prendas/bordados en `db.batch()` (transacción). Si D1 corta con `Network connection lost`, hay 1–2 reintentos. El JSON de fotos de un bordado o de los mockups no puede pasar ~900 KB.
- Cotización: `cotizacion_prendas` + `cotizacion_lineas`. Al guardar un pedido con `cotizacion`, pasa a `convertida`.
- Totales en centavos. UI en pesos.
- El deploy de Pages **no** aplica migraciones D1. En la base remota (binding `DB`, nombre `cgc-bordados`) hay que correr una vez:

```
npx wrangler d1 execute cgc-bordados --remote --file=migrations/0002_miniatura_pedidos.sql
```

No uses `wrangler d1 migrations apply` sobre esta base: `0001_schema_d1.sql` ya está aplicada a mano y no figura en `d1_migrations`.

## Rutas

- `POST /api/sesion` · `GET /api/datos`
- `PUT /api/pedidos` · `GET/DELETE /api/pedidos/:n` · `POST /api/importar`
- `GET /api/pedidos/miniaturas?en_curso=1` · `PUT /api/pedidos/:id/miniatura`
- `POST/PATCH /api/cotizaciones` · `PUT /api/zonas|costos|config` · `POST/DELETE /api/gastos`

## Roles

Dueño: todo. Vendedor: pedidos y cotizaciones; sin costos, gastos ni margen. Entregado solo lo borra el dueño. Ambos pueden exportar y leer miniaturas; el vendedor sigue sin costos.
