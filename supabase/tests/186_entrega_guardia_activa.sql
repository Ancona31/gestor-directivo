-- Pruebas de 0186–0187: el arranque es un ancla y solo la guardia que entrega cierra la entrega
-- (decisiones del dueño, 1 dic).
--  · Ancla: la rotación es cíclica hacia adelante y hacia atrás. Ancla hoy, en el pasado y en el
--    futuro; el día del arranque ya se sabe quién entregó a las 07:00 (la anterior en el orden) y
--    la entrega se cierra. Cambiar el ancla no reescribe las entregas registradas.
--  · Relevo a instantes fijos (hora de Mérida = UTC−6, escrita como desfase): 06:40, 07:00, 08:30,
--    18:59/19:00, medianoche y fin de mes.
--  · Quién cierra: solo residentes con asignación vigente a la guardia que entrega (rotante
--    incluido; ausente ese día también). Rechazados con su hint: jefe y médico de base
--    (solo_residentes), computadora del piso sin nombre, residente de la guardia que recibe, de
--    otra guardia y sin guardia (otra_guardia); el rotante vencido no entra. Pantalla vieja: relevo_cambio.
--  · app.estado_entrega() dice lo mismo que la función de cierre (puedo_cerrar) y si ya se cerró.
--  · cierre_fuera_del_relevo ya no puede ser verdadero en filas nuevas.
--  · Dos unidades: cada una con su relevo y sus entregas; nada cruza.
-- Lo relativo a "ahora" se calcula con app.relevo_para(servicio, null, now()) (0592: el relevo que
-- se debe, el mismo que ven el jefe y la base): pasa a cualquier hora (scripts/bd-reloj.sh).
begin;
\ir lib/computadora_del_piso.sql
-- De 05:00 a 07:00 la guardia que recibió ya entrega la suya aunque la anterior deba (0592). Estas
-- pruebas corren «a cualquier hora» (scripts/bd-reloj.sh): esa franja se fija fuera de su alcance
-- dentro de esta transacción; la prueba 592_entrega_tardia.sql prueba la de verdad.
create or replace function app.abre_el_relevo_siguiente(p_servicio uuid, p_dia date) returns timestamptz
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select 'infinity'::timestamptz
$$;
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
create or replace function pg_temp.g(servicio uuid, nombre text) returns uuid
language sql as $$ select id from public.guardias g where g.servicio_id = servicio and g.nombre = $2 $$;
create or replace function pg_temp.relevo(servicio uuid, instante timestamptz) returns text
language sql as $$
  select coalesce((select nombre from public.guardias where id = r.entrega), '-') || '>' ||
         coalesce((select nombre from public.guardias where id = r.recibe), '-')
    from app.relevo_de_entrega(servicio, instante) r
$$;
create or replace function pg_temp.dia(servicio uuid, d date) returns text
language sql as $$ select nombre from app.guardia_del_dia(servicio, d) $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- Unidad A: S1 (el de las personas), S2 (calendario fijo), S3 (se instala hoy).
-- Unidad B: S4, la vecina.
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000186a1', 'Hospital ancla A'),
  ('00000000-0000-0000-0000-0000000186a2', 'Hospital ancla B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000186b1', '00000000-0000-0000-0000-0000000186a1', 'Ortopedia ancla A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000186b2', '00000000-0000-0000-0000-0000000186a1', 'Trauma ancla A', 'trauma'),
  ('00000000-0000-0000-0000-0000000186b3', '00000000-0000-0000-0000-0000000186a1', 'Columna ancla A', 'columna'),
  ('00000000-0000-0000-0000-0000000186b4', '00000000-0000-0000-0000-0000000186a2', 'Ortopedia ancla B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id)
select id, unidad_id from public.servicios where id::text like '00000000-0000-0000-0000-0000000186b%';

insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000186f' || n)::uuid, false from generate_series(1, 3) n;
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-000000018' || lpad(n::text, 3, '0'))::uuid, true from generate_series(601, 615) n;

insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000186c0', '00000000-0000-0000-0000-0000000186a1',
   '00000000-0000-0000-0000-0000000186b1', 'jefe', 'Jefe Ancla A', '00000000-0000-0000-0000-0000000186f1'),
  ('00000000-0000-0000-0000-0000000186d0', '00000000-0000-0000-0000-0000000186a1',
   '00000000-0000-0000-0000-0000000186b3', 'jefe', 'Jefe Ancla Columna', '00000000-0000-0000-0000-0000000186f2'),
  ('00000000-0000-0000-0000-0000000186e0', '00000000-0000-0000-0000-0000000186a2',
   '00000000-0000-0000-0000-0000000186b4', 'jefe', 'Jefe Ancla B', '00000000-0000-0000-0000-0000000186f3');
