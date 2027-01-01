-- Pruebas de 0810 (acceso: colegiada, moderador, contrato v2 y filtro de tipo en Piso). Dos
-- unidades: A (anfitrión Cirugía A, que estrena su jefa; otro servicio, Ortopedia A) y B (la
-- vecina, anfitrión sembrado por operador).
-- 1. Una sesión de la colegiada (y el moderador sin jefatura) lee CERO filas de cada tabla de
--    public (bucle sobre el catálogo; su propia fila de sesión es la única) y ninguna función de
--    authenticated, llamada por ella, cambia una sola fila de public. 1b: ni ella ni el moderador
--    sin jefatura suben, quitan ni ven fotos de perfil (0809, solo de Piso).
-- 2. La colegiada de la unidad vecina no entra por A, no ve ni toca nada de A; el moderador de B no
--    toca a la colegiada de A.
-- 3. Moderador: alta en bloque (validaciones, idempotencia por referencia, huella del servidor),
--    códigos (el de PIN con huella fresca), cambiar datos, baja, nombrar/quitar moderador, alta de
--    moderador sin cuenta e instalación de su cuenta; quien no es moderador recibe 42501.
-- 4. Contrato v2 por tipo de sesión: jefe (titular del anfitrión y de otro servicio), base,
--    residente, colegiada, moderador, computadora del piso y sin sesión.
-- 5. Entrada de la colegiada: búsqueda, nombre + PIN, passkey y código, con su ámbito propio; Piso
--    no la ve (plantilla, accesos, búsqueda y PIN del piso, dispositivo compartido, enlace).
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
-- Cuenta con su sesión de Auth (para el segundo factor).
create or replace function pg_temp.cuenta(usuario uuid, sesion uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', usuario::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', sesion), true)
$$;
create or replace function pg_temp.u(n text) returns uuid
language sql as $$ select ('00000000-0000-0000-0000-0000000810' || n)::uuid $$;
create or replace function pg_temp.ph(persona uuid, pin text) returns text
language sql as $$ select encode(hmac(persona::text || ':' || pin, 'pimienta-de-prueba-810', 'sha256'), 'hex') $$;
create or replace function pg_temp.h(codigo text) returns bytea
language sql as $$ select hmac('codigo:' || codigo, 'pimienta-de-prueba-810', 'sha256') $$;
create or replace function pg_temp.hx(codigo text) returns text
language sql as $$ select encode(pg_temp.h(codigo), 'hex') $$;
create or replace function pg_temp.eq(n text) returns bytea
language sql as $$ select sha256(convert_to('equipo-810-' || n, 'UTF8')) $$;
create or replace function pg_temp.elemento(ref text, nombre text, grupo text, origen text, codigo text) returns jsonb
language sql as $$
  select jsonb_strip_nulls(jsonb_build_object('referencia', pg_temp.u('7' || substr(ref, 2)), 'nombre', nombre, 'grupo', grupo,
                                              'servicio_origen_nombre', origen, 'huella', pg_temp.hx(codigo)))
$$;
create or replace function pg_temp.persona(nombre text, servicio uuid) returns uuid
language sql security definer set search_path = pg_catalog, public as $$
  select id from public.personal where nombre_completo = nombre and servicio_id = servicio
$$;
create or replace function pg_temp.huella_fresca(usuario uuid, sesion uuid, metodo text, hace interval) returns void
language sql security definer set search_path = pg_catalog, public as $$
  insert into privado.segundo_factor_sesiones (sesion_auth, user_id, verificado_en, confirmado_en, metodo)
  values (sesion, usuario, now() - hace, now() - hace, metodo)
  on conflict (sesion_auth) do update set verificado_en = excluded.verificado_en, metodo = excluded.metodo
$$;
create or replace function pg_temp.dar_pin(persona uuid, pin text) returns void
language sql security definer set search_path = pg_catalog, public, extensions as $$
  insert into privado.pines (personal_id, hash, version, pimienta_version)
  values (persona, crypt(pg_temp.ph(persona, pin), gen_salt('bf', 4)), 2, 1)
  on conflict (personal_id) do update set hash = excluded.hash, version = 2, pimienta_version = 1, apagado_en = null
$$;
create or replace function pg_temp.sesion(id uuid) returns public.sesiones_dispositivo
language sql security definer set search_path = pg_catalog, public as $$
  select * from public.sesiones_dispositivo where sesiones_dispositivo.id = sesion.id
$$;
create or replace function pg_temp.moderador_de(persona uuid) returns uuid
language sql security definer set search_path = pg_catalog, public as $$
  select id from public.moderadores_colegiada where personal_id = persona and anulado_en is null
$$;
create or replace function pg_temp.eventos(servicio uuid, tipo text, persona uuid) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from public.eventos_acceso e
   where e.servicio_id = servicio and e.tipo = eventos.tipo and e.personal_id = persona
$$;
create or replace function pg_temp.vigentes(persona uuid, tipo text) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from privado.codigos_acceso c
   where c.personal_id = persona and c.tipo = vigentes.tipo and c.usado_en is null and c.anulado_en is null
$$;
-- Huella de todo public, privado y auditoria (filas y contenido), para ver que nada cambió.
create or replace function pg_temp.foto_public() returns table (tabla text, foto text)
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  r record;
begin
  for r in select n.nspname, c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname in ('public', 'privado', 'auditoria') and c.relkind in ('r', 'p') order by 1, 2 loop
    tabla := r.nspname || '.' || r.relname;
    execute format('select count(*) || '':'' || coalesce(md5(string_agg(x::text, '','' order by x::text)), ''-'') from %I.%I x',
                   r.nspname, r.relname) into foto;
    return next;
  end loop;
end $$;
-- Cuántas filas ve el rol actual en cada tabla de public (con su RLS).
create or replace function pg_temp.visibles() returns table (tabla text, filas bigint)
language plpgsql as $$
declare
  r record;
begin
  for r in select c.relname from pg_class c
            where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') order by 1 loop
    tabla := r.relname;
    if has_any_column_privilege(current_user, ('public.' || quote_ident(r.relname))::regclass, 'SELECT') then
      execute format('select count(*) from public.%I', r.relname) into filas;
    else
      filas := 0;
    end if;
    return next;
  end loop;
