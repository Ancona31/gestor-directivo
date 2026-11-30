-- Historial de pendientes en la ficha (docs/decisiones/2026-11-30-historial-de-pendientes.md).
--
-- Un pendiente resuelto ya NO se borra ni se reabre (0040: lo cerrado es historia; 0070:
-- deshacer abre uno nuevo encadenado): el historial es cuestión de LECTURA. Esta migración solo
-- agrega una lectura, sin tablas ni privilegios de tabla nuevos (guarda 16).
--
-- app.historial_pendientes(estancia) → {protocolo: [...], otros: [...]}
--   protocolo  los renglones del protocolo prequirúrgico (los mismos de app.fn_requiere_protocolo:
--              labs prequirúrgicos, "¿ya se tomaron?", ECG, tele de tórax, VPO, VPA, TSH) en
--              CUALQUIER estado: abiertos, hechos (con fecha y quién) y "no aplica" (salvo los que
--              cerró "Sin protocolo prequirúrgico", que no son del paciente).
--   otros      los demás pendientes YA CERRADOS (hechos o no aplica), del más reciente al más
--              antiguo: el historial de "Otros pendientes". Los abiertos siguen en la ficha.
--   Ninguno incluye un cierre que se deshizo (tiene un sucesor del mismo tipo con anterior_id =
--   él): ese renglón vive en el nuevo.
--   Cada renglón: id, tipo, descripcion, estado, origen, cierre_decision, cierre_nota, creado_en,
--   cerrado_en, cerrado_por {id, nombre} y sus fotos (adjuntos confirmados ligados, 0120/0135).
-- SECURITY INVOKER: la RLS de pendientes (jefe y personal del servicio), adjuntos y archivos
-- decide; quirófano y otro servicio no ven nada. "Hoy en el piso" no cambia.

create or replace function app.pendiente_historial_json(p public.pendientes) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'id', p.id, 'tipo', p.tipo, 'descripcion', p.descripcion, 'estado', p.estado, 'origen', p.origen,
    'cierre_decision', p.cierre_decision, 'cierre_nota', p.cierre_nota,
    'creado_en', p.creado_en, 'cerrado_en', p.cerrado_en,
    'cerrado_por', case when p.cerrado_por is not null then jsonb_build_object(
      'id', p.cerrado_por,
      'nombre', (select m.nombre_completo from public.personal m where m.id = p.cerrado_por)) end,
    'fotos', (select coalesce(jsonb_agg(app.adjunto_json(j, a) order by j.creado_en desc), '[]'::jsonb)
                from public.adjuntos j join public.archivos a on a.id = j.archivo_id
               where j.pendiente_id = p.id and a.subido_en is not null))
$$;

create or replace function app.historial_pendientes(p_estancia uuid) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  with vivos as (
    select p.* from public.pendientes p
     where p.estancia_id = p_estancia
       and not exists (select from public.pendientes s
                        where s.anterior_id = p.id and s.tipo = p.tipo and s.estancia_id = p.estancia_id)
  ), protocolo as (
    select v.* from vivos v
     where v.tipo in ('labs_prequirurgicos', 'labs_tomados', 'ecg', 'rx_torax', 'vpo', 'vpa', 'tomar_tsh')
       and not (v.estado = 'cancelado' and v.cierre_nota is not distinct from 'Sin protocolo prequirúrgico')
  )
  select jsonb_build_object(
    'protocolo', (select coalesce(jsonb_agg(app.pendiente_historial_json(x)
                    order by array_position(array['labs_prequirurgicos', 'labs_tomados', 'tomar_tsh', 'ecg',
                                                  'rx_torax', 'vpo', 'vpa']::public.tipo_pendiente[], x.tipo),
                             x.creado_en, x.id), '[]'::jsonb)
                    from protocolo x),
    'otros', (select coalesce(jsonb_agg(app.pendiente_historial_json(x) order by x.cerrado_en desc, x.id), '[]'::jsonb)
                from vivos x
               where x.estado <> 'abierto'
                 and x.tipo not in ('labs_prequirurgicos', 'labs_tomados', 'ecg', 'rx_torax', 'vpo', 'vpa', 'tomar_tsh')))
$$;

-- ── Ejecución (misma lista en 999) ─────────────────────────────────────────────
revoke all on function app.pendiente_historial_json(public.pendientes) from public;
grant execute on function app.pendiente_historial_json(public.pendientes) to authenticated;
revoke all on function app.historial_pendientes(uuid) from public;
grant execute on function app.historial_pendientes(uuid) to authenticated;
