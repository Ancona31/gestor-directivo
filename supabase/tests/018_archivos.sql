-- Pruebas de 0018 (archivos y Storage): reglas por tipo, reserva, subida (política de inserción
-- de storage.objects), confirmación del servidor, lectura propia sí / otro servicio no / anónimo
-- no, sin borrado, anulación del jefe, caducidad, inmutabilidad y auditoría.
-- En Postgres simple, storage.objects es el del sustituto (supabase/local/sustituto_auth.sql):
-- aquí se prueban las políticas, no la subida real ni las URLs firmadas.
begin;
\ir lib/computadora_del_piso.sql
set constraints all immediate;  -- encadena la auditoría en cada sentencia para poder verificarla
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

create or replace function pg_temp.filas(consulta text) returns bigint
language plpgsql as $$
declare n bigint;
begin
  execute consulta;
  get diagnostics n = row_count;
  return n;
end $$;

-- La reserva general es interna (1548): la llaman otras funciones, con la sesión de quien sube.
create function pg_temp.reservar(p_tipo public.tipo_archivo, p_mime text, p_bytes bigint, p_recurso_tipo text default null, p_recurso_id uuid default null)
returns public.archivos language sql security definer as $$ select app.fn_reservar_archivo($1, $2, $3, $4, $5) $$;

create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;

create temp table k (nombre text primary key, id uuid not null, ruta text);
create or replace function pg_temp.k(n text) returns uuid
language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.ruta(n text) returns text
language sql as $$ select ruta from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, a public.archivos) returns uuid
language sql as $$
  insert into k values (n, a.id, a.ruta) on conflict (nombre) do update set id = excluded.id, ruta = excluded.ruta
  returning id
$$;
-- Lo que Storage guarda al subir: tamaño y tipo en metadata.
create or replace function pg_temp.subir(bucket text, ruta text, bytes bigint, mime text) returns void
language sql as $$
  insert into storage.objects (bucket_id, name, owner, metadata)
  values (bucket, ruta, auth.uid(), jsonb_build_object('size', bytes, 'mimetype', mime))
$$;
-- Intento de borrado: la RLS no deja borrar nada (0 filas). En Supabase real, además, un
-- disparador de Storage (storage.protect_delete) rechaza todo delete directo: también cuenta.
create or replace function pg_temp.borrar_objetos() returns bigint
language plpgsql as $$
declare n bigint;
begin
  delete from storage.objects where bucket_id in ('evidencia', 'snapshots', 'temporal', 'respaldos');
  get diagnostics n = row_count;
  return n;
exception when others then
  return 0;
end $$;
create or replace function pg_temp.objetos_visibles() returns bigint
language sql as $$ select count(*) from storage.objects where bucket_id in ('evidencia', 'snapshots', 'temporal', 'respaldos') $$;

-- ── Reglas puras ───────────────────────────────────────────────────────────────
do $$
begin
  assert app.bucket_de_tipo_archivo('cartilla') = 'temporal';
  assert app.bucket_de_tipo_archivo('hoja_consumo') = 'evidencia';
  assert app.bucket_de_tipo_archivo('pdf_snapshot') = 'snapshots' and app.bucket_de_tipo_archivo('pdf_reporte') = 'snapshots';
  assert app.bucket_de_tipo_archivo('respaldo') = 'respaldos';
  assert app.extension_de_mime('image/jpeg') = 'jpg' and app.extension_de_mime('application/pdf') = 'pdf';
  assert app.extension_de_mime('text/html') is null;
  assert app.cargadores_de_tipo_archivo('pdf_snapshot') = '{}', 'el snapshot solo lo sube el servidor';
  assert not ('personal' = any (app.lectores_de_tipo_archivo('documento_conflicto'))), 'conflicto solo jefe';
  -- Cada tipo tiene bucket, formatos con extensión y un límite
  assert not exists (select from unnest(enum_range(null::public.tipo_archivo)) t
                      where app.limite_bytes_bucket(app.bucket_de_tipo_archivo(t)) is null
                         or cardinality(app.mimes_de_tipo_archivo(t)) = 0
                         or exists (select from unnest(app.mimes_de_tipo_archivo(t)) m
                                     where app.extension_de_mime(m) is null)), 'reglas completas por tipo';
