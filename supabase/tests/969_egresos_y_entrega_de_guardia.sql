-- Pruebas de 0969 (v1; Ángel en staging, 12 dic): el egreso directo cuenta en «Cómo va la guardia»
-- (la guardia en turno cuando ocurrió) y la entrega de guardia conserva al posoperado, la prealta y
-- el egreso de su guardia aunque el paciente ya se haya ido; la urgencia de Quirófano cuenta como
-- cirugía. Dos unidades: la vecina no ve ni cuenta nada. Vale a cualquier hora: las horas se
-- calculan del relevo que se entrega ahora.
begin;
\ir lib/computadora_del_piso.sql
-- Como en 331: la franja de 05:00 a 07:00 (la que recibió ya entrega) queda fuera de esta prueba.
create or replace function app.abre_el_relevo_siguiente(p_servicio uuid, p_dia date) returns timestamptz
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select 'infinity'::timestamptz
$$;
create or replace function app.inicio_entrega(p_servicio uuid, p_corte date) returns timestamptz
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select '-infinity'::timestamptz
$$;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create or replace function pg_temp.g(servicio uuid, nombre text) returns uuid
language sql as $$ select id from public.guardias g where g.servicio_id = servicio and g.nombre = $2 $$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.ingresar(nombre text, nss text, cama text, cuando timestamptz,
                                            via public.via_ingreso default 'urgencias', tratante uuid default null)
returns uuid language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => via, p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura',
    p_cama => cama, p_requiere_protocolo => false, p_ingreso_en => cuando, p_medico_tratante_id => tratante,
    p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.egresar(est uuid, cuando timestamptz default null) returns jsonb
language sql as $$
  select app.fn_egresar_censo(p_estancia => est, p_tipo => 'alta', p_medio => 'propios_medios',
                              p_pendientes => 'no_aplican', p_egreso_en => cuando)
$$;
-- Los ids de una sección de la entrega.
create or replace function pg_temp.seccion(e jsonb, clave text) returns uuid[]
language sql as $$
  select coalesce(array_agg((p ->> 'estancia_id')::uuid), '{}')
    from jsonb_array_elements(e -> 'secciones') s, jsonb_array_elements(s -> 'pacientes') p
   where s ->> 'clave' = clave
$$;
create or replace function pg_temp.paciente(e jsonb, clave text, est uuid) returns jsonb
language sql as $$
  select p from jsonb_array_elements(e -> 'secciones') s, jsonb_array_elements(s -> 'pacientes') p
   where s ->> 'clave' = clave and (p ->> 'estancia_id')::uuid = est
$$;
create or replace function pg_temp.ids(lista jsonb) returns uuid[]
language sql as $$ select coalesce(array_agg((x ->> 'estancia_id')::uuid), '{}') from jsonb_array_elements(lista) x $$;
-- Pasa a prealta (como lo dejaría «Prealta (24 h)») y su historial se lleva al instante dado: la
-- base sella el cambio de estado con la hora de ahora.
create or replace function pg_temp.prealta(est uuid, cuando timestamptz) returns void
language sql security definer as $$
  update public.estancia_estados set desde = least(desde, cuando - interval '1 minute')
   where estancia_id = est and hasta is null;
  update public.estancias set estado = 'prealta', estado_manual = true,
                              prealta_hasta = cuando + interval '24 hours'
   where id = est;
  update public.estancia_estados set hasta = cuando
   where estancia_id = est and estado <> 'prealta' and hasta > cuando;
  update public.estancia_estados set desde = cuando
   where estancia_id = est and estado = 'prealta' and hasta is null;
$$;

insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000966a1', 'Hospital egresos A'),
  ('00000000-0000-0000-0000-0000000966a2', 'Hospital egresos B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000966b1', '00000000-0000-0000-0000-0000000966a1', 'Ortopedia egresos A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000966b2', '00000000-0000-0000-0000-0000000966a2', 'Ortopedia egresos B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 10, '{"censo": {"entrega_hora_corte": "19:00"}}'
  from public.servicios where id::text like '00000000-0000-0000-0000-0000000966b%';
insert into public.camas (unidad_id, servicio_id, identificador, orden)
select s.unidad_id, s.id, (600 + n)::text, n
  from public.servicios s, generate_series(1, 6) n where s.id::text like '00000000-0000-0000-0000-0000000966b%';
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-000000096' || n)::uuid, true from generate_series(691, 692) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000966e1', '00000000-0000-0000-0000-0000000966a1', '00000000-0000-0000-0000-0000000966b1', 'residente', 'Res Egresos A'),
  ('00000000-0000-0000-0000-0000000966e2', '00000000-0000-0000-0000-0000000966a2', '00000000-0000-0000-0000-0000000966b2', 'residente', 'Res Egresos B'),
  ('00000000-0000-0000-0000-0000000966c1', '00000000-0000-0000-0000-0000000966a1', '00000000-0000-0000-0000-0000000966b1', 'medico_base', 'Dr. Base Egresos A'),
  ('00000000-0000-0000-0000-0000000966c2', '00000000-0000-0000-0000-0000000966a2', '00000000-0000-0000-0000-0000000966b2', 'medico_base', 'Dr. Base Egresos B');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
