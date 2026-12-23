-- 0870 · Quirófano, Q1F: festivos y días hábiles (docs/propuestas/quirofano-plan-tecnico.md §1.3
-- «festivos», §2.2, §2.3 y §7.2; docs/especificacion/quirofano-dia.md §6).
--
-- Festivos del contrato colectivo IMSS–SNTSS, cláusula 46 (docs/referencias/
-- imss-festivos-y-jornada-acumulada.md). Son de la UNIDAD (el hospital), no del servicio.
--
-- 1. De fábrica, calculados (inmutables, sin datos): app.domingo_de_pascua(anio),
--    app.n_esimo_lunes(anio, mes, n) y app.festivos_de_fabrica(anio): 1 de enero; primer lunes de
--    febrero; tercer lunes de marzo; jueves, viernes y sábado santos; 1 y 10 de mayo; 15 y 16 de
--    septiembre; tercer lunes de noviembre; 25 de diciembre; 1 de octubre cada seis años desde 2030.
--    Espejo exacto en src/lib/dominio/quirofano/festivos.ts (prueba cruzada de diez años:
--    supabase/tests/festivos_cruzada.sh y festivos.test.ts contra el mismo archivo).
-- 2. public.festivos: SOLO los cambios de la unidad sobre los de fábrica (`quitado` uno de fábrica;
--    `agregado` uno nuevo, o el nombre de uno de fábrica). Uno vigente por fecha y unidad; nunca se
--    borra: se anula (y vuelve lo de fábrica). La jornada electoral no se calcula (cambia por
--    estado): se siembra como `agregado` (federal, 2027-06-06) marcada `de_fabrica`, y el jefe la
--    quita o agrega la local.
-- 3. Lecturas: app.festivos_de(desde, hasta) y app.dias_habiles_entre(desde, hasta) (lunes a
--    viernes sin festivos vigentes de la unidad; el día `desde` no cuenta), con la unidad de la
--    sesión; sus gemelas internas reciben la unidad que ya tomó de la sesión quien las llama
--    (programar, el semáforo de 20 días hábiles de consulta externa, tareas unidad por unidad).
-- 4. Escritura: app.fn_guardar_festivo y app.fn_anular_festivo, solo el jefe y su suplente del
--    servicio anfitrión (app.puede_configurar_quirofano(), Q0). Un festivo NO bloquea programar:
--    solo se marca y se pregunta (eso lo hacen el tablero y fn_programar con estas lecturas).
--
-- Varias unidades: la tabla lleva unidad y servicio (el anfitrión) con llave compuesta; la
-- política filtra por app.unidad_quirofano(); el único vigente incluye la unidad; ninguna función
-- de la app recibe unidad ni servicio (las internas no tienen grant). Sin zona horaria: todo son
-- fechas del calendario.

-- ── 1. De fábrica ─────────────────────────────────────────────────────────────
-- Domingo de Pascua, algoritmo anónimo gregoriano (Meeus/Jones/Butcher). Todo positivo: la división
-- entera de Postgres es la misma que Math.floor del espejo en TS.
create or replace function app.domingo_de_pascua(p_anio integer) returns date
language plpgsql immutable strict set search_path = pg_catalog, pg_temp as $$
declare
  a integer := p_anio % 19;
  b integer := p_anio / 100;
  c integer := p_anio % 100;
  d integer := b / 4;
  e integer := b % 4;
  f integer := (b + 8) / 25;
  g integer := (b - f + 1) / 3;
  h integer := (19 * a + b - d - g + 15) % 30;
  i integer := c / 4;
  k integer := c % 4;
  l integer := (32 + 2 * e + 2 * i - h - k) % 7;
  m integer := (a + 11 * h + 22 * l) / 451;
begin
  if p_anio < 2000 or p_anio > 2199 then
    raise exception 'Año fuera de rango' using errcode = '22023';
  end if;
  return make_date(p_anio, (h + l - 7 * m + 114) / 31, (h + l - 7 * m + 114) % 31 + 1);
