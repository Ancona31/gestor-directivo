-- 1544 · Valoraciones: el linaje de cada hilo se busca una vez por pregunta, no una vez por vuelta leída,
-- y las funciones chicas guardan su plan. Mismas reglas y mismos permisos.

CREATE OR REPLACE FUNCTION app.hilo_vuelta_madre(p pendientes)
 RETURNS valoracion_vueltas
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare r public.valoracion_vueltas;
begin
  select v.* into r from public.valoracion_vueltas v
   where v.nodo_id = any ((select app.hilo_linaje(p.id))::uuid[]) and v.nodo_id = v.madre_id and v.anulada_en is null
   order by v.orden desc limit 1;
  if not found then return null; end if;
  return r;
end $function$;

CREATE OR REPLACE FUNCTION app.hilo_no_se_pudo(p pendientes)
 RETURNS valoracion_decisiones
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare r public.valoracion_decisiones;
begin
  select d.* into r from public.valoracion_decisiones d
   where d.madre_id = any ((select app.hilo_linaje(p.id))::uuid[]) and d.sobre = 'no_se_pudo' and d.anulada_en is null
     and d.decision is null
     and d.tras_orden >= (select coalesce((app.hilo_vuelta_madre(p)).orden, 0))
   order by d.orden limit 1;
  if not found then return null; end if;
  return r;
end $function$;

CREATE OR REPLACE FUNCTION app.hilo_dueno(p_estancia uuid, p_tipo tipo_valoracion)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
begin
  return coalesce(
    (select x.pasa_a from (
       select v.pasa_a, v.orden::numeric as o from public.valoracion_vueltas v
        where v.estancia_id = p_estancia and v.tipo = p_tipo and v.anulada_en is null and v.pasa_a is not null
       union all
       select d.pasa_a, v.orden + 0.5 from public.valoracion_decisiones d
         join public.valoracion_vueltas v on v.id = d.vuelta_id and v.anulada_en is null
        where d.estancia_id = p_estancia and d.tipo = p_tipo and d.anulada_en is null and d.pasa_a is not null
     ) x order by x.o desc limit 1),
    case p_tipo when 'vpa' then 'Anestesiología' else 'Medicina interna' end);
end $function$;

CREATE OR REPLACE FUNCTION app.solicitud_vigente(p_pendiente uuid)
 RETURNS pendiente_solicitudes
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare r public.pendiente_solicitudes;
begin
  select s.* into r from public.pendiente_solicitudes s
   where s.pendiente_id = p_pendiente and s.deshecha_en is null and s.contestada_en is null
   limit 1;
  if not found then return null; end if;
  return r;
end $function$;

drop function app.hilos_de_valoracion();
CREATE OR REPLACE FUNCTION app.hilos_de_valoracion(p_estancias uuid[] DEFAULT NULL::uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
 SET jit TO 'off'
AS $function$
declare v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  if coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    return jsonb_build_object('nodos', '[]'::jsonb, 'recomendaciones', '[]'::jsonb,
                              'decisiones_recientes', '[]'::jsonb, 'anteriores', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'nodos', app.hilos_nodos(p_estancias),
    'recomendaciones', coalesce((
      select jsonb_agg(jsonb_build_object('estancia_id', u.estancia_id, 'tipo', u.tipo, 'quien', u.quien,
                                          'texto', u.motivo, 'en', u.creado_en, 'vuelta_id', u.id,
                                          'respuesta', u.respuesta)
                       order by u.orden)
        from public.valoracion_vueltas u
        join public.estancias e on e.id = u.estancia_id and e.servicio_id = v_servicio and e.egreso_en is null
       where u.servicio_id = v_servicio and u.anulada_en is null
         and (p_estancias is null or u.estancia_id = any (p_estancias))
         and (u.respuesta = 'sin_pendientes' or (u.respuesta = 'pidio_y_no_vuelve' and u.motivo is not null))),
      '[]'::jsonb),
    'decisiones_recientes', coalesce((
      select jsonb_agg(jsonb_build_object('decision_id', d.id, 'estancia_id', d.estancia_id, 'tipo', d.tipo,
                                          'sobre', d.sobre, 'decision', d.decision, 'nota', d.nota,
                                          'pasa_a', d.pasa_a, 'en', d.decidida_en, 'por_id', d.decidida_por)
                       order by d.orden)
        from public.valoracion_decisiones d
        join public.estancias e on e.id = d.estancia_id and e.servicio_id = v_servicio and e.egreso_en is null
       where d.servicio_id = v_servicio and d.anulada_en is null and d.decidida_en is not null
         and (p_estancias is null or d.estancia_id = any (p_estancias))
         and d.decidida_en >= now() - interval '10 minutes'), '[]'::jsonb),
    'anteriores', coalesce((
      select jsonb_agg(x.j order by x.j ->> 'estancia_id', x.j ->> 'tipo')
        from (
          select jsonb_build_object('estancia_id', e.id, 'tipo', t.tipo, 'estancia_anterior_id', a.id,
                                    'egreso_en', a.egreso_en,
                                    'valoracion', app.censo_valoracion_vigente(a.id, t.tipo)) as j
            from public.estancias e
            cross join (values ('vpo'::public.tipo_valoracion), ('vpa'::public.tipo_valoracion)) t(tipo)
            cross join lateral (
              select p.* from public.estancias p
               where p.paciente_id = e.paciente_id and p.servicio_id = v_servicio and p.id <> e.id
                 and p.egreso_en is not null and p.egreso_en <= e.ingreso_en
               order by p.egreso_en desc limit 1) a
           where e.servicio_id = v_servicio and e.egreso_en is null
             and (p_estancias is null or e.id = any (p_estancias))
             and exists (select from public.pendientes m
                          where m.estancia_id = e.id and m.servicio_id = v_servicio and m.estado = 'abierto'
                            and m.tipo::text = t.tipo::text)
             and app.censo_valoracion_vigente(a.id, t.tipo) is not null
        ) x), '[]'::jsonb));
end $function$;
revoke all on function app.hilos_de_valoracion(uuid[]) from public, anon;
grant execute on function app.hilos_de_valoracion(uuid[]) to authenticated;
