-- 1508 (pedido 142) · «Mi paciente está en piso» dice qué valoración falta y cuándo solo espera fecha. Dos hospitales con horas y
-- catálogos distintos, y todo se repite en los dos.
-- 1. Listo sin fecha. 2. Una de catálogo, con su nombre; al cerrarla vuelve «Listo». 3. Lo que no es del catálogo de su hospital, sin
--    nombre, y nunca lo escrito. 4. La que se repite no sale ni mueve la hora. 5. Lo que lo detiene y no se dice: ni falta ni listo.
-- 6. Lo mismo en «Mi fecha» y para el jefe. 7. Al publicar no se mueve la hora de quien ya había entrado.
begin;

create function pg_temp.k(n text) returns uuid language sql immutable as $$ select md5('1508-' || n)::uuid $$;
create function pg_temp.canal(h text) returns bytea language sql immutable as $$ select sha256(convert_to('1508 ' || h, 'UTF8')) $$;
create function pg_temp.soy(n text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.k(n)::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true) $$;
create function pg_temp.pedir(e uuid, servicio text, nota text default null) returns uuid language sql as $$
  select (app.fn_crear_pendiente(e, 'interconsulta', coalesce(nota, servicio), jsonb_build_object('servicio', servicio, 'ambito', 'dentro'), gen_random_uuid())).id $$;

create temp table visto (h text primary key, persona uuid, estancia uuid);
create function pg_temp.sembrar(h text, zona text) returns void language plpgsql as $$
declare
  u uuid := pg_temp.k('u' || h); s uuid := pg_temp.k('s' || h); e uuid;
begin
  insert into public.unidades (id, nombre, zona_horaria) values (u, 'Hospital 1508 ' || h, zona);
  insert into public.servicios (id, unidad_id, nombre, clave) values (s, u, 'Ortopedia', 'p1508-' || h);
  insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, turnos_atencion)
  values (s, u, 40, '{"dias":[1,2,3,4,5,6,7],"abre":"00:00","cierra":"24:00","cupo":5}');
  insert into auth.users (id, is_anonymous) values (pg_temp.k('jefe' || h), false);
  insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
    (pg_temp.k('p-jefe' || h), u, s, 'jefe', 'Jefa ' || h, pg_temp.k('jefe' || h)), (pg_temp.k('p-base' || h), u, s, 'medico_base', 'Base ' || h, null);
  insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values (pg_temp.k('p-base' || h), u, s, '81508001');
  insert into privado.atencion_enlaces (id, unidad_id, servicio_id, token_hash, version_clave) values (gen_random_uuid(), u, s, pg_temp.canal(h), 1);
  -- Neumología, solo en el catálogo del «b».
  insert into public.cat_servicios_interconsulta (unidad_id, servicio_id, nombre)
    select u, s, x from unnest(array['Cardiología', 'Medicina interna'] || case when h = 'b' then array['Neumología'] else '{}' end) x
  on conflict do nothing;
  perform pg_temp.soy('jefe' || h);
  e := (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'María Gaviota Luna',
    p_via_ingreso => 'urgencias', p_nss => '1508000001', p_agregado => '1F1990OR', p_diagnostico_cie10 => 'S72.0',
    p_diagnostico_texto => 'Fractura ficticia', p_ingreso_en => now() - interval '1 day', p_sin_alergias_conocidas => true, p_anticoagulante => false,
    p_requiere_protocolo => true, p_lado => 'derecho', p_cama => '412', p_medico_tratante_id => pg_temp.k('p-base' || h)) ->> 'estancia_id')::uuid;
  perform app.fn_capturar_laboratorios(e, 13, 12, 250000, 100, null, now() - interval '1 hour', 'prequirurgico', null, gen_random_uuid());
  perform app.fn_resolver_pendiente(p.id, 'Ya está') from public.pendientes p
    where p.estancia_id = e and p.estado = 'abierto' and p.tipo in ('ecg', 'rx_torax', 'rx_lesion');
  perform app.fn_capturar_valoracion(e, 'vpa', 'apto', p_clave_idempotencia => gen_random_uuid());
  insert into visto values (h, (app.atencion_entrar(pg_temp.canal(h), 'María Gaviota Luna', '1508000001',
    'XAAX900101MYNXXX0' || app.digito_verificador_curp('XAAX900101MYNXXX0'), '10.0.0.1') ->> 'persona')::uuid, e);
  update public.atencion_personas set telefono = '5550000015' where servicio_id = s;
end $$;
select pg_temp.sembrar('a', 'America/Mexico_City'), pg_temp.sembrar('b', 'America/Tijuana');
create function pg_temp.inicio(p_h text) returns jsonb language sql as $$ select app.atencion_inicio(pg_temp.canal(h), persona) from visto where h = p_h $$;
-- «falta | de quién | listo»
create function pg_temp.dice(h text) returns text language sql as $$
  select concat_ws(' | ', x ->> 'faltan', x ->> 'valoraciones', x ->> 'listo') from (select pg_temp.inicio(h) -> 'piso' as x) y $$;
-- Todo lo de hasta ahora pasó hace un rato: lo que siga sí mueve la hora.
create function pg_temp.antes(h text) returns text language plpgsql as $$
begin
  set local session_replication_role = replica;
  update public.pendientes set proceso_desde = '2026-12-01 13:00+00', creado_en = '2026-12-01 13:00+00', nacio_en = '2026-12-01 13:00+00', cerrado_en = cerrado_en - cerrado_en + '2026-12-01 13:00+00'::timestamptz;
  update public.laboratorios set creado_en = '2026-12-01 13:00+00';
  update public.valoraciones set creado_en = '2026-12-01 13:00+00';
  update public.estancias set ingreso_en = '2026-12-01 13:00+00', requiere_material_en = null;
  update public.programar_detenciones set terminada_en = terminada_en - terminada_en + '2026-12-01 13:00+00'::timestamptz;
  set local session_replication_role = origin;
  delete from privado.atencion_piso_dicho;
  return pg_temp.inicio(h) -> 'piso' ->> 'actualizado';
