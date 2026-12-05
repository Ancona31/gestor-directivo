-- Pruebas de 0185: la entrega es de guardia a guardia (decisión del dueño, 1 dic).
--  · Qué guardia entrega y cuál recibe lo decide la base con la rotación en el instante: corte de
--    las 07:00 más cercano (de 19:00 a 19:00). Instantes fijos: medianoche, 06:59/07:00/07:05,
--    18:59/19:00, fin de mes, fin de año y fin de febrero; rotación que arranca hoy.
--  · Solo la cierra un residente activo del servicio (ni el jefe, ni un médico de base, ni la
--    computadora del piso sin nombre). Desde 0187, solo uno de la guardia que entrega: el de otra
--    guardia o sin guardia asignada es rechazado (detalle en 186_entrega_guardia_activa).
--  · Sin rotación no se inventan equipos (P0001, hint sin_guardias).
--  · Las entregas viejas (a una persona) se siguen leyendo; una fila nueva sin guardias ni persona
--    no se puede guardar.
--  · Dos unidades: cada una cierra con SUS guardias, no ve las entregas de la otra, y la misma
--    clave de idempotencia en las dos son dos entregas.
-- Lo relativo a "ahora" se calcula con app.relevo_de_entrega(servicio, now()): pasa a cualquier
-- hora (scripts/bd-reloj.sh).
begin;
-- El cierre se acepta desde las 05:00 del día del relevo (0330). Para cerrar a cualquier hora en
-- esta prueba, la ventana abre «desde siempre» solo dentro de esta transacción (se deshace con el
-- rollback); el horario se prueba en 330_entrega_clinica.sql.
create or replace function app.inicio_entrega(p_servicio uuid, p_corte date) returns timestamptz
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select '-infinity'::timestamptz
$$;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.error_de(consulta text) returns text
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    declare d text;
    begin
      get stacked diagnostics d = pg_exception_hint;
      return sqlstate || ': ' || sqlerrm || ' [' || coalesce(d, '') || ']';
    end;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
-- Guardia por nombre en un servicio.
create or replace function pg_temp.g(servicio uuid, nombre text) returns uuid
language sql as $$ select id from public.guardias g where g.servicio_id = servicio and g.nombre = $2 $$;
-- Nombres del relevo de un instante en un servicio: "B>C".
create or replace function pg_temp.relevo(servicio uuid, instante timestamptz) returns text
language sql as $$
  select coalesce((select nombre from public.guardias where id = r.entrega), '-') || '>' ||
         coalesce((select nombre from public.guardias where id = r.recibe), '-')
    from app.relevo_de_entrega(servicio, instante) r
$$;

-- ── Datos: dos unidades ────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000185a1', 'Hospital entrega A'),
  ('00000000-0000-0000-0000-0000000185a2', 'Hospital entrega B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000185b1', '00000000-0000-0000-0000-0000000185a1', 'Ortopedia entrega A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000185b2', '00000000-0000-0000-0000-0000000185a2', 'Ortopedia entrega B', 'ortopedia'),
  -- Un servicio de la unidad A con una rotación fija (instantes de calendario).
  ('00000000-0000-0000-0000-0000000185b3', '00000000-0000-0000-0000-0000000185a1', 'Traumatología entrega A', 'trauma'),
  -- Y uno sin rotación.
  ('00000000-0000-0000-0000-0000000185b4', '00000000-0000-0000-0000-0000000185a1', 'Columna entrega A', 'columna');
insert into public.configuracion_servicio (servicio_id, unidad_id) values
  ('00000000-0000-0000-0000-0000000185b1', '00000000-0000-0000-0000-0000000185a1'),
  ('00000000-0000-0000-0000-0000000185b2', '00000000-0000-0000-0000-0000000185a2'),
  ('00000000-0000-0000-0000-0000000185b3', '00000000-0000-0000-0000-0000000185a1'),
  ('00000000-0000-0000-0000-0000000185b4', '00000000-0000-0000-0000-0000000185a1');
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000185f1', false), ('00000000-0000-0000-0000-0000000185f2', false);
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000185d' || n)::uuid, true from generate_series(1, 8) n;

insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000185c0', '00000000-0000-0000-0000-0000000185a1',
   '00000000-0000-0000-0000-0000000185b1', 'jefe', 'Jefe Entrega A', '00000000-0000-0000-0000-0000000185f1'),
  ('00000000-0000-0000-0000-0000000185e0', '00000000-0000-0000-0000-0000000185a2',
   '00000000-0000-0000-0000-0000000185b2', 'jefe', 'Jefe Entrega B', '00000000-0000-0000-0000-0000000185f2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
select v.id::uuid, v.u::uuid, v.s::uuid, v.tipo::public.tipo_personal, v.nombre
  from (values
    ('00000000-0000-0000-0000-0000000185c1', '00000000-0000-0000-0000-0000000185a1', '00000000-0000-0000-0000-0000000185b1', 'residente', 'Residente Entrega A1'),
    ('00000000-0000-0000-0000-0000000185c2', '00000000-0000-0000-0000-0000000185a1', '00000000-0000-0000-0000-0000000185b1', 'residente', 'Residente Entrega C1'),
    ('00000000-0000-0000-0000-0000000185c3', '00000000-0000-0000-0000-0000000185a1', '00000000-0000-0000-0000-0000000185b1', 'residente', 'Residente Entrega Sin'),
    ('00000000-0000-0000-0000-0000000185c4', '00000000-0000-0000-0000-0000000185a1', '00000000-0000-0000-0000-0000000185b1', 'medico_base', 'Dr. Entrega Base'),
    ('00000000-0000-0000-0000-0000000185c5', '00000000-0000-0000-0000-0000000185a1', '00000000-0000-0000-0000-0000000185b1', 'residente', 'Residente Entrega Baja'),
    ('00000000-0000-0000-0000-0000000185e1', '00000000-0000-0000-0000-0000000185a2', '00000000-0000-0000-0000-0000000185b2', 'residente', 'Residente Entrega Vecina')
  ) v (id, u, s, tipo, nombre);
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
select p.id, p.unidad_id, p.servicio_id, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000185%' and p.tipo = 'residente';
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  ('00000000-0000-0000-0000-0000000185c4', '00000000-0000-0000-0000-0000000185a1', '00000000-0000-0000-0000-0000000185b1', '99018501');

-- Guardias A–D en los dos servicios de la unidad A; "Norte" y "Sur" en la vecina.
insert into public.guardias (unidad_id, servicio_id, nombre)
select '00000000-0000-0000-0000-0000000185a1', s.id::uuid, n
  from (values ('00000000-0000-0000-0000-0000000185b1'), ('00000000-0000-0000-0000-0000000185b3')) s (id),
       unnest(array['A', 'B', 'C', 'D']) n;
insert into public.guardias (unidad_id, servicio_id, nombre)
select '00000000-0000-0000-0000-0000000185a2', '00000000-0000-0000-0000-0000000185b2', n
  from unnest(array['Norte', 'Sur']) n;

-- Rotación de "ahora": desde hace 40 días (múltiplo de 4): hoy cubre A, ayer D, mañana B.
insert into public.guardia_rotaciones (unidad_id, servicio_id, desde, orden)
select '00000000-0000-0000-0000-0000000185a1', '00000000-0000-0000-0000-0000000185b1',
       app.dia_de_guardia(now()) - 40,
       array(select pg_temp.g('00000000-0000-0000-0000-0000000185b1', n) from unnest(array['A', 'B', 'C', 'D']) n);
insert into public.guardia_rotaciones (unidad_id, servicio_id, desde, orden)
select '00000000-0000-0000-0000-0000000185a2', '00000000-0000-0000-0000-0000000185b2',
       app.dia_de_guardia(now()) - 40,
       array(select pg_temp.g('00000000-0000-0000-0000-0000000185b2', n) from unnest(array['Norte', 'Sur']) n);
-- Rotación de calendario: arranca el 1 nov 2026 con A (1 nov A, 30 nov B, 1 dic C, 31 dic A,
-- 1 ene B, 28 feb D, 1 mar A).
insert into public.guardia_rotaciones (unidad_id, servicio_id, desde, orden)
select '00000000-0000-0000-0000-0000000185a1', '00000000-0000-0000-0000-0000000185b3', date '2026-11-01',
       array(select pg_temp.g('00000000-0000-0000-0000-0000000185b3', n) from unnest(array['A', 'B', 'C', 'D']) n);

-- Asignaciones: A1 en la guardia que entrega ahora (hoy cubre A: D antes de las 19:00, A
-- después), C1 en C (nunca entrega hoy), "Sin" sin guardia; la vecina en la que entrega allá.
insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
select '00000000-0000-0000-0000-0000000185a1', '00000000-0000-0000-0000-0000000185b1', '00000000-0000-0000-0000-0000000185c1',
       r.entrega, app.dia_de_guardia(now()) - 60
  from app.relevo_de_entrega('00000000-0000-0000-0000-0000000185b1', now()) r;
insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde) values
  ('00000000-0000-0000-0000-0000000185a1', '00000000-0000-0000-0000-0000000185b1', '00000000-0000-0000-0000-0000000185c2',
   pg_temp.g('00000000-0000-0000-0000-0000000185b1', 'C'), app.dia_de_guardia(now()) - 60);
insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
select '00000000-0000-0000-0000-0000000185a2', '00000000-0000-0000-0000-0000000185b2', '00000000-0000-0000-0000-0000000185e1',
       r.entrega, app.dia_de_guardia(now()) - 60
  from app.relevo_de_entrega('00000000-0000-0000-0000-0000000185b2', now()) r;

-- Una entrega de antes de 0185 (a una persona), como las que hay en staging.
insert into public.entregas_guardia (unidad_id, servicio_id, clave_idempotencia, guardia_desde, entrega_por,
                                     recibe_id, pacientes, entregada_en)
values ('00000000-0000-0000-0000-0000000185a1', '00000000-0000-0000-0000-0000000185b1', gen_random_uuid(),
        app.guardia_desde() - interval '2 days', '00000000-0000-0000-0000-0000000185c1',
        '00000000-0000-0000-0000-0000000185c2', 3, app.guardia_desde() - interval '2 days' + interval '15 minutes');

-- ── 1. El relevo de un instante (calendario fijo, hora de Mérida = UTC−6) ──────
do $$
declare s constant uuid := '00000000-0000-0000-0000-0000000185b3';
begin
  -- Medianoche: a las 23:50 del 30 nov y a las 00:10 del 1 dic el relevo es el de las 07:00 del
  -- 1 dic (fin de mes): entrega la B (30 nov), recibe la C (1 dic).
  assert pg_temp.relevo(s, '2026-11-30 23:50-06') = 'B>C', 'fin de mes 23:50';
  assert pg_temp.relevo(s, '2026-12-01 00:10-06') = 'B>C', 'medianoche';
  -- Las 07:00: antes, en punto y después, el mismo relevo de esa mañana.
  assert pg_temp.relevo(s, '2026-12-01 06:59-06') = 'B>C', '06:59';
  assert pg_temp.relevo(s, '2026-12-01 07:00-06') = 'B>C', '07:00';
  assert pg_temp.relevo(s, '2026-12-01 07:05-06') = 'B>C', '07:05';
  -- De 19:00 en adelante es el relevo de la mañana siguiente.
  assert pg_temp.relevo(s, '2026-12-01 18:59-06') = 'B>C', '18:59';
  assert pg_temp.relevo(s, '2026-12-01 19:00-06') = 'C>D', '19:00';
  -- Fin de año y fin de febrero (2027 no es bisiesto).
  assert pg_temp.relevo(s, '2026-12-31 23:50-06') = 'A>B', 'fin de año';
  assert pg_temp.relevo(s, '2027-02-28 23:50-06') = 'D>A', 'fin de febrero';
  -- Siempre la siguiente en el orden: A→B, B→C, C→D, D→A, día tras día.
  assert (select bool_and(pg_temp.relevo(s, ('2026-11-02 08:00-06'::timestamptz) + make_interval(days => d))
                          in ('A>B', 'B>C', 'C>D', 'D>A'))
            from generate_series(0, 120) d), 'nunca se mueve';
  -- Desde 0186 el arranque es un ancla: el ciclo sigue hacia atrás y el día del arranque entrega
  -- la anterior en el orden.
  assert pg_temp.relevo(s, '2026-10-31 08:00-06') = 'C>D', 'antes de la fecha del ancla';
  assert pg_temp.relevo(s, '2026-11-01 08:00-06') = 'D>A', 'el día del ancla entrega la anterior';
  -- Sin rotación: nadie.
  assert pg_temp.relevo(gen_random_uuid(), now()) = '->-';
