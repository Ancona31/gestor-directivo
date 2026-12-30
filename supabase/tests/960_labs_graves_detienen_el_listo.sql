-- Pruebas de 0960 (t1; Ángel, 11 dic): la Hb menor del corte de transfusión y la glucosa mayor del
-- corte de descontrol sacan al paciente de «Listo para programar» con su motivo (venga el valor de
-- donde venga), regresa solo con un valor corregido, y «Programar de todos modos» (jefe y médicos de
-- base, no el residente; motivo obligatorio; queda el valor) los cubre. Bordes: Hb 7.9 / 8 / 9.9 /
-- 10 y glucosa 59 / 60 / 190 / 191. Cortes distintos por servicio dan resultados distintos. Dos
-- unidades: la vecina no ve ni toca nada (ni por app.labs_alterados_de). Sin hora fija.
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
create or replace function pg_temp.ingresar(nombre text, nss text, tratante uuid) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura de prueba',
    p_ingreso_en => now() - interval '1 day', p_comorbilidades => '{}', p_sin_alergias_conocidas => true,
    p_anticoagulante => false, p_requiere_protocolo => true, p_medico_tratante_id => tratante) ->> 'estancia_id')::uuid
$$;
-- Cada toma, un minuto después de la anterior (la vigente es la más reciente), siempre en el pasado.
create temp sequence toma;
grant usage on sequence toma to authenticated;
create or replace function pg_temp.lab(est uuid, hb numeric default null, glu numeric default null) returns void
language sql as $$
  select app.fn_capturar_laboratorios(est, hb, null, null, glu, null,
                                      now() - interval '6 hours' + make_interval(mins => nextval('toma')::int),
                                      'prequirurgico', null, gen_random_uuid())
$$;
-- Protocolo completo y normal (Hb 13).
create or replace function pg_temp.completar(est uuid) returns void
language plpgsql as $$
begin
  perform app.fn_capturar_laboratorios(est, 13, 12, 250000, 100, null, now() - interval '7 hours', 'prequirurgico', null,
                                       gen_random_uuid());
  perform app.fn_resolver_pendiente(p.id, 'Ya está') from public.pendientes p
   where p.estancia_id = est and p.estado = 'abierto' and p.tipo in ('ecg', 'rx_torax', 'rx_lesion');
  perform app.fn_capturar_valoracion(est, 'vpa', 'apto', app.fecha_merida(now()), null, null, gen_random_uuid(), null);
end $$;
create or replace function pg_temp.est(n text) returns public.estancias
language sql as $$ select * from public.estancias where id = pg_temp.k(n) $$;
create or replace function pg_temp.juicio(n text) returns jsonb
language sql as $$ select app.protocolo_juicio(e, app.semaforo_prequirurgico(e)) from public.estancias e where e.id = pg_temp.k(n) $$;
create or replace function pg_temp.claves(j jsonb, llave text default 'motivos') returns text[]
language sql as $$ select array(select m ->> 'clave' from jsonb_array_elements(j -> llave) m) $$;
create or replace function pg_temp.programar(n text) returns text
language sql as $$
  select coalesce(p.datos ->> 'condicion', 'listo') from public.pendientes p
   where p.estancia_id = pg_temp.k(n) and p.tipo = 'programar_cirugia' and p.estado = 'abierto'
$$;

-- ── Datos: dos unidades; B con cortes propios (transfusión 7, descontrol 250) ──
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000960a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000960a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000960b1', '00000000-0000-0000-0000-0000000960a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000960b2', '00000000-0000-0000-0000-0000000960a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000960b1', '00000000-0000-0000-0000-0000000960a1', 40, '{}'),
  ('00000000-0000-0000-0000-0000000960b2', '00000000-0000-0000-0000-0000000960a2', 40,
   '{"censo": {"hb_baja": 9, "hb_transfusion": 7, "glucosa_no_operable": 250}}');
insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-0000000960f1', false);
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000960d' || n)::uuid, true from unnest(array[1, 3, 8, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000960e1', '00000000-0000-0000-0000-0000000960a1',
   '00000000-0000-0000-0000-0000000960b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000960f1');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000960c1', '00000000-0000-0000-0000-0000000960a1', '00000000-0000-0000-0000-0000000960b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000960c3', '00000000-0000-0000-0000-0000000960a1', '00000000-0000-0000-0000-0000000960b1', 'medico_base', 'Dra. Base Prueba'),
  ('00000000-0000-0000-0000-0000000960c8', '00000000-0000-0000-0000-0000000960a2', '00000000-0000-0000-0000-0000000960b2', 'medico_base', 'Dr. Base Vecino'),
  ('00000000-0000-0000-0000-0000000960c9', '00000000-0000-0000-0000-0000000960a2', '00000000-0000-0000-0000-0000000960b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000960c%' and p.tipo = 'residente';
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
select p.id, p.unidad_id, p.servicio_id, '9989600' || right(p.id::text, 1), null, null from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000960c%' and p.tipo = 'medico_base';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000960b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000960b2') as b;
select (app.canjear_enlace((select a from tok), ('00000000-0000-0000-0000-0000000960d' || n)::uuid, null, null)).id
  from unnest(array[1, 3]) n;
select (app.canjear_enlace((select b from tok), ('00000000-0000-0000-0000-0000000960d' || n)::uuid, null, null)).id
  from unnest(array[8, 9]) n;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

-- ── 0. Estructura ──────────────────────────────────────────────────────────────
do $$
begin
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.labs_alterados_excepciones'::regclass);
  assert not exists (select from pg_policies where tablename = 'labs_alterados_excepciones' and qual = 'true');
  assert has_function_privilege('authenticated', 'app.labs_alterados_de(uuid)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.labs_alterados_de(uuid)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_programar_con_labs_alterados(uuid, text, text, uuid)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.labs_excepcion_terminar(uuid)', 'EXECUTE');
  -- Aviso y grave no se mezclan: la glucosa no operable y la Hb menor de 10 dejaron de ser aviso
  -- (Ángel, 11 dic: «programar con menos de 10 de hemoglobina, esa es la regla»).
  assert not app.protocolo_es_aviso('glucosa_alta') and app.protocolo_es_grave('glucosa_alta')
     and app.protocolo_es_grave('hb_baja') and not app.protocolo_es_aviso('hb_baja')
     and not app.protocolo_es_grave('hb_transfusion') and app.protocolo_es_aviso('tp_prolongado');
  assert app.num_corto(7.50) = '7.5' and app.num_corto(8.0) = '8' and app.num_corto(190) = '190';
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000960d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000960c9');
select pg_temp.guardar('b', pg_temp.ingresar('Vecino', '9600000009', '00000000-0000-0000-0000-0000000960c8'));
select pg_temp.completar(pg_temp.k('b'));
select pg_temp.como('00000000-0000-0000-0000-0000000960d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000960c1');
select pg_temp.guardar('a', pg_temp.ingresar('Listo', '9600000001', '00000000-0000-0000-0000-0000000960c3'));
select pg_temp.completar(pg_temp.k('a'));

-- ── 1. Bordes de la Hb (corte hb_baja 10 de fábrica; el 8 solo cambia el texto) ─
do $$
declare j jsonb;
begin
  assert (pg_temp.est('a')).estado = 'listo_para_programar', 'listo con Hb 13';
  perform pg_temp.lab(pg_temp.k('a'), hb => 9.9);
  j := pg_temp.juicio('a');
  assert (pg_temp.est('a')).estado = 'recien_ingresado', '9.9 lo saca del listo';
  assert not (j ->> 'listo')::boolean and j #> '{motivos,0}' @> '{"clave": "hb_baja", "texto": "Corregir Hb 9.9, menor de 10"}', j::text;
  assert pg_temp.claves(j, 'avisos') = '{}', 'la Hb baja ya no es aviso: ' || j::text;
  assert pg_temp.programar('a') = 'le_falta' and (select p.datos -> 'motivos' ? 'Corregir Hb 9.9, menor de 10'
            from public.pendientes p where p.estancia_id = pg_temp.k('a') and p.tipo = 'programar_cirugia' and p.estado = 'abierto'),
    '«Programar» lo dice';
  -- El semáforo: rojo con su número.
  assert (select app.semaforo_prequirurgico(e) ->> 'color' = 'rojo' from public.estancias e where e.id = pg_temp.k('a'));
  perform pg_temp.lab(pg_temp.k('a'), hb => 10);
  j := pg_temp.juicio('a');
  assert (pg_temp.est('a')).estado = 'listo_para_programar' and (j ->> 'listo')::boolean, '10 regresa solo: ' || j::text;
  assert pg_temp.claves(j, 'avisos') = '{}' and pg_temp.claves(j) = '{}', '10 ni avisa: ' || j::text;
  -- Debajo del corte de transfusión: la misma clave, una sola, con la gravedad en el texto.
  perform pg_temp.lab(pg_temp.k('a'), hb => 7.9);
  j := pg_temp.juicio('a');
  assert (pg_temp.est('a')).estado = 'recien_ingresado' and pg_temp.claves(j) = '{hb_baja}'
     and j #>> '{motivos,0,texto}' = 'Corregir Hb 7.9, menor de 10 · anemia severa', j::text;
  perform pg_temp.lab(pg_temp.k('a'), hb => 8);
  j := pg_temp.juicio('a');
  assert pg_temp.claves(j) = '{hb_baja}' and j #>> '{motivos,0,texto}' = 'Corregir Hb 8, menor de 10', j::text;
  perform pg_temp.lab(pg_temp.k('a'), hb => 10.0);
  assert (pg_temp.est('a')).estado = 'listo_para_programar' and pg_temp.claves(pg_temp.juicio('a'), 'avisos') = '{}';
