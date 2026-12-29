-- Pruebas de 0643 (r2, regresión tras r1): la VPA cerrada sin capturar no renace al hacer otra cosa.
--  1. Piso al día (todo lo que dejó el ingreso cerrado «No aplica»): cerrar un trámite no hace nacer
--     ninguna VPA; el servicio queda sin pendientes abiertos («al corriente»).
--  2. VPA resuelta con «Ya está» (sin resultado; desde 0670 solo como dato viejo): sigue siendo UNA (sin renglón nuevo); el juez dice
--     «Falta VPA» y el paciente no queda listo; al capturarla queda listo (un solo juez).
--  3. Lo que el jefe no cambió: grave y VPA «no apto» detienen; una analítica fuera de rango avisa.
--  4. app.protocolo_vpa_abierta (datos viejos) solo da VPA a quien nunca tuvo una.
-- Dos unidades: la vecina no ve ni toca nada. Sin hora fija (todo relativo a now()).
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
create or replace function pg_temp.ingresar(nombre text, nss text, grave boolean default false) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura de prueba',
    p_ingreso_en => now() - interval '1 day', p_comorbilidades => '{}', p_sin_alergias_conocidas => true,
    p_anticoagulante => false, p_requiere_protocolo => true,
    p_grave => grave, p_grave_motivo => case when grave then 'Choque' end) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.abierto(est uuid, t public.tipo_pendiente) returns uuid
language sql as $$
  select id from public.pendientes where estancia_id = est and tipo = t and estado = 'abierto'
   order by nacio_en, creado_en, id limit 1
$$;
create or replace function pg_temp.vpas(est uuid) returns integer
language sql as $$ select count(*)::integer from public.pendientes where estancia_id = est and tipo = 'vpa' $$;
-- Laboratorios, ECG y Rx (sin VPA): el resto del protocolo completo.
create or replace function pg_temp.completar_sin_vpa(est uuid, plt integer default 250000) returns void
language plpgsql as $$
begin
  perform app.fn_capturar_laboratorios(est, 13, 12, plt, 100, null, now() - interval '1 hour', 'prequirurgico', null,
                                       gen_random_uuid());
  perform app.fn_resolver_pendiente(p.id, 'Ya está') from public.pendientes p
   where p.estancia_id = est and p.estado = 'abierto' and p.tipo in ('ecg', 'rx_torax', 'rx_lesion');
end $$;
create or replace function pg_temp.claves(est uuid) returns text[]
language sql as $$
  select array(select m ->> 'clave'
                 from public.estancias e,
                      jsonb_array_elements(app.protocolo_juicio(e, app.semaforo_prequirurgico(e)) -> 'motivos') m
                where e.id = est)
$$;
create or replace function pg_temp.estado(est uuid) returns text
language sql as $$ select estado::text from public.estancias where id = est $$;

-- ── Datos: dos unidades ────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000643a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000643a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000643b1', '00000000-0000-0000-0000-0000000643a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000643b2', '00000000-0000-0000-0000-0000000643a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 40, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000000643b%';
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000643d' || n)::uuid, true from unnest(array[1, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000643c1', '00000000-0000-0000-0000-0000000643a1', '00000000-0000-0000-0000-0000000643b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000643c9', '00000000-0000-0000-0000-0000000643a2', '00000000-0000-0000-0000-0000000643b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000643c%';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000643b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000643b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000643d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000643d9', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

do $$
begin
  -- recalcular_estado ya no hace nacer VPA.
  assert position('protocolo_vpa_abierta' in pg_get_functiondef('app.recalcular_estado(uuid)'::regprocedure)) = 0;
  assert not has_function_privilege('authenticated', 'app.protocolo_vpa_abierta(uuid)', 'EXECUTE');
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000643d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000643c9');
select pg_temp.como('00000000-0000-0000-0000-0000000643d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000643c1');

-- ── 1. Piso al día: cerrar otra cosa no hace nacer VPA ──────────────────────────
do $$
declare
  c text;
  p uuid;
