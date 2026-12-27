-- 1464 · Quirófano: servicios del hospital y vigencias sin pisarse (fase 1 de guardados, pieza 5;
-- docs/propuestas/fase-1-guardados.md). Parte de las versiones vigentes; parámetros nuevos, opcionales y al final.
--
--  · Elegir los servicios: es una lista. Se aplica lo que la persona marcó y desmarcó sobre la de ahora; el que otra
--    persona acaba de agregar se queda. No choca.
--  · Quitar un servicio dice si de verdad lo quitó: a quien llega después no se le ofrece «Deshacer» lo de otra persona.
--  · Nombre, abreviatura, color, icono y si responde compromisos: choca solo el mismo dato. Ya no se rechaza el icono
--    porque alguien cambió las siglas.
--  · Vigencias: cada una por su lado; p_visto trae solo la que se tocó. configuracion_servicio la comparten Piso y
--    Acceso y su versión sube con cualquier ajuste: aquí se comparan estos datos, no la versión de la fila.
--  · p_clave: repetir contesta lo mismo sin guardar otra vez, si lo que dejó sigue ahí; si otra persona ya lo cambió, choca
--    (app.quirofano_revisar, 1463). En la lista cuenta solo lo que esa persona marcó y desmarcó. También con el
--    interruptor apagado; lo demás, sin p_visto o apagado, como antes.
--
-- Varias unidades: unidad y servicio salen de la sesión, y el renglón se busca ahí antes de comparar.

-- La zona del hospital, para decir la hora del cambio.
create or replace function app.configuracion_quirofano()
returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  v_anfitrion uuid;
  v_configura boolean;
  v_hoy date;
  q public.quirofano_unidad;
begin
  if v_unidad is null then
    raise exception 'Sin acceso a Quirófano' using errcode = '42501';
  end if;
  v_anfitrion := app.anfitrion_de(v_unidad);
  v_configura := coalesce(app.puede_configurar_quirofano(), false);
  v_hoy := app.hoy_de_la_unidad(v_unidad);
  select * into q from public.quirofano_unidad x where x.unidad_id = v_unidad;
  return jsonb_build_object(
    'estrenado', q.id is not null,
    'puede_configurar', v_configura,
    'puede_estrenar', v_anfitrion is null and coalesce(app.ambito(), '') = 'jefe'
                      and coalesce((app.jefe()).tipo = 'jefe' and (app.jefe()).servicio_id = app.servicio_id(), false),
    'hoy', v_hoy,
    'zona', app.zona_horaria_unidad(v_unidad),
    'version', coalesce(q.version, 0),
    'preparacion_min', coalesce(q.preparacion_min, 45),
    'turnos', case when q.id is null then
        (select jsonb_agg(jsonb_build_object('turno', f.turno, 'inicio', to_char(f.inicio, 'HH24:MI'),
                                             'fin', to_char(f.fin, 'HH24:MI')) order by f.turno)
           from app.turnos_quirofano_de_fabrica() f)
      else
        (select jsonb_agg(jsonb_build_object('turno', t.turno, 'inicio', to_char(t.inicio, 'HH24:MI'),
                                             'fin', to_char(t.fin, 'HH24:MI')) order by t.turno)
           from public.quirofano_turnos t where t.unidad_id = v_unidad)
      end,
    'servicio_propio', app.servicio_hospital_propio(),
    'servicios', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', h.id, 'nombre', h.nombre, 'abreviatura', h.abreviatura, 'color', h.color,
               'opera', h.opera, 'de_fabrica', h.de_fabrica, 'quitado', h.quitado_en is not null,
               'usa_plataforma', h.servicio_argus_id is not null,
               'anfitrion', h.servicio_argus_id is not distinct from v_anfitrion and h.servicio_argus_id is not null,
               'propio', h.servicio_argus_id is not null and h.servicio_argus_id = app.servicio_id()
                         and coalesce(app.ambito(), '') in ('jefe', 'personal'),
               'version', h.version)
             order by h.opera desc, h.orden, h.nombre)
        from public.servicios_hospital h
       where h.unidad_id = v_unidad and (h.quitado_en is null or v_configura)), '[]'::jsonb),
    'salas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', s.id, 'nombre', s.nombre, 'orden', s.orden, 'fija', s.fija_servicio_hospital_id,
               'admite', s.admite,
               'permitidos', coalesce((select jsonb_agg(p.servicio_hospital_id order by h.orden, h.nombre)
                                         from public.sala_servicios_permitidos p
                                         join public.servicios_hospital h
                                           on h.id = p.servicio_hospital_id and h.unidad_id = p.unidad_id
                                        where p.unidad_id = v_unidad and p.sala_id = s.id and p.anulado_en is null),
                                      '[]'::jsonb),
               'ofrece_huecos', s.ofrece_huecos, 'turnos', to_jsonb(s.turnos),
               'opera_fin_de_semana', s.opera_fin_de_semana, 'version', s.version,
               'semana', coalesce((select jsonb_agg(jsonb_build_object(
                                            'dia', t.dia_semana, 'turno', t.turno, 'asignacion', t.asignacion,
                                            'servicio_hospital_id', t.servicio_hospital_id)
                                          order by t.dia_semana, t.turno)
                                     from public.sala_semana_tipo t
                                    where t.unidad_id = v_unidad and t.sala_id = s.id), '[]'::jsonb))
             order by s.orden, s.nombre)
        from public.salas s
       where s.unidad_id = v_unidad and s.quitada_en is null), '[]'::jsonb),
    'excepciones', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', e.id, 'sala_id', e.sala_id, 'fecha', e.fecha, 'turno', e.turno,
               'asignacion', e.asignacion, 'servicio_hospital_id', e.servicio_hospital_id, 'motivo', e.motivo)
             order by e.fecha, e.turno nulls first)
        from public.sala_excepciones e
        join public.salas s on s.id = e.sala_id and s.unidad_id = e.unidad_id and s.quitada_en is null
       where e.unidad_id = v_unidad and e.anulada_en is null and e.fecha >= v_hoy), '[]'::jsonb));
