-- 0970 · Un pendiente con pantalla propia se cierra haciendo la acción, no palomeándolo (p1, primera
-- subida del flujo de pendientes de Piso; decisión del Dr. Ángel).
--
-- «Piso no tiene nada que ver con el cierre quirúrgico… Si ya pasó el evento quirúrgico y no se ha
-- marcado como cierre, entonces debe aparecer como pendiente cerrar la cirugía… [y abre] todo el flujo
-- del cierre.» El pendiente «Cerrar la cirugía del …» (app.quirofano_pendiente_sin_cierre, 0941/0953:
-- tipo 'otro', regla_clave 'cierre_<cirugía>', datos.cirugia_id) lo cumple Quirófano al registrar el
-- cierre, la suspensión o la cancelación (app.quirofano_cumplir_pendiente_cierre, escritura directa).
-- Hasta hoy Piso lo palomeaba como cualquier «otro»: la cirugía seguía sin cierre y el pendiente ya no.
--
-- Lo mismo con los demás que ya tienen su pantalla y que la interfaz nunca palomea, pero que
-- app.fn_decidir_pendiente (la única puerta genérica de «Hecho»: fn_resolver_pendiente, la hoja con nota
-- y el modo pendientes pasan por ella) dejaba cerrar llamándola directo:
--   programar_cirugia                 se cumple al programar (app.sincronizar_programar).
--   preguntar_cirugia                 se cumple al contestar «¿Va a requerir cirugía?» (fn_responder_cirugia).
--   anotar_cama                       se cumple al anotar la cama (app.censo_anotar_cama).
--   preguntar_alergias/cronicas/
--   preguntar_anticoagulante          se cumplen al contestar (app.fn_contestar_antecedente, 0310).
--   codigo_cie10, complemento_diagnostico   se cumplen al corregir el diagnóstico
--                                     (app.sincronizar_pendientes_diagnostico).
-- La VPO, la VPA y el laboratorio especial ya tenían su candado (0650, 0670, 0672): no cambian.
--
-- Qué se rechaza: «Hecho» y «Se resuelve en consulta externa» (las dos lo dan por resuelto). «No aplica»
-- (con motivo, 0640), anular, el egreso (cierra todo, escritura directa) y las operaciones propias de
-- cada uno (escritura directa, no pasan por fn_decidir_pendiente) siguen igual. Lo escrito a mano y los
-- demás tipos se siguen palomeando como hoy.
--
-- La única operación propia que sí cierra por fn_decidir_pendiente es fn_contestar_antecedente: deja
-- marcado en la transacción (solo ese pendiente y esa sentencia, como argus.cierre_al_egreso de 0670)
-- que el cierre viene de la respuesta guardada.
--
-- Varias unidades: sin tablas nuevas. fn_decidir_pendiente ya toma el servicio de la sesión en su
-- primera línea y busca el pendiente por él; la regla nueva solo lee la fila ya tomada.

-- ── 1. ¿Se cierra haciendo? (null = se palomea) ─────────────────────────────────
create function app.pendiente_se_cierra_haciendo(p public.pendientes) returns text
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select case
    when p.tipo = 'otro' and p.regla_clave like 'cierre\_%' and p.datos ? 'cirugia_id'
      then 'Esta cirugía se cierra desde Quirófano: abre su cierre'
    when p.tipo = 'programar_cirugia' then 'Se cumple al programar la cirugía'
    when p.tipo = 'preguntar_cirugia' then 'Se cumple al contestar si va a requerir cirugía'
    when p.tipo = 'anotar_cama' then 'Se cumple al anotar la cama'
    when p.tipo in ('preguntar_alergias', 'preguntar_cronicas', 'preguntar_anticoagulante')
      then 'Se cumple al contestar la pregunta'
    when p.tipo in ('codigo_cie10', 'complemento_diagnostico') then 'Se cumple al corregir el diagnóstico'
  end
$$;
revoke all on function app.pendiente_se_cierra_haciendo(public.pendientes) from public, anon, authenticated, service_role;
comment on function app.pendiente_se_cierra_haciendo(public.pendientes) is
  'p1 (0970): por qué un pendiente no se da por hecho con un toque (se cumple en su pantalla); null si se palomea.';

-- ── 2. fn_decidir_pendiente lo rechaza ───────────────────────────────────────────
do $$
declare
  d text := pg_get_functiondef('app.fn_decidir_pendiente(uuid, public.decision_pendiente, text)'::regprocedure);
  viejo text := $v$  -- Laboratorios en su primer tiempo:$v$;
  nuevo text := $v$  -- 0970: lo que tiene su pantalla se cumple haciéndolo ahí, no con «Hecho» (p1, Ángel).
  if p.estado = 'abierto' and p_decision <> 'no_aplica' and app.pendiente_se_cierra_haciendo(p) is not null
     and current_setting('argus.cierre_haciendo', true)
           is distinct from p.id::text || '@' || statement_timestamp()::text then
    raise exception '%', app.pendiente_se_cierra_haciendo(p) using errcode = 'P0001', hint = 'se_cierra_haciendo';
  end if;
  -- Laboratorios en su primer tiempo:$v$;
begin
  if position(viejo in d) = 0 or position(viejo in substr(d, position(viejo in d) + 1)) > 0 then
    raise exception '0970: app.fn_decidir_pendiente cambió; revisa el parche';
  end if;
  execute replace(d, viejo, nuevo);
end $$;

-- ── 3. Contestar la pregunta sí la cumple ────────────────────────────────────────
do $$
declare
  d text := pg_get_functiondef('app.fn_contestar_antecedente(uuid, text, text[])'::regprocedure);
  viejo text := $v$    perform app.fn_decidir_pendiente(v_pendiente, 'hecho', v_nota);$v$;
  nuevo text := $v$    -- 0970: la respuesta ya quedó guardada; este cierre sí vale (solo ese pendiente).
    perform set_config('argus.cierre_haciendo', v_pendiente::text || '@' || statement_timestamp()::text, true);
    perform app.fn_decidir_pendiente(v_pendiente, 'hecho', v_nota);
    perform set_config('argus.cierre_haciendo', '', true);$v$;
begin
  if position(viejo in d) = 0 or position(viejo in substr(d, position(viejo in d) + 1)) > 0 then
    raise exception '0970: app.fn_contestar_antecedente cambió; revisa el parche';
  end if;
  execute replace(d, viejo, nuevo);
end $$;
