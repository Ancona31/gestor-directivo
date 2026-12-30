-- Pruebas de 1314: «Lesión, antes» y «Control, después» del operado. «No aplica» se puede cambiar, las fotos
-- no se borran, la foto de control cierra su pendiente aunque no traiga vista y nadie pisa la respuesta de
-- otra persona. Dos unidades: la vecina no ve ni toca nada.
begin;
\ir lib/computadora_del_piso.sql
set constraints all immediate;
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
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura de prueba',
    p_requiere_protocolo => false) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.subir(archivo uuid) returns void
language sql as $$
  insert into storage.objects (bucket_id, name, owner, metadata)
  select a.bucket, a.ruta, auth.uid(), jsonb_build_object('size', a.bytes, 'mimetype', a.mime)
    from public.archivos a where a.id = archivo
$$;
-- Reserva y sube una foto de estudio con su vista; devuelve el adjunto.
create or replace function pg_temp.foto(estancia uuid, pendiente uuid, modalidad public.modalidad_estudio, vista text)
returns uuid language plpgsql as $$
declare r jsonb;
begin
  r := app.fn_reservar_adjunto(estancia, 'estudio', 'image/jpeg', 50000, p_modalidad => modalidad,
                               p_pendiente => pendiente, p_vista => vista);
  perform pg_temp.subir((r ->> 'archivo_id')::uuid);
  return (r ->> 'adjunto_id')::uuid;
end $$;

-- Confirma (como lo hace el servidor tras la subida) las fotos subidas y aún sin confirmar; vuelve a la sesión de A.
create or replace function pg_temp.confirmar() returns void
language sql as $$
  select count(app.fn_confirmar_archivo(a.id, sha256(convert_to(a.id::text, 'UTF8'))))
    from public.archivos a join public.adjuntos j on j.archivo_id = a.id
   where a.subido_en is null and j.vista is not null
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000001314a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000001314a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000001314b1', '00000000-0000-0000-0000-0000001314a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000001314b2', '00000000-0000-0000-0000-0000001314a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000001314b1', '00000000-0000-0000-0000-0000001314a1', 10, '{}'),
  ('00000000-0000-0000-0000-0000001314b2', '00000000-0000-0000-0000-0000001314a2', 10, '{}');
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000001314d' || n)::uuid, true from generate_series(1, 2) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000001314c1', '00000000-0000-0000-0000-0000001314a1', '00000000-0000-0000-0000-0000001314b1', 'residente', 'Residente Prueba A'),
  ('00000000-0000-0000-0000-0000001314c2', '00000000-0000-0000-0000-0000001314a2', '00000000-0000-0000-0000-0000001314b2', 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000001314c1', '00000000-0000-0000-0000-0000001314a1', '00000000-0000-0000-0000-0000001314b1', null, 'R2');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000001314c2', '00000000-0000-0000-0000-0000001314a2', '00000000-0000-0000-0000-0000001314b2', null, 'R2');
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000001314b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000001314b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000001314d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000001314d2', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;

do $$
begin
  assert has_function_privilege('authenticated', 'app.fn_responder_estudio_de_imagen(uuid, public.tipo_pendiente, boolean, uuid, public.estado_pendiente)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_responder_estudio_de_imagen(uuid, public.tipo_pendiente, boolean, uuid, public.estado_pendiente)', 'EXECUTE');
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000001314d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000001314c2');
select pg_temp.guardar('eb', pg_temp.ingresar('Vecino', '1314000009'));
select pg_temp.como('00000000-0000-0000-0000-0000001314d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000001314c1');

-- Lo que lee la ficha: el renglón del historial de un tipo y las fotos de un tipo.
reset role;
create or replace function pg_temp.operar(estancia uuid) returns uuid
language sql as $$
  insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, solicitante_id, estado,
                               diagnostico_cie10, cerrada_por, entrada_quirofano, salida_quirofano, sangrado_ml)
  select e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', '00000000-0000-0000-0000-0000001314c1', 'realizada',
         'S72.0', '00000000-0000-0000-0000-0000001314c1', now() - interval '2 hours', now() - interval '1 hour', 50
    from public.estancias e where e.id = estancia
  returning id
$$;
grant execute on all functions in schema pg_temp to public;
create or replace function pg_temp.renglon(estancia uuid, t text) returns jsonb language sql as $$
  select x from jsonb_array_elements((app.historial_pendientes(estancia) -> 'protocolo') || (app.historial_pendientes(estancia) -> 'otros')) x
   where x ->> 'tipo' = t
$$;
create or replace function pg_temp.fotos(estancia uuid, t text) returns integer language sql as $$
  select coalesce(sum(jsonb_array_length(x -> 'fotos')), 0)::integer
    from jsonb_array_elements(app.fotos_de_pendientes(estancia)) x where x ->> 'tipo' = t
