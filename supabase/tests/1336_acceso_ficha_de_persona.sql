-- 1336 · Un dato de la ficha con la regla común. Encendida: choca solo el mismo dato, con quién y cuándo; lo que otra
-- persona cambió en otro dato no estorba; «Deshacer» respeta lo de otra persona y la clave no guarda dos veces. Apagada:
-- tampoco se pisa el mismo dato ni se rechaza por otro. Titular y suplente vigente, sí; los datos de un jefe, solo el
-- titular; nadie más, y ni la vecina ni otro servicio del mismo hospital ven ni tocan.
begin;
\ir lib/acceso_dos_hospitales.sql
\ir lib/acceso_otro_servicio.sql
create function pg_temp.pon(p text, campo text, valor text, visto text default '-', clave uuid default null) returns jsonb
language sql as $$ select app.fn_editar_persona(pg_temp.k(p), campo, valor,
  case when visto is distinct from '-' then jsonb_build_object(campo, visto) end, clave) $$;
create function pg_temp.no(p text, campo text, valor text, visto text default '-') returns jsonb
language sql as $$ select pg_temp.falla(format('select pg_temp.pon(%L, %L, %L, %L)', p, campo, valor, visto)) $$;
create function pg_temp.esta(p text) returns jsonb language sql as $$
  select (pg_temp.fila('public.personal', format('x.id = %L', pg_temp.k(p))) -> 0)
      || coalesce(pg_temp.fila('public.medicos_base', format('x.personal_id = %L', pg_temp.k(p))) -> 0, '{}')
      || coalesce(pg_temp.fila('public.residentes', format('x.personal_id = %L', pg_temp.k(p))) -> 0, '{}') $$;
-- Quien tiene la fecha de la suplencia vencida.
insert into auth.users (id, is_anonymous) values (pg_temp.k('c-dora'), false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
  values (pg_temp.k('dora'), pg_temp.k('ua'), pg_temp.k('sa'), 'medico_base', 'Dora Ficticia', pg_temp.k('c-dora'));
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values (pg_temp.k('dora'), pg_temp.k('ua'), pg_temp.k('sa'), '13360900');
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta)
  values (pg_temp.k('ua'), pg_temp.k('sa'), pg_temp.k('dora'), current_date - 20, current_date - 10);
grant execute on all functions in schema pg_temp to public;
select pg_temp.telefono_de_residente();
set local role authenticated;

