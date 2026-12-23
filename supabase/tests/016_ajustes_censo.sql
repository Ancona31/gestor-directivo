-- Pruebas de 0016 (ajustes a la especificación del censo): NSS de 10 u 11, agregado, cama
-- opcional, vías de ingreso, prealta y su reloj, regresar estados, médico tratante por rol,
-- defunción, campos nuevos del ingreso y su auditoría.
-- La concurrencia del rol está en concurrencia_clinico.sh f).
begin;
set constraints all immediate;  -- encadena la auditoría en cada sentencia para poder verificarla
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

create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid
language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$
  insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id
$$;
-- Ingreso mínimo válido (NSS, agregado, diagnóstico) como quien esté en la sesión.
create or replace function pg_temp.ingresar(clave text, nss text, agregado text,
  via public.via_ingreso default 'urgencias', medico uuid default null) returns jsonb
language sql as $$
  select app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => clave::uuid, p_nombre_completo => 'Paciente ' || clave,
    p_via_ingreso => via, p_nss => nss, p_agregado => agregado, p_diagnostico_texto => 'Fractura',
    p_medico_tratante_id => medico)
$$;
create or replace function pg_temp.medico(r jsonb) returns text
language sql as $$
  select replace(nombre_completo, 'Dr. ', '') from public.personal where id = (r ->> 'medico_tratante_id')::uuid
$$;

-- ── 1–2. NSS y agregado: mismos casos que nss.test.ts y agregado.test.ts ────────
do $$
begin
  assert app.digito_verificador_nss('1234567890') = 3 and app.digito_verificador_nss('0000000000') = 0;
  assert app.nss_completo('1234567890') = '12345678903';
  assert app.nss_canonico('1234-5678-903') = '1234567890', 'once con verificador';
  assert app.nss_canonico('1234567890') = '1234567890', 'diez sin verificador';
  assert app.nss_canonico(' 12-34 567.890 3 ') = '1234567890';
  assert app.nss_canonico('00000000000') = '0000000000';
  assert app.nss_canonico('') is null and app.nss_canonico('  - ') is null and app.nss_canonico(null) is null;
  assert app.nss_canonico('1234567890A') is null, 'caracteres';
  assert app.nss_canonico('123456789') is null, 'longitud corta';
  assert app.nss_canonico('123456789031') is null, 'longitud larga';
  assert app.nss_canonico('12345678904') is null, 'verificador';

  assert app.agregado_valido('1M1990OR') and app.agregado_sexo('1M1990OR') = 'M'
     and app.agregado_anio('1M1990OR') = 1990;
  assert app.agregado_valido('6F2005PE') and app.agregado_sexo('6F2005PE') = 'F';
  assert app.agregado_valido('2F1985ES');
  assert app.normalizar_agregado(' 1m 1990 or ') = '1M1990OR' and app.agregado_valido(' 1m1990or ');
  assert app.normalizar_agregado(' 3f-2001 es ') = '3F2001ES' and app.agregado_sexo(' 3f-2001 es ') = 'F';
  assert app.agregado_valido('6F1950PE');
  assert not app.agregado_valido('1M1899OR'), 'año antes de 1900';
  assert not app.agregado_valido('') and not app.agregado_valido('   ') and not app.agregado_valido(null);
  assert not app.agregado_valido('0M1990OR') and not app.agregado_valido('7M1990OR'), 'dígito 1–6';
  assert not app.agregado_valido('1X1990OR'), 'sexo';
  assert not app.agregado_valido('1M90OR') and not app.agregado_valido('1M1890OR'), 'año';
  assert not app.agregado_valido('1M1990XX') and not app.agregado_valido('1M1990O')
     and not app.agregado_valido('1M1990ORX') and not app.agregado_valido('M11990OR'), 'régimen y orden';
  assert app.agregado_sexo('1X1990OR') is null and app.agregado_anio('xx') is null;
end $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000000a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000000a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000a2', 'Ortopedia B', 'ortopedia');
-- Estas pruebas son del rol al ingresar (0016); el modo por omisión desde 0073 es "quien
-- ingresa" (lo prueba 076), así que aquí se fija el modo de siempre.
insert into public.configuracion_servicio (servicio_id, unidad_id, banderas) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1',
   '{"censo": {"tratante_modo": "rol_al_ingresar"}}'),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000a2',
   '{"censo": {"tratante_modo": "rol_al_ingresar"}}');
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000000f1', false), ('00000000-0000-0000-0000-0000000000f2', false);
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000000d' || n)::uuid, true from generate_series(1, 4) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1',
   '00000000-0000-0000-0000-0000000000b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000000f1'),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000a2',
   '00000000-0000-0000-0000-0000000000b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000000f2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'residente', 'Residente A');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', null, 'R2');
