-- Pruebas de la ronda 3 del censo (0076–0079, docs/decisiones/2026-11-30-salidas-labs-adjuntos.md):
-- laboratorios personalizados (agregar, corregir, anular, sugerencias, censo, ficha, entrega; no
-- entran al semáforo) y adjuntos del paciente sobre el módulo de archivos (reserva con datos y
-- cuota, tope por tipo, subida, confirmación del servidor, apertura y "compartido" registrados,
-- anulación del jefe, conteo y listas); RLS: propio, otro servicio, quirófano y anónimo.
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
create or replace function pg_temp.fila(n text) returns jsonb
language sql as $$
  select f from jsonb_array_elements(app.censo_del_dia() -> 'pacientes') f where f ->> 'estancia_id' = pg_temp.k(n)::text
$$;
-- Lo que Storage guarda al subir: tamaño y tipo en metadata (sustituto en Postgres simple).
create or replace function pg_temp.subir(archivo uuid) returns void
language sql as $$
  insert into storage.objects (bucket_id, name, owner, metadata)
  select a.bucket, a.ruta, auth.uid(), jsonb_build_object('size', a.bytes, 'mimetype', a.mime)
    from public.archivos a where a.id = archivo
$$;
create or replace function pg_temp.lecturas(archivo uuid, accion text) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from auditoria.lecturas l
   where l.objeto_tipo = 'archivo' and l.objeto_id = $1 and l.accion::text = $2
$$;
create or replace function pg_temp.cambios(tabla text) returns bigint
language sql security definer set search_path = pg_catalog, public as $$
  select count(*) from auditoria.cambios c where c.tabla = $1 and c.servicio_id = '00000000-0000-0000-0000-0000000077b1'
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000077a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000077a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000077b1', '00000000-0000-0000-0000-0000000077a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000077b2', '00000000-0000-0000-0000-0000000077a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000077b1', '00000000-0000-0000-0000-0000000077a1', 10,
   '{"censo": {"adjuntos_max_por_estancia": 3}}'),
  ('00000000-0000-0000-0000-0000000077b2', '00000000-0000-0000-0000-0000000077a2', 10, '{}');
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000077f1', false), ('00000000-0000-0000-0000-0000000077f2', false);
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000077d' || n)::uuid, true from generate_series(1, 4) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000077c1', '00000000-0000-0000-0000-0000000077a1',
   '00000000-0000-0000-0000-0000000077b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000077f1'),
  ('00000000-0000-0000-0000-0000000077c2', '00000000-0000-0000-0000-0000000077a2',
   '00000000-0000-0000-0000-0000000077b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000077f2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000077c3', '00000000-0000-0000-0000-0000000077a1', '00000000-0000-0000-0000-0000000077b1', 'residente', 'Residente Prueba A'),
  ('00000000-0000-0000-0000-0000000077c4', '00000000-0000-0000-0000-0000000077a1', '00000000-0000-0000-0000-0000000077b1', 'residente', 'Residente Prueba A2');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000077c3', '00000000-0000-0000-0000-0000000077a1', '00000000-0000-0000-0000-0000000077b1', null, 'R2');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000077c4', '00000000-0000-0000-0000-0000000077a1', '00000000-0000-0000-0000-0000000077b1', null, 'R3');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-000000007711', '00000000-0000-0000-0000-0000000077a1', '00000000-0000-0000-0000-0000000077b1', 'medico_base', 'Dr. Prueba M1');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol) values
  ('00000000-0000-0000-0000-000000007711', '00000000-0000-0000-0000-0000000077a1', '00000000-0000-0000-0000-0000000077b1', '99770001', null, 1);
-- d1: residente A · d2: residente A2 · d3: personal B · d4: quirófano A
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000077b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000077b2') as b,
                                pg_temp.enlace_sin_persona('00000000-0000-0000-0000-0000000077b1', 'quirofano') as q;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000077d1', null, null)).id;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000077d2', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000077d3', null, null)).id;
