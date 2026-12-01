-- 0230 · El censo se lee en un solo paso (mismo JSON, byte a byte)
--
-- Hallazgo (docs/estado/reportes/f1-rendimiento-censo.md): app.censo_del_dia() tardaba ~1.1–1.3 s
-- con 42 internados y ~2.5 s con 96, sin carga. Con track_functions, una sola lectura hacía
-- 7 587 llamadas a app.jefe(), 282 a app.config_censo() (7 por renglón, 2.7 ms cada una), 232 a
-- app.censo_labs_vigentes() y 95 a app.vigencia_labs(). La causa: app.censo_fila(e) se ejecutaba
-- una vez por renglón y llamaba ~30 funciones auxiliares, cada una con su propia consulta; cada
-- consulta nueva vuelve a evaluar las políticas RLS («servicio_id = (select app.servicio_id()) and
-- (select app.ambito()) = any(…)») y vuelve a calcular la configuración del servicio.
--
-- Cambio (mismo resultado; prueba de equivalencia contra las definiciones anteriores en
-- supabase/tests/230_censo_en_un_paso.sql, que scripts/probar-demo.sh corre también con la demo):
--   * app.censo_reglas(estancias): laboratorios vigentes, valoraciones, vigencia, semáforo,
--     protocolo y si hay «Programar», para un conjunto de estancias, leyendo cada tabla una vez.
--   * app.censo_filas(estancias): TODOS los renglones del censo en una sola consulta (con
--     censo_reglas). La configuración, el umbral de espera, las camas censables y la identidad de
--     la sesión se calculan una vez por lectura. Ambas son SECURITY INVOKER: la RLS decide igual que
--     antes qué ve cada quien (jefe, dispositivo del personal, quirófano); solo que cada política se
--     evalúa una vez por lectura y no una vez por subconsulta y renglón.
--   * La lógica con ramas (semáforo prequirúrgico, vigencia de laboratorios, protocolo para
--     programar, avisos de programación, «Programar», condición viva, Hb de control, permisos de
--     anular, pendiente nuevo) pasa a funciones «_de»/«_con» que reciben lo ya leído. Las funciones
--     de siempre quedan como envolturas con la MISMA firma, que leen lo suyo y llaman a la «_de»: un
--     solo lugar para cada regla, la usen el censo, el tablero, la ficha o los disparadores.
--     programar_json_de y pendiente_nuevo_de son conjuntos sin SET para que el planificador las
--     incruste en la lectura (sus políticas, una vez por lectura).
--   * app.censo_fila(e) queda como envoltura de app.censo_filas(array[e.id]).
--   * app.censo_del_dia() y app.entrega_de_guardia() leen los renglones con app.censo_filas (la
--     entrega, una sola vez por paciente aunque salga en dos secciones); programacion_servicio y
--     pendientes_antiguos, el protocolo y la vigencia con app.censo_reglas (antes, por pendiente).
--     programacion_servicio toma la zona de la unidad del servicio en vez del literal (todas las
--     unidades que hay tienen esa zona: mismo resultado).
-- Las consultas de una sola tabla que antes vivían en funciones (llegada a Urgencias, espera de
-- cama, salidas, metas de tiempo, estancia esperada, laboratorios personalizados, adjuntos, labs
-- vigentes, valoraciones) se escriben dentro de la misma consulta; cada una lleva un comentario con
-- la función de la que es copia y la prueba 230 compara contra las definiciones anteriores, que
-- siguen llamando a esas funciones: si una cambia sin la otra, la prueba falla.
-- Sin vistas materializadas ni caché.

-- ── 1. Reglas con lo ya leído ─────────────────────────────────────────────────────

-- Vigencia de laboratorios (0155) con la configuración, los vigentes y si aplica ya calculados.
create or replace function app.vigencia_aplica_de(e public.estancias, p_operado boolean) returns boolean
language sql immutable parallel safe as $$
  select e.requiere_protocolo and e.egreso_en is null and e.invalidada_en is null
     and e.estado in ('recien_ingresado', 'listo_para_programar', 'programado', 'en_evolucion')
     and not p_operado
$$;

create or replace function app.vigencia_aplica(e public.estancias) returns boolean
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select app.vigencia_aplica_de(e, exists (select from public.cirugias c
                                            where c.estancia_id = e.id and c.estado = 'realizada'))
$$;

create or replace function app.vigencia_labs_de(e public.estancias, p_cfg jsonb, p_labs jsonb, p_aplica boolean)
returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
begin
  return (
  -- materialized: cada lectura una sola vez (si no, se repite en cada uso de la columna).
  with cfg as materialized (
    select greatest(coalesce((p_cfg ->> 'vigencia_labs_dias')::integer, 30), 1) as dias
  ), v as materialized (select p_labs as labs),
  req as (
    select k, o from unnest(array['hb', 'tp', 'plaquetas']
                || case when 'diabetes' = any (e.comorbilidades) then array['glucosa'] else '{}'::text[] end
                || case when 'tiroides' = any (e.comorbilidades) then array['tsh'] else '{}'::text[] end)
                with ordinality as r (k, o)
  ), x as (
    select req.k, req.o, (v.labs -> req.k ->> 'tomado_en')::timestamptz as tomado_en,
           v.labs -> req.k ->> 'laboratorio_id' as laboratorio_id
      from req, v where jsonb_typeof(v.labs -> req.k) = 'object'
  ), y as materialized (
    select x.*, app.fecha_merida(x.tomado_en) + cfg.dias as vence_el,
           app.lab_dias_restantes(x.tomado_en, cfg.dias, now()) as restantes
      from x, cfg
  )
  select jsonb_build_object(
    'aplica', p_aplica,
    'dias', (select dias from cfg),
    'labs', coalesce((select jsonb_object_agg(y.k, jsonb_build_object(
                        'tomado_en', y.tomado_en, 'laboratorio_id', y.laboratorio_id,
                        'vence_el', y.vence_el, 'restantes', y.restantes)) from y), '{}'::jsonb),
    'vence_el', (select min(y.vence_el) from y),
    'restantes', (select min(y.restantes) from y),
    'vencidos', coalesce((select jsonb_agg(y.k order by y.o) from y where y.restantes < 0), '[]'::jsonb)));
end $$;

create or replace function app.vigencia_labs(e public.estancias) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select app.vigencia_labs_de(e, app.config_censo(e.servicio_id), app.censo_labs_vigentes(e.id), app.vigencia_aplica(e))
$$;

