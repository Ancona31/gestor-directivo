-- Pruebas de 0070 (pantallas del censo): deshacer un pendiente resuelto con un toque.
-- Abre uno nuevo encadenado al cerrado, cancela el "¿ya se tomaron?" que abrió el cierre, es
-- idempotente, solo lo hace quien lo cerró y dentro de 10 minutos, y respeta servicio y sesión.
begin;
\ir lib/computadora_del_piso.sql
set constraints all immediate;
-- Alta de personal en dos sentencias (persona y datos propios): se comprueba al confirmar (0171).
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
create or replace function pg_temp.abierto(estancia uuid, t public.tipo_pendiente) returns uuid
language sql as $$
  select id from public.pendientes where estancia_id = estancia and tipo = t and estado = 'abierto'
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000070a1', 'Hospital de prueba 70A'),
  ('00000000-0000-0000-0000-0000000070a2', 'Hospital de prueba 70B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000070b1', '00000000-0000-0000-0000-0000000070a1', 'Ortopedia 70A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000070b2', '00000000-0000-0000-0000-0000000070a2', 'Ortopedia 70B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables) values
  ('00000000-0000-0000-0000-0000000070b1', '00000000-0000-0000-0000-0000000070a1', 20),
  ('00000000-0000-0000-0000-0000000070b2', '00000000-0000-0000-0000-0000000070a2', 20);
select app.sembrar_catalogos_servicio('00000000-0000-0000-0000-0000000070b1');
insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-0000000070f1', false);
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000070d' || n)::uuid, true from generate_series(1, 3) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000070c1', '00000000-0000-0000-0000-0000000070a1',
   '00000000-0000-0000-0000-0000000070b1', 'jefe', 'Jefe Prueba 70', '00000000-0000-0000-0000-0000000070f1');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000070c2', '00000000-0000-0000-0000-0000000070a1', '00000000-0000-0000-0000-0000000070b1', 'residente', 'Residente Prueba 70 Uno'),
  ('00000000-0000-0000-0000-0000000070c3', '00000000-0000-0000-0000-0000000070a1', '00000000-0000-0000-0000-0000000070b1', 'residente', 'Residente Prueba 70 Dos');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000070c2', '00000000-0000-0000-0000-0000000070a1', '00000000-0000-0000-0000-0000000070b1', null, 'R2');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000070c3', '00000000-0000-0000-0000-0000000070a1', '00000000-0000-0000-0000-0000000070b1', null, 'R3');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000070e1', '00000000-0000-0000-0000-0000000070a1', '00000000-0000-0000-0000-0000000070b1', 'medico_base', 'Dr. Prueba 70');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol) values
  ('00000000-0000-0000-0000-0000000070e1', '00000000-0000-0000-0000-0000000070a1', '00000000-0000-0000-0000-0000000070b1', '99007001', null, 1);
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000070b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000070b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000070d1', null, null)).id;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000070d2', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000070d3', null, null)).id;
-- 0252: capturar exige persona declarada: el dispositivo de B eligió a su residente.
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000070cb', '00000000-0000-0000-0000-0000000070a2', '00000000-0000-0000-0000-0000000070b2', 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000070cb', '00000000-0000-0000-0000-0000000070a2', '00000000-0000-0000-0000-0000000070b2', null, 'R2');
update public.sesiones_dispositivo set personal_declarado_id = '00000000-0000-0000-0000-0000000070cb' where id = '00000000-0000-0000-0000-0000000070d3';
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

set local role authenticated;
-- Dispositivo 1: Residente Uno. Dispositivo 2: Residente Dos.
select pg_temp.como('00000000-0000-0000-0000-0000000070d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000070c3');
select pg_temp.como('00000000-0000-0000-0000-0000000070d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000070c2');

do $$
declare
  e uuid;
  r jsonb;
  labs uuid;
  tomados uuid;
  nuevo uuid;
