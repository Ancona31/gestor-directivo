-- Pacientes del servicio esperando cama (decisión del dueño, 1 dic). Es cosa diaria: el servicio se
-- sobreocupa, se prestan camas de otros servicios y, cuando no hay ni prestadas, el paciente a
-- cargo del servicio se queda en Urgencias sin cama asignada, esperando subir a piso.
--
-- Es el MISMO estado que ya existía para un paciente del servicio sin cama ("en espera de cama":
-- estancias.cama nula y sin cama ajena; ingreso "en espera", "Regresa a Ortopedia" en espera,
-- regresó de fuera sin cama libre, 0180). Lo nuevo es medir la espera y decir dónde espera:
--
-- · public.esperas_de_cama: un tramo por espera, con su ubicación (por omisión "URG"; texto libre y
--   corto: "Pasillo 1", "Cama 10 de choque") y desde cuándo (la hora de llegada que capture quien
--   registra; por omisión la del ingreso o la de ahora). La ubicación NO es una cama: no tiene
--   número, no entra a camas censables ni a la regla de cama única (varios pueden estar en "URG").
-- · Se abre y se cierra sola, desde la estancia (disparadores; nadie la escribe a mano):
--     abre  : sin cama propia ni ajena, no egresado y no fuera de la unidad;
--     cierra: al tener cama (cierre 'cama', con la cama: del servicio o prestada), al pasar a cama
--             de otro servicio ('otro_servicio'), al egresar ('egreso') o al salir de la unidad
--             ('fuera': fuera no espera cama, 0180).
--   Al volver a quedar sin cama se reabre la MISMA espera (con su hora de inicio) si se cerró por
--   salir de la unidad o hace menos de 10 minutos (deshacer un cambio de cama o un egreso); si
--   no, empieza una nueva. Así lo que duró queda guardado (desde, hasta) para el futuro indicador.
-- · El contador se calcula al leer (desde → ahora), con la misma regla que la antigüedad de los
--   pendientes; no se falsifica: la hora de inicio no puede ser futura ni de hace más de 72 h.
-- · app.fn_espera_cama: cambia la ubicación (un toque + texto) o la hora de llegada.
-- · app.fn_configurar_alerta_espera_cama: umbral de "lleva mucho esperando" (8 h de fábrica).
-- Solo inserción salvo el cierre y la ubicación; nunca se borra; auditada; RLS por servicio.

