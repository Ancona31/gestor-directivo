-- Pruebas de 1137 (Piso):
--  1. El código CIE-10 es obligatorio al ingresar (urgencias, otro servicio, consulta externa y el
--     ingreso posquirúrgico ligado a una cirugía de Quirófano) y al corregir el diagnóstico; el
--     complemento puede ser el nombre oficial del código (1408; la pantalla de Piso conserva su
--     propia regla). Un paciente de antes sin código
--     conserva su pendiente «Anotar código CIE-10» y se cierra al anotarlo.
--  2. El nombre de respaldo del procedimiento es el oficial del código, nunca el de la lista del
--     servicio: (x) solo con id de una entrada de la lista CON código → el nombre oficial de ese
--     código; (y) id de una entrada SIN código → el nombre de la lista (último recurso);
--     (z) texto lleno con código → el texto. Y el código viaja (procedimiento_cie9, planeada_cie9,
--     realizada_cie9) en cada lectura de Piso; fn_datos_formato trae diagnostico_descripcion.
--  3. Dos unidades: la vecina no ve ni toca nada. Datos ficticios.
begin;
\ir lib/computadora_del_piso.sql
set constraints all immediate;
set constraints public.datos_propios deferred;

-- 1408: lo que ahora sí se acepta, sin dejarlo guardado: 'sirve' o el error.
create or replace function pg_temp.sirve(consulta text) returns text
language plpgsql as $$
begin
  begin
    execute consulta;
    raise exception 'sirve' using errcode = 'ZZ999';
  exception when others then
    return case when sqlstate = 'ZZ999' then 'sirve' else sqlstate || ': ' || sqlerrm end;
  end;
end $$;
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
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Paciente ' || nombre, p_via_ingreso => 'urgencias', p_nss => nss,
    p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura expuesta de prueba') ->> 'estancia_id')::uuid
$$;
-- Un ingreso por la vía que se diga, con el código que se diga, como consulta para error_de.
create or replace function pg_temp.ingreso_sql(via text, nss text, cie10 text, texto text, cirugia uuid default null)
returns text
language sql as $$
  select format($q$select app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Paciente Prueba 1137', p_via_ingreso => %L, p_nss => %L, p_agregado => '1M2000OR',
    p_diagnostico_cie10 => %L, p_diagnostico_texto => %L, p_cirugia_id => %L,
    p_via_ingreso_detalle => case when %L = 'otro_servicio' then 'Cirugía general' end)$q$,
    via, nss, cie10, texto, cirugia, via)
$$;
create or replace function pg_temp.estancias_de(servicio uuid) returns bigint
language sql security definer as $$ select count(*) from public.estancias where servicio_id = servicio $$;
-- Estancia «de antes» de 1137 (complemento sin código): se le quita el código como dueño de la base.
create or replace function pg_temp.sin_codigo_de_antes(v uuid) returns void
language sql security definer as $$
  update public.estancias set diagnostico_cie10 = null, lado = null where id = v
$$;
-- Lo que se espera de cada caso.
create temp table esperado (caso text primary key, nombre text, cie9 text);
insert into esperado values
  ('x', 'Reducción abierta de fractura con fijación interna, fémur', '79.35'),
  ('y', 'Lista ficticia 1137 sin código', null),
  ('z', 'Osteosíntesis ficticia 1137', '79.36');
create or replace function pg_temp.n(caso text) returns text language sql as $$ select nombre from esperado where esperado.caso = $1 $$;
create or replace function pg_temp.c(caso text) returns text language sql as $$ select cie9 from esperado where esperado.caso = $1 $$;
-- Mueve las cirugías realizadas de A a un instante (como superusuario, sin disparadores).
create or replace function pg_temp.mover(en timestamptz) returns void
language plpgsql as $$
begin
  alter table public.cirugias disable trigger user;
  update public.cirugias c set entrada_quirofano = en, salida_quirofano = en + interval '1 hour',
                               cerrada_en = en + interval '1 hour'
    from k where k.id = c.id and k.nombre ~ '^[rs]_[xyz]$';
  alter table public.cirugias enable trigger user;
