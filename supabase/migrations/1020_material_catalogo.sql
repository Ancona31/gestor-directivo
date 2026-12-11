-- 1020 · Material de osteosíntesis, etapa 1: tablas del catálogo de claves.
-- Origen: docs/especificacion/material-de-osteosintesis.md §1, §2, §5 y §10;
-- docs/especificacion/origen/material-de-osteosintesis.md («Catálogo nacional y crítica a la
-- primera maqueta»: «primeramente tenemos que dar de alta todo el catálogo del material en base a
-- los estándares nacionales»); plan técnico docs/propuestas/material-plan-tecnico.md §3. Maqueta
-- aprobada: docs/maquetas/material-configuracion.html («Catálogo de claves»).
--
-- ═══ Modelo ════════════════════════════════════════════════════════════════════════════════════
-- · public.claves_material_nacional: el catálogo nacional del IMSS (osteosíntesis y endoprótesis),
--   solo trauma, ortopedia y columna: 548 claves que carga la migración 1021 (generada por
--   scripts/material/generar-catalogo.mjs). GLOBAL y de solo lectura, con el mismo criterio que
--   cat_diagnosticos: las claves son las mismas en todo el país y no llevan datos de pacientes. Trae
--   la descripción oficial y la propuesta «de fábrica» del nombre corto y de los otros nombres con
--   que se busca (para revisión del jefe; por_revisar marca las dudosas). Una clave que el IMSS
--   excluye se marca con excluida_en; nunca se borra. categoria agrupa las secciones del cuadro
--   básico como la maqueta (14 categorías).
-- · public.claves_material: la capa de CADA servicio, solo para las claves que su jefatura tocó:
--   nombre corto propio y otros nombres propios (nulos = los de fábrica) y oculta. Una por servicio
--   y clave. La escribe solo la jefatura, por app.fn_editar_clave_material (1022).
-- · public.claves_equivalentes: dos claves que la jefatura del servicio declaró «son la misma
--   pieza» (veredicto 'misma') o, al quitarla, «son distintas» ('distinta'). Par ordenado
--   (clave_a < clave_b), uno por servicio y par; nunca se borra: se cambia el veredicto.
-- · Columnas de búsqueda (texto_*): el texto normalizado con app.texto_material (minúsculas, sin
--   acentos, «4.5» como una sola palabra «4p5»), calculado una vez al escribir para que la búsqueda
--   no repita unaccent sobre 548 descripciones en cada tecla.
-- · Sin precios: llegan con los contratos (etapa 2) y nunca a médicos, residentes ni proveedores.
--
-- ═══ Quién lee ═════════════════════════════════════════════════════════════════════════════════
-- · Sesión con servicio y unidad y ámbito jefe, personal o quirófano (médicos de base y residentes
--   buscan y piden). NUNCA el proveedor ni la colegiada (app.servicio_id() es nulo en su sesión) ni
--   el kiosko o la pantalla. Sin insert, update ni delete directos para nadie: todo por funciones.
--
-- Varias unidades: claves_material y claves_equivalentes con unidad_id y servicio_id obligatorios,
-- llave compuesta a servicios y a personal, únicos con servicio_id y RLS forzado por
-- app.servicio_id() y app.unidad_id(). La tabla nacional es global (exenta con motivo en las guardas
-- 8, 17 y 18 de 999_guardas_globales.sql) y su política exige una sesión con servicio y unidad.

-- ── 0. Texto de búsqueda ─────────────────────────────────────────────────────────────────────────
-- Como app.normalizar_busqueda, pero «4.5», «4,5» y «2.0» quedan como una sola palabra («4p5»),
-- para que «cortical 4.5» no encuentre el 4.0 ni un 5 suelto. Se aplica igual al catálogo y a lo
-- que teclea el usuario. Con `mas`, también esas frases (array_to_string es STABLE en general; con
-- text[] el resultado no cambia, como en app.texto_de_busqueda).
create or replace function app.texto_material(t text, mas text[] default '{}') returns text
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select app.normalizar_busqueda(regexp_replace(
           coalesce(t, '') || ' ' || coalesce(array_to_string(mas, ' '), ''),
           '(\d)\s*[.,]\s*(\d)', '\1p\2', 'g'))
$$;

