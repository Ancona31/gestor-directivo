-- 0410 · «Espera cama» con su lugar (docs/decisiones/2026-12-03-impresion-y-espera-de-cama.md,
-- puntos 4–10). Lo que antes se decía «Sin cama» es un estado intermedio: el paciente del servicio
-- ESPERA CAMA y siempre se dice dónde: Urgencias (lo de siempre), Recuperación (operado de urgencia
-- que nunca tuvo cama, u operado desde consulta externa sin ingreso previo) u Otro (texto).
--
-- · public.esperas_de_cama.lugar: lista cerrada 'urgencias' | 'recuperacion' | 'otro' (de fábrica,
--   urgencias). La columna `ubicacion` (texto libre, «URG» de fábrica) pasa a llamarse `detalle` y
--   es solo el detalle opcional del lugar («Camilla 4», «Pasillo 1»; en «otro», el lugar mismo, que
--   entonces es obligatorio). Sin «URG» guardado: null = sin detalle.
--   Lo existente: todo es urgencias con su texto como detalle (sin el «URG» del principio), salvo
--   que el texto diga «recuperación» (entonces recuperación y, como detalle, lo que quede).
-- · Cambiar el lugar después (pasó de urgencias a recuperación tras operarse) ABRE UN TRAMO NUEVO:
--   el tramo en curso se cierra a la hora del cambio con cierre = 'lugar' y el nuevo empieza ahí
--   (origen = 'cambio_de_lugar', continua_de = el anterior). Así:
--     – el indicador de espera en urgencias (CAISN 01 / CUMAE 02: la espera de origen 'ingreso' y
--       lugar 'urgencias') termina cuando salió de urgencias, no cuando le dieron cama;
--     – el reloj que se muestra corre desde que entró a ESE lugar (app.espera_inicio no cruza un
--       cambio de lugar);
--     – lo que se guarda y su historia no cambian de forma (punto 10): tramos, desde/hasta, origen.
--   Corregir no es cambiar: si el tramo en curso se registró hace menos de 10 minutos (p. ej. el
--   ingreso que se capturó como urgencias y era recuperación), el lugar se corrige en el mismo
--   tramo; y volver al lugar anterior dentro de esos 10 minutos deshace el cambio (el tramo nuevo
--   queda en cero y el anterior se reabre). Solo el detalle (Camilla → Pasillo) nunca abre tramo.
-- · Cuentas: app.ocupacion_en separa a quien espera cama por lugar. `esperando_cama` (y con ella
--   `en_espera_cama` de app.ocupacion_servicio y la foto diaria) es SOLO urgencias, la cifra que
--   alimenta indicadores; `esperando_recuperacion` y `esperando_otro_lugar` van aparte. Las tres
--   cuentan en la carga real y ninguna ocupa cama propia (como hasta hoy).
-- · app.llegada_urgencias: la llegada es la de la espera del ingreso EN URGENCIAS (un posquirúrgico
--   que entró a recuperación no llegó a urgencias: su reloj de meta empieza con el ingreso).
-- · El aviso «lleva mucho esperando» (app.umbral_espera_cama) vale igual para todos los lugares;
--   el umbral del indicador (app.umbral_indicador_espera_urgencias) sigue siendo solo de urgencias.

-- ── Columnas ───────────────────────────────────────────────────────────────────
alter table public.esperas_de_cama rename column ubicacion to detalle;
alter table public.esperas_de_cama rename constraint esperas_de_cama_ubicacion_check to esperas_de_cama_detalle_check;
alter table public.esperas_de_cama alter column detalle drop not null, alter column detalle drop default;
alter table public.esperas_de_cama add column lugar text not null default 'urgencias';

-- Rellenos (la tabla es de solo disparador: se apaga «fijo» solo para esto).
alter table public.esperas_de_cama disable trigger fijo;
update public.esperas_de_cama
   set lugar = case when detalle ~* '\mrecuperaci[oó]n\M' then 'recuperacion' else 'urgencias' end;
