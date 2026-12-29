-- Pruebas de 1133: las lecturas de Piso pintan el procedimiento y el diagnóstico de una cirugía
-- desde el catálogo cuando el complemento escrito viene vacío o nulo. Tres cirugías por lectura:
-- (a) texto lleno → el texto; (b) texto nulo con id de catálogo sin CIE-9 → el nombre del catálogo
-- (desde 1137, solo como último recurso: el nombre oficial del código va antes);
-- (c) texto vacío con CIE-9 → la descripción CIE-9 (y CIE-10 para el diagnóstico). Dos unidades:
-- la vecina no ve ninguna de esas cirugías ni el nombre del catálogo ajeno. Datos ficticios.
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
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura') ->> 'estancia_id')::uuid
$$;
-- Lo que se espera de cada caso.
create temp table esperado (caso text primary key, realizado text, planeado text, diagnostico text);
insert into esperado values
  ('a', 'Osteosíntesis ficticia realizada', 'Osteosíntesis ficticia planeada', 'Complemento ficticio de diagnóstico'),
  ('b', 'Procedimiento ficticio 1133', 'Procedimiento ficticio 1133', 'Fractura de la diáfisis de la tibia'),
  ('c', 'Reducción abierta de fractura con fijación interna, fémur',
        'Reducción abierta de fractura con fijación interna, fémur', 'Fractura de la epífisis inferior del radio');
create or replace function pg_temp.r(caso text) returns text language sql as $$ select realizado from esperado where esperado.caso = $1 $$;
create or replace function pg_temp.p(caso text) returns text language sql as $$ select planeado from esperado where esperado.caso = $1 $$;
create or replace function pg_temp.d(caso text) returns text language sql as $$ select diagnostico from esperado where esperado.caso = $1 $$;
-- Mueve las cirugías realizadas de A a un instante (como superusuario, sin disparadores).
create or replace function pg_temp.mover(en timestamptz) returns void
language plpgsql as $$
begin
  alter table public.cirugias disable trigger user;
  update public.cirugias c set entrada_quirofano = en, salida_quirofano = en + interval '1 hour',
                               cerrada_en = en + interval '1 hour'
    from k where k.id = c.id and k.nombre ~ '^[rs]_[abc]$';
  alter table public.cirugias enable trigger user;
