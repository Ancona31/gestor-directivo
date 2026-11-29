-- Pruebas de catálogos clínicos y búsqueda tolerante. Los diagnósticos vienen de la
-- migración de datos 0008_semilla_cie10_ortopedia.sql.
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

-- Posición (1 = primero) de un código en la búsqueda; nula si no aparece.
create or replace function pg_temp.posicion_dx(texto text, codigo text, limite int default 5)
returns bigint language sql as $$
  select n from (
    select b.cie10, row_number() over () as n from app.buscar_diagnosticos(texto, limite) b
  ) x where x.cie10 = codigo
$$;

-- Normalización
do $$
begin
  assert app.normalizar_busqueda('Fx. de CADERA izq.') = 'fractura cadera', app.normalizar_busqueda('Fx. de CADERA izq.');
  assert app.normalizar_busqueda('Túnel   del carpo, derecho') = 'tunel carpo';
  assert app.normalizar_busqueda(null) = '' and app.normalizar_busqueda('  ') = '';
  assert app.normalizar_cie10('s720') = 'S72.0' and app.normalizar_cie10('S72.0') = 'S72.0';
  assert app.normalizar_cie10(' m16 ') = 'M16';
  assert app.cie10_empieza_con('S72.01', 'S72.0') and not app.cie10_empieza_con('S82.5', 'S72');
end $$;

-- Semilla de diagnósticos
do $$
begin
  assert (select count(*) from public.cat_diagnosticos) >= 100, 'semilla CIE-10 cargada';
  assert (select descripcion from public.cat_diagnosticos where cie10 = 'S72.0') = 'Fractura del cuello del fémur';
  assert (select region_anatomica from public.cat_diagnosticos where cie10 = 'S72.1') = 'cadera';
  assert exists (select from public.cat_diagnosticos where cie10 = 'G56.0');
  assert exists (select from public.cat_diagnosticos where cie10 = 'T81.4');
  assert (select count(*) from public.cat_diagnosticos where cie10 like 'T84.%') >= 5;
end $$;

select pg_temp.debe_fallar(
  $q$insert into public.cat_diagnosticos (cie10, descripcion) values ('s72.0x', 'Mal formado')$q$,
  'código CIE-10 mal formado');

-- Búsqueda de diagnósticos
do $$
begin
  assert pg_temp.posicion_dx('fx cadera', 'S72.0', 3) = 1, 'fx cadera → S72.0 primero';
  assert pg_temp.posicion_dx('fx cadera', 'S72.1', 3) is not null, 'fx cadera → S72.1';
  assert pg_temp.posicion_dx('Fractura de Cadera DER', 'S72.0', 3) is not null, 'mayúsculas y lateralidad';
  assert pg_temp.posicion_dx('radio distal', 'S52.5', 2) is not null, 'radio distal → S52.5';
  assert pg_temp.posicion_dx('fractura de radio distal', 'S52.5', 2) is not null;
  assert pg_temp.posicion_dx('tunel carpo', 'G56.0', 1) = 1, 'tunel carpo → G56.0';
  assert pg_temp.posicion_dx('túnel carpiano', 'G56.0', 1) = 1, 'con acento';
  assert pg_temp.posicion_dx('tobillo', 'S82.5', 6) is not null, 'tobillo → maléolo';
  assert pg_temp.posicion_dx('tobilo', 'S93.4', 6) is not null, 'errata tobilo → esguince de tobillo';
  assert pg_temp.posicion_dx('tobilo', 'S82.6', 6) is not null, 'errata tobilo → maléolo externo';
  assert pg_temp.posicion_dx('fx cadra', 'S72.0', 3) is not null, 'errata cadra';
  assert pg_temp.posicion_dx('osteomelitis', 'M86.9', 5) is not null, 'errata osteomelitis';
  assert pg_temp.posicion_dx('quiste sinovial', 'M67.4', 3) is not null;
  assert pg_temp.posicion_dx('colles', 'S52.5', 3) = 1, 'epónimo';
  assert pg_temp.posicion_dx('s720', 'S72.0', 1) = 1, 'por código sin punto';
  assert pg_temp.posicion_dx('S72', 'S72.0', 1) = 1, 'por prefijo de código, en orden';
  assert (select count(*) from app.buscar_diagnosticos('', 10)) = 0, 'vacía no falla';
  assert (select count(*) from app.buscar_diagnosticos(null, 10)) = 0, 'nula no falla';
  assert (select count(*) from app.buscar_diagnosticos('izq de la', 10)) = 0, 'solo palabras ignoradas';
  assert (select count(*) from app.buscar_diagnosticos('%_''\:*&|!()', 10)) = 0, 'signos no rompen el tsquery';
  assert (select count(*) from app.buscar_diagnosticos('fractura', 500)) <= 50, 'límite acotado';
  assert (select count(*) from app.buscar_diagnosticos('fractura', 3)) = 3;
  assert (select bool_and(relevancia is not null) from app.buscar_diagnosticos('fx', 10));
