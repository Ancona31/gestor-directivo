-- 1395 · Acceso: cuatro ajustes de la 1385 (repetir un guardado enseña el choque).
--
--  · Una lista que se dejó vacía (días, rol, instituciones, prequirúrgicos): si al guardarla se quedó lo que otra persona
--    había sumado, eso no es un choque al repetir. Lo es si después aparece algo más.
--  · Días: si alguno de los que mandó y quedaron ya no está, choca, aunque ya estuviera antes de que ella guardara.
--  · Guardias, primera vez: si lo que cambió es el nombre de una, «quién» es quien se lo cambió. Si además cambió la
--    rotación, se enseñan los dos cambios, cada uno con su persona.
--  · Suplencia: si a la persona ya la dieron de baja, se dice.
--  · Alta de moderador: el nombramiento también se aparta, así que quien lo quita a la vez va antes o después.
--
-- Conservan parámetros, permisos y comentarios. La unidad y el servicio salen de la sesión, como antes.

-- Una lista donde también cuenta el orden: app.lista_sigue y, de lo que ella dejó escrito (p_dejo), lo que sigue conserva
-- su orden. Si la mandó vacía, lo suyo sigue mientras no haya más que lo que quedó.
create or replace function app.lista_como_quedo(p_visto text[], p_ahora text[], p_nueva text[], p_dejo text[]) returns boolean
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case
    when cardinality(coalesce(p_nueva, '{}')) = 0 then coalesce(p_ahora, '{}') <@ coalesce(p_dejo, '{}')
    else app.lista_sigue(p_visto, p_ahora, p_nueva)
     and array(select x from unnest(p_dejo) with ordinality l(x, i) where x = any (p_ahora) order by i)
       = array(select x from unnest(p_ahora) with ordinality l(x, i) where x = any (p_dejo) order by i)
  end
$$;

