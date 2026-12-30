-- Pruebas de 0805 (acceso, códigos de alta y de PIN, alta en bloque). Dos unidades: A (la que se
-- prueba) y B (la vecina: su jefe no da códigos a A, su código de hospital no canjea los de A).
-- · Agregar personas: solo jefe; grupo, fin y nombres validados; marca a quien ya está (sin
--   código); crea con lo mínimo (médico de base sin matrícula) y un código de alta de 7 días.
-- · Canje (0816): la unidad sale del código del hospital y el código se busca solo entre los de la
--   persona elegida; 'incorrecto' parejo (inexistente, de otra persona o de otra unidad);
--   'vencido' (también reemplazado o anulado por la jefatura) y 'usado'; el boleto gasta el
--   código una sola vez; límite por equipo. Los fallos por persona se prueban en 816.
-- · Código de PIN: solo jefe con huella fresca (no con PIN de la cuenta ni huella vieja); avisa a
--   la persona; vale 10 min; desde su sesión la persona crea el PIN.
-- · Nuevo código de alta (anula el anterior; no a quien ya tiene PIN de 6) y anular.
-- · El alta de Plantilla sigue exigiendo la matrícula.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.error_de(consulta text) returns text
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return sqlstate;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create or replace function pg_temp.u(n text) returns uuid
language sql as $$ select ('00000000-0000-0000-0000-0000000805' || n)::uuid $$;
create or replace function pg_temp.ph(persona uuid, pin text) returns text
language sql as $$ select encode(hmac(persona::text || ':' || pin, 'pimienta-de-prueba-805', 'sha256'), 'hex') $$;
-- Huella del código como la calcula el servidor: HMAC-SHA256(pimienta, 'codigo:' ‖ código).
create or replace function pg_temp.h(codigo text) returns bytea
language sql as $$ select hmac('codigo:' || codigo, 'pimienta-de-prueba-805', 'sha256') $$;
create or replace function pg_temp.eq(n text) returns bytea
language sql as $$ select sha256(convert_to('equipo-805-' || n, 'UTF8')) $$;
-- 0816: el código se revisa contra los de la persona elegida.
create or replace function pg_temp.revisar(hospital text, persona uuid, codigo text, equipo text default 'x') returns text
language sql as $$ select resultado from app.revisar_codigo(hospital, persona, pg_temp.h(codigo), pg_temp.eq(equipo)) $$;
create or replace function pg_temp.persona(nombre text, servicio uuid) returns uuid
language sql security definer set search_path = pg_catalog, public as $$
  select id from public.personal where nombre_completo = nombre and servicio_id = servicio
$$;
create or replace function pg_temp.codigo(persona uuid, tipo text) returns privado.codigos_acceso
language sql security definer set search_path = pg_catalog, public as $$
  select * from privado.codigos_acceso c where c.personal_id = persona and c.tipo = codigo.tipo
   order by c.creado_en desc, (c.anulado_en is null) desc limit 1
$$;
create or replace function pg_temp.vigentes(persona uuid) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from privado.codigos_acceso c where c.personal_id = persona and c.usado_en is null and c.anulado_en is null
$$;
create or replace function pg_temp.vencer(persona uuid, tipo text) returns void
language sql security definer set search_path = pg_catalog, public as $$
  update privado.codigos_acceso set creado_en = now() - interval '8 days', vence_en = now() - interval '1 second'
   where personal_id = persona and codigos_acceso.tipo = vencer.tipo and usado_en is null and anulado_en is null
$$;
create or replace function pg_temp.hoy() returns date
language sql security definer set search_path = pg_catalog, public as $$
  select app.hoy_del_servicio(pg_temp.u('b1'))
$$;
create or replace function pg_temp.huella_fresca(usuario uuid, sesion uuid, metodo text, hace interval) returns void
language sql security definer set search_path = pg_catalog, public as $$
  insert into privado.segundo_factor_sesiones (sesion_auth, user_id, verificado_en, confirmado_en, metodo)
  values (sesion, usuario, now() - hace, now() - hace, metodo)
  on conflict (sesion_auth) do update set verificado_en = excluded.verificado_en, metodo = excluded.metodo
$$;
create or replace function pg_temp.avisos(servicio uuid, tipo text, destinatario uuid) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from public.notificaciones n
   where n.servicio_id = servicio and n.tipo = avisos.tipo and n.destinatario_id = avisos.destinatario
