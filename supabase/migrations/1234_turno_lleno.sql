-- 1234 · Turno lleno (Mi servicio y la mesa de la colegiada): una sola regla, en app.mesa_horas.
--
--  · lleno  = marcado «Turno completo», o una sola cirugía en el turno cuya duración llena todo el
--             tiempo aprovechable (≥ L). Se CALCULA con lo que hay: si la duración se acorta, el turno
--             deja de contar como completo solo; lo marcado a mano sigue hasta que se desmarque.
--  · libres = lugares que se pueden ofrecer: 0 si está lleno o si quedan 0 minutos; si no, los
--             espacios base vacíos más el extra.
--  · programaciones_quirofano.turno_completo NO cambia de significado (lo marcado a mano) ni se
--    escribe aquí: Piso y lo demás que lo lee ven lo mismo de siempre. Las reglas para escribir
--    (mesa_revisar_destino y las que siguen) usan «completo», igual que antes.
--
-- Leen la regla, con la misma firma y forma: app.mesa_turno_json_1155 (el turno de la mesa y, por sus
-- envolturas, el de Mi servicio), app.mesa_mes y app.ms_mes. En el turno, `turnoCompleto` dice si
-- cuenta como completo; en la cirugía, si se marcó a mano.
-- Espejo en TypeScript: src/lib/dominio/quirofano/mesa/lleno.ts.
--
-- Varias unidades: cada función sigue tomando la unidad de la sesión (o de su llamador) y filtra por ella.

-- ── 1. La regla ─────────────────────────────────────────────────────────────────────────────────
-- Cuerpo de 1151; gana «lleno» y «libres».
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
  v_lleno boolean;
  v_quedan integer;
  v_libres integer := 0;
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
end $$;

-- ── 2. El turno que se pinta ────────────────────────────────────────────────────────────────────
-- Cuerpo de 1155: lleno, solo la cirugía (sin otro espacio); con 0 minutos, sin espacios vacíos.
create or replace function app.mesa_turno_json_1155(s jsonb, p_sala uuid, p_fecha date, p_turno public.turno_quirurgico)
returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := (s ->> 'unidad')::uuid;
  ab jsonb := app.mesa_turno_abierto(v_unidad, p_sala, p_fecha, p_turno);
  h jsonb := app.mesa_horas(v_unidad, p_sala, p_fecha, p_turno, null);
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
                                           'cirugia', app.mesa_cirugia_json(p, app.mesa_ve_nombre(s, p.servicio_hospital_id)),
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
                                             'cirugia', app.mesa_cirugia_json(p, app.mesa_ve_nombre(s, p.servicio_hospital_id)),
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
end $$;

-- ── 3. Los meses: los mismos libres que Semana y Día ────────────────────────────────────────────
create or replace function app.mesa_mes(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s jsonb := app.mesa_sesion_json();
  v_unidad uuid := (s ->> 'unidad')::uuid;
  v_desde date := date_trunc('month', p_mes)::date;
  v_hasta date := (date_trunc('month', p_mes) + interval '1 month - 1 day')::date;
  t record;
  ab jsonb;
  h jsonb;
  v_n integer := (select x.n from app.mesa_reglas(v_unidad) x);
  v_dias jsonb := '{}'::jsonb;
  v_libres integer;
  v_llenos text[];
  v_por jsonb;
  d date;
  out jsonb := '[]'::jsonb;
begin
  if p_mes is null then
    raise exception 'Elige el mes' using errcode = '22023';
  end if;
  for d in select x::date from generate_series(v_desde, v_hasta, interval '1 day') x loop
    v_libres := 0;
    v_llenos := '{}';
    for t in select x.sala_id, x.turno, x.asignacion from app.tramos_de_la_unidad(v_unidad, d, d) x
              where x.asignacion in ('servicio', 'colegiada') loop
      if exists (select from public.programaciones_quirofano p
                  where p.unidad_id = v_unidad and p.sala_id = t.sala_id and p.fecha = d and p.turno = t.turno
                    and p.liberada_en is null and p.espacio is not null)
         or exists (select from public.mesa_bloqueos b
                     where b.unidad_id = v_unidad and b.sala_id = t.sala_id and b.fecha = d and b.turno = t.turno
                       and b.liberado_en is null) then
        h := app.mesa_horas(v_unidad, t.sala_id, d, t.turno, null);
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
end $$;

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
  t record;
  h jsonb;
  v_libres integer;
  out jsonb := '[]'::jsonb;
begin
  if p_mes is null then
    raise exception 'Elige el mes' using errcode = '22023';
  end if;
  v_desde := date_trunc('month', p_mes)::date;
  v_hasta := (date_trunc('month', p_mes) + interval '1 month - 1 day')::date;
  for d in select x::date from generate_series(v_desde, v_hasta, interval '1 day') x loop
    v_libres := 0;
    if v_sh is not null then
      for t in select x.sala_id, x.turno from app.tramos_de_la_unidad(v_unidad, d, d) x
                where x.asignacion in ('servicio', 'colegiada') and app.sala_propia_de(v_unidad, x.sala_id) = v_sh loop
        h := app.mesa_horas(v_unidad, t.sala_id, d, t.turno, null);
        v_libres := v_libres + (h ->> 'libres')::integer;
      end loop;
    end if;
    out := out || jsonb_build_object(
      'fecha', d,
      'cirugias', (select count(*) from public.programaciones_quirofano p
                    where p.unidad_id = v_unidad and p.servicio_id = v_servicio and p.cirugia_id is not null
                      and p.fecha = d and p.liberada_en is null and app.sala_propia_de(v_unidad, p.sala_id) = v_sh),
      'libres', v_libres,
      'festivo', app.ms_festivo(v_unidad, d),
      'publicado', exists (select from public.publicaciones_dia x
                            where x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.fecha = d));
  end loop;
  return out;
end $$;
