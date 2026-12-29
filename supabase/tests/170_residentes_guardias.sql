-- Pruebas de 0171–0175: residentes y médicos de base aparte (identidad común, datos propios 1:1,
-- restricciones que impiden mezclar tipos) y sistema de guardias (catálogo, asignación con
-- vigencia, rotación en orden fijo desde una fecha de arranque, ausencias, relevo de las 07:00).
-- Sin depender de la hora: los días e instantes son fijos (cruces de medianoche, de las 07:00,
-- de mes y de año) y lo relativo a "hoy" se calcula con app.dia_de_guardia(now()).
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.debe_fallar(consulta text, motivo text) returns void
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return;
  end;
  raise exception 'Debió fallar: %', motivo;
end $$;

create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;

-- Ids de los nombres de la prueba.
create or replace function pg_temp.id(nombre text) returns uuid
language sql as $$ select id from public.personal where nombre_completo = nombre $$;
create or replace function pg_temp.g(nombre text) returns uuid
language sql as $$ select id from public.guardias
                    where servicio_id = '00000000-0000-0000-0000-0000000170b1' and guardias.nombre = g.nombre $$;
-- Nombres de la cobertura, separados por coma.
create or replace function pg_temp.nombres(j jsonb) returns text
language sql as $$ select coalesce(string_agg(x ->> 'nombre', ',' order by o), '')
                     from jsonb_array_elements(j) with ordinality t (x, o) $$;

-- Baja como la hace la app: update de activo con la sesión del jefe (RLS).
create or replace function pg_temp.filas_baja(nombres text[]) returns bigint
language plpgsql as $$
declare n bigint;
begin
  update public.personal set activo = false where nombre_completo = any (nombres);
  get diagnostics n = row_count;
  return n;
