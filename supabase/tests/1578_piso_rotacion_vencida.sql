-- 1578 · Al vencerse la rotación de un residente, lo suyo que sigue abierto pasa a la guardia. Dos unidades, cada una con su hora.
--  1. El mismo último día ya pasó en una y en la otra es hoy: cambia solo la primera, y la vecina ni se entera.
--  2. Pasa lo del que vence, lo del que ya estaba vencido y lo del que terminó una y espera la siguiente; conserva su prioridad.
--  3. No cambia lo cerrado, ni lo de quien rota hoy, es de planta o todavía no termina ninguna. Repetirla no cambia nada.
--  4. Vencido, nada le nace ni se le reabre. Si le alargan o lo reactivan nada regresa solo, y puede volver a recibir.
--  5. Si su último día estuvo de guardia, lo suyo sigue siendo suyo hasta la hora en que la entrega.
begin;
set constraints public.datos_propios deferred;
alter table public.unidades disable trigger zona_de_mexico;
alter table public.unidades disable trigger zona_fija;
create function pg_temp.u(n text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000001578' || n)::uuid $$;
create function pg_temp.como(n text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.u(n)::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true) $$;
-- Con 26 horas de diferencia, el día de A siempre va delante del de B.
insert into public.unidades (id, nombre, zona_horaria) values (pg_temp.u('0a'), 'Hospital A', 'Etc/GMT-14'), (pg_temp.u('0b'), 'Hospital B', 'Etc/GMT+12');
insert into public.servicios (id, unidad_id, nombre, clave) select pg_temp.u(x), pg_temp.u(x), 'Ortopedia', 'ortopedia' from unnest(array['0a', '0b']) x;
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) select pg_temp.u(x), pg_temp.u(x), 40, '{}' from unnest(array['0a', '0b']) x;
-- En cada unidad: 1 jefe y los residentes. 2 de planta, 3 vence, 4 en su segunda rotación, 5 vencido hace un mes, 6 por empezar
-- la primera, 7 terminó una y espera la siguiente.
insert into auth.users (id, is_anonymous) select pg_temp.u(h || n), true from unnest(array['a', 'b']) h, generate_series(1, 7) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
  select pg_temp.u(h || n), pg_temp.u('0' || h), pg_temp.u('0' || h), case n when 1 then 'jefe' else 'residente' end::public.tipo_personal, 'Persona ' || h || n
    from unnest(array['a', 'b']) h, generate_series(1, 7) n;
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) select id, unidad_id, servicio_id, 'R2' from public.personal where tipo = 'residente' and unidad_id in (pg_temp.u('0a'), pg_temp.u('0b'));
update public.personal set auth_user_id = id where tipo = 'jefe' and unidad_id in (pg_temp.u('0a'), pg_temp.u('0b'));
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, compartida, origen, recordado)
  select p.id, p.servicio_id, p.unidad_id, 'personal', p.id, true, false, 'pin', true from public.personal p
   where p.tipo = 'residente' and p.unidad_id in (pg_temp.u('0a'), pg_temp.u('0b'));

create temp table k (nombre text primary key, id uuid not null);
create function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
-- A nombre de quién está (vacío: de la guardia) y quién lo lleva. Sigue a la fila que continúa si se reabrió.
create function pg_temp.de(n text) returns text language sql security definer as $$
  select coalesce((select right(a.asignada_a::text, 2) from public.pendiente_asignaciones a where a.pendiente_id = p.id and a.retirada_en is null), '-') || ' '
      || coalesce((select right(t.persona_id::text, 2) from public.pendiente_tomas t where t.pendiente_id = p.id and t.soltada_en is null), '-') || ' ' || p.estado
    from public.pendientes p where p.id = pg_temp.k(n) $$;
-- El pendiente abierto de ese paciente con ese texto.
create function pg_temp.abierto(e text, texto text) returns uuid language sql security definer as $$
  select id from public.pendientes where estancia_id = pg_temp.k(e) and descripcion = texto and estado = 'abierto' $$;
