-- Pruebas de 0130: apariencia por persona. De fábrica 'actual' al 100 % y automática; cada quien
-- guarda y lee SOLO la suya (en sus dos dispositivos y con la cuenta del jefe); la computadora
-- compartida del piso usa la de fábrica aunque la desbloquee alguien con preferencia y no guarda;
-- validación de valores; sin escritura directa ni delete; queda auditada.
begin;
set constraints all immediate;
-- Alta de personal en dos sentencias (persona y datos propios): se comprueba al confirmar (0171).
set constraints public.datos_propios deferred;

create or replace function pg_temp.error_de(consulta text) returns text
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return sqlstate;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create or replace function pg_temp.mia() returns text
language sql as $$
  select concat_ws('.', tema_claro, intensidad, apariencia, de_fabrica::text, editable::text) from app.fn_mi_apariencia()
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values ('00000000-0000-0000-0000-0000000130a1', 'Hospital apariencia');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000130b1', '00000000-0000-0000-0000-0000000130a1', 'Ortopedia apariencia', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id) values
  ('00000000-0000-0000-0000-0000000130b1', '00000000-0000-0000-0000-0000000130a1');
insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-0000000130f1', false);
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-00000001300' || n)::uuid, true from generate_series(1, 5) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000130c1', '00000000-0000-0000-0000-0000000130a1', '00000000-0000-0000-0000-0000000130b1', 'jefe', 'Jefe Apariencia', '00000000-0000-0000-0000-0000000130f1'),
  ('00000000-0000-0000-0000-0000000130e1', '00000000-0000-0000-0000-0000000130a1', '00000000-0000-0000-0000-0000000130b1', 'residente', 'Residente Prueba Apariencia', null),
  ('00000000-0000-0000-0000-0000000130e2', '00000000-0000-0000-0000-0000000130a1', '00000000-0000-0000-0000-0000000130b1', 'medico_base', 'Dr. Prueba Apariencia', null);
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000130e1', '00000000-0000-0000-0000-0000000130a1', '00000000-0000-0000-0000-0000000130b1', null, 'R2');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol) values
  ('00000000-0000-0000-0000-0000000130e2', '00000000-0000-0000-0000-0000000130a1', '00000000-0000-0000-0000-0000000130b1', '77130002', null, null);

create temp table t (nombre text primary key, valor text);
grant execute on all functions in schema pg_temp to public;
grant select on t to authenticated;
-- Residente: teléfono (…1301) y computadora propia (…1302). Médico: teléfono (…1303).
-- Computadora del piso (…1304).
insert into t values ('res', app.crear_enlace_persona('00000000-0000-0000-0000-0000000130e1')),
                     ('med', app.crear_enlace_persona('00000000-0000-0000-0000-0000000130e2')),
                     ('piso', app.crear_enlace_piso('00000000-0000-0000-0000-0000000130b1'));
select (app.canjear_enlace((select valor from t where nombre = 'res'), '00000000-0000-0000-0000-000000013001', 'Teléfono', null)).id;
select (app.canjear_enlace((select valor from t where nombre = 'res'), '00000000-0000-0000-0000-000000013002', 'Computadora', null)).id;
select (app.canjear_enlace((select valor from t where nombre = 'med'), '00000000-0000-0000-0000-000000013003', 'Teléfono', null)).id;
select (app.canjear_enlace((select valor from t where nombre = 'piso'), '00000000-0000-0000-0000-000000013004', 'Piso', null)).id;

set local role authenticated;

-- ── 1. De fábrica ──────────────────────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-000000013001');
do $$
begin
  assert pg_temp.mia() = 'actual.100.automatica.true.true', 'de fábrica: actual, 100 %, automática: ' || pg_temp.mia();
end $$;

-- ── 2. Guardar la propia y verla en el otro dispositivo de la misma persona ────
do $$
declare r record;
begin
  select * into r from app.fn_guardar_apariencia('verde', 120, 'clara');
  assert r.tema_claro = 'verde' and r.intensidad = 120 and r.apariencia = 'clara';
  assert pg_temp.mia() = 'verde.120.clara.false.true', pg_temp.mia();
  -- Volver a tocar lo mismo no crea otra versión.
  perform app.fn_guardar_apariencia('verde', 120, 'clara');
  assert (select version from public.preferencias_apariencia) = 1, 'sin cambio no versiona';
  perform app.fn_guardar_apariencia('piedra', 60, 'oscura');
  assert (select version from public.preferencias_apariencia) = 2;
  assert (select count(*) from public.preferencias_apariencia) = 1, 'lee solo la suya';
  -- Para el PIN del piso (más abajo).
  perform app.fn_definir_pin(encode(sha256(convert_to('prehash-de-prueba-130', 'UTF8')), 'hex'));
end $$;
select pg_temp.como('00000000-0000-0000-0000-000000013002');
do $$
begin
  assert pg_temp.mia() = 'piedra.60.oscura.false.true', 'la sigue a su otro dispositivo: ' || pg_temp.mia();
