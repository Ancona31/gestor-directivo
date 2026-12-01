-- Vigencia de los laboratorios prequirúrgicos: 30 días desde la fecha de toma (respuesta de
-- Ángel del 30 nov, docs/decisiones/2026-11-30-prueba-jefe-otro-servicio-labs-programar.md, al
-- final). Antes, "vigente" era solo el último valor; ahora la regla vive en UN lugar:
--
--   app.lab_dias_restantes(toma, días, ahora)  la regla pura (espejo: src/lib/dominio/censo/vigencia.ts)
--       = (día de la toma en Mérida + días) − día de hoy en Mérida.
--       ≥ 0: vigente ("vence hoy" con 0); < 0: vencido. Es decir: una toma es vigente mientras
--       no hayan pasado MÁS de N días de calendario (Mérida) desde el día de la toma. La hora no
--       cuenta ("Hoy" sin hora guarda la hora de captura; el día es el que manda).
--   app.vigencia_labs(estancia)  la vigencia de los laboratorios REQUERIDOS del paciente: Hb, TP y
--       plaquetas siempre; glucosa del diabético; TSH del tiroideo (los mismos del semáforo). Solo
--       cuentan los VALORES capturados (una foto de la hoja no es un valor). "aplica" mientras el
--       paciente está en su protocolo prequirúrgico (requiere protocolo, sin egreso y sin cirugía
--       realizada, en un estado previo a la cirugía).
--
-- El plazo es configuración versionada del servicio (banderas.censo.vigencia_labs_dias, 30 de
-- fábrica, ya existía desde 0152); el jefe lo cambia en Configuración › Servicio
-- (app.fn_configurar_vigencia_labs, de 1 a 180 días).
--
-- Efectos (todos se CALCULAN EN LA LECTURA; ninguno depende de un proceso en segundo plano para
-- verse bien):
--   · Semáforo: con laboratorios vencidos el protocolo deja de estar completo (amarillo
--     "Laboratorios vencidos: …"). Así el estado deducido vuelve a "recién ingresado" y
--     "Programar cirugía" pasa a CONDICIONADO con ese motivo (mecanismo de 0152: nunca se borra y
--     conserva su nacimiento). app.protocolo_para_programar ya no repite el motivo.
--   · Renglón de laboratorios del protocolo (app.historial_pendientes): un renglón hecho con los
--     laboratorios ya vencidos sale con "vencido": no cuenta como cumplido.
--   · Renace el pendiente "Pedir laboratorios prequirúrgicos" (app.vencer_laboratorios), de regla
--     con clave del día de vencimiento ('labs_vencidos_AAAAMMDD': idempotente; uno por
--     vencimiento). NO hereda el nacimiento del anterior: vencer es un hecho nuevo (se pidió, se
--     tomó y se cumplió; ahora hay que tomarlos otra vez). Su antigüedad cuenta desde que
--     vencieron y entra a la alerta de pendientes antiguos como cualquier otro. Los renglones de
--     laboratorios anteriores pasan a "Otros pendientes completados".
--   · Un laboratorio capturado solo cierra "Pedir laboratorios" si con él los requeridos quedan
--     completos Y vigentes (antes bastaba con que existieran).
--   · La ficha lee 'vigencia_labs' en app.censo_fila.
-- Cuándo nace el pendiente: al recalcular el estado (cualquier captura) y con pg_cron: a las
-- 00:02 de Mérida (06:02 UTC, justo después del cambio de día) y cada hora con la sincronización
-- de "Programar", que ahora recalcula el estado completo.

-- ── 1. La regla ──────────────────────────────────────────────────────────────────
create or replace function app.lab_dias_restantes(p_tomado_en timestamptz, p_dias integer, p_ahora timestamptz)
returns integer
language sql immutable parallel safe set search_path = pg_catalog, public, pg_temp as $$
  select (app.fecha_merida(p_tomado_en) + greatest(coalesce(p_dias, 30), 1)) - app.fecha_merida(p_ahora)
$$;

-- ¿El paciente está en su protocolo prequirúrgico (la vigencia importa)?
create or replace function app.vigencia_aplica(e public.estancias) returns boolean
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select e.requiere_protocolo and e.egreso_en is null and e.invalidada_en is null
     and e.estado in ('recien_ingresado', 'listo_para_programar', 'programado', 'en_evolucion')
     and not exists (select from public.cirugias c where c.estancia_id = e.id and c.estado = 'realizada')
