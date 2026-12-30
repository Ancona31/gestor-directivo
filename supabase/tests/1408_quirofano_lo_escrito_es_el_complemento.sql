-- Pruebas de 1408 (Quirófano: lo escrito es el complemento y el lado se lee de lo escrito; Ángel,
-- 26-dic-2026). Dos unidades: A (la que se prueba) y B (la vecina, en otra zona horaria).
--  1. El lado: nunca se exige; se lee del diagnóstico y, si no lo dice, de la operación. Una pantalla
--     abierta desde antes todavía lo manda y vale. Lo que ya estaba guardado no cambia.
--  2. Un complemento igual al nombre del código se acepta y se guarda; vacío o de 2 letras, no.
--  3. Al cerrar «con ingreso», el lado leído y ese complemento llegan a Piso.
--  4. La marca de Piso (admite_lado) sigue igual.
--  5. La vecina: lo suyo funciona igual y no ve ni toca lo de A.
begin;
\ir lib/sin_pantalla.sql
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.error_de(consulta text) returns text
language plpgsql as $$
declare
  v_pista text;
begin
  begin
    execute consulta;
  exception when others then
    get stacked diagnostics v_pista = pg_exception_hint;
    return sqlstate || ':' || coalesce(v_pista, '') || ': ' || sqlerrm;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001408' || n)::uuid $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true),
         set_config('request.jwt.claims', '', true)
$$;
create or replace function pg_temp.cuenta(usuario uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', usuario::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true)
$$;
create temp table k (nombre text primary key, id uuid, texto text);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.kt(n text) returns text language sql as $$ select texto from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid, t text default null) returns uuid
language sql as $$
  insert into k values (n, v, t) on conflict (nombre) do update set id = excluded.id, texto = excluded.texto
  returning id
$$;
create temp table dias (unidad text primary key, hoy date, zona text);
create or replace function pg_temp.hoy(unidad text) returns date
language sql stable as $$ select d.hoy from dias d where d.unidad = hoy.unidad $$;
create or replace function pg_temp.t(unidad text, fecha date, minuto integer) returns timestamptz
language sql stable as $$
  select (fecha::timestamp + make_interval(mins => minuto)) at time zone (select d.zona from dias d where d.unidad = t.unidad)
$$;
create or replace function pg_temp.sh(unidad text, abreviatura text) returns uuid
language sql stable security definer as $$
  select h.id from public.servicios_hospital h
   where h.unidad_id = pg_temp.u(unidad) and h.abreviatura = sh.abreviatura and h.quitado_en is null
$$;
-- Una solicitud completa. «lado» null = la pantalla nueva, que no lo manda.
create or replace function pg_temp.solicitar(unidad text, nss text, dx text, op text, lado text default null,
                                             cie10 text default 'S52.3', ruta text default 'con_ingreso') returns uuid
language sql as $$
  select app.fn_solicitar_externa(
    jsonb_build_object('nss', nss, 'agregado', '1M1985OR', 'nombre', 'Paciente ' || nss, 'edad', 41, 'telefono', '9990000001'),
    jsonb_build_object('diagnostico_cie10', cie10, 'diagnostico_texto', dx,
                       'procedimiento_cie9', '79.32', 'procedimiento_texto', op, 'prioritaria', false, 'ruta', ruta)
      || case when lado is null then '{}'::jsonb else jsonb_build_object('lado', lado) end,
    jsonb_build_object('laboratorios', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy(unidad) - 20),
                       'vpo', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy(unidad) - 30),
                       'vpa', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy(unidad) - 10)),
    '{"tiene": false}'::jsonb, '{"requiere": false}'::jsonb, gen_random_uuid())
