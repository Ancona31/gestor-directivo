-- 0530 · «Dar de alta» al paciente al corriente (Ángel, 4 dic;
-- docs/especificacion/origen/dar-de-alta-al-corriente.md).
--
-- «El paciente de la 230 ya completó todos sus pendientes y no hay forma de iniciar su alta.» No
-- se egresa desde el pase: se INICIA el alta con un egreso tentativo (hoy, mañana, en 3 días…) y
-- el egreso real sigue siendo el paso aparte que ya existe.
--
--  1. app.alta_bloqueos(e) / app.al_corriente(e): LA regla. Un paciente está al corriente cuando
--     está «en evolución» (guardado), no ha egresado ni está fuera de la unidad, no tiene ningún
--     pendiente abierto (de cualquier tipo: protocolo, valoración viva, programar cirugía, a cargo
--     de otro servicio…) ni una cirugía en cola o programada. Espejo exacto de `bloqueosDelAlta`
--     (src/lib/dominio/censo/alta.ts).
--  2. public.altas_iniciadas: una fila por alta iniciada (quién, cuándo, para qué fecha y el estado
--     de antes, para cancelarla). Auditada; RLS forzado por app.servicio_id(); sin escritura directa
--     ni delete. Una sola vigente por estancia. Termina sola cuando el paciente egresa o deja los
--     estados de salida por otro camino («Empeoró», «Iniciar protocolo»…) y revive si se deshace el
--     egreso.
--  3. app.fn_dar_de_alta(estancia, dias, fecha, clave): rechaza si no está al corriente (la base no
--     confía en el cliente). Para hoy: «listo para alta» (el estado de siempre). Para otro día:
--     «prealta» con su reloj en ese día a las 07:00 de la unidad (inicio del día de guardia): ese día
--     aparece solo entre las altas. No genera pendientes. Idempotente por clave. Cualquiera con
--     captura (residente, médico de base o jefe).
--  4. app.fn_cambiar_fecha_alta(alta, dias, fecha) y app.fn_cancelar_alta(alta): cambiar el día o
--     cancelar (vuelve al estado de antes). «Deshacer» es cancelar.
--  5. El reloj de la prealta (app.estancia_antes, 0016) acepta la fecha pedida por estas funciones
--     (ajuste local de la transacción); app.avanzar_prealtas no le pone «(24 h)» a un alta con fecha.
--  6. app.altas_iniciadas_vigentes(): lectura pequeña aparte, en paralelo con el censo.
--
-- Toda función security definer toma el servicio de la sesión en su primera línea
-- (app.exigir_captura o app.servicio_id) y busca solo dentro de él. Nada recibe unidad ni servicio.

-- ── 1. La regla ─────────────────────────────────────────────────────────────────
-- Lo que impide iniciar el alta, en orden; vacío = al corriente.
create or replace function app.alta_bloqueos(e public.estancias) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(b.x order by b.n), '[]'::jsonb)
    from (
      select 1 as n, jsonb_build_object('clave', 'egresado') as x where e.egreso_en is not null
      union all
      select 2, jsonb_build_object('clave', 'estado', 'estado', e.estado) where e.estado <> 'en_evolucion'
      union all
      select 3, jsonb_build_object('clave', 'pendientes', 'n', count(*))
        from public.pendientes p
       where p.estancia_id = e.id and p.servicio_id = e.servicio_id and p.estado = 'abierto'
      having count(*) > 0
      union all
      select 4, jsonb_build_object('clave', 'cirugia')
       where exists (select from public.cirugias c
                      where c.estancia_id = e.id and c.servicio_id = e.servicio_id
                        and c.estado in ('en_cola', 'programada'))
      union all
      select 5, jsonb_build_object('clave', 'fuera')
       where exists (select from public.salidas_de_unidad s
                      where s.estancia_id = e.id and s.servicio_id = e.servicio_id and s.cierre is null)
    ) b
$$;

create or replace function app.al_corriente(e public.estancias) returns boolean
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_array_length(app.alta_bloqueos(e)) = 0
$$;

