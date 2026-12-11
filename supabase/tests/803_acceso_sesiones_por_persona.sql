-- Pruebas de 0803 (acceso, sesiones por persona, boletos y entrada con nombre + PIN). Dos
-- unidades: A (la que se prueba) y B (la vecina: no ve ni toca nada de A y su tope no depende del
-- de A).
-- · entrar_con_pin: solo service_role; la unidad sale del código del hospital; respuesta pareja
--   ('incorrecto') para PIN mal, sin PIN, PIN de 4, persona inexistente, de la vecina, jefe o
--   código de hospital inválido; 'terminado' solo tras PIN correcto; pausa, apagado y tope del
--   hospital (el de A no frena a B); límite de 20 intentos por equipo; formatos.
-- · canjear_boleto: un solo uso, 60 s, usuario anónimo, solo en el equipo del boleto; sesión de la persona (origen 'pin', sin
--   enlace, recordada); máximo 2 recordados (el tercero entra «solo esta vez»); el mismo
--   navegador no gasta un lugar; evento y aviso de equipo nuevo.
-- · fn_recordar_este_equipo: con lugar, true; sin lugar, false.
-- · estado_de_sesion: recordada 30 días sin entrar → 'requiere_pin' (sin acceso; el PIN la abre);
--   180 → 'cerrada'; «solo esta vez» se cierra a las 12 h (mantener_accesos la revoca); las de
--   enlace siguen como antes.
-- · canjear_enlace marca origen y recordado; revocar el enlace no tumba una sesión migrada.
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
language sql as $$ select ('00000000-0000-0000-0000-0000000803' || n)::uuid $$;
create or replace function pg_temp.ph(persona uuid, pin text) returns text
language sql as $$ select encode(hmac(persona::text || ':' || pin, 'pimienta-de-prueba-803', 'sha256'), 'hex') $$;
-- Equipo: SHA-256 de una cookie de prueba.
create or replace function pg_temp.eq(n text) returns bytea
language sql as $$ select sha256(convert_to('equipo-803-' || n, 'UTF8')) $$;
create or replace function pg_temp.entrar(hospital text, persona uuid, pin text, equipo text default 'x')
returns record language sql as $$
  select * from app.entrar_con_pin(hospital, persona, pg_temp.ph(persona, pin), pg_temp.eq(equipo), 'Navegador 803', null)
$$;
create or replace function pg_temp.res(hospital text, persona uuid, pin text, equipo text default 'x') returns text
language sql as $$
  select resultado from app.entrar_con_pin(hospital, persona, pg_temp.ph(persona, pin), pg_temp.eq(equipo), 'Navegador 803', null)
$$;
create or replace function pg_temp.boleto(hospital text, persona uuid, pin text, equipo text default 'x') returns text
language sql as $$
  select boleto from app.entrar_con_pin(hospital, persona, pg_temp.ph(persona, pin), pg_temp.eq(equipo), 'Navegador 803', null)
$$;
create or replace function pg_temp.s(id uuid) returns public.sesiones_dispositivo
language sql security definer set search_path = pg_catalog, public as $$
  select * from public.sesiones_dispositivo x where x.id = s.id
$$;
create or replace function pg_temp.estado(id uuid) returns text
language sql security definer set search_path = pg_catalog, public as $$
  select app.estado_de_sesion(x) from public.sesiones_dispositivo x where x.id = estado.id
$$;
-- Lleva la sesión N horas al pasado (creación, uso y actividad).
create or replace function pg_temp.envejecer(id uuid, horas integer) returns void
language sql security definer set search_path = pg_catalog, public as $$
  update public.sesiones_dispositivo
     set creado_en = creado_en - make_interval(hours => horas), ultimo_uso_en = ultimo_uso_en - make_interval(hours => horas)
   where sesiones_dispositivo.id = envejecer.id;
  update privado.actividad_sesiones
     set actividad_en = actividad_en - make_interval(hours => horas),
         desbloqueada_en = desbloqueada_en - make_interval(hours => horas)
   where sesion_id = envejecer.id;
