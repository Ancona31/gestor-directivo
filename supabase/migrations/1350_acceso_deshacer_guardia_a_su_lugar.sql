-- 1350 · Acceso: «Deshacer» una guardia desactivada la regresa a su lugar en la rotación. Reemplaza
-- app.fn_guardia_activa (1326) y conserva sus permisos y todo lo demás.
--
--  · Al desactivarla se guarda en guardias.salio_de la rotación de la que salió, con las que ya estaban fuera. Así su lugar no depende de lo que
--    veía quien deshace, y sirve si dos personas desactivan, la misma guardia o distintas, en cualquier orden.
--  · Con p_a_su_lugar (solo «Deshacer»), vuelve detrás de la que iba antes que ella; si esa ya no está, detrás de la
--    anterior. Lo que otra persona haya movido, agregado o quitado mientras tanto se queda.
--  · Sin p_a_su_lugar («Reactivar»), entra al final, como siempre.
--  · Contesta {"cambio": …}: si ya estaba así, no hay nada que deshacer.
--
-- Servicio y persona salen de la sesión.

alter table public.guardias add column salio_de uuid[];
comment on column public.guardias.salio_de is
  'La rotación de la que salió al desactivarla, con ella y con las que ya estaban fuera: su lugar para «Deshacer» (1350).';

create or replace function app.guardia_fila_antes() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  c_cambian constant text[] := array['anulado_en', 'hasta', 'nombre', 'activa', 'orden', 'salio_de', 'version', 'actualizado_en'];
begin
  if (to_jsonb(new) - c_cambian) is distinct from (to_jsonb(old) - c_cambian) then
    raise exception 'La identidad de esta fila no cambia' using errcode = 'P0001';
  end if;
  if to_jsonb(old) ? 'anulado_en' then
    if old.anulado_en is not null then
      raise exception 'Lo anulado ya no cambia' using errcode = 'P0001';
    end if;
    if new.anulado_en is not null then
      new.anulado_en := now();
    end if;
  end if;
  return new;
end $$;

-- p_orden con la guardia puesta en el lugar que tenía al salir: detrás de la más cercana de las que iban antes que ella.
-- La rotación es un ciclo: antes de la primera va la última.
create function app.orden_con_su_lugar(p_orden uuid[], p_guardia uuid, p_salio_de uuid[]) returns uuid[]
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare
  n integer := coalesce(cardinality(p_salio_de), 0);
  v_lugar integer := array_position(p_salio_de, p_guardia);
  v_i integer;
begin
  for k in 1..n - 1 loop
    exit when v_lugar is null;
    v_i := array_position(p_orden, p_salio_de[((v_lugar - 1 - k + n) % n) + 1]);
    if v_i is not null then
      return p_orden[:v_i] || p_guardia || p_orden[v_i + 1:];
    end if;
  end loop;
  return p_orden || p_guardia;
end $$;

-- La rotación con las que están fuera puestas en el lugar que tenían: así las que salen y vuelven no se voltean.
create function app.orden_con_las_de_fuera(p_servicio uuid, p_orden uuid[]) returns uuid[]
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  g record;
begin
  for g in select x.id, x.salio_de from public.guardias x
            where x.servicio_id = p_servicio and not x.activa and x.salio_de is not null and x.id <> all (p_orden)
            order by x.id loop
    p_orden := app.orden_con_su_lugar(p_orden, g.id, g.salio_de);
  end loop;
  return p_orden;
end $$;

drop function app.fn_guardia_activa(uuid, boolean, jsonb, uuid);
create function app.fn_guardia_activa(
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

revoke all on function app.orden_con_su_lugar(uuid[], uuid, uuid[]), app.orden_con_las_de_fuera(uuid, uuid[]),
  app.fn_guardia_activa(uuid, boolean, jsonb, uuid, boolean) from public, anon, authenticated, service_role;
grant execute on function app.fn_guardia_activa(uuid, boolean, jsonb, uuid, boolean) to authenticated;
