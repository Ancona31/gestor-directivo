-- Pruebas de 0575: pendientes de hoy. Privilegios; solo lo pedido a mano; el día de guardia de la
-- unidad (corte de las 07:00 en su zona: 06:55 es de ayer, 07:02 de hoy, 23:55 y 00:05 del mismo
-- día); lo hecho se queda con quién y cuándo y su nota; lo anulado y lo que ya no aplica se
-- distinguen; «Deshacer» deja vigente el renglón reabierto (sin duplicar el pedido); el primer
-- tiempo de una solicitud; «Quedó de ayer» solo con lo abierto; la unidad vecina (en otra zona) no
-- ve nada. Independiente de la hora real: los instantes se fijan en la zona de cada unidad.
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
create or replace function pg_temp.ingresar(nombre text, nss text, cama text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1990OR', p_cama => cama,
    p_requiere_protocolo => false,
    p_diagnostico_texto => 'Fractura de prueba') ->> 'estancia_id')::uuid
$$;
-- Instante de una hora de pared en la zona de la unidad A (Mérida) o B (Ciudad de México).
create or replace function pg_temp.en_a(pared text) returns timestamptz
language sql as $$ select pared::timestamp at time zone 'America/Merida' $$;
-- Mueve un pendiente (y su nacimiento) a otro instante, solo en la prueba y sin disparadores.
create or replace function pg_temp.mover(p uuid, en timestamptz) returns void
language sql as $$
  update public.pendientes set creado_en = en, nacio_en = en, proceso_desde = en where id = p
$$;
-- Los pedidos de una lectura, por id del pedido.
create or replace function pg_temp.pedido(r jsonb, p uuid) returns jsonb
language sql as $$ select x from jsonb_array_elements(r -> 'pedidos') x where x ->> 'pedido_id' = p::text $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- Unidad A (…a1/b1, Mérida): jefe (e1, auth f1), Res Uno (c1/d1), Res Dos (c2/d2), Dra. Base (c3/d3).
-- Unidad B (…a2/b2, Ciudad de México): jefe vecino (e2, auth f2) y Res Vecino (c9/d9).
insert into public.unidades (id, nombre, zona_horaria) values
  ('00000000-0000-0000-0000-0000000575a1', 'Hospital de prueba A', 'America/Merida'),
  ('00000000-0000-0000-0000-0000000575a2', 'Hospital de prueba B', 'America/Mexico_City');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000575b1', '00000000-0000-0000-0000-0000000575a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000575b2', '00000000-0000-0000-0000-0000000575a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 10, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000000575b%';
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000575f1', false), ('00000000-0000-0000-0000-0000000575f2', false);
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000575d' || n)::uuid, true from unnest(array[1, 2, 3, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000575e1', '00000000-0000-0000-0000-0000000575a1',
   '00000000-0000-0000-0000-0000000575b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000575f1'),
  ('00000000-0000-0000-0000-0000000575e2', '00000000-0000-0000-0000-0000000575a2',
   '00000000-0000-0000-0000-0000000575b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000575f2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000575c1', '00000000-0000-0000-0000-0000000575a1', '00000000-0000-0000-0000-0000000575b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000575c2', '00000000-0000-0000-0000-0000000575a1', '00000000-0000-0000-0000-0000000575b1', 'residente', 'Res Dos Prueba'),
  ('00000000-0000-0000-0000-0000000575c3', '00000000-0000-0000-0000-0000000575a1', '00000000-0000-0000-0000-0000000575b1', 'medico_base', 'Dra. Base Prueba'),
  ('00000000-0000-0000-0000-0000000575c9', '00000000-0000-0000-0000-0000000575a2', '00000000-0000-0000-0000-0000000575b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000575c%' and p.tipo = 'residente';
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
select p.id, p.unidad_id, p.servicio_id, '9985750' || right(p.id::text, 1), null, null from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000575c%' and p.tipo = 'medico_base';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000575b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000575b2') as b;
select (app.canjear_enlace((select a from tok), ('00000000-0000-0000-0000-0000000575d' || n)::uuid, null, null)).id
  from unnest(array[1, 2, 3]) n;
