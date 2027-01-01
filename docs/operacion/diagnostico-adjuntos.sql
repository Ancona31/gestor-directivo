-- Diagnóstico de adjuntos (estudios y documentos) en un despliegue: SOLO LECTURA.
-- Pegar en el SQL Editor del proyecto de Supabase (staging). No cambia nada ni muestra datos de
-- pacientes: solo permisos, políticas, buckets y conteos. Origen: prueba 1 de Ángel (no se pudo
-- guardar ningún adjunto; el mensaje decía que la sesión no tenía permiso).
--
-- Cómo leer el resultado del bloque 6 (lo que dejó el último intento):
--   sin reservas recientes            → falló la RESERVA (app.fn_reservar_adjunto)
--   reservas sin objeto en Storage    → falló la FIRMA o la SUBIDA (políticas de Storage)
--   reservas con objeto, sin confirmar → falló la CONFIRMACIÓN (clave de servicio, Storage o
--                                        app.fn_confirmar_archivo)
-- Desde esta rama, además, el mensaje en el teléfono trae "(ref.: <paso> · <código>)" y el
-- registro de Vercel una línea "[adjuntos] falló <paso> (<código>): <error>".

-- 1. Migraciones aplicadas (deben llegar al menos a 0091).
select max(version) as ultima_migracion from supabase_migrations.schema_migrations;

-- 2. El dueño de las funciones security definer salta la RLS (supuesto de 0005).
select rolname, rolsuper, rolbypassrls from pg_roles where rolname in ('postgres', 'service_role');

-- 3. Permisos que usa la ruta de adjuntos (todo debe salir true).
select
  has_schema_privilege('authenticated', 'app', 'usage') as auth_usa_app,
  has_function_privilege('authenticated',
    'app.fn_reservar_adjunto(uuid, public.tipo_archivo, text, bigint, public.modalidad_estudio, text, text, date, integer)',
    'execute') as auth_reserva,
  has_function_privilege('authenticated', 'app.puede_subir_objeto(text, text)', 'execute') as auth_politica_subir,
  has_function_privilege('authenticated', 'app.puede_leer_objeto(text, text)', 'execute') as auth_politica_leer,
  has_table_privilege('authenticated', 'public.archivos', 'select') as auth_lee_archivos,
  has_table_privilege('service_role', 'public.archivos', 'select') as servicio_lee_archivos,
  has_function_privilege('service_role', 'app.fn_confirmar_archivo(uuid, bytea)', 'execute') as servicio_confirma,
  has_table_privilege('postgres', 'storage.objects', 'select') as postgres_lee_objetos;

-- 4. Políticas de Storage de la app (debe existir gestor_archivos_subir; leer, solo el servidor desde la 1533).
select policyname, cmd, roles from pg_policies where schemaname = 'storage' and tablename = 'objects'
 order by policyname;

-- 5. Buckets privados con sus límites.
select id, public, file_size_limit, allowed_mime_types from storage.buckets order by id;

-- 6. Lo que dejaron los intentos de las últimas 24 h (sin rutas ni nombres).
select a.tipo,
       count(*) as reservas,
       count(*) filter (where o.id is not null) as con_objeto_en_storage,
       count(*) filter (where a.subido_en is not null) as confirmadas
  from public.archivos a
  left join storage.objects o on o.bucket_id = a.bucket and o.name = a.ruta
 where a.creado_en > now() - interval '24 hours' and a.tipo in ('estudio', 'documento')
 group by a.tipo;

-- 7. Catálogos del servicio (la instalación anterior a 0096 no los sembraba).
select s.nombre,
       (select count(*) from public.cat_procedimientos c where c.servicio_id = s.id) as procedimientos,
       (select count(*) from public.cat_servicios_interconsulta c where c.servicio_id = s.id) as interconsultas,
       (select count(*) from public.metas_tiempo m where m.servicio_id = s.id) as metas
  from public.servicios s;
