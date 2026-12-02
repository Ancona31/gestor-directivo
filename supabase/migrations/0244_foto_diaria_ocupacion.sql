-- 0244 · Foto diaria de ocupación, automática (docs/indicadores/auditoria-piso-urgencias.md,
-- hallazgo 3; especificacion-grupo-a.md §4). Sin captura de nadie.
--
-- La ocupación de un mes necesita cómo estaba el servicio cada día; hasta hoy solo existía la foto
-- del instante. public.fotos_ocupacion guarda una fila por servicio y día natural (0 a 24 h en la
-- zona de la UNIDAD del servicio) con las mismas cuentas que el tablero (app.ocupacion_en, 0243:
-- una sola definición) más ingresos, egresos por tipo y días-paciente.
--
-- · Día en curso: la tarea la rehace cada hora con el estado de AHORA (en_curso = true). Es la que
--   coincide con el tablero en vivo.
-- · Día terminado: la primera corrida después de la medianoche local lo cierra con el estado al
--   terminar el día (app.ocupacion_en en las 24:00). Si eso ocurre dentro de las 2 h siguientes, la
--   cama de cada paciente y las camas censables de ahora valen para la medianoche: origen 'foto'.
--   Si la tarea no corrió (o el día es anterior a esta tabla), se reconstruye: origen
--   'reconstruida' y `aproximado` dice qué columnas usan el dato de hoy por falta de historia
--   (la cama de cada paciente, las camas censables); a cargo, en espera, fuera sin cama,
--   ingresos y egresos salen exactos de la historia.
-- · Una fila por servicio y fecha (único con servicio). Una foto cerrada no cambia; una
--   reconstruida se puede rehacer (es una estimación). Nunca se borra. RLS forzada: solo el jefe
--   de ese servicio la lee. Sin escritura desde la app: la escriben la tarea y la reconstrucción.
-- · Tarea programada servicio por servicio: el error de uno se registra como aviso y no detiene a
--   los demás. Idempotente.
-- · app.fn_reconstruir_fotos_ocupacion(desde, hasta): el jefe reconstruye días pasados de SU
--   servicio (la sesión lo dice; nada viene del cliente salvo las fechas).

create table public.fotos_ocupacion (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  fecha date not null,
  zona_horaria text not null,
  -- El instante medido: las 24:00 del día (cerrado) o la hora de la toma (en curso).
  medida_en timestamptz not null,
  tomada_en timestamptz not null default now(),
  en_curso boolean not null,
  origen text not null check (origen in ('foto', 'reconstruida')),
  aproximado text[] not null default '{}',
  camas_censables integer,
  camas_fuente text,
  pacientes integer not null,
  carga_real integer not null,
  camas_propias_ocupadas integer not null,
  en_cama_propia integer not null,
  fuera_cama_guardada integer not null,
  fuera_de_catalogo integer not null,
  prestadas integer not null,
  a_cargo_de_otro integer not null,
  a_cargo_de_otro_conserva_cama integer not null,
  esperando_cama integer not null,
  fuera_cama_liberada integer not null,
  ingresos integer not null,
  egresos integer not null,
  egresos_alta integer not null,
  egresos_defuncion integer not null,
  egresos_traslado integer not null,
  egresos_alta_voluntaria integer not null,
  -- Ingresaron y egresaron ese mismo día (un día-paciente cada uno; ninguno está a las 24:00).
  egresos_mismo_dia integer not null,
  egresos_mismo_dia_cama_propia integer not null,
  -- Días-paciente del día (carga real): a cargo a las 24:00 + egresos del mismo día.
  dias_paciente integer not null,
  actualizado_en timestamptz not null default now(),
  unique (servicio_id, fecha),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  check (not en_curso or origen = 'foto'),
  check (pacientes = en_cama_propia + fuera_cama_guardada + fuera_de_catalogo + prestadas + a_cargo_de_otro
                     + esperando_cama + fuera_cama_liberada),
  check (dias_paciente = carga_real + egresos_mismo_dia)
);
comment on table public.fotos_ocupacion is
  'Foto diaria de ocupación por servicio (0244). La escriben app.tomar_fotos_ocupacion y la reconstrucción.';

