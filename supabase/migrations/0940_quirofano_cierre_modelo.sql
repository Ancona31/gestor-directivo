-- 0940 · Quirófano, etapa 3 (Q3B): el modelo del cierre, la suspensión y la cancelación
-- (docs/propuestas/quirofano-plan-tecnico.md §1.5 «Cierre» y «cirugia_suspensiones», §7.4 Q3B;
-- docs/especificacion/quirofano-dia.md §3 y §4; origen/dia-de-quirofano.md §1, §2, §6 y §8).
--
-- 1. public.cirugias: el check de 0013 «programacion_actual_id is null or estado = 'programada'»
--    impedía cerrar una cirugía realizada (la realizada CONSERVA su programación viva: es historia, el
--    pasado no se reprograma; 0900). Se cambia de raíz por «solo una programada o realizada apunta a su
--    programación». Suspender y cancelar sueltan el puntero (la programación se libera).
--    Columnas nuevas: `cierre_tardio` (el cierre llegó pasado el tope: nunca se inventa la hora, se
--    marca) y `cierre_clave` (idempotencia del cierre, única por servicio).
-- 2. Causas oficiales del IMSS (procedimiento 2430-003-006, 5.2.12 y 5.2.13): 19 de suspensión en los
--    cinco grupos de Ángel y 5 de cancelación. No son editables: funciones inmutables con espejo en
--    src/lib/dominio/quirofano/causas.ts (mismas claves, textos y orden; lo prueba causas.test.ts
--    contra esta lista leída de la base).
-- 3. public.cirugia_suspensiones: el registro de «no se realizó» (suspendida: se reprograma sin
--    recapturar; cancelada: ya no se opera). Una abierta por cirugía; la reprogramación la resuelve.
-- 4. public.cirugia_material_usado: lo que se palomeó en el cierre (renglones con clave, descripción
--    y cantidad). La foto de la hoja de consumo va en public.archivos (tipo hoja_consumo, recurso
--    'cirugia', 0018).
--
-- Varias unidades: las dos tablas llevan unidad y servicio obligatorios con llaves compuestas a
-- servicios y a sus padres (cirugía, programación, personal); RLS activa y forzada, lectura de lo
-- propio del servicio (L-S); únicos con el servicio; nadie escribe directo (todo por las funciones de
-- 0941); nada se borra (se anula).

-- ── 1. Cirugías ─────────────────────────────────────────────────────────────────────────────────
do $$
declare
  v_nombre text;
begin
  select c.conname into v_nombre from pg_constraint c
   where c.conrelid = 'public.cirugias'::regclass and c.contype = 'c'
     and pg_get_constraintdef(c.oid) ~ 'programacion_actual_id IS NULL\) OR \(estado = ''programada'''
     and pg_get_constraintdef(c.oid) !~ 'realizada';
  if v_nombre is null then
    raise exception 'No encontré el check de programacion_actual_id de 0013';
  end if;
  execute format('alter table public.cirugias drop constraint %I', v_nombre);
end $$;
alter table public.cirugias
  add constraint cirugias_programacion_viva
    check (programacion_actual_id is null or estado in ('programada', 'realizada')),
  add column cierre_tardio boolean,
  add column cierre_clave uuid,
  add constraint cirugias_cierre_clave_unica unique (servicio_id, cierre_clave),
  add constraint cirugias_cierre_tardio_cerrada check (cierre_tardio is null or cerrada_en is not null);
comment on column public.cirugias.cierre_tardio is
  'Q3B (0940): el cierre se capturó pasado el tope (fin programado + horas de «sin cierre»). La hora nunca se inventa: se marca.';