end $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-000001133aa1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-000001133aa2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-000001133bb1', '00000000-0000-0000-0000-000001133aa1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-000001133bb2', '00000000-0000-0000-0000-000001133aa2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 10, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-000001133bb%';
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-000001133dd' || n)::uuid, true from unnest(array[1, 2]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-000001133cc1', '00000000-0000-0000-0000-000001133aa1', '00000000-0000-0000-0000-000001133bb1', 'residente', 'Res Prueba A'),
  ('00000000-0000-0000-0000-000001133cc2', '00000000-0000-0000-0000-000001133aa2', '00000000-0000-0000-0000-000001133bb2', 'residente', 'Res Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-000001133cc%';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-000001133bb1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-000001133bb2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-000001133dd1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-000001133dd2', null, null)).id;
-- Un procedimiento del catálogo propio de A (la vecina no debe leer su nombre).
insert into public.cat_procedimientos (id, unidad_id, servicio_id, nombre, region_anatomica, complejidad)
values ('00000000-0000-0000-0000-000001133ee1', '00000000-0000-0000-0000-000001133aa1',
        '00000000-0000-0000-0000-000001133bb1', 'Procedimiento ficticio 1133', 'tibia', 'mayor');
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;
grant select on esperado to authenticated;

-- ── 0. Privilegios de las auxiliares ───────────────────────────────────────────────────
do $$
begin
  assert has_function_privilege('authenticated', 'app.procedimiento_de_cirugia(text, uuid, text)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.diagnostico_de_cirugia(text, text)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.procedimiento_de_cirugia(text, uuid, text)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.diagnostico_de_cirugia(text, text)', 'EXECUTE');
  assert not (select prosecdef from pg_proc where oid = 'app.procedimiento_de_cirugia(text, uuid, text)'::regprocedure);
  assert not (select prosecdef from pg_proc where oid = 'app.diagnostico_de_cirugia(text, text)'::regprocedure);
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-000001133dd2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-000001133cc2');
select pg_temp.como('00000000-0000-0000-0000-000001133dd1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-000001133cc1');

-- Tres internados en A.
do $$
begin
  perform pg_temp.guardar('e_a', pg_temp.ingresar('Alfa', '1133000001'));
  perform pg_temp.guardar('e_b', pg_temp.ingresar('Beta', '1133000002'));
  perform pg_temp.guardar('e_c', pg_temp.ingresar('Gama', '1133000003'));
end $$;

-- Cirugías de A (como superusuario): r_* realizadas del internado, q_* en cola del internado
-- (la vigente del formato) y s_* realizadas sin internamiento (las que elige el ingreso).
reset role;
insert into public.pacientes (id, unidad_id, servicio_id, nombre_completo, nss, agregado)
select ('00000000-0000-0000-0000-000001133f0' || n)::uuid, '00000000-0000-0000-0000-000001133aa1',
       '00000000-0000-0000-0000-000001133bb1', 'Paciente Sin Cama ' || n, '113300001' || n, '1M2000OR'
  from unnest(array[1, 2, 3]) n;
create temp table casos as
select x.caso, x.texto, x.proc_id::uuid as proc_id, x.cie9, x.dx_texto, x.cie10
  from (values
    ('a', 'Osteosíntesis ficticia', null, null, 'Complemento ficticio de diagnóstico', 'S72.0'),
    ('b', null, '00000000-0000-0000-0000-000001133ee1', null, null, 'S82.2'),
    ('c', '   ', null, '79.35', '', 'S52.5')) x (caso, texto, proc_id, cie9, dx_texto, cie10);
do $$
declare x record; e public.estancias; c uuid;
begin
  for x in select * from casos loop
    select * into e from public.estancias where id = pg_temp.k('e_' || x.caso);
    -- Realizada del internado.
    c := pg_temp.guardar('r_' || x.caso, gen_random_uuid());
    insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, estancia_id, origen, estado,
                                 procedimiento_planeado_texto, procedimiento_planeado_id, procedimiento_planeado_cie9,
                                 procedimiento_realizado_texto, procedimiento_realizado_id, procedimiento_realizado_cie9,
                                 diagnostico_texto, diagnostico_cie10, fue_la_planeada,
                                 entrada_quirofano, salida_quirofano, cerrada_en)
    values (c, e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', 'realizada',
            x.texto || case when x.caso = 'a' then ' planeada' else '' end, x.proc_id, x.cie9,
            x.texto || case when x.caso = 'a' then ' realizada' else '' end, x.proc_id, x.cie9,
            x.dx_texto, x.cie10, x.caso <> 'a',
            now() - interval '3 hours', now() - interval '2 hours', now() - interval '2 hours');
    -- En cola del internado: la vigente que lee el formato.
    c := pg_temp.guardar('q_' || x.caso, gen_random_uuid());
    insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, estancia_id, origen, estado,
                                 procedimiento_planeado_texto, procedimiento_planeado_id, procedimiento_planeado_cie9,
                                 diagnostico_texto, diagnostico_cie10)
    values (c, e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', 'en_cola',
            x.texto || case when x.caso = 'a' then ' planeada' else '' end, x.proc_id, x.cie9,
            x.dx_texto, x.cie10);
    -- Realizada sin internamiento (urgencia de un paciente sin cama).
    c := pg_temp.guardar('s_' || x.caso, gen_random_uuid());
    insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, origen, estado,
                                 procedimiento_planeado_texto, procedimiento_planeado_id, procedimiento_planeado_cie9,
                                 procedimiento_realizado_texto, procedimiento_realizado_id, procedimiento_realizado_cie9,
                                 diagnostico_texto, diagnostico_cie10,
                                 entrada_quirofano, salida_quirofano, cerrada_en)
    values (c, e.unidad_id, e.servicio_id,
            ('00000000-0000-0000-0000-000001133f0' || (ascii(x.caso) - 96))::uuid, 'urgencia', 'realizada',
            x.texto || case when x.caso = 'a' then ' planeada' else '' end, x.proc_id, x.cie9,
            x.texto || case when x.caso = 'a' then ' realizada' else '' end, x.proc_id, x.cie9,
            x.dx_texto, x.cie10,
            now() - interval '3 hours', now() - interval '2 hours', now() - interval '2 hours');
  end loop;