-- Personas de S1 (c1…c8), de S3 (d1) y de la vecina (e1).
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
select v.id::uuid, v.u::uuid, v.s::uuid, v.tipo::public.tipo_personal, v.nombre
  from (values
    ('00000000-0000-0000-0000-0000000186c1', '00000000-0000-0000-0000-0000000186a1', '00000000-0000-0000-0000-0000000186b1', 'residente', 'Res Ancla Entrega'),
    ('00000000-0000-0000-0000-0000000186c2', '00000000-0000-0000-0000-0000000186a1', '00000000-0000-0000-0000-0000000186b1', 'residente', 'Res Ancla Ausente'),
    ('00000000-0000-0000-0000-0000000186c3', '00000000-0000-0000-0000-0000000186a1', '00000000-0000-0000-0000-0000000186b1', 'residente', 'Res Ancla Rotante'),
    ('00000000-0000-0000-0000-0000000186c4', '00000000-0000-0000-0000-0000000186a1', '00000000-0000-0000-0000-0000000186b1', 'residente', 'Res Ancla Recibe'),
    ('00000000-0000-0000-0000-0000000186c5', '00000000-0000-0000-0000-0000000186a1', '00000000-0000-0000-0000-0000000186b1', 'residente', 'Res Ancla Otra'),
    ('00000000-0000-0000-0000-0000000186c6', '00000000-0000-0000-0000-0000000186a1', '00000000-0000-0000-0000-0000000186b1', 'residente', 'Res Ancla Sin'),
    ('00000000-0000-0000-0000-0000000186c7', '00000000-0000-0000-0000-0000000186a1', '00000000-0000-0000-0000-0000000186b1', 'residente', 'Res Ancla Vencido'),
    ('00000000-0000-0000-0000-0000000186c8', '00000000-0000-0000-0000-0000000186a1', '00000000-0000-0000-0000-0000000186b1', 'medico_base', 'Dr. Ancla Base'),
    ('00000000-0000-0000-0000-0000000186d1', '00000000-0000-0000-0000-0000000186a1', '00000000-0000-0000-0000-0000000186b3', 'residente', 'Res Ancla Columna'),
    ('00000000-0000-0000-0000-0000000186e1', '00000000-0000-0000-0000-0000000186a2', '00000000-0000-0000-0000-0000000186b4', 'residente', 'Res Ancla Vecina')
  ) v (id, u, s, tipo, nombre);
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
select p.id, p.unidad_id, p.servicio_id, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000186%' and p.tipo = 'residente';
update public.residentes set rotante = true, fin_rotacion = app.dia_de_guardia(now()) + 10
 where personal_id = '00000000-0000-0000-0000-0000000186c3';
-- Rotante vencido: su rotación terminó antes del día de guardia que se entrega (el anterior al
-- corte de las 07:00; 0220 mide la pertenencia en ese día).
update public.residentes set rotante = true, fin_rotacion = app.dia_de_guardia(now()) - 2
 where personal_id = '00000000-0000-0000-0000-0000000186c7';
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  ('00000000-0000-0000-0000-0000000186c8', '00000000-0000-0000-0000-0000000186a1', '00000000-0000-0000-0000-0000000186b1', '99018601');

insert into public.guardias (unidad_id, servicio_id, nombre)
select '00000000-0000-0000-0000-0000000186a1', s.id::uuid, n
  from (values ('00000000-0000-0000-0000-0000000186b1'), ('00000000-0000-0000-0000-0000000186b2')) s (id),
       unnest(array['A', 'B', 'C', 'D']) n;
