-- 0930 · Quirófano, etapa 3 (Q3A): publicar el día y sus impresos — tablas y costuras
-- (docs/propuestas/quirofano-plan-tecnico.md §1.5, §2.2, §2.3 y §7.4; quirofano-dia.md §1 y §2).
--
-- 1. public.publicaciones_dia (inmutable): cada vez que el jefe o su suplente publica la
--    programación de un día queda una versión con la hoja del día ya resuelta (`contenido`) y su
--    huella. Publicar otra vez sin cambios no crea versión nueva (0931).
-- 2. public.impresos_quirofano (inmutable): cada hoja que sale (hoja del día, hoja quirúrgica…) con
--    lo que llevó impreso. No se usa formatos_emitidos: exige estancia y la externa no la tiene.
-- 3. Folio de la cirugía (cirugias.folio, 0850): consecutivo por servicio, se pone solo al
--    programarla (el código de barras de su hoja quirúrgica). Las ya programadas lo reciben aquí.
-- 4. Costura con la programación (Q2A, 0902): toda escritura de una programación toma el candado
--    COMPARTIDO de (servicio, fecha) y, si esa fecha ya se publicó, marca `cambio_tras_publicar_en`
--    y `programacion_cambios.tras_publicar`. Publicar toma el EXCLUSIVO (0931): lo que se publica
--    es lo confirmado, y nada se escribe a medias mientras tanto. Por disparadores: las funciones
--    de 0902 no se tocan.
--
-- Varias unidades: unidad y servicio obligatorios con llaves compuestas; RLS activa y forzada que
-- filtra por el servicio de la sesión; únicos con servicio; nadie escribe directo (todo por las
-- funciones de 0931); nada se borra.

-- ── 1. Publicaciones del día ──────────────────────────────────────────────────────────────────
create table public.publicaciones_dia (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null,
  -- Día quirúrgico publicado (zona de la unidad).
  fecha date not null,
  -- 1, 2, 3…: una nueva solo si cambió algo desde la anterior.
  version integer not null check (version >= 1),
  -- {fecha, cirugias: [...]} tal como se publicó (app.hoja_del_dia_contenido).
  contenido jsonb not null check (jsonb_typeof(contenido) = 'object'),
  -- md5 del contenido: «¿cambió algo?».
  huella text not null check (huella ~ '^[0-9a-f]{32}$'),
  publicada_por uuid,
  publicada_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (publicada_por, servicio_id) references public.personal (id, servicio_id),
  unique (servicio_id, fecha, version),
  unique (id, servicio_id)
);
comment on table public.publicaciones_dia is
  'Programación publicada de un día del servicio (0930): una versión por publicación con cambios, con la hoja del día ya resuelta. Inmutable.';
create index publicaciones_dia_fecha on public.publicaciones_dia (servicio_id, fecha, version desc);
create trigger inmutable before update or delete on public.publicaciones_dia
  for each row execute function app.impedir_cambios();

-- ── 2. Impresos ───────────────────────────────────────────────────────────────────────────────
create table public.impresos_quirofano (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null,
  tipo text not null check (tipo in ('hoja_dia', 'hoja_quirurgica', 'paquete_urgencia', 'acta',
                                     'anexo_acta', 'vale_material', 'concentrado_material')),
  fecha date not null,
  cirugia_id uuid,
  publicacion_id uuid,
  -- Lo que llevó impreso (la hoja del día o el renglón de la cirugía).
  contenido jsonb not null check (jsonb_typeof(contenido) = 'object'),
  emitido_por uuid,
  emitido_en timestamptz not null default now(),
  -- Una por impreso (las hojas quirúrgicas de un mismo pedido derivan la suya de la del pedido).
  clave_idempotencia uuid,
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (cirugia_id, servicio_id) references public.cirugias (id, servicio_id),
  foreign key (publicacion_id, servicio_id) references public.publicaciones_dia (id, servicio_id),
  foreign key (emitido_por, servicio_id) references public.personal (id, servicio_id),
  check (tipo <> 'hoja_quirurgica' or cirugia_id is not null)
);
comment on table public.impresos_quirofano is
  'Impresos de Quirófano (0930): hoja del día, hojas quirúrgicas… con lo que llevaron. Inmutable.';
create unique index impresos_quirofano_clave on public.impresos_quirofano (servicio_id, clave_idempotencia)
  where clave_idempotencia is not null;
create index impresos_quirofano_fecha on public.impresos_quirofano (servicio_id, fecha, tipo);
create index impresos_quirofano_cirugia on public.impresos_quirofano (cirugia_id, emitido_en)
  where cirugia_id is not null;
create trigger inmutable before update or delete on public.impresos_quirofano
  for each row execute function app.impedir_cambios();

