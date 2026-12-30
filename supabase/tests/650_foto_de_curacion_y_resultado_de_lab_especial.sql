-- Pruebas de 0650 (u1; Ángel, 6 dic): «Sí, laboratorio especial debe pedir resultado» y la curación
-- suelta «sí [puede llevar foto] pero no debe de ser obligatorio».
-- 1. El laboratorio especial no se cierra como hecho sin texto ni foto (ni con una foto a medio
--    subir); con texto queda en SU pendiente habiendo dos abiertos; con solo la foto del reporte
--    también se cierra. «No aplica» sigue su camino con motivo.
-- 2. La curación suelta (no de serie) se cierra con y sin foto; la foto se puede tomar después de
--    cerrarla (aviso «Foto»), queda en la suya y la trae el historial.
-- 3. La unidad vecina no ve ni toca nada.
-- Sin depender de la hora.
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
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1990OR', p_requiere_protocolo => false,
    p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false,
    p_ingreso_en => now() - interval '2 days',
    p_diagnostico_texto => 'Fractura de prueba') ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.p(id uuid) returns public.pendientes
language sql security definer as $$ select * from public.pendientes where id = $1 $$;
create or replace function pg_temp.res(id uuid) returns jsonb
language sql security definer as $$ select app.resultado_de_pendiente(p) from public.pendientes p where p.id = $1 $$;
create or replace function pg_temp.fotos(id uuid) returns bigint
language sql security definer as $$ select count(*) from public.adjuntos where pendiente_id = $1 $$;
create or replace function pg_temp.confirmar_foto(archivo uuid) returns void
language plpgsql security definer as $$
begin
  set local session_replication_role = replica;
  update public.archivos set subido_en = now(), sha256 = sha256(archivo::text::bytea) where id = archivo;
  set local session_replication_role = origin;
end $$;
-- La foto como la guarda la app (useFotoComoPdf): documento PDF de una página ligado al pendiente.
create or replace function pg_temp.reservar_foto(e uuid, pendiente uuid) returns uuid
language sql as $$
  select (app.fn_reservar_adjunto(e, 'documento', 'application/pdf', 90000, p_titulo => 'Evidencia de prueba',
                                  p_paginas => 1, p_pendiente => pendiente) ->> 'archivo_id')::uuid
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- Unidad A (…a1/b1): Res Uno (c1/d1). Unidad B (…a2/b2): Res Vecino (c9/d9).
insert into public.unidades (id, nombre, zona_horaria) values
  ('00000000-0000-0000-0000-0000000650a1', 'Hospital de prueba A', 'America/Merida'),
  ('00000000-0000-0000-0000-0000000650a2', 'Hospital de prueba B', 'America/Mexico_City');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000650b1', '00000000-0000-0000-0000-0000000650a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000650b2', '00000000-0000-0000-0000-0000000650a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 10, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000000650b%';
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000650d' || n)::uuid, true from unnest(array[1, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000650c1', '00000000-0000-0000-0000-0000000650a1', '00000000-0000-0000-0000-0000000650b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000650c9', '00000000-0000-0000-0000-0000000650a2', '00000000-0000-0000-0000-0000000650b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000650c%';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000650b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000650b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000650d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000650d9', null, null)).id;
-- pedido 98: su resultado entra a Laboratorios con el día de la toma.
create or replace function pg_temp.ferritina(p uuid, v text) returns void language sql as $$
  select app.fn_capturar_bateria(x.estancia_id, now(), gen_random_uuid(), '{}',
           jsonb_build_array(jsonb_build_object('nombre', 'Ferritina sérica', 'valor', v, 'unidad', 'ng/mL')), true, null, null, p)
    from public.pendientes x where x.id = p
$$;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

-- ── 0. Estructura ──────────────────────────────────────────────────────────────
do $$
begin
  assert app.pendientes_con_foto('documento') @> array['curacion', 'lab_especial']::public.tipo_pendiente[];
  assert exists (select from pg_trigger where tgname = 'lab_especial_pide_resultado'
                  and tgrelid = 'public.pendientes'::regclass and not tgisinternal);
  assert not has_function_privilege('authenticated', 'app.lab_especial_pide_resultado()', 'EXECUTE');
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000650d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000650c9');
select pg_temp.como('00000000-0000-0000-0000-0000000650d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000650c1');