-- El reloj de una prealta con fecha: ese día a las 07:00 de la unidad (inicio del día de guardia,
-- el mismo corte de la bitácora). Recibe la zona del servicio, nunca una fija.
create or replace function app.inicio_dia_alta(p_fecha date, p_zona text) returns timestamptz
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select (p_fecha + time '07:00') at time zone p_zona
$$;

-- ── 2. Las altas iniciadas ─────────────────────────────────────────────────────
create table public.altas_iniciadas (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  estancia_id uuid not null,
  -- Día de egreso tentativo (calendario de la unidad).
  fecha date not null,
  -- Cómo estaba antes (para cancelar).
  estado_previo public.estado_estancia not null,
  estado_manual_previo boolean not null,
  estado_motivo_previo text,
  clave_idempotencia uuid,
  iniciada_por uuid not null,
  iniciada_en timestamptz not null default now(),
  fecha_cambiada_en timestamptz,
  fecha_cambiada_por uuid,
  cancelada_en timestamptz,
  cancelada_por uuid,
  -- Terminó sin cancelarse: egresó, o salió de los estados de salida por otro camino.
  terminada_en timestamptz,
  terminada_como text check (terminada_como in ('egreso', 'estado')),
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (iniciada_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (fecha_cambiada_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (cancelada_por, servicio_id) references public.personal (id, servicio_id),
  check ((cancelada_en is null) = (cancelada_por is null)),
  check ((fecha_cambiada_en is null) = (fecha_cambiada_por is null)),
  check ((terminada_en is null) = (terminada_como is null)),
  check (cancelada_en is null or terminada_en is null)
);
comment on table public.altas_iniciadas is
  '«Dar de alta» al paciente al corriente (0530): quién, cuándo, para qué día y el estado de antes. Se cambia el día o se cancela; nunca se borra.';
create unique index altas_iniciadas_clave on public.altas_iniciadas (servicio_id, clave_idempotencia)
  where clave_idempotencia is not null;
-- Una sola vigente por estancia.
create unique index altas_iniciadas_vigente on public.altas_iniciadas (servicio_id, estancia_id)
  where cancelada_en is null and terminada_en is null;
create index altas_iniciadas_estancia on public.altas_iniciadas (estancia_id, iniciada_en desc);

create trigger tocar before update on public.altas_iniciadas
  for each row execute function app.tocar_fila();

-- Solo cambia: el día (vigente), cancelarse (una vez) y terminar (o revivir al deshacer el egreso).
create or replace function app.alta_iniciada_fija() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  movibles constant text[] := array['fecha', 'fecha_cambiada_en', 'fecha_cambiada_por', 'cancelada_en',
                                    'cancelada_por', 'terminada_en', 'terminada_como', 'version',
                                    'actualizado_en'];
begin
  if (to_jsonb(new) - movibles) is distinct from (to_jsonb(old) - movibles) then
    raise exception 'Un alta iniciada solo cambia de día, se cancela o termina' using errcode = 'P0001';
  end if;
  if old.cancelada_en is not null then
    raise exception 'Un alta cancelada ya no cambia' using errcode = 'P0001';
  end if;
  if old.terminada_en is not null
     and not (new.terminada_en is null and old.terminada_como = 'egreso' and new.cancelada_en is null
              and new.fecha = old.fecha) then
    raise exception 'Esa alta ya terminó' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.alta_iniciada_fija() from public, anon, authenticated, service_role;
create trigger fija before update on public.altas_iniciadas
  for each row execute function app.alta_iniciada_fija();

alter table public.altas_iniciadas enable row level security;
alter table public.altas_iniciadas force row level security;
revoke all on public.altas_iniciadas from anon, authenticated, service_role;
grant select on public.altas_iniciadas to authenticated;
create policy altas_iniciadas_leer on public.altas_iniciadas for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));
call auditoria.activar('public.altas_iniciadas', '{version}');