-- Nunca se borra; una foto cerrada no cambia; el día y el servicio no cambian.
create or replace function app.foto_ocupacion_fija() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Una foto de ocupación no se borra' using errcode = 'P0001';
  end if;
  if (new.unidad_id, new.servicio_id, new.fecha) is distinct from (old.unidad_id, old.servicio_id, old.fecha) then
    raise exception 'Una foto de ocupación no cambia de día ni de servicio' using errcode = 'P0001';
  end if;
  if not old.en_curso and old.origen = 'foto' then
    raise exception 'Una foto de ocupación de un día cerrado no cambia' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.foto_ocupacion_fija() from public, anon, authenticated, service_role;
create trigger fijo before update or delete on public.fotos_ocupacion
  for each row execute function app.foto_ocupacion_fija();

alter table public.fotos_ocupacion enable row level security;
alter table public.fotos_ocupacion force row level security;
revoke all on public.fotos_ocupacion from anon, authenticated, service_role;
grant select on public.fotos_ocupacion to authenticated;
create policy fotos_ocupacion_leer on public.fotos_ocupacion for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) = 'jefe');

-- ── Calcular y guardar un día ─────────────────────────────────────────────────
-- Sin grant: la llaman la tarea y la reconstrucción (security definer) con un servicio que ya
-- validaron. p_reconstruir: el día ya terminó hace tiempo (o se pide rehacerlo): 'reconstruida'.
-- Devuelve true si escribió.
create or replace function app.guardar_foto_ocupacion(p_servicio uuid, p_fecha date, p_reconstruir boolean)
returns boolean
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid;
  v_zona text;
  v_hoy date;
  v_ini timestamptz;
  v_fin timestamptz;
  v_en_curso boolean;
  v_medida timestamptz;
  v_origen text;
  o record;
  m record;
  v_aprox text[];
  v_n integer;
