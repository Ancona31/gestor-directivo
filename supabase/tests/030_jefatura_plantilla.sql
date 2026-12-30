-- Pruebas de 0030 (plantilla y rol de médico tratante desde la jefatura): alta y baja lógica del
-- personal por el jefe, días quirúrgicos y de consulta, orden del rol, ausentes fuera del rol,
-- "quién sigue" igual que la asignación real, cierre de dispositivos de una persona y RLS cruzada.
begin;
\ir lib/computadora_del_piso.sql
set constraints all immediate;
-- Alta de personal en dos sentencias (persona y datos propios): se comprueba al confirmar (0171).
set constraints public.datos_propios deferred;

create or replace function pg_temp.debe_fallar(consulta text, motivo text) returns void
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return;
  end;
  raise exception 'Debió fallar: %', motivo;
end $$;

create or replace function pg_temp.filas(consulta text) returns bigint
language plpgsql as $$
declare n bigint;
begin
  execute consulta;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000000a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000000a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000a2');
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000000f1', false), ('00000000-0000-0000-0000-0000000000f2', false),
  ('00000000-0000-0000-0000-0000000000d1', true), ('00000000-0000-0000-0000-0000000000d2', true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1',
   '00000000-0000-0000-0000-0000000000b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000000f1'),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000a2',
   '00000000-0000-0000-0000-0000000000b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000000f2');
insert into privado.enlaces_acceso (id, servicio_id, unidad_id, ambito, token_hash, para_piso) values
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000b1',
   '00000000-0000-0000-0000-0000000000a1', 'personal', sha256('prueba-030'::bytea), true);
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, enlace_id, compartida, origen) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000b1',
   '00000000-0000-0000-0000-0000000000a1', 'personal', '00000000-0000-0000-0000-0000000000e1', true, 'piso'),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000b1',
   '00000000-0000-0000-0000-0000000000a1', 'personal', '00000000-0000-0000-0000-0000000000e1', true, 'piso');

-- Las ayudas de pg_temp para los roles suplantados (0015 quita EXECUTE por omisión)
grant execute on all functions in schema pg_temp to public;
set local role authenticated;

-- ── Alta de personal por el jefe ───────────────────────────────────────────────
-- (Los médicos de base, con id conocido, los siembra el dueño; el alta por la app va sin id.)
reset role;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
select ('00000000-0000-0000-0000-00000000010' || n)::uuid, '00000000-0000-0000-0000-0000000000a1',
       '00000000-0000-0000-0000-0000000000b1', 'medico_base', 'Dr. Prueba ' || n
  from generate_series(1, 4) n;
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
select ('00000000-0000-0000-0000-00000000010' || n)::uuid, '00000000-0000-0000-0000-0000000000a1',
       '00000000-0000-0000-0000-0000000000b1', '9900000' || n, 'matutino', n
  from generate_series(1, 4) n;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000f1');
-- Altas por la app: persona y datos propios en una transacción (0173).
select app.fn_guardias_iniciar(array['A', 'B']);
select app.fn_alta_residente('Residente Prueba', 'R2', (select id from public.guardias where nombre = 'A'));
select app.fn_alta_medico_base('Dr. Alta Nueva', '77770001', 'vespertino', true);
do $$
begin
  assert (select m.orden_rol from public.medicos_base m join public.personal p on p.id = m.personal_id
           where p.nombre_completo = 'Dr. Alta Nueva') = 5,
    'el alta de un médico de base puede entrar al final del rol';
  assert exists (select from public.personal_lista where nombre_completo = 'Residente Prueba' and grado = 'R2'),
    'aparece en la lista de nombres, con su grado';
end $$;

-- El médico de base exige matrícula (válida y no repetida); sin función, el alta queda a medias
-- y la base la rechaza al confirmar; insertar datos propios directo, nunca.
select pg_temp.debe_fallar($q$select app.fn_alta_medico_base('Sin Matrícula', null)$q$, 'médico de base sin matrícula');
select pg_temp.debe_fallar($q$select app.fn_alta_medico_base('Matrícula Mala', '12ab')$q$, 'matrícula no numérica');
select pg_temp.debe_fallar($q$select app.fn_alta_medico_base('Repetido', '99000001')$q$, 'matrícula repetida');
select pg_temp.debe_fallar($q$select app.fn_alta_residente('Grado Raro', 'R9', (select id from public.guardias where nombre = 'A'))$q$, 'grado fuera del catálogo');
select pg_temp.debe_fallar($q$select app.fn_alta_residente('Sin Guardia', 'R1', null)$q$, 'residente sin guardia');
select pg_temp.debe_fallar(
  $q$insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
     select id, unidad_id, servicio_id, 'R1' from public.personal where nombre_completo = 'Dr. Prueba 1'$q$,
  'datos de residente a un médico de base');
