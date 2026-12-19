-- 1187 · Colegiada: UN solo lugar para abrir y cerrar los turnos de una sala, y «Deshacer» en la
-- configuración de la colegiada (correcciones de Ángel, 19-dic, rama colegiada-correcciones-2).
--
-- Diagnóstico: «Turnos que opera» (Salas y turnos, fn_guardar_sala: salas.turnos y
-- salas.opera_fin_de_semana) y la rejilla días × turnos de Configuración › Quirófano › Colegiada
-- (fn_mesa_guardar_dias_sala, 1180: sala_semana_tipo «sin turno» + salas.turnos) escribían el MISMO
-- dato: si la sala abre ese día y turno. Lo leen todos por app.tramos_de_la_unidad (0862): la mesa
-- (mesa_turno_abierto, 1186), «Mi servicio» y su tablero por horas (tramos_quirofano), y la
-- programación al publicar (salas_del_dia lee salas.turnos). Decisión del dueño: el único editor es la
-- rejilla de Colegiada. «Turnos que opera» y la opción «Sin turno» de la semana tipo salen de la
-- pantalla de Salas y turnos (ahí queda solo de quién es cada turno abierto en «Mi servicio»).
--
-- Para que la rejilla alcance a TODAS las salas (antes se negaba con la fija):
--   · una casilla «sin turno» de la semana tipo también cierra la sala fija (tramos_de_la_unidad y
--     mesa_casilla_abierta); una fija sin esa marca sigue abierta como antes (fijarla deja toda su
--     semana «servicio»: nada de lo que hoy abre se cierra con esta migración);
--   · fn_mesa_guardar_dias_sala abre y cierra también la fija; lo que abre en ella es de su servicio.
--
-- «Deshacer» (el aviso breve con acción del producto):
--   · cada casilla de p_abiertos puede traer {servicio}: al abrirla vuelve a ser de ese servicio (lo
--     que era antes de cerrarla) en lugar de «colegiada»;
--   · fn_mesa_guardar_permitidos devuelve lo que soltó a «Colegiada» al sacar servicios de la lista
--     (casillas de la semana tipo y excepciones de hoy en adelante) y app.fn_mesa_devolver_tramos
--     lo regresa, solo si sigue en «Colegiada» (nadie lo cambió entretanto).
--
-- Varias unidades: la sesión en la primera línea (app.mesa_contexto); todo id se busca dentro de su
-- unidad; la vecina recibe «no encontrado» o nada cambia.

-- ── 1. Dueño de cada tramo: «sin turno» cierra también la sala fija ─────────────────────────────
-- Espejo: duenoDelTramo de src/lib/dominio/quirofano/tramos.ts.
create or replace function app.tramos_de_la_unidad(p_unidad uuid, p_desde date, p_hasta date, p_sala uuid default null)
returns table (sala_id uuid, fecha date, turno public.turno_quirurgico, asignacion public.asignacion_tramo,
               servicio_hospital_id uuid, ofrecido boolean, excepcion_id uuid)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select r.sala_id, r.fecha, r.turno, r.asignacion, r.servicio_hospital_id,
         r.asignacion = 'servicio' and r.ofrece_huecos, r.excepcion_id
    from (
      select s.id as sala_id, d::date as fecha, t.turno, s.ofrece_huecos,
             case
               when ex.id is not null then ex.asignacion
               when not (t.turno = any (s.turnos))
                    or (extract(isodow from d) >= 6 and not s.opera_fin_de_semana) then 'sin_turno'
               when s.fija_servicio_hospital_id is not null and st.asignacion = 'sin_turno' then 'sin_turno'
               when s.fija_servicio_hospital_id is not null then 'servicio'
               else coalesce(st.asignacion, 'sin_turno')
             end::public.asignacion_tramo as asignacion,
             case
               when ex.id is not null then ex.servicio_hospital_id
               when not (t.turno = any (s.turnos))
                    or (extract(isodow from d) >= 6 and not s.opera_fin_de_semana) then null
               when s.fija_servicio_hospital_id is not null and st.asignacion = 'sin_turno' then null
               when s.fija_servicio_hospital_id is not null then s.fija_servicio_hospital_id
               else st.servicio_hospital_id
             end as servicio_hospital_id,
             ex.id as excepcion_id,
             s.orden, s.nombre
        from public.salas s
        cross join generate_series(p_desde, p_hasta, interval '1 day') d
        cross join unnest(enum_range(null::public.turno_quirurgico)) t (turno)
        left join public.sala_semana_tipo st
          on st.unidad_id = s.unidad_id and st.sala_id = s.id
         and st.dia_semana = extract(isodow from d) and st.turno = t.turno
        left join lateral (
          select e.id, e.asignacion, e.servicio_hospital_id
            from public.sala_excepciones e
           where e.unidad_id = s.unidad_id and e.sala_id = s.id and e.fecha = d::date and e.anulada_en is null
             and (e.turno = t.turno or e.turno is null)
           order by e.turno nulls last
           limit 1) ex on true
       where s.unidad_id = p_unidad and s.quitada_en is null
         and (p_sala is null or s.id = p_sala)
    ) r
   order by r.fecha, r.orden, r.nombre, r.sala_id, r.turno
