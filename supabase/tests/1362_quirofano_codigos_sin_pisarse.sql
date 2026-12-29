-- 1362 · Código, donadores, anestesiólogo y procedencia sin pisarse, con dos hospitales (lib/quirofano_dos_personas.sql).
-- En cada uno: el mismo dato choca y dice qué hay y quién; «poner lo mío» entra; repetir la clave no guarda otra vez
-- y, si otra persona ya lo cambió, choca (1429);
-- apagado o sin lo visto, como antes; la vecina no lo encuentra y el aviso no le dice nada.
begin;
\ir lib/quirofano_dos_personas.sql

select pg_temp.guardar('cx1', pg_temp.externa('a', 1, null, null)), pg_temp.guardar('cx2', pg_temp.externa('a', 2, null, null)),
       pg_temp.guardar('cx3', pg_temp.externa('a', 3, '47.09', 'Apéndice de Ana')), pg_temp.guardar('cx4', pg_temp.externa('a', 4, '47.09', 'Otra')),
       pg_temp.guardar('cxb', pg_temp.externa('b', 5, null, null));
create function pg_temp.op(n text) returns text language sql security definer as $$
  select concat_ws('|', procedimiento_planeado_cie9, procedimiento_planeado_texto, diagnostico_cie10) from public.cirugias
   where id = pg_temp.t(n) $$;
create function pg_temp.donadores(n text) returns integer language sql security definer as
  $$ select donadores from public.mesa_cirugia_datos where ref_id = pg_temp.t(n) $$;
create function pg_temp.hoja() returns text language sql security definer as $$
  select string_agg(coalesce(x ->> 'anestesiologo', app.mesa_anestesiologo_de(pg_temp.k('ua'), pg_temp.dia('ua'),
           (x ->> 'salaId')::uuid, (x ->> 'turno')::public.turno_quirurgico, (x ->> 'programacionId')::uuid), '-'), ',' order by i)
    from jsonb_array_elements(app.oficial_filas(pg_temp.k('ua'), pg_temp.dia('ua'))) with ordinality z(x, i)
   where x ->> 'salaId' = pg_temp.t('propia-a')::text $$;
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
-- 1. Código en Mi servicio (fn_completar_codigo).
do $$
declare
  q constant text := format('select app.fn_completar_codigo(%L, %%L, %%L, p_visto => %%L, p_clave => %%L)', pg_temp.t('cx1'));
  r jsonb;
begin
  perform pg_temp.soy('ana');
  execute format(q, '47.01', 'Por laparoscopia', '{"operacion": null}', pg_temp.k('c1')) into r;
  assert (r ->> 'cambio')::boolean and pg_temp.op('cx1') = '47.01|Por laparoscopia|S72.0', pg_temp.op('cx1');
  perform pg_temp.soy('beto');
  assert pg_temp.choque(format(q, '47.09', 'Abierta con lavado', '{"operacion": null}', null))
         = 'operacion|{"texto": "Por laparoscopia", "codigo": "47.01"}|Ana', 'ya no se le dice que sí guardó';
  -- El mismo código: nada que decir. Y sin lo visto (pantalla de antes): gana el primero, como antes.
  assert pg_temp.choque(format(q, '47.01', 'Por laparoscopia', '{"operacion": null}', null)) = 'guardó';
  assert pg_temp.choque(format(q, '47.09', 'Abierta con lavado', null, null)) = 'guardó';
  assert pg_temp.op('cx1') = '47.01|Por laparoscopia|S72.0', pg_temp.op('cx1');
  -- «Poner el mío», con lo que se enseñó.
  execute format(q, '47.09', 'Abierta con lavado', '{"operacion": {"codigo": "47.01", "texto": "Por laparoscopia"}}', null);
  assert pg_temp.op('cx1') = '47.09|Abierta con lavado|S72.0', pg_temp.op('cx1');
  -- La clave de Ana, repetida: se le dice lo de Beto y no lo pisa.
  perform pg_temp.soy('ana');
  assert pg_temp.choque(format(q, '47.01', 'Por laparoscopia', '{"operacion": null}', pg_temp.k('c1')))
         = 'operacion|{"texto": "Abierta con lavado", "codigo": "47.09"}|Beto';
  assert pg_temp.op('cx1') = '47.09|Abierta con lavado|S72.0', pg_temp.op('cx1');
  -- La vecina.
  perform pg_temp.soy('carla');
  assert pg_temp.no_la_ve(format(q, '47.01', 'De Carla', '{"operacion": null}', null));