-- Semáforo prequirúrgico (0048 → 0155) con lo ya leído: configuración, laboratorios vigentes,
-- valoraciones VPO y VPA vigentes, vigencia y los tipos de pendiente abiertos (ecg, rx, vpo, vpa).
create or replace function app.semaforo_de(e public.estancias, cfg jsonb, labs jsonb, p_vpo jsonb, p_vpa jsonb,
                                           vig jsonb, abiertos text[])
returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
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
  v := (labs #>> '{glucosa,valor}')::numeric;
  if v > (cfg ->> 'glucosa_no_operable')::numeric then
    motivos := motivos || jsonb_build_object('clave', 'glucosa_alta', 'nivel', 'rojo',
      'texto', format('Glucosa mayor de %s mg/dL', cfg ->> 'glucosa_no_operable'));
  end if;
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
  elsif v < (cfg ->> 'hb_baja')::numeric then
    motivos := motivos || jsonb_build_object('clave', 'hb_baja', 'nivel', 'amarillo',
      'texto', format('Hb menor de %s g/dL', cfg ->> 'hb_baja'));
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
  if 'vpo' = any (abiertos) then
    motivos := motivos || jsonb_build_object('clave', 'falta_vpo', 'nivel', 'amarillo',
      'texto', 'Falta valoración preoperatoria (VPO)');
  end if;
  if 'vpa' = any (abiertos) then
    motivos := motivos || jsonb_build_object('clave', 'falta_vpa', 'nivel', 'amarillo',
      'texto', 'Falta valoración preanestésica (VPA)');
  end if;

  return jsonb_build_object(
    'color', case when hay_rojo then 'rojo' when jsonb_array_length(motivos) > 0 then 'amarillo' else 'verde' end,
    'motivos', motivos);
end $$;

create or replace function app.semaforo_prequirurgico(e public.estancias) returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  cfg jsonb := app.config_censo(e.servicio_id);
  labs jsonb := app.censo_labs_vigentes(e.id);
begin
  return app.semaforo_de(
    e, cfg, labs,
    app.censo_valoracion_vigente(e.id, 'vpo'), app.censo_valoracion_vigente(e.id, 'vpa'),
    app.vigencia_labs_de(e, cfg, labs, app.vigencia_aplica(e)),
    array(select distinct p.tipo::text from public.pendientes p
           where p.estancia_id = e.id and p.estado = 'abierto'
             and p.tipo in ('ecg', 'rx_lesion', 'rx_torax', 'vpo', 'vpa')));
end $$;

-- Protocolo para programar (0141) con el semáforo y los pendientes de laboratorio abiertos (tipos
-- distintos, en orden alfabético) ya calculados.
create or replace function app.protocolo_de(e public.estancias, p_semaforo jsonb, p_labs_abiertos text[])
returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  motivos text[] := '{}';
  m jsonb;
  t text;
  vencidos boolean := false;
begin
  if not e.requiere_protocolo then
    return jsonb_build_object('cumple', false, 'motivos', jsonb_build_array('No requiere protocolo prequirúrgico'));
  end if;
  if e.estado not in ('recien_ingresado', 'listo_para_programar') then
    motivos := motivos || case e.estado
      when 'en_evolucion' then 'En evolución' || coalesce(': ' || nullif(trim(e.estado_motivo), ''), '')
      when 'programado' then 'Ya está programado'
      else 'Ya no está en protocolo (' || replace(e.estado::text, '_', ' ') || ')' end;
  end if;
  for m in select * from jsonb_array_elements(p_semaforo -> 'motivos') loop
    motivos := motivos || (m ->> 'texto');
    vencidos := vencidos or m ->> 'clave' = 'labs_vencidos';
  end loop;
  foreach t in array coalesce(p_labs_abiertos, '{}') loop
    -- El "Pedir laboratorios" que renació por vencimiento ya está dicho ("Laboratorios vencidos").
    continue when t = 'labs_prequirurgicos' and vencidos;
    motivos := motivos || case t
      when 'labs_prequirurgicos' then 'Faltan laboratorios prequirúrgicos'
      when 'labs_tomados' then 'Falta el resultado de laboratorios'
      when 'actualizar_labs' then 'Faltan laboratorios actualizados'
      else 'Falta TSH' end;
  end loop;
  return jsonb_build_object('cumple', cardinality(motivos) = 0, 'motivos', to_jsonb(motivos));
end $$;

create or replace function app.protocolo_para_programar(e public.estancias) returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
begin
  -- Sin protocolo no hace falta el semáforo (como antes: no se calculaba).
  return app.protocolo_de(
    e,
    case when e.requiere_protocolo is distinct from false then app.semaforo_prequirurgico(e) end,
    array(select distinct x.tipo::text from public.pendientes x
           where x.estancia_id = e.id and x.estado = 'abierto'
             and x.tipo in ('labs_prequirurgicos', 'labs_tomados', 'actualizar_labs', 'tomar_tsh')
           order by 1));
end $$;

-- Avisos de programación (0079) con lo ya leído.
create or replace function app.avisos_de(cfg jsonb, labs jsonb, p_vpo jsonb, p_vpa jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  hb numeric := (labs #>> '{hb,valor}')::numeric;
  avisos jsonb := '[]'::jsonb;
  v jsonb;
  t text;
  c text;
begin
  if hb is not null and hb < (cfg ->> 'hb_baja')::numeric then
    avisos := avisos || to_jsonb(format(
      'La última hemoglobina registrada es menor de %s. Actualice el dato; riesgo alto de suspensión.', cfg ->> 'hb_baja'));
  end if;
  foreach t in array array['vpo', 'vpa'] loop
    v := case t when 'vpo' then p_vpo else p_vpa end;
    c := nullif(trim(v ->> 'nota'), '');
    if v ->> 'resultado' = 'condicionada' then
      c := coalesce(c, nullif(trim(v ->> 'riesgo'), ''));
      avisos := avisos || to_jsonb(upper(t) || ' apto con recomendación' || coalesce(': ' || c, ''));
    elsif v ->> 'resultado' = 'no_apto' then
      avisos := avisos || to_jsonb(upper(t) || ' no apto' || coalesce(': ' || c, ''));
    elsif v ->> 'resultado' = 'apto' and c is not null then
      avisos := avisos || to_jsonb(upper(t) || ': ' || c);
    end if;
  end loop;
  return avisos;
end $$;

create or replace function app.avisos_programacion(e public.estancias) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select app.avisos_de(app.config_censo(e.servicio_id), app.censo_labs_vigentes(e.id),
                       app.censo_valoracion_vigente(e.id, 'vpo'), app.censo_valoracion_vigente(e.id, 'vpa'))
$$;

-- «Programar» del renglón (0141) con el protocolo («ahora») ya calculado. Devuelve un conjunto (cero
-- o un renglón) y va sin SET para que el planificador la incruste en la lectura del censo: así sus
-- políticas RLS se evalúan una vez por lectura y no una vez por paciente. Todo va calificado.
create or replace function app.programar_json_de(e public.estancias, p_ahora jsonb) returns setof jsonb
language sql stable as $$
  select jsonb_build_object(
    'pendiente_id', p.id,
    -- Su nacimiento (0141): se conserva al condicionarse y al volver tras cerrarse sin operarse.
    'desde', p.nacio_en,
    'condicion', coalesce(p.datos ->> 'condicion', 'listo'),
    'motivos', coalesce(p.datos -> 'motivos', '[]'::jsonb),
    -- En vivo (lo que vence con el reloj se ve antes de la sincronización de cada hora).
    'ahora', p_ahora,
    'confirmado_en', p.datos ->> 'confirmado_en',
    'confirmado_por', (select m.nombre_completo from public.personal m
                        where m.id = (p.datos ->> 'confirmado_por')::uuid),
    'faltantes', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'tipo', x.tipo, 'descripcion', x.descripcion,
                                          'faltante', x.datos ->> 'faltante', 'creado_en', x.creado_en)
                       order by x.creado_en, x.id)
        from public.pendientes x
       where x.estancia_id = e.id and x.estado = 'abierto' and x.datos ->> 'programar_id' = coalesce(p.nacio_de, p.id)::text), '[]'::jsonb),
    'veces_condicionado', (
      select count(*) from public.programar_eventos v
       where v.pendiente_id in (select y.id from public.pendientes y
                                 where y.estancia_id = e.id and y.tipo = 'programar_cirugia'
                                   and coalesce(y.nacio_de, y.id) = coalesce(p.nacio_de, p.id))
         and v.tipo = 'condicionado'
         and not exists (select from public.programar_eventos d where d.deshace_id = v.id)),
    'historial', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', v.id, 'tipo', v.tipo, 'origen', v.origen, 'faltantes', to_jsonb(v.faltantes),
               'otro_texto', v.otro_texto, 'pidio', v.pidio, 'pidio_otro', v.pidio_otro,
               'motivos', to_jsonb(v.motivos), 'creado_en', v.creado_en,
               'por', (select m.nombre_completo from public.personal m where m.id = v.creado_por),
               'deshecho', exists (select from public.programar_eventos d where d.deshace_id = v.id),
               'puede_deshacer', v.tipo = 'condicionado' and v.origen = 'manual'
                                 and v.creado_en > now() - interval '10 minutes'
                                 and not exists (select from public.programar_eventos d where d.deshace_id = v.id)
                                 and app.es_mio_o_jefe(v.creado_por))
             order by v.secuencia)
        from public.programar_eventos v
       where v.pendiente_id in (select y.id from public.pendientes y
                                 where y.estancia_id = e.id and y.tipo = 'programar_cirugia'
                                   and coalesce(y.nacio_de, y.id) = coalesce(p.nacio_de, p.id))
         and v.tipo <> 'deshecho'), '[]'::jsonb))
    from public.pendientes p
   where p.estancia_id = e.id and p.tipo = 'programar_cirugia' and p.estado = 'abierto'
