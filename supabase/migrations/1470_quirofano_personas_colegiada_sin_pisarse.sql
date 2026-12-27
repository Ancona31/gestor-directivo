-- 1470 · Quirófano: las personas de la colegiada sin pisarse (fase 1 de guardados, pieza 7;
-- docs/propuestas/fase-1-guardados.md). Parte de la versión vigente; parámetros nuevos, opcionales y al final.
--
-- Antes: Ana corrige el nombre y Beto, con la ficha abierta desde antes, pone otro: queda el de Beto, sin aviso (la versión
-- es de otra tabla). Y Ana cambia el cargo y a Beto se le rechaza el correo.
--
--  · p_visto: {dato: lo que se vio al abrir}, SOLO de lo que se toca, con los nombres de p_datos. Con quirófano protegido,
--    si otra persona ya cambió ese mismo dato se rechaza con lo que hay, quién y cuándo; lo distinto se queda de los dos.
--  · Nombre y papel viven en personal; lo demás, en colegiada_personas. Todo va en una sola operación: si algo choca, no
--    se guarda nada. app.fn_cambiar_datos_colegiada, de Acceso (1327), se llama igual que antes, sin lo visto.
--  · Por dónde recibe el enlace (correo, Telegram) es una lista: Ana enciende uno y Beto el otro, y quedan los dos.
--  · La bitácora no guarda los cambios de correo ni de Telegram: de esos dos se dice qué hay, sin quién.
--  · El directorio trae la zona del hospital, para decir a qué hora se cambió.
--  · p_clave: repetir contesta lo mismo sin guardar otra vez, si lo que dejó sigue ahí; si otra persona ya lo cambió,
--    choca, también con el interruptor apagado y sin p_visto (app.quirofano_revisar, 1425).
--  · Sin p_visto o con el interruptor apagado, se guarda como antes.
--
-- Varias unidades: la unidad sale de quien modera y la persona se busca en ella antes de comparar.

create function app.colegiada_canales_de(p_envio text) returns text[]
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case p_envio when 'ambos' then array['correo', 'telegram'] when 'correo' then array['correo']
                      when 'telegram' then array['telegram'] else '{}'::text[] end
$$;
create function app.colegiada_envio_de(p_canales text[]) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case when p_canales @> array['correo', 'telegram'] then 'ambos' else coalesce(p_canales[1], 'ninguno') end
$$;
revoke all on function app.colegiada_canales_de(text), app.colegiada_envio_de(text[])
  from public, anon, authenticated, service_role;

