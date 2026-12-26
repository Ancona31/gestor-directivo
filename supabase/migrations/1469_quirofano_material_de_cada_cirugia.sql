-- 1469 · Quirófano: el material se decide por el pedido de cada cirugía.
--
-- Qué pasaba: de un internado, «Mi servicio» y la mesa preguntaban por el paciente y no por la cirugía. Con el
-- material ya pedido, la programada decía «Falta elegir el material» si después se agregaba material para otra
-- (1318, caso b), y la ya operada lo decía si el paciente iba a una segunda cirugía.
--
-- Ahora:
--  · app.mesa_protocolo: con una cirugía, cuenta su propio pedido (o el que la espera en Piso). Con el paciente,
--    el de la que ya tiene programada; sin ninguna, lo que diga Piso, como siempre. A la operada o cancelada no se le pide.
--    Si a esa cirugía de verdad le falta, lo sigue diciendo y deteniendo igual.
--  · app.mesa_cirugia_json_1155: pregunta por la cirugía de esa programación.
--  · app.mesa_texto_falta (interna, nueva): lo que falta sin repetir «Falta», y lo que no es un faltante
--    («Laboratorios alterados en Piso») aparte. La gemela en la app: src/lib/dominio/quirofano/texto-falta.ts.
-- Varias unidades: la cirugía, el paciente y el pedido se buscan con la unidad y el servicio de la fila que se procesa.
-- El material (app.material_*) no cambia.

