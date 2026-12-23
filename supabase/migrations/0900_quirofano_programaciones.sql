-- 0900 · Quirófano, etapa 2 (Q2A): las tablas de la programación
-- (docs/propuestas/quirofano-plan-tecnico.md §1.4, §2.1, §2.2, §3 y §7.3).
--
-- 1. public.cirugias_otros_servicios: la cirugía de un servicio del hospital que no usa Argus (el
--    formulario corto de la colegiada; su captura es de Q4B). Es de la UNIDAD: servicio_id = el
--    anfitrión. Solo el moderador la lee directo; los demás, por funciones de la colegiada.
-- 2. public.programaciones_quirofano: la ÚNICA tabla que ocupa las salas. «Nada se encima» lo impone
--    la base para todos los servicios de la unidad, se vean o no por RLS: restricción de exclusión
--    (sala =, rango &&) sobre lo vivo, DIFERIBLE para que intercambiar y recorrer sean una sola
--    transacción. Una programación viva por cirugía. `[)`: la que termina a las 10:00 y la que empieza
--    a las 10:00 no chocan. Preparación de sala y fin de turno no van aquí: solo avisan.
-- 3. public.programacion_cambios (solo inserción): quién, cuándo, de dónde a dónde; fuente de
--    «Deshacer» (por `lote`) y del historial de la colegiada.
-- 4. public.cola_orden: el acomodo a mano de las colas «Por programar» (sin acomodo, el sugerido).
-- 5. Llaves que faltaban: cirugias.programacion_actual_id → programaciones_quirofano y
--    solicitudes_material.cirugia_otro_id → cirugias_otros_servicios.
-- 6. app.programacion_tomar (la firma que el contrato de Q0 reservó como `app.programar_tomar`: ese
--    nombre ya lo usa Piso, 0451, con un uuid, y la sobrecarga con versión por omisión vuelve ambigua
--    su llamada) y app.programaciones_vivas (Q1 la
--    dejó leyendo esta tabla con SQL dinámico; misma firma, ya directa).
-- 7. Huella app.quirofano_version: la de 0871 (material, hospital y festivos, igual) más las tablas
--    nuevas con el disparador `quirofano` (guarda 22).
--
-- Varias unidades: unidad y servicio obligatorios con llaves compuestas a servicios y a los padres
-- (sala, servicio del hospital, cirugía, estancia); RLS activa y forzada que filtra por servicio o
-- unidad; únicos con servicio; nadie escribe directo (todo por las funciones de 0902); nada se
-- borra (se libera o se anula).