end $$;

-- ── 2. Bordes de la glucosa (corte 190 de fábrica; la hipoglucemia no detiene) ─
do $$
declare j jsonb;
begin
  perform pg_temp.lab(pg_temp.k('a'), glu => 59);
  assert (pg_temp.est('a')).estado = 'listo_para_programar' and pg_temp.claves(pg_temp.juicio('a')) = '{}', '59 no detiene';
  perform pg_temp.lab(pg_temp.k('a'), glu => 60);
  assert (pg_temp.est('a')).estado = 'listo_para_programar';
  perform pg_temp.lab(pg_temp.k('a'), glu => 190);
  assert (pg_temp.est('a')).estado = 'listo_para_programar' and pg_temp.claves(pg_temp.juicio('a')) = '{}', '190 no detiene';
  perform pg_temp.lab(pg_temp.k('a'), glu => 191);
  j := pg_temp.juicio('a');
  assert (pg_temp.est('a')).estado = 'recien_ingresado'
     and j #> '{motivos,0}' @> '{"clave": "glucosa_alta", "texto": "Glucosa 191 mg/dL, mayor de 190"}', j::text;
  assert pg_temp.claves(j, 'avisos') = '{}', 'ya no es aviso';
  perform pg_temp.lab(pg_temp.k('a'), glu => 120);
  assert (pg_temp.est('a')).estado = 'listo_para_programar', 'la corregida lo regresa';
end $$;

-- ── 3. «Programar de todos modos»: el residente no; el médico de base sí, con motivo ──
do $$
begin
  perform pg_temp.lab(pg_temp.k('a'), hb => 9.5, glu => 210);
  assert (pg_temp.est('a')).estado = 'recien_ingresado';
  assert pg_temp.claves(pg_temp.juicio('a')) = '{hb_baja,glucosa_alta}', pg_temp.juicio('a')::text;
  assert pg_temp.error_de(format($q$select app.fn_programar_con_labs_alterados(%L, 'urgencia')$q$, pg_temp.k('a')))
         like '42501:%', 'el residente no';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000960d3');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000960c3');