update public.esperas_de_cama
   set detalle = nullif(trim(regexp_replace(
         case when lugar = 'recuperacion'
              then regexp_replace(detalle, '^\s*(sala\s+de\s+)?recuperaci[oó]n\M[\s·:,.-]*', '', 'i')
              else regexp_replace(detalle, '^\s*URG(encias)?\M[\s·:,.-]*', '', 'i') end,
         '\s+', ' ', 'g')), '')
 where detalle is not null;
alter table public.esperas_de_cama enable trigger fijo;

alter table public.esperas_de_cama add constraint esperas_de_cama_lugar
  check (lugar in ('urgencias', 'recuperacion', 'otro'));
alter table public.esperas_de_cama add constraint esperas_de_cama_otro_con_detalle
  check (lugar <> 'otro' or detalle is not null);
alter table public.esperas_de_cama drop constraint esperas_de_cama_cierre_check;
alter table public.esperas_de_cama add constraint esperas_de_cama_cierre_check
  check (cierre in ('cama', 'otro_servicio', 'egreso', 'fuera', 'lugar'));
alter table public.esperas_de_cama drop constraint esperas_de_cama_origen;
alter table public.esperas_de_cama add constraint esperas_de_cama_origen
  check (origen in ('ingreso', 'regreso_fuera', 'regreso_otro_servicio', 'cambio_a_espera', 'cambio_de_lugar'));
alter table public.esperas_de_cama drop constraint esperas_de_cama_continua_solo_regreso;
alter table public.esperas_de_cama add constraint esperas_de_cama_continua_solo_regreso
  check (continua_de is null or origen in ('regreso_fuera', 'cambio_de_lugar'));
alter table public.esperas_de_cama add constraint esperas_de_cama_cambio_continua
  check (origen <> 'cambio_de_lugar' or continua_de is not null);

comment on column public.esperas_de_cama.lugar is
  'urgencias | recuperacion | otro. Cambiar de lugar abre un tramo nuevo (cierre lugar, origen cambio_de_lugar).';
comment on column public.esperas_de_cama.detalle is
  'Detalle opcional del lugar («Camilla 4», «Pasillo 1»); en lugar otro, el lugar (obligatorio).';
comment on column public.esperas_de_cama.origen is
  'ingreso | regreso_fuera | regreso_otro_servicio | cambio_a_espera | cambio_de_lugar. El indicador de espera en urgencias lee solo ingreso con lugar urgencias.';

-- ── Abrir y cerrar, desde la estancia y la salida (0242, con lugar y detalle) ────
create or replace function app.sincronizar_espera_cama(p_estancia uuid, p_desde timestamptz default null,
                                                       p_hasta timestamptz default null,
                                                       p_evento text default 'estancia')
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias;
  a public.esperas_de_cama;
  u public.esperas_de_cama;
  v_fuera boolean;
  v_debe boolean;
  v_reabre boolean;
  v_hasta timestamptz;
  v_origen text;
  v_continua boolean;
