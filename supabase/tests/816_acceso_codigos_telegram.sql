-- Pruebas de 0816 (acceso: códigos de un solo uso atados a la persona, de 4 números desde el
-- 10 dic 2026; teléfono y bitácora de envíos). Dos unidades: A (la que se prueba; Cirugía A es
-- además el anfitrión de su colegiada) y B (la vecina, con su colegiada): la vecina no ve ni toca nada de A.
-- 1. Código atado a la persona: el mismo número sirve solo para su dueño; dos personas pueden
--    tener el mismo número; en otra unidad no existe.
-- 2. Fallos por persona: 4, 3, 2, 1 intentos restantes y al quinto 'anulado' (sus códigos
--    vigentes se anulan, evento, aviso a la jefatura y a la persona con equipo abierto); el código
--    bueno ya anulado dice 'anulado'; un código nuevo o uno correcto dejan la cuenta en cero. La
--    persona sin código, la inexistente y la de otra unidad reciben las mismas respuestas.
-- 3. Teléfono: solo jefe/suplente (Piso) y moderador (colegiada) lo leen y lo cambian; tapado en
--    las lecturas; único entre personas activas del servicio; nadie lo lee directo de la tabla; la
--    vecina no lo ve ni lo toca. Alta en bloque con teléfono (Piso y colegiada) y errores por
--    renglón.
-- 4. Bitácora de envíos: solo con código vigente; la lee la jefatura (política) o el moderador
--    (función); el último envío del código vigente sale en las lecturas; la vecina no ve nada.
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
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create or replace function pg_temp.u(n text) returns uuid
language sql as $$ select ('00000000-0000-0000-0000-0000000816' || n)::uuid $$;
create or replace function pg_temp.h(codigo text) returns bytea
language sql as $$ select hmac('codigo:' || codigo, 'pimienta-de-prueba-816', 'sha256') $$;
create or replace function pg_temp.hx(codigo text) returns text
language sql as $$ select encode(pg_temp.h(codigo), 'hex') $$;
create or replace function pg_temp.eq(n text) returns bytea
language sql as $$ select sha256(convert_to('equipo-816-' || n, 'UTF8')) $$;
create or replace function pg_temp.res(hospital text, persona uuid, codigo text, equipo text default 'x') returns text
language sql as $$
  select r.resultado || coalesce(':' || r.restantes, '')
    from app.revisar_codigo(hospital, persona, pg_temp.h(codigo), pg_temp.eq(equipo)) r
$$;
create or replace function pg_temp.persona(nombre text, servicio uuid) returns uuid
language sql security definer set search_path = pg_catalog, public as $$
  select id from public.personal where nombre_completo = nombre and servicio_id = servicio
$$;
create or replace function pg_temp.vigentes(persona uuid) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from privado.codigos_acceso c where c.personal_id = persona and c.usado_en is null and c.anulado_en is null
$$;
create or replace function pg_temp.fallos(persona uuid) returns integer
language sql security definer set search_path = pg_catalog, public as $$
  -- 0824: los fallos son de cada código vigente (sin reinicio): el mayor.
  select coalesce((select max(fallos) from privado.codigos_acceso
                    where personal_id = persona and usado_en is null and anulado_en is null), 0)
$$;
create or replace function pg_temp.eventos(servicio uuid, tipo text, persona uuid) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from public.eventos_acceso e
   where e.servicio_id = servicio and e.tipo = eventos.tipo and e.personal_id = persona
$$;
create or replace function pg_temp.avisos(servicio uuid, tipo text, destinatario uuid, recurso uuid) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from public.notificaciones n
   where n.servicio_id = servicio and n.tipo = avisos.tipo and n.destinatario_id is not distinct from destinatario
     and n.recurso_id = recurso
$$;
create or replace function pg_temp.un_envio(servicio uuid) returns uuid
language sql security definer set search_path = pg_catalog, public as $$
  select id from public.envios_codigo where servicio_id = servicio order by creado_en limit 1
$$;
create or replace function pg_temp.telefono(persona uuid) returns text
language sql security definer set search_path = pg_catalog, public as $$
  select telefono from privado.telefonos_personal where personal_id = persona
