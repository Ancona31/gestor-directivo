-- Archivos (F0-14): índice de todo lo que vive en Supabase Storage (MODELO-DE-DATOS §3) y las
-- políticas de sus cuatro buckets privados: evidencia, snapshots, temporal y respaldos.
-- AUDITORIA H-31 (las fotos suben directo a Storage con URL firmada, comprimidas en el celular)
-- y §5 (buckets privados, acceso solo por URL firmada de corta vida).
--
-- ── Flujo ──────────────────────────────────────────────────────────────────────
-- 1. Reservar (app.fn_reservar_archivo, con la sesión del dispositivo o del jefe): valida tipo,
--    ámbito, formato y tamaño; crea la fila "pendiente" (subido_en nulo) con una ruta que fija la
--    base: <servicio>/<tipo>/<AAAA>/<MM>/<id>.<ext>. La auditoría registra quién la pidió.
-- 2. Subir: el servidor de la app pide a Storage una URL firmada de subida con la MISMA sesión
--    (Storage evalúa la política de inserción de storage.objects: solo la ruta reservada, por la
--    sesión que la reservó, en las 2 h siguientes) y el navegador sube directo, sin pasar por
--    las funciones de Vercel.
-- 3. Confirmar (app.fn_confirmar_archivo, solo el servidor con la clave de servicio): el
--    servidor descarga el objeto, calcula su SHA-256 y lo guarda; la base comprueba que el
--    objeto existe en storage.objects con el tamaño y el tipo declarados. Así el hash no lo
--    declara el cliente (C-16: cada archivo con fecha y hash).
-- 4. Leer (app.fn_abrir_archivo): comprueba la RLS de la fila dueña, deja la apertura en
--    auditoria.lecturas (H-50) y devuelve bucket y ruta; el servidor pide con la misma sesión una
--    URL firmada de lectura de pocos segundos (Storage vuelve a evaluar su política de lectura).
-- Lo que genera el servidor sin usuario (PDF del snapshot, reportes, respaldos) se reserva con
-- app.fn_reservar_archivo_servidor y se sube con la clave de servicio.
--
-- ── Decisiones ─────────────────────────────────────────────────────────────────
-- · Sin delete: ni la tabla ni storage.objects tienen política o privilegio de borrado para la
--   app. Quitar un archivo = anularlo (app.fn_anular_archivo, solo el jefe, con motivo); el
--   objeto se queda. La purga de cartillas caducadas (MODELO §9, purgar_cartillas) la hará una
--   tarea del servidor con la clave de servicio; no es parte de esta migración.
-- · Quién sube y quién lee cada tipo está en dos funciones puras (app.cargadores_de_tipo_archivo
--   y app.lectores_de_tipo_archivo) que usan la RLS de archivos, las políticas de Storage y las
--   funciones; un solo lugar que cambiar. Lo sensible (documento de conflicto, importaciones,
--   reportes y respaldos) es solo del jefe; snapshots, reportes y respaldos solo los genera el
--   servidor.
-- · Las políticas de storage.objects no repiten reglas: preguntan a app.puede_subir_objeto y
--   app.puede_leer_objeto (security definer), que miran la fila de archivos. Un objeto sin fila
--   en archivos no lo lee ni lo sube nadie desde la app.
-- · Storage puede no existir al correr la migración (Postgres simple de pruebas sin el
--   sustituto, o un Supabase local con Storage apagado). Los buckets y las políticas se crean
--   en el procedimiento app.configurar_almacenamiento(), idempotente: la migración lo llama si
--   storage.objects existe y, si no, solo avisa; se puede volver a llamar cuando exista.

-- ── Tipos y reglas por tipo ────────────────────────────────────────────────────
create type public.tipo_archivo as enum (
  'cartilla', 'hoja_consumo', 'documento_conflicto', 'pdf_snapshot', 'pdf_reporte', 'respaldo',
  'importacion', 'otro');

create or replace function app.bucket_de_tipo_archivo(t public.tipo_archivo) returns text
language sql immutable parallel safe as $$
  select case t
    when 'cartilla' then 'temporal'            -- caduca a los 30 días
    when 'pdf_snapshot' then 'snapshots'       -- documentos generados e inmutables
    when 'pdf_reporte' then 'snapshots'
    when 'respaldo' then 'respaldos'
    else 'evidencia' end                       -- hoja de consumo, conflicto, importación, otro