insert into public.guardias (unidad_id, servicio_id, nombre)
select '00000000-0000-0000-0000-0000000186a2', '00000000-0000-0000-0000-0000000186b4', n
  from unnest(array['A', 'B', 'C']) n;

-- S2: calendario fijo. La fila rige desde el 1 nov, pero su ancla es el martes 1 dic con la B.
insert into public.guardia_rotaciones (unidad_id, servicio_id, desde, ancla, orden)
select '00000000-0000-0000-0000-0000000186a1', '00000000-0000-0000-0000-0000000186b2', date '2026-11-01', date '2026-12-01',
       array(select pg_temp.g('00000000-0000-0000-0000-0000000186b2', n) from unnest(array['B', 'C', 'D', 'A']) n);

-- ── 1. El relevo a instantes fijos (S2: 1 dic B, 30 nov A, 31 dic D, 1 ene A) ──
do $$
declare s constant uuid := '00000000-0000-0000-0000-0000000186b2';
begin
  assert pg_temp.dia(s, '2026-12-01') = 'B' and pg_temp.dia(s, '2026-12-02') = 'C', 'el ancla';
  assert pg_temp.dia(s, '2026-11-30') = 'A', 'hacia atrás: el día anterior al ancla, la anterior';
  assert pg_temp.dia(s, '2026-10-01') = (array['B', 'C', 'D', 'A'])[((((date '2026-10-01' - date '2026-12-01') % 4) + 4) % 4) + 1],
    'antes de la primera fila también';
  -- Fin de mes y medianoche: el relevo de las 07:00 del 1 dic (A entrega a B).
  assert pg_temp.relevo(s, '2026-11-30 23:50-06') = 'A>B', 'fin de mes 23:50';
  assert pg_temp.relevo(s, '2026-12-01 00:10-06') = 'A>B', 'medianoche';
  -- Cierre muy temprano (06:40), en punto y tarde (08:30): siempre entrega la saliente.
  assert pg_temp.relevo(s, '2026-12-01 06:40-06') = 'A>B', '06:40';
  assert pg_temp.relevo(s, '2026-12-01 07:00-06') = 'A>B', '07:00';
  assert pg_temp.relevo(s, '2026-12-01 08:30-06') = 'A>B', '08:30';
  -- A las 19:00 ya es el relevo de la mañana siguiente.
  assert pg_temp.relevo(s, '2026-12-01 18:59-06') = 'A>B', '18:59';
  assert pg_temp.relevo(s, '2026-12-01 19:00-06') = 'B>C', '19:00';
  -- Fin de año.
  assert pg_temp.relevo(s, '2026-12-31 23:50-06') = 'D>A', 'fin de año';
  -- Siempre la siguiente en el orden (B→C→D→A), cien días hacia atrás y hacia adelante.
  assert (select bool_and(pg_temp.relevo(s, ('2026-12-01 08:00-06'::timestamptz) + make_interval(days => d))
                          in ('B>C', 'C>D', 'D>A', 'A>B'))
            from generate_series(-100, 100) d), 'nunca se mueve';
end $$;

-- ── 2. El ancla con las funciones del jefe (S1) ────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000186f1');
do $$
declare
  s constant uuid := '00000000-0000-0000-0000-0000000186b1';
  hoy date := app.dia_de_guardia(now());
  v_orden uuid[];