create or replace function app.fn_guardar_dias(
  p_persona uuid, p_actividad public.actividad_semanal, p_dias integer[], p_visto jsonb default null,
  p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  v_dias integer[] := array(select distinct d from unnest(p_dias) d order by d);
  v_visto text[];
  v_antes integer[];
  v_previo jsonb;
  v_registro uuid;
begin
  if p_dias is null or p_actividad is null or exists (select from unnest(p_dias) d where d is null or d not between 1 and 7) then
    raise exception 'Días no válidos' using errcode = '22023';
  end if;
  if p_visto is not null then
    if jsonb_typeof(p_visto -> 'dias') is distinct from 'array' then
      raise exception 'Falta lo que se vio de: dias' using errcode = '22023', hint = 'falta_visto';
    end if;
    v_visto := array(select jsonb_array_elements_text(p_visto -> 'dias'));
  end if;
  v_previo := app.guardado_repetido(p_clave, 'dias', jsonb_build_object(
    'persona', p_persona, 'actividad', p_actividad, 'dias', v_dias, 'visto', p_visto));
  -- El renglón de la persona pone en fila a quienes cambian sus días a la vez.
  perform from public.personal p
   where p.id = p_persona and p.servicio_id = j.servicio_id and p.unidad_id = j.unidad_id for no key update;
  if not found then
    raise exception 'Esa persona no es del servicio' using errcode = 'P0002';
  end if;
  v_antes := array(select a.dia_semana from public.asignaciones_semanales a
                    where a.personal_id = p_persona and a.servicio_id = j.servicio_id and a.actividad = p_actividad
                      and a.anulado_en is null
                    order by a.dia_semana);
  if v_previo is not null then
    -- Cada día es un renglón: «quién» es quien movió el último.
    -- De lo que mandó cuenta lo que sí quedó: un día que otra persona ya había quitado no se perdió después.
    if not (array(select d from unnest(v_dias) d where v_previo -> 'quedaron' @> to_jsonb(d)) <@ v_antes
         and app.lista_como_quedo(v_visto, v_antes::text[], v_dias::text[],
         array(select jsonb_array_elements_text(v_previo -> 'quedaron')))) then
      select c.registro_id into v_registro
        from auditoria.cambios c
        join public.asignaciones_semanales a on a.id = c.registro_id and a.servicio_id = c.servicio_id
       where c.tabla = 'public.asignaciones_semanales' and c.unidad_id = j.unidad_id and c.campos && '{anulado_en}'
         and a.personal_id = p_persona and a.servicio_id = j.servicio_id and a.actividad = p_actividad
       order by c.id desc limit 1;
      perform app.repetido_se_retiro(true, 'public.asignaciones_semanales', v_registro, '{anulado_en}');
    end if;
    return v_previo;
  end if;
  v_dias := array(select d::integer from unnest(app.lista_protegida('acceso', v_visto, v_antes::text[], v_dias::text[])) d
                   order by d);
  update public.asignaciones_semanales a set anulado_en = now()
   where a.personal_id = p_persona and a.servicio_id = j.servicio_id and a.actividad = p_actividad and a.anulado_en is null
     and a.dia_semana <> all (v_dias);
  insert into public.asignaciones_semanales (unidad_id, servicio_id, personal_id, dia_semana, actividad)
  select j.unidad_id, j.servicio_id, p_persona, d, p_actividad from unnest(v_dias) d where d <> all (v_antes);
  return app.guardado_listo(p_clave, jsonb_build_object('anteriores', v_antes, 'quedaron', v_dias));
end $$;

create or replace function app.fn_guardias_iniciar(nombres text[], p_visto jsonb default null, p_clave uuid default null)
returns uuid[]
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_jefe_guardias();
  v_repetido jsonb;
  v_rot public.guardia_rotaciones;
  v_ahora text[];
  v_nuevas text[];
  v_orden uuid[] := '{}';
  v_id uuid;
  v_nombre text;
  v_hoy date := app.dia_de_guardia(now());
begin
  if cardinality(nombres) is null or cardinality(nombres) not between 1 and 12 then
    raise exception 'De 1 a 12 guardias' using errcode = '22023';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'guardias_iniciar',
                                      jsonb_build_object('nombres', nombres, 'visto', p_visto));
  perform app.apartar_guardias();
  v_rot := app.rotacion_vigente(v_servicio);
  v_ahora := array(select g.nombre from unnest(v_rot.orden) with ordinality o(id, i)
                     join public.guardias g on g.id = o.id and g.servicio_id = v_servicio order by o.i);
  v_nuevas := array(select btrim(x) from unnest(nombres) with ordinality n(x, i) order by i);
  if v_repetido is not null then
    -- Las que ya existían conservan sus mayúsculas.
    if lower(v_ahora::text) <> lower(v_nuevas::text) then
      -- La última a la que le cambiaron el nombre, de las que ella puso.
      select g.id, g.nombre into v_id, v_nombre
        from jsonb_array_elements_text(v_repetido -> 'ids') with ordinality o(id, i)
        join public.guardias g on g.id = o.id::uuid and g.servicio_id = v_servicio
       where lower(g.nombre) <> lower(v_nuevas[o.i])
       order by (select max(c.id) from auditoria.cambios c
                  where c.tabla = 'public.guardias' and c.registro_id = g.id and c.servicio_id = v_servicio
                    and c.unidad_id = app.unidad_id()
                    and c.campos && '{nombre}') desc nulls last, o.i
       limit 1;
      if v_id is not null and to_jsonb(v_rot.orden) = v_repetido -> 'ids' then
        -- Son las mismas y en su orden: «quién» es quien le cambió el nombre.
        perform app.revisar_repetido('public.guardias', v_id, jsonb_build_object('guardias', v_ahora),
          jsonb_build_object('guardias', v_nuevas), '{"guardias": ["nombre"]}');
      elsif v_id is not null then
        -- También cambió la rotación, y pudo ser otra persona: cada cambio con quien lo hizo.
        raise exception 'Alguien lo cambió mientras lo veías. Revísalo antes de guardar'
          using errcode = 'PT409', hint = 'dato_cambio', detail = jsonb_build_object('datos', jsonb_build_array(
            jsonb_build_object('dato', 'guardias', 'ahora', v_ahora)
              || app.guardado_ultimo_cambio('public.guardia_rotaciones', v_rot.id, '{orden}'),
            jsonb_build_object('dato', 'nombre', 'ahora', v_nombre)
              || app.guardado_ultimo_cambio('public.guardias', v_id, '{nombre}')))::text;
      end if;
      perform app.revisar_repetido('public.guardia_rotaciones', v_rot.id, jsonb_build_object('guardias', v_ahora),
        jsonb_build_object('guardias', v_nuevas), '{"guardias": ["orden"]}');
    end if;
    return array(select jsonb_array_elements_text(v_repetido -> 'ids'))::uuid[];
  end if;
  if app.revisar_guardado('acceso', 'public.guardia_rotaciones', v_rot.id, p_visto,
       jsonb_build_object('guardias', v_ahora), jsonb_build_object('guardias', v_nuevas),
       '{"guardias": ["orden"]}') = 'igual' then
    v_orden := v_rot.orden;
  else
    foreach v_nombre in array nombres loop
      select g.id into v_id from public.guardias g
       where g.servicio_id = v_servicio and lower(g.nombre) = lower(btrim(v_nombre));
      if v_id is null then
        insert into public.guardias (unidad_id, servicio_id, nombre)
        values (app.unidad_id(), v_servicio, btrim(v_nombre)) returning id into v_id;
      elsif not (select g.activa from public.guardias g where g.id = v_id and g.servicio_id = v_servicio) then
        update public.guardias g set activa = true where g.id = v_id and g.servicio_id = v_servicio;
      end if;
      v_orden := v_orden || v_id;
      v_id := null;
    end loop;
    if p_visto is not null and app.guardados_protegidos('acceso') then
      update public.guardias g set activa = false
       where g.servicio_id = v_servicio and g.activa and not g.id = any (v_orden);
    end if;
    perform app.guardar_rotacion(v_servicio, v_hoy, v_orden, v_hoy);
  end if;
  perform app.guardado_listo(p_clave, jsonb_build_object('ids', v_orden));
  return v_orden;