begin
  select s.unidad_id, u.zona_horaria into v_unidad, v_zona
    from public.servicios s join public.unidades u on u.id = s.unidad_id where s.id = p_servicio;
  if v_unidad is null then
    return false;
  end if;
  v_hoy := app.fecha_local(now(), v_zona);
  if p_fecha > v_hoy then
    raise exception 'No hay foto de un día que no ha empezado' using errcode = '22023';
  end if;
  v_ini := p_fecha::timestamp at time zone v_zona;
  v_fin := (p_fecha + 1)::timestamp at time zone v_zona;
  v_en_curso := p_fecha = v_hoy;
  v_medida := case when v_en_curso then now() else v_fin end;
  v_origen := case when not v_en_curso and (p_reconstruir or now() - v_fin > interval '2 hours')
                   then 'reconstruida' else 'foto' end;
  select * into o from app.ocupacion_en(p_servicio, case when v_en_curso then 'infinity'::timestamptz else v_fin end);
  v_aprox := case when v_origen = 'reconstruida'
                  then o.aproximado || array['egresos_mismo_dia_cama_propia'] else '{}'::text[] end;
  -- Ingresos y egresos del día (hasta ahora si está en curso), de estancias válidas.
  select count(*) filter (where x.ingreso_en >= v_ini and x.ingreso_en < v_fin) as ingresos,
         count(*) filter (where x.egreso_en >= v_ini and x.egreso_en < v_fin) as egresos,
         count(*) filter (where x.egreso_en >= v_ini and x.egreso_en < v_fin and x.egreso_tipo = 'alta') as alta,
         count(*) filter (where x.egreso_en >= v_ini and x.egreso_en < v_fin and x.egreso_tipo = 'defuncion') as defuncion,
         count(*) filter (where x.egreso_en >= v_ini and x.egreso_en < v_fin and x.egreso_tipo = 'traslado') as traslado,
         count(*) filter (where x.egreso_en >= v_ini and x.egreso_en < v_fin and x.egreso_tipo = 'alta_voluntaria') as voluntaria,
         count(*) filter (where x.egreso_en >= v_ini and x.egreso_en < v_fin and x.ingreso_en >= v_ini) as mismo_dia,
         count(*) filter (where x.egreso_en >= v_ini and x.egreso_en < v_fin and x.ingreso_en >= v_ini
                            and x.cama is not null and not x.cama_ajena
                            and app.cama_censable(x.servicio_id, x.cama) is not false) as mismo_dia_propia
    into m
    from public.estancias x
   where x.servicio_id = p_servicio and x.invalidada_en is null
     and x.egreso_tipo is distinct from 'registro_invalido'
     and ((x.ingreso_en >= v_ini and x.ingreso_en < v_fin) or (x.egreso_en >= v_ini and x.egreso_en < v_fin));
  insert into public.fotos_ocupacion as f (
    unidad_id, servicio_id, fecha, zona_horaria, medida_en, en_curso, origen, aproximado,
    camas_censables, camas_fuente, pacientes, carga_real, camas_propias_ocupadas, en_cama_propia,
    fuera_cama_guardada, fuera_de_catalogo, prestadas, a_cargo_de_otro, a_cargo_de_otro_conserva_cama,
    esperando_cama, fuera_cama_liberada, ingresos, egresos, egresos_alta, egresos_defuncion,
    egresos_traslado, egresos_alta_voluntaria, egresos_mismo_dia, egresos_mismo_dia_cama_propia,
    dias_paciente)
  values (v_unidad, p_servicio, p_fecha, v_zona, v_medida, v_en_curso, v_origen, v_aprox,
          o.camas_censables, o.camas_fuente, o.pacientes, o.carga_real, o.camas_propias_ocupadas, o.en_cama_propia,
          o.fuera_cama_guardada, o.fuera_de_catalogo, o.prestadas, o.a_cargo_de_otro, o.a_cargo_de_otro_conserva_cama,
          o.esperando_cama, o.fuera_cama_liberada, m.ingresos, m.egresos, m.alta, m.defuncion,
          m.traslado, m.voluntaria, m.mismo_dia, m.mismo_dia_propia,
          o.carga_real + m.mismo_dia)
  on conflict (servicio_id, fecha) do update
     set zona_horaria = excluded.zona_horaria, medida_en = excluded.medida_en, tomada_en = now(),
         en_curso = excluded.en_curso, origen = excluded.origen, aproximado = excluded.aproximado,
         camas_censables = excluded.camas_censables, camas_fuente = excluded.camas_fuente,
         pacientes = excluded.pacientes, carga_real = excluded.carga_real,
         camas_propias_ocupadas = excluded.camas_propias_ocupadas, en_cama_propia = excluded.en_cama_propia,
         fuera_cama_guardada = excluded.fuera_cama_guardada, fuera_de_catalogo = excluded.fuera_de_catalogo,
         prestadas = excluded.prestadas, a_cargo_de_otro = excluded.a_cargo_de_otro,
         a_cargo_de_otro_conserva_cama = excluded.a_cargo_de_otro_conserva_cama,
         esperando_cama = excluded.esperando_cama, fuera_cama_liberada = excluded.fuera_cama_liberada,
         ingresos = excluded.ingresos, egresos = excluded.egresos, egresos_alta = excluded.egresos_alta,
         egresos_defuncion = excluded.egresos_defuncion, egresos_traslado = excluded.egresos_traslado,
         egresos_alta_voluntaria = excluded.egresos_alta_voluntaria,
         egresos_mismo_dia = excluded.egresos_mismo_dia,
         egresos_mismo_dia_cama_propia = excluded.egresos_mismo_dia_cama_propia,
         dias_paciente = excluded.dias_paciente, actualizado_en = now()
   -- Se rehace el día en curso (o su cierre) y una reconstruida; una foto cerrada no se toca, ni
   -- una foto se rebaja a reconstruida.
   where f.en_curso or (f.origen = 'reconstruida' and excluded.origen = 'reconstruida')
      or (f.origen = 'reconstruida' and excluded.origen = 'foto');
  get diagnostics v_n = row_count;
  return v_n > 0;
end $$;
revoke all on function app.guardar_foto_ocupacion(uuid, date, boolean) from public, anon, authenticated, service_role;

