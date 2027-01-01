-- 1542 · Censo: cada regla por paciente se lee dentro de la misma consulta, no en una consulta aparte por paciente.
-- Cada regla sigue en UN lugar: las «_fila» no llevan «set» ni «security definer» para que la base las incruste (como
-- app.programar_json_de) y la función de siempre las llama. Mismos permisos: todo sigue bajo la RLS de quien mira.

create or replace function app.dias_estancia_en(e public.estancias, p_zona text) returns integer
 language sql stable parallel safe as $function$
  select (coalesce(e.egreso_en, now()) at time zone p_zona)::date - (e.ingreso_en at time zone p_zona)::date
$function$;
revoke all on function app.dias_estancia_en(public.estancias, text) from public, anon;
grant execute on function app.dias_estancia_en(public.estancias, text) to authenticated;
CREATE OR REPLACE FUNCTION app.dias_estancia(e estancias)
 RETURNS integer
 LANGUAGE plpgsql
 STABLE PARALLEL SAFE
AS $function$
begin
  return app.dias_estancia_en(e, (select u.zona_horaria from public.unidades u where u.id = e.unidad_id));
end
$function$;

create or replace function app.llegada_urgencias_fila(e public.estancias) returns setof public.esperas_de_cama language sql stable as $function$
  select a.* from public.esperas_de_cama a
   where a.estancia_id = e.id and a.servicio_id = e.servicio_id and a.origen = 'ingreso'
     and a.lugar = 'urgencias' limit 1
$function$;
revoke all on function app.llegada_urgencias_fila(public.estancias) from public, anon;
grant execute on function app.llegada_urgencias_fila(public.estancias) to authenticated;

CREATE OR REPLACE FUNCTION app.llegada_urgencias(e estancias)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
begin
  return (select a.desde from app.llegada_urgencias_fila(e) a);
end
$function$;

CREATE OR REPLACE FUNCTION app.llegada_urgencias_aproximada(e estancias)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
begin
  return (select a.llegada_aproximada from app.llegada_urgencias_fila(e) a);
end
$function$;

create or replace function app.estancia_operada_fila(e public.estancias) returns setof boolean language sql stable as $function$
  select e.via_ingreso = 'posquirurgico'
      or exists (select from public.cirugias c
                  where c.estancia_id = e.id and c.servicio_id = e.servicio_id and c.estado = 'realizada')
$function$;
revoke all on function app.estancia_operada_fila(public.estancias) from public, anon;
grant execute on function app.estancia_operada_fila(public.estancias) to authenticated;

CREATE OR REPLACE FUNCTION app.estancia_operada(e estancias)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
begin
  return (select f from app.estancia_operada_fila(e) f);
end
$function$;

create or replace function app.urgencia_de_fila(p_estancia uuid) returns setof jsonb language sql stable as $function$
  select jsonb_build_object('tipo', d.tipo, 'nota', d.nota, 'en', d.decidida_en, 'decision_id', d.id,
                            'por', (select x.nombre_completo from public.personal x where x.id = d.decidida_por))
    from public.valoracion_decisiones d
    join public.estancias e on e.id = d.estancia_id and e.servicio_id = d.servicio_id and e.egreso_en is null
   where d.estancia_id = p_estancia and d.decision = 'se_opera_con_riesgo' and d.anulada_en is null
   order by d.decidida_en desc, d.orden desc
   limit 1
$function$;
revoke all on function app.urgencia_de_fila(uuid) from public, anon;
grant execute on function app.urgencia_de_fila(uuid) to authenticated, service_role;

CREATE OR REPLACE FUNCTION app.urgencia_de(p_estancia uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
begin
  return (select f from app.urgencia_de_fila(p_estancia) f);
end
$function$;

create or replace function app.valoraciones_que_faltan_fila(e public.estancias) returns setof jsonb language sql stable as $function$
  -- Una por servicio (la más antigua): dos a Cardiología son un solo dato.
  select coalesce(jsonb_agg(jsonb_build_object('clave', 'falta_valoracion', 'nivel', 'amarillo', 'texto', u.texto,
                                               'pendiente_id', u.id) order by u.nacio_en, u.id), '[]'::jsonb)
    from (select distinct on (lower(t.texto)) t.texto, t.id, t.nacio_en
            from (select p.id, p.nacio_en,
                         coalesce('Falta valoración de ' || nullif(trim(regexp_replace(
                                    coalesce(nullif(trim(p.datos ->> 'servicio'), ''), p.descripcion),
                                    '^\s*(solicitar\s+)?(interconsulta|valoraci[oó]n)\s+(a|de|por|con)\s+', '', 'i')), ''),
                                  'Falta la valoración de otro servicio') as texto
                    from public.pendientes p
                   where p.estancia_id = e.id and p.servicio_id = e.servicio_id
                     and p.tipo = 'interconsulta' and p.estado = 'abierto' and not p.datos ? 'serie') t
           order by lower(t.texto), t.nacio_en, t.id) u
$function$;
revoke all on function app.valoraciones_que_faltan_fila(public.estancias) from public, anon;
grant execute on function app.valoraciones_que_faltan_fila(public.estancias) to authenticated, service_role;

CREATE OR REPLACE FUNCTION app.valoraciones_que_faltan(e estancias)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
begin
  return (select f from app.valoraciones_que_faltan_fila(e) f);
end
$function$;

create or replace function app.protocolo_detenciones_fila(e public.estancias) returns setof jsonb language sql stable as $function$
  select coalesce(jsonb_agg(jsonb_build_object(
           'clave', 'detencion', 'nivel', 'amarillo', 'detencion_id', x.id, 'pendiente_id', x.pendiente_id,
           'texto', case x.motivo when 'piel_infeccion' then 'Piel o infección en el sitio: ' || x.texto else x.texto end)
           order by x.creado_en, x.id), '[]'::jsonb)
    from public.pendientes p
    join public.programar_detenciones x
      on x.estancia_id = e.id and x.programar_id = coalesce(p.nacio_de, p.id)
     and x.terminada_en is null and x.motivo in ('piel_infeccion', 'otro')
   where p.estancia_id = e.id and p.servicio_id = e.servicio_id and p.tipo = 'programar_cirugia'
     and p.estado = 'abierto'
$function$;
revoke all on function app.protocolo_detenciones_fila(public.estancias) from public, anon;
grant execute on function app.protocolo_detenciones_fila(public.estancias) to authenticated, service_role;

CREATE OR REPLACE FUNCTION app.protocolo_detenciones(e estancias)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
begin
  return (select f from app.protocolo_detenciones_fila(e) f);
end
$function$;

-- No recibe el servicio: es el del internamiento.
create or replace function app.instantes_deshechos_fila(p_estancia uuid) returns setof timestamptz[] language sql stable as $function$
  select coalesce(array_agg(i.en), '{}'::timestamptz[]) from public.estancias s cross join lateral (
    select unnest(array[a.cerrado_en, (n.datos #>> '{deshecho,en}')::timestamptz]) as en
      from public.pendientes n
      join public.pendientes a on a.id = n.anterior_id and a.tipo = n.tipo and a.servicio_id = n.servicio_id
     where n.servicio_id = s.servicio_id and a.servicio_id = s.servicio_id and n.estancia_id = s.id and n.anterior_id is not null
       and app.pendiente_deshecho(n)
    union all
    select unnest(array[l.creado_en, l.anulado_en]) from public.laboratorios l
     where l.servicio_id = s.servicio_id and l.estancia_id = s.id and l.anulado_motivo = 'Se deshizo la captura') i
   where s.id = p_estancia
$function$;
revoke all on function app.instantes_deshechos_fila(uuid) from public, anon;
grant execute on function app.instantes_deshechos_fila(uuid) to authenticated;

CREATE OR REPLACE FUNCTION app.instantes_deshechos(p_estancia uuid, p_servicio uuid)
 RETURNS timestamp with time zone[]
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
begin
  if not exists (select from public.estancias e where e.id = p_estancia and e.servicio_id = p_servicio) then
    return '{}';
  end if;
  return (select f from app.instantes_deshechos_fila(p_estancia) f);
end
$function$;

CREATE OR REPLACE FUNCTION app.programar_json_de(e estancias, p_ahora jsonb)
 RETURNS SETOF jsonb
 LANGUAGE sql
 STABLE
AS $function$
  with linaje as (
    select p.*, coalesce(p.nacio_de, p.id) as raiz,
           (select f from app.instantes_deshechos_fila(e.id) f) as deshechos  -- 1386: cambió y regresó; no cuenta
      from public.pendientes p
     where p.servicio_id = e.servicio_id and p.estancia_id = e.id and p.tipo = 'programar_cirugia' and p.estado = 'abierto')
  select jsonb_build_object(
    'pendiente_id', p.id,
    -- Su nacimiento (0141): se conserva al volver tras cerrarse sin operarse.
    'desde', p.nacio_en,
    'condicion', coalesce(p.datos ->> 'condicion', 'listo'),
    'motivos', coalesce(p.datos -> 'motivos', '[]'::jsonb),
    -- En vivo (lo que vence con el reloj se ve antes de la sincronización de cada hora).
    'ahora', p_ahora,
    -- Desde cuándo está listo / le falta: el último evento de cada clase en su linaje (los
    -- 'condicionado' de antes de 0451 cuentan como «le falta»).
    'listo_desde', (
      select max(v.creado_en) from public.programar_eventos v
       where v.servicio_id = e.servicio_id and v.estancia_id = e.id and v.creado_en <> all (p.deshechos) and v.tipo in ('nace', 'listo')
         and v.pendiente_id in (select y.id from public.pendientes y
                                 where y.servicio_id = e.servicio_id and y.estancia_id = e.id and y.tipo = 'programar_cirugia'
                                   and coalesce(y.nacio_de, y.id) = p.raiz)),
    'le_falta_desde', (
      select max(v.creado_en) from public.programar_eventos v
       where v.servicio_id = e.servicio_id and v.estancia_id = e.id and v.creado_en <> all (p.deshechos) and v.tipo in ('le_falta', 'condicionado')
         and v.pendiente_id in (select y.id from public.pendientes y
                                 where y.servicio_id = e.servicio_id and y.estancia_id = e.id and y.tipo = 'programar_cirugia'
                                   and coalesce(y.nacio_de, y.id) = p.raiz)),
    'detenciones', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', d.id, 'motivo', d.motivo, 'texto', d.texto, 'desde', d.creado_en,
               'por', (select m.nombre_completo from public.personal m where m.id = d.creado_por and m.servicio_id = e.servicio_id),
               'pendiente_id', d.pendiente_id,
               'bloquea', d.motivo in ('piel_infeccion', 'otro'),
               'puede_deshacer', d.creado_en > now() - interval '10 minutes' and app.es_mio_o_jefe(d.creado_por))
             order by d.creado_en, d.id)
        from public.programar_detenciones d
       where d.servicio_id = e.servicio_id and d.estancia_id = e.id and d.programar_id = p.raiz and d.terminada_en is null), '[]'::jsonb))
    from linaje p
