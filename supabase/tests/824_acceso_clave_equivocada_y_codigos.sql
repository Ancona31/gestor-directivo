-- Pruebas de 0824 (Acceso: una clave de los PIN equivocada no castiga a nadie; los fallos del código
-- de 4 se cuentan por código durante toda su vida). Dos unidades: A (la que se prueba) y B (la
-- vecina: no ve ni recibe nada de A).
-- G2 · PIN guardado con la versión 101 y una petición que solo trae la 202: 'configuracion' (doce
--   veces), sin fallos, sin pausa, sin apagar, sin avisar a la persona, sin alimentar el tope del
--   hospital; un evento por intento y UN aviso a la jefatura. También desde su propio teléfono. Un
--   PIN de antes de 0815 (versión 1) se compara como siempre.
-- G2 · Códigos: creados con la versión 101 y buscados con la 202: 'configuracion', sin contar ni
--   anular. Con la 101, entra. Un código sin versión cuenta como antes.
-- G3 · 4 fallos hoy y 1 mañana anulan el código (la tarea diaria no reinicia nada). Sin código: la
--   cuenta dura 8 días. Tope diario de la unidad: al llegar a 30, evento y un aviso urgente a la
--   jefatura de A (nada en B).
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
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create or replace function pg_temp.u(n text) returns uuid
language sql as $$ select ('00000000-0000-0000-0000-0000000824' || n)::uuid $$;
create or replace function pg_temp.eq(n text) returns bytea
language sql as $$ select sha256(convert_to('equipo-824-' || n, 'UTF8')) $$;
-- Prehash y huellas como los manda el servidor con la pimienta «a» (versión 101) o «b» (202).
create or replace function pg_temp.hx(pimienta text, persona uuid, pin text) returns text
language sql as $$ select encode(hmac(persona::text || ':' || pin, 'pimienta-824-' || pimienta, 'sha256'), 'hex') $$;
create or replace function pg_temp.h(pimienta text, codigo text) returns bytea
language sql as $$ select hmac('codigo:' || codigo, 'pimienta-824-' || pimienta, 'sha256') $$;
create or replace function pg_temp.hv(pimienta text, codigo text) returns bytea
language sql as $$
  select pg_temp.h(pimienta, codigo) || int2send((case pimienta when 'a' then 101 else 202 end)::smallint)
$$;
create or replace function pg_temp.res(persona uuid, huella bytea, equipo text) returns text
language plpgsql as $$
begin
  return (select r.resultado || coalesce(':' || r.restantes, '')
            from app.revisar_codigo((select codigo from dir where unidad = 'a'), persona, huella,
                                    pg_temp.eq(equipo)) r);
end $$;
create or replace function pg_temp.fallos_pin(persona uuid) returns integer
language sql security definer set search_path = pg_catalog, public as $$
  select coalesce(sum(fallos_desde_ok), 0)::integer from privado.pin_fallos where personal_id = persona
$$;
create or replace function pg_temp.eventos(servicio uuid, tipo text, persona uuid default null) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from public.eventos_acceso e
   where e.servicio_id = servicio and e.tipo = eventos.tipo and (persona is null or e.personal_id = persona)
