-- Pruebas del núcleo clínico-quirúrgico (0013): identidad (NSS/CURP), ingreso idempotente,
-- reingreso, historial de estados, egreso y deshacer egreso, cirugías, incapacidades y RLS.
-- La concurrencia real (dos conexiones) está en concurrencia_clinico.sh.
begin;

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

-- Ids que se pasan entre bloques y roles.
create temp table k (nombre text primary key, id uuid not null);
grant select, insert, update on k to authenticated;
create or replace function pg_temp.k(n text) returns uuid
language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$
  insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id
$$;

-- ── Identidad: mismos casos que src/lib/dominio/nss.test.ts y curp.test.ts ─────────
do $$
begin
  -- Desde 0016: 10 dígitos, u 11 con verificador correcto (los casos de 016 y de nss.test.ts).
  assert app.nss_valido('12345678903'), 'NSS válido';
  assert app.nss_valido('1234-5678-903'), 'NSS con guiones';
  assert app.nss_valido(' 12-34 567.890 3 '), 'NSS con espacios y puntos';
  assert app.nss_valido('00000000000'), 'NSS de ceros';
  assert app.normalizar_nss(' 12-34 567.890 3 ') = '12345678903';
  assert not app.nss_valido(''), 'vacío';
  assert not app.nss_valido('  - '), 'vacío tras normalizar';
  assert not app.nss_valido(null), 'nulo';
  assert not app.nss_valido('1234567890A'), 'caracteres';
  assert app.nss_valido('1234567890'), '10 dígitos sin verificador';
  assert not app.nss_valido('123456789'), 'longitud corta';
  assert not app.nss_valido('123456789031'), 'longitud larga';
  assert not app.nss_valido('12345678904'), 'verificador';

  assert app.digito_verificador_curp('HEGG560427MVZRRL0') = 4, 'ejemplo de RENAPO';
  assert app.curp_valida('HEGG560427MVZRRL04');
  assert app.curp_fecha_nacimiento('HEGG560427MVZRRL04') = date '1956-04-27';
  assert app.curp_valida(' hegg 560427 mvzrrl04 '), 'minúsculas y espacios';
  assert not app.curp_valida('PEXA050229HYNRRBA' || app.digito_verificador_curp('PEXA050229HYNRRBA')),
    '2005 no es bisiesto';
  assert app.curp_fecha_nacimiento('PEXA040229HYNRRBA' || app.digito_verificador_curp('PEXA040229HYNRRBA'))
       = date '2004-02-29', 'siglo XXI con letra';
  assert app.curp_fecha_nacimiento('PEXA040229HYNRRB0' || app.digito_verificador_curp('PEXA040229HYNRRB0'))
       = date '1904-02-29', 'siglo XX con dígito';
  assert app.curp_valida('PEXA900101XYNRRB0' || app.digito_verificador_curp('PEXA900101XYNRRB0')), 'sexo X';
  assert app.curp_valida('PEXA900101HNERRB0' || app.digito_verificador_curp('PEXA900101HNERRB0')), 'NE';
  assert not app.curp_valida(''), 'vacía';
  assert not app.curp_valida('HEGG560427MVZRRL0'), 'longitud corta';
  assert not app.curp_valida('HEGG560427MVZRRL045'), 'longitud larga';
  assert not app.curp_valida('H1GG560427MVZRRL04'), 'formato';
  assert not app.curp_valida('HBGG560427MVZRRL04'), 'segunda letra vocal o X';
  assert not app.curp_valida('HEGG560427QVZRRL04'), 'sexo';
  assert not app.curp_valida('HEGG560427MVZARL04'), 'vocal en consonantes';
  assert not app.curp_valida('HEGG560427MXXRRL04'), 'entidad';
  assert not app.curp_valida('HEGG561327MVZRRL04'), 'mes 13';
  assert not app.curp_valida('HEGG560027MVZRRL04'), 'mes 00';
  assert not app.curp_valida('HEGG560431MVZRRL04'), '31 de abril';
  assert not app.curp_valida('HEGG560427MVZRRL05'), 'verificador';
end $$;

-- ── Datos: A1/b1 Ortopedia A · A2/b2 Ortopedia B · A1/b3 otro servicio de la unidad A ───
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000000a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000000a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000a2', 'Ortopedia B', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000000b3', '00000000-0000-0000-0000-0000000000a1', 'Cirugía A', 'cirugia');
insert into public.configuracion_servicio (servicio_id, unidad_id) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000a2'),
  ('00000000-0000-0000-0000-0000000000b3', '00000000-0000-0000-0000-0000000000a1');
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000000f1', false), ('00000000-0000-0000-0000-0000000000f2', false);
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000000d' || n)::uuid, true from generate_series(1, 6) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1',
   '00000000-0000-0000-0000-0000000000b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000000f1'),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000a2',
   '00000000-0000-0000-0000-0000000000b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000000f2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'residente', 'Residente Prueba A');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', null, 'R2');
select app.sembrar_catalogos_servicio('00000000-0000-0000-0000-0000000000b1');

-- d1 personal A · d2 personal B · d3 kiosko A · d4 pantalla A · d5 quirófano A · d6 personal b3
select (app.canjear_enlace(app.crear_enlace('00000000-0000-0000-0000-0000000000b1', 'personal'),
  '00000000-0000-0000-0000-0000000000d1', null, null)).id;
select (app.canjear_enlace(app.crear_enlace('00000000-0000-0000-0000-0000000000b2', 'personal'),
  '00000000-0000-0000-0000-0000000000d2', null, null)).id;
select (app.canjear_enlace(app.crear_enlace('00000000-0000-0000-0000-0000000000b1', 'kiosko'),
  '00000000-0000-0000-0000-0000000000d3', null, null)).id;
