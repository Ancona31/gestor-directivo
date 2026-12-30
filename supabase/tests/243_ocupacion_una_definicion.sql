-- Pruebas de 0243: una sola definición de ocupación en la base (indicadores, hallazgos 7 y 8;
-- cierre de Piso, hallazgo 9). Un paciente en cada situación; las categorías son excluyentes; los dos
-- números (carga real y camas propias); el tablero sigue mostrando lo mismo que antes (fórmula vieja
-- de tablero.ts sobre censo_fila); la corrección del número de app.ocupacion_servicio; el interruptor
-- de «a cargo de otro» en un solo lugar; un instante pasado; y la vecina no ve ni suma nada.
--
-- El resultado de app.ocupacion_servicio de este escenario está entre $fixtura$ … $fixtura$: la
-- prueba de vitest src/lib/dominio/censo/ocupacion.test.ts lo lee de ESTE archivo y comprueba que el
-- tablero, el encabezado del censo y el impreso muestran esas mismas cifras (ata SQL y TypeScript).
begin;
\ir lib/computadora_del_piso.sql
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
create or replace function pg_temp.ingresar(nombre text, nss text, cama text default null,
                                            hace interval default interval '2 hours',
                                            via public.via_ingreso default 'urgencias', detalle text default null)
returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => via, p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura',
    p_cama => cama, p_via_ingreso_detalle => detalle, p_requiere_protocolo => false, p_ingreso_en => now() - hace,
    p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false) ->> 'estancia_id')::uuid
$$;
-- La cuenta que hacía tablero.ts (antes de 0243) sobre las filas del censo.
create or replace function pg_temp.tablero_viejo(servicio uuid) returns jsonb
language sql as $$
  with p as (
    select (j ->> 'cama') as cama, coalesce((j ->> 'cama_ajena')::boolean, j ->> 'via_ingreso' = 'otro_servicio') as ajena,
           (j ->> 'cama_censable')::boolean as censable, coalesce(j -> 'fuera', 'null') <> 'null'::jsonb as fuera
      from (select app.censo_fila(e) as j from public.estancias e
             where e.servicio_id = servicio and e.egreso_en is null) f
  )
  select jsonb_build_object(
    'total', count(*),
    'en_espera', count(*) filter (where cama is null and not ajena and not fuera),
    'en_otro_servicio', count(*) filter (where ajena),
    'en_piso', count(*) filter (where cama is not null and not ajena and censable is distinct from false),
    'prestadas', count(*) filter (where ajena or (cama is not null and censable = false)),
    'fuera_sin_cama', count(*) filter (where fuera and cama is null and not ajena),
    'a_cargo', count(*) - count(*) filter (where fuera and cama is null and not ajena),
    -- app.ocupacion_servicio de 0192: «ocupan» = a cargo − cama ajena − fuera sin cama.
    'ocupan_0192', count(*) filter (where not ajena and not (fuera and cama is null)))
    from p
$$;

insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000243a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000243a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000243b1', '00000000-0000-0000-0000-0000000243a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000243b2', '00000000-0000-0000-0000-0000000243a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000243b1', '00000000-0000-0000-0000-0000000243a1', 10, '{}'),
  ('00000000-0000-0000-0000-0000000243b2', '00000000-0000-0000-0000-0000000243a2', 10, '{}');
