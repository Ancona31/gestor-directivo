-- 1546 · La libreta de cambios: cada quien recibe solo lo suyo, y ante cualquier duda se le dice «lee todo». Con dos hospitales, dos
-- servicios en cada uno y todos los tipos de cuenta. Los guardados a la vez, en 1546_registro_a_la_vez.sh.
begin;
\ir lib/dos_hospitales.sql

-- Solo números: ni nombres ni textos. Una columna nueva se revisa aquí.
do $$
begin
  assert (select string_agg(attname || ':' || atttypid::regtype, ' ' order by attnum) from pg_attribute
           where attrelid = 'privado.registro_cambios'::regclass and attnum > 0 and not attisdropped)
    = 'unidad_id:uuid servicio_id:uuid alcance:text empresa_id:uuid clase:text sujeto:uuid dia:date tx:xid8 creado_en:timestamp with time zone', 'columnas';
  assert not exists (select from unnest(array['anon', 'authenticated', 'service_role']) r, unnest(array['privado.registro_cambios', 'privado.registro_estado']) t
                      where has_table_privilege(r, t, 'select, insert, update, delete')), 'nadie toca la libreta directo';
  assert (select array_agg(p.proname::text order by 1) from pg_proc p where p.oid = any (array['app.anotar(uuid, uuid, text, uuid, date, text, uuid)', 'app.temas_de_la_sesion()',
            'app.cambios_desde(text)', 'app.pausar_registro(uuid, boolean)', 'app.cambiar_epoca_del_registro()', 'app.limpiar_registro_del_servicio(uuid)', 'app.limpiar_registro_de_cambios()']::regprocedure[])
            and has_function_privilege('authenticated', p.oid, 'execute')) = '{cambios_desde}', 'la sesión solo pregunta';
  assert not has_function_privilege('anon', 'app.cambios_desde(text)', 'execute') and not has_function_privilege('service_role', 'app.cambios_desde(text)', 'execute');
end $$;

-- Los guardados de la prueba son «de antes»: con el número de otro, para que no dependan de lo que corra al lado.
-- Y solo cuenta lo que anota esta prueba, no lo que anotan las tablas (1547).
do $$
declare t record;
begin
  for t in select tgrelid::regclass as tabla, tgname from pg_trigger where tgname ~ '^anotar_' and not tgisinternal loop
    execute format('drop trigger %I on %s', t.tgname, t.tabla);
  end loop;
end $$;
delete from privado.registro_cambios;
create temp table base on commit drop as select (pg_snapshot_xmin(pg_current_snapshot())::text::bigint - 1000) as n;
grant select on base to authenticated;
create function pg_temp.cambio(h text, alcance text, clase text, sujeto int, tx int default 1, empresa int default null, dia date default null, creado timestamptz default now())
returns void language sql as $$
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto, empresa_id, dia, tx, creado_en)
  select pg_temp.id_de(pg_temp.hospital_de(h)), pg_temp.id_de(h), alcance, clase, pg_temp.id_de(h, sujeto), pg_temp.id_de(h, empresa), dia, (n + tx)::text::xid8, creado from base $$;
-- El cursor de quien está, parado justo antes del guardado `tx`.
create function pg_temp.cursor_en(tx int) returns text language sql as $$
  select split_part(app.cambios_desde() ->> 'cursor', '.', 1) || '.' || (n + tx) || ':' || (n + tx) || ':' from base $$;
-- «no entra», «todo», o lo que cambió: servicio, clase y sujeto.
create function pg_temp.desde(cursor text) returns text language sql as $$
  select case when not (c ->> 'acceso')::boolean then 'no entra' when (c ->> 'completa')::boolean then 'todo' || coalesce(nullif(jsonb_array_length(c -> 'cambios'), 0)::text, '')
              else coalesce((select string_agg(concat_ws(' ', left(x ->> 'sujeto', 1), x ->> 'clase', right(x ->> 'sujeto', 3), x ->> 'dia'), ', ' order by x ->> 'sujeto', x ->> 'clase')
                               from jsonb_array_elements(c -> 'cambios') x), 'nada') end
    from app.cambios_desde(cursor) c $$;
grant execute on all functions in schema pg_temp to authenticated;

