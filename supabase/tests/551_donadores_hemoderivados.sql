-- Pruebas de 0551: donadores con la solicitud de hemoderivados.
--   · «Donadores de sangre» es un pendiente de solicitud: su hoja es la de transfusión; imprimirla
--     cumple el primer tiempo y queda «Confirmar donadores» hasta cerrarse.
--   · Sin duplicar: con la hoja de «Transfundir» ya impresa, los donadores nacen en su segundo tiempo
--     con esa hoja; si se imprime la de «Transfundir» después, los donadores que esperaban la
--     comparten; deshacer esa impresión deshace lo compartido. Al revés no.
-- Dos unidades: la vecina no ve ni toca nada. Sin hora fija.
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
create or replace function pg_temp.ingresar(nombre text, nss text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1990OR',
    p_diagnostico_texto => 'Fractura de prueba') ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.sol(pendiente uuid) returns public.pendiente_solicitudes
language sql as $$
  select * from public.pendiente_solicitudes s where s.pendiente_id = pendiente and s.deshecha_en is null
$$;
create or replace function pg_temp.hoja(e uuid, p uuid) returns public.formatos_emitidos
language sql as $$
  select app.fn_emitir_formato(e, 'transfusion', '{"producto": "concentrado", "prioridad": "ordinaria", "paquetes": 2}',
                               p, gen_random_uuid(), false)
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000551a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000551a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000551b1', '00000000-0000-0000-0000-0000000551a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000551b2', '00000000-0000-0000-0000-0000000551a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 10, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000000551b%';
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000551d' || n)::uuid, true from unnest(array[1, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000551c1', '00000000-0000-0000-0000-0000000551a1', '00000000-0000-0000-0000-0000000551b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000551c9', '00000000-0000-0000-0000-0000000551a2', '00000000-0000-0000-0000-0000000551b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000551c%';
create temp table tok as select app.crear_enlace('00000000-0000-0000-0000-0000000551b1', 'personal') as a,
                                app.crear_enlace('00000000-0000-0000-0000-0000000551b2', 'personal') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000551d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000551d9', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

-- ── 0. Estructura ──────────────────────────────────────────────────────────────
do $$
begin
  assert app.pendiente_de_solicitud('donadores') and app.formatos_de_pendiente('donadores') = '{transfusion}';
  assert not has_function_privilege('authenticated', 'app.hoja_transfusion_vigente(uuid, uuid)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.donadores_con_hoja(public.pendiente_solicitudes, uuid)', 'EXECUTE');
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000551d9');
select app.declarar_personal('00000000-0000-0000-0000-0000000551c9');
select pg_temp.como('00000000-0000-0000-0000-0000000551d1');
select app.declarar_personal('00000000-0000-0000-0000-0000000551c1');

-- ── 1. Donadores solos: imprimir la solicitud → «Confirmar donadores» → cerrar ───
do $$
declare
  e uuid := pg_temp.guardar('e', pg_temp.ingresar('Donadores A', '5510000001'));
  d public.pendientes; h public.formatos_emitidos; r jsonb;
begin
  d := app.fn_crear_pendiente(e, 'donadores');
  assert (pg_temp.sol(d.id)).id is null, 'Nace en su primer tiempo';
  h := pg_temp.hoja(e, d.id);
  assert (pg_temp.sol(d.id)).id is null, 'Emitida pero sin salir: sigue en «pedir»';
  r := app.fn_marcar_solicitud_impresa(h.id, gen_random_uuid());
  assert (pg_temp.sol(d.id)).formato_emitido_id = h.id and (pg_temp.sol(d.id)).folio = h.folio, r::text;
  -- «Ya están los donadores»: se cierra con su nota.
  perform app.fn_resolver_pendiente(d.id, 'Ya están los donadores');
  assert (select estado = 'resuelto' from public.pendientes where id = d.id);
end $$;