$$;

create or replace function app.vigencia_labs(e public.estancias) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  -- materialized: cada lectura una sola vez (si no, se repite en cada uso de la columna).
  with cfg as materialized (
    select greatest(coalesce((app.config_censo(e.servicio_id) ->> 'vigencia_labs_dias')::integer, 30), 1) as dias
  ), v as materialized (select app.censo_labs_vigentes(e.id) as labs),
  req as (
    select k, o from unnest(array['hb', 'tp', 'plaquetas']
                || case when 'diabetes' = any (e.comorbilidades) then array['glucosa'] else '{}'::text[] end
                || case when 'tiroides' = any (e.comorbilidades) then array['tsh'] else '{}'::text[] end)
                with ordinality as r (k, o)
  ), x as (
    select req.k, req.o, (v.labs -> req.k ->> 'tomado_en')::timestamptz as tomado_en,
           v.labs -> req.k ->> 'laboratorio_id' as laboratorio_id
      from req, v where jsonb_typeof(v.labs -> req.k) = 'object'
  ), y as materialized (
    select x.*, app.fecha_merida(x.tomado_en) + cfg.dias as vence_el,
           app.lab_dias_restantes(x.tomado_en, cfg.dias, now()) as restantes
      from x, cfg
  )
  select jsonb_build_object(
    'aplica', app.vigencia_aplica(e),
    'dias', (select dias from cfg),
    'labs', coalesce((select jsonb_object_agg(y.k, jsonb_build_object(
                        'tomado_en', y.tomado_en, 'laboratorio_id', y.laboratorio_id,
                        'vence_el', y.vence_el, 'restantes', y.restantes)) from y), '{}'::jsonb),
    'vence_el', (select min(y.vence_el) from y),
    'restantes', (select min(y.restantes) from y),
    'vencidos', coalesce((select jsonb_agg(y.k order by y.o) from y where y.restantes < 0), '[]'::jsonb))
$$;

-- Texto del motivo (mismo en src/lib/dominio/censo/vigencia.ts).
create or replace function app.texto_labs_vencidos(v jsonb) returns text
language sql immutable parallel safe set search_path = pg_catalog, public, pg_temp as $$
  select format('Laboratorios vencidos: %s (más de %s días)',
                (select string_agg(case k when 'hb' then 'Hb' when 'tp' then 'TP' when 'tsh' then 'TSH' else k end, ', '
                                   order by o)
                   from jsonb_array_elements_text(v -> 'vencidos') with ordinality as t (k, o)),
                v ->> 'dias')
$$;

-- ── 2. Configuración: el jefe cambia el plazo ────────────────────────────────────
create or replace function app.fn_configurar_vigencia_labs(p_dias integer) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe cambia la vigencia de los laboratorios' using errcode = '42501';
  end if;
  if p_dias is null or p_dias < 1 or p_dias > 180 then
    raise exception 'La vigencia va de 1 a 180 días' using errcode = '22023';
  end if;
  update public.configuracion_servicio
     set banderas = jsonb_set(case when jsonb_typeof(banderas -> 'censo') = 'object' then banderas
                                   else banderas || '{"censo": {}}'::jsonb end,
                              '{censo,vigencia_labs_dias}', to_jsonb(p_dias))
   where servicio_id = v_servicio
     and (app.config_censo(v_servicio) ->> 'vigencia_labs_dias')::numeric is distinct from p_dias;
  -- Lo que cambia con el plazo se ve al leer; el pendiente nace en la próxima sincronización o
  -- al recalcular a cada paciente ahora mismo (barato: los activos con protocolo del servicio).
  perform app.recalcular_estado(e.id) from public.estancias e
   where e.servicio_id = v_servicio and e.egreso_en is null and e.invalidada_en is null and e.requiere_protocolo;
  return (app.config_censo(v_servicio) ->> 'vigencia_labs_dias')::numeric::integer;
end $$;

-- ── 3. Semáforo: con laboratorios vencidos el protocolo no está completo ─────────
-- Sobre la definición vigente (0138): se agrega el amarillo antes de los estudios abiertos.
do $$
declare
  def text := pg_get_functiondef('app.semaforo_prequirurgico(public.estancias)'::regprocedure);
  nueva text;