select (app.canjear_enlace(app.crear_enlace('00000000-0000-0000-0000-0000000000b1', 'pantalla'),
  '00000000-0000-0000-0000-0000000000d4', null, null)).id;
select (app.canjear_enlace(app.crear_enlace('00000000-0000-0000-0000-0000000000b1', 'quirofano'),
  '00000000-0000-0000-0000-0000000000d5', null, null)).id;
select (app.canjear_enlace(app.crear_enlace('00000000-0000-0000-0000-0000000000b3', 'personal'),
  '00000000-0000-0000-0000-0000000000d6', null, null)).id;
-- 0252: capturar exige persona declarada. Cada dispositivo personal eligió su nombre (lo que
-- hace /elige-nombre con app.declarar_personal); B y b3 tienen su residente.
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000000c4', '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000b2', 'residente', 'Residente Prueba B'),
  ('00000000-0000-0000-0000-0000000000c5', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b3', 'residente', 'Residente Prueba Cirugía');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000000c4', '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000b2', null, 'R2'),
  ('00000000-0000-0000-0000-0000000000c5', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b3', null, 'R2');
update public.sesiones_dispositivo s
   set personal_declarado_id = v.persona
  from (values ('00000000-0000-0000-0000-0000000000d1'::uuid, '00000000-0000-0000-0000-0000000000c3'::uuid),
               ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000c4'),
               ('00000000-0000-0000-0000-0000000000d6', '00000000-0000-0000-0000-0000000000c5')) v (sesion, persona)
 where s.id = v.sesion;

-- ── Restricciones de tabla (como superusuario) ─────────────────────────────────
select pg_temp.debe_fallar(
  $q$insert into public.pacientes (unidad_id, servicio_id, nss, nombre_completo) values
     ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', '12345678904', 'NSS Malo')$q$,
  'NSS con verificador inválido');
select pg_temp.debe_fallar(
  $q$insert into public.pacientes (unidad_id, servicio_id, nombre_completo) values
     ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'Sin NSS Ni Provisional')$q$,
  'sin NSS debe ser provisional');
select pg_temp.debe_fallar(
  $q$insert into public.pacientes (unidad_id, servicio_id, curp, nombre_completo, provisional) values
     ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
      'HEGG560427MVZRRL05', 'CURP Mala', true)$q$, 'CURP inválida');
select pg_temp.debe_fallar(
  $q$insert into public.pacientes (unidad_id, servicio_id, nombre_completo, provisional, alergias, sin_alergias_conocidas)
     values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
             'Alergias Contradictorias', true, array['penicilina'], true)$q$, 'alergias y "sin alergias"');

-- ── Ingreso desde el dispositivo personal de A ─────────────────────────────────
-- Desde 0015 las funciones nuevas nacen sin EXECUTE para PUBLIC (también las de pg_temp):
-- las ayudas de esta prueba se abren a los roles que la prueba suplanta.
-- 0251: app.fn_egresar ya no existe; se egresa por app.fn_egresar_censo (la de la app) y se
-- devuelve la fila, como hacía la vieja.
create or replace function pg_temp.egresar(estancia uuid, tipo public.tipo_egreso) returns public.estancias
language plpgsql as $egr$
declare r public.estancias;
begin
  perform app.fn_egresar_censo(estancia, tipo,
    case when tipo <> 'defuncion' then 'propios_medios'::public.medio_egreso end,
    p_pendientes => 'no_aplican');  -- 0593: ningún egreso deja pendientes sin decidir
  select * into r from public.estancias where id = estancia;
  return r;
end $egr$;
grant execute on all functions in schema pg_temp to public;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');

