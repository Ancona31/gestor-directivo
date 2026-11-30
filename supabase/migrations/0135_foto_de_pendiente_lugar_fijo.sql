-- Lugar fijo para la foto de un pendiente (docs/decisiones/2026-11-30-fotos-recorte-y-valoraciones.md,
-- "Ajustes tras verlo construido"). Amplía 0120:
--
--   1. Además de VPO, VPA y ECG (documento PDF), los pendientes de imagen (tele de tórax y
--      radiografía de control) llevan su foto como ESTUDIO (modalidad editable, Rx por omisión en
--      la interfaz) ligado al pendiente. Quién va con qué: app.pendientes_con_foto(tipo de archivo).
--      Sale la restricción "solo documento" de 0120; la pareja la valida la reserva (la única vía
--      de escritura) y la llave compuesta sigue obligando al mismo internamiento.
--   2. app.fotos_de_pendientes(estancia): los pendientes con foto de un internamiento (abiertos y
--      resueltos; los cancelados no), cada uno con sus fotos confirmadas. Es el "lugar fijo": la
--      ficha lo muestra aunque el pendiente ya esté resuelto. SECURITY INVOKER: la RLS de
--      pendientes, adjuntos y archivos decide (otro servicio y quirófano no ven nada; los
--      anulados, solo el jefe).
--
-- Corre sobre staging con datos: quita una restricción y agrega/reemplaza funciones. Sin
-- privilegios de tabla nuevos (guarda 16): solo EXECUTE a authenticated.

-- ── 1. Pendientes que llevan foto, por tipo de archivo ─────────────────────────
create or replace function app.pendientes_con_foto(t public.tipo_archivo) returns public.tipo_pendiente[]
language sql immutable parallel safe as $$
  select case t
    when 'documento' then array['vpo', 'vpa', 'ecg']::public.tipo_pendiente[]
    when 'estudio' then array['rx_torax', 'rx_control']::public.tipo_pendiente[]
    else '{}'::public.tipo_pendiente[] end
$$;

alter table public.adjuntos drop constraint adjuntos_pendiente_solo_documento;

drop function app.fn_reservar_adjunto(uuid, public.tipo_archivo, text, bigint, public.modalidad_estudio,
                                      text, text, date, integer, uuid);

-- Igual que 0120; p_pendiente ahora también en estudios (pendientes de imagen).
create or replace function app.fn_reservar_adjunto(
  p_estancia uuid,
  p_tipo public.tipo_archivo,
  p_mime text,
  p_bytes bigint,
  p_modalidad public.modalidad_estudio default null,
  p_descripcion text default null,
  p_titulo text default null,
  p_fecha date default null,
  p_paginas integer default null,
  p_pendiente uuid default null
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
  if p_pendiente is not null and not exists (
       select from public.pendientes x
        where x.id = p_pendiente and x.estancia_id = e.id
          and x.tipo = any (app.pendientes_con_foto(p_tipo))) then
    raise exception 'La foto solo se liga a la VPO, VPA, electrocardiograma (documento) o radiografía (estudio) de este paciente'
      using errcode = '22023';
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
     paginas, creado_por, pendiente_id)
  values (e.unidad_id, e.servicio_id, e.id, e.paciente_id, a.id, p_tipo,
          case when p_tipo = 'estudio' then p_modalidad end, v_desc,
          case when p_tipo = 'documento' then v_titulo end, v_fecha, p_paginas, app.personal_actual(), p_pendiente)
  returning * into j;

  return jsonb_build_object(
    'adjunto_id', j.id, 'archivo_id', a.id, 'bucket', a.bucket, 'ruta', a.ruta, 'mime', a.mime, 'bytes', a.bytes,
    'pendiente_id', j.pendiente_id,
    'cuota', jsonb_build_object('archivos', v_usados.archivos + 1, 'bytes', v_usados.bytes + a.bytes,
                                'max_archivos', v_max_archivos, 'max_bytes', v_max_bytes));
end $$;

-- ── 2. Lugar fijo: pendientes con foto y sus fotos ─────────────────────────────
create or replace function app.fotos_de_pendientes(p_estancia uuid) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'pendiente_id', p.id, 'tipo', p.tipo, 'estado', p.estado, 'creado_en', p.creado_en,
      'cerrado_en', p.cerrado_en,
      'fotos', (select coalesce(jsonb_agg(app.adjunto_json(j, a) order by j.creado_en desc), '[]'::jsonb)
                  from public.adjuntos j join public.archivos a on a.id = j.archivo_id
                 where j.pendiente_id = p.id and a.subido_en is not null))
    order by p.creado_en, p.id), '[]'::jsonb)
    from public.pendientes p
   where p.estancia_id = p_estancia and p.estado <> 'cancelado'
     and p.tipo in ('vpo', 'vpa', 'ecg', 'rx_torax', 'rx_control')
$$;

-- ── Ejecución (misma lista en 999) ─────────────────────────────────────────────
revoke all on function app.fn_reservar_adjunto(uuid, public.tipo_archivo, text, bigint, public.modalidad_estudio,
                                               text, text, date, integer, uuid) from public;
grant execute on function app.fn_reservar_adjunto(uuid, public.tipo_archivo, text, bigint, public.modalidad_estudio,
                                                   text, text, date, integer, uuid) to authenticated;
revoke all on function app.fotos_de_pendientes(uuid) from public;
grant execute on function app.fotos_de_pendientes(uuid) to authenticated;
revoke all on function app.pendientes_con_foto(public.tipo_archivo) from public;
grant execute on function app.pendientes_con_foto(public.tipo_archivo) to authenticated, service_role;
