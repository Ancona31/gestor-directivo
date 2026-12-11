-- 0991 · Quirófano, etapa 4 (Q4C): el panel de personas de la colegiada (especificación §6.6
-- «Personas»: un solo panel, una sola lista; maqueta quirofano-colegiada.html, `cfgPersonas`).
--
-- Firmas (todas security definer, search_path fijo; el moderador y su unidad salen de la sesión
-- con app.exigir_moderador() en la primera línea; ningún parámetro trae unidad ni servicio):
--
--   app.directorio_colegiada() → jsonb                                         [authenticated]
--     Moderador. {estrenado, servicios: [{id, nombre, abreviatura, color, opera}],
--     personas: [<persona>]}. Una sola lista: la gente de la colegiada que dio de alta Acceso
--     (activa) y los moderadores (el jefe dueño de fábrica y los nombrados), con o sin ficha.
--     <persona> = {personal_id, ficha_id, nombre, papel 'medico'|'asistente'|'moderador',
--     de_fabrica, cargo, servicio_hospital_id, correo, telegram, envio, version, acceso:
--     {estado, tiene_pin, codigo_tipo, codigo_vence_en, ultimo_ingreso, telefono_tapado} | null
--     (los moderadores entran con cuenta)}.
--
--   app.fn_agregar_personas_colegiada(p_personas jsonb) → jsonb               [authenticated]
--     Moderador. 1–200 elementos {referencia uuid, nombre, cargo?, servicio_hospital_id, papel?
--     'medico'|'asistente', correo?, telegram?, huella (64 hex)}. Valida todo, llama a
--     app.fn_alta_colegiada_en_bloque de Acceso (que crea a la persona con su código de alta) y
--     deja su ficha con id = referencia, todo en la misma transacción. Papel de fábrica: médico si
--     su servicio opera, asistente si solo asiste. Envío de fábrica: por donde tenga dato.
--     Devuelve [{referencia, personal_id, vence_en, ya_existia}]. Errores: 42501 sin moderar;
--     22023 «Persona N: …»; 23505 huella repetida (el servidor reintenta con otros códigos).
--
--   app.fn_guardar_persona_colegiada(p_personal uuid, p_datos jsonb, p_version integer default null)
--     → jsonb <persona>                                                         [authenticated]
--     Moderador. La persona: de SU colegiada (activa) o uno de sus moderadores. p_datos (lo que
--     falte no cambia): nombre, papel (solo la gente de la colegiada; también en Acceso), cargo,
--     servicio_hospital_id, correo, telegram, envio. Sin ficha la crea (pide el servicio). Un
--     servicio que solo asiste no tiene médicos que programen. 40001 versión vieja.
--
--   app.fn_quitar_persona_colegiada(p_personal uuid) → void                    [authenticated]
--     Moderador. Baja en Acceso (deja de entrar) y en el directorio (deja de recibir el enlace).
--     Los moderadores no se quitan aquí (se quitan en Moderadores; el jefe dueño nunca).
--
--   app.colegiada_destinatarios_enlace(p_unidad uuid) → jsonb                  (interna)
--     Quién recibe el enlace público y por dónde: [{personal_id, nombre, canales, correo,
--     telegram}]. Punto de enganche para la sesión de Telegram (envío por correo y Telegram).

-- ── Piezas internas ────────────────────────────────────────────────────────────────────────────
-- El moderador de la sesión con su unidad y el anfitrión. Interna.
create or replace function app.colegiada_moderador_unidad(out moderador public.personal, out unidad uuid,
                                                         out anfitrion uuid)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  moderador := app.exigir_moderador();
  unidad := moderador.unidad_id;
  anfitrion := app.anfitrion_de(unidad);
end $$;
revoke all on function app.colegiada_moderador_unidad() from public, anon, authenticated, service_role;

-- 'ambos' | 'correo' | 'telegram' | 'ninguno' según dos casillas.
create or replace function app.envio_de(p_correo boolean, p_telegram boolean) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case when p_correo and p_telegram then 'ambos' when p_correo then 'correo'
              when p_telegram then 'telegram' else 'ninguno' end
$$;
revoke all on function app.envio_de(boolean, boolean) from public, anon, authenticated, service_role;

