-- 0680 · Historial de censos (Ángel, 6 dic; docs/especificacion/origen/historial-de-censos.md).
--
-- «Si el jefe de servicio necesita ver el censo de un día en específico de hace meses, debe haber
-- una parte donde el jefe ingrese y pueda consultar censos pasados e inclusive imprimir dicho censo
-- o compartirlo en PDF. Es decir un historial de censos por día, que se ordenen por año, mes y día;
-- evidentemente ya no serán modificables, pero la app debe guardar ese snapshot del censo.»
--
-- · public.censos_diarios: UNA copia congelada del censo por servicio y día de guardia (07:00 a
--   07:00 en la zona de la unidad del servicio). `contenido` guarda los datos YA RESUELTOS que leen
--   la pantalla y el impreso del censo en ese instante (nombres, camas, diagnósticos, estados,
--   médicos, cirugías, pendientes abiertos con su texto, laboratorios, valoraciones, asignaciones,
--   prioritarios, la guardia…): las MISMAS lecturas de la app (app.censo_del_dia,
--   app.asignaciones_de_pendientes, app.solicitudes_de_pendientes, app.prioritarios,
--   app.hilos_de_valoracion, app.altas_iniciadas_vigentes y app.guardia_en), no una copia de su
--   lógica: si una cambia, la copia de mañana cambia con ella. Nada apunta a filas vivas. Sin
--   fotos ni adjuntos. `forma` numera la forma del contenido por si cambia (hoy 1).
-- · Inmutable: sin update ni delete (disparador, como app.foto_ocupacion_fija de 0244); nunca se
--   borra (la conservación la decidirá el jefe). RLS forzada: solo el jefe de ESE servicio (o su
--   suplente vigente: app.es_jefe) la lee; nadie de la app escribe.
-- · Tarea programada cada minuto, servicio por servicio (el error de uno se avisa y no detiene a
--   los demás): si en el día de guardia del servicio aún no hay copia, la toma. Así se toma a las
--   07:00 de cada unidad, sea cual sea su zona; si la tarea no corrió a esa hora, la siguiente
--   corrida la toma tarde (`tomado_en` lo dice). Nunca más de una por servicio y día (único con
--   servicio). Los días anteriores no se reconstruyen: el historial empieza con la primera copia.
--
-- Cómo lee la tarea «como el servicio» sin sesión de nadie (0680, contexto de tarea):
--   Las lecturas del censo toman el servicio de la sesión (app.servicio_id()). La tarea no tiene
--   sesión; para no copiar su lógica, app.servicio_id(), app.unidad_id() y app.ambito() aprenden un
--   último respaldo: el servicio que la TAREA fijó para SU transacción en privado.servicio_de_tarea
--   (llave: el id de la transacción, txid_current_if_assigned()). Solo una función definer sin
--   grant (app.congelar_censo) escribe ahí, y borra su fila antes de terminar; nadie de la app puede
--   escribir en privado, y una transacción ajena nunca tiene ese id. El respaldo va al FINAL del
--   coalesce: con sesión o con el jefe, nada cambia. Con él, el ámbito es 'personal' (lo que ve el
--   papel: ni «Para ti» ni permisos del jefe) y no hay persona (app.personal_actual() es null).
--   No es un parámetro de sesión (set_config): eso lo podría fijar cualquiera (ver bd-reloj.sh).

-- ── 1. Contexto de tarea ──────────────────────────────────────────────────────
create table privado.servicio_de_tarea (
  txid bigint primary key,
  servicio_id uuid not null,
  unidad_id uuid not null,
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id)
);
comment on table privado.servicio_de_tarea is
  'Servicio que una tarea programada fijó para su propia transacción (0680). Siempre vacía fuera de esa transacción.';
revoke all on privado.servicio_de_tarea from public, anon, authenticated, service_role;

