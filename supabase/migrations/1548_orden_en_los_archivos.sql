-- 1548 · Orden en los archivos que se suben.
-- · Cada reserva nace de su propia función, que sabe de qué paciente o documento es (fn_reservar_adjunto, fn_reservar_hoja_laboratorio,
--   fn_reservar_archivo_externa, fn_reservar_foto_acta). La general queda interna.
-- · Topes en 24 horas, por persona y por servicio. Van muy por arriba de un día pesado: 300 archivos o 1 GB por persona, 60 que no se
--   terminaron de subir, y 3,000 archivos o 6 GB por servicio.
-- · Una reserva se confirma dentro de las 24 horas. Lo que se quedó sin confirmar lo borra de Storage el servidor, servicio por servicio
--   (src/lib/servidor/privilegiado/archivos.ts): la base dice cuáles. La fila se queda.

revoke execute on function app.fn_reservar_archivo(public.tipo_archivo, text, bigint, text, uuid) from public, anon, authenticated, service_role;

create index archivos_recientes on public.archivos (servicio_id, creado_en desc);
create index archivos_sin_confirmar on public.archivos (servicio_id, creado_en) where subido_en is null;

create function app.revisar_tope_de_archivos(p_servicio uuid, p_persona uuid, p_bytes bigint) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_sesion uuid := auth.uid();
  v record;
begin
  -- Lo que genera el servidor no tiene tope.
  if v_sesion is null then
    return;
  end if;
  -- De uno en uno por persona: dos a la vez no pasan con la misma cuenta.
  perform pg_advisory_xact_lock(hashtextextended('archivos:' || coalesce(p_persona, v_sesion)::text, 0));
  select count(*) as total, coalesce(sum(a.bytes), 0) as bytes,
         count(*) filter (where s.suyo) as suyos, coalesce(sum(a.bytes) filter (where s.suyo), 0) as sus_bytes,
         count(*) filter (where s.suyo and a.subido_en is null) as sin_terminar
    into v
    from public.archivos a,
         lateral (select coalesce(a.creado_por = p_persona, false) or (p_persona is null and a.creado_por_sesion = v_sesion) as suyo) s
   where a.servicio_id = p_servicio and a.creado_en > now() - interval '24 hours'
     and (a.creado_por is not null or a.creado_por_sesion is not null);
  if v.suyos >= 300 or v.sus_bytes + p_bytes > 1073741824 or v.sin_terminar >= 60
     or v.total >= 3000 or v.bytes + p_bytes > 6442450944 then
    raise exception 'Demasiados archivos seguidos; espera un poco' using errcode = '54000', hint = 'tope_archivos';
  end if;
end $$;
comment on function app.revisar_tope_de_archivos(uuid, uuid, bigint) is 'Interna: el tope de archivos en 24 horas, por persona y por servicio.';
revoke all on function app.revisar_tope_de_archivos(uuid, uuid, bigint) from public, anon, authenticated, service_role;

-- Igual que en la 1353, con el tope.
CREATE OR REPLACE FUNCTION app.insertar_archivo(p_servicio uuid, p_tipo tipo_archivo, p_mime text, p_bytes bigint, p_recurso_tipo text, p_recurso_id uuid, p_creado_por uuid)
 RETURNS archivos
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $$
declare
  v_unidad uuid;
  v_id uuid := gen_random_uuid();
  v_bucket text := app.bucket_de_tipo_archivo(p_tipo);
  v_limite bigint := app.limite_bytes_tipo_archivo(p_tipo);
  v_a public.archivos;
begin
  select s.unidad_id into v_unidad from public.servicios s where s.id = p_servicio and s.activo;
  if v_unidad is null then
    raise exception 'Servicio inexistente o inactivo' using errcode = 'P0002';
  end if;
  if p_mime is null or not (p_mime = any (app.mimes_de_tipo_archivo(p_tipo))) then
    raise exception 'Formato no admitido para %: %', p_tipo, coalesce(p_mime, '(vacío)') using errcode = '22023';
  end if;
  if p_bytes is null or p_bytes <= 0 or p_bytes > v_limite then
    raise exception 'El archivo debe pesar entre 1 byte y % MB', v_limite / 1048576
      using errcode = '22023';
  end if;
  if (p_recurso_tipo is null) <> (p_recurso_id is null) then
    raise exception 'Recurso incompleto' using errcode = '22023';
  end if;
  perform app.revisar_tope_de_archivos(p_servicio, p_creado_por, p_bytes);  -- 1548

  insert into public.archivos
    (id, unidad_id, servicio_id, tipo, bucket, ruta, mime, bytes, recurso_tipo, recurso_id, caduca_en,
     creado_por_sesion, creado_por)
  values
    (v_id, v_unidad, p_servicio, p_tipo, v_bucket,
     format('%s/%s/%s/%s.%s', p_servicio, p_tipo,
            to_char(now() at time zone app.zona_horaria_servicio(p_servicio), 'YYYY/MM'), v_id, app.extension_de_mime(p_mime)),
     p_mime, p_bytes, p_recurso_tipo, p_recurso_id,
     case when p_tipo = 'cartilla' then now() + interval '30 days' end,
     auth.uid(), p_creado_por)
  returning * into v_a;
  return v_a;
end $$;

-- Igual que en la 0018, dentro de las 24 horas.
CREATE OR REPLACE FUNCTION app.fn_confirmar_archivo(p_archivo uuid, p_sha256 bytea)
 RETURNS archivos
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $$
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

  if v_a.creado_en < now() - interval '24 hours' then  -- 1548: después, lo que se haya subido se borra
    raise exception 'La subida venció' using errcode = 'P0002';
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

-- Lo que se subió y no se confirmó en el servicio de este archivo, para borrarlo por la API de Storage. Con una hora de margen sobre lo
-- que fn_confirmar_archivo acepta, así que nunca es algo por confirmar.
create function app.objetos_sin_confirmar(p_archivo uuid) returns table (bucket text, ruta text)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_servicio uuid;
begin
  select a.servicio_id into v_servicio from public.archivos a where a.id = p_archivo;
  if v_servicio is null or to_regclass('storage.objects') is null then
    return;
  end if;
  return query execute
    'select a.bucket, a.ruta from public.archivos a join storage.objects o on o.bucket_id = a.bucket and o.name = a.ruta
      where a.servicio_id = $1 and a.subido_en is null and a.creado_en < now() - interval ''25 hours''
      order by a.creado_en limit 100' using v_servicio;
end $$;
comment on function app.objetos_sin_confirmar(uuid) is 'Lo subido y nunca confirmado en el servicio de un archivo; lo borra el servidor.';
revoke all on function app.objetos_sin_confirmar(uuid) from public, anon, authenticated;
grant execute on function app.objetos_sin_confirmar(uuid) to service_role;