$$;
create or replace function pg_temp.eventos(servicio uuid, tipo text, persona uuid) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from public.eventos_acceso e
   where e.servicio_id = servicio and e.tipo = eventos.tipo and e.personal_id = persona
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- A (a1/b1, hgz-prueba-805-a): jefa e1 (cuenta f1, sesión de Auth …f9); residente c1
--   «Ana Uno» (PIN de 6, con su teléfono d1); médico de base c4 «Darío Cuatro» (sin PIN).
-- B (a2/b2, hgz-prueba-805-b): jefe e2 (cuenta f2); residente c8 «Ana Uno» (mismo nombre).
insert into public.unidades (id, nombre) values
  (pg_temp.u('a1'), 'Hospital de prueba A'), (pg_temp.u('a2'), 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Cirugía A', 'cirugia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Cirugía B', 'cirugia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 4, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
-- Desde 0822 cada unidad nace con su dirección al azar: aquí se usa una conocida (la prueba
-- termina con rollback: la guarda «nunca sin dirección» se prueba en 822).
set constraints privado.codigo_hospital_siempre deferred;
update privado.codigos_hospital set revocado_en = now()
 where revocado_en is null and unidad_id in (pg_temp.u('a1'), pg_temp.u('a2'));
insert into privado.codigos_hospital (unidad_id, codigo) values
  (pg_temp.u('a1'), 'hgz-prueba-805-a'), (pg_temp.u('a2'), 'hgz-prueba-805-b');
insert into auth.users (id, is_anonymous) values (pg_temp.u('f1'), false), (pg_temp.u('f2'), false);
insert into auth.users (id, is_anonymous) select pg_temp.u('d' || n), true from generate_series(0, 9) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefa Prueba A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Prueba B', pg_temp.u('f2'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Ana Uno'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Ana Uno');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select p.id, p.unidad_id, p.servicio_id, 'R1' from public.personal p where p.id in (pg_temp.u('c1'), pg_temp.u('c8'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Darío Cuatro');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  values (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), '80500001');
insert into privado.pines (personal_id, hash, version, pimienta_version)
  values (pg_temp.u('c1'), crypt(pg_temp.ph(pg_temp.u('c1'), '135792'), gen_salt('bf', 4)), 2, 1);
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c1'), 'pin', pg_temp.eq('tel1'), 'Tel 1', null),
                           pg_temp.u('d1'), true, pg_temp.eq('tel1'))).id;
grant execute on all functions in schema pg_temp to public;

-- ── 0. Privilegios y forma ─────────────────────────────────────────────────────
do $$
begin
  assert has_function_privilege('authenticated', 'app.fn_agregar_personas(text[], bytea[], text, date, text[])', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fn_nuevo_codigo_alta(uuid, bytea)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fn_dar_codigo_pin(uuid, bytea)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fn_anular_codigo(uuid)', 'EXECUTE');
  assert has_function_privilege('service_role', 'app.revisar_codigo(text, uuid, bytea, bytea)', 'EXECUTE');
  assert has_function_privilege('service_role', 'app.canjear_codigo(text, uuid, bytea, bytea, text, inet)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.canjear_codigo(text, uuid, bytea, bytea, text, inet)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.revisar_codigo(text, uuid, bytea, bytea)', 'EXECUTE');
  assert not has_function_privilege('service_role', 'app.fn_dar_codigo_pin(uuid, bytea)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.guardar_codigo(public.personal, text, bytea, uuid)', 'EXECUTE');
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'privado.codigos_acceso'::regclass);
  assert not has_table_privilege('service_role', 'privado.codigos_acceso', 'SELECT');
  assert not has_table_privilege('authenticated', 'privado.codigos_acceso', 'SELECT');
end $$;

-- ── 1. Agregar personas ────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como(pg_temp.u('d1'));
do $$
begin
  assert pg_temp.error_de(format('select * from app.fn_agregar_personas(%L, %L, %L, null)',
    array['Nadie Nuevo'], array[pg_temp.h('ZZZZZZZZ')], 'residente')) = '42501', 'un residente no da de alta';
end $$;
select pg_temp.como(pg_temp.u('f1'));
do $$
declare
  r record;
  n integer := 0;
