-- Pruebas de 0602: decisiones del piso (entrevista del 6 dic).
-- 1. Candado de prioritario al egreso: con un prioritario del jefe abierto se bloquean alta y cambio
--    de servicio; alta voluntaria, traslado a otra unidad y defunción salen, y su prioritario se
--    cierra con la nota de su tipo; los demás pendientes se deciden como siempre. Deshacer ese
--    egreso reabre lo cerrado y la prioridad vuelve.
-- 2. Al deshacer un egreso, las series que terminaron con él vuelven como estaban (activa o
--    pausada); la que alguien terminó a mano, no. La vuelta con el periodo en curso vuelve vigente
--    (un solo pendiente abierto); la de un periodo pasado se queda y nace la de ahora, sin omisiones
--    por el tiempo fuera.
-- 3. Reporte del piso: altas voluntarias aparte de las altas y las omisiones de las series por
--    estancia.
-- 4. «Visto» del aviso de asignados: solo el residente asignado lo marca, una vez; quien asignó lo
--    ve con la hora de la unidad.
-- Dos unidades (Mérida y Hermosillo): la vecina no ve ni toca nada. Independiente de la hora real
-- (todo es relativo a now() y a los periodos que nacieron).
begin;
\ir lib/computadora_del_piso.sql
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.rechazo(consulta text) returns jsonb
language plpgsql as $$
declare v_estado text; v_msj text; v_hint text;
begin
  begin
    execute consulta;
  exception when others then
    get stacked diagnostics v_estado = returned_sqlstate, v_msj = message_text, v_hint = pg_exception_hint;
    return jsonb_build_object('estado', v_estado, 'mensaje', v_msj, 'hint', v_hint);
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
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1990OR', p_requiere_protocolo => false,
    p_diagnostico_texto => 'Fractura de prueba') ->> 'estancia_id')::uuid
$$;
-- Lecturas como dueño (sin RLS).
create or replace function pg_temp.pendiente(id uuid) returns public.pendientes
language sql security definer as $$ select * from public.pendientes where id = $1 $$;
create or replace function pg_temp.serie(id uuid) returns public.pendiente_series
language sql security definer as $$ select * from public.pendiente_series where id = $1 $$;
create or replace function pg_temp.vuelta(serie uuid, n integer) returns public.pendiente_serie_vueltas
language sql security definer as $$ select * from public.pendiente_serie_vueltas where serie_id = serie and numero = n $$;
create or replace function pg_temp.vueltas(serie uuid) returns integer
language sql security definer as $$ select count(*)::integer from public.pendiente_serie_vueltas where serie_id = serie $$;
create or replace function pg_temp.omisiones(serie uuid) returns integer
language sql security definer as $$
  select count(*)::integer from public.pendiente_serie_vueltas where serie_id = serie and resultado = 'no_realizada'
$$;
create or replace function pg_temp.abiertos(e uuid, t public.tipo_pendiente) returns integer
language sql security definer as $$
  select count(*)::integer from public.pendientes where estancia_id = e and tipo = t and estado = 'abierto'
$$;
-- La vigente si hay (al reasignar, la retirada y la nueva tienen la misma hora: la de la transacción).
create or replace function pg_temp.asignacion(p uuid) returns public.pendiente_asignaciones
language sql security definer as $$
  select * from public.pendiente_asignaciones where pendiente_id = p
   order by (retirada_en is null) desc, asignada_en desc, id desc limit 1
$$;
-- Lo que no se concede a la app, como dueño.
create or replace function pg_temp.al_dia(servicio uuid, en timestamptz) returns integer
language sql security definer as $$ select app.series_al_dia_en(servicio, en) $$;
create or replace function pg_temp.reporte(en timestamptz) returns jsonb
language sql security definer as $$ select app.reporte_del_piso_en(en) $$;
-- Mueve una serie y sus vueltas `dias` días al pasado (como si hubiera nacido antes).
create or replace function pg_temp.al_pasado(serie uuid, dias integer) returns void
language plpgsql security definer as $$
begin
  set local session_replication_role = replica;
  update public.pendiente_serie_vueltas
     set periodo_desde = periodo_desde - make_interval(days => dias),
         periodo_hasta = periodo_hasta - make_interval(days => dias)
   where serie_id = serie;
  update public.pendiente_series
     set vigente_desde = vigente_desde - make_interval(days => dias), ancla = ancla - dias
   where id = serie;
  set local session_replication_role = origin;
