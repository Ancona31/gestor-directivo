-- 1333 · Alta de moderador con clave contra repetidos: sirve igual para el jefe titular del anfitrión que para quien solo
-- modera, sin jefatura ni equipo. La misma clave contesta la misma persona. Permisos de siempre. Dos hospitales.
begin;
\ir lib/acceso_dos_hospitales.sql
select pg_temp.telefono_de_residente();
create function pg_temp.alta(nombre text, clave uuid default null) returns uuid
language sql as $$ select app.fn_alta_moderador(nombre, clave) $$;
create function pg_temp.cuantas(n text) returns integer language sql as
  $$ select jsonb_array_length(pg_temp.fila('public.personal', format('x.nombre_completo = %L', n))) $$;
grant execute on all functions in schema pg_temp to public;
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values
  (pg_temp.k('ua'), pg_temp.k('sa')), (pg_temp.k('ub'), pg_temp.k('sb'));
-- Mara solo modera, en A.
insert into auth.users (id, is_anonymous) values (pg_temp.k('c-mara'), false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
  values (pg_temp.k('mara'), pg_temp.k('ua'), pg_temp.k('sa'), 'moderador', 'Mara Moderadora', pg_temp.k('c-mara'));
insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id)
  values (pg_temp.k('ua'), pg_temp.k('sa'), pg_temp.k('mara'), pg_temp.k('sa'));
set local role authenticated;

do $$
declare v uuid; w uuid; c constant uuid := gen_random_uuid(); d constant uuid := gen_random_uuid(); quien text; nuevo text;
begin
  foreach quien in array array['ana', 'mara'] loop
    perform pg_temp.soy(quien);
    nuevo := 'Nuevo de ' || quien;
    w := md5(quien)::uuid;
    v := pg_temp.alta(nuevo, w);
    assert pg_temp.alta(nuevo, w) = v and pg_temp.cuantas(nuevo) = 1, 'repetida ' || quien;
    assert jsonb_array_length(pg_temp.fila('public.moderadores_colegiada', format('x.personal_id = %L', v))) = 1, quien;
    assert pg_temp.falla(format('select pg_temp.alta(''Otro Ficticio'', %L)', w)) ->> 'pista' = 'clave_usada', quien;
    assert pg_temp.alta(nuevo, gen_random_uuid()) <> v and pg_temp.cuantas(nuevo) = 2, 'otra clave';
    assert pg_temp.alta(nuevo) <> v and pg_temp.cuantas(nuevo) = 3, 'sin clave, como antes';
  end loop;
  -- La clave es de quien la mandó, y de esa operación.
  assert pg_temp.falla(format('select pg_temp.alta(''Nuevo de ana'', %L)', md5('ana')::uuid)) ->> 'pista' = 'clave_usada';
  perform pg_temp.soy('ana');
  perform app.fn_alta_residente('Residente Ficticio', 'R1', pg_temp.k('g-aA'), p_clave => c);
  assert pg_temp.falla(format('select pg_temp.alta(''Residente Ficticio'', %L)', c)) ->> 'pista' = 'clave_usada', 'de otra alta';
  -- Un alta rechazada suelta su clave.
  assert pg_temp.falla(format('select pg_temp.alta(''Mo'', %L)', d)) ->> 'codigo' = '22023';
  assert pg_temp.alta('Moderador Ficticio', d) is not null, 'la clave quedó libre';
  -- La vecina con la misma clave: otra persona, en su hospital.
  perform pg_temp.soy('vera');
  v := pg_temp.alta('Moderador Ficticio', d);
  assert pg_temp.fila('public.personal', format('x.id = %L', v)) #>> '{0,servicio_id}' = pg_temp.k('sb')::text
     and pg_temp.cuantas('Moderador Ficticio') = 2, 'vecina';
  -- Quien no modera: el suplente de jefatura, la médica, el residente y sin sesión.
  foreach quien in array array['beto', 'caro', 'res', null] loop
    perform pg_temp.soy(quien);
    assert pg_temp.falla(format('select pg_temp.alta(''Nuevo de ana'', %L)', md5('ana')::uuid)) ->> 'codigo' = '42501', quien;
  end loop;
end $$;
reset role;
do $$
declare f constant text := 'app.fn_alta_moderador(text, uuid)';
begin
  assert to_regprocedure('app.fn_alta_moderador(text)') is null, 'una sola versión';
  assert has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute')
     and not has_function_privilege('service_role', f, 'execute');
end $$;
rollback;
