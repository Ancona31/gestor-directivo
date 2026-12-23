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
create or replace function pg_temp.prog(n text) returns uuid
language sql security definer as $$
  select id from public.pendientes where estancia_id = pg_temp.k(n) and tipo = 'programar_cirugia' and estado = 'abierto' $$;
-- Protocolo completo: nace «Programar cirugía», listo.
create or replace function pg_temp.completar(n text) returns void
language plpgsql as $$
begin
  perform app.fn_capturar_laboratorios(pg_temp.k(n), 13, 12, 250000, 100, null, now() - interval '1 hour', 'prequirurgico', null,
                                       gen_random_uuid());
  perform app.fn_resolver_pendiente(p.id, 'Ya está') from public.pendientes p
   where p.estancia_id = pg_temp.k(n) and p.estado = 'abierto' and p.tipo in ('ecg', 'rx_torax', 'rx_lesion');
  perform app.fn_capturar_valoracion(pg_temp.k(n), 'vpa', 'apto', (now() at time zone 'America/Tijuana')::date, null, null,
                                     gen_random_uuid(), null);
  assert pg_temp.prog(n) is not null, n || ': debía quedar listo';
end $$;
create or replace function pg_temp.detener(n text) returns jsonb
language sql as $$ select app.fn_detener_programar(pg_temp.prog(n), 'material') $$;
-- Los de material de un paciente: «estado/fase» («elegir», «confirmar»), con «*» el que lleva la detención viva.
create or replace function pg_temp.fases(n text) returns text[]
language sql security definer as $$
  select array_agg(p.estado || '/' || case when p.estado <> 'abierto' then coalesce(p.cierre_nota, '')
                     when exists (select from public.pendiente_solicitudes s
                                   where s.pendiente_id = p.id and s.deshecha_en is null) then 'confirmar' else 'elegir' end
                   || case when exists (select from public.programar_detenciones d
                                         where d.pendiente_id = p.id and d.terminada_en is null
                                           and d.id = (p.datos ->> 'detencion_id')::uuid) then '*' else '' end
                   order by p.estado, p.cierre_nota, p.datos ? 'escrito')
    from public.pendientes p where p.estancia_id = pg_temp.k(n) and p.tipo = 'material_osteosintesis' $$;
create or replace function pg_temp.abierto(n text) returns uuid
language sql security definer as $$
  select id from public.pendientes where estancia_id = pg_temp.k(n) and tipo = 'material_osteosintesis' and estado = 'abierto' $$;
-- Las detenciones de un paciente, como las lee la ficha.
create or replace function pg_temp.espera(n text) returns jsonb
language sql as $$
  select app.censo_fila(e) #> '{programar,detenciones}' from public.estancias e where e.id = pg_temp.k(n) $$;
-- El pedido y lo del proveedor, para comprobar que «Ya llegó» no los toca.
create or replace function pg_temp.pedido(n text) returns jsonb
language sql as $$ select app.pedido_material(null, pg_temp.k(n)) $$;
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
  -- Ya guardado y con fecha, quien no es jefatura no lo cambia (1293).
  assert pg_temp.pista_de(format('select pg_temp.pedir(%L, %s)', 'fecha', j ->> 'version')) = 'P0001:solo_jefatura';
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
-- ═══ «Algo lo detiene · Material no disponible» (0451) con el flujo de elegir ═══════════════════════════════════
set local role authenticated;
select pg_temp.como('d6');
select pg_temp.ingresar(x.n, x.nss) from (values ('nuevo', '9000000102'), ('ya', '9000000110'), ('liga', '9000000128'),
  ('escrito', '9000000136'), ('deshace', '9000000144'), ('programa', '9000000151'), ('egresa', '9000000169'),
  ('legado', '9000000177'), ('varios', '9000000185')) x (n, nss);
select pg_temp.completar(n) from unnest(array['nuevo', 'ya', 'liga', 'escrito', 'deshace', 'programa', 'egresa', 'legado', 'varios']) n;