end $$;
revoke all on function app.domingo_de_pascua(integer) from public, anon, authenticated, service_role;

-- El n-ésimo lunes (1 = primero) de un mes.
create or replace function app.n_esimo_lunes(p_anio integer, p_mes integer, p_n integer) returns date
language sql immutable strict set search_path = pg_catalog, pg_temp as $$
  select make_date(p_anio, p_mes, 1)
         + ((8 - extract(isodow from make_date(p_anio, p_mes, 1))::integer) % 7)
         + (p_n - 1) * 7
$$;
revoke all on function app.n_esimo_lunes(integer, integer, integer) from public, anon, authenticated, service_role;

-- Los festivos de fábrica de un año, en orden de fecha. `clave` es estable (la pantalla de
-- configuración la usa para cada renglón); `nombre`, el que se ve («Festivo · Navidad»).
create or replace function app.festivos_de_fabrica(p_anio integer)
returns table (fecha date, clave text, nombre text)
language plpgsql immutable strict set search_path = pg_catalog, pg_temp as $$
declare
  v_pascua date := app.domingo_de_pascua(p_anio);
begin
  return query
  select x.fecha, x.clave, x.nombre
    from (values
      (make_date(p_anio, 1, 1), 'ano_nuevo', 'Año nuevo'),
      (app.n_esimo_lunes(p_anio, 2, 1), 'constitucion', 'Día de la Constitución'),
      (app.n_esimo_lunes(p_anio, 3, 3), 'juarez', 'Natalicio de Benito Juárez'),
      (v_pascua - 3, 'jueves_santo', 'Jueves santo'),
      (v_pascua - 2, 'viernes_santo', 'Viernes santo'),
      (v_pascua - 1, 'sabado_santo', 'Sábado santo'),
      (make_date(p_anio, 5, 1), 'trabajo', 'Día del Trabajo'),
      (make_date(p_anio, 5, 10), 'madres', 'Día de las Madres'),
      (make_date(p_anio, 9, 15), 'grito', 'Víspera de la Independencia'),
      (make_date(p_anio, 9, 16), 'independencia', 'Día de la Independencia'),
      -- Transmisión del Poder Ejecutivo Federal: 1 de octubre cada seis años (2030, 2036…).
      (case when p_anio >= 2030 and (p_anio - 2024) % 6 = 0 then make_date(p_anio, 10, 1) end,
       'transmision', 'Transmisión del Poder Ejecutivo'),
      (app.n_esimo_lunes(p_anio, 11, 3), 'revolucion', 'Día de la Revolución'),
      (make_date(p_anio, 12, 25), 'navidad', 'Navidad')
    ) as x (fecha, clave, nombre)
   where x.fecha is not null
   order by x.fecha;
end $$;
revoke all on function app.festivos_de_fabrica(integer) from public, anon, authenticated, service_role;

-- ── 2. Los cambios de la unidad ───────────────────────────────────────────────
create table public.festivos (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  -- El servicio anfitrión del Quirófano de la unidad (plan §0.1): la unidad no tiene servicio propio.
  servicio_id uuid not null references public.servicios (id),
  fecha date not null check (fecha between date '2000-01-01' and date '2199-12-31'),
  -- El nombre que se ve; en `quitado`, el de fábrica que se quitó.
  nombre text not null check (nombre = btrim(nombre) and length(nombre) between 1 and 80),
  cambio text not null check (cambio in ('agregado', 'quitado')),
  -- Sembrado por Argus (la jornada electoral federal), no escrito por el jefe.
  de_fabrica boolean not null default false,
  anulado_en timestamptz,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id)
);
comment on table public.festivos is
  'Cambios de la unidad sobre los festivos de fábrica del contrato colectivo (Quirófano, 0870): agregados y quitados. Uno vigente por fecha. Nadie la escribe directo; nunca se borra (se anula).';
