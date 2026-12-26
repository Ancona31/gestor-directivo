-- 1401 · Acceso: camas censables, umbrales y horario de la jefatura con la regla común; el turno fuera de cupo, una sola
-- vez por clave; las llaves a personas y códigos con su servicio o su hospital, y las guardias con otro nombre, cada una
-- con quien se lo cambió. Hospital A: Ana y Luz (titulares), Beto (suplente), Sara (titular de otro servicio) y Mara
-- (moderadora). Hospital B: Vera, que no ve ni toca nada.
begin;
\ir lib/acceso_dos_hospitales.sql
\ir lib/acceso_otro_servicio.sql
\ir lib/acceso_colegiada_y_proveedores.sql
insert into auth.users (id, is_anonymous) values (pg_temp.k('c-luz'), false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
  values (pg_temp.k('luz'), pg_temp.k('ua'), pg_temp.k('sa'), 'jefe', 'Luz Ficticia', pg_temp.k('c-luz'));
create function pg_temp.conf(s text) returns jsonb language sql as $$
  select pg_temp.fila('public.configuracion_servicio', format('x.servicio_id = %L', pg_temp.k(s))) -> 0 $$;
create function pg_temp.pon(nuevo jsonb, visto jsonb default null, clave uuid default null) returns jsonb language sql as $$
  select app.fn_configurar_servicio(nuevo, visto, clave) $$;
create function pg_temp.no(nuevo jsonb, visto jsonb default null, clave uuid default null) returns jsonb language sql as $$
  select pg_temp.falla(format('select app.fn_configurar_servicio(%L, %L, %L)', nuevo, visto, clave)) $$;
create function pg_temp.turnos(s text) returns integer language sql as $$
  select jsonb_array_length(pg_temp.fila('public.turnos', format('x.servicio_id = %L', pg_temp.k(s)))) $$;
grant execute on all functions in schema pg_temp to public;
create temp table fijo as select '{"dias": null, "abre": null, "cierra": null, "cupo": null}'::jsonb as apagado,
  '{"dias": [1, 2, 3], "abre": "08:00", "cierra": "12:00", "cupo": 20}'::jsonb as horario, pg_temp.conf('sb') as b, pg_temp.conf('so') as o;
grant select on fijo to public;
set local role authenticated;

-- ── Configuración: encendida y apagada ───────────────────────────────────────
do $$
declare
  f jsonb; r jsonb; v integer; c uuid; encendida boolean; x record;
begin
  select * into x from fijo;
  foreach encendida in array array[false, true] loop
    begin
      perform pg_temp.proteger(encendida);
      -- Otro dato de la misma fila no estorba, ni a quien es suplente.
      perform pg_temp.soy('ana');
      perform app.fn_configurar_alerta_espera_cama(6);
      perform pg_temp.pon('{"camas": 20}', '{"camas": null}');
      perform pg_temp.soy('beto');
      r := pg_temp.pon(x.horario, x.apagado);
      assert r = jsonb_build_object('igual', false, 'antes', x.apagado), r::text;
      perform pg_temp.pon('{"hb_minima_cirugia": 7.5}', jsonb_build_object('hb_minima_cirugia', pg_temp.conf('sa') #> '{umbrales,hb_minima_cirugia}'));
      assert pg_temp.conf('sa') -> 'camas_censables' = '20' and pg_temp.conf('sa') -> 'turnos_atencion' = x.horario
         and pg_temp.conf('sa') #> '{umbrales,hb_minima_cirugia}' = '7.5'
         and pg_temp.conf('sa') #> '{banderas,censo,espera_cama_alerta_horas}' = '6', pg_temp.conf('sa')::text;
      -- Cada dato del horario va solo.
      perform pg_temp.soy('ana');
      perform pg_temp.pon('{"cierra": "24:00"}', '{"cierra": "12:00"}');
      perform pg_temp.soy('beto');
      perform pg_temp.pon('{"cupo": 30}', '{"cupo": 20}');
      assert pg_temp.conf('sa') -> 'turnos_atencion' = x.horario || '{"cierra": "24:00", "cupo": 30}', pg_temp.conf('sa')::text;
      -- El mismo dato choca y no se guarda nada de lo suyo.
      perform pg_temp.soy('ana');
      v := (pg_temp.conf('sa') ->> 'version')::integer;
      f := pg_temp.no('{"cupo": 40, "camas": 25}', '{"cupo": 20, "camas": 20}');
      assert f ->> 'codigo' = 'PT409' and f ->> 'pista' = case when encendida then 'dato_cambio' else 'conflicto_version' end, f::text;
      assert not encendida or (jsonb_array_length(f #> '{detalle,datos}') = 1 and f #>> '{detalle,datos,0,dato}' = 'cupo'
         and f #> '{detalle,datos,0,ahora}' = '30' and f #>> '{detalle,datos,0,por,nombre}' = 'Beto Ficticio'
         and f #>> '{detalle,datos,0,en}' is not null), f::text;
      -- «Poner lo mío»: ya con lo que se enseñó. Lo mismo que ya está no escribe ni trae nada que deshacer.
      assert (pg_temp.conf('sa') ->> 'version')::integer = v;
      r := pg_temp.pon('{"cupo": 40}', '{"cupo": 30}');
      assert r = '{"igual": false, "antes": {"cupo": 30}}', r::text;
      v := (pg_temp.conf('sa') ->> 'version')::integer;
      assert pg_temp.pon('{"cupo": 40}', '{"cupo": 30}') -> 'igual' = 'true' and (pg_temp.conf('sa') ->> 'version')::integer = v;
      -- «Deshacer» regresa lo que ese guardado reemplazó; si alguien lo cambió después, no lo pisa.
      perform pg_temp.pon(r -> 'antes', '{"cupo": 40}');
      assert pg_temp.conf('sa') #> '{turnos_atencion,cupo}' = '30';
      perform pg_temp.soy('beto');
      perform pg_temp.pon('{"cupo": 35}', '{"cupo": 30}');
      perform pg_temp.soy('ana');
      assert pg_temp.no('{"cupo": 40}', '{"cupo": 30}') ->> 'codigo' = 'PT409' and pg_temp.conf('sa') #> '{turnos_atencion,cupo}' = '35';
      -- Con lo que cambió la otra persona el horario ya no se sostiene.
      perform pg_temp.pon('{"cierra": "10:00"}', '{"cierra": "24:00"}');
      assert pg_temp.no('{"abre": "11:00"}', '{"abre": "08:00"}') ->> 'pista' = 'conflicto_version';
      -- Apagar los turnos: si alguien cambió uno de los cuatro, choca ese. Y cambiar uno cuando ya se apagaron, también.
      f := pg_temp.no(x.apagado, x.horario || '{"cierra": "10:00"}');
      assert f ->> 'codigo' = 'PT409' and (not encendida or f #>> '{detalle,datos,0,dato}' = 'cupo'), f::text;
      r := pg_temp.pon(x.apagado, x.horario || '{"cierra": "10:00", "cupo": 35}');
      assert pg_temp.conf('sa') -> 'turnos_atencion' = '{}' and r -> 'antes' = x.horario || '{"cierra": "10:00", "cupo": 35}', r::text;
      f := pg_temp.no('{"cupo": 50}', '{"cupo": 35}');
      assert f ->> 'codigo' = 'PT409' and (not encendida or f #> '{detalle,datos,0,ahora}' = 'null'), f::text;
      assert pg_temp.no('{"cupo": 50}', '{"cupo": null}') ->> 'pista' = 'conflicto_version';
      perform pg_temp.pon(r -> 'antes', x.apagado);
      assert pg_temp.conf('sa') #> '{turnos_atencion,cupo}' = '35', 'deshacer los enciende como estaban';

      -- Repetir contesta lo mismo sin escribir; si lo suyo ya no está, enseña el choque.
      c := gen_random_uuid();
      r := pg_temp.pon('{"camas": 28}', '{"camas": 20}', c);
      v := (pg_temp.conf('sa') ->> 'version')::integer;
      perform pg_temp.soy('beto');
      perform pg_temp.pon('{"abre": "07:00"}', '{"abre": "08:00"}');
      perform pg_temp.soy('ana');
      assert pg_temp.pon('{"camas": 28}', '{"camas": 20}', c) = r and (pg_temp.conf('sa') ->> 'version')::integer = v + 1;
      perform pg_temp.soy('beto');
      perform pg_temp.pon('{"camas": 29}', '{"camas": 28}');
      perform pg_temp.soy('ana');
      f := pg_temp.no('{"camas": 28}', '{"camas": 20}', c);
      assert f ->> 'pista' = 'dato_cambio' and f #> '{detalle,datos,0,ahora}' = '29' and f #>> '{detalle,datos,0,por,nombre}' = 'Beto Ficticio', f::text;
      assert pg_temp.no('{"camas": 27}', '{"camas": 29}', c) ->> 'pista' = 'clave_usada';

      -- La vecina, con lo mismo y la misma clave, guarda lo suyo; aquí no cambia nada.
      r := pg_temp.conf('sa');
      perform pg_temp.soy('vera');
      f := pg_temp.no('{"camas": 28}', '{"camas": 20}', c);
      assert coalesce(f #> '{detalle,datos,0,por}', 'null') = 'null', f::text;
      perform pg_temp.pon('{"camas": 11}');
      assert pg_temp.conf('sa') = r and pg_temp.conf('so') = x.o and pg_temp.conf('sb') -> 'camas_censables' = '11';
      raise exception 'listo' using errcode = 'ZZ401';
    exception when sqlstate 'ZZ401' then null;
    end;
  end loop;
  assert pg_temp.conf('sb') = x.b;
end $$;

-- Lo que no se acepta, y quién no puede.
do $$
declare t jsonb;
begin
  perform pg_temp.soy('ana');
  foreach t in array array['{}', '[]', '{"camas": 0}', '{"camas": 1000}', '{"camas": 2.5}', '{"camas": "20"}', '{"cupo": 0}', '{"cupo": null}',
    '{"dias": []}', '{"dias": [8]}', '{"abre": "8:00"}', '{"abre": "13:00", "cierra": "12:00"}', '{"hb_minima_cirugia": null}',
    '{"hb_minima_cirugia": "7"}', '{"membrete": {}}', '{"umbral_que_no_existe": 1}']::jsonb[] loop
    assert pg_temp.no(t) ->> 'codigo' = '22023', t::text;
  end loop;
  assert pg_temp.no('{"camas": 20}', '{"cupo": null}') ->> 'pista' = 'falta_visto';
  foreach t in array array['"caro"', '"mara"', '"nadie"']::jsonb[] loop
    perform pg_temp.soy(t #>> '{}');
    assert pg_temp.no('{"camas": 20}') ->> 'codigo' = '42501', t::text;
    assert pg_temp.falla($q$select app.fn_turno_jefe('Paciente de Prueba', 'duda')$q$) ->> 'codigo' = '42501', t::text;
  end loop;
end $$;

-- ── Turno fuera de cupo: una vez por clave ───────────────────────────────────
do $$
declare
  t public.turnos; u public.turnos; c constant uuid := gen_random_uuid(); encendida boolean; n integer := 0;
begin
  foreach encendida in array array[false, true] loop
    perform pg_temp.proteger(encendida);
    perform pg_temp.soy('ana');
    t := app.fn_turno_jefe('Paciente de Prueba', 'duda', p_clave => c);
    n := greatest(n, t.numero);
    u := app.fn_turno_jefe('Paciente de Prueba', 'duda', p_clave => c);
    assert u.id = t.id and u.numero = t.numero and pg_temp.turnos('sa') = n, 'repetir da el mismo turno';
    assert pg_temp.falla(format($q$select app.fn_turno_jefe('Otro Paciente', 'duda', p_clave => %L)$q$, c)) ->> 'pista' = 'clave_usada';
    -- Otra clave, o ninguna (pantalla de antes): otro turno.
    u := app.fn_turno_jefe('Paciente de Prueba', 'duda', p_clave => gen_random_uuid());
    assert u.numero = n + 1;
    u := app.fn_turno_jefe('Paciente de Prueba', 'duda');
    assert u.numero = n + 2 and pg_temp.turnos('sa') = n + 2;
    n := n + 2;
  end loop;
  -- La misma clave en el otro hospital y en el otro servicio es otro guardado, con su propio número.
  perform pg_temp.soy('vera');
  u := app.fn_turno_jefe('Paciente de Prueba', 'duda', p_clave => c);
  assert u.id <> t.id and u.numero = 1 and u.servicio_id = pg_temp.k('sb') and pg_temp.turnos('sa') = n;
  perform pg_temp.soy('sara');
  u := app.fn_turno_jefe('Paciente de Prueba', 'duda', p_clave => c);
  assert u.numero = 1 and u.servicio_id = pg_temp.k('so') and pg_temp.turnos('sa') = n;
end $$;

-- ── Guardias con otro nombre ─────────────────────────────────────────────────
do $$
declare
  f jsonb; c uuid; encendida boolean; mueve boolean;
  de_ana constant text := $q$select app.fn_guardias_iniciar('{A, B, C}', '{"guardias": []}', %L)$q$;
begin
  foreach encendida in array array[false, true] loop
    foreach mueve in array array[false, true] loop
      begin
        perform pg_temp.proteger(encendida);
        c := gen_random_uuid();
        perform pg_temp.soy('ana');
        execute format(de_ana, c);
        perform pg_temp.soy('beto');
        perform app.fn_guardia_renombrar(pg_temp.k('g-aC'), 'Azul');
        perform pg_temp.soy('luz');
        perform app.fn_guardia_renombrar(pg_temp.k('g-aA'), 'Roja');
        if mueve then
          perform app.fn_ordenar_rotacion(array[pg_temp.k('g-aA'), pg_temp.k('g-aC'), pg_temp.k('g-aB')]);
        end if;
        perform pg_temp.soy('ana');
        f := pg_temp.falla(format(de_ana, c));
        assert f ->> 'codigo' = 'PT409' and f ->> 'pista' = 'dato_cambio' and jsonb_array_length(f #> '{detalle,datos}') = 3, f::text;
        f := f #> '{detalle,datos}';
        assert f #>> '{0,dato}' = 'guardias' and f #> '{0,ahora}' = case when mueve then '["Roja", "Azul", "B"]' else '["Roja", "B", "Azul"]' end::jsonb
           and f #>> '{0,por,nombre}' is not distinct from case when mueve then 'Luz Ficticia' end, f::text;
        assert f #>> '{1,dato}' = 'nombre' and f #>> '{1,ahora}' = 'Roja' and f #>> '{1,por,nombre}' = 'Luz Ficticia' and f #>> '{1,en}' is not null
           and f #>> '{2,dato}' = 'nombre' and f #>> '{2,ahora}' = 'Azul' and f #>> '{2,por,nombre}' = 'Beto Ficticio' and f #>> '{2,en}' is not null, f::text;
        -- La vecina, con la misma clave, no lo ve.
        perform pg_temp.soy('vera');
        assert pg_temp.falla(format(de_ana, c)) is null;
        raise exception 'listo' using errcode = 'ZZ401';
      exception when sqlstate 'ZZ401' then null;
      end;
    end loop;
  end loop;
end $$;
reset role;

-- ── Llaves ───────────────────────────────────────────────────────────────────
-- Cada una: con alguien del mismo servicio entra; de otro servicio del hospital, solo si es por unidad; del vecino, nunca.
do $$
declare
  l record; e text; quien text; pasa boolean; cod uuid; cod_o uuid; cod_b uuid; inv uuid; sol uuid; env uuid; w text;
  h constant bytea := sha256('x');
begin
  insert into public.rol_tratante (servicio_id, unidad_id) values (pg_temp.k('sa'), pg_temp.k('ua')) on conflict do nothing;
  insert into privado.codigos_acceso (unidad_id, servicio_id, personal_id, tipo, huella, creado_por, vence_en)
    values (pg_temp.k('ua'), pg_temp.k('sa'), pg_temp.k('eva'), 'alta', h, pg_temp.k('ana'), now() + interval '1 day') returning id into cod;
  insert into privado.codigos_acceso (unidad_id, servicio_id, personal_id, tipo, huella, creado_por, vence_en)
    values (pg_temp.k('ua'), pg_temp.k('so'), pg_temp.k('med-o'), 'alta', sha256('y'), pg_temp.k('sara'), now() + interval '1 day') returning id into cod_o;
  insert into privado.codigos_acceso (unidad_id, servicio_id, personal_id, tipo, huella, creado_por, vence_en)
    values (pg_temp.k('ub'), pg_temp.k('sb'), pg_temp.k('olga'), 'alta', sha256('z'), pg_temp.k('vera'), now() + interval '1 day') returning id into cod_b;
  insert into privado.telefonos_personal (unidad_id, servicio_id, personal_id, telefono, actualizado_por)
    values (pg_temp.k('ua'), pg_temp.k('sa'), pg_temp.k('eva'), '9990000001', pg_temp.k('ana'));
  insert into public.envios_codigo (unidad_id, servicio_id, personal_id, codigo_id, tipo_codigo, canal, estado, pedido_por)
    values (pg_temp.k('ua'), pg_temp.k('sa'), pg_temp.k('eva'), cod, 'alta', 'compartido', 'compartido', pg_temp.k('ana')) returning id into env;
  select i.id into inv from privado.invitaciones_registro i where i.servicio_id = pg_temp.k('sa') and i.revocado_en is null;
  insert into privado.solicitudes_acceso (id, unidad_id, servicio_id, invitacion_id, nombre, nombre_buscable, categoria, equipo)
    values (gen_random_uuid(), pg_temp.k('ua'), pg_temp.k('sa'), inv, 'Solicita Ficticia', 'solicita ficticia', 'medico_base', h) returning id into sol;
  update public.moderadores_colegiada set anulado_en = now() where personal_id = pg_temp.k('mara');

  for l in select * from (values
      ('public.rol_tratante', 'ultimo_personal_id', 'servicio_id', format('servicio_id = %L', pg_temp.k('sa'))),
      ('public.proveedores_miembros', 'creado_por', 'servicio_id', format('personal_id = %L', pg_temp.k('luis'))),
      ('privado.invitaciones_registro', 'creado_por', 'servicio_id', format('id = %L', inv)),
      ('public.envios_codigo', 'codigo_id', 'servicio_id', format('id = %L', env)),
      ('public.envios_codigo', 'pedido_por', 'unidad_id', format('id = %L', env)),
      ('public.eventos_acceso', 'personal_id', 'unidad_id', null),
      ('privado.codigos_acceso', 'creado_por', 'unidad_id', format('id = %L', cod)),
      ('privado.telefonos_personal', 'actualizado_por', 'unidad_id', format('personal_id = %L', pg_temp.k('eva'))),
      ('public.colegiada_miembros', 'creado_por', 'unidad_id', format('personal_id = %L', pg_temp.k('eva'))),
      ('public.moderadores_colegiada', 'nombrado_por', 'unidad_id', format('personal_id = %L', pg_temp.k('mara'))),
      ('public.moderadores_colegiada', 'anulado_por', 'unidad_id', format('personal_id = %L', pg_temp.k('mara'))),
      ('privado.solicitudes_acceso', 'personal_id', 'unidad_id', format('id = %L', sol)),
      ('privado.solicitudes_acceso', 'resuelta_por', 'unidad_id', format('id = %L', sol))) v(tabla, columna, con, donde)
  loop
    foreach quien in array array['ana', 'sara', 'vera'] loop
      e := null;
      w := case when l.columna <> 'codigo_id' then pg_temp.k(quien) when quien = 'ana' then cod when quien = 'sara' then cod_o else cod_b end;
      begin
        if l.donde is null then
          insert into public.eventos_acceso (unidad_id, servicio_id, personal_id, tipo)
            values (pg_temp.k('ua'), pg_temp.k('sa'), w::uuid, 'moderador_nombrado');
        else
          execute format('update %s set %I = %L where %s', l.tabla, l.columna, w, l.donde);
        end if;
        set constraints all immediate;
      exception when foreign_key_violation then
        get stacked diagnostics e = constraint_name;
      end;
      pasa := quien = 'ana' or (quien = 'sara' and l.con = 'unidad_id');
      assert (e is null) = pasa, format('%s.%s con %s: %s', l.tabla, l.columna, quien, coalesce(e, 'entró'));
      assert pasa or e = split_part(l.tabla, '.', 2) || '_' || l.columna || '_' || l.con || '_fkey', e;
    end loop;
  end loop;
  assert not exists (select from pg_constraint where contype = 'f' and not convalidated
                      and confrelid in ('public.personal'::regclass, 'privado.codigos_acceso'::regclass));
end $$;
rollback;
