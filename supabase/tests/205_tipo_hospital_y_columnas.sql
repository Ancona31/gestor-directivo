-- Pruebas de 0205–0207: tipo de hospital (nivel, juego de indicadores y umbral de espera en
-- urgencias derivados), orden de las columnas del censo (solo el jefe, uno por servicio) y el
-- motivo «Espera de traslado a otra unidad». Dos unidades: la vecina no ve ni toca nada.
begin;
\ir lib/computadora_del_piso.sql
set constraints all immediate;
set constraints public.datos_propios deferred;  -- persona y datos propios en dos sentencias (0171)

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

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- a: unidad A (servicio b1, jefe f1/e1, residente d1/c1) · b: unidad B (servicio b2, jefe f2/e2)
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000205a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000205a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000205b1', '00000000-0000-0000-0000-0000000205a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000205b2', '00000000-0000-0000-0000-0000000205a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000205b1', '00000000-0000-0000-0000-0000000205a1', 10,
   '{"censo": {"espera_cama_alerta_horas": 6}}'),
  ('00000000-0000-0000-0000-0000000205b2', '00000000-0000-0000-0000-0000000205a2', 10,
   '{"censo": {"espera_cama_alerta_horas": 6}}');
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000205f1', false),
  ('00000000-0000-0000-0000-0000000205f2', false),
  ('00000000-0000-0000-0000-0000000205d1', true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000205e1', '00000000-0000-0000-0000-0000000205a1',
   '00000000-0000-0000-0000-0000000205b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000205f1'),
  ('00000000-0000-0000-0000-0000000205e2', '00000000-0000-0000-0000-0000000205a2',
   '00000000-0000-0000-0000-0000000205b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000205f2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000205c1', '00000000-0000-0000-0000-0000000205a1',
   '00000000-0000-0000-0000-0000000205b1', 'residente', 'Residente Prueba A');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000205c1', '00000000-0000-0000-0000-0000000205a1',
   '00000000-0000-0000-0000-0000000205b1', null, 'R2');
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000205b1') as a;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000205d1', null, null)).id;
grant execute on all functions in schema pg_temp to public;

-- ── 0. Privilegios y valores de fábrica ─────────────────────────────────────────
do $$
begin
  assert has_function_privilege('authenticated', 'app.fn_elegir_tipo_hospital(public.tipo_hospital, jsonb, uuid, integer)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fn_ordenar_columnas_censo(text[])', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_elegir_tipo_hospital(public.tipo_hospital, jsonb, uuid, integer)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_ordenar_columnas_censo(text[])', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.tipo_hospital_servicio(uuid)', 'EXECUTE');
  -- El tipo y el nivel no se escriben directo: solo con la función.
  assert not has_column_privilege('authenticated', 'public.unidades', 'tipo_hospital', 'UPDATE');
  assert not has_column_privilege('authenticated', 'public.unidades', 'nivel_atencion', 'UPDATE');
  assert has_column_privilege('authenticated', 'public.unidades', 'tipo_hospital', 'SELECT');

  assert app.nivel_de_tipo_hospital(null) is null;
  assert app.nivel_de_tipo_hospital('hgs') = 2 and app.nivel_de_tipo_hospital('hgz') = 2
     and app.nivel_de_tipo_hospital('hgr') = 2;
  assert app.nivel_de_tipo_hospital('umae_traumatologia') = 3 and app.nivel_de_tipo_hospital('umae_especialidades') = 3
     and app.nivel_de_tipo_hospital('umae_pediatria') = 3 and app.nivel_de_tipo_hospital('umae_cardiologia') = 3
     and app.nivel_de_tipo_hospital('umae_otra') = 3;

  -- Orden de fábrica (0350): la cama no está (va fija al inicio); primero lo que dice qué falta.
  assert (app.columnas_censo_fabrica())[1:5] = array['nombre', 'diagnostico', 'estado', 'pendientes', 'medico'];
  assert cardinality(app.columnas_censo_fabrica()) = 14;
  assert not 'cama' = any(app.columnas_censo_fabrica());
  assert app.censo_valores_de_fabrica() -> 'orden_columnas' = to_jsonb(app.columnas_censo_fabrica());
  assert app.config_censo('00000000-0000-0000-0000-0000000205b1') -> 'orden_columnas'
         = to_jsonb(app.columnas_censo_fabrica());

  assert 'Espera de traslado a otra unidad' = any(app.motivos_en_evolucion());
  assert not exists (select from unnest(app.motivos_en_evolucion()) m where m ilike '%tercer nivel%');
