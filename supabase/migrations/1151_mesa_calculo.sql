-- 1151 · Mesa de la colegiada (P0): el cálculo (mesa-decisiones.md §4). Todo interno (sin grant):
-- lo llaman las funciones de la mesa (1152–1156) con la unidad que ya tomaron de la sesión.
-- Espejo exacto en TypeScript: src/lib/dominio/quirofano/mesa/{horario,cadena,suma,extra}.ts.
--
-- Unidades: minutos desde las 00:00 del día quirúrgico (fecha); ≥ 1440 es del día siguiente.
--  · app.mesa_jornada(fecha): sábado y domingo «acumulada»; los festivos NO cambian la jornada.
--  · app.mesa_horario(unidad, sala, fecha, turno): el de la sala si tiene horario propio, si no el
--    del hospital, si no el de fábrica; normalizado (P, F, S, L).
--  · app.mesa_turno_abierto(…): ¿abre la sala ese día y turno?, ¿solo un servicio?, ¿qué lista?
--  · app.mesa_filas_turno(…): lo vivo del turno (programaciones con espacio + bloqueos).
--  · app.mesa_horas(…, nueva): la cadena de horas (§4.2), fin de la cadena, lo que queda y el extra.
--  · app.mesa_recalcular(…): reescribe inicio/fin de lo que no tiene hora fija con la cadena.
--  · app.mesa_protocolo(unidad, ref_tipo, ref_id): requisitos (§6).
--  · app.mesa_sesion(): quién es la sesión en la mesa (rol moderador | jefe | apoyo | lector).
--  · app.mesa_crear_programacion(…): crea la programación (Argus de Piso o externa, o pendiente de
--    la colegiada) con los mismos efectos de siempre en Piso, sin app.colegiada_lugar.
--  · app.mesa_registrar(…), app.mesa_avisar_moderadores(…).

-- ── 1. Jornada y horario ───────────────────────────────────────────────────────
create or replace function app.mesa_jornada(p_fecha date) returns public.jornada_quirofano
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select case when extract(isodow from p_fecha) >= 6 then 'acumulada' else 'entre_semana' end::public.jornada_quirofano
$$;
revoke all on function app.mesa_jornada(date) from public, anon, authenticated, service_role;

-- Fábrica (igual en entre semana y acumulada). Espejo: HORARIO_DE_FABRICA (horario.ts).
create or replace function app.mesa_horarios_de_fabrica()
returns table (turno public.turno_quirurgico, papel_inicio time, papel_fin time, primera time,
               fin_aprovechable time, segundo_no_antes time)
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  values ('matutino'::public.turno_quirurgico, '07:30'::time, '14:00'::time, '08:00'::time, '13:30'::time, '10:00'::time),
         ('vespertino', '14:00', '20:30', '15:00', '20:30', '17:00'),
         ('nocturno', '20:30', '07:00', '21:00', '07:00', '23:00')
$$;
revoke all on function app.mesa_horarios_de_fabrica() from public, anon, authenticated, service_role;

-- Minutos de un time.
create or replace function app.mesa_min(p time) returns integer
language sql immutable strict set search_path = pg_catalog, pg_temp as $$
  select (extract(hour from p) * 60 + extract(minute from p))::integer
$$;
revoke all on function app.mesa_min(time) from public, anon, authenticated, service_role;

-- El horario que vale (sala propia > hospital > fábrica), normalizado:
--   P = primera; F = fin (si F <= P, +1440); S = 2.º no antes de (si S < P, +1440); L = F − P.
--   papel0/papel1: horario en papel (papel1 <= papel0, +1440).
create or replace function app.mesa_horario(p_unidad uuid, p_sala uuid, p_fecha date, p_turno public.turno_quirurgico)
returns table (papel0 integer, papel1 integer, p integer, f integer, s integer, l integer)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  h record;
  v_j public.jornada_quirofano := app.mesa_jornada(p_fecha);
begin
  select x.papel_inicio, x.papel_fin, x.primera, x.fin_aprovechable, x.segundo_no_antes into h
    from public.mesa_horarios x
   where x.unidad_id = p_unidad and x.anulado_en is null and x.jornada = v_j and x.turno = p_turno
     and (x.sala_id = p_sala or x.sala_id is null)
   order by x.sala_id nulls last
   limit 1;
  if h.primera is null then
    select x.papel_inicio, x.papel_fin, x.primera, x.fin_aprovechable, x.segundo_no_antes into h
      from app.mesa_horarios_de_fabrica() x where x.turno = p_turno;
  end if;
  p := app.mesa_min(h.primera);
  f := app.mesa_min(h.fin_aprovechable);
  if f <= p then f := f + 1440; end if;
  s := app.mesa_min(h.segundo_no_antes);
  if s < p then s := s + 1440; end if;
  l := f - p;
  papel0 := app.mesa_min(h.papel_inicio);
  papel1 := app.mesa_min(h.papel_fin);
  if papel1 <= papel0 then papel1 := papel1 + 1440; end if;
  return next;