$$;

create or replace function app.mimes_de_tipo_archivo(t public.tipo_archivo) returns text[]
language sql immutable parallel safe as $$
  select case t
    when 'cartilla' then array['image/jpeg', 'image/png', 'image/webp']
    when 'pdf_snapshot' then array['application/pdf']
    when 'pdf_reporte' then array['application/pdf']
    when 'respaldo' then array['application/gzip']
    when 'importacion' then array['text/csv',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']
    else array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] end
$$;

-- Ámbitos que leen cada tipo (app.ambito(): jefe, personal, quirofano, kiosko, pantalla).
create or replace function app.lectores_de_tipo_archivo(t public.tipo_archivo) returns text[]
language sql immutable parallel safe as $$
  select case t
    when 'cartilla' then array['jefe', 'personal']
    when 'hoja_consumo' then array['jefe', 'personal', 'quirofano']
    when 'pdf_snapshot' then array['jefe', 'personal']
    when 'otro' then array['jefe', 'personal']
    else array['jefe'] end                     -- conflicto, importación, reporte, respaldo
$$;

-- Ámbitos que suben cada tipo desde la app. Vacío = solo el servidor (fn_reservar_archivo_servidor).
create or replace function app.cargadores_de_tipo_archivo(t public.tipo_archivo) returns text[]
language sql immutable parallel safe as $$
  select case t
    when 'cartilla' then array['jefe', 'personal']
    when 'hoja_consumo' then array['jefe', 'personal', 'quirofano']
    when 'otro' then array['jefe', 'personal']
    when 'documento_conflicto' then array['jefe']
    when 'importacion' then array['jefe']
    else '{}'::text[] end                      -- snapshot, reporte, respaldo
$$;

-- Tamaño máximo por bucket (bytes). Es también el file_size_limit del bucket en Storage.
create or replace function app.limite_bytes_bucket(bucket text) returns bigint
language sql immutable parallel safe as $$
  select case bucket
    when 'temporal' then 10485760              -- 10 MB (la foto llega ya comprimida)
    when 'evidencia' then 20971520             -- 20 MB
    when 'snapshots' then 20971520             -- 20 MB
    when 'respaldos' then 52428800             -- 50 MB (límite por archivo del plan de Supabase)
  end
$$;

create or replace function app.extension_de_mime(mime text) returns text
language sql immutable parallel safe as $$
  select case mime
    when 'image/jpeg' then 'jpg'
    when 'image/png' then 'png'
    when 'image/webp' then 'webp'
    when 'application/pdf' then 'pdf'
    when 'application/gzip' then 'gz'
    when 'text/csv' then 'csv'
    when 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' then 'xlsx'
  end
$$;

-- ── Tabla ──────────────────────────────────────────────────────────────────────
create table public.archivos (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  tipo public.tipo_archivo not null,
  bucket text not null,
  ruta text not null,
  mime text not null,
  bytes bigint not null,
  -- Lo calcula el servidor al confirmar la subida (nulo mientras está pendiente).
  sha256 bytea,
  recurso_tipo text check (recurso_tipo ~ '^[a-z_]{1,40}$'),
  recurso_id uuid,
  caduca_en timestamptz,
  subido_en timestamptz,
  anulado_en timestamptz,
  anulado_motivo text check (length(anulado_motivo) <= 300),
  creado_en timestamptz not null default now(),
  creado_por_sesion uuid,
  creado_por uuid,
  version integer not null default 1,
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (creado_por, servicio_id) references public.personal (id, servicio_id),
  unique (bucket, ruta),
  check (bucket = app.bucket_de_tipo_archivo(tipo)),
  check (mime = any (app.mimes_de_tipo_archivo(tipo))),
  check (bytes > 0 and bytes <= app.limite_bytes_bucket(bucket)),
  -- La ruta la fija la base: servicio/tipo/año/mes/id.extensión (un servicio nunca escribe en la
  -- carpeta de otro, y la ruta no lleva nombres ni datos del paciente).
  -- (uuid y tipo solo llevan [0-9a-z_-]: nada que escapar en la expresión).
  check (ruta ~ ('^' || servicio_id::text || '/' || tipo::text || '/[0-9]{4}/[0-9]{2}/' || id::text
                 || '\.' || app.extension_de_mime(mime) || '$')),
  check (sha256 is null or length(sha256) = 32),
  check ((subido_en is null) = (sha256 is null)),
  check ((recurso_tipo is null) = (recurso_id is null)),
  check (anulado_motivo is null or anulado_en is not null),
  check (anulado_en is null or coalesce(length(trim(anulado_motivo)), 0) > 0)
);

