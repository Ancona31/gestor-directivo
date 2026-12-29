-- Pruebas de 0605 (q1; Ángel, 6 dic: «tiene que haber varios… ese más bien es un defecto»).
-- Varios pendientes abiertos del mismo tipo por paciente, cada uno el suyo; el mismo envío (misma
-- clave) no duplica; lo que nace por reglas sigue siendo uno; las series no adoptan sueltos ni
-- duplican su vuelta; cerrar y deshacer uno no toca al otro.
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
                                            via public.via_ingreso default 'urgencias') returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => via, p_nss => nss, p_agregado => '1M1980OR', p_diagnostico_texto => 'Fractura de prueba',
    p_cama => cama, p_ingreso_en => now() - interval '1 day',
    p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false,
    p_requiere_protocolo => false) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.p(id uuid) returns public.pendientes
language sql as $$ select * from public.pendientes where id = $1 $$;
create or replace function pg_temp.abiertos(e uuid, t public.tipo_pendiente) returns bigint
language sql as $$ select count(*) from public.pendientes where estancia_id = e and tipo = t and estado = 'abierto' $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000605a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000605a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000605b1', '00000000-0000-0000-0000-0000000605a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000605b2', '00000000-0000-0000-0000-0000000605a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 10, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000000605b%';
insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-0000000605f1', false);
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000605d' || n)::uuid, true from unnest(array[1, 3, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000605e1', '00000000-0000-0000-0000-0000000605a1',
   '00000000-0000-0000-0000-0000000605b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000605f1');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000605c1', '00000000-0000-0000-0000-0000000605a1', '00000000-0000-0000-0000-0000000605b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000605c3', '00000000-0000-0000-0000-0000000605a1', '00000000-0000-0000-0000-0000000605b1', 'medico_base', 'Dra. Base Prueba'),
  ('00000000-0000-0000-0000-0000000605c9', '00000000-0000-0000-0000-0000000605a2', '00000000-0000-0000-0000-0000000605b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000605c%' and p.tipo = 'residente';
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
select p.id, p.unidad_id, p.servicio_id, '9986050' || right(p.id::text, 1), null, null from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000605c%' and p.tipo = 'medico_base';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000605b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000605b2') as b;
select (app.canjear_enlace((select a from tok), ('00000000-0000-0000-0000-0000000605d' || n)::uuid, null, null)).id
  from unnest(array[1, 3]) n;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000605d9', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

-- ── 0. Estructura y privilegios ────────────────────────────────────────────────
do $$
begin
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.pendiente_envios'::regclass);
  assert not has_table_privilege('authenticated', 'public.pendiente_envios', 'INSERT, UPDATE, DELETE');
  assert has_function_privilege('authenticated', 'app.fn_crear_pendiente(uuid, public.tipo_pendiente, text, jsonb, uuid)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_crear_pendiente(uuid, public.tipo_pendiente, text, jsonb, uuid)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.crear_pendiente_manual(uuid, public.tipo_pendiente, text, jsonb, uuid)', 'EXECUTE');
  -- Las firmas viejas ya no existen (la app manda la clave del envío).
  assert to_regprocedure('app.fn_crear_pendiente(uuid, public.tipo_pendiente, text, jsonb)') is null;
  assert to_regprocedure('app.crear_pendiente_manual(uuid, public.tipo_pendiente, text, jsonb)') is null;
  -- La clave del envío es única por servicio.
  assert pg_get_indexdef('public.pendiente_envios_clave'::regclass) like '%(servicio_id, clave_idempotencia)%';
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000605d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000605c9');
select pg_temp.como('00000000-0000-0000-0000-0000000605d3');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000605c3');
select pg_temp.como('00000000-0000-0000-0000-0000000605d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000605c1');

-- ── A. Los 10 tipos de la lista: dos abiertos de cada uno conviven ─────────────
do $$
declare
  -- Operado (0640: la Hb posquirúrgica solo en un operado).
  e uuid := pg_temp.guardar('e', pg_temp.ingresar('Varios', '6050000001', '101', 'posquirurgico'));
  t text;
  datos jsonb;
  uno public.pendientes;
  dos public.pendientes;