$$;
create or replace function pg_temp.codigo(persona uuid, huella text, tipo text default 'alta') returns void
-- extensions: en Supabase pgcrypto (hmac) vive ahí; en local, en public.
language sql security definer set search_path = pg_catalog, public, extensions as $$
  insert into privado.codigos_acceso (unidad_id, servicio_id, personal_id, tipo, huella, creado_por, vence_en)
  select p.unidad_id, p.servicio_id, p.id, codigo.tipo, pg_temp.h(huella),
         (select j.id from public.personal j where j.servicio_id = p.servicio_id and j.tipo = 'jefe' limit 1),
         now() + case codigo.tipo when 'alta' then interval '7 days' else interval '10 minutes' end
    from public.personal p where p.id = persona
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- A (a1, hgz-prueba-816-a): Cirugía A (b1, anfitrión de la colegiada de A): jefa e1 (cuenta f1,
--   moderadora de fábrica); residentes c1 «Rosa Uno» (con un equipo abierto d1) y c2 «Raúl Dos»;
--   médico de base c3 «Berta Tres» (sin código); colegiada c6 «Mía Colegiada». Ortopedia A (b3):
--   jefe e3 (cuenta f3), residente c4 «Otto Cuatro».
-- B (a2, hgz-prueba-816-b): Cirugía B (b2, anfitrión de la colegiada de B): jefe e2 (cuenta f2);
--   residente c8 «Rosa Uno» (mismo nombre); colegiada c9.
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
  (pg_temp.u('a1'), 'hgz-prueba-816-a'), (pg_temp.u('a2'), 'hgz-prueba-816-b');
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values
  (pg_temp.u('a1'), pg_temp.u('b1')), (pg_temp.u('a2'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous) select pg_temp.u('f' || n), false from generate_series(1, 3) n;
insert into auth.users (id, is_anonymous) select pg_temp.u('d' || n), true from generate_series(0, 9) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefa Prueba A', pg_temp.u('f1')),
  (pg_temp.u('e3'), pg_temp.u('a1'), pg_temp.u('b3'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f3')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Prueba B', pg_temp.u('f2'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Rosa Uno'),
  (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Raúl Dos'),
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b3'), 'residente', 'Otto Cuatro'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Rosa Uno');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select p.id, p.unidad_id, p.servicio_id, 'R1' from public.personal p
   where p.id in (pg_temp.u('c1'), pg_temp.u('c2'), pg_temp.u('c4'), pg_temp.u('c8'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c3'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Berta Tres');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  values (pg_temp.u('c3'), pg_temp.u('a1'), pg_temp.u('b1'), '81600003');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Mía Colegiada'),
  (pg_temp.u('c9'), pg_temp.u('a2'), pg_temp.u('b2'), 'colegiada_medico', 'Mar Colegiada');
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, referencia_externa, creado_por) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', pg_temp.u('71')::text, pg_temp.u('e1')),
  (pg_temp.u('c9'), pg_temp.u('a2'), pg_temp.u('b2'), 'colegiada_medico', pg_temp.u('78')::text, pg_temp.u('e2'));
-- El equipo abierto de Rosa (d1).
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c1'), 'pin', pg_temp.eq('c1'), 'Tel c1', null),
                           pg_temp.u('d1'), true, pg_temp.eq('c1'))).id;
-- Códigos: Rosa (A) y Raúl (A) con el MISMO número 48291735; Rosa (B) también; Mía y Mar, los suyos.
select pg_temp.codigo(pg_temp.u('c1'), '4829');
select pg_temp.codigo(pg_temp.u('c2'), '4829');
select pg_temp.codigo(pg_temp.u('c8'), '4829');
select pg_temp.codigo(pg_temp.u('c6'), '6157');
select pg_temp.codigo(pg_temp.u('c9'), '3467');
grant execute on all functions in schema pg_temp to public;

-- ── 0. Privilegios y forma ─────────────────────────────────────────────────────
do $$
begin
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'privado.telefonos_personal'::regclass);
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'privado.codigo_fallos'::regclass);
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.envios_codigo'::regclass);
  assert not has_table_privilege('authenticated', 'privado.telefonos_personal', 'SELECT');
  assert not has_table_privilege('service_role', 'privado.telefonos_personal', 'SELECT');
  assert not has_table_privilege('authenticated', 'privado.codigo_fallos', 'SELECT');
  assert has_table_privilege('authenticated', 'public.envios_codigo', 'SELECT');
  assert not has_table_privilege('authenticated', 'public.envios_codigo', 'INSERT');
  assert not has_table_privilege('authenticated', 'public.envios_codigo', 'UPDATE');
  assert not has_table_privilege('service_role', 'public.envios_codigo', 'DELETE');
  assert has_function_privilege('service_role', 'app.revisar_codigo(text, uuid, bytea, bytea)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.revisar_codigo(text, uuid, bytea, bytea)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.comprobar_codigo(uuid, uuid, bytea)', 'EXECUTE');
  assert not has_function_privilege('service_role', 'app.telefono_de(uuid)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.telefono_de(uuid)', 'EXECUTE');
  assert to_regprocedure('app.revisar_codigo(text, bytea, bytea)') is null, 'la búsqueda sin persona ya no existe';
  assert to_regprocedure('app.codigo_de(uuid, bytea)') is null;
  -- El contrato con Quirófano no cambia.
  assert (select array_agg(a order by n) from unnest(
            (select proargnames from pg_proc where oid = 'app.fn_alta_colegiada_en_bloque(jsonb)'::regprocedure))
            with ordinality x (a, n))
       = array['p_personas', 'referencia', 'personal_id', 'vence_en', 'ya_existia'];