end $$;

-- Sin tipo elegido: todo como hoy (nivel 2 de fábrica, CAISN, sin umbral derivado).
do $$
begin
  assert app.tipo_hospital_servicio('00000000-0000-0000-0000-0000000205b1')
         = '{"tipo": null, "nivel": 2, "juego": "CAISN", "umbral_urgencias_horas": null}'::jsonb,
         app.tipo_hospital_servicio('00000000-0000-0000-0000-0000000205b1')::text;
  assert app.umbral_urgencias_por_tipo('00000000-0000-0000-0000-0000000205b1') is null;
end $$;

-- El nivel no se aparta del tipo, ni escribiéndolo como dueño.
do $$
begin
  update public.unidades set tipo_hospital = 'hgz', nivel_atencion = 3 where id = '00000000-0000-0000-0000-0000000205a2';
  assert (select nivel_atencion from public.unidades where id = '00000000-0000-0000-0000-0000000205a2') = 2;
  update public.unidades set nivel_atencion = 3 where id = '00000000-0000-0000-0000-0000000205a2';
  assert (select nivel_atencion from public.unidades where id = '00000000-0000-0000-0000-0000000205a2') = 2;
  update public.unidades set tipo_hospital = null, nivel_atencion = 2 where id = '00000000-0000-0000-0000-0000000205a2';
end $$;

-- ── 1. Residente: no elige tipo ni ordena columnas; sí lee ─────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000205d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000205c1');
do $$
begin
  assert pg_temp.error_de($q$select app.fn_elegir_tipo_hospital('umae_traumatologia')$q$) like '42501:%jefe%';
  assert pg_temp.error_de($q$select app.fn_ordenar_columnas_censo(array['nombre', 'nss'])$q$) like '42501:%jefe%';
  -- Tampoco directo en la tabla (la RLS del jefe; el grant de columnas no da el tipo).
  assert pg_temp.error_de($q$update public.unidades set tipo_hospital = 'hgr'$q$) like '42501:%';
  -- 0254: las banderas no se escriben directo (ni el jefe).
  assert pg_temp.error_de($q$update public.configuracion_servicio
     set banderas = jsonb_set(banderas, '{censo,orden_columnas}', '["nombre"]')
   where servicio_id = '00000000-0000-0000-0000-0000000205b1'$q$) like '42501:%', 'el residente no escribe la configuración';
  -- Lee lo derivado y el orden de su servicio.
  assert app.tipo_hospital_servicio('00000000-0000-0000-0000-0000000205b1') ->> 'juego' = 'CAISN';
  assert app.config_censo('00000000-0000-0000-0000-0000000205b1') -> 'orden_columnas'
         = to_jsonb(app.columnas_censo_fabrica());
  -- La vecina no se ve.
  assert app.tipo_hospital_servicio('00000000-0000-0000-0000-0000000205b2') is null;
end $$;

