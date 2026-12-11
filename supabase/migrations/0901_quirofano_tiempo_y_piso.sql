-- 0901 · Quirófano (Q2A): la hora en la unidad y la integración con Piso por funciones internas
-- (docs/propuestas/quirofano-plan-tecnico.md §1.0, §1.4 «fecha/turno» y §5).
--
-- 1. Tiempo de la UNIDAD (ni un 'America/Merida' nuevo: la zona sale de unidades.zona_horaria):
--    - app.quirofano_turnos_minutos(unidad): los tres turnos en minutos del día quirúrgico (el
--      nocturno termina después de 1440). Sin quirófano estrenado, los de fábrica.
--    - app.quirofano_ubicar(unidad, instante): día quirúrgico, turno y minuto de una hora (la de 01:00
--      del nocturno es del día anterior; entre 07:00 y 08:00 no hay turno). Espejo de diaQuirurgico y
--      turnoDelMinuto (src/lib/dominio/quirofano/tiempo.ts).
--    - app.quirofano_turno_dueno(unidad, turno, minuto): el turno cuyo dueño manda en ese lugar (el
--      suyo; fuera de turno, el que empieza después).
--    - app.instante_quirofano(fecha, minuto): la app manda «día quirúrgico + minuto»; la base lo vuelve
--      instante con la zona de la unidad DE LA SESIÓN (la unidad nunca viene del cliente).
-- 2. Piso, sin tocar sus pantallas ni sus funciones:
--    - app.preparar_cirugia_interna(cirugia, fecha): el cuerpo de app.fn_preparar_cirugia (0047) sin
--      exigir jefe ni captura (la llaman solo funciones de Quirófano que ya comprobaron quién llama;
--      un moderador que mueve a un hospitalizado en la colegiada también debe poder). Fija la fecha en
--      cirugia_preparacion (borra las tareas del día previo si cambia) y pasa la estancia a
--      «Programado». app.fn_preparar_cirugia queda como está (Piso la sigue usando igual).
--    - app.soltar_programado(estancia): si ya no le queda cirugía programada, sale de «Programado»
--      (estado_derivado no saca a nadie de ahí, 0640) y app.recalcular_estado lo deja donde diga su
--      protocolo; «Programar» renace solo. La usan desprogramar, suspender y cancelar.
--    - app.cirugia_programada_de(estancia): {fecha, turno, orden, inicio, texto} con texto «3 de
--      diciembre, turno matutino, primera hora» (espejo de nombre-cirugia.ts). Lo lee Piso (encargo E1).
--
-- Varias unidades: lo interno recibe la unidad que ya tomó de la sesión la función que llama; lo que
-- ejecuta authenticated toma la unidad o el servicio de la sesión en su primera línea.

-- ── 1. Tiempo de la unidad ─────────────────────────────────────────────────────────────────────
create or replace function app.quirofano_turnos_minutos(p_unidad uuid)
returns table (turno public.turno_quirurgico, ini integer, fin integer)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with t as (
    select q.turno, q.inicio, q.fin from public.quirofano_turnos q where q.unidad_id = p_unidad
    union all
    select f.turno, f.inicio, f.fin from app.turnos_quirofano_de_fabrica() f
     where not exists (select from public.quirofano_turnos q where q.unidad_id = p_unidad)
  )
  select t.turno,
         (extract(hour from t.inicio) * 60 + extract(minute from t.inicio))::integer,
         (extract(hour from t.fin) * 60 + extract(minute from t.fin))::integer
           + case when t.fin <= t.inicio then 1440 else 0 end
    from t
   order by t.turno
$$;
revoke all on function app.quirofano_turnos_minutos(uuid) from public, anon, authenticated, service_role;

create or replace function app.quirofano_ubicar(p_unidad uuid, p_instante timestamptz)
returns table (fecha date, turno public.turno_quirurgico, minuto integer)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_local timestamp := p_instante at time zone app.zona_horaria_unidad(p_unidad);
  v_dia date := v_local::date;
  v_min integer := (extract(hour from v_local) * 60 + extract(minute from v_local))::integer;
  v_turno public.turno_quirurgico;