end $$;

create or replace function app.fn_nombrar_suplente(
  p_persona uuid, p_desde date, p_hasta date, p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefe_titular();
  v_previo jsonb;
  v_vistas uuid[];
  v_activo boolean;
  s public.suplencias_jefatura;
begin
  v_previo := app.guardado_repetido(p_clave, 'suplencia', jsonb_build_object(
    'persona', p_persona, 'desde', p_desde, 'hasta', p_hasta, 'visto', p_visto));
  if v_previo is not null then
    select p.activo into v_activo from public.personal p
     where p.id = p_persona and p.servicio_id = j.servicio_id and p.unidad_id = j.unidad_id for share;
    select * into s from public.suplencias_jefatura x
     where x.id = (v_previo ->> 'id')::uuid and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id for update;
    perform app.repetido_se_retiro(s.id is null or s.anulado_en is not null, 'public.suplencias_jefatura', s.id,
                                   '{anulado_en}');
    -- La suplencia de quien ya está de baja no le da nada.
    perform app.repetido_se_retiro(v_activo is not true, 'public.personal', p_persona, '{activo}');
    return v_previo;
  end if;
  if p_visto is not null then
    if jsonb_typeof(p_visto -> 'suplencias') is distinct from 'array' then
      raise exception 'Falta lo que se vio de: suplencias' using errcode = '22023', hint = 'falta_visto';
    end if;
    v_vistas := array(select jsonb_array_elements_text(p_visto -> 'suplencias'))::uuid[];
  end if;
  -- El renglón de la persona pone en fila a quienes la nombran a la vez.
  perform from public.personal p
   where p.id = p_persona and p.servicio_id = j.servicio_id and p.unidad_id = j.unidad_id
     and p.tipo = 'medico_base' and p.activo
     for no key update;
  if not found then
    raise exception 'El suplente debe ser un médico de base activo' using errcode = '22023';
  end if;

  select * into s from public.suplencias_jefatura x
   where x.personal_id = p_persona and x.servicio_id = j.servicio_id and x.anulado_en is null
     and x.desde <= p_desde and x.hasta >= p_hasta and p_desde <= p_hasta
   order by x.creado_en, x.id limit 1;
  if found then
    return app.guardado_listo(p_clave, jsonb_build_object('id', s.id, 'igual', true));
  end if;

  select * into s from public.suplencias_jefatura x
   where x.personal_id = p_persona and x.servicio_id = j.servicio_id and x.anulado_en is null
     and x.desde <= p_hasta and x.hasta >= p_desde and not x.id = any (v_vistas)
   order by x.creado_en desc, x.id limit 1;
  if found then
    perform app.revisar_guardado('acceso', 'public.suplencias_jefatura', s.id, '{"suplencia": null}',
      jsonb_build_object('suplencia', jsonb_build_object('desde', s.desde, 'hasta', s.hasta)),
      jsonb_build_object('suplencia', jsonb_build_object('desde', p_desde, 'hasta', p_hasta)),
      '{"suplencia": ["desde", "hasta"]}');
  end if;

  insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta)
  values (j.unidad_id, j.servicio_id, p_persona, p_desde, p_hasta) returning * into s;
  return app.guardado_listo(p_clave, jsonb_build_object('id', s.id, 'igual', false));