end $$;

-- 2. Código en la mesa (fn_mesa_completar_codigo).
do $$
declare
  q constant text := format('select app.fn_mesa_completar_codigo(''cirugia'', %L, %%L, %%L, p_visto => %%L)', pg_temp.t('cx2'));
begin
  perform pg_temp.soy('ana');
  execute format(q, '47.01', 'De Ana', '{"operacion": null}');
  perform pg_temp.soy('beto');
  assert pg_temp.choque(format(q, '47.09', 'De Beto', '{"operacion": null}')) = 'operacion|{"texto": "De Ana", "codigo": "47.01"}|Ana';
  assert pg_temp.choque(format(q, '47.09', 'De Beto', null)) = 'guardó' and pg_temp.op('cx2') = '47.01|De Ana|S72.0';
  execute format(q, '47.09', 'De Beto', '{"operacion": {"codigo": "47.01", "texto": "De Ana"}}');
  assert pg_temp.op('cx2') = '47.09|De Beto|S72.0', pg_temp.op('cx2');
  perform pg_temp.soy('carla');
  assert pg_temp.no_la_ve(format(q, '47.01', 'De Carla', '{"operacion": null}'));
  -- En B, apagado: gana el primero, sin aviso.
  perform app.fn_mesa_completar_codigo('cirugia', pg_temp.t('cxb'), '47.01', 'Una', p_visto => '{"operacion": null}');
  perform app.fn_mesa_completar_codigo('cirugia', pg_temp.t('cxb'), '47.09', 'Dos', p_visto => '{"operacion": null}');
  assert pg_temp.op('cxb') = '47.01|Una|S72.0', pg_temp.op('cxb');
end $$;

-- La de otro servicio, subida a la vista de quien modera: le pone el código que falta, pero no corrige el que ya tiene.
reset role;
insert into public.servicios (id, unidad_id, nombre, clave) values (pg_temp.k('sc'), pg_temp.k('ua'), 'Cirugía', 'qx-dos-c');
insert into public.configuracion_servicio (servicio_id, unidad_id) values (pg_temp.k('sc'), pg_temp.k('ua'));
update public.servicios_hospital set servicio_argus_id = pg_temp.k('sc')
 where unidad_id = pg_temp.k('ua') and upper(abreviatura) = 'CG' and quitado_en is null;
select pg_temp.guardar('ajena', pg_temp.externa('a', 6, null, null));
set local session_replication_role = replica;
update public.pacientes set servicio_id = pg_temp.k('sc') where id = (select paciente_id from public.cirugias where id = pg_temp.t('ajena'));
update public.solicitudes_externa set servicio_id = pg_temp.k('sc') where cirugia_id = pg_temp.t('ajena');
update public.cirugias set servicio_id = pg_temp.k('sc') where id = pg_temp.t('ajena');
set local session_replication_role = origin;
insert into public.mesa_cirugia_datos (unidad_id, servicio_id, ref_tipo, ref_id, servicio_hospital_id, subida_en, subida_por)
  select h.unidad_id, h.servicio_argus_id, 'cirugia', pg_temp.t('ajena'), h.id, now(), pg_temp.k('p-ana')
    from public.servicios_hospital h where h.unidad_id = pg_temp.k('ua') and h.servicio_argus_id = pg_temp.k('sc');
set local role authenticated;
do $$
declare
  q constant text := format('select app.fn_mesa_completar_codigo(''cirugia'', %L, %%L, %%L, p_visto => %%L)', pg_temp.t('ajena'));
