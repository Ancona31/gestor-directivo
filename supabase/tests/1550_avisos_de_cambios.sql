-- 1550 · El aviso de que algo cambió: uno por grupo al confirmar, solo con ids, y cada quien oye lo suyo y nada más. Con dos hospitales,
-- dos servicios en cada uno y todos los tipos de cuenta. Con Supabase se prueba su Realtime; en Postgres solo, un sustituto con la misma forma.
begin;
\ir lib/dos_hospitales.sql
do $$
begin
  if to_regclass('realtime.messages') is null then
    create schema realtime;
    create table realtime.messages (id bigserial primary key, topic text not null, extension text not null, payload jsonb, event text, private boolean);
    create function realtime.topic() returns text language sql stable as $f$ select nullif(current_setting('realtime.topic', true), '') $f$;
    create function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void language sql
      as $f$ insert into realtime.messages (topic, extension, payload, event, private) values (topic, 'broadcast', payload, event, private) $f$;
    alter table realtime.messages enable row level security;
    grant usage on schema realtime to authenticated;
    grant select, insert on realtime.messages to authenticated;
    grant execute on function realtime.topic() to authenticated;
    assert app.instalar_avisos_de_cambios(), 'la política se instala con Realtime presente';
  end if;
end $$;
-- Solo cuenta lo que anota esta prueba, no lo que anotan las tablas (1547).
do $$
declare t record;
begin
  for t in select tgrelid::regclass as tabla, tgname from pg_trigger where tgname ~ '^anotar_' and not tgisinternal loop
    execute format('drop trigger %I on %s', t.tgname, t.tabla);
  end loop;
end $$;
delete from privado.registro_cambios;
set constraints all immediate;
set constraints all deferred;
delete from realtime.messages where topic like 'cambios:%';

-- Al confirmar: cuántos avisos, en qué canal y con qué. Y se empieza de nuevo.
create function pg_temp.avisos() returns text language plpgsql as $$
declare v text;
begin
  execute 'set constraints all immediate';
  assert not exists (select from realtime.messages where topic like 'cambios:%' and (event <> 'cambios' or not private or (select count(*) from jsonb_object_keys(payload) k where k not in ('tx', 'por', 'completa', 'cambios', 'id')) > 0)), 'privado y sin nada de más';
  assert not exists (select from realtime.messages where topic like 'cambios:%' and (topic like 'cambios:empresa:%') = (payload ? 'por')), 'a la empresa no se le dice quién (1558); a los demás, sí';
  select string_agg(format('%s %s: %s%s', split_part(topic, ':', 2), left(split_part(topic, ':', 3), 1), case when (payload ->> 'completa')::boolean then 'completa' end,
           (select string_agg(concat_ws(' ', x ->> 'clase', left(x ->> 'sujeto', 1), x ->> 'dia'), '+' order by x::text) from jsonb_array_elements(payload -> 'cambios') x)), ', ' order by topic) into v
    from realtime.messages where topic like 'cambios:%';
  execute 'set constraints all deferred';
  delete from realtime.messages where topic like 'cambios:%';
  delete from privado.registro_cambios;
  return v;
end $$;
create function pg_temp.anota(h text, clase text, alcance text default 'servicio', dia date default null, n int default 2, empresa int default null) returns void language sql as $$
  select app.anotar(pg_temp.id_de(pg_temp.hospital_de(h)), pg_temp.id_de(h), clase, pg_temp.id_de(h, n), dia, alcance, pg_temp.id_de(h, empresa)) $$;

