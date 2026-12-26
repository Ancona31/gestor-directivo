-- 1376 · Quirófano: horario, reglas y nombre de la sala sin pisarse (fase 1 de guardados, pieza 4;
-- docs/propuestas/fase-1-guardados.md). Parte de las versiones vigentes; parámetros nuevos, opcionales y al final.
--
--  · Horario: Ana cambia el matutino; Beto, el vespertino, y volvía el matutino de antes (o se le rechazaba). Ahora se
--    compara hora por hora: p_visto trae solo las que se tocaron, «jornada:turno:hora», y las demás se quedan como están.
--    La primera vez no hay renglón que apartar: los dos se forman con un candado de ese horario (el del hospital o el de
--    la sala). Volver al del hospital compara el horario propio completo, porque lo quita todo.
--  · Reglas: igual, cada una por su lado. Nombre de la sala: choca solo el nombre.
--  · fn_sala_renombrar: la usa la pantalla para poder deshacer. Dice qué nombre reemplazó en la base y si cambió algo.
--  · p_clave: repetir contesta lo mismo sin guardar otra vez, si lo que dejó sigue ahí; si otra persona ya lo cambió,
--    choca, también con el interruptor apagado y sin p_visto (app.quirofano_revisar). Lo demás, como antes.
--
-- Varias unidades: la unidad sale de la sesión y la sala se busca en ella antes de comparar.

-- Junta las dos: la primera vez, app.revisar_guardado; con una clave repetida (se perdió la respuesta y se manda lo mismo
-- otra vez), la de Base (1367): lo que se vio ya no cuenta, cuenta lo que esa persona dejó. Si sigue ahí, «igual»; si no,
-- choca, encendido o apagado.
-- `p_con_version`: apagado, volver a guardar se rechazaría hasta releer, porque llegó la versión de lo que se vio (o ahí no
-- se puede poner lo mío encima). Entonces no hay tarjeta que ofrecer: app.repetido_ya_no (conflicto_version).
-- Cómo se usa, en cada función con clave (se nombra en su comentario, «guardado: …»):
--   v_repetido := app.guardado_repetido(…);
--   v_todo := v_repetido is not null and not v_protegido;   -- apagado o sin p_visto se guardó todo, no solo lo que se tocó
--   v_protegido := v_protegido or v_repetido is not null;
--   … lo de siempre, comparando con app.quirofano_revisar(v_repetido, …) …
--   if v_repetido is not null then return v_repetido; end if;   -- antes de escribir
-- En una lista, al repetir se pregunta antes app.lista_sigue, con lo que mandó la persona sin juntar.
create function app.quirofano_revisar(
  p_repetido jsonb, p_tabla text, p_registro uuid, p_visto jsonb, p_ahora jsonb, p_nuevo jsonb, p_columnas jsonb default '{}',
  p_con_version boolean default false)
returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_repetido is null then
    return app.revisar_guardado('quirofano', p_tabla, p_registro, p_visto, p_ahora, p_nuevo, p_columnas);
  end if;
  if p_con_version and not app.guardados_protegidos('quirofano') then
    perform app.repetido_ya_no(app.datos_que_ya_no(p_ahora, p_nuevo) is not null);
  end if;
  perform app.revisar_repetido(p_tabla, p_registro, p_ahora, p_nuevo, p_columnas);
  return 'igual';
end $$;
revoke all on function app.quirofano_revisar(jsonb, text, uuid, jsonb, jsonb, jsonb, jsonb, boolean)
  from public, anon, authenticated, service_role;

-- La zona del hospital, para decir la hora del cambio.
create or replace function app.mesa_configuracion()
returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s jsonb := app.mesa_sesion_json();
  v_unidad uuid := (s ->> 'unidad')::uuid;
  r jsonb;
begin
  r := app.mesa_configuracion_1155();
  if r is null or v_unidad is null or jsonb_typeof(r -> 'reglas') <> 'object' then
    return r;
  end if;
  return jsonb_set(r, '{reglas,tiempoSalaMin}', to_jsonb(app.ms_tiempo_sala(v_unidad)))
    || jsonb_build_object('zona', app.zona_horaria_unidad(v_unidad));
end $$;