begin
  select t.turno into v_turno from app.quirofano_turnos_minutos(p_unidad) t
   where v_min >= t.ini and v_min < t.fin order by t.turno limit 1;
  if v_turno is not null then
    return query select v_dia, v_turno, v_min;
    return;
  end if;
  -- La de madrugada del nocturno es del día quirúrgico anterior.
  select t.turno into v_turno from app.quirofano_turnos_minutos(p_unidad) t
   where v_min + 1440 >= t.ini and v_min + 1440 < t.fin order by t.turno limit 1;
  if v_turno is not null then
    return query select v_dia - 1, v_turno, v_min + 1440;
    return;
  end if;
  return query select v_dia, null::public.turno_quirurgico, v_min;
end $$;
revoke all on function app.quirofano_ubicar(uuid, timestamptz) from public, anon, authenticated, service_role;

create or replace function app.quirofano_turno_dueno(p_unidad uuid, p_turno public.turno_quirurgico,
                                                     p_minuto integer) returns public.turno_quirurgico
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(p_turno, (select t.turno from app.quirofano_turnos_minutos(p_unidad) t
                             where t.ini > p_minuto order by t.ini limit 1))
$$;
revoke all on function app.quirofano_turno_dueno(uuid, public.turno_quirurgico, integer)
  from public, anon, authenticated, service_role;

-- Instante de un minuto de un día quirúrgico en la zona de la unidad dada (interna).
create or replace function app.instante_en_unidad(p_unidad uuid, p_fecha date, p_minuto integer)
returns timestamptz
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select (p_fecha::timestamp + make_interval(mins => p_minuto)) at time zone app.zona_horaria_unidad(p_unidad)
$$;
revoke all on function app.instante_en_unidad(uuid, date, integer) from public, anon, authenticated, service_role;

create or replace function app.instante_quirofano(p_fecha date, p_minuto integer) returns timestamptz
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
begin
  if v_unidad is null then
    raise exception 'Sin acceso a Quirófano' using errcode = '42501';
  end if;
  if p_fecha is null or p_minuto is null or p_minuto < 0 or p_minuto >= 2880 then
    raise exception 'Hora no válida' using errcode = '22023';
  end if;
  return app.instante_en_unidad(v_unidad, p_fecha, p_minuto);
end $$;
revoke all on function app.instante_quirofano(date, integer) from public, anon, authenticated, service_role;
grant execute on function app.instante_quirofano(date, integer) to authenticated;

-- ── 2. Piso ────────────────────────────────────────────────────────────────────────────────────
-- El cuerpo de app.fn_preparar_cirugia (0047) sin sus comprobaciones de sesión. Interna.
create or replace function app.preparar_cirugia_interna(p_cirugia uuid, p_fecha date)
returns public.cirugia_preparacion
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c public.cirugias;
  e public.estancias;
  r public.cirugia_preparacion;
begin
  select * into c from public.cirugias where id = p_cirugia;
  if c.id is null then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  if c.estado <> 'programada' or c.estancia_id is null or p_fecha is null then
    raise exception 'Solo una cirugía programada de un paciente internado' using errcode = 'P0001';
  end if;
  select * into e from public.estancias
   where id = c.estancia_id and servicio_id = c.servicio_id for update;
  if e.id is null or e.egreso_en is not null then
    -- Ya egresó: la programación sigue, Piso no tiene a quién preparar.
    return null;
  end if;
  insert into public.cirugia_preparacion (unidad_id, servicio_id, cirugia_id, estancia_id, fecha_cirugia)
  values (c.unidad_id, c.servicio_id, c.id, e.id, p_fecha)
  on conflict (cirugia_id) do nothing
  returning * into r;
  if r.id is null then
    update public.cirugia_preparacion
       set fecha_cirugia = p_fecha, ayuno_en = null, ayuno_por = null, indicaciones_en = null, indicaciones_por = null,
           suspender_anticoagulante_en = null, suspender_anticoagulante_por = null,
           antibiotico_en = null, antibiotico_por = null
     where cirugia_id = c.id and fecha_cirugia <> p_fecha;
    select * into r from public.cirugia_preparacion where cirugia_id = c.id;
  end if;
  if e.estado in ('recien_ingresado', 'listo_para_programar') then
    update public.estancias set estado = 'programado', estado_manual = false, estado_motivo = null where id = e.id;
  end if;
  return r;
end $$;
revoke all on function app.preparar_cirugia_interna(uuid, date) from public, anon, authenticated, service_role;