do $$
declare v_tx text := pg_current_xact_id()::text;
begin
  -- Nada sale antes de confirmar; lo repetido va una vez; un aviso por grupo.
  perform pg_temp.anota('a', 'paciente'), pg_temp.anota('a', 'paciente'), pg_temp.anota('a', 'pendiente'), pg_temp.anota('a', 'cirugia', 'hospital', '2027-01-02'), pg_temp.anota('a', 'material', 'empresa', empresa => 1);
  assert not exists (select from realtime.messages where topic like 'cambios:%'), 'espera a confirmar';
  assert pg_temp.avisos() = 'empresa a: material a, hospital a: cirugia a 2027-01-02, servicio a: paciente a+pendiente a', 'uno por grupo';
  -- Lo de una persona, solo a ella.
  perform pg_temp.anota('a', 'acceso', 'persona', n => 5), pg_temp.anota('a', 'aviso', 'persona', n => 5);
  execute 'set constraints all immediate';
  assert (select array_agg(topic) from realtime.messages where topic like 'cambios:%') = array['cambios:persona:' || pg_temp.id_de('a', 5)], 'a esa persona';
  perform pg_temp.avisos();
  -- Dos servicios en el mismo guardado: el hospital, junto; cada servicio, aparte.
  perform pg_temp.anota('a', 'sala', 'hospital'), pg_temp.anota('e', 'sala', 'hospital'), pg_temp.anota('a', 'pase'), pg_temp.anota('e', 'pase'), pg_temp.anota('b', 'pase');
  assert pg_temp.avisos() = 'hospital a: sala a+sala e, servicio a: pase a, servicio b: pase b, servicio e: pase e', 'dos servicios';
  -- El número de la transacción, para no preguntar por lo ya leído.
  perform pg_temp.anota('a', 'pase');
  execute 'set constraints all immediate';
  assert (select payload ->> 'tx' from realtime.messages where topic like 'cambios:%') = v_tx, 'lleva su transacción';
  perform pg_temp.avisos();
  -- Quién lo hizo; y si es de toda la clase, va sin sujeto.
  perform pg_temp.entrar('a', 'residente'), app.anotar(pg_temp.id_de('a'), pg_temp.id_de('a'), 'guardia', pg_temp.id_de('a'));
  execute 'set constraints all immediate';
  assert (select payload @> jsonb_build_object('por', app.personal_actual(), 'cambios', jsonb_build_array('{"clase": "guardia"}'::jsonb)) and not (payload -> 'cambios' -> 0) ? 'sujeto'
            from realtime.messages where topic like 'cambios:%'), 'quién y toda la clase';
  assert app.personal_actual() is not null;
  perform pg_temp.avisos();
  -- Lo que se anota al final, cuando ya se avisó, sale en otro.
  perform pg_temp.anota('a', 'pase');
  execute 'set constraints all immediate';
  perform pg_temp.anota('a', 'guardia');
  assert pg_temp.avisos() like '%guardia a%', 'lo de al último también';
  -- Hasta 50; si son más, «completa».
  perform pg_temp.anota('a', 'estudio', n => g) from generate_series(1, 50) g;
  assert pg_temp.avisos() not like '%completa%', '50 caben';
  perform pg_temp.anota('a', 'estudio', n => g) from generate_series(1, 51) g;
  assert pg_temp.avisos() = 'servicio a: completa', '51, no';
  -- Lo que se deshace no avisa, y lo de antes sí.
  perform pg_temp.anota('a', 'pase');
  begin
    perform pg_temp.anota('a', 'guardia');
    raise exception 'zz';
  exception when raise_exception then null;
  end;
  assert pg_temp.avisos() = 'servicio a: pase a', 'deshecho';
  begin
    perform pg_temp.anota('a', 'guardia');
    raise exception 'zz';
  exception when raise_exception then null;
  end;
  assert pg_temp.avisos() is null, 'todo deshecho';
  -- En pausa, nada.
  perform app.pausar_registro(pg_temp.id_de('b')), pg_temp.anota('b', 'pase');
  assert pg_temp.avisos() is null, 'en pausa';
  perform app.pausar_registro(pg_temp.id_de('b'), false);
end $$;

-- Si Realtime falla, el guardado vale y queda anotado.
savepoint falla;
alter function realtime.send(jsonb, text, text, boolean) rename to send_antes;
create function realtime.send(jsonb, text, text, boolean) returns void language plpgsql as $$ begin raise exception 'caído'; end $$;
set local client_min_messages = error;
do $$
begin
  perform pg_temp.anota('a', 'pase');
  execute 'set constraints all immediate';
  assert (select count(*) from privado.registro_cambios) = 1, 'queda anotado';
end $$;
rollback to falla;

-- Quién oye qué: la base da sus canales y deja pasar esos y ninguno más, de todos los que hay.
-- Nacen encendidos (1571): aquí se parte de apagado.
delete from privado.lectura_por_cambios;
do $$ begin perform app.leer_por_cambios(pg_temp.id_de('a'), 'quirofano', true), app.leer_por_cambios(pg_temp.id_de('a'), 'piso', true), app.leer_por_cambios(pg_temp.id_de('b'), 'acceso', true); end $$;
insert into realtime.messages (topic, extension, payload, event, private)
  select c, 'broadcast', '{}', 'cambios', true from unnest(array['a', 'b', 'e', 'f']) h,
    unnest(array['cambios:servicio:' || pg_temp.id_de(h), 'cambios:hospital:' || pg_temp.id_de(h), 'cambios:empresa:' || pg_temp.id_de(h), 'cambios:servicio:', 'cambios:']) c;
