-- 0422 · Todos los estados cambian solos (Ángel, 3 dic: «estar cambiando cada estado a mano
-- todos los días… es poco práctico y nadie lo va a hacer»). Se quita «Cambiar estado a mano».
--
-- Regla (lo que dispara cada estado):
--   Recién ingresado ....... < 12 h desde el ingreso (al leer; 0420).
--   Completar protocolo .... ≥ 12 h con el protocolo incompleto (al leer; 0420).
--   Listo para programar ... protocolo completo y sin fecha (app.recalcular_estado al capturar).
--   Programado ............. tiene fecha de cirugía (calendario de quirófano).
--   En evolución ........... ya se operó (salida del operado) o manejo conservador (ingresó sin
--                            protocolo, «Sin protocolo» o «se va sin operarse», 0421).
--   Prealta ................ salida del operado «prealta»; a las 24 h es listo para alta
--                            (al leer, y la tarea de cada 15 min lo guarda, 0017).
--   Listo para alta ........ «Ya puede irse» en «Actualizar hoy» (con el candado de 0421), o la
--                            salida del operado «alta».
--   Alta demorada .......... listo para alta por más de `alerta_listo_alta_dias` (de fábrica 1 día
--                            = 24 h) sin egresar: AL LEER (app.estado_vigente), no se guarda. La
--                            causa se sigue anotando aparte («¿Por qué no se ha ido?»: guarda
--                            alta demorada con su causa), y «Sin ambulancia» del egreso igual.
--
--  1. app.estado_vigente / app.alta_demorada_desde / app.horas_demora_alta: la regla en SQL,
--     espejo de `estadoDelPaciente` (reglas.ts), para las lecturas que agrupan por estado.
--  2. Días-cama perdidos: las horas guardadas en «alta demorada» (como antes) MÁS, si la alta
--     demorada es la automática, las horas desde que se cumplió el umbral (definición nueva,
--     documentada en docs/estado/reportes/l1-estado-en-protocolo.md). Censo (horas_alta_demorada),
--     Hoy en el piso (altas detenidas y por egresar) y la entrega de guardia usan la misma regla.
--  3. app.fn_cambiar_estado ya no permite el cambio libre: «listo para alta» y «prealta» solo
--     llegan por sus acciones (salida del operado, «Ya puede irse», ingreso posquirúrgico) o al
--     deshacer en los 10 minutos siguientes lo que se acaba de hacer. Quedan: en evolución con
--     motivo (traslado, ingreso posquirúrgico, regresar), alta demorada con causa (la anota quien
--     sabe por qué no se ha ido) y «según su protocolo» (recalcula).
--  4. «Actualizar hoy» también para quien ya puede irse: «Empeoró» lo regresa a en evolución, y
--     deshacer una actualización (10 min) devuelve el estado que tenía («Ya puede irse» incluido).
--  5. Estancias con un estado de salida fijado a mano con el protocolo abierto (el defecto que
--     motivó 0421) vuelven a su estado derivado; el historial se conserva (una fila más).
-- `estado_manual` queda como «lo fijó una acción»: ya nadie lo fija a mano.

-- ── 1. La regla al leer ─────────────────────────────────────────────────────────
-- Expresiones puras sin `set search_path` (todo calificado): así Postgres las incrusta en las
-- lecturas en lugar de llamarlas fila por fila (con SET no se incrustan; app.censo_filas no se
-- degrada). Son invoker e inmutables: no leen tablas.
create or replace function app.horas_demora_alta(p_cfg jsonb) returns numeric
language sql immutable parallel safe as $$
  select greatest(coalesce((p_cfg operator(pg_catalog.->>) 'alerta_listo_alta_dias')::numeric, 1), 0) * 24
$$;

-- Desde cuándo es alta demorada automática (listo para alta por más del umbral; la prealta
-- vencida es listo para alta desde que venció); null si no lo es.
create or replace function app.alta_demorada_desde(
  p_estado public.estado_estancia, p_desde timestamptz, p_prealta_hasta timestamptz, p_horas numeric,
  p_ahora timestamptz
) returns timestamptz
language sql immutable parallel safe as $$
  select case
           when p_estado = 'listo_para_alta'::public.estado_estancia
                and p_desde + pg_catalog.make_interval(secs => p_horas * 3600) <= p_ahora
             then p_desde + pg_catalog.make_interval(secs => p_horas * 3600)
           when p_estado = 'prealta'::public.estado_estancia
                and p_prealta_hasta + pg_catalog.make_interval(secs => p_horas * 3600) <= p_ahora
             then p_prealta_hasta + pg_catalog.make_interval(secs => p_horas * 3600)
         end
$$;

