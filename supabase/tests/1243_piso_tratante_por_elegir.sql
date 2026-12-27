-- Pruebas de 1243 (Piso): médico tratante por elegir.
--  1. Ingreso de consulta externa con la marca de ESE ingreso (app.ingreso_sin_tratante): tratante
--     vacío. La marca no alcanza a otro ingreso, a otra vía, a un tratante indicado ni a la vecina.
--  2. Con el tratante vacío, el residente lo elige y queda a su nombre en la bitácora, sin mover el
--     rol; un médico no válido no pasa.
--  3. Ya puesto: ni él ni otro residente lo cambian; el jefe y su suplente sí.
--  4. Egresado, quirófano, proveedor, sin nombre y sin sesión: rechazo, y sigue vacío.
--  5. Dos unidades: la vecina (residente y jefe) no ve ni toca. Datos ficticios.
-- Dos a la vez, con conexiones reales: concurrencia_censo.sh, inciso e.
begin;
\ir lib/computadora_del_piso.sql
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
create or replace function pg_temp.u(t text) returns uuid language sql immutable as $$
  select ('00000000-0000-0000-0000-000001243' || t)::uuid $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true),
         set_config('request.jwt.claims', '', true) $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────
-- A (aa1): jefe c00 (cuenta f00), médicos de base c01, c02 (suplente, cuenta f02) y c03 (inactivo),
-- residentes c04 y c05, proveedor c06. B (aa2): jefe c10 (f10), médico de base c11, residente c14.
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('aa1'), 'Hospital de prueba 1243 A', 'America/Mexico_City'),
  (pg_temp.u('aa2'), 'Hospital de prueba 1243 B', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('bb1'), pg_temp.u('aa1'), 'Ortopedia 1243 A', 'ortopedia'),
  (pg_temp.u('bb2'), pg_temp.u('aa2'), 'Ortopedia 1243 B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 40, '{}' from public.servicios where id in (pg_temp.u('bb1'), pg_temp.u('bb2'));
insert into auth.users (id, is_anonymous)
select pg_temp.u(t), t like 'd%'
  from unnest(array['f00', 'f02', 'f10', 'd01', 'd04', 'd05', 'd06', 'd07', 'd08', 'd11', 'd14']) t;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, activo, auth_user_id) values
  (pg_temp.u('c00'), pg_temp.u('aa1'), pg_temp.u('bb1'), 'jefe', 'Jefe Prueba 1243 A', true, pg_temp.u('f00')),
  (pg_temp.u('c01'), pg_temp.u('aa1'), pg_temp.u('bb1'), 'medico_base', 'Dr. Prueba 1243 Uno', true, null),
  (pg_temp.u('c02'), pg_temp.u('aa1'), pg_temp.u('bb1'), 'medico_base', 'Dr. Prueba 1243 Dos', true, pg_temp.u('f02')),
  (pg_temp.u('c03'), pg_temp.u('aa1'), pg_temp.u('bb1'), 'medico_base', 'Dr. Prueba 1243 Inactivo', false, null),
  (pg_temp.u('c04'), pg_temp.u('aa1'), pg_temp.u('bb1'), 'residente', 'Res Prueba 1243 Uno', true, null),
  (pg_temp.u('c05'), pg_temp.u('aa1'), pg_temp.u('bb1'), 'residente', 'Res Prueba 1243 Dos', true, null),
  (pg_temp.u('c06'), pg_temp.u('aa1'), pg_temp.u('bb1'), 'proveedor', 'Proveedor Prueba 1243', true, null),
  (pg_temp.u('c10'), pg_temp.u('aa2'), pg_temp.u('bb2'), 'jefe', 'Jefe Prueba 1243 B', true, pg_temp.u('f10')),
  (pg_temp.u('c11'), pg_temp.u('aa2'), pg_temp.u('bb2'), 'medico_base', 'Dr. Prueba 1243 Vecino', true, null),
  (pg_temp.u('c14'), pg_temp.u('aa2'), pg_temp.u('bb2'), 'residente', 'Res Prueba 1243 Vecino', true, null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
select id, unidad_id, servicio_id, '1243000' || right(id::text, 2) from public.personal
 where id in (pg_temp.u('c01'), pg_temp.u('c02'), pg_temp.u('c03'), pg_temp.u('c11'));
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select id, unidad_id, servicio_id, null, 'R2' from public.personal
 where id in (pg_temp.u('c04'), pg_temp.u('c05'), pg_temp.u('c14'));
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo,
                                         compartida, origen, recordado)