end $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-000001137aa1', 'Hospital de prueba 1137 A'),
  ('00000000-0000-0000-0000-000001137aa2', 'Hospital de prueba 1137 B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-000001137bb1', '00000000-0000-0000-0000-000001137aa1', 'Ortopedia 1137 A', 'ortopedia'),
  ('00000000-0000-0000-0000-000001137bb2', '00000000-0000-0000-0000-000001137aa2', 'Ortopedia 1137 B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 10, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-000001137bb%';
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-000001137dd' || n)::uuid, true from unnest(array[1, 2]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-000001137cc1', '00000000-0000-0000-0000-000001137aa1', '00000000-0000-0000-0000-000001137bb1', 'residente', 'Res Prueba 1137 A'),
  ('00000000-0000-0000-0000-000001137cc2', '00000000-0000-0000-0000-000001137aa2', '00000000-0000-0000-0000-000001137bb2', 'residente', 'Res Prueba 1137 B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-000001137cc%';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-000001137bb1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-000001137bb2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-000001137dd1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-000001137dd2', null, null)).id;
-- La lista de procedimientos de A: una entrada con código CIE-9 y otra sin él.
insert into public.cat_procedimientos (id, unidad_id, servicio_id, nombre, region_anatomica, complejidad, cie9mc) values
  ('00000000-0000-0000-0000-000001137ee1', '00000000-0000-0000-0000-000001137aa1',
   '00000000-0000-0000-0000-000001137bb1', 'Alias de lista ficticio 1137', 'tibia', 'mayor', '79.35'),
  ('00000000-0000-0000-0000-000001137ee2', '00000000-0000-0000-0000-000001137aa1',
   '00000000-0000-0000-0000-000001137bb1', 'Lista ficticia 1137 sin código', 'tibia', 'mayor', null);
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;
grant select on esperado to authenticated;

-- ── 0. Privilegios de las auxiliares nuevas ────────────────────────────────────────────
do $$
begin
  assert has_function_privilege('authenticated', 'app.cie9_de_cirugia(text, uuid)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.cie9_de_cirugia_mostrada(text, uuid, text, text, uuid)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.cie9_de_cirugia(text, uuid)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.cie9_de_cirugia_mostrada(text, uuid, text, text, uuid)', 'EXECUTE');
  assert not (select prosecdef from pg_proc where oid = 'app.cie9_de_cirugia(text, uuid)'::regprocedure);
  assert not (select prosecdef from pg_proc where oid = 'app.cie9_de_cirugia_mostrada(text, uuid, text, text, uuid)'::regprocedure);
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-000001137dd2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-000001137cc2');
select pg_temp.como('00000000-0000-0000-0000-000001137dd1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-000001137cc1');

-- ── 1. Ingreso sin código: rechazado por todas las vías ────────────────────────────────
reset role;
-- Una cirugía de Quirófano ya hecha de un paciente sin cama (la que liga el posquirúrgico).
insert into public.pacientes (id, unidad_id, servicio_id, nombre_completo, nss, agregado) values
  ('00000000-0000-0000-0000-000001137f01', '00000000-0000-0000-0000-000001137aa1',
   '00000000-0000-0000-0000-000001137bb1', 'Paciente Posquirúrgico 1137', '1137000090', '1M2000OR');
insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, origen, estado,
                             procedimiento_planeado_texto, procedimiento_planeado_cie9,
                             procedimiento_realizado_texto, procedimiento_realizado_cie9,
                             diagnostico_texto, diagnostico_cie10,
                             entrada_quirofano, salida_quirofano, cerrada_en)
