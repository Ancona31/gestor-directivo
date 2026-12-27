-- 1374 · Acceso: la solicitud que alguien consulta sin sesión trae la zona de su hospital.
-- Origen: docs/propuestas/fase-2-hospitales-y-hora.md §2 (Hora, reglas 3 y 4): «enviada hoy 07:12» se escribe con ella y
-- llega en la lectura que ya se hace. Solo se agrega `zona_horaria` al final; lo demás queda igual, de la definición
-- vigente. Se borra y se crea porque cambia lo que devuelve; conserva sus permisos.
--
-- Varias unidades: la zona es la de la unidad del código del enlace; nada llega de quien llama.

drop function app.estado_de_mi_solicitud(text, bytea);
CREATE FUNCTION app.estado_de_mi_solicitud(p_codigo text, p_equipo bytea)
 RETURNS TABLE(estado text, nombre text, categoria text, grado text, rotante boolean, creada_en timestamp with time zone, resuelta_en timestamp with time zone, persona uuid, persona_tipo text, persona_detalle text,
               zona_horaria text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  i privado.invitaciones_registro;
begin
  select x.* into i from privado.invitaciones_registro x
   where x.codigo = lower(btrim(coalesce(p_codigo, '')));
  if i.id is null or p_equipo is null or octet_length(p_equipo) <> 32 then
    return;
  end if;
  return query
    select s.estado, s.nombre, s.categoria, s.grado, s.rotante, s.creada_en, s.resuelta_en,
           p.id, p.tipo::text,
           case when p.id is null then null
                when p.tipo in ('colegiada_medico', 'colegiada_asistente')
                then concat_ws(' · ', 'Colegiada', c.servicio_origen_nombre)
                else concat_ws(' · ', sv.nombre, app.detalle_persona(p.id)) end,
           app.zona_horaria_unidad(s.unidad_id)
      from privado.solicitudes_acceso s
      -- La de la colegiada vive en el anfitrión: misma unidad, otro servicio.
      left join public.personal p
        on s.estado = 'autorizada' and p.id = s.personal_id and p.activo and p.unidad_id = s.unidad_id
       and (p.servicio_id = s.servicio_id or p.servicio_id = app.anfitrion_de(s.unidad_id))
      left join public.servicios sv on sv.id = p.servicio_id
      left join public.colegiada_miembros c on c.personal_id = p.id and c.servicio_id = p.servicio_id
     where s.servicio_id = i.servicio_id and s.unidad_id = i.unidad_id
       and s.equipo = p_equipo and s.nombre is not null
     order by s.creada_en desc, s.id
     limit 1;
end $function$;
revoke all on function app.estado_de_mi_solicitud(text, bytea) from public, anon, authenticated, service_role;
grant execute on function app.estado_de_mi_solicitud(text, bytea) to service_role;