$$;
revoke all on function app.tramos_de_la_unidad(uuid, date, date, uuid) from public, anon, authenticated, service_role;

-- ¿Esa casilla de la semana tipo abre? (lo mismo que app.tramos_de_la_unidad sin excepciones). Pura.
create or replace function app.mesa_casilla_abierta(sa public.salas, p_dia integer, p_turno public.turno_quirurgico,
                                                    p_asignacion public.asignacion_tramo) returns boolean
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select p_turno = any (sa.turnos)
     and (p_dia < 6 or sa.opera_fin_de_semana)
     and coalesce(p_asignacion::text,
                  case when sa.fija_servicio_hospital_id is not null then 'servicio' else 'sin_turno' end)
         in ('servicio', 'colegiada')
$$;
revoke all on function app.mesa_casilla_abierta(public.salas, integer, public.turno_quirurgico, public.asignacion_tramo)
  from public, anon, authenticated, service_role;

-- ── 2. Días y turnos de una sala (el único editor) ─────────────────────────────────────────────
-- p_abiertos: [{dia: 1..7, turno, servicio?}] — TODAS las casillas que quedan abiertas (las demás,
-- cerradas). servicio (opcional, «Deshacer»): de quién vuelve a ser la casilla si se abre ahora.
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
  v_duenos jsonb := '{}';
  v_sh uuid;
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
  if p_abiertos is null or jsonb_typeof(p_abiertos) <> 'array' or jsonb_array_length(p_abiertos) > 21 then
    raise exception 'Revisa los días y turnos' using errcode = '22023';
  end if;
  for e in select x from jsonb_array_elements(p_abiertos) x loop
    if jsonb_typeof(e) <> 'object' or jsonb_typeof(e -> 'dia') <> 'number'
       or (e ->> 'dia')::numeric not in (1, 2, 3, 4, 5, 6, 7)
       or coalesce(e ->> 'turno', '') not in ('matutino', 'vespertino', 'nocturno')
       or (e ? 'servicio' and jsonb_typeof(e -> 'servicio') <> 'null'
           and coalesce(e ->> 'servicio', '') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$') then
      raise exception 'Revisa los días y turnos' using errcode = '22023';
    end if;
    if ((e ->> 'dia')::int || ':' || (e ->> 'turno')) = any (v_abre) then
      raise exception 'Casilla repetida' using errcode = '22023';
    end if;
    v_abre := v_abre || ((e ->> 'dia')::int || ':' || (e ->> 'turno'));
    if e ->> 'servicio' is not null and s.fija_servicio_hospital_id is null then
      -- Solo un servicio que opera en esta unidad (la vecina: «no está en el hospital»).
      v_sh := (app.servicio_hospital_que_opera(v_unidad, (e ->> 'servicio')::uuid)).id;
      v_duenos := v_duenos || jsonb_build_object((e ->> 'dia')::int || ':' || (e ->> 'turno'), v_sh);
    end if;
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
  -- Cada casilla queda escrita: abierta (la que ya abría sigue de quien era; la que abre ahora es del
  -- servicio de la sala fija, del que trae «Deshacer» o de la colegiada) o «sin turno». Los turnos y
  -- el fin de semana de la sala siguen a lo que quedó abierto.
  for r in select d.d, t.t from generate_series(1, 7) d (d)
                          cross join unnest(enum_range(null::public.turno_quirurgico)) t (t) loop
    if (r.d || ':' || r.t) = any (v_abre) then
      v_sh := coalesce(s.fija_servicio_hospital_id, (v_duenos ->> (r.d || ':' || r.t))::uuid);
      insert into public.sala_semana_tipo (unidad_id, servicio_id, sala_id, dia_semana, turno, asignacion,
                                           servicio_hospital_id)
      values (v_unidad, v_anfitrion, s.id, r.d, r.t,
              case when v_sh is null then 'colegiada' else 'servicio' end::public.asignacion_tramo, v_sh)
      on conflict (unidad_id, sala_id, dia_semana, turno)
        do update set asignacion = excluded.asignacion, servicio_hospital_id = excluded.servicio_hospital_id,
                      actualizado_en = now()
        where sala_semana_tipo.asignacion = 'sin_turno';
    else
      insert into public.sala_semana_tipo (unidad_id, servicio_id, sala_id, dia_semana, turno, asignacion)
      values (v_unidad, v_anfitrion, s.id, r.d, r.t, 'sin_turno')
      on conflict (unidad_id, sala_id, dia_semana, turno)
        do update set asignacion = 'sin_turno', servicio_hospital_id = null, actualizado_en = now()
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

-- ── 3. Servicios que pueden usar una sala: devuelve lo que soltó ────────────────────────────────
-- → {version, soltados: {casillas: [{dia, turno, servicio}], excepciones: [{id, servicio}]}}
create or replace function app.fn_mesa_guardar_permitidos(p_sala uuid, p_todos boolean, p_servicios jsonb,
                                                          p_version integer default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.mesa_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_anfitrion uuid := (c ->> 'anfitrion')::uuid;
  v_hoy date := app.hoy_de_la_unidad(v_unidad);
  s public.salas;
  v_lista uuid[];
  v_actuales uuid[];
  v_x uuid;
  v_version integer;
  v_casillas jsonb := '[]';
  v_excepciones jsonb := '[]';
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
    -- Quien no está en la lista suelta sus casillas (y excepciones futuras) a «Colegiada»; se anota
    -- qué soltó para poder deshacerlo.
    for v_x in select distinct t.servicio_hospital_id from public.sala_semana_tipo t
                where t.unidad_id = v_unidad and t.sala_id = s.id and t.servicio_hospital_id is not null
                  and not (t.servicio_hospital_id = any (v_lista)) loop
      if s.fija_servicio_hospital_id is distinct from v_x then
        v_casillas := v_casillas || coalesce((
          select jsonb_agg(jsonb_build_object('dia', t.dia_semana, 'turno', t.turno, 'servicio', v_x)
                           order by t.dia_semana, t.turno)
            from public.sala_semana_tipo t
           where t.unidad_id = v_unidad and t.sala_id = s.id and t.servicio_hospital_id = v_x), '[]');
        v_excepciones := v_excepciones || coalesce((
          select jsonb_agg(jsonb_build_object('id', e.id, 'servicio', v_x) order by e.fecha, e.id)
            from public.sala_excepciones e
           where e.unidad_id = v_unidad and e.sala_id = s.id and e.servicio_hospital_id = v_x
             and e.anulada_en is null and e.fecha >= v_hoy), '[]');
        perform app.sala_soltar_servicio(v_unidad, s.id, v_x);
      end if;
    end loop;
  end if;
  update public.salas x
     set admite = case when p_todos then 'todos'::public.admite_sala else 'lista'::public.admite_sala end,
         actualizado_en = now()
   where x.id = s.id and x.unidad_id = v_unidad
  returning x.version into v_version;
  return jsonb_build_object('version', v_version,
                            'soltados', jsonb_build_object('casillas', v_casillas, 'excepciones', v_excepciones));
end $$;

-- ── 4. Deshacer: regresar lo soltado ───────────────────────────────────────────────────────────
-- p_devolver: {casillas: [{dia, turno, servicio}], excepciones: [{id, servicio}]} (lo que devolvió
-- fn_mesa_guardar_permitidos). Solo regresa lo que sigue en «Colegiada» (nadie lo cambió) y a un
-- servicio que la sala vuelve a admitir. → {version, casillas, excepciones} (cuántas regresaron).
create or replace function app.fn_mesa_devolver_tramos(p_sala uuid, p_devolver jsonb)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.mesa_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_hoy date := app.hoy_de_la_unidad(v_unidad);
  s public.salas;
  e jsonb;
  v_sh uuid;
  n integer;
  v_casillas integer := 0;
  v_excepciones integer := 0;
  v_version integer;
  v_uuid text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
begin
  perform app.mesa_exigir_configurar(c);
  s := app.sala_tomar(v_unidad, p_sala, null);
  if p_devolver is null or jsonb_typeof(p_devolver) <> 'object'
     or jsonb_typeof(coalesce(p_devolver -> 'casillas', '[]')) <> 'array'
     or jsonb_typeof(coalesce(p_devolver -> 'excepciones', '[]')) <> 'array'
     or jsonb_array_length(coalesce(p_devolver -> 'casillas', '[]')) > 21 * 8
     or jsonb_array_length(coalesce(p_devolver -> 'excepciones', '[]')) > 500 then
    raise exception 'Revisa lo que se regresa' using errcode = '22023';
  end if;
  for e in select x from jsonb_array_elements(coalesce(p_devolver -> 'casillas', '[]')) x loop
    if jsonb_typeof(e) <> 'object' or jsonb_typeof(e -> 'dia') <> 'number'
       or (e ->> 'dia')::numeric not in (1, 2, 3, 4, 5, 6, 7)
       or coalesce(e ->> 'turno', '') not in ('matutino', 'vespertino', 'nocturno')
       or coalesce(e ->> 'servicio', '') !~ v_uuid then
      raise exception 'Revisa lo que se regresa' using errcode = '22023';
    end if;
  end loop;
  for e in select x from jsonb_array_elements(coalesce(p_devolver -> 'excepciones', '[]')) x loop
    if jsonb_typeof(e) <> 'object' or coalesce(e ->> 'id', '') !~ v_uuid or coalesce(e ->> 'servicio', '') !~ v_uuid then
      raise exception 'Revisa lo que se regresa' using errcode = '22023';
    end if;
  end loop;
  for e in select x from jsonb_array_elements(coalesce(p_devolver -> 'casillas', '[]')) x loop
    v_sh := (app.servicio_hospital_que_opera(v_unidad, (e ->> 'servicio')::uuid)).id;
    continue when s.admite = 'lista' and not exists (
      select from public.sala_servicios_permitidos p
       where p.unidad_id = v_unidad and p.sala_id = s.id and p.servicio_hospital_id = v_sh and p.anulado_en is null);
    update public.sala_semana_tipo t set asignacion = 'servicio', servicio_hospital_id = v_sh, actualizado_en = now()
     where t.unidad_id = v_unidad and t.sala_id = s.id and t.dia_semana = (e ->> 'dia')::int
       and t.turno = (e ->> 'turno')::public.turno_quirurgico and t.asignacion = 'colegiada';
    get diagnostics n = row_count;
    v_casillas := v_casillas + n;
  end loop;
  for e in select x from jsonb_array_elements(coalesce(p_devolver -> 'excepciones', '[]')) x loop
    v_sh := (app.servicio_hospital_que_opera(v_unidad, (e ->> 'servicio')::uuid)).id;
    continue when s.admite = 'lista' and not exists (
      select from public.sala_servicios_permitidos p
       where p.unidad_id = v_unidad and p.sala_id = s.id and p.servicio_hospital_id = v_sh and p.anulado_en is null);
    update public.sala_excepciones x set asignacion = 'servicio', servicio_hospital_id = v_sh
     where x.id = (e ->> 'id')::uuid and x.unidad_id = v_unidad and x.sala_id = s.id
       and x.asignacion = 'colegiada' and x.anulada_en is null and x.fecha >= v_hoy;
    get diagnostics n = row_count;
    v_excepciones := v_excepciones + n;
  end loop;
  update public.salas x set actualizado_en = now()
   where x.id = s.id and x.unidad_id = v_unidad
  returning x.version into v_version;
  return jsonb_build_object('version', v_version, 'casillas', v_casillas, 'excepciones', v_excepciones);
end $$;

do $$
declare
  f text;
begin
  foreach f in array array['app.fn_mesa_guardar_dias_sala(uuid, jsonb, integer)',
                           'app.fn_mesa_guardar_permitidos(uuid, boolean, jsonb, integer)',
                           'app.fn_mesa_devolver_tramos(uuid, jsonb)'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