$$;
grant execute on all functions in schema pg_temp to public;
select pg_temp.confirmar();
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000001314d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000001314c1');

-- ── 1. Sin ningún estudio: «No aplica» en los dos y luego «Sí aplica» ──────────────
do $$
declare r jsonb; r2 jsonb; e uuid;
begin
  e := pg_temp.guardar('e1', pg_temp.ingresar('Uno', '1314000001'));
  foreach r in array array['{"t":"rx_lesion"}'::jsonb, '{"t":"rx_control"}'] loop
    r2 := app.fn_responder_estudio_de_imagen(e, (r ->> 't')::public.tipo_pendiente, false);
    assert r2 ->> 'estado' = 'cancelado', r2::text;
    -- Doble toque: lo que había. Quien no lo había visto no lo duplica.
    assert (app.fn_responder_estudio_de_imagen(e, (r ->> 't')::public.tipo_pendiente, false,
             (r2 ->> 'pendiente_id')::uuid, 'cancelado') ->> 'repetido')::boolean;
    assert pg_temp.error_de(format('select app.fn_responder_estudio_de_imagen(%L, %L, false)', e, r ->> 't')) like 'P0001:%';
    r2 := app.fn_responder_estudio_de_imagen(e, (r ->> 't')::public.tipo_pendiente, true,
             (r2 ->> 'pendiente_id')::uuid, 'cancelado');
    assert r2 ->> 'estado' = 'abierto', 'sin foto, vuelve a quedar pendiente: ' || r2::text;
    assert (select count(*) from public.pendientes where estancia_id = e and tipo = (r ->> 't')::public.tipo_pendiente and estado = 'abierto') = 1;
  end loop;
  assert pg_temp.error_de(format('select app.fn_responder_estudio_de_imagen(%L, %L, false)', e, 'ecg')) like '22023:%';
end $$;

-- ── 2. Operado: la foto de control cierra su pendiente, con o sin vista ───────────
select pg_temp.guardar('e2', pg_temp.ingresar('Dos', '1314000002'));
reset role;
select pg_temp.guardar('c2', pg_temp.operar(pg_temp.k('e2')));
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000001314d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000001314c1');
do $$
declare p uuid; r jsonb;
begin
  p := (app.fn_preparar_estudio_de_imagen('rx_control', p_cirugia => pg_temp.k('c2')) ->> 'pendiente_id')::uuid;
  perform pg_temp.guardar('p2', p);
  assert pg_temp.error_de(format('select app.fn_cerrar_estudio_de_imagen(%L, %L)', p, 'fotos')) like 'P0001: Falta la foto%';
  -- La de «Agregar estudio»: sin vista.
  r := app.fn_reservar_adjunto(pg_temp.k('e2'), 'estudio', 'image/jpeg', 50000, p_modalidad => 'rx', p_pendiente => p);
  perform pg_temp.subir((r ->> 'archivo_id')::uuid);
  perform pg_temp.guardar('f2', (r ->> 'archivo_id')::uuid);
end $$;
reset role;
select app.fn_confirmar_archivo(pg_temp.k('f2'), sha256('f2'::bytea));
set local role authenticated;
do $$
declare p uuid := pg_temp.k('p2'); e uuid := pg_temp.k('e2'); r jsonb; n uuid;
begin
  r := app.fn_cerrar_estudio_de_imagen(p, 'fotos');
  assert r ->> 'estado' = 'resuelto' and r ->> 'nota' = 'Con foto: 1 foto', r::text;
  assert app.fotos_guardadas(p) = 1, 'la foto guardada cuenta';
  assert pg_temp.renglon(e, 'rx_control') ->> 'momento' = 'resultado';
  assert pg_temp.fotos(e, 'rx_control') = 1;

  -- ── 3. «No aplica» esconde las fotos y no las borra; de vuelta, queda hecho con ellas ──
  r := app.fn_responder_estudio_de_imagen(e, 'rx_control', false, p, 'resuelto');
  n := (r ->> 'pendiente_id')::uuid;
  assert r ->> 'estado' = 'cancelado' and n <> p, r::text;
  assert pg_temp.fotos(e, 'rx_control') = 0, 'con «No aplica» no se enseñan';
  assert (select count(*) from public.adjuntos j join public.archivos a on a.id = j.archivo_id
           where j.estancia_id = e and a.anulado_en is null) = 1, 'la foto sigue guardada';
  assert pg_temp.renglon(e, 'rx_control') ->> 'id' = n::text and pg_temp.renglon(e, 'rx_control') ->> 'momento' = 'resultado';
  -- Quien aún veía la fila anterior no pisa la respuesta: la foto que quiera subir va a la vigente.
  assert pg_temp.error_de(format('select app.fn_responder_estudio_de_imagen(%L, %L, true, %L, %L)', e, 'rx_control', p, 'resuelto')) like 'P0001: Alguien%';
  assert (app.fn_preparar_estudio_de_imagen('rx_control', p_cirugia => pg_temp.k('c2')) ->> 'pendiente_id')::uuid = n;

  r := app.fn_responder_estudio_de_imagen(e, 'rx_control', true, n, 'cancelado');
  assert r ->> 'estado' = 'resuelto', 'ya tenía foto: no queda pendiente. ' || r::text;
  assert pg_temp.fotos(e, 'rx_control') = 1;
  assert jsonb_array_length(pg_temp.renglon(e, 'rx_control') -> 'fotos') = 1;
  assert not exists (select from public.pendientes where estancia_id = e and tipo = 'rx_control' and estado = 'abierto');
