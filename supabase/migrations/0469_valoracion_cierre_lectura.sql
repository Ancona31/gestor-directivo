-- 0469 · Cierre del flujo de valoraciones: la lectura.
--
-- app.hilos_de_valoracion() agrega, a lo de 0464:
--   en cada madre   decision        La pregunta viva («¿Qué se decide con este paciente?» o «No se
--                                   pudo: … ¿Qué hacemos?»): de qué es, si ya es de la jefatura, qué no
--                                   se pudo y lo que dijo el valorador.
--                   revaloracion    Si nació de «Pedir revaloración» (motivo, quién y cuándo: para
--                                   «Deshacer» y para la hoja «Revaloración preoperatoria»).
--                   compartibles    Lo que la otra valoración (VPO/VPA) ya pidió y sigue abierto: en
--                                   «¿Qué pidió?» se marca «Ya se pidió» y cuenta para las dos.
--   decisiones_recientes  Las decisiones de los últimos 10 minutos (para «Deshacer», aunque la
--                   madre ya se haya cerrado: «Se va sin operarse», «Se opera aceptando el riesgo»).
--   anteriores      Reingreso: la valoración vigente de la estancia anterior del mismo paciente en
--                   este servicio (solo referencia: la nueva estancia se valora aparte).
--   recomendaciones También las de quien «pidió algo más y ya no vuelve» (decisión del 3 dic: no se
--                   pierden); antes solo las de «por mi parte se puede operar».
-- Y la entrega de guardia («Se operan hoy») las incluye igual.

create or replace function app.hilo_decision_json(m public.pendientes) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  u public.valoracion_vueltas;
  d public.valoracion_decisiones;
  h public.pendientes;
begin
  if m.id is null or m.estado <> 'abierto' then
    return null;
  end if;
  d := app.hilo_no_se_pudo(m);
  if d.id is null then
    u := app.hilo_vuelta_madre(m);
    if u.siguiente is distinct from 'no_candidato' then
      return null;
    end if;
    d := app.hilo_decision_de(u.id);
    if d.id is null or d.decision is not null then
      return null;
    end if;
  end if;
  if d.hijo_id is not null then
    select * into h from public.pendientes where id = d.hijo_id;
  end if;
  if u.id is null and d.vuelta_id is not null then
    select * into u from public.valoracion_vueltas where id = d.vuelta_id;
  end if;
  return jsonb_build_object(
    'decision_id', d.id, 'sobre', d.sobre, 'a_jefatura', d.a_jefatura, 'en', coalesce(d.a_jefatura_en, d.creado_en),
    'nacio_en', d.creado_en,
    'quien', u.quien, 'motivo', u.motivo,
    'hijo', case when h.id is not null then jsonb_build_object('pendiente_id', h.id, 'tipo', h.tipo,
                                                               'descripcion', h.descripcion,
                                                               'nota', h.cierre_nota) end);
end $$;

create or replace function app.hilos_de_valoracion() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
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
                   'decision', app.hilo_decision_json(m),
                   'revaloracion', case when m.datos ? 'revaloracion'
                                        then (m.datos -> 'revaloracion') - 'clave'
                                             || jsonb_build_object('en', m.creado_en, 'por_id', m.creado_por) end,
                   'compartibles', coalesce((
                     select jsonb_agg(distinct jsonb_build_object('pendiente_id', x.id, 'tipo', x.tipo,
                                                                  'descripcion', x.descripcion, 'de', o.tipo))
                       from public.pendientes o
                       cross join lateral app.hilo_descendientes(o.id) d
                       join public.pendientes x on x.id = d.hijo_id
                      where o.estancia_id = m.estancia_id and o.servicio_id = v_servicio and o.estado = 'abierto'
                        and o.tipo in ('vpo', 'vpa') and o.id <> m.id and x.estado = 'abierto'
                        and x.tipo <> 'interconsulta'
                        and not exists (select from public.valoracion_pedidos y
                                         where y.hijo_id = x.id and y.madre_id = m.id and y.retirado_en is null)),
                     '[]'::jsonb),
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
                                          'texto', u.motivo, 'en', u.creado_en, 'vuelta_id', u.id,
                                          'respuesta', u.respuesta)
                       order by u.orden)
        from public.valoracion_vueltas u
        join public.estancias e on e.id = u.estancia_id and e.servicio_id = v_servicio and e.egreso_en is null
       where u.servicio_id = v_servicio and u.anulada_en is null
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
             and exists (select from public.pendientes m
                          where m.estancia_id = e.id and m.servicio_id = v_servicio and m.estado = 'abierto'
                            and m.tipo::text = t.tipo::text)
             and app.censo_valoracion_vigente(a.id, t.tipo) is not null
        ) x), '[]'::jsonb));
end $$;

-- La entrega de guardia («Se operan hoy»): también las recomendaciones de quien pidió algo más.
do $$
declare
  d text := pg_get_functiondef('app.entrega_de_guardia()'::regprocedure);
  n text;
begin
  n := replace(d, $a$and u.respuesta = 'sin_pendientes' and u.anulada_en is null), '[]'::jsonb))$a$,
                  $a$and u.anulada_en is null
                               and (u.respuesta = 'sin_pendientes'
                                    or (u.respuesta = 'pidio_y_no_vuelve' and u.motivo is not null))), '[]'::jsonb))$a$);
  if n = d then
    raise exception '0469: entrega_de_guardia cambió; revisa el parche';
  end if;
  execute n;
end $$;

revoke all on function app.hilo_decision_json(public.pendientes) from public, anon, authenticated, service_role;
revoke all on function app.hilos_de_valoracion() from public, anon, service_role;
grant execute on function app.hilos_de_valoracion() to authenticated;