-- ── 7. Sin elegir: nace «Elegir»; guardarlo no quita la espera, solo «Ya llegó»; los días no se reinician ───────
select pg_temp.detener('nuevo');
reset role;
alter table public.programar_detenciones disable trigger solo_terminar;
update public.programar_detenciones set creado_en = creado_en - interval '3 days' where estancia_id = pg_temp.k('nuevo');
alter table public.programar_detenciones enable trigger solo_terminar;
set local role authenticated;
do $$
declare
  v_desde text := pg_temp.espera('nuevo') #>> '{0,desde}';
  v_confirma uuid;
  a jsonb;
begin
  assert pg_temp.fases('nuevo') = array['abierto/elegir*'], pg_temp.fases('nuevo')::text;
  perform pg_temp.pedir('nuevo');
  assert (pg_temp.fases('nuevo'))[1] = 'abierto/confirmar*' and (pg_temp.fases('nuevo'))[2] like 'resuelto/Material solicitado%'
     and array_length(pg_temp.fases('nuevo'), 1) = 2, pg_temp.fases('nuevo')::text;
  v_confirma := pg_temp.abierto('nuevo');
  assert jsonb_array_length(pg_temp.espera('nuevo')) = 1 and pg_temp.espera('nuevo') #>> '{0,desde}' = v_desde
     and pg_temp.espera('nuevo') #>> '{0,pendiente_id}' = v_confirma::text, pg_temp.espera('nuevo')::text;
  assert (pg_temp.solicitado('nuevo') ->> 'solicitado')::boolean, '0642';
  assert (pg_temp.resultados('nuevo'))[1] -> 'material' ? 'folio', 'elegido: con su folio';

  -- Caso 1: cambiar el material mientras se espera, dos veces y por otra persona: lo mismo.
  for i in 1 .. 2 loop
    perform pg_temp.como(case i when 1 then 'd7' else 'd5' end);
    perform pg_temp.pedir('nuevo', (pg_temp.pedido('nuevo') ->> 'version')::int);
    assert pg_temp.abierto('nuevo') = v_confirma and array_length(pg_temp.fases('nuevo'), 1) = 2, pg_temp.fases('nuevo')::text;
    assert pg_temp.espera('nuevo') #>> '{0,desde}' = v_desde, 'sigue con sus días';
  end loop;

  -- Caso 5: «Ya llegó» lo cierra y quita la espera; el pedido y lo del proveedor, igual. Aquí, el médico de base.
  a := pg_temp.pedido('nuevo');
  perform app.fn_resolver_pendiente(v_confirma, 'Ya llegó el material');
  assert pg_temp.abierto('nuevo') is null and pg_temp.espera('nuevo') = '[]', pg_temp.espera('nuevo')::text;
  assert pg_temp.pedido('nuevo') = a, 'no toca el pedido';
  assert (select r -> 'llegada' = 'true' and not r ? 'material' from public.pendientes p, app.resultado_de_pendiente(p) r where p.id = v_confirma);

  -- «Deshacer» de «Ya llegó»: regresa el pendiente y la espera, con su fecha.
  perform app.fn_deshacer_pendiente(v_confirma);
  assert pg_temp.espera('nuevo') #>> '{0,desde}' = v_desde and 'abierto/confirmar*' = any (pg_temp.fases('nuevo')),
         pg_temp.fases('nuevo')::text || pg_temp.espera('nuevo')::text;
  perform pg_temp.pedir('nuevo', (pg_temp.pedido('nuevo') ->> 'version')::int);
  assert 'abierto/confirmar*' = any (pg_temp.fases('nuevo')), 'sigue esperando';
  -- Los tres roles: ahora la jefatura.
  perform set_config('request.jwt.claim.sub', pg_temp.u('f1')::text, true),
          set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true);
  perform app.fn_resolver_pendiente(pg_temp.abierto('nuevo'), 'Ya llegó el material');
  assert pg_temp.espera('nuevo') = '[]';
  perform pg_temp.como('d6');
end $$;

-- ── 8. Ya elegido: nace directo en «confirmar», con la solicitud de antes ───────────────────────────────────────
do $$
declare
  a jsonb;
