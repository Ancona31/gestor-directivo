-- Pruebas de 0252 (f1-endurecer-piso, hallazgo 3 de docs/auditoria/2026-12-01-cierre-piso.md):
-- nadie captura a nombre de nadie.
-- · Un dispositivo de ámbito «personal» de un enlace de grupo, sin nombre elegido, lee pero no
--   captura: espera de cama, salida de la unidad, egreso, cambio de estado, pendientes e ingreso
--   responden 42501 con la pista «sin_nombre»; nada cambia.
-- · Al elegir su nombre captura, y lo que guarda queda a su nombre (creado_por, cerrada_por).
-- · La computadora del piso: bloqueada no captura; desbloqueada con nombre y PIN, sí, a nombre de
--   quien la desbloqueó. El jefe con su cuenta, a su nombre. El enlace por persona, igual.
-- · Dos unidades: la sesión sin nombre de B tampoco captura, y nada de A cambia desde B.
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
create or replace function pg_temp.pista_de(consulta text) returns text
language plpgsql as $$
declare h text;
begin
  begin
    execute consulta;
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    return h;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
create or replace function pg_temp.ingresar(nombre text, nss text, cama text default null) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura',
    p_cama => cama, p_requiere_protocolo => false, p_ingreso_en => now() - interval '1 day',
    p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.e(estancia uuid) returns public.estancias
language sql as $$ select * from public.estancias where id = estancia $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000252a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000252a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000252b1', '00000000-0000-0000-0000-0000000252a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000252b2', '00000000-0000-0000-0000-0000000252a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000252b1', '00000000-0000-0000-0000-0000000252a1', 4, '{}'),
  ('00000000-0000-0000-0000-0000000252b2', '00000000-0000-0000-0000-0000000252a2', 4, '{}');
insert into public.camas (unidad_id, servicio_id, identificador, orden)
  select u, s, (100 + n)::text, n
    from (values ('00000000-0000-0000-0000-0000000252a1'::uuid, '00000000-0000-0000-0000-0000000252b1'::uuid),
                 ('00000000-0000-0000-0000-0000000252a2', '00000000-0000-0000-0000-0000000252b2')) v (u, s),
         generate_series(1, 4) n;
insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-0000000252f1', false);
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000252d' || n)::uuid, true from generate_series(1, 6) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000252e1', '00000000-0000-0000-0000-0000000252a1',
   '00000000-0000-0000-0000-0000000252b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000252f1');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000252c1', '00000000-0000-0000-0000-0000000252a1', '00000000-0000-0000-0000-0000000252b1', 'residente', 'Residente Prueba A'),
  ('00000000-0000-0000-0000-0000000252c2', '00000000-0000-0000-0000-0000000252a1', '00000000-0000-0000-0000-0000000252b1', 'residente', 'Residente Prueba A2'),
  ('00000000-0000-0000-0000-0000000252c3', '00000000-0000-0000-0000-0000000252a2', '00000000-0000-0000-0000-0000000252b2', 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select id, unidad_id, servicio_id, 'R2' from public.personal where id::text like '00000000-0000-0000-0000-0000000252c%';
insert into privado.pines (personal_id, hash, actualizado_en) values
  ('00000000-0000-0000-0000-0000000252c2', crypt('2522', gen_salt('bf', 4)), now());

-- Enlaces de grupo que «quedaron» de antes (la app ya no los crea) y los de la app.
create temp table tok as
  select app.crear_enlace('00000000-0000-0000-0000-0000000252b1', 'personal') as grupo_a,
         app.crear_enlace('00000000-0000-0000-0000-0000000252b2', 'personal') as grupo_b,
         app.crear_enlace_persona('00000000-0000-0000-0000-0000000252c1') as persona_a,
         app.crear_enlace_piso('00000000-0000-0000-0000-0000000252b1') as piso_a;
-- d1, d2: grupo A sin nombre · d3: grupo B sin nombre · d4: enlace por persona (c1) · d5: piso A
select (app.canjear_enlace((select grupo_a from tok), '00000000-0000-0000-0000-0000000252d1', null, null)).id;
select (app.canjear_enlace((select grupo_a from tok), '00000000-0000-0000-0000-0000000252d2', null, null)).id;
select (app.canjear_enlace((select grupo_b from tok), '00000000-0000-0000-0000-0000000252d3', null, null)).id;
select (app.canjear_enlace((select persona_a from tok), '00000000-0000-0000-0000-0000000252d4', null, null)).id;
select (app.canjear_enlace((select piso_a from tok), '00000000-0000-0000-0000-0000000252d5', 'Piso', null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
select app.fecha_merida(now()) is not null;  -- calentar

-- ── 1. Pacientes de A y de B (con nombre) ───────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000252d4');
do $$
begin
  perform pg_temp.guardar('a1', pg_temp.ingresar('Uno A', '2520000001', '101'));
  perform pg_temp.guardar('a2', pg_temp.ingresar('Dos A', '2520000002', null));
end $$;
reset role;
update public.sesiones_dispositivo set personal_declarado_id = '00000000-0000-0000-0000-0000000252c3'
 where id = '00000000-0000-0000-0000-0000000252d3';
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000252d3');
select pg_temp.guardar('b1', pg_temp.ingresar('Uno B', '2520000011', '101'));
reset role;
update public.sesiones_dispositivo set personal_declarado_id = null
 where id = '00000000-0000-0000-0000-0000000252d3';
create temp table antes as
  select e.id, md5(e::text) as h from public.estancias e
   where e.unidad_id in ('00000000-0000-0000-0000-0000000252a1', '00000000-0000-0000-0000-0000000252a2');
grant select on antes to authenticated;

-- ── 2. Sin nombre: lee, no captura ──────────────────────────────────────────────
set local role authenticated;
do $$
declare
  quien uuid;
  consulta text;
  a1 uuid := pg_temp.k('a1');
  a2 uuid := pg_temp.k('a2');
begin
  foreach quien in array array['00000000-0000-0000-0000-0000000252d1', '00000000-0000-0000-0000-0000000252d3']::uuid[] loop
    perform pg_temp.como(quien);
    assert app.servicio_id() is not null and app.personal_declarado() is null, 'vigente y sin nombre';
    assert jsonb_typeof(app.censo_del_dia() -> 'pacientes') = 'array', 'lee el censo';
    foreach consulta in array array[
      format($q$select app.fn_espera_cama(%L, 'Pasillo')$q$, a2),
      format($q$select app.fn_sale_de_unidad(%L, 'HGZ', 'estudio', null, null, null, true)$q$, a1),
      format($q$select app.fn_egresar_censo(%L, 'alta', 'propios_medios')$q$, a1),
      format($q$select app.fn_cambiar_estado(%L, 'en_evolucion', 'x')$q$, a1),
      format($q$select app.fn_crear_pendiente(%L, 'curacion')$q$, a1),
      format($q$select app.fn_cambiar_cama(%L, '104')$q$, a1),
      $q$select pg_temp.ingresar('Sin Nombre', '2520000021', '103')$q$
    ] loop
      assert pg_temp.error_de(consulta) like '42501: Elige tu nombre%', format('%s pudo: %s', quien, consulta);
      assert pg_temp.pista_de(consulta) = 'sin_nombre', consulta;
    end loop;
  end loop;
  assert not exists (select from public.salidas_de_unidad where estancia_id = a1), 'no salió';
  assert not exists (select from public.estancias x join antes y using (id) where md5(x::text) <> y.h), 'nada cambió';
end $$;

-- ── 3. Al elegir su nombre, captura a su nombre ─────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000252d1');
select app.declarar_personal('00000000-0000-0000-0000-0000000252c2');
do $$
declare r jsonb;
begin
  perform app.fn_espera_cama(pg_temp.k('a2'), 'Pasillo de urgencias');
  assert (select actualizado_por from public.esperas_de_cama where estancia_id = pg_temp.k('a2') and hasta is null)
         = '00000000-0000-0000-0000-0000000252c2';
  r := app.fn_sale_de_unidad(pg_temp.k('a1'), 'HGZ', 'estudio', null, null, null, true);
  assert (select creado_por from public.salidas_de_unidad where id = (r ->> 'id')::uuid)
         = '00000000-0000-0000-0000-0000000252c2', 'la salida queda a su nombre';
end $$;

-- ── 4. Piso: bloqueada no; desbloqueada sí, a nombre de quien la desbloqueó ─────
select pg_temp.como('00000000-0000-0000-0000-0000000252d5');
do $$
begin
  assert app.servicio_id() is null, 'bloqueada sin nombre';
  assert pg_temp.error_de(format($q$select app.fn_cambiar_estado(%L, 'en_evolucion', 'x')$q$, pg_temp.k('a2')))
         like '42501: Sin sesión%';
  assert (app.fn_desbloquear_piso('00000000-0000-0000-0000-0000000252c2', null, '2522')).resultado = 'ok';
  perform app.fn_cambiar_estado(pg_temp.k('a2'), 'en_evolucion', 'Desde el piso');
end $$;
reset role;
do $$
begin
  assert (select personal_declarado_id from auditoria.cambios
           where tabla = 'public.estancias' and registro_id = pg_temp.k('a2') order by id desc limit 1)
         = '00000000-0000-0000-0000-0000000252c2', 'a nombre de quien desbloqueó';
end $$;
set local role authenticated;

-- ── 5. Jefe con su cuenta y enlace por persona: a su nombre ─────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000252f1');
do $$
begin
  assert app.exigir_captura() = '00000000-0000-0000-0000-0000000252b1';
  perform app.fn_regreso_a_unidad(pg_temp.k('a1'));
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000252d4');
do $$
begin
  assert app.exigir_captura() = '00000000-0000-0000-0000-0000000252b1';
end $$;

-- ── 6. B: con nombre, captura en B y no toca A ──────────────────────────────────
reset role;
update public.sesiones_dispositivo set personal_declarado_id = '00000000-0000-0000-0000-0000000252c3'
 where id = '00000000-0000-0000-0000-0000000252d3';
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000252d3');
do $$
begin
  assert pg_temp.error_de(format($q$select app.fn_cambiar_estado(%L, 'en_evolucion', 'x')$q$, pg_temp.k('a1')))
         like 'P0002:%', 'A no existe para B';
  perform app.fn_cambiar_estado(pg_temp.k('b1'), 'en_evolucion', 'En B');
  assert (pg_temp.e(pg_temp.k('b1'))).estado = 'en_evolucion';
end $$;

rollback;