end $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000170a1', 'Hospital guardias A'),
  ('00000000-0000-0000-0000-0000000170a2', 'Hospital guardias B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000170b1', '00000000-0000-0000-0000-0000000170a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000170b2', '00000000-0000-0000-0000-0000000170a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id) values
  ('00000000-0000-0000-0000-0000000170b1', '00000000-0000-0000-0000-0000000170a1'),
  ('00000000-0000-0000-0000-0000000170b2', '00000000-0000-0000-0000-0000000170a2');
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000170f1', false), ('00000000-0000-0000-0000-0000000170f2', false),
  ('00000000-0000-0000-0000-0000000170d1', true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000170c1', '00000000-0000-0000-0000-0000000170a1',
   '00000000-0000-0000-0000-0000000170b1', 'jefe', 'Jefe Guardias A', '00000000-0000-0000-0000-0000000170f1'),
  ('00000000-0000-0000-0000-0000000170c2', '00000000-0000-0000-0000-0000000170a2',
   '00000000-0000-0000-0000-0000000170b2', 'jefe', 'Jefe Guardias B', '00000000-0000-0000-0000-0000000170f2');

grant execute on all functions in schema pg_temp to public;

-- ── 1. Identidad común, datos propios aparte ───────────────────────────────────
do $$
begin
  assert not exists (select from information_schema.columns
                      where table_schema = 'public' and table_name = 'personal'
                        and column_name in ('matricula', 'grado', 'turno', 'orden_rol', 'acceso_hasta')),
    'personal ya no guarda campos propios de un tipo';
end $$;

-- Alta completa por las funciones del jefe.
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000170f1');
select app.fn_guardias_iniciar(array['A', 'B', 'C', 'D']);
select app.fn_alta_medico_base('Dr. Base Uno', '17000001', 'matutino', true);
select app.fn_alta_medico_base('Dra. Base Dos', '17000002', 'nocturno', false);
select app.fn_alta_residente('Res Uno', 'R1', pg_temp.g('A'));
select app.fn_alta_residente('Res Dos', 'R2', pg_temp.g('A'), '17100002');
select app.fn_alta_residente('Res Cuatro', 'R4', pg_temp.g('A'));
select app.fn_alta_residente('Res Rotante', 'R2', pg_temp.g('B'), null, true, app.fecha_merida(now()) + 30);
select app.fn_alta_residente('Res Inactivo', 'R3', pg_temp.g('A'));
select app.fn_alta_residente('Res Siete', 'R7', pg_temp.g('C'));  -- R5–R8 (0176)
do $$
begin
  assert (select count(*) from public.medicos_base where servicio_id = app.servicio_id()) = 2;
  assert (select orden_rol from public.medicos_base where personal_id = pg_temp.id('Dr. Base Uno')) = 1,
    'entra al rol al final';
  assert (select orden_rol from public.medicos_base where personal_id = pg_temp.id('Dra. Base Dos')) is null;
  assert (select rotante and fin_rotacion is not null from public.residentes
           where personal_id = pg_temp.id('Res Rotante')), 'rotante con fecha de fin';
  assert (select count(*) from public.guardia_asignaciones where anulado_en is null) = 6,
    'todo residente nace con su guardia';
  assert (select grado || '·' || guardia from public.personal_lista where nombre_completo = 'Res Dos') = 'R2·A',
    'la lista de nombres dice grado y guardia';
end $$;
select pg_temp.debe_fallar($q$select app.fn_alta_residente('Sin Guardia', 'R1', null)$q$, 'residente sin guardia');
select pg_temp.debe_fallar($q$select app.fn_alta_residente('Grado Nueve', 'R9', pg_temp.g('A'))$q$, 'más allá de R8');
select pg_temp.debe_fallar($q$select app.fn_alta_medico_base('Repetida', '17100002')$q$,
  'matrícula de un residente para un médico de base');
select pg_temp.debe_fallar($q$select app.fn_alta_residente('Fin pasado', 'R1', pg_temp.g('A'), null, true,
                                app.fecha_merida(now()) - 1)$q$, 'rotación que ya terminó');
-- Un residente no pierde su guardia: se cambia, no se quita.
select pg_temp.debe_fallar($q$select app.fn_asignar_guardia(pg_temp.id('Res Uno'), null)$q$, 'quitar la guardia');
reset role;
do $$
begin
  assert app.detalle_persona(pg_temp.id('Res Dos')) = 'R2 · Guardia A';
  assert app.detalle_persona(pg_temp.id('Dr. Base Uno')) is null;
end $$;

-- Restricciones de la base (dueño, sin RLS): ningún tipo guarda campos del otro.
select pg_temp.debe_fallar(
  $q$insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
     values ((select id from public.personal where nombre_completo = 'Res Uno'),
             '00000000-0000-0000-0000-0000000170a1', '00000000-0000-0000-0000-0000000170b1', '17999999')$q$,
  'datos de médico de base para un residente');
select pg_temp.debe_fallar(
  $q$insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
     values ('00000000-0000-0000-0000-0000000170c1', '00000000-0000-0000-0000-0000000170a1',
             '00000000-0000-0000-0000-0000000170b1', 'R1')$q$, 'datos de residente para el jefe');
select pg_temp.debe_fallar(
  $q$update public.personal set tipo = 'medico_base' where nombre_completo = 'Res Uno'$q$,
  'cambiar de tipo con datos propios');
select pg_temp.debe_fallar(
  $q$update public.residentes set fin_rotacion = '2030-01-01', rotante = false
      where personal_id = (select id from public.personal where nombre_completo = 'Res Uno')$q$,
  'fecha de fin sin ser rotante');
select pg_temp.debe_fallar(
  $q$update public.residentes set personal_id = (select id from public.personal where nombre_completo = 'Res Dos')
      where personal_id = (select id from public.personal where nombre_completo = 'Res Uno')$q$,
  'cambiar la persona de los datos');
-- Al confirmar: un residente o un médico de base sin su fila propia no existe.
do $$
begin
  begin
    insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo) values
      ('00000000-0000-0000-0000-0000000170a1', '00000000-0000-0000-0000-0000000170b1', 'residente', 'Res Incompleto');
    set constraints public.datos_propios immediate;
    raise exception 'no falló';
  exception when check_violation then null;
  end;
  begin
    insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo) values
      ('00000000-0000-0000-0000-0000000170a1', '00000000-0000-0000-0000-0000000170b1', 'medico_base', 'Base Incompleto');
    set constraints public.datos_propios immediate;
    raise exception 'no falló';
  exception when check_violation then null;
  end;