-- Termina sola: el paciente egresó o dejó los estados de salida por otro camino («Empeoró»,
-- «Iniciar protocolo»…). Si se deshace el egreso, la que terminó por él vuelve a estar vigente.
create or replace function app.alta_iniciada_sigue() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  salida constant public.estado_estancia[] := array['prealta', 'listo_para_alta', 'alta_demorada'];
begin
  if new.egreso_en is not null and old.egreso_en is null then
    update public.altas_iniciadas
       set terminada_en = now(), terminada_como = 'egreso'
     where estancia_id = new.id and servicio_id = new.servicio_id
       and cancelada_en is null and terminada_en is null;
  elsif new.egreso_en is null and old.egreso_en is not null then
    update public.altas_iniciadas a
       set terminada_en = null, terminada_como = null
     where a.id = (select x.id from public.altas_iniciadas x
                    where x.estancia_id = new.id and x.servicio_id = new.servicio_id
                      and x.terminada_como = 'egreso'
                    order by x.terminada_en desc limit 1)
       and new.estado = any (salida)
       and not exists (select from public.altas_iniciadas v
                        where v.estancia_id = new.id and v.servicio_id = new.servicio_id
                          and v.cancelada_en is null and v.terminada_en is null);
  elsif old.estado = any (salida) and not new.estado = any (salida) then
    update public.altas_iniciadas
       set terminada_en = now(), terminada_como = 'estado'
     where estancia_id = new.id and servicio_id = new.servicio_id
       and cancelada_en is null and terminada_en is null;
  end if;
  return null;
end $$;
revoke all on function app.alta_iniciada_sigue() from public, anon, authenticated, service_role;
create trigger alta_iniciada_sigue after update of estado, egreso_en on public.estancias
  for each row execute function app.alta_iniciada_sigue();

-- ── 5. El reloj de la prealta acepta la fecha pedida ───────────────────────────
-- Mismo cuerpo que 0016, más: si una función de esta migración fijó `app.prealta_hasta` en la
-- transacción, ese es el reloj de la prealta (entrar a prealta o cambiarle el día). Nadie más lo
-- fija; fuera de eso «el reloj no se edita a mano» sigue igual.
create or replace function app.estancia_antes() returns trigger
language plpgsql as $$
declare
  v_pedida timestamptz := nullif(current_setting('app.prealta_hasta', true), '')::timestamptz;
begin
  if tg_op = 'INSERT' then
    new.estado_desde := new.ingreso_en;
    new.grave_desde := case when new.grave then new.ingreso_en end;
    new.prealta_hasta := case when new.estado = 'prealta' then new.ingreso_en + interval '24 hours' end;
    return new;
  end if;
  if (new.paciente_id, new.servicio_id, new.unidad_id, new.clave_idempotencia)
     is distinct from (old.paciente_id, old.servicio_id, old.unidad_id, old.clave_idempotencia) then
    raise exception 'Paciente, servicio y clave de una estancia no cambian' using errcode = 'P0001';
  end if;
  if new.estado is distinct from old.estado then
    if old.egreso_en is not null or new.egreso_en is not null then
      raise exception 'Una estancia egresada no cambia de estado' using errcode = 'P0001';
    end if;
    if old.estado = 'prealta' and new.estado = 'listo_para_alta' and old.prealta_hasta <= now() then
      -- Cumplidas las 24 h: listo para alta desde que se cumplieron, no desde que alguien lo vio.
      new.estado_desde := greatest(old.prealta_hasta, old.estado_desde);
    else
      new.estado_desde := greatest(now(), old.estado_desde);
    end if;
    if new.estado = 'prealta' then
      new.prealta_hasta := coalesce(
        v_pedida,
        (select max(c.salida_quirofano) from public.cirugias c
          where c.estancia_id = new.id and c.estado <> 'cancelada' and c.salida_quirofano is not null)
          + interval '24 hours',
        now() + interval '24 hours');
    end if;
  else
    new.estado_desde := old.estado_desde;
    -- El reloj no se edita a mano (solo «Dar de alta · cambiar el día», 0530).
    new.prealta_hasta := case when new.estado = 'prealta' and v_pedida is not null then v_pedida
                              else old.prealta_hasta end;
  end if;
  if new.estado <> 'prealta' then
    new.prealta_hasta := null;  -- salir de prealta (p. ej. regresar a en evolución) cancela el reloj
  end if;
  if new.grave and not old.grave then
    new.grave_desde := now();
  elsif not new.grave then
    new.grave_desde := null;
  end if;
  return new;
