-- Entrega de guardia: una por relevo, hora de corte y quién la cierra si falta toda la guardia
-- (decisiones del dueño, 1 dic; sobre 0185–0187):
--
--   a) «Si NADIE de la guardia que entrega puede cerrarla (ninguno presente: todos ausentes ese
--      día, o la guardia sin residentes), el botón les aparece a los residentes de la guardia que
--      RECIBE, y queda registrado que la cerró quien recibía.»
--   b) «Una sola entrega por relevo: una vez cerrada no se puede volver a cerrar; el botón
--      desaparece y la pantalla dice "Ya se entregó a las HH:MM".»
--   c) «Corte a las 09:00: la guardia saliente puede cerrar la entrega de las 07:00 hasta las
--      09:00; después ya no se puede y el tablero y Hoy la muestran "No se entregó" para ese
--      relevo. La hora de corte es un dato configurable del servicio (09:00 de fábrica), leída por
--      un único punto.»
--
-- El relevo sigue siendo el de 0185 (app.relevo_de_entrega): el de las 07:00 del día «corte»,
-- vigente de las 19:00 del día anterior a las 19:00 del corte. Se puede cerrar desde que empieza
-- (19:00 de la víspera; lo de antes, sin cambio) hasta la hora de corte del día del corte. La misma
-- ventana vale para el caso (a). De la hora de corte a las 19:00 el relevo queda «No se entregó».
--
-- 1. Hora de corte: banderas.censo.entrega_hora_corte ('HH:MM', 07:15–19:00; de fábrica 09:00;
--    19:00 = hasta que termina el relevo, sin corte).
--    app.hora_corte_entrega(servicio) es el ÚNICO punto de lectura; app.config_censo devuelve el
--    mismo valor. El jefe la cambia con app.fn_configurar_corte_entrega(time).
--    app.limite_entrega(servicio, corte) es el instante límite (zona de la unidad del servicio).
-- 2. entregas_guardia.relevo (día del corte) y una sola por (servicio, relevo): índice único
--    parcial (las anteriores a esta migración no lo llevan; se comprueban por su fecha). Toda nueva
--    lo lleva: lo pone el disparador de 0177/0185 con la misma regla. cerro_quien_recibe: true si la cerró alguien de la
--    guardia que recibía (caso a).
-- 3. app.guardia_que_cierra(servicio, entrega, recibe, corte): 'entrega' si alguien de la guardia
--    que entrega estuvo presente su día de guardia (el anterior al corte); si no, 'recibe'.
-- 4. app.fn_entregar_guardia (misma firma): idempotencia por clave primero (el reintento devuelve
--    la misma); luego quién la cierra (42501 otra_guardia), ya_entregada (P0001, «Ya se entregó a
--    las HH:MM») y fuera_de_hora (P0001). Los de la guardia que entrega siempre pueden (una
--    ausencia no quita la pertenencia, como en 0187).
-- 5. app.estado_entrega: agrega limite, vencida, cierra y cerrada.cerro_quien_recibe.

-- ── 1. Hora de corte ───────────────────────────────────────────────────────────
do $$
declare
  def text := pg_get_functiondef('app.censo_valores_de_fabrica()'::regprocedure);
  nueva text;
begin
  if position('entrega_hora_corte' in def) > 0 then
    return;
  end if;
  nueva := regexp_replace(def, 'jsonb_build_object\(', 'jsonb_build_object(''entrega_hora_corte'', ''09:00'', ');
  if nueva = def then
    raise exception 'app.censo_valores_de_fabrica cambió: revisa dónde agregar entrega_hora_corte';
  end if;
  execute nueva;
end $$;