values ('00000000-0000-0000-0000-000001137f11', '00000000-0000-0000-0000-000001137aa1',
        '00000000-0000-0000-0000-000001137bb1', '00000000-0000-0000-0000-000001137f01', 'urgencia', 'realizada',
        'Osteosíntesis de prueba', '79.35', 'Osteosíntesis de prueba', '79.35',
        'Fractura de prueba', 'S72.0', now() - interval '3 hours', now() - interval '2 hours', now() - interval '2 hours');
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-000001137dd1');
do $$
declare e text; via text;
begin
  foreach via in array array['urgencias', 'otro_servicio', 'consulta_externa'] loop
    e := pg_temp.error_de(pg_temp.ingreso_sql(via, '1137000001', null, 'Fractura expuesta de prueba'));
    assert e = '22023: Falta el código CIE-10 del diagnóstico: búscalo y elígelo', via || ': ' || e;
    -- Un código vacío o de solo espacios es igual que no traerlo.
    e := pg_temp.error_de(pg_temp.ingreso_sql(via, '1137000001', '   ', 'Fractura expuesta de prueba'));
    assert e like '22023:%código CIE-10%', via || ': ' || e;
  end loop;
  -- El posquirúrgico ligado a la cirugía de Quirófano tampoco entra sin código.
  e := pg_temp.error_de(pg_temp.ingreso_sql('posquirurgico', '1137000090', null, 'Fractura expuesta de prueba',
                                            '00000000-0000-0000-0000-000001137f11'));
  assert e like '22023:%código CIE-10%', e;
  -- Un código fuera del catálogo, tampoco.
  e := pg_temp.error_de(pg_temp.ingreso_sql('urgencias', '1137000001', 'Z99.99', 'Fractura expuesta de prueba'));
  assert e like '22023:%catálogo%', e;
  -- El complemento puede ser el nombre oficial del código (1408), con las mayúsculas que sean.
  e := pg_temp.sirve(pg_temp.ingreso_sql('urgencias', '1137000001', 'T14.2', 'Fractura de región no especificada del cuerpo'));
  assert e = 'sirve', e;
  e := pg_temp.sirve(pg_temp.ingreso_sql('urgencias', '1137000001', 'T14.2', 'FRACTURA DE REGIÓN NO ESPECIFICADA DEL CUERPO'));
  assert e = 'sirve', e;
  assert pg_temp.estancias_de('00000000-0000-0000-0000-000001137bb1') = 0, 'los rechazos no crean nada';
end $$;

-- Con código sí entra, también el posquirúrgico ligado.
do $$
declare r jsonb;
begin
  r := app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente Posquirúrgico 1137',
    p_via_ingreso => 'posquirurgico', p_nss => '1137000090', p_agregado => '1M2000OR',
    p_diagnostico_cie10 => 'T14.2', p_diagnostico_texto => 'Fractura expuesta de prueba',
    p_cirugia_id => '00000000-0000-0000-0000-000001137f11');
  assert r ->> 'resultado' = 'creada', r::text;
  perform pg_temp.guardar('posq', (r ->> 'estancia_id')::uuid);
end $$;

-- ── 2. Corregir sin código: rechazado; el paciente de antes conserva y cierra su pendiente ──
do $$
declare e text; r jsonb;
begin
  perform pg_temp.guardar('antes', pg_temp.ingresar('De Antes', '1137000002'));
end $$;
reset role;
select pg_temp.sin_codigo_de_antes(pg_temp.k('antes'));
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-000001137dd1');
do $$
declare e text; r jsonb;
begin
  -- El de antes no se bloquea: conserva su pendiente de anotar el código.
  r := app.fn_pendientes_diagnostico(pg_temp.k('antes'));
  assert r -> 'pendientes' = '["codigo_cie10"]'::jsonb, r::text;
  assert exists (select from public.pendientes where estancia_id = pg_temp.k('antes')
                  and tipo = 'codigo_cie10' and estado = 'abierto');
  -- Corregir sin código no se puede (ni aunque no tuviera).
  e := pg_temp.error_de(format($q$select app.fn_corregir_diagnostico(%L, null, 'Fractura expuesta corregida')$q$,
    pg_temp.k('antes')));
  assert e = '22023: Falta el código CIE-10 del diagnóstico: búscalo y elígelo', e;
  e := pg_temp.error_de(format($q$select app.fn_corregir_diagnostico(%L, '  ', 'Fractura expuesta corregida')$q$,
    pg_temp.k('antes')));
  assert e like '22023:%código CIE-10%', e;
  -- Con el complemento igual al nombre oficial, sí (1408).
  e := pg_temp.sirve(format($q$select app.fn_corregir_diagnostico(%L, 'T14.2', 'Fractura de región no especificada del cuerpo')$q$,
    pg_temp.k('antes')));
  assert e = 'sirve', e;
  -- Al que ya tiene código no se le quita.
  e := pg_temp.error_de(format($q$select app.fn_corregir_diagnostico(%L, null, 'Fractura expuesta corregida')$q$,
    pg_temp.k('posq')));
  assert e like '22023:%no se quita%', e;
  -- Con código, se corrige y cierra el pendiente.
  r := app.fn_corregir_diagnostico(pg_temp.k('antes'), 'T14.2', 'Fractura expuesta corregida');
  assert (r ->> 'cambio')::boolean and r #>> '{diagnostico,cie10}' = 'T14.2', r::text;
  assert not exists (select from public.pendientes where estancia_id = pg_temp.k('antes')
                      and tipo = 'codigo_cie10' and estado = 'abierto'), 'el pendiente se cierra';
  r := app.fn_pendientes_diagnostico(pg_temp.k('antes'));
  assert r -> 'pendientes' = '[]'::jsonb, r::text;