end $$;

-- Prealtas cumplidas → listo para alta (tarea programada de 0017, sin cambios de horario). Un alta
-- iniciada con fecha conserva su motivo («Se inició el alta»), no «Prealta cumplida (24 h)».
create or replace function app.avanzar_prealtas() returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare n integer;
begin
  update public.estancias e
     set estado = 'listo_para_alta', estado_manual = true,
         estado_motivo = case
                           when exists (select from public.altas_iniciadas a
                                         where a.estancia_id = e.id and a.servicio_id = e.servicio_id
                                           and a.cancelada_en is null and a.terminada_en is null)
                             then e.estado_motivo
                           else 'Prealta cumplida (24 h)'
                         end
   where e.estado = 'prealta' and e.prealta_hasta <= now() and e.egreso_en is null;
  get diagnostics n = row_count;
  return n;
end $$;

-- ── 3. Dar de alta ─────────────────────────────────────────────────────────────
-- El día pedido: `dias` (0 hoy, 1 mañana…) o una fecha; desde hoy y hasta 30 días.
create or replace function app.alta_fecha_pedida(p_hoy date, p_dias integer, p_fecha date) returns date
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare v date := coalesce(p_fecha, p_hoy + p_dias);
begin
  if v is null or v < p_hoy or v > p_hoy + 30 then
    raise exception 'Elige hoy o un día de los próximos 30' using errcode = '22023';
  end if;
  return v;
end $$;

-- Pasa la estancia al estado del día pedido: hoy → listo para alta; otro día → prealta con su reloj.
-- Invoker: solo la llaman las funciones de abajo (con la estancia ya tomada en su servicio).
create or replace function app.alta_aplicar_fecha(e public.estancias, p_fecha date, p_hoy date, p_zona text)
returns public.estancias
language plpgsql set search_path = pg_catalog, public, pg_temp as $$
declare
  v_futura boolean := p_fecha > p_hoy;
begin
  perform set_config('app.prealta_hasta',
                     case when v_futura then app.inicio_dia_alta(p_fecha, p_zona)::text else '' end, true);
  update public.estancias
     set estado = case when v_futura then 'prealta'::public.estado_estancia
                       when estado in ('listo_para_alta', 'alta_demorada') then estado
                       else 'listo_para_alta' end,
         estado_manual = true,
         estado_motivo = case when v_futura or estado not in ('listo_para_alta', 'alta_demorada')
                              then 'Se inició el alta' else estado_motivo end
   where id = e.id and servicio_id = e.servicio_id
  returning * into e;
  perform set_config('app.prealta_hasta', '', true);
  return e;
end $$;

create or replace function app.alta_iniciada_json(a public.altas_iniciadas, e public.estancias, p_hoy date)
returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('alta_id', a.id, 'estancia_id', a.estancia_id, 'fecha', a.fecha,
                            'dias', a.fecha - p_hoy, 'estado', e.estado, 'prealta_hasta', e.prealta_hasta,
                            'estado_previo', a.estado_previo)
$$;