create or replace function app.estado_vigente(
  p_estado public.estado_estancia, p_desde timestamptz, p_prealta_hasta timestamptz, p_horas numeric,
  p_ahora timestamptz
) returns public.estado_estancia
language sql immutable parallel safe as $$
  select case
           when p_estado = 'listo_para_alta'::public.estado_estancia
                and p_desde + pg_catalog.make_interval(secs => p_horas * 3600) <= p_ahora
             then 'alta_demorada'::public.estado_estancia
           when p_estado = 'prealta'::public.estado_estancia
                and p_prealta_hasta + pg_catalog.make_interval(secs => p_horas * 3600) <= p_ahora
             then 'alta_demorada'::public.estado_estancia
           when p_estado = 'prealta'::public.estado_estancia and p_prealta_hasta <= p_ahora
             then 'listo_para_alta'::public.estado_estancia
           else p_estado
         end
$$;

-- ── 2. Lecturas ─────────────────────────────────────────────────────────────────
-- Censo: horas de alta demorada = guardadas + automáticas.
do $$
declare
  def text := pg_get_functiondef('app.censo_filas(uuid[])'::regprocedure);
  viejo constant text := $v$    'horas_alta_demorada', (
      select round((extract(epoch from sum(coalesce(h.hasta, now()) - h.desde)) / 3600)::numeric, 1)
        from public.estancia_estados h where h.estancia_id = e.id and h.estado = 'alta_demorada'),$v$;
  nuevo constant text := $v$    'horas_alta_demorada', (
      select case when x.s is not null or x.d is not null
                  then round(((coalesce(x.s, 0) + coalesce(x.d, 0)) / 3600)::numeric, 1) end
        from (select (select extract(epoch from sum(coalesce(h.hasta, now()) - h.desde))
                        from public.estancia_estados h
                       where h.estancia_id = e.id and h.estado = 'alta_demorada') as s,
                     extract(epoch from now() - app.alta_demorada_desde(
                       e.estado, e.estado_desde, e.prealta_hasta, app.horas_demora_alta(sv.cfg), now())) as d) x),$v$;
begin
  if position('alta_demorada_desde' in def) > 0 then
    return;
  end if;
  if position(viejo in def) = 0 then
    raise exception 'app.censo_filas cambió: revisa horas_alta_demorada';
  end if;
  execute replace(def, viejo, nuevo);
end $$;

-- Hoy en el piso: por egresar y altas detenidas con el estado vigente.
do $$
declare
  def text := pg_get_functiondef('app.hoy_en_el_piso()'::regprocedure);
  nueva text;
  vig constant text := $v$app.estado_vigente(a.estado, a.estado_desde, a.prealta_hasta, app.horas_demora_alta((select cfg from s)), now())$v$;
begin
  if position('estado_vigente' in def) > 0 then
    return;
  end if;
  nueva := replace(def, $v$where a.estado = 'listo_para_alta' or (a.estado = 'prealta' and a.prealta_hasta <= now())),$v$,
                   format($v$where %s = 'listo_para_alta'),$v$, vig));
  nueva := replace(nueva, $v$from act a where a.estado = 'alta_demorada'), '[]'::jsonb),$v$,
                   format($v$from act a where %s = 'alta_demorada'), '[]'::jsonb),$v$, vig));
  nueva := replace(nueva, $v$'causa', a.estado_motivo,$v$,
                   $v$'causa', case when a.estado = 'alta_demorada' then a.estado_motivo end,$v$);
  nueva := regexp_replace(nueva,
    $r$'dias_cama_perdidos', round\(\(extract\(epoch from \(\s*select sum\(coalesce\(h\.hasta, now\(\)\) - h\.desde\) from public\.estancia_estados h\s*where h\.estancia_id = a\.id and h\.estado = 'alta_demorada'\)\) / 86400\)::numeric, 1\)\)$r$,
    format($v$'dias_cama_perdidos', round(((coalesce(extract(epoch from (
                                      select sum(coalesce(h.hasta, now()) - h.desde) from public.estancia_estados h
                                       where h.estancia_id = a.id and h.estado = 'alta_demorada')), 0)
                                   + coalesce(extract(epoch from now() - app.alta_demorada_desde(
                                       a.estado, a.estado_desde, a.prealta_hasta, app.horas_demora_alta((select cfg from s)), now())), 0))
                                   / 86400)::numeric, 1))$v$));
  if (select count(*) from regexp_matches(nueva, 'estado_vigente', 'g')) <> 2
     or position('alta_demorada_desde' in nueva) = 0
     or position($v$case when a.estado = 'alta_demorada' then a.estado_motivo end$v$ in nueva) = 0 then
    raise exception 'app.hoy_en_el_piso cambió: revisa por egresar y altas detenidas';
  end if;
  execute nueva;
end $$;

