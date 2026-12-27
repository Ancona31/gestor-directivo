-- 1455 · Atención a pacientes, 4 de 8: «Tuve un problema con mi médico», la solicitud de cambio de médico tratante y las Quejas
-- del jefe (docs/especificacion/atencion-a-pacientes.md §3.5, §4 y §5).
--
--  · atencion_quejas: cada queja con su folio, que empieza cada año, y el médico. Si pide cambiar de médico, ahí mismo quedan el
--    motivo y la huella de la dirección de su solicitud, que vence a los 30 días. Solo las lee el jefe.
--  · Se manda solo con el QR de hoy y una por paciente al día. Lo decide la base, con el día del hospital: ni el QR de ayer ni una
--    página que se quedó abierta desde ayer sirven.
--  · El folio es del jefe y de la solicitud: al paciente no se le dice, y no se contesta por escrito.
--  · Quedan en su propia parte. En la lista de pacientes solo entra la de quien además sacó turno, por su turno (caso «conflicto»).
--  · El jefe puede descartar una: no se borra, pero deja de verse y de contar. Su número no se vuelve a usar.
--  · Nada de Incapacidad cuenta como queja.
--
-- Firmas, SOLO service_role (p_canal: la huella de la dirección del paciente; de ella sale el servicio):
--   app.atencion_queja(p_canal bytea, p_persona uuid, p_medico uuid, p_texto text, p_dia date) → jsonb. {estado: listo | qr | ya, id}.
--     p_dia: de qué día es el QR con que llegó, comprobado por el servidor; null, llegó sin él. Repetida igual, la misma.
--   app.atencion_su_queja(p_canal bytea, p_persona uuid, p_queja uuid) → jsonb. {id, medico, cambio, version_clave}.
--   app.atencion_cambio_de_medico(p_canal bytea, p_persona uuid, p_queja uuid, p_motivo text, p_hash bytea, p_version integer) → jsonb.
--   app.atencion_turno_queja(p_canal bytea, p_persona uuid, p_queja uuid) → jsonb. {turno: n | null}.
--   app.atencion_documento(p_hash bytea, p_ip text) (1440) abre también la solicitud, con tipo «cambio».
-- [jefatura]:
--   app.atencion_del_dia() (1432) agrega `quejas`, lo de app.atencion_quejas_del_mes(mes): {anio, desde, primera, total, mes: […]}. El caso agrega `queja` y su médico.
--   app.fn_descartar_queja(p_queja uuid, p_descartada boolean, p_visto jsonb, p_clave uuid) → jsonb. La quita o la regresa.
--   app.fn_contestar_caso (1439): una queja ya no se contesta por escrito.

create table public.atencion_quejas (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  persona_id uuid not null,
  medico_id uuid not null,
  anio integer not null check (anio between 2026 and 2200),
  numero integer not null check (numero > 0),
  fecha date not null,
  texto text not null check (texto = trim(texto) and length(texto) between 3 and 600),
  cambio_motivo text check (cambio_motivo = trim(cambio_motivo) and length(cambio_motivo) between 3 and 400),
  cambio_fecha date,
  cambio_vence date check (cambio_vence >= cambio_fecha),
  token_hash bytea check (length(token_hash) = 32),
  version_clave integer check (version_clave between 1 and 32767),
  descartada_en timestamptz,
  descartada_por uuid,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (persona_id, servicio_id) references public.atencion_personas (id, servicio_id),
  -- Con la unidad: sigue diciendo de quién fue aunque el médico cambie de servicio.
  foreign key (medico_id, unidad_id) references public.personal (id, unidad_id),
  foreign key (descartada_por, unidad_id) references public.personal (id, unidad_id),
  unique (servicio_id, anio, numero),
  unique (token_hash, servicio_id),
  unique (id, servicio_id),
  check ((descartada_en is null) = (descartada_por is null)),
  check (num_nulls(cambio_motivo, cambio_fecha, cambio_vence, token_hash, version_clave) in (0, 5))
);
create index atencion_quejas_persona on public.atencion_quejas (persona_id, servicio_id);
create index atencion_quejas_medico on public.atencion_quejas (medico_id, unidad_id);
create index atencion_quejas_descartada_por on public.atencion_quejas (descartada_por, unidad_id) where descartada_por is not null;
create trigger tocar before update on public.atencion_quejas for each row execute function app.tocar_fila();
alter table public.atencion_quejas enable row level security;
alter table public.atencion_quejas force row level security;
revoke all on public.atencion_quejas from public, anon, authenticated;
grant select on public.atencion_quejas to authenticated;
create policy atencion_quejas_leer_jefe on public.atencion_quejas for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.es_jefe()));
call auditoria.activar('public.atencion_quejas');
comment on table public.atencion_quejas is 'Quejas de pacientes, con su médico y, si lo pide, el cambio de médico tratante. Solo las lee el jefe.';

