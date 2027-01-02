-- 1573 · «Deshacer» una baja regresa a esa persona lo que esa baja soltó y nadie ha tomado ni cambiado. Dos unidades.
--  1. Regresan el prioritario con su «Voy yo», lo asignado y su serie, sin avisar como nuevos. La tanda del modo pendientes, no.
--  2. Lo que otra persona tomó, reasignó, cerró, anuló o cambió, lo del paciente que egresó y lo que se le había quitado a mano, no.
--  3. Repetir el envío no duplica; un segundo «Deshacer» o uno viejo choca y no regresa nada.
--  4. Reactivar sin «Deshacer» no regresa nada, ni su serie.
begin;
set constraints public.datos_propios deferred;
create function pg_temp.u(n text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000001573' || n)::uuid $$;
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
-- Cómo están los que se dicen, en ese orden.
create function pg_temp.estan(h text, variadic n text[]) returns text language sql as $$
  select string_agg(x || ': ' || pg_temp.de(h || x), ', ' order by o) from unnest(n) with ordinality u (x, o) $$;
create function pg_temp.cambio(h text) returns bigint language sql security definer as $$ select app.cambio_de_activo(pg_temp.u(h || '3')) $$;
create function pg_temp.filas(h text) returns bigint language sql security definer as $$
  select (select count(*) from public.pendiente_asignaciones where unidad_id = pg_temp.u('0' || h)) * 1000 + (select count(*) from public.pendiente_tomas where unidad_id = pg_temp.u('0' || h)) $$;
grant all on k to authenticated;
grant execute on all functions in schema pg_temp to public;
set local role authenticated;

do $$
declare h text; r jsonb; m text; x text;
begin
  foreach h in array array['a', 'b'] loop
    perform pg_temp.como(h || '2');
    foreach m in array array['e', 'sale'] loop
      insert into k select h || m, (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(),
        p_nombre_completo => 'Paciente ' || m, p_via_ingreso => 'urgencias', p_nss => case m when 'e' then '01234567897' else '98765432103' end,
        p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura de prueba', p_requiere_protocolo => false) ->> 'estancia_id')::uuid;
    end loop;
    perform pg_temp.como(h || '1');
    foreach x in array array['placa', 'placa tomada', 'placa sin prioridad'] loop
      r := app.fn_pendiente_prioritario_crear(pg_temp.k(h || 'e'), 'otro', x, null, pg_temp.u(h || '3'));
      insert into k values (h || x, (r ->> 'pendiente_id')::uuid), (h || 'prioridad de ' || x, (r ->> 'prioridad_id')::uuid);
    end loop;
    perform pg_temp.como(h || '2');
    foreach x in array array['normal', 'otro normal', 'reasignado', 'hecho', 'hecho y reabierto', 'anulado', 'no se pudo', 'quitado antes', 'del que sale'] loop
      insert into k select h || x, (app.fn_crear_pendiente(pg_temp.k(h || case x when 'del que sale' then 'sale' else 'e' end), 'otro', x)).id;
    end loop;
    perform pg_temp.como(h || '1');
    perform app.fn_asignar_pendiente(pg_temp.k(h || y), pg_temp.u(h || '3'))
       from unnest(array['normal', 'otro normal', 'reasignado', 'hecho', 'hecho y reabierto', 'anulado', 'no se pudo', 'quitado antes', 'del que sale']) y;
    perform app.fn_serie_crear(pg_temp.k(h || 'e'), 'otro', 'vuelta', p_para => pg_temp.u(h || '3'));
    insert into k values (h || 'vuelta', pg_temp.abierto(h || 'e', 'vuelta'));
    perform pg_temp.como(h || '3');
    perform app.fn_prioridad_tomar(pg_temp.k(h || 'prioridad de placa'));
    perform app.fn_modo_tomar(array[pg_temp.k(h || 'normal')], gen_random_uuid());
    perform app.fn_asignados_vistos(array[pg_temp.k(h || 'normal')]);
    perform pg_temp.como(h || '1');
    perform app.fn_asignar_pendiente(pg_temp.k(h || 'quitado antes'), null);
  end loop;
  perform pg_temp.antes();
end $$;
savepoint listo;

-- Con «Deshacer».
do $$
declare v_cambio bigint; v_clave uuid := gen_random_uuid(); r jsonb; r2 jsonb; n bigint; v_vecina text;
begin
  v_vecina := pg_temp.estan('b', 'placa', 'normal', 'vuelta') || pg_temp.filas('b');
  perform pg_temp.como('a1');
  v_cambio := (app.fn_baja_persona(pg_temp.u('a3')) ->> 'cambio')::bigint;
  assert pg_temp.estan('a', 'placa', 'normal', 'vuelta') = 'placa: - - abierto, normal: - - abierto, vuelta: - - abierto', pg_temp.estan('a', 'placa', 'normal', 'vuelta');
  perform app.fn_prioridad_retirar(pg_temp.k('aprioridad de placa sin prioridad'));
  perform app.fn_asignar_pendiente(pg_temp.k('areasignado'), pg_temp.u('a2'));
  perform app.fn_anular_pendiente(pg_temp.k('aanulado'), 'repetido');
  perform pg_temp.como('a2');
  perform app.fn_prioridad_tomar(pg_temp.k('aprioridad de placa tomada'));
  perform app.fn_resolver_pendiente(pg_temp.k('ahecho')), app.fn_resolver_pendiente(pg_temp.k('ahecho y reabierto'));
  update k set id = (app.fn_deshacer_pendiente(k.id) #>> '{pendiente,id}')::uuid where nombre = 'ahecho y reabierto';
  perform app.fn_modo_aplazar(array[pg_temp.k('ano se pudo')], 'no_se_pudo', 'otro', 'Prueba');
  perform app.fn_egresar_censo(pg_temp.k('asale'), 'alta', 'propios_medios', p_pendientes => 'no_aplican', p_sin_cirugia => 'manejo_conservador');
  -- «Más tarde» no lo toma ni lo cambia.
  perform app.fn_modo_aplazar(array[pg_temp.k('aotro normal')], 'mas_tarde');

  -- El jefe de la otra unidad no deshace nada de aquí.
  perform pg_temp.como('b1');
  begin
    perform app.fn_reactivar_persona(pg_temp.u('a3'), null, null, v_cambio);
    raise exception 'debió fallar' using errcode = 'XX000';
  exception when insufficient_privilege or no_data_found then null; end;

  perform pg_temp.como('a1');
  r := app.fn_reactivar_persona(pg_temp.u('a3'), null, v_clave, v_cambio);
  assert pg_temp.estan('a', 'placa', 'normal', 'otro normal', 'vuelta')
       = 'placa: a3 a3 abierto, normal: a3 - abierto, otro normal: a3 - abierto, vuelta: a3 - abierto', pg_temp.estan('a', 'placa', 'normal', 'otro normal', 'vuelta');
  assert pg_temp.estan('a', 'placa tomada', 'placa sin prioridad', 'reasignado', 'hecho', 'hecho y reabierto', 'no se pudo', 'quitado antes')
       = 'placa tomada: - a2 abierto, placa sin prioridad: - - abierto, reasignado: a2 - abierto, hecho: - - resuelto, hecho y reabierto: - - abierto, '
         || 'no se pudo: - - abierto, quitado antes: - - abierto', pg_temp.estan('a', 'placa tomada', 'placa sin prioridad', 'reasignado', 'hecho', 'hecho y reabierto', 'no se pudo', 'quitado antes');
  assert pg_temp.de('aanulado') like '- - %' and pg_temp.de('adel que sale') like '- - %';
  -- El mismo envío otra vez, y otro aparato que también deshace.
  n := pg_temp.filas('a');
  r2 := app.fn_reactivar_persona(pg_temp.u('a3'), null, v_clave, v_cambio);
  assert r2 ->> 'cambio' = r ->> 'cambio' and pg_temp.filas('a') = n, r2::text;
  begin
    perform app.fn_reactivar_persona(pg_temp.u('a3'), null, gen_random_uuid(), v_cambio);
    raise exception 'debió chocar' using errcode = 'XX000';
  exception when sqlstate 'PT409' then null; end;
  assert pg_temp.filas('a') = n;
  assert pg_temp.estan('b', 'placa', 'normal', 'vuelta') || pg_temp.filas('b') = v_vecina, 'la vecina, igual';
end $$;
reset role;
do $$
declare s public.pendiente_series; v uuid;
begin
  -- La fila soltada sigue y la nueva lleva su fecha y su «visto».
  assert (select count(*) = 2 and count(distinct asignada_en) = 1 and count(vista_en) = 2 and count(retirada_en) = 1 and max(asignada_en) < now()
            from public.pendiente_asignaciones where pendiente_id = pg_temp.k('anormal')), 'visto';
  assert (select count(*) = 2 and count(distinct tomada_en) = 1 from public.pendiente_tomas where pendiente_id = pg_temp.k('aplaca'));
  assert (select count(*) = 1 from privado.bajas_que_soltaron where persona_id = pg_temp.u('a3') and deshecha_por = pg_temp.u('a1'));
  -- La vuelta siguiente vuelve a ser suya.
  select * into s from public.pendiente_series where unidad_id = pg_temp.u('0a');
  update public.pendientes set estado = 'resuelto', cerrado_en = now(), cerrado_por = s.creada_por where id = pg_temp.k('avuelta');
  v := (app.serie_nueva_vuelta(s, now() + interval '2 days', now() + interval '3 days')).pendiente_id;
  assert (select asignada_a from public.pendiente_asignaciones where pendiente_id = v and retirada_en is null) = pg_temp.u('a3');
  assert not has_function_privilege('authenticated', 'app.baja_regresa_pendientes(uuid, bigint)', 'execute');
  assert not has_table_privilege('authenticated', 'privado.bajas_que_soltaron', 'select, insert, update, delete');
end $$;
rollback to savepoint listo;
set local role authenticated;

-- Sin «Deshacer»; y un «Deshacer» viejo, después de otra baja.
do $$
declare v_primera bigint; v_segunda bigint; n bigint; v_suelto constant text := 'placa: - - abierto, normal: - - abierto, vuelta: - - abierto';
begin
  perform pg_temp.como('a1');
  v_primera := (app.fn_baja_persona(pg_temp.u('a3')) ->> 'cambio')::bigint;
  n := pg_temp.filas('a');
  perform app.fn_reactivar_persona(pg_temp.u('a3'), null, gen_random_uuid());
  assert pg_temp.estan('a', 'placa', 'normal', 'vuelta') = v_suelto and pg_temp.filas('a') = n, pg_temp.estan('a', 'placa', 'normal', 'vuelta');
  perform app.fn_asignar_pendiente(pg_temp.k('anormal'), pg_temp.u('a3'));
  v_segunda := (app.fn_baja_persona(pg_temp.u('a3')) ->> 'cambio')::bigint;
  n := pg_temp.filas('a');
  begin
    perform app.fn_reactivar_persona(pg_temp.u('a3'), null, gen_random_uuid(), v_primera);
    raise exception 'debió chocar' using errcode = 'XX000';
  exception when sqlstate 'PT409' then null; end;
  assert pg_temp.estan('a', 'placa', 'normal', 'vuelta') = v_suelto and pg_temp.filas('a') = n;
  -- El de la segunda regresa solo lo que soltó la segunda.
  perform app.fn_reactivar_persona(pg_temp.u('a3'), null, gen_random_uuid(), v_segunda);
  assert pg_temp.estan('a', 'placa', 'normal', 'vuelta') = 'placa: - - abierto, normal: a3 - abierto, vuelta: - - abierto', pg_temp.estan('a', 'placa', 'normal', 'vuelta');
end $$;
reset role;
do $$
begin
  -- La primera baja sigue contando: su serie, creada antes, es de la guardia.
  assert not (select app.sigue_desde(s.asignada_a, s.servicio_id, s.creada_en) from public.pendiente_series s where s.unidad_id = pg_temp.u('0a'));
  assert (select app.sigue_desde(s.asignada_a, s.servicio_id, s.creada_en) from public.pendiente_series s where s.unidad_id = pg_temp.u('0b'));
end $$;
rollback;
\echo 1573 bien