$$;
create or replace function pg_temp.cirugia_de(solicitud uuid) returns uuid
language sql security definer as $$ select cirugia_id from public.solicitudes_externa where id = solicitud $$;
create or replace function pg_temp.cx(id uuid) returns public.cirugias
language sql security definer as $$ select * from public.cirugias c where c.id = cx.id $$;
create or replace function pg_temp.est(id uuid) returns public.estancias
language sql security definer as $$ select * from public.estancias e where e.id = est.id $$;
-- Un cierre con lo mínimo, más lo que se le agregue. Operó Base Cinco.
create or replace function pg_temp.cierre(mas jsonb default '{}') returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'fue_la_planeada', true, 'complicaciones', false, 'sangrado_ml', 200,
    'entrada', now() - interval '3 hours', 'salida', now() - interval '1 hour', 'mayor', true,
    'herida', 'limpia', 'material', '[]'::jsonb, 'cirujano_id', pg_temp.u('c5')) || mas
$$;
create or replace function pg_temp.cerrar(nombre text, mas jsonb default '{}', clave uuid default null) returns jsonb
language sql as $$ select app.fn_cerrar_cirugia(pg_temp.k(nombre), pg_temp.cierre(mas), 'mano', clave) $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
-- A (a1): Ortopedia A (b1): jefe e1 (cuenta f1), médico de base c5 (equipo d5), residente c6
--         (equipo d6).
-- B (a2): Ortopedia B (b2): jefe e2 (cuenta f2), residente c8 (equipo d8), médico de base ca (equipo da).
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B', 'America/Tijuana');
insert into dias select x, app.hoy_de_la_unidad(pg_temp.u(x)), app.zona_horaria_unidad(pg_temp.u(x))
  from unnest(array['a1', 'a2']) x;
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia'),
  (pg_temp.u('b3'), pg_temp.u('a1'), 'Medicina Interna A', 'medicina-interna');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 40, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
-- «Sin cierre» a las 48 h: que la hora a la que corra la prueba no vuelva tardíos los cierres de hoy.
update public.configuracion_servicio set quirofano = coalesce(quirofano, '{}') || '{"sin_cierre_horas": 48}'
 where servicio_id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), false from unnest(array['f1', 'f2']) x;
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), true from unnest(array['d5', 'd6', 'd8', 'd9', 'da']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Cinco', null),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Seis', null),
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Siete', null),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Residente Ocho', null),
  (pg_temp.u('ca'), pg_temp.u('a2'), pg_temp.u('b2'), 'medico_base', 'Base Vecino', null),
  (pg_temp.u('c9'), pg_temp.u('a1'), pg_temp.u('b3'), 'medico_base', 'Internista Nueve', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '91487005'),
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b1'), '91487007'),
  (pg_temp.u('ca'), pg_temp.u('a2'), pg_temp.u('b2'), '91487010');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'R2'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'R2');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d5'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c5'), true, false, 'pin', true),
  (pg_temp.u('d6'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c6'), true, false, 'pin', true),
  (pg_temp.u('d8'), pg_temp.u('b2'), pg_temp.u('a2'), 'personal', pg_temp.u('c8'), true, false, 'pin', true),
  (pg_temp.u('da'), pg_temp.u('b2'), pg_temp.u('a2'), 'personal', pg_temp.u('ca'), true, false, 'pin', true),
  (pg_temp.u('d9'), pg_temp.u('b3'), pg_temp.u('a1'), 'personal', pg_temp.u('c9'), true, false, 'pin', true);
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
grant select on dias to authenticated;

set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_estrenar_quirofano();
  perform pg_temp.guardar('s1', app.fn_guardar_sala(null, jsonb_build_object(
    'nombre', 'Sala 1', 'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'),
    'opera_fin_de_semana', true, 'fija', pg_temp.sh('a1', 'TyO')), null));
  perform pg_temp.cuenta(pg_temp.u('f2'));
  perform app.fn_estrenar_quirofano();
  perform pg_temp.guardar('sb', app.fn_guardar_sala(null, jsonb_build_object(
    'nombre', 'Sala B', 'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'),
    'opera_fin_de_semana', true, 'fija', pg_temp.sh('a2', 'TyO')), null));
  perform pg_temp.cuenta(pg_temp.u('f1'));
  for i in 2..3 loop
    perform pg_temp.guardar('s' || i, app.fn_guardar_sala(null, jsonb_build_object(
      'nombre', 'Sala ' || i, 'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'),
      'opera_fin_de_semana', true, 'fija', pg_temp.sh('a1', 'TyO')), null));
  end loop;
