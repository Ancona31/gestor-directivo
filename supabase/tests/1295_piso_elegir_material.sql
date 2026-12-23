-- Pruebas de 1295 (Piso: elegir el material). Dos unidades: A (a1/b1): jefa e1, médico de base c5, residentes c6 y
-- c7; B (a2/b2), la vecina: jefe e2 y residente c8. Todo inventado.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.pista_de(consulta text) returns text
language plpgsql as $$
declare
  h text;
begin
  begin
    execute consulta;
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    return sqlstate || ':' || coalesce(h, '');
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001295' || n)::uuid $$;
create or replace function pg_temp.como(n text) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.u(n)::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true)
$$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.ingresar(n text, nss text) returns uuid
language sql as $$
  insert into k values (n, (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Paciente ' || n, p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR',
    p_diagnostico_texto => 'Fractura de prueba', p_ingreso_en => now() - interval '1 day', p_comorbilidades => '{}',
    p_sin_alergias_conocidas => true, p_anticoagulante => false, p_requiere_protocolo => true) ->> 'estancia_id')::uuid)
  returning id
$$;
create or replace function pg_temp.pedir(n text, p_version integer default null) returns jsonb
language sql as $$
  select app.fn_pedir_material(null, pg_temp.k(n), '[{"renglones":[{"tipo":"pieza","clave":"060.725.1642"}]}]', null, p_version)
$$;
-- «estado:nota» de los pendientes de material de un paciente, sin RLS.
create or replace function pg_temp.pendientes(n text) returns text[]
language sql security definer as $$
  select array_agg(p.estado || ':' || coalesce(p.cierre_nota, '') order by p.creado_en, p.estado, p.cierre_nota)
    from public.pendientes p where p.estancia_id = pg_temp.k(n) and p.tipo = 'material_osteosintesis'
$$;
create or replace function pg_temp.solicitado(n text) returns jsonb
language sql security definer as $$ select app.material_solicitado_de(e) from public.estancias e where e.id = pg_temp.k(n) $$;
create or replace function pg_temp.estado(n text) returns text
language sql as $$ select app.pedido_material(null, pg_temp.k(n)) ->> 'estado' $$;

insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 40, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous) select pg_temp.u(x), x like 'd%'
  from unnest(array['f1', 'f2', 'd5', 'd6', 'd7', 'd8']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefa A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe B', pg_temp.u('f2')),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Cinco', null),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Seis', null),
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Siete', null),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Residente Ocho', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  values (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '12950005');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'R2'),
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b1'), 'R3'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'R2');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado)
  select pg_temp.u('d' || n), p.servicio_id, p.unidad_id, 'personal', p.id, true, false, 'pin', true
    from unnest(array['5', '6', '7', '8']) n join public.personal p on p.id = pg_temp.u('c' || n);
grant execute on all functions in schema pg_temp to public;
grant select, insert on k to authenticated;

create or replace function pg_temp.texto(p_id uuid) returns text
language sql security definer as $$ select app.texto_breve_pendiente(p) from public.pendientes p where p.id = p_id $$;
-- El resultado de los pendientes de material de un paciente, como lo lee quien está en la sesión (historial).
create or replace function pg_temp.resultados(n text) returns jsonb[]
language sql as $$
  select array_agg(x -> 'resultado' order by x ->> 'creado_en', x ->> 'descripcion')
    from jsonb_array_elements(app.historial_pendientes(pg_temp.k(n)) -> 'otros') x
   where x ->> 'tipo' = 'material_osteosintesis'
$$;
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
select pg_temp.como('d8');
select pg_temp.ingresar('vecino', '9000000094');
select pg_temp.como('d6');
select pg_temp.ingresar(x.n, x.nss) from (values ('elige', '9000000011'), ('dos', '9000000029'), ('viejo', '9000000037'),
  ('ninguno', '9000000045'), ('fecha', '9000000052')) x (n, nss);