drop function app.fn_guardar_persona_colegiada(uuid, jsonb, integer);
create function app.fn_guardar_persona_colegiada(
  p_personal uuid, p_datos jsonb, p_version integer default null,
  p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  ctx record := app.colegiada_moderador_unidad();
  d jsonb := coalesce(p_datos, '{}');
  q record;
  f public.colegiada_personas;
  h public.servicios_hospital;
  v_papel text;
  v_nombre text;
  v_correo text;
  v_tg text;
  v_cargo text;
  v_envio text;
  v_acceso jsonb;
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('quirofano');
  v_ahora jsonb;
  v_nuevo jsonb;
  v_repetido jsonb;
  v_canales text[];
begin
  if jsonb_typeof(d) <> 'object' then
    raise exception 'Datos inválidos' using errcode = '22023';
  end if;
  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object'
       or p_visto - '{nombre,papel,servicio_hospital_id,cargo,correo,telegram,envio}'::text[] <> '{}') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  select * into q from app.colegiada_persona_del_panel(ctx.unidad, p_personal);
  if (q.persona).id is null then
    raise exception 'Persona no disponible en tu colegiada' using errcode = 'P0002';
  end if;
  -- Dos guardados de la misma persona a la vez se forman en fila.
  perform pg_advisory_xact_lock(hashtextextended('colegiada_persona:' || ctx.unidad::text || ':' || p_personal::text, 0));
  v_repetido := app.guardado_repetido(p_clave, 'guardar_persona_colegiada', jsonb_build_array(p_personal, d));
  -- El nombre y el papel son de Acceso, que los puede cambiar por su lado: se apartan y se leen ya apartados.
  perform from public.personal x where x.id = p_personal and x.unidad_id = ctx.unidad for no key update;
  select * into q from app.colegiada_persona_del_panel(ctx.unidad, p_personal);
  if (q.persona).id is null then
    raise exception 'Persona no disponible en tu colegiada' using errcode = 'P0002';
  end if;
  select * into f from public.colegiada_personas x
   where x.unidad_id = ctx.unidad and x.personal_id = p_personal for update;
  if f.id is not null and f.baja_en is null and not v_protegido and v_repetido is null and p_version is not null and p_version <> f.version then
    raise exception 'Alguien más cambió a esta persona' using errcode = 'PT409', hint = 'conflicto_version';
  end if;
  if f.id is not null and f.baja_en is not null then
    -- Un moderador que vuelve: su ficha anterior se reabre (la gente de la colegiada dada de baja
    -- ya no está en el panel).
    f.correo := null; f.telegram_usuario := null; f.envio_enlace := 'ninguno'; f.cargo := null;
  end if;

  h := app.colegiada_servicio_hospital(ctx.unidad,
         case when d ? 'servicio_hospital_id' and coalesce(d ->> 'servicio_hospital_id', '') ~* '^[0-9a-f-]{36}$'
              then (d ->> 'servicio_hospital_id')::uuid
              when d ? 'servicio_hospital_id' then null
              else coalesce(f.servicio_hospital_id, (app.colegiada_persona_json(ctx.unidad, q.persona, q.papel,
                                                        q.de_fabrica, null) ->> 'servicio_hospital_id')::uuid) end,
         '');
  v_papel := case when d ? 'papel' then d ->> 'papel' else q.papel end;
  if v_papel not in ('medico', 'asistente', 'moderador') or (q.papel = 'moderador') <> (v_papel = 'moderador') then
    raise exception 'El papel es médico o asistente' using errcode = '22023';
  end if;
  if v_papel = 'medico' and not h.opera then
    raise exception '% solo asiste: no tiene médicos que programen', h.nombre using errcode = '22023';
  end if;
  v_cargo := case when d ? 'cargo' then app.cargo_colegiada(d ->> 'cargo', '') else f.cargo end;
  v_correo := case when d ? 'correo' then app.correo_colegiada(d ->> 'correo', '') else f.correo end;
  v_tg := case when d ? 'telegram' then app.telegram_colegiada(d ->> 'telegram', '') else f.telegram_usuario end;
  v_envio := coalesce(case when d ? 'envio' then d ->> 'envio' end, f.envio_enlace, 'ninguno');
  if v_envio not in ('correo', 'telegram', 'ambos', 'ninguno') then
    raise exception 'Envío inválido' using errcode = '22023';
  end if;
  v_nombre := case when d ? 'nombre' then btrim(regexp_replace(coalesce(d ->> 'nombre', ''), '\s+', ' ', 'g')) end;
  if v_nombre is not null and q.papel = 'moderador' and v_nombre <> (q.persona).nombre_completo then
    raise exception 'El nombre de un moderador se cambia en su cuenta' using errcode = '22023';
  end if;

  -- Cada dato por su cuenta, en la tabla donde vive; si uno choca, no se guarda ninguno.
  if v_protegido or v_repetido is not null then
    v_ahora := app.colegiada_persona_json(ctx.unidad, q.persona, q.papel, q.de_fabrica, null);
    v_nuevo := jsonb_build_object('nombre', v_nombre, 'papel', v_papel, 'servicio_hospital_id', h.id, 'cargo', v_cargo,
                                  'correo', v_correo, 'telegram', v_tg);
    perform app.quirofano_revisar(v_repetido, 'public.personal', p_personal, p_visto, v_ahora,
      (select coalesce(jsonb_object_agg(k.key, k.value), '{}') from jsonb_each(v_nuevo) k
        where d ? k.key and k.key in ('nombre', 'papel')),
      '{"nombre": ["nombre_completo"], "papel": ["tipo"]}', p_version is not null);
    perform app.quirofano_revisar(v_repetido, 'public.colegiada_personas', f.id, p_visto, v_ahora,
      (select coalesce(jsonb_object_agg(k.key, k.value), '{}') from jsonb_each(v_nuevo) k
        where d ? k.key and k.key not in ('nombre', 'papel')),
      '{"telegram": ["telegram_usuario"]}', p_version is not null);
    -- Por dónde recibe el enlace es una lista: lo que se encendió y apagó, sobre lo de ahora.
    v_canales := app.colegiada_canales_de(v_ahora ->> 'envio');
    if d ? 'envio' and v_repetido is not null then
      if not app.lista_sigue(case when v_protegido then app.colegiada_canales_de(p_visto ->> 'envio') end, v_canales,
                             app.colegiada_canales_de(v_envio)) then
        perform app.quirofano_revisar(v_repetido, 'public.colegiada_personas', f.id, p_visto,
          jsonb_build_object('envio', v_ahora -> 'envio'), jsonb_build_object('envio', v_envio), '{"envio": ["envio_enlace"]}',
          p_version is not null);
      end if;
    elsif d ? 'envio' then
      if not p_visto ? 'envio' then
        raise exception 'Falta lo que se vio de: envio' using errcode = '22023', hint = 'falta_visto';
      end if;
      v_envio := app.colegiada_envio_de(app.lista_protegida('quirofano', app.colegiada_canales_de(p_visto ->> 'envio'),
        v_canales, app.colegiada_canales_de(v_envio)));
    end if;
  end if;

  -- Lo que también sabe Acceso (nombre, grupo y servicio de origen): por su función. Repetido y sin choque, ya está.
  if v_repetido is null and q.papel <> 'moderador'
     and (v_nombre is distinct from null and v_nombre <> (q.persona).nombre_completo
          or v_papel <> q.papel
          or h.id is distinct from f.servicio_hospital_id) then
    perform app.fn_cambiar_datos_colegiada(p_personal, case when v_nombre <> (q.persona).nombre_completo then v_nombre end,
                                           case v_papel when 'medico' then 'colegiada_medico' else 'colegiada_asistente' end,
                                           h.nombre);
  end if;

  if v_repetido is not null then
    null;
  elsif f.id is null then
    insert into public.colegiada_personas
      (id, unidad_id, servicio_id, personal_id, personal_servicio_id, cargo, servicio_hospital_id,
       correo, telegram_usuario, envio_enlace, creado_por)
    values (coalesce((select case when c.referencia_externa ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                                  then c.referencia_externa::uuid end
                        from public.colegiada_miembros c
                       where c.personal_id = p_personal and c.unidad_id = ctx.unidad
                         and c.servicio_id = ctx.anfitrion
                         and not exists (select from public.colegiada_personas y
                                          where y.id::text = c.referencia_externa)), gen_random_uuid()),
            ctx.unidad, ctx.anfitrion, p_personal, (q.persona).servicio_id, v_cargo, h.id,
            v_correo, v_tg, v_envio, (ctx.moderador).id);
  else
    update public.colegiada_personas x
       set cargo = v_cargo, servicio_hospital_id = h.id, correo = v_correo, telegram_usuario = v_tg,
           envio_enlace = v_envio, personal_servicio_id = (q.persona).servicio_id,
           baja_en = null, baja_por = null
     where x.id = f.id
       and (x.cargo, x.servicio_hospital_id, x.correo, x.telegram_usuario, x.envio_enlace, x.baja_en)
           is distinct from (v_cargo, h.id, v_correo, v_tg, v_envio, null::timestamptz);
  end if;

  if v_repetido is null then
    perform app.guardado_listo(p_clave, '{}');
  end if;
  if q.papel <> 'moderador' then
    select jsonb_build_object('estado', a.estado, 'tiene_pin', a.tiene_pin, 'codigo_tipo', a.codigo_tipo,
                              'codigo_vence_en', a.codigo_vence_en, 'ultimo_ingreso', a.ultimo_ingreso,
                              'telefono_tapado', a.telefono_tapado)
      into v_acceso from app.personas_de_la_colegiada() a where a.personal_id = p_personal;
  end if;
  return app.colegiada_persona_json(ctx.unidad,
           (select x from public.personal x where x.id = p_personal), v_papel, q.de_fabrica, v_acceso);