end $$;

-- El disparador usa la misma regla: una fila con entregada_en fija guarda esas guardias.
do $$
declare e public.entregas_guardia;
begin
  insert into public.entregas_guardia (unidad_id, servicio_id, clave_idempotencia, guardia_desde, entrega_por,
                                       pacientes, entregada_en)
  values ('00000000-0000-0000-0000-0000000185a1', '00000000-0000-0000-0000-0000000185b3', gen_random_uuid(),
          '2026-11-30 07:00-06', null, 0, '2026-12-01 00:10-06')
  returning * into e;
  assert e.guardia_entrega_id = pg_temp.g('00000000-0000-0000-0000-0000000185b3', 'B')
     and e.guardia_recibe_id = pg_temp.g('00000000-0000-0000-0000-0000000185b3', 'C'), 'medianoche: B→C';
  -- Sin rotación ni persona que reciba no se guarda (no se inventan equipos).
  assert pg_temp.error_de($q$insert into public.entregas_guardia (unidad_id, servicio_id, clave_idempotencia,
    guardia_desde, pacientes, entregada_en) values ('00000000-0000-0000-0000-0000000185a1',
    '00000000-0000-0000-0000-0000000185b4', gen_random_uuid(), now(), 0, '2026-10-31 08:00-06')$q$)
    like '23514:%', 'sin guardias ni persona no se guarda';
end $$;

-- ── 2. Sesiones ────────────────────────────────────────────────────────────────
create temp table tok as
  select app.crear_enlace('00000000-0000-0000-0000-0000000185b1', 'personal') as a,
         app.crear_enlace('00000000-0000-0000-0000-0000000185b2', 'personal') as b,
         app.crear_enlace_piso('00000000-0000-0000-0000-0000000185b1') as piso;
select (app.canjear_enlace((select a from tok), ('00000000-0000-0000-0000-0000000185d' || n)::uuid, null, null)).id
  from generate_series(1, 5) n;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000185d6', null, null)).id;
select (app.canjear_enlace((select piso from tok), '00000000-0000-0000-0000-0000000185d7', 'Piso', null)).id;
create temp table hechas (que text primary key, r jsonb);
-- El relevo de ahora en la unidad A para el residente que cierra (la app no ejecuta app.relevo_para):
-- desde 0592, mientras la guardia del día de guardia de ahora no se entregue, es ese (D→A).
create temp table relevo_ahora as
  select * from app.relevo_para('00000000-0000-0000-0000-0000000185b1', '00000000-0000-0000-0000-0000000185c1', now());
grant execute on all functions in schema pg_temp to public;
grant select, insert on hechas to authenticated;
grant select on relevo_ahora to authenticated;

