-- 1334 · Quirófano: enlace público de la programación oficial del día (maqueta aprobada por Ángel el
-- 25-dic, «Con nombre completo»; docs/especificacion/quirofano-colegiada-mesa.md §11). No es el enlace
-- semanal de la colegiada (0993), que no cambia.
--
-- 1. privado.oficial_enlaces: uno vigente por liberación (los días que se liberaron juntos). La base
--    guarda SOLO el sha256 del token; el servidor lo deriva con su secreto (HMAC del id del enlace), así
--    el moderador puede volver a copiarlo sin que la base lo sepa nunca. Caduca a las 00:00 del día
--    siguiente al último que cubre, en la zona de la unidad. «Apagar» y «Cambiar» no borran: apagan.
--    Nace la primera vez que un moderador lo comparte; antes de liberar no puede existir.
-- 2. Lo que sale es lo de la maqueta y nada más: hora, sala, turno, nombre, cama o externo,
--    procedimiento, servicio, cirujano y anestesiólogo. Afiliación, agregado, edad, sexo, diagnóstico y
--    códigos NO salen de la base, ni siquiera dentro de lo que cambió (`oficial_cambios` los menciona en
--    su texto: por eso aquí se compara aparte, solo con lo que se ve).
--
-- Firmas:
--   app.oficial_enlace_de(p_dia date) → jsonb                                    [moderador]
--     {dias, liberada, caducado, caduca_en, apagado, enlace: {id, version_clave} | null}
--   app.fn_oficial_enlace(p_accion text, p_dia date, p_id uuid, p_hash bytea, p_version integer,
--                         p_visto uuid) → jsonb
--     'compartir' (el vigente; si nunca hubo, lo crea; si se apagó, sigue apagado), 'encender' (crea si
--     no hay), 'cambiar' (apaga el vigente y crea otro) y 'apagar'.                [moderador]
--     p_visto: el id del enlace que se tenía a la vista. Si ya es otro, «cambiar» y «apagar» no tocan nada
--     y contestan el de ahora con `choque`: nadie apaga sin querer el que otra persona acaba de compartir.
--   app.programacion_del_dia(p_hash bytea, p_ip text) → jsonb                    [SOLO service_role]
--     Con «publicada», `huella` y `faltan_ms` (hasta la medianoche de la unidad).
--   app.programacion_del_dia_huella(p_hash bytea, p_ip text) → text             [SOLO service_role]
--     Lo mismo que `huella`; nulo si ya no abre. Es lo que pregunta la página abierta.
--     {estado: 'espera' | 'no_disponible' | 'publicada', …}. Inexistente, apagado y caducado son iguales.

create table privado.oficial_enlaces (
  id uuid primary key,
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null,
  dias date[] not null check (cardinality(dias) between 1 and 20 and array_position(dias, null) is null),
  token_hash bytea not null unique check (length(token_hash) = 32),
  version_clave integer not null check (version_clave between 1 and 32767),
  creado_por uuid references public.personal (id),
  creado_en timestamptz not null default now(),
  caduca_en timestamptz not null,
  apagado_en timestamptz,
  apagado_por uuid references public.personal (id),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id)
);
create unique index oficial_enlaces_vigente on privado.oficial_enlaces (unidad_id, (dias[1]))
  where apagado_en is null;
alter table privado.oficial_enlaces enable row level security;
alter table privado.oficial_enlaces force row level security;
revoke all on privado.oficial_enlaces from public, anon, authenticated, service_role;
comment on table privado.oficial_enlaces is
  'Enlaces públicos de la programación oficial, uno vigente por liberación. Solo la huella del token (1334).';

-- ── Piezas internas ─────────────────────────────────────────────────────────────────────────────
-- Los días que se liberaron junto con ese (la misma persona, en el mismo toque). Nulo: no se ha liberado.
create or replace function app.oficial_liberados_juntos(p_unidad uuid, p_dia date) returns date[]
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select array_agg(y.fecha order by y.fecha)
    from public.mesa_liberaciones x
    join public.mesa_liberaciones y on y.unidad_id = x.unidad_id and y.version = 1
                                   and y.liberada_en = x.liberada_en and y.liberada_por = x.liberada_por
   where x.unidad_id = p_unidad and x.fecha = p_dia and x.version = 1
$$;
revoke all on function app.oficial_liberados_juntos(uuid, date) from public, anon, authenticated, service_role;