-- Correo en minúsculas sin espacios, o nulo; 22023 si no parece correo.
create or replace function app.correo_colegiada(p text, p_quien text) returns text
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare
  v text := lower(btrim(coalesce(p, '')));
begin
  if v = '' then
    return null;
  end if;
  if v !~ '^[^@\s]{1,64}@[a-z0-9.-]{1,190}\.[a-z]{2,24}$' or length(v) > 254 then
    raise exception '%el correo no es válido', p_quien using errcode = '22023';
  end if;
  return v;
end $$;
revoke all on function app.correo_colegiada(text, text) from public, anon, authenticated, service_role;

-- «@usuario» de Telegram (acepta sin la arroba), o nulo; 22023 si no es un usuario válido.
create or replace function app.telegram_colegiada(p text, p_quien text) returns text
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare
  v text := btrim(coalesce(p, ''));
begin
  if v = '' or v = '@' then
    return null;
  end if;
  if left(v, 1) <> '@' then
    v := '@' || v;
  end if;
  if v !~ '^@[A-Za-z0-9_]{5,32}$' then
    raise exception '%el usuario de Telegram lleva de 5 a 32 letras, números o _', p_quien using errcode = '22023';
  end if;
  return v;
end $$;
revoke all on function app.telegram_colegiada(text, text) from public, anon, authenticated, service_role;

-- Cargo limpio (1–120) o nulo.
create or replace function app.cargo_colegiada(p text, p_quien text) returns text
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare
  v text := btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g'));
begin
  if v = '' then
    return null;
  end if;
  if length(v) > 120 then
    raise exception '%el cargo lleva hasta 120 letras', p_quien using errcode = '22023';
  end if;
  return v;
end $$;
revoke all on function app.cargo_colegiada(text, text) from public, anon, authenticated, service_role;

-- Un servicio vivo del hospital de la unidad, o 22023.
create or replace function app.colegiada_servicio_hospital(p_unidad uuid, p_servicio uuid, p_quien text)
returns public.servicios_hospital
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  h public.servicios_hospital;
begin
  select * into h from public.servicios_hospital x
   where x.id = p_servicio and x.unidad_id = p_unidad and x.quitado_en is null;
  if h.id is null then
    raise exception '%elige su servicio del hospital', p_quien using errcode = '22023';
  end if;
  return h;
end $$;
revoke all on function app.colegiada_servicio_hospital(uuid, uuid, text) from public, anon, authenticated, service_role;

-- Los moderadores vigentes de la colegiada de la unidad (el jefe dueño de fábrica primero).
-- Interna (como app.moderadores_de_la_colegiada, sin pedir sesión: la pide quien llama).
create or replace function app.colegiada_moderadores_de(p_unidad uuid)
returns table (personal_id uuid, personal_servicio_id uuid, nombre text, de_fabrica boolean)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select p.id, p.servicio_id, p.nombre_completo, true
    from public.personal p
   where p.servicio_id = app.anfitrion_de(p_unidad) and p.unidad_id = p_unidad and p.tipo = 'jefe' and p.activo
  union all
  select p.id, p.servicio_id, p.nombre_completo, false
    from public.moderadores_colegiada k
    join public.personal p on p.id = k.personal_id and p.servicio_id = k.personal_servicio_id
   where k.servicio_id = app.anfitrion_de(p_unidad) and k.unidad_id = p_unidad and k.anulado_en is null
     and p.activo and p.unidad_id = p_unidad
$$;
revoke all on function app.colegiada_moderadores_de(uuid) from public, anon, authenticated, service_role;

-- Una persona del panel: de la colegiada de la unidad (activa) o moderador. Nula si no.
create or replace function app.colegiada_persona_del_panel(p_unidad uuid, p_personal uuid,
                                                          out persona public.personal, out papel text,
                                                          out de_fabrica boolean)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_anfitrion uuid := app.anfitrion_de(p_unidad);
