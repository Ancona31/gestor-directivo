-- 1448 · Atención a pacientes, 4 de 8: «Tuve un problema con mi médico», la solicitud de cambio de médico tratante y las Quejas
-- del jefe (docs/especificacion/atencion-a-pacientes.md §3.5, §4 y §5).
--
--  · atencion_quejas: cada queja con su folio, que empieza cada año, y el médico. Si pide cambiar de médico, ahí mismo quedan el
--    motivo y la huella de la dirección de su solicitud, que vence a los 30 días. Solo las lee el jefe.
--  · Su folio (2026-118-K7QX) termina en cuatro letras o números al azar. Al volver, el paciente ve su queja solo si lo da, y tiene
--    cinco intentos al día; app.atencion_inicio no dice nada de ella.
--  · Cada una entra a la lista del jefe como su propio caso «conflicto», con su respuesta y, si lo pide, su turno.
--  · Nada de Incapacidad cuenta como queja.
--
-- Firmas, SOLO service_role (p_canal: la huella de la dirección del paciente; de ella sale el servicio):
--   app.atencion_queja(p_canal bytea, p_persona uuid, p_medico uuid, p_texto text) → jsonb. {estado, id}. Repetida el mismo día, la misma.
--   app.atencion_ver_queja(p_canal bytea, p_persona uuid, p_folio text) → jsonb. {estado: listo | no | espera, id}. Basta con lo último del folio.
--   app.atencion_su_queja(p_canal bytea, p_persona uuid, p_queja uuid) → jsonb. {id, anio, numero, clave, medico, cambio, version_clave, respuesta}.
--   app.atencion_cambio_de_medico(p_canal bytea, p_persona uuid, p_queja uuid, p_motivo text, p_hash bytea, p_version integer) → jsonb.
--   app.atencion_turno_queja(p_canal bytea, p_persona uuid, p_queja uuid) → jsonb. {turno: n | null}.
--   app.atencion_documento(p_hash bytea, p_ip text) (1440) abre también la solicitud, con tipo «cambio». La hoja pasa por otras manos:
--     su folio va sin lo último.
--   app.atencion_inicio (1439): lo que el jefe contestó a una queja ya no sale ahí, sino con ella.
-- [jefatura]:
--   app.atencion_del_dia() (1432) agrega `quejas`, lo de app.atencion_quejas_del_mes(mes): {anio, desde, primera, total, mes: […]}. El caso agrega `queja` y su médico.

create function app.atencion_clave_de_folio() returns text
language sql volatile set search_path = pg_catalog, pg_temp as $$
  -- Sin vocales ni lo que se confunde al leerlo: no salen palabras.
  select string_agg(substr('BCDFGHJKMNPQRSTVWXZ23456789', get_byte(b, i) % 27 + 1, 1), '')
    from (select uuid_send(gen_random_uuid()) b) x, generate_series(0, 3) i
$$;

create table public.atencion_quejas (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  persona_id uuid not null,
  medico_id uuid not null,
  anio integer not null check (anio between 2026 and 2200),
  numero integer not null check (numero > 0),
  clave text not null check (clave ~ '^[BCDFGHJKMNPQRSTVWXZ2-9]{4}$'),
  fecha date not null,
  texto text not null check (texto = trim(texto) and length(texto) between 3 and 600),
  cambio_motivo text check (cambio_motivo = trim(cambio_motivo) and length(cambio_motivo) between 3 and 400),
  cambio_fecha date,
  cambio_vence date check (cambio_vence >= cambio_fecha),
  token_hash bytea check (length(token_hash) = 32),
  version_clave integer check (version_clave between 1 and 32767),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (persona_id, servicio_id) references public.atencion_personas (id, servicio_id),
  -- Con la unidad: sigue diciendo de quién fue aunque el médico cambie de servicio.
  foreign key (medico_id, unidad_id) references public.personal (id, unidad_id),
  unique (servicio_id, anio, numero),
  unique (token_hash, servicio_id),
  unique (id, servicio_id),
  check (num_nulls(cambio_motivo, cambio_fecha, cambio_vence, token_hash, version_clave) in (0, 5))
);
create index atencion_quejas_persona on public.atencion_quejas (persona_id, servicio_id);
create index atencion_quejas_medico on public.atencion_quejas (medico_id, unidad_id);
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
-- Uno abierto por persona y motivo; de las quejas, uno por cada una.
drop index public.atencion_casos_abierto;
create unique index atencion_casos_abierto on public.atencion_casos (servicio_id, persona_id, motivo, queja_id) nulls not distinct
  where atendido_en is null and respondido_en is null;
