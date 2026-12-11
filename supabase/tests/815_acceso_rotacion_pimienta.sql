-- Pruebas de 0815 (acceso: rotación de la pimienta). Dos unidades: A (la que se prueba) y B (la
-- vecina). Dos pimientas simuladas: «a» (versión 101, la de antes) y «b» (versión 202, la nueva);
-- el prehash es HMAC(pimienta, persona ‖ ':' ‖ PIN) como lo calcula el servidor.
-- 1. app.prehash_partes: formatos válidos y 22023 para todo lo demás; interna, sin permisos.
-- 2. entrar_con_pin durante una rotación: el PIN guardado con «a» acierta con el par «b,a» y queda
--    guardado con «b» (versión 202); luego basta «b». Un PIN mal puesto no cambia nada. Sin la
--    anterior, un PIN aún de «a» no acierta. El PIN de antes de 0815 (versión 1) se compara con la
--    vigente y solo se le pone la versión.
-- 3. fn_definir_pin, fn_cambiar_pin y fn_olvide_con_passkey guardan con la vigente y su versión;
--    fn_desbloquear_con_pin y fn_desbloquear_piso aceptan el par.
-- 4. Códigos: la huella de la anterior (los 32 bytes de detrás) también sirve; la vigente sola no
--    encuentra un código creado con la anterior. 64 bytes ya no es «formato inválido».
-- 5. La vecina: su gente no entra por el hospital de A ni con el par, y su código no se canjea en A.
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
language sql as $$ select ('00000000-0000-0000-0000-0000000815' || n)::uuid $$;
create or replace function pg_temp.hx(pimienta text, persona uuid, pin text) returns text
language sql as $$ select encode(hmac(persona::text || ':' || pin, 'pimienta-815-' || pimienta, 'sha256'), 'hex') $$;
-- Como lo manda el servidor: sin rotación, «a:101» o «b:202»; en rotación, «b:202,a:101».
create or replace function pg_temp.solo_a(persona uuid, pin text) returns text
language sql as $$ select pg_temp.hx('a', persona, pin) || ':101' $$;
create or replace function pg_temp.solo_b(persona uuid, pin text) returns text
language sql as $$ select pg_temp.hx('b', persona, pin) || ':202' $$;
create or replace function pg_temp.rotando(persona uuid, pin text) returns text
language sql as $$ select pg_temp.hx('b', persona, pin) || ':202,' || pg_temp.hx('a', persona, pin) || ':101' $$;
create or replace function pg_temp.huella(pimienta text, codigo text) returns bytea
language sql as $$ select hmac('codigo:' || codigo, 'pimienta-815-' || pimienta, 'sha256') $$;
create or replace function pg_temp.eq(n text) returns bytea
language sql as $$ select sha256(convert_to('equipo-815-' || n, 'UTF8')) $$;
create or replace function pg_temp.pin(persona uuid) returns privado.pines
language sql security definer set search_path = pg_catalog, public as $$
  select * from privado.pines where personal_id = persona
$$;
create or replace function pg_temp.es(persona uuid, prehash text) returns boolean
language sql security definer set search_path = pg_catalog, extensions, public as $$
  select k.hash = crypt(prehash, k.hash) from privado.pines k where k.personal_id = persona
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- A (a1/b1): c1, c2, c3, c4, c5 residentes. c1 y c2 con PIN de «a» (101); c3 con PIN de «a» de
--   antes de 0815 (versión 1); c4 sin PIN con un código de alta creado con «a»; c5 con PIN de «a»
--   y su teléfono d5 (sesión) para las funciones de la sesión.
-- B (a2/b2): c8 con PIN de «a» (101) y un código de alta creado con «a».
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
  (pg_temp.u('a1'), 'hgz-prueba-815-a'), (pg_temp.u('a2'), 'hgz-prueba-815-b');
