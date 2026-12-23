-- 1245 · Programación oficial (1 de 3): la copia de cada día liberado, los anestesiólogos y las
-- piezas que las arman (docs/especificacion/quirofano-colegiada-mesa.md, «Programación oficial»;
-- maqueta aprobada por Ángel el 22-dic).
--
-- 1. public.mesa_liberaciones (inmutable): al liberar un día queda su copia con versión, hora y
--    quién. Es lo que se imprime y contra lo que se comparan los cambios; reimprimir una versión
--    saca lo mismo. La 2, 3… traen marcado lo que cambió contra la anterior.
-- 2. public.mesa_anestesiologos: el nombre por sala y turno, o de una sola cirugía. Se anula y se
--    pone otro (nunca se borra): no crea versión, sale en la siguiente impresión, y una versión ya
--    sustituida se reimprime con los que tenía.
-- 3. Piezas internas: el reloj, lo que se libera (app.oficial_paquete, con los festivos de la
--    unidad), las filas de un día (app.oficial_filas) y sus cambios (app.oficial_cambios).
--
-- Unidad y servicio: la programación oficial es de TODO el hospital. Como las otras tablas de la
-- mesa (mesa_registro, mesa_impresiones, 1150), `unidad_id` manda y `servicio_id` es el anfitrión
-- del Quirófano de la unidad (app.anfitrion_de), con llave compuesta a servicios; los únicos llevan
-- la unidad. RLS activa y forzada, sin grant: se lee y se escribe por las funciones de 1246.