end $$;

-- Servicio de prueba con catálogos de fábrica
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000000a1', 'Hospital de prueba A');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 'Ortopedia', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000a1', 'Ortopedia sin config', 'orto-dos');
insert into public.configuracion_servicio (servicio_id, unidad_id) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1');

do $$
declare r jsonb;
begin
  r := app.sembrar_catalogos_servicio('00000000-0000-0000-0000-0000000000b1');
  assert (r ->> 'metas')::int = 1, r::text;
  assert (r ->> 'procedimientos')::int >= 30, r::text;
  assert (r ->> 'interconsultas')::int >= 8, r::text;
  r := app.sembrar_catalogos_servicio('00000000-0000-0000-0000-0000000000b1');
  assert r = '{"metas": 0, "interconsultas": 0, "procedimientos": 0}'::jsonb, 'idempotente: ' || r::text;
  assert exists (select from public.cat_servicios_interconsulta where nombre = 'Medicina interna');
end $$;

select pg_temp.debe_fallar(
  $q$select app.sembrar_catalogos_servicio('00000000-0000-0000-0000-00000000ffff')$q$,
  'sembrar un servicio inexistente');

-- Búsqueda de procedimientos
do $$
declare s uuid := '00000000-0000-0000-0000-0000000000b1';
begin
  assert (select nombre from app.buscar_procedimientos(s, 'rafi tobillo', 3) limit 1) = 'RAFI de tobillo';
  assert (select nombre from app.buscar_procedimientos(s, 'hemiartroplastia', 3) limit 1) = 'Hemiartroplastia de cadera';
  assert (select nombre from app.buscar_procedimientos(s, 'hemiartroplatia', 3) limit 1) = 'Hemiartroplastia de cadera', 'errata';
  assert (select nombre from app.buscar_procedimientos(s, 'PTR', 3) limit 1) = 'Artroplastia total de rodilla';
  assert (select nombre from app.buscar_procedimientos(s, 'tunel del carpo', 3) limit 1) = 'Liberación del túnel del carpo';
  assert (select region_anatomica from app.buscar_procedimientos(s, 'dhs', 1)) = 'cadera';
  assert (select count(*) from app.buscar_procedimientos(s, '', 5)) = 0, 'vacía no falla';
  assert (select count(*) from app.buscar_procedimientos(null, 'rafi', 5)) = 0, 'sin servicio';
  assert (select count(*) from app.buscar_procedimientos(
            '00000000-0000-0000-0000-0000000000b2', 'rafi tobillo', 5)) = 0, 'catálogo de otro servicio';
  update public.cat_procedimientos set activo = false where servicio_id = s and nombre = 'RAFI de tobillo';
  assert not exists (select from app.buscar_procedimientos(s, 'rafi tobillo', 10) where nombre = 'RAFI de tobillo'),
    'inactivo no aparece';
end $$;

select pg_temp.debe_fallar(
  $q$insert into public.cat_procedimientos (unidad_id, servicio_id, nombre, region_anatomica, complejidad)
     values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
             'RAFI de  TOBILLO', 'tobillo', 'mayor')$q$, 'procedimiento duplicado (sin importar mayúsculas)');
select pg_temp.debe_fallar(
  $q$insert into public.cat_procedimientos (unidad_id, servicio_id, nombre, region_anatomica, complejidad)
     values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
             'Otro', 'tobillo', 'enorme')$q$, 'complejidad fuera del enum');

-- Días de estancia esperados: prefijo más largo; si no hay, el default del servicio
insert into public.estancia_esperada (unidad_id, servicio_id, cie10_prefijo, dias) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'S72', 6),
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'S72.0', 5);

do $$
declare s uuid := '00000000-0000-0000-0000-0000000000b1';
begin
  assert app.dias_estancia_esperados(s, 'S72.0') = 5, 'prefijo exacto';
  assert app.dias_estancia_esperados(s, 's720') = 5, 'código sin punto';
  assert app.dias_estancia_esperados(s, 'S72.01') = 5, 'subcódigo';
  assert app.dias_estancia_esperados(s, 'S72.3') = 6, 'prefijo de categoría';
  assert app.dias_estancia_esperados(s, 'S82.5') = 7, 'sin fila → default de fábrica';
  assert app.dias_estancia_esperados(s, null) = 7, 'sin diagnóstico → default';
  update public.configuracion_servicio
     set umbrales = jsonb_set(umbrales, '{estancia_esperada_default_dias}', '9') where servicio_id = s;
  assert app.dias_estancia_esperados(s, 'S82.5') = 9, 'default editado por el jefe';
  assert app.dias_estancia_esperados('00000000-0000-0000-0000-0000000000b2', 'S72.0') = 7,
    'servicio sin configuración ni tabla';
end $$;

select pg_temp.debe_fallar(
  $q$insert into public.estancia_esperada (unidad_id, servicio_id, cie10_prefijo, dias) values
     ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 's82', 4)$q$,
  'prefijo sin normalizar');