-- Hora de corte de la entrega en 19:00 (= todo el relevo, 0219): estas pruebas no dependen de la
-- hora del día. El corte de las 09:00 se prueba en 219_entrega_unica_corte.sql.
update public.configuracion_servicio
   set banderas = jsonb_set(case when jsonb_typeof(banderas -> 'censo') = 'object' then banderas
                                 else banderas || '{"censo": {}}'::jsonb end,
                            '{censo,entrega_hora_corte}', '"19:00"');

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000185d1');
select app.declarar_personal('00000000-0000-0000-0000-0000000185c1');
select pg_temp.como('00000000-0000-0000-0000-0000000185d2');
select app.declarar_personal('00000000-0000-0000-0000-0000000185c2');
select pg_temp.como('00000000-0000-0000-0000-0000000185d3');
select app.declarar_personal('00000000-0000-0000-0000-0000000185c3');
select pg_temp.como('00000000-0000-0000-0000-0000000185d4');
select app.declarar_personal('00000000-0000-0000-0000-0000000185c4');
select pg_temp.como('00000000-0000-0000-0000-0000000185d5');
select app.declarar_personal('00000000-0000-0000-0000-0000000185c5');
select pg_temp.como('00000000-0000-0000-0000-0000000185d6');
select app.declarar_personal('00000000-0000-0000-0000-0000000185e1');

-- ── 3. Quién puede cerrar ──────────────────────────────────────────────────────
-- El jefe y el médico de base la recorren, pero no la cierran.
select pg_temp.como('00000000-0000-0000-0000-0000000185f1');
do $$
begin
  assert pg_temp.error_de('select app.fn_entregar_guardia(gen_random_uuid())')
    like '42501: La entrega la cierran los residentes de la guardia [solo_residentes]', 'el jefe no entrega';
  assert app.entrega_de_guardia() is not null, 'el jefe la recorre';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000185d4');
do $$
begin
  assert pg_temp.error_de('select app.fn_entregar_guardia(gen_random_uuid())') like '42501:%[solo_residentes]',
    'el médico de base no entrega';
  assert app.entrega_de_guardia() is not null, 'el médico de base la recorre';
end $$;
-- La computadora del piso sin nombre elegido tampoco.
select pg_temp.como('00000000-0000-0000-0000-0000000185d7');
do $$
begin
  assert pg_temp.error_de('select app.fn_entregar_guardia(gen_random_uuid())') like '42501:%';
end $$;

-- Un residente de la guardia que entrega (D→A antes de las 19:00, A→B después).
select pg_temp.como('00000000-0000-0000-0000-0000000185d1');
do $$
declare
  r jsonb;
  e public.entregas_guardia;
  v record;
  clave uuid := '00000000-0000-0000-0000-00000018500a';
begin
  select * into v from relevo_ahora;
  r := app.fn_entregar_guardia(clave, 4, '{"ingresos": 1, "altas": 3}');
  select * into e from public.entregas_guardia where id = (r ->> 'id')::uuid;
  assert e.guardia_entrega_id = v.entrega and e.guardia_recibe_id = v.recibe, 'las guardias del relevo de ahora';
  assert (r -> 'guardia_entrega' ->> 'nombre') || '>' || (r -> 'guardia_recibe' ->> 'nombre')
         in ('D>A', 'A>B'), 'hoy cubre A: D→A antes de las 19:00, A→B después';
  assert r ->> 'guardia_entrega' is not null and (r ->> 'entregada_en')::timestamptz = e.entregada_en;
  assert e.entrega_por = '00000000-0000-0000-0000-0000000185c1' and e.recibe_id is null
     and e.cierre_fuera_del_relevo = false and e.pacientes = 4 and e.secciones ->> 'altas' = '3';
  -- Doble toque: la misma entrega.
  assert (app.fn_entregar_guardia(clave, 9) ->> 'id')::uuid = e.id;
  insert into hechas values ('a1', r);
end $$;

-- Desde 0187 un residente de otra guardia (C) o sin guardia asignada ya no la cierra.
select pg_temp.como('00000000-0000-0000-0000-0000000185d2');
do $$
begin
  assert pg_temp.error_de('select app.fn_entregar_guardia(gen_random_uuid(), 4)') like '42501:%[otra_guardia]',
    'C no es de la guardia que entrega';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000185d3');
do $$
begin
  assert pg_temp.error_de('select app.fn_entregar_guardia(gen_random_uuid(), 4)') like '42501:%[otra_guardia]',
    'sin guardia asignada';
end $$;