-- Médicos de base de A: M1, M2, M3 en el rol; M4 sin lugar en el rol; M5 inactivo con lugar.
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, activo)
  select ('00000000-0000-0000-0000-0000000001' || lpad(n::text, 2, '0'))::uuid, '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'medico_base', 'Dr. M' || n, n <> 5
    from generate_series(1, 5) n;
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, orden_rol)
  select ('00000000-0000-0000-0000-0000000001' || lpad(n::text, 2, '0'))::uuid, '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', '9900000' || n, case when n = 4 then null else n end
    from generate_series(1, 5) n;
-- Un médico de base de B en el rol de B
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000b2', 'medico_base', 'Dr. MB');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol) values
  ('00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000b2', '99000201', null, 1);

-- d1 y d3 personal A (d3 declara a un médico de base) · d2 personal B · d4 quirófano A
create temp table tok as select app.crear_enlace('00000000-0000-0000-0000-0000000000b1', 'personal') as a,
                                app.crear_enlace('00000000-0000-0000-0000-0000000000b2', 'personal') as b,
                                app.crear_enlace('00000000-0000-0000-0000-0000000000b1', 'quirofano') as q;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000000d1', null, null)).id;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000000d3', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000000d2', null, null)).id;
select (app.canjear_enlace((select q from tok), '00000000-0000-0000-0000-0000000000d4', null, null)).id;

-- Las ayudas de pg_temp para los roles suplantados (0015 quita EXECUTE por omisión)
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
grant select, insert, update on k to authenticated;

-- El lugar en el rol vive en medicos_base (0171): un residente no tiene dónde guardarlo.
select pg_temp.debe_fallar(
  $q$insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, orden_rol)
     values ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000a1',
             '00000000-0000-0000-0000-0000000000b1', '99000999', 9)$q$,
  'lugar en el rol solo para médicos de base');
select pg_temp.debe_fallar(
  $q$update public.medicos_base set orden_rol = 1 where personal_id = '00000000-0000-0000-0000-000000000102'$q$,
  'lugar del rol repetido');
-- Intercambio de lugares en una transacción (restricción diferible)
do $$
begin
  set constraints medicos_base_orden_rol_unico deferred;
  update public.medicos_base set orden_rol = 2 where personal_id = '00000000-0000-0000-0000-000000000101';
  update public.medicos_base set orden_rol = 1 where personal_id = '00000000-0000-0000-0000-000000000102';
  update public.medicos_base set orden_rol = 1 where personal_id = '00000000-0000-0000-0000-000000000101';
  update public.medicos_base set orden_rol = 2 where personal_id = '00000000-0000-0000-0000-000000000102';
  set constraints medicos_base_orden_rol_unico immediate;
end $$;

-- Restricciones de pacientes
select pg_temp.debe_fallar(
  $q$insert into public.pacientes (unidad_id, servicio_id, nss, agregado, nombre_completo) values
     ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
      '12345678903', '1M1990OR', 'Once Dígitos')$q$, 'se guarda la forma canónica de 10');
select pg_temp.debe_fallar(
  $q$insert into public.pacientes (unidad_id, servicio_id, nss, agregado, nombre_completo) values
     ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
      '1234567890', '1M1990XX', 'Agregado Malo')$q$, 'agregado fuera de formato');
select pg_temp.debe_fallar(
  $q$insert into public.pacientes (unidad_id, servicio_id, nss, nombre_completo) values
     ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
      '1234567890', 'Sin Agregado')$q$, 'afiliación incompleta sin ser provisional');

