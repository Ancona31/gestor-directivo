-- 0672 · La VPO, igual que la VPA: solo se cierra con su resultado (h1; decisión del jefe, 6 dic:
-- «que vpo sea igual que la preanestesica»; docs/especificacion/origen/fallas-de-fondo-6-dic.md).
--
-- 0670 puso el candado a la VPA: el pendiente no pasa de abierto a resuelto como HECHO (decisión
-- «hecho» o sin decisión) salvo que
--   1. en la MISMA operación se capturó su valoración con resultado apto o apto con recomendaciones
--      (lo anota 0630 al insertar la valoración; «no apto» la deja abierta para revalorar);
--   2. se anuló en esta transacción un «No apto» y la vigente vuelve a ser apta (0463);
--   3. es el egreso (fn_egresar_censo marca esa estancia y esa sentencia, 0670).
-- Aquí la misma regla vale para la VPO, con el mismo disparador generalizado:
--   · app.valoracion_pide_resultado() reemplaza a app.vpa_pide_resultado(): cada búsqueda compara la
--     valoración con el tipo del pendiente (vpo con vpo, vpa con vpa), dentro de su servicio.
--   · El mensaje dice de cuál se trata: «La VPO se cierra con su resultado: apto, apto con
--     recomendaciones o no apto» (hint falta_resultado_vpo); el de la VPA no cambia
--     (falta_resultado_vpa).
-- Siguen cerrándola sin resultado, cada uno por su camino y con su motivo: «No aplica», anular,
-- «consulta externa», «Sin protocolo prequirúrgico», «se opera con riesgo» y «se operó de urgencia
-- sin valoración» (todos cancelado o con otra decisión: no pasan por aquí), y el egreso.
--
-- Particularidades de la VPO revisadas (no cambian):
--   · Solo nace si pasa de la edad de la configuración del servicio o tiene alguna crónica
--     (app.valoraciones_del_protocolo, 0598). El candado solo mira el cierre de la que existe.
--   · La dan Medicina interna o Cardiología; «pasa a otro servicio» deja viva la misma madre
--     (no la cierra).
--   · Se pide en dos tiempos (solicitud y recabar, 0401) y su hilo (0461–0468) no cierra la madre
--     sino con una valoración capturada, «No aplica»/anulado o «se operó de urgencia» (cancelado).
--   · «Iniciar protocolo» con «ya tiene» pide una revaloración nueva (abierta): no cierra nada.
--
-- Lo ya cerrado no se toca: el disparador solo mira el cierre que está ocurriendo. Las VPO cerradas
-- antes con «Ya está» se quedan como están (siguen diciendo «Completado sin resultado capturado»).
-- Nada renace: app.recalcular_estado no cambia (desde 0643 no crea valoraciones; la VPO de regla es
-- idempotente por su regla_clave y la cerrada no se repone).
--
-- Varias unidades: sin tablas nuevas. El disparador toma el servicio de la fila (ya pasó por la
-- función que la cerró, que lo tomó de la sesión) y filtra por él cada búsqueda.

drop trigger vpa_pide_resultado on public.pendientes;
drop function app.vpa_pide_resultado();

create function app.valoracion_pide_resultado() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  x jsonb := nullif(current_setting('argus.resultados_en_curso', true), '')::jsonb -> new.estancia_id::text;
  v_tipo public.tipo_valoracion := new.tipo::text::public.tipo_valoracion;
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
                    and v.estancia_id = new.estancia_id and v.tipo = v_tipo
                    and v.resultado <> 'no_apto' and v.anulado_en is null) then
    return new;
  end if;
  -- 2. Se anuló un «No apto» y vale la valoración apta anterior.
  if exists (select from public.valoraciones v
              where v.servicio_id = new.servicio_id and v.estancia_id = new.estancia_id and v.tipo = v_tipo
                and v.resultado = 'no_apto' and v.anulado_en = now()) then
    select v.resultado into v_vigente from public.valoraciones v
     where v.servicio_id = new.servicio_id and v.estancia_id = new.estancia_id and v.tipo = v_tipo
       and v.anulado_en is null
     order by v.fecha desc, v.secuencia desc
     limit 1;
    if v_vigente in ('apto', 'apto_con_recomendaciones') then
      return new;
    end if;
  end if;
  raise exception 'La % se cierra con su resultado: apto, apto con recomendaciones o no apto', upper(new.tipo::text)
    using errcode = 'P0001', hint = 'falta_resultado_' || new.tipo::text;
end $$;
revoke all on function app.valoracion_pide_resultado() from public, anon, authenticated, service_role;
create trigger valoracion_pide_resultado before update of estado on public.pendientes
  for each row when (old.estado = 'abierto' and new.estado = 'resuelto' and new.tipo in ('vpa', 'vpo'))
  execute function app.valoracion_pide_resultado();
comment on function app.valoracion_pide_resultado() is
  'g1 (0670) y h1 (0672): la VPA y la VPO no se cierran como hechas sin su resultado (valoración capturada en la misma operación). El egreso, «No aplica», anular y «consulta externa» siguen su camino.';

-- ── 2. La vuelta de una serie se reconoce en su resultado ───────────────────────
-- h1 (decisión del jefe, 6 dic: «quita el completado sin resultado capturado donde no tenga
-- sentido»): la vuelta de una serie de «otro» o «transfundir» cerrada sin foto ni nota dice solo
-- «Hecho», como la curación; el pendiente suelto de esos tipos conserva el aviso. La regla vive en
-- la app (src/lib/dominio/censo/resultado.ts, un solo lugar); aquí solo se dice que el pendiente es
-- la vuelta de una serie: `datos.serie` se escribe una vez al nacer (0599). Sale en todas las
-- listas de completados (historial, «Desde el último pase», «Lo último» del pase, «Pendientes de
-- hoy»), que ya leen app.resultado_de_pendiente.
do $$
declare
  def text := pg_get_functiondef('app.resultado_de_pendiente(public.pendientes)'::regprocedure);
  viejo text := $v$    'nota', nullif(trim(p.cierre_nota), ''),$v$;
  nuevo text := $v$    'nota', nullif(trim(p.cierre_nota), ''),
    -- Vuelta de una serie (0599, 0672): la app decide si su cierre sin nada dice solo «Hecho».
    'serie', case when jsonb_typeof(p.datos -> 'serie') = 'object' then true end,$v$;
begin
  if position(viejo in def) = 0 or position(viejo in substr(def, position(viejo in def) + 1)) > 0 then
    raise exception '0672: app.resultado_de_pendiente cambió; revisa el parche';
  end if;
  execute replace(def, viejo, nuevo);
end $$;
