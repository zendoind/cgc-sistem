-- CGC Bordados: cotizaciones, pedidos, clientes, gastos y costos.
-- El sitio habla con esta base solo desde las funciones de Netlify, con la
-- clave service_role. El navegador no se conecta a Supabase.
-- anon y authenticated quedan sin permisos (REVOKE) y, además, cada tabla
-- tiene RLS forzado sin políticas: aunque alguien reabra un GRANT, no ve filas.

create table public.secuencias (
  nombre text primary key,
  valor integer not null
);

insert into public.secuencias (nombre, valor) values
  ('cotizacion', 4643),
  ('pedido', 1329);

create table public.clientes (
  id bigint generated always as identity primary key,
  nombre text not null,
  nombre_clave text generated always as (lower(btrim(nombre))) stored,
  telefono text not null default '',
  datos text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint clientes_nombre_no_vacio check (char_length(btrim(nombre)) > 0),
  constraint clientes_nombre_telefono_unicos unique (nombre_clave, telefono)
);

create table public.cotizaciones (
  id bigint generated always as identity primary key,
  numero integer not null,
  solicitud uuid not null,
  cliente_id bigint references public.clientes (id) on delete set null,
  fecha date not null,
  validez_dias integer not null default 5,
  datos_cliente text not null default '',
  costo_estimado_centavos bigint,
  matriz_centavos bigint not null default 0,
  total_centavos bigint not null default 0,
  estado text not null default 'emitida',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cotizaciones_numero_unico unique (numero),
  constraint cotizaciones_solicitud_unica unique (solicitud),
  constraint cotizaciones_numero_positivo check (numero > 0),
  constraint cotizaciones_validez_positiva check (validez_dias > 0),
  constraint cotizaciones_matriz_no_negativa check (matriz_centavos >= 0),
  constraint cotizaciones_total_no_negativo check (total_centavos >= 0),
  constraint cotizaciones_costo_no_negativo check (costo_estimado_centavos is null or costo_estimado_centavos >= 0),
  constraint cotizaciones_estado_valido check (estado in ('emitida', 'convertida'))
);

create index cotizaciones_cliente_id_idx on public.cotizaciones (cliente_id);
create index cotizaciones_fecha_idx on public.cotizaciones (fecha);
create index cotizaciones_estado_idx on public.cotizaciones (estado);

create table public.cotizacion_prendas (
  id bigint generated always as identity primary key,
  cotizacion_id bigint not null references public.cotizaciones (id) on delete cascade,
  orden integer not null,
  tipo_servicio text not null,
  prenda text not null,
  cantidad integer not null,
  color text not null default '',
  talle text not null default '',
  observaciones text not null default '',
  seguro_centavos bigint not null default 0,
  constraint cotizacion_prendas_orden_unico unique (cotizacion_id, orden),
  constraint cotizacion_prendas_tipo_valido check (tipo_servicio in ('propia', 'tercero')),
  constraint cotizacion_prendas_prenda_no_vacia check (char_length(btrim(prenda)) > 0),
  constraint cotizacion_prendas_cantidad_positiva check (cantidad > 0),
  constraint cotizacion_prendas_seguro_no_negativo check (seguro_centavos >= 0)
);

create index cotizacion_prendas_cotizacion_id_idx on public.cotizacion_prendas (cotizacion_id);

create table public.cotizacion_lineas (
  id bigint generated always as identity primary key,
  prenda_id bigint not null references public.cotizacion_prendas (id) on delete cascade,
  orden integer not null,
  ubicacion text not null default '',
  tamano_cm numeric(6, 1),
  cantidad integer not null,
  precio_centavos bigint not null default 0,
  incluye_prenda boolean not null default false,
  descripcion text not null default '',
  constraint cotizacion_lineas_orden_unico unique (prenda_id, orden),
  constraint cotizacion_lineas_cantidad_no_negativa check (cantidad >= 0),
  constraint cotizacion_lineas_precio_no_negativo check (precio_centavos >= 0),
  constraint cotizacion_lineas_tamano_positivo check (tamano_cm is null or tamano_cm > 0)
);

