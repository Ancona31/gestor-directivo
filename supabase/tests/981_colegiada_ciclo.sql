-- Pruebas de 0981–0983 (Quirófano, etapa 4: el ciclo de la colegiada). Dos unidades:
--   A (a1): Ortopedia A (b1, anfitrión) y Cirugía A (b3, otro servicio inquilino).
--   B (a2): Ortopedia B (b2, anfitrión), la vecina.
-- Sesiones: jefe del anfitrión (f1, moderador de fábrica), su suplente (f4), jefa de Cirugía A (f3),
-- moderador nombrado sin jefatura (c7/f7, médico de base de Cirugía A), médico de base (d5),
-- residente (d6), médico de la colegiada (dc), asistente de la colegiada (de), proveedor (db),
-- kiosko (d9), sin sesión; en B, su jefe (f2, moderador de B) y un residente (d8).
-- 0. Forma: RLS forzada, solo lectura, auditoría, aviso en vivo, privilegios, firmas sin unidad.
-- 1. Lo de fábrica: una junta jueves 12:00, semana siguiente completa, carga lunes 08:00, límite 15:00.
-- 2. Quién ve: lectura directa y app.estado_colegiada por cada sesión; quién no, 42501.
-- 3. Configurar juntas: solo el moderador; reglas (días seguidos, sin encimarse, apertura antes,
--    límite después, versión, la última no se quita).
-- 4. Fase derivada (app.fase_ciclo) y permisos efectivos (app.colegiada_permisos_de).
-- 5. Tarea unidad por unidad: abre a su hora (ni antes ni retroactiva, ni en pausa), no duplica,
--    avisa una vez si no se cerró y hay propuestas; el error de una unidad no detiene a la otra.
-- 6. Controles: iniciar, mover, abrir antes, pausar, cerrar (autoriza lo propuesto de SUS días y de
--    SU unidad; al cerrar abre el siguiente si abre «al cerrar»).
-- 7. La vecina no ve ni toca nada de A (lectura y cada función con ids de A).
-- 8. Huella y aviso en vivo sin datos de pacientes.
-- Ninguna prueba depende de la hora del día: las horas se arman con app.instante_en_unidad a partir
-- del lunes de la unidad, o alrededor de now() cuando la prueba es de la fase vigente.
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
create or replace function pg_temp.mensaje_de(consulta text) returns text
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return sqlerrm;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000000981' || n)::uuid $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true),
         set_config('request.jwt.claims', '', true)
