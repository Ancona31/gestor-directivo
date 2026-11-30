-- "Fuera de la unidad" como estado temporal (docs/decisiones/
-- 2026-11-30-prueba-jefe-otro-servicio-labs-programar.md, última sección, que manda).
--
-- Un paciente internado sale a un estudio, interconsulta o procedimiento en otra unidad y regresa.
-- · public.salidas_de_unidad: una fila por salida (destino, motivo, hora de salida, quién) y su
--   cierre (regresó, egresó estando fuera o se deshizo), con la hora de regreso y quién lo anotó.
--   Solo inserción salvo el cierre, que ponen sus funciones; nunca se borra. Auditada.
-- · Mientras está fuera NO cambia nada de la estancia: conserva su cama (apartada: sigue ocupada,
--   no se libera ni se ofrece a ingresos ni a cambios de cama), su estado, sus pendientes y su
--   grave. Por eso ocupación, camas libres y datos del ingreso no se tocan: el "fuera" es solo la
--   fila abierta de esta tabla (a lo más una por estancia, índice único).
-- · Reglas de coherencia, en la base:
--   · no se marca "fuera" a quien ya está fuera, a quien está en cama de otro servicio
--     (cama_ajena: a cargo de otro servicio con cama ajena o ingresado así) ni a un egresado;
--   · pasar a una cama de otro servicio estando fuera se impide (primero "Regresó");
--   · egresar o trasladar estando fuera cierra la salida con ese evento (cierre "egreso", a la
--     hora del egreso); deshacer ese egreso la vuelve a abrir;
--   · grave y fuera conviven (grave sigue mandando en las pantallas).
-- · Operaciones (security definer, con app.exigir_captura vía app.censo_tomar_estancia: jefe o
--   personal del servicio; idempotentes por clave):
--   · app.fn_sale_de_unidad: destino, motivo y hora (por omisión ahora);
--   · app.fn_regreso_a_unidad: hora de regreso (por omisión ahora). Volver a otra cama es el
--     cambio de cama de siempre (app.fn_cambiar_cama), no se duplica aquí;
--   · app.fn_deshacer_salida_unidad: deshace la salida o el regreso en 10 minutos, quien lo hizo
--     o el jefe;
--   · app.fn_configurar_alerta_fuera: umbral de "lleva mucho fuera" (banderas.censo.
--     fuera_alerta_horas; de fábrica 8 h, 0167), solo el jefe.
-- · Antigüedad: la salida lleva su hora de inicio (salio_en). Si pasa del umbral lo decide la
--   lectura con la hora en que se lee (sin proceso en segundo plano).

