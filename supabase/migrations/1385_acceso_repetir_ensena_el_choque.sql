-- 1385 · Acceso: repetir un guardado enseña el choque, con las piezas de la 1367.
--
-- La regla: se pierde la respuesta de un guardado, otra persona cambia el dato y la primera repite con su misma clave.
-- Se le enseña lo que hay ahora, con la protección apagada o encendida; nunca se contesta «listo» si lo suyo ya no está.
-- Si lo suyo sigue, se contesta lo mismo que la primera vez, sin escribir. Lo que otra persona sumó a una lista no estorba.
--
-- Reemplaza las 23 funciones de Acceso que guardan con clave (1320 y 1322 a 1337, 1372 y 1375); conservan parámetros,
-- permisos, comentarios y todo lo demás. Cada una compara con el renglón ya apartado y comprobado que es del servicio,
-- antes de contestar y antes de lo que otra persona pudo cambiar después (la guardia activa, por ejemplo).
--  · Datos: rotación y guardia del residente, arranque de la rotación, guardias (iniciar, nombre, activa), datos de
--    colegiada y de proveedor, teléfono, ficha y tipo de hospital. PT409, pista dato_cambio.
--  · Listas y orden: rol, rotación, identidad y formatos, igual; los días de la semana, con pista conflicto_version.
--  · Lo que se retira: guardia creada, suplencia, altas, baja y reactivar. PT409, pista conflicto_version.
--
-- Varias unidades: la unidad y el servicio salen de la sesión, como antes; «quién» y «cuándo», solo de esa unidad.

-- app.repetido_ya_no con quién y cuándo de la bitácora: el último cambio de esas columnas en ese renglón.
create function app.repetido_se_retiro(p_ya_no boolean, p_tabla text, p_registro uuid, p_columnas text[]) returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  a record := app.guardado_ambito();
  v_por uuid;
  v_en timestamptz;
begin
  if p_ya_no is false then
    return;
  end if;
  select coalesce(c.personal_declarado_id,
                  (select p.id from public.personal p where p.auth_user_id = c.sesion_id and p.unidad_id = a.unidad_id)),
         c.ocurrido_en
    into v_por, v_en
    from auditoria.cambios c
   where c.tabla = p_tabla and c.registro_id = p_registro and c.unidad_id = a.unidad_id and c.campos && p_columnas
   order by c.ocurrido_en desc, c.id desc limit 1;
  perform app.repetido_ya_no(p_ya_no, v_por, v_en);
end $$;

-- Una lista donde también cuenta el orden: app.lista_sigue y, de lo que ella dejó escrito (p_dejo), lo que sigue conserva
-- su orden.
create function app.lista_como_quedo(p_visto text[], p_ahora text[], p_nueva text[], p_dejo text[]) returns boolean
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select app.lista_sigue(p_visto, p_ahora, p_nueva)
     and array(select x from unnest(p_dejo) with ordinality l(x, i) where x = any (p_ahora) order by i)
       = array(select x from unnest(p_ahora) with ordinality l(x, i) where x = any (p_dejo) order by i)
$$;

create or replace function app.fn_cambiar_rotacion(
  p_residente uuid, p_rotante boolean, p_fin date, p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  v_rotante boolean := coalesce(p_rotante, false) or p_fin is not null;
  v_nuevo jsonb := jsonb_build_object('rotante', v_rotante, 'fin', p_fin);
  -- Lo que la pantalla no enseñaba no se compara.
  v_sin text := case when p_visto is null or p_visto -> 'rotacion' ? 'rotante' then '' else 'rotante' end;
  v_ahora jsonb;
  v_previo jsonb;
  v_igual boolean := false;
  r public.residentes;
begin
  v_previo := app.guardado_repetido(p_clave, 'rotacion', jsonb_build_object(
    'residente', p_residente, 'nuevo', v_nuevo, 'visto', p_visto));
  select * into r from public.residentes x
   where x.personal_id = p_residente and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id
     for no key update;
  if not found then
    raise exception 'Ese residente no es del servicio' using errcode = 'P0002';
  end if;
  v_ahora := jsonb_build_object('rotante', r.rotante, 'fin', r.fin_rotacion);
  if v_previo is not null then
    perform app.revisar_repetido('public.residentes', p_residente, jsonb_build_object('rotacion', v_ahora - v_sin),
      jsonb_build_object('rotacion', v_nuevo - v_sin), '{"rotacion": ["rotante", "fin_rotacion"]}');
    return v_previo;
  end if;
  if p_visto is not null then
    if not coalesce(p_visto -> 'rotacion' ? 'fin', false) then
      raise exception 'Falta lo que se vio de: rotacion' using errcode = '22023', hint = 'falta_visto';
    end if;
    v_igual := app.revisar_guardado('acceso', 'public.residentes', p_residente, p_visto,
      jsonb_build_object('rotacion', v_ahora - v_sin), jsonb_build_object('rotacion', v_nuevo - v_sin),
      '{"rotacion": ["rotante", "fin_rotacion"]}') = 'igual';
    -- En su propio paso, para que la revisión corra siempre.
    v_igual := v_igual and v_ahora = v_nuevo;
  end if;
  if not v_igual then
    update public.residentes x set rotante = v_rotante, fin_rotacion = p_fin where x.personal_id = p_residente;
  end if;
  return app.guardado_listo(p_clave, v_ahora || jsonb_build_object('igual', v_igual));
end $$;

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
                    where a.personal_id = p_persona and a.actividad = p_actividad and a.anulado_en is null
                    order by a.dia_semana);
  if v_previo is not null then
    -- Cada día es un renglón: «quién» es quien movió el último.
    if not app.lista_sigue(v_visto, v_antes::text[], v_dias::text[]) then
      select c.registro_id into v_registro
        from auditoria.cambios c
        join public.asignaciones_semanales a on a.id = c.registro_id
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
   where a.personal_id = p_persona and a.actividad = p_actividad and a.anulado_en is null
     and a.dia_semana <> all (v_dias);
  insert into public.asignaciones_semanales (unidad_id, servicio_id, personal_id, dia_semana, actividad)
  select j.unidad_id, j.servicio_id, p_persona, d, p_actividad from unnest(v_dias) d where d <> all (v_antes);
  return app.guardado_listo(p_clave, jsonb_build_object('anteriores', v_antes, 'quedaron', v_dias));
end $$;

