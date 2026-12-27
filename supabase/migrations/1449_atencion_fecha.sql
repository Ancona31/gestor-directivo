-- 1449 · Atención a pacientes, 5 de 8: «Mi fecha de cirugía», «Buscan fecha» y el ojito de Quirófano
-- (docs/especificacion/atencion-a-pacientes.md §3.6 y §5).
--
--  · El paciente lee en qué va su cirugía, qué le falta y la fecha probable; nunca la causa de una suspensión, la operación, la
--    hora ni la sala. Solo si sus datos son los de un paciente de ese servicio; si no, nada, sin decir por qué.
--  · «Quiero mi fecha», una vez al día: queda como caso `fecha_cirugia`, con cuántas veces la ha pedido. Sale de la lista del
--    jefe cuando ya hay fecha.
--  · atencion_fechas_vistas: qué fecha vio y cuándo. Al mover la cirugía la fecha es otra y el ojito se apaga solo.
--
-- Firmas, SOLO service_role (p_canal: la huella de la dirección del paciente; de ella sale el servicio):
--   app.atencion_vio_fecha(p_canal bytea, p_persona uuid) → jsonb. {estado}.
--   app.atencion_quiere_fecha(p_canal bytea, p_persona uuid) → jsonb. {estado}. Repetida el mismo día, la misma.
--   app.atencion_inicio (1439) agrega `cirugia`: {estado, fecha, faltan, pidio}; nulo sin teléfono o si no hay.
-- [personal]:
--   app.fechas_vistas(p_programaciones uuid[]) → (programacion_id, vista_en), solo de su servicio y con la fecha de ahora.
-- [jefatura]:
--   el caso (1439) agrega `veces` y `cirugia`: {id, estado, fecha, inicio, faltan, desde, medico}.

create table public.atencion_fechas_vistas (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  programacion_id uuid not null,
  fecha date not null,
  vista_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (programacion_id, servicio_id) references public.programaciones_quirofano (id, servicio_id),
  unique (servicio_id, programacion_id, fecha)
);
alter table public.atencion_fechas_vistas enable row level security;
alter table public.atencion_fechas_vistas force row level security;
revoke all on public.atencion_fechas_vistas from public, anon, authenticated;
grant select on public.atencion_fechas_vistas to authenticated;
create policy atencion_fechas_vistas_leer on public.atencion_fechas_vistas for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));
call auditoria.activar('public.atencion_fechas_vistas');
comment on table public.atencion_fechas_vistas is 'Qué fecha de su cirugía ya vio el paciente, y cuándo la vio por primera vez.';

alter table public.atencion_casos add column veces smallint not null default 1 check (veces >= 1);
alter table public.atencion_casos drop constraint atencion_casos_texto;
alter table public.atencion_casos add constraint atencion_casos_texto check (texto is not null or opcion is not null or motivo::text = 'fecha_cirugia');

-- ── Su cirugía ────────────────────────────────────────────────────────────────
-- Los pacientes que son esa persona. El nombre, en cualquier orden.
-- El paciente es del hospital: pudo registrarlo otro servicio. Quien la usa solo mira las cirugías del suyo.
create function app.atencion_pacientes_de(p public.atencion_personas) returns setof uuid
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select pa.id from public.pacientes pa, app.curp_fecha_nacimiento(p.curp::text) nacio
   where pa.unidad_id = p.unidad_id and pa.nss = p.nss and pa.fusionado_en_id is null
     and (select array_agg(x order by x) from regexp_split_to_table(app.nombre_busqueda(pa.nombre_completo), '\s+') x)
       = (select array_agg(x order by x) from regexp_split_to_table(p.nombre_clave, '\s+') x)
     and case when pa.curp is not null then app.normalizar_curp(pa.curp) = p.curp
              -- Sin CURP ni fecha de nacimiento en el expediente, no se le enseña nada.
              else coalesce(pa.fecha_nacimiento = nacio, false)
                   and coalesce(app.agregado_anio(pa.agregado) = extract(year from nacio), true)
                   and (pa.agregado is null or substr(p.curp, 11, 1) = 'X'
                        or substr(pa.agregado, 2, 1) = translate(substr(p.curp, 11, 1), 'HM', 'MF')) end
$$;

