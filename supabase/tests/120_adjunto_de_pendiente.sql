-- Pruebas de 0120 (docs/decisiones/2026-11-30-fotos-recorte-y-valoraciones.md): la foto de VPO,
-- VPA o electrocardiograma es un documento del paciente LIGADO al pendiente. Reserva con
-- pendiente (solo VPO/VPA/ECG de la misma estancia, solo documento), lectura con pendiente_id y
-- pendiente_tipo, identidad fija, llave foránea compuesta; RLS: otro servicio no lo ve; anónimo
-- y quien no captura no reservan. Sin privilegios nuevos de tabla.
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
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1970OR', p_diagnostico_texto => 'Fractura') ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.subir(archivo uuid) returns void
language sql as $$
  insert into storage.objects (bucket_id, name, owner, metadata)
  select a.bucket, a.ruta, auth.uid(), jsonb_build_object('size', a.bytes, 'mimetype', a.mime)
    from public.archivos a where a.id = archivo
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000120a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000120a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000120b1', '00000000-0000-0000-0000-0000000120a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000120b2', '00000000-0000-0000-0000-0000000120a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000120b1', '00000000-0000-0000-0000-0000000120a1', 10, '{}'),
  ('00000000-0000-0000-0000-0000000120b2', '00000000-0000-0000-0000-0000000120a2', 10, '{}');
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000120d' || n)::uuid, true from generate_series(1, 3) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000120c1', '00000000-0000-0000-0000-0000000120a1', '00000000-0000-0000-0000-0000000120b1', 'residente', 'Residente Prueba A'),
  ('00000000-0000-0000-0000-0000000120c2', '00000000-0000-0000-0000-0000000120a2', '00000000-0000-0000-0000-0000000120b2', 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000120c1', '00000000-0000-0000-0000-0000000120a1', '00000000-0000-0000-0000-0000000120b1', null, 'R2');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000120c2', '00000000-0000-0000-0000-0000000120a2', '00000000-0000-0000-0000-0000000120b2', null, 'R2');
-- d1: residente A · d2: residente B · d3: quirófano A
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000120b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000120b2') as b,
                                pg_temp.enlace_sin_persona('00000000-0000-0000-0000-0000000120b1', 'quirofano') as q;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000120d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000120d2', null, null)).id;