end $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
-- A (a1, hgz-prueba-810-a): Cirugía A (b1, el anfitrión): jefa e1 (cuenta f1), residente c1 «Ana
--   Uno», médico de base c4 «Darío Cuatro»; Ortopedia A (b3): jefe e3 (cuenta f3), médico de base
--   c5 «Carlos Cinco» (cuenta f5), residente c6 «Rita Seis».
-- B (a2, hgz-prueba-810-b): Cirugía B (b2, anfitrión sembrado por operador): jefe e2 (cuenta f2),
--   residente c8.
insert into public.unidades (id, nombre) values
  (pg_temp.u('a1'), 'Hospital de prueba A'), (pg_temp.u('a2'), 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Cirugía A', 'cirugia'),
  (pg_temp.u('b3'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Cirugía B', 'cirugia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 4, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'), pg_temp.u('b3'));
-- Desde 0822 cada unidad nace con su dirección al azar: aquí se usa una conocida (la prueba
-- termina con rollback: la guarda «nunca sin dirección» se prueba en 822).
set constraints privado.codigo_hospital_siempre deferred;
update privado.codigos_hospital set revocado_en = now()
 where revocado_en is null and unidad_id in (pg_temp.u('a1'), pg_temp.u('a2'));
insert into privado.codigos_hospital (unidad_id, codigo) values
  (pg_temp.u('a1'), 'hgz-prueba-810-a'), (pg_temp.u('a2'), 'hgz-prueba-810-b');
insert into auth.users (id, is_anonymous)
  select pg_temp.u('f' || n), false from generate_series(1, 7) n;
insert into auth.users (id, is_anonymous) select pg_temp.u('d' || n), true from generate_series(0, 9) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefa Prueba A', pg_temp.u('f1')),
  (pg_temp.u('e3'), pg_temp.u('a1'), pg_temp.u('b3'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f3')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Prueba B', pg_temp.u('f2'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Ana Uno'),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b3'), 'residente', 'Rita Seis'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Beto Ocho');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select p.id, p.unidad_id, p.servicio_id, 'R1' from public.personal p
   where p.id in (pg_temp.u('c1'), pg_temp.u('c6'), pg_temp.u('c8'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Darío Cuatro', null),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b3'), 'medico_base', 'Carlos Cinco', pg_temp.u('f5'));
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), '81000004'),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b3'), '81000005');
select pg_temp.dar_pin(pg_temp.u('c1'), '135792');
select pg_temp.dar_pin(pg_temp.u('c4'), '135792');
select pg_temp.dar_pin(pg_temp.u('c6'), '135792');
-- Teléfonos: c1 (d1), c4 (d4), c6 (d6).
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c1'), 'pin', pg_temp.eq('c1'), 'Tel c1', null), pg_temp.u('d1'), true, pg_temp.eq('c1'))).id;
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c4'), 'pin', pg_temp.eq('c4'), 'Tel c4', null), pg_temp.u('d4'), true, pg_temp.eq('c4'))).id;
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c6'), 'pin', pg_temp.eq('c6'), 'Tel c6', null), pg_temp.u('d6'), true, pg_temp.eq('c6'))).id;
-- Computadora del piso de Cirugía A (d5).
insert into privado.enlaces_acceso (servicio_id, unidad_id, ambito, token_hash, para_piso)
  values (pg_temp.u('b1'), pg_temp.u('a1'), 'personal', sha256(convert_to('token-piso-810', 'UTF8')), true);
select (app.canjear_enlace('token-piso-810', pg_temp.u('d5'), 'Piso', null)).id;
-- B: anfitrión sembrado por operador.
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values (pg_temp.u('a2'), pg_temp.u('b2'));
grant execute on all functions in schema pg_temp to public;

-- ── 0. Privilegios y forma ─────────────────────────────────────────────────────────────────────
do $$
begin
  assert has_function_privilege('authenticated', 'app.fn_alta_colegiada_en_bloque(jsonb)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fn_cambiar_datos_colegiada(uuid, text, text, text, jsonb, uuid)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.contexto_acceso()', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.moderador()', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.persona_de_entrada(uuid, uuid)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_nombrar_moderador(uuid, uuid)', 'EXECUTE');
  assert not has_function_privilege('service_role', 'app.fn_alta_colegiada_en_bloque(jsonb)', 'EXECUTE');
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.colegiada_miembros'::regclass);
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.moderadores_colegiada'::regclass);
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'privado.colegiada_anfitrion'::regclass);
  assert not has_table_privilege('authenticated', 'public.colegiada_miembros', 'INSERT, UPDATE, DELETE');
  assert not has_table_privilege('authenticated', 'privado.colegiada_anfitrion', 'SELECT');
  -- Columnas del resultado del alta en bloque (contrato).
  assert (select array_agg(a order by n) from unnest(
            (select proargnames from pg_proc where oid = 'app.fn_alta_colegiada_en_bloque(jsonb)'::regprocedure))
            with ordinality x (a, n))
       = array['p_personas', 'referencia', 'personal_id', 'vence_en', 'ya_existia'];
  -- Un moderador puede tener cuenta; la colegiada no.
  assert pg_temp.error_de(format($q$insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
                                    values (%L, %L, 'colegiada_medico', 'Sin Cuenta', %L)$q$,
                                 pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('f7'))) = '23514';
end $$;

-- ── 3a. Estrenar la colegiada y alta en bloque ─────────────────────────────────────────────────
set local role authenticated;
-- Sin colegiada en A todavía: nadie modera.
select pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));
do $$
begin
  assert not app.es_moderador();
  assert pg_temp.error_de(format('select * from app.fn_alta_colegiada_en_bloque(%L)',
    jsonb_build_array(pg_temp.elemento('r1', 'Nadie Nuevo', 'colegiada_medico', null, 'AAAAAAAA')))) = '42501';
end $$;
-- El jefe de otro servicio no la estrena en el suyo después de A; el residente nunca.
select pg_temp.como(pg_temp.u('d1'));
do $$ begin assert pg_temp.error_de('select app.fn_estrenar_colegiada()') = '42501'; end $$;
select pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));
do $$
begin
  assert app.fn_estrenar_colegiada() = pg_temp.u('b1');
  assert app.fn_estrenar_colegiada() = pg_temp.u('b1'), 'idempotente';
  assert app.es_moderador(), 'la jefa titular del anfitrión es moderadora de fábrica';
  assert app.servicio_colegiada() = pg_temp.u('b1');
end $$;
select pg_temp.cuenta(pg_temp.u('f3'), pg_temp.u('93'));
do $$
begin
  assert pg_temp.error_de('select app.fn_estrenar_colegiada()') = '23505', 'una colegiada por hospital';
  assert not app.es_moderador(), 'el jefe de otro servicio no modera';
  assert app.servicio_colegiada() is null;
  assert pg_temp.error_de(format('select * from app.fn_alta_colegiada_en_bloque(%L)',
    jsonb_build_array(pg_temp.elemento('r1', 'Nadie Nuevo', 'colegiada_medico', null, 'AAAAAAAA')))) = '42501';
end $$;

select pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));
do $$
declare
  r record;
  n integer := 0;
begin
  -- Validaciones (todo o nada).
  assert pg_temp.error_de('select * from app.fn_alta_colegiada_en_bloque(''{}''::jsonb)') = '22023', 'no es arreglo';
  assert pg_temp.error_de('select * from app.fn_alta_colegiada_en_bloque(''[]''::jsonb)') = '22023', 'vacío';
  assert pg_temp.error_de(format('select * from app.fn_alta_colegiada_en_bloque(%L)',
    jsonb_build_array(pg_temp.elemento('r1', 'Nadie Nuevo', 'medico_base', null, 'AAAAAAAA')))) = '22023', 'grupo';
  assert pg_temp.error_de(format('select * from app.fn_alta_colegiada_en_bloque(%L)',
    jsonb_build_array(pg_temp.elemento('r1', 'Na', 'colegiada_medico', null, 'AAAAAAAA')))) = '22023', 'nombre';
  assert pg_temp.error_de(format('select * from app.fn_alta_colegiada_en_bloque(%L)',
    jsonb_build_array(jsonb_build_object('referencia', 'no-uuid', 'nombre', 'Nadie Nuevo', 'grupo', 'colegiada_medico',
                                         'huella', pg_temp.hx('AAAAAAAA'))))) = '22023', 'referencia';
  assert pg_temp.error_de(format('select * from app.fn_alta_colegiada_en_bloque(%L)',
    jsonb_build_array(jsonb_build_object('referencia', pg_temp.u('71'), 'nombre', 'Nadie Nuevo',
                                         'grupo', 'colegiada_medico', 'huella', 'ACDEFGHJ')))) = '22023',
    'nunca el código en claro: solo su huella';
  assert pg_temp.error_de(format('select * from app.fn_alta_colegiada_en_bloque(%L)',
    jsonb_build_array(pg_temp.elemento('r1', 'Nadie Nuevo', 'colegiada_medico', repeat('x', 121), 'AAAAAAAA')))) = '22023',
    'servicio de origen largo';
  assert pg_temp.error_de(format('select * from app.fn_alta_colegiada_en_bloque(%L)',
    jsonb_build_array(pg_temp.elemento('r1', 'Nadie Nuevo', 'colegiada_medico', null, 'AAAAAAAA'),
                      pg_temp.elemento('r1', 'Otro Nuevo', 'colegiada_medico', null, 'AAAAAAAC')))) = '22023',
    'referencias repetidas';

  for r in select * from app.fn_alta_colegiada_en_bloque(jsonb_build_array(
             pg_temp.elemento('r1', 'Marta Colegiada', 'colegiada_medico', '  Urología ', 'ACDEFGHJ'),
             pg_temp.elemento('r2', 'Ana  Asistente', 'colegiada_asistente', 'Enfermería', 'KMNPQRTU'),
             pg_temp.elemento('r3', 'Ana Uno', 'colegiada_medico', null, 'VWXY3467'))) loop
    n := n + 1;
    assert r.referencia = pg_temp.u('7' || n) and not r.ya_existia and r.vence_en = now() + interval '7 days';
    assert r.personal_id is not null;
  end loop;
  assert n = 3;
  -- Idempotente por referencia: la misma lista no crea a nadie ni da código nuevo.
  assert (select array_agg(ya_existia order by referencia) from app.fn_alta_colegiada_en_bloque(jsonb_build_array(
            pg_temp.elemento('r1', 'Marta Colegiada', 'colegiada_medico', 'Urología', 'CCCCCCCC'),
            pg_temp.elemento('r4', 'Pepe Almacén', 'colegiada_asistente', 'Almacén', 'DDDDDDDD'))))
       = array[true, false];
  -- 0816: el código va atado a la persona; el mismo número puede ser de dos personas de la unidad.
  -- (Se deshace para no cambiar las cuentas de abajo.)
  begin
    assert (select not ya_existia from app.fn_alta_colegiada_en_bloque(
      jsonb_build_array(pg_temp.elemento('r5', 'Luis Repetido', 'colegiada_medico', null, 'ACDEFGHJ'))));
    raise exception 'deshacer' using errcode = 'P0099';
  exception when sqlstate 'P0099' then
    null;
  end;
