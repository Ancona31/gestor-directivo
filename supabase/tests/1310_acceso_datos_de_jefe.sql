-- Pruebas de 1310: los datos de un jefe (su fila de personal y su baja) los cambia un jefe titular
-- con sesión vigente; el suplente sigue llevando a médicos de base y residentes.
-- Dos unidades:
--   A (a1/b1): dos titulares (e1/f1 y e7/f7), titular dado de baja (e8), suplente vigente (e3/f3,
--              médico de base con suplencia), suplente con la suplencia vencida (e4/f4), médico de
--              base con cuenta y sin suplencia (e5/f5), residente en su teléfono (e6/d6).
--   B (a2/b2): titular vecino (e2/f2) y su médico de base (e9).
-- 1. Suplente de A: ninguna columna de ningún jefe; médicos de base y residentes, como siempre.
-- 2. Titular de A: su fila, la del otro titular (con baja y reactivación) y las del personal.
-- 3. Sin su segundo factor vigente, el titular no cambia nada.
-- 4. Suplencia vencida, médico de base sin suplencia, residente y sin sesión: nada.
-- 5. Nadie se hace jefe ni quita el cargo escribiendo directo: ni el titular tiene esas columnas.
-- 6. La vecina no ve ni toca a nadie de A, y A no toca a B.
-- Ninguna prueba depende de la hora del día.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001310' || n)::uuid $$;
create or replace function pg_temp.cuenta(usuario uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', pg_temp.u('99')), true)
$$;
-- Lo que hace un PATCH a la Data API: cuántas filas cambió, o el SQLSTATE si la base lo negó.
create or replace function pg_temp.escribe(persona text, cambio text) returns text
language plpgsql as $$
declare
  n integer;
begin
  execute format('update public.personal set %s where id = %L', cambio, pg_temp.u(persona));
  get diagnostics n = row_count;
  return n::text;
exception when others then
  return sqlstate;
end $$;
-- Lo que hace la app (1335 y 1336): «sí» si cambió, o el SQLSTATE si la base lo negó.
create or replace function pg_temp.cambia(persona text, campo text, valor text) returns text
language plpgsql as $$
declare
  v jsonb;
begin
  if campo = 'activo' and valor = 'true' then
    v := app.fn_reactivar_persona(pg_temp.u(persona));
  elsif campo = 'activo' then
    v := app.fn_baja_persona(pg_temp.u(persona));
  else
    v := app.fn_editar_persona(pg_temp.u(persona), campo, valor);
  end if;
  return case when (v ->> 'igual')::boolean then 'igual' else 'sí' end;
exception when others then
  return sqlstate;
end $$;
create or replace function pg_temp.nombre(persona text) returns text
language sql as $$ select nombre_completo from public.personal where id = pg_temp.u(persona) $$;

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
  (pg_temp.u('e3'), pg_temp.u('a1'), pg_temp.u('b1'), '99131003'),
  (pg_temp.u('e4'), pg_temp.u('a1'), pg_temp.u('b1'), '99131004'),
  (pg_temp.u('e5'), pg_temp.u('a1'), pg_temp.u('b1'), '99131005'),
  (pg_temp.u('e9'), pg_temp.u('a2'), pg_temp.u('b2'), '99131009');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado, matricula) values
  (pg_temp.u('e6'), pg_temp.u('a1'), pg_temp.u('b1'), 'R2', '99131006');
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta) values
  (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('e3'), current_date - 2, current_date + 2),
  (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('e4'), current_date - 20, current_date - 10);
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d6'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('e6'), true, false, 'pin', true);
grant execute on all functions in schema pg_temp to public;

create temp table antes_de_todo as
  select id, nombre_completo, telegram_usuario, activo, tipo, version from public.personal
   where servicio_id in (pg_temp.u('b1'), pg_temp.u('b2'));

-- ── 1. Suplente ────────────────────────────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  jefe text;
  cambio text;
