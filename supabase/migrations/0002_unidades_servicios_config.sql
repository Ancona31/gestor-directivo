-- Unidades, servicios y configuración versionada del servicio.
create table public.unidades (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (length(trim(nombre)) > 0),
  clues text unique,
  nivel_atencion smallint not null default 2 check (nivel_atencion between 1 and 3),
  zona_horaria text not null default 'America/Merida',
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create table public.servicios (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  nombre text not null check (length(trim(nombre)) > 0),
  clave text not null check (clave ~ '^[a-z0-9-]+$'),
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (unidad_id, clave),
  unique (id, unidad_id)
);

-- Umbrales de la Parte XI §11.3. Son los valores de fábrica; el jefe los edita.
create or replace function app.umbrales_de_fabrica() returns jsonb
language sql immutable as $$
  select jsonb_build_object(
    'hb_minima_cirugia', 10,
    'hb_critica_posquirurgica', 8,
    'tp_maximo_seg', 12,
    'inr_maximo', 1.5,
    'ttpa_maximo_seg', 35,
    'plaquetas_minimas', 100000,
    'edad_valoracion_prequirurgica', 45,
    'regiones_control_hb', jsonb_build_array('femur', 'cadera', 'pelvis', 'columna', 'tibia'),
    'estancia_prolongada_dias', 7,
    'estancia_esperada_default_dias', 7,
    'alerta_listo_alta_dias', 1,
    'alerta_en_evolucion_dias', 3,
    'reloj_cadera_amarillo_h', 24,
    'reloj_cadera_rojo_h', 48,
    'incapacidad_aviso_1_dias', 80,
    'incapacidad_aviso_2_dias', 90,
    'incapacidad_prolongada_dias', 100,
    'suspendida_sin_reprogramar_dias', 7,
    'cirugia_sin_cierre_h', 24,
    'interconsulta_sin_respuesta_dias', 2,
    'turnos_aviso_inactividad_min', 20
  )
$$;

-- Todo umbral de fábrica debe estar presente y ser del mismo tipo.
create or replace function app.umbrales_validos(u jsonb) returns boolean
language sql immutable as $$
  select jsonb_typeof(u) = 'object'
    and not exists (
      select from jsonb_each(app.umbrales_de_fabrica()) f
      where not (u ? f.key) or jsonb_typeof(u -> f.key) <> jsonb_typeof(f.value)
    )
    and not exists (
      select from jsonb_each(u) e
      where jsonb_typeof(e.value) = 'number' and (e.value)::text::numeric < 0
    )
$$;

create table public.configuracion_servicio (
  servicio_id uuid primary key references public.servicios (id),
  unidad_id uuid not null references public.unidades (id),
  umbrales jsonb not null default app.umbrales_de_fabrica() check (app.umbrales_validos(umbrales)),
  quirofano jsonb not null default jsonb_build_object(
    'turnos', jsonb_build_object('matutino', '08:00', 'vespertino', '14:00'),
    'tiempo_muerto_min', 45,
    'cirugias_por_turno_sin_aviso', 2
  ) check (jsonb_typeof(quirofano) = 'object'),
  turnos_atencion jsonb not null default '{}'::jsonb check (jsonb_typeof(turnos_atencion) = 'object'),
  membrete jsonb not null default '{}'::jsonb check (jsonb_typeof(membrete) = 'object'),
  banderas jsonb not null default jsonb_build_object(
    'reloj_metas', true, 'proyecciones', false
  ) check (jsonb_typeof(banderas) = 'object'),
  version integer not null default 1,
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id)
);

-- Copia inmutable de cada versión: explica por qué algo estaba en rojo en una fecha pasada.
create table public.configuracion_historial (
  id uuid primary key default gen_random_uuid(),
  servicio_id uuid not null references public.servicios (id),
  unidad_id uuid not null references public.unidades (id),
  version integer not null,
  contenido jsonb not null,
  vigente_desde timestamptz not null default now(),
  vigente_hasta timestamptz,
  unique (servicio_id, version)
);

create or replace function app.registrar_version_config() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.configuracion_historial
     set vigente_hasta = now()
   where servicio_id = new.servicio_id and vigente_hasta is null;
  insert into public.configuracion_historial (servicio_id, unidad_id, version, contenido)
  values (new.servicio_id, new.unidad_id, new.version,
          to_jsonb(new) - 'version' - 'actualizado_en');
  return null;
end $$;

create or replace function app.impedir_cambios() returns trigger
language plpgsql as $$
begin
  raise exception 'La tabla % es inmutable', tg_table_name using errcode = 'P0001';
end $$;

create trigger tocar before update on public.unidades
  for each row execute function app.tocar_fila();
create trigger tocar before update on public.servicios
  for each row execute function app.tocar_fila();
create trigger tocar before update on public.configuracion_servicio
  for each row execute function app.tocar_fila();
create trigger versionar after insert or update on public.configuracion_servicio
  for each row execute function app.registrar_version_config();
create trigger inmutable before delete on public.configuracion_historial
  for each row execute function app.impedir_cambios();

-- RLS activo; sin políticas todavía = nadie entra. Las políticas llegan con el acceso (0005).
alter table public.unidades enable row level security;
alter table public.servicios enable row level security;
alter table public.configuracion_servicio enable row level security;
alter table public.configuracion_historial enable row level security;
alter table public.unidades force row level security;
alter table public.servicios force row level security;
alter table public.configuracion_servicio force row level security;
alter table public.configuracion_historial force row level security;
