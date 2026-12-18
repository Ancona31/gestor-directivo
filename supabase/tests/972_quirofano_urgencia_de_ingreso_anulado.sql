-- Pruebas de 0972 §2–§5 (Quirófano: quitar la urgencia de un ingreso posquirúrgico anulado). La parte
-- §1 (la primera hoja quirúrgica la imprime cualquiera del servicio) está en 930_quirofano_publicar.
-- Dos unidades: A (a1, Ciudad de México): Ortopedia A (b1); B (a2, Tijuana): Ortopedia B (b2), la vecina.
-- 1. Forma: interna, sin grants, sin parámetros de servicio ni unidad.
-- 2. La urgencia que registró el ingreso (abierta, con su pendiente «sin cierre»): queda cancelada
--    con la marca «ingreso_anulado», sin registro de cancelación oficial (no cuenta en indicadores),
--    fuera de «Urgencias de la guardia», con su pendiente cancelado y su QR sin servir (lo dice en
--    llano). Devuelve 1; repetir devuelve 0. La marca no se deshace.
-- 3. La realizada no se toca (0). Una estancia sin urgencia: 0.
-- 4. La vecina: con la estancia de A no toca nada (0); A con la de B, tampoco.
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000000972' || n)::uuid $$;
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
-- La interna, como la llamará Piso (security definer del dueño, con la sesión de quien anula).
create or replace function pg_temp.anular(estancia uuid) returns integer
language sql security definer as $$ select app.quirofano_anular_urgencia_de_estancia(estancia) $$;
create or replace function pg_temp.pendiente_cierre(cirugia uuid) returns public.pendientes
language sql security definer as $$
  select * from public.pendientes where regla_clave = 'cierre_' || replace(cirugia::text, '-', '')
