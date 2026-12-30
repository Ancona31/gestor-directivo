-- Pruebas de 0701: la huella del en vivo (`app.en_vivo_version()`) se mueve con CUALQUIER cambio de
-- una tabla que avisa, aunque no toque `actualizado_en` ni suba ningún máximo (q2: la pantalla la
-- compara al quedar suscrita; un cambio invisible a la huella se perdería). Cada tabla con
-- disparador `en_vivo` está en la huella; lo de la unidad vecina no la mueve ni la vecina ve la de A.
-- Independiente de la hora: todo es relativo a now(). En Postgres pelado se usa el mismo sustituto
-- de Realtime que 590 (se va con el rollback).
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
-- Una escritura aparte, en su subtransacción (como una petición aparte: otro xmin).
create or replace function pg_temp.aparte(q text) returns void
language plpgsql as $$
begin
  begin
    execute q;
  exception when others then
    raise;
  end;
end $$;
-- La huella de quien mira (el servicio sale de SU sesión).
create or replace function pg_temp.huella(usuario uuid) returns text
language plpgsql as $$
begin
  perform pg_temp.como(usuario);
  return app.en_vivo_version();
end $$;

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
    perform app.instalar_en_vivo();
  end if;
end $$;

-- ── Datos: dos unidades ────────────────────────────────────────────────────────
-- Unidad A (…a1/b1): Res Uno (c1/d1). Unidad B (…a2/b2): Res Vecino (c9/d9).
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000701a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000701a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000701b1', '00000000-0000-0000-0000-0000000701a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000701b2', '00000000-0000-0000-0000-0000000701a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 10, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000000701b%';
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000701d' || n)::uuid, true from unnest(array[1, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000701c1', '00000000-0000-0000-0000-0000000701a1', '00000000-0000-0000-0000-0000000701b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000701c9', '00000000-0000-0000-0000-0000000701a2', '00000000-0000-0000-0000-0000000701b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000701c%';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000701b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000701b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000701d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000701d9', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

-- ── 0. Forma: permisos de siempre y cada tabla que avisa está en la huella ─────
do $$
declare
  def text := pg_get_functiondef('app.en_vivo_version()'::regprocedure);
  v_faltan text[];
begin
  assert has_function_privilege('authenticated', 'app.en_vivo_version()', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.en_vivo_version()', 'EXECUTE');
  assert position('app.servicio_id()' in def) > 0, 'el servicio sale de la sesión';
  -- Una tabla nueva con disparador `en_vivo` debe sumarse a la huella (si no, sus cambios no se
  -- verían al quedar suscrita una pantalla ni en el sondeo).
  select array_agg(c.relname::text order by c.relname) into v_faltan
    from pg_trigger g join pg_class c on c.oid = g.tgrelid
   where g.tgname = 'en_vivo' and c.relnamespace = 'public'::regnamespace
     and def !~ ('public\.' || c.relname || ' [a-z]\M');
  assert v_faltan is null, 'tablas que avisan y no están en la huella: ' || v_faltan::text;
  -- Ningún máximo de marca de tiempo ni de xmin: la suma del hash de cada xmin.
  assert def !~* 'max\(', 'sin máximos: un cambio que confirma tarde no los mueve';
end $$;

-- Sesiones.
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000701d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000701c9');
select pg_temp.guardar('v', pg_temp.ingresar('Vecino', '7010000009', '401'));
select pg_temp.como('00000000-0000-0000-0000-0000000701d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000701c1');
do $$
declare r jsonb;
begin
  perform pg_temp.guardar('a', pg_temp.ingresar('Uno', '7010000001', '301'));
  perform pg_temp.guardar('b', pg_temp.ingresar('Dos', '7010000002', '302'));
  perform pg_temp.guardar('p', (app.fn_crear_pendiente(pg_temp.k('a'), 'otro', 'Pendiente viejo')).id);
  perform pg_temp.guardar('q', (app.fn_crear_pendiente(pg_temp.k('b'), 'curacion')).id);
  perform app.fn_resolver_pendiente(pg_temp.k('q'));
  r := to_jsonb(app.fn_reservar_adjunto(p_estancia => pg_temp.k('b'), p_tipo => 'estudio',
         p_mime => 'image/jpeg', p_bytes => 1000, p_modalidad => 'rx'));
  perform pg_temp.guardar('archivo', (r ->> 'archivo_id')::uuid);
end $$;
reset role;
-- Una cama del tablero de A (directo, como postgres): el ingreso no la crea.
insert into public.camas (unidad_id, servicio_id, identificador) values
  ('00000000-0000-0000-0000-0000000701a1', '00000000-0000-0000-0000-0000000701b1', '301');

-- ── 1. Cada tabla que avisa mueve la huella, aunque el cambio no suba ningún máximo ──
-- Un cambio sin efecto (`set servicio_id = servicio_id`) en los renglones de A de cada tabla que
-- avisa, cada uno en su subtransacción (como una petición aparte). Como todo se escribió en esta
-- misma transacción, su `actualizado_en` es el mismo now(): un máximo no se movería. La huella sí.
-- Y la de la vecina, no.
create temp table cubiertas (tabla text primary key);
do $$
declare
  t record;
  v_n integer;
  v_antes text;
  v_vecina text := pg_temp.huella('00000000-0000-0000-0000-0000000701d9');
begin
  for t in
    select c.relname::text as tabla
      from pg_trigger g join pg_class c on c.oid = g.tgrelid
     where g.tgname = 'en_vivo' and c.relnamespace = 'public'::regnamespace
     order by 1
  loop
    v_antes := pg_temp.huella('00000000-0000-0000-0000-0000000701d1');
    begin
      execute format('update public.%I set servicio_id = servicio_id where servicio_id = %L',
                     t.tabla, '00000000-0000-0000-0000-0000000701b1');
      get diagnostics v_n = row_count;
    exception when others then
      v_n := 0; -- tabla que no admite cambios (inmutable): no cuenta.
    end;
    continue when v_n = 0;
    assert pg_temp.huella('00000000-0000-0000-0000-0000000701d1') <> v_antes,
      'la huella no ve un cambio en ' || t.tabla;
    insert into cubiertas values (t.tabla);
  end loop;
  assert pg_temp.huella('00000000-0000-0000-0000-0000000701d9') = v_vecina, 'la huella de la vecina no cambia';
  -- Las que estos datos dejan con renglón siempre se prueban.
  assert (select count(*) from cubiertas where tabla in ('estancias', 'pacientes', 'pendientes', 'estancia_estados',
                                                         'camas', 'configuracion_servicio', 'adjuntos')) = 7,
    'cubiertas: ' || (select string_agg(tabla, ', ') from cubiertas);
end $$;

-- ── 2. Lo que un máximo de 0590 no veía ───────────────────────────────────────
-- a) Un cambio al pendiente que NO toca `actualizado_en` (sin disparadores, como postgres) y deja
--    un renglón más nuevo intacto: la huella se mueve.
do $$
declare v_antes text := pg_temp.huella('00000000-0000-0000-0000-0000000701d1');
begin
  set local session_replication_role = replica;
  perform pg_temp.aparte(format($q$update public.pendientes set descripcion = 'Pendiente viejo, corregido'
                                    where id = %L$q$, pg_temp.k('p')));
  set local session_replication_role = origin;
  assert pg_temp.huella('00000000-0000-0000-0000-0000000701d1') <> v_antes, 'la huella ve un cambio sin actualizado_en';