end $$;
revoke all on function app.mesa_horario(uuid, uuid, date, public.turno_quirurgico) from public, anon, authenticated, service_role;

-- Validación de un horario al guardarlo (§4.1). Espejo: validarHorario (horario.ts). Nulo si vale.
create or replace function app.mesa_horario_invalido(p_papel_inicio time, p_papel_fin time, p_primera time,
                                                     p_fin time, p_segundo time) returns text
language plpgsql immutable set search_path = pg_catalog, public, pg_temp as $$
declare
  a0 integer := app.mesa_min(p_papel_inicio);
  a1 integer := app.mesa_min(p_papel_fin);
  vp integer := app.mesa_min(p_primera);
  vf integer := app.mesa_min(p_fin);
  vs integer := app.mesa_min(p_segundo);
begin
  if a0 is null or a1 is null or vp is null or vf is null or vs is null then
    return 'Faltan horas del turno';
  end if;
  if a0 = a1 then
    return 'El horario en papel no puede empezar y terminar a la misma hora';
  end if;
  if a1 < a0 then a1 := a1 + 1440; end if;
  if vp < a0 then vp := vp + 1440; end if;
  if vp >= a1 then
    return 'La primera cirugía debe quedar dentro del horario en papel';
  end if;
  if vf <= vp then vf := vf + 1440; end if;
  if vs < vp then vs := vs + 1440; end if;
  if not (vp < vs and vs < vf) then
    return 'El «2.º no antes de» va después de la primera cirugía y antes del fin aprovechable';
  end if;
  if vf - vp < 30 then
    return 'El turno debe aprovecharse al menos 30 minutos';
  end if;
  return null;
end $$;
revoke all on function app.mesa_horario_invalido(time, time, time, time, time) from public, anon, authenticated, service_role;

-- Reglas de la unidad: espacios por turno y umbral del extra.
create or replace function app.mesa_reglas(p_unidad uuid, out n integer, out umbral integer)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((select q.espacios_por_turno from public.quirofano_unidad q where q.unidad_id = p_unidad), 2)::integer,
         coalesce((select q.extra_si_sobran_min from public.quirofano_unidad q where q.unidad_id = p_unidad), 180)::integer
$$;
revoke all on function app.mesa_reglas(uuid) from public, anon, authenticated, service_role;

-- ── 2. ¿Dónde se puede apartar? (§4.6) ─────────────────────────────────────────
--   → {abierto, asignacion, solo_servicio_hospital_id, permitidos: uuid[] | null}
-- Abierto: el tramo de ese día y turno no es «sin turno» ni «cerrada». Un tramo de un servicio
-- (sala fija o semana tipo) es solo de ese servicio, salvo que la sala ofrezca sus huecos
-- (entonces lo usan también los demás que la sala admita). Sala de lista: sus servicios.
create or replace function app.mesa_turno_abierto(p_unidad uuid, p_sala uuid, p_fecha date,
                                                  p_turno public.turno_quirurgico) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  t record;
  s public.salas;
  v_lista uuid[];
begin
  select * into s from public.salas x where x.id = p_sala and x.unidad_id = p_unidad and x.quitada_en is null;
  if s.id is null then
    return jsonb_build_object('abierto', false, 'asignacion', 'sin_turno', 'solo_servicio_hospital_id', null,
                              'permitidos', null);
  end if;
  select * into t from app.tramos_de_la_unidad(p_unidad, p_fecha, p_fecha, p_sala) x where x.turno = p_turno;
  if s.admite = 'lista' then
    v_lista := array(select a.servicio_hospital_id from public.sala_servicios_permitidos a
                      where a.unidad_id = p_unidad and a.sala_id = p_sala and a.anulado_en is null
                      order by a.servicio_hospital_id);
  end if;
  return jsonb_build_object(
    'abierto', t.asignacion in ('servicio', 'colegiada'),
    'asignacion', t.asignacion,
    'solo_servicio_hospital_id', case when t.asignacion = 'servicio' and not t.ofrecido then t.servicio_hospital_id end,
    'permitidos', case
                    when t.asignacion = 'servicio' and not t.ofrecido then to_jsonb(array[t.servicio_hospital_id])
                    when v_lista is not null then
                      to_jsonb(case when t.asignacion = 'servicio' and not (t.servicio_hospital_id = any (v_lista))
                                    then v_lista || t.servicio_hospital_id else v_lista end)
                  end);