select (app.canjear_enlace((select b from tok), ('00000000-0000-0000-0000-0000000575d' || n)::uuid, null, null)).id
  from unnest(array[9]) n;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

-- ── 0. Privilegios ─────────────────────────────────────────────────────────────
do $$
begin
  assert has_function_privilege('authenticated', 'app.pendientes_de_hoy()', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.pendientes_de_hoy()', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.pendientes_de_hoy_en(timestamptz)', 'EXECUTE'),
    'nadie de la app elige qué hora es';
  assert not has_function_privilege('anon', 'app.pendientes_de_hoy_en(timestamptz)', 'EXECUTE');
  assert exists (select from pg_indexes where indexname = 'pendientes_pedidos_a_mano');
  assert exists (select from pg_indexes where indexname = 'pendientes_anterior');
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000575d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000575c9');
select pg_temp.como('00000000-0000-0000-0000-0000000575d3');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000575c3');
select pg_temp.como('00000000-0000-0000-0000-0000000575d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000575c2');
select pg_temp.como('00000000-0000-0000-0000-0000000575d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000575c1');

-- ── 1. Res Uno ingresa dos pacientes y pide cosas; Res Dos cumple algunas ──────
do $$
begin
  perform pg_temp.guardar('a', pg_temp.ingresar('Hoy A', '5750000001', '301'));
  perform pg_temp.guardar('b', pg_temp.ingresar('Hoy B', '5750000002', '302'));
  perform pg_temp.guardar('p1', (app.fn_crear_pendiente(pg_temp.k('a'), 'curacion')).id);
  perform pg_temp.guardar('p2', (app.fn_crear_pendiente(pg_temp.k('a'), 'otro', 'Hablar con la familia')).id);
  perform pg_temp.guardar('p3', (app.fn_crear_pendiente(pg_temp.k('b'), 'rx_torax')).id);
  perform pg_temp.guardar('p4', (app.fn_crear_pendiente(pg_temp.k('b'), 'otro', 'Pedido repetido', '{"escrito": true}')).id);
  perform pg_temp.guardar('p5', (app.fn_crear_pendiente(pg_temp.k('b'), 'ecg')).id);
  perform pg_temp.guardar('p6', (app.fn_crear_pendiente(pg_temp.k('a'), 'interconsulta', 'Medicina interna')).id);
  perform pg_temp.guardar('p7', (app.fn_crear_pendiente(pg_temp.k('a'), 'otro', 'Llamar a trabajo social')).id);
  perform pg_temp.guardar('p8', (app.fn_crear_pendiente(pg_temp.k('b'), 'otro', 'Muy viejo')).id);
  perform pg_temp.guardar('p9', (app.fn_crear_pendiente(pg_temp.k('b'), 'otro', 'Ya no hace falta')).id);
  -- Primer tiempo de la tele de tórax: entregada sin hoja de Argus.
  perform app.fn_pendiente_solicitar(pg_temp.k('p3'));
  -- Lo anulado por error y lo que ya no aplica.
  perform app.fn_anular_pendiente(pg_temp.k('p4'), 'repetido');
  perform app.fn_decidir_pendiente(pg_temp.k('p9'), 'no_aplica', 'Se resolvió en consulta');
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000575d2');
do $$
begin
  perform app.fn_decidir_pendiente(pg_temp.k('p2'), 'hecho', 'Se habló con la hija');
  perform app.fn_decidir_pendiente(pg_temp.k('p7'), 'hecho', 'Ya se llamó');
  -- La curación: hecha y deshecha (queda abierta en un renglón encadenado).
  perform app.fn_decidir_pendiente(pg_temp.k('p1'), 'hecho');
  perform pg_temp.guardar('p1b', ((app.fn_deshacer_pendiente(pg_temp.k('p1'))) -> 'pendiente' ->> 'id')::uuid);
