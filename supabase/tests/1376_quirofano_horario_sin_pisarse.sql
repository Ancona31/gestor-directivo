-- 1376 · Horario, reglas y nombre de la sala sin pisarse, con dos hospitales (lib/quirofano_dos_personas.sql). La vecina
-- no encuentra la sala de A, no toca su horario y, en lo suyo, con el interruptor apagado, queda el último, como antes.
begin;
\ir lib/quirofano_dos_personas.sql

-- Los seis turnos de fábrica con cambios: pg_temp.horario('entre_semana:matutino:primera=08:30', …).
create function pg_temp.horario(variadic cambios text[]) returns jsonb language sql security definer as $$
  select jsonb_agg(jsonb_build_object('jornada', j, 'turno', f.turno)
           || app.mesa_horario_json(f.papel_inicio, f.papel_fin, f.primera, f.fin_aprovechable, f.segundo_no_antes)
           || coalesce((select jsonb_object_agg(split_part(split_part(c, '=', 1), ':', 3), split_part(c, '=', 2)) from unnest(cambios) c
                         where c like j || ':' || f.turno || ':%'), '{}'))
    from unnest(enum_range(null::public.jornada_quirofano)) j cross join app.mesa_horarios_de_fabrica() f $$;
create function pg_temp.hora(u text, p_sala uuid, d text) returns text language sql security definer as
  $$ select app.mesa_horario_vigente(pg_temp.k(u), p_sala) ->> d $$;
create function pg_temp.guarda(p_sala uuid, h jsonb, visto jsonb, clave uuid default null) returns text language sql as
  $$ select format('select app.fn_mesa_guardar_horario(%L, %L, null, %L, %L)', p_sala, h, visto, clave) $$;
create function pg_temp.reglas(u text) returns text language sql security definer as $$
  select concat_ws('|', espacios_por_turno, extra_si_sobran_min, tiempo_sala_min) from public.quirofano_unidad where unidad_id = pg_temp.k(u) $$;
create function pg_temp.sala(n text) returns text language sql security definer as $$ select nombre from public.salas where id = pg_temp.t(n) $$;
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
-- 1. Horario del hospital, desde la primera vez.
do $$
declare
  mat constant text := 'entre_semana:matutino:primera';
  ves constant text := 'entre_semana:vespertino:primera';
  r jsonb;
begin
  perform pg_temp.soy('ana');
  assert app.mesa_configuracion() ->> 'zona' is not null;
  execute pg_temp.guarda(null, pg_temp.horario(mat || '=08:30'), jsonb_build_object(mat, '08:00'), pg_temp.k('h1'));
  perform pg_temp.soy('beto');
  execute pg_temp.guarda(null, pg_temp.horario(ves || '=15:30'), jsonb_build_object(ves, '15:00'));
  assert pg_temp.hora('ua', null, mat) = '08:30' and pg_temp.hora('ua', null, ves) = '15:30', 'dos turnos distintos se guardan los dos';
  -- Otro dato del mismo turno, también.
  execute pg_temp.guarda(null, pg_temp.horario('entre_semana:matutino:fin=13:00'), '{"entre_semana:matutino:fin": "13:30"}');
  assert pg_temp.hora('ua', null, mat) = '08:30' and pg_temp.hora('ua', null, 'entre_semana:matutino:fin') = '13:00';
  -- La misma hora choca y dice de quién es.
  assert pg_temp.choque(pg_temp.guarda(null, pg_temp.horario(mat || '=09:00'), jsonb_build_object(mat, '08:00'))) = mat || '|08:30|Ana',
    pg_temp.choque(pg_temp.guarda(null, pg_temp.horario(mat || '=09:00'), jsonb_build_object(mat, '08:00')));
  -- La que ya está igual no se escribe otra vez.
  execute pg_temp.guarda(null, pg_temp.horario(mat || '=08:30'), jsonb_build_object(mat, '08:00')) into r;
  assert r = '{"guardados": 0, "recalculados": 0}', r::text;
  -- «Poner lo mío»; y la clave de Ana, repetida, se lo dice y no lo pisa (1380).
  execute pg_temp.guarda(null, pg_temp.horario(mat || '=09:00'), jsonb_build_object(mat, '08:30'));
  perform pg_temp.soy('ana');
  assert pg_temp.choque(pg_temp.guarda(null, pg_temp.horario(mat || '=08:30'), jsonb_build_object(mat, '08:00'), pg_temp.k('h1'))) = mat || '|09:00|Beto';
  assert pg_temp.hora('ua', null, mat) = '09:00', pg_temp.hora('ua', null, mat);
  -- Lo que quedaría sin sentido entre los dos se rechaza completo.
  assert pg_temp.falla(pg_temp.guarda(null, pg_temp.horario('entre_semana:matutino:segundo=08:30'), '{"entre_semana:matutino:segundo": "10:00"}'))
         ->> 'pista' = 'horario';
  assert pg_temp.falla(pg_temp.guarda(null, pg_temp.horario(''), '{"primera": "08:00"}')) ->> 'pista' = 'visto';
  -- Sin lo visto, la versión se revisa como antes y queda el último.
  assert pg_temp.falla(format('select app.fn_mesa_guardar_horario(null, %L, 99)', pg_temp.horario(''))) ->> 'pista' = 'conflicto_version';
  perform app.fn_mesa_guardar_horario(null, pg_temp.horario(''));
  assert pg_temp.hora('ua', null, mat) = '08:00';
