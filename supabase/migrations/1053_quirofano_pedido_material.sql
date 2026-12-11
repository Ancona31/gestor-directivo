-- 1053 · Quirófano Q5A: el pedido de material de osteosíntesis (tablas).
-- Origen: docs/especificacion/material-de-osteosintesis.md §7–§8 (manda sobre quirofano-servicio.md
-- §6 bis y la maqueta quirofano-material.html), origen/proveedor-de-material.md y
-- origen/programacion-del-servicio.md §10; plan técnico de Quirófano §1.7 y §7.5 (Q5A).
-- Va después de 1052 (y no en 1000–1009) porque sus llaves apuntan al catálogo de Material
-- (claves_material_nacional, sistemas_material, juegos_material, empresas_proveedoras,
-- contratos_material) y su disparador cuelga de material_cambios_proveedor (1051).
--
-- Modelo (cuelga de public.solicitudes_material, 0850: una viva por cirugía o por estancia):
--  · solicitudes_material gana `observaciones` (≤ 300; las ve jefatura y el proveedor) y
--    `clave_pedido` (idempotencia del último pedido; única con el servicio).
--  · public.solicitud_material_opciones: hasta tres por solicitud (orden 1–3, la 1 obligatoria),
--    cada una un sistema de osteosíntesis (sistema_id) o «Material a medida» (sistema nulo). Estado
--    de la opción: pendiente · confirmada · sin_existencia (lo deriva la base de sus claves). Cambiar
--    el pedido anula las opciones anteriores (anulada_en) y crea otras: nada se borra.
--  · public.solicitud_material_renglones: lo que pidió el médico, en su orden: una pieza (clave del
--    catálogo nacional, «¿Cuántas vas a ocupar?» 1–99 opcional y complemento ≤ 120, p. ej. «5, 6 y 7
--    orificios») o un juego completo (sin campos). Nombre copiado al pedir.
--  · public.solicitud_material_claves: una fila por clave de cada renglón (una pieza = una clave; un
--    juego = sus claves visibles). Aquí vive el proveedor resuelto (empresa y contrato según la fecha
--    de la cirugía; nulo = «sin proveedor», lo confirma jefatura a mano) y la respuesta clave por
--    clave (pendiente · confirmada · sin_existencia, quién, cuándo, por dónde, nota). Nadie elige
--    proveedor: lo pone la base con app.proveedores_de_claves (1050). Sin precios.
--
-- Lectura: opciones y renglones, el servicio de la sesión con ámbito jefe o personal (como la
-- solicitud); las claves (llevan el proveedor), solo jefatura. Médicos y residentes leen su pedido por
-- app.pedido_material (sin proveedor); el proveedor, por las funciones de 1055. Nadie escribe directo.
-- Sin disparador `quirofano` propio: toda escritura de las hijas toca la solicitud (versión), que ya
-- avisa por el tema `quirofano:<unidad>` y ya está en la huella app.quirofano_version.
--
-- Varias unidades: cada tabla nueva lleva unidad y servicio obligatorios con llave compuesta a
-- servicios y a su padre (id, servicio_id); cada única del mundo real incluye el servicio; las
-- políticas filtran por app.servicio_id() y app.unidad_id().

-- ── 0. La solicitud: observaciones e idempotencia del pedido ────────────────────────────────────
alter table public.solicitudes_material
  add column observaciones text check (observaciones is null or length(observaciones) between 1 and 300),
  add column clave_pedido uuid;
create unique index solicitudes_material_clave_pedido on public.solicitudes_material (servicio_id, clave_pedido)
  where clave_pedido is not null;
comment on column public.solicitudes_material.observaciones is
  'Observaciones del pedido (Q5A, ≤ 300): las escribe quien pide; las ven jefatura y el proveedor.';
comment on column public.solicitudes_material.clave_pedido is
  'Clave de idempotencia del último pedido guardado (Q5A); única con el servicio.';