create function pg_temp.antes() returns void language plpgsql security definer as $$
begin -- Lo de hasta aquí pasó hace una hora.
  perform set_config('session_replication_role', 'replica', true);
  update public.pendiente_asignaciones set asignada_en = asignada_en - interval '1 hour', retirada_en = retirada_en - interval '1 hour' where unidad_id in (pg_temp.u('0a'), pg_temp.u('0b'));
  update public.pendiente_tomas set tomada_en = tomada_en - interval '1 hour', soltada_en = soltada_en - interval '1 hour' where unidad_id in (pg_temp.u('0a'), pg_temp.u('0b'));
  update public.pendiente_series set creada_en = creada_en - interval '1 hour' where unidad_id in (pg_temp.u('0a'), pg_temp.u('0b'));
  perform set_config('session_replication_role', 'origin', true);
end $$;
-- Lo de cada quien en su unidad; y todo lo de una unidad, para ver que no cambió nada.
create function pg_temp.lo_de(h text, n text) returns text language sql as $$ select pg_temp.de(h || 'de ' || n) $$;
create function pg_temp.todo(h text) returns text language sql security definer as $$
  select md5(concat((select jsonb_agg(to_jsonb(a) order by a.id) from public.pendiente_asignaciones a where a.unidad_id = pg_temp.u('0' || h)),
                    (select jsonb_agg(to_jsonb(t) order by t.id) from public.pendiente_tomas t where t.unidad_id = pg_temp.u('0' || h)),
                    (select jsonb_agg(to_jsonb(p) order by p.id) from public.pendientes p where p.unidad_id = pg_temp.u('0' || h)),
                    (select jsonb_agg(to_jsonb(v) order by v.persona_id) from privado.rotaciones_vencidas v where v.unidad_id = pg_temp.u('0' || h)))) $$;
create function pg_temp.hoy(h text) returns date language sql security definer as $$ select app.hoy_del_servicio(pg_temp.u('0' || h)) $$;
create function pg_temp.corre() returns void language sql security definer as $$ select app.rotaciones_vencidas_todas() $$;
-- La vuelta siguiente de la serie de esa unidad, y a nombre de quién nace.
create function pg_temp.otra_vuelta(h text, dias int) returns text language plpgsql security definer as $$
declare s public.pendiente_series; v uuid;
begin
  select * into s from public.pendiente_series where unidad_id = pg_temp.u('0' || h);
  update public.pendientes p set estado = 'resuelto', cerrado_en = now(), cerrado_por = s.creada_por from public.pendiente_serie_vueltas x
   where x.serie_id = s.id and x.pendiente_id = p.id and p.estado = 'abierto';
  v := (app.serie_nueva_vuelta(s, now() + make_interval(days => dias), now() + make_interval(days => dias + 1))).pendiente_id;
  return coalesce((select right(a.asignada_a::text, 2) from public.pendiente_asignaciones a where a.pendiente_id = v and a.retirada_en is null), '-');
end $$;
grant all on k to authenticated;
grant execute on all functions in schema pg_temp to public;
set local role authenticated;

do $$
declare h text; r jsonb; n int;
begin
  foreach h in array array['a', 'b'] loop
    perform pg_temp.como(h || '2');
    insert into k select h || 'e', (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(),
      p_nombre_completo => 'Paciente de prueba', p_via_ingreso => 'urgencias', p_nss => '01234567897', p_agregado => '1M2000OR',
      p_diagnostico_texto => 'Fractura de prueba', p_requiere_protocolo => false) ->> 'estancia_id')::uuid;
    for n in 2..7 loop
      insert into k select h || 'de ' || n, (app.fn_crear_pendiente(pg_temp.k(h || 'e'), 'otro', 'de ' || n)).id;
    end loop;
    insert into k select h || 'hecho', (app.fn_crear_pendiente(pg_temp.k(h || 'e'), 'otro', 'hecho')).id;
    perform pg_temp.como(h || '1');
    perform app.fn_asignar_pendiente(pg_temp.k(h || 'de ' || i), pg_temp.u(h || i)) from generate_series(2, 7) i;
    perform app.fn_asignar_pendiente(pg_temp.k(h || 'hecho'), pg_temp.u(h || '3'));
    r := app.fn_pendiente_prioritario_crear(pg_temp.k(h || 'e'), 'otro', 'placa', null, pg_temp.u(h || '3'));
    insert into k values (h || 'placa', (r ->> 'pendiente_id')::uuid), (h || 'prioridad', (r ->> 'prioridad_id')::uuid);
    perform app.fn_serie_crear(pg_temp.k(h || 'e'), 'otro', 'vuelta', p_para => pg_temp.u(h || '3'));
    insert into k values (h || 'vuelta', pg_temp.abierto(h || 'e', 'vuelta'));
    perform pg_temp.como(h || '3');
    perform app.fn_prioridad_tomar(pg_temp.k(h || 'prioridad'));
    perform app.fn_modo_tomar(array[pg_temp.k(h || 'de 3')], gen_random_uuid());
    perform pg_temp.como(h || '2');
    perform app.fn_resolver_pendiente(pg_temp.k(h || 'hecho'));
  end loop;
  perform pg_temp.antes();
