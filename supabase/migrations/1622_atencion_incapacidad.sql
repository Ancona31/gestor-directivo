-- 1622 · Atención a pacientes: Incapacidad (pedido 118; docs/especificacion/atencion-a-pacientes.md §3.4 y §4).
--
--  · atencion_comprobantes: los tres documentos para el médico tratante. Uno vigente por persona y tipo, que se corrige con el
--    mismo folio (INC-2026-043, por servicio y año). Vence a los 30 días.
--  · Su código QR lo abre sin cuenta: la base guarda solo la huella, como en las otras direcciones públicas.
--  · «¿Ya fue y no se resolvió?»: el turno con el jefe lleva en qué opción estaba (atencion_casos.opcion), sin escribir nada.
--    Sin turno no queda caso: quien solo consultó no sale en la lista del jefe.
--  · configuracion_servicio.atencion_textos: lo que cambió el jefe de cada opción; lo que falta, de fábrica, lo pone la app.
--
-- Firmas, SOLO service_role:
--   app.atencion_comprobante(p_canal, p_persona, p_tipo, p_medico, p_detalle text, p_empresa, p_de, p_a, p_id, p_hash, p_version) → jsonb.
--     {estado: 'listo'}; 'otro': ya hay uno con otro id, vuelve a leer; 'espera'.
--   app.atencion_turno_incapacidad(p_canal, p_persona, p_opcion) → jsonb. {estado: 'listo', turno: n | null}.
--   app.atencion_inicio (1621) agrega `medicos`, `textos` y `comprobantes` (con `id` y `version_clave`: el servidor los cambia por su dirección).
--   app.atencion_documento(p_hash bytea, p_ip text) → jsonb. {estado, documento, identidad}: lo que dice la hoja, y nada más.
-- [jefatura]:
--   app.atencion_del_dia() agrega `textos`; cada caso, `opcion` y `medico`.
--   app.fn_textos_de_incapacidad(p_nuevo jsonb, p_visto jsonb, p_clave uuid) → jsonb. {"<opción>": {donde, lleva, mas, obligatorio}}.

create table public.atencion_comprobantes (
  id uuid primary key,
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  persona_id uuid not null,
  tipo text not null check (tipo in ('error', 'dias', 'st2')),
  anio integer not null check (anio between 2026 and 2200),
  numero integer not null check (numero > 0),
  fecha date not null,
  vence date not null check (vence >= fecha),
  medico_id uuid not null,
  detalle text check (detalle = trim(detalle) and length(detalle) between 3 and 240),
  empresa text check (empresa = trim(empresa) and length(empresa) between 2 and 120),
  de date,
  a date,
  token_hash bytea not null check (length(token_hash) = 32),
  version_clave integer not null check (version_clave between 1 and 32767),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (persona_id, servicio_id) references public.atencion_personas (id, servicio_id),
  -- Con la unidad: sigue diciendo a quién se dirigió aunque el médico cambie de servicio.
  foreign key (medico_id, unidad_id) references public.personal (id, unidad_id),
  unique (servicio_id, anio, numero),
  unique (token_hash, servicio_id),
  check ((detalle is not null) = (tipo = 'error')),
  check ((empresa is null) = (tipo = 'st2')),
  check ((de is not null) = (tipo = 'dias') and (a is not null) = (tipo = 'dias') and a >= de)
);
create index atencion_comprobantes_persona on public.atencion_comprobantes (persona_id, servicio_id, tipo);
create index atencion_comprobantes_medico on public.atencion_comprobantes (medico_id, unidad_id);
create trigger tocar before update on public.atencion_comprobantes for each row execute function app.tocar_fila();
alter table public.atencion_comprobantes enable row level security;
alter table public.atencion_comprobantes force row level security;
revoke all on public.atencion_comprobantes from public, anon, authenticated;
grant select on public.atencion_comprobantes to authenticated;
create policy atencion_comprobantes_leer_jefe on public.atencion_comprobantes for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.es_jefe()));
call auditoria.activar('public.atencion_comprobantes');
comment on table public.atencion_comprobantes is 'Comprobantes de incapacidad que hace el paciente para su médico. Solo los lee el jefe.';

-- Al corregirlo puede cambiar de médico sin que el caso cambie: también tiene que verse en vivo.
create trigger en_vivo after insert or update on public.atencion_comprobantes for each row execute function app.en_vivo_avisar('-');
do $$
declare
  v text := pg_get_functiondef('app.en_vivo_version()'::regprocedure);
  v_fin constant text := 'from public.atencion_personas x
      where x.servicio_id = v_servicio)';