end $$;
reset role;
do $$
declare
  marta uuid := pg_temp.persona('Marta Colegiada', pg_temp.u('b1'));
begin
  assert (select tipo = 'colegiada_medico' and servicio_id = pg_temp.u('b1') and unidad_id = pg_temp.u('a1')
            from public.personal where id = marta), 'en el anfitrión';
  assert (select servicio_origen_nombre = 'Urología' and referencia_externa = pg_temp.u('71')::text
            from public.colegiada_miembros where personal_id = marta);
  assert pg_temp.persona('Ana Asistente', pg_temp.u('b1')) is not null, 'nombre limpio';
  assert pg_temp.vigentes(marta, 'alta') = 1, 'un código de alta, no dos';
  assert (select creado_por from privado.codigos_acceso where personal_id = marta) = pg_temp.u('e1');
  assert pg_temp.eventos(pg_temp.u('b1'), 'colegiada_alta', marta) = 1;
  assert (select count(*) from public.colegiada_miembros where unidad_id = pg_temp.u('a1')) = 4;
end $$;
-- B da de alta a la suya (con una referencia que A ya usó: cada colegiada la suya).
set local role authenticated;
select pg_temp.cuenta(pg_temp.u('f2'), pg_temp.u('92'));
do $$
begin
  assert (select bool_and(not ya_existia) from app.fn_alta_colegiada_en_bloque(jsonb_build_array(
            pg_temp.elemento('r1', 'Berta Colegiada', 'colegiada_medico', 'Urología B', 'ACDEFGHJ'))))
    , 'misma referencia y misma huella en otra unidad';
end $$;
reset role;
select pg_temp.dar_pin(pg_temp.persona('Marta Colegiada', pg_temp.u('b1')), '246810');
select pg_temp.dar_pin(pg_temp.persona('Berta Colegiada', pg_temp.u('b2')), '246810');

-- ── 5. Entrada de la colegiada por la dirección del hospital ───────────────────────────────────
do $$
declare
  marta uuid := pg_temp.persona('Marta Colegiada', pg_temp.u('b1'));
  berta uuid := pg_temp.persona('Berta Colegiada', pg_temp.u('b2'));
  r record;
  s public.sesiones_dispositivo;
begin
  -- Búsqueda: con su grupo y su servicio de origen; nunca la de la otra unidad.
  select * into r from app.buscar_personas('hgz-prueba-810-a', 'marta', pg_temp.eq('x1'));
  assert r.ref = marta and r.grupo = 'colegiada_medico' and r.detalle = 'Colegiada · Urología', r::text;
  assert not exists (select from app.buscar_personas('hgz-prueba-810-a', 'berta', pg_temp.eq('x1')));
  assert (select count(*) from app.buscar_personas('hgz-prueba-810-a', 'ana', pg_temp.eq('x1'))) = 3,
    'Ana Uno (residente), Ana Asistente y Ana Uno (colegiada)';
  -- Nombre + PIN: la colegiada de A en A; la de B no entra por A (misma respuesta que un PIN malo).
  r := app.entrar_con_pin('hgz-prueba-810-a', marta, pg_temp.ph(marta, '246810'), pg_temp.eq('m1'), 'Tel Marta', null);
  assert r.resultado = 'ok' and r.boleto is not null;
  s := app.canjear_boleto(r.boleto, pg_temp.u('d2'), true, pg_temp.eq('m1'));
  assert s.ambito = 'colegiada' and s.nombre_fijo and not s.compartida and s.servicio_id = pg_temp.u('b1'),
    'la sesión de la colegiada nace con su ámbito';
  r := app.entrar_con_pin('hgz-prueba-810-a', berta, pg_temp.ph(berta, '246810'), pg_temp.eq('m2'), 'Tel', null);
  assert r.resultado = 'incorrecto' and r.boleto is null, 'la vecina no entra por A';
  r := app.entrar_con_pin('hgz-prueba-810-b', berta, pg_temp.ph(berta, '246810'), pg_temp.eq('m2'), 'Tel Berta', null);
  assert r.resultado = 'ok';
  s := app.canjear_boleto(r.boleto, pg_temp.u('d3'), true, pg_temp.eq('m2'));
  assert s.ambito = 'colegiada' and s.servicio_id = pg_temp.u('b2');
  -- Passkey reconocible en un equipo nuevo.
  insert into privado.credenciales_webauthn (id, personal_id, llave_publica, contador)
  values ('credencial-marta-810', marta, '\x01', 0);
  assert (select personal_id from app.persona_de_credencial('hgz-prueba-810-a', 'credencial-marta-810')) = marta;
  assert not exists (select from app.persona_de_credencial('hgz-prueba-810-b', 'credencial-marta-810'));
  r := app.entrar_con_passkey('hgz-prueba-810-b', 'credencial-marta-810', 0, pg_temp.eq('m3'), 'x', null);
  assert r.resultado = 'no_valida';
  r := app.entrar_con_passkey('hgz-prueba-810-a', 'credencial-marta-810', 0, pg_temp.eq('m3'), 'Tablet Marta', null);
  assert r.resultado = 'ok';
  assert (app.canjear_boleto(r.boleto, pg_temp.u('d7'), false, pg_temp.eq('m3'))).ambito = 'colegiada';
  -- Código de alta: la asistente entra con el suyo.
  r := app.revisar_codigo('hgz-prueba-810-a', pg_temp.persona('Ana Asistente', pg_temp.u('b1')),
                          pg_temp.h('KMNPQRTU'), pg_temp.eq('m4'));
  assert r.resultado = 'ok' and r.nombre = 'Ana Asistente' and r.tipo = 'alta';
  assert (app.revisar_codigo('hgz-prueba-810-b', pg_temp.persona('Ana Asistente', pg_temp.u('b1')),
                             pg_temp.h('KMNPQRTU'), pg_temp.eq('m4'))).resultado = 'incorrecto';
  r := app.canjear_codigo('hgz-prueba-810-a', pg_temp.persona('Ana Asistente', pg_temp.u('b1')),
                          pg_temp.h('KMNPQRTU'), pg_temp.eq('m4'), 'Tel Ana', null);
  assert r.resultado = 'ok';
  s := app.canjear_boleto(r.boleto, pg_temp.u('d8'), true, pg_temp.eq('m4'));
  assert s.ambito = 'colegiada' and s.origen = 'codigo';
end $$;
-- Ninguna otra sesión con su nombre: ni la computadora del piso, ni un dispositivo compartido, ni
-- un enlace personal; y una sesión de ámbito 'colegiada' solo es de la colegiada.
do $$
declare
  marta uuid := pg_temp.persona('Marta Colegiada', pg_temp.u('b1'));
  v_enlace uuid := (select id from privado.enlaces_acceso where servicio_id = pg_temp.u('b1') and para_piso);
begin
  assert pg_temp.error_de(format($q$insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito,
      enlace_id, personal_declarado_id, nombre_fijo, compartida, origen)
      values (%L, %L, %L, 'personal', %L, %L, false, true, 'piso')$q$,
      pg_temp.u('d9'), pg_temp.u('b1'), pg_temp.u('a1'), v_enlace, marta)) = '42501', 'computadora del piso';
  assert pg_temp.error_de(format($q$insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito,
      personal_declarado_id, nombre_fijo, compartida, origen, recordado)
      values (%L, %L, %L, 'colegiada', %L, true, false, 'pin', false)$q$,
      pg_temp.u('d9'), pg_temp.u('b1'), pg_temp.u('a1'), pg_temp.u('c1'))) = '42501', 'ámbito colegiada sin colegiada';
  assert pg_temp.error_de(format('update public.sesiones_dispositivo set personal_declarado_id = %L where id = %L',
      marta, pg_temp.u('d5'))) = '42501', 'la computadora del piso no la elige';
  assert pg_temp.error_de(format('select app.crear_enlace_persona(%L)', marta)) = '22023', 'sin enlace personal';