-- El servicio de la tarea de ESTA transacción, o null. Sin transacción con id (una lectura de la
-- app), ni siquiera consulta la tabla.
create or replace function app.servicio_de_tarea() returns privado.servicio_de_tarea
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_txid bigint := txid_current_if_assigned();
  r privado.servicio_de_tarea;
begin
  if v_txid is null then
    return null;
  end if;
  select t.* into r from privado.servicio_de_tarea t where t.txid = v_txid;
  return r;
end $$;
revoke all on function app.servicio_de_tarea() from public, anon, authenticated, service_role;

create or replace function app.servicio_id() returns uuid
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
begin
  return coalesce((app.sesion()).servicio_id, (app.jefe()).servicio_id, (app.servicio_de_tarea()).servicio_id);
end $$;

create or replace function app.unidad_id() returns uuid
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
begin
  return coalesce((app.sesion()).unidad_id, (app.jefe()).unidad_id, (app.servicio_de_tarea()).unidad_id);
end $$;

create or replace function app.ambito() returns text
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
begin
  return coalesce((app.sesion()).ambito::text, case when app.es_jefe() then 'jefe' end,
                  case when (app.servicio_de_tarea()).servicio_id is not null then 'personal' end);
end $$;

-- ── 2. La tabla ───────────────────────────────────────────────────────────────
create table public.censos_diarios (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  -- Día de guardia (07:00 a 07:00 en la zona de la unidad) del que es la copia.
  fecha date not null,
  zona_horaria text not null,
  -- Las 07:00 de ese día en la zona de la unidad: cuándo tocaba tomarla.
  programado_para timestamptz not null,
  tomado_en timestamptz not null default now(),
  -- Forma del contenido (1: 0680).
  forma smallint not null default 1 check (forma = 1),
  servicio_nombre text not null,
  pacientes integer not null check (pacientes >= 0),
  contenido jsonb not null check (jsonb_typeof(contenido) = 'object' and contenido ? 'censo'),
  unique (servicio_id, fecha),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  check (tomado_en >= programado_para)
);
comment on table public.censos_diarios is
  'Copia congelada del censo de cada servicio y día de guardia, tomada a las 07:00 locales (0680). La escribe solo app.tomar_censos_diarios; nunca cambia ni se borra.';
create index censos_diarios_servicio_fecha on public.censos_diarios (servicio_id, fecha desc);

create or replace function app.censo_diario_fijo() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Un censo del historial no se borra' using errcode = 'P0001';
  end if;
  raise exception 'Un censo del historial no se modifica' using errcode = 'P0001';
end $$;
revoke all on function app.censo_diario_fijo() from public, anon, authenticated, service_role;
create trigger fijo before update or delete on public.censos_diarios
  for each row execute function app.censo_diario_fijo();

alter table public.censos_diarios enable row level security;
alter table public.censos_diarios force row level security;
revoke all on public.censos_diarios from anon, authenticated, service_role;
grant select on public.censos_diarios to authenticated;
create policy censos_diarios_leer on public.censos_diarios for select to authenticated
  using (servicio_id = (select app.servicio_id()) and unidad_id = (select app.unidad_id())
         and (select app.es_jefe()));