begin
  if position(v_fin in v) = 0 then
    raise exception 'app.en_vivo_version ya no es la que se esperaba';
  end if;
  execute replace(v, v_fin, v_fin || ',
    (select count(*) || ''.'' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.atencion_comprobantes x
      where x.servicio_id = v_servicio)');
end $$;

alter table public.atencion_casos alter column texto drop not null;
alter table public.atencion_casos add column opcion text check (opcion in ('pago', 'error', 'dias', 'st2'));
alter table public.atencion_casos add constraint atencion_casos_opcion check ((opcion is not null) = (motivo::text = 'incapacidad'));
alter table public.atencion_casos add constraint atencion_casos_texto check (texto is not null or opcion is not null);
comment on column public.atencion_casos.opcion is 'De Incapacidad, en cuál opción pidió su turno; no escribe nada más.';

alter table public.configuracion_servicio add column atencion_textos jsonb check (jsonb_typeof(atencion_textos) = 'object');
comment on column public.configuracion_servicio.atencion_textos is
  'Lo que cambió el jefe de cada opción de Incapacidad; la que falta, la de fábrica.';

-- ── El paciente ───────────────────────────────────────────────────────────────
create function app.atencion_comprobante(p_canal bytea, p_persona uuid, p_tipo text, p_medico uuid, p_detalle text, p_empresa text,
  p_de date, p_a date, p_id uuid, p_hash bytea, p_version integer) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.atencion_personas := app.atencion_persona_de(p_canal, p_persona);
  v_hoy date;
  c public.atencion_comprobantes;
  v_detalle text := case when p_tipo = 'error' then trim(p_detalle) end;
  v_empresa text := case when p_tipo <> 'st2' then trim(regexp_replace(p_empresa, '\s+', ' ', 'g')) end;
begin
  if p.id is null then
    return null;
  end if;
  v_hoy := (now() at time zone app.zona_horaria_servicio(p.servicio_id))::date;
  if p_tipo is null or p_tipo not in ('error', 'dias', 'st2') or not app.medico_tratante_valido(p_medico, p.servicio_id)
     or (p_tipo = 'error' and coalesce(length(v_detalle), 0) not between 3 and 240)
     or (p_tipo <> 'st2' and coalesce(length(v_empresa), 0) not between 2 and 120)
     or (p_tipo = 'dias' and (p_de is null or p_a is null or p_a < p_de or p_de < v_hoy - 3660 or p_a > v_hoy + 366)) then
    raise exception 'Falta lo que pide' using errcode = '22023';
  end if;
  if not app.atencion_cabe('atencion_comprobante:' || p.id, 20, interval '1 day') then
    return '{"estado": "espera"}';
  end if;
  -- Dos envíos a la vez de la misma persona: uno espera al otro.
  perform from public.atencion_personas x where x.id = p.id and x.servicio_id = p.servicio_id for update;
  select * into c from public.atencion_comprobantes x
   where x.persona_id = p.id and x.servicio_id = p.servicio_id and x.tipo = p_tipo and x.vence >= v_hoy
   order by x.creado_en desc limit 1;
  if c.id <> p_id then
    return '{"estado": "otro"}';
  end if;
  if c.id is not null then
    update public.atencion_comprobantes x
       set medico_id = p_medico, detalle = v_detalle, empresa = v_empresa,
           de = case when p_tipo = 'dias' then p_de end, a = case when p_tipo = 'dias' then p_a end,
           token_hash = p_hash, version_clave = p_version
     where x.id = c.id and x.servicio_id = p.servicio_id;
    return '{"estado": "listo"}';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('atencion:comprobante:' || p.servicio_id::text, 0));
  insert into public.atencion_comprobantes (id, unidad_id, servicio_id, persona_id, tipo, anio, numero, fecha, vence, medico_id, detalle, empresa,
    de, a, token_hash, version_clave)
  select p_id, p.unidad_id, p.servicio_id, p.id, p_tipo, extract(year from v_hoy)::integer,
         (select coalesce(max(x.numero), 0) + 1 from public.atencion_comprobantes x
           where x.servicio_id = p.servicio_id and x.anio = extract(year from v_hoy)::integer),
         v_hoy, v_hoy + 30, p_medico, v_detalle, v_empresa,
         case when p_tipo = 'dias' then p_de end, case when p_tipo = 'dias' then p_a end, p_hash, p_version;
  return '{"estado": "listo"}';
end $$;