end $$;

-- 2. Horario propio de una sala.
do $$
declare
  s constant uuid := pg_temp.t('sala-a');
  mat constant text := 'entre_semana:matutino:primera';
  ves constant text := 'entre_semana:vespertino:primera';
  completo jsonb;
begin
  -- Los dos lo estrenan: se queda lo de los dos.
  perform pg_temp.soy('ana');
  execute pg_temp.guarda(s, pg_temp.horario(mat || '=08:30'), jsonb_build_object('propio', false, mat, '08:00'));
  perform pg_temp.soy('beto');
  execute pg_temp.guarda(s, pg_temp.horario(ves || '=15:30'), jsonb_build_object('propio', false, ves, '15:00'));
  assert pg_temp.hora('ua', s, mat) || pg_temp.hora('ua', s, ves) || pg_temp.hora('ua', null, mat) = '08:3015:3008:00';
  -- Volver al del hospital sin haber visto lo de Beto: se le dice.
  perform pg_temp.soy('ana');
  completo := (select jsonb_object_agg(k, pg_temp.hora('ua', s, k)) from jsonb_object_keys(
    (select jsonb_object_agg((x ->> 'jornada') || ':' || (x ->> 'turno') || ':' || d, 1) from jsonb_array_elements(pg_temp.horario('')) x
      cross join unnest('{papelInicio,papelFin,primera,fin,segundo}'::text[]) d)) k);
  assert pg_temp.falla(pg_temp.guarda(s, null, jsonb_build_object('horario', completo || jsonb_build_object(ves, '15:00'))))
         #>> '{detalle,datos,0,por,nombre}' = 'Beto';
  execute pg_temp.guarda(s, null, jsonb_build_object('horario', completo));
  assert pg_temp.hora('ua', s, ves) = '15:00', 'ya va con el hospital';
  -- Beto seguía editando el propio: se le dice que ya no lo hay; quitarlo otra vez no hace nada.
  perform pg_temp.soy('beto');
  assert pg_temp.choque(pg_temp.guarda(s, pg_temp.horario(mat || '=09:00'), jsonb_build_object('propio', true, mat, '08:30'))) = 'propio|false|Ana';
  assert pg_temp.falla(pg_temp.guarda(s, null, jsonb_build_object('horario', completo))) is null;
  -- Estrenarlo no choca con lo que cambie el hospital: son dos horarios.
  execute pg_temp.guarda(null, pg_temp.horario(mat || '=08:30'), jsonb_build_object(mat, '08:00'));
  execute pg_temp.guarda(s, pg_temp.horario(mat || '=09:00'), jsonb_build_object('propio', false, mat, '08:00'));
  assert pg_temp.hora('ua', s, mat) = '09:00' and pg_temp.hora('ua', null, mat) = '08:30';