end $$;
set constraints public.datos_propios deferred;

-- ── 2. Día de guardia (07:00 a 07:00 de Mérida, UTC−6) ─────────────────────────
do $$
begin
  assert app.dia_de_guardia('2026-11-30 06:59:59-06') = '2026-11-29', '06:59 aún es la guardia de ayer';
  assert app.dia_de_guardia('2026-11-30 07:00:00-06') = '2026-11-30', 'a las 07:00 empieza la de hoy';
  assert app.dia_de_guardia('2026-11-30 23:59:00-06') = '2026-11-30';
  assert app.dia_de_guardia('2026-12-01 00:10:00-06') = '2026-11-30', 'medianoche no corta la guardia';
  assert app.dia_de_guardia('2026-12-01 06:00:00-06') = '2026-11-30', 'cruce de mes';
  assert app.dia_de_guardia('2026-12-01 07:05:00-06') = '2026-12-01';
  assert app.dia_de_guardia('2027-01-01 06:59:00-06') = '2026-12-31', 'cruce de año';
  assert app.dia_de_guardia('2027-01-01 07:00:00-06') = '2027-01-01';
  assert app.dia_de_guardia('2026-12-01 05:30:00Z') = '2026-11-30', 'la zona del instante no importa';
end $$;

-- ── 3. Rotación: orden fijo desde una fecha de arranque, sin saltar ────────────
-- (Como dueño con la sesión del jefe: las funciones internas no se conceden a authenticated.)
select pg_temp.como('00000000-0000-0000-0000-0000000170f1');
select app.fn_fijar_rotacion('2026-12-30', array[pg_temp.g('A'), pg_temp.g('B'), pg_temp.g('C'), pg_temp.g('D')]);
do $$
declare s uuid := '00000000-0000-0000-0000-0000000170b1';
begin
  -- fn_guardias_iniciar ancló hoy; ahora el ancla es el 30 dic (A ese día) y sustituye a la de hoy.
  assert (select nombre from app.guardia_del_dia(s, '2026-12-30')) = 'A';
  assert (select nombre from app.guardia_del_dia(s, '2026-12-31')) = 'B';
  assert (select nombre from app.guardia_del_dia(s, '2027-01-01')) = 'C', 'cruce de año';
  assert (select nombre from app.guardia_del_dia(s, '2027-01-02')) = 'D';
  assert (select nombre from app.guardia_del_dia(s, '2027-01-03')) = 'A', 'vuelve a empezar';
  assert (select nombre from app.guardia_del_dia(s, '2027-03-01')) =
         (array['A', 'B', 'C', 'D'])[(('2027-03-01'::date - '2026-12-30'::date) % 4) + 1], 'meses después';
end $$;
-- El arranque es un ancla (0186): la fecha fija la fase y la rotación se calcula hacia adelante y
-- hacia atrás. Anclar en el 2 de enero con [B, A] rige ya (desde el relevo de hoy), también
-- para los días anteriores al ancla.
select app.fn_fijar_rotacion('2027-01-02', array[pg_temp.g('B'), pg_temp.g('A')]);
do $$
declare
  s uuid := '00000000-0000-0000-0000-0000000170b1';
  hoy date := app.dia_de_guardia(now());
begin
  assert (select nombre from app.guardia_del_dia(s, '2027-01-02')) = 'B';
  assert (select nombre from app.guardia_del_dia(s, '2027-01-03')) = 'A';
  assert (select nombre from app.guardia_del_dia(s, '2027-01-04')) = 'B';
  assert (select nombre from app.guardia_del_dia(s, '2027-01-01')) = 'A', 'hacia atrás del ancla';
  assert (select nombre from app.guardia_del_dia(s, hoy)) =
         (array['B', 'A'])[((((hoy - '2027-01-02'::date) % 2) + 2) % 2) + 1], 'hoy, por la fase';
  -- Una sola fila vigente: la de antes quedó anulada (historia), con la fecha del ancla.
  assert (select count(*) from public.guardia_rotaciones where servicio_id = s and anulado_en is null) = 1;
  assert (select ancla from public.guardia_rotaciones where servicio_id = s and anulado_en is null) = '2027-01-02';
  assert (select desde from public.guardia_rotaciones where servicio_id = s and anulado_en is null) = hoy - 1,
    'rige desde el relevo de hoy (ayer entregó la anterior en el orden)';