begin
  perform pg_temp.pedir('ya');
  a := pg_temp.solicitado('ya');
  perform pg_temp.como('d7');
  perform pg_temp.detener('ya');
  assert 'abierto/confirmar*' = any (pg_temp.fases('ya')) and array_length(pg_temp.fases('ya'), 1) = 2, pg_temp.fases('ya')::text;
  assert pg_temp.solicitado('ya') - 'pendiente_id' = a - 'pendiente_id', 'quién y cuándo se pidió no cambian';
  assert exists (select from jsonb_array_elements(app.solicitudes_de_pendientes()) x where x ->> 'pendiente_id' = pg_temp.abierto('ya')::text);
  perform app.fn_resolver_pendiente(pg_temp.abierto('ya'), 'Ya llegó el material · en ceye');
  assert pg_temp.espera('ya') = '[]' and pg_temp.abierto('ya') is null;
  perform pg_temp.como('d6');
end $$;

-- ── 9. Con un «Elegir» ya abierto (del ingreso o escrito a mano): se liga, no se duplica (caso 2) ───────────────
do $$
declare
  v uuid := (app.fn_contestar_material(pg_temp.k('liga'), true) ->> 'pendiente_id')::uuid;
  w uuid := (app.fn_crear_pendiente(pg_temp.k('escrito'), 'material_osteosintesis', 'Placa de prueba', '{"escrito": true}', gen_random_uuid())).id;
begin
  assert pg_temp.detener('liga') ->> 'pendiente_id' = v::text and pg_temp.fases('liga') = array['abierto/elegir*'];
  assert pg_temp.detener('escrito') ->> 'pendiente_id' = w::text and pg_temp.fases('escrito') = array['abierto/elegir*'];
  perform pg_temp.pedir('escrito');
  assert 'abierto/confirmar*' = any (pg_temp.fases('escrito')) and array_length(pg_temp.fases('escrito'), 1) = 2;
  -- Dos abiertos: elegir cierra los dos y queda uno solo de confirmar.
  perform app.fn_crear_pendiente(pg_temp.k('varios'), 'material_osteosintesis', x, '{"escrito": true}', gen_random_uuid())
    from unnest(array['Placa', 'Clavo']) x;
  perform pg_temp.detener('varios');
  perform app.fn_contestar_material(pg_temp.k('varios'), true);
  perform pg_temp.pedir('varios');
  assert (select count(*) from unnest(pg_temp.fases('varios')) x where x like 'abierto%') = 1
     and 'abierto/confirmar*' = any (pg_temp.fases('varios')) and jsonb_array_length(pg_temp.espera('varios')) = 1, pg_temp.fases('varios')::text;
end $$;

-- ── 10. Caso 4: deshacer la detención, programar o egresar no dejan un «confirmar» huérfano ─────────────────────
do $$
declare
  d uuid := (pg_temp.detener('deshace') ->> 'detencion_id')::uuid;