end $$;
reset role;
do $$
declare h text; v_fin constant date := pg_temp.hoy('b');  -- en A ya pasó; en B es hoy
begin
  foreach h in array array['a', 'b'] loop
    update public.residentes set rotante = true, inicio_rotacion = v_fin - 30, fin_rotacion = v_fin where personal_id = pg_temp.u(h || '3');
    insert into public.rotaciones_residente (unidad_id, servicio_id, residente_id, inicio, fin)
    select pg_temp.u('0' || h), pg_temp.u('0' || h), pg_temp.u(h || n), pg_temp.hoy(h) - 60, pg_temp.hoy(h) - 31 from unnest(array['4', '7']) n where h = 'a';
    update public.residentes set rotante = true, inicio_rotacion = pg_temp.hoy(h) - 10, fin_rotacion = pg_temp.hoy(h) where personal_id = pg_temp.u(h || '4');
    update public.residentes set rotante = true, inicio_rotacion = pg_temp.hoy(h) + 5, fin_rotacion = pg_temp.hoy(h) + 30 where personal_id in (pg_temp.u(h || '6'), pg_temp.u(h || '7'));
  end loop;
  update public.residentes set rotante = true, fin_rotacion = pg_temp.hoy('a') - 30 where personal_id = pg_temp.u('a5');
  delete from privado.registro_cambios where unidad_id in (pg_temp.u('0a'), pg_temp.u('0b'));
end $$;
savepoint listo;

-- Corre en una y en la otra no le toca a nadie.
do $$
declare v_vecina text := pg_temp.todo('b'); v_antes text; v_hecho text := pg_temp.de('ahecho');
begin
  assert app.rotaciones_vencidas_servicio(pg_temp.u('0b')) = 0;
  perform pg_temp.corre();
  assert pg_temp.de('aplaca') = '- - abierto' and pg_temp.de('avuelta') = '- - abierto', pg_temp.de('aplaca') || pg_temp.de('avuelta');
  assert pg_temp.lo_de('a', '3') = '- - abierto' and pg_temp.lo_de('a', '5') = '- - abierto' and pg_temp.lo_de('a', '7') = '- - abierto', pg_temp.lo_de('a', '7');
  assert pg_temp.lo_de('a', '2') = 'a2 - abierto' and pg_temp.lo_de('a', '4') = 'a4 - abierto' and pg_temp.lo_de('a', '6') = 'a6 - abierto', pg_temp.lo_de('a', '4');
  assert pg_temp.de('ahecho') = v_hecho and v_hecho like 'a3 % resuelto', pg_temp.de('ahecho');
  assert pg_temp.todo('b') = v_vecina and pg_temp.de('bplaca') = 'b3 b3 abierto', 'la vecina, igual';
  assert not exists (select from privado.registro_cambios where unidad_id = pg_temp.u('0b')), 'ni se entera';
  -- El historial dice quién lo tenía y quién se lo asignó; nadie lo retiró a mano.
  assert (select count(*) = 3 and count(retirada_por) = 0 and count(*) filter (where asignada_por = pg_temp.u('a1')) = 3
            from public.pendiente_asignaciones where asignada_a = pg_temp.u('a3') and retirada_en is not null);
  assert (select count(*) = 2 from public.pendiente_tomas where persona_id = pg_temp.u('a3') and soltada_motivo = 'retirada' and soltada_en = now());
  assert exists (select from auditoria.cambios c join public.pendiente_asignaciones a on a.id = c.registro_id
                  where c.tabla = 'public.pendiente_asignaciones' and c.operacion = 'U' and a.pendiente_id = pg_temp.k('aplaca') and c.campos && '{retirada_en}');
  -- Las pantallas se enteran como en la baja.
  assert exists (select from privado.registro_cambios where servicio_id = pg_temp.u('0a') and clase in ('pendiente', 'tarea') and sujeto = pg_temp.k('ae'));
  assert exists (select from privado.registro_cambios where servicio_id = pg_temp.u('0a') and clase = 'asignado' and sujeto = pg_temp.u('a3'));
  -- Otra vez: nada cambia ni se anota.
  v_antes := pg_temp.todo('a');
  delete from privado.registro_cambios where unidad_id = pg_temp.u('0a');
  assert app.rotaciones_vencidas_servicio(pg_temp.u('0a')) = 0;
  perform pg_temp.corre();
  assert pg_temp.todo('a') = v_antes and not exists (select from privado.registro_cambios where unidad_id = pg_temp.u('0a'));