end $$;

-- ── 1. El lado ─────────────────────────────────────────────────────────────────────────────────
do $$
declare
  f record;
  s uuid;
begin
  perform pg_temp.como(pg_temp.u('d5'));
  for f in select * from (values
    -- nss, diagnóstico, operación, lado que manda una pantalla vieja, código, lado que queda
    ('9000014801', 'Fractura de radio derecho', 'RAFI de radio', null, 'S52.3', 'derecho'),
    ('9000014802', 'Fractura de radio izq.', 'RAFI de radio', null, 'S52.3', 'izquierdo'),
    ('9000014803', 'Fractura de radio bilateral', 'RAFI de radio derecho', null, 'S52.3', 'bilateral'),
    -- El diagnóstico no lo dice: el de la operación.
    ('9000014804', 'Fractura de radio', 'RAFI de radio izquierdo', null, 'S52.3', 'izquierdo'),
    -- Nadie lo dice: se envía igual y queda en blanco.
    ('9000014805', 'Fractura de radio', 'RAFI de radio', null, 'S52.3', null),
    -- Cada uno dice uno: el lado es el del diagnóstico.
    ('9000014806', 'Fractura de radio derecho', 'RAFI de radio izquierdo', null, 'S52.3', 'derecho'),
    -- La pantalla abierta desde antes todavía lo contesta.
    ('9000014807', 'Fractura de radio', 'RAFI de radio', 'izquierdo', 'S52.3', 'izquierdo'),
    ('9000014808', 'Fractura de radio', 'RAFI de radio', 'no_aplica', 'S52.3', 'no_aplica'),
    -- Lo que no es un lado no detiene nada.
    ('9000014809', 'Fractura de radio derecho', 'RAFI de radio', 'arriba', 'S52.3', 'derecho'),
    -- Un diagnóstico que Piso no pregunta también lo guarda si se escribió; el de una pantalla vieja, no.
    ('9000014810', 'Hernia inguinal derecha', 'Plastia con malla', null, 'K40.9', 'derecho'),
    ('9000014811', 'Apendicitis aguda', 'Apendicectomía', 'derecho', 'K35.8', null)
  ) v (nss, dx, op, lado, cie10, queda) loop
    s := pg_temp.solicitar('a1', f.nss, f.dx, f.op, f.lado, f.cie10);
    assert (pg_temp.cx(pg_temp.cirugia_de(s))).lado::text is not distinct from f.queda,
           f.nss || ': ' || coalesce((pg_temp.cx(pg_temp.cirugia_de(s))).lado::text, 'nulo');
    assert (pg_temp.cx(pg_temp.cirugia_de(s))).diagnostico_texto = f.dx, 'lo escrito no se toca';
    perform pg_temp.guardar(f.nss, pg_temp.cirugia_de(s));
  end loop;
end $$;
-- Lo que ya estaba guardado se conserva aunque el texto diga otra cosa o cambie.
reset role;
update public.cirugias set lado = 'izquierdo' where id = pg_temp.k('9000014801');
update public.cirugias set diagnostico_texto = 'Fractura de radio derecho, cerrada' where id = pg_temp.k('9000014801');
do $$ begin assert (pg_temp.cx(pg_temp.k('9000014801'))).lado = 'izquierdo'; end $$;

-- ── 2. El complemento igual al nombre del código ───────────────────────────────────────────────
set local role authenticated;
do $$
declare
  v_dx text := (select d.descripcion from public.cat_diagnosticos d where d.cie10 = 'S52.3');
  v_op text := (select c.descripcion from public.cat_cie9 c where c.codigo = '79.32');
  c public.cirugias;