begin
  assert pg_temp.error_de(format('select * from app.fn_agregar_personas(%L, %L, %L, null)',
    array['Zoe Nueva'], array[pg_temp.h('AAAAAAAA')], 'jefe')) = '22023', 'grupo';
  assert pg_temp.error_de(format('select * from app.fn_agregar_personas(%L, %L, %L, %L)',
    array['Zoe Nueva'], array[pg_temp.h('AAAAAAAA')], 'medico_base', pg_temp.hoy() + 30)) = '22023', 'fin solo de residentes';
  assert pg_temp.error_de(format('select * from app.fn_agregar_personas(%L, %L, %L, %L)',
    array['Zoe Nueva'], array[pg_temp.h('AAAAAAAA')], 'residente', pg_temp.hoy() - 30)) = '22023', 'fin pasado';
  assert pg_temp.error_de(format('select * from app.fn_agregar_personas(%L, %L, %L, null)',
    array['Zoe Nueva', 'zoé  nueva'], array[pg_temp.h('AAAAAAAA'), pg_temp.h('AAAAAAAC')], 'residente')) = '22023', 'repetidos';
  assert pg_temp.error_de(format('select * from app.fn_agregar_personas(%L, %L, %L, null)',
    array['Zoe Nueva', 'Pedro Nuevo'], array[pg_temp.h('AAAAAAAA')], 'residente')) = '22023', 'un código por persona';
  assert pg_temp.error_de(format('select * from app.fn_agregar_personas(%L, %L, %L, null)',
    array['Zo'], array[pg_temp.h('AAAAAAAA')], 'residente')) = '22023', 'nombre corto';
  assert pg_temp.error_de(format('select * from app.fn_agregar_personas(%L, %L, %L, null)',
    array['Zoe Nueva'], array['\x00'::bytea], 'residente')) = '22023', 'huella';

  for r in select * from app.fn_agregar_personas(
             array['Zoe Nueva', '  ANA   uno ', 'Pedro   Nuevo'],
             array[pg_temp.h('ACDEFGHJ'), pg_temp.h('KMNPQRTU'), pg_temp.h('VWXY3467')],
             'residente', pg_temp.hoy() + 60) loop
    n := n + 1;
    assert r.orden = n;
    if n = 2 then
      assert r.ya_estaba and r.persona = pg_temp.u('c1') and r.nombre = 'Ana Uno' and r.vence_en is null,
        'ya estaba: sin código';
    else
      assert not r.ya_estaba and r.vence_en = now() + interval '7 days';
    end if;
  end loop;
  assert n = 3;
  assert (select array_agg(nombre order by orden) from app.fn_agregar_personas(
            array['Darío Cuatro'], array[pg_temp.h('CCCCCCCC')], 'medico_base', null)) = array['Darío Cuatro'];
  assert pg_temp.error_de(format('select * from app.fn_agregar_personas(array[%L], array[%L::bytea], %L, null)',
    'Lía Base', pg_temp.h('DDDDDDDD'), 'medico_base')) = '23502', 'un médico nuevo, solo con su matrícula (1481)';
end $$;
reset role;
do $$
declare
  pedro uuid := pg_temp.persona('Pedro Nuevo', pg_temp.u('b1'));
begin
  assert (select rotante and fin_rotacion = app.hoy_del_servicio(pg_temp.u('b1')) + 60 and grado is null
            from public.residentes where personal_id = pedro), 'residente con lo mínimo y su fin';
  assert pg_temp.persona('Lía Base', pg_temp.u('b1')) is null, 'sin matrícula no quedó';
  assert pg_temp.vigentes(pg_temp.u('c1')) = 0, 'a quien ya estaba no se le da código';
  assert pg_temp.vigentes(pg_temp.u('c4')) = 0;
  assert pg_temp.eventos(pg_temp.u('b1'), 'codigo_alta_creado', pedro) = 1;
  assert (pg_temp.codigo(pedro, 'alta')).creado_por = pg_temp.u('e1');
end $$;
-- B agrega a «Ana Uno» (la suya ya está) y a «Zoe Nueva» (la de A no cuenta).
set local role authenticated;
select pg_temp.como(pg_temp.u('f2'));
do $$
begin
  assert (select array_agg(ya_estaba order by orden) from app.fn_agregar_personas(
            array['Ana Uno', 'Zoe Nueva'], array[pg_temp.h('EEEEEEEE'), pg_temp.h('ACDEFGHJ')], 'residente', null))
       = array[true, false], 'la misma huella puede repetirse en otra unidad';
  assert (select array_agg(persona) from app.revisar_personas_nuevas(array['Ana Uno'])) = array[pg_temp.u('c8')];
end $$;
reset role;

-- ── 2. Canjear el código de alta ───────────────────────────────────────────────
set local role service_role;
do $$
declare
  r record;
  b1 text;
  b2 text;
  s public.sesiones_dispositivo;
  zoe uuid := pg_temp.persona('Zoe Nueva', pg_temp.u('b1'));
