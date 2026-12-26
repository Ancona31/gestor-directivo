-- 1465 · Quirófano: días, servicios, cierres y festivos sin pisarse (fase 1 de guardados, pieza 11 y los festivos de la
-- 12; docs/propuestas/fase-1-guardados.md). Parte de las versiones vigentes; parámetros nuevos, opcionales y al final.
--
--  · Días y turnos de una sala, y servicios que pueden usarla: son listas. Se aplica lo que la persona abrió, cerró,
--    puso o quitó sobre lo de ahora; no se rechaza lo que no chocaba. Pasar de «Todos» a una lista (o al revés) es un
--    solo dato: si otra persona ya lo cambió, choca.
--  · «Deshacer» regresa lo que ESE guardado reemplazó en la base: cada función contesta qué cambió. Si no cambió nada,
--    no hay qué deshacer; si otra persona ya lo cambió, no se pisa.
--  · Deshacer los servicios de una sala eran dos pasos (la lista y lo que se soltó): p_devolver los junta en uno.
--  · Cerrar una fecha que otra persona ya cerró dice con qué motivo quedó. Festivos: choca solo el mismo día.
--  · p_clave: repetir contesta lo mismo sin guardar otra vez, si lo que dejó sigue ahí; si otra persona ya lo cambió, choca
--    (app.quirofano_revisar, 1463). En las listas cuenta solo lo que esa persona puso y quitó. También con el
--    interruptor apagado; lo demás, sin p_visto o apagado, como antes.
--
-- Varias unidades: la unidad sale de la sesión y la sala, el cierre o el día se buscan en ella antes de comparar.

-- «6:matutino» → {"dia": 6, "turno": "matutino"}, como las manda la pantalla.
create function app.casillas_visto(p_casillas text[]) returns jsonb
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('dia', split_part(x, ':', 1)::int, 'turno', split_part(x, ':', 2)) order by x), '[]')
    from unnest(p_casillas) x
$$;
revoke all on function app.casillas_visto(text[]) from public, anon, authenticated, service_role;

drop function app.fn_mesa_guardar_dias_sala(uuid, jsonb, integer);
create function app.fn_mesa_guardar_dias_sala(
  p_sala uuid, p_abiertos jsonb, p_version integer default null,
  p_visto jsonb default null, p_clave uuid default null)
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
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('quirofano');
  v_antes text[];
  v_cambios jsonb;
  v_ultimo uuid;
  v_repetido jsonb;
begin
  perform app.mesa_exigir_configurar(c);
  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object' or p_visto - 'abiertos' <> '{}'
                               or jsonb_typeof(p_visto -> 'abiertos') is distinct from 'array') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  s := app.sala_tomar(v_unidad, p_sala);
  v_repetido := app.guardado_repetido(p_clave, 'mesa_guardar_dias_sala', jsonb_build_array(p_sala, p_abiertos));
  if v_repetido is not null and p_visto is null then
    return v_repetido;
  end if;
  v_protegido := v_protegido or v_repetido is not null;
  if not v_protegido then
    s := app.sala_tomar(v_unidad, p_sala, p_version);
  end if;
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
  v_antes := array(select d.d || ':' || t.t
                     from generate_series(1, 7) d (d)
                     cross join unnest(enum_range(null::public.turno_quirurgico)) t (t)
                     left join public.sala_semana_tipo st
                       on st.unidad_id = v_unidad and st.sala_id = s.id and st.dia_semana = d.d and st.turno = t.t
                    where app.mesa_casilla_abierta(s, d.d, t.t, st.asignacion) order by d.d, t.t);
  -- Lo que la persona abrió y cerró, sobre los turnos que abren ahora.
  if v_protegido then
    v_abre := app.lista_protegida('quirofano',
      array(select (x ->> 'dia') || ':' || (x ->> 'turno') from jsonb_array_elements(p_visto -> 'abiertos') x), v_antes, v_abre);
  end if;
  -- Qué se cierra, con el servicio que tenía cada turno, para «Deshacer».
  v_cambios := jsonb_build_object(
    'cerradas', coalesce((select jsonb_agg(jsonb_build_object('dia', split_part(a, ':', 1)::int, 'turno', split_part(a, ':', 2),
                                                              'servicio', st.servicio_hospital_id) order by a)
                            from unnest(v_antes) a
                            left join public.sala_semana_tipo st
                              on st.unidad_id = v_unidad and st.sala_id = s.id and st.dia_semana = split_part(a, ':', 1)::int
                             and st.turno::text = split_part(a, ':', 2)
                           where not a = any (v_abre)), '[]'),
    'cambio', not (v_antes <@ v_abre and v_abre <@ v_antes));
  if v_protegido and not (v_cambios ->> 'cambio')::boolean then
    return coalesce(v_repetido, app.guardado_listo(p_clave, v_cambios || jsonb_build_object('version', s.version)));
  end if;
  if v_repetido is not null then
    -- Alguien regresó un turno que esta persona abrió o cerró: el último de esos dice quién.
    select st.id into v_ultimo from public.sala_semana_tipo st
     where st.unidad_id = v_unidad and st.sala_id = s.id
       and ((st.dia_semana || ':' || st.turno) = any (v_antes)) <> ((st.dia_semana || ':' || st.turno) = any (v_abre))
     order by st.actualizado_en desc, st.id limit 1;
    perform app.quirofano_revisar(v_repetido, 'public.sala_semana_tipo', v_ultimo, p_visto,
      jsonb_build_object('abiertos', app.casillas_visto(v_antes)), jsonb_build_object('abiertos', app.casillas_visto(v_abre)),
      '{"abiertos": ["asignacion"]}',
      case when p_version is not null then 'La sala cambió mientras la editabas; vuelve a cargar' end);
  end if;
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
  return app.guardado_listo(p_clave, v_cambios || jsonb_build_object('version', v_version));
