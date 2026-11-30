-- Lectura de lo nuevo de 0151–0152 (otro servicio y "Programar").
--
-- · app.grupo_pendiente: "¿Va a requerir cirugía?" va con las preguntas del ingreso; "Anotar la
--   cama" con "A cargo de otro servicio"; "Programar cirugía" tiene su propio grupo en Hoy en el
--   piso ("programar").
-- · app.censo_fila: agrega 'cama_ajena' (la cama es de otro servicio: se pinta con su color y no
--   cuenta en la ocupación) y 'programar' (app.programar_json: condición, faltantes, historial).
-- · app.hoy_en_el_piso: "sin cama" de la guardia y la lista de ingresos usan cama_ajena (no la
--   vía); cada ingreso trae 'cama_ajena'.
-- censo_fila y hoy_en_el_piso se modifican SOBRE la definición vigente (reemplazo de texto con
-- comprobación), para no pisar lo que otras migraciones les hayan agregado antes.

create or replace function app.grupo_pendiente(tipo public.tipo_pendiente) returns text
language sql immutable parallel safe as $$
  select case tipo::text
    when 'labs_prequirurgicos' then 'laboratorios' when 'labs_tomados' then 'laboratorios'
    when 'actualizar_labs' then 'laboratorios' when 'tomar_tsh' then 'laboratorios'
    when 'lab_especial' then 'laboratorios'
    when 'hb_posquirurgica' then 'hb_posquirurgica'
    when 'rx_torax' then 'rayos_x' when 'rx_control' then 'rayos_x' when 'rx_lesion' then 'rayos_x'
    when 'ecg' then 'ecg' when 'vpo' then 'vpo' when 'vpa' then 'vpa'
    when 'envio_tercer_nivel' then 'tercer_nivel' when 'curacion' then 'curaciones'
    when 'donadores' then 'sangre' when 'transfundir' then 'sangre'
    when 'preguntar_cronicas' then 'preguntas' when 'preguntar_alergias' then 'preguntas'
    when 'preguntar_anticoagulante' then 'preguntas' when 'preguntar_cirugia' then 'preguntas'
    when 'codigo_cie10' then 'preguntas' when 'complemento_diagnostico' then 'preguntas'
    when 'solicitar_ambulancia' then 'ambulancia'
    when 'a_cargo_otro_servicio' then 'otro_servicio' when 'anotar_cama' then 'otro_servicio'
    when 'programar_cirugia' then 'programar'
    else 'otros' end
$$;

do $$
declare
  def text := pg_get_functiondef('app.censo_fila(public.estancias)'::regprocedure);
  nueva text := def;
begin
  nueva := replace(nueva, $v$    'cama', e.cama,$v$, $v$    'cama', e.cama,
    'cama_ajena', e.cama_ajena,$v$);
  nueva := replace(nueva, $v$    'semaforo', app.semaforo_prequirurgico(e),$v$, $v$    'semaforo', app.semaforo_prequirurgico(e),
    'programar', app.programar_json(e),$v$);
  if nueva = def or position('''cama_ajena''' in nueva) = 0 or position('''programar''' in nueva) = 0 then
    raise exception 'app.censo_fila cambió: revisa dónde agregar cama_ajena y programar';
  end if;
  execute nueva;
end $$;

do $$
declare
  def text := pg_get_functiondef('app.hoy_en_el_piso()'::regprocedure);
  nueva text := def;
begin
  nueva := replace(nueva, $v$  select e.id, pa.nombre_completo as nombre, e.cama, e.via_ingreso, e.ingreso_en, e.egreso_en,$v$,
                          $v$  select e.id, pa.nombre_completo as nombre, e.cama, e.cama_ajena, e.via_ingreso, e.ingreso_en, e.egreso_en,$v$);
  nueva := replace(nueva, $v$where cama is null and via_ingreso <> 'otro_servicio' and egreso_en is null$v$,
                          $v$where cama is null and not cama_ajena and egreso_en is null$v$);
  nueva := replace(nueva, $v$'via_ingreso', i.via_ingreso, 'ingreso_en', i.ingreso_en,$v$,
                          $v$'via_ingreso', i.via_ingreso, 'cama_ajena', i.cama_ajena, 'ingreso_en', i.ingreso_en,$v$);
  if position('not cama_ajena and egreso_en is null' in nueva) = 0
     or position('''cama_ajena'', i.cama_ajena' in nueva) = 0 then
    raise exception 'app.hoy_en_el_piso cambió: revisa "sin cama" y la lista de ingresos';
  end if;
  execute nueva;
end $$;