end $$;
-- El jefe pide algo (también cuenta como pedido; la etiqueta es «del jefe»).
select pg_temp.como('00000000-0000-0000-0000-0000000575f1');
do $$
begin
  perform pg_temp.guardar('p10', (app.fn_crear_pendiente(pg_temp.k('b'), 'otro', 'Revisar herida conmigo')).id);
end $$;

-- Las horas del día (de pared, en Mérida), fijas: día de guardia D = 4 dic.
reset role;
set local session_replication_role = replica;
select pg_temp.mover(pg_temp.k('p1'), pg_temp.en_a('2026-12-04 07:02'));  -- hoy (07:02: ya es la guardia)
select pg_temp.mover(pg_temp.k('p2'), pg_temp.en_a('2026-12-04 08:10'));  -- hoy, hecho
select pg_temp.mover(pg_temp.k('p3'), pg_temp.en_a('2026-12-04 08:20'));  -- hoy, en «recabar»
select pg_temp.mover(pg_temp.k('p4'), pg_temp.en_a('2026-12-04 08:30'));  -- hoy, anulado
select pg_temp.mover(pg_temp.k('p9'), pg_temp.en_a('2026-12-04 08:40'));  -- hoy, ya no aplica
select pg_temp.mover(pg_temp.k('p10'), pg_temp.en_a('2026-12-04 23:55')); -- hoy (23:55)
select pg_temp.mover(pg_temp.k('p5'), pg_temp.en_a('2026-12-04 06:55'));  -- ayer (antes del corte)
select pg_temp.mover(pg_temp.k('p6'), pg_temp.en_a('2026-12-03 23:55'));  -- ayer
select pg_temp.mover(pg_temp.k('p7'), pg_temp.en_a('2026-12-03 10:00'));  -- ayer, hecho: no sale
select pg_temp.mover(pg_temp.k('p8'), pg_temp.en_a('2026-12-02 10:00'));  -- anteayer: no sale
update public.pendientes set cerrado_en = pg_temp.en_a('2026-12-04 09:00') where id = pg_temp.k('p2');
-- Los que nacieron solos (reglas del ingreso), a hoy: tampoco salen (no los pidió nadie).
update public.pendientes set creado_en = pg_temp.en_a('2026-12-04 08:00'), nacio_en = pg_temp.en_a('2026-12-04 08:00'),
       proceso_desde = pg_temp.en_a('2026-12-04 08:00')
 where estancia_id in (pg_temp.k('a'), pg_temp.k('b')) and origen = 'regla';
set local session_replication_role = origin;

-- ── 2. La lectura del día, a las 12:00 y a las 00:05 de la noche (mismo día de guardia) ──
select pg_temp.como('00000000-0000-0000-0000-0000000575d1');
do $$
declare
  r jsonb;
  x jsonb;
  hora text;
