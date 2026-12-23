-- 0953 · Quirófano, integración de la etapa 3 (I4): urgencias (Q3C) con el cierre (Q3B), y la
-- cancelación definitiva (decisión del jefe, 11-dic). Ninguna migración anterior se edita; cada
-- función se vuelve a crear completa (cuerpo de 0941 más lo marcado «0953»).
--
-- 1. Tope y guardia de la urgencia: Q3B los sacaba de `cirugias.solicitada_en` (provisional); ahora
--    salen de `cirugia_urgencias.entrada_en` y `cirugia_urgencias.guardia` (Q3C los guarda al
--    registrar; la guardia de 07:00 a 07:00 de la unidad). app.cirugia_tope_cierre,
--    app.quirofano_pendiente_sin_cierre (el pendiente prioritario va a la guardia en que ENTRÓ) y
--    app.sin_cierre_registrado (la lista del jefe) usan lo mismo.
--    La urgencia nace `programada` sin programación (Q3C): app.cirugia_abierta (0941) ya la acepta y
--    fn_cerrar_cirugia / fn_suspender no esperan día ni liberan programación.
-- 2. Cancelación DEFINITIVA (el jefe, 11-dic): «la cancelación no regresa a ninguna cola». Antes (0941)
--    la cancelada por causa del paciente volvía a la cola de Piso como «Detenido». Ahora, al cancelar:
--    la cirugía sale del tablero y no vuelve; el internado sale de «Programado»
--    (app.soltar_programado, Q2A) SIN detención, y queda como paciente sin cirugía pendiente con el
--    mecanismo que Piso ya tiene para eso: «Sin protocolo prequirúrgico» (app.fn_requiere_protocolo
--    con false, 0144): «En evolución», sus pendientes del protocolo cancelados de forma reabrible y
--    su «Programar» cerrado. Si después se decide operar, Piso lo reabre con «Requiere protocolo»
--    (el mismo fn_requiere_protocolo con true: los renglones vuelven con su nacimiento) o con
--    «Iniciar protocolo quirúrgico». El motivo visible del estado dice «Cirugía cancelada: <causa>».
--    La suspendida no cambia: por causa del paciente queda detenida; por causa ajena, lista.
--
-- Varias unidades: igual que antes; cada función de la sesión toma servicio y unidad de la sesión.

-- ── 1. Urgencias: tope y guardia de su entrada ──────────────────────────────────────────────────
-- La entrada de una urgencia (dentro de su servicio); null si no es urgencia.
create or replace function app.cirugia_urgencia_de(c public.cirugias) returns public.cirugia_urgencias
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select u.* from public.cirugia_urgencias u
   where u.cirugia_id = c.id and u.servicio_id = c.servicio_id and u.unidad_id = c.unidad_id
$$;
revoke all on function app.cirugia_urgencia_de(public.cirugias) from public, anon, authenticated, service_role;

-- El momento desde el que corre el tope de «sin cierre»: fin programado; en urgencia, su entrada.
create or replace function app.cirugia_tope_cierre(c public.cirugias) returns timestamptz
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((app.programacion_viva_de(c)).fin,
                  -- 0953: la entrada registrada de la urgencia (Q3C); solicitada_en solo de respaldo.
                  case when c.origen = 'urgencia'
                       then coalesce((app.cirugia_urgencia_de(c)).entrada_en, c.solicitada_en) end)
         + make_interval(hours => app.quirofano_sin_cierre_horas(c.servicio_id))
$$;
revoke all on function app.cirugia_tope_cierre(public.cirugias) from public, anon, authenticated, service_role;

create or replace function app.quirofano_pendiente_sin_cierre(p_cirugia uuid) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c public.cirugias;
  e public.estancias;
  u public.cirugia_urgencias;
  v_tope timestamptz;
  v_inicio timestamptz;
  v_dia date;
  v_pendiente uuid;
  v_jefe uuid;
  v_clave text;
begin
  select * into c from public.cirugias where id = p_cirugia;
  if c.id is null or not app.cirugia_abierta(c) then
    return null;
  end if;
  v_tope := app.cirugia_tope_cierre(c);
  if v_tope is null or v_tope > now() then
    return null;
  end if;
  select * into e from public.estancias x
   where x.id = c.estancia_id and x.servicio_id = c.servicio_id and x.egreso_en is null and x.invalidada_en is null;
  if e.id is null then
    return null;
  end if;
  v_clave := 'cierre_' || replace(c.id::text, '-', '');
  -- 0953: la urgencia cuenta en la guardia en que ENTRÓ (cirugia_urgencias.guardia, Q3C).
  u := app.cirugia_urgencia_de(c);
  v_inicio := coalesce((app.programacion_viva_de(c)).inicio, u.entrada_en, c.solicitada_en);
  v_dia := coalesce(u.guardia, app.dia_de_guardia_de(c.servicio_id, v_inicio));
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, regla_clave, datos)
  values (e.unidad_id, e.servicio_id, e.id, 'otro',
          'Cerrar la cirugía del ' || app.fecha_dia_mes(app.fecha_local(v_inicio, app.zona_horaria_unidad(c.unidad_id)))
            || ' (sin cierre registrado)',
          'regla', v_clave,
          jsonb_build_object('cirugia_id', c.id, 'guardia_dia', v_dia,
                             'guardia_id', (select g.guardia_id from app.guardia_del_dia(c.servicio_id, v_dia) g)))
  on conflict do nothing
  returning id into v_pendiente;
  if v_pendiente is null then
    select x.id into v_pendiente from public.pendientes x where x.estancia_id = e.id and x.regla_clave = v_clave;
    return v_pendiente;
  end if;
  -- Prioritario a nombre del jefe titular del servicio (si lo hay).
  select x.id into v_jefe from public.personal x
   where x.servicio_id = c.servicio_id and x.tipo = 'jefe' and x.activo
   order by x.creado_en, x.id limit 1;
  if v_jefe is not null then
    insert into public.pendiente_prioridades (unidad_id, servicio_id, pendiente_id, estancia_id, marcada_por, nota)
    values (e.unidad_id, e.servicio_id, v_pendiente, e.id, v_jefe, 'Sin cierre registrado: ciérrala con el QR o a mano')
    on conflict do nothing;
  end if;
  return v_pendiente;