end $$;

create or replace function app.fn_alta_moderador(p_nombre text, p_clave uuid default null) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_anfitrion uuid := app.anfitrion_de(m.unidad_id);
  v_nombre text := btrim(regexp_replace(coalesce(p_nombre, ''), '\s+', ' ', 'g'));
  v_huella bytea := sha256(convert_to(p_clave::text || v_nombre, 'UTF8'));
  r privado.guardados_recibidos;
  v_id uuid;
  v_mandato uuid;
begin
  if p_clave is not null then
    insert into privado.guardados_recibidos (unidad_id, servicio_id, clave, personal_id, operacion, huella)
    values (m.unidad_id, v_anfitrion, p_clave, m.id, 'alta_moderador', v_huella)
    on conflict (servicio_id, clave) do nothing;
    if not found then
      select * into r from privado.guardados_recibidos g where g.servicio_id = v_anfitrion and g.clave = p_clave;
      if r.personal_id <> m.id or r.operacion <> 'alta_moderador' or r.huella <> v_huella then
        raise exception 'Esa clave ya se usó con otros datos' using errcode = '22023', hint = 'clave_usada';
      end if;
      v_id := (r.resultado ->> 'id')::uuid;
      perform from public.personal p where p.id = v_id and p.servicio_id = v_anfitrion for share;
      select x.id into v_mandato from public.moderadores_colegiada x
        join public.personal p on p.id = x.personal_id and p.servicio_id = x.personal_servicio_id
       where x.personal_id = v_id and x.unidad_id = m.unidad_id and x.servicio_id = v_anfitrion
         and x.anulado_en is null and p.activo
         for share of x;
      if v_mandato is null then
        perform app.repetido_se_retiro(true, 'public.moderadores_colegiada',
          (select x.id from public.moderadores_colegiada x
            where x.personal_id = v_id and x.unidad_id = m.unidad_id and x.servicio_id = v_anfitrion
              and x.anulado_en is not null
            order by x.anulado_en desc limit 1), '{anulado_en}');
      end if;
      return v_id;
    end if;
  end if;
  if length(v_nombre) not between 3 and 200 then
    raise exception 'El nombre lleva de 3 a 200 letras' using errcode = '22023';
  end if;
  insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
  values (m.unidad_id, v_anfitrion, 'moderador', v_nombre)
  returning id into v_id;
  insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id, nombrado_por)
  values (m.unidad_id, v_anfitrion, v_id, v_anfitrion, m.id);
  perform app.registrar_evento_acceso(v_anfitrion, 'moderador_nombrado', v_id, null,
                                      format('Alta por %s', m.nombre_completo), auth.uid());
  update privado.guardados_recibidos g set resultado = jsonb_build_object('id', v_id)
   where g.servicio_id = v_anfitrion and g.clave = p_clave;
  return v_id;
end $$;