begin
  -- «Las guardias en Argus arrancan hoy con la B»: hoy B, mañana C, ayer A (hacia atrás).
  v_orden := array[pg_temp.g(s, 'B'), pg_temp.g(s, 'C'), pg_temp.g(s, 'D'), pg_temp.g(s, 'A')];
  perform app.fn_fijar_rotacion(hoy, v_orden);
  assert pg_temp.dia(s, hoy) = 'B' and pg_temp.dia(s, hoy + 1) = 'C' and pg_temp.dia(s, hoy - 1) = 'A';
  -- El mismo día del arranque ya hay relevo: a las 07:00 de hoy entregó la A a la B.
  assert pg_temp.relevo(s, app.guardia_desde() + interval '5 minutes') = 'A>B', 'el día del arranque';
  assert pg_temp.relevo(s, app.guardia_desde() - interval '20 minutes') = 'A>B', '06:40 del día del arranque';
  assert pg_temp.relevo(s, app.guardia_desde() + interval '12 hours') = 'B>C', 'esta noche';
  -- Ancla en el pasado: «arrancaron hace 10 días con la C» (10 mod 4 = 2: hoy A).
  perform app.fn_fijar_rotacion(hoy - 10, array[pg_temp.g(s, 'C'), pg_temp.g(s, 'D'), pg_temp.g(s, 'A'), pg_temp.g(s, 'B')]);
  assert pg_temp.dia(s, hoy - 10) = 'C' and pg_temp.dia(s, hoy) = 'A' and pg_temp.dia(s, hoy - 1) = 'D';
  -- Ancla en el futuro: «arrancan en 3 días con la D» (hoy, 3 antes: A).
  perform app.fn_fijar_rotacion(hoy + 3, array[pg_temp.g(s, 'D'), pg_temp.g(s, 'A'), pg_temp.g(s, 'B'), pg_temp.g(s, 'C')]);
  assert pg_temp.dia(s, hoy + 3) = 'D' and pg_temp.dia(s, hoy) = 'A' and pg_temp.dia(s, hoy + 1) = 'B';
  -- Una fila vigente que rige desde ayer, con su ancla; las anteriores, anuladas (historia).
  assert (select count(*) from public.guardia_rotaciones where servicio_id = s and anulado_en is null) = 1;
  assert (select (desde, ancla) from public.guardia_rotaciones where servicio_id = s and anulado_en is null)
         = (hoy - 1, hoy + 3);
  -- Cambiar el orden rige desde mañana, sin mover la de hoy, y conserva la fecha del ancla.
  perform app.fn_ordenar_rotacion(array[pg_temp.g(s, 'A'), pg_temp.g(s, 'C'), pg_temp.g(s, 'B'), pg_temp.g(s, 'D')]);
  assert pg_temp.dia(s, hoy) = 'A' and pg_temp.dia(s, hoy + 1) = 'C' and pg_temp.dia(s, hoy + 2) = 'B'
     and pg_temp.dia(s, hoy + 3) = 'D', 'A, C, B, D desde hoy';
  assert (select ancla from public.guardia_rotaciones where servicio_id = s and anulado_en is null and desde = hoy + 1)
         = hoy + 3, 'misma fecha de ancla';
  assert (select orden[1] from public.guardia_rotaciones where servicio_id = s and anulado_en is null and desde = hoy + 1)
         = pg_temp.g(s, 'D'), 'orden[1] cubre el ancla';
  assert pg_temp.error_de(format('select app.fn_ordenar_rotacion(%L::uuid[])', array[pg_temp.g('00000000-0000-0000-0000-0000000186b2', 'A')]))
    like '22023:%', 'guardias de otro servicio no';
  assert pg_temp.error_de(format('select app.fn_fijar_rotacion(%L, %L::uuid[])', hoy - 500, v_orden)) like '22023:%';
  -- Lo que rige para el resto de la prueba: ancla hoy con la B (B, C, D, A).
  perform app.fn_fijar_rotacion(hoy, v_orden);
end $$;

-- Asignaciones en S1 según el relevo de ahora: c1, c2 (ausente hoy) y c3 (rotante vigente) en la
-- que entrega; c4 en la que recibe; c5 en otra; c6 sin guardia; c7 (rotante vencido) en la que
-- entrega. La vecina en la que entrega allá (S4 con ancla hoy y la A).
create temp table relevo_s1 as select * from app.relevo_para('00000000-0000-0000-0000-0000000186b1', null, now());
insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
select '00000000-0000-0000-0000-0000000186a1', '00000000-0000-0000-0000-0000000186b1', x.r::uuid, x.g,
       app.dia_de_guardia(now()) - 30
  from relevo_s1 v,
       lateral (values ('00000000-0000-0000-0000-0000000186c1', v.entrega),
                       ('00000000-0000-0000-0000-0000000186c2', v.entrega),
                       ('00000000-0000-0000-0000-0000000186c3', v.entrega),
                       ('00000000-0000-0000-0000-0000000186c4', v.recibe),
                       ('00000000-0000-0000-0000-0000000186c7', v.entrega),
                       ('00000000-0000-0000-0000-0000000186c5',
                        (select g.id from public.guardias g
                          where g.servicio_id = '00000000-0000-0000-0000-0000000186b1'
                            and g.id not in (v.entrega, v.recibe) order by g.nombre limit 1))) x (r, g);
