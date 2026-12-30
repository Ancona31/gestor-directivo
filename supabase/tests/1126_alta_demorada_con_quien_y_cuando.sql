-- Pruebas de 1126: alta demorada guardada, con quién y cuándo (p20).
-- 1. Egreso sin ambulancia «No, hay que pedirla»: alta demorada «Sin ambulancia» con quién y cuándo
--    y UN «Solicitar ambulancia»; repetirlo no crea otro pendiente ni otro intervalo.
-- 2. «Ya se pidió»: cierra ese pendiente y anota quién y cuándo se pidió; repetir no lo mueve.
-- 3. El embudo de alta demorada también deja quién y cuándo; el egreso sin ambulancia sobre otra
--    causa (papeleo) la cambia a «Sin ambulancia». El texto viejo «Sin ambulancia para traslado» es
--    la misma causa: no se reescribe ni duplica.
-- 4. Egresar con la ambulancia disponible sigue cerrando todo.
-- Dos unidades: la vecina no ve las demoras de A ni puede egresar a sus pacientes.
begin;
\ir lib/computadora_del_piso.sql
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.rechazo(consulta text) returns text
language plpgsql as $$
declare v_estado text;
begin
  begin
    execute consulta;
  exception when others then
    get stacked diagnostics v_estado = returned_sqlstate;
    return v_estado;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
-- Ingresa y lo deja «listo para alta» (Actualizar hoy · Ya puede irse).
create or replace function pg_temp.listo(nombre text, nss text) returns uuid
language plpgsql as $$
declare v uuid;
begin
  v := (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1990OR', p_requiere_protocolo => false,
    p_diagnostico_texto => 'Fractura de prueba', p_comorbilidades => '{}', p_sin_alergias_conocidas => true,
    p_anticoagulante => false) ->> 'estancia_id')::uuid;
  perform app.fn_actualizacion_diaria(p_estancia => v, p_valor => 'puede_irse');
  return v;
end $$;
create or replace function pg_temp.sin_ambulancia(est uuid, respuesta text) returns jsonb
language sql as $$
  select app.fn_egresar_censo(p_estancia => est, p_tipo => 'alta', p_medio => 'ambulancia', p_ambulancia => respuesta)
$$;
-- Lecturas como dueño (sin RLS).
create or replace function pg_temp.estancia(e uuid) returns public.estancias
language sql security definer as $$ select * from public.estancias where id = e $$;
create or replace function pg_temp.abierto(e uuid) returns public.estancia_estados
language sql security definer as $$ select * from public.estancia_estados where estancia_id = e and hasta is null $$;
create or replace function pg_temp.intervalos(e uuid) returns integer
language sql security definer as $$ select count(*)::integer from public.estancia_estados where estancia_id = e $$;
create or replace function pg_temp.ambulancias(e uuid, estado public.estado_pendiente) returns integer
language sql security definer as $$
  select count(*)::integer from public.pendientes
   where estancia_id = e and tipo = 'solicitar_ambulancia' and pendientes.estado = $2
$$;
create or replace function pg_temp.nota_ambulancia(e uuid) returns text
language sql security definer as $$
  select string_agg(cierre_nota, ' | ') from public.pendientes
   where estancia_id = e and tipo = 'solicitar_ambulancia' and estado = 'resuelto'
$$;
-- La demora de una estancia en la lectura de la sesión.
create or replace function pg_temp.demora(e uuid) returns jsonb
language sql as $$
  select x from jsonb_array_elements(app.demoras_de_alta()) x where (x ->> 'estancia_id')::uuid = e
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre, zona_horaria) values
  ('00000000-0000-0000-0000-0000001126a1', 'Hospital demoras A', 'America/Merida'),
  ('00000000-0000-0000-0000-0000001126a2', 'Hospital demoras B', 'America/Hermosillo');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000001126b1', '00000000-0000-0000-0000-0000001126a1', 'Ortopedia demoras A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000001126b2', '00000000-0000-0000-0000-0000001126a2', 'Ortopedia demoras B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 10, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000001126b%';
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000001126d' || n)::uuid, true from unnest(array[1, 2, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000001126c1', '00000000-0000-0000-0000-0000001126a1', '00000000-0000-0000-0000-0000001126b1', 'residente', 'Res Uno Demoras'),
  ('00000000-0000-0000-0000-0000001126c2', '00000000-0000-0000-0000-0000001126a1', '00000000-0000-0000-0000-0000001126b1', 'residente', 'Res Dos Demoras'),
  ('00000000-0000-0000-0000-0000001126c9', '00000000-0000-0000-0000-0000001126a2', '00000000-0000-0000-0000-0000001126b2', 'residente', 'Res Vecino Demoras');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, case when p.id::text like '%c1' then 'R2' else 'R1' end
  from public.personal p where p.id::text like '00000000-0000-0000-0000-0000001126c%';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000001126b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000001126b2') as b;
