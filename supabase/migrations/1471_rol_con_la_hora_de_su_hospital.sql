-- El rol de tratantes que ve la jefatura se calcula con el día de su hospital, no con el de Mérida: quién está ausente y quién
-- sigue. Es el mismo día con el que se asigna al ingresar. Lo demás queda igual.
CREATE OR REPLACE FUNCTION app.rol_del_servicio(fecha date DEFAULT NULL::date)
 RETURNS TABLE(personal_id uuid, nombre_completo text, orden_rol smallint, ausente boolean, ausente_hasta date, ultimo boolean, siguiente boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.servicio_id();
  v_fecha date := coalesce(fecha, app.hoy_del_servicio(v_servicio));
  v_ultimo_orden smallint;
  v_ultimo uuid;
  v_siguiente uuid;
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe del servicio' using errcode = '42501';
  end if;
  select r.ultimo_orden, r.ultimo_personal_id into v_ultimo_orden, v_ultimo
    from public.rol_tratante r where r.servicio_id = v_servicio;

  -- Misma regla que app.asignar_medico_rol (0016), sin mover el puntero.
  select p.id into v_siguiente
    from public.personal p
   where p.servicio_id = v_servicio and p.tipo = 'medico_base' and p.activo and app.orden_rol(p.id) is not null
     and not app.personal_ausente(p.id, v_fecha)
   order by (app.orden_rol(p.id) <= coalesce(v_ultimo_orden, 0)), app.orden_rol(p.id)
   limit 1;

  return query
    select p.id, p.nombre_completo, app.orden_rol(p.id), a.hasta is not null, a.hasta,
           coalesce(p.id = v_ultimo, false), coalesce(p.id = v_siguiente, false)
      from public.personal p
      left join lateral (
        select max(x.hasta) as hasta from public.ausentismos x
         where x.personal_id = p.id and x.anulado_en is null and v_fecha between x.desde and x.hasta
      ) a on true
     where p.servicio_id = v_servicio and p.tipo = 'medico_base' and p.activo
     order by app.orden_rol(p.id) nulls last, p.nombre_completo;
end $function$;
