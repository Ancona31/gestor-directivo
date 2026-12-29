-- Pruebas de 0591: candado contra el doble trabajo. Un pendiente se cierra (o cumple su primer
-- tiempo) una vez: quien llega después recibe P0001 con quién y cuándo (hint ya_cerrado o
-- ya_avanzado, detail en JSON); el doble toque de la MISMA persona devuelve lo que había, sin
-- filas nuevas ni auditoría doble. Caminos: Hecho / No aplica (fn_decidir_pendiente, el cierre
-- del segundo tiempo y «Otro»), «Ya la entregué sin imprimir», asignar, anular, «Voy yo» y marcar
-- prioritario, y la valoración con su pendiente. La unidad vecina no ve ni toca nada (ni el nombre
-- de quien lo cerró). La concurrencia real (dos conexiones) está en concurrencia_doble_trabajo.sh.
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
-- El rechazo completo: estado, mensaje, hint y detail.
create or replace function pg_temp.rechazo(consulta text) returns jsonb
language plpgsql as $$
declare v_estado text; v_msj text; v_hint text; v_det text;
begin
  begin
    execute consulta;
  exception when others then
    get stacked diagnostics v_estado = returned_sqlstate, v_msj = message_text,
                            v_hint = pg_exception_hint, v_det = pg_exception_detail;
    return jsonb_build_object('estado', v_estado, 'mensaje', v_msj, 'hint', v_hint,
                              'detail', case when v_det like '{%' then v_det::jsonb end);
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

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- Unidad A (…a1/b1): jefe (e1, auth f1), Res Uno (c1/d1, R1), Res Dos (c2/d2, R2).
-- Unidad B (…a2/b2): Res Vecino (c9/d9).
insert into public.unidades (id, nombre, zona_horaria) values
  ('00000000-0000-0000-0000-0000000591a1', 'Hospital de prueba A', 'America/Merida'),
  ('00000000-0000-0000-0000-0000000591a2', 'Hospital de prueba B', 'America/Mexico_City');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000591b1', '00000000-0000-0000-0000-0000000591a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000591b2', '00000000-0000-0000-0000-0000000591a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 10, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000000591b%';
insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-0000000591f1', false);
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000591d' || n)::uuid, true from unnest(array[1, 2, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000591e1', '00000000-0000-0000-0000-0000000591a1',
   '00000000-0000-0000-0000-0000000591b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000591f1');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000591c1', '00000000-0000-0000-0000-0000000591a1', '00000000-0000-0000-0000-0000000591b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000591c2', '00000000-0000-0000-0000-0000000591a1', '00000000-0000-0000-0000-0000000591b1', 'residente', 'Res Dos Prueba'),
  ('00000000-0000-0000-0000-0000000591c9', '00000000-0000-0000-0000-0000000591a2', '00000000-0000-0000-0000-0000000591b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, case right(p.id::text, 1) when '2' then 'R2' else 'R1' end
  from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000591c%';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000591b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000591b2') as b;
select (app.canjear_enlace((select a from tok), ('00000000-0000-0000-0000-0000000591d' || n)::uuid, null, null)).id
  from unnest(array[1, 2]) n;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000591d9', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

-- ── 0. Privilegios: las piezas del rechazo son internas ───────────────────────
do $$
begin
  assert not has_function_privilege('authenticated', 'app.rechazar_ya_hecho(text, uuid, timestamptz, uuid)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.persona_breve(uuid, uuid)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.pendiente_ya_cerrado_por_mi(public.pendientes)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.solicitud_ya_registrada_por_mi(public.pendientes)', 'EXECUTE');
  assert has_function_privilege('authenticated',
    'app.fn_capturar_valoracion(uuid, public.tipo_valoracion, public.resultado_valoracion, date, text, text, uuid, uuid, jsonb)',
    'EXECUTE');
  assert not has_function_privilege('anon',
    'app.fn_capturar_valoracion(uuid, public.tipo_valoracion, public.resultado_valoracion, date, text, text, uuid, uuid, jsonb)',
    'EXECUTE');
  -- «hace cuánto», sin zona horaria.
  assert app.hace_cuanto(now()) = 'hace un momento';
  assert app.hace_cuanto(now() - interval '2 minutes 10 seconds') = 'hace 2 min';
  assert app.hace_cuanto(now() - interval '3 hours') = 'hace 3 h';
  assert app.hace_cuanto(now() - interval '30 hours') = 'hace 1 día';
  assert app.hace_cuanto(now() - interval '3 days') = 'hace 3 días';
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000591d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000591c9');
select pg_temp.como('00000000-0000-0000-0000-0000000591d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000591c2');
select pg_temp.como('00000000-0000-0000-0000-0000000591d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000591c1');

