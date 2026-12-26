-- Pruebas de 1100 (Configuración, entrega 2B): la identidad de la unidad (textos y logos) y el tipo
-- de hospital los cambia SOLO el jefe titular. El suplente vigente ya no; los catálogos de los
-- formatos y el límite del archivo de censos los sigue cambiando (jefe o suplente).
-- Dos unidades:
--   A (a1/b1): jefe titular (e1/f1), suplente vigente (e3/f3, médico de base con suplencia),
--              médico de base con cuenta y sin suplencia (e5/f5), residente en su teléfono (e6/d6).
--   B (a2/b2): jefe titular vecino (e2/f2).
-- 0. Forma y privilegios (las funciones siguen siendo de authenticated y security definer).
-- 1. Titular de A: escribe identidad, sube y liga logo, quita logo, elige tipo; `editable` true.
-- 2. Suplente de A: lee igual (`editable` false); identidad, logo (función y almacén) y tipo: 42501;
--    catálogos de formatos y límite del archivo: sí.
-- 3. Médico de base sin suplencia y residente: nada.
-- 4. La vecina: escribe lo suyo y nunca toca ni ve lo de A.
-- 5. app.identidad_de_la_colegiada() (1002) devuelve lo mismo que escribió el titular.
-- Ninguna prueba depende de la hora del día.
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001100' || n)::uuid $$;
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
create or replace function pg_temp.logo(servicio text, n text) returns text
language sql immutable as $$
  select pg_temp.u(servicio)::text || '/logo-principal-' || pg_temp.u(n)::text || '.png'
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 6, '{}'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 6, '{}');
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), false from unnest(array['f1', 'f2', 'f3', 'f5']) x;
insert into auth.users (id, is_anonymous) values (pg_temp.u('d6'), true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Titular A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Titular B', pg_temp.u('f2')),
  (pg_temp.u('e3'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Suplente Prueba A', pg_temp.u('f3')),
  (pg_temp.u('e5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Prueba A', pg_temp.u('f5')),
  (pg_temp.u('e6'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Prueba A', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('e3'), pg_temp.u('a1'), pg_temp.u('b1'), '99110003'),
  (pg_temp.u('e5'), pg_temp.u('a1'), pg_temp.u('b1'), '99110005');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado, matricula) values
  (pg_temp.u('e6'), pg_temp.u('a1'), pg_temp.u('b1'), 'R2', '99110006');
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta) values
  (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('e3'), current_date - 2, current_date + 2);
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d6'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('e6'), true, false, 'pin', true);
-- Los logos ya subidos al almacén (la subida real la prueba el e2e; aquí, la política y la liga).
insert into storage.objects (bucket_id, name, metadata) values
  ('identidad', pg_temp.logo('b1', '71'), '{"size": 1200, "mimetype": "image/png"}'),
  ('identidad', pg_temp.logo('b2', '72'), '{"size": 1300, "mimetype": "image/png"}');
grant execute on all functions in schema pg_temp to public;

-- ── 0. Forma y privilegios ─────────────────────────────────────────────────────────────────────
do $$
declare
  f text;
begin
  foreach f in array array['app.fn_identidad()', 'app.fn_configurar_identidad(jsonb, jsonb, uuid)',
                           'app.fn_registrar_logo(text, text)', 'app.fn_quitar_logo(text)',
                           'app.puede_subir_logo(text)', 'app.fn_elegir_tipo_hospital(public.tipo_hospital, jsonb, uuid, integer)'] loop
    assert has_function_privilege('authenticated', f, 'EXECUTE'), f;
    assert not has_function_privilege('anon', f, 'EXECUTE'), f;
    assert (select prosecdef and proconfig is not null from pg_proc where oid = f::regprocedure), f;
  end loop;
  assert not has_column_privilege('authenticated', 'public.configuracion_servicio', 'membrete', 'UPDATE');
  assert not has_column_privilege('authenticated', 'public.unidades', 'tipo_hospital', 'UPDATE');
  -- La política de subida sigue llamando a la función (no se recreó).
  assert (select count(*) from pg_policy where polrelid = 'storage.objects'::regclass
           and polname = 'gestor_identidad_subir'
           and pg_get_expr(polwithcheck, polrelid) like '%puede_subir_logo%') = 1;
end $$;

-- ── 1. El titular de A ─────────────────────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  r jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert (app.fn_identidad() ->> 'editable')::boolean, 'el titular edita';
  r := app.fn_configurar_identidad(
    '{"instituciones": ["Instituto Ficticio de Prueba"], "unidad": "Hospital General de Prueba A", "ciudad": "Ciudad Ficticia"}');
  assert r ->> 'unidad' = 'Hospital General de Prueba A' and r ->> 'ciudad' = 'Ciudad Ficticia', r::text;
  assert app.puede_subir_logo(pg_temp.logo('b1', '73')), 'el titular sube a su carpeta';
  assert not app.puede_subir_logo(pg_temp.logo('b2', '73')), 'nunca a la carpeta de B';
  r := app.fn_registrar_logo('principal', pg_temp.logo('b1', '71'));
  assert r #>> '{logo,ruta}' = pg_temp.logo('b1', '71'), r::text;
  r := app.fn_elegir_tipo_hospital('hgz');
  assert r ->> 'tipo' = 'hgz' and (r ->> 'nivel')::integer = 2, r::text;
end $$;
-- El titular sube al almacén (la política).
select pg_temp.cuenta(pg_temp.u('f1'));
insert into storage.objects (bucket_id, name, metadata)
  values ('identidad', pg_temp.logo('b1', '74'), '{"size": 900, "mimetype": "image/png"}');
reset role;

-- ── 2. El suplente vigente de A ────────────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  r jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f3'));
  assert app.es_jefe(), 'la suplencia está vigente';
  -- Lee lo mismo que el titular, sin poder editar.
  r := app.fn_identidad();
  assert r ->> 'unidad' = 'Hospital General de Prueba A' and r #>> '{logo,ruta}' = pg_temp.logo('b1', '71'), r::text;
  assert not (r ->> 'editable')::boolean, 'el suplente no edita la identidad';
  assert (app.tipo_hospital_servicio(pg_temp.u('b1')) ->> 'tipo') = 'hgz';
  -- Identidad, logos y tipo de hospital: solo el titular.
  assert pg_temp.error_de($q$select app.fn_configurar_identidad('{"unidad": "Otro"}')$q$) = '42501';
  assert pg_temp.error_de(format('select app.fn_registrar_logo(%L, %L)', 'principal', pg_temp.logo('b1', '74'))) = '42501';
  assert pg_temp.error_de($q$select app.fn_quitar_logo('principal')$q$) = '42501';
  assert pg_temp.error_de($q$select app.fn_elegir_tipo_hospital('umae_traumatologia')$q$) = '42501';
  assert pg_temp.error_de($q$select app.fn_elegir_tipo_hospital(null)$q$) = '42501';
  assert not app.puede_subir_logo(pg_temp.logo('b1', '75')), 'el suplente no sube logos';
  -- Lo que ya podía: los catálogos de los formatos y el límite del archivo de censos.
  r := app.fn_configurar_formatos('{"riesgos": "Riesgos de prueba del suplente", "laboratorio": ["BH", "QS"]}');
  assert r ->> 'riesgos' = 'Riesgos de prueba del suplente', r::text;
  assert app.fn_configurar_limite_censos(800) = 800;
end $$;
-- El suplente no sube al almacén.
select pg_temp.cuenta(pg_temp.u('f3'));
do $$
begin
  assert pg_temp.error_de(format(
    'insert into storage.objects (bucket_id, name, metadata) values (%L, %L, %L)',
    'identidad', pg_temp.logo('b1', '76'), '{"size": 900, "mimetype": "image/png"}')) = '42501';
end $$;
reset role;
-- Nada cambió por el suplente.
do $$
begin
  assert (select membrete ->> 'unidad' from public.configuracion_servicio where servicio_id = pg_temp.u('b1'))
         = 'Hospital General de Prueba A';
  assert (select membrete #>> '{logo,ruta}' from public.configuracion_servicio where servicio_id = pg_temp.u('b1'))
         = pg_temp.logo('b1', '71');
  assert (select tipo_hospital::text from public.unidades where id = pg_temp.u('a1')) = 'hgz';
  assert (select banderas #>> '{formatos,riesgos}' from public.configuracion_servicio where servicio_id = pg_temp.u('b1'))
         = 'Riesgos de prueba del suplente';
end $$;

-- ── 3. Médico de base sin suplencia y residente ────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  q uuid;
begin
  foreach q in array array[pg_temp.u('f5'), pg_temp.u('d6')] loop
    if q = pg_temp.u('d6') then perform pg_temp.como(q); else perform pg_temp.cuenta(q); end if;
    assert pg_temp.error_de($q$select app.fn_configurar_identidad('{"unidad": "Otro"}')$q$) = '42501', q::text;
    assert pg_temp.error_de($q$select app.fn_quitar_logo('principal')$q$) = '42501', q::text;
    assert pg_temp.error_de($q$select app.fn_elegir_tipo_hospital('hgr')$q$) = '42501', q::text;
    assert pg_temp.error_de($q$select app.fn_configurar_formatos('{"riesgos": "No"}')$q$) = '42501', q::text;
    assert not coalesce(app.puede_subir_logo(pg_temp.logo('b1', '77')), false), q::text;
  end loop;
  -- El residente lee la identidad (imprime) sin poder editarla.
  perform pg_temp.como(pg_temp.u('d6'));
  assert not (app.fn_identidad() ->> 'editable')::boolean;
end $$;
reset role;

-- ── 4. La vecina ───────────────────────────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  r jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f2'));
  r := app.fn_identidad();
  assert (r ->> 'editable')::boolean and r ->> 'servicio' = 'Ortopedia B', r::text;
  assert r::text not like '%Prueba A%' and r::text not like '%' || pg_temp.u('b1')::text || '%', r::text;
  r := app.fn_configurar_identidad('{"unidad": "Hospital General de Prueba B"}');
  assert r ->> 'unidad' = 'Hospital General de Prueba B', r::text;
  -- Un logo de A no es de B.
  assert pg_temp.error_de(format('select app.fn_registrar_logo(%L, %L)', 'principal', pg_temp.logo('b1', '71'))) = '22023';
  assert not app.puede_subir_logo(pg_temp.logo('b1', '78'));
  r := app.fn_elegir_tipo_hospital('umae_cardiologia');
  assert r ->> 'tipo' = 'umae_cardiologia', r::text;
  assert app.tipo_hospital_servicio(pg_temp.u('b1')) is null, 'B no lee el tipo de A';
end $$;
reset role;
do $$
begin
  assert (select tipo_hospital::text from public.unidades where id = pg_temp.u('a1')) = 'hgz', 'A sigue igual';
  assert (select membrete ->> 'unidad' from public.configuracion_servicio where servicio_id = pg_temp.u('b1'))
         = 'Hospital General de Prueba A';
end $$;

-- ── 5. La identidad del acta de la colegiada (1002) no cambió ──────────────────────────────────
set local role authenticated;
do $$
declare
  i jsonb;
  t jsonb;
  q text;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_estrenar_quirofano();
  t := app.fn_identidad();
  foreach q in array array['f1', 'f3'] loop
    perform pg_temp.cuenta(pg_temp.u(q));
    i := app.identidad_de_la_colegiada();
    assert i - 'version' - 'editable' = t - 'version' - 'editable', q || ': ' || i::text || ' / ' || t::text;
    assert not (i ->> 'editable')::boolean, q;
  end loop;
end $$;
reset role;

rollback;
