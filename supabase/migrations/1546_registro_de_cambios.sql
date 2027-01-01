-- 1546 · Registro de cambios: la libreta que dice qué cambió desde la última vez que una pantalla leyó.
-- Origen: docs/propuestas/fase-3-registro-de-cambios.md §2. Aquí nace la libreta y la pregunta; todavía ninguna tabla anota (sigue en la
-- siguiente) y ninguna pantalla pregunta.
--
--  · privado.registro_cambios: qué clase de cosa cambió, su id, su día y quién. Nunca nombres, diagnósticos, textos ni valores.
--  · El cursor es la foto de la base al leer (pg_current_snapshot): qué guardados ya habían terminado. «Lo que cambió desde X» es lo que se ve
--    ahora y no se veía en X. Así no se pierde un guardado que empezó antes y terminó después.
--  · Un renglón por guardado, clase y sujeto. La llave lleva el número del guardado: dos guardados distintos nunca se esperan.
--  · Se guarda un día. A un cursor más viejo que lo borrado, de otra época o de otra persona se le contesta «lee todo».
--
-- Varias unidades: todo renglón lleva unidad y servicio; qué se puede preguntar sale de la sesión (app.temas_de_la_sesion).

create table privado.registro_cambios (
  unidad_id uuid not null,
  servicio_id uuid not null,
  -- A quién le importa: a su servicio, a todo el hospital (lo que cruza servicios), a una empresa proveedora en ese servicio o
  -- solo a una persona (su acceso y sus avisos); en ese caso el sujeto es ella.
  alcance text not null check (alcance in ('servicio', 'hospital', 'empresa', 'persona')),
  empresa_id uuid,
  clase text not null check (clase in ('paciente', 'pendiente', 'pase', 'estudio', 'cirugia', 'sala', 'junta', 'guardia', 'material',
                                       'catalogo_material', 'persona', 'acceso', 'ajuste', 'atencion', 'aviso')),
  sujeto uuid not null,
  dia date,
  tx xid8 not null default pg_current_xact_id(),
  creado_en timestamptz not null default now(),
  check ((alcance = 'empresa') = (empresa_id is not null)),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id)
);
create unique index registro_cambios_uno on privado.registro_cambios (servicio_id, tx, clase, sujeto, alcance, empresa_id, dia) nulls not distinct;
create index registro_cambios_hospital on privado.registro_cambios (unidad_id, tx) where alcance = 'hospital';
create index registro_cambios_persona on privado.registro_cambios (sujeto, tx) where alcance = 'persona';
create index registro_cambios_edad on privado.registro_cambios (servicio_id, creado_en);
alter table privado.registro_cambios enable row level security;
alter table privado.registro_cambios force row level security;
revoke all on privado.registro_cambios from public, anon, authenticated, service_role;

-- Por servicio: su época, si está en pausa y hasta qué guardado se borró. Sin fila: época inicial, sin pausa y sin borrar.
create table privado.registro_estado (
  unidad_id uuid not null,
  servicio_id uuid primary key,
  epoca uuid not null default gen_random_uuid(),
  en_pausa boolean not null default false,
  borrado_hasta xid8 not null default '0',
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id)
);
alter table privado.registro_estado enable row level security;
alter table privado.registro_estado force row level security;
revoke all on privado.registro_estado from public, anon, authenticated, service_role;

-- ── Anotar ────────────────────────────────────────────────────────────────────
-- Solo inserta. Si no se puede anotar, el guardado falla: es lo que permite prometer que nada se pierde.
create function app.anotar(
  p_unidad uuid, p_servicio uuid, p_clase text, p_sujeto uuid, p_dia date default null, p_alcance text default 'servicio', p_empresa uuid default null
) returns void
language sql security definer set search_path = pg_catalog, pg_temp as $$
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, empresa_id, clase, sujeto, dia)
  select p_unidad, p_servicio, p_alcance, p_empresa, p_clase, p_sujeto, p_dia
   where not exists (select from privado.registro_estado e where e.servicio_id = p_servicio and e.en_pausa)
  on conflict do nothing
$$;

