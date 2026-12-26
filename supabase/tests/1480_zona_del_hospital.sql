-- 1480–1484 · La hora de cada hospital, con dos en zonas distintas: A en el centro y B en Tijuana (UTC−8 en invierno,
-- UTC−7 en verano). La zona válida, la carpeta de un archivo, el aviso de alta, los días y el cierre de una incapacidad
-- y la zona que llega con cada tipo de sesión. Instantes fijos, salvo lo que la función toma del reloj.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001480' || n)::uuid $$;
create function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create function pg_temp.error_de(consulta text) returns text
language plpgsql as $$
begin
  execute consulta;
  return null;
exception when others then
  return sqlstate;
end $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave)
  select pg_temp.u('b' || n), pg_temp.u('a' || n), 'Ortopedia ' || n, 'ortopedia' from unnest(array['1', '2']) n;
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables)
  select pg_temp.u('b' || n), pg_temp.u('a' || n), 4 from unnest(array['1', '2']) n;
insert into privado.colegiada_anfitrion (unidad_id, servicio_id)
  select pg_temp.u('a' || n), pg_temp.u('b' || n) from unnest(array['1', '2']) n;
-- Sesiones 3n residente, 6n colegiada, 7n proveedor. Cuentas: jefe fn y moderador 8n.
insert into auth.users (id, is_anonymous)
  select pg_temp.u(l || n), l in ('3', '6', '7') from unnest(array['1', '2']) n, unnest(array['3', '6', '7', '8', 'f']) l;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
select pg_temp.u(v.l || n), pg_temp.u('a' || n), pg_temp.u('b' || n), v.tipo::public.tipo_personal, v.nombre || ' ' || n,
       pg_temp.u(v.cuenta || n)
  from unnest(array['1', '2']) n,
       (values ('c', 'residente', 'Residente Prueba', null), ('e', 'colegiada_medico', 'Colegiada Prueba', null),
               ('0', 'proveedor', 'Proveedor Prueba', null), ('d', 'jefe', 'Jefe Prueba', 'f'),
               ('2', 'medico_base', 'Moderador Prueba', '8')) v (l, tipo, nombre, cuenta);
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select pg_temp.u('c' || n), pg_temp.u('a' || n), pg_temp.u('b' || n), 'R1' from unnest(array['1', '2']) n;
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  select pg_temp.u('2' || n), pg_temp.u('a' || n), pg_temp.u('b' || n), '1480000' || n from unnest(array['1', '2']) n;
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
  select pg_temp.u('e' || n), pg_temp.u('a' || n), pg_temp.u('b' || n), 'colegiada_medico', 'Urología'
    from unnest(array['1', '2']) n;
insert into public.proveedores_miembros (personal_id, unidad_id, servicio_id, empresa_nombre)
  select pg_temp.u('0' || n), pg_temp.u('a' || n), pg_temp.u('b' || n), 'Empresa de Prueba' from unnest(array['1', '2']) n;
insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id)
  select pg_temp.u('a' || n), pg_temp.u('b' || n), pg_temp.u('2' || n), pg_temp.u('b' || n) from unnest(array['1', '2']) n;
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo,
                                         compartida, origen, recordado)
select pg_temp.u(v.s || n), pg_temp.u('b' || n), pg_temp.u('a' || n), v.ambito::public.ambito_acceso,
       pg_temp.u(v.p || n), true, false, 'pin', true
  from unnest(array['1', '2']) n,
       (values ('3', 'personal', 'c'), ('6', 'colegiada', 'e'), ('7', 'proveedor', '0')) v (s, ambito, p);
insert into public.pacientes (id, unidad_id, servicio_id, nombre_completo, nss, agregado)
  select pg_temp.u('9' || n), pg_temp.u('a' || n), pg_temp.u('b' || n), 'Paciente Prueba ' || n, '900000148' || n, '1M2000OR'
    from unnest(array['1', '2']) n;
grant execute on all functions in schema pg_temp to public;

-- ── 1. La zona de una unidad es una de las de México ───────────────────────────────────────────
do $$
declare
  z text;
begin
  assert (select count(*) from pg_timezone_names where app.es_zona_de_mexico(name)) = 12, 'el servidor conoce las 12';
  assert app.es_zona_de_mexico(app.zona_horaria_de_fabrica()), 'la de fábrica es válida';
  foreach z in array array['Marte/Olimpo', 'UTC', 'America/New_York', 'america/tijuana', 'Mexico/General', '', null] loop
    assert not app.es_zona_de_mexico(z), coalesce(z, 'nula');
    assert pg_temp.error_de(format('insert into public.unidades (nombre, zona_horaria) values (''X'', %L)', z))
           in ('23514', '23502'), 'no se guarda ' || coalesce(z, 'nula');
  end loop;
  assert pg_temp.error_de(format('update public.unidades set zona_horaria = ''UTC'' where id = %L', pg_temp.u('a2')))
         = '23514', 'tampoco al cambiarla';
  assert pg_temp.error_de(format('update public.unidades set zona_horaria = zona_horaria, nombre = nombre where id = %L',
                                 pg_temp.u('a2'))) is null, 'guardar la misma zona no es cambiarla';
end $$;

-- ── 2. La carpeta de un archivo: el mes de su hospital ─────────────────────────────────────────
do $$
declare
  n text;
