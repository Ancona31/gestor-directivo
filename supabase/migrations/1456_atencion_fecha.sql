-- 1456 · Atención a pacientes, 5 de 8: «Mi fecha de cirugía», «Buscan fecha» y el ojito de Quirófano
-- (docs/especificacion/atencion-a-pacientes.md §3.6 y §5).
--
--  · El paciente lee en qué va su cirugía, qué le falta y la fecha probable; nunca la causa de una suspensión, la operación, la
--    hora ni la sala. Si no se encuentra, un mismo mensaje.
--  · «Quiero mi fecha», una vez al día: queda como caso `fecha_cirugia`, con cuántas veces la ha pedido. Sale de la lista del
--    jefe cuando ya hay fecha.
--  · atencion_fechas_vistas: qué fecha vio y cuándo. Al mover la cirugía la fecha es otra y el ojito se apaga solo.
--
-- Firmas, SOLO service_role (p_canal: la huella de la dirección del paciente; de ella sale el servicio):
--   app.atencion_vio_fecha(p_canal bytea, p_persona uuid) → jsonb. {estado}.
--   app.atencion_quiere_fecha(p_canal bytea, p_persona uuid) → jsonb. {estado}. Repetida el mismo día, la misma.
--   app.atencion_entrar (1439) recibe el aparato.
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

-- ── Quién es ──────────────────────────────────────────────────────────────────
create function app.nombre_clave(t text) returns text
language sql immutable parallel safe set search_path = pg_catalog, public, pg_temp as $$
  select string_agg(x, ' ' order by x) from regexp_split_to_table(app.nombre_busqueda(t), '\s+') x
$$;

create function app.nombre_palabras(t text) returns text[]
language sql immutable parallel safe set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(array_agg(distinct x), '{}') from regexp_split_to_table(app.nombre_busqueda(t), '[\s.,;''’-]+') x
   where x <> all (array['', 'DE', 'DEL', 'LA', 'LAS', 'LOS', 'Y'])
$$;

create function app.mismo_nombre(p_uno text, p_otro text) returns boolean
language sql immutable parallel safe set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(n.corto <@ n.largo and (select count(*) >= 2 from unnest(n.corto) x where length(x) >= 2), false)
    from (select case when cardinality(a) <= cardinality(b) then a else b end as corto, case when cardinality(a) <= cardinality(b) then b else a end as largo
            from app.nombre_palabras(p_uno) a, app.nombre_palabras(p_otro) b) n
$$;

alter table public.atencion_personas add column aparato bytea check (length(aparato) = 32);
comment on column public.atencion_personas.aparato is 'Huella del aparato con que entró.';
alter table public.atencion_personas drop constraint atencion_personas_servicio_id_nss_curp_nombre_clave_key;
alter table public.atencion_personas add constraint atencion_personas_una unique (servicio_id, nss, nombre_clave, aparato);

create function app.atencion_las_mismas(p public.atencion_personas) returns setof uuid
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select q.id from public.atencion_personas q where q.servicio_id = p.servicio_id and q.nss = p.nss and q.nombre_clave = p.nombre_clave
$$;

-- El turno que pidió desde ahí: lo enseña el inicio.
alter table public.atencion_personas add column turno_id uuid;
alter table public.atencion_personas add constraint atencion_personas_turno foreign key (turno_id, servicio_id) references public.turnos (id, servicio_id);
create index atencion_personas_turno on public.atencion_personas (turno_id, servicio_id) where turno_id is not null;
create function app.atencion_tomar_turno(p public.atencion_personas, p_motivo public.motivo_turno) returns public.turnos
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  t public.turnos := app.tomar_turno(p.servicio_id, p.nss, p.curp, p.nombre, p_motivo, 'qr', false);
begin
  update public.atencion_personas x set turno_id = t.id where x.id = p.id and x.servicio_id = p.servicio_id and x.turno_id is distinct from t.id;
  return t;
end $$;

