-- Pruebas de 0800 (acceso, base). Dos unidades en zonas horarias opuestas (A: UTC−11, B: UTC+14):
-- · Los valores nuevos de los enums existen.
-- · app.hoy_del_servicio respeta la zona de la unidad de cada servicio (B siempre va un día o más
--   adelante de A); sin servicio, la zona de fábrica.
-- · Código del hospital: solo el servidor lo canjea; mayúsculas y espacios no importan; revocado,
--   inexistente o mal escrito dan nulo; uno vigente por unidad; un código nunca se reasigna. Nadie
--   de la app lee la tabla.
-- · Tipos nuevos en eventos_acceso; uno inventado se rechaza.
-- · Contrato (stubs): app.contexto_acceso() da a cada quien SU persona, unidad, grupo y vía
--   (residente y médico de base por sesión; jefe y suplente por cuenta), y nada sin acceso
--   vigente (sin sesión, bloqueada, computadora del piso sin nombre). La vecina nunca ve a la
--   otra unidad. app.unidad_de_acceso(), app.servicio_colegiada() (nulo), app.es_moderador()
--   (false) y app.fn_alta_colegiada_en_bloque (42501).
begin;
-- Las unidades de esta prueba viven en zonas lejanas, fuera de las de México (1480).
alter table public.unidades drop constraint if exists unidades_zona_de_mexico;
set constraints all immediate;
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

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- Unidad A (…a1/b1, Pacific/Pago_Pago): jefe e1 (cuenta f1), residente c1 (d1), médico c2 con
-- cuenta f2 y suplencia vigente, computadora del piso d3.
-- Unidad B (…a2/b2, Pacific/Kiritimati): jefe e2 (cuenta f3), residente c9 (d9).
insert into public.unidades (id, nombre, zona_horaria) values
  ('00000000-0000-0000-0000-0000000800a1', 'Hospital de prueba A', 'Pacific/Pago_Pago'),
  ('00000000-0000-0000-0000-0000000800a2', 'Hospital de prueba B', 'Pacific/Kiritimati');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000800b1', '00000000-0000-0000-0000-0000000800a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000800b2', '00000000-0000-0000-0000-0000000800a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000800b1', '00000000-0000-0000-0000-0000000800a1', 4, '{}'),
  ('00000000-0000-0000-0000-0000000800b2', '00000000-0000-0000-0000-0000000800a2', 4, '{}');
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000800f1', false), ('00000000-0000-0000-0000-0000000800f2', false),
  ('00000000-0000-0000-0000-0000000800f3', false);
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000800d' || n)::uuid, true from unnest(array[1, 3, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000800e1', '00000000-0000-0000-0000-0000000800a1',
   '00000000-0000-0000-0000-0000000800b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000800f1'),
  ('00000000-0000-0000-0000-0000000800c2', '00000000-0000-0000-0000-0000000800a1',
   '00000000-0000-0000-0000-0000000800b1', 'medico_base', 'Medico Suplente A', '00000000-0000-0000-0000-0000000800f2'),
  ('00000000-0000-0000-0000-0000000800e2', '00000000-0000-0000-0000-0000000800a2',
   '00000000-0000-0000-0000-0000000800b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000800f3');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000800c1', '00000000-0000-0000-0000-0000000800a1', '00000000-0000-0000-0000-0000000800b1', 'residente', 'Residente Prueba A'),
  ('00000000-0000-0000-0000-0000000800c9', '00000000-0000-0000-0000-0000000800a2', '00000000-0000-0000-0000-0000000800b2', 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select id, unidad_id, servicio_id, 'R2' from public.personal
   where id in ('00000000-0000-0000-0000-0000000800c1', '00000000-0000-0000-0000-0000000800c9');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  ('00000000-0000-0000-0000-0000000800c2', '00000000-0000-0000-0000-0000000800a1',
   '00000000-0000-0000-0000-0000000800b1', '80000002');
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta) values
  ('00000000-0000-0000-0000-0000000800a1', '00000000-0000-0000-0000-0000000800b1',
   '00000000-0000-0000-0000-0000000800c2', current_date - 2, current_date + 2);