end $$;

-- 3. Reglas.
do $$
declare
  q constant text := 'select app.fn_mesa_guardar_reglas(%s::smallint, %s::smallint, null, %s::smallint, %L)';
begin
  perform pg_temp.soy('ana');
  execute format(q, 3, 180, 120, '{"espacios": 2}');
  perform pg_temp.soy('beto');
  execute format(q, 2, 180, 150, '{"tiempo_sala": 120}');
  assert pg_temp.reglas('ua') = '3|180|150', pg_temp.reglas('ua');
  assert pg_temp.choque(format(q, 1, 180, 150, '{"espacios": 2}')) = 'espacios|3|Ana';
  execute format(q, 1, 180, 150, '{"espacios": 3}');
  assert pg_temp.reglas('ua') = '1|180|150', pg_temp.reglas('ua');
  execute format(q, 2, 60, 120, null);
  assert pg_temp.reglas('ua') = '2|60|120', 'sin lo visto, como antes';
end $$;

-- 4. Nombre de la sala y su «Deshacer».
do $$
declare
  q constant text := format('select app.fn_sala_renombrar(%L, %%L, %%L, %%L)', pg_temp.t('sala-a'));
  r jsonb;
begin
  perform pg_temp.soy('ana');
  execute format(q, 'Sala de Ana', '{"nombre": "Colegiada"}', pg_temp.k('s1')) into r;
  assert r = '{"antes": "Colegiada", "cambio": true}', r::text;
  perform pg_temp.soy('beto');
  assert pg_temp.choque(format(q, 'Sala de Beto', '{"nombre": "Colegiada"}', null)) = 'nombre|Sala de Ana|Ana';
  assert pg_temp.choque(format('select app.fn_guardar_sala(%L, ''{"nombre": "Sala de Beto"}'', null, ''{"nombre": "Colegiada"}'')',
           pg_temp.t('sala-a'))) = 'nombre|Sala de Ana|Ana';
  -- Los dos ponen lo mismo: al segundo se le dice que no cambió nada (no hay qué deshacer).
  execute format(q, 'Sala de Ana', '{"nombre": "Colegiada"}', null) into r;
  assert not (r ->> 'cambio')::boolean, r::text;
  execute format(q, 'Sala de Beto', '{"nombre": "Sala de Ana"}', null);
  -- Ana deshace lo suyo: Beto ya la cambió. Y su clave, repetida, dice lo mismo.
  perform pg_temp.soy('ana');
  assert pg_temp.choque(format(q, 'Colegiada', '{"nombre": "Sala de Ana"}', null)) = 'nombre|Sala de Beto|Beto';
  assert pg_temp.choque(format(q, 'Sala de Ana', '{"nombre": "Colegiada"}', pg_temp.k('s1'))) = 'nombre|Sala de Beto|Beto' and pg_temp.sala('sala-a') = 'Sala de Beto', pg_temp.sala('sala-a');
  -- Repetir una sala nueva por mala señal no la duplica.
  assert app.fn_guardar_sala(null, '{}', null, null, pg_temp.k('nueva')) = app.fn_guardar_sala(null, '{}', null, null, pg_temp.k('nueva'));
end $$;

-- 5. La vecina.
do $$
declare
  mat constant text := 'entre_semana:matutino:primera';
