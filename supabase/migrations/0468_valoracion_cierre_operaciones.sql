-- 0468 · Cierre del flujo de valoraciones: las operaciones (entregas 5 y 7; decisiones del 3 dic).
--
--  1. app.fn_decidir_no_candidato: «¿Qué se decide con este paciente?». Solo la jefatura.
--       se_va_sin_operarse   Cierra el protocolo con el candado existente (app.fn_se_va_sin_operarse,
--                            manejo conservador). Nota opcional («Se habló con la familia»).
--       otra_opinion         La valoración sigue viva con otro servicio que la da (VPO: Medicina
--                            interna o Cardiología; VPA: Anestesiología): vuelve a «Pedir valoración a …».
--       se_opera_con_riesgo  Nota obligatoria. La valoración se cierra «No apta; se opera por decisión
--                            de jefatura» y la cirugía entra como urgencia: sin valoración ni
--                            laboratorios (solo en este caso; app.urgencia_de, 0467). Programar nace
--                            listo con su leyenda. No toca Quirófano.
--  2. app.fn_decidir_no_se_pudo: «No se pudo: ecocardiograma. ¿Qué hacemos?» — pedirlo de otra forma
--     (nace «Otra unidad» con su 4-30-8), pedir la revaloración así (la 4-30-200 dice qué no se pudo)
--     o que decida el jefe (entonces solo él contesta).
--  3. app.fn_deshacer_decision: 10 minutos, quien decidió o el jefe. La pregunta vuelve a estar viva.
--  4. app.fn_pedir_revaloracion: «Pedir revaloración» a un toque (aviso de los 30 días o «cambió
--     algo»): la valoración no caduca ni bloquea; esto la reabre en «Solicitar revaloración a …».
--     Y app.fn_deshacer_pedir_revaloracion (10 min, sin solicitud impresa).
--  5. app.fn_ya_en_condiciones: «Ya está en condiciones de revalorar» desde «Actualizar hoy»: anota la
--     actualización del día y cumple los «Revisar si ya está en condiciones»; la valoración vuelve
--     sola a «Solicitar revaloración». Con app.fn_deshacer_en_condiciones.
--  6. app.fn_todavia_no_en_condiciones: en la revaloración, «Todavía no está en condiciones»
--     pregunta qué falta (queda registrado: quién, cuándo y «Aún no en condiciones») y la valoración
--     regresa a «en espera».
--  7. app.hilo_crear_pedidos acepta {que: "existente", pendiente}: lo mismo que ya pidió la otra
--     valoración (VPO/VPA) cuenta para las dos; no se duplica.
--  8. Se operó con la valoración abierta (urgencia sin valoración): al registrar la cirugía
--     realizada, las VPO/VPA abiertas se cierran «Se operó de urgencia sin valoración» (queda para
--     indicadores); lo que pidieron sigue como pendiente normal (ya no es «Para la VPO»), salvo
--     «Revisar si ya está en condiciones», que ya no aplica.
--
-- Todo con el servicio y la persona de la sesión (app.exigir_captura en la primera línea); los ids
-- que llegan se buscan solo dentro de ese servicio.