begin
  foreach hora in array array['2026-12-04 12:00', '2026-12-05 00:05'] loop
    r := app.pendientes_de_hoy_en(pg_temp.en_a(hora));
    assert r ->> 'fecha' = '2026-12-04', hora || ': ' || (r ->> 'fecha');
    assert r ->> 'zona' = 'America/Merida';
    assert (r ->> 'yo')::uuid = '00000000-0000-0000-0000-0000000575c1';
    assert r -> 'servicio' ->> 'nombre' = 'Ortopedia A';
    -- Solo lo pedido a mano: de hoy p1 p2 p3 p4 p9 p10 (23:55 cae antes de las 00:05; a las 12:00
    -- aún no existe) y de ayer lo abierto (p5, p6).
    assert (select count(*) from jsonb_array_elements(r -> 'pedidos') y
             where y ->> 'pedido_id' not in (select id::text from k)) = 0,
      'nada que no se pidiera a mano: ' || r::text;
    assert pg_temp.pedido(r, pg_temp.k('p7')) is null, 'lo de ayer ya hecho no sale';
    assert pg_temp.pedido(r, pg_temp.k('p8')) is null, 'lo de anteayer no sale';
    assert (pg_temp.pedido(r, pg_temp.k('p10')) is not null) = (hora = '2026-12-05 00:05'),
      'lo pedido a las 23:55 cuenta para el mismo día de guardia (y no antes de pedirse)';
    -- Hecho: se queda, con quién, cuándo y su nota.
    x := pg_temp.pedido(r, pg_temp.k('p2'));
    assert x ->> 'dia' = '2026-12-04' and x ->> 'estado' = 'resuelto' and x ->> 'decision' = 'hecho', x::text;
    assert x -> 'cerrado_por' ->> 'nombre' = 'Res Dos Prueba' and x -> 'cerrado_por' ->> 'grado' = 'R2';
    assert (x ->> 'cerrado_en')::timestamptz = pg_temp.en_a('2026-12-04 09:00');
    assert x ->> 'nota' = 'Se habló con la hija';
    assert x -> 'pedido_por' ->> 'nombre' = 'Res Uno Prueba' and x -> 'pedido_por' ->> 'tipo' = 'residente';
    assert (x ->> 'pedido_en')::timestamptz = pg_temp.en_a('2026-12-04 08:10');
    -- Deshacer: un solo renglón, el vigente abierto.
    x := pg_temp.pedido(r, pg_temp.k('p1'));
    assert x ->> 'estado' = 'abierto' and (x ->> 'id')::uuid = pg_temp.k('p1b') and (x ->> 'reabierto')::boolean, x::text;
    assert (select count(*) from jsonb_array_elements(r -> 'pedidos') y
             where y ->> 'id' = pg_temp.k('p1b')::text or y ->> 'pedido_id' = pg_temp.k('p1b')::text) = 1,
      'el reabierto no duplica el renglón';
    -- Dos tiempos: abierto con su primer tiempo cumplido.
    x := pg_temp.pedido(r, pg_temp.k('p3'));
    assert x ->> 'estado' = 'abierto' and x -> 'solicitud' ->> 'modo' = 'sin_imprimir', x::text;
    assert x -> 'solicitud' -> 'por' ->> 'nombre' = 'Res Uno Prueba';
    -- Anulado y «ya no aplica» se distinguen de hecho.
    x := pg_temp.pedido(r, pg_temp.k('p4'));
    assert x ->> 'estado' = 'cancelado' and x ->> 'decision' = 'anulado', x::text;
    x := pg_temp.pedido(r, pg_temp.k('p9'));
    assert x ->> 'estado' = 'cancelado' and x ->> 'decision' = 'no_aplica', x::text;
    -- Quedó de ayer: el de las 06:55 de hoy y el de las 23:55 de ayer, abiertos.
    x := pg_temp.pedido(r, pg_temp.k('p5'));
    assert x ->> 'dia' = '2026-12-03' and x ->> 'estado' = 'abierto', x::text;
    x := pg_temp.pedido(r, pg_temp.k('p6'));
    assert x ->> 'dia' = '2026-12-03' and x ->> 'estado' = 'abierto', x::text;
    -- Los pacientes de esos pedidos, con su cama.
    assert jsonb_array_length(r -> 'pacientes') = 2, r::text;
    assert exists (select from jsonb_array_elements(r -> 'pacientes') y
                    where y ->> 'estancia_id' = pg_temp.k('a')::text and y ->> 'cama' = '301'
                      and y ->> 'nombre' = 'Paciente Hoy A' and not (y ->> 'egresado')::boolean);
  end loop;
  -- Del jefe.
  x := pg_temp.pedido(app.pendientes_de_hoy_en(pg_temp.en_a('2026-12-05 00:05')), pg_temp.k('p10'));
  assert x -> 'pedido_por' ->> 'tipo' = 'jefe' and x -> 'pedido_por' ->> 'nombre' = 'Jefe Prueba A', x::text;
end $$;

