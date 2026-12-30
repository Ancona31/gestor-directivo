-- 1498 · Corregir el procedimiento de una cirugía ya programada. Lo hacen quien la programó, el jefe y su suplente, hasta que se
-- cierra; queda qué decía, quién y cuándo. En «Mi servicio» y en la mesa. Con dos hospitales (lib/quirofano_dos_personas.sql):
-- Ana (jefa) y Beto (suplente) en A, con Dora, que modera, y Dani, jefe de Cirugía General; Carla, la vecina, en B. Todo ficticio.
begin;
\ir lib/quirofano_dos_personas.sql
\ir lib/quirofano_mover.sql
\ir lib/quirofano_dora.sql

select pg_temp.guardar('cx' || n, pg_temp.externa('a', n, '47.09', 'Apéndice abierta')) from generate_series(1, 3) n;
select pg_temp.guardar('cxb', pg_temp.externa('b', 5, '47.09', 'Apéndice abierta'));
select pg_temp.soy('ana');
select pg_temp.guardar('p1', (app.fn_ms_programar('cirugia', pg_temp.t('cx1'), pg_temp.t('propia-a'), pg_temp.dia('ua'), 'matutino', 1::smallint) ->> 'programacion_id')::uuid);
select pg_temp.soy('beto');
select pg_temp.guardar('p2', (app.fn_ms_programar('cirugia', pg_temp.t('cx2'), pg_temp.t('propia-a'), pg_temp.dia('ua'), 'vespertino', 1::smallint) ->> 'programacion_id')::uuid);
select pg_temp.soy('carla');
select pg_temp.guardar('pb', (app.fn_ms_programar('cirugia', pg_temp.t('cxb'), pg_temp.t('propia-b'), pg_temp.dia('ub'), 'matutino', 1::smallint) ->> 'programacion_id')::uuid);

-- En la mesa: una de Ortopedia (la puso Dora) y dos de servicios que solo usan la colegiada (una la puso Dora; la otra, nadie de aquí).
insert into public.cirugias_otros_servicios (id, unidad_id, servicio_id, servicio_hospital_id, paciente_nombre, procedimiento_cie9, procedimiento_texto)
  select pg_temp.guardar('otro' || n, gen_random_uuid()), pg_temp.k('ua'), pg_temp.k('sa'), h.id, 'Paciente Ficticio', '47.09', 'Apéndice abierta'
    from generate_series(1, 2) n, (select x.id from public.servicios_hospital x
     where x.unidad_id = pg_temp.k('ua') and x.servicio_argus_id is null and x.quitado_en is null order by x.nombre limit 1) h;
insert into public.programaciones_quirofano (id, unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, inicio, fin,
    cirugia_id, cirugia_otro_id, estado, espacio, origen, programada_por, colocada_por)
  select pg_temp.guardar(x.n, gen_random_uuid()), pg_temp.k('ua'), pg_temp.k('sa'), x.sh, pg_temp.t('sala-a'), pg_temp.dia('ua') + x.d,
         'matutino', (pg_temp.dia('ua') + x.d + time '08:00') at time zone z, (pg_temp.dia('ua') + x.d + time '09:00') at time zone z,
         x.cx, x.otro, 'propuesta', 1, 'apartado', x.quien, x.quien
    from app.zona_horaria_unidad(pg_temp.k('ua')) z,
         lateral (select 'm3' as n, 0 as d, (select h.id from public.servicios_hospital h where h.servicio_argus_id = pg_temp.k('sa')) as sh,
                         pg_temp.t('cx3') as cx, null::uuid as otro, pg_temp.k('p-dora') as quien
                  union all select 'o' || n, n, o.servicio_hospital_id, null, o.id, case n when 1 then pg_temp.k('p-dora') end
                    from generate_series(1, 2) n join public.cirugias_otros_servicios o on o.id = pg_temp.t('otro' || n)) x;

