-- Pruebas de 0540: la solicitud cuenta como impresa cuando la hoja salió. La app emite la hoja con
-- folio SIN cumplir el primer tiempo (p_marcar_solicitud = false) y lo cumple después con
-- app.fn_marcar_solicitud_impresa (compartida o diálogo de impresión abierto). Lo de antes (cinco parámetros) sigue
-- igual. Idempotente; los médicos de base también marcan (1000); solo la hoja original de su pendiente; «Deshacer»
-- regresa a «pedir»; la unidad vecina no ve ni toca nada. Sin hora fija.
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
create or replace function pg_temp.ingresar(nombre text, nss text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1990OR',
    p_diagnostico_texto => 'Fractura de prueba') ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.p(id uuid) returns public.pendientes
language sql as $$ select * from public.pendientes x where x.id = p.id $$;
create or replace function pg_temp.sol(pendiente uuid) returns public.pendiente_solicitudes
language sql as $$
  select * from public.pendiente_solicitudes s where s.pendiente_id = pendiente and s.deshecha_en is null
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- Unidad A (…a1/b1): Res Uno (c1/d1), Dra. Base (médico de base, c3/d3). Unidad B (…a2/b2): Res
-- Vecino (c9/d9).
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000540a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000540a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000540b1', '00000000-0000-0000-0000-0000000540a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000540b2', '00000000-0000-0000-0000-0000000540a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 10, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000000540b%';
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000540d' || n)::uuid, true from unnest(array[1, 3, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000540c1', '00000000-0000-0000-0000-0000000540a1', '00000000-0000-0000-0000-0000000540b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000540c3', '00000000-0000-0000-0000-0000000540a1', '00000000-0000-0000-0000-0000000540b1', 'medico_base', 'Dra. Base Prueba'),
  ('00000000-0000-0000-0000-0000000540c9', '00000000-0000-0000-0000-0000000540a2', '00000000-0000-0000-0000-0000000540b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000540c%' and p.tipo = 'residente';
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
select p.id, p.unidad_id, p.servicio_id, '9985050' || right(p.id::text, 1), null, null from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000540c%' and p.tipo = 'medico_base';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000540b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000540b2') as b;
select (app.canjear_enlace((select a from tok), ('00000000-0000-0000-0000-0000000540d' || n)::uuid, null, null)).id
  from unnest(array[1, 3]) n;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000540d9', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

-- ── 0. Privilegios ─────────────────────────────────────────────────────────────
do $$
begin
  assert has_function_privilege('authenticated', 'app.fn_marcar_solicitud_impresa(uuid, uuid)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_marcar_solicitud_impresa(uuid, uuid)', 'EXECUTE');
  assert not has_function_privilege('service_role', 'app.fn_marcar_solicitud_impresa(uuid, uuid)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fn_emitir_formato(uuid, text, jsonb, uuid, uuid, boolean)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_emitir_formato(uuid, text, jsonb, uuid, uuid, boolean)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.formato_de_primer_tiempo(public.pendientes)', 'EXECUTE');
  -- Una sola versión de la emisión (la de cinco parámetros se reemplazó).
  assert (select count(*) from pg_proc where proname = 'fn_emitir_formato'
           and pronamespace = 'app'::regnamespace) = 1;
  assert (select prosecdef from pg_proc where oid = 'app.fn_marcar_solicitud_impresa(uuid, uuid)'::regprocedure);
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000540d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000540c9');
select pg_temp.como('00000000-0000-0000-0000-0000000540d3');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000540c3');
select pg_temp.como('00000000-0000-0000-0000-0000000540d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000540c1');

-- ── 1. Emitir sin marcar; marcar cuando salió ───────────────────────────────────
do $$
declare
  e uuid := pg_temp.guardar('e', pg_temp.ingresar('Impresa A', '5050000001'));
  p public.pendientes;
  clave uuid := gen_random_uuid();
  h public.formatos_emitidos;
  r jsonb;
  c uuid := gen_random_uuid();