$$;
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
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '97200005'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), '97200008');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'R3');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d5'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c5'), true, false, 'pin', true),
  (pg_temp.u('d6'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c6'), true, false, 'pin', true),
  (pg_temp.u('d8'), pg_temp.u('b2'), pg_temp.u('a2'), 'personal', pg_temp.u('c8'), true, false, 'pin', true);
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

-- ── 1. Forma ────────────────────────────────────────────────────────────────────────────────────
do $$
declare
  f regprocedure := 'app.quirofano_anular_urgencia_de_estancia(uuid)'::regprocedure;
begin
  assert (select prosecdef from pg_proc where oid = f);
  assert not has_function_privilege('authenticated', f, 'EXECUTE');
  assert not has_function_privilege('anon', f, 'EXECUTE');
  assert not has_function_privilege('service_role', f, 'EXECUTE');
  assert not exists (select from pg_proc p where p.oid = f
                        and exists (select from unnest(p.proargnames) a where a in ('p_unidad', 'p_servicio')));
end $$;

-- ── Urgencias de ingresos posquirúrgicos en A y en B ─────────────────────────────────────────────
set local role authenticated;
do $$
declare
  r jsonb;
begin
  perform pg_temp.como(pg_temp.u('d6'));
  -- e1: entró hace 10 horas (ya pasó su tope de «sin cierre»: 6 horas).
  perform pg_temp.guardar('e1', pg_temp.posqx('Paciente Anulado Uno', '9720000011', pg_temp.u('c5')));
  r := app.fn_urgencia_del_ingreso(pg_temp.k('e1'),
         pg_temp.datos(pg_temp.u('c5'), jsonb_build_object('entrada_en', now() - interval '10 hours')),
         gen_random_uuid());
  perform pg_temp.guardar('cx1', (r ->> 'cirugia_id')::uuid);
  -- e3: su urgencia ya se cerró.
  perform pg_temp.guardar('e3', pg_temp.posqx('Paciente Operado Tres', '9720000037', pg_temp.u('c5')));
  r := app.fn_urgencia_del_ingreso(pg_temp.k('e3'), pg_temp.datos(pg_temp.u('c5')), gen_random_uuid());
  perform pg_temp.guardar('cx3', (r ->> 'cirugia_id')::uuid);
  -- e4: ingreso de urgencias, sin cirugía.
  perform pg_temp.guardar('e4', (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Paciente Sin Cirugia', p_via_ingreso => 'urgencias', p_nss => '9720000045',
    p_agregado => '1M1985OR', p_diagnostico_texto => 'Fractura de prueba', p_comorbilidades => '{}',
    p_sin_alergias_conocidas => true, p_anticoagulante => false, p_requiere_protocolo => true) ->> 'estancia_id')::uuid);
  -- B: su propia urgencia de ingreso.
  perform pg_temp.como(pg_temp.u('d8'));
  perform pg_temp.guardar('e8', pg_temp.posqx('Paciente Vecino Ocho', '9720000088', pg_temp.u('c8')));
  r := app.fn_urgencia_del_ingreso(pg_temp.k('e8'), pg_temp.datos(pg_temp.u('c8')), gen_random_uuid());
  perform pg_temp.guardar('cx8', (r ->> 'cirugia_id')::uuid);
end $$;
reset role;
-- El pendiente «sin cierre» de cx1 (lo pone la tarea de Quirófano) y cx3 cerrada (directo).
do $$
begin
  assert app.quirofano_pendiente_sin_cierre(pg_temp.k('cx1')) is not null;
  update public.cirugias set estado = 'realizada', cerrada_en = now() - interval '1 hour',
                             entrada_quirofano = now() - interval '4 hours', salida_quirofano = now() - interval '2 hours'
   where id = pg_temp.k('cx3');
end $$;
set local role authenticated;

-- ── 4a. La vecina, con la estancia de A: no toca nada ────────────────────────────────────────────
do $$
begin
  perform pg_temp.como(pg_temp.u('d8'));
  assert pg_temp.anular(pg_temp.k('e1')) = 0, 'la vecina no quita la urgencia de A';
  assert (pg_temp.cx(pg_temp.k('cx1'))).estado = 'programada';
  assert (pg_temp.fila(pg_temp.k('cx1'))).anulada_en is null;
  assert (pg_temp.pendiente_cierre(pg_temp.k('cx1'))).estado = 'abierto';
  -- Sin sesión: nada.
  perform pg_temp.como(null);
  assert pg_temp.anular(pg_temp.k('e1')) = 0;
  assert (pg_temp.cx(pg_temp.k('cx1'))).estado = 'programada';
end $$;

-- ── 2. La urgencia del ingreso anulado se quita ──────────────────────────────────────────────────
do $$
declare
  c public.cirugias;
  u public.cirugia_urgencias;
  p public.pendientes;
  v_qr text;
begin
  perform pg_temp.como(pg_temp.u('d6'));
  assert pg_temp.en_la_guardia(app.urgencias_de_la_guardia(), pg_temp.k('cx1')), 'antes cuenta en la guardia';
  v_qr := (pg_temp.cx(pg_temp.k('cx1'))).codigo_qr;
  assert app.cirugia_de_qr(v_qr) = pg_temp.k('cx1');

  assert pg_temp.anular(pg_temp.k('e1')) = 1;
  c := pg_temp.cx(pg_temp.k('cx1'));
  u := pg_temp.fila(pg_temp.k('cx1'));
  assert c.estado = 'cancelada' and c.programacion_actual_id is null, c::text;
  assert u.anulada_en is not null and u.anulada_motivo = 'ingreso_anulado', u::text;
  -- Sin causa oficial: no es una cancelación de los indicadores.
  assert not exists (select from public.cirugia_suspensiones s where s.cirugia_id = c.id);
  -- Fuera de «Urgencias de la guardia» (ni en la guardia ni en «sin cerrar»).
  assert not pg_temp.en_la_guardia(app.urgencias_de_la_guardia(), c.id);
  -- Su pendiente «sin cierre» se cancela.
  p := pg_temp.pendiente_cierre(c.id);
  assert p.estado = 'cancelado' and p.cierre_decision = 'no_aplica'
         and p.cierre_nota = 'Ingreso anulado: no hubo cirugía' and p.cerrado_por = pg_temp.u('c6'), p::text;
  -- El QR ya no sirve y lo dice en llano.
  assert pg_temp.error_de(format('select app.cirugia_de_qr(%L)', v_qr))
         = 'P0001: Se anuló el ingreso de esta urgencia: no hubo cirugía';
  -- Repetir: 0, nada cambia.
  assert pg_temp.anular(pg_temp.k('e1')) = 0;
  assert (pg_temp.fila(pg_temp.k('cx1'))).anulada_en = u.anulada_en;
end $$;

-- ── 3. La realizada no se toca; sin urgencia, 0 ──────────────────────────────────────────────────
do $$
begin
  perform pg_temp.como(pg_temp.u('d5'));
  assert pg_temp.anular(pg_temp.k('e3')) = 0;
  assert (pg_temp.cx(pg_temp.k('cx3'))).estado = 'realizada';
  assert (pg_temp.fila(pg_temp.k('cx3'))).anulada_en is null;
  assert pg_temp.anular(pg_temp.k('e4')) = 0;
  assert pg_temp.anular(gen_random_uuid()) = 0;
end $$;

-- ── 4b. A con la estancia de B: nada; B sigue viendo la suya ─────────────────────────────────────
do $$
begin
  perform pg_temp.como(pg_temp.u('d6'));
  assert pg_temp.anular(pg_temp.k('e8')) = 0;
  perform pg_temp.como(pg_temp.u('d8'));
  assert (pg_temp.cx(pg_temp.k('cx8'))).estado = 'programada';
  assert (pg_temp.fila(pg_temp.k('cx8'))).anulada_en is null;
  assert pg_temp.en_la_guardia(app.urgencias_de_la_guardia(), pg_temp.k('cx8'));
  -- Y no ve nada de A.
  assert not pg_temp.en_la_guardia(app.urgencias_de_la_guardia(), pg_temp.k('cx1'));
  assert not exists (select from public.cirugia_urgencias where cirugia_id in (pg_temp.k('cx1'), pg_temp.k('cx3')));
end $$;
reset role;

-- ── La marca no se deshace ───────────────────────────────────────────────────────────────────────
do $$
begin
  assert pg_temp.error_de(format('update public.cirugia_urgencias set anulada_en = null, anulada_motivo = null
                                   where cirugia_id = %L', pg_temp.k('cx1'))) like 'P0001: La anulación%';
  assert pg_temp.error_de(format('update public.cirugia_urgencias set anulada_motivo = %L where cirugia_id = %L',
                                 'otro', pg_temp.k('cx8'))) like '23514:%';
end $$;

rollback;
