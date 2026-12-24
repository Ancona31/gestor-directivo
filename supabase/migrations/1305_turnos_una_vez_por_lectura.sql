-- 1305 · Mi servicio y la mesa: los turnos y su configuración se calculan una vez por lectura.
--
-- Nada cambia de lo que se ve ni de quién lo ve: mismas firmas, mismos permisos y el mismo JSON. Todo sale
-- de la versión vigente de cada función. Lo que se repetía en una sola llamada:
--   · los tramos de la sala: tres veces por turno en app.ms_semana y dos en app.mesa_semana, además de los de
--     la semana entera; y día por día en app.ms_mes y app.mesa_mes;
--   · el horario y las reglas de la unidad, en cada turno (app.mesa_horas);
--   · cada cirugía de «Mi servicio», armada dos veces (la primera se tiraba);
--   · en app.ms_mes, de quién es cada sala, en cada turno y en cada cirugía de cada día.
-- Cómo queda: cada función de siempre (app.mesa_horas, app.mesa_turno_abierto, app.mesa_turno_json,
-- app.ms_turno_json) busca sus datos y llama a la que hace la cuenta (las nuevas, de aquí abajo); las lecturas
-- de la semana y del mes buscan los datos una vez y llaman a esa misma cuenta. La regla está escrita una sola vez.
--
-- Varias unidades: la unidad y el servicio salen de la sesión (app.ms_sesion_json, app.mesa_sesion_json) en
-- las primeras líneas de cada lectura. Las funciones nuevas reciben la unidad de esas lecturas, filtran por
-- ella en cada búsqueda y no se conceden a nadie.

-- ── 1. La configuración de los turnos: reglas de la unidad y horario de cada sala, jornada y turno ───
-- p_salas nulo: todas. {n, umbral, horarios: {sala: {jornada: {turno: horario}}}}.
create or replace function app.mesa_config_turnos(p_unidad uuid, p_salas uuid[] default null) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  return (
    select jsonb_build_object('n', r.n, 'umbral', r.umbral, 'horarios', coalesce((
             select jsonb_object_agg(z.sala_id, z.j)
               from (select y.sala_id, jsonb_object_agg(y.jornada, y.t) as j
                       from (select s.id as sala_id, app.mesa_jornada(d.dia) as jornada, jsonb_object_agg(t.turno, to_jsonb(h)) as t
                               from public.salas s
                              -- Un día de cada jornada: el horario depende de ella, no de la fecha.
                              cross join (values (date '2024-01-01'), (date '2024-01-06')) d (dia)
                              cross join unnest(enum_range(null::public.turno_quirurgico)) t (turno)
                              cross join lateral app.mesa_horario(p_unidad, s.id, d.dia, t.turno) h
                              where s.unidad_id = p_unidad and s.quitada_en is null and (p_salas is null or s.id = any (p_salas))
                              group by s.id, d.dia) y
                      group by y.sala_id) z), '{}'::jsonb))
      from app.mesa_reglas(p_unidad) r);
end
$$;

-- ── 2. Las horas del turno, con su configuración ya leída ─────────────────────────────────────────
-- p_horario: la fila de app.mesa_horario; el cuerpo es el de 1234.
create or replace function app.mesa_horas_con(p_unidad uuid, p_sala uuid, p_fecha date, p_turno public.turno_quirurgico, p_nueva jsonb,
                                               p_horario jsonb, p_n integer, p_umbral integer) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  h record;
  r record;
  v_excluir uuid;
  v_filas jsonb := '[]'::jsonb;
  v_out jsonb := '[]'::jsonb;
  v_n integer := p_n;
  v_umbral integer := p_umbral;
  v_max integer := 0;
  v_suma integer := 0;
  v_fin integer;
  v_t integer;
  v_completo boolean := false;
  v_llenos boolean := true;
  v_extra integer;
  v_lleno boolean;
  v_quedan integer;
  v_libres integer := 0;
  f jsonb;
  e integer;
begin
  select * into h from jsonb_to_record(p_horario) x (papel0 integer, papel1 integer, p integer, f integer, s integer, l integer);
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
  -- Turno vacío: lo mismo que saldría de las cuentas de abajo.
  if v_filas = '[]'::jsonb and v_n >= 1 then
    return jsonb_build_object(
      'filas', '[]'::jsonb, 'fin_cadena', h.p, 'suma', 0, 'quedan', greatest(0, h.l), 'extra_libre', null, 'extra_inicio', null,
      'completo', false, 'lleno', false, 'libres', case when h.l > 0 then v_n else 0 end, 'ocupados', '[]'::jsonb,
      'p', h.p, 'f', h.f, 's', h.s, 'l', h.l, 'n', v_n, 'umbral', v_umbral, 'papel0', h.papel0, 'papel1', h.papel1);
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
  -- 1234 · LA regla del turno lleno (una sola, para Mi servicio y la colegiada).
  v_quedan := greatest(0, h.l - v_suma);
  v_lleno := v_completo or (jsonb_array_length(v_filas) = 1 and not (v_filas -> 0 ->> 'es_bloqueo')::boolean
                            and (v_filas -> 0 ->> 'dur')::integer >= h.l);
  if not v_lleno and v_quedan > 0 then
    v_libres := (select count(*) from generate_series(1, v_n) y
                  where not exists (select from jsonb_array_elements(v_filas) x where (x ->> 'espacio')::integer = y))
                + case when v_extra is not null then 1 else 0 end;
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
    'fin_cadena', v_fin, 'suma', v_suma, 'quedan', v_quedan,
    'extra_libre', v_extra, 'extra_inicio', case when v_extra is not null then v_t end,
    'completo', v_completo, 'lleno', v_lleno, 'libres', v_libres,
    'ocupados', (select coalesce(jsonb_agg(distinct (x ->> 'espacio')::integer), '[]'::jsonb) from jsonb_array_elements(v_filas) x),
    'p', h.p, 'f', h.f, 's', h.s, 'l', h.l, 'n', v_n, 'umbral', v_umbral, 'papel0', h.papel0, 'papel1', h.papel1);
