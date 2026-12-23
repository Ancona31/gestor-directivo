-- 1271 · Material de osteosíntesis, etapa de sistemas: tablas de juegos completos y sistemas.
-- Origen: docs/especificacion/material-de-osteosintesis.md §2, §6, §7 y §10;
-- docs/especificacion/origen/material-de-osteosintesis.md («Crítica a la segunda maqueta»: «la
-- plantilla no tiene por qué mandar sobre el médico»; «Respuestas clínicas y uso sin contrato»: los
-- sugeridos «van a quedar… para que se puedan usar como si fueran los sistemas directamente, aunque
-- no tengamos contrato»; los desechables de artroscopia «como extras o agregados»); plan técnico
-- docs/propuestas/material-plan-tecnico.md §5. Maqueta aprobada:
-- docs/maquetas/material-configuracion.html («Sistemas de osteosíntesis»).
--
-- ═══ Modelo ════════════════════════════════════════════════════════════════════════════════════
-- · public.juegos_material: un juego completo de tornillería con nombre («Tornillería 3.5
--   completa»), definido una vez por servicio. Nombre único por servicio sin acentos, mayúsculas
--   ni signos (nombre_comparable, app.nombre_material_comparable). activo queda para retirarlo sin borrar (hoy siempre activo).
-- · public.juego_claves: las claves del juego (catálogo nacional), en orden. Quitar una la marca
--   activa = false (nunca se borra); volver a ponerla la reactiva. Único (juego_id, clave).
-- · public.sistemas_material: lo que el médico escoge al pedir («DHS», «Diáfisis de radio»):
--   nombre corto (hasta 40 letras, único por servicio como el juego), región, para qué se usa,
--   origen (sugerido de fábrica o propio de la jefatura), por_revisar (propuesta de fábrica que
--   la jefatura no ha revisado; se apaga al guardarlo), activo (desactivar en vez de borrar) y
--   cie9_prefijos: prefijos de procedimientos CIE-9 («79.3», «81.5») para que Quirófano lo sugiera
--   según la operación, SIN llave a ningún catálogo (el de procedimientos es de Quirófano).
-- · public.sistema_renglones: cada renglón es una PIEZA (una clave) o un JUEGO; «viene puesta»
--   (opcional = false: al elegir el sistema entra de golpe) u opcional (queda a un toque, como los
--   desechables de artroscopia o las otras placas del DHS); orden y nota. Sin cantidades ni
--   proveedor: eso lo dice quien pide. medida: SOLO cuando la medida define la pieza («2.0 mm» del
--   clavo Kirschner; Ángel, 22-dic, cerclaje obenque); nula en lo demás. La misma clave puede ir
--   varias veces con distinta medida; lo que no se repite es clave Y medida (medida_comparable: «2
--   mm» = «2.0 mm»; vacía = sin medida). Quitar un renglón lo marca activo = false; volver a ponerlo
--   lo reactiva.
-- · de_fabrica: el nombre de fábrica con que se sembró (nulo en lo propio). Es la llave de la
--   siembra (app.sembrar_sistemas_material, 1272): no cambia aunque la jefatura renombre, así que
--   volver a sembrar nunca duplica ni pisa lo que la jefatura cambió.
-- · creado_por / actualizado_por: nulos en lo sembrado de fábrica (no lo escribió nadie).
--
-- ═══ Quién lee ═════════════════════════════════════════════════════════════════════════════════
-- · Sesión con servicio y unidad y ámbito jefe, personal o quirófano (médicos de base y residentes
--   piden con estos sistemas). Los inactivos, solo la jefatura (también en las políticas). Nunca el
--   proveedor ni la colegiada (sin servicio en su sesión), el kiosko ni la pantalla. Sin insert,
--   update ni delete directos para nadie: todo por las funciones de 1273.
--
-- Varias unidades: las cuatro tablas con unidad_id y servicio_id obligatorios, llave compuesta a
-- servicios, a su padre (id, servicio_id) y a personal; únicos con servicio_id; RLS activo y
-- forzado por app.servicio_id() y app.unidad_id(); auditadas.

-- ── 0. Piezas internas ──────────────────────────────────────────────────────────────────────────
-- Nombre para comparar (un nombre, una cosa): sin acentos, mayúsculas ni signos, «3,5» = «3.5».
-- A diferencia de app.texto_material no quita palabras: «con estabilizador» ≠ «sin estabilizador».
create or replace function app.nombre_material_comparable(t text) returns text
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select btrim(regexp_replace(
           lower(app.sin_acentos(regexp_replace(coalesce(t, ''), '(\d)\s*[.,]\s*(\d)', '\1p\2', 'g'))),
           '[^a-z0-9]+', ' ', 'g'))
$$;