create index cotizacion_lineas_prenda_id_idx on public.cotizacion_lineas (prenda_id);

create table public.pedidos (
  id bigint generated always as identity primary key,
  numero integer not null,
  cliente_id bigint not null references public.clientes (id),
  cotizacion_id bigint references public.cotizaciones (id) on delete set null,
  fecha date not null,
  canal text not null default 'Presencial',
  estacionalidad text not null default '',
  rubro text not null default '',
  contacto date,
  entrega date,
  fecha_sena date,
  fecha_entregado date,
  fecha_cancelado date,
  estado text not null default 'Pendiente',
  estado_previo text,
  motivo_cancelacion text not null default '',
  matriz_centavos bigint not null default 0,
  sena_centavos bigint not null default 0,
  costo_centavos bigint not null default 0,
  abonado_centavos bigint not null default 0,
  total_centavos bigint not null default 0,
  pago text not null default 'pendiente',
  notas text not null default '',
  puntadas integer not null default 0,
  mockups jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pedidos_numero_unico unique (numero),
  constraint pedidos_cotizacion_unica unique (cotizacion_id),
  constraint pedidos_numero_positivo check (numero > 0),
  constraint pedidos_estado_valido check (estado in ('Pendiente', 'En taller', 'Listo', 'Entregado', 'Cancelado')),
  constraint pedidos_pago_valido check (pago in ('pagado', 'parcial', 'pendiente', 'sena')),
  constraint pedidos_montos_no_negativos check (
    matriz_centavos >= 0 and sena_centavos >= 0 and costo_centavos >= 0
    and abonado_centavos >= 0 and total_centavos >= 0 and puntadas >= 0
  )
);

create index pedidos_cliente_id_idx on public.pedidos (cliente_id);
create index pedidos_estado_idx on public.pedidos (estado);
create index pedidos_fecha_idx on public.pedidos (fecha);
create index pedidos_pago_idx on public.pedidos (pago);
create index pedidos_entregados_impagos_idx
  on public.pedidos (fecha_entregado)
  where estado = 'Entregado' and pago <> 'pagado';

create table public.pedido_prendas (
  id bigint generated always as identity primary key,
  pedido_id bigint not null references public.pedidos (id) on delete cascade,
  orden integer not null,
  prenda text not null,
  prenda_otra text not null default '',
  marca text not null default '',
  color text not null default '',
  color_modo text not null default 'A elección',
  tipo_servicio text not null default 'tercero',
  cantidad integer not null default 1,
  nota text not null default '',
  grilla jsonb not null default '[]'::jsonb,
  constraint pedido_prendas_orden_unico unique (pedido_id, orden),
  constraint pedido_prendas_tipo_valido check (tipo_servicio in ('propia', 'tercero')),
  constraint pedido_prendas_cantidad_positiva check (cantidad > 0)
);

create index pedido_prendas_pedido_id_idx on public.pedido_prendas (pedido_id);

create table public.pedido_bordados (
  id bigint generated always as identity primary key,
  prenda_id bigint not null references public.pedido_prendas (id) on delete cascade,
  orden integer not null,
  zona text not null,
  zona_otra text not null default '',
  categoria text not null default 'Catálogo',
  ancho_cm numeric(8, 2),
  alto_cm numeric(8, 2),
  hilos text not null default '',
  precio_centavos bigint not null default 0,
  nota text not null default '',
  imagenes jsonb not null default '[]'::jsonb,
  constraint pedido_bordados_orden_unico unique (prenda_id, orden),
  constraint pedido_bordados_precio_no_negativo check (precio_centavos >= 0)
);

create index pedido_bordados_prenda_id_idx on public.pedido_bordados (prenda_id);