select pg_temp.u('d' || right(p.id::text, 2)), p.servicio_id, p.unidad_id,
       case p.tipo when 'proveedor' then 'proveedor' else 'personal' end::public.ambito_acceso, p.id, true, false, 'pin', true
  from public.personal p
 where p.id in (pg_temp.u('c01'), pg_temp.u('c04'), pg_temp.u('c05'), pg_temp.u('c06'), pg_temp.u('c11'), pg_temp.u('c14'));
-- d07: enlace de solo lectura de quirófano. d08: enlace de grupo sin nombre elegido.
create temp table tok as select pg_temp.enlace_sin_persona(pg_temp.u('bb1'), 'quirofano') as q,
                                app.crear_enlace_piso(pg_temp.u('bb1')) as p;
select (pg_temp.abrir_sin_persona((select q from tok), pg_temp.u('d07'), null, null)).id;
select (app.canjear_enlace((select p from tok), pg_temp.u('d08'), null, null)).id;

create or replace function pg_temp.ingresar(clave uuid, nss text, via public.via_ingreso default 'consulta_externa',
                                            medico uuid default null) returns jsonb
language sql as $$
  select app.fn_ingresar_paciente(clave, 'Paciente de Prueba 1243', via, nss, '1M1985OR', 'S52.3',
    'Fractura en tres partes', p_medico_tratante_id => medico, p_lado => 'derecho', p_requiere_protocolo => false) $$;
-- Ingreso con la marca puesta, como lo hace Quirófano. Devuelve la estancia.
create or replace function pg_temp.sin_tratante(nss text) returns uuid
language plpgsql as $$
declare
  k uuid := gen_random_uuid();
  r jsonb;
begin
  perform set_config('app.ingreso_sin_tratante', k::text, true);
  r := pg_temp.ingresar(k, nss);
  perform set_config('app.ingreso_sin_tratante', '', true);
  assert r ->> 'resultado' = 'creada' and r -> 'medico_tratante_id' = 'null', r::text;
  return (r ->> 'estancia_id')::uuid;
end $$;
create or replace function pg_temp.tratante(estancia uuid) returns uuid
language sql security definer as $$ select medico_tratante_id from public.estancias where id = estancia $$;
create or replace function pg_temp.elegir(estancia uuid, medico uuid) returns text
language sql as $$ select format('select app.fn_reasignar_medico_tratante(%L, %L)', estancia, medico) $$;
create or replace function pg_temp.rol() returns text
language sql security definer as $$
  select coalesce(string_agg(r::text, '|' order by servicio_id), '') from public.rol_tratante r
   where servicio_id in (pg_temp.u('bb1'), pg_temp.u('bb2')) $$;
-- Quién hizo el último cambio de tratante, según la bitácora: persona y sesión.
create or replace function pg_temp.quien(estancia uuid) returns uuid[]
language sql security definer as $$
  select array[c.personal_declarado_id, c.sesion_id] from auditoria.cambios c
   where c.tabla like '%estancias' and c.registro_id = estancia and 'medico_tratante_id' = any (c.campos)
   order by c.id desc limit 1 $$;
create temp table ids (clave text primary key, id uuid);
grant all on ids to authenticated;
grant execute on all functions in schema pg_temp to public;
set local role authenticated;

-- ── 1. Ingreso con el tratante por elegir ──────────────────────────────────────────────
do $$
declare
  k uuid := gen_random_uuid();
  r jsonb;