-- ── 1. Cirugías de otros servicios del hospital ───────────────────────────────────────────────
create table public.cirugias_otros_servicios (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  -- El anfitrión del Quirófano de la unidad (dueño del registro).
  servicio_id uuid not null,
  -- Quién opera (color y abreviatura).
  servicio_hospital_id uuid not null,
  paciente_nombre text not null check (length(btrim(paciente_nombre)) between 3 and 120),
  nss text check (nss is null or app.nss_valido(nss)),
  agregado text check (agregado is null or length(btrim(agregado)) between 1 and 20),
  edad smallint check (edad between 0 and 120),
  diagnostico_cie10 text references public.cat_diagnosticos (cie10),
  diagnostico_texto text check (length(diagnostico_texto) <= 500),
  procedimiento_cie9 text references public.cat_cie9 (codigo),
  procedimiento_texto text check (length(procedimiento_texto) <= 300),
  cirujano_nombre text check (length(btrim(cirujano_nombre)) between 1 and 120),
  requiere_material boolean not null default false,
  material_texto text check (length(material_texto) <= 300),
  sangre_paquetes smallint check (sangre_paquetes between 1 and 10),
  sangre_tipo text check (sangre_tipo in ('O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'sin_tipificar')),
  -- Personal de la colegiada, moderador o jefe: la función que escribe valida la unidad.
  capturada_por uuid references public.personal (id),
  capturada_en timestamptz not null default now(),
  cancelada_en timestamptz,
  cancelada_motivo text check (cancelada_motivo is null or length(btrim(cancelada_motivo)) between 1 and 300),
  clave_idempotencia uuid,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (servicio_hospital_id, unidad_id) references public.servicios_hospital (id, unidad_id),
  check (sangre_paquetes is null or sangre_tipo is not null),
  check ((cancelada_en is null) = (cancelada_motivo is null)),
  unique (id, servicio_id),
  unique (id, unidad_id)
);
comment on table public.cirugias_otros_servicios is
  'Cirugía de un servicio del hospital que no usa Argus (Quirófano, 0900): el formulario corto de la colegiada. Es de la unidad (servicio_id = anfitrión). No toca Piso. Nunca se borra (se cancela).';
create unique index cirugias_otros_servicios_clave on public.cirugias_otros_servicios (servicio_id, clave_idempotencia)
  where clave_idempotencia is not null;
create index cirugias_otros_servicios_unidad on public.cirugias_otros_servicios (unidad_id, servicio_hospital_id);

-- ── 2. Programaciones (la ocupación de las salas) ─────────────────────────────────────────────
create table public.programaciones_quirofano (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  -- Dueño del registro: el de la cirugía de Argus, o el anfitrión para cirugias_otros_servicios.
  servicio_id uuid not null,
  -- Quién opera (color y abreviatura del tablero).
  servicio_hospital_id uuid not null,
  sala_id uuid not null,
  -- Día quirúrgico del turno: la de 01:00 del nocturno es del día anterior.
  fecha date not null,
  -- Turno en que empieza; nulo = empieza fuera de turno (solo avisa).
  turno public.turno_quirurgico,
  inicio timestamptz not null,
  fin timestamptz not null,
  duracion_min integer generated always as ((extract(epoch from (fin - inicio)) / 60)::integer) stored,
  cirugia_id uuid,
  cirugia_otro_id uuid,
  estado public.estado_programacion not null,
  -- Etapa 4 (colegiada_ciclos) le pone su llave.
  ciclo_id uuid,
  cambio_tras_publicar_en timestamptz,
  liberada_en timestamptz,
  liberada_motivo public.fin_programacion,
  -- Quien programa puede ser el moderador de otro servicio (etapa 4): la función valida la unidad.
  programada_por uuid references public.personal (id),
  programada_en timestamptz not null default now(),
  clave_idempotencia uuid,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (servicio_hospital_id, unidad_id) references public.servicios_hospital (id, unidad_id),
  foreign key (sala_id, unidad_id) references public.salas (id, unidad_id),
  foreign key (cirugia_id, servicio_id) references public.cirugias (id, servicio_id),
  foreign key (cirugia_otro_id, servicio_id) references public.cirugias_otros_servicios (id, servicio_id),
  check (fin > inicio and fin - inicio <= interval '16 hours'),
  check (num_nonnulls(cirugia_id, cirugia_otro_id) = 1),
  check ((liberada_en is null) = (liberada_motivo is null)),
  unique (id, servicio_id),
  unique (id, unidad_id),
  -- LA regla de oro: nada se encima en una sala, sea del servicio que sea. Diferible: intercambiar
  -- y recorrer la ponen en `deferred` dentro de su transacción y la vuelven a `immediate`.
  constraint programaciones_sin_traslape exclude using gist (
    sala_id with =, tstzrange(inicio, fin, '[)') with &&
  ) where (liberada_en is null) deferrable initially immediate
);
comment on table public.programaciones_quirofano is
  'Ocupación de las salas de quirófano (0900): una fila por cirugía programada o propuesta. Nada se encima (restricción de exclusión diferible). Nunca se borra: se libera (desprogramada, suspendida, cancelada, anulada).';
-- Una programación viva por cirugía (dentro del servicio).
create unique index programaciones_cirugia_viva on public.programaciones_quirofano (servicio_id, cirugia_id)
  where liberada_en is null and cirugia_id is not null;
create unique index programaciones_cirugia_otro_viva on public.programaciones_quirofano (servicio_id, cirugia_otro_id)
  where liberada_en is null and cirugia_otro_id is not null;
create unique index programaciones_clave on public.programaciones_quirofano (servicio_id, clave_idempotencia)
  where clave_idempotencia is not null;
create index programaciones_servicio_fecha on public.programaciones_quirofano (servicio_id, fecha);
create index programaciones_unidad_fecha on public.programaciones_quirofano (unidad_id, fecha);
create index programaciones_sala_fecha on public.programaciones_quirofano (sala_id, fecha);

-- La cirugía apunta a su programación vigente (0013 la dejó sin llave a propósito). La app nunca
-- borra; «vaciar» (supabase/demo) sí borra las dos tablas, que se apuntan entre sí: al borrar la
-- programación, la cirugía solo suelta el puntero (no su servicio).
alter table public.cirugias
  add constraint cirugias_programacion_actual
    foreign key (programacion_actual_id, servicio_id) references public.programaciones_quirofano (id, servicio_id)
    on delete set null (programacion_actual_id);
create index cirugias_programacion_actual on public.cirugias (programacion_actual_id) where programacion_actual_id is not null;

-- El material de una cirugía de otro servicio (0850 dejó la columna sin llave).
alter table public.solicitudes_material
  add constraint solicitudes_material_cirugia_otro
    foreign key (cirugia_otro_id, servicio_id) references public.cirugias_otros_servicios (id, servicio_id);

-- ── 3. Cambios (solo inserción) ───────────────────────────────────────────────────────────────
create table public.programacion_cambios (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null,
  programacion_id uuid not null,
  tipo text not null check (tipo in ('programada', 'movida', 'intercambiada', 'recorrida', 'desprogramada',
                                     'suspendida', 'cancelada', 'autorizada', 'deshecha')),
  -- {sala_id, fecha, turno, inicio, fin, estado, material}
  antes jsonb check (antes is null or jsonb_typeof(antes) = 'object'),
  despues jsonb check (despues is null or jsonb_typeof(despues) = 'object'),
  tras_publicar boolean not null default false,
  tras_cierre_colegiada boolean not null default false,
  motivo text check (motivo is null or length(btrim(motivo)) between 1 and 300),
  -- Todas las filas de una misma operación (intercambio y recorrido mueven varias).
  lote uuid not null,
  -- El lote que deshizo (en una fila 'deshecha').
  deshace_lote uuid,
  por uuid references public.personal (id),
  en timestamptz not null default now(),
  -- Orden de llegada (dos cambios de la misma transacción comparten `en`): «¿hubo uno después?».
  orden bigint generated always as identity,
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (programacion_id, servicio_id) references public.programaciones_quirofano (id, servicio_id),
  check ((tipo = 'deshecha') = (deshace_lote is not null))
);
comment on table public.programacion_cambios is
  'Historial de la programación (0900): quién, cuándo, de dónde a dónde. Inmutable. Fuente de «Deshacer» (por lote) y del historial de la colegiada.';
create index programacion_cambios_programacion on public.programacion_cambios (programacion_id, en);
create index programacion_cambios_lote on public.programacion_cambios (servicio_id, lote);
create trigger inmutable before update or delete on public.programacion_cambios
  for each row execute function app.impedir_cambios();

-- ── 4. Acomodo a mano de las colas ────────────────────────────────────────────────────────────
create table public.cola_orden (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null,
  cola text not null check (cola in ('piso', 'externa')),
  estancia_id uuid,
  cirugia_id uuid,
  posicion numeric not null,
  por uuid,
  en timestamptz not null default now(),
  -- Un acomodo nuevo (o «volver al sugerido») anula el anterior; nada se borra.
  anulado_en timestamptz,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (cirugia_id, servicio_id) references public.cirugias (id, servicio_id),
  foreign key (por, servicio_id) references public.personal (id, servicio_id),
  check (num_nonnulls(estancia_id, cirugia_id) = 1),
  check ((cola = 'piso') = (estancia_id is not null))
);
comment on table public.cola_orden is
  'Acomodo a mano de las colas «Por programar» (0900). Sin filas vivas vale el orden sugerido. Nunca se borra: se anula.';
create unique index cola_orden_estancia on public.cola_orden (servicio_id, estancia_id)
  where anulado_en is null and estancia_id is not null;
create unique index cola_orden_cirugia on public.cola_orden (servicio_id, cirugia_id)
  where anulado_en is null and cirugia_id is not null;
create index cola_orden_cola on public.cola_orden (servicio_id, cola) where anulado_en is null;

-- ── Disparadores, RLS y auditoría ─────────────────────────────────────────────────────────────
create trigger tocar before update on public.programaciones_quirofano for each row execute function app.tocar_fila();
create trigger tocar before update on public.cirugias_otros_servicios for each row execute function app.tocar_fila();
create trigger tocar before update on public.cola_orden for each row execute function app.tocar_fila();

-- Unidad, servicio y a qué cirugía pertenece no cambian; lo liberado no revive.
create or replace function app.programacion_fija() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if (new.unidad_id, new.servicio_id, new.cirugia_id, new.cirugia_otro_id, new.creado_en, new.programada_en)
     is distinct from (old.unidad_id, old.servicio_id, old.cirugia_id, old.cirugia_otro_id, old.creado_en,
                       old.programada_en) then
    raise exception 'La programación no cambia de servicio ni de cirugía' using errcode = 'P0001';
  end if;
  if old.liberada_en is not null then
    raise exception 'Esa programación ya se liberó' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.programacion_fija() from public, anon, authenticated, service_role;
create trigger fija before update on public.programaciones_quirofano
  for each row execute function app.programacion_fija();

create or replace function app.cola_orden_fija() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if (new.unidad_id, new.servicio_id, new.cola, new.estancia_id, new.cirugia_id, new.posicion, new.creado_en)
     is distinct from (old.unidad_id, old.servicio_id, old.cola, old.estancia_id, old.cirugia_id, old.posicion,
                       old.creado_en)
     or old.anulado_en is not null then
    raise exception 'El acomodo de la cola no se edita: se anula y se hace otro' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.cola_orden_fija() from public, anon, authenticated, service_role;
create trigger fija before update on public.cola_orden
  for each row execute function app.cola_orden_fija();

create or replace function app.cirugia_otro_fija() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if (new.unidad_id, new.servicio_id, new.creado_en, new.capturada_en)
     is distinct from (old.unidad_id, old.servicio_id, old.creado_en, old.capturada_en)
     or old.cancelada_en is not null then
    raise exception 'La cirugía de otro servicio no cambia de hospital ni revive' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.cirugia_otro_fija() from public, anon, authenticated, service_role;
create trigger fija before update on public.cirugias_otros_servicios
  for each row execute function app.cirugia_otro_fija();

-- Señal al tema quirofano:<unidad> (0851): {sala, fecha, servicio_hospital} de la fila, sin paciente.
create trigger quirofano after insert or update on public.programaciones_quirofano
  for each row execute function app.quirofano_avisar();
create trigger quirofano after insert or update on public.cirugias_otros_servicios
  for each row execute function app.quirofano_avisar();
create trigger quirofano after insert or update on public.cola_orden
  for each row execute function app.quirofano_avisar();

do $$
declare
  t text;
begin
  foreach t in array array['programaciones_quirofano', 'programacion_cambios', 'cola_orden',
                           'cirugias_otros_servicios'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;
-- L-S (§2.2): lo propio del servicio de la sesión (jefe, suplente, médico de base, residente). Lo de
-- otros servicios se ve por funciones que no devuelven pacientes ajenos.
create policy programaciones_quirofano_leer on public.programaciones_quirofano for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));
create policy programacion_cambios_leer on public.programacion_cambios for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));
create policy cola_orden_leer on public.cola_orden for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));
-- Solo el moderador de la unidad la lee directo; los demás, por las funciones de la colegiada (Q4B).
create policy cirugias_otros_servicios_leer on public.cirugias_otros_servicios for select to authenticated
  using (unidad_id = (select app.unidad_quirofano()) and coalesce((select app.es_moderador()), false));

