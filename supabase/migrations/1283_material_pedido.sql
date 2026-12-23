-- 1283 · Material, etapa B: el pedido de material de osteosíntesis (tablas).
-- Origen: docs/especificacion/origen/material-de-osteosintesis.md (22-dic: maqueta autorizada) y
-- origen/proveedor-de-material.md; docs/especificacion/material-de-osteosintesis.md §7–§8; plan
-- técnico de Material §12.
--
-- Cuelga de public.solicitudes_material (0850: una viva por cirugía o por estancia), que NO cambia:
-- su `estado`, `nombre` y `opcion_confirmada` siguen siendo lo que leen Piso, Quirófano y la mesa.
--  · public.solicitud_material_pedidos: una fila viva por solicitud pedida con el panel nuevo (las
--    pedidas en texto, 0980 y vales de Piso, no la tienen). Folio del vale (consecutivo del servicio),
--    observaciones, clave de idempotencia, y el día, hora, turno y sala para los que valen las
--    respuestas, con los anteriores (para decir «Cambió de día: era…» y «Hora nueva»).
--  · public.solicitud_material_opciones: hasta tres (la 1 obligatoria): un sistema o «Material a
--    medida» (sistema nulo). `estado` lo deriva la base; `mano` es lo que marcó la jefatura.
--  · public.solicitud_material_renglones: lo pedido: pieza (clave, medida fija, cuántas y complemento,
--    los tres opcionales; la misma clave puede ir varias veces con distinta medida) o juego completo.
--  · public.solicitud_material_claves: una fila por clave de cada renglón (un juego = sus claves), con
--    quién la trae el día de la cirugía (nulo = sin contrato) y su respuesta. `estado_anterior` y
--    `nota_anterior`: lo que ese proveedor había marcado antes de que cambiara el día; se le enseña ya
--    puesto, pero no cuenta como respuesta.
--
-- Lectura directa: las claves (llevan el proveedor), solo jefatura; lo demás, el servicio. Médicos y
-- residentes leen por app.pedido_material (sin proveedor); el proveedor, por las funciones de 1285.
-- Nadie escribe directo y nada se borra: se anula. Toda escritura toca la solicitud, que ya avisa por
-- `quirofano:<unidad>` y ya está en app.quirofano_version.
--
-- Varias unidades: cada tabla lleva unidad y servicio obligatorios con llave compuesta a servicios y
-- a su padre; cada única incluye el servicio; las políticas filtran por app.servicio_id() y
-- app.unidad_id().

-- ── 1. El pedido ────────────────────────────────────────────────────────────────────────────────
create table public.solicitud_material_pedidos (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  solicitud_id uuid not null,
  folio integer not null check (folio > 0),
  observaciones text check (length(observaciones) between 1 and 300),
  clave_idempotencia uuid,
  -- Para cuándo valen las respuestas (nulo = sin fecha) y cómo era antes del último cambio.
  dia date,
  inicio timestamptz,
  turno public.turno_quirurgico,
  sala_id uuid,
  dia_antes date,
  inicio_antes timestamptz,
  turno_antes public.turno_quirurgico,
  sala_antes uuid,
  hora_cambio_en timestamptz,
  -- Se cambió por un pedido en texto (0980) o la solicitud se anuló.
  anulado_en timestamptz,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  creado_por uuid,
  constraint solicitud_material_pedidos_folio unique (servicio_id, folio),
  constraint solicitud_material_pedidos_clave unique (servicio_id, clave_idempotencia),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (solicitud_id, servicio_id) references public.solicitudes_material (id, servicio_id),
  foreign key (sala_id, unidad_id) references public.salas (id, unidad_id),
  foreign key (sala_antes, unidad_id) references public.salas (id, unidad_id),
  foreign key (creado_por, servicio_id) references public.personal (id, servicio_id)
);
comment on table public.solicitud_material_pedidos is
  'Material (1283): lo del pedido hecho con el panel (folio del vale, observaciones, día y hora para los que valen las respuestas). Una viva por solicitud; las pedidas en texto no la tienen. Nunca se borra.';
create unique index solicitud_material_pedidos_viva on public.solicitud_material_pedidos (servicio_id, solicitud_id)
  where anulado_en is null;