create table public.mesa_liberaciones (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  -- El anfitrión del Quirófano de la unidad.
  servicio_id uuid not null,
  -- Día quirúrgico (zona de la unidad).
  fecha date not null,
  version integer not null check (version >= 1),
  -- {hospital, festivo, acumulada, por, cambios, filas: [...]}: todo lo que lleva la hoja. Desde la 2,
  -- además `procedencias` {clave: «Cama 218»}: las que tenía la versión anterior al sustituirla.
  contenido jsonb not null check (jsonb_typeof(contenido -> 'filas') = 'array'),
  -- El moderador puede ser de otro servicio: la función valida su unidad.
  liberada_por uuid not null references public.personal (id),
  liberada_en timestamptz not null,
  creado_en timestamptz not null default clock_timestamp(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  unique (unidad_id, fecha, version),
  unique (id, unidad_id)
);
comment on table public.mesa_liberaciones is
  'Programación oficial liberada (1245): una copia inmutable por día y versión, de todo el hospital (unidad_id manda; servicio_id = anfitrión, como mesa_registro y mesa_impresiones).';
create trigger inmutable before update or delete on public.mesa_liberaciones
  for each row execute function app.impedir_cambios();

create table public.mesa_anestesiologos (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null,
  fecha date not null,
  sala_id uuid not null,
  -- Nulo: cirugías fuera de turno.
  turno public.turno_quirurgico,
  -- Nula: para todo el turno. Con cirugía: solo esa (y solo mientras siga en ese lugar).
  programacion_id uuid,
  -- Vacío solo en una cirugía: «esa va en blanco» aunque el turno tenga nombre.
  nombre text not null check (nombre = btrim(nombre) and length(nombre) <= 120),
  puesto_por uuid not null references public.personal (id),
  anulado_por uuid references public.personal (id),
  anulado_en timestamptz,
  creado_en timestamptz not null default clock_timestamp(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (sala_id, unidad_id) references public.salas (id, unidad_id),
  foreign key (programacion_id, unidad_id) references public.programaciones_quirofano (id, unidad_id),
  check (nombre <> '' or programacion_id is not null),
  check ((anulado_en is null) = (anulado_por is null)),
  unique (id, unidad_id)
);
comment on table public.mesa_anestesiologos is
  'Anestesiólogo por sala y turno o de una cirugía (1245), de todo el hospital (servicio_id = anfitrión). Opcional. Nunca se borra: se anula y se pone otro.';
create unique index mesa_anestesiologos_turno on public.mesa_anestesiologos (unidad_id, fecha, sala_id, turno)
  nulls not distinct where programacion_id is null and anulado_en is null;
create unique index mesa_anestesiologos_cirugia on public.mesa_anestesiologos (unidad_id, programacion_id)
  where programacion_id is not null and anulado_en is null;
create index mesa_anestesiologos_fecha on public.mesa_anestesiologos (unidad_id, fecha);

create or replace function app.mesa_anestesiologo_fijo() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if to_jsonb(new) - 'anulado_en' - 'anulado_por' is distinct from to_jsonb(old) - 'anulado_en' - 'anulado_por'
     or old.anulado_en is not null then
    raise exception 'El anestesiólogo no se edita: se anula y se pone otro' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.mesa_anestesiologo_fijo() from public, anon, authenticated, service_role;
create trigger fija before update on public.mesa_anestesiologos
  for each row execute function app.mesa_anestesiologo_fijo();
create trigger sin_borrar before delete on public.mesa_anestesiologos
  for each row execute function app.impedir_cambios();

do $$
declare
  t text;
begin
  foreach t in array array['mesa_liberaciones', 'mesa_anestesiologos'] loop
    execute format('create trigger quirofano after insert or update on public.%I
                      for each row execute function app.quirofano_avisar()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', t);
    -- La política existe por si algún día se concede: solo moderadores de esa unidad.
    execute format('create policy %I on public.%I for select to authenticated
                      using (unidad_id = (select app.unidad_quirofano()) and coalesce((select app.es_moderador()), false))',
                   t || '_leer', t);
    execute format('call auditoria.activar(%L)', 'public.' || t);
  end loop;
end $$;

-- ── La huella de Quirófano: la de 1150 más lo liberado y los anestesiólogos ─────────────────────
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
       from public.cirugias_otros_servicios x where x.unidad_id = v_unidad),
    -- Consulta externa (0890, 0904): las solicitudes del servicio de la sesión (la cola externa).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.solicitudes_externa x
      where x.servicio_id = v_servicio and x.unidad_id = v_unidad),
    -- Cierre y suspensión (0942): las cirugías del servicio con programación en el rango (cerrar no
    -- cambia la programación viva) y sus suspensiones (la pestaña «Suspendidas»).
    (select count(*) || '.' || coalesce(sum(hashtext(c.xmin::text)::bigint), 0)
       from public.cirugias c
      where c.servicio_id = v_servicio and c.unidad_id = v_unidad
        and exists (select from public.programaciones_quirofano p
                     where p.cirugia_id = c.id and p.servicio_id = v_servicio
                       and p.fecha between p_desde - 1 and p_hasta + 1)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.cirugia_suspensiones x
      where x.servicio_id = v_servicio and x.unidad_id = v_unidad),
    -- Publicar (0930, Q3A; 0942 lo había dejado fuera): lo publicado y las hojas quirúrgicas impresas
    -- del servicio en el rango.
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.publicaciones_dia x
      where x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.fecha between p_desde and p_hasta),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.impresos_quirofano x
      where x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.tipo = 'hoja_quirurgica'
        and x.fecha between p_desde and p_hasta),
    -- Urgencias (0950, Q3C; 0954): las de la última semana y las que siguen sin cerrar, con el
    -- estado de su cirugía (cerrar o suspender una urgencia cambia la cirugía, no la urgencia).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text || '/' || coalesce(
              (select c.xmin::text || c.estado::text from public.cirugias c
                where c.id = x.cirugia_id and c.servicio_id = v_servicio), ''))::bigint), 0)
       from public.cirugia_urgencias x
      where x.servicio_id = v_servicio and x.unidad_id = v_unidad
        and (x.guardia >= app.hoy_de_la_unidad(v_unidad) - 8
             or exists (select from public.cirugias c
                         where c.id = x.cirugia_id and c.servicio_id = v_servicio and c.estado = 'programada'))),
    -- Colegiada (0981, Q4A; 0984): juntas, pausas y ciclos de la unidad (tablas chicas).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.colegiada_juntas x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.colegiada_pausas x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.colegiada_ciclos x where x.unidad_id = v_unidad),
    -- La junta (0985, Q4B): compromisos, asistentes, suspendidas a mano y solicitudes de cambio de la
    -- unidad (tablas chicas; se ven en el panel y en el tablero colegiado).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.colegiada_compromisos x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.colegiada_asistencias x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.colegiada_suspendidas_mano x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.colegiada_solicitudes_cambio x where x.unidad_id = v_unidad),
    -- Las pendientes de la colegiada (1121, E4K): el cajón «Mis pendientes» del tablero.
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.colegiada_pendientes x where x.unidad_id = v_unidad),
    -- La mesa de la colegiada (1150): horarios, bloqueos, requisitos, peticiones, registro e
    -- impresiones de la unidad (tablas chicas o acotadas por fecha).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.mesa_horarios x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.mesa_bloqueos x where x.unidad_id = v_unidad and x.fecha between p_desde - 1 and p_hasta + 1),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.mesa_cirugia_datos x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.mesa_peticiones x where x.unidad_id = v_unidad and x.estado = 'pendiente'),
    (select count(*) || '.' || coalesce(max(x.orden), 0)
       from public.mesa_registro x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.mesa_impresiones x where x.unidad_id = v_unidad),
    -- Programación oficial (1245): lo liberado y los anestesiólogos (se anulan, no se borran).
    (select count(*)::text
       from public.mesa_liberaciones x where x.unidad_id = v_unidad and x.fecha between p_desde and p_hasta),
    (select count(*) || '.' || count(x.anulado_en)
       from public.mesa_anestesiologos x where x.unidad_id = v_unidad and x.fecha between p_desde and p_hasta)));