-- ── 7. Lo que pidió (también lo que ya pidió la otra valoración) ──────────────────
create or replace function app.hilo_crear_pedidos(
  e public.estancias, m public.pendientes, p_padre uuid, p_vuelta uuid, p_por text, p_pedidos jsonb
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  it jsonb;
  v_que text;
  v_txt text;
  v_tipo public.tipo_pendiente;
  v_desc text;
  v_datos jsonb;
  v_formato text;
  v_previo uuid;
  h public.pendientes;
  salida jsonb := '[]'::jsonb;
begin
  if p_pedidos is null or jsonb_typeof(p_pedidos) <> 'array' or jsonb_array_length(p_pedidos) > 12 then
    raise exception 'Lo que pidió llegó mal formado' using errcode = '22023';
  end if;
  for it in select x from jsonb_array_elements(p_pedidos) x loop
    if jsonb_typeof(it) <> 'object' then
      raise exception 'Lo que pidió llegó mal formado' using errcode = '22023';
    end if;
    v_que := it ->> 'que';
    if v_que = 'existente' then
      -- Ya abierto para la otra valoración (o para esta): cuelga el mismo, de este paciente.
      select x.* into h from public.pendientes x
       where x.id = case when (it ->> 'pendiente') ~* '^[0-9a-f-]{36}$' then (it ->> 'pendiente')::uuid end
         and x.estancia_id = e.id and x.servicio_id = e.servicio_id;
      if h.id is null or h.estado <> 'abierto' or h.tipo in ('vpo', 'vpa') then
        raise exception 'Ese pendiente ya no está abierto' using errcode = 'P0001';
      end if;
      insert into public.valoracion_pedidos
        (unidad_id, servicio_id, estancia_id, tipo, madre_id, padre_id, hijo_id, vuelta_id, pedido_por, creado_por)
      values (e.unidad_id, e.servicio_id, e.id, m.tipo::text::public.tipo_valoracion, m.id, p_padre, h.id, p_vuelta,
              p_por, app.personal_actual())
      on conflict do nothing;
      salida := salida || jsonb_build_object('id', h.id, 'tipo', h.tipo, 'descripcion', h.descripcion,
                                             'nuevo', false, 'compartido', true);
      continue;
    end if;
    v_txt := left(nullif(regexp_replace(trim(coalesce(it ->> 'texto', '')), '\s+', ' ', 'g'), ''), 200);
    v_datos := jsonb_build_object('para', m.tipo::text);
    v_desc := v_txt;
    if v_que in ('laboratorios', 'interconsulta', 'otra_unidad', 'indicaciones', 'otro')
       and v_txt is null then
      raise exception '%', case v_que when 'laboratorios' then 'Escribe qué laboratorios'
                                     when 'interconsulta' then 'Escribe a qué servicio'
                                     when 'otra_unidad' then 'Escribe qué se pide a otra unidad'
                                     when 'indicaciones' then 'Escribe qué indicaciones'
                                     else 'Escribe qué pidió' end
        using errcode = '22023';
    end if;
    case v_que
      when 'laboratorios' then v_tipo := 'lab_especial';
      when 'interconsulta' then v_tipo := 'interconsulta';
      when 'otra_unidad' then v_tipo := 'otra_unidad';
      when 'indicaciones' then
        v_tipo := 'otro';
        v_desc := left('Actualizar indicaciones: ' || v_txt, 300);
      when 'otro' then v_tipo := 'otro';
      when 'esperar' then
        v_tipo := 'en_condiciones';
        v_desc := 'Revisar si ya está en condiciones';
      when 'estudio' then
        case coalesce(it ->> 'estudio', 'especial')
          when 'eco' then
            v_tipo := 'estudio_gabinete';
            v_desc := 'Ecocardiograma';
            v_datos := v_datos || jsonb_build_object('formato', 'servicios', 'servicio', 'Electrodiagnóstico');
          when 'rx' then
            v_tipo := 'rx_control';
            v_desc := coalesce(v_txt, 'Radiografía');
          when 'especial' then
            if v_txt is null then
              raise exception 'Escribe qué estudio' using errcode = '22023';
            end if;
            v_formato := coalesce(it ->> 'formato', 'servicios');
            if v_formato not in ('servicios', 'referencia') then
              raise exception 'Elige con qué formato se pide el estudio' using errcode = '22023';
            end if;
            v_tipo := 'estudio_gabinete';
            v_datos := v_datos || jsonb_build_object('formato', v_formato);
          else
            raise exception 'No se entendió qué estudio' using errcode = '22023';
        end case;
      else
        raise exception 'No se entendió lo que pidió' using errcode = '22023';
    end case;
    if coalesce((it ->> 'valora')::boolean, false) then
      v_datos := v_datos || jsonb_build_object('valora', true);
    end if;
    select x.id into v_previo from public.pendientes x
     where x.estancia_id = e.id and x.tipo = v_tipo and x.estado = 'abierto'
       and coalesce(lower(trim(x.descripcion)), '') = coalesce(lower(trim(v_desc)), '')
     limit 1;
    h := app.crear_pendiente_manual(e.id, v_tipo, v_desc, v_datos);
    insert into public.valoracion_pedidos
      (unidad_id, servicio_id, estancia_id, tipo, madre_id, padre_id, hijo_id, vuelta_id, pedido_por, creado_por)
    values (e.unidad_id, e.servicio_id, e.id, m.tipo::text::public.tipo_valoracion, m.id, p_padre, h.id, p_vuelta,
            p_por, app.personal_actual())
    on conflict do nothing;
    salida := salida || jsonb_build_object('id', h.id, 'tipo', h.tipo, 'descripcion', h.descripcion,
                                           'nuevo', v_previo is null,
                                           'compartido', exists (select from public.valoracion_pedidos y
                                                                  where y.hijo_id = h.id and y.retirado_en is null
                                                                    and y.madre_id <> m.id));
    v_previo := null;
  end loop;
  return salida;
end $$;

-- La madre abierta de un pendiente, buscada en el servicio de la sesión y con la estancia tomada.
create or replace function app.hilo_tomar_madre(p_pendiente uuid, v_servicio uuid) returns public.pendientes
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare m public.pendientes;
begin
  select x.* into m from public.pendientes x where x.id = p_pendiente and x.servicio_id = v_servicio;
  if m.id is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  perform app.censo_tomar_estancia(m.estancia_id);
  select * into m from public.pendientes where id = m.id for update;
  if m.tipo not in ('vpo', 'vpa') then
    raise exception 'Ese pendiente no es una valoración' using errcode = '22023';
  end if;
  if m.estado <> 'abierto' then
    raise exception 'Esa valoración ya se cerró' using errcode = 'P0001';
  end if;
  return m;
end $$;

-- Lo que devuelven las decisiones.
create or replace function app.hilo_decision_respuesta(d public.valoracion_decisiones, p_extra jsonb) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'decision_id', d.id, 'sobre', d.sobre, 'decision', d.decision, 'a_jefatura', d.a_jefatura,
    'madre_id', d.madre_id, 'tipo', d.tipo,
    'fase', (select app.hilo_fase(x) from public.pendientes x
              where x.estancia_id = d.estancia_id and x.tipo::text = d.tipo::text and x.estado = 'abierto' limit 1),
    'estado', (select e.estado from public.estancias e where e.id = d.estancia_id)) || coalesce(p_extra, '{}'::jsonb)