create or replace function app.fn_asignar_guardia(
  p_residente uuid, p_guardia uuid, p_desde date default null, p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_jefe_guardias();
  v_desde date := coalesce(p_desde, app.dia_de_guardia(now()));
  v_previo jsonb;
  v_id uuid;
  v_revisado text;
  a public.guardia_asignaciones;
begin
  v_previo := app.guardado_repetido(p_clave, 'guardia', jsonb_build_object(
    'residente', p_residente, 'guardia', p_guardia, 'desde', p_desde, 'visto', p_visto));
  if not exists (select from public.residentes r where r.personal_id = p_residente and r.servicio_id = v_servicio) then
    raise exception 'Solo residentes del servicio' using errcode = '22023';
  end if;
  perform from public.residentes r where r.personal_id = p_residente for no key update;
  select * into a from public.guardia_asignaciones x
   where x.residente_id = p_residente and x.anulado_en is null and x.desde <= v_desde
     and (x.hasta is null or x.hasta >= v_desde);
  if v_previo is not null then
    perform app.revisar_repetido('public.guardia_asignaciones', a.id, jsonb_build_object('guardia', a.guardia_id),
      jsonb_build_object('guardia', p_guardia), '{"guardia": ["guardia_id"]}');
    return v_previo;
  end if;
  if p_guardia is null or not exists (select from public.guardias g
                                       where g.id = p_guardia and g.servicio_id = v_servicio and g.activa) then
    raise exception 'Elige una guardia activa del servicio' using errcode = '22023';
  end if;
  v_revisado := app.revisar_guardado('acceso', 'public.guardia_asignaciones', a.id, p_visto,
    jsonb_build_object('guardia', a.guardia_id), jsonb_build_object('guardia', p_guardia),
    '{"guardia": ["guardia_id"]}');
  if v_revisado = 'igual' then
    v_id := a.id;
  else
    update public.guardia_asignaciones set anulado_en = now()
     where residente_id = p_residente and anulado_en is null and desde >= v_desde;
    update public.guardia_asignaciones set hasta = v_desde - 1
     where residente_id = p_residente and anulado_en is null and desde < v_desde
       and (hasta is null or hasta >= v_desde);
    insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
    values (app.unidad_id(), v_servicio, p_residente, p_guardia, v_desde) returning id into v_id;
  end if;
  return app.guardado_listo(p_clave, jsonb_build_object('id', v_id, 'igual', a.guardia_id is not distinct from p_guardia));
end $$;

create or replace function app.fn_ordenar_rol(orden uuid[], p_visto jsonb default null, p_clave uuid default null) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_repetido jsonb;
  v_ahora uuid[];
  v_final uuid[];
  v_orden uuid[];
  v_registro uuid;
  v_sigue boolean := true;
  v_total integer;
  v_validos integer;
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe ordena el rol' using errcode = '42501';
  end if;
  if orden is null then
    raise exception 'Falta el orden del rol' using errcode = '22023';
  end if;
  if cardinality(orden) <> (select count(distinct x) from unnest(orden) x where x is not null) then
    raise exception 'El rol no puede repetir ni dejar huecos' using errcode = '22023';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'rol', jsonb_build_object('orden', orden, 'visto', p_visto));

  -- Un solo cambio del rol a la vez (el mismo candado del alta que entra al rol). Las personas van antes que sus
  -- datos, como en la baja.
  perform from public.servicios s where s.id = v_servicio for no key update;
  perform from public.personal p
    where p.servicio_id = v_servicio and p.tipo = 'medico_base' order by p.id for share;
  perform from public.medicos_base m where m.servicio_id = v_servicio order by m.personal_id for update;
  v_ahora := array(select m.personal_id from public.medicos_base m join public.personal p on p.id = m.personal_id
                    where m.servicio_id = v_servicio and p.activo and m.orden_rol is not null order by m.orden_rol);

  if v_repetido is not null then
    v_sigue := app.lista_como_quedo(
      case when p_visto ? 'orden' then array(select jsonb_array_elements_text(p_visto -> 'orden')) end,
      v_ahora::text[], orden::text[],
      case when v_repetido ? 'orden' then array(select jsonb_array_elements_text(v_repetido -> 'orden')) else orden::text[] end);
  elsif p_visto ? 'orden' and app.guardados_protegidos('acceso') then
    v_final := app.mezclar_orden(array(select jsonb_array_elements_text(p_visto -> 'orden'))::uuid[], v_ahora, orden);
    v_sigue := v_final is not null;
  end if;
  if not v_sigue then
    -- El rol vive en un renglón por médico: «quién» es quien movió el último; entrar o salir no es mover el orden.
    select c.registro_id into v_registro
      from public.medicos_base m
      cross join lateral (
        select b.registro_id, b.ocurrido_en, b.id, num_nulls(b.antes ->> 'orden_rol', b.despues ->> 'orden_rol') as entra_o_sale
          from auditoria.cambios b
         where b.tabla = 'public.medicos_base' and b.registro_id = m.personal_id and b.campos && '{orden_rol}'
           and b.antes ->> 'orden_rol' is distinct from b.despues ->> 'orden_rol'
         order by entra_o_sale, b.ocurrido_en desc, b.id desc limit 1) c
     where m.servicio_id = v_servicio
     order by c.entra_o_sale, c.ocurrido_en desc, c.id desc limit 1;
  end if;
  if v_repetido is not null then
    if not v_sigue then
      perform app.revisar_repetido('public.medicos_base', v_registro, jsonb_build_object('orden', v_ahora),
        jsonb_build_object('orden', coalesce(v_repetido -> 'orden', to_jsonb(orden))), '{"orden": ["orden_rol"]}');
    end if;
    return (v_repetido ->> 'total')::integer;
  end if;
  v_orden := coalesce(v_final, orden, '{}');
  -- Si se pudo juntar, lo visto ya es lo que hay; si no, aquí se rechaza.
  perform app.revisar_guardado('acceso', 'public.medicos_base', v_registro,
    case when v_final is null then p_visto else jsonb_build_object('orden', v_ahora) end,
    jsonb_build_object('orden', v_ahora), jsonb_build_object('orden', v_orden), '{"orden": ["orden_rol"]}');

  v_total := cardinality(v_orden);
  select count(*) into v_validos
    from public.personal p join public.medicos_base m on m.personal_id = p.id
   where p.id = any (v_orden) and p.servicio_id = v_servicio
     and p.tipo = 'medico_base' and p.activo;
  if v_validos <> v_total then
    raise exception 'En el rol solo entran médicos de base activos del servicio' using errcode = '22023';
  end if;

  set constraints public.medicos_base_orden_rol_unico deferred;
  update public.medicos_base m set orden_rol = null
   where m.servicio_id = v_servicio and m.orden_rol is not null and not (m.personal_id = any (v_orden));
  update public.medicos_base m set orden_rol = o.lugar
    from unnest(v_orden) with ordinality as o (id, lugar)
   where m.personal_id = o.id and m.servicio_id = v_servicio and m.orden_rol is distinct from o.lugar;
  set constraints public.medicos_base_orden_rol_unico immediate;
  perform app.guardado_listo(p_clave, jsonb_build_object('total', v_total, 'orden', v_orden));
  return v_total;
end $$;

create or replace function app.fn_ordenar_rotacion(p_orden uuid[], p_visto jsonb default null, p_clave uuid default null)
returns uuid[]
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_jefe_guardias();
  v_repetido jsonb;
  v_rot public.guardia_rotaciones;
  v_ahora uuid[];
  v_final uuid[];
  v_visto uuid[];
  v_orden uuid[] := p_orden;
begin
  if cardinality(p_orden) is null or cardinality(p_orden) = 0 then
    raise exception 'La rotación lleva al menos una guardia' using errcode = '22023';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'rotacion_orden', jsonb_build_object('orden', p_orden, 'visto', p_visto));
  perform app.apartar_guardias();
  v_rot := app.rotacion_vigente(v_servicio);
  v_ahora := coalesce(v_rot.orden, '{}');
  if v_repetido is not null then
    v_final := array(select jsonb_array_elements_text(v_repetido -> 'orden'))::uuid[];
    v_visto := case when p_visto ? 'orden' then array(select jsonb_array_elements_text(p_visto -> 'orden'))::uuid[] end;
    -- Lo suyo: las que puso y su orden, que da la vuelta. Las que otra persona sumó o sacó no lo mueven.
    v_orden := app.orden_comun(v_final, p_orden);
    if not app.lista_sigue(v_visto::text[], v_ahora::text[],
             (p_orden || array(select x from unnest(v_visto) x where x = any (v_final) and x <> all (p_orden)))::text[])
       or app.orden_comun(v_orden, v_ahora, true) <> app.orden_comun(v_ahora, v_orden, true) then
      perform app.revisar_repetido('public.guardia_rotaciones', v_rot.id, jsonb_build_object('orden', v_ahora),
                                   jsonb_build_object('orden', v_final));
    end if;
    return v_final;
  end if;
  if exists (select from unnest(p_orden) x
              where not exists (select from public.guardias g where g.id = x and g.servicio_id = v_servicio)) then
    raise exception 'Solo guardias activas en la rotación' using errcode = '22023';
  end if;

  if p_visto ? 'orden' and app.guardados_protegidos('acceso') then
    v_final := app.mezclar_orden(array(select jsonb_array_elements_text(p_visto -> 'orden'))::uuid[], v_ahora, p_orden, true);
    if v_final is not null then
      v_final := app.orden_comun(v_final, v_ahora)
              || array(select x from unnest(v_ahora) with ordinality l(x, i) where not x = any (v_final) order by i);
      v_orden := v_final;
    end if;
  end if;
  if app.revisar_guardado('acceso', 'public.guardia_rotaciones', v_rot.id,
       case when v_final is null then p_visto else jsonb_build_object('orden', v_ahora) end,
       jsonb_build_object('orden', v_ahora), jsonb_build_object('orden', v_orden)) = 'guardar' then
    if exists (select from unnest(v_orden) x
                where not exists (select from public.guardias g
                                   where g.id = x and g.servicio_id = v_servicio and g.activa)) then
      raise exception 'Solo guardias activas en la rotación' using errcode = '22023';
    end if;
    perform app.continuar_rotacion(v_servicio, v_orden);
  end if;
  perform app.guardado_listo(p_clave, jsonb_build_object('orden', v_orden));
  return v_orden;