create table public.gastos (
  id bigint generated always as identity primary key,
  fecha date not null,
  tipo text not null,
  concepto text not null,
  monto_centavos bigint not null,
  pedido_id bigint references public.pedidos (id) on delete set null,
  notas text not null default '',
  created_at timestamptz not null default now(),
  constraint gastos_tipo_valido check (tipo in ('materiales', 'mano_de_obra', 'envio', 'otro')),
  constraint gastos_concepto_no_vacio check (char_length(btrim(concepto)) > 0),
  constraint gastos_monto_no_negativo check (monto_centavos >= 0)
);

create index gastos_fecha_idx on public.gastos (fecha);
create index gastos_pedido_id_idx on public.gastos (pedido_id);
create index gastos_tipo_idx on public.gastos (tipo);

create table public.costos_fijos (
  id bigint generated always as identity primary key,
  anio integer not null,
  mes integer not null,
  orden integer not null,
  concepto text not null default '',
  monto_centavos bigint not null default 0,
  es_depreciacion boolean not null default false,
  ipc_trimestral boolean not null default false,
  constraint costos_fijos_periodo_orden_unico unique (anio, mes, orden),
  constraint costos_fijos_mes_valido check (mes between 1 and 12),
  constraint costos_fijos_monto_no_negativo check (monto_centavos >= 0)
);

create index costos_fijos_periodo_idx on public.costos_fijos (anio, mes);

create table public.zonas (
  id bigint generated always as identity primary key,
  orden integer not null unique,
  nombre text not null,
  ancho_max_cm numeric(8, 2),
  alto_max_cm numeric(8, 2),
  constraint zonas_nombre_no_vacio check (char_length(btrim(nombre)) > 0),
  constraint zonas_medidas_no_negativas check (
    (ancho_max_cm is null or ancho_max_cm >= 0)
    and (alto_max_cm is null or alto_max_cm >= 0)
  )
);

insert into public.zonas (orden, nombre, ancho_max_cm, alto_max_cm) values
  (0, 'Pecho izquierdo', null, null),
  (1, 'Pecho centro', null, null),
  (2, 'Espalda', 24, 36),
  (3, 'Manga izquierda', null, null),
  (4, 'Manga derecha', null, null),
  (5, 'Frente gorra', null, null),
  (6, 'Lateral gorra', null, null),
  (7, 'Otra', null, null);

create table public.configuracion (
  clave text primary key,
  valor jsonb not null
);

insert into public.configuracion (clave, valor) values
  ('panel', '{"mm":30}'::jsonb);

create or replace function public.tg_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger clientes_updated_at before update on public.clientes
  for each row execute function public.tg_updated_at();
create trigger cotizaciones_updated_at before update on public.cotizaciones
  for each row execute function public.tg_updated_at();
create trigger pedidos_updated_at before update on public.pedidos
  for each row execute function public.tg_updated_at();