-- ── Ingreso desde el personal de A ─────────────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select app.declarar_personal('00000000-0000-0000-0000-0000000000c3');
do $$
declare r jsonb; r2 jsonb;
begin
  -- NSS de 11 con verificador, agregado en minúsculas, sin cama, sin edad: todo se propone
  r := app.fn_ingresar_paciente(
    p_clave_idempotencia => '00000000-0000-0000-0000-00000000e001', p_nombre_completo => 'Ana Uno',
    p_via_ingreso => 'urgencias', p_nss => '1234-5678-903', p_agregado => '2f1960or',
    p_diagnostico_cie10 => 'S72.0', p_diagnostico_texto => 'Fractura de prueba', p_lado => 'izquierdo', p_comorbilidades => array['diabetes', 'otra'],
    p_comorbilidad_otra => 'Artritis reumatoide', p_estudios_imagen => array['radiografia', 'tac'],
    p_alergias => array['penicilina'], p_anticoagulante => true, p_anticoagulante_detalle => 'Apixabán');
  assert r ->> 'resultado' = 'creada', r::text;
  perform pg_temp.guardar('ana', (r ->> 'paciente_id')::uuid);
  perform pg_temp.guardar('e_ana', (r ->> 'estancia_id')::uuid);
  assert (select nss = '1234567890' and agregado = '2F1960OR' and sexo = 'F' and not provisional
            from public.pacientes where id = pg_temp.k('ana')), 'NSS y agregado en columnas separadas, canónicos';
  assert (select cama is null and edad_al_ingreso = extract(year from app.fecha_merida(now()))::int - 1960
             and comorbilidades = array['diabetes', 'otra'] and comorbilidad_otra = 'Artritis reumatoide'
             and estudios_imagen = array['radiografia', 'tac'] and via_ingreso = 'urgencias'
            from public.estancias where id = pg_temp.k('e_ana')), 'cama en espera, edad del agregado y campos nuevos';
  assert app.nss_completo((select nss from public.pacientes where id = pg_temp.k('ana'))) = '12345678903';
  assert pg_temp.medico(r) = 'M1', 'primer médico del rol: ' || coalesce(pg_temp.medico(r), 'nadie');

  -- El mismo NSS con 10 dígitos es la misma persona (ya internada)
  r2 := pg_temp.ingresar('00000000-0000-0000-0000-00000000e002', '1234567890', '2F1960OR');
  assert r2 ->> 'resultado' = 'ya_internado' and r2 ->> 'paciente_id' = r ->> 'paciente_id', r2::text;
  -- Doble envío: misma estancia, el rol no avanza
  r2 := pg_temp.ingresar('00000000-0000-0000-0000-00000000e001', '1234567890', '2F1960OR');
  assert r2 ->> 'resultado' = 'repetida' and pg_temp.medico(r2) = 'M1';
  assert (select ultimo_orden from public.rol_tratante) is null, 'el personal no ve el puntero';

  -- Rol: M2, M3, M1 (M4 sin lugar y M5 inactivo no entran)
  assert pg_temp.medico(pg_temp.ingresar('00000000-0000-0000-0000-00000000e003', '1111111111', '1M1980OR')) = 'M2';
  assert pg_temp.medico(pg_temp.ingresar('00000000-0000-0000-0000-00000000e004', '2222222222', '1M1980OR')) = 'M3';
  assert pg_temp.medico(pg_temp.ingresar('00000000-0000-0000-0000-00000000e005', '3333333333', '1M1980OR')) = 'M1',
    'el rol da la vuelta';

  -- Obligatorios
  assert pg_temp.error_de($q$select pg_temp.ingresar(gen_random_uuid()::text, null, '1M1980OR')$q$)
    like '22023:%NSS y el agregado%', 'sin NSS';
  assert pg_temp.error_de($q$select pg_temp.ingresar(gen_random_uuid()::text, '4444444444', null)$q$)
    like '22023:%NSS y el agregado%', 'sin agregado';
  assert pg_temp.error_de($q$select pg_temp.ingresar(gen_random_uuid()::text, '4444444444', '1M80OR')$q$)
    like '22023:%agregado%', 'agregado inválido';
  assert pg_temp.error_de(format($q$select pg_temp.ingresar(gen_random_uuid()::text, '4444444444', '1M%sOR')$q$,
    extract(year from app.fecha_merida(now()))::int + 1)) like '22023:%año%', 'año del agregado en el futuro';
  assert pg_temp.error_de($q$select pg_temp.ingresar(gen_random_uuid()::text, '44444444441', '1M1980OR')$q$)
    like '22023:%verificador%', 'NSS de 11 con verificador malo';
  assert pg_temp.error_de($q$select app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Sin Diagnóstico', p_via_ingreso => 'urgencias', p_nss => '4444444444',
    p_agregado => '1M1980OR')$q$) like '22023:%complemento diagnóstico%', 'sin diagnóstico';
  -- (1127) El código solo ya no basta: el complemento diagnóstico es obligatorio al ingresar.
  assert pg_temp.error_de($q$select app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Solo Código', p_via_ingreso => 'urgencias', p_nss => '4444444444',
    p_agregado => '1M1980OR', p_diagnostico_cie10 => 'S72.0', p_lado => 'derecho')$q$)
    like '22023:%complemento diagnóstico%', 'solo el código';
  assert pg_temp.error_de($q$select app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Sin Afiliación', p_via_ingreso => 'urgencias', p_diagnostico_texto => 'Fractura de prueba',
    p_edad_al_ingreso => 30, p_sin_afiliacion => true)$q$) like '42501:%jefe%', 'la excepción es del jefe';
  assert pg_temp.error_de($q$select app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Comorbilidad Libre', p_via_ingreso => 'urgencias', p_diagnostico_texto => 'Fractura de prueba',
    p_nss => '4444444444', p_agregado => '1M1980OR', p_comorbilidades => array['asma'])$q$) like '23514:%',
    'comorbilidad fuera de las opciones rápidas';
  assert pg_temp.error_de($q$select app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Estudio Raro', p_via_ingreso => 'urgencias', p_diagnostico_texto => 'Fractura de prueba',
    p_nss => '4444444444', p_agregado => '1M1980OR', p_estudios_imagen => array['ultrasonido'])$q$) like '23514:%';
  assert pg_temp.error_de($q$select app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Detalle Sin Otro Servicio', p_via_ingreso => 'urgencias', p_diagnostico_texto => 'Fractura de prueba',
    p_nss => '4444444444', p_agregado => '1M1980OR', p_via_ingreso_detalle => 'Medicina interna, cama 3')$q$)
    like '23514:%', 'detalle solo para otro servicio';
  assert pg_temp.error_de($q$select app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Vía Vieja', p_via_ingreso => 'reingreso', p_diagnostico_texto => 'Fractura de prueba',
    p_nss => '4444444444', p_agregado => '1M1980OR')$q$) like '22P02:%', 'reingreso ya no es una vía';

  -- Otro servicio con su detalle, envío a tercer nivel desde el ingreso
  r := app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', 
    p_clave_idempotencia => '00000000-0000-0000-0000-00000000e006', p_nombre_completo => 'Luis Seis',
    p_via_ingreso => 'otro_servicio', p_via_ingreso_detalle => 'Medicina interna, cama 3',
    p_nss => '6666666666', p_agregado => '1M1950OR', p_diagnostico_texto => 'Fx de radio distal',
    p_cama => ' 21 ', p_envio_tercer_nivel => true, p_envio_tercer_nivel_folio => 'F-123');
  assert (select via_ingreso_detalle = 'Medicina interna, cama 3' and cama = '21' and envio_tercer_nivel
             and envio_tercer_nivel_folio = 'F-123' from public.estancias where id = (r ->> 'estancia_id')::uuid);
  perform pg_temp.guardar('e_luis', (r ->> 'estancia_id')::uuid);
  assert pg_temp.medico(r) = 'M2';