end $$;
revoke all on function app.quirofano_version(date, date) from public, anon, authenticated, service_role;
grant execute on function app.quirofano_version(date, date) to authenticated;

-- ── El reloj y lo que se libera ─────────────────────────────────────────────────────────────────
-- El único reloj de la programación oficial (las pruebas lo sustituyen aquí; nadie más lo toca).
create or replace function app.oficial_ahora(p_unidad uuid) returns timestamptz
language sql stable set search_path = pg_catalog, pg_temp as $$ select now() $$;
revoke all on function app.oficial_ahora(uuid) from public, anon, authenticated, service_role;

-- A las 14:00 de la unidad (minutos del día).
create or replace function app.oficial_minuto() returns integer
language sql immutable set search_path = pg_catalog, pg_temp as $$ select 14 * 60 $$;
revoke all on function app.oficial_minuto() from public, anon, authenticated, service_role;

-- Día hábil: lunes a viernes sin festivo vigente de la unidad.
create or replace function app.oficial_habil(p_unidad uuid, p_fecha date) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select extract(isodow from p_fecha) < 6
         and not exists (select from app.festivos_de_unidad(p_unidad, p_fecha, p_fecha))
$$;
revoke all on function app.oficial_habil(uuid, date) from public, anon, authenticated, service_role;

-- El siguiente día hábil (o el anterior, con p_paso = -1). Un puente nunca pasa de dos semanas.
create or replace function app.oficial_habil_junto(p_unidad uuid, p_fecha date, p_paso integer) returns date
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select d.f from (select p_fecha + p_paso * n as f, n from generate_series(1, 20) n) d
   where app.oficial_habil(p_unidad, d.f) order by d.n limit 1
$$;
revoke all on function app.oficial_habil_junto(uuid, date, integer) from public, anon, authenticated, service_role;

-- Lo que se libera un día hábil: de mañana al siguiente día hábil, incluido (lunes a jueves, el día
-- siguiente; viernes, sábado a lunes; con festivos, lo que haga falta). Vacío si no es hábil.
create or replace function app.oficial_paquete(p_unidad uuid, p_fecha date) returns date[]
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case when app.oficial_habil(p_unidad, p_fecha)
              then array(select x::date from generate_series(p_fecha + 1, app.oficial_habil_junto(p_unidad, p_fecha, 1),
                                                             interval '1 day') x)
              else '{}'::date[] end
$$;
revoke all on function app.oficial_paquete(uuid, date) from public, anon, authenticated, service_role;