begin
  perform pg_temp.como(pg_temp.u('d01'));
  -- Sin marca, como antes: quien ingresa.
  assert (pg_temp.ingresar(gen_random_uuid(), '1243000001') ->> 'medico_tratante_id')::uuid = pg_temp.u('c01');
  -- Con la marca de este ingreso: vacío; y el reintento con la misma clave regresa el mismo.
  perform set_config('app.ingreso_sin_tratante', k::text, true);
  r := pg_temp.ingresar(k, '1243000002');
  assert r ->> 'resultado' = 'creada' and r -> 'medico_tratante_id' = 'null', r::text;
  insert into ids values ('a', (r ->> 'estancia_id')::uuid);
  r := pg_temp.ingresar(k, '1243000002');
  assert r ->> 'resultado' = 'repetida' and r -> 'medico_tratante_id' = 'null', r::text;
  -- La misma marca no alcanza a otro ingreso, ni quita al tratante indicado, ni a otra vía.
  assert (pg_temp.ingresar(gen_random_uuid(), '1243000003') ->> 'medico_tratante_id')::uuid = pg_temp.u('c01');
  k := gen_random_uuid();
  perform set_config('app.ingreso_sin_tratante', k::text, true);
  assert (pg_temp.ingresar(k, '1243000004', 'consulta_externa', pg_temp.u('c02')) ->> 'medico_tratante_id')::uuid
         = pg_temp.u('c02');
  k := gen_random_uuid();
  perform set_config('app.ingreso_sin_tratante', k::text, true);
  assert (pg_temp.ingresar(k, '1243000005', 'urgencias') ->> 'medico_tratante_id')::uuid = pg_temp.u('c01');
  -- La vecina, con la marca de A puesta: como siempre; y no ve los de A.
  perform pg_temp.como(pg_temp.u('d11'));
  assert (pg_temp.ingresar(gen_random_uuid(), '1243000006') ->> 'medico_tratante_id')::uuid = pg_temp.u('c11');
  assert (select count(*) from public.estancias) = 1;
  -- Marca borrada: nada queda para lo siguiente.
  perform set_config('app.ingreso_sin_tratante', '', true);
  assert (pg_temp.ingresar(gen_random_uuid(), '1243000007') ->> 'medico_tratante_id')::uuid = pg_temp.u('c11');
  -- Otros dos por elegir en A, para los rechazos.
  perform pg_temp.como(pg_temp.u('d01'));
  insert into ids values ('b', pg_temp.sin_tratante('1243000008')), ('egresada', pg_temp.sin_tratante('1243000009'));
end $$;

reset role;
update public.estancias set egreso_en = now(), egreso_tipo = 'alta' where id = (select id from ids where clave = 'egresada');
set local role authenticated;

-- ── 2 y 3. Elegir y cambiar ────────────────────────────────────────────────────────────
do $$
declare
  a uuid := (select id from ids where clave = 'a');
  rol text := pg_temp.rol();
  e public.estancias;
  t text;
  m text;