do $$
declare r jsonb; r2 jsonb;
begin
  r := app.fn_ingresar_paciente(
    p_clave_idempotencia => '00000000-0000-0000-0000-00000000e001',
    p_nombre_completo => 'José Pérez Ñúñez', p_diagnostico_texto => 'Fractura', p_via_ingreso => 'urgencias',
    p_nss => '1234-5678-903', p_agregado => '1m1980or', p_edad_al_ingreso => 70,
    p_cama => '12A', p_diagnostico_cie10 => 's720', p_lado => 'derecho', p_alergias => array['penicilina']);
  assert r ->> 'resultado' = 'creada', r::text;
  assert r ->> 'reingreso_de_id' is null;
  perform pg_temp.guardar('titular', (r ->> 'paciente_id')::uuid);
  perform pg_temp.guardar('e_titular', (r ->> 'estancia_id')::uuid);

  -- Doble envío (misma clave): misma estancia, nada nuevo.
  r2 := app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', 
    p_clave_idempotencia => '00000000-0000-0000-0000-00000000e001',
    p_nombre_completo => 'José Pérez Ñúñez', p_diagnostico_texto => 'Fractura', p_via_ingreso => 'urgencias',
    p_nss => '12345678903', p_agregado => '1M1980OR', p_edad_al_ingreso => 70);
  assert r2 ->> 'resultado' = 'repetida' and r2 ->> 'estancia_id' = r ->> 'estancia_id', r2::text;
  assert (select count(*) from public.estancias) = 1, 'sin duplicado por doble envío';
  assert (select count(*) from public.pacientes) = 1;

  -- Otro envío (clave perdida) del mismo paciente: devuelve su estancia activa.
  r2 := app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', 
    p_clave_idempotencia => '00000000-0000-0000-0000-00000000e002',
    p_nombre_completo => 'José Pérez', p_diagnostico_texto => 'Fractura', p_via_ingreso => 'urgencias',
    p_nss => '12345678903', p_agregado => '1M1980OR', p_edad_al_ingreso => 70);
  assert r2 ->> 'resultado' = 'ya_internado' and r2 ->> 'estancia_id' = r ->> 'estancia_id', r2::text;
  assert (select count(*) from public.estancias) = 1, 'una estancia activa por paciente';

  -- Lo guardado quedó normalizado.
  assert (select nss || '/' || agregado from public.pacientes) = '1234567890/1M1980OR';
  assert (select nombre_busqueda from public.pacientes) = 'JOSE PEREZ NUNEZ';
  assert (select diagnostico_cie10 from public.estancias) = 'S72.0';
  assert (select estado from public.estancias) = 'recien_ingresado';
  assert (select nombre_completo from public.pacientes) = 'José Pérez Ñúñez', 'el nombre registrado manda';

  -- Beneficiaria: mismo NSS, otro agregado → otra persona.
  r := app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', 
    p_clave_idempotencia => '00000000-0000-0000-0000-00000000e003',
    p_nombre_completo => 'María López', p_diagnostico_texto => 'Fractura', p_via_ingreso => 'consulta_externa',
    p_nss => '12345678903', p_agregado => '2F1985OR', p_edad_al_ingreso => 40);
  assert r ->> 'resultado' = 'creada';
  assert (r ->> 'paciente_id')::uuid <> pg_temp.k('titular'), 'beneficiaria distinta del titular';
  assert (select count(*) from public.pacientes where nss = '1234567890') = 2;
  perform pg_temp.guardar('e_beneficiaria', (r ->> 'estancia_id')::uuid);

  -- Provisional (sin NSS): desde 0016 solo el jefe, con p_sin_afiliacion (ver abajo).
  assert pg_temp.error_de($q$select app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', 
    p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Desconocido Urgencias',
    p_diagnostico_texto => 'Fractura', p_via_ingreso => 'urgencias', p_edad_al_ingreso => 30,
    p_sin_afiliacion => true)$q$) like '42501:%jefe%', 'el residente no ingresa sin afiliación';

  -- CURP: edad, sexo y fecha de nacimiento salen de ella.
  r := app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', 
    p_clave_idempotencia => '00000000-0000-0000-0000-00000000e005',
    p_nombre_completo => 'Gloria Hernández', p_diagnostico_texto => 'Fractura', p_via_ingreso => 'urgencias',
    p_nss => '00000000000', p_agregado => '1F1956OR', p_curp => 'hegg560427mvzrrl04', p_ingreso_en => timestamptz '2026-04-27 12:00-06');
  assert (select sexo = 'F' and fecha_nacimiento = date '1956-04-27' and curp = 'HEGG560427MVZRRL04'
            from public.pacientes where id = (r ->> 'paciente_id')::uuid), 'datos de la CURP';
  assert (select edad_al_ingreso from public.estancias where id = (r ->> 'estancia_id')::uuid) = 70,
    'cumple 70 el día del ingreso';
  perform pg_temp.guardar('e_curp', (r ->> 'estancia_id')::uuid);
end $$;

select pg_temp.como('00000000-0000-0000-0000-0000000000f1');
do $$
declare r jsonb;
begin
  r := app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', 
    p_clave_idempotencia => '00000000-0000-0000-0000-00000000e004',
    p_nombre_completo => 'Desconocido Urgencias', p_diagnostico_texto => 'Politrauma',
    p_via_ingreso => 'urgencias', p_edad_al_ingreso => 30, p_sin_afiliacion => true,
    p_grave => true, p_grave_motivo => 'Politrauma');
  assert (select provisional and nss is null from public.pacientes where id = (r ->> 'paciente_id')::uuid);
  assert (select grave and grave_desde is not null from public.estancias
           where id = (r ->> 'estancia_id')::uuid), 'grave con sello';
  perform pg_temp.guardar('provisional', (r ->> 'paciente_id')::uuid);
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');

-- Rechazos con mensaje
do $$
begin
  assert pg_temp.error_de($q$select app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', 
    p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'NSS Malo', p_diagnostico_texto => 'Fractura', p_via_ingreso => 'urgencias',
    p_nss => '12345678904', p_agregado => '1M1990OR', p_edad_al_ingreso => 30)$q$) like '22023:%verificador%', 'NSS inválido';
  assert pg_temp.error_de($q$select app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', 
    p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Sin Afiliación', p_diagnostico_texto => 'Fractura', p_via_ingreso => 'urgencias')$q$)
    like '22023:%NSS y el agregado%', 'sin NSS ni agregado';
  assert pg_temp.error_de($q$select app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', 
    p_clave_idempotencia => null, p_nombre_completo => 'Sin Clave', p_diagnostico_texto => 'Fractura', p_via_ingreso => 'urgencias',
    p_edad_al_ingreso => 30)$q$) like '22023:%', 'sin clave de idempotencia';
  assert pg_temp.error_de($q$select app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', 
    p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Grave Sin Motivo',
    p_diagnostico_texto => 'Fractura', p_via_ingreso => 'urgencias', p_edad_al_ingreso => 30, p_nss => '5555555555', p_agregado => '1M1990OR', p_grave => true)$q$) like '22023:%', 'grave sin motivo';
  assert pg_temp.error_de($q$select app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', 
    p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Futuro', p_diagnostico_texto => 'Fractura', p_via_ingreso => 'urgencias',
    p_edad_al_ingreso => 30, p_nss => '5555555555', p_agregado => '1M1990OR', p_ingreso_en => now() + interval '1 day')$q$) like '22023:%', 'ingreso futuro';
  assert pg_temp.error_de($q$select app.fn_ingresar_paciente(
    p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Dx Inexistente', p_diagnostico_texto => 'Fractura', p_via_ingreso => 'urgencias',
    p_edad_al_ingreso => 30, p_nss => '5555555555', p_agregado => '1M1990OR', p_diagnostico_cie10 => 'A00.5')$q$) like '22023:%catálogo%', 'diagnóstico fuera del catálogo (desde 1137 lo dice la regla, antes que la llave)';
end $$;