end $$;

-- Cama y campos nuevos se completan después, por sus funciones (0250: nada directo); médico y
-- reloj no se editan directo
do $$
begin
  assert pg_temp.error_de(format($q$update public.estancias set cama = '7' where id = %L$q$, pg_temp.k('e_ana')))
         like '42501:%', 'la cama no se escribe directo';
  perform app.fn_cambiar_cama(pg_temp.k('e_ana'), '7');
  perform app.fn_envio_tercer_nivel(pg_temp.k('e_ana'), true, now(), 'R-77');
  assert (select cama = '7' and envio_tercer_nivel and envio_tercer_nivel_folio = 'R-77'
            from public.estancias where id = pg_temp.k('e_ana'));
end $$;
reset role;
do $$
begin
  assert pg_temp.error_de(format($q$update public.estancias set envio_tercer_nivel = false where id = %L$q$,
    pg_temp.k('e_ana'))) like '23514:%', 'sin envío no hay fecha ni folio';
end $$;
set local role authenticated;
select pg_temp.debe_fallar($q$update public.estancias set medico_tratante_id = '00000000-0000-0000-0000-000000000103'$q$,
  'médico tratante solo por la función del jefe');
select pg_temp.debe_fallar($q$update public.estancias set prealta_hasta = now()$q$, 'el reloj no se edita');

-- Consulta externa: el médico indicado (o quien ingresa si es de base); no avanza el rol
do $$
declare antes smallint; r jsonb;
begin
  r := pg_temp.ingresar('00000000-0000-0000-0000-00000000e007', '7777777777', '1F1970OR',
                        'consulta_externa', '00000000-0000-0000-0000-000000000103');
  assert pg_temp.medico(r) = 'M3', 'el médico indicado';
  r := pg_temp.ingresar('00000000-0000-0000-0000-00000000e008', '8888888888', '1F1970OR', 'consulta_externa');
  assert r ->> 'medico_tratante_id' is null, 'residente sin médico indicado: sin asignar (no bloquea)';
  assert pg_temp.error_de($q$select pg_temp.ingresar(gen_random_uuid()::text, '9999999999', '1F1970OR',
    'consulta_externa', '00000000-0000-0000-0000-0000000000c3')$q$) like '22023:%médico de base%',
    'un residente no es médico tratante';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000000d3');
select app.declarar_personal('00000000-0000-0000-0000-000000000104');
do $$
declare r jsonb;
begin
  r := pg_temp.ingresar('00000000-0000-0000-0000-00000000e009', '9999999999', '1F1970OR', 'consulta_externa');
  assert pg_temp.medico(r) = 'M4', 'el médico de base que lo ingresó (aunque no esté en el rol)';
  -- Las vías que usan el rol siguen donde iban: tras M2 (Luis) toca M3
  assert pg_temp.medico(pg_temp.ingresar('00000000-0000-0000-0000-00000000e010', '1010101010', '1M1980OR')) = 'M3',
    'consulta externa no movió el rol';
end $$;
reset role;

-- Ausente hoy: se salta (M1 de vacaciones); el puntero lo ve el jefe
select pg_temp.como('00000000-0000-0000-0000-0000000000f1');
set local role authenticated;
insert into public.ausentismos (unidad_id, servicio_id, personal_id, tipo, desde, hasta)
values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
        '00000000-0000-0000-0000-000000000101', 'vacaciones', app.fecha_merida(now()) - 2, app.fecha_merida(now()) + 5);
