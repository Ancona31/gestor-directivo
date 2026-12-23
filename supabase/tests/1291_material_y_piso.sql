-- Pruebas de 1291 y 1292 (Material: lo que pedir desde el panel deja en Piso, el vale impreso y «No
-- requiere» tras un «Sí» por error). Dos unidades: A (a1/b1): jefa e1, médico de base c5, residentes c6 y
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001291' || n)::uuid $$;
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
  values (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '12910005');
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

set local role authenticated;
select pg_temp.como('d8');
select pg_temp.ingresar('vecino', '9000000094');
select app.fn_contestar_material(pg_temp.k('vecino'), true);
select pg_temp.como('d6');
select pg_temp.ingresar(x.n, x.nss) from (values ('dos', '9000000011'), ('reabierto', '9000000029'), ('llego', '9000000037'),
  ('ninguno', '9000000045'), ('error', '9000000052'), ('ajeno', '9000000060')) x (n, nss);

-- ── 1. Dos pendientes de material abiertos: pedir los cierra a los dos ──────────────────────────
do $$
declare
  r jsonb;
begin
  perform app.fn_crear_pendiente(pg_temp.k('dos'), 'material_osteosintesis', x, '{"escrito": true}', gen_random_uuid())
    from unnest(array['Placa de prueba', 'Clavo de prueba']) x;
  assert pg_temp.pendientes('dos') = array['abierto:', 'abierto:'], pg_temp.pendientes('dos')::text;
  r := pg_temp.pedir('dos');
  assert (r ->> 'folio')::int = 1, r::text;
  assert pg_temp.pendientes('dos') = array_fill('resuelto:Material solicitado · vale M-000001'::text, array[2]), pg_temp.pendientes('dos')::text;
  assert (select count(*) from public.pendiente_solicitudes s
           where s.estancia_id = pg_temp.k('dos') and s.deshecha_en is null and s.registrada_por = pg_temp.u('c6')) = 2;
end $$;

-- ── 2. Reabierto con «Deshacer», o esperando «Confirmar que llegó»: también se cierra ───────────
do $$
declare
  p uuid := (app.fn_contestar_material(pg_temp.k('reabierto'), true) ->> 'pendiente_id')::uuid;
begin
  perform app.fn_pendiente_solicitar(p, gen_random_uuid());
  perform app.fn_deshacer_pendiente(p);
  assert pg_temp.pendientes('reabierto') = array['abierto:', 'resuelto:Material solicitado'], pg_temp.pendientes('reabierto')::text;
  assert exists (select from public.pendiente_solicitudes s join public.pendientes x on x.id = s.pendiente_id
                  where x.estancia_id = pg_temp.k('reabierto') and x.estado = 'abierto' and s.heredada_de is not null);
  perform pg_temp.pedir('reabierto');
  assert pg_temp.pendientes('reabierto') = array['resuelto:Material solicitado', 'resuelto:Material solicitado · vale M-000002'],
         pg_temp.pendientes('reabierto')::text;
  assert (pg_temp.solicitado('reabierto') ->> 'solicitado')::boolean;
end $$;
-- Como los de antes de 0642: con su solicitud y todavía abiertos.
reset role;
alter table public.pendiente_solicitudes disable trigger material_solicitado;
set local role authenticated;
select app.fn_pendiente_solicitar((app.fn_contestar_material(pg_temp.k('llego'), true) ->> 'pendiente_id')::uuid, gen_random_uuid());
reset role;
alter table public.pendiente_solicitudes enable trigger material_solicitado;
set local role authenticated;
do $$
begin
  assert pg_temp.pendientes('llego') = array['abierto:'];
  perform pg_temp.pedir('llego');
  assert pg_temp.pendientes('llego') = array['resuelto:Material solicitado · vale M-000003'], pg_temp.pendientes('llego')::text;
end $$;

-- ── 3. Sin pendiente previo: Piso lee que ya se solicitó ────────────────────────────────────────
do $$
declare
  j jsonb;
  r jsonb;
begin
  assert pg_temp.pendientes('ninguno') is null and not (pg_temp.solicitado('ninguno') ->> 'solicitado')::boolean;
  r := pg_temp.pedir('ninguno');
  j := pg_temp.solicitado('ninguno');
  assert (j ->> 'solicitado')::boolean and j ->> 'por' = 'Residente Seis' and j ->> 'material' = 'Material a medida', j::text;
  assert pg_temp.pendientes('ninguno') = array['resuelto:Material solicitado · vale M-000004'], pg_temp.pendientes('ninguno')::text;
  -- Cambiar el pedido no deja otro.
  perform pg_temp.pedir('ninguno', (r ->> 'version')::int);
  assert cardinality(pg_temp.pendientes('ninguno')) = 1;
end $$;

-- ── 4. El vale impreso ──────────────────────────────────────────────────────────────────────────
do $$
declare
  a jsonb := app.pedido_material(null, pg_temp.k('ninguno'));
  b jsonb;