end $$;

-- ── 3. Internados y cirugías de los tres casos (como superusuario) ─────────────────────
do $$
begin
  perform pg_temp.guardar('e_x', pg_temp.ingresar('Equis', '1137000011'));
  perform pg_temp.guardar('e_y', pg_temp.ingresar('Ye', '1137000012'));
  perform pg_temp.guardar('e_z', pg_temp.ingresar('Zeta', '1137000013'));
end $$;
reset role;
insert into public.pacientes (id, unidad_id, servicio_id, nombre_completo, nss, agregado)
select ('00000000-0000-0000-0000-000001137f2' || n)::uuid, '00000000-0000-0000-0000-000001137aa1',
       '00000000-0000-0000-0000-000001137bb1', 'Paciente Sin Cama 1137 ' || n, '113700002' || n, '1M2000OR'
  from unnest(array[1, 2, 3]) n;
create temp table casos as
select x.caso, x.texto, x.proc_id::uuid as proc_id, x.cie9, x.n
  from (values
    ('x', '   ', '00000000-0000-0000-0000-000001137ee1', null, 1),
    ('y', null, '00000000-0000-0000-0000-000001137ee2', null, 2),
    ('z', 'Osteosíntesis ficticia 1137', null, '79.36', 3)) x (caso, texto, proc_id, cie9, n);
-- (x) simula una cirugía vieja con solo el id de la lista: sin el disparador que le copia el código.
alter table public.cirugias disable trigger codigo_desde_la_lista;
do $$
declare x record; e public.estancias; c uuid;
begin
  for x in select * from casos loop
    select * into e from public.estancias where id = pg_temp.k('e_' || x.caso);
    c := pg_temp.guardar('r_' || x.caso, gen_random_uuid());
    insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, estancia_id, origen, estado,
                                 procedimiento_planeado_texto, procedimiento_planeado_id, procedimiento_planeado_cie9,
                                 procedimiento_realizado_texto, procedimiento_realizado_id, procedimiento_realizado_cie9,
                                 diagnostico_texto, diagnostico_cie10, fue_la_planeada,
                                 entrada_quirofano, salida_quirofano, cerrada_en)
    values (c, e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', 'realizada',
            x.texto, x.proc_id, x.cie9, x.texto, x.proc_id, x.cie9,
            'Fractura expuesta de prueba', 'T14.2', true,
            now() - interval '3 hours', now() - interval '2 hours', now() - interval '2 hours');
    c := pg_temp.guardar('q_' || x.caso, gen_random_uuid());
    insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, estancia_id, origen, estado,
                                 procedimiento_planeado_texto, procedimiento_planeado_id, procedimiento_planeado_cie9,
                                 diagnostico_texto, diagnostico_cie10)
    values (c, e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', 'en_cola',
            x.texto, x.proc_id, x.cie9, 'Fractura expuesta de prueba', 'T14.2');
    c := pg_temp.guardar('s_' || x.caso, gen_random_uuid());
    insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, origen, estado,
                                 procedimiento_planeado_texto, procedimiento_planeado_id, procedimiento_planeado_cie9,
                                 procedimiento_realizado_texto, procedimiento_realizado_id, procedimiento_realizado_cie9,
                                 diagnostico_texto, diagnostico_cie10,
                                 entrada_quirofano, salida_quirofano, cerrada_en)
    values (c, e.unidad_id, e.servicio_id, ('00000000-0000-0000-0000-000001137f2' || x.n)::uuid, 'urgencia', 'realizada',
            x.texto, x.proc_id, x.cie9, x.texto, x.proc_id, x.cie9,
            'Fractura expuesta de prueba', 'T14.2',
            now() - interval '3 hours', now() - interval '2 hours', now() - interval '2 hours');
  end loop;
