-- Pruebas de 0818–0819 (acceso: grupo «Proveedores»). Dos unidades: A (la que se prueba: Ortopedia
-- A da de alta a sus proveedores; Cirugía A es el anfitrión de la colegiada del hospital) y B (la
-- vecina, con su propio proveedor).
-- 1. Solo el jefe titular o el suplente del servicio de la sesión dan de alta, cambian datos, dan
--    de baja y listan; el moderador de la colegiada, un médico de base, un residente, el jefe de otro
--    servicio y la jefatura de la unidad vecina reciben 42501 (o no ven nada).
-- 2. Entrada del proveedor por la dirección de SU hospital (búsqueda, nombre + PIN, código y
--    huella), con su ámbito propio; nunca la computadora del piso, un enlace ni un compartido.
-- 3. La sesión del proveedor lee CERO filas de cada tabla de public (bucle sobre el catálogo; su
--    propia sesión es la única) y ninguna función de authenticated, llamada por él, cambia una fila.
--    Sin foto. Su contexto (grupo, referencia, empresa), sus equipos, su PIN y sus avisos.
-- 4. Piso y la colegiada no lo ven (plantilla, accesos, «ya estaba», lista de la colegiada).
-- 5. Códigos, teléfono y envíos de la jefatura con las funciones de siempre; cambiar datos; baja
--    (cierra sus equipos, apaga sus huellas y anula sus códigos); «cerrar todos mis accesos».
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
create or replace function pg_temp.mensaje_de(consulta text) returns text
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return sqlerrm;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true),
         set_config('request.jwt.claims', '', true)
$$;
-- Cuenta con su sesión de Auth (para el segundo factor).
create or replace function pg_temp.cuenta(usuario uuid, sesion uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', usuario::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', sesion), true)
$$;
create or replace function pg_temp.u(n text) returns uuid
language sql as $$ select ('00000000-0000-0000-0000-0000000818' || n)::uuid $$;
create or replace function pg_temp.ph(persona uuid, pin text) returns text
language sql as $$ select encode(hmac(persona::text || ':' || pin, 'pimienta-de-prueba-818', 'sha256'), 'hex') $$;
create or replace function pg_temp.h(codigo text) returns bytea
language sql as $$ select hmac('codigo:' || codigo, 'pimienta-de-prueba-818', 'sha256') $$;
create or replace function pg_temp.hx(codigo text) returns text
language sql as $$ select encode(pg_temp.h(codigo), 'hex') $$;
create or replace function pg_temp.eq(n text) returns bytea
language sql as $$ select sha256(convert_to('equipo-818-' || n, 'UTF8')) $$;
create or replace function pg_temp.prov(nombre text, empresa text, codigo text, ref uuid default null,
                                        tel text default null) returns jsonb
language sql as $$
  select jsonb_strip_nulls(jsonb_build_object('nombre', nombre, 'empresa_nombre', empresa,
                                              'huella', pg_temp.hx(codigo), 'referencia', ref, 'telefono', tel))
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
-- A (a1, hgz-prueba-818-a): Ortopedia A (b1): jefa e1 (cuenta f1), médico de base c5 «Carlos
--   Cinco» (cuenta f5, suplente hoy), médico de base c4 «Darío Cuatro» (cuenta f4, sin jefatura),
--   residente c1 «Ana Uno» (teléfono d1), computadora del piso d5. Cirugía A (b3, anfitrión de la
--   colegiada): jefe e3 (cuenta f3, moderador de fábrica), médica de base c6 «Moni Seis» (cuenta
--   f6, moderadora nombrada), «Marta Colegiada» (c7).
-- B (a2, hgz-prueba-818-b): Ortopedia B (b2): jefe e2 (cuenta f2), residente c8.
insert into public.unidades (id, nombre) values
  (pg_temp.u('a1'), 'Hospital de prueba A'), (pg_temp.u('a2'), 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b3'), pg_temp.u('a1'), 'Cirugía A', 'cirugia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 4, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'), pg_temp.u('b3'));
-- Desde 0822 cada unidad nace con su dirección al azar: aquí se usa una conocida (la prueba
-- termina con rollback: la guarda «nunca sin dirección» se prueba en 822).
set constraints privado.codigo_hospital_siempre deferred;
update privado.codigos_hospital set revocado_en = now()
 where revocado_en is null and unidad_id in (pg_temp.u('a1'), pg_temp.u('a2'));
insert into privado.codigos_hospital (unidad_id, codigo) values
  (pg_temp.u('a1'), 'hgz-prueba-818-a'), (pg_temp.u('a2'), 'hgz-prueba-818-b');
insert into auth.users (id, is_anonymous)
  select pg_temp.u('f' || n), false from generate_series(1, 7) n;
insert into auth.users (id, is_anonymous) select pg_temp.u('d' || n), true from generate_series(0, 9) n;
insert into auth.users (id, is_anonymous) select pg_temp.u('d' || x), true from unnest(array['a', 'b', 'c']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefa Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e3'), pg_temp.u('a1'), pg_temp.u('b3'), 'jefe', 'Jefe Cirugía A', pg_temp.u('f3')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Ana Uno'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Beto Ocho');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select p.id, p.unidad_id, p.servicio_id, 'R1' from public.personal p
   where p.id in (pg_temp.u('c1'), pg_temp.u('c8'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Darío Cuatro', pg_temp.u('f4')),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Carlos Cinco', pg_temp.u('f5')),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b3'), 'medico_base', 'Moni Seis', pg_temp.u('f6'));
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), '81800004'),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '81800005'),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b3'), '81800006');
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta) values
  (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c5'), app.hoy_del_servicio(pg_temp.u('b1')),
   app.hoy_del_servicio(pg_temp.u('b1')) + 1);