end
$$;

create or replace function app.mesa_horas(p_unidad uuid, p_sala uuid, p_fecha date, p_turno public.turno_quirurgico, p_nueva jsonb default null) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_horario jsonb;
  r record;
begin
  select to_jsonb(x) into v_horario from app.mesa_horario(p_unidad, p_sala, p_fecha, p_turno) x;
  select x.n, x.umbral into r from app.mesa_reglas(p_unidad) x;
  return app.mesa_horas_con(p_unidad, p_sala, p_fecha, p_turno, p_nueva, v_horario, r.n, r.umbral);
end
$$;

-- ── 3. Si el turno abre y para quién, con la sala, su dueña y su tramo ya leídos ─────────────────────
create or replace function app.mesa_abierto_con(p_unidad uuid, s public.salas, p_fecha date, p_turno public.turno_quirurgico,
                                                 p_asignacion public.asignacion_tramo, p_propia uuid, p_fase text) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  return jsonb_build_object(
    'abierto', p_asignacion in ('servicio', 'colegiada'),
    'asignacion', p_asignacion,
    'solo_servicio_hospital_id', p_propia,
    'permitidos', case when s.admite = 'lista' then
                    to_jsonb(array(select a.servicio_hospital_id from public.sala_servicios_permitidos a
                                    where a.unidad_id = p_unidad and a.sala_id = s.id and a.anulado_en is null
                                    order by a.servicio_hospital_id))
                  end,
    'propia', p_propia,
    'propia_abrev', (select h.abreviatura from public.servicios_hospital h where h.id = p_propia and h.unidad_id = p_unidad),
    'ofrece', p_propia is not null and s.ofrece_libres,
    'ofrecido_abierto', p_propia is not null and s.ofrece_libres and coalesce(p_fase in ('en_sesion', 'congelada', 'cerrada'), false),
    'fase', p_fase,
    'prestados', coalesce((select jsonb_agg(jsonb_build_object('espacio', r.espacio, 'completo', r.turno_completo,
                                                               'tomado', r.tomado_en is not null, 'id', r.id)
                                            order by r.espacio)
                             from public.mesa_prestamos r
                            where r.unidad_id = p_unidad and r.sala_id = s.id and r.fecha = p_fecha
                              and r.turno = p_turno and r.recuperado_en is null), '[]'::jsonb));
end
$$;

create or replace function app.mesa_turno_abierto(p_unidad uuid, p_sala uuid, p_fecha date, p_turno public.turno_quirurgico) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  t record;
  s public.salas;
  v_propia uuid;
  v_fase text;
begin
  select * into s from public.salas x where x.id = p_sala and x.unidad_id = p_unidad and x.quitada_en is null;
  if s.id is null then
    return jsonb_build_object('abierto', false, 'asignacion', 'sin_turno', 'solo_servicio_hospital_id', null,
                              'permitidos', null, 'propia', null, 'propia_abrev', null, 'ofrece', false,
                              'ofrecido_abierto', false, 'fase', null, 'prestados', '[]'::jsonb);
  end if;
  select * into t from app.tramos_de_la_unidad(p_unidad, p_fecha, p_fecha, p_sala) x where x.turno = p_turno;
  v_propia := app.sala_propia_de(p_unidad, p_sala);
  if v_propia is not null and s.ofrece_libres then
    v_fase := coalesce(app.colegiada_regla_carga(p_unidad, p_fecha, true) ->> 'fase', 'por_abrir');
  end if;
  return app.mesa_abierto_con(p_unidad, s, p_fecha, p_turno, t.asignacion, v_propia, v_fase);
end
$$;

-- ── 4. Todo lo de cada turno del periodo, leído una vez ──────────────────────────────────────────────
-- En el orden de app.tramos_de_la_unidad. p_salas nulo: todas. `abierto` es app.mesa_turno_abierto y `horas`,
-- app.mesa_horas, de ese turno.
create or replace function app.mesa_turnos_de(p_unidad uuid, p_desde date, p_hasta date, p_salas uuid[] default null) returns table (sala_id uuid, fecha date, turno public.turno_quirurgico, abierto jsonb, horas jsonb)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_config jsonb := app.mesa_config_turnos(p_unidad, p_salas);
  v_salas jsonb;
  v_fases jsonb;