create temp table tok as
  select app.crear_enlace_persona('00000000-0000-0000-0000-0000000800c1') as persona_a,
         app.crear_enlace_persona('00000000-0000-0000-0000-0000000800c9') as persona_b,
         app.crear_enlace_piso('00000000-0000-0000-0000-0000000800b1') as piso_a;
select (app.canjear_enlace((select persona_a from tok), '00000000-0000-0000-0000-0000000800d1', null, null)).id;
select (app.canjear_enlace((select persona_b from tok), '00000000-0000-0000-0000-0000000800d9', null, null)).id;
select (app.canjear_enlace((select piso_a from tok), '00000000-0000-0000-0000-0000000800d3', 'Piso', null)).id;
grant execute on all functions in schema pg_temp to public;

-- ── 0. Privilegios y enums ─────────────────────────────────────────────────────
do $$
declare
  f text;
begin
  assert 'colegiada' = any (enum_range(null::public.ambito_acceso)::text[]), 'ambito_acceso.colegiada';
  assert array['colegiada_medico', 'colegiada_asistente', 'moderador'] <@ enum_range(null::public.tipo_personal)::text[],
    'tipo_personal: colegiada y moderador';

  assert not has_function_privilege('authenticated', 'app.hoy_del_servicio(uuid)', 'EXECUTE');
  assert not has_function_privilege('service_role', 'app.hoy_del_servicio(uuid)', 'EXECUTE');
  assert has_function_privilege('service_role', 'app.unidad_de_codigo(text)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.unidad_de_codigo(text)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.unidad_de_codigo(text)', 'EXECUTE');
  foreach f in array array['app.contexto_acceso()', 'app.unidad_de_acceso()', 'app.servicio_colegiada()',
                           'app.es_moderador()', 'app.fn_alta_colegiada_en_bloque(jsonb)'] loop
    assert has_function_privilege('authenticated', f, 'EXECUTE'), f;
    assert not has_function_privilege('anon', f, 'EXECUTE'), f;
    assert not has_function_privilege('service_role', f, 'EXECUTE'), f;
  end loop;
  foreach f in array array['authenticated', 'service_role', 'anon'] loop
    assert not has_table_privilege(f, 'privado.codigos_hospital', 'SELECT, INSERT, UPDATE, DELETE'), f;
  end loop;
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'privado.codigos_hospital'::regclass);
end $$;

-- ── 1. Hoy en la zona de cada unidad ───────────────────────────────────────────
do $$
declare
  a date := app.hoy_del_servicio('00000000-0000-0000-0000-0000000800b1');
  b date := app.hoy_del_servicio('00000000-0000-0000-0000-0000000800b2');
begin
  assert a = (now() at time zone 'Pacific/Pago_Pago')::date, format('A en su zona: %s', a);
  assert b = (now() at time zone 'Pacific/Kiritimati')::date, format('B en su zona: %s', b);
  -- 25 horas de diferencia: B siempre está en un día posterior a A.
  assert b > a, format('B (%s) va adelante de A (%s)', b, a);
  assert app.hoy_del_servicio(null) = app.fecha_local(now(), app.zona_horaria_de_fabrica()),
    'sin servicio: zona de fábrica';
  assert app.hoy_del_servicio('00000000-0000-0000-0000-000000080000') = app.fecha_local(now(), app.zona_horaria_de_fabrica()),
    'servicio inexistente: zona de fábrica';
end $$;

-- ── 2. Código del hospital ─────────────────────────────────────────────────────
-- Desde 0822 cada unidad nace con su dirección al azar: aquí se usa una conocida (la prueba
-- termina con rollback: la guarda «nunca sin dirección» se prueba en 822).
set constraints privado.codigo_hospital_siempre deferred;
update privado.codigos_hospital set revocado_en = now()
 where revocado_en is null and unidad_id in ('00000000-0000-0000-0000-0000000800a1', '00000000-0000-0000-0000-0000000800a2');