-- El momento: hoy, la hora, el paquete a la vista y hasta qué día ya se puede liberar. Lo que un
-- moderador no liberó a tiempo se sigue pudiendo liberar después (sábado, o el mismo día).
create or replace function app.oficial_momento(p_unidad uuid)
returns table (ahora timestamptz, hoy date, minuto integer, corte date, paquete date[], hasta date)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_local timestamp;
begin
  ahora := app.oficial_ahora(p_unidad);
  v_local := ahora at time zone app.zona_horaria_unidad(p_unidad);
  hoy := v_local::date;
  minuto := (extract(epoch from v_local::time) / 60)::integer;
  if extract(epoch from v_local::time) < app.oficial_minuto() * 60 and minuto >= app.oficial_minuto() then
    minuto := app.oficial_minuto() - 1; -- 13:59:45 todavía no son las 14:00
  end if;
  -- El último día hábil cuyas 14:00 ya pasaron.
  corte := case when minuto >= app.oficial_minuto() and app.oficial_habil(p_unidad, hoy) then hoy
                else app.oficial_habil_junto(p_unidad, hoy, -1) end;
  hasta := app.oficial_habil_junto(p_unidad, corte, 1);
  paquete := app.oficial_paquete(p_unidad, hoy);
  if paquete = '{}' then
    paquete := array(select x::date from generate_series(hoy, hasta, interval '1 day') x);
  end if;
  return next;
end $$;
revoke all on function app.oficial_momento(uuid) from public, anon, authenticated, service_role;

-- ── El anestesiólogo de una cirugía en un lugar, como estaba en un momento (nulo = ahora) ──────
create or replace function app.mesa_anestesiologo_de(p_unidad uuid, p_fecha date, p_sala uuid,
                                                     p_turno public.turno_quirurgico, p_programacion uuid,
                                                     p_en timestamptz default null) returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select nullif(a.nombre, '')
    from public.mesa_anestesiologos a
   where a.unidad_id = p_unidad and a.fecha = p_fecha and a.sala_id = p_sala and a.turno is not distinct from p_turno
     and (a.programacion_id is null or a.programacion_id = p_programacion)
     and case when p_en is null then a.anulado_en is null
              else a.creado_en <= p_en and (a.anulado_en is null or a.anulado_en > p_en) end
   order by a.programacion_id is null, a.creado_en desc
   limit 1
$$;
revoke all on function app.mesa_anestesiologo_de(uuid, date, uuid, public.turno_quirurgico, uuid, timestamptz)
  from public, anon, authenticated, service_role;

