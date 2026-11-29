-- Ronda 3 del censo, operaciones y lecturas propias (docs/decisiones/2026-11-30-salidas-labs-adjuntos.md):
--   laboratorios personalizados: agregar, corregir, anular (sin delete), sugerencias de nombre
--     y unidad, lista de la ficha y resumen para el censo;
--   adjuntos: reservar (con la cuota por estancia), editar sus datos, registrar que se
--     compartió fuera, lista de la ficha, historial del paciente y conteo para el censo.
-- La subida, la confirmación con el SHA-256 del servidor, la apertura (con su registro en
-- auditoria.lecturas) y la anulación (solo el jefe, con motivo) son las del módulo de
-- archivos (0018): app.fn_confirmar_archivo, app.fn_abrir_archivo, app.fn_anular_archivo.
-- Orden de bloqueo: estancia → hijo (laboratorio, archivo, adjunto), como el resto del censo.

-- ── Archivos: el tope por tipo también al reservar (mensaje claro antes del CHECK) ──
create or replace function app.insertar_archivo(
  p_servicio uuid, p_tipo public.tipo_archivo, p_mime text, p_bytes bigint,
  p_recurso_tipo text, p_recurso_id uuid, p_creado_por uuid
) returns public.archivos
language plpgsql set search_path = pg_catalog, public, pg_temp as $$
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
     format('%s/%s/%s/%s.%s', p_servicio, p_tipo, to_char(now() at time zone 'America/Merida', 'YYYY/MM'),
            v_id, app.extension_de_mime(p_mime)),
     p_mime, p_bytes, p_recurso_tipo, p_recurso_id,
     case when p_tipo = 'cartilla' then now() + interval '30 days' end,
     auth.uid(), p_creado_por)
  returning * into v_a;
  return v_a;
end $$;

-- Texto corto de una línea: sin espacios repetidos ni a los lados; vacío = nulo.
create or replace function app.texto_corto(t text) returns text
language sql immutable parallel safe as $$
  select nullif(regexp_replace(trim(t), '\s+', ' ', 'g'), '')
$$;

-- ── 1. Laboratorios personalizados ─────────────────────────────────────────────
-- Los fijos (Hb, TP, plaquetas, glucosa, TSH) entran al semáforo: no se capturan aquí.
create or replace function app.lab_personalizado_validar(
  p_nombre text, p_valor text, p_unidad text, p_tomado_en timestamptz, p_ingreso timestamptz
) returns void
language plpgsql immutable as $$
begin
  if p_nombre is null or length(p_nombre) > 60 then
    raise exception 'El nombre del laboratorio va de 1 a 60 caracteres' using errcode = '22023';
  end if;
  if lower(p_nombre) in ('hb', 'hemoglobina', 'tp', 'tiempo de protrombina', 'plaquetas', 'glucosa', 'tsh') then
    raise exception '% es un laboratorio fijo: captúralo en sus laboratorios', p_nombre
      using errcode = '22023', hint = 'laboratorio_fijo';
  end if;
  if p_valor is null or length(p_valor) > 40 then
    raise exception 'El valor va de 1 a 40 caracteres' using errcode = '22023';
  end if;
  if length(p_unidad) > 20 then
    raise exception 'La unidad va hasta 20 caracteres' using errcode = '22023';
  end if;
  if p_tomado_en is null or p_tomado_en < p_ingreso - interval '30 days' then
    raise exception 'La fecha de toma no corresponde a este internamiento' using errcode = '22023';
  end if;
end $$;

create or replace function app.fn_agregar_laboratorio(
  p_estancia uuid,
  p_nombre text,
  p_valor text,
  p_unidad text default null,
  p_tomado_en timestamptz default null,
  p_clave_idempotencia uuid default null
) returns public.laboratorios_personalizados
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  v_nombre text := app.texto_corto(p_nombre);
  v_valor text := app.texto_corto(p_valor);
  v_unidad text := app.texto_corto(p_unidad);
  v_tomado timestamptz := coalesce(p_tomado_en, now());
  l public.laboratorios_personalizados;
