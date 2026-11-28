-- Personal del servicio: jefe, médicos de base y residentes.
-- De aquí sale la lista de nombres con la que se identifican residentes y médicos.
create type public.tipo_personal as enum ('jefe', 'medico_base', 'residente');
create type public.turno_laboral as enum ('matutino', 'vespertino', 'nocturno', 'jornada_acumulada');

create table public.personal (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  tipo public.tipo_personal not null,
  nombre_completo text not null check (length(trim(nombre_completo)) >= 3),
  matricula text check (matricula ~ '^[0-9]{5,12}$'),
  grado text check (grado in ('R1', 'R2', 'R3', 'R4')),
  turno public.turno_laboral,
  activo boolean not null default true,
  auth_user_id uuid unique references auth.users (id),
  telegram_usuario text,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  -- Solo el jefe tiene cuenta con login; el grado solo aplica a residentes.
  check (auth_user_id is null or tipo = 'jefe'),
  check (grado is null or tipo = 'residente'),
  -- Los médicos de base se identifican por matrícula (Parte XI §11.4).
  check (tipo <> 'medico_base' or matricula is not null)
);

create unique index personal_matricula_unica
  on public.personal (unidad_id, matricula) where matricula is not null;
create index personal_lista on public.personal (servicio_id, activo, tipo, nombre_completo);

create trigger tocar before update on public.personal
  for each row execute function app.tocar_fila();

alter table public.personal enable row level security;
alter table public.personal force row level security;
