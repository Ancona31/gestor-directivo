-- 1025 · Material de osteosíntesis, etapa 2: proveedores y contratos a mano (tablas).
-- Origen: docs/especificacion/material-de-osteosintesis.md §2, §3 y §10;
-- docs/especificacion/origen/material-de-osteosintesis.md («Partida opcional, sistema exclusivo»:
-- «el mismo sistema no se puede traer entre proveedores»; tanda 2: «del contrato se guardan también
-- cantidades y montos si vienen»; tanda 4: «hasta no tener contratos nuevos, seguimos con lo
-- mismo»); plan técnico docs/propuestas/material-plan-tecnico.md §2. Maqueta aprobada:
-- docs/maquetas/material-configuracion.html («Proveedores y contratos»).
--
-- ═══ Modelo ════════════════════════════════════════════════════════════════════════════════════
-- · public.empresas_proveedoras: la empresa que trae material (nombre único por servicio, sin
--   acentos, mayúsculas ni signos; contacto, teléfono y correo opcionales). Sus personas entran
--   por Acceso (public.proveedores_miembros.referencia_externa = el id de esta tabla, SIN llave:
--   esa tabla es de Acceso y aquí no se toca).
-- · public.contratos_material: de una empresa: número (único por servicio), año, vigencia desde y
--   hasta (las dos incluidas), partida OPCIONAL y montos mínimo y máximo si se conocen.
-- · public.contrato_extensiones: cada extensión anotada (desde, dinero autorizado sin IVA, nota).
--   Anotarla no cambia la vigencia: un contrato vencido sigue solo «en extensión» mientras su
--   empresa no tenga contrato nuevo (lo calcula app.contratos_de_claves_en, 1026). Anularla =
--   activo false.
-- · public.contrato_grupos: la agrupación con que viene el contrato («Grupo 3 · Placas y tornillos
--   para pequeños fragmentos»); dato del contrato, el médico no lo ve. Nombre único dentro del
--   contrato.
-- · public.contrato_claves: una clave del catálogo nacional dentro de un contrato y de uno de sus
--   grupos: precio unitario sin IVA (nulo = todavía sin precio; $1.00 es válido) y, si vienen,
--   cantidad máxima, marca, fabricante y registro sanitario. Una clave, una vez por contrato.
-- · pasa_en (grupo y clave): desde ese día lo trae otro proveedor («Pasarlo a este proveedor»; el
--   cambio cuenta desde el inicio del contrato nuevo). Lo que pasa desde el primer día del
--   contrato queda activo = false.
-- · vigente_desde / vigente_hasta (grupo y clave; hasta EXCLUSIVO): el periodo nominal en que la
--   fila vale = [inicio del contrato, mínimo de (fin del contrato + 1, pasa_en del grupo, pasa_en
--   de la clave)). Los escribe solo app.recalcular_vigencias_contrato (1026) tras cada cambio.
--
-- ═══ Exclusividad (una clave y un grupo, un proveedor a la vez) ═══════════════════════════════
-- · Restricciones de exclusión: dos filas activas de contrato_claves con la misma clave, o de
--   contrato_grupos con el mismo nombre, no pueden traslaparse en su periodo dentro del servicio
--   (aunque sean de la misma empresa: así el precio de una clave en una fecha es uno solo). Las
--   funciones lo revisan antes con mensaje claro; la restricción es el respaldo.
-- · Se revisa con el periodo NOMINAL. La extensión no ocupa: un contrato en extensión cede cada
--   clave al primer contrato que la traiga después (1026).
--
-- ═══ Quién lee ═════════════════════════════════════════════════════════════════════════════════
-- · Solo la jefatura (ámbito 'jefe': jefe titular o suplente vigente) de su servicio y unidad: hay
--   precios, y los precios se filtran en la base. Médicos, residentes, quirófano, proveedor,
--   colegiada, kiosko y pantalla: cero filas. Sin insert, update ni delete directos para nadie:
--   todo por las funciones de 1026.
--
-- Varias unidades: las cinco tablas con unidad_id y servicio_id obligatorios, llave compuesta a
-- servicios, a su padre (id, servicio_id) y a personal; únicos y exclusiones con servicio_id; RLS
-- activo y forzado por app.servicio_id() y app.unidad_id(); auditadas.

