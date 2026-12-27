-- 1626 · Atención a pacientes, 7 de 8: «Mi paciente está en piso» (docs/especificacion/atencion-a-pacientes.md §3.3).
--
-- Sale solo de lo ya capturado en Piso; nadie escribe nada extra. Al familiar le llega una lista de lo permitido: qué ya está y
-- qué falta (lab, rx, val, mat), la fecha probable y la hora del último cambio. Ni la cama, ni la operación, ni el médico.
--   app.atencion_inicio agrega `piso`: null, no aparece o todavía no deja su teléfono; {estado: null}, no espera cirugía; {actualizado, estado, ya, faltan, fecha}.
--   app.atencion_turno_piso(canal, persona) [solo el servidor]: su turno con el jefe por eso.

alter table public.atencion_casos drop constraint atencion_casos_texto;
alter table public.atencion_casos add constraint atencion_casos_texto
  check (texto is not null or opcion is not null or motivo::text in ('fecha_cirugia', 'suspendida', 'piso'));

-- De qué le hablan al paciente un motivo de app.protocolo_juicio o un renglón de app.protocolo_propuesto_de. Lo demás (grave, no apto, un valor alto) no se le dice.
create function app.atencion_grupo_de(p_clave text) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case when p_clave in ('falta_hb', 'falta_tp', 'falta_plaquetas', 'falta_glucosa', 'falta_tsh', 'labs_vencidos',
                               'labs_prequirurgicos', 'labs_tomados', 'actualizar_labs', 'tomar_tsh') then 'lab'
              when p_clave in ('falta_rx_lesion', 'falta_rx_torax', 'rx_lesion', 'rx_torax') then 'rx'
              when p_clave in ('falta_vpo', 'falta_vpa', 'falta_ecg', 'vpo', 'vpa', 'ecg') then 'val' end
$$;

create function app.atencion_en_piso(p public.atencion_personas) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias;
  d record;
  x jsonb;
  v_semaforo jsonb;
  v_material text;
  v_faltan text[];
  v_ya text[];
  v_grupos text[];
  v_callado text;
