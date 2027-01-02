CREATE OR REPLACE FUNCTION app.z_novedades(p_estancias uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.servicio_id();
  v_ahora timestamptz := now();
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión con permiso de lectura' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_object_agg(x.id::text, x.n)
      from (select e.id,
                   (select count(*)
                      from app.entradas_de_estancia(e.id, ((app.ultimo_pase_de(e.id, v_ahora)) ->> 'desde')::timestamptz,
                                                    true) t
                     where t.en <= v_ahora) as n
              from public.estancias e
             where e.servicio_id = v_servicio and e.egreso_en is null and e.id = any(p_estancias) and e.invalidada_en is null) x
     where x.n > 0), '{}'::jsonb);
end $function$

; grant execute on function app.z_novedades(uuid[]) to authenticated; notify pgrst, 'reload schema';
