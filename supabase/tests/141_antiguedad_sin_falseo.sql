-- Pruebas de 0140–0142 (la antigüedad no se puede falsear; anular en vez de borrar; alerta de
-- pendientes antiguos). Adversarias: un residente autenticado intenta reiniciar el contador por
-- cada vía y debe fracasar o dejar rastro visible para el jefe.
-- Sin depender de la hora del día: lo "viejo" se fabrica con fechas relativas a now() (filas
-- insertadas por el dueño con creado_en en el pasado o envejecidas con el disparador apagado,
-- dentro de esta transacción que se deshace); las comparaciones son contra la propia fila.
begin;
\ir lib/computadora_del_piso.sql
set constraints all immediate;
-- Alta de personal en dos sentencias (persona y datos propios): se comprueba al confirmar (0171).
set constraints public.datos_propios deferred;

create or replace function pg_temp.error_de(consulta text) returns text
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return sqlstate || ': ' || sqlerrm;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
create or replace function pg_temp.ingresar(nombre text, nss text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1960OR', p_diagnostico_texto => 'Fractura') ->> 'estancia_id')::uuid
$$;
-- Un pendiente "viejo" agregado a mano por alguien (lo inserta el dueño con creado_en en el pasado).
create or replace function pg_temp.viejo(estancia uuid, t public.tipo_pendiente, texto text, hace interval, por uuid)
returns uuid language sql as $$
  -- 0640: lo escrito a mano lleva `escrito` (el origen real); los de la lista de «Agregar pendiente».
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, creado_en, creado_por,
                                 actualizado_en, del_jefe, datos)
  select e.unidad_id, e.servicio_id, e.id, t,
         case when es then coalesce(texto, initcap(replace(t::text, '_', ' '))) else texto end,
         'manual', now() - hace, por, now() - hace,
         exists (select from public.personal m where m.id = por and m.tipo = 'jefe'),
         case when not es then '{}'::jsonb
              when t = 'donadores' then '{"escrito": true, "paquetes": 2}'::jsonb
              else '{"escrito": true}'::jsonb end
    from public.estancias e,
         lateral (select t in ('otro', 'lab_especial', 'rx_control', 'interconsulta', 'otra_unidad', 'hb_posquirurgica',
                               'transfundir', 'curacion', 'material_osteosintesis', 'donadores') as es) x
   where e.id = estancia
  returning id
$$;
-- Envejece los pendientes de una estancia (como si llevaran días): solo el dueño, disparador apagado.
create or replace function pg_temp.envejecer(estancia uuid, hace interval) returns void
language plpgsql as $$
begin
  alter table public.pendientes disable trigger fila_fija;
  update public.pendientes
     set creado_en = creado_en - hace, nacio_en = nacio_en - hace, proceso_desde = proceso_desde - hace
   where estancia_id = estancia;
  alter table public.pendientes enable trigger fila_fija;
end $$;
create or replace function pg_temp.p(id uuid) returns public.pendientes
language sql as $$ select * from public.pendientes where pendientes.id = p.id $$;
create or replace function pg_temp.abierto(estancia uuid, t public.tipo_pendiente) returns public.pendientes
language sql as $$
  select * from public.pendientes x where x.estancia_id = estancia and x.tipo = t and x.estado = 'abierto'
   order by x.creado_en desc limit 1
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000141a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000141a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000141b1', '00000000-0000-0000-0000-0000000141a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000141b2', '00000000-0000-0000-0000-0000000141a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000141b1', '00000000-0000-0000-0000-0000000141a1', 10, '{}'),
  ('00000000-0000-0000-0000-0000000141b2', '00000000-0000-0000-0000-0000000141a2', 10, '{}');
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000141f1', false), ('00000000-0000-0000-0000-0000000141f2', false);
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000141d' || n)::uuid, true from generate_series(1, 4) n where n <> 2;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000141e1', '00000000-0000-0000-0000-0000000141a1',
   '00000000-0000-0000-0000-0000000141b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000141f1'),
  ('00000000-0000-0000-0000-0000000141e2', '00000000-0000-0000-0000-0000000141a2',
   '00000000-0000-0000-0000-0000000141b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000141f2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000141c1', '00000000-0000-0000-0000-0000000141a1', '00000000-0000-0000-0000-0000000141b1', 'residente', 'Residente Prueba Uno'),
  ('00000000-0000-0000-0000-0000000141c2', '00000000-0000-0000-0000-0000000141a1', '00000000-0000-0000-0000-0000000141b1', 'residente', 'Residente Prueba Dos'),
  ('00000000-0000-0000-0000-0000000141c3', '00000000-0000-0000-0000-0000000141a2', '00000000-0000-0000-0000-0000000141b2', 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000141c1', '00000000-0000-0000-0000-0000000141a1', '00000000-0000-0000-0000-0000000141b1', null, 'R2');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000141c2', '00000000-0000-0000-0000-0000000141a1', '00000000-0000-0000-0000-0000000141b1', null, 'R1');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000141c3', '00000000-0000-0000-0000-0000000141a2', '00000000-0000-0000-0000-0000000141b2', null, 'R2');