-- El horario que vale hoy en el hospital (p_sala null) o en una sala: {«entre_semana:matutino:primera»: «08:00», …}.
create function app.mesa_horario_vigente(p_unidad uuid, p_sala uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_object_agg(j.j || ':' || f.turno || ':' || h.key, h.value)
    from unnest(enum_range(null::public.jornada_quirofano)) j (j)
    cross join app.mesa_horarios_de_fabrica() f
    left join lateral (
      select * from public.mesa_horarios x
       where x.unidad_id = p_unidad and x.anulado_en is null and x.jornada = j.j and x.turno = f.turno
         and (x.sala_id = p_sala or x.sala_id is null)
       order by x.sala_id nulls last limit 1) x on true
    cross join lateral jsonb_each(case when x.id is null
      then app.mesa_horario_json(f.papel_inicio, f.papel_fin, f.primera, f.fin_aprovechable, f.segundo_no_antes)
      else app.mesa_horario_json(x.papel_inicio, x.papel_fin, x.primera, x.fin_aprovechable, x.segundo_no_antes) end) h
$$;
revoke all on function app.mesa_horario_vigente(uuid, uuid) from public, anon, authenticated, service_role;

drop function app.fn_mesa_guardar_horario(uuid, jsonb, integer);
create function app.fn_mesa_guardar_horario(
  p_sala uuid, p_horarios jsonb, p_version integer default null,
  p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.mesa_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_anfitrion uuid := (c ->> 'anfitrion')::uuid;
  i jsonb;
  v_j public.jornada_quirofano;
  v_t public.turno_quirurgico;
  v_a0 time;
  v_a1 time;
  v_p time;
  v_f time;
  v_s time;
  v_err text;
  v_id uuid;
  n integer := 0;
  k integer := 0;
  t record;
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('quirofano');
  v_ahora jsonb;
  v_nuevo jsonb;
  v_ultimo uuid;
  v_propio boolean;
  v_todo boolean;
  v_repetido jsonb;
begin
  perform app.mesa_exigir_configurar(c);
  if p_sala is not null and not exists (select from public.salas x where x.id = p_sala and x.unidad_id = v_unidad
                                                                     and x.quitada_en is null) then
    raise exception 'Sala no encontrada' using errcode = 'P0002';
  end if;
  if p_visto is not null
     and (jsonb_typeof(p_visto) <> 'object'
          or exists (select from jsonb_object_keys(p_visto) x where x not in ('propio', 'horario')
                      and x !~ '^(entre_semana|acumulada):(matutino|vespertino|nocturno):(papelInicio|papelFin|primera|fin|segundo)$')) then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'mesa_guardar_horario', jsonb_build_array(p_sala, p_horarios));
  v_todo := v_repetido is not null and not v_protegido;
  v_protegido := v_protegido or v_repetido is not null;
  if v_protegido then
    -- La primera vez no hay renglón que apartar: quien llega después espera aquí y compara con lo que quedó.
    perform pg_advisory_xact_lock(hashtextextended('mesa_horario:' || v_unidad || ':' || coalesce(p_sala::text, 'hospital'), 0));
    v_ahora := app.mesa_horario_vigente(v_unidad, p_sala);
    if p_sala is not null then
      select x.id into v_ultimo from public.mesa_horarios x
       where x.unidad_id = v_unidad and x.sala_id = p_sala
       order by x.anulado_en is not null, x.actualizado_en desc, x.id limit 1;
      v_propio := exists (select from public.mesa_horarios x
                           where x.unidad_id = v_unidad and x.sala_id = p_sala and x.anulado_en is null);
      if p_horarios is null and not v_propio then
        return coalesce(v_repetido, app.guardado_listo(p_clave, jsonb_build_object('guardados', 0, 'recalculados', 0)));
      end if;
      if p_horarios is not null and (p_visto ? 'propio' or v_repetido is not null) then
        perform app.quirofano_revisar(v_repetido, 'public.mesa_horarios', v_ultimo, p_visto,
          jsonb_build_object('propio', v_propio), '{"propio": true}', '{"propio": ["anulado_en"]}',
          p_version is not null);
      end if;
      if p_horarios is null and (p_visto ? 'horario' or v_repetido is not null) then
        -- Quién: el del último cambio en un turno que ya no es como se vio.
        select x.id into v_ultimo from public.mesa_horarios x
         where x.unidad_id = v_unidad and x.sala_id = p_sala and x.anulado_en is null
         order by not exists (select from jsonb_each(v_ahora) z
                               where z.key like x.jornada || ':' || x.turno || ':%' and z.value is distinct from p_visto -> 'horario' -> z.key),
                  x.actualizado_en desc, x.id limit 1;
        perform app.quirofano_revisar(v_repetido, 'public.mesa_horarios', v_ultimo, p_visto,
          jsonb_build_object('horario', v_ahora), '{"horario": null}',
          '{"horario": ["papel_inicio", "papel_fin", "primera", "fin_aprovechable", "segundo_no_antes"]}',
          p_version is not null);
      end if;
    end if;
  end if;
  if not v_protegido and p_version is not null and p_version is distinct from
       (select max(x.version) from public.mesa_horarios x
         where x.unidad_id = v_unidad and x.sala_id is not distinct from p_sala and x.anulado_en is null) then
    raise exception 'Alguien más cambió el horario; vuelve a cargar' using errcode = 'PT409', hint = 'conflicto_version';
  end if;
  if p_horarios is null then
    if p_sala is null then
      raise exception 'Faltan los horarios' using errcode = '22023';
    end if;
    if v_repetido is not null then
      return v_repetido;
    end if;
    update public.mesa_horarios set anulado_en = now()
     where unidad_id = v_unidad and sala_id = p_sala and anulado_en is null;
  else
    if jsonb_typeof(p_horarios) <> 'array' or jsonb_array_length(p_horarios) = 0 or jsonb_array_length(p_horarios) > 6 then
      raise exception 'Revisa los horarios' using errcode = '22023';
    end if;
    for i in select x from jsonb_array_elements(p_horarios) x loop
      -- De este turno, solo las horas que se tocaron; las demás, las de ahora. La sala que aún va con el hospital no
      -- tiene horario que pisar: se guarda como la persona lo ve.
      if v_protegido and v_propio is not false then
        select jsonb_object_agg(x.key, i -> split_part(x.key, ':', 3)) into v_nuevo
          from jsonb_each(case when v_todo then v_ahora else p_visto end) x
         where x.key like (i ->> 'jornada') || ':' || (i ->> 'turno') || ':%';
        if v_nuevo is not null then
          select x.id into v_ultimo from public.mesa_horarios x
           where x.unidad_id = v_unidad and x.sala_id is not distinct from p_sala
             and x.jornada::text = i ->> 'jornada' and x.turno::text = i ->> 'turno'
           order by x.anulado_en is not null, x.actualizado_en desc limit 1;
          if app.quirofano_revisar(v_repetido, 'public.mesa_horarios', v_ultimo, p_visto, v_ahora, v_nuevo,
               (select jsonb_object_agg(x, jsonb_build_array(case split_part(x, ':', 3)
                         when 'papelInicio' then 'papel_inicio' when 'papelFin' then 'papel_fin' when 'fin' then 'fin_aprovechable'
                         when 'segundo' then 'segundo_no_antes' else 'primera' end)) from jsonb_object_keys(v_nuevo) x),
               p_version is not null) = 'igual' then
            v_nuevo := null;
          end if;
        end if;
        select i || coalesce(jsonb_object_agg(split_part(x.key, ':', 3), coalesce(v_nuevo -> x.key, x.value)), '{}') into i
          from jsonb_each(v_ahora) x where x.key like (i ->> 'jornada') || ':' || (i ->> 'turno') || ':%';
      end if;
      continue when v_repetido is not null;
      begin
        v_j := (i ->> 'jornada')::public.jornada_quirofano;
        v_t := (i ->> 'turno')::public.turno_quirurgico;
        v_a0 := (i ->> 'papelInicio')::time;
        v_a1 := (i ->> 'papelFin')::time;
        v_p := (i ->> 'primera')::time;
        v_f := (i ->> 'fin')::time;
        v_s := (i ->> 'segundo')::time;
      exception when others then
        raise exception 'Revisa los horarios' using errcode = '22023';
      end;
      if v_j is null or v_t is null then
        raise exception 'Revisa los horarios' using errcode = '22023';
      end if;
      v_err := app.mesa_horario_invalido(v_a0, v_a1, v_p, v_f, v_s);
      if v_err is not null then
        raise exception '%', v_err using errcode = '22023', hint = 'horario';
      end if;
      select x.id into v_id from public.mesa_horarios x
       where x.unidad_id = v_unidad and x.sala_id is not distinct from p_sala and x.jornada = v_j and x.turno = v_t
         and x.anulado_en is null for update;
      if v_protegido and v_id is not null and v_nuevo is null then
        v_id := null;
        continue;
      end if;
      if v_id is null then
        insert into public.mesa_horarios (unidad_id, servicio_id, sala_id, jornada, turno, papel_inicio, papel_fin,
                                          primera, fin_aprovechable, segundo_no_antes)
        values (v_unidad, v_anfitrion, p_sala, v_j, v_t, date_trunc('minute', v_a0), date_trunc('minute', v_a1),
                date_trunc('minute', v_p), date_trunc('minute', v_f), date_trunc('minute', v_s));
      else
        update public.mesa_horarios
           set papel_inicio = date_trunc('minute', v_a0), papel_fin = date_trunc('minute', v_a1),
               primera = date_trunc('minute', v_p), fin_aprovechable = date_trunc('minute', v_f),
               segundo_no_antes = date_trunc('minute', v_s)
         where id = v_id and unidad_id = v_unidad;
      end if;
      v_id := null;
      n := n + 1;
    end loop;
  end if;
  if v_protegido and p_horarios is not null and n = 0 then
    return coalesce(v_repetido, app.guardado_listo(p_clave, jsonb_build_object('guardados', 0, 'recalculados', 0)));
  end if;
  -- Lo apartado de hoy en adelante se acomoda al horario nuevo.
  perform app.mesa_diferir();
  for t in select distinct x.sala_id, x.fecha, x.turno from public.programaciones_quirofano x
            where x.unidad_id = v_unidad and x.liberada_en is null and x.espacio is not null and not x.hora_fija
              and x.fecha >= app.hoy_de_la_unidad(v_unidad) and (p_sala is null or x.sala_id = p_sala)
            order by 1, 2, 3 loop
    k := k + app.mesa_recalcular(v_unidad, t.sala_id, t.fecha, t.turno, (c ->> 'personal_id')::uuid);
  end loop;
  perform app.mesa_terminar();
  return app.guardado_listo(p_clave, jsonb_build_object('guardados', n, 'recalculados', k));
end $$;
revoke all on function app.fn_mesa_guardar_horario(uuid, jsonb, integer, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_mesa_guardar_horario(uuid, jsonb, integer, jsonb, uuid) to authenticated;

drop function app.fn_mesa_guardar_reglas(smallint, smallint, integer, smallint);
create function app.fn_mesa_guardar_reglas(
  p_espacios smallint, p_extra_min smallint, p_version integer default null, p_tiempo_sala smallint default null,
  p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.mesa_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  q public.quirofano_unidad;
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('quirofano');
  v_ahora jsonb;
  v_nuevo jsonb;
  v_todo boolean;
  v_repetido jsonb;
begin
  perform app.mesa_exigir_configurar(c);
  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object' or p_visto - '{espacios,extra,tiempo_sala}'::text[] <> '{}') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  if p_espacios is null or p_espacios not between 1 and 6 then
    raise exception 'Los espacios por turno van de 1 a 6' using errcode = '22023', hint = 'espacios';
  end if;
  if p_extra_min is null or p_extra_min not between 0 and 720 then
    raise exception 'El extra se ofrece si sobran de 0 a 720 minutos' using errcode = '22023', hint = 'extra';
  end if;
  if p_tiempo_sala is not null and p_tiempo_sala not between 30 and 600 then
    raise exception 'El tiempo de sala va de 30 a 600 minutos' using errcode = '22023', hint = 'tiempo_sala';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'mesa_guardar_reglas', jsonb_build_array(p_espacios, p_extra_min, p_tiempo_sala));
  v_todo := v_repetido is not null and not v_protegido;
  v_protegido := v_protegido or v_repetido is not null;
  select * into q from public.quirofano_unidad x where x.unidad_id = v_unidad for update;
  if v_protegido then
    -- Solo la regla que se tocó (la que trae p_visto); las demás se quedan como están.
    v_ahora := jsonb_build_object('espacios', q.espacios_por_turno, 'extra', q.extra_si_sobran_min, 'tiempo_sala', q.tiempo_sala_min);
    select jsonb_object_agg(x.key, x.value) into v_nuevo
      from jsonb_each(jsonb_build_object('espacios', p_espacios, 'extra', p_extra_min, 'tiempo_sala', p_tiempo_sala)) x
     where (p_visto ? x.key or v_todo) and x.value <> 'null';
    perform app.quirofano_revisar(v_repetido, 'public.quirofano_unidad', q.id, p_visto, v_ahora, coalesce(v_nuevo, '{}'),
      '{"espacios": ["espacios_por_turno"], "extra": ["extra_si_sobran_min"], "tiempo_sala": ["tiempo_sala_min"]}',
      p_version is not null);
    if v_repetido is not null then
      return v_repetido;
    end if;
    v_ahora := v_ahora || coalesce(v_nuevo, '{}');
    p_espacios := (v_ahora ->> 'espacios')::smallint;
    p_extra_min := (v_ahora ->> 'extra')::smallint;
    p_tiempo_sala := (v_ahora ->> 'tiempo_sala')::smallint;
  elsif p_version is not null and q.version <> p_version then
    raise exception 'Alguien más cambió las reglas; vuelve a cargar' using errcode = 'PT409', hint = 'conflicto_version';
  end if;
  update public.quirofano_unidad
     set espacios_por_turno = p_espacios, extra_si_sobran_min = p_extra_min,
         tiempo_sala_min = coalesce(p_tiempo_sala, tiempo_sala_min)
   where id = q.id and unidad_id = v_unidad
     and (not v_protegido or (espacios_por_turno, extra_si_sobran_min, tiempo_sala_min)
                             is distinct from (p_espacios, p_extra_min, p_tiempo_sala));
  select * into q from public.quirofano_unidad x where x.unidad_id = v_unidad;
  return app.guardado_listo(p_clave, jsonb_build_object('espaciosPorTurno', q.espacios_por_turno, 'extraSiSobranMin', q.extra_si_sobran_min,
                            'tiempoSalaMin', q.tiempo_sala_min, 'version', q.version));
end $$;
revoke all on function app.fn_mesa_guardar_reglas(smallint, smallint, integer, smallint, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_mesa_guardar_reglas(smallint, smallint, integer, smallint, jsonb, uuid) to authenticated;

drop function app.fn_guardar_sala(uuid, jsonb, integer);
create function app.fn_guardar_sala(
  p_sala uuid, p_datos jsonb, p_version integer,
  p_visto jsonb default null, p_clave uuid default null)
returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  v_anfitrion uuid := app.quirofano_exigir_configurar(v_unidad);
  s public.salas;
  v_nueva boolean := p_sala is null;
  v_nombre text;
  v_turnos public.turno_quirurgico[];
  v_fija uuid;
  v_fija_antes uuid;
  v_admite public.admite_sala;
  v_permitidos uuid[];
  v_actuales uuid[];
  v_x uuid;
  k text;
  n int;
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('quirofano');
  v_repetido jsonb;
begin
  if p_datos is null or jsonb_typeof(p_datos) <> 'object' then
    raise exception 'Datos no válidos' using errcode = '22023';
  end if;
  for k in select jsonb_object_keys(p_datos) loop
    if k not in ('nombre', 'orden', 'turnos', 'opera_fin_de_semana', 'ofrece_huecos', 'fija', 'admite',
                 'permitidos') then
      raise exception 'Dato desconocido: %', k using errcode = '22023';
    end if;
  end loop;
  foreach k in array array['opera_fin_de_semana', 'ofrece_huecos'] loop
    if p_datos ? k and jsonb_typeof(p_datos -> k) <> 'boolean' then
      raise exception 'Dato no válido: %', k using errcode = '22023';
    end if;
  end loop;

  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object' or p_visto - '{nombre}'::text[] <> '{}') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'guardar_sala', jsonb_build_array(p_sala, p_datos));
  if v_repetido is not null and v_nueva then
    -- Ya la había agregado: si alguien la quitó o le cambió el nombre, se le dice. Poner lo mío sería agregar otra.
    select * into s from public.salas x where x.id = (v_repetido ->> 'sala')::uuid and x.unidad_id = v_unidad;
    perform app.repetido_ya_no(s.id is null or s.quitada_en is not null
                               or coalesce(s.nombre <> nullif(btrim(p_datos ->> 'nombre'), ''), false));
    return s.id;
  end if;
  v_protegido := v_protegido or v_repetido is not null;
  if v_nueva then
    perform pg_advisory_xact_lock(hashtextextended('quirofano_salas:' || v_unidad::text, 0));
    v_nombre := btrim(p_datos ->> 'nombre');
    if v_nombre is null or v_nombre = '' then
      n := (select count(*) from public.salas x where x.unidad_id = v_unidad and x.quitada_en is null) + 1;
      while exists (select from public.salas x where x.unidad_id = v_unidad and x.quitada_en is null
                     and lower(x.nombre) = 'sala ' || n) loop
        n := n + 1;
      end loop;
      v_nombre := 'Sala ' || n;
    end if;
    if length(v_nombre) > 40 then
      raise exception 'El nombre de la sala lleva hasta 40 letras' using errcode = '22023';
    end if;
    if exists (select from public.salas x where x.unidad_id = v_unidad and x.quitada_en is null
                and lower(x.nombre) = lower(v_nombre)) then
      raise exception 'Ya hay una sala que se llama así' using errcode = '23505';
    end if;
    insert into public.salas (unidad_id, servicio_id, nombre, orden)
    values (v_unidad, v_anfitrion, v_nombre,
            coalesce((select max(x.orden) from public.salas x where x.unidad_id = v_unidad), 0) + 1)
    returning * into s;
    insert into public.sala_semana_tipo (unidad_id, servicio_id, sala_id, dia_semana, turno, asignacion)
      select v_unidad, v_anfitrion, s.id, d, t, 'colegiada'
        from generate_series(1, 7) d cross join unnest(enum_range(null::public.turno_quirurgico)) t;
  else
    s := app.sala_tomar(v_unidad, p_sala, case when not v_protegido then p_version end);
    if v_repetido is not null then
      -- Lo que mandó, dato por dato. La lista, sin saber qué vio, debe seguir igual.
      perform app.quirofano_revisar(v_repetido, 'public.salas', s.id, p_visto,
        to_jsonb(s) || jsonb_build_object('fija', s.fija_servicio_hospital_id),
        case when p_datos ? 'nombre' then p_datos || jsonb_build_object('nombre', btrim(p_datos ->> 'nombre')) else p_datos end - 'permitidos',
        '{"fija": ["fija_servicio_hospital_id"]}', p_version is not null);
      perform app.repetido_ya_no(p_datos ? 'permitidos' and not app.lista_sigue(null,
        array(select p.servicio_hospital_id::text from public.sala_servicios_permitidos p
               where p.unidad_id = v_unidad and p.sala_id = s.id and p.anulado_en is null),
        array(select jsonb_array_elements_text(p_datos -> 'permitidos'))));
      return s.id;
    end if;
    -- Se compara solo el nombre, que es lo único que la pantalla cambia aquí.
    if v_protegido and p_datos ? 'nombre'
       and app.quirofano_revisar(v_repetido, 'public.salas', s.id, p_visto, jsonb_build_object('nombre', s.nombre),
             jsonb_build_object('nombre', btrim(p_datos ->> 'nombre'))) = 'igual' and p_datos - 'nombre' = '{}' then
      perform app.guardado_listo(p_clave, jsonb_build_object('sala', s.id));
      return s.id;
    end if;
  end if;
  v_fija_antes := s.fija_servicio_hospital_id;

  -- Nombre y orden.
  if not v_nueva and p_datos ? 'nombre' then
    v_nombre := btrim(p_datos ->> 'nombre');
    if v_nombre is null or length(v_nombre) not between 1 and 40 then
      raise exception 'Escribe el nombre de la sala (hasta 40 letras)' using errcode = '22023';
    end if;
    if exists (select from public.salas x where x.unidad_id = v_unidad and x.quitada_en is null
                and lower(x.nombre) = lower(v_nombre) and x.id <> s.id) then
      raise exception 'Ya hay una sala que se llama así' using errcode = '23505';
    end if;
    s.nombre := v_nombre;
  end if;
  if p_datos ? 'orden' then
    if jsonb_typeof(p_datos -> 'orden') <> 'number' or (p_datos ->> 'orden')::numeric not between 0 and 999
       or (p_datos ->> 'orden')::numeric <> trunc((p_datos ->> 'orden')::numeric) then
      raise exception 'Orden no válido' using errcode = '22023';
    end if;
    s.orden := (p_datos ->> 'orden')::smallint;
  end if;
  -- Turnos que opera.
  if p_datos ? 'turnos' then
    if jsonb_typeof(p_datos -> 'turnos') <> 'array'
       or exists (select from jsonb_array_elements(p_datos -> 'turnos') e
                   where jsonb_typeof(e) <> 'string' or e #>> '{}' not in ('matutino', 'vespertino', 'nocturno')) then
      raise exception 'Turnos no válidos' using errcode = '22023';
    end if;
    select coalesce(array_agg(distinct t::public.turno_quirurgico order by t::public.turno_quirurgico), '{}')
      into v_turnos from jsonb_array_elements_text(p_datos -> 'turnos') t;
    s.turnos := v_turnos;
  end if;
  if p_datos ? 'opera_fin_de_semana' then
    s.opera_fin_de_semana := (p_datos ->> 'opera_fin_de_semana')::boolean;
  end if;
  if p_datos ? 'ofrece_huecos' then
    s.ofrece_huecos := (p_datos ->> 'ofrece_huecos')::boolean;
  end if;

  -- Qué servicios la usan.
  if p_datos ? 'admite' then
    if coalesce(p_datos ->> 'admite', '') not in ('todos', 'lista') then
      raise exception 'Dato no válido: admite' using errcode = '22023';
    end if;
    v_admite := (p_datos ->> 'admite')::public.admite_sala;
    if v_admite = 'lista' and s.admite = 'todos' then
      -- Entran a la lista los que ya tienen casillas (y el fijo, si lo hay).
      insert into public.sala_servicios_permitidos (unidad_id, servicio_id, sala_id, servicio_hospital_id)
        select distinct v_unidad, v_anfitrion, s.id, x.sid
          from (select t.servicio_hospital_id sid from public.sala_semana_tipo t
                 where t.unidad_id = v_unidad and t.sala_id = s.id and t.servicio_hospital_id is not null
                union select s.fija_servicio_hospital_id) x
         where x.sid is not null
           and not exists (select from public.sala_servicios_permitidos p
                            where p.unidad_id = v_unidad and p.sala_id = s.id and p.servicio_hospital_id = x.sid
                              and p.anulado_en is null);
    end if;
    s.admite := v_admite;
  end if;
  if p_datos ? 'permitidos' then
    if jsonb_typeof(p_datos -> 'permitidos') <> 'array'
       or exists (select from jsonb_array_elements(p_datos -> 'permitidos') e
                   where jsonb_typeof(e) <> 'string'
                      or e #>> '{}' !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$') then
      raise exception 'Servicios no válidos' using errcode = '22023';
    end if;
    select coalesce(array_agg(distinct e::uuid), '{}') into v_permitidos
      from jsonb_array_elements_text(p_datos -> 'permitidos') e;
    foreach v_x in array v_permitidos loop
      perform app.servicio_hospital_que_opera(v_unidad, v_x);
    end loop;
    select coalesce(array_agg(p.servicio_hospital_id), '{}') into v_actuales
      from public.sala_servicios_permitidos p
     where p.unidad_id = v_unidad and p.sala_id = s.id and p.anulado_en is null;
    -- Los que salen: anulados y, si la sala es de lista, sus casillas a «Colegiada».
    foreach v_x in array v_actuales loop
      if not (v_x = any (v_permitidos)) then
        update public.sala_servicios_permitidos p set anulado_en = now()
         where p.unidad_id = v_unidad and p.sala_id = s.id and p.servicio_hospital_id = v_x and p.anulado_en is null;
        if s.admite = 'lista' and s.fija_servicio_hospital_id is distinct from v_x then
          perform app.sala_soltar_servicio(v_unidad, s.id, v_x);
        end if;
      end if;
    end loop;
    insert into public.sala_servicios_permitidos (unidad_id, servicio_id, sala_id, servicio_hospital_id)
      select v_unidad, v_anfitrion, s.id, x from unnest(v_permitidos) x where not (x = any (v_actuales));
  end if;

  -- ¿Fija de un solo servicio?
  if p_datos ? 'fija' then
    if jsonb_typeof(p_datos -> 'fija') = 'null' then
      v_fija := null;
    elsif jsonb_typeof(p_datos -> 'fija') = 'string'
          and p_datos ->> 'fija' ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
      v_fija := (p_datos ->> 'fija')::uuid;
      perform app.servicio_hospital_que_opera(v_unidad, v_fija);
    else
      raise exception 'Servicio no válido' using errcode = '22023';
    end if;
    s.fija_servicio_hospital_id := v_fija;
    if v_fija is not null and v_fija is distinct from v_fija_antes then
      update public.sala_semana_tipo t set asignacion = 'servicio', servicio_hospital_id = v_fija
       where t.unidad_id = v_unidad and t.sala_id = s.id;
      if v_fija_antes is null and not (p_datos ? 'ofrece_huecos') then
        s.ofrece_huecos := false;
      end if;
    elsif v_fija is null and v_fija_antes is not null and s.admite = 'lista'
          and not exists (select from public.sala_servicios_permitidos p
                           where p.unidad_id = v_unidad and p.sala_id = s.id
                             and p.servicio_hospital_id = v_fija_antes and p.anulado_en is null) then
      insert into public.sala_servicios_permitidos (unidad_id, servicio_id, sala_id, servicio_hospital_id)
      values (v_unidad, v_anfitrion, s.id, v_fija_antes);
    end if;
  end if;

  -- Al editar, la versión de la sala sube siempre (cubre su lista y su semana tipo); al agregar, solo
  -- si p_datos cambió algo de lo de fábrica.
  update public.salas x
     set nombre = s.nombre, orden = s.orden, turnos = s.turnos, opera_fin_de_semana = s.opera_fin_de_semana,
         ofrece_huecos = s.ofrece_huecos, admite = s.admite, fija_servicio_hospital_id = s.fija_servicio_hospital_id
   where x.id = s.id
     and (not v_nueva
          or (x.nombre, x.orden, x.turnos, x.opera_fin_de_semana, x.ofrece_huecos, x.admite, x.fija_servicio_hospital_id)
             is distinct from (s.nombre, s.orden, s.turnos, s.opera_fin_de_semana, s.ofrece_huecos, s.admite,
                               s.fija_servicio_hospital_id));
  perform app.guardado_listo(p_clave, jsonb_build_object('sala', s.id));
  return s.id;
end $$;
revoke all on function app.fn_guardar_sala(uuid, jsonb, integer, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_guardar_sala(uuid, jsonb, integer, jsonb, uuid) to authenticated;

create function app.fn_sala_renombrar(p_sala uuid, p_nombre text, p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  v_repetido jsonb;
  s public.salas;
begin
  perform app.quirofano_exigir_configurar(v_unidad);
  v_repetido := app.guardado_repetido(p_clave, 'sala_renombrar', jsonb_build_array(p_sala, p_nombre));
  s := app.sala_tomar(v_unidad, p_sala);
  if v_repetido is not null then
    perform app.quirofano_revisar(v_repetido, 'public.salas', s.id, p_visto, jsonb_build_object('nombre', s.nombre),
      jsonb_build_object('nombre', btrim(p_nombre)));
    return v_repetido;
  end if;
  perform app.fn_guardar_sala(p_sala, jsonb_build_object('nombre', p_nombre), null, p_visto);
  return app.guardado_listo(p_clave, jsonb_build_object('antes', s.nombre, 'cambio', s.nombre is distinct from btrim(p_nombre)));
end $$;
comment on function app.fn_sala_renombrar(uuid, text, jsonb, uuid) is
  'guardado: el nombre lo compara y lo guarda app.fn_guardar_sala, a la que llama';
revoke all on function app.fn_sala_renombrar(uuid, text, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_sala_renombrar(uuid, text, jsonb, uuid) to authenticated;

-- La regla la aplica app.quirofano_revisar: lo dice su comentario, para la revisión de guardados.
comment on function app.fn_mesa_guardar_horario(uuid, jsonb, integer, jsonb, uuid) is
  'guardado: lo compara app.quirofano_revisar (1376), también al repetir';
comment on function app.fn_mesa_guardar_reglas(smallint, smallint, integer, smallint, jsonb, uuid) is
  'guardado: lo compara app.quirofano_revisar (1376), también al repetir';
comment on function app.fn_guardar_sala(uuid, jsonb, integer, jsonb, uuid) is
  'guardado: lo compara app.quirofano_revisar (1376), también al repetir';