end $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- Unidad A (…a1/b1, Mérida): jefe (e1, auth f1), Res Uno (c1/d1), Res Dos (c2/d2).
-- Unidad B (…a2/b2, Hermosillo): jefe vecino (e2, auth f2) y Res Vecino (c9/d9).
insert into public.unidades (id, nombre, zona_horaria) values
  ('00000000-0000-0000-0000-0000000602a1', 'Hospital de prueba A', 'America/Merida'),
  ('00000000-0000-0000-0000-0000000602a2', 'Hospital de prueba B', 'America/Hermosillo');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000602b1', '00000000-0000-0000-0000-0000000602a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000602b2', '00000000-0000-0000-0000-0000000602a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 10, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000000602b%';
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000602f1', false), ('00000000-0000-0000-0000-0000000602f2', false);
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000602d' || n)::uuid, true from unnest(array[1, 2, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000602e1', '00000000-0000-0000-0000-0000000602a1',
   '00000000-0000-0000-0000-0000000602b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000602f1'),
  ('00000000-0000-0000-0000-0000000602e2', '00000000-0000-0000-0000-0000000602a2',
   '00000000-0000-0000-0000-0000000602b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000602f2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000602c1', '00000000-0000-0000-0000-0000000602a1', '00000000-0000-0000-0000-0000000602b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000602c2', '00000000-0000-0000-0000-0000000602a1', '00000000-0000-0000-0000-0000000602b1', 'residente', 'Res Dos Prueba'),
  ('00000000-0000-0000-0000-0000000602c9', '00000000-0000-0000-0000-0000000602a2', '00000000-0000-0000-0000-0000000602b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000602c%';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000602b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000602b2') as b;
select (app.canjear_enlace((select a from tok), ('00000000-0000-0000-0000-0000000602d' || n)::uuid, null, null)).id
  from unnest(array[1, 2]) n;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000602d9', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

-- ── 0. Privilegios ─────────────────────────────────────────────────────────────
do $$
begin
  assert has_function_privilege('authenticated', 'app.fn_asignados_vistos(uuid[])', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_asignados_vistos(uuid[])', 'EXECUTE');
  assert not has_function_privilege('service_role', 'app.fn_asignados_vistos(uuid[])', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.series_vuelven_al_deshacer(public.estancias, timestamptz)', 'EXECUTE');
  assert not has_function_privilege('service_role', 'app.series_vuelven_al_deshacer(public.estancias, timestamptz)', 'EXECUTE');
  assert not has_column_privilege('authenticated', 'public.pendiente_asignaciones', 'vista_en', 'UPDATE'),
    'nadie escribe directo la marca';
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000602d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000602c9');
select pg_temp.como('00000000-0000-0000-0000-0000000602d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000602c2');
select pg_temp.como('00000000-0000-0000-0000-0000000602d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000602c1');

-- Pacientes de A (Res Uno) y uno de B (Res Vecino).
do $$
begin
  perform pg_temp.guardar('x', pg_temp.ingresar('Voluntaria Prioritario', '6020000001'));
  perform pg_temp.guardar('x_ts', (app.fn_crear_pendiente(pg_temp.k('x'), 'otro', 'Llamar a trabajo social')).id);
  perform pg_temp.guardar('x_cur', (app.fn_crear_pendiente(pg_temp.k('x'), 'curacion')).id);
  perform pg_temp.guardar('y', pg_temp.ingresar('Traslado Prioritario', '6020000002'));
  perform pg_temp.guardar('y_ts', (app.fn_crear_pendiente(pg_temp.k('y'), 'otro', 'Pedir resumen clínico')).id);
  perform pg_temp.guardar('z', pg_temp.ingresar('Defuncion Prioritario', '6020000003'));
  perform pg_temp.guardar('z_ts', (app.fn_crear_pendiente(pg_temp.k('z'), 'ecg')).id);
  perform pg_temp.guardar('s', pg_temp.ingresar('Series Vuelven', '6020000004'));
  perform pg_temp.guardar('t', pg_temp.ingresar('Series Periodo Pasado', '6020000005'));
  perform pg_temp.guardar('w', pg_temp.ingresar('Series Omitidas', '6020000006'));
  perform pg_temp.guardar('v', pg_temp.ingresar('Alta Voluntaria Sola', '6020000007'));
  perform pg_temp.guardar('h', pg_temp.ingresar('Alta Sola', '6020000008'));
  perform pg_temp.guardar('q', pg_temp.ingresar('Asignado Visto', '6020000009'));
  perform pg_temp.guardar('q_p', (app.fn_crear_pendiente(pg_temp.k('q'), 'otro', 'Revisar herida')).id);
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000602d9');
do $$
begin
  perform pg_temp.guardar('b', pg_temp.ingresar('Vecino', '6020000019'));
  perform pg_temp.guardar('b_serie', (app.fn_serie_crear(pg_temp.k('b'), 'curacion') ->> 'serie_id')::uuid);
end $$;

-- El jefe marca prioritarios en X, Y y Z.
select pg_temp.como('00000000-0000-0000-0000-0000000602f1');
do $$
begin
  perform pg_temp.guardar('pr_x', ((app.fn_prioridad_marcar(pg_temp.k('x_ts'))) ->> 'prioridad_id')::uuid);
  perform pg_temp.guardar('pr_y', ((app.fn_prioridad_marcar(pg_temp.k('y_ts'))) ->> 'prioridad_id')::uuid);
  perform pg_temp.guardar('pr_z', ((app.fn_prioridad_marcar(pg_temp.k('z_ts'))) ->> 'prioridad_id')::uuid);
end $$;

-- ── 1. Candado de prioritario al egreso ────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000602d1');
do $$
declare r jsonb; c text; nuevo uuid;
begin
  -- a) Alta y cambio de servicio: bloqueados aunque digan «ya no aplican».
  foreach c in array array[
    format($q$select app.fn_egresar_censo(%L, 'alta', 'propios_medios', p_pendientes => 'no_aplican')$q$, pg_temp.k('x')),
    format($q$select app.fn_egresar_cambio_servicio(%L, 'Medicina interna', p_pendientes => 'no_aplican')$q$, pg_temp.k('x'))] loop
    r := pg_temp.rechazo(c);
    assert r ->> 'estado' = 'P0001' and r ->> 'hint' = 'prioritario_abierto', r::text;
    assert r ->> 'mensaje' like 'No puede salir del censo: el jefe marcó como prioritario «Llamar a trabajo social»%', r::text;
  end loop;
  assert (pg_temp.pendiente(pg_temp.k('x_ts'))).estado = 'abierto';

  -- b) Alta voluntaria: sale. Los demás pendientes se deciden como siempre (sin decirlo, no egresa;
  --    el prioritario no se pregunta).
  r := pg_temp.rechazo(format($q$select app.fn_egresar_censo(%L, 'alta_voluntaria', 'propios_medios')$q$, pg_temp.k('x')));
  assert r ->> 'hint' = 'pendientes_abiertos' and r ->> 'mensaje' like '%Curación%'
     and r ->> 'mensaje' not like '%trabajo social%', r::text;
  r := app.fn_egresar_censo(pg_temp.k('x'), 'alta_voluntaria', 'propios_medios', p_pendientes => 'no_aplican');
  assert (r ->> 'egresado')::boolean, r::text;
  assert (select estado = 'cancelado' and cierre_decision = 'no_aplica'
                 and cierre_nota = 'Al egreso: no se completó (alta voluntaria)'
            from pg_temp.pendiente(pg_temp.k('x_ts'))), (pg_temp.pendiente(pg_temp.k('x_ts')))::text;
  assert (pg_temp.pendiente(pg_temp.k('x_cur'))).cierre_nota = 'Al egreso: ya no aplican';
  assert not exists (select from jsonb_array_elements(app.prioritarios() -> 'activos') x
                      where x ->> 'pendiente_id' = pg_temp.k('x_ts')::text), 'ya no está en la banda';

  -- c) Traslado a otra unidad: sale; su prioritario «no se completó».
  r := app.fn_egresar_censo(pg_temp.k('y'), 'traslado', 'ambulancia', p_pendientes => 'resueltos',
                            p_destino => 'Hospital de tercer nivel de prueba');
  assert (r ->> 'egresado')::boolean, r::text;
  assert (pg_temp.pendiente(pg_temp.k('y_ts'))).cierre_nota = 'Al egreso: no se completó (traslado a otra unidad)';
  assert (pg_temp.pendiente(pg_temp.k('y_ts'))).estado = 'cancelado', 'el prioritario no se da por hecho';

  -- d) Defunción: como antes.
  r := app.fn_egresar_censo(pg_temp.k('z'), 'defuncion', p_pendientes => 'no_aplican');
  assert (r ->> 'egresado')::boolean, r::text;
  assert (pg_temp.pendiente(pg_temp.k('z_ts'))).cierre_nota = 'Al egreso: ya no aplica (defunción)';

  -- e) Deshacer el alta voluntaria: vuelve lo que cerró y la prioridad del jefe sigue al reabierto.
  perform app.fn_deshacer_egreso(pg_temp.k('x'));
  select id into nuevo from public.pendientes
   where estancia_id = pg_temp.k('x') and anterior_id = pg_temp.k('x_ts') and estado = 'abierto';
  assert nuevo is not null, 'el prioritario se reabre';
  assert exists (select from jsonb_array_elements(app.prioritarios() -> 'activos') x
                  where x ->> 'pendiente_id' = nuevo::text), 'y vuelve a la banda';
  assert pg_temp.abiertos(pg_temp.k('x'), 'curacion') = 1;
