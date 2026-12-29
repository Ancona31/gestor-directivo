-- Pruebas de 0380: prioritarios del jefe. Permisos por rol (solo el jefe marca, dirige y quita;
-- solo residentes toman; «no se pudo» solo quien lo tiene o el asignado), idempotencia, único activo
-- por pendiente, activo deducido del estado, deshacer lo reactiva, fila del pendiente intacta, rondas
-- con el instante inyectado (0, 59, 60, 61, 125 min), cola en orden de marcado, avisos por persona
-- (ronda 0 a todos; realerta solo a quien puede actuar), «Voy yo» que no choca, la entrega suelta la
-- toma, y la unidad vecina no ve ni toca nada. Independiente de la hora: todo es relativo a now().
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
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1990OR',
    p_diagnostico_texto => 'Fractura de prueba') ->> 'estancia_id')::uuid
$$;
-- Un prioritario de la lectura de quien mira (por pendiente).
create or replace function pg_temp.pr(lectura jsonb, pendiente uuid) returns jsonb
language sql as $$
  select x from jsonb_array_elements(lectura -> 'activos') x where x ->> 'pendiente_id' = pendiente::text
$$;
-- Mueve hacia atrás el reloj de un prioritario (solo en la prueba: sin disparadores).
create or replace function pg_temp.atrasar(prioridad uuid, minutos integer) returns void
language plpgsql as $$
begin
  set local session_replication_role = replica;
  update public.pendiente_prioridades set marcada_en = marcada_en - make_interval(mins => minutos)
   where id = prioridad;
  update public.pendiente_asignaciones a set asignada_en = asignada_en - make_interval(mins => minutos)
   where a.pendiente_id = (select pendiente_id from public.pendiente_prioridades where id = prioridad);
  update public.pendiente_tomas t set tomada_en = tomada_en - make_interval(mins => minutos)
   where t.pendiente_id = (select pendiente_id from public.pendiente_prioridades where id = prioridad);
  update public.prioridad_avisos_vistos v set desde = desde - make_interval(mins => minutos),
                                              visto_en = visto_en - make_interval(mins => minutos)
   where v.prioridad_id = prioridad;
  set local session_replication_role = origin;