end $$;
revoke all on function app.mesa_turno_abierto(uuid, uuid, date, public.turno_quirurgico) from public, anon, authenticated, service_role;

-- ¿Ese servicio del hospital puede ocupar ese turno? Nulo si sí; si no, el porqué.
create or replace function app.mesa_no_permitido(p_abierto jsonb, p_servicio_hospital uuid) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case
    when not coalesce((p_abierto ->> 'abierto')::boolean, false) then
      case p_abierto ->> 'asignacion' when 'cerrada' then 'La sala está cerrada ese día'
                                      else 'La sala no opera en ese turno' end
    when p_abierto -> 'permitidos' is not null and jsonb_typeof(p_abierto -> 'permitidos') = 'array'
         and not (p_abierto -> 'permitidos' ? p_servicio_hospital::text) then
      case when p_abierto ->> 'solo_servicio_hospital_id' is not null then 'Ese turno es de otro servicio'
           else 'Esa sala no la usa ese servicio' end
  end
$$;
revoke all on function app.mesa_no_permitido(jsonb, uuid) from public, anon, authenticated, service_role;

-- ── 3. Lo vivo del turno y la cadena de horas (§4.2–§4.5) ──────────────────────
create or replace function app.mesa_minuto_de(p_unidad uuid, p_fecha date, p_instante timestamptz) returns integer
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select (extract(epoch from (p_instante at time zone app.zona_horaria_unidad(p_unidad)) - p_fecha::timestamp) / 60)::integer
$$;
revoke all on function app.mesa_minuto_de(uuid, date, timestamptz) from public, anon, authenticated, service_role;

create or replace function app.mesa_filas_turno(p_unidad uuid, p_sala uuid, p_fecha date, p_turno public.turno_quirurgico,
                                                p_excluir uuid default null)
returns table (espacio smallint, duracion_min integer, turno_completo boolean, hora_fija boolean,
               inicio_min integer, fin_min integer, programacion_id uuid, es_bloqueo boolean)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select x.espacio, (extract(epoch from x.fin - x.inicio) / 60)::integer, x.turno_completo, x.hora_fija,
         app.mesa_minuto_de(p_unidad, p_fecha, x.inicio), app.mesa_minuto_de(p_unidad, p_fecha, x.fin), x.id, false
    from public.programaciones_quirofano x
   where x.unidad_id = p_unidad and x.sala_id = p_sala and x.fecha = p_fecha and x.turno = p_turno
     and x.liberada_en is null and x.espacio is not null
     and (p_excluir is null or x.id <> p_excluir)
  union all
  select b.espacio, b.duracion_min, b.turno_completo, false, null, null, b.programacion_id, true
    from public.mesa_bloqueos b
   where b.unidad_id = p_unidad and b.sala_id = p_sala and b.fecha = p_fecha and b.turno = p_turno
     and b.liberado_en is null
$$;
revoke all on function app.mesa_filas_turno(uuid, uuid, date, public.turno_quirurgico, uuid)
  from public, anon, authenticated, service_role;

-- La cadena. p_nueva (opcional): {espacio | completo: true, duracion_min, excluir (uuid), hora_fija?,
-- inicio_min?, fin_min?}: la que se quiere poner (y la que deja su lugar, si se mueve en el mismo
-- turno). → {filas: [{espacio, inicio_min, fin_min, programacion_id, es_bloqueo, nueva}],
--            fin_cadena, quedan, suma, extra_libre, extra_inicio, completo, ocupados: [espacios],
--            p, f, s, l, n, umbral, papel0, papel1}
create or replace function app.mesa_horas(p_unidad uuid, p_sala uuid, p_fecha date, p_turno public.turno_quirurgico,
                                          p_nueva jsonb default null) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  h record;
  r record;
  v_excluir uuid;
  v_filas jsonb := '[]'::jsonb;
  v_out jsonb := '[]'::jsonb;
  v_n integer;
  v_umbral integer;
  v_max integer := 0;
  v_suma integer := 0;
  v_fin integer;
  v_t integer;
  v_completo boolean := false;
  v_llenos boolean := true;
  v_extra integer;
  f jsonb;
  e integer;
