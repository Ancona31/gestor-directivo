-- Pruebas de 1297 (poner o quitar «grave» con la versión que se vio). Dos unidades: A (a1/b1): residentes c6 y
-- c7; B (a2/b2), la vecina: residente c8. Todo inventado.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.falla_de(consulta text) returns text
language plpgsql as $$
declare
  h text;
  m text;
begin
  begin
    execute consulta;
  exception when others then
    get stacked diagnostics h = pg_exception_hint, m = message_text;
    return sqlstate || ':' || coalesce(h, '') || ':' || m;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001297' || n)::uuid $$;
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
-- El paciente tal como está, sin RLS.
create or replace function pg_temp.e(n text) returns public.estancias
language sql security definer as $$ select e from public.estancias e where e.id = pg_temp.k(n) $$;

insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 40, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous) select pg_temp.u(x), true from unnest(array['d6', 'd7', 'd8']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Seis'),
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Siete'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Residente Ocho');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'R2'),
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b1'), 'R3'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'R2');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado)
  select pg_temp.u('d' || n), p.servicio_id, p.unidad_id, 'personal', p.id, true, false, 'pin', true
    from unnest(array['6', '7', '8']) n join public.personal p on p.id = pg_temp.u('c' || n);
grant execute on all functions in schema pg_temp to public;
grant select, insert on k to authenticated;

set local role authenticated;
select pg_temp.como('d6');
select pg_temp.ingresar('uno', '1000012971');
select pg_temp.como('d8');
select pg_temp.ingresar('vecino', '1000012972');

do $$
declare
  v integer;
  r public.estancias;
  f text;
begin
  perform pg_temp.como('d6');

  -- Sin versión, como antes (clientes que todavía no la mandan).
  perform app.fn_marcar_grave(pg_temp.k('uno'), true, 'Choque');
  assert (pg_temp.e('uno')).grave and (pg_temp.e('uno')).grave_motivo = 'Choque', 'sin versión sigue guardando';
  perform app.fn_marcar_grave(p_estancia => pg_temp.k('uno'), p_grave => false);
  assert not (pg_temp.e('uno')).grave, 'sin versión sigue quitando';

  -- Con la versión que se vio, y la que devuelve sirve para lo siguiente (Deshacer).
  r := app.fn_marcar_grave(pg_temp.k('uno'), true, 'Sangrado activo', (pg_temp.e('uno')).version);
  assert r.grave and r.version = (pg_temp.e('uno')).version, 'devuelve la versión nueva';
  v := r.version;
  r := app.fn_marcar_grave(pg_temp.k('uno'), false, null, v);
  assert not r.grave and r.grave_motivo is null, 'la quitó con su versión';

  -- Se perdió la respuesta y se repite con la versión de antes: ya está así, no se vuelve a escribir.
  r := app.fn_marcar_grave(pg_temp.k('uno'), false, null, v);
  assert not r.grave and r.version = (pg_temp.e('uno')).version, 'repetirlo contesta lo que hay';
  assert r.version > v, 'y es la versión actual';

  -- Otra persona la cambia mientras tanto: no se pisa y se dice cómo está ahora.
  v := (pg_temp.e('uno')).version;
  perform pg_temp.como('d7');
  perform app.fn_marcar_grave(pg_temp.k('uno'), true, 'Delirium', v);
  perform pg_temp.como('d6');
  f := pg_temp.falla_de(format('select app.fn_marcar_grave(%L, true, ''Choque'', %s)', pg_temp.k('uno'), v));
  assert f like 'PT409:conflicto_version:%está grave: Delirium%', f;
  f := pg_temp.falla_de(format('select app.fn_marcar_grave(%L, false, null, %s)', pg_temp.k('uno'), v));
  assert f like 'PT409:conflicto_version:%está grave: Delirium%', f;
  assert (pg_temp.e('uno')).grave_motivo = 'Delirium', 'lo de la otra persona sigue';
  v := (pg_temp.e('uno')).version;
  perform app.fn_marcar_grave(pg_temp.k('uno'), false, null, v);
  f := pg_temp.falla_de(format('select app.fn_marcar_grave(%L, true, ''Choque'', %s)', pg_temp.k('uno'), v));
  assert f like 'PT409:conflicto_version:%no está grave%', f;

  -- Lo de siempre: grave sin motivo no.
  f := pg_temp.falla_de(format('select app.fn_marcar_grave(%L, true, null, %s)', pg_temp.k('uno'), (pg_temp.e('uno')).version));
  assert f like '22023:%requiere motivo%', f;

  -- La unidad vecina no lo ve ni lo toca, con versión o sin ella; ni A a su paciente.
  perform pg_temp.como('d8');
  f := pg_temp.falla_de(format('select app.fn_marcar_grave(%L, true, ''Choque'', %s)', pg_temp.k('uno'), (pg_temp.e('uno')).version));
  assert f like 'P0002:%', f;
  f := pg_temp.falla_de(format('select app.fn_marcar_grave(%L, true, ''Choque'', 0)', pg_temp.k('uno')));
  assert f like 'P0002:%', f;
  perform pg_temp.como('d6');
  f := pg_temp.falla_de(format('select app.fn_marcar_grave(%L, true, ''Choque'')', pg_temp.k('vecino')));
  assert f like 'P0002:%', f;
  assert not (pg_temp.e('uno')).grave and not (pg_temp.e('vecino')).grave, 'nadie los tocó';
end $$;
rollback;