select p.id, p.unidad_id, p.servicio_id, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000966e%';
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
select p.id, p.unidad_id, p.servicio_id, '99896600' || right(p.id::text, 1), null, null from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000966c%';
insert into public.guardias (unidad_id, servicio_id, nombre)
select s.unidad_id, s.id, n from public.servicios s, unnest(array['A', 'B']) n
 where s.id::text like '00000000-0000-0000-0000-0000000966b%';
insert into public.guardia_rotaciones (unidad_id, servicio_id, desde, ancla, orden)
select s.unidad_id, s.id, app.dia_de_guardia(now()) - 1, app.dia_de_guardia(now()),
       array[pg_temp.g(s.id, 'A'), pg_temp.g(s.id, 'B')]
  from public.servicios s where s.id::text like '00000000-0000-0000-0000-0000000966b%';
create temp table relevos as
  select s.id as servicio, r.* from public.servicios s, app.relevo_para(s.id, null, now()) r
   where s.id::text like '00000000-0000-0000-0000-0000000966b%';
insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
select p.unidad_id, p.servicio_id, p.id, r.entrega, app.dia_de_guardia(now()) - 30
  from public.personal p join relevos r on r.servicio = p.servicio_id
 where p.id::text like '00000000-0000-0000-0000-0000000966e%';
-- El periodo de la entrega y la guardia en curso, con la zona de cada unidad.
create temp table esperado as
  select r.servicio, ((r.corte - 1) + time '07:00') at time zone u.zona_horaria as desde,
         (r.corte + time '07:00') at time zone u.zona_horaria as hasta
    from relevos r join public.servicios s on s.id = r.servicio join public.unidades u on u.id = s.unidad_id;