-- Ya falleció, aquí, en otro servicio del hospital o en quirófano.
create function app.atencion_defuncion(p_unidad uuid, p_pacientes uuid[]) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select from public.estancias x where x.unidad_id = p_unidad and x.paciente_id = any (p_pacientes) and x.invalidada_en is null and x.egreso_tipo = 'defuncion')
      or exists (select from public.cirugias x where x.unidad_id = p_unidad and x.paciente_id = any (p_pacientes) and x.defuncion_en is not null)
$$;

-- La que está por operarse: primero la que ya tiene fecha, de hoy en adelante, y de esas la más próxima. La que ya pasó va al final, mientras Quirófano la cierra o la mueve. Internado y sin cirugía todavía, la de su protocolo.
create function app.atencion_cirugia_de(p public.atencion_personas) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_pacientes uuid[] := array(select app.atencion_pacientes_de(p));
  v_zona text := app.zona_horaria_servicio(p.servicio_id);
  v_hoy date := (now() at time zone v_zona)::date;
  c public.cirugias;
  g public.programaciones_quirofano;
  e public.estancias;
  se public.solicitudes_externa;
  v_faltan text[] := '{}';
  -- Con fecha, de hoy en adelante; falso, ya pasó.
  v_puesta boolean;
  k text;
begin
  -- La cirugía puede seguir en la programación un rato después de una defunción o de un traslado: aquí ya no se anuncia.
  if cardinality(v_pacientes) = 0 or app.atencion_defuncion(p.unidad_id, v_pacientes) then
    return null;
  end if;
  select x.* into c from public.cirugias x
    left join public.programaciones_quirofano y on x.estado = 'programada' and y.id = x.programacion_actual_id and y.servicio_id = x.servicio_id
         and y.liberada_en is null and y.estado = 'programada' and coalesce(y.autorizacion, 'autorizada') = 'autorizada'
   where x.servicio_id = p.servicio_id and x.paciente_id = any (v_pacientes) and x.origen <> 'urgencia'
     and x.estado in ('programada', 'suspendida', 'en_cola')
     and not exists (select from public.estancias t where t.id = x.estancia_id and t.servicio_id = x.servicio_id and t.egreso_tipo = 'traslado' and t.invalidada_en is null)
   order by case when (y.inicio at time zone v_zona)::date >= v_hoy then y.inicio end, y.id is not null, array_position(array['programada', 'suspendida', 'en_cola'], x.estado::text), x.solicitada_en desc limit 1;
  select x.* into e from public.estancias x
   where x.servicio_id = p.servicio_id and x.paciente_id = any (v_pacientes) and x.egreso_en is null and x.invalidada_en is null
     and (c.id is null or x.id = c.estancia_id)
   order by x.ingreso_en desc limit 1;
  if c.id is null and (e.id is null or e.estado::text not in ('recien_ingresado', 'listo_para_programar')) then
    return null;
  end if;
  if c.estado = 'programada' then
    select x.* into g from public.programaciones_quirofano x
     where x.id = c.programacion_actual_id and x.servicio_id = c.servicio_id and x.liberada_en is null and x.estado = 'programada'
       and coalesce(x.autorizacion, 'autorizada') = 'autorizada';
    v_puesta := (g.inicio at time zone v_zona)::date >= v_hoy;
  end if;
  if e.id is not null then
    for k in select m ->> 'clave' from jsonb_array_elements(app.protocolo_juicio(e, app.semaforo_prequirurgico(e)) -> 'motivos') m loop
      v_faltan := v_faltan || case when k in ('falta_hb', 'falta_tp', 'falta_plaquetas', 'falta_glucosa', 'falta_tsh', 'labs_vencidos',
                                              'labs_prequirurgicos', 'labs_tomados', 'actualizar_labs', 'tomar_tsh') then 'lab'
                                   when k in ('falta_rx_lesion', 'falta_rx_torax') then 'rx'
                                   when k in ('falta_vpo', 'falta_vpa', 'falta_ecg') then 'val' end;
    end loop;
  elsif c.origen = 'externa' then
    select x.* into se from public.solicitudes_externa x
     where x.cirugia_id = c.id and x.servicio_id = c.servicio_id and x.retirada_en is null order by x.declarado_en desc limit 1;
    -- Lo que se venció, y lo que le faltó al suspenderse y no ha traído.
    select v_faltan || coalesce(array_agg(case when t.punto = 'laboratorios' then 'lab' else 'val' end), '{}') into v_faltan
      from app.config_externa(p.servicio_id) f,
           lateral (values ('laboratorios', app.vence_protocolo(se.labs_fecha, f.laboratorios)), ('vpo', app.vence_protocolo(se.vpo_fecha, f.vpo)),
                           ('vpa', app.vence_protocolo(se.vpa_fecha, f.vpa))) t (punto, vence)
     where t.vence <= v_hoy
        or exists (select from public.cirugia_suspensiones s
                    where s.cirugia_id = c.id and s.servicio_id = c.servicio_id and s.tipo = 'suspendida' and s.anulada_en is null
                      and s.resuelta_en is null and t.punto = any (s.faltan)
                      and not exists (select from public.solicitud_externa_estudios y
                                       where y.solicitud_id = se.id and y.servicio_id = s.servicio_id and y.punto = t.punto
                                         and y.registrado_en > s.registrada_en));
  end if;
  if coalesce(c.requiere_material, e.requiere_material, false)
     and not exists (select from public.solicitudes_material m
                      where m.servicio_id = p.servicio_id and m.anulada_en is null and (m.cirugia_id = c.id or m.estancia_id = e.id)) then
    v_faltan := v_faltan || 'mat'::text;
  end if;
  return jsonb_build_object(
    -- Con lo que se programa. La que ya está puesta, con su fecha o por autorizar, no.
    'id', case when c.estado is distinct from 'programada' then coalesce(c.id, e.id) end, 'programacion_id', case when v_puesta then g.id end,
    'estado', case when v_puesta then 'con_fecha' when not v_puesta then 'pasada' when c.estado = 'suspendida' then 'suspendida' else 'espera' end,
    'fecha', (g.inicio at time zone v_zona)::date, 'inicio', g.inicio,
    'faltan', to_jsonb(array(select x from unnest(array['lab', 'rx', 'val', 'mat']) x where x = any (v_faltan))),
    'desde', coalesce(se.enviada_el, (coalesce(e.ingreso_en, c.solicitada_en) at time zone v_zona)::date),
    'medico', (select m.nombre_completo from public.personal m
                where m.id = coalesce(e.medico_tratante_id, c.cirujano_id, c.solicitante_id) and m.unidad_id = p.unidad_id));
