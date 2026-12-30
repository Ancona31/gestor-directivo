-- Pruebas de 0711: la glucosa en tres bandas (Ángel, 9 dic). De fábrica 60–125 normal, alerta
-- hasta 190, rojo arriba (no operable) y abajo de 60 (hipoglucemia); un solo corte arriba para el
-- rojo y el «no operable»; el jefe no puede desalinear el normal y el corte; los datos viejos de
-- fábrica pasan a los nuevos; el resultado de un pendiente marca la alerta; el semáforo solo se
-- pone en rojo arriba de 190. Dos unidades: la vecina no ve ni cambia nada.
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
-- La glucosa de una batería como la ve el resultado de un pendiente (0630/0711).
create or replace function pg_temp.resultado_glucosa(bateria uuid) returns jsonb
language sql as $$
  select v from public.baterias_laboratorio b,
                jsonb_array_elements(app.bateria_resultado_json(b) -> 'valores') v
   where b.id = bateria and v ->> 'clave' = 'glucosa'
$$;
create or replace function pg_temp.capturar_glucosa(estancia uuid, valor numeric, hace interval) returns uuid
language sql as $$
  select (app.fn_capturar_bateria(estancia, now() - hace, gen_random_uuid(),
            jsonb_build_object('glucosa', valor)) ->> 'bateria_id')::uuid
