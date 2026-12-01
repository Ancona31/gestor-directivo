-- "Sale de la unidad": ¿se guarda su cama o se libera? (pedido del jefe de servicio, 1 dic).
--
-- Hasta hoy (0166) la cama quedaba SIEMPRE apartada. Hay hospitales donde el paciente tarda uno o
-- dos días en volver y no se puede dejar la cama vacía. Ahora:
--
-- · Al salir se contesta, sin opción preseleccionada, si su cama SE GUARDA (apartada, como antes) o
--   SE LIBERA (queda disponible de verdad para ingresos, cambios de cama y ocupación).
-- · Se reutiliza el patrón de "Pasa a otro servicio" (0151): liberar la cama es quitarla de la
--   estancia (estancias.cama = null) y dejar en el evento lo que tenía, para deshacer y para el
--   historial. El paciente sigue siendo del servicio, sigue en el censo con sus pendientes y su
--   marca "Fuera"; cama_ajena NO cambia (no está a cargo de otro servicio). La regla de cama única
--   (app.censo_cama) es la de siempre: devolver o tomar una cama pasa por ella.
-- · public.salidas_de_unidad lleva la liberación: qué cama se liberó (cama_liberada), cuándo y
--   quién (cama_liberada_en, cama_liberada_por) y su clave de idempotencia (acotada al servicio).
--   Se libera al salir o después, a mano (app.fn_liberar_cama_fuera, también "Liberar y usar"
--   desde el selector de cama del ingreso y del cambio de cama). Deshacer la liberación: 10 minutos,
--   quien la liberó o el jefe, y solo si la cama sigue libre. Auditado (auditoria.activar de 0166);
--   la fila nunca se borra.
-- · "Fuera sin cama" = salida abierta y la estancia sin cama propia ni ajena. No ocupa cama: no
--   cuenta en la ocupación ni "en espera de cama" mientras está fuera (0181).
-- · Regresó: si su cama se liberó y no tiene otra, pide cama (la de antes si sigue libre, o
--   cualquiera libre; la valida app.censo_cama) o, sin camas, "en espera de cama": el estado que el
--   modelo ya usa para un paciente del servicio sin cama (el mismo de "Regresa a Ortopedia" en
--   espera, 0151). Deshacer el regreso vuelve a dejarlo fuera y sin cama.
-- · Deshacer la salida devuelve la cama liberada; si ya la ocupó otro paciente, no se puede y lo dice.
-- · Egreso, traslado y pase a otro servicio estando fuera sin cama: los mismos disparadores de 0166 y
--   0179 cierran la salida; no hay cama que devolver ni liberar.
--
-- La hora en los mensajes sale de la zona de la unidad del servicio (app.zona_horaria_servicio),
-- no de un literal.

-- ── Zona horaria de la unidad de un servicio ───────────────────────────────────
create or replace function app.zona_horaria_servicio(p_servicio uuid) returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select u.zona_horaria from public.servicios s join public.unidades u on u.id = s.unidad_id
   where s.id = p_servicio
$$;
revoke all on function app.zona_horaria_servicio(uuid) from public, anon, authenticated, service_role;

-- ── La liberación en la salida ─────────────────────────────────────────────────
alter table public.salidas_de_unidad
  add column cama_liberada text check (length(trim(cama_liberada)) between 1 and 20),
  add column cama_liberada_en timestamptz,
  add column cama_liberada_por uuid,
  add column clave_liberacion uuid,
  -- Regresó a una cama (porque la suya se liberó): para deshacer el regreso.
  add column cama_al_regresar text check (length(trim(cama_al_regresar)) between 1 and 20),
  add foreign key (cama_liberada_por, servicio_id) references public.personal (id, servicio_id),
  add check ((cama_liberada is null) = (cama_liberada_en is null)),
  add check (cama_liberada_por is null or cama_liberada_en is not null),
  add check (clave_liberacion is null or cama_liberada_en is not null),
  add check (cama_liberada_en is null or cama_liberada_en >= salio_en - interval '2 minutes'),
  add check (cama_al_regresar is null or cierre = 'regreso');
create unique index salidas_de_unidad_clave_liberacion
  on public.salidas_de_unidad (servicio_id, clave_liberacion) where clave_liberacion is not null;