-- Eva y Beto, con su celular.
insert into auth.users (id, is_anonymous) select pg_temp.k(x), true from unnest(array['cel-eva', 'cel-beto']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
  values (pg_temp.k('p-eva'), pg_temp.k('ua'), pg_temp.k('sa'), 'medico_base', 'Eva');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  values (pg_temp.k('p-eva'), pg_temp.k('ua'), pg_temp.k('sa'), '814600007');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, compartida, origen, recordado)
  select pg_temp.k('cel-' || x), pg_temp.k('sa'), pg_temp.k('ua'), 'personal', pg_temp.k('p-' || x), true, false, 'pin', true
    from unnest(array['eva', 'beto']) x;

create function pg_temp.op(n text) returns text language sql security definer as $$
  select coalesce((select procedimiento_planeado_cie9 || '|' || procedimiento_planeado_texto from public.cirugias where id = pg_temp.t(n)),
                  (select procedimiento_cie9 || '|' || procedimiento_texto from public.cirugias_otros_servicios where id = pg_temp.t(n))) $$;
create function pg_temp.escrito(n text) returns text language sql security definer as $$
  select string_agg(concat_ws('|', x.antes_cie9, x.antes_texto, x.quedo_cie9, x.quedo_texto, k.nombre_completo), ' / ' order by x.corregido_en, x.quedo_cie9)
    from public.procedimiento_correcciones x join public.personal k on k.id = x.corregido_por
   where coalesce(x.cirugia_id, x.cirugia_otro_id) = pg_temp.t(n) $$;
create function pg_temp.ve(n text, p_ver boolean default true) returns jsonb language sql security definer as $$
  select app.mesa_cirugia_json(p, p_ver) from public.programaciones_quirofano p where p.id = pg_temp.t(n) $$;
create function pg_temp.huella() returns text language sql security definer as
  $$ select app.quirofano_version(pg_temp.dia('ua'), pg_temp.dia('ua') + 6) $$;
create function pg_temp.pide(f text, n text, cie9 text, texto text, visto text default '47.09|Apéndice abierta', clave uuid default null)
returns text language sql as $$
  select format('select app.%I(%L, %L, %L, %L, %L)', f, pg_temp.t(n), cie9, texto,
                jsonb_build_object('operacion', jsonb_build_object('codigo', split_part(visto, '|', 1), 'texto', split_part(visto, '|', 2))), clave) $$;
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
-- 1. En «Mi servicio».
do $$
declare
  ms constant text := 'fn_corregir_procedimiento';
  h text;
  r jsonb;