$$;
create or replace function pg_temp.motivos(n text) returns jsonb
language sql as $$
  select coalesce(jsonb_agg(m ->> 'clave'), '[]'::jsonb)
    from jsonb_array_elements(app.censo_del_dia() -> 'pacientes') f,
         jsonb_array_elements(f #> '{semaforo,motivos}') m
   where f ->> 'estancia_id' = pg_temp.k(n)::text
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- Unidad A (…a1/b1, y un segundo servicio b3 para la regla de los datos): jefe (e1, auth f1),
-- residente (c1, auth d1). Unidad B (…a2/b2): jefe vecino (e2, auth f2), residente vecino (c9, d9).
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000711a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000711a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000711b1', '00000000-0000-0000-0000-0000000711a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000711b3', '00000000-0000-0000-0000-0000000711a1', 'Traumatología A', 'trauma'),
  ('00000000-0000-0000-0000-0000000711b2', '00000000-0000-0000-0000-0000000711a2', 'Ortopedia B', 'ortopedia');
-- Lo que dejó 0710 (antes de 0711): A con el de fábrica viejo GUARDADO; A3 con un normal que ya no
-- cabe debajo del corte nuevo; B personalizado y alineado.
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000711b1', '00000000-0000-0000-0000-0000000711a1', 10,
   '{"censo": {"glucosa_no_operable": 200}, "labs": {"rangos": {"glucosa": {"min": 100, "max": 180}, "creatinina": {"min": 0.6, "max": 1.2}}}}'),
  ('00000000-0000-0000-0000-0000000711b3', '00000000-0000-0000-0000-0000000711a1', 10,
   '{"censo": {"glucosa_no_operable": 200}, "labs": {"rangos": {"glucosa": {"min": 70, "max": 195}}}}'),
  ('00000000-0000-0000-0000-0000000711b2', '00000000-0000-0000-0000-0000000711a2', 10,
   '{"censo": {"glucosa_no_operable": 250}, "labs": {"rangos": {"glucosa": {"min": 70, "max": 140}}}}');
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000711f' || n)::uuid, false from unnest(array[1, 2]) n;
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000711d' || n)::uuid, true from unnest(array[1, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000711e1', '00000000-0000-0000-0000-0000000711a1',
   '00000000-0000-0000-0000-0000000711b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000711f1'),
  ('00000000-0000-0000-0000-0000000711e2', '00000000-0000-0000-0000-0000000711a2',
   '00000000-0000-0000-0000-0000000711b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000711f2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000711c1', '00000000-0000-0000-0000-0000000711a1', '00000000-0000-0000-0000-0000000711b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000711c9', '00000000-0000-0000-0000-0000000711a2', '00000000-0000-0000-0000-0000000711b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000711c%';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000711b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000711b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000711d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000711d9', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

-- ── 0. Permisos y fábrica ──────────────────────────────────────────────────────
do $$
begin
  assert has_function_privilege('authenticated', 'app.glucosa_normal(uuid)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.glucosa_normal(uuid)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.glucosa_de_fabrica_al_dia()', 'EXECUTE'),
    'la regla de los datos es interna';
  assert app.censo_valores_de_fabrica() ->> 'glucosa_no_operable' = '190', 'no operable: 190';
  assert app.labs_de_fabrica() #> '{rangos,glucosa}' = '{"min": 60, "max": 125}'::jsonb, 'normal 60–125';
end $$;

-- ── 1. Los datos viejos de fábrica pasan a los nuevos (servicio por servicio) ──
do $$
declare
  n int := app.glucosa_de_fabrica_al_dia();
  b jsonb;
begin
  assert n >= 4, 'A (corte y rango), A3 (corte y rango desalineado): ' || n;
  select banderas into b from public.configuracion_servicio where servicio_id = '00000000-0000-0000-0000-0000000711b1';
  assert b #> '{censo,glucosa_no_operable}' is null and b #> '{labs,rangos,glucosa}' is null, b::text;
  assert b #> '{labs,rangos,creatinina}' = '{"min": 0.6, "max": 1.2}'::jsonb, 'lo demás no se toca';
  select banderas into b from public.configuracion_servicio where servicio_id = '00000000-0000-0000-0000-0000000711b3';
  assert b #> '{labs,rangos,glucosa}' is null, 'un normal que pasa del corte nuevo vuelve a fábrica: ' || b::text;
  select banderas into b from public.configuracion_servicio where servicio_id = '00000000-0000-0000-0000-0000000711b2';
  assert b #>> '{censo,glucosa_no_operable}' = '250' and b #> '{labs,rangos,glucosa}' = '{"min": 70, "max": 140}'::jsonb,
    'lo personalizado y alineado se queda: ' || b::text;
  assert app.glucosa_de_fabrica_al_dia() = 0, 'una segunda corrida no cambia nada';
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000711d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000711c9');
select pg_temp.guardar('v', pg_temp.ingresar('Vecino Glucosa', '7110000009'));
select pg_temp.como('00000000-0000-0000-0000-0000000711d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000711c1');
select pg_temp.guardar('a', pg_temp.ingresar('Glucosa A', '7110000001'));

-- ── 2. Lo que leen el censo y la gráfica: el mismo normal y el mismo corte ─────
do $$
declare
  c jsonb := app.config_censo(app.servicio_id());
  l jsonb := app.config_labs_de_sesion();
begin
  assert c ->> 'glucosa_no_operable' = '190' and c ->> 'glucosa_normal_min' = '60' and c ->> 'glucosa_normal_max' = '125',
    'el censo: ' || c::text;
  assert l #> '{rangos,glucosa}' = '{"min": 60, "max": 125}'::jsonb and l #>> '{cortes,glucosa_no_operable}' = '190',
    'la gráfica: ' || l::text;
  assert l #> '{fabrica,rangos,glucosa}' = '{"min": 60, "max": 125}'::jsonb and l #>> '{fabrica,cortes,glucosa_no_operable}' = '190';
  -- El normal no se escribe en banderas.censo: ni a mano cuenta.
  assert app.censo_del_dia() #>> '{config_labs,rangos,glucosa,max}' = '125';
end $$;

-- ── 3. El resultado de un pendiente y el semáforo: bordes ────────────────────────
do $$
declare
  v numeric;
  r jsonb;
begin
  foreach v in array array[59, 60, 86, 125, 126, 150, 190, 191, 195] loop
    r := pg_temp.resultado_glucosa(pg_temp.capturar_glucosa(pg_temp.k('a'), v, interval '3 days'));
    assert (r ->> 'fuera')::boolean = (v < 60 or v > 190), format('%s fuera: %s', v, r);
    assert (r ->> 'alerta')::boolean = (v > 125 and v <= 190), format('%s alerta: %s', v, r);
  end loop;
  -- El semáforo con la glucosa vigente (la más reciente): solo arriba de 190 es «no operable».
  perform pg_temp.capturar_glucosa(pg_temp.k('a'), 190, interval '2 days');
  assert not pg_temp.motivos('a') ? 'glucosa_alta', '190 es alerta, no rojo: ' || pg_temp.motivos('a');
  perform pg_temp.capturar_glucosa(pg_temp.k('a'), 59, interval '1 day');
  assert not pg_temp.motivos('a') ? 'glucosa_alta', 'la hipoglucemia no toca el semáforo';
  perform pg_temp.capturar_glucosa(pg_temp.k('a'), 191, interval '1 hour');
  assert pg_temp.motivos('a') ? 'glucosa_alta', '191: no operable: ' || pg_temp.motivos('a');
  assert exists (select from jsonb_array_elements(app.censo_del_dia() -> 'pacientes') f,
                             jsonb_array_elements(f #> '{semaforo,motivos}') m
                  where f ->> 'estancia_id' = pg_temp.k('a')::text and m ->> 'texto' = 'Glucosa 191 mg/dL, mayor de 190'); -- 0960: con su número
  -- La alerta no genera pendientes; solo la grave (191) deja uno para corregirla (p3, 0975).
  -- La de 191 de hace 3 días se retiró al llegar la de 190; queda abierta solo la vigente.
  assert (select count(*) from public.pendientes where estancia_id = pg_temp.k('a') and descripcion ilike '%glucosa%'
            and estado = 'abierto') = 1;
  assert (select descripcion from public.pendientes where estancia_id = pg_temp.k('a') and descripcion ilike '%glucosa%'
            and estado = 'abierto') = 'Corregir glucosa 191 mg/dL, mayor de 190';
  assert not exists (select from public.pendientes where estancia_id = pg_temp.k('a') and descripcion ilike '%glucosa%'
                        and descripcion not like 'Corregir glucosa 19%');
end $$;

-- ── 4. La vecina no ve ni cambia nada ──────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000711d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000711c9');
do $$
declare
  c jsonb;
begin
  -- Su configuración es la suya (250; 70–140), no la de A.
  c := app.config_censo(app.servicio_id());
  assert c ->> 'glucosa_no_operable' = '250' and c ->> 'glucosa_normal_min' = '70' and c ->> 'glucosa_normal_max' = '140', c::text;
  -- La de A no la ve (la RLS la oculta: le salen los de fábrica).
  assert app.glucosa_normal('00000000-0000-0000-0000-0000000711b1') = '{"min": 60, "max": 125}'::jsonb;
  assert pg_temp.error_de(format($q$select app.fn_capturar_bateria(%L, now(), gen_random_uuid(), '{"glucosa": 150}')$q$,
                                 pg_temp.k('a'))) like 'P0002:%', 'ni captura en la otra unidad';
  assert pg_temp.error_de($q$select app.fn_configurar_rango_lab('glucosa', 70, 120)$q$) like '42501:%',
    'un residente no cambia la glucosa';
  assert pg_temp.error_de($q$select app.fn_configurar_corte_lab('glucosa_no_operable', 180)$q$) like '42501:%';
end $$;

-- ── 5. El jefe de A ajusta, sin poder desalinear; B no cambia ───────────────────
reset role;
select set_config('request.jwt.claim.sub', '', true);
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000711f1');
do $$
declare
  c jsonb;
begin
  assert pg_temp.error_de($q$select app.fn_configurar_rango_lab('glucosa', 70, null)$q$) like '22023:%mínimo%máximo%',
    'la glucosa lleva mínimo y máximo';
  assert pg_temp.error_de($q$select app.fn_configurar_rango_lab('glucosa', null, 120)$q$) like '22023:%';
  assert pg_temp.error_de($q$select app.fn_configurar_rango_lab('glucosa', 70, 190)$q$) like '22023:%debajo del corte%',
    'el máximo no llega al corte de no operable';
  c := app.fn_configurar_rango_lab('glucosa', 70, 140);
  assert c #> '{rangos,glucosa}' = '{"min": 70, "max": 140}'::jsonb;
  assert app.config_censo(app.servicio_id()) ->> 'glucosa_normal_max' = '140', 'el censo ve el mismo normal';
  assert pg_temp.error_de($q$select app.fn_configurar_corte_lab('glucosa_no_operable', 140)$q$)
    like '22023:%arriba del normal%', 'el corte no baja al normal';
  c := app.fn_configurar_corte_lab('glucosa_no_operable', 180);
  assert c #>> '{cortes,glucosa_no_operable}' = '180' and app.config_censo(app.servicio_id()) ->> 'glucosa_no_operable' = '180',
    'un solo número para la gráfica y el censo';
  -- Con 180, la glucosa 185 es roja y no operable; 175, alerta.
  assert (pg_temp.resultado_glucosa(pg_temp.capturar_glucosa(pg_temp.k('a'), 185, interval '30 minutes')) ->> 'fuera')::boolean;
  assert (pg_temp.resultado_glucosa(pg_temp.capturar_glucosa(pg_temp.k('a'), 175, interval '20 minutes')) ->> 'alerta')::boolean;
  -- «Restaurar valores de fábrica»: los nuevos.
  c := app.fn_restaurar_rangos_lab();
  assert c #> '{rangos,glucosa}' = '{"min": 60, "max": 125}'::jsonb and c #>> '{cortes,glucosa_no_operable}' = '190', c::text;
  assert app.config_censo(app.servicio_id()) ->> 'glucosa_no_operable' = '190';
end $$;

select pg_temp.como('00000000-0000-0000-0000-0000000711f2');
do $$
declare
  c jsonb := app.config_labs_de_sesion();
begin
  assert c #> '{rangos,glucosa}' = '{"min": 70, "max": 140}'::jsonb and c #>> '{cortes,glucosa_no_operable}' = '250',
    'lo de A no toca a B: ' || c::text;
end $$;

rollback;