$$;

-- ── 1. «No es candidato a cirugía»: decide la jefatura ──────────────────────────────
create or replace function app.fn_decidir_no_candidato(
  p_pendiente uuid, p_decision text, p_nota text default null, p_pasa_a text default null, p_clave uuid default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  m public.pendientes;
  u public.valoracion_vueltas;
  d public.valoracion_decisiones;
  v_tipo public.tipo_valoracion;
  v_nota text := nullif(trim(regexp_replace(coalesce(p_nota, ''), '\r\n?', E'\n', 'g')), '');
  v_pasa text := nullif(trim(coalesce(p_pasa_a, '')), '');
  v_norm text;
begin
  if not app.es_jefe() then
    raise exception 'Solo la jefatura decide si se opera a quien no es candidato' using errcode = '42501';
  end if;
  if p_clave is not null then
    select * into d from public.valoracion_decisiones x where x.servicio_id = v_servicio and x.clave_idempotencia = p_clave;
    if d.id is not null then
      if d.madre_id <> p_pendiente and not d.madre_id = any (app.hilo_linaje(p_pendiente)) then
        raise exception 'Clave de idempotencia ya usada' using errcode = '22023';
      end if;
      return app.hilo_decision_respuesta(d, jsonb_build_object('repetida', true));
    end if;
  end if;
  m := app.hilo_tomar_madre(p_pendiente, v_servicio);
  if p_decision is null or p_decision not in ('se_va_sin_operarse', 'otra_opinion', 'se_opera_con_riesgo') then
    raise exception 'Elige qué se decide' using errcode = '22023';
  end if;
  if app.hilo_fase(m) <> 'jefatura' then
    raise exception 'Esa valoración ya no espera la decisión de la jefatura' using errcode = 'P0001';
  end if;
  if length(v_nota) > 500 then
    raise exception 'La nota cabe en 500 letras' using errcode = '22023';
  end if;
  v_tipo := m.tipo::text::public.tipo_valoracion;
  u := app.hilo_vuelta_madre(m);
  d := app.hilo_decision_de(u.id);
  if d.id is null then
    insert into public.valoracion_decisiones
      (unidad_id, servicio_id, estancia_id, tipo, madre_id, sobre, vuelta_id, tras_orden, a_jefatura)
    values (m.unidad_id, m.servicio_id, m.estancia_id, v_tipo, m.id, 'no_candidato', u.id, u.orden, true)
    returning * into d;
  end if;
  if p_decision = 'otra_opinion' then
    v_norm := translate(lower(coalesce(v_pasa, '')), 'áéíóú', 'aeiou');
    v_pasa := case when v_tipo = 'vpa' then 'Anestesiología'
                   when v_norm like 'cardiolog%' then 'Cardiología'
                   when v_norm like '%interna%' then 'Medicina interna' end;
    if v_pasa is null then
      raise exception 'La valoración preoperatoria solo la dan Medicina interna o Cardiología' using errcode = '22023';
    end if;
  else
    v_pasa := null;
  end if;
  if p_decision = 'se_opera_con_riesgo' and v_nota is null then
    raise exception 'Escribe por qué se opera aceptando el riesgo' using errcode = '22023';
  end if;
  update public.valoracion_decisiones
     set decision = p_decision, nota = v_nota, pasa_a = v_pasa, decidida_en = now(),
         decidida_por = app.personal_actual(), clave_idempotencia = p_clave
   where id = d.id
  returning * into d;
  if p_decision = 'se_va_sin_operarse' then
    -- El candado de siempre: cierra el protocolo como «ya no aplica» y queda en evolución.
    perform app.fn_se_va_sin_operarse(m.estancia_id, 'manejo_conservador');
  elsif p_decision = 'se_opera_con_riesgo' then
    update public.pendientes
       set estado = 'cancelado', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'no_aplica',
           cierre_nota = left('No apta; se opera por decisión de jefatura: ' || v_nota, 300),
           datos = datos || jsonb_build_object('urgencia_jefatura', d.id)
     where id = m.id;
  end if;
  perform app.recalcular_estado(m.estancia_id);
  perform app.hilo_anotar_pelota(m.id);
  return app.hilo_decision_respuesta(d, jsonb_build_object('repetida', false));
end $$;

-- ── 2. «No se pudo: … ¿Qué hacemos?» ─────────────────────────────────────────────
create or replace function app.fn_decidir_no_se_pudo(p_pendiente uuid, p_decision text, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  m public.pendientes;
  e public.estancias;
  d public.valoracion_decisiones;
  h public.pendientes;
  pd public.valoracion_pedidos;
  v_hijos jsonb := '[]'::jsonb;
begin
  perform app.exigir_quien_completa();
  if p_clave is not null then
    select * into d from public.valoracion_decisiones x where x.servicio_id = v_servicio and x.clave_idempotencia = p_clave;
    if d.id is not null then
      return app.hilo_decision_respuesta(d, jsonb_build_object('repetida', true));
    end if;
  end if;
  m := app.hilo_tomar_madre(p_pendiente, v_servicio);
  select * into e from public.estancias where id = m.estancia_id;
  if p_decision is null or p_decision not in ('otra_forma', 'revalorar_asi', 'jefe') then
    raise exception 'Elige qué hacemos' using errcode = '22023';
  end if;
  d := app.hilo_no_se_pudo(m);
  if d.id is null then
    raise exception 'No hay nada que decidir: lo pedido ya está' using errcode = 'P0001';
  end if;
  select * into d from public.valoracion_decisiones where id = d.id for update;
  if d.a_jefatura and not app.es_jefe() then
    raise exception 'Se le pasó a la jefatura: lo decide el jefe' using errcode = '42501';
  end if;
  if p_decision = 'jefe' then
    if not d.a_jefatura then
      update public.valoracion_decisiones
         set a_jefatura = true, a_jefatura_en = now(), a_jefatura_por = app.personal_actual(),
             clave_idempotencia = p_clave
       where id = d.id
      returning * into d;
    end if;
  else
    if p_decision = 'otra_forma' then
      select * into h from public.pendientes where id = d.hijo_id;
      select * into pd from public.valoracion_pedidos x
       where x.hijo_id = h.id and x.madre_id = any (app.hilo_linaje(m.id))
       order by x.creado_en desc, x.id limit 1;
      v_hijos := app.hilo_crear_pedidos(e, m, coalesce(pd.padre_id, m.id), null, coalesce(pd.pedido_por, app.hilo_quien(m)),
                   jsonb_build_array(jsonb_build_object(
                     'que', 'otra_unidad',
                     'texto', coalesce(nullif(trim(h.descripcion), ''), initcap(replace(h.tipo::text, '_', ' '))))));
    end if;
    update public.valoracion_decisiones
       set decision = p_decision, decidida_en = now(), decidida_por = app.personal_actual(),
           clave_idempotencia = p_clave
     where id = d.id
    returning * into d;
  end if;
  perform app.recalcular_estado(m.estancia_id);
  perform app.hilo_anotar_pelota(m.id);
  return app.hilo_decision_respuesta(d, jsonb_build_object('repetida', false, 'hijos', v_hijos));
end $$;

-- ── 3. Deshacer una decisión ────────────────────────────────────────────────────
create or replace function app.fn_deshacer_decision(p_decision uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  d public.valoracion_decisiones;
  m public.pendientes;
  n public.pendientes;
  v_cuando timestamptz;
  v_quien uuid;
  r uuid;
begin
  select * into d from public.valoracion_decisiones x where x.id = p_decision and x.servicio_id = v_servicio;
  if d.id is null then
    raise exception 'Decisión no encontrada' using errcode = 'P0002';
  end if;
  perform app.censo_tomar_estancia(d.estancia_id);
  select * into d from public.valoracion_decisiones where id = d.id for update;
  if d.anulada_en is not null then
    return jsonb_build_object('repetida', true, 'decision_id', d.id);
  end if;
  v_cuando := coalesce(d.decidida_en, d.a_jefatura_en);
  v_quien := coalesce(d.decidida_por, d.a_jefatura_por);
  if v_cuando is null then
    raise exception 'No hay nada que deshacer' using errcode = 'P0001';
  end if;
  if v_quien is distinct from app.personal_actual() and not app.es_jefe() then
    raise exception 'Solo quien lo decidió (o el jefe) puede deshacerlo' using errcode = '42501';
  end if;
  if v_cuando < now() - interval '10 minutes' then
    raise exception 'Ya pasó el tiempo para deshacer' using errcode = 'P0001';
  end if;
  update public.valoracion_decisiones
     set anulada_en = now(), anulada_por = app.personal_actual(), anulada_motivo = 'Se deshizo'
   where id = d.id;
  -- La pregunta vuelve a estar viva (la de «no se pudo» sigue con la jefatura si se le había pasado
  -- y lo que se deshace es su decisión).
  insert into public.valoracion_decisiones
    (unidad_id, servicio_id, estancia_id, tipo, madre_id, sobre, vuelta_id, hijo_id, tras_orden, a_jefatura,
     a_jefatura_en, a_jefatura_por)
  values (d.unidad_id, d.servicio_id, d.estancia_id, d.tipo, d.madre_id, d.sobre, d.vuelta_id, d.hijo_id, d.tras_orden,
          d.sobre = 'no_candidato' or (d.a_jefatura and d.decision is not null),
          case when d.sobre = 'no_se_pudo' and d.a_jefatura and d.decision is not null then d.a_jefatura_en end,
          case when d.sobre = 'no_se_pudo' and d.a_jefatura and d.decision is not null then d.a_jefatura_por end);
  if d.decision = 'se_va_sin_operarse' then
    perform app.fn_deshacer_sin_operarse(d.estancia_id);
  elsif d.decision = 'se_opera_con_riesgo' then
    select * into m from public.pendientes where id = d.madre_id;
    insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, anterior_id, datos,
                                   creado_por)
    values (m.unidad_id, m.servicio_id, m.estancia_id, m.tipo, m.descripcion, 'cadena', m.id,
            (m.datos - 'urgencia_jefatura') || jsonb_build_object('reabre', 'urgencia_deshecha'), app.personal_actual())
    on conflict do nothing
    returning * into n;
  end if;
  perform app.recalcular_estado(d.estancia_id);
  for r in select x.id from public.pendientes x
            where x.estancia_id = d.estancia_id and x.tipo::text = d.tipo::text and x.estado = 'abierto' loop
    perform app.hilo_anotar_pelota(r);
  end loop;
  return jsonb_build_object('repetida', false, 'decision_id', d.id, 'decision', d.decision,
                            'estado', (select e.estado from public.estancias e where e.id = d.estancia_id));
end $$;

-- ── 4. «Pedir revaloración» a un toque ─────────────────────────────────────────────
create or replace function app.fn_pedir_revaloracion(
  p_estancia uuid, p_tipo public.tipo_valoracion, p_motivo text default null, p_clave uuid default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
  m public.pendientes;
  v jsonb;
  v_motivo text := left(nullif(regexp_replace(trim(coalesce(p_motivo, '')), '\s+', ' ', 'g'), ''), 300);
begin
  select * into e from public.estancias where id = p_estancia and servicio_id = v_servicio;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(e.id);
  if p_tipo is null then
    raise exception 'Elige qué valoración' using errcode = '22023';
  end if;
  if p_clave is not null then
    select * into m from public.pendientes x
     where x.servicio_id = v_servicio and x.estancia_id = e.id and x.tipo::text = p_tipo::text
       and x.datos #>> '{revaloracion,clave}' = p_clave::text;
    if m.id is not null then
      return jsonb_build_object('pendiente_id', m.id, 'tipo', p_tipo, 'fase', app.hilo_fase(m), 'repetida', true);
    end if;
  end if;
  if exists (select from public.pendientes x where x.estancia_id = e.id and x.tipo::text = p_tipo::text
                                              and x.estado = 'abierto') then
    raise exception 'La % ya está abierta', upper(p_tipo::text) using errcode = 'P0001';
  end if;
  v := app.censo_valoracion_vigente(e.id, p_tipo);
  if coalesce(v ->> 'resultado', '') not in ('apto', 'apto_con_recomendaciones') then
    raise exception 'Solo se pide revaloración de una valoración apta' using errcode = 'P0001';
  end if;
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, datos, creado_por)
  values (e.unidad_id, e.servicio_id, e.id, p_tipo::text::public.tipo_pendiente, 'manual',
          jsonb_build_object('revaloracion', jsonb_build_object(
            'motivo', v_motivo, 'valoracion_id', v ->> 'valoracion_id', 'fecha_previa', v ->> 'fecha',
            'resultado_previo', v ->> 'resultado', 'clave', p_clave)),
          app.personal_actual())
  returning * into m;
  perform app.recalcular_estado(e.id);
  perform app.hilo_anotar_pelota(m.id);
  return jsonb_build_object('pendiente_id', m.id, 'tipo', p_tipo, 'fase', app.hilo_fase(m), 'repetida', false);
end $$;

create or replace function app.fn_deshacer_pedir_revaloracion(p_pendiente uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  m public.pendientes;
begin
  select x.* into m from public.pendientes x where x.id = p_pendiente and x.servicio_id = v_servicio;
  if m.id is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  perform app.censo_tomar_estancia(m.estancia_id);
  select * into m from public.pendientes where id = m.id for update;
  if m.estado <> 'abierto' then
    return jsonb_build_object('repetida', true, 'pendiente_id', m.id);
  end if;
  if m.tipo not in ('vpo', 'vpa') or not m.datos ? 'revaloracion' then
    raise exception 'Ese pendiente no es una revaloración pedida' using errcode = '22023';
  end if;
  if m.creado_por is distinct from app.personal_actual() and not app.es_jefe() then
    raise exception 'Solo quien la pidió (o el jefe) puede deshacerla' using errcode = '42501';
  end if;
  if m.creado_en < now() - interval '10 minutes' or (app.solicitud_vigente(m.id)).id is not null then
    raise exception 'Ya no se deshace: pasó el tiempo o ya se pidió' using errcode = 'P0001';
  end if;
  update public.pendientes
     set estado = 'cancelado', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'anulado',
         cierre_nota = 'Se deshizo «Pedir revaloración»'
   where id = m.id;
  perform app.recalcular_estado(m.estancia_id);
  return jsonb_build_object('repetida', false, 'pendiente_id', m.id);
end $$;

-- ── 5. «Ya está en condiciones de revalorar» (Actualizar hoy) ───────────────────────
create or replace function app.fn_ya_en_condiciones(p_estancia uuid, p_nota text default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
  r jsonb;
  v_act uuid;
  n integer;
  x uuid;
begin
  perform app.exigir_quien_completa();
  select * into e from public.estancias where id = p_estancia and servicio_id = v_servicio;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(e.id);
  if p_clave is not null then
    select u.id into v_act from public.pendiente_actualizaciones u
     where u.servicio_id = v_servicio and u.clave_idempotencia = p_clave;
    if v_act is not null then
      return jsonb_build_object('actualizacion_id', v_act, 'cerrados', 0, 'repetida', true);
    end if;
  end if;
  if not exists (select from public.pendientes h
                   join public.valoracion_pedidos d on d.hijo_id = h.id and d.retirado_en is null
                   join public.pendientes m on m.id = d.madre_id and m.estado = 'abierto'
                  where h.estancia_id = e.id and h.servicio_id = v_servicio and h.tipo = 'en_condiciones'
                    and h.estado = 'abierto') then
    raise exception 'No hay nada que esperar del paciente' using errcode = 'P0001';
  end if;
  r := app.fn_actualizacion_diaria(e.id, 'mejoro',
                                   coalesce(nullif(trim(p_nota), ''), 'Ya está en condiciones de revalorar'), p_clave);
  v_act := (r #>> '{actualizacion,id}')::uuid;
  update public.pendientes h
     set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'hecho',
         cierre_nota = 'Ya está en condiciones de revalorar',
         datos = h.datos || jsonb_build_object('por_actualizacion', v_act)
   where h.estancia_id = e.id and h.servicio_id = v_servicio and h.tipo = 'en_condiciones' and h.estado = 'abierto'
     and exists (select from public.valoracion_pedidos d join public.pendientes m on m.id = d.madre_id
                  where d.hijo_id = h.id and d.retirado_en is null and m.estado = 'abierto');
  get diagnostics n = row_count;
  perform app.recalcular_estado(e.id);
  for x in select m.id from public.pendientes m
            where m.estancia_id = e.id and m.estado = 'abierto' and m.tipo in ('vpo', 'vpa') loop
    perform app.hilo_anotar_pelota(x);
  end loop;
  return jsonb_build_object('actualizacion_id', v_act, 'cerrados', n, 'repetida', false);
end $$;

create or replace function app.fn_deshacer_en_condiciones(p_actualizacion uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  r jsonb;
  h public.pendientes;
  n2 public.pendientes;
  pd public.valoracion_pedidos;
  v_estancia uuid;
  n integer := 0;
  x uuid;
begin
  select u.estancia_id into v_estancia from public.pendiente_actualizaciones u
   where u.id = p_actualizacion and u.servicio_id = v_servicio;
  if v_estancia is null then
    raise exception 'Actualización no encontrada' using errcode = 'P0002';
  end if;
  -- Quién y cuándo los revisa la anulación de siempre (10 min, quien la registró o el jefe).
  r := app.fn_anular_actualizacion(p_actualizacion);
  if (r ->> 'repetida')::boolean then
    return jsonb_build_object('repetida', true, 'reabiertos', 0);
  end if;
  for h in select * from public.pendientes x
            where x.estancia_id = v_estancia and x.servicio_id = v_servicio and x.tipo = 'en_condiciones'
              and x.estado = 'resuelto' and x.datos ->> 'por_actualizacion' = p_actualizacion::text
              and not exists (select from public.pendientes s where s.anterior_id = x.id) loop
    insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, anterior_id, datos,
                                   creado_por)
    values (h.unidad_id, h.servicio_id, h.estancia_id, h.tipo, h.descripcion, 'cadena', h.id,
            (h.datos - 'por_actualizacion') || jsonb_build_object('deshace', h.id), app.personal_actual())
    on conflict do nothing
    returning * into n2;
    continue when n2.id is null;
    n := n + 1;
    for pd in select * from public.valoracion_pedidos y where y.hijo_id = h.id and y.retirado_en is null loop
      update public.valoracion_pedidos set retirado_en = now(), retirado_por = app.personal_actual() where id = pd.id;
      insert into public.valoracion_pedidos
        (unidad_id, servicio_id, estancia_id, tipo, madre_id, padre_id, hijo_id, vuelta_id, pedido_por, creado_por)
      values (pd.unidad_id, pd.servicio_id, pd.estancia_id, pd.tipo, pd.madre_id, pd.padre_id, n2.id, pd.vuelta_id,
              pd.pedido_por, app.personal_actual())
      on conflict do nothing;
    end loop;
    n2 := null;
  end loop;
  perform app.recalcular_estado(v_estancia);
  for x in select m.id from public.pendientes m
            where m.estancia_id = v_estancia and m.estado = 'abierto' and m.tipo in ('vpo', 'vpa') loop
    perform app.hilo_anotar_pelota(x);
  end loop;
  return jsonb_build_object('repetida', false, 'reabiertos', n);
end $$;

-- ── 6. «Todavía no está en condiciones» en la revaloración: ¿qué falta? ─────────────
create or replace function app.fn_todavia_no_en_condiciones(p_pendiente uuid, p_pedidos jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  m public.pendientes;
  e public.estancias;
  v_hijos jsonb;
begin
  perform app.exigir_quien_completa();
  m := app.hilo_tomar_madre(p_pendiente, v_servicio);
  select * into e from public.estancias where id = m.estancia_id;
  if app.hilo_fase(m) not in ('revalorar', 'no_se_pudo') then
    raise exception 'Esto es para cuando ya toca pedir la revaloración' using errcode = 'P0001';
  end if;
  if p_pedidos is null or jsonb_typeof(p_pedidos) <> 'array' or jsonb_array_length(p_pedidos) = 0 then
    raise exception 'Marca qué falta' using errcode = '22023';
  end if;
  v_hijos := app.hilo_crear_pedidos(e, m, m.id, null, 'Aún no en condiciones', p_pedidos);
  perform app.recalcular_estado(e.id);
  perform app.hilo_anotar_pelota(m.id);
  return jsonb_build_object('hijos', v_hijos, 'fase', app.hilo_fase(m));
end $$;

-- ── 8. Se operó con la valoración abierta ────────────────────────────────────────
create or replace function app.valoracion_al_operarse() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.pendientes;
begin
  if new.estancia_id is null or new.estado <> 'realizada'
     or (tg_op = 'UPDATE' and old.estado = 'realizada') then
    return null;
  end if;
  for m in select x.* from public.pendientes x
            where x.estancia_id = new.estancia_id and x.servicio_id = new.servicio_id
              and x.tipo in ('vpo', 'vpa') and x.estado = 'abierto'
              for update loop
    update public.pendientes
       set estado = 'cancelado', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'no_aplica',
           cierre_nota = 'Se operó de urgencia sin valoración',
           datos = datos || jsonb_build_object('sin_valoracion', 'urgencia', 'cirugia_id', new.id)
     where id = m.id;
    -- «Revisar si ya está en condiciones» ya no aplica; lo demás que pidió sigue como pendiente normal.
    update public.pendientes h
       set estado = 'cancelado', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'no_aplica',
           cierre_nota = 'Ya se operó'
     where h.estado = 'abierto' and h.tipo = 'en_condiciones' and h.servicio_id = new.servicio_id
       and h.id in (select d.hijo_id from public.valoracion_pedidos d where d.madre_id = m.id and d.retirado_en is null)
       and not exists (select from public.valoracion_pedidos d join public.pendientes o on o.id = d.madre_id
                        where d.hijo_id = h.id and d.retirado_en is null and o.estado = 'abierto');
  end loop;
  return null;
end $$;
revoke all on function app.valoracion_al_operarse() from public, anon, authenticated, service_role;
create trigger valoracion_al_operarse after insert or update of estado on public.cirugias
  for each row execute function app.valoracion_al_operarse();

-- ── Privilegios ─────────────────────────────────────────────────────────────────
revoke all on function app.hilo_crear_pedidos(public.estancias, public.pendientes, uuid, uuid, text, jsonb)
  from public, anon, authenticated, service_role;
revoke all on function app.hilo_tomar_madre(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function app.hilo_decision_respuesta(public.valoracion_decisiones, jsonb)
  from public, anon, authenticated, service_role;
revoke all on function app.fn_decidir_no_candidato(uuid, text, text, text, uuid) from public, anon, service_role;
grant execute on function app.fn_decidir_no_candidato(uuid, text, text, text, uuid) to authenticated;
revoke all on function app.fn_decidir_no_se_pudo(uuid, text, uuid) from public, anon, service_role;
grant execute on function app.fn_decidir_no_se_pudo(uuid, text, uuid) to authenticated;
revoke all on function app.fn_deshacer_decision(uuid) from public, anon, service_role;
grant execute on function app.fn_deshacer_decision(uuid) to authenticated;
revoke all on function app.fn_pedir_revaloracion(uuid, public.tipo_valoracion, text, uuid) from public, anon, service_role;
grant execute on function app.fn_pedir_revaloracion(uuid, public.tipo_valoracion, text, uuid) to authenticated;
revoke all on function app.fn_deshacer_pedir_revaloracion(uuid) from public, anon, service_role;
grant execute on function app.fn_deshacer_pedir_revaloracion(uuid) to authenticated;
revoke all on function app.fn_ya_en_condiciones(uuid, text, uuid) from public, anon, service_role;
grant execute on function app.fn_ya_en_condiciones(uuid, text, uuid) to authenticated;
revoke all on function app.fn_deshacer_en_condiciones(uuid) from public, anon, service_role;
grant execute on function app.fn_deshacer_en_condiciones(uuid) to authenticated;
revoke all on function app.fn_todavia_no_en_condiciones(uuid, jsonb) from public, anon, service_role;
grant execute on function app.fn_todavia_no_en_condiciones(uuid, jsonb) to authenticated;