-- Sale de «Programado» si ya no le queda cirugía programada. Interna.
create or replace function app.soltar_programado(p_estancia uuid) returns public.estado_estancia
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias;
begin
  select * into e from public.estancias where id = p_estancia for update;
  if e.id is null or e.egreso_en is not null then
    return e.estado;
  end if;
  if exists (select from public.cirugias c
              where c.estancia_id = e.id and c.servicio_id = e.servicio_id and c.estado = 'programada') then
    return e.estado;
  end if;
  if e.estado = 'programado' then
    update public.estancias set estado = 'recien_ingresado', estado_manual = false, estado_motivo = null
     where id = e.id;
  end if;
  -- Lo deja donde diga su protocolo y hace renacer «Programar».
  return app.recalcular_estado(e.id);
end $$;
revoke all on function app.soltar_programado(uuid) from public, anon, authenticated, service_role;

-- «3 de diciembre» (espejo de fechaDiaMes, src/lib/dominio/quirofano/dia.ts).
create or replace function app.fecha_dia_mes(p_fecha date) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select extract(day from p_fecha)::integer || ' de '
         || (array['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre',
                   'octubre', 'noviembre', 'diciembre'])[extract(month from p_fecha)::integer]
$$;
revoke all on function app.fecha_dia_mes(date) from public, anon, authenticated, service_role;
grant execute on function app.fecha_dia_mes(date) to authenticated, service_role;

-- «primera», «segunda»… (espejo de ordinalFemenino, nombre-cirugia.ts).
create or replace function app.ordinal_femenino(p_indice integer) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select coalesce((array['primera', 'segunda', 'tercera', 'cuarta', 'quinta', 'sexta', 'séptima', 'octava',
                         'novena', 'décima'])[p_indice + 1], (p_indice + 1) || '.ª')
$$;
revoke all on function app.ordinal_femenino(integer) from public, anon, authenticated, service_role;
grant execute on function app.ordinal_femenino(integer) to authenticated, service_role;

-- El nombre de una programación (interna; el llamador ya la leyó dentro de su servicio). El orden
-- cuenta las vivas de la misma sala, día y turno que empiezan antes (de cualquier servicio: es un
-- número, no un dato ajeno).
create or replace function app.nombre_de_programacion(p public.programaciones_quirofano) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  u record;
  v_orden integer;
  v_ini integer;
  v_hora text;
  v_texto text;
begin
  if p.id is null then
    return null;
  end if;
  select * into u from app.quirofano_ubicar(p.unidad_id, p.inicio);
  v_hora := to_char(p.inicio at time zone app.zona_horaria_unidad(p.unidad_id), 'HH24:MI');
  select count(*)::integer into v_orden from public.programaciones_quirofano x
   where x.sala_id = p.sala_id and x.unidad_id = p.unidad_id and x.fecha = p.fecha
     and x.turno is not distinct from p.turno and x.liberada_en is null and x.inicio < p.inicio;
  select t.ini into v_ini from app.quirofano_turnos_minutos(p.unidad_id) t where t.turno = p.turno;
  v_texto := app.fecha_dia_mes(p.fecha) || ', ' || case
    when p.turno is null then 'fuera de turno, ' || v_hora
    when v_orden = 0 and u.minuto = v_ini then 'turno ' || p.turno || ', primera hora'
    else 'turno ' || p.turno || ', ' || app.ordinal_femenino(v_orden) || ' cirugía, ' || v_hora end;
  return jsonb_build_object('fecha', p.fecha, 'turno', p.turno, 'orden', v_orden, 'inicio', p.inicio,
                            'texto', v_texto);
end $$;
revoke all on function app.nombre_de_programacion(public.programaciones_quirofano)
  from public, anon, authenticated, service_role;

-- Para Piso (encargo E1): la cirugía programada de una estancia del servicio de la sesión, o nulo.
create or replace function app.cirugia_programada_de(p_estancia uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  p public.programaciones_quirofano;
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    return null;
  end if;
  select x.* into p
    from public.cirugias c
    join public.programaciones_quirofano x
      on x.cirugia_id = c.id and x.servicio_id = c.servicio_id and x.liberada_en is null
   where c.estancia_id = p_estancia and c.servicio_id = v_servicio and c.estado = 'programada'
   order by x.inicio
   limit 1;
  return app.nombre_de_programacion(p);
end $$;
revoke all on function app.cirugia_programada_de(uuid) from public, anon, authenticated, service_role;
grant execute on function app.cirugia_programada_de(uuid) to authenticated;