-- ── Las filas de un día, como están ahora ───────────────────────────────────────────────────────
-- Todo lo confirmado de todos los servicios, en salas de la colegiada y propias. Lo que espera que
-- le autoricen un movimiento sigue en su lugar de antes. Sin urgencias: tienen su propio camino y no
-- son parte de la programación. Diagnóstico y procedimiento: código y complemento, nunca el nombre
-- del catálogo. `faltan` dice lo que va en blanco. `clave` sigue a la cirugía aunque se quite de la
-- mesa y se vuelva a poner. Los textos se ordenan con intercalación fija (`collate "C"`): igual en
-- cualquier base.
create or replace function app.oficial_filas(p_unidad uuid, p_fecha date) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with lugar as (
    select p.*,
           case when s.tipo = 'mover' then (s.propuesta -> 'de' ->> 'sala_id')::uuid else p.sala_id end as o_sala,
           case when s.tipo = 'mover' then (s.propuesta -> 'de' ->> 'fecha')::date else p.fecha end as o_fecha,
           case when s.tipo = 'mover' then (s.propuesta -> 'de' ->> 'turno')::public.turno_quirurgico else p.turno end as o_turno,
           case when s.tipo = 'mover' then (s.propuesta -> 'de' ->> 'inicio')::timestamptz else p.inicio end as o_inicio,
           case when s.tipo = 'mover' then (s.propuesta -> 'de' ->> 'fin')::timestamptz else p.fin end as o_fin
      from public.programaciones_quirofano p
      left join public.colegiada_solicitudes_cambio s
        on s.unidad_id = p.unidad_id and s.programacion_id = p.id and s.estado = 'pendiente' and s.mesa
     where p.unidad_id = p_unidad and p.liberada_en is null and p.estado = 'programada'
       and not exists (select from public.cirugias c
                        where c.id = p.cirugia_id and c.unidad_id = p.unidad_id
                          and (c.origen = 'urgencia'
                               or exists (select from public.cirugia_urgencias u
                                           where u.cirugia_id = c.id and u.servicio_id = c.servicio_id)))
  ), datos as (
    select l.id, l.o_sala, l.o_turno, l.o_inicio, l.o_fin, h.abreviatura as servicio,
           coalesce('c:' || l.cirugia_id,
                    'p:' || (select x.id from public.colegiada_pendientes x
                              where x.unidad_id = l.unidad_id and x.programacion_id = l.id),
                    'o:' || l.cirugia_otro_id) as clave,
           sa.nombre as sala, sa.orden, dueno.abreviatura as propia,
           app.mesa_procedencia((select x from public.programaciones_quirofano x where x.id = l.id)) as procedencia,
           coalesce(o.paciente_nombre, pa.nombre_completo) as paciente,
           coalesce(o.nss, pa.nss) as nss, coalesce(o.agregado, pa.agregado) as agregado,
           coalesce(o.edad::integer,
                    app.quirofano_edad(pa.id, l.o_fecha,
                                       coalesce(e.edad_al_ingreso,
                                                (select y.edad from public.solicitudes_externa y
                                                  where y.cirugia_id = c.id order by y.creado_en desc limit 1)))) as edad,
           coalesce(pa.sexo::text, substring(upper(coalesce(o.agregado, pa.agregado)) from '^[0-9]([MF])')) as sexo,
           coalesce(o.diagnostico_cie10, c.diagnostico_cie10) as cie10,
           nullif(btrim(coalesce(o.diagnostico_texto, c.diagnostico_texto)), '') as dx,
           coalesce(o.procedimiento_cie9, c.procedimiento_planeado_cie9) as cie9,
           nullif(btrim(coalesce(o.procedimiento_texto, c.procedimiento_planeado_texto)), '') as px,
           coalesce(nullif(btrim(o.cirujano_nombre), ''),
                    (select y.nombre_completo from public.personal y where y.id = c.cirujano_id)) as cirujano
      from lugar l
      join public.salas sa on sa.id = l.o_sala and sa.unidad_id = p_unidad
      left join public.servicios_hospital dueno on dueno.id = sa.fija_servicio_hospital_id and dueno.unidad_id = p_unidad
      join public.servicios_hospital h on h.id = l.servicio_hospital_id and h.unidad_id = p_unidad
      left join public.cirugias_otros_servicios o on o.id = l.cirugia_otro_id and o.unidad_id = p_unidad
      left join public.cirugias c on c.id = l.cirugia_id and c.unidad_id = p_unidad
      left join public.pacientes pa on pa.id = c.paciente_id
      left join public.estancias e on e.id = c.estancia_id and e.servicio_id = c.servicio_id
     where l.o_fecha = p_fecha
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'clave', d.clave, 'programacionId', d.id, 'salaId', d.o_sala, 'sala', d.sala, 'propiaDe', d.propia,
           'turno', d.o_turno,
           'horarioTurno', case when d.o_turno is not null then
             (select app.mesa_hhmm(x.papel0) || '–' || app.mesa_hhmm(x.papel1)
                from app.mesa_horario(p_unidad, d.o_sala, p_fecha, d.o_turno) x) end,
           'inicio', app.mesa_hhmm(app.mesa_minuto_de(p_unidad, p_fecha, d.o_inicio)),
           'fin', app.mesa_hhmm(app.mesa_minuto_de(p_unidad, p_fecha, d.o_fin) - 1),
           'servicio', d.servicio, 'procedencia', d.procedencia, 'paciente', d.paciente, 'nss', d.nss,
           'agregado', d.agregado, 'edad', d.edad, 'sexo', d.sexo, 'cie10', d.cie10, 'diagnostico', d.dx,
           'cie9', d.cie9, 'procedimiento', d.px, 'cirujano', d.cirujano,
           'faltan', to_jsonb(array_remove(array[
             case when d.cirujano is null then 'cirujano' end, case when d.cie10 is null then 'CIE-10' end,
             case when d.cie9 is null then 'CIE-9' end, case when d.dx is null then 'diagnóstico' end,
             case when d.px is null then 'procedimiento' end, case when d.procedencia is null then 'cama' end,
             case when d.nss is null then 'afiliación' end, case when d.agregado is null then 'agregado' end,
             case when d.edad is null then 'edad' end, case when d.sexo is null then 'sexo' end], null)))
         order by d.orden, d.sala collate "C", d.o_turno nulls last, d.o_inicio, d.id), '[]'::jsonb)
    from datos d
$$;
revoke all on function app.oficial_filas(uuid, date) from public, anon, authenticated, service_role;

