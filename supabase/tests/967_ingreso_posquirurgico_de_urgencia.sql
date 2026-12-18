-- Pruebas de 0967 (Piso: ingreso «Posquirúrgico · cirugía de urgencia sin programar»).
-- Dos unidades: A (a1, Ciudad de México): Ortopedia A (b1); B (a2, Tijuana): Ortopedia B (b2), la vecina.
-- 1. El ingreso posquirúrgico de urgencia REGISTRA su urgencia: cirugía `origen = 'urgencia'` ligada a
--    la estancia, en la guardia de la hora del ingreso, en las urgencias de la guardia; la estancia
--    queda posoperada (vía posquirúrgica, «En evolución · Vigilancia posquirúrgica») y una consulta
--    normal (estancias ⨝ cirugias ⨝ cirugia_urgencias) la encuentra. Repetir no duplica.
-- 2. Si Quirófano ya había registrado la urgencia del paciente, se LIGA (no se registra otra).
-- 3. Reglas: solo la vía posquirúrgica; lo que falta se dice en llano.
-- 4. La vecina no ve ni liga nada de A.
-- 5. E3 «De la consulta externa»: la cirugía del paciente se OFRECE (app.cirugias_ligables), se LIGA
--    (app.fn_ligar_cirugia) y queda el motivo del ingreso (tratamiento_requerido). Se interna para
--    operarse y posoperado (con «Vigilancia posquirúrgica», como lo manda el embudo).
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000000967' || n)::uuid $$;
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
create or replace function pg_temp.externa(nombre text, nss text, motivo text, protocolo boolean) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => nombre,
    p_via_ingreso => 'consulta_externa', p_nss => nss, p_agregado => '1M1985OR', p_diagnostico_cie10 => 'S82.2',
    p_lado => 'derecho', p_diagnostico_texto => 'Fractura de tibia derecha', p_comorbilidades => '{}',
    p_sin_alergias_conocidas => true, p_anticoagulante => false, p_requiere_protocolo => protocolo,
    p_tratamiento_requerido => motivo) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.est(estancia uuid) returns public.estancias