begin
  -- La dueña de cada sala, y la fase de cada día si alguna ofrece lo suyo a la colegiada.
  select coalesce(jsonb_object_agg(s.id, app.sala_propia_de(p_unidad, s.id)), '{}'::jsonb) into v_salas
    from public.salas s
   where s.unidad_id = p_unidad and s.quitada_en is null and (p_salas is null or s.id = any (p_salas));
  if exists (select from public.salas s where s.unidad_id = p_unidad and s.ofrece_libres and v_salas ->> s.id::text is not null) then
    select jsonb_object_agg(d::date::text, coalesce(app.colegiada_regla_carga(p_unidad, d::date, true) ->> 'fase', 'por_abrir')) into v_fases
      from generate_series(p_desde, p_hasta, interval '1 day') d;
  end if;
  return query
  select t.sala_id, t.fecha, t.turno,
         app.mesa_abierto_con(p_unidad, s, t.fecha, t.turno, t.asignacion, (v_salas ->> s.id::text)::uuid,
                              case when s.ofrece_libres and v_salas ->> s.id::text is not null then v_fases ->> t.fecha::text end),
         app.mesa_horas_con(p_unidad, t.sala_id, t.fecha, t.turno, null,
                            v_config -> 'horarios' -> t.sala_id::text -> app.mesa_jornada(t.fecha)::text -> t.turno::text,
                            (v_config ->> 'n')::integer, (v_config ->> 'umbral')::integer)
    from app.tramos_de_la_unidad(p_unidad, p_desde, p_hasta) with ordinality
           t (sala_id, fecha, turno, asignacion, servicio_hospital_id, ofrecido, excepcion_id, orden)
    join public.salas s on s.id = t.sala_id and s.unidad_id = p_unidad
   where p_salas is null or t.sala_id = any (p_salas)
   order by t.orden;
end
$$;

-- ── 5. El turno de la mesa, con lo suyo ya leído ─────────────────────────────────────────────────────
-- p_cirugias falso: cada cirugía trae solo su programacionId (quien llama la arma a su manera).
create or replace function app.mesa_turno_json_1155_con(s jsonb, p_sala uuid, p_fecha date, p_turno public.turno_quirurgico,
                                                         ab jsonb, h jsonb, p_cirugias boolean) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := (s ->> 'unidad')::uuid;
  v_esp jsonb := '[]'::jsonb;
  f jsonb;
  p public.programaciones_quirofano;
  e integer;
  v_max integer;
begin
  select coalesce(max(x::integer), 0) into v_max from jsonb_array_elements_text(h -> 'ocupados') x;
  if (h ->> 'lleno')::boolean then
    for f in select x from jsonb_array_elements(h -> 'filas') x loop
      select * into p from public.programaciones_quirofano y where y.id = (f ->> 'programacion_id')::uuid;
      v_esp := v_esp || jsonb_build_object('espacio', (f ->> 'espacio')::integer, 'extra', false,
                                           'cirugia', case when p_cirugias then app.mesa_cirugia_json(p, app.mesa_ve_nombre(s, p.servicio_hospital_id))
                                                           else jsonb_build_object('programacionId', p.id) end,
                                           'bloqueo', null, 'inicioMin', (f ->> 'inicio_min')::integer,
                                           'finMin', (f ->> 'fin_min')::integer);
    end loop;
  else
    for e in 1 .. greatest((h ->> 'n')::integer, v_max) loop
      select x into f from jsonb_array_elements(h -> 'filas') x where (x ->> 'espacio')::integer = e
       order by (x ->> 'es_bloqueo')::boolean limit 1;
      if f is null then
        -- 1234: sin tiempo por aprovechar no hay lugar que ofrecer (ni «+»).
        continue when (h ->> 'quedan')::integer = 0;
        v_esp := v_esp || jsonb_build_object('espacio', e, 'extra', e > (h ->> 'n')::integer, 'cirugia', null,
                                             'bloqueo', null, 'inicioMin', null, 'finMin', null);
      elsif (f ->> 'es_bloqueo')::boolean then
        v_esp := v_esp || jsonb_build_object('espacio', e, 'extra', e > (h ->> 'n')::integer, 'cirugia', null,
                                             'bloqueo', jsonb_build_object('programacionId', f ->> 'programacion_id',
                                                                           'duracionMin', (f ->> 'duracion_min')::integer),
                                             'inicioMin', (f ->> 'inicio_min')::integer, 'finMin', (f ->> 'fin_min')::integer);
      else
        select * into p from public.programaciones_quirofano y where y.id = (f ->> 'programacion_id')::uuid;
        v_esp := v_esp || jsonb_build_object('espacio', e, 'extra', e > (h ->> 'n')::integer,
                                             'cirugia', case when p_cirugias then app.mesa_cirugia_json(p, app.mesa_ve_nombre(s, p.servicio_hospital_id))
                                                           else jsonb_build_object('programacionId', p.id) end,
                                             'bloqueo', null, 'inicioMin', app.mesa_minuto_de(v_unidad, p_fecha, p.inicio),
                                             'finMin', app.mesa_minuto_de(v_unidad, p_fecha, p.fin));
      end if;
    end loop;
    if h ->> 'extra_libre' is not null then
      v_esp := v_esp || jsonb_build_object('espacio', (h ->> 'extra_libre')::integer, 'extra', true, 'cirugia', null,
                                           'bloqueo', null, 'inicioMin', (h ->> 'extra_inicio')::integer, 'finMin', null);
    end if;
  end if;
  return jsonb_build_object(
    'salaId', p_sala, 'fecha', p_fecha, 'turno', p_turno, 'jornada', app.mesa_jornada(p_fecha),
    'abierto', (ab ->> 'abierto')::boolean, 'soloServicioHospitalId', ab -> 'solo_servicio_hospital_id',
    'permitidos', ab -> 'permitidos',
    'horario', jsonb_build_object('papel0', (h ->> 'papel0')::integer, 'papel1', (h ->> 'papel1')::integer,
                                  'P', (h ->> 'p')::integer, 'F', (h ->> 'f')::integer, 'S', (h ->> 's')::integer,
                                  'L', (h ->> 'l')::integer),
    'espacios', v_esp, 'extraLibre', h -> 'extra_libre', 'turnoCompleto', (h ->> 'lleno')::boolean,
    'quedanMin', (h ->> 'quedan')::integer);