end $$;
revoke all on function app.fn_mesa_guardar_dias_sala(uuid, jsonb, integer, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_mesa_guardar_dias_sala(uuid, jsonb, integer, jsonb, uuid) to authenticated;

-- Los servicios de una sala como un solo dato: con «Todos» la lista no cuenta.
create function app.sala_servicios_visto(p_todos boolean, p_servicios text[]) returns jsonb
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select jsonb_build_object('todos', p_todos, 'servicios',
    case when p_todos then '[]'::jsonb
         else (select coalesce(jsonb_agg(distinct x order by x), '[]') from unnest(p_servicios) x) end)
$$;
revoke all on function app.sala_servicios_visto(boolean, text[]) from public, anon, authenticated, service_role;

drop function app.fn_mesa_guardar_permitidos(uuid, boolean, jsonb, integer);
create function app.fn_mesa_guardar_permitidos(
  p_sala uuid, p_todos boolean, p_servicios jsonb, p_version integer default null,
  p_visto jsonb default null, p_clave uuid default null, p_devolver jsonb default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.mesa_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_propia uuid;
  r jsonb;
  n integer;
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('quirofano');
  s public.salas;
  v_ahora jsonb;
  v_nuevo jsonb;
  v_visto jsonb;
  v_hay text[];
  v_lista text[];
  v_ultimo public.sala_servicios_permitidos;
  v_en_sala boolean;
  v_cambia boolean := true;
  v_repetido jsonb;
begin
  perform app.mesa_exigir_configurar(c);
  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object' or p_visto - '{todos,servicios}'::text[] <> '{}'
                               or jsonb_typeof(p_visto -> 'todos') is distinct from 'boolean'
                               or jsonb_typeof(coalesce(p_visto -> 'servicios', '[]')) <> 'array') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  s := app.sala_tomar(v_unidad, p_sala);
  v_repetido := app.guardado_repetido(p_clave, 'mesa_guardar_permitidos', jsonb_build_array(p_sala, p_todos, p_servicios, p_devolver));
  if v_repetido is not null and p_visto is null then
    return v_repetido;
  end if;
  v_protegido := v_protegido or v_repetido is not null;
  v_hay := array(select p.servicio_hospital_id::text from public.sala_servicios_permitidos p
                  where p.unidad_id = v_unidad and p.sala_id = s.id and p.anulado_en is null);
  v_ahora := app.sala_servicios_visto(s.admite = 'todos', v_hay);
  if v_protegido and p_todos is not null and jsonb_typeof(coalesce(p_servicios, '[]')) = 'array' then
    v_visto := app.sala_servicios_visto((p_visto ->> 'todos')::boolean,
                 array(select jsonb_array_elements_text(coalesce(p_visto -> 'servicios', '[]'))));
    v_lista := array(select jsonb_array_elements_text(coalesce(p_servicios, '[]')));
    v_nuevo := app.sala_servicios_visto(p_todos, v_lista);
    if not (p_todos or (v_visto ->> 'todos')::boolean or s.admite = 'todos') then
      v_lista := app.lista_protegida('quirofano', array(select jsonb_array_elements_text(v_visto -> 'servicios')), v_hay, v_lista);
      p_servicios := to_jsonb(v_lista);
      v_cambia := not (v_lista <@ v_hay and v_hay <@ v_lista);
      if v_repetido is not null and cardinality(v_lista) > 0 then
        v_nuevo := app.sala_servicios_visto(false, v_lista);  -- de la lista, solo lo que puso y quitó
      end if;
    end if;
    -- Pasar de «Todos» a una lista, o al revés, es un solo dato. También si entre los dos quitarían todos los servicios.
    if p_todos or (v_visto ->> 'todos')::boolean or s.admite = 'todos' or cardinality(v_lista) = 0
       or v_repetido is not null and v_cambia then
      -- Quién: el último cambio, de «Todos» o de la lista. Al repetir, el del servicio que esta persona puso o quitó.
      select * into v_ultimo from public.sala_servicios_permitidos p
       where p.unidad_id = v_unidad and p.sala_id = s.id
       order by v_repetido is not null and (p.servicio_hospital_id::text = any (v_hay)) <> (p.servicio_hospital_id::text = any (v_lista)) desc,
                coalesce(p.anulado_en, p.creado_en) desc, p.anulado_en is not null, p.id limit 1;
      v_en_sala := v_ultimo.id is null or s.admite = 'todos'
        or (v_repetido is null or p_todos)
           and coalesce((app.guardado_ultimo_cambio('public.salas', s.id, '{admite}') ->> 'en')::timestamptz
                    > coalesce(v_ultimo.anulado_en, v_ultimo.creado_en), false);
      v_cambia := app.quirofano_revisar(v_repetido,
        case when v_en_sala then 'public.salas' else 'public.sala_servicios_permitidos' end,
        case when v_en_sala then s.id else v_ultimo.id end,
        jsonb_build_object('servicios', v_visto),
        jsonb_build_object('servicios', v_ahora), jsonb_build_object('servicios', v_nuevo),
        case when v_en_sala then '{"servicios": ["admite"]}'::jsonb
             else '{"servicios": ["anulado_en", "servicio_hospital_id"]}' end,
        case when p_version is not null then 'La sala cambió mientras la editabas; vuelve a cargar' end) = 'guardar';
    end if;
    if not v_cambia then
      return coalesce(v_repetido, app.guardado_listo(p_clave, jsonb_build_object('version', s.version, 'cambio', false)));
    end if;
  end if;
  -- Primero lo de siempre (sus validaciones y lo que suelta); si la sala queda propia con cirugías
  -- futuras de otros servicios, se niega todo (nada queda guardado).
  r := app.fn_mesa_guardar_permitidos_1187(p_sala, p_todos, p_servicios, case when not v_protegido then p_version end);
  v_propia := app.sala_propia_de(v_unidad, p_sala);
  if v_propia is not null then
    select count(*) into n from public.programaciones_quirofano p
     where p.unidad_id = v_unidad and p.sala_id = p_sala and p.liberada_en is null
       and p.fecha >= app.hoy_de_la_unidad(v_unidad) and p.servicio_hospital_id <> v_propia;
    if n > 0 then
      raise exception 'Esa sala tiene % cirugía(s) de otros servicios; muévelas o libéralas antes', n
        using errcode = 'P0001', hint = 'ajenas';
    end if;
  end if;
  if p_devolver is not null then
    -- «Deshacer», en el mismo paso: lo que se había soltado vuelve a su servicio si sigue en «Colegiada».
    r := r || jsonb_build_object('version', app.fn_mesa_devolver_tramos(p_sala, p_devolver) -> 'version');
  end if;
  v_nuevo := app.sala_servicios_visto(p_todos, array(select p.servicio_hospital_id::text from public.sala_servicios_permitidos p
    where p.unidad_id = v_unidad and p.sala_id = p_sala and p.anulado_en is null));
  r := r || jsonb_build_object('antes', v_ahora, 'despues', v_nuevo, 'cambio', v_ahora <> v_nuevo);
  -- Una respuesta muy larga no se guarda completa: si se repite, dice que quedó, sin «Deshacer».
  perform app.guardado_listo(p_clave, case when length(r::text) <= 2000 then r
    else jsonb_build_object('version', r -> 'version', 'cambio', false) end);
  return r;
end $$;
revoke all on function app.fn_mesa_guardar_permitidos(uuid, boolean, jsonb, integer, jsonb, uuid, jsonb) from public, anon, service_role;
grant execute on function app.fn_mesa_guardar_permitidos(uuid, boolean, jsonb, integer, jsonb, uuid, jsonb) to authenticated;

comment on function app.fn_mesa_devolver_tramos(uuid, jsonb) is
  'guardado: solo regresa a su servicio lo que sigue en «Colegiada»; no toca lo que otra persona cerró o repartió';

drop function app.fn_quitar_sala(uuid);
create function app.fn_quitar_sala(p_sala uuid, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  v_anfitrion uuid := app.quirofano_exigir_configurar(v_unidad);
  v_repetido jsonb;
  s public.salas;
  n integer;
begin
  v_repetido := app.guardado_repetido(p_clave, 'quitar_sala', to_jsonb(p_sala));
  if v_repetido is not null then
    -- Ya la había quitado: si alguien la restauró, se le dice.
    select * into s from public.salas x where x.id = p_sala and x.unidad_id = v_unidad for update;
    perform app.quirofano_revisar(v_repetido, 'public.salas', s.id, '{"quitada": false}',
      jsonb_build_object('quitada', s.quitada_en is not null), '{"quitada": true}', '{"quitada": ["quitada_en"]}');
    return v_repetido;
  end if;
  s := app.sala_tomar(v_unidad, p_sala);
  n := app.programaciones_vivas(v_unidad, s.id, null, null, null, true);
  if n = 1 then
    raise exception 'La % tiene 1 cirugía programada; muévela o cancélala primero.', s.nombre
      using errcode = 'P0001';
  elsif n > 1 then
    raise exception 'La % tiene % cirugías programadas; muévelas o cancélalas primero.', s.nombre, n
      using errcode = 'P0001';
  end if;
  update public.salas x set quitada_en = now() where x.id = s.id returning * into s;
  return app.guardado_listo(p_clave, jsonb_build_object('quitada', s.quitada_en));
end $$;
revoke all on function app.fn_quitar_sala(uuid, uuid) from public, anon, service_role;
grant execute on function app.fn_quitar_sala(uuid, uuid) to authenticated;
comment on function app.fn_quitar_sala(uuid, uuid) is
  'guardado: no pierde nada; la sala se restaura tal como estaba y la que ya quitó otra persona se rechaza; repetida, choca si ya la restauraron';

drop function app.fn_ms_restaurar_sala(uuid);
create function app.fn_ms_restaurar_sala(p_sala uuid, p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  s public.salas;
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('quirofano');
  v_repetido jsonb;
begin
  if v_unidad is null then
    raise exception 'Sin acceso a Quirófano' using errcode = '42501';
  end if;
  perform app.quirofano_exigir_configurar(v_unidad);
  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object' or p_visto - '{quitada}'::text[] <> '{}') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'ms_restaurar_sala', to_jsonb(p_sala));
  if v_repetido is not null and p_visto is null then
    return v_repetido;
  end if;
  v_protegido := v_protegido or v_repetido is not null;
  select * into s from public.salas x
   where x.id = p_sala and x.unidad_id = v_unidad and (x.quitada_en is not null or v_protegido)
     for update;
  if s.id is null then
    raise exception 'Sala no encontrada' using errcode = 'P0002';
  end if;
  -- «Deshacer»: si otra persona ya la restauró, no hay nada que hacer; si la quitó otra vez, así se queda.
  if v_protegido and app.quirofano_revisar(v_repetido, 'public.salas', s.id, p_visto, jsonb_build_object('quitada', s.quitada_en),
       '{"quitada": null}', '{"quitada": ["quitada_en"]}') = 'igual' then
    return coalesce(v_repetido, app.guardado_listo(p_clave, jsonb_build_object('salaId', s.id, 'nombre', s.nombre, 'version', s.version)));
  end if;
  if exists (select from public.salas x
              where x.unidad_id = v_unidad and x.quitada_en is null and x.id <> s.id
                and lower(x.nombre) = lower(s.nombre)) then
    raise exception 'Ya hay otra sala que se llama «%»; cámbiale el nombre antes', s.nombre
      using errcode = '23505';
  end if;
  update public.salas x set quitada_en = null
   where x.id = s.id and x.unidad_id = v_unidad
  returning * into s;
  return app.guardado_listo(p_clave, jsonb_build_object('salaId', s.id, 'nombre', s.nombre, 'version', s.version));
end $$;
revoke all on function app.fn_ms_restaurar_sala(uuid, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_ms_restaurar_sala(uuid, jsonb, uuid) to authenticated;

drop function app.fn_ms_cerrar_fecha(uuid, date, public.turno_quirurgico, text);
create function app.fn_ms_cerrar_fecha(
  p_sala uuid, p_fecha date, p_turno public.turno_quirurgico default null, p_motivo text default null,
  p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  s public.salas;
  x public.sala_excepciones;
  n integer;
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('quirofano');
  v_repetido jsonb;
begin
  s := app.ms_tomar_sala(p_sala, null, false);
  if p_fecha is null then
    raise exception 'Elige la fecha' using errcode = '22023';
  end if;
  if p_fecha < app.hoy_de_la_unidad(v_unidad) then
    raise exception 'Esa fecha ya pasó' using errcode = 'P0001', hint = 'pasado';
  end if;
  if length(coalesce(v_motivo, '')) > 200 then
    raise exception 'El motivo cabe en 200 letras' using errcode = '22023';
  end if;
  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object' or p_visto - '{cierre}'::text[] <> '{}') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'ms_cerrar_fecha', jsonb_build_array(p_sala, p_fecha, p_turno, v_motivo));
  if v_repetido is not null and p_visto is null then
    return v_repetido;
  end if;
  perform app.mesa_bloquear_turno(s.id, p_fecha);
  if v_repetido is not null then
    -- Antes de ver si tiene cirugías: si alguien quitó el cierre, pudo ponerlas. Sin motivo mío, el suyo se queda.
    select * into x from public.sala_excepciones e
     where e.unidad_id = v_unidad and e.sala_id = s.id and e.fecha = p_fecha and e.anulada_en is null
       and e.asignacion = 'cerrada' and e.turno is not distinct from p_turno;
    perform app.quirofano_revisar(v_repetido, 'public.sala_excepciones', coalesce(x.id, (v_repetido ->> 'excepcion_id')::uuid), p_visto,
      jsonb_build_object('cierre', case when x.id is not null then jsonb_build_object('motivo', x.motivo) end),
      jsonb_build_object('cierre', jsonb_build_object('motivo', coalesce(v_motivo, x.motivo))), '{"cierre": ["motivo", "fecha", "anulada_en"]}',
      -- Apagado, el motivo de otra persona no se cambia desde aquí; una fecha que ya abrió sí se puede cerrar otra vez.
      case when x.id is not null then 'El cierre cambió; vuelve a cargar' end);
    return v_repetido;
  end if;
  select count(*) into n from public.programaciones_quirofano p
   where p.unidad_id = v_unidad and p.sala_id = s.id and p.fecha = p_fecha and p.liberada_en is null
     and (p_turno is null or p.turno = p_turno);
  if n > 0 then
    raise exception 'Esa sala tiene % cirugía(s) ese día; muévelas o libéralas antes', n
      using errcode = 'P0001', hint = 'con_cirugias';
  end if;
  if exists (select from public.mesa_prestamos r
              where r.unidad_id = v_unidad and r.sala_id = s.id and r.fecha = p_fecha and r.recuperado_en is null
                and (p_turno is null or r.turno = p_turno)) then
    raise exception 'Esa sala tiene un espacio prestado ese día; recupéralo antes' using errcode = 'P0001', hint = 'con_prestamo';
  end if;
  select * into x from public.sala_excepciones e
   where e.unidad_id = v_unidad and e.sala_id = s.id and e.fecha = p_fecha and e.anulada_en is null
     and e.asignacion = 'cerrada' and e.turno is not distinct from p_turno;
  if x.id is not null then
    -- Ya cerrada por otra persona: con otro motivo, se dice cuál. Sin motivo mío, el suyo se queda.
    if v_protegido and app.quirofano_revisar(v_repetido, 'public.sala_excepciones', x.id, p_visto,
         jsonb_build_object('cierre', jsonb_build_object('motivo', x.motivo)),
         jsonb_build_object('cierre', jsonb_build_object('motivo', coalesce(v_motivo, x.motivo))),
         '{"cierre": ["motivo", "fecha"]}') = 'guardar' then
      update public.sala_excepciones e set motivo = coalesce(v_motivo, e.motivo) where e.id = x.id and e.unidad_id = v_unidad
      returning * into x;
    end if;
    return app.guardado_listo(p_clave, jsonb_build_object('excepcion_id', x.id, 'version', x.version, 'repetido', true));
  end if;
  insert into public.sala_excepciones (unidad_id, servicio_id, sala_id, fecha, turno, asignacion, motivo, creada_por)
  values (v_unidad, s.servicio_id, s.id, p_fecha, p_turno, 'cerrada', v_motivo,
          (select y.id from public.personal y where y.id = app.personal_actual() and y.unidad_id = v_unidad))
  returning * into x;
  return app.guardado_listo(p_clave, jsonb_build_object('excepcion_id', x.id, 'version', x.version, 'repetido', false));
end $$;
revoke all on function app.fn_ms_cerrar_fecha(uuid, date, public.turno_quirurgico, text, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_ms_cerrar_fecha(uuid, date, public.turno_quirurgico, text, jsonb, uuid) to authenticated;

drop function app.fn_ms_quitar_cierre(uuid, integer);
create function app.fn_ms_quitar_cierre(
  p_excepcion uuid, p_version integer default null,
  p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  x public.sala_excepciones;
  y public.sala_excepciones;
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('quirofano');
  v_repetido jsonb;
begin
  if v_unidad is null then
    raise exception 'Sin acceso a Quirófano' using errcode = '42501';
  end if;
  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object' or p_visto - '{cierre}'::text[] <> '{}') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'ms_quitar_cierre', to_jsonb(p_excepcion));
  if v_repetido is not null and p_visto is null then
    return v_repetido;
  end if;
  v_protegido := v_protegido or v_repetido is not null;
  select * into x from public.sala_excepciones e
   where e.id = p_excepcion and e.unidad_id = v_unidad and e.asignacion = 'cerrada' and (e.anulada_en is null or v_protegido)
     for update;
  if x.id is null then
    raise exception 'Cierre no encontrado' using errcode = 'P0002';
  end if;
  perform app.ms_tomar_sala(x.sala_id, null, false);
  if x.anulada_en is not null then
    -- Ya se había quitado: si alguien la cerró otra vez, cuenta ese cierre, que es otro renglón.
    select e.* into y from public.sala_excepciones e
     where e.unidad_id = v_unidad and e.sala_id = x.sala_id and e.fecha = x.fecha and e.turno is not distinct from x.turno
       and e.asignacion = 'cerrada' and e.anulada_en is null for update;
    if y.id is not null then
      x := y;
    end if;
  end if;
  if v_protegido and app.quirofano_revisar(v_repetido, 'public.sala_excepciones', x.id, p_visto,
       jsonb_build_object('cierre', case when x.anulada_en is null then jsonb_build_object('motivo', x.motivo) end),
       '{"cierre": null}', '{"cierre": ["motivo", "anulada_en"]}',
       case when p_version is not null then 'El cierre cambió; vuelve a cargar' end) = 'igual' then
    return coalesce(v_repetido, app.guardado_listo(p_clave,
      jsonb_build_object('excepcion_id', x.id, 'version', x.version, 'quitado', true, 'cambio', false)));
  end if;
  if not v_protegido and p_version is not null and x.version <> p_version then
    raise exception 'El cierre cambió; vuelve a cargar' using errcode = 'PT409', hint = 'conflicto_version';
  end if;
  update public.sala_excepciones set anulada_en = now() where id = x.id and unidad_id = v_unidad returning * into x;
  return app.guardado_listo(p_clave, jsonb_build_object('excepcion_id', x.id, 'version', x.version, 'quitado', true, 'cambio', true,
    'motivo', x.motivo));
end $$;
revoke all on function app.fn_ms_quitar_cierre(uuid, integer, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_ms_quitar_cierre(uuid, integer, jsonb, uuid) to authenticated;

drop function app.fn_ms_ofrecer(uuid, boolean, integer);
create function app.fn_ms_ofrecer(
  p_sala uuid, p_ofrecer boolean, p_version integer default null,
  p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  s public.salas;
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('quirofano');
  v_repetido jsonb;
begin
  if p_ofrecer is null then
    raise exception 'Di si la sala ofrece sus espacios libres' using errcode = '22023';
  end if;
  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object' or p_visto - '{ofrece}'::text[] <> '{}') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'ms_ofrecer', jsonb_build_array(p_sala, p_ofrecer));
  if v_repetido is not null and p_visto is null then
    return v_repetido;
  end if;
  v_protegido := v_protegido or v_repetido is not null;
  s := app.ms_tomar_sala(p_sala, case when not v_protegido then p_version end, true);
  if v_protegido and app.quirofano_revisar(v_repetido, 'public.salas', s.id, p_visto, jsonb_build_object('ofrece', s.ofrece_libres),
       jsonb_build_object('ofrece', p_ofrecer), '{"ofrece": ["ofrece_libres"]}',
       case when p_version is not null then 'La sala cambió mientras la editabas; vuelve a cargar' end) = 'igual' then
    return coalesce(v_repetido, app.guardado_listo(p_clave,
      jsonb_build_object('salaId', s.id, 'ofreceLibres', s.ofrece_libres, 'version', s.version)));
  end if;
  update public.salas x set ofrece_libres = p_ofrecer, actualizado_en = now()
   where x.id = s.id and x.unidad_id = v_unidad
  returning * into s;
  return app.guardado_listo(p_clave, jsonb_build_object('salaId', s.id, 'ofreceLibres', s.ofrece_libres, 'version', s.version));
end $$;
revoke all on function app.fn_ms_ofrecer(uuid, boolean, integer, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_ms_ofrecer(uuid, boolean, integer, jsonb, uuid) to authenticated;

-- Un cambio de festivo como se compara y se enseña; el quitado lleva el nombre de fábrica, que no se escribe.
create function app.festivo_visto(f public.festivos) returns jsonb
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case when f.id is null or f.anulado_en is not null then 'null'::jsonb
              when f.cambio = 'quitado' then jsonb_build_object('cambio', f.cambio)
              else jsonb_build_object('cambio', f.cambio, 'nombre', f.nombre) end
$$;
revoke all on function app.festivo_visto(public.festivos) from public, anon, authenticated, service_role;

drop function app.fn_guardar_festivo(date, text, text, integer);
create function app.fn_guardar_festivo(
  p_fecha date, p_nombre text, p_cambio text, p_version integer default null,
  p_visto jsonb default null, p_clave uuid default null)
returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  v_servicio uuid := app.anfitrion_quirofano();
  v_nombre text := regexp_replace(btrim(coalesce(p_nombre, '')), '\s+', ' ', 'g');
  v_id uuid;
  x public.festivos;
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('quirofano');
  v_ultimo uuid;
  v_repetido jsonb;
begin
  if v_unidad is null or v_servicio is null or not app.puede_configurar_quirofano() then
    raise exception 'Solo el jefe del servicio anfitrión o su suplente' using errcode = '42501';
  end if;
  if p_fecha is null or p_fecha < date '2000-01-01' or p_fecha > date '2199-12-31' then
    raise exception 'La fecha no es válida' using errcode = '22023';
  end if;
  if p_cambio = 'quitado' then
    select f.nombre into v_nombre
      from app.festivos_de_fabrica(extract(year from p_fecha)::integer) f where f.fecha = p_fecha;
    if v_nombre is null then
      raise exception 'Ese día no es festivo de fábrica' using errcode = '22023';
    end if;
  elsif p_cambio = 'agregado' then
    if length(v_nombre) not between 1 and 80 then
      raise exception 'El nombre lleva de 1 a 80 letras' using errcode = '22023';
    end if;
  else
    raise exception 'Cambio no válido' using errcode = '22023';
  end if;

  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object' or p_visto - '{festivo}'::text[] <> '{}') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'guardar_festivo', jsonb_build_array(p_fecha, v_nombre, p_cambio));
  if v_repetido is not null and p_visto is null then
    return (v_repetido ->> 'festivo')::uuid;
  end if;
  v_protegido := v_protegido or v_repetido is not null;
  perform pg_advisory_xact_lock(hashtextextended('festivos:' || v_unidad::text || ':' || p_fecha::text, 0));
  select * into x from public.festivos f
   where f.unidad_id = v_unidad and f.fecha = p_fecha and f.anulado_en is null
     for update;
  if v_protegido then
    select f.id into v_ultimo from public.festivos f where f.unidad_id = v_unidad and f.fecha = p_fecha
     order by f.anulado_en is not null, f.anulado_en desc limit 1;
    perform app.quirofano_revisar(v_repetido, 'public.festivos', v_ultimo, p_visto, jsonb_build_object('festivo', app.festivo_visto(x)),
      jsonb_build_object('festivo', jsonb_strip_nulls(jsonb_build_object('cambio', p_cambio,
        'nombre', case when p_cambio = 'agregado' then v_nombre end))), '{"festivo": ["cambio", "nombre", "anulado_en"]}',
      'El festivo cambió mientras lo editabas; vuelve a cargar');
    if v_repetido is not null then
      return (v_repetido ->> 'festivo')::uuid;
    end if;
  end if;
  if x.id is not null then
    if x.cambio = p_cambio and x.nombre = v_nombre then
      perform app.guardado_listo(p_clave, jsonb_build_object('festivo', x.id));
      return x.id;
    end if;
    if not v_protegido and p_version is distinct from x.version then
      raise exception 'El festivo cambió mientras lo editabas; vuelve a cargar'
        using errcode = 'PT409', hint = 'conflicto_version';
    end if;
    update public.festivos set cambio = p_cambio, nombre = v_nombre where id = x.id;
    perform app.guardado_listo(p_clave, jsonb_build_object('festivo', x.id));
    return x.id;
  end if;
  insert into public.festivos (unidad_id, servicio_id, fecha, nombre, cambio)
  values (v_unidad, v_servicio, p_fecha, v_nombre, p_cambio)
  returning id into v_id;
  perform app.guardado_listo(p_clave, jsonb_build_object('festivo', v_id));
  return v_id;
end $$;
revoke all on function app.fn_guardar_festivo(date, text, text, integer, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_guardar_festivo(date, text, text, integer, jsonb, uuid) to authenticated;

drop function app.fn_anular_festivo(uuid, integer);
create function app.fn_anular_festivo(
  p_festivo uuid, p_version integer,
  p_visto jsonb default null, p_clave uuid default null)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  x public.festivos;
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('quirofano');
  v_fecha date;
  v_repetido jsonb;
begin
  if v_unidad is null or not app.puede_configurar_quirofano() then
    raise exception 'Solo el jefe del servicio anfitrión o su suplente' using errcode = '42501';
  end if;
  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object' or p_visto - '{festivo}'::text[] <> '{}') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'anular_festivo', to_jsonb(p_festivo));
  if v_repetido is not null and p_visto is null then
    return;
  end if;
  v_protegido := v_protegido or v_repetido is not null;
  if v_protegido then
    select f.fecha into v_fecha from public.festivos f where f.id = p_festivo and f.unidad_id = v_unidad;
    if v_fecha is null then
      raise exception 'Ese cambio de festivo ya no está' using errcode = 'P0002';
    end if;
    -- Se compara el día: si otra persona ya lo volvió a lo de fábrica, no hay nada que hacer.
    perform pg_advisory_xact_lock(hashtextextended('festivos:' || v_unidad::text || ':' || v_fecha::text, 0));
    select * into x from public.festivos f
     where f.unidad_id = v_unidad and f.fecha = v_fecha and f.anulado_en is null for update;
    if app.quirofano_revisar(v_repetido, 'public.festivos', x.id, p_visto, jsonb_build_object('festivo', app.festivo_visto(x)),
         '{"festivo": null}', '{"festivo": ["cambio", "nombre", "anulado_en"]}',
         'El festivo cambió mientras lo editabas; vuelve a cargar') = 'igual' then
      perform app.guardado_listo(p_clave, '{}');
      return;
    end if;
    p_festivo := x.id;
    p_version := x.version;
  end if;
  select * into x from public.festivos f
   where f.id = p_festivo and f.unidad_id = v_unidad and f.anulado_en is null
     for update;
  if not found then
    raise exception 'Ese cambio de festivo ya no está' using errcode = 'P0002';
  end if;
  if p_version is distinct from x.version then
    raise exception 'El festivo cambió mientras lo editabas; vuelve a cargar'
      using errcode = 'PT409', hint = 'conflicto_version';
  end if;
  update public.festivos set anulado_en = now() where id = x.id;
  perform app.guardado_listo(p_clave, '{}');
end $$;
revoke all on function app.fn_anular_festivo(uuid, integer, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_anular_festivo(uuid, integer, jsonb, uuid) to authenticated;

-- La regla la aplica app.quirofano_revisar: lo dice su comentario, para la revisión de guardados.
comment on function app.fn_ms_restaurar_sala(uuid, jsonb, uuid) is
  'guardado: lo compara app.quirofano_revisar (1463), también al repetir';
comment on function app.fn_ms_cerrar_fecha(uuid, date, public.turno_quirurgico, text, jsonb, uuid) is
  'guardado: lo compara app.quirofano_revisar (1463), también al repetir';
comment on function app.fn_ms_quitar_cierre(uuid, integer, jsonb, uuid) is
  'guardado: lo compara app.quirofano_revisar (1463), también al repetir';
comment on function app.fn_ms_ofrecer(uuid, boolean, integer, jsonb, uuid) is
  'guardado: lo compara app.quirofano_revisar (1463), también al repetir';
comment on function app.fn_guardar_festivo(date, text, text, integer, jsonb, uuid) is
  'guardado: lo compara app.quirofano_revisar (1463), también al repetir';
comment on function app.fn_anular_festivo(uuid, integer, jsonb, uuid) is
  'guardado: lo compara app.quirofano_revisar (1463), también al repetir';