-- ── 1. Res Uno ingresa y pide ─────────────────────────────────────────────────
do $$
begin
  perform pg_temp.guardar('a', pg_temp.ingresar('Candado A', '5910000001', '301'));
  perform pg_temp.guardar('cur', (app.fn_crear_pendiente(pg_temp.k('a'), 'curacion')).id);
  perform pg_temp.guardar('otro', (app.fn_crear_pendiente(pg_temp.k('a'), 'otro', 'Hablar con la familia',
                                                       '{"escrito": true}')).id);
  perform pg_temp.guardar('rx', (app.fn_crear_pendiente(pg_temp.k('a'), 'rx_torax')).id);
  perform pg_temp.guardar('vpo', (app.fn_crear_pendiente(pg_temp.k('a'), 'vpo')).id);
  perform pg_temp.guardar('prio', (app.fn_crear_pendiente(pg_temp.k('a'), 'otro', 'Llamar a trabajo social')).id);
  perform pg_temp.guardar('ecg', (app.fn_crear_pendiente(pg_temp.k('a'), 'ecg')).id);
  perform pg_temp.guardar('na', (app.fn_crear_pendiente(pg_temp.k('a'), 'otro', 'Revisar dieta')).id);
end $$;

-- ── 2. Res Dos cierra; Res Uno llega tarde ────────────────────────────────────
-- Huella de la auditoría del pendiente tras el primer cierre: ni el doble toque ni los rechazos la
-- mueven.
reset role;
create temp table huella (n bigint);
grant select, insert on huella to authenticated;
create or replace function pg_temp.huella_auditoria(p uuid) returns bigint
language sql security definer as $$ select count(*) from auditoria.cambios where registro_id = p $$;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000591d2');
do $$
begin
  perform app.fn_decidir_pendiente(pg_temp.k('cur'), 'hecho');
end $$;
reset role;
insert into huella select pg_temp.huella_auditoria(pg_temp.k('cur'));
set local role authenticated;
do $$
declare r jsonb;
begin
  -- Doble toque de Res Dos: lo mismo, sin otra fila ni otra auditoría.
  r := app.fn_decidir_pendiente(pg_temp.k('cur'), 'hecho');
  assert (r ->> 'repetido')::boolean and r -> 'pendiente' ->> 'estado' = 'resuelto', r::text;
  r := app.fn_resolver_pendiente(pg_temp.k('cur'));
  assert (r ->> 'repetido')::boolean, r::text;
  perform app.fn_decidir_pendiente(pg_temp.k('na'), 'no_aplica', 'Ya no hace falta');
end $$;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000591d1');
do $$
declare r jsonb;
begin
  r := pg_temp.rechazo(format($q$select app.fn_resolver_pendiente(%L)$q$, pg_temp.k('cur')));
  assert r ->> 'estado' = 'P0001' and r ->> 'hint' = 'ya_cerrado', r::text;
  assert r ->> 'mensaje' = 'Ya lo cerró R2 Res Dos Prueba · hace un momento', r::text;
  assert r -> 'detail' ->> 'ya' = 'cerrado' and r -> 'detail' -> 'por' ->> 'nombre' = 'Res Dos Prueba'
     and r -> 'detail' -> 'por' ->> 'grado' = 'R2' and r -> 'detail' -> 'por' ->> 'tipo' = 'residente'
     and (r -> 'detail' ->> 'en')::timestamptz is not null, r::text;
  -- «No aplica» y el cierre del segundo tiempo con nota: el mismo rechazo.
  r := pg_temp.rechazo(format($q$select app.fn_decidir_pendiente(%L, 'no_aplica', 'No hizo falta')$q$, pg_temp.k('cur')));
  assert r ->> 'hint' = 'ya_cerrado', r::text;
  r := pg_temp.rechazo(format($q$select app.fn_cancelar_pendiente(%L, 'No hizo falta')$q$, pg_temp.k('cur')));
  assert r ->> 'hint' = 'ya_cerrado', r::text;
  -- Lo que Res Dos marcó «No aplica».
  r := pg_temp.rechazo(format($q$select app.fn_resolver_pendiente(%L)$q$, pg_temp.k('na')));
  assert r ->> 'mensaje' like 'Ya lo cerró R2 Res Dos Prueba: no aplica · %' and r -> 'detail' ->> 'ya' = 'no_aplica', r::text;
  -- Anular lo que otro ya cerró: dice quién.
  r := pg_temp.rechazo(format($q$select app.fn_anular_pendiente(%L, 'repetido')$q$, pg_temp.k('cur')));
  assert r ->> 'hint' = 'ya_cerrado' and r ->> 'mensaje' like 'Ya lo cerró R2 Res Dos%', r::text;