end $$;

-- ── 3 bis. «Deshacer» regresa justo a lo que había ───────────────────────────────
do $$
declare e uuid := pg_temp.guardar('e3', pg_temp.ingresar('Tres', '1314000003')); r jsonb; r2 jsonb; p uuid; d jsonb;
begin
  -- Nadie la había pedido: queda sin contestar y sin pendiente nuevo; se puede volver a contestar y a deshacer.
  for i in 1..2 loop
    r := app.fn_responder_estudio_de_imagen(e, 'rx_lesion', false);
    assert pg_temp.renglon(e, 'rx_lesion') ->> 'cierre_decision' = 'no_aplica';
    r2 := app.fn_deshacer_respuesta_de_imagen((r ->> 'pendiente_id')::uuid);
    assert not (r2 ->> 'repetido')::boolean, r2::text;
    assert (app.fn_deshacer_respuesta_de_imagen((r ->> 'pendiente_id')::uuid) ->> 'repetido')::boolean, 'doble toque';
    assert pg_temp.renglon(e, 'rx_lesion') is null, 'sin contestar: ' || pg_temp.renglon(e, 'rx_lesion')::text;
    assert not exists (select from public.pendientes where estancia_id = e and tipo = 'rx_lesion' and estado = 'abierto'),
      'no nace un pendiente que no existía';
  end loop;

  -- «Hecho · sin foto»: vuelve igual, con quién y cuándo.
  p := (app.fn_preparar_estudio_de_imagen('rx_lesion', p_estancia => e) ->> 'pendiente_id')::uuid;
  perform app.fn_resolver_pendiente(p);
  d := pg_temp.renglon(e, 'rx_lesion');
  assert d ->> 'estado' = 'resuelto' and jsonb_array_length(d -> 'fotos') = 0, d::text;
  r := app.fn_responder_estudio_de_imagen(e, 'rx_lesion', false, p, 'resuelto');
  r := app.fn_deshacer_respuesta_de_imagen((r ->> 'pendiente_id')::uuid);
  assert r ->> 'estado' = 'resuelto', r::text;
  r2 := pg_temp.renglon(e, 'rx_lesion');
  assert r2 #>> '{deshecho,por,nombre}' is not null, '1386: y quién lo deshizo: ' || r2::text;
  assert r2 - 'id' - 'creado_en' - 'creado_por' - 'origen' - 'nacio_de' - 'resultado' - 'deshecho' = d - 'id' - 'creado_en' - 'creado_por' - 'origen' - 'nacio_de' - 'resultado',
    'igual que antes: ' || r2::text || d::text;
  assert not exists (select from public.pendientes where estancia_id = e and tipo = 'rx_lesion' and estado = 'abierto');

  -- «No aplica» → «Cambiar» → «Deshacer»: vuelve a «No aplica».
  r := app.fn_responder_estudio_de_imagen(e, 'rx_control', false);
  r := app.fn_responder_estudio_de_imagen(e, 'rx_control', true, (r ->> 'pendiente_id')::uuid, 'cancelado');
  assert r ->> 'estado' = 'abierto';
  r := app.fn_deshacer_respuesta_de_imagen((r ->> 'pendiente_id')::uuid);
  assert r ->> 'estado' = 'cancelado' and pg_temp.renglon(e, 'rx_control') ->> 'cierre_decision' = 'no_aplica', r::text;
  -- Y de ahí a abierto, con sus datos y su asignación, si estaba abierto.
  r := app.fn_responder_estudio_de_imagen(e, 'rx_control', true, (r ->> 'pendiente_id')::uuid, 'cancelado');
  p := (r ->> 'pendiente_id')::uuid;
  perform app.fn_cerrar_estudio_de_imagen(p, 'sin_estudio', 'urgencia');
  perform pg_temp.guardar('p3', p);
end $$;
reset role;
insert into public.pendiente_asignaciones (unidad_id, servicio_id, pendiente_id, estancia_id, asignada_a, asignada_por, origen)
select p.unidad_id, p.servicio_id, p.id, p.estancia_id, '00000000-0000-0000-0000-0000001314c1', '00000000-0000-0000-0000-0000001314c1', 'medico_base'
  from public.pendientes p where p.id = pg_temp.k('p3');