-- Con el módulo apagado y encendido, lo que es igual en los dos.
do $$
declare v jsonb; f jsonb; c uuid; p boolean; n integer; x integer := 0;
begin
  foreach p in array array[false, true] loop
    x := x + 1;
    perform pg_temp.proteger(p);
    perform pg_temp.soy('ana');
    -- Cada dato, sin y con lo visto; se guarda limpio.
    perform pg_temp.pon('caro', 'nombre_completo', '  Caro   Ficticia  ');
    perform pg_temp.pon('caro', 'matricula', '9913 340' || x);
    perform pg_temp.pon('caro', 'turno', 'matutino');
    perform pg_temp.pon('caro', 'telegram_usuario', '@caro_ficticia');
    v := pg_temp.esta('caro');
    assert v ->> 'nombre_completo' = 'Caro Ficticia' and v ->> 'matricula' = '9913340' || x and v ->> 'turno' = 'matutino'
       and v ->> 'telegram_usuario' = '@caro_ficticia', v::text;
    perform pg_temp.pon('res-a1', 'grado', 'R1');
    perform pg_temp.pon('res-a1', 'matricula', null);

    -- Dos personas, datos distintos de la misma fila: los dos se guardan.
    perform pg_temp.pon('caro', 'telegram_usuario', '@otra', '@caro_ficticia');
    perform pg_temp.soy('beto');
    v := pg_temp.pon('caro', 'nombre_completo', 'Caro Corregida', 'Caro Ficticia');
    assert v = '{"igual": false}', v::text;
    perform pg_temp.pon('caro', 'turno', 'vespertino', 'matutino');
    perform pg_temp.soy('ana');
    perform pg_temp.pon('caro', 'matricula', '9913341' || x, '9913340' || x);
    v := pg_temp.esta('caro');
    assert v ->> 'nombre_completo' = 'Caro Corregida' and v ->> 'telegram_usuario' = '@otra' and v ->> 'turno' = 'vespertino'
       and v ->> 'matricula' = '9913341' || x, v::text;

    -- Lo mismo que ya dice: contesta «igual» y no escribe, aunque se viera otra cosa.
    n := (pg_temp.esta('res-a1') ->> 'version')::integer;
    perform pg_temp.pon('res-a1', 'grado', 'R3', 'R1');
    perform pg_temp.soy('beto');
    v := pg_temp.pon('res-a1', 'grado', 'R3', 'R1');
    assert v = '{"igual": true}' and (pg_temp.esta('res-a1') ->> 'version')::integer = n + 1, v::text;

    -- El mismo dato: no se pisa.
    f := pg_temp.no('res-a1', 'grado', 'R2', 'R1');
    assert f ->> 'codigo' = 'PT409' and pg_temp.esta('res-a1') ->> 'grado' = 'R3', f::text;
    assert (f ->> 'pista' = 'dato_cambio') = p, 'el detalle, solo encendida: ' || f::text;

    -- La clave: la misma respuesta; si otra persona lo cambió mientras, choca (1385); con otros datos no sirve.
    c := gen_random_uuid();
    v := pg_temp.pon('res-a2', 'grado', 'R4', 'R1', c);
    assert pg_temp.pon('res-a2', 'grado', 'R4', 'R1', c) = v, 'repetir';
    perform pg_temp.pon('res-a2', 'grado', 'R5', 'R4');
    f := pg_temp.falla(format('select pg_temp.pon(%L, %L, %L, %L, %L)', 'res-a2', 'grado', 'R4', 'R1', c));
    assert f ->> 'pista' = 'dato_cambio' and pg_temp.esta('res-a2') ->> 'grado' = 'R5', f::text;
    f := pg_temp.falla(format('select pg_temp.pon(%L, %L, %L, %L, %L)', 'res-a2', 'grado', 'R6', 'R1', c));
    assert f ->> 'pista' = 'clave_usada', f::text;
    perform pg_temp.pon('res-a2', 'grado', 'R1');

    -- Lo que no se puede guardar, como siempre.
    assert pg_temp.no('beto', 'matricula', '9913341' || x) ->> 'codigo' = '23505', 'repetida entre médicos';
    f := pg_temp.no('res-a1', 'matricula', '9913341' || x);
    assert f ->> 'codigo' = '23505' and f ->> 'mensaje' like '%matricula%', 'repetida con un residente: ' || f::text;
    assert pg_temp.no('beto', 'matricula', ' ') ->> 'codigo' = '22023', 'el médico de base lleva matrícula';
    assert pg_temp.no('beto', 'matricula', '12a4') ->> 'codigo' = '23514';
    assert pg_temp.no('beto', 'nombre_completo', ' x ') ->> 'codigo' = '22023';
    assert pg_temp.no('beto', 'nombre_completo', null) ->> 'codigo' = '22023';
    assert pg_temp.no('beto', 'turno', 'otro') ->> 'codigo' = '22P02';
    assert pg_temp.no('beto', 'telegram_usuario', repeat('x', 65)) ->> 'codigo' = '22023';
    assert pg_temp.no('beto', 'grado', 'R1') ->> 'codigo' = '22023', 'el grado es de residentes';
    assert pg_temp.no('res-a1', 'turno', 'matutino') ->> 'codigo' = '22023', 'el turno es de médicos de base';
    assert pg_temp.no('res-a1', 'grado', 'R9') ->> 'codigo' = '23514';
    assert pg_temp.no('res-a1', 'activo', 'false') ->> 'codigo' = '22023', 'solo los datos de la ficha';
    assert pg_temp.no('res-a1', null, 'x') ->> 'codigo' = '22023';
    f := pg_temp.falla($q$select app.fn_editar_persona(pg_temp.k('res-a1'), 'grado', 'R2', '{"matricula": null}')$q$);
    assert f ->> 'pista' = 'falta_visto', f::text;

    -- Los datos de un jefe: el titular sí; el suplente no.
    assert pg_temp.no('ana', 'nombre_completo', 'Ana Otra') ->> 'pista' = 'solo_titular';
    assert pg_temp.no('ana', 'telegram_usuario', '@otra') ->> 'codigo' = '42501';
    perform pg_temp.soy('ana');
    perform pg_temp.pon('ana', 'nombre_completo', 'Ana Ficticia Uno', 'Ana Ficticia');
    perform pg_temp.pon('ana', 'nombre_completo', 'Ana Ficticia', 'Ana Ficticia Uno');
    assert pg_temp.no('ana', 'turno', 'matutino') ->> 'codigo' = '22023', 'no tiene ese dato';
  end loop;