end $$;

-- La unidad vecina: no egresa ni deshace nada de A, y no ve sus prioritarios.
select pg_temp.como('00000000-0000-0000-0000-0000000602d9');
do $$
begin
  assert (pg_temp.rechazo(format($q$select app.fn_egresar_censo(%L, 'alta_voluntaria', 'propios_medios', p_pendientes => 'no_aplican')$q$,
                                 pg_temp.k('x')))) ->> 'estado' = 'P0002';
  assert (pg_temp.rechazo(format($q$select app.fn_deshacer_egreso(%L)$q$, pg_temp.k('y')))) ->> 'estado' = 'P0002';
  assert jsonb_array_length(app.prioritarios() -> 'activos') = 0;
end $$;

-- ── 2. Las series vuelven al deshacer el egreso ────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000602d1');
do $$
declare r jsonb; v public.pendiente_serie_vueltas;
begin
  perform pg_temp.guardar('s_cur', (app.fn_serie_crear(pg_temp.k('s'), 'curacion') ->> 'serie_id')::uuid);
  perform pg_temp.guardar('s_glu', (app.fn_serie_crear(pg_temp.k('s'), 'otro', 'Glucemia capilar') ->> 'serie_id')::uuid);
  perform pg_temp.guardar('s_dre', (app.fn_serie_crear(pg_temp.k('s'), 'otro', 'Vigilar drenaje') ->> 'serie_id')::uuid);
  perform pg_temp.guardar('s_cur_p1', (pg_temp.vuelta(pg_temp.k('s_cur'), 1)).pendiente_id);
  -- Antes del egreso: una la terminan a mano y otra se pausa.
  perform app.fn_serie_cambiar(pg_temp.k('s_glu'), 'terminar');
  perform app.fn_serie_cambiar(pg_temp.k('s_dre'), 'pausar');
  r := app.fn_egresar_censo(pg_temp.k('s'), 'alta', 'propios_medios', p_pendientes => 'no_aplican');
  assert (r ->> 'egresado')::boolean, r::text;
  assert (pg_temp.serie(pg_temp.k('s_cur'))).terminada_motivo = 'egreso';
  assert (pg_temp.serie(pg_temp.k('s_dre'))).terminada_motivo = 'egreso';
  assert (pg_temp.serie(pg_temp.k('s_glu'))).terminada_motivo = 'manual';

  perform app.fn_deshacer_egreso(pg_temp.k('s'));
  -- La activa vuelve activa, desde ahora; su vuelta en curso vuelve vigente con su pendiente reabierto.
  assert (pg_temp.serie(pg_temp.k('s_cur'))).estado = 'activa'
     and (pg_temp.serie(pg_temp.k('s_cur'))).terminada_en is null
     and (pg_temp.serie(pg_temp.k('s_cur'))).vigente_desde = now(), (pg_temp.serie(pg_temp.k('s_cur')))::text;
  v := pg_temp.vuelta(pg_temp.k('s_cur'), 1);
  assert v.resultado is null and v.pendiente_id <> pg_temp.k('s_cur_p1'), v::text;
  assert (pg_temp.pendiente(v.pendiente_id)).estado = 'abierto'
     and (pg_temp.pendiente(v.pendiente_id)).anterior_id = pg_temp.k('s_cur_p1');
  assert pg_temp.vueltas(pg_temp.k('s_cur')) = 1 and pg_temp.omisiones(pg_temp.k('s_cur')) = 0;
  assert pg_temp.abiertos(pg_temp.k('s'), 'curacion') = 1, 'un solo pendiente de la vuelta, sin duplicados';
  -- La pausada vuelve pausada, sin vuelta abierta.
  assert (pg_temp.serie(pg_temp.k('s_dre'))).estado = 'pausada';
  assert not exists (select from public.pendientes where estancia_id = pg_temp.k('s') and estado = 'abierto'
                        and descripcion = 'Vigilar drenaje');
  -- La que terminaron a mano no vuelve.
  assert (pg_temp.serie(pg_temp.k('s_glu'))).estado = 'terminada';
  assert not exists (select from public.pendientes where estancia_id = pg_temp.k('s') and estado = 'abierto'
                        and descripcion = 'Glucemia capilar');
  -- Constancia: quién y por qué.
  assert exists (select from public.pendiente_serie_cambios
                  where serie_id = pg_temp.k('s_cur') and accion = 'reanudar'
                    and despues ->> 'motivo' = 'egreso_deshecho'
                    and por = '00000000-0000-0000-0000-0000000602c1');
  -- Y sigue funcionando: «Terminar» la deja terminada otra vez.
  r := app.fn_serie_cambiar(pg_temp.k('s_cur'), 'terminar');
  assert (pg_temp.serie(pg_temp.k('s_cur'))).terminada_motivo = 'manual';

  -- T: el periodo de su vuelta ya pasó cuando se deshace el egreso (estuvo fuera días).
  perform pg_temp.guardar('t_cur', (app.fn_serie_crear(pg_temp.k('t'), 'curacion') ->> 'serie_id')::uuid);
  perform app.fn_egresar_censo(pg_temp.k('t'), 'alta', 'propios_medios', p_pendientes => 'no_aplican');