begin
  select y.* into e from public.estancias y
   where y.servicio_id = p.servicio_id and y.paciente_id in (select app.atencion_pacientes_de(p)) and y.egreso_en is null and y.invalidada_en is null
   order by y.ingreso_en desc limit 1;
  if e.id is null or app.atencion_defuncion(e.unidad_id, array[e.paciente_id]) then
    return null;
  end if;
  -- Fuera de la unidad, en espera de cama o en cama de otro servicio no se dice nada de su cirugía.
  if not e.cama_ajena and app.fuera_de_unidad_json(e) is null and app.espera_cama_abierta_json(e) is null
     and ((e.estado in ('recien_ingresado', 'listo_para_programar') and e.requiere_protocolo is not false)
          or exists (select from public.cirugias c where c.servicio_id = e.servicio_id and c.estancia_id = e.id and c.origen <> 'urgencia'
                        and c.estado in ('programada', 'suspendida', 'en_cola'))) then
    -- La misma que «Mi fecha de cirugía».
    x := app.atencion_cirugia_de(p);
  end if;
  -- No espera cirugía: solo que está en piso.
  if x is null then
    return '{"estado": null}';
  end if;
  -- Lo que falta y lo que ya está los dice Piso, y siempre de esta estancia, aunque la cirugía venga de consulta externa.
  v_semaforo := app.semaforo_prequirurgico(e);
  select coalesce(array_agg(distinct g.grupo), '{}') into v_faltan
    from jsonb_array_elements(app.protocolo_juicio(e, v_semaforo) -> 'motivos') m, app.atencion_grupo_de(m ->> 'clave') g(grupo)
   where g.grupo is not null;
  -- «Ya está» pide que Piso lo tenga y que no le quede nada pendiente del mismo grupo. Lo que nadie pidió, no aplica o el jefe dejó pasar no sale.
  select coalesce(array_agg(t.grupo), '{}') into v_ya
    from (select g.grupo from jsonb_array_elements(app.protocolo_propuesto_de(e) -> 'renglones') r, app.atencion_grupo_de(r ->> 'tipo') g(grupo)
           where g.grupo is not null and r ->> 'estado' <> 'no_la_pide'
             and not (r ->> 'estado' = 'falta'
                      and exists (select from public.pendientes q where q.estancia_id = e.id and q.servicio_id = e.servicio_id and q.tipo::text = r ->> 'tipo'
                                     and q.estado <> 'abierto' and q.cierre_decision = 'no_aplica' and not app.pendiente_se_deshizo(q)))
           group by g.grupo having bool_and(r ->> 'estado' = 'ya_tiene')) t;
  -- Un resultado que detiene la cirugía lo dice el médico: el laboratorio no sale en ninguna lista, y una valoración «no apto» no es «ya está».
  if app.labs_graves(app.config_censo(e.servicio_id), app.censo_labs_vigentes(e.id)) <> '[]' then
    v_faltan := array_remove(v_faltan, 'lab');
    v_ya := array_remove(v_ya, 'lab');
  end if;
  if 'no_apto' in (app.censo_valoracion_vigente(e.id, 'vpo') ->> 'resultado', app.censo_valoracion_vigente(e.id, 'vpa') ->> 'resultado') then
    v_ya := array_remove(v_ya, 'val');
    v_callado := 'val';
  end if;
  select * into d from app.material_destino(e.servicio_id, e.unidad_id, null, e.id);
  -- El de la cirugía que ya se hizo no cuenta.
  if (d.c).estado is distinct from 'realizada' then
    v_material := app.material_estado_de(d.c, d.e, d.m);
    if v_material = 'confirmado' then
      v_ya := v_ya || 'mat'::text;
    elsif v_material in ('falta_pedir', 'solicitado', 'sin_existencia') then
      v_faltan := v_faltan || 'mat'::text;
    end if;
  end if;
  v_grupos := array_remove(v_faltan || v_ya, v_callado);
  return jsonb_build_object(
    -- Cuándo cambió algo de lo que aquí se ve, en la hora del hospital. Lo que se calla no la mueve.
    'actualizado', to_char(greatest(e.ingreso_en,
      (select max(greatest(l.creado_en, l.anulado_en)) from public.laboratorios l
        where l.estancia_id = e.id and l.servicio_id = e.servicio_id and 'lab' = any (v_grupos)),
      (select max(greatest(v.creado_en, v.anulado_en)) from public.valoraciones v
        where v.estancia_id = e.id and v.servicio_id = e.servicio_id and 'val' = any (v_grupos)),
      (select max(greatest(q.creado_en, q.cerrado_en)) from public.pendientes q
        where q.estancia_id = e.id and q.servicio_id = e.servicio_id and app.atencion_grupo_de(q.tipo::text) = any (v_grupos)),
      (select max(greatest(z.puesta_en, z.deshecha_en, z.terminada_en)) from public.protocolo_excepciones z
        where z.estancia_id = e.id and z.servicio_id = e.servicio_id),
      case when 'mat' = any (v_grupos) then greatest((d.e).requiere_material_en,
        (select max(m.actualizado_en) from public.solicitudes_material m
          where m.servicio_id = e.servicio_id and (m.id = (d.m).id or m.cirugia_id = (d.c).id or (m.estancia_id = e.id and m.cirugia_id is null)))) end,
      (select greatest(g.programada_en, g.colocada_en) from public.programaciones_quirofano g
        where g.id = (x ->> 'programacion_id')::uuid and g.servicio_id = e.servicio_id))
      at time zone app.zona_horaria_servicio(e.servicio_id), 'YYYY-MM-DD HH24:MI'),
    'estado', x -> 'estado',
    'faltan', to_jsonb(array(select k from unnest(array['lab', 'rx', 'val', 'mat']) k where k = any (v_faltan))),
    'ya', to_jsonb(array(select k from unnest(array['lab', 'rx', 'val', 'mat']) k where k = any (v_ya) and k <> all (v_faltan))),
    'fecha', case when x ->> 'estado' = 'con_fecha' then x -> 'fecha' end);
end $$;

-- «Mi fecha de cirugía», si está internado, dice que falta lo mismo que aquí; si aquí no se dice, allá tampoco.
do $$
declare
  v text := pg_get_functiondef('app.atencion_inicio(bytea, uuid)'::regprocedure);
  r record;
begin
  for r in select * from (values
    ($x$'queja', (select$x$, $x$'piso', case when p.telefono is not null then app.atencion_en_piso(p) end,
    'queja', (select$x$),
    ($x$'faltan', x -> 'faltan', 'pidio'$x$, $x$'faltan', case when app.atencion_en_piso(p) is null then x -> 'faltan' else coalesce(app.atencion_en_piso(p) -> 'faltan', '[]') end, 'pidio'$x$)) t(antes, ahora)
  loop
    if length(v) - length(replace(v, r.antes, '')) <> length(r.antes) then
      raise exception 'app.atencion_inicio ya no es la que se esperaba: %', r.antes;
    end if;
    v := replace(v, r.antes, r.ahora);
  end loop;
  execute v;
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

revoke all on function app.atencion_grupo_de(text), app.atencion_en_piso(public.atencion_personas), app.atencion_turno_piso(bytea, uuid) from public, anon, authenticated, service_role;
grant execute on function app.atencion_turno_piso(bytea, uuid) to service_role;