create unique index festivos_vigente on public.festivos (unidad_id, fecha) where anulado_en is null;
create index festivos_unidad_fecha on public.festivos (unidad_id, fecha);

create trigger tocar before update on public.festivos
  for each row execute function app.tocar_fila();
-- Unidad, servicio, fecha y origen no cambian; lo anulado ya no cambia.
create or replace function app.festivo_fijo() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if (new.unidad_id, new.servicio_id, new.fecha, new.de_fabrica, new.creado_en)
     is distinct from (old.unidad_id, old.servicio_id, old.fecha, old.de_fabrica, old.creado_en) then
    raise exception 'El festivo no cambia de unidad ni de fecha' using errcode = 'P0001';
  end if;
  if old.anulado_en is not null then
    raise exception 'Ese cambio de festivo ya se anuló' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.festivo_fijo() from public, anon, authenticated, service_role;
create trigger fija before update on public.festivos
  for each row execute function app.festivo_fijo();
-- El tablero (Día, Semana y Mes) marca el día: avisa por `quirofano:<unidad>` con la fecha.
create trigger quirofano after insert or update on public.festivos
  for each row execute function app.quirofano_avisar();

alter table public.festivos enable row level security;
alter table public.festivos force row level security;
revoke all on public.festivos from public, anon, authenticated, service_role;
grant select on public.festivos to authenticated;
-- L-U del plan: jefe, suplente, base, residente, colegiada y moderador de la unidad. Proveedor y
-- kiosko no tienen unidad de Quirófano.
create policy festivos_leer on public.festivos for select to authenticated
  using (unidad_id = (select app.unidad_quirofano()));
call auditoria.activar('public.festivos', '{version}');

-- ── 3. Lecturas ───────────────────────────────────────────────────────────────
-- Los festivos vigentes de una unidad entre dos fechas (inclusivas): los de fábrica, menos los
-- quitados, más los agregados (un agregado en una fecha de fábrica le cambia el nombre). Interna:
-- la unidad la pone quien llama, ya tomada de la sesión.
create or replace function app.festivos_de_unidad(p_unidad uuid, p_desde date, p_hasta date)
returns table (fecha date, nombre text)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with fabrica as (
    select f.fecha, f.nombre
      from generate_series(extract(year from p_desde)::integer, extract(year from p_hasta)::integer) as a (anio)
      cross join lateral app.festivos_de_fabrica(a.anio) f
     where f.fecha between p_desde and p_hasta
  ),
  cambios as (
    select x.fecha, x.nombre, x.cambio
      from public.festivos x
     where x.unidad_id = p_unidad and x.anulado_en is null and x.fecha between p_desde and p_hasta
  )
  select r.fecha, r.nombre
    from (select f.fecha, f.nombre from fabrica f
           where not exists (select from cambios c where c.fecha = f.fecha)
          union all
          select c.fecha, c.nombre from cambios c where c.cambio = 'agregado') r
   order by r.fecha
$$;
revoke all on function app.festivos_de_unidad(uuid, date, date) from public, anon, authenticated, service_role;

-- Días hábiles transcurridos de `desde` a `hasta`: los lunes a viernes sin festivo vigente de la
-- unidad, posteriores a `desde` y hasta `hasta` inclusive (si la manda el viernes, el lunes lleva
-- 1). 0 si `hasta` no es posterior. Interna, como la anterior.
create or replace function app.dias_habiles_entre_unidad(p_unidad uuid, p_desde date, p_hasta date)
returns integer
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with festivos as (
    select f.fecha from app.festivos_de_unidad(p_unidad, p_desde + 1, p_hasta) f where p_hasta > p_desde
  )
  select count(*)::integer
    from generate_series(p_desde + 1, p_hasta, interval '1 day') as d (dia)
    left join festivos f on f.fecha = d.dia::date
   where p_hasta > p_desde and extract(isodow from d.dia) < 6 and f.fecha is null