-- ── 2. Jefe A: tipo de hospital ────────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000205f1');
do $$
declare r jsonb;
begin
  -- Tercer nivel: UMAE de Traumatología → nivel 3, CUMAE, 8 h.
  r := app.fn_elegir_tipo_hospital('umae_traumatologia');
  assert r = '{"tipo": "umae_traumatologia", "nivel": 3, "juego": "CUMAE", "umbral_urgencias_horas": 8}'::jsonb, r::text;
  assert app.umbral_urgencias_por_tipo('00000000-0000-0000-0000-0000000205b1') = 8;
  -- Elegir el tipo retira el ajuste a mano del umbral de espera (el tipo lo asigna).
  assert (select banderas #> '{censo,espera_cama_alerta_horas}' from public.configuracion_servicio
           where servicio_id = '00000000-0000-0000-0000-0000000205b1') is null;
  -- Segundo nivel: HGZ → nivel 2, CAISN, 12 h.
  r := app.fn_elegir_tipo_hospital('hgz');
  assert r = '{"tipo": "hgz", "nivel": 2, "juego": "CAISN", "umbral_urgencias_horas": 12}'::jsonb, r::text;
  r := app.fn_elegir_tipo_hospital('hgr');
  assert r ->> 'umbral_urgencias_horas' = '12' and r ->> 'nivel' = '2';
  r := app.fn_elegir_tipo_hospital('umae_pediatria');
  assert r ->> 'juego' = 'CUMAE' and (r ->> 'nivel')::int = 3;
  -- Deshacer: sin tipo, el nivel vuelve al de fábrica.
  r := app.fn_elegir_tipo_hospital(null);
  assert r = '{"tipo": null, "nivel": 2, "juego": "CAISN", "umbral_urgencias_horas": null}'::jsonb, r::text;
  r := app.fn_elegir_tipo_hospital('umae_traumatologia');
  -- Repetir el mismo no cambia nada.
  r := app.fn_elegir_tipo_hospital('umae_traumatologia');
  assert r ->> 'tipo' = 'umae_traumatologia';
  -- La vecina sigue sin tipo y con su ajuste a mano.