end $$;
reset role;
select pg_temp.al_pasado(pg_temp.k('t_cur'), 3);
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000602d1');
do $$
declare v public.pendiente_serie_vueltas;
begin
  perform app.fn_deshacer_egreso(pg_temp.k('t'));
  assert (pg_temp.serie(pg_temp.k('t_cur'))).estado = 'activa';
  assert (pg_temp.vuelta(pg_temp.k('t_cur'), 1)).resultado = 'terminada', 'la vuelta pasada se queda como está';
  v := pg_temp.vuelta(pg_temp.k('t_cur'), 2);
  assert v.resultado is null and v.periodo_desde <= now() and v.periodo_hasta > now(), v::text;
  assert pg_temp.vueltas(pg_temp.k('t_cur')) = 2 and pg_temp.omisiones(pg_temp.k('t_cur')) = 0,
    'el tiempo fuera no cuenta como omisión';
  assert pg_temp.abiertos(pg_temp.k('t'), 'curacion') = 1;
end $$;

-- La pared: una serie terminada solo vuelve por el egreso y con el paciente en el censo.
reset role;
do $$
begin
  assert (pg_temp.rechazo(format($q$update public.pendiente_series set estado = 'activa', terminada_en = null,
                                     terminada_por = null, terminada_motivo = null where id = %L$q$, pg_temp.k('s_glu'))))
         ->> 'mensaje' = 'La serie ya terminó', 'la terminada a mano no vuelve';