end $$;

-- ── Lo que hace el paciente ───────────────────────────────────────────────────
create function app.atencion_vio_fecha(p_canal bytea, p_persona uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.atencion_personas := app.atencion_persona_de(p_canal, p_persona);
  v jsonb;
begin
  if p.id is null then
    return null;
  end if;
  v := case when p.telefono is not null then app.atencion_cirugia_de(p) end;
  if v ->> 'programacion_id' is not null then
    insert into public.atencion_fechas_vistas (unidad_id, servicio_id, programacion_id, fecha)
    values (p.unidad_id, p.servicio_id, (v ->> 'programacion_id')::uuid, (v ->> 'fecha')::date)
    on conflict (servicio_id, programacion_id, fecha) do nothing;
  end if;
  return '{"estado": "listo"}';
end $$;

create function app.atencion_pidio_hoy(p public.atencion_personas) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select from public.atencion_casos c, app.zona_horaria_servicio(p.servicio_id) z
                  where c.persona_id = p.id and c.servicio_id = p.servicio_id and c.motivo = 'fecha_cirugia'
                    and (c.escrito_en at time zone z)::date = (now() at time zone z)::date)
$$;

create function app.atencion_quiere_fecha(p_canal bytea, p_persona uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.atencion_personas := app.atencion_persona_de(p_canal, p_persona);
begin
  if p.id is null then
    return null;
  end if;
  if p.telefono is null or coalesce(app.atencion_cirugia_de(p) ->> 'estado', '') not in ('espera', 'pasada') then
    raise exception 'Falta lo que pide' using errcode = '22023';
  end if;
  -- Dos toques a la vez: uno espera al otro.
  perform from public.atencion_personas x where x.id = p.id and x.servicio_id = p.servicio_id for update;
  if app.atencion_pidio_hoy(p) then
    return '{"estado": "listo"}';
  end if;
  insert into public.atencion_casos as c (unidad_id, servicio_id, persona_id, motivo, veces)
  values (p.unidad_id, p.servicio_id, p.id, 'fecha_cirugia',
          1 + coalesce((select x.veces from public.atencion_casos x
                         where x.persona_id = p.id and x.servicio_id = p.servicio_id and x.motivo = 'fecha_cirugia'
                         order by x.escrito_en desc limit 1), 0))
  on conflict (servicio_id, persona_id, motivo, queja_id) where atendido_en is null and respondido_en is null
  do update set veces = excluded.veces, escrito_en = now();
  return '{"estado": "listo"}';
end $$;

-- ── Lo que lee Quirófano ──────────────────────────────────────────────────────
create function app.fechas_vistas(p_programaciones uuid[]) returns table (programacion_id uuid, vista_en timestamptz)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  return query
  select f.programacion_id, f.vista_en from public.atencion_fechas_vistas f
    join public.programaciones_quirofano g on g.id = f.programacion_id and g.servicio_id = f.servicio_id
   where f.servicio_id = v_servicio and f.programacion_id = any (p_programaciones) and g.liberada_en is null
     and f.fecha = (g.inicio at time zone app.zona_horaria_servicio(v_servicio))::date;
end $$;

-- ── Lo que se le agrega a lo que ya leen el paciente y el jefe (1439) ─────────
do $$
declare
  f record;
  v text;
begin
  for f in select * from (values
    ('app.atencion_inicio(bytea, uuid)', $x$'comprobantes', (select$x$, $x$'cirugia', (select jsonb_build_object('estado', x -> 'estado', 'fecha', x -> 'fecha', 'faltan', x -> 'faltan', 'pidio', app.atencion_pidio_hoy(p))
                  from app.atencion_cirugia_de(p) x where x is not null and p.telefono is not null),
    $x$),
    ('app.atencion_caso_json(public.atencion_casos)', $x$'antes', (select$x$, $x$'veces', c.veces, 'cirugia', app.atencion_cirugia_de(p),
           $x$),
    -- Con fecha, o ya operado, no la busca. Si sus datos cambiaron en el expediente y ya no se encuentra, sigue en la lista.
    ('app.atencion_del_dia()', $x$    'casa', (select coalesce(jsonb_agg(app.atencion_caso_json(c) order by c.escrito_en), '[]') from public.atencion_casos c
              where $x$, '')) t(firma, antes_de, mas)
  loop
    v := pg_get_functiondef(f.firma::regprocedure);
    if length(v) - length(replace(v, f.antes_de, '')) <> length(f.antes_de) then
      raise exception '% ya no es la que se esperaba', f.firma;
    end if;
    if f.mas <> '' then
      execute replace(v, f.antes_de, f.mas || f.antes_de);
    else
      execute replace(v, f.antes_de, $x$    'casa', (select coalesce(jsonb_agg(d.caso order by d.caso ->> 'escrito_en'), '[]') from public.atencion_casos c, app.atencion_caso_json(c) d(caso)
              where not (c.motivo = 'fecha_cirugia'
                         and case when d.caso -> 'cirugia' ->> 'estado' is null
                                  then exists (select from public.atencion_personas q, app.atencion_pacientes_de(q) where q.id = c.persona_id and q.servicio_id = c.servicio_id)
                                  else d.caso -> 'cirugia' ->> 'estado' = 'con_fecha' end) and $x$);
    end if;
  end loop;
end $$;

-- ── En vivo ───────────────────────────────────────────────────────────────────
create trigger en_vivo after insert on public.atencion_fechas_vistas for each row execute function app.en_vivo_avisar('-');
do $$
declare
  v text := pg_get_functiondef('app.en_vivo_version()'::regprocedure);
  v_fin constant text := 'from public.atencion_quejas x
      where x.servicio_id = v_servicio)';
begin
  if position(v_fin in v) = 0 then
    raise exception 'app.en_vivo_version ya no es la que se esperaba';
  end if;
  execute replace(v, v_fin, v_fin || ',
    (select count(*)::text from public.atencion_fechas_vistas x where x.servicio_id = v_servicio and x.vista_en > v_desde)');
end $$;

-- ── Permisos ──────────────────────────────────────────────────────────────────
revoke all on function app.atencion_pacientes_de(public.atencion_personas), app.atencion_defuncion(uuid, uuid[]), app.atencion_cirugia_de(public.atencion_personas),
  app.atencion_pidio_hoy(public.atencion_personas), app.atencion_vio_fecha(bytea, uuid), app.atencion_quiere_fecha(bytea, uuid),
  app.fechas_vistas(uuid[]) from public, anon, authenticated, service_role;
grant execute on function app.atencion_vio_fecha(bytea, uuid), app.atencion_quiere_fecha(bytea, uuid) to service_role;
grant execute on function app.fechas_vistas(uuid[]) to authenticated;
