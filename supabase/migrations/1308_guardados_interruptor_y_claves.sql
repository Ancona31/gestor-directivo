-- 1308 · Base: interruptor de la protección de guardados y claves contra repetidos.
-- Origen: docs/propuestas/fase-1-guardados.md §3. La regla que los usa está en 1309.
--
--  · public.proteccion_guardados: por servicio y módulo, encendido o apagado. Sin fila, apagado: se guarda como
--    antes de la fase 1. La mueve quien opera la base con app.proteger_guardados; nadie desde la app.
--  · privado.guardados_recibidos: la clave de cada guardado, para que repetirlo por mala señal conteste lo mismo sin
--    guardar otra vez. Guarda ids, no datos del paciente. Se limpia a los 7 días, servicio por servicio.
--
-- Varias unidades: ambas tablas llevan unidad y servicio; la clave solo cuenta dentro de su servicio.

create table public.proteccion_guardados (
  unidad_id uuid not null,
  servicio_id uuid not null,
  modulo text not null check (modulo in ('piso', 'quirofano', 'material', 'acceso')),
  activo boolean not null default false,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  primary key (servicio_id, modulo),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id)
);
alter table public.proteccion_guardados enable row level security;
alter table public.proteccion_guardados force row level security;
revoke all on public.proteccion_guardados from public, anon, authenticated, service_role;
create policy proteccion_guardados_leer on public.proteccion_guardados for select to authenticated
  using (servicio_id = (select app.servicio_id()));
call auditoria.activar('public.proteccion_guardados', '{}', '{servicio_id}');

create table privado.guardados_recibidos (
  unidad_id uuid not null,
  servicio_id uuid not null,
  clave uuid not null,
  personal_id uuid not null,
  operacion text not null,
  huella bytea not null,
  resultado jsonb,
  creado_en timestamptz not null default now(),
  primary key (servicio_id, clave),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  constraint resultado_ligero check (length(resultado::text) <= 2000)
);
create index guardados_recibidos_edad on privado.guardados_recibidos (servicio_id, creado_en);
alter table privado.guardados_recibidos enable row level security;
alter table privado.guardados_recibidos force row level security;
revoke all on privado.guardados_recibidos from public, anon, authenticated, service_role;

-- La unidad, el servicio y la persona de quien guarda, siempre de la sesión. Con la colegiada y el proveedor es el
-- servicio de su sesión, que app.servicio_id() no da a propósito.
create function app.guardado_ambito(out unidad_id uuid, out servicio_id uuid, out personal_id uuid)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.sesiones_dispositivo := app.sesion();
  j public.personal;
begin
  if s.id is null then
    j := app.jefe();
  end if;
  unidad_id := coalesce(s.unidad_id, j.unidad_id);
  servicio_id := coalesce(s.servicio_id, j.servicio_id);
  personal_id := coalesce(s.personal_declarado_id, j.id);
  if servicio_id is null or personal_id is null then
    raise exception 'Sin sesión con permiso de captura' using errcode = '42501';
  end if;
end $$;

create function app.guardados_protegidos(p_modulo text) returns boolean
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  a record := app.guardado_ambito();
begin
  return coalesce((select p.activo from public.proteccion_guardados p
                    where p.servicio_id = a.servicio_id and p.modulo = p_modulo), false);
end $$;

-- De operador: sin permiso para ningún papel de la app. En un hospital con varios servicios, quirófano se enciende en
-- todos, porque comparten salas y programación.
create function app.proteger_guardados(p_servicio uuid, p_modulo text, p_activo boolean) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into public.proteccion_guardados (unidad_id, servicio_id, modulo, activo)
  select s.unidad_id, s.id, p_modulo, p_activo from public.servicios s where s.id = p_servicio
  on conflict (servicio_id, modulo) do update set activo = excluded.activo, actualizado_en = now();
  if not found then
    raise exception 'Ese servicio no existe' using errcode = 'P0002';
  end if;
end $$;

-- Primera línea de un guardado con clave: null si es nuevo; lo que se contestó la primera vez, si ya se recibió.
-- Dos iguales a la vez: el segundo espera al primero. Si el primero falla, su clave se va con él.
create function app.guardado_repetido(p_clave uuid, p_operacion text, p_datos jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  a record := app.guardado_ambito();
  r privado.guardados_recibidos;
  v_huella bytea := sha256(convert_to(p_clave::text || coalesce(p_datos, 'null')::text, 'UTF8'));
begin
  if p_clave is null then
    return null;
  end if;
  insert into privado.guardados_recibidos (unidad_id, servicio_id, clave, personal_id, operacion, huella)
  values (a.unidad_id, a.servicio_id, p_clave, a.personal_id, p_operacion, v_huella)
  on conflict (servicio_id, clave) do nothing;
  if found then
    return null;
  end if;
  select * into r from privado.guardados_recibidos g where g.servicio_id = a.servicio_id and g.clave = p_clave;
  if r.personal_id <> a.personal_id or r.operacion <> p_operacion or r.huella <> v_huella then
    raise exception 'Esa clave ya se usó con otros datos' using errcode = '22023', hint = 'clave_usada';
  end if;
  return coalesce(r.resultado, '{}');
end $$;

-- Última línea: lo que se contesta, y lo que se contestará si se repite. Solo ids y textos cortos.
create function app.guardado_listo(p_clave uuid, p_resultado jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  a record := app.guardado_ambito();
begin
  if p_clave is not null then
    update privado.guardados_recibidos g set resultado = p_resultado
     where g.servicio_id = a.servicio_id and g.clave = p_clave;
  end if;
  return p_resultado;
end $$;

create function app.limpiar_guardados_recibidos() returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s record;
  v integer;
  n integer := 0;
begin
  for s in select x.id from public.servicios x order by x.id loop
    begin
      delete from privado.guardados_recibidos g
       where g.servicio_id = s.id and g.creado_en < now() - interval '7 days';
      get diagnostics v = row_count;
      n := n + v;
    exception when others then
      raise warning 'Claves de guardado del servicio %: % (%)', s.id, sqlerrm, sqlstate;
    end;
  end loop;
  return n;
end $$;

revoke all on function app.guardado_ambito(), app.guardados_protegidos(text),
  app.proteger_guardados(uuid, text, boolean), app.guardado_repetido(uuid, text, jsonb),
  app.guardado_listo(uuid, jsonb), app.limpiar_guardados_recibidos()
  from public, anon, authenticated, service_role;

do $$
begin
  if not exists (select from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron no está disponible: no se programa limpiar_guardados_recibidos (normal en el Postgres local)';
    return;
  end if;
  create extension if not exists pg_cron;
  perform cron.schedule('limpiar_guardados_recibidos', '35 * * * *', 'select app.limpiar_guardados_recibidos()');
end $$;
