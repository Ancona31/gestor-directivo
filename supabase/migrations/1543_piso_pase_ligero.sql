-- 1543 · Pase de visita: el resultado se arma solo para lo que sale (10 por paciente), la configuración se lee una
-- vez y las funciones chicas guardan su plan. Mismas reglas y mismos permisos.

CREATE OR REPLACE FUNCTION app.nota_vigente(p_estancia uuid, p_tipo text, p_decision text, p_nota text)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
begin
  return case
    when p_tipo in ('preguntar_alergias', 'preguntar_cronicas', 'preguntar_anticoagulante') and p_decision = 'hecho'
      then coalesce((select 'Ahora: ' || app.antecedente_en_palabras(e, substr(p_tipo, 11))
                       from public.estancias e where e.id = p_estancia and e.servicio_id = app.servicio_id()), 'Respuesta anotada')
    else p_nota end;
end $function$;

CREATE OR REPLACE FUNCTION app.material_es_llegada(p pendientes)
 RETURNS boolean
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
begin
  return p.tipo = 'material_osteosintesis'
     and (p.datos ? 'confirma_llegada' or coalesce(p.cierre_nota like 'Ya llegó el material%', false));
end $function$;

CREATE OR REPLACE FUNCTION app.bateria_resultado_con(b baterias_laboratorio, p_cfg jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
#variable_conflict use_column
begin
  return (
  with cfg as materialized (select p_cfg as c),
  fijos as (
    select k.clave, k.orden, k.valor, l.anulado_en is not null as anulado,
           case k.clave
             when 'hb' then k.valor < (cfg.c ->> 'hb_baja')::numeric
             when 'tp' then k.valor > (cfg.c ->> 'tp_prolongado_seg')::numeric
             when 'plaquetas' then k.valor < (cfg.c ->> 'plaquetas_bajas')::numeric
             when 'glucosa' then k.valor > (cfg.c ->> 'glucosa_no_operable')::numeric
                                 or k.valor < (cfg.c ->> 'glucosa_normal_min')::numeric
             when 'tsh' then k.valor > (cfg.c ->> 'tsh_critica')::numeric end as fuera,
           k.clave = 'glucosa' and k.valor > (cfg.c ->> 'glucosa_normal_max')::numeric
             and k.valor <= (cfg.c ->> 'glucosa_no_operable')::numeric as alerta
      from public.laboratorios l
      cross join cfg
      cross join lateral (values ('hb', 1, l.hb), ('tp', 2, l.tp_seg), ('plaquetas', 3, l.plaquetas::numeric),
                                 ('glucosa', 4, l.glucosa), ('tsh', 5, l.tsh)) as k (clave, orden, valor)
     where l.bateria_id = b.id and l.estancia_id = b.estancia_id and k.valor is not null
  )
  select jsonb_build_object(
    'bateria_id', b.id, 'tomado_en', b.tomado_en, 'con_hora', b.con_hora, 'contexto', b.contexto,
    'valores', coalesce((select jsonb_agg(jsonb_build_object('clave', f.clave, 'valor', f.valor,
                                                            'fuera', coalesce(f.fuera, false),
                                                            'alerta', coalesce(f.alerta, false),
                                                            'anulado', f.anulado)
                                          order by f.anulado, f.orden) from fijos f), '[]'::jsonb),
    'otros', coalesce((select jsonb_agg(jsonb_build_object('nombre', o.nombre, 'valor', o.valor, 'unidad', o.unidad,
                                                          'anulado', o.anulado_en is not null)
                                        order by o.secuencia)
                         from public.laboratorios_personalizados o
                        where o.bateria_id = b.id and o.estancia_id = b.estancia_id), '[]'::jsonb))
  );
end $function$;
revoke all on function app.bateria_resultado_con(public.baterias_laboratorio, jsonb) from public, anon;
grant execute on function app.bateria_resultado_con(public.baterias_laboratorio, jsonb) to authenticated;

create or replace function app.bateria_resultado_json(b public.baterias_laboratorio) returns jsonb
 language plpgsql stable set search_path to 'pg_catalog', 'public', 'pg_temp' as $function$
begin
  return app.bateria_resultado_con(b, app.config_censo(b.servicio_id));
end $function$;

-- Con la configuración del servicio de ese pendiente ya leída (nula: la lee). La regla vive aquí.
CREATE OR REPLACE FUNCTION app.resultado_de_pendiente_con(p pendientes, p_cfg jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_labs jsonb := '[]'::jsonb;
  v_vals jsonb := '[]'::jsonb;
  v_ligado text := null;
  b public.baterias_laboratorio;
  v public.valoraciones;
begin
  if p.id is null or p.estado = 'abierto' then
    return null;
  end if;
  -- Por id (0630).
  select coalesce(jsonb_agg(app.bateria_resultado_con(x, coalesce(p_cfg, app.config_censo(p.servicio_id))) order by x.tomado_en, x.secuencia), '[]'::jsonb)
    into v_labs
    from public.baterias_laboratorio x
   where x.id in (select r.bateria_id from public.pendiente_resultados r
                   where r.pendiente_id = p.id and r.servicio_id = p.servicio_id and r.bateria_id is not null)
     and x.servicio_id = p.servicio_id;
  select coalesce(jsonb_agg(jsonb_build_object('tipo', x.tipo, 'resultado', x.resultado, 'riesgo', x.riesgo,
                                               'nota', x.nota, 'fecha', x.fecha, 'anulada', x.anulado_en is not null)
                            order by x.creado_en, x.secuencia), '[]'::jsonb)
    into v_vals
    from public.valoraciones x
   where x.id in (select r.valoracion_id from public.pendiente_resultados r
                   where r.pendiente_id = p.id and r.servicio_id = p.servicio_id and r.valoracion_id is not null)
     and x.servicio_id = p.servicio_id;
  if jsonb_array_length(v_labs) > 0 or jsonb_array_length(v_vals) > 0 then
    v_ligado := 'id';
  elsif p.estado = 'resuelto' and p.cerrado_en < app.resultados_ligados_desde() then
    -- Regla de lectura de lo cerrado antes de 0630 (2).
    if p.tipo = any (app.tipos_con_resultado_de_laboratorio()) then
      select x.* into b from public.baterias_laboratorio x
       where x.servicio_id = p.servicio_id and x.estancia_id = p.estancia_id
         and x.creado_en <= p.cerrado_en and (x.creado_en = p.cerrado_en or x.creado_en >= p.creado_en)
         and app.bateria_sirve_a(x, p.tipo)
       order by (x.creado_en = p.cerrado_en) desc, x.creado_en desc, x.secuencia desc
       limit 1;
      if b.id is not null then
        v_labs := jsonb_build_array(app.bateria_resultado_con(b, coalesce(p_cfg, app.config_censo(p.servicio_id))));
        v_ligado := case when b.creado_en = p.cerrado_en then 'misma_captura' else 'aproximado' end;
      end if;
    elsif p.tipo in ('vpo', 'vpa') then
      select x.* into v from public.valoraciones x
       where x.servicio_id = p.servicio_id and x.estancia_id = p.estancia_id and x.tipo::text = p.tipo::text
         and x.creado_en = p.cerrado_en
       order by x.secuencia desc limit 1;
      if v.id is not null then
        v_vals := jsonb_build_array(jsonb_build_object('tipo', v.tipo, 'resultado', v.resultado, 'riesgo', v.riesgo,
                                                       'nota', v.nota, 'fecha', v.fecha,
                                                       'anulada', v.anulado_en is not null));
        v_ligado := 'misma_captura';
      end if;
    end if;
  end if;
  return jsonb_strip_nulls(jsonb_build_object(
    'ligado', v_ligado,
    'labs', nullif(v_labs, '[]'::jsonb),
    'valoraciones', nullif(v_vals, '[]'::jsonb),
    -- El primer tiempo de un pendiente de solicitud (hoja impresa con su folio, o entregada sin hoja).
    'solicitud', (select jsonb_build_object('modo', s.modo, 'folio', s.folio, 'desde', s.desde)
                    from public.pendiente_solicitudes s
                   where s.servicio_id = p.servicio_id and s.pendiente_id = p.id and s.deshecha_en is null
                   order by s.desde desc, s.id limit 1),
    -- El material que se eligió en su panel (1295): su folio y, si se imprimió, cuándo.
    'material', case when p.tipo = 'material_osteosintesis' and p.estado = 'resuelto' and p.cierre_decision = 'hecho'
                          and not app.material_es_llegada(p) then (
                  select jsonb_build_object('folio', x.folio, 'impreso_en', x.impreso_en, 'impresion', app.vale_impreso_mio(x.id))
                    from public.solicitudes_material m
                    join public.solicitud_material_pedidos x on x.solicitud_id = m.id and x.servicio_id = m.servicio_id
                   where m.servicio_id = p.servicio_id and m.anulada_en is null and x.anulado_en is null
                     and (m.estancia_id = p.estancia_id
                          or m.cirugia_id in (select c.id from public.cirugias c
                                               where c.estancia_id = p.estancia_id and c.servicio_id = p.servicio_id))
                     and p.cerrado_en >= x.creado_en
                   order by x.creado_en desc, x.id limit 1) end,
    'llegada', case when app.material_es_llegada(p) then true end,
    'donadores', case when p.tipo = 'donadores' and p.estado = 'resuelto' then (
                   select jsonb_build_object('pedidos', d.pedidos, 'llegaron', d.llegaron, 'sin_numero', d.sin_numero,
                                             'cuentas', d.cuentas)
                     from app.donadores_cuenta(p.servicio_id, p.estancia_id) d where d.pendiente_id = p.id) end,
    -- La nota con que se cerró (para las listas que no la traen, como «Lo último» del pase).
    'nota', nullif(trim(app.nota_vigente(p.estancia_id, p.tipo::text, p.cierre_decision::text, p.cierre_nota)), ''),
    -- Vuelta de una serie (0599, 0672): la app decide si su cierre sin nada dice solo «Hecho».
    'serie', case when jsonb_typeof(p.datos -> 'serie') = 'object' then true end,
    -- Un «otro» que nació de lo que pidió una valoración (0691; app.hilo_crear_pedidos: «Actualizar
    -- indicaciones: …» o el texto libre «Otro»): cerrado sin nada dice solo «Hecho».
    'de_valoracion', case when p.tipo = 'otro' and jsonb_typeof(p.datos -> 'para') = 'string'
                               and exists (select from public.valoracion_pedidos vp
                                            where vp.hijo_id = p.id and vp.servicio_id = p.servicio_id)
                          then true end,
    -- Lo que se agregó después de cerrarlo (0671), con quién y cuándo, en orden.
    'agregados', (select jsonb_agg(jsonb_build_object(
                           'texto', g.texto, 'en', g.creado_en,
                           'por', (select jsonb_build_object('id', m.id, 'nombre', m.nombre_completo)
                                     from public.personal m
                                    where m.id = g.creado_por and m.servicio_id = g.servicio_id))
                         order by g.creado_en, g.id)
                    from public.pendiente_resultados_agregados g
                   where g.servicio_id = p.servicio_id and g.pendiente_id = p.id),
    -- Cuántas fotos vivas tiene ligadas (para las listas que no traen las fotos).
    'fotos', nullif((select count(*) from public.adjuntos j join public.archivos a on a.id = j.archivo_id
                      where j.pendiente_id = any (app.pendiente_con_lo_deshecho(p)) and j.estancia_id = p.estancia_id
                        and j.servicio_id = p.servicio_id and a.servicio_id = p.servicio_id
                        and a.subido_en is not null and a.anulado_en is null), 0),
    -- Paciente a cargo de otro servicio: la última actualización diaria.
    'actualizacion', (select jsonb_build_object('texto', a.texto, 'en', a.creado_en)
                        from public.pendiente_actualizaciones a
                       where a.servicio_id = p.servicio_id and a.pendiente_id = p.id
                       order by a.secuencia desc limit 1)));
end $function$;
revoke all on function app.resultado_de_pendiente_con(public.pendientes, jsonb) from public, anon;
grant execute on function app.resultado_de_pendiente_con(public.pendientes, jsonb) to authenticated;

create or replace function app.resultado_de_pendiente(p public.pendientes) returns jsonb
 language plpgsql stable set search_path to 'pg_catalog', 'public', 'pg_temp' as $function$
begin
  return app.resultado_de_pendiente_con(p, null);
end $function$;

drop function app.pase_de_visita();
drop function app.pase_de_visita_en(timestamptz);
CREATE OR REPLACE FUNCTION app.pase_de_visita_en(p_ahora timestamp with time zone, p_estancias uuid[] DEFAULT NULL::uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
 -- Con una tabla chica sin estadísticas, la base planeaba de nuevo cada consulta de cada pendiente: cinco veces más lento.
 SET plan_cache_mode TO 'force_generic_plan'
AS $function$
declare
  v_servicio uuid := app.servicio_id();
  v_yo uuid;
  v_zona text;
  v_hoy date;
  v_inicio timestamptz;
  v_cfg jsonb;
  v_resultado jsonb;
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_yo := app.personal_actual();
  v_zona := app.zona_horaria_servicio(v_servicio);
  v_hoy := app.fecha_local(p_ahora - interval '7 hours', v_zona);
  v_cfg := app.config_censo(v_servicio);
  select min(v.visto_en) into v_inicio from public.pase_vistos v
   where v.servicio_id = v_servicio and v.fecha = v_hoy and v.persona_id = v_yo and v.anulado_en is null;

  with
  activos as materialized (
    select e.id, e.ingreso_en from public.estancias e
     where e.servicio_id = v_servicio and e.egreso_en is null and e.invalidada_en is null
  ),
  hoy as materialized (
    select v.* from public.pase_vistos v
     where v.servicio_id = v_servicio and v.fecha = v_hoy and v.anulado_en is null
  ),
  hechos as (
    -- Pendientes cerrados (no anulados) de los últimos 14 días y vistos del pase (cualquier día).
    select x.id, x.estancia_id, x.cerrado_en as en, 'pendiente' as clase, x.tipo::text as tipo, x.descripcion,
           x.cierre_decision::text as decision, p.nombre_completo as por,
           x as pendiente
      from public.pendientes x
      join activos a on a.id = x.estancia_id and (p_estancias is null or a.id = any (p_estancias))
      left join public.personal p on p.id = x.cerrado_por and p.servicio_id = v_servicio
     where x.servicio_id = v_servicio and x.estado <> 'abierto'
       and x.cierre_decision is distinct from 'anulado'
       and x.cerrado_en > p_ahora - interval '14 days'
       and not app.pendiente_se_deshizo(x)
    union all
    select v.id, v.estancia_id, v.visto_en, 'visto', null, null, null, p.nombre_completo, null::public.pendientes
      from public.pase_vistos v
      join activos a on a.id = v.estancia_id and (p_estancias is null or a.id = any (p_estancias))
      left join public.personal p on p.id = v.persona_id and p.servicio_id = v_servicio
     where v.servicio_id = v_servicio and v.anulado_en is null and v.visto_en > p_ahora - interval '14 days'
  ),
  ultimos as (
    select h.*, row_number() over (partition by h.estancia_id order by h.en desc, h.id) as n from hechos h
  ),
  ayer as (
    -- Los que ya estaban internados ayer (ingresaron antes del fin de ese día de guardia) y nadie
    -- marcó en el pase de ayer.
    select a.id from activos a
     where app.fecha_local(a.ingreso_en - interval '7 hours', v_zona) < v_hoy
       and not exists (select from public.pase_vistos v
                        where v.servicio_id = v_servicio and v.estancia_id = a.id
                          and v.fecha = v_hoy - 1 and v.anulado_en is null)
  )
  select jsonb_build_object(
    'fecha', v_hoy,
    'generado_en', p_ahora,
    -- Zona de la unidad: la pantalla dice «Hoy 08:12» con la hora de pared de la unidad.
    'zona', v_zona,
    'yo', v_yo,
    'vistos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', h.id, 'estancia_id', h.estancia_id, 'persona_id', h.persona_id,
               'nombre', p.nombre_completo, 'visto_en', h.visto_en, 'mio', h.persona_id = v_yo)
             order by h.visto_en, h.id)
        from hoy h
        join activos a on a.id = h.estancia_id and (p_estancias is null or a.id = any (p_estancias))
        left join public.personal p on p.id = h.persona_id and p.servicio_id = v_servicio), '[]'::jsonb),
    'mi_inicio', v_inicio,
    -- Pendientes que agregó a mano quien mira desde su primer visto de hoy (aproximación de «nació
    -- en el pase» mientras el pendiente no traiga su origen; ver el reporte p2).
    'agregados', case when v_inicio is null then 0 else (
      select count(*) from public.pendientes x
       where x.servicio_id = v_servicio and x.creado_por = v_yo and x.origen = 'manual'
         and x.cierre_decision is distinct from 'anulado'
         and x.creado_en >= v_inicio) end,
    -- Del servicio, para la línea del jefe: pacientes vistos hoy por alguien y pendientes agregados a
    -- mano hoy (desde el inicio del día de guardia).
    'vistos_servicio', (select count(distinct h.estancia_id) from hoy h join activos a on a.id = h.estancia_id),
    'agregados_servicio', (
      select count(*) from public.pendientes x
       where x.servicio_id = v_servicio and x.origen = 'manual'
         and x.cierre_decision is distinct from 'anulado'
         and app.fecha_local(x.creado_en - interval '7 hours', v_zona) = v_hoy),
    'ultimos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'estancia_id', u.estancia_id, 'en', u.en, 'clase', u.clase, 'tipo', u.tipo,
               'descripcion', u.descripcion, 'decision', u.decision, 'por', u.por, 'resultado', case when u.clase = 'pendiente' then app.resultado_de_pendiente_con(u.pendiente, v_cfg) end)
             order by u.estancia_id, u.en desc, u.id)
        from ultimos u where u.n <= 10), '[]'::jsonb),
    'ayer_sin_ver', coalesce((select jsonb_agg(y.id order by y.id) from ayer y where p_estancias is null or y.id = any (p_estancias)), '[]'::jsonb),
    'hubo_pase_ayer', exists (select from public.pase_vistos v
                               where v.servicio_id = v_servicio and v.fecha = v_hoy - 1 and v.anulado_en is null)
  ) into v_resultado;
  return v_resultado;
end $function$;
revoke all on function app.pase_de_visita_en(timestamptz, uuid[]) from public, anon, authenticated;

create or replace function app.pase_de_visita(p_estancias uuid[] default null) returns jsonb
 language plpgsql stable security definer set search_path to 'pg_catalog', 'public', 'pg_temp' as $function$
begin
  return app.pase_de_visita_en(now(), p_estancias);
end $function$;
revoke all on function app.pase_de_visita(uuid[]) from public, anon;
grant execute on function app.pase_de_visita(uuid[]) to authenticated;