begin
  perform pg_temp.como(pg_temp.u('d04'));
  -- No válidos: el jefe, uno inactivo, un residente, el de la vecina y nadie.
  foreach m in array array['c00', 'c03', 'c04', 'c11', null] loop
    t := pg_temp.error_de(pg_temp.elegir(a, pg_temp.u(m)));
    assert t = '22023: El médico tratante debe ser médico de base activo del servicio', coalesce(m, 'nadie') || ': ' || t;
  end loop;
  assert pg_temp.tratante(a) is null, 'sigue por elegir';
  -- El residente elige: queda, a su nombre.
  e := app.fn_reasignar_medico_tratante(a, pg_temp.u('c01'));
  assert e.medico_tratante_id = pg_temp.u('c01') and pg_temp.tratante(a) = pg_temp.u('c01'), 'queda el elegido';
  assert pg_temp.quien(a) = array[pg_temp.u('c04'), pg_temp.u('d04')], 'a su nombre: ' || pg_temp.quien(a)::text;
  -- Ya puesto: ni él, ni otro residente, ni un médico de base; tampoco con el mismo.
  foreach m in array array['d04', 'd05', 'd01'] loop
    perform pg_temp.como(pg_temp.u(m));
    t := pg_temp.error_de(pg_temp.elegir(a, pg_temp.u('c02')));
    assert t = 'P0001: Ya tiene médico tratante: solo el jefe puede cambiarlo', m || ': ' || t;
  end loop;
  t := pg_temp.error_de(pg_temp.elegir(a, pg_temp.u('c01')));
  assert t like 'P0001:%', t;
  assert pg_temp.tratante(a) = pg_temp.u('c01'), 'sin cambio';
  -- El jefe cambia uno puesto.
  perform pg_temp.como(pg_temp.u('f00'));
  perform app.fn_reasignar_medico_tratante(a, pg_temp.u('c02'));
  assert pg_temp.tratante(a) = pg_temp.u('c02'), 'el jefe sí lo cambia';
  assert pg_temp.rol() = rol, 'el rol no se mueve';
end $$;
-- El suplente en su periodo, igual que el jefe; antes de serlo, no.
select pg_temp.como(pg_temp.u('f02'));
do $$
begin
  assert pg_temp.error_de(pg_temp.elegir((select id from ids where clave = 'a'), pg_temp.u('c01'))) like '42501:%';
end $$;
reset role;
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta)
select pg_temp.u('aa1'), pg_temp.u('bb1'), pg_temp.u('c02'), d, d + 1
  from app.fecha_local(now(), 'America/Mexico_City') d;
set local role authenticated;
do $$
declare
  a uuid := (select id from ids where clave = 'a');
begin
  perform app.fn_reasignar_medico_tratante(a, pg_temp.u('c01'));
  assert pg_temp.tratante(a) = pg_temp.u('c01'), 'el suplente sí lo cambia';
end $$;

-- ── 4 y 5. Quien no puede, y la vecina ─────────────────────────────────────────────────
do $$
declare
  b uuid := (select id from ids where clave = 'b');
  x uuid := (select id from ids where clave = 'egresada');
  t text;
  m text;
begin
  -- Egresada: ni el residente ni el jefe.
  foreach m in array array['d04', 'f00'] loop
    perform pg_temp.como(pg_temp.u(m));
    t := pg_temp.error_de(pg_temp.elegir(x, pg_temp.u('c01')));
    assert t = 'P0002: Estancia activa no encontrada', m || ': ' || t;
  end loop;
  -- Proveedor y quirófano (solo lectura), sin nombre elegido y sin sesión.
  foreach m in array array['d06', 'd07', 'd08', null] loop
    perform pg_temp.como(pg_temp.u(m));
    t := pg_temp.error_de(pg_temp.elegir(b, pg_temp.u('c01')));
    assert t = case when m = 'd08' then '42501: Elige tu nombre antes de capturar: lo que guardes queda a tu nombre'
                    else '42501: Sin sesión con permiso de captura' end, coalesce(m, 'sin sesión') || ': ' || t;
  end loop;
  assert (select count(*) from public.estancias) = 0, 'sin sesión no ve ninguna';
  -- La vecina: no la ve ni la toca, con su médico ni con el de A.
  foreach m in array array['d14', 'f10'] loop
    perform pg_temp.como(pg_temp.u(m));
    assert not exists (select from public.estancias where id in (b, x)), m || ' no la ve';
    t := pg_temp.error_de(pg_temp.elegir(b, pg_temp.u('c11')));
    assert t = 'P0002: Estancia activa no encontrada', m || ': ' || t;
    t := pg_temp.error_de(pg_temp.elegir(b, pg_temp.u('c01')));
    assert t like '22023:%', m || ': ' || t;
  end loop;
  assert pg_temp.tratante(b) is null and pg_temp.tratante(x) is null, 'siguen por elegir';
end $$;
reset role;
rollback;