end $$;

-- Buckets privados creados por la migración con su límite y formatos
do $$
begin
  assert (select count(*) from storage.buckets
           where id in ('evidencia', 'snapshots', 'temporal', 'respaldos') and not public) = 4;
  assert (select file_size_limit from storage.buckets where id = 'temporal') = 10485760;
  assert (select allowed_mime_types from storage.buckets where id = 'temporal')
       = array['image/jpeg', 'image/png', 'image/webp'];
  assert (select allowed_mime_types from storage.buckets where id = 'snapshots') = array['application/pdf'];
end $$;
-- Idempotente: volver a configurar no duplica ni falla
call app.configurar_almacenamiento();
do $$
begin
  assert (select count(*) from pg_policy where polrelid = 'storage.objects'::regclass and polname like 'gestor\_archivos\_%') = 1, 'solo subir (1533)';
end $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000000a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000000a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000a2', 'Ortopedia B', 'ortopedia');
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000000f1', false), ('00000000-0000-0000-0000-0000000000f2', false);
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000000d' || n)::uuid, true from generate_series(1, 6) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1',
   '00000000-0000-0000-0000-0000000000b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000000f1'),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000a2',
   '00000000-0000-0000-0000-0000000000b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000000f2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'residente', 'Residente Prueba A');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', null, 'R2');
insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo) values
  ('00000000-0000-0000-0000-00000000aa01', '00000000-0000-0000-0000-0000000000a1',
   '00000000-0000-0000-0000-0000000000b1', '1111111111', '1M1980OR', 'Paciente Prueba A'),
  ('00000000-0000-0000-0000-00000000aa02', '00000000-0000-0000-0000-0000000000a2',
   '00000000-0000-0000-0000-0000000000b2', '2222222222', '1F1985OR', 'Paciente Prueba B');
insert into public.estancias (id, unidad_id, servicio_id, paciente_id, clave_idempotencia, via_ingreso, edad_al_ingreso) values
  ('00000000-0000-0000-0000-00000000ee01', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
   '00000000-0000-0000-0000-00000000aa01', gen_random_uuid(), 'urgencias', 45),
  ('00000000-0000-0000-0000-00000000ee02', '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000b2',
   '00000000-0000-0000-0000-00000000aa02', gen_random_uuid(), 'urgencias', 40);

-- d1 y d5 personal A · d2 personal B · d3 quirófano A · d4 kiosko A · d6 pantalla A
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000000b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000000b2') as b,
                                pg_temp.enlace_sin_persona('00000000-0000-0000-0000-0000000000b1', 'quirofano') as q,
                                pg_temp.enlace_sin_persona('00000000-0000-0000-0000-0000000000b1', 'kiosko') as k,
                                pg_temp.enlace_sin_persona('00000000-0000-0000-0000-0000000000b1', 'pantalla') as p;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000000d1', 'Navegador d1', '10.0.0.1')).id;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000000d5', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000000d2', null, null)).id;
select (pg_temp.abrir_sin_persona((select q from tok), '00000000-0000-0000-0000-0000000000d3', null, null)).id;
select (pg_temp.abrir_sin_persona((select k from tok), '00000000-0000-0000-0000-0000000000d4', null, null)).id;
select (pg_temp.abrir_sin_persona((select p from tok), '00000000-0000-0000-0000-0000000000d6', null, null)).id;

grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;

-- ── Anónimo: nada ──────────────────────────────────────────────────────────────
set local role anon;
select pg_temp.como(null);
do $$
begin
  assert pg_temp.error_de('select count(*) from public.archivos') like '42501:%', 'anon no lee archivos';
  assert pg_temp.error_de($q$select app.fn_reservar_archivo('cartilla', 'image/jpeg', 100)$q$) like '42501:%',
    'anon no reserva';
  assert pg_temp.error_de($q$select * from app.fn_abrir_archivo(gen_random_uuid())$q$) like '42501:%', 'anon no abre';
end $$;
reset role;