$$;

create or replace function app.programar_json(e public.estancias) returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
begin
  -- Sin «Programar» abierto no hay nada (y el protocolo no se calcula, como antes).
  if not exists (select from public.pendientes p
                  where p.estancia_id = e.id and p.tipo = 'programar_cirugia' and p.estado = 'abierto') then
    return null;
  end if;
  return (select pj from app.programar_json_de(e, app.protocolo_para_programar(e)) pj);
end $$;

-- ¿Cirugía mayor (control de Hb)? (0079) con la lista de CIE-10 de la configuración ya leída.
-- Conjunto de un renglón y sin SET, para que se incruste en la lectura (sus políticas, una vez).
create or replace function app.cirugia_hb_control_de(c public.cirugias, p_lista jsonb) returns setof boolean
language sql stable as $$
  select coalesce(
    c.mayor_medico,
    coalesce((select p.hb_control from public.cat_procedimientos p
               where p.id = coalesce(c.procedimiento_realizado_id, c.procedimiento_planeado_id)), false)
      or app.cie10_en_lista(coalesce(c.diagnostico_cie10,
                                     (select e.diagnostico_cie10 from public.estancias e where e.id = c.estancia_id)),
                            p_lista))
$$;

create or replace function app.cirugia_hb_control(c public.cirugias) returns boolean
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select (select h from app.cirugia_hb_control_de(c, app.config_censo(c.servicio_id) -> 'hb_control_cie10') h)
$$;

-- Permisos de anular con la identidad de la sesión ya leída (es_jefe, persona, auth.uid()). Son
-- una sola expresión sin SET: el planificador las incrusta en la lectura (antes, dos llamadas por
-- pendiente). app.pendiente_nace_solo, igual: mismo cuerpo, sin SET (no lee tablas).
create or replace function app.pendiente_nace_solo(x public.pendientes) returns boolean
language sql immutable as $$
  select x.origen <> 'manual'
      or x.tipo in ('labs_prequirurgicos', 'labs_tomados', 'ecg', 'rx_lesion', 'rx_torax', 'vpo', 'vpa',
                    'tomar_tsh', 'rx_control', 'hb_posquirurgica', 'codigo_cie10', 'complemento_diagnostico',
                    'preguntar_cronicas', 'preguntar_alergias', 'preguntar_anticoagulante',
                    'a_cargo_otro_servicio', 'envio_tercer_nivel')
$$;

create or replace function app.puede_anular_ingreso_de(e public.estancias, p_es_jefe boolean, p_personal uuid,
                                                       p_uid uuid) returns boolean
language sql immutable parallel safe as $$
  select coalesce(p_es_jefe, false)
      or case when e.ingresado_por is not null then e.ingresado_por = p_personal
              else e.ingresado_sesion is not null and e.ingresado_sesion = p_uid end
$$;

create or replace function app.puede_anular_ingreso(e public.estancias) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select app.puede_anular_ingreso_de(e, app.es_jefe(), app.personal_actual(), auth.uid())
$$;

create or replace function app.puede_anular_pendiente_de(x public.pendientes, p_es_jefe boolean, p_personal uuid)
returns boolean
language sql stable as $$
  select x.estado = 'abierto'
     and x.tipo not in ('a_cargo_otro_servicio', 'envio_tercer_nivel')
     and (p_es_jefe
          or (not app.pendiente_nace_solo(x) and x.nacio_de is null
              and x.creado_por is not null and x.creado_por = p_personal
              and now() < x.creado_en + interval '10 minutes'))