end $$;
revoke all on function app.quirofano_pendiente_sin_cierre(uuid) from public, anon, authenticated, service_role;

-- La lista del jefe: programadas pasado su tope y urgencias pasado el suyo (con o sin estancia).
create or replace function app.sin_cierre_registrado() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.quirofano_exigir_servicio();
  v_unidad uuid := app.unidad_id();
begin
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
             'cirugia_id', c.id, 'origen', c.origen, 'paciente', pa.nombre_completo,
             'procedimiento', coalesce(nullif(btrim(c.procedimiento_planeado_texto), ''),
                                       (select x.descripcion from public.cat_cie9 x where x.codigo = c.procedimiento_planeado_cie9), ''),
             'sala', (select x.nombre from public.salas x where x.id = p.sala_id),
             -- 0953: la urgencia, con su entrada, su guardia y su folio (Q3C).
             'fecha', coalesce(p.fecha, u.guardia), 'inicio', coalesce(p.inicio, u.entrada_en, c.solicitada_en),
             'fin', p.fin, 'guardia', u.guardia, 'folio', u.folio_texto,
             'tope', app.cirugia_tope_cierre(c))
             order by app.cirugia_tope_cierre(c), c.id), '[]')
      from public.cirugias c
      join public.pacientes pa on pa.id = c.paciente_id
      left join public.programaciones_quirofano p
        on p.cirugia_id = c.id and p.servicio_id = c.servicio_id and p.liberada_en is null
      left join public.cirugia_urgencias u
        on u.cirugia_id = c.id and u.servicio_id = c.servicio_id and u.unidad_id = c.unidad_id
     where c.servicio_id = v_servicio and c.unidad_id = v_unidad
       and app.cirugia_abierta(c)
       and app.cirugia_tope_cierre(c) < now());
end $$;
revoke all on function app.sin_cierre_registrado() from public, anon, authenticated, service_role;
grant execute on function app.sin_cierre_registrado() to authenticated;

-- ── 2. Cancelación definitiva ───────────────────────────────────────────────────────────────────
-- El internado cuya cirugía se canceló: sin cirugía pendiente ni detención, con el mecanismo de Piso
-- «Sin protocolo prequirúrgico» (reabrible por Piso). Interna: la llama fn_suspender con la sesión.
create or replace function app.quirofano_soltar_cancelada(p_estancia uuid, p_servicio uuid, p_causa text)
returns public.estado_estancia
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias;
begin
  select * into e from public.estancias x
   where x.id = p_estancia and x.servicio_id = p_servicio and x.egreso_en is null and x.invalidada_en is null;
  if e.id is null then
    return null;
  end if;
  perform app.soltar_programado(e.id);
  -- Otra cirugía viva del mismo paciente (p. ej. una urgencia aparte): Piso sigue como está.
  if exists (select from public.cirugias c
              where c.estancia_id = e.id and c.servicio_id = p_servicio and c.estado in ('programada', 'en_cola')) then
    select * into e from public.estancias where id = e.id;
    return e.estado;
  end if;
  perform app.fn_requiere_protocolo(e.id, false);
  update public.estancias
     set estado = 'en_evolucion', estado_manual = true,
         estado_motivo = left('Cirugía cancelada: ' || app.causa_texto(p_causa), 200)
   where id = e.id and servicio_id = p_servicio
     and estado in ('recien_ingresado', 'listo_para_programar', 'en_evolucion')
     and (estado <> 'en_evolucion' or estado_motivo is not distinct from 'Manejo médico');
  return app.recalcular_estado(e.id);
end $$;
revoke all on function app.quirofano_soltar_cancelada(uuid, uuid, text) from public, anon, authenticated, service_role;