-- ── 1a. Laboratorio especial: sin texto ni foto no se cierra como hecho ────────
do $$
declare e uuid; a uuid; b uuid;
begin
  e := pg_temp.guardar('e', pg_temp.ingresar('Especial', '6500000001'));
  a := pg_temp.guardar('ferritina', (app.fn_crear_pendiente(e, 'lab_especial', 'Ferritina sérica', '{"escrito": true}',
                                                           gen_random_uuid())).id);
  b := pg_temp.guardar('procalcitonina', (app.fn_crear_pendiente(e, 'lab_especial', 'Procalcitonina',
                                                                '{"escrito": true}', gen_random_uuid())).id);
  -- En su segundo tiempo (recabar), como en la app.
  perform app.fn_pendiente_solicitar(a, gen_random_uuid());
  perform app.fn_pendiente_solicitar(b, gen_random_uuid());
  assert pg_temp.error_de(format('select app.fn_decidir_pendiente(%L, %L, null)', a, 'hecho'))
         like 'P0001: Captura el resultado con el día de la toma, o toma foto del reporte%';
  -- Ni con espacios ni con el «Hecho» de un toque.
  assert pg_temp.error_de(format('select app.fn_decidir_pendiente(%L, %L, %L)', a, 'hecho', '   '))
         like 'P0001:%';
  assert pg_temp.error_de(format('select app.fn_resolver_pendiente(%L)', a)) like 'P0001:%';
  assert (pg_temp.p(a)).estado = 'abierto' and (pg_temp.p(b)).estado = 'abierto';
end $$;

-- ── 1b. Con su resultado: queda en SU pendiente, con dos abiertos ─────────────────────
do $$
declare a uuid := pg_temp.k('ferritina'); b uuid := pg_temp.k('procalcitonina'); r jsonb; h jsonb; x jsonb;
begin
  -- Solo con texto ya no (pedido 98): sin día de la toma no llegaba a Laboratorios.
  assert pg_temp.error_de(format('select app.fn_decidir_pendiente(%L, %L, %L)', a, 'hecho', 'Ferritina 480 ng/mL')) like 'P0001:%';
  perform pg_temp.ferritina(a, '480');
  assert (pg_temp.p(a)).estado = 'resuelto' and (pg_temp.p(a)).cierre_decision = 'hecho';
  assert (pg_temp.p(a)).cierre_nota = 'Ferritina sérica 480 ng/mL';
  assert (pg_temp.p(b)).estado = 'abierto' and (pg_temp.p(b)).cierre_nota is null, 'la otra sigue abierta, sin nada';
  r := pg_temp.res(a);
  assert r ->> 'nota' = 'Ferritina sérica 480 ng/mL', r::text;
  assert pg_temp.res(b) is null;
  -- El historial de la ficha lo trae en su renglón (y su «resultado»).
  h := app.historial_pendientes(pg_temp.k('e'));
  select o into x from jsonb_array_elements(h -> 'otros') o where o ->> 'id' = a::text;
  assert x ->> 'cierre_nota' = 'Ferritina sérica 480 ng/mL' and x -> 'resultado' ->> 'nota' = 'Ferritina sérica 480 ng/mL', x::text;
  -- «Pendientes de hoy» también.
  select o into x from jsonb_array_elements(app.pendientes_de_hoy() -> 'pedidos') o where o ->> 'id' = a::text;
  assert x -> 'resultado' ->> 'nota' = 'Ferritina sérica 480 ng/mL', x::text;
end $$;

-- ── 1c. Con solo la foto del reporte (ya subida); una a medio subir no cuenta ──
do $$
declare e uuid := pg_temp.k('e'); b uuid := pg_temp.k('procalcitonina'); archivo uuid; r jsonb;
begin
  archivo := pg_temp.reservar_foto(e, b);
  assert pg_temp.error_de(format('select app.fn_decidir_pendiente(%L, %L, null)', b, 'hecho')) like 'P0001:%',
         'reservada pero sin subir: todavía no hay foto';
  perform pg_temp.confirmar_foto(archivo);
  perform app.fn_decidir_pendiente(b, 'hecho', null);
  assert (pg_temp.p(b)).estado = 'resuelto' and (pg_temp.p(b)).cierre_nota = 'Solo foto: no cuenta para los avisos';
  r := pg_temp.res(b);
  assert (r ->> 'fotos')::int = 1, r::text;
  assert pg_temp.fotos(pg_temp.k('ferritina')) = 0, 'la foto no se fue al otro';
end $$;

