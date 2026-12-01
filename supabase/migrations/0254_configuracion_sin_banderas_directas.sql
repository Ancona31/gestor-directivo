-- 0254 · La configuración del servicio no se escribe saltándose sus reglas (f1-endurecer-piso,
-- hallazgo 10 de docs/auditoria/2026-12-01-cierre-piso.md).
--
-- Antes: el jefe podía `update configuracion_servicio set banderas = …` (grant de 0005:84,
-- política configuracion_editar_jefe) con valores absurdos. Umbral de espera y hora de corte se
-- revalidaban al leer y las columnas las limpiaba la app, pero `vigencia_labs_dias: 99999` salía
-- tal cual de app.config_censo (los laboratorios no vencerían) y `bloqueo_personal_min: 99999`
-- de app.parametro_acceso (el teléfono no se bloquearía nunca).
--
-- 1. Sin escritura directa de banderas: cada ajuste tiene su función con su validación
--    (fn_configurar_vigencia_labs 1–180, fn_configurar_alerta_fuera 1–72,
--    fn_configurar_alerta_pendientes 12–720, fn_configurar_alerta_espera_cama 1–72,
--    fn_configurar_corte_entrega 07:15–19:00, fn_configurar_tratante_modo,
--    fn_configurar_unidades_destino, fn_apagar_columnas_censo, fn_ordenar_columnas_censo,
--    fn_elegir_tipo_hospital). La app no escribe banderas directo (guardarConfiguracion solo toca
--    camas, umbrales, quirófano y turnos).
-- 2. Al leer, lo viejo fuera de rango vale lo de fábrica: app.config_censo valida cada número con
--    el mismo rango que su función (y tratante_modo y unidades_destino con su forma);
--    app.parametro_acceso valida los parámetros de acceso con un rango por clave.
-- 3. Lo que el jefe sí escribe directo (guarda 21) se valida también en la base, no solo en la
--    app: camas censables 1–999 y la forma de quirófano (horas HH:MM, matutino antes que
--    vespertino, tiempo muerto 0–180, cirugías por turno 1–10), como src/lib/dominio/configuracion.ts.
--    Restricciones NOT VALID: valen para toda escritura nueva sin rechazar la migración si algo
--    viejo no cumple (al leer, la app ya cae a sus valores de fábrica).

-- ── 1 ──────────────────────────────────────────────────────────────────────────
revoke update (banderas) on public.configuracion_servicio from authenticated;

-- ── 2 ──────────────────────────────────────────────────────────────────────────
-- Rango [mínimo, máximo] de cada número de banderas.censo que tiene función propia o cuota.
create or replace function app.rango_bandera_censo(clave text)
returns numrange
language sql immutable parallel safe set search_path = pg_catalog as $$
  select case clave
    when 'vigencia_labs_dias' then numrange(1, 180, '[]')
    when 'fuera_alerta_horas' then numrange(1, 72, '[]')
    when 'espera_cama_alerta_horas' then numrange(1, 72, '[]')
    when 'alerta_pendiente_horas' then numrange(12, 720, '[]')
    when 'anular_ingreso_min' then numrange(1, 240, '[]')
    when 'adjuntos_max_por_estancia' then numrange(1, 500, '[]')
    when 'adjuntos_mb_por_estancia' then numrange(1, 2000, '[]')
  end
$$;
revoke all on function app.rango_bandera_censo(text) from public, anon;
-- app.config_censo es invoker y la ejecutan authenticated y service_role (guarda 13).
grant execute on function app.rango_bandera_censo(text) to authenticated, service_role;

