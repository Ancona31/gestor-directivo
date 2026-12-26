-- 1481 · Base: la carpeta de un archivo y el aviso de alta usan la hora de su unidad.
-- Origen: docs/propuestas/fase-2-hospitales-y-hora.md §3. Lo demás de las dos funciones queda igual; se parte de la
-- definición vigente. Los archivos ya guardados conservan su ruta y los avisos ya enviados, su texto.
--
-- Varias unidades: la zona sale del servicio del renglón, no de la sesión: también sirve en una tarea.

CREATE OR REPLACE FUNCTION app.insertar_archivo(p_servicio uuid, p_tipo tipo_archivo, p_mime text, p_bytes bigint, p_recurso_tipo text, p_recurso_id uuid, p_creado_por uuid)
 RETURNS archivos
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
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
end $function$;

CREATE OR REPLACE FUNCTION app.avisar_alta()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
begin
  perform app.fn_notificar(new.servicio_id, 'egreso_alta', 'info',
    case when coalesce(trim(new.cama), '') <> '' then format('Alta del paciente de la cama %s', new.cama)
         else 'Alta de un paciente' end,
    'egreso_alta:' || new.id::text || ':' || floor(extract(epoch from new.egreso_en))::bigint::text,
    format('Egresó por alta el %s.', to_char(new.egreso_en at time zone app.zona_horaria_servicio(new.servicio_id),
                                           'DD/MM/YYYY HH24:MI')),
    null, 'estancia', new.id);
  return null;
end $function$;