-- ── 2. Causas oficiales ─────────────────────────────────────────────────────────────────────────
-- (tipo, grupo, clave, texto, orden). Grupo nulo en cancelada.
create or replace function app.causas_oficiales()
returns table (tipo text, grupo text, clave text, texto text, orden integer)
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select * from (values
    ('suspendida', 'material', 'falta_osteosintesis', 'Falta de material de osteosíntesis y endoprótesis', 1),
    ('suspendida', 'material', 'falta_insumos', 'Falta de insumos', 2),
    ('suspendida', 'material', 'falta_instrumental', 'Falta de instrumental', 3),
    ('suspendida', 'material', 'falta_hemocomponentes', 'Falta de hemocomponentes', 4),
    ('suspendida', 'paciente', 'no_se_presento', 'No se presentó el paciente', 5),
    ('suspendida', 'paciente', 'patologia_agregada', 'Patología agregada', 6),
    ('suspendida', 'paciente', 'preparacion_inadecuada', 'Preparación inadecuada', 7),
    ('suspendida', 'paciente', 'sin_vigencia_derechos', 'Sin vigencia de derechos', 8),
    ('suspendida', 'valoracion', 'indicacion_medica', 'Por indicación médica', 9),
    ('suspendida', 'valoracion', 'protocolo_incompleto', 'Protocolo administrativo incompleto', 10),
    ('suspendida', 'valoracion', 'mal_programado', 'Mal programado', 11),
    ('suspendida', 'recursos', 'falta_personal', 'Falta de cobertura de personal', 12),
    ('suspendida', 'recursos', 'falta_camas', 'Falta de camas', 13),
    ('suspendida', 'recursos', 'falta_equipamiento', 'Falta de equipamiento', 14),
    ('suspendida', 'recursos', 'falta_servicios_integrales', 'Falta de servicios integrales', 15),
    ('suspendida', 'recursos', 'falta_tiempo_quirurgico', 'Falta de tiempo quirúrgico', 16),
    ('suspendida', 'recursos', 'quirofano_no_funcional', 'Quirófano no funcional', 17),
    ('suspendida', 'recursos', 'remodelacion_quirofano', 'Remodelación de quirófano', 18),
    ('suspendida', 'fuerza_mayor', 'por_urgencia', 'Por urgencia', 19),
    ('cancelada', null, 'ya_operado', 'El paciente ya se operó', 20),
    ('cancelada', null, 'defuncion', 'Defunción', 21),
    ('cancelada', null, 'sin_vigencia_o_adscripcion', 'Sin vigencia de derechos o cambio de adscripción', 22),
    ('cancelada', null, 'negativa_paciente', 'Negativa del paciente', 23),
    ('cancelada', null, 'cambio_indicacion', 'Cambio en la indicación terapéutica', 24)
  ) x (tipo, grupo, clave, texto, orden)
$$;
revoke all on function app.causas_oficiales() from public, anon, authenticated, service_role;
grant execute on function app.causas_oficiales() to authenticated, service_role;

create or replace function app.causas_de(p_tipo text) returns text[]
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select coalesce(array_agg(c.clave order by c.orden), '{}') from app.causas_oficiales() c where c.tipo = p_tipo
$$;
revoke all on function app.causas_de(text) from public, anon, authenticated, service_role;
grant execute on function app.causas_de(text) to authenticated, service_role;

create or replace function app.causa_grupo(p_causa text) returns text
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select c.grupo from app.causas_oficiales() c where c.clave = p_causa
$$;
revoke all on function app.causa_grupo(text) from public, anon, authenticated, service_role;
grant execute on function app.causa_grupo(text) to authenticated, service_role;

create or replace function app.causa_texto(p_causa text) returns text
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select c.texto from app.causas_oficiales() c where c.clave = p_causa
$$;
revoke all on function app.causa_texto(text) from public, anon, authenticated, service_role;
grant execute on function app.causa_texto(text) to authenticated, service_role;

-- «Material · falta de insumos» (suspendida) o «Negativa del paciente» (cancelada).
create or replace function app.causa_con_grupo(p_causa text) returns text
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select case when c.grupo is null then c.texto
              else (case c.grupo when 'material' then 'Material' when 'paciente' then 'Paciente'
                                 when 'valoracion' then 'Valoración' when 'recursos' then 'Recursos del hospital'
                                 else 'Fuerza mayor' end)
                   || ' · ' || lower(left(c.texto, 1)) || substr(c.texto, 2) end
    from app.causas_oficiales() c where c.clave = p_causa
$$;
revoke all on function app.causa_con_grupo(text) from public, anon, authenticated, service_role;
grant execute on function app.causa_con_grupo(text) to authenticated, service_role;

-- ── 3. Suspensiones y cancelaciones ─────────────────────────────────────────────────────────────
create table public.cirugia_suspensiones (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null,
  cirugia_id uuid not null,
  -- La programación que se liberó (nula en una urgencia, que no ocupa sala).
  programacion_id uuid,
  tipo text not null check (tipo in ('suspendida', 'cancelada')),
  grupo text check (grupo in ('material', 'paciente', 'valoracion', 'recursos', 'fuerza_mayor')),
  causa text not null,
  detalle text check (detalle is null or length(btrim(detalle)) between 1 and 300),
  que_falta text check (que_falta is null or length(btrim(que_falta)) between 1 and 300),
  registrada_por uuid not null,
  registrada_en timestamptz not null default now(),
  via text not null check (via in ('qr', 'mano')),
  -- Reprogramada (solo una suspendida): cuándo y con qué programación nueva.
  resuelta_en timestamptz,
  reprogramada_en_id uuid,
  anulada_en timestamptz,
  anulada_motivo text check (anulada_motivo is null or length(btrim(anulada_motivo)) between 1 and 300),
  clave_idempotencia uuid,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (cirugia_id, servicio_id) references public.cirugias (id, servicio_id),
  foreign key (programacion_id, servicio_id) references public.programaciones_quirofano (id, servicio_id),
  foreign key (reprogramada_en_id, servicio_id) references public.programaciones_quirofano (id, servicio_id),
  foreign key (registrada_por, servicio_id) references public.personal (id, servicio_id),
  -- La causa es de la lista oficial de su tipo y su grupo es el de la lista.
  check (causa = any (app.causas_de(tipo))),
  check (grupo is not distinct from app.causa_grupo(causa)),
  check (tipo = 'suspendida' or resuelta_en is null),
  check (reprogramada_en_id is null or resuelta_en is not null),
  check ((anulada_en is null) = (anulada_motivo is null)),
  unique (id, servicio_id)
);
comment on table public.cirugia_suspensiones is
  'Cirugía que no se realizó (Quirófano, 0940): suspendida (se reprograma sin recapturar) o cancelada (ya no se opera), con su causa oficial del IMSS. Nadie la escribe directo; nunca se borra (se anula).';
