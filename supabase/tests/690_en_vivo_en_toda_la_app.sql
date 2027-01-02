-- Pruebas de 0690: «en vivo» en toda la app del piso. Que avisan TODAS las tablas que enseñan el
-- censo, la ficha, modo pendientes, Pendientes de hoy y Resumen de piso (las de 0590/0599 y las
-- nuevas); que el aviso de cada tabla nueva llega al tema de SU servicio con solo ids; que el de
-- pacientes lleva sus internamientos; que la huella del sondeo cambia con lo nuevo del propio
-- servicio y no con lo de la vecina; y que la vecina no recibe nada.
-- En Postgres pelado se usa el mismo sustituto de Realtime que 590 (se va con el rollback).
begin;
\ir lib/computadora_del_piso.sql
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create or replace function pg_temp.nueva_tx() returns void
language sql as $$ select set_config('app.en_vivo', '', true) $$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
create or replace function pg_temp.ingresar(nombre text, nss text, cama text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1990OR', p_cama => cama,
    p_requiere_protocolo => false,
    p_diagnostico_texto => 'Fractura secreta de prueba') ->> 'estancia_id')::uuid
$$;

do $$
begin
  if to_regclass('realtime.messages') is null then
    create schema realtime;
    create table realtime.messages (
      id bigserial primary key, topic text not null, extension text not null, payload jsonb,
      event text, private boolean default false, inserted_at timestamptz not null default now());
    create function realtime.topic() returns text language sql stable
      as $f$ select nullif(current_setting('realtime.topic', true), '') $f$;
    create function realtime.send(payload jsonb, event text, topic text, private boolean default true)
      returns void language sql
      as $f$ insert into realtime.messages (topic, extension, payload, event, private)
             values (topic, 'broadcast', payload, event, private) $f$;
    alter table realtime.messages enable row level security;
    grant usage on schema realtime to authenticated;
    grant select, insert on realtime.messages to authenticated;
    grant execute on function realtime.topic() to authenticated;
    assert app.instalar_en_vivo(), 'la política se instala con Realtime presente';
  end if;
end $$;
create or replace function pg_temp.avisos(servicio uuid) returns setof realtime.messages
language sql as $$ select * from realtime.messages where topic = 'en-vivo:' || servicio::text $$;
-- Los ids ya vistos, como texto: en Supabase real `realtime.messages.id` es uuid; en el sustituto, bigint.
create temp table marca (id text primary key);
-- Los avisos de A desde la última marca.
create or replace function pg_temp.nuevos(servicio uuid) returns setof realtime.messages
language sql as $$ select a.* from pg_temp.avisos(servicio) a where a.id::text not in (select id from marca) $$;
create or replace function pg_temp.marcar() returns void
language sql as $$ insert into marca select id::text from realtime.messages on conflict do nothing $$;

-- ── Datos: dos unidades ────────────────────────────────────────────────────────
-- Unidad A (…a1/b1): Res Uno (c1/d1). Unidad B (…a2/b2): Res Vecino (c9/d9).
insert into public.unidades (id, nombre, zona_horaria) values
  ('00000000-0000-0000-0000-0000000690a1', 'Hospital de prueba A', 'America/Merida'),
  ('00000000-0000-0000-0000-0000000690a2', 'Hospital de prueba B', 'America/Mexico_City');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000690b1', '00000000-0000-0000-0000-0000000690a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000690b2', '00000000-0000-0000-0000-0000000690a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 10, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000000690b%';
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000690d' || n)::uuid, true from unnest(array[1, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000690c1', '00000000-0000-0000-0000-0000000690a1', '00000000-0000-0000-0000-0000000690b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000690c9', '00000000-0000-0000-0000-0000000690a2', '00000000-0000-0000-0000-0000000690b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000690c%';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000690b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000690b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000690d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000690d9', null, null)).id;
create temp table huellas (quien text primary key, v text);
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k, huellas, marca to authenticated;