end $$;

-- ── 1. Código atado a la persona ───────────────────────────────────────────────
set local role service_role;
do $$
declare
  r record;
begin
  r := app.revisar_codigo('hgz-prueba-816-a', pg_temp.u('c1'), pg_temp.h('4829'), pg_temp.eq('x'));
  assert r.resultado = 'ok' and r.nombre = 'Rosa Uno' and r.tipo = 'alta' and r.restantes is null, r::text;
  r := app.revisar_codigo('hgz-prueba-816-a', pg_temp.u('c2'), pg_temp.h('4829'), pg_temp.eq('x'));
  assert r.resultado = 'ok' and r.nombre = 'Raúl Dos', 'el mismo número, de otra persona: cada quien el suyo';
  assert pg_temp.res('hgz-prueba-816-a', pg_temp.u('c2'), '6157') = 'incorrecto:4', 'el de Mía no es de Raúl';
  assert pg_temp.res('hgz-prueba-816-a', pg_temp.u('c6'), '6157') = 'ok', 'la colegiada con el suyo';
  -- Otra unidad: la Rosa de B no existe en A, y la de A no existe en B.
  assert pg_temp.res('hgz-prueba-816-a', pg_temp.u('c8'), '4829') = 'incorrecto:4';
  assert pg_temp.res('hgz-prueba-816-b', pg_temp.u('c1'), '4829') = 'incorrecto:4';
  assert pg_temp.res('hgz-prueba-816-b', pg_temp.u('c8'), '4829') = 'ok';
  assert pg_temp.res('hgz-prueba-816-b', pg_temp.u('c6'), '6157') = 'incorrecto:4', 'la colegiada de A en B';
  assert pg_temp.fallos(pg_temp.u('c8')) = 0, 'lo de A no cuenta contra la persona de B';
  assert pg_temp.fallos(pg_temp.u('c1')) = 0, 'lo de B no cuenta contra la persona de A';
end $$;
reset role;