begin
  assert a ? 'impreso_en' and a -> 'impreso_en' = 'null', a::text;
  -- También lo imprime un médico de base.
  perform pg_temp.como('d5');
  assert (app.fn_marcar_vale_impreso(null, pg_temp.k('ninguno')) ->> 'folio')::int = 4;
  perform app.fn_marcar_vale_impreso(null, pg_temp.k('ninguno'));
  b := app.pedido_material(null, pg_temp.k('ninguno'));
  assert b ->> 'impreso_en' is not null and b -> 'version' = a -> 'version', 'imprimir no cambia la versión: ' || b;
  assert (select impreso_por from public.solicitud_material_pedidos where folio = 4) = pg_temp.u('c5');
  assert pg_temp.pendientes('ninguno') = array['resuelto:Material solicitado · vale M-000004, impreso'], pg_temp.pendientes('ninguno')::text;
  assert pg_temp.pendientes('llego') = array['resuelto:Material solicitado · vale M-000003'], 'solo el suyo';
  assert pg_temp.pista_de(format('select app.fn_marcar_vale_impreso(null, %L)', pg_temp.k('error'))) = 'P0001:material';
  perform pg_temp.como('d6');
end $$;
reset role;
do $$
begin
  assert app.material_folio(5) = 'M-000005' and app.material_folio(1234567) = 'M-1234567';
end $$;
-- Una cirugía de la estancia, ya en cola y que «requiere» material.
insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado, diagnostico_texto,
                             procedimiento_planeado_texto, requiere_material)
  select e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', 'en_cola', 'Fractura de prueba', 'Osteosíntesis', true
    from public.estancias e where e.id = pg_temp.k('error');
set local role authenticated;

-- ── 5. «No requiere» tras un «Sí» por error ─────────────────────────────────────────────────────
do $$
begin
  perform app.fn_contestar_material(pg_temp.k('error'), true);
  assert pg_temp.estado('error') = 'falta_pedir';
  assert app.fn_material_no_requiere(pg_temp.k('error')) ->> 'estado' = 'no_requiere';
  assert pg_temp.estado('error') = 'no_requiere' and pg_temp.pendientes('error') = array['cancelado:No requiere material'],
         pg_temp.pendientes('error')::text;
  assert not (select requiere_material from public.cirugias where estancia_id = pg_temp.k('error'));
  -- Con pedido ya no: ni el del panel, ni un vale de Piso.
  assert pg_temp.pista_de(format('select app.fn_material_no_requiere(%L)', pg_temp.k('dos'))) = 'P0001:estado';
  perform app.fn_pendiente_solicitar((app.fn_contestar_material(pg_temp.k('error'), true) ->> 'pendiente_id')::uuid, gen_random_uuid());
  assert pg_temp.pista_de(format('select app.fn_material_no_requiere(%L)', pg_temp.k('error'))) = 'P0001:estado';
  -- El «Sí» de otro también lo quita cualquiera del servicio, como en Piso: aquí, un médico de base.
  perform app.fn_contestar_material(pg_temp.k('ajeno'), true);
  perform pg_temp.como('d5');
  assert app.fn_material_no_requiere(pg_temp.k('ajeno')) ->> 'estado' = 'no_requiere';
  perform pg_temp.como('d6');
  perform app.fn_contestar_material(pg_temp.k('ajeno'), true);
  perform app.fn_crear_pendiente(pg_temp.k('ajeno'), 'material_osteosintesis', 'Placa de prueba', '{"escrito": true}', gen_random_uuid());
end $$;
-- El escrito por otra persona, pasados 10 minutos, lo quita la jefatura; lo que no se pudo no deja nada a medias.
reset role;
alter table public.pendientes disable trigger fila_fija;
update public.pendientes set nacio_en = nacio_en - interval '1 hour', creado_en = creado_en - interval '1 hour',
       proceso_desde = proceso_desde - interval '1 hour'
 where estancia_id = pg_temp.k('ajeno') and tipo = 'material_osteosintesis' and estado = 'abierto';
alter table public.pendientes enable trigger fila_fija;
set local role authenticated;
do $$
begin
  perform pg_temp.como('d7');
  assert pg_temp.pista_de(format('select app.fn_material_no_requiere(%L)', pg_temp.k('ajeno'))) = 'P0001:estado', 'otro residente';
  assert pg_temp.estado('ajeno') = 'falta_pedir'
     and (select count(*) from unnest(pg_temp.pendientes('ajeno')) x where x = 'abierto:') = 2, pg_temp.pendientes('ajeno')::text;
  perform pg_temp.como('f1');
  assert app.fn_material_no_requiere(pg_temp.k('ajeno')) ->> 'estado' = 'no_requiere';
end $$;

-- ── 6. La unidad vecina ─────────────────────────────────────────────────────────────────────────
do $$
declare
  q text;
begin
  assert pg_temp.pendientes('vecino') = array['abierto:'], 'lo de A no tocó a la vecina';
  foreach q in array array['f2', 'd8'] loop
    perform pg_temp.como(q);
    assert pg_temp.pista_de(format('select app.fn_marcar_vale_impreso(null, %L)', pg_temp.k('dos'))) like 'P0002:%';
    assert pg_temp.pista_de(format('select app.fn_material_no_requiere(%L)', pg_temp.k('ajeno'))) like 'P0002:%';
    assert pg_temp.pista_de(format('select pg_temp.pedir(%L)', 'dos')) like 'P0002:%';
  end loop;
  -- Su primer vale es el suyo, con su propia cuenta; no marca el de A.
  perform pg_temp.pedir('vecino');
  perform app.fn_marcar_vale_impreso(null, pg_temp.k('vecino'));
  assert pg_temp.pendientes('vecino') = array['resuelto:Material solicitado · vale M-000001, impreso'];
  assert pg_temp.pendientes('dos') = array_fill('resuelto:Material solicitado · vale M-000001'::text, array[2]);
end $$;

reset role;
rollback;
