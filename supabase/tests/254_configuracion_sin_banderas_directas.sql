-- Pruebas de 0254 (f1-endurecer-piso, hallazgo 10 de docs/auditoria/2026-12-01-cierre-piso.md):
-- la configuración del servicio no se escribe saltándose sus reglas.
-- · El jefe ya no escribe banderas directo (42501); sus funciones siguen y validan el rango.
-- · Lo viejo fuera de rango vale lo de fábrica al leer (vigencia 99999 → 30; bloqueo 99999 →
--   el de fábrica; modo de tratante inventado → el de fábrica).
-- · Lo que el jefe sí escribe directo se valida en la base: camas 1–999 y forma de quirófano.
-- · Dos unidades: lo de B no cambia y el jefe de A no toca B.
begin;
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

insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000254a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000254a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000254b1', '00000000-0000-0000-0000-0000000254a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000254b2', '00000000-0000-0000-0000-0000000254a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000254b1', '00000000-0000-0000-0000-0000000254a1', 4, '{}'),
  ('00000000-0000-0000-0000-0000000254b2', '00000000-0000-0000-0000-0000000254a2', 4,
   '{"censo": {"vigencia_labs_dias": 20}}');
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000254f1', false), ('00000000-0000-0000-0000-0000000254f2', false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000254e1', '00000000-0000-0000-0000-0000000254a1',
   '00000000-0000-0000-0000-0000000254b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000254f1'),
  ('00000000-0000-0000-0000-0000000254e2', '00000000-0000-0000-0000-0000000254a2',
   '00000000-0000-0000-0000-0000000254b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000254f2');
grant execute on all functions in schema pg_temp to public;
create temp table antes_b as
  select md5(c::text) as h from public.configuracion_servicio c
   where c.servicio_id = '00000000-0000-0000-0000-0000000254b2';
grant select on antes_b to authenticated;

do $$
begin
  assert not has_column_privilege('authenticated', 'public.configuracion_servicio', 'banderas', 'UPDATE');
  assert not has_column_privilege('authenticated', 'public.configuracion_servicio', 'membrete', 'UPDATE');
end $$;

-- ── 1. La reproducción de la auditoría: ya no pasa ─────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000254f1');
do $$
begin
  assert pg_temp.error_de($q$update public.configuracion_servicio
    set banderas = '{"censo": {"vigencia_labs_dias": 99999, "espera_cama_alerta_horas": 0,
                               "columnas_apagadas": ["nombre", "nss", "cama", "inventada"]},
                     "bloqueo_personal_min": 99999}'$q$) like '42501:%', 'banderas directas';
  assert (app.config_censo('00000000-0000-0000-0000-0000000254b1') ->> 'vigencia_labs_dias')::int = 30;
  -- Por su función: con rango.
  assert app.fn_configurar_vigencia_labs(45) = 45;
  assert pg_temp.error_de('select app.fn_configurar_vigencia_labs(99999)') like '22023:%1 a 180%';
  assert pg_temp.error_de('select app.fn_configurar_alerta_fuera(0)') like '22023:%';
  assert pg_temp.error_de('select app.fn_configurar_alerta_pendientes(5)') like '22023:%';
  assert pg_temp.error_de($q$select app.fn_configurar_tratante_modo('inventado')$q$) like '22023:%';
  assert (app.config_censo('00000000-0000-0000-0000-0000000254b1') ->> 'vigencia_labs_dias')::int = 45;
end $$;

-- ── 2. Lo viejo fuera de rango vale lo de fábrica al leer ───────────────────────
reset role;
update public.configuracion_servicio
   set banderas = '{"censo": {"vigencia_labs_dias": 99999, "fuera_alerta_horas": 0, "alerta_pendiente_horas": 3,
                              "tratante_modo": "inventado", "unidades_destino": [1, 2], "anular_ingreso_min": 1.5,
                              "adjuntos_max_por_estancia": -4},
                    "bloqueo_personal_min": 99999, "bloqueo_piso_min": 0, "sesion_inactiva_dias": 9999}'
 where servicio_id = '00000000-0000-0000-0000-0000000254b1';
do $$
declare
  c jsonb := app.config_censo('00000000-0000-0000-0000-0000000254b1');
  f jsonb := app.censo_valores_de_fabrica();
  k text;