begin
  perform pg_temp.pedir('deshace');
  perform app.fn_quitar_detencion(d);
  assert pg_temp.abierto('deshace') is null and pg_temp.espera('deshace') = '[]', pg_temp.fases('deshace')::text;
  assert (pg_temp.solicitado('deshace') ->> 'solicitado')::boolean, 'lo elegido se queda';
  -- La que se ligó al «Elegir» del ingreso: deshacerla lo deja como estaba.
  perform app.fn_quitar_detencion((pg_temp.espera('liga') #>> '{0,id}')::uuid);
  assert pg_temp.fases('liga') = array['abierto/elegir'] and pg_temp.espera('liga') = '[]', pg_temp.fases('liga')::text;
  perform pg_temp.pedir('liga');
  assert pg_temp.abierto('liga') is null, 'sin detención, elegir lo cierra y no se confirma nada';

  perform pg_temp.detener('programa');
  perform pg_temp.pedir('programa');
  perform pg_temp.detener('egresa');
  perform pg_temp.pedir('egresa');
  perform app.fn_egresar_censo(pg_temp.k('egresa'), p_tipo => 'alta', p_medio => 'propios_medios', p_pendientes => 'resueltos');
  assert pg_temp.abierto('egresa') is null and not exists (select from public.programar_detenciones x
            where x.estancia_id = pg_temp.k('egresa') and x.terminada_en is null), pg_temp.fases('egresa')::text;
end $$;
reset role;
insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado, diagnostico_texto,
                             procedimiento_planeado_texto, requiere_material)
  select e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', 'programada', 'Fractura de prueba', 'Osteosíntesis', true
    from public.estancias e where e.id = pg_temp.k('programa');
set local role authenticated;
do $$
begin
  assert pg_temp.abierto('programa') is null and 'cancelado/Cirugía programada' = any (pg_temp.fases('programa')), pg_temp.fases('programa')::text;
  assert not exists (select from public.programar_detenciones x where x.estancia_id = pg_temp.k('programa') and x.terminada_en is null);
  assert (pg_temp.solicitado('programa') ->> 'solicitado')::boolean;
end $$;

-- ── 11. Caso 7: el «Confirmar que llegó» de antes, sin detención y con ella ─────────────────────────────────────
reset role;
alter table public.pendiente_solicitudes disable trigger material_solicitado;
set local role authenticated;
select app.fn_pendiente_solicitar((app.fn_contestar_material(pg_temp.k('legado'), true) ->> 'pendiente_id')::uuid, gen_random_uuid());
reset role;
alter table public.pendiente_solicitudes enable trigger material_solicitado;
set local role authenticated;
do $$
declare
  v uuid := pg_temp.abierto('legado');
begin
  assert pg_temp.fases('legado') = array['abierto/confirmar'];
  assert pg_temp.detener('legado') ->> 'pendiente_id' = v::text and pg_temp.fases('legado') = array['abierto/confirmar*'];
  perform app.fn_resolver_pendiente(v, 'Ya llegó el material');
  assert pg_temp.abierto('legado') is null and pg_temp.espera('legado') = '[]';
  -- Sin detención, igual que siempre.
  perform app.fn_deshacer_pendiente(v);
  perform app.fn_quitar_detencion((pg_temp.espera('legado') #>> '{0,id}')::uuid);
  assert pg_temp.fases('legado') = array['abierto/confirmar', 'resuelto/Ya llegó el material'], pg_temp.fases('legado')::text;
  perform app.fn_resolver_pendiente(pg_temp.abierto('legado'), 'Ya llegó el material');
  assert pg_temp.abierto('legado') is null;
end $$;

-- ── 12. Caso 6: Quirófano, al suspender por falta de material, no crea detención; con causa del paciente, de «otro» ──
reset role;
do $$
declare
  v uuid := pg_temp.prog('ya');
begin
  assert v is not null;
  assert exists (select from app.causas_oficiales() c where c.texto ~* 'insumo|material')
     and not exists (select from app.causas_oficiales() c where c.texto ~* 'insumo|material'
                        and app.quirofano_detener_por_causa(pg_temp.k('ya'), pg_temp.u('b1'), 'suspendida', c.clave, pg_temp.u('c6')) is not null);
  assert (select count(*) from public.programar_detenciones where estancia_id = pg_temp.k('ya') and terminada_en is null) = 0;
  perform app.quirofano_detener_por_causa(pg_temp.k('ya'), pg_temp.u('b1'), 'suspendida', 'patologia_agregada', pg_temp.u('c6'));
  assert (select motivo from public.programar_detenciones where estancia_id = pg_temp.k('ya') and terminada_en is null) = 'otro';
end $$;

-- ── 13. La vecina: el mismo recorrido en lo suyo, y nada de A ───────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como('d8');
do $$
begin
  assert not exists (select from public.programar_detenciones);
  assert pg_temp.pista_de(format('select app.fn_detener_programar(%L, %L)', pg_temp.prog('escrito'), 'material')) like 'P0002:%';
  assert pg_temp.pista_de(format('select app.fn_resolver_pendiente(%L)', pg_temp.abierto('escrito'))) like 'P0002:%';
  perform pg_temp.completar('vecino');
  perform pg_temp.detener('vecino');
  assert 'abierto/confirmar*' = any (pg_temp.fases('vecino')), 'el suyo ya estaba elegido';
  perform app.fn_resolver_pendiente(pg_temp.abierto('vecino'), 'Ya llegó el material');
  assert pg_temp.espera('vecino') = '[]' and 'abierto/confirmar*' = any (pg_temp.fases('escrito')), 'el de A sigue esperando';
end $$;

reset role;
rollback;
