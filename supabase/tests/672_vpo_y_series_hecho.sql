-- Pruebas de 0672 (h1; decisiones del jefe, 6 dic).
-- «que vpo sea igual que la preanestesica»:
--   1. La VPO de regla (por la edad) nace como siempre; «Ya está»/«Hecho» de un toque, la hoja con
--      nota, la nota que imita al egreso y la foto sola NO la cierran (P0001, falta_resultado_vpo).
--   2. «No apto» la deja abierta; «apto con recomendaciones» la cierra con su valoración ligada;
--      «apto» sin pendiente (Completar protocolo) cierra la abierta.
--   3. «No aplica», «consulta externa» y «Sin protocolo prequirúrgico» siguen su camino.
--   4. Anular un «No apto» cuando vale el apto anterior la cierra (0463).
--   5. El egreso la cierra sin pedir resultado.
--   6. Lo ya cerrado con «Ya está» (antes de 0672) se queda igual y no renace al recalcular.
--   7. La VPA sigue con su candado y su mensaje.
-- «quita el completado sin resultado capturado donde no tenga sentido»:
--   8. El resultado de la vuelta de una serie dice `serie: true`; el pendiente suelto no.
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
create or replace function pg_temp.pista_de(consulta text) returns text
language plpgsql as $$
declare h text;
begin
  begin
    execute consulta;
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    return h;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
-- Agregado 1M1960OR: 66 años (pasa de la edad de la VPO de fábrica, 45).
create or replace function pg_temp.ingresar(nombre text, nss text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1960OR', p_diagnostico_texto => 'Fractura de prueba',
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
create or replace function pg_temp.cuantos(est uuid, t public.tipo_pendiente) returns bigint
language sql security definer as $$ select count(*) from public.pendientes where estancia_id = est and tipo = t $$;
create or replace function pg_temp.res(id uuid) returns jsonb
language sql security definer as $$ select app.resultado_de_pendiente(p) from public.pendientes p where p.id = $1 $$;
create or replace function pg_temp.confirmar_foto(archivo uuid) returns void
language plpgsql security definer as $$
begin
  set local session_replication_role = replica;
  update public.archivos set subido_en = now(), sha256 = sha256(archivo::text::bytea) where id = archivo;
  set local session_replication_role = origin;
end $$;

-- ── Datos: dos unidades ────────────────────────────────────────────────────────
-- A (…a1/b1): Res Uno (c1/d1). B (…a2/b2): Res Vecino (c9/d9).
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000672a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000672a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000672b1', '00000000-0000-0000-0000-0000000672a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000672b2', '00000000-0000-0000-0000-0000000672a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 40, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000000672b%';
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000672d' || n)::uuid, true from unnest(array[1, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000672c1', '00000000-0000-0000-0000-0000000672a1', '00000000-0000-0000-0000-0000000672b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000672c9', '00000000-0000-0000-0000-0000000672a2', '00000000-0000-0000-0000-0000000672b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000672c%';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000672b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000672b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000672d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000672d9', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

-- ── 0. Estructura ──────────────────────────────────────────────────────────────
do $$
begin
  assert exists (select from pg_trigger where tgname = 'valoracion_pide_resultado'
                  and tgrelid = 'public.pendientes'::regclass and not tgisinternal);
  assert not exists (select from pg_trigger where tgname = 'vpa_pide_resultado'), 'el de 0670 se reemplazó';
  assert to_regprocedure('app.vpa_pide_resultado()') is null;
  assert not has_function_privilege('authenticated', 'app.valoracion_pide_resultado()', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.valoracion_pide_resultado()', 'EXECUTE');
  assert (select prosecdef from pg_proc where oid = 'app.valoracion_pide_resultado()'::regprocedure);
  assert position('''serie''' in pg_get_functiondef('app.resultado_de_pendiente_con(public.pendientes, jsonb)'::regprocedure)) > 0;
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000672d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000672c9');
select pg_temp.como('00000000-0000-0000-0000-0000000672d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000672c1');

-- ── 1. Sin resultado no se cierra ──────────────────────────────────────────────
do $$
declare
  e uuid := pg_temp.guardar('vpo', pg_temp.ingresar('Vpo', '6720000001'));
  o uuid;
  archivo uuid;
begin
  o := pg_temp.guardar('vpo_p', pg_temp.abierto(e, 'vpo'));
  assert o is not null, 'por la edad, el protocolo le dio su VPO';
  assert (pg_temp.p(o)).origen = 'regla';
  perform app.fn_pendiente_solicitar(o, gen_random_uuid());
  assert pg_temp.error_de(format('select app.fn_resolver_pendiente(%L)', o))
         = 'P0001: La VPO se cierra con su resultado: apto, apto con recomendaciones o no apto';
  assert pg_temp.pista_de(format('select app.fn_resolver_pendiente(%L)', o)) = 'falta_resultado_vpo';
  assert pg_temp.error_de(format('select app.fn_resolver_pendiente(%L, %L)', o, 'Ya está')) like 'P0001:%VPO%';
  assert pg_temp.error_de(format('select app.fn_decidir_pendiente(%L, %L, %L)', o, 'hecho', 'Ya está')) like 'P0001:%';
  assert pg_temp.error_de(format('select app.fn_decidir_pendiente(%L, %L, %L)', o, 'hecho', 'Al egreso: hecho'))
         like 'P0001:%';
  -- La foto de la hoja acompaña, pero no la cierra.
  archivo := (app.fn_reservar_adjunto(e, 'documento', 'application/pdf', 90000, p_titulo => 'Hoja de prueba',
                                      p_paginas => 1, p_pendiente => o) ->> 'archivo_id')::uuid;
  perform pg_temp.confirmar_foto(archivo);
  assert pg_temp.error_de(format('select app.fn_resolver_pendiente(%L)', o)) like 'P0001:%';
  -- La valoración de la OTRA (VPA) en otra operación no sirve a la VPO.
  perform app.fn_capturar_valoracion(e, 'vpa', 'apto', p_clave_idempotencia => gen_random_uuid());
  assert pg_temp.error_de(format('select app.fn_resolver_pendiente(%L)', o)) like 'P0001:%';
  assert (pg_temp.p(o)).estado = 'abierto';
end $$;

-- ── 2. Con su resultado sí; «no apto» la deja abierta ───────────────────────────
do $$
declare
  e uuid := pg_temp.k('vpo');
  o uuid := pg_temp.k('vpo_p');
  f uuid;
  g uuid;
  r jsonb;
begin
  perform app.fn_capturar_valoracion(e, 'vpo', 'no_apto', p_nota => 'Descompensado',
                                     p_clave_idempotencia => gen_random_uuid(), p_pendiente => o);
  assert (pg_temp.p(o)).estado = 'abierto', 'no apto: sigue abierta para revalorar';
  perform app.fn_capturar_valoracion(e, 'vpo', 'apto_con_recomendaciones', p_nota => 'Control de glucosa',
                                     p_clave_idempotencia => gen_random_uuid(), p_pendiente => o);
  assert (pg_temp.p(o)).estado = 'resuelto' and (pg_temp.p(o)).cierre_decision is distinct from 'no_aplica';
  r := pg_temp.res(o);
  assert r -> 'valoraciones' -> 0 ->> 'resultado' = 'apto_con_recomendaciones' and r ->> 'ligado' = 'id', r::text;
  -- «Apto» sin pendiente (Completar protocolo) cierra la que esté abierta.
  f := pg_temp.guardar('vpo2', pg_temp.ingresar('Vpo dos', '6720000002'));
  g := pg_temp.abierto(f, 'vpo');
  perform app.fn_capturar_valoracion(f, 'vpo', 'apto', p_clave_idempotencia => gen_random_uuid());
  assert (pg_temp.p(g)).estado = 'resuelto';
end $$;

-- ── 3. «No aplica», «consulta externa» y «Sin protocolo» siguen su camino ──────
do $$
declare
  e uuid := pg_temp.guardar('na', pg_temp.ingresar('No aplica', '6720000003'));
  o uuid := pg_temp.abierto(e, 'vpo');
  x uuid;
  s uuid := pg_temp.guardar('sin', pg_temp.ingresar('Sin protocolo', '6720000004'));
  y uuid := pg_temp.abierto(s, 'vpo');
begin
  perform app.fn_decidir_pendiente(o, 'no_aplica', 'Ya la traía');
  assert (pg_temp.p(o)).estado = 'cancelado';
  assert pg_temp.abierto(e, 'vpo') is null, 'no renace';
  x := (app.fn_crear_pendiente(e, 'vpo')).id;
  perform app.fn_decidir_pendiente(x, 'consulta_externa', null);
  assert (pg_temp.p(x)).estado = 'resuelto' and (pg_temp.p(x)).cierre_decision = 'consulta_externa';
  perform app.fn_requiere_protocolo(s, false);
  assert (pg_temp.p(y)).estado = 'cancelado' and (pg_temp.p(y)).cierre_nota = 'Sin protocolo prequirúrgico';
end $$;

-- ── 4. Anular un «No apto» cuando vale el apto anterior ─────────────────────────
do $$
declare
  e uuid := pg_temp.guardar('anula', pg_temp.ingresar('Anula', '6720000005'));
  na public.valoraciones;
  o uuid;
begin
  perform app.fn_capturar_valoracion(e, 'vpo', 'apto', current_date - 1, p_clave_idempotencia => gen_random_uuid());
  na := app.fn_capturar_valoracion(e, 'vpo', 'no_apto', p_nota => 'Hipertenso', p_clave_idempotencia => gen_random_uuid());
  o := pg_temp.abierto(e, 'vpo');
  assert o is not null, 'el no apto abre su revaloración';
  perform app.fn_anular_valoracion(na.id, 'Era de otro paciente');
  assert (pg_temp.p(o)).estado = 'resuelto', (pg_temp.p(o))::text;
end $$;

-- ── 5. El egreso la cierra sin pedir resultado ─────────────────────────────────
do $$
declare
  e uuid := pg_temp.guardar('egreso', pg_temp.ingresar('Egreso', '6720000006'));
  o uuid := pg_temp.abierto(e, 'vpo');
begin
  assert o is not null;
  perform app.fn_egresar_censo(e, 'alta', 'propios_medios', p_pendientes => 'resueltos');
  assert (pg_temp.p(o)).estado = 'resuelto' and (pg_temp.p(o)).cierre_nota like 'Al egreso:%', (pg_temp.p(o))::text;
end $$;

-- ── 6. Lo ya cerrado no se toca y no renace ────────────────────────────────────
do $$
declare
  e uuid := pg_temp.guardar('vieja', pg_temp.ingresar('Vieja', '6720000007'));
begin
  perform pg_temp.guardar('vieja_p', pg_temp.abierto(e, 'vpo'));
end $$;
reset role;
-- Simula el cierre de antes de 0672 («Ya está» sin resultado), solo en esta prueba.
alter table public.pendientes disable trigger valoracion_pide_resultado;
set local role authenticated;
select app.fn_resolver_pendiente(pg_temp.k('vieja_p'), 'Ya está') is not null as cerrada_antes;
reset role;
alter table public.pendientes enable trigger valoracion_pide_resultado;
set local role authenticated;
do $$
declare
  e uuid := pg_temp.k('vieja');
  o uuid := pg_temp.k('vieja_p');
  n bigint := pg_temp.cuantos(pg_temp.k('vieja'), 'vpo');
begin
  assert (pg_temp.p(o)).estado = 'resuelto' and (pg_temp.p(o)).cierre_nota = 'Ya está';
  -- Cerrar otra cosa del paciente recalcula su estado: la VPO no renace.
  perform app.fn_resolver_pendiente(pg_temp.abierto(e, 'ecg'), 'Ritmo sinusal');
  assert pg_temp.abierto(e, 'vpo') is null and pg_temp.cuantos(e, 'vpo') = n, 'no renace';
  assert (pg_temp.p(o)).estado = 'resuelto' and (pg_temp.p(o)).cierre_nota = 'Ya está', 'sigue igual';
end $$;

-- ── 7. La VPA sigue con su candado ─────────────────────────────────────────────
do $$
declare
  e uuid := pg_temp.k('vieja');
  v uuid := pg_temp.abierto(pg_temp.k('vieja'), 'vpa');
begin
  assert pg_temp.error_de(format('select app.fn_resolver_pendiente(%L)', v))
         = 'P0001: La VPA se cierra con su resultado: apto, apto con recomendaciones o no apto';
  assert pg_temp.pista_de(format('select app.fn_resolver_pendiente(%L)', v)) = 'falta_resultado_vpa';
  perform app.fn_capturar_valoracion(e, 'vpa', 'apto', p_clave_idempotencia => gen_random_uuid(), p_pendiente => v);
  assert (pg_temp.p(v)).estado = 'resuelto';
end $$;

-- ── 8. La vuelta de una serie se reconoce en su resultado ──────────────────────
do $$
declare
  e uuid := pg_temp.guardar('serie', pg_temp.ingresar('Serie', '6720000008'));
  r jsonb;
  vo uuid;
  vt uuid;
  suelto uuid;
begin
  r := app.fn_serie_crear(e, 'otro', 'Revisar glucemia capilar', p_frecuencia => 'diario');
  vo := pg_temp.guardar('vuelta_otro', (r ->> 'pendiente_id')::uuid);
  r := app.fn_serie_crear(e, 'transfundir', 'Paquete globular', p_frecuencia => 'diario');
  vt := (r ->> 'pendiente_id')::uuid;
  suelto := pg_temp.guardar('suelto', (app.fn_crear_pendiente(e, 'otro', 'Llamar a familiar')).id);
  assert pg_temp.res(vo) is null, 'abierto: sin resultado';
  perform app.fn_resolver_pendiente(vo);
  perform app.fn_resolver_pendiente(vt);
  perform app.fn_resolver_pendiente(suelto);
  assert (pg_temp.res(vo) ->> 'serie')::boolean, pg_temp.res(vo)::text;
  assert (pg_temp.res(vt) ->> 'serie')::boolean, pg_temp.res(vt)::text;
  assert not pg_temp.res(suelto) ? 'serie', pg_temp.res(suelto)::text;
  -- Sale en el historial (la lista de completados de la ficha).
  assert exists (select from jsonb_array_elements(app.historial_pendientes(e) -> 'otros') x
                  where x ->> 'id' = vo::text and (x -> 'resultado' ->> 'serie')::boolean);
end $$;

-- ── 9. La unidad vecina no ve ni toca nada ─────────────────────────────────────
select pg_temp.guardar('vpa_ajena', pg_temp.abierto(pg_temp.k('vpo2'), 'vpa')) is not null as hay_vpa_abierta;
select pg_temp.como('00000000-0000-0000-0000-0000000672d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000672c9');
do $$
declare
  o uuid := pg_temp.k('vpa_ajena');
begin
  assert pg_temp.abierto(pg_temp.k('vpo2'), 'vpa') is null, 'no la ve';
  assert not exists (select from public.pendientes where id in (pg_temp.k('vpo_p'), pg_temp.k('vuelta_otro'), o));
  assert app.historial_pendientes(pg_temp.k('serie')) -> 'otros' = '[]'::jsonb;
  assert pg_temp.error_de(format('select app.fn_resolver_pendiente(%L)', o)) not like 'P0001: La VPA%';
  assert pg_temp.error_de(format('select app.fn_capturar_valoracion(%L, %L, %L, p_clave_idempotencia => %L, p_pendiente => %L)',
                                 pg_temp.k('vpo2'), 'vpa', 'apto', gen_random_uuid(), o)) is not null;
  assert (pg_temp.p(o)).estado = 'abierto', 'la vecina no la cerró';
end $$;
reset role;

rollback;
