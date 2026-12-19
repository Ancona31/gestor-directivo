-- 1153 · Mesa de la colegiada (P0): lo extemporáneo (mesa-decisiones.md §4.7 y §12).
--
-- Después del cierre, lo que un jefe aparta, mueve o libera queda «por autorizar» (solicitud de la
-- mesa en colegiada_solicitudes_cambio, mesa = true; 1152 la crea y avisa a los moderadores). El
-- moderador decide con un toque:
--  · apartar: autorizar → confirmada (programada, autorizada); no autorizar → se libera y vuelve a la cola.
--  · mover: autorizar → el bloqueo del lugar viejo se libera y queda confirmada en el nuevo; no
--    autorizar → regresa al lugar del bloqueo (garantizado) con su autorización de antes.
--  · liberar: autorizar → se libera; no autorizar → se queda como estaba.
-- «No autorizar» lleva motivo opcional de un toque (los de siempre: sin hueco, afecta a otro servicio,
-- falta material, otro; sin motivo = «otro»). Se avisa a quien lo pidió (dentro de la app).
--
-- Varias unidades: el moderador de la sesión en la primera línea; todo id dentro de su unidad.

create or replace function app.fn_mesa_autorizar(p_solicitud uuid, p_autorizar boolean, p_rechazo text default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.mesa_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_quien uuid := (c ->> 'personal_id')::uuid;
  s public.colegiada_solicitudes_cambio;
  p public.programaciones_quirofano;
  b public.mesa_bloqueos;
  v_de jsonb;
  v_res uuid;
begin
  if not coalesce((c ->> 'moderador')::boolean, false) then
    raise exception 'Solo el moderador autoriza' using errcode = '42501';
  end if;
  if p_autorizar is null then
    raise exception 'Di si autorizas' using errcode = '22023';
  end if;
  if p_rechazo is not null and p_rechazo not in ('sin_hueco', 'afecta_otro_servicio', 'falta_material', 'otro') then
    raise exception 'Elige el motivo' using errcode = '22023', hint = 'motivo';
  end if;
  select * into s from public.colegiada_solicitudes_cambio x
   where x.id = p_solicitud and x.unidad_id = v_unidad and x.mesa for update;
  if s.id is null then
    raise exception 'Esa solicitud no existe' using errcode = 'P0002';
  end if;
  if s.estado <> 'pendiente' then
    raise exception 'Esa solicitud ya se resolvió' using errcode = 'P0001', hint = 'resuelta';
  end if;
  select * into p from public.programaciones_quirofano x where x.id = s.programacion_id and x.unidad_id = v_unidad for update;
  v_res := p.id;
  if p.liberada_en is null then
    perform app.mesa_bloquear_turno(p.sala_id, p.fecha, (s.propuesta -> 'de' ->> 'sala_id')::uuid,
                                    (s.propuesta -> 'de' ->> 'fecha')::date);
  end if;
  if p.liberada_en is not null then
    -- Se liberó por otro camino mientras esperaba: solo se cierra la solicitud.
    update public.mesa_bloqueos set liberado_en = now()
     where unidad_id = v_unidad and solicitud_id = s.id and liberado_en is null;
  elsif s.tipo = 'apartar' then
    if p_autorizar then
      perform set_config('app.mesa_escribe', '1', true);
      update public.programaciones_quirofano set estado = 'programada', autorizacion = 'autorizada'
       where id = p.id and unidad_id = v_unidad;
      perform set_config('app.mesa_escribe', '', true);
    else
      perform app.mesa_diferir();
      perform app.mesa_liberar_interno(v_unidad, p, v_quien, 'No se autorizó');
      perform app.mesa_recalcular(v_unidad, p.sala_id, p.fecha, p.turno, v_quien);
      perform app.mesa_terminar();
    end if;
  elsif s.tipo = 'liberar' then
    if p_autorizar then
      perform app.mesa_diferir();
      perform app.mesa_liberar_interno(v_unidad, p, v_quien, 'Liberación autorizada');
      perform app.mesa_recalcular(v_unidad, p.sala_id, p.fecha, p.turno, v_quien);
      perform app.mesa_terminar();
    else
      perform set_config('app.mesa_escribe', '1', true);
      update public.programaciones_quirofano set autorizacion = s.propuesta ->> 'autorizacion_antes'
       where id = p.id and unidad_id = v_unidad;
      perform set_config('app.mesa_escribe', '', true);
    end if;
  else
    -- mover
    select * into b from public.mesa_bloqueos x
     where x.unidad_id = v_unidad and x.solicitud_id = s.id and x.liberado_en is null for update;
    perform app.mesa_diferir();
    update public.mesa_bloqueos set liberado_en = now() where id = b.id and unidad_id = v_unidad;
    if p_autorizar then
      update public.programaciones_quirofano set estado = 'programada', autorizacion = 'autorizada'
       where id = p.id and unidad_id = v_unidad;
      if b.id is not null then
        perform app.mesa_recalcular(v_unidad, b.sala_id, b.fecha, b.turno, v_quien);
      end if;
      perform app.mesa_recalcular(v_unidad, p.sala_id, p.fecha, p.turno, v_quien);
      perform app.mesa_terminar();
    else
      perform app.mesa_terminar();
      v_de := s.propuesta -> 'de';
      perform app.mesa_mover_interno(c, p, coalesce(b.sala_id, (v_de ->> 'sala_id')::uuid),
                                     coalesce(b.fecha, (v_de ->> 'fecha')::date),
                                     coalesce(b.turno, (v_de ->> 'turno')::public.turno_quirurgico),
                                     coalesce(b.espacio, (v_de ->> 'espacio')::integer),
                                     coalesce(b.turno_completo, (v_de ->> 'turno_completo')::boolean), true, false);
      perform set_config('app.mesa_escribe', '1', true);
      update public.programaciones_quirofano
         set autorizacion = s.propuesta ->> 'autorizacion_antes',
             estado = coalesce((s.propuesta ->> 'estado_antes')::public.estado_programacion, estado)
       where id = p.id and unidad_id = v_unidad;
      perform set_config('app.mesa_escribe', '', true);
    end if;
  end if;
  update public.colegiada_solicitudes_cambio
     set estado = case when p_autorizar then 'aprobada' else 'rechazada' end,
         rechazo = case when not p_autorizar then coalesce(p_rechazo, 'otro') end,
         resuelta_por = v_quien, resuelta_en = now(),
         resultado_programacion_id = case when p_autorizar then v_res end
   where id = s.id and unidad_id = v_unidad
  returning * into s;
  perform app.mesa_registrar(v_unidad, s.ciclo_id, case when p_autorizar then 'autorizado' else 'no_autorizado' end,
                             p.id, null, s.servicio_hospital_id, null, s.tipo, v_quien, p.fecha);
  perform app.colegiada_avisar_solicitante(s,
    case when p_autorizar then 'Se autorizó tu cambio en la mesa de la colegiada'
         else 'No se autorizó tu cambio en la mesa de la colegiada' end,
    case s.tipo when 'apartar' then 'Apartar un lugar' when 'mover' then 'Mover una cirugía' else 'Liberar un lugar' end
    || case when not p_autorizar then ' · Motivo: ' || case coalesce(p_rechazo, 'otro')
                                                          when 'sin_hueco' then 'sin espacio'
                                                          when 'afecta_otro_servicio' then 'afecta a otro servicio'
                                                          when 'falta_material' then 'falta material'
                                                          else 'otro' end else '' end || '.');
  select * into p from public.programaciones_quirofano x where x.id = s.programacion_id and x.unidad_id = v_unidad;
  return jsonb_build_object('solicitud_id', s.id, 'estado', s.estado, 'programacion_id', p.id,
                            'liberada', p.liberada_en is not null, 'version', p.version);
end $$;
revoke all on function app.fn_mesa_autorizar(uuid, boolean, text) from public, anon, authenticated, service_role;
grant execute on function app.fn_mesa_autorizar(uuid, boolean, text) to authenticated;