$$;
revoke all on function app.dias_habiles_entre_unidad(uuid, date, date) from public, anon, authenticated, service_role;

-- Rango de las lecturas de la app: a lo más diez años (la espera de consulta externa, el tablero y
-- la configuración caben de sobra).
create or replace function app.festivos_rango_valido(p_desde date, p_hasta date) returns void
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
begin
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_hasta - p_desde > 3660
     or p_desde < date '2000-01-01' or p_hasta > date '2199-12-31' then
    raise exception 'Rango de fechas no válido' using errcode = '22023';
  end if;
end $$;
revoke all on function app.festivos_rango_valido(date, date) from public, anon, authenticated, service_role;

-- Los festivos vigentes de la unidad de la sesión (tablero: «Festivo · Navidad»; programar: «Es día
-- festivo. ¿Seguro…?»). Sin unidad de Quirófano (proveedor, kiosko, sin sesión): 42501.
create or replace function app.festivos_de(p_desde date, p_hasta date)
returns table (fecha date, nombre text)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
begin
  if v_unidad is null then
    raise exception 'Sin acceso a Quirófano' using errcode = '42501';
  end if;
  perform app.festivos_rango_valido(p_desde, p_hasta);
  return query select f.fecha, f.nombre from app.festivos_de_unidad(v_unidad, p_desde, p_hasta) f;
end $$;
revoke all on function app.festivos_de(date, date) from public, anon, authenticated, service_role;
grant execute on function app.festivos_de(date, date) to authenticated;

-- Días hábiles de la unidad de la sesión (el semáforo de 20 días hábiles de consulta externa).
create or replace function app.dias_habiles_entre(p_desde date, p_hasta date) returns integer
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
begin
  if v_unidad is null then
    raise exception 'Sin acceso a Quirófano' using errcode = '42501';
  end if;
  if p_hasta is not null and p_desde is not null and p_hasta <= p_desde then
    return 0;
  end if;
  perform app.festivos_rango_valido(p_desde, p_hasta);
  return app.dias_habiles_entre_unidad(v_unidad, p_desde, p_hasta);
end $$;
revoke all on function app.dias_habiles_entre(date, date) from public, anon, authenticated, service_role;
grant execute on function app.dias_habiles_entre(date, date) to authenticated;

-- ── 4. Escritura ──────────────────────────────────────────────────────────────
-- Quita uno de fábrica (`quitado`: el nombre lo pone la base) o agrega uno (`agregado`: un día
-- nuevo, o el nombre de uno de fábrica). Una fecha tiene a lo más un cambio vigente: si ya hay
-- uno, se reemplaza, con `p_version` igual a la suya (si no, 40001: alguien más lo cambió); pedir
-- lo mismo que ya está no cambia nada. Devuelve el id del cambio vigente.
-- Solo el jefe y su suplente del servicio anfitrión. Una fecha pasada también se puede corregir
-- (cuenta para los días hábiles de una espera en curso).
create or replace function app.fn_guardar_festivo(p_fecha date, p_nombre text, p_cambio text,
                                                  p_version integer default null)
returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  v_servicio uuid := app.anfitrion_quirofano();
  v_nombre text := regexp_replace(btrim(coalesce(p_nombre, '')), '\s+', ' ', 'g');
  v_id uuid;
  x public.festivos;
