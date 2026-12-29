-- Pruebas de 0710: los cinco laboratorios nuevos en la batería (sin efectos), los «otros»
-- reconocidos, los rangos y cortes del servicio (solo el jefe, solo los suyos), los 5 del pase, el
-- histórico y labs_ultimos. Dos unidades: la vecina no ve nada y sus rangos no tocan a la otra.
-- Independiente de la hora: todo es relativo a now().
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
-- Unidad A (…a1/b1): jefe (e1, auth f1), residente (c1, auth d1).
-- Unidad B (…a2/b2): jefe vecino (e2, auth f2), residente vecino (c9, auth d9).
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000710a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000710a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000710b1', '00000000-0000-0000-0000-0000000710a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000710b2', '00000000-0000-0000-0000-0000000710a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 10, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000000710b%';
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000710f' || n)::uuid, false from unnest(array[1, 2]) n;
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000710d' || n)::uuid, true from unnest(array[1, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000710e1', '00000000-0000-0000-0000-0000000710a1',
   '00000000-0000-0000-0000-0000000710b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000710f1'),
  ('00000000-0000-0000-0000-0000000710e2', '00000000-0000-0000-0000-0000000710a2',
   '00000000-0000-0000-0000-0000000710b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000710f2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000710c1', '00000000-0000-0000-0000-0000000710a1', '00000000-0000-0000-0000-0000000710b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000710c9', '00000000-0000-0000-0000-0000000710a2', '00000000-0000-0000-0000-0000000710b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000710c%';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000710b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000710b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000710d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000710d9', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

-- ── 0. Permisos y funciones puras ──────────────────────────────────────────────
do $$
begin
  assert has_function_privilege('authenticated', 'app.historico_laboratorios(uuid)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.config_labs_de_sesion()', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fn_configurar_rango_lab(text, numeric, numeric)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.historico_laboratorios(uuid)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.labs_exigir_jefe()', 'EXECUTE');
  assert not has_function_privilege('authenticated',
    'app.censo_capturar_ampliados(public.estancias, public.baterias_laboratorio, jsonb)', 'EXECUTE');
  -- Nombres reconocidos (espejo de src/lib/dominio/historico-labs.ts).
  assert app.lab_clave_de_nombre('PCR') = 'pcr';
  assert app.lab_clave_de_nombre(' Proteína  C reactiva ') = 'pcr';
  assert app.lab_clave_de_nombre('PCR ultrasensible') is null, 'la ultrasensible es otro estudio';
  assert app.lab_clave_de_nombre('procalcitonina') = 'procalcitonina';
  assert app.lab_clave_de_nombre('Creatinina sérica') = 'creatinina';
  assert app.lab_clave_de_nombre('TTPa') = 'ttpa' and app.lab_clave_de_nombre('TTP') = 'ttpa';
  assert app.lab_clave_de_nombre('INR') = 'inr';
  assert app.lab_clave_de_nombre('NT-proBNP') is null;
  assert app.lab_unidad_de('pcr', 'mg/dl') = 'mg/dL' and app.lab_unidad_de('pcr', 'MG/L') = 'mg/L';
  assert app.lab_unidad_de('pcr', null) is null, 'PCR sin unidad: no se sabe';
  assert app.lab_unidad_de('creatinina', '') = 'mg/dL' and app.lab_unidad_de('creatinina', 'µmol/L') is null;
  assert app.lab_unidad_de('procalcitonina', 'ng/mL') = 'ng/mL';
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000710d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000710c9');
select pg_temp.guardar('v', pg_temp.ingresar('Vecino Labs', '7100000009'));
select pg_temp.como('00000000-0000-0000-0000-0000000710d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000710c1');
select pg_temp.guardar('a', pg_temp.ingresar('Labs A', '7100000001'));

-- ── 1. De fábrica ──────────────────────────────────────────────────────────────
do $$
declare
  c jsonb := app.config_labs_de_sesion();
begin
  assert c #>> '{rangos,hb,min}' = '10' and c #> '{rangos,hb,max}' = 'null'::jsonb, 'Hb: 10 o más: ' || c::text;
  assert c #>> '{rangos,glucosa,min}' = '60' and c #>> '{rangos,glucosa,max}' = '125', 'glucosa 60–125 (0711)';
  assert c #>> '{rangos,pcr,max}' = '5' and c ->> 'pcr_unidad' = 'mg/L', 'PCR < 5 mg/L';
  assert c #>> '{rangos,tsh,min}' = '0.4' and c #>> '{rangos,tsh,max}' = '4.5', 'TSH de sus cortes';
  assert c #>> '{rangos,creatinina,max}' = '1.3';
  assert c #>> '{cortes,procalcitonina_sepsis}' = '2';
  assert c -> 'pase' = '["hb", "tp", "plaquetas", "glucosa", "creatinina"]'::jsonb, 'pase de fábrica';
end $$;

-- ── 2. Captura: los nuevos van en su renglón, con la unidad de la PCR ───────────
do $$
declare
  r jsonb;
  n int;
  v_vers int;
begin
  r := app.fn_capturar_bateria(pg_temp.k('a'), now() - interval '2 days', gen_random_uuid(),
         '{"hb": 9.5, "glucosa": 150, "inr": 1.1, "ttpa_seg": 31, "creatinina": 1.4, "pcr": 112, "procalcitonina": 0.18}');
  perform pg_temp.guardar('b1', (r ->> 'bateria_id')::uuid);
  select count(*) into n from public.laboratorios where bateria_id = pg_temp.k('b1');
  assert n = 2, 'dos renglones: los de siempre y los nuevos';
  assert (select pcr_unidad from public.laboratorios where bateria_id = pg_temp.k('b1') and pcr is not null) = 'mg/L';
  assert (select hb from public.laboratorios where bateria_id = pg_temp.k('b1') and inr is not null) is null,
    'los nuevos no llevan los de siempre';
  -- Solo nuevos: guarda, sin cerrar pendientes ni tocar el semáforo.
  perform app.fn_crear_pendiente(pg_temp.k('a'), 'actualizar_labs');
  r := app.fn_capturar_bateria(pg_temp.k('a'), now() - interval '1 day', gen_random_uuid(), '{"creatinina": 1.1, "pcr": 61}');
  perform pg_temp.guardar('b2', (r ->> 'bateria_id')::uuid);
  assert r ->> 'laboratorio_id' is not null;
  assert exists (select from public.pendientes where estancia_id = pg_temp.k('a') and tipo = 'actualizar_labs'
                  and estado = 'abierto'), 'la creatinina sola no cierra «Actualizar laboratorios»';
  assert pg_temp.error_de(format($q$select app.fn_capturar_bateria(%L, now(), gen_random_uuid(), '{"leucocitos": 9}')$q$,
                                 pg_temp.k('a'))) like '22023:%', 'clave desconocida';
  assert pg_temp.error_de(format($q$select app.fn_capturar_bateria(%L, now(), gen_random_uuid(), '{}',
                                   '[{"nombre": "PCR", "valor": "12", "unidad": "mg/L"}]')$q$,
                                 pg_temp.k('a'))) like '22023:%ya tiene su renglón%', 'PCR nueva como otro: no';
  assert pg_temp.error_de(format($q$select app.fn_agregar_laboratorio(%L, 'Creatinina', '1.2', 'mg/dL', now(), gen_random_uuid())$q$,
                                 pg_temp.k('a'))) like '22023:%', 'tampoco suelta';
  -- Un resultado que no es número sí se queda como «otro» (el renglón es numérico).
  r := app.fn_capturar_bateria(pg_temp.k('a'), now() - interval '3 days', gen_random_uuid(), '{}',
         '[{"nombre": "Procalcitonina", "valor": "< 0.05", "unidad": "ng/mL"}]');
  assert jsonb_array_length(r -> 'otros') = 1, 'procalcitonina «< 0.05» como otro';
end $$;

-- Lo capturado antes de 0710 como «otro» (se siembra directo, como lo dejó la versión anterior).
reset role;
insert into public.laboratorios_personalizados (unidad_id, servicio_id, estancia_id, nombre, valor, unidad, tomado_en)
select e.unidad_id, e.servicio_id, e.id, x.nombre, x.valor, x.unidad, now() - x.hace
  from public.estancias e,
       (values ('Proteína C reactiva', '9.8', 'mg/dL', interval '3 days'), ('PCT', '1.9', 'ng/mL', interval '3 days'),
               ('PCR', '15', null, interval '4 days'), ('Albúmina', '3.1', 'g/dL', interval '3 days')) x (nombre, valor, unidad, hace)
 where e.id = (select id from k where nombre = 'a');
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000710d1');

-- ── 3. Lecturas ────────────────────────────────────────────────────────────────
do $$
declare
  h jsonb := app.historico_laboratorios(pg_temp.k('a'));
  u jsonb := app.labs_ultimos(pg_temp.k('a'));
begin
  assert jsonb_array_length(h -> 'fijos') = 3, 'tres renglones de laboratorios: ' || (h -> 'fijos')::text;
  assert jsonb_array_length(h -> 'otros') = 5, 'con la procalcitonina «< 0.05»';
  assert (select o ->> 'clave' from jsonb_array_elements(h -> 'otros') o where o ->> 'nombre' = 'PCT') = 'procalcitonina';
  assert (select o ->> 'unidad_normal' from jsonb_array_elements(h -> 'otros') o where o ->> 'nombre' = 'PCR') is null,
    'PCR sin unidad: solo en la tabla';
  assert h -> 'config' ->> 'pcr_unidad' = 'mg/L';
  -- La PCR más reciente (61 mg/L, ayer) y la anterior: el «otro» de hace 3 días en mg/dL.
  assert (u #>> '{pcr,0,valor}')::numeric = 61 and u #>> '{pcr,0,unidad}' = 'mg/L', u::text;
  assert (u #>> '{pcr,1,valor}')::numeric = 112, 'antes, la de hace 2 días: ' || (u -> 'pcr')::text;
  assert (u #>> '{procalcitonina,0,valor}')::numeric = 0.18 and (u #>> '{procalcitonina,1,valor}')::numeric = 1.9
     and (u #>> '{procalcitonina,1,otro}')::boolean, 'el «otro» reconocido cuenta: ' || (u -> 'procalcitonina')::text;
  assert (u #>> '{hb,0,valor}')::numeric = 9.5 and u #> '{hb,1}' is null, 'una sola Hb';
  assert u -> 'albumina' is null;
  -- En el renglón del censo.
  assert (select f -> 'labs_ultimos' #>> '{creatinina,0,valor}' from app.censo_filas(array[pg_temp.k('a')]) x (i, f))::numeric = 1.1;
  -- En la lista de baterías de la ficha (app.baterias_de), con la unidad de la PCR.
  assert not (select (b #>> '{fijos,pcr,vigente}')::boolean
                from jsonb_array_elements(app.baterias_de(pg_temp.k('a'))) b where b ->> 'id' = pg_temp.k('b1')::text),
    'la PCR de antier ya no es la vigente';
  assert (select (b #>> '{fijos,pcr,valor}')::numeric = 61 and b #>> '{fijos,pcr,unidad}' = 'mg/L'
                 and (b #>> '{fijos,pcr,vigente}')::boolean
            from jsonb_array_elements(app.baterias_de(pg_temp.k('a'))) b where b ->> 'id' = pg_temp.k('b2')::text),
    'la batería lleva la PCR: ' || app.baterias_de(pg_temp.k('a'))::text;
  -- El censo trae la configuración de laboratorios.
  assert app.censo_del_dia() #>> '{config_labs,pcr_unidad}' = 'mg/L';
end $$;

-- Anular el renglón nuevo no toca los de siempre (y al revés).
do $$
declare
  l uuid := (select id from public.laboratorios where bateria_id = pg_temp.k('b1') and inr is not null);
begin
  perform app.fn_anular_laboratorio(l, 'Captura equivocada');
  assert (app.labs_ultimos(pg_temp.k('a')) #>> '{inr,0}') is null, 'el INR anulado ya no cuenta';
  assert (app.labs_ultimos(pg_temp.k('a')) #>> '{hb,0,valor}')::numeric = 9.5, 'la Hb de la misma toma sigue';
  assert (select count(*) from jsonb_array_elements(app.historico_laboratorios(pg_temp.k('a')) -> 'fijos') x
           where x ->> 'anulado_en' is not null) = 1, 'el histórico trae lo anulado';
end $$;

-- ── 4. La vecina no ve nada ────────────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000710d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000710c9');
do $$
begin
  assert app.historico_laboratorios(pg_temp.k('a')) is null, 'el histórico ajeno no se ve';
  assert app.labs_ultimos(pg_temp.k('a')) = '{}'::jsonb, 'ni sus últimos';
  assert pg_temp.error_de(format($q$select app.fn_capturar_bateria(%L, now(), gen_random_uuid(), '{"pcr": 3}')$q$,
                                 pg_temp.k('a'))) like 'P0002:%', 'ni captura en la otra unidad';
  assert pg_temp.error_de($q$select app.fn_configurar_rango_lab('glucosa', 70, 140)$q$) like '42501:%',
    'un residente no cambia rangos';
end $$;

-- ── 5. El jefe de A ajusta; los de B no cambian ────────────────────────────────
reset role;
select set_config('request.jwt.claim.sub', '', true);
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000710f1');
do $$
declare
  c jsonb;
begin
  c := app.fn_configurar_rango_lab('glucosa', 70, 140);
  assert c #>> '{rangos,glucosa,max}' = '140';
  assert pg_temp.error_de($q$select app.fn_configurar_rango_lab('glucosa', 200, 100)$q$) like '22023:%', 'min < max';
  assert pg_temp.error_de($q$select app.fn_configurar_rango_lab('hb', 10, null)$q$) like '22023:%', 'la Hb por sus cortes';
  c := app.fn_configurar_corte_lab('hb_baja', 11);
  assert c #>> '{rangos,hb,min}' = '11' and c #>> '{cortes,hb_baja}' = '11', 'la banda de la Hb sigue al corte';
  assert (app.config_censo('00000000-0000-0000-0000-0000000710b1') ->> 'hb_baja') = '11', 'el censo usa el mismo';
  assert pg_temp.error_de($q$select app.fn_configurar_corte_lab('hb_transfusion', 11.5)$q$) like '22023:%',
    'la transfusión debajo de la Hb baja';
  c := app.fn_configurar_corte_lab('glucosa_no_operable', 250);
  assert (app.config_censo('00000000-0000-0000-0000-0000000710b1') ->> 'glucosa_no_operable') = '250';
  c := app.fn_configurar_rango_lab('pcr', null, 8);
  assert c #>> '{rangos,pcr,max}' = '8';
  c := app.fn_configurar_unidad_pcr('mg/dL');
  assert c ->> 'pcr_unidad' = 'mg/dL' and c #>> '{rangos,pcr,max}' = '0.5', 'al cambiar la unidad, su rango de fábrica';
  c := app.fn_configurar_labs_del_pase(array['hb', 'pcr', 'plaquetas', 'glucosa', 'creatinina']);
  assert c -> 'pase' = '["hb", "pcr", "plaquetas", "glucosa", "creatinina"]'::jsonb;
  assert pg_temp.error_de($q$select app.fn_configurar_labs_del_pase(array['hb', 'hb', 'tp', 'glucosa', 'pcr'])$q$)
    like '22023:%', 'cinco distintos';
end $$;
-- Lo capturado conserva su unidad: la PCR de A sigue en mg/L.
do $$
begin
  assert (select count(*) from public.laboratorios where estancia_id = pg_temp.k('a') and pcr_unidad = 'mg/L') = 2;
end $$;

select pg_temp.como('00000000-0000-0000-0000-0000000710f2');
do $$
declare
  c jsonb := app.config_labs_de_sesion();
begin
  assert c #>> '{rangos,glucosa,max}' = '125', 'los rangos de A no tocan a B: ' || c::text;
  assert c ->> 'pcr_unidad' = 'mg/L' and c #>> '{rangos,hb,min}' = '10';
  assert c -> 'pase' = '["hb", "tp", "plaquetas", "glucosa", "creatinina"]'::jsonb;
  assert app.historico_laboratorios(pg_temp.k('a')) is null, 'el jefe vecino tampoco ve el histórico';
end $$;

-- ── 6. Restaurar valores de fábrica (A) ────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000710f1');
do $$
declare
  c jsonb := app.fn_restaurar_rangos_lab();
begin
  assert c #>> '{rangos,glucosa,max}' = '125' and c ->> 'pcr_unidad' = 'mg/L' and c #>> '{rangos,pcr,max}' = '5';
  assert c #>> '{cortes,hb_baja}' = '10' and c #>> '{cortes,glucosa_no_operable}' = '190', c::text;
  assert c -> 'pase' = '["hb", "pcr", "plaquetas", "glucosa", "creatinina"]'::jsonb, 'los del pase se quedan';
end $$;

rollback;
