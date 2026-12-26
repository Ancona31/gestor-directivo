-- 1510 · Acceso: «Reactivar» una guardia no cambia el lugar al que vuelven, con «Deshacer», las que siguen fuera.
-- Reemplaza app.fn_guardia_activa (1358); lo demás y sus permisos quedan igual.

create or replace function app.fn_guardia_activa(
  p_guardia uuid, p_activa boolean, p_visto jsonb default null, p_clave uuid default null, p_a_su_lugar boolean default false)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_jefe_guardias();
  v_repetido jsonb;
  v_ahora boolean;
  v_salio_de uuid[];
  v_orden uuid[];
  v_cambio boolean;
begin
  -- Sin p_a_su_lugar, los datos de la clave son los de 1326: lo guardado antes se puede repetir.
  v_repetido := app.guardado_repetido(p_clave, 'guardia_activa',
    jsonb_build_object('guardia', p_guardia, 'activa', p_activa, 'visto', p_visto)
    || case when p_a_su_lugar then '{"a_su_lugar": true}'::jsonb else '{}' end);
  if v_repetido is not null then
    return v_repetido;
  end if;
  perform app.apartar_guardias();
  select g.activa, g.salio_de into v_ahora, v_salio_de from public.guardias g
   where g.id = p_guardia and g.servicio_id = v_servicio for update;
  if not found then
    raise exception 'Guardia no encontrada' using errcode = 'P0002';
  end if;
  v_cambio := app.revisar_guardado('acceso', 'public.guardias', p_guardia, p_visto, jsonb_build_object('activa', v_ahora),
                                   jsonb_build_object('activa', p_activa)) = 'guardar';
  v_cambio := v_cambio and v_ahora is distinct from p_activa;
  if v_cambio then
    v_orden := coalesce(app.orden_vigente(v_servicio), '{}');
    update public.guardias
       set activa = p_activa,
           salio_de = case when not p_activa then app.orden_con_las_de_fuera(v_servicio, v_orden) end
     where id = p_guardia and servicio_id = v_servicio;
    -- «Reactivar» la lleva al final: su lugar de antes ya no dice el de las que siguen fuera.
    if p_activa and not p_a_su_lugar then
      update public.guardias set salio_de = array_remove(salio_de, p_guardia)
       where servicio_id = v_servicio and not activa and p_guardia = any (salio_de);
    end if;
    if p_activa then
      if array_position(v_orden, p_guardia) is null then
        perform app.continuar_rotacion(v_servicio, case when p_a_su_lugar
          then app.orden_con_su_lugar(v_orden, p_guardia, v_salio_de) else v_orden || p_guardia end);
      end if;
    elsif array_position(v_orden, p_guardia) is not null then
      perform app.continuar_rotacion(v_servicio, array_remove(v_orden, p_guardia));
    end if;
  end if;
  return app.guardado_listo(p_clave, jsonb_build_object('cambio', v_cambio));
end $$;
