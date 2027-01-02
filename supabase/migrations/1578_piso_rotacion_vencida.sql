-- Al vencerse la rotación de un residente, lo suyo que sigue abierto pasa a la guardia, igual que en la baja (1570).
-- Aprobado por Ángel (2-ene-2027).
--
--  · Venció cuando ya no entra (app.dentro_de_su_rotacion, 1434): al acabar su último día en la hora de su hospital o, si ese
--    día estuvo de guardia, a la hora de corte en que la entrega. Hasta entonces, lo suyo es suyo.
--  · Conserva su prioridad, y las filas se quedan para el historial. Nadie lo retiró a mano: «retirada_por» queda vacío.
--  · Si después le alargan la rotación o lo reactivan, nada regresa solo: ni sus series ni lo que se reabra.
--  · Quien está dentro de una rotación, no ha terminado ninguna o no tiene fechas no cambia.
--  · Lo hace una tarea cada cinco minutos, servicio por servicio. Repetirla no cambia nada; lo que una no alcance, lo hace la siguiente.

-- ── 1. Cuándo se vio vencida ──────────────────────────────────────────────────
create table privado.rotaciones_vencidas (
  unidad_id uuid not null,
  servicio_id uuid not null,
  persona_id uuid not null,
  vencida_en timestamptz not null default now(),
  primary key (servicio_id, persona_id),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (persona_id, servicio_id) references public.personal (id, servicio_id)
);
comment on table privado.rotaciones_vencidas is
  'La última vez que lo de cada residente pasó a la guardia por vencerse su rotación. Lo que era suyo antes ya no lo es.';
create index on privado.rotaciones_vencidas (persona_id, servicio_id);
alter table privado.rotaciones_vencidas enable row level security;
alter table privado.rotaciones_vencidas force row level security;
revoke all on privado.rotaciones_vencidas from public, anon, authenticated, service_role;

-- ¿Ya terminó una rotación y hoy no está en otra?
create function app.rotacion_terminada(p_persona uuid, p_servicio uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select from public.residentes r cross join lateral app.hoy_del_servicio(r.servicio_id) h (hoy)
                  where r.personal_id = p_persona and r.servicio_id = p_servicio
                    and (r.fin_rotacion < h.hoy
                         or r.inicio_rotacion > h.hoy
                            and exists (select from public.rotaciones_residente x
                                         where x.residente_id = p_persona and x.servicio_id = p_servicio and x.anulado_en is null and x.fin < h.hoy))
                    and not app.dentro_de_su_rotacion(p_persona))
$$;

-- ¿Está vencida, o se venció desde entonces aunque ya tenga otra?
create function app.rotacion_vencio_desde(p_persona uuid, p_servicio uuid, p_desde timestamptz) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select app.rotacion_terminada(p_persona, p_servicio)
      or exists (select from privado.rotaciones_vencidas v
                  where v.persona_id = p_persona and v.servicio_id = p_servicio and v.vencida_en > p_desde)
$$;

-- Igual que en la 1573, y además sin una rotación vencida de por medio.
create or replace function app.sigue_desde(p_persona uuid, p_servicio uuid, p_desde timestamptz) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select from public.personal x where x.id = p_persona and x.servicio_id = p_servicio and x.activo)
     and not exists (select from auditoria.cambios b
                      where p_desde < now() and b.tabla = 'public.personal' and b.registro_id = p_persona and b.servicio_id = p_servicio and b.operacion = 'U'
                        and b.campos && '{activo}' and b.despues ->> 'activo' = 'false' and b.ocurrido_en > p_desde
                        and not exists (select from privado.bajas_que_soltaron d
                                         where d.cambio = b.id and d.servicio_id = p_servicio and d.deshecha_en is not null))
     and not app.rotacion_vencio_desde(p_persona, p_servicio, p_desde)
$$;

-- ── 2. Soltar, para la baja y para la rotación vencida ────────────────────────
-- Una asignación se puede retirar sin que nadie lo haga a mano.
alter table public.pendiente_asignaciones drop constraint pendiente_asignaciones_check,
  add constraint pendiente_asignaciones_retirada_check check (retirada_por is null or retirada_en is not null);

