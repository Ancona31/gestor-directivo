-- 0241 · Umbral OFICIAL del indicador de espera de cama en urgencias, aparte del umbral del AVISO
-- (docs/indicadores/auditoria-piso-urgencias.md, hallazgo 2; especificacion-grupo-a.md §6).
--
-- Son dos cosas distintas y cada una tiene su único punto de lectura:
--   · app.umbral_espera_cama(servicio) — el AVISO «lleva mucho esperando» (0193, 0217): ajuste a
--     mano del jefe → el del tipo de hospital → 8 h. No cambia.
--   · app.umbral_indicador_espera_urgencias(servicio) — el INDICADOR (CAISN 01 y 02 / CUMAE 02):
--     12 h en segundo nivel, 8 h en tercero, fijo por el manual. Sale del tipo de hospital
--     (app.umbral_urgencias_por_tipo, 0205) y, sin tipo elegido, del nivel guardado en la unidad
--     (2 de fábrica → 12 h). Nunca lee el ajuste del jefe: si el jefe pone el aviso en 6 h, el
--     indicador no se mueve.
-- SQL de quien llama: la unidad se lee con su RLS (un servicio ajeno da null).

create or replace function app.umbral_indicador_espera_urgencias(p_servicio uuid) returns integer
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(app.umbral_urgencias_por_tipo(s.id),
                  case u.nivel_atencion when 3 then 8 else 12 end)
    from public.servicios s
    join public.unidades u on u.id = s.unidad_id
   where s.id = p_servicio
$$;
revoke all on function app.umbral_indicador_espera_urgencias(uuid) from public, anon;
grant execute on function app.umbral_indicador_espera_urgencias(uuid) to authenticated, service_role;