drop function app.atencion_entrar(bytea, text, text, text, text);
create function app.atencion_entrar(p_canal bytea, p_nombre text, p_nss text, p_curp text, p_ip text, p_aparato bytea default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e privado.atencion_enlaces := app.atencion_enlace_de(p_canal);
  v_origen text := coalesce(app.origen_de_ip(case when p_ip ~ '^[0-9a-fA-F:.]{2,45}$' then p_ip::inet end), 'sin_ip');
  v_nombre text := trim(regexp_replace(p_nombre, '\s+', ' ', 'g'));
  v_junto text := upper(regexp_replace(p_nss, '[\s-]', '', 'g'));
  -- «0000 00 0014 0F0000OR»: los 10 u 11 números y, si lo escribió, el agregado.
  v_agregado text := substring(v_junto from '^[0-9]{10,11}([1-6][MF][0-9]{4}(?:OR|ES|PE))$');
  v_nss text := app.nss_canonico(left(v_junto, length(v_junto) - coalesce(length(v_agregado), 0)));
  v_curp text := app.normalizar_curp(p_curp);
  v_clave text := app.nombre_clave(v_nombre);
  v_persona uuid;
begin
  if e.id is null then
    return jsonb_build_object('estado', case when app.oficial_enlace_inventado(p_ip) then 'no_disponible' else 'espera' end);
  end if;
  if length(v_nombre) not between 5 and 120 or position(' ' in v_nombre) = 0 or v_nss is null or not coalesce(app.curp_valida(v_curp), false) then
    raise exception 'Datos no válidos' using errcode = '22023';
  end if;
  if not app.atencion_cabe('atencion_entrar:' || e.servicio_id || ':' || v_origen, 120, interval '10 minutes') then
    return '{"estado": "espera"}';
  end if;
  select p.id into v_persona from public.atencion_personas p
   where p.servicio_id = e.servicio_id and p.nss = v_nss and p.nombre_clave = v_clave and p.aparato = p_aparato;
  if v_persona is null then
    if not (app.atencion_cabe('atencion_nueva:' || e.servicio_id || ':' || v_nss || ':' || v_origen, 6, interval '1 day')
            and app.atencion_cabe('atencion_nueva:' || e.servicio_id || ':' || v_nss, 30, interval '1 day')) then
      return '{"estado": "espera"}';
    end if;
    insert into public.atencion_personas (unidad_id, servicio_id, nombre, nombre_clave, nss, agregado, curp, aparato)
    values (e.unidad_id, e.servicio_id, v_nombre, v_clave, v_nss, v_agregado, v_curp, p_aparato)
    on conflict (servicio_id, nss, nombre_clave, aparato) do update set nombre = excluded.nombre returning id into v_persona;
  else
    -- Queda lo último que escribió.
    update public.atencion_personas p set agregado = coalesce(v_agregado, p.agregado), curp = v_curp
     where p.id = v_persona and p.servicio_id = e.servicio_id and (p.agregado, p.curp) is distinct from (coalesce(v_agregado, p.agregado), v_curp::char(18));
  end if;
  return jsonb_build_object('persona', v_persona);
end $$;

-- El turno: uno abierto por paciente.
update public.turnos t set cerrado_en = greatest(now(), t.tomado_en)
 where t.cerrado_en is null and t.nss is not null
   and exists (select from public.turnos o where o.jornada_id = t.jornada_id and o.nss = t.nss and o.cerrado_en is null and o.numero < t.numero
                  and app.nombre_clave(o.nombre) = app.nombre_clave(t.nombre));
drop index public.turnos_abierto_por_afiliacion;
create unique index turnos_abierto_por_afiliacion on public.turnos (jornada_id, nss, app.nombre_clave(nombre))
  where cerrado_en is null and nss is not null;

-- ── Su cirugía ────────────────────────────────────────────────────────────────
-- El paciente de esa persona. Es del hospital: pudo registrarlo otro servicio. Quien la usa solo mira las cirugías del suyo.
create function app.atencion_pacientes_de(p public.atencion_personas) returns setof uuid
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select (array_agg(pa.id))[1] from public.pacientes pa
   where pa.unidad_id = p.unidad_id and pa.nss = p.nss and pa.fusionado_en_id is null and app.mismo_nombre(pa.nombre_completo, p.nombre)
  having count(*) = 1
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
                         where x.persona_id in (select app.atencion_las_mismas(p)) and x.servicio_id = p.servicio_id and x.motivo = 'fecha_cirugia'
                         order by x.escrito_en desc limit 1), 0))
  on conflict (servicio_id, persona_id, motivo) where atendido_en is null and respondido_en is null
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
    ('app.tomar_turno(uuid, text, text, text, public.motivo_turno, public.canal_turno, boolean)', 't.curp is not distinct from v_curp',
     'app.nombre_clave(t.nombre) = app.nombre_clave(p_nombre)', true),
    ('app.atencion_queja(bytea, uuid, uuid, text, date)', 'x.nss = p.nss and x.curp = p.curp', 'x.id = p.id', true),
    ('app.atencion_queja(bytea, uuid, uuid, text, date)', 'El paciente es su afiliación y su CURP, aunque escriba su nombre de otro modo.', 'Una al día.', true),
    ('app.atencion_inicio(bytea, uuid)', $x$t.nss = p.nss and t.curp = p.curp and t.cerrado_en is null
                 and exists (select from public.atencion_casos c where c.turno_id = t.id and c.servicio_id = t.servicio_id and c.persona_id = p.id)$x$,
     't.id = p.turno_id and t.cerrado_en is null', true),
    ('app.atencion_escribir(bytea, uuid, public.motivo_turno, text, boolean)', $x$app.tomar_turno(p.servicio_id, p.nss, p.curp, p.nombre, p_motivo, 'qr', false)$x$, 'app.atencion_tomar_turno(p, p_motivo)', true),
    ('app.atencion_turno_incapacidad(bytea, uuid, text)', $x$app.tomar_turno(p.servicio_id, p.nss, p.curp, p.nombre, 'incapacidad', 'qr', false)$x$, $x$app.atencion_tomar_turno(p, 'incapacidad')$x$, true),
    ('app.atencion_turno_queja(bytea, uuid, uuid)', $x$app.tomar_turno(p.servicio_id, p.nss, p.curp, p.nombre, 'conflicto', 'qr', false)$x$, $x$app.atencion_tomar_turno(p, 'conflicto')$x$, true),
    -- El que dejaron desde otro aparato.
    ('app.atencion_caso_json(public.atencion_casos)', $x$'telefono_antes', p.telefono_antes$x$,
     $x$'telefono_antes', p.telefono_antes, 'telefono_otro', (select q.telefono from public.atencion_personas q
                         where q.id in (select app.atencion_las_mismas(p)) and q.servicio_id = p.servicio_id and q.telefono <> p.telefono
                         order by q.actualizado_en desc limit 1)$x$, true),
    -- Dos del mismo paciente el mismo día cuentan como una.
    ('app.fn_descartar_queja(uuid, boolean, jsonb, uuid)', '     where q.id = p_queja and q.servicio_id = j.servicio_id and (q.descartada_en is not null) <> p_descartada;',
     '      from public.atencion_quejas x join public.atencion_personas p on p.id = x.persona_id and p.servicio_id = x.servicio_id
     where x.id = p_queja and x.servicio_id = j.servicio_id and q.servicio_id = x.servicio_id and q.fecha = x.fecha
       and q.persona_id in (select app.atencion_las_mismas(p)) and q.descartada_en is not distinct from x.descartada_en
       and (q.descartada_en is not null) <> p_descartada;', true),
    ('app.atencion_queja(bytea, uuid, uuid, text, date)', '  insert into public.atencion_quejas (', $x$  if p.creado_en > now() - interval '1 day' and not app.atencion_cabe('atencion_queja:' || p.servicio_id || ':' || p.nss || ':' || p.nombre_clave, 5, interval '1 day') then
    return '{"estado": "espera"}';
  end if;
$x$, false),
    ('app.atencion_quejas_del_mes(date)', $x$'total', (select count(*) from public.atencion_quejas q where$x$, $x$'total', (select count(distinct (q.fecha, p.nss, p.nombre_clave)) from public.atencion_quejas q
                join public.atencion_personas p on p.id = q.persona_id and p.servicio_id = q.servicio_id where$x$, true),
    ('app.atencion_quejas_del_mes(date)', $x$'nombre', p.nombre,$x$, $x$'grupo', (select o.id from public.atencion_quejas o
                       where o.servicio_id = q.servicio_id and o.persona_id in (select app.atencion_las_mismas(p)) and o.fecha = q.fecha and o.descartada_en is null
                       order by o.numero limit 1),
                     'nombre', p.nombre,$x$, true),
    ('app.atencion_caso_json(public.atencion_casos)', 'x.persona_id = p.id and', 'x.persona_id in (select app.atencion_las_mismas(p)) and', true),
    ('app.atencion_inicio(bytea, uuid)', $x$'comprobantes', (select$x$, $x$'cirugia', (select jsonb_build_object('estado', x -> 'estado', 'fecha', x -> 'fecha', 'faltan', x -> 'faltan', 'pidio', app.atencion_pidio_hoy(p))
                  from app.atencion_cirugia_de(p) x where x is not null and p.telefono is not null),
    $x$, false),
    ('app.atencion_caso_json(public.atencion_casos)', $x$'antes', (select$x$, $x$'veces', c.veces, 'cirugia', app.atencion_cirugia_de(p),
           $x$, false),
    -- Con fecha, o ya operado, no la busca. Si sus datos cambiaron en el expediente y ya no se encuentra, sigue en la lista.
    ('app.atencion_del_dia()', $x$    'casa', (select coalesce(jsonb_agg(app.atencion_caso_json(c) order by c.escrito_en), '[]') from public.atencion_casos c
              where $x$, '', false)) t(firma, antes_de, mas, en_su_lugar)
  loop
    v := pg_get_functiondef(f.firma::regprocedure);
    if length(v) - length(replace(v, f.antes_de, '')) <> length(f.antes_de) then
      raise exception '% ya no es la que se esperaba', f.firma;
    end if;
    if f.en_su_lugar then
      execute replace(v, f.antes_de, f.mas);
    elsif f.mas <> '' then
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
revoke all on function app.nombre_clave(text), app.nombre_palabras(text), app.mismo_nombre(text, text), app.atencion_las_mismas(public.atencion_personas), app.atencion_tomar_turno(public.atencion_personas, public.motivo_turno),
  app.atencion_entrar(bytea, text, text, text, text, bytea), app.atencion_pacientes_de(public.atencion_personas), app.atencion_defuncion(uuid, uuid[]), app.atencion_cirugia_de(public.atencion_personas),
  app.atencion_pidio_hoy(public.atencion_personas), app.atencion_vio_fecha(bytea, uuid), app.atencion_quiere_fecha(bytea, uuid),
  app.fechas_vistas(uuid[]) from public, anon, authenticated, service_role;
grant execute on function app.atencion_entrar(bytea, text, text, text, text, bytea), app.atencion_vio_fecha(bytea, uuid), app.atencion_quiere_fecha(bytea, uuid) to service_role;
grant execute on function app.fechas_vistas(uuid[]) to authenticated;