-- El personal no escribe directo lo delicado
select pg_temp.debe_fallar(
  $q$insert into public.estancias (unidad_id, servicio_id, paciente_id, clave_idempotencia, origen, edad_al_ingreso)
     values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
             pg_temp.k('titular'), gen_random_uuid(), 'urgencias', 50)$q$, 'alta directa de estancia');
select pg_temp.debe_fallar($q$update public.estancias set egreso_en = now(), egreso_tipo = 'alta'$q$,
  'egreso por update directo');
select pg_temp.debe_fallar($q$update public.estancias set servicio_id = '00000000-0000-0000-0000-0000000000b2'$q$,
  'cambiar servicio_id');
select pg_temp.debe_fallar($q$update public.estancias set paciente_id = pg_temp.k('provisional')$q$,
  'cambiar paciente_id');
select pg_temp.debe_fallar($q$update public.estancias set hb_ultima = 9$q$, 'hb_ultima es del disparador de labs');
select pg_temp.debe_fallar($q$delete from public.estancias$q$, 'delete');
select pg_temp.debe_fallar($q$insert into public.estancia_estados (unidad_id, servicio_id, estancia_id, estado, manual, desde)
  values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
          pg_temp.k('e_titular'), 'programado', false, now())$q$, 'historial escrito a mano');
select pg_temp.debe_fallar($q$update public.pacientes set servicio_id = '00000000-0000-0000-0000-0000000000b3'$q$,
  'cambiar servicio del paciente');
select pg_temp.debe_fallar($q$update public.pacientes set fusionado_en_id = id$q$, 'fusión directa');

-- 0250: ni lo que antes se permitía (datos clínicos de la estancia activa y del paciente) se
-- escribe directo; va por sus funciones, que suben la versión igual.
do $$
begin
  assert pg_temp.error_de($q$update public.estancias set cama = '14B' where id = pg_temp.k('e_titular')$q$) like '42501:%';
  assert pg_temp.error_de($q$update public.pacientes set tipo_sangre = 'O+' where id = pg_temp.k('titular')$q$) like '42501:%';
  perform app.fn_cambiar_cama(pg_temp.k('e_titular'), '14B');
  assert (select cama from public.estancias where id = pg_temp.k('e_titular')) = '14B';
  assert (select version from public.estancias where id = pg_temp.k('e_titular')) = 2, 'versión sube';
  assert pg_temp.error_de(format($q$select app.fn_cambiar_estado(%L, 'alta_demorada')$q$, pg_temp.k('e_titular')))
         like '22023:%', 'alta demorada sin causa';
end $$;
-- Las restricciones de la tabla siguen (como dueño: la app ya no llega a la tabla).
reset role;
do $$
begin
  -- 0421: con el protocolo abierto, el candado de alta (P0001) se adelanta al CHECK; ambos rechazan.
  assert pg_temp.error_de($q$update public.estancias set estado = 'alta_demorada', estado_manual = true
    where id = pg_temp.k('e_titular')$q$) similar to '(23514|P0001):%', 'alta demorada sin causa';
  assert pg_temp.error_de($q$update public.estancias set estado = 'listo_para_alta'
    where id = pg_temp.k('e_titular')$q$) similar to '(23514|P0001):%', 'listo para alta no se deduce';
end $$;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');

-- ── Historial de estados sin huecos ni traslapes, egreso y deshacer antes del corte ──
reset role;
do $$
declare
  e uuid := pg_temp.k('e_titular');
  huecos integer;
begin
  -- Los cambios de estado se escriben como dueño (0250: la app ya no escribe la tabla; lo que se
  -- prueba aquí es el historial que lleva el disparador, sea quien sea quien cambie).
  update public.estancias set estado = 'listo_para_programar' where id = e;
  update public.estancias set estado = 'programado' where id = e;
  update public.estancias set estado = 'en_evolucion', estado_motivo = 'Vigilar Hb' where id = e;
  -- 0421: con el protocolo abierto no entra a listo para alta (candado); se cierra antes.
  update public.pendientes set estado = 'cancelado', cerrado_en = now(), cierre_decision = 'no_aplica',
         cierre_nota = 'Se va sin operarse: Manejo conservador (no se opera)'
   where estancia_id = e and estado = 'abierto' and tipo = any (app.tipos_protocolo());
  update public.estancias set estado = 'listo_para_alta', estado_manual = true, estado_motivo = null where id = e;
  update public.estancias set estado = 'alta_demorada', estado_motivo = 'Sin ambulancia' where id = e;

  assert (select array_agg(estado::text order by secuencia) from public.estancia_estados where estancia_id = e)
       = array['recien_ingresado', 'listo_para_programar', 'programado', 'en_evolucion',
               'listo_para_alta', 'alta_demorada'], 'secuencia de estados';
  assert (select count(*) from public.estancia_estados where estancia_id = e and hasta is null) = 1, 'uno abierto';
  assert (select motivo from public.estancia_estados where estancia_id = e and estado = 'en_evolucion') = 'Vigilar Hb';
  assert (select manual from public.estancia_estados where estancia_id = e and estado = 'alta_demorada');
  select count(*) into huecos from (
    select hasta, lead(desde) over (order by secuencia) as siguiente
      from public.estancia_estados where estancia_id = e) x
   where siguiente is not null and hasta is distinct from siguiente;
  assert huecos = 0, 'cada intervalo termina donde empieza el siguiente';
  assert (select min(desde) from public.estancia_estados where estancia_id = e)
       = (select ingreso_en from public.estancias where id = e), 'el primero empieza al ingreso';
end $$;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
do $$
declare
  e uuid := pg_temp.k('e_titular');