-- d1: dispositivo del piso A (declara a Uno o a Dos) · d3: quirófano A · d4: residente B
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000141b1') as a1,
                                pg_temp.enlace_sin_persona('00000000-0000-0000-0000-0000000141b1', 'quirofano') as q,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000141b2') as b;
select (app.canjear_enlace((select a1 from tok), '00000000-0000-0000-0000-0000000141d1', null, null)).id;
select (pg_temp.abrir_sin_persona((select q from tok), '00000000-0000-0000-0000-0000000141d3', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000141d4', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;

-- ── 0. Privilegios ─────────────────────────────────────────────────────────────
do $$
begin
  assert has_function_privilege('authenticated', 'app.fn_anular_pendiente(uuid, text, text)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.pendientes_antiguos()', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fn_configurar_alerta_pendientes(integer)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_anular_pendiente(uuid, text, text)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.pendientes_antiguos()', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_configurar_alerta_pendientes(integer)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.pendiente_nacimiento()', 'EXECUTE');
  assert not has_table_privilege('authenticated', 'public.pendientes', 'INSERT, UPDATE, DELETE');
  assert not has_column_privilege('authenticated', 'public.pendientes', 'nacio_en', 'UPDATE');
end $$;

-- Pacientes (como residente Uno).
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000141d4');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000141c3');
select pg_temp.como('00000000-0000-0000-0000-0000000141d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000141c1');
do $$
begin
  perform pg_temp.guardar('p1', pg_temp.ingresar('Uno', '1410000001'));
  perform pg_temp.guardar('p2', pg_temp.ingresar('Dos', '1410000002'));
  perform pg_temp.guardar('p3', pg_temp.ingresar('Tres', '1410000003'));
end $$;
reset role;

-- El protocolo de p1 lleva 5 días; una interconsulta y un "actualizar labs" de 4 y 3 días.
select pg_temp.envejecer(pg_temp.k('p1'), interval '5 days');
select pg_temp.guardar('inter', pg_temp.viejo(pg_temp.k('p1'), 'otro', 'Interconsulta a Cardiología', interval '4 days',
                                              '00000000-0000-0000-0000-0000000141c1'));
select pg_temp.guardar('labs', pg_temp.viejo(pg_temp.k('p1'), 'actualizar_labs', null, interval '3 days',
                                             '00000000-0000-0000-0000-0000000141c1'));
-- Un cierre de hace 11 minutos (fuera del plazo de deshacer) de una curación.
insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, creado_en, creado_por, estado,
                               cerrado_en, cerrado_por, cierre_decision, actualizado_en)
select e.unidad_id, e.servicio_id, e.id, 'curacion', 'manual', now() - interval '2 days',
       '00000000-0000-0000-0000-0000000141c1', 'resuelto', now() - interval '11 minutes',
       '00000000-0000-0000-0000-0000000141c1', 'hecho', now() - interval '11 minutes'
  from public.estancias e where e.id = pg_temp.k('p1')
returning pg_temp.guardar('curacion_vieja', id);

