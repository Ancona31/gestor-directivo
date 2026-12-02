-- Pruebas de 0351: en la computadora compartida del piso «Mi vista» se guarda por persona, igual
-- que en el teléfono. Quien la desbloquea lee y guarda la SUYA (la misma fila que en su teléfono);
-- al «Terminar» no queda nada a la vista; quien la desbloquea después no ve la del anterior. Dos
-- unidades (cada una con su computadora del piso): la vecina no ve ni toca nada. Sin depender de
-- la hora.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.debe_fallar(consulta text, motivo text) returns void
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return;
  end;
  raise exception 'Debió fallar: %', motivo;
end $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
-- Desbloquear una computadora del piso con el nombre de alguien (como el nombre + PIN de 0081).
create or replace function pg_temp.desbloquear(sesion uuid, persona uuid) returns void
language sql as $$
  update public.sesiones_dispositivo set personal_declarado_id = persona where id = sesion;
  insert into privado.actividad_sesiones (sesion_id, actividad_en, desbloqueada_en)
  values (sesion, now(), now())
  on conflict (sesion_id) do update set actividad_en = now(), desbloqueada_en = now(), bloqueada_en = null;
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- Unidad A (b1): Res Uno (e1, teléfono d1), Res Dos (e2, teléfono d2), computadora del piso d3.
-- Unidad B (b2): Res Vecino (e9) y su computadora del piso d5.
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000351a1', 'Hospital piso A'),
  ('00000000-0000-0000-0000-0000000351a2', 'Hospital piso B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000351b1', '00000000-0000-0000-0000-0000000351a1', 'Ortopedia piso A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000351b2', '00000000-0000-0000-0000-0000000351a2', 'Ortopedia piso B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id)
select id, unidad_id from public.servicios where id::text like '00000000-0000-0000-0000-0000000351b%';
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000351d' || i)::uuid, true from unnest(array[1, 2, 3, 5]) i;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000351e1', '00000000-0000-0000-0000-0000000351a1',
   '00000000-0000-0000-0000-0000000351b1', 'residente', 'Res Piso Uno'),
  ('00000000-0000-0000-0000-0000000351e2', '00000000-0000-0000-0000-0000000351a1',
   '00000000-0000-0000-0000-0000000351b1', 'residente', 'Res Piso Dos'),
  ('00000000-0000-0000-0000-0000000351e9', '00000000-0000-0000-0000-0000000351a2',
   '00000000-0000-0000-0000-0000000351b2', 'residente', 'Res Piso Vecino');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
select p.id, p.unidad_id, p.servicio_id, 'R1' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000351e%';
create temp table enl as select
  app.crear_enlace_persona('00000000-0000-0000-0000-0000000351e1') as uno,
  app.crear_enlace_persona('00000000-0000-0000-0000-0000000351e2') as dos,
  app.crear_enlace_piso('00000000-0000-0000-0000-0000000351b1') as piso_a,
  app.crear_enlace_piso('00000000-0000-0000-0000-0000000351b2') as piso_b;
select (app.canjear_enlace((select uno from enl), '00000000-0000-0000-0000-0000000351d1', null, null)).id;
select (app.canjear_enlace((select dos from enl), '00000000-0000-0000-0000-0000000351d2', null, null)).id;
select (app.canjear_enlace((select piso_a from enl), '00000000-0000-0000-0000-0000000351d3', null, null)).id;
select (app.canjear_enlace((select piso_b from enl), '00000000-0000-0000-0000-0000000351d5', null, null)).id;
select pg_temp.desbloquear('00000000-0000-0000-0000-0000000351d3', '00000000-0000-0000-0000-0000000351e2');
select pg_temp.desbloquear('00000000-0000-0000-0000-0000000351d5', '00000000-0000-0000-0000-0000000351e9');
grant execute on all functions in schema pg_temp to public;

do $$
begin
  assert (select compartida from public.sesiones_dispositivo where id = '00000000-0000-0000-0000-0000000351d3');
  assert (select count(*) from pg_policies where schemaname = 'public' and tablename = 'vistas_de_censo') = 1;
  assert not has_function_privilege('authenticated', 'app.persona_vista_censo(uuid)', 'EXECUTE');
end $$;