create or replace function app.oficial_enlace_json(p_unidad uuid, p_dias date[]) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'dias', coalesce(to_jsonb(p_dias), '[]'::jsonb), 'liberada', p_dias is not null,
    'caduca_en', c.en, 'caducado', coalesce(c.en <= app.oficial_ahora(p_unidad), false),
    'apagado', exists (select from privado.oficial_enlaces e where e.unidad_id = p_unidad and e.dias[1] = p_dias[1])
               and not exists (select from privado.oficial_enlaces e
                                where e.unidad_id = p_unidad and e.dias[1] = p_dias[1] and e.apagado_en is null),
    'enlace', (select jsonb_build_object('id', e.id, 'version_clave', e.version_clave)
                 from privado.oficial_enlaces e
                where e.unidad_id = p_unidad and e.dias[1] = p_dias[1] and e.apagado_en is null
                  and e.caduca_en > app.oficial_ahora(p_unidad)))
    from (select app.instante_en_unidad(p_unidad, p_dias[cardinality(p_dias)] + 1, 0) as en) c
$$;
revoke all on function app.oficial_enlace_json(uuid, date[]) from public, anon, authenticated, service_role;

-- ── Del moderador ───────────────────────────────────────────────────────────────────────────────
create or replace function app.oficial_enlace_de(p_dia date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
begin
  if p_dia is null then
    raise exception 'Elige el día' using errcode = '22023';
  end if;
  return app.oficial_enlace_json(m.unidad_id, app.oficial_liberados_juntos(m.unidad_id, p_dia));
end $$;
revoke all on function app.oficial_enlace_de(date) from public, anon, authenticated, service_role;
grant execute on function app.oficial_enlace_de(date) to authenticated;

create or replace function app.fn_oficial_enlace(p_accion text, p_dia date, p_id uuid default null,
                                                 p_hash bytea default null, p_version integer default null,
                                                 p_visto uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_dias date[];
  v_caduca timestamptz;
  v_vigente uuid;
  v_hubo boolean;
begin
  if p_accion is null or p_accion not in ('compartir', 'encender', 'cambiar', 'apagar') or p_dia is null then
    raise exception 'Acción inválida' using errcode = '22023';
  end if;
  -- De uno en uno por hospital: dos toques a la vez, un solo enlace.
  perform pg_advisory_xact_lock(hashtextextended('oficial_enlace:' || m.unidad_id, 0));
  v_dias := app.oficial_liberados_juntos(m.unidad_id, p_dia);
  if v_dias is null then
    raise exception 'Ese día todavía no se libera' using errcode = 'P0001';
  end if;
  select e.id into v_vigente from privado.oficial_enlaces e
   where e.unidad_id = m.unidad_id and e.dias[1] = v_dias[1] and e.apagado_en is null for update;
  v_hubo := exists (select from privado.oficial_enlaces e where e.unidad_id = m.unidad_id and e.dias[1] = v_dias[1]);
  if p_accion in ('apagar', 'cambiar') and v_vigente is distinct from p_visto then
    return app.oficial_enlace_json(m.unidad_id, v_dias) || jsonb_build_object('choque', true);
  end if;
  if p_accion in ('apagar', 'cambiar') and v_vigente is not null then
    update privado.oficial_enlaces set apagado_en = now(), apagado_por = m.id
     where id = v_vigente and unidad_id = m.unidad_id;
  end if;
  if p_accion = 'cambiar' or (p_accion = 'encender' and v_vigente is null) or (p_accion = 'compartir' and not v_hubo) then
    v_caduca := app.instante_en_unidad(m.unidad_id, v_dias[cardinality(v_dias)] + 1, 0);
    if v_caduca <= app.oficial_ahora(m.unidad_id) then
      raise exception 'Esa programación ya terminó' using errcode = 'P0001';
    end if;
    if p_id is null or p_hash is null or length(p_hash) <> 32 or p_version is null
       or p_version not between 1 and 32767 then
      raise exception 'Enlace inválido' using errcode = '22023';
    end if;
    insert into privado.oficial_enlaces (id, unidad_id, servicio_id, dias, token_hash, version_clave, creado_por, caduca_en)
    values (p_id, m.unidad_id, app.anfitrion_de(m.unidad_id), v_dias, p_hash, p_version, m.id, v_caduca);
  end if;
  return app.oficial_enlace_json(m.unidad_id, v_dias);
end $$;
revoke all on function app.fn_oficial_enlace(text, date, uuid, bytea, integer, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_oficial_enlace(text, date, uuid, bytea, integer, uuid) to authenticated;
comment on function app.fn_oficial_enlace(text, date, uuid, bytea, integer, uuid) is
  'guardado: cambiar y apagar comparan el enlace visto (p_visto) con el vigente y, si es otro, no tocan nada.';

-- ── La página pública ───────────────────────────────────────────────────────────────────────────
-- Una fila como sale al público: campo por campo, nunca la fila entera. `p_antes`: la misma cirugía en la
-- versión anterior; de ahí sale «Antes: 10:30». Lo que cambió y aquí no se ve (afiliación, diagnóstico…)
-- no se marca ni se menciona. Interna.
create or replace function app.oficial_fila_publica(f jsonb, p_antes jsonb, p_fecha date) returns jsonb
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
           'sala', f -> 'sala', 'turno', f -> 'turno', 'inicio', f -> 'inicio', 'fin', f -> 'fin',
           'servicio', f -> 'servicio', 'procedencia', f -> 'procedencia', 'paciente', f -> 'paciente',
           'procedimiento', f -> 'procedimiento', 'cirujano', f -> 'cirujano', 'anestesiologo', f -> 'anestesiologo',
           'marca', case
             when f -> 'marca' ->> 'tipo' in ('nueva', 'quitada') then jsonb_build_object('tipo', f -> 'marca' ->> 'tipo')
             when f -> 'marca' ->> 'tipo' = 'cambio' and z.antes <> '' then jsonb_build_object('tipo', 'cambio', 'antes', z.antes)
           end)
    from (select concat_ws('; ',
             case when (f ->> 'sala', f ->> 'turno') is distinct from (p_antes ->> 'sala', p_antes ->> 'turno')
                    then app.oficial_lugar(p_antes, p_fecha)
                  when f ->> 'inicio' is distinct from p_antes ->> 'inicio' then p_antes ->> 'inicio'
                  when f ->> 'fin' is distinct from p_antes ->> 'fin' then 'hasta las ' || (p_antes ->> 'fin') end,
             case when f ->> 'paciente' is distinct from p_antes ->> 'paciente' then coalesce(p_antes ->> 'paciente', 'sin nombre') end,
             case when f ->> 'procedimiento' is distinct from p_antes ->> 'procedimiento'
                    then coalesce(p_antes ->> 'procedimiento', 'sin procedimiento') end,
             case when f ->> 'servicio' is distinct from p_antes ->> 'servicio' then p_antes ->> 'servicio' end,
             case when f ->> 'cirujano' is distinct from p_antes ->> 'cirujano' then coalesce(p_antes ->> 'cirujano', 'sin cirujano') end)
             as antes) z
$$;
revoke all on function app.oficial_fila_publica(jsonb, jsonb, date) from public, anon, authenticated, service_role;

-- La huella de lo que enseña un enlace: cambia con la versión de cualquiera de sus días. Interna.
create or replace function app.oficial_enlace_huella(p_id uuid) returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select md5(e.id::text) || ':' || coalesce((select string_agg(l.fecha || 'v' || l.version, ',' order by l.fecha)
                                    from (select x.fecha, max(x.version) as version from public.mesa_liberaciones x
                                           where x.unidad_id = e.unidad_id and x.fecha = any (e.dias) group by x.fecha) l), '')
    from privado.oficial_enlaces e where e.id = p_id
$$;
revoke all on function app.oficial_enlace_huella(uuid) from public, anon, authenticated, service_role;

-- ¿Contesta a quien prueba enlaces que nunca existieron? 20 en 10 minutos por origen, entre las dos consultas.
-- Los que existen no llegan aquí. Interna.
create or replace function app.oficial_enlace_inventado(p_ip text) returns boolean
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_clave text := 'programacion_del_dia_fallo:' || coalesce(app.origen_de_ip(
    case when p_ip ~ '^[0-9a-fA-F:.]{2,45}$' then p_ip::inet end), 'sin_ip');
begin
  if app.cuenta_reciente(v_clave, interval '10 minutes') >= 20 then
    return false;
  end if;
  perform app.sumar_al_minuto(v_clave);
  return true;
end $$;
revoke all on function app.oficial_enlace_inventado(text) from public, anon, authenticated, service_role;

-- Para la página abierta, cada pocos segundos: ¿sigue vigente y es lo que ya enseña? Una búsqueda, sin datos y,
-- si el enlace existe, sin escribir. Nulo: ya no abre o nunca existió (y ese cuenta para el freno).
create or replace function app.programacion_del_dia_huella(p_hash bytea, p_ip text) returns text
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e privado.oficial_enlaces;
begin
  select * into e from privado.oficial_enlaces x where x.token_hash = p_hash;
  if e.id is null then
    perform app.oficial_enlace_inventado(p_ip);
    return null;
  end if;
  return case when e.apagado_en is null and e.caduca_en > app.oficial_ahora(e.unidad_id)
              then app.oficial_enlace_huella(e.id) end;
end $$;
revoke all on function app.programacion_del_dia_huella(bytea, text) from public, anon, authenticated, service_role;
grant execute on function app.programacion_del_dia_huella(bytea, text) to service_role;

create or replace function app.programacion_del_dia(p_hash bytea, p_ip text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_ip inet := case when p_ip ~ '^[0-9a-fA-F:.]{2,45}$' then p_ip::inet end;
  e privado.oficial_enlaces;
  v_ahora timestamptz;
  v_dias jsonb;
begin
  -- Primero el enlace: el vigente pasa siempre (en el hospital muchos salen por la misma dirección). El
  -- freno es para quien prueba enlaces que nunca existieron; uno apagado o caducado no cuenta.
  if p_hash is not null and length(p_hash) = 32 then
    select * into e from privado.oficial_enlaces x where x.token_hash = p_hash;
  end if;
  if e.id is null then
    return jsonb_build_object('estado', case when app.oficial_enlace_inventado(p_ip) then 'no_disponible' else 'espera' end);
  end if;
  v_ahora := app.oficial_ahora(e.unidad_id);
  if e.apagado_en is not null or e.caduca_en <= v_ahora then
    return jsonb_build_object('estado', 'no_disponible');
  end if;
  -- Cada día, hasta que termina, con la última versión liberada (cama y anestesiólogo, los de ahora).
  select jsonb_agg(jsonb_build_object(
           'fecha', d.f, 'festivo', l.contenido -> 'festivo', 'version', l.version, 'liberada_en', l.liberada_en,
           'por_liberar', jsonb_array_length(app.oficial_cambios(l.contenido -> 'filas', app.oficial_filas(e.unidad_id, d.f), d.f)) > 0,
           'filas', (select coalesce(jsonb_agg(app.oficial_fila_publica(x.f, a.f, d.f) order by x.n), '[]'::jsonb)
                       from jsonb_array_elements(app.oficial_al_dia(e.unidad_id, d.f, l.contenido -> 'filas', null))
                              with ordinality x (f, n)
                       left join lateral (select y as f from public.mesa_liberaciones w
                                            cross join lateral jsonb_array_elements(w.contenido -> 'filas') y
                                           where w.unidad_id = e.unidad_id and w.fecha = d.f and w.version = l.version - 1
                                             and y ->> 'clave' = x.f ->> 'clave'
                                             and coalesce(y -> 'marca' ->> 'tipo', '') <> 'quitada' limit 1) a on true))
         order by d.f)
    into v_dias
    from unnest(e.dias) d (f)
    join lateral (select * from public.mesa_liberaciones x
                   where x.unidad_id = e.unidad_id and x.fecha = d.f order by x.version desc limit 1) l on true
   where d.f >= (v_ahora at time zone app.zona_horaria_unidad(e.unidad_id))::date;
  insert into auditoria.lecturas (unidad_id, servicio_id, objeto_tipo, objeto_id, accion, ambito, ip, contexto_origen)
  values (e.unidad_id, e.servicio_id, 'oficial_enlace', e.id, 'ver', 'enlace_publico', v_ip, 'programacion_del_dia');
  return jsonb_build_object(
    'estado', 'publicada', 'hospital', (select u.nombre from public.unidades u where u.id = e.unidad_id),
    'zona', app.zona_horaria_unidad(e.unidad_id), 'caduca_en', e.caduca_en, 'dias', coalesce(v_dias, '[]'::jsonb),
    'huella', app.oficial_enlace_huella(e.id),
    -- A la medianoche de la unidad termina un día (o el enlace): la página se vacía sola a esa hora.
    'faltan_ms', ceil(1000 * extract(epoch from app.instante_en_unidad(e.unidad_id,
                   (v_ahora at time zone app.zona_horaria_unidad(e.unidad_id))::date + 1, 0) - v_ahora))::bigint);
end $$;
revoke all on function app.programacion_del_dia(bytea, text) from public, anon, authenticated, service_role;
grant execute on function app.programacion_del_dia(bytea, text) to service_role;