-- Alta en otro servicio: nunca (la función usa el servicio de la sesión; directo, la RLS)
select pg_temp.debe_fallar(
  $q$insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
     values ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000b2',
             'residente', 'Intruso')$q$, 'alta en servicio ajeno');

-- Nada se borra: ni el jefe
select pg_temp.debe_fallar(
  $q$delete from public.personal where id = (select id from public.personal where nombre_completo = 'Residente Prueba')$q$, 'delete de personal');

-- ── Días quirúrgicos y de consulta ─────────────────────────────────────────────
-- Directo se escribe el día y la actividad; el turno no (0250). La app los guarda con su función (abajo).
insert into public.asignaciones_semanales (unidad_id, servicio_id, personal_id, dia_semana, actividad)
values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
        '00000000-0000-0000-0000-000000000101', 2, 'quirofano'),
       ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
        '00000000-0000-0000-0000-000000000101', 4, 'quirofano'),
       ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
        '00000000-0000-0000-0000-000000000101', 1, 'consulta');
select pg_temp.debe_fallar($q$update public.asignaciones_semanales set turno = 'matutino'$q$,
  'el turno no se escribe directo (0250)');
select pg_temp.debe_fallar(
  $q$insert into public.asignaciones_semanales (unidad_id, servicio_id, personal_id, dia_semana, actividad)
     values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
             '00000000-0000-0000-0000-000000000101', 2, 'quirofano')$q$, 'mismo día y actividad dos veces');
select pg_temp.debe_fallar(
  $q$insert into public.asignaciones_semanales (unidad_id, servicio_id, personal_id, dia_semana, actividad)
     values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
             '00000000-0000-0000-0000-000000000101', 8, 'consulta')$q$, 'día fuera de 1–7');
-- Se quita anulando; luego se puede volver a asignar
do $$
begin
  assert pg_temp.filas($q$update public.asignaciones_semanales set anulado_en = now()
                          where dia_semana = 4 and anulado_en is null$q$) = 1;
  assert (select count(*) from public.asignaciones_semanales where anulado_en is null) = 2;
end $$;
insert into public.asignaciones_semanales (unidad_id, servicio_id, personal_id, dia_semana, actividad)
values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
        '00000000-0000-0000-0000-000000000101', 4, 'quirofano');
select pg_temp.debe_fallar(
  $q$update public.asignaciones_semanales set anulado_en = null where anulado_en is not null$q$,
  'revivir una asignación anulada');
select pg_temp.debe_fallar(
  $q$update public.asignaciones_semanales set dia_semana = 5 where dia_semana = 2$q$,
  'cambiar el día (columna sin grant)');
select pg_temp.debe_fallar(
  $q$delete from public.asignaciones_semanales$q$, 'delete de asignaciones');
-- Por la función (1322): lo que quita se anula, y lo que agrega o deja queda vigente.
do $$
begin
  assert app.fn_guardar_dias('00000000-0000-0000-0000-000000000101', 'quirofano', array[2])
         = '{"anteriores": [2, 4], "quedaron": [2]}';
  assert (select count(*) from public.asignaciones_semanales where anulado_en is not null) = 2;
  assert (select count(*) from public.asignaciones_semanales where anulado_en is null) = 2;
  -- Los mismos días: contesta que quedaron como estaban y no escribe.
  assert app.fn_guardar_dias('00000000-0000-0000-0000-000000000101', 'quirofano', array[2])
         = '{"anteriores": [2], "quedaron": [2]}';
  assert (select count(*) from public.asignaciones_semanales) = 4, 'sin renglones de más';
  perform app.fn_guardar_dias('00000000-0000-0000-0000-000000000101', 'quirofano', array[4, 2]);
  assert (select count(*) from public.asignaciones_semanales where anulado_en is null) = 3;