-- ── Reserva desde el personal de A ─────────────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000000c3');
do $$
declare a public.archivos;
begin
  assert pg_temp.error_de($q$select app.fn_reservar_archivo('otro', 'application/pdf', 100)$q$) like '42501:%', 'la general no se llama desde la app (1548)';
  a := pg_temp.reservar('cartilla', 'image/jpeg', 480000, 'estancia', '00000000-0000-0000-0000-00000000ee01');
  perform pg_temp.guardar('cartilla', a);
  assert a.bucket = 'temporal' and a.servicio_id = '00000000-0000-0000-0000-0000000000b1'
     and a.unidad_id = '00000000-0000-0000-0000-0000000000a1', a::text;
  assert a.ruta = format('00000000-0000-0000-0000-0000000000b1/cartilla/%s/%s.jpg',
                         to_char(now() at time zone 'America/Merida', 'YYYY/MM'), a.id), a.ruta;
  assert a.subido_en is null and a.sha256 is null, 'pendiente';
  assert a.caduca_en = now() + interval '30 days', 'la cartilla caduca a los 30 días';
  assert a.creado_por_sesion = '00000000-0000-0000-0000-0000000000d1'
     and a.creado_por = '00000000-0000-0000-0000-0000000000c3', 'sesión y nombre declarado';

  a := pg_temp.reservar('otro', 'application/pdf', 1000);
  perform pg_temp.guardar('otro', a);
  assert a.bucket = 'evidencia' and a.caduca_en is null and a.ruta like '%.pdf';

  -- Lo que el personal no sube, formatos, tamaños y recursos
  assert pg_temp.error_de($q$select pg_temp.reservar('pdf_snapshot', 'application/pdf', 100)$q$)
    like '42501:%', 'el snapshot es del servidor';
  assert pg_temp.error_de($q$select pg_temp.reservar('documento_conflicto', 'application/pdf', 100)$q$)
    like '42501:%', 'el documento de conflicto es del jefe';
  assert pg_temp.error_de($q$select pg_temp.reservar('respaldo', 'application/gzip', 100)$q$)
    like '42501:%', 'el respaldo es del servidor';
  assert pg_temp.error_de($q$select pg_temp.reservar('cartilla', 'application/pdf', 100)$q$)
    like '22023:%Formato%', 'la cartilla es imagen';
  assert pg_temp.error_de($q$select pg_temp.reservar('otro', 'text/html', 100)$q$)
    like '22023:%Formato%', 'html no';
  assert pg_temp.error_de($q$select pg_temp.reservar('cartilla', 'image/jpeg', 10485761)$q$)
    like '22023:%MB%', 'más de 10 MB en temporal';
  assert pg_temp.error_de($q$select pg_temp.reservar('cartilla', 'image/jpeg', 0)$q$) like '22023:%';
  assert pg_temp.error_de($q$select pg_temp.reservar('cartilla', 'image/jpeg', 10,
    'estancia', '00000000-0000-0000-0000-00000000ee02')$q$) like 'P0002:%', 'estancia de otro servicio';
  assert pg_temp.error_de($q$select pg_temp.reservar('cartilla', 'image/jpeg', 10,
    'paciente', '00000000-0000-0000-0000-00000000aa02')$q$) like 'P0002:%', 'paciente de otra unidad';
  assert pg_temp.error_de($q$select pg_temp.reservar('cartilla', 'image/jpeg', 10,
    'conflicto', gen_random_uuid())$q$) like 'P0002:%', 'tipo de recurso no admitido desde la app';
  assert pg_temp.error_de($q$select pg_temp.reservar('cartilla', 'image/jpeg', 10, 'estancia', null)$q$)
    like 'P0002:%', 'recurso incompleto';

  -- Sin insert ni update directos
  assert pg_temp.error_de($q$insert into public.archivos (unidad_id, servicio_id, tipo, bucket, ruta, mime, bytes)
    values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'otro', 'evidencia',
            'x', 'application/pdf', 1)$q$) like '42501:%', 'insert directo';
  assert pg_temp.error_de(format($q$update public.archivos set bytes = 1 where id = '%s'$q$, pg_temp.k('otro')))
    like '42501:%', 'update directo';

  -- Pendiente: solo lo ve la sesión que lo reservó
  assert (select count(*) from public.archivos) = 2;