-- Prefijos CIE-9 ────────────────────────────────────────────────────────────────────────────
-- Cada elemento «NN», «NN.N» o «NN.NN», sin repetidos, hasta 20. Va en un CHECK (guarda 13: la
-- ejecutan quien inserta o actualiza).
create or replace function app.prefijos_cie9_validos(p text[]) returns boolean
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select p is not null and cardinality(p) <= 20
     and coalesce((select bool_and(x is not null and x ~ '^\d{2}(\.\d{1,2})?$')
                          and count(distinct x) = count(*)
                     from unnest(p) x), true)
$$;

-- Medida para comparar ─────────────────────────────────────────────────────────────────────
-- «2.0 mm», «2 mm», «2,0» y «2.0MM» son la misma: sin espacios ni acentos, coma = punto, sin ceros
-- de sobra y sin «mm» al final. Nula → ''.
create or replace function app.medida_material_comparable(t text) returns text
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select regexp_replace(regexp_replace(regexp_replace(
           replace(regexp_replace(lower(app.sin_acentos(coalesce(t, ''))), '\s+', '', 'g'), ',', '.'),
           '(\.\d*?)0+(?!\d)', '\1', 'g'),
           '\.(?!\d)', '', 'g'),
           '(\d)mm$', '\1')
$$;