begin
  -- Llamada solo desde los disparadores: la estancia (y con ella el servicio) es la de la fila.
  select * into e from public.estancias where id = p_estancia;
  if e.id is null then
    return;
  end if;
  v_fuera := exists (select from public.salidas_de_unidad s
                      where s.estancia_id = e.id and s.servicio_id = e.servicio_id
                        and (s.cierre is null or (s.cierre = 'egreso' and e.egreso_en is null)));
  v_debe := e.egreso_en is null and e.invalidada_en is null and e.cama is null and not e.cama_ajena
            and not v_fuera;
  select * into a from public.esperas_de_cama x
   where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.hasta is null for update;
  if v_debe and a.id is null then
    select * into u from public.esperas_de_cama x
     where x.estancia_id = e.id and x.servicio_id = e.servicio_id
     order by x.secuencia desc limit 1 for update;
    v_reabre := u.id is not null and case
      when p_evento = 'deshace_salida' then u.cierre = 'fuera'
      when p_evento = 'deshace_egreso' and u.cierre = 'egreso' then true
      when p_evento in ('regreso_fuera', 'deshace_regreso') then false
      else u.cierre in ('cama', 'otro_servicio', 'egreso')
           and u.cierre_registrado_en > now() - interval '10 minutes' end;
    if v_reabre then
      update public.esperas_de_cama
         set hasta = null, cierre = null, cama = null, cerrada_por = null, cierre_registrado_en = null,
             actualizado_en = now(), actualizado_por = app.personal_actual()
       where id = u.id;
    else
      v_origen := case p_evento
        when 'ingreso' then 'ingreso'
        when 'regreso_fuera' then 'regreso_fuera'
        when 'regreso_otro_servicio' then 'regreso_otro_servicio'
        else 'cambio_a_espera' end;
      if v_origen = 'ingreso' and exists (select from public.esperas_de_cama x
                                           where x.estancia_id = e.id and x.origen = 'ingreso') then
        v_origen := 'cambio_a_espera';
      end if;
      -- El regreso sin cama de quien esperaba y salió continúa su espera (mismo lugar y detalle).
      v_continua := v_origen = 'regreso_fuera' and u.cierre = 'fuera';
      insert into public.esperas_de_cama (unidad_id, servicio_id, estancia_id, desde, creado_por, origen,
                                          continua_de, lugar, detalle)
      values (e.unidad_id, e.servicio_id, e.id, least(coalesce(p_desde, now()), now()), app.personal_actual(),
              v_origen,
              case when v_continua then u.id end,
              case when v_continua then u.lugar else 'urgencias' end,
              case when v_continua then u.detalle end);
    end if;
  elsif not v_debe and a.id is not null then
    v_hasta := least(now(), coalesce(case when e.egreso_en is not null then e.egreso_en end, p_hasta, now()));
    if p_evento = 'deshace_regreso' and a.origen = 'regreso_fuera' then
      v_hasta := a.desde;
    end if;
    update public.esperas_de_cama
       set hasta = greatest(v_hasta, desde),
           cierre = case when e.egreso_en is not null or e.invalidada_en is not null then 'egreso'
                         when e.cama_ajena then 'otro_servicio'
                         when e.cama is not null then 'cama'
                         else 'fuera' end,
           cama = case when e.egreso_en is null and e.invalidada_en is null and not e.cama_ajena then e.cama end,
           cerrada_por = app.personal_actual(), cierre_registrado_en = now(),
           actualizado_en = now(), actualizado_por = app.personal_actual()
     where id = a.id;
  end if;
end $$;
revoke all on function app.sincronizar_espera_cama(uuid, timestamptz, timestamptz, text)
  from public, anon, authenticated, service_role;

-- ── Lectura ────────────────────────────────────────────────────────────────────
-- Primer tramo de la espera EN ESTE LUGAR: sigue la cadena de regresos de fuera, pero no cruza un
-- cambio de lugar (en recuperación, el reloj corre desde que entró a recuperación).
create or replace function app.espera_inicio(a public.esperas_de_cama) returns public.esperas_de_cama
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  r public.esperas_de_cama := a;
  p public.esperas_de_cama;
begin
  while r.continua_de is not null and r.origen <> 'cambio_de_lugar' loop
    select * into p from public.esperas_de_cama x where x.id = r.continua_de and x.servicio_id = a.servicio_id;
    exit when p.id is null or p.lugar <> r.lugar;
    r := p;
  end loop;
  return r;
end $$;

-- Misma forma que 0242, con el lugar y el detalle (ya no «ubicacion»).
create or replace function app.espera_cama_json(a public.esperas_de_cama) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('id', a.id, 'lugar', a.lugar, 'detalle', a.detalle, 'desde', r.desde,
                            'hasta', a.hasta, 'cierre', a.cierre, 'cama', a.cama,
                            'aproximada', r.llegada_aproximada)
    from app.espera_inicio(a) r
$$;

-- Llegada a urgencias: la espera del INGRESO, si fue en urgencias (un posquirúrgico que entró a
-- recuperación no llegó a urgencias).
create or replace function app.llegada_urgencias(e public.estancias) returns timestamptz
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select a.desde from public.esperas_de_cama a
   where a.estancia_id = e.id and a.servicio_id = e.servicio_id and a.origen = 'ingreso'
     and a.lugar = 'urgencias'
$$;

create or replace function app.llegada_urgencias_aproximada(e public.estancias) returns boolean
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select a.llegada_aproximada from public.esperas_de_cama a
   where a.estancia_id = e.id and a.servicio_id = e.servicio_id and a.origen = 'ingreso'
     and a.lugar = 'urgencias'