end
$$;

create or replace function app.mesa_turno_json_1155(s jsonb, p_sala uuid, p_fecha date, p_turno public.turno_quirurgico) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := (s ->> 'unidad')::uuid;
begin
  return app.mesa_turno_json_1155_con(s, p_sala, p_fecha, p_turno, app.mesa_turno_abierto(v_unidad, p_sala, p_fecha, p_turno),
                                      app.mesa_horas(v_unidad, p_sala, p_fecha, p_turno, null), true);
end
$$;

create or replace function app.mesa_turno_json_con(s jsonb, p_sala uuid, p_fecha date, p_turno public.turno_quirurgico,
                                                    ab jsonb, h jsonb, p_cirugias boolean) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := (s ->> 'unidad')::uuid;
  t jsonb := app.mesa_turno_json_1155_con(s, p_sala, p_fecha, p_turno, ab, h, p_cirugias);
  v_esp jsonb := '[]'::jsonb;
  e jsonb;
  k public.mesa_prestamos;
  v_reserva integer;
begin
  for e in select x from jsonb_array_elements(t -> 'espacios') x loop
    -- 1220: una «cirugía» sin programación (la fila del préstamo en un turno completo) no es cirugía.
    if jsonb_typeof(e -> 'cirugia') = 'object' and e -> 'cirugia' ->> 'programacionId' is null then
      e := e || jsonb_build_object('cirugia', null);
    end if;
    k := app.ms_prestamo_en(v_unidad, p_sala, p_fecha, p_turno, (e ->> 'espacio')::integer);
    if k.id is not null then
      v_reserva := case when k.tomado_en is null
                        then coalesce((e -> 'bloqueo' ->> 'duracionMin')::integer, app.ms_tiempo_sala(v_unidad)) end;
      e := e || jsonb_build_object('prestamo', jsonb_build_object('id', k.id, 'servicioHospitalId', k.servicio_hospital_id,
                                                                  'completo', k.turno_completo,
                                                                  'tomado', k.tomado_en is not null,
                                                                  'reservaMin', v_reserva));
      -- Un préstamo libre no es un bloqueo (es un «+» de la mesa que reserva su tiempo de sala).
      if k.tomado_en is null and (e -> 'bloqueo' ->> 'programacionId' = k.id::text
                                  or e -> 'bloqueo' ->> 'programacionId' is null) then
        e := e || jsonb_build_object('bloqueo', null);
      end if;
    else
      e := e || jsonb_build_object('prestamo', null);
    end if;
    v_esp := v_esp || e;
  end loop;
  return t || jsonb_build_object('espacios', v_esp, 'propiaDe', ab -> 'propia',
                                 'ofrecido', coalesce((ab ->> 'ofrece')::boolean, false),
                                 'ofrecidoAbierto', coalesce((ab ->> 'ofrecido_abierto')::boolean, false),
                                 'prestados', coalesce((select jsonb_agg(jsonb_build_object('espacio', (x ->> 'espacio')::integer,
                                                                                            'completo', (x ->> 'completo')::boolean,
                                                                                            'tomado', (x ->> 'tomado')::boolean))
                                                          from jsonb_array_elements(ab -> 'prestados') x), '[]'::jsonb));
end
$$;

create or replace function app.mesa_turno_json(s jsonb, p_sala uuid, p_fecha date, p_turno public.turno_quirurgico) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := (s ->> 'unidad')::uuid;
begin
  return app.mesa_turno_json_con(s, p_sala, p_fecha, p_turno, app.mesa_turno_abierto(v_unidad, p_sala, p_fecha, p_turno),
                                 app.mesa_horas(v_unidad, p_sala, p_fecha, p_turno, null), true);
