-- Ronda 3 del censo, modelo (docs/decisiones/2026-11-30-salidas-labs-adjuntos.md):
--   1. Laboratorios personalizados por estancia (nombre, valor y unidad libres; no entran al
--      semáforo).
--   2. Adjuntos del paciente (estudio por foto, documento PDF) sobre el módulo de archivos
--      (0018): reglas por tipo, límite por tipo y cuota por estancia.
-- Corre sobre staging con datos: solo agrega tablas, funciones y una restricción que las filas
-- existentes ya cumplen (su límite por tipo es el de su bucket).

-- ── 0. Valores de fábrica: cuota de adjuntos por estancia ──────────────────────
-- adjuntos_max_por_estancia  archivos vivos (confirmados o reservados en las últimas 2 h, sin
--                            anular) por internamiento;
-- adjuntos_mb_por_estancia   megabytes vivos por internamiento.
-- El jefe los cambia en banderas.censo (como el resto: un tipo distinto vale como el de fábrica).
create or replace function app.censo_valores_de_fabrica() returns jsonb
language sql immutable parallel safe as $$
  select jsonb_build_object(
    'hb_baja', 10,
    'hb_transfusion', 8,
    'tp_prolongado_seg', 15,
    'plaquetas_bajas', 150000,
    'glucosa_no_operable', 200,
    'tsh_baja', 0.4,
    'tsh_alta', 4.5,
    'tsh_critica', 10,
    'edad_valoracion', 45,
    'sangrado_sugiere_hb_ml', 100,
    'estancia_prolongada_dias', 7,
    'alerta_listo_alta_dias', 1,
    'alerta_en_evolucion_dias', 3,
    'cama_unica', true,
    'actualizacion_diaria', 'aviso',
    'hb_control_cie10', jsonb_build_array('S72', 'M16', 'S82.1', 'S82.2', 'S82.3', 'S82.7', 'S42.2',
                                          'S32.3', 'S32.4', 'S32.5', 'S32.7'),
    'ambulancia_cie10', jsonb_build_array('S72', 'M16', 'S73', 'S42.2', 'S42.3', 'S42.4', 'S52.2', 'S52.3',
                                          'S52.4', 'S82.1', 'S82.2', 'S82.3', 'S82.7', 'S32', 'S33', 'S12',
                                          'S13', 'S22.0', 'S22.1', 'M41', 'M43', 'M48', 'M50', 'M51'),
    'tratante_modo', 'quien_ingresa',
    'anular_ingreso_min', 15,
    'adjuntos_max_por_estancia', 30,
    'adjuntos_mb_por_estancia', 60
  )
$$;