end $$;

drop function app.fn_elegir_servicios_hospital(uuid[]);
create function app.fn_elegir_servicios_hospital(
  p_marcados uuid[],
  p_visto jsonb default null, p_clave uuid default null)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  v_anfitrion uuid := app.quirofano_exigir_configurar(v_unidad);
  h public.servicios_hospital;
  v_marcados uuid[] := coalesce(p_marcados, '{}');
  v_no text[] := '{}';
  v_porque text;
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('quirofano');
  v_hay text[];
  v_visto text[];
  v_ultimo uuid;
  v_repetido jsonb;
begin
  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object' or p_visto - 'marcados' <> '{}'
                               or jsonb_typeof(p_visto -> 'marcados') is distinct from 'array') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  if array_position(v_marcados, null) is not null
     or exists (select from unnest(v_marcados) m
                 where not exists (select from public.servicios_hospital x
                                    where x.id = m and x.unidad_id = v_unidad)) then
    raise exception 'Servicio no encontrado' using errcode = '22023';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'elegir_servicios_hospital', to_jsonb(v_marcados));
  perform 1 from public.servicios_hospital x where x.unidad_id = v_unidad order by x.id for update;
  v_hay := array(select x.id::text from public.servicios_hospital x where x.unidad_id = v_unidad and x.quitado_en is null);
  v_visto := case when p_visto is not null then array(select jsonb_array_elements_text(p_visto -> 'marcados')) end;
  if v_repetido is not null then
    if not app.lista_sigue(v_visto, v_hay, v_marcados::text[]) then
      -- El último que ya no está como lo dejó dice quién; primero, los que esta persona marcó o desmarcó.
      select x.id into v_ultimo from public.servicios_hospital x
       where x.unidad_id = v_unidad and (x.quitado_en is null) <> (x.id = any (v_marcados))
       order by (x.id::text = any (v_visto)) is distinct from (x.id = any (v_marcados)) desc, x.actualizado_en desc, x.id limit 1;
      perform app.quirofano_revisar(v_repetido, 'public.servicios_hospital', v_ultimo, p_visto,
        jsonb_build_object('marcados', v_hay), jsonb_build_object('marcados', v_marcados), '{"marcados": ["quitado_en"]}');
    end if;
    return;
  end if;
  if v_protegido then
    v_marcados := app.lista_protegida('quirofano', v_visto, v_hay, v_marcados::text[])::uuid[];
  end if;
  -- Primero se quitan (liberan nombres y abreviaturas), luego se marcan.
  for h in select * from public.servicios_hospital x
            where x.unidad_id = v_unidad and x.quitado_en is null and not (x.id = any (v_marcados))
            order by x.orden, x.nombre loop
    v_porque := app.servicio_hospital_no_se_quita(v_unidad, h);
    if v_porque is not null then
      v_no := v_no || v_porque;
    end if;
  end loop;
  if cardinality(v_no) > 0 then
    raise exception 'No se puede: %.', array_to_string(v_no, '. ') using errcode = 'P0001';
  end if;
  update public.servicios_hospital x set quitado_en = now()
   where x.unidad_id = v_unidad and x.quitado_en is null and not (x.id = any (v_marcados));
  for h in select * from public.servicios_hospital x
            where x.unidad_id = v_unidad and x.quitado_en is not null and x.id = any (v_marcados)
            order by x.orden, x.nombre loop
    if exists (select from public.servicios_hospital y
                where y.unidad_id = v_unidad and y.quitado_en is null and y.id <> h.id
                  and (y.abreviatura = h.abreviatura or lower(y.nombre) = lower(h.nombre))) then
      raise exception '% no se puede volver a marcar: su nombre o su abreviatura (%) ya los usa otro servicio',
        h.nombre, h.abreviatura using errcode = '23505';
    end if;
    update public.servicios_hospital x set quitado_en = null where x.id = h.id;
  end loop;
  perform app.guardado_listo(p_clave, '{}');