end $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- Unidad A (…a1/b1): jefe (e1, auth f1), Res Uno (c1/d1), Res Dos (c2/d2), Res Tres (c4/d4),
-- Dra. Base (médico de base, c3/d3). Guardia «A» de hoy: Uno y Dos (Tres no está de guardia).
-- Unidad B (…a2/b2): jefe vecino (e2, auth f2) y Res Vecino (c9/d9).
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000380a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000380a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000380b1', '00000000-0000-0000-0000-0000000380a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000380b2', '00000000-0000-0000-0000-0000000380a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 10, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000000380b%';
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000380f1', false), ('00000000-0000-0000-0000-0000000380f2', false);
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000380d' || n)::uuid, true from unnest(array[1, 2, 3, 4, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000380e1', '00000000-0000-0000-0000-0000000380a1',
   '00000000-0000-0000-0000-0000000380b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000380f1'),
  ('00000000-0000-0000-0000-0000000380e2', '00000000-0000-0000-0000-0000000380a2',
   '00000000-0000-0000-0000-0000000380b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000380f2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000380c1', '00000000-0000-0000-0000-0000000380a1', '00000000-0000-0000-0000-0000000380b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000380c2', '00000000-0000-0000-0000-0000000380a1', '00000000-0000-0000-0000-0000000380b1', 'residente', 'Res Dos Prueba'),
  ('00000000-0000-0000-0000-0000000380c4', '00000000-0000-0000-0000-0000000380a1', '00000000-0000-0000-0000-0000000380b1', 'residente', 'Res Tres Prueba'),
  ('00000000-0000-0000-0000-0000000380c3', '00000000-0000-0000-0000-0000000380a1', '00000000-0000-0000-0000-0000000380b1', 'medico_base', 'Dra. Base Prueba'),
  ('00000000-0000-0000-0000-0000000380c9', '00000000-0000-0000-0000-0000000380a2', '00000000-0000-0000-0000-0000000380b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000380c%' and p.tipo = 'residente';
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
select p.id, p.unidad_id, p.servicio_id, '9983800' || right(p.id::text, 1), null, null from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000380c%' and p.tipo = 'medico_base';
-- Una sola guardia en la rotación: hoy siempre cubre «A» (Uno y Dos).
insert into public.guardias (id, unidad_id, servicio_id, nombre) values
  ('00000000-0000-0000-0000-0000000380aa', '00000000-0000-0000-0000-0000000380a1', '00000000-0000-0000-0000-0000000380b1', 'A');
insert into public.guardia_rotaciones (unidad_id, servicio_id, desde, orden) values
  ('00000000-0000-0000-0000-0000000380a1', '00000000-0000-0000-0000-0000000380b1', app.dia_de_guardia(now()) - 10,
   array['00000000-0000-0000-0000-0000000380aa'::uuid]);
insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
select '00000000-0000-0000-0000-0000000380a1', '00000000-0000-0000-0000-0000000380b1', r,
       '00000000-0000-0000-0000-0000000380aa', app.dia_de_guardia(now()) - 10
  from unnest(array['00000000-0000-0000-0000-0000000380c1', '00000000-0000-0000-0000-0000000380c2']::uuid[]) r;
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000380b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000380b2') as b;
select (app.canjear_enlace((select a from tok), ('00000000-0000-0000-0000-0000000380d' || n)::uuid, null, null)).id
  from unnest(array[1, 2, 3, 4]) n;
select (app.canjear_enlace((select b from tok), ('00000000-0000-0000-0000-0000000380d' || n)::uuid, null, null)).id
  from unnest(array[9]) n;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

-- ── 0. Privilegios y políticas ─────────────────────────────────────────────────
do $$
declare t text;
begin
  foreach t in array array['pendiente_prioridades', 'pendiente_tomas', 'prioridad_no_se_pudo',
                           'prioridad_avisos_vistos'] loop
    assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = ('public.' || t)::regclass), t;
    assert has_table_privilege('authenticated', 'public.' || t, 'SELECT'), t;
    assert not has_table_privilege('authenticated', 'public.' || t, 'INSERT'), t;
    assert not has_table_privilege('authenticated', 'public.' || t, 'UPDATE'), t;
    assert not has_table_privilege('authenticated', 'public.' || t, 'DELETE'), t;
    assert not has_table_privilege('anon', 'public.' || t, 'SELECT'), t;
    assert not has_table_privilege('service_role', 'public.' || t, 'DELETE'), t;
    assert (select count(*) from pg_policies where schemaname = 'public' and tablename = t) = 1, 'una política: ' || t;
  end loop;
  assert has_function_privilege('authenticated', 'app.fn_prioridad_marcar(uuid, text, uuid, uuid)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.prioritarios()', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.prioritarios_en(timestamptz, boolean)', 'EXECUTE'),
    'nadie de la app elige qué hora es';
  assert not has_function_privilege('anon', 'app.prioritarios()', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.prioridad_marcar(uuid, uuid, text, uuid, boolean, uuid)', 'EXECUTE');
end $$;

-- Rondas: resta de instantes (sin zona).
do $$
declare t timestamptz := now();
begin
  assert app.prioridad_ronda(t, t) = 0;
  assert app.prioridad_ronda(t, t + interval '59 minutes') = 0;
  assert app.prioridad_ronda(t, t + interval '60 minutes') = 1;
  assert app.prioridad_ronda(t, t + interval '61 minutes') = 1;
  assert app.prioridad_ronda(t, t + interval '125 minutes') = 2;
  assert app.prioridad_ronda(t, t - interval '5 minutes') = 0;
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000380d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000380c9');
select pg_temp.como('00000000-0000-0000-0000-0000000380d4');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000380c4');
select pg_temp.como('00000000-0000-0000-0000-0000000380d3');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000380c3');
select pg_temp.como('00000000-0000-0000-0000-0000000380d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000380c2');
select pg_temp.como('00000000-0000-0000-0000-0000000380d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000380c1');

-- ── 1. Res Uno ingresa tres pacientes y agrega pendientes; no puede marcar ─────
do $$
declare p public.pendientes;
begin
  perform pg_temp.guardar('a', pg_temp.ingresar('Prioritaria A', '3800000001'));
  perform pg_temp.guardar('b', pg_temp.ingresar('Prioritaria B', '3800000002'));
  perform pg_temp.guardar('c', pg_temp.ingresar('Prioritaria C', '3800000003'));
  p := app.fn_crear_pendiente(pg_temp.k('a'), 'otro', 'Interconsulta a Hematología');
  perform pg_temp.guardar('pa', p.id);
  p := app.fn_crear_pendiente(pg_temp.k('b'), 'curacion');
  perform pg_temp.guardar('pb', p.id);
  p := app.fn_crear_pendiente(pg_temp.k('c'), 'transfundir');
  perform pg_temp.guardar('pc', p.id);
  assert pg_temp.error_de(format($q$select app.fn_prioridad_marcar(%L)$q$, pg_temp.k('pa'))) like '42501:%jefe%',
    'un residente no marca';
  assert pg_temp.error_de(format($q$select app.fn_pendiente_prioritario_crear(%L, 'otro', 'Algo')$q$, pg_temp.k('a')))
         like '42501:%', 'ni crea prioritarios';
  assert app.prioritarios() -> 'activos' = '[]'::jsonb;
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000380d3');
do $$
begin
  assert pg_temp.error_de(format($q$select app.fn_prioridad_marcar(%L)$q$, pg_temp.k('pa'))) like '42501:%',
    'el médico de base no marca';
end $$;

-- Foto de la fila del pendiente antes de marcar (no debe cambiar nada).
reset role;
create temp table antes as select id, to_jsonb(x) - 'version' - 'actualizado_en' as fila from public.pendientes x
 where x.estancia_id in (pg_temp.k('a'), pg_temp.k('b'), pg_temp.k('c'));
grant select on antes to authenticated;

-- ── 2. El jefe marca: existente, dirigido; idempotente; un activo por pendiente ─
select pg_temp.como('00000000-0000-0000-0000-0000000380f1');
set local role authenticated;
do $$
declare
  r jsonb;
  clave uuid := gen_random_uuid();
begin
  assert app.es_jefe();
  -- «pa»: sin dirigir, con nota.
  r := app.fn_prioridad_marcar(pg_temp.k('pa'), '  antes del pase  ', null, clave);
  assert (r ->> 'nueva')::boolean and (r ->> 'activos')::int = 1, r::text;
  perform pg_temp.guardar('ra', (r ->> 'prioridad_id')::uuid);
  -- Mismo toque: lo mismo.
  r := app.fn_prioridad_marcar(pg_temp.k('pa'), 'otra', null, clave);
  assert (r ->> 'prioridad_id')::uuid = pg_temp.k('ra') and not (r ->> 'nueva')::boolean;
  -- Otro toque sobre el mismo pendiente: devuelve el activo, no duplica.
  r := app.fn_prioridad_marcar(pg_temp.k('pa'));
  assert (r ->> 'prioridad_id')::uuid = pg_temp.k('ra') and not (r ->> 'nueva')::boolean;
  assert (select nota from public.pendiente_prioridades where id = pg_temp.k('ra')) = 'antes del pase';
  assert (select count(*) from public.pendiente_prioridades) = 1;
  -- Solo a residentes activos del servicio.
  assert pg_temp.error_de(format($q$select app.fn_prioridad_marcar(%L, null, '00000000-0000-0000-0000-0000000380c9')$q$,
           pg_temp.k('pb'))) like '22023:%residente%', 'el residente vecino no';
  assert pg_temp.error_de(format($q$select app.fn_prioridad_marcar(%L, null, '00000000-0000-0000-0000-0000000380c3')$q$,
           pg_temp.k('pb'))) like '22023:%residente%', 'un médico de base no';
  assert (select count(*) from public.pendiente_prioridades) = 1, 'sin dirigido válido no se marca nada';
end $$;
-- Un segundo después (la cola es por hora de marcado): «pb» dirigido a Res Dos; «pc» nuevo, a Res Tres.
reset role;
select pg_temp.atrasar(pg_temp.k('ra'), 2);
set local role authenticated;
do $$
declare r jsonb;
begin
  r := app.fn_prioridad_marcar(pg_temp.k('pb'), null, '00000000-0000-0000-0000-0000000380c2');
  perform pg_temp.guardar('rb', (r ->> 'prioridad_id')::uuid);
  assert (r ->> 'activos')::int = 2;
  assert (select origen from public.pendiente_asignaciones where pendiente_id = pg_temp.k('pb') and retirada_en is null) = 'jefe',
    'dirigir reutiliza la asignación de 0352';
  -- «Agregar pendiente prioritario»: crea (queda del jefe) y marca en un paso.
  r := app.fn_pendiente_prioritario_crear(pg_temp.k('c'), 'otro', 'Llamar a banco de sangre', null,
                                          '00000000-0000-0000-0000-0000000380c4');
  perform pg_temp.guardar('pnuevo', (r ->> 'pendiente_id')::uuid);
  perform pg_temp.guardar('rnuevo', (r ->> 'prioridad_id')::uuid);
  assert (r ->> 'activos')::int = 3;
  assert (select del_jefe and origen = 'manual' and nacio_en = creado_en from public.pendientes
           where id = pg_temp.k('pnuevo')), 'queda «del jefe», como cualquiera';
end $$;

-- La fila de los pendientes marcados no cambió (ni antigüedad ni nada).
reset role;
do $$
begin
  assert not exists (select from antes a join public.pendientes x on x.id = a.id
                      where to_jsonb(x) - 'version' - 'actualizado_en' is distinct from a.fila),
    'marcar no toca la fila del pendiente';
end $$;
-- Ordenar el reloj: ra hace 3 min, rb hace 2, rnuevo hace 1.
select pg_temp.atrasar(pg_temp.k('ra'), 1), pg_temp.atrasar(pg_temp.k('rb'), 2), pg_temp.atrasar(pg_temp.k('rnuevo'), 1);
set local role authenticated;

-- «Del jefe» sin prioridad no aparece en prioritarios.
select pg_temp.como('00000000-0000-0000-0000-0000000380f1');
do $$
declare x public.pendientes;
begin
  x := app.fn_crear_pendiente(pg_temp.k('b'), 'otro', 'Revisar herida con el jefe');
  assert x.del_jefe;
  assert pg_temp.pr(app.prioritarios(), x.id) is null, '«del jefe» no es prioritario';
end $$;

-- ── 3. La cola y los avisos de cada quien ──────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000380d1');
do $$
declare
  r jsonb := app.prioritarios();
  a jsonb;
begin
  assert jsonb_array_length(r -> 'activos') = 3, r::text;
  -- En orden de marcado: pa, pb, pnuevo.
  assert r -> 'activos' -> 0 ->> 'pendiente_id' = pg_temp.k('pa')::text;
  assert r -> 'activos' -> 1 ->> 'pendiente_id' = pg_temp.k('pb')::text;
  assert r -> 'activos' -> 2 ->> 'pendiente_id' = pg_temp.k('pnuevo')::text;
  a := pg_temp.pr(r, pg_temp.k('pb'));
  assert a -> 'para' ->> 'nombre' = 'Res Dos Prueba' and not (a ->> 'para_mi')::boolean;
  assert a ->> 'ronda' = '0' and a -> 'lo_tiene' = 'null'::jsonb;
  assert (pg_temp.pr(r, pg_temp.k('pa')) ->> 'nota') = 'antes del pase';
  -- Res Uno debe tres avisos (ronda 0) en UNA lista: uno nuevo y dos asignados.
  assert jsonb_array_length(r -> 'avisos') = 3, r -> 'avisos';
  assert r -> 'avisos' -> 0 ->> 'clase' = 'nuevo' and r -> 'avisos' -> 1 ->> 'clase' = 'asignado';
  -- «Enterado» de los tres: ya no los debe; dos veces no duplica.
  assert app.fn_prioridad_enterado((select jsonb_agg(c) from jsonb_array_elements(r -> 'avisos') v,
                                      jsonb_array_elements(v -> 'claves') c)) = 3;
  assert app.fn_prioridad_enterado((select jsonb_agg(c) from jsonb_array_elements(r -> 'avisos') v,
                                      jsonb_array_elements(v -> 'claves') c)) = 0;
  assert app.prioritarios() -> 'avisos' = '[]'::jsonb;
  -- Una ronda futura no se puede dar por vista.
  assert app.fn_prioridad_enterado(jsonb_build_array(jsonb_build_object(
           'prioridad_id', pg_temp.k('ra'), 'ronda', 3, 'desde', now()))) = 0;
end $$;
-- Res Dos: el suyo dice «para mí».
select pg_temp.como('00000000-0000-0000-0000-0000000380d2');
do $$
declare r jsonb := app.prioritarios();
begin
  assert (pg_temp.pr(r, pg_temp.k('pb')) ->> 'para_mi')::boolean;
  assert (pg_temp.pr(r, pg_temp.k('pb')) ->> 'puedo_actuar')::boolean, 'el asignado puede actuar';
  assert not (pg_temp.pr(r, pg_temp.k('pnuevo')) ->> 'puedo_actuar')::boolean, 'el de Tres no es suyo';
  assert (pg_temp.pr(r, pg_temp.k('pa')) ->> 'puedo_actuar')::boolean, 'sin dirigir: la guardia activa';
  assert jsonb_array_length(r -> 'avisos') = 3;
end $$;
-- Res Tres (no está de guardia): no puede actuar sobre el que no se dirigió.
select pg_temp.como('00000000-0000-0000-0000-0000000380d4');
do $$
declare r jsonb := app.prioritarios();
begin
  assert not (pg_temp.pr(r, pg_temp.k('pa')) ->> 'puedo_actuar')::boolean, 'Tres no es de la guardia activa';
  assert (pg_temp.pr(r, pg_temp.k('pnuevo')) ->> 'para_mi')::boolean;
end $$;
-- El médico de base ve la cola, pero no recibe avisos.
select pg_temp.como('00000000-0000-0000-0000-0000000380d3');
do $$
declare r jsonb := app.prioritarios();
begin
  assert jsonb_array_length(r -> 'activos') = 3 and r -> 'avisos' = '[]'::jsonb;
  assert not (r ->> 'soy_residente')::boolean;
  assert pg_temp.error_de(format($q$select app.fn_prioridad_tomar(%L)$q$, pg_temp.k('ra'))) like '42501:%residente%',
    'el médico de base no toma';
end $$;

-- ── 4. Rondas con el instante inyectado: realerta solo a quien puede actuar ───
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000380d1');
do $$
declare
  t0 timestamptz := (select marcada_en from public.pendiente_prioridades where id = pg_temp.k('ra'));
  r jsonb;
begin
  -- Res Uno ya dio «Enterado» a la ronda 0: a los 59 min no le sale nada.
  r := app.prioritarios_en(t0 + interval '59 minutes');
  assert (pg_temp.pr(r, pg_temp.k('pa')) ->> 'ronda')::int = 0;
  assert r -> 'avisos' = '[]'::jsonb, '59 min: nada · ' || (r -> 'avisos')::text;
  -- A los 60 y 61: realerta de «pa» (Uno es de la guardia activa); no la de «pb» ni «pnuevo» (no son suyos).
  r := app.prioritarios_en(t0 + interval '61 minutes');
  assert jsonb_array_length(r -> 'avisos') = 1 and r -> 'avisos' -> 0 ->> 'clase' = 'realerta'
     and r -> 'avisos' -> 0 ->> 'prioridad_id' = pg_temp.k('ra')::text, (r -> 'avisos')::text;
  assert (r -> 'avisos' -> 0 ->> 'ronda')::int = 1;
  -- A los 125: ronda 2 (una sola hoja; no tres avisos).
  r := app.prioritarios_en(t0 + interval '125 minutes');
  assert (r -> 'avisos' -> 0 ->> 'ronda')::int = 2 and jsonb_array_length(r -> 'avisos') = 1;
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000380d4');
do $$
declare
  t0 timestamptz := (select marcada_en from public.pendiente_prioridades where id = pg_temp.k('ra'));
  r jsonb := app.prioritarios_en(t0 + interval '61 minutes');
  v jsonb;
begin
  -- Tres no vio nada: le toca la ronda 0 de «pa» (sin interrupción por hora: no es de la guardia)
  -- y la realerta del suyo («pnuevo», que lleva 59 min a esa hora: aún ronda 0).
  select x into v from jsonb_array_elements(r -> 'avisos') x where x ->> 'prioridad_id' = pg_temp.k('ra')::text;
  assert v ->> 'clase' = 'nuevo' and (v ->> 'ronda')::int = 0, v::text;
  r := app.prioritarios_en(t0 + interval '130 minutes');
  select x into v from jsonb_array_elements(r -> 'avisos') x where x ->> 'prioridad_id' = pg_temp.k('rnuevo')::text;
  assert v ->> 'clase' = 'realerta' and jsonb_array_length(v -> 'claves') = 2,
    'la realerta lleva también la ronda 0 que no vio · ' || v::text;
end $$;
-- El jefe no recibe la hoja (lo ve en «Mis prioritarios»), y la lectura del jefe dice quién lo vio.
select pg_temp.como('00000000-0000-0000-0000-0000000380f1');
do $$
declare r jsonb := app.prioritarios_en(now() + interval '61 minutes', true);
  a jsonb;
begin
  assert r -> 'avisos' = '[]'::jsonb;
  a := pg_temp.pr(r, pg_temp.k('pa'));
  assert (a -> 'vistos' ->> 'total')::int = 3 and (a -> 'vistos' ->> 'n')::int = 1, a -> 'vistos';
  assert a -> 'vistos' -> 'sin_ver' = '["Res Dos Prueba", "Res Tres Prueba"]'::jsonb, a -> 'vistos';
end $$;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000380d1');
do $$
begin
  assert pg_temp.error_de($q$select app.prioritarios_del_jefe()$q$) like '42501:%', 'solo el jefe';
  assert pg_temp.error_de($q$select app.prioritarios_en(now(), true)$q$) like '42501:%', 'nadie elige la hora';
end $$;

-- ── 5. «Voy yo»: el primero se lo queda; el segundo lee quién; no hay error ────
do $$
declare r jsonb;
begin
  r := app.fn_prioridad_tomar(pg_temp.k('ra'));
  assert (r ->> 'tomada')::boolean, r::text;
  -- Otra vez: idempotente.
  assert (app.fn_prioridad_tomar(pg_temp.k('ra')) ->> 'tomada')::boolean;
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000380d2');
do $$
declare r jsonb;
begin
  r := app.fn_prioridad_tomar(pg_temp.k('ra'));
  assert not (r ->> 'tomada')::boolean and r -> 'lo_tiene' ->> 'nombre' = 'Res Uno Prueba', r::text;
  assert (select count(*) from public.pendiente_tomas where soltada_en is null) = 1;
  -- Otro residente no dice «no se pudo» de lo que tiene Uno ni de lo dirigido a Tres.
  assert pg_temp.error_de(format($q$select app.fn_prioridad_no_se_pudo(%L, 'falta_material')$q$, pg_temp.k('ra')))
         like '42501:%', 'no es suyo';
  assert pg_temp.error_de(format($q$select app.fn_prioridad_no_se_pudo(%L, 'falta_material')$q$, pg_temp.k('rnuevo')))
         like '42501:%', 'dirigido a otro';
  -- Tras «Voy yo», quien puede actuar es quien lo tiene.
  assert not (pg_temp.pr(app.prioritarios(), pg_temp.k('pa')) ->> 'puedo_actuar')::boolean;
  -- Un residente puede tomar el dirigido a otro (la pantalla lo advierte): toma «pnuevo» de Tres.
  assert (app.fn_prioridad_tomar(pg_temp.k('rnuevo')) ->> 'tomada')::boolean;
end $$;

-- ── 6. «No se pudo»: motivo, suelta la toma, queda abierto hasta que el jefe decide ─
select pg_temp.como('00000000-0000-0000-0000-0000000380d1');
do $$
declare r jsonb;
  a jsonb;
begin
  assert pg_temp.error_de(format($q$select app.fn_prioridad_no_se_pudo(%L, 'porque si')$q$, pg_temp.k('ra')))
         like '22023:%motivo%';
  r := app.fn_prioridad_no_se_pudo(pg_temp.k('ra'), 'paciente_no_disponible', ' En tomografía ');
  assert (r ->> 'nuevo')::boolean;
  -- Repetir no duplica.
  assert not (app.fn_prioridad_no_se_pudo(pg_temp.k('ra'), 'otro') ->> 'nuevo')::boolean;
  a := pg_temp.pr(app.prioritarios(), pg_temp.k('pa'));
  assert a -> 'no_se_pudo' ->> 'motivo' = 'paciente_no_disponible' and a -> 'no_se_pudo' ->> 'nota' = 'En tomografía';
  assert a -> 'lo_tiene' = 'null'::jsonb, 'la toma se soltó';
  assert not (a ->> 'puedo_actuar')::boolean, 'con «no se pudo» abierto, decide el jefe';
  assert pg_temp.error_de(format($q$select app.fn_prioridad_tomar(%L)$q$, pg_temp.k('ra'))) like 'P0001:%jefe decide%';
  -- Un residente no decide por el jefe.
  assert pg_temp.error_de(format($q$select app.fn_prioridad_reintentar(%L)$q$, pg_temp.k('ra'))) like '42501:%';
  assert pg_temp.error_de(format($q$select app.fn_prioridad_dirigir(%L, null)$q$, pg_temp.k('ra'))) like '42501:%';
  assert pg_temp.error_de(format($q$select app.fn_prioridad_retirar(%L)$q$, pg_temp.k('ra'))) like '42501:%';
end $$;
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000380f1');
set local role authenticated;
do $$
begin
  assert (app.fn_prioridad_reintentar(pg_temp.k('ra')) ->> 'atendido')::boolean;
  assert (select decision from public.prioridad_no_se_pudo where prioridad_id = pg_temp.k('ra')) = 'reintentar';
  assert pg_temp.pr(app.prioritarios(), pg_temp.k('pa')) -> 'no_se_pudo' = 'null'::jsonb;
  -- Reasignar «pnuevo» (lo tenía Dos) a Uno: Dos lo suelta.
  perform app.fn_prioridad_dirigir(pg_temp.k('rnuevo'), '00000000-0000-0000-0000-0000000380c1');
  assert (select soltada_motivo from public.pendiente_tomas where pendiente_id = pg_temp.k('pnuevo')) = 'reasignada';
  assert pg_temp.pr(app.prioritarios(), pg_temp.k('pnuevo')) -> 'para' ->> 'nombre' = 'Res Uno Prueba';
end $$;
-- Reasignar vuelve a avisar a todos como ronda 0 («El jefe asignó …»): Res Dos ya había visto «pnuevo».
reset role;
select pg_temp.atrasar(pg_temp.k('rnuevo'), 5);
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000380d2');
do $$
declare r jsonb := app.prioritarios();
begin
  perform app.fn_prioridad_enterado((select jsonb_agg(c) from jsonb_array_elements(r -> 'avisos') v,
                                       jsonb_array_elements(v -> 'claves') c));
end $$;
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000380f1');
set local role authenticated;
select app.fn_prioridad_dirigir(pg_temp.k('rnuevo'), '00000000-0000-0000-0000-0000000380c4');
select pg_temp.como('00000000-0000-0000-0000-0000000380d2');
do $$
declare v jsonb;
begin
  select x into v from jsonb_array_elements(app.prioritarios() -> 'avisos') x
   where x ->> 'prioridad_id' = pg_temp.k('rnuevo')::text;
  assert v ->> 'clase' = 'asignado', 'reasignar avisa otra vez · ' || coalesce(v::text, 'nada');
end $$;

-- ── 7. Hecho por el camino de siempre; deshacer lo reactiva con su reloj ───────
select pg_temp.como('00000000-0000-0000-0000-0000000380d2');
do $$
declare t0 timestamptz := (select marcada_en from public.pendiente_prioridades where id = pg_temp.k('rb'));
  r jsonb;
  nuevo uuid;
begin
  perform app.fn_prioridad_tomar(pg_temp.k('rb'));
  perform app.fn_resolver_pendiente(pg_temp.k('pb'));
  assert pg_temp.pr(app.prioritarios(), pg_temp.k('pb')) is null, 'hecho: deja de estar activo';
  r := app.fn_deshacer_pendiente(pg_temp.k('pb'));
  nuevo := (r -> 'pendiente' ->> 'id')::uuid;
  assert nuevo <> pg_temp.k('pb');
  assert pg_temp.pr(app.prioritarios(), nuevo) ->> 'id' = pg_temp.k('rb')::text, 'deshacer lo reactiva';
  assert (select marcada_en from public.pendiente_prioridades where id = pg_temp.k('rb')) = t0, 'con su reloj';
  assert pg_temp.pr(app.prioritarios(), nuevo) -> 'para' ->> 'nombre' = 'Res Dos Prueba', 'y su asignación';
  perform pg_temp.guardar('pb', nuevo);
  perform app.fn_resolver_pendiente(nuevo);
end $$;
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000380f1');
do $$
declare r jsonb := app.prioritarios_en(now(), true);
begin
  assert jsonb_array_length(r -> 'del_dia') = 1 and r -> 'del_dia' -> 0 ->> 'pendiente_id' = pg_temp.k('pb')::text,
    'el jefe ve el hecho del día · ' || (r -> 'del_dia')::text;
  assert r -> 'del_dia' -> 0 -> 'cerrado_por' ->> 'nombre' = 'Res Dos Prueba';
  assert (r -> 'mes' ->> 'n')::int = 1;
end $$;

-- ── 8. La entrega de guardia suelta la toma: la guardia entrante dice su «Voy yo» ─
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000380d1');
select app.fn_prioridad_tomar(pg_temp.k('ra'));
reset role;
set local session_replication_role = replica;
update public.pendiente_tomas set tomada_en = tomada_en - interval '10 minutes'
 where pendiente_id = pg_temp.k('pa') and soltada_en is null;
set local session_replication_role = origin;
insert into public.entregas_guardia (unidad_id, servicio_id, clave_idempotencia, guardia_desde, entrega_por,
                                     recibe_id, pacientes, entregada_en)
values ('00000000-0000-0000-0000-0000000380a1', '00000000-0000-0000-0000-0000000380b1', gen_random_uuid(),
        app.guardia_desde(), '00000000-0000-0000-0000-0000000380c1', '00000000-0000-0000-0000-0000000380c2', 3,
        now() - interval '1 minute');
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000380d2');
do $$
begin
  assert pg_temp.pr(app.prioritarios(), pg_temp.k('pa')) -> 'lo_tiene' = 'null'::jsonb,
    'tras la entrega, nadie lo tiene: sigue fijo para la guardia entrante';
  assert (app.fn_prioridad_tomar(pg_temp.k('ra')) ->> 'tomada')::boolean, 'la entrante lo toma';
  assert (select soltada_motivo from public.pendiente_tomas
           where pendiente_id = pg_temp.k('pa') and persona_id = '00000000-0000-0000-0000-0000000380c1'
             and soltada_motivo = 'entrega') is not null;
end $$;

-- ── 9. Unidad B: no ve, no toma, no marca, no avisa nada de A (también por id directo) ─
select pg_temp.como('00000000-0000-0000-0000-0000000380d9');
do $$
begin
  assert not exists (select from public.pendiente_prioridades);
  assert not exists (select from public.pendiente_tomas);
  assert not exists (select from public.prioridad_no_se_pudo);
  assert not exists (select from public.prioridad_avisos_vistos);
  assert app.prioritarios() -> 'activos' = '[]'::jsonb and app.prioritarios() -> 'avisos' = '[]'::jsonb;
  assert pg_temp.error_de(format($q$select app.fn_prioridad_tomar(%L)$q$, pg_temp.k('ra'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_prioridad_no_se_pudo(%L, 'otro')$q$, pg_temp.k('ra'))) like 'P0002:%';
  assert app.fn_prioridad_enterado(jsonb_build_array(jsonb_build_object(
           'prioridad_id', pg_temp.k('ra'), 'ronda', 0, 'desde', now() - interval '1 minute'))) = 0,
    'no se da por enterado de lo de A';
  assert pg_temp.error_de($q$update public.pendiente_prioridades set retirada_en = now()$q$) like '42501:%';
  assert pg_temp.error_de($q$delete from public.pendiente_tomas$q$) like '42501:%';
end $$;
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000380f2');
set local role authenticated;
do $$
begin
  assert app.es_jefe();
  assert pg_temp.error_de(format($q$select app.fn_prioridad_marcar(%L)$q$, pg_temp.k('pc'))) like 'P0002:%',
    'el jefe vecino no marca en A';
  assert pg_temp.error_de(format($q$select app.fn_pendiente_prioritario_crear(%L, 'otro', 'x')$q$, pg_temp.k('a')))
         like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_prioridad_dirigir(%L, '00000000-0000-0000-0000-0000000380c9')$q$,
           pg_temp.k('ra'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_prioridad_retirar(%L)$q$, pg_temp.k('ra'))) like 'P0002:%';
  assert app.prioritarios_del_jefe() -> 'activos' = '[]'::jsonb;
  assert app.prioritarios_del_jefe() -> 'del_dia' = '[]'::jsonb;
end $$;

-- ── 10. Quitar prioridad: el pendiente sigue abierto como uno más ──────────────
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000380f1');
set local role authenticated;
do $$
declare v1 text := app.prioritarios_version();
begin
  assert (app.fn_prioridad_retirar(pg_temp.k('ra')) ->> 'retirada')::boolean;
  assert not (app.fn_prioridad_retirar(pg_temp.k('ra')) ->> 'retirada')::boolean, 'dos veces: nada';
  assert pg_temp.pr(app.prioritarios(), pg_temp.k('pa')) is null;
  assert (select estado from public.pendientes where id = pg_temp.k('pa')) = 'abierto';
  assert (select count(*) from public.pendiente_tomas where pendiente_id = pg_temp.k('pa') and soltada_en is null) = 0;
  assert app.prioritarios_version() <> v1, 'la versión cambia';
  -- Se puede volver a marcar (otra fila, reloj nuevo).
  assert (app.fn_prioridad_marcar(pg_temp.k('pa')) ->> 'nueva')::boolean;
end $$;
reset role;
do $$
begin
  -- Filas fijas: ni el dueño de la tabla cambia la marca, la toma o un visto.
  begin
    update public.pendiente_prioridades set marcada_en = now() where id = pg_temp.k('rb');
    raise exception 'debió fallar: reloj';
  exception when others then if sqlerrm like 'debió fallar%' then raise; end if;
  end;
  begin
    update public.pendiente_prioridades set retirada_en = now() + interval '1 minute' where id = pg_temp.k('ra');
    raise exception 'debió fallar: retirar dos veces';
  exception when others then if sqlerrm like 'debió fallar%' then raise; end if;
  end;
  begin
    update public.prioridad_avisos_vistos set ronda = 9;
    raise exception 'debió fallar: visto';
  exception when others then if sqlerrm like 'debió fallar%' then raise; end if;
  end;
  begin
    update public.pendiente_tomas set persona_id = '00000000-0000-0000-0000-0000000380c4' where soltada_en is not null;
    raise exception 'debió fallar: toma';
  exception when others then if sqlerrm like 'debió fallar%' then raise; end if;
  end;
  -- Un pendiente de otro servicio no se marca (ni por el dueño de la tabla).
  begin
    insert into public.pendiente_prioridades (unidad_id, servicio_id, pendiente_id, estancia_id, marcada_por)
    values ('00000000-0000-0000-0000-0000000380a2', '00000000-0000-0000-0000-0000000380b2', pg_temp.k('pc'),
            pg_temp.k('c'), '00000000-0000-0000-0000-0000000380e2');
    raise exception 'debió fallar: otro servicio';
  exception when others then if sqlerrm like 'debió fallar%' then raise; end if;
  end;
end $$;

-- ── 11. Sin sesión: nada ───────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como(null);
do $$
begin
  assert not exists (select from public.pendiente_prioridades);
  assert pg_temp.error_de($q$select app.prioritarios()$q$) like '42501:%';
  assert pg_temp.error_de($q$select app.prioritarios_version()$q$) like '42501:%';
  assert pg_temp.error_de(format($q$select app.fn_prioridad_tomar(%L)$q$, pg_temp.k('rb'))) like '42501:%';
end $$;
reset role;

rollback;