-- ── 1. Laboratorios personalizados ─────────────────────────────────────────────
-- El valor se guarda como TEXTO tal como se escribió: hay resultados que no son números
-- ("negativo", "1:160", "< 0.01", "positivo débil") y forzarlos a número los perdería o
-- obligaría a inventar códigos. Cuando el texto ES un número simple ("1450", "0.8", "-2"), la
-- base deriva valor_numero (columna generada) para ordenar o graficar después; nadie lo
-- declara, así que no puede contradecir al texto.
create table public.laboratorios_personalizados (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  estancia_id uuid not null,
  clave_idempotencia uuid unique,
  secuencia bigint generated always as identity,
  nombre text not null check (length(nombre) between 1 and 60 and nombre = trim(nombre)
                              and nombre !~ '[[:cntrl:]]'),
  valor text not null check (length(valor) between 1 and 40 and valor = trim(valor) and valor !~ '[[:cntrl:]]'),
  valor_numero numeric generated always as (
    case when valor ~ '^-?[0-9]{1,12}(\.[0-9]{1,6})?$' then valor::numeric end) stored,
  unidad text check (length(unidad) between 1 and 20 and unidad = trim(unidad) and unidad !~ '[[:cntrl:]]'),
  tomado_en timestamptz not null,
  capturado_por uuid,
  capturado_sesion uuid,
  creado_en timestamptz not null default now(),
  corregido_en timestamptz,
  corregido_por uuid,
  anulado_en timestamptz,
  anulado_por uuid,
  anulado_motivo text check (length(anulado_motivo) between 1 and 300),
  version integer not null default 1,
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (capturado_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (corregido_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (anulado_por, servicio_id) references public.personal (id, servicio_id),
  check ((anulado_en is null) = (anulado_motivo is null))
);
create index laboratorios_personalizados_estancia
  on public.laboratorios_personalizados (estancia_id, tomado_en desc) where anulado_en is null;
-- Sugerencias de nombre y unidad: lo usado en el servicio.
create index laboratorios_personalizados_nombres
  on public.laboratorios_personalizados (servicio_id, (lower(nombre))) where anulado_en is null;

-- Identidad fija; anular es definitivo; las horas las pone el servidor.
create or replace function app.lab_personalizado_antes() returns trigger
language plpgsql as $$
begin
  if (new.id, new.unidad_id, new.servicio_id, new.estancia_id, new.clave_idempotencia, new.secuencia,
      new.capturado_por, new.capturado_sesion, new.creado_en)
     is distinct from
     (old.id, old.unidad_id, old.servicio_id, old.estancia_id, old.clave_idempotencia, old.secuencia,
      old.capturado_por, old.capturado_sesion, old.creado_en) then
    raise exception 'La identidad de un laboratorio no cambia' using errcode = 'P0001';
  end if;
  if old.anulado_en is not null then
    raise exception 'Un laboratorio anulado ya no cambia' using errcode = 'P0001';
  end if;
  if new.anulado_en is not null then
    new.anulado_en := now();
  end if;
  if (new.nombre, new.valor, new.unidad, new.tomado_en) is distinct from (old.nombre, old.valor, old.unidad, old.tomado_en) then
    new.corregido_en := now();
  end if;
  return new;
end $$;
create trigger lab_personalizado_antes before update on public.laboratorios_personalizados
  for each row execute function app.lab_personalizado_antes();
create trigger tocar before update on public.laboratorios_personalizados
  for each row execute function app.tocar_fila();

alter table public.laboratorios_personalizados enable row level security;
alter table public.laboratorios_personalizados force row level security;
revoke all on public.laboratorios_personalizados from anon, authenticated;
revoke delete, truncate on public.laboratorios_personalizados from service_role;
grant select on public.laboratorios_personalizados to authenticated;
-- Como los laboratorios fijos: también quirófano.
create policy laboratorios_personalizados_leer on public.laboratorios_personalizados for select to authenticated
  using (servicio_id = (select app.servicio_id())
         and (select app.ambito()) in ('jefe', 'personal', 'quirofano'));
call auditoria.activar('public.laboratorios_personalizados', '{version}');

-- ── 2. Adjuntos: reglas por tipo en el módulo de archivos ──────────────────────
-- estudio   foto (JPEG/PNG/WebP) que el celular ya comprimió: 3 MB de tope en la base (el
--           objetivo del cliente es ~300–500 KB; el tope deja margen a una PNG de pantalla).
-- documento PDF de una o varias páginas: 10 MB.
-- Ambos en el bucket privado "evidencia"; los leen jefe y personal del servicio. Se reservan
-- SOLO con app.fn_reservar_adjunto (0078), que además guarda sus datos y aplica la cuota: por
-- eso no tienen cargadores para fn_reservar_archivo.
create or replace function app.mimes_de_tipo_archivo(t public.tipo_archivo) returns text[]
language sql immutable parallel safe as $$
  select case t
    when 'cartilla' then array['image/jpeg', 'image/png', 'image/webp']
    when 'pdf_snapshot' then array['application/pdf']
    when 'pdf_reporte' then array['application/pdf']
    when 'respaldo' then array['application/gzip']
    when 'importacion' then array['text/csv',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']
    when 'estudio' then array['image/jpeg', 'image/png', 'image/webp']
    when 'documento' then array['application/pdf']
    else array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] end
$$;

create or replace function app.lectores_de_tipo_archivo(t public.tipo_archivo) returns text[]
language sql immutable parallel safe as $$
  select case t
    when 'cartilla' then array['jefe', 'personal']
    when 'hoja_consumo' then array['jefe', 'personal', 'quirofano']
    when 'pdf_snapshot' then array['jefe', 'personal']
    when 'otro' then array['jefe', 'personal']
    when 'estudio' then array['jefe', 'personal']
    when 'documento' then array['jefe', 'personal']
    else array['jefe'] end                     -- conflicto, importación, reporte, respaldo
$$;

-- Vacío = no se reservan con fn_reservar_archivo: los genera el servidor (snapshot, reporte,
-- respaldo) o tienen su propia reserva (estudio y documento: app.fn_reservar_adjunto).
create or replace function app.cargadores_de_tipo_archivo(t public.tipo_archivo) returns text[]
language sql immutable parallel safe as $$
  select case t
    when 'cartilla' then array['jefe', 'personal']
    when 'hoja_consumo' then array['jefe', 'personal', 'quirofano']
    when 'otro' then array['jefe', 'personal']
    when 'documento_conflicto' then array['jefe']
    when 'importacion' then array['jefe']
    else '{}'::text[] end                      -- snapshot, reporte, respaldo, estudio, documento
$$;

-- Tope por tipo (bytes): nunca mayor que el de su bucket.
create or replace function app.limite_bytes_tipo_archivo(t public.tipo_archivo) returns bigint
language sql immutable parallel safe as $$
  select least(app.limite_bytes_bucket(app.bucket_de_tipo_archivo(t)),
               case t
                 when 'estudio' then 3145728        -- 3 MB
                 when 'documento' then 10485760     -- 10 MB
               end)
$$;

alter table public.archivos
  add constraint archivos_limite_tipo check (bytes <= app.limite_bytes_tipo_archivo(tipo));

-- ── 3. Adjuntos del paciente ───────────────────────────────────────────────────
create type public.modalidad_estudio as enum ('rx', 'tac', 'rm', 'otro');

-- Lo que el archivo no sabe: de qué estancia y paciente es, y cómo se llama. El contenido, la
-- subida, el hash, la apertura y la anulación (jefe, con motivo) son del archivo (0018).
-- paciente_id: para el historial del paciente (a futuro, entre internamientos).
create table public.adjuntos (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  estancia_id uuid not null,
  paciente_id uuid not null references public.pacientes (id),
  archivo_id uuid not null unique references public.archivos (id),
  tipo public.tipo_archivo not null check (tipo in ('estudio', 'documento')),
  modalidad public.modalidad_estudio,
  -- Estudio: región o descripción corta ("Cadera derecha AP"); documento: título corto.
  descripcion text check (length(descripcion) between 1 and 80 and descripcion = trim(descripcion)
                          and descripcion !~ '[[:cntrl:]]'),
  titulo text check (length(titulo) between 1 and 80 and titulo = trim(titulo) and titulo !~ '[[:cntrl:]]'),
  -- Fecha del estudio o del documento (no la de la foto).
  fecha date check (fecha >= date '2000-01-01'),
  -- Declaradas por el cliente al armar el PDF; solo para mostrar.
  paginas smallint check (paginas between 1 and 50),
  creado_por uuid,
  creado_en timestamptz not null default now(),
  version integer not null default 1,
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (creado_por, servicio_id) references public.personal (id, servicio_id),
  check ((tipo = 'estudio') = (modalidad is not null)),
  check (tipo = 'estudio' or titulo is not null),
  check (tipo = 'documento' or (titulo is null and paginas is null))
);
create index adjuntos_estancia on public.adjuntos (estancia_id, creado_en desc);
create index adjuntos_paciente on public.adjuntos (paciente_id, creado_en desc);

create or replace function app.adjunto_antes() returns trigger
language plpgsql as $$
begin
  if (new.id, new.unidad_id, new.servicio_id, new.estancia_id, new.paciente_id, new.archivo_id, new.tipo,
      new.creado_por, new.creado_en)
     is distinct from
     (old.id, old.unidad_id, old.servicio_id, old.estancia_id, old.paciente_id, old.archivo_id, old.tipo,
      old.creado_por, old.creado_en) then
    raise exception 'La identidad de un adjunto no cambia' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger adjunto_antes before update on public.adjuntos
  for each row execute function app.adjunto_antes();
create trigger tocar before update on public.adjuntos
  for each row execute function app.tocar_fila();

alter table public.adjuntos enable row level security;
alter table public.adjuntos force row level security;
revoke all on public.adjuntos from anon, authenticated;
revoke delete, truncate on public.adjuntos from service_role;
grant select on public.adjuntos to authenticated;
-- Los mismos que leen el archivo (jefe y personal del servicio); el archivo anulado o pendiente
-- lo filtra la RLS de archivos al unir.
create policy adjuntos_leer on public.adjuntos for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));
call auditoria.activar('public.adjuntos', '{version}');

-- ── Ejecución ──────────────────────────────────────────────────────────────────
grant execute on function app.limite_bytes_tipo_archivo(public.tipo_archivo) to authenticated, service_role;
-- app.lab_personalizado_antes y app.adjunto_antes: disparadores, sin grant.