create or replace function app.fn_suspender(p_cirugia uuid, p_tipo text, p_causa text, p_detalle text default null,
                                            p_que_falta text default null, p_via text default 'mano',
                                            p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_quien uuid := app.personal_actual();
  c public.cirugias;
  p public.programaciones_quirofano;
  s public.cirugia_suspensiones;
  v_detalle text := nullif(btrim(coalesce(p_detalle, '')), '');
  v_falta text := nullif(btrim(coalesce(p_que_falta, '')), '');
  v_antes jsonb;
  v_estado_paciente public.estado_estancia;
begin
  if p_clave is not null then
    select * into s from public.cirugia_suspensiones x where x.servicio_id = v_servicio and x.clave_idempotencia = p_clave;
    if s.id is not null then
      return jsonb_build_object('suspension_id', s.id, 'cirugia_id', s.cirugia_id, 'tipo', s.tipo,
                                'causa', s.causa, 'causa_texto', app.causa_con_grupo(s.causa), 'repetido', true);
    end if;
  end if;
  if p_tipo is null or p_tipo not in ('suspendida', 'cancelada') then
    raise exception 'Di si se suspendió o se canceló' using errcode = '22023', hint = 'tipo';
  end if;
  if p_causa is null or not (p_causa = any (app.causas_de(p_tipo))) then
    raise exception 'Falta la causa (de la lista oficial)' using errcode = '22023', hint = 'causa';
  end if;
  if p_via is null or p_via not in ('qr', 'mano') then
    raise exception 'Vía no válida' using errcode = '22023';
  end if;
  if length(coalesce(v_detalle, '')) > 300 or length(coalesce(v_falta, '')) > 300 then
    raise exception 'La nota cabe en 300 letras' using errcode = '22023';
  end if;
  c := app.cirugia_para_cerrar(p_cirugia, v_servicio);
  p := app.programacion_viva_de(c);
  if p.id is not null then
    perform app.quirofano_candados(array[p.sala_id || '/' || p.fecha]);
    select * into p from public.programaciones_quirofano where id = p.id for update;
    v_antes := app.programacion_foto(p);
    update public.programaciones_quirofano
       set liberada_en = now(), liberada_motivo = p_tipo::public.fin_programacion
     where id = p.id
    returning * into p;
    insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues, motivo,
                                             lote, por)
    values (p.unidad_id, v_servicio, p.id, p_tipo, v_antes, null, left(app.causa_con_grupo(p_causa), 300),
            gen_random_uuid(), v_quien);
  end if;
  update public.cirugias
     set estado = p_tipo::public.estado_cirugia, programacion_actual_id = null,
         veces_suspendida = veces_suspendida + case when p_tipo = 'suspendida' then 1 else 0 end
   where id = c.id
  returning * into c;
  -- El material: confirmado para esa fecha vuelve a «Solicitado» (se reconfirma al reprogramar); en
  -- una cancelada, la solicitud se anula (nada se borra).
  if p_tipo = 'suspendida' then
    update public.solicitudes_material
       set estado = 'solicitado', confirmada_por = null, confirmada_en = null, confirmada_via = null,
           opcion_confirmada = null
     where servicio_id = v_servicio and cirugia_id = c.id and anulada_en is null and estado = 'confirmado';
  else
    update public.solicitudes_material set anulada_en = now()
     where servicio_id = v_servicio and cirugia_id = c.id and anulada_en is null;
  end if;
  insert into public.cirugia_suspensiones (unidad_id, servicio_id, cirugia_id, programacion_id, tipo, grupo, causa,
                                           detalle, que_falta, registrada_por, via, clave_idempotencia)
  values (c.unidad_id, v_servicio, c.id, p.id, p_tipo, app.causa_grupo(p_causa), p_causa, v_detalle, v_falta,
          v_quien, p_via, p_clave)
  returning * into s;
  perform app.consumir_tokens_cierre(c.id, v_servicio);
  perform app.quirofano_cumplir_pendiente_cierre(c, v_quien,
    'Registrada como ' || p_tipo || ' en Quirófano: ' || app.causa_con_grupo(p_causa));
  if c.estancia_id is not null then
    if p_tipo = 'suspendida' then
      -- Piso: sale de «Programado» a lo que diga su protocolo (y renace «Programar»). Si la causa es
      -- inherente al paciente, además queda DETENIDO (no listo) hasta rehacer lo que falte.
      v_estado_paciente := app.soltar_programado(c.estancia_id);
      if app.quirofano_detener_por_causa(c.estancia_id, v_servicio, p_tipo, p_causa, v_quien) is not null then
        select x.estado into v_estado_paciente from public.estancias x where x.id = c.estancia_id;
      end if;
    else
      -- 0953: cancelada = definitiva; no vuelve a ninguna cola ni queda detenido.
      v_estado_paciente := app.quirofano_soltar_cancelada(c.estancia_id, v_servicio, p_causa);
    end if;
  end if;
  return jsonb_build_object('suspension_id', s.id, 'cirugia_id', c.id, 'tipo', s.tipo, 'causa', s.causa,
                            'causa_texto', app.causa_con_grupo(s.causa), 'repetido', false,
                            'inherente', app.causa_inherente(s.causa), 'estado_paciente', v_estado_paciente);
end $$;
revoke all on function app.fn_suspender(uuid, text, text, text, text, text, uuid)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_suspender(uuid, text, text, text, text, text, uuid) to authenticated;