-- ── 0. Pieza compartida ──────────────────────────────────────────────────────────────────────────
-- Nombre para comparar (un nombre, una cosa). Es la MISMA definición de 1030 (que corre después en
-- el orden de archivos): se repite aquí porque estas tablas la usan en columnas generadas.
create or replace function app.nombre_material_comparable(t text) returns text
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select btrim(regexp_replace(
           lower(app.sin_acentos(regexp_replace(coalesce(t, ''), '(\d)\s*[.,]\s*(\d)', '\1p\2', 'g'))),
           '[^a-z0-9]+', ' ', 'g'))
$$;
revoke all on function app.nombre_material_comparable(text) from public, anon;
grant execute on function app.nombre_material_comparable(text) to authenticated, service_role;

-- ── 1. Empresas proveedoras ──────────────────────────────────────────────────────────────────────
create table public.empresas_proveedoras (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  nombre text not null check (length(nombre) between 2 and 120 and nombre = btrim(nombre)),
  nombre_comparable text generated always as (app.nombre_material_comparable(nombre)) stored,
  contacto text check (contacto is null or (length(contacto) between 1 and 120 and contacto = btrim(contacto))),
  telefono text check (telefono is null or (length(telefono) between 1 and 40 and telefono = btrim(telefono))),
  correo text check (correo is null or (length(correo) between 3 and 120 and correo = btrim(correo))),
  activo boolean not null default true,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  creado_por uuid not null,
  actualizado_por uuid not null,
  check (nombre_comparable <> ''),
  constraint empresas_proveedoras_id_servicio unique (id, servicio_id),
  constraint empresas_proveedoras_nombre unique (servicio_id, nombre_comparable),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (creado_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (actualizado_por, servicio_id) references public.personal (id, servicio_id)
);
comment on table public.empresas_proveedoras is
  'Material (1025): empresa que trae material de osteosíntesis, por servicio. Sus personas entran por Acceso (proveedores_miembros.referencia_externa = id, sin llave).';

-- ── 2. Contratos ─────────────────────────────────────────────────────────────────────────────────
create table public.contratos_material (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  empresa_id uuid not null,
  numero text not null check (length(numero) between 1 and 60 and numero = btrim(numero)),
  numero_comparable text generated always as (app.nombre_material_comparable(numero)) stored,
  anio smallint not null check (anio between 2000 and 2100),
  vigente_desde date not null,
  vigente_hasta date not null,
  partida text check (partida is null or (length(partida) between 1 and 120 and partida = btrim(partida))),
  monto_minimo numeric(14, 2) check (monto_minimo is null or monto_minimo >= 0),
  monto_maximo numeric(14, 2) check (monto_maximo is null or monto_maximo >= 0),
  activo boolean not null default true,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  creado_por uuid not null,
  actualizado_por uuid not null,
  check (numero_comparable <> ''),
  check (vigente_desde <= vigente_hasta),
  check (monto_minimo is null or monto_maximo is null or monto_minimo <= monto_maximo),
  constraint contratos_material_id_servicio unique (id, servicio_id),
  constraint contratos_material_numero unique (servicio_id, numero_comparable),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (empresa_id, servicio_id) references public.empresas_proveedoras (id, servicio_id),
  foreign key (creado_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (actualizado_por, servicio_id) references public.personal (id, servicio_id)
);
comment on table public.contratos_material is
  'Material (1025): contrato de una empresa: número, año, vigencia (incluida), partida opcional y montos si se conocen.';
create index contratos_material_empresa on public.contratos_material (servicio_id, empresa_id, vigente_desde);

-- ── 3. Extensiones ───────────────────────────────────────────────────────────────────────────────
create table public.contrato_extensiones (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  contrato_id uuid not null,
  desde date not null,
  monto numeric(14, 2) check (monto is null or monto > 0),
  nota text check (nota is null or (length(nota) between 1 and 200 and nota = btrim(nota))),
  activo boolean not null default true,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  creado_por uuid not null,
  actualizado_por uuid not null,
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (contrato_id, servicio_id) references public.contratos_material (id, servicio_id),
  foreign key (creado_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (actualizado_por, servicio_id) references public.personal (id, servicio_id)
);
comment on table public.contrato_extensiones is
  'Material (1025): extensión anotada de un contrato (desde, dinero autorizado sin IVA, nota). No cambia la vigencia; anular = activo false.';
create index contrato_extensiones_contrato on public.contrato_extensiones (servicio_id, contrato_id, desde);

-- ── 4. Grupos del contrato ───────────────────────────────────────────────────────────────────────
create table public.contrato_grupos (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  contrato_id uuid not null,
  nombre text not null check (length(nombre) between 2 and 120 and nombre = btrim(nombre)),
  nombre_comparable text generated always as (app.nombre_material_comparable(nombre)) stored,
  orden smallint not null check (orden >= 0),
  pasa_en date,
  vigente_desde date not null,
  vigente_hasta date not null,
  activo boolean not null default true,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  creado_por uuid not null,
  actualizado_por uuid not null,
  check (nombre_comparable <> ''),
  check (vigente_desde <= vigente_hasta),
  constraint contrato_grupos_id_servicio unique (id, servicio_id),
  constraint contrato_grupos_id_contrato unique (id, contrato_id, servicio_id),
  constraint contrato_grupos_nombre unique (servicio_id, contrato_id, nombre_comparable),
  -- Un grupo, un proveedor a la vez (por nombre, dentro del servicio).
  constraint contrato_grupos_un_proveedor exclude using gist (
    servicio_id with =, nombre_comparable with =,
    daterange(vigente_desde, vigente_hasta, '[)') with &&) where (activo),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (contrato_id, servicio_id) references public.contratos_material (id, servicio_id),
  foreign key (creado_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (actualizado_por, servicio_id) references public.personal (id, servicio_id)
);
comment on table public.contrato_grupos is
  'Material (1025): grupo con que viene el contrato. pasa_en = desde ese día lo trae otro proveedor; vigente_desde/hasta (hasta exclusivo) los escribe app.recalcular_vigencias_contrato.';
create index contrato_grupos_contrato on public.contrato_grupos (servicio_id, contrato_id, orden);

-- ── 5. Claves contratadas ────────────────────────────────────────────────────────────────────────
create table public.contrato_claves (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  contrato_id uuid not null,
  grupo_id uuid not null,
  clave text not null references public.claves_material_nacional (clave),
  precio_unitario numeric(14, 2) check (precio_unitario is null or precio_unitario >= 0),
  cantidad_maxima integer check (cantidad_maxima is null or cantidad_maxima >= 0),
  marca text check (marca is null or (length(marca) between 1 and 120 and marca = btrim(marca))),
  fabricante text check (fabricante is null or (length(fabricante) between 1 and 120 and fabricante = btrim(fabricante))),
  registro_sanitario text check (registro_sanitario is null or (length(registro_sanitario) between 1 and 60 and registro_sanitario = btrim(registro_sanitario))),
  orden smallint not null check (orden >= 0),
  pasa_en date,
  vigente_desde date not null,
  vigente_hasta date not null,
  activo boolean not null default true,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  creado_por uuid not null,
  actualizado_por uuid not null,
  check (vigente_desde <= vigente_hasta),
  constraint contrato_claves_id_servicio unique (id, servicio_id),
  constraint contrato_claves_clave unique (servicio_id, contrato_id, clave),
  -- Una clave, un proveedor a la vez (dentro del servicio).
  constraint contrato_claves_un_proveedor exclude using gist (
    servicio_id with =, clave with =,
    daterange(vigente_desde, vigente_hasta, '[)') with &&) where (activo),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (contrato_id, servicio_id) references public.contratos_material (id, servicio_id),
  -- El grupo es del MISMO contrato.
  foreign key (grupo_id, contrato_id, servicio_id) references public.contrato_grupos (id, contrato_id, servicio_id),
  foreign key (creado_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (actualizado_por, servicio_id) references public.personal (id, servicio_id)
);
comment on table public.contrato_claves is
  'Material (1025): clave del catálogo nacional dentro de un contrato y uno de sus grupos, con precio unitario sin IVA (nulo = sin precio todavía). Una clave, un proveedor a la vez (exclusión por periodo).';
create index contrato_claves_grupo on public.contrato_claves (servicio_id, grupo_id, orden);
create index contrato_claves_por_clave on public.contrato_claves (servicio_id, clave, vigente_desde);

-- ── 6. Disparadores, seguridad y auditoría ───────────────────────────────────────────────────────
create trigger tocar before update on public.empresas_proveedoras
  for each row execute function app.tocar_fila();
create trigger tocar before update on public.contratos_material
  for each row execute function app.tocar_fila();
create trigger tocar before update on public.contrato_extensiones
  for each row execute function app.tocar_fila();
create trigger tocar before update on public.contrato_grupos
  for each row execute function app.tocar_fila();
create trigger tocar before update on public.contrato_claves
  for each row execute function app.tocar_fila();

alter table public.empresas_proveedoras enable row level security;
alter table public.empresas_proveedoras force row level security;
alter table public.contratos_material enable row level security;
alter table public.contratos_material force row level security;
alter table public.contrato_extensiones enable row level security;
alter table public.contrato_extensiones force row level security;
alter table public.contrato_grupos enable row level security;
alter table public.contrato_grupos force row level security;
alter table public.contrato_claves enable row level security;
alter table public.contrato_claves force row level security;
revoke all on public.empresas_proveedoras from public, anon, authenticated, service_role;
revoke all on public.contratos_material from public, anon, authenticated, service_role;
revoke all on public.contrato_extensiones from public, anon, authenticated, service_role;
revoke all on public.contrato_grupos from public, anon, authenticated, service_role;
revoke all on public.contrato_claves from public, anon, authenticated, service_role;
grant select on public.empresas_proveedoras to authenticated;
grant select on public.contratos_material to authenticated;
grant select on public.contrato_extensiones to authenticated;
grant select on public.contrato_grupos to authenticated;
grant select on public.contrato_claves to authenticated;

-- Solo la jefatura de su servicio y unidad (hay precios).
create policy empresas_proveedoras_leer on public.empresas_proveedoras for select to authenticated
  using (servicio_id = (select app.servicio_id()) and unidad_id = (select app.unidad_id())
         and (select app.ambito()) = 'jefe');
create policy contratos_material_leer on public.contratos_material for select to authenticated
  using (servicio_id = (select app.servicio_id()) and unidad_id = (select app.unidad_id())
         and (select app.ambito()) = 'jefe');
create policy contrato_extensiones_leer on public.contrato_extensiones for select to authenticated
  using (servicio_id = (select app.servicio_id()) and unidad_id = (select app.unidad_id())
         and (select app.ambito()) = 'jefe');
create policy contrato_grupos_leer on public.contrato_grupos for select to authenticated
  using (servicio_id = (select app.servicio_id()) and unidad_id = (select app.unidad_id())
         and (select app.ambito()) = 'jefe');
create policy contrato_claves_leer on public.contrato_claves for select to authenticated
  using (servicio_id = (select app.servicio_id()) and unidad_id = (select app.unidad_id())
         and (select app.ambito()) = 'jefe');

call auditoria.activar('public.empresas_proveedoras', '{version}');
call auditoria.activar('public.contratos_material', '{version}');
call auditoria.activar('public.contrato_extensiones', '{version}');
call auditoria.activar('public.contrato_grupos', '{version}');
call auditoria.activar('public.contrato_claves', '{version}');
