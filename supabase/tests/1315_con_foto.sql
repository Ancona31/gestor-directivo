-- Pruebas de 1315: «Con foto» en cualquier pendiente que se pide. La base no lo deja hecho sin su foto, en la
-- última etapa; capturar laboratorios y egresar nunca se detienen. Dos unidades: la vecina no ve ni toca nada.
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
  ('00000000-0000-0000-0000-0000001315a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000001315a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000001315b1', '00000000-0000-0000-0000-0000001315a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000001315b2', '00000000-0000-0000-0000-0000001315a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000001315b1', '00000000-0000-0000-0000-0000001315a1', 10, '{}'),
  ('00000000-0000-0000-0000-0000001315b2', '00000000-0000-0000-0000-0000001315a2', 10, '{}');
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000001315d' || n)::uuid, true from generate_series(1, 2) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000001315c1', '00000000-0000-0000-0000-0000001315a1', '00000000-0000-0000-0000-0000001315b1', 'residente', 'Residente Prueba A'),
  ('00000000-0000-0000-0000-0000001315c2', '00000000-0000-0000-0000-0000001315a2', '00000000-0000-0000-0000-0000001315b2', 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000001315c1', '00000000-0000-0000-0000-0000001315a1', '00000000-0000-0000-0000-0000001315b1', null, 'R2');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000001315c2', '00000000-0000-0000-0000-0000001315a2', '00000000-0000-0000-0000-0000001315b2', null, 'R2');
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000001315b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000001315b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000001315d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000001315d2', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;


set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000001315d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000001315c2');
select pg_temp.guardar('eb', pg_temp.ingresar('Vecino', '1315000009'));
select pg_temp.como('00000000-0000-0000-0000-0000001315d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000001315c1');

-- Un pendiente «Con foto» del tipo que sea, y su foto (documento, o estudio en la imagen).
create or replace function pg_temp.pedir(estancia uuid, t public.tipo_pendiente, otros jsonb default '{}') returns uuid
language sql as $$
  select (app.fn_crear_pendiente(estancia, t, 'Con foto ' || t, otros || '{"escrito": true, "exige_foto": true}', gen_random_uuid())).id
$$;
create or replace function pg_temp.con_su_foto(estancia uuid, pendiente uuid) returns uuid language plpgsql as $$
declare r jsonb; t public.tipo_pendiente := (select tipo from public.pendientes where id = pendiente);
begin
  if t = 'rx_control' then
    r := app.fn_reservar_adjunto(estancia, 'estudio', 'image/jpeg', 50000, p_modalidad => 'rx', p_pendiente => pendiente);
  else
    r := app.fn_reservar_adjunto(estancia, 'documento', 'application/pdf', 50000, p_titulo => 'Evidencia', p_paginas => 1, p_pendiente => pendiente);
  end if;
  perform pg_temp.subir((r ->> 'archivo_id')::uuid);
  return (r ->> 'archivo_id')::uuid;
end $$;
create or replace function pg_temp.confirmar_todo() returns void language sql as $$
  select count(app.fn_confirmar_archivo(a.id, sha256(convert_to(a.id::text, 'UTF8')))) from public.archivos a where a.subido_en is null
$$;
create temp table t (tipo public.tipo_pendiente primary key, id uuid);
grant select, insert, update on t to authenticated;
grant execute on all functions in schema pg_temp to public;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000001315d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000001315c2');
select pg_temp.guardar('eb', pg_temp.ingresar('Vecino', '1315000009'));
select pg_temp.como('00000000-0000-0000-0000-0000001315d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000001315c1');
select pg_temp.guardar('e1', pg_temp.ingresar('Uno', '1315000001'));

-- ── 1. Cualquier tipo, menos el material; en los de solicitud, la foto se exige al final ─
insert into t select x, pg_temp.pedir(pg_temp.k('e1'), x, case x when 'interconsulta' then '{"servicio": "Hematología", "ambito": "dentro"}'
                                                                when 'donadores' then '{"paquetes": 2}' else '{}' end::jsonb)
  from unnest(array['otro', 'curacion', 'transfundir', 'interconsulta', 'otra_unidad', 'donadores', 'rx_control', 'lab_especial']::public.tipo_pendiente[]) x;