begin
  if p_clave_idempotencia is not null then
    select * into l from public.laboratorios_personalizados where clave_idempotencia = p_clave_idempotencia;
    if found then
      if l.estancia_id <> e.id then
        raise exception 'Clave de idempotencia ya usada' using errcode = '22023';
      end if;
      return l;
    end if;
  end if;
  if v_tomado > now() + interval '5 minutes' then
    raise exception 'La fecha del laboratorio no puede ser futura' using errcode = '22023';
  end if;
  perform app.lab_personalizado_validar(v_nombre, v_valor, v_unidad, v_tomado, e.ingreso_en);

  insert into public.laboratorios_personalizados
    (unidad_id, servicio_id, estancia_id, clave_idempotencia, nombre, valor, unidad, tomado_en,
     capturado_por, capturado_sesion)
  values (e.unidad_id, e.servicio_id, e.id, p_clave_idempotencia, v_nombre, v_valor, v_unidad, v_tomado,
          app.personal_actual(), auth.uid())
  returning * into l;
  return l;
end $$;

-- Corregir: se manda el laboratorio completo (nombre, valor, unidad y fecha); lo anterior queda
-- en la bitácora. Con p_version_leida, falla si alguien lo cambió mientras tanto.
create or replace function app.fn_corregir_laboratorio_personalizado(
  p_laboratorio uuid,
  p_nombre text,
  p_valor text,
  p_unidad text default null,
  p_tomado_en timestamptz default null,
  p_version_leida integer default null
) returns public.laboratorios_personalizados
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_estancia uuid;
  e public.estancias;
  l public.laboratorios_personalizados;
  v_nombre text := app.texto_corto(p_nombre);
  v_valor text := app.texto_corto(p_valor);
  v_unidad text := app.texto_corto(p_unidad);
begin
  select x.estancia_id into v_estancia from public.laboratorios_personalizados x
   where x.id = p_laboratorio and x.servicio_id = v_servicio;
  if v_estancia is null then
    raise exception 'Laboratorio no encontrado' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(v_estancia);
  select * into l from public.laboratorios_personalizados where id = p_laboratorio for update;
  if l.anulado_en is not null then
    raise exception 'El laboratorio está anulado' using errcode = 'P0001';
  end if;
  if p_version_leida is not null and l.version <> p_version_leida then
    raise exception 'El laboratorio cambió mientras lo editabas; vuelve a cargarlo'
      using errcode = '40001', hint = 'conflicto_version';
  end if;
  if coalesce(p_tomado_en, l.tomado_en) > now() + interval '5 minutes' then
    raise exception 'La fecha del laboratorio no puede ser futura' using errcode = '22023';
  end if;
  perform app.lab_personalizado_validar(v_nombre, v_valor, v_unidad, coalesce(p_tomado_en, l.tomado_en), e.ingreso_en);
  if (v_nombre, v_valor, v_unidad, coalesce(p_tomado_en, l.tomado_en)) is not distinct from
     (l.nombre, l.valor, l.unidad, l.tomado_en) then
    return l;
  end if;
  update public.laboratorios_personalizados
     set nombre = v_nombre, valor = v_valor, unidad = v_unidad, tomado_en = coalesce(p_tomado_en, l.tomado_en),
         corregido_por = app.personal_actual()
   where id = l.id returning * into l;
  return l;
end $$;

-- Anular una captura equivocada, con motivo (no se borra). Repetir no hace nada.
create or replace function app.fn_anular_laboratorio_personalizado(p_laboratorio uuid, p_motivo text)
returns public.laboratorios_personalizados
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_estancia uuid;
  l public.laboratorios_personalizados;
  v_motivo text := left(app.texto_corto(p_motivo), 300);
begin
  select x.estancia_id into v_estancia from public.laboratorios_personalizados x
   where x.id = p_laboratorio and x.servicio_id = v_servicio;
  if v_estancia is null then
    raise exception 'Laboratorio no encontrado' using errcode = 'P0002';
  end if;
  perform app.censo_tomar_estancia(v_estancia);
  select * into l from public.laboratorios_personalizados where id = p_laboratorio for update;
  if l.anulado_en is not null then
    return l;
  end if;
  if v_motivo is null then
    raise exception 'Anular un laboratorio requiere motivo' using errcode = '22023';
  end if;
  update public.laboratorios_personalizados
     set anulado_en = now(), anulado_motivo = v_motivo, anulado_por = app.personal_actual()
   where id = l.id returning * into l;
  return l;