insert into auth.users (id, is_anonymous) values (pg_temp.u('d5'), true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Ana Uno'),
  (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Bruno Dos'),
  (pg_temp.u('c3'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Carla Tres'),
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Dora Cuatro'),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Elena Cinco'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Ana Vecina');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select p.id, p.unidad_id, p.servicio_id, 'R1'
    from public.personal p where p.servicio_id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into privado.pines (personal_id, hash, version, pimienta_version)
  select x, crypt(pg_temp.hx('a', x, '135792'), gen_salt('bf', 4)), 2,
         case when x = pg_temp.u('c3') then 1 else 101 end
    from unnest(array[pg_temp.u('c1'), pg_temp.u('c2'), pg_temp.u('c3'), pg_temp.u('c5'), pg_temp.u('c8')]) x;
insert into privado.codigos_acceso (unidad_id, servicio_id, personal_id, tipo, huella, creado_por, vence_en)
values
  (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c4'), 'alta', pg_temp.huella('a', 'ACDEFGHJ'), pg_temp.u('c1'),
   now() + interval '7 days'),
  (pg_temp.u('a2'), pg_temp.u('b2'), pg_temp.u('c8'), 'alta', pg_temp.huella('a', 'KMNPQRTU'), pg_temp.u('c8'),
   now() + interval '7 days');
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c5'), 'pin', pg_temp.eq('tel5'), 'Tel 5', null),
                           pg_temp.u('d5'), true, pg_temp.eq('tel5'))).id;
grant execute on all functions in schema pg_temp to public;

-- ── 1. Partes del prehash ──────────────────────────────────────────────────────
do $$
declare
  h text := repeat('a', 64);
  g text := repeat('b', 64);
  r record;
begin
  assert not has_function_privilege('authenticated', 'app.prehash_partes(text)', 'EXECUTE');
  assert not has_function_privilege('service_role', 'app.prehash_partes(text)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.prehash_partes(text)', 'EXECUTE');
  r := app.prehash_partes(h);
  assert r.vigente = h and r.version = 1 and r.anterior is null and r.version_anterior is null, 'sin versión: 1';
  r := app.prehash_partes(h || ':202');
  assert r.vigente = h and r.version = 202 and r.anterior is null;
  r := app.prehash_partes(h || ':202,' || g || ':101');
  assert r.vigente = h and r.version = 202 and r.anterior = g and r.version_anterior = 101;
  assert pg_temp.error_de(format('select app.prehash_partes(%L)', h || ':1')) = '22023', 'la 1 no se escribe';
  assert pg_temp.error_de(format('select app.prehash_partes(%L)', h || ':32768')) = '22023';
  assert pg_temp.error_de(format('select app.prehash_partes(%L)', h || ':202,' || g || ':202')) = '22023',
    'la anterior es otra';
  assert pg_temp.error_de(format('select app.prehash_partes(%L)', h || ':202,' || g)) = '22023';
  assert pg_temp.error_de(format('select app.prehash_partes(%L)', upper(h))) = '22023';
  assert pg_temp.error_de(format('select app.prehash_partes(%L)', h || ':202,' || g || ':101,' || g || ':303')) = '22023';
  assert pg_temp.error_de('select app.prehash_partes(null)') = '22023';
  assert pg_temp.error_de('select app.prehash_partes(''135792'')') = '22023', 'nunca el PIN en claro';
end $$;

-- ── 2. Entrar con PIN durante y después de la rotación ─────────────────────────
set local role service_role;
do $$
declare
  r record;
begin
  -- Antes de rotar: «a» sola.
  r := app.entrar_con_pin('hgz-prueba-815-a', pg_temp.u('c1'), pg_temp.solo_a(pg_temp.u('c1'), '135792'),
                          pg_temp.eq('n1'), 'x', null);
  assert r.resultado = 'ok' and r.boleto is not null, r::text;
  assert (pg_temp.pin(pg_temp.u('c1'))).pimienta_version = 101;
  -- Rotando: el par. Acierta con la anterior y queda guardado con la nueva.
  r := app.entrar_con_pin('hgz-prueba-815-a', pg_temp.u('c1'), pg_temp.rotando(pg_temp.u('c1'), '135792'),
                          pg_temp.eq('n1'), 'x', null);
  assert r.resultado = 'ok', r::text;
  assert (pg_temp.pin(pg_temp.u('c1'))).pimienta_version = 202;
  assert pg_temp.es(pg_temp.u('c1'), pg_temp.hx('b', pg_temp.u('c1'), '135792')), 'ya es de «b»';
  assert not pg_temp.es(pg_temp.u('c1'), pg_temp.hx('a', pg_temp.u('c1'), '135792'));
  -- Ya rotado, basta «b»; «a» sola ya no.
  r := app.entrar_con_pin('hgz-prueba-815-a', pg_temp.u('c1'), pg_temp.solo_b(pg_temp.u('c1'), '135792'),
                          pg_temp.eq('n1'), 'x', null);
  assert r.resultado = 'ok', r::text;
  -- 0824: su PIN es de «b» y la petición solo trae «a»: no es un fallo, es la configuración.
  r := app.entrar_con_pin('hgz-prueba-815-a', pg_temp.u('c1'), pg_temp.solo_a(pg_temp.u('c1'), '135792'),
                          pg_temp.eq('n1'), 'x', null);
  assert r.resultado = 'configuracion', r::text;

  -- PIN mal puesto durante la rotación: incorrecto, y su PIN sigue con «a».
  r := app.entrar_con_pin('hgz-prueba-815-a', pg_temp.u('c2'), pg_temp.rotando(pg_temp.u('c2'), '000000'),
                          pg_temp.eq('n2'), 'x', null);
  assert r.resultado = 'incorrecto', r::text;
  assert (pg_temp.pin(pg_temp.u('c2'))).pimienta_version = 101;
  -- Sin la anterior (se retiró antes de tiempo): su PIN de «a» no se puede comprobar; 0824: no
  -- cuenta como fallo (responde 'configuracion').
  r := app.entrar_con_pin('hgz-prueba-815-a', pg_temp.u('c2'), pg_temp.solo_b(pg_temp.u('c2'), '135792'),
                          pg_temp.eq('n2'), 'x', null);
  assert r.resultado = 'configuracion', r::text;
  assert (pg_temp.pin(pg_temp.u('c2'))).pimienta_version = 101;

  -- PIN de antes de 0815 (versión 1): es de la vigente; acierta y solo se le pone la versión.
  r := app.entrar_con_pin('hgz-prueba-815-a', pg_temp.u('c3'), pg_temp.solo_a(pg_temp.u('c3'), '135792'),
                          pg_temp.eq('n3'), 'x', null);
  assert r.resultado = 'ok', r::text;
  assert (pg_temp.pin(pg_temp.u('c3'))).pimienta_version = 101;
  assert pg_temp.es(pg_temp.u('c3'), pg_temp.hx('a', pg_temp.u('c3'), '135792'));

  -- Formatos: el viejo sin versión sigue; uno roto, 22023.
  r := app.entrar_con_pin('hgz-prueba-815-a', pg_temp.u('c3'), pg_temp.hx('a', pg_temp.u('c3'), '135792'),
                          pg_temp.eq('n3'), 'x', null);
  assert r.resultado = 'ok', 'sin versión: la vigente';
  assert pg_temp.error_de(format('select app.entrar_con_pin(%L, %L, %L, %L, null, null)', 'hgz-prueba-815-a',
    pg_temp.u('c3'), pg_temp.hx('a', pg_temp.u('c3'), '135792') || ':1', pg_temp.eq('n3'))) = '22023';

  -- La vecina: por el hospital de A no entra ni con el par; por el suyo sí.
  r := app.entrar_con_pin('hgz-prueba-815-a', pg_temp.u('c8'), pg_temp.rotando(pg_temp.u('c8'), '135792'),
                          pg_temp.eq('n8'), 'x', null);
  assert r.resultado = 'incorrecto' and r.boleto is null, r::text;
  assert (pg_temp.pin(pg_temp.u('c8'))).pimienta_version = 101, 'no se toca';
  r := app.entrar_con_pin('hgz-prueba-815-b', pg_temp.u('c8'), pg_temp.rotando(pg_temp.u('c8'), '135792'),
                          pg_temp.eq('n8'), 'x', null);
  assert r.resultado = 'ok', r::text;
  assert (pg_temp.pin(pg_temp.u('c8'))).pimienta_version = 202;
end $$;

-- ── 4. Códigos ─────────────────────────────────────────────────────────────────
do $$
declare
  r record;
begin
  -- Creado con «a»: la huella de «b» sola no lo encuentra; «b ‖ a», sí.
  r := app.revisar_codigo('hgz-prueba-815-a', pg_temp.u('c4'), pg_temp.huella('b', 'ACDEFGHJ'), pg_temp.eq('k1'));
  assert r.resultado = 'incorrecto', r::text;
  r := app.revisar_codigo('hgz-prueba-815-a', pg_temp.u('c4'),
                          pg_temp.huella('b', 'ACDEFGHJ') || pg_temp.huella('a', 'ACDEFGHJ'), pg_temp.eq('k1'));
  assert r.resultado = 'ok' and r.nombre = 'Dora Cuatro', r::text;
  r := app.revisar_codigo('hgz-prueba-815-a', pg_temp.u('c4'), pg_temp.huella('a', 'ACDEFGHJ'), pg_temp.eq('k1'));
  assert r.resultado = 'ok', 'la de 32 bytes sigue';
  assert pg_temp.error_de(format('select app.revisar_codigo(%L, %L, %L, %L)', 'hgz-prueba-815-a', pg_temp.u('c4'),
    pg_temp.huella('a', 'ACDEFGHJ') || '\x00'::bytea, pg_temp.eq('k1'))) = '22023';
  -- El de la vecina no se canjea en A, ni con el par.
  r := app.canjear_codigo('hgz-prueba-815-a', pg_temp.u('c8'),
                          pg_temp.huella('b', 'KMNPQRTU') || pg_temp.huella('a', 'KMNPQRTU'),
                          pg_temp.eq('k8'), 'x', null);
  assert r.resultado = 'incorrecto' and r.boleto is null, r::text;
  r := app.canjear_codigo('hgz-prueba-815-a', pg_temp.u('c4'),
                          pg_temp.huella('b', 'ACDEFGHJ') || pg_temp.huella('a', 'ACDEFGHJ'),
                          pg_temp.eq('k1'), 'x', null);
  assert r.resultado = 'ok' and r.persona = pg_temp.u('c4') and r.boleto is not null, r::text;
end $$;
reset role;

-- ── 3. Funciones de la sesión: guardan con la vigente ──────────────────────────
set local role authenticated;
select pg_temp.como(pg_temp.u('d5'));
do $$
declare
  r record;
begin
  -- Desbloquear su teléfono con el par: acierta con «a» y queda con «b».
  r := app.fn_desbloquear_con_pin(pg_temp.rotando(pg_temp.u('c5'), '135792'));
  assert r.resultado = 'ok', r::text;
  assert (pg_temp.pin(pg_temp.u('c5'))).pimienta_version = 202;
  -- Cambiar su PIN: el actual con el par, el nuevo con «b».
  r := app.fn_cambiar_pin(pg_temp.rotando(pg_temp.u('c5'), '135792'), pg_temp.rotando(pg_temp.u('c5'), '582047'));
  assert r.resultado = 'ok', r::text;
  assert (pg_temp.pin(pg_temp.u('c5'))).pimienta_version = 202;
  assert pg_temp.es(pg_temp.u('c5'), pg_temp.hx('b', pg_temp.u('c5'), '582047')), 'el nuevo, con la vigente';
  -- Definir: con la vigente y su versión; formato roto, 22023.
  perform app.fn_definir_pin(pg_temp.solo_b(pg_temp.u('c5'), '719305'));
  assert (pg_temp.pin(pg_temp.u('c5'))).pimienta_version = 202;
  assert pg_temp.es(pg_temp.u('c5'), pg_temp.hx('b', pg_temp.u('c5'), '719305'));
  assert pg_temp.error_de(format('select app.fn_definir_pin(%L)', pg_temp.hx('b', pg_temp.u('c5'), '719305') || ':0')) = '22023';
  assert pg_temp.error_de(format('select app.fn_olvide_con_passkey(%L)', 'nada')) = '22023';
  -- Sin la autorización de la huella, el olvido no guarda nada (y no cambia la versión).
  assert pg_temp.error_de(format('select app.fn_olvide_con_passkey(%L)', pg_temp.solo_b(pg_temp.u('c5'), '111111'))) = '42501';
  assert pg_temp.es(pg_temp.u('c5'), pg_temp.hx('b', pg_temp.u('c5'), '719305'));
end $$;
reset role;
-- Olvido con huella (autorización vigente de 0804): guarda con la vigente.
update privado.actividad_sesiones set olvido_pin_hasta = now() + interval '5 minutes'
 where sesion_id = pg_temp.u('d5');
set local role authenticated;
do $$
begin
  perform app.fn_olvide_con_passkey(pg_temp.solo_b(pg_temp.u('c5'), '640213'));
  assert (pg_temp.pin(pg_temp.u('c5'))).pimienta_version = 202;
  assert pg_temp.es(pg_temp.u('c5'), pg_temp.hx('b', pg_temp.u('c5'), '640213'));
end $$;
reset role;

rollback;
