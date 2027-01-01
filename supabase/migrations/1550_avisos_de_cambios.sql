-- Registro de cambios, PR 3 (fase 3, docs/propuestas/fase-3-registro-de-cambios.md): el aviso de que hay algo nuevo, a quién le
-- llega y el interruptor por módulo. Ninguna pantalla lo oye todavía: los canales de hoy siguen igual.
--
--  · Al confirmar un guardado sale un aviso por grupo: servicio, hospital, cada empresa y cada persona a la que le toca. Lleva lo mismo que la libreta (clase,
--    id y día), quién lo hizo y el número de la transacción, para que quien ya lo leyó no relea. Nunca nombres ni textos.
--  · El aviso solo sirve para preguntar pronto. Si falla o se pierde, el guardado vale igual y la libreta lo tiene.
--  · Qué canales oye cada quien lo decide la base con su sesión; nadie puede mandar desde el navegador.

-- ── El aviso ─────────────────────────────────────────────────────────────────────

-- El canal de un grupo.
create function app.canal_de_cambios(p_alcance text, p_unidad uuid, p_servicio uuid, p_empresa uuid, p_persona uuid) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select 'cambios:' || p_alcance || ':' || case p_alcance when 'hospital' then p_unidad when 'empresa' then p_empresa when 'persona' then p_persona else p_servicio end
$$;

-- Lo de la 1547 (en pausa no se anota), y la marca de que este guardado tiene algo por avisar.
create or replace function app.registro_sin_pausa() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  if exists (select from privado.registro_estado e where e.servicio_id = new.servicio_id and e.en_pausa) then
    return null;
  end if;
  perform set_config('argus.por_avisar', 'si', true);
  return new;
end $$;

-- Corre al confirmar, cuando ya está anotado todo. El primer renglón avisa por todos; los demás ya no hallan la marca. Si algo
-- anota después, al final de la misma transacción, la marca vuelve y sale otro aviso.
create function app.avisar_cambios() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  g record;
begin
  if coalesce(current_setting('argus.por_avisar', true), '') <> 'si' then
    return null;
  end if;
  perform set_config('argus.por_avisar', '', true);
  if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is null then
    return null;
  end if;
  begin
    for g in
      select r.canal, count(*) as n, jsonb_agg(jsonb_strip_nulls(jsonb_build_object('clase', r.clase, 'sujeto', r.sujeto, 'dia', r.dia))) filter (where r.orden <= 50) as cambios
        from (select d.*, row_number() over (partition by d.canal) as orden
                from (select distinct app.canal_de_cambios(c.alcance, c.unidad_id, c.servicio_id, c.empresa_id, c.sujeto) as canal, c.clase, nullif(c.sujeto, c.servicio_id) as sujeto, c.dia
                        from privado.registro_cambios c where c.tx = new.tx) d) r
       group by r.canal
    loop
      execute 'select realtime.send($1, $2, $3, true)'
        using jsonb_build_object('tx', new.tx::text, 'por', app.personal_actual(), 'completa', g.n > 50, 'cambios', case when g.n > 50 then '[]' else g.cambios end), 'cambios', g.canal;
    end loop;
  exception when others then
    raise warning 'Registro de cambios: no se pudo avisar (%)', sqlerrm;
  end;
  return null;
end $$;

-- Para juntar lo de una transacción sin importar el servicio.
create index registro_cambios_tx on privado.registro_cambios (tx);
create constraint trigger avisar after insert on privado.registro_cambios deferrable initially deferred for each row execute function app.avisar_cambios();

-- ── El interruptor ───────────────────────────────────────────────────────────────

-- Por servicio y módulo. Sin renglón, apagado: la pantalla oye y relee como hasta hoy. Se lee con app.cambios_de_la_sesion.
create table privado.lectura_por_cambios (
  unidad_id uuid not null,
  servicio_id uuid not null,
  modulo text not null check (modulo in ('piso', 'quirofano', 'material', 'acceso')),
  activo boolean not null default false,
  actualizado_en timestamptz not null default now(),
  primary key (servicio_id, modulo),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id)
);
alter table privado.lectura_por_cambios enable row level security;
alter table privado.lectura_por_cambios force row level security;
revoke all on privado.lectura_por_cambios from public, anon, authenticated, service_role;

