-- 1512 · El 4-30-8 conserva a quien autorizó la primera vez, con su matrícula. Dos hospitales.
-- Personas: 1 jefe, 2 suplente de jefatura, 4 tratante, 5 residente (imprime).
begin;
\ir lib/dos_hospitales.sql
set local session_replication_role = replica;
delete from public.ausentismos where servicio_id in (pg_temp.id_de('a'), pg_temp.id_de('b'));
delete from public.suplencias_jefatura where servicio_id in (pg_temp.id_de('a'), pg_temp.id_de('b'));
update public.personal set nombre_completo = 'Jefe ' || case servicio_id when pg_temp.id_de('a') then 'a' else 'b' end
 where id in (pg_temp.id_de('a', 1), pg_temp.id_de('b', 1));
update public.medicos_base m set matricula = '9900' || lpad(substr(m.personal_id::text, 33)::text, 4, '0')
 where m.servicio_id in (pg_temp.id_de('a'), pg_temp.id_de('b'));
-- Las hojas sembradas, de antes de guardar el dato.
update public.formatos_emitidos set formato = 'referencia' where id in (pg_temp.id_de('a'), pg_temp.id_de('b'));
set local session_replication_role = origin;

create function pg_temp.codigo(q text) returns text language plpgsql as $$
begin execute q; return null; exception when others then return sqlstate; end $$;
create temp table hoja (n text primary key, id uuid, autoriza jsonb, firma jsonb) on commit drop;
grant all on hoja to authenticated;
create function pg_temp.quien(a jsonb) returns text language sql as $$
  select concat((right(a ->> 'persona', 4))::int, ' ', coalesce(a ->> 'matricula', 'sin'), case when (a ->> 'suplente')::boolean then ' encargado' end) $$;
create function pg_temp.emite(nombre text, formato text default 'referencia') returns text language sql as $$
  insert into hoja select nombre, x.id, x.autoriza, x.firma from app.fn_emitir_formato(pg_temp.id_de('a'), formato, '{}', null, gen_random_uuid()) x
  returning pg_temp.quien(autoriza) $$;
create function pg_temp.reimprime(nombre text, de text) returns text language sql as $$
  insert into hoja select nombre, x.id, x.autoriza, x.firma from hoja h, app.fn_reimprimir_formato(h.id, gen_random_uuid()) x where h.n = de
  returning pg_temp.quien(autoriza) $$;
-- Hoy la jefatura la lleva su suplente, o no. Solo en ese hospital.
create function pg_temp.suple(h text, si boolean) returns void language plpgsql security definer set search_path = pg_catalog, public as $$
declare v uuid := pg_temp.id_de(h); d date := app.hoy_del_servicio(v);
begin
  perform set_config('session_replication_role', 'replica', true);
  delete from public.suplencias_jefatura where servicio_id = v;
  if si then insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta) values (v, v, pg_temp.id_de(h, 2), d, d); end if;
  perform set_config('session_replication_role', 'origin', true);
end $$;
create function pg_temp.matricula(quien int, m text) returns void language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  perform set_config('session_replication_role', 'replica', true);
  insert into public.medicos_base (unidad_id, servicio_id, personal_id, matricula)
    values (pg_temp.id_de('a'), pg_temp.id_de('a'), pg_temp.id_de('a', quien), m)
    on conflict (personal_id) do update set matricula = excluded.matricula;
  perform set_config('session_replication_role', 'origin', true);
end $$;
grant execute on all functions in schema pg_temp to public;
select pg_temp.matricula(1, '99000001'), pg_temp.matricula(2, '99000002');

select pg_temp.entrar('a', 'residente');
set local role authenticated;
do $$
declare
  d jsonb;