-- Lo mismo que hacía la 1573 con una persona, para las que se digan. p_por vacío: la baja sin sesión queda a nombre de quien la
-- asignó; la rotación vencida (p_sola), de nadie.
create function app.suelta_pendientes(p_servicio uuid, p_personas uuid[], p_por uuid, p_sola boolean,
                                      out asignaciones uuid[], out tomas uuid[], out tandas uuid[])
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  -- Espera a quien les esté asignando algo; desde aquí, nadie más les asigna (app.lo_suyo_si_sigue).
  perform pg_advisory_xact_lock(hashtextextended('baja:' || x.id, 0)) from (select i as id from unnest(p_personas) i order by i) x;
  -- Mismo orden de candados que al completar: la estancia y luego sus filas hijas.
  perform from public.estancias e
   where e.servicio_id = p_servicio and e.id in (
     select a.estancia_id from public.pendiente_asignaciones a join public.pendientes p on p.id = a.pendiente_id and p.servicio_id = a.servicio_id
      where a.servicio_id = p_servicio and a.asignada_a = any (p_personas) and a.retirada_en is null and p.estado = 'abierto'
     union all
     select t.estancia_id from public.pendiente_tomas t join public.pendientes p on p.id = t.pendiente_id and p.servicio_id = t.servicio_id
      where t.servicio_id = p_servicio and t.persona_id = any (p_personas) and t.soltada_en is null and p.estado = 'abierto')
   order by e.id for no key update;
  perform from public.pendiente_asignaciones a
   where a.servicio_id = p_servicio and a.asignada_a = any (p_personas) and a.retirada_en is null order by a.id for update;
  with x as (
    update public.pendiente_asignaciones a set retirada_en = now(), retirada_por = case when not p_sola then coalesce(p_por, a.asignada_por) end
      from public.pendientes p
     where p.id = a.pendiente_id and p.servicio_id = p_servicio and p.estado = 'abierto'
       and a.servicio_id = p_servicio and a.asignada_a = any (p_personas) and a.retirada_en is null
    returning a.id)
  select array_agg(x.id) into asignaciones from x;
  with x as (
    update public.pendiente_tomas t set soltada_en = now(), soltada_motivo = 'retirada'
     where t.servicio_id = p_servicio and t.id in (select x.id from public.pendiente_tomas x
                      join public.pendientes p on p.id = x.pendiente_id and p.servicio_id = x.servicio_id and p.estado = 'abierto'
                     where x.servicio_id = p_servicio and x.persona_id = any (p_personas) and x.soltada_en is null and x.origen = 'prioritario'
                     order by x.id for update of x)
    returning t.id)
  select array_agg(x.id) into tomas from x;
  -- Las del modo no se esperan: su tanda se mueve sin la estancia, y la que se esté moviendo caduca sola (app.modo_toma_caduca).
  with x as (
    update public.pendiente_tomas t set soltada_en = now(), soltada_motivo = 'retirada'
     where t.servicio_id = p_servicio and t.id in (select x.id from public.pendiente_tomas x
                      join public.pendientes p on p.id = x.pendiente_id and p.servicio_id = x.servicio_id and p.estado = 'abierto'
                     where x.servicio_id = p_servicio and x.persona_id = any (p_personas) and x.soltada_en is null and x.origen = 'modo'
                     order by x.id for update of x skip locked)
    returning t.id)
  select array_agg(x.id) into tandas from x;
end $$;

-- La baja hace lo mismo que en la 1573, con la función común.
create or replace function app.baja_suelta_pendientes() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_por uuid := (select x.id from public.personal x where x.id = app.personal_actual() and x.servicio_id = new.servicio_id);
  s record;
begin
  select * into s from app.suelta_pendientes(new.servicio_id, array[new.id], v_por, false);
  -- Qué soltó esta baja, por si se deshace (app.baja_regresa_pendientes).
  if new.tipo = 'residente' then
    insert into privado.bajas_que_soltaron (cambio, unidad_id, servicio_id, persona_id, asignaciones, tomas, tandas)
    select c.cambio, new.unidad_id, new.servicio_id, new.id, coalesce(s.asignaciones, '{}'), coalesce(s.tomas, '{}'), coalesce(s.tandas, '{}')
      from app.cambio_de_activo(new.id) c (cambio) where c.cambio is not null
    on conflict do nothing;
  end if;
  return null;
end $$;

-- Igual que en la 1570, salvo de quién queda lo que se reabre con la rotación ya vencida: de nadie.
create or replace function app.lo_suyo_si_sigue() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  f jsonb := to_jsonb(new);
  v_persona uuid := coalesce(f ->> 'asignada_a', f ->> 'persona_id')::uuid;
  v_desde timestamptz := coalesce(f ->> 'asignada_en', f ->> 'tomada_en')::timestamptz;