call auditoria.activar('public.programaciones_quirofano', '{version}');
call auditoria.activar('public.programacion_cambios');
call auditoria.activar('public.cola_orden', '{version}');
call auditoria.activar('public.cirugias_otros_servicios', '{version}');

-- ── 6. Tomar una programación y contar las vivas ──────────────────────────────────────────────
-- Reservada en el contrato (Q0) como app.programar_tomar; se llama programacion_tomar porque
-- app.programar_tomar(uuid) es de Piso (0451, toma el pendiente «Programar»). Como app.cirugia_tomar. De la unidad de la sesión y de su
-- servicio (el moderador, de cualquiera de su unidad), bloqueada y, con versión, sin cambios.
create or replace function app.programacion_tomar(p_programacion uuid, p_version integer default null)
returns public.programaciones_quirofano
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  v_servicio uuid := case when coalesce(app.ambito(), '') in ('jefe', 'personal') then app.servicio_id() end;
  v_moderador boolean := coalesce(app.es_moderador(), false);
  p public.programaciones_quirofano;
begin
  if v_unidad is null then
    raise exception 'Sin acceso a Quirófano' using errcode = '42501';
  end if;
  select * into p from public.programaciones_quirofano x
   where x.id = p_programacion and x.unidad_id = v_unidad
     and (x.servicio_id = v_servicio or v_moderador)
     for update;
  if not found then
    raise exception 'Cirugía programada no encontrada' using errcode = 'P0002';
  end if;
  if p_version is not null and p.version <> p_version then
    raise exception 'La cirugía cambió mientras la movías; vuelve a cargar'
      using errcode = '40001', hint = 'conflicto_version';
  end if;
  return p;
