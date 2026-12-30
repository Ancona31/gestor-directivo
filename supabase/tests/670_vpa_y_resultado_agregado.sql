-- Pruebas de 0670 y 0671 (g1; decisiones del jefe, 6 dic, noche).
-- 0670 · La VPA ya no se cierra con «Ya está»: solo con su resultado.
--   1. «Ya está»/«Hecho» de un toque, la hoja con nota y la foto sola NO la cierran (P0001,
--      falta_resultado_vpa); sigue abierta y sigue «Falta VPA».
--   2. Capturar «apto» o «apto con recomendaciones» la cierra (por id, con su valoración ligada);
--      «no apto» la deja abierta para revalorar.
--   3. «No aplica» (con motivo) y «consulta externa» siguen su camino.
--   4. Anular un «No apto» cuando vale el apto anterior la cierra (0463).
--   5. El egreso cierra todo, VPA y laboratorio especial incluidos, sin pedir resultado.
--   6. La VPO, igual desde 0672 (h1): su «Ya está» ya no vale (detalle en 672_vpo_y_series_hecho.sql).
-- 0671 · Agregar el resultado a un laboratorio especial ya cerrado.
--   7. Se añade (texto, quién, cuándo) sin reescribir el cierre; sale en el resultado y el historial;
--      la clave de idempotencia no duplica; también después del egreso.
--   8. Reglas: solo laboratorio especial resuelto, con texto; el médico de base no (como completar);
--      la tabla es inmutable y sin escritura directa.
--   9. La unidad vecina no ve ni toca nada.
-- Sin depender de la hora (todo relativo a now()).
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
    p_ingreso_en => now() - interval '1 day', p_comorbilidades => '{}', p_sin_alergias_conocidas => true,
    p_anticoagulante => false, p_requiere_protocolo => true) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.abierto(est uuid, t public.tipo_pendiente) returns uuid
language sql as $$
  select id from public.pendientes where estancia_id = est and tipo = t and estado = 'abierto'
   order by nacio_en, creado_en, id limit 1
$$;
create or replace function pg_temp.p(id uuid) returns public.pendientes
language sql security definer as $$ select * from public.pendientes where id = $1 $$;
create or replace function pg_temp.res(id uuid) returns jsonb
language sql as $$ select app.resultado_de_pendiente(p) from public.pendientes p where p.id = $1 $$;
create or replace function pg_temp.claves(est uuid) returns text[]
language sql as $$
  select array(select m ->> 'clave'
                 from public.estancias e,
                      jsonb_array_elements(app.protocolo_juicio(e, app.semaforo_prequirurgico(e)) -> 'motivos') m
                where e.id = est)
$$;
create or replace function pg_temp.confirmar_foto(archivo uuid) returns void
language plpgsql security definer as $$
begin
  set local session_replication_role = replica;
  update public.archivos set subido_en = now(), sha256 = sha256(archivo::text::bytea) where id = archivo;
  set local session_replication_role = origin;
end $$;
create or replace function pg_temp.reservar_foto(e uuid, pendiente uuid) returns uuid
language sql as $$
  select (app.fn_reservar_adjunto(e, 'documento', 'application/pdf', 90000, p_titulo => 'Hoja de prueba',
                                  p_paginas => 1, p_pendiente => pendiente) ->> 'archivo_id')::uuid
$$;

-- ── Datos: dos unidades ────────────────────────────────────────────────────────
-- A (…a1/b1): Res Uno (c1/d1) y la Dra. Base (c3/d3). B (…a2/b2): Res Vecino (c9/d9).
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000670a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000670a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000670b1', '00000000-0000-0000-0000-0000000670a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000670b2', '00000000-0000-0000-0000-0000000670a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 40, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000000670b%';
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000670d' || n)::uuid, true from unnest(array[1, 3, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000670c1', '00000000-0000-0000-0000-0000000670a1', '00000000-0000-0000-0000-0000000670b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000670c3', '00000000-0000-0000-0000-0000000670a1', '00000000-0000-0000-0000-0000000670b1', 'medico_base', 'Dra. Base Prueba'),
  ('00000000-0000-0000-0000-0000000670c9', '00000000-0000-0000-0000-0000000670a2', '00000000-0000-0000-0000-0000000670b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000670c%' and p.tipo = 'residente';
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
select p.id, p.unidad_id, p.servicio_id, '9986700' || right(p.id::text, 1), null, null from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000670c%' and p.tipo = 'medico_base';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000670b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000670b2') as b;
select (app.canjear_enlace((select a from tok), ('00000000-0000-0000-0000-0000000670d' || n)::uuid, null, null)).id
  from unnest(array[1, 3]) n;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000670d9', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