begin
  if coalesce(f ->> 'retirada_en', f ->> 'soltada_en') is not null
     or pg_try_advisory_xact_lock_shared(hashtextextended('baja:' || v_persona, 0))
        and app.sigue_desde(v_persona, new.servicio_id, v_desde) then
    return new;
  end if;
  if tg_op = 'INSERT' then
    return null;
  elsif tg_table_name = 'pendiente_asignaciones' then
    new.retirada_en := now();
    new.retirada_por := case when not app.rotacion_vencio_desde(v_persona, new.servicio_id, v_desde) then new.asignada_por end;
  else
    new.soltada_en := now();
    new.soltada_motivo := 'retirada';
  end if;
  return new;
end $$;

-- ── 3. La tarea ───────────────────────────────────────────────────────────────
-- A quién le toca: venció y no se ha anotado desde que cambiaron sus datos, o le queda algo abierto.
create function app.rotaciones_por_soltar(p_servicio uuid) returns setof uuid
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select r.personal_id from public.residentes r
   where r.servicio_id = p_servicio and (r.fin_rotacion is not null or r.inicio_rotacion is not null)
     and app.rotacion_terminada(r.personal_id, p_servicio)
     and (not exists (select from privado.rotaciones_vencidas v
                       where v.servicio_id = p_servicio and v.persona_id = r.personal_id and v.vencida_en >= r.actualizado_en)
          or exists (select from public.pendiente_asignaciones a join public.pendientes p on p.id = a.pendiente_id and p.servicio_id = a.servicio_id
                      where a.servicio_id = p_servicio and a.asignada_a = r.personal_id and a.retirada_en is null and p.estado = 'abierto')
          or exists (select from public.pendiente_tomas t join public.pendientes p on p.id = t.pendiente_id and p.servicio_id = t.servicio_id
                      where t.servicio_id = p_servicio and t.persona_id = r.personal_id and t.soltada_en is null and p.estado = 'abierto'))
$$;

-- Un servicio. Devuelve a cuántas personas se les soltó o anotó.
create function app.rotaciones_vencidas_servicio(p_servicio uuid) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_personas uuid[] := array(select app.rotaciones_por_soltar(p_servicio));
begin
  if cardinality(v_personas) = 0 then
    return 0;
  end if;
  -- Sus fechas no cambian mientras corre. A quien se las estén cambiando ahora, le toca en la siguiente.
  v_personas := array(select r.personal_id from public.residentes r
                       where r.servicio_id = p_servicio and r.personal_id = any (v_personas) order by r.personal_id for no key update skip locked);
  -- Ya con las fechas tomadas, se vuelve a mirar.
  v_personas := array(select x from app.rotaciones_por_soltar(p_servicio) x where x = any (v_personas));
  if cardinality(v_personas) = 0 then
    return 0;
  end if;
  perform app.suelta_pendientes(p_servicio, v_personas, null, true);
  insert into privado.rotaciones_vencidas as v (unidad_id, servicio_id, persona_id)
  select r.unidad_id, r.servicio_id, r.personal_id from public.residentes r where r.servicio_id = p_servicio and r.personal_id = any (v_personas)
  on conflict (servicio_id, persona_id) do update set vencida_en = excluded.vencida_en;
  return cardinality(v_personas);
end $$;

-- Todos, cada uno en su bloque: su error no detiene a los demás.
create function app.rotaciones_vencidas_todas() returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s record;
  n integer := 0;
begin
  for s in select x.id from public.servicios x where x.activo order by x.id loop
    begin
      n := n + app.rotaciones_vencidas_servicio(s.id);
    exception when others then
      raise warning 'Rotaciones vencidas del servicio %: % (%)', s.id, sqlerrm, sqlstate;
    end;
  end loop;
  return n;
end $$;

revoke all on function app.rotacion_terminada(uuid, uuid), app.rotacion_vencio_desde(uuid, uuid, timestamptz),
  app.suelta_pendientes(uuid, uuid[], uuid, boolean), app.rotaciones_por_soltar(uuid), app.rotaciones_vencidas_servicio(uuid),
  app.rotaciones_vencidas_todas() from public, anon, authenticated, service_role;

do $$
begin
  if not exists (select from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron no está disponible: no se programa rotaciones_vencidas (normal en el Postgres local)';
    return;
  end if;
  create extension if not exists pg_cron;
  -- A otro minuto que «series_de_pendientes», que toca los mismos pendientes.
  perform cron.schedule('rotaciones_vencidas', '2-59/5 * * * *', 'select app.rotaciones_vencidas_todas()');
end $$;
