-- 0593 · Capturar el resultado cierra el pendiente que se recaba, y nadie sale del censo con un
-- prioritario del jefe abierto (5 dic, noche; docs/especificacion/origen/hb-posquirurgica-y-prioritarios-al-egreso.md).
--
-- 1. Laboratorios. En staging, «Recabar Hb posquirúrgica» de un operado de urgencia sin registro (sin
--    fila en cirugias) no se cerraba nunca: la captura del piso no mandaba contexto, la base dedujo
--    «prequirúrgico» (no hay cirugía realizada de la estancia) y solo cierra hb_posquirurgica con
--    contexto posquirúrgico. La pantalla decía «Laboratorios guardados» en verde.
--    · app.censo_contexto_de_toma: sin cirugía realizada antes de la toma, la estancia que entró por
--      vía posquirúrgica cuenta como posquirúrgica; con contexto posquirúrgico y sin cirugía antes de
--      la toma (hora de toma anterior a la salida de quirófano), se liga a la última realizada.
--    · app.fn_capturar_bateria recibe p_pendiente (opcional): el pendiente que se está recabando. Se
--      busca en la estancia y el servicio de la sesión (nunca del cliente). Con hb_posquirurgica la
--      toma es posquirúrgica y la Hb cierra ESE pendiente; tomar_tsh lo cierra la TSH; actualizar_labs
--      y labs_tomados cualquier valor; labs_prequirurgicos, su regla de siempre (Hb, TP y plaquetas
--      vigentes). Devuelve `pendiente` {id, tipo, cerrado, falta[], ya} y `labs_abiertos` (los
--      pendientes de laboratorio que siguen abiertos, con lo que les falta): la pantalla lo dice.
--    · Reparación: hb_posquirurgica abiertos con una Hb capturada después de creados → resueltos.
--
-- 2. Prioritarios al egreso (Ángel: «no debería poderse sacar del censo si tiene un pendiente
--    prioritario»; «que bloquee alta y cambio de servicio, defunción no»).
--    · app.fn_egresar_censo: con un prioritario activo, todo egreso que no sea defunción se rechaza
--      (P0001, hint prioritario_abierto, detail con los pendientes). Defunción: sus prioritarios
--      dejan de estar activos (el pendiente se cancela «Al egreso: ya no aplica (defunción)», se
--      sueltan las tomas y se atiende el «no se pudo»); el jefe lo ve en «Mis prioritarios · hoy».
--      Ningún egreso deja pendientes sin decidir: si quedan abiertos tras aplicar lo decidido,
--      P0001 «Todavía tiene pendientes abiertos…» (hint pendientes_abiertos).
--    · app.fn_retirar_por_error: no se bloquea; cancela todos los pendientes abiertos («Registro
--      retirado por error», como «Ingreso anulado») y limpia los prioritarios igual que defunción.
--      app.fn_restituir_estancia los reabre.
--    · app.prioritarios_en: solo pacientes en el censo; «del día» trae el tipo de egreso.
--    · Reparación: pendientes abiertos de pacientes ya egresados → cancelados «Al egreso: sin
--      decidir», sus tomas sueltas y sus «no se pudo» atendidos.
--
-- Reglas de varias unidades: toda función toma el servicio de la sesión en su primera línea (o de la
-- estancia ya tomada con él); ningún id llega sin buscarse dentro de ese servicio; sin tablas nuevas.

-- ── 1. Laboratorios ────────────────────────────────────────────────────────────
-- Tipos que se cierran capturando laboratorios (el segundo tiempo «Capturar resultados»).
create or replace function app.tipos_que_cierra_la_bateria() returns public.tipo_pendiente[]
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select app.tipos_de_laboratorio_con_resultado() || 'labs_tomados'::public.tipo_pendiente
$$;