begin
  -- Egreso: sale del censo y cierra el historial
  perform pg_temp.egresar(e, 'alta');
  assert (select egreso_tipo = 'alta' and egreso_en is not null from public.estancias where id = e);
  assert not exists (select from public.estancia_estados where estancia_id = e and hasta is null), 'sin abierto tras egreso';
  assert (select max(hasta) from public.estancia_estados where estancia_id = e)
       = (select egreso_en from public.estancias where id = e);
  assert (select (pg_temp.egresar(e, 'alta')).egreso_tipo) = 'alta', 'repetir el egreso no hace nada';
  assert pg_temp.error_de(format('select pg_temp.egresar(%L, %L)', e, 'defuncion')) like 'P0001:%',
    'egresar otra vez con otro tipo';
  assert pg_temp.error_de(format('update public.estancias set cama = %L where id = %L', '1', e)) like '42501:%',
    'una estancia egresada no se edita';

  -- Deshacer antes del corte de las 07:00 (mismo día de bitácora): cualquier captura
  perform app.fn_deshacer_egreso(e);
  assert (select egreso_en is null and egreso_tipo is null from public.estancias where id = e);
  assert (select estado from public.estancia_estados where estancia_id = e and hasta is null) = 'alta_demorada',
    'se reabre el último estado: sin hueco';
  assert (select count(*) from public.estancia_estados where estancia_id = e) = 6, 'no inventa intervalos';
  assert (select not despues_del_corte from public.estancia_egresos_deshechos where estancia_id = e),
    'queda evidencia';
  assert pg_temp.error_de(format('select app.fn_deshacer_egreso(%L)', e)) like 'P0001:%', 'no está egresada';
end $$;

-- Egreso por defunción
do $$
declare e public.estancias;
begin
  e := pg_temp.egresar(pg_temp.k('e_beneficiaria'), 'defuncion');
  assert e.egreso_tipo = 'defuncion' and e.egreso_en is not null;
  assert not exists (select from public.estancias where id = e.id and egreso_en is null), 'fuera del censo';
end $$;
reset role;

-- La evidencia del deshacer es inmutable
select pg_temp.debe_fallar($q$update public.estancia_egresos_deshechos set motivo = 'x'$q$, 'evidencia inmutable');

-- Segunda estancia activa: el índice lo impide aunque se salte la función
select pg_temp.debe_fallar(
  $q$insert into public.estancias (unidad_id, servicio_id, paciente_id, clave_idempotencia, origen, edad_al_ingreso)
     values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
             pg_temp.k('titular'), gen_random_uuid(), 'urgencias', 70)$q$, 'segunda estancia activa');

-- Dos beneficiarios no pueden repetir agregado
select pg_temp.debe_fallar(
  $q$insert into public.pacientes (unidad_id, servicio_id, nss, agregado, nombre_completo) values
     ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
      '1234567890', '2F1985OR', 'Duplicada')$q$, 'NSS + agregado duplicado en la unidad');
-- En otra unidad el mismo NSS + agregado es otra persona (la persona es de la unidad)
insert into public.pacientes (unidad_id, servicio_id, nss, agregado, nombre_completo) values
  ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000b2',
   '1234567890', '2F1985OR', 'Paciente de B');

-- ── Reingreso a 20 y a 40 días ─────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
do $$
declare r jsonb;
begin
  r := app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', 
    p_clave_idempotencia => '00000000-0000-0000-0000-00000000e101', p_nombre_completo => 'Ramón Reingreso',
    p_diagnostico_texto => 'Fractura', p_via_ingreso => 'urgencias', p_nss => '22222222220', p_agregado => '1M1946OR', p_edad_al_ingreso => 80,
    p_ingreso_en => now() - interval '100 days');
  perform pg_temp.guardar('r1', (r ->> 'estancia_id')::uuid);
  perform pg_temp.egresar(pg_temp.k('r1'), 'alta');
end $$;
reset role;
-- Egreso hace 90 días (se simula moviendo la hora, como superusuario)
update public.estancias set egreso_en = now() - interval '90 days' where id = pg_temp.k('r1');
update public.estancia_estados set hasta = now() - interval '90 days' where estancia_id = pg_temp.k('r1');

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
do $$
declare r jsonb;
begin
  r := app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', 
    p_clave_idempotencia => '00000000-0000-0000-0000-00000000e102', p_nombre_completo => 'Ramón Reingreso',
    p_diagnostico_texto => 'Fractura', p_via_ingreso => 'urgencias', p_nss => '22222222220', p_agregado => '1M1946OR', p_edad_al_ingreso => 80,
    p_ingreso_en => now() - interval '70 days');
  assert r ->> 'resultado' = 'creada';
  assert (r ->> 'reingreso_dias')::int = 20, 'reingreso a 20 días: ' || r::text;
  assert (r ->> 'reingreso_de_id')::uuid = pg_temp.k('r1');
  perform pg_temp.guardar('r2', (r ->> 'estancia_id')::uuid);
  perform pg_temp.egresar(pg_temp.k('r2'), 'alta');
end $$;
reset role;
update public.estancias set egreso_en = now() - interval '60 days' where id = pg_temp.k('r2');
update public.estancia_estados set hasta = now() - interval '60 days' where estancia_id = pg_temp.k('r2');

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
do $$
declare r jsonb;
begin
  r := app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', 
    p_clave_idempotencia => '00000000-0000-0000-0000-00000000e103', p_nombre_completo => 'Ramón Reingreso',
    p_diagnostico_texto => 'Fractura', p_via_ingreso => 'urgencias', p_nss => '22222222220', p_agregado => '1M1946OR', p_edad_al_ingreso => 80,
    p_ingreso_en => now() - interval '20 days');
  assert (r ->> 'reingreso_dias')::int = 40, 'reingreso a 40 días: ' || r::text;
  assert (r ->> 'reingreso_de_id')::uuid = pg_temp.k('r2'), 'contra el último egreso';
  assert (select count(distinct paciente_id) from public.estancias
           where id in (pg_temp.k('r1'), pg_temp.k('r2'), (r ->> 'estancia_id')::uuid)) = 1, 'misma persona';
  assert app.dias_estancia((r ->> 'estancia_id')::uuid) = 20, 'días de estancia naturales';
  assert app.dias_estancia(pg_temp.k('r1')) = 10, 'días de una estancia egresada: hasta el egreso';
  perform pg_temp.guardar('r3', (r ->> 'estancia_id')::uuid);