end $$;
reset role;
do $$
begin
  assert (select tipo_hospital is null and nivel_atencion = 2 from public.unidades
           where id = '00000000-0000-0000-0000-0000000205a2'), 'la unidad vecina no cambia';
  assert (select (banderas #>> '{censo,espera_cama_alerta_horas}')::int = 6 from public.configuracion_servicio
           where servicio_id = '00000000-0000-0000-0000-0000000205b2'), 'el ajuste de la vecina sigue';
  assert (select tipo_hospital = 'umae_traumatologia' and nivel_atencion = 3 from public.unidades
           where id = '00000000-0000-0000-0000-0000000205a1');
  -- Auditado (cadena de unidades).
  assert exists (select from auditoria.cambios c where c.tabla = 'public.unidades'
                    and c.registro_id = '00000000-0000-0000-0000-0000000205a1' and c.operacion = 'U'
                    and c.despues ->> 'tipo_hospital' = 'umae_traumatologia');
end $$;

-- ── 3. Jefe A: orden de columnas ───────────────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000205f1');
do $$
declare
  r jsonb;
  v int;
  fabrica jsonb := to_jsonb(app.columnas_censo_fabrica());
begin
  -- Validaciones: nada se guarda.
  assert pg_temp.error_de($q$select app.fn_ordenar_columnas_censo(array['cama', 'nss'])$q$) like '22023:%cama%';
  assert pg_temp.error_de($q$select app.fn_ordenar_columnas_censo(array['nss', 'inventada'])$q$) like '22023:%desconocida%';
  assert pg_temp.error_de($q$select app.fn_ordenar_columnas_censo(array['nss', 'nss'])$q$) like '22023:%dos veces%';
  assert pg_temp.error_de($q$select app.fn_ordenar_columnas_censo(array['nss', null])$q$) like '22023:%';
  assert app.config_censo('00000000-0000-0000-0000-0000000205b1') -> 'orden_columnas' = fabrica;

  select version into v from public.configuracion_servicio where servicio_id = '00000000-0000-0000-0000-0000000205b1';
  -- Un orden parcial se completa con las que faltan, en orden de fábrica.
  r := app.fn_ordenar_columnas_censo(array['nombre', 'nss']);
  assert r -> 0 = '"nombre"' and r -> 1 = '"nss"' and r -> 2 = '"diagnostico"' and r -> 3 = '"estado"', r::text;
  assert jsonb_array_length(r) = jsonb_array_length(fabrica);
  assert app.config_censo('00000000-0000-0000-0000-0000000205b1') -> 'orden_columnas' = r;
  -- Versionado como el resto de la configuración.
  assert (select version from public.configuracion_servicio
           where servicio_id = '00000000-0000-0000-0000-0000000205b1') = v + 1;
  -- Repetir el mismo no crea versión.
  perform app.fn_ordenar_columnas_censo(array['nombre', 'nss']);
  assert (select version from public.configuracion_servicio
           where servicio_id = '00000000-0000-0000-0000-0000000205b1') = v + 1;
  -- Restablecer (null o el de fábrica): sale de la configuración.
  r := app.fn_ordenar_columnas_censo(null);
  assert r = fabrica, r::text;
  assert (select banderas #> '{censo,orden_columnas}' from public.configuracion_servicio
           where servicio_id = '00000000-0000-0000-0000-0000000205b1') is null;
  perform app.fn_ordenar_columnas_censo(array['valoraciones']);
  r := app.fn_ordenar_columnas_censo(app.columnas_censo_fabrica());
  assert r = fabrica and (select banderas #> '{censo,orden_columnas}' from public.configuracion_servicio
                           where servicio_id = '00000000-0000-0000-0000-0000000205b1') is null;
  -- El orden final que queda para el residente y el impreso.
  perform app.fn_ordenar_columnas_censo(array['diagnostico', 'nombre']);
  -- La vecina no se ve ni se toca.
  assert app.config_censo('00000000-0000-0000-0000-0000000205b2') is null
      or app.config_censo('00000000-0000-0000-0000-0000000205b2') -> 'orden_columnas' = fabrica;
end $$;

-- El residente del servicio ve el orden del jefe.
select pg_temp.como('00000000-0000-0000-0000-0000000205d1');
do $$
begin
  assert app.config_censo('00000000-0000-0000-0000-0000000205b1') -> 'orden_columnas' -> 0 = '"diagnostico"';
end $$;

-- ── 4. Jefe B: lo suyo no toca a A ─────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000205f2');
do $$
declare r jsonb;
begin
  r := app.fn_elegir_tipo_hospital('hgs');
  assert r ->> 'tipo' = 'hgs' and r ->> 'umbral_urgencias_horas' = '12';
  r := app.fn_ordenar_columnas_censo(array['pendientes']);
  assert r -> 0 = '"pendientes"';
  -- No ve lo de A.
  assert app.tipo_hospital_servicio('00000000-0000-0000-0000-0000000205b1') is null;
  assert not exists (select from public.unidades where id = '00000000-0000-0000-0000-0000000205a1');
  -- Ni la de A ni la suya directo (0254: banderas solo por sus funciones).
  assert pg_temp.error_de($q$update public.configuracion_servicio set banderas = '{}'
    where servicio_id = '00000000-0000-0000-0000-0000000205b1'$q$) like '42501:%', 'el jefe B no escribe la configuración de A';
end $$;
reset role;
do $$
begin
  assert (select tipo_hospital = 'umae_traumatologia' from public.unidades where id = '00000000-0000-0000-0000-0000000205a1');
  assert (select banderas #> '{censo,orden_columnas,0}' = '"diagnostico"' from public.configuracion_servicio
           where servicio_id = '00000000-0000-0000-0000-0000000205b1');
  assert (select tipo_hospital = 'hgs' and nivel_atencion = 2 from public.unidades where id = '00000000-0000-0000-0000-0000000205a2');
end $$;

-- ── 5. Sin sesión: nada ────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como(null);
do $$
begin
  assert pg_temp.error_de($q$select app.fn_elegir_tipo_hospital('hgz')$q$) like '42501:%';
  assert pg_temp.error_de($q$select app.fn_ordenar_columnas_censo(null)$q$) like '42501:%';
end $$;

rollback;