-- ── 1. El nacimiento solo lo pone la base y no se cambia ────────────────────────
do $$
declare x public.pendientes;
begin
  x := pg_temp.p(pg_temp.k('inter'));
  assert x.nacio_en = x.creado_en and x.nacio_de is null and x.proceso_desde = x.creado_en, to_jsonb(x)::text;
  assert x.nacio_en < now() - interval '3 days';
  -- Un insert que trae su propio nacimiento: se ignora.
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, nacio_en, nacio_de,
                                 proceso_desde)
  select e.unidad_id, e.servicio_id, e.id, 'otro', 'Forjado', 'manual', now() - interval '30 days', pg_temp.k('inter'),
         now() - interval '30 days'
    from public.estancias e where e.id = pg_temp.k('p2')
  returning * into x;
  assert x.nacio_en = now() and x.nacio_de is null and x.proceso_desde = now(), to_jsonb(x)::text;
  -- Ni siquiera el dueño lo cambia después (app.censo_fila_fija).
  assert pg_temp.error_de(format($q$update public.pendientes set nacio_en = now() where id = %L$q$,
                                 pg_temp.k('inter'))) like 'P0001:%';
  assert pg_temp.error_de(format($q$update public.pendientes set proceso_desde = now() where id = %L$q$,
                                 pg_temp.k('inter'))) like 'P0001:%';
  assert pg_temp.error_de(format($q$update public.pendientes set nacio_de = %L where id = %L$q$,
                                 pg_temp.k('inter'), pg_temp.k('labs'))) like 'P0001:%';
  update public.pendientes set estado = 'cancelado', cerrado_en = now(), cierre_decision = 'no_aplica',
         cierre_nota = 'limpieza de la prueba' where id = x.id;
end $$;

-- ── 2. Deshacer conserva el nacimiento (vía 1) ──────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000141d1');
do $$
declare original public.pendientes := pg_temp.p(pg_temp.k('inter')); n public.pendientes; i integer;
begin
  -- El residente lo marca hecho y lo deshace tres veces: el contador nunca vuelve a cero.
  for i in 1..3 loop
    n := pg_temp.abierto(pg_temp.k('p1'), 'otro');
    perform app.fn_resolver_pendiente(n.id, 'Hecho, sin novedad');
    perform app.fn_deshacer_pendiente(n.id);
    n := pg_temp.abierto(pg_temp.k('p1'), 'otro');
    assert n.id <> original.id;
    assert n.nacio_en = original.nacio_en, format('vuelta %s: %s', i, to_jsonb(n));
    assert n.nacio_de = original.id, 'el rastro apunta al original, no al eslabón anterior';
    -- 1386: es el mismo pendiente: quién lo pidió y cuándo, los del original. Quién deshizo, aparte.
    assert (n.creado_en, n.creado_por) is not distinct from (original.creado_en, original.creado_por), to_jsonb(n)::text;
    assert n.datos #>> '{deshecho,por}' = (select x.cerrado_por::text from public.pendientes x where x.id = n.anterior_id), to_jsonb(n)::text;
  end loop;
  -- En la ficha y en Hoy en el piso se ve el nacimiento original.
  assert exists (select from jsonb_array_elements((select app.censo_fila(e) from public.estancias e
                                                    where e.id = pg_temp.k('p1')) -> 'pendientes') x
                  where x ->> 'id' = n.id::text and (x ->> 'nacio_en')::timestamptz = original.nacio_en);
  assert exists (select from jsonb_array_elements(app.hoy_en_el_piso() -> 'pendientes_por_tipo') g,
                             jsonb_array_elements(g -> 'pacientes') x
                  where x ->> 'pendiente_id' = n.id::text and (x ->> 'nacio_en')::timestamptz = original.nacio_en);
end $$;