end $$;
revoke all on function app.fn_guardar_persona_colegiada(uuid, jsonb, integer, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_guardar_persona_colegiada(uuid, jsonb, integer, jsonb, uuid) to authenticated;

-- La zona del hospital, para decir la hora del cambio.
create or replace function app.directorio_colegiada() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  ctx record := app.colegiada_moderador_unidad();
  v_personas jsonb;
begin
  with acceso as (
    -- Lo de Acceso (estado del PIN y del código): la misma lectura que su pantalla.
    select a.personal_id, jsonb_build_object(
             'estado', a.estado, 'tiene_pin', a.tiene_pin, 'codigo_tipo', a.codigo_tipo,
             'codigo_vence_en', a.codigo_vence_en, 'ultimo_ingreso', a.ultimo_ingreso,
             'telefono_tapado', a.telefono_tapado) as j
      from app.personas_de_la_colegiada() a
     where a.activo
  ),
  gente as (
    select x.id, x.nombre_completo, case x.tipo when 'colegiada_medico' then 'medico' else 'asistente' end as papel,
           false as de_fabrica, a.j as acceso
      from acceso a join public.personal x on x.id = a.personal_id and x.unidad_id = ctx.unidad
    union all
    select m.personal_id, m.nombre, 'moderador', m.de_fabrica, null::jsonb
      from (select distinct on (k.personal_id) k.* from app.colegiada_moderadores_de(ctx.unidad) k
             order by k.personal_id, k.de_fabrica desc) m
  )
  select coalesce(jsonb_agg(app.colegiada_persona_json(ctx.unidad,
                              (select x from public.personal x where x.id = g.id and x.unidad_id = ctx.unidad),
                              g.papel, g.de_fabrica, g.acceso)
                            order by (g.papel = 'moderador') desc, g.de_fabrica desc, g.nombre_completo, g.id), '[]')
    into v_personas
    from gente g;
  return jsonb_build_object(
    'zona', app.zona_horaria_unidad(ctx.unidad),
    'estrenado', exists (select from public.quirofano_unidad q where q.unidad_id = ctx.unidad),
    'servicios', (select coalesce(jsonb_agg(jsonb_build_object(
                    'id', h.id, 'nombre', h.nombre, 'abreviatura', h.abreviatura, 'color', h.color,
                    'opera', h.opera) order by h.opera desc, h.orden, h.nombre), '[]')
                    from public.servicios_hospital h where h.unidad_id = ctx.unidad and h.quitado_en is null),
    'personas', v_personas);
end $$;