do $$
declare h text;
begin
  foreach h in array array['a', 'b', 'e', 'f'] loop
    perform pg_temp.cambio(h, 'servicio', 'paciente', 101), pg_temp.cambio(h, 'servicio', 'paciente', 101, 2), pg_temp.cambio(h, 'servicio', 'guardia', 102, 2, dia => '2027-01-02'),
            pg_temp.cambio(h, 'hospital', 'sala', 103), pg_temp.cambio(h, 'empresa', 'material', 104, 1, 1), pg_temp.cambio(h, 'empresa', 'material', 105, 1, 2);
  end loop;
end $$;

set local role authenticated;
do $$
declare
  h text;
  o text;
  p record;
  v_todos text[] := '{}';
  v_espera text;
  v_cursor text;
begin
  foreach h in array array['a', 'b', 'e', 'f'] loop
    o := translate(h, 'abef', 'efab');  -- el otro servicio de su hospital
    for p in select * from personas order by n loop
      perform pg_temp.entrar(h, p.quien);
      v_espera := case
        -- En el hospital hay una sola colegiada, en el servicio anfitrión; en el otro, su moderador y su médico no entran.
        when p.quien in ('moderador', 'colegiada') and h in ('e', 'f') then 'no entra'
        when p.quien in ('moderador', 'colegiada') then format('%s sala 103, %s sala 103', h, o)
        when p.quien = 'proveedor' then h || ' material 104'
        when h < o then format('%s paciente 101, %1$s guardia 102 2027-01-02, %1$s sala 103, %s sala 103', h, o)
        else format('%s sala 103, %s paciente 101, %2$s guardia 102 2027-01-02, %2$s sala 103', o, h) end;
      assert pg_temp.desde(null) = case v_espera when 'no entra' then v_espera else 'todo' end, format('%s %s sin cursor: %s', h, p.quien, pg_temp.desde(null));
      assert app.cambios_desde() = app.cambios_desde(null);
      continue when v_espera = 'no entra';
      assert pg_temp.desde(pg_temp.cursor_en(1)) = v_espera, format('%s %s: esperaba «%s» y dio «%s»', h, p.quien, v_espera, pg_temp.desde(pg_temp.cursor_en(1)));
      assert pg_temp.desde(pg_temp.cursor_en(3)) = 'nada', format('%s %s: ya lo tenía', h, p.quien);
      if p.quien = 'residente' then
        assert pg_temp.desde(pg_temp.cursor_en(2)) = format('%s paciente 101, %1$s guardia 102 2027-01-02', h), 'solo lo del segundo guardado: ' || pg_temp.desde(pg_temp.cursor_en(2));
        -- El primero terminó después del segundo: el cursor lo traía en curso.
        v_cursor := split_part(pg_temp.cursor_en(1), '.', 1) || (select format('.%s:%s:%1$s', n + 1, n + 3) from base);
        assert pg_temp.desde(v_cursor) = case when h < o then format('%s paciente 101, %1$s sala 103, %s sala 103', h, o) else format('%s sala 103, %s paciente 101, %2$s sala 103', o, h) end,
          'el que terminó después: ' || pg_temp.desde(v_cursor);
      end if;
      v_todos := v_todos || pg_temp.cursor_en(1);
    end loop;
  end loop;
  assert array_length(v_todos, 1) = 28, 'son 28 cuentas que entran: ' || array_length(v_todos, 1);

  -- El de otra persona, servicio, hospital o papel no dice nada: «lee todo». La computadora del piso con el residente es la misma persona.
  for p in select x.h, q.quien, q.n from unnest(array['a', 'e', 'b']) x (h), personas q where not (q.quien in ('moderador', 'colegiada') and x.h = 'e') loop
    perform pg_temp.entrar(p.h, p.quien);
    assert (select count(*) from unnest(v_todos) c where pg_temp.desde(c) <> 'todo') = case when p.quien in ('residente', 'computadora') then 2 else 1 end,
      format('%s %s: solo sirve el suyo', p.h, p.quien);
  end loop;

  -- Lo inventado, roto, del futuro o enorme.
  perform pg_temp.entrar('a', 'residente');
  v_cursor := split_part(pg_temp.cursor_en(1), '.', 1);
  foreach o in array array['', '.', 'x', v_cursor, v_cursor || '.', v_cursor || '.5', v_cursor || '.9:1:', v_cursor || '.1:9:12', v_cursor || '.1:9:5,3', v_cursor || '.0:0:', v_cursor || '.-1:5:',
                           v_cursor || '.9999999999999999999:9999999999999999999:', v_cursor || '.1:9:' || repeat('5,', 20000) || '5', v_cursor || '.1:1:; drop table x',
                           v_cursor || (select format('.%s:%1$s:', n + 1000000) from base)] loop
    assert pg_temp.desde(o) = 'todo', format('«%s»: %s', left(o, 60), pg_temp.desde(o));
  end loop;

  -- Lo que contesta, sin nada más.
  assert (select string_agg(k, ' ' order by k) from jsonb_object_keys(app.cambios_desde(pg_temp.cursor_en(1))) k) = 'acceso cambios completa cursor';
  assert (select string_agg(distinct k, ' ' order by k) from jsonb_array_elements(app.cambios_desde(pg_temp.cursor_en(1)) -> 'cambios') x, jsonb_object_keys(x) k) = 'clase dia sujeto';

  -- Sin sesión.
  perform set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true);
  assert app.cambios_desde(v_todos[1]) = '{"acceso": false}', 'sin sesión';