create index archivos_servicio on public.archivos (servicio_id, tipo, creado_en desc);
create index archivos_recurso on public.archivos (recurso_tipo, recurso_id) where recurso_id is not null;
create index archivos_caducos on public.archivos (caduca_en) where caduca_en is not null and anulado_en is null;

-- Identidad fija; subida y anulación ocurren una sola vez, con la hora del servidor.
create or replace function app.archivo_antes() returns trigger
language plpgsql as $$
begin
  if (new.id, new.unidad_id, new.servicio_id, new.tipo, new.bucket, new.ruta, new.mime, new.bytes,
      new.recurso_tipo, new.recurso_id, new.caduca_en, new.creado_en, new.creado_por_sesion,
      new.creado_por)
     is distinct from
     (old.id, old.unidad_id, old.servicio_id, old.tipo, old.bucket, old.ruta, old.mime, old.bytes,
      old.recurso_tipo, old.recurso_id, old.caduca_en, old.creado_en, old.creado_por_sesion,
      old.creado_por) then
    raise exception 'La identidad de un archivo no cambia' using errcode = 'P0001';
  end if;
  if old.subido_en is not null and (new.subido_en, new.sha256) is distinct from (old.subido_en, old.sha256) then
    raise exception 'Un archivo confirmado no cambia de contenido' using errcode = 'P0001';
  end if;
  if old.subido_en is null and new.subido_en is not null then
    new.subido_en := now();
  end if;
  if old.anulado_en is not null and (new.anulado_en, new.anulado_motivo) is distinct from (old.anulado_en, old.anulado_motivo) then
    raise exception 'Una anulación es definitiva' using errcode = 'P0001';
  end if;
  if old.anulado_en is null and new.anulado_en is not null then
    new.anulado_en := now();
  end if;
  return new;
end $$;

create trigger archivo_antes before update on public.archivos
  for each row execute function app.archivo_antes();
create trigger tocar before update on public.archivos
  for each row execute function app.tocar_fila();

-- ── Funciones ──────────────────────────────────────────────────────────────────
-- Alta interna (la llaman las dos funciones de reserva; sin EXECUTE para nadie).
create or replace function app.insertar_archivo(
  p_servicio uuid, p_tipo public.tipo_archivo, p_mime text, p_bytes bigint,
  p_recurso_tipo text, p_recurso_id uuid, p_creado_por uuid
) returns public.archivos
language plpgsql set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid;
  v_id uuid := gen_random_uuid();
  v_bucket text := app.bucket_de_tipo_archivo(p_tipo);
  v_a public.archivos;
begin
  select s.unidad_id into v_unidad from public.servicios s where s.id = p_servicio and s.activo;
  if v_unidad is null then
    raise exception 'Servicio inexistente o inactivo' using errcode = 'P0002';
  end if;
  if p_mime is null or not (p_mime = any (app.mimes_de_tipo_archivo(p_tipo))) then
    raise exception 'Formato no admitido para %: %', p_tipo, coalesce(p_mime, '(vacío)') using errcode = '22023';
  end if;
  if p_bytes is null or p_bytes <= 0 or p_bytes > app.limite_bytes_bucket(v_bucket) then
    raise exception 'El archivo debe pesar entre 1 byte y % MB', app.limite_bytes_bucket(v_bucket) / 1048576
      using errcode = '22023';
  end if;
  if (p_recurso_tipo is null) <> (p_recurso_id is null) then
    raise exception 'Recurso incompleto' using errcode = '22023';
  end if;

  insert into public.archivos
    (id, unidad_id, servicio_id, tipo, bucket, ruta, mime, bytes, recurso_tipo, recurso_id, caduca_en,
     creado_por_sesion, creado_por)
  values
    (v_id, v_unidad, p_servicio, p_tipo, v_bucket,
     format('%s/%s/%s/%s.%s', p_servicio, p_tipo, to_char(now() at time zone 'America/Merida', 'YYYY/MM'),
            v_id, app.extension_de_mime(p_mime)),
     p_mime, p_bytes, p_recurso_tipo, p_recurso_id,
     case when p_tipo = 'cartilla' then now() + interval '30 days' end,
     auth.uid(), p_creado_por)
  returning * into v_a;
  return v_a;