insert into privado.codigos_hospital (unidad_id, codigo) values
  ('00000000-0000-0000-0000-0000000800a1', 'hgz-prueba-800a'),
  ('00000000-0000-0000-0000-0000000800a2', 'hgz-prueba-800b');
do $$
begin
  assert app.unidad_de_codigo('hgz-prueba-800a') = '00000000-0000-0000-0000-0000000800a1';
  assert app.unidad_de_codigo('  HGZ-Prueba-800B ') = '00000000-0000-0000-0000-0000000800a2',
    'sin distinguir mayúsculas ni espacios';
  assert app.unidad_de_codigo('hgz-prueba-800c') is null, 'inexistente';
  assert app.unidad_de_codigo('00000000-0000-0000-0000-0000000800a1') is null, 'un uuid no es un código';
  assert app.unidad_de_codigo('hgz prueba') is null and app.unidad_de_codigo('') is null
     and app.unidad_de_codigo(null) is null, 'mal escrito';
  -- Uno vigente por unidad; el mismo código nunca sirve a otra unidad (aunque se revoque).
  assert pg_temp.error_de($q$insert into privado.codigos_hospital (unidad_id, codigo)
    values ('00000000-0000-0000-0000-0000000800a1', 'hgz-prueba-800a-2')$q$) = '23505', 'uno vigente por unidad';
  assert pg_temp.error_de($q$insert into privado.codigos_hospital (unidad_id, codigo)
    values ('00000000-0000-0000-0000-0000000800a2', 'hgz-prueba-800a')$q$) = '23505', 'código único';
  assert pg_temp.error_de($q$insert into privado.codigos_hospital (unidad_id, codigo)
    values ('00000000-0000-0000-0000-0000000800a2', 'HGZ_Prueba')$q$) = '23514', 'forma de slug';
  update privado.codigos_hospital set revocado_en = now() where codigo = 'hgz-prueba-800a';
  assert app.unidad_de_codigo('hgz-prueba-800a') is null, 'revocado';
  assert app.unidad_de_codigo('hgz-prueba-800b') = '00000000-0000-0000-0000-0000000800a2', 'la vecina sigue';
  insert into privado.codigos_hospital (unidad_id, codigo) values ('00000000-0000-0000-0000-0000000800a1', 'hgz-prueba-800a-2');
  assert app.unidad_de_codigo('hgz-prueba-800a-2') = '00000000-0000-0000-0000-0000000800a1', 'código nuevo';
end $$;
set local role service_role;
select app.unidad_de_codigo('hgz-prueba-800b') = '00000000-0000-0000-0000-0000000800a2' as servidor_canjea;
do $$ begin assert pg_temp.error_de($q$select * from privado.codigos_hospital$q$) = '42501'; end $$;
reset role;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000800f1');
do $$
begin
  assert pg_temp.error_de($q$select app.unidad_de_codigo('hgz-prueba-800b')$q$) = '42501', 'la app no canjea';
  assert pg_temp.error_de($q$select * from privado.codigos_hospital$q$) = '42501', 'la app no lee códigos';
end $$;
reset role;

-- ── 3. Eventos de acceso ───────────────────────────────────────────────────────
do $$
declare
  t text;
begin
  foreach t in array array['entrada_pin', 'entrada_passkey', 'equipo_nuevo', 'pin_pausado', 'pin_apagado',
                           'codigo_alta_creado', 'codigo_pin_dado', 'codigo_usado', 'foto_cambiada',
                           'foto_quitada', 'accesos_cerrados_por_persona', 'tope_hospital', 'enlace_migrado'] loop
    perform app.registrar_evento_acceso('00000000-0000-0000-0000-0000000800b1', t, '00000000-0000-0000-0000-0000000800c1');
  end loop;
  assert (select count(*) from public.eventos_acceso
           where servicio_id = '00000000-0000-0000-0000-0000000800b1'
             and personal_id = '00000000-0000-0000-0000-0000000800c1' and tipo <> 'dispositivo_nuevo') = 13;
  assert pg_temp.error_de($q$select app.registrar_evento_acceso('00000000-0000-0000-0000-0000000800b1', 'inventado')$q$) = '23514';
