-- «Sin protocolo prequirúrgico» ya no cancela la radiografía de la lesión de quien ingresó sin
-- estudio (1129).
--
-- Desde 1129 la «Radiografía de la lesión» (rx_lesion) se pide en todo ingreso, con o sin
-- protocolo: si el paciente ingresa sin estudio («Sin estudio» con su motivo), queda abierta con
-- `datos.sin_estudio` hasta que se suba la foto. app.fn_requiere_protocolo(…, false) cancelaba
-- todo el protocolo abierto, esa radiografía incluida, y el estudio que faltaba se perdía en
-- silencio. Ahora la cancela solo si nació del protocolo; la de «Sin estudio» sigue abierta.
--
-- Se reescribe completa desde su definición vigente (0144); lo demás no cambia. Con «Sí requiere»
-- nada cambia: lo que canceló «Sin protocolo» vuelve como antes, y la de «Sin estudio», que nunca
-- se canceló, no se duplica.

create or replace function app.fn_requiere_protocolo(p_estancia uuid, p_requiere boolean)
returns public.estancias
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  -- La estancia, del servicio de la sesión (censo_tomar_estancia busca solo dentro de él).
  e public.estancias := app.censo_tomar_estancia(p_estancia);
begin
  if p_requiere is null then
    raise exception 'Indica si requiere protocolo' using errcode = '22023';
  end if;
  if p_requiere and e.via_ingreso = 'posquirurgico' then
    raise exception 'El posquirúrgico no lleva protocolo prequirúrgico' using errcode = '22023';
  end if;
  if e.requiere_protocolo = p_requiere then
    return e;
  end if;
  if p_requiere then
    update public.estancias
       set requiere_protocolo = true,
           estado = case when estado = 'en_evolucion' then 'recien_ingresado' else estado end,
           estado_manual = case when estado = 'en_evolucion' then false else estado_manual end,
           estado_motivo = case when estado = 'en_evolucion' then null else estado_motivo end
     where id = e.id returning * into e;
    -- Lo que canceló "Sin protocolo" vuelve, con su nacimiento (reapertura, 0141).
    insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, anterior_id,
                                   datos, creado_por, del_jefe)
    select x.unidad_id, x.servicio_id, x.estancia_id, x.tipo, x.descripcion, 'cadena', x.id,
           x.datos || jsonb_build_object('reabre', 'requiere_protocolo'), app.personal_actual(), x.del_jefe
      from public.pendientes x
     where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.estado = 'cancelado'
       and x.cierre_nota is not distinct from 'Sin protocolo prequirúrgico'
       and not exists (select from public.pendientes s where s.anterior_id = x.id and s.tipo = x.tipo)
    on conflict do nothing;
    perform app.asegurar_pendientes_regla(e, true);
  else
    perform app.censo_cerrar_pendientes(e.id,
      array['labs_prequirurgicos', 'labs_tomados', 'ecg', 'rx_torax', 'vpo', 'vpa', 'tomar_tsh']::public.tipo_pendiente[],
      'cancelado', 'Sin protocolo prequirúrgico');
    -- La radiografía de la lesión, como en censo_cerrar_pendientes, salvo la que sigue abierta porque
    -- ingresó sin estudio (1129): esa no es del protocolo, es el estudio que falta subir.
    update public.pendientes p
       set estado = 'cancelado', cerrado_en = now(), cerrado_por = app.personal_actual(),
           cierre_nota = 'Sin protocolo prequirúrgico'
     where p.estancia_id = e.id and p.servicio_id = e.servicio_id and p.estado = 'abierto'
       and p.tipo = 'rx_lesion' and not (p.datos ? 'sin_estudio');
    update public.estancias
       set requiere_protocolo = false,
           estado = case when estado in ('recien_ingresado', 'listo_para_programar') then 'en_evolucion' else estado end,
           estado_manual = case when estado in ('recien_ingresado', 'listo_para_programar') then true else estado_manual end,
           estado_motivo = case when estado in ('recien_ingresado', 'listo_para_programar') then 'Manejo médico'
                                else estado_motivo end
     where id = e.id;
  end if;
  perform app.recalcular_estado(e.id);
  select * into e from public.estancias where id = e.id;
  return e;
end $$;