$$;
create or replace function pg_temp.fallos(persona uuid, clase text) returns privado.pin_fallos
language sql security definer set search_path = pg_catalog, public as $$
  select * from privado.pin_fallos f where f.personal_id = persona and f.clase = fallos.clase
$$;
create or replace function pg_temp.expirar(persona uuid) returns void
language sql security definer set search_path = pg_catalog, public as $$
  update privado.pin_fallos set pausado_hasta = now() - interval '1 second'
   where personal_id = persona and pausado_hasta is not null
$$;
create or replace function pg_temp.eventos(servicio uuid, tipo text, persona uuid default null) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from public.eventos_acceso e
   where e.servicio_id = servicio and e.tipo = eventos.tipo and (persona is null or e.personal_id = persona)
$$;
create or replace function pg_temp.avisos(servicio uuid, tipo text, destinatario uuid) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from public.notificaciones n
   where n.servicio_id = servicio and n.tipo = avisos.tipo and n.destinatario_id = avisos.destinatario
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- A (a1/b1, código hgz-prueba-803-a): jefa e1 (cuenta f1); residentes c1 «Ana Uno» (PIN 6),
--   c2 «Bruno Dos» (sin PIN), c3 «Carla Tres» (solo PIN de 4), c5 «Elena Cinco» (rotación
--   terminada; PIN 6); médico de base c4 «Darío Cuatro» (PIN 6); residente c6 (PIN 6, para el
--   apagado). Usuarios anónimos d0…d9.
-- B (a2/b2, código hgz-prueba-803-b): jefe e2 (cuenta f2); residente c8 (PIN 6).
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
  (pg_temp.u('a1'), 'hgz-prueba-803-a'), (pg_temp.u('a2'), 'hgz-prueba-803-b');
insert into auth.users (id, is_anonymous) values (pg_temp.u('f1'), false), (pg_temp.u('f2'), false);
insert into auth.users (id, is_anonymous) select pg_temp.u('d' || n), true from generate_series(0, 9) n;
insert into auth.users (id, is_anonymous) select pg_temp.u('9' || n), true from generate_series(0, 9) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefa Prueba A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Prueba B', pg_temp.u('f2'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Ana Uno'),
  (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Bruno Dos'),
  (pg_temp.u('c3'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Carla Tres'),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Elena Cinco'),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Fabio Seis'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Ana Vecina');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado, rotante, fin_rotacion)
  select p.id, p.unidad_id, p.servicio_id, 'R1', p.id = pg_temp.u('c5'),
         case when p.id = pg_temp.u('c5') then app.hoy_del_servicio(p.servicio_id) - 1 end
    from public.personal p
   where p.tipo = 'residente' and p.servicio_id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Darío Cuatro');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  values (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), '80300001');
insert into privado.pines (personal_id, hash, version, pimienta_version)
  select x, crypt(pg_temp.ph(x, '135792'), gen_salt('bf', 4)), 2, 1
    from unnest(array[pg_temp.u('c1'), pg_temp.u('c4'), pg_temp.u('c5'), pg_temp.u('c6'), pg_temp.u('c8')]) x;
insert into privado.pines (personal_id, hash) values (pg_temp.u('c3'), crypt('4321', gen_salt('bf', 4)));
grant execute on all functions in schema pg_temp to public;

-- ── 0. Privilegios y forma ─────────────────────────────────────────────────────
do $$
begin
  assert has_function_privilege('service_role', 'app.entrar_con_pin(text, uuid, text, bytea, text, inet)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.entrar_con_pin(text, uuid, text, bytea, text, inet)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.entrar_con_pin(text, uuid, text, bytea, text, inet)', 'EXECUTE');
  assert has_function_privilege('service_role', 'app.canjear_boleto(text, uuid, boolean, bytea)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.canjear_boleto(text, uuid, boolean, bytea)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fn_recordar_este_equipo()', 'EXECUTE');
  assert not has_function_privilege('service_role', 'app.emitir_boleto(uuid, text, bytea, text, inet, uuid)', 'EXECUTE');
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'privado.boletos_acceso'::regclass);
  assert not has_table_privilege('authenticated', 'privado.boletos_acceso', 'SELECT');
  assert not has_table_privilege('service_role', 'privado.boletos_acceso', 'SELECT');
  -- Una sesión de PIN sin persona, o con enlace, no se puede guardar.
  assert pg_temp.error_de(format($q$insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, origen)
                                    values (%L, %L, %L, 'personal', 'pin')$q$, pg_temp.u('d0'), pg_temp.u('b1'), pg_temp.u('a1'))) = '23514';
  assert pg_temp.error_de(format($q$insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito)
                                    values (%L, %L, %L, 'personal')$q$, pg_temp.u('d0'), pg_temp.u('b1'), pg_temp.u('a1'))) = '23514',
    'una sesión de enlace sin enlace';