alter table public.atencion_casos add column queja_id uuid;
alter table public.atencion_casos add constraint atencion_casos_queja foreign key (queja_id, servicio_id) references public.atencion_quejas (id, servicio_id);
alter table public.atencion_casos add constraint atencion_casos_con_queja check ((queja_id is not null) = (motivo::text = 'conflicto'));
create index atencion_casos_queja on public.atencion_casos (queja_id, servicio_id) where queja_id is not null;

-- La solicitud de cambio, sin que el caso cambie, también tiene que verse en vivo.
create trigger en_vivo after insert or update on public.atencion_quejas for each row execute function app.en_vivo_avisar('-');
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
    (select count(*) || ''.'' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.atencion_quejas x
      where x.servicio_id = v_servicio)');
end $$;

-- ── El paciente ───────────────────────────────────────────────────────────────
create function app.atencion_queja(p_canal bytea, p_persona uuid, p_medico uuid, p_texto text, p_dia date) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.atencion_personas := app.atencion_persona_de(p_canal, p_persona);
  v_texto text := trim(p_texto);
  v_hoy date;
  v_queja uuid;
begin
  if p.id is null then
    return null;
  end if;
  v_hoy := (now() at time zone app.zona_horaria_servicio(p.servicio_id))::date;
  if p_dia is distinct from v_hoy then
    return '{"estado": "qr"}';
  end if;
  if coalesce(length(v_texto), 0) not between 3 and 600 or p.telefono is null or not app.medico_tratante_valido(p_medico, p.servicio_id) then
    raise exception 'Falta lo que pide' using errcode = '22023';
  end if;
  -- De una en una en el servicio: ni dos del mismo paciente a la vez, ni el mismo número.
  perform pg_advisory_xact_lock(hashtextextended('atencion:queja:' || p.servicio_id::text, 0));
  select q.id into v_queja from public.atencion_quejas q where q.persona_id = p.id and q.servicio_id = p.servicio_id and q.fecha = v_hoy
     and q.medico_id = p_medico and q.texto = v_texto;
  if found then
    return jsonb_build_object('estado', 'listo', 'id', v_queja);
  end if;
  -- El paciente es su afiliación y su CURP, aunque escriba su nombre de otro modo. La descartada también cuenta.
  if exists (select from public.atencion_quejas q join public.atencion_personas x on x.id = q.persona_id and x.servicio_id = q.servicio_id
              where q.servicio_id = p.servicio_id and q.fecha = v_hoy and x.nss = p.nss and x.curp = p.curp) then
    return '{"estado": "ya"}';
  end if;
  insert into public.atencion_quejas (unidad_id, servicio_id, persona_id, medico_id, anio, numero, fecha, texto)
  select p.unidad_id, p.servicio_id, p.id, p_medico, extract(year from v_hoy)::integer,
         (select coalesce(max(x.numero), 0) + 1 from public.atencion_quejas x
           where x.servicio_id = p.servicio_id and x.anio = extract(year from v_hoy)::integer), v_hoy, v_texto
  returning id into v_queja;
  return jsonb_build_object('estado', 'listo', 'id', v_queja);
end $$;