-- Solo inserción. Cambian el cierre (como en 0166) y, mientras está abierta, la liberación de la
-- cama (liberar o deshacer la liberación). Nunca se borra.
create or replace function app.salida_unidad_fija() returns trigger
language plpgsql as $$
declare
  cierre_cols text[] := array['cierre', 'cerrada_en', 'cierre_registrado_en', 'cerrada_por', 'clave_regreso',
                              'cama_al_regresar'];
  libera_cols text[] := array['cama_liberada', 'cama_liberada_en', 'cama_liberada_por', 'clave_liberacion'];
begin
  if tg_op = 'DELETE' then
    raise exception 'Una salida de la unidad no se borra' using errcode = 'P0001';
  end if;
  if (to_jsonb(new) - cierre_cols - libera_cols) is distinct from (to_jsonb(old) - cierre_cols - libera_cols) then
    raise exception 'Una salida de la unidad no se edita: se deshace en su plazo' using errcode = 'P0001';
  end if;
  if old.cierre = 'deshecho' then
    raise exception 'Esa salida ya se deshizo' using errcode = 'P0001';
  end if;
  if old.cierre is not null and new.cierre is not null and new.cierre is distinct from old.cierre then
    raise exception 'Una salida cerrada no cambia de cierre' using errcode = 'P0001';
  end if;
  -- La liberación cambia solo con la salida abierta (antes y después).
  if (to_jsonb(new) -> 'cama_liberada_en', to_jsonb(new) -> 'cama_liberada')
     is distinct from (to_jsonb(old) -> 'cama_liberada_en', to_jsonb(old) -> 'cama_liberada')
     and (old.cierre is not null or new.cierre is not null) then
    raise exception 'La cama de una salida cerrada ya no se libera' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.salida_unidad_fija() from public;

-- ── Fuera sin cama ─────────────────────────────────────────────────────────────
-- Está fuera de la unidad y no tiene cama (ni propia ni de otro servicio): no ocupa cama.
create or replace function app.fuera_sin_cama(e public.estancias) returns boolean
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select e.egreso_en is null and e.cama is null and not e.cama_ajena
     and exists (select from public.salidas_de_unidad s
                  where s.estancia_id = e.id and s.servicio_id = e.servicio_id and s.cierre is null)
$$;

-- Toma una cama para la estancia con la regla de cama única de siempre (app.censo_cama). Si ya es
-- de otro paciente, el mensaje dice de quién y qué hacer.
create or replace function app.salida_tomar_cama(e public.estancias, p_cama text, p_que text) returns public.estancias
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  r public.estancias;
  ocupante text;
begin
  begin
    update public.estancias set cama = p_cama where id = e.id and servicio_id = e.servicio_id returning * into r;
  exception when unique_violation then
    select p.nombre_completo into ocupante
      from public.estancias x join public.pacientes p on p.id = x.paciente_id
     where x.servicio_id = e.servicio_id and x.egreso_en is null and not x.cama_ajena
       and upper(trim(x.cama)) = upper(trim(p_cama)) and x.id <> e.id
     limit 1;
    raise exception '% La cama % ya la ocupa %.', p_que, trim(p_cama), coalesce(ocupante, 'otro paciente')
      using errcode = '23505', hint = 'cama_ocupada';
  end;
  return r;
end $$;
revoke all on function app.salida_tomar_cama(public.estancias, text, text) from public, anon, authenticated, service_role;

