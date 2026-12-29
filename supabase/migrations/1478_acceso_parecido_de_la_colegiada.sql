-- 1478 · Acceso: en la bandeja de quien modera la colegiada, «se parece a» busca entre las personas de la colegiada y en las
-- solicitudes para entrar a ella. La de cada jefatura sigue igual: su servicio y la colegiada (1101).
-- `aparte`: esa solicitud no entra en «Autorizar a todos» (la misma regla de antes); se resuelve sola.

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

create function app.solicitudes_aparte(p_unidad uuid) returns uuid[]
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(array_agg(r.id), '{}') from app.renglones_de_solicitudes(p_unidad, null, false) r where r.parecido_nombre is not null
$$;
comment on function app.solicitudes_aparte(uuid) is 'Las solicitudes de esa unidad que se resuelven de una en una. Interna.';
revoke all on function app.solicitudes_aparte(uuid) from public, anon, authenticated, service_role;

drop function app.solicitudes_de_mi_colegiada();
create function app.solicitudes_de_mi_colegiada()
returns table (id uuid, nombre text, categoria text, grado text, rotante boolean, estado text,
               creada_en timestamptz, resuelta_en timestamptz,
               parecido_nombre text, parecido_tipo text, parecido_desde timestamptz,
               parecido_es_solicitud boolean, servicio_hospital text, aparte boolean)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_aparte uuid[] := app.solicitudes_aparte(m.unidad_id);
begin
  return query select r.*, r.id = any (v_aparte) from app.renglones_de_solicitudes(m.unidad_id, null, true) r;
end $$;
revoke all on function app.solicitudes_de_mi_colegiada() from public, anon, authenticated, service_role;
grant execute on function app.solicitudes_de_mi_colegiada() to authenticated;

-- Varias a la vez: la base también las deja fuera.
do $$
declare
  c record;
  v text := pg_get_functiondef('app.fn_autorizar_solicitudes_colegiada(uuid[], jsonb)'::regprocedure);
begin
  for c in select * from (values
    ('  v_comparar boolean;', E'  v_comparar boolean;\n  v_aparte uuid[] := case when cardinality(p_ids) > 1 then app.solicitudes_aparte(m.unidad_id) else \'{}\' end;'),
    ('    if v_comparar and s.estado = ''autorizada'' then', E'    if s.id = any (v_aparte) then\n      continue;\n    elsif v_comparar and s.estado = \'autorizada\' then')) x (antes, despues)
  loop
    if length(v) - length(replace(v, c.antes, '')) <> length(c.antes) then
      raise exception 'app.fn_autorizar_solicitudes_colegiada ya no es la que se esperaba';
    end if;
    v := replace(v, c.antes, c.despues);
  end loop;
  execute v;
end $$;