end $$;

-- Encendida: quién y cuándo, «Poner lo mío» y «Deshacer».
do $$
declare f jsonb; dato jsonb; v jsonb;
begin
  perform pg_temp.soy('ana');
  perform pg_temp.pon('caro', 'nombre_completo', 'Caro de Ana', 'Caro Corregida');
  perform pg_temp.soy('beto');
  -- Otro cambio de la misma fila después no cambia quién puso el nombre.
  perform pg_temp.pon('caro', 'telegram_usuario', '9995550123', '@otra');
  f := pg_temp.no('caro', 'nombre_completo', 'Caro de Beto', 'Caro Corregida');
  dato := f #> '{detalle,datos,0}';
  assert dato ->> 'dato' = 'nombre_completo' and dato ->> 'ahora' = 'Caro de Ana'
     and dato #>> '{por,nombre}' = 'Ana Ficticia' and dato #> '{por,tu}' = 'false' and dato ->> 'en' is not null, f::text;
  -- «Poner lo mío»: lo visto es lo que se acaba de enseñar.
  perform pg_temp.pon('caro', 'nombre_completo', 'Caro de Beto', 'Caro de Ana');
  -- Ana ya no puede deshacer lo suyo; Beto sí.
  perform pg_temp.soy('ana');
  f := pg_temp.no('caro', 'nombre_completo', 'Caro Corregida', 'Caro de Ana');
  assert f ->> 'pista' = 'dato_cambio' and f #>> '{detalle,datos,0,por,nombre}' = 'Beto Ficticio', f::text;
  perform pg_temp.soy('beto');
  perform pg_temp.pon('caro', 'nombre_completo', 'Caro de Ana', 'Caro de Beto');

  -- Matrícula, turno y grado también dicen quién.
  perform pg_temp.soy('ana');
  perform pg_temp.pon('caro', 'matricula', '99133501');
  perform pg_temp.pon('caro', 'turno', 'nocturno');
  perform pg_temp.pon('res-a1', 'grado', 'R4');
  perform pg_temp.pon('res-a1', 'matricula', '99133502', null);
  perform pg_temp.soy('beto');
  for v in select jsonb_build_array(a, b, c, d, e) from (values
      ('caro', 'matricula', '99133509', '99133500', '99133501'), ('caro', 'turno', 'matutino', 'vespertino', 'nocturno'),
      ('res-a1', 'grado', 'R5', 'R3', 'R4'), ('res-a1', 'matricula', '99133508', null, '99133502')) t(a, b, c, d, e) loop
    f := pg_temp.no(v ->> 0, v ->> 1, v ->> 2, v ->> 3);
    assert f #>> '{detalle,datos,0,ahora}' = v ->> 4 and f #>> '{detalle,datos,0,por,nombre}' = 'Ana Ficticia', f::text;
  end loop;

  -- Telegram: tapado en el aviso, con quién y cuándo; el completo, por su lectura de siempre.
  perform pg_temp.soy('ana');
  f := pg_temp.no('caro', 'telegram_usuario', '@de_ana', '@otra');
  dato := f #> '{detalle,datos,0}';
  assert dato ->> 'ahora' = '···· 0123' and f::text not like '%9995550123%'
     and dato #>> '{por,nombre}' = 'Beto Ficticio' and dato ->> 'en' is not null, f::text;
  perform pg_temp.pon('caro', 'telegram_usuario', null, '9995550123');
  f := pg_temp.no('caro', 'telegram_usuario', '@de_ana', '9995550123');
  assert f #> '{detalle,datos,0,ahora}' = 'null' and f #> '{detalle,datos,0,por,tu}' = 'true', f::text;
