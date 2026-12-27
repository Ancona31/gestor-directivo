-- 1394 · Quirófano: la dirección pública de la programación es siempre la misma (maqueta aprobada por Ángel el 26-dic;
-- docs/especificacion/quirofano-colegiada-mesa.md §11). Sustituye al enlace por liberación de 1334.
--
--  · Una sola por hospital (la del servicio que libera, el anfitrión del Quirófano), con las cirugías de todos los servicios. Enseña lo
--    último liberado de hoy en adelante, en la hora de la unidad; no caduca. Sin nada liberado abre y lo dice.
--  · Apagar y encender conserva la misma. Solo «cambiar» da otra, ya encendida, y la de antes no vuelve a abrir; también
--    estando apagada, sin tener que reabrirla. No se borra nada.
--  · Varios moderadores: lo visto es el enlace y su `movimiento`, que sube cada vez que se apaga o se enciende. Si no es lo
--    que hay, no se toca nada y se contesta el de ahora, con quién lo movió y cuándo. Si se repite porque se perdió la
--    respuesta y lo suyo sigue, se contesta como la primera vez, sin escribir (la regla de 1367; sus funciones rechazan con
--    PT409 y aquí la hoja necesita recibir el enlace de ahora, por eso se compara en esta).
--  · Como en 1334, la base guarda SOLO el sha256 del token: el servidor lo deriva del id con su secreto y por eso el
--    moderador puede volver a copiar la misma dirección.
--  · Los enlaces de un día que ya se repartieron siguen abriendo lo suyo hasta que terminan; ya no nacen más. Mientras el
--    fijo está apagado tampoco abren, y al cambiarlo se apagan.
--  · Viaja además el horario del turno (el que guardó la copia liberada), qué día es hoy allá, si hay logo y si es la
--    dirección fija.
--
-- Firmas:
--   app.fn_programacion_enlace(p_accion text, p_id uuid, p_hash bytea, p_version integer, p_visto uuid, p_movimiento integer)
--     → jsonb  [moderador]   {enlace: {id, version_clave, apagado, movimiento} | null, choque?: {por, en}}
--     'compartir' (el que hay, como esté; si nunca hubo, lo crea), 'encender', 'cambiar' y 'apagar'. p_visto y
--     p_movimiento: el enlace que se tenía a la vista. Si ya no es ese, no se toca nada y contesta el de ahora con `choque`.
--   app.programacion_del_dia, app.programacion_del_dia_huella y app.programacion_del_dia_logo (p_hash bytea, p_ip text)
--     [SOLO service_role]: lo que se ve, su huella y la ruta del logo. Inexistente, apagado y cambiado contestan igual.

create table privado.programacion_enlaces (
  id uuid primary key,
  unidad_id uuid not null references public.unidades (id),
  -- El anfitrión del Quirófano de la unidad: el servicio que libera.
  servicio_id uuid not null,
  token_hash bytea not null unique check (length(token_hash) = 32),
  version_clave integer not null check (version_clave between 1 and 32767),
  creado_por uuid not null references public.personal (id),
  creado_en timestamptz not null default now(),
  -- Sube cada vez que se apaga o se enciende: así se nota aunque haya vuelto a quedar igual.
  movimiento integer not null default 0 check (movimiento >= 0),
  -- Apagado: no abre, pero se puede volver a encender.
  apagado_en timestamptz,
  apagado_por uuid references public.personal (id),
  encendido_en timestamptz,
  encendido_por uuid references public.personal (id),
  -- Cambiado por otro: no vuelve.
  cambiado_en timestamptz,
  cambiado_por uuid references public.personal (id),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  check ((apagado_en is null) = (apagado_por is null)),
  check ((encendido_en is null) = (encendido_por is null)),
  check ((cambiado_en is null) = (cambiado_por is null))
);
create unique index programacion_enlaces_vigente on privado.programacion_enlaces (unidad_id, servicio_id)
  where cambiado_en is null;
alter table privado.programacion_enlaces enable row level security;
alter table privado.programacion_enlaces force row level security;
revoke all on privado.programacion_enlaces from public, anon, authenticated, service_role;
comment on table privado.programacion_enlaces is
  'La dirección pública de la programación, una vigente por hospital (la del servicio que libera). Solo la huella del token (1394).';