-- ── 2. Fallos por persona ──────────────────────────────────────────────────────
set local role service_role;
do $$
begin
  -- Raúl: 2 fallos y luego el bueno. 0824: la cuenta es del código durante toda su vida; revisarlo
  -- bien no la borra.
  assert pg_temp.res('hgz-prueba-816-a', pg_temp.u('c2'), '0001') = 'incorrecto:3', 'ya llevaba uno';
  assert pg_temp.res('hgz-prueba-816-a', pg_temp.u('c2'), '0002') = 'incorrecto:2';
  assert pg_temp.res('hgz-prueba-816-a', pg_temp.u('c2'), '4829') = 'ok';
  assert pg_temp.fallos(pg_temp.u('c2')) = 3;
  assert pg_temp.res('hgz-prueba-816-a', pg_temp.u('c2'), '0003') = 'incorrecto:1';
  -- Rosa: 4 restantes, 3, 2, 1 y al quinto, anulado.
  assert pg_temp.res('hgz-prueba-816-a', pg_temp.u('c1'), '0001', 'e1') = 'incorrecto:4';
  assert pg_temp.res('hgz-prueba-816-a', pg_temp.u('c1'), '0002', 'e2') = 'incorrecto:3';
  assert pg_temp.res('hgz-prueba-816-a', pg_temp.u('c1'), '0003', 'e3') = 'incorrecto:2';
  assert pg_temp.res('hgz-prueba-816-a', pg_temp.u('c1'), '0004', 'e4') = 'incorrecto:1';
  assert pg_temp.vigentes(pg_temp.u('c1')) = 1;
  assert pg_temp.res('hgz-prueba-816-a', pg_temp.u('c1'), '0005', 'e5') = 'anulado:0';
  assert pg_temp.vigentes(pg_temp.u('c1')) = 0, 'sus códigos vigentes se anulan';
  assert pg_temp.fallos(pg_temp.u('c1')) = 0;
  -- El bueno, ya anulado, lo dice (y no cuenta como fallo); en el canje, sin boleto.
  assert pg_temp.res('hgz-prueba-816-a', pg_temp.u('c1'), '4829', 'y') = 'anulado:0';
  assert (app.canjear_codigo('hgz-prueba-816-a', pg_temp.u('c1'), pg_temp.h('4829'), pg_temp.eq('y'), 'x', null)).boleto is null;
  assert pg_temp.fallos(pg_temp.u('c1')) = 0;
  -- El de Raúl (mismo número) sigue; el de Rosa de B también.
  assert pg_temp.vigentes(pg_temp.u('c2')) = 1 and pg_temp.vigentes(pg_temp.u('c8')) = 1;
  -- Persona sin código (Berta), inexistente y de otra unidad: las mismas respuestas.
  for i in 1 .. 4 loop
    assert pg_temp.res('hgz-prueba-816-a', pg_temp.u('c3'), '0000000' || i, 'b' || i) = 'incorrecto:' || (5 - i);
    assert pg_temp.res('hgz-prueba-816-a', pg_temp.u('99'), '0000000' || i, 'i' || i) = 'incorrecto:' || (5 - i);
    assert pg_temp.res('hgz-prueba-816-a', pg_temp.u('c9'), '0000000' || i, 'v' || i) = 'incorrecto:' || (5 - i);
  end loop;
  assert pg_temp.res('hgz-prueba-816-a', pg_temp.u('c3'), '0005', 'b5') = 'anulado:0';
  assert pg_temp.res('hgz-prueba-816-a', pg_temp.u('99'), '0005', 'i5') = 'anulado:0';
  assert pg_temp.res('hgz-prueba-816-a', pg_temp.u('c9'), '0005', 'v5') = 'anulado:0';
  assert pg_temp.vigentes(pg_temp.u('c9')) = 1, 'el de Mar (B) no se toca desde A';
  assert pg_temp.res('hgz-prueba-816-b', pg_temp.u('c9'), '3467') = 'ok';
end $$;
reset role;
do $$
begin
  assert pg_temp.eventos(pg_temp.u('b1'), 'codigo_fallido', pg_temp.u('c1')) = 5;
  assert pg_temp.eventos(pg_temp.u('b1'), 'codigo_anulado_fallos', pg_temp.u('c1')) = 1;
  assert pg_temp.avisos(pg_temp.u('b1'), 'codigo_anulado', null, pg_temp.u('c1')) = 1, 'aviso a la jefatura';
  assert pg_temp.avisos(pg_temp.u('b1'), 'codigo_anulado', pg_temp.u('c1'), pg_temp.u('c1')) = 1,
    'aviso a Rosa: tiene un equipo abierto';
  -- 0817: Berta no tenía código: nada que anular, ni evento ni aviso a nadie.
  assert pg_temp.avisos(pg_temp.u('b1'), 'codigo_anulado', pg_temp.u('c3'), pg_temp.u('c3')) = 0;
  assert pg_temp.avisos(pg_temp.u('b1'), 'codigo_anulado', null, pg_temp.u('c3')) = 0;
  assert pg_temp.eventos(pg_temp.u('b1'), 'codigo_anulado_fallos', pg_temp.u('c3')) = 0;
  assert pg_temp.eventos(pg_temp.u('b2'), 'codigo_anulado_fallos', pg_temp.u('c9')) = 0;
  assert (select count(*) from public.notificaciones where servicio_id = pg_temp.u('b2')) = 0, 'B: sin avisos';