-- ── 1. Opciones ─────────────────────────────────────────────────────────────────────────────────
create table public.solicitud_material_opciones (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  solicitud_id uuid not null,
  orden smallint not null check (orden between 1 and 3),
  -- El sistema de osteosíntesis escogido; nulo = «Material a medida» (piezas del catálogo).
  sistema_id uuid,
  nombre text not null check (length(nombre) between 1 and 60 and nombre = btrim(nombre)),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'confirmada', 'sin_existencia')),
  anulada_en timestamptz,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  creado_por uuid,
  constraint solicitud_material_opciones_id_servicio unique (id, servicio_id),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (solicitud_id, servicio_id) references public.solicitudes_material (id, servicio_id),
  foreign key (sistema_id, servicio_id) references public.sistemas_material (id, servicio_id),
  foreign key (creado_por, servicio_id) references public.personal (id, servicio_id)
);
comment on table public.solicitud_material_opciones is
  'Quirófano (1053): opción 1–3 de un pedido de material: un sistema de osteosíntesis o material a medida. Estado derivado de sus claves. Se anula al cambiar el pedido; nunca se borra.';
create unique index solicitud_material_opciones_orden on public.solicitud_material_opciones (servicio_id, solicitud_id, orden)
  where anulada_en is null;
create index solicitud_material_opciones_solicitud on public.solicitud_material_opciones (servicio_id, solicitud_id);

-- ── 2. Renglones (lo que pidió el médico) ───────────────────────────────────────────────────────
create table public.solicitud_material_renglones (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  opcion_id uuid not null,
  orden smallint not null check (orden between 1 and 60),
  tipo text not null check (tipo in ('pieza', 'juego')),
  clave text references public.claves_material_nacional (clave),
  juego_id uuid,
  nombre text not null check (length(nombre) between 1 and 200),
  -- «¿Cuántas vas a ocupar?» (vacío = no lo dijo) y el complemento («5, 6 y 7 orificios»).
  cantidad smallint check (cantidad between 1 and 99),
  complemento text check (complemento is null or (length(complemento) between 1 and 120 and complemento = btrim(complemento))),
  creado_en timestamptz not null default now(),
  check (case tipo when 'pieza' then clave is not null and juego_id is null
                   else juego_id is not null and clave is null and cantidad is null and complemento is null end),
  constraint solicitud_material_renglones_id_servicio unique (id, servicio_id),
  constraint solicitud_material_renglones_orden unique (opcion_id, orden),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (opcion_id, servicio_id) references public.solicitud_material_opciones (id, servicio_id),
  foreign key (juego_id, servicio_id) references public.juegos_material (id, servicio_id)
);
comment on table public.solicitud_material_renglones is
  'Quirófano (1053): renglón de una opción de material: pieza (clave, cuántas y complemento) o juego completo (sin campos). Inmutable: cambiar el pedido crea otra opción.';
create unique index solicitud_material_renglones_pieza on public.solicitud_material_renglones (opcion_id, clave)
  where clave is not null;
create unique index solicitud_material_renglones_juego on public.solicitud_material_renglones (opcion_id, juego_id)
  where juego_id is not null;

-- ── 3. Claves: proveedor resuelto y respuesta clave por clave ───────────────────────────────────
create table public.solicitud_material_claves (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  solicitud_id uuid not null,
  opcion_id uuid not null,
  renglon_id uuid not null,
  clave text not null references public.claves_material_nacional (clave),
  -- Quién la trae en la fecha de la cirugía (nulo = nadie: «sin proveedor», la confirma jefatura).
  empresa_id uuid,
  contrato_id uuid,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'confirmada', 'sin_existencia')),
  respondida_por uuid references public.personal (id),
  respondida_en timestamptz,
  respondida_via text check (respondida_via in ('proveedor', 'jefe')),
  nota text check (nota is null or (length(nota) between 1 and 300 and nota = btrim(nota))),
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check ((estado = 'pendiente') = (respondida_en is null)),
  check ((respondida_en is null) = (respondida_via is null)),
  constraint solicitud_material_claves_renglon unique (servicio_id, renglon_id, clave),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (solicitud_id, servicio_id) references public.solicitudes_material (id, servicio_id),
  foreign key (opcion_id, servicio_id) references public.solicitud_material_opciones (id, servicio_id),
  foreign key (renglon_id, servicio_id) references public.solicitud_material_renglones (id, servicio_id),
  foreign key (empresa_id, servicio_id) references public.empresas_proveedoras (id, servicio_id),
  foreign key (contrato_id, servicio_id) references public.contratos_material (id, servicio_id)
);
comment on table public.solicitud_material_claves is
  'Quirófano (1053): cada clave de un pedido con el proveedor que la trae en la fecha de la cirugía (nulo = sin proveedor) y su respuesta (pendiente, confirmada, sin existencia). Solo jefatura la lee directo; sin precios.';
