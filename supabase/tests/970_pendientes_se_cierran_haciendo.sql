-- Pruebas de 0970 (p1): un pendiente con pantalla propia se cierra haciendo la acción.
--   1. «Cerrar la cirugía» (el de Quirófano) no se da por hecho desde Piso: ni «Hecho», ni la hoja
--      con nota, ni «consulta externa». Sigue abierto.
--   2. Una pregunta del ingreso no se palomea; contestarla sí la cumple.
--   3. Lo escrito a mano se sigue palomeando.
--   4. Quirófano la cumple al registrar el cierre (su función, sin cambios).
--   5. La unidad vecina no ve ni toca nada; en su piso rige lo mismo.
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
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura de prueba',
    p_ingreso_en => now() - interval '1 day', p_comorbilidades => '{}', p_sin_contestar => '{alergias}',
    p_anticoagulante => false, p_requiere_protocolo => true) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.abierto(est uuid, t public.tipo_pendiente) returns uuid
language sql as $$
  select id from public.pendientes where estancia_id = est and tipo = t and estado = 'abierto'
   order by nacio_en, creado_en, id limit 1
$$;
create or replace function pg_temp.p(id uuid) returns public.pendientes
language sql security definer as $$ select * from public.pendientes where id = $1 $$;
-- El pendiente «Cerrar la cirugía» tal como lo deja Quirófano (0953), sin montar toda la cirugía.
create or replace function pg_temp.pendiente_cierre(est uuid, cx uuid) returns uuid
language sql security definer as $$
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, regla_clave, datos)
  select e.unidad_id, e.servicio_id, e.id, 'otro', 'Cerrar la cirugía del 14 dic (sin cierre registrado)', 'regla',
         'cierre_' || replace(cx::text, '-', ''), jsonb_build_object('cirugia_id', cx)
    from public.estancias e where e.id = est
  returning id
$$;

create or replace function pg_temp.pendiente_tipo(est uuid, t public.tipo_pendiente) returns uuid
language sql security definer as $$
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen)
  select e.unidad_id, e.servicio_id, e.id, t, 'Medicina Interna', 'manual' from public.estancias e where e.id = est
  returning id
$$;

-- ── Datos: dos unidades ────────────────────────────────────────────────────────
-- A (…a1/b1): Res Uno (c1/d1). B (…a2/b2): Res Vecino (c9/d9).
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000970a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000970a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000970b1', '00000000-0000-0000-0000-0000000970a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000970b2', '00000000-0000-0000-0000-0000000970a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 40, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000000970b%';
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000970d' || n)::uuid, true from unnest(array[1, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000970c1', '00000000-0000-0000-0000-0000000970a1', '00000000-0000-0000-0000-0000000970b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000970c9', '00000000-0000-0000-0000-0000000970a2', '00000000-0000-0000-0000-0000000970b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000970c%';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000970b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000970b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000970d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000970d9', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

do $$
begin
  assert not has_function_privilege('authenticated', 'app.pendiente_se_cierra_haciendo(public.pendientes)', 'EXECUTE');
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000970d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000970c9');
select pg_temp.como('00000000-0000-0000-0000-0000000970d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000970c1');

-- ── 1–3. Lo que tiene pantalla no se palomea; lo escrito a mano sí ──────────────
do $$
declare
  e uuid := pg_temp.guardar('a', pg_temp.ingresar('Uno', '9700000001'));
  c uuid := pg_temp.guardar('cx', gen_random_uuid());
  p uuid := pg_temp.guardar('cierre', pg_temp.pendiente_cierre(e, pg_temp.k('cx')));
  q uuid := pg_temp.abierto(e, 'preguntar_alergias');
  m uuid;
begin
  assert pg_temp.error_de(format('select app.fn_resolver_pendiente(%L)', p))
         = 'P0001: Esta cirugía se cierra desde Quirófano: abre su cierre';
  assert pg_temp.error_de(format('select app.fn_decidir_pendiente(%L, %L, %L)', p, 'hecho', 'Ya quedó')) like 'P0001:%';
  assert pg_temp.error_de(format('select app.fn_decidir_pendiente(%L, %L)', p, 'consulta_externa')) like 'P0001:%';
  assert (pg_temp.p(p)).estado = 'abierto';
  -- La pregunta: palomearla no; contestarla sí.
  assert q is not null, 'el ingreso dejó la pregunta';
  assert pg_temp.error_de(format('select app.fn_resolver_pendiente(%L)', q)) = 'P0001: Se cumple al contestar la pregunta';
  perform app.fn_contestar_antecedente(e, 'alergias', '{}');
  assert (pg_temp.p(q)).estado = 'resuelto' and (pg_temp.p(q)).cierre_nota = 'Respuesta anotada'
     and app.nota_vigente(e, 'preguntar_alergias', 'hecho', null) = 'Ahora: sin alergias conocidas';
  -- Lo escrito a mano, igual que siempre.
  m := (app.fn_crear_pendiente(e, 'otro', 'Llamar a familiar', '{"escrito": true}', gen_random_uuid())).id;
  perform app.fn_resolver_pendiente(m);
  assert (pg_temp.p(m)).estado = 'resuelto';