end $$;
reset role;

-- ── Deshacer después del corte: solo el jefe y con motivo ──────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select pg_temp.egresar(pg_temp.k('r3'), 'traslado');
reset role;
-- Simula que el egreso fue ayer (antes del corte de hoy a las 07:00): registrado ayer, así que
-- también la hora de captura (0215; el disparador no deja moverla, se apaga solo aquí).
alter table public.estancias disable trigger estancia_egreso_sello;
update public.estancias set egreso_en = now() - interval '1 day', egreso_capturado_en = now() - interval '1 day'
 where id = pg_temp.k('r3');
alter table public.estancias enable trigger estancia_egreso_sello;
update public.estancia_estados set hasta = now() - interval '1 day'
 where estancia_id = pg_temp.k('r3') and hasta = now();

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
do $$
begin
  assert pg_temp.error_de(format('select app.fn_deshacer_egreso(%L)', pg_temp.k('r3'))) like '42501:%corte%',
    'el residente ya no deshace';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000000f1');
do $$
declare e public.estancias;
begin
  assert pg_temp.error_de(format('select app.fn_deshacer_egreso(%L)', pg_temp.k('r3'))) like '22023:%motivo%',
    'el jefe necesita motivo';
  -- 1359: el egreso que registró otra persona, diciendo cuál y a propósito.
  assert pg_temp.error_de(format('select app.fn_deshacer_egreso(%L, %L)', pg_temp.k('r3'), 'Egreso capturado por error'))
         like 'P0001:%otra persona%', 'el de otra persona no se deshace sin confirmarlo';
  e := app.fn_deshacer_egreso(pg_temp.k('r3'), 'Egreso capturado por error',
                              (select x.egreso_capturado_en from public.estancias x where x.id = pg_temp.k('r3')), true);
  assert e.egreso_en is null;
  assert (select despues_del_corte and motivo = 'Egreso capturado por error'
            from public.estancia_egresos_deshechos where estancia_id = e.id), 'corrección anotada';
  assert (select count(*) from public.estancia_estados where estancia_id = e.id and hasta is null) = 1;
end $$;
reset role;

-- ── Cirugías ───────────────────────────────────────────────────────────────────
-- 0250: Quirófano aún no existe y la app no escribe cirugías ni incapacidades: se siembran como
-- dueño (como la demo) y authenticated ya no las escribe directo. Las reglas de la tabla se
-- prueban igual.
reset role;
do $$
declare c uuid; p uuid;
begin
  insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, solicitante_id,
                               diagnostico_cie10, procedimiento_planeado_id)
  values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
          pg_temp.k('titular'), pg_temp.k('e_titular'), 'piso', '00000000-0000-0000-0000-0000000000c3',
          'S72.0', (select id from public.cat_procedimientos where nombre = 'Hemiartroplastia de cadera'))
  returning id into c;
  perform pg_temp.guardar('cirugia', c);
  assert (select estado from public.cirugias where id = c) = 'en_cola';

  -- Consulta externa: persona sin estancia, registrada por el servicio
  insert into public.pacientes (unidad_id, servicio_id, nss, agregado, nombre_completo)
  values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
          '3333333333', '1M1980OR', 'Externo Túnel Carpo')
  returning id into p;
  perform pg_temp.guardar('externo', p);
  insert into public.cirugias (unidad_id, servicio_id, paciente_id, origen, valoracion_preop)
  values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', p, 'externa', 'no_requiere')
  returning id into c;
  perform pg_temp.guardar('cirugia_externa', c);

  -- Cierre por columnas
  assert pg_temp.filas(format($q$update public.cirugias set sangrado = 'moderado', sangrado_ml = 400,
    paciente_estable = true where id = %L$q$, pg_temp.k('cirugia'))) = 1;
end $$;
select pg_temp.debe_fallar(
  $q$insert into public.cirugias (unidad_id, servicio_id, paciente_id, origen) values
     ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', pg_temp.k('titular'), 'piso')$q$,
  'cirugía de piso sin estancia');
select pg_temp.debe_fallar(
  $q$insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen) values
     ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
      pg_temp.k('provisional'), pg_temp.k('e_titular'), 'piso')$q$, 'estancia de otra persona');
select pg_temp.debe_fallar(
  format($q$update public.cirugias set cerrada_en = now() where id = %L$q$, pg_temp.k('cirugia')),
  'cerrada sin estar realizada');
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
do $$
begin
  assert pg_temp.error_de($q$insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen)
    values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
            pg_temp.k('titular'), pg_temp.k('e_titular'), 'piso')$q$) like '42501:%', 'alta directa de cirugía';
  assert pg_temp.error_de($q$insert into public.pacientes (unidad_id, servicio_id, nss, agregado, nombre_completo)
    values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
            '3333333334', '1M1980OR', 'Externo Directo')$q$) like '42501:%', 'alta directa de paciente';
  assert pg_temp.error_de(format($q$update public.cirugias set sangrado_ml = 100 where id = %L$q$,
    pg_temp.k('cirugia'))) like '42501:%', 'cierre directo de cirugía';
end $$;
select pg_temp.debe_fallar($q$update public.cirugias set estado = 'realizada'$q$, 'estado por función de B');
select pg_temp.debe_fallar($q$update public.cirugias set paciente_id = pg_temp.k('externo')$q$, 'cambiar paciente');
select pg_temp.debe_fallar($q$update public.cirugias set programacion_actual_id = gen_random_uuid()$q$,
  'programación por función de B');