-- ── 1. Catálogo nacional (global) ────────────────────────────────────────────────────────────────
create table public.claves_material_nacional (
  clave text primary key check (clave ~ '^\d{3}\.\d{3}\.\d{4}$'),
  seccion text not null check (length(btrim(seccion)) > 0),
  categoria text not null check (categoria in (
    'Placas', 'Tornillos y rondanas', 'Clavos intramedulares', 'Agujas, alambres y cable',
    'Fijadores externos', 'Columna', 'Prótesis de cadera', 'Prótesis de rodilla',
    'Prótesis de hombro, codo y pie', 'Prótesis tumoral', 'Cirugía de pie', 'Artroscopia',
    'Injerto y cemento', 'Brocas, fresas y guías')),
  subgrupo text,
  descripcion text not null check (length(btrim(descripcion)) > 0),
  descripcion_completa text not null check (length(btrim(descripcion_completa)) > 0),
  unidad_medida text,
  -- Página del PDF del cuadro básico (no el folio impreso).
  pagina smallint not null check (pagina > 0),
  nombre_corto text not null check (length(btrim(nombre_corto)) between 1 and 80),
  otros_nombres text[] not null default '{}',
  region text,
  tipo text,
  tornilleria text,
  por_revisar boolean not null default false,
  nota_extraccion text,
  nota_nombre text,
  edicion date not null,
  excluida_en date,
  texto_nombre text generated always as (app.texto_material(nombre_corto)) stored,
  texto_otros text generated always as (app.texto_material(null, otros_nombres)) stored,
  texto_descripcion text generated always as (app.texto_material(descripcion_completa)) stored,
  texto_seccion text generated always as (app.texto_material(categoria || ' ' || seccion)) stored,
  clave_digitos text generated always as (replace(clave, '.', '')) stored,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
comment on table public.claves_material_nacional is
  'Catálogo nacional de claves de osteosíntesis y endoprótesis (IMSS, solo trauma, ortopedia y columna; 1020–1021). Global, solo lectura, cargado por migración; sin datos de pacientes.';
create index claves_material_nacional_categoria on public.claves_material_nacional (categoria, nombre_corto);

create trigger tocar before update on public.claves_material_nacional
  for each row execute function app.tocar_fila();

alter table public.claves_material_nacional enable row level security;
alter table public.claves_material_nacional force row level security;
revoke all on public.claves_material_nacional from public, anon, authenticated, service_role;
grant select on public.claves_material_nacional to authenticated;
create policy claves_material_nacional_leer on public.claves_material_nacional for select to authenticated
  using ((select app.servicio_id()) is not null and (select app.unidad_id()) is not null
         and (select app.ambito()) in ('jefe', 'personal', 'quirofano'));

-- ── 2. Capa del servicio ─────────────────────────────────────────────────────────────────────────
create table public.claves_material (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  clave text not null references public.claves_material_nacional (clave),
  -- Nulo = el de fábrica (claves_material_nacional.nombre_corto).
  nombre_corto text check (nombre_corto is null or length(nombre_corto) between 2 and 80),
  -- Nulo = los de fábrica; '{}' = ninguno.
  otros_nombres text[] check (otros_nombres is null or cardinality(otros_nombres) <= 20),
  oculta boolean not null default false,
  -- Nulos cuando el servicio no puso los suyos (la búsqueda toma entonces los de fábrica).
  texto_nombre text generated always as (
    case when nombre_corto is not null then app.texto_material(nombre_corto) end) stored,
  texto_otros text generated always as (
    case when otros_nombres is not null then app.texto_material(null, otros_nombres) end) stored,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  creado_por uuid not null,
  actualizado_por uuid not null,
  constraint claves_material_servicio_clave unique (servicio_id, clave),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (creado_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (actualizado_por, servicio_id) references public.personal (id, servicio_id)
);
comment on table public.claves_material is
  'Material (1020): nombre corto y otros nombres propios del servicio para una clave del catálogo nacional (nulos = los de fábrica). Solo las claves que la jefatura tocó.';

create trigger tocar before update on public.claves_material
  for each row execute function app.tocar_fila();

alter table public.claves_material enable row level security;
alter table public.claves_material force row level security;
revoke all on public.claves_material from public, anon, authenticated, service_role;
grant select on public.claves_material to authenticated;
create policy claves_material_leer on public.claves_material for select to authenticated
  using (servicio_id = (select app.servicio_id()) and unidad_id = (select app.unidad_id())
         and (select app.ambito()) in ('jefe', 'personal', 'quirofano'));
call auditoria.activar('public.claves_material', '{version}');

-- ── 3. Equivalencias ─────────────────────────────────────────────────────────────────────────────
create table public.claves_equivalentes (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  clave_a text not null references public.claves_material_nacional (clave),
  clave_b text not null references public.claves_material_nacional (clave),
  veredicto text not null check (veredicto in ('misma', 'distinta')),
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  creado_por uuid not null,
  actualizado_por uuid not null,
  check (clave_a < clave_b),
  constraint claves_equivalentes_par unique (servicio_id, clave_a, clave_b),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (creado_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (actualizado_por, servicio_id) references public.personal (id, servicio_id)
);
comment on table public.claves_equivalentes is
  'Material (1020): dos claves que la jefatura del servicio declaró la misma pieza (misma) o distintas (distinta). Par ordenado; nunca se borra.';
create index claves_equivalentes_b on public.claves_equivalentes (servicio_id, clave_b);

create trigger tocar before update on public.claves_equivalentes
  for each row execute function app.tocar_fila();

alter table public.claves_equivalentes enable row level security;
alter table public.claves_equivalentes force row level security;
revoke all on public.claves_equivalentes from public, anon, authenticated, service_role;
grant select on public.claves_equivalentes to authenticated;
create policy claves_equivalentes_leer on public.claves_equivalentes for select to authenticated
  using (servicio_id = (select app.servicio_id()) and unidad_id = (select app.unidad_id())
         and (select app.ambito()) in ('jefe', 'personal', 'quirofano'));
call auditoria.activar('public.claves_equivalentes', '{version}');

-- ── 4. Permisos ──────────────────────────────────────────────────────────────────────────────────
-- app.texto_material va en columnas generadas: la ejecutan quien inserta o actualiza (guarda 13).
revoke all on function app.texto_material(text, text[]) from public, anon;
grant execute on function app.texto_material(text, text[]) to authenticated, service_role;