begin
  perform pg_temp.como(pg_temp.u('d5'));
  perform pg_temp.guardar('igual', pg_temp.cirugia_de(pg_temp.solicitar('a1', '9000014820', v_dx, lower(v_op))));
  c := pg_temp.cx(pg_temp.k('igual'));
  assert c.diagnostico_texto = v_dx and c.procedimiento_planeado_texto = lower(v_op),
         row(c.diagnostico_texto, c.procedimiento_planeado_texto)::text;
  assert pg_temp.error_de($q$select pg_temp.solicitar('a1', '9000014821', '  ', 'RAFI')$q$) like '22023:diagnostico:%Falta el complemento%';
  assert pg_temp.error_de($q$select pg_temp.solicitar('a1', '9000014821', 'Fractura', 'RA')$q$) like '22023:procedimiento:%muy corto%';
  assert pg_temp.error_de(format($q$select pg_temp.solicitar('a1', '9000014821', %L, 'RAFI')$q$, repeat('a', 301)))
    like '22023:diagnostico:%muy largo%';
end $$;

-- ── 3. Llega a Piso ────────────────────────────────────────────────────────────────────────────
do $$
declare
  r jsonb;
  e public.estancias;
  n text;
  i integer := 0;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  foreach n in array array['9000014802', '9000014807', '9000014805', 'igual'] loop
    perform pg_temp.programar_por_hora(pg_temp.k(n), null, pg_temp.k('s' || (i % 3 + 1)),
                             pg_temp.t('a1', pg_temp.hoy('a1'), 480 + (i / 3) * 60), 60);
    i := i + 1;
  end loop;
  perform pg_temp.como(pg_temp.u('d6'));
  -- Leído del texto, y el que mandó una pantalla vieja.
  foreach n in array array['9000014802', '9000014807'] loop
    r := pg_temp.cerrar(n);
    assert r ->> 'ingreso' = 'creado', r::text;
    e := pg_temp.est((r ->> 'estancia_id')::uuid);
    assert e.lado = 'izquierdo', e.lado::text;
  end loop;
  -- Nadie lo dijo: entra igual y queda por completar en Piso.
  r := pg_temp.cerrar('9000014805');
  assert r ->> 'ingreso' = 'creado' and (pg_temp.est((r ->> 'estancia_id')::uuid)).lado is null, r::text;
  -- Igual al nombre del código: ya no se pide a mano.
  r := pg_temp.cerrar('igual');
  assert r ->> 'ingreso' = 'creado', r::text;
  assert (pg_temp.est((r ->> 'estancia_id')::uuid)).diagnostico_texto = (pg_temp.cx(pg_temp.k('igual'))).diagnostico_texto;
end $$;

-- ── 4. La marca de Piso, igual ─────────────────────────────────────────────────────────────────
reset role;
do $$
begin
  assert (select count(*) from public.cat_diagnosticos where admite_lado and valido) = 449;
  assert not (select admite_lado from public.cat_diagnosticos where cie10 = 'K40.9'), 'avisar en Quirófano no hace que Piso pregunte';
end $$;

-- ── 5. La vecina ───────────────────────────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  s uuid;
begin
  perform pg_temp.como(pg_temp.u('da'));
  s := pg_temp.solicitar('a2', '9000014802', 'Fractura de radio derecho', 'RAFI de radio');
  assert (pg_temp.cx(pg_temp.cirugia_de(s))).lado = 'derecho' and (pg_temp.cx(pg_temp.cirugia_de(s))).unidad_id = pg_temp.u('a2');
  assert (pg_temp.cx(pg_temp.k('9000014802'))).lado = 'izquierdo', 'el de A, con el mismo NSS, no se toca';
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert not exists (select from public.cirugias c where c.unidad_id = pg_temp.u('a1'));
  assert not exists (select from app.cola_externa() c where c.solicitud_id <> s);
  assert pg_temp.error_de(format('select app.fn_destino_tras_cirugia(%L, ''interna'', ''Fractura del radio'')', pg_temp.k('9000014805')))
    like 'P0002:%';
end $$;

rollback;