-- Entrega de guardia: «Altas» y «Detenidas» con el estado vigente.
do $$
declare
  def text := pg_get_functiondef('app.entrega_de_guardia()'::regprocedure);
  nueva text;
  -- El umbral del servicio, una vez por lectura (subconsulta sin correlación).
  vig constant text := $v$app.estado_vigente(e.estado, e.estado_desde, e.prealta_hasta, (select app.horas_demora_alta(app.config_censo(s.id)) from s), now())$v$;
begin
  if position('estado_vigente' in def) > 0 then
    return;
  end if;
  nueva := replace(def, $v$where e.estado = 'listo_para_alta' or (e.estado = 'prealta' and e.prealta_hasta <= now())$v$,
                   format($v$where %s = 'listo_para_alta'$v$, vig));
  nueva := replace(nueva, $v$select e.* from act e where e.estado = 'alta_demorada' or e.envio_tercer_nivel$v$,
                   format($v$select e.* from act e where %s = 'alta_demorada' or e.envio_tercer_nivel$v$, vig));
  if (select count(*) from regexp_matches(nueva, 'estado_vigente', 'g')) <> 2 then
    raise exception 'app.entrega_de_guardia cambió: revisa altas y detenidas';
  end if;
  execute nueva;
end $$;

-- ── 3. Sin cambio libre de estado ──────────────────────────────────────────────
create or replace function app.fn_cambiar_estado(
  p_estancia uuid, p_estado public.estado_estancia, p_motivo text default null, p_version integer default null
) returns public.estancias
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
  v_motivo text := left(nullif(trim(p_motivo), ''), 300);
  v_manual boolean;
  v_actual public.estancia_estados;
  v_previo public.estancia_estados;
begin
  select * into e from public.estancias where id = p_estancia and servicio_id = v_servicio;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(e.id, p_version);
  if p_estado is null then
    raise exception 'Falta el estado' using errcode = '22023';
  end if;
  if p_estado = 'alta_demorada' and v_motivo is null then
    raise exception 'El alta demorada requiere la causa (p. ej. sin ambulancia, papeleo)' using errcode = '22023';
  end if;
  if p_estado = 'en_evolucion' and v_motivo is null then
    raise exception 'En evolución requiere motivo (p. ej. manejo médico, complicación)' using errcode = '22023';
  end if;
  if p_estado = 'programado' and not exists (
       select from public.cirugias c where c.estancia_id = e.id and c.estado = 'programada') then
    raise exception 'Programado se marca al asignar fecha en el calendario de quirófano' using errcode = '22023';
  end if;
  if p_estado = 'listo_para_programar' then
    raise exception 'Listo para programar lo decide el protocolo (elige «según su protocolo»)' using errcode = '22023';
  end if;
  -- Listo para alta y prealta nacen de sus acciones; aquí solo el ingreso posquirúrgico (sale de
  -- quirófano al llegar) o deshacer en 10 minutos lo que se acaba de hacer.
  if p_estado in ('prealta', 'listo_para_alta') and e.estado is distinct from p_estado
     and e.via_ingreso <> 'posquirurgico' then
    select * into v_actual from public.estancia_estados
     where estancia_id = e.id and servicio_id = v_servicio and hasta is null
     order by secuencia desc limit 1;
    select * into v_previo from public.estancia_estados
     where estancia_id = e.id and servicio_id = v_servicio and secuencia < v_actual.secuencia
     order by secuencia desc limit 1;
    if v_actual.id is null or v_actual.desde < now() - interval '10 minutes'
       or v_previo.estado is distinct from p_estado then
      raise exception 'El estado ya no se cambia a mano: «listo para alta» nace de «Actualizar hoy · Ya puede irse» o de la salida del operado'
        using errcode = 'P0001', hint = 'estado_automatico';
    end if;
  end if;
  v_manual := p_estado in ('en_evolucion', 'prealta', 'listo_para_alta', 'alta_demorada');
  e.estado := p_estado;
  e.estado_manual := v_manual;
  update public.estancias
     set estado = app.estado_derivado(e), estado_manual = v_manual,
         estado_motivo = case when v_manual then v_motivo end
   where id = e.id and servicio_id = v_servicio
  returning * into e;
  return e;
end $$;

-- ── 4. Actualizar hoy a quien ya puede irse; deshacer devuelve el estado ────────
do $$
declare
  def text := pg_get_functiondef('app.fn_actualizacion_diaria(uuid, public.valor_actualizacion, text, uuid, text)'::regprocedure);
  nueva text;