insert into public.ausentismos (unidad_id, servicio_id, personal_id, tipo, desde, hasta) values
  ('00000000-0000-0000-0000-0000000186a1', '00000000-0000-0000-0000-0000000186b1', '00000000-0000-0000-0000-0000000186c2',
   'vacaciones', app.dia_de_guardia(now()) - 2, app.dia_de_guardia(now()) + 2);
insert into public.guardia_rotaciones (unidad_id, servicio_id, desde, ancla, orden)
select '00000000-0000-0000-0000-0000000186a2', '00000000-0000-0000-0000-0000000186b4', app.dia_de_guardia(now()) - 1,
       app.dia_de_guardia(now()),
       array(select pg_temp.g('00000000-0000-0000-0000-0000000186b4', n) from unnest(array['A', 'B', 'C']) n);
insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
select '00000000-0000-0000-0000-0000000186a2', '00000000-0000-0000-0000-0000000186b4', '00000000-0000-0000-0000-0000000186e1',
       r.entrega, app.dia_de_guardia(now()) - 30
  from app.relevo_para('00000000-0000-0000-0000-0000000186b4', null, now()) r;

-- La pertenencia (la misma regla que usan el cierre y app.estado_entrega).
do $$
declare
  s constant uuid := '00000000-0000-0000-0000-0000000186b1';
  v record;
  hoy date := app.dia_de_guardia(now());
begin
  select * into v from relevo_s1;
  assert app.es_de_la_guardia(s, '00000000-0000-0000-0000-0000000186c1', v.entrega, hoy);
  assert app.es_de_la_guardia(s, '00000000-0000-0000-0000-0000000186c2', v.entrega, hoy), 'ausente sigue siendo de su guardia';
  assert app.es_de_la_guardia(s, '00000000-0000-0000-0000-0000000186c3', v.entrega, hoy), 'rotante vigente';
  assert not app.es_de_la_guardia(s, '00000000-0000-0000-0000-0000000186c4', v.entrega, hoy), 'la que recibe no';
  assert not app.es_de_la_guardia(s, '00000000-0000-0000-0000-0000000186c7', v.entrega, hoy), 'rotante vencido';
  assert not app.es_de_la_guardia(s, '00000000-0000-0000-0000-0000000186c8', v.entrega, hoy), 'médico de base';
  assert not app.es_de_la_guardia(s, '00000000-0000-0000-0000-0000000186c0', v.entrega, hoy), 'jefe';
  assert not app.es_de_la_guardia(s, null, v.entrega, hoy);
  assert not app.es_de_la_guardia('00000000-0000-0000-0000-0000000186b4', '00000000-0000-0000-0000-0000000186c1', v.entrega, hoy),
    'otro servicio';
  -- Quien entra a la guardia mañana no es de ella hoy.
  assert not app.es_de_la_guardia(s, '00000000-0000-0000-0000-0000000186c1', v.entrega, hoy - 31);
end $$;

-- cierre_fuera_del_relevo ya no puede ser verdadero en una fila nueva.
do $$
begin
  assert pg_temp.error_de($q$insert into public.entregas_guardia (unidad_id, servicio_id, clave_idempotencia,
    guardia_desde, pacientes, entregada_en, cierre_fuera_del_relevo) values ('00000000-0000-0000-0000-0000000186a1',
    '00000000-0000-0000-0000-0000000186b1', gen_random_uuid(), now(), 0, now(), true)$q$)
    like '23514:%cierra_la_guardia%', 'cierre fuera del relevo';
end $$;

-- ── 3. Sesiones ────────────────────────────────────────────────────────────────
create temp table tok as
  select app.crear_enlace_piso('00000000-0000-0000-0000-0000000186b1') as a,
         app.crear_enlace_piso('00000000-0000-0000-0000-0000000186b3') as col,
         app.crear_enlace_piso('00000000-0000-0000-0000-0000000186b4') as b;