-- ── 0. Estructura ──────────────────────────────────────────────────────────────
do $$
begin
  -- 0672 generalizó el disparador de 0670 a la VPO: mismo candado, otro nombre.
  assert exists (select from pg_trigger where tgname = 'valoracion_pide_resultado'
                  and tgrelid = 'public.pendientes'::regclass and not tgisinternal);
  assert not has_function_privilege('authenticated', 'app.valoracion_pide_resultado()', 'EXECUTE');
  assert (select relrowsecurity and relforcerowsecurity from pg_class
           where oid = 'public.pendiente_resultados_agregados'::regclass);
  assert has_table_privilege('authenticated', 'public.pendiente_resultados_agregados', 'SELECT');
  assert not has_table_privilege('authenticated', 'public.pendiente_resultados_agregados', 'INSERT');
  assert not has_table_privilege('authenticated', 'public.pendiente_resultados_agregados', 'UPDATE');
  assert not has_table_privilege('authenticated', 'public.pendiente_resultados_agregados', 'DELETE');
  assert not has_table_privilege('anon', 'public.pendiente_resultados_agregados', 'SELECT');
  assert not has_table_privilege('service_role', 'public.pendiente_resultados_agregados', 'DELETE');
  assert not exists (select from pg_policies where tablename = 'pendiente_resultados_agregados' and qual = 'true');
  assert has_function_privilege('authenticated', 'app.fn_agregar_resultado_pendiente(uuid, text, uuid)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_agregar_resultado_pendiente(uuid, text, uuid)', 'EXECUTE');
  -- El egreso marca su cierre (parche de 0670).
  assert position('argus.cierre_al_egreso' in pg_get_functiondef(
    'app.fn_egresar_censo(uuid, public.tipo_egreso, public.medio_egreso, text, text, jsonb, text, timestamptz, text, uuid, jsonb, jsonb)'::regprocedure)) > 0;
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000670d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000670c9');
select pg_temp.como('00000000-0000-0000-0000-0000000670d3');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000670c3');
select pg_temp.como('00000000-0000-0000-0000-0000000670d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000670c1');

-- ── 1. Sin resultado no se cierra ──────────────────────────────────────────────
do $$
declare
  e uuid := pg_temp.guardar('vpa', pg_temp.ingresar('Vpa', '6700000001'));
  v uuid;
  archivo uuid;
begin
  v := pg_temp.guardar('vpa_p', pg_temp.abierto(e, 'vpa'));
  assert v is not null, 'el protocolo le dio su VPA';
  -- En su segundo tiempo (recabar), como en la app.
  perform app.fn_pendiente_solicitar(v, gen_random_uuid());
  assert pg_temp.error_de(format('select app.fn_resolver_pendiente(%L)', v))
         = 'P0001: La VPA se cierra con su resultado: apto, apto con recomendaciones o no apto';
  assert pg_temp.error_de(format('select app.fn_resolver_pendiente(%L, %L)', v, 'Ya está')) like 'P0001:%';
  assert pg_temp.error_de(format('select app.fn_decidir_pendiente(%L, %L, %L)', v, 'hecho', 'Ya está')) like 'P0001:%';
  -- Una nota que imita al egreso no la cierra: el egreso se marca en la base, no en el texto.
  assert pg_temp.error_de(format('select app.fn_decidir_pendiente(%L, %L, %L)', v, 'hecho', 'Al egreso: hecho'))
         like 'P0001:%';
  -- La foto de la hoja acompaña, pero no la cierra.
  archivo := pg_temp.reservar_foto(e, v);
  perform pg_temp.confirmar_foto(archivo);
  assert pg_temp.error_de(format('select app.fn_resolver_pendiente(%L)', v)) like 'P0001:%';
  assert (pg_temp.p(v)).estado = 'abierto';
  assert 'falta_vpa' = any (pg_temp.claves(e)), pg_temp.claves(e)::text;
  -- Una valoración de OTRA operación (anterior) tampoco basta para un «Ya está» después.
  perform app.fn_capturar_valoracion(e, 'vpo', 'apto', p_clave_idempotencia => gen_random_uuid());
  assert pg_temp.error_de(format('select app.fn_resolver_pendiente(%L)', v)) like 'P0001:%';
end $$;

-- ── 2. Con su resultado sí; «no apto» la deja abierta ───────────────────────────
do $$
declare
  e uuid := pg_temp.k('vpa');
  v uuid := pg_temp.k('vpa_p');
  f uuid;
  g uuid;
  r jsonb;