create or replace function app.hora_corte_entrega(p_servicio uuid) returns time
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(
    (select case when c.banderas #>> '{censo,entrega_hora_corte}' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
                  and (c.banderas #>> '{censo,entrega_hora_corte}')::time between time '07:15' and time '19:00'
                 then (c.banderas #>> '{censo,entrega_hora_corte}')::time end
       from public.configuracion_servicio c
      where c.servicio_id = p_servicio),
    time '09:00')
$$;

-- Instante hasta el que se puede cerrar la entrega del relevo de las 07:00 del día `corte`.
create or replace function app.limite_entrega(p_servicio uuid, p_corte date) returns timestamptz
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select (p_corte + app.hora_corte_entrega(p_servicio))
         at time zone coalesce(app.zona_horaria_servicio(p_servicio), 'UTC')
$$;

-- Mismo cuerpo que 0217; agrega la hora de corte vigente.
create or replace function app.config_censo(servicio uuid) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  with c as (
    select cs.umbrales, cs.banderas from public.configuracion_servicio cs
     where cs.servicio_id = config_censo.servicio
  ), sobre as (
    select jsonb_strip_nulls(jsonb_build_object(
             'hb_baja', (select umbrales -> 'hb_minima_cirugia' from c),
             'hb_transfusion', (select umbrales -> 'hb_critica_posquirurgica' from c),
             'edad_valoracion', (select umbrales -> 'edad_valoracion_prequirurgica' from c),
             'estancia_prolongada_dias', (select umbrales -> 'estancia_prolongada_dias' from c),
             'alerta_listo_alta_dias', (select umbrales -> 'alerta_listo_alta_dias' from c),
             'alerta_en_evolucion_dias', (select umbrales -> 'alerta_en_evolucion_dias' from c)))
           || coalesce((select case when jsonb_typeof(banderas -> 'censo') = 'object'
                                    then banderas -> 'censo' end from c), '{}'::jsonb) as o
  )
  select jsonb_object_agg(f.key,
           case when f.key = 'espera_cama_alerta_horas'
                  then to_jsonb(app.umbral_espera_cama(config_censo.servicio))
                when f.key = 'entrega_hora_corte'
                  then to_jsonb(to_char(app.hora_corte_entrega(config_censo.servicio), 'HH24:MI'))
                when jsonb_typeof(s.o -> f.key) = jsonb_typeof(f.value) then s.o -> f.key
                else f.value end)
    from jsonb_each(app.censo_valores_de_fabrica()) f cross join sobre s
$$;

create or replace function app.fn_configurar_corte_entrega(p_hora time) returns text
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe cambia la hora de corte de la entrega' using errcode = '42501';
  end if;
  if p_hora is null or p_hora < time '07:15' or p_hora > time '19:00' then
    raise exception 'La hora de corte va de 07:15 a 19:00' using errcode = '22023';
  end if;
  update public.configuracion_servicio
     set banderas = jsonb_set(case when jsonb_typeof(banderas -> 'censo') = 'object' then banderas
                                   else banderas || '{"censo": {}}'::jsonb end,
                              '{censo,entrega_hora_corte}', to_jsonb(to_char(p_hora, 'HH24:MI')))
   where servicio_id = v_servicio
     and banderas #>> '{censo,entrega_hora_corte}' is distinct from to_char(p_hora, 'HH24:MI');
  return to_char(app.hora_corte_entrega(v_servicio), 'HH24:MI');
end $$;

-- ── 2. Tabla ───────────────────────────────────────────────────────────────────
alter table public.entregas_guardia
  add column if not exists relevo date,
  add column if not exists cerro_quien_recibe boolean not null default false;
comment on column public.entregas_guardia.relevo is
  'Día del corte de las 07:00 del relevo que se entregó (0219). Una sola entrega por servicio y relevo. Nulo en las anteriores a 0219.';
comment on column public.entregas_guardia.cerro_quien_recibe is
  'true: la cerró alguien de la guardia que recibía porque nadie de la que entregaba estuvo presente (0219).';
create unique index if not exists entregas_guardia_una_por_relevo
  on public.entregas_guardia (servicio_id, relevo) where relevo is not null;

-- El disparador que ya pone las guardias del relevo (0185) pone también su día.
create or replace function app.entrega_con_guardias() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v record;
begin
  select * into v from app.relevo_de_entrega(new.servicio_id, coalesce(new.entregada_en, now()));
  new.guardia_entrega_id := v.entrega;
  new.guardia_recibe_id := v.recibe;
  new.relevo := v.corte;
  return new;
end $$;

-- La auditoría reinstala su disparador con las columnas vigentes.
call auditoria.activar('public.entregas_guardia');

-- La entrega de un relevo, si ya hay (las nuevas por su columna; las anteriores, por su fecha).
create or replace function app.entrega_del_relevo(p_servicio uuid, p_corte date)
returns public.entregas_guardia
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select e.* from public.entregas_guardia e
   where e.servicio_id = p_servicio
     and (e.relevo = p_corte
          or (e.relevo is null and e.entregada_en > (p_corte - 3)::timestamptz
              and app.dia_de_guardia(e.entregada_en + interval '12 hours') = p_corte))
   order by e.entregada_en limit 1
$$;

-- ── 3. Quién la cierra ─────────────────────────────────────────────────────────
-- 'entrega' si alguien de la guardia que entrega estuvo presente en su día de guardia (el anterior
-- al corte); 'recibe' si todos faltaron o la guardia no tiene residentes.
create or replace function app.guardia_que_cierra(p_servicio uuid, p_entrega uuid, p_corte date)
returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case when exists (select from app.cobertura_personas(p_servicio, p_corte - 1, p_entrega) x
                            where not x.ausente)
              then 'entrega' else 'recibe' end
$$;

-- ── 4. Cerrar la entrega ───────────────────────────────────────────────────────
create or replace function app.entrega_guardia_json(e public.entregas_guardia) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'id', e.id,
    'entregada_en', e.entregada_en,
    'pacientes', e.pacientes,
    'relevo', e.relevo,
    'guardia_entrega', (select jsonb_build_object('id', g.id, 'nombre', g.nombre)
                          from public.guardias g
                         where g.id = e.guardia_entrega_id and g.servicio_id = e.servicio_id),
    'guardia_recibe', (select jsonb_build_object('id', g.id, 'nombre', g.nombre)
                         from public.guardias g
                        where g.id = e.guardia_recibe_id and g.servicio_id = e.servicio_id),
    'cierre_fuera_del_relevo', e.cierre_fuera_del_relevo,
    'cerro_quien_recibe', e.cerro_quien_recibe)
$$;

create or replace function app.fn_entregar_guardia(
  p_clave_idempotencia uuid, p_pacientes integer default 0, p_secciones jsonb default '{}',
  p_entrega uuid default null, p_recibe uuid default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo uuid := app.personal_actual();
  v_ahora timestamptz := now();
  v_zona text;
  v_relevo record;
  v_nombre text;
  v_nombre_recibe text;
  v_de_entrega boolean;
  v_recibe_cierra boolean := false;
  v_previa public.entregas_guardia;
  r public.entregas_guardia;
begin
  if p_clave_idempotencia is null then
    raise exception 'Falta la clave de la entrega' using errcode = '22023';
  end if;
  -- Doble toque o reintento: la misma entrega.
  select * into r from public.entregas_guardia
   where servicio_id = v_servicio and clave_idempotencia = p_clave_idempotencia;
  if r.id is not null then
    return app.entrega_guardia_json(r);
  end if;
  -- Solo residentes (ni el jefe, ni los médicos de base, ni la computadora del piso sin nombre).
  if v_yo is null or not exists (
       select from public.personal p
        where p.id = v_yo and p.servicio_id = v_servicio and p.tipo = 'residente' and p.activo) then
    raise exception 'La entrega la cierran los residentes de la guardia'
      using errcode = '42501', hint = 'solo_residentes';
  end if;
  if jsonb_typeof(coalesce(p_secciones, '{}'::jsonb)) <> 'object' then
    raise exception 'Secciones inválidas' using errcode = '22023';
  end if;
  select * into v_relevo from app.relevo_de_entrega(v_servicio, v_ahora);
  if v_relevo.entrega is null or v_relevo.recibe is null then
    raise exception 'Faltan las guardias del servicio: el jefe las configura en Configuración › Guardias'
      using errcode = 'P0001', hint = 'sin_guardias';
  end if;
  select g.nombre into v_nombre from public.guardias g
   where g.id = v_relevo.entrega and g.servicio_id = v_servicio;
  select g.nombre into v_nombre_recibe from public.guardias g
   where g.id = v_relevo.recibe and g.servicio_id = v_servicio;
  if (p_entrega is not null and p_entrega is distinct from v_relevo.entrega)
     or (p_recibe is not null and p_recibe is distinct from v_relevo.recibe) then
    raise exception 'Cambió el relevo: ahora entrega la Guardia % a la Guardia %', v_nombre, v_nombre_recibe
      using errcode = 'P0001', hint = 'relevo_cambio';
  end if;
  -- Quién: la guardia que entrega (pertenencia vigente al cerrar, 0187); si nadie de ella estuvo
  -- presente, también la que recibe (y queda anotado).
  v_de_entrega := app.es_de_la_guardia(v_servicio, v_yo, v_relevo.entrega, app.dia_de_guardia(v_ahora));
  if not v_de_entrega then
    if app.guardia_que_cierra(v_servicio, v_relevo.entrega, v_relevo.corte) = 'recibe'
       and app.es_de_la_guardia(v_servicio, v_yo, v_relevo.recibe, v_relevo.corte) then
      v_recibe_cierra := true;
    elsif app.guardia_que_cierra(v_servicio, v_relevo.entrega, v_relevo.corte) = 'recibe' then
      raise exception 'Nadie de la Guardia % estuvo: la cierra la Guardia %', v_nombre, v_nombre_recibe
        using errcode = '42501', hint = 'otra_guardia';
    else
      raise exception 'La entrega la cierra la Guardia %', v_nombre
        using errcode = '42501', hint = 'otra_guardia';
    end if;
  end if;
  v_zona := coalesce(app.zona_horaria_servicio(v_servicio), 'UTC');
  -- Una sola por relevo.
  v_previa := app.entrega_del_relevo(v_servicio, v_relevo.corte);
  if v_previa.id is not null then
    raise exception 'Ya se entregó a las %', to_char(v_previa.entregada_en at time zone v_zona, 'HH24:MI')
      using errcode = 'P0001', hint = 'ya_entregada';
  end if;
  -- Hasta la hora de corte del día del relevo.
  if v_ahora > app.limite_entrega(v_servicio, v_relevo.corte) then
    raise exception 'La entrega de las 07:00 se podía cerrar hasta las %; queda como no entregada',
      to_char(app.hora_corte_entrega(v_servicio), 'HH24:MI')
      using errcode = 'P0001', hint = 'fuera_de_hora';
  end if;
  begin
    insert into public.entregas_guardia (unidad_id, servicio_id, clave_idempotencia, guardia_desde, entrega_por,
                                         entrega_sesion, recibe_id, pacientes, secciones, entregada_en,
                                         cierre_fuera_del_relevo, relevo, cerro_quien_recibe)
    select s.unidad_id, s.id, p_clave_idempotencia, app.guardia_desde(), v_yo, auth.uid(), null,
           greatest(coalesce(p_pacientes, 0), 0), coalesce(p_secciones, '{}'::jsonb), v_ahora, false,
           v_relevo.corte, v_recibe_cierra
      from public.servicios s where s.id = v_servicio
    returning * into r;
  exception when unique_violation then
    -- Dos cierres a la vez: el mismo toque devuelve el suyo; otro relevo ya cerrado, lo dice.
    select * into r from public.entregas_guardia
     where servicio_id = v_servicio and clave_idempotencia = p_clave_idempotencia;
    if r.id is null then
      v_previa := app.entrega_del_relevo(v_servicio, v_relevo.corte);
      raise exception 'Ya se entregó a las %', to_char(v_previa.entregada_en at time zone v_zona, 'HH24:MI')
        using errcode = 'P0001', hint = 'ya_entregada';
    end if;
  end;
  return app.entrega_guardia_json(r);
end $$;

-- ── 5. Estado de la entrega de ahora ───────────────────────────────────────────
create or replace function app.estado_entrega() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_ahora timestamptz := now();
  v_relevo record;
  v_yo uuid;
  v_limite timestamptz;
  v_cierra text;
  v_puedo boolean;
  r public.entregas_guardia;
begin
  if v_servicio is null or not (app.es_jefe() or app.ambito() in ('personal', 'quirofano')) then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_yo := app.personal_actual();
  select * into v_relevo from app.relevo_de_entrega(v_servicio, v_ahora);
  r := app.entrega_del_relevo(v_servicio, v_relevo.corte);
  v_limite := app.limite_entrega(v_servicio, v_relevo.corte);
  v_cierra := case when v_relevo.entrega is not null
                   then app.guardia_que_cierra(v_servicio, v_relevo.entrega, v_relevo.corte) end;
  -- La misma regla que exige app.fn_entregar_guardia.
  v_puedo := r.id is null and v_ahora <= v_limite and v_relevo.recibe is not null
             and v_relevo.entrega is not null
             and (app.es_de_la_guardia(v_servicio, v_yo, v_relevo.entrega, app.dia_de_guardia(v_ahora))
                  or (v_cierra = 'recibe'
                      and app.es_de_la_guardia(v_servicio, v_yo, v_relevo.recibe, v_relevo.corte)));
  return jsonb_build_object(
    'corte', v_relevo.corte,
    'entrega', (select jsonb_build_object('id', g.id, 'nombre', g.nombre) from public.guardias g
                 where g.id = v_relevo.entrega and g.servicio_id = v_servicio),
    'recibe', (select jsonb_build_object('id', g.id, 'nombre', g.nombre) from public.guardias g
                where g.id = v_relevo.recibe and g.servicio_id = v_servicio),
    'limite', v_limite,
    'vencida', r.id is null and v_ahora > v_limite,
    'cierra', v_cierra,
    'puedo_cerrar', coalesce(v_puedo, false),
    'cerrada', case when r.id is not null then app.entrega_guardia_json(r) end);
end $$;

-- ── Privilegios ────────────────────────────────────────────────────────────────
revoke all on function app.hora_corte_entrega(uuid) from public, anon;
grant execute on function app.hora_corte_entrega(uuid) to authenticated, service_role;
revoke all on function app.limite_entrega(uuid, date) from public, anon, authenticated, service_role;
revoke all on function app.fn_configurar_corte_entrega(time) from public, anon;
grant execute on function app.fn_configurar_corte_entrega(time) to authenticated;
revoke all on function app.entrega_del_relevo(uuid, date) from public, anon, authenticated, service_role;
revoke all on function app.guardia_que_cierra(uuid, uuid, date) from public, anon, authenticated, service_role;