-- La que acaba de mandar: el servidor la lleva firmada.
create function app.atencion_su_queja(p_canal bytea, p_persona uuid, p_queja uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('id', q.id, 'medico', m.nombre_completo, 'cambio', q.cambio_motivo is not null,
           'version_clave', case when q.cambio_vence >= (now() at time zone app.zona_horaria_servicio(q.servicio_id))::date then q.version_clave end)
    from app.atencion_persona_de(p_canal, p_persona) p
    join public.atencion_quejas q on q.id = p_queja and q.persona_id = p.id and q.servicio_id = p.servicio_id
    join public.personal m on m.id = q.medico_id and m.unidad_id = q.unidad_id
$$;

create function app.atencion_cambio_de_medico(p_canal bytea, p_persona uuid, p_queja uuid, p_motivo text, p_hash bytea, p_version integer) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.atencion_personas := app.atencion_persona_de(p_canal, p_persona);
  v_motivo text := trim(p_motivo);
  v_hoy date;
begin
  if p.id is null then
    return null;
  end if;
  if coalesce(length(v_motivo), 0) not between 3 and 400
     or not exists (select from public.atencion_quejas q where q.id = p_queja and q.persona_id = p.id and q.servicio_id = p.servicio_id) then
    raise exception 'Falta lo que pide' using errcode = '22023';
  end if;
  v_hoy := (now() at time zone app.zona_horaria_servicio(p.servicio_id))::date;
  -- La que ya hizo se queda como está.
  update public.atencion_quejas q
     set cambio_motivo = v_motivo, cambio_fecha = v_hoy, cambio_vence = v_hoy + 30, token_hash = p_hash, version_clave = p_version
   where q.id = p_queja and q.servicio_id = p.servicio_id and q.persona_id = p.id and q.cambio_motivo is null;
  return '{"estado": "listo"}';
end $$;

create function app.atencion_turno_queja(p_canal bytea, p_persona uuid, p_queja uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.atencion_personas := app.atencion_persona_de(p_canal, p_persona);
  q public.atencion_quejas;
  t public.turnos;
  v_turno uuid;
begin
  if p.id is null then
    return null;
  end if;
  select * into q from public.atencion_quejas x where x.id = p_queja and x.persona_id = p.id and x.servicio_id = p.servicio_id;
  if q.id is null or p.telefono is null then
    raise exception 'Falta lo que pide' using errcode = '22023';
  end if;
  if not app.atencion_cabe('atencion_escribir:' || p.id, 10, interval '1 day') then
    return '{"estado": "espera"}';
  end if;
  begin
    t := app.tomar_turno(p.servicio_id, p.nss, p.curp, p.nombre, 'conflicto', 'qr', false);
  exception when sqlstate 'GT001' or sqlstate 'GT002' then
    return '{"estado": "listo", "turno": null}';
  end;
  -- Si ya tenía turno por otra cosa, es ese, y su queja se queda solo en Quejas.
  v_turno := app.atencion_turno_para(t, p.id, 'conflicto');
  if v_turno is not null then
    insert into public.atencion_casos as c (unidad_id, servicio_id, persona_id, motivo, texto, queja_id, turno_id)
    values (p.unidad_id, p.servicio_id, p.id, 'conflicto', q.texto, q.id, v_turno)
    on conflict (servicio_id, persona_id, motivo) where atendido_en is null and respondido_en is null
    do update set texto = excluded.texto, queja_id = excluded.queja_id, turno_id = excluded.turno_id, escrito_en = now();
  end if;
  return jsonb_build_object('estado', 'listo', 'turno', t.numero);
end $$;

create or replace function app.atencion_documento(p_hash bytea, p_ip text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c record;
begin
  select k.unidad_id, k.servicio_id, k.persona_id, k.medico_id, k.anio, k.numero, k.fecha, k.vence, k.tipo, k.detalle, k.empresa, k.de, k.a into c
    from public.atencion_comprobantes k join public.servicios s on s.id = k.servicio_id and s.unidad_id = k.unidad_id and s.activo
   where k.token_hash = p_hash
  union all
  select q.unidad_id, q.servicio_id, q.persona_id, q.medico_id, q.anio, q.numero, q.cambio_fecha, q.cambio_vence, 'cambio', q.cambio_motivo, null, null, null
    from public.atencion_quejas q join public.servicios s on s.id = q.servicio_id and s.unidad_id = q.unidad_id and s.activo
   where q.token_hash = p_hash;
  if not found then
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

-- ── Las quejas, para el jefe ──────────────────────────────────────────────────
create function app.atencion_quejas_del_mes(p_mes date default null) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  v_hoy date := (now() at time zone app.zona_horaria_servicio(j.servicio_id))::date;
  v_mes date := date_trunc('month', greatest(least(coalesce(p_mes, v_hoy), v_hoy), '2026-01-01'))::date;
  v_anio integer := extract(year from v_mes);
begin
  return jsonb_build_object('anio', v_anio, 'desde', v_mes,
    'primera', (select min(q.fecha) from public.atencion_quejas q where q.servicio_id = j.servicio_id and q.descartada_en is null),
    'total', (select count(*) from public.atencion_quejas q where q.servicio_id = j.servicio_id and q.anio = v_anio and q.descartada_en is null),
    'mes', (select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'numero', q.numero, 'fecha', q.fecha, 'texto', q.texto,
                     'medico', m.nombre_completo, 'medico_id', q.medico_id, 'motivo', q.cambio_motivo,
                     'version_clave', case when q.cambio_vence >= v_hoy then q.version_clave end,
                     'nombre', p.nombre, 'nss', p.nss, 'agregado', p.agregado, 'telefono', p.telefono) order by q.numero desc), '[]')
              from public.atencion_quejas q
              join public.atencion_personas p on p.id = q.persona_id and p.servicio_id = q.servicio_id
              join public.personal m on m.id = q.medico_id and m.unidad_id = q.unidad_id
             where q.servicio_id = j.servicio_id and q.descartada_en is null and q.fecha >= v_mes and q.fecha < (v_mes + interval '1 month')::date));