$$;

create or replace function app.puede_anular_pendiente(x public.pendientes) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select app.puede_anular_pendiente_de(x, app.es_jefe(), app.personal_actual())
$$;

create or replace function app.pendiente_anulable_hasta_de(x public.pendientes, p_es_jefe boolean, p_personal uuid)
returns timestamptz
language sql stable as $$
  select case when not p_es_jefe and app.puede_anular_pendiente_de(x, p_es_jefe, p_personal)
              then x.creado_en + interval '10 minutes' end
$$;

create or replace function app.pendiente_anulable_hasta(x public.pendientes) returns timestamptz
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select app.pendiente_anulable_hasta_de(x, app.es_jefe(), app.personal_actual())
$$;

-- ¿Pendiente nuevo para quien lo ve? (0090) con la persona de la sesión ya leída. Conjunto de un
-- renglón y sin SET, para que se incruste en la lectura del censo (como programar_json_de). Desde
-- app.pendiente_nuevo corre como dueño (sin RLS); dentro del censo corre con la RLS de quien lee,
-- que no cambia nada: solo busca vistos de esa misma persona, que son de su servicio.
create or replace function app.pendiente_nuevo_de(x public.pendientes, p_personal uuid) returns setof boolean
language sql stable as $$
  select x.origen = 'manual' and x.estado = 'abierto' and x.visto_en is null
     and p_personal is not null
     and x.creado_por is distinct from p_personal
     and not exists (select from public.pendientes_vistos v
                      where v.pendiente_id = x.id and v.personal_id = p_personal)
$$;

create or replace function app.pendiente_nuevo(x public.pendientes) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select (select n from app.pendiente_nuevo_de(x, app.personal_actual()) n)
$$;

