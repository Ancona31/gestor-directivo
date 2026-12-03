-- 0464 · La valoración que no se suelta: la lectura del hilo.
--
-- app.hilos_de_valoracion(): lo que el censo junta a cada pendiente vivo de un hilo (como
-- app.solicitudes_de_pendientes de 0401: aparte de la fila, deducido al leer).
--   nodos           Cada madre abierta (VPO/VPA) y cada pendiente abierto que cuelga de una: su fase,
--                   quién contesta, de quién cuelga, quién lo pidió, la última respuesta (para
--                   «Deshacer») y, en la madre, el dueño, la pelota, lo que se espera y el historial.
--   recomendaciones Lo que dejaron los otros servicios al decir «por mi parte se puede operar»: se
--                   conserva y se muestra junto a las de la valoración.
-- Y app.censo_valoracion_vigente dice además quién valoró («VPO · Cardiología»).

create or replace function app.censo_valoracion_vigente(estancia uuid, tipo public.tipo_valoracion) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('valoracion_id', v.id, 'resultado', v.resultado, 'fecha', v.fecha,
                            'riesgo', v.riesgo, 'nota', v.nota, 'valoro', v.valoro)
    from public.valoraciones v
   where v.estancia_id = censo_valoracion_vigente.estancia and v.tipo = censo_valoracion_vigente.tipo
     and v.anulado_en is null
   order by v.fecha desc, v.secuencia desc
   limit 1
$$;

-- Su copia en la lectura del censo en un paso (0230), igual.
do $$
declare
  d text := pg_get_functiondef('app.censo_reglas(uuid[])'::regprocedure);
  n text;
begin
  n := replace(d, $a$'riesgo', v.riesgo, 'nota', v.nota)$a$, $a$'riesgo', v.riesgo, 'nota', v.nota, 'valoro', v.valoro)$a$);
  if n = d or (length(n) - length(d)) <> 2 * length($a$, 'valoro', v.valoro$a$) then
    raise exception '0464: censo_reglas cambió; revisa el parche';
  end if;
  execute n;
end $$;

-- El semáforo: con la valoración vigente «No apto», la madre abierta es su revaloración; el motivo
-- rojo («VPO: no apto · …») ya lo dice. No se suma «Falta valoración preoperatoria».
do $$
declare
  d text := pg_get_functiondef('app.semaforo_de(public.estancias, jsonb, jsonb, jsonb, jsonb, jsonb, text[])'::regprocedure);
  n text := d;
begin
  n := replace(n, $a$  if 'vpo' = any (abiertos) then$a$,
                  $a$  if 'vpo' = any (abiertos) and coalesce(p_vpo ->> 'resultado', '') <> 'no_apto' then$a$);
  n := replace(n, $a$  if 'vpa' = any (abiertos) then$a$,
                  $a$  if 'vpa' = any (abiertos) and coalesce(p_vpa ->> 'resultado', '') <> 'no_apto' then$a$);
  if (length(n) - length(d)) <> 2 * length($a$ and coalesce(p_vpo ->> 'resultado', '') <> 'no_apto'$a$) then
    raise exception '0464: semaforo_de cambió; revisa el parche';
  end if;
  execute n;
end $$;

