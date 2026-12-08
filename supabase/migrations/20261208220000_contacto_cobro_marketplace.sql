-- Contacto de cotizaciones, cobro del pedido y canal Marketplace.
-- Solo agrega columnas, índices y checks. No borra tablas, columnas ni filas.
-- Los ítems ya quedan atados por clave foránea (cotizacion_prendas, cotizacion_lineas,
-- pedido_prendas, pedido_bordados) y el número de cotización ya es único.

alter table public.clientes add column if not exists whatsapp text not null default '';
alter table public.clientes add column if not exists mail text not null default '';

alter table public.cotizaciones add column if not exists whatsapp text not null default '';
alter table public.cotizaciones add column if not exists mail text not null default '';

alter table public.pedidos add column if not exists medio_pago text not null default '';
alter table public.pedidos add column if not exists medio_pago_final text not null default '';
alter table public.pedidos add column if not exists publicacion_marketplace text not null default '';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'pedidos_medio_pago_valido'
      and conrelid = 'public.pedidos'::regclass
  ) then
    alter table public.pedidos
      add constraint pedidos_medio_pago_valido
      check (medio_pago in ('', 'efectivo', 'transferencia', 'tarjeta'));
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'pedidos_medio_pago_final_valido'
      and conrelid = 'public.pedidos'::regclass
  ) then
    alter table public.pedidos
      add constraint pedidos_medio_pago_final_valido
      check (medio_pago_final in ('', 'efectivo', 'transferencia', 'tarjeta'));
  end if;
end $$;

create index if not exists pedidos_canal_idx on public.pedidos (canal);
create index if not exists cotizaciones_mail_idx on public.cotizaciones (mail) where mail <> '';

comment on column public.cotizaciones.whatsapp is 'WhatsApp del destinatario. El mail puede quedar vacío.';
comment on column public.cotizaciones.mail is 'Mail del destinatario. Opcional.';
comment on column public.pedidos.medio_pago is 'Medio de la seña: efectivo, transferencia o tarjeta.';
comment on column public.pedidos.medio_pago_final is 'Medio del cobro al entregar.';
comment on column public.pedidos.publicacion_marketplace is 'Publicación elegida cuando el canal es Marketplace.';