create table public.salidas_de_unidad (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  estancia_id uuid not null,
  secuencia bigint generated always as identity,
  destino text not null check (length(trim(destino)) between 1 and 120),
  motivo public.motivo_salida_unidad not null,
  -- "Otro": qué (obligatorio). En los demás, nulo.
  motivo_texto text check (length(trim(motivo_texto)) between 1 and 120),
  salio_en timestamptz not null,
  creado_en timestamptz not null default now(),
  creado_por uuid,
  clave_salida uuid unique,
  -- Cierre: nulo mientras está fuera.
  cierre public.cierre_salida_unidad,
  -- Regreso: la hora en que regresó (la que se anotó). Egreso: la del egreso. Deshecho: al deshacer.
  cerrada_en timestamptz,
  -- Cuándo y quién registró el cierre (para el plazo de deshacer el regreso).
  cierre_registrado_en timestamptz,
  cerrada_por uuid,
  clave_regreso uuid unique,
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (creado_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (cerrada_por, servicio_id) references public.personal (id, servicio_id),
  check ((motivo = 'otro') = (motivo_texto is not null)),
  check ((cierre is null) = (cerrada_en is null) and (cierre is null) = (cierre_registrado_en is null)),
  check (cerrada_en is null or cerrada_en >= salio_en),
  check (salio_en <= creado_en + interval '2 minutes'),
  check (cierre is not distinct from 'regreso' or clave_regreso is null)
);
create index salidas_de_unidad_estancia on public.salidas_de_unidad (estancia_id, secuencia desc);
-- A lo más una salida abierta por estancia: "ya está fuera" no se repite.
create unique index salidas_de_unidad_abierta on public.salidas_de_unidad (estancia_id) where cierre is null;

-- Solo inserción. Lo único que cambia es el cierre: abierta → cerrada, y de vuelta a abierta solo
-- al deshacer un regreso o un egreso (un deshecho es final). Nunca se borra.
create or replace function app.salida_unidad_fija() returns trigger
language plpgsql as $$
declare
  cierre_cols text[] := array['cierre', 'cerrada_en', 'cierre_registrado_en', 'cerrada_por', 'clave_regreso'];
begin
  if tg_op = 'DELETE' then
    raise exception 'Una salida de la unidad no se borra' using errcode = 'P0001';
  end if;
  if (to_jsonb(new) - cierre_cols) is distinct from (to_jsonb(old) - cierre_cols) then
    raise exception 'Una salida de la unidad no se edita: se deshace en su plazo' using errcode = 'P0001';
  end if;
  if old.cierre = 'deshecho' then
    raise exception 'Esa salida ya se deshizo' using errcode = 'P0001';
  end if;
  if old.cierre is not null and new.cierre is not null and new.cierre is distinct from old.cierre then
    raise exception 'Una salida cerrada no cambia de cierre' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.salida_unidad_fija() from public;
create trigger fijo before update or delete on public.salidas_de_unidad
  for each row execute function app.salida_unidad_fija();

alter table public.salidas_de_unidad enable row level security;
alter table public.salidas_de_unidad force row level security;
revoke all on public.salidas_de_unidad from anon, authenticated;
revoke delete, truncate on public.salidas_de_unidad from service_role;
grant select on public.salidas_de_unidad to authenticated;
create policy salidas_de_unidad_leer on public.salidas_de_unidad for select to authenticated
  using (servicio_id = (select app.servicio_id())
         and (select app.ambito()) in ('jefe', 'personal'));
call auditoria.activar('public.salidas_de_unidad');

-- ── Lectura ─────────────────────────────────────────────────────────────────────
create or replace function app.salida_unidad_json(s public.salidas_de_unidad) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'id', s.id, 'destino', s.destino, 'motivo', s.motivo, 'motivo_texto', s.motivo_texto,
    'salio_en', s.salio_en, 'creado_en', s.creado_en,
    'cierre', s.cierre, 'cerrada_en', s.cerrada_en, 'cierre_registrado_en', s.cierre_registrado_en,
    'creado_por', case when s.creado_por is not null then jsonb_build_object(
      'id', s.creado_por,
      'nombre', (select m.nombre_completo from public.personal m where m.id = s.creado_por)) end,
    'cerrada_por', case when s.cerrada_por is not null then jsonb_build_object(
      'id', s.cerrada_por,
      'nombre', (select m.nombre_completo from public.personal m where m.id = s.cerrada_por)) end)
$$;

-- La salida abierta (o null): lo que pinta la marca "Fuera · motivo en destino · desde hh:mm".
create or replace function app.fuera_de_unidad_json(e public.estancias) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select app.salida_unidad_json(s) from public.salidas_de_unidad s
   where s.estancia_id = e.id and s.cierre is null
$$;

-- Historial del paciente: las salidas que ocurrieron (regresó o egresó estando fuera), la más
-- reciente primero. Las deshechas no ocurrieron: no salen (quedan en la auditoría).
create or replace function app.salidas_de_unidad_json(e public.estancias) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(app.salida_unidad_json(s) order by s.salio_en desc, s.secuencia desc), '[]'::jsonb)
    from (select * from public.salidas_de_unidad x
           where x.estancia_id = e.id and x.cierre in ('regreso', 'egreso')
           order by x.salio_en desc, x.secuencia desc limit 20) s
$$;