end $$;

-- Una fila de laboratorio para las lecturas.
create or replace function app.lab_personalizado_json(l public.laboratorios_personalizados) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'id', l.id, 'nombre', l.nombre, 'valor', l.valor, 'valor_numero', l.valor_numero, 'unidad', l.unidad,
    'tomado_en', l.tomado_en, 'creado_en', l.creado_en, 'version', l.version,
    'capturado_por', case when l.capturado_por is not null then jsonb_build_object(
      'id', l.capturado_por,
      'nombre', (select m.nombre_completo from public.personal m where m.id = l.capturado_por)) end,
    'corregido_en', l.corregido_en,
    'anulado_en', l.anulado_en, 'anulado_motivo', l.anulado_motivo)
$$;

-- Ficha: la lista completa (los anulados solo si se piden). SECURITY INVOKER: la RLS decide.
create or replace function app.laboratorios_personalizados_de(p_estancia uuid, p_incluir_anulados boolean default false)
returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(app.lab_personalizado_json(l) order by l.tomado_en desc, l.secuencia desc), '[]'::jsonb)
    from public.laboratorios_personalizados l
   where l.estancia_id = p_estancia and (l.anulado_en is null or coalesce(p_incluir_anulados, false))
$$;

-- Censo: el último de cada nombre (hasta 3, el más reciente primero), cuántos hay y cuántos son
-- de la guardia (tomados o capturados desde que empezó).
create or replace function app.censo_labs_personalizados(estancia uuid) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  with v as (
    select l.* from public.laboratorios_personalizados l
     where l.estancia_id = censo_labs_personalizados.estancia and l.anulado_en is null
  ), ult as (
    select distinct on (lower(v.nombre)) v.* from v order by lower(v.nombre), v.tomado_en desc, v.secuencia desc
  )
  select jsonb_build_object(
    'total', (select count(*) from v),
    'de_la_guardia', (select count(*) from v where greatest(v.tomado_en, v.creado_en) >= app.guardia_desde()),
    'ultimos', coalesce((select jsonb_agg(x.j order by x.tomado_en desc)
                           from (select jsonb_build_object('id', u.id, 'nombre', u.nombre, 'valor', u.valor,
                                                           'unidad', u.unidad, 'tomado_en', u.tomado_en) as j,
                                        u.tomado_en
                                   from ult u order by u.tomado_en desc, u.secuencia desc limit 3) x), '[]'::jsonb))
$$;

-- Autocompletar barato: nombres usados en el servicio en el último año, con la unidad más usada
-- para cada uno (sin catálogo obligatorio). p_prefijo filtra por lo que empieza o contiene.
create or replace function app.sugerencias_laboratorio(p_prefijo text default null) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  with u as (
    select lower(l.nombre) as clave, l.nombre, l.unidad, l.creado_en
      from public.laboratorios_personalizados l
     where l.servicio_id = app.servicio_id() and l.anulado_en is null
       and l.creado_en > now() - interval '365 days'
  ), g as (
    select u.clave,
           mode() within group (order by u.nombre) as nombre,
           mode() within group (order by u.unidad) filter (where u.unidad is not null) as unidad,
           count(*) as usos, max(u.creado_en) as ultimo
      from u group by u.clave
  )
  select coalesce(jsonb_agg(jsonb_build_object('nombre', g.nombre, 'unidad', g.unidad, 'usos', g.usos)
                            order by (g.clave like lower(app.texto_corto(p_prefijo)) || '%') desc nulls last,
                                     g.usos desc, g.ultimo desc), '[]'::jsonb)
    from (select * from g
           where app.texto_corto(p_prefijo) is null
              or position(lower(app.texto_corto(p_prefijo)) in g.clave) > 0
           order by g.usos desc, g.ultimo desc limit 30) g
