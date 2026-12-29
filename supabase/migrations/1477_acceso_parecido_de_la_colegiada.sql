-- 1477 · Acceso: en la bandeja de quien modera la colegiada, «se parece a» busca entre las personas de la colegiada y en las
-- solicitudes para entrar a ella. La de cada jefatura sigue igual: su servicio y la colegiada (1101).

create or replace function app.renglones_de_solicitudes(p_unidad uuid, p_servicio uuid, p_solo_colegiada boolean)
returns table (id uuid, nombre text, categoria text, grado text, rotante boolean, estado text,
               creada_en timestamptz, resuelta_en timestamptz,
               parecido_nombre text, parecido_tipo text, parecido_desde timestamptz,
               parecido_es_solicitud boolean, servicio_hospital text)
language sql stable security definer set search_path = pg_catalog, public, extensions, pg_temp as $$
  select s.id, s.nombre, s.categoria, s.grado, s.rotante, s.estado, s.creada_en, s.resuelta_en,
         coalesce(pa.nombre_completo, so.nombre), pa.tipo, pa.desde,
         pa.nombre_completo is null and so.nombre is not null,
         h.nombre
    from privado.solicitudes_acceso s
    left join public.servicios_hospital h on h.id = s.servicio_hospital_id and h.unidad_id = s.unidad_id
    left join lateral (
      select p.nombre_completo, p.tipo::text as tipo,
             coalesce((select min(d.creado_en) from public.sesiones_dispositivo d
                        where d.personal_declarado_id = p.id and d.servicio_id = p.servicio_id),
                      p.creado_en) as desde
        from public.personal p
       where s.estado = 'pendiente' and p.unidad_id = p_unidad and p.activo
         and ((not p_solo_colegiada and p.servicio_id = s.servicio_id and p.tipo in ('jefe', 'medico_base', 'residente'))
              or (p.servicio_id = app.anfitrion_de(p_unidad)
                  and p.tipo in ('colegiada_medico', 'colegiada_asistente')))
         and similarity(app.nombre_normalizado(p.nombre_completo), s.nombre_buscable) >= 0.45
       order by similarity(app.nombre_normalizado(p.nombre_completo), s.nombre_buscable) desc, p.id
       limit 1) pa on true
    left join lateral (
      select o.nombre
        from privado.solicitudes_acceso o
       where s.estado = 'pendiente' and pa.nombre_completo is null
         and o.unidad_id = p_unidad and o.estado = 'pendiente' and o.id <> s.id
         and ((not p_solo_colegiada and o.servicio_id = s.servicio_id)
              or (o.categoria in ('colegiada_medico', 'colegiada_asistente')
                  and s.categoria in ('colegiada_medico', 'colegiada_asistente')))
         and similarity(o.nombre_buscable, s.nombre_buscable) >= 0.6
       order by similarity(o.nombre_buscable, s.nombre_buscable) desc, o.creada_en, o.id
       limit 1) so on true
   where s.unidad_id = p_unidad and s.nombre is not null
     and (p_servicio is null or s.servicio_id = p_servicio)
     and (not p_solo_colegiada or s.categoria in ('colegiada_medico', 'colegiada_asistente'))
     and (s.estado = 'pendiente'
          or (s.estado = 'rechazada' and s.resuelta_en > now() - interval '30 days'))
   order by s.estado, s.creada_en desc, s.id
$$;
