-- Lectura de "Fuera de la unidad" (0166).
--
-- · app.censo_fila: agrega 'fuera' (la salida abierta o null: destino, motivo, desde cuándo y
--   quién) y 'salidas_unidad' (historial: salidas que ocurrieron, con regreso y duración). Con eso
--   lo leen el censo (lista y tabla), la ficha, Hoy en el piso, la entrega de guardia y el tablero
--   del jefe, sin lecturas nuevas.
-- · app.censo_valores_de_fabrica: 'fuera_alerta_horas' = 8 (umbral de "lleva mucho fuera"; lo
--   cambia el jefe en Configuración › Servicio con app.fn_configurar_alerta_fuera).
-- Ambas se modifican SOBRE la definición vigente (reemplazo de texto con comprobación), para no
-- pisar lo que otras migraciones les hayan agregado.

do $$
declare
  def text := pg_get_functiondef('app.censo_fila(public.estancias)'::regprocedure);
  viejo text := $v$  select jsonb_build_object(
    'estancia_id', e.id,$v$;
  -- En un objeto aparte: jsonb_build_object admite a lo más 100 argumentos y la fila ya trae muchos.
  nuevo text := $v$  select jsonb_build_object('fuera', app.fuera_de_unidad_json(e),
                            'salidas_unidad', app.salidas_de_unidad_json(e)) || jsonb_build_object(
    'estancia_id', e.id,$v$;
begin
  if position('fuera_de_unidad_json' in def) > 0 then
    return;
  end if;
  if position(viejo in def) = 0 then
    raise exception 'app.censo_fila cambió: revisa dónde agregar fuera y salidas_unidad';
  end if;
  execute replace(def, viejo, nuevo);
end $$;

do $$
declare
  def text := pg_get_functiondef('app.censo_valores_de_fabrica()'::regprocedure);
  nueva text;
begin
  if position('fuera_alerta_horas' in def) > 0 then
    return;
  end if;
  nueva := regexp_replace(def, 'jsonb_build_object\(', 'jsonb_build_object(''fuera_alerta_horas'', 8, ');
  if nueva = def then
    raise exception 'app.censo_valores_de_fabrica cambió: revisa dónde agregar fuera_alerta_horas';
  end if;
  execute nueva;
end $$;