-- ── 2. Las reglas de cada renglón, en un paso ─────────────────────────────────────
-- Para un conjunto de estancias (las que no vea la sesión no salen): laboratorios vigentes (lo de
-- app.censo_labs_vigentes), valoraciones VPO y VPA vigentes (app.censo_valoracion_vigente), vigencia
-- de laboratorios, semáforo, protocolo para programar y si tiene «Programar» abierto. Cada tabla se
-- lee una vez para todas las estancias. La usan censo_filas, programacion_servicio y
-- pendientes_antiguos. SECURITY INVOKER: la RLS decide como en las funciones de siempre.
create or replace function app.censo_reglas(p_estancias uuid[])
returns table (estancia_id uuid, labs jsonb, vpo jsonb, vpa jsonb, vig jsonb, sem jsonb, prot jsonb,
               hay_programar boolean)
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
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
                                         'riesgo', v.riesgo, 'nota', v.nota)
                      order by v.fecha desc, v.secuencia desc) filter (where v.tipo = 'vpo'))[1] as vpo,
           (array_agg(jsonb_build_object('valoracion_id', v.id, 'resultado', v.resultado, 'fecha', v.fecha,
                                         'riesgo', v.riesgo, 'nota', v.nota)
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
    select e.id, sv.cfg,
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
    select k2.*, app.semaforo_de(e, k2.cfg, k2.labs, k2.vpo, k2.vpa, k2.vig, k2.faltan) as sem
      from k2 join public.estancias e on e.id = k2.id
  )
  select k3.id, k3.labs, k3.vpo, k3.vpa, k3.vig, k3.sem, app.protocolo_de(e, k3.sem, k3.labs_faltan),
         k3.hay_programar
    from k3 join public.estancias e on e.id = k3.id;
end $$;

-- ── 3. Los renglones del censo, en un paso ────────────────────────────────────────
-- p_estancias: las estancias a leer (las que no vea la sesión no salen); null = las activas del
-- servicio de la sesión. SECURITY INVOKER: la RLS de cada tabla decide como en censo_fila.
create or replace function app.censo_filas(p_estancias uuid[] default null)
returns table (estancia_id uuid, fila jsonb)
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  v_servicio uuid := app.servicio_id();
  v_ids uuid[] := p_estancias;
  v_es_jefe boolean := app.es_jefe();
  -- La persona de la sesión: lo mismo que «personal_actual» (que authenticated no ejecuta).
  v_personal uuid := coalesce(app.personal_declarado(), (app.jefe()).id);
  v_uid uuid := auth.uid();
  v_desde timestamptz := app.guardia_desde();
  v_hoy_guardia date := app.fecha_merida(app.guardia_desde());
begin
  if v_ids is null then
    select coalesce(array_agg(x.id), '{}') into v_ids
      from public.estancias x where x.servicio_id = v_servicio and x.egreso_en is null;
  end if;
  return query
  with
  -- Lo del servicio, una vez por lectura (por servicio de las estancias leídas).
  sv as materialized (
    select s.servicio_id, app.config_censo(s.servicio_id) as cfg, app.umbral_espera_cama(s.servicio_id) as umbral,
           exists (select from public.camas k where k.servicio_id = s.servicio_id and k.activa) as hay_camas
      from (select distinct x.servicio_id from public.estancias x where x.id = any (v_ids)) s
  ),
  -- Las reglas de cada renglón (laboratorios, valoraciones, vigencia, semáforo, protocolo).
  k as materialized (
    select r.estancia_id as id, r.labs, r.vpo, r.vpa, r.vig, r.sem, r.prot, r.hay_programar
      from app.censo_reglas(v_ids) r
  )
  -- El renglón: el cuerpo de app.censo_fila (0142 y siguientes) con lo ya calculado.
  select e.id, (
  select jsonb_build_object(
           -- copia de app.espera_cama_abierta_json(e)
           'espera_cama', (select app.espera_cama_json(a) || jsonb_build_object('umbral_horas', sv.umbral)
                             from public.esperas_de_cama a
                            where a.estancia_id = e.id and a.servicio_id = e.servicio_id and a.hasta is null),
           -- copia de app.llegada_urgencias(e)
           'llegada_urgencias', (select a.desde from public.esperas_de_cama a
                                  where a.estancia_id = e.id and a.servicio_id = e.servicio_id
                                    and a.desde <= e.ingreso_en + interval '2 minutes'
                                  order by a.secuencia
                                  limit 1),
           -- copia de app.llegada_urgencias_aproximada(e)
           'llegada_aproximada', coalesce((select a.llegada_aproximada from public.esperas_de_cama a
                                            where a.estancia_id = e.id and a.servicio_id = e.servicio_id
                                              and a.desde <= e.ingreso_en + interval '2 minutes'
                                            order by a.secuencia
                                            limit 1), false),
           -- copia de app.fuera_de_unidad_json(e)
           'fuera', (select app.salida_unidad_json(s) from public.salidas_de_unidad s
                      where s.estancia_id = e.id and s.cierre is null),
           -- copia de app.salidas_de_unidad_json(e)
           'salidas_unidad', (select coalesce(jsonb_agg(app.salida_unidad_json(s) order by s.salio_en desc, s.secuencia desc), '[]'::jsonb)
                                from (select * from public.salidas_de_unidad x
                                       where x.estancia_id = e.id and x.servicio_id = e.servicio_id
                                         and x.cierre in ('regreso', 'egreso', 'otro_servicio')
                                       order by x.salio_en desc, x.secuencia desc limit 20) s)) || jsonb_build_object(
    'estancia_id', e.id,
    'version', e.version,
    'paciente', (
      select jsonb_build_object(
        'id', pa.id, 'nombre', pa.nombre_completo, 'nss', pa.nss, 'nss_completo', app.nss_completo(pa.nss),
        'agregado', pa.agregado, 'sexo', pa.sexo, 'fecha_nacimiento', pa.fecha_nacimiento,
        'edad', case when pa.fecha_nacimiento is not null
                     then extract(year from age(app.fecha_merida(now()), pa.fecha_nacimiento))::integer
                     else e.edad_al_ingreso + (extract(year from app.fecha_merida(now()))
                                               - extract(year from app.fecha_merida(e.ingreso_en)))::integer end,
        'tipo_sangre', pa.tipo_sangre, 'alergias', to_jsonb(pa.alergias),
        'sin_alergias_conocidas', pa.sin_alergias_conocidas, 'provisional', pa.provisional)
        from public.pacientes pa where pa.id = e.paciente_id),
    'cama', e.cama,
    'cama_ajena', e.cama_ajena,
    'via_ingreso', e.via_ingreso,
    'via_ingreso_detalle', e.via_ingreso_detalle,
    'ingreso_en', e.ingreso_en,
    'dias_estancia', app.dias_estancia(e),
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
                        + make_interval(mins => coalesce((sv.cfg ->> 'anular_ingreso_min')::integer, 15)),
      'puede_anular', app.puede_anular_ingreso_de(e, v_es_jefe, v_personal, v_uid)),
    -- copia de app.cama_censable(e.servicio_id, e.cama)
    'cama_censable', case when not sv.hay_camas then null
                          when e.cama is null then null
                          else exists (select from public.camas c where c.servicio_id = e.servicio_id and c.activa
                                          and upper(c.identificador) = upper(trim(e.cama))) end,
    'avisos_programacion', app.avisos_de(sv.cfg, k.labs, k.vpo, k.vpa),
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
    'ambulancia_sugerida', app.cie10_en_lista(e.diagnostico_cie10, sv.cfg -> 'ambulancia_cie10'),
    'horas_alta_demorada', (
      select round((extract(epoch from sum(coalesce(h.hasta, now()) - h.desde)) / 3600)::numeric, 1)
        from public.estancia_estados h where h.estancia_id = e.id and h.estado = 'alta_demorada'),
    'labs', k.labs,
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
    'a_cargo_otro_servicio', (
      select jsonb_build_object(
               'pendiente_id', x.id, 'motivo', x.descripcion, 'servicio', x.datos ->> 'servicio',
               'desde', x.creado_en,
               'ultima_actualizacion', (
                 select jsonb_build_object('valor', a.valor, 'texto', a.texto, 'creado_en', a.creado_en,
                                           'fecha_bitacora', a.fecha_bitacora)
                   from public.pendiente_actualizaciones a where a.estancia_id = e.id
                  order by a.secuencia desc limit 1),
               'actualizado_hoy', exists (
                 select from public.pendiente_actualizaciones a
                  where a.estancia_id = e.id and a.fecha_bitacora = v_hoy_guardia))
        from public.pendientes x
       where x.estancia_id = e.id and x.estado = 'abierto' and x.tipo = 'a_cargo_otro_servicio'),
    'actualizacion', (
      select jsonb_build_object('valor', a.valor, 'texto', a.texto, 'creado_en', a.creado_en,
                                'fecha_bitacora', a.fecha_bitacora,
                                'hoy', a.fecha_bitacora = v_hoy_guardia)
        from public.pendiente_actualizaciones a where a.estancia_id = e.id
       order by a.secuencia desc limit 1),
    'semaforo', k.sem,
    'programar', case when k.hay_programar then (select pj from app.programar_json_de(e, k.prot) pj) end,
    'cirugia', (
      select jsonb_build_object(
               'id', c.id, 'estado', c.estado, 'entrada_quirofano', c.entrada_quirofano,
               'salida_quirofano', c.salida_quirofano, 'sangrado_ml', c.sangrado_ml,
               'mayor', (select h from app.cirugia_hb_control_de(c, sv.cfg -> 'hb_control_cie10') h),
               'procedimiento', coalesce(c.procedimiento_realizado_texto,
                                         (select p.nombre from public.cat_procedimientos p where p.id = c.procedimiento_realizado_id),
                                         c.procedimiento_planeado_texto,
                                         (select p.nombre from public.cat_procedimientos p where p.id = c.procedimiento_planeado_id)),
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
   where e.id = any (v_ids);
end $$;

create or replace function app.censo_fila(e public.estancias) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select f.fila from app.censo_filas(array[e.id]) f
$$;

-- ── 4. Lecturas ───────────────────────────────────────────────────────────────────

create or replace function app.censo_del_dia() returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
with s as (
  select app.servicio_id() as id
), p as (
  select app.guardia_desde() as desde, app.guardia_desde() + interval '24 hours' as hasta
), cfg as materialized (
  select app.config_censo((select id from s)) as conf
)
select jsonb_build_object(
  'fecha_bitacora', (select app.fecha_merida(desde) from p),
  'desde', (select desde from p),
  'hasta', (select hasta from p),
  'generado_en', now(),
  'servicio', (select jsonb_build_object('id', sv.id, 'nombre', sv.nombre)
                 from public.servicios sv where sv.id = (select id from s)),
  'config', (select conf from cfg),
  'ocupacion', (select to_jsonb(o) from app.ocupacion_servicio((select id from s)) o),
  'camas_libres', app.camas_libres((select id from s)),
  'contadores_base', jsonb_build_object(
    'ingresos', (select count(*) from public.estancias e
                  where e.servicio_id = (select id from s) and e.invalidada_en is null
                    and e.ingreso_en >= (select desde from p) and e.ingreso_en < (select hasta from p)),
    'egresos', (select count(*) from public.estancias e
                 where e.servicio_id = (select id from s) and e.invalidada_en is null
                   and e.egreso_en >= (select desde from p) and e.egreso_en < (select hasta from p)),
    'cirugias_realizadas', (select count(*) from public.cirugias c
                             where c.servicio_id = (select id from s) and c.estado = 'realizada'
                               and coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en)
                                   >= (select desde from p) - interval '24 hours'
                               and coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en)
                                   < (select desde from p))),
  'pacientes', coalesce((select jsonb_agg(f.fila order by e.cama nulls last, e.ingreso_en)
                           from public.estancias e
                           join app.censo_filas() f on f.estancia_id = e.id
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
             'planeada', coalesce(c.procedimiento_planeado_texto, pp.nombre),
             'fue_la_planeada', c.fue_la_planeada,
             'realizada', coalesce(c.procedimiento_realizado_texto, pr.nombre),
             'mayor', (select h from app.cirugia_hb_control_de(c, (select conf from cfg) -> 'hb_control_cie10') h),
             'sangrado_ml', c.sangrado_ml, 'sangrado', c.sangrado, 'paciente_estable', c.paciente_estable,
             'entrada_quirofano', c.entrada_quirofano, 'salida_quirofano', c.salida_quirofano,
             'cirujano', (select m.nombre_completo from public.personal m where m.id = c.cerrada_por),
             'salida', (select jsonb_build_object('salida', so.salida, 'motivo', so.motivo, 'creado_en', so.creado_en)
                          from public.salidas_operado so where so.cirugia_id = c.id
                         order by so.secuencia desc limit 1))
           order by coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en))
      from public.cirugias c
      join public.pacientes pa on pa.id = c.paciente_id
      left join public.estancias e on e.id = c.estancia_id
      left join public.cat_procedimientos pp on pp.id = c.procedimiento_planeado_id
      left join public.cat_procedimientos pr on pr.id = c.procedimiento_realizado_id
     where c.servicio_id = (select id from s) and c.estado = 'realizada'
       and coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en) >= (select desde from p) - interval '24 hours'
       and coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en) < (select desde from p)), '[]'::jsonb)
)
$$;