end $$;
reset role;
do $$
begin
  assert (select count(*) from public.pendientes where id = pg_temp.k('cur') and cerrado_por = '00000000-0000-0000-0000-0000000591c2') = 1;
  assert pg_temp.huella_auditoria(pg_temp.k('cur')) = (select n from huella),
    'ni el doble toque ni los rechazos dejan auditoría';
end $$;
set local role authenticated;

-- ── 3. Anulado por quien lo agregó ────────────────────────────────────────────
do $$
declare r jsonb;
begin
  perform app.fn_anular_pendiente(pg_temp.k('otro'), 'repetido');
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000591d2');
do $$
declare r jsonb;
begin
  r := pg_temp.rechazo(format($q$select app.fn_resolver_pendiente(%L, 'Ya se habló')$q$, pg_temp.k('otro')));
  assert r ->> 'mensaje' like 'Ya lo anuló R1 Res Uno Prueba · %' and r -> 'detail' ->> 'ya' = 'anulado', r::text;
end $$;

-- ── 4. Primer tiempo («Ya la entregué sin imprimir») ──────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000591d1');
do $$
declare r jsonb;
begin
  r := app.fn_pendiente_solicitar(pg_temp.k('rx'), gen_random_uuid());
  assert not (r ->> 'repetida')::boolean, r::text;
  -- Doble toque con otra clave: la misma solicitud.
  r := app.fn_pendiente_solicitar(pg_temp.k('rx'), gen_random_uuid());
  assert (r ->> 'repetida')::boolean, r::text;
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000591d2');
do $$
declare r jsonb;
begin
  r := pg_temp.rechazo(format($q$select app.fn_pendiente_solicitar(%L, gen_random_uuid())$q$, pg_temp.k('rx')));
  assert r ->> 'estado' = 'P0001' and r ->> 'hint' = 'ya_avanzado', r::text;
  assert r ->> 'mensaje' like 'Ya la entregó R1 Res Uno Prueba · %' and r -> 'detail' ->> 'ya' = 'sin_imprimir', r::text;
  -- El cierre del segundo tiempo («Ya está») sí es de quien sea.
  r := app.fn_decidir_pendiente(pg_temp.k('rx'), 'hecho', 'Se recabó');
  assert r -> 'pendiente' ->> 'estado' = 'resuelto', r::text;
end $$;
reset role;
do $$
begin
  assert (select count(*) from public.pendiente_solicitudes where pendiente_id = pg_temp.k('rx')) = 1,
    'una sola solicitud';
end $$;
set local role authenticated;

-- ── 5. Valoración con su pendiente ────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000591d2');
do $$
declare v public.valoraciones; w public.valoraciones;
begin
  perform pg_temp.guardar('v1', (app.fn_capturar_valoracion(pg_temp.k('a'), 'vpo', 'apto',
    p_clave_idempotencia => gen_random_uuid(), p_pendiente => pg_temp.k('vpo'))).id);
  -- Doble toque (otra clave): la misma valoración.
  w := app.fn_capturar_valoracion(pg_temp.k('a'), 'vpo', 'apto',
    p_clave_idempotencia => gen_random_uuid(), p_pendiente => pg_temp.k('vpo'));
  assert w.id = pg_temp.k('v1'), 'el doble toque devuelve la misma valoración';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000591d1');
