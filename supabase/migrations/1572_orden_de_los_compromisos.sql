-- Los compromisos de la junta salen siempre en el mismo orden: con la misma fecha y anotados a la vez, desempata su id.
-- La función es la de la 1155; solo cambia el orden.
create or replace function app.mesa_compromisos(p_ciclo uuid default null) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s jsonb := app.mesa_sesion_json();
  v_unidad uuid := (s ->> 'unidad')::uuid;
  v_mod boolean := coalesce((s ->> 'moderador')::boolean, false);
  c public.colegiada_ciclos;
begin
  if s ->> 'rol' = 'lector' then
    raise exception 'Sin acceso a los compromisos' using errcode = '42501';
  end if;
  if p_ciclo is not null then
    select * into c from public.colegiada_ciclos x where x.id = p_ciclo and x.unidad_id = v_unidad;
    if c.id is null then
      raise exception 'Esa colegiada no existe' using errcode = 'P0002';
    end if;
  else
    select * into c from public.colegiada_ciclos x
     where x.unidad_id = v_unidad order by x.cerrada_en is null desc, x.junta_en desc limit 1;
  end if;
  return jsonb_build_object(
    'cicloId', c.id,
    'actuales', coalesce((select jsonb_agg(app.mesa_compromiso_json(k) order by k.para_fecha, k.anotado_en, k.id)
                            from public.colegiada_compromisos k
                            left join public.programaciones_quirofano p on p.id = k.programacion_id and p.unidad_id = k.unidad_id
                           where k.unidad_id = v_unidad and k.ciclo_id = c.id and k.anulado_en is null
                             and (v_mod or k.responsable_servicio_hospital_id::text = s ->> 'sh'
                                  or p.servicio_hospital_id::text = s ->> 'sh')), '[]'::jsonb),
    'pasados', coalesce((select jsonb_agg(app.mesa_compromiso_json(k) order by k.para_fecha, k.anotado_en, k.id)
                           from public.colegiada_compromisos k
                           join public.colegiada_ciclos a on a.id = k.ciclo_id and a.unidad_id = k.unidad_id
                           left join public.programaciones_quirofano p on p.id = k.programacion_id and p.unidad_id = k.unidad_id
                          where k.unidad_id = v_unidad and k.anulado_en is null and a.cerrada_en is not null
                            and a.id <> c.id and a.semana <= c.semana
                            and (k.estado = 'pendiente' or k.revisado_en_ciclo_id = c.id)
                            and (v_mod or k.responsable_servicio_hospital_id::text = s ->> 'sh'
                                 or p.servicio_hospital_id::text = s ->> 'sh')), '[]'::jsonb));
end $$;
