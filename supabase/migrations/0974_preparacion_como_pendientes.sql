-- 0974 · La preparación del día previo son pendientes reales del paciente (p3; Ángel: «indicar
-- ayuno, suspender anticoagulantes, preparar para quirófano, cruzar paquetes… deben ser pendientes
-- reales del paciente, que salgan en la ficha y en modo pendientes»).
--
-- Hasta hoy «Preparar para mañana» (Resumen de piso) eran casillas de public.cirugia_preparacion,
-- un sistema aparte que no salía en la ficha ni en la lista. Ahora:
--
-- 1. Cada cirugía programada para hoy o mañana (día de guardia de la unidad) de un paciente
--    internado tiene sus pendientes de preparación, tipo «otro», nacidos por regla, sin ningún toque:
--      Indicar ayuno · Indicaciones prequirúrgicas · Antibiótico profiláctico · Preparar para
--      quirófano · Cruzar paquetes (siempre; Ángel: no todas lo requieren, pero no quiere otro clic)
--      · Suspender <anticoagulante> (solo si el paciente tiene anticoagulante registrado).
--    Se palomean (no tienen pantalla propia). Llevan datos.preparacion {cirugia_id, tarea, fecha}
--    —nunca datos.cirugia_id suelto: ese es el «Cerrar la cirugía» de Quirófano (0941, 0971)—.
--    Idempotente: regla_clave prep_<tarea>_<fecha>_<cirugía> (única por estancia, y la estancia es
--    de un solo servicio) y, además, uno abierto por cirugía y tarea.
-- 2. Si la cirugía cambia de fecha, se suspende, se cancela, se realiza o deja de estar programada,
--    los de preparación abiertos se cancelan por sistema («Retirado: …», sin delete) y, si la nueva
--    fecha es hoy o mañana, nacen los de la nueva fecha. Lo que alguien ya hizo o marcó «No aplica»
--    no se vuelve a crear; lo retirado por sistema sí, si la cirugía regresa a esa fecha.
--    Si el paciente deja de tener anticoagulante registrado, su «Suspender …» abierto se retira; si
--    lo registran, nace.
-- 3. Mecanismo, sin tocar Quirófano (app.fn_programar, fn_mover_programacion, fn_reprogramar,
--    quirofano_cambio_de_dia no cambian): disparadores PROPIOS sobre public.cirugia_preparacion (la
--    fecha que Piso ya lee: la escriben app.preparar_cirugia_interna y app.fn_preparar_cirugia),
--    sobre public.cirugias (cambio de estado) y sobre public.estancias (anticoagulante); y una tarea
--    programada cada hora, servicio por servicio, para la víspera (la fecha que ayer era «pasado
--    mañana» hoy es «mañana»).
-- 4. Las casillas de «Preparar para mañana» leen y escriben esos pendientes: app.hoy_en_el_piso
--    arma `tareas` con ellos (true hecho, false por hacer; la que no tiene pendiente no sale) y
--    app.fn_marcar_preparacion palomea (app.fn_decidir_pendiente) o deshace (app.fn_deshacer_pendiente)
--    el pendiente. Misma firma: la pantalla no cambia de llamada. Por eso valen las mismas reglas que
--    en la ficha (el médico de base asigna, no completa; deshacer, quien lo marcó en 10 minutos).
--
-- public.cirugia_preparacion se queda (no se borra ni ella ni sus datos): sigue siendo la fecha de la
-- cirugía para Piso (la escribe Quirófano por app.preparar_cirugia_interna; la leen hoy_en_el_piso,
-- entrega_de_guardia, censo_filas y los formatos). Sus casillas (ayuno_en…antibiotico_en) ya no las
-- escribe nadie y nadie las lee como fuente. Quirófano no lee las casillas (comprobado: ninguna
-- función de Quirófano menciona ayuno_en, indicaciones_en, suspender_anticoagulante_en ni
-- antibiotico_en).
--
-- Varias unidades: sin tablas nuevas. Las funciones internas reciben la cirugía y toman servicio y
-- unidad de su fila (la escribió una función que tomó el servicio de la sesión, como 0961); la tarea
-- programada recorre servicio por servicio con su propia unidad (su zona). fn_marcar_preparacion toma
-- el servicio de la sesión en su primera línea y busca todo con él.