end $$;

-- ── 6 (0971). «Cerrar la cirugía» tampoco sale por «No aplica»; el otro servicio y el traslado se
-- cumplen con su trámite ─────────────────────────────────────────────────────────
do $$
declare
  e uuid := pg_temp.k('a');
  p uuid := pg_temp.k('cierre');
  t uuid;
  o uuid;
  m uuid;
  est public.estancias;
begin
  -- Recién nacido (cualquiera podría «No aplica» en otro pendiente): aquí se rechaza, con su motivo.
  assert pg_temp.error_de(format('select app.fn_decidir_pendiente(%L, %L, %L)', p, 'no_aplica', 'Ya no se operó'))
         = 'P0001: Esta cirugía no se marca «No aplica»: ciérrala, suspéndela o cancélala en Quirófano';
  assert pg_temp.error_de(format('select app.fn_cancelar_pendiente(%L, %L)', p, 'Ya no se operó')) like 'P0001:%';
  select * into est from public.estancias where id = e;
  assert not app.puede_no_aplica_de(pg_temp.p(p), est, true, '00000000-0000-0000-0000-0000000970c1', true);
  assert (pg_temp.p(p)).estado = 'abierto';
  -- Los demás siguen con su «No aplica» de siempre.
  m := (app.fn_crear_pendiente(e, 'otro', 'Llamar a familiar', '{"escrito": true}', gen_random_uuid())).id;
  perform app.fn_decidir_pendiente(m, 'no_aplica', 'Ya vino');
  assert (pg_temp.p(m)).estado = 'cancelado';
  -- Traslado: «Hecho» rechazado; cancelar el envío lo cumple.
  perform app.fn_envio_tercer_nivel(e, true, now(), 'F-1', null);
  t := pg_temp.abierto(e, 'envio_tercer_nivel');
  assert pg_temp.error_de(format('select app.fn_resolver_pendiente(%L)', t))
         = 'P0001: Se cumple al egresar por traslado o al cancelar el envío';
  perform app.fn_envio_tercer_nivel(e, false);
  assert (pg_temp.p(t)).estado = 'cancelado';
  -- Otro servicio (pendiente de antes de 0556): «Hecho» rechazado; la actualización de hoy lo cumple.
  -- (en otro paciente, sin protocolo: «Ya puede irse» no pide por qué se va sin operarse)
  e := (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente Dos',
    p_via_ingreso => 'urgencias', p_nss => '9700000002', p_agregado => '1M2000OR', p_diagnostico_texto => 'Esguince de prueba',
    p_ingreso_en => now() - interval '1 day', p_comorbilidades => '{}', p_sin_contestar => '{}',
    p_anticoagulante => false, p_alergias => '{}', p_requiere_protocolo => false) ->> 'estancia_id')::uuid;
  o := pg_temp.pendiente_tipo(e, 'a_cargo_otro_servicio');
  assert pg_temp.error_de(format('select app.fn_resolver_pendiente(%L)', o))
         = 'P0001: Se cumple con la actualización de hoy o con «Regresa a Ortopedia»';
  perform app.fn_actualizacion_diaria(e, 'puede_irse');
  assert (pg_temp.p(o)).estado = 'resuelto';
end $$;

-- ── 5. La vecina: no ve ni toca lo de A; en su piso rige lo mismo ───────────────
select pg_temp.como('00000000-0000-0000-0000-0000000970d9');
do $$
declare
  b uuid;
  p uuid;
begin
  assert not exists (select from public.pendientes where estancia_id = pg_temp.k('a'));
  assert pg_temp.error_de(format('select app.fn_resolver_pendiente(%L)', pg_temp.k('cierre'))) like 'P0002:%';
  b := pg_temp.ingresar('Vecino', '9700000099');
  p := pg_temp.pendiente_cierre(b, gen_random_uuid());
  assert pg_temp.error_de(format('select app.fn_resolver_pendiente(%L)', p)) like 'P0001:%';
end $$;
reset role;

-- ── 4. Quirófano sí la cumple (su función de 0941, sin cambios) ─────────────────
do $$
declare
  c public.cirugias := jsonb_populate_record(null::public.cirugias, jsonb_build_object(
    'id', pg_temp.k('cx'), 'servicio_id', '00000000-0000-0000-0000-0000000970b1', 'estancia_id', pg_temp.k('a')));
begin
  assert (pg_temp.p(pg_temp.k('cierre'))).estado = 'abierto', 'la vecina no la tocó';
  perform app.quirofano_cumplir_pendiente_cierre(c, '00000000-0000-0000-0000-0000000970c1', 'Cirugía cerrada en Quirófano');
  assert (pg_temp.p(pg_temp.k('cierre'))).estado = 'resuelto';
  assert (pg_temp.p(pg_temp.k('cierre'))).cierre_decision = 'hecho';
end $$;

rollback;