begin
  assert pg_temp.error_de(format('select app.revisar_codigo(%L, %L, %L, %L)', 'hgz-prueba-805-a', zoe,
                                 pg_temp.h('ACDEFGHJ'), '\x00'::bytea)) = '22023';
  assert pg_temp.error_de(format('select app.revisar_codigo(%L, %L, %L, %L)', 'hgz-prueba-805-a', zoe,
                                 '\x00'::bytea, pg_temp.eq('x'))) = '22023';
  r := app.revisar_codigo('hgz-prueba-805-a', zoe, pg_temp.h('ACDEFGHJ'), pg_temp.eq('x'));
  assert r.resultado = 'ok' and r.nombre = 'Zoe Nueva' and r.tipo = 'alta';
  r := app.revisar_codigo('hgz-prueba-805-b', pg_temp.persona('Zoe Nueva', pg_temp.u('b2')), pg_temp.h('ACDEFGHJ'),
                          pg_temp.eq('x'));
  assert r.resultado = 'ok' and r.nombre = 'Zoe Nueva', 'en B, la Zoe de B';
  r := app.revisar_codigo('hgz-prueba-805-b', zoe, pg_temp.h('ACDEFGHJ'), pg_temp.eq('x'));
  assert r.resultado = 'incorrecto' and r.nombre is null, 'la Zoe de A en B: como si no existiera';
  assert pg_temp.revisar('hgz-prueba-805-a', zoe, 'VWXY3467') = 'incorrecto', 'el de Pedro no sirve para Zoe';
  assert pg_temp.revisar('hgz-prueba-805-a', zoe, 'XXXXXXXX') = 'incorrecto', 'inexistente';
  assert pg_temp.revisar('no-existe', zoe, 'ACDEFGHJ') = 'incorrecto';

  -- «Sí, soy yo» en dos navegadores a la vez: dos boletos, solo uno entra.
  r := app.canjear_codigo('hgz-prueba-805-a', zoe, pg_temp.h('ACDEFGHJ'), pg_temp.eq('zoe1'), 'Tel Zoe', null);
  assert r.resultado = 'ok' and r.persona = zoe and r.tipo = 'alta' and r.boleto is not null;
  b1 := r.boleto;
  b2 := (app.canjear_codigo('hgz-prueba-805-a', zoe, pg_temp.h('ACDEFGHJ'), pg_temp.eq('zoe2'), 'Tel Zoe 2', null)).boleto;
  assert pg_temp.revisar('hgz-prueba-805-a', zoe, 'ACDEFGHJ') = 'ok', 'revisar y emitir el boleto no lo gastan';
  -- El boleto de zoe1 no se canjea desde el navegador de zoe2 (y no se gasta).
  assert pg_temp.error_de(format('select app.canjear_boleto(%L, %L, true, %L)', b1, pg_temp.u('d2'),
                                 pg_temp.eq('zoe2'))) = '28000', 'otro equipo';
  s := app.canjear_boleto(b1, pg_temp.u('d2'), true, pg_temp.eq('zoe1'));
  assert s.origen = 'codigo' and s.personal_declarado_id = zoe and s.unidad_id = pg_temp.u('a1') and s.recordado;
  assert pg_temp.error_de(format('select app.canjear_boleto(%L, %L, true, %L)', b2, pg_temp.u('d3'), pg_temp.eq('zoe2'))) = '28000', 'ya gastado';
  assert pg_temp.revisar('hgz-prueba-805-a', zoe, 'ACDEFGHJ') = 'usado';
  assert (app.canjear_codigo('hgz-prueba-805-a', zoe, pg_temp.h('ACDEFGHJ'), pg_temp.eq('zoe3'), 'X', null)).boleto is null;
  assert pg_temp.revisar('hgz-prueba-805-b', pg_temp.persona('Zoe Nueva', pg_temp.u('b2')), 'ACDEFGHJ') = 'ok',
    'el de B sigue';
end $$;
reset role;
-- Zoe crea su PIN desde la sesión del código.
set local role authenticated;
select pg_temp.como(pg_temp.u('d2'));
do $$
begin
  perform app.fn_definir_pin(pg_temp.ph(pg_temp.persona('Zoe Nueva', pg_temp.u('b1')), '246813'));
end $$;
reset role;
do $$
begin
  assert pg_temp.eventos(pg_temp.u('b1'), 'codigo_usado', pg_temp.persona('Zoe Nueva', pg_temp.u('b1'))) = 1;
  -- Vence el de Pedro.
  perform pg_temp.vencer(pg_temp.persona('Pedro Nuevo', pg_temp.u('b1')), 'alta');
