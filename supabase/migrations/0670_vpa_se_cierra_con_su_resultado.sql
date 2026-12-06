-- 0670 · La VPA ya no se cierra con «Ya está»: solo con su resultado (g1; decisión del jefe, entrevista
-- del 6 dic, noche: docs/especificacion/origen/fallas-de-fondo-6-dic.md, «Decisiones de la noche»).
--
-- Problema: una valoración preanestésica cerrada con «Ya está» sin capturar apto/no apto quedaba
-- cerrada, pero el protocolo seguía diciendo «Falta VPA» (el juez lee la valoración, no el
-- pendiente: 0598, 0643). Decisión: «la VPA ya no se puede cerrar con "Ya está"; solo capturando su
-- resultado. La foto de la hoja puede acompañar, pero una VPA no se da por hecha sin resultado».
--
-- La base lo impone en el único sitio por donde pasa todo cierre: el cambio de estado de la fila.
-- Un disparador (como lab_especial_pide_resultado, 0650, y serie_exige_foto, 0599) rechaza pasar una
-- VPA de abierta a resuelta como HECHA (decisión «hecho» o sin decisión) salvo que:
--   1. en la MISMA operación se capturó su valoración VPA con resultado (apto o apto con
--      recomendaciones; «no apto» no la cierra: sigue abierta para revalorar). Se sabe por lo que
--      anota 0630 al insertar la valoración (argus.resultados_en_curso, con el instante de la
--      sentencia): es la misma regla que liga el pendiente con su valoración, por id;
--   2. se anuló en esta transacción un «No apto» y la VPA vigente vuelve a ser apta
--      (app.valoracion_anulada_no_apto, 0463): el resultado es la valoración anterior;
--   3. es el egreso, que cierra todo (fn_egresar_censo lo marca abajo, solo para esa estancia y esa
--      sentencia). Confirmado por el jefe: al egreso no se pide resultado.
-- Así quedan cerrados todos los caminos sin resultado: «Ya está»/«Hecho» de un toque
-- (fn_resolver_pendiente), la hoja de cierre o el modo pendientes con una nota (fn_decidir_pendiente),
-- cualquier atajo o cierre en lote que llegue a esas funciones, y la foto sola (la foto se liga, pero
-- no cierra). «No aplica» (cancelado), anular y «consulta externa» siguen su propio camino con su
-- motivo y no pasan por aquí.
--
-- VPO: no cambia. El semáforo solo dice «Falta VPO» mientras su pendiente está abierto (no la exige
-- por estar en protocolo, como a la VPA), así que cerrarla sin resultado no deja el protocolo
-- contradiciéndose. La pantalla ya la cierra solo con su resultado. Queda anotado en el reporte g1.
--
-- Lo ya cerrado no se toca: el disparador solo mira el cierre que está ocurriendo. Las VPA cerradas
-- antes con «Ya está» sin resultado siguen diciendo «Falta VPA» y se capturan desde «Completar
-- protocolo». Nada renace (lección de r2): app.recalcular_estado no cambia.
--
-- Varias unidades: sin tablas nuevas. El disparador toma el servicio de la fila (ya pasó por la
-- función que la cerró, que lo tomó de la sesión) y filtra por él cada búsqueda.

-- ── 1. El egreso marca su cierre (solo esa estancia y esa sentencia) ───────────
do $$
declare
  def text := pg_get_functiondef(
    'app.fn_egresar_censo(uuid, public.tipo_egreso, public.medio_egreso, text, text, jsonb, text, timestamptz)'::regprocedure);
  viejo text := $v$  if p_pendientes in ('resueltos', 'no_aplican') then$v$;
  nuevo text := $v$  -- 0670 · El egreso cierra todo, también la VPA sin resultado (app.vpa_pide_resultado).
  perform set_config('argus.cierre_al_egreso', e.id::text || '@' || statement_timestamp()::text, true);
  if p_pendientes in ('resueltos', 'no_aplican') then$v$;
begin
  if position(viejo in def) = 0 or position(viejo in substr(def, position(viejo in def) + 1)) > 0 then
    raise exception '0670: app.fn_egresar_censo cambió; revisa el parche';
  end if;
  execute replace(def, viejo, nuevo);
end $$;

-- ── 2. La VPA pide su resultado ─────────────────────────────────────────────────
create or replace function app.vpa_pide_resultado() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  x jsonb := nullif(current_setting('argus.resultados_en_curso', true), '')::jsonb -> new.estancia_id::text;
  v_vigente public.resultado_valoracion;
begin
  -- «No aplica», anular y «consulta externa» van por su camino, con su motivo.
  if coalesce(new.cierre_decision, 'hecho') <> 'hecho' then
    return new;
  end if;
  -- 3. El egreso cierra todo.
  if current_setting('argus.cierre_al_egreso', true)
       is not distinct from new.estancia_id::text || '@' || statement_timestamp()::text then
    return new;
  end if;
  -- 1. Su valoración con resultado, capturada en esta misma operación.
  if x ->> 's' is not distinct from statement_timestamp()::text
     and exists (select from public.valoraciones v
                  where v.id = (x ->> 'v')::uuid and v.servicio_id = new.servicio_id
                    and v.estancia_id = new.estancia_id and v.tipo = 'vpa'
                    and v.resultado <> 'no_apto' and v.anulado_en is null) then
    return new;
  end if;
  -- 2. Se anuló un «No apto» y vale la valoración apta anterior.
  if exists (select from public.valoraciones v
              where v.servicio_id = new.servicio_id and v.estancia_id = new.estancia_id and v.tipo = 'vpa'
                and v.resultado = 'no_apto' and v.anulado_en = now()) then
    select v.resultado into v_vigente from public.valoraciones v
     where v.servicio_id = new.servicio_id and v.estancia_id = new.estancia_id and v.tipo = 'vpa'
       and v.anulado_en is null
     order by v.fecha desc, v.secuencia desc
     limit 1;
    if v_vigente in ('apto', 'apto_con_recomendaciones') then
      return new;
    end if;
  end if;
  raise exception 'La VPA se cierra con su resultado: apto, apto con recomendaciones o no apto'
    using errcode = 'P0001', hint = 'falta_resultado_vpa';
end $$;
revoke all on function app.vpa_pide_resultado() from public, anon, authenticated, service_role;
create trigger vpa_pide_resultado before update of estado on public.pendientes
  for each row when (old.estado = 'abierto' and new.estado = 'resuelto' and new.tipo = 'vpa')
  execute function app.vpa_pide_resultado();
comment on function app.vpa_pide_resultado() is
  'g1 (0670): la VPA no se cierra como hecha sin su resultado (valoración capturada en la misma operación). El egreso, «No aplica», anular y «consulta externa» siguen su camino.';