-- ── 3. Resolver y volver a pedir (vía 2) ────────────────────────────────────────
do $$
declare original public.pendientes := pg_temp.p(pg_temp.k('inter')); n public.pendientes;
begin
  n := pg_temp.abierto(pg_temp.k('p1'), 'otro');
  perform app.fn_resolver_pendiente(n.id, 'Hecho, sin novedad');
  -- Lo vuelve a pedir enseguida, con otro uso de mayúsculas y espacios: hereda.
  n := app.fn_crear_pendiente(pg_temp.k('p1'), 'otro', '  interconsulta a cardiología ');
  assert n.nacio_en = original.nacio_en and n.nacio_de = original.id, to_jsonb(n)::text;
  -- Un pendiente distinto nace de nuevo.
  n := app.fn_crear_pendiente(pg_temp.k('p1'), 'otro', 'Interconsulta a Medicina Interna');
  assert n.nacio_en = now() and n.nacio_de is null;
  -- Pasado el plazo (curación cerrada hace 11 min) nace de nuevo, pero el cierre anterior queda
  -- en el historial con quién y cuándo (rastro visible).
  n := app.fn_crear_pendiente(pg_temp.k('p1'), 'curacion');
  assert n.nacio_en = now() and n.nacio_de is null;
  assert exists (select from jsonb_array_elements(app.historial_pendientes(pg_temp.k('p1')) -> 'otros') x
                  where x ->> 'id' = pg_temp.k('curacion_vieja')::text
                    and x -> 'cerrado_por' ->> 'nombre' = 'Residente Prueba Uno' and x ->> 'cerrado_en' is not null);
  -- "Después" de un embudo sobre uno que sigue abierto: devuelve el mismo, con su nacimiento.
  assert (app.fn_crear_pendiente(pg_temp.k('p1'), 'actualizar_labs')).id = pg_temp.k('labs');
  assert (app.fn_crear_pendiente(pg_temp.k('p1'), 'actualizar_labs')).nacio_en = (pg_temp.p(pg_temp.k('labs'))).nacio_en;
end $$;

-- ── 4. Encadenados: cada eslabón tiene su nacimiento; el proceso, el del primero (vía 3) ─
do $$
declare labs public.pendientes := pg_temp.p(pg_temp.k('labs')); t public.pendientes; r jsonb;
begin
  -- Ciclo (0401): «Hecho» en el primer tiempo = ya se pidió; el MISMO pendiente pasa a «recabar»
  -- con su nacimiento intacto (ya no nace el eslabón «¿ya se tomaron?»).
  r := app.fn_resolver_pendiente(labs.id);
  assert (r ->> 'avanzo')::boolean, r::text;
  t := pg_temp.abierto(pg_temp.k('p1'), 'actualizar_labs');
  assert t.id = labs.id and t.nacio_en = labs.nacio_en, to_jsonb(t)::text;
  assert (pg_temp.abierto(pg_temp.k('p1'), 'labs_tomados')).id is null;
  -- Se cierra en «recabar» y se deshace: el reabierto hereda el nacimiento y la solicitud
  -- (sigue en «recabar» desde el mismo momento).
  perform app.fn_resolver_pendiente(labs.id, 'Ya están en el expediente');
  assert (pg_temp.p(labs.id)).estado = 'resuelto';
  perform app.fn_deshacer_pendiente(labs.id);
  t := pg_temp.abierto(pg_temp.k('p1'), 'actualizar_labs');
  assert t.id <> labs.id and t.nacio_en = labs.nacio_en, to_jsonb(t)::text;
  assert (select s.desde from public.pendiente_solicitudes s where s.pendiente_id = t.id and s.deshecha_en is null)
       = (select s.desde from public.pendiente_solicitudes s where s.pendiente_id = labs.id), 'hereda la solicitud';
  -- Deshacer en «recabar»: regresa a «pedir».
  perform app.fn_deshacer_pendiente(t.id);
  assert not exists (select from public.pendiente_solicitudes s where s.pendiente_id = t.id and s.deshecha_en is null);
  assert (pg_temp.abierto(pg_temp.k('p1'), 'actualizar_labs')).id = t.id;
  -- El protocolo del ingreso (regla) también: «Hecho» lo lleva a «recabar».
  perform app.fn_resolver_pendiente((select id from public.pendientes where estancia_id = pg_temp.k('p1')
                                       and tipo = 'labs_prequirurgicos'));
end $$;

-- ── 5. Valoración capturada y anulada: reabre el mismo con su nacimiento (vía 4) ─
do $$
declare vpo public.pendientes := pg_temp.abierto(pg_temp.k('p1'), 'vpo'); v public.valoraciones; n public.pendientes;
begin
  assert vpo.id is not null and vpo.nacio_en < now() - interval '4 days', 'VPO de regla de hace 5 días';
  v := app.fn_capturar_valoracion(pg_temp.k('p1'), 'vpo', 'apto');
  assert pg_temp.abierto(pg_temp.k('p1'), 'vpo') is null or (pg_temp.abierto(pg_temp.k('p1'), 'vpo')).id is null;
  perform app.fn_anular_valoracion(v.id, 'Era de otro paciente');
  n := pg_temp.abierto(pg_temp.k('p1'), 'vpo');
  assert n.nacio_en = vpo.nacio_en and n.nacio_de = vpo.id and n.anterior_id = vpo.id, to_jsonb(n)::text;
  -- El historial muestra un solo renglón de VPO: el reabierto.
  assert (select count(*) from jsonb_array_elements(app.historial_pendientes(pg_temp.k('p1')) -> 'protocolo') x
           where x ->> 'tipo' = 'vpo') = 1;
