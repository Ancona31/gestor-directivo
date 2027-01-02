-- 1570 · Lo asignado que sigue abierto queda para la guardia al dar de baja a quien lo tenía. Dos unidades.
--  1. Prioritario, normal y vuelta de una serie quedan sin asignar, con su prioridad; las filas se quedan, a nombre de quien dio la baja.
--  2. Lo cerrado, lo de otra persona y lo de la unidad vecina no cambian. Revocar un acceso no es una baja.
--  3. Lo que se reabre después (deshacer un cierre, regresar un egreso) y las vueltas que nacen quedan para la guardia.
--  4. Al reactivarlo nada regresa solo, y puede volver a recibir.
begin;
set constraints public.datos_propios deferred;
create function pg_temp.u(n text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000001570' || n)::uuid $$;
create function pg_temp.como(n text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.u(n)::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true) $$;
insert into public.unidades (id, nombre, zona_horaria) values (pg_temp.u('0a'), 'Hospital A', 'America/Mexico_City'), (pg_temp.u('0b'), 'Hospital B', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) select pg_temp.u(x), pg_temp.u(x), 'Ortopedia', 'ortopedia' from unnest(array['0a', '0b']) x;
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) select pg_temp.u(x), pg_temp.u(x), 40, '{}' from unnest(array['0a', '0b']) x;
insert into auth.users (id, is_anonymous) select pg_temp.u(h || n), true from unnest(array['a', 'b']) h, unnest(array['1', '2', '3']) n;
-- En cada unidad: 1 jefe, 2 y 3 residentes.
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
  select pg_temp.u(h || n), pg_temp.u('0' || h), pg_temp.u('0' || h), case n when '1' then 'jefe' else 'residente' end::public.tipo_personal, 'Persona ' || h || n
    from unnest(array['a', 'b']) h, unnest(array['1', '2', '3']) n;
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
grant all on k to authenticated;
grant execute on all functions in schema pg_temp to public;
set local role authenticated;