-- La colegiada de A (anfitrión Cirugía A) con su moderadora y una persona.
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values (pg_temp.u('a1'), pg_temp.u('b3'));
insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id)
  values (pg_temp.u('a1'), pg_temp.u('b3'), pg_temp.u('c6'), pg_temp.u('b3'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b3'), 'colegiada_medico', 'Marta Colegiada');
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
  values (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b3'), 'colegiada_medico', 'Urología');
select pg_temp.dar_pin(pg_temp.u('c1'), '135792');
-- Teléfono de la residente (d1) y computadora del piso de Ortopedia A (d5).
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c1'), 'pin', pg_temp.eq('c1'), 'Tel c1', null), pg_temp.u('d1'), true, pg_temp.eq('c1'))).id;
insert into privado.enlaces_acceso (servicio_id, unidad_id, ambito, token_hash, para_piso)
  values (pg_temp.u('b1'), pg_temp.u('a1'), 'personal', sha256(convert_to('token-piso-818', 'UTF8')), true);
select (app.canjear_enlace('token-piso-818', pg_temp.u('d5'), 'Piso', null)).id;
grant execute on all functions in schema pg_temp to public;

-- ── 0. Privilegios y forma ─────────────────────────────────────────────────────────────────────
do $$
begin
  assert has_function_privilege('authenticated', 'app.fn_alta_proveedores_en_bloque(jsonb)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.proveedores_del_servicio()', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.servicio_proveedor()', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.proveedor_del_servicio(uuid, uuid, uuid, boolean)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.exigir_jefatura_de_proveedores()', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_baja_proveedor(uuid)', 'EXECUTE');
  assert not has_function_privilege('service_role', 'app.fn_alta_proveedores_en_bloque(jsonb)', 'EXECUTE');
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.proveedores_miembros'::regclass);
  assert not has_table_privilege('authenticated', 'public.proveedores_miembros', 'INSERT, UPDATE, DELETE');
  -- Contrato: contexto con referencia, empresa y, al final, la zona de su unidad (1484); resultado del alta.
  assert (select array_agg(a order by n) from unnest(
            (select proargnames from pg_proc where oid = 'app.contexto_acceso()'::regprocedure))
            with ordinality x (a, n))
       = array['personal_id', 'nombre', 'unidad_id', 'grupo', 'servicio_id', 'servicio_anfitrion_id',
               'servicio_origen_nombre', 'via', 'es_moderador', 'referencia', 'empresa', 'zona_horaria'];
  assert (select array_agg(a order by n) from unnest(
            (select proargnames from pg_proc where oid = 'app.fn_alta_proveedores_en_bloque(jsonb)'::regprocedure))
            with ordinality x (a, n))
       = array['p_personas', 'orden', 'personal_id', 'nombre', 'ya_estaba', 'vence_en'];
  -- Un proveedor no tiene cuenta.
  assert pg_temp.error_de(format($q$insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
                                    values (%L, %L, 'proveedor', 'Sin Cuenta', %L)$q$,
                                 pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('f7'))) = '23514';
end $$;

-- ── 1a. Quién da de alta ───────────────────────────────────────────────────────────────────────
set local role authenticated;
-- Residente (su teléfono), médico de base con cuenta, moderadora de la colegiada: 42501.
select pg_temp.como(pg_temp.u('d1'));
do $$
begin
  assert pg_temp.error_de(format('select * from app.fn_alta_proveedores_en_bloque(%L)',
    jsonb_build_array(pg_temp.prov('Nadie Nuevo', 'Empresa', '1111')))) = '42501';
  assert pg_temp.error_de('select * from app.proveedores_del_servicio()') = '42501';
end $$;
select pg_temp.cuenta(pg_temp.u('f4'), pg_temp.u('94'));
do $$
begin
  assert pg_temp.error_de(format('select * from app.fn_alta_proveedores_en_bloque(%L)',
    jsonb_build_array(pg_temp.prov('Nadie Nuevo', 'Empresa', '1111')))) = '42501', 'médico de base';
  assert pg_temp.error_de('select * from app.proveedores_del_servicio()') = '42501';
end $$;
select pg_temp.cuenta(pg_temp.u('f6'), pg_temp.u('96'));
do $$
begin
  assert app.es_moderador(), 'control: sí modera la colegiada';
  assert pg_temp.error_de(format('select * from app.fn_alta_proveedores_en_bloque(%L)',
    jsonb_build_array(pg_temp.prov('Nadie Nuevo', 'Empresa', '1111')))) = '42501', 'moderadora';
  assert pg_temp.error_de('select * from app.proveedores_del_servicio()') = '42501';
  assert app.servicio_proveedor() is null;
end $$;

-- La jefa de Ortopedia A: validaciones (todo o nada) y alta.
select pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));
do $$
declare
  r record;
  n integer := 0;
begin
  assert pg_temp.error_de('select * from app.fn_alta_proveedores_en_bloque(''{}''::jsonb)') = '22023', 'no es arreglo';
  assert pg_temp.error_de('select * from app.fn_alta_proveedores_en_bloque(''[]''::jsonb)') = '22023', 'vacío';
  assert pg_temp.error_de(format('select * from app.fn_alta_proveedores_en_bloque(%L)',
    jsonb_build_array(pg_temp.prov('Na', 'Empresa', '1111')))) = '22023', 'nombre';
  assert pg_temp.error_de(format('select * from app.fn_alta_proveedores_en_bloque(%L)',
    jsonb_build_array(pg_temp.prov('Nadie Nuevo', '  ', '1111')))) = '22023', 'empresa vacía';
  assert pg_temp.error_de(format('select * from app.fn_alta_proveedores_en_bloque(%L)',
    jsonb_build_array(pg_temp.prov('Nadie Nuevo', repeat('x', 121), '1111')))) = '22023', 'empresa larga';
  assert pg_temp.error_de(format('select * from app.fn_alta_proveedores_en_bloque(%L)',
    jsonb_build_array(jsonb_build_object('nombre', 'Nadie Nuevo', 'empresa_nombre', 'E', 'huella', '12345678')))) = '22023',
    'nunca el código en claro: solo su huella';
  assert pg_temp.error_de(format('select * from app.fn_alta_proveedores_en_bloque(%L)',
    jsonb_build_array(jsonb_build_object('nombre', 'Nadie Nuevo', 'empresa_nombre', 'E', 'huella', pg_temp.hx('1'),
                                         'referencia', 'no-uuid')))) = '22023', 'referencia';
  assert pg_temp.error_de(format('select * from app.fn_alta_proveedores_en_bloque(%L)',
    jsonb_build_array(pg_temp.prov('Nadie Nuevo', 'E', '1111'), pg_temp.prov('NADIE nuevo', 'F', '2222')))) = '22023',
    'nombres repetidos';
  assert pg_temp.mensaje_de(format('select * from app.fn_alta_proveedores_en_bloque(%L)',
    jsonb_build_array(pg_temp.prov('Nadie Nuevo', 'E', '1111'),
                      pg_temp.prov('Otro Nuevo', 'E', '2222', null, '999 555')))) = 'Persona 2: el teléfono lleva 10 números';
  assert pg_temp.mensaje_de(format('select * from app.fn_alta_proveedores_en_bloque(%L)',
    jsonb_build_array(pg_temp.prov('Nadie Nuevo', 'E', '1111', null, '9995550199'),
                      pg_temp.prov('Otro Nuevo', 'E', '2222', null, '999-555-0199')))) = 'Personas 1 y 2: el mismo teléfono';

  for r in select * from app.fn_alta_proveedores_en_bloque(jsonb_build_array(
             pg_temp.prov('Pedro  Proveedor', 'Implantes del Sur ', '1001', pg_temp.u('71'), '999 555 0101'),
             pg_temp.prov('Paula Proveedora', 'Implantes del Sur', '1002', pg_temp.u('71')),
             pg_temp.prov('Óscar Osteo', 'Osteo Norte', '1003'))) loop
    n := n + 1;
    assert r.orden = n and not r.ya_estaba and r.vence_en = now() + interval '7 days' and r.personal_id is not null, r::text;
  end loop;
  assert n = 3;
  -- Idempotente por nombre (sin acentos ni mayúsculas) entre los proveedores activos del servicio.
  select * into r from app.fn_alta_proveedores_en_bloque(jsonb_build_array(
    pg_temp.prov('PEDRO proveedor', 'Otra', '1009')));
  assert r.ya_estaba and r.vence_en is null and r.nombre = 'Pedro Proveedor';
  -- Un residente con el mismo nombre que un proveedor no lo hace «ya estaba» (y al revés).
  assert (select ya_estaba from app.fn_alta_proveedores_en_bloque(jsonb_build_array(
    pg_temp.prov('Ana Uno', 'Implantes del Sur', '1004')))) = false;
  -- Ese teléfono ya es de otra persona del servicio.
  assert pg_temp.mensaje_de(format('select * from app.fn_alta_proveedores_en_bloque(%L)',
    jsonb_build_array(pg_temp.prov('Tomás Repetido', 'E', '1111', null, '9995550101'))))
       = 'Persona 1: ese teléfono ya es de otra persona del servicio';
  assert app.servicio_proveedor() = pg_temp.u('b1'), 'la jefatura administra los de su servicio';
end $$;
-- El suplente de Ortopedia A también da de alta (en su servicio).
select pg_temp.cuenta(pg_temp.u('f5'), pg_temp.u('95'));
do $$
begin
  assert (select not ya_estaba from app.fn_alta_proveedores_en_bloque(jsonb_build_array(
    pg_temp.prov('Sara Surtidora', 'Osteo Norte', '1005'))));
end $$;
-- El jefe de Cirugía A no ve ni toca los de Ortopedia A; su lista es la suya (vacía).
select pg_temp.cuenta(pg_temp.u('f3'), pg_temp.u('93'));
do $$
begin
  assert not exists (select from app.proveedores_del_servicio());
  assert pg_temp.error_de(format('select app.fn_baja_proveedor(%L)',
    pg_temp.persona('Pedro Proveedor', pg_temp.u('b1')))) = '42501';
  assert app.servicio_proveedor() = pg_temp.u('b3');
end $$;
-- B da de alta al suyo (mismo nombre, misma referencia, mismo código: cada servicio los suyos).
select pg_temp.cuenta(pg_temp.u('f2'), pg_temp.u('92'));
do $$
begin
  assert (select not ya_estaba from app.fn_alta_proveedores_en_bloque(jsonb_build_array(
    pg_temp.prov('Pedro Proveedor', 'Implantes del Sur', '1001', pg_temp.u('71'), '9995550101'))));
end $$;
reset role;
do $$
declare
  pedro uuid := pg_temp.persona('Pedro Proveedor', pg_temp.u('b1'));
begin
  assert (select tipo = 'proveedor' and unidad_id = pg_temp.u('a1') from public.personal where id = pedro);
  assert (select empresa_nombre = 'Implantes del Sur' and referencia_externa = pg_temp.u('71')
                 and servicio_id = pg_temp.u('b1') and creado_por = pg_temp.u('e1')
            from public.proveedores_miembros where personal_id = pedro);
  assert (select telefono from privado.telefonos_personal where personal_id = pedro) = '9995550101';
  assert pg_temp.vigentes(pedro, 'alta') = 1;
  assert (select creado_por from privado.codigos_acceso where personal_id = pedro) = pg_temp.u('e1');
  assert pg_temp.eventos(pg_temp.u('b1'), 'proveedor_alta', pedro) = 1;
  assert (select count(*) from public.proveedores_miembros where servicio_id = pg_temp.u('b1')) = 5;
  assert (select count(*) from public.proveedores_miembros where servicio_id = pg_temp.u('b2')) = 1;
  assert (select creado_por from public.proveedores_miembros
           where personal_id = pg_temp.persona('Sara Surtidora', pg_temp.u('b1'))) = pg_temp.u('c5'), 'el suplente';
end $$;
select pg_temp.dar_pin(pg_temp.persona('Pedro Proveedor', pg_temp.u('b1')), '246810');
select pg_temp.dar_pin(pg_temp.persona('Pedro Proveedor', pg_temp.u('b2')), '246810');

-- ── 2. Entrada del proveedor por la dirección del hospital ─────────────────────────────────────
do $$
declare
  pedro uuid := pg_temp.persona('Pedro Proveedor', pg_temp.u('b1'));
  pedro_b uuid := pg_temp.persona('Pedro Proveedor', pg_temp.u('b2'));
  paula uuid := pg_temp.persona('Paula Proveedora', pg_temp.u('b1'));
  r record;
  s public.sesiones_dispositivo;
begin
  -- Búsqueda: grupo 'proveedor' y su empresa; nunca el de la otra unidad.
  select * into r from app.buscar_personas('hgz-prueba-818-a', 'pedro', pg_temp.eq('x1'));
  assert r.ref = pedro and r.grupo = 'proveedor' and r.detalle = 'Implantes del Sur', r::text;
  assert (select count(*) from app.buscar_personas('hgz-prueba-818-a', 'pedro', pg_temp.eq('x1'))) = 1;
  -- Nombre + PIN: entra por SU hospital; el de B no entra por A (misma respuesta que un PIN malo).
  r := app.entrar_con_pin('hgz-prueba-818-a', pedro, pg_temp.ph(pedro, '246810'), pg_temp.eq('p1'), 'Tel Pedro', null);
  assert r.resultado = 'ok' and r.boleto is not null;
  s := app.canjear_boleto(r.boleto, pg_temp.u('d2'), true, pg_temp.eq('p1'));
  assert s.ambito = 'proveedor' and s.nombre_fijo and not s.compartida and s.servicio_id = pg_temp.u('b1'),
    'la sesión del proveedor nace con su ámbito';
  r := app.entrar_con_pin('hgz-prueba-818-a', pedro_b, pg_temp.ph(pedro_b, '246810'), pg_temp.eq('p2'), 'Tel', null);
  assert r.resultado = 'incorrecto' and r.boleto is null, 'el vecino no entra por A';
  r := app.entrar_con_pin('hgz-prueba-818-b', pedro_b, pg_temp.ph(pedro_b, '246810'), pg_temp.eq('p2'), 'Tel B', null);
  assert r.resultado = 'ok';
  s := app.canjear_boleto(r.boleto, pg_temp.u('db'), true, pg_temp.eq('p2'));
  assert s.ambito = 'proveedor' and s.servicio_id = pg_temp.u('b2');
  -- Huella o cara reconocible en un equipo nuevo (solo en su hospital).
  insert into privado.credenciales_webauthn (id, personal_id, llave_publica, contador)
  values ('credencial-pedro-818', pedro, '\x01', 0);
  assert (select personal_id from app.persona_de_credencial('hgz-prueba-818-a', 'credencial-pedro-818')) = pedro;
  assert not exists (select from app.persona_de_credencial('hgz-prueba-818-b', 'credencial-pedro-818'));
  r := app.entrar_con_passkey('hgz-prueba-818-a', 'credencial-pedro-818', 0, pg_temp.eq('p3'), 'Tablet Pedro', null);
  assert r.resultado = 'ok';
  assert (app.canjear_boleto(r.boleto, pg_temp.u('d7'), false, pg_temp.eq('p3'))).ambito = 'proveedor';
  -- Código de alta: Paula entra con el suyo (en B no existe).
  r := app.revisar_codigo('hgz-prueba-818-a', paula, pg_temp.h('1002'), pg_temp.eq('p4'));
  assert r.resultado = 'ok' and r.nombre = 'Paula Proveedora' and r.tipo = 'alta';
  assert (app.revisar_codigo('hgz-prueba-818-b', paula, pg_temp.h('1002'), pg_temp.eq('p4'))).resultado = 'incorrecto';
  r := app.canjear_codigo('hgz-prueba-818-a', paula, pg_temp.h('1002'), pg_temp.eq('p4'), 'Tel Paula', null);
  assert r.resultado = 'ok';
  s := app.canjear_boleto(r.boleto, pg_temp.u('d3'), true, pg_temp.eq('p4'));
  assert s.ambito = 'proveedor' and s.origen = 'codigo';
end $$;
-- Ninguna otra sesión con su nombre: ni la computadora del piso, ni un compartido, ni un enlace; y
-- una sesión de ámbito 'proveedor' solo es de un proveedor.
do $$
declare
  pedro uuid := pg_temp.persona('Pedro Proveedor', pg_temp.u('b1'));
  v_enlace uuid := (select id from privado.enlaces_acceso where servicio_id = pg_temp.u('b1') and para_piso);
begin
  assert pg_temp.error_de(format($q$insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito,
      enlace_id, personal_declarado_id, nombre_fijo, compartida, origen)
      values (%L, %L, %L, 'personal', %L, %L, false, true, 'piso')$q$,
      pg_temp.u('d9'), pg_temp.u('b1'), pg_temp.u('a1'), v_enlace, pedro)) = '42501', 'computadora del piso';
  assert pg_temp.error_de(format($q$insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito,
      personal_declarado_id, nombre_fijo, compartida, origen, recordado)
      values (%L, %L, %L, 'proveedor', %L, true, false, 'pin', false)$q$,
      pg_temp.u('d9'), pg_temp.u('b1'), pg_temp.u('a1'), pg_temp.u('c1'))) = '42501', 'ámbito proveedor sin proveedor';
  assert pg_temp.error_de(format($q$insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito,
      personal_declarado_id, nombre_fijo, compartida, origen, recordado)
      values (%L, %L, %L, 'proveedor', %L, true, false, 'pin', false)$q$,
      pg_temp.u('d9'), pg_temp.u('b3'), pg_temp.u('a1'), pg_temp.u('c7'))) = '42501', 'ámbito proveedor con la colegiada';
  assert pg_temp.error_de(format($q$insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito,
      personal_declarado_id, nombre_fijo, compartida, origen, recordado)
      values (%L, %L, %L, 'colegiada', %L, true, false, 'pin', false)$q$,
      pg_temp.u('d9'), pg_temp.u('b1'), pg_temp.u('a1'), pedro)) = '42501', 'ámbito colegiada con un proveedor';
  assert pg_temp.error_de(format('update public.sesiones_dispositivo set personal_declarado_id = %L where id = %L',
      pedro, pg_temp.u('d5'))) = '42501', 'la computadora del piso no lo elige';
  assert pg_temp.error_de(format('select app.crear_enlace_persona(%L)', pedro)) = '22023', 'sin enlace personal';