-- 0252: capturar exige persona declarada: el dispositivo de B eligió a su residente.
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000077cb', '00000000-0000-0000-0000-0000000077a2', '00000000-0000-0000-0000-0000000077b2', 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000077cb', '00000000-0000-0000-0000-0000000077a2', '00000000-0000-0000-0000-0000000077b2', null, 'R2');
update public.sesiones_dispositivo set personal_declarado_id = '00000000-0000-0000-0000-0000000077cb' where id = '00000000-0000-0000-0000-0000000077d3';
select (pg_temp.abrir_sin_persona((select q from tok), '00000000-0000-0000-0000-0000000077d4', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;
grant select on k to anon;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000077d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000077c4');
select pg_temp.como('00000000-0000-0000-0000-0000000077d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000077c3');

-- ── 1. Laboratorios personalizados: agregar ────────────────────────────────────
do $$
declare
  l public.laboratorios_personalizados;
  sem jsonb;
  clave uuid := gen_random_uuid();
begin
  perform pg_temp.guardar('p1', pg_temp.ingresar('Uno', '7700000001'));
  perform pg_temp.guardar('p2', pg_temp.ingresar('Dos', '7700000002'));
  sem := pg_temp.fila('p1') -> 'semaforo';

  -- La fecha de toma la pone quien captura (0154): sin ella no se guarda.
  assert pg_temp.error_de(format($q$select app.fn_agregar_laboratorio('%s', 'NT-proBNP', '1450')$q$, pg_temp.k('p1')))
         like '22023:%fecha de toma%', 'sin fecha no se guarda';
  l := app.fn_agregar_laboratorio(pg_temp.k('p1'), '  NT-proBNP ', '1450', 'pg/mL', p_clave_idempotencia => clave,
                                  p_tomado_en => now() - interval '1 hour');
  perform pg_temp.guardar('bnp', l.id);
  assert l.nombre = 'NT-proBNP' and l.valor = '1450' and l.valor_numero = 1450 and l.unidad = 'pg/mL', l::text;
  assert l.capturado_por = '00000000-0000-0000-0000-0000000077c3' and l.capturado_sesion = '00000000-0000-0000-0000-0000000077d1';
  assert l.tomado_en = now() - interval '1 hour', 'la fecha elegida, no la de captura';
  assert l.bateria_id is not null, 'un laboratorio suelto es una batería de un renglón';
  -- Idempotente
  assert (app.fn_agregar_laboratorio(pg_temp.k('p1'), 'NT-proBNP', '9999', p_clave_idempotencia => clave, p_tomado_en => now())).id = l.id;
  assert pg_temp.error_de(format($q$select app.fn_agregar_laboratorio('%s', 'X', '1', p_clave_idempotencia => '%s', p_tomado_en => now())$q$,
                                 pg_temp.k('p2'), clave)) like '22023:%', 'clave de otra estancia';
  -- Valores que no son número: se guardan tal cual, sin valor_numero
  l := app.fn_agregar_laboratorio(pg_temp.k('p1'), 'Anticuerpos   antinucleares', '1:160', p_tomado_en => now() - interval '2 hours');
  perform pg_temp.guardar('ana', l.id);
  assert l.nombre = 'Anticuerpos antinucleares' and l.valor = '1:160' and l.valor_numero is null and l.unidad is null;
  assert (app.fn_agregar_laboratorio(pg_temp.k('p1'), 'Troponina I', '< 0.01', 'ng/mL', p_tomado_en => now())).valor_numero is null;
  assert (app.fn_agregar_laboratorio(pg_temp.k('p2'), 'Prueba rápida', 'Negativo', p_tomado_en => now())).valor = 'Negativo';
  assert (app.fn_agregar_laboratorio(pg_temp.k('p2'), 'Base exceso', '-2.5', 'mmol/L', p_tomado_en => now())).valor_numero = -2.5;
  -- Rechazos
  assert pg_temp.error_de(format($q$select app.fn_agregar_laboratorio('%s', 'Hb', '9', p_tomado_en => now())$q$, pg_temp.k('p1')))
         like '22023:%laboratorio fijo%', 'Hb es fijo';
  assert pg_temp.error_de(format($q$select app.fn_agregar_laboratorio('%s', 'glucosa', '90', p_tomado_en => now())$q$, pg_temp.k('p1'))) like '22023:%';
  assert pg_temp.error_de(format($q$select app.fn_agregar_laboratorio('%s', ' ', '9', p_tomado_en => now())$q$, pg_temp.k('p1'))) like '22023:%';
  assert pg_temp.error_de(format($q$select app.fn_agregar_laboratorio('%s', 'Lactato', '', p_tomado_en => now())$q$, pg_temp.k('p1'))) like '22023:%';
  assert pg_temp.error_de(format($q$select app.fn_agregar_laboratorio('%s', 'Lactato', '2', repeat('x', 21), p_tomado_en => now())$q$,
                                 pg_temp.k('p1'))) like '22023:%';
  assert pg_temp.error_de(format($q$select app.fn_agregar_laboratorio('%s', 'Lactato', '2', p_tomado_en => now() + interval '1 hour')$q$,
                                 pg_temp.k('p1'))) like '22023:%', 'futuro';
  assert pg_temp.error_de(format($q$select app.fn_agregar_laboratorio('%s', 'Lactato', '2', p_tomado_en => now() - interval '800 days')$q$,
                                 pg_temp.k('p1'))) like '22023:%', 'de otro internamiento';
  -- No entran al semáforo
  assert pg_temp.fila('p1') -> 'semaforo' = sem, 'el semáforo no cambia';
end $$;

-- ── 2. Corregir y anular (sin delete) ──────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000077d2');
do $$
declare l public.laboratorios_personalizados;
begin
  l := app.fn_corregir_laboratorio_personalizado(pg_temp.k('bnp'), 'NT-proBNP', '1500', 'pg/mL', p_version_leida => 1);
  assert l.valor = '1500' and l.valor_numero = 1500 and l.version = 2 and l.corregido_en is not null
     and l.corregido_por = '00000000-0000-0000-0000-0000000077c4', l::text;
  assert l.capturado_por = '00000000-0000-0000-0000-0000000077c3', 'quien lo capturó no cambia';
  -- Sin cambios: nada
  assert (app.fn_corregir_laboratorio_personalizado(pg_temp.k('bnp'), 'NT-proBNP', '1500', 'pg/mL')).version = 2;
  assert pg_temp.error_de(format($q$select app.fn_corregir_laboratorio_personalizado('%s', 'NT-proBNP', '1', p_version_leida => 1)$q$,
                                 pg_temp.k('bnp'))) like 'PT409:%', 'versión vieja';
  assert pg_temp.error_de(format($q$select app.fn_corregir_laboratorio_personalizado('%s', 'TSH', '1')$q$,
                                 pg_temp.k('bnp'))) like '22023:%';
  -- Anular: con motivo, definitivo
  assert pg_temp.error_de(format($q$select app.fn_anular_laboratorio_personalizado('%s', '  ')$q$, pg_temp.k('ana'))) like '22023:%';
  l := app.fn_anular_laboratorio_personalizado(pg_temp.k('ana'), 'Era de otro paciente');
  assert l.anulado_en is not null and l.anulado_motivo = 'Era de otro paciente'
     and l.anulado_por = '00000000-0000-0000-0000-0000000077c4';
  assert (app.fn_anular_laboratorio_personalizado(pg_temp.k('ana'), 'Otro')).anulado_motivo = 'Era de otro paciente';
  assert pg_temp.error_de(format($q$select app.fn_corregir_laboratorio_personalizado('%s', 'ANA', '1:80')$q$,
                                 pg_temp.k('ana'))) like 'P0001:%', 'anulado no se corrige';
  -- Sin escritura directa ni delete
  assert pg_temp.error_de($q$delete from public.laboratorios_personalizados$q$) like '42501:%';
  assert pg_temp.error_de(format($q$update public.laboratorios_personalizados set valor = '1' where id = '%s'$q$,
                                 pg_temp.k('bnp'))) like '42501:%';
  assert pg_temp.error_de($q$insert into public.laboratorios_personalizados (unidad_id, servicio_id, estancia_id, nombre, valor, tomado_en)
                             values (gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), 'x', '1', now())$q$) like '42501:%';
end $$;

-- ── 3. Lecturas: ficha, censo, entrega, sugerencias ────────────────────────────
do $$
declare f jsonb := pg_temp.fila('p1'); lista jsonb; s jsonb; g jsonb := app.entrega_de_guardia(); sec jsonb;
begin
  lista := app.laboratorios_personalizados_de(pg_temp.k('p1'));
  assert jsonb_array_length(lista) = 2, lista::text;                                 -- BNP y troponina
  assert jsonb_array_length(app.laboratorios_personalizados_de(pg_temp.k('p1'), true)) = 3, 'con el anulado';
  assert lista -> 0 ->> 'capturado_por' is not null and (lista -> 0 -> 'capturado_por' ->> 'nombre') like 'Residente%';
  assert (f #>> '{labs_personalizados,total}')::int = 2, f -> 'labs_personalizados';
  assert (f #>> '{labs_personalizados,de_la_guardia}')::int = 2;
  assert (select array_agg(x ->> 'nombre' order by x ->> 'nombre') from jsonb_array_elements(f #> '{labs_personalizados,ultimos}') x)
         = array['NT-proBNP', 'Troponina I'];
  assert f -> 'adjuntos' = '{"estudios": 0, "documentos": 0}'::jsonb, f -> 'adjuntos';
  -- Entrega de guardia: sección de laboratorios de la guardia, al final
  assert (select x ->> 'clave' from jsonb_array_elements(g -> 'secciones') with ordinality s (x, o) order by o desc limit 1) = 'laboratorios';
  select x into sec from jsonb_array_elements(g -> 'secciones') x where x ->> 'clave' = 'laboratorios';
  -- 0331: la entrega cubre la guardia que se entrega (hasta las 07:00 del corte); lo capturado
  -- ahora, de 07:00 a 19:00, es de la guardia entrante (la siguiente entrega).
  if now() < (select hasta from app.periodo_de_la_entrega()) then
    assert jsonb_array_length(sec -> 'pacientes') = 2, sec::text;
    assert (select jsonb_array_length(p -> 'laboratorios_guardia') from jsonb_array_elements(sec -> 'pacientes') p
             where p ->> 'estancia_id' = pg_temp.k('p1')::text) = 2;
  else
    assert jsonb_array_length(sec -> 'pacientes') = 0, sec::text;
  end if;
  -- Sugerencias: lo usado en el servicio, con la unidad más usada
  perform app.fn_agregar_laboratorio(pg_temp.k('p2'), 'NT-proBNP', '300', 'pg/mL', p_tomado_en => now());
  perform app.fn_agregar_laboratorio(pg_temp.k('p2'), 'nt-probnp', '310', p_tomado_en => now());
  s := app.sugerencias_laboratorio('probnp');
  assert jsonb_array_length(s) = 1 and s -> 0 ->> 'nombre' = 'NT-proBNP' and s -> 0 ->> 'unidad' = 'pg/mL'
     and (s -> 0 ->> 'usos')::int = 3, s::text;
  s := app.sugerencias_laboratorio();
  assert s -> 0 ->> 'nombre' = 'NT-proBNP', 'la más usada primero';
  assert not exists (select from jsonb_array_elements(s) x where x ->> 'nombre' like 'Anticuerpos%'), 'sin anulados';
end $$;

-- Otro servicio, quirófano y anónimo
select pg_temp.como('00000000-0000-0000-0000-0000000077d3');
select pg_temp.entrar_alguien_al_piso();
do $$
begin
  assert pg_temp.error_de(format($q$select app.fn_agregar_laboratorio('%s', 'Lactato', '2', p_tomado_en => now())$q$, pg_temp.k('p1'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_corregir_laboratorio_personalizado('%s', 'X', '2')$q$, pg_temp.k('bnp'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_anular_laboratorio_personalizado('%s', 'x')$q$, pg_temp.k('bnp'))) like 'P0002:%';
  assert (select count(*) from public.laboratorios_personalizados) = 0, 'otro servicio no ve';
  assert app.sugerencias_laboratorio() = '[]'::jsonb;
  assert app.laboratorios_personalizados_de(pg_temp.k('p1')) = '[]'::jsonb;
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000077d4');
do $$
begin
  assert (select count(*) from public.laboratorios_personalizados) = 0, 'un equipo sin persona (1460), no los lee';
  assert pg_temp.error_de(format($q$select app.fn_agregar_laboratorio('%s', 'Lactato', '2', p_tomado_en => now())$q$, pg_temp.k('p1'))) like '42501:%';
end $$;
reset role;
set local role anon;
select pg_temp.como(null);
do $$
begin
  assert pg_temp.error_de(format($q$select app.fn_agregar_laboratorio('%s', 'Lactato', '2', p_tomado_en => now())$q$, pg_temp.k('p1'))) like '42501:%';
  assert pg_temp.error_de($q$select count(*) from public.laboratorios_personalizados$q$) like '42501:%';
  assert pg_temp.error_de($q$select count(*) from public.adjuntos$q$) like '42501:%';
end $$;
reset role;

-- ── 4. Adjuntos: reserva, reglas y cuota ───────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000077d1');
do $$
declare r jsonb; a public.archivos; j public.adjuntos;
begin
  assert app.limite_bytes_tipo_archivo('estudio') = 3145728 and app.limite_bytes_tipo_archivo('documento') = 10485760;
  assert app.limite_bytes_tipo_archivo('cartilla') = app.limite_bytes_bucket('temporal'), 'los demás: su bucket';
  assert app.bucket_de_tipo_archivo('estudio') = 'evidencia' and app.bucket_de_tipo_archivo('documento') = 'evidencia';
  assert app.lectores_de_tipo_archivo('estudio') = array['jefe', 'personal'];

  r := app.fn_reservar_adjunto(pg_temp.k('p1'), 'estudio', 'image/jpeg', 420000, p_modalidad => 'rx',
                               p_descripcion => ' Cadera   derecha AP ');
  perform pg_temp.guardar('rx', (r ->> 'archivo_id')::uuid);
  perform pg_temp.guardar('rx_adj', (r ->> 'adjunto_id')::uuid);
  select * into a from public.archivos where id = pg_temp.k('rx');
  assert a.tipo = 'estudio' and a.bucket = 'evidencia' and a.recurso_tipo = 'estancia' and a.recurso_id = pg_temp.k('p1')
     and a.ruta like '00000000-0000-0000-0000-0000000077b1/estudio/%.jpg' and a.subido_en is null
     and a.creado_por = '00000000-0000-0000-0000-0000000077c3', a::text;
  assert r ->> 'bucket' = a.bucket and r ->> 'ruta' = a.ruta and (r #>> '{cuota,archivos}')::int = 1
     and (r #>> '{cuota,max_archivos}')::int = 3, r::text;
  select * into j from public.adjuntos where id = pg_temp.k('rx_adj');
  assert j.modalidad = 'rx' and j.descripcion = 'Cadera derecha AP' and j.fecha = app.fecha_merida(now())
     and j.paciente_id = (select paciente_id from public.estancias where id = pg_temp.k('p1'));

  r := app.fn_reservar_adjunto(pg_temp.k('p1'), 'documento', 'application/pdf', 900000,
                               p_titulo => 'Valoración de Medicina Interna', p_paginas => 3,
                               p_fecha => app.fecha_merida(now()) - 1);
  perform pg_temp.guardar('doc', (r ->> 'archivo_id')::uuid);
  perform pg_temp.guardar('doc_adj', (r ->> 'adjunto_id')::uuid);
  assert (select ruta like '%/documento/%.pdf' from public.archivos where id = pg_temp.k('doc'));

  -- Reglas por tipo
  assert pg_temp.error_de(format($q$select app.fn_reservar_adjunto('%s', 'estudio', 'image/jpeg', 1000)$q$, pg_temp.k('p1')))
         like '22023:%tipo de estudio%', 'estudio sin modalidad';
  assert pg_temp.error_de(format($q$select app.fn_reservar_adjunto('%s', 'documento', 'application/pdf', 1000)$q$, pg_temp.k('p1')))
         like '22023:%título%', 'documento sin título';
  assert pg_temp.error_de(format($q$select app.fn_reservar_adjunto('%s', 'documento', 'image/jpeg', 1000, p_titulo => 'X')$q$,
                                 pg_temp.k('p1'))) like '22023:%Formato%', 'el documento es PDF';
  assert pg_temp.error_de(format($q$select app.fn_reservar_adjunto('%s', 'estudio', 'application/pdf', 1000, p_modalidad => 'tac')$q$,
                                 pg_temp.k('p1'))) like '22023:%Formato%', 'el estudio es imagen';
  assert pg_temp.error_de(format($q$select app.fn_reservar_adjunto('%s', 'estudio', 'image/jpeg', 3145729, p_modalidad => 'tac')$q$,
                                 pg_temp.k('p1'))) like '22023:%3 MB%', 'tope del estudio';
  assert pg_temp.error_de(format($q$select app.fn_reservar_adjunto('%s', 'documento', 'application/pdf', 10485761, p_titulo => 'X')$q$,
                                 pg_temp.k('p1'))) like '22023:%10 MB%', 'tope del documento';
  assert pg_temp.error_de(format($q$select app.fn_reservar_adjunto('%s', 'cartilla', 'image/jpeg', 1000)$q$, pg_temp.k('p1')))
         like '22023:%';
  assert pg_temp.error_de(format($q$select app.fn_reservar_adjunto('%s', 'estudio', 'image/jpeg', 1000, p_modalidad => 'rx', p_fecha => app.fecha_merida(now()) + 3)$q$,
                                 pg_temp.k('p1'))) like '22023:%futura%';
  assert pg_temp.error_de(format($q$select app.fn_reservar_adjunto('%s', 'estudio', 'image/jpeg', 1000, p_modalidad => 'rx', p_paginas => 2)$q$,
                                 pg_temp.k('p1'))) like '22023:%';
  -- Solo con su propia reserva (que guarda los datos y aplica la cuota)
  assert pg_temp.error_de(format($q$select app.fn_reservar_archivo('estudio', 'image/jpeg', 1000, 'estancia', '%s')$q$,
                                 pg_temp.k('p1'))) like '42501:%';
  -- Cuota (este servicio: 3 por estancia): la tercera entra, la cuarta no
  perform pg_temp.guardar('tac', (app.fn_reservar_adjunto(pg_temp.k('p1'), 'estudio', 'image/webp', 300000, p_modalidad => 'tac') ->> 'archivo_id')::uuid);
  assert pg_temp.error_de(format($q$select app.fn_reservar_adjunto('%s', 'estudio', 'image/jpeg', 1000, p_modalidad => 'rm')$q$,
                                 pg_temp.k('p1'))) like '22023:%límite de adjuntos%', 'cuota';
  -- Otra estancia tiene su propia cuota
  perform app.fn_reservar_adjunto(pg_temp.k('p2'), 'estudio', 'image/jpeg', 1000, p_modalidad => 'otro');
end $$;

-- ── 5. Subida, confirmación del servidor, apertura y "compartido" ───────────────
do $$
begin
  perform pg_temp.subir(pg_temp.k('rx'));
  perform pg_temp.subir(pg_temp.k('doc'));
  -- Pendiente: no aparece en la ficha ni cuenta en el censo
  assert app.adjuntos_de_estancia(pg_temp.k('p1')) = '[]'::jsonb;
  assert pg_temp.error_de(format($q$select app.fn_confirmar_archivo('%s', sha256('x'))$q$, pg_temp.k('rx'))) like '42501:%',
         'confirmar es del servidor';
end $$;
reset role;
set local role service_role;
select app.fn_confirmar_archivo(pg_temp.k('rx'), sha256('foto sintética de prueba')) is not null;
select app.fn_confirmar_archivo(pg_temp.k('doc'), sha256('pdf sintético de prueba')) is not null;
reset role;
set local role authenticated;
do $$
declare lista jsonb := app.adjuntos_de_estancia(pg_temp.k('p1')); f jsonb := pg_temp.fila('p1'); ab record; c jsonb;
begin
  assert jsonb_array_length(lista) = 2, lista::text;
  assert lista -> 0 ->> 'tipo' = 'estudio' and lista -> 0 ->> 'modalidad' = 'rx' and lista -> 0 ->> 'descripcion' = 'Cadera derecha AP'
     and (lista -> 0 -> 'creado_por' ->> 'nombre') = 'Residente Prueba A', 'más reciente (fecha de hoy) primero';
  assert lista -> 1 ->> 'titulo' = 'Valoración de Medicina Interna' and (lista -> 1 ->> 'paginas')::int = 3;
  assert f -> 'adjuntos' = '{"estudios": 1, "documentos": 1}'::jsonb, f -> 'adjuntos';
  assert jsonb_array_length(app.adjuntos_de_paciente((select paciente_id from public.estancias where id = pg_temp.k('p1')))) = 2;
  -- Abrir: queda en auditoria.lecturas
  select * into ab from app.fn_abrir_archivo(pg_temp.k('rx'));
  assert ab.bucket = 'evidencia' and ab.mime = 'image/jpeg';
  assert pg_temp.lecturas(pg_temp.k('rx'), 'ver') = 1;
  -- Compartir fuera: solo se registra
  c := app.fn_registrar_compartido(pg_temp.k('doc'));
  assert c ->> 'archivo_id' = pg_temp.k('doc')::text;
  assert pg_temp.lecturas(pg_temp.k('doc'), 'compartir') = 1;
  -- Imprimir (1411): con su propia acción, sin contar como compartido
  c := app.fn_registrar_impreso(pg_temp.k('doc'));
  assert c ->> 'archivo_id' = pg_temp.k('doc')::text;
  assert pg_temp.lecturas(pg_temp.k('doc'), 'imprimir') = 1 and pg_temp.lecturas(pg_temp.k('doc'), 'compartir') = 1;
  assert pg_temp.error_de(format($q$select app.fn_registrar_compartido('%s')$q$, pg_temp.k('tac'))) like 'P0002:%', 'pendiente';
  assert pg_temp.error_de(format($q$select app.fn_registrar_impreso('%s')$q$, pg_temp.k('tac'))) like 'P0002:%', 'pendiente';
  -- Editar los datos (no el contenido)
  assert (app.fn_editar_adjunto(pg_temp.k('rx_adj'), 'rx', 'Cadera derecha AP y lateral', p_version_leida => 1)).version = 2;
  assert pg_temp.error_de(format($q$select app.fn_editar_adjunto('%s', 'rx', 'X', p_version_leida => 1)$q$, pg_temp.k('rx_adj')))
         like 'PT409:%';
  assert pg_temp.error_de(format($q$select app.fn_editar_adjunto('%s', null, 'X')$q$, pg_temp.k('rx_adj'))) like '22023:%';
  assert pg_temp.error_de(format($q$select app.fn_editar_adjunto('%s', p_titulo => ' ')$q$, pg_temp.k('doc_adj'))) like '22023:%';
  -- Sin escritura directa ni delete
  assert pg_temp.error_de($q$delete from public.adjuntos$q$) like '42501:%';
  assert pg_temp.error_de(format($q$update public.adjuntos set descripcion = 'x' where id = '%s'$q$, pg_temp.k('rx_adj'))) like '42501:%';
end $$;

-- Otro servicio y quirófano: no ven, no abren, no registran
select pg_temp.como('00000000-0000-0000-0000-0000000077d3');
do $$
begin
  assert (select count(*) from public.adjuntos) = 0;
  assert app.adjuntos_de_estancia(pg_temp.k('p1')) = '[]'::jsonb;
  assert pg_temp.error_de(format($q$select * from app.fn_abrir_archivo('%s')$q$, pg_temp.k('rx'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_registrar_compartido('%s')$q$, pg_temp.k('rx'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_registrar_impreso('%s')$q$, pg_temp.k('rx'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_reservar_adjunto('%s', 'estudio', 'image/jpeg', 1000, p_modalidad => 'rx')$q$,
                                 pg_temp.k('p1'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_editar_adjunto('%s', 'rx', 'X')$q$, pg_temp.k('rx_adj'))) like 'P0002:%';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000077d4');
do $$
begin
  assert (select count(*) from public.adjuntos) = 0, 'quirófano no ve adjuntos';
  assert pg_temp.error_de(format($q$select * from app.fn_abrir_archivo('%s')$q$, pg_temp.k('rx'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_registrar_compartido('%s')$q$, pg_temp.k('rx'))) like '42501:%';
  assert pg_temp.error_de(format($q$select app.fn_registrar_impreso('%s')$q$, pg_temp.k('rx'))) like '42501:%';
end $$;

-- ── 6. Anulación (solo el jefe, con motivo) ────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000077d1');
do $$
begin
  assert pg_temp.error_de(format($q$select app.fn_anular_archivo('%s', 'x')$q$, pg_temp.k('rx'))) like '42501:%';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000077f2');
do $$
begin
  assert pg_temp.error_de(format($q$select app.fn_anular_archivo('%s', 'x')$q$, pg_temp.k('rx'))) like 'P0002:%', 'jefe ajeno';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000077f1');
do $$
declare lista jsonb;
begin
  assert (app.fn_anular_archivo(pg_temp.k('rx'), 'Foto de otro paciente')).anulado_en is not null;
  lista := app.adjuntos_de_estancia(pg_temp.k('p1'));
  assert jsonb_array_length(lista) = 2 and exists (select from jsonb_array_elements(lista) x
                                                    where x ->> 'archivo_id' = pg_temp.k('rx')::text and x ->> 'anulado_en' is not null),
         'el jefe ve el anulado, marcado';
  assert pg_temp.fila('p1') -> 'adjuntos' = '{"estudios": 0, "documentos": 1}'::jsonb, 'el anulado no cuenta';
  -- La anulación libera cuota: cabe otro
  perform app.fn_reservar_adjunto(pg_temp.k('p1'), 'estudio', 'image/jpeg', 1000, p_modalidad => 'rm');
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000077d1');
do $$
begin
  assert jsonb_array_length(app.adjuntos_de_estancia(pg_temp.k('p1'))) = 1, 'el personal ya no ve el anulado';
  assert pg_temp.error_de(format($q$select * from app.fn_abrir_archivo('%s')$q$, pg_temp.k('rx'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_registrar_compartido('%s')$q$, pg_temp.k('rx'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_registrar_impreso('%s')$q$, pg_temp.k('rx'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_editar_adjunto('%s', 'rx', 'Y')$q$, pg_temp.k('rx_adj'))) like 'P0002:%'
         or pg_temp.error_de(format($q$select app.fn_editar_adjunto('%s', 'rx', 'Y')$q$, pg_temp.k('rx_adj'))) like 'P0001:%';
end $$;
reset role;

-- ── 7. Auditoría y cadena ──────────────────────────────────────────────────────
do $$
begin
  assert pg_temp.cambios('public.laboratorios_personalizados') >= 8, 'altas, corrección y anulación auditadas';
  assert pg_temp.cambios('public.adjuntos') >= 5, 'altas y edición auditadas';
  assert (select count(*) from auditoria.cambios c where c.tabla = 'public.laboratorios_personalizados'
            and c.operacion = 'U' and c.antes ->> 'valor' = '1450' and c.despues ->> 'valor' = '1500') = 1, 'lo anterior queda';
  assert auditoria.verificar_cadena('00000000-0000-0000-0000-0000000077b1') is null, 'cadena íntegra';
end $$;

rollback;