begin
  select * into h from app.mesa_horario(p_unidad, p_sala, p_fecha, p_turno);
  select x.n, x.umbral into v_n, v_umbral from app.mesa_reglas(p_unidad) x;
  begin
    v_excluir := nullif(p_nueva ->> 'excluir', '')::uuid;
  exception when others then
    v_excluir := null;
  end;
  for r in select * from app.mesa_filas_turno(p_unidad, p_sala, p_fecha, p_turno, v_excluir) loop
    v_filas := v_filas || jsonb_build_object('espacio', r.espacio, 'dur', r.duracion_min, 'completo', r.turno_completo,
                                             'fija', r.hora_fija, 'ini', r.inicio_min, 'fin', r.fin_min,
                                             'programacion_id', r.programacion_id, 'es_bloqueo', r.es_bloqueo,
                                             'nueva', false);
  end loop;
  if p_nueva is not null and coalesce((p_nueva ->> 'duracion_min')::integer, 0) > 0 then
    v_filas := v_filas || jsonb_build_object(
      'espacio', case when coalesce((p_nueva ->> 'completo')::boolean, false) then 1 else (p_nueva ->> 'espacio')::integer end,
      'dur', (p_nueva ->> 'duracion_min')::integer,
      'completo', coalesce((p_nueva ->> 'completo')::boolean, false),
      'fija', coalesce((p_nueva ->> 'hora_fija')::boolean, false),
      'ini', (p_nueva ->> 'inicio_min')::integer, 'fin', (p_nueva ->> 'fin_min')::integer,
      'programacion_id', p_nueva -> 'programacion_id', 'es_bloqueo', false, 'nueva', true);
  end if;
  select coalesce(max((x ->> 'espacio')::integer), 0), coalesce(sum((x ->> 'dur')::integer), 0),
         coalesce(bool_or((x ->> 'completo')::boolean), false)
    into v_max, v_suma, v_completo
    from jsonb_array_elements(v_filas) x;
  v_t := h.p;
  if v_completo then
    -- El turno completo empieza a la primera; lo demás (no debería haber) le sigue.
    for f in select x from jsonb_array_elements(v_filas) x order by (x ->> 'completo')::boolean desc, (x ->> 'espacio')::integer loop
      if (f ->> 'fija')::boolean and f ->> 'ini' is not null then
        v_out := v_out || (f || jsonb_build_object('inicio_min', (f ->> 'ini')::integer, 'fin_min', (f ->> 'fin')::integer));
        v_t := greatest(v_t, (f ->> 'fin')::integer);
      else
        v_out := v_out || (f || jsonb_build_object('inicio_min', v_t, 'fin_min', v_t + (f ->> 'dur')::integer));
        v_t := v_t + (f ->> 'dur')::integer;
      end if;
    end loop;
  else
    for e in 1 .. greatest(v_n, v_max) loop
      select x into f from jsonb_array_elements(v_filas) x where (x ->> 'espacio')::integer = e
       order by (x ->> 'nueva')::boolean desc limit 1;
      if f is null then
        if e = 1 then
          v_t := greatest(v_t, h.s);
        end if;
        continue;
      end if;
      if (f ->> 'fija')::boolean and f ->> 'ini' is not null then
        v_out := v_out || (f || jsonb_build_object('inicio_min', (f ->> 'ini')::integer, 'fin_min', (f ->> 'fin')::integer));
        v_t := (f ->> 'fin')::integer;
      else
        v_out := v_out || (f || jsonb_build_object('inicio_min', v_t, 'fin_min', v_t + (f ->> 'dur')::integer));
        v_t := v_t + (f ->> 'dur')::integer;
      end if;
    end loop;
  end if;
  select coalesce(max((x ->> 'fin_min')::integer), h.p) into v_fin from jsonb_array_elements(v_out) x;
  -- Espacio extra (§4.4): los N base llenos, sin turno completo, y sobra MÁS del umbral.
  if v_completo then
    v_llenos := false;
  else
    for e in 1 .. v_n loop
      if not exists (select from jsonb_array_elements(v_filas) x where (x ->> 'espacio')::integer = e) then
        v_llenos := false;
      end if;
    end loop;
  end if;
  if v_llenos and h.l - v_suma > v_umbral and v_max < 24 then
    v_extra := v_max + 1;
  end if;
  return jsonb_build_object(
    'filas', (select coalesce(jsonb_agg(jsonb_build_object('espacio', (x ->> 'espacio')::integer,
                                                           'inicio_min', (x ->> 'inicio_min')::integer,
                                                           'fin_min', (x ->> 'fin_min')::integer,
                                                           'duracion_min', (x ->> 'dur')::integer,
                                                           'programacion_id', x -> 'programacion_id',
                                                           'es_bloqueo', (x ->> 'es_bloqueo')::boolean,
                                                           'hora_fija', (x ->> 'fija')::boolean,
                                                           'completo', (x ->> 'completo')::boolean,
                                                           'nueva', (x ->> 'nueva')::boolean)
                                        order by (x ->> 'espacio')::integer), '[]'::jsonb)
                from jsonb_array_elements(v_out) x),
    'fin_cadena', v_fin, 'suma', v_suma, 'quedan', greatest(0, h.l - v_suma),
    'extra_libre', v_extra, 'extra_inicio', case when v_extra is not null then v_t end,
    'completo', v_completo,
    'ocupados', (select coalesce(jsonb_agg(distinct (x ->> 'espacio')::integer), '[]'::jsonb) from jsonb_array_elements(v_filas) x),
    'p', h.p, 'f', h.f, 's', h.s, 'l', h.l, 'n', v_n, 'umbral', v_umbral, 'papel0', h.papel0, 'papel1', h.papel1);