end $$;
-- En la guardia actual (lo que lee el censo, «hoy en el piso» y el histórico).
select pg_temp.como('00000000-0000-0000-0000-000001133dd1');
select pg_temp.mover(app.guardia_desde() + (now() - app.guardia_desde()) / 3);

-- ── 1. Las auxiliares, solas ───────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-000001133dd1');
do $$
begin
  assert app.procedimiento_de_cirugia('  Texto del médico ', '00000000-0000-0000-0000-000001133ee1', '79.35') = 'Texto del médico';
  -- Desde 1137 el nombre oficial del código va antes que el de la lista del servicio.
  assert app.procedimiento_de_cirugia(null, '00000000-0000-0000-0000-000001133ee1', '79.35') = pg_temp.r('c');
  assert app.procedimiento_de_cirugia(null, '00000000-0000-0000-0000-000001133ee1', null) = 'Procedimiento ficticio 1133';
  assert app.procedimiento_de_cirugia(' ', null, '79.35') = pg_temp.r('c');
  assert app.procedimiento_de_cirugia('', null, null) is null;
  assert app.diagnostico_de_cirugia('Complemento', 'S82.2') = 'Complemento';
  assert app.diagnostico_de_cirugia(null, 'S82.2') = pg_temp.d('b');
  assert app.diagnostico_de_cirugia('', null) is null;
end $$;

