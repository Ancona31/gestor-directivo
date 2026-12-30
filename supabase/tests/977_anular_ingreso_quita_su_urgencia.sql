-- Pruebas de 0977 (Piso: anular el ingreso posquirúrgico de urgencia quita también su cirugía).
-- Dos unidades: A (a1, Ciudad de México): Ortopedia A (b1); B (a2, Tijuana): Ortopedia B (b2), la vecina.
-- 1. Flujo real: ingreso posquirúrgico de urgencia (app.fn_urgencia_del_ingreso deja la cirugía
--    `programada`) → anular el ingreso (app.fn_anular_ingreso). La cirugía queda `cancelada` con la
--    marca «ingreso_anulado», suelta de la estancia, fuera de «Urgencias de la guardia», de «Cómo va
--    la guardia» (app.hoy_en_el_piso), de la entrega de guardia y sin nada «Operado» del paciente.
-- 2. La vecina no anula el ingreso de A, y anular en A no toca la urgencia de B.
begin;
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
create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000000977' || n)::uuid $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true),
         set_config('request.jwt.claims', '', true)
$$;
create temp table k (nombre text primary key, id uuid);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
create or replace function pg_temp.datos(cirujano uuid, extra jsonb default '{}') returns jsonb
language sql as $$
  select jsonb_build_object('diagnostico_cie10', 'S82.2', 'diagnostico_texto', 'Fractura expuesta de tibia derecha',
                            'procedimiento_cie9', '78.17', 'procedimiento_texto', 'Lavado y fijación externa de tibia',
                            'motivo', 'fractura_expuesta', 'cirujano_id', cirujano) || extra
$$;
create or replace function pg_temp.posqx(nombre text, nss text, cirujano uuid) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => nombre,
    p_via_ingreso => 'posquirurgico', p_nss => nss, p_agregado => '1M1985OR', p_diagnostico_cie10 => 'S82.2', p_lado => 'derecho',
    p_diagnostico_texto => 'Fractura expuesta de tibia derecha', p_comorbilidades => '{}',
    p_sin_alergias_conocidas => true, p_anticoagulante => false, p_cirujano_id => cirujano) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.cx(cirugia uuid) returns public.cirugias
language sql security definer as $$ select * from public.cirugias where id = cirugia $$;
create or replace function pg_temp.fila(cirugia uuid) returns public.cirugia_urgencias
language sql security definer as $$ select * from public.cirugia_urgencias where cirugia_id = cirugia $$;
-- Como si la urgencia hubiera entrado hace dos días y siguiera sin cerrarse: Quirófano pide cerrarla.
create or replace function pg_temp.hace_dos_dias(cirugia uuid) returns void
language plpgsql security definer as $$
begin
  set local session_replication_role = replica;
  update public.cirugia_urgencias set entrada_en = now() - interval '2 days' where cirugia_id = cirugia;
  set local session_replication_role = origin;
end $$;
create or replace function pg_temp.sin_cierre(cirugia uuid) returns uuid
language sql security definer as $$
  select app.quirofano_pendiente_sin_cierre(cirugia) $$;
create or replace function pg_temp.por_cerrar(estancia uuid) returns text
language sql security definer as $$
  select string_agg(p.estado || '|' || (p.regla_clave like 'cierre\_%'), ' ' order by p.estado) from public.pendientes p
   where p.estancia_id = estancia and p.descripcion like 'Cerrar la cirugía%' $$;
create or replace function pg_temp.causas(cirugia uuid) returns text
language sql security definer as $$
  select string_agg(s.tipo || '|' || s.causa, ' ') from public.cirugia_suspensiones s where s.cirugia_id = cirugia and s.anulada_en is null $$;