-- ── Incapacidades y días ───────────────────────────────────────────────────────
reset role;
do $$
declare hoy date := app.fecha_merida(now());
begin
  insert into public.incapacidades (unidad_id, servicio_id, paciente_id, cirugia_id, tipo, inicio, capturada_por)
  values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
          pg_temp.k('externo'), pg_temp.k('cirugia_externa'), 'riesgo_trabajo', hoy - 89,
          '00000000-0000-0000-0000-0000000000c3'),
         ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
          pg_temp.k('titular'), null, 'enfermedad_general', hoy - 79, null),
         ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
          pg_temp.k('provisional'), null, 'riesgo_trabajo', hoy - 99, null),
         ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
          pg_temp.k('externo'), null, 'enfermedad_general', hoy, null);
end $$;
select pg_temp.debe_fallar(
  $q$insert into public.incapacidades (unidad_id, servicio_id, paciente_id, cirugia_id, tipo, inicio) values
     ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
      pg_temp.k('titular'), pg_temp.k('cirugia_externa'), 'riesgo_trabajo', app.fecha_merida(now()))$q$,
  'cirugía de otra persona');
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
do $$
begin
  assert (select array_agg(dias || ':' || nivel order by dias) from public.v_incapacidades_dias)
       = array['1:normal', '80:aviso_1', '90:aviso_2', '100:prolongada'],
    (select array_agg(dias || ':' || nivel order by dias) from public.v_incapacidades_dias)::text;
  assert (select en_espera_cirugia from public.v_incapacidades_dias where dias = 90), 'espera cirugía';
  assert (select not en_espera_cirugia from public.v_incapacidades_dias where dias = 100);
  assert pg_temp.error_de($q$insert into public.incapacidades (unidad_id, servicio_id, paciente_id, tipo, inicio)
    values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
            pg_temp.k('titular'), 'riesgo_trabajo', app.fecha_merida(now()))$q$) like '42501:%',
    'el residente no captura incapacidades directo';
  assert pg_temp.error_de($q$update public.incapacidades set cerrada_en = now(), motivo_cierre = 'x'$q$) like '42501:%',
    'el residente no cierra';
end $$;

select pg_temp.como('00000000-0000-0000-0000-0000000000f1');
do $$
begin
  assert pg_temp.error_de($q$update public.incapacidades set cerrada_en = now(), motivo_cierre = 'Alta laboral'
    where tipo = 'riesgo_trabajo' and cirugia_id is not null$q$) like '42501:%', 'ni el jefe directo';
  update public.configuracion_servicio set umbrales = jsonb_set(umbrales, '{incapacidad_prolongada_dias}', '85')
   where servicio_id = '00000000-0000-0000-0000-0000000000b1';
  assert (select nivel from public.v_incapacidades_dias where dias = 90) = 'prolongada', 'umbral del servicio';
end $$;

-- Gloria egresa de A (para probar después que el reingreso se cuenta por servicio)
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select pg_temp.egresar(pg_temp.k('e_curp'), 'alta');

-- ── RLS: cruces ────────────────────────────────────────────────────────────────
reset role;
create temp table total as
  select (select count(*) from public.pacientes where unidad_id = '00000000-0000-0000-0000-0000000000a1'
            and servicio_id = '00000000-0000-0000-0000-0000000000b1') as pacientes_a,
         (select count(*) from public.estancias where servicio_id = '00000000-0000-0000-0000-0000000000b1') as estancias_a;
grant select on total to authenticated;
set local role authenticated;

-- Jefe de A: todo lo suyo
select pg_temp.como('00000000-0000-0000-0000-0000000000f1');
do $$
begin
  assert (select count(*) from public.estancias) = (select estancias_a from total);
  assert (select count(*) from public.estancia_estados) > 0;
  assert (select count(*) from public.estancia_egresos_deshechos) = 2;
  assert (select count(*) from public.cirugias) = 2;
  assert (select count(*) from public.incapacidades) = 4;
end $$;
select pg_temp.debe_fallar($q$delete from public.pacientes$q$, 'jefe no borra pacientes');
select pg_temp.debe_fallar($q$delete from public.cirugias$q$, 'jefe no borra');

-- Personal de A: sus pacientes, más los que registró
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
do $$
begin
  assert (select count(*) from public.pacientes) = (select pacientes_a from total), 'personal A ve sus pacientes';
  assert not exists (select from public.pacientes where unidad_id <> '00000000-0000-0000-0000-0000000000a1');
  assert (select count(*) from public.estancia_egresos_deshechos) = 2;
end $$;

-- Otra unidad (personal B) y jefe ajeno (jefe B): nada de A
select pg_temp.como('00000000-0000-0000-0000-0000000000d2');
do $$
begin
  assert (select count(*) from public.pacientes) = 1, 'B: solo su paciente';
  assert not exists (select from public.pacientes where unidad_id = '00000000-0000-0000-0000-0000000000a1'),
    'B: nada de A';
  assert (select count(*) from public.estancias) = 0, 'B: estancias';
  assert (select count(*) from public.estancia_estados) = 0, 'B: historial';
  assert (select count(*) from public.cirugias) = 0, 'B: cirugías';
  assert (select count(*) from public.incapacidades) = 0, 'B: incapacidades';
  assert (select count(*) from public.v_incapacidades_dias) = 0, 'B: vista';
  assert pg_temp.error_de($q$update public.estancias set cama = 'X'$q$) like '42501:%';
  assert pg_temp.error_de($q$update public.pacientes set telefono = '9999999999'
    where unidad_id = '00000000-0000-0000-0000-0000000000a1'$q$) like '42501:%', 'B edita pacientes de A';
  assert pg_temp.error_de(format('select pg_temp.egresar(%L, %L)', pg_temp.k('r3'), 'alta')) like 'P0002:%',
    'B no egresa estancias de A';
  assert pg_temp.error_de(format('select app.fn_deshacer_egreso(%L)', pg_temp.k('e_beneficiaria'))) like 'P0002:%';