end $$;

-- ── 6. Anular: motivo obligatorio, quién y cuándo, y sus reglas ──────────────────
do $$
declare r jsonb; x public.pendientes;
begin
  -- Escrito a mano en «Agregar pendiente» (0640: el origen real, `datos.escrito`, no el tipo).
  x := app.fn_crear_pendiente(pg_temp.k('p2'), 'otro', 'Pedir silla de ruedas', '{"escrito": true}');
  perform pg_temp.guardar('silla', x.id);
  assert x.nacio_en = now();
  -- La ficha dice que quien lo creó puede anularlo y hasta cuándo.
  select y into r from jsonb_array_elements((select app.censo_fila(e) from public.estancias e
                                              where e.id = pg_temp.k('p2')) -> 'pendientes') y
   where y ->> 'id' = x.id::text;
  assert (r ->> 'puede_anular')::boolean and (r ->> 'anulable_hasta')::timestamptz = x.creado_en + interval '10 minutes', r::text;
  assert not (r ->> 'nace_solo')::boolean, r::text;
  -- Un renglón del protocolo nació solo: la ficha no ofrece anularlo al personal.
  select y into r from jsonb_array_elements((select app.censo_fila(e) from public.estancias e
                                              where e.id = pg_temp.k('p2')) -> 'pendientes') y
   where y ->> 'tipo' = 'ecg';
  assert (r ->> 'nace_solo')::boolean and not (r ->> 'puede_anular')::boolean, r::text;
  -- Sin motivo, con motivo desconocido u "otro" sin texto: no.
  assert pg_temp.error_de(format('select app.fn_anular_pendiente(%L, null)', x.id)) like '22023:%';
  assert pg_temp.error_de(format('select app.fn_anular_pendiente(%L, %L)', x.id, 'porque si')) like '22023:%';
  assert pg_temp.error_de(format('select app.fn_anular_pendiente(%L, %L, %L)', x.id, 'otro', '   ')) like '22023:%';
  r := app.fn_anular_pendiente(x.id, 'repetido');
  x := pg_temp.p(x.id);
  assert x.estado = 'cancelado' and x.cierre_decision = 'anulado' and x.cierre_nota = 'Repetido'
     and x.cerrado_por = '00000000-0000-0000-0000-0000000141c1' and x.cerrado_en = now()
     and x.datos -> 'anulado' ->> 'motivo' = 'repetido', to_jsonb(x)::text;
  -- Repetir es idempotente; anular algo cerrado de otra forma, no.
  assert (app.fn_anular_pendiente(x.id, 'repetido') ->> 'repetido')::boolean;
  assert pg_temp.error_de(format('select app.fn_anular_pendiente(%L, %L)', pg_temp.k('curacion_vieja'), 'repetido'))
    like 'P0001:%';
  -- "Otro" con su texto.
  x := app.fn_crear_pendiente(pg_temp.k('p2'), 'otro', 'Llamar a trabajo social', '{"escrito": true}');
  perform app.fn_anular_pendiente(x.id, 'otro', ' Lo pidió   el familiar  ');
  assert (pg_temp.p(x.id)).cierre_nota = 'Lo pidió el familiar';
  -- Lo que nace solo (protocolo de regla, eslabón, lo que no se escribió en «Agregar pendiente»): no.
  assert pg_temp.error_de(format('select app.fn_anular_pendiente(%L, %L)',
                                 (pg_temp.abierto(pg_temp.k('p2'), 'ecg')).id, 'no_se_pidio')) like '42501:%';
  assert pg_temp.error_de(format('select app.fn_anular_pendiente(%L, %L)',
                                 (pg_temp.abierto(pg_temp.k('p1'), 'actualizar_labs')).id, 'no_se_pidio')) like '42501:%';
  -- (0640: la Hb posquirúrgica, solo en un operado; el rápido de antes sin «escrito» nace solo.)
  assert pg_temp.error_de(format('select app.fn_crear_pendiente(%L, %L)', pg_temp.k('p2'), 'hb_posquirurgica'))
    like '22023:%';
  x := app.fn_crear_pendiente(pg_temp.k('p2'), 'rx_control');
  assert pg_temp.error_de(format('select app.fn_anular_pendiente(%L, %L)', x.id, 'repetido')) like '42501:%';
  -- Lo reabierto por deshacer (hereda un nacimiento viejo): tampoco.
  assert pg_temp.error_de(format('select app.fn_anular_pendiente(%L, %L)',
                                 (pg_temp.abierto(pg_temp.k('p1'), 'vpo')).id, 'repetido')) like '42501:%';