end $$;
-- Un código nuevo de la jefa empieza con su cuenta en cero, y Rosa entra.
set local role authenticated;
select pg_temp.como(pg_temp.u('f1'));
do $$
begin
  perform app.fn_nuevo_codigo_alta(pg_temp.u('c1'), pg_temp.h('7304'));
end $$;
reset role;
set local role service_role;
do $$
declare
  r record;
begin
  assert pg_temp.res('hgz-prueba-816-a', pg_temp.u('c1'), '0009') = 'incorrecto:4';
  r := app.canjear_codigo('hgz-prueba-816-a', pg_temp.u('c1'), pg_temp.h('7304'), pg_temp.eq('nuevo'), 'Tel', null);
  assert r.resultado = 'ok' and r.persona = pg_temp.u('c1') and r.boleto is not null and r.tipo = 'alta';
  -- 0824: el fallo de antes es de ese código (se gasta al canjear el boleto, no aquí).
  assert pg_temp.fallos(pg_temp.u('c1')) = 1;
end $$;
reset role;

-- ── 3. Teléfono ────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como(pg_temp.u('f1'));
do $$
begin
  assert app.telefono_de(pg_temp.u('c1')) is null;
  assert app.fn_poner_telefono(pg_temp.u('c1'), '999 555 0177') = '···· 0177';
  assert app.telefono_de(pg_temp.u('c1')) = '9995550177';
  assert app.fn_poner_telefono(pg_temp.u('c1'), '+52 (999) 555-0178') = '···· 0178', '+52 delante';
  assert pg_temp.error_de(format('select app.fn_poner_telefono(%L, %L)', pg_temp.u('c2'), '99955501')) = '22023';
  assert pg_temp.error_de(format('select app.fn_poner_telefono(%L, %L)', pg_temp.u('c2'), '99955501771')) = '22023';
  assert pg_temp.error_de(format('select app.fn_poner_telefono(%L, %L)', pg_temp.u('c2'), '529995550177')) = '22023',
    '12 números sin + no';
  assert pg_temp.error_de(format('select app.fn_poner_telefono(%L, %L)', pg_temp.u('c2'), '9995550178')) = '23505',
    'ya es de Rosa';
  assert app.fn_poner_telefono(pg_temp.u('c2'), '9995550102') is not null;
  assert app.fn_poner_telefono(pg_temp.u('c2'), '') is null, 'quitar';
  assert app.telefono_de(pg_temp.u('c2')) is null;
  -- La jefa modera: también el de la colegiada de su hospital.
  assert app.fn_poner_telefono(pg_temp.u('c6'), '9995550111') = '···· 0111';
  assert app.telefono_de(pg_temp.u('c6')) = '9995550111';
  -- A la vecina, nada.
  assert pg_temp.error_de(format('select app.telefono_de(%L)', pg_temp.u('c8'))) = '42501';
  assert pg_temp.error_de(format('select app.fn_poner_telefono(%L, %L)', pg_temp.u('c8'), '9995550188')) = '42501';
  assert pg_temp.error_de(format('select app.fn_poner_telefono(%L, %L)', pg_temp.u('c9'), '9995550188')) = '42501';
  -- Otro servicio de su hospital, tampoco.
  assert pg_temp.error_de(format('select app.telefono_de(%L)', pg_temp.u('c4'))) = '42501';
  assert pg_temp.error_de('select * from privado.telefonos_personal') = '42501';
  -- En la lista, tapado.
  assert (select telefono_tapado = '···· 0178' and tiene_telefono from app.accesos_del_servicio()
           where personal_id = pg_temp.u('c1'));
  assert (select not tiene_telefono and telefono_tapado is null from app.accesos_del_servicio()
           where personal_id = pg_temp.u('c2'));
  assert (select telefono_tapado = '···· 0111' from app.personas_de_la_colegiada() where personal_id = pg_temp.u('c6'));