end $$;

-- ── 3. Reporte del piso ────────────────────────────────────────────────────────
-- W: una serie con tres periodos sin hacer (la vuelta de hace tres días, dos huecos y la de hoy).
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000602d1');
do $$
begin
  perform pg_temp.guardar('w_cur', (app.fn_serie_crear(pg_temp.k('w'), 'curacion') ->> 'serie_id')::uuid);
  perform app.fn_egresar_censo(pg_temp.k('v'), 'alta_voluntaria', 'propios_medios', p_pendientes => 'no_aplican');
  perform app.fn_egresar_censo(pg_temp.k('h'), 'alta', 'propios_medios', p_pendientes => 'no_aplican');
end $$;
reset role;
select pg_temp.al_pasado(pg_temp.k('w_cur'), 3);
select pg_temp.al_dia('00000000-0000-0000-0000-0000000602b1', now()) >= 3;
select pg_temp.como('00000000-0000-0000-0000-0000000602f1');
do $$
declare
  r jsonb := pg_temp.reporte(now());
  w jsonb;
begin
  -- Hoy: H (alta) y V (voluntaria), aparte; X se deshizo (no cuenta); Y traslado; Z defunción.
  assert (r -> 'hoy' ->> 'altas')::int = 1, r -> 'hoy';
  assert (r -> 'hoy' ->> 'altas_voluntarias')::int = 1, r -> 'hoy';
  assert (r -> 'hoy' ->> 'traslados')::int = 1 and (r -> 'hoy' ->> 'defunciones')::int = 1, r -> 'hoy';
  -- Las omisiones por estancia: W con 3 seguidas; S ya no tiene series vivas (curación terminada a
  -- mano; el drenaje en pausa sí cuenta, sin omisiones); nada de B.
  select x into w from jsonb_array_elements(r -> 'series') x where x ->> 'estancia_id' = pg_temp.k('w')::text;
  assert (w ->> 'omisiones')::int = 3 and (w ->> 'seguidas')::int = 3, r -> 'series';
  assert exists (select from jsonb_array_elements(r -> 'series') x
                  where x ->> 'estancia_id' = pg_temp.k('s')::text and (x ->> 'omisiones')::int = 0), r -> 'series';
  assert not exists (select from jsonb_array_elements(r -> 'series') x
                      where x ->> 'estancia_id' = pg_temp.k('b')::text), 'la serie de B no es de A';
  assert not exists (select from jsonb_array_elements(r -> 'series') x
                      where x ->> 'estancia_id' in (pg_temp.k('v')::text, pg_temp.k('h')::text)), 'sin egresados';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000602f2');