-- ¿Aparece la cirugía en alguna parte de una lectura?
create or replace function pg_temp.menciona(l jsonb, id uuid) returns boolean
language sql as $$ select position(id::text in l::text) > 0 $$;
create or replace function pg_temp.en_la_guardia(l jsonb, cirugia uuid) returns boolean
language sql as $$
  select exists (select from jsonb_array_elements(coalesce(l -> 'urgencias', '[]') || coalesce(l -> 'sin_cerrar', '[]')) x
                  where (x ->> 'cirugia_id')::uuid = cirugia)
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
-- A: médico de base c5 (equipo d5), residente c6 (equipo d6). B: médico de base c8 (equipo d8).
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 40, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), true from unnest(array['d5', 'd6', 'd8']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Cinco', null),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Seis', null),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'medico_base', 'Base Ocho', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '97700005'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), '97700008');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'R3');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d5'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c5'), true, false, 'pin', true),
  (pg_temp.u('d6'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c6'), true, false, 'pin', true),
  (pg_temp.u('d8'), pg_temp.u('b2'), pg_temp.u('a2'), 'personal', pg_temp.u('c8'), true, false, 'pin', true);
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

-- ── Forma: la de Quirófano sigue interna; anular el ingreso, de la sesión ─────────────────────────
do $$
begin
  assert has_function_privilege('authenticated', 'app.fn_anular_ingreso(uuid, text, jsonb)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_anular_ingreso(uuid, text, jsonb)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.quirofano_anular_urgencia_de_estancia(uuid)', 'EXECUTE');
end $$;

-- ── Ingresos posquirúrgicos de urgencia en A y en B ──────────────────────────────────────────────
set local role authenticated;
do $$
declare
  r jsonb;
begin
  perform pg_temp.como(pg_temp.u('d6'));
  perform pg_temp.guardar('e1', pg_temp.posqx('Paciente Anulado Uno', '9770000011', pg_temp.u('c5')));
  r := app.fn_urgencia_del_ingreso(pg_temp.k('e1'), pg_temp.datos(pg_temp.u('c5')), gen_random_uuid());
  perform pg_temp.guardar('cx1', (r ->> 'cirugia_id')::uuid);
  -- El caso real: el ingreso deja la cirugía `programada` (se cierra después en Quirófano).
  assert r ->> 'estado' = 'programada', r::text;
  assert pg_temp.en_la_guardia(app.urgencias_de_la_guardia(), pg_temp.k('cx1')), 'antes cuenta en la guardia';
  assert pg_temp.menciona(app.hoy_en_el_piso(), pg_temp.k('cx1')), 'antes cuenta en «Cómo va la guardia»';

  perform pg_temp.como(pg_temp.u('d8'));
  perform pg_temp.guardar('e8', pg_temp.posqx('Paciente Vecino Ocho', '9770000088', pg_temp.u('c8')));
  r := app.fn_urgencia_del_ingreso(pg_temp.k('e8'), pg_temp.datos(pg_temp.u('c8')), gen_random_uuid());
  perform pg_temp.guardar('cx8', (r ->> 'cirugia_id')::uuid);
end $$;

-- ── 2a. La vecina no anula el ingreso de A ───────────────────────────────────────────────────────
do $$
begin
  perform pg_temp.como(pg_temp.u('d8'));
  assert pg_temp.error_de(format('select app.fn_anular_ingreso(%L)', pg_temp.k('e1'))) like 'P0002:%';
  perform pg_temp.como(pg_temp.u('d6'));
  assert (pg_temp.cx(pg_temp.k('cx1'))).estado = 'programada';
  assert (pg_temp.cx(pg_temp.k('cx1'))).estancia_id = pg_temp.k('e1');
end $$;

-- ── 1. Anular el ingreso quita la cirugía ────────────────────────────────────────────────────────
do $$
declare
  r jsonb;
  c public.cirugias;
  u public.cirugia_urgencias;
begin
  perform pg_temp.como(pg_temp.u('d6'));
  r := app.fn_anular_ingreso(pg_temp.k('e1'), 'Se capturó en el paciente equivocado');
  assert (r ->> 'anulada')::boolean and not (r ->> 'repetida')::boolean, r::text;
  -- 1497: la quita Quirófano con las demás, y quien lo anuló puede deshacerlo.
  assert (r ->> 'se_deshace')::boolean and jsonb_array_length(r #> '{quirofano,quitadas}') = 1, r::text;
  c := pg_temp.cx(pg_temp.k('cx1'));
  u := pg_temp.fila(pg_temp.k('cx1'));
  assert c.estado = 'cancelada' and c.estancia_id = pg_temp.k('e1'), c::text;
  assert u.anulada_en is not null and u.anulada_motivo = 'ingreso_anulado', u::text;
  assert pg_temp.causas(c.id) = 'cancelada|egreso_registro_error', pg_temp.causas(c.id);
  -- Fuera de todo: urgencias de la guardia, «Cómo va la guardia» y la entrega de guardia.
  assert not pg_temp.en_la_guardia(app.urgencias_de_la_guardia(), c.id);
  assert not pg_temp.menciona(app.hoy_en_el_piso(), c.id), 'sigue en «Cómo va la guardia»';
  assert not pg_temp.menciona(app.entrega_de_guardia(), c.id), 'sigue en la entrega de guardia';
  assert not pg_temp.menciona(app.entrega_de_guardia(), pg_temp.k('e1')), 'el ingreso anulado sigue en la entrega';
  -- Nada «Operado el…»: ninguna cirugía realizada del paciente.
  assert not exists (select from public.cirugias x where x.paciente_id = c.paciente_id and x.estado = 'realizada');
  -- Repetir: la misma respuesta, nada cambia.
  r := app.fn_anular_ingreso(pg_temp.k('e1'));
  assert (r ->> 'repetida')::boolean, r::text;
  assert (pg_temp.cx(pg_temp.k('cx1'))).estado = 'cancelada' and (pg_temp.fila(pg_temp.k('cx1'))).anulada_en = u.anulada_en;
end $$;

-- ── 1b. Deshacer: el paciente vuelve con su urgencia, y «Cerrar la cirugía» vuelve a pedirse una sola vez ─
do $$
declare r jsonb;
begin
  perform pg_temp.como(pg_temp.u('d6'));
  r := app.fn_deshacer_registro_error(pg_temp.k('e1'));
  assert (pg_temp.cx(pg_temp.k('cx1'))).estado = 'programada' and (pg_temp.cx(pg_temp.k('cx1'))).estancia_id = pg_temp.k('e1'), r::text;
  assert pg_temp.en_la_guardia(app.urgencias_de_la_guardia(), pg_temp.k('cx1')) and pg_temp.menciona(app.hoy_en_el_piso(), pg_temp.k('cx1'));
  perform pg_temp.hace_dos_dias(pg_temp.k('cx1'));
  perform pg_temp.sin_cierre(pg_temp.k('cx1'));
  assert pg_temp.por_cerrar(pg_temp.k('e1')) = 'abierto|true', pg_temp.por_cerrar(pg_temp.k('e1'));
  perform app.fn_anular_ingreso(pg_temp.k('e1'), 'Otra vez');
  perform app.fn_deshacer_registro_error(pg_temp.k('e1'));
  assert pg_temp.por_cerrar(pg_temp.k('e1')) = 'abierto|true cancelado|true', pg_temp.por_cerrar(pg_temp.k('e1'));
  r := app.fn_anular_ingreso(pg_temp.k('e1'), 'Y otra');
  assert (pg_temp.cx(pg_temp.k('cx1'))).estado = 'cancelada' and (r ->> 'se_deshace')::boolean;
end $$;

-- ── 2b. La urgencia de B sigue intacta y B no ve nada de A ───────────────────────────────────────
do $$
begin
  perform pg_temp.como(pg_temp.u('d8'));
  assert (pg_temp.cx(pg_temp.k('cx8'))).estado = 'programada';
  assert (pg_temp.cx(pg_temp.k('cx8'))).estancia_id = pg_temp.k('e8');
  assert (pg_temp.fila(pg_temp.k('cx8'))).anulada_en is null;
  assert pg_temp.en_la_guardia(app.urgencias_de_la_guardia(), pg_temp.k('cx8'));
  assert not pg_temp.menciona(app.urgencias_de_la_guardia(), pg_temp.k('cx1'));
  assert not exists (select from public.cirugias where id = pg_temp.k('cx1'));
end $$;
reset role;

rollback;
