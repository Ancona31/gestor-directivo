-- «Deshacer» una baja regresa a esa persona sus pendientes que nadie haya tomado ni cambiado (Project Manager, 2-ene-2027).
--
--  · Regresa solo lo que soltó esa baja (1570): a quién estaba asignado y su «Voy yo» de un prioritario. La tanda del modo pendientes no.
--  · Se decide pendiente por pendiente. Lo que otra persona tomó, reasignó, cerró o cambió se queda como está.
--  · Sus series vuelven a ser suyas desde la vuelta siguiente.
--  · La fila soltada se queda en el historial y nace otra con la misma fecha y el mismo «visto»: no avisa como nueva.
--  · Reactivar sin «Deshacer» sigue sin regresar nada.

create table privado.bajas_que_soltaron (
  cambio bigint not null,
  unidad_id uuid not null,
  servicio_id uuid not null,
  persona_id uuid not null,
  asignaciones uuid[] not null,
  tomas uuid[] not null,
  tandas uuid[] not null,
  deshecha_en timestamptz,
  deshecha_por uuid,
  primary key (servicio_id, cambio),
  check ((deshecha_en is null) = (deshecha_por is null)),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (persona_id, servicio_id) references public.personal (id, servicio_id),
  foreign key (deshecha_por, servicio_id) references public.personal (id, servicio_id)
);
comment on table privado.bajas_que_soltaron is
  'Qué soltó cada baja de un residente (cambio: el de la persona en la bitácora) y si se deshizo.';
create index on privado.bajas_que_soltaron (persona_id, servicio_id);
create index on privado.bajas_que_soltaron (deshecha_por, servicio_id);
alter table privado.bajas_que_soltaron enable row level security;
alter table privado.bajas_que_soltaron force row level security;
revoke all on privado.bajas_que_soltaron from public, anon, authenticated, service_role;

-- Una baja que se deshizo no cuenta; las demás, sí.
create or replace function app.sigue_desde(p_persona uuid, p_servicio uuid, p_desde timestamptz) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select from public.personal x where x.id = p_persona and x.servicio_id = p_servicio and x.activo)
     and not exists (select from auditoria.cambios b
                      where p_desde < now() and b.tabla = 'public.personal' and b.registro_id = p_persona and b.servicio_id = p_servicio and b.operacion = 'U'
                        and b.campos && '{activo}' and b.despues ->> 'activo' = 'false' and b.ocurrido_en > p_desde
                        and not exists (select from privado.bajas_que_soltaron d
                                         where d.cambio = b.id and d.servicio_id = p_servicio and d.deshecha_en is not null))
$$;

-- Anota qué soltó; lo demás, igual que en la 1570.
create or replace function app.baja_suelta_pendientes() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_por uuid := (select x.id from public.personal x where x.id = app.personal_actual() and x.servicio_id = new.servicio_id);
  v_asignaciones uuid[];
  v_tomas uuid[];
  v_tandas uuid[];
begin
  -- Espera a quien le esté asignando algo; desde aquí, nadie más le asigna (app.lo_suyo_si_sigue).
  perform pg_advisory_xact_lock(hashtextextended('baja:' || new.id, 0));
  -- Mismo orden de candados que al completar: la estancia y luego sus filas hijas.
  perform from public.estancias e
   where e.servicio_id = new.servicio_id and e.id in (
     select a.estancia_id from public.pendiente_asignaciones a join public.pendientes p on p.id = a.pendiente_id and p.servicio_id = a.servicio_id
      where a.servicio_id = new.servicio_id and a.asignada_a = new.id and a.retirada_en is null and p.estado = 'abierto'
     union all
     select t.estancia_id from public.pendiente_tomas t join public.pendientes p on p.id = t.pendiente_id and p.servicio_id = t.servicio_id
      where t.servicio_id = new.servicio_id and t.persona_id = new.id and t.soltada_en is null and p.estado = 'abierto')
   order by e.id for no key update;
  perform from public.pendiente_asignaciones a
   where a.servicio_id = new.servicio_id and a.asignada_a = new.id and a.retirada_en is null order by a.id for update;
  with x as (
    update public.pendiente_asignaciones a set retirada_en = now(), retirada_por = coalesce(v_por, a.asignada_por)
      from public.pendientes p
     where p.id = a.pendiente_id and p.servicio_id = new.servicio_id and p.estado = 'abierto'
       and a.servicio_id = new.servicio_id and a.asignada_a = new.id and a.retirada_en is null
    returning a.id)
  select array_agg(x.id) into v_asignaciones from x;
  with x as (
    update public.pendiente_tomas t set soltada_en = now(), soltada_motivo = 'retirada'
     where t.servicio_id = new.servicio_id and t.id in (select x.id from public.pendiente_tomas x
                      join public.pendientes p on p.id = x.pendiente_id and p.servicio_id = x.servicio_id and p.estado = 'abierto'
                     where x.servicio_id = new.servicio_id and x.persona_id = new.id and x.soltada_en is null and x.origen = 'prioritario'
                     order by x.id for update of x)
    returning t.id)
  select array_agg(x.id) into v_tomas from x;
  -- Las del modo no se esperan: su tanda se mueve sin la estancia, y la que se esté moviendo caduca sola (app.modo_toma_caduca).
  with x as (
    update public.pendiente_tomas t set soltada_en = now(), soltada_motivo = 'retirada'
     where t.servicio_id = new.servicio_id and t.id in (select x.id from public.pendiente_tomas x
                      join public.pendientes p on p.id = x.pendiente_id and p.servicio_id = x.servicio_id and p.estado = 'abierto'
                     where x.servicio_id = new.servicio_id and x.persona_id = new.id and x.soltada_en is null and x.origen = 'modo'
                     order by x.id for update of x skip locked)
    returning t.id)
  select array_agg(x.id) into v_tandas from x;
  -- Qué soltó esta baja, por si se deshace (app.baja_regresa_pendientes).
  if new.tipo = 'residente' then
    insert into privado.bajas_que_soltaron (cambio, unidad_id, servicio_id, persona_id, asignaciones, tomas, tandas)
    select c.cambio, new.unidad_id, new.servicio_id, new.id, coalesce(v_asignaciones, '{}'), coalesce(v_tomas, '{}'), coalesce(v_tandas, '{}')
      from app.cambio_de_activo(new.id) c (cambio) where c.cambio is not null
    on conflict do nothing;
  end if;
  return null;