create or replace function app.config_censo(servicio uuid)
returns jsonb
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
                when jsonb_typeof(s.o -> f.key) is distinct from jsonb_typeof(f.value) then f.value
                -- 0254: los números con rango, dentro de su rango (y enteros donde la función los
                -- pide enteros); si no, el de fábrica.
                when app.rango_bandera_censo(f.key) is not null
                  then case when (s.o ->> f.key)::numeric <@ app.rango_bandera_censo(f.key)
                                 and (s.o ->> f.key)::numeric = trunc((s.o ->> f.key)::numeric)
                            then s.o -> f.key else f.value end
                when f.key = 'tratante_modo'
                  then case when s.o ->> f.key in ('quien_ingresa', 'rol_al_ingresar', 'rol_al_asignar_cama')
                            then s.o -> f.key else f.value end
                when f.key = 'unidades_destino'
                  then case when jsonb_array_length(s.o -> f.key) <= 40
                                 and not exists (select from jsonb_array_elements(s.o -> f.key) u
                                                  where jsonb_typeof(u) <> 'string')
                            then s.o -> f.key else f.value end
                else s.o -> f.key end)
    from jsonb_each(app.censo_valores_de_fabrica()) f cross join sobre s
$$;

-- Parámetros de acceso (banderas de primer nivel, 0080): número entero dentro de su rango; si
-- no, el de fábrica que pasa quien llama.
create or replace function app.parametro_acceso(servicio uuid, clave text, defecto integer)
returns integer
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((
    select v.n
      from public.configuracion_servicio c
     cross join lateral (select case when jsonb_typeof(c.banderas -> clave) = 'number'
                                       and (c.banderas ->> clave) ~ '^[1-9][0-9]{0,4}$'
                                     then (c.banderas ->> clave)::integer end as n) v
     where c.servicio_id = servicio
       and v.n between 1 and case clave
                               when 'sesion_inactiva_dias' then 365
                               when 'bloqueo_personal_min' then 1440
                               when 'bloqueo_piso_min' then 240
                               when 'dispositivos_por_persona' then 100
                               when 'rafaga_minutos' then 1440
                               when 'rafaga_cambios' then 10000
                               else 99999 end
  ), defecto)
$$;

-- ── 3 ──────────────────────────────────────────────────────────────────────────
create or replace function app.quirofano_valido(q jsonb)
returns boolean
language sql immutable parallel safe set search_path = pg_catalog as $$
  select jsonb_typeof(q) = 'object'
     and (not q ? 'turnos' or (
           jsonb_typeof(q -> 'turnos') = 'object'
           and (not (q -> 'turnos') ? 'matutino' or coalesce(q #>> '{turnos,matutino}', '') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
           and (not (q -> 'turnos') ? 'vespertino' or coalesce(q #>> '{turnos,vespertino}', '') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
           and (not ((q -> 'turnos') ? 'matutino' and (q -> 'turnos') ? 'vespertino')
                or q #>> '{turnos,matutino}' < q #>> '{turnos,vespertino}')))
     and (not q ? 'tiempo_muerto_min' or (
           jsonb_typeof(q -> 'tiempo_muerto_min') = 'number'
           and (q ->> 'tiempo_muerto_min')::numeric = trunc((q ->> 'tiempo_muerto_min')::numeric)
           and (q ->> 'tiempo_muerto_min')::numeric between 0 and 180))
     and (not q ? 'cirugias_por_turno_sin_aviso' or (
           jsonb_typeof(q -> 'cirugias_por_turno_sin_aviso') = 'number'
           and (q ->> 'cirugias_por_turno_sin_aviso')::numeric = trunc((q ->> 'cirugias_por_turno_sin_aviso')::numeric)
           and (q ->> 'cirugias_por_turno_sin_aviso')::numeric between 1 and 10))
$$;
revoke all on function app.quirofano_valido(jsonb) from public, anon;
-- Las restricciones las evalúa quien escribe (guarda 13).
grant execute on function app.quirofano_valido(jsonb) to authenticated, service_role;

alter table public.configuracion_servicio
  add constraint configuracion_camas_censables_maximo check (camas_censables <= 999) not valid,
  add constraint configuracion_quirofano_valido check (app.quirofano_valido(quirofano)) not valid;