do $$
declare h text; n int := 0; r jsonb; m text; x text;
begin
  foreach h in array array['a', 'b'] loop
    perform pg_temp.como(h || '2');
    foreach m in array array['e', 'sale'] loop
      insert into k select h || m, (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(),
        p_nombre_completo => 'Paciente ' || m, p_via_ingreso => 'urgencias', p_nss => case m when 'e' then '01234567897' else '98765432103' end,
        p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura de prueba', p_requiere_protocolo => false) ->> 'estancia_id')::uuid;
    end loop;
    perform pg_temp.como(h || '1');
    foreach x in array array['placa', 'hecha', 'de otra'] loop
      r := app.fn_pendiente_prioritario_crear(pg_temp.k(h || 'e'), 'otro', x, null, pg_temp.u(h || case x when 'de otra' then '2' else '3' end));
      insert into k values (h || x, (r ->> 'pendiente_id')::uuid);
    end loop;
    perform pg_temp.como(h || '2');
    foreach x in array array['normal', 'normal hecha'] loop
      insert into k select h || x, (app.fn_crear_pendiente(pg_temp.k(h || 'e'), 'otro', x)).id;
    end loop;
    insert into k select h || 'del que sale', (app.fn_crear_pendiente(pg_temp.k(h || 'sale'), 'otro', 'del que sale')).id;
    perform pg_temp.como(h || '1');
    perform app.fn_asignar_pendiente(pg_temp.k(h || y), pg_temp.u(h || '3')) from unnest(array['normal', 'normal hecha', 'del que sale']) y;
    r := app.fn_serie_crear(pg_temp.k(h || 'e'), 'otro', 'vuelta', p_para => pg_temp.u(h || '3'));
    insert into k values (h || 'vuelta', pg_temp.abierto(h || 'e', 'vuelta'));
    -- El residente 3: «Voy yo» en dos prioritarios, una tanda del modo. Dos se los completa otra persona.
    perform pg_temp.como(h || '3');
    perform app.fn_prioridad_tomar((q ->> 'id')::uuid) from jsonb_array_elements(app.prioritarios() -> 'activos') q where (q ->> 'para_mi')::boolean;
    perform app.fn_modo_tomar(array[pg_temp.k(h || 'normal'), pg_temp.k(h || 'normal hecha')], gen_random_uuid());
    assert pg_temp.de(h || 'placa') = h || '3 ' || h || '3 abierto' and pg_temp.de(h || 'normal') = h || '3 ' || h || '3 abierto', pg_temp.de(h || 'normal');
    assert pg_temp.de(h || 'vuelta') = h || '3 - abierto', pg_temp.de(h || 'vuelta');
    perform pg_temp.como(h || '2');
    perform app.fn_resolver_pendiente(pg_temp.k(h || 'hecha')), app.fn_resolver_pendiente(pg_temp.k(h || 'normal hecha'));
  end loop;
  perform pg_temp.antes();
  perform pg_temp.como('a2');
  perform app.fn_egresar_censo(pg_temp.k('asale'), 'alta', 'propios_medios', p_pendientes => 'no_aplican', p_sin_cirugia => 'manejo_conservador');
end $$;

-- Cerrarle sus accesos no es una baja.
reset role;
do $$
begin
  update public.sesiones_dispositivo set revocada_en = now() where id = pg_temp.u('a3');
  assert pg_temp.de('aplaca') = 'a3 a3 abierto';
  -- Lo que la baja anota se ve limpio.
  delete from privado.registro_cambios where unidad_id = pg_temp.u('0a');
end $$;
set local role authenticated;

do $$
declare q jsonb; v_hecha text := pg_temp.de('ahecha'); v_normal text := pg_temp.de('anormal hecha');
begin
  perform pg_temp.como('a1');
  perform app.fn_baja_persona(pg_temp.u('a3'));
  assert pg_temp.de('aplaca') = '- - abierto', pg_temp.de('aplaca');
  assert pg_temp.de('anormal') = '- - abierto', pg_temp.de('anormal');
  assert pg_temp.de('avuelta') = '- - abierto', pg_temp.de('avuelta');
  -- Sin cambio: lo cerrado, lo de otra persona y la vecina.
  assert pg_temp.de('ahecha') = v_hecha and v_hecha like 'a3 % resuelto' and pg_temp.de('anormal hecha') = v_normal and v_normal like 'a3 % resuelto';
  assert pg_temp.de('ade otra') = 'a2 - abierto';
  assert pg_temp.de('bplaca') = 'b3 b3 abierto' and pg_temp.de('bnormal') = 'b3 b3 abierto' and pg_temp.de('bvuelta') = 'b3 - abierto';
  -- Sigue prioritario, sin dueño, y el jefe ya no lo ve a su nombre.
  select x into q from jsonb_array_elements(app.prioritarios_del_jefe() -> 'activos') x where x ->> 'pendiente_id' = pg_temp.k('aplaca')::text;
  assert q is not null and q -> 'para' = 'null' and q -> 'lo_tiene' = 'null', q::text;
  assert (select x -> 'asignada_a' from jsonb_array_elements(to_jsonb(app.series_de_estancia(pg_temp.k('ae')))) x) = 'null', app.series_de_estancia(pg_temp.k('ae'))::text;
  -- A la guardia le toca y le avisa.
  perform pg_temp.como('a2');
  select x into q from jsonb_array_elements(app.prioritarios() -> 'activos') x where x ->> 'pendiente_id' = pg_temp.k('aplaca')::text;
  assert (q ->> 'puedo_actuar')::boolean, q::text;
  assert exists (select from jsonb_array_elements(app.prioritarios() -> 'avisos') x where x ->> 'prioridad_id' = q ->> 'id'), app.prioritarios()::text;
end $$;
reset role;
do $$
begin
  -- Las filas siguen, a nombre de quien dio la baja.
  assert (select count(*) from public.pendiente_asignaciones where asignada_a = pg_temp.u('a3') and retirada_en is not null and retirada_por = pg_temp.u('a1')) = 3;
  assert (select count(*) from public.pendiente_tomas where persona_id = pg_temp.u('a3') and soltada_motivo = 'retirada') = 2;
  -- Las pantallas se enteran como al quitarlo a mano.
  assert exists (select from privado.registro_cambios where servicio_id = pg_temp.u('0a') and clase in ('pendiente', 'tarea') and sujeto = pg_temp.k('ae'));
  assert exists (select from privado.registro_cambios where servicio_id = pg_temp.u('0a') and clase = 'asignado' and sujeto = pg_temp.u('a3'));
end $$;
set local role authenticated;

-- Lo que se reabre después de la baja es de la guardia.
create function pg_temp.reabrir(momento text) returns void language plpgsql as $$
begin
  perform pg_temp.como('a2');
  update k set id = (app.fn_deshacer_pendiente(k.id) #>> '{pendiente,id}')::uuid where nombre in ('ahecha', 'anormal hecha');
  assert pg_temp.de('ahecha') = '- - abierto', momento || ': ' || pg_temp.de('ahecha');
  assert pg_temp.de('anormal hecha') = '- - abierto', momento || ': ' || pg_temp.de('anormal hecha');
  perform app.fn_regresar_al_censo(pg_temp.k('asale'));
  update k set id = pg_temp.abierto('asale', 'del que sale') where nombre = 'adel que sale';
  assert pg_temp.de('adel que sale') = '- - abierto', momento || ': ' || pg_temp.de('adel que sale');
end $$;
savepoint de_baja;
do $$ begin perform pg_temp.reabrir('de baja'); end $$;
rollback to savepoint de_baja;

-- Otra persona toma uno; al reactivarlo nada regresa solo, ni lo que se reabra; puede volver a recibir.
do $$
declare r jsonb;
begin
  perform pg_temp.como('a2');
  perform app.fn_prioridad_tomar((q ->> 'id')::uuid) from jsonb_array_elements(app.prioritarios() -> 'activos') q where q ->> 'pendiente_id' = pg_temp.k('aplaca')::text;
  perform pg_temp.como('a1');
  perform app.fn_reactivar_persona(pg_temp.u('a3'));
  assert pg_temp.de('aplaca') = '- a2 abierto' and pg_temp.de('anormal') = '- - abierto' and pg_temp.de('avuelta') = '- - abierto';
  perform pg_temp.reabrir('reactivado');
  perform pg_temp.como('a1');
  perform app.fn_asignar_pendiente(pg_temp.k('anormal'), pg_temp.u('a3'));
  assert pg_temp.de('anormal') = 'a3 - abierto', pg_temp.de('anormal');
end $$;

-- La serie sigue; su vuelta siguiente también es de la guardia. La de la vecina sigue a nombre de quien estaba.
reset role;
do $$
declare s public.pendiente_series; v_pendiente uuid; v_de uuid;
begin
  for s in select * from public.pendiente_series where unidad_id in (pg_temp.u('0a'), pg_temp.u('0b')) loop
    update public.pendientes p set estado = 'resuelto', cerrado_en = now(), cerrado_por = s.creada_por from public.pendiente_serie_vueltas v
     where v.serie_id = s.id and v.pendiente_id = p.id and p.estado = 'abierto';
    v_pendiente := (app.serie_nueva_vuelta(s, now() + interval '2 days', now() + interval '3 days')).pendiente_id;
    v_de := (select a.asignada_a from public.pendiente_asignaciones a where a.pendiente_id = v_pendiente and a.retirada_en is null);
    assert v_de is not distinct from case when s.unidad_id = pg_temp.u('0b') then pg_temp.u('b3') end, s.unidad_id::text;
  end loop;
  -- Sin sesión (o de otro servicio): queda a nombre de quien la asignó.
  perform set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true);
  update public.personal set activo = false where id = pg_temp.u('b3');
  assert pg_temp.de('bplaca') = '- - abierto' and pg_temp.de('bnormal') = '- - abierto';
  assert not exists (select from public.pendiente_asignaciones where asignada_a = pg_temp.u('b3') and retirada_en is not null and retirada_por <> pg_temp.u('b1'));
  assert pg_temp.de('ade otra') = 'a2 - abierto', 'la otra unidad, igual';
  assert not has_function_privilege('authenticated', 'app.sigue_desde(uuid, uuid, timestamptz)', 'execute');
end $$;
rollback;
\echo 1570 bien
