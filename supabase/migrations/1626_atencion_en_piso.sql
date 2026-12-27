-- 1626 · Atención a pacientes, 7 de 8: «Mi paciente está en piso» (docs/especificacion/atencion-a-pacientes.md §3.3).
--
-- Sale solo de lo ya capturado en Piso; nadie escribe nada extra. Al familiar le llega una lista de lo permitido: qué ya está y
-- qué falta (lab, rx, val, mat), la fecha probable y la hora del último cambio. Ni la cama, ni la operación, ni el médico.
--   app.atencion_inicio agrega `piso`: null, no aparece o todavía no deja su teléfono; {estado: null}, no espera cirugía; {actualizado, estado, ya, faltan, fecha}.
--   app.atencion_turno_piso(canal, persona) [solo el servidor]: su turno con el jefe por eso.

alter table public.atencion_casos drop constraint atencion_casos_texto;
alter table public.atencion_casos add constraint atencion_casos_texto
  check (texto is not null or opcion is not null or motivo::text in ('fecha_cirugia', 'suspendida', 'piso'));

create function app.atencion_en_piso(p public.atencion_personas) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias;
  v_cirugia uuid;
  x jsonb;
  labs jsonb;
  v_faltan jsonb := '[]';
  v_ya text[] := '{}';
begin
  select y.* into e from public.estancias y
   where y.servicio_id = p.servicio_id and y.paciente_id in (select app.atencion_pacientes_de(p)) and y.egreso_en is null and y.invalidada_en is null
   order by y.ingreso_en desc limit 1;
  if e.id is null then
    return null;
  end if;
  select c.id into v_cirugia from public.cirugias c
   where c.servicio_id = e.servicio_id and c.estancia_id = e.id and c.origen <> 'urgencia' and c.estado in ('programada', 'suspendida', 'en_cola')
   order by array_position(array['programada', 'suspendida', 'en_cola'], c.estado::text), c.solicitada_en desc limit 1;
  if v_cirugia is not null or (e.estado in ('recien_ingresado', 'listo_para_programar') and e.requiere_protocolo is not false) then
    x := app.atencion_cirugia_de(p, v_cirugia);
  end if;
  if x is not null then
    v_faltan := x -> 'faltan';
    -- «Ya está» es lo que consta, no lo que nadie pidió: resultados, radiografía, valoración sin «no apto» y material confirmado.
    labs := app.censo_labs_vigentes(e.id);
    if labs #>> '{hb,valor}' is not null and labs #>> '{tp,valor}' is not null and labs #>> '{plaquetas,valor}' is not null then
      v_ya := v_ya || 'lab'::text;
    end if;
    if 'radiografia' = any (e.estudios_imagen)
       or exists (select from public.pendientes q where q.estancia_id = e.id and q.servicio_id = e.servicio_id and q.tipo in ('rx_lesion', 'rx_torax')
                                                    and q.estado = 'resuelto' and coalesce(q.cierre_decision, 'hecho') = 'hecho') then
      v_ya := v_ya || 'rx'::text;
    end if;
    if app.censo_valoracion_vigente(e.id, 'vpa') ->> 'resultado' <> 'no_apto'
       and coalesce(app.censo_valoracion_vigente(e.id, 'vpo') ->> 'resultado', '') <> 'no_apto' then
      v_ya := v_ya || 'val'::text;
    end if;
    if e.requiere_material or exists (select from public.cirugias c where c.id = v_cirugia and c.servicio_id = e.servicio_id and c.requiere_material) then
      if exists (select from public.solicitudes_material m where m.servicio_id = e.servicio_id and m.anulada_en is null and m.estado = 'confirmado'
                    and (m.estancia_id = e.id or m.cirugia_id = v_cirugia)) then
        v_ya := v_ya || 'mat'::text;
      elsif not v_faltan ? 'mat' then
        v_faltan := v_faltan || '["mat"]';
      end if;
    end if;
  end if;
  -- No espera cirugía: solo que está en piso.
  if x is null then
    return '{"estado": null}';
  end if;
  return jsonb_build_object(
    -- En la hora del hospital.
    'actualizado', to_char(greatest(e.actualizado_en,
      (select max(l.creado_en) from public.laboratorios l where l.estancia_id = e.id and l.servicio_id = e.servicio_id),
      (select max(q.actualizado_en) from public.pendientes q where q.estancia_id = e.id and q.servicio_id = e.servicio_id),
      (select max(m.actualizado_en) from public.solicitudes_material m where (m.estancia_id = e.id or m.cirugia_id = v_cirugia) and m.servicio_id = e.servicio_id),
      (select max(g.actualizado_en) from public.programaciones_quirofano g where g.cirugia_id = v_cirugia and g.servicio_id = e.servicio_id))
      at time zone app.zona_horaria_servicio(e.servicio_id), 'YYYY-MM-DD HH24:MI'),
    'estado', x -> 'estado', 'faltan', v_faltan,
    'ya', to_jsonb(array(select k from unnest(v_ya) k where not v_faltan ? k)),
    'fecha', case when x ->> 'estado' = 'con_fecha' then x -> 'fecha' end);
end $$;

do $$
declare
  v text := pg_get_functiondef('app.atencion_inicio(bytea, uuid)'::regprocedure);
  v_antes constant text := '''queja'', (select';
begin
  if length(v) - length(replace(v, v_antes, '')) <> length(v_antes) then
    raise exception 'app.atencion_inicio ya no es la que se esperaba';
  end if;
  execute replace(v, v_antes, '''piso'', case when p.telefono is not null then app.atencion_en_piso(p) end,
    ' || v_antes);
end $$;

create function app.atencion_turno_piso(p_canal bytea, p_persona uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.atencion_personas := app.atencion_persona_de(p_canal, p_persona);
  t public.turnos;
begin
  if p.id is null then
    return null;
  end if;
  if p.telefono is null or app.atencion_en_piso(p) is null then
    raise exception 'Falta lo que pide' using errcode = '22023';
  end if;
  if not app.atencion_cabe('atencion_escribir:' || p.id, 10, interval '1 day') then
    return '{"estado": "espera"}';
  end if;
  begin
    t := app.tomar_turno(p.servicio_id, p.nss, p.curp, p.nombre, 'piso', 'qr', false);
  exception when sqlstate 'GT001' or sqlstate 'GT002' then
    return '{"estado": "listo", "turno": null}';
  end;
  insert into public.atencion_casos as c (unidad_id, servicio_id, persona_id, motivo, turno_id)
  values (p.unidad_id, p.servicio_id, p.id, 'piso', app.atencion_turno_para(t, p.id, 'piso'))
  on conflict (servicio_id, persona_id, motivo) where atendido_en is null and respondido_en is null
  do update set turno_id = excluded.turno_id, escrito_en = now();
  return jsonb_build_object('estado', 'listo', 'turno', t.numero);
end $$;

revoke all on function app.atencion_en_piso(public.atencion_personas), app.atencion_turno_piso(bytea, uuid) from public, anon, authenticated, service_role;
grant execute on function app.atencion_turno_piso(bytea, uuid) to service_role;