select pg_temp.debe_fallar(
  $q$insert into public.ausentismos (unidad_id, servicio_id, personal_id, tipo, desde, hasta)
     values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
             '00000000-0000-0000-0000-000000000101', 'permiso', app.fecha_merida(now()), app.fecha_merida(now()))$q$,
  'ausencias traslapadas');
do $$
begin
  assert (select p.nombre_completo from public.rol_tratante r join public.personal p on p.id = r.ultimo_personal_id) = 'Dr. M3',
    'el jefe ve el puntero';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
do $$
begin
  -- 0270: la fila (con su motivo) es del jefe y de la propia persona; los demás saben que está
  -- ausente y hasta cuándo, sin el motivo.
  assert (select count(*) from public.ausentismos) = 0, 'el personal no lee la ausencia ajena';
  assert (select count(*) from app.ausentes(app.fecha_merida(now()), app.fecha_merida(now())) x
           where x.personal_id = '00000000-0000-0000-0000-000000000101' and x.motivo is null) = 1,
    'el personal ve que está ausente, sin el motivo';
  assert pg_temp.medico(pg_temp.ingresar('00000000-0000-0000-0000-00000000e011', '1212121212', '1M1980OR')) = 'M2',
    'M1 ausente: tras M3 sigue M2';
  assert pg_temp.medico(pg_temp.ingresar('00000000-0000-0000-0000-00000000e012', '1313131313', '1M1980OR')) = 'M3';
end $$;
select pg_temp.debe_fallar(
  $q$insert into public.ausentismos (unidad_id, servicio_id, personal_id, tipo, desde, hasta)
     values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
             '00000000-0000-0000-0000-000000000102', 'permiso', app.fecha_merida(now()), app.fecha_merida(now()))$q$,
  'el personal no registra ausencias');
-- Otro servicio: su rol es aparte y no ve ausencias de A
select pg_temp.como('00000000-0000-0000-0000-0000000000d2');
select app.declarar_personal('00000000-0000-0000-0000-000000000201');  -- 0252: captura con nombre
do $$
begin
  assert (select count(*) from public.ausentismos) = 0;
  assert pg_temp.medico(pg_temp.ingresar('00000000-0000-0000-0000-00000000e099', '1234567890', '1M1990OR')) = 'MB',
    'B asigna de su propio rol (y su persona es otra: la persona es de la unidad)';
  assert (select count(*) from public.estancias where medico_tratante_id = '00000000-0000-0000-0000-000000000201') = 1,
    'B asigna de su propio rol';
end $$;
reset role;

-- ── Reingreso: se marca y se asigna por rol, como cualquier ingreso (decisión del 3-dic, 0440) ──
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select pg_temp.egresar(pg_temp.k('e_luis'), 'alta');
do $$
declare r jsonb;
begin
  -- Luis se fue con M2. Un ingreso nuevo toma a M2 (tras M3, con M1 ausente): a Luis le toca M3.
  assert pg_temp.medico(pg_temp.ingresar('00000000-0000-0000-0000-00000000e016', '1515151515', '1M1980OR')) = 'M2';
  r := pg_temp.ingresar('00000000-0000-0000-0000-00000000e013', '6666666666', '1M1950OR', 'urgencias');
  assert r ->> 'reingreso_de_id' = pg_temp.k('e_luis')::text and (r ->> 'reingreso_dias')::int = 0;
  assert pg_temp.medico(r) = 'M3', 'el reingreso va por rol, no con su médico anterior (M2)';
  perform pg_temp.guardar('e_luis2', (r ->> 'estancia_id')::uuid);
  assert pg_temp.medico(pg_temp.ingresar('00000000-0000-0000-0000-00000000e014', '1414141414', '1M1980OR')) = 'M2',
    'el reingreso avanzó el rol (tras M3 → M2, con M1 ausente)';
end $$;

-- El jefe reasigna sin mover el rol; nadie más cambia a uno ya puesto (1243: vacío sí se elige)
do $$
begin
  assert pg_temp.error_de(format('select app.fn_reasignar_medico_tratante(%L, %L)', pg_temp.k('e_ana'),
    '00000000-0000-0000-0000-000000000103')) = 'P0001: Ya tiene médico tratante: solo el jefe puede cambiarlo',
    'el residente no reasigna';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000000f1');