-- ── Preguntar ─────────────────────────────────────────────────────────────────
-- Lo que la sesión puede oír y preguntar. Lo decide la base; el navegador nunca elige. Sin sesión vigente, nada.
create function app.temas_de_la_sesion() returns table (alcance text, unidad_id uuid, servicio_id uuid, empresa_id uuid, persona_id uuid)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c record;
  v_servicio uuid := app.servicio_id();
begin
  select x.personal_id, x.unidad_id, x.grupo, x.es_moderador into c from app.contexto_acceso() x limit 1;
  if c.personal_id is null then
    return;
  end if;
  if c.grupo = 'proveedor' then
    return query select 'empresa', m.unidad_id, m.servicio_id, e.id, m.personal_id
                   from public.proveedores_miembros m
                   join public.empresas_proveedoras e on e.id = m.referencia_externa and e.servicio_id = m.servicio_id and e.unidad_id = m.unidad_id
                  where m.personal_id = c.personal_id and m.unidad_id = c.unidad_id;
    if found then
      return query select 'persona', c.unidad_id, null::uuid, null::uuid, c.personal_id;
    end if;
    return;
  end if;
  return query select 'persona', c.unidad_id, null::uuid, null::uuid, c.personal_id;
  if v_servicio is not null and app.ambito() in ('jefe', 'personal') then
    return query select 'servicio', c.unidad_id, v_servicio, null::uuid, c.personal_id;
  end if;
  return query select 'hospital', c.unidad_id, null::uuid, null::uuid, c.personal_id;
end $$;

-- «¿Qué cambió desde la última vez que leí?» Contesta {"acceso": false}, o el cursor nuevo y: «completa» (lee todo) o los cambios.
-- Un cambio sin «sujeto» es de toda la clase (el renglón lleva el id del servicio): se relee completa.
-- Todo en una consulta: el cursor nuevo y lo que se ve son de la misma foto. Se pide antes de leer los datos.
create function app.cambios_desde(p_cursor text default null) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_ahora pg_snapshot := pg_current_snapshot();
  v_desde pg_snapshot;
  v_sello text;
  v_unidad uuid;
  v_pausa boolean;
  v_borrado xid8;
  v_cambios jsonb;
  t record;
begin
  select min(x.unidad_id::text)::uuid as unidad, min(x.persona_id::text)::uuid as persona, md5(string_agg(concat_ws('/', x.alcance, x.unidad_id, x.servicio_id, x.empresa_id, x.persona_id), ',' order by x.alcance, x.empresa_id)) as quien,
         array_agg(x.servicio_id) filter (where x.alcance = 'servicio') as servicios, bool_or(x.alcance = 'hospital') as hospital,
         array_agg(x.empresa_id) filter (where x.alcance = 'empresa') as empresas, array_agg(x.servicio_id) filter (where x.alcance = 'empresa') as en
    into t from app.temas_de_la_sesion() x;
  v_unidad := t.unidad;
  if v_unidad is null then
    return '{"acceso": false}';
  end if;
  -- De todo el hospital, porque los servicios comparten Quirófano: si uno está en pausa, a los demás les faltaría lo suyo.
  select left(md5(string_agg(coalesce(e.epoca, s.id)::text, ',' order by s.id) || t.quien), 16), coalesce(bool_or(e.en_pausa), false), coalesce(max(e.borrado_hasta), '0')
    into v_sello, v_pausa, v_borrado
    from public.servicios s left join privado.registro_estado e on e.servicio_id = s.id where s.unidad_id = v_unidad;

  -- El cursor viene del navegador: lo que no se entienda, no coincida o sea del futuro es «lee todo».
  if not v_pausa and length(p_cursor) <= 20000 and split_part(p_cursor, '.', 1) = v_sello and split_part(p_cursor, '.', 2) ~ '^\d{1,19}:\d{1,19}:(\d{1,19}(,\d{1,19})*)?$' then
    begin
      v_desde := split_part(p_cursor, '.', 2)::pg_snapshot;
    exception when others then
      v_desde := null;
    end;
  end if;
  if v_desde is not null and pg_snapshot_xmax(v_desde) <= pg_snapshot_xmax(v_ahora) and pg_snapshot_xmin(v_desde) > v_borrado then
    select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('clase', r.clase, 'sujeto', r.sujeto, 'dia', r.dia))), '[]') into v_cambios
      from (select distinct c.clase, nullif(c.sujeto, c.servicio_id) as sujeto, c.dia from (
              select * from privado.registro_cambios a where a.servicio_id = any (t.servicios) and a.alcance = 'servicio' and a.tx >= pg_snapshot_xmin(v_desde)
              union all
              select * from privado.registro_cambios a where t.hospital and a.unidad_id = v_unidad and a.alcance = 'hospital' and a.tx >= pg_snapshot_xmin(v_desde)
              union all
              select * from privado.registro_cambios a where a.servicio_id = any (t.en) and a.alcance = 'empresa' and a.empresa_id = any (t.empresas) and a.tx >= pg_snapshot_xmin(v_desde)
              union all
              select * from privado.registro_cambios a where a.alcance = 'persona' and a.sujeto = t.persona and a.unidad_id = v_unidad and a.tx >= pg_snapshot_xmin(v_desde)
            ) c where not pg_visible_in_snapshot(c.tx, v_desde) limit 201) r;
    if jsonb_array_length(v_cambios) > 200 then
      v_cambios := null;
    end if;
  end if;
  return jsonb_build_object('acceso', true, 'cursor', v_sello || '.' || v_ahora::text, 'completa', v_cambios is null, 'cambios', coalesce(v_cambios, '[]'));
