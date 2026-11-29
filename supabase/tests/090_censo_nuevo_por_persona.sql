-- Pruebas de 0090: "Nuevo" en los pendientes, por persona. Quien lo crea no lo ve nuevo; cada
-- quien lo ve nuevo hasta que él mismo abre la ficha; lo cuenta así censo_fila y hoy_en_el_piso;
-- la tabla de vistos es de solo lectura propia (RLS), sin escritura directa ni delete.
begin;
set constraints all immediate;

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
-- ¿Lo ve nuevo quien está en sesión? (en la fila del censo y en Hoy en el piso)
create or replace function pg_temp.nuevo_en_fila(p uuid) returns boolean
language sql as $$
  select (x ->> 'nuevo')::boolean
    from jsonb_array_elements(app.censo_fila((select e from public.estancias e where e.id = pg_temp.k('e'))) -> 'pendientes') x
   where (x ->> 'id')::uuid = p
$$;
create or replace function pg_temp.nuevos_en_hoy() returns integer
language sql as $$ select (app.hoy_en_el_piso() -> 'pendientes_resumen' ->> 'nuevos')::integer $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000090a1', 'Hospital de prueba 90A'),
  ('00000000-0000-0000-0000-0000000090a2', 'Hospital de prueba 90B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000090b1', '00000000-0000-0000-0000-0000000090a1', 'Ortopedia 90A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000090b2', '00000000-0000-0000-0000-0000000090a2', 'Ortopedia 90B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables) values
  ('00000000-0000-0000-0000-0000000090b1', '00000000-0000-0000-0000-0000000090a1', 20),
  ('00000000-0000-0000-0000-0000000090b2', '00000000-0000-0000-0000-0000000090a2', 20);
select app.sembrar_catalogos_servicio('00000000-0000-0000-0000-0000000090b1');
insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-0000000090f1', false);
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000090d' || n)::uuid, true from generate_series(1, 4) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000090c1', '00000000-0000-0000-0000-0000000090a1',
   '00000000-0000-0000-0000-0000000090b1', 'jefe', 'Jefe Prueba 90', '00000000-0000-0000-0000-0000000090f1');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, grado) values
  ('00000000-0000-0000-0000-0000000090c2', '00000000-0000-0000-0000-0000000090a1',
   '00000000-0000-0000-0000-0000000090b1', 'residente', 'Residente Prueba 90 Uno', 'R2'),
  ('00000000-0000-0000-0000-0000000090c3', '00000000-0000-0000-0000-0000000090a1',
   '00000000-0000-0000-0000-0000000090b1', 'residente', 'Residente Prueba 90 Dos', 'R3'),
  ('00000000-0000-0000-0000-0000000090c4', '00000000-0000-0000-0000-0000000090a1',
   '00000000-0000-0000-0000-0000000090b1', 'residente', 'Residente Prueba 90 Tres', 'R1');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, matricula, orden_rol) values
  ('00000000-0000-0000-0000-0000000090e1', '00000000-0000-0000-0000-0000000090a1',
   '00000000-0000-0000-0000-0000000090b1', 'medico_base', 'Dr. Prueba 90', '99009001', 1);
create temp table tok as select app.crear_enlace('00000000-0000-0000-0000-0000000090b1', 'personal') as a,
                                app.crear_enlace('00000000-0000-0000-0000-0000000090b2', 'personal') as b;
select (app.canjear_enlace((select a from tok), ('00000000-0000-0000-0000-0000000090d' || n)::uuid, null, null)).id
  from generate_series(1, 3) n;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000090d4', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000090d2');
select app.declarar_personal('00000000-0000-0000-0000-0000000090c3');
select pg_temp.como('00000000-0000-0000-0000-0000000090d3');
select app.declarar_personal('00000000-0000-0000-0000-0000000090c4');
select pg_temp.como('00000000-0000-0000-0000-0000000090d1');
select app.declarar_personal('00000000-0000-0000-0000-0000000090c2');

-- Residente Uno ingresa y crea un pendiente libre: para él no es nuevo.
do $$
begin
  perform pg_temp.guardar('e', (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(),
         p_nombre_completo => 'Paciente Prueba 90', p_via_ingreso => 'urgencias', p_nss => '9000000901',
         p_agregado => '1M1970OR', p_diagnostico_texto => 'Fractura', p_cama => '901') ->> 'estancia_id')::uuid);
  perform pg_temp.guardar('p', (app.fn_crear_pendiente(pg_temp.k('e'), 'otro', 'Interconsulta a Hematología')).id);
  assert pg_temp.nuevo_en_fila(pg_temp.k('p')) = false, 'quien lo creó no lo ve nuevo';
  assert pg_temp.nuevos_en_hoy() = 0;