begin
  foreach t in array array['otro', 'lab_especial', 'hb_posquirurgica', 'rx_control', 'interconsulta',
                           'transfundir', 'curacion', 'material_osteosintesis', 'otra_unidad', 'donadores'] loop
    datos := '{"escrito": true}'::jsonb
             || case t when 'interconsulta' then '{"servicio": "Medicina interna", "ambito": "dentro"}'::jsonb
                       when 'donadores' then '{"paquetes": 2}'::jsonb else '{}'::jsonb end;
    uno := app.fn_crear_pendiente(e, t::public.tipo_pendiente, 'Primero de ' || t, datos, gen_random_uuid());
    dos := app.fn_crear_pendiente(e, t::public.tipo_pendiente, 'Segundo de ' || t, datos, gen_random_uuid());
    assert uno.id <> dos.id, t;
    assert uno.descripcion = 'Primero de ' || t and dos.descripcion = 'Segundo de ' || t, t;
    assert pg_temp.abiertos(e, t::public.tipo_pendiente) = 2, t;
  end loop;
end $$;

-- ── B. El mismo envío no duplica; otro envío con el mismo texto sí es otro ─────
do $$
declare
  e uuid := pg_temp.guardar('e2', pg_temp.ingresar('Curaciones', '6050000002', '102'));
  c1 uuid := pg_temp.guardar('c1', gen_random_uuid());
  a public.pendientes;
  b public.pendientes;
  r public.pendientes;
begin
  a := app.fn_crear_pendiente(e, 'curacion', 'Curación de herida quirúrgica', '{"escrito": true}', c1);
  -- Doble toque / reintento con la misma clave: el mismo pendiente, sin otro envío.
  r := app.fn_crear_pendiente(e, 'curacion', 'Curación de herida quirúrgica', '{"escrito": true}', c1);
  assert r.id = a.id, 'el reenvío idéntico devuelve el mismo';
  -- Aunque el reintento llegue distinto (la pantalla cambió), la clave manda: lo que ya quedó.
  r := app.fn_crear_pendiente(e, 'curacion', 'Otra cosa', '{"escrito": true}', c1);
  assert r.id = a.id;
  assert pg_temp.abiertos(e, 'curacion') = 1;
  assert (select count(*) from public.pendiente_envios where clave_idempotencia = c1) = 1;
  -- Otro envío (otra apertura del diálogo), aun con el mismo texto: otra curación.
  b := app.fn_crear_pendiente(e, 'curacion', 'Curación de herida quirúrgica', '{"escrito": true}', gen_random_uuid());
  assert b.id <> a.id;
  assert pg_temp.abiertos(e, 'curacion') = 2;
  perform pg_temp.guardar('cur_a', a.id);
  perform pg_temp.guardar('cur_b', b.id);
  -- La clave de un envío no sirve para otro paciente.
  assert pg_temp.error_de(format($q$select app.fn_crear_pendiente(%L, 'curacion', 'X', '{"escrito": true}', %L)$q$,
                                 pg_temp.k('e'), c1)) like '22023:%otro paciente%';
  -- Lo que nace por reglas o de los rápidos de antes (sin escrito) sigue siendo uno por tipo.
  a := app.fn_crear_pendiente(e, 'transfundir');
  r := app.fn_crear_pendiente(e, 'transfundir');
  assert r.id = a.id and pg_temp.abiertos(e, 'transfundir') = 1, 'el de la regla sigue siendo único';
  -- …y no estorba a uno escrito del mismo tipo.
  r := app.fn_crear_pendiente(e, 'transfundir', 'Transfundir 1 paquete globular', '{"escrito": true}', gen_random_uuid());
  assert r.id <> a.id and pg_temp.abiertos(e, 'transfundir') = 2;
  -- Sin clave (llamadas de antes), el mismo texto escrito sigue siendo el mismo (doble toque).
  b := app.fn_crear_pendiente(e, 'transfundir', 'transfundir 1 paquete globular', '{"escrito": true}');
  assert b.id = r.id;
