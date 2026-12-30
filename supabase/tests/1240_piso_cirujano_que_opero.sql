-- Pruebas de 1240 (Piso): el cirujano es QUIEN OPERÓ (cirugias.cirujano_id), nunca quien llenó el
-- cierre (cirugias.cerrada_por), en los cuatro lugares: las cirugías que ofrece el ingreso
-- (datos_para_ingreso), el tratante y el suplente del ingreso posquirúrgico (fn_ingresar_paciente),
-- la entrega de guardia (cirugia_guardia) y las cirugías del día previo (censo_del_dia).
--  1. Opera el médico A y cierra un residente → A.
--  2. Opera A y cierra el médico B → A, no B.
--  3. Suplencia: el suplente es quien operó; el tratante, el titular.
--  4. Sin cirujano (cierre un médico B válido como tratante) → vacío; se ingresa eligiendo al
--     tratante a mano y, sin elegirlo, queda sin tratante.
--  5. Dos unidades: la vecina no ve ni toca nada. Datos ficticios.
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
create or replace function pg_temp.u(t text) returns uuid language sql immutable as $$
  select ('00000000-0000-0000-0000-000001240' || t)::uuid $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  (pg_temp.u('aa1'), 'Hospital de prueba 1240 A'), (pg_temp.u('aa2'), 'Hospital de prueba 1240 B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('bb1'), pg_temp.u('aa1'), 'Ortopedia 1240 A', 'ortopedia'),
  (pg_temp.u('bb2'), pg_temp.u('aa2'), 'Ortopedia 1240 B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 10, '{}' from public.servicios where id in (pg_temp.u('bb1'), pg_temp.u('bb2'));
insert into auth.users (id, is_anonymous) values (pg_temp.u('dd1'), true), (pg_temp.u('dd2'), true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c01'), pg_temp.u('aa1'), pg_temp.u('bb1'), 'medico_base', 'Dr. Prueba 1240 Opera A'),
  (pg_temp.u('c02'), pg_temp.u('aa1'), pg_temp.u('bb1'), 'medico_base', 'Dr. Prueba 1240 Cierra B'),
  (pg_temp.u('c03'), pg_temp.u('aa1'), pg_temp.u('bb1'), 'medico_base', 'Dr. Prueba 1240 Titular C'),
  (pg_temp.u('c04'), pg_temp.u('aa1'), pg_temp.u('bb1'), 'residente', 'Res Prueba 1240 A'),
  (pg_temp.u('c11'), pg_temp.u('aa2'), pg_temp.u('bb2'), 'medico_base', 'Dr. Prueba 1240 Vecino'),
  (pg_temp.u('c14'), pg_temp.u('aa2'), pg_temp.u('bb2'), 'residente', 'Res Prueba 1240 Vecino');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select id, unidad_id, servicio_id, null, 'R2' from public.personal
 where id in (pg_temp.u('c04'), pg_temp.u('c14'));
create temp table tok as select app.crear_enlace_piso(pg_temp.u('bb1')) as a,
                                app.crear_enlace_piso(pg_temp.u('bb2')) as b;
select (app.canjear_enlace((select a from tok), pg_temp.u('dd1'), null, null)).id;
select (app.canjear_enlace((select b from tok), pg_temp.u('dd2'), null, null)).id;

-- Cada caso: quién operó, quién cerró y lo que Piso debe decir.
create temp table casos (n int primary key, caso text, servicio uuid, opero uuid, cerro uuid, cirujano text);
insert into casos values
  (1, 'cierra un residente',       pg_temp.u('bb1'), pg_temp.u('c01'), pg_temp.u('c04'), 'Dr. Prueba 1240 Opera A'),
  (2, 'cierra otro médico',        pg_temp.u('bb1'), pg_temp.u('c01'), pg_temp.u('c02'), 'Dr. Prueba 1240 Opera A'),
  (3, 'suplencia',                 pg_temp.u('bb1'), pg_temp.u('c01'), pg_temp.u('c02'), 'Dr. Prueba 1240 Opera A'),
  (4, 'sin cirujano, a mano',      pg_temp.u('bb1'), null,             pg_temp.u('c02'), null),
  (5, 'sin cirujano ni tratante',  pg_temp.u('bb1'), null,             pg_temp.u('c02'), null),
  (6, 'vecina',                    pg_temp.u('bb2'), pg_temp.u('c11'), pg_temp.u('c14'), 'Dr. Prueba 1240 Vecino');
insert into public.pacientes (id, unidad_id, servicio_id, nombre_completo, nss, agregado)
select pg_temp.u('e0' || c.n), s.unidad_id, s.id, 'Paciente Prueba 1240 ' || c.n, '124000001' || c.n, '1M2000OR'
  from casos c join public.servicios s on s.id = c.servicio;
insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, origen, estado,
                             procedimiento_realizado_texto, procedimiento_realizado_cie9,
                             diagnostico_texto, diagnostico_cie10, fue_la_planeada, sangrado_ml,
                             cirujano_id, cerrada_por, entrada_quirofano, salida_quirofano, cerrada_en)
select pg_temp.u('f0' || c.n), s.unidad_id, s.id, pg_temp.u('e0' || c.n), 'urgencia', 'realizada',
       'Osteosíntesis de prueba', '79.36', 'Fractura expuesta de prueba', 'T14.2', true, 50,
       c.opero, c.cerro, now() - interval '3 hours', now() - interval '2 hours', now() - interval '2 hours'
  from casos c join public.servicios s on s.id = c.servicio;

-- Mueve las cirugías de la prueba a un instante (como superusuario, sin disparadores).
create or replace function pg_temp.mover(en timestamptz) returns void
language plpgsql as $$
begin
  alter table public.cirugias disable trigger user;
  update public.cirugias set entrada_quirofano = en, salida_quirofano = en, cerrada_en = en
   where id in (select pg_temp.u('f0' || n) from casos);
  alter table public.cirugias enable trigger user;
end $$;
-- Ingreso posquirúrgico del caso n, con lo que elige quien captura.
create or replace function pg_temp.ingresar(n int, tratante uuid default null, suplido boolean default false)
returns jsonb language sql as $$
  select app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Paciente Prueba 1240 ' || n, p_via_ingreso => 'posquirurgico',
    p_nss => '124000001' || n, p_agregado => '1M2000OR', p_diagnostico_cie10 => 'T14.2',
    p_diagnostico_texto => 'Fractura expuesta de prueba', p_cirugia_id => pg_temp.u('f0' || n),
    p_medico_tratante_id => tratante, p_tratante_suplido => suplido)
$$;
grant execute on all functions in schema pg_temp to public;
grant select on casos to authenticated;

set local role authenticated;
select pg_temp.como(pg_temp.u('dd2'));
select pg_temp.entrar_al_piso(pg_temp.u('c14'));
select pg_temp.como(pg_temp.u('dd1'));
select pg_temp.entrar_al_piso(pg_temp.u('c04'));

-- ── 1. Las cirugías que ofrece el ingreso ──────────────────────────────────────────────
do $$
declare c record; x jsonb; d jsonb := app.datos_para_ingreso() -> 'cirugias';
begin
  assert jsonb_array_length(d) = 5, 'A ve sus cinco cirugías: ' || d::text;
  for c in select * from casos where servicio = pg_temp.u('bb1') loop
    select y into x from jsonb_array_elements(d) y where (y ->> 'id')::uuid = pg_temp.u('f0' || c.n);
    assert x -> 'cirujano' ->> 'nombre' is not distinct from c.cirujano
       and (x -> 'cirujano' ->> 'id')::uuid is not distinct from c.opero, c.caso || ' (ingreso): ' || coalesce(x::text, '∅');
  end loop;
end $$;

-- ── 2. La vecina no ve ni toca las de A ────────────────────────────────────────────────
select pg_temp.como(pg_temp.u('dd2'));
do $$
declare e text; d jsonb := app.datos_para_ingreso() -> 'cirugias';
begin
  assert jsonb_array_length(d) = 1 and (d -> 0 ->> 'id')::uuid = pg_temp.u('f06')
     and d -> 0 -> 'cirujano' ->> 'nombre' = 'Dr. Prueba 1240 Vecino', 'la vecina solo ve la suya: ' || d::text;
  e := pg_temp.error_de('select pg_temp.ingresar(1)');
  assert e = '22023: La cirugía no es de este paciente', e;
end $$;

-- ── 3. El ingreso posquirúrgico ────────────────────────────────────────────────────────
select pg_temp.como(pg_temp.u('dd1'));
do $$
declare r jsonb; e text; s public.estancias;
begin
  r := pg_temp.ingresar(1);
  assert (r ->> 'medico_tratante_id')::uuid = pg_temp.u('c01'), 'cierra un residente: tratante quien operó: ' || r::text;
  r := pg_temp.ingresar(2);
  assert (r ->> 'medico_tratante_id')::uuid = pg_temp.u('c01'), 'cierra otro médico: tratante quien operó: ' || r::text;

  -- Suplencia: quien operó no puede ser su propio titular; quien cerró no cuenta.
  e := pg_temp.error_de(format('select pg_temp.ingresar(3, %L, true)', pg_temp.u('c01')));
  assert e like '22023:%distintos%', e;
  r := pg_temp.ingresar(3, pg_temp.u('c03'), true);
  select * into s from public.estancias where id = (r ->> 'estancia_id')::uuid;
  assert s.medico_tratante_id = pg_temp.u('c03') and s.suplente_de_id = pg_temp.u('c03')
     and s.suplente_cirujano_id = pg_temp.u('c01'), 'suplencia: el suplente es quien operó: ' || s::text;

  -- Sin cirujano: no se cae en quien cerró; el tratante se elige a mano o queda sin asignar.
  r := pg_temp.ingresar(4, pg_temp.u('c03'));
  assert r ->> 'resultado' = 'creada' and (r ->> 'medico_tratante_id')::uuid = pg_temp.u('c03'), 'a mano: ' || r::text;
  r := pg_temp.ingresar(5);
  assert r ->> 'resultado' = 'creada' and r ->> 'medico_tratante_id' is null, 'sin tratante, no quien cerró: ' || r::text;
end $$;
select pg_temp.como(pg_temp.u('dd2'));
do $$
declare r jsonb := pg_temp.ingresar(6);
begin
  assert (r ->> 'medico_tratante_id')::uuid = pg_temp.u('c11'), 'la vecina, con su cirujano: ' || r::text;
end $$;

-- ── 4. La entrega de guardia ───────────────────────────────────────────────────────────
reset role;
select pg_temp.como(pg_temp.u('dd1'));
select pg_temp.mover((select p.desde + (least(p.hasta, now()) - p.desde) / 2 from app.periodo_de_la_entrega() p));
set local role authenticated;
create or replace function pg_temp.revisar_entrega(serv uuid) returns void
language plpgsql as $$
declare c record; x jsonb; g jsonb := app.entrega_de_guardia();
begin
  for c in select * from casos where servicio = serv loop
    select f -> 'cirugia_guardia' into x
      from jsonb_array_elements(g -> 'secciones') sec, jsonb_array_elements(sec -> 'pacientes') f
     where sec ->> 'clave' = 'posoperados' and (f -> 'cirugia_guardia' ->> 'cirugia_id')::uuid = pg_temp.u('f0' || c.n);
    assert x is not null and x ->> 'cirujano' is not distinct from c.cirujano, c.caso || ' (entrega): ' || coalesce(x::text, '∅');
  end loop;
end $$;
select pg_temp.revisar_entrega(pg_temp.u('bb1'));
select pg_temp.como(pg_temp.u('dd2'));
select pg_temp.revisar_entrega(pg_temp.u('bb2'));
do $$
begin
  assert app.entrega_de_guardia()::text !~ 'Paciente Prueba 1240 [1-5]'
     and app.entrega_de_guardia()::text not like '%1240 Opera A%', 'la entrega de la vecina no trae nada de A';
end $$;

-- ── 5. Las cirugías del día previo del censo (también el impreso) ──────────────────────
reset role;
select pg_temp.como(pg_temp.u('dd1'));
select pg_temp.mover(app.guardia_desde() - interval '3 hours');
set local role authenticated;
create or replace function pg_temp.revisar_censo(serv uuid) returns void
language plpgsql as $$
declare c record; x jsonb; d jsonb := app.censo_del_dia() -> 'cirugias_dia_previo';
begin
  assert jsonb_array_length(d) = (select count(*) from casos where servicio = serv), 'solo las propias: ' || d::text;
  for c in select * from casos where servicio = serv loop
    select y into x from jsonb_array_elements(d) y where (y ->> 'cirugia_id')::uuid = pg_temp.u('f0' || c.n);
    assert x is not null and x ->> 'cirujano' is not distinct from c.cirujano, c.caso || ' (censo): ' || coalesce(x::text, '∅');
  end loop;
end $$;
select pg_temp.revisar_censo(pg_temp.u('bb1'));
select pg_temp.como(pg_temp.u('dd2'));
select pg_temp.revisar_censo(pg_temp.u('bb2'));

rollback;