end $$;

create or replace function app.fn_fijar_rotacion(p_desde date, p_orden uuid[], p_visto jsonb default null, p_clave uuid default null)
returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_jefe_guardias();
  v_hoy date := app.dia_de_guardia(now());
  v_repetido jsonb;
  v_rot public.guardia_rotaciones;
  v_ahora jsonb;
  v_nueva jsonb;
  v_id uuid;
begin
  if p_desde is null or abs(p_desde - v_hoy) > 400 then
    raise exception 'Elige una fecha de arranque de este año' using errcode = '22023';
  end if;
  if cardinality(p_orden) is null or cardinality(p_orden) = 0 then
    raise exception 'La rotación lleva al menos una guardia' using errcode = '22023';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'rotacion_arranque',
                                      jsonb_build_object('desde', p_desde, 'orden', p_orden, 'visto', p_visto));
  perform app.apartar_guardias();
  v_rot := app.rotacion_vigente(v_servicio);
  v_ahora := jsonb_build_object('rotacion', case when v_rot.id is not null then
    jsonb_build_object('ancla', coalesce(v_rot.ancla, v_rot.desde), 'orden', v_rot.orden) end);
  v_nueva := jsonb_build_object('rotacion', jsonb_build_object('ancla', p_desde, 'orden', p_orden));
  if v_repetido is not null then
    perform app.revisar_repetido('public.guardia_rotaciones', v_rot.id, v_ahora, v_nueva,
                                 '{"rotacion": ["orden", "ancla"]}');
    return (v_repetido ->> 'id')::uuid;
  end if;
  if exists (select from unnest(p_orden) x
              where not exists (select from public.guardias g where g.id = x and g.servicio_id = v_servicio)) then
    raise exception 'Solo guardias activas en la rotación' using errcode = '22023';
  end if;
  -- Aunque sea igual a lo que hay, se fija: lo que hay puede regir hasta mañana y el arranque rige desde hoy.
  perform app.revisar_guardado('acceso', 'public.guardia_rotaciones', v_rot.id, p_visto, v_ahora, v_nueva,
    '{"rotacion": ["orden", "ancla"]}');
  if exists (select from unnest(p_orden) x
              where not exists (select from public.guardias g
                                 where g.id = x and g.servicio_id = v_servicio and g.activa)) then
    raise exception 'Solo guardias activas en la rotación' using errcode = '22023';
  end if;
  v_id := app.guardar_rotacion(v_servicio, v_hoy - 1, p_orden, p_desde);
  perform app.guardado_listo(p_clave, jsonb_build_object('id', v_id));
  return v_id;
end $$;

create or replace function app.fn_guardia_crear(p_nombre text, p_clave uuid default null) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_jefe_guardias();
  v_repetido jsonb;
  v_id uuid;
begin
  v_repetido := app.guardado_repetido(p_clave, 'guardia_crear', jsonb_build_object('nombre', p_nombre));
  perform app.apartar_guardias();
  if v_repetido is not null then
    v_id := (v_repetido ->> 'id')::uuid;
    perform app.repetido_se_retiro(
      not exists (select from public.guardias g where g.id = v_id and g.servicio_id = v_servicio and g.activa),
      'public.guardias', v_id, '{activa}');
    return v_id;
  end if;
  insert into public.guardias (unidad_id, servicio_id, nombre)
  values (app.unidad_id(), v_servicio, btrim(p_nombre)) returning id into v_id;
  perform app.continuar_rotacion(v_servicio, coalesce(app.orden_vigente(v_servicio), '{}') || v_id);
  perform app.guardado_listo(p_clave, jsonb_build_object('id', v_id));
  return v_id;
end $$;

create or replace function app.fn_guardia_renombrar(p_guardia uuid, p_nombre text, p_visto jsonb default null, p_clave uuid default null)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_jefe_guardias();
  v_repetido jsonb;
  v_ahora text;
begin
  v_repetido := app.guardado_repetido(p_clave, 'guardia_nombre',
    jsonb_build_object('guardia', p_guardia, 'nombre', p_nombre, 'visto', p_visto));
  select g.nombre into v_ahora from public.guardias g
   where g.id = p_guardia and g.servicio_id = v_servicio for update;
  if not found then
    raise exception 'Guardia inexistente' using errcode = 'P0002';
  end if;
  if v_repetido is not null then
    perform app.revisar_repetido('public.guardias', p_guardia, jsonb_build_object('nombre', v_ahora),
                                 jsonb_build_object('nombre', btrim(p_nombre)));
    return;
  end if;
  if app.revisar_guardado('acceso', 'public.guardias', p_guardia, p_visto, jsonb_build_object('nombre', v_ahora),
                          jsonb_build_object('nombre', btrim(p_nombre))) = 'guardar' then
    update public.guardias set nombre = btrim(p_nombre) where id = p_guardia and servicio_id = v_servicio;
  end if;
  perform app.guardado_listo(p_clave, '{}');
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
      elsif not (select activa from public.guardias where id = v_id) then
        update public.guardias set activa = true where id = v_id;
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

create or replace function app.fn_guardia_activa(
  p_guardia uuid, p_activa boolean, p_visto jsonb default null, p_clave uuid default null, p_a_su_lugar boolean default false)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_jefe_guardias();
  v_repetido jsonb;
  v_ahora boolean;
  v_salio_de uuid[];
  v_orden uuid[];
  v_cambio boolean;
begin
  -- Sin p_a_su_lugar, los datos de la clave son los de 1326: lo guardado antes se puede repetir.
  v_repetido := app.guardado_repetido(p_clave, 'guardia_activa',
    jsonb_build_object('guardia', p_guardia, 'activa', p_activa, 'visto', p_visto)
    || case when p_a_su_lugar then '{"a_su_lugar": true}'::jsonb else '{}' end);
  perform app.apartar_guardias();
  select g.activa, g.salio_de into v_ahora, v_salio_de from public.guardias g
   where g.id = p_guardia and g.servicio_id = v_servicio for update;
  if not found then
    raise exception 'Guardia no encontrada' using errcode = 'P0002';
  end if;
  if v_repetido is not null then
    perform app.revisar_repetido('public.guardias', p_guardia, jsonb_build_object('activa', v_ahora),
                                 jsonb_build_object('activa', p_activa));
    return v_repetido;
  end if;
  v_cambio := app.revisar_guardado('acceso', 'public.guardias', p_guardia, p_visto, jsonb_build_object('activa', v_ahora),
                                   jsonb_build_object('activa', p_activa)) = 'guardar';
  v_cambio := v_cambio and v_ahora is distinct from p_activa;
  if v_cambio then
    v_orden := coalesce(app.orden_vigente(v_servicio), '{}');
    update public.guardias
       set activa = p_activa,
           salio_de = case when not p_activa then app.orden_con_las_de_fuera(v_servicio, v_orden) end
     where id = p_guardia and servicio_id = v_servicio;
    -- «Reactivar» la lleva al final: su lugar de antes ya no dice el de las que siguen fuera.
    if p_activa and not p_a_su_lugar then
      update public.guardias set salio_de = array_remove(salio_de, p_guardia)
       where servicio_id = v_servicio and not activa and p_guardia = any (salio_de);
    end if;
    if p_activa then
      if array_position(v_orden, p_guardia) is null then
        perform app.continuar_rotacion(v_servicio, case when p_a_su_lugar
          then app.orden_con_su_lugar(v_orden, p_guardia, v_salio_de) else v_orden || p_guardia end);
      end if;
    elsif array_position(v_orden, p_guardia) is not null then
      perform app.continuar_rotacion(v_servicio, array_remove(v_orden, p_guardia));
    end if;
  end if;
  return app.guardado_listo(p_clave, jsonb_build_object('cambio', v_cambio));