select (app.canjear_enlace((select a from tok), ('00000000-0000-0000-0000-000000018' || n)::uuid, null, null)).id
  from generate_series(601, 608) n;
select (app.canjear_enlace((select col from tok), '00000000-0000-0000-0000-000000018609', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-000000018610', null, null)).id;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-000000018611', 'Piso', null)).id;
create temp table hechas (que text primary key, r jsonb);
grant execute on all functions in schema pg_temp to public;
grant select, insert on hechas to authenticated;
grant select on relevo_s1 to authenticated;

-- Hora de corte de la entrega en 19:00 (= todo el relevo, 0219): estas pruebas no dependen de la
-- hora del día. El corte de las 09:00 se prueba en 219_entrega_unica_corte.sql.
update public.configuracion_servicio
   set banderas = jsonb_set(case when jsonb_typeof(banderas -> 'censo') = 'object' then banderas
                                 else banderas || '{"censo": {}}'::jsonb end,
                            '{censo,entrega_hora_corte}', '"19:00"');

set local role authenticated;
do $$
begin
  for n in 1..8 loop
    perform pg_temp.como(('00000000-0000-0000-0000-000000018' || (600 + n))::uuid);
    if n = 7 then
      assert pg_temp.error_de('select pg_temp.entrar_al_piso(''00000000-0000-0000-0000-0000000186c7'')') like '42501:%',
        'el rotante vencido no entra con su nombre';
      continue;
    end if;
    perform pg_temp.entrar_al_piso(('00000000-0000-0000-0000-0000000186c' || n)::uuid);
  end loop;
end $$;
select pg_temp.como('00000000-0000-0000-0000-000000018609');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000186d1');
select pg_temp.como('00000000-0000-0000-0000-000000018610');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000186e1');

-- ── 4. Quién la cierra ─────────────────────────────────────────────────────────
-- Antes de cerrar: pendiente para todos; solo la guardia que entrega puede.
do $$
declare
  n integer;
  esperado boolean;
  e jsonb;
begin
  for n in 1..8 loop
    perform pg_temp.como(('00000000-0000-0000-0000-000000018' || (600 + n))::uuid);
    if n = 7 then  -- el rotante vencido no entró
      assert pg_temp.error_de('select app.estado_entrega()') like '42501:%', 'nadie ha entrado';
      continue;
    end if;
    e := app.estado_entrega();
    esperado := n in (1, 2, 3);
    assert (e ->> 'puedo_cerrar')::boolean = esperado, format('puedo_cerrar de c%s: %s', n, e);
    assert e -> 'cerrada' = 'null'::jsonb, 'pendiente';
    assert (e -> 'entrega' ->> 'id')::uuid = (select entrega from relevo_s1)
       and (e -> 'recibe' ->> 'id')::uuid = (select recibe from relevo_s1)
       and (e ->> 'corte')::date = (select corte from relevo_s1);
  end loop;
end $$;

-- Rechazados, cada uno con su motivo.
select pg_temp.como('00000000-0000-0000-0000-0000000186f1');
do $$
begin
  assert pg_temp.error_de('select app.fn_entregar_guardia(gen_random_uuid())') like '42501:%[solo_residentes]', 'jefe';
  assert not (app.estado_entrega() ->> 'puedo_cerrar')::boolean, 'el jefe solo ve';
end $$;
select pg_temp.como('00000000-0000-0000-0000-000000018608');
do $$
begin
  assert pg_temp.error_de('select app.fn_entregar_guardia(gen_random_uuid())') like '42501:%[solo_residentes]', 'médico de base';
end $$;
select pg_temp.como('00000000-0000-0000-0000-000000018611');
do $$
begin
  assert pg_temp.error_de('select app.fn_entregar_guardia(gen_random_uuid())') like '42501:%', 'piso sin nombre';
  -- Bloqueada (sin nombre) no lee ni la guardia ni la entrega: primero se elige el nombre.
  assert pg_temp.error_de('select app.estado_entrega()') like '42501:%', 'el piso sin nombre';
end $$;
do $$
declare
  n integer;
  nombre text;
