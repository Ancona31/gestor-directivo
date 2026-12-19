-- 1180 · Mesa de la colegiada (P5): configuración de salas y servicios de apoyo desde la mesa
-- (mesa-decisiones.md §2 «Configuración de la mesa», §4.6, §9, §15; mesa-plan.md P5).
--
-- La configuración de la colegiada la editan los moderadores (y el jefe o suplente del anfitrión,
-- app.mesa_exigir_configurar de 1156). Las salas y la lista de servicios del hospital ya tienen sus
-- funciones (0861), pero solo para la jefatura del anfitrión; aquí se agregan las mínimas para que el
-- moderador también:
--  · lea por sala sus días y turnos abiertos, su lista de servicios y cuántas cirugías vivas tiene cada
--    casilla (app.mesa_configuracion_salas);
--  · abra o cierre días × turnos de una sala (app.fn_mesa_guardar_dias_sala). NO deja cerrar una
--    casilla con cirugías vivas de hoy en adelante: avisa cuántas y la próxima. Una sala fija de un solo
--    servicio no se cambia aquí (su semana es de ese servicio: Salas y turnos);
--  · elija qué servicios pueden usar una sala (app.fn_mesa_guardar_permitidos; misma regla que
--    fn_guardar_sala: quien sale de la lista suelta sus casillas a «Colegiada»);
--  · agregue un servicio de apoyo nuevo que responde compromisos (app.fn_mesa_agregar_apoyo). Quitar
--    uno es desactivarlo (responde_compromisos = false con fn_mesa_guardar_servicio): no se borra.
--
-- Varias unidades: la sesión en la primera línea (app.mesa_contexto); todo id se busca dentro de su
-- unidad; la vecina recibe «no encontrado».

-- ── 1. Lectura ─────────────────────────────────────────────────────────────────
-- → [{salaId, nombre, version, fijaServicioHospitalId, admite, permitidos[], celdas[{dia, turno,
--     abierto, servicioHospitalId, cirugias}]}]
create or replace function app.mesa_configuracion_salas() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s jsonb := app.mesa_sesion_json();
  v_unidad uuid := (s ->> 'unidad')::uuid;
  v_hoy date := app.hoy_de_la_unidad(v_unidad);
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'salaId', sa.id, 'nombre', sa.nombre, 'version', sa.version,
             'fijaServicioHospitalId', sa.fija_servicio_hospital_id, 'admite', sa.admite,
             'permitidos', coalesce((select jsonb_agg(p.servicio_hospital_id order by p.servicio_hospital_id)
                                       from public.sala_servicios_permitidos p
                                      where p.unidad_id = v_unidad and p.sala_id = sa.id and p.anulado_en is null),
                                    '[]'::jsonb),
             'celdas', (select jsonb_agg(jsonb_build_object(
                                 'dia', d.d, 'turno', t.t,
                                 'abierto', app.mesa_casilla_abierta(sa, d.d, t.t, st.asignacion),
                                 'servicioHospitalId', case when sa.fija_servicio_hospital_id is not null
                                                            then sa.fija_servicio_hospital_id
                                                            else st.servicio_hospital_id end,
                                 'cirugias', app.mesa_cirugias_casilla(v_unidad, sa.id, d.d, t.t, v_hoy))
                               order by d.d, t.t)
                          from generate_series(1, 7) d (d)
                          cross join unnest(enum_range(null::public.turno_quirurgico)) t (t)
                          left join public.sala_semana_tipo st
                            on st.unidad_id = v_unidad and st.sala_id = sa.id and st.dia_semana = d.d
                           and st.turno = t.t))
             order by sa.orden, sa.nombre)
      from public.salas sa
     where sa.unidad_id = v_unidad and sa.quitada_en is null), '[]'::jsonb);
end $$;

-- ¿Esa casilla de la semana tipo abre? (lo mismo que app.tramos_de_la_unidad sin excepciones). Pura.
create or replace function app.mesa_casilla_abierta(sa public.salas, p_dia integer, p_turno public.turno_quirurgico,
                                                    p_asignacion public.asignacion_tramo) returns boolean
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select p_turno = any (sa.turnos)
     and (p_dia < 6 or sa.opera_fin_de_semana)
     and (sa.fija_servicio_hospital_id is not null or coalesce(p_asignacion::text, 'sin_turno') in ('servicio', 'colegiada'))
$$;