end $$;

create or replace function app.fn_cambiar_datos_colegiada(
  p_persona uuid, p_nombre text, p_grupo text, p_servicio_origen_nombre text,
  p_visto jsonb default null, p_clave uuid default null)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  p public.personal;
  c public.colegiada_miembros;
  v_nombre text := btrim(regexp_replace(p_nombre, '\s+', ' ', 'g'));
  v_origen text := btrim(regexp_replace(p_servicio_origen_nombre, '\s+', ' ', 'g'));
  v_donde constant jsonb := '{"nombre": {"tabla": "public.personal", "columnas": ["nombre_completo"]},
    "grupo": {"tabla": "public.personal", "columnas": ["tipo"]},
    "servicio_origen": {"tabla": "public.colegiada_miembros", "columnas": ["servicio_origen_nombre"]}}';
  v_previo jsonb;
  v_ahora jsonb;
  v_nuevo jsonb;
  v_que text;
begin
  v_previo := app.autor_repetido(m, p_clave, 'datos_colegiada', jsonb_build_object('persona', p_persona, 'nombre', v_nombre,
       'grupo', p_grupo, 'servicio_origen', v_origen, 'visto', p_visto));
  p := app.persona_de_la_colegiada(p_persona, m.unidad_id);
  if p.id is null then
    raise exception 'Persona no disponible en tu colegiada' using errcode = '42501';
  end if;
  if (v_nombre is not null and length(v_nombre) not between 3 and 200)
     or (p_grupo is not null and p_grupo not in ('colegiada_medico', 'colegiada_asistente'))
     or length(v_origen) > 120 then
    raise exception 'Datos inválidos' using errcode = '22023';
  end if;
  select * into c from public.colegiada_miembros x
   where x.personal_id = p.id and x.servicio_id = p.servicio_id and x.unidad_id = p.unidad_id for update;
  -- Solo lo que se cambia.
  v_nuevo := case when v_nombre is not null then jsonb_build_object('nombre', v_nombre) else '{}' end
          || case when p_grupo is not null then jsonb_build_object('grupo', p_grupo) else '{}' end
          || case when v_origen is not null then jsonb_build_object('servicio_origen', nullif(v_origen, '')) else '{}' end;
  v_ahora := jsonb_build_object('nombre', p.nombre_completo, 'grupo', p.tipo, 'servicio_origen', c.servicio_origen_nombre);
  if v_previo is not null then
    perform app.autor_revisar_repetido(m, p.id, v_ahora, v_nuevo, v_donde);
    return;
  end if;
  v_que := app.autor_revisar(m, p.id, p_visto, v_ahora, v_nuevo, v_donde);
  if v_que = 'guardar' then
    update public.personal x
       set nombre_completo = coalesce(v_nombre, x.nombre_completo),
           tipo = coalesce(p_grupo::public.tipo_personal, x.tipo)
     where x.id = p.id
       and (x.nombre_completo is distinct from coalesce(v_nombre, x.nombre_completo)
            or x.tipo is distinct from coalesce(p_grupo::public.tipo_personal, x.tipo));
    update public.colegiada_miembros x
       set servicio_origen_nombre = case when v_origen is null then x.servicio_origen_nombre else nullif(v_origen, '') end,
           actualizado_en = now()
     where x.personal_id = p.id and x.servicio_id = p.servicio_id and x.unidad_id = p.unidad_id;
    perform app.registrar_evento_acceso(p.servicio_id, 'colegiada_cambio', p.id, null,
      concat_ws(' · ', case when v_nombre is not null then 'nombre' end, p_grupo,
                case when v_origen is not null then 'servicio de origen' end),
      auth.uid());
  end if;
  perform app.autor_listo(m, p_clave, '{}');
end $$;

create or replace function app.fn_cambiar_datos_proveedor(
  p_persona uuid, p_nombre text, p_empresa_nombre text, p_referencia text,
  p_visto jsonb default null, p_clave uuid default null)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_proveedores();
  p public.personal;
  m public.proveedores_miembros;
  v_nombre text := btrim(regexp_replace(p_nombre, '\s+', ' ', 'g'));
  v_empresa text := btrim(regexp_replace(p_empresa_nombre, '\s+', ' ', 'g'));
  v_ref text := btrim(p_referencia);
  v_previo jsonb;
  v_nuevo_nombre jsonb;
  v_empresa_ahora jsonb;
  v_nueva_empresa jsonb;
  v_que_nombre text;
  v_que_empresa text;