begin
  foreach k in array array['vigencia_labs_dias', 'fuera_alerta_horas', 'alerta_pendiente_horas', 'tratante_modo',
                           'unidades_destino', 'anular_ingreso_min', 'adjuntos_max_por_estancia'] loop
    assert c -> k = f -> k, format('%s: %s en vez de %s', k, c -> k, f -> k);
  end loop;
  assert app.parametro_acceso('00000000-0000-0000-0000-0000000254b1', 'bloqueo_personal_min', 15) = 15;
  assert app.parametro_acceso('00000000-0000-0000-0000-0000000254b1', 'bloqueo_piso_min', 3) = 3;
  assert app.parametro_acceso('00000000-0000-0000-0000-0000000254b1', 'sesion_inactiva_dias', 30) = 30;
end $$;
-- Dentro de rango se respeta.
update public.configuracion_servicio
   set banderas = '{"censo": {"vigencia_labs_dias": 90, "fuera_alerta_horas": 12, "tratante_modo": "rol_al_ingresar",
                              "unidades_destino": ["HGZ 1"]},
                    "bloqueo_personal_min": 30, "dispositivos_por_persona": 50}'
 where servicio_id = '00000000-0000-0000-0000-0000000254b1';
do $$
declare c jsonb := app.config_censo('00000000-0000-0000-0000-0000000254b1');
begin
  assert (c ->> 'vigencia_labs_dias')::int = 90 and (c ->> 'fuera_alerta_horas')::int = 12, c::text;
  assert c ->> 'tratante_modo' = 'rol_al_ingresar' and c -> 'unidades_destino' = '["HGZ 1"]', c::text;
  assert app.parametro_acceso('00000000-0000-0000-0000-0000000254b1', 'bloqueo_personal_min', 15) = 30;
  assert app.parametro_acceso('00000000-0000-0000-0000-0000000254b1', 'dispositivos_por_persona', 2) = 50,
    'las e2e amplían a 50 dispositivos';
  -- B conserva lo suyo.
  assert (app.config_censo('00000000-0000-0000-0000-0000000254b2') ->> 'vigencia_labs_dias')::int = 20;
end $$;

-- ── 3. Lo que el jefe sí escribe directo, validado en la base ──────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000254f1');
do $$
begin
  assert pg_temp.filas($q$update public.configuracion_servicio set camas_censables = 999$q$) = 1;
  assert pg_temp.error_de($q$update public.configuracion_servicio set camas_censables = 1000$q$) like '23514:%';
  assert pg_temp.filas($q$update public.configuracion_servicio
    set quirofano = jsonb_build_object('turnos', jsonb_build_object('matutino', '07:30', 'vespertino', '14:00'),
                                       'tiempo_muerto_min', 30, 'cirugias_por_turno_sin_aviso', 3)$q$) = 1;
  assert pg_temp.error_de($q$update public.configuracion_servicio
    set quirofano = jsonb_build_object('tiempo_muerto_min', 9999)$q$) like '23514:%';
  assert pg_temp.error_de($q$update public.configuracion_servicio
    set quirofano = jsonb_build_object('turnos', jsonb_build_object('matutino', '15:00', 'vespertino', '14:00'))$q$)
    like '23514:%', 'vespertino antes que matutino';
  assert pg_temp.error_de($q$update public.configuracion_servicio
    set quirofano = jsonb_build_object('cirugias_por_turno_sin_aviso', 2.5)$q$) like '23514:%';
  -- El jefe de A no toca B, ni lo permitido.
  assert pg_temp.filas($q$update public.configuracion_servicio set camas_censables = 1
    where servicio_id = '00000000-0000-0000-0000-0000000254b2'$q$) = 0;
end $$;
reset role;
do $$
begin
  assert (select md5(c::text) from public.configuracion_servicio c
           where c.servicio_id = '00000000-0000-0000-0000-0000000254b2') = (select h from antes_b), 'B cambió';
  -- Todo lo que ya existe (la forma de fábrica de 0002 incluida) cumple la regla nueva.
  assert (select bool_and(app.quirofano_valido(quirofano)) from public.configuracion_servicio);
end $$;

rollback;