-- Cirugías vivas de una casilla (ese día de la semana y turno) de hoy en adelante. Interna.
create or replace function app.mesa_cirugias_casilla(p_unidad uuid, p_sala uuid, p_dia integer,
                                                     p_turno public.turno_quirurgico, p_hoy date) returns integer
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select count(*)::integer from public.programaciones_quirofano x
   where x.unidad_id = p_unidad and x.sala_id = p_sala and x.turno = p_turno and x.liberada_en is null
     and x.fecha >= p_hoy and extract(isodow from x.fecha) = p_dia
$$;

-- ── 2. Días y turnos de una sala ───────────────────────────────────────────────
-- p_abiertos: [{dia: 1..7, turno}] — TODAS las casillas que quedan abiertas (las demás, cerradas).
-- → {version}
create or replace function app.fn_mesa_guardar_dias_sala(p_sala uuid, p_abiertos jsonb, p_version integer default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.mesa_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_anfitrion uuid := (c ->> 'anfitrion')::uuid;
  v_hoy date := app.hoy_de_la_unidad(v_unidad);
  s public.salas;
  e jsonb;
  v_abre text[] := '{}';
  v_turnos public.turno_quirurgico[];
  v_finde boolean;
  r record;
  n integer;
  v_prox date;
  v_version integer;
  v_dias text[] := array['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];
begin
  perform app.mesa_exigir_configurar(c);
  s := app.sala_tomar(v_unidad, p_sala, p_version);
  if s.fija_servicio_hospital_id is not null then
    raise exception 'La % es fija de un solo servicio: sus días se cambian en Salas y turnos', s.nombre
      using errcode = 'P0001', hint = 'sala_fija';
  end if;
  if p_abiertos is null or jsonb_typeof(p_abiertos) <> 'array' or jsonb_array_length(p_abiertos) > 21 then
    raise exception 'Revisa los días y turnos' using errcode = '22023';
  end if;
  for e in select x from jsonb_array_elements(p_abiertos) x loop
    if jsonb_typeof(e) <> 'object' or jsonb_typeof(e -> 'dia') <> 'number'
       or (e ->> 'dia')::numeric not in (1, 2, 3, 4, 5, 6, 7)
       or coalesce(e ->> 'turno', '') not in ('matutino', 'vespertino', 'nocturno') then
      raise exception 'Revisa los días y turnos' using errcode = '22023';
    end if;
    if ((e ->> 'dia')::int || ':' || (e ->> 'turno')) = any (v_abre) then
      raise exception 'Casilla repetida' using errcode = '22023';
    end if;
    v_abre := v_abre || ((e ->> 'dia')::int || ':' || (e ->> 'turno'));
  end loop;
  -- Lo que se cierra no puede tener cirugías vivas de hoy en adelante.
  for r in select d.d, t.t
             from generate_series(1, 7) d (d)
             cross join unnest(enum_range(null::public.turno_quirurgico)) t (t)
             left join public.sala_semana_tipo st
               on st.unidad_id = v_unidad and st.sala_id = s.id and st.dia_semana = d.d and st.turno = t.t
            where app.mesa_casilla_abierta(s, d.d, t.t, st.asignacion)
              and not ((d.d || ':' || t.t) = any (v_abre))
            order by d.d, t.t loop
    n := app.mesa_cirugias_casilla(v_unidad, s.id, r.d, r.t, v_hoy);
    if n > 0 then
      select min(x.fecha) into v_prox from public.programaciones_quirofano x
       where x.unidad_id = v_unidad and x.sala_id = s.id and x.turno = r.t and x.liberada_en is null
         and x.fecha >= v_hoy and extract(isodow from x.fecha) = r.d;
      raise exception 'No se puede cerrar el % % de la %: tiene % cirugía% (la próxima, el % %). Muévelas o libéralas antes',
        v_dias[r.d], app.mesa_rotulo_turno(r.t, r.d), s.nombre, n, case when n = 1 then '' else 's' end,
        v_dias[extract(isodow from v_prox)::int], extract(day from v_prox)
        using errcode = 'P0001', hint = 'con_cirugias';
    end if;
  end loop;
  -- Cada casilla queda escrita: abierta (la de un servicio sigue de su servicio; la demás, colegiada)
  -- o «sin turno». Los turnos y el fin de semana de la sala siguen a lo que quedó abierto.
  for r in select d.d, t.t from generate_series(1, 7) d (d)
                          cross join unnest(enum_range(null::public.turno_quirurgico)) t (t) loop
    if (r.d || ':' || r.t) = any (v_abre) then
      insert into public.sala_semana_tipo (unidad_id, servicio_id, sala_id, dia_semana, turno, asignacion)
      values (v_unidad, v_anfitrion, s.id, r.d, r.t, 'colegiada')
      on conflict (unidad_id, sala_id, dia_semana, turno)
        do update set asignacion = 'colegiada', servicio_hospital_id = null
        where sala_semana_tipo.asignacion = 'sin_turno';
    else
      insert into public.sala_semana_tipo (unidad_id, servicio_id, sala_id, dia_semana, turno, asignacion)
      values (v_unidad, v_anfitrion, s.id, r.d, r.t, 'sin_turno')
      on conflict (unidad_id, sala_id, dia_semana, turno)
        do update set asignacion = 'sin_turno', servicio_hospital_id = null
        where sala_semana_tipo.asignacion <> 'sin_turno';
    end if;
  end loop;
  select coalesce(array_agg(distinct split_part(a, ':', 2)::public.turno_quirurgico
                            order by split_part(a, ':', 2)::public.turno_quirurgico), '{}')
    into v_turnos from unnest(v_abre) a;
  v_finde := exists (select from unnest(v_abre) a where split_part(a, ':', 1)::int >= 6);
  update public.salas x
     set turnos = v_turnos, opera_fin_de_semana = case when v_finde then true else x.opera_fin_de_semana end,
         actualizado_en = now()
   where x.id = s.id and x.unidad_id = v_unidad
  returning x.version into v_version;
  return jsonb_build_object('version', v_version);
end $$;

-- «Matutino» o «Mañana» según el día (entre semana / jornada acumulada). Pura.
create or replace function app.mesa_rotulo_turno(p_turno public.turno_quirurgico, p_dia integer) returns text
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select case when p_dia >= 6 then
           case p_turno when 'matutino' then 'mañana' when 'vespertino' then 'tarde' else 'noche' end
         else
           case p_turno when 'matutino' then 'matutino' when 'vespertino' then 'vespertino' else 'nocturno' end
         end
$$;

-- ── 3. Servicios que pueden usar una sala ──────────────────────────────────────
-- p_todos: «Todos los servicios»; si no, p_servicios = [uuid] (la lista completa, al menos uno, que
-- operen). → {version}
create or replace function app.fn_mesa_guardar_permitidos(p_sala uuid, p_todos boolean, p_servicios jsonb,
                                                          p_version integer default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.mesa_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_anfitrion uuid := (c ->> 'anfitrion')::uuid;
  s public.salas;
  v_lista uuid[];
  v_actuales uuid[];
  v_x uuid;
  v_version integer;
begin
  perform app.mesa_exigir_configurar(c);
  s := app.sala_tomar(v_unidad, p_sala, p_version);
  if p_todos is null then
    raise exception 'Revisa los servicios de la sala' using errcode = '22023';
  end if;
  if not p_todos then
    if p_servicios is null or jsonb_typeof(p_servicios) <> 'array'
       or exists (select from jsonb_array_elements(p_servicios) x
                   where jsonb_typeof(x) <> 'string'
                      or x #>> '{}' !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$') then
      raise exception 'Revisa los servicios de la sala' using errcode = '22023';
    end if;
    select coalesce(array_agg(distinct x::uuid), '{}') into v_lista from jsonb_array_elements_text(p_servicios) x;
    if cardinality(v_lista) = 0 then
      raise exception 'Elige al menos un servicio (o «Todos»)' using errcode = '22023', hint = 'sin_servicios';
    end if;
    foreach v_x in array v_lista loop
      perform app.servicio_hospital_que_opera(v_unidad, v_x);
    end loop;
    select coalesce(array_agg(p.servicio_hospital_id), '{}') into v_actuales
      from public.sala_servicios_permitidos p
     where p.unidad_id = v_unidad and p.sala_id = s.id and p.anulado_en is null;
    foreach v_x in array v_actuales loop
      if not (v_x = any (v_lista)) then
        update public.sala_servicios_permitidos p set anulado_en = now()
         where p.unidad_id = v_unidad and p.sala_id = s.id and p.servicio_hospital_id = v_x and p.anulado_en is null;
      end if;
    end loop;
    insert into public.sala_servicios_permitidos (unidad_id, servicio_id, sala_id, servicio_hospital_id)
      select v_unidad, v_anfitrion, s.id, x from unnest(v_lista) x where not (x = any (v_actuales));
    -- Quien no está en la lista suelta sus casillas (y excepciones futuras) a «Colegiada».
    for v_x in select distinct t.servicio_hospital_id from public.sala_semana_tipo t
                where t.unidad_id = v_unidad and t.sala_id = s.id and t.servicio_hospital_id is not null
                  and not (t.servicio_hospital_id = any (v_lista)) loop
      if s.fija_servicio_hospital_id is distinct from v_x then
        perform app.sala_soltar_servicio(v_unidad, s.id, v_x);
      end if;
    end loop;
  end if;
  update public.salas x
     set admite = case when p_todos then 'todos'::public.admite_sala else 'lista'::public.admite_sala end,
         actualizado_en = now()
   where x.id = s.id and x.unidad_id = v_unidad
  returning x.version into v_version;
  return jsonb_build_object('version', v_version);
end $$;

-- ── 4. Servicio de apoyo nuevo ─────────────────────────────────────────────────
-- Un servicio del hospital que no opera y responde compromisos (Banco de Sangre, CEyE…). Sin
-- abreviatura, la primera libre; sin icono, el de fábrica por abreviatura (disparador de 1150).
-- → {id, version, abreviatura, icono}
create or replace function app.fn_mesa_agregar_apoyo(p_nombre text, p_abreviatura text default null,
                                                     p_icono text default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.mesa_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_anfitrion uuid := (c ->> 'anfitrion')::uuid;
  v_nombre text := btrim(coalesce(p_nombre, ''));
  v_abrev text := app.sin_acentos(btrim(coalesce(p_abreviatura, '')));
  v_icono text := nullif(btrim(coalesce(p_icono, '')), '');
  v_otro text;
  h public.servicios_hospital;
begin
  perform app.mesa_exigir_configurar(c);
  if length(v_nombre) not between 1 and 80 then
    raise exception 'Escribe el nombre del servicio (hasta 80 letras)' using errcode = '22023', hint = 'nombre';
  end if;
  if v_icono is not null and v_icono !~ '^[a-z0-9-]{1,40}$' then
    raise exception 'Icono no válido' using errcode = '22023', hint = 'icono';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('servicios_hospital:' || v_unidad::text, 0));
  if exists (select from public.servicios_hospital x
              where x.unidad_id = v_unidad and x.quitado_en is null and lower(x.nombre) = lower(v_nombre)) then
    raise exception 'Ya hay un servicio que se llama así' using errcode = '23505', hint = 'nombre';
  end if;
  if v_abrev = '' then
    v_abrev := app.abreviatura_libre(v_unidad, v_nombre);
  else
    v_abrev := upper(left(v_abrev, 1)) || substr(v_abrev, 2);
    if v_abrev !~ '^[A-Z][A-Za-z]{1,3}$' then
      raise exception 'La abreviatura lleva de 2 a 4 letras (la primera, mayúscula)' using errcode = '22023', hint = 'abreviatura';
    end if;
    select x.nombre into v_otro from public.servicios_hospital x
     where x.unidad_id = v_unidad and x.quitado_en is null and upper(x.abreviatura) = upper(v_abrev);
    if v_otro is not null then
      raise exception 'La abreviatura % ya es de %', v_abrev, v_otro using errcode = '23505', hint = 'abreviatura';
    end if;
  end if;
  insert into public.servicios_hospital (unidad_id, servicio_id, nombre, abreviatura, color, opera, orden,
                                         icono, responde_compromisos)
  values (v_unidad, v_anfitrion, v_nombre, v_abrev, app.color_libre(v_unidad), false,
          coalesce((select max(x.orden) from public.servicios_hospital x where x.unidad_id = v_unidad), 0) + 1,
          v_icono, true)
  returning * into h;
  return jsonb_build_object('id', h.id, 'version', h.version, 'abreviatura', h.abreviatura, 'icono', h.icono);
end $$;

do $$
declare
  f text;
begin
  foreach f in array array['app.mesa_casilla_abierta(public.salas, integer, public.turno_quirurgico, public.asignacion_tramo)',
                           'app.mesa_cirugias_casilla(uuid, uuid, integer, public.turno_quirurgico, date)',
                           'app.mesa_rotulo_turno(public.turno_quirurgico, integer)'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
  foreach f in array array['app.mesa_configuracion_salas()',
                           'app.fn_mesa_guardar_dias_sala(uuid, jsonb, integer)',
                           'app.fn_mesa_guardar_permitidos(uuid, boolean, jsonb, integer)',
                           'app.fn_mesa_agregar_apoyo(text, text, text)'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