end $$;

-- ── 1. La colegiada no lee NADA de Piso ni escribe en public ───────────────────────────────────
set local role authenticated;
select pg_temp.como(pg_temp.u('d2'));
do $$
declare
  v_tablas text;
begin
  assert app.servicio_id() is null and app.unidad_id() is null and app.personal_declarado() is null;
  assert app.ambito() = 'colegiada';
  -- Salvo la CIE-9 (1120): catálogo global y público, sin datos de nadie, para el formulario corto
  -- del tablero colegiado.
  select string_agg(format('%s (%s)', tabla, filas), ', ') into v_tablas
    from pg_temp.visibles()
   where filas <> case when tabla = 'sesiones_dispositivo' then 1 else 0 end
     and tabla <> 'cat_cie9';
  assert v_tablas is null, 'La colegiada lee filas de: ' || v_tablas;
  assert (select count(*) from public.cat_cie9) > 0, 'la CIE-9 sí (1120)';
  assert (select count(*) from pg_temp.visibles()) > 80, 'recorre todo el catálogo de public';
  assert (select id from public.sesiones_dispositivo) = pg_temp.u('d2'), 'solo su propia sesión';
end $$;
-- Control: un residente de A sí ve su servicio (las tablas no están vacías).
select pg_temp.como(pg_temp.u('d1'));
do $$
begin
  assert (select filas from pg_temp.visibles() where tabla = 'personal') > 0;
  assert (select filas from pg_temp.visibles() where tabla = 'servicios') = 1;
  assert (select filas from pg_temp.visibles() where tabla = 'configuracion_servicio') = 1;
end $$;
reset role;
create temp table foto_antes on commit drop as select * from pg_temp.foto_public();
create temp table llamadas (firma text, resultado text) on commit drop;
grant all on foto_antes, llamadas to public;
set local role authenticated;
select pg_temp.como(pg_temp.u('d2'));
-- Toda función que authenticated puede ejecutar, con argumentos nulos, salvo las de su propia
-- sesión (Mi acceso) y las lecturas del contrato.
do $$
declare
  r record;
  v_estado text;
begin
  for r in
    select p.oid::regprocedure::text as firma,
           format('select count(*) from (select %s.%I(%s)) x', n.nspname, p.proname,
                  coalesce((select string_agg('null::' || format_type(t, null), ', ' order by i)
                              from unnest(p.proargtypes) with ordinality a (t, i)), '')) as llamada
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('app', 'public', 'auditoria') and p.prokind = 'f'
       and p.prorettype not in ('trigger'::regtype, 'event_trigger'::regtype)
       and has_function_privilege('authenticated', p.oid, 'EXECUTE')
       and not exists (select from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
       and p.proname not in ('fn_marcar_actividad', 'fn_estado_sesion', 'fn_definir_pin', 'fn_desbloquear_con_pin',
                             'fn_olvide_con_passkey', 'fn_recordar_este_equipo', 'fn_cerrar_mi_dispositivo',
                             'fn_bloquear_ahora', 'fn_cerrar_todos_mis_accesos', 'fn_cerrar_mi_equipo')
     order by 1
  loop
    begin
      execute r.llamada;
      v_estado := 'ok';
    exception when others then
      v_estado := sqlstate;
    end;
    insert into llamadas values (r.firma, v_estado);
  end loop;
end $$;
reset role;
do $$
declare
  v_cambios text;
begin
  assert (select count(*) from llamadas) > 300, 'recorre las funciones de authenticated';
  select string_agg(a.tabla, ', ') into v_cambios
    from foto_antes a join pg_temp.foto_public() d using (tabla) where a.foto is distinct from d.foto;
  assert v_cambios is null, 'Llamadas de la colegiada cambiaron filas de: ' || v_cambios;
end $$;

-- El moderador sin jefatura tampoco lee nada de Piso (Carlos Cinco, médico de base de Ortopedia A
-- con cuenta, nombrado por la jefa del anfitrión).
set local role authenticated;
select pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));
do $$
begin
  assert pg_temp.error_de(format('select app.fn_nombrar_moderador(%L, %L)', pg_temp.u('c5'), pg_temp.u('b1'))) = '42501',
    'su servicio de verdad, no otro';
  assert pg_temp.error_de(format('select app.fn_nombrar_moderador(%L, %L)', pg_temp.u('c8'), pg_temp.u('b2'))) = '42501',
    'nunca de la otra unidad';
  assert pg_temp.error_de(format('select app.fn_nombrar_moderador(%L, %L)', pg_temp.u('c6'), pg_temp.u('b3'))) = '42501',
    'un residente no modera';
  assert app.fn_nombrar_moderador(pg_temp.u('c5'), pg_temp.u('b3')) is not null;
  assert app.fn_nombrar_moderador(pg_temp.u('c5'), pg_temp.u('b3'))
       = (select id from app.moderadores_de_la_colegiada() where personal_id = pg_temp.u('c5')), 'idempotente';
end $$;
select pg_temp.cuenta(pg_temp.u('f5'), pg_temp.u('95'));
do $$
declare
  v_tablas text;
begin
  assert app.es_moderador();
  assert app.servicio_id() is null and app.unidad_id() is null and not app.es_jefe();
  -- Salvo la CIE-9 (1120), catálogo global y público.
  select string_agg(format('%s (%s)', tabla, filas), ', ') into v_tablas from pg_temp.visibles()
   where filas <> 0 and tabla <> 'cat_cie9';
  assert v_tablas is null, 'El moderador sin jefatura lee filas de: ' || v_tablas;
end $$;

-- ── 5b. Piso no ve a la colegiada ──────────────────────────────────────────────────────────────
select pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));
do $$
declare
  marta uuid := pg_temp.persona('Marta Colegiada', pg_temp.u('b1'));
begin
  -- Plantilla (RLS de personal y la vista personal_lista), accesos y «Agregar personas».
  assert (select array_agg(nombre_completo order by nombre_completo) from public.personal)
       = array['Ana Uno', 'Darío Cuatro', 'Jefa Prueba A'], 'el jefe del anfitrión no la ve en Plantilla';
  assert not exists (select from public.personal_lista where id = marta);
  assert not exists (select from app.accesos_del_servicio() where grupo not in ('medico_base', 'residente'));
  assert (select count(*) from app.accesos_del_servicio()) = 2;
  assert (select total from app.resumen_accesos_del_servicio()) = 2;
  assert (select persona from app.revisar_personas_nuevas(array['Marta Colegiada'])) is null;
  assert (select persona from app.revisar_personas_nuevas(array['Ana Uno'])) = pg_temp.u('c1');
  assert not exists (select from app.personal_telegram() where personal_id = marta);
  -- Su fila tampoco se edita directo.
  update public.personal set nombre_completo = 'Otra Persona' where id = marta;
  -- Ni con la función de la ficha ni con la baja.
  assert pg_temp.error_de(format('select app.fn_editar_persona(%L, ''nombre_completo'', ''Otra Persona'')', marta)) = 'P0002';
  assert pg_temp.error_de(format('select app.fn_baja_persona(%L)', marta)) = 'P0002';
  assert (select count(*) from public.colegiada_miembros) = 4, 'el jefe del anfitrión lee la lista de miembros';
end $$;
reset role;
do $$
begin
  assert (select nombre_completo from public.personal
           where id = pg_temp.persona('Marta Colegiada', pg_temp.u('b1'))) = 'Marta Colegiada';
end $$;
set local role authenticated;
select pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));
do $$
begin
  -- «Agregar personas»: una residente con el nombre de una persona de la colegiada es nueva.
  assert (select bool_and(not ya_estaba) from app.fn_agregar_personas(array['MARTA  colegiada'],
            array[pg_temp.h('EEEEEEEE')], 'residente', null));
  -- La jefa titular del anfitrión es moderadora: sí da el código de alta.
  assert app.fn_nuevo_codigo_alta(pg_temp.persona('Pepe Almacén', pg_temp.u('b1')), pg_temp.h('FFFFFFFF')) is not null;
end $$;
-- Computadora del piso de Cirugía A: no la encuentra ni la deja entrar.
select pg_temp.como(pg_temp.u('d5'));
do $$
declare
  marta uuid := pg_temp.persona('Marta Colegiada', pg_temp.u('b1'));
  r record;