end
$$;

-- ── 6. El turno de «Mi servicio», igual ──────────────────────────────────────────────────────────────
create or replace function app.ms_turno_json_con(s jsonb, p_sala uuid, p_fecha date, p_turno public.turno_quirurgico, ab jsonb, h jsonb) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := (s ->> 'unidad')::uuid;
  v_sh uuid := (s ->> 'sh')::uuid;
  t jsonb := app.mesa_turno_json_con(s, p_sala, p_fecha, p_turno, ab, h, false);
  v_esp jsonb := '[]'::jsonb;
  e jsonb;
  p public.programaciones_quirofano;
begin
  for e in select x from jsonb_array_elements(t -> 'espacios') x loop
    p := null;
    if e -> 'cirugia' ->> 'programacionId' is not null then
      select * into p from public.programaciones_quirofano x
       where x.id = (e -> 'cirugia' ->> 'programacionId')::uuid and x.unidad_id = v_unidad;
    end if;
    v_esp := v_esp || (e || jsonb_build_object(
      'cirugia', case when p.id is not null then app.ms_cirugia_json(p, p.servicio_hospital_id is not distinct from v_sh) end,
      'prestamo', case when e -> 'prestamo' is not null and e -> 'prestamo' <> 'null'::jsonb
                       then app.ms_prestamo_json(app.ms_prestamo_en(v_unidad, p_sala, p_fecha, p_turno, (e ->> 'espacio')::integer), v_sh)
                  end));
  end loop;
  return t || jsonb_build_object(
    'espacios', v_esp,
    'ofrece', coalesce((ab ->> 'ofrece')::boolean, false),
    'cerrado', ab ->> 'asignacion' = 'cerrada',
    -- Suspendidas y canceladas de hoy y días pasados, junto a su turno (no ocupan ni suman).
    'noRealizadas', coalesce((select jsonb_agg(app.ms_cirugia_json(x, true) order by x.inicio, x.id)
                                from public.programaciones_quirofano x
                               where x.unidad_id = v_unidad and x.sala_id = p_sala and x.fecha = p_fecha
                                 and x.turno = p_turno and x.servicio_id = (s ->> 'servicio')::uuid
                                 and x.cirugia_id is not null and x.liberada_motivo in ('suspendida', 'cancelada')
                                 and x.fecha <= app.hoy_de_la_unidad(v_unidad)), '[]'::jsonb));
end
$$;

create or replace function app.ms_turno_json(s jsonb, p_sala uuid, p_fecha date, p_turno public.turno_quirurgico) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := (s ->> 'unidad')::uuid;
begin
  return app.ms_turno_json_con(s, p_sala, p_fecha, p_turno, app.mesa_turno_abierto(v_unidad, p_sala, p_fecha, p_turno),
                               app.mesa_horas(v_unidad, p_sala, p_fecha, p_turno, null));
end
$$;