begin
  select x.* into persona
    from public.personal x
    join public.colegiada_miembros c on c.personal_id = x.id and c.servicio_id = x.servicio_id
                                     and c.unidad_id = x.unidad_id
   where x.id = p_personal and x.unidad_id = p_unidad and c.servicio_id = v_anfitrion and x.activo
     and x.tipo in ('colegiada_medico', 'colegiada_asistente');
  if persona.id is not null then
    papel := case persona.tipo when 'colegiada_medico' then 'medico' else 'asistente' end;
    de_fabrica := false;
    return;
  end if;
  select m.de_fabrica into de_fabrica from app.colegiada_moderadores_de(p_unidad) m
   where m.personal_id = p_personal
   order by m.de_fabrica desc limit 1;
  if de_fabrica is not null then
    select x.* into persona from public.personal x where x.id = p_personal and x.unidad_id = p_unidad;
    papel := 'moderador';
  end if;
end $$;
revoke all on function app.colegiada_persona_del_panel(uuid, uuid) from public, anon, authenticated, service_role;

-- La persona del panel en JSON (con su ficha si la tiene y su acceso si es de la colegiada).
create or replace function app.colegiada_persona_json(p_unidad uuid, p public.personal, p_papel text,
                                                     p_de_fabrica boolean, p_acceso jsonb)
returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'personal_id', p.id, 'ficha_id', f.id, 'nombre', p.nombre_completo, 'papel', p_papel,
    'de_fabrica', coalesce(p_de_fabrica, false), 'cargo', f.cargo,
    'servicio_hospital_id', coalesce(f.servicio_hospital_id, (
      -- Sin ficha: el servicio que se le adivina (el suyo de Argus, o el nombre que dio Acceso).
      select h.id from public.servicios_hospital h
       where h.unidad_id = p_unidad and h.quitado_en is null
         and (h.servicio_argus_id = p.servicio_id and p_papel = 'moderador'
              or app.texto_comparable(h.nombre) = app.texto_comparable(
                   (select c.servicio_origen_nombre from public.colegiada_miembros c
                     where c.personal_id = p.id and c.unidad_id = p_unidad)))
       order by h.orden, h.id limit 1)),
    'con_ficha', f.id is not null,
    'correo', f.correo, 'telegram', f.telegram_usuario, 'envio', coalesce(f.envio_enlace, 'ninguno'),
    'version', f.version, 'acceso', p_acceso)
    from (select 1) uno
    left join public.colegiada_personas f on f.unidad_id = p_unidad and f.personal_id = p.id and f.baja_en is null
$$;
revoke all on function app.colegiada_persona_json(uuid, public.personal, text, boolean, jsonb)
  from public, anon, authenticated, service_role;

-- ── Lectura del panel ──────────────────────────────────────────────────────────────────────────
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
    'estrenado', exists (select from public.quirofano_unidad q where q.unidad_id = ctx.unidad),
    'servicios', (select coalesce(jsonb_agg(jsonb_build_object(
                    'id', h.id, 'nombre', h.nombre, 'abreviatura', h.abreviatura, 'color', h.color,
                    'opera', h.opera) order by h.opera desc, h.orden, h.nombre), '[]')
                    from public.servicios_hospital h where h.unidad_id = ctx.unidad and h.quitado_en is null),
    'personas', v_personas);
end $$;
revoke all on function app.directorio_colegiada() from public, anon, authenticated, service_role;
grant execute on function app.directorio_colegiada() to authenticated;