$function$;

create or replace function app.programar_directo_fila(e public.estancias) returns setof public.programaciones_directas language sql stable as $function$
  select d.* from public.programaciones_directas d
   where d.servicio_id = e.servicio_id and d.estancia_id = e.id and d.deshecha_en is null and d.terminada_en is null
     and e.egreso_en is null and e.invalidada_en is null and e.estado <> 'listo_para_programar' limit 1
$function$;
revoke all on function app.programar_directo_fila(public.estancias) from public, anon;
grant execute on function app.programar_directo_fila(public.estancias) to authenticated;

CREATE OR REPLACE FUNCTION app.programar_directo_json(e estancias, x programaciones_directas)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_programada boolean;
begin
  if x.id is null then
    return null;
  end if;
  v_programada := exists (select from public.cirugias c where c.estancia_id = e.id and c.servicio_id = e.servicio_id and c.estado = 'programada');
  return jsonb_build_object(
    'quien', app.nombre_del_servicio(x.puesta_por), 'cuando', x.puesta_en,
    'falta', (select coalesce(jsonb_agg(m ->> 'texto' order by o), '[]'::jsonb) from jsonb_array_elements(x.faltaba) with ordinality y (m, o)),
    -- Lo que lo detiene, aunque se haya puesto después.
    'detenido', (select string_agg(y ->> 'texto', '; ') from jsonb_array_elements(app.protocolo_detenciones(e)) y),
    'id', x.id, 'programada', v_programada, 'puede_deshacer', not v_programada and app.suyo_o_del_jefe(x.puesta_por));
end $function$;
revoke all on function app.programar_directo_json(public.estancias, public.programaciones_directas) from public, anon;
grant execute on function app.programar_directo_json(public.estancias, public.programaciones_directas) to authenticated;

CREATE OR REPLACE FUNCTION app.programar_directo_vigente(e estancias)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare x public.programaciones_directas;
begin
  select * into x from app.programar_directo_fila(e);
  return app.programar_directo_json(e, x);
end
$function$;