end $$;

-- ── Subida (política de inserción de storage.objects) ──────────────────────────
do $$
begin
  perform pg_temp.subir('temporal', pg_temp.ruta('cartilla'), 480000, 'image/jpeg');
  assert pg_temp.error_de($q$select pg_temp.subir('temporal',
    '00000000-0000-0000-0000-0000000000b1/cartilla/2026/11/inventada.jpg', 10, 'image/jpeg')$q$) like '42501:%',
    'ruta no reservada';
  assert pg_temp.error_de(format($q$select pg_temp.subir('evidencia', '%s', 10, 'image/jpeg')$q$,
    pg_temp.ruta('cartilla'))) like '42501:%', 'ruta reservada en otro bucket';
  -- 1533: ninguna sesión lee de Storage, tampoco lo que acaba de subir; nadie lo cambia ni lo borra
  assert pg_temp.objetos_visibles() = 0;
  assert pg_temp.filas($q$update storage.objects set name = name || 'x'$q$) = 0, 'sin update en Storage';
  assert pg_temp.borrar_objetos() = 0, 'sin delete en Storage';
end $$;

-- Otra sesión del mismo servicio no sube a la ruta ajena ni ve lo pendiente
select pg_temp.como('00000000-0000-0000-0000-0000000000d5');
do $$
begin
  assert (select count(*) from public.archivos) = 0, 'pendiente ajeno invisible';
  assert pg_temp.objetos_visibles() = 0;
  assert pg_temp.error_de(format($q$select pg_temp.subir('evidencia', '%s', 1000, 'application/pdf')$q$,
    pg_temp.ruta('otro'))) like '42501:%', 'ruta reservada por otra sesión';
end $$;
-- Otro servicio, tampoco
select pg_temp.como('00000000-0000-0000-0000-0000000000d2');
do $$
begin
  assert pg_temp.error_de(format($q$select pg_temp.subir('evidencia', '%s', 1000, 'application/pdf')$q$,
    pg_temp.ruta('otro'))) like '42501:%', 'otro servicio no sube';
end $$;
reset role;

-- Ventana de subida: una reserva de hace más de 2 h ya no admite subida
do $$
declare a public.archivos; v uuid := gen_random_uuid();
begin
  insert into public.archivos (id, unidad_id, servicio_id, tipo, bucket, ruta, mime, bytes, creado_en, creado_por_sesion)
  values (v, '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'otro', 'evidencia',
          format('00000000-0000-0000-0000-0000000000b1/otro/2026/01/%s.pdf', v), 'application/pdf', 10,
          now() - interval '3 hours', '00000000-0000-0000-0000-0000000000d1')
  returning * into a;
  perform pg_temp.guardar('vieja', a);
end $$;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select pg_temp.error_de(format($q$select pg_temp.subir('evidencia', '%s', 10, 'application/pdf')$q$, pg_temp.ruta('vieja')));
reset role;

-- ── Confirmación (solo el servidor) ────────────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select pg_temp.error_de(format($q$select app.fn_confirmar_archivo('%s', sha256('x'))$q$, pg_temp.k('cartilla')));
reset role;
set local role service_role;
select pg_temp.como(null);
do $$
declare a public.archivos;
begin
  assert pg_temp.error_de(format($q$select app.fn_confirmar_archivo('%s', sha256('x'))$q$, pg_temp.k('otro')))
    like 'P0002:%no está en Storage%', 'sin objeto no hay confirmación';
  assert pg_temp.error_de(format($q$select app.fn_confirmar_archivo('%s', '\x00')$q$, pg_temp.k('cartilla')))
    like '22023:%32 bytes%';
  a := app.fn_confirmar_archivo(pg_temp.k('cartilla'), sha256('contenido de la cartilla'));
  assert a.subido_en = now() and a.sha256 = sha256('contenido de la cartilla');
  a := app.fn_confirmar_archivo(pg_temp.k('cartilla'), sha256('contenido de la cartilla'));
  assert a.version = 2, 'repetir la confirmación no cambia nada';
  assert pg_temp.error_de(format($q$select app.fn_confirmar_archivo('%s', sha256('otro'))$q$, pg_temp.k('cartilla')))
    like 'P0001:%otro contenido%';