begin
  assert pg_temp.emite('jefe') = '1 99000001', (select autoriza::text from hoja where n = 'jefe');
  d := app.fn_datos_formato(pg_temp.id_de('a'));
  assert (select autoriza @> (d -> 'jefe') from hoja where n = 'jefe'), 'lo mismo que enseña la vista previa';
  assert (select firma ->> 'persona' = pg_temp.id_de('a', 4)::text from hoja where n = 'jefe'), 'la otra firma sigue igual';

  -- Otro lleva la jefatura: las nuevas, él; la de antes y las suyas, el mismo de la primera vez.
  perform pg_temp.suple('a', true);
  assert pg_temp.emite('encargado') = '2 99000002 encargado';
  assert app.fn_autoriza_de_hoja((select id from hoja where n = 'jefe')) = (select autoriza from hoja where n = 'jefe'), 'la vista previa';
  assert pg_temp.reimprime('jefe-1', 'jefe') = '1 99000001' and pg_temp.reimprime('jefe-2', 'jefe-1') = '1 99000001';
  -- Y de regreso, al revés: conserva también que era encargado.
  perform pg_temp.suple('a', false);
  assert pg_temp.reimprime('encargado-1', 'encargado') = '2 99000002 encargado';

  -- Los demás formatos no traen ese renglón.
  assert pg_temp.emite('otro', 'consentimiento') = ' sin' and pg_temp.reimprime('otro-1', 'otro') = ' sin';
  assert app.fn_autoriza_de_hoja((select id from hoja where n = 'otro')) is null;

  -- Sin matrícula: nula, nunca la de otra persona. Al capturarla, la de esa misma persona aunque ya no lleve la jefatura.
  perform pg_temp.matricula(1, null);
  assert pg_temp.emite('sin') = '1 sin';
  perform pg_temp.suple('a', true);
  assert pg_temp.reimprime('sin-1', 'sin') = '1 sin';
  assert pg_temp.reimprime('jefe-3', 'jefe') = '1 99000001', 'la que ya la llevaba se queda como salió';
  perform pg_temp.matricula(1, '99007777');
  assert pg_temp.reimprime('sin-2', 'sin') = '1 99007777';
  assert (select not (autoriza ->> 'falta_matricula')::boolean from hoja where n = 'sin-2');
end $$;

-- Una hoja de antes: la primera reimpresión pone al de ese día y las siguientes lo conservan. Igual que la otra firma.
insert into hoja values ('vieja', pg_temp.id_de('a'));
do $$ begin
  assert (select autoriza is null from public.formatos_emitidos where id = pg_temp.id_de('a')), 'la sembrada no lo trae';
  assert pg_temp.reimprime('vieja-1', 'vieja') = '2 99000002 encargado';
  perform pg_temp.suple('a', false);
  assert pg_temp.reimprime('vieja-2', 'vieja') = '2 99000002 encargado';
end $$;

-- ── La vecina ──────────────────────────────────────────────────────────────────
select pg_temp.entrar('b', 'residente');
do $$ begin
  assert not exists (select from public.formatos_emitidos f join hoja h using (id)), 'no ve las hojas';
  assert pg_temp.codigo(format('select app.fn_autoriza_de_hoja(%L)', (select id from hoja where n = 'jefe'))) = 'P0002';
  assert app.fn_autoriza_de_hoja(pg_temp.id_de('b')) ->> 'nombre' = 'Jefe b', 'la suya, con su jefe';
end $$;
select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '{}', true);
do $$ declare q text; begin
  assert pg_temp.codigo(format('select app.fn_autoriza_de_hoja(%L)', pg_temp.id_de('a'))) = '42501';
  foreach q in array array['app.autoriza_de_formato(uuid)', 'app.guardado_en_hoja(uuid, uuid, boolean)', 'app.autoriza_de_hoja(uuid, uuid)', 'app.firma_de_hoja(uuid, uuid)'] loop
    assert not has_function_privilege('authenticated', q, 'execute') and not has_function_privilege('anon', q, 'execute')
       and not has_function_privilege('service_role', q, 'execute'), q;
  end loop;
end $$;
reset role;
rollback;