-- ── 1d. «No aplica» sigue su camino con motivo; deshacer y volver a cerrar pide resultado ─
do $$
declare e uuid := pg_temp.k('e'); c uuid; d jsonb; nuevo uuid;
begin
  c := (app.fn_crear_pendiente(e, 'lab_especial', 'Dímero D', '{"escrito": true}', gen_random_uuid())).id;
  perform app.fn_decidir_pendiente(c, 'no_aplica', 'Ya no se requiere');
  assert (pg_temp.p(c)).estado = 'cancelado' and (pg_temp.p(c)).cierre_decision = 'no_aplica';
  -- Deshacer el cierre con resultado abre uno nuevo encadenado, y ese también pide su resultado.
  d := app.fn_deshacer_pendiente(pg_temp.k('ferritina'));
  nuevo := (d -> 'pendiente' ->> 'id')::uuid;
  assert (pg_temp.p(nuevo)).estado = 'abierto' and (pg_temp.p(nuevo)).tipo = 'lab_especial', d::text;
  assert pg_temp.error_de(format('select app.fn_decidir_pendiente(%L, %L, null)', nuevo, 'hecho')) like 'P0001:%';
  perform pg_temp.ferritina(nuevo, '510');
  assert (pg_temp.p(pg_temp.k('ferritina'))).cierre_nota = 'Ferritina sérica 480 ng/mL', 'lo cerrado no se toca';
end $$;

-- ── 2. Curación suelta: con y sin foto ─────────────────────────────────────────
do $$
declare e uuid := pg_temp.k('e'); sin uuid; con uuid; archivo uuid; r jsonb; h jsonb; x jsonb;
begin
  sin := (app.fn_crear_pendiente(e, 'curacion', 'Curación de herida quirúrgica', '{"escrito": true}',
                                 gen_random_uuid())).id;
  con := (app.fn_crear_pendiente(e, 'curacion', 'Curación del pie izquierdo', '{"escrito": true}',
                                 gen_random_uuid())).id;
  -- Sin foto: un toque, como siempre.
  perform app.fn_resolver_pendiente(sin);
  assert (pg_temp.p(sin)).estado = 'resuelto';
  -- Con foto, tomada desde el aviso «Foto» DESPUÉS de cerrarla.
  perform app.fn_resolver_pendiente(con);
  archivo := pg_temp.reservar_foto(e, con);
  perform pg_temp.confirmar_foto(archivo);
  assert pg_temp.fotos(con) = 1 and pg_temp.fotos(sin) = 0;
  assert (pg_temp.res(con) ->> 'fotos')::int = 1, pg_temp.res(con)::text;
  assert pg_temp.res(sin) ->> 'fotos' is null, pg_temp.res(sin)::text;
  h := app.historial_pendientes(e);
  select o into x from jsonb_array_elements(h -> 'otros') o where o ->> 'id' = con::text;
  assert jsonb_array_length(x -> 'fotos') = 1, x::text;
  select o into x from jsonb_array_elements(h -> 'otros') o where o ->> 'id' = sin::text;
  assert jsonb_array_length(x -> 'fotos') = 0, x::text;
  perform pg_temp.guardar('curacion_con', con);
  -- 0979 (p9): cualquier pendiente lleva su foto de evidencia (p. ej. transfundir).
  sin := (app.fn_crear_pendiente(e, 'transfundir', 'Transfundir 1 PG', '{"escrito": true}', gen_random_uuid())).id;
  perform pg_temp.reservar_foto(e, sin);
end $$;

-- ── 3. La unidad vecina no ve ni toca nada ─────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000650d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000650c9');
do $$
declare eb uuid; lb uuid;
begin
  assert not exists (select from public.pendientes where estancia_id = pg_temp.k('e'));
  assert not exists (select from public.adjuntos where pendiente_id = pg_temp.k('curacion_con'));
  -- No cierra ni fotografía lo de A.
  assert pg_temp.error_de(format('select app.fn_decidir_pendiente(%L, %L, %L)', pg_temp.k('procalcitonina'),
                                 'hecho', 'Intento ajeno')) like 'P0002:%';
  assert pg_temp.error_de(format('select pg_temp.reservar_foto(%L, %L)', pg_temp.k('e'), pg_temp.k('curacion_con')))
         like 'P0002:%';
  -- En su propio piso la regla es la misma.
  eb := pg_temp.ingresar('Vecino', '6500000009');
  lb := (app.fn_crear_pendiente(eb, 'lab_especial', 'Ferritina sérica', '{"escrito": true}', gen_random_uuid())).id;
  assert pg_temp.error_de(format('select app.fn_decidir_pendiente(%L, %L, null)', lb, 'hecho')) like 'P0001:%';
  perform pg_temp.ferritina(lb, '90');
end $$;
-- Y en A nada cambió por la vecina.
reset role;
do $$
begin
  assert (pg_temp.p(pg_temp.k('procalcitonina'))).cierre_nota = 'Solo foto: no cuenta para los avisos';
  assert pg_temp.fotos(pg_temp.k('curacion_con')) = 1;
  assert (pg_temp.p(pg_temp.k('ferritina'))).cierre_nota = 'Ferritina sérica 480 ng/mL';
end $$;

rollback;
