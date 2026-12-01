-- El umbral de espera de cama en Urgencias sale del tipo de hospital (integración de
-- f1-fuera-cama 0193 con f1-columnas-tipo-hospital 0205).
--
-- · app.umbral_espera_cama(servicio) sigue siendo el ÚNICO punto de lectura. Orden:
--     1. el ajuste a mano del jefe (banderas.censo.espera_cama_alerta_horas, 1–72 h);
--     2. el del tipo de hospital (app.umbral_urgencias_por_tipo: 12 h segundo nivel, 8 h tercero);
--     3. 8 h (el de fábrica de hoy, sin tipo elegido).
--   Antes leía app.config_censo, que ya mezclaba el 8 de fábrica: el tipo nunca habría entrado.
-- · app.config_censo devuelve en 'espera_cama_alerta_horas' ese mismo valor (el efectivo), así la
--   app (umbralEsperaCama(cfg)), la entrega, el tablero y Configuración › Servicio leen lo mismo
--   sin otra lectura. app.fn_configurar_alerta_espera_cama no cambia: escribe el ajuste a mano.
-- · Elegir otro tipo retira el ajuste a mano (0205): el tipo lo asigna; el jefe puede volver a
--   ajustarlo después.

create or replace function app.umbral_espera_cama(p_servicio uuid) returns integer
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(
    (select case when jsonb_typeof(c.banderas #> '{censo,espera_cama_alerta_horas}') = 'number'
                  and (c.banderas #>> '{censo,espera_cama_alerta_horas}')::numeric between 1 and 72
                 then (c.banderas #>> '{censo,espera_cama_alerta_horas}')::numeric::integer end
       from public.configuracion_servicio c
      where c.servicio_id = p_servicio),
    app.umbral_urgencias_por_tipo(p_servicio),
    8)
$$;

-- Mismo cuerpo que 0040; solo agrega el umbral efectivo de espera de cama.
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
                when jsonb_typeof(s.o -> f.key) = jsonb_typeof(f.value) then s.o -> f.key
                else f.value end)
    from jsonb_each(app.censo_valores_de_fabrica()) f cross join sobre s
$$;

-- config_censo la llama también con la clave de servicio (impreso, tareas): mismo grant que ella.
grant execute on function app.umbral_espera_cama(uuid) to service_role;