do $$
declare x record;
begin
  assert pg_temp.error_de(format('select pg_temp.pedir(%L, %L)', pg_temp.k('e1'), 'material_osteosintesis')) like '22023:%';
  assert pg_temp.error_de(format($q$select app.fn_crear_pendiente(%L, 'otro', 'x', '{"escrito": true, "exige_foto": "no"}')$q$, pg_temp.k('e1'))) like '22023:%';
  for x in select * from t loop
    if x.tipo = any (app.tipos_de_solicitud()) then
      perform app.fn_pendiente_solicitar(x.id);
    end if;
    assert pg_temp.error_de(format('select app.fn_decidir_pendiente(%L, %L, %L)', x.id, 'hecho', 'Listo')) like 'P0001: Este pendiente pide foto%', x.tipo::text;
    assert (select estado from public.pendientes where id = x.id) = 'abierto';
    perform pg_temp.con_su_foto(pg_temp.k('e1'), x.id);
  end loop;
end $$;
reset role;
select pg_temp.confirmar_todo();
set local role authenticated;
do $$
declare x record; n uuid;
begin
  for x in select * from t loop
    if x.tipo = 'donadores' then
      perform app.fn_registrar_donadores(x.id, 2, 'Listo');
    else
      perform app.fn_decidir_pendiente(x.id, 'hecho', 'Listo');
    end if;
    assert (select estado from public.pendientes where id = x.id) = 'resuelto', x.tipo::text;
  end loop;
  -- Deshacer y volver a cerrar: su foto sigue contando.
  n := (app.fn_deshacer_pendiente((select id from t where tipo = 'otro')) -> 'pendiente' ->> 'id')::uuid;
  assert app.fotos_guardadas(n) = 1;
  perform app.fn_decidir_pendiente(n, 'hecho', 'Listo');
  -- «No aplica» no pide foto.
  n := pg_temp.pedir(pg_temp.k('e1'), 'otro');
  perform app.fn_decidir_pendiente(n, 'no_aplica', 'Ya no hace falta');
  assert (select estado from public.pendientes where id = n) = 'cancelado';
end $$;

-- ── 2. Laboratorios: capturar nunca se detiene; el pendiente espera su foto ─────────
do $$
declare p uuid; r jsonb;
begin
  p := pg_temp.pedir(pg_temp.k('e1'), 'lab_especial', '{"estudios": ["hb"]}');
  perform app.fn_pendiente_solicitar(p);
  r := app.fn_capturar_bateria(pg_temp.k('e1'), now(), gen_random_uuid(), '{"hb": 12.5}', p_pendiente => p);
  assert (select hb from public.laboratorios where id = (r ->> 'laboratorio_id')::uuid) = 12.5, 'el número se guardó';
  assert not (r -> 'pendiente' ->> 'cerrado')::boolean and r -> 'pendiente' -> 'falta' = '["la foto que se pidió"]', r::text;
  assert (select estado = 'abierto' and cerrado_en is null and cierre_nota is null and datos ? 'resultado_en'
            from public.pendientes where id = p);
  perform pg_temp.guardar('lab', p);
  perform pg_temp.con_su_foto(pg_temp.k('e1'), p);
end $$;
reset role;
select pg_temp.confirmar_todo();
set local role authenticated;
select app.fn_decidir_pendiente(pg_temp.k('lab'), 'hecho');
do $$
declare p uuid;
begin
  assert (select estado from public.pendientes where id = pg_temp.k('lab')) = 'resuelto';
  -- Sin «Con foto», capturar lo cierra como siempre.
  p := (app.fn_crear_pendiente(pg_temp.k('e1'), 'lab_especial', 'Hb', '{"escrito": true, "estudios": ["hb"]}', gen_random_uuid())).id;
  perform app.fn_pendiente_solicitar(p);
  perform app.fn_capturar_bateria(pg_temp.k('e1'), now(), gen_random_uuid(), '{"hb": 12}', p_pendiente => p);
  assert (select estado from public.pendientes where id = p) = 'resuelto';