end $$;

-- ── 3. El proveedor no lee NADA de Piso ni de la colegiada ni escribe en public ───────────────
set local role authenticated;
select pg_temp.como(pg_temp.u('d2'));
do $$
declare
  v_tablas text;
begin
  assert app.servicio_id() is null and app.unidad_id() is null and app.personal_declarado() is null;
  assert app.ambito() = 'proveedor';
  assert not app.es_jefe() and not app.es_moderador() and app.servicio_colegiada() is null;
  select string_agg(format('%s (%s)', tabla, filas), ', ') into v_tablas
    from pg_temp.visibles()
   where filas <> case when tabla = 'sesiones_dispositivo' then 1 else 0 end;
  assert v_tablas is null, 'El proveedor lee filas de: ' || v_tablas;
  assert (select count(*) from pg_temp.visibles()) > 80, 'recorre todo el catálogo de public';
  assert (select id from public.sesiones_dispositivo) = pg_temp.u('d2'), 'solo su propia sesión';
end $$;
-- Control: la residente sí ve su servicio; la jefa de Cirugía A, a su colegiada.
select pg_temp.como(pg_temp.u('d1'));
do $$
begin
  assert (select filas from pg_temp.visibles() where tabla = 'personal') > 0;
  assert (select filas from pg_temp.visibles() where tabla = 'servicios') = 1;