end $$;

-- ¿Alguien tomó o cambió ese pendiente después de la baja? Por la bitácora: lo que se guardó después, aunque empezara antes.
create function app.cambio_tras_la_baja(b privado.bajas_que_soltaron, p_pendiente uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (
    select from (
      select 'public.pendientes' as tabla, p_pendiente as id
      union all select 'public.pendiente_asignaciones', x.id from public.pendiente_asignaciones x
       where x.servicio_id = b.servicio_id and x.pendiente_id = p_pendiente and x.id <> all (b.asignaciones)
      union all select 'public.pendiente_tomas', x.id from public.pendiente_tomas x
       where x.servicio_id = b.servicio_id and x.pendiente_id = p_pendiente and x.id <> all (b.tomas || b.tandas)
      union all select 'public.pendiente_prioridades', x.id from public.pendiente_prioridades x where x.servicio_id = b.servicio_id and x.pendiente_id = p_pendiente
      union all select 'public.prioridad_no_se_pudo', x.id from public.prioridad_no_se_pudo x
        join public.pendiente_prioridades q on q.id = x.prioridad_id and q.servicio_id = x.servicio_id
       where x.servicio_id = b.servicio_id and q.pendiente_id = p_pendiente
      union all select 'public.pendiente_aplazamientos', x.id from public.pendiente_aplazamientos x
       where x.servicio_id = b.servicio_id and x.pendiente_id = p_pendiente and x.clase = 'no_se_pudo'
      union all select 'public.pendiente_actualizaciones', x.id from public.pendiente_actualizaciones x where x.servicio_id = b.servicio_id and x.pendiente_id = p_pendiente
      union all select 'public.pendiente_solicitudes', x.id from public.pendiente_solicitudes x where x.servicio_id = b.servicio_id and x.pendiente_id = p_pendiente
      union all select 'public.pendiente_resultados', x.id from public.pendiente_resultados x where x.servicio_id = b.servicio_id and x.pendiente_id = p_pendiente
      union all select 'public.pendiente_resultados_agregados', x.id from public.pendiente_resultados_agregados x where x.servicio_id = b.servicio_id and x.pendiente_id = p_pendiente
      union all select 'public.pendiente_donadores', x.id from public.pendiente_donadores x where x.servicio_id = b.servicio_id and x.pendiente_id = p_pendiente
      union all select 'public.programar_detenciones', x.id from public.programar_detenciones x where x.servicio_id = b.servicio_id and x.pendiente_id = p_pendiente
      union all select 'public.adjuntos', x.id from public.adjuntos x where x.servicio_id = b.servicio_id and x.pendiente_id = p_pendiente
      union all select 'public.formatos_emitidos', x.id from public.formatos_emitidos x where x.servicio_id = b.servicio_id and x.pendiente_id = p_pendiente) t
      join auditoria.cambios c on c.tabla = t.tabla and c.registro_id = t.id and c.servicio_id = b.servicio_id and c.id > b.cambio)
$$;

-- Interna: la llama app.fn_reactivar_persona al deshacer una baja, con el servicio y la persona ya tomados y la baja ya comprobada.
create function app.baja_regresa_pendientes(p_persona uuid, p_cambio bigint) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  b privado.bajas_que_soltaron;
  v_estancias uuid[];
  v_regresan uuid[];
begin
  -- Antes de regresar nada: desde aquí esa baja ya no cuenta (app.sigue_desde).
  update privado.bajas_que_soltaron x set deshecha_en = now(), deshecha_por = j.id
   where x.cambio = p_cambio and x.persona_id = p_persona and x.servicio_id = j.servicio_id and x.deshecha_en is null
  returning * into b;
  if b.cambio is null then
    return;
  end if;
  -- El mismo orden de candados que la baja. Quien ya lo esté tomando termina antes, y se queda con él.
  perform pg_advisory_xact_lock(hashtextextended('baja:' || p_persona, 0));
  select array_agg(x.estancia_id) into v_estancias from (
    select a.estancia_id from public.pendiente_asignaciones a where a.servicio_id = j.servicio_id and a.id = any (b.asignaciones)
    union select t.estancia_id from public.pendiente_tomas t where t.servicio_id = j.servicio_id and t.id = any (b.tomas)) x;
  perform from public.estancias e where e.servicio_id = j.servicio_id and e.id = any (v_estancias) order by e.id for no key update;
  select array_agg(p.id) into v_regresan
    from public.pendientes p join public.estancias e on e.id = p.estancia_id and e.servicio_id = p.servicio_id and e.egreso_en is null
   where p.servicio_id = j.servicio_id and p.estado = 'abierto' and p.estancia_id = any (v_estancias)
     and (exists (select from public.pendiente_asignaciones a where a.servicio_id = j.servicio_id and a.pendiente_id = p.id and a.id = any (b.asignaciones))
          or exists (select from public.pendiente_tomas t where t.servicio_id = j.servicio_id and t.pendiente_id = p.id and t.id = any (b.tomas)))
     and not app.cambio_tras_la_baja(b, p.id);
  insert into public.pendiente_asignaciones
    (unidad_id, servicio_id, pendiente_id, estancia_id, asignada_a, asignada_por, origen, asignada_en, vista_en)
  select a.unidad_id, a.servicio_id, a.pendiente_id, a.estancia_id, a.asignada_a, a.asignada_por, a.origen, a.asignada_en, a.vista_en
    from public.pendiente_asignaciones a
   where a.servicio_id = j.servicio_id and a.id = any (b.asignaciones) and a.pendiente_id = any (v_regresan)
  on conflict do nothing;
  insert into public.pendiente_tomas (unidad_id, servicio_id, pendiente_id, estancia_id, persona_id, origen, tomada_en, ultimo_avance_en)
  select t.unidad_id, t.servicio_id, t.pendiente_id, t.estancia_id, t.persona_id, t.origen, t.tomada_en, t.ultimo_avance_en
    from public.pendiente_tomas t
   where t.servicio_id = j.servicio_id and t.id = any (b.tomas) and t.pendiente_id = any (v_regresan)
  on conflict do nothing;
end $$;

revoke all on function app.cambio_tras_la_baja(privado.bajas_que_soltaron, uuid), app.baja_regresa_pendientes(uuid, bigint)
  from public, anon, authenticated, service_role;

-- De Acceso (versión de la 1385), con su permiso: solo se agrega la línea de «p_cambio», que llega nada más con «Deshacer».
CREATE OR REPLACE FUNCTION app.fn_reactivar_persona(p_persona uuid, p_lugar smallint DEFAULT NULL::smallint, p_clave uuid DEFAULT NULL::uuid, p_cambio bigint DEFAULT NULL::bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  j public.personal := app.jefatura_de_la_sesion();
  p public.personal;
  v_previo jsonb;
  v_lugar smallint := p_lugar;
begin
  v_previo := app.guardado_repetido(p_clave, 'reactivar', jsonb_build_object(
    'persona', p_persona, 'lugar', p_lugar, 'cambio', p_cambio));
  perform from public.servicios s where s.id = j.servicio_id for no key update;
  p := app.persona_de_la_jefatura(j, p_persona);
  if v_previo is not null then
    perform app.repetido_se_retiro(not p.activo, 'public.personal', p.id, '{activo}');
    return v_previo;
  end if;
  perform app.revisar_cambio_de_activo(p.id, p_cambio);
  if p.activo then
    return app.guardado_listo(p_clave, '{"igual": true, "lugar": null}');
  end if;
  if p.tipo <> 'medico_base' then
    v_lugar := null;
  elsif exists (select from public.medicos_base m
                 where m.servicio_id = j.servicio_id and m.orden_rol = v_lugar and m.personal_id <> p.id) then
    select max(m.orden_rol) + 1 into v_lugar from public.medicos_base m where m.servicio_id = j.servicio_id;
  end if;
  update public.personal x set activo = true where x.id = p.id;
  if p_cambio is not null then perform app.baja_regresa_pendientes(p.id, p_cambio); end if;
  if v_lugar is not null then
    update public.medicos_base m set orden_rol = v_lugar where m.personal_id = p.id;
  end if;
  return app.guardado_listo(p_clave, jsonb_build_object(
    'igual', false, 'lugar', v_lugar, 'cambio', app.cambio_de_activo(p.id)));
end $function$;
