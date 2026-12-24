-- Pruebas de 1296 (Piso: la lista de pendientes no se cae al volver a pedir una valoración). La lectura es una
-- sola para la pantalla y su PDF (app.pendientes_del_servicio); se comprueba también app.pendientes_de_hoy.
--   1. Pedida. 2. «No apto». 3. Vuelta a pedir. 4. Respuesta deshecha (en la primera y en la segunda vuelta).
--   5. Apta y cerrada; y deshecha.
-- Dos unidades: A (a1/b1): jefa e1, residentes c1 y c2; B (a2/b2), la vecina: residente c8. Todo inventado.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001296' || n)::uuid $$;
create or replace function pg_temp.como(n text) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.u(n)::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true)
$$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) returning id $$;
create temp table foto (vecina jsonb);
-- Un paciente con su valoración preoperatoria escrita a mano (así sale en las dos lecturas).
create or replace function pg_temp.paciente(n text, nss text) returns void
language plpgsql as $$
begin
  perform pg_temp.guardar(n, (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Paciente ' || n, p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1960OR',
    p_diagnostico_texto => 'Fractura de prueba', p_diagnostico_cie10 => 'T14.2', p_ingreso_en => now() - interval '1 day',
    p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false,
    p_requiere_protocolo => false) ->> 'estancia_id')::uuid);
  perform pg_temp.guardar(n || '_vpo', (app.fn_crear_pendiente(pg_temp.k(n), 'vpo')).id);
end $$;
create or replace function pg_temp.no_apto(p uuid) returns uuid
language sql as $$
  select (app.fn_valoracion_no_apta(p, 'Potasio bajo', 'revalora', null,
                                    '[{"que":"otro","texto":"Reponer potasio"}]') ->> 'vuelta_id')::uuid
$$;
-- Solicitudes sin deshacer de un pendiente (sin RLS): cuántas son y cuántas esperan respuesta.
create or replace function pg_temp.vivas(p uuid) returns text
language sql security definer as $$
  select count(*) || '/' || count(*) filter (where contestada_en is null)
    from public.pendiente_solicitudes where pendiente_id = p and deshecha_en is null
$$;
-- La solicitud que muestra la lista en ese pendiente: «quién · hace cuántas horas». Las dos lecturas dicen lo mismo.
create or replace function pg_temp.muestra(p uuid) returns text
language plpgsql as $$
declare
  a jsonb;
  b jsonb;