end $$;
-- El jefe de Ortopedia A, la residente y el jefe de B no leen el de Rosa.
select pg_temp.como(pg_temp.u('f3'));
do $$
begin
  assert pg_temp.error_de(format('select app.telefono_de(%L)', pg_temp.u('c1'))) = '42501';
  assert pg_temp.error_de(format('select app.telefono_de(%L)', pg_temp.u('c6'))) = '42501', 'no modera';
  assert app.fn_poner_telefono(pg_temp.u('c4'), '9995550178') = '···· 0178', 'en otro servicio sí se puede repetir';
end $$;
select pg_temp.como(pg_temp.u('d1'));
do $$
begin
  assert pg_temp.error_de(format('select app.telefono_de(%L)', pg_temp.u('c1'))) = '42501', 'ni el suyo, desde su equipo';
  assert pg_temp.error_de(format('select app.fn_poner_telefono(%L, %L)', pg_temp.u('c1'), '9995550100')) = '42501';
end $$;
select pg_temp.como(pg_temp.u('f2'));
do $$
begin
  assert pg_temp.error_de(format('select app.telefono_de(%L)', pg_temp.u('c1'))) = '42501';
  assert app.fn_poner_telefono(pg_temp.u('c8'), '9995550178') = '···· 0178', 'en B, el mismo número es de otra';
  assert app.fn_poner_telefono(pg_temp.u('c9'), '9995550111') is not null;
  assert (select count(*) from app.accesos_del_servicio() where tiene_telefono) = 1, 'B ve solo lo suyo';
end $$;
reset role;
do $$
begin
  assert pg_temp.eventos(pg_temp.u('b1'), 'telefono_cambiado', pg_temp.u('c1')) = 2;
  assert pg_temp.eventos(pg_temp.u('b1'), 'telefono_quitado', pg_temp.u('c2')) = 1;
  assert (select detalle from public.eventos_acceso where personal_id = pg_temp.u('c2') and tipo = 'telefono_quitado')
       = '···· 0102 · Por Jefa Prueba A', 'tapado y quién';
  assert not exists (select from public.eventos_acceso where detalle like '%9995550%'), 'nunca completo en eventos';
  assert pg_temp.telefono(pg_temp.u('c1')) = '9995550178' and pg_temp.telefono(pg_temp.u('c8')) = '9995550178';