-- Condición viva de «Programar» (0141) con el protocolo ya calculado.
create or replace function app.programar_condicion_con(p public.pendientes, e public.estancias, p_protocolo jsonb)
returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  with r as materialized (select p_protocolo as r),
  f as (select exists (select from public.pendientes x
                        where x.estancia_id = e.id and x.estado = 'abierto'
                          and x.datos ->> 'programar_id' = coalesce(p.nacio_de, p.id)::text) as faltan)
  select jsonb_build_object(
    'condicion', case when (r.r ->> 'cumple')::boolean and not f.faltan then 'listo' else 'condicionado' end,
    'motivos', coalesce(r.r -> 'motivos', '[]'::jsonb))
    from r, f
$$;

create or replace function app.programar_condicion_viva(p public.pendientes, e public.estancias) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select app.programar_condicion_con(p, e, app.protocolo_para_programar(e))
$$;

-- Programación del servicio (0156) y pendientes antiguos (0142) para el tablero del jefe: el
-- protocolo y la vigencia salen de app.censo_reglas (una vez por lectura, no por pendiente).
create or replace function app.programacion_servicio()
 returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  -- La zona de la unidad del servicio (antes, el literal de Mérida: la zona de todas las unidades
  -- que hay; la columna no admite nulos y vale eso por omisión).
  v_zona text := (select u.zona_horaria from public.servicios s join public.unidades u on u.id = s.unidad_id
                   where s.id = v_servicio);
begin
  if v_servicio is null or not app.es_jefe() then
    raise exception 'Solo el jefe ve la programación del servicio' using errcode = '42501';
  end if;
  return (with
  -- Las reglas (protocolo y vigencia) de los que tienen «Programar» abierto, en un paso.
  reg as materialized (
    select r.estancia_id, r.prot, r.vig as vigencia
      from app.censo_reglas(array(select distinct y.estancia_id from public.pendientes y
                                   where y.servicio_id = v_servicio and y.tipo = 'programar_cirugia'
                                     and y.estado = 'abierto')) r
  )
  select jsonb_build_object(
    'generado_en', now(),
    'umbral_horas', (app.config_censo(v_servicio) ->> 'alerta_pendiente_horas')::numeric,
    'programar', coalesce((
      select jsonb_agg(fila order by fila ->> 'nacio_en', fila ->> 'pendiente_id')
        from (
          select jsonb_build_object(
                   'pendiente_id', p.id, 'estancia_id', e.id, 'cama', e.cama, 'cama_ajena', e.cama_ajena,
                   'nombre', pa.nombre_completo,
                   'diagnostico', jsonb_build_object(
                     'cie10', e.diagnostico_cie10, 'texto', e.diagnostico_texto, 'lado', e.lado,
                     'descripcion', (select d.descripcion from public.cat_diagnosticos d where d.cie10 = e.diagnostico_cie10)),
                   'nacio_en', p.nacio_en,
                   'condicion', viva ->> 'condicion',
                   'motivos', viva -> 'motivos',
                   'confirmado_en', p.datos ->> 'confirmado_en',
                   -- Desde cuándo está listo: el último "nace"/"listo" del linaje (si la base aún lo
                   -- tiene condicionado y ya cumple, desde ahora).
                   'listo_desde', case when viva ->> 'condicion' = 'listo' then
                     case when coalesce(p.datos ->> 'condicion', 'listo') = 'listo' then coalesce(ev.ultimo_listo, p.nacio_en)
                          else now() end end,
                   -- Desde cuándo está condicionado: el primer condicionamiento (no deshecho) después
                   -- del último "listo"; si solo lo sabe la lectura (vencieron los labs y aún no
                   -- corre la sincronización), desde que vencieron.
                   'condicionado_desde', case when viva ->> 'condicion' = 'condicionado' then
                     coalesce(ev.condicionado_desde,
                              case when jsonb_array_length(vig -> 'vencidos') > 0 then
                                ((select min((x.value ->> 'vence_el')::date) from jsonb_each(vig -> 'labs') x
                                   where (x.value ->> 'restantes')::integer < 0) + 1)::timestamp
                                  at time zone v_zona end,
                              now()) end,
                   'pidio', ev.pidio, 'pidio_otro', ev.pidio_otro,
                   'faltantes', coalesce((
                     select jsonb_agg(jsonb_build_object('id', x.id, 'tipo', x.tipo, 'descripcion', x.descripcion,
                                                         'faltante', x.datos ->> 'faltante', 'nacio_en', x.nacio_en,
                                                         'pidio', x.datos ->> 'pidio', 'pidio_otro', x.datos ->> 'pidio_otro')
                                      order by x.nacio_en, x.id)
                       from public.pendientes x
                      where x.estancia_id = e.id and x.estado = 'abierto'
                        and x.datos ->> 'programar_id' = coalesce(p.nacio_de, p.id)::text), '[]'::jsonb)) as fila
            from public.pendientes p
            join public.estancias e on e.id = p.estancia_id
            join public.pacientes pa on pa.id = e.paciente_id
            -- offset 0: cada cálculo una sola vez por renglón (sin él, el planificador sustituye
            -- la expresión en cada uso y la repite).
            join reg r on r.estancia_id = e.id
            cross join lateral (select app.programar_condicion_con(p, e, r.prot) as viva, r.vigencia as vig
                                offset 0) c
            cross join lateral (
              with linaje as (
                select v.* from public.programar_eventos v
                 where v.pendiente_id in (select y.id from public.pendientes y
                                           where y.estancia_id = e.id and y.tipo = 'programar_cirugia'
                                             and coalesce(y.nacio_de, y.id) = coalesce(p.nacio_de, p.id))
                   and not exists (select from public.programar_eventos d where d.deshace_id = v.id)
              ), ul as (select max(l.creado_en) as en from linaje l where l.tipo in ('nace', 'listo'))
              select (select en from ul) as ultimo_listo,
                     (select min(l.creado_en) from linaje l
                       where l.tipo = 'condicionado' and l.creado_en >= coalesce((select en from ul), '-infinity')) as condicionado_desde,
                     (select l.pidio from linaje l
                       where l.tipo = 'condicionado' and l.origen = 'manual'
                         and l.creado_en >= coalesce((select en from ul), '-infinity')
                       order by l.secuencia desc limit 1) as pidio,
                     (select l.pidio_otro from linaje l
                       where l.tipo = 'condicionado' and l.origen = 'manual'
                         and l.creado_en >= coalesce((select en from ul), '-infinity')
                       order by l.secuencia desc limit 1) as pidio_otro
            ) ev
           where p.servicio_id = v_servicio and p.tipo = 'programar_cirugia' and p.estado = 'abierto'
             and e.egreso_en is null and e.invalidada_en is null
        ) t), '[]'::jsonb)));
