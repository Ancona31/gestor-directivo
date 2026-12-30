-- Pruebas de 0870 (Quirófano, Q1F: festivos y días hábiles). Dos unidades: A (Cirugía A, el
-- anfitrión, y Ortopedia A) y B (Ortopedia B, su propio anfitrión), la vecina.
-- 0. Forma: tabla con RLS forzada y solo lectura para la app, auditada, con su aviso; privilegios
--    de cada función (lo interno sin grant; ninguna de la app recibe unidad ni servicio).
-- 1. De fábrica: Pascua 2026–2030 contra la tabla conocida; primeros y terceros lunes; 1 de octubre
--    solo cada seis años; año fuera de rango. (Los diez años contra TS: festivos_cruzada.sh.)
-- 2. Siembra de la jornada electoral: sin anfitrión nada; una sola vez; no revive lo anulado.
-- 3. Quién configura: el jefe y su suplente del anfitrión; nadie más (ni el moderador).
-- 4. Quitar uno de fábrica y agregar otro; renombrar; versiones; validaciones; anular.
-- 5. Lecturas de cada grupo; proveedor, kiosko y sin sesión no; días hábiles con los cambios.
-- 6. La vecina no ve ni toca nada de A (lectura directa, lecturas, guardar y anular con ids de A).
-- 7. Nadie escribe directo; unidad, fecha y lo anulado no cambian.
begin;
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
create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000000870' || n)::uuid $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true),
         set_config('request.jwt.claims', '', true)
