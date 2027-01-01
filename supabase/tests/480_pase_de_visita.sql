-- Pruebas de 0480: pase de visita. Privilegios y política única; «Visto» por persona y día
-- (idempotente con su clave y con el doble toque), cuántos pendientes abiertos tenía, aparato
-- válido; el médico de base y el jefe también marcan; «Deshacer» solo de quien lo marcó (o el jefe),
-- una vez, y vuelve a poderse marcar; la tabla no se borra ni se edita; la lectura del pase (vistos de
-- hoy de todos, mi inicio, agregados, «Lo último», no vistos ayer) con el instante inyectado; el
-- Registro de la ficha; y la unidad vecina no ve ni toca nada. Independiente de la hora: todo es
-- relativo a now() y al día de guardia que calcula la propia base.
begin;
\ir lib/computadora_del_piso.sql
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.error_de(consulta text) returns text
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return sqlstate || ': ' || sqlerrm;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
create or replace function pg_temp.ingresar(nombre text, nss text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1990OR',
    p_diagnostico_texto => 'Fractura de prueba') ->> 'estancia_id')::uuid
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- Unidad A (…a1/b1): jefe (e1, auth f1), Res Uno (c1/d1), Res Dos (c2/d2), Dra. Base (c3/d3).
-- Unidad B (…a2/b2): jefe vecino (e2, auth f2) y Res Vecino (c9/d9).
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000480a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000480a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000480b1', '00000000-0000-0000-0000-0000000480a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000480b2', '00000000-0000-0000-0000-0000000480a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 10, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000000480b%';
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000480f1', false), ('00000000-0000-0000-0000-0000000480f2', false);
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000480d' || n)::uuid, true from unnest(array[1, 2, 3, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000480e1', '00000000-0000-0000-0000-0000000480a1',
   '00000000-0000-0000-0000-0000000480b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000480f1'),
  ('00000000-0000-0000-0000-0000000480e2', '00000000-0000-0000-0000-0000000480a2',
   '00000000-0000-0000-0000-0000000480b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000480f2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000480c1', '00000000-0000-0000-0000-0000000480a1', '00000000-0000-0000-0000-0000000480b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000480c2', '00000000-0000-0000-0000-0000000480a1', '00000000-0000-0000-0000-0000000480b1', 'residente', 'Res Dos Prueba'),
  ('00000000-0000-0000-0000-0000000480c3', '00000000-0000-0000-0000-0000000480a1', '00000000-0000-0000-0000-0000000480b1', 'medico_base', 'Dra. Base Prueba'),
  ('00000000-0000-0000-0000-0000000480c9', '00000000-0000-0000-0000-0000000480a2', '00000000-0000-0000-0000-0000000480b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000480c%' and p.tipo = 'residente';
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
select p.id, p.unidad_id, p.servicio_id, '9984800' || right(p.id::text, 1), null, null from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000480c%' and p.tipo = 'medico_base';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000480b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000480b2') as b;
select (app.canjear_enlace((select a from tok), ('00000000-0000-0000-0000-0000000480d' || n)::uuid, null, null)).id
  from unnest(array[1, 2, 3]) n;
select (app.canjear_enlace((select b from tok), ('00000000-0000-0000-0000-0000000480d' || n)::uuid, null, null)).id
  from unnest(array[9]) n;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