begin
  foreach n in array array['1', '2'] loop
    assert (app.insertar_archivo(pg_temp.u('b' || n), 'otro', 'application/pdf', 10, null, null, null)).ruta
           like format('%s/otro/%s/%%', pg_temp.u('b' || n),
                       to_char(now() at time zone app.zona_horaria_unidad(pg_temp.u('a' || n)), 'YYYY/MM')), n;
  end loop;
end $$;

-- ── 3. El aviso de alta dice la hora de su hospital ────────────────────────────────────────────
create temp table altas (id uuid, servicio_id uuid, cama text, egreso_en timestamptz);
create trigger avisar after insert on altas for each row execute function app.avisar_alta();
-- Medianoche y media del centro: en Tijuana sigue siendo el día anterior. El segundo es de verano.
insert into altas
  select pg_temp.u(v.id || n), pg_temp.u('b' || n), '101', v.t::timestamptz
    from unnest(array['1', '2']) n, (values ('5', '2026-12-01 06:30Z'), ('6', '2026-07-01 06:30Z')) v (id, t);
do $$
declare
  v record;
begin
  for v in select * from (values ('51', '01/12/2026 00:30'), ('52', '30/11/2026 22:30'),
                                 ('61', '01/07/2026 00:30'), ('62', '30/06/2026 23:30')) x (id, dice) loop
    assert (select cuerpo from public.notificaciones where recurso_id = pg_temp.u(v.id))
           = format('Egresó por alta el %s.', v.dice), v.id;
  end loop;
end $$;

-- ── 4. Incapacidades: días y cierre con el calendario de su hospital ───────────────────────────
insert into public.incapacidades (id, unidad_id, servicio_id, paciente_id, tipo, inicio)
  select pg_temp.u('4' || n), pg_temp.u('a' || n), pg_temp.u('b' || n), pg_temp.u('9' || n), 'enfermedad_general', '2026-11-30'
    from unnest(array['1', '2']) n;
-- El mismo instante: 1-dic 00:30 en el centro, 30-nov 22:30 en Tijuana.
update public.incapacidades set cerrada_en = '2026-12-01 06:30Z' where id in (pg_temp.u('41'), pg_temp.u('42'));
set local role authenticated;
select pg_temp.como(pg_temp.u('f1'));
do $$ begin
  assert (select array_agg(id || ':' || dias) from public.v_incapacidades_dias) = array[pg_temp.u('41') || ':2'], 'A: dos días, y solo la suya';
end $$;
select pg_temp.como(pg_temp.u('f2'));
do $$ begin
  assert (select array_agg(id || ':' || dias) from public.v_incapacidades_dias) = array[pg_temp.u('42') || ':1'], 'B: un día, y solo la suya';
end $$;
reset role;
do $$
declare
  cerrar constant text := 'update public.incapacidades set inicio = ''2026-12-01'', cerrada_en = %L where id = %L';
begin
  assert pg_temp.error_de(format(cerrar, '2026-12-01 06:30Z', pg_temp.u('42'))) = '23514', 'B: aún es la víspera';
  assert pg_temp.error_de(format(cerrar, '2026-12-01 08:00Z', pg_temp.u('42'))) is null, 'B: ya es el día en que empieza';
  assert pg_temp.error_de(format(cerrar, '2026-12-01 05:59Z', pg_temp.u('41'))) = '23514', 'A: aún es la víspera';
  assert pg_temp.error_de(format(cerrar, '2026-12-01 06:00Z', pg_temp.u('41'))) is null, 'A: ya es el día en que empieza';
  assert pg_temp.error_de(format('update public.incapacidades set cerrada_en = null where id = %L', pg_temp.u('41')))
         is null, 'abierta, sin revisar';
end $$;

-- ── 5. Cada tipo de sesión trae la zona de su hospital ─────────────────────────────────────────
set local role authenticated;
do $$
declare
  n text;
  z text;
  l text;
  v record;
begin
  foreach n in array array['1', '2'] loop
    z := case n when '1' then 'America/Mexico_City' else 'America/Tijuana' end;
    foreach l in array array['3', '6', '7'] loop
      perform pg_temp.como(pg_temp.u(l || n));
      select * into strict v from app.sesion_con_zona();
      assert v.sesion = app.sesion() and v.zona_horaria = z, 'sesión ' || l || n;
      assert (select zona_horaria from app.fn_estado_sesion(false)) = z, 'estado ' || l || n;
      assert (select c.zona_horaria = z and c.unidad_id = pg_temp.u('a' || n) from app.contexto_acceso() c), 'contexto ' || l || n;
      assert not exists (select from app.jefe_con_zona()), 'un equipo no es la cuenta del jefe';
    end loop;
    perform pg_temp.como(pg_temp.u('f' || n));
    select * into strict v from app.jefe_con_zona();
    assert v.jefe = app.jefe() and v.zona_horaria = z, 'jefe ' || n;
    foreach l in array array['f', '8'] loop
      perform pg_temp.como(pg_temp.u(l || n));
      assert (select zona_horaria from app.contexto_acceso()) = z, 'contexto de la cuenta ' || l || n;
      assert (select zona_horaria from app.fn_estado_cuenta()) = z, 'estado de la cuenta ' || l || n;
      assert not exists (select from app.sesion_con_zona()), 'una cuenta no es un equipo';
    end loop;
  end loop;
  perform pg_temp.como(null);
  assert not exists (select from app.sesion_con_zona()) and not exists (select from app.jefe_con_zona())
     and not exists (select from app.contexto_acceso()), 'sin sesión, nada';
end $$;
reset role;

rollback;