begin
  -- (La residente nueva «MARTA colegiada» de arriba sí sale; la persona de la colegiada, no.)
  assert (select array_agg(nombre) from app.buscar_en_piso('marta colegiada')) = array['MARTA colegiada'];
  assert not exists (select from app.buscar_en_piso('marta colegiada') where ref = marta);
  assert (select count(*) from app.buscar_en_piso('ana')) = 1, 'solo la residente';
  r := app.fn_desbloquear_piso(marta, pg_temp.ph(marta, '246810'));
  assert r.resultado = 'incorrecto', 'PIN correcto de la colegiada: misma respuesta que uno malo';
  r := app.fn_desbloquear_piso(pg_temp.u('c1'), pg_temp.ph(pg_temp.u('c1'), '135792'));
  assert r.resultado = 'ok';
end $$;

-- Jefatura › Dispositivos, avisos y PIN: el jefe del anfitrión no ve ni toca lo de la colegiada.
select pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));
do $$
declare
  marta uuid := pg_temp.persona('Marta Colegiada', pg_temp.u('b1'));
  n integer;
begin
  assert not exists (select from public.sesiones_dispositivo where ambito = 'colegiada');
  assert exists (select from public.sesiones_dispositivo where id = pg_temp.u('d1')), 'sí las de Piso';
  update public.sesiones_dispositivo set revocada_en = now() where id = pg_temp.u('d2');
  get diagnostics n = row_count;
  assert n = 0, 'no revoca la sesión de la colegiada';
  assert not exists (select from public.notificaciones where destinatario_id = marta);
  assert exists (select from public.notificaciones where destinatario_id = pg_temp.u('c1')), 'sí los de Piso';
  assert pg_temp.error_de(format('select app.fn_restablecer_pin(%L)', marta)) = '42501';
  assert pg_temp.error_de(format('select app.fn_desbloquear_pin(%L)', marta)) = '42501';
  assert pg_temp.error_de('select app.fn_marcar_aviso_colegiada(null)') = '42501';
  assert pg_temp.error_de('select * from app.avisos_de_la_colegiada()') = '42501';
  -- Nadie da de alta directo en personal (ni de la colegiada ni moderadores): solo por funciones.
  assert not has_table_privilege('authenticated', 'public.personal', 'INSERT');
  assert not exists (select from pg_policies where schemaname = 'public' and tablename = 'personal'
                                                and cmd in ('INSERT', 'ALL'));
end $$;
reset role;
do $$
begin
  assert (pg_temp.sesion(pg_temp.u('d2'))).revocada_en is null;
end $$;
-- La colegiada lee (y marca) solo sus avisos.
set local role authenticated;
select pg_temp.como(pg_temp.u('d2'));
do $$
declare
  v_aviso uuid;
begin
  assert (select array_agg(distinct tipo) from app.avisos_de_la_colegiada()) = array['equipo_nuevo'];
  assert (select count(*) from app.avisos_de_la_colegiada()) = 2, 'sus dos equipos (teléfono y tableta)';
  v_aviso := (select id from app.avisos_de_la_colegiada() limit 1);
  assert app.fn_marcar_aviso_colegiada(v_aviso);
  assert not app.fn_marcar_aviso_colegiada(v_aviso), 'ya leído';
  assert not app.fn_marcar_aviso_colegiada(
    (select n.id from app.avisos_de_la_colegiada() n where false union all select gen_random_uuid() limit 1));
end $$;
select pg_temp.como(pg_temp.u('d3'));
do $$
begin
  assert (select count(*) from app.avisos_de_la_colegiada()) = 1, 'la de B, solo el suyo';
end $$;
select pg_temp.como(pg_temp.u('d1'));
do $$ begin assert pg_temp.error_de('select * from app.avisos_de_la_colegiada()') = '42501'; end $$;
reset role;

-- Auditoría del catálogo: toda función security definer que LISTA personal por servicio o unidad
-- («from public.personal p … where p.servicio_id = …») filtra por tipo con una lista positiva
-- (nunca «todos menos el jefe»), salvo las revisadas aquí; y toda política de personal filtra tipo.
do $$
declare
  v_culpables text;
begin
  select string_agg(p.oid::regprocedure::text, ', ' order by 1) into v_culpables
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('app', 'public', 'auditoria', 'privado') and p.prosecdef
     and p.prosrc ~* 'public\.personal\s+(as\s+)?(\w+)\s+(left\s+join[^;]*?\s+)?where\s+\2\.(servicio_id|unidad_id)\s*='
     and (p.prosrc !~* '\.tipo\s*(=|in)\s*\(?''' or p.prosrc ~* '\.tipo\s*(<>|!=|not\s+in)\s*\(?''jefe''')
     and p.oid::regprocedure::text not in (
       -- Rotantes por vencer y enlaces de quien ya no tiene acceso: solo hay fin de acceso en
       -- residentes (la colegiada nunca tiene); no lista a nadie a la vista.
       'app.mantener_accesos_servicio(uuid)',
       -- Disparador que conserva al jefe titular; compara el tipo de la fila, no lista.
       'app.conservar_jefe()',
       -- Nombres de quien pidió o cerró pendientes del día (m.id in (…autores…)); no lista.
       'app.pendientes_de_hoy_en(timestamp with time zone)',
       -- La lista única de pendientes (p3, 0976): igual, solo nombres de autores y asignados.
       'app.pendientes_del_servicio_en(timestamp with time zone)');
  assert v_culpables is null, 'Funciones que listan personal sin filtrar tipo: ' || v_culpables;
  select string_agg(policyname, ', ') into v_culpables
    from pg_policies where schemaname = 'public' and tablename = 'personal'
     and coalesce(qual, '') || coalesce(with_check, '') !~ 'tipo = ANY';
  assert v_culpables is null, 'Políticas de personal sin filtro de tipo: ' || v_culpables;
end $$;
set local role authenticated;
select pg_temp.como(pg_temp.u('d5'));

-- ── 4. Contrato v2 por tipo de sesión ──────────────────────────────────────────────────────────
-- Computadora del piso con la residente: su contexto, por sesión.
do $$
declare
  c record;
begin
  select * into c from app.contexto_acceso();
  assert c.personal_id = pg_temp.u('c1') and c.grupo = 'residente' and c.via = 'sesion'
     and c.servicio_id = pg_temp.u('b1') and c.servicio_anfitrion_id = pg_temp.u('b1')
     and c.servicio_origen_nombre is null and not c.es_moderador and c.unidad_id = pg_temp.u('a1'), c::text;
  assert app.unidad_de_acceso() = pg_temp.u('a1') and app.servicio_colegiada() is null and not app.es_moderador();
end $$;
-- Sin sesión: nada.
select pg_temp.como(null);
do $$
begin
  assert not exists (select from app.contexto_acceso());
  assert app.unidad_de_acceso() is null and app.servicio_colegiada() is null and not app.es_moderador();
end $$;
-- Médico de base del anfitrión (su teléfono).
select pg_temp.como(pg_temp.u('d4'));
do $$
declare
  c record;
begin
  select * into c from app.contexto_acceso();
  assert c.personal_id = pg_temp.u('c4') and c.grupo = 'medico_base' and c.servicio_id = pg_temp.u('b1')
     and c.servicio_anfitrion_id = pg_temp.u('b1') and c.via = 'sesion' and not c.es_moderador, c::text;
  assert app.servicio_colegiada() is null;
end $$;
-- Residente de otro servicio de la unidad: sin anfitrión.
select pg_temp.como(pg_temp.u('d6'));
do $$
declare
  c record;
begin
  select * into c from app.contexto_acceso();
  assert c.personal_id = pg_temp.u('c6') and c.grupo = 'residente' and c.servicio_id = pg_temp.u('b3')
     and c.servicio_anfitrion_id is null and c.via = 'sesion' and not c.es_moderador, c::text;
end $$;
-- Colegiada.
select pg_temp.como(pg_temp.u('d2'));
do $$
declare
  c record;
begin
  select * into c from app.contexto_acceso();
  assert c.personal_id = pg_temp.persona('Marta Colegiada', pg_temp.u('b1')) and c.nombre = 'Marta Colegiada'
     and c.grupo = 'colegiada_medico' and c.servicio_id is null and c.servicio_anfitrion_id = pg_temp.u('b1')
     and c.servicio_origen_nombre = 'Urología' and c.via = 'sesion' and not c.es_moderador
     and c.unidad_id = pg_temp.u('a1'), c::text;
  assert app.servicio_colegiada() = pg_temp.u('b1') and app.unidad_de_acceso() = pg_temp.u('a1');
  assert not app.es_moderador();
