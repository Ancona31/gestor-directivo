-- 1337 · Dar de baja y reactivar en un solo paso: el lugar del rol va y vuelve, si está ocupado entra al final, lo que ya
-- está así no se escribe, un error no deja nada a medias y repetir con la misma clave contesta lo mismo. Titular y
-- suplente vigente; a un jefe, solo un titular, y el servicio no se queda sin jefe. Ni la vecina ni otro
-- servicio del mismo hospital ven ni tocan.
begin;
\ir lib/acceso_dos_hospitales.sql
\ir lib/acceso_otro_servicio.sql
create function pg_temp.baja(p text, clave uuid default null) returns jsonb language sql as
  $$ select app.fn_baja_persona(pg_temp.k(p), clave) - 'cambio' $$;
create function pg_temp.vuelve(p text, lugar integer default null, clave uuid default null) returns jsonb language sql as
  $$ select app.fn_reactivar_persona(pg_temp.k(p), lugar::smallint, clave) - 'cambio' $$;
create function pg_temp.activo(p text) returns boolean language sql as
  $$ select (pg_temp.fila('public.personal', format('x.id = %L', pg_temp.k(p))) -> 0 ->> 'activo')::boolean $$;
create function pg_temp.version(p text) returns integer language sql as
  $$ select (pg_temp.fila('public.personal', format('x.id = %L', pg_temp.k(p))) -> 0 ->> 'version')::integer $$;
create function pg_temp.lugar(p text) returns integer language sql as
  $$ select (pg_temp.fila('public.medicos_base', format('x.personal_id = %L', pg_temp.k(p))) -> 0 ->> 'orden_rol')::integer $$;
insert into auth.users (id, is_anonymous) values (pg_temp.k('c-luz'), false), (pg_temp.k('c-dora'), false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.k('luz'), pg_temp.k('ua'), pg_temp.k('sa'), 'jefe', 'Luz Ficticia', pg_temp.k('c-luz')),
  (pg_temp.k('dora'), pg_temp.k('ua'), pg_temp.k('sa'), 'medico_base', 'Dora Ficticia', pg_temp.k('c-dora'));
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values (pg_temp.k('dora'), pg_temp.k('ua'), pg_temp.k('sa'), '13370900');
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta)
  values (pg_temp.k('ua'), pg_temp.k('sa'), pg_temp.k('dora'), current_date - 20, current_date - 10);
select pg_temp.telefono_de_residente();
grant execute on all functions in schema pg_temp to public;
set local role authenticated;