end $$;



create or replace function app.pendientes_antiguos()
 returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null or not app.es_jefe() then
    raise exception 'Solo el jefe ve los pendientes antiguos del servicio' using errcode = '42501';
  end if;
  return (with
  -- El protocolo de los que tienen «Programar» abierto, en un paso.
  reg as materialized (
    select r.estancia_id, r.prot
      from app.censo_reglas(array(select distinct y.estancia_id from public.pendientes y
                                   where y.servicio_id = v_servicio and y.tipo = 'programar_cirugia'
                                     and y.estado = 'abierto')) r
  )
  select jsonb_build_object(
    'generado_en', now(),
    'umbral_horas', (app.config_censo(v_servicio) ->> 'alerta_pendiente_horas')::numeric,
    'pendientes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'pendiente_id', x.id, 'estancia_id', e.id, 'cama', e.cama, 'nombre', pa.nombre_completo,
               'tipo', x.tipo, 'grupo', app.grupo_pendiente(x.tipo), 'descripcion', x.descripcion,
               'origen', x.origen, 'del_jefe', x.del_jefe,
               'creado_en', x.creado_en, 'nacio_en', x.nacio_en, 'nacio_de', x.nacio_de,
               'proceso_desde', x.proceso_desde,
               'condicion', case when x.tipo = 'programar_cirugia'
                                 then app.programar_condicion_con(x, e, r.prot) ->> 'condicion' end,
               'creado_por', case when x.creado_por is not null then jsonb_build_object(
                 'id', x.creado_por,
                 'nombre', (select m.nombre_completo from public.personal m where m.id = x.creado_por)) end)
             order by x.nacio_en, x.id)
        from public.pendientes x
        join public.estancias e on e.id = x.estancia_id
        join public.pacientes pa on pa.id = e.paciente_id
        left join reg r on r.estancia_id = e.id and x.tipo = 'programar_cirugia'
       where x.servicio_id = v_servicio and x.estado = 'abierto'
         and e.egreso_en is null and e.invalidada_en is null
         -- "A cargo de otro servicio" es un estado del paciente con su actualización diaria, no un
         -- trabajo por hacer: no entra.
         and x.tipo <> 'a_cargo_otro_servicio'), '[]'::jsonb)));
end $$;



