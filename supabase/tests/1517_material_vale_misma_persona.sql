-- Pruebas de 1517 (Material: el papel del vale y su folio llevan a la misma persona). Dos unidades: A (a1/b1): jefa e1, médicos
-- c5 y c9, residentes c6 (pide e imprime) y c7; B (a2/b2), la vecina: jefe e2 y residente c8. Todo inventado.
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001517' || n)::uuid $$;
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
create or replace function pg_temp.imprime(n text, clave integer, visto jsonb default null) returns jsonb
language sql as $$ select app.fn_marcar_vale_impreso(null, pg_temp.k(n), pg_temp.i(clave), visto) $$;
-- Lo que manda la pantalla: a quién lleva la hoja que se está viendo.
create or replace function pg_temp.papel(n text) returns jsonb
language sql as $$ select jsonb_build_object('persona', app.vale_material(null, pg_temp.k(n)) #> '{solicita,persona}') $$;
-- «en, por, cuántas» del pedido vivo, de su propio servicio.
create or replace function pg_temp.fila(n text) returns text
language sql security definer as $$
  select format('%s:%s:%s', case when p.impreso_en is null then 'no' else 'si' end,
                right(p.impreso_por::text, 2), jsonb_array_length(p.impresiones))
    from public.solicitud_material_pedidos p join public.solicitudes_material m on m.id = p.solicitud_id
   where m.estancia_id = pg_temp.k(n) and p.anulado_en is null
$$;
grant execute on all functions in schema pg_temp to public;

reset role;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
  values (pg_temp.u('c9'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Nueve');
-- Uno de antes de la 1493, sin su matrícula.
set local session_replication_role = replica;
insert into public.medicos_base (personal_id, unidad_id, servicio_id) values (pg_temp.u('c9'), pg_temp.u('a1'), pg_temp.u('b1'));
set local session_replication_role = origin;

-- Pone tratante sin disparadores: tienen sus propias pruebas.
create function pg_temp.tratante(n text, quien text) returns void language plpgsql security definer as $$
begin
  perform set_config('session_replication_role', 'replica', true);
  update public.estancias set medico_tratante_id = case when quien is not null then pg_temp.u(quien) end where id = pg_temp.k(n);
  perform set_config('session_replication_role', 'origin', true);
end $$;
-- A quién guardó el folio.
create function pg_temp.guardada(n text) returns text language sql security definer as $$
  select coalesce(right(p.firma ->> 'persona', 2), 'nadie') from public.solicitud_material_pedidos p
    join public.solicitudes_material m on m.id = p.solicitud_id where m.estancia_id = pg_temp.k(n) and p.anulado_en is null $$;
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
do $$
declare
  v_uno jsonb;
  v_antes text;
begin
  -- ── 1. Cambia el tratante con el vale abierto: no se anota y no queda nada guardado ───────────────
  perform pg_temp.como('d6');
  perform pg_temp.tratante('uno', 'c5'), pg_temp.tratante('dos', 'c5');
  v_uno := pg_temp.papel('uno');
  assert v_uno ->> 'persona' = pg_temp.u('c5')::text, v_uno::text;
  perform pg_temp.tratante('uno', 'c9');
  v_antes := pg_temp.fila('uno');
  assert pg_temp.pista_de(format('select pg_temp.imprime(%L, 1, %L)', 'uno', v_uno)) = 'PT409:conflicto_version';
  assert pg_temp.fila('uno') = v_antes and pg_temp.guardada('uno') = 'nadie', pg_temp.fila('uno');
  -- Con la hoja nueva, sí; y el folio guarda a quien lleva el papel.
  perform pg_temp.imprime('uno', 1, pg_temp.papel('uno'));
  assert pg_temp.guardada('uno') = 'c9' and pg_temp.fila('uno') = 'si:c6:1', pg_temp.fila('uno');

  -- ── 2. Repetir la misma impresión (se perdió la respuesta) no compara ni suma ────────────────────
  perform pg_temp.imprime('uno', 1, v_uno);
  assert pg_temp.guardada('uno') = 'c9' and pg_temp.fila('uno') = 'si:c6:1';

  -- ── 3. Otra persona lo imprimió antes con el tratante de entonces: manda el folio ────────────────
  perform pg_temp.tratante('uno', 'c5');
  perform pg_temp.como('d7');
  assert pg_temp.pista_de(format('select pg_temp.imprime(%L, 2, %L)', 'uno', v_uno)) = 'PT409:conflicto_version';
  perform pg_temp.imprime('uno', 2, pg_temp.papel('uno'));
  assert pg_temp.guardada('uno') = 'c9' and pg_temp.fila('uno') = 'si:c7:2', pg_temp.fila('uno');

  -- ── 4. Lo que manda la pantalla se compara, no se guarda; sin mandarlo, como antes ───────────────
  assert pg_temp.pista_de(format('select pg_temp.imprime(%L, 3, %L)', 'dos', '{"persona": "nadie"}')) = 'PT409:conflicto_version';
  assert pg_temp.pista_de(format('select pg_temp.imprime(%L, 3, %L)', 'dos', '{"persona": null}')) = 'PT409:conflicto_version';
  perform pg_temp.imprime('dos', 3);
  assert pg_temp.guardada('dos') = 'c5';

  -- ── 5. La vecina: lo suyo con lo suyo, y nada de A ───────────────────────────────────────────────
  v_antes := pg_temp.fila('uno');
  perform pg_temp.como('d8');
  assert pg_temp.pista_de(format('select app.fn_marcar_vale_impreso(null, %L, %L, %L)', pg_temp.k('uno'), pg_temp.i(4), v_uno)) like 'P0002:%';
  assert pg_temp.pista_de(format('select pg_temp.imprime(%L, 4, %L)', 'vecino', v_uno)) = 'PT409:conflicto_version', 'la persona de A no vale en B';
  perform pg_temp.imprime('vecino', 4, pg_temp.papel('vecino'));
  assert pg_temp.guardada('vecino') = 'e2' and pg_temp.guardada('uno') = 'c9';
  perform pg_temp.como('d7');
  assert pg_temp.fila('uno') = v_antes, 'lo de A, intacto';
end $$;
rollback;