$$;
create or replace function pg_temp.cuenta(usuario uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', usuario::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true)
$$;
-- Las fechas festivas de la sesión en un rango, como texto ordenado.
create or replace function pg_temp.festivos(desde date, hasta date) returns text
language sql as $$
  select coalesce(string_agg(f.fecha::text || ' ' || f.nombre, ', ' order by f.fecha), '')
    from app.festivos_de(desde, hasta) f
$$;
create temp table ids (clave text primary key, id uuid, version integer);

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
-- A (a1): Cirugía A (b1, anfitrión): jefa e1 (cuenta f1), suplente c9 (cuenta f9); colegiada ca
--         (equipo dc). Ortopedia A (b3): jefe e3 (cuenta f3); médico de base c5 (equipo d5);
--         residente c6 (equipo d6); médico de base c7, moderador (cuenta f7); proveedor cb (equipo
--         db); kiosko (d9).
-- B (a2): Ortopedia B (b2, anfitrión): jefe e2 (cuenta f2); residente c8 (equipo d8).
insert into public.unidades (id, nombre) values
  (pg_temp.u('a1'), 'Hospital de prueba A'),
  (pg_temp.u('a2'), 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Cirugía A', 'cirugia'),
  (pg_temp.u('b3'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 4, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'), pg_temp.u('b3'));
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), false from unnest(array['f1', 'f2', 'f3', 'f7', 'f9']) x;
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), true from unnest(array['d5', 'd6', 'd8', 'd9', 'db', 'dc']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefa Cirugía A', pg_temp.u('f1')),
  (pg_temp.u('e3'), pg_temp.u('a1'), pg_temp.u('b3'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f3')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b3'), 'medico_base', 'Base Cinco', null),
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b3'), 'medico_base', 'Moderador Siete', pg_temp.u('f7')),
  (pg_temp.u('c9'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Suplente Anfitrión', pg_temp.u('f9')),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b3'), 'residente', 'Residente Seis', null),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Residente Ocho', null),
  (pg_temp.u('ca'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Colegiada Diez', null),
  (pg_temp.u('cb'), pg_temp.u('a1'), pg_temp.u('b3'), 'proveedor', 'Proveedor Once', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b3'), '87000005'),
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b3'), '87000007'),
  (pg_temp.u('c9'), pg_temp.u('a1'), pg_temp.u('b1'), '87000009');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b3'), 'R2'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'R2');
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta)
  values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c9'),
          app.hoy_de_la_unidad(pg_temp.u('a1')) - 2, app.hoy_de_la_unidad(pg_temp.u('a1')) + 2);
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
  values (pg_temp.u('ca'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Urología');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d5'), pg_temp.u('b3'), pg_temp.u('a1'), 'personal', pg_temp.u('c5'), true, false, 'pin', true),
  (pg_temp.u('d6'), pg_temp.u('b3'), pg_temp.u('a1'), 'personal', pg_temp.u('c6'), true, false, 'pin', true),
  (pg_temp.u('d8'), pg_temp.u('b2'), pg_temp.u('a2'), 'personal', pg_temp.u('c8'), true, false, 'pin', true),
  (pg_temp.u('dc'), pg_temp.u('b1'), pg_temp.u('a1'), 'colegiada', pg_temp.u('ca'), true, false, 'pin', true),
  (pg_temp.u('db'), pg_temp.u('b3'), pg_temp.u('a1'), 'proveedor', pg_temp.u('cb'), true, false, 'pin', true);
insert into privado.enlaces_acceso (id, servicio_id, unidad_id, ambito, token_hash, revocado_en)
  values (pg_temp.u('e9'), pg_temp.u('b3'), pg_temp.u('a1'), 'kiosko', sha256(convert_to('kiosko-870', 'UTF8')), now());
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, enlace_id, origen)
  values (pg_temp.u('d9'), pg_temp.u('b3'), pg_temp.u('a1'), 'kiosko', pg_temp.u('e9'), 'enlace');
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on ids to authenticated;

-- ── 0. Forma y privilegios ──────────────────────────────────────────────────────────────────────
do $$
declare
  f text;
begin
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.festivos'::regclass);
  assert has_table_privilege('authenticated', 'public.festivos', 'SELECT');
  foreach f in array array['INSERT', 'UPDATE', 'DELETE'] loop
    assert not has_table_privilege('authenticated', 'public.festivos', f), f;
    assert not has_table_privilege('service_role', 'public.festivos', f), f;
  end loop;
  assert not has_table_privilege('anon', 'public.festivos', 'SELECT');
  assert not has_table_privilege('service_role', 'public.festivos', 'SELECT');
  assert exists (select from pg_trigger where tgname = 'quirofano' and tgrelid = 'public.festivos'::regclass);
  assert exists (select from pg_trigger where tgname = 'fija' and tgrelid = 'public.festivos'::regclass);
  -- Una sola política, de lectura, por la unidad de Quirófano.
  assert (select count(*) from pg_policy where polrelid = 'public.festivos'::regclass) = 1;
  assert (select polcmd from pg_policy where polrelid = 'public.festivos'::regclass) = 'r';
  foreach f in array array['app.festivos_de(date, date)', 'app.dias_habiles_entre(date, date)',
                           'app.fn_guardar_festivo(date, text, text, integer, jsonb, uuid)',
                           'app.fn_anular_festivo(uuid, integer, jsonb, uuid)'] loop
    assert has_function_privilege('authenticated', f, 'EXECUTE'), f;
    assert not has_function_privilege('anon', f, 'EXECUTE'), f;
    assert not has_function_privilege('service_role', f, 'EXECUTE'), f;
  end loop;
  foreach f in array array['app.domingo_de_pascua(integer)', 'app.n_esimo_lunes(integer, integer, integer)',
                           'app.festivos_de_fabrica(integer)', 'app.festivos_de_unidad(uuid, date, date)',
                           'app.dias_habiles_entre_unidad(uuid, date, date)',
                           'app.festivos_rango_valido(date, date)', 'app.sembrar_festivos(uuid)',
                           'app.festivo_fijo()'] loop
    assert not has_function_privilege('authenticated', f, 'EXECUTE'), f;
    assert not has_function_privilege('anon', f, 'EXECUTE'), f;
    assert not has_function_privilege('service_role', f, 'EXECUTE'), f;
  end loop;
  -- Ninguna función de la app recibe un uuid que no sea el del cambio que se anula (o la clave contra repetidos).
  assert not exists (select from pg_proc p
                      where p.oid in ('app.festivos_de(date, date)'::regprocedure,
                                      'app.dias_habiles_entre(date, date)'::regprocedure,
                                      'app.fn_guardar_festivo(date, text, text, integer, jsonb, uuid)'::regprocedure)
                        and exists (select from unnest(p.proargtypes::oid[], p.proargnames) x(tipo, nombre)
                                     where x.tipo = 'uuid'::regtype and x.nombre is distinct from 'p_clave'));
end $$;

-- ── 1. De fábrica ───────────────────────────────────────────────────────────────────────────────
do $$
declare
  r record;
begin
  -- Pascua contra la tabla conocida.
  for r in select * from (values (2026, date '2026-04-05'), (2027, date '2027-03-28'), (2028, date '2028-04-16'),
                                 (2029, date '2029-04-01'), (2030, date '2030-04-21')) as t (anio, pascua) loop
    assert app.domingo_de_pascua(r.anio) = r.pascua, format('Pascua %s', r.anio);
    -- Jueves, viernes y sábado santos.
    assert (select array_agg(f.fecha order by f.fecha) from app.festivos_de_fabrica(r.anio) f
             where f.clave like '%santo') = array[r.pascua - 3, r.pascua - 2, r.pascua - 1], format('santos %s', r.anio);
  end loop;
  -- Primer lunes de febrero y terceros lunes de marzo y noviembre (meses que empiezan en lunes y en
  -- domingo).
  assert app.n_esimo_lunes(2027, 3, 1) = '2027-03-01';
  assert app.n_esimo_lunes(2026, 2, 1) = '2026-02-02';
  for r in select * from (values (2026, date '2026-03-16', date '2026-11-16'), (2027, date '2027-03-15', date '2027-11-15'),
                                 (2028, date '2028-03-20', date '2028-11-20'), (2029, date '2029-03-19', date '2029-11-19'),
                                 (2030, date '2030-03-18', date '2030-11-18')) as t (anio, marzo, noviembre) loop
    assert (select f.fecha from app.festivos_de_fabrica(r.anio) f where f.clave = 'juarez') = r.marzo, format('marzo %s', r.anio);
    assert (select f.fecha from app.festivos_de_fabrica(r.anio) f where f.clave = 'revolucion') = r.noviembre,
      format('noviembre %s', r.anio);
    assert extract(isodow from r.marzo) = 1 and extract(isodow from r.noviembre) = 1;
  end loop;
  -- El 1 de octubre solo con transmisión del Poder Ejecutivo (2030, 2036).
  assert exists (select from app.festivos_de_fabrica(2030) f where f.fecha = '2030-10-01' and f.clave = 'transmision');
  assert exists (select from app.festivos_de_fabrica(2036) f where f.fecha = '2036-10-01');
  assert not exists (select from app.festivos_de_fabrica(2031) f where f.clave = 'transmision');
  assert not exists (select from app.festivos_de_fabrica(2026) f where f.clave = 'transmision');
  assert (select count(*) from app.festivos_de_fabrica(2027)) = 12;
  assert (select count(*) from app.festivos_de_fabrica(2030)) = 13;
  -- 2026 completo, en orden.
  assert (select string_agg(f.fecha::text, ',' order by f.fecha) from app.festivos_de_fabrica(2026) f)
         = '2026-01-01,2026-02-02,2026-03-16,2026-04-02,2026-04-03,2026-04-04,2026-05-01,2026-05-10,'
           '2026-09-15,2026-09-16,2026-11-16,2026-12-25';
  -- La jornada electoral no se calcula.
  assert not exists (select from app.festivos_de_fabrica(2027) f where f.fecha = '2027-06-06');
  assert pg_temp.error_de('select * from app.festivos_de_fabrica(1999)') = '22023';
  -- Sin cambios, días hábiles de una unidad cualquiera: Navidad y Año nuevo; Semana Santa de 2027.
  assert app.dias_habiles_entre_unidad(pg_temp.u('a2'), '2026-12-21', '2027-01-04') = 8;
  assert app.dias_habiles_entre_unidad(pg_temp.u('a2'), '2027-03-22', '2027-03-29') = 3;
  assert app.dias_habiles_entre_unidad(pg_temp.u('a2'), '2026-12-11', '2026-12-14') = 1, 'viernes → lunes';
  assert app.dias_habiles_entre_unidad(pg_temp.u('a2'), '2026-12-11', '2026-12-11') = 0;
  assert app.dias_habiles_entre_unidad(pg_temp.u('a2'), '2026-12-14', '2026-12-10') = 0;
end $$;

-- ── 2. Siembra de la jornada electoral ──────────────────────────────────────────────────────────
do $$
begin
  assert app.sembrar_festivos(pg_temp.u('a1')) = 0, 'sin anfitrión no se siembra';
  assert not exists (select from public.festivos where unidad_id = pg_temp.u('a1'));
end $$;
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values
  (pg_temp.u('a1'), pg_temp.u('b1')), (pg_temp.u('a2'), pg_temp.u('b2'));
insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id)
  values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c7'), pg_temp.u('b3'));
do $$
begin
  assert app.sembrar_festivos(pg_temp.u('a1')) = 1;
  assert app.sembrar_festivos(pg_temp.u('a1')) = 0, 'una sola vez';
  assert app.sembrar_festivos(pg_temp.u('a2')) = 1;
  assert (select count(*) from public.festivos
           where unidad_id = pg_temp.u('a1') and servicio_id = pg_temp.u('b1') and fecha = '2027-06-06'
             and cambio = 'agregado' and de_fabrica and nombre = 'Jornada electoral federal' and anulado_en is null) = 1;
end $$;

-- ── 3. Quién configura ──────────────────────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  q text := format('select app.fn_guardar_festivo(%L, %L, %L)', '2027-01-06', 'Fumigación', 'agregado');
  quien uuid;
begin
  -- El jefe de otro servicio de la unidad, el moderador: cuentas, pero no configuran.
  foreach quien in array array[pg_temp.u('f3'), pg_temp.u('f7')] loop
    perform pg_temp.cuenta(quien);
    assert pg_temp.error_de(q) = '42501', quien::text;
  end loop;
  -- Médico de base, residente, colegiada, proveedor, kiosko y sin sesión.
  foreach quien in array array[pg_temp.u('d5'), pg_temp.u('d6'), pg_temp.u('dc'), pg_temp.u('db'), pg_temp.u('d9'), null] loop
    perform pg_temp.como(quien);
    assert pg_temp.error_de(q) = '42501', coalesce(quien::text, 'sin sesión');
  end loop;
  perform pg_temp.como(pg_temp.u('d5'));
  assert pg_temp.error_de(format('select app.fn_anular_festivo(%L, 1)',
                                 (select id from public.festivos where fecha = '2027-06-06'))) = '42501';
end $$;

-- ── 4. Quitar, agregar, renombrar, versiones y anular ───────────────────────────────────────────
do $$
declare
  v uuid;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  -- Quitar el Día de las Madres de 2027 (lunes): el nombre lo pone la base.
  v := app.fn_guardar_festivo('2027-05-10', 'cualquier cosa', 'quitado');
  insert into ids values ('madres', v, 1);
  assert (select nombre from public.festivos where id = v) = 'Día de las Madres';
  assert app.fn_guardar_festivo('2027-05-10', null, 'quitado') = v, 'lo mismo: no cambia nada';
  assert (select version from public.festivos where id = v) = 1;
  -- Solo se quita uno de fábrica.
  assert pg_temp.error_de($q$select app.fn_guardar_festivo('2027-05-11', null, 'quitado')$q$) = '22023';
  -- Agregar uno nuevo (la suplente del anfitrión también configura); espacios de sobra fuera.
  perform pg_temp.cuenta(pg_temp.u('f9'));
  v := app.fn_guardar_festivo('2027-01-06', '  Fumigación   de quirófanos ', 'agregado');
  insert into ids values ('fumigacion', v, 1);
  assert (select nombre from public.festivos where id = v) = 'Fumigación de quirófanos';
  -- Validaciones.
  assert pg_temp.error_de($q$select app.fn_guardar_festivo('2027-01-07', '   ', 'agregado')$q$) = '22023';
  assert pg_temp.error_de(format('select app.fn_guardar_festivo(%L, %L, %L)', '2027-01-07', repeat('x', 81), 'agregado')) = '22023';
  assert pg_temp.error_de($q$select app.fn_guardar_festivo('2027-01-07', 'X', 'otro')$q$) = '22023';
  assert pg_temp.error_de($q$select app.fn_guardar_festivo(null, 'X', 'agregado')$q$) = '22023';
  assert pg_temp.error_de($q$select app.fn_guardar_festivo('1999-12-31', 'X', 'agregado')$q$) = '22023';
  -- Cambiar el que ya hay: sin su versión, PT409; con ella, sí.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.error_de($q$select app.fn_guardar_festivo('2027-01-06', 'Mantenimiento', 'agregado')$q$) = 'PT409';
  assert pg_temp.error_de($q$select app.fn_guardar_festivo('2027-01-06', 'Mantenimiento', 'agregado', 7)$q$) = 'PT409';
  assert app.fn_guardar_festivo('2027-01-06', 'Mantenimiento', 'agregado', 1) = v;
  update ids set version = 2 where clave = 'fumigacion';
  -- Renombrar uno de fábrica (agregado en su fecha).
  insert into ids values ('navidad', app.fn_guardar_festivo('2026-12-25', 'Navidad del hospital', 'agregado'), 1);
end $$;

-- ── 5. Lecturas de cada grupo ───────────────────────────────────────────────────────────────────
do $$
declare
  esperado text := '2026-12-25 Navidad del hospital, 2027-01-01 Año nuevo, 2027-01-06 Mantenimiento';
  quien uuid;
begin
  foreach quien in array array[pg_temp.u('f1'), pg_temp.u('f9'), pg_temp.u('f3'), pg_temp.u('f7')] loop
    perform pg_temp.cuenta(quien);
    assert pg_temp.festivos('2026-12-20', '2027-01-10') = esperado, quien::text;
    assert (select count(*) from public.festivos) = 4, quien::text;  -- electoral, madres, fumigación, navidad
  end loop;
  foreach quien in array array[pg_temp.u('d5'), pg_temp.u('d6'), pg_temp.u('dc')] loop
    perform pg_temp.como(quien);
    assert pg_temp.festivos('2026-12-20', '2027-01-10') = esperado, quien::text;
    assert (select count(*) from public.festivos) = 4, quien::text;
  end loop;
  -- Con los cambios: el 10 de mayo vuelve a ser hábil; el 6 de enero deja de serlo.
  assert pg_temp.festivos('2027-05-01', '2027-06-30') = '2027-05-01 Día del Trabajo, 2027-06-06 Jornada electoral federal';
  assert app.dias_habiles_entre('2027-05-07', '2027-05-10') = 1;
  assert app.dias_habiles_entre('2027-01-04', '2027-01-08') = 3, '5, 7 y 8';
  assert app.dias_habiles_entre('2027-01-08', '2027-01-04') = 0;
  assert pg_temp.error_de($q$select app.dias_habiles_entre('2020-01-01', '2031-01-01')$q$) = '22023', 'más de diez años';
  assert pg_temp.error_de($q$select app.dias_habiles_entre(null, '2027-01-01')$q$) = '22023';
  assert pg_temp.error_de($q$select * from app.festivos_de('2027-02-01', '2027-01-01')$q$) = '22023';
  -- Proveedor, kiosko y sin sesión: ni lecturas ni filas.
  foreach quien in array array[pg_temp.u('db'), pg_temp.u('d9'), null] loop
    perform pg_temp.como(quien);
    assert pg_temp.error_de($q$select * from app.festivos_de('2027-01-01', '2027-12-31')$q$) = '42501';
    assert pg_temp.error_de($q$select app.dias_habiles_entre('2027-01-01', '2027-12-31')$q$) = '42501';
    assert (select count(*) from public.festivos) = 0;
  end loop;
end $$;

-- ── 6. La vecina ────────────────────────────────────────────────────────────────────────────────
do $$
declare
  quien uuid;
begin
  -- Ve solo lo suyo: sus festivos son los de fábrica más su jornada electoral.
  foreach quien in array array[pg_temp.u('f2'), pg_temp.u('d8')] loop
    if quien = pg_temp.u('f2') then perform pg_temp.cuenta(quien); else perform pg_temp.como(quien); end if;
    assert (select count(*) from public.festivos) = 1, quien::text;
    assert not exists (select from public.festivos where unidad_id = pg_temp.u('a1'));
    assert pg_temp.festivos('2026-12-20', '2027-01-10') = '2026-12-25 Navidad, 2027-01-01 Año nuevo', quien::text;
    assert pg_temp.festivos('2027-05-01', '2027-05-31') = '2027-05-01 Día del Trabajo, 2027-05-10 Día de las Madres';
    assert app.dias_habiles_entre('2027-05-07', '2027-05-10') = 0;
    assert app.dias_habiles_entre('2027-01-04', '2027-01-08') = 4;
  end loop;
  -- No toca nada de A: anular con ids de A, P0002.
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert pg_temp.error_de(format('select app.fn_anular_festivo(%L, 1)', (select id from ids where clave = 'madres'))) = 'P0002';
  assert pg_temp.error_de(format('select app.fn_anular_festivo(%L, 2)', (select id from ids where clave = 'fumigacion'))) = 'P0002';
  -- Lo que guarda va a su unidad (la misma fecha que A, sin chocar).
  insert into ids values ('vecina', app.fn_guardar_festivo('2027-01-06', 'Fumigación', 'agregado'), 1);
  assert (select count(*) from public.festivos) = 2;
end $$;
reset role;
do $$
begin
  assert (select unidad_id from public.festivos where id = (select id from ids where clave = 'vecina')) = pg_temp.u('a2');
  assert (select servicio_id from public.festivos where id = (select id from ids where clave = 'vecina')) = pg_temp.u('b2');
  -- A, intacta.
  assert (select nombre from public.festivos where id = (select id from ids where clave = 'fumigacion')) = 'Mantenimiento';
  assert (select count(*) from public.festivos where unidad_id = pg_temp.u('a1') and anulado_en is null) = 4;
end $$;

-- Anular: vuelve lo de fábrica; versión vieja, PT409; ya anulado, P0002; se puede volver a quitar.
set local role authenticated;
do $$
declare
  v uuid := (select id from ids where clave = 'madres');
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.error_de(format('select app.fn_anular_festivo(%L, 9)', v)) = 'PT409';
  perform app.fn_anular_festivo(v, 1);
  assert pg_temp.festivos('2027-05-01', '2027-05-31') = '2027-05-01 Día del Trabajo, 2027-05-10 Día de las Madres';
  assert app.dias_habiles_entre('2027-05-07', '2027-05-10') = 0;
  assert pg_temp.error_de(format('select app.fn_anular_festivo(%L, 2)', v)) = 'P0002';
  assert app.fn_guardar_festivo('2027-05-10', null, 'quitado') <> v, 'un cambio nuevo';
  -- La jornada electoral sembrada también se apaga.
  perform app.fn_anular_festivo((select id from public.festivos where fecha = '2027-06-06'), 1);
  assert pg_temp.festivos('2027-06-01', '2027-06-30') = '';
end $$;
reset role;
do $$
begin
  assert app.sembrar_festivos(pg_temp.u('a1')) = 0, 'lo que el jefe apagó no revive';
end $$;

-- ── 7. Nadie escribe directo; lo fijo no cambia ─────────────────────────────────────────────────
set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.error_de(format($q$insert into public.festivos (unidad_id, servicio_id, fecha, nombre, cambio)
                                   values (%L, %L, '2027-08-01', 'X', 'agregado')$q$, pg_temp.u('a1'), pg_temp.u('b1'))) = '42501';
  assert pg_temp.error_de($q$update public.festivos set nombre = 'X'$q$) = '42501';
  assert pg_temp.error_de($q$delete from public.festivos$q$) = '42501';
end $$;
reset role;
do $$
begin
  assert pg_temp.error_de(format($q$update public.festivos set fecha = '2027-01-07' where id = %L$q$,
                                 (select id from ids where clave = 'fumigacion'))) = 'P0001';
  assert pg_temp.error_de(format($q$update public.festivos set unidad_id = %L, servicio_id = %L where id = %L$q$,
                                 pg_temp.u('a2'), pg_temp.u('b2'), (select id from ids where clave = 'fumigacion'))) = 'P0001';
  assert pg_temp.error_de(format($q$update public.festivos set nombre = 'Otro' where id = %L$q$,
                                 (select id from ids where clave = 'madres'))) = 'P0001', 'lo anulado no cambia';
  -- Un vigente por fecha y unidad.
  assert pg_temp.error_de(format($q$insert into public.festivos (unidad_id, servicio_id, fecha, nombre, cambio)
                                   values (%L, %L, '2027-01-06', 'Otro', 'agregado')$q$, pg_temp.u('a1'), pg_temp.u('b1'))) = '23505';
  -- El servicio es de la unidad.
  assert pg_temp.error_de(format($q$insert into public.festivos (unidad_id, servicio_id, fecha, nombre, cambio)
                                   values (%L, %L, '2027-08-02', 'Otro', 'agregado')$q$, pg_temp.u('a1'), pg_temp.u('b2'))) = '23503';
  assert pg_temp.error_de(format($q$insert into public.festivos (unidad_id, servicio_id, fecha, nombre, cambio)
                                   values (%L, %L, '2027-08-02', ' Otro', 'agregado')$q$, pg_temp.u('a1'), pg_temp.u('b1'))) = '23514';
end $$;

rollback;