end $$;

-- ── Orden del rol ──────────────────────────────────────────────────────────────
do $$
declare r record;
begin
  -- Estado inicial: 1, 2, 3, 4; sin ingresos todavía → sigue el 1
  select * into r from app.rol_del_servicio() where siguiente;
  assert r.nombre_completo = 'Dr. Prueba 1', 'sigue el primero: ' || coalesce(r.nombre_completo, 'nadie');

  -- Reordenar: 3, 1, 2 (el 4 sale del rol)
  assert app.fn_ordenar_rol(array['00000000-0000-0000-0000-000000000103',
    '00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-000000000102']::uuid[]) = 3;
  assert (select string_agg(nombre_completo || '=' || coalesce(orden_rol::text, '-'), ',' order by nombre_completo)
            from app.rol_del_servicio()) = 'Dr. Alta Nueva=-,Dr. Prueba 1=2,Dr. Prueba 2=3,Dr. Prueba 3=1,Dr. Prueba 4=-',
    'orden nuevo';
  select * into r from app.rol_del_servicio() where siguiente;
  assert r.nombre_completo = 'Dr. Prueba 3', 'tras reordenar sigue el nuevo primero';
end $$;

-- Repetidos, residentes, inactivos o ajenos: rechazados sin tocar nada
select pg_temp.debe_fallar(
  $q$select app.fn_ordenar_rol(array['00000000-0000-0000-0000-000000000101',
       '00000000-0000-0000-0000-000000000101']::uuid[])$q$, 'repetido');
select pg_temp.debe_fallar(
  $q$select app.fn_ordenar_rol(array[(select id from public.personal where nombre_completo = 'Residente Prueba')]::uuid[])$q$, 'residente en el rol');
select pg_temp.debe_fallar(
  $q$select app.fn_ordenar_rol(array['00000000-0000-0000-0000-0000000000c2']::uuid[])$q$, 'persona de otro servicio');
select pg_temp.debe_fallar(
  $q$select app.fn_ordenar_rol(array[null]::uuid[])$q$, 'nulo');

-- "Sigue" es exactamente a quien asigna el ingreso real; el ausente no entra al rol
insert into public.ausentismos (unidad_id, servicio_id, personal_id, tipo, desde, hasta)
values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
        '00000000-0000-0000-0000-000000000101', 'vacaciones',
        app.fecha_merida(now()) - 1, app.fecha_merida(now()) + 10);
reset role;
select pg_temp.entrar_al_piso((select id from public.personal where nombre_completo = 'Residente Prueba'),
                              '00000000-0000-0000-0000-0000000000d1');
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
do $$
declare
  previsto text;
  real text;
  i integer;
begin
  for i in 1 .. 5 loop
    perform pg_temp.como('00000000-0000-0000-0000-0000000000f1');
    select nombre_completo into previsto from app.rol_del_servicio() where siguiente;
    perform pg_temp.como('00000000-0000-0000-0000-0000000000d1');
    select p.nombre_completo into real
      from public.personal p
     where p.id = (app.fn_ingresar_paciente(gen_random_uuid(), 'Paciente Rol ' || i, 'urgencias',
                     p_diagnostico_cie10 => 'T14.2', p_nss => lpad((1000000000 + i)::text, 10, '0'), p_agregado => '1M1980OR',
                     p_diagnostico_texto => 'Fractura') ->> 'medico_tratante_id')::uuid;
    assert previsto = real, format('vuelta %s: previsto %s, asignado %s', i, previsto, real);
    assert real <> 'Dr. Prueba 1', 'el ausente no recibe pacientes';
  end loop;
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000000f1');
do $$
declare r record;
begin
  select * into r from app.rol_del_servicio() where nombre_completo = 'Dr. Prueba 1';
  assert r.ausente and r.ausente_hasta = app.fecha_merida(now()) + 10 and r.orden_rol = 2,
    'ausente conserva su lugar y dice hasta cuándo';
  assert (select count(*) from app.rol_del_servicio() where ultimo) = 1;
end $$;