select (pg_temp.abrir_sin_persona((select q from tok), '00000000-0000-0000-0000-0000000120d3', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;

-- ── 0. Privilegios: nada nuevo a nivel tabla; la reserva solo para authenticated ──
do $$
begin
  assert not has_table_privilege('authenticated', 'public.adjuntos', 'INSERT, UPDATE, DELETE');
  assert not has_any_column_privilege('anon', 'public.adjuntos', 'SELECT');
  assert has_function_privilege('authenticated',
    'app.fn_reservar_adjunto(uuid, public.tipo_archivo, text, bigint, public.modalidad_estudio, text, text, date, integer, uuid, text)',
    'EXECUTE');
  assert not has_function_privilege('anon',
    'app.fn_reservar_adjunto(uuid, public.tipo_archivo, text, bigint, public.modalidad_estudio, text, text, date, integer, uuid, text)',
    'EXECUTE');
  assert to_regprocedure('app.fn_reservar_adjunto(uuid, public.tipo_archivo, text, bigint, public.modalidad_estudio, text, text, date, integer)')
         is null, 'la firma anterior ya no existe';
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000120d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000120c2');
select pg_temp.como('00000000-0000-0000-0000-0000000120d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000120c1');

-- ── 1. Reserva ligada a VPA, VPO y ECG ─────────────────────────────────────────
do $$
declare r jsonb; j public.adjuntos;
begin
  perform pg_temp.guardar('p1', pg_temp.ingresar('Uno', '1200000001'));
  perform pg_temp.guardar('p2', pg_temp.ingresar('Dos', '1200000002'));
  perform pg_temp.guardar('vpa', (app.fn_crear_pendiente(pg_temp.k('p1'), 'vpa')).id);
  perform pg_temp.guardar('vpo', (app.fn_crear_pendiente(pg_temp.k('p1'), 'vpo')).id);
  perform pg_temp.guardar('ecg', (app.fn_crear_pendiente(pg_temp.k('p1'), 'ecg')).id);
  perform pg_temp.guardar('otro', (app.fn_crear_pendiente(pg_temp.k('p1'), 'otro', 'Llamar a familiar')).id);
  perform pg_temp.guardar('vpa2', (app.fn_crear_pendiente(pg_temp.k('p2'), 'vpa')).id);

  -- Lo normal: se captura su resultado y luego se toma la foto (pendiente ya resuelto). Desde 0670
  -- la VPA ya no se palomea con «Ya está»: se cierra con su valoración.
  perform app.fn_capturar_valoracion(pg_temp.k('p1'), 'vpa', 'apto', p_pendiente => pg_temp.k('vpa'));
  assert (select estado from public.pendientes where id = pg_temp.k('vpa')) = 'resuelto';
  r := app.fn_reservar_adjunto(pg_temp.k('p1'), 'documento', 'application/pdf', 250000,
                               p_titulo => 'Valoración preanestésica (VPA)', p_paginas => 1,
                               p_pendiente => pg_temp.k('vpa'));
  assert r ->> 'pendiente_id' = pg_temp.k('vpa')::text, r::text;
  perform pg_temp.guardar('doc_vpa', (r ->> 'archivo_id')::uuid);
  perform pg_temp.guardar('adj_vpa', (r ->> 'adjunto_id')::uuid);
  select * into j from public.adjuntos where id = pg_temp.k('adj_vpa');
  assert j.pendiente_id = pg_temp.k('vpa') and j.tipo = 'documento' and j.titulo = 'Valoración preanestésica (VPA)';

  -- Abierto también vale (la foto llegó antes de palomear).
  r := app.fn_reservar_adjunto(pg_temp.k('p1'), 'documento', 'application/pdf', 200000,
                               p_titulo => 'Electrocardiograma', p_paginas => 1, p_pendiente => pg_temp.k('ecg'));
  perform pg_temp.guardar('doc_ecg', (r ->> 'archivo_id')::uuid);
  perform app.fn_reservar_adjunto(pg_temp.k('p1'), 'documento', 'application/pdf', 200000,
                                  p_titulo => 'Valoración preoperatoria (VPO)', p_pendiente => pg_temp.k('vpo'));

  -- Sin pendiente: igual que siempre.
  r := app.fn_reservar_adjunto(pg_temp.k('p1'), 'documento', 'application/pdf', 100000, p_titulo => 'Nota');
  assert r -> 'pendiente_id' = 'null'::jsonb;
  perform app.fn_reservar_adjunto(pg_temp.k('p1'), 'estudio', 'image/jpeg', 100000, p_modalidad => 'rx');

  -- Reglas
  assert pg_temp.error_de(format($q$select app.fn_reservar_adjunto('%s', 'estudio', 'image/jpeg', 1000, p_modalidad => 'rx', p_pendiente => '%s')$q$,
                                 pg_temp.k('p1'), pg_temp.k('vpa'))) like '22023:%VPO, VPA, electrocardiograma%', 'VPA: solo como documento (0135)';
  -- «Otro» admite su foto como evidencia (documento, 0401), no como estudio de imagen.
  assert pg_temp.error_de(format($q$select app.fn_reservar_adjunto('%s', 'estudio', 'image/jpeg', 1000, p_modalidad => 'rx', p_pendiente => '%s')$q$,
                                 pg_temp.k('p1'), pg_temp.k('otro'))) like '22023:%', 'otro: solo como documento';
  assert pg_temp.error_de(format($q$select app.fn_reservar_adjunto('%s', 'documento', 'application/pdf', 1000, p_titulo => 'X', p_pendiente => '%s')$q$,
                                 pg_temp.k('p1'), pg_temp.k('vpa2'))) like '22023:%', 'de la misma estancia';
  assert pg_temp.error_de(format($q$select app.fn_reservar_adjunto('%s', 'documento', 'application/pdf', 1000, p_titulo => 'X', p_pendiente => '%s')$q$,
                                 pg_temp.k('p1'), gen_random_uuid())) like '22023:%', 'pendiente inexistente';
end $$;

-- Otro servicio no reserva sobre esta estancia ni con su pendiente.
select pg_temp.como('00000000-0000-0000-0000-0000000120d2');
do $$
begin
  assert pg_temp.error_de(format($q$select app.fn_reservar_adjunto('%s', 'documento', 'application/pdf', 1000, p_titulo => 'X', p_pendiente => '%s')$q$,
                                 pg_temp.k('p1'), pg_temp.k('vpa'))) not like '22023:%VPO%', 'lo detiene antes la estancia';
end $$;
-- Quirófano no captura adjuntos.
select pg_temp.como('00000000-0000-0000-0000-0000000120d3');
do $$
begin
  assert pg_temp.error_de(format($q$select app.fn_reservar_adjunto('%s', 'documento', 'application/pdf', 1000, p_titulo => 'X', p_pendiente => '%s')$q$,
                                 pg_temp.k('p1'), pg_temp.k('vpa'))) like '42501:%';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000120d1');

-- ── 2. Subida, confirmación y lectura con el pendiente ─────────────────────────
do $$
begin
  perform pg_temp.subir(pg_temp.k('doc_vpa'));
  perform pg_temp.subir(pg_temp.k('doc_ecg'));
end $$;
reset role;
set local role service_role;
select app.fn_confirmar_archivo(pg_temp.k('doc_vpa'), sha256('pdf sintético vpa')) is not null;
select app.fn_confirmar_archivo(pg_temp.k('doc_ecg'), sha256('pdf sintético ecg')) is not null;
reset role;
set local role authenticated;
do $$
declare lista jsonb := app.adjuntos_de_estancia(pg_temp.k('p1')); vpa jsonb; ecg jsonb;
begin
  assert jsonb_array_length(lista) = 2, lista::text;
  select x into vpa from jsonb_array_elements(lista) x where x ->> 'archivo_id' = pg_temp.k('doc_vpa')::text;
  select x into ecg from jsonb_array_elements(lista) x where x ->> 'archivo_id' = pg_temp.k('doc_ecg')::text;
  assert vpa ->> 'pendiente_id' = pg_temp.k('vpa')::text and vpa ->> 'pendiente_tipo' = 'vpa', vpa::text;
  assert ecg ->> 'pendiente_tipo' = 'ecg' and ecg ->> 'tipo' = 'documento' and ecg ->> 'mime' = 'application/pdf';
  -- Compartir y abrir: los mismos de siempre.
  assert (app.fn_registrar_compartido(pg_temp.k('doc_vpa')) ->> 'archivo_id') = pg_temp.k('doc_vpa')::text;
  -- El conteo del censo lo cuenta como documento.
  assert (app.censo_adjuntos_conteo(pg_temp.k('p1')) ->> 'documentos')::int = 2;
end $$;

-- Otro servicio no lo ve.
select pg_temp.como('00000000-0000-0000-0000-0000000120d2');
do $$
begin
  assert app.adjuntos_de_estancia(pg_temp.k('p1')) = '[]'::jsonb;
  assert not exists (select from public.adjuntos where pendiente_id is not null);
end $$;
reset role;

-- ── 3. Identidad fija y llave foránea compuesta (como dueño) ──────────────────────
do $$
begin
  assert pg_temp.error_de(format($q$update public.adjuntos set pendiente_id = null where id = '%s'$q$, pg_temp.k('adj_vpa')))
         like 'P0001:%identidad%';
  perform pg_temp.guardar('suelto', (app.insertar_archivo('00000000-0000-0000-0000-0000000120b1', 'documento',
                                       'application/pdf', 1000, 'estancia', pg_temp.k('p1'), null)).id);
  assert pg_temp.error_de(format(
    $q$insert into public.adjuntos (unidad_id, servicio_id, estancia_id, paciente_id, archivo_id, tipo, titulo, pendiente_id)
       select j.unidad_id, j.servicio_id, j.estancia_id, j.paciente_id, '%s', 'documento', 'X', '%s'
         from public.adjuntos j where j.id = '%s'$q$, pg_temp.k('suelto'), pg_temp.k('vpa2'), pg_temp.k('adj_vpa')))
    like '23503:%adjuntos_pendiente_misma_estancia%', 'el pendiente debe ser de la misma estancia';
  -- La pareja tipo de archivo ↔ tipo de pendiente la valida la reserva (0135; ver 135_*.sql).
end $$;

rollback;