-- Reserva el próximo número de cotización (desde 4644) o de pedido (desde 1330).
-- Solo la clave service_role, usada por Netlify, puede ejecutarla.
create or replace function public.tomar_numero(cual text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  if coalesce(auth.role(), '') is distinct from 'service_role' then
    raise exception 'no autorizado' using errcode = '42501';
  end if;
  if cual is null or cual not in ('cotizacion', 'pedido') then
    raise exception 'secuencia desconocida' using errcode = '22023';
  end if;
  update public.secuencias
     set valor = valor + 1
   where nombre = cual
   returning valor into n;
  if n is null then
    raise exception 'secuencia desconocida' using errcode = '22023';
  end if;
  return n;
end;
$$;

-- Si entra un pedido importado con número propio, la secuencia no puede volver atrás.
create or replace function public.asegurar_secuencia(cual text, minimo integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') is distinct from 'service_role' then
    raise exception 'no autorizado' using errcode = '42501';
  end if;
  if cual is null or cual not in ('cotizacion', 'pedido') then
    raise exception 'secuencia desconocida' using errcode = '22023';
  end if;
  update public.secuencias
     set valor = greatest(valor, minimo)
   where nombre = cual;
end;
$$;

create view public.cuentas_por_cobrar
with (security_invoker = true) as
select
  p.numero,
  c.nombre as cliente,
  c.telefono,
  p.fecha_entregado,
  p.total_centavos,
  p.abonado_centavos,
  (p.total_centavos - p.abonado_centavos) as saldo_centavos,
  p.pago
from public.pedidos p
join public.clientes c on c.id = p.cliente_id
where p.estado = 'Entregado'
  and p.pago <> 'pagado'
  and p.total_centavos > p.abonado_centavos;

create view public.cotizaciones_vencidas
with (security_invoker = true) as
select
  k.numero,
  c.nombre as cliente,
  k.fecha,
  k.validez_dias,
  k.total_centavos
from public.cotizaciones k
left join public.clientes c on c.id = k.cliente_id
where k.estado = 'emitida'
  and k.fecha + k.validez_dias < (timezone('America/Argentina/Tucuman', now()))::date
  and not exists (
    select 1 from public.pedidos p where p.cotizacion_id = k.id
  );

comment on table public.cotizaciones is 'Presupuestos emitidos. El número es secuencial y no se reutiliza.';
comment on table public.pedidos is 'Pedidos en curso y entregados. El estado separa el historial.';
comment on table public.gastos is 'Gastos variables: materiales, mano de obra, envío u otro.';
comment on view public.cuentas_por_cobrar is 'Pedidos entregados con saldo. security_invoker: respeta RLS.';
comment on view public.cotizaciones_vencidas is 'Cotizaciones emitidas, sin pedido, fuera de los 5 días de validez.';

-- Privilegios. Los proyectos nuevos pueden no otorgar nada por defecto:
-- se concede service_role a propósito y se le quita todo a anon/authenticated.
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on function public.tomar_numero(text) to service_role;
grant execute on function public.asegurar_secuencia(text, integer) to service_role;
grant select on public.cuentas_por_cobrar, public.cotizaciones_vencidas to service_role;

revoke all on table
  public.secuencias,
  public.clientes,
  public.cotizaciones,
  public.cotizacion_prendas,
  public.cotizacion_lineas,
  public.pedidos,
  public.pedido_prendas,
  public.pedido_bordados,
  public.gastos,
  public.costos_fijos,
  public.zonas,
  public.configuracion
from anon, authenticated;

revoke all on public.cuentas_por_cobrar, public.cotizaciones_vencidas from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on function public.tg_updated_at() from public, anon, authenticated;
revoke all on function public.tomar_numero(text) from public, anon, authenticated;
revoke all on function public.asegurar_secuencia(text, integer) from public, anon, authenticated;

alter table public.secuencias enable row level security;
alter table public.clientes enable row level security;
alter table public.cotizaciones enable row level security;
alter table public.cotizacion_prendas enable row level security;
alter table public.cotizacion_lineas enable row level security;
alter table public.pedidos enable row level security;
alter table public.pedido_prendas enable row level security;
alter table public.pedido_bordados enable row level security;
alter table public.gastos enable row level security;
alter table public.costos_fijos enable row level security;
alter table public.zonas enable row level security;
alter table public.configuracion enable row level security;

alter table public.secuencias force row level security;
alter table public.clientes force row level security;
alter table public.cotizaciones force row level security;
alter table public.cotizacion_prendas force row level security;
alter table public.cotizacion_lineas force row level security;
alter table public.pedidos force row level security;
alter table public.pedido_prendas force row level security;
alter table public.pedido_bordados force row level security;
alter table public.gastos force row level security;
alter table public.costos_fijos force row level security;
alter table public.zonas force row level security;
alter table public.configuracion force row level security;

-- Sin políticas para anon/authenticated: la API pública no devuelve filas.
-- service_role tiene bypassrls y es el único rol que usa la aplicación.