-- ── 2. Opciones ─────────────────────────────────────────────────────────────────────────────────
create table public.solicitud_material_opciones (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  solicitud_id uuid not null,
  orden smallint not null check (orden between 1 and 3),
  -- El sistema escogido; nulo = «Material a medida».
  sistema_id uuid,
  nombre text not null check (length(nombre) between 1 and 60 and nombre = btrim(nombre)),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'confirmada', 'sin_existencia')),
  -- Lo que marcó la jefatura a mano: manda sobre lo que contesten los proveedores.
  mano text check (mano in ('confirmada', 'sin_existencia')),
  mano_por uuid,
  mano_en timestamptz,
  anulada_en timestamptz,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  creado_por uuid,
  check (num_nulls(mano, mano_por, mano_en) in (0, 3)),
  constraint solicitud_material_opciones_id_servicio unique (id, servicio_id),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (solicitud_id, servicio_id) references public.solicitudes_material (id, servicio_id),
  foreign key (sistema_id, servicio_id) references public.sistemas_material (id, servicio_id),
  foreign key (mano_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (creado_por, servicio_id) references public.personal (id, servicio_id),
  -- Una opción viva por lugar (al reordenar se comprueba al terminar la sentencia).
  constraint solicitud_material_opciones_orden exclude using btree
    (servicio_id with =, solicitud_id with =, orden with =) where (anulada_en is null) deferrable
);
comment on table public.solicitud_material_opciones is
  'Material (1283): opción 1–3 de un pedido: un sistema de osteosíntesis o material a medida. Estado derivado de sus claves o de la marca a mano de la jefatura. Se anula al cambiar; nunca se borra.';
create index solicitud_material_opciones_solicitud on public.solicitud_material_opciones (servicio_id, solicitud_id);

-- ── 3. Renglones (lo que se pidió) ──────────────────────────────────────────────────────────────
create table public.solicitud_material_renglones (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  opcion_id uuid not null,
  orden smallint not null check (orden between 1 and 80),
  tipo text not null check (tipo in ('pieza', 'juego')),
  clave text references public.claves_material_nacional (clave),
  juego_id uuid,
  nombre text not null check (length(nombre) between 1 and 200),
  -- La medida que define la pieza («2.0 mm»), «¿Cuántas vas a ocupar?» y el complemento («5, 6 y 7
  -- orificios»). Los tres pueden ir vacíos: sin número se pide igual.
  medida text check (length(medida) between 1 and 20 and medida = btrim(medida)),
  cantidad smallint check (cantidad between 1 and 99),
  complemento text check (length(complemento) between 1 and 120 and complemento = btrim(complemento)),
  creado_en timestamptz not null default now(),
  check (case tipo when 'pieza' then clave is not null and juego_id is null
                   else juego_id is not null and num_nonnulls(clave, medida, cantidad, complemento) = 0 end),
  constraint solicitud_material_renglones_id_servicio unique (id, servicio_id),
  constraint solicitud_material_renglones_orden unique (servicio_id, opcion_id, orden),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (opcion_id, servicio_id) references public.solicitud_material_opciones (id, servicio_id),
  foreign key (juego_id, servicio_id) references public.juegos_material (id, servicio_id)
);
comment on table public.solicitud_material_renglones is
  'Material (1283): renglón de una opción: pieza (clave, medida, cuántas y complemento) o juego completo (sin campos). Inmutable: cambiar la opción crea otra.';
-- La misma clave cabe varias veces, con distinta medida o complemento.
create unique index solicitud_material_renglones_pieza on public.solicitud_material_renglones
  (servicio_id, opcion_id, clave, app.medida_material_comparable(medida), app.medida_material_comparable(complemento))
  where clave is not null;
create unique index solicitud_material_renglones_juego on public.solicitud_material_renglones (servicio_id, opcion_id, juego_id)
  where juego_id is not null;

-- ── 4. Claves: quién la trae y qué contestó ─────────────────────────────────────────────────────
create table public.solicitud_material_claves (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  solicitud_id uuid not null,
  opcion_id uuid not null,
  renglon_id uuid not null,
  clave text not null references public.claves_material_nacional (clave),
  -- Quién la trae el día de la cirugía (nulo = sin contrato: solo avisa, no detiene lo demás).
  empresa_id uuid,
  contrato_id uuid,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'confirmada', 'sin_existencia')),
  respondida_por uuid,
  respondida_en timestamptz,
  nota text check (length(nota) between 1 and 300 and nota = btrim(nota)),
  estado_anterior text check (estado_anterior in ('confirmada', 'sin_existencia')),
  nota_anterior text,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check ((estado = 'pendiente') = (respondida_en is null)),
  check ((respondida_por is null) = (respondida_en is null)),
  check ((empresa_id is null) = (contrato_id is null)),
  -- Solo contesta quien la trae.
  check (empresa_id is not null or (estado = 'pendiente' and estado_anterior is null)),
  constraint solicitud_material_claves_renglon unique (servicio_id, renglon_id, clave),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (solicitud_id, servicio_id) references public.solicitudes_material (id, servicio_id),
  foreign key (opcion_id, servicio_id) references public.solicitud_material_opciones (id, servicio_id),
  foreign key (renglon_id, servicio_id) references public.solicitud_material_renglones (id, servicio_id),
  foreign key (empresa_id, servicio_id) references public.empresas_proveedoras (id, servicio_id),
  foreign key (contrato_id, servicio_id) references public.contratos_material (id, servicio_id),
  foreign key (respondida_por, servicio_id) references public.personal (id, servicio_id)
);
comment on table public.solicitud_material_claves is
  'Material (1283): cada clave de un pedido con quién la trae el día de la cirugía (nulo = sin contrato) y su respuesta. Solo jefatura la lee directo; sin precios.';
