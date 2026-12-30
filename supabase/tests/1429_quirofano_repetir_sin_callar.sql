-- 1429 · Repetir un guardado de Quirófano cuya respuesta se perdió, con dos hospitales (lib/quirofano_dos_personas.sql).
-- La regla es la de Base (1367). Lo mismo para cada función con clave de la ficha, los códigos, los requisitos, la cola (1429)
-- y los ajustes (1425 a 1427), con Ana y, donde quien modera puede, con Dora:
--  1. Repetir sin que nadie cambie nada contesta lo mismo y no escribe.   2. Tampoco estorba que Beto cambie OTRO dato.
--  3. Si Beto cambió ESE dato, choca: qué hay y que fue él, sin escribir. 4. Si dejó justo el mismo valor, no choca.
--  5. Con el interruptor apagado, igual: nunca un «listo» que no es cierto. Dice qué hay, como encendido, si se puede poner lo
--     mío encima; con la versión de lo que se vio no se puede sin volver a leer, y solo se rechaza (conflicto_version).
--     Y aunque no se mande lo visto, encendido o apagado.
--  6. Carla, la vecina, con la misma clave: no encuentra lo de A, o guarda lo suyo; y a Ana no le choca nada.
begin;
\ir lib/quirofano_dos_personas.sql

insert into auth.users (id, is_anonymous) values (pg_temp.k('dora'), false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
  values (pg_temp.k('p-dora'), pg_temp.k('ua'), pg_temp.k('sa'), 'medico_base', 'Dora', pg_temp.k('dora'));
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  values (pg_temp.k('p-dora'), pg_temp.k('ua'), pg_temp.k('sa'), '814600009');
select pg_temp.soy('ana');
select app.fn_nombrar_moderador(pg_temp.k('p-dora'), pg_temp.k('sa'));

-- Lo que se siembra: cirugías en la cola (cx1 y cx2 sin código), dos programadas, un paciente de Piso y una de otro servicio.
select pg_temp.guardar('cx' || n, pg_temp.externa('a', n, case when n > 2 then '47.09' end, case when n > 2 then 'Operación' end))
  from generate_series(1, 6) n;
insert into t select 'p' || n, (app.fn_ms_programar('cirugia', pg_temp.t('cx' || n), pg_temp.t('propia-a'), pg_temp.dia('ua'),
  'matutino', (n - 4)::smallint, false, 60) ->> 'programacion_id')::uuid from generate_series(5, 6) n;
update public.cirugias set cirujano_id = null, notas = null where id in (pg_temp.t('cx5'), pg_temp.t('cx6'));
with p as (insert into public.pacientes (unidad_id, servicio_id, nss, agregado, nombre_completo)
             values (pg_temp.k('ua'), pg_temp.k('sa'), '9801460009', '1M1990OR', 'Piso Ficticio') returning id)
insert into public.estancias (id, unidad_id, servicio_id, paciente_id, ingreso_en, estado, cama, diagnostico_texto, requiere_protocolo,
    clave_idempotencia, via_ingreso, edad_al_ingreso)
  select pg_temp.guardar('estancia', gen_random_uuid()), pg_temp.k('ua'), pg_temp.k('sa'), p.id, now() - interval '2 days',
         'recien_ingresado', '301', 'Fractura de prueba', true, gen_random_uuid(), 'urgencias', 40 from p;
-- Subidas a la mesa, para que Dora pueda ponerles código y donadores.
insert into public.mesa_cirugia_datos (unidad_id, servicio_id, ref_tipo, ref_id, servicio_hospital_id, subida_en, subida_por)
  select h.unidad_id, h.servicio_argus_id, x.tipo, pg_temp.t(x.n), h.id, now(), pg_temp.k('p-ana')
    from public.servicios_hospital h, (values ('cirugia', 'cx2'), ('cirugia', 'cx3'), ('estancia', 'estancia')) x(tipo, n)
   where h.unidad_id = pg_temp.k('ua') and h.servicio_argus_id = pg_temp.k('sa');
select pg_temp.guardar('tercera', app.fn_guardar_sala(null, '{"nombre": "Tercera"}', null));
insert into public.cirugias_otros_servicios (id, unidad_id, servicio_id, servicio_hospital_id, paciente_nombre)
  select pg_temp.k('otro'), pg_temp.k('ua'), pg_temp.k('sa'), h.id, 'Paciente Ficticio' from public.servicios_hospital h
   where h.unidad_id = pg_temp.k('ua') and h.servicio_argus_id is null and h.quitado_en is null order by h.nombre limit 1;
insert into public.programaciones_quirofano (id, unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, inicio, fin,
    cirugia_otro_id, estado, espacio, origen)
  select pg_temp.guardar('potro', gen_random_uuid()), o.unidad_id, o.servicio_id, o.servicio_hospital_id, pg_temp.t('tercera'), pg_temp.dia('ua'),
    'matutino', (pg_temp.dia('ua') + time '08:00') at time zone z, (pg_temp.dia('ua') + time '09:00') at time zone z, o.id, 'propuesta', 1, 'apartado'
    from public.cirugias_otros_servicios o, app.zona_horaria_unidad(pg_temp.k('ua')) z where o.id = pg_temp.k('otro');

create function pg_temp.sh(a text) returns uuid language sql stable security definer as $$
  select id from public.servicios_hospital where unidad_id = pg_temp.k('ua') and upper(abreviatura) = upper(a) and quitado_en is null $$;
select pg_temp.guardar(lower(a), pg_temp.sh(a)) from unnest('{CG,URO,GYO}'::text[]) a;
update public.servicios_hospital set icono = null where id = pg_temp.t('uro');
create function pg_temp.lista(l text) returns jsonb language sql as $$
  select jsonb_build_object('todos', l = 'todos', 'servicios',
    coalesce((select jsonb_agg(pg_temp.t(a) order by pg_temp.t(a)::text) from unnest(string_to_array(nullif(l, 'todos'), ' ')) a), '[]')) $$;
create function pg_temp.marcados() returns uuid[] language sql stable security definer as
  $$ select array_agg(id order by id) from public.servicios_hospital where unidad_id = pg_temp.k('ua') and quitado_en is null $$;
create function pg_temp.horario(variadic cambios text[]) returns jsonb language sql security definer as $$
  select jsonb_agg(jsonb_build_object('jornada', j, 'turno', f.turno)
           || app.mesa_horario_json(f.papel_inicio, f.papel_fin, f.primera, f.fin_aprovechable, f.segundo_no_antes)
           || coalesce((select jsonb_object_agg(split_part(split_part(c, '=', 1), ':', 3), split_part(c, '=', 2)) from unnest(cambios) c
                         where c like j || ':' || f.turno || ':%'), '{}'))
    from unnest(enum_range(null::public.jornada_quirofano)) j cross join app.mesa_horarios_de_fabrica() f $$;
-- Los turnos abiertos de la sala, menos los que se pidan: «6:vespertino».
create function pg_temp.abiertos(variadic menos text[]) returns jsonb language sql stable security definer as $$
  select jsonb_agg(jsonb_build_object('dia', d, 'turno', tu) order by d, tu)
    from public.salas s cross join generate_series(1, 7) d cross join unnest(enum_range(null::public.turno_quirurgico)) tu
    left join public.sala_semana_tipo x on x.sala_id = s.id and x.dia_semana = d and x.turno = tu
   where s.id = pg_temp.t('sala-a') and app.mesa_casilla_abierta(s, d, tu, x.asignacion) and not d || ':' || tu = any (menos) $$;
create function pg_temp.propio() returns jsonb language sql stable security definer as
  $$ select jsonb_build_object('horario', app.mesa_horario_vigente(pg_temp.k('ua'), pg_temp.t('sala-a'))) $$;
create function pg_temp.quitada() returns jsonb language sql stable security definer as
  $$ select jsonb_build_object('quitada', quitada_en) from public.salas where id = pg_temp.t('sala-a') $$;
create function pg_temp.cierre(f date) returns uuid language sql stable security definer as $$
  select id from public.sala_excepciones where sala_id = pg_temp.t('propia-a') and fecha = f and turno is null order by anulada_en is not null limit 1 $$;
create function pg_temp.festivo(f date) returns uuid language sql stable security definer as $$
  select id from public.festivos where unidad_id = pg_temp.k('ua') and fecha = f order by anulado_en is not null limit 1 $$;
-- Todo lo que se ha escrito en A, con la bitácora.
create function pg_temp.escrito() returns bigint language sql security definer as
  $$ select count(*) from auditoria.cambios where unidad_id = pg_temp.k('ua') $$;
create function pg_temp.interruptor(si boolean) returns void language sql security definer as
  $$ select app.proteger_guardados(pg_temp.k('sa'), 'quirofano', si) $$;
create function pg_temp.con(q text, clave text default 'null', version text default 'null') returns text language sql as
  $$ select replace(replace(q, '{K}', clave), '{V}', version) $$;
create function pg_temp.sin_visto(q text) returns text language sql as $$
  select regexp_replace(q, '(p_visto => |, )(\''[^\'']*\''|pg_temp\.[a-z]+\(\))(, (p_clave => )?\{K\})', '\1null\3') $$;
-- Lo que contesta, sin lo que dice que es repetido (y en los requisitos, que solo lo dicen, sin la versión).
create function pg_temp.sin_marca(r text) returns text language sql as $$
  select case when r not like '{%' then r when r like '%"protocolo"%' then (r::jsonb - '{repetido,version}'::text[])::text
              else (r::jsonb - 'repetido')::text end $$;
create function pg_temp.sala_nueva() returns uuid language sql stable security definer as $$
  select id from public.salas where unidad_id = pg_temp.k('ua') and nombre in ('Nueva', 'De Beto') $$;
create function pg_temp.servicio_nuevo() returns uuid language sql stable security definer as $$
  select id from public.servicios_hospital where unidad_id = pg_temp.k('ua') and nombre = 'Servicio nuevo' $$;
create function pg_temp.contesta(q text) returns text language plpgsql as $$
declare r text; begin execute q into r; return coalesce(r, 'null'); end $$;

-- Cada caso: lo que se guarda y se repite ({K} es la clave; {V}, la versión que se vio), otro dato, el mismo dato, el mismo valor de vuelta, el choque
-- que se espera (like), si quien modera puede, y qué oye la vecina («suyo»: guarda en su hospital).
create temp table casos (
  n text primary key, antes text, guarda text, otro text, mismo text, regresa text, choque text, modera boolean, vecina text, con_version boolean);
do $$
declare
  d constant date := pg_temp.dia('ua');
  mat constant text := 'entre_semana:matutino:primera';
  ves constant text := 'entre_semana:vespertino:primera';
  cod constant text := format('select app.fn_completar_codigo(%L, %%L, %%L, %%L, %%L, %%L, {K})', pg_temp.t('cx1'));
  mesa constant text := 'select app.fn_mesa_completar_codigo(%L, %L, %L, %L, p_visto => %L, p_clave => {K})';
  piso constant text := format('select app.fn_mesa_completar_codigo(''estancia'', %L, ''47.01'', ''De Ana'', %%L, %%L, %%L, {K})', pg_temp.t('estancia'));
  req constant text := format('select app.fn_mesa_requisitos(''cirugia'', %L, %%L, {V}, %%L, {K})', pg_temp.t('cx3'));
  fic constant text := format('select app.fn_ms_datos(%L, {V}, null, %%L, %%L, %%L, {K})', pg_temp.t('p5'));
  ane constant text := 'select app.fn_mesa_poner_anestesiologo(%L, %L, %L, %L, %L, %L, {K})';
  pro constant text := format('select app.fn_mesa_poner_procedencia(%L, %%L, %%L, {K})', pg_temp.t('potro'));
  cola constant text := 'select app.fn_ordenar_cola(%L, %L, %L, {K})';
  hor constant text := 'select app.fn_mesa_guardar_horario(%L, %L, {V}, %L, {K})';
  volver constant text := format('select app.fn_mesa_guardar_horario(%L, null, null, pg_temp.propio(), {K})', pg_temp.t('sala-a'));
  reg constant text := 'select app.fn_mesa_guardar_reglas(%s::smallint, %s::smallint, {V}, 120::smallint, %L, {K})';
  nom constant text := 'select app.fn_sala_renombrar(%L, %L, %L, {K})';
  eli constant text := 'select app.fn_elegir_servicios_hospital(%L, %L, {K})';
  qsv constant text := 'select app.fn_quitar_servicio_hospital(%L, {K})';
  svc constant text := format('select app.fn_guardar_servicio_hospital(%L, %%L, {V}, %%L, {K})', pg_temp.t('cg'));
  ico constant text := format('select app.fn_mesa_guardar_servicio(%L, %%L, {V}, %%L, {K})', pg_temp.t('uro'));
  vig constant text := 'select app.fn_configurar_vigencias_externa(%s, 3, %s, 20, {V}, %L, {K})';
  dias constant text := format('select app.fn_mesa_guardar_dias_sala(%L, %%L, {V}, %%L, {K})', pg_temp.t('sala-a'));
  usan constant text := format('select app.fn_mesa_guardar_permitidos(%L, %%L, %%L, {V}, %%L, {K})', pg_temp.t('sala-a'));
  rest constant text := format('select app.fn_ms_restaurar_sala(%L, pg_temp.quitada(), {K})', pg_temp.t('sala-a'));
  quita constant text := format('select app.fn_quitar_sala(%L, {K})', pg_temp.t('sala-a'));
  cie constant text := format('select app.fn_ms_cerrar_fecha(%L, %%L, null, %%L, %%L, {K})', pg_temp.t('propia-a'));
  qci constant text := 'select app.fn_ms_quitar_cierre(pg_temp.cierre(%L), {V}, %L, {K})';
  ofr constant text := format('select app.fn_ms_ofrecer(%L, %%L, {V}, %%L, {K})', pg_temp.t('propia-a'));
  fes constant text := 'select app.fn_guardar_festivo(%L, %L, ''agregado'', {V}, %L, {K})';
  afe constant text := 'select app.fn_anular_festivo(pg_temp.festivo(%L), 1, %L, {K})';
  de_ana constant text := '{"operacion": {"codigo": "47.01", "texto": "De Ana"}}';
  de_beto constant text := '{"operacion": {"codigo": "47.09", "texto": "De Beto"}}';
  nadie jsonb := jsonb_build_object('filas', jsonb_build_object(pg_temp.t('p5')::text, null, pg_temp.t('p6')::text, null));
  orden jsonb := jsonb_build_object('orden', '[]'::jsonb, 'lista', array[pg_temp.t('cx1'), pg_temp.t('cx2'), pg_temp.t('cx3')]);
  o321 uuid[] := array[pg_temp.t('cx3'), pg_temp.t('cx2'), pg_temp.t('cx1')];
  o231 uuid[] := array[pg_temp.t('cx2'), pg_temp.t('cx3'), pg_temp.t('cx1')];
  todos uuid[] := pg_temp.marcados();
  sin_cg uuid[] := array_remove(todos, pg_temp.t('cg'));
  sin_dos uuid[] := array_remove(sin_cg, pg_temp.t('uro'));
  abrio jsonb := pg_temp.abiertos('');
begin
  insert into casos (n, antes, guarda, otro, mismo, regresa, choque, modera, vecina) values
  ('completar_codigo', null, format(cod, '47.01', 'De Ana', null, null, '{"operacion": null}'),
    format(cod, null, null, 'S42.2', 'Otra fractura', '{"diagnostico": {"codigo": "S72.0", "texto": "Fractura ficticia Garden IV"}}'),
    format(cod, '47.09', 'De Beto', null, null, de_ana), format(cod, '47.01', 'De Ana', null, null, de_beto), 'operacion|%De Beto%|Beto', false, 'P0002'),
  ('mesa_completar_codigo', null, format(mesa, 'cirugia', pg_temp.t('cx2'), '47.01', 'De Ana', '{"operacion": null}'),
    replace(format(req, '{"donadores": 1}', '{"donadores": 0}'), pg_temp.t('cx3')::text, pg_temp.t('cx2')::text),
    format(mesa, 'cirugia', pg_temp.t('cx2'), '47.09', 'De Beto', de_ana), format(mesa, 'cirugia', pg_temp.t('cx2'), '47.01', 'De Ana', de_beto),
    'operacion|%De Beto%|Beto', true, 'P0002'),
  -- De un paciente de Piso: la primera vez crea la cirugía.
  ('mesa_completar_codigo, de Piso', null, format(piso, 'S72.0', 'De Ana', '{"operacion": null, "diagnostico": null}'),
    replace(replace(format(req, '{"donadores": 1}', '{"donadores": 0}'), pg_temp.t('cx3')::text, pg_temp.t('estancia')::text), '''cirugia''', '''estancia'''),
    format(piso, 'S42.2', 'De Beto', '{"diagnostico": {"codigo": "S72.0", "texto": "De Ana"}}'),
    format(piso, 'S72.0', 'De Ana', '{"diagnostico": {"codigo": "S42.2", "texto": "De Beto"}}'), 'diagnostico|%De Beto%|Beto', true, 'P0002'),
  ('ficha', null, format(fic, null, 'De Ana', '{"notas": null}'), format(fic, '{"paquetes": 2, "tipo": "O+"}', null, '{"sangre": null}'),
    format(fic, null, 'De Beto', '{"notas": "De Ana"}'), format(fic, null, 'De Ana', '{"notas": "De Beto"}'), 'notas|De Beto|Beto', false, 'P0002'),
  ('requisitos', null, format(req, '{"donadores": 1}', '{"donadores": 0}'), format(req, '{"duracion_min": 90}', '{"duracion_min": null}'),
    format(req, '{"donadores": 2}', '{"donadores": 1}'), format(req, '{"donadores": 1}', '{"donadores": 2}'), 'donadores|2|Beto', true, 'P0002'),
  -- A todo el turno: Beto le pone otro a una; de vuelta, a todo el turno.
  ('anestesiologo del turno', null, format(ane, d, pg_temp.t('propia-a'), 'matutino', null, 'Dra. Uno', nadie),
    format(ane, d, pg_temp.t('propia-a'), 'vespertino', null, 'Dr. Tarde', '{"filas": {}}'),
    format(ane, d, null, null, pg_temp.t('p6'), 'Dr. Dos', '{"nombre": "Dra. Uno"}'),
    format(ane, d, pg_temp.t('propia-a'), 'matutino', null, 'Dra. Uno', '{"nombre": "Dr. Dos, Dra. Uno"}'), 'nombre|Dr. Dos, Dra. Uno|Beto', true, 'P0002'),
  -- Beto se lo quita solo a una: tampoco es lo que dejó.
  ('anestesiologo del turno, una sin él', null, format(ane, d, pg_temp.t('propia-a'), 'matutino', null, 'Dra. Uno', nadie),
    format(ane, d, pg_temp.t('propia-a'), 'matutino', null, 'Dra. Uno', '{"nombre": "Dra. Uno"}'),
    format(ane, d, null, null, pg_temp.t('p6'), '', '{"nombre": "Dra. Uno"}'),
    format(ane, d, null, null, pg_temp.t('p6'), 'Dra. Uno', '{"nombre": null}'), 'nombre|Dra. Uno, sin anestesiólogo|Beto', true, 'P0002'),
  -- A una: de vuelta, el mismo nombre a todo el turno, que quita el de cada una.
  ('anestesiologo de una', null, format(ane, d, null, null, pg_temp.t('p5'), 'Dra. Uno', '{"nombre": null}'),
    format(ane, d, null, null, pg_temp.t('p6'), 'Dr. Dos', '{"nombre": null}'),
    format(ane, d, null, null, pg_temp.t('p5'), 'Dr. Dos', '{"nombre": "Dra. Uno"}'),
    format(ane, d, pg_temp.t('propia-a'), 'matutino', null, 'Dra. Uno', '{"nombre": "Dr. Dos"}'), 'nombre|Dr. Dos|Beto', true, 'P0002'),
  ('procedencia', null, format(pro, 'cama 218', '{"procedencia": null}'), format(ane, d, null, null, pg_temp.t('p5'), 'Dr. Dos', '{"nombre": null}'),
    format(pro, 'Externo', '{"procedencia": "Cama 218"}'), format(pro, 'Cama 218', '{"procedencia": "Externo"}'), 'procedencia|Externo|Beto', true, 'P0002'),
  -- Una llega a la cola y otra sale: nadie cambió el orden.
  ('ordenar_cola', null, format(cola, 'externa', o321, orden),
    format('select pg_temp.externa(''a'', 7, ''47.09'', ''Nueva''), app.fn_ms_programar(''cirugia'', %L, %L, %L, ''vespertino'', 1::smallint, false, 60)', pg_temp.t('cx3'), pg_temp.t('propia-a'), d),
    null, null, null, false, 'P0002'),
  -- Beto las deja en otro orden: son las mismas tres y aun así choca.
  ('ordenar_cola, el mismo', null, format(cola, 'externa', o321, orden), format(cola, 'piso', '{}', '{"orden": []}'),
    format(cola, 'externa', o231, orden || jsonb_build_object('orden', o321)), format(cola, 'externa', o321, orden || jsonb_build_object('orden', o231)),
    'orden|["' || array_to_string(o231, '", "') || '"]|Beto', false, 'P0002'),
  ('horario del hospital', null, format(hor, null, pg_temp.horario(mat || '=08:30'), jsonb_build_object(mat, '08:00')),
    format(hor, null, pg_temp.horario(ves || '=15:30'), jsonb_build_object(ves, '15:00')),
    format(hor, null, pg_temp.horario(mat || '=09:00'), jsonb_build_object(mat, '08:30')),
    format(hor, null, pg_temp.horario(mat || '=08:30'), jsonb_build_object(mat, '09:00')), mat || '|09:00|Beto', true, 'suyo'),
  ('horario propio', null, format(hor, pg_temp.t('sala-a'), pg_temp.horario(mat || '=08:30'), jsonb_build_object('propio', false, mat, '08:00')),
    format(hor, pg_temp.t('sala-a'), pg_temp.horario(ves || '=15:30'), jsonb_build_object('propio', true, ves, '15:00')),
    volver,
    format(hor, pg_temp.t('sala-a'), pg_temp.horario(mat || '=08:30'), jsonb_build_object('propio', false, mat, '08:00')), 'propio|false|Beto', true, 'P0002'),
  ('horario propio, la misma hora', null, format(hor, pg_temp.t('sala-a'), pg_temp.horario(mat || '=08:30'), jsonb_build_object('propio', false, mat, '08:00')),
    format(hor, null, pg_temp.horario(mat || '=09:30'), jsonb_build_object(mat, '08:00')),
    format(hor, pg_temp.t('sala-a'), pg_temp.horario(mat || '=09:00'), jsonb_build_object('propio', true, mat, '08:30')),
    format(hor, pg_temp.t('sala-a'), pg_temp.horario(mat || '=08:30'), jsonb_build_object('propio', true, mat, '09:00')), mat || '|09:00|Beto', true, 'P0002'),
  ('volver al horario del hospital', format(hor, pg_temp.t('sala-a'), pg_temp.horario(''), '{"propio": false}'),
    volver, format(hor, null, pg_temp.horario(mat || '=08:30'), jsonb_build_object(mat, '08:00')),
    format(hor, pg_temp.t('sala-a'), pg_temp.horario(mat || '=09:00'), jsonb_build_object('propio', false, mat, '08:00')),
    volver, 'horario|%"09:00"%|Beto', true, 'P0002'),
  ('reglas', null, format(reg, 3, 180, '{"espacios": 2}'), format(reg, 2, 90, '{"extra": 180}'), format(reg, 4, 180, '{"espacios": 3}'),
    format(reg, 3, 180, '{"espacios": 4}'), 'espacios|4|Beto', true, 'suyo'),
  ('nombre de la sala', null, format(nom, pg_temp.t('sala-a'), 'De Ana', '{"nombre": "Colegiada"}'), format(nom, pg_temp.t('propia-a'), 'Otra', '{"nombre": "Propia"}'),
    format(nom, pg_temp.t('sala-a'), 'De Beto', '{"nombre": "De Ana"}'), format(nom, pg_temp.t('sala-a'), 'De Ana', '{"nombre": "De Beto"}'),
    'nombre|De Beto|Beto', false, 'P0002'),
  ('guardar_sala', null, format('select app.fn_guardar_sala(%L, ''{"nombre": "De Ana"}'', {V}, ''{"nombre": "Colegiada"}'', {K})', pg_temp.t('sala-a')),
    format('select app.fn_guardar_sala(%L, ''{"ofrece_huecos": true}'', null)', pg_temp.t('sala-a')),
    format(nom, pg_temp.t('sala-a'), 'De Beto', '{"nombre": "De Ana"}'), format(nom, pg_temp.t('sala-a'), 'De Ana', '{"nombre": "De Beto"}'),
    'nombre|De Beto|Beto', false, 'P0002'),
  -- Listas: cuenta solo lo que esa persona puso y quitó.
  ('elegir servicios', null, format(eli, sin_cg, jsonb_build_object('marcados', todos)), format(eli, sin_dos, jsonb_build_object('marcados', sin_cg)),
    format(eli, todos, jsonb_build_object('marcados', sin_cg)), format(eli, sin_cg, jsonb_build_object('marcados', todos)), 'marcados|%|Beto', false, '22023'),
  -- Las agregó y otra persona las cambió o las quitó: no es un dato que se pueda poner encima.
  ('agregar una sala', null, 'select app.fn_guardar_sala(null, ''{"nombre": "Nueva"}'', null, null, {K})',
    format(nom, pg_temp.t('propia-a'), 'Otra', '{"nombre": "Propia"}'), 'select app.fn_sala_renombrar(pg_temp.sala_nueva(), ''De Beto'')',
    'select app.fn_sala_renombrar(pg_temp.sala_nueva(), ''Nueva'')', 'PT409', false, 'suyo'),
  ('agregar un servicio', null, 'select app.fn_guardar_servicio_hospital(null, ''{"nombre": "Servicio nuevo", "abreviatura": "Snv"}'', null, null, {K})',
    format(svc, '{"color": 9}', '{"color": 1}'), 'select app.fn_quitar_servicio_hospital(pg_temp.servicio_nuevo())',
    'select app.fn_elegir_servicios_hospital(pg_temp.marcados() || pg_temp.servicio_nuevo())', 'PT409', false, 'suyo'),
  ('quitar servicio', null, format(qsv, pg_temp.t('cg')), format(qsv, pg_temp.t('uro')), format(eli, todos, jsonb_build_object('marcados', sin_cg)),
    format(qsv, pg_temp.t('cg')), 'quitado|false|Beto', false, 'P0002'),
  ('servicio del hospital', null, format(svc, '{"nombre": "De Ana"}', '{"nombre": "Cirugía general"}'), format(svc, '{"color": 9}', '{"color": 1}'),
    format(svc, '{"nombre": "De Beto"}', '{"nombre": "De Ana"}'), format(svc, '{"nombre": "De Ana"}', '{"nombre": "De Beto"}'), 'nombre|De Beto|Beto', false, 'P0002'),
  ('icono y siglas', null, format(ico, '{"icono": "hueso"}', '{"icono": null}'), format(ico, '{"abreviatura": "Urg"}', '{"abreviatura": "URO"}'),
    format(ico, '{"icono": "rodilla"}', '{"icono": "hueso"}'), format(ico, '{"icono": "hueso"}', '{"icono": "rodilla"}'), 'icono|rodilla|Beto', true, 'P0002'),
  ('vigencias', null, format(vig, 9, 3, '{"vpo": 6}'), format(vig, 6, 4, '{"laboratorios": 3}'), format(vig, 7, 3, '{"vpo": 9}'),
    format(vig, 9, 3, '{"vpo": 7}'), 'vpo|7|Beto', false, 'suyo'),
  ('días de la sala', null, format(dias, pg_temp.abiertos('6:vespertino'), jsonb_build_object('abiertos', abrio)),
    format(dias, pg_temp.abiertos('7:vespertino'), jsonb_build_object('abiertos', abrio)),
    format(dias, abrio, jsonb_build_object('abiertos', pg_temp.abiertos('6:vespertino'))),
    format(dias, pg_temp.abiertos('6:vespertino'), jsonb_build_object('abiertos', abrio)), 'abiertos|%{"dia": 6, "turno": "vespertino"}%|Beto', true, 'P0002'),
  -- La dejó sin ningún turno: también choca uno que ella no veía abierto.
  ('días de la sala, ninguno', format(dias, '[{"dia": 6, "turno": "vespertino"}]', jsonb_build_object('abiertos', abrio)),
    format(dias, '[]', '{"abiertos": [{"dia": 6, "turno": "vespertino"}]}'), format(nom, pg_temp.t('propia-a'), 'Otra', '{"nombre": "Propia"}'),
    format(dias, '[{"dia": 7, "turno": "vespertino"}]', '{"abiertos": []}'), format(dias, '[]', '{"abiertos": [{"dia": 7, "turno": "vespertino"}]}'),
    'abiertos|[{"dia": 7, "turno": "vespertino"}]|Beto', true, 'P0002'),
  ('servicios de la sala', format(usan, false, pg_temp.lista('cg uro gyo') -> 'servicios', pg_temp.lista('todos')),
    format(usan, false, pg_temp.lista('uro gyo') -> 'servicios', pg_temp.lista('cg uro gyo')),
    format(usan, false, pg_temp.lista('gyo') -> 'servicios', pg_temp.lista('uro gyo')),
    format(usan, false, pg_temp.lista('cg uro gyo') -> 'servicios', pg_temp.lista('uro gyo')),
    format(usan, false, pg_temp.lista('uro gyo') -> 'servicios', pg_temp.lista('cg uro gyo')), 'servicios|%' || pg_temp.t('cg') || '%|Beto', true, 'P0002'),
  ('de «Todos» a una lista', null, format(usan, false, pg_temp.lista('cg uro') -> 'servicios', pg_temp.lista('todos')),
    format(dias, pg_temp.abiertos('7:vespertino'), jsonb_build_object('abiertos', abrio)), format(usan, true, null, pg_temp.lista('cg uro')),
    format(usan, false, pg_temp.lista('cg uro') -> 'servicios', pg_temp.lista('todos')), 'servicios|{"todos": true, "servicios": []}|Beto', true, 'P0002'),
  ('quitar la sala', null, quita, format(nom, pg_temp.t('propia-a'), 'Otra', '{"nombre": "Propia"}'), rest, quita, 'quitada|false|Beto', false, 'P0002'),
  ('restaurar la sala', quita, rest, format(nom, pg_temp.t('sala-a'), 'Otra', '{"nombre": "Colegiada"}'), quita, rest, 'quitada|%|Beto', false, 'P0002'),
  ('cerrar por fecha', null, format(cie, d + 21, 'Fumigación', '{"cierre": null}'), format(cie, d + 22, 'Otro día', '{"cierre": null}'),
    format(cie, d + 21, 'Junta', '{"cierre": {"motivo": "Fumigación"}}'), format(cie, d + 21, 'Fumigación', '{"cierre": {"motivo": "Junta"}}'),
    'cierre|{"motivo": "Junta"}|Beto', true, 'P0002'),
  ('cerrar por fecha, y lo quitan', null, format(cie, d + 21, 'Fumigación', '{"cierre": null}'), format(ofr, true, '{"ofrece": false}'),
    format(qci, d + 21, '{"cierre": {"motivo": "Fumigación"}}'), format(cie, d + 21, 'Fumigación', '{"cierre": null}'), 'cierre|-|Beto', true, 'P0002'),
  -- Cerrarla otra vez es otro renglón: también se dice.
  ('quitar un cierre', format('select pg_temp.guardar(''cierre'', (%s ->> ''excepcion_id'')::uuid)', substr(format(cie, d + 21, 'Fumigación', '{"cierre": null}'), 8)),
    'select app.fn_ms_quitar_cierre(pg_temp.t(''cierre''), {V}, ''{"cierre": {"motivo": "Fumigación"}}'', {K})', format(cie, d + 22, 'Otro día', '{"cierre": null}'),
    format(cie, d + 21, 'Junta', '{"cierre": null}'), format(qci, d + 21, '{"cierre": {"motivo": "Junta"}}'), 'cierre|{"motivo": "Junta"}|Beto', true, 'P0002'),
  ('ofrecer', null, format(ofr, true, '{"ofrece": false}'), format(cie, d + 22, 'Otro día', '{"cierre": null}'), format(ofr, false, '{"ofrece": true}'),
    format(ofr, true, '{"ofrece": false}'), 'ofrece|false|Beto', true, 'P0002'),
  ('festivo', null, format(fes, d, 'De Ana', '{"festivo": null}'), format(fes, d + 1, 'Otro día', '{"festivo": null}'),
    format(fes, d, 'De Beto', '{"festivo": {"cambio": "agregado", "nombre": "De Ana"}}'), format(fes, d, 'De Ana', '{"festivo": {"cambio": "agregado", "nombre": "De Beto"}}'),
    'festivo|{"cambio": "agregado", "nombre": "De Beto"}|Beto', false, 'suyo'),
  ('festivo, y lo anulan', null, format(fes, d, 'De Ana', '{"festivo": null}'), format(fes, d + 1, 'Otro día', '{"festivo": null}'),
    format(afe, d, '{"festivo": {"cambio": "agregado", "nombre": "De Ana"}}'), format(fes, d, 'De Ana', '{"festivo": null}'), 'festivo|-|Beto', false, 'suyo'),
  ('anular festivo', format('select pg_temp.guardar(''festivo'', %s)', substr(format(fes, d, 'De Ana', '{"festivo": null}'), 8)),
    'select app.fn_anular_festivo(pg_temp.t(''festivo''), 1, ''{"festivo": {"cambio": "agregado", "nombre": "De Ana"}}'', {K})', format(fes, d + 1, 'Otro día', '{"festivo": null}'),
    format(fes, d, 'De Beto', '{"festivo": null}'), format(afe, d, '{"festivo": {"cambio": "agregado", "nombre": "De Beto"}}'),
    'festivo|{"cambio": "agregado", "nombre": "De Beto"}|Beto', false, 'P0002');
  -- Apagado, estos solo rechazan (conflicto_version): reciben la versión, o ahí no se puede poner lo mío encima.
  update casos set con_version = guarda like '%{V}%' and n <> 'volver al horario del hospital'
    or n like '%completar_codigo%' or n = 'cerrar por fecha' or n = 'anular festivo';
  update casos set con_version = false where n = 'festivo, y lo anulan';
end $$;
grant select on casos to authenticated;
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
do $$
declare
  c record;
  quien text;
  q text;
  r text;
  n bigint;
  de text;
  si boolean;
begin
  for c in select * from casos loop
    foreach quien in array case when c.modera then array['ana', 'dora'] else array['ana'] end loop
      de := c.n || ' · ' || quien;
      begin
        q := pg_temp.con(c.guarda, quote_literal(pg_temp.k('repetir')), '1');
        perform pg_temp.soy(quien);
        if c.antes is not null then
          perform pg_temp.contesta(pg_temp.con(c.antes));
        end if;
        n := pg_temp.escrito();
        r := pg_temp.contesta(q);
        assert pg_temp.escrito() > n, de || ': la primera vez guarda';
        -- 1. Nadie cambió nada.
        n := pg_temp.escrito();
        assert pg_temp.sin_marca(pg_temp.contesta(q)) = pg_temp.sin_marca(r), de || ': contesta lo mismo: ' || pg_temp.contesta(q);
        assert pg_temp.escrito() = n, de || ': repetir sin cambios no escribe';
        -- 2. Otro dato.
        perform pg_temp.soy('beto');
        perform pg_temp.contesta(pg_temp.con(c.otro));
        perform pg_temp.soy(quien);
        n := pg_temp.escrito();
        assert pg_temp.choque(q) = 'guardó', de || ': otro dato no choca: ' || pg_temp.choque(q);
        assert pg_temp.escrito() = n, de || ': tampoco escribe';
        -- 6. La vecina, con la misma clave.
        perform pg_temp.soy('carla');
        assert coalesce(pg_temp.falla(replace(q, ', 1, ', ', null, ')) ->> 'codigo', 'suyo') = c.vecina, de || ': vecina ' || c.vecina;
        perform pg_temp.soy(quien);
        assert pg_temp.choque(q) = 'guardó' and pg_temp.escrito() = n, de || ': lo de la vecina no cuenta';
        if c.choque is not null then
          -- 3. Ese dato.
          perform pg_temp.soy('beto');
          perform pg_temp.contesta(pg_temp.con(c.mismo));
          perform pg_temp.soy(quien);
          n := pg_temp.escrito();
          assert pg_temp.choque(q) like c.choque, de || ': choca: ' || pg_temp.choque(q);
          -- 5. Apagado.
          perform pg_temp.interruptor(false);
          assert pg_temp.choque(q) like case when c.con_version then 'PT409' else c.choque end, de || ': apagado: ' || pg_temp.choque(q);
          assert not c.con_version or pg_temp.falla(q) ->> 'pista' = 'conflicto_version', de || ': apagado, con su pista';
          assert pg_temp.escrito() = n + 1, de || ': ninguna de las dos escribe (solo cambió el interruptor)';
          perform pg_temp.interruptor(true);
          -- 4. El mismo valor, puesto por Beto.
          perform pg_temp.soy('beto');
          perform pg_temp.contesta(pg_temp.con(c.regresa));
          perform pg_temp.soy(quien);
          n := pg_temp.escrito();
          assert pg_temp.choque(q) = 'guardó' and pg_temp.escrito() = n, de || ': el mismo valor no choca: ' || pg_temp.choque(q);
        end if;
        raise exception 'otro caso' using errcode = 'QX000';
      exception when sqlstate 'QX000' then
        null;
      end;
      -- Apagado desde el principio: repetir sin cambios es «listo» sin escribir; tras lo de Beto, no.
      if c.choque is not null then
        begin
          de := c.n || ' · apagado · ' || quien;
          perform pg_temp.soy(quien);
          if c.antes is not null then
            perform pg_temp.contesta(pg_temp.con(c.antes));
          end if;
          perform pg_temp.interruptor(false);
          r := pg_temp.contesta(pg_temp.con(c.guarda, quote_literal(pg_temp.k('apagado'))));
          n := pg_temp.escrito();
          q := pg_temp.con(c.guarda, quote_literal(pg_temp.k('apagado')), '1');
          assert pg_temp.sin_marca(pg_temp.contesta(q)) = pg_temp.sin_marca(r) and pg_temp.escrito() = n, de || ': repetir sin cambios: ' || pg_temp.contesta(q);
          perform pg_temp.interruptor(true);
          perform pg_temp.soy('beto');
          perform pg_temp.contesta(pg_temp.con(c.mismo));
          perform pg_temp.interruptor(false);
          perform pg_temp.soy(quien);
          n := pg_temp.escrito();
          assert pg_temp.choque(q) like case when c.con_version then 'PT409' else c.choque end, de || ': ' || pg_temp.choque(q);
          -- Sin la versión, dice qué hay (menos donde apagado no se puede poner lo mío encima).
          assert pg_temp.choque(replace(q, ', 1, ', ', null, ')) in ('PT409', pg_temp.choque(q)) or pg_temp.choque(replace(q, ', 1, ', ', null, ')) like c.choque, de;
          assert pg_temp.escrito() = n, de || ': no escribe';
          raise exception 'otro caso' using errcode = 'QX000';
        exception when sqlstate 'QX000' then
          null;
        end;
        -- Sin lo visto, encendido y apagado.
        foreach si in array '{t,f}'::boolean[] loop
          begin
            de := c.n || ' · sin lo visto · ' || si || ' · ' || quien;
            perform pg_temp.soy(quien);
            if c.antes is not null then
              perform pg_temp.contesta(pg_temp.con(c.antes));
            end if;
            perform pg_temp.interruptor(si);
            q := pg_temp.con(pg_temp.sin_visto(c.guarda), quote_literal(pg_temp.k('sin visto')));
            r := pg_temp.contesta(q);
            n := pg_temp.escrito();
            assert pg_temp.sin_marca(pg_temp.contesta(q)) = pg_temp.sin_marca(r) and pg_temp.escrito() = n, de || ': repetir sin cambios: ' || pg_temp.choque(q);
            perform pg_temp.interruptor(true);
            perform pg_temp.soy('beto');
            perform pg_temp.contesta(pg_temp.con(c.mismo));
            perform pg_temp.interruptor(si);
            perform pg_temp.soy(quien);
            n := pg_temp.escrito();
            assert pg_temp.choque(q) like c.choque or not si and pg_temp.choque(q) = 'PT409', de || ': ' || pg_temp.choque(q);
            assert pg_temp.escrito() = n, de || ': no escribe';
            raise exception 'otro caso' using errcode = 'QX000';
          exception when sqlstate 'QX000' then
            null;
          end;
        end loop;
      end if;
    end loop;
  end loop;
end $$;
reset role;

rollback;
