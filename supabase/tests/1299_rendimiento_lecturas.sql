-- Pruebas de 1299: lecturas más rápidas con la misma respuesta. Dos unidades (A y B):
--   · ocupación: la cama se compara con el catálogo igual que app.cama_censable (mayúsculas, espacios,
--     cama inactiva, servicio sin catálogo) y la vecina no ve ni suma nada;
--   · «Lo último» y los vistos del pase, a la misma hora, salen siempre por id;
--   · el tamaño de los censos guardados es, byte por byte, el de app.bytes_de_censo;
--   · las funciones que pasaron a plpgsql contestan lo de siempre sin datos, con un servicio que no
--     existe y con la configuración de cada unidad, y conservan sus permisos.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001299' || n)::uuid $$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.ingresar(nombre text, nss text, cama text default null) returns void
language sql as $$
  insert into k select nombre, (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2',
    p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1990OR', p_cama => cama,
    p_diagnostico_texto => 'Fractura de prueba') ->> 'estancia_id')::uuid
$$;

-- ── Datos: A (a1/b1) con catálogo de camas; B (a2/b2) sin ninguna cama activa ──────────────────
insert into public.unidades (id, nombre) values
  (pg_temp.u('a1'), 'Hospital de prueba A'), (pg_temp.u('a2'), 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 10, '{}'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 10,
   '{"censo": {"entrega_hora_corte": "10:30", "espera_cama_alerta_horas": 5}}');
insert into public.camas (unidad_id, servicio_id, identificador, activa) values
  (pg_temp.u('a1'), pg_temp.u('b1'), '101', true), (pg_temp.u('a1'), pg_temp.u('b1'), '3a', true),
  (pg_temp.u('a1'), pg_temp.u('b1'), '104', true), (pg_temp.u('a1'), pg_temp.u('b1'), '9X', false),
  (pg_temp.u('a2'), pg_temp.u('b2'), '101', false);