end $$;
reset role;
-- Tamaño o tipo distintos a lo reservado: no se confirma
insert into storage.objects (bucket_id, name, metadata)
  select 'evidencia', pg_temp.ruta('otro'), '{"size": 999, "mimetype": "application/pdf"}';
set local role service_role;
do $$
begin
  assert pg_temp.error_de(format($q$select app.fn_confirmar_archivo('%s', sha256('x'))$q$, pg_temp.k('otro')))
    like '22023:%no coincide%';
end $$;
-- Lo que genera el servidor: snapshot y respaldo
do $$
declare a public.archivos;
begin
  a := app.fn_reservar_archivo_servidor('00000000-0000-0000-0000-0000000000b1', 'pdf_snapshot', 'application/pdf', 2048);
  perform pg_temp.guardar('snapshot', a);
  assert a.bucket = 'snapshots' and a.creado_por is null and a.creado_por_sesion is null;
  insert into storage.objects (bucket_id, name, metadata)
    values (a.bucket, a.ruta, '{"size": 2048, "mimetype": "application/pdf"}');
  perform app.fn_confirmar_archivo(a.id, sha256('pdf'));
  a := app.fn_reservar_archivo_servidor('00000000-0000-0000-0000-0000000000b1', 'respaldo', 'application/gzip', 4096);
  perform pg_temp.guardar('respaldo', a);
  insert into storage.objects (bucket_id, name, metadata)
    values (a.bucket, a.ruta, '{"size": 4096, "mimetype": "application/gzip"}');
  perform app.fn_confirmar_archivo(a.id, sha256('respaldo'));
  assert pg_temp.error_de($q$select app.fn_reservar_archivo_servidor(gen_random_uuid(), 'respaldo', 'application/gzip', 1)$q$)
    like 'P0002:%Servicio%';
  -- El servidor tampoco borra
  assert pg_temp.error_de(format($q$delete from public.archivos where id = '%s'$q$, a.id)) like '42501:%';
end $$;
reset role;

-- ── Lectura: propio sí, otro servicio no, ámbitos sin permiso no ────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
do $$
declare r record; antes bigint;
begin
  assert (select count(*) from public.archivos) = 4, 'cartilla, snapshot y los dos pendientes propios (otro, vieja)';
  assert not exists (select from public.archivos where tipo = 'respaldo'), 'el respaldo es del jefe';
  assert pg_temp.objetos_visibles() = 0, 'lo que ve, lo abre la base y lo firma el servidor (1533)';
  select * into r from app.fn_abrir_archivo(pg_temp.k('cartilla'));
  assert r.bucket = 'temporal' and r.ruta = pg_temp.ruta('cartilla') and r.mime = 'image/jpeg' and r.bytes = 480000;
  assert pg_temp.error_de(format($q$select * from app.fn_abrir_archivo('%s')$q$, pg_temp.k('otro')))
    like 'P0002:%', 'pendiente no se abre';
  assert pg_temp.error_de(format($q$select * from app.fn_abrir_archivo('%s')$q$, pg_temp.k('respaldo')))
    like 'P0002:%', 'respaldo no se abre desde el personal';
  assert pg_temp.error_de(format($q$delete from public.archivos where id = '%s'$q$, pg_temp.k('cartilla')))
    like '42501:%', 'sin delete en archivos';
  assert pg_temp.borrar_objetos() = 0, 'sin delete en Storage';
end $$;

select pg_temp.como('00000000-0000-0000-0000-0000000000d5');
select pg_temp.entrar_alguien_al_piso();
do $$
begin
  assert (select count(*) from public.archivos) = 2, 'otra sesión del servicio ve lo confirmado';
  assert pg_temp.objetos_visibles() = 0;
end $$;