begin
  perform app.fn_capturar_valoracion(e, 'vpa', 'no_apto', p_nota => 'Descompensado',
                                     p_clave_idempotencia => gen_random_uuid(), p_pendiente => v);
  assert (pg_temp.p(v)).estado = 'abierto', 'no apto: sigue abierta para revalorar';
  perform app.fn_capturar_valoracion(e, 'vpa', 'apto_con_recomendaciones', p_nota => 'Reserva de 2 PG',
                                     p_clave_idempotencia => gen_random_uuid(), p_pendiente => v);
  assert (pg_temp.p(v)).estado = 'resuelto' and (pg_temp.p(v)).cierre_decision is distinct from 'no_aplica';
  r := pg_temp.res(v);
  assert r -> 'valoraciones' -> 0 ->> 'resultado' = 'apto_con_recomendaciones', r::text;
  assert not ('falta_vpa' = any (pg_temp.claves(e))), pg_temp.claves(e)::text;
  -- «Apto» sin pendiente (Completar protocolo) cierra la que esté abierta.
  f := pg_temp.guardar('vpa2', pg_temp.ingresar('Vpa dos', '6700000002'));
  g := pg_temp.abierto(f, 'vpa');
  perform app.fn_capturar_valoracion(f, 'vpa', 'apto', p_clave_idempotencia => gen_random_uuid());
  assert (pg_temp.p(g)).estado = 'resuelto';
end $$;

-- ── 3. «No aplica» y «consulta externa» siguen su camino ───────────────────────
do $$
declare
  e uuid := pg_temp.guardar('na', pg_temp.ingresar('No aplica', '6700000003'));
  v uuid := pg_temp.abierto(e, 'vpa');
  x uuid;
begin
  perform app.fn_decidir_pendiente(v, 'no_aplica', 'Ya la traía');
  assert (pg_temp.p(v)).estado = 'cancelado';
  -- Sin renacer (r2) y el juez la sigue pidiendo: se captura en «Completar protocolo».
  assert pg_temp.abierto(e, 'vpa') is null;
  assert 'falta_vpa' = any (pg_temp.claves(e));
  x := (app.fn_crear_pendiente(e, 'vpa')).id;
  perform app.fn_decidir_pendiente(x, 'consulta_externa', null);
  assert (pg_temp.p(x)).estado = 'resuelto' and (pg_temp.p(x)).cierre_decision = 'consulta_externa';
end $$;

-- ── 4. Anular un «No apto» cuando vale el apto anterior ─────────────────────────
do $$
declare
  e uuid := pg_temp.guardar('anula', pg_temp.ingresar('Anula', '6700000004'));
  na public.valoraciones;
  v uuid;
begin
  perform app.fn_capturar_valoracion(e, 'vpa', 'apto', current_date - 1, p_clave_idempotencia => gen_random_uuid());
  na := app.fn_capturar_valoracion(e, 'vpa', 'no_apto', p_nota => 'Hipertenso', p_clave_idempotencia => gen_random_uuid());
  v := pg_temp.abierto(e, 'vpa');
  assert v is not null, 'el no apto abre su revaloración';
  perform app.fn_anular_valoracion(na.id, 'Era de otro paciente');
  assert (pg_temp.p(v)).estado = 'resuelto', (pg_temp.p(v))::text;
end $$;

-- ── 5. El egreso cierra todo sin pedir resultado ───────────────────────────────
do $$
declare
  e uuid := pg_temp.guardar('egreso', pg_temp.ingresar('Egreso', '6700000005'));
  v uuid := pg_temp.abierto(e, 'vpa');
  l uuid;
begin
  l := pg_temp.guardar('egreso_lab', (app.fn_crear_pendiente(e, 'lab_especial', 'Ferritina sérica', '{"escrito": true}',
                                                            gen_random_uuid())).id);
  perform app.fn_egresar_censo(e, 'alta', 'propios_medios', p_pendientes => 'resueltos');
  assert (pg_temp.p(v)).estado = 'resuelto' and (pg_temp.p(v)).cierre_nota like 'Al egreso:%', (pg_temp.p(v))::text;
  assert (pg_temp.p(l)).estado = 'resuelto' and (pg_temp.p(l)).cierre_nota like 'Al egreso:%';
end $$;

-- ── 6. La VPO, igual que la VPA (0672) ─────────────────────────────────────────
do $$
declare
  e uuid := pg_temp.guardar('vpo', pg_temp.ingresar('Vpo', '6700000006'));
  o uuid := (app.fn_crear_pendiente(e, 'vpo')).id;