end $$;
select app.fn_fijar_rotacion('2026-12-30', array[pg_temp.g('A'), pg_temp.g('B'), pg_temp.g('C'), pg_temp.g('D')]);
select pg_temp.debe_fallar($q$select app.fn_fijar_rotacion('2026-12-30', array[pg_temp.g('A'), pg_temp.g('A')])$q$,
  'guardia repetida en la rotación');

-- ── 4. Cobertura y ausencias ───────────────────────────────────────────────────
reset role;
update public.personal set activo = false where nombre_completo = 'Res Inactivo';
-- Las asignaciones nacieron "hoy": para los días fijos de la prueba se adelantan (dueño).
alter table public.guardia_asignaciones disable trigger antes;
update public.guardia_asignaciones set desde = '2026-12-01' where servicio_id = '00000000-0000-0000-0000-0000000170b1';
alter table public.guardia_asignaciones enable trigger antes;
update public.residentes set fin_rotacion = '2027-01-01' where personal_id = pg_temp.id('Res Rotante');
insert into public.ausentismos (unidad_id, servicio_id, personal_id, tipo, desde, hasta) values
  ('00000000-0000-0000-0000-0000000170a1', '00000000-0000-0000-0000-0000000170b1', pg_temp.id('Res Cuatro'),
   'vacaciones', '2026-12-30', '2027-01-05');
do $$
declare
  s uuid := '00000000-0000-0000-0000-0000000170b1';
  c jsonb;
begin
  c := app.cobertura_guardia(s, '2026-12-30');
  assert c -> 'guardia' ->> 'nombre' = 'A';
  assert pg_temp.nombres(c -> 'cubren') = 'Res Dos,Res Uno', 'de mayor a menor grado: ' || (c -> 'cubren')::text;
  assert pg_temp.nombres(c -> 'faltan') = 'Res Cuatro', 'el de vacaciones falta';
  assert c -> 'faltan' -> 0 ->> 'motivo' = 'vacaciones' and c -> 'faltan' -> 0 ->> 'hasta' = '2027-01-05';
  -- El inactivo no aparece en ningún lado.
  assert not (c::text like '%Res Inactivo%');
  -- 7 ene (A otra vez; la ausencia terminó el 5): Res Cuatro sí cubre.
  c := app.cobertura_guardia(s, '2027-01-07');
  assert pg_temp.nombres(c -> 'cubren') = 'Res Cuatro,Res Dos,Res Uno', (c -> 'cubren')::text;
  -- El rotante cubre B el 31 dic; su rotación termina el 1 de enero, así que el 4 (B) ya no.
  assert pg_temp.nombres(app.cobertura_guardia(s, '2026-12-31') -> 'cubren') = 'Res Rotante';
  assert app.cobertura_guardia(s, '2027-01-04') -> 'guardia' ->> 'nombre' = 'B'
     and pg_temp.nombres(app.cobertura_guardia(s, '2027-01-04') -> 'cubren') = '', 'rotante fuera';
  -- Antes del ancla también hay guardia: el ciclo se extiende hacia atrás (0186).
  assert app.cobertura_guardia(s, '2020-01-01') -> 'guardia' ->> 'nombre' =
         (array['A', 'B', 'C', 'D'])[(((('2020-01-01'::date - '2026-12-30'::date) % 4) + 4) % 4) + 1];
end $$;