end $$;

-- El médico de base pide con la clave de su toque (sin residente): tampoco duplica.
select pg_temp.como('00000000-0000-0000-0000-0000000605d3');
do $$
declare clave uuid := gen_random_uuid(); r1 jsonb; r2 jsonb;
begin
  r1 := app.fn_pedir_pendiente(pg_temp.k('e2'), 'curacion', 'Curación del pie', null, clave, '{"escrito": true}');
  r2 := app.fn_pedir_pendiente(pg_temp.k('e2'), 'curacion', 'Curación del pie', null, clave, '{"escrito": true}');
  assert r1 ->> 'pendiente_id' = r2 ->> 'pendiente_id', r2::text;
  assert pg_temp.abiertos(pg_temp.k('e2'), 'curacion') = 3;
end $$;

-- El jefe: prioritario con su clave, aunque haya otra curación abierta.
select pg_temp.como('00000000-0000-0000-0000-0000000605f1');
do $$
declare clave uuid := gen_random_uuid(); r1 jsonb; r2 jsonb;
begin
  r1 := app.fn_pendiente_prioritario_crear(pg_temp.k('e2'), 'curacion', 'Curación urgente del muñón', null, null,
                                           clave, '{"escrito": true}');
  r2 := app.fn_pendiente_prioritario_crear(pg_temp.k('e2'), 'curacion', 'Curación urgente del muñón', null, null,
                                           clave, '{"escrito": true}');
  assert r1 ->> 'pendiente_id' = r2 ->> 'pendiente_id', r2::text;
  assert pg_temp.abiertos(pg_temp.k('e2'), 'curacion') = 4;
  assert (select count(*) from public.pendiente_prioridades x
           where x.pendiente_id = (r1 ->> 'pendiente_id')::uuid) = 1;
end $$;

-- ── C. Cerrar y deshacer uno no toca al otro ───────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000605d1');
do $$
declare r jsonb; n public.pendientes;
begin
  perform app.fn_resolver_pendiente(pg_temp.k('cur_a'));
  assert (pg_temp.p(pg_temp.k('cur_a'))).estado = 'resuelto';
  assert (pg_temp.p(pg_temp.k('cur_b'))).estado = 'abierto', 'la otra curación sigue abierta';
  assert pg_temp.abiertos(pg_temp.k('e2'), 'curacion') = 3;
  -- Deshacer reabre la suya (encadenada), no devuelve la otra.
  r := app.fn_deshacer_pendiente(pg_temp.k('cur_a'));
  n := jsonb_populate_record(null::public.pendientes, r -> 'pendiente');
  assert n.anterior_id = pg_temp.k('cur_a') and n.id <> pg_temp.k('cur_b'), r::text;
  assert n.descripcion = 'Curación de herida quirúrgica';
  assert pg_temp.abiertos(pg_temp.k('e2'), 'curacion') = 4;
  -- Repetir el deshacer devuelve el mismo.
  r := app.fn_deshacer_pendiente(pg_temp.k('cur_a'));
  assert (r -> 'pendiente' ->> 'id')::uuid = n.id;
end $$;

-- ── D. Antigüedad: una curación nueva no hereda la de otra curación distinta ────
do $$
declare
  e uuid := pg_temp.guardar('e3', pg_temp.ingresar('Antiguedad', '6050000003', '103'));
  a public.pendientes;
  b public.pendientes;
  c public.pendientes;
begin
  a := app.fn_crear_pendiente(e, 'curacion', 'Curación del codo', '{"escrito": true}', gen_random_uuid());
  perform app.fn_resolver_pendiente(a.id);
  b := app.fn_crear_pendiente(e, 'curacion', 'Curación de la rodilla', '{"escrito": true}', gen_random_uuid());
  assert b.nacio_de is null, 'otra curación no hereda la antigüedad de la del codo';
  -- Pedir de nuevo la MISMA (mismo texto) sí hereda, como siempre.
  c := app.fn_crear_pendiente(e, 'curacion', 'Curación del codo', '{"escrito": true}', gen_random_uuid());
  assert c.nacio_de = a.id, to_jsonb(c)::text;