end $$;
-- Jefa titular del anfitrión (moderadora de fábrica).
select pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));
do $$
declare
  c record;
begin
  select * into c from app.contexto_acceso();
  assert c.personal_id = pg_temp.u('e1') and c.grupo = 'jefe' and c.servicio_id = pg_temp.u('b1')
     and c.servicio_anfitrion_id = pg_temp.u('b1') and c.via = 'cuenta' and c.es_moderador, c::text;
  assert app.servicio_colegiada() = pg_temp.u('b1');
  assert (select grupo from app.fn_estado_cuenta()) = 'jefe';
end $$;
-- Jefe de otro servicio, no moderador.
select pg_temp.cuenta(pg_temp.u('f3'), pg_temp.u('93'));
do $$
declare
  c record;
begin
  select * into c from app.contexto_acceso();
  assert c.personal_id = pg_temp.u('e3') and c.grupo = 'jefe' and c.servicio_id = pg_temp.u('b3')
     and c.servicio_anfitrion_id is null and c.via = 'cuenta' and not c.es_moderador, c::text;
  assert app.servicio_colegiada() is null;
end $$;
-- Moderador sin jefatura (médico de base de otro servicio, con cuenta).
select pg_temp.cuenta(pg_temp.u('f5'), pg_temp.u('95'));
do $$
declare
  c record;
begin
  select * into c from app.contexto_acceso();
  assert c.personal_id = pg_temp.u('c5') and c.grupo = 'moderador' and c.servicio_id is null
     and c.servicio_anfitrion_id = pg_temp.u('b1') and c.servicio_origen_nombre = 'Ortopedia A'
     and c.via = 'cuenta' and c.es_moderador and c.unidad_id = pg_temp.u('a1'), c::text;
  assert app.servicio_colegiada() = pg_temp.u('b1');
  assert (select grupo from app.fn_estado_cuenta()) = 'moderador';
end $$;
reset role;
-- Su segundo factor: si su cuenta lo exige y no lo tiene, no modera ni tiene contexto.
update public.personal set requiere_segundo_factor = true where id = pg_temp.u('c5');
set local role authenticated;
select pg_temp.cuenta(pg_temp.u('f5'), pg_temp.u('95'));
do $$
begin
  assert not app.es_moderador() and not exists (select from app.contexto_acceso());
  assert pg_temp.error_de('select * from app.personas_de_la_colegiada()') = '42501';
  perform pg_temp.huella_fresca(pg_temp.u('f5'), pg_temp.u('95'), 'pin', interval '1 minute');
  assert app.es_moderador(), 'con el PIN de su cuenta';
end $$;

-- 0814: «Venció el …» en la lista del moderador para quien aún no crea su PIN y su código de alta
-- venció (y nulo para todos los demás). Después se anula ese código de prueba.
reset role;
insert into privado.codigos_acceso (unidad_id, servicio_id, personal_id, tipo, huella, creado_por, creado_en, vence_en)
select p.unidad_id, p.servicio_id, p.id, 'alta', sha256('vencido-0814'), pg_temp.u('c5'),
       now() - interval '8 days', now() - interval '1 day'
  from public.personal p where p.id = pg_temp.persona('Ana Asistente', pg_temp.u('b1'));
set local role authenticated;
do $$
declare
  asist uuid := pg_temp.persona('Ana Asistente', pg_temp.u('b1'));
  r record;
begin
  select * into r from app.personas_de_la_colegiada() where personal_id = asist;
  assert r.estado = 'codigo_vencido' and r.codigo_vencio_en = now() - interval '1 day' and r.codigo_tipo is null, r::text;
  assert (select count(*) from app.personas_de_la_colegiada()
           where codigo_vencio_en is not null and personal_id <> asist) = 0;
end $$;
reset role;
update privado.codigos_acceso set anulado_en = now() where huella = sha256('vencido-0814');
set local role authenticated;

-- ── 3b. Moderador: códigos, datos, baja y moderadores ──────────────────────────────────────────
do $$
declare
  marta uuid := pg_temp.persona('Marta Colegiada', pg_temp.u('b1'));
  asist uuid := pg_temp.persona('Ana Asistente', pg_temp.u('b1'));
  r record;
begin
  assert (select array_agg(nombre order by nombre) from app.personas_de_la_colegiada())
       = array['Ana Asistente', 'Ana Uno', 'Marta Colegiada', 'Pepe Almacén'];
  select * into r from app.personas_de_la_colegiada() where personal_id = marta;
  assert r.grupo = 'colegiada_medico' and r.servicio_origen_nombre = 'Urología' and r.referencia = pg_temp.u('71')
     and r.estado = 'activo' and r.tiene_pin and r.equipos = 1 and r.codigo_tipo = 'alta', r::text;
  assert (select estado from app.personas_de_la_colegiada() where personal_id = asist) = 'falta_pin';
  -- Código de PIN: solo con huella fresca (el PIN de la cuenta no basta).
  assert pg_temp.error_de(format('select app.fn_dar_codigo_pin(%L, %L)', marta, pg_temp.h('PPPPPP'))) = '42501';
  perform pg_temp.huella_fresca(pg_temp.u('f5'), pg_temp.u('95'), 'passkey', interval '1 minute');
  assert app.fn_dar_codigo_pin(marta, pg_temp.h('PPPPPP')) = now() + interval '10 minutes';
  assert pg_temp.error_de(format('select app.fn_dar_codigo_pin(%L, %L)', pg_temp.u('c1'), pg_temp.h('QQQQQQ'))) = '42501',
    'el moderador no da códigos a la gente de Piso';
  assert pg_temp.error_de(format('select app.fn_nuevo_codigo_alta(%L, %L)', marta, pg_temp.h('GGGGGGGG'))) = '22023',
    'ya tiene PIN de 6';
  assert app.fn_anular_codigo(marta) = 2, 'el de alta sin usar y el de PIN';
  -- Cambiar datos sin código nuevo.
  assert pg_temp.error_de(format('select app.fn_cambiar_datos_colegiada(%L, null, %L, null)', marta, 'jefe')) = '22023';
  assert pg_temp.error_de(format('select app.fn_cambiar_datos_colegiada(%L, null, null, null)', pg_temp.u('c1'))) = '42501';
  perform app.fn_cambiar_datos_colegiada(marta, null, 'colegiada_asistente', 'Urología Pediátrica');
  assert (select grupo from app.personas_de_la_colegiada() where personal_id = marta) = 'colegiada_asistente';
  assert pg_temp.vigentes(marta, 'alta') + pg_temp.vigentes(marta, 'pin') = 0, 'sin código nuevo';
  perform app.fn_cambiar_datos_colegiada(asist, 'Ana María Asistente', null, '');
  select * into r from app.personas_de_la_colegiada() where personal_id = asist;
  assert r.nombre = 'Ana María Asistente' and r.servicio_origen_nombre is null and r.grupo = 'colegiada_asistente';
  -- Moderador sin cuenta en la app: alta e instalación de su cuenta.
  assert pg_temp.error_de('select app.fn_alta_moderador(''Mo'')') = '22023';
  assert app.fn_alta_moderador('Mónica Moderadora') is not null;
  assert app.fn_puede_instalar_cuenta(pg_temp.persona('Mónica Moderadora', pg_temp.u('b1')));
  assert not app.fn_puede_instalar_cuenta(marta), 'la colegiada no tiene cuenta';
  assert not app.fn_puede_instalar_cuenta(pg_temp.u('c4')), 'un médico de base no lo instala el moderador';
  assert (select count(*) from app.moderadores_de_la_colegiada()) = 3;
  assert (select de_fabrica and id is null from app.moderadores_de_la_colegiada() where personal_id = pg_temp.u('e1'));
end $$;
-- La colegiada ya trae su grupo nuevo sin cerrar su sesión.
select pg_temp.como(pg_temp.u('d2'));
do $$
begin
  assert (select grupo || ' · ' || servicio_origen_nombre from app.contexto_acceso())
       = 'colegiada_asistente · Urología Pediátrica';
end $$;
reset role;
-- La cuenta de Mónica (como la deja la instalación): moderadora sin jefatura, sin sesión de
-- dispositivo posible.
update public.personal set auth_user_id = pg_temp.u('f6')
 where id = pg_temp.persona('Mónica Moderadora', pg_temp.u('b1'));
do $$
declare
  monica uuid := pg_temp.persona('Mónica Moderadora', pg_temp.u('b1'));