end $$;
select pg_temp.cuenta(pg_temp.u('f3'), pg_temp.u('93'));
do $$ begin assert (select filas from pg_temp.visibles() where tabla = 'colegiada_miembros') = 1; end $$;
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
  assert v_cambios is null, 'Llamadas del proveedor cambiaron filas de: ' || v_cambios;
  -- Lo de la jefatura y lo de la colegiada le dice que no.
  assert (select resultado from llamadas where firma = 'app.proveedores_del_servicio()') = '42501';
  assert (select resultado from llamadas where firma = 'app.personas_de_la_colegiada()') = '42501';
  assert (select resultado from llamadas where firma = 'app.accesos_del_servicio()') = '42501';
  assert (select resultado from llamadas where firma = 'app.avisos_de_la_colegiada()') = '42501';
end $$;

-- Su contexto, su acceso, sus avisos; sin foto.
set local role authenticated;
select pg_temp.como(pg_temp.u('d2'));
do $$
declare
  c record;
  v_aviso uuid;
  pedro uuid := pg_temp.persona('Pedro Proveedor', pg_temp.u('b1'));
begin
  select * into c from app.contexto_acceso();
  assert c.personal_id = pedro and c.grupo = 'proveedor' and c.via = 'sesion' and c.unidad_id = pg_temp.u('a1')
     and c.servicio_id is null and c.servicio_anfitrion_id is null and c.servicio_origen_nombre is null
     and not c.es_moderador and c.referencia = pg_temp.u('71') and c.empresa = 'Implantes del Sur', c::text;
  assert (select count(*) from app.contexto_acceso()) = 1;
  assert app.unidad_de_acceso() = pg_temp.u('a1') and app.servicio_proveedor() = pg_temp.u('b1');
  -- Mi acceso: sus dos equipos (teléfono y tableta), su estado y su PIN.
  assert (select count(*) from app.mis_equipos()) = 2;
  assert (select es_este from app.mis_equipos() where sesion_id = pg_temp.u('d2'));
  assert (select ambito = 'proveedor' and tiene_pin_6 and por_persona from app.fn_estado_sesion(false));
  assert (app.fn_cambiar_pin(pg_temp.ph(pedro, '000000'), pg_temp.ph(pedro, '135790'))).resultado = 'incorrecto';
  assert (app.fn_cambiar_pin(pg_temp.ph(pedro, '246810'), pg_temp.ph(pedro, '135790'))).resultado = 'ok';
  -- Sin foto (solo Piso).
  assert not exists (select from app.mi_foto());
  assert pg_temp.error_de('select * from app.fn_reservar_foto()') = '42501';
  -- Sus avisos: equipo nuevo (teléfono y tableta) y PIN cambiado; los marca leídos.
  assert (select count(*) from app.avisos_del_proveedor() where tipo = 'equipo_nuevo') = 2;
  assert exists (select from app.avisos_del_proveedor() where tipo = 'pin_cambiado');
  v_aviso := (select id from app.avisos_del_proveedor() order by creado_en, id limit 1);
  assert app.fn_marcar_aviso_proveedor(v_aviso);
  assert not app.fn_marcar_aviso_proveedor(v_aviso), 'ya leído';
  assert not app.fn_marcar_aviso_proveedor(gen_random_uuid());
  assert pg_temp.error_de('select * from app.avisos_de_la_colegiada()') = '42501';