-- ── 0. Forma: quién avisa y quién no ──────────────────────────────────────────
do $$
declare
  v_tablas text[] := array[
    -- 0590 y 0599: lo de la tarjeta del pase.
    'pendientes', 'pendiente_asignaciones', 'pendiente_tomas', 'pendiente_solicitudes',
    'pendiente_prioridades', 'pendiente_actualizaciones', 'pase_vistos', 'estancias',
    'altas_iniciadas', 'altas_diferidas', 'protocolo_inicios', 'laboratorios',
    'laboratorios_personalizados', 'esperas_de_cama', 'valoraciones', 'manejos_conjuntos',
    'pendiente_series', 'pendiente_serie_vueltas',
    -- 0690: lo del resto de la app.
    'pendiente_resultados', 'pendiente_resultados_agregados', 'pendiente_envios',
    'pendiente_aplazamientos', 'pendiente_serie_cambios', 'adjuntos', 'baterias_laboratorio',
    'estancia_estados', 'estancia_egresos_deshechos', 'salidas_de_unidad', 'salidas_operado',
    'cambios_de_servicio', 'cirugias', 'cirugia_preparacion', 'programar_eventos',
    'programar_detenciones', 'protocolo_excepciones', 'programaciones_directas', 'labs_alterados_excepciones', 'formatos_emitidos', 'entrega_vigilar',
    'valoracion_pedidos', 'valoracion_vueltas', 'valoracion_pelotas', 'valoracion_decisiones',
    'camas', 'configuracion_servicio', 'entregas_guardia', 'acuses_entrega', 'entregas_pedidas',
    'guardia_asignaciones', 'prioridad_no_se_pudo', 'pacientes', 'camas_por_aclarar',
    -- 1409: la agenda del servicio.
    'ausentismos', 'suplencias_guardia', 'eventos_servicio', 'fechas_sin_vacaciones', 'reglas_residentes', 'decisiones_r1',
    -- 1432: los turnos de la jefatura.
    'turnos', 'turnos_jornadas',
    -- 1501: cuántos paquetes llegaron de los donadores.
    'pendiente_donadores',
    -- 1439, 1440, 1447, 1451 y 1456: lo que piden los pacientes, sus quejas y los anuncios.
    'atencion_casos', 'atencion_personas', 'atencion_comprobantes', 'atencion_quejas', 'atencion_fechas_vistas', 'atencion_anuncios',
    -- 0700: la confirmación de una subida (archivos) avisa a los pacientes que la adjuntan.
    'archivos'];
  v_faltan text[];