-- ── 3. 06:59: todavía es la guardia anterior; 07:02 del día siguiente: todo lo abierto es «de ayer» ──
do $$
declare
  r jsonb;
begin
  r := app.pendientes_de_hoy_en(pg_temp.en_a('2026-12-04 06:59'));
  assert r ->> 'fecha' = '2026-12-03', r::text;
  -- Para esa hora, «hoy» es el 3: p6 (23:55 del 3) y p5 (06:55 del 4) son de hoy; p8 (2 dic) de ayer,
  -- abierto; p7 del 3, hecho después… (su cierre es de la hora real, pero sigue saliendo: es de hoy).
  assert (pg_temp.pedido(r, pg_temp.k('p5')) ->> 'dia') = '2026-12-03';
  assert (pg_temp.pedido(r, pg_temp.k('p8')) ->> 'dia') = '2026-12-02';
  assert pg_temp.pedido(r, pg_temp.k('p1')) is null, 'lo de las 07:02 todavía no existe';

  r := app.pendientes_de_hoy_en(pg_temp.en_a('2026-12-05 07:02'));
  assert r ->> 'fecha' = '2026-12-05', r::text;
  assert not exists (select from jsonb_array_elements(r -> 'pedidos') y where y ->> 'dia' = '2026-12-05');
  -- De ayer, solo lo abierto: p1 (reabierto), p3 (recabar) y p10. Nada hecho, anulado ni del 3.
  assert (select array_agg(y ->> 'pedido_id' order by y ->> 'pedido_id') from jsonb_array_elements(r -> 'pedidos') y)
         = (select array_agg(x::text order by x::text) from unnest(array[pg_temp.k('p1'), pg_temp.k('p3'), pg_temp.k('p10')]) x),
    r::text;
end $$;

-- ── 4. El médico de base y el jefe leen lo mismo (todo el servicio) ────────────
select pg_temp.como('00000000-0000-0000-0000-0000000575d3');
do $$
begin
  assert jsonb_array_length(app.pendientes_de_hoy() -> 'pedidos') >= 0;
  assert jsonb_array_length(app.pendientes_de_hoy_en(pg_temp.en_a('2026-12-04 12:00')) -> 'pedidos') = 7;
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000575f1');
do $$
begin
  assert jsonb_array_length(app.pendientes_de_hoy_en(pg_temp.en_a('2026-12-04 12:00')) -> 'pedidos') = 7;
  assert (app.pendientes_de_hoy_en(pg_temp.en_a('2026-12-04 12:00')) ->> 'yo')::uuid = '00000000-0000-0000-0000-0000000575e1';
end $$;

-- ── 5. La unidad vecina (otra zona) no ve nada; su día es el de su zona ────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000575d9');
do $$
declare r jsonb;
begin
  r := app.pendientes_de_hoy();
  assert r -> 'pedidos' = '[]'::jsonb and r -> 'pacientes' = '[]'::jsonb, r::text;
  assert r ->> 'zona' = 'America/Mexico_City';
  assert r -> 'servicio' ->> 'nombre' = 'Ortopedia B';
  assert pg_temp.error_de($q$select app.pendientes_de_hoy_en(now())$q$) like '42501:%',
    'la app no pide otra hora';
end $$;
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000575f2');
do $$
declare r jsonb;
begin
  -- Aun con la hora fija del día de la unidad A, el jefe vecino no ve sus pedidos.
  r := app.pendientes_de_hoy_en(pg_temp.en_a('2026-12-04 12:00'));
  assert r -> 'pedidos' = '[]'::jsonb and r -> 'pacientes' = '[]'::jsonb, r::text;
  -- 12:00 de Mérida = 12:00 de Ciudad de México (sin horario de verano en diciembre): mismo día.
  assert r ->> 'fecha' = '2026-12-04';
end $$;

-- ── 6. Sin sesión: nada ───────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como(null);
do $$
begin
  assert pg_temp.error_de($q$select app.pendientes_de_hoy()$q$) like '42501:%';
end $$;
reset role;

rollback;
