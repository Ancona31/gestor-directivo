-- 1395 (pedido 98; Ángel, 26 dic: «Sí, propuesta 3»): lo que pide quien valora y el laboratorio escrito a mano se guardan
-- como laboratorio y detienen igual que uno capturado en Laboratorios. Dos hospitales, cada uno con su corte de
-- glucosa. La concurrencia, en 1395_resultado_del_valorador.sh. Sin hora fija. Todo inventado.
begin;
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
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1960OR', p_diagnostico_texto => 'Fractura de prueba',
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

-- ── Datos: dos unidades; B con cortes propios (transfusión 7, glucosa no operable 300) ──
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000001395a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000001395a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000001395b1', '00000000-0000-0000-0000-0000001395a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000001395b2', '00000000-0000-0000-0000-0000001395a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000001395b1', '00000000-0000-0000-0000-0000001395a1', 40, '{}'),
  ('00000000-0000-0000-0000-0000001395b2', '00000000-0000-0000-0000-0000001395a2', 40,
   '{"censo": {"hb_transfusion": 7, "glucosa_no_operable": 300}}');
insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-0000001395f1', false);
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000001395d' || n)::uuid, true from unnest(array[1, 3, 8, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000001395e1', '00000000-0000-0000-0000-0000001395a1',
   '00000000-0000-0000-0000-0000001395b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000001395f1');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000001395c1', '00000000-0000-0000-0000-0000001395a1', '00000000-0000-0000-0000-0000001395b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000001395c3', '00000000-0000-0000-0000-0000001395a1', '00000000-0000-0000-0000-0000001395b1', 'medico_base', 'Dra. Base Prueba'),
  ('00000000-0000-0000-0000-0000001395c8', '00000000-0000-0000-0000-0000001395a2', '00000000-0000-0000-0000-0000001395b2', 'medico_base', 'Dr. Base Vecino'),
  ('00000000-0000-0000-0000-0000001395c9', '00000000-0000-0000-0000-0000001395a2', '00000000-0000-0000-0000-0000001395b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000001395c%' and p.tipo = 'residente';
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
select p.id, p.unidad_id, p.servicio_id, '9913950' || right(p.id::text, 1), null, null from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000001395c%' and p.tipo = 'medico_base';
create temp table tok as select app.crear_enlace('00000000-0000-0000-0000-0000001395b1', 'personal') as a,
                                app.crear_enlace('00000000-0000-0000-0000-0000001395b2', 'personal') as b;
select (app.canjear_enlace((select a from tok), ('00000000-0000-0000-0000-0000001395d' || n)::uuid, null, null)).id
  from unnest(array[1, 3]) n;
select (app.canjear_enlace((select b from tok), ('00000000-0000-0000-0000-0000001395d' || n)::uuid, null, null)).id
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

-- Protocolo completo menos la VPO, que no quedó apta y pidió algo: el «Laboratorio» que nació.
create or replace function pg_temp.pide_la_vpo(est uuid, que text) returns uuid
language plpgsql as $$
declare m uuid; r jsonb;
begin
  select id into m from public.pendientes where estancia_id = est and tipo = 'vpo' and estado = 'abierto';
  perform app.fn_pendiente_solicitar(m, gen_random_uuid());
  r := app.fn_valoracion_no_apta(m, 'Cardiopatía por estudiar', 'revalora', null,
         jsonb_build_array(jsonb_build_object('que', 'laboratorios', 'texto', que)));
  return (r #>> '{hijos,0,id}')::uuid;
end $$;
create or replace function pg_temp.vpo_apta(est uuid) returns void
language plpgsql as $$
declare m uuid;
begin
  select id into m from public.pendientes where estancia_id = est and tipo = 'vpo' and estado = 'abierto';
  perform app.fn_pendiente_solicitar(m, gen_random_uuid());
  perform app.fn_capturar_valoracion(est, 'vpo', 'apto', p_clave_idempotencia => gen_random_uuid());
end $$;
create or replace function pg_temp.captura(est uuid, pendiente uuid, fijos jsonb, otros jsonb default '[]',
                                           clave uuid default gen_random_uuid(), en timestamptz default now()) returns jsonb
language sql as $$ select app.fn_capturar_bateria(est, en, clave, fijos, otros, true, null, null, pendiente) $$;
create or replace function pg_temp.escrito(est uuid, que text, mas jsonb default '{}') returns uuid
language sql as $$
  select (app.fn_crear_pendiente(est, 'lab_especial', que, '{"escrito": true}'::jsonb || mas, gen_random_uuid())).id
$$;
create or replace function pg_temp.corregir(est uuid) returns text
language sql as $$
  select coalesce(string_agg(descripcion, ', ' order by descripcion), 'nada') from public.pendientes
   where estancia_id = est and estado = 'abierto' and descripcion like 'Corregir%'
$$;
create or replace function pg_temp.motivos(est uuid) returns text[]
language sql as $$
  select array(select m ->> 'clave' from public.estancias e,
                      jsonb_array_elements(app.protocolo_juicio(e, app.semaforo_prequirurgico(e)) -> 'motivos') m where e.id = est)
$$;
create or replace function pg_temp.entra(n int, persona int) returns void
language plpgsql as $$
begin
  perform pg_temp.como(('00000000-0000-0000-0000-0000001395d' || n)::uuid);
  perform app.declarar_personal(('00000000-0000-0000-0000-0000001395c' || persona)::uuid);
end $$;
grant execute on all functions in schema pg_temp to public;

-- ── 0. Qué se reconoce solo y qué no (espejo: estudios-pendiente.test.ts) ─────────
do $$
declare t text; v jsonb;
begin
  for t, v in select * from (values
    ('Glucosa central', '{"estudios": ["glucosa"]}'::jsonb),
    ('Solicitar glucosa en ayuno', '{"estudios": ["glucosa"]}'),
    ('Biometría hemática', '{"estudios": ["hb"]}'),
    ('Química sanguínea', '{"estudios": ["glucosa", "creatinina"]}'),
    ('creatinina sérica', '{"estudios": ["creatinina"]}'),
    ('glucosa y HbA1c', '{"estudios": ["glucosa"], "raro": "HbA1c"}'),
    ('proBNP, Hb; sodio', '{"estudios": ["hb"], "raro": "proBNP, sodio"}'),
    ('factor V y VIII', '{"raro": "factor V y VIII"}'),
    ('Vitamina 1,25', '{"raro": "Vitamina 1,25"}'),
    ('Hb pre', '{"raro": "Hb pre"}'),
    ('Proteína C', '{"raro": "Proteína C"}'),
    ('Hemoglobina glucosilada', '{"raro": "Hemoglobina glucosilada"}'),
    ('PCR de tuberculosis', '{"raro": "PCR de tuberculosis"}')) x loop
    assert app.lab_pedido_completo('{"escrito": true}', t) = v || '{"escrito": true, "del_texto": true}',
      t || ': ' || app.lab_pedido_completo('{"escrito": true}', t)::text;
  end loop;
  -- Lo marcado con botón no cambia; su campo de texto, si trae un estudio seguro, va con los marcados.
  assert app.lab_pedido_completo('{"estudios": ["hb"]}', 'Labs: Hb') = '{"estudios": ["hb"]}';
  assert app.lab_pedido_completo('{"estudios": ["hb"], "raro": "glucosa, proBNP"}', 'x')
         = '{"estudios": ["hb", "glucosa"], "raro": "proBNP"}';
end $$;

set local role authenticated;
-- ── 1. Una glucosa de 260 pedida al aceptar la VPO: en A detiene (corte 190); en B, no (300) ──
do $$
declare
  e uuid; p uuid; r jsonb; clave uuid := gen_random_uuid(); x public.pendientes; n int;
begin
  perform pg_temp.entra(1, 1);
  -- Sin esa glucosa sí llega a «Listo para programar»: lo que detiene es ella.
  e := pg_temp.guardar('sin', pg_temp.ingresar('Sin', '1395000001', null));
  perform pg_temp.completar(e);
  perform pg_temp.vpo_apta(e);
  assert (pg_temp.est('sin')).estado = 'listo_para_programar', (pg_temp.est('sin')).estado::text;

  e := pg_temp.guardar('a', pg_temp.ingresar('Glucosa', '1395000002', null));
  perform pg_temp.completar(e);
  p := pg_temp.guardar('p', pg_temp.pide_la_vpo(e, 'Glucosa central'));
  assert (pg_temp.p(p)).datos ->> 'para' = 'vpo' and (pg_temp.p(p)).datos -> 'estudios' = '["glucosa"]', (pg_temp.p(p)).datos::text;
  -- Con texto ya no: no llegaba a ninguna parte.
  assert pg_temp.error_de(format('select app.fn_resolver_pendiente(%L, %L)', p, 'Glucosa 260')) like 'P0001:%día de la toma%';
  r := pg_temp.captura(e, p, '{"glucosa": 260}', clave => clave);
  x := pg_temp.p(p);
  assert x.estado = 'resuelto' and x.cierre_decision = 'hecho' and x.cierre_nota = 'glucosa 260 mg/dL', row_to_json(x)::text;
  assert (select glucosa from public.laboratorios where bateria_id = (r ->> 'bateria_id')::uuid) = 260;
  -- La revaloración lleva el número.
  assert app.hilos_de_valoracion()::text like '%"resultados": ["glucosa 260 mg/dL"]%', app.hilos_de_valoracion()::text;
  -- Repetir la misma clave no duplica nada.
  select count(*) into n from public.laboratorios where estancia_id = e;
  perform pg_temp.captura(e, p, '{"glucosa": 260}', clave => clave);
  assert (select count(*) from public.laboratorios where estancia_id = e) = n, 'repetir no duplica';
  perform pg_temp.vpo_apta(e);
  assert (pg_temp.est('a')).estado <> 'listo_para_programar', 'detiene';
  assert 'glucosa_alta' = any (pg_temp.motivos(e)), pg_temp.motivos(e)::text;
  assert pg_temp.corregir(e) ~* 'glucosa 260', pg_temp.corregir(e);

  perform pg_temp.entra(9, 9);
  e := pg_temp.guardar('b', pg_temp.ingresar('Vecino', '1395000003', null));
  perform pg_temp.completar(e);
  p := pg_temp.guardar('bp', pg_temp.pide_la_vpo(e, 'Glucosa central'));
  perform pg_temp.captura(e, p, '{"glucosa": 260}');
  perform pg_temp.vpo_apta(e);
  assert (pg_temp.est('b')).estado = 'listo_para_programar', 'B: su corte es 300';
  -- Y la vecina no ve ni toca lo de A, tampoco diciendo de qué era.
  assert not exists (select from public.pendientes where estancia_id = pg_temp.k('a'));
  assert not exists (select from public.laboratorios where estancia_id = pg_temp.k('a'));
  assert pg_temp.error_de(format($q$select pg_temp.captura(%L, %L, '{"glucosa": 90}')$q$, pg_temp.k('a'), pg_temp.k('p'))) is not null;
  assert pg_temp.error_de(format($q$select pg_temp.captura(%L, %L, '{}', '[{"nombre": "x", "valor": "1", "de": "x"}]')$q$,
                                 pg_temp.k('b'), pg_temp.k('p'))) is not null;
end $$;

-- ── 2. La hemoglobina baja, dentro de una biometría; «Deshacer» regresa exactamente eso ──────────
do $$
declare e uuid; p uuid; r jsonb; antes jsonb;
begin
  perform pg_temp.entra(1, 1);
  e := pg_temp.guardar('h', pg_temp.ingresar('Hemoglobina', '1395000004', null));
  perform pg_temp.completar(e);
  p := pg_temp.guardar('hp', pg_temp.pide_la_vpo(e, 'Biometría hemática, proBNP'));
  antes := (pg_temp.p(p)).datos;
  assert pg_temp.corregir(e) = 'nada';
  r := pg_temp.captura(e, p, '{"hb": 8.5, "plaquetas": 210000}', '[{"nombre": "NT-proBNP", "valor": "1450", "unidad": "pg/mL", "de": "proBNP"}]');
  assert (pg_temp.p(p)).cierre_nota = 'Hb 8.5 g/dL · NT-proBNP 1450 pg/mL', (pg_temp.p(p)).cierre_nota;
  assert pg_temp.corregir(e) ~ 'Hb 8.5', pg_temp.corregir(e);
  assert 'hb_baja' = any (pg_temp.motivos(e)), pg_temp.motivos(e)::text;
  assert (select count(*) from public.laboratorios_personalizados where estancia_id = e and anulado_en is null) = 1;

  perform app.fn_deshacer_bateria((r ->> 'bateria_id')::uuid);
  assert not exists (select from public.laboratorios where bateria_id = (r ->> 'bateria_id')::uuid and anulado_en is null);
  assert not exists (select from public.laboratorios_personalizados where estancia_id = e and anulado_en is null);
  assert pg_temp.corregir(e) = 'nada', 'se retiró el que nació: ' || pg_temp.corregir(e);
  -- El pendiente vuelve a estar abierto y pide lo mismo que antes.
  select id into p from public.pendientes where estancia_id = e and tipo = 'lab_especial' and estado = 'abierto';
  assert p is not null and (pg_temp.p(p)).datos - 'deshace' - 'deshecho' = antes, (pg_temp.p(p)).datos::text || ' ≠ ' || antes::text;
  assert app.estudios_faltantes((pg_temp.p(p)).datos) = '{hb}';
  -- Y se vuelve a capturar igual.
  perform pg_temp.captura(e, p, '{"hb": 11}', '[{"nombre": "proBNP", "valor": "90", "unidad": "pg/mL", "de": "proBNP"}]');
  assert (pg_temp.p(p)).estado = 'resuelto';
end $$;

-- ── 3. Por partes, el paquete, lo dudoso y lo que no es de lo pedido ─────────────────────────────
do $$
declare e uuid; p uuid; q uuid; r jsonb;
begin
  perform pg_temp.entra(1, 1);
  e := pg_temp.guardar('m', pg_temp.ingresar('Mano', '1395000005', null));
  -- Por partes: dice lo que falta, y deshacer la primera parte la vuelve a pedir.
  p := pg_temp.escrito(e, 'glucosa, proBNP, Ferritina');
  r := pg_temp.captura(e, p, '{}', '[{"nombre": "proBNP", "valor": "300", "unidad": "pg/mL", "de": "proBNP"}]');
  assert (pg_temp.p(p)).estado = 'abierto' and r #> '{pendiente,falta}' = '["glucosa", "Ferritina"]', r::text;
  perform app.fn_deshacer_bateria((r ->> 'bateria_id')::uuid);
  assert (pg_temp.p(p)).estado = 'abierto' and not (pg_temp.p(p)).datos ? 'raro_capturados', (pg_temp.p(p)).datos::text;
  -- Sin decir de qué pendiente: por su nombre, lo tomado después de pedirlo; lo de ayer, no.
  perform pg_temp.captura(e, null, '{}', '[{"nombre": "proBNP", "valor": "200", "unidad": "pg/mL"}]', en => now() - interval '1 day');
  assert not (pg_temp.p(p)).datos ? 'raro_capturados', 'lo tomado antes de pedirlo no lo contesta';
  perform pg_temp.captura(e, null, '{"glucosa": 110}', '[{"nombre": "nt probnp", "valor": "310", "unidad": "pg/mL"}, {"nombre": "ferritina", "valor": "80"}]',
                          en => clock_timestamp());
  assert (pg_temp.p(p)).estado = 'resuelto', (pg_temp.p(p)).datos::text;
  -- El paquete se contesta con cualquiera de los suyos.
  p := pg_temp.escrito(e, 'Electrolitos séricos');
  perform pg_temp.captura(e, p, '{}', '[{"nombre": "Sodio", "valor": "128", "unidad": "mEq/L", "de": "Electrolitos séricos"},
                                       {"nombre": "Potasio", "valor": "4.1", "unidad": "mEq/L", "de": "Electrolitos séricos"}]');
  assert (pg_temp.p(p)).cierre_nota = 'Sodio 128 mEq/L · Potasio 4.1 mEq/L', (pg_temp.p(p)).cierre_nota;
  -- «Hb pre»: no se adivina; capturar una Hb no lo cierra, y si la persona dice que es la Hb, sí, y detiene.
  p := pg_temp.escrito(e, 'Hb pre');
  perform pg_temp.captura(e, null, '{"hb": 12}', en => clock_timestamp());
  assert (pg_temp.p(p)).estado = 'abierto';
  perform pg_temp.captura(e, p, '{"hb": 9.1, "de": {"hb": "Hb pre"}}', en => clock_timestamp());
  assert (pg_temp.p(p)).estado = 'resuelto' and (pg_temp.p(p)).cierre_nota = 'Hb 9.1 g/dL', (pg_temp.p(p))::text;
  assert (select hb from public.laboratorios where estancia_id = e order by secuencia desc limit 1) = 9.1;
  -- Decir que contesta algo que no se pidió, no.
  q := pg_temp.escrito(e, 'Vitamina D');
  assert pg_temp.error_de(format($q$select pg_temp.captura(%L, %L, '{}', '[{"nombre": "x", "valor": "1", "de": "proBNP"}]')$q$, e, q))
         like '22023:%no es de lo que se pidió%';
  assert pg_temp.error_de(format($q$select pg_temp.captura(%L, %L, '{"hb": 9, "de": {"hb": "proBNP"}}')$q$, e, q)) like '22023:%';
  assert pg_temp.error_de(format($q$select pg_temp.captura(%L, null, '{"hb": 9, "de": {"hb": "proBNP"}}')$q$, e)) like '22023:%';
  -- Un número con el nombre de un estudio con renglón va en su renglón: ahí sí cuenta.
  assert pg_temp.error_de(format($q$select pg_temp.captura(%L, %L, '{}', '[{"nombre": "Glucosa central", "valor": "260"}]')$q$, e, q)) is not null;
end $$;

-- ── 4. Lo que anota la base no se falsifica; la pura foto se dice; lo marcado con botón pide su número ─
do $$
declare e uuid := pg_temp.k('m'); p uuid; d jsonb;
begin
  foreach d in array array['{"del_texto": true}', '{"raro_capturados": {"x": [{"valor": "1"}]}}',
                           '{"raro": "x", "raro_capturados": {"x": [{"valor": "1"}]}}']::jsonb[] loop
    assert pg_temp.error_de(format('select pg_temp.escrito(%L, %L, %L)', e, 'x', d)) like '22023:%', d::text;
  end loop;
  p := pg_temp.guardar('foto', pg_temp.escrito(e, 'Ceruloplasmina'));
  perform pg_temp.guardar('boton', pg_temp.pedir(e, '["tsh"]'));
end $$;
-- La foto, reservada por la persona; el envío de verdad se prueba en 650.
select pg_temp.guardar('f' || x, (app.fn_reservar_adjunto(pg_temp.k('m'), 'documento', 'application/pdf', 90000,
         p_titulo => 'Evidencia de prueba', p_paginas => 1, p_pendiente => pg_temp.k(x)) ->> 'archivo_id')::uuid)
  from unnest(array['foto', 'boton']) x;
reset role;
update public.archivos set subido_en = now(), sha256 = sha256(convert_to(id::text, 'UTF8'))
 where id in (pg_temp.k('ffoto'), pg_temp.k('fboton'));
set local role authenticated;
do $$
begin
  perform app.fn_decidir_pendiente(pg_temp.k('foto'), 'hecho', null);
  assert (pg_temp.p(pg_temp.k('foto'))).cierre_nota = 'Solo foto: no cuenta para los avisos', (pg_temp.p(pg_temp.k('foto')))::text;
  assert pg_temp.error_de(format('select app.fn_decidir_pendiente(%L, %L, null)', pg_temp.k('boton'), 'hecho'))
         like 'P0001:%Falta capturar: TSH%', 'ni con foto (11 dic)';
end $$;

-- ── 5. Los que ya estaban abiertos al llegar la migración: aprenden qué piden y se cierran igual ──
reset role;
do $$
declare e uuid := pg_temp.k('m'); p uuid; c uuid;
begin
  perform pg_temp.entra(1, 1);
  p := pg_temp.guardar('viejo', pg_temp.escrito(e, 'Glucosa central'));
  c := pg_temp.guardar('cerrado', pg_temp.escrito(e, 'Sodio'));
  -- Como nacían antes: solo su texto.
  set local session_replication_role = replica;
  update public.pendientes set datos = '{"escrito": true}' where id = p;
  update public.pendientes set datos = '{"escrito": true}', estado = 'resuelto', cerrado_en = now(), cierre_decision = 'hecho',
                               cierre_nota = 'Sodio 130', cerrado_por = creado_por where id = c;
  set local session_replication_role = origin;
  -- La misma instrucción de la migración.
  update public.pendientes set datos = app.lab_pedido_completo(datos, descripcion)
   where tipo = 'lab_especial' and estado = 'abierto' and datos is distinct from app.lab_pedido_completo(datos, descripcion);
  assert (pg_temp.p(p)).datos = '{"escrito": true, "del_texto": true, "estudios": ["glucosa"]}', (pg_temp.p(p)).datos::text;
  assert (pg_temp.p(c)).datos = '{"escrito": true}' and (pg_temp.p(c)).cierre_nota = 'Sodio 130', 'lo cerrado no se toca';
  perform pg_temp.captura(e, p, '{"glucosa": 260}', en => clock_timestamp());
  assert (pg_temp.p(p)).estado = 'resuelto' and pg_temp.corregir(e) ~* 'glucosa 260', pg_temp.corregir(e);
end $$;
rollback;
