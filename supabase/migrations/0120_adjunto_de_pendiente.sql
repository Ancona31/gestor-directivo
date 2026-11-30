-- Foto al completar VPO, VPA o electrocardiograma (docs/decisiones/2026-11-30-fotos-recorte-y-valoraciones.md).
-- La foto se recorta en el teléfono, se arma un PDF de una página y se guarda como un documento
-- más del paciente (0077–0078: reserva → subida → confirmación). Lo nuevo: el documento puede
-- quedar LIGADO al pendiente que se completó, para saber de qué valoración o ECG es.
--
--   1. public.adjuntos.pendiente_id: opcional, solo en documentos, del MISMO internamiento (llave
--      foránea compuesta con pendientes (id, estancia_id)) y fijo (parte de la identidad).
--   2. app.fn_reservar_adjunto con p_pendiente: solo VPO, VPA o ECG de esa estancia, en cualquier
--      estado (lo normal es que ya esté resuelto: la foto se ofrece al palomearlo).
--   3. app.adjunto_json devuelve pendiente_id y pendiente_tipo.
--
-- Corre sobre staging con datos: agrega una columna nula, una restricción única que las filas
-- existentes ya cumplen (id es la llave) y reemplaza dos funciones. Sin privilegios nuevos sobre
-- tablas: la columna queda bajo el grant select existente de adjuntos (authenticated) y la
-- escritura sigue siendo solo por la función security definer.

-- ── 1. Columna ─────────────────────────────────────────────────────────────────
alter table public.pendientes
  add constraint pendientes_id_estancia unique (id, estancia_id);

alter table public.adjuntos
  add column pendiente_id uuid,
  add constraint adjuntos_pendiente_misma_estancia
    foreign key (pendiente_id, estancia_id) references public.pendientes (id, estancia_id),
  add constraint adjuntos_pendiente_solo_documento check (pendiente_id is null or tipo = 'documento');
create index adjuntos_pendiente on public.adjuntos (pendiente_id) where pendiente_id is not null;

create or replace function app.adjunto_antes() returns trigger
language plpgsql as $$
begin
  if (new.id, new.unidad_id, new.servicio_id, new.estancia_id, new.paciente_id, new.archivo_id, new.tipo,
      new.creado_por, new.creado_en, new.pendiente_id)
     is distinct from
     (old.id, old.unidad_id, old.servicio_id, old.estancia_id, old.paciente_id, old.archivo_id, old.tipo,
      old.creado_por, old.creado_en, old.pendiente_id) then
    raise exception 'La identidad de un adjunto no cambia' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- ── 2. Reserva con pendiente ───────────────────────────────────────────────────
drop function app.fn_reservar_adjunto(uuid, public.tipo_archivo, text, bigint, public.modalidad_estudio,
                                      text, text, date, integer);

-- Igual que 0078 más p_pendiente (opcional): VPO, VPA o ECG de la misma estancia; solo documentos.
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
  if p_pendiente is not null and (
       p_tipo <> 'documento'
       or not exists (select from public.pendientes x
                       where x.id = p_pendiente and x.estancia_id = e.id and x.tipo in ('vpo', 'vpa', 'ecg'))) then
    raise exception 'La foto solo se liga a la VPO, VPA o electrocardiograma de este paciente'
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

-- ── 3. Lectura ─────────────────────────────────────────────────────────────────
create or replace function app.adjunto_json(j public.adjuntos, a public.archivos) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'id', j.id, 'archivo_id', a.id, 'estancia_id', j.estancia_id, 'tipo', j.tipo, 'modalidad', j.modalidad,
    'descripcion', j.descripcion, 'titulo', j.titulo, 'fecha', j.fecha, 'paginas', j.paginas,
    'mime', a.mime, 'bytes', a.bytes, 'subido_en', a.subido_en, 'creado_en', j.creado_en, 'version', j.version,
    'creado_por', case when j.creado_por is not null then jsonb_build_object(
      'id', j.creado_por,
      'nombre', (select m.nombre_completo from public.personal m where m.id = j.creado_por)) end,
    'pendiente_id', j.pendiente_id,
    'pendiente_tipo', (select x.tipo from public.pendientes x where x.id = j.pendiente_id),
    'anulado_en', a.anulado_en, 'anulado_motivo', a.anulado_motivo)
$$;

-- ── Ejecución (misma lista en 999) ─────────────────────────────────────────────
-- Las funciones nuevas de app nacen sin execute para public (privilegios por omisión de 0015);
-- se concede solo a quien captura.
revoke all on function app.fn_reservar_adjunto(uuid, public.tipo_archivo, text, bigint, public.modalidad_estudio,
                                               text, text, date, integer, uuid) from public;
grant execute on function app.fn_reservar_adjunto(uuid, public.tipo_archivo, text, bigint, public.modalidad_estudio,
                                                   text, text, date, integer, uuid) to authenticated;