end $$;
-- Dado de baja, su teléfono deja de estorbar.
update public.personal set activo = false where id = pg_temp.u('c4');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
values (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b3'), 'residente', 'Otto Nuevo');
insert into public.residentes (personal_id, unidad_id, servicio_id) values (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b3'));
set local role authenticated;
select pg_temp.como(pg_temp.u('f3'));
do $$
begin
  assert app.fn_poner_telefono(pg_temp.u('c5'), '9995550178') is not null;
end $$;
reset role;

-- Alta en bloque con teléfonos (Piso).
set local role authenticated;
select pg_temp.como(pg_temp.u('f1'));
do $$
declare
  r record;
begin
  assert pg_temp.mensaje_de(format('select * from app.fn_agregar_personas(%L, %L, %L, null, %L)',
    array['Ema Nueva', 'Iván Nuevo'], array[pg_temp.h('1001'), pg_temp.h('1002')], 'residente',
    array['9995550121', '999555012'])) = 'Renglón 2: el teléfono lleva 10 números', 'renglón con 9 números';
  assert pg_temp.mensaje_de(format('select * from app.fn_agregar_personas(%L, %L, %L, null, %L)',
    array['Ema Nueva', 'Iván Nuevo'], array[pg_temp.h('1001'), pg_temp.h('1002')], 'residente',
    array['999 555 0121', '9995550121'])) = 'Renglones 1 y 2: el mismo teléfono';
  assert pg_temp.mensaje_de(format('select * from app.fn_agregar_personas(%L, %L, %L, null, %L)',
    array['Ema Nueva', 'Iván Nuevo'], array[pg_temp.h('1001'), pg_temp.h('1002')], 'residente',
    array[null, '9995550178'])) = 'Renglón 2: ese teléfono ya es de otra persona del servicio';
  assert pg_temp.error_de(format('select * from app.fn_agregar_personas(%L, %L, %L, null, %L)',
    array['Ema Nueva'], array[pg_temp.h('1001')], 'residente', array['9995550121', null])) = '22023',
    'un teléfono por persona';
  assert pg_temp.persona('Ema Nueva', pg_temp.u('b1')) is null, 'todo o nada';
  select count(*) as n, count(*) filter (where ya_estaba) as ya into r
    from app.fn_agregar_personas(array['Ema Nueva', 'Iván Nuevo', 'Rosa Uno'],
                                 array[pg_temp.h('1001'), pg_temp.h('1002'), pg_temp.h('1003')],
                                 'residente', null, array['9995550121', '', '9995550199']);
  assert r.n = 3 and r.ya = 1;
  assert app.telefono_de(pg_temp.persona('Ema Nueva', pg_temp.u('b1'))) = '9995550121';
  assert app.telefono_de(pg_temp.persona('Iván Nuevo', pg_temp.u('b1'))) is null;
  assert app.telefono_de(pg_temp.u('c1')) = '9995550178', 'quien ya estaba no cambia';
  -- Sin teléfonos, como antes (cuatro argumentos).
  assert (select count(*) from app.fn_agregar_personas(array['Ofelia Sin Tel'], array[pg_temp.h('1004')],
                                                       'medico_base', null)) = 1;
end $$;
-- Alta en bloque de la colegiada con teléfono (campo nuevo opcional).
do $$
begin
  assert pg_temp.mensaje_de(format('select * from app.fn_alta_colegiada_en_bloque(%L)', jsonb_build_array(
    jsonb_build_object('referencia', pg_temp.u('72'), 'nombre', 'Lu Colegiada', 'grupo', 'colegiada_medico',
                       'huella', pg_temp.hx('2001'), 'telefono', '12345')))) = 'Persona 1: el teléfono lleva 10 números';
  assert pg_temp.mensaje_de(format('select * from app.fn_alta_colegiada_en_bloque(%L)', jsonb_build_array(
    jsonb_build_object('referencia', pg_temp.u('72'), 'nombre', 'Lu Colegiada', 'grupo', 'colegiada_medico',
                       'huella', pg_temp.hx('2001'), 'telefono', '9995550111')))) =
    'Persona 1: ese teléfono ya es de otra persona del servicio', 'ya es de Mía (mismo anfitrión)';
  assert pg_temp.error_de(format('select * from app.fn_alta_colegiada_en_bloque(%L)', jsonb_build_array(
    jsonb_build_object('referencia', pg_temp.u('72'), 'nombre', 'Lu Colegiada', 'grupo', 'colegiada_medico',
                       'huella', pg_temp.hx('2001'), 'telefono', 9995550131)))) = '22023', 'texto, no número';
  assert (select not ya_existia from app.fn_alta_colegiada_en_bloque(jsonb_build_array(
    jsonb_build_object('referencia', pg_temp.u('72'), 'nombre', 'Lu Colegiada', 'grupo', 'colegiada_medico',
                       'huella', pg_temp.hx('2001'), 'telefono', '999-555-0131'),
    jsonb_build_object('referencia', pg_temp.u('73'), 'nombre', 'Leo Colegiado', 'grupo', 'colegiada_asistente',
                       'huella', pg_temp.hx('2002'), 'telefono', null))) limit 1);
  assert (select telefono_tapado from app.personas_de_la_colegiada()
           where nombre = 'Lu Colegiada') = '···· 0131';
  assert (select not tiene_telefono from app.personas_de_la_colegiada() where nombre = 'Leo Colegiado');
end $$;
reset role;

-- ── 4. Bitácora de envíos ──────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como(pg_temp.u('f1'));
do $$
declare
  v_envio uuid;
  ema uuid := pg_temp.persona('Ema Nueva', pg_temp.u('b1'));
begin
  assert pg_temp.error_de(format('select app.fn_registrar_envio(%L, %L, %L, %L)', ema, 'pin', 'telegram', 'pendiente'))
       = '22023', 'sin código de PIN vigente';
  assert pg_temp.error_de(format('select app.fn_registrar_envio(%L, %L, %L, %L)', ema, 'alta', 'telegram', 'compartido'))
       = '22023', 'estado de otro canal';
  assert pg_temp.error_de(format('select app.fn_registrar_envio(%L, %L, %L, %L)', ema, 'alta', 'hoja', 'entregado'))
       = '22023';
  assert pg_temp.error_de(format('select app.fn_registrar_envio(%L, %L, %L, %L)', pg_temp.u('c8'), 'alta', 'hoja', 'compartido'))
       = '42501', 'a la vecina no';
  v_envio := app.fn_registrar_envio(ema, 'alta', 'telegram', 'pendiente', 'req-816-1');
  assert (select estado = 'pendiente' and telefono_final = '0121' and canal = 'telegram'
            from public.envios_codigo where id = v_envio), 'la jefa lo lee (política)';
  assert app.fn_actualizar_envio(v_envio, 'entregado');
  assert not app.fn_actualizar_envio(v_envio, 'entregado'), 'sin cambio';
  assert pg_temp.error_de(format('select app.fn_actualizar_envio(%L, %L)', v_envio, 'compartido')) = '22023';
  assert (select envio_canal = 'telegram' and envio_estado = 'entregado' and envio_en is not null
            from app.accesos_del_servicio() where personal_id = ema);
  perform app.fn_registrar_envio(pg_temp.persona('Iván Nuevo', pg_temp.u('b1')), 'alta', 'compartido', 'compartido');
  assert (select envio_estado from app.accesos_del_servicio() where nombre = 'Iván Nuevo') = 'compartido';
  assert (select envio_canal is null from app.accesos_del_servicio() where nombre = 'Ofelia Sin Tel'),
    'falta por entregar';
  assert (select count(*) from app.envios_del_servicio()) = 2;
  -- La colegiada: el moderador, por función; la jefatura no la ve en la tabla ni en su lista.
  perform app.fn_registrar_envio(pg_temp.persona('Lu Colegiada', pg_temp.u('b1')), 'alta', 'telegram', 'sin_telegram');
  assert (select count(*) from app.envios_de_la_colegiada()) = 1;
  assert (select count(*) from app.envios_del_servicio()) = 2;
  assert (select count(*) from public.envios_codigo) = 2, 'la política deja fuera a la colegiada';
  assert (select envio_estado from app.personas_de_la_colegiada() where nombre = 'Lu Colegiada') = 'sin_telegram';
  -- Un código nuevo deja el envío anterior atrás: vuelve a «falta por entregar».
  perform app.fn_nuevo_codigo_alta(ema, pg_temp.h('1099'));
  assert (select envio_canal is null from app.accesos_del_servicio() where personal_id = ema);
  assert (select not vigente from app.envios_del_servicio() where personal_id = ema);
end $$;
-- La vecina y la residente no ven ni tocan nada.
select pg_temp.como(pg_temp.u('f2'));
do $$
begin
  assert (select count(*) from public.envios_codigo) = 0;
  assert (select count(*) from app.envios_del_servicio()) = 0;
  assert (select count(*) from app.envios_de_la_colegiada()) = 0;
  assert pg_temp.error_de(format('select app.fn_actualizar_envio(%L, %L)',
    pg_temp.un_envio(pg_temp.u('b1')), 'fallo')) = '42501';
end $$;
select pg_temp.como(pg_temp.u('f3'));
do $$
begin
  assert (select count(*) from public.envios_codigo) = 0, 'otro servicio del mismo hospital';
  assert pg_temp.error_de('select * from app.envios_de_la_colegiada()') = '42501';
end $$;
-- Anotar un envío busca dentro del servicio de la sesión y contesta igual exista o no el id (1489).
create function pg_temp.dice(consulta text) returns text language plpgsql as $$
begin
  execute consulta;
  return 'sin error';
exception when others then
  return sqlstate || ' ' || sqlerrm;
end $$;
do $$
declare
  otro text;
begin
  foreach otro in array array['f2', 'f3'] loop
    perform pg_temp.como(pg_temp.u(otro));
    assert pg_temp.dice(format('select app.fn_actualizar_envio(%L, %L)', pg_temp.un_envio(pg_temp.u('b1')), 'fallo'))
         = pg_temp.dice(format('select app.fn_actualizar_envio(%L, %L)', gen_random_uuid(), 'fallo')), otro;
  end loop;
end $$;
select pg_temp.como(pg_temp.u('d1'));
do $$
begin
  assert (select count(*) from public.envios_codigo) = 0;
  assert pg_temp.error_de('select * from app.envios_del_servicio()') = '42501';
end $$;
reset role;

rollback;