create or replace function app.censo_contexto_de_toma(
  e public.estancias, p_tomado_en timestamptz, p_contexto public.contexto_laboratorio, p_cirugia uuid,
  out contexto public.contexto_laboratorio, out cirugia_id uuid
)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  cirugia_id := p_cirugia;
  if cirugia_id is not null then
    if not exists (select from public.cirugias c where c.id = cirugia_id and c.estancia_id = e.id) then
      raise exception 'La cirugía no es de este internamiento' using errcode = '22023';
    end if;
  else
    select c.id into cirugia_id from public.cirugias c
     where c.estancia_id = e.id and c.estado = 'realizada'
       and coalesce(c.salida_quirofano, c.entrada_quirofano, c.cerrada_en) <= p_tomado_en
     order by coalesce(c.salida_quirofano, c.entrada_quirofano, c.cerrada_en) desc limit 1;
  end if;
  -- 0593: el operado de urgencia sin registro entra por vía posquirúrgica y no tiene cirugía.
  contexto := coalesce(p_contexto,
                       (case when cirugia_id is not null or e.via_ingreso = 'posquirurgico'
                             then 'posquirurgico' else 'prequirurgico' end)::public.contexto_laboratorio);
  if contexto = 'posquirurgico' and cirugia_id is null then
    -- Hora de toma anterior a la salida registrada: es de la última cirugía realizada.
    select c.id into cirugia_id from public.cirugias c
     where c.estancia_id = e.id and c.estado = 'realizada'
     order by coalesce(c.salida_quirofano, c.entrada_quirofano, c.cerrada_en) desc nulls last limit 1;
  end if;
  if contexto <> 'posquirurgico' and p_cirugia is null then
    cirugia_id := null;
  end if;
end $$;

-- Lo que le falta a un pendiente de laboratorio para cerrarse (vacío si nada). Lee lo vigente.
create or replace function app.lab_pendiente_falta(e public.estancias, p public.pendientes) returns text[]
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v jsonb;
  f text[] := '{}';
  k text;
begin
  if p.tipo = 'hb_posquirurgica' then
    return array['Hb'];
  elsif p.tipo = 'tomar_tsh' then
    return array['TSH'];
  elsif p.tipo = 'labs_prequirurgicos' then
    v := app.censo_labs_vigentes(e.id);
    foreach k in array array['hb', 'tp', 'plaquetas'] loop
      if jsonb_typeof(v -> k) is distinct from 'object' then
        f := f || case k when 'hb' then 'Hb' when 'tp' then 'TP' else 'plaquetas' end;
      end if;
    end loop;
    if cardinality(f) = 0 and jsonb_array_length(coalesce(app.vigencia_labs(e) -> 'vencidos', '[]')) > 0 then
      f := f || app.texto_labs_vencidos(app.vigencia_labs(e));
    end if;
    return f;
  end if;
  return array['un valor de Hb, TP, plaquetas, glucosa o TSH'];
end $$;

-- Los pendientes de laboratorio que siguen abiertos en la estancia, con lo que les falta.
create or replace function app.labs_abiertos(e public.estancias, p_sin uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'tipo', p.tipo, 'descripcion', p.descripcion,
                                               'falta', to_jsonb(app.lab_pendiente_falta(e, p)))
                            order by p.nacio_en, p.id), '[]'::jsonb)
    from public.pendientes p
   where p.estancia_id = e.id and p.servicio_id = e.servicio_id and p.estado = 'abierto'
     and p.tipo = any (app.tipos_que_cierra_la_bateria()) and p.id is distinct from p_sin
$$;

-- El estado del pendiente que se recababa, para la respuesta.
create or replace function app.lab_pendiente_respuesta(e public.estancias, p_pendiente uuid, p_ya jsonb)
returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare p public.pendientes;
begin
  if p_pendiente is null then
    return null;
  end if;
  select * into p from public.pendientes x
   where x.id = p_pendiente and x.servicio_id = e.servicio_id and x.estancia_id = e.id;
  return jsonb_build_object(
    'id', p.id, 'tipo', p.tipo, 'cerrado', p.estado <> 'abierto', 'ya', p_ya,
    'falta', case when p.estado = 'abierto' then to_jsonb(app.lab_pendiente_falta(e, p)) else '[]'::jsonb end);
end $$;

