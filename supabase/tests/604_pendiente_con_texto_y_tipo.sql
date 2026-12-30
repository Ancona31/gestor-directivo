-- Pruebas de 0604 (n1; Ángel, 6 dic): «Agregar pendiente» con un solo camino. Todo tipo de la lista
-- lleva su texto: curación, transfundir, material, Hb posquirúrgica y donadores se escriben como los
-- escritos de 0565 (desde 0605, varios abiertos del mismo tipo: ver 605_*);
-- lo de antes (sin texto) no cambia; el médico de base y las series lo piden igual.
-- Dos unidades: la vecina no ve ni toca nada. Sin hora fija.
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
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
create or replace function pg_temp.ingresar(nombre text, nss text, cama text default null,
                                            via public.via_ingreso default 'urgencias',
                                            detalle text default null) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => via, p_nss => nss, p_agregado => '1M1980OR', p_diagnostico_texto => 'Fractura de prueba',
    p_cama => cama, p_via_ingreso_detalle => detalle, p_ingreso_en => now() - interval '1 day',
    p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false,
    p_requiere_protocolo => false) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.sol(pendiente uuid) returns public.pendiente_solicitudes
language sql as $$
  select * from public.pendiente_solicitudes s where s.pendiente_id = pendiente and s.deshecha_en is null
$$;
create or replace function pg_temp.p(id uuid) returns public.pendientes
language sql as $$ select * from public.pendientes where id = $1 $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000604a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000604a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000604b1', '00000000-0000-0000-0000-0000000604a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000604b2', '00000000-0000-0000-0000-0000000604a2', 'Ortopedia B', 'ortopedia');
-- Dos camas censables en A (sin catálogo de camas: el parámetro manda).
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, case when id = '00000000-0000-0000-0000-0000000604b1' then 2 else 10 end, '{}'
  from public.servicios where id::text like '00000000-0000-0000-0000-0000000604b%';
insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-0000000604f1', false);
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000604d' || n)::uuid, true from unnest(array[1, 3, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000604e1', '00000000-0000-0000-0000-0000000604a1',
   '00000000-0000-0000-0000-0000000604b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000604f1');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000604c1', '00000000-0000-0000-0000-0000000604a1', '00000000-0000-0000-0000-0000000604b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000604c3', '00000000-0000-0000-0000-0000000604a1', '00000000-0000-0000-0000-0000000604b1', 'medico_base', 'Dra. Base Prueba'),
  ('00000000-0000-0000-0000-0000000604c9', '00000000-0000-0000-0000-0000000604a2', '00000000-0000-0000-0000-0000000604b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000604c%' and p.tipo = 'residente';
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
select p.id, p.unidad_id, p.servicio_id, '9986040' || right(p.id::text, 1), null, null from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000604c%' and p.tipo = 'medico_base';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000604b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000604b2') as b;
select (app.canjear_enlace((select a from tok), ('00000000-0000-0000-0000-0000000604d' || n)::uuid, null, null)).id
  from unnest(array[1, 3]) n;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000604d9', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

-- ── 0. Estructura ──────────────────────────────────────────────────────────────
do $$
begin
  assert not has_function_privilege('authenticated', 'app.pendiente_datos_pedido()', 'EXECUTE');
  assert exists (select from pg_trigger where tgname = 'datos_pedido' and tgrelid = 'public.pendientes'::regclass);
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000604d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000604c9');
select pg_temp.como('00000000-0000-0000-0000-0000000604d3');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000604c3');
select pg_temp.como('00000000-0000-0000-0000-0000000604d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000604c1');

-- ── A. Cada tipo de la lista se escribe: su tipo de siempre y su texto como nombre ─
do $$
declare
  -- Operado (0640: la Hb posquirúrgica solo en un operado; aquí, el de urgencia sin registro).
  e uuid := pg_temp.guardar('e', pg_temp.ingresar('Escrito', '6040000001', '101', 'posquirurgico'));
  x public.pendientes;
  otra public.pendientes;
  t text;