begin
  perform pg_temp.cuenta(pg_temp.u('f3'));
  assert app.es_jefe() and (app.jefe()).tipo = 'medico_base', 'la suplencia está vigente';
  assert (select count(*) from public.personal where tipo = 'jefe') = 3, 'los sigue viendo';
  foreach jefe in array array['e1', 'e7', 'e8'] loop
    foreach cambio in array array['nombre_completo = ''Otro Nombre''', 'telegram_usuario = ''otro''',
                                  'activo = not activo'] loop
      assert pg_temp.escribe(jefe, cambio) = '0', jefe || ': ' || cambio;
    end loop;
    assert pg_temp.cambia(jefe, 'nombre_completo', 'Otro Nombre') = '42501', jefe;
    assert pg_temp.cambia(jefe, 'telegram_usuario', 'otro') = '42501', jefe;
    assert pg_temp.cambia(jefe, 'activo', 'false') = '42501', jefe;
    assert pg_temp.cambia(jefe, 'activo', 'true') = '42501', jefe;
  end loop;
  -- A todos de una vez: solo cambian los que sí lleva.
  update public.personal set telegram_usuario = 'todos';
  assert (select array_agg(t.personal_id order by t.personal_id) from app.personal_telegram() t
           where t.telegram_usuario = 'todos')
         = array[pg_temp.u('e3'), pg_temp.u('e4'), pg_temp.u('e5'), pg_temp.u('e6')], 'solo su personal';
  -- Y uno por uno, por la función.
  perform pg_temp.cambia(x, 'telegram_usuario', 'todos_dos')
     from unnest(array['e1', 'e2', 'e3', 'e4', 'e5', 'e6', 'e7', 'e8', 'e9']) x;
  assert (select array_agg(t.personal_id order by t.personal_id) from app.personal_telegram() t
           where t.telegram_usuario = 'todos_dos')
         = array[pg_temp.u('e3'), pg_temp.u('e4'), pg_temp.u('e5'), pg_temp.u('e6')], 'solo su personal, por la función';
  -- Médicos de base y residentes, igual que siempre: nombre, baja y reactivación.
  foreach jefe in array array['e5', 'e6'] loop
    assert pg_temp.escribe(jefe, 'nombre_completo = nombre_completo || '' Bis''') = '1', jefe;
    assert pg_temp.escribe(jefe, 'activo = false') = '1', jefe;
    assert pg_temp.escribe(jefe, 'activo = true') = '1', jefe;
    assert pg_temp.cambia(jefe, 'nombre_completo', pg_temp.nombre(jefe) || ' Bis') = 'sí', jefe;
    assert pg_temp.cambia(jefe, 'activo', 'false') = 'sí', jefe;
    assert pg_temp.cambia(jefe, 'activo', 'true') = 'sí', jefe;
  end loop;
end $$;
reset role;
do $$
begin
  assert not exists (select from public.personal p join antes_de_todo a using (id)
                      where p.tipo = 'jefe'
                        and (p.nombre_completo, p.telegram_usuario, p.activo, p.version)
                            is distinct from (a.nombre_completo, a.telegram_usuario, a.activo, a.version)),
         'ningún jefe cambió';
end $$;

-- ── 2. Titular ─────────────────────────────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  quien text;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  foreach quien in array array['e1', 'e7', 'e8', 'e3', 'e5', 'e6'] loop
    assert pg_temp.escribe(quien, 'nombre_completo = nombre_completo || '' T''') = '1', quien;
    assert pg_temp.escribe(quien, 'telegram_usuario = ''titular''') = '1', quien;
    assert pg_temp.cambia(quien, 'nombre_completo', pg_temp.nombre(quien) || ' T') = 'sí', quien;
    assert pg_temp.cambia(quien, 'telegram_usuario', 'titular_dos') = 'sí', quien;
  end loop;
  assert pg_temp.escribe('e7', 'activo = false') = '1', 'da de baja al otro titular';
  assert pg_temp.escribe('e1', 'activo = false') = 'P0001', 'el servicio no se queda sin jefe';
  assert pg_temp.cambia('e1', 'activo', 'false') = 'P0001', 'el servicio no se queda sin jefe';
  -- El dado de baja ya no cambia nada.
  perform pg_temp.cuenta(pg_temp.u('f7'));
  assert pg_temp.escribe('e1', 'nombre_completo = ''Otro''') = '0';
  assert pg_temp.cambia('e1', 'nombre_completo', 'Otro') = '42501';
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.escribe('e7', 'activo = true') = '1', 'y lo reactiva';
  assert pg_temp.cambia('e7', 'activo', 'false') = 'sí' and pg_temp.cambia('e7', 'activo', 'true') = 'sí',
    'y por las funciones';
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
  foreach quien in array array['e1', 'e7', 'e5', 'e6'] loop
    assert pg_temp.escribe(quien, 'nombre_completo = ''Otro''') = '0', quien;
    assert pg_temp.cambia(quien, 'nombre_completo', 'Otro') = '42501', quien;
    assert pg_temp.cambia(quien, 'activo', 'false') = '42501', quien;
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
    foreach quien in array array['e1', 'e7', 'e5', 'e6'] loop
      assert pg_temp.escribe(quien, 'nombre_completo = ''Otro''') = '0', usuario || ' → ' || quien;
      assert pg_temp.cambia(quien, 'nombre_completo', 'Otro') = '42501', usuario || ' → ' || quien;
      assert pg_temp.cambia(quien, 'activo', 'false') = '42501', usuario || ' → ' || quien;
      assert pg_temp.escribe(quien, 'activo = false') = '0', usuario || ' → ' || quien;
    end loop;
  end loop;
  perform pg_temp.cuenta(null);
  assert pg_temp.escribe('e1', 'nombre_completo = ''Otro''') = '0', 'sin sesión';
  assert pg_temp.cambia('e1', 'nombre_completo', 'Otro') = '42501', 'sin sesión, por la función';