end $$;
revoke all on function app.mesa_horas(uuid, uuid, date, public.turno_quirurgico, jsonb) from public, anon, authenticated, service_role;

-- «HH:MM» de un minuto del día quirúrgico (≥ 1440: del día siguiente).
create or replace function app.mesa_hhmm(p_min integer) returns text
language sql immutable strict set search_path = pg_catalog, pg_temp as $$
  select lpad(((p_min % 1440) / 60)::text, 2, '0') || ':' || lpad((p_min % 60)::text, 2, '0')
$$;
revoke all on function app.mesa_hhmm(integer) from public, anon, authenticated, service_role;

-- ── 4. Escribir: diferir la regla de oro, recalcular y confirmar ───────────────
-- Las funciones de la mesa escriben con la regla de oro diferida y la marca app.mesa_escribe (para
-- que el disparador de «Mi servicio» no les cambie el espacio); al terminar, la regla vuelve a
-- inmediata: si algo quedó encimado (un forzado que invade el turno siguiente), falla todo.
create or replace function app.mesa_diferir() returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  set constraints public.programaciones_sin_traslape deferred;
  perform set_config('app.mesa_escribe', '1', true);
end $$;
revoke all on function app.mesa_diferir() from public, anon, authenticated, service_role;

create or replace function app.mesa_terminar() returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform set_config('app.mesa_escribe', '', true);
  begin
    set constraints public.programaciones_sin_traslape immediate;
  exception when exclusion_violation then
    raise exception 'Se encimaría con otra cirugía de la sala (la del turno siguiente)'
      using errcode = 'P0001', hint = 'encimada';
  end;
end $$;
revoke all on function app.mesa_terminar() from public, anon, authenticated, service_role;

-- Reescribe inicio/fin de lo que no tiene hora fija según la cadena; anota «recorrida» en el
-- historial de lo que cambió de hora. Llamar entre app.mesa_diferir() y app.mesa_terminar().
create or replace function app.mesa_recalcular(p_unidad uuid, p_sala uuid, p_fecha date, p_turno public.turno_quirurgico,
                                               p_quien uuid default null, p_lote uuid default null) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  h jsonb;
  f jsonb;
  antes public.programaciones_quirofano;
  p public.programaciones_quirofano;
  v_ini timestamptz;
  v_fin timestamptz;
  n integer := 0;
begin
  if p_turno is null then
    return 0;
  end if;
  h := app.mesa_horas(p_unidad, p_sala, p_fecha, p_turno, null);
  for f in select x from jsonb_array_elements(h -> 'filas') x
            where not (x ->> 'es_bloqueo')::boolean and not (x ->> 'hora_fija')::boolean loop
    v_ini := app.instante_en_unidad(p_unidad, p_fecha, (f ->> 'inicio_min')::integer);
    v_fin := app.instante_en_unidad(p_unidad, p_fecha, (f ->> 'fin_min')::integer);
    select * into antes from public.programaciones_quirofano x
     where x.id = (f ->> 'programacion_id')::uuid and x.unidad_id = p_unidad;
    if antes.id is null or (antes.inicio = v_ini and antes.fin = v_fin) then
      continue;
    end if;
    update public.programaciones_quirofano set inicio = v_ini, fin = v_fin
     where id = antes.id and unidad_id = p_unidad
    returning * into p;
    insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues, lote, por)
    values (p_unidad, p.servicio_id, p.id, 'recorrida', app.programacion_foto(antes), app.programacion_foto(p),
            coalesce(p_lote, gen_random_uuid()), p_quien);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function app.mesa_recalcular(uuid, uuid, date, public.turno_quirurgico, uuid, uuid)
  from public, anon, authenticated, service_role;