begin
  assert pg_temp.error_de(format('select app.fn_resolver_pendiente(%L, %L)', o, 'Ya está'))
         = 'P0001: La VPO se cierra con su resultado: apto, apto con recomendaciones o no apto';
  assert (pg_temp.p(o)).estado = 'abierto';
  perform app.fn_capturar_valoracion(e, 'vpo', 'apto', p_clave_idempotencia => gen_random_uuid(), p_pendiente => o);
  assert (pg_temp.p(o)).estado = 'resuelto';
  assert not ('falta_vpo' = any (pg_temp.claves(e)));
end $$;

-- ── 7. Laboratorio especial: agregar el resultado después ──────────────────────
do $$
declare
  e uuid := pg_temp.guardar('lab', pg_temp.ingresar('Lab', '6700000007'));
  l uuid;
  antes public.pendientes;
  r jsonb;
  clave uuid := gen_random_uuid();
  h jsonb;
  x jsonb;
begin
  l := pg_temp.guardar('lab_p', (app.fn_crear_pendiente(e, 'lab_especial', 'Procalcitonina', '{"escrito": true}',
                                                       gen_random_uuid())).id);
  perform app.fn_capturar_bateria(e, now(), gen_random_uuid(), '{"procalcitonina": 0.8}', p_con_hora => true, p_pendiente => l);
  antes := pg_temp.p(l);
  r := app.fn_agregar_resultado_pendiente(l, '  Procalcitonina   0.8 ng/mL ', clave);
  assert (r ->> 'repetido')::boolean = false and r -> 'agregado' ->> 'texto' = 'Procalcitonina 0.8 ng/mL', r::text;
  assert r -> 'agregado' ->> 'creado_por' = '00000000-0000-0000-0000-0000000670c1';
  -- El doble toque no duplica.
  r := app.fn_agregar_resultado_pendiente(l, 'Procalcitonina 0.8 ng/mL', clave);
  assert (r ->> 'repetido')::boolean;
  assert (select count(*) from public.pendiente_resultados_agregados where pendiente_id = l) = 1;
  -- El cierre original no se toca.
  assert (pg_temp.p(l)).cierre_nota = antes.cierre_nota and (pg_temp.p(l)).cerrado_en = antes.cerrado_en
     and (pg_temp.p(l)).cerrado_por = antes.cerrado_por and (pg_temp.p(l)).estado = 'resuelto';
  -- Sale con el resto del resultado, con quién y cuándo.
  r := pg_temp.res(l);
  assert r ->> 'nota' = 'procalcitonina 0.8', r::text;
  assert r -> 'agregados' -> 0 ->> 'texto' = 'Procalcitonina 0.8 ng/mL', r::text;
  assert r -> 'agregados' -> 0 -> 'por' ->> 'nombre' = 'Res Uno Prueba', r::text;
  assert (r -> 'agregados' -> 0 ->> 'en') is not null;
  h := app.historial_pendientes(e);
  select o into x from jsonb_array_elements(h -> 'otros') o where o ->> 'id' = l::text;
  assert x -> 'resultado' -> 'agregados' -> 0 ->> 'texto' = 'Procalcitonina 0.8 ng/mL', x::text;
  -- Un segundo agregado va después, sin tocar el primero.
  perform app.fn_agregar_resultado_pendiente(l, 'Control: 0.3 ng/mL', null);
  assert jsonb_array_length(pg_temp.res(l) -> 'agregados') = 2;
  -- Después del egreso también (cerrado «al egreso»; no hay que reabrir nada).
  r := app.fn_agregar_resultado_pendiente(pg_temp.k('egreso_lab'), 'Ferritina 480 ng/mL', null);
  assert (r ->> 'repetido')::boolean = false;
  assert (pg_temp.p(pg_temp.k('egreso_lab'))).cierre_nota like 'Al egreso:%';
end $$;

-- ── 8. Reglas ──────────────────────────────────────────────────────────────────
do $$
declare
  e uuid := pg_temp.k('lab');
  abierto uuid;
  cancelado uuid;
  curacion uuid;