begin
  foreach t in array array['curacion', 'transfundir', 'material_osteosintesis', 'hb_posquirurgica'] loop
    x := app.fn_crear_pendiente(e, t::public.tipo_pendiente, 'Lo que pidió el jefe para ' || t, '{"escrito": true}');
    perform pg_temp.guardar(t, x.id);
    assert x.tipo::text = t and x.descripcion = 'Lo que pidió el jefe para ' || t
       and x.datos -> 'escrito' = 'true'::jsonb and x.origen = 'manual', to_jsonb(x)::text;
  end loop;
  -- Donadores: con sus paquetes; sin ellos no.
  x := app.fn_crear_pendiente(e, 'donadores', 'Donadores para la cirugía del lunes',
                              '{"escrito": true, "paquetes": 3, "tipo_sangre": "O+"}');
  perform pg_temp.guardar('donadores', x.id);
  assert x.datos ->> 'paquetes' = '3' and x.datos ->> 'tipo_sangre' = 'O+', x.datos::text;
  assert pg_temp.error_de(format($q$select app.fn_crear_pendiente(%L, 'donadores', 'Más donadores', '{"escrito": true}')$q$, e))
         like '22023:%paquetes%';
  -- Un tipo que no está en la lista no se escribe así.
  assert pg_temp.error_de(format($q$select app.fn_crear_pendiente(%L, 'ecg', 'Electro', '{"escrito": true}')$q$, e))
         like '22023:%no existe%';
  -- Escrito siempre lleva texto.
  assert pg_temp.error_de(format($q$select app.fn_crear_pendiente(%L, 'lab_especial', '   ', '{"escrito": true}')$q$, e))
         like '22023:%Escribe%';

  -- q1 (0605): varios del mismo tipo. Sin clave, el mismo texto (el doble toque de antes) es el
  -- mismo; otro texto es otro pendiente, sin fundirse ni rechazarse.
  otra := app.fn_crear_pendiente(e, 'curacion', 'lo que pidió el jefe para curacion', '{"escrito": true}');
  assert otra.id = pg_temp.k('curacion'), 'el doble toque devuelve el mismo';
  otra := app.fn_crear_pendiente(e, 'curacion', 'Curación de otra herida', '{"escrito": true}');
  assert otra.id <> pg_temp.k('curacion'), 'otra curación es otro pendiente';
  otra := app.fn_crear_pendiente(e, 'hb_posquirurgica', 'Otra Hb', '{"escrito": true}');
  assert otra.id <> pg_temp.k('hb_posquirurgica');
  assert (select count(*) from public.pendientes where estancia_id = e and tipo = 'curacion' and estado = 'abierto') = 2;
  -- Los de texto (laboratorio, imagen…) sí admiten varios.
  x := app.fn_crear_pendiente(e, 'lab_especial', 'PCR de tuberculosis', '{"escrito": true}');
  otra := app.fn_crear_pendiente(e, 'lab_especial', 'Procalcitonina', '{"escrito": true}');
  assert x.id <> otra.id;

  -- Lo de antes, sin texto, funciona igual (otro paciente, para no chocar con lo de arriba).
  e := pg_temp.guardar('e2', pg_temp.ingresar('Antes', '6040000002', '102'));
  x := app.fn_crear_pendiente(e, 'curacion');
  assert x.descripcion is null and x.datos = '{}'::jsonb;
  otra := app.fn_crear_pendiente(e, 'curacion');
  assert otra.id = x.id, 'el rápido de antes sigue siendo idempotente';
  -- Con uno sin texto abierto, uno escrito de ese tipo es otro pendiente (0605).
  otra := app.fn_crear_pendiente(e, 'curacion', 'Curación diaria', '{"escrito": true}');
  assert otra.id <> x.id and otra.descripcion = 'Curación diaria';
  perform pg_temp.guardar('curacion_e2', otra.id);
end $$;

-- ── B. El médico de base lo pide igual (a su nombre) ───────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000604d3');
do $$
declare r jsonb; x public.pendientes;
begin
  r := app.fn_pedir_pendiente(pg_temp.k('e2'), 'transfundir', 'Transfundir 2 paquetes globulares', null, null,
                              '{"escrito": true}');
  x := pg_temp.p((r ->> 'pendiente_id')::uuid);
  assert x.tipo = 'transfundir' and x.descripcion = 'Transfundir 2 paquetes globulares'
     and x.datos -> 'escrito' = 'true'::jsonb and x.datos ? 'solicitado_por', x.datos::text;
end $$;

-- ── C. Una serie escrita no choca con los sueltos del mismo tipo ──────────────
select pg_temp.como('00000000-0000-0000-0000-0000000604d1');
do $$
declare r jsonb; x public.pendientes;
begin
  r := app.fn_serie_crear(p_estancia => pg_temp.k('e2'), p_tipo => 'curacion',
                          p_descripcion => 'Curación de herida con foto',
                          p_datos => '{"escrito": true}', p_frecuencia => 'diario');
  -- 0605: su vuelta es propia; no adopta las curaciones sueltas que ya estaban abiertas.
  x := pg_temp.p((r ->> 'pendiente_id')::uuid);
  assert x.tipo = 'curacion' and x.descripcion = 'Curación de herida con foto' and x.datos ? 'serie', r::text;
  assert x.id <> pg_temp.k('curacion_e2');
  assert (pg_temp.p(pg_temp.k('curacion_e2'))).estado = 'abierto';
end $$;

-- ── La vecina no ve ni toca nada ──────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000604d9');
do $$
declare b uuid; d public.pendientes;
begin
  assert not exists (select from public.pendientes), 'no ve pendientes de la unidad A';
  assert pg_temp.error_de(format($q$select app.fn_crear_pendiente(%L, 'curacion', 'X', '{"escrito": true}')$q$,
                                 pg_temp.k('e'))) like 'P0002:%';
  -- Lo suyo funciona igual y no se cruza con A: su curación escrita no choca con la de A.
  b := pg_temp.ingresar('Vecina', '6040000009', '201');
  d := app.fn_crear_pendiente(b, 'curacion', 'Curación de la vecina', '{"escrito": true}');
  assert d.servicio_id = '00000000-0000-0000-0000-0000000604b2' and d.descripcion = 'Curación de la vecina';
  assert (select count(*) from public.pendientes) = 1;
end $$;

rollback;