do $$
declare r jsonb; r2 jsonb; j jsonb; x public.labs_alterados_excepciones;
begin
  assert pg_temp.error_de(format($q$select app.fn_programar_con_labs_alterados(%L, null)$q$, pg_temp.k('a'))) like '22023:%motivo%';
  assert pg_temp.error_de(format($q$select app.fn_programar_con_labs_alterados(%L, 'otro')$q$, pg_temp.k('a'))) like '22023:%motivo%';
  r := app.fn_programar_con_labs_alterados(pg_temp.k('a'), 'urgencia', null, '00000000-0000-0000-0000-00000096c0c0');
  assert r ->> 'estado' = 'listo_para_programar' and not (r ->> 'repetido')::boolean and not (r ->> 'sin_protocolo')::boolean, r::text;
  r2 := app.fn_programar_con_labs_alterados(pg_temp.k('a'), 'urgencia', null, '00000000-0000-0000-0000-00000096c0c0');
  assert (r2 ->> 'repetido')::boolean and r2 ->> 'excepcion_id' = r ->> 'excepcion_id', 'idempotente';
  assert pg_temp.error_de(format($q$select app.fn_programar_con_labs_alterados(%L, 'urgencia')$q$, pg_temp.k('a'))) like '22023:%marcado%';
  select * into x from public.labs_alterados_excepciones where id = (r ->> 'excepcion_id')::uuid;
  assert x.puesta_por = '00000000-0000-0000-0000-0000000960c3' and x.motivo = 'urgencia'
     and x.valores @> '[{"clave": "hb_baja", "valor": 9.5}, {"clave": "glucosa_alta", "valor": 210}]', 'queda con el valor';
  j := pg_temp.juicio('a');
  assert (j ->> 'listo')::boolean and pg_temp.claves(j) = '{}', j::text;
  assert j -> 'sin_protocolo_completo' is null, 'con el protocolo completo no pone la marca de 0641';
  assert j #>> '{labs_alterados,motivo_texto}' = 'Urgencia' and j #>> '{labs_alterados,por}' = 'Dra. Base Prueba'
     and (j #>> '{labs_alterados,puede_deshacer}')::boolean
     and j #> '{labs_alterados,registrado}' @> '[{"clave": "hb_baja", "valor": 9.5, "texto": "Corregir Hb 9.5, menor de 10"}]'
     and pg_temp.claves(j -> 'labs_alterados', 'valores') = '{hb_baja,glucosa_alta}', j::text;
  assert pg_temp.programar('a') = 'listo';
  -- Lo que ve Quirófano (la base no lo desmarca: el valor sigue alterado).
  assert app.labs_alterados_de(pg_temp.k('a')) #> '{motivos}' = '[{"clave": "hb_baja", "texto": "Corregir Hb 9.5, menor de 10"}, {"clave": "glucosa_alta", "texto": "Glucosa 210 mg/dL, mayor de 190"}]'::jsonb
     and (app.labs_alterados_de(pg_temp.k('a')) ->> 'alterado')::boolean
     and app.labs_alterados_de(pg_temp.k('a')) ->> 'desde' is not null;
  -- La censo_fila no trae el letrero si no está programado.
  assert (select app.censo_fila(e) -> 'labs_alterados' = 'null'::jsonb from public.estancias e where e.id = pg_temp.k('a'));
end $$;

-- ── 4. La excepción termina sola cuando ya nada de lo que cubría sigue grave ──
do $$
declare j jsonb;
begin
  perform pg_temp.lab(pg_temp.k('a'), hb => 10);
  assert exists (select from public.labs_alterados_excepciones where estancia_id = pg_temp.k('a') and terminada_en is null),
    'la glucosa sigue alta: sigue vigente';
  perform pg_temp.lab(pg_temp.k('a'), glu => 150);
  assert (select terminada_nota = 'Se corrigieron los laboratorios' from public.labs_alterados_excepciones
           where estancia_id = pg_temp.k('a'));
  j := pg_temp.juicio('a');
  assert (j ->> 'listo')::boolean and j -> 'labs_alterados' is null, j::text;
  -- Vuelve a salir: detiene otra vez.
  perform pg_temp.lab(pg_temp.k('a'), hb => 6);
  assert (pg_temp.est('a')).estado = 'recien_ingresado';
end $$;

-- ── 5. Con protocolo incompleto: la misma decisión pone las dos marcas ────────
do $$
declare r jsonb; j jsonb;
begin
  -- Le falta el ECG otra vez.
  perform app.fn_crear_pendiente(pg_temp.k('a'), 'ecg');
  r := app.fn_programar_con_labs_alterados(pg_temp.k('a'), 'otro', 'Lo pide el jefe de cirugía', gen_random_uuid());
  assert (r ->> 'sin_protocolo')::boolean and r ->> 'estado' = 'listo_para_programar', r::text;
  j := pg_temp.juicio('a');
  assert j #>> '{sin_protocolo_completo,motivo}' = 'otro' and j #>> '{labs_alterados,nota}' = 'Lo pide el jefe de cirugía', j::text;
  assert pg_temp.claves(j) = '{}' and pg_temp.programar('a') = 'listo', 'listo para programar por excepción: ' || j::text;
  -- Una clave grave nueva (glucosa) no la cubre la de la Hb.
  perform pg_temp.lab(pg_temp.k('a'), glu => 300);
  assert pg_temp.claves(pg_temp.juicio('a')) = '{glucosa_alta}', pg_temp.juicio('a')::text;
  assert pg_temp.programar('a') = 'le_falta';
end $$;

-- ── 6. El jefe deshace (aunque no la puso) y vuelve a decidir ───────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000960f1');
do $$
declare r jsonb; x uuid;
begin
  x := (select id from public.labs_alterados_excepciones where estancia_id = pg_temp.k('a') and terminada_en is null and deshecha_en is null);
  r := app.fn_deshacer_labs_alterados(x);
  assert not (r ->> 'repetido')::boolean;
  assert (app.fn_deshacer_labs_alterados(x) ->> 'repetido')::boolean;
  assert pg_temp.claves(pg_temp.juicio('a')) = '{hb_baja,glucosa_alta}', pg_temp.juicio('a')::text;
  r := app.fn_programar_con_labs_alterados(pg_temp.k('a'), 'indicacion', null, gen_random_uuid());
  assert not (r ->> 'sin_protocolo')::boolean, 'la marca de 0641 ya estaba';
  assert pg_temp.claves(pg_temp.juicio('a')) = '{}' and pg_temp.programar('a') = 'listo';
  assert (select count(*) from public.labs_alterados_excepciones where estancia_id = pg_temp.k('a')) = 3;
end $$;

-- ── 7. Cortes distintos por servicio dan resultados distintos ─────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000960d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000960c9');
do $$
declare j jsonb;
begin
  assert (pg_temp.est('b')).estado = 'listo_para_programar';
  -- En A, 9.5 y 210 detienen; en B (cortes 9, 7 y 250) no.
  perform pg_temp.lab(pg_temp.k('b'), hb => 9.5, glu => 210);
  j := pg_temp.juicio('b');
  assert (pg_temp.est('b')).estado = 'listo_para_programar' and pg_temp.claves(j) = '{}', j::text;
  assert not (app.labs_alterados_de(pg_temp.k('b')) ->> 'alterado')::boolean;
  perform pg_temp.lab(pg_temp.k('b'), hb => 8.9, glu => 251);
  j := pg_temp.juicio('b');
  assert (pg_temp.est('b')).estado = 'recien_ingresado'
     and j -> 'motivos' @> '[{"clave": "hb_baja", "texto": "Corregir Hb 8.9, menor de 9"}, {"clave": "glucosa_alta", "texto": "Glucosa 251 mg/dL, mayor de 250"}]', j::text;
end $$;

-- ── 8. La vecina no ve ni toca nada ────────────────────────────────────────────
do $$
begin
  assert (select count(*) from public.labs_alterados_excepciones) = 0, 'no ve las de A';
  assert app.labs_alterados_de(pg_temp.k('a')) = '{"alterado": false, "motivos": [], "desde": null}'::jsonb,
    'de otra unidad no devuelve nada';
  assert pg_temp.error_de(format($q$select app.fn_programar_con_labs_alterados(%L, 'urgencia')$q$, pg_temp.k('a'))) like '42501:%';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000960d8');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000960c8');