do $$
declare r jsonb := pg_temp.reporte(now());
begin
  assert jsonb_array_length(r -> 'series') = 1 and r #>> '{series,0,estancia_id}' = pg_temp.k('b')::text, r -> 'series';
  assert (r -> 'hoy' ->> 'altas')::int = 0 and (r -> 'hoy' ->> 'altas_voluntarias')::int = 0, 'nada de A';
end $$;

-- ── 4. «Visto» del aviso de asignados ──────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000602f1');
set local role authenticated;
do $$
declare x jsonb;
begin
  perform app.fn_asignar_pendiente(pg_temp.k('q_p'), '00000000-0000-0000-0000-0000000602c1');
  select a into x from jsonb_array_elements(app.asignaciones_de_pendientes()) a
   where a ->> 'pendiente_id' = pg_temp.k('q_p')::text;
  assert (x ->> 'por_mi')::boolean and x -> 'vista_en' = 'null'::jsonb and x -> 'vista_hora' = 'null'::jsonb, x;
end $$;
-- Sin sesión, 42501. Res Dos (no es suyo) y el vecino no lo marcan.
select pg_temp.como(null);
do $$
begin
  assert (pg_temp.rechazo('select app.fn_asignados_vistos(array[gen_random_uuid()])')) ->> 'estado' = '42501';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000602d2');