-- ── Coherencia con la estancia ──────────────────────────────────────────────────
-- Egreso (alta, traslado, defunción, anulación) estando fuera: la salida se cierra con ese evento.
-- Deshacer el egreso (o restituir) la vuelve a abrir, si no hay otra abierta.
create or replace function app.salida_unidad_egreso() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if old.egreso_en is null and new.egreso_en is not null then
    update public.salidas_de_unidad
       set cierre = 'egreso', cerrada_en = greatest(new.egreso_en, salio_en), cierre_registrado_en = now(),
           cerrada_por = app.personal_actual()
     where estancia_id = new.id and cierre is null;
  elsif old.egreso_en is not null and new.egreso_en is null then
    update public.salidas_de_unidad
       set cierre = null, cerrada_en = null, cierre_registrado_en = null, cerrada_por = null
     where id = (select s.id from public.salidas_de_unidad s
                  where s.estancia_id = new.id and s.cierre = 'egreso'
                  order by s.secuencia desc limit 1)
       and not exists (select from public.salidas_de_unidad x where x.estancia_id = new.id and x.cierre is null);
  end if;
  return null;
end $$;
revoke all on function app.salida_unidad_egreso() from public;
create trigger salida_unidad_egreso after update of egreso_en on public.estancias
  for each row execute function app.salida_unidad_egreso();

-- Pasar a una cama de otro servicio estando fuera: primero "Regresó" (no se mezclan).
create or replace function app.salida_unidad_cama_ajena() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.cama_ajena and not old.cama_ajena and new.egreso_en is null
     and exists (select from public.salidas_de_unidad s where s.estancia_id = new.id and s.cierre is null) then
    raise exception 'Está fuera de la unidad: registra primero que regresó' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.salida_unidad_cama_ajena() from public;
create trigger salida_unidad_cama_ajena before update of cama_ajena on public.estancias
  for each row execute function app.salida_unidad_cama_ajena();

