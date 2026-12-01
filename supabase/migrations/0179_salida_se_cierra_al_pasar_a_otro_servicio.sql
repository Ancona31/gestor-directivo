-- Fuera de la unidad, entrevista 4: si un paciente que está fuera pasa a cama de otro servicio, la
-- salida SE CIERRA SOLA a esa hora (antes, 0166 lo impedía y pedía "Regresó" primero).
--
--   · Al pasar a cama ajena (estancias.cama_ajena de falso a verdadero) con una salida abierta: se
--     cierra con cierre 'otro_servicio' (0178), cerrada_en = la hora del pase, y queda a nombre de
--     quien hizo el pase. Es lo que hace el egreso estando fuera (0166), con su propio motivo.
--   · Deshacer el pase (app.fn_deshacer_cambio_servicio, 0151: marca deshecho_en en
--     cambios_de_servicio) la vuelve a abrir, igual que deshacer el egreso: la salida que se cerró
--     con ESE pase (misma transacción: cierre_registrado_en = creado_en del cambio), si no hay
--     otra abierta.
--   · El historial del paciente muestra también las cerradas por pase ("pasó a otro servicio").
-- No cambia la forma de la tabla ni sus permisos. Idempotente.

-- Ya no se impide: se cierra la salida abierta.
create or replace function app.salida_unidad_cama_ajena() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.cama_ajena and not old.cama_ajena and new.egreso_en is null then
    update public.salidas_de_unidad
       set cierre = 'otro_servicio', cerrada_en = greatest(now(), salio_en), cierre_registrado_en = now(),
           cerrada_por = app.personal_actual()
     where estancia_id = new.id and servicio_id = new.servicio_id and cierre is null;
  end if;
  return new;
end $$;
revoke all on function app.salida_unidad_cama_ajena() from public, anon, authenticated, service_role;

-- Deshacer el pase reabre la salida que ese pase cerró.
create or replace function app.salida_unidad_pase_deshecho() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.sentido = 'pasa' and old.deshecho_en is null and new.deshecho_en is not null then
    update public.salidas_de_unidad
       set cierre = null, cerrada_en = null, cierre_registrado_en = null, cerrada_por = null
     where id = (select s.id from public.salidas_de_unidad s
                  where s.estancia_id = new.estancia_id and s.servicio_id = new.servicio_id
                    and s.cierre = 'otro_servicio' and s.cierre_registrado_en = new.creado_en
                  order by s.secuencia desc limit 1)
       and not exists (select from public.salidas_de_unidad x
                        where x.estancia_id = new.estancia_id and x.cierre is null);
  end if;
  return null;
end $$;
revoke all on function app.salida_unidad_pase_deshecho() from public, anon, authenticated, service_role;
drop trigger if exists salida_unidad_pase_deshecho on public.cambios_de_servicio;
create trigger salida_unidad_pase_deshecho after update of deshecho_en on public.cambios_de_servicio
  for each row execute function app.salida_unidad_pase_deshecho();

-- Historial: también las que terminaron al pasar a otro servicio.
create or replace function app.salidas_de_unidad_json(e public.estancias) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(app.salida_unidad_json(s) order by s.salio_en desc, s.secuencia desc), '[]'::jsonb)
    from (select * from public.salidas_de_unidad x
           where x.estancia_id = e.id and x.servicio_id = e.servicio_id
             and x.cierre in ('regreso', 'egreso', 'otro_servicio')
           order by x.salio_en desc, x.secuencia desc limit 20) s
$$;