do $$
declare antes uuid := (select ultimo_personal_id from public.rol_tratante); e public.estancias;
begin
  e := app.fn_reasignar_medico_tratante(pg_temp.k('e_ana'), '00000000-0000-0000-0000-000000000104');
  assert e.medico_tratante_id = '00000000-0000-0000-0000-000000000104';
  assert (select ultimo_personal_id from public.rol_tratante) = antes, 'la reasignación no mueve el rol';
  assert pg_temp.error_de(format('select app.fn_reasignar_medico_tratante(%L, %L)', pg_temp.k('e_ana'),
    '00000000-0000-0000-0000-000000000105')) like '22023:%', 'médico inactivo';
  assert pg_temp.error_de(format('select app.fn_reasignar_medico_tratante(%L, %L)', pg_temp.k('e_ana'),
    '00000000-0000-0000-0000-000000000201')) like '22023:%', 'médico de otro servicio';
end $$;
-- Sin la excepción no hay paciente sin afiliación; el jefe sí puede
do $$
declare r jsonb;
begin
  r := app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => '00000000-0000-0000-0000-00000000e015',
    p_nombre_completo => 'Desconocido', p_via_ingreso => 'urgencias', p_diagnostico_texto => 'Politrauma',
    p_edad_al_ingreso => 40, p_sin_afiliacion => true);
  assert (select provisional and nss is null and agregado is null from public.pacientes
           where id = (r ->> 'paciente_id')::uuid), 'provisional solo por excepción del jefe';
end $$;
reset role;

-- ── Prealta y su reloj ─────────────────────────────────────────────────────────
-- Cirugía de Ana que terminó hace 30 h (como superusuario, para fijar la hora)
insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado,
                             entrada_quirofano, salida_quirofano)
values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', pg_temp.k('ana'),
        pg_temp.k('e_ana'), 'piso', 'realizada', now() - interval '32 hours', now() - interval '30 hours');

-- Desde 0250 la sesión no escribe la tabla: los cambios de estado de esta sección se escriben como
-- dueño con la sesión del dispositivo en curso (se prueba el reloj y el historial que llevan los
-- disparadores, y a nombre de quién queda).
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select pg_temp.debe_fallar(format($q$update public.estancias set estado = 'prealta' where id = %L$q$,
  pg_temp.k('e_ana')), 'prealta es juicio clínico: se marca a mano');
do $$
declare e public.estancias;
begin
  update public.estancias set estado = 'prealta', estado_manual = true where id = pg_temp.k('e_ana');
  select * into e from public.estancias where id = pg_temp.k('e_ana');
  assert e.prealta_hasta = now() - interval '6 hours', '24 h desde la salida de quirófano: ' || e.prealta_hasta;
  -- Regresar a en evolución cancela el reloj; volver a prealta lo arma de nuevo
  update public.estancias set estado = 'en_evolucion' where id = pg_temp.k('e_ana');
  assert (select prealta_hasta is null from public.estancias where id = pg_temp.k('e_ana')), 'reloj cancelado';
  update public.estancias set estado = 'prealta' where id = pg_temp.k('e_ana');
  -- Sin cirugía, 24 h desde que se marca. 0421: con el protocolo abierto no entra a prealta
  -- (candado de alta); se cierra como «se va sin operarse» y entonces sí.
  assert pg_temp.error_de(format($q$update public.estancias set estado = 'prealta', estado_manual = true
    where id = %L$q$, pg_temp.k('e_luis2'))) like 'P0001:%protocolo prequirúrgico abierto%', 'candado de prealta';
  update public.pendientes
     set estado = 'cancelado', cerrado_en = now(), cierre_decision = 'no_aplica',
         cierre_nota = 'Se va sin operarse: Manejo conservador (no se opera)'
   where estancia_id = pg_temp.k('e_luis2') and estado = 'abierto' and tipo = any (app.tipos_protocolo());
  update public.estancias set estado = 'prealta', estado_manual = true where id = pg_temp.k('e_luis2');
  assert (select prealta_hasta = now() + interval '24 hours' from public.estancias where id = pg_temp.k('e_luis2'));
end $$;

-- Para que el historial muestre horas distintas: la prealta de Ana se marcó hace 10 h
-- (ajuste de prueba sin disparadores ni auditoría)
set local session_replication_role = replica;
update public.estancias set estado_desde = now() - interval '10 hours' where id = pg_temp.k('e_ana');
update public.estancia_estados
   set desde = now() - interval '10 hours',
       hasta = case when hasta is not null then now() - interval '10 hours' end
 where estancia_id = pg_temp.k('e_ana');
set local session_replication_role = origin;

select pg_temp.como(null);  -- el servidor (o la tarea programada) no trae sesión de dispositivo
set local role service_role;
do $$
begin
  assert app.avanzar_prealtas() = 1, 'solo la vencida';
  assert app.avanzar_prealtas() = 0, 'idempotente';