drop function app.fn_capturar_bateria(uuid, timestamptz, uuid, jsonb, jsonb, boolean, public.contexto_laboratorio, uuid);
create function app.fn_capturar_bateria(
  p_estancia uuid,
  p_tomado_en timestamptz,
  p_clave_idempotencia uuid,
  p_fijos jsonb default '{}'::jsonb,
  p_otros jsonb default '[]'::jsonb,
  p_con_hora boolean default false,
  p_contexto public.contexto_laboratorio default null,
  p_cirugia uuid default null,
  p_pendiente uuid default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  b public.baterias_laboratorio;
  f jsonb := coalesce(p_fijos, '{}'::jsonb);
  o jsonb := coalesce(p_otros, '[]'::jsonb);
  v_hb numeric;
  v_tp numeric;
  v_plt numeric;
  v_glu numeric;
  v_tsh numeric;
  r jsonb := null;
  x jsonb;
  v_nombre text;
  v_valor text;
  v_unidad text;
  v_vistos text[] := '{}';
  v_ids jsonb := '[]'::jsonb;
  lp public.laboratorios_personalizados;
  v_p public.pendientes;
  v_ya jsonb := null;
  v_contexto public.contexto_laboratorio := p_contexto;
  v_cierra boolean;
begin
  if p_clave_idempotencia is null then
    raise exception 'Falta la clave de la captura' using errcode = '22023';
  end if;
  -- El pendiente que se recaba: de esta estancia (y por ella, del servicio de la sesión).
  if p_pendiente is not null then
    select * into v_p from public.pendientes x
     where x.id = p_pendiente and x.servicio_id = e.servicio_id and x.estancia_id = e.id for update;
    if v_p.id is null then
      raise exception 'Pendiente no encontrado' using errcode = 'P0002';
    end if;
    if not (v_p.tipo = any (app.tipos_que_cierra_la_bateria())) then
      raise exception 'Ese pendiente no se cierra capturando laboratorios' using errcode = '22023';
    end if;
    if v_p.tipo = 'hb_posquirurgica' then
      v_contexto := coalesce(v_contexto, 'posquirurgico');
    end if;
  end if;
  select * into b from public.baterias_laboratorio where clave_idempotencia = p_clave_idempotencia;
  if found then
    if b.estancia_id <> e.id then
      raise exception 'Clave de idempotencia ya usada' using errcode = '22023';
    end if;
    return jsonb_build_object(
      'bateria_id', b.id, 'repetido', true, 'tomado_en', b.tomado_en, 'contexto', b.contexto,
      'cirugia_id', b.cirugia_id,
      'laboratorio_id', (select l.id from public.laboratorios l where l.bateria_id = b.id limit 1),
      'otros', (select coalesce(jsonb_agg(l.id order by l.secuencia), '[]'::jsonb)
                  from public.laboratorios_personalizados l where l.bateria_id = b.id),
      'alertas', '[]'::jsonb, 'estado', e.estado,
      'pendiente', app.lab_pendiente_respuesta(e, p_pendiente, null),
      'labs_abiertos', app.labs_abiertos(e, p_pendiente));
  end if;

  if jsonb_typeof(f) <> 'object' or jsonb_typeof(o) <> 'array' then
    raise exception 'Formato de la batería no reconocido' using errcode = '22023';
  end if;
  if exists (select from jsonb_object_keys(f) k where k not in ('hb', 'tp_seg', 'plaquetas', 'glucosa', 'tsh')) then
    raise exception 'Laboratorio fijo desconocido (hb, tp_seg, plaquetas, glucosa, tsh)' using errcode = '22023';
  end if;
  if exists (select from jsonb_each(f) k where jsonb_typeof(k.value) not in ('number', 'null')) then
    raise exception 'Los valores de los laboratorios fijos son números' using errcode = '22023';
  end if;
  v_hb := (f ->> 'hb')::numeric;
  v_tp := (f ->> 'tp_seg')::numeric;
  v_plt := (f ->> 'plaquetas')::numeric;
  v_glu := (f ->> 'glucosa')::numeric;
  v_tsh := (f ->> 'tsh')::numeric;
  if v_plt is not null and v_plt <> trunc(v_plt) then
    raise exception 'Las plaquetas van en número entero' using errcode = '22023';
  end if;
  if jsonb_array_length(o) > 30 then
    raise exception 'Una batería lleva hasta 30 laboratorios agregados' using errcode = '22023';
  end if;
  if coalesce(v_hb, v_tp, v_plt, v_glu, v_tsh) is null and jsonb_array_length(o) = 0 then
    raise exception 'Captura al menos un valor de laboratorio' using errcode = '22023';
  end if;

  -- Fecha primero (obligatoria, no futura, del internamiento), luego cada renglón agregado.
  perform app.censo_validar_toma(p_tomado_en, e.ingreso_en);
  for x in select value from jsonb_array_elements(o) loop
    if jsonb_typeof(x) <> 'object' then
      raise exception 'Formato de la batería no reconocido' using errcode = '22023';
    end if;
    v_nombre := app.texto_corto(x ->> 'nombre');
    v_valor := app.texto_corto(x ->> 'valor');
    v_unidad := app.texto_corto(x ->> 'unidad');
    perform app.lab_personalizado_validar(v_nombre, v_valor, v_unidad, p_tomado_en, e.ingreso_en);
    if lower(v_nombre) = any (v_vistos) then
      raise exception '% está dos veces en la misma toma', v_nombre using errcode = '22023';
    end if;
    v_vistos := v_vistos || lower(v_nombre);
  end loop;

  -- Ya lo cerró otra persona (0591): los valores sí se guardan (son del paciente) y se dice quién.
  if v_p.id is not null and v_p.estado <> 'abierto' and v_p.cerrado_por is distinct from app.personal_actual() then
    v_ya := jsonb_build_object('por', app.persona_breve(v_p.cerrado_por, e.servicio_id), 'en', v_p.cerrado_en,
                               'estado', v_p.estado);
  end if;

  b := app.censo_nueva_bateria(e, p_tomado_en, p_con_hora, v_contexto, p_cirugia, p_clave_idempotencia);
  if coalesce(v_hb, v_tp, v_plt, v_glu, v_tsh) is not null then
    r := app.censo_capturar_fijos(e, b, v_hb, v_tp, v_plt::integer, v_glu, v_tsh, null);
  end if;
  for x in select value from jsonb_array_elements(o) loop
    insert into public.laboratorios_personalizados
      (unidad_id, servicio_id, estancia_id, nombre, valor, unidad, tomado_en, capturado_por, capturado_sesion,
       bateria_id)
    values (e.unidad_id, e.servicio_id, e.id, app.texto_corto(x ->> 'nombre'), app.texto_corto(x ->> 'valor'),
            app.texto_corto(x ->> 'unidad'), b.tomado_en, app.personal_actual(), auth.uid(), b.id)
    returning * into lp;
    v_ids := v_ids || to_jsonb(lp.id);
  end loop;

  -- El pendiente que se recababa se cierra con lo suyo, aunque la regla por tipo no lo alcance.
  if v_p.id is not null then
    select * into v_p from public.pendientes where id = v_p.id;
    v_cierra := case v_p.tipo
      when 'hb_posquirurgica' then v_hb is not null
      when 'tomar_tsh' then v_tsh is not null
      when 'actualizar_labs' then true
      when 'labs_tomados' then true
      else false end;
    if v_p.estado = 'abierto' and v_cierra then
      update public.pendientes
         set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(),
             cierre_decision = 'hecho', cierre_nota = 'Resultados capturados'
       where id = v_p.id;
    end if;
  end if;

  perform app.recalcular_estado(e.id);
  select * into e from public.estancias where id = e.id;
  return jsonb_build_object(
    'bateria_id', b.id, 'repetido', false, 'tomado_en', b.tomado_en, 'contexto', b.contexto,
    'cirugia_id', b.cirugia_id, 'laboratorio_id', r ->> 'laboratorio_id', 'otros', v_ids,
    'alertas', coalesce(r -> 'alertas', '[]'::jsonb), 'estado', e.estado,
    'pendiente', app.lab_pendiente_respuesta(e, p_pendiente, v_ya),
    'labs_abiertos', app.labs_abiertos(e, p_pendiente));
end $$;

revoke all on function app.tipos_que_cierra_la_bateria() from public, anon, authenticated, service_role;
revoke all on function app.lab_pendiente_falta(public.estancias, public.pendientes)
  from public, anon, authenticated, service_role;
revoke all on function app.labs_abiertos(public.estancias, uuid) from public, anon, authenticated, service_role;
revoke all on function app.lab_pendiente_respuesta(public.estancias, uuid, jsonb)
  from public, anon, authenticated, service_role;
revoke all on function app.fn_capturar_bateria(uuid, timestamptz, uuid, jsonb, jsonb, boolean,
                                               public.contexto_laboratorio, uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_capturar_bateria(uuid, timestamptz, uuid, jsonb, jsonb, boolean,
                                                  public.contexto_laboratorio, uuid, uuid) to authenticated;

-- ── 2. Prioritarios al egreso ──────────────────────────────────────────────────
-- Texto corto de un pendiente para los mensajes de la base (las mismas etiquetas que la interfaz,
-- src/lib/dominio/censo/etiquetas.ts; la pantalla arma el suyo con el detalle).
create or replace function app.texto_breve_pendiente(p public.pendientes) returns text
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(nullif(trim(p.descripcion), ''), case p.tipo::text
    when 'labs_prequirurgicos' then 'Laboratorios prequirúrgicos'
    when 'labs_tomados' then 'Recabar laboratorios'
    when 'ecg' then 'Electrocardiograma'
    when 'rx_lesion' then 'Radiografía de la lesión'
    when 'rx_torax' then 'Tele de tórax'
    when 'vpo' then 'Valoración preoperatoria (VPO)'
    when 'vpa' then 'Valoración preanestésica (VPA)'
    when 'tomar_tsh' then 'Tomar TSH'
    when 'hb_posquirurgica' then 'Hb posquirúrgica'
    when 'rx_control' then 'Estudio de imagen'
    when 'actualizar_labs' then 'Actualizar laboratorios'
    when 'donadores' then 'Donadores de sangre'
    when 'transfundir' then 'Transfundir'
    when 'curacion' then 'Curación'
    when 'envio_tercer_nivel' then 'Traslado a otra unidad'
    when 'solicitar_ambulancia' then 'Solicitar ambulancia'
    when 'programar_cirugia' then 'Programar cirugía'
    when 'interconsulta' then 'Valoración o interconsulta'
    when 'otra_unidad' then 'Envío a otra unidad'
    when 'hoja_quirurgica' then 'Imprimir hoja quirúrgica'
    when 'consentimiento' then 'Consentimiento informado'
    when 'material_osteosintesis' then 'Pedir material de osteosíntesis'
    when 'lab_especial' then 'Laboratorio especial'
    when 'estudio_gabinete' then 'Estudio de gabinete'
    else initcap(replace(p.tipo::text, '_', ' ')) end)
$$;

-- Prioritarios activos de una estancia (0380: sin retirar y con el pendiente abierto).
create or replace function app.prioritarios_activos_de(e public.estancias) returns setof public.pendientes
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select x.* from public.pendiente_prioridades r
    join public.pendientes x on x.id = r.pendiente_id and x.servicio_id = r.servicio_id and x.estado = 'abierto'
   where r.servicio_id = e.servicio_id and r.estancia_id = e.id and r.retirada_en is null
   order by r.marcada_en, r.id
$$;

-- Los prioritarios de un paciente que sale sin poder resolverlos (defunción, retiro por error):
-- su pendiente se cancela con la nota dada, las tomas se sueltan y el «no se pudo» se atiende. La
-- prioridad no se «retira» (eso es del jefe): deja de estar activa porque su pendiente se cerró, y
-- el jefe la ve en «Mis prioritarios · hoy» con el tipo de egreso. Devuelve cuántos.
create or replace function app.cerrar_prioritarios_al_salir(e public.estancias, p_nota text) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_yo uuid := app.personal_actual();
  r record;
  n integer := 0;
begin
  for r in select pr.id as prioridad_id, pr.pendiente_id, pr.marcada_por
             from public.pendiente_prioridades pr
             join public.pendientes x on x.id = pr.pendiente_id and x.servicio_id = pr.servicio_id
                                     and x.estado = 'abierto'
            where pr.servicio_id = e.servicio_id and pr.estancia_id = e.id and pr.retirada_en is null
            for update of pr loop
    update public.pendientes
       set estado = 'cancelado', cerrado_en = now(), cerrado_por = v_yo, cierre_decision = 'no_aplica',
           cierre_nota = left(p_nota, 300)
     where id = r.pendiente_id and estado = 'abierto';
    update public.pendiente_tomas set soltada_en = now(), soltada_motivo = 'retirada'
     where servicio_id = e.servicio_id and pendiente_id = r.pendiente_id and soltada_en is null;
    update public.prioridad_no_se_pudo
       set atendido_en = now(), atendido_por = coalesce(v_yo, r.marcada_por), decision = 'quitar'
     where servicio_id = e.servicio_id and prioridad_id = r.prioridad_id and atendido_en is null;
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function app.fn_egresar_censo(
  p_estancia uuid,
  p_tipo public.tipo_egreso,
  p_medio public.medio_egreso default null,
  p_ambulancia text default null,
  p_pendientes text default null,
  p_decisiones jsonb default '[]',
  p_destino text default null,
  p_egreso_en timestamptz default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
  d record;
  n integer := 0;
  v_ambulancia text := coalesce(p_ambulancia, 'disponible');
  v_destino text := app.texto_destino(p_destino);
  v_prio jsonb;
  v_quedan jsonb;
  v_n integer;
begin
  if p_tipo is null then
    raise exception 'Falta el tipo de egreso' using errcode = '22023';
  end if;
  if p_tipo = 'registro_invalido' then
    raise exception 'Un registro inválido se retira o se anula, no se egresa' using errcode = '22023';
  end if;
  select * into e from public.estancias where id = p_estancia and servicio_id = v_servicio;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  if e.egreso_en is not null and e.egreso_tipo = p_tipo then
    return jsonb_build_object('estancia_id', e.id, 'egresado', true, 'repetido', true, 'estado', e.estado,
                              'pendientes_cerrados', 0, 'egreso_en', e.egreso_en,
                              'egreso_capturado_en', e.egreso_capturado_en);
  end if;
  if p_egreso_en is not null and p_egreso_en > now() then
    raise exception 'La hora del egreso no puede ser futura' using errcode = '22023';
  end if;
  if p_egreso_en is not null and p_egreso_en < now() - interval '72 hours' then
    raise exception 'La hora del egreso no puede ser de hace más de 72 horas' using errcode = '22023';
  end if;
  if p_egreso_en is not null and p_egreso_en < e.ingreso_en then
    raise exception 'La hora del egreso no puede ser anterior al ingreso' using errcode = '22023';
  end if;
  if p_tipo = 'defuncion' and p_medio is not null then
    raise exception 'El medio de egreso no aplica en defunción' using errcode = '22023';
  end if;
  if p_tipo = 'cambio_servicio' and p_medio is not null then
    raise exception 'El medio de egreso no aplica al cambio de servicio: sigue en el hospital' using errcode = '22023';
  end if;
  if p_tipo = 'cambio_servicio' and v_destino is null then
    raise exception 'Indica a qué servicio pasa' using errcode = '22023';
  end if;
  if p_tipo not in ('defuncion', 'cambio_servicio') and p_medio is null then
    raise exception 'Indica el medio de egreso (por sus medios o ambulancia)' using errcode = '22023';
  end if;
  if v_destino is not null and p_tipo not in ('traslado', 'cambio_servicio') then
    raise exception 'La unidad de destino solo aplica al traslado' using errcode = '22023';
  end if;
  if v_ambulancia not in ('disponible', 'solicitada', 'no_solicitada') then
    raise exception 'Ambulancia: disponible, solicitada o no_solicitada' using errcode = '22023';
  end if;
  if p_pendientes is not null and p_pendientes not in ('resueltos', 'no_aplican', 'uno_por_uno') then
    raise exception 'Pendientes: resueltos, no_aplican o uno_por_uno' using errcode = '22023';
  end if;
  e := app.censo_tomar_estancia(p_estancia);

  -- Necesita ambulancia y no está: alta demorada "Sin ambulancia", sin egresar.
  if p_medio = 'ambulancia' and v_ambulancia <> 'disponible' then
    if v_ambulancia = 'no_solicitada' then
      perform app.fn_crear_pendiente(e.id, 'solicitar_ambulancia');
    end if;
    if e.estado <> 'alta_demorada' then
      update public.estancias
         set estado = 'alta_demorada', estado_manual = true, estado_motivo = 'Sin ambulancia'
       where id = e.id returning * into e;
    end if;
    return jsonb_build_object('estancia_id', e.id, 'egresado', false, 'repetido', false, 'estado', e.estado,
                              'pendientes_cerrados', 0);
  end if;

  -- 0593 · Con un prioritario del jefe activo no sale del censo, salvo por defunción (Ángel, 5 dic).
  select jsonb_agg(jsonb_build_object('pendiente_id', x.id, 'tipo', x.tipo, 'texto', app.texto_breve_pendiente(x)))
    into v_prio from app.prioritarios_activos_de(e) x;
  if v_prio is not null and p_tipo <> 'defuncion' then
    raise exception 'No puede salir del censo: el jefe marcó como prioritario «%». Hay que resolverlo, o que el jefe le quite la prioridad.',
      (select string_agg(z ->> 'texto', '», «') from jsonb_array_elements(v_prio) z)
      using errcode = 'P0001', hint = 'prioritario_abierto', detail = jsonb_build_object('prioritarios', v_prio)::text;
  end if;
  if v_prio is not null then
    n := n + app.cerrar_prioritarios_al_salir(e, 'Al egreso: ya no aplica (defunción)');
  end if;

  if p_medio = 'ambulancia' then
    update public.pendientes
       set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'hecho',
           cierre_nota = 'Ambulancia disponible al egreso'
     where estancia_id = e.id and tipo = 'solicitar_ambulancia' and estado = 'abierto';
  end if;
  if p_pendientes in ('resueltos', 'no_aplican') then
    update public.pendientes
       set estado = case p_pendientes when 'resueltos' then 'resuelto' else 'cancelado' end::public.estado_pendiente,
           cerrado_en = now(), cerrado_por = app.personal_actual(),
           cierre_decision = case p_pendientes when 'resueltos' then 'hecho' else 'no_aplica' end::public.decision_pendiente,
           cierre_nota = 'Al egreso: ' || case p_pendientes when 'resueltos' then 'ya se resolvieron' else 'ya no aplican' end
     where estancia_id = e.id and estado = 'abierto';
    get diagnostics v_n = row_count;
    n := n + v_n;
  elsif p_pendientes = 'uno_por_uno' then
    if jsonb_typeof(coalesce(p_decisiones, '[]'::jsonb)) <> 'array' then
      raise exception 'Decisiones inválidas' using errcode = '22023';
    end if;
    for d in select (x ->> 'pendiente_id')::uuid as id, (x ->> 'decision')::public.decision_pendiente as decision
               from jsonb_array_elements(coalesce(p_decisiones, '[]'::jsonb)) x loop
      update public.pendientes
         set estado = case d.decision when 'no_aplica' then 'cancelado' else 'resuelto' end::public.estado_pendiente,
             cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = d.decision,
             cierre_nota = 'Al egreso: ' || case d.decision when 'hecho' then 'hecho' when 'no_aplica' then 'ya no aplica'
                                                            else 'se resuelve en consulta externa' end
       where id = d.id and estancia_id = e.id and estado = 'abierto';
      n := n + (case when found then 1 else 0 end);
    end loop;
  end if;

  -- 0593 · Ningún egreso deja pendientes sin decidir (p. ej. uno nuevo que la pantalla no conocía).
  select jsonb_agg(jsonb_build_object('pendiente_id', x.id, 'tipo', x.tipo, 'texto', app.texto_breve_pendiente(x))
                   order by x.nacio_en, x.id)
    into v_quedan
    from public.pendientes x where x.estancia_id = e.id and x.servicio_id = v_servicio and x.estado = 'abierto';
  if v_quedan is not null then
    raise exception 'Todavía tiene pendientes abiertos: %. Di qué pasa con cada uno antes de egresar.',
      (select string_agg(z ->> 'texto', ' · ') from jsonb_array_elements(v_quedan) z)
      using errcode = 'P0001', hint = 'pendientes_abiertos', detail = jsonb_build_object('pendientes', v_quedan)::text;
  end if;

  -- Como app.fn_egresar, con la hora declarada si la hay (la captura la sella el disparador).
  update public.estancias
     set egreso_en = coalesce(p_egreso_en, greatest(now(), e.ingreso_en)), egreso_tipo = p_tipo,
         egreso_medio = p_medio, egreso_destino = v_destino
   where id = e.id and servicio_id = v_servicio
  returning * into e;
  return jsonb_build_object('estancia_id', e.id, 'egresado', true, 'repetido', false, 'estado', e.estado,
                            'egreso_en', e.egreso_en, 'egreso_capturado_en', e.egreso_capturado_en,
                            'registrado_despues', e.egreso_registrado_despues,
                            'pendientes_cerrados', n, 'destino', e.egreso_destino);
end $$;

-- Retirar por error (solo el jefe): no se bloquea. Lo abierto se cancela como al anular el ingreso,
-- para que «Devolver al censo» lo reabra.
create or replace function app.fn_retirar_por_error(p_estancia uuid, p_motivo text)
returns public.estancias
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe retira a un paciente por error' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'Escribe por qué se registró por error' using errcode = '22023';
  end if;
  select * into e from public.estancias where id = p_estancia and servicio_id = v_servicio;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  if e.invalidada_tipo = 'error' then
    return e;
  end if;
  e := app.censo_tomar_estancia(p_estancia);
  perform app.cerrar_prioritarios_al_salir(e, 'Registro retirado por error');
  update public.pendientes
     set estado = 'cancelado', cerrado_en = now(), cerrado_por = app.personal_actual(),
         cierre_decision = 'no_aplica', cierre_nota = 'Registro retirado por error'
   where estancia_id = e.id and servicio_id = v_servicio and estado = 'abierto';
  update public.estancias
     set egreso_en = greatest(now(), ingreso_en), egreso_tipo = 'registro_invalido',
         invalidada_en = now(), invalidada_tipo = 'error',
         invalidada_motivo = left(trim(p_motivo), 300), invalidada_por = app.personal_actual()
   where id = e.id returning * into e;
  return e;
end $$;

-- «Devolver al censo»: reabre lo que canceló el anular o el retiro por error.
do $$
declare
  def text := pg_get_functiondef('app.fn_restituir_estancia(uuid, text)'::regprocedure);
  nueva text;
begin
  nueva := replace(def, $v$x.cierre_nota = 'Ingreso anulado'$v$,
                   $v$x.cierre_nota in ('Ingreso anulado', 'Registro retirado por error')$v$);
  if nueva = def then
    raise exception 'app.fn_restituir_estancia cambió: revisa qué reabre';
  end if;
  execute nueva;
end $$;

-- Lo que «Devolver al censo» reabre (fila nueva en cadena, datos.reabre) lleva su prioridad, como
-- lo que reabre deshacer (datos.deshace, 0380): el prioritario vuelve a la banda.
do $$
declare
  def text := pg_get_functiondef('app.prioridad_sigue_al_reabierto()'::regprocedure);
  nueva text;
begin
  nueva := replace(def, $v$not (new.datos ? 'deshace')$v$,
                   $v$not (new.datos ? 'deshace' or new.datos ->> 'reabre' = 'ingreso_restituido')$v$);
  if nueva = def then
    raise exception 'app.prioridad_sigue_al_reabierto cambió: revisa qué reabre';
  end if;
  execute nueva;
end $$;

-- Anular el ingreso (sus primeros minutos): como el retiro por error, sus prioritarios se limpian.
do $$
declare
  def text := pg_get_functiondef('app.fn_anular_ingreso(uuid, text)'::regprocedure);
  ancla text := $v$  update public.pendientes
     set estado = 'cancelado', cerrado_en = now(), cerrado_por = app.personal_actual(),
         cierre_decision = 'no_aplica', cierre_nota = 'Ingreso anulado'$v$;
begin
  if position(ancla in def) = 0 then
    raise exception 'app.fn_anular_ingreso cambió: revisa cómo cancela los pendientes';
  end if;
  execute replace(def, ancla, $v$  perform app.cerrar_prioritarios_al_salir(e, 'Ingreso anulado');
$v$ || ancla);
end $$;

-- La banda de prioritarios: solo pacientes en el censo; «del día» con el tipo de egreso.
do $$
declare
  def text := pg_get_functiondef('app.prioritarios_en(timestamptz, boolean)'::regprocedure);
  nueva text;
begin
  nueva := replace(def,
    $v$x.estado = 'abierto'
      join public.estancias e on e.id = pr.estancia_id and e.servicio_id = v_servicio$v$,
    $v$x.estado = 'abierto'
      join public.estancias e on e.id = pr.estancia_id and e.servicio_id = v_servicio and e.egreso_en is null$v$);
  nueva := replace(nueva, $v$'estado', x.estado, 'egreso', e.egreso_en is not null,$v$,
                   $v$'estado', x.estado, 'egreso', e.egreso_en is not null, 'egreso_tipo', e.egreso_tipo,$v$);
  if position('e.egreso_en is null' in nueva) = 0 or position('''egreso_tipo''' in nueva) = 0 then
    raise exception 'app.prioritarios_en cambió: revisa el filtro de egresados';
  end if;
  execute nueva;
end $$;

revoke all on function app.texto_breve_pendiente(public.pendientes) from public, anon, authenticated, service_role;
revoke all on function app.prioritarios_activos_de(public.estancias) from public, anon, authenticated, service_role;
revoke all on function app.cerrar_prioritarios_al_salir(public.estancias, text)
  from public, anon, authenticated, service_role;

-- ── 3. Reparación de datos ─────────────────────────────────────────────────────
-- Sin sesión (migración): cerrado_por queda vacío, como lo que cierra el sistema.
-- a) Hb posquirúrgica con su Hb ya capturada después de creada.
update public.pendientes p
   set estado = 'resuelto', cerrado_en = now(), cierre_decision = 'hecho',
       cierre_nota = 'Resultados capturados (corrección del 5 dic)'
 where p.tipo = 'hb_posquirurgica' and p.estado = 'abierto'
   and exists (select from public.laboratorios l
                where l.estancia_id = p.estancia_id and l.servicio_id = p.servicio_id
                  and l.hb is not null and l.anulado_en is null and l.creado_en >= p.creado_en);

-- b) Pacientes ya egresados: sus prioritarios dejan de estar activos y nada queda abierto.
update public.pendiente_tomas t
   set soltada_en = now(), soltada_motivo = 'retirada'
  from public.estancias e
 where e.id = t.estancia_id and e.servicio_id = t.servicio_id and e.egreso_en is not null
   and t.soltada_en is null;
update public.prioridad_no_se_pudo n
   set atendido_en = now(), atendido_por = r.marcada_por, decision = 'quitar'
  from public.pendiente_prioridades r
  join public.estancias e on e.id = r.estancia_id and e.servicio_id = r.servicio_id
 where r.id = n.prioridad_id and r.servicio_id = n.servicio_id and e.egreso_en is not null
   and n.atendido_en is null;
update public.pendientes p
   set estado = 'cancelado', cerrado_en = now(), cierre_decision = 'no_aplica',
       cierre_nota = 'Al egreso: sin decidir'
  from public.estancias e
 where e.id = p.estancia_id and e.servicio_id = p.servicio_id and e.egreso_en is not null
   and p.estado = 'abierto';