end $$;

-- ── 2 bis. La nota de una persona no se confunde con lo que cierra solo ─────────────
do $$
declare p uuid; x text;
begin
  foreach x in array array['Resultados capturados', 'Al egreso: ya se resolvieron', 'Al egreso: hecho'] loop
    p := pg_temp.pedir(pg_temp.k('e1'), 'otro');
    assert pg_temp.error_de(format('select app.fn_decidir_pendiente(%L, %L, %L)', p, 'hecho', x)) like 'P0001: Este pendiente pide foto%', x;
    assert (select estado = 'abierto' and cierre_nota is null and not datos ? 'resultado_en' from public.pendientes where id = p), x;
    perform app.fn_decidir_pendiente(p, 'no_aplica', 'Ya no hace falta');
  end loop;
  -- Tampoco se salta los números que faltan de un laboratorio.
  p := (app.fn_crear_pendiente(pg_temp.k('e1'), 'lab_especial', 'Hb y TP', '{"escrito": true, "estudios": ["hb", "tp"]}', gen_random_uuid())).id;
  perform app.fn_pendiente_solicitar(p);
  assert pg_temp.error_de(format('select app.fn_decidir_pendiente(%L, %L, %L)', p, 'hecho', 'Al egreso: hecho')) like 'P0001: Falta capturar%';
  -- Una Hb posquirúrgica o «Actualizar» que cierra la captura sí se reconoce, con la marca y sin la foto.
  p := (app.fn_serie_crear(pg_temp.k('e1'), 'actualizar_labs', 'Laboratorios diarios', '{}', p_exige_foto => true, p_clave => gen_random_uuid()) ->> 'pendiente_id')::uuid;
  perform app.fn_capturar_bateria(pg_temp.k('e1'), now(), gen_random_uuid(), '{"hb": 11}', p_pendiente => p);
  assert (select estado = 'abierto' and datos ? 'resultado_en' from public.pendientes where id = p), 'espera su foto';
end $$;

-- ── 3. Una serie que pide foto, de cualquier tipo que se repite ─────────────────────
do $$
declare r jsonb;
begin
  r := app.fn_serie_crear(pg_temp.k('e1'), 'donadores', 'Donadores diarios', '{"paquetes": 1}', p_exige_foto => true, p_clave => gen_random_uuid());
  perform app.fn_pendiente_solicitar((r ->> 'pendiente_id')::uuid);
  assert pg_temp.error_de(format('select app.fn_decidir_pendiente(%L, %L)', r ->> 'pendiente_id', 'hecho')) like 'P0001: Este pendiente pide foto%';
end $$;

-- ── 4. La vecina no ve ni toca nada; con lo suyo, la misma regla ───────────────────
select pg_temp.como('00000000-0000-0000-0000-0000001315d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000001315c2');
do $$
declare p uuid;
begin
  assert app.fotos_guardadas(pg_temp.k('lab')) = 0;
  assert pg_temp.error_de(format('select app.fn_decidir_pendiente(%L, %L)', pg_temp.k('lab'), 'hecho')) like 'P0002:%';
  p := pg_temp.pedir(pg_temp.k('eb'), 'curacion');
  assert pg_temp.error_de(format('select app.fn_decidir_pendiente(%L, %L)', p, 'hecho')) like 'P0001: Este pendiente pide foto%';
end $$;

-- ── 5. Al egresar nadie se detiene y lo que no tuvo foto no queda como hecho ────────
select pg_temp.como('00000000-0000-0000-0000-0000001315d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000001315c1');
select pg_temp.guardar('sin', pg_temp.pedir(pg_temp.k('e1'), 'curacion'));
select app.fn_egresar_censo(pg_temp.k('e1'), 'alta', 'propios_medios', p_pendientes => 'resueltos');
do $$
begin
  assert (select estado = 'cancelado' and cierre_nota = 'Al egreso: sin la foto que pedía' from public.pendientes where id = pg_temp.k('sin'));
  assert (select egreso_en is not null from public.estancias where id = pg_temp.k('e1'));
end $$;
reset role;
rollback;