-- ── 1. «Sí» en el ingreso → pendiente → elegir sin imprimir → cumplido; imprimir después es opcional ────────────
do $$
declare
  v_p uuid := (app.fn_contestar_material(pg_temp.k('elige'), true) ->> 'pendiente_id')::uuid;
  r jsonb;
begin
  assert pg_temp.texto(v_p) = 'Elegir material de osteosíntesis';
  assert app.resultado_de_pendiente((select p from public.pendientes p where p.id = v_p)) is null, 'abierto, sin resultado';
  assert not (pg_temp.solicitado('elige') ->> 'solicitado')::boolean;
  perform pg_temp.pedir('elige');
  assert (select estado = 'resuelto' and cierre_decision = 'hecho' from public.pendientes where id = v_p), 'guardar lo cierra';
  assert (pg_temp.solicitado('elige') ->> 'solicitado')::boolean, '0642: guardado es solicitado, sin imprimir';
  r := (pg_temp.resultados('elige'))[1];
  assert r -> 'material' = '{"folio": 1}', r::text;

  perform app.fn_marcar_vale_impreso(null, pg_temp.k('elige'));
  r := (pg_temp.resultados('elige'))[1] -> 'material';
  assert r ->> 'folio' = '1' and r ->> 'impreso_en' is not null, r::text;
  -- Cambiar el material no abre nada ni pierde lo impreso.
  perform pg_temp.pedir('elige', (app.pedido_material(null, pg_temp.k('elige')) ->> 'version')::int);
  assert (select count(*) from public.pendientes where estancia_id = pg_temp.k('elige') and tipo = 'material_osteosintesis') = 1;
  assert (pg_temp.resultados('elige'))[1] -> 'material' ->> 'folio' = '1';
end $$;

-- ── 2. Dos pendientes, un solo pedido; sin pendiente previo también queda dicho ─────────────────────────────────
do $$
begin
  perform app.fn_crear_pendiente(pg_temp.k('dos'), 'material_osteosintesis', x, '{"escrito": true}', gen_random_uuid())
    from unnest(array['Placa de prueba', 'Clavo de prueba']) x;
  perform pg_temp.pedir('dos');
  assert (select array_agg(x -> 'material') from unnest(pg_temp.resultados('dos')) x) = array['{"folio": 2}', '{"folio": 2}']::jsonb[],
         pg_temp.resultados('dos')::text;
  assert not (pg_temp.solicitado('ninguno') ->> 'solicitado')::boolean;
  perform pg_temp.pedir('ninguno');
  assert (pg_temp.solicitado('ninguno') ->> 'solicitado')::boolean;
  assert (pg_temp.resultados('ninguno'))[1] -> 'material' = '{"folio": 3}', pg_temp.resultados('ninguno')::text;
end $$;

-- ── 3. El vale de Piso de antes conserva su solicitud: no toma el folio del pedido que vino después ─────────────
do $$
begin
  perform app.fn_pendiente_solicitar((app.fn_contestar_material(pg_temp.k('viejo'), true) ->> 'pendiente_id')::uuid, gen_random_uuid());
end $$;
reset role;
alter table public.pendientes disable trigger fila_fija;
update public.pendientes set cerrado_en = cerrado_en - interval '1 hour'
 where estancia_id = pg_temp.k('viejo') and tipo = 'material_osteosintesis';
alter table public.pendientes enable trigger fila_fija;
set local role authenticated;
do $$
declare
  r jsonb := (pg_temp.resultados('viejo'))[1];
begin
  assert r -> 'material' is null and r -> 'solicitud' ->> 'modo' = 'sin_imprimir', r::text;
  perform pg_temp.pedir('viejo', (app.pedido_material(null, pg_temp.k('viejo')) ->> 'version')::int);
  r := (pg_temp.resultados('viejo'))[1];
  assert r -> 'material' is null and r ->> 'nota' = 'Material solicitado', r::text;
end $$;