-- Cambio de guardia con historia: Res Uno pasa a C desde el 2 de enero.
select pg_temp.como('00000000-0000-0000-0000-0000000170f1');
select app.fn_asignar_guardia(pg_temp.id('Res Uno'), pg_temp.g('C'), '2027-01-02');
do $$
declare s uuid := '00000000-0000-0000-0000-0000000170b1';
begin
  assert (select count(*) from public.guardia_asignaciones where residente_id = pg_temp.id('Res Uno')) = 2,
    'la anterior se cierra, no se borra';
  assert (select hasta from public.guardia_asignaciones
           where residente_id = pg_temp.id('Res Uno') and guardia_id = pg_temp.g('A')) = '2027-01-01';
  assert pg_temp.nombres(app.cobertura_guardia(s, '2026-12-30') -> 'cubren') = 'Res Dos,Res Uno', 'el pasado igual';
  -- 5 ene = C (rotación del 30 dic): ya lo cubre Res Uno.
  assert pg_temp.nombres(app.cobertura_guardia(s, '2027-01-05') -> 'cubren') = 'Res Siete,Res Uno', 'R7 antes que R1';
  assert app.guardia_de(pg_temp.id('Res Uno'), '2027-01-03') = 'C'
     and app.guardia_de(pg_temp.id('Res Uno'), '2027-01-01') = 'A';
end $$;

-- ── 5. La respuesta única: guardia del instante y relevo de las 07:00 ──────────
do $$
declare r jsonb;
begin
  -- 31 dic 06:40 (aún guardia del 30, A): el relevo es a las 07:00 del 31; entrega A, recibe B.
  r := app.guardia_en('2026-12-31 06:40-06');
  assert r -> 'actual' ->> 'dia' = '2026-12-30' and r -> 'actual' -> 'guardia' ->> 'nombre' = 'A';
  assert r -> 'relevo' -> 'entrega' -> 'guardia' ->> 'nombre' = 'A'
     and r -> 'relevo' -> 'recibe' -> 'guardia' ->> 'nombre' = 'B', r::text;
  assert (r -> 'relevo' ->> 'corte')::timestamptz = '2026-12-31 07:00-06';
  -- 08:15 del 31: ya es la guardia B; el relevo más cercano sigue siendo el de las 07:00.
  r := app.guardia_en('2026-12-31 08:15-06');
  assert r -> 'actual' -> 'guardia' ->> 'nombre' = 'B'
     and r -> 'relevo' -> 'entrega' -> 'guardia' ->> 'nombre' = 'A';
  -- 20:00 del 31: el próximo relevo (1 ene 07:00, cruce de año): entrega B, recibe C.
  r := app.guardia_en('2026-12-31 20:00-06');
  assert r -> 'relevo' -> 'entrega' -> 'guardia' ->> 'nombre' = 'B'
     and r -> 'relevo' -> 'recibe' -> 'guardia' ->> 'nombre' = 'C', r::text;
  -- 00:10 del 1 de enero: sigue la guardia B del 31.
  r := app.guardia_en('2027-01-01 00:10-06');
  assert r -> 'actual' ->> 'dia' = '2026-12-31' and r -> 'actual' -> 'guardia' ->> 'nombre' = 'B';
  -- Quien entrega: los presentes; quien falta por ausencia se ve.
  r := app.guardia_en('2026-12-31 07:20-06');
  assert pg_temp.nombres(r -> 'relevo' -> 'entrega' -> 'cubren') = 'Res Dos,Res Uno'
     and pg_temp.nombres(r -> 'relevo' -> 'entrega' -> 'faltan') = 'Res Cuatro';
  assert (r ->> 'configurada')::boolean;
end $$;

-- ── 5b. La entrega guarda qué guardia entregó y cuál recibió (0177) ────────────
do $$
declare
  e public.entregas_guardia;
