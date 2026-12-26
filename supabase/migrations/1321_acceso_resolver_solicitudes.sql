-- 1321 · Acceso: autorizar y no autorizar solicitudes comparan el estado que vio la persona.
-- Origen: docs/propuestas/fase-1-guardados.md §3; reemplaza las cuatro funciones de 1004 y 1101, con los mismos permisos.
--
-- p_visto: {"<id de la solicitud>": "<estado que se veía>"}, una por cada id. Cada solicitud es un dato aparte:
--  · sigue como se vio           → se resuelve;
--  · ya está como se quiere      → cuenta como hecha, sin escribir otra vez (por eso no hace falta una clave);
--  · alguien ya la resolvió distinto → no se toca. Si no queda ninguna por hacer, se avisa con PT409 y la pista
--    dato_cambio: cómo está cada una, quién la resolvió y cuándo. Si no, se contesta cuántas se hicieron.
-- Autorizar una no autorizada sigue sirviendo: ahí lo visto es «rechazada».
-- Sin p_visto, se resuelve como antes.
--
-- El moderador de la colegiada puede no tener sesión de captura (app.guardado_ambito es para jefatura y equipos): aquí el
-- interruptor es el del servicio de quien resuelve, ya comprobado por cada función, y «quién» sale de la solicitud.
-- Varias unidades: la unidad y el servicio salen de la sesión; una solicitud ajena se salta.

-- ¿Se compara? Con lo visto incompleto se rechaza, para que una pantalla que lo olvida se note.
create function app.solicitudes_por_comparar(p_servicio uuid, p_ids uuid[], p_visto jsonb) returns boolean
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_visto is null then
    return false;
  end if;
  if exists (select from unnest(p_ids) i where p_visto ->> i::text is null) then
    raise exception 'Falta lo que se vio de alguna solicitud' using errcode = '22023', hint = 'falta_visto';
  end if;
  return coalesce((select g.activo from public.proteccion_guardados g
                    where g.servicio_id = p_servicio and g.modulo = 'acceso'), false);
end $$;