select (app.canjear_enlace((select a from tok), ('00000000-0000-0000-0000-0000001126d' || n)::uuid, null, null)).id
  from unnest(array[1, 2]) n;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000001126d9', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

-- ── 0. Privilegios ─────────────────────────────────────────────────────────────
do $$
begin
  assert has_function_privilege('authenticated', 'app.demoras_de_alta()', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.demoras_de_alta()', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.es_sin_ambulancia(text)', 'EXECUTE');
  assert app.es_sin_ambulancia('Sin ambulancia') and app.es_sin_ambulancia(' sin ambulancia para traslado ');
  assert not app.es_sin_ambulancia('Papeleo') and not app.es_sin_ambulancia(null);
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000001126d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000001126c9');
select pg_temp.guardar('vecina', pg_temp.listo('Vecina Demoras', '1126000009'));
select pg_temp.sin_ambulancia(pg_temp.k('vecina'), 'no_solicitada');

select pg_temp.como('00000000-0000-0000-0000-0000001126d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000001126c1');

-- ── 1. «No, hay que pedirla»: quién, cuándo y un solo pendiente ───────────────
do $$
declare
  e uuid := pg_temp.guardar('amb', pg_temp.listo('Ambulancia Demoras', '1126000001'));
  r jsonb;
  h public.estancia_estados;
  n integer;
  d jsonb;
begin
  r := pg_temp.sin_ambulancia(e, 'no_solicitada');
  assert (r ->> 'egresado')::boolean = false, 'sin ambulancia no egresa';
  assert (pg_temp.estancia(e)).estado = 'alta_demorada';
  assert (pg_temp.estancia(e)).estado_motivo = 'Sin ambulancia';
  h := pg_temp.abierto(e);
  assert h.estado = 'alta_demorada' and h.motivo = 'Sin ambulancia';
  assert h.marcado_por = '00000000-0000-0000-0000-0000001126c1', 'quién la marcó: la persona de la sesión';
  assert h.marcado_en is not null and h.marcado_en <= now(), 'cuándo la marcó';
  assert h.ambulancia_pedida_por is null and h.ambulancia_pedida_en is null;
  assert pg_temp.ambulancias(e, 'abierto') = 1, 'un «Solicitar ambulancia»';
  n := pg_temp.intervalos(e);

  -- Repetir no crea otro pendiente ni otro intervalo, ni mueve el sello.
  r := pg_temp.sin_ambulancia(e, 'no_solicitada');
  assert (r ->> 'egresado')::boolean = false;
  assert pg_temp.ambulancias(e, 'abierto') = 1, 'repetir no duplica el pendiente';
  assert pg_temp.intervalos(e) = n, 'repetir no duplica el estado';
  assert (pg_temp.abierto(e)).marcado_en = h.marcado_en, 'repetir no mueve el sello';

  -- La lectura de la sesión: causa, quién (con grado) y cuándo.
  d := pg_temp.demora(e);
  assert d ->> 'motivo' = 'Sin ambulancia', d::text;
  assert d #>> '{por,nombre}' = 'Res Uno Demoras' and d #>> '{por,grado}' = 'R2', d::text;
  assert (d ->> 'marcada_en')::timestamptz = h.marcado_en;
  assert d ->> 'zona' = 'America/Merida';
  assert d -> 'ambulancia_pedida_por' = 'null'::jsonb;
  assert pg_temp.demora(pg_temp.k('vecina')) is null, 'A no ve la demora de B';
end $$;

-- ── 2. «Ya se pidió» (otra persona): cierra el pendiente y anota quién y cuándo ─
select pg_temp.como('00000000-0000-0000-0000-0000001126d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000001126c2');
do $$
declare
  e uuid := pg_temp.k('amb');
  n integer := pg_temp.intervalos(e);
  h public.estancia_estados;
  d jsonb;
begin
  perform pg_temp.sin_ambulancia(e, 'solicitada');
  assert pg_temp.ambulancias(e, 'abierto') = 0, '«Ya se pidió» cierra el pendiente';
  assert pg_temp.ambulancias(e, 'resuelto') = 1;
  assert pg_temp.nota_ambulancia(e) = 'Ya se pidió la ambulancia';
  assert pg_temp.intervalos(e) = n, 'sigue la misma alta demorada';
  h := pg_temp.abierto(e);
  assert h.marcado_por = '00000000-0000-0000-0000-0000001126c1', 'quién la marcó no cambia';
  assert h.ambulancia_pedida_por = '00000000-0000-0000-0000-0000001126c2', 'quién la pidió';
  assert h.ambulancia_pedida_en is not null;

  -- Repetir «Ya se pidió» no crea pendiente ni mueve quién y cuándo se pidió.
  perform pg_temp.sin_ambulancia(e, 'solicitada');
  assert pg_temp.ambulancias(e, 'abierto') = 0 and pg_temp.ambulancias(e, 'resuelto') = 1;
  assert (pg_temp.abierto(e)).ambulancia_pedida_en = h.ambulancia_pedida_en;
  assert pg_temp.intervalos(e) = n;
  d := pg_temp.demora(e);
  assert d #>> '{ambulancia_pedida_por,nombre}' = 'Res Dos Demoras'
     and d #>> '{ambulancia_pedida_por,grado}' = 'R1', d::text;