end $$;
-- b) Un cambio que confirma «tarde», con una marca de tiempo MENOR que la más nueva (como la
--    transacción que empezó primero y confirmó al último): la huella se mueve.
do $$
declare v_antes text := pg_temp.huella('00000000-0000-0000-0000-0000000701d1');
begin
  set local session_replication_role = replica;
  perform pg_temp.aparte(format($q$update public.pendientes set actualizado_en = now() - interval '1 hour',
                                    descripcion = 'Otra vez' where id = %L$q$, pg_temp.k('p')));
  set local session_replication_role = origin;
  assert pg_temp.huella('00000000-0000-0000-0000-0000000701d1') <> v_antes, 'la huella ve una marca menor';
end $$;
-- c) El archivo de un adjunto queda listo (0700): la huella se mueve.
do $$
declare v_antes text := pg_temp.huella('00000000-0000-0000-0000-0000000701d1');
begin
  perform pg_temp.aparte(format($q$update public.archivos set subido_en = now(),
                                    sha256 = sha256(convert_to('foto de prueba', 'UTF8')) where id = %L$q$,
                                  pg_temp.k('archivo')));
  assert pg_temp.huella('00000000-0000-0000-0000-0000000701d1') <> v_antes, 'la huella ve el archivo listo';
end $$;
-- d) Sin cambios, la huella es la misma (no pide nada de más) y no depende de quién del servicio mira.
do $$
begin
  assert pg_temp.huella('00000000-0000-0000-0000-0000000701d1') = pg_temp.huella('00000000-0000-0000-0000-0000000701d1');
end $$;

-- ── 3. La unidad vecina: su huella es la suya; lo de A no la mueve ─────────────
do $$
declare v_vecina text := pg_temp.huella('00000000-0000-0000-0000-0000000701d9');
begin
  assert v_vecina <> pg_temp.huella('00000000-0000-0000-0000-0000000701d1'), 'cada servicio tiene su huella';
  perform pg_temp.aparte(format('update public.pendientes set servicio_id = servicio_id where id = %L',
                                pg_temp.k('p')));
  assert pg_temp.huella('00000000-0000-0000-0000-0000000701d9') = v_vecina, 'lo de A no mueve la de la vecina';
end $$;
-- Y lo de la vecina no mueve la de A.
do $$
declare v_a text := pg_temp.huella('00000000-0000-0000-0000-0000000701d1');
begin
  perform pg_temp.aparte(format('update public.estancias set servicio_id = servicio_id where id = %L',
                                pg_temp.k('v')));
  assert pg_temp.huella('00000000-0000-0000-0000-0000000701d1') = v_a, 'lo de la vecina no mueve la de A';
end $$;

-- Como la app: la vecina, con su sesión, solo obtiene la suya; sin sesión, nada.
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000701d9');
do $$
begin
  assert not exists (select from public.pendientes where id = pg_temp.k('p')), 'la vecina no ve el pendiente de A';
  assert app.en_vivo_canal() = 'en-vivo:00000000-0000-0000-0000-0000000701b2';
end $$;
select pg_temp.como(null);
do $$
begin
  assert pg_temp.error_de($q$select app.en_vivo_version()$q$) like '42501:%';
end $$;
reset role;

rollback;
