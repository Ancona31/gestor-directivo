-- Pruebas de 0680: historial de censos. Privilegios (nadie de la app toma ni escribe copias); la
-- copia de cada servicio es la MISMA lectura que ve una sesión del piso sin persona (el papel) en
-- ese instante, de su servicio y en la zona de su unidad; una por servicio y día de guardia (la
-- tarea es idempotente); el error de un servicio no detiene a los demás; el contexto de tarea no
-- queda vivo ni lo usa otra transacción; inmutable (sin update ni delete); congelada (el paciente
-- cambia después y la copia no); solo el jefe de ESE servicio la lee: la unidad vecina, el
-- residente y la sesión vacía no ven nada. Dos unidades en zonas distintas. Independiente de la
-- hora real (las fechas se comparan con el día de guardia de cada servicio).
begin;
\ir lib/computadora_del_piso.sql
set constraints all immediate;
set constraints public.datos_propios deferred;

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
create or replace function pg_temp.ingresar(nombre text, nss text, cama text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1990OR', p_cama => cama,
    p_requiere_protocolo => true,
    p_diagnostico_texto => 'Fractura de prueba') ->> 'estancia_id')::uuid
$$;
-- Lo que depende del instante de la lectura (no del servicio) se quita para comparar.
create or replace function pg_temp.sin_instante(c jsonb) returns jsonb
language sql as $$ select c - 'generado_en' $$;
-- Sin lo que es de quien lee (qué puede hacer y qué es suyo): la copia no es de nadie; el papel lo lee una persona (1460).
create or replace function pg_temp.sin_lector(c jsonb) returns jsonb
language sql as $$
  select regexp_replace((c #- '{prioritarios,avisos}')::text,
    '"(puede_anular|puede_no_aplica|yo|soy_residente|entrega_pedida|para_mi|lo_tengo|puedo_actuar)": (null|true|false|"[^"]*")',
    '"\1": null', 'g')::jsonb $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- Unidad A (…a1/b1, Mérida): jefe (e1, auth f1), Res Uno (c1/d1).
-- Unidad B (…a2/b2, Ciudad de México): jefe vecino (e2, auth f2), Res Vecino (c9/d9).
-- Unidad C (…a3/b3): un servicio cuya copia falla (para ver que no detiene a los demás).
insert into public.unidades (id, nombre, zona_horaria) values
  ('00000000-0000-0000-0000-0000000680a1', 'Hospital de prueba A', 'America/Merida'),
  ('00000000-0000-0000-0000-0000000680a2', 'Hospital de prueba B', 'America/Mexico_City'),
  ('00000000-0000-0000-0000-0000000680a3', 'Hospital de prueba C', 'America/Mexico_City');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000680b1', '00000000-0000-0000-0000-0000000680a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000680b2', '00000000-0000-0000-0000-0000000680a2', 'Ortopedia B', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000680b3', '00000000-0000-0000-0000-0000000680a3', 'Ortopedia C', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 10, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000000680b%';
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000680f1', false), ('00000000-0000-0000-0000-0000000680f2', false);
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000680d' || n)::uuid, true from unnest(array[1, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000680e1', '00000000-0000-0000-0000-0000000680a1',
   '00000000-0000-0000-0000-0000000680b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000680f1'),
  ('00000000-0000-0000-0000-0000000680e2', '00000000-0000-0000-0000-0000000680a2',
   '00000000-0000-0000-0000-0000000680b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000680f2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000680c1', '00000000-0000-0000-0000-0000000680a1', '00000000-0000-0000-0000-0000000680b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000680c9', '00000000-0000-0000-0000-0000000680a2', '00000000-0000-0000-0000-0000000680b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000680c%' and p.tipo = 'residente';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000680b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000680b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000680d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000680d9', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
create temp table lectura (servicio text primary key, v jsonb not null);
grant select, insert on lectura to authenticated;

-- ── 0. Privilegios ─────────────────────────────────────────────────────────────
do $$
declare
  f text;
begin
  foreach f in array array['app.tomar_censos_diarios()', 'app.tomar_censo_diario_servicio(uuid)',
                           'app.congelar_censo(uuid)', 'app.servicio_de_tarea()'] loop
    assert not has_function_privilege('authenticated', f, 'EXECUTE'), f || ': nadie de la app';
    assert not has_function_privilege('anon', f, 'EXECUTE'), f;
    assert not has_function_privilege('service_role', f, 'EXECUTE'), f;
  end loop;
  assert has_table_privilege('authenticated', 'public.censos_diarios', 'SELECT');
  assert not has_table_privilege('authenticated', 'public.censos_diarios', 'INSERT, UPDATE, DELETE, TRUNCATE');
  assert not has_table_privilege('service_role', 'public.censos_diarios', 'INSERT, UPDATE, DELETE, TRUNCATE');
  assert not has_table_privilege('anon', 'public.censos_diarios', 'SELECT');
  assert not has_table_privilege('authenticated', 'privado.servicio_de_tarea', 'SELECT, INSERT, UPDATE');
  assert not has_table_privilege('service_role', 'privado.servicio_de_tarea', 'SELECT, INSERT, UPDATE');
end $$;

-- ── 1. Pacientes en las dos unidades, con un prioritario del jefe en A ─────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000680d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000680c9');
do $$
begin
  perform pg_temp.guardar('b1', pg_temp.ingresar('Vecino Uno', '6800000091', '401'));
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000680d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000680c1');
do $$
begin
  perform pg_temp.guardar('a1', pg_temp.ingresar('A Uno', '6800000001', '301'));
  perform pg_temp.guardar('a2', pg_temp.ingresar('A Dos', '6800000002', '302'));
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000680f1');
do $$
declare
  v_p uuid;
begin
  select x.id into v_p from public.pendientes x
   where x.estancia_id = pg_temp.k('a1') and x.estado = 'abierto' order by x.creado_en, x.id limit 1;
  assert v_p is not null, 'el ingreso con protocolo deja pendientes';
  perform pg_temp.guardar('pa1', v_p);
  perform app.fn_prioridad_marcar(v_p);
end $$;

-- Lo que lee la computadora del piso de A (el papel), para comparar con la copia.
select pg_temp.como('00000000-0000-0000-0000-0000000680d1');
insert into lectura values ('a', jsonb_build_object(
  'censo', pg_temp.sin_instante(app.censo_del_dia()),
  'asignaciones', app.asignaciones_de_pendientes(),
  'solicitudes', app.solicitudes_de_pendientes(),
  'prioritarios', app.prioritarios(),
  'hilos', app.hilos_de_valoracion(),
  'altas', app.altas_iniciadas_vigentes(),
  'guardia', app.guardia_en(now())));

-- ── 2. La tarea: una copia por servicio activo; el error de C no detiene a A ni a B ──
reset role;
select pg_temp.como(null);
create function pg_temp.romper_c() returns trigger language plpgsql as $$
begin
  if new.servicio_id = '00000000-0000-0000-0000-0000000680b3' then
    raise exception 'falla de prueba';
  end if;
  return new;
end $$;
create trigger romper_c before insert on public.censos_diarios
  for each row execute function pg_temp.romper_c();
do $$
declare
  n integer;
begin
  -- Solo los de esta prueba (la base puede tener otros servicios de otras pruebas).
  update public.servicios set activo = false
   where id::text not like '00000000-0000-0000-0000-0000000680b%' and activo;
  n := app.tomar_censos_diarios();
  assert n = 2, format('dos copias (A y B), C falló sin detenerlas: %s', n);
  assert app.tomar_censos_diarios() = 0, 'idempotente: una por servicio y día';
  assert app.tomar_censo_diario_servicio('00000000-0000-0000-0000-0000000680b1') = false;
  assert not exists (select from public.censos_diarios where servicio_id = '00000000-0000-0000-0000-0000000680b3');
  -- El contexto de tarea no queda vivo: sin sesión no hay servicio.
  assert not exists (select from privado.servicio_de_tarea), 'la tarea quita su contexto';
  assert app.servicio_id() is null and app.unidad_id() is null and app.ambito() is null;
end $$;
drop trigger romper_c on public.censos_diarios;

do $$
declare
  a public.censos_diarios;
  b public.censos_diarios;
  l jsonb := (select v from lectura where servicio = 'a');
begin
  select * into a from public.censos_diarios where servicio_id = '00000000-0000-0000-0000-0000000680b1';
  select * into b from public.censos_diarios where servicio_id = '00000000-0000-0000-0000-0000000680b2';
  -- El día de guardia y las 07:00 de la zona de CADA unidad.
  assert a.fecha = app.dia_de_guardia_de(a.servicio_id, a.tomado_en), a.fecha::text;
  assert a.programado_para = (a.fecha + time '07:00') at time zone 'America/Merida', a.programado_para::text;
  assert a.zona_horaria = 'America/Merida' and b.zona_horaria = 'America/Mexico_City';
  assert b.fecha = app.dia_de_guardia_de(b.servicio_id, b.tomado_en), b.fecha::text;
  assert b.programado_para = (b.fecha + time '07:00') at time zone 'America/Mexico_City', b.programado_para::text;
  assert a.unidad_id = '00000000-0000-0000-0000-0000000680a1' and b.unidad_id = '00000000-0000-0000-0000-0000000680a2';
  assert a.servicio_nombre = 'Ortopedia A' and b.servicio_nombre = 'Ortopedia B';
  assert a.pacientes = 2 and b.pacientes = 1, format('%s y %s', a.pacientes, b.pacientes);
  assert a.forma = 1;
  -- La copia ES la lectura del papel de su servicio (mismas funciones, sin copiar su lógica).
  assert pg_temp.sin_lector(pg_temp.sin_instante(a.contenido -> 'censo')) = pg_temp.sin_lector(l -> 'censo'),
    'el censo congelado de A es el que lee el piso de A';
  assert pg_temp.sin_lector(a.contenido - 'censo') = pg_temp.sin_lector(l - 'censo'),
    'asignaciones, prioritarios, hilos, altas y guardia, iguales';
  assert a.contenido -> 'censo' -> 'servicio' ->> 'nombre' = 'Ortopedia A';
  assert a.contenido -> 'censo' ->> 'zona_horaria' = 'America/Merida';
  assert b.contenido -> 'censo' ->> 'zona_horaria' = 'America/Mexico_City';
  -- El prioritario del jefe va en la copia (el impreso lo marca).
  assert exists (select from jsonb_array_elements(a.contenido -> 'prioritarios' -> 'activos') x
                  where x ->> 'pendiente_id' = pg_temp.k('pa1')::text), a.contenido -> 'prioritarios';
  -- Nada de la vecina en cada una.
  assert not (a.contenido::text like '%Vecino%'), 'en A no hay nada de B';
  assert not (b.contenido::text like '%A Uno%') and not (b.contenido::text like '%A Dos%'), 'en B no hay nada de A';
  assert (select count(*) from jsonb_array_elements(b.contenido -> 'censo' -> 'pacientes')) = 1;
  assert b.contenido -> 'prioritarios' -> 'activos' = '[]'::jsonb, b.contenido -> 'prioritarios';
end $$;

-- ── 3. Un contexto ajeno (otra transacción) no se usa ─────────────────────────
do $$
begin
  insert into privado.servicio_de_tarea values (txid_current() + 1000, '00000000-0000-0000-0000-0000000680b1',
                                                '00000000-0000-0000-0000-0000000680a1');
  assert app.servicio_id() is null, 'el contexto de otra transacción no cuenta';
  delete from privado.servicio_de_tarea;
end $$;

-- ── 4. Inmutable y congelada ──────────────────────────────────────────────────
do $$
begin
  assert pg_temp.error_de($q$update public.censos_diarios set pacientes = 9
                             where servicio_id = '00000000-0000-0000-0000-0000000680b1'$q$) like 'P0001:%';
  assert pg_temp.error_de($q$update public.censos_diarios set fecha = fecha - 1
                             where servicio_id = '00000000-0000-0000-0000-0000000680b1'$q$) like 'P0001:%';
  assert pg_temp.error_de($q$delete from public.censos_diarios
                             where servicio_id = '00000000-0000-0000-0000-0000000680b1'$q$) like 'P0001:%';
end $$;
-- El paciente cambia después: la copia no.
update public.pacientes set nombre_completo = 'Paciente Cambiado Despues'
 where id = (select paciente_id from public.estancias where id = pg_temp.k('a1'));
update public.estancias set cama = '399' where id = pg_temp.k('a1');
do $$
declare
  c jsonb := (select contenido from public.censos_diarios where servicio_id = '00000000-0000-0000-0000-0000000680b1');
begin
  assert c::text like '%Paciente A Uno%' and not (c::text like '%Cambiado Despues%'), 'la copia no cambia';
  assert exists (select from jsonb_array_elements(c -> 'censo' -> 'pacientes') x
                  where x ->> 'estancia_id' = pg_temp.k('a1')::text and x ->> 'cama' = '301');
  assert app.tomar_censo_diario_servicio('00000000-0000-0000-0000-0000000680b1') = false,
    'tampoco se vuelve a tomar';
end $$;

-- ── 5. Quién la lee: solo el jefe de ese servicio ─────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000680f1');
do $$
begin
  assert (select count(*) from public.censos_diarios) = 1, 'el jefe de A ve solo la suya';
  assert (select servicio_id from public.censos_diarios) = '00000000-0000-0000-0000-0000000680b1';
  assert pg_temp.error_de($q$insert into public.censos_diarios (unidad_id, servicio_id, fecha, zona_horaria,
      programado_para, servicio_nombre, pacientes, contenido)
    values ('00000000-0000-0000-0000-0000000680a1', '00000000-0000-0000-0000-0000000680b1', '2020-01-01',
            'America/Mexico_City', now() - interval '1 day', 'x', 0, '{"censo": {}}')$q$) like '42501:%';
  assert pg_temp.error_de($q$update public.censos_diarios set pacientes = 0$q$) like '42501:%';
  assert pg_temp.error_de($q$delete from public.censos_diarios$q$) like '42501:%';
  assert pg_temp.error_de($q$select app.tomar_censos_diarios()$q$) like '42501:%';
  assert pg_temp.error_de($q$select * from privado.servicio_de_tarea$q$) like '42501:%';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000680f2');
do $$
begin
  assert (select count(*) from public.censos_diarios) = 1, 'el jefe de B ve solo la suya';
  assert (select servicio_id from public.censos_diarios) = '00000000-0000-0000-0000-0000000680b2';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000680d1');
do $$
begin
  assert (select count(*) from public.censos_diarios) = 0, 'el residente de A no ve el historial';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000680d9');
do $$
begin
  assert (select count(*) from public.censos_diarios) = 0, 'el residente de B tampoco';
end $$;
select pg_temp.como(null);
do $$
begin
  assert (select count(*) from public.censos_diarios) = 0, 'sin sesión, nada';
end $$;
reset role;
set local role anon;
do $$
begin
  assert pg_temp.error_de($q$select count(*) from public.censos_diarios$q$) like '42501:%';
end $$;

rollback;
