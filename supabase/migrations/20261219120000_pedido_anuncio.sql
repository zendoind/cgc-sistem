-- Anuncio de origen del pedido (Facebook / Fan page, Instagram o WhatsApp).
-- Solo agrega una columna nullable. No borra tablas, columnas ni filas.

alter table public.pedidos add column if not exists anuncio text;

comment on column public.pedidos.anuncio is 'Anuncio de origen cuando el canal es Facebook (Fan page), Instagram o WhatsApp. Opcional.';