$$;
create or replace function pg_temp.avisos(servicio uuid, tipo text) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from public.notificaciones n where n.servicio_id = servicio and n.tipo = avisos.tipo
$$;
create or replace function pg_temp.codigo(persona uuid) returns privado.codigos_acceso
language sql security definer set search_path = pg_catalog, public as $$
  select * from privado.codigos_acceso where personal_id = persona order by creado_en desc
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- A (a1/b1): jefa e1 (cuenta f1); residentes c1 (PIN de la «a», 101), c2 (PIN de la «a», con su
--   teléfono d2), c5 (PIN de antes de 0815, versión 1); c3, c4 y c6 sin PIN (para códigos).
-- B (a2/b2): jefe e2 (cuenta f2); residente c8 (PIN de la «a»).
insert into public.unidades (id, nombre) values
  (pg_temp.u('a1'), 'Hospital de prueba A 824'), (pg_temp.u('a2'), 'Hospital de prueba B 824');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Cirugía A', 'cirugia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Cirugía B', 'cirugia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 4, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous) values (pg_temp.u('f1'), false), (pg_temp.u('f2'), false),
  (pg_temp.u('d2'), true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefa Prueba A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Prueba B', pg_temp.u('f2'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Ana Uno'),
  (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Bruno Dos'),
  (pg_temp.u('c3'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Carla Tres'),
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Diego Cuatro'),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Elsa Cinco'),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Fabio Seis'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Ana Vecina');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select p.id, p.unidad_id, p.servicio_id, 'R1' from public.personal p
   where p.tipo = 'residente' and p.servicio_id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into privado.pines (personal_id, hash, version, pimienta_version)
  select x, crypt(pg_temp.hx('a', x, '135792'), gen_salt('bf', 4)), 2, 101
    from unnest(array[pg_temp.u('c1'), pg_temp.u('c2'), pg_temp.u('c8')]) x;
insert into privado.pines (personal_id, hash, version, pimienta_version)
  values (pg_temp.u('c5'), crypt(pg_temp.hx('a', pg_temp.u('c5'), '135792'), gen_salt('bf', 4)), 2, 1);
insert into public.sesiones_dispositivo
  (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, compartida, origen, recordado)
values (pg_temp.u('d2'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c2'), true, false, 'pin', true);
insert into privado.actividad_sesiones (sesion_id, actividad_en, desbloqueada_en) values (pg_temp.u('d2'), now(), now());
-- Códigos (como los guarda la jefatura): c3 con la «a» y su versión; c4 con la «a» sin versión
-- (llamada vieja); c6 con la «a» y su versión.
select app.guardar_codigo(p, 'alta', pg_temp.hv('a', '4829'), pg_temp.u('e1'))
  from public.personal p where p.id = pg_temp.u('c3');
select app.guardar_codigo(p, 'alta', pg_temp.h('a', '5803'), pg_temp.u('e1'))
  from public.personal p where p.id = pg_temp.u('c4');
select app.guardar_codigo(p, 'alta', pg_temp.hv('a', '6157'), pg_temp.u('e1'))
  from public.personal p where p.id = pg_temp.u('c6');
create temp table dir on commit drop as
  select case unidad_id when pg_temp.u('a1') then 'a' else 'b' end as unidad, codigo
    from privado.codigos_hospital where unidad_id in (pg_temp.u('a1'), pg_temp.u('a2')) and revocado_en is null;
grant select on dir to public;
grant execute on all functions in schema pg_temp to public;

do $$
begin
  assert (pg_temp.codigo(pg_temp.u('c3'))).pimienta_version = 101;
  assert (pg_temp.codigo(pg_temp.u('c4'))).pimienta_version is null;
  assert octet_length((pg_temp.codigo(pg_temp.u('c3'))).huella) = 32, 'la huella se guarda sin la versión';
  -- Formas de la huella: 32, 34, 64 o 68; versiones de 2 a 32767 y distintas.
  assert (app.huella_partes(pg_temp.hv('b', '1') || pg_temp.hv('a', '1'))).version_anterior = 101;
  assert pg_temp.error_de(format('select app.huella_partes(%L::bytea)', pg_temp.h('a', '1') || '\x00'::bytea)) = '22023';
  assert pg_temp.error_de(format('select app.huella_partes(%L::bytea)', pg_temp.h('a', '1') || '\x0001'::bytea)) = '22023';
  assert pg_temp.error_de(format('select app.huella_partes(%L::bytea)',
                                 pg_temp.hv('a', '1') || pg_temp.hv('a', '2'))) = '22023', 'la misma versión dos veces';
  assert pg_temp.error_de(format('select app.guardar_codigo(p, %L, %L::bytea, %L) from public.personal p where p.id = %L',
                                 'alta', pg_temp.hv('a', '1') || pg_temp.hv('b', '1'), pg_temp.u('e1'), pg_temp.u('c6'))) = '22023',
    'al crear, una sola huella';
end $$;

-- ── G2 · PIN con una clave que el servidor ya no tiene ─────────────────────────
set local role service_role;
do $$
declare
  r record;
begin
  for i in 1 .. 12 loop
    r := app.entrar_con_pin((select codigo from dir where unidad = 'a'), pg_temp.u('c1'),
                            pg_temp.hx('b', pg_temp.u('c1'), '135792') || ':202', pg_temp.eq('c1-' || i), 'x', null);
    assert r.resultado = 'configuracion' and r.boleto is null, r::text;
  end loop;
  -- PIN de antes de 0815 (versión 1): se compara como siempre (aquí no acierta y cuenta).
  r := app.entrar_con_pin((select codigo from dir where unidad = 'a'), pg_temp.u('c5'),
                          pg_temp.hx('b', pg_temp.u('c5'), '135792') || ':202', pg_temp.eq('c5'), 'x', null);
  assert r.resultado = 'incorrecto', r::text;
  -- Con la clave buena, entra.
  r := app.entrar_con_pin((select codigo from dir where unidad = 'a'), pg_temp.u('c1'),
                          pg_temp.hx('a', pg_temp.u('c1'), '135792') || ':101', pg_temp.eq('c1-ok'), 'x', null);
  assert r.resultado = 'ok', r::text;
  -- La vecina, con su clave, entra por su hospital.
  r := app.entrar_con_pin((select codigo from dir where unidad = 'b'), pg_temp.u('c8'),
                          pg_temp.hx('a', pg_temp.u('c8'), '135792') || ':101', pg_temp.eq('c8'), 'x', null);
  assert r.resultado = 'ok', r::text;
end $$;
reset role;
-- Desde su propio teléfono, igual.
set local role authenticated;
select pg_temp.como(pg_temp.u('d2'));
do $$
declare
  r record;
begin
  for i in 1 .. 6 loop
    select * into r from app.fn_desbloquear_con_pin(pg_temp.hx('b', pg_temp.u('c2'), '135792') || ':202');
    assert r.resultado = 'configuracion', r::text;
  end loop;
end $$;
reset role;
do $$
begin
  assert pg_temp.fallos_pin(pg_temp.u('c1')) = 0 and pg_temp.fallos_pin(pg_temp.u('c2')) = 0, 'sin fallos';
  assert pg_temp.eventos(pg_temp.u('b1'), 'pin_fallido', pg_temp.u('c1')) = 0;
  assert pg_temp.eventos(pg_temp.u('b1'), 'pin_pausado') = 0 and pg_temp.eventos(pg_temp.u('b1'), 'pin_apagado') = 0;
  assert not exists (select from privado.pines k join public.personal p on p.id = k.personal_id
                      where p.unidad_id in (pg_temp.u('a1'), pg_temp.u('a2')) and k.apagado_en is not null),
    'ningún PIN apagado';
  assert pg_temp.eventos(pg_temp.u('b1'), 'pimienta_desconocida', pg_temp.u('c1')) = 12;
  assert pg_temp.eventos(pg_temp.u('b1'), 'pimienta_desconocida', pg_temp.u('c2')) = 6;
  assert not exists (select from public.eventos_acceso where servicio_id = pg_temp.u('b1') and tipo = 'pimienta_desconocida'
                      and detalle ~ '[0-9a-f]{32}'), 'el evento no lleva secretos';
  assert pg_temp.avisos(pg_temp.u('b1'), 'pimienta_desconocida') = 1, 'un aviso a la jefatura por hora';
  assert not exists (select from public.notificaciones where servicio_id = pg_temp.u('b1') and tipo = 'pimienta_desconocida'
                      and destinatario_id is not null), 'a la persona, nada';
  assert pg_temp.avisos(pg_temp.u('b1'), 'pin_apagado') = 0 and pg_temp.avisos(pg_temp.u('b1'), 'pin_bloqueado') = 0;
  -- c5 sí cuenta (versión 1: no se puede distinguir).
  assert pg_temp.fallos_pin(pg_temp.u('c5')) = 1;
  -- B: nada de A.
  assert pg_temp.eventos(pg_temp.u('b2'), 'pimienta_desconocida') = 0
     and pg_temp.avisos(pg_temp.u('b2'), 'pimienta_desconocida') = 0;
end $$;

-- ── G2 · Códigos con una clave que el servidor ya no tiene ─────────────────────
set local role service_role;
do $$
begin
  for i in 1 .. 8 loop
    assert pg_temp.res(pg_temp.u('c3'), pg_temp.hv('b', '4829'), 'c3-' || i) = 'configuracion';
  end loop;
  -- Con la clave anterior detrás (rotación), la encuentra.
  assert pg_temp.res(pg_temp.u('c3'), pg_temp.hv('b', '4829') || pg_temp.hv('a', '4829'), 'c3-rot') = 'ok';
  -- El código sin versión (c4) no se puede distinguir: cuenta como antes.
  assert pg_temp.res(pg_temp.u('c4'), pg_temp.hv('b', '5803'), 'c4-1') = 'incorrecto:4';
end $$;
reset role;
do $$
begin
  assert (pg_temp.codigo(pg_temp.u('c3'))).fallos = 0 and (pg_temp.codigo(pg_temp.u('c3'))).anulado_en is null;
  assert pg_temp.eventos(pg_temp.u('b1'), 'pimienta_desconocida', pg_temp.u('c3')) = 8;
  assert pg_temp.eventos(pg_temp.u('b1'), 'codigo_fallido', pg_temp.u('c3')) = 0;
  assert (pg_temp.codigo(pg_temp.u('c4'))).fallos = 1;
end $$;

-- ── G3 · 4 fallos hoy y 1 mañana anulan ────────────────────────────────────────
set local role service_role;
do $$
begin
  for i in 1 .. 4 loop
    assert pg_temp.res(pg_temp.u('c6'), pg_temp.hv('a', '000' || i), 'c6-' || i) = 'incorrecto:' || (5 - i);
  end loop;
end $$;
reset role;
-- Un día después: el código lleva un día de vida y corre la tarea diaria de A (y la de B).
update privado.codigos_acceso set creado_en = creado_en - interval '1 day', vence_en = vence_en - interval '1 day'
 where personal_id = pg_temp.u('c6');
do $$
begin
  perform app.mantener_accesos_servicio(pg_temp.u('b1'));
  perform app.mantener_accesos_servicio(pg_temp.u('b2'));
  assert (pg_temp.codigo(pg_temp.u('c6'))).fallos = 4, 'la tarea no reinicia la cuenta';
end $$;
set local role service_role;
do $$
begin
  assert pg_temp.res(pg_temp.u('c6'), pg_temp.hv('a', '0005'), 'c6-5') = 'anulado:0';
  -- Ni el bueno sirve ya.
  assert pg_temp.res(pg_temp.u('c6'), pg_temp.hv('a', '6157'), 'c6-6') = 'anulado:0';
end $$;
reset role;
do $$
begin
  assert (pg_temp.codigo(pg_temp.u('c6'))).anulado_motivo = 'fallos';
  assert pg_temp.eventos(pg_temp.u('b1'), 'codigo_anulado_fallos', pg_temp.u('c6')) = 1;
  assert pg_temp.avisos(pg_temp.u('b1'), 'codigo_anulado') = 1;
end $$;
-- Sin código: la cuenta de ayer sigue (4) y el quinto «anula» (misma respuesta).
insert into privado.limites_intentos (clave, ventana, conteo)
values ('codigo_persona:' || pg_temp.u('a1') || ':' || pg_temp.u('99'), now() - interval '1 day', 4);
set local role service_role;
do $$
begin
  assert pg_temp.res(pg_temp.u('99'), pg_temp.hv('a', '0001'), 'nadie') = 'anulado:0';
end $$;
reset role;

-- ── G3 · Tope diario de la unidad ──────────────────────────────────────────────
-- Ya van algunos equivocados hoy en A (c4, c6, «nadie»): se llega a 30 con personas que no existen.
do $$
declare
  v integer := (select conteo from privado.limites_intentos where clave = 'codigo_fallos_unidad:' || pg_temp.u('a1'));
begin
  assert v between 1 and 29, format('equivocados hoy en A: %s', v);
  assert pg_temp.eventos(pg_temp.u('b1'), 'tope_codigos') = 0;
end $$;
create temp table faltan on commit drop as
  select 30 - conteo as n from privado.limites_intentos where clave = 'codigo_fallos_unidad:' || pg_temp.u('a1');
grant select on faltan to public;
set local role service_role;
do $$
begin
  for i in 1 .. (select n from faltan) + 5 loop
    perform pg_temp.res(gen_random_uuid(), pg_temp.hv('a', '0000'), 'tope-' || i);
  end loop;
end $$;
reset role;
do $$
begin
  assert pg_temp.eventos(pg_temp.u('b1'), 'tope_codigos') = 1, 'una vez';
  assert pg_temp.avisos(pg_temp.u('b1'), 'tope_codigos') = 1;
  assert (select severidad::text from public.notificaciones where servicio_id = pg_temp.u('b1') and tipo = 'tope_codigos') = 'urgente';
  assert pg_temp.eventos(pg_temp.u('b2'), 'tope_codigos') = 0 and pg_temp.avisos(pg_temp.u('b2'), 'tope_codigos') = 0;
  assert not exists (select from privado.limites_intentos where clave = 'codigo_fallos_unidad:' || pg_temp.u('a2'));
end $$;

-- ── E (tercera auditoría) · La versión de los códigos de un alta en bloque ─────
-- Dos códigos sin versión creados por la jefa de A (como los deja un alta en bloque) y uno viejo.
select app.guardar_codigo(p, 'pin', pg_temp.h('a', '7777'), pg_temp.u('e1'))
  from public.personal p where p.id = pg_temp.u('c6');
select app.guardar_codigo(p, 'pin', pg_temp.h('a', '8888'), pg_temp.u('e1'))
  from public.personal p where p.id = pg_temp.u('c3');
select app.guardar_codigo(p, 'pin', pg_temp.h('a', '9999'), pg_temp.u('e1'))
  from public.personal p where p.id = pg_temp.u('c4');
update privado.codigos_acceso set creado_en = now() - interval '11 minutes'
 where huella = pg_temp.h('a', '9999');
-- Solo la clave de servicio marca versiones (cuarta auditoría, H): ni la jefatura ni nadie con sesión.
set local role authenticated;
select pg_temp.como(pg_temp.u('f1'));
do $$ begin
  assert pg_temp.error_de(format('select app.version_de_codigos_nuevos(%L, array[%L::bytea], 101::smallint)',
                                 pg_temp.u('a1'), pg_temp.h('a', '7777'))) = '42501';
end $$;
reset role;
set local role service_role;
do $$ begin
  -- 0828: solo los de la unidad que el servidor sacó de la sesión: con la de B, ninguno.
  assert app.version_de_codigos_nuevos(pg_temp.u('a2'), array[pg_temp.h('a', '7777'), pg_temp.h('a', '8888')],
                                       101::smallint) = 0, 'la vecina no marca los de A';
  assert pg_temp.error_de(format('select app.version_de_codigos_nuevos(null, array[%L::bytea], 101::smallint)',
                                 pg_temp.h('a', '7777'))) = '22023', 'sin unidad';
  -- Los recientes, una vez; el viejo no; versión inválida, 22023; una huella que no es de nadie, 0.
  assert app.version_de_codigos_nuevos(pg_temp.u('a1'), array[pg_temp.h('a', '7777'), pg_temp.h('a', '8888'), pg_temp.h('a', '9999')],
                                       101::smallint) = 2;
  assert app.version_de_codigos_nuevos(pg_temp.u('a1'), array[pg_temp.h('a', '7777')], 101::smallint) = 0, 'ya tenía versión';
  assert app.version_de_codigos_nuevos(pg_temp.u('a1'), array[pg_temp.h('z', '1234')], 101::smallint) = 0;
  assert pg_temp.error_de(format('select app.version_de_codigos_nuevos(%L, array[%L::bytea], 1::smallint)',
                                 pg_temp.u('a1'), pg_temp.h('a', '7777'))) = '22023';
end $$;
reset role;
do $$ begin
  assert (pg_temp.codigo(pg_temp.u('c6'))).pimienta_version = 101;
  assert (pg_temp.codigo(pg_temp.u('c3'))).pimienta_version = 101;
  assert (pg_temp.codigo(pg_temp.u('c4'))).pimienta_version is null, 'el de hace 11 min no';
end $$;

rollback;