-- ── 7. Las lecturas de la semana ────────────────────────────────────────────────────────────────────
create or replace function app.ms_semana(p_lunes date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s jsonb := app.ms_sesion_json();
  v_unidad uuid := (s ->> 'unidad')::uuid;
  v_servicio uuid := (s ->> 'servicio')::uuid;
  v_sh uuid := (s ->> 'sh')::uuid;
  v_fin date := p_lunes + 6;
  c public.colegiada_ciclos;
  v_fase text := 'sin_ciclo';
  v_reglas record;
  v_salas uuid[];
  v_turnos jsonb[] := '{}';
  t record;
begin
  if p_lunes is null or extract(isodow from p_lunes) <> 1 then
    raise exception 'La semana empieza en lunes' using errcode = '22023';
  end if;
  select * into c from public.colegiada_ciclos x
   where x.unidad_id = v_unidad and x.rango && daterange(p_lunes, p_lunes + 7)
   order by x.semana, x.junta_en limit 1;
  if c.id is not null then
    v_fase := app.fase_ciclo(c.carga_desde, c.junta_en, c.limite_en, c.cerrada_en, app.colegiada_pausada(v_unidad), now());
  end if;
  select * into v_reglas from app.mesa_reglas(v_unidad);
  if v_sh is not null then
    v_salas := array(select x.id from public.salas x
                      where x.unidad_id = v_unidad and x.quitada_en is null and app.sala_propia_de(v_unidad, x.id) = v_sh);
    for t in select x.* from app.mesa_turnos_de(v_unidad, p_lunes, v_fin, v_salas) x loop
      v_turnos := v_turnos || app.ms_turno_json_con(s, t.sala_id, t.fecha, t.turno, t.abierto, t.horas);
    end loop;
  end if;
  return jsonb_build_object(
    'lunes', p_lunes,
    'dias', (select jsonb_agg(p_lunes + i order by i) from generate_series(0, 6) i),
    'hoy', app.hoy_de_la_unidad(v_unidad),
    'zona', app.zona_horaria_unidad(v_unidad),
    'servicio', (select x from jsonb_array_elements(app.mesa_servicios_json(v_unidad)) x where x ->> 'id' = v_sh::text),
    'reglas', jsonb_build_object('espaciosPorTurno', v_reglas.n, 'extraSiSobranMin', v_reglas.umbral,
                                 'tiempoSalaMin', app.ms_tiempo_sala(v_unidad)),
    'salas', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'nombre', x.nombre, 'orden', x.orden,
                                                           'ofreceLibres', x.ofrece_libres)
                                        order by x.orden, x.nombre, x.id)
                         from public.salas x
                        where x.unidad_id = v_unidad and x.quitada_en is null and v_sh is not null
                          and app.sala_propia_de(v_unidad, x.id) = v_sh), '[]'::jsonb),
    'turnos', to_jsonb(v_turnos),
    -- Lo del servicio en salas de la colegiada: solo lectura.
    'franjaColegiada', coalesce((select jsonb_agg(jsonb_build_object(
                                   'programacionId', p.id, 'salaNombre', sa.nombre, 'fecha', p.fecha, 'turno', p.turno,
                                   'inicio', p.inicio, 'fin', p.fin, 'paciente', j -> 'paciente',
                                   'complemento', j -> 'complemento', 'estado', j -> 'estado',
                                   'apartadaEn', p.colocada_en, 'apartadaPor', j -> 'colocadaPor')
                                   order by p.fecha, p.inicio, p.id)
                                  from public.programaciones_quirofano p
                                  join public.salas sa on sa.id = p.sala_id and sa.unidad_id = p.unidad_id
                                  cross join lateral app.mesa_cirugia_json(p, true) j
                                 where p.unidad_id = v_unidad and p.servicio_id = v_servicio and p.cirugia_id is not null
                                   and p.liberada_en is null and p.fecha between p_lunes and v_fin
                                   and app.sala_propia_de(v_unidad, p.sala_id) is distinct from v_sh), '[]'::jsonb),
    'fueraDeTurno', coalesce((select jsonb_agg(app.ms_cirugia_json(p, true) order by p.fecha, p.inicio)
                                from public.programaciones_quirofano p
                               where p.unidad_id = v_unidad and p.servicio_id = v_servicio and p.cirugia_id is not null
                                 and p.liberada_en is null and p.espacio is null and p.fecha between p_lunes and v_fin
                                 and app.sala_propia_de(v_unidad, p.sala_id) = v_sh), '[]'::jsonb),
    'festivos', (select coalesce(jsonb_object_agg(f.fecha, f.nombre), '{}'::jsonb)
                   from app.festivos_de_unidad(v_unidad, p_lunes, v_fin) f),
    'publicados', (select coalesce(jsonb_object_agg(z.fecha, z.en), '{}'::jsonb)
                     from (select d.fecha, max(d.publicada_en) as en from public.publicaciones_dia d
                            where d.servicio_id = v_servicio and d.unidad_id = v_unidad
                              and d.fecha between p_lunes and v_fin group by d.fecha) z),
    'faseJunta', v_fase,
    'puedeProgramar', coalesce((s ->> 'puede')::boolean, false),
    'generadoEn', now());
end
$$;

create or replace function app.mesa_semana(p_lunes date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s jsonb := app.mesa_sesion_json();
  v_unidad uuid := (s ->> 'unidad')::uuid;
  c public.colegiada_ciclos;
  v_fase text := 'sin_ciclo';
  v_turnos jsonb[] := '{}';
  t record;
  v_reglas record;
begin
  if p_lunes is null or extract(isodow from p_lunes) <> 1 then
    raise exception 'La semana empieza en lunes' using errcode = '22023';
  end if;
  select * into c from public.colegiada_ciclos x
   where x.unidad_id = v_unidad and x.rango && daterange(p_lunes, p_lunes + 7)
   order by x.semana, x.junta_en limit 1;
  if c.id is not null then
    v_fase := app.fase_ciclo(c.carga_desde, c.junta_en, c.limite_en, c.cerrada_en, app.colegiada_pausada(v_unidad), now());
  end if;
  select * into v_reglas from app.mesa_reglas(v_unidad);
  for t in select x.* from app.mesa_turnos_de(v_unidad, p_lunes, p_lunes + 6) x loop
    v_turnos := v_turnos || app.mesa_turno_json_con(s, t.sala_id, t.fecha, t.turno, t.abierto, t.horas, true);
  end loop;
  return jsonb_build_object(
    'lunes', p_lunes,
    'dias', (select jsonb_agg(p_lunes + i order by i) from generate_series(0, 6) i),
    'fase', v_fase, 'ciclo', app.mesa_ciclo_json(c), 'rol', s ->> 'rol',
    'miServicioHospitalId', s -> 'sh',
    'reglas', jsonb_build_object('espaciosPorTurno', v_reglas.n, 'extraSiSobranMin', v_reglas.umbral),
    'salas', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'nombre', x.nombre, 'orden', x.orden)
                                        order by x.orden, x.nombre, x.id)
                         from public.salas x where x.unidad_id = v_unidad and x.quitada_en is null), '[]'::jsonb),
    'turnos', to_jsonb(v_turnos),
    'servicios', app.mesa_servicios_json(v_unidad),
    'fueraDeTurno', coalesce((select jsonb_agg(app.mesa_cirugia_json(p, app.mesa_ve_nombre(s, p.servicio_hospital_id))
                                               order by p.fecha, p.inicio)
                                from public.programaciones_quirofano p
                               where p.unidad_id = v_unidad and p.liberada_en is null and p.espacio is null
                                 and p.fecha between p_lunes and p_lunes + 6), '[]'::jsonb),
    'peticiones', coalesce((select jsonb_agg(app.mesa_peticion_json(s, k) order by k.pedida_en)
                              from public.mesa_peticiones k
                              join public.programaciones_quirofano p on p.id = k.programacion_id and p.unidad_id = k.unidad_id
                             where k.unidad_id = v_unidad and k.estado = 'pendiente'
                               and p.fecha between p_lunes and p_lunes + 6
                               and ((s ->> 'moderador')::boolean
                                    or k.pide_servicio_hospital_id::text = s ->> 'sh'
                                    or p.servicio_hospital_id::text = s ->> 'sh')), '[]'::jsonb),
    'porAutorizar', (select count(*) from public.colegiada_solicitudes_cambio x
                      where x.unidad_id = v_unidad and x.mesa and x.estado = 'pendiente'
                        and ((s ->> 'moderador')::boolean or x.servicio_hospital_id::text = s ->> 'sh')),
    'presentes', (select count(*) from public.colegiada_asistencias a
                   where a.unidad_id = v_unidad and a.ciclo_id = c.id and a.presente),
    'generadoEn', now());
