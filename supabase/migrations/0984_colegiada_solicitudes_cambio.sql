-- 0984 · Quirófano, etapa 4 (Q4B): cambios después del cierre de la colegiada
-- (docs/especificacion/quirofano-colegiada.md §5.1; origen/colegiada.md §10 «Cambios después del
-- cierre»).
--
--  · app.fn_solicitar_cambio: en una sala colegiada ya autorizada, el servicio pide «mover»,
--    «cancelar» o «agregar en un hueco libre», con motivo. Lo piden el jefe o su suplente (de su
--    servicio de Argus) y el médico de la colegiada (de su servicio del hospital); el moderador no
--    pide: cambia directo, con motivo (0982). La sala propia no pasa por aquí (§3).
--  · app.fn_resolver_cambio: al moderador le llega para aprobar o rechazar con un toque; el rechazo
--    lleva motivo de un toque (sin hueco, afecta a otro servicio, falta material, otro). Aprobar hace
--    el cambio con las mismas reglas del tablero (nada se encima: si ya no cabe, no se aprueba y se
--    dice por qué); todo queda «cambio posterior» y se avisa a quien lo pidió. El anexo al acta lo
--    arma Q4C con programacion_cambios.tras_cierre_colegiada y estas solicitudes.
--
-- «Agregar» trae la cirugía del formulario corto (servicios sin Piso) o, para un servicio de Argus,
-- la cirugía de su cola de consulta externa (cirugia_id) con su duración.
--
-- Varias unidades: la unidad, el servicio y la persona salen de la sesión en la primera línea; todo
-- id se busca dentro de esa unidad (uno de la vecina = no existe).

-- Programa una cirugía de Argus de consulta externa en un lugar ya revisado, a nombre del moderador
-- (aprobar «agregar»). Interna.
create or replace function app.colegiada_programar_cirugia(p_unidad uuid, p_cirugia uuid, p_sala uuid,
                                                           p_inicio timestamptz, p_duracion_min integer,
                                                           p_quien uuid, p_motivo text)
returns public.programaciones_quirofano
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c public.cirugias;
  v_sh uuid;
  v_lugar jsonb;
  v_fin timestamptz := p_inicio + make_interval(mins => p_duracion_min);
  p public.programaciones_quirofano;
begin
  select * into c from public.cirugias x where x.id = p_cirugia and x.unidad_id = p_unidad for update;
  if c.id is null then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  if c.estado <> 'en_cola' or c.estancia_id is not null then
    raise exception 'Esa cirugía ya tiene fecha o ya no está en la cola' using errcode = 'P0001', hint = 'estado';
  end if;
  select h.id into v_sh from public.servicios_hospital h
   where h.unidad_id = p_unidad and h.servicio_argus_id = c.servicio_id and h.quitado_en is null and h.opera;
  if v_sh is null then
    raise exception 'Ese servicio no está en el quirófano del hospital' using errcode = 'P0001';
  end if;
  v_lugar := app.colegiada_lugar(p_unidad, p_sala, p_inicio, v_sh, false, true, p_motivo);
  perform app.quirofano_candados(array[p_sala || '/' || (v_lugar ->> 'fecha')]);
  if not app.quirofano_libre(p_sala, p_inicio, v_fin, null) then
    raise exception 'No alcanza el tiempo quirúrgico para esta cirugía' using errcode = 'P0001', hint = 'no_alcanza';
  end if;
  begin
    insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno,
                                                 inicio, fin, cirugia_id, estado, ciclo_id, programada_por)
    values (p_unidad, c.servicio_id, v_sh, p_sala, (v_lugar ->> 'fecha')::date,
            (v_lugar ->> 'turno')::public.turno_quirurgico, p_inicio, v_fin, c.id,
            (v_lugar ->> 'estado')::public.estado_programacion, (v_lugar ->> 'ciclo_id')::uuid, p_quien)
    returning * into p;
  exception when exclusion_violation then
    raise exception 'Ese horario se acaba de ocupar' using errcode = 'P0001', hint = 'ocupado';
  end;
  update public.cirugias set estado = 'programada', programacion_actual_id = p.id where id = c.id;
  insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues,
                                           tras_cierre_colegiada, motivo, lote, por)
  values (p_unidad, c.servicio_id, p.id, 'programada', null, app.programacion_foto(p),
          coalesce((v_lugar ->> 'tras_cierre')::boolean, false), left(p_motivo, 300), gen_random_uuid(), p_quien);
  return p;
