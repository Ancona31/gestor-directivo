-- El vale de material en las listas de Piso (1443): su pendiente cumplido trae la impresión que quien mira puede quitar
-- (app.material_impresion_mia, 1414). Dos unidades: A con dos residentes; B, la vecina. Todo inventado.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;
create function pg_temp.u(n text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000001443' || n)::uuid $$;
create function pg_temp.como(n text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.u(n)::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true) $$;
create temp table k (nombre text primary key, id uuid not null);
create function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create function pg_temp.con_material(n text, nss text) returns void language plpgsql as $$
begin
  insert into k values (n, (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Paciente ' || n, p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR',
    p_diagnostico_texto => 'Fractura de prueba', p_ingreso_en => now() - interval '1 day', p_comorbilidades => '{}',
    p_sin_alergias_conocidas => true, p_anticoagulante => false, p_requiere_protocolo => true) ->> 'estancia_id')::uuid);
  perform app.fn_pedir_material(null, pg_temp.k(n), '[{"renglones":[{"tipo":"pieza","clave":"060.725.1642"}]}]', null, null);
end $$;
-- Con qué se cumplió, como lo lee la ficha y como lo leen Pendientes y el pase.
create function pg_temp.en_la_ficha(n text) returns jsonb language sql as $$
  select jsonb_path_query_first(app.historial_pendientes(pg_temp.k(n))::jsonb,
    '$.** ? (@.tipo == "material_osteosintesis").resultado.material') $$;
create function pg_temp.en_pendientes(n text) returns jsonb language sql as $$
  select jsonb_path_query_first(app.pendientes_de_hoy()::jsonb,
    '$.** ? (@.tipo == "material_osteosintesis" && @.estancia_id == $e).resultado.material', jsonb_build_object('e', pg_temp.k(n))) $$;

insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A', 'America/Mexico_City'), (pg_temp.u('a2'), 'Hospital de prueba B', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'), (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 40, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous) select pg_temp.u(x), true from unnest(array['d6', 'd7', 'd8']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Seis'),
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Siete'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Residente Ocho');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select id, unidad_id, servicio_id, 'R2' from public.personal where id in (pg_temp.u('c6'), pg_temp.u('c7'), pg_temp.u('c8'));
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, compartida, origen, recordado)
  select pg_temp.u('d' || n), p.servicio_id, p.unidad_id, 'personal', p.id, true, false, 'pin', true
    from unnest(array['6', '7', '8']) n join public.personal p on p.id = pg_temp.u('c' || n);
grant select, insert on k to authenticated;
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
do $$
declare
  i constant uuid := '00000000-0000-4000-8000-000000000001';
  v_vecino uuid;
begin
  perform pg_temp.como('d8');
  perform pg_temp.con_material('vecino', '9000000094');
  perform app.fn_marcar_vale_impreso(null, pg_temp.k('vecino'), i);
  select id into strict v_vecino from public.solicitud_material_pedidos where impreso_en is not null;
  perform pg_temp.como('d6');
  perform pg_temp.con_material('uno', '9000000011');
  assert pg_temp.en_la_ficha('uno') ? 'folio' and not pg_temp.en_la_ficha('uno') ? 'impresion', pg_temp.en_la_ficha('uno')::text;
  perform app.fn_marcar_vale_impreso(null, pg_temp.k('uno'), i);
  assert pg_temp.en_la_ficha('uno') ->> 'impresion' = i::text, pg_temp.en_la_ficha('uno')::text;
  assert pg_temp.en_pendientes('uno') ->> 'impresion' = i::text, 'Pendientes: ' || coalesce(pg_temp.en_pendientes('uno')::text, 'nada');
  -- Ni con su id se sabe de la vecina, aunque la impresión tenga la misma clave.
  assert app.vale_impreso_mio(v_vecino) is null, 'la vecina se ve';
  assert not exists (select from public.solicitud_material_pedidos where id = v_vecino);
  -- Otra persona lo ve impreso, sin poder quitarlo.
  perform pg_temp.como('d7');
  assert pg_temp.en_la_ficha('uno') ? 'impreso_en' and not pg_temp.en_la_ficha('uno') ? 'impresion', pg_temp.en_la_ficha('uno')::text;
  -- Quitarla no reabre el pendiente, y la de la vecina sigue.
  perform pg_temp.como('d6');
  perform app.fn_quitar_vale_impreso(i);
  assert pg_temp.en_la_ficha('uno') ? 'folio' and not pg_temp.en_la_ficha('uno') ? 'impreso_en', pg_temp.en_la_ficha('uno')::text;
  perform pg_temp.como('d8');
  assert app.vale_impreso_mio(v_vecino) = i, 'la de la vecina, igual';
  perform pg_temp.como('d6');
  perform app.fn_marcar_vale_impreso(null, pg_temp.k('uno'), i);
end $$;
reset role;
update public.solicitud_material_pedidos set impreso_en = now() - interval '11 minutes' where impreso_en is not null;
set local role authenticated;
do $$
begin
  perform pg_temp.como('d6');
  assert not pg_temp.en_la_ficha('uno') ? 'impresion' and pg_temp.en_la_ficha('uno') ? 'impreso_en', 'a los 11 minutos se ofrece';
end $$;
rollback;