insert into auth.users (id, is_anonymous) select pg_temp.u('d' || n), true from generate_series(1, 2) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Prueba A'),
  (pg_temp.u('c2'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select p.id, p.unidad_id, p.servicio_id, 'R2' from public.personal p where p.id in (pg_temp.u('c1'), pg_temp.u('c2'));
select (app.canjear_enlace(app.crear_enlace_persona(pg_temp.u('c1')), pg_temp.u('d1'), null, null)).id;
select (app.canjear_enlace(app.crear_enlace_persona(pg_temp.u('c2')), pg_temp.u('d2'), null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

-- ── 0. Forma y permisos ────────────────────────────────────────────────────────────────────────
do $$
declare
  f text;
  r record;
begin
  assert to_regclass('public.pendientes_estancia') is not null, 'índice de pendientes por estancia';
  foreach f in array array['app.config_censo(uuid)', 'app.umbral_espera_cama(uuid)', 'app.umbral_urgencias_por_tipo(uuid)',
    'app.hora_corte_entrega(uuid)', 'app.bateria_resultado_json(public.baterias_laboratorio)', 'app.urgencia_de(uuid)',
    'app.vpa_exigida(public.estancias)', 'app.labs_ultimos(uuid)', 'app.protocolo_detenciones(public.estancias)',
    'app.protocolo_labs_abiertos(public.estancias)', 'app.censo_valoracion_vigente(uuid, public.tipo_valoracion)',
    'app.censo_labs_vigentes(uuid)', 'app.vigencia_aplica(public.estancias)', 'app.cama_censable(uuid, text)',
    'app.ocupacion_en(uuid, timestamptz)'] loop
    select * into r from pg_proc where oid = f::regprocedure;
    assert r.provolatile = 's' and not r.prosecdef, f || ': respeta la RLS de quien la llama';
    assert has_function_privilege('authenticated', f, 'EXECUTE') and not has_function_privilege('anon', f, 'EXECUTE'), f;
  end loop;
  foreach f in array array['app.hilo_linaje(uuid)', 'app.hilo_descendientes(uuid)',
    'app.tramos_de_la_unidad(uuid, date, date, uuid)', 'app.cobertura_censos(uuid, date, date)',
    'app.mesa_filas_turno(uuid, uuid, date, public.turno_quirurgico, uuid)', 'app.pase_de_visita_en(timestamptz, uuid[])'] loop
    select * into r from pg_proc where oid = f::regprocedure;
    assert r.provolatile = 's' and r.prosecdef, f;
    assert not has_function_privilege('authenticated', f, 'EXECUTE') and not has_function_privilege('anon', f, 'EXECUTE')
       and not has_function_privilege('service_role', f, 'EXECUTE'), f || ': solo por dentro';
  end loop;
end $$;

-- ── 1. Pacientes ───────────────────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como(pg_temp.u('d1'));
select pg_temp.ingresar('Uno', '1299000001', '101');
select pg_temp.ingresar('Dos', '1299000002', '3A');
select pg_temp.ingresar('Tres', '1299000003', '9X');
select pg_temp.ingresar('Cuatro', '1299000004', 'ZZ');
select pg_temp.ingresar('Cinco', '1299000005');
select pg_temp.ingresar('Seis', '1299000006', '104');
select pg_temp.como(pg_temp.u('d2'));
select pg_temp.ingresar('Vecino', '1299000007', '101');
select pg_temp.ingresar('Vecina', '1299000008', 'ZZ');
reset role;
-- Escritas de otra forma que en el catálogo (datos viejos o capturados a mano).
set local session_replication_role = replica;
update public.estancias set cama = ' 3a ' where id = pg_temp.k('Dos');
update public.estancias set cama = ' 9x' where id = pg_temp.k('Tres');
set local session_replication_role = origin;

set local role authenticated;
do $$
declare
  o record;
  t timestamptz;
begin
  perform pg_temp.como(pg_temp.u('d1'));
  -- Tal cual, con espacios y minúsculas: en su cama. Inactiva o desconocida: fuera de catálogo.
  -- También en un instante dado (ahora mismo los seis ya estaban).
  foreach t in array array[null, 'infinity', now() + interval '1 second']::timestamptz[] loop
    select * into o from app.ocupacion_en(pg_temp.u('b1'), t);
    assert (o.camas_censables, o.camas_fuente, o.pacientes, o.en_cama_propia, o.fuera_de_catalogo, o.esperando_cama)
           = (3, 'catalogo', 6, 3, 2, 1), coalesce(t::text, 'nulo') || ' ' || o::text;
  end loop;
  assert o.fuera_de_catalogo = (select count(*) from public.estancias e where app.cama_censable(e.servicio_id, e.cama) is false),
    'la misma comparación que app.cama_censable';
  -- La vecina: nada que ver ni que sumar.
  select * into o from app.ocupacion_en(pg_temp.u('b2'), null);
  assert o.pacientes = 0 and o.carga_real = 0 and o.camas_censables is null, o::text;

  -- B no tiene camas activas: sin catálogo nadie queda «fuera de catálogo».
  perform pg_temp.como(pg_temp.u('d2'));
  select * into o from app.ocupacion_en(pg_temp.u('b2'), null);
  assert (o.camas_censables, o.camas_fuente, o.pacientes, o.en_cama_propia, o.fuera_de_catalogo)
         = (10, 'parametro', 2, 2, 0), o::text;
  assert app.cama_censable(pg_temp.u('b2'), '101') is null, 'sin catálogo no se sabe';
  select * into o from app.ocupacion_en(pg_temp.u('b1'), null);
  assert o.pacientes = 0, o::text;
end $$;

-- ── 2. El pase: a la misma hora, por id ────────────────────────────────────────────────────────
select pg_temp.como(pg_temp.u('d1'));
select (app.fn_resolver_pendiente((app.fn_crear_pendiente(pg_temp.k('Uno'), 'otro', 'Asunto ' || n)).id, 'hecho')) is not null
  from generate_series(1, 6) n;
select app.fn_pase_visto(e, 'telefono', gen_random_uuid()) is not null
  from unnest(array[pg_temp.k('Uno'), pg_temp.k('Dos'), pg_temp.k('Seis')]) e;
do $$
declare
  p jsonb := app.pase_de_visita();
  v jsonb;
begin
  assert jsonb_array_length(p -> 'vistos') = 3, p ->> 'vistos';
  assert (select jsonb_agg(x -> 'id' order by x ->> 'visto_en', (x ->> 'id')::uuid) from jsonb_array_elements(p -> 'vistos') x)
         = (select jsonb_agg(x -> 'id' order by o) from jsonb_array_elements(p -> 'vistos') with ordinality t (x, o)),
    'vistos a la misma hora, por id';
  -- Los seis se cerraron en la misma transacción: misma hora; el orden es el de sus id.
  select jsonb_agg(x -> 'descripcion' order by o) into v
    from jsonb_array_elements(p -> 'ultimos') with ordinality t (x, o)
   where x ->> 'estancia_id' = pg_temp.k('Uno')::text and x ->> 'descripcion' like 'Asunto %';
  assert v = (select jsonb_agg(x.descripcion order by x.id) from public.pendientes x
               where x.estancia_id = pg_temp.k('Uno') and x.descripcion like 'Asunto %'), v::text;
  assert jsonb_array_length(v) = 6;
  assert not (p -> 'ultimos' -> 0) ? 'id', 'la lectura no cambia de forma';
  -- La vecina no ve nada de esto.
  perform pg_temp.como(pg_temp.u('d2'));
  p := app.pase_de_visita();
  assert p -> 'vistos' = '[]' and p -> 'ultimos' = '[]', p::text;
end $$;
reset role;
select pg_temp.como(null);

-- ── 3. Tamaño de los censos guardados: el mismo número ─────────────────────────────────────────
insert into public.censos_diarios (unidad_id, servicio_id, fecha, zona_horaria, programado_para, servicio_nombre, pacientes, contenido)
select s.unidad_id, s.id, date '2024-03-01' + n, 'America/Mexico_City', now() - interval '1 day', s.nombre, 0,
       jsonb_build_object('censo', case
         when n < 3 then '[]'::jsonb                                                          -- dentro del renglón
         when n < 6 then to_jsonb(repeat('camas ', 100 * n))                                 -- comprimible
         else (select jsonb_agg(md5(n || '-' || i)) from generate_series(1, 20 * n) i) end)  -- fuera del renglón
  from public.servicios s, generate_series(0, 20) n
 where s.id = pg_temp.u('b1') or (s.id = pg_temp.u('b2') and n < 2);
do $$
declare
  c record;
  d date;
  v_grandes integer;
begin
  select count(*) filter (where pg_column_size(x.contenido) > 2032) into v_grandes from public.censos_diarios x
   where x.servicio_id = pg_temp.u('b1');
  assert v_grandes between 1 and 20, 'hay de los dos tamaños';
  -- Uno por uno (cada tamaño) y todos juntos.
  for d in select date '2024-03-01' + n from generate_series(0, 20) n loop
    select * into c from app.cobertura_censos(pg_temp.u('b1'), d, d);
    assert c.copias = 1 and c.bytes = (select app.bytes_de_censo(x) from public.censos_diarios x
                                        where x.servicio_id = pg_temp.u('b1') and x.fecha = d), d || ' ' || c::text;
  end loop;
  select * into c from app.cobertura_censos(pg_temp.u('b1'), '2024-03-01', '2024-03-31');
  assert c.copias = 21 and c.exportadas = 0
     and c.bytes = (select sum(app.bytes_de_censo(x)) from public.censos_diarios x where x.servicio_id = pg_temp.u('b1')), c::text;
  select * into c from app.cobertura_censos(pg_temp.u('b2'), '2024-03-01', '2024-03-31');
  assert c.copias = 2, 'la vecina, solo los suyos';
  select * into c from app.cobertura_censos(pg_temp.u('b1'), '2020-01-01', '2020-01-31');
  assert c.copias = 0 and c.bytes = 0 and c.ultima_exportacion is null, c::text;
end $$;

-- ── 4. Lo que pasó a plpgsql contesta lo de siempre ────────────────────────────────────────────
do $$
declare
  nadie constant uuid := pg_temp.u('ff');
begin
  -- Configuración de cada unidad, y la de fábrica si el servicio no existe.
  assert app.hora_corte_entrega(pg_temp.u('b1')) = '09:00' and app.hora_corte_entrega(pg_temp.u('b2')) = '10:30'
     and app.hora_corte_entrega(nadie) = '09:00';
  assert app.umbral_espera_cama(pg_temp.u('b2')) = 5 and app.umbral_espera_cama(nadie) = 8;
  assert app.umbral_urgencias_por_tipo(nadie) is null;
  assert app.config_censo(pg_temp.u('b2')) ->> 'entrega_hora_corte' = '10:30'
     and app.config_censo(pg_temp.u('b1')) ->> 'entrega_hora_corte' = '09:00'
     and app.config_censo(pg_temp.u('b2')) ->> 'espera_cama_alerta_horas' = '5';
  -- Cama: nula, vacía, con espacios y minúsculas, inactiva.
  assert app.cama_censable(pg_temp.u('b1'), null) is null and app.cama_censable(pg_temp.u('b1'), '') is false
     and app.cama_censable(pg_temp.u('b1'), ' 3a ') and app.cama_censable(pg_temp.u('b1'), '9X') is false;
  -- Sin renglones: nulo, vacío o ninguna fila, como antes.
  assert app.hilo_linaje(null) = '{}' and app.hilo_linaje(nadie) = '{}';
  assert not exists (select from app.hilo_descendientes(nadie));
  assert app.urgencia_de(nadie) is null and app.censo_valoracion_vigente(nadie, 'vpa') is null;
  assert app.labs_ultimos(nadie) = '{}' and app.censo_labs_vigentes(nadie) ->> 'hb' is null;
  assert app.protocolo_detenciones(null) = '[]' and app.protocolo_labs_abiertos(null) = '{}';
  assert not exists (select from app.tramos_de_la_unidad(nadie, current_date, current_date + 7));
  assert not exists (select from app.mesa_filas_turno(nadie, nadie, current_date, 'matutino'));
end $$;
rollback;