do $$
declare
  f regprocedure;
  v text;
  v_antes constant text := 'on conflict (servicio_id, persona_id, motivo)';
begin
  foreach f in array array['app.atencion_escribir(bytea, uuid, public.motivo_turno, text, boolean)', 'app.atencion_turno_incapacidad(bytea, uuid, text)']::regprocedure[] loop
    v := pg_get_functiondef(f);
    if position(v_antes in v) = 0 then
      raise exception '% ya no es la que se esperaba', f;
    end if;
    execute replace(v, v_antes, 'on conflict (servicio_id, persona_id, motivo, queja_id)');
  end loop;
end $$;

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
create function app.atencion_queja(p_canal bytea, p_persona uuid, p_medico uuid, p_texto text) returns jsonb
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
  if coalesce(length(v_texto), 0) not between 3 and 600 or p.telefono is null or not app.medico_tratante_valido(p_medico, p.servicio_id) then
    raise exception 'Falta lo que pide' using errcode = '22023';
  end if;
  v_hoy := (now() at time zone app.zona_horaria_servicio(p.servicio_id))::date;
  -- Dos envíos a la vez de la misma persona: uno espera al otro.
  perform from public.atencion_personas x where x.id = p.id and x.servicio_id = p.servicio_id for update;
  select q.id into v_queja from public.atencion_quejas q where q.persona_id = p.id and q.servicio_id = p.servicio_id and q.fecha = v_hoy
     and q.medico_id = p_medico and q.texto = v_texto;
  if found then
    return jsonb_build_object('estado', 'listo', 'id', v_queja);
  end if;
  if not app.atencion_cabe('atencion_queja:' || p.id, 5, interval '1 day') then
    return '{"estado": "espera"}';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('atencion:queja:' || p.servicio_id::text, 0));
  insert into public.atencion_quejas (unidad_id, servicio_id, persona_id, medico_id, anio, clave, numero, fecha, texto)
  select p.unidad_id, p.servicio_id, p.id, p_medico, extract(year from v_hoy)::integer, app.atencion_clave_de_folio(),
         (select coalesce(max(x.numero), 0) + 1 from public.atencion_quejas x
           where x.servicio_id = p.servicio_id and x.anio = extract(year from v_hoy)::integer), v_hoy, v_texto
  returning id into v_queja;
  insert into public.atencion_casos (unidad_id, servicio_id, persona_id, motivo, texto, queja_id)
  values (p.unidad_id, p.servicio_id, p.id, 'conflicto', v_texto, v_queja);
  return jsonb_build_object('estado', 'listo', 'id', v_queja);
end $$;