language sql security definer as $$ select * from public.estancias where id = estancia $$;
create or replace function pg_temp.cx(cirugia uuid) returns public.cirugias
language sql security definer as $$ select * from public.cirugias where id = cirugia $$;
create or replace function pg_temp.guardia(unidad uuid, instante timestamptz) returns date
language sql security definer as $$ select app.guardia_de_la_unidad(unidad, instante) $$;
create or replace function pg_temp.fila(cirugia uuid) returns public.cirugia_urgencias
language sql security definer as $$ select * from public.cirugia_urgencias where cirugia_id = cirugia $$;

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
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '96700005'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), '96700008');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'R3');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d5'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c5'), true, false, 'pin', true),
  (pg_temp.u('d6'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c6'), true, false, 'pin', true),
  (pg_temp.u('d8'), pg_temp.u('b2'), pg_temp.u('a2'), 'personal', pg_temp.u('c8'), true, false, 'pin', true);
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

-- ── 0. Forma ────────────────────────────────────────────────────────────────────────────────────
do $$
begin
  assert has_function_privilege('authenticated', 'app.fn_urgencia_del_ingreso(uuid, jsonb, uuid)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_urgencia_del_ingreso(uuid, jsonb, uuid)', 'EXECUTE');
  assert not exists (select from pg_proc p where p.oid = 'app.fn_urgencia_del_ingreso(uuid, jsonb, uuid)'::regprocedure
                        and exists (select from unnest(p.proargnames) a where a in ('p_unidad', 'p_servicio')));
end $$;

set local role authenticated;
-- ── 1. Registra su urgencia ─────────────────────────────────────────────────────────────────────
do $$
declare
  e public.estancias;
  c public.cirugias;
  u public.cirugia_urgencias;
  r jsonb;
  l jsonb;
begin
  perform pg_temp.como(pg_temp.u('d6'));
  perform pg_temp.guardar('e1', pg_temp.posqx('Paciente Urgencia Piso', '9670000011', pg_temp.u('c5')));
  r := app.fn_urgencia_del_ingreso(pg_temp.k('e1'), pg_temp.datos(pg_temp.u('c5')), pg_temp.u('91'));
  perform pg_temp.guardar('cx1', (r ->> 'cirugia_id')::uuid);
  assert not (r ->> 'ligada')::boolean and not (r ->> 'repetido')::boolean, r::text;
  e := pg_temp.est(pg_temp.k('e1'));
  c := pg_temp.cx(pg_temp.k('cx1'));
  u := pg_temp.fila(pg_temp.k('cx1'));
  assert c.origen = 'urgencia' and c.estado = 'programada' and c.estancia_id = e.id and c.paciente_id = e.paciente_id
         and c.cirujano_id = pg_temp.u('c5') and c.procedimiento_planeado_cie9 = '78.17', c::text;
  -- La guardia en que se operó: la de la hora del ingreso (07:00 a 07:00 de la unidad).
  assert u.entrada_en = e.ingreso_en and u.guardia = pg_temp.guardia(pg_temp.u('a1'), e.ingreso_en)
         and u.solicitada_por = pg_temp.u('c6') and u.folio_texto like 'UR-%', u::text;
  -- Posoperado: vía posquirúrgica, en evolución, vigilancia posquirúrgica, con su cirujano de tratante.
  assert e.via_ingreso = 'posquirurgico' and e.estado = 'en_evolucion'
         and e.estado_motivo = 'Vigilancia posquirúrgica' and e.medico_tratante_id = pg_temp.u('c5'), e::text;
  -- Una consulta normal lo encuentra (como ingreso Y como cirugía de urgencia de la guardia).
  assert exists (select from public.estancias x
                   join public.cirugias y on y.estancia_id = x.id and y.servicio_id = x.servicio_id
                   join public.cirugia_urgencias z on z.cirugia_id = y.id and z.servicio_id = y.servicio_id
                  where x.id = pg_temp.k('e1') and x.via_ingreso = 'posquirurgico' and y.origen = 'urgencia');
  l := app.urgencias_de_la_guardia();
  assert exists (select from jsonb_array_elements(l -> 'urgencias') x
                  where (x ->> 'cirugia_id')::uuid = pg_temp.k('cx1')
                    and (x -> 'paciente' ->> 'estancia_id')::uuid = pg_temp.k('e1')), l::text;
  -- Repetir (misma clave u otra) devuelve la misma: no duplica.
  r := app.fn_urgencia_del_ingreso(pg_temp.k('e1'), pg_temp.datos(pg_temp.u('c5')), pg_temp.u('91'));
  assert (r ->> 'cirugia_id')::uuid = pg_temp.k('cx1') and (r ->> 'repetido')::boolean, r::text;
  r := app.fn_urgencia_del_ingreso(pg_temp.k('e1'), pg_temp.datos(pg_temp.u('c5')), gen_random_uuid());
  assert (r ->> 'cirugia_id')::uuid = pg_temp.k('cx1') and (r ->> 'repetido')::boolean, r::text;
  assert (select count(*) from public.cirugias where estancia_id = pg_temp.k('e1')) = 1;
end $$;

-- ── 2. Quirófano ya la había registrado: se liga ─────────────────────────────────────────────────
do $$
declare
  c uuid;
  r jsonb;
begin
  perform pg_temp.como(pg_temp.u('d5'));
  c := app.fn_solicitar_urgencia('{"nombre": "Paciente Ya Registrado", "nss": "9670000029", "agregado": "1M1985OR"}',
                                 pg_temp.datos(pg_temp.u('c5'), '{"motivo": "infeccion"}'), gen_random_uuid());
  perform pg_temp.guardar('cx2', c);
  assert (pg_temp.cx(c)).estancia_id is null;
  perform pg_temp.como(pg_temp.u('d6'));
  perform pg_temp.guardar('e2', pg_temp.posqx('Paciente Ya Registrado', '9670000029', pg_temp.u('c5')));
  -- Lo que capture Piso no la duplica: manda lo registrado en Quirófano.
  r := app.fn_urgencia_del_ingreso(pg_temp.k('e2'), '{}'::jsonb, gen_random_uuid());
  assert (r ->> 'cirugia_id')::uuid = c and (r ->> 'ligada')::boolean, r::text;
  assert (pg_temp.cx(c)).estancia_id = pg_temp.k('e2');
  assert (pg_temp.fila(c)).motivo = 'infeccion';
  assert (select count(*) from public.cirugias x where x.paciente_id = (pg_temp.est(pg_temp.k('e2'))).paciente_id) = 1;
  assert (pg_temp.est(pg_temp.k('e2'))).estado_motivo = 'Vigilancia posquirúrgica';
end $$;

-- ── 3. Reglas ───────────────────────────────────────────────────────────────────────────────────
do $$
declare
  e uuid;
begin
  perform pg_temp.como(pg_temp.u('d6'));
  e := (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente De Urgencias',
          p_via_ingreso => 'urgencias', p_nss => '9670000037', p_agregado => '1M1985OR',
          p_diagnostico_texto => 'Fractura de prueba', p_comorbilidades => '{}', p_sin_alergias_conocidas => true,
          p_anticoagulante => false, p_requiere_protocolo => true) ->> 'estancia_id')::uuid;
  assert pg_temp.error_de(format('select app.fn_urgencia_del_ingreso(%L, %L, %L)', e, pg_temp.datos(pg_temp.u('c5')),
                                 gen_random_uuid())) like 'P0001: Solo el ingreso posquirúrgico%';
  e := pg_temp.posqx('Paciente Sin Cirugia', '9670000045', pg_temp.u('c5'));
  assert pg_temp.error_de(format('select app.fn_urgencia_del_ingreso(%L, %L, %L)', e,
                                 pg_temp.datos(pg_temp.u('c5')) - 'procedimiento_cie9', gen_random_uuid()))
         like '22023: Falta la cirugía%';
  assert pg_temp.error_de(format('select app.fn_urgencia_del_ingreso(%L, %L, %L)', e,
                                 pg_temp.datos(pg_temp.u('c5')) - 'motivo', gen_random_uuid()))
         like '22023: Falta el motivo%';
  assert pg_temp.error_de(format('select app.fn_urgencia_del_ingreso(%L, %L, null)', e,
                                 pg_temp.datos(pg_temp.u('c5')))) like '22023:%';
  assert not exists (select from public.cirugias where estancia_id = e);
end $$;

-- ── 5. De la consulta externa: se ofrece, se liga y queda el motivo ───────────────────────────────
do $$
begin
  perform pg_temp.como(pg_temp.u('d5'));
  perform pg_temp.guardar('cx5', app.fn_solicitar_urgencia(
    '{"nombre": "Paciente Externa Opera", "nss": "9670000053", "agregado": "1M1985OR"}',
    pg_temp.datos(pg_temp.u('c5')), gen_random_uuid()));
  perform pg_temp.guardar('cx6', app.fn_solicitar_urgencia(
    '{"nombre": "Paciente Externa Operado", "nss": "9670000061", "agregado": "1M1985OR"}',
    pg_temp.datos(pg_temp.u('c5')), gen_random_uuid()));
end $$;
reset role;
-- La segunda ya se operó (el cierre es de Quirófano; aquí, directo).
update public.cirugias set estado = 'realizada', cerrada_en = now() - interval '2 hours',
                           entrada_quirofano = now() - interval '5 hours', salida_quirofano = now() - interval '3 hours'
 where id = pg_temp.k('cx6');
set local role authenticated;
do $$
declare
  l jsonb;
  r jsonb;
  e public.estancias;
begin
  perform pg_temp.como(pg_temp.u('d6'));
  -- Se interna para operarse: se ofrece «para operarse», se liga y el motivo queda.
  l := app.cirugias_ligables('9670000053', '1M1985OR');
  assert jsonb_array_length(l) = 1 and (l -> 0 ->> 'cirugia_id')::uuid = pg_temp.k('cx5')
         and l -> 0 ->> 'para' = 'operarse', l::text;
  perform pg_temp.guardar('e5', pg_temp.externa('Paciente Externa Opera', '9670000053', 'Cirugía programada', true));
  r := app.fn_ligar_cirugia(pg_temp.k('e5'), pg_temp.k('cx5'), (l -> 0 ->> 'version')::integer);
  assert not (r ->> 'repetido')::boolean, r::text;
  e := pg_temp.est(pg_temp.k('e5'));
  assert (pg_temp.cx(pg_temp.k('cx5'))).estancia_id = e.id;
  assert e.via_ingreso = 'consulta_externa' and e.tratamiento_requerido = 'Cirugía programada', e::text;
  assert app.cirugias_ligables('9670000053', '1M1985OR') = '[]'::jsonb, 'ligada: ya no se ofrece';

  -- Posoperado: se ofrece «posoperado», se liga, el motivo queda y entra en vigilancia posquirúrgica.
  l := app.cirugias_ligables('9670000061', '1M1985OR');
  assert jsonb_array_length(l) = 1 and l -> 0 ->> 'para' = 'posoperado', l::text;
  perform pg_temp.guardar('e6', pg_temp.externa('Paciente Externa Operado', '9670000061', 'Posoperado', false));
  perform app.fn_ligar_cirugia(pg_temp.k('e6'), pg_temp.k('cx6'), (l -> 0 ->> 'version')::integer);
  perform app.fn_cambiar_estado(pg_temp.k('e6'), 'en_evolucion', 'Vigilancia posquirúrgica');
  e := pg_temp.est(pg_temp.k('e6'));
  assert (pg_temp.cx(pg_temp.k('cx6'))).estancia_id = e.id;
  assert e.tratamiento_requerido = 'Posoperado' and e.estado = 'en_evolucion'
         and e.estado_motivo = 'Vigilancia posquirúrgica' and not e.requiere_protocolo, e::text;
end $$;

-- ── 4. La vecina no ve ni liga nada de A ─────────────────────────────────────────────────────────
do $$
begin
  perform pg_temp.como(pg_temp.u('d8'));
  assert pg_temp.error_de(format('select app.fn_urgencia_del_ingreso(%L, %L, %L)', pg_temp.k('e1'),
                                 pg_temp.datos(pg_temp.u('c8')), gen_random_uuid())) like 'P0002:%';
  assert not exists (select from public.cirugias
                      where id in (pg_temp.k('cx1'), pg_temp.k('cx2'), pg_temp.k('cx5'), pg_temp.k('cx6')));
  assert not exists (select from public.cirugia_urgencias);
  assert app.cirugias_ligables('9670000029', '1M1985OR') = '[]'::jsonb;
  assert app.cirugias_ligables('9670000061', '1M1985OR') = '[]'::jsonb;
  assert pg_temp.error_de(format('select app.fn_ligar_cirugia(%L, %L)', pg_temp.k('e6'), pg_temp.k('cx6'))) like 'P0002:%';
  assert app.urgencias_de_la_guardia() -> 'urgencias' = '[]'::jsonb;
end $$;
reset role;

rollback;