begin
  -- 31 dic 06:40: entrega la A (30 dic) y recibe la B (31 dic), según la rotación del 30.
  insert into public.entregas_guardia
    (unidad_id, servicio_id, clave_idempotencia, guardia_desde, entrega_por, recibe_id, pacientes, entregada_en)
  values ('00000000-0000-0000-0000-0000000170a1', '00000000-0000-0000-0000-0000000170b1', gen_random_uuid(),
          '2026-12-30 07:00-06', pg_temp.id('Res Dos'), pg_temp.id('Dr. Base Uno'), 3, '2026-12-31 06:40-06')
  returning * into e;
  assert e.guardia_entrega_id = pg_temp.g('A') and e.guardia_recibe_id = pg_temp.g('B'),
    'la entrega guarda las guardias del relevo';
  -- 20:00 del 31: el relevo es el del 1 de enero (cruce de año): B entrega, C recibe.
  insert into public.entregas_guardia
    (unidad_id, servicio_id, clave_idempotencia, guardia_desde, entrega_por, recibe_id, pacientes, entregada_en,
     guardia_entrega_id, guardia_recibe_id)
  values ('00000000-0000-0000-0000-0000000170a1', '00000000-0000-0000-0000-0000000170b1', gen_random_uuid(),
          '2026-12-31 07:00-06', pg_temp.id('Res Dos'), pg_temp.id('Dr. Base Uno'), 0, '2026-12-31 20:00-06',
          pg_temp.g('D'), pg_temp.g('D'))
  returning * into e;
  assert e.guardia_entrega_id = pg_temp.g('B') and e.guardia_recibe_id = pg_temp.g('C'),
    'las pone la base, no quien inserta';
  begin
    update public.entregas_guardia set guardia_recibe_id = null where id = e.id;
    raise exception 'la entrega cambió';
  exception when sqlstate 'P0001' then
    if sqlerrm = 'la entrega cambió' then raise; end if;
  end;
end $$;

-- ── 6. Catálogo: agregar y desactivar sin borrar; la rotación sigue sin saltar ─
do $$
declare
  s uuid := '00000000-0000-0000-0000-0000000170b1';
  hoy date := app.dia_de_guardia(now());
  guardia_hoy text;
  e uuid;
begin
  -- Rotación que rige hoy: A, B, C, D desde hace 2 días (hoy = C).
  perform app.fn_fijar_rotacion(hoy - 2, array[pg_temp.g('A'), pg_temp.g('B'), pg_temp.g('C'), pg_temp.g('D')]);
  assert (select nombre from app.guardia_del_dia(s, hoy)) = 'C';
  e := app.fn_guardia_crear('E');
  assert (select nombre from app.guardia_del_dia(s, hoy)) = 'C', 'hoy no cambia';
  assert (select nombre from app.guardia_del_dia(s, hoy + 1)) = 'D', 'mañana sigue el orden';
  assert (select nombre from app.guardia_del_dia(s, hoy + 2)) = 'E', 'la nueva entra al final';
  assert (select nombre from app.guardia_del_dia(s, hoy + 3)) = 'A';
  -- Desactivar D: mañana cubre la que le seguía (E); nada se borra.
  perform app.fn_guardia_activa(pg_temp.g('D'), false);
  assert (select nombre from app.guardia_del_dia(s, hoy)) = 'C';
  assert (select nombre from app.guardia_del_dia(s, hoy + 1)) = 'E';
  assert (select nombre from app.guardia_del_dia(s, hoy + 2)) = 'A';
  assert exists (select from public.guardias where id = pg_temp.g('D') and not activa);
  -- Reactivarla la pone al final del orden que se ve en pantalla (el que empieza en el ancla:
  -- A, B, C, E, D; 0186): como hoy es C, mañana E y luego D.
  perform app.fn_guardia_activa(pg_temp.g('D'), true);
  assert (select string_agg(nombre, ',' order by d) from generate_series(1, 5) d,
            lateral app.guardia_del_dia(s, hoy + d)) = 'E,D,A,B,C', 'D vuelve al final';
  assert (select orden from public.guardia_rotaciones
           where servicio_id = s and anulado_en is null and desde = hoy + 1)
         = array[pg_temp.g('A'), pg_temp.g('B'), pg_temp.g('C'), pg_temp.g('E'), pg_temp.g('D')],
    'el orden guardado empieza en el ancla';
  perform app.fn_guardia_renombrar(pg_temp.g('E'), 'E1');
  assert (select nombre from app.guardia_del_dia(s, hoy + 1)) = 'E1';
  -- Calendario del jefe.
  assert jsonb_array_length(app.calendario_guardias(hoy, hoy + 27)) = 28;
