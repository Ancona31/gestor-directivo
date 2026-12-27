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

-- Lo último que se le enseñó a cada quien. Privada y sin avisos: leer no le mueve nada al jefe.
create table privado.atencion_piso_dicho (
  persona_id uuid primary key,
  unidad_id uuid not null,
  servicio_id uuid not null,
  estancia_id uuid not null,
  dicho jsonb not null,
  actualizado timestamptz not null,
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (persona_id, servicio_id) references public.atencion_personas (id, servicio_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id)
);
create index atencion_piso_dicho_servicio on privado.atencion_piso_dicho (servicio_id, unidad_id);
create index atencion_piso_dicho_estancia on privado.atencion_piso_dicho (estancia_id, servicio_id);
alter table privado.atencion_piso_dicho enable row level security;
alter table privado.atencion_piso_dicho force row level security;
revoke all on privado.atencion_piso_dicho from public, anon, authenticated, service_role;
comment on table privado.atencion_piso_dicho is 'Qué se le enseñó por última vez al familiar en «Mi paciente está en piso» y con qué hora: en la misma estancia la hora no retrocede ni cambia si lo que ve es lo mismo.';

-- `movido`: cuándo cambió lo que se ve. `callado`: los grupos de los que no se dice nada. `estancia`: la de ahora. Los tres se quedan en app.atencion_decir_piso.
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
  v_antes jsonb;
  v_callado text[] := '{}';
  v_cirugia uuid;
begin
  select y.* into e from public.estancias y
   where y.servicio_id = p.servicio_id and y.paciente_id in (select app.atencion_pacientes_de(p)) and y.egreso_en is null and y.invalidada_en is null
   order by y.ingreso_en desc limit 1;
  if e.id is null or app.atencion_defuncion(e.unidad_id, array(select app.atencion_pacientes_de(p))) then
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
  -- «Ya está» pide un resultado o una valoración de verdad en todo lo del grupo. Lo que no aplica o el jefe dejó pasar no sale en ninguna lista.
  select coalesce(array_agg(t.grupo), '{}') into v_ya
    from (select g.grupo from jsonb_array_elements(app.protocolo_propuesto_de(e) -> 'renglones') r, app.atencion_grupo_de(r ->> 'tipo') g(grupo)
           where g.grupo is not null and r ->> 'estado' <> 'no_la_pide'
           group by g.grupo having bool_and(r ->> 'estado' = 'ya_tiene')) t;
  -- Un resultado que detiene la cirugía lo dice el médico: el laboratorio no sale en ninguna lista, y una valoración «no apto» no es «ya está».
  if app.labs_graves(app.config_censo(e.servicio_id), app.censo_labs_vigentes(e.id)) <> '[]' then
    v_faltan := array_remove(v_faltan, 'lab');
    v_ya := array_remove(v_ya, 'lab');
    v_callado := v_callado || 'lab'::text;
  end if;
  if 'no_apto' in (app.censo_valoracion_vigente(e.id, 'vpo') ->> 'resultado', app.censo_valoracion_vigente(e.id, 'vpa') ->> 'resultado') then
    v_ya := array_remove(v_ya, 'val');
    v_callado := v_callado || 'val'::text;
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
  -- También cuenta lo que se le decía y ya no.
  select a.dicho into v_antes from privado.atencion_piso_dicho a where a.persona_id = p.id and a.servicio_id = p.servicio_id and a.estancia_id = e.id;
  v_grupos := array(select k from unnest(array['lab', 'rx', 'val', 'mat']) k
                     where (k = any (v_faltan || v_ya) or v_antes -> 'faltan' ? k or v_antes -> 'ya' ? k) and k <> all (v_callado));
  v_cirugia := coalesce((select g.cirugia_id from public.programaciones_quirofano g where g.id = (x ->> 'programacion_id')::uuid and g.servicio_id = e.servicio_id), (x ->> 'id')::uuid);
  return jsonb_build_object(
    -- Lo que se calla no la mueve, ni que ese resultado termine la excepción del jefe.
    'estancia', e.id, 'callado', to_jsonb(v_callado),
    'movido', greatest(e.ingreso_en,
      (select max(greatest(l.creado_en, l.anulado_en)) from public.laboratorios l
        where l.estancia_id = e.id and l.servicio_id = e.servicio_id and 'lab' = any (v_grupos)),
      (select max(greatest(v.creado_en, v.anulado_en)) from public.valoraciones v
        where v.estancia_id = e.id and v.servicio_id = e.servicio_id and 'val' = any (v_grupos)),
      (select max(greatest(q.creado_en, q.cerrado_en)) from public.pendientes q
        where q.estancia_id = e.id and q.servicio_id = e.servicio_id and app.atencion_grupo_de(q.tipo::text) = any (v_grupos)),
      (select max(greatest(z.puesta_en, z.deshecha_en, case when v_callado = '{}' then z.terminada_en end)) from public.protocolo_excepciones z
        where z.estancia_id = e.id and z.servicio_id = e.servicio_id),
      case when 'mat' = any (v_grupos) then greatest(e.requiere_material_en, case when (d.c).estado <> 'realizada' then (d.c).solicitada_en end,
        (select max(m.actualizado_en) from public.solicitudes_material m
          where m.servicio_id = e.servicio_id and (m.id = (d.m).id or m.cirugia_id = (d.c).id or (m.estancia_id = e.id and m.cirugia_id is null)))) end,
      (select max(case when g.id = (x ->> 'programacion_id')::uuid then greatest(g.programada_en, g.colocada_en) else g.liberada_en end)
         from public.programaciones_quirofano g where g.cirugia_id = v_cirugia and g.servicio_id = e.servicio_id),
      (select max(greatest(u.registrada_en, u.resuelta_en, u.anulada_en)) from public.cirugia_suspensiones u
        where u.cirugia_id = v_cirugia and u.servicio_id = e.servicio_id)),
    'estado', x -> 'estado',
    'faltan', to_jsonb(array(select k from unnest(array['lab', 'rx', 'val', 'mat']) k where k = any (v_faltan))),
    'ya', to_jsonb(array(select k from unnest(array['lab', 'rx', 'val', 'mat']) k where k = any (v_ya) and k <> all (v_faltan))),
    'fecha', case when x ->> 'estado' = 'con_fecha' then x -> 'fecha' end);