end
$$;

-- ── 8. Las lecturas del mes ─────────────────────────────────────────────────────────────────────────
-- v_tramos: los turnos que abren, por día.
create or replace function app.ms_mes(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s jsonb := app.ms_sesion_json();
  v_unidad uuid := (s ->> 'unidad')::uuid;
  v_servicio uuid := (s ->> 'servicio')::uuid;
  v_sh uuid := (s ->> 'sh')::uuid;
  v_desde date;
  v_hasta date;
  d date;
  v_salas uuid[];
  v_config jsonb;
  v_tramos jsonb;
  v_festivos jsonb;
  t record;
  h jsonb;
  v_libres integer;
  v_l integer;
  v_turnos jsonb;
  out jsonb := '[]'::jsonb;
begin
  if p_mes is null then
    raise exception 'Elige el mes' using errcode = '22023';
  end if;
  v_desde := date_trunc('month', p_mes)::date;
  v_hasta := (date_trunc('month', p_mes) + interval '1 month - 1 day')::date;
  v_salas := array(select x.id from public.salas x
                    where x.unidad_id = v_unidad and x.quitada_en is null and app.sala_propia_de(v_unidad, x.id) = v_sh);
  v_config := app.mesa_config_turnos(v_unidad, v_salas);
  select coalesce(jsonb_object_agg(z.fecha::text, z.t), '{}'::jsonb) into v_tramos
    from (select x.fecha, jsonb_agg(jsonb_build_object('sala_id', x.sala_id, 'turno', x.turno)) as t
            from app.tramos_de_la_unidad(v_unidad, v_desde, v_hasta) x
           where x.asignacion in ('servicio', 'colegiada') and x.sala_id = any (v_salas)
           group by x.fecha) z;
  select coalesce(jsonb_object_agg(z.fecha::text, z.nombre), '{}'::jsonb) into v_festivos
    from (select f.fecha, min(f.nombre) as nombre from app.festivos_de_unidad(v_unidad, v_desde, v_hasta) f group by f.fecha) z;
  for d in select x::date from generate_series(v_desde, v_hasta, interval '1 day') x loop
    v_libres := 0;
    v_turnos := '{}'::jsonb;
    if v_sh is not null then
      for t in select x.sala_id, x.turno
                 from jsonb_to_recordset(v_tramos -> d::text) x (sala_id uuid, turno public.turno_quirurgico) loop
        h := app.mesa_horas_con(v_unidad, t.sala_id, d, t.turno, null,
                                v_config -> 'horarios' -> t.sala_id::text -> app.mesa_jornada(d)::text -> t.turno::text,
                                (v_config ->> 'n')::integer, (v_config ->> 'umbral')::integer);
        v_libres := v_libres + (h ->> 'libres')::integer;
        -- Minutos usados y aprovechables del turno, sumando las salas que lo abren; el lleno cuenta entero.
        v_l := (h ->> 'l')::integer;
        if v_l > 0 then
          v_turnos := v_turnos || jsonb_build_object(t.turno, jsonb_build_object(
            'usado', coalesce((v_turnos -> t.turno::text ->> 'usado')::integer, 0)
                     + case when (h ->> 'lleno')::boolean then v_l else v_l - (h ->> 'quedan')::integer end,
            'total', coalesce((v_turnos -> t.turno::text ->> 'total')::integer, 0) + v_l));
        end if;
      end loop;
    end if;
    out := out || jsonb_build_object(
      'fecha', d,
      'cirugias', (select count(*) from public.programaciones_quirofano p
                    where p.unidad_id = v_unidad and p.servicio_id = v_servicio and p.cirugia_id is not null
                      and p.fecha = d and p.liberada_en is null and p.sala_id = any (v_salas)),
      'libres', v_libres,
      'ocupacion', (select coalesce(jsonb_object_agg(x.key, least(100, greatest(0,
                             round(100.0 * (x.value ->> 'usado')::integer / (x.value ->> 'total')::integer)))::integer), '{}'::jsonb)
                      from jsonb_each(v_turnos) x),
      'festivo', v_festivos ->> d::text,
      'publicado', exists (select from public.publicaciones_dia x
                            where x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.fecha = d));
  end loop;
  return out;
end
$$;

create or replace function app.mesa_mes(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s jsonb := app.mesa_sesion_json();
  v_unidad uuid := (s ->> 'unidad')::uuid;
  v_desde date := date_trunc('month', p_mes)::date;
  v_hasta date := (date_trunc('month', p_mes) + interval '1 month - 1 day')::date;
  t record;
  h jsonb;
  v_config jsonb;
  v_n integer;
  v_tramos jsonb;
  v_libres integer;
  v_llenos text[];
  v_por jsonb;
  d date;
  out jsonb := '[]'::jsonb;
begin
  if p_mes is null then
    raise exception 'Elige el mes' using errcode = '22023';
  end if;
  v_config := app.mesa_config_turnos(v_unidad);
  v_n := (v_config ->> 'n')::integer;
  select coalesce(jsonb_object_agg(z.fecha::text, z.t), '{}'::jsonb) into v_tramos
    from (select x.fecha, jsonb_agg(jsonb_build_object('sala_id', x.sala_id, 'turno', x.turno)) as t
            from app.tramos_de_la_unidad(v_unidad, v_desde, v_hasta) x
           where x.asignacion in ('servicio', 'colegiada')
           group by x.fecha) z;
  for d in select x::date from generate_series(v_desde, v_hasta, interval '1 day') x loop
    v_libres := 0;
    v_llenos := '{}';
    for t in select x.sala_id, x.turno
               from jsonb_to_recordset(v_tramos -> d::text) x (sala_id uuid, turno public.turno_quirurgico) loop
      if exists (select from public.programaciones_quirofano p
                  where p.unidad_id = v_unidad and p.sala_id = t.sala_id and p.fecha = d and p.turno = t.turno
                    and p.liberada_en is null and p.espacio is not null)
         or exists (select from public.mesa_bloqueos b
                     where b.unidad_id = v_unidad and b.sala_id = t.sala_id and b.fecha = d and b.turno = t.turno
                       and b.liberado_en is null) then
        h := app.mesa_horas_con(v_unidad, t.sala_id, d, t.turno, null,
                                v_config -> 'horarios' -> t.sala_id::text -> app.mesa_jornada(d)::text -> t.turno::text,
                                (v_config ->> 'n')::integer, (v_config ->> 'umbral')::integer);
        v_libres := v_libres + (h ->> 'libres')::integer;
        if (h ->> 'lleno')::boolean then
          v_llenos := v_llenos || (t.sala_id || '|' || t.turno);
        end if;
      else
        v_libres := v_libres + v_n;
      end if;
    end loop;
    select coalesce(jsonb_object_agg(z.sh, z.n), '{}'::jsonb) into v_por
      from (select p.servicio_hospital_id::text as sh,
                   sum(case when p.turno_completo or p.sala_id || '|' || p.turno = any (v_llenos) then v_n else 1 end)::integer as n
              from public.programaciones_quirofano p
             where p.unidad_id = v_unidad and p.fecha = d and p.liberada_en is null and p.espacio is not null
             group by p.servicio_hospital_id) z;
    out := out || jsonb_build_object('fecha', d, 'libres', v_libres, 'porServicio', v_por);
  end loop;
  return out;
end
$$;

-- ── 9. Permisos: las nuevas, solo por dentro (las de siempre conservan los suyos) ─────────────────────
revoke all on function app.mesa_config_turnos(uuid, uuid[]) from public, anon, authenticated, service_role;
revoke all on function app.mesa_horas_con(uuid, uuid, date, public.turno_quirurgico, jsonb, jsonb, integer, integer) from public, anon, authenticated, service_role;
revoke all on function app.mesa_abierto_con(uuid, public.salas, date, public.turno_quirurgico, public.asignacion_tramo, uuid, text) from public, anon, authenticated, service_role;
revoke all on function app.mesa_turnos_de(uuid, date, date, uuid[]) from public, anon, authenticated, service_role;
revoke all on function app.mesa_turno_json_1155_con(jsonb, uuid, date, public.turno_quirurgico, jsonb, jsonb, boolean) from public, anon, authenticated, service_role;
revoke all on function app.mesa_turno_json_con(jsonb, uuid, date, public.turno_quirurgico, jsonb, jsonb, boolean) from public, anon, authenticated, service_role;
revoke all on function app.ms_turno_json_con(jsonb, uuid, date, public.turno_quirurgico, jsonb, jsonb) from public, anon, authenticated, service_role;