end $$;

-- ── Operación ─────────────────────────────────────────────────────────────────
-- Freno: deja de anotar en ese servicio y su hospital lee todo, como antes, hasta reanudar. Pausar y reanudar cambian la época.
create function app.pausar_registro(p_servicio uuid, p_pausa boolean default true) returns void
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  insert into privado.registro_estado (unidad_id, servicio_id, en_pausa)
  select s.unidad_id, s.id, p_pausa from public.servicios s where s.id = p_servicio
  on conflict (servicio_id) do update set en_pausa = excluded.en_pausa, epoca = gen_random_uuid()
$$;

-- Después de restaurar un respaldo: los números de los guardados pueden repetirse, así que ningún cursor de antes sirve.
create function app.cambiar_epoca_del_registro() returns void
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  insert into privado.registro_estado (unidad_id, servicio_id) select s.unidad_id, s.id from public.servicios s
  on conflict (servicio_id) do update set epoca = gen_random_uuid()
$$;

create function app.limpiar_registro_del_servicio(p_servicio uuid) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_hasta xid8;
  v integer;
begin
  with b as (delete from privado.registro_cambios r where r.servicio_id = p_servicio and r.creado_en < now() - interval '1 day' returning r.tx)
  select max(b.tx), count(*) into v_hasta, v from b;
  if v > 0 then
    insert into privado.registro_estado (unidad_id, servicio_id, borrado_hasta)
    select s.unidad_id, s.id, v_hasta from public.servicios s where s.id = p_servicio
    on conflict (servicio_id) do update set borrado_hasta = greatest(registro_estado.borrado_hasta, excluded.borrado_hasta);
  end if;
  return v;
end $$;

create function app.limpiar_registro_de_cambios() returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s record;
  n integer := 0;
begin
  for s in select x.id from public.servicios x order by x.id loop
    begin
      n := n + app.limpiar_registro_del_servicio(s.id);
    exception when others then
      raise warning 'Registro de cambios del servicio %: % (%)', s.id, sqlerrm, sqlstate;
    end;
  end loop;
  return n;
end $$;

revoke all on function app.anotar(uuid, uuid, text, uuid, date, text, uuid), app.temas_de_la_sesion(), app.cambios_desde(text), app.pausar_registro(uuid, boolean),
  app.cambiar_epoca_del_registro(), app.limpiar_registro_del_servicio(uuid), app.limpiar_registro_de_cambios() from public, anon, authenticated, service_role;
grant execute on function app.cambios_desde(text) to authenticated;

do $$
begin
  if not exists (select from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron no está disponible: no se programa limpiar_registro_de_cambios (normal en el Postgres local)';
    return;
  end if;
  create extension if not exists pg_cron;
  perform cron.schedule('limpiar_registro_de_cambios', '50 * * * *', 'select app.limpiar_registro_de_cambios()');
end $$;
