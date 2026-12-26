-- Pruebas de 1311: el código para vincular el Telegram de un jefe titular lo genera un jefe titular
-- de su servicio, con sesión vigente; el del resto del personal, el titular o su suplente vigente.
-- Dos unidades:
--   A (a1/b1): dos titulares (e1/f1 y e7/f7), titular dado de baja (e8), suplente vigente (e3/f3,
--              médico de base con suplencia), suplente con la suplencia vencida (e4/f4), médico de
--              base con cuenta y sin suplencia (e5/f5), residente en su teléfono (e6/d6).
--   B (a2/b2): titular vecino (e2/f2) y su médico de base (e9).
-- 0. Forma y privilegios.
-- 1. Titular de A: el suyo, el del otro titular y los del personal; nunca el de alguien de baja.
-- 2. Suplente de A: el suyo y los del personal; el de un titular, no.
-- 3. Sin su segundo factor vigente, el titular no genera ninguno.
-- 4. Suplencia vencida, médico de base sin suplencia, residente y sin sesión: ninguno.
-- 5. La vecina: solo los suyos; A tampoco genera los de B.
-- 6. Un intento negado no deja código ni anula el que ya tenía la persona; nadie escribe un vínculo
--    ni un código directo.
-- Ninguna prueba depende de la hora del día.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001311' || n)::uuid $$;
create or replace function pg_temp.cuenta(usuario uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', pg_temp.u('99')), true)
$$;
-- 'ok' si la base entregó un código de 10 símbolos; si no, el SQLSTATE.
create or replace function pg_temp.codigo(persona text) returns text
language plpgsql as $$
declare
  c text;
begin
  c := app.generar_codigo_telegram_jefe(pg_temp.u(persona));
  return case when c ~ '^[A-Z2-9]{10}$' then 'ok' else 'raro' end;
exception when others then
  return sqlstate;
end $$;
create or replace function pg_temp.error_de(consulta text) returns text
language plpgsql as $$
begin
  execute consulta;
  return 'ok';
exception when others then
  return sqlstate;
end $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 6, '{}'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 6, '{}');
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), false from unnest(array['f1', 'f2', 'f3', 'f4', 'f5', 'f7']) x;
insert into auth.users (id, is_anonymous) values (pg_temp.u('d6'), true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id, activo) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Titular Uno A', pg_temp.u('f1'), true),
  (pg_temp.u('e7'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Titular Dos A', pg_temp.u('f7'), true),
  (pg_temp.u('e8'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Titular Anterior A', null, false),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Titular B', pg_temp.u('f2'), true),
  (pg_temp.u('e3'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Suplente A', pg_temp.u('f3'), true),
  (pg_temp.u('e4'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Suplente Vencido A', pg_temp.u('f4'), true),
  (pg_temp.u('e5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base A', pg_temp.u('f5'), true),
  (pg_temp.u('e6'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente A', null, true),
  (pg_temp.u('e9'), pg_temp.u('a2'), pg_temp.u('b2'), 'medico_base', 'Base B', null, true);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('e3'), pg_temp.u('a1'), pg_temp.u('b1'), '99131103'),
  (pg_temp.u('e4'), pg_temp.u('a1'), pg_temp.u('b1'), '99131104'),
  (pg_temp.u('e5'), pg_temp.u('a1'), pg_temp.u('b1'), '99131105'),
  (pg_temp.u('e9'), pg_temp.u('a2'), pg_temp.u('b2'), '99131109');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado, matricula) values
  (pg_temp.u('e6'), pg_temp.u('a1'), pg_temp.u('b1'), 'R2', '99131106');
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta) values
  (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('e3'), current_date - 2, current_date + 2),
  (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('e4'), current_date - 20, current_date - 10);
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d6'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('e6'), true, false, 'pin', true);
grant execute on all functions in schema pg_temp to public;

-- ── 0. Forma y privilegios ─────────────────────────────────────────────────────────────────────
do $$
begin
  assert has_function_privilege('authenticated', 'app.generar_codigo_telegram_jefe(uuid)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.generar_codigo_telegram_jefe(uuid)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.generar_codigo_vinculo_telegram(uuid)', 'EXECUTE');
  assert (select prosecdef from pg_proc where oid = 'app.generar_codigo_telegram_jefe(uuid)'::regprocedure);
end $$;

-- ── 1. Titular ─────────────────────────────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  quien text;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  foreach quien in array array['e1', 'e7', 'e3', 'e4', 'e5', 'e6'] loop
    assert pg_temp.codigo(quien) = 'ok', quien;
  end loop;
  assert pg_temp.codigo('e8') = '42501', 'dado de baja';
  perform pg_temp.cuenta(pg_temp.u('f7'));
  assert pg_temp.codigo('e1') = 'ok', 'el otro titular también';
end $$;
reset role;

create temp table codigos_antes as
  select k.* from privado.codigos_vinculo_telegram k
    join public.personal p on p.id = k.personal_id
   where p.tipo = 'jefe' and p.servicio_id = pg_temp.u('b1');

-- ── 2. Suplente ────────────────────────────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  quien text;
begin
  perform pg_temp.cuenta(pg_temp.u('f3'));
  assert app.es_jefe() and (app.jefe()).tipo = 'medico_base', 'la suplencia está vigente';
  foreach quien in array array['e1', 'e7', 'e8'] loop
    assert pg_temp.codigo(quien) = '42501', quien;
  end loop;
  foreach quien in array array['e3', 'e4', 'e5', 'e6'] loop
    assert pg_temp.codigo(quien) = 'ok', quien;
  end loop;
end $$;
reset role;

-- ── 3. El titular sin su segundo factor vigente ────────────────────────────────────────────────
update public.personal set requiere_segundo_factor = true where id = pg_temp.u('e1');
set local role authenticated;
do $$
declare
  quien text;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  foreach quien in array array['e1', 'e7', 'e5'] loop
    assert pg_temp.codigo(quien) = '42501', quien;
  end loop;
end $$;
reset role;
update public.personal set requiere_segundo_factor = false where id = pg_temp.u('e1');

-- ── 4. Quien no es jefatura ────────────────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  usuario text;
  quien text;
begin
  foreach usuario in array array['f4', 'f5', 'd6'] loop
    perform pg_temp.cuenta(pg_temp.u(usuario));
    foreach quien in array array['e1', 'e7', 'e4', 'e5', 'e6'] loop
      assert pg_temp.codigo(quien) = '42501', usuario || ' → ' || quien;
    end loop;
  end loop;
  perform pg_temp.cuenta(null);
  assert pg_temp.codigo('e1') = '42501' and pg_temp.codigo('e5') = '42501', 'sin sesión';
end $$;
reset role;

-- ── 5. Dos hospitales ──────────────────────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  usuario text;
  quien text;
begin
  perform pg_temp.cuenta(pg_temp.u('f2'));
  foreach quien in array array['e1', 'e7', 'e8', 'e3', 'e5', 'e6'] loop
    assert pg_temp.codigo(quien) = '42501', quien;
  end loop;
  assert pg_temp.codigo('e2') = 'ok' and pg_temp.codigo('e9') = 'ok', 'los suyos, sí';
  assert not exists (select v.personal_id from public.telegram_vinculos v
                      where v.servicio_id = pg_temp.u('b1')), 'B no ve los vínculos de A';
  foreach usuario in array array['f1', 'f3'] loop
    perform pg_temp.cuenta(pg_temp.u(usuario));
    assert pg_temp.codigo('e2') = '42501' and pg_temp.codigo('e9') = '42501', usuario;
  end loop;
end $$;
reset role;

-- ── 6. Lo negado no deja rastro y nada se escribe directo ──────────────────────────────────────
do $$
begin
  assert (select count(*) from codigos_antes) > 0;
  assert not exists (
    (select k.* from privado.codigos_vinculo_telegram k join public.personal p on p.id = k.personal_id
      where p.tipo = 'jefe' and p.servicio_id = pg_temp.u('b1')
     except select * from codigos_antes)
    union all
    (select * from codigos_antes except select k.* from privado.codigos_vinculo_telegram k)),
    'los códigos de los titulares siguen igual';
end $$;
set local role authenticated;
do $$
declare
  usuario text;
begin
  foreach usuario in array array['f1', 'f3'] loop
    perform pg_temp.cuenta(pg_temp.u(usuario));
    assert pg_temp.error_de(format(
      'insert into public.telegram_vinculos (chat_id, unidad_id, servicio_id, tipo, personal_id, consentimiento_en)
       values (13110001, %L, %L, ''personal'', %L, now())',
      pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('e1'))) = '42501', usuario;
    assert pg_temp.error_de('update public.telegram_vinculos set revocado_en = now()') = '42501', usuario;
    assert pg_temp.error_de('update privado.codigos_vinculo_telegram set consumido_en = now()') = '42501', usuario;
  end loop;
end $$;
reset role;

rollback;