begin
  perform pg_temp.soy('carla');
  assert pg_temp.no_la_ve(pg_temp.guarda(pg_temp.t('sala-a'), pg_temp.horario(''), '{"propio": true}'));
  assert pg_temp.no_la_ve(format('select app.fn_sala_renombrar(%L, ''De Carla'', ''{"nombre": "x"}'')', pg_temp.t('sala-a')));
  assert pg_temp.no_la_ve(format('select app.fn_guardar_sala(%L, ''{"nombre": "De Carla"}'', null, ''{"nombre": "x"}'')', pg_temp.t('sala-a')));
  -- En lo suyo, apagado: manda la lista entera y queda el último.
  execute pg_temp.guarda(null, pg_temp.horario(mat || '=08:30'), jsonb_build_object(mat, '08:00'));
  execute pg_temp.guarda(null, pg_temp.horario('entre_semana:vespertino:primera=15:30'), '{"entre_semana:vespertino:primera": "15:00"}');
  assert pg_temp.hora('ub', null, mat) = '08:00', 'apagado, como antes';
  perform app.fn_mesa_guardar_reglas(4::smallint, 30::smallint, null, 60::smallint, '{"espacios": 1}');
  perform app.fn_sala_renombrar(pg_temp.t('sala-b'), 'De Carla', '{"nombre": "x"}');
  assert pg_temp.reglas('ub') = '4|30|60' and pg_temp.sala('sala-b') = 'De Carla';
  assert pg_temp.reglas('ua') = '2|60|120' and pg_temp.hora('ua', null, mat) = '08:30' and pg_temp.sala('sala-a') = 'Sala de Beto';
