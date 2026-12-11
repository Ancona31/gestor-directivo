-- 1040 · Material de osteosíntesis, etapa 4: subir el Excel del contrato y cotejarlo (tablas).
-- Origen: docs/especificacion/material-de-osteosintesis.md §4 («se lee en el navegador; no se
-- guarda el archivo, solo sus renglones»; «Discrepancias: decide el humano»; «Las decisiones
-- quedan en "Discrepancias resueltas" del contrato, como respaldo de jefatura»; «Se puede
-- deshacer») y §10 (importaciones_contrato, importacion_renglones, contrato_discrepancias);
-- docs/especificacion/origen/material-de-osteosintesis.md («cobran una clave con otra
-- descripción y así cobran más»; «que la persona, el humano, diga qué se va a hacer: si se
-- homologa con la misma clave o si hace una excepción»); plan técnico
-- docs/propuestas/material-plan-tecnico.md §2. Maqueta aprobada:
-- docs/maquetas/material-configuracion.html («Subir su Excel»).
--
-- ═══ Modelo ════════════════════════════════════════════════════════════════════════════════════
-- · public.importaciones_contrato: cada vez que la jefatura APLICA un Excel a un contrato. El
--   archivo nunca llega aquí: el navegador lo lee y solo manda los renglones que la jefatura
--   confirmó. Guarda el nombre del archivo, la hoja, la fila de encabezados y el acomodo de
--   columnas (el que se propone la próxima vez para la misma empresa), los conteos, la clave de
--   idempotencia (única por servicio: un doble envío devuelve la misma carga) y, para deshacer,
--   la foto de las filas de contrato que tocó: «antes» (sus valores) y «despues» (su versión
--   tras aplicar; deshacer exige que nadie las haya cambiado). estado 'aplicada' | 'deshecha'.
-- · public.importacion_renglones: lo que decía cada renglón del Excel (clave tal como venía,
--   descripción, grupo, región, precio y lo opcional), cómo cotejó y si entró (con su fila de
--   contrato_claves) o se dejó fuera.
-- · public.contrato_discrepancias: el rastro de cada decisión humana: tipo de diferencia, qué
--   decía el contrato y qué decía el catálogo (o el precio de antes, o quién lo traía), la
--   decisión (homologar, otra clave, excepción con nota, dejar fuera, pasar o dejar donde está),
--   quién y cuándo. Nunca se borra; al deshacer la carga queda con su carga 'deshecha'.
--
-- ═══ Quién lee ═════════════════════════════════════════════════════════════════════════════════
-- · Solo la jefatura (ámbito 'jefe') de su servicio y unidad: hay precios. Sin insert, update ni
--   delete directos para nadie: todo por las funciones de 1042.
--
-- Varias unidades: las tres tablas con unidad_id y servicio_id obligatorios, llave compuesta a
-- servicios, a su padre (id, servicio_id) y a personal; idempotencia única por servicio; RLS
-- activo y forzado por app.servicio_id() y app.unidad_id(); auditadas.