create or replace function app.fn_dar_de_alta(
  p_estancia uuid, p_dias integer default 0, p_fecha date default null, p_clave uuid default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_zona text := app.zona_horaria_servicio(v_servicio);
  v_hoy date := app.fecha_local(now(), v_zona);
  v_fecha date;
  e public.estancias;
  a public.altas_iniciadas;
  v_bloqueos jsonb;
begin
  select * into e from public.estancias where id = p_estancia and servicio_id = v_servicio;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  -- Con la estancia tomada (doble toque: el segundo espera y encuentra el primero).
  e := app.censo_tomar_estancia(e.id);
  if p_clave is not null then
    select * into a from public.altas_iniciadas where servicio_id = v_servicio and clave_idempotencia = p_clave;
    if found then
      return app.alta_iniciada_json(a, e, v_hoy) || jsonb_build_object('repetido', true);
    end if;
  end if;
  if e.invalidada_en is not null then
    raise exception 'Ese registro se retiró por error o se anuló' using errcode = 'P0001';
  end if;
  v_fecha := app.alta_fecha_pedida(v_hoy, p_dias, p_fecha);
  if exists (select from public.altas_iniciadas x
              where x.estancia_id = e.id and x.servicio_id = v_servicio
                and x.cancelada_en is null and x.terminada_en is null) then
    raise exception 'Ya tiene el alta iniciada: cambia el día o cancélala' using errcode = 'P0001',
      hint = 'alta_iniciada';
  end if;
  -- La regla, del lado de la base: nada vivo.
  v_bloqueos := app.alta_bloqueos(e);
  if jsonb_array_length(v_bloqueos) > 0 then
    if v_bloqueos @> '[{"clave": "pendientes"}]' then
      raise exception 'Este paciente todavía tiene pendientes: para darlo de alta, primero se cierran o se cancelan'
        using errcode = 'P0001', hint = 'no_al_corriente';
    elsif v_bloqueos @> '[{"clave": "cirugia"}]' then
      raise exception 'Tiene una cirugía pendiente: para darlo de alta, primero se cancela'
        using errcode = 'P0001', hint = 'no_al_corriente';
    elsif v_bloqueos @> '[{"clave": "fuera"}]' then
      raise exception 'Está fuera de la unidad: primero marca que regresó' using errcode = 'P0001',
        hint = 'no_al_corriente';
    end if;
    raise exception 'El alta se inicia a un paciente en evolución que ya no tiene nada pendiente'
      using errcode = 'P0001', hint = 'no_al_corriente';
  end if;
  insert into public.altas_iniciadas
    (unidad_id, servicio_id, estancia_id, fecha, estado_previo, estado_manual_previo, estado_motivo_previo,
     clave_idempotencia, iniciada_por)
  values (e.unidad_id, e.servicio_id, e.id, v_fecha, e.estado, e.estado_manual, e.estado_motivo, p_clave,
          app.personal_actual())
  returning * into a;
  e := app.alta_aplicar_fecha(e, v_fecha, v_hoy, v_zona);
  return app.alta_iniciada_json(a, e, v_hoy) || jsonb_build_object('repetido', false);
end $$;

-- ── 4. Cambiar el día o cancelar ───────────────────────────────────────────────
-- El alta, buscada solo en el servicio de la sesión y con su estancia tomada (invoker: la llaman
-- las funciones de abajo).
create or replace function app.alta_tomar(p_alta uuid) returns public.altas_iniciadas
language plpgsql set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  a public.altas_iniciadas;
begin
  select * into a from public.altas_iniciadas where id = p_alta and servicio_id = v_servicio;
  if a.id is null then
    raise exception 'No se encontró' using errcode = 'P0002';
  end if;
  perform app.censo_tomar_estancia(a.estancia_id);
  select * into a from public.altas_iniciadas where id = a.id for update;
  return a;
end $$;

create or replace function app.fn_cambiar_fecha_alta(p_alta uuid, p_dias integer default 0, p_fecha date default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_zona text := app.zona_horaria_servicio(v_servicio);
  v_hoy date := app.fecha_local(now(), v_zona);
  v_fecha date;
  v_anterior date;
  a public.altas_iniciadas := app.alta_tomar(p_alta);
  e public.estancias;
begin
  select * into e from public.estancias where id = a.estancia_id and servicio_id = v_servicio;
  if a.cancelada_en is not null or a.terminada_en is not null then
    raise exception 'Esa alta ya no está iniciada' using errcode = 'P0001';
  end if;
  v_fecha := app.alta_fecha_pedida(v_hoy, p_dias, p_fecha);
  v_anterior := a.fecha;
  if v_fecha <> a.fecha or (v_fecha > v_hoy) <> (e.estado = 'prealta') then
    update public.altas_iniciadas
       set fecha = v_fecha, fecha_cambiada_en = now(), fecha_cambiada_por = app.personal_actual()
     where id = a.id
    returning * into a;
    e := app.alta_aplicar_fecha(e, v_fecha, v_hoy, v_zona);
  end if;
  return app.alta_iniciada_json(a, e, v_hoy) || jsonb_build_object('fecha_anterior', v_anterior);
end $$;

create or replace function app.fn_cancelar_alta(p_alta uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  a public.altas_iniciadas := app.alta_tomar(p_alta);
  e public.estancias;
begin
  if a.cancelada_en is not null then
    select * into e from public.estancias where id = a.estancia_id and servicio_id = v_servicio;
    return jsonb_build_object('alta_id', a.id, 'estado', e.estado, 'repetido', true);
  end if;
  if a.terminada_en is not null then
    raise exception 'Esa alta ya no está iniciada' using errcode = 'P0001';
  end if;
  -- Primero se cancela (así el disparador no la da por terminada) y luego vuelve el estado de antes.
  update public.altas_iniciadas set cancelada_en = now(), cancelada_por = app.personal_actual()
   where id = a.id;
  update public.estancias
     set estado = a.estado_previo, estado_manual = a.estado_manual_previo, estado_motivo = a.estado_motivo_previo
   where id = a.estancia_id and servicio_id = v_servicio
     and estado in ('prealta', 'listo_para_alta', 'alta_demorada');
  perform app.recalcular_estado(a.estancia_id);
  select * into e from public.estancias where id = a.estancia_id and servicio_id = v_servicio;
  return jsonb_build_object('alta_id', a.id, 'estado', e.estado, 'repetido', false);
end $$;

-- ── 6. Lectura ─────────────────────────────────────────────────────────────────
-- Lectura pequeña aparte (no toca app.censo_filas), en paralelo con el censo, como
-- app.solicitudes_de_pendientes (0401). `dias` sale del calendario de la unidad.
create or replace function app.altas_iniciadas_vigentes() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_hoy date;
begin
  if v_servicio is null then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  if coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    return '[]'::jsonb;
  end if;
  v_hoy := app.fecha_local(now(), app.zona_horaria_servicio(v_servicio));
  return coalesce((
    select jsonb_agg(app.alta_iniciada_json(a, e, v_hoy) || jsonb_build_object(
             'iniciada_en', a.iniciada_en,
             'por', jsonb_build_object('id', m.id, 'nombre', m.nombre_completo))
           order by a.iniciada_en, a.id)
      from public.altas_iniciadas a
      join public.estancias e on e.id = a.estancia_id and e.servicio_id = v_servicio and e.egreso_en is null
      left join public.personal m on m.id = a.iniciada_por and m.servicio_id = v_servicio
     where a.servicio_id = v_servicio and a.cancelada_en is null and a.terminada_en is null), '[]'::jsonb);
end $$;

-- ── Privilegios (misma lista en 999) ───────────────────────────────────────────
revoke all on function app.alta_bloqueos(public.estancias) from public, anon, authenticated, service_role;
revoke all on function app.al_corriente(public.estancias) from public, anon, authenticated, service_role;
revoke all on function app.inicio_dia_alta(date, text) from public, anon, authenticated, service_role;
revoke all on function app.alta_fecha_pedida(date, integer, date) from public, anon, authenticated, service_role;
revoke all on function app.alta_aplicar_fecha(public.estancias, date, date, text)
  from public, anon, authenticated, service_role;
revoke all on function app.alta_iniciada_json(public.altas_iniciadas, public.estancias, date)
  from public, anon, authenticated, service_role;
revoke all on function app.alta_tomar(uuid) from public, anon, authenticated, service_role;
revoke all on function app.fn_dar_de_alta(uuid, integer, date, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_dar_de_alta(uuid, integer, date, uuid) to authenticated;
revoke all on function app.fn_cambiar_fecha_alta(uuid, integer, date) from public, anon, authenticated, service_role;
grant execute on function app.fn_cambiar_fecha_alta(uuid, integer, date) to authenticated;
revoke all on function app.fn_cancelar_alta(uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_cancelar_alta(uuid) to authenticated;
revoke all on function app.altas_iniciadas_vigentes() from public, anon, authenticated, service_role;
grant execute on function app.altas_iniciadas_vigentes() to authenticated;