end $$;
-- Dora modera A con su cuenta, sin ser jefa ni suplente. Apagado, lo suyo se guarda como antes; encendido, se le compara
-- igual que a la jefatura y se sabe que fue ella (1339). Lo de la jefatura se le niega con su motivo de siempre.
reset role;
insert into auth.users (id, is_anonymous) values (pg_temp.k('dora'), false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
  values (pg_temp.k('p-dora'), pg_temp.k('ua'), pg_temp.k('sa'), 'medico_base', 'Dora', pg_temp.k('dora'));
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  values (pg_temp.k('p-dora'), pg_temp.k('ua'), pg_temp.k('sa'), '814600009');
select pg_temp.soy('ana');
select app.fn_nombrar_moderador(pg_temp.k('p-dora'), pg_temp.k('sa'));
create function pg_temp.solo_jefatura(q text) returns boolean language plpgsql as $$
begin
  execute q;
  return false;
exception when insufficient_privilege then
  return sqlerrm like 'Solo %';
end $$;
create function pg_temp.guarda_dora() returns void language plpgsql as $$
begin
  perform pg_temp.soy('dora');
  execute pg_temp.guarda(null, pg_temp.horario('entre_semana:matutino:primera=09:10'), '{"entre_semana:matutino:primera": "x"}', pg_temp.k('dora-h'));
  execute pg_temp.guarda(pg_temp.t('sala-a'), pg_temp.horario('acumulada:matutino:primera=09:10'), '{"propio": false}');
  perform app.fn_mesa_guardar_reglas(3::smallint, 90::smallint, null, 60::smallint, '{"espacios": 1}');
  assert pg_temp.hora('ua', null, 'entre_semana:matutino:primera') = '09:10' and pg_temp.reglas('ua') = '3|90|60'
     and pg_temp.hora('ua', pg_temp.t('sala-a'), 'acumulada:matutino:primera') = '09:10', pg_temp.reglas('ua');
  -- Volver la sala al del hospital, también.
  execute pg_temp.guarda(pg_temp.t('sala-a'), null, '{"horario": {}}');
  assert pg_temp.hora('ua', pg_temp.t('sala-a'), 'acumulada:matutino:primera') = '08:00';
end $$;
create function pg_temp.no_puede_dora() returns void language plpgsql as $$
begin
  perform pg_temp.soy('dora');
  assert pg_temp.solo_jefatura(format('select app.fn_sala_renombrar(%L, ''De Dora'', ''{"nombre": "x"}'', %L)', pg_temp.t('sala-a'), pg_temp.k('dora-n')));
  assert pg_temp.solo_jefatura(format('select app.fn_guardar_sala(null, ''{}'', null, ''{"nombre": "x"}'', %L)', pg_temp.k('dora-g')));
end $$;
grant execute on function pg_temp.guarda_dora(), pg_temp.no_puede_dora(), pg_temp.solo_jefatura(text) to public;
select app.proteger_guardados(pg_temp.k('sa'), 'quirofano', false);
set local role authenticated;
select pg_temp.guarda_dora(), pg_temp.no_puede_dora();
reset role;
select app.proteger_guardados(pg_temp.k('sa'), 'quirofano', true);
set local role authenticated;
do $$
declare
  s constant uuid := pg_temp.t('sala-a');
  mat constant text := 'entre_semana:matutino:primera';
  ves constant text := 'entre_semana:vespertino:primera';
begin
  perform pg_temp.no_puede_dora();
  perform pg_temp.soy('ana');
  execute pg_temp.guarda(null, pg_temp.horario(mat || '=08:30'), jsonb_build_object(mat, '09:10'));
  perform app.fn_mesa_guardar_reglas(4::smallint, 90::smallint, null, 60::smallint, '{"espacios": 3}');
  -- La misma hora y la misma regla chocan; lo demás que cambió se guarda y lo de Ana sigue.
  perform pg_temp.soy('dora');
  assert pg_temp.choque(pg_temp.guarda(null, pg_temp.horario(mat || '=09:00', ves || '=15:30'), jsonb_build_object(mat, '09:10', ves, '15:00')))
         = mat || '|08:30|Ana';
  execute pg_temp.guarda(null, pg_temp.horario(mat || '=08:30', ves || '=15:30'), jsonb_build_object(ves, '15:00'));
  assert pg_temp.hora('ua', null, mat) = '08:30' and pg_temp.hora('ua', null, ves) = '15:30', pg_temp.hora('ua', null, ves);
  assert pg_temp.choque('select app.fn_mesa_guardar_reglas(5::smallint, 90::smallint, null, 60::smallint, ''{"espacios": 3}'')') = 'espacios|4|Ana';
  perform app.fn_mesa_guardar_reglas(3::smallint, 90::smallint, null, 75::smallint, '{"tiempo_sala": 60}');
  assert pg_temp.reglas('ua') = '4|90|75', pg_temp.reglas('ua');
  -- Pone lo suyo tras verlo; a Ana se le dice que fue ella, y su clave repetida choca con lo de Ana.
  execute pg_temp.guarda(null, pg_temp.horario(mat || '=09:00'), jsonb_build_object(mat, '08:30'), pg_temp.k('dora-h2'));
  perform pg_temp.soy('ana');
  assert pg_temp.choque(pg_temp.guarda(null, pg_temp.horario(mat || '=08:20'), jsonb_build_object(mat, '08:30'))) = mat || '|09:00|Dora';
  execute pg_temp.guarda(null, pg_temp.horario(mat || '=08:20'), jsonb_build_object(mat, '09:00'));
  perform pg_temp.soy('dora');
  assert pg_temp.choque(pg_temp.guarda(null, pg_temp.horario(mat || '=09:00'), jsonb_build_object(mat, '08:30'), pg_temp.k('dora-h2'))) = mat || '|08:20|Ana';
  assert pg_temp.hora('ua', null, mat) = '08:20', pg_temp.hora('ua', null, mat);
  -- El horario propio que no ha visto no se quita; la sala de otro hospital no la encuentra.
  perform pg_temp.soy('ana');
  execute pg_temp.guarda(s, pg_temp.horario('acumulada:matutino:primera=08:40'), '{"propio": false, "acumulada:matutino:primera": "08:00"}');
  perform pg_temp.soy('dora');
  assert pg_temp.choque(pg_temp.guarda(s, null, '{"horario": {}}')) like 'horario|%|Ana';
  assert pg_temp.no_la_ve(pg_temp.guarda(pg_temp.t('sala-b'), null, '{"horario": {}}'));
end $$;
reset role;

rollback;