end $$;
reset role;
do $$
declare c auditoria.cambios;
begin
  assert (select estado = 'listo_para_alta' and prealta_hasta is null and estado_manual
             and estado_desde = now() - interval '6 hours' from public.estancias where id = pg_temp.k('e_ana')),
    'listo para alta desde que se cumplieron las 24 h';
  assert (select estado = 'prealta' from public.estancias where id = pg_temp.k('e_luis2')), 'la no vencida sigue';
  assert exists (select from public.estancia_estados
                  where estancia_id = pg_temp.k('e_ana') and estado = 'prealta'
                    and desde = now() - interval '10 hours' and hasta = now() - interval '6 hours'),
    'el intervalo de prealta termina al cumplirse';
  assert exists (select from public.estancia_estados
                  where estancia_id = pg_temp.k('e_ana') and estado = 'listo_para_alta'
                    and desde = now() - interval '6 hours' and hasta is null), 'y ahí empieza listo para alta';
  assert (select count(*) from public.estancia_estados where estancia_id = pg_temp.k('e_ana') and hasta is null) = 1;
  select * into c from auditoria.cambios where tabla = 'public.estancias' and registro_id = pg_temp.k('e_ana')
   order by id desc limit 1;
  assert c.campos = array['estado', 'estado_motivo'] and c.ambito = 'servidor', c.campos::text || ' ' || c.ambito;
  assert not (c.despues ? 'prealta_hasta'), 'el reloj no entra a la bitácora (sello del disparador)';
end $$;

-- ── Regresar estados: cualquier captura, con historial y auditoría ─────────────
-- (como dueño con la sesión del dispositivo: ver arriba)
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
update public.estancias set estado = 'en_evolucion', estado_motivo = 'Fiebre' where id = pg_temp.k('e_ana');
update public.estancias set estado = 'listo_para_programar' where id = pg_temp.k('e_ana');
do $$
begin
  assert (select array_agg(estado::text order by secuencia) from public.estancia_estados
           where estancia_id = pg_temp.k('e_ana'))
       = array['recien_ingresado', 'prealta', 'en_evolucion', 'prealta', 'listo_para_alta', 'en_evolucion',
               'listo_para_programar'], 'historial con los regresos';
  assert (select count(*) from auditoria.cambios where tabla = 'public.estancias' and registro_id = pg_temp.k('e_ana')
            and campos @> array['estado'] and ambito = 'personal'
            and despues ->> 'estado' in ('en_evolucion', 'listo_para_programar')) >= 2, 'los regresos en la bitácora';
end $$;

-- ── Defunción: es egreso ───────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
do $$
declare e public.estancias;
begin
  e := pg_temp.egresar(pg_temp.k('e_luis2'), 'defuncion');
  assert e.egreso_tipo = 'defuncion' and e.egreso_en is not null;
  assert not exists (select from public.estancias where id = e.id and egreso_en is null), 'sale del censo';
  assert app.dias_estancia(e.id) = 0;
end $$;
reset role;
set local role service_role;
select app.avanzar_prealtas();  -- una prealta egresada no se mueve
reset role;
do $$
begin
  assert (select estado = 'prealta' from public.estancias where id = pg_temp.k('e_luis2')), 'egresada intacta';
end $$;

-- ── Auditoría de lo nuevo y RLS ────────────────────────────────────────────────
do $$
declare c auditoria.cambios;
begin
  select * into c from auditoria.cambios where tabla = 'public.estancias' and registro_id = pg_temp.k('e_ana')
     and operacion = 'I';
  assert c.despues ?& array['medico_tratante_id', 'via_ingreso', 'comorbilidades', 'estudios_imagen',
                            'envio_tercer_nivel'], 'columnas nuevas en la bitácora';
  select * into c from auditoria.cambios where tabla = 'public.estancias' and registro_id = pg_temp.k('e_ana')
     and campos = array['medico_tratante_id'];
  assert c.ambito = 'jefe', 'la reasignación queda a nombre del jefe';
  assert exists (select from auditoria.cambios where tabla = 'public.ausentismos' and operacion = 'I'
                    and ambito = 'jefe');
  assert not exists (select from auditoria.cambios where tabla = 'public.rol_tratante'), 'puntero exento';
  assert auditoria.verificar_cadena('00000000-0000-0000-0000-0000000000b1') is null, 'cadena íntegra';
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d4');
do $$
begin
  -- 0270: el quirófano (sin nombre) sabe quién está ausente, sin el motivo; la fila no la lee.
  assert (select count(*) from public.ausentismos) = 0, 'quirófano no lee la fila';
  assert (select count(*) from app.ausentes(app.fecha_merida(now()), app.fecha_merida(now())) x
           where x.motivo is null) = 1, 'quirófano ve que está ausente, sin el motivo';
  assert (select count(*) from public.rol_tratante) = 0, 'quirófano no ve el puntero';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000000f2');
do $$
begin
  assert (select count(*) from public.ausentismos) = 0, 'jefe ajeno';
  assert (select count(*) from public.rol_tratante where servicio_id = '00000000-0000-0000-0000-0000000000b1') = 0;
  assert pg_temp.error_de(format('select app.fn_reasignar_medico_tratante(%L, %L)', pg_temp.k('e_ana'),
    '00000000-0000-0000-0000-000000000201')) like 'P0002:%', 'jefe ajeno no reasigna en A';