end $$;
revoke all on function app.fn_elegir_servicios_hospital(uuid[], jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_elegir_servicios_hospital(uuid[], jsonb, uuid) to authenticated;

drop function app.fn_quitar_servicio_hospital(uuid);
create function app.fn_quitar_servicio_hospital(p_servicio uuid, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  v_anfitrion uuid := app.quirofano_exigir_configurar(v_unidad);
  h public.servicios_hospital;
  v_porque text;
  v_repetido jsonb;
begin
  v_repetido := app.guardado_repetido(p_clave, 'quitar_servicio_hospital', to_jsonb(p_servicio));
  select * into h from public.servicios_hospital x
   where x.id = p_servicio and x.unidad_id = v_unidad for update;
  if not found then
    raise exception 'Servicio no encontrado' using errcode = 'P0002';
  end if;
  if v_repetido is not null then
    -- Ya lo había quitado: si alguien lo volvió a marcar, se le dice.
    perform app.quirofano_revisar(v_repetido, 'public.servicios_hospital', h.id, '{"quitado": false}',
      jsonb_build_object('quitado', h.quitado_en is not null), '{"quitado": true}', '{"quitado": ["quitado_en"]}');
    return v_repetido;
  end if;
  if h.quitado_en is not null then
    return app.guardado_listo(p_clave, '{"cambio": false}');
  end if;
  v_porque := app.servicio_hospital_no_se_quita(v_unidad, h);
  if v_porque is not null then
    raise exception '%.', v_porque using errcode = 'P0001';
  end if;
  update public.servicios_hospital x set quitado_en = now() where x.id = h.id;
  return app.guardado_listo(p_clave, '{"cambio": true}');
end $$;
revoke all on function app.fn_quitar_servicio_hospital(uuid, uuid) from public, anon, service_role;
grant execute on function app.fn_quitar_servicio_hospital(uuid, uuid) to authenticated;
comment on function app.fn_quitar_servicio_hospital(uuid, uuid) is
  'guardado: quitarlo otra vez deja lo mismo y lo dice, para que nadie deshaga lo que quitó otra persona; repetida, choca si ya lo regresaron';

drop function app.fn_guardar_servicio_hospital(uuid, jsonb, integer);
create function app.fn_guardar_servicio_hospital(
  p_servicio uuid, p_datos jsonb, p_version integer,
  p_visto jsonb default null, p_clave uuid default null)
returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  v_anfitrion uuid := app.quirofano_exigir_configurar(v_unidad);
  h public.servicios_hospital;
  v_nombre text;
  v_abrev text;
  v_color int;
  v_opera boolean;
  v_otro text;
  v_uso jsonb;
  k text;
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('quirofano');
  v_nuevo jsonb;
  v_repetido jsonb;
begin
  if p_datos is null or jsonb_typeof(p_datos) <> 'object' then
    raise exception 'Datos no válidos' using errcode = '22023';
  end if;
  for k in select jsonb_object_keys(p_datos) loop
    if k not in ('nombre', 'abreviatura', 'color', 'opera') then
      raise exception 'Dato desconocido: %', k using errcode = '22023';
    end if;
  end loop;
  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object' or p_visto - '{nombre,abreviatura,color,opera}'::text[] <> '{}') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'guardar_servicio_hospital', jsonb_build_array(p_servicio, p_datos));
  if v_repetido is not null and p_servicio is null then
    -- Ya lo había agregado: si alguien lo quitó o le cambió algo de eso, se le dice. Poner lo mío sería agregar otro.
    select * into h from public.servicios_hospital x where x.id = (v_repetido ->> 'servicio')::uuid and x.unidad_id = v_unidad;
    perform app.repetido_ya_no(h.id is null or h.quitado_en is not null
      or not to_jsonb(h) @> (p_datos - 'abreviatura' || jsonb_build_object('nombre', btrim(p_datos ->> 'nombre')))
      or coalesce(upper(h.abreviatura) <> upper(app.sin_acentos(btrim(p_datos ->> 'abreviatura'))), false));
    return h.id;
  end if;
  v_protegido := v_protegido or v_repetido is not null;
  if p_servicio is not null then
    select * into h from public.servicios_hospital x
     where x.id = p_servicio and x.unidad_id = v_unidad for update;
    if not found then
      raise exception 'Servicio no encontrado' using errcode = 'P0002';
    end if;
    if h.quitado_en is not null then
      raise exception 'Ese servicio está quitado; márcalo primero' using errcode = 'P0001';
    end if;
    if not v_protegido and p_version is not null and h.version <> p_version then
      raise exception 'El servicio cambió mientras lo editabas; vuelve a cargar'
        using errcode = 'PT409', hint = 'conflicto_version';
    end if;
  end if;

  v_nombre := coalesce(btrim(p_datos ->> 'nombre'), h.nombre);
  if v_nombre is null or length(v_nombre) not between 1 and 80 then
    raise exception 'Escribe el nombre del servicio (hasta 80 letras)' using errcode = '22023';
  end if;
  if p_datos ? 'abreviatura' then
    -- 1185: respeta las minúsculas del dueño («TyO», «GyO»); la primera, mayúscula.
    v_abrev := app.sin_acentos(btrim(coalesce(p_datos ->> 'abreviatura', '')));
    v_abrev := upper(left(v_abrev, 1)) || substr(v_abrev, 2);
    if v_abrev !~ '^[A-Z][A-Za-z]{1,3}$' then
      raise exception 'La abreviatura lleva de 2 a 4 letras (la primera, mayúscula)' using errcode = '22023';
    end if;
  else
    v_abrev := coalesce(h.abreviatura, app.abreviatura_libre(v_unidad, v_nombre));
  end if;
  if p_datos ? 'color' then
    if jsonb_typeof(p_datos -> 'color') <> 'number' or (p_datos ->> 'color')::numeric not in
       (0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11) then
      raise exception 'Color no válido' using errcode = '22023';
    end if;
    v_color := (p_datos ->> 'color')::int;
  else
    v_color := coalesce(h.color, app.color_libre(v_unidad));
  end if;
  if p_datos ? 'opera' then
    if jsonb_typeof(p_datos -> 'opera') <> 'boolean' then
      raise exception 'Dato no válido: opera' using errcode = '22023';
    end if;
    v_opera := (p_datos ->> 'opera')::boolean;
  else
    v_opera := coalesce(h.opera, true);
  end if;

  if v_protegido and h.id is not null then
    select coalesce(jsonb_object_agg(x.key, x.value), '{}') into v_nuevo
      from jsonb_each(jsonb_build_object('nombre', v_nombre, 'abreviatura', v_abrev, 'color', v_color, 'opera', v_opera)) x
     where p_datos ? x.key;
    if app.quirofano_revisar(v_repetido, 'public.servicios_hospital', h.id, p_visto,
         jsonb_build_object('nombre', h.nombre, 'abreviatura', h.abreviatura, 'color', h.color, 'opera', h.opera), v_nuevo, '{}',
         p_version is not null) = 'igual' then
      perform app.guardado_listo(p_clave, jsonb_build_object('servicio', h.id));
      return h.id;
    end if;
  end if;
  select x.nombre into v_otro from public.servicios_hospital x
   where x.unidad_id = v_unidad and x.quitado_en is null and upper(x.abreviatura) = upper(v_abrev)
     and x.id is distinct from h.id;
  if found then
    raise exception 'La abreviatura % ya es de %', v_abrev, v_otro using errcode = '23505';
  end if;
  if exists (select from public.servicios_hospital x
              where x.unidad_id = v_unidad and x.quitado_en is null and lower(x.nombre) = lower(v_nombre)
                and x.id is distinct from h.id) then
    raise exception 'Ya hay un servicio que se llama así' using errcode = '23505';
  end if;

  if h.id is null then
    insert into public.servicios_hospital (unidad_id, servicio_id, nombre, abreviatura, color, opera, orden)
    values (v_unidad, v_anfitrion, v_nombre, v_abrev, v_color, v_opera,
            coalesce((select max(x.orden) from public.servicios_hospital x where x.unidad_id = v_unidad), 0) + 1)
    returning * into h;
    perform app.guardado_listo(p_clave, jsonb_build_object('servicio', h.id));
    return h.id;
  end if;

  if h.opera and not v_opera then
    v_uso := app.uso_de_servicio_hospital(v_unidad, h.id);
    if app.texto_uso_servicio(v_uso) <> '' then
      raise exception '% no puede pasar a «solo asiste»: %.', h.nombre, app.texto_uso_servicio(v_uso)
        using errcode = 'P0001';
    end if;
  end if;
  update public.servicios_hospital x
     set nombre = v_nombre, abreviatura = v_abrev, color = v_color, opera = v_opera
   where x.id = h.id;
  perform app.guardado_listo(p_clave, jsonb_build_object('servicio', h.id));
  return h.id;
end $$;
revoke all on function app.fn_guardar_servicio_hospital(uuid, jsonb, integer, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_guardar_servicio_hospital(uuid, jsonb, integer, jsonb, uuid) to authenticated;

drop function app.fn_mesa_guardar_servicio(uuid, jsonb, integer);
create function app.fn_mesa_guardar_servicio(
  p_servicio_hospital uuid, p_datos jsonb, p_version integer default null,
  p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.mesa_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  h public.servicios_hospital;
  v_abrev text;
  v_otro text;
  k text;
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('quirofano');
  v_antes jsonb;
  v_nuevo jsonb;
  v_repetido jsonb;
begin
  perform app.mesa_exigir_configurar(c);
  if p_datos is null or jsonb_typeof(p_datos) <> 'object' then
    raise exception 'Revisa los datos del servicio' using errcode = '22023';
  end if;
  for k in select jsonb_object_keys(p_datos) loop
    if k not in ('icono', 'responde_compromisos', 'abreviatura') then
      raise exception 'Dato no válido: %', k using errcode = '22023';
    end if;
  end loop;
  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object' or p_visto - '{icono,responde_compromisos,abreviatura}'::text[] <> '{}') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'mesa_guardar_servicio', jsonb_build_array(p_servicio_hospital, p_datos));
  v_protegido := v_protegido or v_repetido is not null;
  select * into h from public.servicios_hospital x
   where x.id = p_servicio_hospital and x.unidad_id = v_unidad and x.quitado_en is null for update;
  if h.id is null then
    raise exception 'Servicio no encontrado' using errcode = 'P0002';
  end if;
  if not v_protegido and p_version is not null and h.version <> p_version then
    raise exception 'Alguien más cambió el servicio; vuelve a cargar' using errcode = 'PT409', hint = 'conflicto_version';
  end if;
  v_antes := jsonb_build_object('icono', h.icono, 'responde_compromisos', h.responde_compromisos, 'abreviatura', h.abreviatura);
  if p_datos ? 'icono' then
    h.icono := nullif(btrim(p_datos ->> 'icono'), '');
    if h.icono is not null and h.icono !~ '^[a-z0-9-]{1,40}$' then
      raise exception 'Icono no válido' using errcode = '22023', hint = 'icono';
    end if;
  end if;
  if p_datos ? 'responde_compromisos' then
    begin
      h.responde_compromisos := coalesce((p_datos ->> 'responde_compromisos')::boolean, false);
    exception when others then
      raise exception 'Revisa los datos del servicio' using errcode = '22023';
    end;
  end if;
  if p_datos ? 'abreviatura' then
    v_abrev := app.sin_acentos(btrim(coalesce(p_datos ->> 'abreviatura', '')));
    v_abrev := upper(left(v_abrev, 1)) || substr(v_abrev, 2);
    if v_abrev !~ '^[A-Z][A-Za-z]{1,3}$' then
      raise exception 'La abreviatura lleva de 2 a 4 letras (la primera, mayúscula)' using errcode = '22023', hint = 'abreviatura';
    end if;
    -- Primero se dice que otra persona ya la cambió; luego, que otro servicio ya la usa.
    if v_protegido then
      perform app.quirofano_revisar(v_repetido, 'public.servicios_hospital', h.id, p_visto, v_antes,
        jsonb_build_object('abreviatura', v_abrev), '{}',
        p_version is not null);
    end if;
    select x.nombre into v_otro from public.servicios_hospital x
     where x.unidad_id = v_unidad and x.quitado_en is null and upper(x.abreviatura) = upper(v_abrev) and x.id <> h.id;
    if v_otro is not null then
      raise exception 'La abreviatura % ya es de %', v_abrev, v_otro using errcode = '23505';
    end if;
    h.abreviatura := v_abrev;
  end if;
  select coalesce(jsonb_object_agg(x.key, x.value), '{}') into v_nuevo
    from jsonb_each(jsonb_build_object('icono', h.icono, 'responde_compromisos', h.responde_compromisos, 'abreviatura', h.abreviatura)) x
   where p_datos ? x.key;
  if v_protegido then
    perform app.quirofano_revisar(v_repetido, 'public.servicios_hospital', h.id, p_visto, v_antes, v_nuevo, '{}',
      p_version is not null);
  end if;
  if v_repetido is not null then
    return v_repetido;
  end if;
  update public.servicios_hospital
     set icono = h.icono, responde_compromisos = h.responde_compromisos, abreviatura = h.abreviatura
   where id = h.id and unidad_id = v_unidad and (not v_protegido or not v_antes @> v_nuevo);
  select * into h from public.servicios_hospital x where x.id = h.id and x.unidad_id = v_unidad;
  return app.guardado_listo(p_clave, jsonb_build_object('id', h.id, 'version', h.version, 'icono', h.icono, 'abreviatura', h.abreviatura,
                            'respondeCompromisos', h.responde_compromisos, 'cambio', not v_antes @> v_nuevo));
end $$;
revoke all on function app.fn_mesa_guardar_servicio(uuid, jsonb, integer, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_mesa_guardar_servicio(uuid, jsonb, integer, jsonb, uuid) to authenticated;

drop function app.fn_configurar_vigencias_externa(integer, integer, integer, integer, integer);
create function app.fn_configurar_vigencias_externa(
  p_vpo integer, p_vpa integer, p_laboratorios integer, p_espera integer, p_version integer default null,
  p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_actual public.configuracion_servicio;
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('quirofano');
  v_ahora jsonb;
  v_nuevo jsonb;
  v_todo boolean;
  v_repetido jsonb;
begin
  if not app.es_jefe() then
    raise exception 'Solo la jefatura y su suplente cambian las vigencias' using errcode = '42501';
  end if;
  if p_vpo is null or p_vpa is null or p_laboratorios is null or p_espera is null
     or p_vpo not between 1 and 12 or p_vpa not between 1 and 12 or p_laboratorios not between 1 and 12 then
    raise exception 'Cada vigencia va de 1 a 12 meses' using errcode = '22023';
  end if;
  if p_espera not between 5 and 60 then
    raise exception 'El semáforo de espera va de 5 a 60 días hábiles' using errcode = '22023';
  end if;
  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object' or p_visto - '{vpo,vpa,laboratorios,espera}'::text[] <> '{}') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'configurar_vigencias_externa', jsonb_build_array(p_vpo, p_vpa, p_laboratorios, p_espera));
  v_todo := v_repetido is not null and not v_protegido;
  v_protegido := v_protegido or v_repetido is not null;
  select * into v_actual from public.configuracion_servicio where servicio_id = v_servicio for update;
  if not found then
    raise exception 'El servicio no tiene configuración' using errcode = 'P0002';
  end if;
  if v_protegido then
    -- Solo la que se tocó (la que trae p_visto); las demás se quedan como están.
    select jsonb_build_object('vpo', x.vpo, 'vpa', x.vpa, 'laboratorios', x.laboratorios, 'espera', x.espera) into v_ahora
      from app.config_externa(v_servicio) x;
    select coalesce(jsonb_object_agg(x.key, x.value), '{}') into v_nuevo
      from jsonb_each(jsonb_build_object('vpo', p_vpo, 'vpa', p_vpa, 'laboratorios', p_laboratorios, 'espera', p_espera)) x
     where p_visto ? x.key or v_todo;
    perform app.quirofano_revisar(v_repetido, 'public.configuracion_servicio', v_servicio, p_visto, v_ahora, v_nuevo,
      '{"vpo": ["quirofano.vigencia_vpo_meses"], "vpa": ["quirofano.vigencia_vpa_meses"],
        "laboratorios": ["quirofano.vigencia_labs_meses"], "espera": ["quirofano.espera_semaforo_dias_habiles"]}',
      p_version is not null);
    if v_repetido is not null then
      return app.vigencias_externa();
    end if;
    v_ahora := v_ahora || v_nuevo;
    p_vpo := (v_ahora ->> 'vpo')::integer;
    p_vpa := (v_ahora ->> 'vpa')::integer;
    p_laboratorios := (v_ahora ->> 'laboratorios')::integer;
    p_espera := (v_ahora ->> 'espera')::integer;
  elsif p_version is not null and v_actual.version <> p_version then
    raise exception 'Alguien más cambió la configuración; vuelve a cargar' using errcode = 'PT409',
      hint = 'conflicto_version';
  end if;
  update public.configuracion_servicio
     set quirofano = quirofano || jsonb_build_object(
           'vigencia_vpo_meses', p_vpo, 'vigencia_vpa_meses', p_vpa,
           'vigencia_labs_meses', p_laboratorios, 'espera_semaforo_dias_habiles', p_espera)
   where servicio_id = v_servicio
     and (quirofano -> 'vigencia_vpo_meses', quirofano -> 'vigencia_vpa_meses',
          quirofano -> 'vigencia_labs_meses', quirofano -> 'espera_semaforo_dias_habiles')
         is distinct from (to_jsonb(p_vpo), to_jsonb(p_vpa), to_jsonb(p_laboratorios), to_jsonb(p_espera));
  perform app.guardado_listo(p_clave, '{}');
  return app.vigencias_externa();
end $$;
revoke all on function app.fn_configurar_vigencias_externa(integer, integer, integer, integer, integer, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_configurar_vigencias_externa(integer, integer, integer, integer, integer, jsonb, uuid) to authenticated;

-- La regla la aplica app.quirofano_revisar: lo dice su comentario, para la revisión de guardados.
comment on function app.fn_guardar_servicio_hospital(uuid, jsonb, integer, jsonb, uuid) is
  'guardado: lo compara app.quirofano_revisar (1463), también al repetir';
comment on function app.fn_mesa_guardar_servicio(uuid, jsonb, integer, jsonb, uuid) is
  'guardado: lo compara app.quirofano_revisar (1463), también al repetir';
comment on function app.fn_configurar_vigencias_externa(integer, integer, integer, integer, integer, jsonb, uuid) is
  'guardado: lo compara app.quirofano_revisar (1463), también al repetir';