-- ── 4. Servicio sin rotación ───────────────────────────────────────────────────
reset role;
update public.guardia_rotaciones set anulado_en = now()
 where servicio_id = '00000000-0000-0000-0000-0000000185b1';
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000185d1');
do $$
begin
  assert pg_temp.error_de('select app.fn_entregar_guardia(gen_random_uuid())')
    like 'P0001: Faltan las guardias del servicio%[sin_guardias]', 'sin rotación no se inventan equipos';
  -- Una clave ya usada sigue respondiendo con su entrega.
  assert (app.fn_entregar_guardia('00000000-0000-0000-0000-00000018500a') -> 'guardia_entrega') is not null;
end $$;
reset role;
-- La rotación vuelve (fila nueva: lo anulado no cambia).
insert into public.guardia_rotaciones (unidad_id, servicio_id, desde, orden)
select unidad_id, servicio_id, desde, orden from public.guardia_rotaciones
 where servicio_id = '00000000-0000-0000-0000-0000000185b1';
-- Un residente dado de baja ya no cierra (aunque su sesión siguiera).
update public.personal set activo = false where id = '00000000-0000-0000-0000-0000000185c5';
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000185d5');
do $$
begin
  assert pg_temp.error_de('select app.fn_entregar_guardia(gen_random_uuid())') like '42501:%';
end $$;

-- ── 5. Dos unidades ────────────────────────────────────────────────────────────
-- La vecina cierra con SUS guardias, con la misma clave que ya usó la unidad A.
select pg_temp.como('00000000-0000-0000-0000-0000000185d6');
do $$
declare r jsonb; e public.entregas_guardia;
begin
  r := app.fn_entregar_guardia('00000000-0000-0000-0000-00000018500a', 2);
  select * into e from public.entregas_guardia where id = (r ->> 'id')::uuid;
  assert e.servicio_id = '00000000-0000-0000-0000-0000000185b2' and e.pacientes = 2,
    'la misma clave en otra unidad es otra entrega';
  assert r -> 'guardia_entrega' ->> 'nombre' in ('Norte', 'Sur') and r -> 'guardia_recibe' ->> 'nombre' in ('Norte', 'Sur'),
    'con sus propias guardias';
  assert (select count(*) from public.entregas_guardia) = 1, 'no ve las entregas de la unidad A';
  assert not exists (select from public.guardias where servicio_id <> '00000000-0000-0000-0000-0000000185b2');
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000185f2');
do $$
begin
  assert (select count(*) from public.entregas_guardia) = 1, 'el jefe vecino tampoco';
end $$;
-- La unidad A ve las suyas (la vieja a una persona, que se sigue leyendo, y la nueva).
select pg_temp.como('00000000-0000-0000-0000-0000000185f1');
do $$
begin
  assert (select count(*) from public.entregas_guardia) = 2;
  assert (select count(*) from public.entregas_guardia where recibe_id is not null and pacientes = 3) = 1,
    'la entrega vieja sigue legible';
  assert not exists (select from public.entregas_guardia where servicio_id <> '00000000-0000-0000-0000-0000000185b1');
  -- Sin escritura directa.
  assert pg_temp.error_de('update public.entregas_guardia set pacientes = 0') like '42501:%';
  assert pg_temp.error_de('delete from public.entregas_guardia') like '42501:%';
end $$;

-- ── 6. Auditoría ───────────────────────────────────────────────────────────────
reset role;
do $$
declare a1 uuid := ((select r from hechas where que = 'a1') ->> 'id')::uuid;
begin
  assert exists (select from auditoria.cambios
                  where tabla = 'public.entregas_guardia' and registro_id = a1 and operacion = 'I'
                    and despues ->> 'cierre_fuera_del_relevo' = 'false'
                    and despues ->> 'entrega_por' = '00000000-0000-0000-0000-0000000185c1'),
    'la auditoría guarda quién tocó el botón';
  -- Se retiró la entrega a una persona.
  assert to_regprocedure('app.fn_registrar_entrega_guardia(uuid, uuid, integer, jsonb)') is null;
  assert not exists (select from pg_constraint where conname = 'entregas_guardia_clave_idempotencia_key');
end $$;

rollback;