end $$;
select pg_temp.como(pg_temp.u('db'));
do $$
begin
  assert (select unidad_id from app.contexto_acceso()) = pg_temp.u('a2');
  assert app.servicio_proveedor() = pg_temp.u('b2');
  assert (select count(*) from app.avisos_del_proveedor()) = 1, 'el de B, solo el suyo';
  assert (select string_agg(tabla, ', ') from pg_temp.visibles()
           where filas <> case when tabla = 'sesiones_dispositivo' then 1 else 0 end) is null;
end $$;
select pg_temp.como(pg_temp.u('d1'));
do $$
begin
  assert pg_temp.error_de('select * from app.avisos_del_proveedor()') = '42501';
  assert pg_temp.error_de(format('select app.fn_marcar_aviso_proveedor(%L)', gen_random_uuid())) = '42501';
  assert app.servicio_proveedor() is null;
  assert (select referencia is null and empresa is null from app.contexto_acceso());
end $$;

-- ── 4. Piso y la colegiada no lo ven ───────────────────────────────────────────────────────────
select pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));
do $$
declare
  pedro uuid := pg_temp.persona('Pedro Proveedor', pg_temp.u('b1'));
begin
  assert not exists (select from public.personal where tipo = 'proveedor'), 'no está en Plantilla';
  assert not exists (select from public.personal_lista where id = pedro);
  assert not exists (select from app.accesos_del_servicio() where grupo not in ('medico_base', 'residente'));
  assert (select total from app.resumen_accesos_del_servicio()) = 3, 'Ana Uno, Darío Cuatro y Carlos Cinco';
  assert (select persona from app.revisar_personas_nuevas(array['Pedro Proveedor'])) is null;
  assert not exists (select from app.personal_telegram() where personal_id = pedro);
  -- «Agregar personas» de Piso: un residente con el nombre de un proveedor es nuevo.
  assert (select bool_and(not ya_estaba) from app.fn_agregar_personas(array['Óscar OSTEO'],
            array[pg_temp.h('2001')], 'residente', null));
  -- La jefatura sí lee a sus proveedores (tabla y lista).
  assert (select count(*) from public.proveedores_miembros) = 5;
