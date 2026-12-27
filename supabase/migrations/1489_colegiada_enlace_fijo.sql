-- 1489 · Quirófano: el enlace público de la colegiada es siempre el mismo (decidido por Ángel;
-- docs/especificacion/quirofano-colegiada.md §6.7). Sustituye al enlace por ciclo de 0993 y 1007 con la pieza de 1394.
--
--  · privado.programacion_enlaces lleva los dos: `que` dice si es el de la programación o el de la colegiada. Uno vigente de
--    cada uno por hospital, y uno nunca abre lo del otro.
--  · El de la colegiada enseña las semanas autorizadas que no han terminado, en la hora de la unidad; antes del cierre abre y
--    no enseña nada. Apagar y encender conserva la dirección; solo «cambiar» da otra.
--  · Al cerrar la colegiada nace si nunca hubo. Si el moderador lo apagó, sigue apagado.
--  · Al quitar a alguien del directorio, o a un moderador, se puede cambiar también el enlace, en el mismo guardado. Si estaba apagado, el
--    nuevo nace apagado.
--  · Los enlaces de una semana que ya se repartieron siguen abriendo lo suyo hasta que termina; ya no nacen más. Mientras
--    el fijo está apagado tampoco abren, y al cambiarlo se apagan.
--  · Dos personas o repetir: la regla de 1394. Si ya no es lo que se veía, no se toca y se contesta cómo está, quién y cuándo.
--
-- Firmas:
--   app.fn_programacion_enlace(p_accion text, p_id uuid, p_hash bytea, p_version integer, p_visto uuid, p_movimiento integer,
--                              p_que text) → jsonb  [moderador]
--     p_que: 'programacion' (como en 1394) o 'colegiada' (contesta además `envio_automatico` y `de_semana`). Tres acciones más: 'leer' (no
--     escribe), 'al_cerrar' (lo de arriba) y 'renovar' (como 'cambiar', sin encenderlo).
--   app.fn_quitar_persona_colegiada(p_personal uuid, p_id uuid, p_hash bytea, p_version integer, p_visto uuid,
--                                   p_movimiento integer) → jsonb  [moderador]
--     Con p_visto, renueva también el enlace. {ya_quitada: {por, en} | null, enlace?, choque?}. `ya_quitada`: la quitó antes
--     otra persona y aquí no se tocó nada.
--   app.fn_quitar_moderador(p_id uuid, p_enlace uuid, p_hash bytea, p_version integer, p_visto uuid, p_movimiento integer)
--     → jsonb  [moderador]. Como en 0810; con p_visto, renueva también el enlace: {enlace?, choque?}.
--   app.programacion_publica y app.programacion_publica_huella (p_hash bytea, p_ip text)  [SOLO service_role]
--     {estado: 'no_disponible' | 'espera' | 'sin_autorizar' | 'publicada', huella, faltan_ms, unidad, zona, semanas: [{desde,
--     hasta, autorizada_en, autorizada_por, caduca_en, turnos, salas, cirugias, cambios}]}. Cada semana, como en 0993.

-- ── 1. La tabla lleva los dos ──────────────────────────────────────────────────────────────────
alter table privado.programacion_enlaces add column que text not null default 'programacion' check (que in ('programacion', 'colegiada'));
alter table privado.programacion_enlaces alter column que drop default;
drop index privado.programacion_enlaces_vigente;
create unique index programacion_enlaces_vigente on privado.programacion_enlaces (unidad_id, servicio_id, que)
  where cambiado_en is null;
comment on table privado.programacion_enlaces is
  'Las direcciones públicas fijas, una vigente de cada una por hospital: la programación liberada (1394) y la semana autorizada de la colegiada (1489). Solo la huella del token.';

-- ── 2. Del moderador ───────────────────────────────────────────────────────────────────────────
drop function app.enlace_publico_de(uuid);
drop function app.fn_enlace_publico(text, uuid, uuid, bytea, integer);
drop function app.colegiada_enlace_json(uuid, public.colegiada_ciclos);
drop function app.fn_programacion_enlace(text, uuid, bytea, integer, uuid, integer);

create function app.fn_programacion_enlace(p_accion text, p_id uuid default null, p_hash bytea default null,
                                           p_version integer default null, p_visto uuid default null,
                                           p_movimiento integer default null, p_que text default 'programacion')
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
  v_apagado boolean;