end $$;

create function pg_temp.probar(h text) returns void language plpgsql as $$
declare
  e uuid := (select v.estancia from visto v where v.h = probar.h);
  i uuid; i2 uuid; r jsonb; hora text;
  listo constant text := '[] | [] | true';
begin
  perform pg_temp.soy('jefe' || h);
  -- 1. Nada pendiente, sin fecha y listo para Piso.
  assert pg_temp.dice(h) = listo, pg_temp.dice(h);
  r := pg_temp.inicio(h) -> 'piso';
  assert (select array_agg(x order by x) from jsonb_object_keys(r) x) = '{actualizado,estado,faltan,fecha,hora,listo,valoraciones,ya}', r::text;

  -- 2. Una del catálogo; dos al mismo servicio, una vez, aunque se escriba distinto.
  hora := pg_temp.antes(h);
  i := pg_temp.pedir(e, 'Cardiología');
  i2 := pg_temp.pedir(e, 'cardiologia', 'Reservado: revisar la presión');
  assert pg_temp.dice(h) = '["int"] | ["Cardiología"] | false', pg_temp.dice(h);
  assert pg_temp.inicio(h)::text not like '%Reservado%', 'nunca lo escrito';
  assert pg_temp.inicio(h) -> 'piso' ->> 'actualizado' > hora, 'mueve la hora';
  -- 6. «Mi fecha» y el jefe leen que falta.
  assert pg_temp.inicio(h) -> 'cirugia' -> 'faltan' = '["int"]', (pg_temp.inicio(h) -> 'cirugia')::text;
  assert (select app.atencion_cirugia_de(p) -> 'faltan' from public.atencion_personas p join visto v on v.persona = p.id where v.h = probar.h) = '["int"]', 'al jefe no le dice que está listo';
  perform app.fn_resolver_pendiente(i);
  assert pg_temp.dice(h) = '["int"] | ["Cardiología"] | false', 'queda la otra';
  hora := pg_temp.antes(h);
  perform app.fn_cancelar_pendiente(i2, 'Ya no hace falta');
  assert pg_temp.dice(h) = listo and pg_temp.inicio(h) -> 'piso' ->> 'actualizado' > hora, 'al cerrarse vuelve: ' || pg_temp.dice(h);

  -- 3. Neumología está en el catálogo del «b» y no en el del «a»; lo escrito a mano, en ninguno, y se dice una sola vez.
  i := pg_temp.pedir(e, 'Neumología');
  assert pg_temp.dice(h) = '["int"] | ' || case h when 'b' then '["Neumología"]' else '[null]' end || ' | false', pg_temp.dice(h);
  i2 := pg_temp.pedir(e, 'Dr. Reservado, por el hígado');
  assert pg_temp.dice(h) = '["int"] | ' || case h when 'b' then '["Neumología", null]' else '[null]' end || ' | false', pg_temp.dice(h);
  assert pg_temp.inicio(h)::text not like '%Reservado%' and pg_temp.inicio(h)::text not like '%hígado%';
  perform app.fn_resolver_pendiente(i), app.fn_resolver_pendiente(i2);
  assert pg_temp.dice(h) = listo, pg_temp.dice(h);

  -- 4. La que se repite: ni falta, ni quita «Listo», ni mueve la hora.
  hora := pg_temp.antes(h);
  perform app.fn_serie_crear(e, 'interconsulta', 'Medicina interna', '{"servicio": "Medicina interna", "ambito": "dentro"}');
  assert pg_temp.dice(h) = listo and pg_temp.inicio(h) -> 'piso' ->> 'actualizado' = hora, pg_temp.dice(h);

  -- 5. Algo lo detiene y no se puede decir: ni falta ni listo. Al terminar, otra vez listo.
  i := (select p.id from public.pendientes p where p.estancia_id = e and p.tipo = 'programar_cirugia' and p.estado = 'abierto');
  perform app.fn_detener_programar(i, 'otro', 'Reservado', gen_random_uuid());
  assert pg_temp.dice(h) = '[] | [] | false' and pg_temp.inicio(h)::text not like '%Reservado%', pg_temp.dice(h);
  assert pg_temp.inicio(h) -> 'piso' ->> 'actualizado' = hora, 'y no dice cuándo';
end $$;
select pg_temp.probar('a'), pg_temp.probar('b');

-- 7. Lo que se le había dicho antes de esta entrega no traía estas dos.
do $$
declare hora text;
begin
  perform pg_temp.antes('a');
  update privado.atencion_piso_dicho set dicho = dicho - 'valoraciones' - 'listo', actualizado = '2026-12-01 12:00+00' where servicio_id = pg_temp.k('sa');
  hora := to_char(timestamptz '2026-12-01 12:00+00' at time zone 'America/Mexico_City', 'YYYY-MM-DD HH24:MI');
  assert pg_temp.inicio('a') -> 'piso' ->> 'actualizado' = hora, 've lo mismo: ' || (pg_temp.inicio('a') -> 'piso')::text;
  assert not has_function_privilege('authenticated', 'app.atencion_valoraciones(public.estancias, jsonb)', 'execute'), 'es pieza interna';
  -- La vecina no la ve por su dirección.
  assert app.atencion_inicio(pg_temp.canal('b'), (select persona from visto where h = 'a')) is null;
end $$;

rollback;