-- ── 1. Qué tareas y con qué texto ────────────────────────────────────────────────
create function app.preparacion_tareas(e public.estancias) returns public.tarea_preparacion[]
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select array['ayuno', 'indicaciones']::public.tarea_preparacion[]
         || case when e.anticoagulante then array['suspender_anticoagulante']::public.tarea_preparacion[]
                 else array[]::public.tarea_preparacion[] end
         || array['antibiotico', 'preparar_quirofano', 'cruzar_paquetes']::public.tarea_preparacion[]
$$;
revoke all on function app.preparacion_tareas(public.estancias) from public, anon, authenticated, service_role;

create function app.preparacion_texto(t public.tarea_preparacion, e public.estancias, p_fecha date) returns text
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select left(case t
                when 'ayuno' then 'Indicar ayuno'
                when 'indicaciones' then 'Indicaciones prequirúrgicas'
                when 'suspender_anticoagulante'
                  then 'Suspender ' || coalesce(nullif(trim(e.anticoagulante_detalle), ''), 'anticoagulante')
                when 'antibiotico' then 'Antibiótico profiláctico'
                when 'preparar_quirofano' then 'Preparar para quirófano'
                when 'cruzar_paquetes' then 'Cruzar paquetes'
              end
              || ' · cirugía del '
              || (array['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'])[extract(isodow from p_fecha)::integer]
              || ' ' || extract(day from p_fecha)::integer, 300)
$$;
revoke all on function app.preparacion_texto(public.tarea_preparacion, public.estancias, date)
  from public, anon, authenticated, service_role;

create function app.preparacion_clave(t public.tarea_preparacion) returns text
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select case t when 'ayuno' then 'ayuno' when 'indicaciones' then 'indic'
                when 'suspender_anticoagulante' then 'anticoag' when 'antibiotico' then 'abx'
                when 'preparar_quirofano' then 'qx' when 'cruzar_paquetes' then 'paquetes' end
$$;
revoke all on function app.preparacion_clave(public.tarea_preparacion) from public, anon, authenticated, service_role;

-- ── 2. Asegurar los de una cirugía (crear, retirar) ──────────────────────────────
create function app.preparacion_asegurar(p_cirugia uuid) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  -- Interna (disparadores y tarea programada): servicio y unidad salen de la fila de la cirugía, que
  -- escribió una función con el servicio de la sesión; todo se busca con ese servicio.
  c public.cirugias;
  cp public.cirugia_preparacion;
  e public.estancias;
  v_hoy date;
  v_fecha text;
  v_motivo text;
  t public.tarea_preparacion;
  u public.pendientes;
  v_id uuid;
  n integer := 0;