-- ── 0. Privilegios y políticas ─────────────────────────────────────────────────
do $$
begin
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.pase_vistos'::regclass);
  assert has_table_privilege('authenticated', 'public.pase_vistos', 'SELECT');
  assert not has_table_privilege('authenticated', 'public.pase_vistos', 'INSERT');
  assert not has_table_privilege('authenticated', 'public.pase_vistos', 'UPDATE');
  assert not has_table_privilege('authenticated', 'public.pase_vistos', 'DELETE');
  assert not has_table_privilege('anon', 'public.pase_vistos', 'SELECT');
  assert not has_table_privilege('service_role', 'public.pase_vistos', 'DELETE');
  assert (select count(*) from pg_policies where schemaname = 'public' and tablename = 'pase_vistos') = 1;
  assert (select bool_and(qual like '%servicio_id()%') from pg_policies where tablename = 'pase_vistos'),
    'la política filtra por el servicio de la sesión';
  assert has_function_privilege('authenticated', 'app.fn_pase_visto(uuid, text, uuid)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fn_pase_anular_visto(uuid)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.pase_de_visita(uuid[])', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.pase_vistos_de(uuid)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.pase_de_visita_en(timestamptz, uuid[])', 'EXECUTE'),
    'nadie de la app elige qué hora es';
  assert not has_function_privilege('anon', 'app.pase_de_visita(uuid[])', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_pase_visto(uuid, text, uuid)', 'EXECUTE');
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000480d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000480c9');
select pg_temp.como('00000000-0000-0000-0000-0000000480d3');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000480c3');
select pg_temp.como('00000000-0000-0000-0000-0000000480d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000480c2');
select pg_temp.como('00000000-0000-0000-0000-0000000480d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000480c1');

-- ── 1. Res Uno ingresa dos pacientes, con pendientes, y los marca vistos ──────
do $$
declare
  r jsonb;
  clave uuid := gen_random_uuid();
begin
  perform pg_temp.guardar('a', pg_temp.ingresar('Pase A', '4800000001'));
  perform pg_temp.guardar('b', pg_temp.ingresar('Pase B', '4800000002'));
  perform app.fn_crear_pendiente(pg_temp.k('a'), 'curacion');
  perform app.fn_crear_pendiente(pg_temp.k('a'), 'otro', 'Pedir interconsulta a Hematología');
end $$;
-- Lo de antes del pase pasó hace una hora (la transacción tiene un solo now()).
reset role;
set local session_replication_role = replica;
update public.pendientes set creado_en = creado_en - interval '1 hour', nacio_en = nacio_en - interval '1 hour',
                             proceso_desde = proceso_desde - interval '1 hour'
 where estancia_id in (pg_temp.k('a'), pg_temp.k('b'));
set local session_replication_role = origin;
set local role authenticated;
do $$
declare
  r jsonb;
  clave uuid := gen_random_uuid();
begin
  -- Antes de marcar nada: sin vistos, sin inicio.
  r := app.pase_de_visita();
  assert r -> 'vistos' = '[]'::jsonb and r -> 'mi_inicio' = 'null'::jsonb, r::text;
  assert (r ->> 'agregados')::int = 0;
  -- Visto de «a».
  r := app.fn_pase_visto(pg_temp.k('a'), 'telefono', clave);
  assert not (r ->> 'repetida')::boolean, r::text;
  perform pg_temp.guardar('va', (r -> 'visto' ->> 'id')::uuid);
  assert (r -> 'visto' ->> 'persona_id')::uuid = '00000000-0000-0000-0000-0000000480c1';
  assert (r -> 'visto' ->> 'pendientes_abiertos')::int =
         (select count(*) from public.pendientes where estancia_id = pg_temp.k('a') and estado = 'abierto'),
    'guarda cuántos pendientes abiertos tenía';
  assert (r -> 'visto' ->> 'pendientes_abiertos')::int >= 2;
  assert r -> 'visto' ->> 'aparato' = 'telefono';
  -- Misma clave: lo mismo. Otro toque el mismo día: no duplica.
  r := app.fn_pase_visto(pg_temp.k('a'), 'telefono', clave);
  assert (r ->> 'repetida')::boolean and (r -> 'visto' ->> 'id')::uuid = pg_temp.k('va');
  r := app.fn_pase_visto(pg_temp.k('a'), 'computadora');
  assert (r ->> 'repetida')::boolean and (r -> 'visto' ->> 'id')::uuid = pg_temp.k('va');
  assert (select count(*) from public.pase_vistos) = 1;
  -- Aparato desconocido.
  assert pg_temp.error_de(format($q$select app.fn_pase_visto(%L, 'tableta')$q$, pg_temp.k('b'))) like '22023:%';
  -- Un pendiente agregado después de empezar cuenta como agregado en el pase.
  perform app.fn_crear_pendiente(pg_temp.k('b'), 'consentimiento');
  r := app.pase_de_visita();
  assert jsonb_array_length(r -> 'vistos') = 1, r::text;
  assert (r -> 'vistos' -> 0 ->> 'mio')::boolean and r -> 'vistos' -> 0 ->> 'nombre' = 'Res Uno Prueba';
  assert r ->> 'mi_inicio' is not null;
  assert (r ->> 'agregados')::int = 1, 'el consentimiento nació después del primer visto';
  assert (r ->> 'vistos_servicio')::int = 1;
  -- «Lo último» de «a» trae su visto con quién.
  assert exists (select from jsonb_array_elements(r -> 'ultimos') u
                  where u ->> 'estancia_id' = pg_temp.k('a')::text and u ->> 'clase' = 'visto'
                    and u ->> 'por' = 'Res Uno Prueba'), r::text;
  -- Ingresados hoy: nadie se quedó «sin ver ayer».
  assert not ((r -> 'ayer_sin_ver') ? pg_temp.k('a')::text);
  -- Registro de la ficha.
  assert jsonb_array_length(app.pase_vistos_de(pg_temp.k('a'))) = 1;
  assert app.pase_vistos_de(pg_temp.k('a')) -> 0 ->> 'por' = 'Res Uno Prueba';
end $$;

-- ── 2. Res Dos ve el mismo paciente: su propio visto; nadie toca el ajeno ─────
select pg_temp.como('00000000-0000-0000-0000-0000000480d2');
do $$
declare r jsonb;
begin
  r := app.fn_pase_visto(pg_temp.k('a'));
  assert not (r ->> 'repetida')::boolean, 'cada quien su visto';
  perform pg_temp.guardar('va2', (r -> 'visto' ->> 'id')::uuid);
  assert r -> 'visto' ->> 'aparato' is null;
  r := app.pase_de_visita();
  assert jsonb_array_length(r -> 'vistos') = 2;
  assert (select count(*) from jsonb_array_elements(r -> 'vistos') v where (v ->> 'mio')::boolean) = 1;
  assert (r ->> 'vistos_servicio')::int = 1, 'un paciente visto, por dos personas';
  assert pg_temp.error_de(format($q$select app.fn_pase_anular_visto(%L)$q$, pg_temp.k('va'))) like '42501:%',
    'no deshace el visto de otro';
end $$;

-- ── 3. El médico de base y el jefe también marcan ──────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000480d3');
do $$
begin
  assert not (app.fn_pase_visto(pg_temp.k('b')) ->> 'repetida')::boolean;
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000480f1');
do $$
declare r jsonb;
begin
  r := app.fn_pase_visto(pg_temp.k('b'), 'computadora');
  assert not (r ->> 'repetida')::boolean;
  assert (r -> 'visto' ->> 'persona_id')::uuid = '00000000-0000-0000-0000-0000000480e1';
  -- El jefe puede deshacer el de otro (dentro de su servicio).
  r := app.fn_pase_anular_visto(pg_temp.k('va2'));
  assert not (r ->> 'repetida')::boolean and r -> 'visto' ->> 'anulado_en' is not null;
  r := app.fn_pase_anular_visto(pg_temp.k('va2'));
  assert (r ->> 'repetida')::boolean, 'deshacer dos veces es lo mismo';
end $$;

-- ── 4. «Deshacer» de quien lo marcó y marcarlo de nuevo; plazo de 10 minutos ───
select pg_temp.como('00000000-0000-0000-0000-0000000480d1');
do $$
declare r jsonb;
begin
  r := app.fn_pase_anular_visto(pg_temp.k('va'));
  assert not (r ->> 'repetida')::boolean;
  assert not exists (select from jsonb_array_elements(app.pase_de_visita() -> 'vistos') v
                      where (v ->> 'mio')::boolean), 'lo anulado no cuenta';
  r := app.fn_pase_visto(pg_temp.k('a'));
  assert not (r ->> 'repetida')::boolean, 'se vuelve a marcar';
  perform pg_temp.guardar('va3', (r -> 'visto' ->> 'id')::uuid);
  assert (select count(*) from public.pase_vistos where estancia_id = pg_temp.k('a')) = 3, 'nada se borró';
end $$;
reset role;
-- Diez minutos después ya no se deshace (solo en la prueba: se mueve la hora sin disparadores).
set local session_replication_role = replica;
update public.pase_vistos set visto_en = visto_en - interval '11 minutes' where id = pg_temp.k('va3');
set local session_replication_role = origin;
set local role authenticated;
do $$
begin
  assert pg_temp.error_de(format($q$select app.fn_pase_anular_visto(%L)$q$, pg_temp.k('va3'))) like 'P0001:%tiempo%';
end $$;

-- ── 5. La tabla no se edita ni se borra (ni por su dueño) ──────────────────────
reset role;
do $$
begin
  begin
    update public.pase_vistos set persona_id = '00000000-0000-0000-0000-0000000480c2' where id = pg_temp.k('va3');
    raise exception 'debió fallar: editar';
  exception when others then if sqlerrm like 'debió fallar%' then raise; end if;
  end;
  begin
    delete from public.pase_vistos where id = pg_temp.k('va3');
    raise exception 'debió fallar: borrar';
  exception when others then if sqlerrm like 'debió fallar%' then raise; end if;
  end;
  begin
    -- Un paciente de otro servicio no se marca (llave compuesta).
    insert into public.pase_vistos (unidad_id, servicio_id, estancia_id, persona_id, fecha, pendientes_abiertos)
    values ('00000000-0000-0000-0000-0000000480a2', '00000000-0000-0000-0000-0000000480b2', pg_temp.k('a'),
            '00000000-0000-0000-0000-0000000480e2', current_date, 0);
    raise exception 'debió fallar: otro servicio';
  exception when others then if sqlerrm like 'debió fallar%' then raise; end if;
  end;
end $$;

-- ── 6. Ayer: con el instante inyectado, «a» y «b» siguen internados mañana ─────
-- Mañana (más 24 h): «a» tuvo visto hoy (= «ayer» para mañana); «b» también. Se anula el del jefe y
-- el de la Dra. Base sobre «b» para que «b» quede sin ver.
set local session_replication_role = replica;
update public.pase_vistos set anulado_en = now(), anulado_por = '00000000-0000-0000-0000-0000000480e1'
 where estancia_id = pg_temp.k('b') and anulado_en is null;
-- Y los dos ingresaron «ayer» para mañana (su ingreso es de hoy; se recorre un día para que cuenten).
update public.estancias set ingreso_en = ingreso_en - interval '1 day' where id in (pg_temp.k('a'), pg_temp.k('b'));
set local session_replication_role = origin;
-- (Como dueño: la app no puede pedir otro instante; la sesión sigue siendo la de Res Uno.)
select pg_temp.como('00000000-0000-0000-0000-0000000480d1');
do $$
declare r jsonb;
begin
  r := app.pase_de_visita_en(now() + interval '1 day');
  assert r -> 'vistos' = '[]'::jsonb, 'mañana empieza sin vistos';
  assert (r -> 'ayer_sin_ver') ? pg_temp.k('b')::text, r::text;
  assert not ((r -> 'ayer_sin_ver') ? pg_temp.k('a')::text), r::text;
  assert (r ->> 'hubo_pase_ayer')::boolean;
end $$;

-- ── 7. La unidad vecina no ve ni toca nada ────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000480d9');
do $$
declare r jsonb;
begin
  assert not exists (select from public.pase_vistos), 'la vecina no ve vistos';
  r := app.pase_de_visita();
  assert r -> 'vistos' = '[]'::jsonb and r -> 'ultimos' = '[]'::jsonb and r -> 'ayer_sin_ver' = '[]'::jsonb, r::text;
  assert (r ->> 'vistos_servicio')::int = 0;
  assert app.pase_vistos_de(pg_temp.k('a')) = '[]'::jsonb;
  assert pg_temp.error_de(format($q$select app.fn_pase_visto(%L)$q$, pg_temp.k('a'))) like 'P0002:%',
    'no marca pacientes ajenos';
  assert pg_temp.error_de(format($q$select app.fn_pase_anular_visto(%L)$q$, pg_temp.k('va3'))) like 'P0002:%',
    'ni deshace vistos ajenos';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000480f2');
do $$
begin
  assert not exists (select from public.pase_vistos), 'el jefe vecino tampoco';
  assert pg_temp.error_de(format($q$select app.fn_pase_visto(%L)$q$, pg_temp.k('b'))) like 'P0002:%';
end $$;

-- ── 8. Sin sesión: nada ───────────────────────────────────────────────────────
select pg_temp.como(null);
do $$
begin
  assert not exists (select from public.pase_vistos);
  assert pg_temp.error_de($q$select app.pase_de_visita()$q$) like '42501:%';
  assert pg_temp.error_de(format($q$select app.pase_vistos_de(%L)$q$, pg_temp.k('a'))) like '42501:%';
  assert pg_temp.error_de(format($q$select app.fn_pase_visto(%L)$q$, pg_temp.k('a'))) like '42501:%';
end $$;
reset role;

rollback;
