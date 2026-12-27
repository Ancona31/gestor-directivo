-- 1436 · Acceso: el cambio de guardia de un residente vale desde las 07:00 siguientes, no desde hoy.
-- Origen: PEDIDO 2026-12-27-120, cuarta vuelta aprobada por Ángel el 27-dic; docs/estado/modulos/acceso.md.
--
-- · fn_cambiar_guardia: hoy sigue en su guardia y desde el día de guardia siguiente está en la nueva; si su rotación aún no
--   empieza, desde su primer día. Compara contra la que ya tendría ese día. Volver a la de hoy la deja como estaba.
-- · p_guardia nula solo deshace: quita la que estaba por empezar a quien hoy no tiene ninguna.
-- · p_deshace: el día desde el que valía el cambio que se deshace. Cuando ese día ya empezó no hay qué deshacer: sería otro
--   cambio, para mañana.
-- · fn_asignar_guardia (vale el mismo día) se queda para las páginas abiertas antes de esta versión.
--
-- Varias unidades: el servicio sale de la sesión; un residente o una guardia ajena no existe.
create function app.fn_cambiar_guardia(p_residente uuid, p_guardia uuid, p_visto jsonb default null, p_clave uuid default null,
  p_deshace date default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_jefe_guardias();
  v_previo jsonb := app.guardado_repetido(p_clave, 'cambiar_guardia', jsonb_build_object(
    'residente', p_residente, 'guardia', p_guardia, 'visto', p_visto, 'deshace', p_deshace));
  v_desde date := app.dia_de_guardia_de(v_servicio, now()) + 1;
  v_nuevo jsonb := jsonb_build_object('guardia', p_guardia);
  v_columnas constant jsonb := '{"guardia": ["guardia_id"]}';
  v_id uuid;
  r public.residentes;
  -- La que tiene hasta el día antes, y la que tendría desde ese día.
  hoy public.guardia_asignaciones;
  a public.guardia_asignaciones;
begin
  select * into r from public.residentes x where x.personal_id = p_residente and x.servicio_id = v_servicio for no key update;
  if r.personal_id is null then
    raise exception 'Solo residentes del servicio' using errcode = '22023';
  end if;
  v_desde := greatest(v_desde, r.inicio_rotacion);
  select * into a from public.guardia_asignaciones x
   where x.residente_id = p_residente and x.servicio_id = v_servicio and x.anulado_en is null
     and (x.hasta is null or x.hasta >= v_desde)
   order by x.desde limit 1;
  if v_previo is not null then
    perform app.revisar_repetido('public.guardia_asignaciones', a.id, jsonb_build_object('guardia', a.guardia_id), v_nuevo, v_columnas);
    return v_previo;
  end if;
  select * into hoy from public.guardia_asignaciones x
   where x.residente_id = p_residente and x.servicio_id = v_servicio and x.anulado_en is null
     and x.desde < v_desde and (x.hasta is null or x.hasta >= v_desde - 1);
  if p_deshace <= app.dia_de_guardia_de(v_servicio, now()) then
    raise exception 'Ese cambio ya empezó a valer. Para moverlo, elige su guardia.' using errcode = '22023';
  end if;
  if r.fin_rotacion < v_desde then
    raise exception 'Su rotación termina antes de que valga el cambio' using errcode = '22023';
  end if;
  if (p_guardia is null and hoy.id is not null)
     -- A la de hoy se puede volver aunque ya se haya desactivado: es quitar lo que estaba por venir.
     or (p_guardia is not null and p_guardia is distinct from hoy.guardia_id and not exists (select from public.guardias g
          where g.id = p_guardia and g.servicio_id = v_servicio and g.activa)) then
    raise exception 'Elige una guardia activa del servicio' using errcode = '22023';
  end if;
  if app.revisar_guardado('acceso', 'public.guardia_asignaciones', a.id, p_visto, jsonb_build_object('guardia', a.guardia_id),
                          v_nuevo, v_columnas) = 'igual' then
    v_id := a.id;
  else
    update public.guardia_asignaciones x set anulado_en = now()
     where x.residente_id = p_residente and x.servicio_id = v_servicio and x.anulado_en is null and x.desde >= v_desde;
    if hoy.guardia_id = p_guardia then
      update public.guardia_asignaciones x set hasta = null where x.id = hoy.id and x.servicio_id = v_servicio and x.hasta is not null;
      v_id := hoy.id;
    else
      update public.guardia_asignaciones x set hasta = v_desde - 1
       where x.id = hoy.id and x.servicio_id = v_servicio and x.hasta is distinct from v_desde - 1;
      if p_guardia is not null then
        insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
        values (r.unidad_id, v_servicio, p_residente, p_guardia, v_desde) returning id into v_id;
      end if;
    end if;
  end if;
  return app.guardado_listo(p_clave, jsonb_build_object(
    'id', v_id, 'desde', v_desde, 'igual', a.guardia_id is not distinct from p_guardia, 'vuelve', hoy.guardia_id is not distinct from p_guardia));
end $$;
comment on function app.fn_cambiar_guardia(uuid, uuid, jsonb, uuid, date) is
  'guardado: compara la guardia que tendría desde las 07:00 siguientes (p_visto {"guardia"}); p_clave evita repetirlo.';
revoke all on function app.fn_cambiar_guardia(uuid, uuid, jsonb, uuid, date) from public, anon, authenticated, service_role;
grant execute on function app.fn_cambiar_guardia(uuid, uuid, jsonb, uuid, date) to authenticated;