end $$;

-- Reserva desde la app (dispositivo o jefe). Recursos admitidos: paciente, estancia y cirugía
-- de los que la sesión puede ver (los demás tipos de recurso llegan con sus tablas).
create or replace function app.fn_reservar_archivo(
  p_tipo public.tipo_archivo, p_mime text, p_bytes bigint,
  p_recurso_tipo text default null, p_recurso_id uuid default null
) returns public.archivos
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_ambito text := app.ambito();
  v_recurso_ok boolean;
begin
  if v_servicio is null or v_ambito is null or p_tipo is null
     or not (v_ambito = any (app.cargadores_de_tipo_archivo(p_tipo))) then
    raise exception 'Sin permiso para subir este tipo de archivo' using errcode = '42501';
  end if;
  -- (en una asignación: el THEN de un CASE dentro de un IF confunde al intérprete de plpgsql)
  v_recurso_ok := p_recurso_tipo is null or case p_recurso_tipo
       when 'estancia' then exists (select from public.estancias e
                                     where e.id = p_recurso_id and e.servicio_id = v_servicio)
       when 'cirugia' then exists (select from public.cirugias c
                                    where c.id = p_recurso_id and c.servicio_id = v_servicio)
       when 'paciente' then exists (select from public.pacientes p
                                     where p.id = p_recurso_id and p.unidad_id = app.unidad_id()
                                       and (p.servicio_id = v_servicio
                                            or exists (select from public.estancias e
                                                        where e.paciente_id = p.id and e.servicio_id = v_servicio)
                                            or exists (select from public.cirugias c
                                                        where c.paciente_id = p.id and c.servicio_id = v_servicio)))
       else false end;
  if not coalesce(v_recurso_ok, false) then
    raise exception 'Recurso no encontrado en este servicio' using errcode = 'P0002';
  end if;
  return app.insertar_archivo(v_servicio, p_tipo, p_mime, p_bytes, p_recurso_tipo, p_recurso_id,
                              coalesce(app.personal_declarado(), (app.jefe()).id));
end $$;

-- Reserva de lo que genera el servidor (snapshot, reporte, respaldo o cualquier otro tipo).
create or replace function app.fn_reservar_archivo_servidor(
  p_servicio uuid, p_tipo public.tipo_archivo, p_mime text, p_bytes bigint,
  p_recurso_tipo text default null, p_recurso_id uuid default null
) returns public.archivos
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_tipo is null then
    raise exception 'Falta el tipo de archivo' using errcode = '22023';
  end if;
  return app.insertar_archivo(p_servicio, p_tipo, p_mime, p_bytes, p_recurso_tipo, p_recurso_id, null);
end $$;

-- Confirma la subida con el SHA-256 que calculó el servidor. Repetir con el mismo hash no hace
-- nada; con otro, falla. El objeto debe existir en Storage con el tamaño y el tipo declarados.
create or replace function app.fn_confirmar_archivo(p_archivo uuid, p_sha256 bytea)
returns public.archivos
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_a public.archivos;
  v_tamano bigint;
  v_mime text;