-- ── 3. Congelar el censo de un servicio ──────────────────────────────────────
-- Sin grant: la llama la tarea con un servicio que ya leyó de public.servicios. Fija el contexto
-- de tarea para su transacción, lee con las funciones de la app y lo quita.
create or replace function app.congelar_censo(p_servicio uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid;
  v jsonb;
begin
  select s.unidad_id into v_unidad from public.servicios s where s.id = p_servicio;
  if v_unidad is null then
    raise exception 'No existe el servicio' using errcode = '22023';
  end if;
  insert into privado.servicio_de_tarea (txid, servicio_id, unidad_id)
  values (txid_current(), p_servicio, v_unidad)
  on conflict (txid) do update set servicio_id = excluded.servicio_id, unidad_id = excluded.unidad_id;
  if app.servicio_id() is distinct from p_servicio then
    raise exception 'La tarea no puede leer como el servicio %', p_servicio using errcode = '42501';
  end if;
  v := jsonb_build_object(
    'censo', app.censo_del_dia(),
    'asignaciones', app.asignaciones_de_pendientes(),
    'solicitudes', app.solicitudes_de_pendientes(),
    'prioritarios', app.prioritarios(),
    'hilos', app.hilos_de_valoracion(),
    'altas', app.altas_iniciadas_vigentes(),
    'guardia', app.guardia_en(now()));
  delete from privado.servicio_de_tarea where txid = txid_current();
  return v;
end $$;
revoke all on function app.congelar_censo(uuid) from public, anon, authenticated, service_role;

-- Un servicio: si su día de guardia de ahora no tiene copia, la toma. Devuelve true si la tomó.
create or replace function app.tomar_censo_diario_servicio(p_servicio uuid) returns boolean
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid;
  v_nombre text;
  v_zona text;
  v_dia date;
  v jsonb;
  v_n integer;
begin
  select s.unidad_id, s.nombre into v_unidad, v_nombre
    from public.servicios s where s.id = p_servicio and s.activo;
  if v_unidad is null then
    return false;
  end if;
  v_zona := coalesce(app.zona_horaria_servicio(p_servicio), app.zona_horaria_de_fabrica());
  v_dia := app.dia_de_guardia_de(p_servicio, now());
  if exists (select from public.censos_diarios c where c.servicio_id = p_servicio and c.fecha = v_dia) then
    return false;
  end if;
  v := app.congelar_censo(p_servicio);
  insert into public.censos_diarios (unidad_id, servicio_id, fecha, zona_horaria, programado_para,
                                     servicio_nombre, pacientes, contenido)
  values (v_unidad, p_servicio, v_dia, v_zona, app.inicio_de_guardia(p_servicio, v_dia),
          coalesce(v -> 'censo' -> 'servicio' ->> 'nombre', v_nombre),
          jsonb_array_length(coalesce(v -> 'censo' -> 'pacientes', '[]'::jsonb)), v)
  on conflict (servicio_id, fecha) do nothing;
  get diagnostics v_n = row_count;
  return v_n > 0;
end $$;
revoke all on function app.tomar_censo_diario_servicio(uuid) from public, anon, authenticated, service_role;

-- La tarea: servicio por servicio, cada uno en su propio bloque (su error se avisa y no detiene a
-- los demás). Devuelve cuántas copias tomó.
create or replace function app.tomar_censos_diarios() returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s record;
  n integer := 0;
begin
  for s in select x.id from public.servicios x where x.activo order by x.id loop
    begin
      if app.tomar_censo_diario_servicio(s.id) then
        n := n + 1;
      end if;
    exception when others then
      raise warning 'Censo diario del servicio %: % (%)', s.id, sqlerrm, sqlstate;
    end;
  end loop;
  return n;
end $$;
revoke all on function app.tomar_censos_diarios() from public, anon, authenticated, service_role;

-- ── 4. Programación: cada minuto ──────────────────────────────────────────────
-- Cada unidad tiene su zona: la tarea corre seguido y cada servicio decide si ya son sus 07:00
-- (si su día de guardia aún no tiene copia). Fuera de esa hora, una consulta por servicio.
do $$
begin
  if not exists (select from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron no está disponible: no se programa tomar_censos_diarios (normal en el Postgres local de pruebas)';
    return;
  end if;
  create extension if not exists pg_cron;
  if not has_function_privilege('cron.schedule(text, text, text)', 'EXECUTE') then
    raise exception 'El rol % no puede ejecutar cron.schedule; concédelo antes de esta migración',
      current_user using errcode = '42501';
  end if;
  perform cron.schedule('tomar_censos_diarios', '* * * * *', 'select app.tomar_censos_diarios()');
end $$;
