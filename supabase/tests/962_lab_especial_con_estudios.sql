-- Pruebas de 0962 (t1; Ángel, 11 dic): el pendiente «Laboratorio» con estudios marcados (Hb, TP,
-- plaquetas, glucosa, creatinina, TSH, INR, TTPa, PCR, procalcitonina) es UNO; sus números entran
-- a laboratorios por la captura de siempre (también por partes, y de cualquier captura posterior al
-- pedido) y lo cierran; el estudio escrito aparte sigue pidiendo su resultado o foto; los de solo
-- texto no cambian. Dos unidades: la vecina no ve ni toca nada. Sin hora fija.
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
create or replace function pg_temp.p(id uuid) returns public.pendientes
language sql as $$ select * from public.pendientes where id = $1 $$;
create or replace function pg_temp.programar(n text) returns text
language sql as $$
  select coalesce(p.datos ->> 'condicion', 'listo') from public.pendientes p
   where p.estancia_id = pg_temp.k(n) and p.tipo = 'programar_cirugia' and p.estado = 'abierto'
$$;

-- ── Datos: dos unidades; B con cortes propios (transfusión 7, descontrol 250) ──
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000962a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000962a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000962b1', '00000000-0000-0000-0000-0000000962a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000962b2', '00000000-0000-0000-0000-0000000962a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000962b1', '00000000-0000-0000-0000-0000000962a1', 40, '{}'),
  ('00000000-0000-0000-0000-0000000962b2', '00000000-0000-0000-0000-0000000962a2', 40,
   '{"censo": {"hb_transfusion": 7, "glucosa_no_operable": 250}}');
insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-0000000962f1', false);
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000962d' || n)::uuid, true from unnest(array[1, 3, 8, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000962e1', '00000000-0000-0000-0000-0000000962a1',
   '00000000-0000-0000-0000-0000000962b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000962f1');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000962c1', '00000000-0000-0000-0000-0000000962a1', '00000000-0000-0000-0000-0000000962b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000962c3', '00000000-0000-0000-0000-0000000962a1', '00000000-0000-0000-0000-0000000962b1', 'medico_base', 'Dra. Base Prueba'),
  ('00000000-0000-0000-0000-0000000962c8', '00000000-0000-0000-0000-0000000962a2', '00000000-0000-0000-0000-0000000962b2', 'medico_base', 'Dr. Base Vecino'),
  ('00000000-0000-0000-0000-0000000962c9', '00000000-0000-0000-0000-0000000962a2', '00000000-0000-0000-0000-0000000962b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000962c%' and p.tipo = 'residente';
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
select p.id, p.unidad_id, p.servicio_id, '9989620' || right(p.id::text, 1), null, null from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000962c%' and p.tipo = 'medico_base';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000962b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000962b2') as b;
select (app.canjear_enlace((select a from tok), ('00000000-0000-0000-0000-0000000962d' || n)::uuid, null, null)).id
  from unnest(array[1, 3]) n;
select (app.canjear_enlace((select b from tok), ('00000000-0000-0000-0000-0000000962d' || n)::uuid, null, null)).id
  from unnest(array[8, 9]) n;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

create or replace function pg_temp.pedir(est uuid, estudios jsonb, raro text default null) returns uuid
language sql as $$
  select (app.fn_crear_pendiente(est, 'lab_especial', 'Labs de prueba',
            jsonb_build_object('escrito', true, 'estudios', estudios)
            || case when raro is not null then jsonb_build_object('raro', raro) else '{}' end, gen_random_uuid())).id
$$;
create or replace function pg_temp.bateria(est uuid, fijos jsonb, pendiente uuid default null, hace interval default '10 minutes')
returns jsonb language sql as $$
  select app.fn_capturar_bateria(est, now() - hace, gen_random_uuid(), fijos, '[]', true, null, null, pendiente)
$$;
grant execute on all functions in schema pg_temp to public;