end $$;

-- Residente Dos: lo ve nuevo hasta abrir la ficha.
select pg_temp.como('00000000-0000-0000-0000-0000000090d2');
do $$
begin
  assert pg_temp.nuevo_en_fila(pg_temp.k('p')), 'nuevo para otra persona';
  assert pg_temp.nuevos_en_hoy() = 1, 'Hoy en el piso cuenta 1 nuevo para él';
  assert app.fn_marcar_pendientes_vistos(pg_temp.k('e')) = 1;
  assert app.fn_marcar_pendientes_vistos(pg_temp.k('e')) = 0, 'repetir no hace nada';
  assert pg_temp.nuevo_en_fila(pg_temp.k('p')) = false;
  assert pg_temp.nuevos_en_hoy() = 0;
  assert (select count(*) from public.pendientes_vistos) = 1, 'lee su propio visto';
  assert (select visto_en from public.pendientes where id = pg_temp.k('p')) is null,
    'ya no se marca para todos';
end $$;

-- Residente Tres: sigue nuevo para él (por persona) y no ve los vistos ajenos.
select pg_temp.como('00000000-0000-0000-0000-0000000090d3');
do $$
begin
  assert pg_temp.nuevo_en_fila(pg_temp.k('p')), 'por persona: para él sigue nuevo';
  assert pg_temp.nuevos_en_hoy() = 1;
  assert (select count(*) from public.pendientes_vistos) = 0, 'no ve los vistos de otro';
  assert pg_temp.error_de(format(
    $q$insert into public.pendientes_vistos (unidad_id, servicio_id, pendiente_id, personal_id)
       values ('00000000-0000-0000-0000-0000000090a1', '00000000-0000-0000-0000-0000000090b1', %L,
               '00000000-0000-0000-0000-0000000090c4')$q$, pg_temp.k('p'))) like '42501:%', 'sin insert directo';
  assert pg_temp.error_de('delete from public.pendientes_vistos') like '42501:%', 'sin delete';
end $$;

-- El jefe también: nuevo hasta que él abre la ficha; lo que él crea no es nuevo para él.
select pg_temp.como('00000000-0000-0000-0000-0000000090f1');
do $$
declare q uuid;
begin
  assert pg_temp.nuevo_en_fila(pg_temp.k('p'));
  assert app.fn_marcar_pendientes_vistos(pg_temp.k('e')) = 1;
  assert pg_temp.nuevo_en_fila(pg_temp.k('p')) = false;
  q := (app.fn_crear_pendiente(pg_temp.k('e'), 'otro', 'Tarea del jefe')).id;
  perform pg_temp.guardar('q', q);
  assert pg_temp.nuevo_en_fila(q) = false, 'el jefe no ve nueva su propia tarea';
end $$;

-- Para Residente Uno la tarea del jefe sí es nueva; resolverla la quita de los nuevos.
select pg_temp.como('00000000-0000-0000-0000-0000000090d1');
do $$
begin
  assert pg_temp.nuevo_en_fila(pg_temp.k('q'));
  assert pg_temp.nuevos_en_hoy() = 1;
  perform app.fn_resolver_pendiente(pg_temp.k('q'));
  assert pg_temp.nuevos_en_hoy() = 0, 'resuelto deja de contar';
end $$;

-- Otro servicio: no marca ni ve nada de aquí.
select pg_temp.como('00000000-0000-0000-0000-0000000090d4');
do $$
begin
  assert app.fn_marcar_pendientes_vistos(pg_temp.k('e')) = 0;
  assert (select count(*) from public.pendientes_vistos) = 0;
end $$;

-- Sin sesión: no pasa.
select pg_temp.como(null);
do $$
begin
  assert pg_temp.error_de(format('select app.fn_marcar_pendientes_vistos(%L)', pg_temp.k('e')))
    like '42501:%', 'sin sesión';
end $$;
reset role;
do $$
begin
  assert pg_temp.error_de('set local role anon; select count(*) from public.pendientes_vistos')
    like '42501:%', 'anónimo';
end $$;

rollback;