do $$
declare v jsonb; c uuid; p boolean; n integer;
begin
  foreach p in array array[false, true] loop
    perform pg_temp.proteger(p);
    perform pg_temp.soy('ana');
    perform app.fn_ordenar_rol(array[pg_temp.k('beto'), pg_temp.k('caro'), pg_temp.k('dora')]);
    -- La baja contesta el lugar; reactivar con él lo regresa. Reactivar sin lugar lo deja fuera del rol.
    perform pg_temp.soy('beto');
    v := pg_temp.baja('caro');
    assert v = '{"igual": false, "lugar": 2}' and not pg_temp.activo('caro') and pg_temp.lugar('caro') is null, v::text;
    v := pg_temp.vuelve('caro', 2);
    assert v = '{"igual": false, "lugar": 2}' and pg_temp.activo('caro') and pg_temp.lugar('caro') = 2, v::text;
    perform pg_temp.baja('caro');
    v := pg_temp.vuelve('caro');
    assert v -> 'lugar' = 'null' and pg_temp.lugar('caro') is null, v::text;
    -- Otra persona cambió el nombre mientras: la baja se hace y el nombre se queda.
    perform pg_temp.soy('ana');
    perform app.fn_editar_persona(pg_temp.k('caro'), 'nombre_completo', 'Caro ' || case when p then 'Dos' else 'Uno' end);
    perform pg_temp.soy('beto');
    perform pg_temp.baja('caro');
    assert not pg_temp.activo('caro');
    -- Otra persona ya la dio de baja, o ya la reactivó: «igual», sin escribir ni mover el rol.
    n := pg_temp.version('caro');
    assert pg_temp.baja('caro') = '{"igual": true, "lugar": null}' and pg_temp.version('caro') = n;
    perform pg_temp.vuelve('caro', 2);
    n := pg_temp.version('caro');
    assert pg_temp.vuelve('caro', 1) = '{"igual": true, "lugar": null}' and pg_temp.version('caro') = n
       and pg_temp.lugar('caro') = 2 and pg_temp.lugar('beto') = 1, 'nadie pierde su lugar';
    -- El lugar ya es de otra persona: entra al final.
    perform pg_temp.baja('caro');
    perform app.fn_ordenar_rol(array[pg_temp.k('beto'), pg_temp.k('dora')]);
    v := pg_temp.vuelve('caro', 2);
    assert v -> 'lugar' = '3' and pg_temp.lugar('caro') = 3 and pg_temp.lugar('dora') = 2, v::text;
    -- Un lugar que no puede ser: falla todo y la persona sigue de baja.
    perform pg_temp.baja('caro');
    assert pg_temp.falla($q$select pg_temp.vuelve('caro', 0)$q$) ->> 'codigo' = '23514' and not pg_temp.activo('caro'), 'todo o nada';
    perform pg_temp.vuelve('caro', 3);
    -- «Deshacer» una baja: regresa si es el último cambio, aunque otra persona cambiara el nombre.
    v := app.fn_baja_persona(pg_temp.k('caro'));
    perform app.fn_editar_persona(pg_temp.k('caro'), 'nombre_completo', 'Caro ' || case when p then 'Cuatro' else 'Tres' end);
    assert app.fn_reactivar_persona(pg_temp.k('caro'), 3::smallint, null, (v ->> 'cambio')::bigint) ->> 'lugar' = '3';
    -- Si otra persona la reactivó y la volvió a dar de baja, esa baja se queda.
    v := app.fn_baja_persona(pg_temp.k('caro'));
    perform pg_temp.soy('ana');
    perform pg_temp.vuelve('caro', 3);
    perform pg_temp.baja('caro');
    perform pg_temp.soy('beto');
    assert pg_temp.falla(format('select app.fn_reactivar_persona(pg_temp.k(''caro''), 3::smallint, null, %s)', v ->> 'cambio'))
           ->> 'codigo' = 'PT409' and not pg_temp.activo('caro'), 'la última decisión se queda';
    -- Y al revés: deshacer una reactivación vieja no la da de baja.
    v := app.fn_reactivar_persona(pg_temp.k('caro'), 3::smallint);
    perform pg_temp.baja('caro');
    perform pg_temp.vuelve('caro', 3);
    assert pg_temp.falla(format('select app.fn_baja_persona(pg_temp.k(''caro''), null, %s)', v ->> 'cambio'))
           ->> 'codigo' = 'PT409' and pg_temp.activo('caro');
    -- Un residente no tiene lugar.
    assert pg_temp.baja('res-a2') = '{"igual": false, "lugar": null}';
    assert pg_temp.vuelve('res-a2', 1) = '{"igual": false, "lugar": null}' and pg_temp.lugar('beto') = 1;
    -- La clave: repetir contesta lo mismo; si otra persona hizo lo contrario después, choca (1385) y no lo deshace.
    c := gen_random_uuid();
    v := pg_temp.baja('caro', c);
    assert pg_temp.baja('caro', c) = v and v -> 'lugar' = '3', 'repetir la baja';
    perform pg_temp.vuelve('caro', 3);
    assert pg_temp.falla(format('select pg_temp.baja(%L, %L)', 'caro', c)) ->> 'pista' = 'conflicto_version' and pg_temp.activo('caro');
    perform pg_temp.baja('caro');
    c := gen_random_uuid();
    v := pg_temp.vuelve('caro', 3, c);
    assert pg_temp.vuelve('caro', 3, c) = v, 'repetir reactivar';
    perform pg_temp.baja('caro');
    assert pg_temp.falla(format('select pg_temp.vuelve(%L, 3, %L)', 'caro', c)) ->> 'pista' = 'conflicto_version' and not pg_temp.activo('caro');
    assert pg_temp.falla(format('select pg_temp.vuelve(%L, 2, %L)', 'caro', c)) ->> 'pista' = 'clave_usada';
    perform pg_temp.vuelve('caro', 3);
  end loop;
end $$;