-- ── Agregar ────────────────────────────────────────────────────────────────────────────────────
create or replace function app.fn_agregar_personas_colegiada(p_personas jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  ctx record := app.colegiada_moderador_unidad();
  v_n integer;
  e jsonb;
  h public.servicios_hospital;
  v_quien text;
  v_papel text;
  v_correo text;
  v_tg text;
  v_cargo text;
  v_alta jsonb := '[]';
  v_fichas jsonb := '[]';
  r record;
  v_salida jsonb := '[]';
begin
  if ctx.anfitrion is null or not exists (select from public.quirofano_unidad q where q.unidad_id = ctx.unidad) then
    raise exception 'El quirófano del hospital aún no se estrena' using errcode = 'P0001';
  end if;
  if p_personas is null or jsonb_typeof(p_personas) <> 'array' then
    raise exception 'Se espera una lista de personas' using errcode = '22023';
  end if;
  v_n := jsonb_array_length(p_personas);
  if v_n not between 1 and 200 then
    raise exception 'Entre 1 y 200 personas' using errcode = '22023';
  end if;
  -- Todo se valida antes de dar de alta a nadie.
  for i in 0 .. v_n - 1 loop
    e := p_personas -> i;
    v_quien := format('Persona %s: ', i + 1);
    if jsonb_typeof(e) <> 'object' then
      raise exception '%datos inválidos', v_quien using errcode = '22023';
    end if;
    h := app.colegiada_servicio_hospital(ctx.unidad,
           case when coalesce(e ->> 'servicio_hospital_id', '') ~* '^[0-9a-f-]{36}$'
                then (e ->> 'servicio_hospital_id')::uuid end, v_quien);
    v_papel := coalesce(nullif(e ->> 'papel', ''), case when h.opera then 'medico' else 'asistente' end);
    if v_papel not in ('medico', 'asistente') then
      raise exception '%el papel es médico o asistente', v_quien using errcode = '22023';
    end if;
    if v_papel = 'medico' and not h.opera then
      raise exception '%', v_quien || h.nombre || ' solo asiste: no tiene médicos que programen' using errcode = '22023';
    end if;
    v_correo := app.correo_colegiada(e ->> 'correo', v_quien);
    v_tg := app.telegram_colegiada(e ->> 'telegram', v_quien);
    v_cargo := app.cargo_colegiada(e ->> 'cargo', v_quien);
    v_alta := v_alta || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'referencia', e -> 'referencia', 'nombre', e -> 'nombre',
      'grupo', case v_papel when 'medico' then 'colegiada_medico' else 'colegiada_asistente' end,
      'servicio_origen_nombre', h.nombre, 'huella', e -> 'huella', 'telefono', e -> 'telefono')));
    v_fichas := v_fichas || jsonb_build_array(jsonb_build_object(
      'referencia', e ->> 'referencia', 'servicio_hospital_id', h.id, 'cargo', v_cargo,
      'correo', v_correo, 'telegram', v_tg,
      'envio', app.envio_de(v_correo is not null, v_tg is not null)));
  end loop;
  -- Acceso crea a cada persona con su código (y valida nombre, referencia y huella).
  for r in select a.referencia, a.personal_id, a.vence_en, a.ya_existia
             from app.fn_alta_colegiada_en_bloque(v_alta) a loop
    select x into e from jsonb_array_elements(v_fichas) x where x ->> 'referencia' = r.referencia::text;
    insert into public.colegiada_personas
      (id, unidad_id, servicio_id, personal_id, personal_servicio_id, cargo, servicio_hospital_id,
       correo, telegram_usuario, envio_enlace, creado_por)
    select r.referencia, ctx.unidad, ctx.anfitrion, r.personal_id, x.servicio_id, e ->> 'cargo',
           (e ->> 'servicio_hospital_id')::uuid, e ->> 'correo', e ->> 'telegram', e ->> 'envio',
           (ctx.moderador).id
      from public.personal x where x.id = r.personal_id and x.unidad_id = ctx.unidad
    on conflict (id) do nothing;
    v_salida := v_salida || jsonb_build_array(jsonb_build_object(
      'referencia', r.referencia, 'personal_id', r.personal_id, 'vence_en', r.vence_en,
      'ya_existia', r.ya_existia));
  end loop;
  return v_salida;
end $$;
revoke all on function app.fn_agregar_personas_colegiada(jsonb) from public, anon, authenticated, service_role;
grant execute on function app.fn_agregar_personas_colegiada(jsonb) to authenticated;

