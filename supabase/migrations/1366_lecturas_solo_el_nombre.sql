-- 1366 · Base: de quién es cada lectura anotada en el servicio, con la misma regla que la bitácora de cambios (1351).
--
-- La regla: de una persona de otro servicio se da solo el nombre.
--  · De su servicio: nombre, persona, cuenta, ámbito, navegador e IP, como siempre.
--  · De otro servicio de su hospital: solo el nombre, modere o no la colegiada.
--  · Enlace público (sin persona ni cuenta): la IP, como siempre.
--
-- Se resuelve al leer, así que vale también para lo ya anotado; las lecturas guardadas no se tocan.
-- Varias unidades: unidad y servicio salen de la sesión del jefe; a nadie se le busca fuera de su unidad.

create or replace function app.lecturas_del_servicio(desde timestamptz default null, hasta timestamptz default null,
                                                     limite integer default 200)
returns table(id bigint, ocurrido_en timestamptz, objeto_tipo text, objeto_id uuid, accion auditoria.accion_lectura,
              sesion_id uuid, personal_declarado_id uuid, personal_nombre text, ambito text, navegador text, ip inet)
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare
  j public.personal := app.jefe();
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe del servicio' using errcode = '42501';
  end if;
  return query
    select l.id, l.ocurrido_en, l.objeto_tipo, l.objeto_id, l.accion,
           case when a.propio then l.sesion_id end, case when a.propio then l.personal_declarado_id end,
           -- autor_del_cambio solo nombra a los del servicio y a quien modera; aquí también leen otros del hospital.
           coalesce(a.nombre, (select p.nombre_completo from public.personal p
                                where p.id = coalesce(l.personal_declarado_id,
                                                      (select y.id from public.personal y where y.auth_user_id = l.sesion_id))
                                  and p.unidad_id = j.unidad_id)),
           case when a.propio then l.ambito end, case when a.propio then l.navegador end, case when a.propio then l.ip end
      from (select x.* from auditoria.lecturas x
             where x.servicio_id = j.servicio_id
               and (desde is null or x.ocurrido_en >= desde)
               and (hasta is null or x.ocurrido_en < hasta)
             order by x.ocurrido_en desc, x.id desc
             limit greatest(1, least(coalesce(limite, 200), 1000))) l
     cross join lateral app.autor_del_cambio(j.unidad_id, j.servicio_id, l.personal_declarado_id, l.sesion_id, l.ocurrido_en) a
     order by l.ocurrido_en desc, l.id desc;
end $$;