end $$;

-- ── 1. Entrar con nombre + PIN: respuesta pareja ───────────────────────────────
set local role service_role;
do $$
declare
  r record;
  t0 timestamptz;
begin
  assert pg_temp.error_de(format('select app.entrar_con_pin(%L, %L, %L, %L, null, null)', 'hgz-prueba-803-a',
                                 pg_temp.u('c1'), '135792', pg_temp.eq('x'))) = '22023', 'el PIN en claro no';
  assert pg_temp.error_de(format('select app.entrar_con_pin(%L, %L, %L, %L, null, null)', 'hgz-prueba-803-a',
                                 pg_temp.u('c1'), pg_temp.ph(pg_temp.u('c1'), '135792'), '\x00'::bytea)) = '22023', 'equipo';

  assert pg_temp.res('hgz-prueba-803-a', pg_temp.u('c1'), '246810') = 'incorrecto', 'PIN mal';
  assert pg_temp.res('hgz-prueba-803-a', pg_temp.u('c2'), '135792') = 'incorrecto', 'sin PIN';
  assert pg_temp.res('hgz-prueba-803-a', pg_temp.u('c3'), '432100') = 'incorrecto', 'solo PIN de 4';
  t0 := clock_timestamp();
  assert pg_temp.res('hgz-prueba-803-a', gen_random_uuid(), '135792') = 'incorrecto', 'no existe';
  assert clock_timestamp() - t0 > interval '1 millisecond', 'también corre bcrypt';
  assert pg_temp.res('hgz-prueba-803-a', pg_temp.u('c8'), '135792') = 'incorrecto', 'de la vecina, con su PIN bueno';
  assert pg_temp.res('hgz-prueba-803-b', pg_temp.u('c1'), '135792') = 'incorrecto', 'A por el código de B';
  assert pg_temp.res('hgz-prueba-803-a', pg_temp.u('e1'), '135792') = 'incorrecto', 'la jefa entra con su cuenta';
  assert pg_temp.res('no-existe', pg_temp.u('c1'), '135792') = 'incorrecto', 'hospital inexistente';
  assert (pg_temp.fallos(pg_temp.u('c8'), 'otros')).personal_id is null, 'a la vecina no se le cuenta nada';
  assert (pg_temp.fallos(pg_temp.u('c2'), 'otros')).fallos_tanda = 1, 'el fallo cuenta también sin PIN';
  assert (pg_temp.fallos(pg_temp.u('c1'), 'otros')).fallos_tanda = 1, 'el código de B no le cuenta a c1';

  -- Correcto: boleto, sin pausa; limpia su clase.
  r := pg_temp.entrar('hgz-prueba-803-a', pg_temp.u('c1'), '135792');
  assert r.resultado = 'ok' and r.boleto ~ '^[A-Za-z0-9_-]{43}$' and r.pausado_hasta is null;
  assert (pg_temp.fallos(pg_temp.u('c1'), 'otros')).fallos_tanda = 0;
  -- Terminado solo tras PIN correcto.
  assert pg_temp.res('hgz-prueba-803-a', pg_temp.u('c5'), '000111') = 'incorrecto';
  r := pg_temp.entrar('hgz-prueba-803-a', pg_temp.u('c5'), '135792');
  assert r.resultado = 'terminado' and r.boleto is null;
end $$;

