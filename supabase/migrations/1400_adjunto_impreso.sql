-- 1400 · Imprimir un documento del paciente queda en la bitácora como «imprimir», no como «compartir».
-- «compartir» sigue siendo la salida por el menú del teléfono, que ahí también es el camino para imprimir.
--
--  · app.fn_registrar_impreso(archivo): las mismas reglas que app.fn_registrar_compartido (0078). No imprime nada: solo
--    lo registra, antes de abrir la ventana de imprimir.
-- Varias unidades: el servicio sale de la sesión.

alter type auditoria.accion_lectura add value if not exists 'imprimir';

create or replace function app.fn_registrar_impreso(p_archivo uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  a public.archivos;
begin
  select x.* into a from public.archivos x
   where x.id = p_archivo and x.servicio_id = v_servicio and x.tipo in ('estudio', 'documento')
     and x.subido_en is not null and x.anulado_en is null
     and app.puede_leer_objeto(x.bucket, x.ruta);
  if a.id is null then
    raise exception 'Adjunto no disponible' using errcode = 'P0002';
  end if;
  perform app.registrar_lectura('archivo', a.id, 'imprimir');
  return jsonb_build_object('archivo_id', a.id, 'registrado_en', clock_timestamp());
end $$;

revoke all on function app.fn_registrar_impreso(uuid) from public, anon;
grant execute on function app.fn_registrar_impreso(uuid) to authenticated;