begin
  if coalesce(p_accion, '') not in ('leer', 'compartir', 'encender', 'cambiar', 'apagar', 'al_cerrar', 'renovar')
     or coalesce(p_que, '') not in ('programacion', 'colegiada') or (p_accion = 'renovar' and p_visto is null) then
    raise exception 'Acción inválida' using errcode = '22023';
  end if;
  -- De uno en uno por servicio: dos toques a la vez, un solo enlace.
  perform pg_advisory_xact_lock(hashtextextended('programacion_enlace:' || v_servicio, 0));
  select * into e from privado.programacion_enlaces x
   where x.unidad_id = m.unidad_id and x.servicio_id = v_servicio and x.que = p_que and x.cambiado_en is null for update;
  v_igual := p_accion in ('leer', 'compartir', 'al_cerrar') or (e.id is not distinct from p_visto and e.movimiento is not distinct from p_movimiento);
  if not v_igual then
    -- El último que lo movió: quien lo apagó, quien lo encendió o quien lo puso.
    v_por := coalesce(e.apagado_por, e.encendido_por, e.creado_por);
    v_en := coalesce(e.apagado_en, e.encendido_en, e.creado_en);
    v_mio := coalesce(v_por = m.id and case p_accion
      when 'apagar' then e.id = p_visto and e.apagado_en is not null
      when 'encender' then e.id = p_visto and e.apagado_en is null
      -- El que hay es justo el que quien repite puso en lugar del que veía.
      else case p_accion when 'renovar' then e.movimiento = 0 else e.apagado_en is null end
           and exists (select from privado.programacion_enlaces x
                    where x.id = p_visto and x.unidad_id = m.unidad_id and x.servicio_id = v_servicio and x.que = p_que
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
    elsif p_accion in ('cambiar', 'renovar') or (p_accion = 'compartir' and e.id is null)
          -- Al cerrar nace solo si nunca hubo: ni el de siempre ni, de los de cada semana, uno que el moderador apagó.
          or (p_accion = 'al_cerrar' and e.id is null
              and (exists (select from privado.colegiada_enlaces x
                            where x.unidad_id = m.unidad_id and x.servicio_id = v_servicio and x.apagado_en is null
                              and x.caduca_en > now())
                   or not exists (select from privado.colegiada_enlaces x
                                   where x.unidad_id = m.unidad_id and x.servicio_id = v_servicio and x.caduca_en > now()))) then
      if p_id is null or p_hash is null or length(p_hash) <> 32 or p_version is null
         or p_version not between 1 and 32767 then
        raise exception 'Enlace inválido' using errcode = '22023';
      end if;
      -- El de la colegiada se puede repartir antes del primer cierre: abre y dice que aún no se autoriza.
      if p_que = 'programacion' and not exists (select from public.mesa_liberaciones l where l.unidad_id = m.unidad_id) then
        raise exception 'Todavía no se libera ninguna programación' using errcode = 'P0001';
      end if;
      update privado.programacion_enlaces x set cambiado_en = now(), cambiado_por = m.id
       where x.id = e.id and x.servicio_id = v_servicio;
      if p_accion in ('cambiar', 'renovar') then
        -- Los de un día, o los de una semana, que se repartieron antes tampoco siguen abriendo.
        update privado.oficial_enlaces x set apagado_en = now(), apagado_por = m.id
         where p_que = 'programacion' and x.unidad_id = m.unidad_id and x.servicio_id = v_servicio and x.apagado_en is null;
        update privado.colegiada_enlaces x set apagado_en = now(), apagado_por = m.id
         where p_que = 'colegiada' and x.unidad_id = m.unidad_id and x.servicio_id = v_servicio and x.apagado_en is null;
      end if;
      -- «Renovar» no enciende: si estaba apagado, el nuevo nace apagado.
      v_apagado := p_accion = 'renovar' and e.apagado_en is not null;
      insert into privado.programacion_enlaces (id, unidad_id, servicio_id, que, token_hash, version_clave, creado_por,
                                                apagado_en, apagado_por)
      values (p_id, m.unidad_id, v_servicio, p_que, p_hash, p_version, m.id,
              case when v_apagado then now() end, case when v_apagado then m.id end) returning * into e;
    end if;
  end if;
  return jsonb_build_object('enlace', case when e.id is not null then
           jsonb_build_object('id', e.id, 'version_clave', e.version_clave, 'apagado', e.apagado_en is not null,
                              'movimiento', e.movimiento) end)
         || case when p_que = 'colegiada' then jsonb_build_object('envio_automatico', coalesce(
                   (select q.enlace_envio_automatico from public.quirofano_unidad q where q.unidad_id = m.unidad_id), true),
                   -- Sin el de siempre, puede haber de los que se repartieron para una semana.
                   'de_semana', e.id is null and exists (select from privado.colegiada_enlaces x
                     where x.unidad_id = m.unidad_id and x.servicio_id = v_servicio and x.apagado_en is null
                       and x.caduca_en > now()))
                 else '{}' end
         || case when v_igual or v_mio then '{}'::jsonb
                 else jsonb_build_object('choque', jsonb_build_object('por', app.guardado_quien(v_por), 'en', v_en)) end;
end $$;
revoke all on function app.fn_programacion_enlace(text, uuid, bytea, integer, uuid, integer, text) from public, anon, authenticated, service_role;
grant execute on function app.fn_programacion_enlace(text, uuid, bytea, integer, uuid, integer, text) to authenticated;
comment on function app.fn_programacion_enlace(text, uuid, bytea, integer, uuid, integer, text) is
  'guardado: encender, cambiar, renovar y apagar comparan lo visto (p_visto y p_movimiento) con lo vigente y, si ya no es eso, no tocan nada.';

-- Quitar a un moderador (0810) y, si se pide, cambiar el enlace. Primero el enlace: quien se quita ya no podría.
drop function app.fn_quitar_moderador(uuid);
create function app.fn_quitar_moderador(p_id uuid, p_enlace uuid default null, p_hash bytea default null,
                                        p_version integer default null, p_visto uuid default null,
                                        p_movimiento integer default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_anfitrion uuid := app.anfitrion_de(m.unidad_id);
  v_persona uuid;
  r jsonb := '{}';
begin
  if p_visto is not null then
    r := app.fn_programacion_enlace('renovar', p_enlace, p_hash, p_version, p_visto, p_movimiento, 'colegiada');
  end if;
  update public.moderadores_colegiada k set anulado_en = now(), anulado_por = m.id
   where k.id = p_id and k.servicio_id = v_anfitrion and k.unidad_id = m.unidad_id and k.anulado_en is null
  returning k.personal_id into v_persona;
  if v_persona is null then
    raise exception 'Moderador no encontrado en tu colegiada' using errcode = '42501';
  end if;
  perform app.registrar_evento_acceso(v_anfitrion, 'moderador_quitado', v_persona, null,
                                      format('Por %s', m.nombre_completo), auth.uid());
  return r;
end $$;
revoke all on function app.fn_quitar_moderador(uuid, uuid, bytea, integer, uuid, integer) from public, anon, authenticated, service_role;
grant execute on function app.fn_quitar_moderador(uuid, uuid, bytea, integer, uuid, integer) to authenticated;
comment on function app.fn_quitar_moderador(uuid, uuid, bytea, integer, uuid, integer) is
  'guardado: quitar un nombramiento es definitivo; el segundo no cambia nada, y el enlace compara lo visto en fn_programacion_enlace.';

-- Quitar a una persona del directorio y, si se pide, cambiar el enlace: las dos cosas o ninguna.
drop function app.fn_quitar_persona_colegiada(uuid);
create function app.fn_quitar_persona_colegiada(p_personal uuid, p_id uuid default null, p_hash bytea default null,
                                                p_version integer default null, p_visto uuid default null,
                                                p_movimiento integer default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  ctx record := app.colegiada_moderador_unidad();
  q record;
  v_por uuid;
  v_en timestamptz;
begin
  -- Dos que quitan a la misma persona se forman en fila (la llave de fn_guardar_persona_colegiada).
  perform pg_advisory_xact_lock(hashtextextended('colegiada_persona:' || ctx.unidad::text || ':' || p_personal::text, 0));
  select * into q from app.colegiada_persona_del_panel(ctx.unidad, p_personal);
  if (q.persona).id is null then
    -- ¿Ya la quitaron? Lo dice su ficha o, si no tiene, el registro de Acceso, por donde pasa toda baja.
    select coalesce(f.baja_por, y.id), coalesce(f.baja_en, e.ocurrido_en) into v_por, v_en
      from public.eventos_acceso e
      join public.personal x on x.id = e.personal_id and x.unidad_id = e.unidad_id and x.servicio_id = e.servicio_id
       and not x.activo
      left join public.personal y on y.auth_user_id = e.auth_user_id and y.unidad_id = e.unidad_id
      left join public.colegiada_personas f on f.personal_id = x.id and f.unidad_id = e.unidad_id and f.servicio_id = e.servicio_id
     where e.unidad_id = ctx.unidad and e.servicio_id = ctx.anfitrion and e.personal_id = p_personal
       and e.tipo = 'colegiada_baja'
     order by e.ocurrido_en desc limit 1;
    if v_en is null then
      raise exception 'Persona no disponible en tu colegiada' using errcode = 'P0002';
    end if;
    if v_por is distinct from (ctx.moderador).id then
      return jsonb_build_object('ya_quitada', jsonb_build_object('por', app.guardado_quien(v_por), 'en', v_en));
    end if;
    -- La quitó quien repite porque se perdió la respuesta: se contesta como la primera vez.
  elsif q.papel = 'moderador' then
    raise exception '%', case when q.de_fabrica then 'El jefe dueño de la plataforma no se quita'
                              else 'Es moderador: primero quítalo de los moderadores' end
      using errcode = 'P0001';
  else
    -- Acceso: deja de entrar (cierra sus equipos y anula sus códigos).
    perform app.fn_baja_colegiada(p_personal);
    update public.colegiada_personas x set baja_en = now(), baja_por = (ctx.moderador).id
     where x.unidad_id = ctx.unidad and x.servicio_id = ctx.anfitrion and x.personal_id = p_personal and x.baja_en is null;
  end if;
  return jsonb_build_object('ya_quitada', null)
         || case when p_visto is null then '{}'::jsonb
                 else app.fn_programacion_enlace('renovar', p_id, p_hash, p_version, p_visto, p_movimiento, 'colegiada') end;
end $$;
revoke all on function app.fn_quitar_persona_colegiada(uuid, uuid, bytea, integer, uuid, integer) from public, anon, authenticated, service_role;
grant execute on function app.fn_quitar_persona_colegiada(uuid, uuid, bytea, integer, uuid, integer) to authenticated;
comment on function app.fn_quitar_persona_colegiada(uuid, uuid, bytea, integer, uuid, integer) is
  'guardado: si otra persona ya la quitó, no toca nada y dice quién; el enlace compara lo visto en fn_programacion_enlace.';

-- ── 3. Cada dirección abre solo lo suyo ─────────────────────────────────────────────────────────
create or replace function app.programacion_enlace_de(p_hash bytea)
returns table (id uuid, unidad_id uuid, servicio_id uuid, dias date[], hoy date, abre boolean)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select e.id, e.unidad_id, e.servicio_id, e.dias,
         (app.oficial_ahora(e.unidad_id) at time zone app.zona_horaria_unidad(e.unidad_id))::date, e.abre
    from (select f.id, f.unidad_id, f.servicio_id, null::date[] as dias,
                 f.cambiado_en is null and f.apagado_en is null
                 and f.servicio_id is not distinct from app.anfitrion_de(f.unidad_id) as abre
            from privado.programacion_enlaces f where f.token_hash = p_hash and f.que = 'programacion'
          union all
          select d.id, d.unidad_id, d.servicio_id, d.dias,
                 d.apagado_en is null and d.caduca_en > app.oficial_ahora(d.unidad_id)
                 and not exists (select from privado.programacion_enlaces f
                                  where f.unidad_id = d.unidad_id and f.servicio_id = d.servicio_id and f.que = 'programacion' and f.cambiado_en is null and f.apagado_en is not null)
            from privado.oficial_enlaces d where d.token_hash = p_hash) e
$$;

-- El enlace de la colegiada con esa huella y si hoy abre: el fijo (sin ciclo) o el de una semana, repartido antes de 1489.
-- Sin renglón: nunca existió. Interna.
create function app.colegiada_enlace_de(p_hash bytea)
returns table (id uuid, unidad_id uuid, servicio_id uuid, ciclo_id uuid, abre boolean)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select f.id, f.unidad_id, f.servicio_id, null::uuid,
         f.cambiado_en is null and f.apagado_en is null and f.servicio_id is not distinct from app.anfitrion_de(f.unidad_id)
    from privado.programacion_enlaces f where f.token_hash = p_hash and f.que = 'colegiada'
  union all
  select d.id, d.unidad_id, d.servicio_id, d.ciclo_id,
         d.apagado_en is null and d.caduca_en > app.oficial_ahora(d.unidad_id)
         and not exists (select from privado.programacion_enlaces f
                          where f.unidad_id = d.unidad_id and f.servicio_id = d.servicio_id and f.que = 'colegiada' and f.cambiado_en is null
                            and f.apagado_en is not null)
    from privado.colegiada_enlaces d where d.token_hash = p_hash
$$;
revoke all on function app.colegiada_enlace_de(bytea) from public, anon, authenticated, service_role;

-- Las semanas que enseña: autorizadas y sin terminar; con p_ciclo, solo esa. Interna.
create function app.colegiada_enlace_semanas(p_unidad uuid, p_servicio uuid, p_ciclo uuid) returns setof public.colegiada_ciclos
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select c.* from public.colegiada_ciclos c
   where c.unidad_id = p_unidad and c.servicio_id = p_servicio and (p_ciclo is null or c.id = p_ciclo) and c.cerrada_en is not null
     -- El margen deja usar la fecha; la hora exacta la decide la zona de la unidad.
     and upper(c.rango) >= app.oficial_ahora(p_unidad)::date - 1
     and app.colegiada_enlace_caduca(c) > app.oficial_ahora(p_unidad)
   order by lower(c.rango), c.id
$$;
revoke all on function app.colegiada_enlace_semanas(uuid, uuid, uuid) from public, anon, authenticated, service_role;

-- La huella de lo que enseña: cambia al autorizarse o terminar una semana y con cada cambio posterior. Interna.
create function app.colegiada_enlace_huella(p_id uuid, p_unidad uuid, p_servicio uuid, p_ciclo uuid) returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select md5(concat_ws('|', p_id, (
           select string_agg(concat_ws(':', c.id, extract(epoch from c.cerrada_en),
                    (select concat_ws('v', count(*), max(extract(epoch from k.en)))
                       from public.programaciones_quirofano p
                       join public.programacion_cambios k on k.programacion_id = p.id and k.servicio_id = p.servicio_id
                      where p.unidad_id = p_unidad and p.fecha >= lower(c.rango) and p.fecha < upper(c.rango)
                        and k.en > c.cerrada_en)), ',' order by lower(c.rango), c.id)
             from app.colegiada_enlace_semanas(p_unidad, p_servicio, p_ciclo) c)))
$$;
revoke all on function app.colegiada_enlace_huella(uuid, uuid, uuid, uuid) from public, anon, authenticated, service_role;

-- Para la página abierta: ¿sigue abriendo, y es lo que ya enseña? Nulo: ya no, o nunca existió (y ese cuenta para el freno).
create function app.programacion_publica_huella(p_hash bytea, p_ip text) returns text
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e record;
begin
  select * into e from app.colegiada_enlace_de(p_hash);
  if not found then
    perform app.oficial_enlace_inventado(p_ip);
    return null;
  end if;
  return case when e.abre then app.colegiada_enlace_huella(e.id, e.unidad_id, e.servicio_id, e.ciclo_id) end;
end $$;
revoke all on function app.programacion_publica_huella(bytea, text) from public, anon, authenticated, service_role;
grant execute on function app.programacion_publica_huella(bytea, text) to service_role;

-- Una semana como sale en la página (0993). Nada de ids internos: cada cirugía lleva una `clave` opaca y estable solo para
-- ESE enlace, con la que la página guarda su palomita y resalta sus cambios. La sala va por su nombre. Interna.
create function app.programacion_publica_semana(p_hash bytea, c public.colegiada_ciclos) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'desde', lower(c.rango), 'hasta', upper(c.rango) - 1, 'autorizada_en', c.cerrada_en,
    'autorizada_por', (select x.nombre_completo from public.personal x where x.id = c.cerrada_por and x.unidad_id = c.unidad_id),
    'caduca_en', app.colegiada_enlace_caduca(c), 'turnos', t.tablero -> 'turnos',
    'salas', (select coalesce(jsonb_agg(s ->> 'nombre' order by (s ->> 'orden')::integer, s ->> 'nombre'), '[]')
                from jsonb_array_elements(t.tablero -> 'salas') s),
    'cirugias', (select coalesce(jsonb_agg(jsonb_build_object(
                     'clave', app.colegiada_clave_publica(p_hash, (x ->> 'id')::uuid),
                     'paciente', x -> 'paciente', 'nss', x -> 'nss', 'agregado', x -> 'agregado',
                     'edad', x -> 'edad', 'diagnostico', x -> 'diagnostico',
                     'diagnostico_cie10', x -> 'diagnostico_cie10', 'procedimiento', x -> 'procedimiento',
                     'procedimiento_cie9', x -> 'procedimiento_cie9', 'cirujano', x -> 'cirujano',
                     'sangre', x -> 'sangre', 'sala', s.nombre, 'fecha', x -> 'fecha', 'turno', x -> 'turno',
                     'hora_inicio', x -> 'hora_inicio', 'hora_fin', x -> 'hora_fin',
                     'duracion_min', x -> 'duracion_min', 'cancelada', x -> 'cancelada',
                     'servicio', (x -> 'servicio') - 'id')
                   order by x ->> 'fecha', x ->> 'hora_inicio', s.nombre), '[]')
                   from jsonb_array_elements(t.tablero -> 'cirugias') x
                   join public.salas s on s.id = (x ->> 'sala_id')::uuid and s.unidad_id = c.unidad_id
                  where x ->> 'estado' = 'programada' or (x ->> 'cancelada')::boolean),
    'cambios', (select coalesce(jsonb_agg(jsonb_build_object(
                    'clave', app.colegiada_clave_publica(p_hash, (k ->> 'programacion_id')::uuid),
                    'tipo', k -> 'tipo', 'en', k -> 'en', 'motivo', k -> 'motivo',
                    'antes', k -> 'antes', 'despues', k -> 'despues', 'paciente', k -> 'paciente',
                    'servicio', k -> 'servicio') order by k ->> 'en'), '[]')
                  from jsonb_array_elements(app.colegiada_cambios_posteriores(c.unidad_id, c.id, c.cerrada_en, null)) k))
    from (select app.colegiada_tablero_semana(c.unidad_id, lower(c.rango), upper(c.rango) - 1, c.cerrada_en) as tablero) t
$$;
revoke all on function app.programacion_publica_semana(bytea, public.colegiada_ciclos) from public, anon, authenticated, service_role;

create or replace function app.programacion_publica(p_hash bytea, p_ip text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e record;
  v_semanas jsonb;
  v_termina timestamptz;
begin
  -- El freno es para quien prueba enlaces que nunca existieron; el vigente pasa siempre (1394).
  select * into e from app.colegiada_enlace_de(p_hash);
  if not found then
    return jsonb_build_object('estado', case when app.oficial_enlace_inventado(p_ip) then 'no_disponible' else 'espera' end);
  end if;
  if not e.abre then
    return jsonb_build_object('estado', 'no_disponible');
  end if;
  select jsonb_agg(app.programacion_publica_semana(p_hash, c) order by lower(c.rango), c.id), min(app.colegiada_enlace_caduca(c))
    into v_semanas, v_termina
    from app.colegiada_enlace_semanas(e.unidad_id, e.servicio_id, e.ciclo_id) c;
  if v_semanas is null then
    return jsonb_build_object('estado', 'sin_autorizar', 'huella', app.colegiada_enlace_huella(e.id, e.unidad_id, e.servicio_id, e.ciclo_id));
  end if;
  insert into auditoria.lecturas (unidad_id, servicio_id, objeto_tipo, objeto_id, accion, ambito, ip, contexto_origen)
  values (e.unidad_id, e.servicio_id, 'colegiada_enlace', e.id, 'ver', 'enlace_publico',
          case when p_ip ~ '^[0-9a-fA-F:.]{2,45}$' then p_ip::inet end, 'programacion_publica');
  return jsonb_build_object(
    'estado', 'publicada', 'huella', app.colegiada_enlace_huella(e.id, e.unidad_id, e.servicio_id, e.ciclo_id),
    -- Al terminar una semana la página se tapa sola a esa hora y vuelve a leer.
    'faltan_ms', ceil(1000 * extract(epoch from v_termina - app.oficial_ahora(e.unidad_id)))::bigint,
    'unidad', (select u.nombre from public.unidades u where u.id = e.unidad_id),
    'zona', app.zona_horaria_unidad(e.unidad_id), 'semanas', v_semanas);
end $$;