-- ── Del moderador ───────────────────────────────────────────────────────────────────────────────
drop function app.oficial_enlace_de(date);
drop function app.fn_oficial_enlace(text, date, uuid, bytea, integer, uuid);
drop function app.oficial_enlace_json(uuid, date[]);
drop function app.oficial_liberados_juntos(uuid, date);

create function app.fn_programacion_enlace(p_accion text, p_id uuid default null, p_hash bytea default null,
                                           p_version integer default null, p_visto uuid default null,
                                           p_movimiento integer default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_servicio uuid := app.anfitrion_de(m.unidad_id);
  e privado.programacion_enlaces;
  v_por uuid;
  v_en timestamptz;
  -- Lo que hay es lo que se tenía a la vista.
  v_igual boolean;
  -- No lo es, pero porque esto mismo ya lo hizo quien repite y nadie lo ha movido después.
  v_mio boolean := false;
begin
  if p_accion is null or p_accion not in ('compartir', 'encender', 'cambiar', 'apagar') then
    raise exception 'Acción inválida' using errcode = '22023';
  end if;
  -- De uno en uno por servicio: dos toques a la vez, un solo enlace.
  perform pg_advisory_xact_lock(hashtextextended('programacion_enlace:' || v_servicio, 0));
  select * into e from privado.programacion_enlaces x
   where x.unidad_id = m.unidad_id and x.servicio_id = v_servicio and x.cambiado_en is null for update;
  v_igual := p_accion = 'compartir' or (e.id is not distinct from p_visto and e.movimiento is not distinct from p_movimiento);
  if not v_igual then
    -- El último que lo movió: quien lo apagó, quien lo encendió o quien lo puso.
    v_por := coalesce(e.apagado_por, e.encendido_por, e.creado_por);
    v_en := coalesce(e.apagado_en, e.encendido_en, e.creado_en);
    v_mio := coalesce(v_por = m.id and case p_accion
      when 'apagar' then e.id = p_visto and e.apagado_en is not null
      when 'encender' then e.id = p_visto and e.apagado_en is null
      -- El que hay es justo el que quien repite puso en lugar del que veía.
      else e.apagado_en is null and exists (select from privado.programacion_enlaces x
                    where x.id = p_visto and x.unidad_id = m.unidad_id and x.servicio_id = v_servicio
                      and x.cambiado_por = m.id and x.cambiado_en = e.creado_en) end, false);
  else
    if p_accion = 'apagar' and e.apagado_en is null then
      update privado.programacion_enlaces x set apagado_en = now(), apagado_por = m.id, movimiento = x.movimiento + 1
       where x.id = e.id and x.servicio_id = v_servicio returning * into e;
    elsif p_accion = 'encender' and e.apagado_en is not null then
      update privado.programacion_enlaces x
         set apagado_en = null, apagado_por = null, encendido_en = now(), encendido_por = m.id,
             movimiento = x.movimiento + 1
       where x.id = e.id and x.servicio_id = v_servicio returning * into e;
    elsif p_accion = 'cambiar' or (p_accion = 'compartir' and e.id is null) then
      if p_id is null or p_hash is null or length(p_hash) <> 32 or p_version is null
         or p_version not between 1 and 32767 then
        raise exception 'Enlace inválido' using errcode = '22023';
      end if;
      if not exists (select from public.mesa_liberaciones l where l.unidad_id = m.unidad_id) then
        raise exception 'Todavía no se libera ninguna programación' using errcode = 'P0001';
      end if;
      update privado.programacion_enlaces x set cambiado_en = now(), cambiado_por = m.id
       where x.id = e.id and x.servicio_id = v_servicio;
      if p_accion = 'cambiar' then
        -- Los de un día que se repartieron antes tampoco siguen abriendo.
        update privado.oficial_enlaces x set apagado_en = now(), apagado_por = m.id
         where x.unidad_id = m.unidad_id and x.apagado_en is null;
      end if;
      insert into privado.programacion_enlaces (id, unidad_id, servicio_id, token_hash, version_clave, creado_por)
      values (p_id, m.unidad_id, v_servicio, p_hash, p_version, m.id) returning * into e;
    end if;
  end if;
  return jsonb_build_object('enlace', case when e.id is not null then
           jsonb_build_object('id', e.id, 'version_clave', e.version_clave, 'apagado', e.apagado_en is not null,
                              'movimiento', e.movimiento) end)
         || case when v_igual or v_mio then '{}'::jsonb
                 else jsonb_build_object('choque', jsonb_build_object('por', app.guardado_quien(v_por), 'en', v_en)) end;
end $$;
revoke all on function app.fn_programacion_enlace(text, uuid, bytea, integer, uuid, integer) from public, anon, authenticated, service_role;
grant execute on function app.fn_programacion_enlace(text, uuid, bytea, integer, uuid, integer) to authenticated;
comment on function app.fn_programacion_enlace(text, uuid, bytea, integer, uuid, integer) is
  'guardado: encender, cambiar y apagar comparan lo visto (p_visto y p_movimiento) con lo vigente y, si ya no es eso, no tocan nada.';

-- ── La página pública ───────────────────────────────────────────────────────────────────────────
-- El enlace de esa huella y si hoy abre: el fijo o uno de un día repartido antes de 1394. Sin renglón: nunca existió. Interna.
create function app.programacion_enlace_de(p_hash bytea)
returns table (id uuid, unidad_id uuid, servicio_id uuid, dias date[], hoy date, abre boolean)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select e.id, e.unidad_id, e.servicio_id, e.dias,
         (app.oficial_ahora(e.unidad_id) at time zone app.zona_horaria_unidad(e.unidad_id))::date, e.abre
    from (select f.id, f.unidad_id, f.servicio_id, null::date[] as dias,
                 f.cambiado_en is null and f.apagado_en is null
                 and f.servicio_id is not distinct from app.anfitrion_de(f.unidad_id) as abre
            from privado.programacion_enlaces f where f.token_hash = p_hash
          union all
          select d.id, d.unidad_id, d.servicio_id, d.dias,
                 d.apagado_en is null and d.caduca_en > app.oficial_ahora(d.unidad_id)
                 and not exists (select from privado.programacion_enlaces f
                                  where f.unidad_id = d.unidad_id and f.cambiado_en is null and f.apagado_en is not null)
            from privado.oficial_enlaces d where d.token_hash = p_hash) e
$$;
revoke all on function app.programacion_enlace_de(bytea) from public, anon, authenticated, service_role;

-- Los días que enseña: lo liberado de hoy en adelante, cada uno en su última versión. Interna.
create function app.programacion_enlace_vigentes(p_unidad uuid, p_dias date[], p_hoy date) returns setof public.mesa_liberaciones
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select distinct on (l.fecha) l.*
    from public.mesa_liberaciones l
   where l.unidad_id = p_unidad and l.fecha >= p_hoy and (p_dias is null or l.fecha = any (p_dias))
   order by l.fecha, l.version desc
$$;
revoke all on function app.programacion_enlace_vigentes(uuid, date[], date) from public, anon, authenticated, service_role;

-- La huella de lo que enseña: cambia al liberarse otro día u otra versión y al terminar un día. Interna.
drop function app.oficial_enlace_huella(uuid);
create function app.programacion_enlace_huella(p_id uuid, p_unidad uuid, p_dias date[], p_hoy date) returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select md5(p_id::text) || ':' || coalesce(string_agg(l.fecha || 'v' || l.version, ',' order by l.fecha), '')
    from app.programacion_enlace_vigentes(p_unidad, p_dias, p_hoy) l
$$;
revoke all on function app.programacion_enlace_huella(uuid, uuid, date[], date) from public, anon, authenticated, service_role;

create or replace function app.programacion_del_dia_huella(p_hash bytea, p_ip text) returns text
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e record;
begin
  select * into e from app.programacion_enlace_de(p_hash);
  if not found then
    perform app.oficial_enlace_inventado(p_ip);
    return null;
  end if;
  return case when e.abre then app.programacion_enlace_huella(e.id, e.unidad_id, e.dias, e.hoy) end;
end $$;

-- La ruta del logo del servicio que libera (0390), solo mientras el enlace abre. La descarga la hace el servidor.
create function app.programacion_logo_de(p_unidad uuid, p_servicio uuid) returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select c.membrete #>> '{logo,ruta}' from public.configuracion_servicio c
   where c.unidad_id = p_unidad and c.servicio_id = p_servicio
     and app.ruta_logo_valida(p_servicio, 'principal', c.membrete #>> '{logo,ruta}')
$$;
revoke all on function app.programacion_logo_de(uuid, uuid) from public, anon, authenticated, service_role;

create function app.programacion_del_dia_logo(p_hash bytea, p_ip text) returns text
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e record;
begin
  select * into e from app.programacion_enlace_de(p_hash);
  if not found then
    perform app.oficial_enlace_inventado(p_ip);
    return null;
  end if;
  return case when e.abre then app.programacion_logo_de(e.unidad_id, e.servicio_id) end;
end $$;
revoke all on function app.programacion_del_dia_logo(bytea, text) from public, anon, authenticated, service_role;
grant execute on function app.programacion_del_dia_logo(bytea, text) to service_role;

-- La fila pública de 1334 más el horario de su turno, que ya viene en la copia liberada («07:30–14:00»).
create or replace function app.oficial_fila_publica(f jsonb, p_antes jsonb, p_fecha date) returns jsonb
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
           'sala', f -> 'sala', 'turno', f -> 'turno', 'horario', f -> 'horarioTurno', 'inicio', f -> 'inicio', 'fin', f -> 'fin',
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

create or replace function app.programacion_del_dia(p_hash bytea, p_ip text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_ip inet := case when p_ip ~ '^[0-9a-fA-F:.]{2,45}$' then p_ip::inet end;
  e record;
  v_dias jsonb;
begin
  -- Primero el enlace: el vigente pasa siempre (en el hospital muchos salen por la misma dirección). El
  -- freno es para quien prueba enlaces que nunca existieron; uno apagado, cambiado o caducado no cuenta.
  select * into e from app.programacion_enlace_de(p_hash);
  if not found then
    return jsonb_build_object('estado', case when app.oficial_enlace_inventado(p_ip) then 'no_disponible' else 'espera' end);
  end if;
  if not e.abre then
    return jsonb_build_object('estado', 'no_disponible');
  end if;
  -- Cada día, hasta que termina, con la última versión liberada (cama y anestesiólogo, los de ahora).
  select jsonb_agg(jsonb_build_object(
           'fecha', l.fecha, 'festivo', l.contenido -> 'festivo', 'version', l.version, 'liberada_en', l.liberada_en,
           'por_liberar', jsonb_array_length(app.oficial_cambios(l.contenido -> 'filas', app.oficial_filas(e.unidad_id, l.fecha), l.fecha)) > 0,
           'filas', (select coalesce(jsonb_agg(app.oficial_fila_publica(x.f, a.f, l.fecha) order by x.n), '[]'::jsonb)
                       from jsonb_array_elements(app.oficial_al_dia(e.unidad_id, l.fecha, l.contenido -> 'filas', null))
                              with ordinality x (f, n)
                       left join lateral (select y as f from public.mesa_liberaciones w
                                            cross join lateral jsonb_array_elements(w.contenido -> 'filas') y
                                           where w.unidad_id = e.unidad_id and w.fecha = l.fecha and w.version = l.version - 1
                                             and y ->> 'clave' = x.f ->> 'clave'
                                             and coalesce(y -> 'marca' ->> 'tipo', '') <> 'quitada' limit 1) a on true))
         order by l.fecha)
    into v_dias
    from app.programacion_enlace_vigentes(e.unidad_id, e.dias, e.hoy) l;
  insert into auditoria.lecturas (unidad_id, servicio_id, objeto_tipo, objeto_id, accion, ambito, ip, contexto_origen)
  values (e.unidad_id, e.servicio_id, 'oficial_enlace', e.id, 'ver', 'enlace_publico', v_ip, 'programacion_del_dia');
  return jsonb_build_object(
    'estado', 'publicada', 'hospital', (select u.nombre from public.unidades u where u.id = e.unidad_id),
    'logo', app.programacion_logo_de(e.unidad_id, e.servicio_id) is not null,
    'zona', app.zona_horaria_unidad(e.unidad_id), 'hoy', e.hoy, 'fijo', e.dias is null, 'dias', coalesce(v_dias, '[]'::jsonb),
    'huella', app.programacion_enlace_huella(e.id, e.unidad_id, e.dias, e.hoy),
    -- A la medianoche de la unidad termina un día: la página se vacía sola a esa hora y vuelve a leer.
    'faltan_ms', ceil(1000 * extract(epoch from app.instante_en_unidad(e.unidad_id, e.hoy + 1, 0)
                                                - app.oficial_ahora(e.unidad_id)))::bigint);
end $$;