-- Una abierta por cirugía (la suspendida hasta que se reprograma; la cancelada, para siempre).
create unique index cirugia_suspensiones_abierta on public.cirugia_suspensiones (servicio_id, cirugia_id)
  where resuelta_en is null and anulada_en is null;
create unique index cirugia_suspensiones_programacion on public.cirugia_suspensiones (servicio_id, programacion_id)
  where programacion_id is not null and anulada_en is null;
create unique index cirugia_suspensiones_clave on public.cirugia_suspensiones (servicio_id, clave_idempotencia)
  where clave_idempotencia is not null;
create index cirugia_suspensiones_servicio on public.cirugia_suspensiones (servicio_id, tipo, registrada_en);

create trigger tocar before update on public.cirugia_suspensiones
  for each row execute function app.tocar_fila();
-- Lo registrado no cambia: solo se resuelve (reprogramada) o se anula; lo anulado no revive.
create or replace function app.suspension_fija() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if (new.unidad_id, new.servicio_id, new.cirugia_id, new.programacion_id, new.tipo, new.grupo, new.causa,
      new.detalle, new.que_falta, new.registrada_por, new.registrada_en, new.via, new.clave_idempotencia,
      new.creado_en)
     is distinct from (old.unidad_id, old.servicio_id, old.cirugia_id, old.programacion_id, old.tipo, old.grupo,
                       old.causa, old.detalle, old.que_falta, old.registrada_por, old.registrada_en, old.via,
                       old.clave_idempotencia, old.creado_en)
     or old.anulada_en is not null
     or (old.resuelta_en is not null and new.resuelta_en is distinct from old.resuelta_en) then
    raise exception 'La suspensión registrada no se edita' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.suspension_fija() from public, anon, authenticated, service_role;
create trigger fija before update on public.cirugia_suspensiones
  for each row execute function app.suspension_fija();

-- ── 4. Material usado ───────────────────────────────────────────────────────────────────────────
create table public.cirugia_material_usado (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null,
  cirugia_id uuid not null,
  clave text check (clave is null or length(btrim(clave)) between 1 and 40),
  descripcion text not null check (length(btrim(descripcion)) between 1 and 200),
  cantidad numeric not null check (cantidad > 0 and cantidad <= 999),
  -- Venía en lo que se pidió (true) o se agregó al cerrar (false).
  de_solicitud boolean not null default false,
  registrado_por uuid not null,
  anulado_en timestamptz,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (cirugia_id, servicio_id) references public.cirugias (id, servicio_id),
  foreign key (registrado_por, servicio_id) references public.personal (id, servicio_id)
);
comment on table public.cirugia_material_usado is
  'Material que se usó en la cirugía, palomeado al cerrarla (Quirófano, 0940). Nadie la escribe directo; nunca se borra (se anula).';
create index cirugia_material_usado_cirugia on public.cirugia_material_usado (servicio_id, cirugia_id)
  where anulado_en is null;
create trigger tocar before update on public.cirugia_material_usado
  for each row execute function app.tocar_fila();
create or replace function app.material_usado_fijo() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if (new.unidad_id, new.servicio_id, new.cirugia_id, new.clave, new.descripcion, new.cantidad, new.de_solicitud,
      new.registrado_por, new.creado_en)
     is distinct from (old.unidad_id, old.servicio_id, old.cirugia_id, old.clave, old.descripcion, old.cantidad,
                       old.de_solicitud, old.registrado_por, old.creado_en)
     or old.anulado_en is not null then
    raise exception 'El material usado no se edita: se anula' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.material_usado_fijo() from public, anon, authenticated, service_role;
create trigger fija before update on public.cirugia_material_usado
  for each row execute function app.material_usado_fijo();

-- ── RLS y auditoría ─────────────────────────────────────────────────────────────────────────────
do $$
declare
  t text;
begin
  foreach t in array array['cirugia_suspensiones', 'cirugia_material_usado'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;
-- L-S (§2.2): lo propio del servicio de la sesión.
create policy cirugia_suspensiones_leer on public.cirugia_suspensiones for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));
create policy cirugia_material_usado_leer on public.cirugia_material_usado for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));

call auditoria.activar('public.cirugia_suspensiones', '{version}');
call auditoria.activar('public.cirugia_material_usado', '{version}');