$$;

-- ── 2. Adjuntos ────────────────────────────────────────────────────────────────
-- Lo que ocupa una estancia: confirmados y reservas de las últimas 2 h (lo que dura la URL de
-- subida), sin anular.
create or replace function app.adjuntos_ocupacion(p_estancia uuid) returns table (archivos integer, bytes bigint)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select count(*)::integer, coalesce(sum(a.bytes), 0)::bigint
    from public.adjuntos j join public.archivos a on a.id = j.archivo_id
   where j.estancia_id = p_estancia and a.anulado_en is null
     and (a.subido_en is not null or a.creado_en > now() - interval '2 hours')
$$;

-- Reserva un adjunto: valida tipo, formato, tamaño, datos y cuota; crea la fila de archivos
-- (ruta fijada por la base) y la del adjunto. Después: URL firmada de subida con la sesión,
-- subida directa y app.fn_confirmar_archivo desde el servidor (hash calculado ahí).
-- estudio:   p_modalidad obligatoria (rx, tac, rm, otro); p_descripcion (región) opcional.
-- documento: p_titulo obligatorio; p_paginas opcional.
-- p_fecha: del estudio o del documento (por omisión, hoy). Devuelve
-- {adjunto_id, archivo_id, bucket, ruta, mime, bytes, cuota: {archivos, bytes, max_archivos, max_bytes}}.
create or replace function app.fn_reservar_adjunto(
  p_estancia uuid,
  p_tipo public.tipo_archivo,
  p_mime text,
  p_bytes bigint,
  p_modalidad public.modalidad_estudio default null,
  p_descripcion text default null,
  p_titulo text default null,
  p_fecha date default null,
  p_paginas integer default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  cfg jsonb := app.config_censo(e.servicio_id);
  v_max_archivos integer := greatest(1, (cfg ->> 'adjuntos_max_por_estancia')::integer);
  v_max_bytes bigint := greatest(1, (cfg ->> 'adjuntos_mb_por_estancia')::numeric) * 1048576;
  v_desc text := left(app.texto_corto(p_descripcion), 80);
  v_titulo text := left(app.texto_corto(p_titulo), 80);
  v_fecha date := coalesce(p_fecha, app.fecha_merida(now()));
  v_usados record;
  a public.archivos;
  j public.adjuntos;
begin
  if p_tipo is null or p_tipo not in ('estudio', 'documento') then
    raise exception 'Un adjunto es un estudio o un documento' using errcode = '22023';
  end if;
  if p_tipo = 'estudio' and p_modalidad is null then
    raise exception 'Indica el tipo de estudio (Rx, TAC, RM u otro)' using errcode = '22023';
  end if;
  if p_tipo = 'documento' and v_titulo is null then
    raise exception 'El documento necesita un título corto' using errcode = '22023';
  end if;
  if v_fecha > app.fecha_merida(now()) then
    raise exception 'La fecha no puede ser futura' using errcode = '22023';
  end if;
  if p_paginas is not null and (p_tipo <> 'documento' or p_paginas not between 1 and 50) then
    raise exception 'Páginas: de 1 a 50, solo en documentos' using errcode = '22023';
  end if;

  select * into v_usados from app.adjuntos_ocupacion(e.id);
  if v_usados.archivos + 1 > v_max_archivos
     or v_usados.bytes + coalesce(p_bytes, 0) > v_max_bytes then
    raise exception 'Este internamiento llegó al límite de adjuntos (% archivos, % MB)',
      v_max_archivos, v_max_bytes / 1048576 using errcode = '22023', hint = 'cuota_adjuntos';
  end if;

  a := app.insertar_archivo(e.servicio_id, p_tipo, p_mime, p_bytes, 'estancia', e.id, app.personal_actual());
  insert into public.adjuntos
    (unidad_id, servicio_id, estancia_id, paciente_id, archivo_id, tipo, modalidad, descripcion, titulo, fecha,
     paginas, creado_por)
  values (e.unidad_id, e.servicio_id, e.id, e.paciente_id, a.id, p_tipo,
          case when p_tipo = 'estudio' then p_modalidad end, v_desc,
          case when p_tipo = 'documento' then v_titulo end, v_fecha, p_paginas, app.personal_actual())
  returning * into j;

  return jsonb_build_object(
    'adjunto_id', j.id, 'archivo_id', a.id, 'bucket', a.bucket, 'ruta', a.ruta, 'mime', a.mime, 'bytes', a.bytes,
    'cuota', jsonb_build_object('archivos', v_usados.archivos + 1, 'bytes', v_usados.bytes + a.bytes,
                                'max_archivos', v_max_archivos, 'max_bytes', v_max_bytes));
end $$;

-- Corregir los datos de un adjunto (no su contenido). Se mandan todos; lo anterior queda en la
-- bitácora.
create or replace function app.fn_editar_adjunto(
  p_adjunto uuid,
  p_modalidad public.modalidad_estudio default null,
  p_descripcion text default null,
  p_titulo text default null,
  p_fecha date default null,
  p_version_leida integer default null
) returns public.adjuntos
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_estancia uuid;
  j public.adjuntos;
  v_desc text := left(app.texto_corto(p_descripcion), 80);
  v_titulo text := left(app.texto_corto(p_titulo), 80);
begin
  select x.estancia_id into v_estancia from public.adjuntos x where x.id = p_adjunto and x.servicio_id = v_servicio;
  if v_estancia is null then
    raise exception 'Adjunto no encontrado' using errcode = 'P0002';
  end if;
  perform app.censo_tomar_estancia(v_estancia);
  select * into j from public.adjuntos where id = p_adjunto for update;
  if exists (select from public.archivos a where a.id = j.archivo_id and a.anulado_en is not null) then
    raise exception 'El adjunto está anulado' using errcode = 'P0001';
  end if;
  if p_version_leida is not null and j.version <> p_version_leida then
    raise exception 'El adjunto cambió mientras lo editabas; vuelve a cargarlo'
      using errcode = '40001', hint = 'conflicto_version';
  end if;
  if j.tipo = 'estudio' and p_modalidad is null then
    raise exception 'Indica el tipo de estudio (Rx, TAC, RM u otro)' using errcode = '22023';
  end if;
  if j.tipo = 'documento' and v_titulo is null then
    raise exception 'El documento necesita un título corto' using errcode = '22023';
  end if;
  if coalesce(p_fecha, j.fecha) > app.fecha_merida(now()) then
    raise exception 'La fecha no puede ser futura' using errcode = '22023';
  end if;
  if (case when j.tipo = 'estudio' then p_modalidad end, v_desc, case when j.tipo = 'documento' then v_titulo end,
      coalesce(p_fecha, j.fecha)) is not distinct from (j.modalidad, j.descripcion, j.titulo, j.fecha) then
    return j;
  end if;
  update public.adjuntos
     set modalidad = case when j.tipo = 'estudio' then p_modalidad end, descripcion = v_desc,
         titulo = case when j.tipo = 'documento' then v_titulo end, fecha = coalesce(p_fecha, j.fecha)
   where id = j.id returning * into j;
  return j;
end $$;

-- "Se compartió fuera" (menú del teléfono): queda en auditoria.lecturas con la acción
-- 'compartir' (quién: sesión, persona declarada y ámbito; cuándo; cuál). Solo de un adjunto
-- confirmado, sin anular, que la sesión puede leer. No comparte nada: solo lo registra.
create or replace function app.fn_registrar_compartido(p_archivo uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  a public.archivos;
begin
  select x.* into a from public.archivos x
   where x.id = p_archivo and x.servicio_id = v_servicio and x.tipo in ('estudio', 'documento')
     and x.subido_en is not null and x.anulado_en is null
     and app.puede_leer_objeto(x.bucket, x.ruta);
  if a.id is null then
    raise exception 'Adjunto no disponible' using errcode = 'P0002';
  end if;
  perform app.registrar_lectura('archivo', a.id, 'compartir');
  return jsonb_build_object('archivo_id', a.id, 'registrado_en', clock_timestamp());
end $$;

-- Una fila de adjunto para las lecturas (con su archivo).
create or replace function app.adjunto_json(j public.adjuntos, a public.archivos) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'id', j.id, 'archivo_id', a.id, 'estancia_id', j.estancia_id, 'tipo', j.tipo, 'modalidad', j.modalidad,
    'descripcion', j.descripcion, 'titulo', j.titulo, 'fecha', j.fecha, 'paginas', j.paginas,
    'mime', a.mime, 'bytes', a.bytes, 'subido_en', a.subido_en, 'creado_en', j.creado_en, 'version', j.version,
    'creado_por', case when j.creado_por is not null then jsonb_build_object(
      'id', j.creado_por,
      'nombre', (select m.nombre_completo from public.personal m where m.id = j.creado_por)) end,
    'anulado_en', a.anulado_en, 'anulado_motivo', a.anulado_motivo)
$$;

-- Ficha: adjuntos confirmados de la estancia, el más reciente primero. SECURITY INVOKER: la RLS
-- de archivos deja ver los anulados solo al jefe.
create or replace function app.adjuntos_de_estancia(p_estancia uuid) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(app.adjunto_json(j, a) order by coalesce(j.fecha, app.fecha_merida(j.creado_en)) desc,
                                                          j.creado_en desc), '[]'::jsonb)
    from public.adjuntos j join public.archivos a on a.id = j.archivo_id
   where j.estancia_id = p_estancia and a.subido_en is not null