end $$;
reset role;

-- ── 5. El cargo no se da ni se quita escribiendo directo ───────────────────────────────────────
set local role authenticated;
do $$
declare
  usuario text;
begin
  foreach usuario in array array['f1', 'f3'] loop
    perform pg_temp.cuenta(pg_temp.u(usuario));
    assert pg_temp.escribe('e3', 'tipo = ''jefe''') = '42501', usuario;
    assert pg_temp.escribe('e1', 'tipo = ''medico_base''') = '42501', usuario;
    assert pg_temp.escribe('e3', format('auth_user_id = %L', pg_temp.u('f1'))) = '42501', usuario;
    assert pg_temp.escribe('e1', 'requiere_segundo_factor = false') = '42501', usuario;
    assert pg_temp.escribe('e1', format('servicio_id = %L', pg_temp.u('b2'))) = '42501', usuario;
    begin
      insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
      values (pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Directo');
      raise exception 'Debió fallar el alta directa';
    exception when insufficient_privilege then null;
    end;
  end loop;
  -- La suplencia la nombra y la quita solo el titular.
  perform pg_temp.cuenta(pg_temp.u('f3'));
  begin
    perform app.fn_nombrar_suplente(pg_temp.u('e5'), current_date, current_date + 1);
    raise exception 'Debió fallar la suplencia';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- ── 6. Dos hospitales ──────────────────────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  usuario text;
  quien text;
begin
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert not exists (select from public.personal where servicio_id = pg_temp.u('b1')), 'B no ve a A';
  foreach quien in array array['e1', 'e7', 'e8', 'e3', 'e5', 'e6'] loop
    assert pg_temp.escribe(quien, 'nombre_completo = ''Vecino''') = '0', quien;
    assert pg_temp.escribe(quien, 'activo = false') = '0', quien;
    assert pg_temp.cambia(quien, 'nombre_completo', 'Vecino') = 'P0002', quien;
    assert pg_temp.cambia(quien, 'activo', 'false') = 'P0002', quien;
  end loop;
  assert pg_temp.escribe('e2', 'nombre_completo = ''Titular B Nuevo''') = '1', 'lo suyo, sí';
  assert pg_temp.escribe('e9', 'nombre_completo = ''Base B Nuevo''') = '1', 'lo suyo, sí';
  assert pg_temp.cambia('e2', 'nombre_completo', 'Titular B Dos') = 'sí', 'lo suyo, sí, por la función';
  assert pg_temp.cambia('e9', 'nombre_completo', 'Base B Dos') = 'sí', 'lo suyo, sí, por la función';
  foreach usuario in array array['f1', 'f3'] loop
    perform pg_temp.cuenta(pg_temp.u(usuario));
    foreach quien in array array['e2', 'e9'] loop
      assert pg_temp.escribe(quien, 'nombre_completo = ''Vecino''') = '0', usuario || ' → ' || quien;
      assert pg_temp.cambia(quien, 'nombre_completo', 'Vecino') = 'P0002', usuario || ' → ' || quien;
      assert pg_temp.cambia(quien, 'activo', 'false') = 'P0002', usuario || ' → ' || quien;
      assert pg_temp.escribe(quien, 'activo = false') = '0', usuario || ' → ' || quien;
    end loop;
  end loop;
end $$;
reset role;

rollback;
