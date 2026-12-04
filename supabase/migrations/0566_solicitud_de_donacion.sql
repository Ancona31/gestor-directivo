-- 0566 · Donadores: su propia «Solicitud de donación» (u2; Ángel, 4 dic;
-- docs/especificacion/origen/pendientes-con-categoria.md § C e iniciar-protocolo-y-material.md).
--
-- Ángel: «La hoja de donación para el familiar va con los datos del paciente y con la cantidad de
-- paquetes globulares que se solicitan para donar. Debe ser el mismo documento prácticamente, pero
-- debe decir: “Se requieren 2 paquetes globulares, gestionar donación de sangre”, y eso se le entrega
-- al familiar para que vaya a trabajo social, banco de sangre…».
--
--  1. La hoja sigue siendo el formato «transfusion» (la de hemoderivados), con dos llaves nuevas en su
--     contenido: `donacion` (true: la plantilla la titula «Solicitud de donación» y lleva la leyenda
--     con los paquetes) y `tipo_sangre` (el que se dijo al pedirlos, si el expediente no lo trae).
--     Solo se agregan llaves: lo ya emitido sigue siendo válido.
--  2. Ya no comparte la hoja de «Transfundir» (0551): son documentos distintos. Se quitan los dos
--     disparadores que la compartían (al nacer los donadores y al imprimir la de «Transfundir»). Lo
--     ya compartido se queda como está (nada se borra) y «Deshacer» la impresión de «Transfundir»
--     sigue deshaciendo lo que compartió entonces (app.donadores_al_deshacer, sin cambios).
--  3. Los paquetes y el tipo de sangre del pendiente los valida app.pendiente_datos_pedido (0565).

-- ── 1. Llaves del contenido ────────────────────────────────────────────────────
create or replace function app.llaves_contenido_formato(p_formato text) returns text[]
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select case p_formato
    when 'estudios' then array['laboratorio', 'rayos']
    when 'servicios' then array['para', 'motivo', 'diagnostico']
    when 'referencia' then array['prioridad', 'especialidad', 'unidad_destino', 'delegacion_destino',
                                 'diagnostico', 'resumen', 'motivo']
    when 'hoja_quirurgica' then array['prioridad', 'tipo', 'anestesia', 'sangre_quirofano_ml',
                                      'sangre_reserva_ml', 'fecha_solicitada', 'hora', 'tiempo_estimado',
                                      'diagnostico', 'operacion']
    when 'consentimiento' then array['tipo', 'diagnostico', 'procedimiento', 'riesgos', 'beneficios']
    when 'material' then array['material', 'alternativo', 'fecha_cirugia', 'diagnostico']
    when 'transfusion' then array['producto', 'producto_otro', 'prioridad', 'paquetes', 'inmediata_ml',
                                  'reserva_ml', 'transfusiones_previas', 'reacciones', 'fecha_operacion',
                                  'hora_operacion', 'diagnostico', 'donacion', 'tipo_sangre']
  end
$$;

-- ── 2. Sin compartir la hoja de «Transfundir» ──────────────────────────────────
drop trigger donadores_al_nacer on public.pendientes;
drop trigger donadores_al_imprimir on public.pendiente_solicitudes;
comment on function app.donadores_al_nacer() is
  'Sin uso desde 0566: los donadores ya no comparten la hoja de «Transfundir» (llevan su Solicitud de donación).';
comment on function app.donadores_al_imprimir() is
  'Sin uso desde 0566: los donadores ya no comparten la hoja de «Transfundir» (llevan su Solicitud de donación).';
comment on function app.donadores_al_deshacer() is
  'Lo que se compartió antes de 0566 (hoja de «Transfundir» con los donadores) se deshace junto con ella.';