end $$;
alter table public.cirugias enable trigger codigo_desde_la_lista;
do $$
begin
  assert (select procedimiento_realizado_cie9 is null from public.cirugias where id = pg_temp.k('r_x')),
    'el caso x quedó como las viejas: solo el id de la lista';
end $$;
select pg_temp.como('00000000-0000-0000-0000-000001137dd1');
select pg_temp.mover(app.guardia_desde() + (now() - app.guardia_desde()) / 3);

-- ── 4. Las auxiliares, solas ───────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-000001137dd1');
do $$
begin
  -- Texto lleno manda; si no, el nombre oficial del código; si no, el oficial del código de la
  -- entrada de la lista; y solo sin código en la entrada, el nombre de la lista.
  assert app.procedimiento_de_cirugia(' Texto del médico ', '00000000-0000-0000-0000-000001137ee2', '79.36') = 'Texto del médico';
  assert app.procedimiento_de_cirugia('', '00000000-0000-0000-0000-000001137ee2', '79.36')
       = 'Reducción abierta de fractura con fijación interna, tibia y peroné';
  assert app.procedimiento_de_cirugia(null, '00000000-0000-0000-0000-000001137ee1', null) = pg_temp.n('x');
  assert app.procedimiento_de_cirugia(null, '00000000-0000-0000-0000-000001137ee1', null) <> 'Alias de lista ficticio 1137';
  assert app.procedimiento_de_cirugia(null, '00000000-0000-0000-0000-000001137ee2', null) = pg_temp.n('y');
  assert app.procedimiento_de_cirugia(null, null, null) is null;
  -- El código: el guardado, o el de la entrada de la lista.
  assert app.cie9_de_cirugia('79.36', '00000000-0000-0000-0000-000001137ee1') = '79.36';
  assert app.cie9_de_cirugia(null, '00000000-0000-0000-0000-000001137ee1') = '79.35';
  assert app.cie9_de_cirugia(null, '00000000-0000-0000-0000-000001137ee2') is null;
  -- El mostrado: el realizado si lo hay; si no, el planeado.
  assert app.cie9_de_cirugia_mostrada('Algo', null, '79.36', '79.35', null) = '79.36';
  assert app.cie9_de_cirugia_mostrada(null, null, null, null, '00000000-0000-0000-0000-000001137ee1') = '79.35';
end $$;