-- De operador. Quirófano se mueve en todos los servicios del hospital a la vez, porque comparten salas y programación.
create function app.leer_por_cambios(p_servicio uuid, p_modulo text, p_activo boolean) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.lectura_por_cambios (unidad_id, servicio_id, modulo, activo)
  select s.unidad_id, s.id, p_modulo, p_activo from public.servicios s
   where s.id = p_servicio or (p_modulo = 'quirofano' and s.unidad_id = (select x.unidad_id from public.servicios x where x.id = p_servicio))
  on conflict (servicio_id, modulo) do update set activo = excluded.activo, actualizado_en = now();
  if not found then
    raise exception 'Ese servicio no existe' using errcode = 'P0002';
  end if;
end $$;

-- Lo que necesita una pantalla al abrir, antes de leer sus datos: desde dónde preguntar después, qué canales oír y en qué
-- módulos ya se lee por cambios. Con un servicio del hospital en pausa, en ninguno: se lee como antes.
create function app.cambios_de_la_sesion() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  t record;
  v_modulos text[];
begin
  select array_agg(app.canal_de_cambios(x.alcance, x.unidad_id, x.servicio_id, x.empresa_id, x.persona_id) order by x.alcance, x.empresa_id) as canales, min(x.persona_id::text)::uuid as persona
    into t from app.temas_de_la_sesion() x;
  if t.persona is null then
    return '{"acceso": false}';
  end if;
  -- El interruptor es el del servicio de la persona: la colegiada y el proveedor no tienen otro.
  select array_agg(l.modulo order by l.modulo) into v_modulos
    from public.personal p join privado.lectura_por_cambios l on l.servicio_id = p.servicio_id and l.unidad_id = p.unidad_id and l.activo
   where p.id = t.persona and not exists (select from privado.registro_estado e where e.unidad_id = p.unidad_id and e.en_pausa);
  return jsonb_build_object('acceso', true, 'cursor', app.cambios_desde(null) -> 'cursor', 'canales', to_jsonb(t.canales), 'modulos', to_jsonb(coalesce(v_modulos, '{}')));
end $$;

-- ── Quién puede oír ──────────────────────────────────────────────────────────────

-- Para la política de Realtime: los canales de la sesión y ninguno más.
create function app.oye_cambios(p_canal text) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select from app.temas_de_la_sesion() t where app.canal_de_cambios(t.alcance, t.unidad_id, t.servicio_id, t.empresa_id, t.persona_id) = p_canal)
$$;

-- Aparte y repetible, como app.instalar_en_vivo: sirve si Realtime se activa después de migrar.
create function app.instalar_avisos_de_cambios() returns boolean
language plpgsql set search_path = pg_catalog, public, pg_temp as $$
begin
  if to_regclass('realtime.messages') is null or to_regprocedure('realtime.topic()') is null then
    return false;
  end if;
  execute 'drop policy if exists cambios_recibe on realtime.messages';
  execute $p$
    create policy cambios_recibe on realtime.messages for select to authenticated
      using (extension = 'broadcast' and (select realtime.topic()) like 'cambios:%' and (select app.oye_cambios(realtime.topic())))
  $p$;
  return true;
end $$;
do $$ begin perform app.instalar_avisos_de_cambios(); end $$;

revoke all on function app.canal_de_cambios(text, uuid, uuid, uuid, uuid), app.avisar_cambios(), app.leer_por_cambios(uuid, text, boolean),
  app.cambios_de_la_sesion(), app.oye_cambios(text), app.instalar_avisos_de_cambios() from public, anon, authenticated, service_role;
grant execute on function app.cambios_de_la_sesion(), app.oye_cambios(text) to authenticated;