-- ── Baja lógica: sale de la lista de nombres y del rol ─────────────────────────
do $$
begin
  assert pg_temp.filas($q$update public.personal set activo = false
                          where id = '00000000-0000-0000-0000-000000000102'$q$) = 1;
  assert (select orden_rol from public.medicos_base
           where personal_id = '00000000-0000-0000-0000-000000000102') is null, 'la baja lo saca del rol';
  assert not exists (select from app.rol_del_servicio() where nombre_completo = 'Dr. Prueba 2');
  -- Por las funciones (1337): contestan el lugar que tenía, y la reactivación se lo regresa si sigue libre.
  assert app.fn_reactivar_persona('00000000-0000-0000-0000-000000000102', 3::smallint) - 'cambio'
         = '{"igual": false, "lugar": 3}', 'reactivar lo regresa a su lugar';
  assert exists (select from app.rol_del_servicio() where nombre_completo = 'Dr. Prueba 2' and orden_rol = 3);
  assert app.fn_baja_persona('00000000-0000-0000-0000-000000000102') - 'cambio' = '{"igual": false, "lugar": 3}',
    'la baja contesta el lugar que tenía';
  assert not exists (select from app.rol_del_servicio() where nombre_completo = 'Dr. Prueba 2');
  assert exists (select from public.personal where id = '00000000-0000-0000-0000-000000000102' and not activo),
    'el jefe sigue viendo al inactivo';
end $$;
select pg_temp.debe_fallar(
  $q$select app.fn_ordenar_rol(array['00000000-0000-0000-0000-000000000102']::uuid[])$q$, 'inactivo en el rol');

-- ── Cerrar los dispositivos de una persona ─────────────────────────────────────
reset role;
select pg_temp.entrar_al_piso((select id from public.personal where nombre_completo = 'Residente Prueba'),
                              '00000000-0000-0000-0000-0000000000d2');
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d2');
select pg_temp.como('00000000-0000-0000-0000-0000000000f1');
do $$
begin
  assert pg_temp.filas($q$update public.sesiones_dispositivo set revocada_en = now()
                          where personal_declarado_id = (select id from public.personal where nombre_completo = 'Residente Prueba')
                            and revocada_en is null$q$) = 2, 'revoca sus dos dispositivos';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
do $$
begin
  assert (app.sesion()).id is null, 'el dispositivo revocado queda fuera';
end $$;

-- ── Otros: personal, otro servicio y sin sesión ────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select pg_temp.debe_fallar($q$select * from app.rol_del_servicio()$q$, 'rol sin sesión');
select pg_temp.como('00000000-0000-0000-0000-0000000000f2');
do $$
begin
  assert (select count(*) from app.rol_del_servicio()) = 0, 'B no ve el rol de A';
  assert (select count(*) from public.asignaciones_semanales) = 0, 'B no ve asignaciones de A';
  assert pg_temp.filas($q$update public.personal set nombre_completo = 'Hackeado'
                          where id = '00000000-0000-0000-0000-000000000101'$q$) = 0, 'B no edita a A';
end $$;
select pg_temp.debe_fallar(
  $q$select app.fn_editar_persona('00000000-0000-0000-0000-000000000101', 'nombre_completo', 'Otro Nombre')$q$, 'B no edita a A por la función');
select pg_temp.debe_fallar(
  $q$select app.fn_ordenar_rol(array['00000000-0000-0000-0000-000000000103']::uuid[])$q$, 'B ordena el rol de A');

-- Auditoría de la plantilla y del rol
reset role;
do $$
begin
  assert exists (select from auditoria.cambios where tabla = 'public.asignaciones_semanales' and operacion = 'I'
                    and ambito = 'jefe' and personal_declarado_id = '00000000-0000-0000-0000-0000000000c1');
  assert exists (select from auditoria.cambios where tabla = 'public.medicos_base' and operacion = 'U'
                    and 'orden_rol' = any (campos) and ambito = 'jefe');
  assert exists (select from auditoria.cambios where tabla = 'public.residentes' and operacion = 'I'
                    and ambito = 'jefe' and personal_declarado_id = '00000000-0000-0000-0000-0000000000c1'),
    'el alta del residente queda a nombre del jefe';
  assert exists (select from auditoria.cambios where tabla = 'public.personal' and operacion = 'U'
                    and 'activo' = any (campos));
end $$;

rollback;