insert into realtime.messages (topic, extension, payload, event, private) select 'cambios:persona:' || p.id, 'broadcast', '{}', 'cambios', true from public.personal p;
create temp table entraron (h text, quien text) on commit drop;
grant insert on entraron to authenticated;
create temp table canales on commit drop as select distinct topic from realtime.messages where topic like 'cambios:%';
grant select on canales to authenticated;
-- Cada quien tiene su propia empresa, no la de otro servicio.
set local session_replication_role = replica;
update public.proveedores_miembros m set referencia_externa = m.servicio_id where not exists (select from public.empresas_proveedoras e where e.id = m.referencia_externa);
set local session_replication_role = origin;
grant execute on all functions in schema pg_temp to authenticated;
set local role authenticated;
do $$
declare
  h text;
  p record;
  c text;
  v jsonb;
  v_oye text[];
  v_espera text[];
  v_modulos text;
begin
  foreach h in array array['a', 'b', 'e', 'f'] loop
    for p in select * from personas order by n loop
      perform pg_temp.entrar(h, p.quien);
      v := app.cambios_de_la_sesion();
      v_oye := '{}';
      for c in select topic from canales order by 1 loop
        perform set_config('realtime.topic', c, true);
        if exists (select from realtime.messages m where m.topic = c and m.extension = 'broadcast') then
          v_oye := v_oye || c;
        end if;
      end loop;
      v_espera := case when p.quien = 'proveedor' then array['cambios:empresa:' || pg_temp.id_de(h)]
                       when p.quien in ('colegiada', 'moderador') then array['cambios:hospital:' || pg_temp.id_de(pg_temp.hospital_de(h))]
                       else array['cambios:hospital:' || pg_temp.id_de(pg_temp.hospital_de(h)), 'cambios:servicio:' || pg_temp.id_de(h)] end;
      v_espera := array(select unnest(v_espera || coalesce('cambios:persona:' || (select c.personal_id from app.contexto_acceso() c), '')) order by 1);
      -- La colegiada es de un solo servicio del hospital, y la computadora sin persona no entra: ahí no se oye nada.
      if (v ->> 'acceso')::boolean then
        assert v_oye = v_espera, format('%s de %s oye %s; se esperaba %s', p.quien, h, v_oye, v_espera);
        assert array(select jsonb_array_elements_text(v -> 'canales') order by 1) = v_oye, format('%s de %s: le dicen los que oye', p.quien, h);
        v_modulos := case when h = 'a' then '["piso", "quirofano"]' when h = 'e' then '["quirofano"]' when h = 'b' then '["acceso"]' else '[]' end;
        assert v ->> 'modulos' = v_modulos, format('%s de %s: módulos %s', p.quien, h, v ->> 'modulos');
        assert split_part(v ->> 'cursor', '.', 1) = split_part(app.cambios_desde(null) ->> 'cursor', '.', 1), 'y desde dónde preguntar';
      else
        assert v_oye = '{}' and v = '{"acceso": false}', format('%s de %s, sin acceso, oye %s', p.quien, h, v_oye);
      end if;
      insert into pg_temp.entraron select h, p.quien where (v ->> 'acceso')::boolean;
      begin
        insert into realtime.messages (topic, extension, payload, event) values (v_espera[1], 'broadcast', '{}', 'cambios');
        raise exception 'nadie manda desde el navegador';
      exception when insufficient_privilege then null;
      end;
    end loop;
  end loop;
  perform set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '{}', true);
  assert app.cambios_de_la_sesion() = '{"acceso": false}', 'sin sesión';
end $$;
reset role;
-- En pausa un servicio, todo su hospital lee como antes; el otro hospital, no cambia.
do $$
begin
  perform app.pausar_registro(pg_temp.id_de('e')), pg_temp.entrar('a', 'residente');
  assert app.cambios_de_la_sesion() -> 'modulos' = '[]', 'en pausa';
  perform pg_temp.entrar('b', 'residente');
  assert app.cambios_de_la_sesion() -> 'modulos' = '["acceso"]', 'el otro hospital';
  perform app.pausar_registro(pg_temp.id_de('e'), false);
end $$;
do $$
declare v text;
begin
  select string_agg(quien, ', ') into v from personas p where quien <> 'computadora' and not exists (select from entraron e where e.quien = p.quien);
  assert v is null, 'Nadie de este papel entró, así que no se probó: ' || v;
  begin
    perform app.leer_por_cambios(gen_random_uuid(), 'piso', true);
    raise exception 'debió fallar';
  exception when no_data_found then null;
  end;
  select string_agg(distinct p.proname, ', ') into v from pg_proc p, unnest(array['anon', 'authenticated', 'service_role']) r
   where p.pronamespace = 'app'::regnamespace and p.proname in ('canal_de_cambios', 'avisar_cambios', 'leer_por_cambios', 'instalar_avisos_de_cambios', 'cambios_de_la_sesion', 'oye_cambios')
     and has_function_privilege(r, p.oid, 'execute') and not (r = 'authenticated' and p.proname in ('cambios_de_la_sesion', 'oye_cambios'));
  assert v is null, 'Con permiso de más: ' || v;
end $$;
rollback;