select pg_temp.como('00000000-0000-0000-0000-0000000000d3');  -- quirófano A
do $$
begin
  assert (select count(*) from public.archivos) = 0, 'el equipo sin persona no ve cartillas ni snapshots';
  assert pg_temp.objetos_visibles() = 0;
  assert pg_temp.error_de(format($q$select * from app.fn_abrir_archivo('%s')$q$, pg_temp.k('cartilla')))
    like 'P0002:%';
  assert pg_temp.error_de($q$select pg_temp.reservar('cartilla', 'image/jpeg', 10)$q$) like '42501:%';
  assert pg_temp.error_de($q$select pg_temp.reservar('hoja_consumo', 'image/webp', 2000)$q$) like '42501:%';
end $$;

select pg_temp.como('00000000-0000-0000-0000-0000000000d4');  -- kiosko A
do $$
begin
  assert (select count(*) from public.archivos) = 0 and pg_temp.objetos_visibles() = 0;
  assert pg_temp.error_de($q$select pg_temp.reservar('otro', 'image/jpeg', 10)$q$) like '42501:%';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000000d6');  -- pantalla A
do $$
begin
  assert (select count(*) from public.archivos) = 0 and pg_temp.objetos_visibles() = 0;
end $$;

select pg_temp.como('00000000-0000-0000-0000-0000000000d2');  -- personal B
do $$
begin
  assert (select count(*) from public.archivos) = 0, 'otro servicio no ve la fila';
  assert pg_temp.objetos_visibles() = 0, 'otro servicio no ve el objeto';
  assert pg_temp.error_de(format($q$select * from app.fn_abrir_archivo('%s')$q$, pg_temp.k('cartilla')))
    like 'P0002:%';
  assert pg_temp.borrar_objetos() = 0;
end $$;

select pg_temp.como('00000000-0000-0000-0000-0000000000f2');  -- jefe B
do $$
begin
  assert (select count(*) from public.archivos) = 0 and pg_temp.objetos_visibles() = 0, 'jefe de otro servicio';
  assert pg_temp.error_de(format($q$select app.fn_anular_archivo('%s', 'prueba')$q$, pg_temp.k('cartilla')))
    like 'P0002:%', 'no anula lo ajeno';
end $$;

-- ── Jefe A: lee todo lo confirmado (respaldo incluido) y anula ──────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000000f1');
do $$
declare a public.archivos;
begin
  assert (select count(*) from public.archivos) = 3, 'cartilla, snapshot y respaldo (lo pendiente es de quien lo reservó)';
  assert exists (select from public.archivos where tipo = 'respaldo') and pg_temp.objetos_visibles() = 0;
  assert pg_temp.error_de(format($q$select app.fn_anular_archivo('%s', '  ')$q$, pg_temp.k('cartilla')))
    like '22023:%motivo%';
  a := app.fn_anular_archivo(pg_temp.k('cartilla'), 'Foto equivocada');
  assert a.anulado_en = now() and a.anulado_motivo = 'Foto equivocada';
  a := app.fn_anular_archivo(pg_temp.k('cartilla'), 'Otro motivo');
  assert a.anulado_motivo = 'Foto equivocada', 'anular dos veces no cambia el motivo';
  assert exists (select from public.archivos where id = pg_temp.k('cartilla')), 'el jefe ve lo anulado';
  assert (select count(*) from app.fn_abrir_archivo(pg_temp.k('cartilla'))) = 1, 'y lo puede abrir';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
do $$
begin
  assert pg_temp.error_de(format($q$select app.fn_anular_archivo('%s', 'x')$q$, pg_temp.k('snapshot')))
    like '42501:%', 'solo el jefe anula';
  assert not exists (select from public.archivos where id = pg_temp.k('cartilla')), 'anulado: el personal ya no lo ve';
  assert pg_temp.error_de(format($q$select * from app.fn_abrir_archivo('%s')$q$, pg_temp.k('cartilla'))) like 'P0002:%';
end $$;
reset role;