end $$;
revoke all on function app.colegiada_programar_cirugia(uuid, uuid, uuid, timestamptz, integer, uuid, text)
  from public, anon, authenticated, service_role;

-- Aviso a quien pidió el cambio (su bandeja). Interna.
create or replace function app.colegiada_avisar_solicitante(s public.colegiada_solicitudes_cambio, p_titulo text,
                                                            p_cuerpo text)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into public.notificaciones (unidad_id, servicio_id, destinatario_id, tipo, severidad, titulo, cuerpo,
                                     recurso_tipo, recurso_id, clave_dedupe)
  select s.unidad_id, x.servicio_id, x.id, 'colegiada_solicitud', 'info', left(p_titulo, 200), left(p_cuerpo, 2000),
         'colegiada_solicitud', s.id, 'colegiada_solicitud:' || s.id || ':' || s.estado
    from public.personal x where x.id = s.solicitada_por and x.unidad_id = s.unidad_id
  on conflict (servicio_id, clave_dedupe) do nothing;
end $$;
revoke all on function app.colegiada_avisar_solicitante(public.colegiada_solicitudes_cambio, text, text)
  from public, anon, authenticated, service_role;

-- ── 1. Solicitar ───────────────────────────────────────────────────────────────
-- p_tipo: 'mover' (p_programacion; p_propuesta {sala_id, inicio}), 'cancelar' (p_programacion) o
-- 'agregar' (p_propuesta {sala_id, inicio, cirugia {formulario corto}} o {sala_id, inicio,
-- cirugia_id, duracion_min} para un servicio de Argus).   → {id, version, repetido}
create or replace function app.fn_solicitar_cambio(p_tipo text, p_programacion uuid, p_propuesta jsonb, p_motivo text,
                                                   p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  ses record;
  s public.colegiada_solicitudes_cambio;
  p public.programaciones_quirofano;
  v_regla jsonb;
  v_fecha date;
  v_sala uuid;
  v_inicio timestamptz;
  v_prop jsonb := coalesce(p_propuesta, '{}'::jsonb);
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_ciclo uuid;
  c public.cirugias;
  v_duracion integer;
  u record;
begin
  select * into ses from app.colegiada_sesion();
  perform app.colegiada_exigir(ses.unidad);
  if ses.moderador then
    raise exception 'Como moderador, haz el cambio directo (con su motivo)' using errcode = 'P0001', hint = 'moderador';
  end if;
  if ses.servicio_hospital is null then
    raise exception 'Solo los servicios que operan piden cambios' using errcode = '42501';
  end if;
  if p_clave is not null then
    select * into s from public.colegiada_solicitudes_cambio x where x.unidad_id = ses.unidad and x.clave_idempotencia = p_clave;
    if s.id is not null then
      return jsonb_build_object('id', s.id, 'version', s.version, 'repetido', true);
    end if;
  end if;
  if p_tipo is null or p_tipo not in ('mover', 'cancelar', 'agregar') then
    raise exception 'Elige qué cambio pides' using errcode = '22023';
  end if;
  if v_motivo is null or length(v_motivo) > 300 then
    raise exception 'Escribe el motivo del cambio' using errcode = '22023', hint = 'motivo';
  end if;
  if jsonb_typeof(v_prop) <> 'object' then
    raise exception 'Revisa los datos del cambio' using errcode = '22023';
  end if;
  if p_tipo in ('mover', 'agregar') then
    begin
      v_sala := (v_prop ->> 'sala_id')::uuid;
      v_inicio := (v_prop ->> 'inicio')::timestamptz;
    exception when others then
      raise exception 'Elige el lugar' using errcode = '22023';
    end;
    if v_sala is null or v_inicio is null
       or not exists (select from public.salas x where x.id = v_sala and x.unidad_id = ses.unidad and x.quitada_en is null) then
      raise exception 'Elige el lugar' using errcode = '22023';
    end if;
    select * into u from app.quirofano_ubicar(ses.unidad, v_inicio);
    if u.fecha <= app.hoy_de_la_unidad(ses.unidad) then
      raise exception 'Elige un lugar de mañana en adelante' using errcode = '22023';
    end if;
  end if;
  if p_tipo in ('mover', 'cancelar') then
    p := app.colegiada_tomar(ses.unidad, p_programacion, null, false, ses.servicio_hospital, ses.servicio_argus);
    if not app.colegiada_tras_cierre(p) then
      raise exception 'Esa cirugía no está en una colegiada cerrada: muévela tú en la carga o pídelo en la junta'
        using errcode = 'P0001', hint = 'fase';
    end if;
    if p.fecha <= app.hoy_de_la_unidad(ses.unidad) then
      raise exception 'Solo se piden cambios de mañana en adelante' using errcode = 'P0001', hint = 'hoy';
    end if;
    v_fecha := p.fecha;
    if p_tipo = 'mover' then
      v_prop := jsonb_build_object('sala_id', v_sala, 'inicio', v_inicio, 'fin', v_inicio + (p.fin - p.inicio));
    else
      v_prop := '{}'::jsonb;
    end if;
  else
    v_fecha := u.fecha;
    if v_prop ? 'cirugia_id' then
      -- Un servicio de Argus: una cirugía de su cola de consulta externa.
      begin
        v_duracion := (v_prop ->> 'duracion_min')::integer;
        select * into c from public.cirugias x
         where x.id = (v_prop ->> 'cirugia_id')::uuid and x.unidad_id = ses.unidad and x.servicio_id = ses.servicio_argus;
      exception when others then
        raise exception 'Revisa los datos del cambio' using errcode = '22023';
      end;
      if c.id is null or c.estado <> 'en_cola' or c.estancia_id is not null then
        raise exception 'Cirugía no encontrada' using errcode = 'P0002';
      end if;
      if v_duracion is null or v_duracion < 10 or v_duracion > 960 then
        raise exception 'Pon la duración de la cirugía (de 10 minutos a 16 horas)' using errcode = '22023', hint = 'duracion';
      end if;
      v_prop := jsonb_build_object('sala_id', v_sala, 'inicio', v_inicio, 'cirugia_id', c.id, 'duracion_min', v_duracion,
                                   'fin', v_inicio + make_interval(mins => v_duracion));
    else
      if ses.servicio_argus is not null then
        raise exception 'Agrega a un paciente de tu cola de consulta externa' using errcode = '22023';
      end if;
      v_prop := jsonb_build_object('sala_id', v_sala, 'inicio', v_inicio,
                                   'cirugia', app.colegiada_cirugia_corta(v_prop -> 'cirugia'));
      v_prop := v_prop || jsonb_build_object('fin', v_inicio + make_interval(mins => (v_prop -> 'cirugia' ->> 'duracion_min')::integer));
    end if;
  end if;
  -- El ciclo cerrado que reparte esa fecha.
  v_regla := app.colegiada_regla_carga(ses.unidad, v_fecha, false);
  v_ciclo := (v_regla ->> 'ciclo_id')::uuid;
  if v_regla ->> 'fase' <> 'cerrada' or v_ciclo is null then
    raise exception 'Ese día no está en una colegiada cerrada: cárgalo en la carga o pídelo en la junta'
      using errcode = 'P0001', hint = 'fase';
  end if;
  begin
    insert into public.colegiada_solicitudes_cambio (unidad_id, servicio_id, ciclo_id, tipo, programacion_id,
                                                     servicio_hospital_id, propuesta, motivo, solicitada_por,
                                                     clave_idempotencia)
    values (ses.unidad, ses.anfitrion, v_ciclo, p_tipo, p.id, ses.servicio_hospital, v_prop, v_motivo,
            ses.personal_id, p_clave)
    returning * into s;
  exception when unique_violation then
    raise exception 'Esa cirugía ya tiene una solicitud por resolver' using errcode = 'P0001', hint = 'repetida';
  end;
  return jsonb_build_object('id', s.id, 'version', s.version, 'repetido', false);
end $$;
revoke all on function app.fn_solicitar_cambio(text, uuid, jsonb, text, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_solicitar_cambio(text, uuid, jsonb, text, uuid) to authenticated;

-- ── 2. Resolver (el moderador) ─────────────────────────────────────────────────
-- p_aprobar true: hace el cambio (si ya no cabe, falla y la solicitud sigue por resolver). false:
-- p_rechazo en ('sin_hueco', 'afecta_otro_servicio', 'falta_material', 'otro') y, opcional, texto.
--   → {id, estado, programacion_id}
create or replace function app.fn_resolver_cambio(p_solicitud uuid, p_aprobar boolean, p_rechazo text default null,
                                                  p_rechazo_texto text default null, p_version integer default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  s public.colegiada_solicitudes_cambio;
  r jsonb;
  p public.programaciones_quirofano;
  v_resultado uuid;
  v_motivo text;
  v_texto text := nullif(btrim(coalesce(p_rechazo_texto, '')), '');
begin
  perform app.colegiada_exigir(v_unidad);
  if p_aprobar is null then
    raise exception 'Elige aprobar o rechazar' using errcode = '22023';
  end if;
  select * into s from public.colegiada_solicitudes_cambio x
   where x.id = p_solicitud and x.unidad_id = v_unidad
     for update;
  if s.id is null then
    raise exception 'Esa solicitud ya no está' using errcode = 'P0002';
  end if;
  if p_version is not null and p_version <> s.version then
    raise exception 'Alguien más resolvió la solicitud' using errcode = '40001', hint = 'conflicto_version';
  end if;
  if s.estado <> 'pendiente' then
    raise exception 'Esa solicitud ya se resolvió' using errcode = 'P0001';
  end if;
  v_motivo := 'Solicitud aprobada: ' || s.motivo;
  if p_aprobar then
    if s.tipo = 'mover' then
      r := app.fn_mover_colegiada(s.programacion_id, (s.propuesta ->> 'sala_id')::uuid,
                                  (s.propuesta ->> 'inicio')::timestamptz, null, v_motivo);
      v_resultado := s.programacion_id;
    elsif s.tipo = 'cancelar' then
      r := app.fn_cancelar_colegiada(s.programacion_id, v_motivo, null);
      v_resultado := null;
    elsif s.propuesta ? 'cirugia_id' then
      p := app.colegiada_programar_cirugia(v_unidad, (s.propuesta ->> 'cirugia_id')::uuid,
                                           (s.propuesta ->> 'sala_id')::uuid, (s.propuesta ->> 'inicio')::timestamptz,
                                           (s.propuesta ->> 'duracion_min')::integer, m.id, v_motivo);
      v_resultado := p.id;
    else
      r := app.fn_cargar_colegiada((s.propuesta -> 'cirugia') || jsonb_build_object('servicio_hospital_id', s.servicio_hospital_id),
                                   (s.propuesta ->> 'sala_id')::uuid, (s.propuesta ->> 'inicio')::timestamptz, v_motivo, null);
      v_resultado := (r ->> 'programacion_id')::uuid;
    end if;
    update public.colegiada_solicitudes_cambio
       set estado = 'aprobada', resuelta_por = m.id, resuelta_en = now(), resultado_programacion_id = v_resultado
     where id = s.id and unidad_id = v_unidad
    returning * into s;
    perform app.colegiada_avisar_solicitante(s, 'El moderador aprobó tu cambio en la colegiada',
      'Quedó hecho y marcado como cambio posterior. Motivo: ' || s.motivo || '.');
  else
    if p_rechazo is null or p_rechazo not in ('sin_hueco', 'afecta_otro_servicio', 'falta_material', 'otro') then
      raise exception 'Elige el motivo del rechazo' using errcode = '22023', hint = 'rechazo';
    end if;
    if length(coalesce(v_texto, '')) > 300 then
      raise exception 'El motivo cabe en 300 letras' using errcode = '22023';
    end if;
    update public.colegiada_solicitudes_cambio
       set estado = 'rechazada', rechazo = p_rechazo, rechazo_texto = v_texto, resuelta_por = m.id, resuelta_en = now()
     where id = s.id and unidad_id = v_unidad
    returning * into s;
    perform app.colegiada_avisar_solicitante(s, 'El moderador rechazó tu cambio en la colegiada',
      case p_rechazo when 'sin_hueco' then 'No hay hueco' when 'afecta_otro_servicio' then 'Afecta a otro servicio'
                     when 'falta_material' then 'Falta material' else 'Otro motivo' end
      || coalesce(': ' || v_texto, '') || '.');
  end if;
  return jsonb_build_object('id', s.id, 'estado', s.estado, 'programacion_id', v_resultado);
end $$;
revoke all on function app.fn_resolver_cambio(uuid, boolean, text, text, integer) from public, anon, authenticated, service_role;
grant execute on function app.fn_resolver_cambio(uuid, boolean, text, text, integer) to authenticated;