begin
  assert (app.cuenta_con_contrasena(pg_temp.u('f6'))).id = monica;
  assert pg_temp.error_de(format($q$insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito,
      personal_declarado_id, nombre_fijo, compartida, origen, recordado)
      values (%L, %L, %L, 'personal', %L, true, false, 'pin', false)$q$,
      pg_temp.u('d9'), pg_temp.u('b1'), pg_temp.u('a1'), monica)) = '42501';
  assert not exists (select from app.buscar_personas('hgz-prueba-810-a', 'monica', pg_temp.eq('x1')));
end $$;
set local role authenticated;
select pg_temp.cuenta(pg_temp.u('f6'), pg_temp.u('96'));
do $$
declare
  c record;
  v_tablas text;
  v_id uuid;
begin
  select * into c from app.contexto_acceso();
  assert c.grupo = 'moderador' and c.servicio_id is null and c.servicio_origen_nombre is null
     and c.servicio_anfitrion_id = pg_temp.u('b1') and c.es_moderador, c::text;
  -- Salvo la CIE-9 (1120), catálogo global y público.
  select string_agg(format('%s (%s)', tabla, filas), ', ') into v_tablas from pg_temp.visibles()
   where filas <> 0 and tabla <> 'cat_cie9';
  assert v_tablas is null, 'La moderadora lee filas de: ' || v_tablas;
  -- Quita a Carlos; a la jefa titular no se le quita (no tiene fila).
  v_id := (select id from app.moderadores_de_la_colegiada() where personal_id = pg_temp.u('c5'));
  perform app.fn_quitar_moderador(v_id);
  assert pg_temp.error_de(format('select app.fn_quitar_moderador(%L)', v_id)) = '42501', 'ya quitado';
  assert pg_temp.error_de(format('select app.fn_quitar_moderador(%L)', gen_random_uuid())) = '42501';
end $$;
select pg_temp.cuenta(pg_temp.u('f5'), pg_temp.u('95'));
do $$
begin
  assert not app.es_moderador() and not exists (select from app.contexto_acceso());
  assert pg_temp.error_de(format('select * from app.fn_alta_colegiada_en_bloque(%L)',
    jsonb_build_array(pg_temp.elemento('r9', 'Nadie Nuevo', 'colegiada_medico', null, 'HHHHHHHH')))) = '42501';
  assert (select grupo from app.fn_estado_cuenta()) = 'medico_base';
end $$;

-- ── 1b. La foto de perfil es solo de Piso (0809) ───────────────────────────────────────────────
-- Ana Uno (residente de A) tiene su foto; a Marta (colegiada de A) se le siembra una fila «vigente»
-- a mano, para ver que ni así sale. La colegiada de A (d2), la de B (d3), la moderadora sin
-- jefatura (Mónica, f6) y el médico de base con cuenta sin jefatura (Carlos, f5): nada en ninguna
-- función de foto, y ninguna fila cambia. La jefa de A no quita la «foto» de la colegiada.
reset role;
create or replace function pg_temp.subir(ruta text) returns void
language sql security definer set search_path = pg_catalog, public as $$
  insert into storage.objects (bucket_id, name, metadata)
  values ('perfiles', ruta, jsonb_build_object('size', 1000, 'mimetype', 'image/webp'))
$$;
grant execute on function pg_temp.subir(text) to public;
create temp table fotos (n text primary key, id uuid, ruta text) on commit drop;
grant all on fotos to public;
set local role authenticated;
select pg_temp.como(pg_temp.u('d1'));
insert into fotos select 'ana', x.id, x.ruta from app.fn_reservar_foto() x;
reset role;
select pg_temp.subir((select ruta from fotos where n = 'ana'));
set local role authenticated;
select pg_temp.como(pg_temp.u('d1'));
select app.fn_confirmar_foto((select id from fotos where n = 'ana'));
reset role;
insert into fotos
  select 'marta', x, app.ruta_foto_perfil(pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.persona('Marta Colegiada', pg_temp.u('b1')), x)
    from gen_random_uuid() x;
insert into public.fotos_perfil (id, unidad_id, servicio_id, personal_id, ruta, bytes, creado_por_sesion, confirmada_en)
  select f.id, pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.persona('Marta Colegiada', pg_temp.u('b1')), f.ruta, 1000,
         pg_temp.u('d2'), now()
    from fotos f where f.n = 'marta';
select pg_temp.subir((select ruta from fotos where n = 'marta'));
create temp table foto_antes_fotos on commit drop as select * from pg_temp.foto_public();
grant all on foto_antes_fotos to public;
set local role authenticated;
do $$
declare
  ana uuid := pg_temp.u('c1');
  marta uuid := pg_temp.persona('Marta Colegiada', pg_temp.u('b1'));
  u uuid;
begin
  foreach u in array array[pg_temp.u('d2'), pg_temp.u('d3'), pg_temp.u('f6'), pg_temp.u('f5')] loop
    if u in (pg_temp.u('f6'), pg_temp.u('f5')) then
      perform pg_temp.cuenta(u, pg_temp.u('9' || right(u::text, 1)));
      assert not app.es_jefe(), u::text;
    else
      perform pg_temp.como(u);
      assert app.ambito() = 'colegiada', u::text;
    end if;
    assert pg_temp.error_de('select * from app.fn_reservar_foto()') = '42501', u::text;
    assert pg_temp.error_de(format('select app.fn_confirmar_foto(%L)', (select id from fotos where n = 'marta'))) = '42501';
    assert pg_temp.error_de(format('select app.fn_confirmar_foto(%L)', (select id from fotos where n = 'ana'))) = '42501';
    assert pg_temp.error_de('select app.fn_quitar_mi_foto()') = '42501';
    assert pg_temp.error_de(format('select app.fn_quitar_foto(%L)', ana)) = '42501';
    assert pg_temp.error_de(format('select app.fn_quitar_foto(%L)', marta)) = '42501';
    assert not exists (select from app.mi_foto()), 'sin «Mi foto»: ' || u::text;
    assert pg_temp.error_de(format('select * from app.fotos_de(array[%L, %L]::uuid[])', ana, marta)) = '42501';
    assert not app.puede_leer_foto((select ruta from fotos where n = 'ana'));
    assert not app.puede_leer_foto((select ruta from fotos where n = 'marta'));
    assert not exists (select from storage.objects where bucket_id = 'perfiles'), 'no ve objetos: ' || u::text;
    assert not exists (select from public.fotos_perfil), 'no ve filas: ' || u::text;
  end loop;
end $$;
-- La jefa de A ve la de Ana, nunca la de la colegiada, y no la quita (no es de Piso).
select pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));
do $$
declare
  ana uuid := pg_temp.u('c1');
  marta uuid := pg_temp.persona('Marta Colegiada', pg_temp.u('b1'));
begin
  assert (select array_agg(personal_id) from app.fotos_de(array[ana, marta])) = array[ana];
  assert app.puede_leer_foto((select ruta from fotos where n = 'ana'));
  assert not app.puede_leer_foto((select ruta from fotos where n = 'marta'));
  assert (select array_agg(name) from storage.objects where bucket_id = 'perfiles')
       = array[(select ruta from fotos where n = 'ana')];
  assert pg_temp.error_de(format('select app.fn_quitar_foto(%L)', marta)) = 'P0002';
end $$;
-- El jefe de B (vecino) tampoco ve ninguna de A ni las quita.
select pg_temp.cuenta(pg_temp.u('f2'), pg_temp.u('92'));
do $$
begin
  assert not exists (select from storage.objects where bucket_id = 'perfiles');
  assert not exists (select from app.fotos_de(array[pg_temp.u('c1'), pg_temp.persona('Marta Colegiada', pg_temp.u('b1'))]));
  assert pg_temp.error_de(format('select app.fn_quitar_foto(%L)', pg_temp.u('c1'))) = 'P0002';
end $$;
reset role;
do $$
declare
  v_cambios text;
begin
  select string_agg(a.tabla, ', ') into v_cambios
    from foto_antes_fotos a join pg_temp.foto_public() d using (tabla) where a.foto is distinct from d.foto;
  assert v_cambios is null, 'Las funciones de foto cambiaron filas de: ' || v_cambios;
end $$;
set local role authenticated;

-- ── 2. La vecina (B) no toca a la colegiada de A ───────────────────────────────────────────────
select pg_temp.cuenta(pg_temp.u('f2'), pg_temp.u('92'));
do $$
declare
  marta uuid := pg_temp.persona('Marta Colegiada', pg_temp.u('b1'));
  berta uuid := pg_temp.persona('Berta Colegiada', pg_temp.u('b2'));