end $$;
reset role;

-- Lo que es de una persona lo oye ella y nadie más, sea cual sea su papel; tampoco en su servicio ni en su hospital.
insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto, tx)
  select p.unidad_id, p.servicio_id, 'persona', 'aviso', p.id, (b.n + 45)::text::xid8 from public.personal p, base b;
do $$
declare h text; p record; v jsonb; v_entran int := 0;
begin
  foreach h in array array['a', 'b', 'e', 'f'] loop
    for p in select * from personas loop
      perform pg_temp.entrar(h, p.quien);
      v := app.cambios_desde(pg_temp.cursor_en(44));
      continue when not (v ->> 'acceso')::boolean;
      v_entran := v_entran + 1;
      assert v -> 'cambios' = jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('clase', 'aviso', 'sujeto', (select nullif(c.personal_id, pg_temp.id_de(h)) from app.contexto_acceso() c)))), format('%s %s oye lo suyo: %s', h, p.quien, v);
    end loop;
  end loop;
  assert v_entran = 28, 'son 28 cuentas: ' || v_entran;
end $$;
delete from privado.registro_cambios where alcance = 'persona';

-- Cerrada, bloqueada o dada de baja: no entra.
update privado.actividad_sesiones set bloqueada_en = now() + interval '1 second' where sesion_id = pg_temp.id_de('a', 5);
update public.sesiones_dispositivo set revocada_en = now() where id = pg_temp.id_de('a', 4);
do $$
begin
  perform pg_temp.entrar('a', 'residente');
  assert pg_temp.desde(null) = 'no entra', 'bloqueada';
  perform pg_temp.entrar('a', 'medico_base');
  assert pg_temp.desde(null) = 'no entra', 'cerrada';
end $$;
update privado.actividad_sesiones set bloqueada_en = null where sesion_id = pg_temp.id_de('a', 5);

-- Hasta 200; con uno más, «lee todo».
do $$
begin
  perform pg_temp.cambio('b', 'servicio', 'pendiente', s, 20) from generate_series(201, 400) s;
  perform pg_temp.entrar('b', 'residente');
  assert jsonb_array_length(app.cambios_desde(pg_temp.cursor_en(20)) -> 'cambios') = 200, 'doscientos';
  perform pg_temp.cambio('b', 'servicio', 'pendiente', 401, 21);
  assert pg_temp.desde(pg_temp.cursor_en(20)) = 'todo', 'más de doscientos';
  -- El mismo dos veces cuenta una.
  perform pg_temp.cambio('b', 'servicio', 'pendiente', s, 30 + s % 2) from generate_series(1, 200) s;
  perform pg_temp.cambio('b', 'servicio', 'pendiente', s, 32) from generate_series(1, 200) s;
  assert jsonb_array_length(app.cambios_desde(pg_temp.cursor_en(30)) -> 'cambios') = 200, 'sin repetir';
  -- Si es de toda la clase, no dice de quién.
  perform pg_temp.cambio('b', 'servicio', 'guardia', 1, 40);
  update privado.registro_cambios set sujeto = servicio_id where clase = 'guardia';
  assert app.cambios_desde(pg_temp.cursor_en(39)) -> 'cambios' = '[{"clase": "guardia"}]', 'toda la clase';
  delete from privado.registro_cambios where clase = 'guardia';
end $$;