-- ── Caducidad: una cartilla vencida ya no se lee (la fila queda) ───────────────
do $$
declare v uuid := gen_random_uuid();
begin
  insert into public.archivos (id, unidad_id, servicio_id, tipo, bucket, ruta, mime, bytes, sha256, subido_en,
                               caduca_en, creado_en)
  values (v, '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'cartilla', 'temporal',
          format('00000000-0000-0000-0000-0000000000b1/cartilla/2026/01/%s.png', v), 'image/png', 10, sha256('v'),
          now() - interval '31 days', now() - interval '1 day', now() - interval '31 days');
  insert into storage.objects (bucket_id, name, metadata)
    select 'temporal', ruta, '{"size": 10, "mimetype": "image/png"}' from public.archivos where id = v;
  insert into k values ('caducada', v, null);
end $$;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
do $$
begin
  assert exists (select from public.archivos where id = pg_temp.k('caducada')), 'la fila sigue';
  assert pg_temp.error_de(format($q$select * from app.fn_abrir_archivo('%s')$q$, pg_temp.k('caducada'))) like 'P0002:%';
end $$;
reset role;

-- ── Inmutabilidad y restricciones (aun para el dueño de la tabla) ───────────────
do $$
begin
  assert pg_temp.error_de(format($q$update public.archivos set ruta = ruta || 'x' where id = '%s'$q$,
    pg_temp.k('snapshot'))) like 'P0001:%identidad%';
  assert pg_temp.error_de(format($q$update public.archivos set servicio_id = '00000000-0000-0000-0000-0000000000b2',
    unidad_id = '00000000-0000-0000-0000-0000000000a2' where id = '%s'$q$, pg_temp.k('snapshot'))) like 'P0001:%';
  assert pg_temp.error_de(format($q$update public.archivos set sha256 = sha256('otra') where id = '%s'$q$,
    pg_temp.k('snapshot'))) like 'P0001:%confirmado%';
  assert pg_temp.error_de(format($q$update public.archivos set anulado_motivo = 'otro' where id = '%s'$q$,
    pg_temp.k('cartilla'))) like 'P0001:%definitiva%';
  -- Ruta de otro servicio o con otro id: la rechaza el CHECK
  assert pg_temp.error_de($q$insert into public.archivos (unidad_id, servicio_id, tipo, bucket, ruta, mime, bytes)
    values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'otro', 'evidencia',
            '00000000-0000-0000-0000-0000000000b2/otro/2026/01/00000000-0000-0000-0000-000000000001.pdf',
            'application/pdf', 1)$q$) like '23514:%', 'ruta en carpeta ajena';
  assert pg_temp.error_de($q$insert into public.archivos (unidad_id, servicio_id, tipo, bucket, ruta, mime, bytes)
    values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'cartilla', 'evidencia',
            'x', 'image/jpeg', 1)$q$) like '23514:%', 'cartilla fuera de temporal';
end $$;

-- ── Auditoría ──────────────────────────────────────────────────────────────────
do $$
begin
  assert (select count(*) from auditoria.cambios
           where tabla = 'public.archivos' and registro_id = pg_temp.k('cartilla') and operacion = 'I'
             and ambito = 'personal' and sesion_id = '00000000-0000-0000-0000-0000000000d1'
             and personal_declarado_id = '00000000-0000-0000-0000-0000000000c3'
             and navegador = 'Navegador d1') = 1, 'la reserva queda a nombre del residente y su dispositivo';
  assert (select count(*) from auditoria.cambios
           where tabla = 'public.archivos' and registro_id = pg_temp.k('cartilla') and operacion = 'U'
             and ambito = 'servidor' and campos @> array['sha256', 'subido_en']) = 1, 'la confirmación, del servidor';
  assert (select count(*) from auditoria.cambios
           where tabla = 'public.archivos' and registro_id = pg_temp.k('cartilla') and operacion = 'U'
             and ambito = 'jefe' and campos @> array['anulado_en', 'anulado_motivo']) = 1, 'la anulación, del jefe';
  assert not exists (select from auditoria.cambios where tabla = 'public.archivos' and 'version' = any (campos));
  assert (select count(*) from auditoria.lecturas
           where objeto_tipo = 'archivo' and objeto_id = pg_temp.k('cartilla') and accion = 'ver') = 2,
    'cada apertura queda registrada (residente y jefe)';
  assert auditoria.verificar_cadena('00000000-0000-0000-0000-0000000000b1') is null, 'cadena íntegra';
end $$;

rollback;