-- ── 5. El nombre y el código viajan en cada lectura de la guardia actual ───────────────
do $$
declare caso text; e uuid; f jsonb; x jsonb; hoy jsonb; h jsonb; hist jsonb; ing jsonb; fmt jsonb;
begin
  hoy := app.hoy_en_el_piso();
  ing := app.datos_para_ingreso();
  foreach caso in array array['x', 'y', 'z'] loop
    e := pg_temp.k('e_' || caso);
    select y.fila into f from app.censo_filas(array[e]) y;
    assert f #>> '{cirugia,procedimiento}' = pg_temp.n(caso), caso || ' censo_filas: ' || coalesce(f -> 'cirugia', 'null')::text;
    assert f #>> '{cirugia,procedimiento_cie9}' is not distinct from pg_temp.c(caso), caso || ' censo_filas código';
    select y into x from jsonb_array_elements(hoy #> '{cirugias_hoy,lista}') y
     where y ->> 'cirugia_id' = pg_temp.k('r_' || caso)::text;
    assert x ->> 'procedimiento' = pg_temp.n(caso), caso || ' hoy_en_el_piso';
    assert x ? 'procedimiento_cie9' and x ->> 'procedimiento_cie9' is not distinct from pg_temp.c(caso), caso || ' hoy_en_el_piso código';
    h := app.historico_laboratorios(e);
    select y into x from jsonb_array_elements(h -> 'cirugias') y where y ->> 'id' = pg_temp.k('r_' || caso)::text;
    assert x ->> 'texto' = pg_temp.n(caso), caso || ' historico_laboratorios';
    assert x ? 'procedimiento_cie9' and x ->> 'procedimiento_cie9' is not distinct from pg_temp.c(caso), caso || ' historico código';
    hist := app.historial_de_estancia(e);
    select y into x from jsonb_array_elements(hist -> 'entradas') y where y ->> 'clase' = 'cirugia';
    assert x ->> 'texto' = pg_temp.n(caso), caso || ' entradas_de_estancia: ' || coalesce(x::text, '∅');
    assert x ? 'procedimiento_cie9' and x ->> 'procedimiento_cie9' is not distinct from pg_temp.c(caso), caso || ' entradas código';
    fmt := app.fn_datos_formato(e);
    assert fmt #>> '{cirugia,id}' = pg_temp.k('q_' || caso)::text, caso || ' fn_datos_formato id';
    assert fmt #>> '{cirugia,procedimiento}' = pg_temp.n(caso), caso || ' fn_datos_formato procedimiento';
    assert fmt -> 'cirugia' ? 'procedimiento_cie9'
       and fmt #>> '{cirugia,procedimiento_cie9}' is not distinct from pg_temp.c(caso), caso || ' fn_datos_formato código';
    assert fmt #>> '{estancia,diagnostico_descripcion}' = 'Fractura de región no especificada del cuerpo',
      caso || ' fn_datos_formato descripción oficial';
    assert fmt #>> '{estancia,diagnostico_texto}' = 'Fractura expuesta de prueba', 'el complemento sigue';
    select y into x from jsonb_array_elements(ing -> 'cirugias') y where y ->> 'id' = pg_temp.k('s_' || caso)::text;
    assert x ->> 'procedimiento' = pg_temp.n(caso), caso || ' datos_para_ingreso';
    assert x ? 'procedimiento_cie9' and x ->> 'procedimiento_cie9' is not distinct from pg_temp.c(caso), caso || ' datos_para_ingreso código';
  end loop;
end $$;

-- ── 6. La entrega de guardia ───────────────────────────────────────────────────────────
reset role;
select pg_temp.como('00000000-0000-0000-0000-000001137dd1');
select pg_temp.mover((select p.desde + (least(p.hasta, now()) - p.desde) / 2 from app.periodo_de_la_entrega() p));
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-000001137dd1');
do $$
declare caso text; g jsonb := app.entrega_de_guardia(); x jsonb;
begin
  foreach caso in array array['x', 'y', 'z'] loop
    select y -> 'cirugia_guardia' into x from jsonb_path_query(g, 'strict $.**') y
     where jsonb_typeof(y) = 'object' and y #>> '{cirugia_guardia,cirugia_id}' = pg_temp.k('r_' || caso)::text
     limit 1;
    assert x ->> 'procedimiento' = pg_temp.n(caso), caso || ' entrega_de_guardia: ' || coalesce(x::text, '∅');
    assert x ? 'procedimiento_cie9' and x ->> 'procedimiento_cie9' is not distinct from pg_temp.c(caso), caso || ' entrega código';
  end loop;
end $$;

-- ── 7. La guardia anterior: censo del día y su resumen ─────────────────────────────────
reset role;
select pg_temp.como('00000000-0000-0000-0000-000001137dd1');
select pg_temp.mover(app.guardia_desde() - interval '3 hours');
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-000001137dd1');
do $$
declare caso text; c jsonb := app.censo_del_dia(); g jsonb := app.guardia_anterior_del_piso(); x jsonb;
begin
  foreach caso in array array['x', 'y', 'z'] loop
    select y into x from jsonb_array_elements(c -> 'cirugias_dia_previo') y
     where y ->> 'cirugia_id' = pg_temp.k('r_' || caso)::text;
    assert x ->> 'realizada' = pg_temp.n(caso) and x ->> 'planeada' = pg_temp.n(caso), caso || ' censo_del_dia: ' || coalesce(x::text, '∅');
    assert x ? 'realizada_cie9' and x ? 'planeada_cie9'
       and x ->> 'realizada_cie9' is not distinct from pg_temp.c(caso)
       and x ->> 'planeada_cie9' is not distinct from pg_temp.c(caso), caso || ' censo_del_dia código';
    select y into x from jsonb_path_query(g, 'strict $.**') y
     where jsonb_typeof(y) = 'object' and y ->> 'cirugia_id' = pg_temp.k('r_' || caso)::text
       and y ? 'procedimiento' limit 1;
    assert x ->> 'procedimiento' = pg_temp.n(caso), caso || ' guardia_anterior_del_piso: ' || g::text;
    assert x ? 'procedimiento_cie9' and x ->> 'procedimiento_cie9' is not distinct from pg_temp.c(caso), caso || ' guardia anterior código';
  end loop;
end $$;

-- ── 8. La vecina (B): misma regla, y no ve ni toca nada de A ───────────────────────────
select pg_temp.como('00000000-0000-0000-0000-000001137dd2');
do $$
declare todo text; caso text; e text;
begin
  -- Misma regla en su servicio.
  e := pg_temp.error_de(pg_temp.ingreso_sql('urgencias', '1137000031', null, 'Fractura expuesta de prueba'));
  assert e like '22023:%código CIE-10%', e;
  -- No ve la lista de A ni por id, ni su código.
  assert app.procedimiento_de_cirugia(null, '00000000-0000-0000-0000-000001137ee1', null) is null;
  assert app.procedimiento_de_cirugia(null, '00000000-0000-0000-0000-000001137ee2', null) is null;
  assert app.cie9_de_cirugia(null, '00000000-0000-0000-0000-000001137ee1') is null;
  assert app.cie9_de_cirugia_mostrada(null, '00000000-0000-0000-0000-000001137ee1', null, null, '00000000-0000-0000-0000-000001137ee1') is null;
  -- Ni las estancias ni las cirugías de A.
  assert (select count(*) from public.estancias) = 0 and (select count(*) from public.cirugias) = 0;
  assert not exists (select from app.censo_filas(array[pg_temp.k('e_x'), pg_temp.k('e_y'), pg_temp.k('e_z')]));
  assert app.historico_laboratorios(pg_temp.k('e_x')) is null;
  assert pg_temp.error_de(format('select app.historial_de_estancia(%L)', pg_temp.k('e_x'))) like 'P0002:%';
  begin
    assert app.fn_datos_formato(pg_temp.k('e_x')) -> 'cirugia' is null;
  exception when sqlstate 'P0001' or sqlstate 'P0002' or sqlstate '42501' then null;
  end;
  todo := concat_ws(' ', app.hoy_en_el_piso()::text, app.datos_para_ingreso()::text,
                    app.entrega_de_guardia()::text, app.censo_del_dia()::text, app.guardia_anterior_del_piso()::text);
  assert todo not like '%Lista ficticia 1137%' and todo not like '%Osteosíntesis ficticia 1137%'
     and todo not like '%Reducción abierta de fractura%' and todo not like '%79.3%', 'la vecina ve procedimientos de A';
  foreach caso in array array['x', 'y', 'z'] loop
    assert todo not like '%' || pg_temp.k('r_' || caso) || '%' and todo not like '%' || pg_temp.k('s_' || caso) || '%'
       and todo not like '%' || pg_temp.k('q_' || caso) || '%', 'la vecina ve la cirugía ' || caso;
  end loop;
  -- No toca: ni corrige ni pide pendientes de A.
  assert pg_temp.error_de(format($q$select app.fn_corregir_diagnostico(%L, 'T14.2', 'Fractura expuesta de la vecina')$q$,
    pg_temp.k('antes'))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_pendientes_diagnostico(%L)', pg_temp.k('antes'))) like 'P0002:%';
end $$;
reset role;
do $$
begin
  assert (select diagnostico_texto from public.estancias where id = pg_temp.k('antes')) = 'Fractura expuesta corregida',
    'la vecina no tocó nada';
  assert pg_temp.estancias_de('00000000-0000-0000-0000-000001137bb2') = 0;
end $$;

rollback;