-- Anotar: un renglón por guardado, clase y sujeto; y de quién es lo decide quien anota, con llave al servicio y su hospital.
do $$
declare r privado.registro_cambios;
begin
  for i in 1..3 loop perform app.anotar(pg_temp.id_de('a'), pg_temp.id_de('a'), 'junta', pg_temp.id_de('a', 500), null, 'hospital'); end loop;
  assert (select count(*) from privado.registro_cambios where clase = 'junta') = 1, 'uno por guardado';
  select * into r from privado.registro_cambios where clase = 'junta';
  assert r.tx = pg_current_xact_id() and r.alcance = 'hospital', 'lo anotado';
  delete from privado.registro_cambios where clase = 'junta';
  begin
    perform app.anotar(pg_temp.id_de('b'), pg_temp.id_de('a'), 'junta', pg_temp.id_de('a', 501));
    raise exception 'dejó anotar en el servicio de otro hospital' using errcode = 'P0099';
  exception when foreign_key_violation then null;
  end;
end $$;

-- En pausa: no se anota y su hospital lee todo; el otro sigue igual. Al reanudar, nada de antes sirve.
do $$
declare
  v_cursor text;
  v_b text;
begin
  perform pg_temp.entrar('e', 'residente');
  v_cursor := pg_temp.cursor_en(1);
  perform app.pausar_registro(pg_temp.id_de('a'));
  perform app.anotar(pg_temp.id_de('a'), pg_temp.id_de('a'), 'persona', pg_temp.id_de('a', 502)), app.anotar(pg_temp.id_de('a'), pg_temp.id_de('e'), 'persona', pg_temp.id_de('e', 502));
  assert (select string_agg(left(sujeto::text, 1), '') from privado.registro_cambios where clase = 'persona') = 'e', 'solo anota el que no está en pausa';
  delete from privado.registro_cambios where clase = 'persona';
  assert pg_temp.desde(v_cursor) = 'todo' and pg_temp.desde(pg_temp.cursor_en(1)) = 'todo', 'el otro servicio del hospital también lee todo';
  perform pg_temp.entrar('b', 'moderador');
  assert pg_temp.desde(pg_temp.cursor_en(1)) = 'b sala 103, f sala 103', 'el otro hospital sigue igual';
  v_b := pg_temp.cursor_en(1);
  perform app.pausar_registro(pg_temp.id_de('a'), false);
  assert pg_temp.desde(v_b) = 'b sala 103, f sala 103', 'su cursor sigue sirviendo';
  perform pg_temp.entrar('e', 'residente');
  assert pg_temp.desde(v_cursor) = 'todo' and pg_temp.desde(pg_temp.cursor_en(3)) = 'nada', 'época nueva';
  -- Después de un respaldo, ninguno sirve.
  v_cursor := pg_temp.cursor_en(1);
  perform app.cambiar_epoca_del_registro();
  assert pg_temp.desde(v_cursor) = 'todo' and pg_temp.desde(pg_temp.cursor_en(3)) = 'nada', 'otra época';
  perform pg_temp.entrar('b', 'moderador');
  assert pg_temp.desde(v_b) = 'todo', 'en todos los hospitales';
end $$;

-- La limpieza, de un servicio, no estorba al de al lado; a quien se quedó antes de lo borrado se le dice «lee todo».
do $$
begin
  perform pg_temp.cambio('a', 'servicio', 'estudio', 600, 40, creado => now() - interval '25 hours'), pg_temp.cambio('a', 'servicio', 'estudio', 601, 41, creado => now() - interval '23 hours');
  assert app.limpiar_registro_de_cambios() = 1, 'borra lo de más de un día';
  assert (select string_agg(left(servicio_id::text, 1), '') from privado.registro_estado where borrado_hasta > '0') = 'a', 'solo el suyo';
  perform pg_temp.entrar('a', 'residente');
  assert pg_temp.desde(pg_temp.cursor_en(40)) = 'todo', 'se borró algo que no tenía';
  assert pg_temp.desde(pg_temp.cursor_en(41)) = 'a estudio 601', 'no le falta nada: ' || pg_temp.desde(pg_temp.cursor_en(41));
  perform pg_temp.entrar('b', 'residente');
  assert pg_temp.desde(pg_temp.cursor_en(40)) = 'nada', 'el otro hospital sigue igual';
  assert app.limpiar_registro_de_cambios() = 0, 'nada más que borrar';
end $$;
rollback;