end $$;

-- Pendientes agregados a mano hace 15 minutos (residente Uno), hace 1 minuto (Uno) y una tarea
-- del jefe de hace 6 días.
reset role;
select pg_temp.guardar('viejo_uno', pg_temp.viejo(pg_temp.k('p3'), 'donadores', null, interval '15 minutes',
                                                  '00000000-0000-0000-0000-0000000141c1'));
select pg_temp.guardar('tarea_jefe', pg_temp.viejo(pg_temp.k('p3'), 'otro', 'Revisar expediente', interval '6 days',
                                                   '00000000-0000-0000-0000-0000000141e1'));
select pg_temp.guardar('transfundir', pg_temp.viejo(pg_temp.k('p2'), 'transfundir', null, interval '1 minute',
                                                    '00000000-0000-0000-0000-0000000141c1'));
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000141d1');
do $$
begin
  assert pg_temp.error_de(format('select app.fn_anular_pendiente(%L, %L)', pg_temp.k('viejo_uno'), 'repetido'))
    like 'P0001:%Ya pasó%';
  -- El de hace 1 minuto, él sí podría (lo prueba la ficha); otro residente no (abajo).
  assert (select (y ->> 'puede_anular')::boolean
            from jsonb_array_elements((select app.censo_fila(e) from public.estancias e
                                        where e.id = pg_temp.k('p2')) -> 'pendientes') y
           where y ->> 'id' = pg_temp.k('transfundir')::text);
  -- La tarea del jefe: el residente no la anula.
  assert pg_temp.error_de(format('select app.fn_anular_pendiente(%L, %L)', pg_temp.k('tarea_jefe'), 'repetido'))
    like '42501:%';
end $$;

-- Otro residente del mismo servicio no anula lo de Uno; otro servicio no lo encuentra; quirófano no captura.
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000141c2');
do $$
begin
  assert pg_temp.error_de(format('select app.fn_anular_pendiente(%L, %L)', pg_temp.k('transfundir'), 'repetido'))
    like '42501:%';
end $$;
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000141c1');
select pg_temp.como('00000000-0000-0000-0000-0000000141d4');
do $$
begin
  assert pg_temp.error_de(format('select app.fn_anular_pendiente(%L, %L)', pg_temp.k('transfundir'), 'repetido'))
    like 'P0002:%';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000141d3');
do $$
begin
  assert pg_temp.error_de(format('select app.fn_anular_pendiente(%L, %L)', pg_temp.k('transfundir'), 'repetido'))
    like '42501:%';
end $$;

-- ── 7. Tareas del jefe: resolver y recrear no le quita días (vía 5) ─────────────
select pg_temp.como('00000000-0000-0000-0000-0000000141d1');
do $$
declare t public.pendientes := pg_temp.p(pg_temp.k('tarea_jefe')); n public.pendientes;
begin
  perform app.fn_resolver_pendiente(t.id, 'Revisado');
  n := app.fn_crear_pendiente(pg_temp.k('p3'), 'otro', 'Revisar expediente');
  assert n.nacio_en = t.nacio_en and n.nacio_de = t.id, 'quien la recrea no la rejuvenece';
end $$;

