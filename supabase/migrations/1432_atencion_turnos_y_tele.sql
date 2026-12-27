-- 1432 · Atención a pacientes, 1 de 8: los turnos de la jefatura y la tele (docs/especificacion/atencion-a-pacientes.md §5 y §6).
-- Sigue a 0031, 1372 y 1410, que ya daban el número por orden y con cupo: aquí se llama, se cierra y se enseña afuera.
--
--  · Límite de un solo día: turnos_jornadas.cupo; nulo, el del horario. Con 0 ese día no se dan turnos.
--  · Lo que dice la tele cuando se acaban: configuracion_servicio.turnos_mensaje; nulo, el de fábrica, que arma la app.
--  · La tele se abre con una dirección fija por servicio. La base guarda solo la huella de su token. Al cambiarla, la
--    anterior deja de enseñar. Dice el número, el nombre y una inicial; nunca a qué viene ni nada más del paciente.
--
-- Firmas:
--   app.atencion_del_dia() → jsonb  [jefatura]
--     {hoy, config, mensaje, cerrados, dias: {fecha: cupo}, aviso_min, cupo, dados, quedan, abre, turnos: [{id, numero, nombre, corto, motivo, fuera_de_cupo,
--      tomado_en, llamado_en}]}. `turnos`: los de hoy sin cerrar, por número. `cerrados`: los días próximos con límite 0.
--      `aviso_min`: minutos con el mismo paciente para preguntar «¿Sigues aquí?» (umbral de Configuración).
--   app.fn_pasar_turno(p_turno uuid, p_visto uuid, p_clave uuid) → jsonb  [jefatura]
--     Cierra al que está con el jefe (p_visto: quién era al tocar; nulo, nadie) y llama al que se diga o, sin él, al que sigue.
--     {ahora: id | null}, o {choque: true} si ya no estaba quien se veía o a ese ya lo llamaron: no se tocó nada.
--   app.fn_limite_de_turnos(p_fecha date, p_cupo integer, p_visto jsonb, p_clave uuid) → jsonb  [jefatura]
--     El límite de un día, de hoy en adelante; nulo, el de siempre. p_visto: {"cupo": …}.
--   app.fn_mensaje_de_turnos(p_mensaje text, p_visto jsonb, p_clave uuid) → jsonb  [jefatura]. p_visto: {"mensaje": …}.
--   app.fn_enlace_de_la_tele(p_accion text, p_id uuid, p_hash bytea, p_version integer, p_visto uuid) → jsonb  [jefatura]
--     'leer', 'abrir' (lo crea si no hay) o 'cambiar'. {enlace: {id, version_clave} | null, choque?: true}.
--   app.tele_de_turnos(p_hash bytea, p_ip text) → jsonb  [SOLO service_role]
--     {estado: 'no_disponible' | 'espera' | 'abierta', hoy, ahora: {numero, quien} | null, siguen: [{numero, quien}], config, mensaje,
--      cerrados, cupo, dados, quedan, abre}.

alter type public.motivo_turno add value if not exists 'incapacidad';
alter type public.motivo_turno add value if not exists 'piso';
alter type public.motivo_turno add value if not exists 'suspendida';

alter table public.turnos_jornadas add column cupo integer check (cupo between 0 and 500);
comment on column public.turnos_jornadas.cupo is 'Límite de ese día; nulo, el del horario (configuracion_servicio.turnos_atencion).';
alter table public.configuracion_servicio add column turnos_mensaje text
  check (turnos_mensaje = trim(turnos_mensaje) and length(turnos_mensaje) between 3 and 80);
comment on column public.configuracion_servicio.turnos_mensaje is 'Lo que dice la tele cuando ya no hay turnos; nulo, el de fábrica.';
-- Uno con el jefe a la vez, aunque dos lo toquen juntos.
create unique index turnos_uno_con_el_jefe on public.turnos (jornada_id) where llamado_en is not null and cerrado_en is null;