begin
  assert app.es_moderador() and app.servicio_colegiada() = pg_temp.u('b2');
  assert (select array_agg(personal_id) from app.personas_de_la_colegiada()) = array[berta];
  assert pg_temp.error_de(format('select app.fn_cambiar_datos_colegiada(%L, %L, null, null)', marta, 'Cambiada')) = '42501';
  assert pg_temp.error_de(format('select app.fn_baja_colegiada(%L)', marta)) = '42501';
  assert pg_temp.error_de(format('select app.fn_nuevo_codigo_alta(%L, %L)',
    pg_temp.persona('Pepe Almacén', pg_temp.u('b1')), pg_temp.h('JJJJJJJJ'))) = '42501';
  assert pg_temp.error_de(format('select app.fn_cerrar_equipos_de(%L)', marta)) = '42501';
  assert app.fn_anular_codigo(marta) = 0;
  assert pg_temp.error_de(format('select app.fn_nombrar_moderador(%L, %L)', pg_temp.u('c4'), pg_temp.u('b1'))) = '42501';
  assert pg_temp.error_de(format('select app.fn_quitar_moderador(%L)',
    pg_temp.moderador_de(pg_temp.persona('Mónica Moderadora', pg_temp.u('b1'))))) = '42501';
  assert not exists (select from public.colegiada_miembros where unidad_id = pg_temp.u('a1'));
  -- Misma referencia que en A: en B es la suya (ya existía).
  assert (select personal_id from app.fn_alta_colegiada_en_bloque(jsonb_build_array(
            pg_temp.elemento('r1', 'Berta Colegiada', 'colegiada_medico', null, 'KKKKKKKK')))) = berta;
end $$;
-- La colegiada de B no ve nada (tampoco de A) y no modera.
select pg_temp.como(pg_temp.u('d3'));
do $$
declare
  v_tablas text;
begin
  select string_agg(format('%s (%s)', tabla, filas), ', ') into v_tablas
    from pg_temp.visibles() where filas <> case when tabla = 'sesiones_dispositivo' then 1 else 0 end
                               and tabla <> 'cat_cie9';  -- 1120: catálogo global y público
  assert v_tablas is null, 'La colegiada de B lee filas de: ' || v_tablas;
  assert (select servicio_anfitrion_id from app.contexto_acceso()) = pg_temp.u('b2');
  assert pg_temp.error_de('select * from app.personas_de_la_colegiada()') = '42501';
  assert pg_temp.error_de(format('select app.fn_baja_colegiada(%L)',
    pg_temp.persona('Marta Colegiada', pg_temp.u('b1')))) = '42501';
end $$;

-- ── 3c. Quien no modera recibe 42501 ───────────────────────────────────────────────────────────
do $$
declare
  marta uuid := pg_temp.persona('Marta Colegiada', pg_temp.u('b1'));
  u uuid;
begin
  -- Colegiada, residente, médico de base, computadora del piso y jefe de otro servicio.
  foreach u in array array[pg_temp.u('d2'), pg_temp.u('d1'), pg_temp.u('d4'), pg_temp.u('d5'), pg_temp.u('f3')] loop
    perform pg_temp.cuenta(u, pg_temp.u('93'));
    assert pg_temp.error_de(format('select * from app.fn_alta_colegiada_en_bloque(%L)',
      jsonb_build_array(pg_temp.elemento('r8', 'Nadie Nuevo', 'colegiada_medico', null, 'MMMMMMMM')))) = '42501', u::text;
    assert pg_temp.error_de(format('select app.fn_cambiar_datos_colegiada(%L, %L, null, null)', marta, 'Otra')) = '42501';
    assert pg_temp.error_de(format('select app.fn_baja_colegiada(%L)', marta)) = '42501';
    assert pg_temp.error_de(format('select app.fn_nombrar_moderador(%L, %L)', pg_temp.u('c4'), pg_temp.u('b1'))) = '42501';
    assert pg_temp.error_de(format('select app.fn_quitar_moderador(%L)', gen_random_uuid())) = '42501';
    assert pg_temp.error_de('select app.fn_alta_moderador(''Nadie Nuevo'')') = '42501';
    assert pg_temp.error_de('select * from app.personas_de_la_colegiada()') = '42501';
    assert pg_temp.error_de('select * from app.moderadores_de_la_colegiada()') = '42501';
    assert pg_temp.error_de(format('select app.fn_dar_codigo_pin(%L, %L)', marta, pg_temp.h('NNNNNN'))) = '42501';
    assert pg_temp.error_de(format('select app.fn_nuevo_codigo_alta(%L, %L)', marta, pg_temp.h('NNNNNNNN'))) = '42501';
    assert pg_temp.error_de(format('select app.fn_cerrar_equipos_de(%L)', marta)) = '42501';
    assert not app.fn_puede_instalar_cuenta(pg_temp.persona('Mónica Moderadora', pg_temp.u('b1')));
  end loop;
end $$;

-- ── 3c bis. «Cerrar mis accesos» desde la colegiada (aviso del moderador; 0806) ───────────────
-- Marta lo usa desde su teléfono: se cierran sus equipos, sus huellas, su PIN y sus códigos, se
-- registra y se avisa al anfitrión. Nada de Piso cambia. Después se deshace (savepoint).
reset role;
savepoint cerrar_mis_accesos;
create temp table foto_antes_cierre on commit drop as select * from pg_temp.foto_public();
set local role authenticated;
select pg_temp.como(pg_temp.u('d2'));
do $$
begin
  assert app.fn_cerrar_todos_mis_accesos() = 2, 'sus dos equipos';
end $$;
reset role;
do $$
declare
  marta uuid := pg_temp.persona('Marta Colegiada', pg_temp.u('b1'));
  v_cambios text;
begin
  select string_agg(a.tabla, ', ' order by a.tabla) into v_cambios
    from foto_antes_cierre a join pg_temp.foto_public() d using (tabla)
   where a.foto is distinct from d.foto
     and a.tabla not in ('public.sesiones_dispositivo', 'public.eventos_acceso', 'public.notificaciones',
                         'privado.pines', 'privado.credenciales_webauthn', 'privado.codigos_acceso',
                         'privado.boletos_acceso', 'privado.registro_cambios', 'auditoria.cambios', 'auditoria.cadenas');
  assert v_cambios is null, 'Cerrar mis accesos de la colegiada cambió: ' || v_cambios;
  assert not exists (select from public.sesiones_dispositivo
                      where personal_declarado_id = marta and revocada_en is null);
  assert exists (select from public.sesiones_dispositivo
                  where personal_declarado_id <> marta and revocada_en is null), 'los demás siguen';
  assert (select apagado_en is not null from privado.pines where personal_id = marta);
  assert pg_temp.eventos(pg_temp.u('b1'), 'accesos_cerrados_por_persona', marta) = 1;
end $$;
rollback to savepoint cerrar_mis_accesos;
set local role authenticated;

-- ── 3d. Baja de la colegiada: cierra sus equipos ───────────────────────────────────────────────
select pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));
do $$
declare
  marta uuid := pg_temp.persona('Marta Colegiada', pg_temp.u('b1'));
begin
  assert app.fn_cerrar_equipos_de(marta) = 2, 'la jefa titular, como moderadora';
  perform app.fn_baja_colegiada(marta);
  perform app.fn_baja_colegiada(marta);
  assert (select estado from app.personas_de_la_colegiada() where personal_id = marta) = 'baja';
end $$;
reset role;
do $$
declare
  marta uuid := pg_temp.persona('Marta Colegiada', pg_temp.u('b1'));
  r record;
begin
  assert (pg_temp.sesion(pg_temp.u('d2'))).revocada_en is not null;
  assert pg_temp.eventos(pg_temp.u('b1'), 'colegiada_baja', marta) = 1;
  assert pg_temp.eventos(pg_temp.u('b1'), 'moderador_nombrado', pg_temp.u('c5')) = 1;
  assert pg_temp.eventos(pg_temp.u('b1'), 'moderador_quitado', pg_temp.u('c5')) = 1;
  r := app.entrar_con_pin('hgz-prueba-810-a', marta, pg_temp.ph(marta, '246810'), pg_temp.eq('m9'), 'x', null);
  assert r.resultado = 'terminado' and r.boleto is null, 'de baja: solo tras el PIN correcto';
end $$;

rollback;