set local role authenticated;
do $$
declare e uuid := pg_temp.k('e3'); r jsonb; r2 jsonb; n uuid;
begin
  r := app.fn_responder_estudio_de_imagen(e, 'rx_control', false, pg_temp.k('p3'), 'abierto');
  r2 := app.fn_deshacer_respuesta_de_imagen((r ->> 'pendiente_id')::uuid);
  n := (r2 ->> 'pendiente_id')::uuid;
  assert r2 ->> 'estado' = 'abierto', r2::text;
  assert (select datos #>> '{sin_estudio,motivo}' from public.pendientes where id = n) = 'urgencia', 'conserva sus datos';
  assert (select count(*) from public.pendiente_asignaciones where pendiente_id = n and retirada_en is null) = 1, 'y su asignación';
  -- Si otra persona contestó después, no se pisa.
  r := app.fn_responder_estudio_de_imagen(e, 'rx_control', false, n, 'abierto');
  r2 := app.fn_responder_estudio_de_imagen(e, 'rx_control', true, (r ->> 'pendiente_id')::uuid, 'cancelado');
  assert pg_temp.error_de(format('select app.fn_deshacer_respuesta_de_imagen(%L)', r ->> 'pendiente_id')) like 'P0001: Alguien%';
end $$;

-- ── 3 ter. Dos personas: una sube la foto de control y otra marca «No aplica» ─────
do $$
declare p uuid; r jsonb;
begin
  perform pg_temp.guardar('e4', pg_temp.ingresar('Cuatro', '1314000004'));
  p := (app.fn_preparar_estudio_de_imagen('rx_control', p_estancia => pg_temp.k('e4')) ->> 'pendiente_id')::uuid;
  perform pg_temp.guardar('p4', p);
  r := app.fn_reservar_adjunto(pg_temp.k('e4'), 'estudio', 'image/jpeg', 50000, p_modalidad => 'rx', p_pendiente => p, p_vista => 'ap');
  perform pg_temp.subir((r ->> 'archivo_id')::uuid);
  perform app.fn_responder_estudio_de_imagen(pg_temp.k('e4'), 'rx_control', false, p, 'abierto');
end $$;
reset role;
select pg_temp.confirmar();
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000001314d1');
do $$
declare e uuid := pg_temp.k('e4'); p uuid := pg_temp.k('p4'); r jsonb;
begin
  r := app.fn_cerrar_estudio_de_imagen(p, 'fotos');
  assert r ->> 'estado' = 'cancelado', 'dice que quedó en «No aplica»: ' || r::text;
  assert (app.fn_preparar_estudio_de_imagen('rx_control', p_estancia => e) ->> 'pendiente_id')::uuid = (r ->> 'pendiente_id')::uuid,
    'quien no veía ninguno liga su foto a la respuesta que ya hay';
  -- En un toque queda como el control.
  r := app.fn_responder_estudio_de_imagen(e, 'rx_control', true, (r ->> 'pendiente_id')::uuid, 'cancelado');
  assert r ->> 'estado' = 'resuelto' and pg_temp.fotos(e, 'rx_control') = 1, r::text;
  -- Con la foto ya puesta y otra persona que marca «No aplica» mientras se agrega la segunda: manda la vigente.
  p := (r ->> 'pendiente_id')::uuid;
  perform app.fn_responder_estudio_de_imagen(e, 'rx_control', false, p, 'resuelto');
  r := app.fn_cerrar_estudio_de_imagen(p, 'fotos');
  assert r ->> 'estado' = 'cancelado' and r ->> 'pendiente_id' <> p::text, r::text;
end $$;

-- ── 4. La vecina no ve ni toca nada ────────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000001314d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000001314c2');
do $$
begin
  assert pg_temp.fotos(pg_temp.k('e2'), 'rx_control') = 0;
  assert app.fotos_guardadas(pg_temp.k('p2')) = 0;
  assert pg_temp.error_de(format('select app.fn_responder_estudio_de_imagen(%L, %L, false)', pg_temp.k('e2'), 'rx_lesion')) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_responder_estudio_de_imagen(%L, %L, false, %L, %L)', pg_temp.k('eb'), 'rx_control', pg_temp.k('p2'), 'resuelto')) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_deshacer_respuesta_de_imagen(%L)', pg_temp.k('p3'))) like 'P0002:%';
  assert app.fn_responder_estudio_de_imagen(pg_temp.k('eb'), 'rx_lesion', false) ->> 'estado' = 'cancelado';
end $$;
reset role;
do $$
begin
  assert (select estado from public.pendientes where id = pg_temp.k('p2')) = 'resuelto', 'lo de A sigue igual';
end $$;

rollback;