create index solicitud_material_claves_opcion on public.solicitud_material_claves (servicio_id, opcion_id);
create index solicitud_material_claves_solicitud on public.solicitud_material_claves (servicio_id, solicitud_id);
create index solicitud_material_claves_empresa on public.solicitud_material_claves (servicio_id, empresa_id)
  where empresa_id is not null;
create index solicitud_material_claves_clave on public.solicitud_material_claves (servicio_id, clave);

-- ── 5. Disparadores, seguridad y auditoría ──────────────────────────────────────────────────────
-- Lo que identifica una fila no cambia y lo anulado ya no se toca. De una opción sí cambia su lugar:
-- «Editar conserva la respuesta de las opciones que no cambiaron», aunque pasen de segunda a primera.
create or replace function app.pedido_material_fijo() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if tg_table_name = 'solicitud_material_pedidos' then
    if (new.unidad_id, new.servicio_id, new.solicitud_id, new.folio, new.creado_en)
       is distinct from (old.unidad_id, old.servicio_id, old.solicitud_id, old.folio, old.creado_en)
       or old.anulado_en is not null then
      raise exception 'El pedido de material ya no cambia' using errcode = 'P0001';
    end if;
  elsif tg_table_name = 'solicitud_material_opciones' then
    if (new.unidad_id, new.servicio_id, new.solicitud_id, new.sistema_id, new.nombre, new.creado_en)
       is distinct from (old.unidad_id, old.servicio_id, old.solicitud_id, old.sistema_id, old.nombre, old.creado_en)
       or old.anulada_en is not null then
      raise exception 'La opción de material no cambia: se pide otra' using errcode = 'P0001';
    end if;
  elsif (new.unidad_id, new.servicio_id, new.solicitud_id, new.opcion_id, new.renglon_id, new.clave, new.creado_en)
        is distinct from (old.unidad_id, old.servicio_id, old.solicitud_id, old.opcion_id, old.renglon_id, old.clave,
                          old.creado_en) then
    raise exception 'La clave del pedido no cambia' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.pedido_material_fijo() from public, anon, authenticated, service_role;

do $$
declare
  t text;
begin
  foreach t in array array['solicitud_material_pedidos', 'solicitud_material_opciones', 'solicitud_material_claves'] loop
    execute format('create trigger tocar before update on public.%I for each row execute function app.tocar_fila()', t);
    execute format('create trigger fija before update on public.%I for each row execute function app.pedido_material_fijo()', t);
  end loop;
end $$;
create trigger fija before update on public.solicitud_material_renglones
  for each row execute function app.impedir_cambios();

alter table public.solicitud_material_pedidos enable row level security;
alter table public.solicitud_material_pedidos force row level security;
alter table public.solicitud_material_opciones enable row level security;
alter table public.solicitud_material_opciones force row level security;
alter table public.solicitud_material_renglones enable row level security;
alter table public.solicitud_material_renglones force row level security;
alter table public.solicitud_material_claves enable row level security;
alter table public.solicitud_material_claves force row level security;
revoke all on public.solicitud_material_pedidos from public, anon, authenticated, service_role;
revoke all on public.solicitud_material_opciones from public, anon, authenticated, service_role;
revoke all on public.solicitud_material_renglones from public, anon, authenticated, service_role;
revoke all on public.solicitud_material_claves from public, anon, authenticated, service_role;
grant select on public.solicitud_material_pedidos to authenticated;
grant select on public.solicitud_material_opciones to authenticated;
grant select on public.solicitud_material_renglones to authenticated;
grant select on public.solicitud_material_claves to authenticated;
create policy solicitud_material_pedidos_leer on public.solicitud_material_pedidos for select to authenticated
  using (servicio_id = (select app.servicio_id()) and unidad_id = (select app.unidad_id())
         and (select app.ambito()) in ('jefe', 'personal'));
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
call auditoria.activar('public.solicitud_material_pedidos', '{version}');
call auditoria.activar('public.solicitud_material_opciones', '{version}');
call auditoria.activar('public.solicitud_material_renglones');
call auditoria.activar('public.solicitud_material_claves', '{version}');