-- Cómo está ahora una solicitud, quién la resolvió y cuándo, como en app.guardado_choque.
create function app.solicitud_como_esta(s privado.solicitudes_acceso, p_yo uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('dato', s.id, 'ahora', s.estado, 'en', s.resuelta_en, 'por',
    (select jsonb_build_object('nombre', p.nombre_completo, 'tipo', p.tipo, 'grado', null, 'tu', p.id = p_yo)
       from public.personal p where p.id = s.resuelta_por and p.unidad_id = s.unidad_id))
$$;

create function app.avisar_solicitudes(p_cambiadas jsonb) returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  raise exception 'Alguien ya resolvió esa solicitud. Revísala antes de cambiarla'
    using errcode = 'PT409', hint = 'dato_cambio', detail = jsonb_build_object('datos', p_cambiadas)::text;
end $$;

drop function app.fn_autorizar_solicitudes(uuid[]);
create function app.fn_autorizar_solicitudes(p_ids uuid[], p_visto jsonb default null)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  j public.personal := app.jefatura_de_la_sesion();
  v_comparar boolean;
  v_cambiadas jsonb := '[]';
  s privado.solicitudes_acceso;
  n integer := 0;
begin
  if coalesce(cardinality(p_ids), 0) not between 1 and 30 then
    raise exception 'De 1 a 30 solicitudes' using errcode = '22023';
  end if;
  v_comparar := app.solicitudes_por_comparar(v_servicio, p_ids, p_visto);
  perform pg_advisory_xact_lock(hashtextextended('agregar_personas:' || v_servicio::text, 0));
  for s in
    select x.* from privado.solicitudes_acceso x
     where x.id = any (p_ids) and x.servicio_id = v_servicio and x.unidad_id = j.unidad_id
     order by x.creada_en, x.id
       for update
  loop
    if v_comparar and s.estado = 'autorizada' then
      n := n + 1;
    elsif v_comparar and s.estado <> p_visto ->> s.id::text then
      v_cambiadas := v_cambiadas || app.solicitud_como_esta(s, j.id);
    elsif s.nombre is not null
          and (s.estado = 'pendiente' or (s.estado = 'rechazada' and s.resuelta_en > now() - interval '30 days')) then
      perform app.dar_alta_solicitud(s, j.id);
      n := n + 1;
    end if;
  end loop;
  if n = 0 and v_cambiadas <> '[]' then
    perform app.avisar_solicitudes(v_cambiadas);
  end if;
  return n;
end $$;

drop function app.fn_rechazar_solicitudes(uuid[]);
create function app.fn_rechazar_solicitudes(p_ids uuid[], p_visto jsonb default null)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  j public.personal := app.jefatura_de_la_sesion();
  v_comparar boolean;
  v_cambiadas jsonb := '[]';
  s privado.solicitudes_acceso;
  n integer := 0;
  v_ya integer := 0;
begin
  if coalesce(cardinality(p_ids), 0) not between 1 and 30 then
    raise exception 'De 1 a 30 solicitudes' using errcode = '22023';
  end if;
  v_comparar := app.solicitudes_por_comparar(v_servicio, p_ids, p_visto);
  for s in
    select x.* from privado.solicitudes_acceso x
     where x.id = any (p_ids) and x.servicio_id = v_servicio and x.unidad_id = j.unidad_id
     order by x.creada_en, x.id
       for update
  loop
    if s.estado = 'pendiente' then
      update privado.solicitudes_acceso x
         set estado = 'rechazada', resuelta_en = now(), resuelta_por = j.id, pin_hash = null
       where x.id = s.id;
      n := n + 1;
    elsif v_comparar and s.estado = 'rechazada' then
      v_ya := v_ya + 1;
    elsif v_comparar then
      v_cambiadas := v_cambiadas || app.solicitud_como_esta(s, j.id);
    end if;
  end loop;
  if n > 0 then
    perform app.registrar_evento_acceso(v_servicio, 'solicitud_rechazada', null, null,
      format('%s no autorizada(s)', n), auth.uid());
  end if;
  if n + v_ya = 0 and v_cambiadas <> '[]' then
    perform app.avisar_solicitudes(v_cambiadas);
  end if;
  return n + v_ya;
end $$;

drop function app.fn_autorizar_solicitudes_colegiada(uuid[]);
create function app.fn_autorizar_solicitudes_colegiada(p_ids uuid[], p_visto jsonb default null)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_comparar boolean;
  v_cambiadas jsonb := '[]';
  s privado.solicitudes_acceso;
  n integer := 0;
begin
  if coalesce(cardinality(p_ids), 0) not between 1 and 30 then
    raise exception 'De 1 a 30 solicitudes' using errcode = '22023';
  end if;
  v_comparar := app.solicitudes_por_comparar(m.servicio_id, p_ids, p_visto);
  for s in
    select x.* from privado.solicitudes_acceso x
     where x.id = any (p_ids) and x.unidad_id = m.unidad_id
       and x.categoria in ('colegiada_medico', 'colegiada_asistente')
     order by x.creada_en, x.id
       for update
  loop
    if v_comparar and s.estado = 'autorizada' then
      n := n + 1;
    elsif v_comparar and s.estado <> p_visto ->> s.id::text then
      v_cambiadas := v_cambiadas || app.solicitud_como_esta(s, m.id);
    elsif s.nombre is not null
          and (s.estado = 'pendiente' or (s.estado = 'rechazada' and s.resuelta_en > now() - interval '30 days')) then
      perform app.dar_alta_solicitud(s, m.id);
      n := n + 1;
    end if;
  end loop;
  if n = 0 and v_cambiadas <> '[]' then
    perform app.avisar_solicitudes(v_cambiadas);
  end if;
  return n;
end $$;

drop function app.fn_rechazar_solicitudes_colegiada(uuid[]);
create function app.fn_rechazar_solicitudes_colegiada(p_ids uuid[], p_visto jsonb default null)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_comparar boolean;
  v_cambiadas jsonb := '[]';
  s privado.solicitudes_acceso;
  n integer := 0;
begin
  if coalesce(cardinality(p_ids), 0) not between 1 and 30 then
    raise exception 'De 1 a 30 solicitudes' using errcode = '22023';
  end if;
  v_comparar := app.solicitudes_por_comparar(m.servicio_id, p_ids, p_visto);
  for s in
    select x.* from privado.solicitudes_acceso x
     where x.id = any (p_ids) and x.unidad_id = m.unidad_id
       and x.categoria in ('colegiada_medico', 'colegiada_asistente')
     order by x.creada_en, x.id
       for update
  loop
    if s.estado = 'pendiente' then
      update privado.solicitudes_acceso x
         set estado = 'rechazada', resuelta_en = now(), resuelta_por = m.id, pin_hash = null
       where x.id = s.id;
      perform app.registrar_evento_acceso(s.servicio_id, 'solicitud_rechazada', null, null,
        'no autorizada por el moderador de la colegiada', auth.uid());
      n := n + 1;
    elsif v_comparar and s.estado = 'rechazada' then
      n := n + 1;
    elsif v_comparar then
      v_cambiadas := v_cambiadas || app.solicitud_como_esta(s, m.id);
    end if;
  end loop;
  if n = 0 and v_cambiadas <> '[]' then
    perform app.avisar_solicitudes(v_cambiadas);
  end if;
  return n;
end $$;

do $$
declare
  f text;
begin
  foreach f in array array['app.fn_autorizar_solicitudes(uuid[], jsonb)', 'app.fn_rechazar_solicitudes(uuid[], jsonb)',
                           'app.fn_autorizar_solicitudes_colegiada(uuid[], jsonb)',
                           'app.fn_rechazar_solicitudes_colegiada(uuid[], jsonb)'] loop
    execute format('comment on function %s is %L', f,
      'guardado: compara el estado de cada solicitud con el que vio la persona (p_visto) y avisa con PT409');
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
revoke all on function app.solicitudes_por_comparar(uuid, uuid[], jsonb),
  app.solicitud_como_esta(privado.solicitudes_acceso, uuid), app.avisar_solicitudes(jsonb)
  from public, anon, authenticated, service_role;
