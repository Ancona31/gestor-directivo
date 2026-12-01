-- Pruebas del núcleo organizacional. Cada bloque falla con excepción si algo no cumple.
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

-- Fechas de Mérida y corte de bitácora
do $$
begin
  assert app.fecha_merida('2026-01-24T05:59:00Z') = date '2026-01-23';
  assert app.fecha_bitacora('2026-01-24T12:59:59Z') = date '2026-01-23', 'antes de las 07:00';
  assert app.fecha_bitacora('2026-01-24T13:00:00Z') = date '2026-01-24', 'a las 07:00';
  assert app.fecha_bitacora('2027-01-01T08:00:00Z') = date '2026-12-31', 'cruce de año';
end $$;

insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000000a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000000a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 'Ortopedia', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1');

-- Configuración: defaults de la Parte XI, validación e historial
do $$
declare c public.configuracion_servicio;
begin
  select * into c from public.configuracion_servicio where servicio_id = '00000000-0000-0000-0000-0000000000b1';
  assert (c.umbrales ->> 'hb_minima_cirugia')::numeric = 10;
  assert (c.umbrales ->> 'reloj_cadera_rojo_h')::numeric = 48;
  assert (c.quirofano ->> 'tiempo_muerto_min')::int = 45;
  assert (c.banderas ->> 'proyecciones')::boolean = false, 'proyecciones apagadas de fábrica';
  assert (select count(*) from public.configuracion_historial where servicio_id = '00000000-0000-0000-0000-0000000000b1') = 1, 'versión inicial en historial';

  update public.configuracion_servicio
     set umbrales = jsonb_set(umbrales, '{hb_minima_cirugia}', '9') where servicio_id = '00000000-0000-0000-0000-0000000000b1';
  select * into c from public.configuracion_servicio where servicio_id = '00000000-0000-0000-0000-0000000000b1';
  assert c.version = 2, 'la versión sube sola';
  assert (select count(*) from public.configuracion_historial where servicio_id = '00000000-0000-0000-0000-0000000000b1') = 2;
  assert (select count(*) from public.configuracion_historial where servicio_id = '00000000-0000-0000-0000-0000000000b1' and vigente_hasta is null) = 1,
    'solo una versión vigente';
  assert (select (contenido -> 'umbrales' ->> 'hb_minima_cirugia')::numeric
            from public.configuracion_historial where servicio_id = '00000000-0000-0000-0000-0000000000b1' and version = 1) = 10,
    'el historial conserva el valor anterior';
end $$;

select pg_temp.debe_fallar(
  $q$update public.configuracion_servicio set umbrales = umbrales - 'hb_minima_cirugia'$q$,
  'umbral faltante');
select pg_temp.debe_fallar(
  $q$update public.configuracion_servicio set umbrales = jsonb_set(umbrales, '{hb_minima_cirugia}', '"diez"')$q$,
  'umbral con tipo incorrecto');
select pg_temp.debe_fallar(
  $q$update public.configuracion_servicio set umbrales = jsonb_set(umbrales, '{tp_maximo_seg}', '-1')$q$,
  'umbral negativo');
select pg_temp.debe_fallar(
  $q$delete from public.configuracion_historial$q$, 'historial inmutable');
select pg_temp.debe_fallar(
  $q$insert into public.configuracion_servicio (servicio_id, unidad_id) values
     ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a2')$q$,
  'unidad que no corresponde al servicio');

-- Personal
insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'medico_base', 'Dr. Prueba Uno');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
  select p.id, p.unidad_id, p.servicio_id, '99000001', null, null from public.personal p
   where p.servicio_id = '00000000-0000-0000-0000-0000000000b1' and p.nombre_completo = 'Dr. Prueba Uno';
insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'residente', 'Dra. Residente Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
  select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
   where p.servicio_id = '00000000-0000-0000-0000-0000000000b1' and p.nombre_completo = 'Dra. Residente Prueba';

-- Lo propio de cada tipo vive en su tabla (0171): matrícula única en la unidad, obligatoria
-- para el médico de base, y el grado solo en residentes.
select pg_temp.debe_fallar(
  $q$with p as (insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo) values
     ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
      'medico_base', 'Dr. Duplicado') returning id, unidad_id, servicio_id)
     insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
     select id, unidad_id, servicio_id, '99000001' from p$q$, 'matrícula duplicada en la unidad');
select pg_temp.debe_fallar(
  $q$with p as (insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo) values
     ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
      'medico_base', 'Dr. Sin Matrícula') returning id, unidad_id, servicio_id)
     insert into public.medicos_base (personal_id, unidad_id, servicio_id)
     select id, unidad_id, servicio_id from p$q$, 'médico de base sin matrícula');
select pg_temp.debe_fallar(
  $q$with p as (insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo) values
     ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
      'medico_base', 'Dr. Con Grado') returning id, unidad_id, servicio_id)
     insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
     select id, unidad_id, servicio_id, 'R1' from p$q$, 'grado en quien no es residente');
select pg_temp.debe_fallar(
  $q$insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo) values
     ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000b1',
      'residente', 'Dr. Otra Unidad')$q$, 'unidad que no corresponde al servicio');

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

-- Sin políticas, los roles de la API no ven nada
grant select on all tables in schema public to anon, authenticated;
-- Desde 0015 las funciones nuevas nacen sin EXECUTE para PUBLIC (también las de pg_temp):
-- las ayudas de esta prueba se abren a los roles que la prueba suplanta.
grant execute on all functions in schema pg_temp to public;
set local role authenticated;
do $$
begin
  assert (select count(*) from public.personal) = 0, 'authenticated no debe ver personal';
  assert (select count(*) from public.unidades) = 0, 'authenticated no debe ver unidades';
end $$;
reset role;

rollback;