begin
  if position('labs_vencidos' in def) > 0 then
    return;
  end if;
  nueva := replace(def, $v$  abiertos := array(select distinct p.tipo::text from public.pendientes p$v$,
$v$  -- Vigencia (0155): solo cuentan los valores; vencidos = el protocolo no está completo.
  vig := app.vigencia_labs(e);
  if (vig ->> 'aplica')::boolean and jsonb_array_length(vig -> 'vencidos') > 0 then
    motivos := motivos || jsonb_build_object('clave', 'labs_vencidos', 'nivel', 'amarillo',
      'texto', app.texto_labs_vencidos(vig));
  end if;
  abiertos := array(select distinct p.tipo::text from public.pendientes p$v$);
  nueva := replace(nueva, $v$  m record;
begin$v$, $v$  m record;
  vig jsonb;
begin$v$);
  if nueva = def or position('vig jsonb;' in nueva) = 0 or position('labs_vencidos' in nueva) = 0 then
    raise exception 'app.semaforo_prequirurgico cambió: revisa dónde agregar la vigencia';
  end if;
  execute nueva;
end $$;

-- ── 4. "Programar": el motivo de vencidos viene del semáforo ─────────────────────
create or replace function app.protocolo_para_programar(e public.estancias) returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  motivos text[] := '{}';
  m jsonb;
  t text;
  vencidos boolean := false;
begin
  if not e.requiere_protocolo then
    return jsonb_build_object('cumple', false, 'motivos', jsonb_build_array('No requiere protocolo prequirúrgico'));
  end if;
  if e.estado not in ('recien_ingresado', 'listo_para_programar') then
    motivos := motivos || case e.estado
      when 'en_evolucion' then 'En evolución' || coalesce(': ' || nullif(trim(e.estado_motivo), ''), '')
      when 'programado' then 'Ya está programado'
      else 'Ya no está en protocolo (' || replace(e.estado::text, '_', ' ') || ')' end;
  end if;
  for m in select * from jsonb_array_elements(app.semaforo_prequirurgico(e) -> 'motivos') loop
    motivos := motivos || (m ->> 'texto');
    vencidos := vencidos or m ->> 'clave' = 'labs_vencidos';
  end loop;
  for t in select distinct x.tipo::text from public.pendientes x
            where x.estancia_id = e.id and x.estado = 'abierto'
              and x.tipo in ('labs_prequirurgicos', 'labs_tomados', 'actualizar_labs', 'tomar_tsh')
            order by 1 loop
    -- El "Pedir laboratorios" que renació por vencimiento ya está dicho ("Laboratorios vencidos").
    continue when t = 'labs_prequirurgicos' and vencidos;
    motivos := motivos || case t
      when 'labs_prequirurgicos' then 'Faltan laboratorios prequirúrgicos'
      when 'labs_tomados' then 'Falta el resultado de laboratorios'
      when 'actualizar_labs' then 'Faltan laboratorios actualizados'
      else 'Falta TSH' end;
  end loop;
  return jsonb_build_object('cumple', cardinality(motivos) = 0, 'motivos', to_jsonb(motivos));
end $$;

-- ── 5. Renace "Pedir laboratorios" al vencer ─────────────────────────────────────
create or replace function app.vencer_laboratorios(p_estancia uuid) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias;
  v jsonb;
  v_id uuid;
begin
  select * into e from public.estancias where id = p_estancia;
  if e.id is null then
    return null;
  end if;
  v := app.vigencia_labs(e);
  if not (v ->> 'aplica')::boolean or jsonb_array_length(v -> 'vencidos') = 0 then
    -- El que renació por vencimiento ya no hace falta (p. ej. el jefe alargó la vigencia).
    update public.pendientes
       set estado = 'cancelado', cerrado_en = now(), cerrado_por = app.personal_actual(),
           cierre_decision = 'no_aplica', cierre_nota = 'Los laboratorios ya no están vencidos'
     where estancia_id = e.id and tipo = 'labs_prequirurgicos' and estado = 'abierto' and datos ? 'vencimiento';
    return null;
  end if;
  if e.estado not in ('recien_ingresado', 'listo_para_programar') then
    return null;
  end if;
  -- Ya se pidieron (o se tomaron y falta el resultado, o se pidió actualizarlos): nada nuevo.
  if exists (select from public.pendientes x
              where x.estancia_id = e.id and x.estado = 'abierto'
                and x.tipo in ('labs_prequirurgicos', 'labs_tomados', 'actualizar_labs')) then
    return null;
  end if;
  -- Nacimiento propio (origen regla, sin anterior): vencer es un hecho nuevo.
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, regla_clave, datos)
  values (e.unidad_id, e.servicio_id, e.id, 'labs_prequirurgicos', 'Los anteriores vencieron', 'regla',
          'labs_vencidos_' || to_char((select min((x.value ->> 'vence_el')::date) from jsonb_each(v -> 'labs') x
                                        where (x.value ->> 'restantes')::integer < 0), 'YYYYMMDD'),
          jsonb_build_object('vencimiento', jsonb_build_object(
            'vencidos', v -> 'vencidos', 'dias', (v ->> 'dias')::integer,
            'vencio_el', (select min((x.value ->> 'vence_el')::date) + 1 from jsonb_each(v -> 'labs') x
                           where (x.value ->> 'restantes')::integer < 0))))
  on conflict do nothing
  returning id into v_id;
  return v_id;
end $$;

-- Recalcular el estado también hace nacer "Pedir laboratorios" si vencieron (antes del estado y
-- de "Programar", para que ambos ya lo vean).
create or replace function app.recalcular_estado(estancia uuid) returns public.estado_estancia
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias;
  nuevo public.estado_estancia;
begin
  select * into e from public.estancias where id = recalcular_estado.estancia;
  if e.id is null or e.egreso_en is not null then
    return e.estado;
  end if;
  perform app.vencer_laboratorios(e.id);
  nuevo := app.estado_derivado(e);
  if nuevo is distinct from e.estado then
    update public.estancias set estado = nuevo where id = e.id;
  end if;
  perform app.sincronizar_programar(e.id);
  return nuevo;
end $$;

-- La tarea programada recalcula todo (vencimiento, estado y "Programar").
create or replace function app.sincronizar_programar_todos() returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  x record;
  n integer := 0;
begin
  for x in select e.id from public.estancias e
            where e.egreso_en is null and e.invalidada_en is null and e.requiere_protocolo loop
    perform app.recalcular_estado(x.id);
    n := n + 1;
  end loop;
  return n;
end $$;

-- ── 6. Capturar solo cierra "Pedir laboratorios" con los requeridos vigentes ─────
do $$
declare
  def text := pg_get_functiondef('app.censo_capturar_fijos(public.estancias, public.baterias_laboratorio, numeric, numeric, integer, numeric, numeric, uuid)'::regprocedure);
  nueva text;
begin
  if position('vigencia_labs' in def) > 0 then
    return;
  end if;
  nueva := replace(def, $v$     and v_labs -> 'plaquetas' <> 'null'::jsonb then$v$,
$v$     and v_labs -> 'plaquetas' <> 'null'::jsonb
     and jsonb_array_length(app.vigencia_labs(e) -> 'vencidos') = 0 then$v$);
  if nueva = def then
    raise exception 'app.censo_capturar_fijos cambió: revisa dónde exigir la vigencia';
  end if;
  execute nueva;
end $$;

-- ── 7. Lectura ───────────────────────────────────────────────────────────────────
-- La ficha: vigencia de los laboratorios del paciente.
do $$
declare
  def text := pg_get_functiondef('app.censo_fila(public.estancias)'::regprocedure);
  nueva text;
begin
  if position('vigencia_labs' in def) > 0 then
    return;
  end if;
  nueva := replace(def, $v$    'labs', app.censo_labs_vigentes(e.id),$v$, $v$    'labs', app.censo_labs_vigentes(e.id),
    'vigencia_labs', app.vigencia_labs(e),$v$);
  if nueva = def then
    raise exception 'app.censo_fila cambió: revisa dónde agregar vigencia_labs';
  end if;
  execute nueva;
end $$;

-- Historial (0142) + vigencia: el renglón de laboratorios del protocolo hecho con laboratorios ya
-- vencidos sale con "vencido" (no cuenta como cumplido); los renglones de laboratorios anteriores
-- al último vencimiento pasan a "otros" (completados).
create or replace function app.historial_pendientes(p_estancia uuid) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  with est as (
    select e.*, app.vigencia_labs(e) as vig from public.estancias e where e.id = p_estancia
  ), corte as (
    -- Nacimiento del último "Pedir laboratorios" que renació por vencimiento.
    select max(x.creado_en) as en from public.pendientes x
     where x.estancia_id = p_estancia and x.tipo = 'labs_prequirurgicos' and x.datos ? 'vencimiento'
  ), vivos as (
    select p.* from public.pendientes p
     where p.estancia_id = p_estancia
       and not exists (select from public.pendientes s
                        where s.anterior_id = p.id and s.tipo = p.tipo and s.estancia_id = p.estancia_id)
  ), clasificados as (
    select v.*,
           v.tipo in ('labs_prequirurgicos', 'labs_tomados', 'ecg', 'rx_lesion', 'rx_torax', 'vpo', 'vpa', 'tomar_tsh')
           and not (v.tipo in ('labs_prequirurgicos', 'labs_tomados') and v.estado <> 'abierto'
                    and v.creado_en < coalesce((select en from corte), '-infinity')) as de_protocolo
      from vivos v
  ), protocolo as (
    select c.* from clasificados c
     where c.de_protocolo
       and not (c.estado = 'cancelado' and c.cierre_nota is not distinct from 'Sin protocolo prequirúrgico')
       and c.cierre_decision is distinct from 'anulado'
  )
  select jsonb_build_object(
    'protocolo', (select coalesce(jsonb_agg(
                    app.pendiente_historial_json((select p from public.pendientes p where p.id = x.id))
                    || case when x.tipo in ('labs_prequirurgicos', 'labs_tomados') and x.estado = 'resuelto'
                                 and ((select vig ->> 'aplica' from est))::boolean
                                 and jsonb_array_length((select vig -> 'vencidos' from est)) > 0
                            then jsonb_build_object('vencido', true) else '{}'::jsonb end
                    order by array_position(array['labs_prequirurgicos', 'labs_tomados', 'tomar_tsh', 'ecg',
                                                  'rx_lesion', 'rx_torax', 'vpo', 'vpa']::public.tipo_pendiente[], x.tipo),
                             x.creado_en, x.id), '[]'::jsonb)
                    from protocolo x),
    'otros', (select coalesce(jsonb_agg(app.pendiente_historial_json((select p from public.pendientes p where p.id = x.id))
                                        order by x.cerrado_en desc, x.id), '[]'::jsonb)
                from clasificados x
               where x.estado <> 'abierto' and x.cierre_decision is distinct from 'anulado'
                 and not x.de_protocolo),
    -- Solo el jefe: lo anulado, apagado, con motivo y quién (si se anuló y se volvió a pedir, lo nota aquí).
    'anulados', case when app.es_jefe() then (
      select coalesce(jsonb_agg(app.pendiente_historial_json((select p from public.pendientes p where p.id = x.id))
                                order by x.cerrado_en desc, x.id), '[]'::jsonb)
        from vivos x where x.cierre_decision = 'anulado') else '[]'::jsonb end)
$$;

-- ── 8. Privilegios (misma lista en 999) ──────────────────────────────────────────
revoke all on function app.lab_dias_restantes(timestamptz, integer, timestamptz) from public;
grant execute on function app.lab_dias_restantes(timestamptz, integer, timestamptz) to authenticated, service_role;
revoke all on function app.vigencia_aplica(public.estancias) from public;
grant execute on function app.vigencia_aplica(public.estancias) to authenticated, service_role;
revoke all on function app.vigencia_labs(public.estancias) from public;
grant execute on function app.vigencia_labs(public.estancias) to authenticated, service_role;
revoke all on function app.texto_labs_vencidos(jsonb) from public;
grant execute on function app.texto_labs_vencidos(jsonb) to authenticated, service_role;
revoke all on function app.fn_configurar_vigencia_labs(integer) from public;
grant execute on function app.fn_configurar_vigencia_labs(integer) to authenticated;
revoke all on function app.vencer_laboratorios(uuid) from public;

-- Quien ya tiene laboratorios vencidos hoy: renace su pendiente y se recalcula.
do $$ begin perform app.sincronizar_programar_todos(); end $$;

-- 00:02 de Mérida (06:02 UTC; Mérida no cambia de horario): lo que venció con el cambio de día.
do $$
begin
  if not exists (select from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron no está disponible: no se programa vencer_laboratorios (normal en el Postgres local de pruebas)';
    return;
  end if;
  create extension if not exists pg_cron;
  if not has_function_privilege('cron.schedule(text, text, text)', 'EXECUTE') then
    raise exception 'El rol % no puede ejecutar cron.schedule; concédelo antes de esta migración',
      current_user using errcode = '42501';
  end if;
  perform cron.schedule('vencer_laboratorios', '2 6 * * *', 'select app.sincronizar_programar_todos()');
end $$;
