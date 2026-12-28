# Mapa rápido de CGC Bordados

Sitio estático + Pages Function `/api`. El navegador no habla con D1: `cgc-api.js` llama a `/api`, `functions/api/[[path]].js` elige store D1 (o memoria si `CGC_ALMACEN=memoria`) y `functions/lib/handler.mjs` atiende las rutas.

## Archivos

| Archivo | Rol |
| --- | --- |
| `index.html` | UI de pedidos, lista, entregados, finanzas, importación |
| `cgc-api.js` | Cliente `/api` y sesión en memoria |
| `cotizaciones.js` | Alta/edición de cotizaciones |
| `functions/lib/handler.mjs` | Auth, validación, roles, rutas |
| `functions/lib/pedido-items.mjs` | Repara prendas/bordados faltantes y alias `prendas`/`lineas` |
| `functions/lib/store-d1.mjs` | Persistencia D1 (`pedido_prendas`, `pedido_bordados`) |
| `functions/lib/store-memory.mjs` | Store de `npm test` |
| `migrations/0001_schema_d1.sql` | Esquema D1 |
| `scripts/test-api.mjs` | Pruebas de API |

## `index.html`

- Login y `boot()`: muestra `Cargando datos…`, carga `/api/datos` una vez y solo vuelve a pedirla si `subirLocales()` subió pedidos o costos.
- Formulario `#items` / `$('save')`: crea o edita un pedido (`imagenesCargadas: true`). Antes de guardar recomprime fotos (JPEG, lado máx. 1100 px, calidad 0.72) y avisa si el JSON sigue pesado.
- `#cotFill`: autocompleta el formulario desde una cotización (`lineas` → `bs`).
- `persistirPedidos()`: PUT de cada pedido sucio. Lo usan cambio de estado/pago, cancelar, reactivar, puntadas e import JSON.
- `cambioPedido()`: estado, Entregado (pide cobro) y pago.
- `pedidoConImagenes()`: GET `/api/pedidos/:id` antes de editar o bajar fichas. El botón Editar muestra `Cargando…`.
- Finanzas / panel: dueño; el vendedor no recibe costos.

## Guardar un pedido

1. UI arma el pedido (`items[].bs[]`) y `PUT /api/pedidos`.
2. `completarCuerpoPedido`: si el pedido ya existe y llegan `items` vacíos o sin bordados, reusa lo guardado, la cotización vinculada o un bordado mínimo. Un pedido **nuevo** sin prendas sigue siendo 400 `El pedido necesita al menos una prenda.` Lee el pedido previo **sin fotos**, salvo que haya que reconstruir ítems y el PUT traiga `imagenesCargadas: true`.
3. `validarPedido`: cliente, 1–30 prendas, cada una con al menos un bordado, Marketplace, totales, Entregado ⇒ pagado.
4. `store.guardarPedido`: actualiza cabecera. Si `imagenesCargadas === false`, no pisa fotos; si faltaban prendas/bordados, los completa.
5. Listado `GET /api/datos`: sin imágenes, **con** `items`. El detalle sí trae fotos.

## D1

- `pedidos.numero` es el N° visible; `pedido_prendas.pedido_id` apunta a `pedidos.id`.
- Al leer un pedido o una cotización, `armarPedidos` / `armarCotizaciones` filtran `WHERE pedido_id IN (...)` y `WHERE prenda_id IN (...)` (tandas de 80). No recorren las fotos de todos los pedidos.
- Reemplazo de prendas/bordados en `db.batch()` (transacción). Si D1 corta con `Network connection lost`, hay 1–2 reintentos. El JSON de fotos de un bordado o de los mockups no puede pasar ~900 KB.
- Cotización: `cotizacion_prendas` + `cotizacion_lineas`. Al guardar un pedido con `cotizacion`, pasa a `convertida`.
- Totales en centavos. UI en pesos.

## Rutas

- `POST /api/sesion` · `GET /api/datos`
- `PUT /api/pedidos` · `GET/DELETE /api/pedidos/:n` · `POST /api/importar`
- `POST/PATCH /api/cotizaciones` · `PUT /api/zonas|costos|config` · `POST/DELETE /api/gastos`

## Roles

Dueño: todo. Vendedor: pedidos y cotizaciones; sin costos, gastos ni margen. Entregado solo lo borra el dueño.