end $$;

-- ── 3. Embudo de alta demorada, otra causa y el texto viejo ───────────────────
do $$
declare
  p uuid := pg_temp.guardar('pap', pg_temp.listo('Papeleo Demoras', '1126000002'));
  v uuid := pg_temp.guardar('viejo', pg_temp.listo('Texto Viejo Demoras', '1126000003'));
  h public.estancia_estados;
  n integer;
begin
  perform app.fn_cambiar_estado(p, 'alta_demorada', 'Papeleo');
  h := pg_temp.abierto(p);
  assert h.motivo = 'Papeleo' and h.marcado_por = '00000000-0000-0000-0000-0000001126c2'
     and h.marcado_en is not null, 'el embudo también deja quién y cuándo';
  assert pg_temp.demora(p) ->> 'motivo' = 'Papeleo';

  -- Sin ambulancia sobre papeleo: la causa pasa a «Sin ambulancia» (mismo intervalo, sello nuevo).
  n := pg_temp.intervalos(p);
  perform pg_temp.sin_ambulancia(p, 'solicitada');
  assert (pg_temp.estancia(p)).estado_motivo = 'Sin ambulancia';
  assert pg_temp.intervalos(p) = n;
  assert (pg_temp.abierto(p)).motivo = 'Sin ambulancia';
  assert (pg_temp.abierto(p)).ambulancia_pedida_por = '00000000-0000-0000-0000-0000001126c2';
  assert pg_temp.ambulancias(p, 'abierto') = 0, '«Ya se pidió» no crea el pendiente';

  -- El texto viejo del embudo es la misma causa: no se reescribe ni duplica.
  perform app.fn_cambiar_estado(v, 'alta_demorada', 'Sin ambulancia para traslado');
  n := pg_temp.intervalos(v);
  h := pg_temp.abierto(v);
  perform pg_temp.sin_ambulancia(v, 'no_solicitada');
  assert (pg_temp.estancia(v)).estado_motivo = 'Sin ambulancia para traslado';
  assert pg_temp.intervalos(v) = n;
  assert (pg_temp.abierto(v)).marcado_en = h.marcado_en;
  assert pg_temp.ambulancias(v, 'abierto') = 1;
end $$;

-- ── 4. La vecina no ve ni toca ─────────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000001126d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000001126c9');
do $$
declare
  d jsonb := app.demoras_de_alta();
begin
  assert jsonb_array_length(d) = 1 and (d -> 0 ->> 'estancia_id')::uuid = pg_temp.k('vecina'), d::text;
  assert d -> 0 ->> 'zona' = 'America/Hermosillo';
  assert d -> 0 #>> '{por,nombre}' = 'Res Vecino Demoras';
  assert pg_temp.rechazo(format('select pg_temp.sin_ambulancia(%L, %L)', pg_temp.k('amb'), 'solicitada')) = 'P0002';
  assert pg_temp.rechazo(format(
    'select app.fn_egresar_censo(p_estancia => %L, p_tipo => %L, p_medio => %L, p_ambulancia => %L)',
    pg_temp.k('amb'), 'alta', 'ambulancia', 'disponible')) = 'P0002';
end $$;

-- ── 5. Con la ambulancia disponible, egresa y cierra todo ─────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000001126d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000001126c1');
do $$
declare
  v uuid := pg_temp.k('viejo');
  r jsonb;
begin
  r := app.fn_egresar_censo(p_estancia => v, p_tipo => 'alta', p_medio => 'ambulancia', p_ambulancia => 'disponible');
  assert (r ->> 'egresado')::boolean, r::text;
  assert (pg_temp.estancia(v)).egreso_en is not null;
  assert pg_temp.ambulancias(v, 'abierto') = 0 and pg_temp.ambulancias(v, 'resuelto') = 1;
  assert pg_temp.abierto(v) is null, 'el intervalo se cerró con el egreso';
  assert pg_temp.demora(v) is null, 'egresado ya no está en espera';
  assert pg_temp.demora(pg_temp.k('amb')) is not null;
  -- La vecina sigue igual.
  assert (pg_temp.estancia(pg_temp.k('vecina'))).estado = 'alta_demorada';
  assert pg_temp.ambulancias(pg_temp.k('vecina'), 'abierto') = 1;
end $$;

rollback;
