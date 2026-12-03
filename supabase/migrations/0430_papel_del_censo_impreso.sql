-- 0430 · Censo impreso (j1, 3 dic): papel (carta, A4 u oficio) y filas por pestaña.
--
-- 1. Papel. El diálogo de impresión de Chromium (Chrome, Edge, Brave) no toma el tamaño del PDF:
-- usa el de la impresora o el último elegido. Con «A4» en el diálogo y carta en la bandeja la hoja
-- salió corrida y cortada (foto del jefe). El PDF se genera ahora en el papel elegido, al tamaño
-- exacto, y el modal avisa qué dejar en el diálogo. El jefe fija el papel del servicio junto con
-- estilo, color y tamaño (0360); cada quien puede cambiarlo y se recuerda como lo demás.
-- Solo amplía la forma válida de lo guardado: una cuarta llave OPCIONAL `papel` de una lista
-- cerrada. Sin `papel` vale carta (lo guardado antes de 0430 y lo de fábrica no cambian: la app
-- no guarda `papel` cuando es carta).
--
-- 2. Filas (decisión del 3 dic, punto 3): «Mi vista» no salía en el orden de la pantalla porque el
-- impreso siempre reagrupaba. El modal ofrece «Filas: Como en pantalla | Por grupos». No lo fija la
-- jefatura: depende de la pestaña (en «Mi vista» abre en «pantalla», en la oficial en «grupos») y
-- se recuerda lo último de cada persona EN CADA PESTAÑA, en su propia columna: `impreso` null
-- significa «como la jefatura» y esto no es de la jefatura.
--
-- El servicio y la persona salen SIEMPRE de la sesión (primera línea); ningún id llega del cliente.
create or replace function app.impreso_censo_valido(p jsonb) returns boolean
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select case
    when p is null then true
    when jsonb_typeof(p) <> 'object' then false
    else coalesce(
      not exists (select from jsonb_object_keys(p) k
                   where k not in ('estilo', 'color', 'tamano', 'papel'))
      and p ->> 'estilo' in ('banda', 'barra', 'tinta')
      and p ->> 'color' in ('color', 'grises')
      and p ->> 'tamano' in ('compacto', 'normal', 'grande')
      and (not p ? 'papel' or p ->> 'papel' in ('carta', 'a4', 'oficio')), false)
  end
$$;
revoke all on function app.impreso_censo_valido(jsonb) from public, anon;
grant execute on function app.impreso_censo_valido(jsonb) to authenticated, service_role;

comment on column public.vistas_de_censo.impreso is
  'Último estilo, color, tamaño y papel del censo impreso de la persona (0360, 0430); null = como la jefatura.';

-- ── Filas por pestaña ──────────────────────────────────────────────────────────
create or replace function app.impreso_filas_valido(p jsonb) returns boolean
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select case
    when p is null then true
    when jsonb_typeof(p) <> 'object' then false
    else coalesce(
      not exists (select from jsonb_object_keys(p) k where k not in ('oficial', 'mi_vista'))
      and not exists (select from jsonb_each(p) e
                       where jsonb_typeof(e.value) <> 'string'
                          or e.value #>> '{}' not in ('pantalla', 'grupos')), false)
  end
$$;
revoke all on function app.impreso_filas_valido(jsonb) from public, anon;
grant execute on function app.impreso_filas_valido(jsonb) to authenticated, service_role;

alter table public.vistas_de_censo
  add column impreso_filas jsonb check (app.impreso_filas_valido(impreso_filas));
comment on column public.vistas_de_censo.impreso_filas is
  'Filas del censo impreso por pestaña ({oficial, mi_vista}: pantalla | grupos) de la persona (0430); null = el de cada pestaña.';

-- Lo vigente para quien llama: lo de 0360 más `filas` (lo suyo, o null).
create or replace function app.fn_impreso_censo() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_guardado jsonb;
  v_persona public.personal;
  v_mio jsonb;
  v_filas jsonb;
begin
  if v_servicio is null then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  select c.banderas #> '{censo,impreso}' into v_guardado
    from public.configuracion_servicio c
   where c.servicio_id = v_servicio;
  v_persona := app.persona_vista_censo(v_servicio);
  if v_persona.id is not null then
    select x.impreso, x.impreso_filas into v_mio, v_filas from public.vistas_de_censo x
     where x.servicio_id = v_servicio and x.personal_id = v_persona.id;
  end if;
  return jsonb_build_object(
    -- Lo viejo o mal formado vale lo de fábrica.
    'servicio', case when v_guardado is not null and app.impreso_censo_valido(v_guardado)
                     then v_guardado else app.impreso_censo_fabrica() end,
    'mio', case when app.impreso_censo_valido(v_mio) then v_mio end,
    'filas', case when app.impreso_filas_valido(v_filas) then v_filas end,
    'editable', v_persona.id is not null,
    'jefe', app.es_jefe());
end $$;

-- Cada quien recuerda sus filas por pestaña; null = el de cada pestaña («Como la jefatura»).
create or replace function app.fn_guardar_filas_impreso(p_filas jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_persona public.personal;
begin
  if v_servicio is null then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  if p_filas is not null and jsonb_typeof(p_filas) = 'null' then
    p_filas := null;
  end if;
  if not app.impreso_filas_valido(p_filas) then
    raise exception 'Filas desconocidas' using errcode = '22023';
  end if;
  v_persona := app.persona_vista_censo(v_servicio);
  if v_persona.id is null then
    raise exception 'Elige tu nombre para recordar tus filas' using errcode = '42501', hint = 'sin_nombre';
  end if;
  insert into public.vistas_de_censo as x (unidad_id, servicio_id, personal_id, impreso_filas)
  values (v_persona.unidad_id, v_servicio, v_persona.id, p_filas)
  on conflict (servicio_id, personal_id) do update
     set impreso_filas = excluded.impreso_filas
   where x.impreso_filas is distinct from excluded.impreso_filas;
  return p_filas;
end $$;

revoke all on function app.fn_impreso_censo() from public, anon, service_role;
revoke all on function app.fn_guardar_filas_impreso(jsonb) from public, anon, service_role;
grant execute on function app.fn_impreso_censo() to authenticated;
grant execute on function app.fn_guardar_filas_impreso(jsonb) to authenticated;