-- Contesta igual si no tiene ninguna. El que acierta no gasta intento.
create function app.atencion_ver_queja(p_canal bytea, p_persona uuid, p_folio text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.atencion_personas := app.atencion_persona_de(p_canal, p_persona);
  v_folio text := upper(regexp_replace(left(p_folio, 40), '[^[:alnum:]]', '', 'g'));
  v_intentos text;
  v_queja uuid;
begin
  if p.id is null then
    return null;
  end if;
  -- La huella, como app.atencion_cabe: así la limpia la tarea diaria.
  v_intentos := 'atencion:' || encode(sha256(convert_to('atencion_folio:' || p.id, 'UTF8')), 'hex');
  -- De uno en uno: muchos a la vez tampoco pasan de cinco.
  perform from public.atencion_personas x where x.id = p.id and x.servicio_id = p.servicio_id for update;
  if app.cuenta_reciente(v_intentos, interval '1 day') >= 5 then
    return '{"estado": "espera"}';
  end if;
  select q.id into v_queja from public.atencion_quejas q
   where q.persona_id = p.id and q.servicio_id = p.servicio_id and v_folio in (q.clave, q.anio::text || q.numero || q.clave)
   order by q.anio desc, q.numero desc limit 1;
  if v_queja is null then
    perform app.sumar_al_minuto(v_intentos);
    return '{"estado": "no"}';
  end if;
  return jsonb_build_object('estado', 'listo', 'id', v_queja);
end $$;

-- La que ya abrió con su folio, o la que acaba de mandar: el servidor lo lleva firmado.
create function app.atencion_su_queja(p_canal bytea, p_persona uuid, p_queja uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('id', q.id, 'anio', q.anio, 'numero', q.numero, 'clave', q.clave, 'medico', m.nombre_completo,
           'cambio', q.cambio_motivo is not null,
           'version_clave', case when q.cambio_vence >= (now() at time zone app.zona_horaria_servicio(q.servicio_id))::date then q.version_clave end,
           'respuesta', (select jsonb_build_object('texto', c.respuesta, 'en', c.respondido_en) from public.atencion_casos c
                          where c.queja_id = q.id and c.servicio_id = q.servicio_id and c.respondido_en is not null
                          order by c.respondido_en desc limit 1))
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
  -- Un turno enseña al jefe un solo asunto: si ya era de otra queja suya, esta sigue a la vista en su lista.
  insert into public.atencion_casos as c (unidad_id, servicio_id, persona_id, motivo, texto, queja_id, turno_id)
  values (p.unidad_id, p.servicio_id, p.id, 'conflicto', q.texto, q.id,
          case when not exists (select from public.atencion_casos x where x.turno_id = t.id and x.servicio_id = t.servicio_id and x.queja_id <> q.id)
               then app.atencion_turno_para(t, p.id, 'conflicto') end)
  on conflict (servicio_id, persona_id, motivo, queja_id) where atendido_en is null and respondido_en is null
  do update set turno_id = excluded.turno_id;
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
    'primera', (select min(q.fecha) from public.atencion_quejas q where q.servicio_id = j.servicio_id),
    'total', (select count(*) from public.atencion_quejas q where q.servicio_id = j.servicio_id and q.anio = v_anio),
    'mes', (select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'numero', q.numero, 'clave', q.clave, 'fecha', q.fecha, 'texto', q.texto,
                     'medico', m.nombre_completo, 'medico_id', q.medico_id, 'motivo', q.cambio_motivo,
                     'version_clave', case when q.cambio_vence >= v_hoy then q.version_clave end,
                     'nombre', p.nombre, 'nss', p.nss, 'agregado', p.agregado, 'telefono', p.telefono) order by q.numero desc), '[]')
              from public.atencion_quejas q
              join public.atencion_personas p on p.id = q.persona_id and p.servicio_id = q.servicio_id
              join public.personal m on m.id = q.medico_id and m.unidad_id = q.unidad_id
             where q.servicio_id = j.servicio_id and q.fecha >= v_mes and q.fecha < (v_mes + interval '1 month')::date));
end $$;
comment on function app.atencion_quejas_del_mes(date) is '[jefatura] Las quejas de un mes de su servicio (sin mes, o con uno que no llega, el de hoy) y cuántas van en ese año.';

-- ── Lo que se le agrega a lo que ya leen el paciente y el jefe (1439, 1440) ───
do $$
declare
  f record;
  v text;
begin
  for f in select * from (values
    ('app.atencion_inicio(bytea, uuid)', $x$order by c.respondido_en desc limit 1),$x$, $x$and c.motivo::text <> 'conflicto' $x$),
    ('app.atencion_caso_json(public.atencion_casos)', $x$'antes', (select$x$, $x$'queja', (select jsonb_build_object('id', q.id, 'medico', m.nombre_completo, 'cambio', q.cambio_motivo is not null,
             'version_clave', case when q.cambio_vence >= (now() at time zone app.zona_horaria_servicio(q.servicio_id))::date then q.version_clave end)
                      from public.atencion_quejas q join public.personal m on m.id = q.medico_id and m.unidad_id = q.unidad_id
                     where q.id = c.queja_id and q.servicio_id = c.servicio_id),
           $x$),
    ('app.atencion_del_dia()', $x$'dias', (select$x$, $x$'quejas', app.atencion_quejas_del_mes(),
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
revoke all on function app.atencion_quejas_del_mes(date), app.atencion_clave_de_folio() from public, anon, authenticated, service_role;
grant execute on function app.atencion_quejas_del_mes(date) to authenticated;
revoke all on function app.atencion_queja(bytea, uuid, uuid, text), app.atencion_cambio_de_medico(bytea, uuid, uuid, text, bytea, integer),
  app.atencion_turno_queja(bytea, uuid, uuid), app.atencion_ver_queja(bytea, uuid, text), app.atencion_su_queja(bytea, uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function app.atencion_queja(bytea, uuid, uuid, text), app.atencion_cambio_de_medico(bytea, uuid, uuid, text, bytea, integer),
  app.atencion_turno_queja(bytea, uuid, uuid), app.atencion_ver_queja(bytea, uuid, text), app.atencion_su_queja(bytea, uuid, uuid) to service_role;