create table privado.tele_enlaces (
  id uuid primary key,
  unidad_id uuid not null,
  servicio_id uuid not null,
  token_hash bytea not null unique check (length(token_hash) = 32),
  version_clave integer not null check (version_clave between 1 and 32767),
  creado_por uuid not null,
  creado_en timestamptz not null default now(),
  -- Cambiado por otro: ya no abre y no vuelve.
  cambiado_por uuid,
  cambiado_en timestamptz,
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (creado_por, unidad_id) references public.personal (id, unidad_id),
  foreign key (cambiado_por, unidad_id) references public.personal (id, unidad_id),
  check ((cambiado_en is null) = (cambiado_por is null))
);
create unique index tele_enlaces_vigente on privado.tele_enlaces (servicio_id) where cambiado_en is null;
alter table privado.tele_enlaces enable row level security;
alter table privado.tele_enlaces force row level security;
revoke all on privado.tele_enlaces from public, anon, authenticated, service_role;
comment on table privado.tele_enlaces is 'La dirección fija de la tele de turnos, una vigente por servicio. Solo la huella del token.';

-- ── En vivo ───────────────────────────────────────────────────────────────────
create trigger en_vivo after insert or update on public.turnos for each row execute function app.en_vivo_avisar('-');
create trigger en_vivo after insert or update on public.turnos_jornadas for each row execute function app.en_vivo_avisar('-');
do $$
declare
  v text := pg_get_functiondef('app.en_vivo_version()'::regprocedure);
  v_fin constant text := 'from public.prioridad_no_se_pudo x
      where x.servicio_id = v_servicio)';
  v_mas text;