end $$;

-- Lo que se le enseña, con su hora en la del hospital: solo cambia si cambió lo que ve, y en la misma estancia nunca a una
-- anterior. Que un renglón se calle no es un cambio: se guarda sin su hora, o la hora lo delataría.
create function app.atencion_decir_piso(p public.atencion_personas) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v jsonb := app.atencion_en_piso(p);
  v_dicho jsonb := v - array['movido', 'estancia', 'callado'];
  v_callado text[] := array(select jsonb_array_elements_text(v -> 'callado'));
  v_hora timestamptz := (v ->> 'movido')::timestamptz;
  a privado.atencion_piso_dicho;
  v_igual boolean;
begin
  if v is not null and v ->> 'estado' is null then
    return v;
  end if;
  select x.* into a from privado.atencion_piso_dicho x where x.persona_id = p.id and x.servicio_id = p.servicio_id;
  if v is null then
    if a.persona_id is null then
      return null;
    end if;
  elsif a.estancia_id = (v ->> 'estancia')::uuid then
    -- La misma cuenta sin los grupos callados.
    select x.dicho = y.dicho into v_igual
      from (select a.dicho || jsonb_build_object('faltan', (a.dicho -> 'faltan') - v_callado, 'ya', (a.dicho -> 'ya') - v_callado)) x(dicho),
           (select v_dicho || jsonb_build_object('faltan', (v_dicho -> 'faltan') - v_callado, 'ya', (v_dicho -> 'ya') - v_callado)) y(dicho);
    v_hora := case when v_igual then a.actualizado else greatest(a.actualizado, v_hora) end;
  end if;
  -- Si no se puede guardar (una espera, solo lectura), la página contesta igual.
  if a.dicho is distinct from v_dicho or a.estancia_id is distinct from (v ->> 'estancia')::uuid then
    begin
      if v is null then
        -- Ya no está en piso: no se conserva lo que se le decía.
        delete from privado.atencion_piso_dicho x where x.persona_id = p.id and x.servicio_id = p.servicio_id;
      else
        insert into privado.atencion_piso_dicho as x (persona_id, unidad_id, servicio_id, estancia_id, dicho, actualizado)
        values (p.id, p.unidad_id, p.servicio_id, (v ->> 'estancia')::uuid, v_dicho, v_hora)
        on conflict (persona_id) do update set estancia_id = excluded.estancia_id, dicho = excluded.dicho,
          actualizado = case when x.estancia_id = excluded.estancia_id then greatest(x.actualizado, excluded.actualizado) else excluded.actualizado end;
      end if;
    exception when others then
      raise log 'atencion_decir_piso no se guardó: %', sqlstate;
    end;
  end if;
  return v_dicho || jsonb_build_object('actualizado', to_char(v_hora at time zone app.zona_horaria_servicio(p.servicio_id), 'YYYY-MM-DD HH24:MI'));
end $$;

-- «Mi fecha de cirugía», si está internado, dice que falta lo mismo que aquí; si aquí no se dice, allá tampoco.
do $$
declare
  v text := pg_get_functiondef('app.atencion_inicio(bytea, uuid)'::regprocedure);
  r record;
begin
  for r in select * from (values
    (' STABLE SECURITY DEFINER', ' VOLATILE SECURITY DEFINER'),
    ('  v jsonb;', E'  v jsonb;\n  v_piso jsonb;'),
    ('  v := app.turnos_del_servicio(p.servicio_id);', E'  v := app.turnos_del_servicio(p.servicio_id);\n  if p.telefono is not null then\n    v_piso := app.atencion_decir_piso(p);\n  end if;'),
    ($x$'comprobantes', (select$x$, $x$'piso', v_piso,
    'comprobantes', (select$x$),
    ($x$'faltan', x -> 'faltan', 'pidio'$x$, $x$'faltan', case when v_piso is null then x -> 'faltan' else coalesce(v_piso -> 'faltan', '[]') end, 'pidio'$x$)) t(antes, ahora)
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
  on conflict (servicio_id, persona_id, motivo, queja_id) where atendido_en is null and respondido_en is null
  do update set turno_id = excluded.turno_id, escrito_en = now();
  return jsonb_build_object('estado', 'listo', 'turno', t.numero);
end $$;

revoke all on function app.atencion_grupo_de(text), app.atencion_en_piso(public.atencion_personas), app.atencion_decir_piso(public.atencion_personas), app.atencion_turno_piso(bytea, uuid) from public, anon, authenticated, service_role;
grant execute on function app.atencion_turno_piso(bytea, uuid) to service_role;