end $$;
set local role service_role;
do $$
declare
  e text;
  n integer;
  pedro uuid := pg_temp.persona('Pedro Nuevo', pg_temp.u('b1'));
begin
  assert pg_temp.revisar('hgz-prueba-805-a', pedro, 'VWXY3467') = 'vencido';
  assert (app.canjear_codigo('hgz-prueba-805-a', pedro, pg_temp.h('VWXY3467'), pg_temp.eq('p'), 'X', null)).resultado = 'vencido';
  -- Límite: 20 intentos por 10 min desde un equipo en la unidad.
  n := 0;
  for i in 1 .. 30 loop
    begin
      perform pg_temp.revisar('hgz-prueba-805-a', pg_temp.u('99'), 'XXXXXXX' || i, 'freno');
    exception when others then
      e := sqlstate;
      exit;
    end;
    n := n + 1;
  end loop;
  assert e = '54000' and n = 20, format('freno tras %s', n);
  assert pg_temp.revisar('hgz-prueba-805-b', pg_temp.u('99'), 'XXXXXXXX', 'freno') = 'incorrecto', 'en B, su propio límite';
end $$;
reset role;

-- ── 3. Nuevo código de alta y anular ───────────────────────────────────────────
set local role authenticated;
select pg_temp.como(pg_temp.u('f1'));
do $$
declare
  pedro uuid := pg_temp.persona('Pedro Nuevo', pg_temp.u('b1'));
begin
  assert app.fn_nuevo_codigo_alta(pedro, pg_temp.h('NUEVOPDR')) = now() + interval '7 days';
  assert pg_temp.vigentes(pedro) = 1, 'anula el anterior';
  assert pg_temp.error_de(format('select app.fn_nuevo_codigo_alta(%L, %L)', pg_temp.u('c1'), pg_temp.h('CCCCCCC1'))) = '22023',
    'ya tiene PIN de 6';
  assert pg_temp.error_de(format('select app.fn_nuevo_codigo_alta(%L, %L)', pg_temp.u('c8'), pg_temp.h('CCCCCCC2'))) = '42501',
    'la de la vecina no';
  assert pg_temp.error_de(format('select app.fn_nuevo_codigo_alta(%L, %L)', pg_temp.u('e1'), pg_temp.h('CCCCCCC3'))) = '42501',
    'la jefa entra con cuenta';
  assert app.fn_nuevo_codigo_alta(pg_temp.u('c4'), pg_temp.h('DARIO001')) is not null;
end $$;
select pg_temp.como(pg_temp.u('f2'));
do $$
begin
  assert app.fn_anular_codigo(pg_temp.u('c4')) = 0, 'B no anula lo de A';
end $$;
reset role;
set local role service_role;
do $$
declare
  pedro uuid := pg_temp.persona('Pedro Nuevo', pg_temp.u('b1'));
begin
  assert pg_temp.revisar('hgz-prueba-805-a', pedro, 'VWXY3467') = 'vencido', 'el anterior, reemplazado';
  assert pg_temp.revisar('hgz-prueba-805-a', pedro, 'NUEVOPDR') = 'ok';
  assert pg_temp.revisar('hgz-prueba-805-a', pg_temp.u('c4'), 'DARIO001') = 'ok';
  assert pg_temp.revisar('hgz-prueba-805-a', pedro, 'DARIO001') = 'incorrecto', 'el de Darío no es de Pedro';
end $$;
reset role;
set local role authenticated;
select pg_temp.como(pg_temp.u('f1'));
do $$
begin
  assert app.fn_anular_codigo(pg_temp.u('c4')) = 1;
end $$;
reset role;
set local role service_role;
do $$
begin
  assert pg_temp.revisar('hgz-prueba-805-a', pg_temp.u('c4'), 'DARIO001') = 'vencido', 'anulado por la jefa';
end $$;
reset role;