-- ── 2. Lecturas de la guardia actual ───────────────────────────────────────────────────
do $$
declare caso text; e uuid; f jsonb; h jsonb; hoy jsonb; hist jsonb; ing jsonb; fmt jsonb;
begin
  hoy := app.hoy_en_el_piso();
  ing := app.datos_para_ingreso();
  foreach caso in array array['a', 'b', 'c'] loop
    e := pg_temp.k('e_' || caso);
    -- Censo: la cirugía de la fila.
    select x.fila into f from app.censo_filas(array[e]) x;
    assert f #>> '{cirugia,procedimiento}' = pg_temp.r(caso), caso || ' censo_filas: ' || coalesce(f #>> '{cirugia,procedimiento}', '∅');
    -- Hoy en el piso: la lista de cirugías de la guardia.
    assert (select x ->> 'procedimiento' from jsonb_array_elements(hoy #> '{cirugias_hoy,lista}') x
             where x ->> 'cirugia_id' = pg_temp.k('r_' || caso)::text) = pg_temp.r(caso), caso || ' hoy_en_el_piso';
    -- Histórico de laboratorios: la marca de la cirugía.
    h := app.historico_laboratorios(e);
    assert (select x ->> 'texto' from jsonb_array_elements(h -> 'cirugias') x
             where x ->> 'id' = pg_temp.k('r_' || caso)::text) = pg_temp.r(caso), caso || ' historico_laboratorios';
    -- Historial del internamiento (app.entradas_de_estancia).
    hist := app.historial_de_estancia(e);
    assert (select x ->> 'texto' from jsonb_array_elements(hist -> 'entradas') x
             where x ->> 'clase' = 'cirugia') = pg_temp.r(caso), caso || ' entradas_de_estancia: ' || (hist -> 'entradas')::text;
    -- Datos del formato: la cirugía vigente (en cola), su procedimiento y su diagnóstico.
    fmt := app.fn_datos_formato(e);
    assert fmt #>> '{cirugia,id}' = pg_temp.k('q_' || caso)::text, caso || ' fn_datos_formato id';
    assert fmt #>> '{cirugia,procedimiento}' = pg_temp.p(caso), caso || ' fn_datos_formato procedimiento';
    assert fmt #>> '{cirugia,diagnostico_texto}' = pg_temp.d(caso), caso || ' fn_datos_formato diagnóstico';
    assert fmt #>> '{cirugia,diagnostico_cie10}' is not null, caso || ' el código sigue';
    -- El ingreso posquirúrgico: la cirugía sin internamiento.
    assert (select x ->> 'procedimiento' from jsonb_array_elements(ing -> 'cirugias') x
             where x ->> 'id' = pg_temp.k('s_' || caso)::text) = pg_temp.r(caso), caso || ' datos_para_ingreso';
  end loop;
end $$;

-- ── 3. La entrega de guardia (posoperados de su periodo) ───────────────────────────────
reset role;
select pg_temp.como('00000000-0000-0000-0000-000001133dd1');
select pg_temp.mover((select p.desde + (least(p.hasta, now()) - p.desde) / 2 from app.periodo_de_la_entrega() p));
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-000001133dd1');
do $$
declare caso text; g jsonb := app.entrega_de_guardia();
begin
  foreach caso in array array['a', 'b', 'c'] loop
    assert (select x #>> '{cirugia_guardia,procedimiento}'
              from jsonb_path_query(g, 'strict $.**') x
             where jsonb_typeof(x) = 'object' and x #>> '{cirugia_guardia,cirugia_id}' = pg_temp.k('r_' || caso)::text
             limit 1) = pg_temp.r(caso), caso || ' entrega_de_guardia: ' || g::text;
  end loop;
end $$;

-- ── 4. La guardia anterior: censo del día (operados del día previo) y su resumen ────────
reset role;
select pg_temp.como('00000000-0000-0000-0000-000001133dd1');
select pg_temp.mover(app.guardia_desde() - interval '3 hours');
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-000001133dd1');
do $$
declare caso text; c jsonb := app.censo_del_dia(); g jsonb := app.guardia_anterior_del_piso(); x jsonb;
begin
  foreach caso in array array['a', 'b', 'c'] loop
    select y into x from jsonb_array_elements(c -> 'cirugias_dia_previo') y
     where y ->> 'cirugia_id' = pg_temp.k('r_' || caso)::text;
    assert x ->> 'realizada' = pg_temp.r(caso), caso || ' censo_del_dia realizada: ' || coalesce(x::text, '∅');
    assert x ->> 'planeada' = pg_temp.p(caso), caso || ' censo_del_dia planeada';
    assert (select y ->> 'procedimiento' from jsonb_path_query(g, 'strict $.**') y
             where jsonb_typeof(y) = 'object' and y ->> 'cirugia_id' = pg_temp.k('r_' || caso)::text
               and y ? 'procedimiento' limit 1) = pg_temp.r(caso), caso || ' guardia_anterior_del_piso: ' || g::text;
  end loop;
end $$;

-- ── 5. La vecina (B) no ve nada de A ───────────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-000001133dd2');
do $$
declare todo text; caso text;
begin
  -- El catálogo ajeno no se lee ni por id.
  assert app.procedimiento_de_cirugia(null, '00000000-0000-0000-0000-000001133ee1', null) is null;
  assert not exists (select from app.censo_filas(array[pg_temp.k('e_a'), pg_temp.k('e_b'), pg_temp.k('e_c')]));
  assert app.historico_laboratorios(pg_temp.k('e_b')) is null;
  assert pg_temp.error_de(format('select app.historial_de_estancia(%L)', pg_temp.k('e_b'))) like 'P0002:%';
  begin
    assert app.fn_datos_formato(pg_temp.k('e_b')) -> 'cirugia' is null;
  exception when sqlstate 'P0001' or sqlstate 'P0002' or sqlstate '42501' then null;
  end;
  todo := concat_ws(' ', app.hoy_en_el_piso()::text, app.datos_para_ingreso()::text,
                    app.entrega_de_guardia()::text, app.censo_del_dia()::text, app.guardia_anterior_del_piso()::text);
  assert todo not like '%Procedimiento ficticio 1133%' and todo not like '%Osteosíntesis ficticia%'
     and todo not like '%Reducción abierta de fractura%', 'la vecina ve procedimientos de A';
  foreach caso in array array['a', 'b', 'c'] loop
    assert todo not like '%' || pg_temp.k('r_' || caso) || '%' and todo not like '%' || pg_temp.k('s_' || caso) || '%'
       and todo not like '%' || pg_temp.k('q_' || caso) || '%', 'la vecina ve la cirugía ' || caso;
  end loop;
end $$;
reset role;

rollback;
