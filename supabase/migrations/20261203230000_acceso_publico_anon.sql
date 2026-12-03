-- La app entra con la clave publishable (rol anon). Estas concesiones y
-- políticas permiten leer y escribir las tablas del taller. La sesión de la
-- aplicación sigue distinguiendo dueño y empleado.

grant usage on schema public to anon;

grant select, insert, update, delete on table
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
to anon;

grant usage, select on all sequences in schema public to anon;
grant execute on function public.tomar_numero(text) to anon;
grant execute on function public.asegurar_secuencia(text, integer) to anon;
grant select on public.cuentas_por_cobrar, public.cotizaciones_vencidas to anon;

do $$
declare
  tabla text;
begin
  foreach tabla in array array[
    'secuencias',
    'clientes',
    'cotizaciones',
    'cotizacion_prendas',
    'cotizacion_lineas',
    'pedidos',
    'pedido_prendas',
    'pedido_bordados',
    'gastos',
    'costos_fijos',
    'zonas',
    'configuracion'
  ]
  loop
    if not exists (
      select 1 from pg_policies
      where schemaname = 'public' and tablename = tabla and policyname = 'acceso_app'
    ) then
      execute format(
        'create policy acceso_app on public.%I for all to anon using (true) with check (true)',
        tabla
      );
    end if;
  end loop;
end $$;

-- La clave publishable actúa como anon. Sin este cambio, numerar una
-- cotización o un pedido falla aunque el rol tenga EXECUTE.
create or replace function public.tomar_numero(cual text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  if coalesce(auth.role(), '') not in ('service_role', 'anon') then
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

create or replace function public.asegurar_secuencia(cual text, minimo integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') not in ('service_role', 'anon') then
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

grant execute on function public.tomar_numero(text) to anon;
grant execute on function public.asegurar_secuencia(text, integer) to anon;