end $$;
select pg_temp.cuenta(pg_temp.u('f6'), pg_temp.u('96'));
do $$
begin
  assert not exists (select from app.personas_de_la_colegiada() where grupo = 'proveedor');
  assert (select count(*) from app.personas_de_la_colegiada()) = 1, 'solo Marta';
end $$;
select pg_temp.como(pg_temp.u('d5'));
do $$
declare
  pedro uuid := pg_temp.persona('Pedro Proveedor', pg_temp.u('b1'));
  r record;
begin
  assert not exists (select from app.buscar_en_piso('pedro'));
  r := app.fn_desbloquear_piso(pedro, pg_temp.ph(pedro, '135790'));
  assert r.resultado = 'incorrecto', 'PIN correcto del proveedor: misma respuesta que uno malo';
end $$;

-- ── 5a. Lista, códigos, teléfono y envíos de la jefatura ──────────────────────────────────────
select pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));
do $$
declare
  pedro uuid := pg_temp.persona('Pedro Proveedor', pg_temp.u('b1'));
  paula uuid := pg_temp.persona('Paula Proveedora', pg_temp.u('b1'));
  oscar uuid := pg_temp.persona('Óscar Osteo', pg_temp.u('b1'));
  r record;
begin
  assert (select count(*) from app.proveedores_del_servicio()) = 5;
  select * into r from app.proveedores_del_servicio() where personal_id = pedro;
  assert r.nombre = 'Pedro Proveedor' and r.empresa_nombre = 'Implantes del Sur' and r.referencia = pg_temp.u('71')
     and r.activo and r.estado = 'activo' and r.tiene_pin and r.equipos = 1 and r.ultimo_ingreso is not null
     and r.tiene_telefono and r.telefono_tapado = '···· 0101', r::text;
  select * into r from app.proveedores_del_servicio() where personal_id = oscar;
  assert r.estado = 'falta_pin' and r.codigo_tipo = 'alta' and r.referencia is null and not r.tiene_telefono, r::text;
  assert (select estado from app.proveedores_del_servicio() where personal_id = paula) = 'falta_pin';
  -- Código de alta nuevo, teléfono y envío por las funciones de siempre.
  assert app.fn_nuevo_codigo_alta(oscar, pg_temp.h('3001')) = now() + interval '7 days';
  assert app.fn_poner_telefono(oscar, '999 555 0103') = '···· 0103';
  assert app.telefono_de(oscar) = '9995550103';
  assert app.telefono_de(pedro) = '9995550101';
  assert app.fn_registrar_envio(oscar, 'alta', 'compartido', 'compartido') is not null;
  select * into r from app.proveedores_del_servicio() where personal_id = oscar;
  assert r.envio_canal = 'compartido' and r.envio_estado = 'compartido' and r.envio_en is not null, r::text;
  assert exists (select from app.envios_del_servicio() where personal_id = oscar);
  assert exists (select from public.envios_codigo where personal_id = oscar), 'la jefatura los lee';
  -- Código de PIN nuevo: con la huella o cara de hace menos de 5 minutos.
  assert pg_temp.error_de(format('select app.fn_dar_codigo_pin(%L, %L)', pedro, pg_temp.h('4001'))) = '42501';
  perform pg_temp.huella_fresca(pg_temp.u('f1'), pg_temp.u('91'), 'passkey', interval '1 minute');
  assert app.fn_dar_codigo_pin(pedro, pg_temp.h('4001')) = now() + interval '10 minutes';
  assert app.fn_anular_codigo(oscar) = 1;
  perform app.fn_desbloquear_pin(pedro);
  assert not exists (select from app.pines_bloqueados());