end $$;

-- ── 3. Otra persona no la ve ni la pisa ────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-000000013003');
do $$
begin
  assert pg_temp.mia() = 'actual.100.automatica.true.true', 'el médico sigue de fábrica: ' || pg_temp.mia();
  assert (select count(*) from public.preferencias_apariencia) = 0, 'no lee la del residente';
  perform app.fn_guardar_apariencia('acero', 140, 'automatica');
  assert (select count(*) from public.preferencias_apariencia) = 1, 'ahora ve solo la suya';
  assert (select tema_claro from public.preferencias_apariencia) = 'acero';
end $$;

-- ── 4. Validación ──────────────────────────────────────────────────────────────
do $$
begin
  assert pg_temp.error_de($q$select app.fn_guardar_apariencia('morado', 100, 'clara')$q$) = '22023';
  assert pg_temp.error_de($q$select app.fn_guardar_apariencia('verde', 35, 'clara')$q$) = '22023';
  assert pg_temp.error_de($q$select app.fn_guardar_apariencia('verde', 145, 'clara')$q$) = '22023';
  assert pg_temp.error_de($q$select app.fn_guardar_apariencia('verde', 102, 'clara')$q$) = '22023', 'pasos de 5';
  assert pg_temp.error_de($q$select app.fn_guardar_apariencia('verde', 100, 'sepia')$q$) = '22023';
  assert pg_temp.error_de($q$select app.fn_guardar_apariencia(null, 100, 'clara')$q$) = '22023';
end $$;

-- ── 5. Sin escritura directa ni delete ─────────────────────────────────────────
do $$
begin
  assert pg_temp.error_de($q$insert into public.preferencias_apariencia (unidad_id, servicio_id, personal_id)
    values ('00000000-0000-0000-0000-0000000130a1', '00000000-0000-0000-0000-0000000130b1',
            '00000000-0000-0000-0000-0000000130e1')$q$) = '42501';
  assert pg_temp.error_de($q$update public.preferencias_apariencia set tema_claro = 'verde'$q$) = '42501';
  assert pg_temp.error_de($q$delete from public.preferencias_apariencia$q$) = '42501';
  assert pg_temp.error_de($q$select app.persona_apariencia()$q$) = '42501', 'la regla interna no es ejecutable';
end $$;

-- ── 6. Computadora compartida del piso: siempre de fábrica ─────────────────────
select pg_temp.como('00000000-0000-0000-0000-000000013004');
do $$
begin
  assert pg_temp.mia() = 'actual.100.automatica.true.false', 'piso sin desbloquear: ' || pg_temp.mia();
  assert (app.fn_desbloquear_piso('00000000-0000-0000-0000-0000000130e1', encode(sha256(convert_to('prehash-de-prueba-130', 'UTF8')), 'hex'))).resultado = 'ok';
  assert (app.sesion()).personal_declarado_id = '00000000-0000-0000-0000-0000000130e1';
  assert pg_temp.mia() = 'actual.100.automatica.true.false',
    'desbloqueada por el residente sigue de fábrica: ' || pg_temp.mia();
  assert (select count(*) from public.preferencias_apariencia) = 0, 'ni lee la del residente ahí';
  assert pg_temp.error_de($q$select app.fn_guardar_apariencia('verde', 100, 'clara')$q$) = '42501',
    'ni guarda desde el piso';
end $$;

-- ── 7. El jefe con su cuenta ───────────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000130f1');
do $$
begin
  assert pg_temp.mia() = 'actual.100.automatica.true.true';
  perform app.fn_guardar_apariencia('acero', 80, 'automatica');
  assert pg_temp.mia() = 'acero.80.automatica.false.true', pg_temp.mia();
end $$;

-- ── 8. Sin sesión: de fábrica y sin guardar ────────────────────────────────────
select pg_temp.como(null);
do $$
begin
  assert pg_temp.mia() = 'actual.100.automatica.true.false', 'sin sesión: ' || pg_temp.mia();
  assert pg_temp.error_de($q$select app.fn_guardar_apariencia('verde', 100, 'clara')$q$) = '42501';
end $$;

-- ── 9. Sesión revocada: de fábrica ─────────────────────────────────────────────
reset role;
update public.sesiones_dispositivo set revocada_en = now() where id = '00000000-0000-0000-0000-000000013002';
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-000000013002');
do $$
begin
  assert pg_temp.mia() = 'actual.100.automatica.true.false', 'revocada: ' || pg_temp.mia();
end $$;

-- ── 10. Auditada ───────────────────────────────────────────────────────────────
reset role;
do $$
begin
  assert (select count(*) from public.preferencias_apariencia) = 3, 'residente, médico y jefe';
  assert (select count(*) from auditoria.cambios c
           where c.tabla = 'public.preferencias_apariencia'
             and c.servicio_id = '00000000-0000-0000-0000-0000000130b1') = 4,
    'tres altas y un cambio (repetir lo mismo no audita)';
end $$;

rollback;