begin
  foreach c in array array['301', '302', '310'] loop
    perform pg_temp.guardar('piso' || c, pg_temp.ingresar('Piso ' || c, '64300003' || right(c, 2)));
  end loop;
  -- Lo que dejó el ingreso se cierra «No aplica» (el piso arranca limpio).
  for p in select x.id from public.pendientes x where x.servicio_id = '00000000-0000-0000-0000-0000000643b1'
                                                and x.estado = 'abierto' loop
    perform app.fn_decidir_pendiente(p, 'no_aplica', 'Piso de prueba');
  end loop;
  assert not exists (select from public.pendientes x where x.servicio_id = '00000000-0000-0000-0000-0000000643b1'
                                                     and x.estado = 'abierto');
  -- Un trámite por cama; se hace cada uno (cada cierre recalcula el estado).
  foreach c in array array['301', '302', '310'] loop
    p := (app.fn_crear_pendiente(pg_temp.k('piso' || c), 'solicitar_ambulancia')).id;
    perform app.fn_resolver_pendiente(p, 'Hecho');
  end loop;
  -- Al corriente: nada abierto en el servicio, ni una VPA renacida.
  assert not exists (select from public.pendientes x where x.servicio_id = '00000000-0000-0000-0000-0000000643b1'
                                                     and x.estado = 'abierto'),
    (select string_agg(x.tipo::text, ', ') from public.pendientes x
      where x.servicio_id = '00000000-0000-0000-0000-0000000643b1' and x.estado = 'abierto');
  foreach c in array array['301', '302', '310'] loop
    assert pg_temp.vpas(pg_temp.k('piso' || c)) = 1, c;
    -- Sigue sin estar listo (le falta de verdad): el juez lo dice, sin pendiente nuevo.
    assert 'falta_vpa' = any (pg_temp.claves(pg_temp.k('piso' || c))), c;
    assert pg_temp.estado(pg_temp.k('piso' || c)) = 'recien_ingresado', c;
  end loop;
end $$;

-- ── 2. VPA resuelta con «Ya está», sin resultado ─────────────────────────────────
-- Desde 0670 (g1) «Ya está» ya no cierra la VPA; la cerrada así ANTES (datos viejos) se simula sin
-- el disparador, como quedó en staging.
do $$
declare
  e uuid := pg_temp.guardar('ya', pg_temp.ingresar('Ya esta', '6430000011'));
begin
  perform pg_temp.completar_sin_vpa(e);
  assert pg_temp.error_de(format($q$select app.fn_resolver_pendiente(%L, 'Ya está')$q$, pg_temp.abierto(e, 'vpa')))
    like 'P0001:%';
end $$;
reset role;
alter table public.pendientes disable trigger valoracion_pide_resultado;
set local role authenticated;
select app.fn_resolver_pendiente(pg_temp.abierto(pg_temp.k('ya'), 'vpa'), 'Ya está') is not null as cerrada_antes;
reset role;
alter table public.pendientes enable trigger valoracion_pide_resultado;
set local role authenticated;
do $$
declare
  e uuid := pg_temp.k('ya');
begin
  -- Otro evento cualquiera (un trámite que se hace) tampoco la hace renacer.
  perform app.fn_resolver_pendiente((app.fn_crear_pendiente(e, 'solicitar_ambulancia')).id, 'Hecho');
  assert pg_temp.vpas(e) = 1 and pg_temp.abierto(e, 'vpa') is null, pg_temp.vpas(e)::text;
  assert pg_temp.claves(e) = array['falta_vpa'], pg_temp.claves(e)::text;
  assert pg_temp.estado(e) = 'recien_ingresado';
  -- Se captura (como en «Completar protocolo», sin pendiente abierto): listo, sin nada nuevo.
  perform app.fn_capturar_valoracion(e, 'vpa', 'apto', app.fecha_merida(now()), null, null, gen_random_uuid(), null);
  assert pg_temp.claves(e) = '{}', pg_temp.claves(e)::text;
  assert pg_temp.estado(e) = 'listo_para_programar';
  assert pg_temp.vpas(e) = 1;
end $$;

-- ── 3. Lo que el jefe no cambió ──────────────────────────────────────────────────
do $$
declare
  g uuid := pg_temp.guardar('grave', pg_temp.ingresar('Grave', '6430000021', grave => true));
  n uuid := pg_temp.guardar('noapto', pg_temp.ingresar('No apto', '6430000022'));
  a uuid := pg_temp.guardar('aviso', pg_temp.ingresar('Aviso', '6430000023'));