create temp table tok as
  select app.crear_enlace_piso('00000000-0000-0000-0000-0000000966b1') as a,
         app.crear_enlace_piso('00000000-0000-0000-0000-0000000966b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-000000096691', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-000000096692', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert on k to authenticated;
grant select on relevos, esperado to authenticated;

set local role authenticated;

-- ── B: un egreso suyo, para comprobar que A no lo ve ───────────────────────────
select pg_temp.como('00000000-0000-0000-0000-000000096692');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000966e2');
insert into k values ('veb', pg_temp.ingresar('Vecina', '9660000020', '601', now() - interval '3 hours'));
select pg_temp.egresar(pg_temp.k('veb'));

-- ── A: criterio 1. Prealta egresada «ahora» desde el censo ⇒ cuenta en la guardia en curso ──
select pg_temp.como('00000000-0000-0000-0000-000000096691');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000966e1');
insert into k values ('pre', pg_temp.ingresar('Prealta', '9660000011', '601', now() - interval '3 hours'));
select pg_temp.prealta(pg_temp.k('pre'), now() - interval '2 hours');
do $$
declare
  antes jsonb := app.hoy_en_el_piso();
  r jsonb;
  despues jsonb;
begin
  assert not (pg_temp.k('veb') = any (pg_temp.ids(antes #> '{egresos,lista}'))), 'A no ve el egreso de B';
  r := pg_temp.egresar(pg_temp.k('pre'));
  assert (r ->> 'egresado')::boolean, format('egresó: %s', r);
  despues := app.hoy_en_el_piso();
  assert (despues #>> '{egresos,total}')::int = (antes #>> '{egresos,total}')::int + 1,
    format('Cómo va la guardia suma el egreso: %s → %s', antes -> 'egresos', despues -> 'egresos');
  assert pg_temp.k('pre') = any (pg_temp.ids(despues #> '{egresos,lista}')), 'el egresado en la lista';
  assert (select x ->> 'egreso_tipo' from jsonb_array_elements(despues #> '{egresos,lista}') x
           where (x ->> 'estancia_id')::uuid = pg_temp.k('pre')) = 'alta';
  -- Queda registrado: el egreso de hoy del censo también lo trae.
  assert pg_temp.k('pre') = any (pg_temp.ids(app.egresos_de_hoy() -> 'egresos')), 'egresos de hoy';
end $$;

-- ── A: criterio 2. Posquirúrgico de urgencia, prealta y egreso dentro de la guardia que se entrega ──
-- t1 ingresa (posquirúrgico), t2 prealta, t3 egresa (hora declarada). Uno que egresó antes de la
-- guardia («vie») no sale en nada.
do $$
declare
  x esperado;
  fin timestamptz;
  paso interval;
begin
  select * into x from esperado where servicio = '00000000-0000-0000-0000-0000000966b1';
  fin := least(now(), x.hasta) - interval '1 minute';
  paso := (fin - x.desde) / 5;
  insert into k values ('pos', pg_temp.ingresar('Posquirurgico', '9660000012', '602', x.desde + paso,
                                                'posquirurgico', '00000000-0000-0000-0000-0000000966c1'));
  insert into k values ('vie', pg_temp.ingresar('Vieja', '9660000013', '603', x.desde - interval '6 hours'));
  perform pg_temp.egresar(pg_temp.k('vie'), x.desde - interval '1 hour');
end $$;

-- Sin la fila de la cirugía (el ingreso posquirúrgico sin cirugía ligada): el posoperado sí sale.
do $$
declare e jsonb := app.entrega_de_guardia();
begin
  assert pg_temp.k('pos') = any (pg_temp.seccion(e, 'posoperados')), format('posoperado: %s', pg_temp.seccion(e, 'posoperados'));
  assert pg_temp.k('pos') = any (pg_temp.seccion(e, 'ingresos')), 'también es ingreso de la guardia';
  assert pg_temp.paciente(e, 'posoperados', pg_temp.k('pos')) -> 'cirugia_guardia' is null, 'sin cirugía todavía';
end $$;

-- La urgencia de Quirófano (0950) para ese paciente: la cirugía sale en el posoperado y en «Cómo va».
do $$
declare
  x esperado;
  c uuid;
begin
  select * into x from esperado where servicio = '00000000-0000-0000-0000-0000000966b1';
  c := app.fn_solicitar_urgencia(jsonb_build_object('estancia_id', pg_temp.k('pos')),
         jsonb_build_object('diagnostico_cie10', 'S82.2', 'diagnostico_texto', 'Fractura expuesta de tibia derecha',
                            'procedimiento_cie9', '78.17', 'procedimiento_texto', 'Lavado y fijación externa de tibia',
                            'motivo', 'fractura_expuesta', 'cirujano_id', '00000000-0000-0000-0000-0000000966c1',
                            'entrada_en', x.desde + (least(now(), x.hasta) - interval '1 minute' - x.desde) / 10),
         gen_random_uuid());
  insert into k values ('cx', c);
end $$;
do $$
declare
  x esperado;
  e jsonb := app.entrega_de_guardia();
  h jsonb := app.hoy_en_el_piso();
  cxs jsonb;
begin
  select * into x from esperado where servicio = '00000000-0000-0000-0000-0000000966b1';
  assert (pg_temp.paciente(e, 'posoperados', pg_temp.k('pos')) #>> '{cirugia_guardia,cirugia_id}')::uuid = pg_temp.k('cx'),
    format('la cirugía de urgencia en el posoperado: %s', pg_temp.paciente(e, 'posoperados', pg_temp.k('pos')) -> 'cirugia_guardia');
  assert pg_temp.paciente(e, 'posoperados', pg_temp.k('pos')) #>> '{cirugia_guardia,procedimiento}' = 'Lavado y fijación externa de tibia';
  assert array_length(pg_temp.seccion(e, 'posoperados'), 1) = 1, 'uno por paciente';
  -- «Cómo va la guardia» la cuenta en la guardia en que entró (la en curso o, si ya se debe, la pasada).
  cxs := case when x.desde = app.guardia_desde() then h -> 'cirugias_hoy' else h #> '{guardia_anterior,cirugias}' end;
  assert pg_temp.k('cx') in (select (c ->> 'cirugia_id')::uuid from jsonb_array_elements(cxs -> 'lista') c),
    format('cirugía de urgencia en Cómo va la guardia: %s', cxs);
  assert (cxs ->> 'programadas')::int >= 1 and (cxs ->> 'por_operar')::int >= 1, cxs::text;
end $$;

-- Prealta y egreso por mejoría dentro de la guardia (hora declarada).
do $$
declare
  x esperado;
  fin timestamptz;
  paso interval;
  r jsonb;
begin
  select * into x from esperado where servicio = '00000000-0000-0000-0000-0000000966b1';
  fin := least(now(), x.hasta) - interval '1 minute';
  paso := (fin - x.desde) / 5;
  perform pg_temp.prealta(pg_temp.k('pos'), x.desde + 2 * paso);
  -- Su urgencia se cierra antes: con la cirugía abierta no egresa (1464).
  perform app.fn_cerrar_cirugia(pg_temp.k('cx'), jsonb_build_object('fue_la_planeada', true, 'complicaciones', false, 'sangrado_ml', 50,
    'mayor', true, 'herida', 'limpia', 'material', '[]'::jsonb, 'sale', 'prealta', 'cirujano_id', '00000000-0000-0000-0000-0000000966c1',
    'entrada', x.desde + paso / 2, 'salida', x.desde + paso), 'mano', gen_random_uuid());
  r := pg_temp.egresar(pg_temp.k('pos'), x.desde + 3 * paso);
  assert (r ->> 'egresado')::boolean, r::text;
end $$;
do $$
declare
  e jsonb := app.entrega_de_guardia();
  eg jsonb := app.egresos_de_la_guardia();
  todos uuid[];
begin
  assert pg_temp.k('pos') = any (pg_temp.seccion(e, 'posoperados')), 'el posoperado sigue aunque ya egresó';
  assert pg_temp.k('pos') = any (pg_temp.seccion(e, 'prealtas')), format('la prealta sigue: %s', pg_temp.seccion(e, 'prealtas'));
  assert pg_temp.k('pos') = any (pg_temp.seccion(e, 'ingresos'));
  assert pg_temp.paciente(e, 'prealtas', pg_temp.k('pos')) #>> '{egreso,egreso_tipo}' = 'alta', 'dice que ya egresó';
  assert pg_temp.k('pos') = any (pg_temp.ids(eg -> 'egresos')), 'el egreso de su guardia';
  -- El que egresó antes de la guardia no es de esta entrega.
  select array_agg(distinct i) into todos
    from jsonb_array_elements(e -> 'secciones') s, jsonb_array_elements(s -> 'pacientes') p,
         lateral (select (p ->> 'estancia_id')::uuid) z (i);
  assert not (pg_temp.k('vie') = any (todos)), 'el egreso de otra guardia no sale';
  assert not (pg_temp.k('vie') = any (pg_temp.ids(eg -> 'egresos'))), 'ni en los egresos de la entrega';
  assert not (pg_temp.k('veb') = any (todos)) and not (pg_temp.k('veb') = any (pg_temp.ids(eg -> 'egresos'))),
    'nada de B';
  assert not (pg_temp.k('vie') = any (pg_temp.ids(app.hoy_en_el_piso() #> '{egresos,lista}'))),
    'Cómo va la guardia no cuenta el egreso de otra guardia';
end $$;

-- ── B no ve ni cuenta nada de A ─────────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-000000096692');
do $$
declare
  e jsonb := app.entrega_de_guardia();
  h jsonb := app.hoy_en_el_piso();
  todos uuid[];
begin
  select coalesce(array_agg(distinct (p ->> 'estancia_id')::uuid), '{}') into todos
    from jsonb_array_elements(e -> 'secciones') s, jsonb_array_elements(s -> 'pacientes') p;
  assert not (todos && array[pg_temp.k('pre'), pg_temp.k('pos'), pg_temp.k('vie')]), format('B ve a A: %s', todos);
  assert pg_temp.ids(h #> '{egresos,lista}') = array[pg_temp.k('veb')], format('B solo cuenta su egreso: %s', h -> 'egresos');
  assert (h #>> '{egresos,total}')::int = 1;
  assert not exists (select from jsonb_array_elements(h #> '{cirugias_hoy,lista}') c
                      where (c ->> 'cirugia_id')::uuid = pg_temp.k('cx')), 'B no cuenta la urgencia de A';
  assert coalesce(jsonb_array_length(h #> '{guardia_anterior,cirugias,lista}'), 0) = 0;
  assert not (pg_temp.k('pos') = any (pg_temp.ids(app.egresos_de_la_guardia() -> 'egresos')));
end $$;
rollback;
