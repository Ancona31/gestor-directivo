-- Pruebas de 1514 (Material: el vale sale a nombre del médico tratante). Dos unidades en zonas distintas: A (a1/b1): jefa e1,
-- tratante c5 y su suplente c9, residentes c6 (pide e imprime) y c7; B (a2/b2), la vecina: jefe e2 y residente c8. Todo inventado.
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001514' || n)::uuid $$;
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

reset role;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
  values (pg_temp.u('c9'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Nueve');
-- Uno de antes de la 1493, sin su matrícula.
set local session_replication_role = replica;
insert into public.medicos_base (personal_id, unidad_id, servicio_id) values (pg_temp.u('c9'), pg_temp.u('a1'), pg_temp.u('b1'));
set local session_replication_role = origin;

-- Pone tratante y ausencia, sin disparadores: tienen sus propias pruebas.
create function pg_temp.tratante(n text, quien text) returns void language plpgsql security definer as $$
begin
  perform set_config('session_replication_role', 'replica', true);
  update public.estancias set medico_tratante_id = case when quien is not null then pg_temp.u(quien) end where id = pg_temp.k(n);
  perform set_config('session_replication_role', 'origin', true);
end $$;
create function pg_temp.falta(quien text, suple text) returns void language plpgsql security definer as $$
begin
  perform set_config('session_replication_role', 'replica', true);
  delete from public.ausentismos where personal_id = pg_temp.u(quien);
  insert into public.ausentismos (unidad_id, servicio_id, personal_id, tipo, desde, hasta, suplente_id)
    select unidad_id, servicio_id, id, 'vacaciones', app.hoy_del_servicio(servicio_id), app.hoy_del_servicio(servicio_id), pg_temp.u(suple)
      from public.personal where id = pg_temp.u(quien);
  perform set_config('session_replication_role', 'origin', true);
end $$;
create function pg_temp.vuelve(quien text) returns void language plpgsql security definer as $$
begin
  perform set_config('session_replication_role', 'replica', true);
  delete from public.ausentismos where personal_id = pg_temp.u(quien);
  perform set_config('session_replication_role', 'origin', true);
end $$;
create function pg_temp.matricula(quien text, cual text) returns void language sql security definer as
  $$ update public.medicos_base set matricula = cual where personal_id = pg_temp.u(quien) $$;
-- «nombre · matrícula» del papel, y a quién guardó el folio.
create function pg_temp.sale(n text) returns text language sql as $$
  select concat_ws(' · ', v #>> '{solicita,nombre}', v #>> '{solicita,matricula}') from app.vale_material(null, pg_temp.k(n)) v $$;
create function pg_temp.guardada(n text) returns text language sql security definer as $$
  select coalesce(right(p.firma ->> 'persona', 2), 'nadie') from public.solicitud_material_pedidos p
    join public.solicitudes_material m on m.id = p.solicitud_id where m.estancia_id = pg_temp.k(n) and p.anulado_en is null $$;
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
-- ── 1. A nombre del tratante, su suplente o la jefa; nunca de quien lo pidió ni de quien imprime ────
do $$
begin
  perform pg_temp.como('d6');
  perform pg_temp.tratante('uno', 'c5'), pg_temp.tratante('dos', null);
  assert pg_temp.sale('uno') = 'Base Cinco · 12910005', pg_temp.sale('uno');
  assert app.pedido_material(null, pg_temp.k('uno')) ->> 'solicitada_por' = 'Residente Seis', 'en la app, quién lo pidió';
  assert app.vale_material(null, pg_temp.k('uno'))::text !~ 'Residente', 'el papel no lleva a quien lo pidió';
  assert pg_temp.sale('dos') = 'Jefa A', pg_temp.sale('dos');
  perform pg_temp.falta('c5', 'c9');
  assert pg_temp.sale('uno') = 'Base Nueve', 'sin matrícula, no se inventa: ' || pg_temp.sale('uno');
  assert (app.vale_material(null, pg_temp.k('uno')) #>> '{solicita,suplente}') = 'false', 'suple al médico, no a la jefatura';
  perform pg_temp.falta('c5', null);
  assert pg_temp.sale('uno') = 'Jefa A';
  perform pg_temp.vuelve('c5');
  assert pg_temp.guardada('uno') = 'nadie', 'verlo no guarda nada';
end $$;

-- ── 2. El folio conserva a quien salió la primera vez ───────────────────────────────────────────────
do $$
begin
  perform pg_temp.falta('c5', 'c9');
  perform pg_temp.imprime('uno', 1);
  assert pg_temp.guardada('uno') = 'c9';
  -- Regresa el tratante: volver a imprimirlo lleva a la misma persona, y ya con su matrícula si la puso.
  perform pg_temp.vuelve('c5');
  assert pg_temp.sale('uno') = 'Base Nueve', pg_temp.sale('uno');
  perform pg_temp.matricula('c9', '12910009');
  assert pg_temp.sale('uno') = 'Base Nueve · 12910009', pg_temp.sale('uno');
  perform pg_temp.como('d7');
  perform pg_temp.imprime('uno', 2);
  assert pg_temp.guardada('uno') = 'c9' and pg_temp.sale('uno') = 'Base Nueve · 12910009';
  -- Quitar una de dos no lo cambia; quitar la única, sí: no salió ninguna hoja.
  perform app.fn_quitar_vale_impreso(pg_temp.i(2));
  assert pg_temp.guardada('uno') = 'c9';
  perform pg_temp.como('d6');
  perform app.fn_quitar_vale_impreso(pg_temp.i(1));
  assert pg_temp.guardada('uno') = 'nadie' and pg_temp.sale('uno') = 'Base Cinco · 12910005', pg_temp.sale('uno');
  assert pg_temp.guardada('dos') = 'nadie', 'el de otro paciente, igual';
end $$;

-- ── 3. La vecina: lo suyo con lo suyo, y nada de A ──────────────────────────────────────────────────
do $$
begin
  perform pg_temp.imprime('uno', 4);
  perform pg_temp.como('d8');
  assert pg_temp.sale('vecino') = 'Jefe B', pg_temp.sale('vecino');
  perform pg_temp.imprime('vecino', 4);
  assert pg_temp.guardada('vecino') = 'e2' and pg_temp.guardada('uno') = 'c5';
  assert pg_temp.pista_de(format('select app.vale_material(null, %L)', pg_temp.k('uno'))) like 'P0002:%';
  assert pg_temp.pista_de(format('select app.material_firma_del_vale(%L, null, %L, null)', pg_temp.u('b1'), pg_temp.k('uno'))) like '42501:%';
end $$;
reset role;

-- ── 4. La guardada manda ────────────────────────────────────────────────────────────────────────────
do $$
declare
  f jsonb;
begin
  f := app.material_firma_del_vale(pg_temp.u('b1'), null, pg_temp.k('uno'), null);
  assert f ->> 'persona' = pg_temp.u('c5')::text;
  -- Se devuelve igual aunque hoy tocara otra persona.
  assert app.material_firma_del_vale(pg_temp.u('b1'), f, pg_temp.k('dos'), null) = f;
end $$;
rollback;