begin
  select array_agg(t order by t) into v_faltan from unnest(v_tablas) t
   where not exists (select from pg_trigger g where g.tgname = 'en_vivo' and g.tgrelid = ('public.' || t)::regclass);
  assert v_faltan is null, 'sin aviso: ' || v_faltan::text;
  assert (select count(*) from pg_trigger g join pg_class c on c.oid = g.tgrelid
           where g.tgname = 'en_vivo' and c.relnamespace = 'public'::regnamespace) = cardinality(v_tablas),
    'solo las tablas de la lista avisan';
  -- Toda tabla de public con estancia_id avisa (lo nuevo que se agregue debe sumarse aquí).
  select array_agg(c.relname::text order by c.relname) into v_faltan
    from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'estancia_id' and not a.attisdropped
   where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
     and not exists (select from pg_trigger g where g.tgname = 'en_vivo' and g.tgrelid = c.oid)
     -- Las de Quirófano (0850+) avisan por su tema `quirofano:<unidad>` (disparador `quirofano`):
     -- ninguna pantalla de Piso las enseña. Si Piso empieza a leer una, va a la lista de arriba.
     and not exists (select from pg_trigger g where g.tgname = 'quirofano' and g.tgrelid = c.oid)
     -- 1581: el turno del rol no es del paciente; se mueve al guardar su internamiento, que sí avisa.
     and c.relname <> 'rol_tratante';
  assert v_faltan is null, 'tabla de paciente sin aviso: ' || v_faltan::text;
  -- Lo que NO debe avisar: el latido del modo (cada 8 s por persona) y lo que es de una persona.
  assert not exists (select from pg_trigger g where g.tgname = 'en_vivo' and g.tgrelid in (
    'public.pendientera_presencias'::regclass, 'public.pendientes_vistos'::regclass,
    'public.vistas_de_censo'::regclass, 'public.preferencias_apariencia'::regclass));
  assert not has_function_privilege('authenticated', 'app.en_vivo_enviar(uuid, uuid)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.en_vivo_enviar(uuid, uuid)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.en_vivo_avisar_paciente()', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.en_vivo_avisar_archivo()', 'EXECUTE');
  assert not exists (select from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public'),
    'nada de public en supabase_realtime';
end $$;

-- Sesiones.
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000690d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000690c9');
select pg_temp.como('00000000-0000-0000-0000-0000000690d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000690c1');

-- Res Uno ingresa a dos pacientes; la vecina a uno.
select pg_temp.nueva_tx();
do $$
begin
  perform pg_temp.guardar('a', pg_temp.ingresar('Secreto Uno', '6900000001', '301'));
  perform pg_temp.guardar('b', pg_temp.ingresar('Secreto Dos', '6900000002', '302'));
  perform pg_temp.guardar('p', (app.fn_crear_pendiente(pg_temp.k('b'), 'curacion')).id);
  perform app.fn_resolver_pendiente(pg_temp.k('p'));
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000690d9');
do $$
begin
  perform pg_temp.guardar('v', pg_temp.ingresar('Secreto Vecino', '6900000009', '401'));
  insert into huellas values ('b0', app.en_vivo_version());
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000690d1');
do $$
begin
  insert into huellas values ('a0', app.en_vivo_version());
end $$;

-- ── 1. Por la app: cambiar el estado (estancia_estados) avisa al servicio ─────
reset role;
select pg_temp.marcar();
set local role authenticated;
select pg_temp.nueva_tx();
do $$
begin
  -- En su subtransacción (como una petición aparte): la huella mira la última escritura.
  begin
    perform app.fn_cambiar_estado(pg_temp.k('a'), 'alta_demorada', 'Sin ambulancia');
  exception when others then
    raise;
  end;
  assert app.en_vivo_version() <> (select v from huellas where quien = 'a0'), 'la huella cambió';
end $$;
reset role;
do $$
begin
  assert (select count(*) from pg_temp.nuevos('00000000-0000-0000-0000-0000000690b1')
           where (payload ->> 'estancia')::uuid = pg_temp.k('a')) = 1, 'un aviso por el cambio de estado';
  assert not exists (select from pg_temp.nuevos('00000000-0000-0000-0000-0000000690b2')), 'la vecina no recibe nada';
end $$;

-- ── 2. Cada tabla nueva, sola, avisa con ids y al tema de su servicio ────────
-- Un cambio sin efecto en los renglones de A de cada tabla que avisa y ya tenga alguno (el ingreso
-- y el pendiente de abajo crean varios); cada uno en su «transacción» (nueva_tx) y en su
-- subtransacción. Pacientes va aparte (paso 3).
-- Una cama del tablero de A (directo, como postgres): el ingreso no la crea.
insert into public.camas (unidad_id, servicio_id, identificador) values
  ('00000000-0000-0000-0000-0000000690a1', '00000000-0000-0000-0000-0000000690b1', '301');
create temp table cubiertas (tabla text primary key, estancia uuid);
do $$
declare
  t record;
  v_id integer;
  v_n integer;
  m realtime.messages;
begin
  for t in
    select g.tgrelid::regclass::text as tabla, encode(g.tgargs, 'escape') not like '-%' as con_estancia
      from pg_trigger g join pg_class c on c.oid = g.tgrelid
     where g.tgname = 'en_vivo' and c.relnamespace = 'public'::regnamespace
       and c.relname <> 'pacientes'
  loop
    perform pg_temp.marcar();
    perform pg_temp.nueva_tx();
    begin
      execute format('update %s set servicio_id = servicio_id where servicio_id = %L returning 1',
                     t.tabla, '00000000-0000-0000-0000-0000000690b1') into v_id;
    exception when others then
      v_id := null; -- tabla que no admite cambios (inmutable): no cuenta.
    end;
    continue when v_id is null;
    select count(*) into v_n from pg_temp.nuevos('00000000-0000-0000-0000-0000000690b1');
    assert v_n >= 1, 'sin aviso de ' || t.tabla;
    for m in select * from pg_temp.nuevos('00000000-0000-0000-0000-0000000690b1') loop
      assert (select array_agg(x order by x) from jsonb_object_keys(m.payload - 'id') x) = array['estancia', 'por'],
        'solo ids: ' || m.payload::text;
      assert m.payload::text !~* 'secreto|paciente|fractura|res uno', 'sin datos del paciente';
      if t.con_estancia then
        assert (m.payload ->> 'estancia')::uuid in (pg_temp.k('a'), pg_temp.k('b')), t.tabla || ': ' || m.payload::text;
      else
        assert m.payload ->> 'estancia' is null, t.tabla || ': sin estancia';
      end if;
    end loop;
    assert not exists (select from pg_temp.nuevos('00000000-0000-0000-0000-0000000690b2')), 'la vecina no recibe: ' || t.tabla;
    insert into cubiertas values (t.tabla, null);
  end loop;
  -- Las que el ingreso deja con renglón siempre se prueban.
  assert (select count(*) from cubiertas where tabla in ('estancia_estados', 'configuracion_servicio', 'camas',
                                                         'pendientes', 'estancias')) = 5,
    'cubiertas: ' || (select string_agg(tabla, ', ') from cubiertas);
end $$;

-- Lo que solo se inserta (no admite cambios): un resultado agregado a un pendiente cerrado.
select pg_temp.marcar();
select pg_temp.nueva_tx();
insert into public.pendiente_resultados_agregados (unidad_id, servicio_id, estancia_id, pendiente_id, texto, creado_por)
select '00000000-0000-0000-0000-0000000690a1', '00000000-0000-0000-0000-0000000690b1', pg_temp.k('b'), pg_temp.k('p'),
       'Resultado de prueba', '00000000-0000-0000-0000-0000000690c1';
do $$
begin
  assert (select count(*) from pg_temp.nuevos('00000000-0000-0000-0000-0000000690b1')
           where (payload ->> 'estancia')::uuid = pg_temp.k('b')) = 1, 'el resultado agregado avisa';
  assert not exists (select from pg_temp.nuevos('00000000-0000-0000-0000-0000000690b2'));
end $$;

-- ── 3. Pacientes: el aviso lleva su internamiento ─────────────────────────────
select pg_temp.marcar();
select pg_temp.nueva_tx();
do $$
begin
  update public.pacientes set servicio_id = servicio_id
   where id = (select paciente_id from public.estancias where id = pg_temp.k('b'));
  assert (select count(*) from pg_temp.nuevos('00000000-0000-0000-0000-0000000690b1')) = 1;
  assert (select (payload ->> 'estancia')::uuid from pg_temp.nuevos('00000000-0000-0000-0000-0000000690b1')) = pg_temp.k('b');
  assert not exists (select from pg_temp.nuevos('00000000-0000-0000-0000-0000000690b2'));
end $$;

-- ── 4. La huella: cambia con lo nuevo de A; la de la vecina no ─────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000690d1');
do $$
begin
  insert into huellas values ('a1', app.en_vivo_version());
end $$;
reset role;
-- Solo una tabla nueva (sin actualizado_en), en su propia subtransacción.
savepoint s1;
update public.estancia_estados set servicio_id = servicio_id
 where servicio_id = '00000000-0000-0000-0000-0000000690b1' and estancia_id = (select id from k where nombre = 'b');
release savepoint s1;
set local role authenticated;
do $$
begin
  assert app.en_vivo_version() <> (select v from huellas where quien = 'a1'), 'la huella ve estancia_estados';
  insert into huellas values ('a2', app.en_vivo_version()) on conflict (quien) do update set v = excluded.v;
end $$;
reset role;
savepoint s2;
update public.pacientes set servicio_id = servicio_id
 where id = (select paciente_id from public.estancias where id = (select id from k where nombre = 'a'));
release savepoint s2;
set local role authenticated;
do $$
begin
  assert app.en_vivo_version() <> (select v from huellas where quien = 'a2'), 'la huella ve pacientes';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000690d9');
do $$
begin
  assert app.en_vivo_version() = (select v from huellas where quien = 'b0'), 'la huella de la vecina no cambia';
end $$;
-- La vecina no puede leer ni la huella ni el tema de A: los suyos salen de su sesión.
do $$
begin
  assert app.en_vivo_canal() = 'en-vivo:00000000-0000-0000-0000-0000000690b2';
end $$;
reset role;

rollback;