$$;

-- ── Operación: dónde espera y desde cuándo ──────────────────────────────────────
-- p_detalle : detalle del lugar (null o vacío = sin detalle; «URG» solo también). En «otro», el
--             lugar mismo (obligatorio).
-- p_desde   : hora de llegada (sin cambio de lugar) o hora del cambio de lugar (con él). No futura,
--             no de hace más de 72 h.
-- p_aproximada: no se sabe la hora de llegada (como 0195; no con un cambio de lugar).
-- p_lugar   : 'urgencias' | 'recuperacion' | 'otro'; null = el mismo.
drop function app.fn_espera_cama(uuid, text, timestamptz, boolean);
create function app.fn_espera_cama(p_estancia uuid, p_detalle text default null,
                                   p_desde timestamptz default null,
                                   p_aproximada boolean default false,
                                   p_lugar text default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_detalle text := left(nullif(regexp_replace(trim(p_detalle), '\s+', ' ', 'g'), ''), 40);
  v_lugar text := nullif(trim(p_lugar), '');
  v_cambio timestamptz;
  e public.estancias;
  a public.esperas_de_cama;
  r public.esperas_de_cama;
  p public.esperas_de_cama;
begin
  e := app.censo_tomar_estancia(p_estancia);
  if v_lugar is not null and v_lugar not in ('urgencias', 'recuperacion', 'otro') then
    raise exception 'Lugar de espera no válido' using errcode = '22023';
  end if;
  select * into a from public.esperas_de_cama x
   where x.estancia_id = e.id and x.servicio_id = v_servicio and x.hasta is null for update;
  if a.id is null then
    raise exception 'No está esperando cama' using errcode = 'P0001';
  end if;
  v_lugar := coalesce(v_lugar, a.lugar);
  if upper(v_detalle) = 'URG' then
    v_detalle := null;
  end if;
  if v_lugar = 'otro' and v_detalle is null then
    raise exception 'Escribe dónde espera cama' using errcode = '22023';
  end if;
  if coalesce(p_aproximada, false) and p_desde is not null then
    raise exception 'O se sabe la hora de llegada o es aproximada, no ambas' using errcode = '22023';
  end if;
  if p_desde is not null and p_desde > now() + interval '2 minutes' then
    raise exception 'La hora de llegada no puede ser después de ahora' using errcode = '22023';
  end if;
  if p_desde is not null and p_desde < now() - interval '72 hours' then
    raise exception 'La hora de llegada es de hace más de 72 horas' using errcode = '22023';
  end if;

  if v_lugar <> a.lugar then
    if a.origen = 'cambio_de_lugar' and a.creado_en > now() - interval '10 minutes' then
      select * into p from public.esperas_de_cama x
       where x.id = a.continua_de and x.servicio_id = v_servicio for update;
    end if;
    if p.id is not null and p.lugar = v_lugar and p.cierre = 'lugar' then
      -- Deshacer un cambio de lugar recién hecho: el tramo nuevo queda en cero, el anterior sigue.
      update public.esperas_de_cama
         set hasta = desde, cierre = 'lugar', cerrada_por = app.personal_actual(), cierre_registrado_en = now(),
             actualizado_en = now(), actualizado_por = app.personal_actual()
       where id = a.id;
      update public.esperas_de_cama
         set hasta = null, cierre = null, cerrada_por = null, cierre_registrado_en = null, detalle = v_detalle,
             actualizado_en = now(), actualizado_por = app.personal_actual()
       where id = p.id
      returning * into a;
      return app.espera_cama_json(a);
    elsif a.creado_en <= now() - interval '10 minutes' then
      -- Cambio de lugar de verdad: se cierra el tramo en curso y empieza otro en el lugar nuevo.
      if coalesce(p_aproximada, false) then
        raise exception 'Al cambiar de lugar se anota la hora del cambio' using errcode = '22023';
      end if;
      v_cambio := least(coalesce(p_desde, now()), now());
      if v_cambio < a.desde then
        raise exception 'El cambio de lugar no puede ser antes de que empezara la espera (%)',
          to_char(a.desde at time zone app.zona_horaria_servicio(v_servicio), 'DD/MM HH24:MI')
          using errcode = '22023';
      end if;
      update public.esperas_de_cama
         set hasta = v_cambio, cierre = 'lugar', cerrada_por = app.personal_actual(), cierre_registrado_en = now(),
             actualizado_en = now(), actualizado_por = app.personal_actual()
       where id = a.id;
      insert into public.esperas_de_cama (unidad_id, servicio_id, estancia_id, desde, creado_por, origen,
                                          continua_de, lugar, detalle)
      values (e.unidad_id, e.servicio_id, e.id, v_cambio, app.personal_actual(), 'cambio_de_lugar', a.id,
              v_lugar, v_detalle)
      returning * into a;
      return app.espera_cama_json(a);
    end if;
    -- Si no: es una corrección del tramo recién registrado (abajo, en el mismo tramo).
  end if;

  r := app.espera_inicio(a);
  -- La hora de un cambio de lugar se corrige entre el inicio del tramo anterior y ahora.
  if p_desde is not null and r.origen = 'cambio_de_lugar' then
    select * into p from public.esperas_de_cama x where x.id = r.continua_de and x.servicio_id = v_servicio;
    if p_desde < p.desde then
      raise exception 'El cambio de lugar no puede ser antes de que empezara la espera (%)',
        to_char(p.desde at time zone app.zona_horaria_servicio(v_servicio), 'DD/MM HH24:MI')
        using errcode = '22023';
    end if;
  -- Solo la espera del ingreso tiene «llegada» anterior: en las demás la hora no puede ser anterior
  -- a cuando se quedó sin cama.
  elsif p_desde is not null and r.origen <> 'ingreso'
     and p_desde < least(r.desde, r.creado_en) - interval '2 minutes' then
    raise exception 'La hora no puede ser antes de que se quedara sin cama (%)',
      to_char(least(r.desde, r.creado_en) at time zone app.zona_horaria_servicio(v_servicio), 'DD/MM HH24:MI')
      using errcode = '22023';
  end if;
  update public.esperas_de_cama
     set lugar = v_lugar, detalle = v_detalle, actualizado_en = now(), actualizado_por = app.personal_actual()
   where id = a.id;
  if coalesce(p_aproximada, false) or p_desde is not null then
    update public.esperas_de_cama
       set desde = least(case when coalesce(p_aproximada, false) and r.origen <> 'ingreso' then least(r.desde, r.creado_en)
                              when coalesce(p_aproximada, false) then least(e.ingreso_en, now())
                              else least(p_desde, now()) end, coalesce(hasta, 'infinity')),
           llegada_aproximada = coalesce(p_aproximada, false),
           actualizado_en = now(), actualizado_por = app.personal_actual()
     where id = r.id
    returning * into r;
    -- El tramo anterior a un cambio de lugar termina cuando empieza este (nunca antes de su inicio).
    if r.origen = 'cambio_de_lugar' then
      update public.esperas_de_cama x
         set hasta = greatest(r.desde, x.desde), actualizado_en = now(), actualizado_por = app.personal_actual()
       where x.id = r.continua_de and x.servicio_id = v_servicio and x.cierre = 'lugar';
    end if;
  end if;
  select * into a from public.esperas_de_cama where id = a.id;
  return app.espera_cama_json(a);
end $$;
revoke all on function app.fn_espera_cama(uuid, text, timestamptz, boolean, text) from public, anon, service_role;
grant execute on function app.fn_espera_cama(uuid, text, timestamptz, boolean, text) to authenticated;

-- ── «Último hecho» de la estancia (0253): un cambio de lugar no es «se quedó sin cama» ─────
do $$
declare
  def text := pg_get_functiondef('app.ultimo_hecho_de_estancia(public.estancias)'::regprocedure);
  viejo text := $v$    select w.desde, 'se quedó sin cama', true
      from public.esperas_de_cama w
     where w.estancia_id = e.id and w.servicio_id = e.servicio_id
       and w.secuencia >$v$;
  nuevo text := $v$    select w.desde, case when w.origen = 'cambio_de_lugar' then 'cambió de lugar de espera'
                         else 'se quedó sin cama' end, true
      from public.esperas_de_cama w
     where w.estancia_id = e.id and w.servicio_id = e.servicio_id
       and w.secuencia >$v$;
begin
  if position('cambió de lugar de espera' in def) > 0 then
    return;
  end if;
  if position(viejo in def) = 0 then
    raise exception 'app.ultimo_hecho_de_estancia cambió: revisa el hecho «se quedó sin cama»';
  end if;
  execute replace(def, viejo, nuevo);
end $$;

-- ── Ocupación (0243): quien espera cama, por lugar ──────────────────────────────
-- esperando_cama = en URGENCIAS (la cifra de los indicadores); recuperación y otro lugar, aparte.
-- Las tres cuentan en la carga real y no ocupan cama propia. Columnas nuevas al final.
drop function app.ocupacion_servicio(uuid);
drop function app.ocupacion_en(uuid, timestamptz);
create function app.ocupacion_en(p_servicio uuid, p_instante timestamptz)
returns table (instante timestamptz, en_vivo boolean, camas_censables integer, camas_fuente text,
               pacientes integer, en_cama_propia integer, fuera_cama_guardada integer,
               fuera_de_catalogo integer, prestadas integer, a_cargo_de_otro integer,
               esperando_cama integer, fuera_cama_liberada integer, a_cargo_de_otro_conserva_cama integer,
               carga_real integer, camas_propias_ocupadas integer, carga_real_pct integer,
               camas_propias_pct integer, aproximado text[],
               esperando_recuperacion integer, esperando_otro_lugar integer)
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  with p as (
    select coalesce(p_instante, 'infinity'::timestamptz) as t,
           coalesce(p_instante, 'infinity'::timestamptz) = 'infinity'::timestamptz as vivo
  ), e as (
    select x.id, x.servicio_id, x.cama, x.cama_ajena, p.t, p.vivo,
           s.id is not null as fuera,
           coalesce(s.cama_liberada_en < p.t, false) as liberada,
           -- Lugar de la espera vigente en el instante (ahora: la abierta); null si no esperaba.
           (select w.lugar from public.esperas_de_cama w
             where w.estancia_id = x.id and w.servicio_id = x.servicio_id
               and case when p.vivo then w.hasta is null
                        else w.desde < p.t and (w.hasta is null or w.hasta >= p.t) end
             order by w.secuencia desc limit 1) as espera_lugar,
           exists (select from public.pendientes q
                    where q.estancia_id = x.id and q.servicio_id = x.servicio_id
                      and q.tipo = 'a_cargo_otro_servicio'
                      and q.creado_en < p.t and (q.cerrado_en is null or q.cerrado_en >= p.t)) as de_otro
      from public.estancias x
      cross join p
      left join lateral (select y.id, y.cama_liberada_en from public.salidas_de_unidad y
                          where y.estancia_id = x.id and y.servicio_id = x.servicio_id
                            and y.cierre is distinct from 'deshecho'
                            and y.salio_en < p.t and (y.cerrada_en is null or y.cerrada_en >= p.t)
                          order by y.salio_en desc limit 1) s on true
     where x.servicio_id = p_servicio
       and x.invalidada_en is null and x.egreso_tipo is distinct from 'registro_invalido'
       and x.ingreso_en < p.t and (x.egreso_en is null or x.egreso_en >= p.t)
  ), c as (
    select e.*,
           case
             when e.fuera and ((e.cama is null and not e.cama_ajena) or (not e.vivo and e.liberada))
               then 'fuera_cama_liberada'
             -- Esperando cama: ahora, sin cama y en la unidad; antes, con su espera abierta. Por lugar.
             when (e.vivo and e.cama is null and not e.cama_ajena)
                  or (not e.vivo and e.espera_lugar is not null) then
               case coalesce(e.espera_lugar, 'urgencias')
                 when 'recuperacion' then 'esperando_recuperacion'
                 when 'otro' then 'esperando_otro_lugar'
                 else 'esperando_cama' end
             when e.cama_ajena then case when e.de_otro then 'a_cargo_de_otro' else 'prestadas' end
             when e.cama is null then 'en_cama_propia'
             when app.cama_censable(e.servicio_id, e.cama) is false then 'fuera_de_catalogo'
             when e.fuera then 'fuera_cama_guardada'
             else 'en_cama_propia' end as cat
      from e
  ), n as (
    select count(*)::integer as pacientes,
           count(*) filter (where cat = 'en_cama_propia')::integer as propia,
           count(*) filter (where cat = 'fuera_cama_guardada')::integer as guardada,
           count(*) filter (where cat = 'fuera_de_catalogo')::integer as catalogo,
           count(*) filter (where cat = 'prestadas')::integer as prestadas,
           count(*) filter (where cat = 'a_cargo_de_otro')::integer as de_otro,
           count(*) filter (where cat = 'esperando_cama')::integer as esperando,
           count(*) filter (where cat = 'esperando_recuperacion')::integer as recuperacion,
           count(*) filter (where cat = 'esperando_otro_lugar')::integer as otro_lugar,
           count(*) filter (where cat = 'fuera_cama_liberada')::integer as liberada,
           count(*) filter (where de_otro and cat in ('en_cama_propia', 'fuera_cama_guardada', 'fuera_de_catalogo'))::integer
             as de_otro_propia
      from c
  ), k as (
    select n.*,
           n.pacientes - n.liberada
             - case when app.ocupacion_cuenta_a_cargo_de_otro() then 0 else n.de_otro + n.de_otro_propia end as carga,
           n.propia + n.guardada as propias
      from n
  )
  select p.t, p.vivo, cc.camas, cc.fuente,
         k.pacientes, k.propia, k.guardada, k.catalogo, k.prestadas, k.de_otro, k.esperando, k.liberada,
         k.de_otro_propia, k.carga, k.propias,
         case when cc.camas > 0 then round(100.0 * k.carga / cc.camas)::integer end,
         case when cc.camas > 0 then round(100.0 * k.propias / cc.camas)::integer end,
         case when p.vivo then '{}'::text[]
              else array['camas_censables', 'en_cama_propia', 'fuera_cama_guardada', 'fuera_de_catalogo',
                         'prestadas', 'a_cargo_de_otro', 'a_cargo_de_otro_conserva_cama',
                         'camas_propias_ocupadas'] end,
         k.recuperacion, k.otro_lugar
    from k cross join p
    left join lateral app.camas_censables_servicio(p_servicio) cc on true
$$;
revoke all on function app.ocupacion_en(uuid, timestamptz) from public, anon;
grant execute on function app.ocupacion_en(uuid, timestamptz) to authenticated, service_role;

-- La de siempre (0243): en_espera_cama = en urgencias; los otros lugares, al final.
create function app.ocupacion_servicio(servicio uuid)
returns table (estancias_activas integer, en_cama_ajena integer, camas_censables integer, porcentaje numeric,
               en_espera_cama integer, camas_fuente text, sobreocupacion numeric,
               pacientes integer, carga_real integer, carga_real_pct integer, camas_propias_ocupadas integer,
               camas_propias_pct integer, en_cama_propia integer, fuera_cama_guardada integer,
               fuera_de_catalogo integer, prestadas integer, a_cargo_de_otro integer,
               a_cargo_de_otro_conserva_cama integer, fuera_sin_cama integer,
               en_espera_recuperacion integer, en_espera_otro_lugar integer)
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select o.camas_propias_ocupadas, o.prestadas + o.a_cargo_de_otro, o.camas_censables,
         case when o.camas_censables > 0 then round(100.0 * o.camas_propias_ocupadas / o.camas_censables, 1) end,
         o.esperando_cama, o.camas_fuente,
         case when o.camas_censables > 0 then greatest(o.carga_real_pct - 100, 0)::numeric end,
         o.pacientes, o.carga_real, o.carga_real_pct, o.camas_propias_ocupadas, o.camas_propias_pct,
         o.en_cama_propia, o.fuera_cama_guardada, o.fuera_de_catalogo, o.prestadas, o.a_cargo_de_otro,
         o.a_cargo_de_otro_conserva_cama, o.fuera_cama_liberada,
         o.esperando_recuperacion, o.esperando_otro_lugar
    from app.ocupacion_en(ocupacion_servicio.servicio, 'infinity') o
$$;
revoke all on function app.ocupacion_servicio(uuid) from public, anon;
grant execute on function app.ocupacion_servicio(uuid) to authenticated, service_role;

-- ── Foto diaria (0244): los otros lugares, en sus columnas ──────────────────────
alter table public.fotos_ocupacion
  add column esperando_recuperacion integer not null default 0,
  add column esperando_otro_lugar integer not null default 0;
alter table public.fotos_ocupacion drop constraint fotos_ocupacion_check1;
alter table public.fotos_ocupacion add constraint fotos_ocupacion_suma_pacientes
  check (pacientes = en_cama_propia + fuera_cama_guardada + fuera_de_catalogo + prestadas + a_cargo_de_otro
                     + esperando_cama + esperando_recuperacion + esperando_otro_lugar + fuera_cama_liberada);
comment on column public.fotos_ocupacion.esperando_cama is
  'Esperando cama EN URGENCIAS (0410): la cifra de los indicadores.';

do $$
declare
  def text := pg_get_functiondef('app.guardar_foto_ocupacion(uuid, date, boolean)'::regprocedure);
  nueva text := def;
  cambios text[][] := array[
    array['esperando_cama, fuera_cama_liberada, ingresos,',
          'esperando_cama, esperando_recuperacion, esperando_otro_lugar, fuera_cama_liberada, ingresos,'],
    array['o.esperando_cama, o.fuera_cama_liberada, m.ingresos,',
          'o.esperando_cama, o.esperando_recuperacion, o.esperando_otro_lugar, o.fuera_cama_liberada, m.ingresos,'],
    array['esperando_cama = excluded.esperando_cama,',
          'esperando_cama = excluded.esperando_cama, esperando_recuperacion = excluded.esperando_recuperacion,
         esperando_otro_lugar = excluded.esperando_otro_lugar,']];
  i integer;
begin
  if position('esperando_recuperacion' in def) > 0 then
    return;
  end if;
  for i in 1 .. array_length(cambios, 1) loop
    if position(cambios[i][1] in nueva) = 0 then
      raise exception 'app.guardar_foto_ocupacion cambió: no se encontró «%»', cambios[i][1];
    end if;
    nueva := replace(nueva, cambios[i][1], cambios[i][2]);
  end loop;
  execute nueva;
end $$;

-- ── Formatos (0391): dónde espera, para la casilla de la cama («URG», «REC») ────
do $$
declare
  def text := pg_get_functiondef('app.fn_datos_formato(uuid)'::regprocedure);
  viejo text := $v$'egresado', v_e.egreso_en is not null)$v$;
  nuevo text := $v$'egresado', v_e.egreso_en is not null,
      'espera_lugar', (select w.lugar from public.esperas_de_cama w
                        where w.estancia_id = v_e.id and w.servicio_id = v_servicio and w.hasta is null),
      'espera_detalle', (select w.detalle from public.esperas_de_cama w
                          where w.estancia_id = v_e.id and w.servicio_id = v_servicio and w.hasta is null))$v$;
begin
  if position('espera_lugar' in def) > 0 then
    return;
  end if;
  if position(viejo in def) = 0 then
    raise exception 'app.fn_datos_formato cambió: revisa dónde agregar espera_lugar';
  end if;
  execute replace(def, viejo, nuevo);
end $$;

-- ── Egresos de hoy (0221, 0280): el que egresó esperando cama dice dónde esperaba ─
do $$
declare
  def text := pg_get_functiondef('app.egresos_entre(uuid, timestamptz, timestamptz)'::regprocedure);
  viejo text := $v$'cama_ajena', e.cama_ajena,$v$;
  nuevo text := $v$'cama_ajena', e.cama_ajena,
           'espera', (select jsonb_build_object('lugar', w.lugar, 'detalle', w.detalle)
                        from public.esperas_de_cama w
                       where w.estancia_id = e.id and w.servicio_id = e.servicio_id and w.cierre = 'egreso'
                       order by w.secuencia desc limit 1),$v$;
begin
  if position('''espera'', (select' in def) > 0 then
    return;
  end if;
  if position(viejo in def) = 0 then
    raise exception 'app.egresos_entre cambió: revisa dónde agregar espera';
  end if;
  execute replace(def, viejo, nuevo);
end $$;