-- RLS (§2.2, L-S): lo propio del servicio de la sesión; nadie escribe directo.
do $$
declare
  t text;
begin
  foreach t in array array['publicaciones_dia', 'impresos_quirofano'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;
create policy publicaciones_dia_leer on public.publicaciones_dia for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));
create policy impresos_quirofano_leer on public.impresos_quirofano for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));

call auditoria.activar('public.publicaciones_dia');
call auditoria.activar('public.impresos_quirofano');

-- Señal al tema quirofano:<unidad>: publicar pone al día la banda del día en las pantallas abiertas
-- (la fila no trae sala; `fecha` y la unidad bastan, nunca el paciente).
create trigger quirofano after insert on public.publicaciones_dia
  for each row execute function app.quirofano_avisar();

-- ── 3. Folio de la cirugía ────────────────────────────────────────────────────────────────────
-- Consecutivo por servicio (único: 0850). Se pone al programarla por primera vez y no cambia.
create or replace function app.cirugia_poner_folio() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.folio is null and new.programacion_actual_id is not null then
    -- Un candado por servicio: dos programaciones a la vez no toman el mismo número.
    perform pg_advisory_xact_lock(hashtextextended('quirofano:folio:' || new.servicio_id::text, 0));
    select coalesce(max(c.folio), 0) + 1 into new.folio
      from public.cirugias c where c.servicio_id = new.servicio_id;
  end if;
  return new;
end $$;
revoke all on function app.cirugia_poner_folio() from public, anon, authenticated, service_role;
create trigger folio before insert or update of programacion_actual_id on public.cirugias
  for each row execute function app.cirugia_poner_folio();

-- Las ya programadas (antes de esta migración), en el orden en que se crearon.
with siguientes as (
  select c.id,
         coalesce((select max(x.folio) from public.cirugias x where x.servicio_id = c.servicio_id), 0)
           + row_number() over (partition by c.servicio_id order by c.creado_en, c.id) as folio
    from public.cirugias c
   where c.programacion_actual_id is not null and c.folio is null
)
update public.cirugias c set folio = s.folio from siguientes s where c.id = s.id;

-- ── 4. Costura con la programación ────────────────────────────────────────────────────────────
-- La llave del candado de publicar un día del servicio (compartido al escribir, exclusivo al publicar).
create or replace function app.candado_publicar(p_servicio uuid, p_fecha date) returns bigint
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select hashtextextended('quirofano:publicar:' || p_servicio::text || '/' || p_fecha::text, 0)
$$;
revoke all on function app.candado_publicar(uuid, date) from public, anon, authenticated, service_role;

-- Antes de escribir una programación de una cirugía del servicio: candado compartido de cada fecha
-- que toca (la de antes y la nueva) y, si alguna ya se publicó, la marca «cambió después de publicar».
-- Lo de otros servicios del hospital (cirugia_otro_id) no se publica aquí.
create or replace function app.programacion_tras_publicar() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_fechas date[] := case when tg_op = 'UPDATE' then array[old.fecha, new.fecha] else array[new.fecha] end;
  f date;
begin
  if new.cirugia_id is null then
    return new;
  end if;
  for f in select distinct x from unnest(v_fechas) x order by 1 loop
    perform pg_advisory_xact_lock_shared(app.candado_publicar(new.servicio_id, f));
  end loop;
  if tg_op = 'UPDATE'
     and (new.sala_id, new.fecha, new.inicio, new.fin, new.estado, new.liberada_en)
         is not distinct from (old.sala_id, old.fecha, old.inicio, old.fin, old.estado, old.liberada_en) then
    return new;
  end if;
  if exists (select from public.publicaciones_dia d
              where d.servicio_id = new.servicio_id and d.fecha = any (v_fechas)) then
    new.cambio_tras_publicar_en := now();
  end if;
  return new;
end $$;
revoke all on function app.programacion_tras_publicar() from public, anon, authenticated, service_role;
create trigger publicada before insert or update on public.programaciones_quirofano
  for each row execute function app.programacion_tras_publicar();

-- El historial anota si el cambio fue después de publicar (la fecha de antes o la de después).
create or replace function app.cambio_tras_publicar() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if not new.tras_publicar and exists (
       select from public.publicaciones_dia d
        where d.servicio_id = new.servicio_id
          and d.fecha in ((new.antes ->> 'fecha')::date, (new.despues ->> 'fecha')::date)) then
    new.tras_publicar := true;
  end if;
  return new;
end $$;
revoke all on function app.cambio_tras_publicar() from public, anon, authenticated, service_role;
create trigger publicada before insert on public.programacion_cambios
  for each row execute function app.cambio_tras_publicar();