begin
  -- La que recibe (c4), otra guardia (c5), sin guardia (c6).
  foreach n in array array[4, 5, 6] loop
    perform pg_temp.como(('00000000-0000-0000-0000-000000018' || (600 + n))::uuid);
    nombre := (select g.nombre from public.guardias g where g.id = (select entrega from relevo_s1));
    assert pg_temp.error_de('select app.fn_entregar_guardia(gen_random_uuid(), 3)')
      = format('42501: La entrega la cierra la Guardia %s [otra_guardia]', nombre),
      format('c%s: %s', n, pg_temp.error_de('select app.fn_entregar_guardia(gen_random_uuid(), 3)'));
  end loop;
  -- El rotante vencido (c7) no tiene sesión con su nombre.
  perform pg_temp.como('00000000-0000-0000-0000-000000018607');
  assert pg_temp.error_de('select app.fn_entregar_guardia(gen_random_uuid(), 3)') like '42501:%', 'rotante vencido';
end $$;

-- La pantalla mostraba otro relevo (p. ej. pasaron las 19:00): no se registra.
select pg_temp.como('00000000-0000-0000-0000-000000018601');
do $$
declare v record;
begin
  select * into v from relevo_s1;
  assert pg_temp.error_de(format('select app.fn_entregar_guardia(gen_random_uuid(), 3, %L, %L, %L)',
                                 '{}', v.recibe, v.entrega))
    like 'P0001: Cambió el relevo: ahora entrega la Guardia % a la Guardia %[relevo_cambio]', 'relevo de la pantalla';
  assert (select count(*) from public.entregas_guardia) = 0;
end $$;

-- La ausente también puede cerrarla (si está y cierra, vale); el rotante vigente también. Desde
-- 0219 hay una sola entrega por relevo: se comprueba con lo que dice la base antes de cerrar.
select pg_temp.como('00000000-0000-0000-0000-000000018602');
do $$
begin
  assert (app.estado_entrega() ->> 'puedo_cerrar')::boolean, 'ausente';
end $$;
select pg_temp.como('00000000-0000-0000-0000-000000018603');
do $$
begin
  assert (app.estado_entrega() ->> 'puedo_cerrar')::boolean, 'rotante vigente';
end $$;
select pg_temp.como('00000000-0000-0000-0000-000000018601');
-- Un residente de la guardia que entrega cierra; con las guardias que mostraba la pantalla.
do $$
declare
  v record;
  r jsonb;
  e jsonb;
begin
  select * into v from relevo_s1;
  r := app.fn_entregar_guardia('00000000-0000-0000-0000-00000018600a', 5, '{"ingresos": 5}', v.entrega, v.recibe);
  assert (r ->> 'guardia_entrega')::jsonb ->> 'id' = v.entrega::text
     and (r ->> 'guardia_recibe')::jsonb ->> 'id' = v.recibe::text;
  assert (r ->> 'cierre_fuera_del_relevo')::boolean = false;
  -- Ya cerrada: la ven así todos, con las guardias registradas.
  e := app.estado_entrega();
  assert e -> 'cerrada' ->> 'id' = r ->> 'id', 'cerrada';
  insert into hechas values ('c1', r);
end $$;
-- Ya cerrada, nadie más la vuelve a cerrar (una por relevo, 0219): ni la ausente ni el rotante.
select pg_temp.como('00000000-0000-0000-0000-000000018602');
do $$
begin
  assert pg_temp.error_de('select app.fn_entregar_guardia(gen_random_uuid(), 5)')
    like 'P0001: Ya se entregó a las __:__ [ya_entregada]', 'ausente: ya entregada';
  assert not (app.estado_entrega() ->> 'puedo_cerrar')::boolean;
end $$;
select pg_temp.como('00000000-0000-0000-0000-000000018603');
do $$
begin
  assert pg_temp.error_de('select app.fn_entregar_guardia(gen_random_uuid(), 5)') like 'P0001:%[ya_entregada]',
    'rotante: ya entregada';