-- ── 1. Res Dos en la computadora del piso: guarda y lee la suya ────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000351d3');
set local role authenticated;
do $$
declare r jsonb;
begin
  r := app.fn_mi_vista_censo();
  assert r = '{"vista": null, "pestana": "oficial", "editable": true}', 'piso, Res Dos: ' || r::text;
  perform app.fn_guardar_vista_censo('{"ocultas": ["labs"], "colapsadas": ["diagnostico"]}');
  perform app.fn_guardar_pestana_censo('mi_vista');
  r := app.fn_mi_vista_censo();
  assert r #> '{vista,colapsadas}' = '["diagnostico"]' and r ->> 'pestana' = 'mi_vista', r::text;
  assert (select personal_id from public.vistas_de_censo) = '00000000-0000-0000-0000-0000000351e2';
end $$;
reset role;

-- ── 2. En su teléfono, Res Dos ve la MISMA vista; Res Uno no la ve ────────────
select pg_temp.como('00000000-0000-0000-0000-0000000351d2');
set local role authenticated;
do $$
declare r jsonb := app.fn_mi_vista_censo();
begin
  assert r #> '{vista,colapsadas}' = '["diagnostico"]' and r ->> 'pestana' = 'mi_vista', 'teléfono: ' || r::text;
end $$;
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000351d1');
set local role authenticated;
do $$
begin
  assert not exists (select from public.vistas_de_censo), 'Res Uno no ve la de Res Dos';
  assert app.fn_mi_vista_censo() -> 'vista' = 'null'::jsonb;
end $$;
reset role;

-- ── 3. «Terminar» en la computadora: bloqueada, nada a la vista ni se guarda ──
select pg_temp.como('00000000-0000-0000-0000-0000000351d3');
set local role authenticated;
select app.fn_bloquear_ahora();
do $$
begin
  assert app.servicio_id() is null, 'bloqueada';
  assert not exists (select from public.vistas_de_censo), 'bloqueada no ve la del anterior';
end $$;
select pg_temp.debe_fallar($q$select app.fn_mi_vista_censo()$q$, 'bloqueada no lee');
select pg_temp.debe_fallar($q$select app.fn_guardar_vista_censo('{"ocultas": []}')$q$, 'bloqueada no guarda');
reset role;

-- ── 4. Res Uno desbloquea la misma computadora: la suya, no la de Res Dos ─────
select pg_temp.desbloquear('00000000-0000-0000-0000-0000000351d3', '00000000-0000-0000-0000-0000000351e1');
select pg_temp.como('00000000-0000-0000-0000-0000000351d3');
set local role authenticated;
do $$
declare r jsonb;
begin
  assert not exists (select from public.vistas_de_censo), 'no ve la de Res Dos';
  r := app.fn_mi_vista_censo();
  assert r = '{"vista": null, "pestana": "oficial", "editable": true}', 'piso, Res Uno: ' || r::text;
  perform app.fn_guardar_vista_censo('{"ocultas": ["hb"]}');
  assert (select count(*) from public.vistas_de_censo) = 1;
  assert (select personal_id from public.vistas_de_censo) = '00000000-0000-0000-0000-0000000351e1';
end $$;
select pg_temp.debe_fallar($q$update public.vistas_de_censo set vista = null$q$, 'nada directo');
reset role;

-- ── 5. Unidad B: su computadora del piso no ve ni toca nada de A ──────────────
select pg_temp.como('00000000-0000-0000-0000-0000000351d5');
set local role authenticated;
do $$
begin
  assert app.servicio_id() = '00000000-0000-0000-0000-0000000351b2';
  assert not exists (select from public.vistas_de_censo), 'la vecina no ve las de A';
  assert app.fn_mi_vista_censo() -> 'vista' = 'null'::jsonb;
  perform app.fn_guardar_vista_censo('{"ocultas": ["edad"]}');
  assert (select servicio_id from public.vistas_de_censo) = '00000000-0000-0000-0000-0000000351b2';
end $$;
select pg_temp.debe_fallar($q$delete from public.vistas_de_censo$q$, 'vecina delete directo');
reset role;

-- ── 6. Quedó una fila por persona, cada una en su servicio ────────────────────
do $$
begin
  assert (select count(*) from public.vistas_de_censo where servicio_id = '00000000-0000-0000-0000-0000000351b1') = 2;
  assert (select count(*) from public.vistas_de_censo where servicio_id = '00000000-0000-0000-0000-0000000351b2') = 1;
  assert (select vista from public.vistas_de_censo where personal_id = '00000000-0000-0000-0000-0000000351e2')
         = '{"ocultas": ["labs"], "colapsadas": ["diagnostico"]}', 'la de Res Dos sigue igual';
end $$;

rollback;