-- ── 4. Otros tipos y lo que no se hizo no traen material ────────────────────────────────────────────────────────
do $$
declare
  v_p uuid := (app.fn_crear_pendiente(pg_temp.k('elige'), 'material_osteosintesis', 'Otra', '{"escrito": true}', gen_random_uuid())).id;
begin
  perform app.fn_decidir_pendiente(v_p, 'no_aplica', 'Repetido');
  assert not (app.resultado_de_pendiente((select p from public.pendientes p where p.id = v_p)) ? 'material');
end $$;

-- ── 5. Con fecha y sin material: quien captura lo elige desde su pendiente (Ángel, 23-dic) ──────────────────────
select app.fn_contestar_material(pg_temp.k('fecha'), true);
reset role;
select app.quirofano_sembrar(pg_temp.u('a1'), pg_temp.u('b1'));
insert into public.salas (id, unidad_id, servicio_id, nombre) values (pg_temp.u('91'), pg_temp.u('a1'), pg_temp.u('b1'), 'Sala 1');
insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, estancia_id, origen, estado, diagnostico_texto,
                             procedimiento_planeado_texto, requiere_material)
  select pg_temp.u('92'), e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', 'programada', 'Fractura de prueba', 'Osteosíntesis', true
    from public.estancias e where e.id = pg_temp.k('fecha');
insert into public.programaciones_quirofano (id, unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, inicio, fin,
                                             cirugia_id, estado)
  select pg_temp.u('93'), pg_temp.u('a1'), pg_temp.u('b1'), h.id, pg_temp.u('91'), current_date + 5, 'matutino',
         now() + interval '5 days', now() + interval '5 days 1 hour', pg_temp.u('92'), 'programada'
    from public.servicios_hospital h where h.unidad_id = pg_temp.u('a1') and h.servicio_argus_id = pg_temp.u('b1') and h.quitado_en is null;
update public.cirugias set programacion_actual_id = pg_temp.u('93') where id = pg_temp.u('92');
set local role authenticated;
do $$
declare
  j jsonb := app.pedido_material(null, pg_temp.k('fecha'));
begin
  assert j ->> 'dia' is null and j ->> 'estado' = 'falta_pedir' and (j ->> 'abierto')::boolean, j::text;
  assert exists (select from public.programaciones_quirofano where cirugia_id = pg_temp.u('92') and liberada_en is null);
  perform pg_temp.pedir('fecha');
  j := app.pedido_material(null, pg_temp.k('fecha'));
  assert j ->> 'dia' = (current_date + 5)::text and j ->> 'estado' = 'solicitado', j::text;
  assert (pg_temp.resultados('fecha'))[1] -> 'material' ? 'folio', pg_temp.resultados('fecha')::text;
  assert (pg_temp.solicitado('fecha') ->> 'solicitado')::boolean;
end $$;

-- ── 6. La vecina lleva su propia cuenta y no ve ni toca nada de A ───────────────────────────────────────────────
select pg_temp.como('d8');
do $$
begin
  perform app.fn_contestar_material(pg_temp.k('vecino'), true);
  perform pg_temp.pedir('vecino');
  assert (pg_temp.resultados('vecino'))[1] -> 'material' = '{"folio": 1}', 'su folio 1, no el de A';
  assert not exists (select from public.pendientes where estancia_id = pg_temp.k('elige'));
  assert not exists (select from public.solicitud_material_pedidos where servicio_id = pg_temp.u('b1'));
  assert pg_temp.pista_de(format('select app.fn_marcar_vale_impreso(null, %L)', pg_temp.k('elige'))) like 'P0002:%';
end $$;
-- Con un renglón de A en la mano, la vecina tampoco saca su material.
reset role;
create temp table ajeno as select p as fila from public.pendientes p
  where p.estancia_id = pg_temp.k('elige') and p.tipo = 'material_osteosintesis' and p.estado = 'resuelto';
grant select on ajeno to authenticated;
set local role authenticated;
do $$
begin
  assert not (app.resultado_de_pendiente((select fila from ajeno)) ? 'material'), 'la RLS lo esconde';
end $$;

reset role;
rollback;