begin
  if v_unidad is null or v_servicio is null or not app.puede_configurar_quirofano() then
    raise exception 'Solo el jefe del servicio anfitrión o su suplente' using errcode = '42501';
  end if;
  if p_fecha is null or p_fecha < date '2000-01-01' or p_fecha > date '2199-12-31' then
    raise exception 'La fecha no es válida' using errcode = '22023';
  end if;
  if p_cambio = 'quitado' then
    select f.nombre into v_nombre
      from app.festivos_de_fabrica(extract(year from p_fecha)::integer) f where f.fecha = p_fecha;
    if v_nombre is null then
      raise exception 'Ese día no es festivo de fábrica' using errcode = '22023';
    end if;
  elsif p_cambio = 'agregado' then
    if length(v_nombre) not between 1 and 80 then
      raise exception 'El nombre lleva de 1 a 80 letras' using errcode = '22023';
    end if;
  else
    raise exception 'Cambio no válido' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('festivos:' || v_unidad::text || ':' || p_fecha::text, 0));
  select * into x from public.festivos f
   where f.unidad_id = v_unidad and f.fecha = p_fecha and f.anulado_en is null
     for update;
  if found then
    if x.cambio = p_cambio and x.nombre = v_nombre then
      return x.id;
    end if;
    if p_version is distinct from x.version then
      raise exception 'El festivo cambió mientras lo editabas; vuelve a cargar'
        using errcode = '40001', hint = 'conflicto_version';
    end if;
    update public.festivos set cambio = p_cambio, nombre = v_nombre where id = x.id;
    return x.id;
  end if;
  insert into public.festivos (unidad_id, servicio_id, fecha, nombre, cambio)
  values (v_unidad, v_servicio, p_fecha, v_nombre, p_cambio)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function app.fn_guardar_festivo(date, text, text, integer) from public, anon, authenticated, service_role;
grant execute on function app.fn_guardar_festivo(date, text, text, integer) to authenticated;

-- Anula un cambio vigente: vuelve lo de fábrica (el quitado regresa; el agregado deja de ser
-- festivo). Solo de la unidad de la sesión; versión distinta: 40001; ya anulado o de otra
-- unidad: P0002.
create or replace function app.fn_anular_festivo(p_festivo uuid, p_version integer)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  x public.festivos;
begin
  if v_unidad is null or not app.puede_configurar_quirofano() then
    raise exception 'Solo el jefe del servicio anfitrión o su suplente' using errcode = '42501';
  end if;
  select * into x from public.festivos f
   where f.id = p_festivo and f.unidad_id = v_unidad and f.anulado_en is null
     for update;
  if not found then
    raise exception 'Ese cambio de festivo ya no está' using errcode = 'P0002';
  end if;
  if p_version is distinct from x.version then
    raise exception 'El festivo cambió mientras lo editabas; vuelve a cargar'
      using errcode = '40001', hint = 'conflicto_version';
  end if;
  update public.festivos set anulado_en = now() where id = x.id;
end $$;
revoke all on function app.fn_anular_festivo(uuid, integer) from public, anon, authenticated, service_role;
grant execute on function app.fn_anular_festivo(uuid, integer) to authenticated;

-- ── 5. Siembra de la jornada electoral ────────────────────────────────────────
-- La jornada electoral federal de 2027 (primer domingo de junio), como `agregado` de fábrica de la
-- unidad, una sola vez: si el jefe ya la anuló o puso otro cambio en esa fecha, no se toca. Interna
-- e idempotente: la llama esta migración para cada unidad con anfitrión y la llamará el estreno del
-- anfitrión desde la configuración (Q1). Sin anfitrión no hace nada. Devuelve cuántas sembró.
create or replace function app.sembrar_festivos(p_unidad uuid) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.anfitrion_de(p_unidad);
  v_n integer;
begin
  if v_servicio is null then
    return 0;
  end if;
  insert into public.festivos (unidad_id, servicio_id, fecha, nombre, cambio, de_fabrica)
  select p_unidad, v_servicio, s.fecha, s.nombre, 'agregado', true
    from (values (date '2027-06-06', 'Jornada electoral federal')) as s (fecha, nombre)
   where not exists (select from public.festivos f
                      where f.unidad_id = p_unidad and f.fecha = s.fecha
                        and (f.anulado_en is null or f.de_fabrica));
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function app.sembrar_festivos(uuid) from public, anon, authenticated, service_role;

do $$
begin
  perform app.sembrar_festivos(a.unidad_id) from privado.colegiada_anfitrion a;
end $$;