end $$;

-- ── 4. Contrato: contexto de acceso ────────────────────────────────────────────
set local role authenticated;
-- Residente de A por su teléfono.
select pg_temp.como('00000000-0000-0000-0000-0000000800d1');
do $$
declare
  c record;
begin
  assert (select count(*) from app.contexto_acceso()) = 1;
  select * into c from app.contexto_acceso();
  assert c.personal_id = '00000000-0000-0000-0000-0000000800c1' and c.nombre = 'Residente Prueba A';
  assert c.unidad_id = '00000000-0000-0000-0000-0000000800a1' and c.servicio_id = '00000000-0000-0000-0000-0000000800b1';
  assert c.grupo = 'residente' and c.via = 'sesion' and not c.es_moderador;
  assert c.servicio_anfitrion_id is null and c.servicio_origen_nombre is null;
  assert app.unidad_de_acceso() = '00000000-0000-0000-0000-0000000800a1';
  assert app.servicio_colegiada() is null and not app.es_moderador();
  assert pg_temp.error_de($q$select * from app.fn_alta_colegiada_en_bloque('[]')$q$) = '42501', 'alta aún no';
end $$;
-- Residente de B (la vecina): solo lo suyo.
select pg_temp.como('00000000-0000-0000-0000-0000000800d9');
do $$
declare
  c record;
begin
  assert (select count(*) from app.contexto_acceso()) = 1;
  select * into c from app.contexto_acceso();
  assert c.personal_id = '00000000-0000-0000-0000-0000000800c9' and c.unidad_id = '00000000-0000-0000-0000-0000000800a2';
  assert c.servicio_id = '00000000-0000-0000-0000-0000000800b2' and c.grupo = 'residente';
  assert app.unidad_de_acceso() = '00000000-0000-0000-0000-0000000800a2';
  assert not exists (select from app.contexto_acceso() x where x.unidad_id = '00000000-0000-0000-0000-0000000800a1');
end $$;
-- Jefe de A, jefe de B y suplente de A, por su cuenta.
select pg_temp.como('00000000-0000-0000-0000-0000000800f1');
do $$
declare
  c record;
begin
  select * into c from app.contexto_acceso();
  assert c.personal_id = '00000000-0000-0000-0000-0000000800e1' and c.grupo = 'jefe' and c.via = 'cuenta';
  assert c.unidad_id = '00000000-0000-0000-0000-0000000800a1' and not c.es_moderador;
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000800f3');
do $$
declare
  c record;
begin
  select * into c from app.contexto_acceso();
  assert c.personal_id = '00000000-0000-0000-0000-0000000800e2' and c.grupo = 'jefe';
  assert app.unidad_de_acceso() = '00000000-0000-0000-0000-0000000800a2';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000800f2');
do $$
declare
  c record;
begin
  select * into c from app.contexto_acceso();
  assert c.personal_id = '00000000-0000-0000-0000-0000000800c2' and c.grupo = 'suplente' and c.via = 'cuenta';
  assert c.unidad_id = '00000000-0000-0000-0000-0000000800a1';
end $$;
-- Sin acceso: sin sesión, computadora del piso sin nombre, teléfono bloqueado.
select pg_temp.como(null);
do $$
begin
  assert not exists (select from app.contexto_acceso()) and app.unidad_de_acceso() is null, 'sin sesión';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000800d3');
do $$
begin
  assert not exists (select from app.contexto_acceso()) and app.unidad_de_acceso() is null, 'piso sin nombre';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000800d1');
select app.fn_bloquear_ahora();
do $$
begin
  assert not exists (select from app.contexto_acceso()), 'bloqueado: nada';
end $$;
-- Suplencia vencida: deja de ser suplente.
reset role;
update public.suplencias_jefatura set anulado_en = now() where personal_id = '00000000-0000-0000-0000-0000000800c2';
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000800f2');
do $$
begin
  assert not exists (select from app.contexto_acceso()), 'suplencia anulada: sin contexto';
end $$;
reset role;

rollback;