$$;
create or replace function pg_temp.cuenta(usuario uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', usuario::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true)
$$;
create or replace function pg_temp.sesion(via text, quien text) returns void
language plpgsql as $$
begin
  if quien is null then
    perform pg_temp.como(null);
  elsif via = 'cuenta' then
    perform pg_temp.cuenta(pg_temp.u(quien));
  else
    perform pg_temp.como(pg_temp.u(quien));
  end if;
end $$;
create temp table ids (k text primary key, v uuid);
create temp table dias (unidad text primary key, hoy date, lunes date);
create or replace function pg_temp.id(k text) returns uuid language sql stable as $$ select v from ids where ids.k = id.k $$;
create or replace function pg_temp.lunes(unidad text) returns date language sql stable as $$ select d.lunes from dias d where d.unidad = lunes.unidad $$;
-- Un instante «día + minuto» en la zona de la unidad (interna: como postgres).
create or replace function pg_temp.en(unidad text, fecha date, minuto integer) returns timestamptz
language sql stable security definer as $$ select app.instante_en_unidad(pg_temp.u(unidad), fecha, minuto) $$;
create or replace function pg_temp.junta(unidad text) returns uuid
language sql stable security definer as $$
  select j.id from public.colegiada_juntas j where j.unidad_id = pg_temp.u(unidad) and j.quitada_en is null
   order by j.orden, j.id limit 1
$$;

-- Realtime: el de Supabase si está; si no, el sustituto (se va con el rollback).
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
    assert app.instalar_en_vivo_quirofano(), 'la política se instala con Realtime presente';
  end if;
end $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B', 'America/Tijuana');
insert into dias select x, app.hoy_de_la_unidad(pg_temp.u(x)), app.lunes_de(app.hoy_de_la_unidad(pg_temp.u(x)))
  from unnest(array['a1', 'a2']) x;
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b3'), pg_temp.u('a1'), 'Cirugía A', 'cirugia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 4, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'), pg_temp.u('b3'));
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), false from unnest(array['f1', 'f2', 'f3', 'f4', 'f7']) x;
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), true from unnest(array['d5', 'd6', 'd8', 'd9', 'db', 'dc', 'de']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e3'), pg_temp.u('a1'), pg_temp.u('b3'), 'jefe', 'Jefa Cirugía A', pg_temp.u('f3')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Suplente Cuatro', pg_temp.u('f4')),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Cinco', null),
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b3'), 'medico_base', 'Moderador Siete', pg_temp.u('f7')),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Seis', null),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Residente Ocho', null),
  (pg_temp.u('ca'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Colegiada Diez', null),
  (pg_temp.u('ce'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_asistente', 'Asistente Doce', null),
  (pg_temp.u('cb'), pg_temp.u('a1'), pg_temp.u('b1'), 'proveedor', 'Proveedor Once', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), '97000004'),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '97000005'),
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b3'), '97000007');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'R2'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'R2');
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta)
  select pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c4'), d.hoy - 2, d.hoy + 30 from dias d where d.unidad = 'a1';
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre) values
  (pg_temp.u('ca'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Urología'),
  (pg_temp.u('ce'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_asistente', 'Almacén');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d5'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c5'), true, false, 'pin', true),
  (pg_temp.u('d6'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c6'), true, false, 'pin', true),
  (pg_temp.u('d8'), pg_temp.u('b2'), pg_temp.u('a2'), 'personal', pg_temp.u('c8'), true, false, 'pin', true),
  (pg_temp.u('dc'), pg_temp.u('b1'), pg_temp.u('a1'), 'colegiada', pg_temp.u('ca'), true, false, 'pin', true),
  (pg_temp.u('de'), pg_temp.u('b1'), pg_temp.u('a1'), 'colegiada', pg_temp.u('ce'), true, false, 'pin', true),
  (pg_temp.u('db'), pg_temp.u('b1'), pg_temp.u('a1'), 'proveedor', pg_temp.u('cb'), true, false, 'pin', true);
insert into privado.enlaces_acceso (id, servicio_id, unidad_id, ambito, token_hash, revocado_en)
  values (pg_temp.u('e9'), pg_temp.u('b1'), pg_temp.u('a1'), 'kiosko', sha256(convert_to('kiosko-970', 'UTF8')), now());
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, enlace_id, origen)
  values (pg_temp.u('d9'), pg_temp.u('b1'), pg_temp.u('a1'), 'kiosko', pg_temp.u('e9'), 'enlace');
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values (pg_temp.u('a2'), pg_temp.u('b2'));
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on ids to authenticated;
grant select on dias to authenticated;

-- ── 0. Forma y privilegios ──────────────────────────────────────────────────────────────────────
do $$
declare
  t text;
  f text;
begin
  foreach t in array array['colegiada_juntas', 'colegiada_pausas', 'colegiada_ciclos'] loop
    assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = ('public.' || t)::regclass), t;
    assert has_table_privilege('authenticated', 'public.' || t, 'SELECT'), t;
    assert not has_table_privilege('authenticated', 'public.' || t, 'INSERT'), t;
    assert not has_table_privilege('authenticated', 'public.' || t, 'UPDATE'), t;
    assert not has_table_privilege('authenticated', 'public.' || t, 'DELETE'), t;
    assert not has_table_privilege('anon', 'public.' || t, 'SELECT'), t;
    assert not has_table_privilege('service_role', 'public.' || t, 'DELETE'), t;
    assert exists (select from pg_trigger where tgname = 'quirofano' and tgrelid = ('public.' || t)::regclass), t;
    assert exists (select from pg_trigger where tgname = 'auditar' and tgrelid = ('public.' || t)::regclass), t;
    assert (select bool_and(polcmd = 'r' and pg_get_expr(polqual, polrelid) like '%unidad_quirofano()%'
                            and pg_get_expr(polqual, polrelid) like '%ve_colegiada()%')
              from pg_policy where polrelid = ('public.' || t)::regclass), t;
  end loop;
  foreach f in array array['app.fn_guardar_junta(uuid, jsonb, integer, jsonb, uuid)', 'app.fn_quitar_junta(uuid, integer, jsonb, uuid)',
                           'app.fn_pausar_colegiada(boolean)', 'app.fn_abrir_ciclo(uuid, date)',
                           'app.fn_mover_junta(uuid, timestamptz, integer, jsonb, uuid)', 'app.fn_iniciar_junta(uuid, integer)',
                           'app.fn_cerrar_colegiada(uuid, integer)', 'app.estado_colegiada()'] loop
    assert has_function_privilege('authenticated', f, 'EXECUTE'), f;
    assert not has_function_privilege('anon', f, 'EXECUTE'), f;
    assert not has_function_privilege('service_role', f, 'EXECUTE'), f;
    assert (select prosecdef and proconfig is not null from pg_proc where oid = f::regprocedure), f;
  end loop;
  foreach f in array array['app.colegiada_al_dia(uuid, timestamptz)', 'app.colegiada_al_dia_todas()',
                           'app.colegiada_regla_carga(uuid, date, boolean)', 'app.colegiada_proximo(uuid, uuid, timestamptz)',
                           'app.colegiada_abrir_interna(uuid, colegiada_juntas, date, timestamptz, uuid)',
                           'app.colegiada_servicio_de_persona(uuid, uuid)'] loop
    assert not has_function_privilege('authenticated', f, 'EXECUTE'), f;
  end loop;
  -- Ninguna función de la sesión recibe la unidad ni el servicio.
  assert not exists (select from pg_proc p
                      where p.pronamespace = 'app'::regnamespace
                        and p.proname in ('fn_guardar_junta', 'fn_quitar_junta', 'fn_pausar_colegiada', 'fn_abrir_ciclo',
                                          'fn_mover_junta', 'fn_iniciar_junta', 'fn_cerrar_colegiada', 'estado_colegiada')
                        and exists (select from unnest(p.proargnames) a where a in ('p_unidad', 'p_servicio', 'p_anfitrion')));
end $$;

-- ── 1. Estreno y lo de fábrica ──────────────────────────────────────────────────────────────────
set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  -- Sin quirófano estrenado no hay ciclo que configurar.
  assert (app.estado_colegiada() ->> 'estrenado')::boolean is false;
  assert app.estado_colegiada() -> 'juntas' = '[]';
  assert pg_temp.error_de($q$select app.fn_guardar_junta(null, '{}', null)$q$) in ('42501', 'P0001');
  perform app.fn_estrenar_quirofano();
  perform pg_temp.cuenta(pg_temp.u('f2'));
  perform app.fn_estrenar_quirofano();
end $$;
reset role;
-- El moderador nombrado de A: médico de base de Cirugía A, sin jefatura.
insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id)
  values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c7'), pg_temp.u('b3'));
do $$
begin
  assert (select count(*) from public.colegiada_juntas where unidad_id = pg_temp.u('a1')) = 1;
  assert (select count(*) from public.colegiada_juntas where unidad_id = pg_temp.u('a2')) = 1;
  assert (select format('%s %s %s %s %s %s %s %s', dia_semana, to_char(hora, 'HH24:MI'), rango_dias, apertura,
                        apertura_dia, to_char(apertura_hora, 'HH24:MI'), to_char(limite_hora, 'HH24:MI'), servicio_id = pg_temp.u('b1'))
            from public.colegiada_juntas where unidad_id = pg_temp.u('a1'))
         = '4 12:00 {0,1,2,3,4,5,6} dia 1 08:00 15:00 t';
  insert into ids values ('ja', pg_temp.junta('a1')), ('jb', pg_temp.junta('a2'));
  -- Nada se abre al estrenar: lo abre la tarea a su hora.
  assert not exists (select from public.colegiada_ciclos where unidad_id in (pg_temp.u('a1'), pg_temp.u('a2')));
  -- Puras.
  assert app.rango_dias_valido('{0,1,2,3,4,5,6}') and app.rango_dias_valido('{3,4,5,6}') and app.rango_dias_valido('{6}');
  assert not app.rango_dias_valido('{0,2}') and not app.rango_dias_valido('{}') and not app.rango_dias_valido('{6,7}')
     and not app.rango_dias_valido('{2,1}') and not app.rango_dias_valido('{1,1}');
  assert app.lunes_de('2026-12-10') = '2026-12-07' and app.lunes_de('2026-12-13') = '2026-12-07'
     and app.lunes_de('2026-12-07') = '2026-12-07';
  assert app.minutos_de('12:30') = 750;
  -- Horario: la junta del jueves de la semana de L reparte la semana siguiente.
  assert (select format('%s %s', h.semana, h.rango) from public.colegiada_juntas j
            cross join lateral app.colegiada_horario(pg_temp.u('a1'), j, '2026-12-07') h where j.id = pg_temp.id('ja'))
         = '2026-12-14 [2026-12-14,2026-12-21)';
  assert (select h.junta_en = pg_temp.en('a1', '2026-12-10', 720) and h.carga_desde = pg_temp.en('a1', '2026-12-07', 480)
                 and h.limite_en = pg_temp.en('a1', '2026-12-10', 900)
            from public.colegiada_juntas j cross join lateral app.colegiada_horario(pg_temp.u('a1'), j, '2026-12-07') h
           where j.id = pg_temp.id('ja'));
end $$;

-- ── 2. Quién ve ─────────────────────────────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  r record;
  e jsonb;
begin
  -- Ven: moderador de fábrica, suplente, jefa de otro servicio, moderador nombrado, colegiada.
  -- E4C (0990): el médico de la colegiada ya trae su servicio del hospital (su origen en Acceso,
  -- «Urología», coincide con URO); antes el stub de Q4A le daba nulo.
  for r in select * from (values
      ('cuenta', 'f1', 'jefe', true, true), ('cuenta', 'f4', 'suplente', false, true),
      ('cuenta', 'f3', 'jefe', false, true), ('cuenta', 'f7', 'moderador', true, false),
      ('como', 'dc', 'colegiada_medico', false, true), ('como', 'de', 'colegiada_asistente', false, false))
      x (via, quien, grupo, moderador, con_servicio) loop
    perform pg_temp.sesion(r.via, r.quien);
    assert app.ve_colegiada(), r.quien;
    e := app.estado_colegiada();
    assert e ->> 'grupo' = r.grupo and (e ->> 'moderador')::boolean = r.moderador, format('%s: %s', r.quien, e);
    assert (e ->> 'estrenado')::boolean and jsonb_array_length(e -> 'juntas') = 1, r.quien;
    assert e -> 'juntas' -> 0 ->> 'id' = pg_temp.id('ja')::text, r.quien;
    assert (e ->> 'servicio_hospital_id' is not null) = r.con_servicio, format('%s: %s', r.quien, e ->> 'servicio_hospital_id');
    assert (e -> 'permisos' ->> 'configurar')::boolean = r.moderador, r.quien;
    assert (select count(*) from public.colegiada_juntas) = 1, r.quien;
    assert (select count(*) from public.colegiada_juntas where unidad_id = pg_temp.u('a2')) = 0, r.quien;
  end loop;
  -- Sin ciclo: por abrir, y el próximo ya se conoce.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  e := app.estado_colegiada();
  assert e ->> 'fase' = 'por_abrir' and e -> 'vigente' = 'null' and e -> 'ciclos' = '[]', e::text;
  assert e -> 'proximo' ->> 'junta_id' = pg_temp.id('ja')::text, e::text;
  assert (e -> 'proximo' ->> 'semana')::date in (pg_temp.lunes('a1') + 7, pg_temp.lunes('a1') + 14), e::text;
  assert (e ->> 'siguiente_cambio_en')::timestamptz > now(), e::text;
  -- No ven: médico de base, residente (decisión del 11-dic), proveedor, kiosko, sin sesión.
  for r in select * from (values ('como', 'd5'), ('como', 'd6'), ('como', 'db'), ('como', 'd9'), ('como', null))
                         x (via, quien) loop
    perform pg_temp.sesion(r.via, r.quien);
    assert not coalesce(app.ve_colegiada(), false), coalesce(r.quien, 'sin sesión');
    assert pg_temp.error_de('select app.estado_colegiada()') = '42501', coalesce(r.quien, 'sin sesión');
    assert (select count(*) from public.colegiada_juntas) = 0, coalesce(r.quien, 'sin sesión');
    assert (select count(*) from public.colegiada_ciclos) = 0, coalesce(r.quien, 'sin sesión');
    assert (select count(*) from public.colegiada_pausas) = 0, coalesce(r.quien, 'sin sesión');
  end loop;
  -- La vecina ve solo lo suyo.
  perform pg_temp.cuenta(pg_temp.u('f2'));
  e := app.estado_colegiada();
  assert (e ->> 'moderador')::boolean and e -> 'juntas' -> 0 ->> 'id' = pg_temp.id('jb')::text;
  assert (select count(*) from public.colegiada_juntas) = 1
     and (select count(*) from public.colegiada_juntas where unidad_id = pg_temp.u('a1')) = 0;
  perform pg_temp.como(pg_temp.u('d8'));
  assert pg_temp.error_de('select app.estado_colegiada()') = '42501';
end $$;

-- ── 3. Configurar las juntas ────────────────────────────────────────────────────────────────────
do $$
declare
  r record;
  c text;
  v integer;
  j2 uuid;
begin
  -- Solo el moderador.
  for r in select * from (values ('cuenta', 'f4'), ('cuenta', 'f3'), ('como', 'd5'), ('como', 'd6'),
                                 ('como', 'dc'), ('como', 'de'), ('como', 'db'), ('como', 'd9'), ('como', null))
                         x (via, quien) loop
    perform pg_temp.sesion(r.via, r.quien);
    foreach c in array array[
        format($q$select app.fn_guardar_junta(%L, '{"hora": "11:00"}', null)$q$, pg_temp.id('ja')),
        $q$select app.fn_guardar_junta(null, '{}', null)$q$,
        format('select app.fn_quitar_junta(%L, null)', pg_temp.id('ja')),
        'select app.fn_pausar_colegiada(true)',
        'select app.fn_abrir_ciclo(null)',
        format('select app.fn_iniciar_junta(%L, null)', gen_random_uuid()),
        format('select app.fn_mover_junta(%L, now() + interval ''1 day'', null)', gen_random_uuid()),
        format('select app.fn_cerrar_colegiada(%L, null)', gen_random_uuid())] loop
      assert pg_temp.error_de(c) = '42501', format('%s: %s', coalesce(r.quien, 'sin sesión'), c);
    end loop;
  end loop;

  perform pg_temp.cuenta(pg_temp.u('f1'));
  v := (select version from public.colegiada_juntas where id = pg_temp.id('ja'));
  -- Cambiar el rango a lunes a viernes; versión vieja = PT409.
  assert app.fn_guardar_junta(pg_temp.id('ja'), '{"rango": [0, 1, 2, 3, 4]}', v) = pg_temp.id('ja');
  assert pg_temp.error_de(format($q$select app.fn_guardar_junta(%L, '{"hora": "11:00"}', %s)$q$, pg_temp.id('ja'), v)) = 'PT409';
  -- Otra junta: nace con los días libres (sábado y domingo), lunes 12:00.
  j2 := app.fn_guardar_junta(null, '{}', null);
  insert into ids values ('j2', j2);
  assert (select format('%s %s %s', dia_semana, to_char(hora, 'HH24:MI'), rango_dias) from public.colegiada_juntas where id = j2)
         = '1 12:00 {5,6}';
  -- Reglas.
  assert pg_temp.mensaje_de(format($q$select app.fn_guardar_junta(%L, '{"rango": [4, 5]}', null)$q$, j2))
         = 'Esos días ya los reparte otra junta: ajusta uno de los rangos';
  assert pg_temp.error_de(format($q$select app.fn_guardar_junta(%L, '{"rango": [5, 6, 4]}', null)$q$, j2)) = '22023';
  assert pg_temp.error_de(format($q$select app.fn_guardar_junta(%L, '{"rango": [0, 2]}', null)$q$, j2)) = '22023';
  assert pg_temp.error_de(format($q$select app.fn_guardar_junta(%L, '{"dia": 6}', null)$q$, j2)) = '22023';
  assert pg_temp.error_de(format($q$select app.fn_guardar_junta(%L, '{"hora": "doce"}', null)$q$, j2)) = '22023';
  assert pg_temp.mensaje_de(format($q$select app.fn_guardar_junta(%L, '{"apertura_dia": 2}', null)$q$, j2))
         = 'La carga debe abrir antes de la junta';
  assert pg_temp.mensaje_de(format($q$select app.fn_guardar_junta(%L, '{"limite_hora": "11:00"}', null)$q$, j2))
         = 'La hora límite debe ser después de la hora de la junta';
  assert pg_temp.mensaje_de($q$select app.fn_guardar_junta(null, '{}', null)$q$)
         = 'Todos los días ya los reparte otra junta: ajusta su rango primero';
  -- «Al cerrar la junta anterior» quita el día y la hora de apertura.
  perform app.fn_guardar_junta(j2, '{"apertura": "al_cerrar", "dia": 2, "hora": "09:00", "limite_hora": "13:30"}', null);
  assert (select format('%s %s %s %s %s', apertura, apertura_dia, apertura_hora, dia_semana, to_char(limite_hora, 'HH24:MI'))
            from public.colegiada_juntas where id = j2) = 'al_cerrar <NULL> <NULL> 2 13:30'
         or (select apertura = 'al_cerrar' and apertura_dia is null and apertura_hora is null and dia_semana = 2
               from public.colegiada_juntas where id = j2);
  -- El moderador nombrado (sin jefatura) también configura.
  perform pg_temp.cuenta(pg_temp.u('f7'));
  assert app.es_moderador();
  perform app.fn_guardar_junta(j2, '{"hora": "10:00"}', null);
  -- Quitar: la otra sí; la última no.
  perform app.fn_quitar_junta(j2, null);
  assert pg_temp.mensaje_de(format('select app.fn_quitar_junta(%L, null)', pg_temp.id('ja')))
         = 'Debe quedar al menos una junta. Para que no abra la colegiada, usa la pausa';
  assert pg_temp.error_de(format($q$select app.fn_guardar_junta(%L, '{}', null)$q$, j2)) = 'P0002';
  -- Volver a lo de fábrica (semana completa) para lo que sigue.
  perform app.fn_guardar_junta(pg_temp.id('ja'), '{"rango": [0, 1, 2, 3, 4, 5, 6]}', null);
end $$;
reset role;

-- ── 4. Fase derivada y permisos efectivos ───────────────────────────────────────────────────────
do $$
declare
  t0 timestamptz := '2026-12-07 14:00+00';
  p jsonb;
begin
  -- carga_desde = t0, junta = t0 + 3 días, límite = junta + 3 h.
  assert app.fase_ciclo(t0, t0 + interval '3 days', t0 + interval '3 days 3 hours', null, false, t0 - interval '1 minute') = 'por_abrir';
  assert app.fase_ciclo(t0, t0 + interval '3 days', t0 + interval '3 days 3 hours', null, false, t0) = 'carga';
  assert app.fase_ciclo(t0, t0 + interval '3 days', t0 + interval '3 days 3 hours', null, false, t0 + interval '3 days') = 'en_sesion';
  assert app.fase_ciclo(t0, t0 + interval '3 days', t0 + interval '3 days 3 hours', null, false, t0 + interval '3 days 3 hours') = 'congelada';
  assert app.fase_ciclo(t0, t0 + interval '3 days', t0 + interval '3 days 3 hours', null, true, t0 + interval '1 day') = 'pausada';
  assert app.fase_ciclo(t0, t0 + interval '3 days', t0 + interval '3 days 3 hours', t0, true, t0 + interval '9 days') = 'cerrada';
  -- Moderador: todo, en cualquier fase.
  p := app.colegiada_permisos_de('en_sesion', true, 'jefe', null);
  assert p = '{"cargar": true, "mover": true, "solicitar_cambio": false, "solo_ve": false, "motivo": null}', p::text;
  -- Jefe o médico de la colegiada con su servicio: carga y mueve solo en la carga; pide cambios al cierre.
  p := app.colegiada_permisos_de('carga', false, 'suplente', gen_random_uuid());
  assert (p ->> 'cargar')::boolean and (p ->> 'mover')::boolean and not (p ->> 'solo_ve')::boolean and p ->> 'motivo' is null;
  p := app.colegiada_permisos_de('en_sesion', false, 'jefe', gen_random_uuid());
  assert not (p ->> 'cargar')::boolean and (p ->> 'solo_ve')::boolean
     and p ->> 'motivo' = 'Durante la junta solo el moderador agrega y mueve en salas colegiadas.';
  p := app.colegiada_permisos_de('congelada', false, 'colegiada_medico', gen_random_uuid());
  assert p ->> 'motivo' = 'La carga está congelada hasta que el moderador cierre la colegiada.';
  p := app.colegiada_permisos_de('cerrada', false, 'jefe', gen_random_uuid());
  assert (p ->> 'solicitar_cambio')::boolean and not (p ->> 'solo_ve')::boolean and not (p ->> 'cargar')::boolean;
  p := app.colegiada_permisos_de('pausada', false, 'jefe', gen_random_uuid());
  assert (p ->> 'solo_ve')::boolean and p ->> 'motivo' like 'La colegiada está en pausa%';
  -- Sin servicio del hospital, o asistente: solo ve.
  p := app.colegiada_permisos_de('carga', false, 'colegiada_medico', null);
  assert (p ->> 'solo_ve')::boolean and p ->> 'motivo' = 'Aún no tienes un servicio del hospital en la colegiada.';
  p := app.colegiada_permisos_de('carga', false, 'colegiada_asistente', gen_random_uuid());
  assert (p ->> 'solo_ve')::boolean and not (p ->> 'cargar')::boolean;
  p := app.colegiada_permisos_de('carga', false, null, null);
  assert (p ->> 'solo_ve')::boolean;
end $$;

-- ── 5. Tarea programada ─────────────────────────────────────────────────────────────────────────
-- La junta de A de dentro de dos semanas (L = lunes + 14): carga desde el lunes L 08:00, junta el
-- jueves L+3 12:00, límite 15:00; cubre la semana L+7.
do $$
declare
  l date := pg_temp.lunes('a1') + 14;
  c public.colegiada_ciclos;
begin
  -- Un minuto antes de la apertura: nada.
  assert app.colegiada_al_dia(pg_temp.u('a1'), pg_temp.en('a1', l, 479)) = 0;
  -- A la hora: abre una, con sus horas y su rango.
  assert app.colegiada_al_dia(pg_temp.u('a1'), pg_temp.en('a1', l, 480)) = 1;
  select * into c from public.colegiada_ciclos where unidad_id = pg_temp.u('a1');
  assert c.semana = l + 7 and c.rango = daterange(l + 7, l + 14) and c.junta_id = pg_temp.id('ja');
  assert c.carga_desde = pg_temp.en('a1', l, 480) and c.junta_en = pg_temp.en('a1', l + 3, 720)
     and c.limite_en = pg_temp.en('a1', l + 3, 900) and not c.abierta_manual and c.abierta_por is null;
  assert c.servicio_id = pg_temp.u('b1');
  insert into ids values ('c1', c.id);
  -- Otra corrida no duplica; la vecina no recibe nada.
  assert app.colegiada_al_dia(pg_temp.u('a1'), pg_temp.en('a1', l, 600)) = 0;
  assert (select count(*) from public.colegiada_ciclos where unidad_id = pg_temp.u('a1')) = 1;
  assert not exists (select from public.colegiada_ciclos where unidad_id = pg_temp.u('a2'));
  -- Después de su ventana entera (pasó la hora límite), no se abre retroactiva.
  assert app.colegiada_al_dia(pg_temp.u('a2'), pg_temp.en('a2', pg_temp.lunes('a2') + 17, 1000)) = 0;
  assert not exists (select from public.colegiada_ciclos where unidad_id = pg_temp.u('a2'));
  -- En la ventana de B (su hora local, Tijuana): abre la de B.
  assert app.colegiada_al_dia(pg_temp.u('a2'), pg_temp.en('a2', pg_temp.lunes('a2') + 14, 481)) = 1;
  assert (select carga_desde = pg_temp.en('a2', pg_temp.lunes('a2') + 14, 480) from public.colegiada_ciclos where unidad_id = pg_temp.u('a2'));
end $$;

-- En pausa no abre; el error de una unidad no detiene a la otra.
do $$
declare
  l date := pg_temp.lunes('a1') + 21;
begin
  insert into public.colegiada_pausas (unidad_id, servicio_id) values (pg_temp.u('a1'), pg_temp.u('b1'));
  assert app.colegiada_al_dia(pg_temp.u('a1'), pg_temp.en('a1', l, 480)) = 0;
  update public.colegiada_pausas set hasta = now() where unidad_id = pg_temp.u('a1') and hasta is null;

  -- Para que la tarea real (con now()) tenga algo que abrir en las dos unidades sin depender de la
  -- hora: su junta abre «al cerrar la anterior» y la que cubre la semana que viene se cerró hace
  -- un minuto (sembrada como postgres, sin pasar por la app).
  update public.colegiada_juntas set apertura = 'al_cerrar', apertura_dia = null, apertura_hora = null
   where id in (pg_temp.id('ja'), pg_temp.id('jb'));
  insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en,
                                       limite_en, cerrada_en, cerrada_por)
  select pg_temp.u(x.un), pg_temp.u(x.sv), pg_temp.id(x.j), pg_temp.lunes(x.un) + 7,
         daterange(pg_temp.lunes(x.un) + 7, pg_temp.lunes(x.un) + 14), now() - interval '3 days',
         now() - interval '3 hours', now() - interval '1 hour', now() - interval '1 minute', pg_temp.u(x.e)
    from (values ('a1', 'b1', 'ja', 'e1'), ('a2', 'b2', 'jb', 'e2')) x (un, sv, j, e);
  -- B falla al abrir (disparador de la prueba): A abre igual.
  create function pg_temp.falla_b() returns trigger language plpgsql as $f$
  begin
    if new.unidad_id = pg_temp.u('a2') then
      raise exception 'falla de prueba en B';
    end if;
    return new;
  end $f$;
  create trigger zz_falla_b before insert on public.colegiada_ciclos for each row execute function pg_temp.falla_b();
  assert app.colegiada_al_dia_todas() >= 1;
  assert exists (select from public.colegiada_ciclos
                  where unidad_id = pg_temp.u('a1') and semana = pg_temp.lunes('a1') + 14 and carga_desde <= now());
  assert (select count(*) from public.colegiada_ciclos where unidad_id = pg_temp.u('a2')) = 2;
  drop trigger zz_falla_b on public.colegiada_ciclos;
  assert app.colegiada_al_dia(pg_temp.u('a2'), now()) = 1;
  -- De vuelta a lo de fábrica.
  update public.colegiada_juntas set apertura = 'dia', apertura_dia = 1, apertura_hora = '08:00'
   where id in (pg_temp.id('ja'), pg_temp.id('jb'));
end $$;

-- ── 6. Controles manuales y cierre ──────────────────────────────────────────────────────────────
-- El ciclo de A que cubre la semana L+14 (lo abrió la tarea): se pone alrededor de now() para
-- probar la fase vigente (carga, junta en una hora, límite en tres).
do $$
begin
  update public.colegiada_ciclos
     set carga_desde = now() - interval '2 hours', junta_en = now() + interval '1 hour',
         limite_en = now() + interval '3 hours'
   where unidad_id = pg_temp.u('a1') and semana = pg_temp.lunes('a1') + 14;
  insert into ids select 'c2', id from public.colegiada_ciclos
   where unidad_id = pg_temp.u('a1') and semana = pg_temp.lunes('a1') + 14;
end $$;
-- Una sala y propuestas de otros servicios: dos en A dentro de sus días, una en A fuera, una en B.
set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  insert into ids values ('sa', app.fn_guardar_sala(null, '{"nombre": "Sala Colegiada A"}', null));
  perform pg_temp.cuenta(pg_temp.u('f2'));
  insert into ids values ('sb', app.fn_guardar_sala(null, '{"nombre": "Sala Colegiada B"}', null));
end $$;
reset role;
do $$
declare
  l date := pg_temp.lunes('a1') + 14;
  lb date := pg_temp.lunes('a2') + 14;
  x record;
begin
  for x in select * from (values ('11', '21', 'a1', 'b1', 'sa', l + 1, 'URO'), ('12', '22', 'a1', 'b1', 'sa', l + 2, 'GyO'),
                                 ('13', '23', 'a1', 'b1', 'sa', l + 8, 'URO'), ('14', '24', 'a2', 'b2', 'sb', lb + 1, 'URO'))
                    v (k, p, un, sv, sala, fecha, ab) loop
    insert into public.cirugias_otros_servicios (id, unidad_id, servicio_id, servicio_hospital_id, paciente_nombre)
    values (pg_temp.u(x.k), pg_temp.u(x.un), pg_temp.u(x.sv),
            (select h.id from public.servicios_hospital h where h.unidad_id = pg_temp.u(x.un) and h.abreviatura = x.ab),
            'Paciente Prueba ' || x.k);
    insert into public.programaciones_quirofano (id, unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno,
                                                 inicio, fin, cirugia_otro_id, estado)
    values (pg_temp.u(x.p), pg_temp.u(x.un), pg_temp.u(x.sv),
            (select h.id from public.servicios_hospital h where h.unidad_id = pg_temp.u(x.un) and h.abreviatura = x.ab),
            pg_temp.id(x.sala), x.fecha, 'matutino', pg_temp.en(x.un, x.fecha, 540), pg_temp.en(x.un, x.fecha, 600),
            pg_temp.u(x.k), 'propuesta');
  end loop;
end $$;

set local role authenticated;
do $$
declare
  e jsonb;
  c jsonb;
  v integer;
  t timestamptz;
begin
  -- Carga: el suplente y la jefa de Cirugía cargan (su servicio opera); la colegiada solo ve.
  perform pg_temp.cuenta(pg_temp.u('f4'));
  e := app.estado_colegiada();
  assert e ->> 'fase' = 'carga' and e -> 'vigente' ->> 'id' = pg_temp.id('c2')::text, e::text;
  assert (e -> 'permisos' ->> 'cargar')::boolean and not (e -> 'permisos' ->> 'cerrar')::boolean, e::text;
  assert (e -> 'vigente' ->> 'propuestas')::int = 2, e::text;
  assert (e -> 'vigente' ->> 'desde')::date = pg_temp.lunes('a1') + 14
     and (e -> 'vigente' ->> 'hasta')::date = pg_temp.lunes('a1') + 20, e::text;
  perform pg_temp.cuenta(pg_temp.u('f3'));
  assert (app.estado_colegiada() -> 'permisos' ->> 'cargar')::boolean;
  -- E4C: el médico de la colegiada carga lo de su servicio (ya no solo ve).
  perform pg_temp.como(pg_temp.u('dc'));
  e := app.estado_colegiada();
  assert (e -> 'permisos' ->> 'cargar')::boolean and not (e -> 'permisos' ->> 'solo_ve')::boolean
     and e -> 'vigente' ->> 'fase' = 'carga', e::text;
  -- Sin empezar la junta no se cierra.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.mensaje_de(format('select app.fn_cerrar_colegiada(%L, null)', pg_temp.id('c2')))
         = 'La junta aún no empieza: iníciala para poder cerrarla';
  e := app.estado_colegiada();
  assert (e -> 'permisos' ->> 'iniciar')::boolean and (e -> 'permisos' ->> 'abrir')::boolean, e::text;
  -- Mover la junta: al pasado no; después del último día no; a una hora futura sí (el límite se corre igual).
  assert pg_temp.error_de(format('select app.fn_mover_junta(%L, now() - interval ''1 minute'', null)', pg_temp.id('c2'))) = 'P0001';
  assert pg_temp.mensaje_de(format('select app.fn_mover_junta(%L, %L, null)', pg_temp.id('c2'),
                                   pg_temp.en('a1', pg_temp.lunes('a1') + 20, 60)))
         = 'La junta debe ser antes del último día que reparte';
  t := date_trunc('minute', now()) + interval '2 hours';
  c := app.fn_mover_junta(pg_temp.id('c2'), t, null);
  assert (c ->> 'junta_en')::timestamptz = t and (c ->> 'limite_en')::timestamptz = t + interval '2 hours'
     and (c ->> 'junta_movida')::boolean and c ->> 'fase' = 'carga', c::text;
  -- Iniciar ahora: «En sesión»; el suplente ya no carga.
  v := (c ->> 'version')::int;
  assert pg_temp.error_de(format('select app.fn_iniciar_junta(%L, %s)', pg_temp.id('c2'), v - 1)) = 'PT409';
  c := app.fn_iniciar_junta(pg_temp.id('c2'), v);
  assert c ->> 'fase' = 'en_sesion', c::text;
  assert pg_temp.error_de(format('select app.fn_iniciar_junta(%L, null)', pg_temp.id('c2'))) = 'P0001';
  perform pg_temp.cuenta(pg_temp.u('f4'));
  e := app.estado_colegiada();
  assert e ->> 'fase' = 'en_sesion' and not (e -> 'permisos' ->> 'cargar')::boolean
     and e -> 'permisos' ->> 'motivo' = 'Durante la junta solo el moderador agrega y mueve en salas colegiadas.', e::text;
  assert pg_temp.error_de(format('select app.fn_cerrar_colegiada(%L, null)', pg_temp.id('c2'))) = '42501';
  -- Pausa: lo abierto queda en pausa y no se cierra; reanudar.
  perform pg_temp.cuenta(pg_temp.u('f7'));
  assert (app.fn_pausar_colegiada(true) ->> 'pausada')::boolean;
  assert (app.fn_pausar_colegiada(true) ->> 'pausada')::boolean, 'idempotente';
  e := app.estado_colegiada();
  assert e ->> 'fase' = 'pausada' and e -> 'pausa' ->> 'por' = 'Moderador Siete' and e -> 'proximo' = 'null', e::text;
  assert pg_temp.mensaje_de(format('select app.fn_cerrar_colegiada(%L, null)', pg_temp.id('c2')))
         = 'La colegiada está en pausa: reanúdala para cerrarla';
  assert pg_temp.mensaje_de('select app.fn_abrir_ciclo(null)') = 'La colegiada está en pausa: reanúdala para abrir la carga';
  assert not (app.fn_pausar_colegiada(false) ->> 'pausada')::boolean;
  -- Cerrar (moderador nombrado): se autorizan las dos propuestas de esos días en A, no la de fuera ni la de B.
  c := app.fn_cerrar_colegiada(pg_temp.id('c2'), null);
  assert (c ->> 'autorizadas')::int = 2 and c ->> 'lote' is not null and c -> 'siguiente_ciclo_id' = 'null', c::text;
  assert pg_temp.mensaje_de(format('select app.fn_cerrar_colegiada(%L, null)', pg_temp.id('c2'))) = 'Esa colegiada ya se cerró';
  assert pg_temp.mensaje_de(format('select app.fn_mover_junta(%L, now() + interval ''1 hour'', null)', pg_temp.id('c2')))
         = 'Esa colegiada ya se cerró';
  e := app.estado_colegiada();
  assert e -> 'vigente' ->> 'fase' = 'cerrada' and e -> 'vigente' ->> 'cerrada_por' = 'Moderador Siete'
     and (e -> 'vigente' ->> 'propuestas')::int = 0, e::text;
  perform pg_temp.cuenta(pg_temp.u('f4'));
  e := app.estado_colegiada();
  assert (e -> 'permisos' ->> 'solicitar_cambio')::boolean
     and e -> 'permisos' ->> 'motivo' = 'La colegiada ya se cerró: para cambiar algo, solicita el cambio.', e::text;
  -- Abrir antes: la semana siguiente que falte.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  c := app.fn_abrir_ciclo(null);
  assert (c ->> 'abierta_manual')::boolean and c ->> 'fase' = 'carga' and (c ->> 'semana')::date > pg_temp.lunes('a1'), c::text;
  insert into ids values ('c3', (c ->> 'id')::uuid);
end $$;
reset role;
do $$
begin
  -- Lo autorizado: programada, con su ciclo y su cambio «autorizada» en un mismo lote.
  assert (select string_agg(id::text || ':' || estado || ':' || coalesce(ciclo_id = pg_temp.id('c2'), false), ',' order by id)
            from public.programaciones_quirofano where id in (pg_temp.u('21'), pg_temp.u('22'), pg_temp.u('23'), pg_temp.u('24')))
         = format('%s:programada:true,%s:programada:true,%s:propuesta:false,%s:propuesta:false',
                  pg_temp.u('21'), pg_temp.u('22'), pg_temp.u('23'), pg_temp.u('24'));
  assert (select count(distinct lote) = 1 and count(*) = 2 and bool_and(antes ->> 'estado' = 'propuesta' and despues ->> 'estado' = 'programada')
                 and bool_and(por = pg_temp.u('c7'))
            from public.programacion_cambios where tipo = 'autorizada' and unidad_id = pg_temp.u('a1'));
  assert not exists (select from public.programacion_cambios where tipo = 'autorizada' and unidad_id = pg_temp.u('a2'));
  -- Lo cerrado no se reabre ni a mano.
  assert pg_temp.error_de(format('update public.colegiada_ciclos set cerrada_en = null, cerrada_por = null where id = %L', pg_temp.id('c2'))) = 'P0001';
  assert pg_temp.error_de(format('update public.colegiada_ciclos set semana = semana + 7 where id = %L', pg_temp.id('c3'))) = 'P0001';
end $$;

-- Al cerrar abre el siguiente cuando la junta abre «al cerrar la anterior».
do $$
declare
  c jsonb;
  l date := pg_temp.lunes('a1');
begin
  update public.colegiada_juntas set apertura = 'al_cerrar', apertura_dia = null, apertura_hora = null
   where id = pg_temp.id('ja');
  -- El abierto a mano (c3) se pone en sesión alrededor de now().
  update public.colegiada_ciclos set carga_desde = now() - interval '2 hours', junta_en = now() - interval '1 hour',
                                     limite_en = now() + interval '1 hour'
   where id = pg_temp.id('c3');
  perform set_config('role', 'authenticated', true);
  perform pg_temp.cuenta(pg_temp.u('f1'));
  c := app.fn_cerrar_colegiada(pg_temp.id('c3'), null);
  assert c -> 'siguiente_ciclo_id' <> 'null', c::text;
  perform set_config('role', 'none', true);
  assert (select abierta_por is null and carga_desde <= now() and semana = (select semana + 7 from public.colegiada_ciclos where id = pg_temp.id('c3'))
            from public.colegiada_ciclos where id = (c ->> 'siguiente_ciclo_id')::uuid);
  insert into ids values ('c4', (c ->> 'siguiente_ciclo_id')::uuid);
end $$;
reset role;

-- Aviso: pasó la hora límite sin cerrar y hay propuestas → una vez, al jefe del anfitrión y al
-- moderador nombrado; sin propuestas, nada.
do $$
declare
  t timestamptz;
begin
  update public.colegiada_ciclos set carga_desde = now() - interval '3 days', junta_en = now() - interval '5 hours',
                                     limite_en = now() - interval '2 hours'
   where id = pg_temp.id('c4');
  -- Sin propuestas en sus días: no avisa.
  perform app.colegiada_al_dia(pg_temp.u('a1'), now());
  assert (select aviso_sin_cerrar_en is null from public.colegiada_ciclos where id = pg_temp.id('c4'));
  -- Con una propuesta en sus días: avisa una vez.
  insert into public.cirugias_otros_servicios (id, unidad_id, servicio_id, servicio_hospital_id, paciente_nombre)
  values (pg_temp.u('15'), pg_temp.u('a1'), pg_temp.u('b1'),
          (select h.id from public.servicios_hospital h where h.unidad_id = pg_temp.u('a1') and h.abreviatura = 'URO'), 'Paciente Prueba 15');
  insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, inicio, fin,
                                               cirugia_otro_id, estado)
  select pg_temp.u('a1'), pg_temp.u('b1'), h.id, pg_temp.id('sa'), lower(c.rango), 'matutino',
         pg_temp.en('a1', lower(c.rango), 540), pg_temp.en('a1', lower(c.rango), 600), pg_temp.u('15'), 'propuesta'
    from public.colegiada_ciclos c, public.servicios_hospital h
   where c.id = pg_temp.id('c4') and h.unidad_id = pg_temp.u('a1') and h.abreviatura = 'URO';
  perform app.colegiada_al_dia(pg_temp.u('a1'), now());
  perform app.colegiada_al_dia(pg_temp.u('a1'), now());
  assert (select aviso_sin_cerrar_en is not null from public.colegiada_ciclos where id = pg_temp.id('c4'));
  assert (select count(*) from public.notificaciones where tipo = 'colegiada_sin_cerrar' and recurso_id = pg_temp.id('c4')) = 2;
  assert exists (select from public.notificaciones where tipo = 'colegiada_sin_cerrar' and servicio_id = pg_temp.u('b1')
                    and destinatario_id is null and cuerpo like 'La junta del % pasó de las % sin cerrarse.%');
  assert exists (select from public.notificaciones where tipo = 'colegiada_sin_cerrar' and servicio_id = pg_temp.u('b3')
                    and destinatario_id = pg_temp.u('c7'));
  assert not exists (select from public.notificaciones where tipo = 'colegiada_sin_cerrar' and unidad_id = pg_temp.u('a2'));
  -- Nada se autorizó solo; la fase es «congelada».
  assert (select estado from public.programaciones_quirofano where cirugia_otro_id = pg_temp.u('15')) = 'propuesta';
  assert (select app.fase_ciclo(carga_desde, junta_en, limite_en, cerrada_en, false, now()) from public.colegiada_ciclos
           where id = pg_temp.id('c4')) = 'congelada';
  -- Regla para Q4B: la fecha de ese ciclo está congelada; fuera de los ciclos, por abrir.
  assert (select app.colegiada_regla_carga(pg_temp.u('a1'), lower(rango), false) from public.colegiada_ciclos where id = pg_temp.id('c4'))
         = jsonb_build_object('ciclo_id', pg_temp.id('c4'), 'fase', 'congelada', 'puede', false,
                              'motivo', 'La carga está congelada hasta que el moderador cierre la colegiada.');
  assert (select (app.colegiada_regla_carga(pg_temp.u('a1'), lower(rango), true) ->> 'puede')::boolean
            from public.colegiada_ciclos where id = pg_temp.id('c4'));
  assert app.colegiada_regla_carga(pg_temp.u('a1'), pg_temp.lunes('a1') + 400, false) ->> 'fase' = 'por_abrir';
  assert app.colegiada_regla_carga(pg_temp.u('a2'), (select lower(rango) from public.colegiada_ciclos where id = pg_temp.id('c4')), false)
         ->> 'ciclo_id' is distinct from pg_temp.id('c4')::text;
end $$;

-- ── 7. La vecina no ve ni toca nada de A ────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  c text;
  e jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert app.es_moderador();
  foreach c in array array[
      format($q$select app.fn_guardar_junta(%L, '{"hora": "09:00"}', null)$q$, pg_temp.id('ja')),
      format('select app.fn_quitar_junta(%L, null)', pg_temp.id('ja')),
      format('select app.fn_abrir_ciclo(%L)', pg_temp.id('ja')),
      format('select app.fn_iniciar_junta(%L, null)', pg_temp.id('c4')),
      format('select app.fn_mover_junta(%L, now() + interval ''1 hour'', null)', pg_temp.id('c4')),
      format('select app.fn_cerrar_colegiada(%L, null)', pg_temp.id('c4'))] loop
    assert pg_temp.error_de(c) = 'P0002', c;
  end loop;
  e := app.estado_colegiada();
  assert not exists (select from jsonb_array_elements(e -> 'ciclos') x
                      where (x ->> 'id')::uuid in (pg_temp.id('c1'), pg_temp.id('c2'), pg_temp.id('c3'), pg_temp.id('c4'))), e::text;
  assert (select count(*) from public.colegiada_ciclos where unidad_id = pg_temp.u('a1')) = 0;
  assert (select count(*) from public.colegiada_pausas where unidad_id = pg_temp.u('a1')) = 0;
  -- La pausa de B no toca a A.
  perform app.fn_pausar_colegiada(true);
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert app.estado_colegiada() -> 'pausa' = 'null';
  -- Escritura directa: nadie.
  assert pg_temp.error_de(format('update public.colegiada_juntas set hora = ''09:00'' where id = %L', pg_temp.id('ja'))) = '42501';
  assert pg_temp.error_de(format('insert into public.colegiada_pausas (unidad_id, servicio_id) values (%L, %L)', pg_temp.u('a1'), pg_temp.u('b1'))) = '42501';
end $$;
reset role;
do $$
begin
  -- El moderador de B no dejó huella en A.
  assert not exists (select from public.colegiada_pausas where unidad_id = pg_temp.u('a1') and hasta is null);
  assert (select count(*) from public.colegiada_juntas where unidad_id = pg_temp.u('a1') and quitada_en is null) = 1;
  assert (select count(*) from public.colegiada_ciclos where unidad_id = pg_temp.u('a1') and cerrada_en is null) = 2; -- c1 y c4
end $$;

-- ── 8. Huella y aviso en vivo ───────────────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  ha text;
  hb text;
  d date;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  d := pg_temp.lunes('a1');
  ha := app.quirofano_version(d, d + 6);
  perform pg_temp.cuenta(pg_temp.u('f2'));
  hb := app.quirofano_version(d, d + 6);
  perform pg_temp.cuenta(pg_temp.u('f1'));
  -- (Todo corre en una transacción: el xmin no cambia; una fila nueva sí mueve la huella.)
  perform app.fn_pausar_colegiada(true);
  assert app.quirofano_version(d, d + 6) <> ha, 'la pausa cambió la huella de A';
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert app.quirofano_version(d, d + 6) = hb, 'la huella de B no cambia por A';
end $$;
reset role;
do $$
begin
  assert exists (select from realtime.messages where topic = 'quirofano:' || pg_temp.u('a1'));
  assert exists (select from realtime.messages where topic = 'quirofano:' || pg_temp.u('a2'));
  assert not exists (select from realtime.messages where topic like 'quirofano:%' and payload::text like '%Paciente%');
end $$;

rollback;