$$;

-- Historial del paciente: sus adjuntos de todos los internamientos en este servicio.
create or replace function app.adjuntos_de_paciente(p_paciente uuid) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(app.adjunto_json(j, a) || jsonb_build_object('ingreso_en', e.ingreso_en)
                            order by j.creado_en desc), '[]'::jsonb)
    from public.adjuntos j join public.archivos a on a.id = j.archivo_id
    join public.estancias e on e.id = j.estancia_id
   where j.paciente_id = p_paciente and a.subido_en is not null
$$;

-- Censo: cuántos estudios y documentos vivos tiene.
create or replace function app.censo_adjuntos_conteo(estancia uuid) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('estudios', count(*) filter (where j.tipo = 'estudio'),
                            'documentos', count(*) filter (where j.tipo = 'documento'))
    from public.adjuntos j join public.archivos a on a.id = j.archivo_id
   where j.estancia_id = censo_adjuntos_conteo.estancia and a.subido_en is not null and a.anulado_en is null
$$;

-- ── Ejecución (misma lista en 999) ─────────────────────────────────────────────
grant execute on function app.texto_corto(text) to authenticated, service_role;
grant execute on function app.fn_agregar_laboratorio(uuid, text, text, text, timestamptz, uuid) to authenticated;
grant execute on function app.fn_corregir_laboratorio_personalizado(uuid, text, text, text, timestamptz, integer) to authenticated;
grant execute on function app.fn_anular_laboratorio_personalizado(uuid, text) to authenticated;
grant execute on function app.lab_personalizado_json(public.laboratorios_personalizados) to authenticated;
grant execute on function app.laboratorios_personalizados_de(uuid, boolean) to authenticated;
grant execute on function app.censo_labs_personalizados(uuid) to authenticated;
grant execute on function app.sugerencias_laboratorio(text) to authenticated;
grant execute on function app.fn_reservar_adjunto(uuid, public.tipo_archivo, text, bigint, public.modalidad_estudio,
                                                   text, text, date, integer) to authenticated;
grant execute on function app.fn_editar_adjunto(uuid, public.modalidad_estudio, text, text, date, integer) to authenticated;
grant execute on function app.fn_registrar_compartido(uuid) to authenticated;
grant execute on function app.adjunto_json(public.adjuntos, public.archivos) to authenticated;
grant execute on function app.adjuntos_de_estancia(uuid) to authenticated;
grant execute on function app.adjuntos_de_paciente(uuid) to authenticated;
grant execute on function app.censo_adjuntos_conteo(uuid) to authenticated;
-- app.lab_personalizado_validar y app.adjuntos_ocupacion: internas (las llaman funciones
-- security definer), sin grant.