begin
  select x into strict a from jsonb_array_elements(app.pendientes_del_servicio() -> 'pedidos') x where x ->> 'id' = p::text;
  select x into strict b from jsonb_array_elements(app.pendientes_de_hoy() -> 'pedidos') x where x ->> 'id' = p::text;
  assert a -> 'solicitud' = b -> 'solicitud', format('%s / %s', a -> 'solicitud', b -> 'solicitud');
  return (a #>> '{solicitud,por,nombre}') || ' · '
         || round(extract(epoch from now() - (a #>> '{solicitud,desde}')::timestamptz) / 3600);
end $$;
-- Dentro de la prueba now() no avanza: corre una hora hacia atrás todo lo ya pedido.
create or replace function pg_temp.pasa_una_hora() returns void
language plpgsql as $$
begin
  alter table public.pendiente_solicitudes disable trigger user;
  update public.pendiente_solicitudes
     set desde = desde - interval '1 hour', creado_en = creado_en - interval '1 hour'
   where servicio_id = pg_temp.u('b1');
  alter table public.pendiente_solicitudes enable trigger user;
end $$;

insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 40, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous) select pg_temp.u(x), x like 'd%' from unnest(array['f1', 'd1', 'd2', 'd8']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefa A', pg_temp.u('f1')),
  (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Uno', null),
  (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Dos', null),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Residente Ocho', null);
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'R2'),
  (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), 'R3'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'R2');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado)
  select pg_temp.u('d' || n), p.servicio_id, p.unidad_id, 'personal', p.id, true, false, 'pin', true
    from unnest(array['1', '2', '8']) n join public.personal p on p.id = pg_temp.u('c' || n);
grant execute on all functions in schema pg_temp to public;
grant select, insert on k, foto to authenticated;

-- Las lecturas con la hora fija siguen siendo internas.
do $$
declare f text;
begin
  foreach f in array array['app.pendientes_del_servicio_en(timestamptz)', 'app.pendientes_de_hoy_en(timestamptz)'] loop
    assert not has_function_privilege('authenticated', f, 'EXECUTE') and not has_function_privilege('anon', f, 'EXECUTE'), f;
  end loop;
end $$;

set local role authenticated;
-- La vecina, con lo suyo pedido.
select pg_temp.como('d8');
select pg_temp.paciente('vecino', '9100000098');
select app.fn_pendiente_solicitar(pg_temp.k('vecino_vpo'));
insert into foto select app.pendientes_del_servicio() -> 'pedidos';

-- ── 1. Pedida ──────────────────────────────────────────────────────────────────
select pg_temp.como('d1');
select pg_temp.paciente('regresa', '9100000015');
select pg_temp.paciente('deshace', '9100000023');
select app.fn_pendiente_solicitar(pg_temp.k('regresa_vpo'));
select app.fn_pendiente_solicitar(pg_temp.k('deshace_vpo'));
do $$
begin
  assert pg_temp.vivas(pg_temp.k('regresa_vpo')) = '1/1';
  assert pg_temp.muestra(pg_temp.k('regresa_vpo')) = 'Residente Uno · 0', pg_temp.muestra(pg_temp.k('regresa_vpo'));
end $$;
reset role;
select pg_temp.pasa_una_hora();
set local role authenticated;

-- ── 2. «No apto»: la única que hay, ya contestada ──────────────────────────────
do $$
begin
  perform pg_temp.guardar('vuelta_deshace', pg_temp.no_apto(pg_temp.k('deshace_vpo')));
  perform pg_temp.no_apto(pg_temp.k('regresa_vpo'));
  assert pg_temp.vivas(pg_temp.k('regresa_vpo')) = '1/0';
  assert pg_temp.muestra(pg_temp.k('regresa_vpo')) = 'Residente Uno · 1', pg_temp.muestra(pg_temp.k('regresa_vpo'));
  perform app.fn_resolver_pendiente(d.hijo_id, 'Hecho') from public.valoracion_pedidos d
   where d.madre_id = pg_temp.k('regresa_vpo');
end $$;

-- ── 3. Vuelta a pedir por otro residente: la nueva, no la contestada ───────────
select pg_temp.como('d2');
do $$
begin
  perform app.fn_pendiente_solicitar(pg_temp.k('regresa_vpo'));
  assert pg_temp.vivas(pg_temp.k('regresa_vpo')) = '2/1';
  assert pg_temp.muestra(pg_temp.k('regresa_vpo')) = 'Residente Dos · 0', pg_temp.muestra(pg_temp.k('regresa_vpo'));
end $$;

-- ── 4. Respuesta deshecha: vuelve a esperar la misma solicitud, con su hora ────
select pg_temp.como('d1');
do $$
begin
  perform app.fn_deshacer_vuelta(pg_temp.k('vuelta_deshace'));
  assert pg_temp.vivas(pg_temp.k('deshace_vpo')) = '2/1';
  assert pg_temp.muestra(pg_temp.k('deshace_vpo')) = 'Residente Uno · 1', pg_temp.muestra(pg_temp.k('deshace_vpo'));
end $$;
reset role;
select pg_temp.pasa_una_hora();
set local role authenticated;
do $$
begin
  -- En la segunda vuelta: contestada, la más reciente; deshecha, esa misma otra vez.
  perform pg_temp.guardar('vuelta_dos', pg_temp.no_apto(pg_temp.k('regresa_vpo')));
  assert pg_temp.vivas(pg_temp.k('regresa_vpo')) = '2/0';
  assert pg_temp.muestra(pg_temp.k('regresa_vpo')) = 'Residente Dos · 1', pg_temp.muestra(pg_temp.k('regresa_vpo'));
  perform app.fn_deshacer_vuelta(pg_temp.k('vuelta_dos'));
  assert pg_temp.vivas(pg_temp.k('regresa_vpo')) = '3/1';
  assert pg_temp.muestra(pg_temp.k('regresa_vpo')) = 'Residente Dos · 1', pg_temp.muestra(pg_temp.k('regresa_vpo'));
end $$;

-- ── 5. Apta y cerrada: la de la última vuelta; y deshecha ──────────────────────
do $$
declare
  v public.valoraciones;
  x jsonb;
begin
  v := app.fn_capturar_valoracion(pg_temp.k('regresa'), 'vpo', 'apto');
  assert pg_temp.vivas(pg_temp.k('regresa_vpo')) = '3/0';
  select y into strict x from jsonb_array_elements(app.pendientes_del_servicio() -> 'pedidos') y
   where y ->> 'id' = pg_temp.k('regresa_vpo')::text;
  assert x ->> 'estado' = 'resuelto' and x #>> '{resultado,solicitud,desde}' = x #>> '{solicitud,desde}', x::text;
  assert pg_temp.muestra(pg_temp.k('regresa_vpo')) = 'Residente Dos · 1', pg_temp.muestra(pg_temp.k('regresa_vpo'));
  -- «Deshacer» la apta: las dos lecturas siguen abriendo.
  perform app.fn_deshacer_valoracion(v.id);
  perform app.pendientes_del_servicio();
  perform app.pendientes_de_hoy();
end $$;

-- La jefa lee la misma lista, con lo mismo.
select pg_temp.como('f1');
do $$
begin
  assert pg_temp.muestra(pg_temp.k('deshace_vpo')) = 'Residente Uno · 2', pg_temp.muestra(pg_temp.k('deshace_vpo'));
  assert not exists (select from jsonb_array_elements(app.pendientes_del_servicio() -> 'pedidos') y
                      where y ->> 'estancia_id' = pg_temp.k('vecino')::text);
end $$;

-- ── La vecina: su lista no cambió y no trae nada de A ──────────────────────────
select pg_temp.como('d8');
do $$
begin
  assert app.pendientes_del_servicio() -> 'pedidos' = (select vecina from foto), 'la lista de la vecina cambió';
  assert (select bool_and(y ->> 'estancia_id' = pg_temp.k('vecino')::text) from foto, jsonb_array_elements(vecina) y);
  assert pg_temp.muestra(pg_temp.k('vecino_vpo')) = 'Residente Ocho · 0', pg_temp.muestra(pg_temp.k('vecino_vpo'));
end $$;
reset role;
rollback;