-- ── 1. Juegos completos ──────────────────────────────────────────────────────────────────────────
create table public.juegos_material (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  nombre text not null check (length(nombre) between 2 and 60 and nombre = btrim(nombre)),
  nombre_comparable text generated always as (app.nombre_material_comparable(nombre)) stored,
  de_fabrica text,
  activo boolean not null default true,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  creado_por uuid,
  actualizado_por uuid,
  check (nombre_comparable <> ''),
  constraint juegos_material_id_servicio unique (id, servicio_id),
  constraint juegos_material_nombre unique (servicio_id, nombre_comparable),
  constraint juegos_material_fabrica unique (servicio_id, de_fabrica),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (creado_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (actualizado_por, servicio_id) references public.personal (id, servicio_id)
);
comment on table public.juegos_material is
  'Material (1271): juego completo de tornillería con nombre («Tornillería 3.5 completa»), por servicio. de_fabrica = nombre con que se sembró (nulo si es propio).';

create table public.juego_claves (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  juego_id uuid not null,
  clave text not null references public.claves_material_nacional (clave),
  orden smallint not null check (orden >= 0),
  activo boolean not null default true,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  creado_por uuid,
  actualizado_por uuid,
  constraint juego_claves_juego_clave unique (juego_id, clave),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (juego_id, servicio_id) references public.juegos_material (id, servicio_id),
  foreign key (creado_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (actualizado_por, servicio_id) references public.personal (id, servicio_id)
);
comment on table public.juego_claves is
  'Material (1271): claves de un juego completo. Quitar = activo false (nunca se borra).';
create index juego_claves_servicio on public.juego_claves (servicio_id, juego_id, orden);

-- ── 2. Sistemas de osteosíntesis ─────────────────────────────────────────────────────────────────
create table public.sistemas_material (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  nombre text not null check (length(nombre) between 2 and 40 and nombre = btrim(nombre)),
  nombre_comparable text generated always as (app.nombre_material_comparable(nombre)) stored,
  region text not null check (length(region) between 2 and 40 and region = btrim(region)),
  para text check (para is null or (length(para) between 2 and 120 and para = btrim(para))),
  origen text not null check (origen in ('sugerido', 'propio')),
  de_fabrica text,
  por_revisar boolean not null default false,
  activo boolean not null default true,
  cie9_prefijos text[] not null default '{}' check (app.prefijos_cie9_validos(cie9_prefijos)),
  texto_busqueda text generated always as (
    app.texto_material(nombre || ' ' || region || ' ' || coalesce(para, ''))) stored,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  creado_por uuid,
  actualizado_por uuid,
  check (nombre_comparable <> ''),
  check ((origen = 'sugerido') = (de_fabrica is not null)),
  check (origen = 'propio' or creado_por is null),
  check (origen = 'sugerido' or creado_por is not null),
  constraint sistemas_material_id_servicio unique (id, servicio_id),
  constraint sistemas_material_nombre unique (servicio_id, nombre_comparable),
  constraint sistemas_material_fabrica unique (servicio_id, de_fabrica),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (creado_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (actualizado_por, servicio_id) references public.personal (id, servicio_id)
);
comment on table public.sistemas_material is
  'Material (1271): sistema de osteosíntesis que el médico escoge al pedir. Sin cantidades ni proveedor. Sugerido (de fábrica, de_fabrica = su nombre de siembra) o propio; desactivar en vez de borrar.';
create index sistemas_material_region on public.sistemas_material (servicio_id, region, nombre);

create table public.sistema_renglones (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  sistema_id uuid not null,
  tipo text not null check (tipo in ('pieza', 'juego')),
  clave text references public.claves_material_nacional (clave),
  juego_id uuid,
  medida text check (medida is null or (length(medida) between 1 and 20 and medida = btrim(medida))),
  medida_comparable text generated always as (app.medida_material_comparable(medida)) stored,
  opcional boolean not null default false,
  orden smallint not null check (orden >= 0),
  nota text check (nota is null or (length(nota) between 1 and 300 and nota = btrim(nota))),
  activo boolean not null default true,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  creado_por uuid,
  actualizado_por uuid,
  check (case tipo when 'pieza' then clave is not null and juego_id is null
                   else juego_id is not null and clave is null end),
  check (medida is null or (tipo = 'pieza' and app.medida_material_comparable(medida) <> '')),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (sistema_id, servicio_id) references public.sistemas_material (id, servicio_id),
  foreign key (juego_id, servicio_id) references public.juegos_material (id, servicio_id),
  foreign key (creado_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (actualizado_por, servicio_id) references public.personal (id, servicio_id)
);
comment on table public.sistema_renglones is
  'Material (1271): renglón de un sistema: una pieza (clave, con medida fija solo si la medida la define) o un juego completo; viene puesto u opcional. Quitar = activo false (nunca se borra).';
create unique index sistema_renglones_pieza on public.sistema_renglones (sistema_id, clave, medida_comparable)
  where clave is not null;
create unique index sistema_renglones_juego on public.sistema_renglones (sistema_id, juego_id)
  where juego_id is not null;
create index sistema_renglones_servicio on public.sistema_renglones (servicio_id, sistema_id, orden);

-- ── 3. Disparadores, seguridad y auditoría ───────────────────────────────────────────────────────
create trigger tocar before update on public.juegos_material
  for each row execute function app.tocar_fila();
create trigger tocar before update on public.juego_claves
  for each row execute function app.tocar_fila();
create trigger tocar before update on public.sistemas_material
  for each row execute function app.tocar_fila();
create trigger tocar before update on public.sistema_renglones
  for each row execute function app.tocar_fila();

alter table public.juegos_material enable row level security;
alter table public.juegos_material force row level security;
alter table public.juego_claves enable row level security;
alter table public.juego_claves force row level security;
alter table public.sistemas_material enable row level security;
alter table public.sistemas_material force row level security;
alter table public.sistema_renglones enable row level security;
alter table public.sistema_renglones force row level security;
revoke all on public.juegos_material from public, anon, authenticated, service_role;
revoke all on public.juego_claves from public, anon, authenticated, service_role;
revoke all on public.sistemas_material from public, anon, authenticated, service_role;
revoke all on public.sistema_renglones from public, anon, authenticated, service_role;
grant select on public.juegos_material to authenticated;
grant select on public.juego_claves to authenticated;
grant select on public.sistemas_material to authenticated;
grant select on public.sistema_renglones to authenticated;

-- Lo inactivo (sistemas, juegos y lo quitado de ellos) solo lo ve la jefatura.
create policy juegos_material_leer on public.juegos_material for select to authenticated
  using (servicio_id = (select app.servicio_id()) and unidad_id = (select app.unidad_id())
         and ((select app.ambito()) = 'jefe'
              or (activo and (select app.ambito()) in ('personal', 'quirofano'))));
create policy juego_claves_leer on public.juego_claves for select to authenticated
  using (servicio_id = (select app.servicio_id()) and unidad_id = (select app.unidad_id())
         and ((select app.ambito()) = 'jefe'
              or (activo and (select app.ambito()) in ('personal', 'quirofano'))));
create policy sistemas_material_leer on public.sistemas_material for select to authenticated
  using (servicio_id = (select app.servicio_id()) and unidad_id = (select app.unidad_id())
         and ((select app.ambito()) = 'jefe'
              or (activo and (select app.ambito()) in ('personal', 'quirofano'))));
create policy sistema_renglones_leer on public.sistema_renglones for select to authenticated
  using (servicio_id = (select app.servicio_id()) and unidad_id = (select app.unidad_id())
         and ((select app.ambito()) = 'jefe'
              or (activo and (select app.ambito()) in ('personal', 'quirofano'))));

call auditoria.activar('public.juegos_material', '{version}');
call auditoria.activar('public.juego_claves', '{version}');
call auditoria.activar('public.sistemas_material', '{version}');
call auditoria.activar('public.sistema_renglones', '{version}');

-- ── 4. Permisos ──────────────────────────────────────────────────────────────────────────────────
revoke all on function app.nombre_material_comparable(text) from public, anon;
grant execute on function app.nombre_material_comparable(text) to authenticated, service_role;
revoke all on function app.prefijos_cie9_validos(text[]) from public, anon;
grant execute on function app.prefijos_cie9_validos(text[]) to authenticated, service_role;
revoke all on function app.medida_material_comparable(text) from public, anon;
grant execute on function app.medida_material_comparable(text) to authenticated, service_role;