end $$;
select pg_temp.debe_fallar($q$select app.fn_guardia_crear('a')$q$, 'nombre repetido sin importar mayúsculas');
select pg_temp.debe_fallar($q$select app.calendario_guardias('2026-01-01', '2026-12-31')$q$, 'calendario de un año');
-- Desde la app (authenticated), aun siendo el jefe: sin delete ni escritura directa.
set local role authenticated;
select pg_temp.debe_fallar($q$delete from public.guardias$q$, 'borrar guardias');
select pg_temp.debe_fallar($q$insert into public.guardias (unidad_id, servicio_id, nombre) values
  ('00000000-0000-0000-0000-0000000170a1', '00000000-0000-0000-0000-0000000170b1', 'Z')$q$, 'insert directo');
select pg_temp.debe_fallar($q$update public.guardia_asignaciones set hasta = null$q$, 'update directo');
reset role;

-- ── 7. Otros: dispositivo del personal lee la guardia; el jefe de B no ve ni toca A ─
reset role;
insert into privado.enlaces_acceso (id, servicio_id, unidad_id, ambito, token_hash, personal_id) values
  ('00000000-0000-0000-0000-0000000170e1', '00000000-0000-0000-0000-0000000170b1',
   '00000000-0000-0000-0000-0000000170a1', 'personal', sha256('prueba-170'::bytea), pg_temp.id('Res Uno'));
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, enlace_id, personal_declarado_id, nombre_fijo) values
  ('00000000-0000-0000-0000-0000000170d1', '00000000-0000-0000-0000-0000000170b1',
   '00000000-0000-0000-0000-0000000170a1', 'personal', '00000000-0000-0000-0000-0000000170e1', pg_temp.id('Res Uno'), true);
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000170d1');
do $$
begin
  assert app.guardia_en(now()) -> 'actual' -> 'guardia' ->> 'nombre' is not null,
    'el personal ve la guardia';
  assert (select count(*) from public.guardias) = 5;
  assert (select count(*) from public.residentes) = 5, 'solo los activos';
end $$;
select pg_temp.debe_fallar($q$select app.fn_guardia_crear('F')$q$, 'el personal no configura guardias');
select pg_temp.debe_fallar($q$select app.calendario_guardias('2026-12-30', '2027-01-05')$q$, 'calendario solo del jefe');
select pg_temp.debe_fallar($q$select app.fn_alta_residente('X', 'R1', null)$q$, 'el personal no da de alta');
reset role;
create temp table ids as select pg_temp.g('A') as guardia, pg_temp.id('Res Dos') as residente;
grant select on ids to public;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000170f2');
do $$
begin
  assert (select count(*) from public.guardias) = 0, 'B no ve las guardias de A';
  assert (select count(*) from public.residentes) = 0 and (select count(*) from public.medicos_base) = 0;
  assert app.guardia_en('2026-12-31 06:40-06') -> 'actual' -> 'guardia' = 'null'::jsonb;
  -- 0255: la guardia de A no existe para B (antes respondía bien sin hacer nada).
  begin
    perform app.fn_guardia_activa((select guardia from ids), false);
    raise exception 'B activó o desactivó una guardia de A';
  exception when sqlstate 'P0002' then
    null;
  end;
end $$;
select pg_temp.debe_fallar($q$select app.fn_asignar_guardia((select residente from ids), (select guardia from ids))$q$,
  'B asigna guardia en A');
reset role;
do $$ begin assert (select activa from public.guardias where id = (select guardia from ids)), 'B no desactiva en A'; end $$;
set local role authenticated;
select pg_temp.como(null);
select pg_temp.debe_fallar($q$select app.guardia_en(now())$q$, 'sin sesión');

-- ── 7b. Baja: quita los accesos al instante (médico de base y residente), sin borrar ─
reset role;
select pg_temp.como(null);
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000170' || x)::uuid, true from unnest(array['d2', 'd3', 'd4']) x;
create temp table baja as select
  app.crear_enlace_persona(pg_temp.id('Dra. Base Dos')) as base,
  app.crear_enlace_persona(pg_temp.id('Res Cuatro')) as residente,
  app.crear_enlace_piso('00000000-0000-0000-0000-0000000170b1') as piso;