do $$
declare x uuid;
begin
  assert pg_temp.error_de(format($q$select app.fn_programar_con_labs_alterados(%L, 'urgencia')$q$, pg_temp.k('a'))) like '42501:%',
    'el médico de base vecino tampoco';
  reset role;
  x := (select id from public.labs_alterados_excepciones where estancia_id = pg_temp.k('a') and terminada_en is null and deshecha_en is null);
  set local role authenticated;
  assert pg_temp.error_de(format($q$select app.fn_deshacer_labs_alterados(%L)$q$, x)) like '42501:%';
  -- Lo suyo sí.
  assert (app.fn_programar_con_labs_alterados(pg_temp.k('b'), 'sin_especialista', null, gen_random_uuid()) ->> 'estado')
         = 'listo_para_programar';
end $$;
reset role;
do $$
begin
  assert (select count(*) from public.labs_alterados_excepciones where servicio_id = '00000000-0000-0000-0000-0000000960b1'
            and deshecha_en is null and terminada_en is null) = 1, 'nada de A cambió';
  assert (select estado from public.estancias where id = pg_temp.k('a')) = 'listo_para_programar';
end $$;

-- ── 9. El ya programado no se desprograma; su renglón trae el letrero ──────────
-- Como lo deja Quirófano al programarlo (fuera de esta rama).
update public.estancias set estado = 'programado', estado_manual = false where id = pg_temp.k('b');
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000960d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000960c9');
do $$
begin
  perform pg_temp.lab(pg_temp.k('b'), hb => 5);
  assert (pg_temp.est('b')).estado = 'programado', 'Programado es un hecho';
  assert (select app.censo_fila(e) #> '{labs_alterados,motivos}' @> '[{"clave": "hb_baja", "texto": "Corregir Hb 5, menor de 9 · anemia severa"}]'
                 and (app.censo_fila(e) #>> '{labs_alterados,alterado}')::boolean
            from public.estancias e where e.id = pg_temp.k('b'));
end $$;

rollback;