-- ── 8. El jefe anula lo viejo y lo que nace solo; lo ve en el historial ─────────
reset role;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000141f1');
do $$
declare x public.pendientes; h jsonb; r jsonb; n public.pendientes;
begin
  -- Jefe: puede anular cualquiera, sin plazo.
  select y into r from jsonb_array_elements((select app.censo_fila(e) from public.estancias e
                                              where e.id = pg_temp.k('p3')) -> 'pendientes') y
   where y ->> 'id' = pg_temp.k('viejo_uno')::text;
  assert (r ->> 'puede_anular')::boolean and r ->> 'anulable_hasta' is null, r::text;
  perform app.fn_anular_pendiente(pg_temp.k('viejo_uno'), 'no_se_pidio');
  x := pg_temp.p(pg_temp.k('viejo_uno'));
  assert x.cierre_decision = 'anulado' and x.cerrado_por = '00000000-0000-0000-0000-0000000141e1'
     and x.cierre_nota = 'No se pidió';
  -- Un renglón del protocolo (nace solo): el jefe sí.
  x := pg_temp.abierto(pg_temp.k('p3'), 'ecg');
  perform app.fn_anular_pendiente(x.id, 'otro', 'Trae ECG de otra unidad');
  -- El manejo conjunto es una marca (0556), no un pendiente: nada que anular.
  perform app.fn_a_cargo_otro_servicio(pg_temp.k('p3'), 'Infarto', 'Cardiología');
  assert (pg_temp.abierto(pg_temp.k('p3'), 'a_cargo_otro_servicio')).id is null;
  -- No cuenta en Hoy en el piso ni en el protocolo; el jefe lo ve aparte.
  assert not exists (select from jsonb_array_elements(app.hoy_en_el_piso() -> 'pendientes_por_tipo') g,
                                 jsonb_array_elements(g -> 'pacientes') y
                      where y ->> 'pendiente_id' in (pg_temp.k('viejo_uno')::text, x.id::text));
  h := app.historial_pendientes(pg_temp.k('p3'));
  assert not exists (select from jsonb_array_elements(h -> 'protocolo') y where y ->> 'id' = x.id::text), h::text;
  assert not exists (select from jsonb_array_elements(h -> 'otros') y where y ->> 'cierre_decision' = 'anulado');
  assert jsonb_array_length(h -> 'anulados') = 2, h::text;
  assert exists (select from jsonb_array_elements(h -> 'anulados') y
                  where y ->> 'id' = x.id::text and y ->> 'cierre_nota' = 'Trae ECG de otra unidad'
                    and y -> 'cerrado_por' ->> 'nombre' = 'Jefe Prueba A');
  perform pg_temp.guardar('ecg_anulado', x.id);
  -- Se anula y se vuelve a pedir enseguida: hereda; el jefe ve los dos en el historial.
  n := app.fn_crear_pendiente(pg_temp.k('p3'), 'donadores');
  assert n.nacio_en = (pg_temp.p(pg_temp.k('viejo_uno'))).nacio_en and n.nacio_de = pg_temp.k('viejo_uno');
  -- Las anulaciones de p2 (del residente) también las ve el jefe.
  assert jsonb_array_length(app.historial_pendientes(pg_temp.k('p2')) -> 'anulados') = 2;
end $$;

-- La auditoría registra cada anulación, con quién (la cadena del servicio).
reset role;
do $$
begin
  assert exists (select from auditoria.cambios c where c.tabla = 'public.pendientes'
                    and c.registro_id = pg_temp.k('ecg_anulado') and c.operacion = 'U'
                    and c.despues ->> 'cierre_decision' = 'anulado'
                    and c.despues ->> 'cerrado_por' = '00000000-0000-0000-0000-0000000141e1');
  assert exists (select from auditoria.cambios c where c.tabla = 'public.pendientes'
                    and c.registro_id = pg_temp.k('silla') and c.despues ->> 'cierre_nota' = 'Repetido'
                    and c.personal_declarado_id = '00000000-0000-0000-0000-0000000141c1');
end $$;
set local role authenticated;
-- El residente no ve la lista de anulados (es del jefe). Desde 0370 sí ve los pendientes antiguos
-- de SU servicio (se mudaron a «Resumen de piso»); la unidad vecina, en 370_pendientes_antiguos_personal.
select pg_temp.como('00000000-0000-0000-0000-0000000141d1');
do $$
begin
  assert jsonb_array_length(app.historial_pendientes(pg_temp.k('p3')) -> 'anulados') = 0;
  assert jsonb_array_length(app.pendientes_antiguos() -> 'pendientes') > 0;
  assert pg_temp.error_de('select app.fn_configurar_alerta_pendientes(48)') like '42501:%';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000141d3');