do $$
declare r jsonb;
begin
  r := pg_temp.rechazo(format($q$select app.fn_capturar_valoracion(%L, 'vpo', 'apto', p_pendiente => %L)$q$,
                              pg_temp.k('a'), pg_temp.k('vpo')));
  assert r ->> 'hint' = 'ya_cerrado' and r ->> 'mensaje' like 'Ya lo cerró R2 Res Dos Prueba · %', r::text;
  -- Un pendiente de otro tipo o de otro paciente no cuela.
  assert pg_temp.error_de(format($q$select app.fn_capturar_valoracion(%L, 'vpa', 'apto', p_pendiente => %L)$q$,
                                 pg_temp.k('a'), pg_temp.k('vpo'))) like 'P0002:%';
end $$;
reset role;
do $$
begin
  assert (select count(*) from public.valoraciones where estancia_id = pg_temp.k('a') and tipo = 'vpo') = 1,
    'una sola valoración';
end $$;
set local role authenticated;

-- ── 6. Prioritario: «Voy yo» y marcar sobre algo ya cerrado; asignar ──────────
select pg_temp.como('00000000-0000-0000-0000-0000000591f1');
do $$
begin
  perform pg_temp.guardar('pr', ((app.fn_prioridad_marcar(pg_temp.k('prio'))) ->> 'prioridad_id')::uuid);
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000591d2');
do $$
begin
  perform app.fn_resolver_pendiente(pg_temp.k('prio'), 'Ya se llamó');
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000591d1');
do $$
declare r jsonb;
begin
  r := pg_temp.rechazo(format($q$select app.fn_prioridad_tomar(%L)$q$, pg_temp.k('pr')));
  assert r ->> 'hint' = 'ya_cerrado' and r ->> 'mensaje' like 'Ya lo cerró R2 Res Dos Prueba · %', r::text;
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000591f1');
do $$
declare r jsonb;
begin
  r := pg_temp.rechazo(format($q$select app.fn_prioridad_marcar(%L)$q$, pg_temp.k('cur')));
  assert r ->> 'hint' = 'ya_cerrado' and r ->> 'mensaje' like 'Ya lo cerró R2 Res Dos%', r::text;
  r := pg_temp.rechazo(format($q$select app.fn_asignar_pendiente(%L, %L)$q$, pg_temp.k('cur'),
                              '00000000-0000-0000-0000-0000000591c1'));
  assert r ->> 'hint' = 'ya_cerrado' and r ->> 'mensaje' like 'Ya lo cerró R2 Res Dos%', r::text;
  -- El jefe también recibe el rechazo al cerrar lo que otro cerró.
  r := pg_temp.rechazo(format($q$select app.fn_resolver_pendiente(%L)$q$, pg_temp.k('cur')));
  assert r ->> 'hint' = 'ya_cerrado', r::text;
end $$;

-- ── 7. Lo cerró el sistema (sin persona) ──────────────────────────────────────
reset role;
update public.pendientes set estado = 'resuelto', cerrado_en = now() - interval '5 minutes', cerrado_por = null,
       cierre_nota = 'Se cerró solo'
 where id = pg_temp.k('ecg');
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000591d1');
do $$
declare r jsonb;
begin
  r := pg_temp.rechazo(format($q$select app.fn_resolver_pendiente(%L)$q$, pg_temp.k('ecg')));
  assert r ->> 'mensaje' = 'Ya se cerró · hace 5 min' and r -> 'detail' -> 'por' = 'null'::jsonb, r::text;
end $$;

-- ── 8. La vecina: ni toca ni sabe quién lo cerró ──────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000591d9');
do $$
declare r jsonb; t text;
begin
  foreach t in array array['cur', 'prio', 'rx'] loop
    r := pg_temp.rechazo(format($q$select app.fn_resolver_pendiente(%L)$q$, pg_temp.k(t)));
    assert r ->> 'estado' = 'P0002' and r ->> 'mensaje' = 'Pendiente no encontrado' and coalesce(r ->> 'hint', '') = '', r::text;
    r := pg_temp.rechazo(format($q$select app.fn_pendiente_solicitar(%L)$q$, pg_temp.k(t)));
    assert r ->> 'estado' = 'P0002' and r ->> 'mensaje' not like '%Res%', r::text;
  end loop;
  r := pg_temp.rechazo(format($q$select app.fn_capturar_valoracion(%L, 'vpo', 'apto', p_pendiente => %L)$q$,
                              pg_temp.k('a'), pg_temp.k('vpo')));
  assert r ->> 'mensaje' not like '%Res Dos%', r::text;
end $$;
reset role;

rollback;