begin
  if position(v_fin in v) = 0 then
    raise exception 'app.en_vivo_version ya no es la que se esperaba';
  end if;
  select string_agg(format(',
    (select count(*) || ''.'' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0) from public.%I x
      where x.servicio_id = v_servicio)', t), '' order by t) into v_mas
    from unnest(array['turnos', 'turnos_jornadas']) t;
  execute replace(v, v_fin, v_fin || v_mas);
end $$;

-- ── Tomar turno (1372), con el límite de ese día ──────────────────────────────
do $$
declare
  v text := pg_get_functiondef('app.tomar_turno(uuid, text, text, text, public.motivo_turno, public.canal_turno, boolean)'::regprocedure);
  v_antes constant text := 'v_usados >= (v_config ->> ''cupo'')::integer';
begin
  if position(v_antes in v) = 0 then
    raise exception 'app.tomar_turno ya no es la que se esperaba';
  end if;
  execute replace(v, v_antes, 'v_usados >= coalesce(v_jornada.cupo, (v_config ->> ''cupo'')::integer)');
end $$;

-- ── Piezas internas ───────────────────────────────────────────────────────────
-- «María G.»: la primera palabra y la inicial del primer apellido. Con cuatro palabras o más, las dos últimas son los apellidos.
create function app.nombre_para_la_tele(p_nombre text) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  with p as (select array_agg(x order by i) as w from regexp_split_to_table(trim(p_nombre), '\s+') with ordinality u (x, i)
              where lower(x) <> all (array['de', 'del', 'la', 'las', 'los', 'y']))
  select case when cardinality(w) > 1 then initcap(w[1]) || ' ' || upper(left(w[greatest(cardinality(w) - 1, 2)], 1)) || '.'
              else initcap(coalesce(w[1], '')) end from p
$$;

-- Cuántos van y cuántos quedan hoy. Fuera de los días de atención, o ya cerrado, no quedan. `abre`: aún no es la hora.
create function app.turnos_del_servicio(p_servicio uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_ahora timestamp := now() at time zone app.zona_horaria_servicio(p_servicio);
  c public.configuracion_servicio;
  j public.turnos_jornadas;
  v_cupo integer;
  v_dados integer;
  v_atiende boolean;
begin
  select * into c from public.configuracion_servicio x where x.servicio_id = p_servicio;
  select * into j from public.turnos_jornadas x where x.servicio_id = p_servicio and x.fecha = v_ahora::date;
  select count(*) into v_dados from public.turnos t where t.servicio_id = p_servicio and t.jornada_id = j.id and not t.fuera_de_cupo;
  v_atiende := coalesce(c.turnos_atencion -> 'dias' @> to_jsonb(extract(isodow from v_ahora)::integer), false);
  v_cupo := case when v_atiende then coalesce(j.cupo, (c.turnos_atencion ->> 'cupo')::integer) else 0 end;
  return jsonb_build_object(
    'hoy', v_ahora::date, 'config', c.turnos_atencion, 'mensaje', c.turnos_mensaje, 'cupo', v_cupo, 'dados', v_dados,
    'cerrados', (select coalesce(jsonb_agg(x.fecha order by x.fecha), '[]') from public.turnos_jornadas x
                  where x.servicio_id = p_servicio and x.cupo = 0 and x.fecha between v_ahora::date + 1 and v_ahora::date + 60),
    'quedan', case when v_atiende and v_ahora::time < (c.turnos_atencion ->> 'cierra')::time then greatest(v_cupo - v_dados, 0) else 0 end,
    'abre', v_atiende and v_ahora::time < (c.turnos_atencion ->> 'abre')::time);
end $$;

-- ── El jefe ───────────────────────────────────────────────────────────────────
create function app.atencion_del_dia() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  v jsonb := app.turnos_del_servicio(j.servicio_id);
begin
  return v || jsonb_build_object(
    'aviso_min', (select (c.umbrales ->> 'turnos_aviso_inactividad_min')::integer from public.configuracion_servicio c
                   where c.servicio_id = j.servicio_id),
    'dias', (select coalesce(jsonb_object_agg(x.fecha, x.cupo), '{}') from public.turnos_jornadas x
              where x.servicio_id = j.servicio_id and x.fecha >= (v ->> 'hoy')::date and x.cupo is not null),
    'turnos', (select coalesce(jsonb_agg(jsonb_build_object(
                   'id', t.id, 'numero', t.numero, 'nombre', t.nombre, 'corto', app.nombre_para_la_tele(t.nombre), 'motivo', t.motivo,
                   'fuera_de_cupo', t.fuera_de_cupo, 'tomado_en', t.tomado_en, 'llamado_en', t.llamado_en) order by t.numero), '[]')
                 from public.turnos t join public.turnos_jornadas x on x.id = t.jornada_id and x.servicio_id = t.servicio_id
                where t.servicio_id = j.servicio_id and x.fecha = (v ->> 'hoy')::date and t.cerrado_en is null));
end $$;

create function app.fn_pasar_turno(p_turno uuid default null, p_visto uuid default null, p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  v_previo jsonb := app.guardado_repetido(p_clave, 'pasar_turno', jsonb_build_object('turno', p_turno, 'visto', p_visto));
  v_jornada uuid;
  v_actual uuid;
  v_sigue uuid;
begin
  if v_previo is not null then
    return v_previo;
  end if;
  -- La jornada pone en fila a quienes toman y a quienes llaman.
  select x.id into v_jornada from public.turnos_jornadas x
   where x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id
     and x.fecha = (now() at time zone app.zona_horaria_servicio(j.servicio_id))::date for update;
  select t.id into v_actual from public.turnos t
   where t.servicio_id = j.servicio_id and t.jornada_id = v_jornada and t.llamado_en is not null and t.cerrado_en is null;
  select t.id into v_sigue from public.turnos t
   where t.servicio_id = j.servicio_id and t.jornada_id = v_jornada and t.llamado_en is null and t.cerrado_en is null
     and (p_turno is null or t.id = p_turno)
   order by t.numero limit 1;
  if v_actual is distinct from p_visto or (p_turno is not null and v_sigue is null) then
    return app.guardado_listo(p_clave, '{"choque": true}');
  end if;
  update public.turnos t set cerrado_en = now() where t.id = v_actual and t.servicio_id = j.servicio_id;
  update public.turnos t set llamado_en = now() where t.id = v_sigue and t.servicio_id = j.servicio_id;
  return app.guardado_listo(p_clave, jsonb_build_object('ahora', v_sigue));
end $$;
comment on function app.fn_pasar_turno(uuid, uuid, uuid) is
  'guardado: compara a quién se veía con el jefe (p_visto); si ya es otro, no toca nada. p_clave evita pasar a dos por un toque repetido.';

create function app.fn_limite_de_turnos(p_fecha date, p_cupo integer, p_visto jsonb default null, p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  v_previo jsonb := app.guardado_repetido(p_clave, 'limite_de_turnos', jsonb_build_object('fecha', p_fecha, 'cupo', p_cupo, 'visto', p_visto));
  v_hoy date := (now() at time zone app.zona_horaria_servicio(j.servicio_id))::date;
  x public.turnos_jornadas;
  v_ahora jsonb;
  v_nuevo jsonb := jsonb_build_object('cupo', p_cupo);
begin
  if p_fecha is null or p_fecha not between v_hoy and v_hoy + 366 or p_cupo not between 0 and 500 then
    raise exception 'Día o límite no válido' using errcode = '22023';
  end if;
  insert into public.turnos_jornadas (unidad_id, servicio_id, fecha) values (j.unidad_id, j.servicio_id, p_fecha)
  on conflict (servicio_id, fecha) do nothing;
  select * into x from public.turnos_jornadas t where t.servicio_id = j.servicio_id and t.fecha = p_fecha for update;
  v_ahora := jsonb_build_object('cupo', x.cupo);
  if v_previo is not null then
    perform app.revisar_repetido('public.turnos_jornadas', x.id, v_ahora, v_nuevo, '{}');
    return v_previo;
  end if;
  if app.revisar_guardado('acceso', 'public.turnos_jornadas', x.id, p_visto, v_ahora, v_nuevo) <> 'igual' then
    update public.turnos_jornadas t set cupo = p_cupo where t.id = x.id and t.servicio_id = j.servicio_id;
  end if;
  return app.guardado_listo(p_clave, jsonb_build_object('antes', v_ahora));
end $$;

create function app.fn_mensaje_de_turnos(p_mensaje text, p_visto jsonb default null, p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  v_mensaje text := nullif(trim(regexp_replace(p_mensaje, '\s+', ' ', 'g')), '');
  v_previo jsonb := app.guardado_repetido(p_clave, 'mensaje_de_turnos', jsonb_build_object('mensaje', v_mensaje, 'visto', p_visto));
  v_ahora jsonb;
  v_nuevo jsonb := jsonb_build_object('mensaje', v_mensaje);
  v_columnas constant jsonb := '{"mensaje": ["turnos_mensaje"]}';
begin
  if length(v_mensaje) not between 3 and 80 then
    raise exception 'El mensaje va de 3 a 80 letras' using errcode = '22023';
  end if;
  select jsonb_build_object('mensaje', c.turnos_mensaje) into v_ahora from public.configuracion_servicio c
   where c.servicio_id = j.servicio_id and c.unidad_id = j.unidad_id for update;
  if not found then
    raise exception 'El servicio no tiene configuración' using errcode = 'P0002';
  end if;
  if v_previo is not null then
    perform app.revisar_repetido('public.configuracion_servicio', j.servicio_id, v_ahora, v_nuevo, v_columnas);
    return v_previo;
  end if;
  if app.revisar_guardado('acceso', 'public.configuracion_servicio', j.servicio_id, p_visto, v_ahora, v_nuevo, v_columnas) <> 'igual' then
    update public.configuracion_servicio c set turnos_mensaje = v_mensaje where c.servicio_id = j.servicio_id and c.unidad_id = j.unidad_id;
  end if;
  return app.guardado_listo(p_clave, jsonb_build_object('antes', v_ahora));
end $$;

create function app.fn_enlace_de_la_tele(p_accion text, p_id uuid default null, p_hash bytea default null, p_version integer default null,
                                         p_visto uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  e privado.tele_enlaces;
  v_choque boolean := false;
begin
  if coalesce(p_accion, '') not in ('leer', 'abrir', 'cambiar') then
    raise exception 'Acción inválida' using errcode = '22023';
  end if;
  -- De uno en uno por servicio: dos toques a la vez, una sola dirección.
  perform pg_advisory_xact_lock(hashtextextended('tele_enlace:' || j.servicio_id, 0));
  select * into e from privado.tele_enlaces x
   where x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id and x.cambiado_en is null for update;
  v_choque := p_accion = 'cambiar' and e.id is distinct from p_visto;
  if (p_accion = 'abrir' and e.id is null) or (p_accion = 'cambiar' and not v_choque) then
    if p_id is null or p_hash is null or length(p_hash) <> 32 or p_version is null or p_version not between 1 and 32767 then
      raise exception 'Enlace inválido' using errcode = '22023';
    end if;
    update privado.tele_enlaces x set cambiado_en = now(), cambiado_por = j.id where x.id = e.id and x.servicio_id = j.servicio_id;
    insert into privado.tele_enlaces (id, unidad_id, servicio_id, token_hash, version_clave, creado_por)
    values (p_id, j.unidad_id, j.servicio_id, p_hash, p_version, j.id) returning * into e;
  end if;
  return jsonb_build_object('enlace', case when e.id is not null then jsonb_build_object('id', e.id, 'version_clave', e.version_clave) end)
         || case when v_choque then '{"choque": true}'::jsonb else '{}' end;
end $$;
comment on function app.fn_enlace_de_la_tele(text, uuid, bytea, integer, uuid) is
  'guardado: cambiar compara la dirección que se veía (p_visto) con la vigente; si ya es otra, no la toca.';

-- ── La tele ───────────────────────────────────────────────────────────────────
create function app.tele_de_turnos(p_hash bytea, p_ip text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e privado.tele_enlaces;
  v jsonb;
  v_jornada uuid;
  v_ahora jsonb;
begin
  select * into e from privado.tele_enlaces x where x.token_hash = p_hash;
  -- El freno es para quien prueba direcciones que nunca existieron; la vigente pasa siempre (1394).
  if e.id is null then
    return jsonb_build_object('estado', case when app.oficial_enlace_inventado(p_ip) then 'no_disponible' else 'espera' end);
  end if;
  if e.cambiado_en is not null or not exists (select from public.servicios s where s.id = e.servicio_id and s.unidad_id = e.unidad_id and s.activo) then
    return '{"estado": "no_disponible"}';
  end if;
  v := app.turnos_del_servicio(e.servicio_id);
  select x.id into v_jornada from public.turnos_jornadas x where x.servicio_id = e.servicio_id and x.fecha = (v ->> 'hoy')::date;
  select jsonb_build_object('numero', t.numero, 'quien', app.nombre_para_la_tele(t.nombre)) into v_ahora from public.turnos t
   where t.servicio_id = e.servicio_id and t.jornada_id = v_jornada and t.llamado_en is not null and t.cerrado_en is null;
  -- La jefatura cerró el día: pasó su hora y ya no hay nadie con el jefe. Quien no pasó deja de salir.
  if v_ahora is null and (now() at time zone app.zona_horaria_servicio(e.servicio_id))::time >= (v -> 'config' ->> 'cierra')::time then
    v_jornada := null;
  end if;
  return v || jsonb_build_object(
    'estado', 'abierta',
    'ahora', v_ahora,
    'siguen', (select coalesce(jsonb_agg(jsonb_build_object('numero', s.numero, 'quien', app.nombre_para_la_tele(s.nombre)) order by s.numero), '[]')
                 from (select t.numero, t.nombre from public.turnos t
                        where t.servicio_id = e.servicio_id and t.jornada_id = v_jornada and t.llamado_en is null and t.cerrado_en is null
                        order by t.numero limit 4) s));
end $$;

-- ── Permisos ──────────────────────────────────────────────────────────────────
revoke all on function app.nombre_para_la_tele(text), app.turnos_del_servicio(uuid), app.atencion_del_dia(), app.fn_pasar_turno(uuid, uuid, uuid),
  app.fn_limite_de_turnos(date, integer, jsonb, uuid), app.fn_mensaje_de_turnos(text, jsonb, uuid),
  app.fn_enlace_de_la_tele(text, uuid, bytea, integer, uuid), app.tele_de_turnos(bytea, text)
  from public, anon, authenticated, service_role;
grant execute on function app.atencion_del_dia(), app.fn_pasar_turno(uuid, uuid, uuid), app.fn_limite_de_turnos(date, integer, jsonb, uuid),
  app.fn_mensaje_de_turnos(text, jsonb, uuid), app.fn_enlace_de_la_tele(text, uuid, bytea, integer, uuid) to authenticated;
grant execute on function app.tele_de_turnos(bytea, text) to service_role;