begin
  if position('Empeoró (actualización diaria)' in def) > 0 then
    return;
  end if;
  nueva := replace(def, $v$  if p.id is null and e.estado <> 'en_evolucion' then$v$,
                   $v$  if p.id is null and e.estado not in ('en_evolucion', 'prealta', 'listo_para_alta', 'alta_demorada') then$v$);
  nueva := replace(nueva, $v$  if p_valor = 'puede_irse' then
    update public.estancias$v$, $v$  -- 0422: «Empeoró» regresa a en evolución a quien ya podía irse.
  if p_valor = 'empeoro' and e.estado in ('prealta', 'listo_para_alta', 'alta_demorada') then
    update public.estancias
       set estado = 'en_evolucion', estado_manual = true, estado_motivo = 'Empeoró (actualización diaria)'
     where id = e.id returning * into e;
  end if;
  if p_valor = 'puede_irse' and e.estado not in ('listo_para_alta', 'alta_demorada') then
    update public.estancias$v$);
  if position($v$e.estado not in ('en_evolucion', 'prealta', 'listo_para_alta', 'alta_demorada')$v$ in nueva) = 0
     or position('Empeoró (actualización diaria)' in nueva) = 0 then
    raise exception 'app.fn_actualizacion_diaria cambió: revisa dónde agregar «Empeoró»';
  end if;
  execute nueva;
end $$;

create or replace function app.fn_anular_actualizacion(p_actualizacion uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_hoy date := app.fecha_local(now() - interval '7 hours', app.zona_horaria_servicio(v_servicio));
  v_estancia uuid;
  e public.estancias;
  a public.pendiente_actualizaciones;
  v_actual public.estancia_estados;
  v_previo public.estancia_estados;
begin
  select u.estancia_id into v_estancia from public.pendiente_actualizaciones u
   where u.id = p_actualizacion and u.servicio_id = v_servicio;
  if v_estancia is null then
    raise exception 'Actualización no encontrada' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(v_estancia);
  select * into a from public.pendiente_actualizaciones
   where id = p_actualizacion and servicio_id = v_servicio for update;
  if a.anulada_en is not null then
    return jsonb_build_object('actualizacion', to_jsonb(a), 'estancia_id', e.id, 'repetida', true);
  end if;
  if a.valor is null or a.valor not in ('sigue_igual', 'mejoro', 'empeoro', 'puede_irse') then
    raise exception 'Esa actualización no se deshace aquí' using errcode = 'P0001';
  end if;
  if a.creado_por is distinct from app.personal_actual() and not app.es_jefe() then
    raise exception 'Solo quien la registró (o el jefe) puede deshacerla' using errcode = '42501';
  end if;
  if a.fecha_bitacora <> v_hoy or a.creado_en < now() - interval '10 minutes' then
    raise exception 'Ya pasó el tiempo para deshacerla' using errcode = 'P0001';
  end if;
  update public.pendiente_actualizaciones
     set anulada_en = now(), anulada_por = app.personal_actual()
   where id = a.id and servicio_id = v_servicio
  returning * into a;
  -- 0422: si esa actualización cambió el estado («Ya puede irse», «Empeoró») y sigue así, vuelve
  -- al que tenía (con su motivo).
  if a.valor in ('puede_irse', 'empeoro') then
    select * into v_actual from public.estancia_estados
     where estancia_id = e.id and servicio_id = v_servicio and hasta is null
     order by secuencia desc limit 1;
    if v_actual.desde = a.creado_en then
      select * into v_previo from public.estancia_estados
       where estancia_id = e.id and servicio_id = v_servicio and secuencia < v_actual.secuencia
       order by secuencia desc limit 1;
      if v_previo.id is not null then
        update public.estancias
           set estado = v_previo.estado, estado_manual = v_previo.manual, estado_motivo = v_previo.motivo
         where id = e.id and servicio_id = v_servicio
        returning * into e;
      end if;
    end if;
  end if;
  return jsonb_build_object('actualizacion', to_jsonb(a), 'estancia_id', e.id, 'estado', e.estado,
                            'repetida', false);
end $$;

-- ── 5. Lo fijado a mano con el protocolo abierto vuelve a su estado derivado ─────
update public.estancias e
   set estado = 'recien_ingresado', estado_manual = false, estado_motivo = null
 where e.egreso_en is null and e.invalidada_en is null
   and e.estado in ('prealta', 'listo_para_alta', 'alta_demorada')
   and app.protocolo_pendiente(e);

-- ── Privilegios ────────────────────────────────────────────────────────────────
revoke all on function app.horas_demora_alta(jsonb) from public, anon, authenticated, service_role;
grant execute on function app.horas_demora_alta(jsonb) to authenticated, service_role;
revoke all on function app.alta_demorada_desde(public.estado_estancia, timestamptz, timestamptz, numeric, timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function app.alta_demorada_desde(public.estado_estancia, timestamptz, timestamptz, numeric, timestamptz)
  to authenticated, service_role;
revoke all on function app.estado_vigente(public.estado_estancia, timestamptz, timestamptz, numeric, timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function app.estado_vigente(public.estado_estancia, timestamptz, timestamptz, numeric, timestamptz)
  to authenticated, service_role;