-- ── 1. Cargas del Excel ──────────────────────────────────────────────────────────────────────────
create table public.importaciones_contrato (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  contrato_id uuid not null,
  empresa_id uuid not null,
  idempotencia uuid not null,
  archivo text not null check (length(archivo) between 1 and 200 and archivo = btrim(archivo)),
  hoja text not null check (length(hoja) between 1 and 120),
  fila_encabezado integer not null check (fila_encabezado between 1 and 100000),
  acomodo jsonb not null check (jsonb_typeof(acomodo) = 'object' and length(acomodo::text) <= 4000),
  renglones integer not null check (renglones >= 0),
  claves integer not null check (claves >= 0),
  grupos integer not null check (grupos >= 0),
  fuera integer not null check (fuera >= 0),
  discrepancias integer not null check (discrepancias >= 0),
  estado text not null default 'aplicada' check (estado in ('aplicada', 'deshecha')),
  antes jsonb not null default '[]' check (jsonb_typeof(antes) = 'array'),
  despues jsonb not null default '{}' check (jsonb_typeof(despues) = 'object'),
  deshecha_en timestamptz,
  deshecha_por uuid,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  creado_por uuid not null,
  actualizado_por uuid not null,
  check ((estado = 'deshecha') = (deshecha_en is not null and deshecha_por is not null)),
  constraint importaciones_contrato_id_servicio unique (id, servicio_id),
  constraint importaciones_contrato_idempotencia unique (servicio_id, idempotencia),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (contrato_id, servicio_id) references public.contratos_material (id, servicio_id),
  foreign key (empresa_id, servicio_id) references public.empresas_proveedoras (id, servicio_id),
  foreign key (deshecha_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (creado_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (actualizado_por, servicio_id) references public.personal (id, servicio_id)
);
comment on table public.importaciones_contrato is
  'Material (1040): un Excel de contrato aplicado (el archivo no se guarda: solo sus renglones confirmados). Acomodo de columnas por empresa, conteos, idempotencia por servicio y la foto para deshacer.';
create index importaciones_contrato_contrato on public.importaciones_contrato (servicio_id, contrato_id, creado_en);
create index importaciones_contrato_empresa on public.importaciones_contrato (servicio_id, empresa_id, creado_en);

-- ── 2. Renglones leídos ──────────────────────────────────────────────────────────────────────────
create table public.importacion_renglones (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  importacion_id uuid not null,
  fila integer not null check (fila between 1 and 1000000),
  -- La clave tal como venía (p. ej. «60 · 725 · 1543»); la canónica, si se pudo armar.
  clave_excel text not null check (length(clave_excel) between 0 and 60),
  clave text check (clave is null or clave ~ '^\d{3}\.\d{3}\.\d{4}$'),
  descripcion text check (descripcion is null or length(descripcion) <= 4000),
  grupo text not null check (length(grupo) between 1 and 120),
  region text check (region is null or length(region) <= 120),
  precio numeric(14, 2) check (precio is null or precio >= 0),
  cantidad_maxima integer check (cantidad_maxima is null or cantidad_maxima >= 0),
  marca text check (marca is null or length(marca) <= 120),
  fabricante text check (fabricante is null or length(fabricante) <= 120),
  registro_sanitario text check (registro_sanitario is null or length(registro_sanitario) <= 60),
  cotejo text not null check (cotejo in ('cuadra', 'otra', 'noesta', 'precio')),
  resultado text not null check (resultado in ('aplicada', 'fuera')),
  -- La clave que entró (la del Excel, o la corregida con «Es otra clave»).
  clave_aplicada text references public.claves_material_nacional (clave),
  contrato_clave_id uuid,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  creado_por uuid not null,
  actualizado_por uuid not null,
  check ((resultado = 'aplicada') = (clave_aplicada is not null)),
  constraint importacion_renglones_id_servicio unique (id, servicio_id),
  constraint importacion_renglones_fila unique (servicio_id, importacion_id, fila),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (importacion_id, servicio_id) references public.importaciones_contrato (id, servicio_id),
  foreign key (contrato_clave_id, servicio_id) references public.contrato_claves (id, servicio_id),
  foreign key (creado_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (actualizado_por, servicio_id) references public.personal (id, servicio_id)
);
comment on table public.importacion_renglones is
  'Material (1040): lo que decía cada renglón de un Excel aplicado, cómo cotejó contra el catálogo nacional y si entró al contrato.';

-- ── 3. Discrepancias resueltas ───────────────────────────────────────────────────────────────────
create table public.contrato_discrepancias (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  contrato_id uuid not null,
  importacion_id uuid not null,
  renglon_id uuid,
  tipo text not null check (tipo in ('otra', 'noesta', 'precio', 'repetida', 'grupo', 'clave')),
  fila integer check (fila is null or fila between 1 and 1000000),
  clave text check (clave is null or length(clave) <= 60),
  grupo text check (grupo is null or length(grupo) <= 120),
  descripcion_contrato text check (descripcion_contrato is null or length(descripcion_contrato) <= 4000),
  descripcion_catalogo text check (descripcion_catalogo is null or length(descripcion_catalogo) <= 4000),
  precio_contrato numeric(14, 2),
  precio_referencia numeric(14, 2),
  -- Contra qué se comparó: «2025 · Empresa» (precio) o «Empresa · contrato N» (quién lo traía).
  referencia text check (referencia is null or length(referencia) <= 300),
  decision text not null check (decision in ('homologar', 'otra_clave', 'excepcion', 'fuera', 'pasar', 'dejar')),
  clave_corregida text references public.claves_material_nacional (clave),
  nota text check (nota is null or (length(nota) between 1 and 200 and nota = btrim(nota))),
  decidido_por uuid not null,
  decidido_en timestamptz not null default now(),
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  creado_por uuid not null,
  actualizado_por uuid not null,
  -- Qué decisión vale para cada tipo (las mismas reglas de 1041).
  check (case tipo
           when 'otra' then decision in ('homologar', 'otra_clave', 'excepcion', 'fuera')
           when 'noesta' then decision in ('otra_clave', 'fuera')
           when 'precio' then decision in ('excepcion', 'fuera')
           when 'repetida' then decision = 'fuera'
           else decision in ('pasar', 'dejar') end),
  check ((decision = 'otra_clave') = (clave_corregida is not null)),
  check (decision <> 'excepcion' or nota is not null),
  constraint contrato_discrepancias_id_servicio unique (id, servicio_id),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (contrato_id, servicio_id) references public.contratos_material (id, servicio_id),
  foreign key (importacion_id, servicio_id) references public.importaciones_contrato (id, servicio_id),
  foreign key (renglon_id, servicio_id) references public.importacion_renglones (id, servicio_id),
  foreign key (decidido_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (creado_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (actualizado_por, servicio_id) references public.personal (id, servicio_id)
);
comment on table public.contrato_discrepancias is
  'Material (1040): cada diferencia del Excel contra el catálogo (o contra el precio de antes, o contra otro proveedor) y lo que decidió la jefatura: quién, cuándo y qué decía cada lado. Respaldo; nunca se borra.';
create index contrato_discrepancias_contrato on public.contrato_discrepancias (servicio_id, contrato_id, importacion_id);

-- ── 4. Disparadores, seguridad y auditoría ───────────────────────────────────────────────────────
create trigger tocar before update on public.importaciones_contrato
  for each row execute function app.tocar_fila();
create trigger tocar before update on public.importacion_renglones
  for each row execute function app.tocar_fila();
create trigger tocar before update on public.contrato_discrepancias
  for each row execute function app.tocar_fila();

alter table public.importaciones_contrato enable row level security;
alter table public.importaciones_contrato force row level security;
alter table public.importacion_renglones enable row level security;
alter table public.importacion_renglones force row level security;
alter table public.contrato_discrepancias enable row level security;
alter table public.contrato_discrepancias force row level security;
revoke all on public.importaciones_contrato from public, anon, authenticated, service_role;
revoke all on public.importacion_renglones from public, anon, authenticated, service_role;
revoke all on public.contrato_discrepancias from public, anon, authenticated, service_role;
grant select on public.importaciones_contrato to authenticated;
grant select on public.importacion_renglones to authenticated;
grant select on public.contrato_discrepancias to authenticated;

-- Solo la jefatura de su servicio y unidad (hay precios).
create policy importaciones_contrato_leer on public.importaciones_contrato for select to authenticated
  using (servicio_id = (select app.servicio_id()) and unidad_id = (select app.unidad_id())
         and (select app.ambito()) = 'jefe');
create policy importacion_renglones_leer on public.importacion_renglones for select to authenticated
  using (servicio_id = (select app.servicio_id()) and unidad_id = (select app.unidad_id())
         and (select app.ambito()) = 'jefe');
create policy contrato_discrepancias_leer on public.contrato_discrepancias for select to authenticated
  using (servicio_id = (select app.servicio_id()) and unidad_id = (select app.unidad_id())
         and (select app.ambito()) = 'jefe');

call auditoria.activar('public.importaciones_contrato', '{version}');
call auditoria.activar('public.importacion_renglones', '{version}');
call auditoria.activar('public.contrato_discrepancias', '{version}');