select app.fn_asignados_vistos(array[pg_temp.k('q_p')]) = 0;
select pg_temp.como('00000000-0000-0000-0000-0000000602d9');
do $$
begin
  assert app.fn_asignados_vistos(array[pg_temp.k('q_p')]) = 0, 'la vecina no toca nada';
  assert not exists (select from jsonb_array_elements(app.asignaciones_de_pendientes()) a
                      where a ->> 'pendiente_id' = pg_temp.k('q_p')::text), 'ni lo ve';
  assert app.mis_asignados() = '[]'::jsonb;
end $$;
do $$
begin
  assert (pg_temp.asignacion(pg_temp.k('q_p'))).vista_en is null;
end $$;
-- Res Uno lo ve: se marca una vez.
select pg_temp.como('00000000-0000-0000-0000-0000000602d1');
do $$
declare x jsonb; v timestamptz;
begin
  assert (app.mis_asignados() -> 0 -> 'vista_en') = 'null'::jsonb;
  assert app.fn_asignados_vistos(array[pg_temp.k('q_p'), gen_random_uuid()]) = 1;
  v := (pg_temp.asignacion(pg_temp.k('q_p'))).vista_en;
  assert v = now();
  assert app.fn_asignados_vistos(array[pg_temp.k('q_p')]) = 0, 'una sola vez';
  assert (pg_temp.asignacion(pg_temp.k('q_p'))).vista_en = v;
  assert (app.mis_asignados() -> 0 ->> 'vista_en')::timestamptz = v;
  -- Para Res Uno no es «por mí».
  select a into x from jsonb_array_elements(app.asignaciones_de_pendientes()) a
   where a ->> 'pendiente_id' = pg_temp.k('q_p')::text;
  assert not (x ->> 'por_mi')::boolean and (x ->> 'para_mi')::boolean, x;
  assert (pg_temp.rechazo(format($q$update public.pendiente_asignaciones set vista_en = null where pendiente_id = %L$q$,
                                 pg_temp.k('q_p')))) ->> 'estado' = '42501', 'nadie escribe directo';
end $$;
-- Quien asignó lo ve con la hora de su unidad.
select pg_temp.como('00000000-0000-0000-0000-0000000602f1');
do $$
declare x jsonb;
begin
  select a into x from jsonb_array_elements(app.asignaciones_de_pendientes()) a
   where a ->> 'pendiente_id' = pg_temp.k('q_p')::text;
  assert (x ->> 'por_mi')::boolean, x;
  -- La hora de la marca (no la de ahora: entre bloques puede cambiar el minuto).
  assert x ->> 'vista_hora'
         = to_char((pg_temp.asignacion(pg_temp.k('q_p'))).vista_en at time zone 'America/Merida', 'HH24:MI'), x;
  -- Reasignar sigue funcionando (la vista queda en la fila retirada; la nueva empieza sin ver).
  perform app.fn_asignar_pendiente(pg_temp.k('q_p'), '00000000-0000-0000-0000-0000000602c2');
  assert (pg_temp.asignacion(pg_temp.k('q_p'))).asignada_a = '00000000-0000-0000-0000-0000000602c2'
     and (pg_temp.asignacion(pg_temp.k('q_p'))).vista_en is null;
end $$;
-- La marca no se borra ni se cambia.
reset role;
do $$
begin
  assert (pg_temp.rechazo(format($q$update public.pendiente_asignaciones set vista_en = now() + interval '1 hour'
                                     where pendiente_id = %L and vista_en is not null$q$, pg_temp.k('q_p'))))
         ->> 'estado' = 'P0001';
end $$;

rollback;