begin
  abierto := (app.fn_crear_pendiente(e, 'lab_especial', 'Dímero D', '{"escrito": true}', gen_random_uuid())).id;
  assert pg_temp.error_de(format('select app.fn_agregar_resultado_pendiente(%L, %L)', abierto, 'Dímero 0.2'))
         like 'P0001:%';
  cancelado := (app.fn_crear_pendiente(e, 'lab_especial', 'Ceruloplasmina', '{"escrito": true}', gen_random_uuid())).id;
  perform app.fn_decidir_pendiente(cancelado, 'no_aplica', 'Ya no se requiere');
  assert pg_temp.error_de(format('select app.fn_agregar_resultado_pendiente(%L, %L)', cancelado, 'x')) like 'P0001:%';
  curacion := (app.fn_crear_pendiente(e, 'curacion')).id;
  perform app.fn_resolver_pendiente(curacion);
  -- 0979 (p9): la nota agregada vale para cualquier pendiente hecho, no solo el laboratorio especial.
  perform app.fn_agregar_resultado_pendiente(curacion, 'Herida limpia', null);
  assert pg_temp.error_de(format('select app.fn_agregar_resultado_pendiente(%L, %L)', pg_temp.k('lab_p'), '   '))
         like '22023:%';
  assert pg_temp.error_de(format('select app.fn_agregar_resultado_pendiente(%L, %L)', pg_temp.k('lab_p'), repeat('x', 301)))
         like '22023:%';
  -- Sin escritura directa.
  assert pg_temp.error_de(format(
    $q$insert into public.pendiente_resultados_agregados (unidad_id, servicio_id, estancia_id, pendiente_id, texto, creado_por)
       values ('00000000-0000-0000-0000-0000000670a1', '00000000-0000-0000-0000-0000000670b1', %L, %L, 'x',
               '00000000-0000-0000-0000-0000000670c1')$q$, e, pg_temp.k('lab_p'))) like '42501:%';
  assert pg_temp.error_de(format('delete from public.pendiente_resultados_agregados where pendiente_id = %L',
                                 pg_temp.k('lab_p'))) like '42501:%';
end $$;
-- El médico de base también completa (1000): agrega el resultado como el residente.
select pg_temp.como('00000000-0000-0000-0000-0000000670d3');
do $$
begin
  assert app.fn_agregar_resultado_pendiente(pg_temp.k('lab_p'), 'Procalcitonina 0.3 (control)', null)
         -> 'agregado' ->> 'texto' = 'Procalcitonina 0.3 (control)';
end $$;
-- Inmutable aun para el dueño.
reset role;
do $$
begin
  perform pg_temp.error_de(format('update public.pendiente_resultados_agregados set texto = %L where pendiente_id = %L',
                                  'cambiado', pg_temp.k('lab_p')));
  perform pg_temp.error_de(format('delete from public.pendiente_resultados_agregados where pendiente_id = %L',
                                  pg_temp.k('lab_p')));
  assert (select count(*) from public.pendiente_resultados_agregados where texto = 'cambiado') = 0;
end $$;

-- ── 9. La unidad vecina no ve ni toca nada ─────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000670d9');
do $$
declare
  b uuid;
  v uuid;
  l uuid;
begin
  assert not exists (select from public.pendiente_resultados_agregados);
  assert not exists (select from public.pendientes where estancia_id in (pg_temp.k('vpa'), pg_temp.k('lab')));
  assert pg_temp.error_de(format('select app.fn_agregar_resultado_pendiente(%L, %L)', pg_temp.k('lab_p'), 'Ajeno'))
         like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_resolver_pendiente(%L)', pg_temp.k('vpa_p'))) like 'P0002:%';
  -- En su propio piso rige lo mismo.
  b := pg_temp.ingresar('Vecino', '6700000099');
  v := pg_temp.abierto(b, 'vpa');
  assert pg_temp.error_de(format('select app.fn_resolver_pendiente(%L)', v)) like 'P0001:%';
  perform app.fn_capturar_valoracion(b, 'vpa', 'apto', p_clave_idempotencia => gen_random_uuid(), p_pendiente => v);
  l := (app.fn_crear_pendiente(b, 'lab_especial', 'Ferritina sérica', '{"escrito": true}', gen_random_uuid())).id;
  perform app.fn_capturar_bateria(b, now(), gen_random_uuid(), '{}',
                                   '[{"nombre": "Ferritina sérica", "valor": "90", "unidad": "ng/mL"}]', p_con_hora => true, p_pendiente => l);
  perform app.fn_agregar_resultado_pendiente(l, 'Ferritina 92 ng/mL (repetida)', null);
  assert (select count(*) from public.pendiente_resultados_agregados) = 1;
end $$;
reset role;
do $$
begin
  -- En A nada cambió por la vecina.
  assert (select count(*) from public.pendiente_resultados_agregados
           where servicio_id = '00000000-0000-0000-0000-0000000670b1') = 5;  -- 3 + la curación (0979) + la del médico de base (1000)
  assert not exists (select from public.pendiente_resultados_agregados
                      where servicio_id = '00000000-0000-0000-0000-0000000670b1'
                        and creado_por = '00000000-0000-0000-0000-0000000670c9');
  assert (pg_temp.p(pg_temp.k('vpa_p'))).cerrado_por = '00000000-0000-0000-0000-0000000670c1';
end $$;

rollback;