-- ── Operaciones ─────────────────────────────────────────────────────────────────
-- Sale de la unidad. p_guarda_cama: obligatorio si tiene cama propia (sin opción por omisión):
-- true = queda apartada; false = se libera en este momento. Idempotente por clave.
drop function app.fn_sale_de_unidad(uuid, text, public.motivo_salida_unidad, text, timestamptz, uuid);
create function app.fn_sale_de_unidad(p_estancia uuid, p_destino text, p_motivo public.motivo_salida_unidad,
                                      p_motivo_texto text default null, p_salio_en timestamptz default null,
                                      p_clave_idempotencia uuid default null, p_guarda_cama boolean default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_destino text := left(nullif(regexp_replace(trim(p_destino), '\s+', ' ', 'g'), ''), 120);
  v_texto text := left(nullif(trim(p_motivo_texto), ''), 120);
  v_salio timestamptz := coalesce(p_salio_en, now());
  v_libera boolean;
  e public.estancias;
  s public.salidas_de_unidad;
begin
  if p_clave_idempotencia is not null then
    select * into s from public.salidas_de_unidad x
     where x.clave_salida = p_clave_idempotencia and x.servicio_id = v_servicio;
    if s.id is not null then
      select * into e from public.estancias x where x.id = s.estancia_id and x.servicio_id = v_servicio;
      return app.salida_unidad_json(s) || jsonb_build_object('estancia_id', s.estancia_id, 'cama', e.cama,
                                                             'repetida', true);
    end if;
  end if;
  e := app.censo_tomar_estancia(p_estancia);
  if e.cama_ajena then
    raise exception 'Está en cama de otro servicio: no se marca fuera de la unidad' using errcode = 'P0001';
  end if;
  select * into s from public.salidas_de_unidad x
   where x.estancia_id = e.id and x.servicio_id = v_servicio and x.cierre is null;
  if s.id is not null then
    raise exception 'Ya está fuera de la unidad desde las %',
      to_char(s.salio_en at time zone app.zona_horaria_servicio(v_servicio), 'HH24:MI') using errcode = 'P0001';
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
  v_libera := e.cama is not null and not coalesce(p_guarda_cama, true);
  if e.cama is not null and p_guarda_cama is null then
    raise exception 'Indica si se guarda su cama % o se libera', e.cama using errcode = '22023';
  end if;
  insert into public.salidas_de_unidad
    (unidad_id, servicio_id, estancia_id, destino, motivo, motivo_texto, salio_en, creado_por, clave_salida,
     cama_liberada, cama_liberada_en, cama_liberada_por)
  values (e.unidad_id, e.servicio_id, e.id, v_destino, p_motivo, v_texto, least(v_salio, now()),
          app.personal_actual(), p_clave_idempotencia,
          case when v_libera then e.cama end, case when v_libera then now() end,
          case when v_libera then app.personal_actual() end)
  returning * into s;
  if v_libera then
    -- Su cama queda libre en este momento; él sigue en el censo, sin cama.
    update public.estancias set cama = null where id = e.id returning * into e;
  end if;
  return app.salida_unidad_json(s) || jsonb_build_object('estancia_id', e.id, 'cama', e.cama, 'repetida', false);
end $$;

-- Libera, después, la cama apartada de quien sigue fuera (desde su ficha o "Liberar y usar" en el
-- selector de cama). Idempotente por clave. Devuelve la salida y la cama liberada.
create or replace function app.fn_liberar_cama_fuera(p_estancia uuid, p_clave_idempotencia uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
  s public.salidas_de_unidad;
  v_cama text;
begin
  if p_clave_idempotencia is not null then
    select * into s from public.salidas_de_unidad x
     where x.clave_liberacion = p_clave_idempotencia and x.servicio_id = v_servicio;
    if s.id is not null then
      return app.salida_unidad_json(s) || jsonb_build_object('estancia_id', s.estancia_id, 'repetida', true);
    end if;
  end if;
  e := app.censo_tomar_estancia(p_estancia);
  select * into s from public.salidas_de_unidad x
   where x.estancia_id = e.id and x.servicio_id = v_servicio and x.cierre is null for update;
  if s.id is null then
    raise exception 'No está fuera de la unidad: su cama no se libera desde aquí' using errcode = 'P0001';
  end if;
  if e.cama_ajena or e.cama is null then
    raise exception 'No tiene cama apartada: ya está sin cama' using errcode = 'P0001';
  end if;
  if s.cama_liberada_en is not null then
    raise exception 'Su cama ya se liberó una vez en esta salida; para dejarlo sin cama usa «Cambiar de cama»'
      using errcode = 'P0001';
  end if;
  v_cama := e.cama;
  update public.salidas_de_unidad
     set cama_liberada = v_cama, cama_liberada_en = now(), cama_liberada_por = app.personal_actual(),
         clave_liberacion = p_clave_idempotencia
   where id = s.id
  returning * into s;
  update public.estancias set cama = null where id = e.id;
  return app.salida_unidad_json(s) || jsonb_build_object('estancia_id', e.id, 'repetida', false);
end $$;

-- Deshace la liberación (10 minutos, quien la liberó o el jefe): le devuelve su cama si sigue libre
-- y él sigue fuera y sin cama.
create or replace function app.fn_deshacer_liberar_cama(p_salida uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_estancia uuid;
  e public.estancias;
  s public.salidas_de_unidad;
begin
  select x.estancia_id into v_estancia from public.salidas_de_unidad x
   where x.id = p_salida and x.servicio_id = v_servicio;
  if v_estancia is null then
    raise exception 'Salida de la unidad no encontrada' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(v_estancia);
  select * into s from public.salidas_de_unidad where id = p_salida for update;
  if s.cama_liberada_en is null then
    return app.salida_unidad_json(s) || jsonb_build_object('estancia_id', e.id, 'cama', e.cama, 'repetido', true);
  end if;
  if s.cierre is not null then
    raise exception 'Ya no está fuera: su cama no se devuelve desde aquí' using errcode = 'P0001';
  end if;
  if s.cama_liberada_por is distinct from app.personal_actual() and not app.es_jefe() then
    raise exception 'Solo quien la liberó (o el jefe) puede deshacerlo' using errcode = '42501';
  end if;
  if s.cama_liberada_en < now() - interval '10 minutes' then
    raise exception 'Ya pasó el tiempo para deshacer; asígnale cama al regresar' using errcode = 'P0001';
  end if;
  if e.cama is not null or e.cama_ajena then
    raise exception 'Ya tiene otra cama; no se le devuelve la %', s.cama_liberada using errcode = 'P0001';
  end if;
  e := app.salida_tomar_cama(e, s.cama_liberada, 'No se puede devolver.');
  update public.salidas_de_unidad
     set cama_liberada = null, cama_liberada_en = null, cama_liberada_por = null, clave_liberacion = null
   where id = s.id
  returning * into s;
  return app.salida_unidad_json(s) || jsonb_build_object('estancia_id', e.id, 'cama', e.cama, 'repetido', false);
end $$;

-- Regresó. p_regreso_en nulo = ahora. Idempotente por clave. Si su cama se liberó y no tiene otra,
-- pide cama: p_cama (validada por la regla de cama única) o p_en_espera = queda en espera de cama.
drop function app.fn_regreso_a_unidad(uuid, timestamptz, uuid);
create function app.fn_regreso_a_unidad(p_estancia uuid, p_regreso_en timestamptz default null,
                                        p_clave_idempotencia uuid default null, p_cama text default null,
                                        p_en_espera boolean default false)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_regreso timestamptz := coalesce(p_regreso_en, now());
  v_cama text := upper(left(nullif(trim(p_cama), ''), 20));
  e public.estancias;
  s public.salidas_de_unidad;
begin
  if p_clave_idempotencia is not null then
    select * into s from public.salidas_de_unidad x
     where x.clave_regreso = p_clave_idempotencia and x.servicio_id = v_servicio;
    if s.id is not null then
      select * into e from public.estancias x where x.id = s.estancia_id and x.servicio_id = v_servicio;
      return app.salida_unidad_json(s) || jsonb_build_object('estancia_id', s.estancia_id, 'cama', e.cama,
                                                             'repetida', true);
    end if;
  end if;
  e := app.censo_tomar_estancia(p_estancia);
  select * into s from public.salidas_de_unidad x
   where x.estancia_id = e.id and x.servicio_id = v_servicio and x.cierre is null for update;
  if s.id is null then
    raise exception 'No está fuera de la unidad' using errcode = 'P0001';
  end if;
  if v_regreso > now() + interval '2 minutes' then
    raise exception 'La hora de regreso no puede ser después de ahora' using errcode = '22023';
  end if;
  if v_regreso < s.salio_en then
    raise exception 'La hora de regreso es antes de la salida (%)',
      to_char(s.salio_en at time zone app.zona_horaria_servicio(v_servicio), 'HH24:MI') using errcode = '22023';
  end if;
  if v_cama is not null and (e.cama is not null or e.cama_ajena) then
    raise exception 'Su cama % sigue apartada: regresa a ella', coalesce(e.cama, '') using errcode = '22023';
  end if;
  if s.cama_liberada_en is not null and e.cama is null and not e.cama_ajena
     and v_cama is null and not coalesce(p_en_espera, false) then
    raise exception 'Su cama % se liberó: indica a qué cama regresa o si queda en espera', s.cama_liberada
      using errcode = '22023', hint = 'pide_cama';
  end if;
  if v_cama is not null then
    e := app.salida_tomar_cama(e, v_cama, 'Elige otra cama.');
  end if;
  update public.salidas_de_unidad
     set cierre = 'regreso', cerrada_en = least(v_regreso, now()), cierre_registrado_en = now(),
         cerrada_por = app.personal_actual(), clave_regreso = p_clave_idempotencia, cama_al_regresar = v_cama
   where id = s.id
  returning * into s;
  return app.salida_unidad_json(s) || jsonb_build_object('estancia_id', e.id, 'cama', e.cama, 'repetida', false);
end $$;

-- Deshacer en su plazo (10 minutos, quien lo hizo o el jefe). p_que: 'salida' (no ocurrió: si su
-- cama se liberó se le devuelve, si sigue libre) o 'regreso' (sigue fuera; si al regresar tomó cama
-- porque la suya se había liberado, la vuelve a dejar libre). Repetir no hace nada.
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
      return app.salida_unidad_json(s) || jsonb_build_object('estancia_id', e.id, 'cama', e.cama, 'repetido', true);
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
    if s.cama_liberada_en is not null and e.cama is null and not e.cama_ajena then
      e := app.salida_tomar_cama(e, s.cama_liberada,
                                 'No se puede deshacer la salida: registra «Regresó» y elige cama.');
    end if;
    update public.salidas_de_unidad
       set cierre = 'deshecho', cerrada_en = greatest(now(), salio_en), cierre_registrado_en = now(),
           cerrada_por = app.personal_actual()
     where id = s.id
    returning * into s;
  else
    if s.cierre is null then
      return app.salida_unidad_json(s) || jsonb_build_object('estancia_id', e.id, 'cama', e.cama, 'repetido', true);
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
    if exists (select from public.salidas_de_unidad x
                where x.estancia_id = e.id and x.servicio_id = v_servicio and x.cierre is null) then
      raise exception 'Hubo otra salida después; deshaz primero la más reciente' using errcode = 'P0001';
    end if;
    if s.cama_al_regresar is not null then
      if e.cama is distinct from s.cama_al_regresar or e.cama_ajena then
        raise exception 'Cambió de cama después de regresar; deshaz primero ese cambio' using errcode = 'P0001';
      end if;
      -- Sigue fuera y sin cama: la que tomó al regresar vuelve a quedar libre.
      update public.estancias set cama = null where id = e.id returning * into e;
    end if;
    update public.salidas_de_unidad
       set cierre = null, cerrada_en = null, cierre_registrado_en = null, cerrada_por = null, clave_regreso = null,
           cama_al_regresar = null
     where id = s.id
    returning * into s;
  end if;
  return app.salida_unidad_json(s) || jsonb_build_object('estancia_id', e.id, 'cama', e.cama, 'repetido', false);
end $$;

-- ── Privilegios ────────────────────────────────────────────────────────────────
revoke all on function app.fuera_sin_cama(public.estancias) from public;
-- Como app.ocupacion_servicio, que la llama (authenticated y service_role).
grant execute on function app.fuera_sin_cama(public.estancias) to authenticated, service_role;
revoke all on function app.fn_sale_de_unidad(uuid, text, public.motivo_salida_unidad, text, timestamptz, uuid, boolean)
  from public;
grant execute on function app.fn_sale_de_unidad(uuid, text, public.motivo_salida_unidad, text, timestamptz, uuid, boolean)
  to authenticated;
revoke all on function app.fn_liberar_cama_fuera(uuid, uuid) from public;
grant execute on function app.fn_liberar_cama_fuera(uuid, uuid) to authenticated;
revoke all on function app.fn_deshacer_liberar_cama(uuid) from public;
grant execute on function app.fn_deshacer_liberar_cama(uuid) to authenticated;
revoke all on function app.fn_regreso_a_unidad(uuid, timestamptz, uuid, text, boolean) from public;
grant execute on function app.fn_regreso_a_unidad(uuid, timestamptz, uuid, text, boolean) to authenticated;
revoke all on function app.fn_deshacer_salida_unidad(uuid, text) from public;
grant execute on function app.fn_deshacer_salida_unidad(uuid, text) to authenticated;