end $$;

-- ── E. Series: no adoptan sueltos ni duplican su vuelta ────────────────────────
do $$
declare
  e uuid := pg_temp.guardar('e4', pg_temp.ingresar('Serie', '6050000004', '104'));
  suelta public.pendientes;
  r jsonb;
  vuelta uuid;
begin
  suelta := app.fn_crear_pendiente(e, 'curacion', 'Curación de herida', '{"escrito": true}', gen_random_uuid());
  r := app.fn_serie_crear(p_estancia => e, p_tipo => 'curacion', p_descripcion => 'Curación de herida',
                          p_datos => '{"escrito": true}', p_frecuencia => 'diario', p_clave => gen_random_uuid());
  vuelta := (r ->> 'pendiente_id')::uuid;
  assert vuelta <> suelta.id, 'la serie no adopta la curación suelta';
  assert (pg_temp.p(suelta.id)).estado = 'abierto' and (pg_temp.p(vuelta)).datos ? 'serie';
  -- Ponerla al día otra vez no duplica su vuelta abierta.
  perform app.fn_series_al_dia();
  perform app.fn_series_al_dia();
  assert (select count(*) from public.pendiente_serie_vueltas v
           where v.serie_id = (r ->> 'serie_id')::uuid and v.resultado is null) = 1;
  assert pg_temp.abiertos(e, 'curacion') = 2;
  -- Y una curación suelta más, con la serie viva, también se puede.
  suelta := app.fn_crear_pendiente(e, 'curacion', 'Curación de herida', '{"escrito": true}', gen_random_uuid());
  assert pg_temp.abiertos(e, 'curacion') = 3;
end $$;

-- ── La vecina no ve ni toca nada ──────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000605d9');
do $$
declare b uuid; d public.pendientes; d2 public.pendientes;
begin
  assert not exists (select from public.pendientes), 'no ve pendientes de la unidad A';
  assert not exists (select from public.pendiente_envios), 'no ve envíos de la unidad A';
  assert pg_temp.error_de(format($q$select app.fn_crear_pendiente(%L, 'curacion', 'X', '{"escrito": true}', %L)$q$,
                                 pg_temp.k('e2'), gen_random_uuid())) like 'P0002:%';
  -- Con la MISMA clave que usó A: es su propio envío (la clave es por servicio).
  b := pg_temp.ingresar('Vecina', '6050000009', '201');
  d := app.fn_crear_pendiente(b, 'curacion', 'Curación de la vecina', '{"escrito": true}', pg_temp.k('c1'));
  assert d.servicio_id = '00000000-0000-0000-0000-0000000605b2' and d.descripcion = 'Curación de la vecina';
  d2 := app.fn_crear_pendiente(b, 'curacion', 'Otra curación de la vecina', '{"escrito": true}', gen_random_uuid());
  assert d2.id <> d.id;
  assert (select count(*) from public.pendientes) = 2;
  assert (select count(*) from public.pendiente_envios) = 2;
  -- Nada de escribir directo.
  assert pg_temp.error_de($q$insert into public.pendiente_envios (unidad_id, servicio_id, estancia_id, pendiente_id,
                               clave_idempotencia) select unidad_id, servicio_id, estancia_id, id, gen_random_uuid()
                               from public.pendientes limit 1$q$) like '42501:%';
end $$;

-- A sigue intacta después de lo de la vecina.
select pg_temp.como('00000000-0000-0000-0000-0000000605d1');
do $$
begin
  assert (select count(*) from public.pendiente_envios where clave_idempotencia = pg_temp.k('c1')) = 1;
  assert (select count(*) from public.pendientes where servicio_id = '00000000-0000-0000-0000-0000000605b2') = 0;
end $$;

rollback;