-- Un servicio: cierra los días que faltan (hasta 31 hacia atrás, sin pasar del primer ingreso del
-- servicio) y rehace el de hoy. Devuelve cuántas filas escribió.
create or replace function app.tomar_fotos_ocupacion_servicio(p_servicio uuid) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_zona text := app.zona_horaria_servicio(p_servicio);
  v_hoy date := app.fecha_local(now(), v_zona);
  v_primero date;
  v_desde date;
  d date;
  n integer := 0;
begin
  if v_zona is null then
    return 0;
  end if;
  select app.fecha_local(min(x.ingreso_en), v_zona) into v_primero
    from public.estancias x where x.servicio_id = p_servicio;
  -- Desde el día siguiente a la última foto cerrada (o 31 días atrás).
  select coalesce(max(f.fecha) filter (where not f.en_curso) + 1, v_hoy - 31) into v_desde
    from public.fotos_ocupacion f where f.servicio_id = p_servicio;
  v_desde := greatest(v_desde, v_hoy - 31, coalesce(v_primero, v_hoy));
  d := v_desde;
  while d < v_hoy loop
    if app.guardar_foto_ocupacion(p_servicio, d, false) then
      n := n + 1;
    end if;
    d := d + 1;
  end loop;
  if app.guardar_foto_ocupacion(p_servicio, v_hoy, false) then
    n := n + 1;
  end if;
  return n;
end $$;
revoke all on function app.tomar_fotos_ocupacion_servicio(uuid) from public, anon, authenticated, service_role;

-- La tarea: servicio por servicio, cada uno en su propio bloque (su error se avisa y no detiene a
-- los demás). Devuelve cuántas filas escribió en total.
create or replace function app.tomar_fotos_ocupacion() returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s record;
  n integer := 0;
begin
  for s in select x.id from public.servicios x where x.activo order by x.id loop
    begin
      n := n + app.tomar_fotos_ocupacion_servicio(s.id);
    exception when others then
      raise warning 'Foto de ocupación del servicio %: % (%)', s.id, sqlerrm, sqlstate;
    end;
  end loop;
  return n;
end $$;
revoke all on function app.tomar_fotos_ocupacion() from public, anon, authenticated, service_role;

-- El jefe reconstruye días pasados de su servicio (hasta 400 días; nunca hoy ni el futuro). Lo que
-- ya es foto cerrada no se toca. Devuelve cuántos días escribió.
create or replace function app.fn_reconstruir_fotos_ocupacion(p_desde date, p_hasta date) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_hoy date;
  d date;
  n integer := 0;
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe reconstruye la ocupación' using errcode = '42501';
  end if;
  v_hoy := app.fecha_local(now(), app.zona_horaria_servicio(v_servicio));
  if p_desde is null or p_hasta is null or p_desde > p_hasta then
    raise exception 'Indica un periodo válido' using errcode = '22023';
  end if;
  if p_hasta >= v_hoy then
    raise exception 'Solo días ya terminados' using errcode = '22023';
  end if;
  if p_hasta - p_desde > 400 then
    raise exception 'A lo más 400 días' using errcode = '22023';
  end if;
  d := p_desde;
  while d <= p_hasta loop
    if app.guardar_foto_ocupacion(v_servicio, d, true) then
      n := n + 1;
    end if;
    d := d + 1;
  end loop;
  return n;
end $$;
revoke all on function app.fn_reconstruir_fotos_ocupacion(date, date) from public, anon;
grant execute on function app.fn_reconstruir_fotos_ocupacion(date, date) to authenticated;

-- ── Programación: cada hora (minuto 4) ───────────────────────────────────────
do $$
begin
  if not exists (select from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron no está disponible: no se programa tomar_fotos_ocupacion (normal en el Postgres local de pruebas)';
    return;
  end if;
  create extension if not exists pg_cron;
  if not has_function_privilege('cron.schedule(text, text, text)', 'EXECUTE') then
    raise exception 'El rol % no puede ejecutar cron.schedule; concédelo antes de esta migración',
      current_user using errcode = '42501';
  end if;
  perform cron.schedule('tomar_fotos_ocupacion', '4 * * * *', 'select app.tomar_fotos_ocupacion()');
end $$;
