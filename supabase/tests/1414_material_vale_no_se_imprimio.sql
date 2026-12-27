-- Pruebas de 1414 (Material: «No se imprimió» y «Dejar sin imprimir» en la solicitud). Dos unidades: A (a1/b1): jefa
-- e1, médico de base c5, residentes c6 y c7; B (a2/b2), la vecina: jefe e2 y residente c8. Todo inventado.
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001457' || n)::uuid $$;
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
select pg_temp.pedir('vecino');
select pg_temp.como('d6');
select pg_temp.ingresar(x.n, x.nss) from (values ('uno', '9000000011'), ('dos', '9000000029')) x (n, nss);

select pg_temp.pedir('uno');
select pg_temp.pedir('dos');

-- La clave de una impresión: siempre la misma para el mismo nombre.
create or replace function pg_temp.i(n integer) returns uuid
language sql immutable as $$ select ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create or replace function pg_temp.imprime(n text, clave integer) returns jsonb
language sql as $$ select app.fn_marcar_vale_impreso(null, pg_temp.k(n), pg_temp.i(clave)) $$;
create or replace function pg_temp.vale(n text) returns jsonb
language sql as $$ select app.pedido_material(null, pg_temp.k(n)) $$;
-- «en, por, cuántas» del pedido vivo, de su propio servicio.
create or replace function pg_temp.fila(n text) returns text
language sql security definer as $$
  select format('%s:%s:%s', case when p.impreso_en is null then 'no' else 'si' end,
                right(p.impreso_por::text, 2), jsonb_array_length(p.impresiones))
    from public.solicitud_material_pedidos p join public.solicitudes_material m on m.id = p.solicitud_id
   where m.estancia_id = pg_temp.k(n) and p.anulado_en is null
$$;
grant execute on all functions in schema pg_temp to public;

-- ── 1. Se imprime y se quita: queda sin imprimir, con el material y el pendiente igual ──────────
do $$
declare
  antes jsonb := pg_temp.vale('uno');
  r jsonb;
begin
  assert antes ? 'impresion' and antes -> 'impresion' = 'null', antes::text;
  r := pg_temp.imprime('uno', 1);
  assert r ->> 'impresion' = pg_temp.i(1)::text and (r ->> 'folio')::int = 1, r::text;
  assert pg_temp.vale('uno') ->> 'impresion' = pg_temp.i(1)::text;
  assert pg_temp.pendientes('uno') = array['resuelto:Material solicitado · vale M-000001, impreso'], pg_temp.pendientes('uno')::text;
  -- Repetir la misma (se perdió la respuesta) no anota dos.
  perform pg_temp.imprime('uno', 1);
  assert pg_temp.fila('uno') = 'si:c6:1', pg_temp.fila('uno');
  r := app.fn_quitar_vale_impreso(pg_temp.i(1));
  assert (r ->> 'quitada')::boolean and r -> 'impreso_en' = 'null' and r -> 'impresion' = 'null', r::text;
  assert pg_temp.fila('uno') = 'no::0', pg_temp.fila('uno');
  assert pg_temp.pendientes('uno') = array['resuelto:Material solicitado · vale M-000001'], pg_temp.pendientes('uno')::text;
  assert pg_temp.vale('uno') = antes, 'todo lo demás igual: ' || pg_temp.vale('uno');
  -- Quitarla otra vez no falla ni quita otra.
  assert not (app.fn_quitar_vale_impreso(pg_temp.i(1)) ->> 'quitada')::boolean;
  assert not (app.fn_quitar_vale_impreso(null) ->> 'quitada')::boolean;
  -- La página de antes, sin clave, sigue sirviendo.
  perform app.fn_marcar_vale_impreso(null, pg_temp.k('uno'));
  perform app.fn_quitar_vale_impreso((pg_temp.vale('uno') ->> 'impresion')::uuid);
  assert pg_temp.fila('uno') = 'no::0', pg_temp.fila('uno');
end $$;

-- ── 2. Con varias, vuelve a la anterior; la de otra persona no se quita ─────────────────────────
do $$
declare
  r jsonb;
begin
  perform pg_temp.imprime('uno', 1);
  perform pg_temp.imprime('uno', 2);
  assert pg_temp.fila('uno') = 'si:c6:2';
  r := app.fn_quitar_vale_impreso(pg_temp.i(2));
  assert r ->> 'impresion' = pg_temp.i(1)::text and pg_temp.fila('uno') = 'si:c6:1', r::text;
  assert pg_temp.pendientes('uno') = array['resuelto:Material solicitado · vale M-000001, impreso'];
  -- La imprime también otra residente.
  perform pg_temp.como('d7');
  assert pg_temp.vale('uno') -> 'impresion' = 'null', 'no se le ofrece quitar la de otra persona';
  assert pg_temp.vale('uno') ->> 'impreso_en' is not null;
  assert pg_temp.pista_de(format('select app.fn_quitar_vale_impreso(%L)', pg_temp.i(1))) = 'P0001:material';
  perform pg_temp.imprime('uno', 3);
  assert pg_temp.fila('uno') = 'si:c7:2';
  -- La primera quita la suya: queda la de la otra.
  perform pg_temp.como('d6');
  r := app.fn_quitar_vale_impreso(pg_temp.i(1));
  assert r ->> 'impreso_en' is not null and r -> 'impresion' = 'null' and pg_temp.fila('uno') = 'si:c7:1', r::text;
  assert pg_temp.pendientes('uno') = array['resuelto:Material solicitado · vale M-000001, impreso'];
  assert pg_temp.fila('dos') = 'no::0', 'el de otro paciente, igual';
  -- Quien no captura no imprime ni quita.
  perform set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true);
  assert pg_temp.pista_de(format('select app.fn_quitar_vale_impreso(%L)', pg_temp.i(3))) like '42501:%';
end $$;

-- ── 3. La vecina ni la ve ni la toca, aunque tenga la clave ─────────────────────────────────────
do $$
declare
  r jsonb;
begin
  perform pg_temp.como('d8');
  r := app.fn_quitar_vale_impreso(pg_temp.i(3));
  assert r = '{"quitada": false}', 'no dice nada de la otra: ' || r;
  assert pg_temp.pista_de(format('select app.fn_marcar_vale_impreso(null, %L, %L)', pg_temp.k('uno'), pg_temp.i(9))) like 'P0002:%';
  -- La misma clave en su propio vale es otra impresión.
  assert pg_temp.imprime('vecino', 3) ->> 'impresion' = pg_temp.i(3)::text;
  assert (app.fn_quitar_vale_impreso(pg_temp.i(3)) ->> 'quitada')::boolean;
  assert pg_temp.fila('vecino') = 'no::0', pg_temp.fila('vecino');
  perform pg_temp.como('d7');
  assert pg_temp.fila('uno') = 'si:c7:1', 'la de A, igual: ' || coalesce(pg_temp.fila('uno'), 'nada');
end $$;

-- ── 4. A los 10 minutos ya no se ofrece ─────────────────────────────────────────────────────────
reset role;
update public.solicitud_material_pedidos set impreso_en = now() - interval '11 minutes' where impreso_en is not null;
set local role authenticated;
do $$
begin
  perform pg_temp.como('d7');
  assert pg_temp.vale('uno') -> 'impresion' = 'null' and pg_temp.vale('uno') ->> 'impreso_en' is not null;
end $$;
rollback;