-- ── 1. El juicio de una cirugía ─────────────────────────────────────────────────────────────────
create or replace function app.mesa_protocolo(p_unidad uuid, p_ref_tipo text, p_ref_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  d public.mesa_cirugia_datos;
  x public.colegiada_pendientes;
  c public.cirugias;
  e public.estancias;
  se public.solicitudes_externa;
  cfg record;
  j jsonb;
  m jsonb;
  v_hoy date := app.hoy_de_la_unidad(p_unidad);
  v_vpo boolean;
  v_vpa boolean;
  v_labs boolean;
  v_falta text[] := '{}';
  v_material text := 'no_requiere';
  v_pedido text;
  v_sh uuid;
  v_serv uuid;
  v_dur integer;
  v_estado text;
begin
  if p_ref_tipo = 'cirugia' then
    select * into c from public.cirugias y where y.id = p_ref_id and y.unidad_id = p_unidad;
    if c.id is not null and c.estancia_id is not null then
      p_ref_tipo := 'estancia';
      p_ref_id := c.estancia_id;
    end if;
  end if;
  select * into d from public.mesa_cirugia_datos y
   where y.unidad_id = p_unidad and y.ref_tipo = p_ref_tipo and y.ref_id = p_ref_id;
  if p_ref_tipo = 'pendiente' then
    select * into x from public.colegiada_pendientes y where y.id = p_ref_id and y.unidad_id = p_unidad;
    if x.id is null then
      return jsonb_build_object('existe', false);
    end if;
    v_vpo := coalesce(d.vpo, false);
    v_vpa := coalesce(d.vpa, false);
    v_labs := coalesce(d.labs, false);
    v_sh := x.servicio_hospital_id;
    v_serv := x.servicio_id;
    v_dur := coalesce(d.duracion_min, x.duracion_min);
    v_estado := x.estado;
    if x.requiere_material then
      v_material := coalesce((select case when bool_and(m2.estado = 'confirmado') then 'confirmado' else 'sin_confirmar' end
                                from public.solicitudes_material m2
                                join public.programaciones_quirofano pq on pq.cirugia_otro_id = m2.cirugia_otro_id
                                 and pq.unidad_id = m2.unidad_id
                               where pq.id = x.programacion_id and m2.unidad_id = p_unidad and m2.anulada_en is null),
                             'sin_confirmar');
    end if;
  elsif p_ref_tipo = 'estancia' then
    select * into e from public.estancias y where y.id = p_ref_id and y.unidad_id = p_unidad;
    if e.id is null then
      return jsonb_build_object('existe', false);
    end if;
    v_serv := e.servicio_id;
    v_sh := (select h.id from public.servicios_hospital h
              where h.unidad_id = p_unidad and h.servicio_argus_id = e.servicio_id and h.quitado_en is null);
    v_dur := d.duracion_min;
    if exists (select from public.cirugias y where y.estancia_id = e.id and y.servicio_id = e.servicio_id
                                              and y.estado = 'programada') then
      v_estado := 'programada';
      v_vpo := true; v_vpa := true; v_labs := true;
    else
      v_estado := 'pendiente';
      j := app.protocolo_juicio(e, app.semaforo_prequirurgico(e));
      v_vpo := e.estado = 'listo_para_programar' and coalesce((j ->> 'listo')::boolean, false)
               and not (j ? 'sin_protocolo_completo') and not (j ? 'labs_alterados');
      v_vpa := v_vpo;
      v_labs := v_vpo;
      if not v_vpo then
        v_falta := v_falta || coalesce(array(select y ->> 'texto' from jsonb_array_elements(coalesce(j -> 'motivos', '[]')) y),
                                       '{}');
        if j ? 'sin_protocolo_completo' then
          v_falta := v_falta || 'Marcado «Sin protocolo completo» en Piso'::text;
        end if;
        if j ? 'labs_alterados' then
          v_falta := v_falta || 'Laboratorios alterados en Piso'::text;
        end if;
        if cardinality(v_falta) = 0 then
          v_falta := array['Protocolo de Piso incompleto'];
        end if;
      end if;
    end if;
    -- 1469: el material se decide por el pedido de la cirugía por la que se pregunta; por paciente, el de la que
    -- ya tiene programada. Lo que se agregue para la siguiente no es de ella.
    if c.id is null then
      select * into c from public.cirugias y
       where y.estancia_id = e.id and y.servicio_id = e.servicio_id and y.unidad_id = p_unidad and y.estado = 'programada'
       order by y.creado_en desc, y.id limit 1;
    end if;
    if c.estado in ('realizada', 'cancelada') then
      m := null;  -- Ya no hay nada que elegir para ella.
    else
      if c.id is not null then
        select y.estado::text into v_pedido from public.solicitudes_material y
         where y.servicio_id = c.servicio_id and y.unidad_id = p_unidad and y.cirugia_id = c.id and y.anulada_en is null;
        if v_pedido is null then
          -- El que la espera en Piso, todavía sin ligar.
          select (y.m).estado::text into v_pedido from app.material_destino(c.servicio_id, p_unidad, c.id, null) y;
        end if;
      end if;
      if v_pedido is not null then
        m := jsonb_build_object('requiere', true, 'solicitado', true, 'estado', v_pedido);
      else
        m := app.material_de_estancia(e);
        if c.id is not null and m ->> 'solicitud_id' is not null then
          -- Ese pedido es de otra cirugía del mismo paciente: no cuenta para esta.
          m := jsonb_build_object('requiere', c.requiere_material, 'solicitado', false);
        end if;
      end if;
    end if;
    if coalesce((m ->> 'requiere')::boolean, false) then
      if not coalesce((m ->> 'solicitado')::boolean, false) then
        v_falta := v_falta || 'Falta elegir el material'::text;
        v_vpo := false;
      end if;
      v_material := case when m ->> 'estado' = 'confirmado' then 'confirmado' else 'sin_confirmar' end;
    end if;
    return jsonb_build_object('existe', true, 'completo', cardinality(v_falta) = 0, 'falta', to_jsonb(v_falta),
                              'vpo', null, 'vpa', null, 'labs', null, 'editable', false,
                              'donadores', coalesce(d.donadores, 0), 'material', v_material,
                              'servicio_hospital_id', v_sh, 'servicio_id', v_serv, 'duracion_min', v_dur,
                              'estado', v_estado, 'datos_version', d.version);
  else
    -- Consulta externa: los tres puntos de la solicitud con las vigencias del servicio.
    if c.id is null then
      return jsonb_build_object('existe', false);
    end if;
    v_serv := c.servicio_id;
    v_sh := (select h.id from public.servicios_hospital h
              where h.unidad_id = p_unidad and h.servicio_argus_id = c.servicio_id and h.quitado_en is null);
    v_dur := d.duracion_min;
    v_estado := case when c.estado = 'en_cola' then 'pendiente' else c.estado::text end;
    select * into se from public.solicitudes_externa y
     where y.cirugia_id = c.id and y.servicio_id = c.servicio_id and y.retirada_en is null
     order by y.creado_en desc limit 1;
    select * into cfg from app.config_externa(c.servicio_id);
    v_vpo := se.vpo_fecha is not null and se.vpo_fecha <= v_hoy and app.vence_protocolo(se.vpo_fecha, cfg.vpo) > v_hoy;
    v_vpa := se.vpa_fecha is not null and se.vpa_fecha <= v_hoy and app.vence_protocolo(se.vpa_fecha, cfg.vpa) > v_hoy;
    v_labs := se.labs_fecha is not null and se.labs_fecha <= v_hoy
              and app.vence_protocolo(se.labs_fecha, cfg.laboratorios) > v_hoy;
    if c.requiere_material then
      v_material := coalesce((select case when m2.estado = 'confirmado' then 'confirmado' else 'sin_confirmar' end
                                from public.solicitudes_material m2
                               where m2.servicio_id = c.servicio_id and m2.cirugia_id = c.id and m2.anulada_en is null
                               limit 1), 'sin_confirmar');
      if not exists (select from public.solicitudes_material m2
                      where m2.servicio_id = c.servicio_id and m2.cirugia_id = c.id and m2.anulada_en is null) then
        v_falta := v_falta || 'Falta elegir el material'::text;
      end if;
    end if;
  end if;
  if not v_vpo then v_falta := array['Valoración preoperatoria'] || v_falta; end if;
  if not v_vpa then v_falta := v_falta || 'Valoración de anestesia'::text; end if;
  if not v_labs then v_falta := v_falta || 'Laboratorios'::text; end if;
  return jsonb_build_object('existe', true, 'completo', cardinality(v_falta) = 0, 'falta', to_jsonb(v_falta),
                            'vpo', v_vpo, 'vpa', v_vpa, 'labs', v_labs, 'editable', p_ref_tipo = 'pendiente',
                            'donadores', coalesce(d.donadores, 0), 'material', v_material,
                            'servicio_hospital_id', v_sh, 'servicio_id', v_serv, 'duracion_min', v_dur,
                            'estado', v_estado, 'datos_version', d.version);
end $function$;
revoke all on function app.mesa_protocolo(uuid, text, uuid) from public, anon, authenticated, service_role;

-- ── 2. Lo que falta, en texto ───────────────────────────────────────────────────────────────────
create or replace function app.mesa_texto_falta(p_inicio text, p_falta jsonb) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  with x as (
    select y.o, y.t, y.t ~* '^(le\s+)?faltan?\s+\S'
           or y.t in ('Valoración preoperatoria', 'Valoración de anestesia', 'Laboratorios', 'VPO', 'VPA') as falta
      from jsonb_array_elements_text(coalesce(p_falta, '[]'::jsonb)) with ordinality y (t, o))
  select concat_ws('. ',
    p_inicio || (select string_agg(regexp_replace(x.t, '^(le\s+)?faltan?\s+', '', 'i'), ', ' order by x.o) from x where x.falta),
    (select string_agg(x.t, '. ' order by x.o) from x where not x.falta))
$$;
revoke all on function app.mesa_texto_falta(text, jsonb) from public, anon, authenticated, service_role;

-- ── 3. Quién pregunta y qué dice ────────────────────────────────────────────────────────────────
-- Sobre lo vigente: solo cambia ese renglón; mismas firmas, códigos y pistas.
do $do$
declare
  x record;
  f regprocedure;
  def text;
begin
  for x in
    select * from (values
      ('mesa_cirugia_json_1155', $v$app.mesa_protocolo(p.unidad_id, r ->> 'tipo', (r ->> 'id')::uuid)$v$,
       $n$app.mesa_protocolo(p.unidad_id, case when c.id is not null then 'cirugia' else r ->> 'tipo' end,
                              coalesce(c.id, (r ->> 'id')::uuid))$n$),
      ('mesa_cirugia_json_1155',
       $v$('Ya no está lista: falta ' || (select string_agg(x, ', ') from jsonb_array_elements_text(pr -> 'falta') x))$v$,
       $n$('Ya no está lista: ' || app.mesa_texto_falta('falta ', pr -> 'falta'))$n$),
      ('fn_ms_programar',
       $v$'Protocolo incompleto: falta ' || (select string_agg(x, ', ') from jsonb_array_elements_text(pr -> 'falta') x)$v$,
       $n$'Protocolo incompleto: ' || app.mesa_texto_falta('falta ', pr -> 'falta')$n$),
      ('mesa_apartar_interno',
       $v$'Falta: %', (select string_agg(x, ', ') from jsonb_array_elements_text(pr -> 'falta') x)$v$,
       $n$'%', app.mesa_texto_falta('Falta: ', pr -> 'falta')$n$),
      ('fn_mesa_pedir_lugar',
       $v$'Falta: %', (select string_agg(x, ', ') from jsonb_array_elements_text(pr -> 'falta') x)$v$,
       $n$'%', app.mesa_texto_falta('Falta: ', pr -> 'falta')$n$)) y (nombre, viejo, nuevo)
  loop
    f := ('app.' || x.nombre)::regproc::regprocedure;
    def := pg_get_functiondef(f);
    if (length(def) - length(replace(def, x.viejo, ''))) / length(x.viejo) <> 1 then
      raise exception 'app.% cambió: revisa 1469', x.nombre;
    end if;
    execute replace(def, x.viejo, x.nuevo);
  end loop;
end $do$;