CREATE OR REPLACE FUNCTION app.semaforo_con(e estancias, cfg jsonb, labs jsonb, p_vpo jsonb, p_vpa jsonb, vig jsonb, abiertos text[], p_urgencia jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  motivos jsonb := '[]'::jsonb;
  hay_rojo boolean := false;
  v numeric;
  tsh numeric;
  r text;
  vv jsonb;
  m record;
begin
  -- Rojo: no operable
  if e.grave then
    motivos := motivos || jsonb_build_object('clave', 'grave', 'nivel', 'rojo', 'texto',
      'Grave' || coalesce(': ' || nullif(trim(e.grave_motivo), ''), ''));
  end if;
  -- 0960 (Ángel, 11 dic): Hb menor de hb_baja y glucosa no operable, con su número.
  motivos := motivos || app.labs_graves_motivos(cfg, labs);
  tsh := (labs #>> '{tsh,valor}')::numeric;
  if tsh > (cfg ->> 'tsh_critica')::numeric then
    motivos := motivos || jsonb_build_object('clave', 'tsh_critica', 'nivel', 'rojo',
      'texto', format('TSH mayor de %s: probable hipotiroidismo sin control', cfg ->> 'tsh_critica'));
  end if;
  for m in select * from (values ('vpo', 'VPO'), ('vpa', 'VPA')) x (tipo, etiqueta) loop
    vv := case m.tipo when 'vpo' then p_vpo else p_vpa end;
    r := vv ->> 'resultado';
    if r = 'no_apto' then
      motivos := motivos || jsonb_build_object('clave', m.tipo || '_no_apto', 'nivel', 'rojo',
        'texto', m.etiqueta || ': no apto' || coalesce(' · ' || nullif(trim(vv ->> 'nota'), ''), ''));
    end if;
  end loop;
  hay_rojo := jsonb_array_length(motivos) > 0;

  -- Amarillo: le falta algo o algo está fuera de rango. (Los "impedimentos" TCE y derrame pleural
  -- ya no existen: eran ejemplos de motivo de gravedad; un paciente grave ya es rojo.)
  v := (labs #>> '{hb,valor}')::numeric;
  if v is null then
    motivos := motivos || jsonb_build_object('clave', 'falta_hb', 'nivel', 'amarillo', 'texto', 'Falta hemoglobina');
  -- 0960: la Hb menor de hb_baja ya no es amarillo: sale de app.labs_graves (rojo, con su número).
  end if;
  v := (labs #>> '{tp,valor}')::numeric;
  if v is null then
    motivos := motivos || jsonb_build_object('clave', 'falta_tp', 'nivel', 'amarillo', 'texto', 'Falta tiempo de protrombina');
  elsif v > (cfg ->> 'tp_prolongado_seg')::numeric then
    motivos := motivos || jsonb_build_object('clave', 'tp_prolongado', 'nivel', 'amarillo',
      'texto', format('TP mayor de %s s', cfg ->> 'tp_prolongado_seg'));
  end if;
  v := (labs #>> '{plaquetas,valor}')::numeric;
  if v is null then
    motivos := motivos || jsonb_build_object('clave', 'falta_plaquetas', 'nivel', 'amarillo', 'texto', 'Faltan plaquetas');
  elsif v < (cfg ->> 'plaquetas_bajas')::numeric then
    motivos := motivos || jsonb_build_object('clave', 'plaquetas_bajas', 'nivel', 'amarillo',
      'texto', format('Plaquetas menores de %s', to_char((cfg ->> 'plaquetas_bajas')::numeric, 'FM999,999,999')));
  end if;
  if 'diabetes' = any (e.comorbilidades) and labs -> 'glucosa' = 'null'::jsonb then
    motivos := motivos || jsonb_build_object('clave', 'falta_glucosa', 'nivel', 'amarillo', 'texto', 'Falta glucosa (diabético)');
  end if;
  if tsh is null then
    if 'tiroides' = any (e.comorbilidades) then
      motivos := motivos || jsonb_build_object('clave', 'falta_tsh', 'nivel', 'amarillo', 'texto', 'Falta TSH');
    end if;
  elsif tsh <= (cfg ->> 'tsh_critica')::numeric and tsh > (cfg ->> 'tsh_alta')::numeric then
    motivos := motivos || jsonb_build_object('clave', 'tsh_elevada', 'nivel', 'amarillo',
      'texto', format('TSH elevada (mayor de %s)', cfg ->> 'tsh_alta'));
  elsif tsh < (cfg ->> 'tsh_baja')::numeric then
    motivos := motivos || jsonb_build_object('clave', 'tsh_baja', 'nivel', 'amarillo',
      'texto', format('TSH baja (menor de %s)', cfg ->> 'tsh_baja'));
  end if;
  -- Vigencia (0155): solo cuentan los valores; vencidos = el protocolo no está completo.
  if (vig ->> 'aplica')::boolean and jsonb_array_length(vig -> 'vencidos') > 0 then
    motivos := motivos || jsonb_build_object('clave', 'labs_vencidos', 'nivel', 'amarillo',
      'texto', app.texto_labs_vencidos(vig));
  end if;
  if 'ecg' = any (abiertos) then
    motivos := motivos || jsonb_build_object('clave', 'falta_ecg', 'nivel', 'amarillo', 'texto', 'Falta electrocardiograma');
  end if;
  if 'rx_lesion' = any (abiertos) then
    motivos := motivos || jsonb_build_object('clave', 'falta_rx_lesion', 'nivel', 'amarillo',
      'texto', 'Falta radiografía de la lesión');
  end if;
  if 'rx_torax' = any (abiertos) then
    motivos := motivos || jsonb_build_object('clave', 'falta_rx_torax', 'nivel', 'amarillo', 'texto', 'Falta tele de tórax');
  end if;
  if 'vpo' = any (abiertos) and coalesce(p_vpo ->> 'resultado', '') <> 'no_apto' then
    motivos := motivos || jsonb_build_object('clave', 'falta_vpo', 'nivel', 'amarillo',
      'texto', 'Falta valoración preoperatoria (VPO)');
  end if;
  if ('vpa' = any (abiertos) and coalesce(p_vpa ->> 'resultado', '') <> 'no_apto')
     or (e.requiere_protocolo and e.estado in ('recien_ingresado', 'listo_para_programar', 'programado')
         and coalesce(p_vpa ->> 'resultado', '') not in ('apto', 'apto_con_recomendaciones', 'condicionada', 'no_apto')) then
    motivos := motivos || jsonb_build_object('clave', 'falta_vpa', 'nivel', 'amarillo',
      'texto', 'Falta valoración preanestésica (VPA)');
  end if;

  -- 0467: «Se opera aceptando el riesgo» (jefatura): entra como urgencia, sin valoración ni laboratorios.
  if not e.grave and p_urgencia is not null then
    return jsonb_build_object('color', 'verde', 'motivos', '[]'::jsonb,
                              'urgencia', p_urgencia || jsonb_build_object('omitidos', motivos));
  end if;
  return jsonb_build_object(
    'color', case when hay_rojo then 'rojo' when jsonb_array_length(motivos) > 0 then 'amarillo' else 'verde' end,
    'motivos', motivos);
end $function$;
revoke all on function app.semaforo_con(public.estancias, jsonb, jsonb, jsonb, jsonb, jsonb, text[], jsonb) from public, anon;
grant execute on function app.semaforo_con(public.estancias, jsonb, jsonb, jsonb, jsonb, jsonb, text[], jsonb) to authenticated, service_role;

CREATE OR REPLACE FUNCTION app.semaforo_de(e estancias, cfg jsonb, labs jsonb, p_vpo jsonb, p_vpa jsonb, vig jsonb, abiertos text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
begin
  return app.semaforo_con(e, cfg, labs, p_vpo, p_vpa, vig, abiertos, case when not e.grave then app.urgencia_de(e.id) end);
end
$function$;

CREATE OR REPLACE FUNCTION app.protocolo_detalle_con(e estancias, p_semaforo jsonb, p_labs_abiertos text[], p_valoraciones jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  d jsonb := '[]'::jsonb;
  m jsonb;
  t text;
  vencidos boolean := false;
begin
  if not e.requiere_protocolo then
    return jsonb_build_array(jsonb_build_object('clave', 'sin_protocolo', 'nivel', 'rojo',
                                                'texto', 'No requiere protocolo prequirúrgico'));
  end if;
  if e.estado not in ('recien_ingresado', 'listo_para_programar') then
    d := d || jsonb_build_object('clave', 'estado', 'nivel', 'rojo', 'texto', case e.estado
      when 'en_evolucion' then 'En evolución' || coalesce(': ' || nullif(trim(e.estado_motivo), ''), '')
      when 'programado' then 'Ya está programado'
      else 'Ya no está en protocolo (' || replace(e.estado::text, '_', ' ') || ')' end);
  end if;
  for m in select * from jsonb_array_elements(p_semaforo -> 'motivos') loop
    -- Una analítica presente pero fuera de rango avisa, no falta (Ángel, 6 dic).
    continue when app.protocolo_es_aviso(m ->> 'clave');
    -- 0960: los graves (Hb para transfundir, glucosa no operable) van aparte en el juicio.
    continue when app.protocolo_es_grave(m ->> 'clave');
    d := d || jsonb_build_object('clave', m ->> 'clave', 'nivel', m ->> 'nivel', 'texto', m ->> 'texto');
    vencidos := vencidos or m ->> 'clave' = 'labs_vencidos';
  end loop;
  -- «Se opera aceptando el riesgo» (0467): sin valoración ni laboratorios. Antes el semáforo quedaba
  -- verde (estado listo) y «Programar» decía «le falta» por los laboratorios por recabar.
  if p_semaforo ? 'urgencia' then
    return d;
  end if;
  foreach t in array coalesce(p_labs_abiertos, '{}') loop
    -- El "Pedir laboratorios" que renació por vencimiento ya está dicho ("Laboratorios vencidos").
    continue when t = 'labs_prequirurgicos' and vencidos;
    d := d || jsonb_build_object('clave', t, 'nivel', 'amarillo', 'texto', case t
      when 'labs_prequirurgicos' then 'Faltan laboratorios prequirúrgicos'
      when 'labs_tomados' then 'Falta el resultado de laboratorios'
      when 'actualizar_labs' then 'Faltan laboratorios actualizados'
      else 'Falta TSH' end);
  end loop;
  -- 1507: la valoración de otra especialidad que sigue abierta. Ya programado no estorba.
  if e.estado in ('recien_ingresado', 'listo_para_programar') then
    d := d || p_valoraciones;
  end if;
  return d;
end $function$;
revoke all on function app.protocolo_detalle_con(public.estancias, jsonb, text[], jsonb) from public, anon;
grant execute on function app.protocolo_detalle_con(public.estancias, jsonb, text[], jsonb) to authenticated, service_role;

CREATE OR REPLACE FUNCTION app.protocolo_detalle(e estancias, p_semaforo jsonb, p_labs_abiertos text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
begin
  return app.protocolo_detalle_con(e, p_semaforo, p_labs_abiertos,
    case when e.requiere_protocolo and e.estado in ('recien_ingresado', 'listo_para_programar')
         then app.valoraciones_que_faltan(e) end);
end
$function$;

create or replace function app.protocolo_excepcion_fila(e public.estancias) returns setof public.protocolo_excepciones language sql stable as $function$
  select p.* from public.protocolo_excepciones p
   where p.estancia_id = e.id and p.servicio_id = e.servicio_id
     and p.deshecha_en is null and p.terminada_en is null limit 1
$function$;
revoke all on function app.protocolo_excepcion_fila(public.estancias) from public, anon;
grant execute on function app.protocolo_excepcion_fila(public.estancias) to authenticated;

CREATE OR REPLACE FUNCTION app.protocolo_excepcion_json(e estancias, x protocolo_excepciones, u jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
begin
  if x.id is not null then
    return jsonb_build_object(
      'origen', 'excepcion', 'id', x.id, 'motivo', x.motivo,
      'motivo_texto', app.motivo_sin_protocolo_texto(x.motivo), 'nota', x.nota, 'en', x.puesta_en,
      'por', coalesce((select p.nombre_completo from public.personal p where p.id = x.puesta_por and p.servicio_id = e.servicio_id),
                      app.nombre_del_servicio(x.puesta_por)),
      'puede_deshacer', app.suyo_o_del_jefe(x.puesta_por));
  end if;
  if u is not null then
    return jsonb_build_object(
      'origen', 'urgencia_aceptada', 'id', u ->> 'decision_id', 'motivo', 'urgencia',
      'motivo_texto', 'Urgencia · se opera aceptando el riesgo', 'nota', u ->> 'nota', 'en', u -> 'en',
      'por', coalesce(u ->> 'por', app.nombre_del_servicio(
                 (select d.decidida_por from public.valoracion_decisiones d where d.id = (u ->> 'decision_id')::uuid))), 'puede_deshacer', false);
  end if;
  return null;
end $function$;
revoke all on function app.protocolo_excepcion_json(public.estancias, public.protocolo_excepciones, jsonb) from public, anon;
grant execute on function app.protocolo_excepcion_json(public.estancias, public.protocolo_excepciones, jsonb) to authenticated;

CREATE OR REPLACE FUNCTION app.protocolo_excepcion_vigente(e estancias)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare x public.protocolo_excepciones;
begin
  select * into x from app.protocolo_excepcion_fila(e);
  return app.protocolo_excepcion_json(e, x, case when x.id is null then app.urgencia_de(e.id) end);
end
$function$;

CREATE OR REPLACE FUNCTION app.protocolo_con(e estancias, p_semaforo jsonb, d jsonb, p_excepcion jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
begin
  -- Camino 2 (0641): con la excepción vigente, lo que falta no detiene a «Programar» (sí el estado).
  if e.requiere_protocolo and jsonb_array_length(app.protocolo_faltas_de(d)) > 0
     and p_excepcion is not null then
    d := (select coalesce(jsonb_agg(m order by o), '[]'::jsonb)
            from jsonb_array_elements(d) with ordinality x (m, o) where m ->> 'clave' = 'estado');
  end if;
  -- 0960: los graves sin «Programar de todos modos» también lo detienen.
  if e.requiere_protocolo then
    d := (app.protocolo_graves_de(e, p_semaforo) -> 'sin_cubrir') || d;
  end if;
  return jsonb_build_object(
    'cumple', jsonb_array_length(d) = 0,
    'motivos', coalesce((select jsonb_agg(x ->> 'texto' order by o) from jsonb_array_elements(d) with ordinality y (x, o)),
                        '[]'::jsonb));
end $function$;
revoke all on function app.protocolo_con(public.estancias, jsonb, jsonb, jsonb) from public, anon;
grant execute on function app.protocolo_con(public.estancias, jsonb, jsonb, jsonb) to authenticated;

CREATE OR REPLACE FUNCTION app.protocolo_de(e estancias, p_semaforo jsonb, p_labs_abiertos text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare d jsonb := app.protocolo_detalle(e, p_semaforo, p_labs_abiertos);
begin
  return app.protocolo_con(e, p_semaforo, d, case when e.requiere_protocolo and jsonb_array_length(app.protocolo_faltas_de(d)) > 0
                                                  then app.protocolo_excepcion_vigente(e) end);
end
$function$;

CREATE OR REPLACE FUNCTION app.protocolo_juicio_con(e estancias, p_semaforo jsonb, d jsonb, p_excepcion jsonb, p_detenciones jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  faltan jsonb;
  ex jsonb;
  g jsonb;
begin
  if e.requiere_protocolo is false then
    -- Sin protocolo: no hay «Programar»; el estado lo fija «Sin protocolo» (en evolución, a mano).
    -- Si algo lo dejó en recién ingresado o listo, manda el semáforo sin sus avisos, como antes (los
    -- graves cuentan: no son aviso).
    return jsonb_build_object('listo', not exists (
                                select from jsonb_array_elements(coalesce(p_semaforo -> 'motivos', '[]'::jsonb)) m
                                 where not app.protocolo_es_aviso(m ->> 'clave')),
                              'requiere', false,
                              'motivos', app.protocolo_graves(p_semaforo) || d,
                              'avisos', app.protocolo_avisos(p_semaforo));
  end if;
  faltan := app.protocolo_faltas_de(d);
  ex := case when jsonb_array_length(faltan) > 0 then p_excepcion end;
  if ex is not null then
    -- Camino 2: lo que falta ya no detiene el paso; se dice aparte, con la misma lista.
    d := (select coalesce(jsonb_agg(m order by o), '[]'::jsonb)
            from jsonb_array_elements(d) with ordinality x (m, o) where m ->> 'clave' = 'estado');
  end if;
  -- 0960: Hb para transfundir y glucosa no operable detienen, primero (Ángel, 11 dic).
  g := app.protocolo_graves_de(e, p_semaforo);
  d := (g -> 'sin_cubrir') || d || p_detenciones;
  return jsonb_build_object('listo', jsonb_array_length(d) = 0, 'requiere', true, 'motivos', d,
                            'avisos', app.protocolo_avisos(p_semaforo))
         || case when ex is not null
                 then jsonb_build_object('sin_protocolo_completo', ex || jsonb_build_object('faltan', faltan))
                 else '{}'::jsonb end
         || case when jsonb_array_length(g -> 'cubiertos') > 0
                 then jsonb_build_object('labs_alterados', (g -> 'excepcion') || jsonb_build_object('valores', g -> 'cubiertos'))
                 else '{}'::jsonb end;
end $function$;
revoke all on function app.protocolo_juicio_con(public.estancias, jsonb, jsonb, jsonb, jsonb) from public, anon;
grant execute on function app.protocolo_juicio_con(public.estancias, jsonb, jsonb, jsonb, jsonb) to authenticated;

CREATE OR REPLACE FUNCTION app.protocolo_juicio(e estancias, p_semaforo jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare d jsonb;
begin
  if e.requiere_protocolo is false then
    return app.protocolo_juicio_con(e, p_semaforo, app.protocolo_detalle(e, p_semaforo, '{}'), null, null);
  end if;
  d := app.protocolo_detalle(e, p_semaforo, app.protocolo_labs_abiertos(e));
  return app.protocolo_juicio_con(e, p_semaforo, d,
    case when jsonb_array_length(app.protocolo_faltas_de(d)) > 0 then app.protocolo_excepcion_vigente(e) end,
    app.protocolo_detenciones(e));
end
$function$;

CREATE OR REPLACE FUNCTION app.vpa_exigida_con(e estancias, p_vpa jsonb, p_urgencia jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
#variable_conflict use_column
begin
  return (
  select coalesce(e.requiere_protocolo, false) and e.egreso_en is null and e.invalidada_en is null
     and e.estado in ('recien_ingresado', 'listo_para_programar', 'programado')
     and coalesce(p_vpa ->> 'resultado', '')
           not in ('apto', 'apto_con_recomendaciones', 'condicionada', 'no_apto')
     and (e.grave or p_urgencia is null)
  );
end $function$;
revoke all on function app.vpa_exigida_con(public.estancias, jsonb, jsonb) from public, anon;
grant execute on function app.vpa_exigida_con(public.estancias, jsonb, jsonb) to authenticated;

CREATE OR REPLACE FUNCTION app.vpa_exigida(e estancias)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare v jsonb;
begin
  -- Si ni sin urgencia se exige, no hace falta buscar nada más.
  if not app.vpa_exigida_con(e, null, null) then return false; end if;
  v := app.censo_valoracion_vigente(e.id, 'vpa');
  return app.vpa_exigida_con(e, v, null) and (e.grave or app.vpa_exigida_con(e, v, app.urgencia_de(e.id)));
end
$function$;

CREATE OR REPLACE FUNCTION app.puede_no_aplica_con(x pendientes, p_vpa_exigida boolean, p_es_jefe boolean, p_personal uuid, p_completa boolean)
 RETURNS boolean
 LANGUAGE sql
 STABLE
AS $function$
  select x.estado = 'abierto' and p_completa
     and x.tipo not in ('programar_cirugia', 'a_cargo_otro_servicio', 'envio_tercer_nivel')
     and not (x.tipo = 'vpa' and p_vpa_exigida)
     and not app.pendiente_es_cierre_de_cirugia(x)
     and (p_es_jefe or app.pendiente_no_aplica_libre(x)
          or (x.creado_por is not null and x.creado_por = p_personal)
          or now() < x.nacio_en + interval '10 minutes')
$function$;
revoke all on function app.puede_no_aplica_con(public.pendientes, boolean, boolean, uuid, boolean) from public, anon;
grant execute on function app.puede_no_aplica_con(public.pendientes, boolean, boolean, uuid, boolean) to authenticated;

CREATE OR REPLACE FUNCTION app.puede_no_aplica_de(x pendientes, e estancias, p_es_jefe boolean, p_personal uuid, p_completa boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
begin
  return app.puede_no_aplica_con(x, x.tipo = 'vpa' and app.vpa_exigida(e), p_es_jefe, p_personal, p_completa);
end
$function$;

CREATE OR REPLACE FUNCTION app.labs_alterados_json(p_cfg jsonb, p_labs jsonb)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  select jsonb_build_object(
    'alterado', jsonb_array_length(g) > 0,
    'motivos', coalesce((select jsonb_agg(jsonb_build_object('clave', m ->> 'clave', 'texto', m ->> 'texto') order by o)
                           from jsonb_array_elements(g) with ordinality x (m, o)), '[]'::jsonb),
    'desde', (select to_jsonb(min((m ->> 'tomado_en')::timestamptz)) from jsonb_array_elements(g) m))
    from (select app.labs_graves(p_cfg, p_labs) as g) s
$function$;
revoke all on function app.labs_alterados_json(jsonb, jsonb) from public, anon;
grant execute on function app.labs_alterados_json(jsonb, jsonb) to authenticated, service_role;

CREATE OR REPLACE FUNCTION app.labs_alterados_con(e estancias)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
begin
  return app.labs_alterados_json(app.config_censo(e.servicio_id), app.censo_labs_vigentes(e.id));
end
$function$;

CREATE OR REPLACE FUNCTION app.labs_ultimos_de(p_estancias uuid[])
 RETURNS TABLE(estancia_id uuid, ultimos jsonb)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
#variable_conflict use_column
begin
  return query
  with m as (
    select l.estancia_id, k.clave, k.valor, k.unidad, l.tomado_en, l.secuencia, false as otro
      from public.laboratorios l
     cross join lateral (values ('hb', l.hb, null::text), ('tp', l.tp_seg, null), ('inr', l.inr, null),
                                ('ttpa', l.ttpa_seg, null), ('plaquetas', l.plaquetas::numeric, null),
                                ('glucosa', l.glucosa, null), ('creatinina', l.creatinina, null),
                                ('pcr', l.pcr, l.pcr_unidad), ('procalcitonina', l.procalcitonina, null),
                                ('tsh', l.tsh, null)) k (clave, valor, unidad)
     where l.estancia_id = any (p_estancias) and l.servicio_id = (select app.servicio_id()) and l.anulado_en is null
       and k.valor is not null
    union all
    select p.estancia_id, c.clave, p.valor_numero, app.lab_unidad_de(c.clave, p.unidad), p.tomado_en, p.secuencia, true
      from public.laboratorios_personalizados p
     cross join lateral (select app.lab_clave_de_nombre(p.nombre) as clave) c
     where p.estancia_id = any (p_estancias) and p.servicio_id = (select app.servicio_id()) and p.anulado_en is null
       and p.valor_numero is not null and c.clave is not null
       and app.lab_unidad_de(c.clave, p.unidad) is not null
  ),
  o as (
    select m.*, row_number() over (partition by m.estancia_id, m.clave order by m.tomado_en desc, m.otro, m.secuencia desc) as n
      from m
  )
  select y.estancia_id, jsonb_object_agg(y.clave, y.x)
    from (select o.estancia_id, o.clave,
                 jsonb_agg(jsonb_build_object('valor', o.valor, 'unidad', o.unidad, 'tomado_en', o.tomado_en,
                                              'otro', o.otro) order by o.n) as x
            from o where o.n <= 2 group by o.estancia_id, o.clave) y  group by y.estancia_id;
end $function$;
revoke all on function app.labs_ultimos_de(uuid[]) from public, anon;
grant execute on function app.labs_ultimos_de(uuid[]) to authenticated;

CREATE OR REPLACE FUNCTION app.labs_ultimos(p_estancia uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
begin
  return coalesce((select u.ultimos from app.labs_ultimos_de(array[p_estancia]) u), '{}'::jsonb);
end
$function$;

-- No recibe el servicio: solo los ajustes que ya leyó quien la llama.
CREATE OR REPLACE FUNCTION app.config_labs_con(p_banderas jsonb, c jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  f jsonb := app.labs_de_fabrica();
  fc jsonb := app.censo_valores_de_fabrica();
  b jsonb;
  u text;
  r jsonb := '{}'::jsonb;
  fr jsonb := '{}'::jsonb;
  cortes jsonb;
  pase jsonb;
  x record;
begin
  b := case when jsonb_typeof(p_banderas -> 'labs') = 'object' then p_banderas -> 'labs' else '{}'::jsonb end;
  u := case when b ->> 'pcr_unidad' in ('mg/L', 'mg/dL') then b ->> 'pcr_unidad' else f ->> 'pcr_unidad' end;
  for x in select key, value from jsonb_each((f -> 'rangos') || jsonb_build_object('pcr', f -> 'pcr' -> u)) loop
    fr := fr || jsonb_build_object(x.key, x.value);
    r := r || jsonb_build_object(x.key, case when app.rango_lab_valido(x.key, u, b -> 'rangos' -> x.key)
                                             then jsonb_build_object('min', b -> 'rangos' -> x.key -> 'min',
                                                                     'max', b -> 'rangos' -> x.key -> 'max')
                                             else x.value end);
  end loop;
  r := r || jsonb_build_object(
    'hb', jsonb_build_object('min', c -> 'hb_baja', 'max', null),
    'tsh', jsonb_build_object('min', c -> 'tsh_baja', 'max', c -> 'tsh_alta'),
    'glucosa', jsonb_build_object('min', c -> 'glucosa_normal_min', 'max', c -> 'glucosa_normal_max'));
  fr := fr || jsonb_build_object(
    'hb', jsonb_build_object('min', fc -> 'hb_baja', 'max', null),
    'tsh', jsonb_build_object('min', fc -> 'tsh_baja', 'max', fc -> 'tsh_alta'));
  cortes := jsonb_build_object(
    'hb_baja', c -> 'hb_baja', 'hb_transfusion', c -> 'hb_transfusion',
    'tp_prolongado_seg', c -> 'tp_prolongado_seg', 'plaquetas_bajas', c -> 'plaquetas_bajas',
    'glucosa_no_operable', c -> 'glucosa_no_operable',
    'tsh_baja', c -> 'tsh_baja', 'tsh_alta', c -> 'tsh_alta', 'tsh_critica', c -> 'tsh_critica');
  for x in select key, value from jsonb_each(f -> 'cortes') loop
    cortes := cortes || jsonb_build_object(x.key,
      case when jsonb_typeof(b -> 'cortes' -> x.key) = 'number'
                and (b -> 'cortes' ->> x.key)::numeric <@ app.lab_limite_corte(x.key)
           then b -> 'cortes' -> x.key else x.value end);
  end loop;
  pase := case when jsonb_typeof(b -> 'pase') = 'array' and jsonb_array_length(b -> 'pase') = 5
                    and (select count(distinct v) = 5 and bool_and(v = any (app.labs_claves()))
                           from jsonb_array_elements_text(b -> 'pase') v)
               then b -> 'pase' else f -> 'pase' end;
  return jsonb_build_object(
    'rangos', r, 'cortes', cortes, 'pcr_unidad', u, 'pase', pase,
    'fabrica', jsonb_build_object(
      'rangos', fr,
      'cortes', jsonb_build_object(
        'hb_baja', fc -> 'hb_baja', 'hb_transfusion', fc -> 'hb_transfusion',
        'tp_prolongado_seg', fc -> 'tp_prolongado_seg', 'plaquetas_bajas', fc -> 'plaquetas_bajas',
        'glucosa_no_operable', fc -> 'glucosa_no_operable',
        'tsh_baja', fc -> 'tsh_baja', 'tsh_alta', fc -> 'tsh_alta', 'tsh_critica', fc -> 'tsh_critica')
        || (f -> 'cortes'),
      'pcr_unidad', f -> 'pcr_unidad', 'pase', f -> 'pase'));
end $function$;
revoke all on function app.config_labs_con(jsonb, jsonb) from public, anon;
grant execute on function app.config_labs_con(jsonb, jsonb) to authenticated, service_role;

CREATE OR REPLACE FUNCTION app.config_labs(p_servicio uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
begin
  return app.config_labs_con((select cs.banderas from public.configuracion_servicio cs where cs.servicio_id = p_servicio), app.config_censo(p_servicio));
end
$function$;

drop function app.censo_reglas(uuid[]);
CREATE OR REPLACE FUNCTION app.censo_reglas(p_estancias uuid[])
 RETURNS TABLE(estancia_id uuid, labs jsonb, vpo jsonb, vpa jsonb, vig jsonb, sem jsonb, prot jsonb, hay_programar boolean, cfg jsonb, urgencia jsonb, juicio jsonb)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
#variable_conflict use_column
begin
  return query
  with
  est as materialized (
    select e.id, e.servicio_id from public.estancias e where e.id = any (p_estancias)
  ),
  sv as materialized (
    select s.servicio_id, app.config_censo(s.servicio_id) as cfg
      from (select distinct est.servicio_id from est) s
  ),
  -- Pendientes abiertos: los tipos que miran el semáforo y el protocolo, y si hay «Programar».
  pa as materialized (
    select x.estancia_id,
           array_agg(distinct x.tipo::text) filter (where x.tipo in ('ecg', 'rx_lesion', 'rx_torax', 'vpo', 'vpa')) as faltan,
           array_agg(distinct x.tipo::text order by x.tipo::text)
             filter (where x.tipo in ('labs_prequirurgicos', 'labs_tomados', 'actualizar_labs', 'tomar_tsh')) as labs_faltan,
           bool_or(x.tipo = 'programar_cirugia') as hay_programar
      from est join public.pendientes x on x.estancia_id = est.id and x.servicio_id = est.servicio_id
     where x.estado = 'abierto'
     group by x.estancia_id
  ),
  -- Último valor de cada estudio (copia de app.censo_labs_vigentes: el más reciente por
  -- tomado_en y secuencia, sin anulados, con el valor capturado).
  lab as materialized (
    select l.estancia_id,
           (array_agg(jsonb_build_object('valor', l.hb, 'tomado_en', l.tomado_en, 'contexto', l.contexto,
                                         'laboratorio_id', l.id)
                      order by l.tomado_en desc, l.secuencia desc) filter (where l.hb is not null))[1] as hb,
           (array_agg(jsonb_build_object('valor', l.tp_seg, 'tomado_en', l.tomado_en, 'contexto', l.contexto,
                                         'laboratorio_id', l.id)
                      order by l.tomado_en desc, l.secuencia desc) filter (where l.tp_seg is not null))[1] as tp,
           (array_agg(jsonb_build_object('valor', l.plaquetas, 'tomado_en', l.tomado_en, 'contexto', l.contexto,
                                         'laboratorio_id', l.id)
                      order by l.tomado_en desc, l.secuencia desc) filter (where l.plaquetas is not null))[1] as plaquetas,
           (array_agg(jsonb_build_object('valor', l.glucosa, 'tomado_en', l.tomado_en, 'contexto', l.contexto,
                                         'laboratorio_id', l.id)
                      order by l.tomado_en desc, l.secuencia desc) filter (where l.glucosa is not null))[1] as glucosa,
           (array_agg(jsonb_build_object('valor', l.tsh, 'tomado_en', l.tomado_en, 'contexto', l.contexto,
                                         'laboratorio_id', l.id)
                      order by l.tomado_en desc, l.secuencia desc) filter (where l.tsh is not null))[1] as tsh
      from est join public.laboratorios l on l.estancia_id = est.id and l.servicio_id = est.servicio_id
     where l.anulado_en is null
     group by l.estancia_id
  ),
  -- Valoración vigente de cada tipo (copia de app.censo_valoracion_vigente).
  val as materialized (
    select v.estancia_id,
           (array_agg(jsonb_build_object('valoracion_id', v.id, 'resultado', v.resultado, 'fecha', v.fecha,
                                         'riesgo', v.riesgo, 'nota', v.nota, 'valoro', v.valoro)
                      order by v.fecha desc, v.secuencia desc) filter (where v.tipo = 'vpo'))[1] as vpo,
           (array_agg(jsonb_build_object('valoracion_id', v.id, 'resultado', v.resultado, 'fecha', v.fecha,
                                         'riesgo', v.riesgo, 'nota', v.nota, 'valoro', v.valoro)
                      order by v.fecha desc, v.secuencia desc) filter (where v.tipo = 'vpa'))[1] as vpa
      from est join public.valoraciones v on v.estancia_id = est.id and v.servicio_id = est.servicio_id
     where v.anulado_en is null and v.tipo in ('vpo', 'vpa')
     group by v.estancia_id
  ),
  -- Ya operado (lo que mira app.vigencia_aplica).
  op as materialized (
    select distinct c.estancia_id
      from est join public.cirugias c on c.estancia_id = est.id and c.servicio_id = est.servicio_id
     where c.estado = 'realizada'
  ),
  k1 as materialized (
    select e.id, e.servicio_id, sv.cfg, (select f from app.urgencia_de_fila(e.id) f) as urgencia,
           jsonb_build_object('hb', lab.hb, 'tp', lab.tp, 'plaquetas', lab.plaquetas, 'glucosa', lab.glucosa,
                              'tsh', lab.tsh) as labs,
           val.vpo, val.vpa,
           app.vigencia_aplica_de(e, op.estancia_id is not null) as aplica,
           coalesce(pa.faltan, '{}') as faltan, coalesce(pa.labs_faltan, '{}') as labs_faltan,
           coalesce(pa.hay_programar, false) as hay_programar
      from public.estancias e
      join sv on sv.servicio_id = e.servicio_id
      left join lab on lab.estancia_id = e.id
      left join val on val.estancia_id = e.id
      left join op on op.estancia_id = e.id
      left join pa on pa.estancia_id = e.id
     where e.id = any (p_estancias)
  ),
  k2 as materialized (
    select k1.*, app.vigencia_labs_de(e, k1.cfg, k1.labs, k1.aplica) as vig
      from k1 join public.estancias e on e.id = k1.id
  ),
  k3 as materialized (
    select k2.*, app.semaforo_con(e, k2.cfg, k2.labs, k2.vpo, k2.vpa, k2.vig, k2.faltan, k2.urgencia) as sem
      from k2 join public.estancias e on e.id = k2.id
  ),
  -- Lo que detiene a cada uno y su excepción: una vez, para «Programar» y para el juicio.
  k4 as materialized (
    select k3.*,
           app.protocolo_detalle_con(e, k3.sem, k3.labs_faltan, (select f from app.valoraciones_que_faltan_fila(e) f)) as detalle,
           app.protocolo_excepcion_json(e, x, k3.urgencia) as excepcion
      from k3 join public.estancias e on e.id = k3.id and e.servicio_id = k3.servicio_id
      left join lateral app.protocolo_excepcion_fila(e) x on true
  )
  select k4.id, k4.labs, k4.vpo, k4.vpa, k4.vig, k4.sem, app.protocolo_con(e, k4.sem, k4.detalle, k4.excepcion),
         k4.hay_programar, k4.cfg, k4.urgencia,
         app.protocolo_juicio_con(e, k4.sem, k4.detalle, k4.excepcion, (select f from app.protocolo_detenciones_fila(e) f))
    from k4 join public.estancias e on e.id = k4.id and e.servicio_id = k4.servicio_id;
end $function$;
revoke all on function app.censo_reglas(uuid[]) from public, anon;
grant execute on function app.censo_reglas(uuid[]) to authenticated;

CREATE OR REPLACE FUNCTION app.censo_filas(p_estancias uuid[] DEFAULT NULL::uuid[])
 RETURNS TABLE(estancia_id uuid, fila jsonb)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
#variable_conflict use_column
declare
  v_servicio uuid := app.servicio_id();
  v_ids uuid[] := p_estancias;
  v_es_jefe boolean := app.es_jefe();
  -- 1000: quien mira completa pendientes (jefe, médico de base o residente).
  v_completa boolean := app.puedo_completar();
  -- La persona de la sesión: lo mismo que «personal_actual» (que authenticated no ejecuta).
  v_personal uuid := coalesce(app.personal_declarado(), (app.jefe()).id);
  v_uid uuid := auth.uid();
  v_desde timestamptz := app.guardia_desde();
  v_zona text := app.zona_horaria_sesion();
  v_hoy_guardia date := app.fecha_local(app.guardia_desde(), v_zona);
begin
  if v_ids is null then
    select coalesce(array_agg(x.id), '{}') into v_ids
      from public.estancias x where x.servicio_id = v_servicio and x.egreso_en is null;
  end if;
  return query
  with
  -- Lo del servicio, una vez por lectura (por servicio de las estancias leídas).
  sv as materialized (
    select s.servicio_id, (select u.zona_horaria from public.unidades u where u.id = s.unidad_id) as zona, app.umbral_espera_cama(s.servicio_id) as umbral,
           array(select app.clave_de_cama(k.servicio_id, k.identificador) from public.camas k
                  where k.servicio_id = s.servicio_id and k.activa) as camas
      from (select distinct x.servicio_id, x.unidad_id from public.estancias x where x.id = any (v_ids)) s
  ),
  -- Las reglas de cada renglón (laboratorios, valoraciones, vigencia, semáforo, protocolo).
  k as materialized (
    select r.estancia_id as id, r.labs, r.vpo, r.vpa, r.vig, r.sem, r.prot, r.hay_programar, r.cfg, r.urgencia, r.juicio
      from app.censo_reglas(v_ids) r
  ),
  lu as materialized (
    select u.estancia_id as id, u.ultimos from app.labs_ultimos_de(v_ids) u
  )
  -- El renglón: el cuerpo de app.censo_fila (0142 y siguientes) con lo ya calculado.
  select e.id, (
  select jsonb_build_object(
           -- copia de app.espera_cama_abierta_json(e)
           'espera_cama', (select app.espera_cama_json(a) || jsonb_build_object('umbral_horas', sv.umbral)
                             from public.esperas_de_cama a
                            where a.estancia_id = e.id and a.servicio_id = e.servicio_id and a.hasta is null),
           -- La llegada a Urgencias se lee con sus funciones (no se copia aquí): f1-cimientos-indicadores
           -- (0242) cambia su regla (la espera de origen «ingreso»), y así esta lectura la sigue
           -- en cualquier orden de integración.
           'llegada_urgencias', lle.desde,
           'llegada_aproximada', coalesce(lle.llegada_aproximada, false),
           -- copia de app.fuera_de_unidad_json(e)
           'fuera', (select app.salida_unidad_json(s) from public.salidas_de_unidad s
                      where s.estancia_id = e.id and s.cierre is null),
           -- copia de app.salidas_de_unidad_json(e)
           'salidas_unidad', (select coalesce(jsonb_agg(app.salida_unidad_json(s) order by s.salio_en desc, s.secuencia desc), '[]'::jsonb)
                                from (select * from public.salidas_de_unidad x
                                       where x.estancia_id = e.id and x.servicio_id = e.servicio_id
                                         and x.cierre in ('regreso', 'egreso', 'otro_servicio')
                                       order by x.salio_en desc, x.secuencia desc limit 20) s)) || jsonb_build_object(
           'protocolo', k.juicio, 'operado', (select f from app.estancia_operada_fila(e) f), 'programar_directo', (select app.programar_directo_json(e, d) from app.programar_directo_fila(e) d)) || jsonb_build_object(
    'estancia_id', e.id,
    'version', e.version,
    'paciente', (
      select jsonb_build_object(
        'id', pa.id, 'nombre', pa.nombre_completo, 'nss', pa.nss, 'nss_completo', app.nss_completo(pa.nss),
        'agregado', pa.agregado, 'sexo', pa.sexo, 'fecha_nacimiento', pa.fecha_nacimiento,
        'edad', case when pa.fecha_nacimiento is not null
                     then extract(year from age(app.fecha_local(now(), v_zona), pa.fecha_nacimiento))::integer
                     else e.edad_al_ingreso + (extract(year from app.fecha_local(now(), v_zona))
                                               - extract(year from app.fecha_local(e.ingreso_en, v_zona)))::integer end,
        'tipo_sangre', pa.tipo_sangre, 'alergias', to_jsonb(pa.alergias),
        'sin_alergias_conocidas', pa.sin_alergias_conocidas, 'provisional', pa.provisional)
        from public.pacientes pa where pa.id = e.paciente_id),
    'cama', e.cama,
    'cama_ajena', e.cama_ajena,
    'via_ingreso', e.via_ingreso,
    'via_ingreso_detalle', e.via_ingreso_detalle,
    'ingreso_en', e.ingreso_en,
    'dias_estancia', app.dias_estancia_en(e, sv.zona),
    -- copia de app.dias_estancia_esperados(e.servicio_id, e.diagnostico_cie10)
    'dias_esperados', coalesce(
      (select ee.dias from public.estancia_esperada ee
        where ee.servicio_id = e.servicio_id and app.cie10_empieza_con(e.diagnostico_cie10, ee.cie10_prefijo)
        order by length(replace(ee.cie10_prefijo, '.', '')) desc limit 1),
      (select (c.umbrales ->> 'estancia_esperada_default_dias')::integer
         from public.configuracion_servicio c where c.servicio_id = e.servicio_id),
      (app.umbrales_de_fabrica() ->> 'estancia_esperada_default_dias')::integer),
    'diagnostico', jsonb_build_object(
      'cie10', e.diagnostico_cie10,
      'descripcion', (select d.descripcion from public.cat_diagnosticos d where d.cie10 = e.diagnostico_cie10),
      'texto', e.diagnostico_texto, 'lado', e.lado),
    'comorbilidades', to_jsonb(e.comorbilidades),
    'comorbilidad_otra', e.comorbilidad_otra,
    'estudios_imagen', to_jsonb(e.estudios_imagen),
    'anticoagulante', e.anticoagulante,
    'anticoagulante_detalle', e.anticoagulante_detalle,
    'grave', e.grave, 'grave_motivo', e.grave_motivo, 'grave_desde', e.grave_desde,
    -- Obsoleto (ronda 2): siempre vacío; se conserva la llave para no romper a quien la lea.
    'impedimentos', '[]'::jsonb,
    'requiere_protocolo', e.requiere_protocolo,
    'manejo_inicial', e.manejo_inicial,
    'tratamiento_requerido', e.tratamiento_requerido,
    'estado', e.estado, 'estado_desde', e.estado_desde, 'estado_motivo', e.estado_motivo,
    'estado_manual', e.estado_manual, 'prealta_hasta', e.prealta_hasta,
    'medico_tratante', case when e.medico_tratante_id is not null then
      jsonb_build_object('id', e.medico_tratante_id,
                         'nombre', (select m.nombre_completo from public.personal m where m.id = e.medico_tratante_id),
                         'temporal', e.tratante_temporal) end,
    'ingreso', jsonb_build_object(
      'por', case when e.ingresado_por is not null then
        jsonb_build_object('id', e.ingresado_por,
                           'nombre', (select m.nombre_completo from public.personal m where m.id = e.ingresado_por)) end,
      'anulable_hasta', e.creado_en
                        + make_interval(mins => coalesce((k.cfg ->> 'anular_ingreso_min')::integer, 15)),
      'puede_anular', app.puede_anular_ingreso_de(e, v_es_jefe, v_personal, v_uid)),
    -- copia de app.cama_censable(e.servicio_id, e.cama)
    'cama_censable', case when cardinality(sv.camas) = 0 then null
                          when e.cama is null then null
                          else app.clave_de_cama(e.servicio_id, e.cama) = any (sv.camas) end,
    'avisos_programacion', app.avisos_de(k.cfg, k.labs, k.vpo, k.vpa),
    'suplencia', case when e.suplente_cirujano_id is not null then
      jsonb_build_object(
        'cirujano_id', e.suplente_cirujano_id,
        'cirujano', (select m.nombre_completo from public.personal m where m.id = e.suplente_cirujano_id),
        'titular_id', e.suplente_de_id,
        'titular', (select m.nombre_completo from public.personal m where m.id = e.suplente_de_id)) end,
    'reingreso', case when e.reingreso_de_id is not null then
      jsonb_build_object('de_id', e.reingreso_de_id, 'dias', e.reingreso_dias) end,
    'envio_tercer_nivel', case when e.envio_tercer_nivel then
      jsonb_build_object('fecha', e.envio_tercer_nivel_en, 'folio', e.envio_tercer_nivel_folio,
                         'destino', e.envio_tercer_nivel_destino) end,
    'ambulancia_sugerida', app.cie10_en_lista(e.diagnostico_cie10, k.cfg -> 'ambulancia_cie10'),
    'horas_alta_demorada', (
      select case when x.s is not null or x.d is not null
                  then round(((coalesce(x.s, 0) + coalesce(x.d, 0)) / 3600)::numeric, 1) end
        from (select (select extract(epoch from sum(coalesce(h.hasta, now()) - h.desde))
                        from public.estancia_estados h
                       where h.estancia_id = e.id and h.estado = 'alta_demorada') as s,
                     extract(epoch from now() - app.alta_demorada_desde(
                       e.estado, e.estado_desde, e.prealta_hasta, app.horas_demora_alta(k.cfg), now())) as d) x),
    'labs', k.labs) || jsonb_build_object('labs_ultimos', coalesce(lu.ultimos, '{}'::jsonb),
    'labs_alterados', case when e.estado = 'programado' then app.labs_alterados_json(k.cfg, k.labs) end,
    'vigencia_labs', k.vig,
    'hb_posquirurgica', (
      select jsonb_build_object('valor', l.hb, 'tomado_en', l.tomado_en, 'cirugia_id', l.cirugia_id)
        from public.laboratorios l
       where l.estancia_id = e.id and l.anulado_en is null and l.hb is not null and l.contexto = 'posquirurgico'
       order by l.tomado_en desc, l.secuencia desc limit 1),
    'valoraciones', jsonb_build_object('vpo', k.vpo, 'vpa', k.vpa),
    'pendientes', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'tipo', x.tipo, 'grupo', app.grupo_pendiente(x.tipo),
                                          'descripcion', x.descripcion, 'origen', x.origen, 'datos', x.datos,
                                          'creado_en', x.creado_en, 'anterior_id', x.anterior_id,
                                          'nacio_en', x.nacio_en, 'nacio_de', x.nacio_de,
                                          'proceso_desde', x.proceso_desde,
                                          'puede_anular', app.puede_anular_pendiente_de(x, v_es_jefe, v_personal),
                                          'nace_solo', app.pendiente_nace_solo(x),
                                          'puede_no_aplica', app.puede_no_aplica_con(x, app.vpa_exigida_con(e, k.vpa, k.urgencia), v_es_jefe, v_personal, v_completa),
                                          'anulable_hasta', app.pendiente_anulable_hasta_de(x, v_es_jefe, v_personal),
                                          'creado_por', case when x.creado_por is not null then jsonb_build_object(
                                            'id', x.creado_por,
                                            'nombre', (select m.nombre_completo from public.personal m
                                                        where m.id = x.creado_por)) end,
                                          'del_jefe', x.del_jefe,
                                          'nuevo', (select n from app.pendiente_nuevo_de(x, v_personal) n))
                       order by x.creado_en, x.id)
        from public.pendientes x
       where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.estado = 'abierto'), '[]'::jsonb),
    'manejo_conjunto', (
      select jsonb_build_object('id', m.id, 'servicio', m.servicio_conjunto, 'motivo', m.motivo,
                                'origen', m.origen, 'desde', m.iniciado_en,
                                'por', (select q.nombre_completo from public.personal q
                                         where q.id = m.iniciado_por and q.servicio_id = m.servicio_id))
        from public.manejos_conjuntos m
       where m.estancia_id = e.id and m.servicio_id = e.servicio_id and m.concluido_en is null),
    'actualizacion', (
      select jsonb_build_object('valor', a.valor, 'texto', a.texto, 'creado_en', a.creado_en,
                                'fecha_bitacora', a.fecha_bitacora,
                                'hoy', a.fecha_bitacora = v_hoy_guardia)
        from public.pendiente_actualizaciones a where a.anulada_en is null and a.estancia_id = e.id
       order by a.secuencia desc limit 1),
    'semaforo', k.sem,
    'programar', case when k.hay_programar then (select pj from app.programar_json_de(e, k.prot) pj) end,
    'cirugia', (
      select jsonb_build_object(
               'id', c.id, 'estado', c.estado, 'entrada_quirofano', c.entrada_quirofano,
               'salida_quirofano', c.salida_quirofano, 'sangrado_ml', c.sangrado_ml,
               'mayor', (select h from app.cirugia_hb_control_de(c, k.cfg -> 'hb_control_cie10') h),
               'procedimiento', coalesce(app.procedimiento_de_cirugia(c.procedimiento_realizado_texto, c.procedimiento_realizado_id, c.procedimiento_realizado_cie9),
                                         app.procedimiento_de_cirugia(c.procedimiento_planeado_texto, c.procedimiento_planeado_id, c.procedimiento_planeado_cie9)),
                                         'procedimiento_cie9', app.cie9_de_cirugia_mostrada(c.procedimiento_realizado_texto, c.procedimiento_realizado_id, c.procedimiento_realizado_cie9,
                                           c.procedimiento_planeado_cie9, c.procedimiento_planeado_id),
               'fecha_programada', (select cp.fecha_cirugia from public.cirugia_preparacion cp where cp.cirugia_id = c.id),
               'salida', (select jsonb_build_object('salida', so.salida, 'motivo', so.motivo, 'creado_en', so.creado_en)
                            from public.salidas_operado so where so.cirugia_id = c.id
                           order by so.secuencia desc limit 1))
        from public.cirugias c
       where c.estancia_id = e.id and c.estado <> 'cancelada'
       order by (c.estado = 'realizada') desc,
                coalesce(c.salida_quirofano, c.entrada_quirofano, c.cerrada_en, c.solicitada_en) desc
       limit 1),
    -- copia de app.meta_tiempo_para(e.servicio_id, e.diagnostico_cie10)
    'meta_tiempo', (
      select jsonb_build_object('nombre', mt.nombre, 'horas_amarillo', mt.horas_amarillo, 'horas_rojo', mt.horas_rojo)
        from public.metas_tiempo mt
        cross join lateral unnest(mt.cie10_prefijos) as p (prefijo)
       where mt.servicio_id = e.servicio_id and mt.activo and app.cie10_empieza_con(e.diagnostico_cie10, p.prefijo)
       order by length(replace(p.prefijo, '.', '')) desc, mt.nombre
       limit 1),
    -- Ronda 3: laboratorios personalizados (resumen; copia de app.censo_labs_personalizados) y
    -- adjuntos (conteo; copia de app.censo_adjuntos_conteo)
    'labs_personalizados', (
      with v as (
        select l.* from public.laboratorios_personalizados l
         where l.estancia_id = e.id and l.anulado_en is null
      ), ult as (
        select distinct on (lower(v.nombre)) v.* from v order by lower(v.nombre), v.tomado_en desc, v.secuencia desc
      )
      select jsonb_build_object(
        'total', (select count(*) from v),
        'de_la_guardia', (select count(*) from v where greatest(v.tomado_en, v.creado_en) >= v_desde),
        'ultimos', coalesce((select jsonb_agg(x.j order by x.tomado_en desc)
                               from (select jsonb_build_object('id', u.id, 'nombre', u.nombre, 'valor', u.valor,
                                                               'unidad', u.unidad, 'tomado_en', u.tomado_en) as j,
                                            u.tomado_en
                                       from ult u order by u.tomado_en desc, u.secuencia desc limit 3) x), '[]'::jsonb))),
    'adjuntos', (
      select jsonb_build_object('estudios', count(*) filter (where j.tipo = 'estudio'),
                                'documentos', count(*) filter (where j.tipo = 'documento'))
        from public.adjuntos j join public.archivos a on a.id = j.archivo_id
       where j.estancia_id = e.id and a.subido_en is not null and a.anulado_en is null)
  ))
    from public.estancias e
    join k on k.id = e.id
    join sv on sv.servicio_id = e.servicio_id
    left join lu on lu.id = e.id
    left join lateral app.llegada_urgencias_fila(e) lle on true
   where e.id = any (v_ids);
end $function$;

-- Los renglones, de todos o de los internamientos pedidos; lo demás es siempre del servicio entero.
drop function app.censo_del_dia();
CREATE OR REPLACE FUNCTION app.censo_del_dia(p_estancias uuid[] DEFAULT NULL::uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
begin
  return (
with s as (
  select app.servicio_id() as id
), p as (
  select app.guardia_desde() as desde, app.guardia_desde() + interval '24 hours' as hasta
), cfg as materialized (
  select app.config_censo((select id from s)) as conf
)
select jsonb_build_object(
  'fecha_bitacora', (select app.fecha_local(desde, app.zona_horaria_sesion()) from p),
  'desde', (select desde from p),
  'hasta', (select hasta from p),
  'generado_en', now(),
  'zona_horaria', app.zona_horaria_sesion(),
  'servicio', (select jsonb_build_object('id', sv.id, 'nombre', sv.nombre)
                 from public.servicios sv where sv.id = (select id from s)),
  'config', (select conf from cfg), 'config_labs', app.config_labs_con((select cs.banderas from public.configuracion_servicio cs where cs.servicio_id = (select id from s)), (select conf from cfg)),
  'ocupacion', (select to_jsonb(o) from app.ocupacion_servicio((select id from s)) o),
  'camas_libres', app.camas_libres((select id from s)),
  -- 1376 · Quien está en otro servicio con una cama de aquí anotada y con quién la comparte: {estancia: [las otras]}.
  'camas_por_aclarar', coalesce((
    select jsonb_object_agg(e.id, coalesce((
             select jsonb_agg(x.id order by x.id) from public.estancias x
              where x.servicio_id = (select id from s) and x.egreso_en is null and x.id <> e.id
                and app.clave_de_cama(x.servicio_id, x.cama) = app.clave_de_cama(e.servicio_id, e.cama)
                and (not x.cama_ajena or app.cama_por_aclarar(x.id, x.servicio_id, x.cama))), '[]'::jsonb))
      from public.camas_por_aclarar c
      join public.estancias e on e.id = c.estancia_id and e.servicio_id = c.servicio_id and e.egreso_en is null
     where c.servicio_id = (select id from s) and c.aclarada_en is null), '{}'::jsonb),
  'contadores_base', jsonb_build_object(
    'ingresos', (select count(*) from public.estancias e
                  where e.servicio_id = (select id from s) and e.invalidada_en is null
                    and e.ingreso_en >= (select desde from p) - interval '24 hours' and e.ingreso_en < (select desde from p)),
    'egresos', (select count(*) from public.estancias e
                 where e.servicio_id = (select id from s) and e.invalidada_en is null
                   and e.egreso_en >= (select desde from p) and e.egreso_en < (select hasta from p)),
    'cirugias_realizadas', (select count(*) from public.cirugias c
                             where c.servicio_id = (select id from s) and c.estado = 'realizada'
                               and coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en)
                                   >= (select desde from p) - interval '24 hours'
                               and coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en)
                                   < (select desde from p))),
  'pacientes', coalesce((select jsonb_agg(f.fila order by e.cama nulls last, e.ingreso_en, e.id)
                           from public.estancias e
                           join app.censo_filas(p_estancias) f on f.estancia_id = e.id
                          where e.servicio_id = (select id from s) and e.egreso_en is null), '[]'::jsonb),
  'egresos_del_dia', coalesce((
    select jsonb_agg(jsonb_build_object('estancia_id', e.id, 'nombre', pa.nombre_completo, 'cama', e.cama,
                                        'nss', pa.nss, 'egreso_en', e.egreso_en, 'egreso_tipo', e.egreso_tipo,
                                        'egreso_medio', e.egreso_medio,
                                        'registrado_despues', e.egreso_registrado_despues)
                     order by e.egreso_en)
      from public.estancias e join public.pacientes pa on pa.id = e.paciente_id
     where e.servicio_id = (select id from s) and e.invalidada_en is null
       and e.egreso_en >= (select desde from p) and e.egreso_en < (select hasta from p)), '[]'::jsonb),
  'cirugias_dia_previo', coalesce((
    select jsonb_agg(jsonb_build_object(
             'cirugia_id', c.id, 'estancia_id', c.estancia_id, 'paciente', pa.nombre_completo,
             'cama', e.cama, 'estancia_activa', e.id is not null and e.egreso_en is null,
             'estado_paciente', e.estado,
             'planeada', app.procedimiento_de_cirugia(c.procedimiento_planeado_texto, c.procedimiento_planeado_id, c.procedimiento_planeado_cie9), 'planeada_cie9', app.cie9_de_cirugia(c.procedimiento_planeado_cie9, c.procedimiento_planeado_id),
             'fue_la_planeada', c.fue_la_planeada,
             'realizada', app.procedimiento_de_cirugia(c.procedimiento_realizado_texto, c.procedimiento_realizado_id, c.procedimiento_realizado_cie9), 'realizada_cie9', app.cie9_de_cirugia(c.procedimiento_realizado_cie9, c.procedimiento_realizado_id),
             'mayor', (select h from app.cirugia_hb_control_de(c, (select conf from cfg) -> 'hb_control_cie10') h),
             'sangrado_ml', c.sangrado_ml, 'sangrado', c.sangrado, 'paciente_estable', c.paciente_estable,
             'entrada_quirofano', c.entrada_quirofano, 'salida_quirofano', c.salida_quirofano,
             'cirujano', (select m.nombre_completo from public.personal m where m.id = c.cirujano_id and m.servicio_id = c.servicio_id),
             'salida', (select jsonb_build_object('salida', so.salida, 'motivo', so.motivo, 'creado_en', so.creado_en)
                          from public.salidas_operado so where so.cirugia_id = c.id and so.servicio_id = c.servicio_id
                         order by so.secuencia desc limit 1))
           order by coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en))
      from public.cirugias c
      join public.pacientes pa on pa.id = c.paciente_id
      left join public.estancias e on e.id = c.estancia_id
     where c.servicio_id = (select id from s) and c.estado = 'realizada'
       and coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en) >= (select desde from p) - interval '24 hours'
       and coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en) < (select desde from p)), '[]'::jsonb)
));
end $function$;
revoke all on function app.censo_del_dia(uuid[]) from public, anon;
grant execute on function app.censo_del_dia(uuid[]) to authenticated;