begin
  perform pg_temp.soy('ana');
  h := pg_temp.huella();
  assert pg_temp.ve('p1') -> 'correccion' = 'null' and (pg_temp.ve('p1') ->> 'laProgramaste')::boolean
         and not (pg_temp.ve('p2') ->> 'laProgramaste')::boolean, pg_temp.ve('p1')::text;
  -- El suplente corrige la de Ana.
  perform pg_temp.soy('beto');
  execute pg_temp.pide(ms, 'p1', '47.01', 'Por laparoscopia', clave => pg_temp.k('c1')) into r;
  assert (r ->> 'cambio')::boolean and pg_temp.op('cx1') = '47.01|Por laparoscopia', r::text;
  assert pg_temp.escrito('cx1') = '47.09|Apéndice abierta|47.01|Por laparoscopia|Beto', pg_temp.escrito('cx1');
  -- La misma clave, o lo mismo que ya dice: no se escribe otra vez.
  execute pg_temp.pide(ms, 'p1', '47.01', 'Por laparoscopia', clave => pg_temp.k('c1')) into r;
  assert (r ->> 'cambio')::boolean;
  execute pg_temp.pide(ms, 'p1', '47.01', 'Por laparoscopia', '47.01|Por laparoscopia') into r;
  assert not (r ->> 'cambio')::boolean and pg_temp.escrito('cx1') not like '%/%', pg_temp.escrito('cx1');
  -- Ana la tenía abierta de antes: se le dice lo que hay; «poner la mía» entra.
  perform pg_temp.soy('ana');
  assert pg_temp.choque(pg_temp.pide(ms, 'p1', '47.19', 'Incidental'))
         = 'operacion|{"texto": "Por laparoscopia", "codigo": "47.01"}|Beto', pg_temp.choque(pg_temp.pide(ms, 'p1', '47.19', 'Incidental'));
  execute pg_temp.pide(ms, 'p1', '47.19', 'Incidental', '47.01|Por laparoscopia');
  assert pg_temp.op('cx1') = '47.19|Incidental' and pg_temp.escrito('cx1') like '%/%', pg_temp.escrito('cx1');
  assert pg_temp.huella() <> h;
  -- Lo que se manda.
  assert pg_temp.falla(pg_temp.pide(ms, 'p1', '99.99', 'No está', '47.19|Incidental')) ->> 'pista' = 'procedimiento';
  assert pg_temp.falla(pg_temp.pide(ms, 'p1', '47.09', '', '47.19|Incidental')) ->> 'codigo' = '22023';
  assert pg_temp.falla(format('select app.fn_corregir_procedimiento(%L, ''47.09'', ''Sin decir qué veía'', null)', pg_temp.t('p1'))) ->> 'pista' = 'visto';
  -- La vecina y el jefe de otro servicio no la encuentran; la suya, sí.
  perform pg_temp.soy('dani');
  assert pg_temp.no_la_ve(pg_temp.pide(ms, 'p1', '47.09', 'De Dani'));
  perform pg_temp.soy('carla');
  assert pg_temp.no_la_ve(pg_temp.pide(ms, 'p1', '47.09', 'De Carla')) and pg_temp.no_la_ve(pg_temp.pide('fn_mesa_corregir_procedimiento', 'p1', '47.09', 'De Carla'));
  execute pg_temp.pide(ms, 'pb', '47.01', 'De Carla');
  assert pg_temp.op('cxb') = '47.01|De Carla' and pg_temp.escrito('cxb') = '47.09|Apéndice abierta|47.01|De Carla|Carla', pg_temp.escrito('cxb');
  -- Cada quien lee lo de su servicio, y nadie escribe ni borra en la tabla.
  assert (select count(*) = 1 and bool_and(unidad_id = pg_temp.k('ub')) from public.procedimiento_correcciones);
  assert pg_temp.falla('delete from public.procedimiento_correcciones') ->> 'codigo' = '42501';
end $$;
reset role;

-- 2. Beto ya no suple: corrige la que programó, no la de Ana. Eva, ninguna.
set local session_replication_role = replica;
update public.suplencias_jefatura set hasta = current_date - 1 where personal_id = pg_temp.k('p-beto');
set local session_replication_role = origin;
set local role authenticated;
do $$
declare ms constant text := 'fn_corregir_procedimiento';
begin
  perform pg_temp.soy('cel-beto');
  assert (pg_temp.ve('p2') ->> 'laProgramaste')::boolean;
  execute pg_temp.pide(ms, 'p2', '47.01', 'Por laparoscopia');
  assert pg_temp.op('cx2') = '47.01|Por laparoscopia', pg_temp.op('cx2');
  assert pg_temp.falla(pg_temp.pide(ms, 'p1', '47.09', 'De Beto', '47.19|Incidental')) ->> 'codigo' = '42501';
  perform pg_temp.soy('cel-eva');
  assert pg_temp.falla(pg_temp.pide(ms, 'p2', '47.09', 'De Eva', '47.01|Por laparoscopia')) ->> 'codigo' = '42501';
end $$;

-- 3. En la mesa.
do $$
declare
  mesa constant text := 'fn_mesa_corregir_procedimiento';
  c jsonb;
begin
  -- Quien la puso, aunque la cirugía sea de un servicio que solo usa la colegiada.
  perform pg_temp.soy('dora');
  execute pg_temp.pide(mesa, 'o1', '47.01', 'Por laparoscopia');
  c := pg_temp.ve('o1') -> 'correccion';
  assert pg_temp.op('otro1') = '47.01|Por laparoscopia' and c ->> 'codigo' = '47.09' and c ->> 'texto' = 'Apéndice abierta'
         and c ->> 'por' = 'Dora' and (c ->> 'en')::timestamptz is not null, c::text;
  assert pg_temp.ve('o1', false) -> 'correccion' = 'null', 'solo a quien ve a su paciente';
  -- La que no puso ni es de su servicio, no.
  assert pg_temp.no_la_ve(pg_temp.pide(mesa, 'o2', '47.01', 'De Dora'));
  -- La jefa de Ortopedia, la de su servicio; el jefe de otro, no.
  perform pg_temp.soy('dani');
  assert pg_temp.no_la_ve(pg_temp.pide(mesa, 'm3', '47.01', 'De Dani'));
  perform pg_temp.soy('ana');
  execute pg_temp.pide(mesa, 'm3', '47.01', 'De Ana');
  assert pg_temp.op('cx3') = '47.01|De Ana' and pg_temp.escrito('cx3') = '47.09|Apéndice abierta|47.01|De Ana|Ana', pg_temp.escrito('cx3');
  assert not exists (select from public.procedimiento_correcciones where cirugia_otro_id is not null), 'lo de otros servicios se ve en la mesa';
  perform pg_temp.soy('carla');
  assert pg_temp.no_la_ve(pg_temp.pide(mesa, 'o1', '47.09', 'De Carla'));