begin
  e := pg_temp.guardar('e', (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(),
         p_nombre_completo => 'Paciente Prueba 70', p_via_ingreso => 'urgencias', p_nss => '7000000001',
         p_agregado => '1M1970OR', p_diagnostico_texto => 'Fractura', p_cama => '701') ->> 'estancia_id')::uuid);
  labs := pg_temp.abierto(e, 'labs_prequirurgicos');
  assert labs is not null, 'urgencias abre labs prequirúrgicos';

  -- Ciclo (0401): «Hecho» en el primer tiempo de labs = ya se pidió; el MISMO pendiente pasa a
  -- «recabar». Deshacer lo regresa a «pedir» (sin renglón nuevo ni «¿ya se tomaron?»).
  r := app.fn_resolver_pendiente(labs);
  assert (r ->> 'avanzo')::boolean and pg_temp.abierto(e, 'labs_prequirurgicos') = labs, r::text;
  assert pg_temp.abierto(e, 'labs_tomados') is null, 'ya no nace «¿ya se tomaron?»';
  r := app.fn_deshacer_pendiente(labs);
  assert (r -> 'pendiente' ->> 'id')::uuid = labs and r -> 'solicitud_deshecha' ->> 'pendiente_id' = labs::text, r::text;
  assert not exists (select from public.pendiente_solicitudes s where s.pendiente_id = labs and s.deshecha_en is null),
    'regresa a pedir';
  -- Otra vez: deshacer sin solicitud vigente no hace nada.
  r := app.fn_deshacer_pendiente(labs);
  assert (r -> 'pendiente' ->> 'id')::uuid = labs and r -> 'solicitud_deshecha' = 'null'::jsonb;

  -- Un cierre (ECG) se deshace con un renglón nuevo encadenado.
  r := app.fn_resolver_pendiente(pg_temp.abierto(e, 'ecg'));
  tomados := (r -> 'pendiente' ->> 'id')::uuid;
  assert (select estado = 'resuelto' from public.pendientes where id = tomados);
  r := app.fn_deshacer_pendiente(tomados);
  nuevo := (r -> 'pendiente' ->> 'id')::uuid;
  assert nuevo <> tomados and pg_temp.abierto(e, 'ecg') = nuevo, 'abre uno nuevo';
  assert (select origen = 'cadena' and anterior_id = tomados and datos ->> 'deshace' = tomados::text
            from public.pendientes where id = nuevo), 'encadenado al cerrado';
  assert (select estado = 'resuelto' from public.pendientes where id = tomados), 'lo cerrado sigue cerrado';

  -- Idempotente: deshacer de nuevo devuelve el mismo.
  r := app.fn_deshacer_pendiente(tomados);
  assert (r -> 'pendiente' ->> 'id')::uuid = nuevo;
  assert (select count(*) from public.pendientes where estancia_id = e and tipo = 'ecg'
            and estado = 'abierto') = 1;

  -- Sobre uno abierto no hace nada.
  r := app.fn_deshacer_pendiente(nuevo);
  assert (r -> 'pendiente' ->> 'id')::uuid = nuevo and r -> 'cancelado' = 'null'::jsonb;

  -- "Otro" con texto: vuelve con su texto.
  perform app.fn_crear_pendiente(e, 'otro', 'Resultado de cultivo');
  r := app.fn_resolver_pendiente((select id from public.pendientes where estancia_id = e and tipo = 'otro' and estado = 'abierto'),
                                 'Hecho, sin novedad');
  r := app.fn_deshacer_pendiente((r -> 'pendiente' ->> 'id')::uuid);
  assert r -> 'pendiente' ->> 'descripcion' = 'Resultado de cultivo' and r -> 'pendiente' ->> 'estado' = 'abierto';

  -- Si ya hay otro igual abierto, no duplica ni dice que lo deshizo: los dos se quedan como están (1386).
  r := app.fn_resolver_pendiente(pg_temp.abierto(e, 'ecg'));
  nuevo := (app.fn_crear_pendiente(e, 'ecg')).id;
  assert pg_temp.error_de(format('select app.fn_deshacer_pendiente(%L)', r -> 'pendiente' ->> 'id')) like 'P0001:%ya agregó otro igual%';
  assert (select estado = 'resuelto' from public.pendientes where id = (r -> 'pendiente' ->> 'id')::uuid)
     and pg_temp.abierto(e, 'ecg') = nuevo;
  assert (select count(*) from public.pendientes where estancia_id = e and tipo = 'ecg' and estado = 'abierto') = 1;
end $$;

-- Otra persona del mismo servicio no puede deshacer lo que marcó Residente Uno.
select app.fn_resolver_pendiente(pg_temp.abierto(pg_temp.k('e'), 'rx_torax'));
select pg_temp.guardar('rx', (select id from public.pendientes
                               where estancia_id = pg_temp.k('e') and tipo = 'rx_torax' and estado = 'resuelto'));
select pg_temp.como('00000000-0000-0000-0000-0000000070d2');
do $$
begin
  assert pg_temp.error_de(format('select app.fn_deshacer_pendiente(%L)', pg_temp.k('rx'))) like '42501:%',
    'solo quien lo marcó';
end $$;

-- Otro servicio: no lo encuentra. Sin sesión: no pasa.
select pg_temp.como('00000000-0000-0000-0000-0000000070d3');
select pg_temp.entrar_alguien_al_piso();
do $$
begin
  assert pg_temp.error_de(format('select app.fn_deshacer_pendiente(%L)', pg_temp.k('rx'))) like 'P0002:%',
    'otro servicio';
end $$;
select pg_temp.como(null);
do $$
begin
  assert pg_temp.error_de(format('select app.fn_deshacer_pendiente(%L)', pg_temp.k('rx'))) like '42501:%',
    'sin sesión';
end $$;
reset role;
do $$
begin
  assert pg_temp.error_de(format('set local role anon; select app.fn_deshacer_pendiente(%L)', pg_temp.k('rx')))
    like '42501:%', 'anónimo';
end $$;

-- Pasados 10 minutos ya no se deshace (se simula moviendo el cierre como superusuario).
alter table public.pendientes disable trigger fila_fija;
update public.pendientes set cerrado_en = now() - interval '11 minutes' where id = pg_temp.k('rx');
alter table public.pendientes enable trigger fila_fija;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000070d1');
do $$
begin
  assert pg_temp.error_de(format('select app.fn_deshacer_pendiente(%L)', pg_temp.k('rx'))) like 'P0001:%',
    'fuera de tiempo';
end $$;

-- El jefe deshace lo que él mismo marcó.
select pg_temp.como('00000000-0000-0000-0000-0000000070f1');
do $$
declare r jsonb;
begin
  r := app.fn_resolver_pendiente(pg_temp.abierto(pg_temp.k('e'), 'ecg'));
  r := app.fn_deshacer_pendiente((r -> 'pendiente' ->> 'id')::uuid);
  assert r -> 'pendiente' ->> 'estado' = 'abierto', 'jefe';
end $$;

reset role;
rollback;
