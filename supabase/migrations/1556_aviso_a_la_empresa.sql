-- Registro de cambios, PR 8 (fase 3, docs/propuestas/fase-3-registro-de-cambios.md): el aviso a una empresa dice qué cambió, no quién
-- lo hizo. Es app.avisar_cambios() de la 1550 con esa única diferencia.
create or replace function app.avisar_cambios() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  g record;
begin
  if coalesce(current_setting('argus.por_avisar', true), '') <> 'si' then
    return null;
  end if;
  perform set_config('argus.por_avisar', '', true);
  if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is null then
    return null;
  end if;
  begin
    for g in
      select r.canal, count(*) as n, jsonb_agg(jsonb_strip_nulls(jsonb_build_object('clase', r.clase, 'sujeto', r.sujeto, 'dia', r.dia))) filter (where r.orden <= 50) as cambios
        from (select d.*, row_number() over (partition by d.canal) as orden
                from (select distinct app.canal_de_cambios(c.alcance, c.unidad_id, c.servicio_id, c.empresa_id, c.sujeto) as canal, c.clase, nullif(c.sujeto, c.servicio_id) as sujeto, c.dia
                        from privado.registro_cambios c where c.tx = new.tx) d) r
       group by r.canal
    loop
      execute 'select realtime.send($1, $2, $3, true)'
        using jsonb_build_object('tx', new.tx::text, 'completa', g.n > 50, 'cambios', case when g.n > 50 then '[]' else g.cambios end)
             || case when g.canal like 'cambios:empresa:%' then '{}' else jsonb_build_object('por', app.personal_actual()) end, 'cambios', g.canal;
    end loop;
  exception when others then
    raise warning 'Registro de cambios: no se pudo avisar (%)', sqlerrm;
  end;
  return null;
end $$;