select (app.canjear_enlace((select base from baja), '00000000-0000-0000-0000-0000000170d2', null, null)).id;
select (app.canjear_enlace((select residente from baja), '00000000-0000-0000-0000-0000000170d3', null, null)).id;
select (app.canjear_enlace((select piso from baja), '00000000-0000-0000-0000-0000000170d4', null, null)).id;
-- El residente crea su PIN desde su teléfono (como en Mi acceso).
select pg_temp.como('00000000-0000-0000-0000-0000000170d3');
select app.fn_definir_pin(encode(sha256(convert_to('prehash-de-prueba-170', 'UTF8')), 'hex'));
-- El residente desbloquea la computadora del piso con su PIN.
select pg_temp.como('00000000-0000-0000-0000-0000000170d4');
do $$ begin assert (app.fn_desbloquear_piso(pg_temp.id('Res Cuatro'), encode(sha256(convert_to('prehash-de-prueba-170', 'UTF8')), 'hex'))).resultado = 'ok'; end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000170f1');
-- El jefe da de baja a los dos (como la app: update de personal.activo con su sesión).
set local role authenticated;
do $$
begin
  assert pg_temp.filas_baja(array['Dra. Base Dos', 'Res Cuatro']) = 2, 'el jefe da de baja';
end $$;
reset role;
do $$
declare
  piso public.sesiones_dispositivo;
begin
  assert not exists (select from privado.enlaces_acceso
                      where personal_id in (pg_temp.id('Dra. Base Dos'), pg_temp.id('Res Cuatro'))
                        and revocado_en is null), 'enlaces revocados';
  assert (select count(*) from public.sesiones_dispositivo
           where id in ('00000000-0000-0000-0000-0000000170d2', '00000000-0000-0000-0000-0000000170d3')
             and revocada_en is not null) = 2, 'sus dispositivos quedan fuera';
  select * into piso from public.sesiones_dispositivo where id = '00000000-0000-0000-0000-0000000170d4';
  assert piso.revocada_en is null and piso.personal_declarado_id is null,
    'la computadora del piso sigue para los demás, sin su nombre';
  assert app.estado_de_sesion(piso) = 'bloqueada', 'y bloqueada al instante';
  assert exists (select from public.personal where id = pg_temp.id('Res Cuatro') and not activo),
    'no se borra: queda inactivo';
  assert (select orden_rol from public.medicos_base where personal_id = pg_temp.id('Dra. Base Dos')) is null;
  begin
    perform app.crear_enlace_persona(pg_temp.id('Res Cuatro'));
    raise exception 'dio enlace a un inactivo';
  exception when sqlstate 'P0002' then null;
  end;
end $$;
-- Su PIN ya no abre la computadora del piso (ni aparece en la búsqueda). 0802: con el PIN correcto
-- responde «terminado» (nunca antes del PIN correcto) y no desbloquea.
select pg_temp.como('00000000-0000-0000-0000-0000000170d4');
do $$
begin
  assert not exists (select from app.buscar_en_piso('cuatro') x where x.ref = pg_temp.id('Res Cuatro'));
  assert (app.fn_desbloquear_piso(pg_temp.id('Res Cuatro'), encode(sha256(convert_to('prehash-de-prueba-170', 'UTF8')), 'hex'))).resultado = 'terminado',
    'el PIN de un inactivo no abre la computadora';
  assert (app.sesion()).id is null;
end $$;
select pg_temp.como(null);

-- ── 8. Auditoría ───────────────────────────────────────────────────────────────
reset role;
do $$
begin
  assert exists (select from auditoria.cambios where tabla = 'public.guardia_asignaciones' and operacion = 'U'
                    and 'hasta' = any (campos) and ambito = 'jefe');
  assert exists (select from auditoria.cambios where tabla = 'public.guardia_rotaciones' and operacion = 'I');
  assert exists (select from auditoria.cambios where tabla = 'public.guardias' and operacion = 'U'
                    and 'activa' = any (campos));
  assert exists (select from auditoria.cambios where tabla = 'public.medicos_base' and operacion = 'I'
                    and personal_declarado_id = '00000000-0000-0000-0000-0000000170c1');
end $$;

rollback;