-- Candado del turno (el mismo de «Mi servicio»: sala y día), en orden para no trabarse.
create or replace function app.mesa_bloquear_turno(p_sala uuid, p_fecha date, p_sala2 uuid default null,
                                                   p_fecha2 date default null) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app.quirofano_candados(array(select distinct x from unnest(array[p_sala || '/' || p_fecha,
                                                                         p_sala2 || '/' || p_fecha2]) x
                                         where x is not null order by 1));
end $$;
revoke all on function app.mesa_bloquear_turno(uuid, date, uuid, date) from public, anon, authenticated, service_role;

-- ── 5. Requisitos (§6) ─────────────────────────────────────────────────────────
-- → {completo, falta[], vpo, vpa, labs, editable, donadores, material, servicio_hospital_id, servicio_id,
--    duracion_min, existe}
-- Bloquean: preoperatoria, anestesia y laboratorios (Piso: el juicio de Piso; externa: vigencias de
-- la solicitud; pendientes: palomitas de la mesa). Donación y material no bloquean.
create or replace function app.mesa_protocolo(p_unidad uuid, p_ref_tipo text, p_ref_id uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  d public.mesa_cirugia_datos;
  x public.colegiada_pendientes;
  c public.cirugias;
  e public.estancias;
  se public.solicitudes_externa;
  cfg record;
  j jsonb;
  m jsonb;
  v_hoy date := app.hoy_de_la_unidad(p_unidad);
  v_vpo boolean;
  v_vpa boolean;
  v_labs boolean;
  v_falta text[] := '{}';
  v_material text := 'no_requiere';
  v_sh uuid;
  v_serv uuid;
  v_dur integer;
  v_estado text;
begin
  if p_ref_tipo = 'cirugia' then
    select * into c from public.cirugias y where y.id = p_ref_id and y.unidad_id = p_unidad;
    if c.id is not null and c.estancia_id is not null then
      p_ref_tipo := 'estancia';
      p_ref_id := c.estancia_id;
    end if;
  end if;
  select * into d from public.mesa_cirugia_datos y
   where y.unidad_id = p_unidad and y.ref_tipo = p_ref_tipo and y.ref_id = p_ref_id;
  if p_ref_tipo = 'pendiente' then
    select * into x from public.colegiada_pendientes y where y.id = p_ref_id and y.unidad_id = p_unidad;
    if x.id is null then
      return jsonb_build_object('existe', false);
    end if;
    v_vpo := coalesce(d.vpo, false);
    v_vpa := coalesce(d.vpa, false);
    v_labs := coalesce(d.labs, false);
    v_sh := x.servicio_hospital_id;
    v_serv := x.servicio_id;
    v_dur := coalesce(d.duracion_min, x.duracion_min);
    v_estado := x.estado;
    if x.requiere_material then
      v_material := coalesce((select case when bool_and(m2.estado = 'confirmado') then 'confirmado' else 'sin_confirmar' end
                                from public.solicitudes_material m2
                                join public.programaciones_quirofano pq on pq.cirugia_otro_id = m2.cirugia_otro_id
                                 and pq.unidad_id = m2.unidad_id
                               where pq.id = x.programacion_id and m2.unidad_id = p_unidad and m2.anulada_en is null),
                             'sin_confirmar');
    end if;
  elsif p_ref_tipo = 'estancia' then
    select * into e from public.estancias y where y.id = p_ref_id and y.unidad_id = p_unidad;
    if e.id is null then
      return jsonb_build_object('existe', false);
    end if;
    v_serv := e.servicio_id;
    v_sh := (select h.id from public.servicios_hospital h
              where h.unidad_id = p_unidad and h.servicio_argus_id = e.servicio_id and h.quitado_en is null);
    v_dur := d.duracion_min;
    if exists (select from public.cirugias y where y.estancia_id = e.id and y.servicio_id = e.servicio_id
                                              and y.estado = 'programada') then
      v_estado := 'programada';
      v_vpo := true; v_vpa := true; v_labs := true;
    else
      v_estado := 'pendiente';
      j := app.protocolo_juicio(e, app.semaforo_prequirurgico(e));
      v_vpo := e.estado = 'listo_para_programar' and coalesce((j ->> 'listo')::boolean, false)
               and not (j ? 'sin_protocolo_completo') and not (j ? 'labs_alterados');
      v_vpa := v_vpo;
      v_labs := v_vpo;
      if not v_vpo then
        v_falta := v_falta || coalesce(array(select y ->> 'texto' from jsonb_array_elements(coalesce(j -> 'motivos', '[]')) y),
                                       '{}');
        if j ? 'sin_protocolo_completo' then
          v_falta := v_falta || 'Marcado «Sin protocolo completo» en Piso'::text;
        end if;
        if j ? 'labs_alterados' then
          v_falta := v_falta || 'Laboratorios alterados en Piso'::text;
        end if;
        if cardinality(v_falta) = 0 then
          v_falta := array['Protocolo de Piso incompleto'];
        end if;
      end if;
    end if;
    m := app.material_de_estancia(e);
    if coalesce((m ->> 'requiere')::boolean, false) then
      if not coalesce((m ->> 'solicitado')::boolean, false) then
        v_falta := v_falta || 'Falta pedir el material'::text;
        v_vpo := false;
      end if;
      v_material := case when m ->> 'estado' = 'confirmado' then 'confirmado' else 'sin_confirmar' end;
    end if;
    return jsonb_build_object('existe', true, 'completo', cardinality(v_falta) = 0, 'falta', to_jsonb(v_falta),
                              'vpo', null, 'vpa', null, 'labs', null, 'editable', false,
                              'donadores', coalesce(d.donadores, 0), 'material', v_material,
                              'servicio_hospital_id', v_sh, 'servicio_id', v_serv, 'duracion_min', v_dur,
                              'estado', v_estado, 'datos_version', d.version);
  else
    -- Consulta externa: los tres puntos de la solicitud con las vigencias del servicio.
    if c.id is null then
      return jsonb_build_object('existe', false);
    end if;
    v_serv := c.servicio_id;
    v_sh := (select h.id from public.servicios_hospital h
              where h.unidad_id = p_unidad and h.servicio_argus_id = c.servicio_id and h.quitado_en is null);
    v_dur := d.duracion_min;
    v_estado := case when c.estado = 'en_cola' then 'pendiente' else c.estado::text end;
    select * into se from public.solicitudes_externa y
     where y.cirugia_id = c.id and y.servicio_id = c.servicio_id and y.retirada_en is null
     order by y.creado_en desc limit 1;
    select * into cfg from app.config_externa(c.servicio_id);
    v_vpo := se.vpo_fecha is not null and se.vpo_fecha <= v_hoy and app.vence_protocolo(se.vpo_fecha, cfg.vpo) > v_hoy;
    v_vpa := se.vpa_fecha is not null and se.vpa_fecha <= v_hoy and app.vence_protocolo(se.vpa_fecha, cfg.vpa) > v_hoy;
    v_labs := se.labs_fecha is not null and se.labs_fecha <= v_hoy
              and app.vence_protocolo(se.labs_fecha, cfg.laboratorios) > v_hoy;
    if c.requiere_material then
      v_material := coalesce((select case when m2.estado = 'confirmado' then 'confirmado' else 'sin_confirmar' end
                                from public.solicitudes_material m2
                               where m2.servicio_id = c.servicio_id and m2.cirugia_id = c.id and m2.anulada_en is null
                               limit 1), 'sin_confirmar');
      if not exists (select from public.solicitudes_material m2
                      where m2.servicio_id = c.servicio_id and m2.cirugia_id = c.id and m2.anulada_en is null) then
        v_falta := v_falta || 'Falta pedir el material'::text;
      end if;
    end if;
  end if;
  if not v_vpo then v_falta := array['Valoración preoperatoria'] || v_falta; end if;
  if not v_vpa then v_falta := v_falta || 'Valoración de anestesia'::text; end if;
  if not v_labs then v_falta := v_falta || 'Laboratorios'::text; end if;
  return jsonb_build_object('existe', true, 'completo', cardinality(v_falta) = 0, 'falta', to_jsonb(v_falta),
                            'vpo', v_vpo, 'vpa', v_vpa, 'labs', v_labs, 'editable', p_ref_tipo = 'pendiente',
                            'donadores', coalesce(d.donadores, 0), 'material', v_material,
                            'servicio_hospital_id', v_sh, 'servicio_id', v_serv, 'duracion_min', v_dur,
                            'estado', v_estado, 'datos_version', d.version);
end $$;
revoke all on function app.mesa_protocolo(uuid, text, uuid) from public, anon, authenticated, service_role;

-- ── 6. Quién es la sesión en la mesa ───────────────────────────────────────────
-- Quien ve la colegiada: su sesión de la colegiada; médicos de base y residentes (Quirófano sin
-- colegiada) también VEN la mesa, como lectores. Rol: moderador | jefe (jefe, suplente o médico
-- de la colegiada con servicio del hospital que opera) | apoyo (asistente de la colegiada) | lector.
create or replace function app.mesa_sesion()
returns table (unidad uuid, anfitrion uuid, personal_id uuid, rol text, moderador boolean,
               servicio_hospital uuid, servicio_argus uuid, grupo text)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  ses record;
begin
  if v_unidad is null then
    raise exception 'Sin acceso a Quirófano' using errcode = '42501';
  end if;
  if not app.ve_colegiada() then
    unidad := v_unidad;
    anfitrion := app.anfitrion_de(v_unidad);
    personal_id := app.personal_actual();
    servicio_hospital := app.servicio_hospital_propio();
    rol := 'lector';
    moderador := false;
    return next;
    return;
  end if;
  select * into ses from app.colegiada_sesion();
  unidad := ses.unidad;
  anfitrion := ses.anfitrion;
  personal_id := ses.personal_id;
  moderador := ses.moderador;
  grupo := ses.grupo;
  servicio_argus := ses.servicio_argus;
  if ses.grupo = 'colegiada_asistente' then
    servicio_hospital := app.colegiada_servicio_de_persona(ses.unidad, ses.personal_id);
  else
    servicio_hospital := ses.servicio_hospital;
  end if;
  rol := case
    when ses.moderador then 'moderador'
    when ses.grupo in ('jefe', 'suplente', 'colegiada_medico') and ses.servicio_hospital is not null then 'jefe'
    when ses.grupo = 'colegiada_asistente' then 'apoyo'
    else 'lector'
  end;
  return next;
end $$;
revoke all on function app.mesa_sesion() from public, anon, authenticated, service_role;

create or replace function app.mesa_rol() returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select s.rol from app.mesa_sesion() s
$$;
revoke all on function app.mesa_rol() from public, anon, authenticated, service_role;

-- ── 7. Registro y avisos ───────────────────────────────────────────────────────
create or replace function app.mesa_registrar(p_unidad uuid, p_ciclo uuid, p_tipo text, p_prog uuid, p_otra uuid,
                                              p_sh uuid, p_otro_sh uuid, p_texto text, p_por uuid,
                                              p_fecha date default null) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into public.mesa_registro (unidad_id, servicio_id, ciclo_id, tipo, programacion_id, otra_programacion_id,
                                    servicio_hospital_id, otro_servicio_hospital_id, fecha, texto, por)
  values (p_unidad, app.anfitrion_de(p_unidad), p_ciclo, p_tipo, p_prog, p_otra, p_sh, p_otro_sh,
          coalesce(p_fecha, (select x.fecha from public.programaciones_quirofano x where x.id = p_prog and x.unidad_id = p_unidad)),
          left(p_texto, 300), p_por);
end $$;
revoke all on function app.mesa_registrar(uuid, uuid, text, uuid, uuid, uuid, uuid, text, uuid, date)
  from public, anon, authenticated, service_role;

-- A cada moderador (en la bandeja de su servicio) y al anfitrión, dentro de la app.
create or replace function app.mesa_avisar_moderadores(p_unidad uuid, p_titulo text, p_cuerpo text, p_recurso uuid)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_anfitrion uuid := app.anfitrion_de(p_unidad);
begin
  insert into public.notificaciones (unidad_id, servicio_id, destinatario_id, tipo, severidad, titulo, cuerpo,
                                     recurso_tipo, recurso_id, clave_dedupe)
  values (p_unidad, v_anfitrion, null, 'mesa_por_autorizar', 'atencion', left(p_titulo, 200), left(p_cuerpo, 2000),
          'colegiada_solicitud', p_recurso, 'mesa_por_autorizar:' || p_recurso)
  on conflict (servicio_id, clave_dedupe) do nothing;
  insert into public.notificaciones (unidad_id, servicio_id, destinatario_id, tipo, severidad, titulo, cuerpo,
                                     recurso_tipo, recurso_id, clave_dedupe)
  select p_unidad, m.personal_servicio_id, m.personal_id, 'mesa_por_autorizar', 'atencion', left(p_titulo, 200),
         left(p_cuerpo, 2000), 'colegiada_solicitud', p_recurso, 'mesa_por_autorizar:' || p_recurso || ':' || m.personal_id
    from public.moderadores_colegiada m
   where m.unidad_id = p_unidad and m.servicio_id = v_anfitrion and m.anulado_en is null
  on conflict (servicio_id, clave_dedupe) do nothing;
end $$;
revoke all on function app.mesa_avisar_moderadores(uuid, text, text, uuid) from public, anon, authenticated, service_role;