-- ── 4. Código de PIN (10 min, solo con la huella del jefe) ─────────────────────
set local role authenticated;
select pg_temp.como(pg_temp.u('f1'));
select set_config('request.jwt.claims', format('{"session_id": "%s"}', pg_temp.u('f9')), true);
do $$
begin
  assert pg_temp.error_de(format('select app.fn_dar_codigo_pin(%L, %L)', pg_temp.u('c1'), pg_temp.h('PIN111'))) = '42501',
    'sin huella';
  perform pg_temp.huella_fresca(pg_temp.u('f1'), pg_temp.u('f9'), 'pin', interval '1 minute');
  assert pg_temp.error_de(format('select app.fn_dar_codigo_pin(%L, %L)', pg_temp.u('c1'), pg_temp.h('PIN111'))) = '42501',
    'con el PIN de la cuenta no';
  perform pg_temp.huella_fresca(pg_temp.u('f1'), pg_temp.u('f9'), 'passkey', interval '6 minutes');
  assert pg_temp.error_de(format('select app.fn_dar_codigo_pin(%L, %L)', pg_temp.u('c1'), pg_temp.h('PIN111'))) = '42501',
    'huella vieja';
  perform pg_temp.huella_fresca(pg_temp.u('f1'), pg_temp.u('f9'), 'passkey', interval '1 minute');
  assert pg_temp.error_de(format('select app.fn_dar_codigo_pin(%L, %L)', pg_temp.u('c8'), pg_temp.h('PIN111'))) = '42501',
    'a la vecina no';
  assert app.fn_dar_codigo_pin(pg_temp.u('c1'), pg_temp.h('PIN111')) = now() + interval '10 minutes';
  assert app.fn_dar_codigo_pin(pg_temp.u('c4'), pg_temp.h('PIN444')) is not null, 'también a quien no tiene PIN';
end $$;
-- El jefe de B, aun con huella fresca, no da códigos a A.
select pg_temp.como(pg_temp.u('f2'));
select set_config('request.jwt.claims', format('{"session_id": "%s"}', pg_temp.u('f8')), true);
do $$
begin
  perform pg_temp.huella_fresca(pg_temp.u('f2'), pg_temp.u('f8'), 'passkey', interval '1 minute');
  assert pg_temp.error_de(format('select app.fn_dar_codigo_pin(%L, %L)', pg_temp.u('c1'), pg_temp.h('PIN999'))) = '42501';
end $$;
reset role;
do $$
begin
  assert pg_temp.avisos(pg_temp.u('b1'), 'codigo_pin_dado', pg_temp.u('c1')) = 1, 'aviso a la persona';
  assert pg_temp.eventos(pg_temp.u('b1'), 'codigo_pin_dado', pg_temp.u('c1')) = 1;
  assert pg_temp.avisos(pg_temp.u('b2'), 'codigo_pin_dado', pg_temp.u('c1')) = 0;
  perform pg_temp.vencer(pg_temp.u('c4'), 'pin');
end $$;
set local role service_role;
do $$
declare
  r record;
  s public.sesiones_dispositivo;
begin
  assert pg_temp.revisar('hgz-prueba-805-a', pg_temp.u('c4'), 'PIN444') = 'vencido', 'el de PIN vencido';
  assert pg_temp.revisar('hgz-prueba-805-b', pg_temp.u('c1'), 'PIN111') = 'incorrecto', 'el de A en B';
  r := app.canjear_codigo('hgz-prueba-805-a', pg_temp.u('c1'), pg_temp.h('PIN111'), pg_temp.eq('c1nuevo'), 'Tel nuevo', null);
  assert r.resultado = 'ok' and r.tipo = 'pin' and r.persona = pg_temp.u('c1');
  s := app.canjear_boleto(r.boleto, pg_temp.u('d4'), true, pg_temp.eq('c1nuevo'));
  assert s.origen = 'codigo' and s.personal_declarado_id = pg_temp.u('c1');
  assert pg_temp.revisar('hgz-prueba-805-a', pg_temp.u('c1'), 'PIN111') = 'usado', 'el de PIN usado';
end $$;
reset role;
set local role authenticated;
select pg_temp.como(pg_temp.u('d4'));
do $$
begin
  perform app.fn_definir_pin(pg_temp.ph(pg_temp.u('c1'), '864213'));
  assert (select tiene_pin from app.fn_estado_sesion(false));
end $$;
reset role;

-- ── 5. El alta de Plantilla sigue exigiendo matrícula ──────────────────────────
set local role authenticated;
select pg_temp.como(pg_temp.u('f1'));
do $$
begin
  assert pg_temp.error_de($q$select app.fn_alta_medico_base('Sin Matrícula', null)$q$) = '23502';
  assert pg_temp.error_de($q$select app.fn_alta_medico_base('Sin Matrícula', ' - ')$q$) = '23502';
  assert app.fn_alta_medico_base('Con Matrícula', '80500099') is not null;
end $$;
reset role;

rollback;