end $$;
revoke all on function app.programacion_tomar(uuid, integer) from public, anon, authenticated, service_role;

-- Q1 (0861) la dejó con SQL dinámico mientras la tabla no existía: misma firma y resultado.
create or replace function app.programaciones_vivas(p_unidad uuid, p_sala uuid, p_servicio_hospital uuid,
                                                    p_fecha date, p_turno public.turno_quirurgico,
                                                    p_futuras boolean) returns integer
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select count(*)::integer from public.programaciones_quirofano p
   where p_unidad is not null and p.unidad_id = p_unidad and p.liberada_en is null
     and (p_sala is null or p.sala_id = p_sala)
     and (p_servicio_hospital is null or p.servicio_hospital_id = p_servicio_hospital)
     and (p_fecha is null or p.fecha = p_fecha)
     and (p_turno is null or p.turno = p_turno)
     and (not coalesce(p_futuras, false) or p.fin > now())
$$;
revoke all on function app.programaciones_vivas(uuid, uuid, uuid, date, public.turno_quirurgico, boolean)
  from public, anon, authenticated, service_role;

-- ── 7. Huella (0871 más la programación) ──────────────────────────────────────────────────────
-- Programaciones: TODA la unidad en el rango (más un día a cada lado: el nocturno cruza la
-- medianoche). Una sala colegiada la comparten varios servicios y lo que cabe depende de todos; la
-- huella es un número, no devuelve datos. Cola y cirugías de otros servicios: tablas chicas.
create or replace function app.quirofano_version(p_desde date, p_hasta date) returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  v_servicio uuid := case when coalesce(app.ambito(), '') in ('jefe', 'personal') then app.servicio_id() end;
begin
  if v_unidad is null then
    raise exception 'Sin acceso a Quirófano' using errcode = '42501';
  end if;
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_hasta - p_desde > 62 then
    raise exception 'Rango de fechas no válido' using errcode = '22023';
  end if;
  return md5(concat_ws('|',
    v_unidad::text, p_desde::text, p_hasta::text,
    -- Material (0850): lo del servicio de la sesión (no tiene fecha propia; es una tabla chica).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.solicitudes_material x
      where x.servicio_id = v_servicio and x.unidad_id = v_unidad),
    -- El hospital (0860): configuración de la unidad.
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.quirofano_unidad x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.quirofano_turnos x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.servicios_hospital x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.salas x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.sala_servicios_permitidos x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.sala_semana_tipo x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.sala_excepciones x
      where x.unidad_id = v_unidad and x.fecha between p_desde and p_hasta),
    -- Festivos (0870): todos los cambios de la unidad (ver 0871).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.festivos x where x.unidad_id = v_unidad),
    -- Programación (0900).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.programaciones_quirofano x
      where x.unidad_id = v_unidad and x.fecha between p_desde - 1 and p_hasta + 1),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.cola_orden x where x.servicio_id = v_servicio and x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.cirugias_otros_servicios x where x.unidad_id = v_unidad)));
end $$;
revoke all on function app.quirofano_version(date, date) from public, anon, authenticated, service_role;
grant execute on function app.quirofano_version(date, date) to authenticated;
