-- Entrega de guardia: sección "Fuera de la unidad" (aprobada por el dueño el 30 nov, sobre 0166).
--
-- Clave 'fuera', después de "Egresos detenidos" y antes de "Laboratorios de la guardia" (el orden
-- fijo sigue: ingresos, posoperados, altas, prealtas, detenidos, fuera, laboratorios). Lista:
--   · a quien ESTÁ fuera al momento de entregar (su fila trae 'fuera': destino, motivo, desde);
--   · a quien SALIÓ Y REGRESÓ durante la guardia que se entrega: 'salidas_guardia' con cada salida
--     cuyo regreso cae en la guardia (destino, motivo, salida, regreso).
-- La sección trae además 'umbral_horas' (fuera_alerta_horas) para el tono de atención.
-- Los que están fuera van primero (el más antiguo arriba); luego los que regresaron, por cama.
-- Se modifica SOBRE la definición vigente (reemplazo de texto con comprobación).

do $$
declare
  def text := pg_get_functiondef('app.entrega_de_guardia()'::regprocedure);
  ancla text := $v$    -- Ronda 3: laboratorios personalizados tomados o capturados en la guardia$v$;
  nueva text := $v$    -- Fuera de la unidad (0168): los que están fuera y los que salieron y regresaron en la guardia
    jsonb_build_object('clave', 'fuera', 'titulo', 'Fuera de la unidad',
                       'umbral_horas', (app.config_censo((select id from s)) ->> 'fuera_alerta_horas')::numeric,
                       'pacientes', coalesce((
      select jsonb_agg(app.censo_fila(e) || jsonb_build_object('salidas_guardia', fg.lista)
                       order by fa.salio_en nulls last, e.cama nulls last, e.ingreso_en)
        from act e
        left join lateral (
          select x.salio_en from public.salidas_de_unidad x
           where x.estancia_id = e.id and x.cierre is null) fa on true
        cross join lateral (
          select coalesce(jsonb_agg(app.salida_unidad_json(x) order by x.salio_en), '[]'::jsonb) as lista,
                 count(*) as n
            from public.salidas_de_unidad x
           where x.estancia_id = e.id and x.cierre = 'regreso'
             and x.cerrada_en >= (select desde from g) and x.cerrada_en < (select hasta from g)) fg
       where fa.salio_en is not null or fg.n > 0), '[]'::jsonb)),
$v$;
begin
  if position('''clave'', ''fuera''' in def) > 0 then
    return;
  end if;
  if position(ancla in def) = 0 then
    raise exception 'app.entrega_de_guardia cambió: revisa dónde agregar la sección fuera';
  end if;
  execute replace(def, ancla, nueva || ancla);
end $$;