end $$;
reset role;
do $$
declare
  pedro uuid := pg_temp.persona('Pedro Proveedor', pg_temp.u('b1'));
begin
  assert pg_temp.vigentes(pg_temp.persona('Óscar Osteo', pg_temp.u('b1')), 'alta') = 0, 'anulado';
  assert pg_temp.vigentes(pedro, 'pin') = 1;
  assert exists (select from public.notificaciones where destinatario_id = pedro and tipo = 'codigo_pin_dado');
end $$;
set local role authenticated;
-- Nadie más: médico de base, moderadora, residente, jefe de otro servicio, jefatura vecina.
do $$
declare
  pedro uuid := pg_temp.persona('Pedro Proveedor', pg_temp.u('b1'));
  quien record;
begin
  for quien in select * from (values ('f4', '94'), ('f6', '96'), ('f3', '93'), ('f2', '92')) x (c, s) loop
    perform pg_temp.cuenta(pg_temp.u(quien.c), pg_temp.u(quien.s));
    perform pg_temp.huella_fresca(pg_temp.u(quien.c), pg_temp.u(quien.s), 'passkey', interval '1 minute');
    assert pg_temp.error_de(format('select app.fn_baja_proveedor(%L)', pedro)) = '42501', quien.c;
    assert pg_temp.error_de(format('select app.fn_cambiar_datos_proveedor(%L, null, %L, null)', pedro, 'X')) = '42501', quien.c;
    assert pg_temp.error_de(format('select app.telefono_de(%L)', pedro)) = '42501', quien.c;
    assert pg_temp.error_de(format('select app.fn_poner_telefono(%L, %L)', pedro, '9995550111')) = '42501', quien.c;
    assert pg_temp.error_de(format('select app.fn_nuevo_codigo_alta(%L, %L)', pedro, pg_temp.h('5001'))) = '42501', quien.c;
    assert pg_temp.error_de(format('select app.fn_dar_codigo_pin(%L, %L)', pedro, pg_temp.h('5002'))) = '42501', quien.c;
    assert pg_temp.error_de(format('select app.fn_registrar_envio(%L, %L, %L, %L)', pedro, 'pin', 'compartido', 'compartido')) = '42501', quien.c;
  end loop;
  -- La jefatura vecina: su lista es la suya.
  perform pg_temp.cuenta(pg_temp.u('f2'), pg_temp.u('92'));
  assert (select array_agg(nombre) from app.proveedores_del_servicio()) = array['Pedro Proveedor'];
  assert (select personal_id from app.proveedores_del_servicio()) = pg_temp.persona('Pedro Proveedor', pg_temp.u('b2'));
  assert not exists (select from public.proveedores_miembros where unidad_id = pg_temp.u('a1'));
  assert pg_temp.error_de(format('select app.fn_cerrar_equipos_de(%L)', pedro)) = '42501';
  assert app.fn_anular_codigo(pedro) = 0, 'no toca los de A';
end $$;
select pg_temp.como(pg_temp.u('d1'));
do $$
declare
  pedro uuid := pg_temp.persona('Pedro Proveedor', pg_temp.u('b1'));