create index solicitud_material_claves_opcion on public.solicitud_material_claves (servicio_id, opcion_id);
create index solicitud_material_claves_empresa on public.solicitud_material_claves (servicio_id, empresa_id)
  where empresa_id is not null;
create index solicitud_material_claves_clave on public.solicitud_material_claves (servicio_id, clave);

-- ── 4. Disparadores, seguridad y auditoría ──────────────────────────────────────────────────────
create trigger tocar before update on public.solicitud_material_opciones
  for each row execute function app.tocar_fila();
create trigger tocar before update on public.solicitud_material_claves
  for each row execute function app.tocar_fila();

-- Lo que identifica una opción o una clave no cambia; una opción anulada ya no cambia.
create or replace function app.pedido_material_fijo() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if tg_table_name = 'solicitud_material_opciones' then
    if (new.unidad_id, new.servicio_id, new.solicitud_id, new.orden, new.sistema_id, new.nombre, new.creado_en)
       is distinct from (old.unidad_id, old.servicio_id, old.solicitud_id, old.orden, old.sistema_id, old.nombre, old.creado_en) then
      raise exception 'La opción de material no cambia: se pide otra' using errcode = 'P0001';
    end if;
    if old.anulada_en is not null then
      raise exception 'La opción de material ya se anuló' using errcode = 'P0001';
    end if;
  else
    if (new.unidad_id, new.servicio_id, new.solicitud_id, new.opcion_id, new.renglon_id, new.clave, new.creado_en)
       is distinct from (old.unidad_id, old.servicio_id, old.solicitud_id, old.opcion_id, old.renglon_id, old.clave, old.creado_en) then
      raise exception 'La clave del pedido no cambia' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
revoke all on function app.pedido_material_fijo() from public, anon, authenticated, service_role;
create trigger fija before update on public.solicitud_material_opciones
  for each row execute function app.pedido_material_fijo();
create trigger fija before update on public.solicitud_material_claves
  for each row execute function app.pedido_material_fijo();
-- Los renglones no cambian nunca.
create trigger fija before update on public.solicitud_material_renglones
  for each row execute function app.impedir_cambios();

alter table public.solicitud_material_opciones enable row level security;
alter table public.solicitud_material_opciones force row level security;
alter table public.solicitud_material_renglones enable row level security;
alter table public.solicitud_material_renglones force row level security;
alter table public.solicitud_material_claves enable row level security;
alter table public.solicitud_material_claves force row level security;
revoke all on public.solicitud_material_opciones from public, anon, authenticated, service_role;
revoke all on public.solicitud_material_renglones from public, anon, authenticated, service_role;
revoke all on public.solicitud_material_claves from public, anon, authenticated, service_role;
grant select on public.solicitud_material_opciones to authenticated;
grant select on public.solicitud_material_renglones to authenticated;
grant select on public.solicitud_material_claves to authenticated;
create policy solicitud_material_opciones_leer on public.solicitud_material_opciones for select to authenticated
  using (servicio_id = (select app.servicio_id()) and unidad_id = (select app.unidad_id())
         and (select app.ambito()) in ('jefe', 'personal'));
create policy solicitud_material_renglones_leer on public.solicitud_material_renglones for select to authenticated
  using (servicio_id = (select app.servicio_id()) and unidad_id = (select app.unidad_id())
         and (select app.ambito()) in ('jefe', 'personal'));
-- Lleva el proveedor de cada clave: solo jefatura.
create policy solicitud_material_claves_leer on public.solicitud_material_claves for select to authenticated
  using (servicio_id = (select app.servicio_id()) and unidad_id = (select app.unidad_id())
         and (select app.ambito()) = 'jefe');
call auditoria.activar('public.solicitud_material_opciones', '{version}');
call auditoria.activar('public.solicitud_material_renglones');
call auditoria.activar('public.solicitud_material_claves', '{version}');