-- ── 2. Pausa, apagado y límite por equipo ──────────────────────────────────────
-- 0828: desde un equipo que no es suyo nadie llega a la pausa ni al apagado; desde el suyo (una
-- sesión suya vigente, «p-suyo» de c4 y «q-suyo» de c6), sí.
reset role;
insert into auth.users (id, is_anonymous) values (pg_temp.u('e4'), true), (pg_temp.u('e6'), true);
insert into public.sesiones_dispositivo
  (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, compartida, origen, recordado, equipo)
values (pg_temp.u('e4'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c4'), true, false, 'pin', true, pg_temp.eq('p-suyo')),
       (pg_temp.u('e6'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c6'), true, false, 'pin', true, pg_temp.eq('q-suyo'));
set local role service_role;
do $$
declare
  i integer;
  r record;
  e text;
begin
  for i in 1 .. 4 loop
    assert pg_temp.res('hgz-prueba-803-a', pg_temp.u('c4'), '000111', 'p') = 'incorrecto';
  end loop;
  -- 0825: desde ese mismo origen (sin IP, el equipo) ya no se prueba a c4.
  assert pg_temp.res('hgz-prueba-803-a', pg_temp.u('c4'), '000111', 'p') = 'frenado';
  -- 0828: desde otro equipo ajeno, tampoco cuenta (ya lleva 4): no se pausa.
  assert pg_temp.res('hgz-prueba-803-a', pg_temp.u('c4'), '000111', 'p-otro') = 'incorrecto';
  assert (pg_temp.fallos(pg_temp.u('c4'), 'otros')).pausado_hasta is null;
  -- Desde su propio equipo, el quinto la pausa.
  r := pg_temp.entrar('hgz-prueba-803-a', pg_temp.u('c4'), '000111', 'p-suyo');
  assert r.resultado = 'pausado' and r.pausado_hasta = now() + interval '10 minutes', r::text;
  r := pg_temp.entrar('hgz-prueba-803-a', pg_temp.u('c4'), '135792', 'p-otro');
  assert r.resultado = 'pausado' and r.boleto is null, 'pausado aunque ponga el bueno';
  -- c6: 10 fallos desde 10 equipos ajenos no lo apagan (se queda en 4); desde el suyo, 10 sí.
  for i in 1 .. 10 loop
    perform pg_temp.res('hgz-prueba-803-a', pg_temp.u('c6'), '000111', 'q' || i);
  end loop;
  assert (pg_temp.fallos(pg_temp.u('c6'), 'otros')).fallos_desde_ok = 4;
  assert pg_temp.res('hgz-prueba-803-a', pg_temp.u('c6'), '000111', 'q-suyo') = 'pausado';
  perform pg_temp.expirar(pg_temp.u('c6'));
  for i in 6 .. 9 loop
    assert pg_temp.res('hgz-prueba-803-a', pg_temp.u('c6'), '000111', 'q-suyo') = 'incorrecto';
  end loop;
  assert pg_temp.res('hgz-prueba-803-a', pg_temp.u('c6'), '000111', 'q-suyo') = 'apagado';
  assert pg_temp.res('hgz-prueba-803-a', pg_temp.u('c6'), '135792', 'q11') = 'apagado';
  -- El mismo equipo: 20 intentos por 10 min en la unidad (cuentan también los frenados).
  e := null;
  for i in 1 .. 30 loop
    begin
      perform pg_temp.res('hgz-prueba-803-a', pg_temp.u('c2'), '000111', 'q');
    exception when others then
      e := sqlstate;
      exit;
    end;
  end loop;
  assert e = '54000', 'demasiados intentos desde un equipo';
end $$;
reset role;
update public.sesiones_dispositivo set revocada_en = now() where id in (pg_temp.u('e4'), pg_temp.u('e6'));

-- ── 3. Tope del hospital: A en pausa, B no ─────────────────────────────────────
insert into public.eventos_acceso (unidad_id, servicio_id, tipo, detalle)
values (pg_temp.u('a1'), pg_temp.u('b1'), 'tope_hospital', 'prueba');
set local role service_role;
do $$
declare
  r record;
begin
  r := pg_temp.entrar('hgz-prueba-803-a', pg_temp.u('c1'), '135792', 't');
  assert r.resultado = 'tope_hospital' and r.boleto is null
     and r.pausado_hasta between now() + interval '14 minutes' and clock_timestamp() + interval '15 minutes';
  assert (pg_temp.fallos(pg_temp.u('c1'), 'otros')).fallos_tanda = 0, 'en tope no se cuenta';
  assert pg_temp.res('hgz-prueba-803-b', pg_temp.u('c8'), '135792', 't') = 'ok', 'la vecina sigue';
end $$;
reset role;

-- ── 4. Canjear el boleto: un solo uso, máximo 2 recordados ─────────────────────
-- (El tope de A dura 15 min: los boletos de A se emiten directo para esta parte.)
create temp table bol (n text primary key, b text) on commit drop;
grant all on bol to public;
insert into bol
  select 'c1-' || n, app.emitir_boleto(pg_temp.u('c1'), 'pin', pg_temp.eq('tel' || n), 'Tel ' || n, null)
    from generate_series(1, 5) n;
insert into bol values ('c4', app.emitir_boleto(pg_temp.u('c4'), 'pin', pg_temp.eq('c4'), 'Tel c4', null));
insert into bol values ('c1-mismo', app.emitir_boleto(pg_temp.u('c1'), 'pin', pg_temp.eq('tel1'), 'Tel 1 otra vez', null));
insert into bol values ('c1-vencido', app.emitir_boleto(pg_temp.u('c1'), 'pin', pg_temp.eq('tel9'), 'Tel 9', null));
update privado.boletos_acceso set vence_en = now() - interval '1 second', creado_en = now() - interval '1 minute'
 where huella = sha256(convert_to((select b from bol where n = 'c1-vencido'), 'UTF8'));
set local role service_role;
do $$
declare
  s public.sesiones_dispositivo;
begin
  assert pg_temp.error_de(format('select app.canjear_boleto(%L, %L, true, %L)', 'no-existe', pg_temp.u('d1'),
                                 pg_temp.eq('tel1'))) = '28000';
  assert pg_temp.error_de(format('select app.canjear_boleto(%L, %L, true, %L)', (select b from bol where n = 'c1-vencido'),
                                 pg_temp.u('d1'), pg_temp.eq('tel9'))) = '28000', 'vencido';
  assert pg_temp.error_de(format('select app.canjear_boleto(%L, %L, true, %L)', (select b from bol where n = 'c1-1'),
                                 pg_temp.u('f1'), pg_temp.eq('tel1'))) = '22023', 'usuario no anónimo';
  -- El boleto solo se canjea en el equipo para el que se emitió (mismo 28000; no se gasta).
  assert pg_temp.error_de(format('select app.canjear_boleto(%L, %L, true, %L)', (select b from bol where n = 'c1-1'),
                                 pg_temp.u('d1'), pg_temp.eq('tel2'))) = '28000', 'otro equipo';
  assert pg_temp.error_de(format('select app.canjear_boleto(%L, %L, true, null)', (select b from bol where n = 'c1-1'),
                                 pg_temp.u('d1'))) = '28000', 'sin equipo';

  s := app.canjear_boleto((select b from bol where n = 'c1-1'), pg_temp.u('d1'), true, pg_temp.eq('tel1'));
  assert s.id = pg_temp.u('d1') and s.servicio_id = pg_temp.u('b1') and s.unidad_id = pg_temp.u('a1')
     and s.personal_declarado_id = pg_temp.u('c1') and s.nombre_fijo and not s.compartida
     and s.enlace_id is null and s.origen = 'pin' and s.recordado and s.equipo = pg_temp.eq('tel1')
     and s.navegador = 'Tel 1';
  assert pg_temp.error_de(format('select app.canjear_boleto(%L, %L, true, %L)', (select b from bol where n = 'c1-1'),
                                 pg_temp.u('d2'), pg_temp.eq('tel1'))) = '28000', 'un solo uso';
  s := app.canjear_boleto((select b from bol where n = 'c1-2'), pg_temp.u('d2'), true, pg_temp.eq('tel2'));
  assert s.recordado, 'segundo recordado';
  s := app.canjear_boleto((select b from bol where n = 'c1-3'), pg_temp.u('d3'), true, pg_temp.eq('tel3'));
  assert not s.recordado, 'el tercero entra solo esta vez';
  s := app.canjear_boleto((select b from bol where n = 'c1-4'), pg_temp.u('d4'), false, pg_temp.eq('tel4'));
  assert not s.recordado, 'pidió solo esta vez';
  -- El mismo navegador (tel1) que vuelve a entrar: cierra su sesión anterior, no gasta lugar.
  s := app.canjear_boleto((select b from bol where n = 'c1-mismo'), pg_temp.u('d5'), true, pg_temp.eq('tel1'));
  assert s.recordado, 'reemplaza a la de ese mismo navegador';
  assert (pg_temp.s(pg_temp.u('d1'))).revocada_en is not null;
  -- Otra persona no se cuenta con c1.
  s := app.canjear_boleto((select b from bol where n = 'c4'), pg_temp.u('d6'), true, pg_temp.eq('c4'));
  assert s.recordado and s.personal_declarado_id = pg_temp.u('c4');
end $$;
reset role;
do $$
begin
  assert pg_temp.eventos(pg_temp.u('b1'), 'entrada_pin', pg_temp.u('c1')) = 5;
  assert pg_temp.eventos(pg_temp.u('b1'), 'equipo_nuevo', pg_temp.u('c1')) = 5;
  assert pg_temp.avisos(pg_temp.u('b1'), 'equipo_nuevo', pg_temp.u('c1')) = 5, 'aviso a la persona';
  assert pg_temp.eventos(pg_temp.u('b2'), 'equipo_nuevo') = 0;
  assert (select count(*) from public.sesiones_dispositivo
           where personal_declarado_id = pg_temp.u('c1') and recordado and revocada_en is null) = 2;
end $$;

-- ── 5. Recordar este equipo ────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como(pg_temp.u('d3'));
do $$
begin
  assert (app.sesion()).id = pg_temp.u('d3');
  assert not app.fn_recordar_este_equipo(), 'sin lugar';
  -- Cierra uno de sus equipos y ya hay lugar.
  assert app.fn_cerrar_mi_dispositivo(pg_temp.u('d2'));
  assert app.fn_recordar_este_equipo();
  assert (app.sesion()).recordado;
  assert app.fn_recordar_este_equipo(), 'ya recordado: true';
end $$;
select pg_temp.como(pg_temp.u('d4'));
do $$
begin
  assert not app.fn_recordar_este_equipo(), 'otra vez sin lugar (d3 y d5)';
end $$;
-- La jefa de B no ve las sesiones de A; la de A sí.
select pg_temp.como(pg_temp.u('f2'));
do $$
begin
  assert not exists (select from public.sesiones_dispositivo where unidad_id = pg_temp.u('a1'));
end $$;
select pg_temp.como(pg_temp.u('f1'));
do $$
begin
  assert (select count(*) from public.sesiones_dispositivo where personal_declarado_id = pg_temp.u('c1')) = 5;
  assert pg_temp.error_de('select app.fn_recordar_este_equipo()') = '42501', 'la cuenta de la jefa no';
end $$;
reset role;

-- ── 6. Estados por tiempo: requiere PIN, 180 días, solo esta vez ───────────────
do $$
begin
  assert pg_temp.estado(pg_temp.u('d5')) = 'vigente';
  perform pg_temp.envejecer(pg_temp.u('d5'), 24 * 31);
  assert pg_temp.estado(pg_temp.u('d5')) = 'requiere_pin', '30 días sin entrar';
  perform pg_temp.envejecer(pg_temp.u('d3'), 24 * 181);
  assert pg_temp.estado(pg_temp.u('d3')) = 'cerrada', '180 días';
  assert pg_temp.estado(pg_temp.u('d4')) = 'vigente';
  perform pg_temp.envejecer(pg_temp.u('d4'), 13);
  assert pg_temp.estado(pg_temp.u('d4')) = 'cerrada', 'solo esta vez: 12 h';
end $$;
set local role authenticated;
select pg_temp.como(pg_temp.u('d5'));
do $$
declare
  r record;
begin
  assert (app.sesion()).id is null, 'requiere PIN: sin acceso';
  assert (select estado from app.fn_estado_sesion(false)) = 'requiere_pin';
  r := app.fn_desbloquear_con_pin(pg_temp.ph(pg_temp.u('c1'), '000111'));
  assert r.resultado = 'incorrecto';
  r := app.fn_desbloquear_con_pin(pg_temp.ph(pg_temp.u('c1'), '135792'));
  assert r.resultado = 'ok';
  assert (app.sesion()).id = pg_temp.u('d5'), 'el PIN la abre';
end $$;
reset role;
do $$
declare
  n integer;
begin
  n := app.mantener_accesos();
  assert (pg_temp.s(pg_temp.u('d3'))).revocada_en is not null, '180 días: cerrada';
  assert (pg_temp.s(pg_temp.u('d4'))).revocada_en is not null, 'solo esta vez: cerrada';
  assert (pg_temp.s(pg_temp.u('d5'))).revocada_en is null;
  assert (pg_temp.s(pg_temp.u('d6'))).revocada_en is null;
end $$;

-- ── 7. Enlaces: origen, recordado y sesiones migradas ──────────────────────────
create temp table tok on commit drop as
  select app.crear_enlace_persona(pg_temp.u('c2')) as c2, app.crear_enlace_piso(pg_temp.u('b1')) as piso;
do $$
declare
  s public.sesiones_dispositivo;
begin
  s := app.canjear_enlace((select c2 from tok), pg_temp.u('d7'), 'Tel enlace', null);
  assert s.origen = 'enlace' and s.recordado and s.enlace_id is not null;
  s := app.canjear_enlace((select c2 from tok), pg_temp.u('d8'), 'Tel enlace 2', null);
  s := app.canjear_enlace((select piso from tok), pg_temp.u('d9'), 'Piso', null);
  assert s.origen = 'piso' and not s.recordado and s.compartida;
  -- Las de enlace sin migrar: 30 días sin entrar, cerrada (no 'requiere_pin').
  perform pg_temp.envejecer(pg_temp.u('d8'), 24 * 31);
  assert pg_temp.estado(pg_temp.u('d8')) = 'cerrada';
  -- Una migrada (0808) sobrevive a la revocación del enlace.
  update public.sesiones_dispositivo set migrada_en = now() where id = pg_temp.u('d7');
  update privado.enlaces_acceso set revocado_en = now() where personal_id = pg_temp.u('c2') and revocado_en is null;
  assert (pg_temp.s(pg_temp.u('d7'))).revocada_en is null, 'migrada: sigue';
  assert (pg_temp.s(pg_temp.u('d8'))).revocada_en is not null, 'sin migrar: se cierra';
  assert pg_temp.error_de(format('update public.sesiones_dispositivo set origen = %L where id = %L', 'pin', pg_temp.u('d7'))) = 'P0001',
    'el origen no cambia';
end $$;

-- ── 8. Vecina: B entra a lo suyo, nada de A ────────────────────────────────────
set local role service_role;
do $$
declare
  s public.sesiones_dispositivo;
begin
  s := app.canjear_boleto(pg_temp.boleto('hgz-prueba-803-b', pg_temp.u('c8'), '135792', 'b'), pg_temp.u('90'), true,
                          pg_temp.eq('b'));
  assert s.unidad_id = pg_temp.u('a2') and s.servicio_id = pg_temp.u('b2') and s.personal_declarado_id = pg_temp.u('c8');
end $$;
reset role;
set local role authenticated;
select pg_temp.como(pg_temp.u('90'));
do $$
begin
  assert (app.sesion()).unidad_id = pg_temp.u('a2');
  assert not exists (select from public.personal where unidad_id = pg_temp.u('a1')), 'la vecina no ve a A';
  assert not app.fn_cerrar_mi_dispositivo(pg_temp.u('d5')), 'ni cierra un equipo de A';
end $$;
reset role;
do $$
begin
  assert (pg_temp.s(pg_temp.u('d5'))).revocada_en is null;
end $$;

rollback;