-- La última respuesta viva de un nodo, lista para la pantalla.
create or replace function app.hilo_ultima(p_nodo uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('vuelta_id', u.id, 'quien', u.quien, 'respuesta', u.respuesta, 'motivo', u.motivo,
                            'siguiente', u.siguiente, 'pasa_a', u.pasa_a, 'en', u.creado_en,
                            'por_id', u.creado_por, 'valoracion_id', u.valoracion_id)
    from public.valoracion_vueltas u
   where u.nodo_id = p_nodo and u.anulada_en is null
   order by u.orden desc
   limit 1
$$;

create or replace function app.hilos_de_valoracion() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  if coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    return jsonb_build_object('nodos', '[]'::jsonb, 'recomendaciones', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'nodos', coalesce((
      with madres as (
        select m.* from public.pendientes m
          join public.estancias e on e.id = m.estancia_id and e.servicio_id = v_servicio and e.egreso_en is null
         where m.servicio_id = v_servicio and m.estado = 'abierto' and m.tipo in ('vpo', 'vpa')
      ),
      colgados as (
        select m.id as madre_id, m.tipo as madre_tipo, d.*
          from madres m cross join lateral app.hilo_descendientes(m.id) d
      )
      select jsonb_agg(n order by n ->> 'nacio_en', n ->> 'pendiente_id')
        from (
          select jsonb_build_object(
                   'pendiente_id', m.id, 'estancia_id', m.estancia_id, 'tipo', m.tipo, 'madre', true,
                   'madre_id', m.id, 'madre_tipo', m.tipo, 'nivel', 0, 'padre_id', null,
                   'fase', app.hilo_fase(m), 'quien', app.hilo_quien(m),
                   'dueno', app.hilo_dueno(m.estancia_id, m.tipo::text::public.tipo_valoracion),
                   'pelota', app.hilo_pelota(m), 'ultima', app.hilo_ultima(m.id), 'nacio_en', m.nacio_en,
                   'espera', coalesce((
                     select jsonb_agg(jsonb_build_object('pendiente_id', x.id, 'tipo', x.tipo,
                                                         'descripcion', x.descripcion, 'nivel', d.nivel)
                                      order by d.nivel, x.nacio_en, x.id)
                       from app.hilo_descendientes(m.id) d join public.pendientes x on x.id = d.hijo_id
                      where x.estado = 'abierto'), '[]'::jsonb),
                   'vueltas', coalesce((
                     select jsonb_agg(jsonb_build_object('quien', u.quien, 'respuesta', u.respuesta,
                                                         'motivo', u.motivo, 'siguiente', u.siguiente,
                                                         'pasa_a', u.pasa_a, 'en', u.creado_en,
                                                         'interconsulta', u.nodo_id <> u.madre_id)
                                      order by u.orden)
                       from public.valoracion_vueltas u
                      where u.servicio_id = v_servicio and u.estancia_id = m.estancia_id and u.tipo::text = m.tipo::text
                        and u.anulada_en is null), '[]'::jsonb)) as n
            from madres m
          union all
          select jsonb_build_object(
                   'pendiente_id', x.id, 'estancia_id', x.estancia_id, 'tipo', x.tipo, 'madre', false,
                   'madre_id', c.madre_id, 'madre_tipo', c.madre_tipo, 'nivel', c.nivel, 'padre_id', c.padre_id,
                   'fase', case when x.tipo = 'interconsulta' then app.hilo_fase(x) end,
                   'quien', app.hilo_quien(x), 'pedido_por', c.pedido_por, 'pedido_en', c.pedido_en,
                   'valora', coalesce((x.datos ->> 'valora')::boolean, false),
                   'ultima', app.hilo_ultima(x.id), 'nacio_en', x.nacio_en,
                   'espera', case when x.tipo = 'interconsulta' then coalesce((
                     select jsonb_agg(jsonb_build_object('pendiente_id', y.id, 'tipo', y.tipo,
                                                         'descripcion', y.descripcion, 'nivel', d.nivel)
                                      order by d.nivel, y.nacio_en, y.id)
                       from app.hilo_descendientes(x.id) d join public.pendientes y on y.id = d.hijo_id
                      where y.estado = 'abierto'), '[]'::jsonb) end)
            from colgados c join public.pendientes x on x.id = c.hijo_id and x.servicio_id = v_servicio
           where x.estado = 'abierto'
        ) t(n)), '[]'::jsonb),
    'recomendaciones', coalesce((
      select jsonb_agg(jsonb_build_object('estancia_id', u.estancia_id, 'tipo', u.tipo, 'quien', u.quien,
                                          'texto', u.motivo, 'en', u.creado_en, 'vuelta_id', u.id)
                       order by u.orden)
        from public.valoracion_vueltas u
        join public.estancias e on e.id = u.estancia_id and e.servicio_id = v_servicio and e.egreso_en is null
       where u.servicio_id = v_servicio and u.respuesta = 'sin_pendientes' and u.anulada_en is null), '[]'::jsonb));
end $$;

revoke all on function app.hilo_ultima(uuid) from public, anon, authenticated, service_role;
revoke all on function app.hilos_de_valoracion() from public, anon, service_role;
grant execute on function app.hilos_de_valoracion() to authenticated;