create function app.atencion_turno_incapacidad(p_canal bytea, p_persona uuid, p_opcion text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.atencion_personas := app.atencion_persona_de(p_canal, p_persona);
  t public.turnos;
begin
  if p.id is null then
    return null;
  end if;
  if p_opcion is null or p_opcion not in ('pago', 'error', 'dias', 'st2') or p.telefono is null then
    raise exception 'Falta lo que pide' using errcode = '22023';
  end if;
  if not app.atencion_cabe('atencion_escribir:' || p.id, 10, interval '1 day') then
    return '{"estado": "espera"}';
  end if;
  begin
    t := app.tomar_turno(p.servicio_id, p.nss, p.curp, p.nombre, 'incapacidad', 'qr', false);
  exception when sqlstate 'GT001' or sqlstate 'GT002' then
    return '{"estado": "listo", "turno": null}';
  end;
  insert into public.atencion_casos as c (unidad_id, servicio_id, persona_id, motivo, opcion, turno_id)
  values (p.unidad_id, p.servicio_id, p.id, 'incapacidad', p_opcion, app.atencion_turno_para(t, p.id, 'incapacidad'))
  on conflict (servicio_id, persona_id, motivo) where atendido_en is null and respondido_en is null
  do update set opcion = excluded.opcion, turno_id = excluded.turno_id, escrito_en = now();
  return jsonb_build_object('estado', 'listo', 'turno', t.numero);
end $$;

-- Quién firma la hoja: los mismos renglones y logos de «Identidad», para quien no tiene sesión.
create function app.atencion_identidad(p_servicio uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'instituciones', case when jsonb_typeof(m -> 'instituciones') = 'array' then
        (select coalesce(jsonb_agg(btrim(x #>> '{}') order by n), '[]') from jsonb_array_elements(m -> 'instituciones') with ordinality a(x, n)
          where jsonb_typeof(x) = 'string' and app.renglon_identidad_valido(x, 90) and n <= 3) else '[]' end,
    'unidad', coalesce(case when jsonb_typeof(m -> 'unidad') = 'string' and app.renglon_identidad_valido(m -> 'unidad', 120)
                            then btrim(m ->> 'unidad') end, i.unidad),
    'servicio', i.servicio,
    'logo', case when app.ruta_logo_valida(p_servicio, 'principal', m #>> '{logo,ruta}') then m #>> '{logo,ruta}' end,
    'logo_secundario', case when app.ruta_logo_valida(p_servicio, 'secundario', m #>> '{logo_secundario,ruta}') then m #>> '{logo_secundario,ruta}' end)
    from (select s.nombre as servicio, u.nombre as unidad, coalesce(c.membrete, '{}') as m
            from public.servicios s
            join public.unidades u on u.id = s.unidad_id
            left join public.configuracion_servicio c on c.servicio_id = s.id and c.unidad_id = s.unidad_id
           where s.id = p_servicio) i
$$;

create function app.atencion_documento(p_hash bytea, p_ip text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c public.atencion_comprobantes;
begin
  select x.* into c from public.atencion_comprobantes x
    join public.servicios s on s.id = x.servicio_id and s.unidad_id = x.unidad_id and s.activo
   where x.token_hash = p_hash;
  if c.id is null then
    return jsonb_build_object('estado', case when app.oficial_enlace_inventado(p_ip) then 'no_disponible' else 'espera' end);
  end if;
  if c.vence < (now() at time zone app.zona_horaria_servicio(c.servicio_id))::date then
    return '{"estado": "no_disponible"}';
  end if;
  return jsonb_build_object('estado', 'abierta', 'identidad', app.atencion_identidad(c.servicio_id),
    'documento', (select jsonb_build_object('tipo', c.tipo, 'anio', c.anio, 'numero', c.numero, 'fecha', c.fecha, 'vence', c.vence,
                         'paciente', p.nombre, 'nss', p.nss, 'agregado', p.agregado, 'medico', m.nombre_completo,
                         'detalle', c.detalle, 'empresa', c.empresa, 'de', c.de, 'a', c.a)
                    from public.atencion_personas p, public.personal m
                   where p.id = c.persona_id and p.servicio_id = c.servicio_id and m.id = c.medico_id and m.unidad_id = c.unidad_id));
end $$;

-- Lo que se le agrega a lo que ya leen el paciente y el jefe (1621).
do $$
declare
  f record;
  v text;
begin
  for f in select * from (values
    ('app.atencion_inicio(bytea, uuid)', $x$'nombre', p.nombre, 'telefono'$x$, $x$
    'medicos', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'nombre', m.nombre_completo) order by m.nombre_completo), '[]')
                  from public.personal m where m.servicio_id = p.servicio_id and m.tipo = 'medico_base' and m.activo),
    'textos', (select c.atencion_textos from public.configuracion_servicio c where c.servicio_id = p.servicio_id),
    'comprobantes', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'version_clave', c.version_clave, 'tipo', c.tipo, 'medico', c.medico_id,
                        'detalle', c.detalle, 'empresa', c.empresa, 'de', c.de, 'a', c.a) order by c.anio desc, c.numero desc), '[]')
                       from public.atencion_comprobantes c
                      where c.persona_id = p.id and c.servicio_id = p.servicio_id and c.vence >= (v ->> 'hoy')::date),
    $x$),
    ('app.atencion_caso_json(public.atencion_casos)', $x$'antes', (select$x$, $x$'opcion', c.opcion,
           'medico', (select m.nombre_completo from public.atencion_comprobantes x join public.personal m on m.id = x.medico_id and m.unidad_id = x.unidad_id
                       where x.persona_id = c.persona_id and x.servicio_id = c.servicio_id and x.tipo = c.opcion
                         and x.vence >= (now() at time zone app.zona_horaria_servicio(x.servicio_id))::date order by x.anio desc, x.numero desc limit 1),
           $x$),
    ('app.atencion_del_dia()', $x$'dias', (select$x$, $x$'textos', (select c.atencion_textos from public.configuracion_servicio c where c.servicio_id = j.servicio_id),
    $x$)) t(firma, antes_de, mas)
  loop
    v := pg_get_functiondef(f.firma::regprocedure);
    if length(v) - length(replace(v, f.antes_de, '')) <> length(f.antes_de) then
      raise exception '% ya no es la que se esperaba', f.firma;
    end if;
    execute replace(v, f.antes_de, f.mas || f.antes_de);
  end loop;
end $$;

-- ── El jefe ───────────────────────────────────────────────────────────────────
create function app.fn_textos_de_incapacidad(p_nuevo jsonb, p_visto jsonb default null, p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  v_previo jsonb := app.guardado_repetido(p_clave, 'textos_de_incapacidad', jsonb_build_object('nuevo', p_nuevo, 'visto', p_visto));
  v_ahora jsonb;
  k text;
  x jsonb;
  v_columnas constant jsonb := '{"pago": ["atencion_textos"], "error": ["atencion_textos"], "dias": ["atencion_textos"], "st2": ["atencion_textos"]}';
begin
  if jsonb_typeof(p_nuevo) is distinct from 'object' or p_nuevo = '{}' then
    raise exception 'Falta el texto' using errcode = '22023';
  end if;
  for k, x in select * from jsonb_each(p_nuevo) loop
    if not v_columnas ? k or jsonb_typeof(x) <> 'object' or exists (select from jsonb_each(x) y where jsonb_typeof(y.value) <> 'string'
         or y.key not in ('donde', 'lleva', 'mas', 'obligatorio') or y.value #>> '{}' <> trim(y.value #>> '{}'))
       or coalesce(length(x ->> 'donde'), 0) not between 3 and 100 or length(x ->> 'lleva') > 300
       or length(x ->> 'mas') > (case k when 'pago' then 900 else 160 end)
       or (case when k = 'st2' then coalesce(length(x ->> 'obligatorio'), 0) not between 3 and 80 else x ? 'obligatorio' end) then
      raise exception 'Texto no válido' using errcode = '22023';
    end if;
  end loop;
  select '{"pago": null, "error": null, "dias": null, "st2": null}' || coalesce(c.atencion_textos, '{}') into v_ahora
    from public.configuracion_servicio c where c.servicio_id = j.servicio_id and c.unidad_id = j.unidad_id for update;
  if not found then
    raise exception 'El servicio no tiene configuración' using errcode = 'P0002';
  end if;
  if v_previo is not null then
    perform app.revisar_repetido('public.configuracion_servicio', j.servicio_id, v_ahora, p_nuevo, v_columnas);
    return v_previo;
  end if;
  if app.revisar_guardado('acceso', 'public.configuracion_servicio', j.servicio_id, p_visto, v_ahora, p_nuevo, v_columnas) <> 'igual' then
    update public.configuracion_servicio c set atencion_textos = coalesce(c.atencion_textos, '{}') || p_nuevo
     where c.servicio_id = j.servicio_id and c.unidad_id = j.unidad_id;
  end if;
  return app.guardado_listo(p_clave, jsonb_build_object('antes', v_ahora));
end $$;

-- ── Permisos ──────────────────────────────────────────────────────────────────
revoke all on function app.atencion_comprobante(bytea, uuid, text, uuid, text, text, date, date, uuid, bytea, integer),
  app.atencion_turno_incapacidad(bytea, uuid, text), app.atencion_identidad(uuid), app.atencion_documento(bytea, text),
  app.fn_textos_de_incapacidad(jsonb, jsonb, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_textos_de_incapacidad(jsonb, jsonb, uuid) to authenticated;
grant execute on function app.atencion_comprobante(bytea, uuid, text, uuid, text, text, date, date, uuid, bytea, integer),
  app.atencion_turno_incapacidad(bytea, uuid, text), app.atencion_documento(bytea, text) to service_role;