-- ── Operaciones ─────────────────────────────────────────────────────────────────
-- Sale de la unidad. p_salio_en nulo = ahora. Idempotente por clave (doble toque o reintento).
create or replace function app.fn_sale_de_unidad(p_estancia uuid, p_destino text, p_motivo public.motivo_salida_unidad,
                                                 p_motivo_texto text default null, p_salio_en timestamptz default null,
                                                 p_clave_idempotencia uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_destino text := left(nullif(regexp_replace(trim(p_destino), '\s+', ' ', 'g'), ''), 120);
  v_texto text := left(nullif(trim(p_motivo_texto), ''), 120);
  v_salio timestamptz := coalesce(p_salio_en, now());
  e public.estancias;
  s public.salidas_de_unidad;
begin
  if p_clave_idempotencia is not null then
    select * into s from public.salidas_de_unidad x
     where x.clave_salida = p_clave_idempotencia and x.servicio_id = v_servicio;
    if s.id is not null then
      return app.salida_unidad_json(s) || jsonb_build_object('estancia_id', s.estancia_id, 'repetida', true);
    end if;
  end if;
  e := app.censo_tomar_estancia(p_estancia);
  if e.cama_ajena then
    raise exception 'Está en cama de otro servicio: no se marca fuera de la unidad' using errcode = 'P0001';
  end if;
  select * into s from public.salidas_de_unidad x where x.estancia_id = e.id and x.cierre is null;
  if s.id is not null then
    raise exception 'Ya está fuera de la unidad desde las %',
      to_char(s.salio_en at time zone 'America/Merida', 'HH24:MI') using errcode = 'P0001';
  end if;
  if v_destino is null then
    raise exception 'Indica a qué unidad va' using errcode = '22023';
  end if;
  if p_motivo is null then
    raise exception 'Indica a qué va (estudio, interconsulta, procedimiento u otro)' using errcode = '22023';
  end if;
  if p_motivo = 'otro' and v_texto is null then
    raise exception 'Escribe a qué va' using errcode = '22023';
  end if;
  if p_motivo <> 'otro' then
    v_texto := null;
  end if;
  if v_salio > now() + interval '2 minutes' then
    raise exception 'La hora de salida no puede ser después de ahora' using errcode = '22023';
  end if;
  if v_salio < e.ingreso_en then
    raise exception 'La hora de salida es antes de su ingreso' using errcode = '22023';
  end if;
  if v_salio < now() - interval '48 hours' then
    raise exception 'La hora de salida es de hace más de 48 horas' using errcode = '22023';
  end if;
  insert into public.salidas_de_unidad
    (unidad_id, servicio_id, estancia_id, destino, motivo, motivo_texto, salio_en, creado_por, clave_salida)
  values (e.unidad_id, e.servicio_id, e.id, v_destino, p_motivo, v_texto, least(v_salio, now()),
          app.personal_actual(), p_clave_idempotencia)
  returning * into s;
  return app.salida_unidad_json(s) || jsonb_build_object('estancia_id', e.id, 'cama', e.cama, 'repetida', false);
end $$;

-- Regresó. p_regreso_en nulo = ahora. Idempotente por clave.
create or replace function app.fn_regreso_a_unidad(p_estancia uuid, p_regreso_en timestamptz default null,
                                                   p_clave_idempotencia uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_regreso timestamptz := coalesce(p_regreso_en, now());
  e public.estancias;
  s public.salidas_de_unidad;
begin
  if p_clave_idempotencia is not null then
    select * into s from public.salidas_de_unidad x
     where x.clave_regreso = p_clave_idempotencia and x.servicio_id = v_servicio;
    if s.id is not null then
      return app.salida_unidad_json(s) || jsonb_build_object('estancia_id', s.estancia_id, 'repetida', true);
    end if;
  end if;
  e := app.censo_tomar_estancia(p_estancia);
  select * into s from public.salidas_de_unidad x where x.estancia_id = e.id and x.cierre is null for update;
  if s.id is null then
    raise exception 'No está fuera de la unidad' using errcode = 'P0001';
  end if;
  if v_regreso > now() + interval '2 minutes' then
    raise exception 'La hora de regreso no puede ser después de ahora' using errcode = '22023';
  end if;
  if v_regreso < s.salio_en then
    raise exception 'La hora de regreso es antes de la salida (%)',
      to_char(s.salio_en at time zone 'America/Merida', 'HH24:MI') using errcode = '22023';
  end if;
  update public.salidas_de_unidad
     set cierre = 'regreso', cerrada_en = least(v_regreso, now()), cierre_registrado_en = now(),
         cerrada_por = app.personal_actual(), clave_regreso = p_clave_idempotencia
   where id = s.id
  returning * into s;
  return app.salida_unidad_json(s) || jsonb_build_object('estancia_id', e.id, 'cama', e.cama, 'repetida', false);
end $$;

-- Deshacer en su plazo (10 minutos, quien lo hizo o el jefe). p_que: 'salida' (no ocurrió) o
-- 'regreso' (sigue fuera). Repetir no hace nada.
create or replace function app.fn_deshacer_salida_unidad(p_salida uuid, p_que text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_estancia uuid;
  e public.estancias;
  s public.salidas_de_unidad;
begin
  if p_que is null or p_que not in ('salida', 'regreso') then
    raise exception 'Indica qué se deshace: la salida o el regreso' using errcode = '22023';
  end if;
  select x.estancia_id into v_estancia from public.salidas_de_unidad x
   where x.id = p_salida and x.servicio_id = v_servicio;
  if v_estancia is null then
    raise exception 'Salida de la unidad no encontrada' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(v_estancia);
  select * into s from public.salidas_de_unidad where id = p_salida for update;
  if p_que = 'salida' then
    if s.cierre = 'deshecho' then
      return app.salida_unidad_json(s) || jsonb_build_object('estancia_id', e.id, 'repetido', true);
    end if;
    if s.cierre is not null then
      raise exception 'Ya regresó: deshaz primero el regreso' using errcode = 'P0001';
    end if;
    if s.creado_por is distinct from app.personal_actual() and not app.es_jefe() then
      raise exception 'Solo quien lo registró (o el jefe) puede deshacerlo' using errcode = '42501';
    end if;
    if s.creado_en < now() - interval '10 minutes' then
      raise exception 'Ya pasó el tiempo para deshacer; registra que regresó' using errcode = 'P0001';
    end if;
    update public.salidas_de_unidad
       set cierre = 'deshecho', cerrada_en = greatest(now(), salio_en), cierre_registrado_en = now(),
           cerrada_por = app.personal_actual()
     where id = s.id
    returning * into s;
  else
    if s.cierre is null then
      return app.salida_unidad_json(s) || jsonb_build_object('estancia_id', e.id, 'repetido', true);
    end if;
    if s.cierre <> 'regreso' then
      raise exception 'Esa salida no terminó con un regreso' using errcode = 'P0001';
    end if;
    if s.cerrada_por is distinct from app.personal_actual() and not app.es_jefe() then
      raise exception 'Solo quien lo registró (o el jefe) puede deshacerlo' using errcode = '42501';
    end if;
    if s.cierre_registrado_en < now() - interval '10 minutes' then
      raise exception 'Ya pasó el tiempo para deshacer el regreso' using errcode = 'P0001';
    end if;
    if exists (select from public.salidas_de_unidad x where x.estancia_id = e.id and x.cierre is null) then
      raise exception 'Hubo otra salida después; deshaz primero la más reciente' using errcode = 'P0001';
    end if;
    update public.salidas_de_unidad
       set cierre = null, cerrada_en = null, cierre_registrado_en = null, cerrada_por = null, clave_regreso = null
     where id = s.id
    returning * into s;
  end if;
  return app.salida_unidad_json(s) || jsonb_build_object('estancia_id', e.id, 'repetido', false);
end $$;

-- Umbral de "lleva mucho fuera" (solo el jefe; de 1 a 72 horas). Devuelve el vigente.
create or replace function app.fn_configurar_alerta_fuera(p_horas integer) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe cambia el umbral de fuera de la unidad' using errcode = '42501';
  end if;
  if p_horas is null or p_horas < 1 or p_horas > 72 then
    raise exception 'El umbral va de 1 a 72 horas' using errcode = '22023';
  end if;
  update public.configuracion_servicio
     set banderas = jsonb_set(case when jsonb_typeof(banderas -> 'censo') = 'object' then banderas
                                   else banderas || '{"censo": {}}'::jsonb end,
                              '{censo,fuera_alerta_horas}', to_jsonb(p_horas))
   where servicio_id = v_servicio
     and (app.config_censo(v_servicio) ->> 'fuera_alerta_horas')::numeric is distinct from p_horas;
  return (app.config_censo(v_servicio) ->> 'fuera_alerta_horas')::numeric::integer;
end $$;

-- ── Privilegios ────────────────────────────────────────────────────────────────
revoke all on function app.salida_unidad_json(public.salidas_de_unidad) from public;
grant execute on function app.salida_unidad_json(public.salidas_de_unidad) to authenticated;
revoke all on function app.fuera_de_unidad_json(public.estancias) from public;
grant execute on function app.fuera_de_unidad_json(public.estancias) to authenticated;
revoke all on function app.salidas_de_unidad_json(public.estancias) from public;
grant execute on function app.salidas_de_unidad_json(public.estancias) to authenticated;
revoke all on function app.fn_sale_de_unidad(uuid, text, public.motivo_salida_unidad, text, timestamptz, uuid) from public;
grant execute on function app.fn_sale_de_unidad(uuid, text, public.motivo_salida_unidad, text, timestamptz, uuid)
  to authenticated;
revoke all on function app.fn_regreso_a_unidad(uuid, timestamptz, uuid) from public;
grant execute on function app.fn_regreso_a_unidad(uuid, timestamptz, uuid) to authenticated;
revoke all on function app.fn_deshacer_salida_unidad(uuid, text) from public;
grant execute on function app.fn_deshacer_salida_unidad(uuid, text) to authenticated;
revoke all on function app.fn_configurar_alerta_fuera(integer) from public;
grant execute on function app.fn_configurar_alerta_fuera(integer) to authenticated;