do $$
begin
  assert pg_temp.error_de('select app.pendientes_antiguos()') like '42501:%';
end $$;

-- ── 9. Pendientes antiguos del servicio (solo el jefe) ──────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000141f1');
do $$
declare a jsonb := app.pendientes_antiguos(); lista jsonb := a -> 'pendientes'; prev timestamptz; y jsonb;
begin
  assert (a ->> 'umbral_horas')::numeric = 72, a::text;
  assert jsonb_array_length(lista) > 0;
  -- Del más viejo al más nuevo.
  for y in select v from jsonb_array_elements(lista) v loop
    assert prev is null or (y ->> 'nacio_en')::timestamptz >= prev, lista::text;
    prev := (y ->> 'nacio_en')::timestamptz;
  end loop;
  -- El primero es del protocolo de p1 (5 días); traen cama, paciente, tipo y quién lo creó.
  assert (lista -> 0 ->> 'nacio_en')::timestamptz < now() - interval '4 days';
  assert lista -> 0 ->> 'nombre' like 'Paciente %' and lista -> 0 ? 'cama' and lista -> 0 ? 'grupo';
  assert exists (select from jsonb_array_elements(lista) v
                  where lower(v ->> 'descripcion') = 'interconsulta a cardiología'
                    and v -> 'creado_por' ->> 'nombre' = 'Residente Prueba Uno'
                    and (v ->> 'nacio_en')::timestamptz < now() - interval '3 days');
  -- Nada cerrado, anulado ni "a cargo de otro servicio".
  assert not exists (select from jsonb_array_elements(lista) v
                      join public.pendientes p on p.id = (v ->> 'pendiente_id')::uuid
                     where p.estado <> 'abierto' or p.tipo = 'a_cargo_otro_servicio');
  -- Umbral configurable.
  assert app.fn_configurar_alerta_pendientes(48) = 48;
  assert (app.pendientes_antiguos() ->> 'umbral_horas')::numeric = 48;
  assert (app.config_censo('00000000-0000-0000-0000-0000000141b1') ->> 'alerta_pendiente_horas')::numeric = 48;
  assert pg_temp.error_de('select app.fn_configurar_alerta_pendientes(5)') like '22023:%';
  assert pg_temp.error_de('select app.fn_configurar_alerta_pendientes(1000)') like '22023:%';
  -- El otro servicio conserva el de fábrica.
  assert (app.config_censo('00000000-0000-0000-0000-0000000141b2') ->> 'alerta_pendiente_horas')::numeric = 72;
end $$;
-- El jefe de otro servicio no ve nada de este.
select pg_temp.como('00000000-0000-0000-0000-0000000141f2');
do $$
begin
  assert jsonb_array_length(app.pendientes_antiguos() -> 'pendientes') = 0;
end $$;

-- ── 10. Ingreso anulado y restituido: lo cancelado vuelve con su nacimiento (vía 6) ─
reset role;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000141d1');
select pg_temp.guardar('p4', pg_temp.ingresar('Cuatro', '1410000004'));
reset role;
select pg_temp.envejecer(pg_temp.k('p4'), interval '5 minutes');
alter table public.estancias disable trigger user;
update public.estancias set creado_en = creado_en - interval '5 minutes' where id = pg_temp.k('p4');
alter table public.estancias enable trigger user;
select pg_temp.guardar('ecg4', (select id from public.pendientes where estancia_id = pg_temp.k('p4') and tipo = 'ecg'));
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000141d1');
select app.fn_anular_ingreso(pg_temp.k('p4'), 'Paciente equivocado') ->> 'anulada';
select pg_temp.como('00000000-0000-0000-0000-0000000141f1');
select (app.fn_restituir_estancia(pg_temp.k('p4'))).id is not null;
do $$
declare n public.pendientes := pg_temp.abierto(pg_temp.k('p4'), 'ecg'); o public.pendientes := pg_temp.p(pg_temp.k('ecg4'));
begin
  assert n.id is not null and n.anterior_id = o.id and n.nacio_en = o.nacio_en and n.nacio_de = o.id, to_jsonb(n)::text;
end $$;
reset role;

rollback;