-- ── Guardar ────────────────────────────────────────────────────────────────────────────────────
create or replace function app.fn_guardar_persona_colegiada(p_personal uuid, p_datos jsonb,
                                                           p_version integer default null)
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
begin
  if jsonb_typeof(d) <> 'object' then
    raise exception 'Datos inválidos' using errcode = '22023';
  end if;
  select * into q from app.colegiada_persona_del_panel(ctx.unidad, p_personal);
  if (q.persona).id is null then
    raise exception 'Persona no disponible en tu colegiada' using errcode = 'P0002';
  end if;
  -- Dos guardados de la misma persona a la vez se forman en fila.
  perform pg_advisory_xact_lock(hashtextextended('colegiada_persona:' || ctx.unidad::text || ':' || p_personal::text, 0));
  select * into f from public.colegiada_personas x
   where x.unidad_id = ctx.unidad and x.personal_id = p_personal for update;
  if f.id is not null and f.baja_en is null and p_version is not null and p_version <> f.version then
    raise exception 'Alguien más cambió a esta persona' using errcode = '40001', hint = 'conflicto_version';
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

  -- Lo que también sabe Acceso (nombre, grupo y servicio de origen): por su función.
  if q.papel <> 'moderador'
     and (v_nombre is distinct from null and v_nombre <> (q.persona).nombre_completo
          or v_papel <> q.papel
          or h.id is distinct from f.servicio_hospital_id) then
    perform app.fn_cambiar_datos_colegiada(p_personal, case when v_nombre <> (q.persona).nombre_completo then v_nombre end,
                                           case v_papel when 'medico' then 'colegiada_medico' else 'colegiada_asistente' end,
                                           h.nombre);
  end if;

  if f.id is null then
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

  if q.papel <> 'moderador' then
    select jsonb_build_object('estado', a.estado, 'tiene_pin', a.tiene_pin, 'codigo_tipo', a.codigo_tipo,
                              'codigo_vence_en', a.codigo_vence_en, 'ultimo_ingreso', a.ultimo_ingreso,
                              'telefono_tapado', a.telefono_tapado)
      into v_acceso from app.personas_de_la_colegiada() a where a.personal_id = p_personal;
  end if;
  return app.colegiada_persona_json(ctx.unidad,
           (select x from public.personal x where x.id = p_personal), v_papel, q.de_fabrica, v_acceso);
end $$;
revoke all on function app.fn_guardar_persona_colegiada(uuid, jsonb, integer) from public, anon, authenticated, service_role;
grant execute on function app.fn_guardar_persona_colegiada(uuid, jsonb, integer) to authenticated;

-- ── Quitar ─────────────────────────────────────────────────────────────────────────────────────
create or replace function app.fn_quitar_persona_colegiada(p_personal uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  ctx record := app.colegiada_moderador_unidad();
  q record;
begin
  select * into q from app.colegiada_persona_del_panel(ctx.unidad, p_personal);
  if (q.persona).id is null then
    raise exception 'Persona no disponible en tu colegiada' using errcode = 'P0002';
  end if;
  if q.papel = 'moderador' then
    raise exception '%', case when q.de_fabrica then 'El jefe dueño de la plataforma no se quita'
                              else 'Es moderador: primero quítalo de los moderadores' end
      using errcode = 'P0001';
  end if;
  -- Acceso: deja de entrar (cierra sus equipos y anula sus códigos).
  perform app.fn_baja_colegiada(p_personal);
  update public.colegiada_personas x set baja_en = now(), baja_por = (ctx.moderador).id
   where x.unidad_id = ctx.unidad and x.personal_id = p_personal and x.baja_en is null;
end $$;
revoke all on function app.fn_quitar_persona_colegiada(uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_quitar_persona_colegiada(uuid) to authenticated;

-- ── Destinatarios del enlace (enganche para la sesión de Telegram) ─────────────────────────────
create or replace function app.colegiada_destinatarios_enlace(p_unidad uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'personal_id', f.personal_id, 'nombre', x.nombre_completo,
           'canales', case f.envio_enlace when 'ambos' then jsonb_build_array('correo', 'telegram')
                                          else jsonb_build_array(f.envio_enlace) end,
           'correo', f.correo, 'telegram', f.telegram_usuario) order by x.nombre_completo, f.personal_id), '[]')
    from public.colegiada_personas f
    join public.personal x on x.id = f.personal_id and x.servicio_id = f.personal_servicio_id and x.activo
   where f.unidad_id = p_unidad and f.servicio_id = app.anfitrion_de(p_unidad)
     and f.baja_en is null and f.envio_enlace <> 'ninguno'
$$;
revoke all on function app.colegiada_destinatarios_enlace(uuid) from public, anon, authenticated, service_role;