end $$;

-- A la guardia le toca y le avisa, con su prioridad.
set local role authenticated;
do $$
declare q jsonb;
begin
  perform pg_temp.como('a2');
  select x into q from jsonb_array_elements(app.prioritarios() -> 'activos') x where x ->> 'pendiente_id' = pg_temp.k('aplaca')::text;
  assert (q ->> 'puedo_actuar')::boolean, q::text;
  assert exists (select from jsonb_array_elements(app.prioritarios() -> 'avisos') x where x ->> 'prioridad_id' = q ->> 'id'), app.prioritarios()::text;
  assert (select x -> 'asignada_a' from jsonb_array_elements(to_jsonb(app.series_de_estancia(pg_temp.k('ae')))) x) = 'null';
  -- Nada se le asigna.
  perform pg_temp.como('a1');
  begin
    perform app.fn_asignar_pendiente(pg_temp.k('ade 3'), pg_temp.u('a3'));
    raise exception 'debió fallar' using errcode = 'XX000';
  exception when sqlstate '22023' or sqlstate 'P0001' or sqlstate 'P0002' then null; end;
  assert pg_temp.lo_de('a', '3') = '- - abierto';
end $$;

-- Vencido: lo que nace o se reabre es de la guardia, aunque la tarea todavía no corra.
rollback to savepoint listo;
set local role authenticated;
do $$
begin
  assert pg_temp.otra_vuelta('a', 2) = '-' and pg_temp.otra_vuelta('b', 2) = 'b3';
  perform pg_temp.como('a2');
  update k set id = (app.fn_deshacer_pendiente(k.id) #>> '{pendiente,id}')::uuid where nombre = 'ahecho';
  assert pg_temp.de('ahecho') = '- - abierto', pg_temp.de('ahecho');
end $$;
reset role;
do $$ -- Un cierre que se deshace no dice que alguien lo retiró.
begin
  assert not exists (select from public.pendiente_asignaciones a where a.asignada_a = pg_temp.u('a3') and a.pendiente_id = pg_temp.k('ahecho') and a.retirada_por is not null);
end $$;
rollback to savepoint listo;

-- Le alargan la rotación, y al otro lo reactivan: nada regresa solo, y pueden volver a recibir.
do $$ begin perform pg_temp.corre(); end $$;
set local role authenticated;
do $$
declare v_hoy date := pg_temp.hoy('a'); v_anterior uuid;
begin
  perform pg_temp.como('a1');
  perform app.fn_cambiar_rotacion(pg_temp.u('a3'), true, v_hoy + 30);
  v_anterior := app.fn_reactivar_rotacion(pg_temp.u('a5'), v_hoy, v_hoy + 30) ->> 'anterior';
  perform pg_temp.corre();
  assert pg_temp.de('aplaca') = '- - abierto' and pg_temp.lo_de('a', '3') = '- - abierto' and pg_temp.lo_de('a', '5') = '- - abierto', pg_temp.lo_de('a', '5');
  assert pg_temp.otra_vuelta('a', 2) = '-';
  perform pg_temp.como('a2');
  update k set id = (app.fn_deshacer_pendiente(k.id) #>> '{pendiente,id}')::uuid where nombre = 'ahecho';
  assert pg_temp.de('ahecho') = '- - abierto', pg_temp.de('ahecho');
  perform pg_temp.como('a1');
  perform app.fn_asignar_pendiente(pg_temp.k('ade 3'), pg_temp.u('a3')), app.fn_asignar_pendiente(pg_temp.k('ade 5'), pg_temp.u('a5'));
  perform pg_temp.corre();
  assert pg_temp.lo_de('a', '3') = 'a3 - abierto' and pg_temp.lo_de('a', '5') = 'a5 - abierto', pg_temp.lo_de('a', '3');
  -- Se la acortan a un día que ya pasó: otra vez a la guardia. Y al deshacer la reactivación, también.
  perform app.fn_cambiar_rotacion(pg_temp.u('a3'), true, v_hoy - 1);
  perform app.fn_deshacer_reactivacion(v_anterior);
  perform pg_temp.corre();
  assert pg_temp.lo_de('a', '3') = '- - abierto' and pg_temp.lo_de('a', '5') = '- - abierto', pg_temp.lo_de('a', '3');
  -- Sin fecha es de planta, y lo de quien es de planta no cambia.
  perform app.fn_cambiar_rotacion(pg_temp.u('a4'), false, null);
  perform pg_temp.corre();
  assert pg_temp.lo_de('a', '4') = 'a4 - abierto';
end $$;
reset role;
rollback to savepoint listo;

-- Baja, se vence y «Deshacer»: lo suyo ya es de la guardia.
set local role authenticated;
do $$
declare v_cambio bigint;
begin
  perform pg_temp.como('a1');
  v_cambio := (app.fn_baja_persona(pg_temp.u('a4')) ->> 'cambio')::bigint;
  perform app.fn_cambiar_rotacion(pg_temp.u('a4'), true, pg_temp.hoy('a') - 1);
  perform app.fn_reactivar_persona(pg_temp.u('a4'), null, gen_random_uuid(), v_cambio);
  assert pg_temp.lo_de('a', '4') = '- - abierto', pg_temp.lo_de('a', '4');
end $$;
reset role;
rollback to savepoint listo;

-- De guardia su último día: conserva lo suyo hasta la hora de corte. El reloj del hospital se pone moviendo su huso.
create function pg_temp.son_las(hora integer) returns date language plpgsql as $$
begin
  update public.unidades u set zona_horaria = case when o < 0 then 'Etc/GMT+' || -o else 'Etc/GMT-' || o end
    from (select (hora - extract(hour from now() at time zone 'UTC')::integer + 36) % 24 - 12 as o) x where u.id = pg_temp.u('0a');
  return pg_temp.hoy('a');
end $$;
insert into public.guardias (id, unidad_id, servicio_id, nombre) select pg_temp.u(x), pg_temp.u('0a'), pg_temp.u('0a'), upper(x) from unnest(array['ca', 'cb']) x;
do $$
declare v_hora integer; h date; v_guardia text;
begin
  foreach v_hora in array array[3, 8, 10] loop
    foreach v_guardia in array array['ca', 'cb'] loop
      begin
        h := pg_temp.son_las(v_hora);
        insert into public.guardia_rotaciones (unidad_id, servicio_id, desde, ancla, orden)
        values (pg_temp.u('0a'), pg_temp.u('0a'), h - 60, h - 1, array[pg_temp.u('ca'), pg_temp.u('cb')]);
        insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
        values (pg_temp.u('0a'), pg_temp.u('0a'), pg_temp.u('a2'), pg_temp.u(v_guardia), h - 40);
        update public.residentes set rotante = true, inicio_rotacion = h - 40, fin_rotacion = h - 1 where personal_id = pg_temp.u('a2');
        perform pg_temp.corre();
        raise exception using errcode = 'XX000', message = pg_temp.lo_de('a', '2');
      exception when sqlstate 'XX000' then
        assert sqlerrm = case when v_guardia = 'ca' and v_hora < 9 then 'a2' else '-' end || ' - abierto', v_guardia || ' a las ' || v_hora || ': ' || sqlerrm;
      end;
    end loop;
  end loop;
  assert not has_function_privilege('authenticated', 'app.rotaciones_vencidas_todas()', 'execute')
     and not has_function_privilege('service_role', 'app.rotaciones_vencidas_servicio(uuid)', 'execute')
     and not has_function_privilege('authenticated', 'app.suelta_pendientes(uuid, uuid[], uuid, boolean)', 'execute')
     and not has_table_privilege('authenticated', 'privado.rotaciones_vencidas', 'select, insert, update, delete');
  -- La tarea programada (solo donde hay pg_cron).
  if exists (select from pg_extension where extname = 'pg_cron') then
    execute $q$select count(*) from cron.job where jobname = 'rotaciones_vencidas' and active and schedule = '2-59/5 * * * *' and command = 'select app.rotaciones_vencidas_todas()'$q$ into strict v_hora;
    assert v_hora = 1;
  end if;
end $$;
rollback;
\echo 1578 bien