begin
  p := app.fn_crear_pendiente(e, 'rx_control');
  perform pg_temp.guardar('rx', p.id);
  h := app.fn_emitir_formato(e, 'estudios', '{"rayos": {"regiones": ["huesos"], "proyecciones": ["AP"]}}',
                             p.id, clave, false);
  perform pg_temp.guardar('h', h.id);
  assert h.folio is not null and h.pendiente_id = p.id;
  assert pg_temp.sol(p.id) is null or (pg_temp.sol(p.id)).id is null, 'emitida pero sin salir: sigue en «pedir»';
  -- El reintento con la misma clave es la misma hoja (y tampoco marca).
  assert (app.fn_emitir_formato(e, 'estudios', '{"rayos": {"regiones": ["huesos"]}}', p.id, clave, false)).id = h.id;
  assert (pg_temp.sol(p.id)).id is null;
  -- Salió: cumple el primer tiempo con ESA hoja y su folio.
  r := app.fn_marcar_solicitud_impresa(h.id, c);
  assert r #>> '{solicitud,modo}' = 'impresa' and (r #>> '{solicitud,formato_emitido_id}')::uuid = h.id
     and (r #>> '{solicitud,folio}')::int = h.folio and not (r ->> 'repetida')::boolean, r::text;
  assert (pg_temp.sol(p.id)).registrada_por = '00000000-0000-0000-0000-0000000540c1';
  -- El mismo toque otra vez: lo mismo; otro toque: la vigente (una sola).
  assert (app.fn_marcar_solicitud_impresa(h.id, c) ->> 'repetida')::boolean;
  assert app.fn_marcar_solicitud_impresa(h.id) #>> '{solicitud,id}' = r #>> '{solicitud,id}';
  assert (select count(*) from public.pendiente_solicitudes x where x.pendiente_id = p.id) = 1;
  -- «Deshacer» regresa a «pedir»; si después sale, vuelve a marcarse.
  perform app.fn_deshacer_pendiente(p.id);
  assert (pg_temp.sol(p.id)).id is null;
  assert app.fn_marcar_solicitud_impresa(h.id, gen_random_uuid()) #>> '{solicitud,modo}' = 'impresa';
  -- Lo de antes (sin el último parámetro) emite y marca en el mismo paso.
  p := app.fn_crear_pendiente(e, 'transfundir');
  h := app.fn_emitir_formato(e, 'transfusion', '{"producto": "concentrado", "paquetes": 2}', p.id, gen_random_uuid());
  assert (pg_temp.sol(p.id)).formato_emitido_id = h.id;
end $$;

-- ── 2. Lo que no se marca ──────────────────────────────────────────────────────
do $$
declare
  e uuid := pg_temp.k('e');
  sin_pendiente public.formatos_emitidos;
  re public.formatos_emitidos;
  p public.pendientes;
  otra public.formatos_emitidos;
begin
  -- Hoja sin pendiente (Formatos de la ficha) y reimpresión: no son la solicitud de un pendiente.
  sin_pendiente := app.fn_emitir_formato(e, 'servicios', '{"para": "Cardiología"}', null, gen_random_uuid(), false);
  assert pg_temp.error_de(format('select app.fn_marcar_solicitud_impresa(%L)', sin_pendiente.id)) like '22023:%';
  re := app.fn_reimprimir_formato(pg_temp.k('h'), gen_random_uuid());
  assert pg_temp.error_de(format('select app.fn_marcar_solicitud_impresa(%L)', re.id)) like '22023:%';
  assert pg_temp.error_de(format('select app.fn_marcar_solicitud_impresa(%L)', gen_random_uuid())) like 'P0002:%';
  -- Una hoja de su pendiente que no es la del primer tiempo (estudio de gabinete: la 4-30-200 sí;
  -- la 4-30-8 no).
  p := app.fn_crear_pendiente(e, 'estudio_gabinete', 'Ultrasonido Doppler');
  otra := app.fn_emitir_formato(e, 'referencia', '{"motivo": 1}', p.id, gen_random_uuid(), false);
  assert pg_temp.error_de(format('select app.fn_marcar_solicitud_impresa(%L)', otra.id)) like '22023:%';
  -- Pendiente ya cerrado.
  p := app.fn_crear_pendiente(e, 'rx_lesion');
  otra := app.fn_emitir_formato(e, 'estudios', '{"rayos": {"regiones": ["huesos"]}}', p.id, gen_random_uuid(), false);
  perform pg_temp.guardar('cerrada', otra.id);
  perform app.fn_decidir_pendiente(p.id, 'no_aplica', 'Ya no aplica');
  assert pg_temp.error_de(format('select app.fn_marcar_solicitud_impresa(%L)', otra.id)) like 'P0001:%';
  -- Una hoja nueva sin marcar para las pruebas de quién.
  p := app.fn_crear_pendiente(e, 'rx_torax');
  perform pg_temp.guardar('torax', p.id);
  perform pg_temp.guardar('h_torax', (app.fn_emitir_formato(e, 'estudios', '{"rayos": {"regiones": ["torax"]}}',
                                                          p.id, gen_random_uuid(), false)).id);
  assert (pg_temp.sol(p.id)).id is null;
end $$;

-- ── 3. Quién: el médico de base también (1000); la unidad vecina ni ve ni toca ─────
select pg_temp.como('00000000-0000-0000-0000-0000000540d3');
do $$
declare r text;
begin
  -- La marca; se deshace aquí mismo para que lo que sigue no cambie.
  begin
    perform app.fn_marcar_solicitud_impresa(pg_temp.k('h_torax'));
    raise exception using errcode = 'P0099', message = 'marcó';
  exception when sqlstate 'P0099' then
    r := 'marcó';
  end;
  assert r = 'marcó';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000540d9');
do $$
begin
  assert pg_temp.error_de(format('select app.fn_marcar_solicitud_impresa(%L)', pg_temp.k('h_torax'))) like 'P0002:%';
  assert not exists (select from public.formatos_emitidos where id = pg_temp.k('h_torax'));
  assert not exists (select from public.pendiente_solicitudes where pendiente_id = pg_temp.k('rx'));
  -- Tampoco emite ligado a un pendiente ajeno.
  assert pg_temp.error_de(format($q$select app.fn_emitir_formato(%L, 'estudios', '{"rayos": {"regiones": ["huesos"]}}', %L, %L, false)$q$,
                                 pg_temp.k('e'), pg_temp.k('torax'), gen_random_uuid())) like 'P0002:%';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000540d1');
do $$
begin
  assert (pg_temp.sol(pg_temp.k('torax'))).id is null, 'nadie de fuera lo marcó';
end $$;

rollback;