create table public.esperas_de_cama (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  estancia_id uuid not null,
  secuencia bigint generated always as identity,
  ubicacion text not null default 'URG' check (length(trim(ubicacion)) between 1 and 40),
  desde timestamptz not null,
  hasta timestamptz,
  cierre text check (cierre in ('cama', 'otro_servicio', 'egreso', 'fuera')),
  -- La cama con la que terminó (del servicio o prestada: escrita fuera del catálogo).
  cama text check (length(trim(cama)) between 1 and 20),
  creado_en timestamptz not null default now(),
  creado_por uuid,
  cerrada_por uuid,
  actualizado_en timestamptz not null default now(),
  actualizado_por uuid,
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (creado_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (cerrada_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (actualizado_por, servicio_id) references public.personal (id, servicio_id),
  check ((hasta is null) = (cierre is null)),
  check (hasta is null or hasta >= desde),
  check (cama is null or cierre = 'cama'),
  check (desde <= creado_en + interval '2 minutes')
);
create index esperas_de_cama_estancia on public.esperas_de_cama (estancia_id, secuencia desc);
-- A lo más una abierta por estancia.
create unique index esperas_de_cama_abierta on public.esperas_de_cama (estancia_id) where hasta is null;

-- Nunca se borra; lo de la espera (estancia, servicio, quién la abrió) no cambia.
create or replace function app.espera_cama_fija() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Una espera de cama no se borra' using errcode = 'P0001';
  end if;
  if (new.unidad_id, new.servicio_id, new.estancia_id, new.secuencia, new.creado_en, new.creado_por)
     is distinct from (old.unidad_id, old.servicio_id, old.estancia_id, old.secuencia, old.creado_en, old.creado_por) then
    raise exception 'Una espera de cama no cambia de paciente ni de origen' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.espera_cama_fija() from public;
create trigger fijo before update or delete on public.esperas_de_cama
  for each row execute function app.espera_cama_fija();

alter table public.esperas_de_cama enable row level security;
alter table public.esperas_de_cama force row level security;
revoke all on public.esperas_de_cama from anon, authenticated;
revoke delete, truncate on public.esperas_de_cama from service_role;
grant select on public.esperas_de_cama to authenticated;
create policy esperas_de_cama_leer on public.esperas_de_cama for select to authenticated
  using (servicio_id = (select app.servicio_id())
         and (select app.ambito()) in ('jefe', 'personal'));
call auditoria.activar('public.esperas_de_cama');

-- ── Abrir y cerrar, desde la estancia ───────────────────────────────────────────
-- p_desde: inicio si se abre una nueva (por omisión, ahora).
create or replace function app.sincronizar_espera_cama(p_estancia uuid, p_desde timestamptz default null)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias;
  a public.esperas_de_cama;
  u public.esperas_de_cama;
  v_fuera boolean;
  v_debe boolean;
begin
  select * into e from public.estancias where id = p_estancia;
  if e.id is null then
    return;
  end if;
  v_fuera := exists (select from public.salidas_de_unidad s
                      where s.estancia_id = e.id and s.servicio_id = e.servicio_id and s.cierre is null);
  v_debe := e.egreso_en is null and e.invalidada_en is null and e.cama is null and not e.cama_ajena
            and not v_fuera;
  select * into a from public.esperas_de_cama x
   where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.hasta is null for update;
  if v_debe and a.id is null then
    -- ¿Se reabre la última? (salió de la unidad esperando, o se deshizo hace poco lo que la cerró)
    select * into u from public.esperas_de_cama x
     where x.estancia_id = e.id and x.servicio_id = e.servicio_id
     order by x.secuencia desc limit 1 for update;
    if u.id is not null and (u.cierre = 'fuera' or u.hasta > now() - interval '10 minutes') then
      update public.esperas_de_cama
         set hasta = null, cierre = null, cama = null, cerrada_por = null,
             actualizado_en = now(), actualizado_por = app.personal_actual()
       where id = u.id;
    else
      insert into public.esperas_de_cama (unidad_id, servicio_id, estancia_id, desde, creado_por)
      values (e.unidad_id, e.servicio_id, e.id, least(coalesce(p_desde, now()), now()), app.personal_actual());
    end if;
  elsif not v_debe and a.id is not null then
    update public.esperas_de_cama
       set hasta = greatest(now(), desde),
           cierre = case when e.egreso_en is not null or e.invalidada_en is not null then 'egreso'
                         when e.cama_ajena then 'otro_servicio'
                         when e.cama is not null then 'cama'
                         else 'fuera' end,
           cama = case when e.egreso_en is null and e.invalidada_en is null and not e.cama_ajena then e.cama end,
           cerrada_por = app.personal_actual(), actualizado_en = now(), actualizado_por = app.personal_actual()
     where id = a.id;
  end if;
end $$;
revoke all on function app.sincronizar_espera_cama(uuid, timestamptz) from public, anon, authenticated, service_role;

create or replace function app.espera_cama_estancia() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app.sincronizar_espera_cama(new.id, case when tg_op = 'INSERT' then new.ingreso_en end);
  return null;
end $$;
revoke all on function app.espera_cama_estancia() from public, anon, authenticated, service_role;
create trigger espera_cama after insert or update of cama, cama_ajena, egreso_en, invalidada_en
  on public.estancias for each row execute function app.espera_cama_estancia();

-- Salir de la unidad la cierra ('fuera'); regresar sin cama (o deshacer la salida) la reabre.
create or replace function app.espera_cama_salida() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app.sincronizar_espera_cama(new.estancia_id,
                                      case when new.cierre = 'regreso' then new.cerrada_en end);
  return null;
end $$;
revoke all on function app.espera_cama_salida() from public, anon, authenticated, service_role;
create trigger espera_cama after insert or update of cierre on public.salidas_de_unidad
  for each row execute function app.espera_cama_salida();

-- Pacientes que hoy esperan cama: su espera desde el ingreso (no se sabe antes; se corrige en la
-- ficha con la hora de llegada).
insert into public.esperas_de_cama (unidad_id, servicio_id, estancia_id, desde)
select e.unidad_id, e.servicio_id, e.id, least(e.ingreso_en, now())
  from public.estancias e
 where e.egreso_en is null and e.invalidada_en is null and e.cama is null and not e.cama_ajena
   and not exists (select from public.salidas_de_unidad s where s.estancia_id = e.id and s.cierre is null);

-- ── Operaciones ─────────────────────────────────────────────────────────────────
-- Dónde espera (null o vacío = "URG") y, si se da, desde cuándo (no futura, no de hace más de 72 h).
create or replace function app.fn_espera_cama(p_estancia uuid, p_ubicacion text default null,
                                              p_desde timestamptz default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_ubicacion text := coalesce(left(nullif(regexp_replace(trim(p_ubicacion), '\s+', ' ', 'g'), ''), 40), 'URG');
  e public.estancias;
  a public.esperas_de_cama;
begin
  e := app.censo_tomar_estancia(p_estancia);
  select * into a from public.esperas_de_cama x
   where x.estancia_id = e.id and x.servicio_id = v_servicio and x.hasta is null for update;
  if a.id is null then
    raise exception 'No está esperando cama' using errcode = 'P0001';
  end if;
  if p_desde is not null and p_desde > now() + interval '2 minutes' then
    raise exception 'La hora de llegada no puede ser después de ahora' using errcode = '22023';
  end if;
  if p_desde is not null and p_desde < now() - interval '72 hours' then
    raise exception 'La hora de llegada es de hace más de 72 horas' using errcode = '22023';
  end if;
  update public.esperas_de_cama
     -- (least() ignora los nulos: sin hora nueva se conserva la de antes.)
     set ubicacion = v_ubicacion, desde = case when p_desde is null then desde else least(p_desde, now()) end,
         actualizado_en = now(), actualizado_por = app.personal_actual()
   where id = a.id
  returning * into a;
  return app.espera_cama_json(a);
end $$;

-- Umbral de "lleva mucho esperando cama" (solo el jefe; de 1 a 72 horas). Devuelve el vigente.
create or replace function app.fn_configurar_alerta_espera_cama(p_horas integer) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe cambia el umbral de espera de cama' using errcode = '42501';
  end if;
  if p_horas is null or p_horas < 1 or p_horas > 72 then
    raise exception 'El umbral va de 1 a 72 horas' using errcode = '22023';
  end if;
  update public.configuracion_servicio
     set banderas = jsonb_set(case when jsonb_typeof(banderas -> 'censo') = 'object' then banderas
                                   else banderas || '{"censo": {}}'::jsonb end,
                              '{censo,espera_cama_alerta_horas}', to_jsonb(p_horas))
   where servicio_id = v_servicio
     and (app.config_censo(v_servicio) ->> 'espera_cama_alerta_horas')::numeric is distinct from p_horas;
  return app.umbral_espera_cama(v_servicio);
end $$;

-- ── Lectura ─────────────────────────────────────────────────────────────────────
-- Umbral de "lleva mucho esperando cama" de un servicio: el ÚNICO punto de lectura. Hoy es un dato
-- del servicio (8 h de fábrica, lo cambia el jefe); cuando exista el tipo de unidad (12 h segundo
-- nivel, 8 h tercero; docs/decisiones/2026-12-01-indicadores.md) se deriva aquí, sin tocar a
-- quien lo lee.
create or replace function app.umbral_espera_cama(p_servicio uuid) returns integer
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((app.config_censo(p_servicio) ->> 'espera_cama_alerta_horas')::numeric::integer, 8)
$$;

create or replace function app.espera_cama_json(a public.esperas_de_cama) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('id', a.id, 'ubicacion', a.ubicacion, 'desde', a.desde, 'hasta', a.hasta,
                            'cierre', a.cierre, 'cama', a.cama)
$$;

-- La espera abierta (o null): "URG · Pasillo 1 · 19 h", con el umbral del jefe (lo usa la entrega
-- de guardia, que no lee la configuración).
create or replace function app.espera_cama_abierta_json(e public.estancias) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select app.espera_cama_json(a)
         || jsonb_build_object('umbral_horas', app.umbral_espera_cama(e.servicio_id))
    from public.esperas_de_cama a
   where a.estancia_id = e.id and a.servicio_id = e.servicio_id and a.hasta is null
$$;

-- censo_fila: 'espera_cama' (sobre la definición vigente; mismo objeto aparte que 0167).
do $$
declare
  def text := pg_get_functiondef('app.censo_fila(public.estancias)'::regprocedure);
  viejo text := $v$jsonb_build_object('fuera', app.fuera_de_unidad_json(e),$v$;
  nuevo text := $v$jsonb_build_object('espera_cama', app.espera_cama_abierta_json(e),
                            'fuera', app.fuera_de_unidad_json(e),$v$;
begin
  if position('espera_cama_abierta_json' in def) > 0 then
    return;
  end if;
  if position(viejo in def) = 0 then
    raise exception 'app.censo_fila cambió: revisa dónde agregar espera_cama';
  end if;
  execute replace(def, viejo, nuevo);
end $$;

-- Umbral de fábrica: 8 h.
do $$
declare
  def text := pg_get_functiondef('app.censo_valores_de_fabrica()'::regprocedure);
  nueva text;
begin
  if position('espera_cama_alerta_horas' in def) > 0 then
    return;
  end if;
  nueva := regexp_replace(def, 'jsonb_build_object\(', 'jsonb_build_object(''espera_cama_alerta_horas'', 8, ');
  if nueva = def then
    raise exception 'app.censo_valores_de_fabrica cambió: revisa dónde agregar espera_cama_alerta_horas';
  end if;
  execute nueva;
end $$;

-- ── Privilegios ────────────────────────────────────────────────────────────────
revoke all on function app.fn_espera_cama(uuid, text, timestamptz) from public;
grant execute on function app.fn_espera_cama(uuid, text, timestamptz) to authenticated;
revoke all on function app.fn_configurar_alerta_espera_cama(integer) from public;
grant execute on function app.fn_configurar_alerta_espera_cama(integer) to authenticated;
revoke all on function app.espera_cama_json(public.esperas_de_cama) from public;
grant execute on function app.espera_cama_json(public.esperas_de_cama) to authenticated;
revoke all on function app.umbral_espera_cama(uuid) from public;
grant execute on function app.umbral_espera_cama(uuid) to authenticated;
revoke all on function app.espera_cama_abierta_json(public.estancias) from public;
grant execute on function app.espera_cama_abierta_json(public.estancias) to authenticated;