-- A: catálogo de 4 camas (manda sobre el parámetro). B: las mismas camas, sin chocar.
insert into public.camas (unidad_id, servicio_id, identificador, orden)
  select u, s, (100 + n)::text, n
    from (values ('00000000-0000-0000-0000-0000000243a1'::uuid, '00000000-0000-0000-0000-0000000243b1'::uuid),
                 ('00000000-0000-0000-0000-0000000243a2', '00000000-0000-0000-0000-0000000243b2')) v (u, s),
         generate_series(1, 4) n;
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000243d' || n)::uuid, true from generate_series(1, 2) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000243c1', '00000000-0000-0000-0000-0000000243a1', '00000000-0000-0000-0000-0000000243b1', 'residente', 'Residente Prueba A'),
  ('00000000-0000-0000-0000-0000000243c2', '00000000-0000-0000-0000-0000000243a2', '00000000-0000-0000-0000-0000000243b2', 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000243c1', '00000000-0000-0000-0000-0000000243a1', '00000000-0000-0000-0000-0000000243b1', null, 'R2'),
  ('00000000-0000-0000-0000-0000000243c2', '00000000-0000-0000-0000-0000000243a2', '00000000-0000-0000-0000-0000000243b2', null, 'R2');
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000243b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000243b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000243d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000243d2', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;

do $$
begin
  assert has_function_privilege('authenticated', 'app.ocupacion_servicio(uuid)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.ocupacion_en(uuid, timestamptz)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.ocupacion_en(uuid, timestamptz)', 'EXECUTE');
  assert app.ocupacion_cuenta_a_cargo_de_otro();
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000243d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000243c1');

-- ── Escenario de A: uno en cada situación ───────────────────────────────────────
do $$
begin
  perform pg_temp.guardar('propia', pg_temp.ingresar('Propia', '2430000001', '101', interval '10 hours'));
  perform pg_temp.guardar('guardada', pg_temp.ingresar('Guardada', '2430000002', '102', interval '8 hours'));
  perform app.fn_sale_de_unidad(pg_temp.k('guardada'), 'HGZ de prueba', 'estudio', p_guarda_cama => true);
  perform pg_temp.guardar('catalogo', pg_temp.ingresar('Catalogo', '2430000003', 'PASILLO3'));
  perform pg_temp.guardar('espera', pg_temp.ingresar('Espera', '2430000004'));
  perform pg_temp.guardar('prestada', pg_temp.ingresar('Prestada', '2430000005', 'MI-5', interval '2 hours',
                                                       'otro_servicio', 'Medicina Interna'));
  perform pg_temp.guardar('conserva', pg_temp.ingresar('Conserva', '2430000006', '104'));
  perform app.fn_a_cargo_otro_servicio(pg_temp.k('conserva'), 'Infarto', 'Cardiología');
  perform pg_temp.guardar('de_otro', pg_temp.ingresar('DeOtro', '2430000008', '103'));
  perform app.fn_pasa_a_otro_servicio(pg_temp.k('de_otro'), 'Medicina Interna', 'Manejo conjunto', false, 'MI-9');
  perform pg_temp.guardar('liberada', pg_temp.ingresar('Liberada', '2430000007', '103'));
  perform app.fn_sale_de_unidad(pg_temp.k('liberada'), 'HGZ de prueba', 'estudio', p_guarda_cama => false);
end $$;

do $$
declare
  s constant uuid := '00000000-0000-0000-0000-0000000243b1';
  o record;
  v jsonb;
  t jsonb := pg_temp.tablero_viejo('00000000-0000-0000-0000-0000000243b1');
begin
  select * into o from app.ocupacion_en(s, 'infinity');
  assert o.en_vivo and o.aproximado = '{}' and o.camas_censables = 4 and o.camas_fuente = 'catalogo', o::text;
  assert (o.pacientes, o.en_cama_propia, o.fuera_cama_guardada, o.fuera_de_catalogo, o.prestadas, o.a_cargo_de_otro,
          o.esperando_cama, o.fuera_cama_liberada, o.a_cargo_de_otro_conserva_cama)
         = (8, 2, 1, 1, 1, 1, 1, 1, 1), o::text;
  -- Los dos números: carga real 7 de 4 (175 %) y camas propias 3 de 4 (75 %).
  assert (o.carga_real, o.carga_real_pct, o.camas_propias_ocupadas, o.camas_propias_pct) = (7, 175, 3, 75), o::text;

  -- El tablero muestra exactamente lo mismo que con su cuenta vieja en TypeScript.
  assert (t ->> 'total')::int = o.pacientes, t::text;
  assert (t ->> 'a_cargo')::int = o.carga_real, t::text;
  assert (t ->> 'en_piso')::int = o.camas_propias_ocupadas, t::text;
  assert (t ->> 'prestadas')::int = o.prestadas + o.a_cargo_de_otro + o.fuera_de_catalogo, t::text;
  assert (t ->> 'en_espera')::int = o.esperando_cama, t::text;
  assert (t ->> 'fuera_sin_cama')::int = o.fuera_cama_liberada, t::text;
  assert (t ->> 'en_otro_servicio')::int = o.prestadas + o.a_cargo_de_otro, t::text;
  -- Corrección (cierre de Piso 9): app.ocupacion_servicio contaba como cama propia al que espera
  -- y a la cama fuera del catálogo (5 de 4); ahora son las camas propias (3 de 4).
  assert (t ->> 'ocupan_0192')::int = 5, t::text;

  select to_jsonb(x) into v from app.ocupacion_servicio(s) x;
  assert v = $fixtura${"estancias_activas": 3, "en_cama_ajena": 2, "camas_censables": 4, "porcentaje": 75.0,
    "en_espera_cama": 1, "camas_fuente": "catalogo", "sobreocupacion": 75, "pacientes": 8, "carga_real": 7,
    "carga_real_pct": 175, "camas_propias_ocupadas": 3, "camas_propias_pct": 75, "en_cama_propia": 2,
    "fuera_cama_guardada": 1, "fuera_de_catalogo": 1, "prestadas": 1, "a_cargo_de_otro": 1,
    "a_cargo_de_otro_conserva_cama": 1, "fuera_sin_cama": 1,
    "en_espera_recuperacion": 0, "en_espera_otro_lugar": 0}$fixtura$::jsonb, v::text;
  -- El censo del día y Hoy en el piso traen esa misma (sin tocarlas: to_jsonb de la función).
  assert (app.censo_del_dia() -> 'ocupacion') = v, 'censo_del_dia';
  assert (app.hoy_en_el_piso() -> 'ocupacion') = v, 'hoy_en_el_piso';

  -- Un instante pasado: hace 5 h solo estaban «propia» y «guardada» (esta aún sin salir: su cama
  -- de hoy la cuenta como propia, marcada aproximada).
  select * into o from app.ocupacion_en(s, now() - interval '5 hours');
  assert not o.en_vivo and o.pacientes = 2 and o.en_cama_propia = 2 and o.fuera_cama_guardada = 0, o::text;
  assert 'en_cama_propia' = any (o.aproximado) and 'camas_censables' = any (o.aproximado), o::text;
  assert o.carga_real = 2;
  -- Antes de todo: nadie.
  select * into o from app.ocupacion_en(s, now() - interval '3 days');
  assert o.pacientes = 0 and o.carga_real = 0 and o.carga_real_pct = 0, o::text;
end $$;

-- ── El interruptor de «a cargo de otro servicio»: un solo lugar ─────────────────
reset role;
create or replace function app.ocupacion_cuenta_a_cargo_de_otro() returns boolean
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$ select false $$;
set local role authenticated;
do $$
declare o record;
begin
  select * into o from app.ocupacion_en('00000000-0000-0000-0000-0000000243b1', 'infinity');
  -- Sin los dos a cargo de otro servicio (el de su cama y el que conserva la propia): 5.
  assert o.carga_real = 5 and o.camas_propias_ocupadas = 3, o::text;
end $$;
reset role;
create or replace function app.ocupacion_cuenta_a_cargo_de_otro() returns boolean
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$ select true $$;
set local role authenticated;

-- ── La vecina: no ve a A y lo suyo se cuenta aparte ─────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000243d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000243c2');
do $$
declare o record;
begin
  select * into o from app.ocupacion_en('00000000-0000-0000-0000-0000000243b1', 'infinity');
  assert o.pacientes = 0 and o.camas_censables is null, o::text;
  perform pg_temp.guardar('b', pg_temp.ingresar('Be', '2430000099', '101'));
  select * into o from app.ocupacion_servicio('00000000-0000-0000-0000-0000000243b2');
  assert o.pacientes = 1 and o.estancias_activas = 1 and o.camas_censables = 4, o::text;
end $$;
reset role;
do $$
begin
  assert (select pacientes from app.ocupacion_servicio('00000000-0000-0000-0000-0000000243b1')) = 8;
end $$;
rollback;
