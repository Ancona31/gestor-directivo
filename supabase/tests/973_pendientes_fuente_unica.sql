-- Pruebas de 0973–0976 (p3): los pendientes de Piso, una sola fuente y una sola lista.
--   1. Cirugía para mañana: sus pendientes de preparación nacen solos (anticoagulante solo si lo tiene),
--      una sola vez; se retiran al moverla o suspenderla y regresan si vuelve a mañana. La casilla de
--      «Preparar para mañana» palomea el pendiente real y el Resumen dice lo mismo que la lista.
--   2. Jefe/base y residente: la misma lista (misma lectura).
--   4. Laboratorio grave y laboratorios vencidos de un programado: su pendiente, una sola vez.
--   5. Cada pendiente dice qué guardia lo dejó; la entrega guarda la lista.
--   6. La unidad vecina no ve ni toca nada.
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
create or replace function pg_temp.ingresar(nombre text, nss text, anticoag boolean) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura de prueba',
    p_ingreso_en => now() - interval '5 days', p_comorbilidades => '{}', p_alergias => '{}',
    p_anticoagulante => anticoag, p_anticoagulante_detalle => case when anticoag then 'warfarina' end,
    p_requiere_protocolo => true) ->> 'estancia_id')::uuid
$$;
-- Lo de preparación de una cirugía, por estado (security definer: lo mira la prueba, no la sesión).
create or replace function pg_temp.prep(cx uuid, edo text) returns bigint
language sql security definer as $$
  select count(*) from public.pendientes where datos #>> '{preparacion,cirugia_id}' = cx::text and estado::text = edo
$$;
create or replace function pg_temp.cirugia(nombre text, est uuid) returns uuid
language sql security definer as $$
  insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado, procedimiento_planeado_texto)
  select e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', 'programada', 'RAFI de ' || nombre
    from public.estancias e where e.id = est
  returning id
$$;
create or replace function pg_temp.manana(u uuid) returns date
language sql as $$ select app.guardia_de_la_unidad(u, now()) + 1 $$;