end $$;
-- El jefe ve la entrega cerrada (la única del relevo).
select pg_temp.como('00000000-0000-0000-0000-0000000186f1');
do $$
declare e jsonb := app.estado_entrega();
begin
  assert e -> 'cerrada' ->> 'id' is not null and not (e ->> 'puedo_cerrar')::boolean;
  assert (select count(*) from public.entregas_guardia) = 1, 'una sola entrega por relevo (0219)';
  assert not exists (select from public.entregas_guardia where cierre_fuera_del_relevo);
end $$;

-- ── 5. Arranque hoy en un servicio nuevo (S3): se cierra el mismo día ──────────
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000186f2');
select app.fn_guardias_iniciar(array['A', 'B', 'C']);
insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
select '00000000-0000-0000-0000-0000000186a1', '00000000-0000-0000-0000-0000000186b3', '00000000-0000-0000-0000-0000000186d1',
       r.entrega, app.dia_de_guardia(now()) - 1
  from app.relevo_para('00000000-0000-0000-0000-0000000186b3', null, now()) r;
do $$
declare s constant uuid := '00000000-0000-0000-0000-0000000186b3';
begin
  -- Hoy cubre la A; ayer (antes del arranque) la C, la anterior en el orden.
  assert pg_temp.dia(s, app.dia_de_guardia(now())) = 'A' and pg_temp.dia(s, app.dia_de_guardia(now()) - 1) = 'C';
  assert pg_temp.relevo(s, now()) in ('C>A', 'A>B');
end $$;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-000000018609');
do $$
declare r jsonb;
begin
  r := app.fn_entregar_guardia(gen_random_uuid(), 0);
  assert (r -> 'guardia_entrega' ->> 'nombre') || '>' || (r -> 'guardia_recibe' ->> 'nombre') in ('C>A', 'A>B'),
    'el día del arranque se cierra';
end $$;

-- ── 6. Cambiar el ancla no reescribe las entregas registradas ──────────────────
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000186f1');
do $$
declare
  s constant uuid := '00000000-0000-0000-0000-0000000186b1';
  c1 jsonb := (select r from hechas where que = 'c1');
begin
  perform app.fn_fijar_rotacion(app.dia_de_guardia(now()),
                                array[pg_temp.g(s, 'D'), pg_temp.g(s, 'A'), pg_temp.g(s, 'B'), pg_temp.g(s, 'C')]);
  assert pg_temp.dia(s, app.dia_de_guardia(now())) = 'D';
  assert (select guardia_entrega_id from public.entregas_guardia where id = (c1 ->> 'id')::uuid)
         = (c1 -> 'guardia_entrega' ->> 'id')::uuid, 'la entrega guarda sus guardias';
end $$;

-- ── 7. Dos unidades ────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-000000018610');
do $$
declare e jsonb; r jsonb;
begin
  e := app.estado_entrega();
  assert (e ->> 'puedo_cerrar')::boolean and e -> 'cerrada' = 'null'::jsonb, 'la vecina: pendiente y puede';
  -- La misma clave que usó la unidad A es otra entrega aquí, con sus guardias.
  r := app.fn_entregar_guardia('00000000-0000-0000-0000-00000018600a', 2);
  assert (select servicio_id from public.entregas_guardia where id = (r ->> 'id')::uuid) = '00000000-0000-0000-0000-0000000186b4';
  assert (select count(*) from public.entregas_guardia) = 1, 'no ve las de la unidad A';
  assert not exists (select from public.guardia_rotaciones where servicio_id <> '00000000-0000-0000-0000-0000000186b4');
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000186f3');
do $$
begin
  assert (app.estado_entrega() -> 'cerrada' ->> 'pacientes')::integer = 2, 'el jefe vecino ve solo la suya';
  assert (select count(*) from public.entregas_guardia) = 1;
end $$;
-- La unidad A no ve la de la vecina; su estado sigue con su propia entrega.
select pg_temp.como('00000000-0000-0000-0000-0000000186f1');
do $$
begin
  assert (select count(*) from public.entregas_guardia) = 1, 'una sola entrega por relevo (0219)';
  assert (app.estado_entrega() -> 'cerrada' ->> 'pacientes')::integer = 5;
end $$;
-- Sin sesión del servicio no hay estado.
select pg_temp.como(null);
do $$
begin
  assert pg_temp.error_de('select app.estado_entrega()') like '42501:%';
end $$;

rollback;