-- ── 0. Estructura ──────────────────────────────────────────────────────────────
do $$
begin
  assert exists (select from pg_trigger where tgname = 'lab_especial_progreso' and tgrelid = 'public.laboratorios'::regclass);
  assert app.estudios_de_pendiente() = '{hb,tp,plaquetas,glucosa,creatinina,tsh,inr,ttpa,pcr,procalcitonina}';
  assert app.estudios_resumen('{"estudios": ["hb", "glucosa"], "capturados": {"hb": {"valor": 8}, "glucosa": {"valor": 150.0}}}')
         = 'Hb 8 g/dL · glucosa 150 mg/dL';
  assert app.estudios_faltantes('{"estudios": ["hb", "glucosa"], "capturados": {"hb": {"valor": 8}}}') = '{glucosa}';
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000962d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000962c9');
select pg_temp.guardar('b', pg_temp.ingresar('Vecino', '9620000009', null));
select pg_temp.guardar('bp', pg_temp.pedir(pg_temp.k('b'), '["hb"]'));
select pg_temp.como('00000000-0000-0000-0000-0000000962d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000962c1');
select pg_temp.guardar('a', pg_temp.ingresar('Listo', '9620000001', null));
select pg_temp.completar(pg_temp.k('a'));

-- ── 1. Lo que se acepta al pedir ───────────────────────────────────────────────
do $$
declare e uuid := pg_temp.k('a');
begin
  assert pg_temp.error_de(format($q$select pg_temp.pedir(%L, '[]')$q$, e)) like '22023:%Marca al menos%';
  assert pg_temp.error_de(format($q$select pg_temp.pedir(%L, '["hb", "hb"]')$q$, e)) like '22023:%desconocido o repetido%';
  assert pg_temp.error_de(format($q$select pg_temp.pedir(%L, '["colesterol"]')$q$, e)) like '22023:%desconocido%';
  assert pg_temp.error_de(format($q$select app.fn_crear_pendiente(%L, 'otro', 'x',
           '{"escrito": true, "estudios": ["hb"]}', gen_random_uuid())$q$, e)) like '22023:%Solo el laboratorio%';
  assert pg_temp.error_de(format($q$select app.fn_crear_pendiente(%L, 'lab_especial', 'x',
           '{"escrito": true, "estudios": ["hb"], "capturados": {"hb": {"valor": 1}}}', gen_random_uuid())$q$, e))
         like '22023:%Datos del pendiente inválidos%';
end $$;

-- ── 2. El caso de Ángel: Hb y glucosa marcadas; se captura por partes ───────────
do $$
declare
  e uuid := pg_temp.k('a');
  p uuid := pg_temp.guardar('p', pg_temp.pedir(pg_temp.k('a'), '["glucosa", "hb"]'));
  r jsonb;
  x public.pendientes;
