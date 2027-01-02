-- Pruebas de 1001 (p17): el historial completo del internamiento, por páginas, y lo nuevo desde el
-- último pase por cama. Todo lo cerrado entra (también lo que renació), lo anulado no; las páginas
-- no saltan ni repiten nada aunque varias entradas compartan instante; quién lo pidió y quién lo
-- cerró van en cada pendiente. Dos unidades: la vecina no lee el historial ajeno (ni lo cuenta).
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
create or replace function pg_temp.ingresar(nombre text, nss text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura') ->> 'estancia_id')::uuid
$$;
-- Todas las páginas del historial, de `limite` en `limite`, como las pide la pantalla.
create or replace function pg_temp.todas(e uuid, limite integer) returns jsonb
language plpgsql as $$
declare r jsonb; antes timestamptz; salida jsonb := '[]'; vueltas integer := 0;
begin
  loop
    r := app.historial_de_estancia(e, antes, limite);
    salida := salida || (r -> 'entradas');
    exit when r ->> 'siguiente' is null;
    antes := (r ->> 'siguiente')::timestamptz;
    vueltas := vueltas + 1;
    if vueltas > 100 then raise exception 'la paginación no termina'; end if;
  end loop;
  return salida;
end $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-000000101aa1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-000000101aa2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-000000101bb1', '00000000-0000-0000-0000-000000101aa1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-000000101bb2', '00000000-0000-0000-0000-000000101aa2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 10, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-000000101bb%';
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-000000101dd' || n)::uuid, true from unnest(array[1, 2]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-000000101cc1', '00000000-0000-0000-0000-000000101aa1', '00000000-0000-0000-0000-000000101bb1', 'residente', 'Res Prueba A'),
  ('00000000-0000-0000-0000-000000101cc2', '00000000-0000-0000-0000-000000101aa2', '00000000-0000-0000-0000-000000101bb2', 'residente', 'Res Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-000000101cc%';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-000000101bb1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-000000101bb2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-000000101dd1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-000000101dd2', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;

-- ── 0. Privilegios ─────────────────────────────────────────────────────────────────────
do $$
begin
  assert has_function_privilege('authenticated', 'app.historial_de_estancia(uuid, timestamptz, integer)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.novedades_del_pase(uuid[])', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.historial_de_estancia(uuid, timestamptz, integer)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.entradas_de_estancia(uuid, timestamptz, boolean)', 'EXECUTE');
  -- Sin sesión, nada.
  assert pg_temp.error_de(format('select app.historial_de_estancia(%L)', gen_random_uuid())) like '42501:%';
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-000000101dd2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-000000101cc2');
select pg_temp.como('00000000-0000-0000-0000-000000101dd1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-000000101cc1');

-- ── 1. En A: doce pendientes cerrados, uno «no aplica», uno anulado y laboratorios ──────────
do $$
declare e uuid; i integer; p uuid;
begin
  e := pg_temp.guardar('e', pg_temp.ingresar('Uno', '1010000001'));
  for i in 1 .. 12 loop
    p := (app.fn_crear_pendiente(e, 'otro', 'Tarea ' || i)).id;
    perform pg_temp.guardar('t' || i, p);
    perform app.fn_resolver_pendiente(p);
  end loop;
  p := pg_temp.guardar('na', (app.fn_crear_pendiente(e, 'otro', 'Ya no hizo falta')).id);
  perform app.fn_decidir_pendiente(p, 'no_aplica', 'Ya no se requiere');
  p := pg_temp.guardar('anulado', (app.fn_crear_pendiente(e, 'otro', 'Se pidió por error')).id);
  perform app.fn_capturar_bateria(e, now() - interval '30 minutes', gen_random_uuid(), '{"hb": 9.1}', '[]', true);
end $$;

-- Cada cierre en su propia hora; tres comparten instante (el corte de página cae en medio).
reset role;
alter table public.pendientes disable trigger fila_fija;
update public.pendientes p set cerrado_en = now() - make_interval(hours => 13 - right(k.nombre, -1)::integer)
  from k where k.id = p.id and k.nombre ~ '^t[0-9]+$';
update public.pendientes p set cerrado_en = now() - interval '6 hours 30 minutes'
  from k where k.id = p.id and k.nombre in ('t5', 't6', 't7');
-- Lo anulado (como lo deja el jefe): no es historia.
update public.pendientes p set estado = 'cancelado', cierre_decision = 'anulado', cierre_nota = 'Se pidió por error',
       cerrado_en = now() - interval '1 hour', cerrado_por = '00000000-0000-0000-0000-000000101cc1'
  from k where k.id = p.id and k.nombre = 'anulado';
alter table public.pendientes enable trigger fila_fija;
-- El paciente llegó hace dos días (lo de hoy y ayer es «nuevo desde el último pase»).
alter table public.estancias disable trigger user;
update public.estancias set ingreso_en = now() - interval '2 days' where id = (select id from k where nombre = 'e');
alter table public.estancias enable trigger user;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-000000101dd1');

-- ── 2. El historial completo y sus páginas ─────────────────────────────────────────────
do $$
declare
  r jsonb;
  todo jsonb;
  paginado jsonb;
  claves text[];
  t12 jsonb;
  desde timestamptz;
begin
  r := app.historial_de_estancia(pg_temp.k('e'));
  todo := r -> 'entradas';
  assert r ->> 'siguiente' is null, 'cabe en una página: ' || (r ->> 'siguiente');
  assert r ? 'ingreso_en' and r ? 'config' and r ? 'zona' and r ? 'ultimo_pase';
  -- Los doce cerrados y el «no aplica» entran; el anulado no.
  assert (select count(*) from jsonb_array_elements(todo) x
           where x ->> 'clase' = 'pendiente' and x #>> '{renglon,descripcion}' like 'Tarea %') = 12, todo::text;
  assert exists (select from jsonb_array_elements(todo) x where x ->> 'clave' = 'p:' || pg_temp.k('na'));
  assert not exists (select from jsonb_array_elements(todo) x where x ->> 'clave' = 'p:' || pg_temp.k('anulado'));
  -- Quién lo pidió y quién lo cerró, la guardia y el ingreso.
  select x into t12 from jsonb_array_elements(todo) x where x ->> 'clave' = 'p:' || pg_temp.k('t12');
  assert t12 #>> '{renglon,creado_por,nombre}' = 'Res Prueba A' and t12 #>> '{renglon,cerrado_por,nombre}' = 'Res Prueba A', t12::text;
  assert t12 -> 'renglon' ? 'guardia_dia';
  assert exists (select from jsonb_array_elements(todo) x where x ->> 'clave' = 'm:ingreso'
                    and x ->> 'por' = 'Res Prueba A');
  -- El laboratorio: como toma suelta o como resultado de un pendiente, pero está.
  assert exists (select from jsonb_array_elements(todo) x where x ->> 'clase' = 'toma'
                    and x #>> '{fijos,0,valores,hb}' = '9.1')
      or exists (select from jsonb_array_elements(todo) x where x::text like '%9.1%' and x ->> 'clase' = 'pendiente');
  -- Lo más reciente primero.
  assert (select bool_and(a >= b) from (
            select (x ->> 'en')::timestamptz a, lead((x ->> 'en')::timestamptz) over (order by n) b
              from jsonb_array_elements(todo) with ordinality y(x, n)) z where b is not null);
  -- De 4 en 4 (y de 1 en 1): lo mismo, en el mismo orden, sin repetir ni saltar.
  foreach r in array array[pg_temp.todas(pg_temp.k('e'), 4), pg_temp.todas(pg_temp.k('e'), 1),
                           pg_temp.todas(pg_temp.k('e'), 6)] loop
    paginado := r;
    select array_agg(x ->> 'clave' order by n) into claves from jsonb_array_elements(paginado) with ordinality y(x, n);
    assert claves = (select array_agg(x ->> 'clave' order by n) from jsonb_array_elements(todo) with ordinality y(x, n)),
      'paginado distinto: ' || array_to_string(claves, ',');
  end loop;
  -- Una página corta en un instante compartido: entran las tres (t5, t6, t7) y la siguiente sigue.
  r := app.historial_de_estancia(pg_temp.k('e'), now() - interval '6 hours', 1);
  assert (select count(*) from jsonb_array_elements(r -> 'entradas')) = 3, r::text;
  assert (r ->> 'siguiente')::timestamptz = now() - interval '6 hours 30 minutes';
  -- Límites: de 1 a 200.
  assert jsonb_array_length(app.historial_de_estancia(pg_temp.k('e'), null, 0) -> 'entradas') >= 1;
  -- Lo nuevo desde el último pase (sin pase anterior: desde el inicio de la guardia de ayer).
  desde := (app.ultimo_pase_de(pg_temp.k('e'), now()) ->> 'desde')::timestamptz;
  assert (app.novedades_del_pase() ->> pg_temp.k('e')::text)::integer
       = (select count(*) from jsonb_array_elements(todo) x where (x ->> 'en')::timestamptz > desde),
    app.novedades_del_pase()::text;
  assert (app.novedades_del_pase() ->> pg_temp.k('e')::text)::integer >= 12;
end $$;

-- ── 3. La vecina (B) no lee el historial de A ni lo cuenta ───────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-000000101dd2');
do $$
declare b uuid; r jsonb;
begin
  assert pg_temp.error_de(format('select app.historial_de_estancia(%L)', pg_temp.k('e'))) like 'P0002:%';
  assert not (app.novedades_del_pase() ? pg_temp.k('e')::text);
  -- En su piso lee lo suyo, sin nada de A.
  b := pg_temp.ingresar('Vecino', '1010000099');
  perform app.fn_resolver_pendiente((app.fn_crear_pendiente(b, 'otro', 'Hablar con la familia')).id);
  r := app.historial_de_estancia(b);
  assert exists (select from jsonb_array_elements(r -> 'entradas') x where x #>> '{renglon,descripcion}' = 'Hablar con la familia');
  assert not exists (select from jsonb_array_elements(r -> 'entradas') x where x::text like '%Tarea%');
  assert jsonb_typeof(app.novedades_del_pase()) = 'object';
end $$;
reset role;

rollback;