end $$;
comment on function app.atencion_quejas_del_mes(date) is '[jefatura] Las quejas de un mes de su servicio (sin mes, o con uno que no llega, el de hoy) y cuántas van en ese año, sin las descartadas.';

create function app.fn_descartar_queja(p_queja uuid, p_descartada boolean, p_visto jsonb default null, p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  v_nuevo jsonb := jsonb_build_object('descartada', p_descartada);
  v_previo jsonb := app.guardado_repetido(p_clave, 'descartar_queja', jsonb_build_object('queja', p_queja, 'nuevo', v_nuevo, 'visto', p_visto));
  v_ahora jsonb;
  v_columnas constant jsonb := '{"descartada": ["descartada_en"]}';
begin
  if p_descartada is null then
    raise exception 'Falta si se descarta' using errcode = '22023';
  end if;
  select jsonb_build_object('descartada', q.descartada_en is not null) into v_ahora
    from public.atencion_quejas q where q.id = p_queja and q.servicio_id = j.servicio_id for update;
  if not found then
    raise exception 'Esa queja no existe' using errcode = 'P0002';
  end if;
  if v_previo is not null then
    perform app.revisar_repetido('public.atencion_quejas', p_queja, v_ahora, v_nuevo, v_columnas);
    return v_previo;
  end if;
  if app.revisar_guardado('acceso', 'public.atencion_quejas', p_queja, p_visto, v_ahora, v_nuevo, v_columnas) <> 'igual' then
    update public.atencion_quejas q
       set descartada_en = case when p_descartada then now() end, descartada_por = case when p_descartada then j.id end
     where q.id = p_queja and q.servicio_id = j.servicio_id and (q.descartada_en is not null) <> p_descartada;
  end if;
  return app.guardado_listo(p_clave, jsonb_build_object('antes', v_ahora));
end $$;
comment on function app.fn_descartar_queja(uuid, boolean, jsonb, uuid) is '[jefatura] Quita una queja de la lista y de las cuentas, o la regresa. guardado: compara si estaba descartada (p_visto) con lo vigente.';

-- ── Lo que se le agrega a lo que ya lee y hace el jefe (1432, 1439) ───
do $$
declare
  f record;
  v text;
begin
  for f in select * from (values
    ('app.fn_contestar_caso(uuid, text, text, uuid)', $x$  if c.respuesta is distinct from p_visto then$x$, $x$  if c.queja_id is not null then
    raise exception 'Una queja no se contesta por escrito' using errcode = '22023';
  end if;
$x$),
    ('app.atencion_caso_json(public.atencion_casos)', $x$'antes', (select$x$, $x$'queja', (select jsonb_build_object('id', q.id, 'medico', m.nombre_completo, 'cambio', q.cambio_motivo is not null,
             'version_clave', case when q.cambio_vence >= (now() at time zone app.zona_horaria_servicio(q.servicio_id))::date then q.version_clave end)
                      from public.atencion_quejas q join public.personal m on m.id = q.medico_id and m.unidad_id = q.unidad_id
                     where q.id = c.queja_id and q.servicio_id = c.servicio_id),
           $x$),
    ('app.atencion_del_dia()', $x$'dias', (select$x$, $x$'quejas', app.atencion_quejas_del_mes(),
    $x$),
    -- La de quien tuvo turno y ese día ya no pasó sigue en Quejas.
    ('app.atencion_del_dia()', $x$and not exists (select from public.turnos t join$x$, $x$and c.queja_id is null
                $x$)) t(firma, antes_de, mas)
  loop
    v := pg_get_functiondef(f.firma::regprocedure);
    if length(v) - length(replace(v, f.antes_de, '')) <> length(f.antes_de) then
      raise exception '% ya no es la que se esperaba', f.firma;
    end if;
    execute replace(v, f.antes_de, f.mas || f.antes_de);
  end loop;
end $$;

-- ── Permisos ──────────────────────────────────────────────────────────────────
revoke all on function app.atencion_quejas_del_mes(date), app.fn_descartar_queja(uuid, boolean, jsonb, uuid) from public, anon, authenticated, service_role;
grant execute on function app.atencion_quejas_del_mes(date), app.fn_descartar_queja(uuid, boolean, jsonb, uuid) to authenticated;
revoke all on function app.atencion_queja(bytea, uuid, uuid, text, date), app.atencion_cambio_de_medico(bytea, uuid, uuid, text, bytea, integer),
  app.atencion_turno_queja(bytea, uuid, uuid), app.atencion_su_queja(bytea, uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function app.atencion_queja(bytea, uuid, uuid, text, date), app.atencion_cambio_de_medico(bytea, uuid, uuid, text, bytea, integer),
  app.atencion_turno_queja(bytea, uuid, uuid), app.atencion_su_queja(bytea, uuid, uuid) to service_role;