end $$;

-- Quién puede.
do $$
declare quien text; persona text; antes jsonb := pg_temp.esta('res-a1'); jefa jsonb := pg_temp.esta('ana');
  otro jsonb := pg_temp.esta('res-o1'); f jsonb;
begin
  foreach quien in array array['caro', 'dora', 'res', null] loop
    perform pg_temp.soy(quien);
    foreach persona in array array['res-a1', 'caro', 'ana', 'dora'] loop
      f := pg_temp.no(persona, 'nombre_completo', 'Intento Ficticio');
      assert f ->> 'codigo' = '42501', coalesce(quien, 'sin sesión') || ': ' || f::text;
    end loop;
  end loop;
  perform pg_temp.soy('vera');
  foreach persona in array array['res-a1', 'caro', 'ana', 'nadie'] loop
    f := pg_temp.no(persona, 'nombre_completo', 'Vecino Ficticio', 'x');
    assert f ->> 'codigo' = 'P0002' and f -> 'detalle' = 'null', 'la vecina no toca ni se entera: ' || f::text;
  end loop;
  perform pg_temp.pon('res-b1', 'grado', 'R2', 'R1');
  -- Otro servicio del mismo hospital: tampoco, de ida ni de vuelta; lo suyo, sí.
  perform pg_temp.soy('sara');
  foreach persona in array array['res-a1', 'caro', 'ana'] loop
    f := pg_temp.no(persona, 'nombre_completo', 'De Otro Servicio', 'x');
    assert f ->> 'codigo' = 'P0002' and f -> 'detalle' = 'null', 'otro servicio no toca ni se entera: ' || f::text;
  end loop;
  perform pg_temp.pon('med-o', 'turno', 'matutino', null);
  foreach quien in array array['ana', 'beto'] loop
    perform pg_temp.soy(quien);
    foreach persona in array array['res-o1', 'med-o', 'sara'] loop
      f := pg_temp.no(persona, 'nombre_completo', 'De Otro Servicio', 'x');
      assert f ->> 'codigo' = 'P0002' and f -> 'detalle' = 'null', quien || ' a ' || persona || ': ' || f::text;
    end loop;
  end loop;
  perform pg_temp.soy('ana');
  assert pg_temp.no('res-b1', 'grado', 'R3') ->> 'codigo' = 'P0002' and pg_temp.no('vera', 'nombre_completo', 'Otra Vecina') ->> 'codigo' = 'P0002';
  assert pg_temp.esta('res-a1') = antes and pg_temp.esta('ana') = jefa and pg_temp.esta('res-b1') ->> 'grado' = 'R2'
     and pg_temp.esta('res-o1') = otro and pg_temp.esta('med-o') ->> 'turno' = 'matutino';
  assert not has_function_privilege('anon', 'app.fn_editar_persona(uuid, text, text, jsonb, uuid)', 'execute')
     and not has_function_privilege('service_role', 'app.fn_editar_persona(uuid, text, text, jsonb, uuid)', 'execute')
     and not has_function_privilege('authenticated', 'app.persona_de_la_jefatura(public.personal, uuid)', 'execute');
end $$;
rollback;