-- ── Qué cambió contra la última copia ───────────────────────────────────────────────────────────
-- «Sala 2, vespertino, 15:00–16:29» (mañana, tarde, noche en fin de semana, como la hoja).
create or replace function app.oficial_lugar(f jsonb, p_fecha date) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select concat_ws(', ', f ->> 'sala',
           case when extract(isodow from p_fecha) >= 6
                then case f ->> 'turno' when 'matutino' then 'mañana' when 'vespertino' then 'tarde' when 'nocturno' then 'noche' end
                else f ->> 'turno' end,
           (f ->> 'inicio') || '–' || (f ->> 'fin'))
$$;
revoke all on function app.oficial_lugar(jsonb, date) from public, anon, authenticated, service_role;

-- → [{clave, tipo: nueva | cambio | quitada, paciente, de, a, fila}] · `de` y `a`: antes y ahora en
-- llano («cirujano Dr. X; Sala 2…»); `fila`: la de antes, en las que ya no van. La edad, el
-- anestesiólogo y la procedencia (cama o externo; Ángel, 23-dic) no cuentan como cambio.
create or replace function app.oficial_cambios(p_antes jsonb, p_hoy jsonb, p_fecha date) returns jsonb
language sql stable set search_path = pg_catalog, pg_temp as $$
  with a as (select x ->> 'clave' as clave, x as f, n from jsonb_array_elements(p_antes) with ordinality t (x, n)
              where coalesce(x -> 'marca' ->> 'tipo', '') <> 'quitada'),
       h as (select x ->> 'clave' as clave, x as f, n from jsonb_array_elements(p_hoy) with ordinality t (x, n)),
       pares as (
    select coalesce(a.clave, h.clave) as clave, a.f as antes, h.f as hoy, coalesce(h.n, 1000 + a.n) as orden,
           case when a.f is not null and h.f is not null then (
             select jsonb_agg(jsonb_build_array(d.de, d.a) order by d.n)
               from (select 1 as n, 'servicio ' || (a.f ->> 'servicio') as de, h.f ->> 'servicio' as a
                      where a.f ->> 'servicio' is distinct from h.f ->> 'servicio'
                     union all
                     select 0, app.oficial_lugar(a.f, p_fecha), app.oficial_lugar(h.f, p_fecha)
                      where app.oficial_lugar(a.f, p_fecha) is distinct from app.oficial_lugar(h.f, p_fecha)
                     union all
                     select 1 + c.n::integer, c.titulo || coalesce(a.f ->> c.campo, 'en blanco'), coalesce(h.f ->> c.campo, 'en blanco')
                       from (values (1, 'cirujano', 'cirujano '), (2, 'cie9', 'CIE-9 '), (3, 'procedimiento', 'procedimiento '),
                                    (4, 'cie10', 'CIE-10 '), (5, 'diagnostico', 'diagnóstico '),
                                    (6, 'paciente', 'paciente '), (7, 'nss', 'afiliación '),
                                    (8, 'agregado', 'agregado ')) c (n, campo, titulo)
                      where a.f ->> c.campo is distinct from h.f ->> c.campo) d) end as difs
      from a full join h on h.clave = a.clave
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'clave', p.clave, 'programacionId', coalesce(p.hoy, p.antes) -> 'programacionId',
           'tipo', case when p.antes is null then 'nueva' when p.hoy is null then 'quitada' else 'cambio' end,
           'paciente', coalesce(p.hoy, p.antes) -> 'paciente',
           'de', case when p.hoy is null then app.oficial_lugar(p.antes, p_fecha)
                      when p.antes is not null then (select string_agg(x ->> 0, '; ' order by n)
                                                       from jsonb_array_elements(p.difs) with ordinality t (x, n)) end,
           'a', case when p.antes is null then app.oficial_lugar(p.hoy, p_fecha)
                     when p.hoy is not null then (select string_agg(x ->> 1, '; ' order by n)
                                                    from jsonb_array_elements(p.difs) with ordinality t (x, n)) end,
           'fila', case when p.hoy is null then p.antes - 'marca' end)
         order by p.orden), '[]'::jsonb)
    from pares p
   where p.antes is null or p.hoy is null or p.difs is not null
$$;
revoke all on function app.oficial_cambios(jsonb, jsonb, date) from public, anon, authenticated, service_role;