begin
  if p_sha256 is null or length(p_sha256) <> 32 then
    raise exception 'El SHA-256 debe tener 32 bytes' using errcode = '22023';
  end if;
  select * into v_a from public.archivos where id = p_archivo for update;
  if not found then
    raise exception 'Archivo no encontrado' using errcode = 'P0002';
  end if;
  if v_a.anulado_en is not null then
    raise exception 'El archivo está anulado' using errcode = 'P0001';
  end if;
  if v_a.subido_en is not null then
    if v_a.sha256 = p_sha256 then
      return v_a;
    end if;
    raise exception 'El archivo ya se confirmó con otro contenido' using errcode = 'P0001';
  end if;

  if to_regclass('storage.objects') is null then
    raise exception 'Storage no está disponible' using errcode = '55000';
  end if;
  execute 'select (o.metadata ->> ''size'')::bigint, o.metadata ->> ''mimetype''
             from storage.objects o where o.bucket_id = $1 and o.name = $2'
    into v_tamano, v_mime using v_a.bucket, v_a.ruta;
  if v_tamano is null then
    raise exception 'El objeto no está en Storage' using errcode = 'P0002';
  end if;
  if v_tamano <> v_a.bytes or v_mime is distinct from v_a.mime then
    raise exception 'El objeto subido no coincide con lo reservado (% bytes %, se esperaban % bytes %)',
      v_tamano, v_mime, v_a.bytes, v_a.mime using errcode = '22023';
  end if;

  update public.archivos set subido_en = now(), sha256 = p_sha256
   where id = p_archivo returning * into v_a;
  return v_a;
end $$;

-- Apertura para leer: la fila debe verse con la RLS de quien pide; queda en auditoria.lecturas.
-- Devuelve lo necesario para pedir la URL firmada (bucket y ruta), nunca el contenido.
create or replace function app.fn_abrir_archivo(p_archivo uuid, p_accion text default 'ver')
returns table (bucket text, ruta text, mime text, bytes bigint)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_a public.archivos;
begin
  select a.* into v_a from public.archivos a
   where a.id = p_archivo and a.subido_en is not null
     and app.puede_leer_objeto(a.bucket, a.ruta);
  if v_a.id is null then
    raise exception 'Archivo no disponible' using errcode = 'P0002';
  end if;
  perform app.registrar_lectura('archivo', v_a.id, coalesce(p_accion, 'ver'));
  return query select v_a.bucket, v_a.ruta, v_a.mime, v_a.bytes;
end $$;

-- Baja lógica: solo el jefe, con motivo. El objeto se queda en Storage (nadie lo lee desde la
-- app salvo el jefe).
create or replace function app.fn_anular_archivo(p_archivo uuid, p_motivo text)
returns public.archivos
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_a public.archivos;
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe anula archivos' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'Anular un archivo requiere motivo' using errcode = '22023';
  end if;
  select * into v_a from public.archivos
   where id = p_archivo and servicio_id = app.servicio_id() for update;
  if not found then
    raise exception 'Archivo no encontrado' using errcode = 'P0002';
  end if;
  if v_a.anulado_en is not null then
    return v_a;
  end if;
  update public.archivos set anulado_en = now(), anulado_motivo = trim(p_motivo)
   where id = p_archivo returning * into v_a;
  return v_a;
end $$;

-- Para las políticas de storage.objects. Subir: solo la ruta reservada, por la sesión que la
-- reservó, mientras siga pendiente y dentro de las 2 h siguientes (lo que dura la URL de subida).
create or replace function app.puede_subir_objeto(p_bucket text, p_ruta text) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select auth.uid() is not null and exists (
    select from public.archivos a
     where a.bucket = p_bucket and a.ruta = p_ruta
       and a.servicio_id = app.servicio_id()
       and a.creado_por_sesion = auth.uid()
       and a.subido_en is null and a.anulado_en is null
       and a.creado_en > now() - interval '2 hours')
$$;

-- Leer: archivo del servicio de la sesión, de un tipo que su ámbito lee, sin caducar; anulado
-- solo el jefe. La sesión que lo reservó lo ve también pendiente (Storage lee lo que inserta).
create or replace function app.puede_leer_objeto(p_bucket text, p_ruta text) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select auth.uid() is not null and exists (
    select from public.archivos a
     where a.bucket = p_bucket and a.ruta = p_ruta
       and a.servicio_id = app.servicio_id()
       and app.ambito() = any (app.lectores_de_tipo_archivo(a.tipo))
       and (a.anulado_en is null or app.es_jefe())
       and (a.caduca_en is null or a.caduca_en > now())
       and (a.subido_en is not null or a.creado_por_sesion = auth.uid()))
$$;