begin
  assert pg_temp.error_de(format('select app.fn_baja_proveedor(%L)', pedro)) = '42501';
  assert pg_temp.error_de(format('select app.fn_cambiar_datos_proveedor(%L, null, %L, null)', pedro, 'X')) = '42501';
end $$;

-- ── 5b. Cambiar datos ──────────────────────────────────────────────────────────────────────────
select pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));
do $$
declare
  pedro uuid := pg_temp.persona('Pedro Proveedor', pg_temp.u('b1'));
begin
  assert pg_temp.error_de(format('select app.fn_cambiar_datos_proveedor(%L, null, null, %L)', pedro, 'no-uuid')) = '22023';
  assert pg_temp.error_de(format('select app.fn_cambiar_datos_proveedor(%L, null, %L, null)', pedro, ' ')) = '22023';
  assert pg_temp.error_de(format('select app.fn_cambiar_datos_proveedor(%L, %L, null, null)', pedro, 'Pe')) = '22023';
  assert pg_temp.error_de(format('select app.fn_cambiar_datos_proveedor(%L, null, %L, null)',
    pg_temp.u('c1'), 'X')) = '42501', 'una residente no es proveedor';
  perform app.fn_cambiar_datos_proveedor(pedro, null, 'Implantes  del Sureste', '');
  assert (select empresa_nombre = 'Implantes del Sureste' and referencia is null
            from app.proveedores_del_servicio() where personal_id = pedro);
  perform app.fn_cambiar_datos_proveedor(pedro, 'Pedro Proveedor Ruiz', null, pg_temp.u('72')::text);
  assert (select nombre = 'Pedro Proveedor Ruiz' and empresa_nombre = 'Implantes del Sureste'
                 and referencia = pg_temp.u('72')
            from app.proveedores_del_servicio() where personal_id = pedro);
end $$;
-- Su próxima lectura de contexto ya trae lo nuevo (sin cerrar sus equipos).
select pg_temp.como(pg_temp.u('d2'));
do $$
begin
  assert (select nombre = 'Pedro Proveedor Ruiz' and empresa = 'Implantes del Sureste' and referencia = pg_temp.u('72')
            from app.contexto_acceso());
end $$;

-- ── 5c. «Cerrar todos mis accesos» (Paula, desde su teléfono) ──────────────────────────────────
reset role;
savepoint cerrar_mis_accesos;
set local role authenticated;
select pg_temp.como(pg_temp.u('d3'));
do $$
begin
  assert app.fn_cerrar_todos_mis_accesos() = 1;
end $$;
reset role;
do $$
declare
  paula uuid := pg_temp.persona('Paula Proveedora', pg_temp.u('b1'));
begin
  assert (pg_temp.sesion(pg_temp.u('d3'))).revocada_en is not null;
  assert exists (select from public.notificaciones
                  where servicio_id = pg_temp.u('b1') and tipo = 'accesos_cerrados_por_persona'
                    and recurso_id = paula);
end $$;
rollback to savepoint cerrar_mis_accesos;

-- ── 5d. Baja: cierra sus equipos, apaga sus huellas y anula sus códigos ────────────────────────
set local role authenticated;
select pg_temp.cuenta(pg_temp.u('f1'), pg_temp.u('91'));
do $$
declare
  pedro uuid := pg_temp.persona('Pedro Proveedor Ruiz', pg_temp.u('b1'));
begin
  perform app.fn_baja_proveedor(pedro);
  perform app.fn_baja_proveedor(pedro);
  assert (select estado = 'baja' and not activo from app.proveedores_del_servicio() where personal_id = pedro);
  assert pg_temp.error_de(format('select app.fn_cambiar_datos_proveedor(%L, null, %L, null)', pedro, 'X')) = '42501',
    'de baja no se cambia';
  -- Dar de alta otra vez con el mismo nombre: persona nueva (la de baja no cuenta).
  assert (select not ya_estaba from app.fn_alta_proveedores_en_bloque(jsonb_build_array(
    pg_temp.prov('Pedro Proveedor Ruiz', 'Implantes del Sureste', '6001')))) ;
end $$;
select pg_temp.como(pg_temp.u('d2'));
do $$ begin assert not exists (select from app.contexto_acceso()), 'su sesión ya no sirve'; end $$;
reset role;
do $$
declare
  pedro uuid := (select personal_id from public.proveedores_miembros m join public.personal p on p.id = m.personal_id
                  where p.nombre_completo = 'Pedro Proveedor Ruiz' and not p.activo);
  r record;
begin
  assert (pg_temp.sesion(pg_temp.u('d2'))).revocada_en is not null;
  assert (pg_temp.sesion(pg_temp.u('d7'))).revocada_en is not null;
  assert not exists (select from privado.credenciales_webauthn where personal_id = pedro and revocada_en is null);
  assert pg_temp.vigentes(pedro, 'pin') = 0 and pg_temp.vigentes(pedro, 'alta') = 0;
  assert pg_temp.eventos(pg_temp.u('b1'), 'proveedor_baja', pedro) = 1;
  assert pg_temp.eventos(pg_temp.u('b1'), 'proveedor_cambio', pedro) = 2;
  r := app.entrar_con_pin('hgz-prueba-818-a', pedro, pg_temp.ph(pedro, '135790'), pg_temp.eq('p9'), 'x', null);
  assert r.resultado = 'terminado' and r.boleto is null, 'de baja: solo tras el PIN correcto';
  -- La tarea diaria del servicio corre con sus sesiones.
  perform app.mantener_accesos_servicio(pg_temp.u('b1'));
end $$;

rollback;