begin
  perform pg_temp.soy('ana');
  execute format(q, '47.01', 'De Ana', '{"operacion": null}');
  assert pg_temp.choque(format(q, '47.09', 'Otra', '{"operacion": null}')) like 'operacion|%|Ana', 'se entera';
  assert pg_temp.falla(format(q, '47.09', 'Otra', '{"operacion": {"codigo": "47.01", "texto": "De Ana"}}')) ->> 'pista' = 'codigo_ajeno';
  assert pg_temp.op('ajena') = '47.01|De Ana|S72.0', pg_temp.op('ajena');
end $$;

-- 3. Donadores y tiempo de sala.
do $$
declare
  q constant text := format('select app.fn_mesa_requisitos(''cirugia'', %L, %%L, p_visto => %%L, p_clave => %%L)', pg_temp.t('cx3'));
  r jsonb;
begin
  perform pg_temp.soy('ana');
  execute format(q, '{"donadores": 2}', '{"donadores": 0}', pg_temp.k('d1')) into r;
  assert (r #>> '{protocolo,donadores}')::int = 2, r::text;
  perform pg_temp.soy('beto');
  assert pg_temp.choque(format(q, '{"donadores": 1}', '{"donadores": 0}', null)) = 'donadores|2|Ana';
  assert pg_temp.choque(format(q, '{"donadores": 2}', '{"donadores": 0}', null)) = 'guardó';
  assert pg_temp.choque(format(q, '{"duracion_min": 70}', '{"duracion_min": null}', null)) = 'guardó', 'otro dato no choca';
  assert pg_temp.donadores('cx3') = 2;
  execute format(q, '{"donadores": 1}', '{"donadores": 2}', null);
  perform pg_temp.soy('ana');
  -- La respuesta se perdió y Beto lo cambió: al repetir se dice, no «listo». Si sigue lo suyo, contesta lo mismo.
  assert pg_temp.choque(format(q, '{"donadores": 2}', '{"donadores": 0}', pg_temp.k('d1'))) = 'donadores|1|Beto';
  assert pg_temp.donadores('cx3') = 1;
  execute format(q, '{"donadores": 2}', '{"donadores": 1}', pg_temp.k('d2'));
  execute format(q, '{"duracion_min": 80}', '{"duracion_min": 70}', null);
  execute format(q, '{"donadores": 2}', '{"donadores": 1}', pg_temp.k('d2')) into r;
  assert (r ->> 'repetido')::boolean and (r #>> '{protocolo,donadores}')::int = 2, r::text;
  assert pg_temp.falla(format(q, '{"donadores": 2}', '{}', null)) ->> 'pista' = 'falta_visto';
  assert pg_temp.falla(format(q, '{"donadores": 2}', '{"cama": 1}', null)) ->> 'codigo' = '22023';
  -- Sin lo visto, como antes.
  execute format(q, '{"donadores": 0}', null, null);
  assert pg_temp.donadores('cx3') = 0;
  perform pg_temp.soy('carla');
  assert pg_temp.no_la_ve(format(q, '{"donadores": 1}', '{"donadores": 0}', null));
end $$;

-- 4. Anestesiólogo: de una cirugía y de todo el turno (que quita el de cada una).
do $$
declare
  n text;
begin
  perform pg_temp.soy('ana');
  foreach n in array array['3', '4'] loop
    insert into t select 'p' || n, (app.fn_ms_programar('cirugia', pg_temp.t('cx' || n), pg_temp.t('propia-a'), pg_temp.dia('ua'),
      'matutino', (n::int - 2)::smallint, false, 60) ->> 'programacion_id')::uuid;
  end loop;
end $$;
do $$
declare
  turno constant text := format('select app.fn_mesa_poner_anestesiologo(%L, %L, ''matutino'', null, %%L, %%L, %%L)', pg_temp.dia('ua'), pg_temp.t('propia-a'));
  una constant text := format('select app.fn_mesa_poner_anestesiologo(%L, null, null, %%L, %%L, %%L)', pg_temp.dia('ua'));
  vacias constant jsonb := jsonb_build_object('filas', jsonb_build_object(pg_temp.t('p3')::text, null, pg_temp.t('p4')::text, null));
begin
  perform pg_temp.soy('ana');
  execute format(turno, 'Dra. Uno', vacias, pg_temp.k('a1'));
  assert pg_temp.hoja() = 'Dra. Uno,Dra. Uno', pg_temp.hoja();
  perform pg_temp.soy('beto');
  assert pg_temp.choque(format(turno, 'Dr. Dos', vacias, null)) = 'nombre|Dra. Uno|Ana';
  assert pg_temp.choque(format(turno, 'Dra. Uno', vacias, null)) = 'guardó';
  assert pg_temp.choque(format(una, pg_temp.t('p4'), 'Dr. Dos', '{"nombre": null}')) = 'nombre|Dra. Uno|Ana', 'el del turno se ve en su renglón';
  execute format(una, pg_temp.t('p4'), 'Dr. Dos', '{"nombre": "Dra. Uno"}');
  assert pg_temp.hoja() = 'Dra. Uno,Dr. Dos', pg_temp.hoja();
  -- Ana, que veía «Dra. Uno» en las dos, pondría a todo el turno y quitaría el de Beto.
  perform pg_temp.soy('ana');
  assert pg_temp.choque(format(turno, 'Dra. Tres', jsonb_build_object('filas', jsonb_build_object(pg_temp.t('p3')::text, 'Dra. Uno',
           pg_temp.t('p4')::text, 'Dra. Uno')), null)) = 'nombre|Dr. Dos, Dra. Uno|Beto';
  -- Tras enseñarlo, sí; y quien ya veía los dos no choca.
  execute format(turno, 'Dra. Tres', '{"nombre": "Dr. Dos, Dra. Uno"}', null);
  assert pg_temp.hoja() = 'Dra. Tres,Dra. Tres', pg_temp.hoja();
  execute format(turno, '', jsonb_build_object('filas', jsonb_build_object(pg_temp.t('p3')::text, 'Dra. Tres', pg_temp.t('p4')::text, 'Dra. Tres')), null);
  assert pg_temp.hoja() = '-,-', pg_temp.hoja();
  -- La clave de la primera, repetida; y sin lo visto, como antes.
  assert pg_temp.choque(format(turno, 'Dra. Uno', vacias, pg_temp.k('a1'))) = 'nombre|-|Ana' and pg_temp.hoja() = '-,-', pg_temp.hoja();
  execute format(turno, 'Dra. Uno', null, null);
  execute format(turno, 'Dr. Dos', null, null);
  assert pg_temp.hoja() = 'Dr. Dos,Dr. Dos', pg_temp.hoja();
  perform pg_temp.soy('carla');
  assert pg_temp.no_la_ve(format(turno, 'De Carla', vacias, null));
  assert pg_temp.no_la_ve(format(una, pg_temp.t('p3'), 'De Carla', '{"nombre": null}'));
end $$;
reset role;

-- 5. Procedencia de una cirugía de un servicio sin Argus.
insert into public.cirugias_otros_servicios (id, unidad_id, servicio_id, servicio_hospital_id, paciente_nombre)
  select pg_temp.k('otro'), pg_temp.k('ua'), pg_temp.k('sa'), h.id, 'Paciente Ficticio' from public.servicios_hospital h
   where h.unidad_id = pg_temp.k('ua') and h.servicio_argus_id is null and h.quitado_en is null order by h.nombre limit 1;
insert into public.programaciones_quirofano (id, unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, inicio, fin,
    cirugia_otro_id, estado, espacio, origen)
  select pg_temp.k('prog-otro'), o.unidad_id, o.servicio_id, o.servicio_hospital_id, pg_temp.t('sala-a'), pg_temp.dia('ua'), 'matutino',
    (pg_temp.dia('ua') + time '08:00') at time zone z, (pg_temp.dia('ua') + time '09:00') at time zone z, o.id, 'propuesta', 1, 'apartado'
    from public.cirugias_otros_servicios o, app.zona_horaria_unidad(pg_temp.k('ua')) z where o.id = pg_temp.k('otro');
create function pg_temp.procedencia() returns text language sql security definer as
  $$ select procedencia from public.cirugias_otros_servicios where id = pg_temp.k('otro') $$;
grant execute on function pg_temp.procedencia() to public;
set local role authenticated;
do $$
declare
  q constant text := format('select app.fn_mesa_poner_procedencia(%L, %%L, %%L, %%L)', pg_temp.k('prog-otro'));
begin
  perform pg_temp.soy('ana');
  execute format(q, 'cama 218', '{"procedencia": null}', pg_temp.k('pr1'));
  perform pg_temp.soy('beto');
  assert pg_temp.choque(format(q, 'Externo', '{"procedencia": null}', null)) = 'procedencia|Cama 218|Ana';
  assert pg_temp.choque(format(q, 'Cama 218', '{"procedencia": null}', null)) = 'guardó' and pg_temp.procedencia() = 'Cama 218';
  execute format(q, 'Externo', '{"procedencia": "Cama 218"}', null);
  perform pg_temp.soy('ana');
  assert pg_temp.choque(format(q, 'cama 218', '{"procedencia": null}', pg_temp.k('pr1'))) = 'procedencia|Externo|Beto'
     and pg_temp.procedencia() = 'Externo', 'repetida: se le dice y no pisa';
  execute format(q, 'cama 218', null, null);
  assert pg_temp.procedencia() = 'Cama 218', 'sin lo visto, como antes';
  perform pg_temp.soy('carla');
  assert pg_temp.no_la_ve(format(q, 'Externo', '{"procedencia": null}', null));
end $$;
reset role;

-- 6. Apagado también en A: queda el último, aunque la pantalla nueva mande lo visto.
select app.proteger_guardados(pg_temp.k('sa'), 'quirofano', false);
set local role authenticated;
do $$
begin
  perform pg_temp.soy('beto');
  perform app.fn_mesa_poner_procedencia(pg_temp.k('prog-otro'), 'Externo', '{"procedencia": null}');
  perform app.fn_mesa_requisitos('cirugia', pg_temp.t('cx4'), '{"donadores": 1}', p_visto => '{"donadores": 2}');
  perform app.fn_mesa_poner_anestesiologo(pg_temp.dia('ua'), pg_temp.t('propia-a'), 'matutino', null, 'Dr. Último', '{"filas": {}}');
  assert pg_temp.procedencia() = 'Externo' and pg_temp.donadores('cx4') = 1 and pg_temp.hoja() = 'Dr. Último,Dr. Último', pg_temp.hoja();
end $$;
reset role;

-- 7. Dora modera con su cuenta, sin ser jefa ni suplente; Elsa, igual en B. Apagado, guardan como siempre; encendido, se
-- les compara y se sabe que fueron ellas (1339).
insert into auth.users (id, is_anonymous) values (pg_temp.k('dora'), false), (pg_temp.k('elsa'), false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.k('p-dora'), pg_temp.k('ua'), pg_temp.k('sa'), 'medico_base', 'Dora', pg_temp.k('dora')),
  (pg_temp.k('p-elsa'), pg_temp.k('ub'), pg_temp.k('sb'), 'medico_base', 'Elsa', pg_temp.k('elsa'));
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.k('p-dora'), pg_temp.k('ua'), pg_temp.k('sa'), '814600009'), (pg_temp.k('p-elsa'), pg_temp.k('ub'), pg_temp.k('sb'), '814600008');
select pg_temp.soy('ana');
select app.fn_nombrar_moderador(pg_temp.k('p-dora'), pg_temp.k('sa'));
select pg_temp.soy('carla');
select app.fn_nombrar_moderador(pg_temp.k('p-elsa'), pg_temp.k('sb'));
select pg_temp.guardar('cx7', pg_temp.externa('a', 7, null, null));
insert into public.mesa_cirugia_datos (unidad_id, servicio_id, ref_tipo, ref_id, servicio_hospital_id, subida_en, subida_por)
  select h.unidad_id, h.servicio_argus_id, 'cirugia', pg_temp.t('cx7'), h.id, now(), pg_temp.k('p-ana')
    from public.servicios_hospital h where h.unidad_id = pg_temp.k('ua') and h.servicio_argus_id = pg_temp.k('sa');
-- Quien modera pone los donadores de lo que ya se subió (1463).
insert into public.mesa_cirugia_datos (unidad_id, servicio_id, ref_tipo, ref_id, servicio_hospital_id, subida_en, subida_por)
  select h.unidad_id, h.servicio_argus_id, 'cirugia', pg_temp.t('cxb'), h.id, now(), pg_temp.k('p-carla')
    from public.servicios_hospital h where h.unidad_id = pg_temp.k('ub') and h.servicio_argus_id = pg_temp.k('sb')
  on conflict (unidad_id, ref_tipo, ref_id) do update set subida_en = excluded.subida_en, subida_por = excluded.subida_por;
update public.mesa_cirugia_datos set subida_en = now(), subida_por = pg_temp.k('p-ana') where ref_id = pg_temp.t('cx4') and unidad_id = pg_temp.k('ua');
insert into public.cirugias_otros_servicios (id, unidad_id, servicio_id, servicio_hospital_id, paciente_nombre)
  select pg_temp.k('otro-b'), pg_temp.k('ub'), pg_temp.k('sb'), h.id, 'Paciente Ficticio' from public.servicios_hospital h
   where h.unidad_id = pg_temp.k('ub') and h.servicio_argus_id is null and h.quitado_en is null order by h.nombre limit 1;
insert into public.programaciones_quirofano (id, unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, inicio, fin,
    cirugia_otro_id, estado, espacio, origen)
  select pg_temp.k('prog-otro-b'), o.unidad_id, o.servicio_id, o.servicio_hospital_id, pg_temp.t('sala-b'), pg_temp.dia('ub'), 'matutino',
    (pg_temp.dia('ub') + time '08:00') at time zone z, (pg_temp.dia('ub') + time '09:00') at time zone z, o.id, 'propuesta', 1, 'apartado'
    from public.cirugias_otros_servicios o, app.zona_horaria_unidad(pg_temp.k('ub')) z where o.id = pg_temp.k('otro-b');

-- Lo que se le manda a cada función, con lo visto y la clave al final.
create function pg_temp.q(cual text, nuevo text, visto jsonb, clave uuid default null) returns text language sql as $$
  select case cual
    when 'procedencia' then format('select app.fn_mesa_poner_procedencia(%L, %L, %L, %L)', pg_temp.k('prog-otro'), nuevo, visto, clave)
    when 'donadores' then format('select app.fn_mesa_requisitos(''cirugia'', %L, %L, p_visto => %L, p_clave => %L)', pg_temp.t('cx4'),
      jsonb_build_object('donadores', nuevo::int), visto, clave)
    when 'anestesiologo' then format('select app.fn_mesa_poner_anestesiologo(%L, %L, ''matutino'', null, %L, %L, %L)', pg_temp.dia('ua'),
      pg_temp.t('propia-a'), nuevo, visto, clave)
    else format('select app.fn_mesa_completar_codigo(''cirugia'', %L, ''47.09'', %L, p_visto => %L, p_clave => %L)', pg_temp.t(cual),
      nuevo, visto, clave) end $$;
grant execute on function pg_temp.q(text, text, jsonb, uuid) to public;
set local role authenticated;
do $$
declare
  nada constant jsonb := jsonb_build_object('filas', jsonb_build_object(pg_temp.t('p3')::text, null, pg_temp.t('p4')::text, null));
begin
  -- Apagado: queda lo suyo, aunque lo visto sea viejo. La clave repetida no lo vuelve a guardar ni dice «listo» (1429).
  perform pg_temp.soy('dora');
  execute pg_temp.q('procedencia', 'Cama 1', '{"procedencia": null}', pg_temp.k('dora-1'));
  execute pg_temp.q('donadores', '0', '{"donadores": 9}');
  execute pg_temp.q('anestesiologo', 'Dra. Mod', nada);
  execute pg_temp.q('ajena', 'De Dora', '{"operacion": null}');
  assert pg_temp.procedencia() = 'Cama 1' and pg_temp.donadores('cx4') = 0 and pg_temp.hoja() = 'Dra. Mod,Dra. Mod'
     and pg_temp.op('ajena') = '47.01|De Ana|S72.0', 'apagado, como antes';
  execute pg_temp.q('procedencia', 'Cama 2', null);
  assert pg_temp.choque(pg_temp.q('procedencia', 'Cama 1', '{"procedencia": null}', pg_temp.k('dora-1'))) = 'procedencia|Cama 2|Dora';
  assert pg_temp.procedencia() = 'Cama 2', 'repetida';
  -- Donadores, apagado: repetir contesta lo mismo; si otra persona los cambió, dice qué hay (con la versión, solo se rechaza: 1429).
  execute pg_temp.q('donadores', '1', '{"donadores": 0}', pg_temp.k('apagado-d'));
  execute pg_temp.q('donadores', '1', '{"donadores": 0}', pg_temp.k('apagado-d'));
  perform pg_temp.soy('ana');
  execute pg_temp.q('donadores', '0', '{"donadores": 1}');
  perform pg_temp.soy('dora');
  assert pg_temp.choque(pg_temp.q('donadores', '1', '{"donadores": 0}', pg_temp.k('apagado-d'))) = 'donadores|0|Ana';
  assert pg_temp.donadores('cx4') = 0, 'apagado: no dice listo';
end $$;
reset role;
select app.proteger_guardados(pg_temp.k('sa'), 'quirofano', true), app.proteger_guardados(pg_temp.k('sb'), 'quirofano', true);
set local role authenticated;
do $$
declare
  nada constant jsonb := jsonb_build_object('filas', jsonb_build_object(pg_temp.t('p3')::text, null, pg_temp.t('p4')::text, null));
begin
  -- Ana guarda primero: a Dora se le dice qué hay.
  perform pg_temp.soy('ana');
  execute pg_temp.q('procedencia', 'Cama 1', '{"procedencia": "Cama 2"}');
  execute pg_temp.q('donadores', '2', '{"donadores": 0}');
  execute pg_temp.q('anestesiologo', 'Dra. Uno', '{"nombre": "Dra. Mod"}');
  perform pg_temp.soy('dora');
  assert pg_temp.choque(pg_temp.q('procedencia', 'Cama 9', '{"procedencia": null}')) = 'procedencia|Cama 1|Ana';
  assert pg_temp.choque(pg_temp.q('donadores', '1', '{"donadores": 0}')) = 'donadores|2|Ana';
  assert pg_temp.choque(pg_temp.q('anestesiologo', 'Dr. Dos', nada)) = 'nombre|Dra. Uno|Ana';
  assert pg_temp.choque(pg_temp.q('ajena', 'De Dora', '{"operacion": null}')) like 'operacion|%De Ana%|Ana';
  assert pg_temp.procedencia() = 'Cama 1' and pg_temp.donadores('cx4') = 2 and pg_temp.hoja() = 'Dra. Uno,Dra. Uno', 'no guardó nada';
  -- Con lo que se le enseñó, el suyo; y al revés, a Ana se le dice que fue Dora.
  execute pg_temp.q('procedencia', 'Cama 9', '{"procedencia": "Cama 1"}', pg_temp.k('dora-2'));
  execute pg_temp.q('donadores', '1', '{"donadores": 2}', pg_temp.k('dora-3'));
  execute pg_temp.q('anestesiologo', 'Dr. Dos', '{"nombre": "Dra. Uno"}', pg_temp.k('dora-4'));
  execute pg_temp.q('cx7', 'De Dora', '{"operacion": null}', pg_temp.k('dora-5'));
  perform pg_temp.soy('ana');
  assert pg_temp.choque(pg_temp.q('procedencia', 'Cama 3', '{"procedencia": "Cama 1"}')) = 'procedencia|Cama 9|Dora';
  assert pg_temp.choque(pg_temp.q('donadores', '0', '{"donadores": 2}')) = 'donadores|1|Dora';
  assert pg_temp.choque(pg_temp.q('anestesiologo', 'Dra. Tres', '{"nombre": "Dra. Uno"}')) = 'nombre|Dr. Dos|Dora';
  assert pg_temp.choque(pg_temp.q('cx7', 'De Ana', '{"operacion": null}')) like 'operacion|%De Dora%|Dora';
  execute pg_temp.q('procedencia', 'Cama 3', '{"procedencia": "Cama 9"}');
  execute pg_temp.q('donadores', '2', '{"donadores": 1}');
  execute pg_temp.q('anestesiologo', 'Dra. Tres', '{"nombre": "Dr. Dos"}');
  -- Las claves de Dora, repetidas: se le dice lo que cambió Ana y no lo pisan; el código, que sigue, contesta lo mismo.
  perform pg_temp.soy('dora');
  assert pg_temp.choque(pg_temp.q('procedencia', 'Cama 9', '{"procedencia": "Cama 1"}', pg_temp.k('dora-2'))) = 'procedencia|Cama 3|Ana';
  assert pg_temp.choque(pg_temp.q('donadores', '1', '{"donadores": 2}', pg_temp.k('dora-3'))) = 'donadores|2|Ana';
  assert pg_temp.choque(pg_temp.q('anestesiologo', 'Dr. Dos', '{"nombre": "Dra. Uno"}', pg_temp.k('dora-4'))) = 'nombre|Dra. Tres|Ana';
  execute pg_temp.q('cx7', 'De Dora', '{"operacion": null}', pg_temp.k('dora-5'));
  assert pg_temp.procedencia() = 'Cama 3' and pg_temp.donadores('cx4') = 2 and pg_temp.hoja() = 'Dra. Tres,Dra. Tres'
     and pg_temp.op('cx7') = '47.09|De Dora|S72.0', 'repetidas';
  -- Lo que es solo de jefatura sigue sin poder.
  assert pg_temp.falla(format('select app.fn_completar_codigo(%L, ''47.01'', ''Otra'', p_visto => ''{"operacion": null}'')', pg_temp.t('cx7')))
         ->> 'codigo' = '42501';
end $$;
-- En B, lo mismo entre Carla y Elsa; y Elsa no encuentra lo de A.
do $$
declare
  p constant text := format('select app.fn_mesa_poner_procedencia(%L, %%L, %%L)', pg_temp.k('prog-otro-b'));
  d constant text := format('select app.fn_mesa_requisitos(''cirugia'', %L, %%L, p_visto => %%L)', pg_temp.t('cxb'));
begin
  perform pg_temp.soy('carla');
  execute format(p, 'Cama 1', '{"procedencia": null}');
  execute format(d, '{"donadores": 2}', '{"donadores": 0}');
  perform pg_temp.soy('elsa');
  assert pg_temp.choque(format(p, 'Cama 9', '{"procedencia": null}')) = 'procedencia|Cama 1|Carla';
  assert pg_temp.choque(format(d, '{"donadores": 1}', '{"donadores": 0}')) = 'donadores|2|Carla';
  execute format(p, 'Cama 9', '{"procedencia": "Cama 1"}');
  perform pg_temp.soy('carla');
  assert pg_temp.choque(format(p, 'Cama 3', '{"procedencia": "Cama 1"}')) = 'procedencia|Cama 9|Elsa';
  perform pg_temp.soy('elsa');
  assert pg_temp.no_la_ve(pg_temp.q('procedencia', 'Cama 9', '{"procedencia": null}'));
  assert pg_temp.no_la_ve(pg_temp.q('donadores', '1', '{"donadores": 0}'));
  assert pg_temp.no_la_ve(pg_temp.q('anestesiologo', 'De Elsa', '{"nombre": null}'));
  assert pg_temp.no_la_ve(pg_temp.q('cx7', 'De Elsa', '{"operacion": null}'));
end $$;
reset role;

rollback;