-- ── Storage: buckets privados y políticas ──────────────────────────────────────
-- Idempotente. Nada para anon; sin políticas de update ni delete (no hay reemplazo ni borrado
-- desde la app); el servidor con la clave de servicio salta la RLS de Storage.
create or replace procedure app.configurar_almacenamiento()
language plpgsql set search_path = pg_catalog, public, pg_temp as $$
declare b text;
begin
  if to_regclass('storage.objects') is null or to_regclass('storage.buckets') is null then
    raise notice 'Storage no está disponible: buckets y políticas de archivos pendientes (llama a app.configurar_almacenamiento() cuando exista)';
    return;
  end if;

  foreach b in array array['evidencia', 'snapshots', 'temporal', 'respaldos'] loop
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    select b, b, false, app.limite_bytes_bucket(b),
           array(select distinct m
                   from unnest(enum_range(null::public.tipo_archivo)) t,
                        unnest(app.mimes_de_tipo_archivo(t)) m
                  where app.bucket_de_tipo_archivo(t) = b order by 1)
    on conflict (id) do update
      set public = false, file_size_limit = excluded.file_size_limit,
          allowed_mime_types = excluded.allowed_mime_types;
  end loop;

  drop policy if exists gestor_archivos_leer on storage.objects;
  drop policy if exists gestor_archivos_subir on storage.objects;
  create policy gestor_archivos_leer on storage.objects for select to authenticated
    using (bucket_id in ('evidencia', 'snapshots', 'temporal', 'respaldos')
           and app.puede_leer_objeto(bucket_id, name));
  create policy gestor_archivos_subir on storage.objects for insert to authenticated
    with check (bucket_id in ('evidencia', 'snapshots', 'temporal', 'respaldos')
                and app.puede_subir_objeto(bucket_id, name));
end $$;

call app.configurar_almacenamiento();

-- ── RLS, privilegios y auditoría ───────────────────────────────────────────────
alter table public.archivos enable row level security;
alter table public.archivos force row level security;

-- Sin insert ni update directos: todo por las funciones de arriba.
revoke all on public.archivos from anon, authenticated;
revoke delete, truncate on public.archivos from service_role;
grant select on public.archivos to authenticated;

-- Del servicio de la sesión, de un tipo que su ámbito lee; los anulados solo el jefe; los
-- pendientes solo la sesión que los reservó.
create policy archivos_leer on public.archivos for select to authenticated
  using (servicio_id = (select app.servicio_id())
         and (select app.ambito()) = any (app.lectores_de_tipo_archivo(tipo))
         and (anulado_en is null or (select app.es_jefe()))
         and (subido_en is not null or creado_por_sesion = (select auth.uid())));

-- version la sube app.tocar_fila; subido_en y anulado_en ya traen la hora en la bitácora.
call auditoria.activar('public.archivos', '{version}');

-- Ejecución (0015: las funciones nuevas nacen sin EXECUTE; misma lista en 999).
grant execute on function app.bucket_de_tipo_archivo(public.tipo_archivo) to authenticated, service_role;
grant execute on function app.mimes_de_tipo_archivo(public.tipo_archivo) to authenticated, service_role;
grant execute on function app.lectores_de_tipo_archivo(public.tipo_archivo) to authenticated, service_role;
grant execute on function app.cargadores_de_tipo_archivo(public.tipo_archivo) to authenticated, service_role;
grant execute on function app.limite_bytes_bucket(text) to authenticated, service_role;
grant execute on function app.extension_de_mime(text) to authenticated, service_role;
grant execute on function app.fn_reservar_archivo(public.tipo_archivo, text, bigint, text, uuid) to authenticated;
grant execute on function app.fn_abrir_archivo(uuid, text) to authenticated;
grant execute on function app.fn_anular_archivo(uuid, text) to authenticated;
grant execute on function app.puede_subir_objeto(text, text) to authenticated;
grant execute on function app.puede_leer_objeto(text, text) to authenticated;
grant execute on function app.fn_reservar_archivo_servidor(uuid, public.tipo_archivo, text, bigint, text, uuid) to service_role;
grant execute on function app.fn_confirmar_archivo(uuid, bytea) to service_role;
-- app.insertar_archivo y app.configurar_almacenamiento: sin nadie (las llaman funciones
-- security definer o solo el dueño).