-- ── Datos: dos unidades ────────────────────────────────────────────────────────
-- A (…a1/b1): Res Uno y Dra. Base (c1, c2; la computadora del piso d1), guardias «A» y «B». B (…a2/b2): Res Vecino (c9/d9).
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000973a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000973a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000973b1', '00000000-0000-0000-0000-0000000973a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000973b2', '00000000-0000-0000-0000-0000000973a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 40, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000000973b%';
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000973d' || n)::uuid, true from unnest(array[1, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000973c1', '00000000-0000-0000-0000-0000000973a1', '00000000-0000-0000-0000-0000000973b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000973c2', '00000000-0000-0000-0000-0000000973a1', '00000000-0000-0000-0000-0000000973b1', 'medico_base', 'Dra. Base Prueba'),
  ('00000000-0000-0000-0000-0000000973c9', '00000000-0000-0000-0000-0000000973a2', '00000000-0000-0000-0000-0000000973b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id in ('00000000-0000-0000-0000-0000000973c1', '00000000-0000-0000-0000-0000000973c9');
insert into public.guardias (id, unidad_id, servicio_id, nombre) values
  ('00000000-0000-0000-0000-0000000973e1', '00000000-0000-0000-0000-0000000973a1', '00000000-0000-0000-0000-0000000973b1', 'A'),
  ('00000000-0000-0000-0000-0000000973e2', '00000000-0000-0000-0000-0000000973a1', '00000000-0000-0000-0000-0000000973b1', 'B');
-- Hoy (día de guardia de A) le toca a la guardia «A».
insert into public.guardia_rotaciones (unidad_id, servicio_id, desde, orden)
values ('00000000-0000-0000-0000-0000000973a1', '00000000-0000-0000-0000-0000000973b1',
        app.guardia_de_la_unidad('00000000-0000-0000-0000-0000000973a1', now()),
        array['00000000-0000-0000-0000-0000000973e1', '00000000-0000-0000-0000-0000000973e2']::uuid[]);
select (app.canjear_enlace(app.crear_enlace_piso('00000000-0000-0000-0000-0000000973b1'),
                           '00000000-0000-0000-0000-0000000973d1', null, null)).id;
select (app.canjear_enlace(app.crear_enlace_piso('00000000-0000-0000-0000-0000000973b2'),
                           '00000000-0000-0000-0000-0000000973d9', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
create temp table ids_residente (id text);
grant select, insert on ids_residente to authenticated;

do $$
begin
  assert not has_function_privilege('authenticated', 'app.preparacion_asegurar(uuid)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.pendientes_del_servicio_en(timestamptz)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.pendientes_del_servicio()', 'EXECUTE');
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000973d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000973c9');
select pg_temp.guardar('vecino', pg_temp.ingresar('Vecino', '9720000099', false));
select pg_temp.como('00000000-0000-0000-0000-0000000973d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000973c1');
select pg_temp.guardar('anti', pg_temp.ingresar('Anticoagulado', '9720000001', true));
select pg_temp.guardar('sin', pg_temp.ingresar('Sin anticoagulante', '9720000002', false));
reset role;

-- ── 1. Programada para mañana: nacen solos, una vez; se retiran y regresan ──────
do $$
declare
  u uuid := '00000000-0000-0000-0000-0000000973a1';
  cx uuid := pg_temp.guardar('cx_anti', pg_temp.cirugia('anti', pg_temp.k('anti')));
  cy uuid := pg_temp.guardar('cx_sin', pg_temp.cirugia('sin', pg_temp.k('sin')));
  p public.pendientes;
begin
  -- Como lo hace Quirófano al programar (app.preparar_cirugia_interna, sin cambios).
  perform app.preparar_cirugia_interna(cx, pg_temp.manana(u));
  perform app.preparar_cirugia_interna(cy, pg_temp.manana(u));
  assert pg_temp.prep(cx, 'abierto') = 4, 'con anticoagulante: cuatro';
  assert pg_temp.prep(cy, 'abierto') = 3, 'sin anticoagulante: tres';
  select * into p from public.pendientes
   where datos #>> '{preparacion,cirugia_id}' = cx::text and datos #>> '{preparacion,tarea}' = 'suspender_anticoagulante';
  assert p.descripcion like 'Suspender warfarina · cirugía del %' and p.tipo = 'otro' and p.origen = 'regla', p.descripcion;
  assert exists (select from public.pendientes where datos #>> '{preparacion,cirugia_id}' = cx::text
                   and descripcion like 'Cruzar paquetes%');
  -- Idempotente: la tarea programada y otra vuelta del disparador no duplican.
  perform app.preparar_cirugias_de_manana();
  perform app.preparar_cirugia_interna(cx, pg_temp.manana(u));
  assert pg_temp.prep(cx, 'abierto') = 4 and pg_temp.prep(cx, 'cancelado') = 0;
  -- 0978: indicaciones y antibiótico van dentro de «Preparar para quirófano».
  assert not exists (select from public.pendientes where datos #>> '{preparacion,cirugia_id}' = cx::text
                       and datos #>> '{preparacion,tarea}' in ('indicaciones', 'antibiotico'));
  assert exists (select from public.pendientes where datos #>> '{preparacion,cirugia_id}' = cx::text
                   and descripcion like 'Preparar para quirófano · indicaciones y antibiótico · cirugía del %');
  -- Se mueve a pasado mañana + 1: se retiran (por sistema) y no nace nada aún.
  perform app.preparar_cirugia_interna(cx, pg_temp.manana(u) + 2);
  assert pg_temp.prep(cx, 'abierto') = 0 and pg_temp.prep(cx, 'cancelado') = 4;
  assert (select bool_and(cierre_nota = 'Retirado: la cirugía cambió de fecha' and cerrado_por is null)
            from public.pendientes where datos #>> '{preparacion,cirugia_id}' = cx::text);
  -- Regresa a mañana: nacen otra vez (encadenados a los retirados).
  perform app.preparar_cirugia_interna(cx, pg_temp.manana(u));
  assert pg_temp.prep(cx, 'abierto') = 4, 'regresan';
  -- Suspendida: se retiran.
  update public.cirugias set estado = 'suspendida' where id = cy;
  assert pg_temp.prep(cy, 'abierto') = 0
     and exists (select from public.pendientes where datos #>> '{preparacion,cirugia_id}' = cy::text
                   and cierre_nota = 'Retirado: la cirugía se suspendió');
end $$;

-- ── 1, 2 y 5. La casilla, la lista y la guardia ─────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000973d1');
do $$
declare
  cx uuid := pg_temp.k('cx_anti');
  l jsonb;
  h jsonb;
  r jsonb;
begin
  perform app.fn_marcar_preparacion(cx, 'ayuno');
  h := app.hoy_en_el_piso();
  assert jsonb_array_length(h -> 'preparar_manana') = 1, h -> 'preparar_manana';
  assert h #> '{preparar_manana,0,tareas}' = '{"ayuno": true, "suspender_anticoagulante": false, "preparar_quirofano": false, "cruzar_paquetes": false}'::jsonb,
    h #> '{preparar_manana,0,tareas}';
  l := app.pendientes_del_servicio();
  -- La lista trae lo de preparación (abiertos y el hecho en esta guardia), con su guardia.
  r := (select x from jsonb_array_elements(l -> 'pedidos') x
         where x #>> '{datos,preparacion,tarea}' = 'ayuno' and x #>> '{datos,preparacion,cirugia_id}' = cx::text);
  assert r ->> 'estado' = 'resuelto' and r #>> '{cerrado_por,id}' = '00000000-0000-0000-0000-0000000973c1', r::text;
  assert (select count(*) from jsonb_array_elements(l -> 'pedidos') x
           where x #>> '{datos,preparacion,cirugia_id}' = cx::text and x ->> 'estado' = 'abierto') = 3;
  assert r #>> '{guardia,nombre}' = 'A' and l #>> '{guardia,nombre}' = 'A', r -> 'guardia';
  -- Los automáticos también (antes el jefe solo veía lo escrito a mano): p. ej. el protocolo del ingreso.
  assert exists (select from jsonb_array_elements(l -> 'pedidos') x
                  where x ->> 'tipo' = 'labs_prequirurgicos' and x ->> 'origen' = 'regla');
  insert into ids_residente select x ->> 'id' from jsonb_array_elements(l -> 'pedidos') x;
end $$;
-- El médico de base (en la misma computadora del piso) ve exactamente la misma lista y también
-- completa (1000).
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000973c2');
do $$
declare l jsonb := app.pendientes_del_servicio(); r text;
begin
  assert (select array_agg(x ->> 'id' order by x ->> 'id') from jsonb_array_elements(l -> 'pedidos') x)
       = (select array_agg(id order by id) from ids_residente), 'la misma lista';
  -- Lo palomea; se deshace aquí mismo para que lo que sigue no cambie.
  begin
    perform app.fn_marcar_preparacion(pg_temp.k('cx_anti'), 'cruzar_paquetes');
    raise exception using errcode = 'P0099', message = 'palomeó';
  exception when sqlstate 'P0099' then
    r := 'palomeó';
  end;
  assert r = 'palomeó';
end $$;
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000973c1');
reset role;
do $$
begin
  assert (select bool_and(guardia_id = '00000000-0000-0000-0000-0000000973e1'
                          and guardia_dia = app.guardia_de_la_unidad(unidad_id, creado_en))
            from public.pendientes where servicio_id = '00000000-0000-0000-0000-0000000973b1'), 'la guardia que lo dejó';
end $$;

-- ── 4. Laboratorio grave y vencidos de un programado: una sola vez ──────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000973d1');
do $$
declare e uuid := pg_temp.k('sin');
begin
  perform app.fn_capturar_laboratorios(e, 9.1, null, null, null, null, now() - interval '3 hours', 'prequirurgico', null, gen_random_uuid());
  perform app.fn_capturar_laboratorios(e, 8.9, null, null, null, null, now() - interval '2 hours', 'prequirurgico', null, gen_random_uuid());
  assert (select count(*) from public.pendientes where estancia_id = e and datos ->> 'lab_grave' = 'hb_baja') = 1, 'uno';
  assert (select descripcion from public.pendientes where estancia_id = e and datos ->> 'lab_grave' = 'hb_baja')
         like 'Corregir Hb 9.1, menor de 10%';
  perform app.fn_capturar_laboratorios(e, 11, null, null, 250, null, now() - interval '1 hour', 'prequirurgico', null, gen_random_uuid());
  assert (select estado from public.pendientes where estancia_id = e and datos ->> 'lab_grave' = 'hb_baja') = 'cancelado',
    'se corrigió: se retira';
  assert (select count(*) from public.pendientes where estancia_id = e and estado = 'abierto'
            and descripcion = 'Corregir glucosa 250 mg/dL, mayor de 190') = 1;
  -- Labs completos hoy (cierran «Laboratorios prequirúrgicos») en el que se opera mañana.
  perform app.fn_capturar_laboratorios(pg_temp.k('anti'), 13, 12, 250000, 100, null, now() - interval '3 days',
                                       'prequirurgico', null, gen_random_uuid());
end $$;
reset role;
-- Se vencen (el jefe acorta la vigencia a un día): el programado recibe su pendiente, una vez.
update public.configuracion_servicio set banderas = '{"censo": {"vigencia_labs_dias": 1}}'
 where servicio_id = '00000000-0000-0000-0000-0000000973b1';
do $$
declare e uuid := pg_temp.k('anti');
begin
  assert (select estado from public.estancias where id = e) = 'programado';
  assert not exists (select from public.pendientes where estancia_id = e and estado = 'abierto'
                       and tipo in ('labs_prequirurgicos', 'labs_tomados', 'actualizar_labs'));
  perform app.vencer_laboratorios(e);
  perform app.vencer_laboratorios(e);
  assert (select count(*) from public.pendientes where estancia_id = e and estado = 'abierto'
            and tipo = 'labs_prequirurgicos' and datos ? 'vencimiento') = 1, 'vencidos: uno';
end $$;

-- ── 5. La entrega guarda lo que se deja ─────────────────────────────────────────
-- (la fila como la deja «Dar por entregada» del jefe; el disparador corre igual con la del residente)
insert into public.entregas_guardia (unidad_id, servicio_id, clave_idempotencia, guardia_desde, pacientes, cierre)
values ('00000000-0000-0000-0000-0000000973a1', '00000000-0000-0000-0000-0000000973b1', gen_random_uuid(), now(), 2, 'jefe'),
       ('00000000-0000-0000-0000-0000000973a2', '00000000-0000-0000-0000-0000000973b2', gen_random_uuid(), now(), 1, 'jefe');
do $$
declare
  a jsonb := (select pendientes_dejados from public.entregas_guardia where servicio_id = '00000000-0000-0000-0000-0000000973b1');
  b jsonb := (select pendientes_dejados from public.entregas_guardia where servicio_id = '00000000-0000-0000-0000-0000000973b2');
begin
  assert jsonb_array_length(a) = (select count(*) from public.pendientes p join public.estancias e on e.id = p.estancia_id
                                   where p.servicio_id = '00000000-0000-0000-0000-0000000973b1' and p.estado = 'abierto'
                                     and e.egreso_en is null), a::text;
  assert exists (select from jsonb_array_elements(a) x
                  where x ->> 'texto' like 'Suspender warfarina%' and x #>> '{guardia,nombre}' = 'A'
                    and x ->> 'nombre' = 'Paciente Anticoagulado');
  -- 6. La de B no trae nada de A.
  assert not exists (select from jsonb_array_elements(b) x where x ->> 'nombre' like 'Paciente Anti%'), b::text;
end $$;

-- ── 6. La vecina: no ve ni toca nada de A ───────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000973d9');
do $$
declare l jsonb := app.pendientes_del_servicio();
begin
  assert not exists (select from jsonb_array_elements(l -> 'pacientes') x where x ->> 'nombre' like 'Paciente Anti%'
                        or x ->> 'nombre' like 'Paciente Sin%'), l::text;
  assert (select bool_and(x ->> 'estancia_id' = pg_temp.k('vecino')::text) from jsonb_array_elements(l -> 'pedidos') x);
  assert l #>> '{guardia,nombre}' is null, 'B no tiene guardias';
  assert pg_temp.error_de(format('select app.fn_marcar_preparacion(%L, %L)', pg_temp.k('cx_anti'), 'cruzar_paquetes'))
         like 'P0002:%';
  assert not exists (select from public.pendientes where estancia_id = pg_temp.k('anti'));
  assert jsonb_array_length(app.hoy_en_el_piso() -> 'preparar_manana') = 0;
end $$;
reset role;
do $$
begin
  assert pg_temp.prep(pg_temp.k('cx_anti'), 'resuelto') = 1, 'la vecina no tocó nada';
end $$;

rollback;