end $$;
select pg_temp.debe_fallar(
  $q$insert into public.cirugias (unidad_id, servicio_id, paciente_id, origen) values
     ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', pg_temp.k('externo'), 'externa')$q$,
  'B inserta en A');

select pg_temp.como('00000000-0000-0000-0000-0000000000f2');
do $$
begin
  assert (select count(*) from public.pacientes) = 1, 'jefe B ve solo su paciente';
  assert (select count(*) from public.estancias) = 0, 'jefe ajeno: estancias';
  assert (select count(*) from public.cirugias) = 0, 'jefe ajeno: cirugías';
  assert (select count(*) from public.incapacidades) = 0, 'jefe ajeno: incapacidades';
  assert pg_temp.error_de($q$update public.incapacidades set motivo_cierre = 'x'$q$) like '42501:%';
end $$;

-- Otro servicio de la misma unidad: no ve a las personas de A hasta tenerlas internadas
select pg_temp.como('00000000-0000-0000-0000-0000000000d6');
do $$
declare r jsonb;
begin
  assert (select count(*) from public.pacientes) = 0, 'b3 no ve pacientes de A';
  assert (select count(*) from public.estancias) = 0;
  -- El titular está internado en A: b3 no puede abrirle otra estancia
  assert pg_temp.error_de($q$select app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', 
    p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'José Pérez', p_diagnostico_texto => 'Fractura', p_via_ingreso => 'urgencias',
    p_nss => '12345678903', p_agregado => '1M1980OR', p_edad_al_ingreso => 70)$q$) like 'P0001:%otro servicio%';
  -- Gloria (egresada de A) ingresa a b3: misma persona, sin reingreso contra A
  r := app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', 
    p_clave_idempotencia => '00000000-0000-0000-0000-00000000e201', p_nombre_completo => 'Gloria H.',
    p_diagnostico_texto => 'Fractura', p_via_ingreso => 'urgencias', p_nss => '00000000000', p_agregado => '1F1956OR', p_edad_al_ingreso => 70);
  assert r ->> 'resultado' = 'creada', r::text;
  assert r ->> 'reingreso_de_id' is null, 'el reingreso se cuenta por servicio';
  assert (select nombre_completo from public.pacientes) = 'Gloria Hernández', 'misma persona';
  assert (select count(*) from public.pacientes) = 1, 'ahora la ve por su estancia';
  assert (select count(*) from public.estancias) = 1, 'solo su estancia, no la de A';
end $$;

-- Quirófano: lee, no escribe
select pg_temp.como('00000000-0000-0000-0000-0000000000d5');
do $$
begin
  assert (select count(*) from public.estancias) = (select estancias_a from total), 'quirófano lee estancias';
  assert (select count(*) from public.cirugias) = 2, 'quirófano lee cirugías';
  assert (select count(*) from public.incapacidades) = 0, 'quirófano no ve incapacidades';
  assert pg_temp.error_de($q$update public.estancias set cama = 'Q'$q$) like '42501:%';
  assert pg_temp.error_de($q$update public.cirugias set consumo_por_enfermeria = true$q$) like '42501:%';
  assert pg_temp.error_de($q$select app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', 
    p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Quirófano', p_diagnostico_texto => 'Fractura', p_via_ingreso => 'urgencias',
    p_edad_al_ingreso => 30)$q$) like '42501:%';
  assert pg_temp.error_de(format('select pg_temp.egresar(%L, %L)', pg_temp.k('r3'), 'alta')) like '42501:%';
end $$;

-- Kiosko, pantalla y sin sesión: nada
do $$
declare quien uuid;
begin
  foreach quien in array array['00000000-0000-0000-0000-0000000000d3', '00000000-0000-0000-0000-0000000000d4',
                               null]::uuid[] loop
    perform pg_temp.como(quien);
    assert (select count(*) from public.pacientes) = 0, 'pacientes: ' || coalesce(quien::text, 'sin sesión');
    assert (select count(*) from public.estancias) = 0, 'estancias: ' || coalesce(quien::text, 'sin sesión');
    assert (select count(*) from public.estancia_estados) = 0;
    assert (select count(*) from public.cirugias) = 0;
    assert (select count(*) from public.incapacidades) = 0;
    assert (select count(*) from public.v_incapacidades_dias) = 0;
    assert pg_temp.error_de($q$update public.estancias set cama = 'K'$q$) like '42501:%';
    assert pg_temp.error_de($q$select app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', 
      p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Intruso', p_diagnostico_texto => 'Fractura', p_via_ingreso => 'urgencias',
      p_edad_al_ingreso => 30)$q$) like '42501:%', 'ingreso: ' || coalesce(quien::text, 'sin sesión');
    assert pg_temp.error_de(format('select app.fn_deshacer_egreso(%L)', pg_temp.k('e_beneficiaria')))
      like '42501:%';
  end loop;
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000000d3');
select pg_temp.debe_fallar(
  $q$insert into public.pacientes (unidad_id, servicio_id, nombre_completo, provisional) values
     ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'Desde Kiosko', true)$q$,
  'kiosko da de alta pacientes');
reset role;

-- anon: ni tablas ni funciones
set local role anon;
select pg_temp.debe_fallar($q$select count(*) from public.pacientes$q$, 'anon: pacientes');
select pg_temp.debe_fallar($q$select count(*) from public.estancias$q$, 'anon: estancias');
select pg_temp.debe_fallar($q$select count(*) from public.v_incapacidades_dias$q$, 'anon: vista');
select pg_temp.debe_fallar($q$select app.fn_egresar_censo(gen_random_uuid(), 'alta', 'propios_medios')$q$, 'anon: egresar');
reset role;

rollback;