begin
  perform pg_temp.completar_sin_vpa(g);
  perform app.fn_capturar_valoracion(g, 'vpa', 'apto', app.fecha_merida(now()), null, null, gen_random_uuid(), null);
  assert pg_temp.claves(g) = array['grave'] and pg_temp.estado(g) = 'recien_ingresado', pg_temp.claves(g)::text;
  perform pg_temp.completar_sin_vpa(n);
  perform app.fn_capturar_valoracion(n, 'vpa', 'no_apto', app.fecha_merida(now()), null, 'Nota de prueba',
                                     gen_random_uuid(), null);
  assert 'vpa_no_apto' = any (pg_temp.claves(n)) and pg_temp.estado(n) = 'recien_ingresado', pg_temp.claves(n)::text;
  -- Plaquetas bajas presentes: aviso, no bloquea.
  perform pg_temp.completar_sin_vpa(a, plt => 120000);
  perform app.fn_capturar_valoracion(a, 'vpa', 'apto', app.fecha_merida(now()), null, null, gen_random_uuid(), null);
  assert pg_temp.claves(a) = '{}' and pg_temp.estado(a) = 'listo_para_programar', pg_temp.claves(a)::text;
  assert pg_temp.vpas(g) = 1 and pg_temp.vpas(n) = 1 and pg_temp.vpas(a) = 1;
end $$;

-- ── 4. Datos viejos: solo quien nunca tuvo VPA ──────────────────────────────────
reset role;
do $$
declare
  e uuid := pg_temp.guardar('viejo', pg_temp.ingresar('Viejo', '6430000031'));
begin
  set local session_replication_role = replica;
  delete from public.valoracion_pelotas where madre_id in (select id from public.pendientes where estancia_id = e and tipo = 'vpa');
  delete from public.pendientes where estancia_id = e and tipo = 'vpa';
  set local session_replication_role = origin;
  -- Recalcular ya no la crea; la reparación de datos viejos sí, una vez, en su servicio.
  perform app.recalcular_estado(e);
  assert pg_temp.vpas(e) = 0;
  assert app.vpa_faltante_del_protocolo('00000000-0000-0000-0000-0000000643b2') = 0;
  assert app.vpa_faltante_del_protocolo('00000000-0000-0000-0000-0000000643b1') = 1;
  assert pg_temp.vpas(e) = 1;
  -- La pedida y cerrada (piso 301, «No aplica»; «Ya está») no se repone.
  assert app.vpa_faltante_del_protocolo('00000000-0000-0000-0000-0000000643b1') = 0;
  assert not app.protocolo_vpa_abierta(pg_temp.k('piso301'));
  assert pg_temp.vpas(pg_temp.k('piso301')) = 1;
end $$;

-- ── La unidad vecina no ve ni toca nada ────────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000643d9');
do $$
declare
  b uuid;
  p uuid;
begin
  assert not exists (select from public.pendientes where estancia_id in (pg_temp.k('piso301'), pg_temp.k('ya')));
  assert not exists (select from public.estancias where id = pg_temp.k('ya'));
  assert pg_temp.error_de(format($q$select app.fn_capturar_valoracion(%L, 'vpa', 'apto')$q$, pg_temp.k('piso301')))
    like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_crear_pendiente(%L, 'solicitar_ambulancia')$q$, pg_temp.k('piso302')))
    like 'P0002:%';
  -- En la suya rige lo mismo: su VPA «No aplica» tampoco renace.
  b := pg_temp.guardar('vecino', pg_temp.ingresar('Vecino', '6430000099'));
  perform app.fn_decidir_pendiente(pg_temp.abierto(b, 'vpa'), 'no_aplica', 'Prueba');
  p := (app.fn_crear_pendiente(b, 'solicitar_ambulancia')).id;
  perform app.fn_resolver_pendiente(p, 'Hecho');
  assert pg_temp.abierto(b, 'vpa') is null;
end $$;
reset role;
do $$
begin
  assert pg_temp.vpas(pg_temp.k('vecino')) = 1;
  -- Nada de A lo cerró B.
  assert (select count(*) from public.pendientes p
           where p.servicio_id = '00000000-0000-0000-0000-0000000643b1'
             and p.cerrado_por = '00000000-0000-0000-0000-0000000643c9') = 0;
  -- VPA abiertas en A: solo la del «no apto» (sigue viva, 0465) y la que se dio al viejo.
  assert (select array_agg(k.nombre order by k.nombre) from public.pendientes p join k on k.id = p.estancia_id
           where p.servicio_id = '00000000-0000-0000-0000-0000000643b1' and p.estado = 'abierto'
             and p.tipo = 'vpa') = array['noapto', 'viejo'];
end $$;

rollback;