end $$;
reset role;

-- Qué hay que revisar: solo si ya hay pedido, o su hoja ya se imprimió. Que falte elegirlo no cuenta, ni lo de la vecina.
do $$
declare nada constant jsonb := '{"hoja": false, "material": false}';
begin
  update public.cirugias set requiere_material = true where id in (pg_temp.t('cx3'), pg_temp.t('cxb'));
  assert pg_temp.ve('m3') -> 'protocolo' -> 'falta' ? 'Falta elegir el material', pg_temp.ve('m3')::text;
  assert pg_temp.ve('m3') -> 'revisar' = nada and pg_temp.ve('o1') -> 'revisar' = nada, pg_temp.ve('m3')::text;
  insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, nombre, estado)
    select c.unidad_id, c.servicio_id, 'externa', c.id, 'Clavos ficticios', 'solicitado' from public.cirugias c where c.id = pg_temp.t('cxb');
  insert into public.impresos_quirofano (unidad_id, servicio_id, tipo, fecha, cirugia_id, contenido)
    select c.unidad_id, c.servicio_id, 'hoja_quirurgica', pg_temp.dia('ub'), c.id, '{}' from public.cirugias c where c.id = pg_temp.t('cxb');
  assert pg_temp.ve('pb') -> 'revisar' = '{"hoja": true, "material": true}' and pg_temp.ve('m3') -> 'revisar' = nada;
  assert pg_temp.ve('pb', false) -> 'revisar' = 'null', 'solo a quien ve a su paciente';
  insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, nombre, estado, confirmada_en, confirmada_via)
    select c.unidad_id, c.servicio_id, 'externa', c.id, 'Clavos ficticios', 'confirmado', now(), 'proveedor' from public.cirugias c where c.id = pg_temp.t('cx3');
  assert pg_temp.ve('m3') -> 'revisar' = '{"hoja": false, "material": true}', pg_temp.ve('m3')::text;
  update public.solicitudes_material set anulada_en = now() where cirugia_id = pg_temp.t('cx3');
  assert pg_temp.ve('m3') -> 'revisar' = nada, 'el anulado no cuenta';
end $$;

-- 4. Hasta que se cierra: operada o suspendida, ya no. Y lo escrito no se cambia.
set local session_replication_role = replica;
update public.cirugias set estado = 'realizada', cerrada_en = now() where id = pg_temp.t('cx1');
update public.programaciones_quirofano set liberada_en = now(), liberada_motivo = 'suspendida' where id = pg_temp.t('p2');
update public.cirugias set estado = 'suspendida', programacion_actual_id = null where id = pg_temp.t('cx2');
set local session_replication_role = origin;
do $$
begin
  assert pg_temp.falla('update public.procedimiento_correcciones set antes_texto = ''Otra cosa''') is not null;
end $$;
set local role authenticated;
do $$
begin
  perform pg_temp.soy('ana');
  assert pg_temp.falla(pg_temp.pide('fn_corregir_procedimiento', 'p1', '47.09', 'Tarde', '47.19|Incidental')) ->> 'pista' = 'estado';
  assert pg_temp.falla(pg_temp.pide('fn_corregir_procedimiento', 'p2', '47.09', 'Tarde', '47.01|Por laparoscopia')) ->> 'pista' = 'estado';
end $$;
rollback;