begin
  v_previo := app.guardado_repetido(p_clave, 'datos_proveedor', jsonb_build_object('persona', p_persona, 'nombre', v_nombre,
       'empresa', v_empresa, 'referencia', v_ref, 'visto', p_visto));
  p := app.proveedor_del_servicio(p_persona, j.servicio_id, j.unidad_id);
  if p.id is null then
    raise exception 'Proveedor no disponible en este servicio' using errcode = '42501';
  end if;
  if (v_nombre is not null and length(v_nombre) not between 3 and 200)
     or (v_empresa is not null and length(v_empresa) not between 1 and 120)
     or (v_ref is not null and v_ref <> ''
         and v_ref !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
    raise exception 'Datos inválidos' using errcode = '22023';
  end if;
  select * into m from public.proveedores_miembros x
   where x.personal_id = p.id and x.servicio_id = p.servicio_id and x.unidad_id = p.unidad_id for update;
  v_nuevo_nombre := case when v_nombre is not null then jsonb_build_object('nombre', v_nombre) else '{}' end;
  v_empresa_ahora := jsonb_build_object('empresa',
    jsonb_build_object('nombre', m.empresa_nombre, 'referencia', m.referencia_externa));
  v_nueva_empresa := case when v_empresa is null and v_ref is null then '{}'
    else jsonb_build_object('empresa', jsonb_build_object('nombre', coalesce(v_empresa, m.empresa_nombre),
           'referencia', case when v_ref is null then m.referencia_externa else nullif(v_ref, '')::uuid end)) end;
  -- Cada dato vive en su tabla: se revisan en dos pasos y, si uno choca, no se guarda nada.
  if v_previo is not null then
    perform app.revisar_repetido('public.personal', p.id, jsonb_build_object('nombre', p.nombre_completo), v_nuevo_nombre,
                                 '{"nombre": ["nombre_completo"]}');
    perform app.revisar_repetido('public.proveedores_miembros', p.id, v_empresa_ahora, v_nueva_empresa,
                                 '{"empresa": ["empresa_nombre", "referencia_externa"]}');
    return;
  end if;
  v_que_nombre := app.revisar_guardado('acceso', 'public.personal', p.id, p_visto,
    jsonb_build_object('nombre', p.nombre_completo), v_nuevo_nombre, '{"nombre": ["nombre_completo"]}');
  v_que_empresa := app.revisar_guardado('acceso', 'public.proveedores_miembros', p.id, p_visto,
    v_empresa_ahora, v_nueva_empresa, '{"empresa": ["empresa_nombre", "referencia_externa"]}');
  if v_que_nombre = 'guardar' or v_que_empresa = 'guardar' then
    update public.personal x set nombre_completo = v_nombre
     where x.id = p.id and v_nombre is not null and x.nombre_completo is distinct from v_nombre;
    update public.proveedores_miembros x
       set empresa_nombre = coalesce(v_empresa, x.empresa_nombre),
           referencia_externa = case when v_ref is null then x.referencia_externa else nullif(v_ref, '')::uuid end,
           actualizado_en = now()
     where x.personal_id = p.id and x.servicio_id = p.servicio_id and x.unidad_id = p.unidad_id;
    perform app.registrar_evento_acceso(p.servicio_id, 'proveedor_cambio', p.id, null,
      concat_ws(' · ', case when v_nombre is not null then 'nombre' end,
                case when v_empresa is not null then 'empresa' end,
                case when v_ref is not null then 'referencia' end,
                format('Por %s', j.nombre_completo)),
      auth.uid());
  end if;
  perform app.guardado_listo(p_clave, '{}');
end $$;

create or replace function app.fn_poner_telefono(
  p_persona uuid, p_telefono text, p_visto jsonb default null, p_clave uuid default null)
returns text
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  a record;
  v_tel text := app.telefono_normalizado(p_telefono);
  v_antes text;
  v_previo jsonb;
  v_donde jsonb;
  v_que text := 'guardar';
begin
  a := app.persona_administrada(p_persona);
  v_previo := app.autor_repetido(a.autor, p_clave, 'telefono', jsonb_build_object(
    'persona', p_persona, 'telefono', p_telefono, 'visto', p_visto));
  if nullif(btrim(coalesce(p_telefono, '')), '') is not null and v_tel is null then
    raise exception 'El teléfono lleva 10 números' using errcode = '22023';
  end if;
  select t.telefono, jsonb_build_object('por', app.autor_quien(a.autor, t.actualizado_por), 'en', t.actualizado_en)
    into v_antes, v_donde
    from privado.telefonos_personal t where t.personal_id = (a.persona).id;
  if p_visto is not null or v_previo is not null then
    if v_antes is null then
      select jsonb_build_object('en', e.ocurrido_en, 'por', app.autor_quien(a.autor,
               (select x.id from public.personal x
                 where x.auth_user_id = e.auth_user_id and x.unidad_id = (a.persona).unidad_id)))
        into v_donde
        from public.eventos_acceso e
       where e.personal_id = (a.persona).id and e.unidad_id = (a.persona).unidad_id and e.tipo = 'telefono_quitado'
       order by e.ocurrido_en desc, e.id desc
       limit 1;
    end if;
    v_donde := jsonb_build_object('telefono', coalesce(v_donde, '{"por": null, "en": null}'));
  end if;
  if v_previo is not null then
    perform app.autor_revisar_repetido(a.autor, (a.persona).id, jsonb_build_object('telefono', v_antes),
      jsonb_build_object('telefono', v_tel), v_donde, jsonb_build_object('telefono', app.telefono_tapado(v_antes)));
    return v_previo ->> 'tapado';
  end if;
  if p_visto is not null then
    v_que := app.autor_revisar(a.autor, (a.persona).id,
      case when p_visto ? 'telefono'
           then jsonb_build_object('telefono', app.telefono_normalizado(p_visto ->> 'telefono')) else '{}' end,
      jsonb_build_object('telefono', v_antes), jsonb_build_object('telefono', v_tel), v_donde,
      jsonb_build_object('telefono', app.telefono_tapado(v_antes)));
  end if;
  if v_que = 'guardar' then
    perform app.guardar_telefono(a.persona, v_tel, (a.autor).id);
    if v_tel is distinct from v_antes then
      perform app.registrar_evento_acceso((a.persona).servicio_id,
        case when v_tel is null then 'telefono_quitado' else 'telefono_cambiado' end,
        (a.persona).id, null,
        concat_ws(' · ', app.telefono_tapado(coalesce(v_tel, v_antes)),
                  format('Por %s', (a.autor).nombre_completo)),
        auth.uid());
    end if;
  end if;
  perform app.autor_listo(a.autor, p_clave, jsonb_build_object('tapado', app.telefono_tapado(v_tel)));
  return app.telefono_tapado(v_tel);
end $$;

create or replace function app.fn_configurar_identidad(p_identidad jsonb, p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  j public.personal := app.jefe();
  v_columnas constant jsonb := '{"instituciones": ["membrete.instituciones", "membrete.institucion"],
    "unidad": ["membrete.unidad"], "delegacion": ["membrete.delegacion"], "ciudad": ["membrete.ciudad"]}';
  v_previo jsonb;
  v_limpio jsonb;
  v_ahora jsonb;
  v_visto jsonb := p_visto;
  v_cambia jsonb;
  v_lista text[];
begin
  if j.id is null or j.tipo <> 'jefe' or j.servicio_id is distinct from v_servicio
     or j.unidad_id is distinct from app.unidad_id() then
    raise exception 'Solo el jefe titular cambia la identidad de la unidad' using errcode = '42501';
  end if;
  v_previo := app.guardado_repetido(p_clave, 'identidad', jsonb_build_object('nueva', p_identidad, 'visto', p_visto));
  if p_identidad is null or not app.identidad_textos_validos(p_identidad)
     or (p_visto is not null and not app.identidad_textos_validos(p_visto)) then
    raise exception 'Identidad de la unidad mal formada' using errcode = '22023';
  end if;
  v_limpio := jsonb_build_object(
    'instituciones', (select coalesce(jsonb_agg(to_jsonb(btrim(x #>> '{}'))), '[]'::jsonb)
                        from jsonb_array_elements(coalesce(p_identidad -> 'instituciones', '[]'::jsonb)) x),
    'unidad', to_jsonb(nullif(btrim(p_identidad ->> 'unidad'), '')),
    'delegacion', to_jsonb(nullif(btrim(p_identidad ->> 'delegacion'), '')),
    'ciudad', to_jsonb(nullif(btrim(p_identidad ->> 'ciudad'), '')));
  perform from public.configuracion_servicio c
    where c.servicio_id = v_servicio and c.unidad_id = j.unidad_id for update;
  if v_previo is not null then
    select jsonb_object_agg(x, i -> x) into v_ahora
      from app.fn_identidad() i, unnest(array['instituciones', 'unidad', 'delegacion', 'ciudad']) x;
    -- Solo lo que tocó; sin lo que se vio, todo.
    select coalesce(jsonb_object_agg(x, v_limpio -> x), '{}') into v_cambia
      from jsonb_object_keys(v_limpio) x where p_visto is null or v_limpio -> x <> p_visto -> x;
    if v_cambia ? 'instituciones' and app.lista_como_quedo(
         case when p_visto is not null then array(select jsonb_array_elements_text(p_visto -> 'instituciones')) end,
         array(select jsonb_array_elements_text(v_ahora -> 'instituciones')),
         array(select jsonb_array_elements_text(v_limpio -> 'instituciones')),
         array(select jsonb_array_elements_text(coalesce(v_previo -> 'instituciones', v_limpio -> 'instituciones')))) then
      v_cambia := v_cambia - 'instituciones';
    end if;
    perform app.revisar_repetido('public.configuracion_servicio', v_servicio, v_ahora, v_cambia, v_columnas);
    return app.fn_identidad();
  end if;
  if p_visto is not null then
    if not p_visto ?& array['instituciones', 'unidad', 'delegacion', 'ciudad'] then
      raise exception 'Falta lo que se vio de la identidad' using errcode = '22023', hint = 'falta_visto';
    end if;
    if app.guardados_protegidos('acceso') then
      select jsonb_object_agg(k, i -> k) into v_ahora
        from app.fn_identidad() i, unnest(array['instituciones', 'unidad', 'delegacion', 'ciudad']) k;
      select coalesce(jsonb_object_agg(k, v_limpio -> k), '{}') into v_cambia
        from jsonb_object_keys(v_limpio) k where v_limpio -> k <> p_visto -> k;
      if v_cambia ? 'instituciones' then
        v_lista := app.mezclar_renglones(array(select jsonb_array_elements_text(p_visto -> 'instituciones')),
                                         array(select jsonb_array_elements_text(v_ahora -> 'instituciones')),
                                         array(select jsonb_array_elements_text(v_limpio -> 'instituciones')), 3);
        if v_lista is not null then
          v_cambia := v_cambia || jsonb_build_object('instituciones', v_lista);
          v_visto := v_visto || jsonb_build_object('instituciones', v_ahora -> 'instituciones');
        end if;
      end if;
      perform app.revisar_guardado('acceso', 'public.configuracion_servicio', v_servicio, v_visto, v_ahora, v_cambia,
        v_columnas);
      v_limpio := v_ahora || v_cambia;
    end if;
  end if;
  v_limpio := jsonb_strip_nulls(v_limpio);
  update public.configuracion_servicio c
     set membrete = (c.membrete - 'instituciones' - 'institucion' - 'unidad' - 'delegacion' - 'ciudad'
                     - 'servicio' - 'leyenda') || v_limpio
   where c.servicio_id = v_servicio
     and c.unidad_id = j.unidad_id
     and c.membrete is distinct from
         ((c.membrete - 'instituciones' - 'institucion' - 'unidad' - 'delegacion' - 'ciudad'
           - 'servicio' - 'leyenda') || v_limpio);
  perform app.guardado_listo(p_clave, jsonb_build_object('instituciones', coalesce(v_limpio -> 'instituciones', '[]')));
  return app.fn_identidad();
end $$;

create or replace function app.fn_configurar_formatos(p_config jsonb, p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_fabrica jsonb := app.formatos_config_fabrica();
  v_columnas constant jsonb := '{"laboratorio": ["banderas.formatos.laboratorio"],
    "prequirurgicos": ["banderas.formatos.prequirurgicos"], "riesgos": ["banderas.formatos.riesgos"],
    "beneficios": ["banderas.formatos.beneficios"]}';
  v_previo jsonb;
  v_nuevo jsonb;
  v_ahora jsonb;
  v_visto jsonb := p_visto;
  v_cambia jsonb;
  v_lista text[];
  v_dejo text[];
  v_limpio jsonb;
  k text;
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe cambia los catálogos de los formatos' using errcode = '42501';
  end if;
  v_previo := app.guardado_repetido(p_clave, 'formatos', jsonb_build_object('nuevos', p_config, 'visto', p_visto));
  if p_config is not null and jsonb_typeof(p_config) = 'null' then
    p_config := null;
  end if;
  if (p_config is not null and not app.formatos_config_valida(p_config))
     or (p_visto is not null and not app.formatos_config_valida(p_visto)) then
    raise exception 'Catálogo de formatos mal formado' using errcode = '22023';
  end if;
  -- Lo que no viene es lo de fábrica.
  select jsonb_object_agg(d.key, case when jsonb_typeof(d.value) = 'string' then to_jsonb(btrim(d.value #>> '{}'))
           else (select coalesce(jsonb_agg(to_jsonb(btrim(x #>> '{}'))), '[]') from jsonb_array_elements(d.value) x) end)
    into v_nuevo from jsonb_each(v_fabrica || coalesce(p_config, '{}')) d;
  perform from public.configuracion_servicio c where c.servicio_id = v_servicio for update;
  if v_previo is not null then
    v_ahora := app.fn_formatos_config() - 'editable' - 'de_fabrica';
    -- Solo lo que tocó; sin lo que se vio, todo.
    select coalesce(jsonb_object_agg(d.key, d.value), '{}') into v_cambia
      from jsonb_each(v_nuevo) d where p_visto is null or d.value <> p_visto -> d.key;
    foreach k in array array['laboratorio', 'prequirurgicos'] loop
      continue when not v_cambia ? k;
      -- Una marca que no se guardó, porque su estudio ya no estaba en la lista corta, no cuenta como suya.
      v_dejo := array(select jsonb_array_elements_text(coalesce(v_previo -> k, v_nuevo -> k)));
      v_lista := array(select x from jsonb_array_elements_text(v_nuevo -> k) x
                        where x = any (v_dejo) or coalesce(p_visto -> k ? x, false));
      if app.lista_como_quedo(case when p_visto is not null then array(select jsonb_array_elements_text(p_visto -> k)) end,
                              array(select jsonb_array_elements_text(v_ahora -> k)), v_lista, v_dejo) then
        v_cambia := v_cambia - k;
      end if;
    end loop;
    perform app.revisar_repetido('public.configuracion_servicio', v_servicio, v_ahora, v_cambia, v_columnas);
    return app.fn_formatos_config();
  end if;
  if p_visto is not null then
    if not p_visto ?& array['laboratorio', 'prequirurgicos', 'riesgos', 'beneficios'] then
      raise exception 'Falta lo que se vio de los formatos' using errcode = '22023', hint = 'falta_visto';
    end if;
    if app.guardados_protegidos('acceso') then
      v_ahora := app.fn_formatos_config() - 'editable' - 'de_fabrica';
      select coalesce(jsonb_object_agg(d.key, d.value), '{}') into v_cambia
        from jsonb_each(v_nuevo) d where d.value <> p_visto -> d.key;
      foreach k in array array['laboratorio', 'prequirurgicos'] loop
        -- Si nadie más la tocó, queda tal cual, con su orden.
        if v_cambia ? k and v_ahora -> k <> p_visto -> k then
          v_lista := app.lista_protegida('acceso', array(select jsonb_array_elements_text(p_visto -> k)),
                                         array(select jsonb_array_elements_text(v_ahora -> k)),
                                         array(select jsonb_array_elements_text(v_nuevo -> k)));
          if cardinality(v_lista) <= 24 and (k <> 'laboratorio' or cardinality(v_lista) > 0) then
            v_cambia := v_cambia || jsonb_build_object(k, v_lista);
            v_visto := v_visto || jsonb_build_object(k, v_ahora -> k);
          end if;
        end if;
      end loop;
      perform app.revisar_guardado('acceso', 'public.configuracion_servicio', v_servicio, v_visto, v_ahora, v_cambia,
        v_columnas);
      v_nuevo := v_ahora || v_cambia;
      -- Solo abre marcado lo que sigue en la lista corta.
      v_nuevo := v_nuevo || jsonb_build_object('prequirurgicos',
        (select coalesce(jsonb_agg(x order by i), '[]')
           from jsonb_array_elements(v_nuevo -> 'prequirurgicos') with ordinality r(x, i)
          where v_nuevo -> 'laboratorio' @> x));
    end if;
  end if;
  -- Solo se guarda lo que difiere de fábrica.
  select coalesce(jsonb_object_agg(d.key, d.value), '{}') into v_limpio
    from jsonb_each(v_nuevo) d where d.value <> v_fabrica -> d.key;
  if v_limpio = '{}'::jsonb then
    update public.configuracion_servicio c set banderas = c.banderas - 'formatos'
     where c.servicio_id = v_servicio and c.banderas ? 'formatos';
  else
    update public.configuracion_servicio c set banderas = jsonb_set(c.banderas, '{formatos}', v_limpio)
     where c.servicio_id = v_servicio and c.banderas -> 'formatos' is distinct from v_limpio;
  end if;
  perform app.guardado_listo(p_clave, v_nuevo - 'riesgos' - 'beneficios');
  return app.fn_formatos_config();
end $$;

create or replace function app.fn_elegir_tipo_hospital(
  p_tipo public.tipo_hospital, p_visto jsonb default null, p_clave uuid default null, p_espera integer default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  j public.personal := app.jefe();
  v_unidad uuid;
  v_tipo public.tipo_hospital;
  v_ajuste integer;
  v_previo jsonb;
  v_antes jsonb := '{}';
begin
  if j.id is null or j.tipo <> 'jefe' or j.servicio_id is distinct from v_servicio
     or j.unidad_id is distinct from app.unidad_id() then
    raise exception 'Solo el jefe titular elige el tipo de hospital' using errcode = '42501';
  end if;
  v_previo := app.guardado_repetido(p_clave, 'tipo_hospital', jsonb_build_object(
    'tipo', p_tipo, 'visto', p_visto, 'espera', p_espera));
  if p_espera is not null and p_espera not between 1 and 72 then
    raise exception 'El umbral va de 1 a 72 horas' using errcode = '22023';
  end if;
  select u.id, u.tipo_hospital into v_unidad, v_tipo
    from public.servicios s join public.unidades u on u.id = s.unidad_id
   where s.id = v_servicio and s.unidad_id = j.unidad_id
     for no key update of u;
  if v_previo is not null then
    perform app.revisar_repetido('public.unidades', v_unidad, jsonb_build_object('tipo', v_tipo),
                                 jsonb_build_object('tipo', p_tipo), '{"tipo": ["tipo_hospital"]}');
    -- La espera solo se compara si la pidió y se guardó.
    if v_previo ? 'espera' then
      perform from public.configuracion_servicio c where c.servicio_id = v_servicio and c.unidad_id = v_unidad for update;
      select app.umbral_espera_cama(v_servicio) into v_ajuste
        from public.configuracion_servicio c
       where c.servicio_id = v_servicio and c.banderas #> '{censo,espera_cama_alerta_horas}' is not null;
      perform app.revisar_repetido('public.configuracion_servicio', v_servicio, jsonb_build_object('espera', v_ajuste),
        jsonb_build_object('espera', p_espera), '{"espera": ["banderas.censo.espera_cama_alerta_horas"]}');
    end if;
    return app.tipo_hospital_servicio(v_servicio) || (v_previo - 'espera');
  end if;
  perform app.revisar_guardado('acceso', 'public.unidades', v_unidad, p_visto, jsonb_build_object('tipo', v_tipo),
    jsonb_build_object('tipo', p_tipo), '{"tipo": ["tipo_hospital"]}');
  if v_tipo is distinct from p_tipo then
    -- Primero se aparta el renglón y luego se lee: así se ve lo último que se guardó.
    perform from public.configuracion_servicio c where c.servicio_id = v_servicio and c.unidad_id = v_unidad for update;
    select app.umbral_espera_cama(v_servicio) into v_ajuste
      from public.configuracion_servicio c
     where c.servicio_id = v_servicio and c.banderas #> '{censo,espera_cama_alerta_horas}' is not null;
    if p_visto ? 'espera' then
      perform app.revisar_guardado('acceso', 'public.configuracion_servicio', v_servicio, p_visto,
        jsonb_build_object('espera', nullif(v_ajuste, coalesce(app.umbral_urgencias_por_tipo(v_servicio), 8))),
        jsonb_build_object('espera', p_espera), '{"espera": ["banderas.censo.espera_cama_alerta_horas"]}');
    end if;
    update public.unidades u
       set tipo_hospital = p_tipo,
           nivel_atencion = coalesce(app.nivel_de_tipo_hospital(p_tipo), 2)
     where u.id = v_unidad;
    -- El tipo asigna el umbral de espera en urgencias: se retira el ajuste a mano del servicio, o se pone el que se pide.
    update public.configuracion_servicio c
       set banderas = case when p_espera is null then c.banderas #- '{censo,espera_cama_alerta_horas}'
                           else jsonb_set(case when jsonb_typeof(c.banderas -> 'censo') = 'object' then c.banderas
                                               else c.banderas || '{"censo": {}}' end,
                                          '{censo,espera_cama_alerta_horas}', to_jsonb(p_espera)) end
     where c.servicio_id = v_servicio
       and c.unidad_id = v_unidad
       and (c.banderas #> '{censo,espera_cama_alerta_horas}' is not null or p_espera is not null);
  end if;
  if p_visto is not null then
    v_antes := jsonb_build_object('espera_antes', v_ajuste);
  end if;
  perform app.guardado_listo(p_clave, v_antes || case when v_tipo is distinct from p_tipo and p_espera is not null
    then jsonb_build_object('espera', p_espera) else '{}' end);
  return app.tipo_hospital_servicio(v_servicio) || v_antes;
end $$;

create or replace function app.fn_nombrar_suplente(
  p_persona uuid, p_desde date, p_hasta date, p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefe_titular();
  v_previo jsonb;
  v_vistas uuid[];
  s public.suplencias_jefatura;
begin
  v_previo := app.guardado_repetido(p_clave, 'suplencia', jsonb_build_object(
    'persona', p_persona, 'desde', p_desde, 'hasta', p_hasta, 'visto', p_visto));
  if v_previo is not null then
    select * into s from public.suplencias_jefatura x
     where x.id = (v_previo ->> 'id')::uuid and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id for update;
    perform app.repetido_se_retiro(s.id is null or s.anulado_en is not null, 'public.suplencias_jefatura', s.id,
                                   '{anulado_en}');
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

create or replace function app.fn_alta_residente(
  p_nombre text, p_grado text, p_guardia uuid, p_matricula text default null, p_rotante boolean default false,
  p_fin_rotacion date default null, p_clave uuid default null)
returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  v_previo jsonb;
  v_id uuid;
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe da de alta' using errcode = '42501';
  end if;
  v_previo := app.guardado_repetido(p_clave, 'alta_residente', jsonb_build_object(
    'nombre', p_nombre, 'grado', p_grado, 'guardia', p_guardia, 'matricula', p_matricula, 'rotante', p_rotante,
    'fin', p_fin_rotacion));
  if v_previo is not null then
    v_id := (v_previo ->> 'id')::uuid;
    perform from public.personal p where p.id = v_id and p.servicio_id = v_servicio for share;
    perform app.repetido_se_retiro(
      not exists (select from public.personal p where p.id = v_id and p.servicio_id = v_servicio and p.activo),
      'public.personal', v_id, '{activo}');
    return v_id;
  end if;
  if p_guardia is null or not exists (select from public.guardias g
                                       where g.id = p_guardia and g.servicio_id = v_servicio and g.activa) then
    raise exception 'Elige la guardia del residente' using errcode = '22023';
  end if;
  if p_fin_rotacion is not null and p_fin_rotacion < app.hoy_del_servicio(v_servicio) then
    raise exception 'La fecha de fin ya pasó' using errcode = '22023';
  end if;
  insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
  values (v_unidad, v_servicio, 'residente', btrim(regexp_replace(p_nombre, '\s+', ' ', 'g')))
  returning id into v_id;
  insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado, rotante, fin_rotacion)
  values (v_id, v_unidad, v_servicio, nullif(regexp_replace(coalesce(p_matricula, ''), '[\s.-]', '', 'g'), ''),
          p_grado, coalesce(p_rotante, false) or p_fin_rotacion is not null, p_fin_rotacion);
  insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
  values (v_unidad, v_servicio, v_id, p_guardia, app.dia_de_guardia_de(v_servicio, now()));
  perform app.guardado_listo(p_clave, jsonb_build_object('id', v_id));
  return v_id;
end $$;

create or replace function app.fn_alta_medico_base(
  p_nombre text, p_matricula text, p_turno public.turno_laboral default null, p_entra_al_rol boolean default false,
  p_clave uuid default null)
returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  v_previo jsonb;
  v_id uuid;
  v_orden smallint;
  v_matricula text := nullif(regexp_replace(coalesce(p_matricula, ''), '[\s.-]', '', 'g'), '');
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe da de alta' using errcode = '42501';
  end if;
  v_previo := app.guardado_repetido(p_clave, 'alta_medico_base', jsonb_build_object(
    'nombre', p_nombre, 'matricula', p_matricula, 'turno', p_turno, 'rol', p_entra_al_rol));
  if v_previo is not null then
    v_id := (v_previo ->> 'id')::uuid;
    perform from public.personal p where p.id = v_id and p.servicio_id = v_servicio for share;
    perform app.repetido_se_retiro(
      not exists (select from public.personal p where p.id = v_id and p.servicio_id = v_servicio and p.activo),
      'public.personal', v_id, '{activo}');
    return v_id;
  end if;
  if v_matricula is null then
    raise exception 'El médico de base lleva matrícula' using errcode = '23502';
  end if;
  insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
  values (v_unidad, v_servicio, 'medico_base', btrim(regexp_replace(p_nombre, '\s+', ' ', 'g')))
  returning id into v_id;
  if p_entra_al_rol then
    -- Mismo candado que el rol: dos altas a la vez no toman el mismo lugar.
    perform from public.servicios s where s.id = v_servicio for no key update;
    select coalesce(max(m.orden_rol), 0) + 1 into v_orden
      from public.medicos_base m where m.servicio_id = v_servicio;
  end if;
  insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
  values (v_id, v_unidad, v_servicio, v_matricula, p_turno, v_orden);
  perform app.guardado_listo(p_clave, jsonb_build_object('id', v_id));
  return v_id;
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
        join public.personal p on p.id = x.personal_id
       where x.personal_id = v_id and x.unidad_id = m.unidad_id and x.servicio_id = v_anfitrion
         and x.anulado_en is null and p.activo;
      if v_mandato is null then
        perform app.repetido_se_retiro(true, 'public.moderadores_colegiada',
          (select x.id from public.moderadores_colegiada x
            where x.personal_id = v_id and x.unidad_id = m.unidad_id and x.anulado_en is not null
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

create or replace function app.fn_editar_persona(
  p_persona uuid, p_campo text, p_valor text, p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  p public.personal;
  v_previo jsonb;
  v_valor text := nullif(btrim(p_valor), '');
  v_tabla text;
  v_antes text;
  v_ahora jsonb;
  v_nuevo jsonb;
  v_donde jsonb;
  v_igual boolean;
begin
  v_previo := app.guardado_repetido(p_clave, 'ficha', jsonb_build_object(
    'persona', p_persona, 'campo', p_campo, 'valor', p_valor, 'visto', p_visto));
  p := app.persona_de_la_jefatura(j, p_persona);

  v_tabla := case
    when p_campo in ('nombre_completo', 'telegram_usuario') then 'public.personal'
    when p.tipo = 'medico_base' and p_campo in ('matricula', 'turno') then 'public.medicos_base'
    when p.tipo = 'residente' and p_campo in ('matricula', 'grado') then 'public.residentes' end;
  if v_tabla is null then
    raise exception 'Ese dato no aplica a esta persona' using errcode = '22023';
  end if;
  case p_campo
    when 'nombre_completo' then
      v_valor := regexp_replace(v_valor, '\s+', ' ', 'g');
      if v_valor is null or length(v_valor) not between 3 and 120 then
        raise exception 'Escribe el nombre completo' using errcode = '22023';
      end if;
      v_antes := p.nombre_completo;
    when 'telegram_usuario' then
      if length(v_valor) > 64 then
        raise exception 'El usuario de Telegram es demasiado largo' using errcode = '22023';
      end if;
      v_antes := p.telegram_usuario;
    when 'matricula' then
      v_valor := nullif(regexp_replace(v_valor, '[\s.-]', '', 'g'), '');
      if v_valor is null and p.tipo = 'medico_base' then
        raise exception 'El médico de base lleva matrícula' using errcode = '22023';
      end if;
    else null;
  end case;
  if v_tabla = 'public.medicos_base' then
    select case p_campo when 'matricula' then m.matricula else m.turno::text end into v_antes
      from public.medicos_base m where m.personal_id = p.id for no key update;
  elsif v_tabla = 'public.residentes' then
    select case p_campo when 'matricula' then r.matricula else r.grado end into v_antes
      from public.residentes r where r.personal_id = p.id for no key update;
  end if;

  v_ahora := jsonb_build_object(p_campo, v_antes);
  v_nuevo := jsonb_build_object(p_campo, v_valor);
  if p_campo = 'telegram_usuario' then
    select jsonb_build_object('en', c.ocurrido_en, 'por', app.autor_quien(j, c.personal_declarado_id)) into v_donde
      from auditoria.cambios c
     where c.tabla = v_tabla and c.registro_id = p.id and c.unidad_id = p.unidad_id and c.campos = '{version}'
     order by c.ocurrido_en desc, c.id desc
     limit 1;
    v_donde := jsonb_build_object(p_campo, coalesce(v_donde, '{"por": null, "en": null}'));
    if v_previo is not null then
      perform app.autor_revisar_repetido(j, p.id, v_ahora, v_nuevo, v_donde,
                                         jsonb_build_object(p_campo, app.telefono_tapado(v_antes)));
      return v_previo;
    end if;
    perform app.autor_revisar(j, p.id, p_visto, v_ahora, v_nuevo, v_donde,
                              jsonb_build_object(p_campo, app.telefono_tapado(v_antes)));
  else
    if v_previo is not null then
      perform app.revisar_repetido(v_tabla, p.id, v_ahora, v_nuevo);
      return v_previo;
    end if;
    perform app.revisar_guardado('acceso', v_tabla, p.id, p_visto, v_ahora, v_nuevo);
  end if;

  v_igual := v_antes is not distinct from v_valor;
  if not v_igual and p_visto is not null and p_visto -> p_campo <> v_ahora -> p_campo
     and not app.guardados_protegidos('acceso') then
    raise exception 'Alguien lo cambió mientras lo veías' using errcode = 'PT409', hint = 'conflicto_version';
  end if;
  if not v_igual then
    if v_tabla = 'public.personal' then
      update public.personal x
         set nombre_completo = case p_campo when 'nombre_completo' then v_valor else x.nombre_completo end,
             telegram_usuario = case p_campo when 'telegram_usuario' then v_valor else x.telegram_usuario end
       where x.id = p.id;
    elsif p_campo = 'matricula' and v_tabla = 'public.medicos_base' then
      update public.medicos_base m set matricula = v_valor where m.personal_id = p.id;
    elsif p_campo = 'matricula' then
      update public.residentes r set matricula = v_valor where r.personal_id = p.id;
    elsif p_campo = 'turno' then
      update public.medicos_base m set turno = v_valor::public.turno_laboral where m.personal_id = p.id;
    else
      update public.residentes r set grado = v_valor where r.personal_id = p.id;
    end if;
  end if;
  return app.guardado_listo(p_clave, jsonb_build_object('igual', v_igual));
end $$;

create or replace function app.fn_baja_persona(p_persona uuid, p_clave uuid default null, p_cambio bigint default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  p public.personal;
  v_previo jsonb;
  v_lugar smallint;
begin
  v_previo := app.guardado_repetido(p_clave, 'baja', jsonb_build_object('persona', p_persona, 'cambio', p_cambio));
  -- El mismo candado del rol y del alta, antes que las personas.
  perform from public.servicios s where s.id = j.servicio_id for no key update;
  p := app.persona_de_la_jefatura(j, p_persona);
  if v_previo is not null then
    perform app.repetido_se_retiro(p.activo, 'public.personal', p.id, '{activo}');
    return v_previo;
  end if;
  perform app.revisar_cambio_de_activo(p.id, p_cambio);
  if p.activo then
    select m.orden_rol into v_lugar from public.medicos_base m where m.personal_id = p.id for update;
  end if;
  -- Se contesta antes de escribir: quien se da de baja a sí mismo ya no tiene sesión después.
  if p.activo then
    update public.personal x set activo = false where x.id = p.id;
  end if;
  v_previo := jsonb_build_object('igual', not p.activo, 'lugar', v_lugar, 'cambio', app.cambio_de_activo(p.id));
  -- Sin app.guardado_listo: quien se da de baja a sí mismo ya no tiene sesión en este punto.
  update privado.guardados_recibidos g set resultado = v_previo
   where g.servicio_id = j.servicio_id and g.clave = p_clave;
  return v_previo;
end $$;

create or replace function app.fn_reactivar_persona(
  p_persona uuid, p_lugar smallint default null, p_clave uuid default null, p_cambio bigint default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  p public.personal;
  v_previo jsonb;
  v_lugar smallint := p_lugar;
begin
  v_previo := app.guardado_repetido(p_clave, 'reactivar', jsonb_build_object(
    'persona', p_persona, 'lugar', p_lugar, 'cambio', p_cambio));
  perform from public.servicios s where s.id = j.servicio_id for no key update;
  p := app.persona_de_la_jefatura(j, p_persona);
  if v_previo is not null then
    perform app.repetido_se_retiro(not p.activo, 'public.personal', p.id, '{activo}');
    return v_previo;
  end if;
  perform app.revisar_cambio_de_activo(p.id, p_cambio);
  if p.activo then
    return app.guardado_listo(p_clave, '{"igual": true, "lugar": null}');
  end if;
  if p.tipo <> 'medico_base' then
    v_lugar := null;
  elsif exists (select from public.medicos_base m
                 where m.servicio_id = j.servicio_id and m.orden_rol = v_lugar and m.personal_id <> p.id) then
    select max(m.orden_rol) + 1 into v_lugar from public.medicos_base m where m.servicio_id = j.servicio_id;
  end if;
  update public.personal x set activo = true where x.id = p.id;
  if v_lugar is not null then
    update public.medicos_base m set orden_rol = v_lugar where m.personal_id = p.id;
  end if;
  return app.guardado_listo(p_clave, jsonb_build_object(
    'igual', false, 'lugar', v_lugar, 'cambio', app.cambio_de_activo(p.id)));
end $$;

revoke all on function app.repetido_se_retiro(boolean, text, uuid, text[]),
  app.lista_como_quedo(text[], text[], text[], text[]) from public, anon, authenticated, service_role;