begin
  select * into c from public.cirugias where id = p_cirugia;
  if c.id is null or c.estancia_id is null then
    return 0;
  end if;
  select * into e from public.estancias x where x.id = c.estancia_id and x.servicio_id = c.servicio_id;
  if e.id is null then
    return 0;
  end if;
  select * into cp from public.cirugia_preparacion x where x.cirugia_id = c.id and x.servicio_id = c.servicio_id;
  v_fecha := to_char(cp.fecha_cirugia, 'YYYY-MM-DD');
  v_motivo := case
    when e.egreso_en is not null or e.invalidada_en is not null then 'Retirado: el paciente egresó'
    when c.estado = 'suspendida' then 'Retirado: la cirugía se suspendió'
    when c.estado = 'cancelada' then 'Retirado: la cirugía se canceló'
    when c.estado = 'realizada' then 'Retirado: la cirugía ya se realizó'
    when c.estado <> 'programada' or cp.id is null then 'Retirado: la cirugía ya no está programada'
  end;

  -- Retirar lo que ya no toca (por sistema: cancelado, «No aplica», con el porqué).
  update public.pendientes x
     set estado = 'cancelado', cerrado_en = now(), cerrado_por = null,  -- por sistema (quien mueve
         cierre_decision = 'no_aplica',                                  -- puede ser de Quirófano)
         cierre_nota = coalesce(v_motivo,
                                case when x.datos #>> '{preparacion,fecha}' is distinct from v_fecha
                                     then 'Retirado: la cirugía cambió de fecha'
                                     else 'Retirado: ya no tiene anticoagulante registrado' end)
   where x.servicio_id = c.servicio_id and x.estancia_id = e.id and x.estado = 'abierto'
     and x.datos #>> '{preparacion,cirugia_id}' = c.id::text
     and (v_motivo is not null
          or x.datos #>> '{preparacion,fecha}' is distinct from v_fecha
          or (x.datos #>> '{preparacion,tarea}' = 'suspender_anticoagulante' and not e.anticoagulante));

  v_hoy := app.guardia_de_la_unidad(c.unidad_id, now());
  if v_motivo is not null or cp.fecha_cirugia not between v_hoy and v_hoy + 1 then
    return 0;
  end if;

  foreach t in array app.preparacion_tareas(e) loop
    -- El último eslabón de esta tarea para esta cirugía y esta fecha (el vigente si sigue abierto).
    select * into u from public.pendientes x
     where x.servicio_id = c.servicio_id and x.estancia_id = e.id
       and x.datos #>> '{preparacion,cirugia_id}' = c.id::text
       and x.datos #>> '{preparacion,tarea}' = t::text
       and x.datos #>> '{preparacion,fecha}' = v_fecha
       and not exists (select from public.pendientes y where y.anterior_id = x.id and y.servicio_id = c.servicio_id)
     order by (x.estado = 'abierto') desc, x.creado_en desc, x.id
     limit 1;
    -- Abierto, hecho o «No aplica» de alguien: nada nuevo. Solo lo retirado por sistema regresa.
    continue when u.id is not null and (u.estado = 'abierto' or coalesce(u.cierre_nota, '') not like 'Retirado: %');
    v_id := null;
    insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, regla_clave,
                                   anterior_id, datos)
    values (c.unidad_id, c.servicio_id, e.id, 'otro', app.preparacion_texto(t, e, cp.fecha_cirugia),
            case when u.id is null then 'regla' else 'cadena' end::public.origen_pendiente,
            case when u.id is null
                 then 'prep_' || app.preparacion_clave(t) || '_' || to_char(cp.fecha_cirugia, 'YYYYMMDD') || '_'
                      || left(replace(c.id::text, '-', ''), 12) end,
            u.id,
            jsonb_build_object('preparacion', jsonb_build_object('cirugia_id', c.id, 'tarea', t, 'fecha', v_fecha)))
    on conflict do nothing
    returning id into v_id;
    if v_id is not null then
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;
revoke all on function app.preparacion_asegurar(uuid) from public, anon, authenticated, service_role;
comment on function app.preparacion_asegurar(uuid) is
  'p3 (0974): crea los pendientes de preparación de una cirugía programada para hoy o mañana (día de guardia de la unidad) y retira por sistema los que ya no tocan. Idempotente.';

-- ── 3. Disparadores propios ──────────────────────────────────────────────────────
-- La fecha (la escribe Quirófano o el jefe por las funciones de siempre).
create function app.preparacion_al_cambiar_fecha() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  -- Nunca detiene la operación de quien programa (Quirófano): si algo falla, se avisa y la tarea
  -- programada lo vuelve a intentar.
  begin
    perform app.preparacion_asegurar(new.cirugia_id);
  exception when others then
    raise warning 'Preparación de la cirugía %: % (%)', new.cirugia_id, sqlerrm, sqlstate;
  end;
  return null;
end $$;
revoke all on function app.preparacion_al_cambiar_fecha() from public, anon, authenticated, service_role;
create trigger preparacion_pendientes after insert or update of fecha_cirugia, estancia_id
  on public.cirugia_preparacion
  for each row execute function app.preparacion_al_cambiar_fecha();

-- El estado de la cirugía (suspender, cancelar, realizar, regresar a la cola).
create function app.preparacion_al_cambiar_estado() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  begin
    perform app.preparacion_asegurar(new.id);
  exception when others then
    raise warning 'Preparación de la cirugía %: % (%)', new.id, sqlerrm, sqlstate;
  end;
  return null;
end $$;
revoke all on function app.preparacion_al_cambiar_estado() from public, anon, authenticated, service_role;
create trigger preparacion_pendientes after update of estado on public.cirugias
  for each row when (old.estado is distinct from new.estado)
  execute function app.preparacion_al_cambiar_estado();

-- El anticoagulante del paciente (contestar la pregunta o corregirlo).
create function app.preparacion_al_cambiar_anticoagulante() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  x record;
begin
  for x in select c.id from public.cirugias c
            where c.estancia_id = new.id and c.servicio_id = new.servicio_id and c.estado = 'programada' loop
    perform app.preparacion_asegurar(x.id);
  end loop;
  return null;
end $$;
revoke all on function app.preparacion_al_cambiar_anticoagulante() from public, anon, authenticated, service_role;
create trigger preparacion_pendientes after update of anticoagulante on public.estancias
  for each row when (old.anticoagulante is distinct from new.anticoagulante)
  execute function app.preparacion_al_cambiar_anticoagulante();

-- ── 4. La víspera: cada hora, servicio por servicio ──────────────────────────────
create function app.preparacion_del_servicio(p_servicio uuid) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  -- Interna de la tarea programada: recibe el servicio del recorrido (nunca del cliente).
  v_unidad uuid := (select s.unidad_id from public.servicios s where s.id = p_servicio);
  v_hoy date := app.guardia_de_la_unidad(v_unidad, now());
  x record;
  n integer := 0;
begin
  for x in select cp.cirugia_id from public.cirugia_preparacion cp
             join public.cirugias c on c.id = cp.cirugia_id and c.servicio_id = cp.servicio_id
            where cp.servicio_id = p_servicio and c.estado = 'programada'
              and cp.fecha_cirugia between v_hoy and v_hoy + 1 loop
    n := n + app.preparacion_asegurar(x.cirugia_id);
  end loop;
  return n;
end $$;
revoke all on function app.preparacion_del_servicio(uuid) from public, anon, authenticated, service_role;

create function app.preparar_cirugias_de_manana() returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s record;
  n integer := 0;
begin
  for s in select x.id from public.servicios x where x.activo order by x.id loop
    begin
      n := n + app.preparacion_del_servicio(s.id);
    exception when others then
      raise warning 'Preparación de mañana del servicio %: % (%)', s.id, sqlerrm, sqlstate;
    end;
  end loop;
  return n;
end $$;
revoke all on function app.preparar_cirugias_de_manana() from public, anon, authenticated, service_role;
comment on function app.preparar_cirugias_de_manana() is
  'p3 (0974): tarea programada (cada hora): los pendientes de preparación de las cirugías de hoy y mañana, servicio por servicio.';

do $$
begin
  if not exists (select from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron no está disponible: no se programa preparar_cirugias_de_manana (normal en el Postgres local de pruebas)';
    return;
  end if;
  create extension if not exists pg_cron;
  if not has_function_privilege('cron.schedule(text, text, text)', 'EXECUTE') then
    raise exception 'El rol % no puede ejecutar cron.schedule; concédelo antes de esta migración',
      current_user using errcode = '42501';
  end if;
  perform cron.schedule('preparar_cirugias_de_manana', '17 * * * *', 'select app.preparar_cirugias_de_manana()');
end $$;

-- Las cirugías de hoy y mañana que ya estaban programadas: sus pendientes desde ya.
do $$
begin
  perform app.preparar_cirugias_de_manana();
end $$;

-- ── 5. Las casillas palomean el pendiente ────────────────────────────────────────
create or replace function app.fn_marcar_preparacion(p_cirugia uuid, p_tarea public.tarea_preparacion,
                                                    p_hecho boolean default true)
returns public.cirugia_preparacion
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  r public.cirugia_preparacion;
  p public.pendientes;
begin
  select * into r from public.cirugia_preparacion where cirugia_id = p_cirugia and servicio_id = v_servicio;
  if r.id is null then
    raise exception 'La cirugía no tiene fecha de preparación' using errcode = 'P0002';
  end if;
  -- El de esta tarea para la fecha vigente: el último eslabón (abierto, o el último que se cerró).
  select * into p from public.pendientes x
   where x.servicio_id = v_servicio and x.estancia_id = r.estancia_id
     and x.datos #>> '{preparacion,cirugia_id}' = r.cirugia_id::text
     and x.datos #>> '{preparacion,tarea}' = p_tarea::text
     and x.datos #>> '{preparacion,fecha}' = to_char(r.fecha_cirugia, 'YYYY-MM-DD')
     and not exists (select from public.pendientes y where y.anterior_id = x.id and y.servicio_id = v_servicio)
   order by (x.estado = 'abierto') desc, x.creado_en desc, x.id
   limit 1;
  if p.id is null then
    raise exception 'Esa tarea no aplica a esta cirugía' using errcode = '22023';
  end if;
  if coalesce(p_hecho, true) then
    if p.estado = 'abierto' then
      perform app.fn_decidir_pendiente(p.id, 'hecho', null);
    end if;
  elsif p.estado = 'resuelto' then
    perform app.fn_deshacer_pendiente(p.id);
  end if;
  return r;
end $$;
comment on function app.fn_marcar_preparacion(uuid, public.tarea_preparacion, boolean) is
  'p3 (0974): la casilla de «Preparar para mañana» palomea (o deshace) el pendiente real de esa tarea; las reglas son las de la ficha.';

-- ── 6. «Preparar para mañana» lee los pendientes ─────────────────────────────────
do $$
declare
  d text := pg_get_functiondef('app.hoy_en_el_piso()'::regprocedure);
  viejo text := $v$             'tareas', jsonb_build_object(
               'ayuno', cp.ayuno_en is not null,
               'indicaciones', cp.indicaciones_en is not null,
               'suspender_anticoagulante', case when a.anticoagulante then cp.suspender_anticoagulante_en is not null end,
               'antibiotico', cp.antibiotico_en is not null))$v$;
  nuevo text := $v$             -- p3 (0974): los pendientes reales de la preparación (true hecho, false por hacer).
             'tareas', coalesce((
               select jsonb_object_agg(v.tarea, v.hecho)
                 from (select distinct on (x.datos #>> '{preparacion,tarea}')
                              x.datos #>> '{preparacion,tarea}' as tarea,
                              case x.estado when 'abierto' then false when 'resuelto' then true end as hecho
                         from public.pendientes x
                        where x.servicio_id = (select id from s) and x.estancia_id = a.id
                          and x.datos #>> '{preparacion,cirugia_id}' = cp.cirugia_id::text
                          and x.datos #>> '{preparacion,fecha}' = to_char(cp.fecha_cirugia, 'YYYY-MM-DD')
                          and not exists (select from public.pendientes y
                                           where y.anterior_id = x.id and y.servicio_id = x.servicio_id)
                        order by x.datos #>> '{preparacion,tarea}', (x.estado = 'abierto') desc, x.creado_en desc, x.id) v
                where v.hecho is not null), '{}'::jsonb))$v$;
begin
  if position(viejo in d) = 0 or position(viejo in substr(d, position(viejo in d) + 1)) > 0 then
    raise exception '0974: app.hoy_en_el_piso cambió; revisa el parche de «Preparar para mañana»';
  end if;
  execute replace(d, viejo, nuevo);
end $$;