begin
  perform app.fn_pendiente_solicitar(p, gen_random_uuid());
  -- Por partes: solo la Hb (8, el corte: no detiene).
  r := pg_temp.bateria(e, '{"hb": 8}', p, '5 minutes');
  x := pg_temp.p(p);
  assert x.estado = 'abierto' and (x.datos #>> '{capturados,hb,valor}')::numeric = 8, x.datos::text;
  assert r #> '{pendiente,falta}' = '["glucosa"]', 'dice lo que falta: ' || r::text;
  assert (select hb from public.laboratorios where id = (x.datos #>> '{capturados,hb,laboratorio_id}')::uuid) = 8,
    'el número entró a laboratorios';
  -- No se cierra a mano con números faltantes.
  assert pg_temp.error_de(format($q$select app.fn_resolver_pendiente(%L, 'Ya está')$q$, p)) like 'P0001:%Falta capturar: glucosa%';
  -- La glucosa (venga de otra captura, sin decir el pendiente) completa y cierra.
  perform pg_temp.bateria(e, '{"glucosa": 150}', null, '0 minutes');
  x := pg_temp.p(p);
  assert x.estado = 'resuelto' and x.cierre_decision = 'hecho' and x.cierre_nota = 'Hb 8 g/dL · glucosa 150 mg/dL', row_to_json(x)::text;
  -- Un lab TOMADO antes de pedirlo no cuenta (salvo que se capture desde el pendiente).
  p := pg_temp.guardar('q', pg_temp.pedir(e, '["tsh"]'));
  perform pg_temp.bateria(e, '{"tsh": 2}', null, '1 day');
  assert (pg_temp.p(p)).estado = 'abierto' and not (pg_temp.p(p)).datos ? 'capturados';
  perform pg_temp.bateria(e, '{"tsh": 2.5}', p, '3 hours');
  assert (pg_temp.p(p)).estado = 'resuelto', 'desde el pendiente sí cuenta';
end $$;

-- ── 3. Con estudio raro: los números no lo cierran; el raro pide resultado o foto ─
do $$
declare
  e uuid := pg_temp.k('a');
  p uuid := pg_temp.guardar('r', pg_temp.pedir(pg_temp.k('a'), '["pcr"]', 'Ferritina'));
  x public.pendientes;
begin
  perform pg_temp.bateria(e, '{"pcr": 12}', p, '1 minute');
  x := pg_temp.p(p);
  assert x.estado = 'abierto' and (x.datos #>> '{capturados,pcr,valor}')::numeric = 12;
  assert pg_temp.error_de(format($q$select app.fn_resolver_pendiente(%L, null)$q$, p)) like 'P0001:%resultado%';
  perform app.fn_capturar_bateria(e, now(), gen_random_uuid(), '{}', '[{"nombre": "Ferritina", "valor": "300"}]', true, null, null, p);
  x := pg_temp.p(p);
  assert x.estado = 'resuelto' and x.cierre_nota = 'PCR 12 · Ferritina 300', x.cierre_nota;
end $$;

-- ── 4. El de solo texto se cierra con su laboratorio, no con texto (pedido 98) ─────────
do $$
declare
  p uuid := (app.fn_crear_pendiente(pg_temp.k('a'), 'lab_especial', 'Ferritina', '{"escrito": true}',
                                    gen_random_uuid())).id;
begin
  perform pg_temp.bateria(pg_temp.k('a'), '{"hb": 12}', null, '1 minute');
  assert (pg_temp.p(p)).estado = 'abierto' and not (pg_temp.p(p)).datos ? 'capturados';
  assert pg_temp.error_de(format($q$select app.fn_resolver_pendiente(%L, null)$q$, p)) like 'P0001:%resultado%';
  assert pg_temp.error_de(format($q$select app.fn_resolver_pendiente(%L, 'Ferritina 120')$q$, p)) like 'P0001:%día de la toma%';
  perform app.fn_capturar_bateria(pg_temp.k('a'), now(), gen_random_uuid(), '{}', '[{"nombre": "Ferritina", "valor": "120"}]', true, null, null, p);
  assert (pg_temp.p(p)).cierre_nota = 'Ferritina 120';
end $$;

-- ── 5. La vecina no ve ni toca nada ────────────────────────────────────────────
reset role;
do $$
begin
  assert (pg_temp.p(pg_temp.k('bp'))).estado = 'abierto' and not (pg_temp.p(pg_temp.k('bp'))).datos ? 'capturados',
    'la Hb de A no tocó el pendiente de B';
end $$;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000962d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000962c9');
do $$
begin
  assert not exists (select from public.pendientes where estancia_id = pg_temp.k('a'));
  assert pg_temp.error_de(format($q$select pg_temp.bateria(%L, '{"hb": 9}', %L, '1 minute')$q$,
           pg_temp.k('b'), pg_temp.k('p'))) is not null;
  -- Lo suyo sí.
  perform pg_temp.bateria(pg_temp.k('b'), '{"hb": 11}', pg_temp.k('bp'), '1 minute');
  assert (pg_temp.p(pg_temp.k('bp'))).estado = 'resuelto';
end $$;
reset role;
do $$
begin
  assert (select estado from public.pendientes where id = pg_temp.k('p')) = 'resuelto'
     and (select count(*) from public.laboratorios where estancia_id = pg_temp.k('a') and hb = 9) = 0;
end $$;

rollback;