select pg_temp.debe_fallar(
  $q$insert into public.estancia_esperada (unidad_id, servicio_id, cie10_prefijo, dias) values
     ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'S72', 3)$q$,
  'prefijo duplicado en el servicio');

-- Meta de tiempo (reloj de cadera)
do $$
declare
  s uuid := '00000000-0000-0000-0000-0000000000b1';
  m public.metas_tiempo;
begin
  m := app.meta_tiempo_para(s, 'S72.0');
  assert m.nombre = 'Fractura de cadera' and m.horas_amarillo = 24 and m.horas_rojo = 48 and m.activo;
  assert (app.meta_tiempo_para(s, 'S72.01')).nombre = 'Fractura de cadera', 'S72.0x';
  assert (app.meta_tiempo_para(s, 'S72.1')).nombre = 'Fractura de cadera';
  assert (app.meta_tiempo_para(s, 'S72.2')).nombre = 'Fractura de cadera';
  assert (app.meta_tiempo_para(s, 'S72.3')).id is null, 'diáfisis de fémur no corre reloj';
  assert (app.meta_tiempo_para(s, 'S82.5')).id is null, 'S82 no corre reloj';
  assert (app.meta_tiempo_para(s, null)).id is null;
  assert (app.meta_tiempo_para('00000000-0000-0000-0000-0000000000b2', 'S72.0')).id is null, 'otro servicio';
  -- Una sola fuente: el umbral de fábrica ya no manda después de sembrar
  update public.configuracion_servicio
     set umbrales = jsonb_set(jsonb_set(umbrales, '{reloj_cadera_amarillo_h}', '12'),
                              '{reloj_cadera_rojo_h}', '36')
   where servicio_id = s;
  m := app.meta_tiempo_para(s, 'S72.0');
  assert m.horas_amarillo = 24 and m.horas_rojo = 48, 'cambiar el umbral no cambia la meta';
  perform app.sembrar_catalogos_servicio(s);
  m := app.meta_tiempo_para(s, 'S72.0');
  assert m.horas_amarillo = 24 and m.horas_rojo = 48, 'volver a sembrar no pisa la meta';
  -- Editar la meta sí cambia lo que devuelve
  update public.metas_tiempo set horas_amarillo = 18, horas_rojo = 36
   where servicio_id = s and nombre = 'Fractura de cadera';
  m := app.meta_tiempo_para(s, 'S72.1');
  assert m.horas_amarillo = 18 and m.horas_rojo = 36 and m.version = 2, 'la meta editada manda';
  update public.metas_tiempo set activo = false where servicio_id = s;
  assert (app.meta_tiempo_para(s, 'S72.0')).id is null, 'meta apagada';
end $$;

select pg_temp.debe_fallar(
  $q$insert into public.metas_tiempo (unidad_id, servicio_id, nombre, cie10_prefijos, horas_amarillo, horas_rojo)
     values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
             'Al revés', array['S82'], 48, 24)$q$, 'rojo antes que amarillo');
select pg_temp.debe_fallar(
  $q$insert into public.metas_tiempo (unidad_id, servicio_id, nombre, cie10_prefijos, horas_amarillo, horas_rojo)
     values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
             'Vacía', '{}', 24, 48)$q$, 'meta sin diagnósticos');

-- RLS: toda tabla de public lo tiene activo y forzado
do $$
declare faltantes text;
begin
  select string_agg(c.relname, ', ') into faltantes
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r'
     and not (c.relrowsecurity and c.relforcerowsecurity);
  assert faltantes is null, 'Tablas sin RLS forzado: ' || faltantes;
end $$;

-- Sin políticas, authenticated no lee las tablas, pero sí busca diagnósticos por la función
grant select on all tables in schema public to anon, authenticated;
-- Desde 0015 las funciones nuevas nacen sin EXECUTE para PUBLIC (también las de pg_temp):
-- las ayudas de esta prueba se abren a los roles que la prueba suplanta.
grant execute on all functions in schema pg_temp to public;
set local role authenticated;
do $$
begin
  assert (select count(*) from public.cat_diagnosticos) = 0, 'tabla global cerrada sin política';
  assert (select count(*) from public.cat_procedimientos) = 0;
  assert (select count(*) from public.metas_tiempo) = 0;
  assert pg_temp.posicion_dx('fx cadera', 'S72.0', 3) = 1, 'la búsqueda global sí responde';
  assert (select count(*) from app.buscar_procedimientos(
            '00000000-0000-0000-0000-0000000000b1', 'rafi', 5)) = 0, 'procedimientos respetan RLS';
end $$;
reset role;

set local role anon;
select pg_temp.debe_fallar($q$select * from app.buscar_diagnosticos('cadera', 5)$q$, 'anon no busca');
reset role;
set local role authenticated;
select pg_temp.debe_fallar(
  $q$select app.sembrar_catalogos_servicio('00000000-0000-0000-0000-0000000000b2')$q$,
  'authenticated no siembra');
reset role;

rollback;