end $$;
select pg_temp.como(null);
do $$
begin
  assert (select count(*) from public.ausentismos) = 0 and (select count(*) from public.rol_tratante) = 0;
end $$;
reset role;
set local role anon;
select pg_temp.debe_fallar($q$select count(*) from public.ausentismos$q$, 'anon');
select pg_temp.debe_fallar($q$select app.avanzar_prealtas()$q$, 'anon no avanza prealtas');
reset role;
set local role authenticated;
select pg_temp.debe_fallar($q$select app.avanzar_prealtas()$q$, 'la app no avanza prealtas');
reset role;

-- ── Camas censables y ocupación ────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
do $$
declare o record; ocupan integer; acargo integer; r jsonb;
begin
  -- Un paciente a cargo, en cama de otro servicio
  r := app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => '00000000-0000-0000-0000-00000000e050',
    p_nombre_completo => 'Cama Ajena', p_via_ingreso => 'otro_servicio', p_via_ingreso_detalle => 'Interna, cama 9',
    p_nss => '5050505050', p_agregado => '1M1960OR', p_diagnostico_texto => 'Fx de tobillo');
  -- (0243) Ocupadas = camas propias: con cama y no ajena; el que espera cama no ocupa una. La
  -- carga real cuenta a todos los que están a cargo.
  select count(*) filter (where cama is not null and not cama_ajena), count(*) into ocupan, acargo
    from public.estancias
   where servicio_id = '00000000-0000-0000-0000-0000000000b1' and egreso_en is null;
  assert acargo > 1;
  select * into o from app.ocupacion_servicio('00000000-0000-0000-0000-0000000000b1');
  assert o.estancias_activas = ocupan and o.en_cama_ajena = 1 and o.carga_real = acargo, 'la cama ajena va aparte: ' || o::text;
  assert o.camas_censables is null and o.porcentaje is null, 'sin configurar: sin porcentaje';
  -- Un dispositivo no edita el dato
  assert pg_temp.filas($q$update public.configuracion_servicio set camas_censables = 30$q$) = 0,
    'el personal no configura camas';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000000d4');
do $$
begin
  assert pg_temp.filas($q$update public.configuracion_servicio set camas_censables = 30$q$) = 0, 'quirófano tampoco';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000000f1');
do $$
declare o record; ocupan integer; acargo integer;
begin
  -- (0243) Ocupadas = camas propias: con cama y no ajena; el que espera cama no ocupa una. La
  -- carga real cuenta a todos los que están a cargo.
  select count(*) filter (where cama is not null and not cama_ajena), count(*) into ocupan, acargo
    from public.estancias
   where servicio_id = '00000000-0000-0000-0000-0000000000b1' and egreso_en is null;
  assert pg_temp.filas($q$update public.configuracion_servicio set camas_censables = 20
    where servicio_id = '00000000-0000-0000-0000-0000000000b1'$q$) = 1, 'el jefe configura';
  select * into o from app.ocupacion_servicio('00000000-0000-0000-0000-0000000000b1');
  assert o.camas_censables = 20 and o.porcentaje = round(100.0 * ocupan / 20, 1)
         and o.carga_real_pct = round(100.0 * acargo / 20), 'ocupación parcial: ' || o::text;
  assert o.porcentaje < 100;
  update public.configuracion_servicio set camas_censables = 1
   where servicio_id = '00000000-0000-0000-0000-0000000000b1';
  select * into o from app.ocupacion_servicio('00000000-0000-0000-0000-0000000000b1');
  assert o.porcentaje = 100.0 * ocupan and o.carga_real_pct = 100 * acargo and o.sobreocupacion = 100 * acargo - 100
         and o.sobreocupacion > 0, 'por encima del 100 %: ' || o::text;
  assert pg_temp.error_de($q$update public.configuracion_servicio set camas_censables = 0
    where servicio_id = '00000000-0000-0000-0000-0000000000b1'$q$) like '23514:%', 'camas > 0';
  -- Otro servicio: la RLS no deja contar lo ajeno
  select * into o from app.ocupacion_servicio('00000000-0000-0000-0000-0000000000b2');
  assert o.estancias_activas = 0 and o.camas_censables is null;
end $$;
reset role;
do $$
begin
  assert (select (contenido ->> 'camas_censables')::int from public.configuracion_historial
           where servicio_id = '00000000-0000-0000-0000-0000000000b1' and vigente_hasta is null) = 1,
    'el historial de versiones guarda las camas';
  assert (select count(*) from auditoria.cambios where tabla = 'public.configuracion_servicio'
            and campos @> array['camas_censables'] and ambito = 'jefe') = 2, 'en la bitácora a nombre del jefe';
end $$;

rollback;