-- Quién puede.
do $$
declare quien text; persona text; f jsonb; v integer := pg_temp.version('res-a1');
begin
  -- Suplente: a ningún jefe.
  perform pg_temp.soy('beto');
  assert pg_temp.falla($q$select pg_temp.baja('luz')$q$) ->> 'pista' = 'solo_titular';
  assert pg_temp.falla($q$select pg_temp.vuelve('luz')$q$) ->> 'codigo' = '42501';
  -- Médica sin suplencia, suplencia vencida, residente y sin sesión: nada.
  foreach quien in array array['caro', 'dora', 'res', null] loop
    perform pg_temp.soy(quien);
    foreach persona in array array['res-a1', 'caro', 'luz'] loop
      assert pg_temp.falla(format('select pg_temp.baja(%L)', persona)) ->> 'codigo' = '42501', coalesce(quien, 'sin sesión');
      assert pg_temp.falla(format('select pg_temp.vuelve(%L)', persona)) ->> 'codigo' = '42501', coalesce(quien, 'sin sesión');
    end loop;
  end loop;
  -- La vecina.
  perform pg_temp.soy('vera');
  foreach persona in array array['res-a1', 'luz', 'nadie'] loop
    f := pg_temp.falla(format('select pg_temp.baja(%L)', persona));
    assert f ->> 'codigo' = 'P0002' and f -> 'detalle' = 'null', f::text;
    assert pg_temp.falla(format('select pg_temp.vuelve(%L)', persona)) ->> 'codigo' = 'P0002';
  end loop;
  -- Otro servicio del mismo hospital: tampoco, de ida ni de vuelta; lo suyo, sí.
  perform pg_temp.soy('sara');
  foreach persona in array array['res-a1', 'caro', 'luz'] loop
    f := pg_temp.falla(format('select pg_temp.baja(%L)', persona));
    assert f ->> 'codigo' = 'P0002' and f -> 'detalle' = 'null', f::text;
    assert pg_temp.falla(format('select pg_temp.vuelve(%L)', persona)) ->> 'codigo' = 'P0002', persona;
  end loop;
  assert pg_temp.baja('med-o') -> 'igual' = 'false';
  foreach quien in array array['ana', 'beto'] loop
    perform pg_temp.soy(quien);
    foreach persona in array array['res-o1', 'sara'] loop
      assert pg_temp.falla(format('select pg_temp.baja(%L)', persona)) ->> 'codigo' = 'P0002', quien || ' a ' || persona;
    end loop;
    assert pg_temp.falla($q$select pg_temp.vuelve('med-o')$q$) ->> 'codigo' = 'P0002', quien;
  end loop;
  assert pg_temp.activo('res-o1') and pg_temp.activo('sara') and not pg_temp.activo('med-o');
  assert pg_temp.version('res-a1') = v and pg_temp.activo('luz');
  -- Titular: a otra titular, a sí misma mientras quede otra, y nunca a la última.
  perform pg_temp.soy('ana');
  assert pg_temp.falla($q$select pg_temp.baja('res-b1')$q$) ->> 'codigo' = 'P0002', 'ni a la vecina';
  assert pg_temp.baja('luz') -> 'igual' = 'false';
  -- La baja cierra la sesión del teléfono de esa persona.
  assert pg_temp.fila('public.sesiones_dispositivo', format('x.id = %L', pg_temp.k('c-res'))) #> '{0,revocada_en}' = 'null';
  assert pg_temp.baja('res-a1') -> 'igual' = 'false';
  assert pg_temp.fila('public.sesiones_dispositivo', format('x.id = %L', pg_temp.k('c-res'))) #> '{0,revocada_en}' <> 'null';
  assert pg_temp.falla($q$select pg_temp.baja('ana')$q$) ->> 'codigo' = 'P0001' and pg_temp.activo('ana'), 'queda sin jefe';
  perform pg_temp.vuelve('luz');
  assert pg_temp.baja('ana', gen_random_uuid()) -> 'igual' = 'false' and not pg_temp.activo('ana'), 'se retira';
  assert pg_temp.falla($q$select pg_temp.vuelve('ana')$q$) ->> 'codigo' = '42501', 'ya no es jefa';
  assert not has_function_privilege('anon', 'app.fn_baja_persona(uuid, uuid, bigint)', 'execute')
     and not has_function_privilege('service_role', 'app.fn_baja_persona(uuid, uuid, bigint)', 'execute')
     and not has_function_privilege('anon', 'app.fn_reactivar_persona(uuid, smallint, uuid, bigint)', 'execute')
     and not has_function_privilege('service_role', 'app.fn_reactivar_persona(uuid, smallint, uuid, bigint)', 'execute');
end $$;
rollback;