-- ── 2. Con la hoja de «Transfundir» ya impresa: nace en su segundo tiempo ─────────
do $$
declare
  e uuid := pg_temp.k('e');
  t public.pendientes; d public.pendientes; h public.formatos_emitidos; n integer;
begin
  t := app.fn_crear_pendiente(e, 'transfundir');
  perform pg_temp.guardar('t', t.id);
  h := pg_temp.hoja(e, t.id);
  perform pg_temp.guardar('h_t', h.id);
  perform app.fn_marcar_solicitud_impresa(h.id, gen_random_uuid());
  n := (select count(*) from public.formatos_emitidos where estancia_id = e);
  d := app.fn_crear_pendiente(e, 'donadores');
  perform pg_temp.guardar('d2', d.id);
  assert (pg_temp.sol(d.id)).formato_emitido_id = h.id and (pg_temp.sol(d.id)).folio = h.folio
     and (pg_temp.sol(d.id)).modo = 'impresa' and (pg_temp.sol(d.id)).registrada_por = '00000000-0000-0000-0000-0000000551c1',
    (pg_temp.sol(d.id))::text;
  -- Ninguna hoja nueva.
  assert (select count(*) from public.formatos_emitidos where estancia_id = e) = n;
  -- Al revés no: «Transfundir» nuevo (otro paciente con donadores ya impresos) lleva su hoja.
end $$;

-- ── 3. Deshacer la impresión de «Transfundir» deshace lo compartido ─────────────
do $$
declare e uuid := pg_temp.k('e');
begin
  perform app.fn_deshacer_pendiente(pg_temp.k('t'));
  assert (pg_temp.sol(pg_temp.k('t'))).id is null;
  assert (pg_temp.sol(pg_temp.k('d2'))).id is null, 'Lo compartido también regresa a «pedir»';
  -- Se vuelve a imprimir la de «Transfundir»: los donadores que esperaban la comparten.
  perform app.fn_marcar_solicitud_impresa(pg_temp.k('h_t'), gen_random_uuid());
  assert (pg_temp.sol(pg_temp.k('d2'))).formato_emitido_id = pg_temp.k('h_t');
  -- Deshacer lo de los donadores no toca «Transfundir».
  perform app.fn_deshacer_pendiente(pg_temp.k('d2'));
  assert (pg_temp.sol(pg_temp.k('d2'))).id is null and (pg_temp.sol(pg_temp.k('t'))).id is not null;
end $$;

-- ── 4. Donadores impresos primero; «Transfundir» después lleva su propia hoja ────
do $$
declare
  e uuid := pg_temp.guardar('e2', pg_temp.ingresar('Donadores B', '5510000002'));
  d public.pendientes; t public.pendientes; h public.formatos_emitidos;
begin
  d := app.fn_crear_pendiente(e, 'donadores');
  h := pg_temp.hoja(e, d.id);
  perform app.fn_marcar_solicitud_impresa(h.id, gen_random_uuid());
  t := app.fn_crear_pendiente(e, 'transfundir');
  assert (pg_temp.sol(t.id)).id is null, '«Transfundir» pide su propia hoja';
  -- Y si «Transfundir» se cerró, una hoja suya ya no cuenta para donadores nuevos.
end $$;

-- ── 5. La vecina no ve ni toca nada ──────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000551d9');
do $$
declare b uuid; d public.pendientes;
begin
  assert not exists (select from public.pendiente_solicitudes);
  assert pg_temp.error_de(format('select app.fn_marcar_solicitud_impresa(%L)', pg_temp.k('h_t'))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_deshacer_pendiente(%L)', pg_temp.k('t'))) like 'P0002:%';
  -- Su propio paciente con donadores: no hereda nada de la unidad A.
  b := pg_temp.ingresar('Vecina', '5510000009');
  d := app.fn_crear_pendiente(b, 'donadores');
  assert (pg_temp.sol(d.id)).id is null;
end $$;

rollback;