-- Entrega de guardia (0168): cada sección como antes; los renglones del censo se leen una sola vez
-- para todos los pacientes de todas las secciones (antes, censo_fila por paciente y por sección).
create or replace function app.entrega_de_guardia() returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
with s as (
  select app.servicio_id() as id
), g as (
  select app.guardia_desde() as desde, app.guardia_desde() + interval '24 hours' as hasta
), act as (
  select e.* from public.estancias e where e.servicio_id = (select id from s) and e.egreso_en is null
), ingresos as materialized (
  select e.* from act e
   where e.ingreso_en >= (select desde from g) and e.ingreso_en < (select hasta from g)
), posoperados as materialized (
  select e.id, c.entrada_quirofano, jsonb_build_object('cirugia_guardia', jsonb_build_object(
           'cirugia_id', c.id,
           'procedimiento', coalesce(c.procedimiento_realizado_texto,
                                     (select p.nombre from public.cat_procedimientos p where p.id = c.procedimiento_realizado_id),
                                     c.procedimiento_planeado_texto),
           'fue_la_planeada', c.fue_la_planeada, 'sangrado_ml', c.sangrado_ml,
           'paciente_estable', c.paciente_estable,
           'cirujano', (select m.nombre_completo from public.personal m where m.id = c.cerrada_por))) as extra
    from public.cirugias c join act e on e.id = c.estancia_id
   where c.estado = 'realizada'
     and coalesce(c.entrada_quirofano, c.salida_quirofano) >= (select desde from g)
     and coalesce(c.entrada_quirofano, c.salida_quirofano) < (select hasta from g)
), altas as materialized (
  select e.* from act e
   where e.estado = 'listo_para_alta' or (e.estado = 'prealta' and e.prealta_hasta <= now())
), prealtas as materialized (
  select e.* from act e where e.estado = 'prealta' and e.prealta_hasta > now()
), detenidos as materialized (
  select e.* from act e where e.estado = 'alta_demorada' or e.envio_tercer_nivel
), fuera as materialized (
  -- Fuera de la unidad (0168): los que están fuera y los que salieron y regresaron en la guardia
  select e.id, e.cama, e.ingreso_en, fa.salio_en, fg.lista
    from act e
    left join lateral (
      select x.salio_en from public.salidas_de_unidad x
       where x.estancia_id = e.id and x.cierre is null) fa on true
    cross join lateral (
      select coalesce(jsonb_agg(app.salida_unidad_json(x) order by x.salio_en), '[]'::jsonb) as lista,
             count(*) as n
        from public.salidas_de_unidad x
       where x.estancia_id = e.id and x.cierre = 'regreso'
         and x.cerrada_en >= (select desde from g) and x.cerrada_en < (select hasta from g)) fg
   where fa.salio_en is not null or fg.n > 0
), laboratorios as materialized (
  -- Ronda 3: laboratorios personalizados tomados o capturados en la guardia
  select e.id, e.cama, e.ingreso_en, lg.lista
    from act e
    cross join lateral (
      select jsonb_agg(app.lab_personalizado_json(l) order by l.tomado_en, l.secuencia) as lista
        from public.laboratorios_personalizados l
       where l.estancia_id = e.id and l.anulado_en is null
         and greatest(l.tomado_en, l.creado_en) >= (select desde from g)
         and greatest(l.tomado_en, l.creado_en) < (select hasta from g)) lg
   where lg.lista is not null
), filas as materialized (
  select f.estancia_id, f.fila
    from app.censo_filas(array(select id from ingresos union select id from posoperados
                               union select id from altas union select id from prealtas
                               union select id from detenidos union select id from fuera
                               union select id from laboratorios)) f
)
select jsonb_build_object(
  'guardia', (select jsonb_build_object('fecha', app.fecha_merida(desde), 'desde', desde, 'hasta', hasta) from g),
  'generado_en', now(),
  'secciones', jsonb_build_array(
    jsonb_build_object('clave', 'ingresos', 'titulo', 'Ingresos de la guardia', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) order by e.ingreso_en)
        from ingresos e), '[]'::jsonb)),
    jsonb_build_object('clave', 'posoperados', 'titulo', 'Posoperados', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) || e.extra order by e.entrada_quirofano)
        from posoperados e), '[]'::jsonb)),
    jsonb_build_object('clave', 'altas', 'titulo', 'Amanecieron en alta', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) order by e.estado_desde)
        from altas e), '[]'::jsonb)),
    jsonb_build_object('clave', 'prealtas', 'titulo', 'Prealtas', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) order by e.prealta_hasta)
        from prealtas e), '[]'::jsonb)),
    jsonb_build_object('clave', 'detenidos', 'titulo', 'Egresos detenidos y traslados', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) order by e.estado_desde)
        from detenidos e), '[]'::jsonb)),
    jsonb_build_object('clave', 'fuera', 'titulo', 'Fuera de la unidad',
                       'umbral_horas', (app.config_censo((select id from s)) ->> 'fuera_alerta_horas')::numeric,
                       'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) || jsonb_build_object('salidas_guardia', e.lista)
                       order by e.salio_en nulls last, e.cama nulls last, e.ingreso_en)
        from fuera e), '[]'::jsonb)),
    jsonb_build_object('clave', 'laboratorios', 'titulo', 'Laboratorios de la guardia', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) || jsonb_build_object('laboratorios_guardia', e.lista)
                       order by e.cama nulls last, e.ingreso_en)
        from laboratorios e), '[]'::jsonb)))
)
$$;

-- ── 5. Permisos ───────────────────────────────────────────────────────────────────
-- Las «_de» son reglas puras: las ejecuta quien ya podía ejecutar la función de siempre que las
-- envuelve. censo_filas, como censo_fila: solo authenticated (la RLS decide qué ve).
revoke all on function app.vigencia_aplica_de(public.estancias, boolean) from public, anon;
revoke all on function app.vigencia_labs_de(public.estancias, jsonb, jsonb, boolean) from public, anon;
revoke all on function app.semaforo_de(public.estancias, jsonb, jsonb, jsonb, jsonb, jsonb, text[]) from public, anon;
revoke all on function app.protocolo_de(public.estancias, jsonb, text[]) from public, anon;
revoke all on function app.avisos_de(jsonb, jsonb, jsonb, jsonb) from public, anon;
revoke all on function app.programar_json_de(public.estancias, jsonb) from public, anon;
revoke all on function app.cirugia_hb_control_de(public.cirugias, jsonb) from public, anon;
revoke all on function app.puede_anular_ingreso_de(public.estancias, boolean, uuid, uuid) from public, anon;
revoke all on function app.puede_anular_pendiente_de(public.pendientes, boolean, uuid) from public, anon;
revoke all on function app.pendiente_anulable_hasta_de(public.pendientes, boolean, uuid) from public, anon;
revoke all on function app.censo_reglas(uuid[]) from public, anon;
revoke all on function app.pendiente_nuevo_de(public.pendientes, uuid) from public, anon;
revoke all on function app.programar_condicion_con(public.pendientes, public.estancias, jsonb) from public, anon;
revoke all on function app.censo_filas(uuid[]) from public, anon;

grant execute on function app.vigencia_aplica_de(public.estancias, boolean) to authenticated, service_role;
grant execute on function app.vigencia_labs_de(public.estancias, jsonb, jsonb, boolean) to authenticated, service_role;
grant execute on function app.semaforo_de(public.estancias, jsonb, jsonb, jsonb, jsonb, jsonb, text[]) to authenticated, service_role;
grant execute on function app.protocolo_de(public.estancias, jsonb, text[]) to authenticated;
grant execute on function app.avisos_de(jsonb, jsonb, jsonb, jsonb) to authenticated, service_role;
grant execute on function app.programar_json_de(public.estancias, jsonb) to authenticated;
grant execute on function app.cirugia_hb_control_de(public.cirugias, jsonb) to authenticated, service_role;
grant execute on function app.puede_anular_ingreso_de(public.estancias, boolean, uuid, uuid) to authenticated;
grant execute on function app.puede_anular_pendiente_de(public.pendientes, boolean, uuid) to authenticated;
grant execute on function app.pendiente_anulable_hasta_de(public.pendientes, boolean, uuid) to authenticated;
grant execute on function app.censo_reglas(uuid[]) to authenticated;
grant execute on function app.pendiente_nuevo_de(public.pendientes, uuid) to authenticated;
grant execute on function app.programar_condicion_con(public.pendientes, public.estancias, jsonb) to authenticated;
grant execute on function app.censo_filas(uuid[]) to authenticated;
