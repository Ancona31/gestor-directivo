-- 1303 · Todas las listas de pendientes dicen lo mismo que la tarjeta del paciente.
--
-- El texto de un pendiente sale de sus datos, de su solicitud vigente y, en una valoración viva, de su
-- lugar en el hilo. La tarjeta los recibe todos; las demás listas, no. Aquí se les da lo que faltaba (la
-- app arma el texto con la misma función para todas):
--   1. app.hilos_nodos: los nodos de app.hilos_de_valoracion (0469), ahora con orden estable, para todo el servicio o
--      solo unas estancias. hilos_de_valoracion responde lo mismo, ahora con ella. Las dos sin JIT:
--      compilar la consulta tardaba más de un segundo y correrla, menos de tres décimas.
--   2. app.con_su_avance: a una lista de pendientes le agrega la «solicitud» vigente (como
--      app.solicitudes_de_pendientes) y el «hilo» (como app.hilos_de_valoracion) de cada uno.
--   3. app.prioritarios, app.prioritarios_del_jefe y app.mis_asignados, con ella: la franja del jefe y
--      la de «te asignó» ya no dicen «pedir» lo pedido ni callan que la valoración está en espera.
--   4. app.pendientes_antiguos: con datos, para que lo escrito a mano conserve su nombre.
--   5. app.pendientes_del_servicio_en (la lista y su PDF; completa desde 1296): datos completos (antes
--      tres llaves) y «solicitud_contestada»: tras un «No apto» la última solicitud ya no espera a nadie.
--
-- Mismas firmas y permisos. Todo filtra por el servicio de la sesión. Las entregas ya guardadas
-- (entregas_guardia.pendientes_dejados) son una copia de su momento y no se tocan.

-- ── 1. Los nodos del hilo ──────────────────────────────────────────────────────
create function app.hilos_nodos(p_estancias uuid[]) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp
set jit = off as $$
declare v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  return coalesce((
      with madres as (
        select m.* from public.pendientes m
          join public.estancias e on e.id = m.estancia_id and e.servicio_id = v_servicio and e.egreso_en is null
         where m.servicio_id = v_servicio and m.estado = 'abierto' and m.tipo in ('vpo', 'vpa')
           and (p_estancias is null or m.estancia_id = any (p_estancias))
      ),
      colgados as (
        select m.id as madre_id, m.tipo as madre_tipo, d.*
          from madres m cross join lateral app.hilo_descendientes(m.id) d
      )
      -- Lo que pidieron las dos valoraciones sale dos veces con el mismo id: la madre desempata.
      select jsonb_agg(n order by n ->> 'nacio_en', n ->> 'pendiente_id', n ->> 'madre_tipo', n ->> 'madre_id')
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
        ) t(n)), '[]'::jsonb);
end $$;

create or replace function app.hilos_de_valoracion() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp
set jit = off as $$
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
    'nodos', app.hilos_nodos(null),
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

-- ── 2. En qué va cada pendiente de una lista ───────────────────────────────────
create function app.con_su_avance(p_lista jsonb) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_ids uuid[];
  v_estancias uuid[];
  v_nodos jsonb := '[]'::jsonb;
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  if jsonb_array_length(p_lista) = 0 then
    return p_lista;
  end if;
  select array_agg((x ->> 'pendiente_id')::uuid) into v_ids from jsonb_array_elements(p_lista) x;
  -- Solo los pacientes de la lista con una valoración abierta: sin ella no hay hilo.
  select array_agg(distinct m.estancia_id) into v_estancias
    from public.pendientes m
   where m.servicio_id = v_servicio and m.estado = 'abierto' and m.tipo in ('vpo', 'vpa')
     and m.estancia_id in (select y.estancia_id from public.pendientes y
                            where y.id = any (v_ids) and y.servicio_id = v_servicio);
  if v_estancias is not null then
    v_nodos := app.hilos_nodos(v_estancias);
  end if;
  return (
    select jsonb_agg(x.fila || jsonb_build_object(
             'solicitud', (
               select jsonb_build_object('modo', s.modo, 'folio', s.folio, 'formato', f.formato,
                                         'formato_emitido_id', s.formato_emitido_id, 'desde', s.desde,
                                         'por', jsonb_build_object('id', m.id, 'nombre', m.nombre_completo,
                                                                   'grado', re.grado))
                 from public.pendiente_solicitudes s
                 left join public.formatos_emitidos f on f.id = s.formato_emitido_id and f.servicio_id = v_servicio
                 left join public.personal m on m.id = s.registrada_por and m.servicio_id = v_servicio
                 left join public.residentes re on re.personal_id = m.id and re.servicio_id = v_servicio
                where s.servicio_id = v_servicio and s.pendiente_id = (x.fila ->> 'pendiente_id')::uuid
                  and s.deshecha_en is null and s.contestada_en is null),
             -- El de dos valoraciones a la vez: el último nodo, como lo lee la app en hilos_de_valoracion.
             'hilo', (select n.nodo from jsonb_array_elements(v_nodos) with ordinality n(nodo, orden)
                       where n.nodo ->> 'pendiente_id' = x.fila ->> 'pendiente_id'
                       order by n.orden desc limit 1))
             order by x.orden)
      from jsonb_array_elements(p_lista) with ordinality x(fila, orden));
end $$;

-- ── 3. Prioritarios y asignados ────────────────────────────────────────────────
create or replace function app.prioritarios() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare v jsonb := app.prioritarios_en(now(), false);
begin
  return v || jsonb_build_object('activos', app.con_su_avance(v -> 'activos'));
end $$;

create or replace function app.prioritarios_del_jefe() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare v jsonb;
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe ve «Mis prioritarios»' using errcode = '42501';
  end if;
  v := app.prioritarios_en(now(), true);
  return v || jsonb_build_object('activos', app.con_su_avance(v -> 'activos'));
end $$;

create or replace function app.mis_asignados() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_yo uuid;
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_yo := app.personal_actual();
  if v_yo is null then
    return '[]'::jsonb;
  end if;
  return app.con_su_avance(coalesce((
    select jsonb_agg(jsonb_build_object(
             'pendiente_id', x.id, 'estancia_id', e.id,
             'tipo', x.tipo, 'descripcion', x.descripcion, 'datos', x.datos,
             'paciente', pa.nombre_completo, 'cama', e.cama,
             -- Sin cama: dónde espera (URG, REC u otro), como el censo.
             'espera', case when e.cama is null then (
                select jsonb_build_object('lugar', w.lugar, 'detalle', w.detalle)
                  from public.esperas_de_cama w
                 where w.estancia_id = e.id and w.servicio_id = v_servicio and w.hasta is null) end,
             'asignada_en', a.asignada_en,
             'vista_en', a.vista_en,
             'por', jsonb_build_object('id', m.id, 'nombre', m.nombre_completo,
                                       'jefe', a.origen = 'jefe'),
             'prioritario', exists (select from public.pendiente_prioridades r
                                     where r.servicio_id = v_servicio and r.pendiente_id = x.id
                                       and r.retirada_en is null))
           order by a.asignada_en desc, a.id)
      from public.pendiente_asignaciones a
      join public.pendientes x on x.id = a.pendiente_id and x.servicio_id = v_servicio
                              and x.estado = 'abierto'
      join public.estancias e on e.id = a.estancia_id and e.servicio_id = v_servicio
                             and e.egreso_en is null and e.invalidada_en is null
      join public.pacientes pa on pa.id = e.paciente_id
      join public.personal m on m.id = a.asignada_por and m.servicio_id = v_servicio
     where a.servicio_id = v_servicio and a.asignada_a = v_yo and a.retirada_en is null), '[]'::jsonb));
end $$;

-- ── 4. Los más antiguos ────────────────────────────────────────────────────────
create or replace function app.pendientes_antiguos()
 returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null or not (app.es_jefe() or app.ambito() = 'personal') then
    raise exception 'Solo el personal del piso ve los pendientes antiguos del servicio' using errcode = '42501';
  end if;
  return (with
  -- El protocolo de los que tienen «Programar» abierto, en un paso.
  reg as materialized (
    select r.estancia_id, r.prot
      from app.censo_reglas(array(select distinct y.estancia_id from public.pendientes y
                                   where y.servicio_id = v_servicio and y.tipo = 'programar_cirugia'
                                     and y.estado = 'abierto')) r
  )
  select jsonb_build_object(
    'generado_en', now(),
    'umbral_horas', (app.config_censo(v_servicio) ->> 'alerta_pendiente_horas')::numeric,
    'pendientes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'pendiente_id', x.id, 'estancia_id', e.id, 'cama', e.cama, 'nombre', pa.nombre_completo,
               'tipo', x.tipo, 'grupo', app.grupo_pendiente(x.tipo), 'descripcion', x.descripcion, 'datos', x.datos,
               'origen', x.origen, 'del_jefe', x.del_jefe,
               'creado_en', x.creado_en, 'nacio_en', x.nacio_en, 'nacio_de', x.nacio_de,
               'proceso_desde', x.proceso_desde,
               'condicion', case when x.tipo = 'programar_cirugia'
                                 then app.programar_condicion_con(x, e, r.prot) ->> 'condicion' end,
               'creado_por', case when x.creado_por is not null then jsonb_build_object(
                 'id', x.creado_por,
                 'nombre', (select m.nombre_completo from public.personal m where m.id = x.creado_por)) end)
             order by x.nacio_en, x.id)
        from public.pendientes x
        join public.estancias e on e.id = x.estancia_id
        join public.pacientes pa on pa.id = e.paciente_id
        left join reg r on r.estancia_id = e.id and x.tipo = 'programar_cirugia'
       where x.servicio_id = v_servicio and x.estado = 'abierto'
         and e.egreso_en is null and e.invalidada_en is null
         -- "A cargo de otro servicio" es un estado del paciente con su actualización diaria, no un
         -- trabajo por hacer: no entra.
         and x.tipo <> 'a_cargo_otro_servicio'), '[]'::jsonb)));
end $$;

revoke all on function app.pendientes_antiguos() from public, anon;
grant execute on function app.pendientes_antiguos() to authenticated;

-- ── 5. La lista y su PDF ───────────────────────────────────────────────────────
create or replace function app.pendientes_del_servicio_en(p_ahora timestamptz) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_zona text;
  v_hoy date;
  v_desde timestamptz;
  v_resultado jsonb;
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_zona := app.zona_horaria_servicio(v_servicio);
  v_hoy := app.fecha_local(p_ahora - interval '7 hours', v_zona);
  v_desde := (v_hoy::timestamp + interval '7 hours') at time zone v_zona;

  with lista as materialized (
    select x.*,
           coalesce(x.guardia_dia, app.fecha_local(x.creado_en - interval '7 hours', v_zona)) as dia_guardia,
           exists (select from public.pendientes a where a.id = x.anterior_id and a.tipo = x.tipo) as reabierto
      from public.pendientes x
      join public.estancias e on e.id = x.estancia_id and e.servicio_id = v_servicio and e.invalidada_en is null
     where x.servicio_id = v_servicio
       and ((x.estado = 'abierto' and e.egreso_en is null)
            or (x.estado <> 'abierto' and x.cerrado_en >= v_desde and x.cerrado_en <= p_ahora
                and not (x.cerrado_por is null and coalesce(x.cierre_nota, '') like 'Retirado: %')
                -- Lo automático que el sistema canceló solo (sin persona) no es trabajo de la guardia.
                and not (x.cerrado_por is null and x.estado = 'cancelado' and x.origen <> 'manual')
                and not exists (select from public.pendientes s
                                 where s.anterior_id = x.id and s.tipo = x.tipo and s.servicio_id = v_servicio)))
  ),
  guardias_de as (
    -- La guardia que lo dejó: la anotada (0973) o, en filas de antes, la de su día según la rotación.
    select d.dia, (select g.nombre from app.guardia_del_dia(v_servicio, d.dia) g) as nombre
      from (select distinct l.dia_guardia as dia from lista l where l.guardia_id is null) d
  ),
  asignaciones as (
    select distinct on (a.pendiente_id) a.pendiente_id, a.asignada_a
      from public.pendiente_asignaciones a
     where a.servicio_id = v_servicio and a.retirada_en is null
       and a.pendiente_id in (select l.id from lista l)
     order by a.pendiente_id, a.asignada_en desc
  ),
  personas as (
    select m.id, m.nombre_completo, m.tipo::text as tipo, re.grado
      from public.personal m
      left join public.residentes re on re.personal_id = m.id and re.servicio_id = v_servicio
     where m.servicio_id = v_servicio
       and m.id in (select l.creado_por from lista l union select l.cerrado_por from lista l
                    union select a.asignada_a from asignaciones a
                    union select s.registrada_por from public.pendiente_solicitudes s
                     where s.servicio_id = v_servicio and s.deshecha_en is null
                       and s.pendiente_id in (select l.id from lista l))
  )
  select jsonb_build_object(
    'fecha', v_hoy,
    'generado_en', p_ahora,
    'zona', v_zona,
    'yo', app.personal_actual(),
    'servicio', (select jsonb_build_object('id', s.id, 'nombre', s.nombre)
                   from public.servicios s where s.id = v_servicio),
    'guardia', jsonb_build_object('dia', v_hoy,
                                  'nombre', (select g.nombre from app.guardia_del_dia(v_servicio, v_hoy) g)),
    'pacientes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'estancia_id', e.id, 'nombre', pa.nombre_completo, 'cama', e.cama,
               'espera', (select jsonb_build_object('lugar', w.lugar, 'detalle', w.detalle)
                            from public.esperas_de_cama w
                           where w.estancia_id = e.id and w.servicio_id = v_servicio and w.hasta is null),
               'tratante_id', e.medico_tratante_id, 'grave', e.grave,
               'egresado', e.egreso_en is not null)
             order by e.cama nulls last, e.ingreso_en)
        from public.estancias e
        join public.pacientes pa on pa.id = e.paciente_id
       where e.servicio_id = v_servicio and e.id in (select l.estancia_id from lista l)), '[]'::jsonb),
    'pedidos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'pedido_id', l.id, 'id', l.id, 'estancia_id', l.estancia_id,
               'dia', l.dia_guardia, 'tipo', l.tipo, 'descripcion', l.descripcion, 'origen', l.origen,
               'pedido_en', l.creado_en, 'del_jefe', l.del_jefe,
               'prioritario', exists (select from public.pendiente_prioridades pr
                                       where pr.pendiente_id = l.id and pr.servicio_id = v_servicio
                                         and pr.retirada_en is null),
               'pedido_por', (select jsonb_build_object('id', q.id, 'nombre', q.nombre_completo,
                                                       'tipo', q.tipo, 'grado', q.grado)
                                from personas q where q.id = l.creado_por),
               'asignado_a', (select jsonb_build_object('id', q.id, 'nombre', q.nombre_completo,
                                                       'tipo', q.tipo, 'grado', q.grado)
                                from asignaciones a join personas q on q.id = a.asignada_a
                               where a.pendiente_id = l.id),
               'guardia', jsonb_build_object(
                  'dia', l.dia_guardia,
                  'nombre', coalesce((select g.nombre from public.guardias g
                                       where g.id = l.guardia_id and g.servicio_id = v_servicio),
                                     (select d.nombre from guardias_de d where d.dia = l.dia_guardia))),
               'datos', l.datos,
               'estado', l.estado, 'decision', l.cierre_decision, 'cerrado_en', l.cerrado_en,
               'cerrado_por', (select jsonb_build_object('id', q.id, 'nombre', q.nombre_completo,
                                                        'tipo', q.tipo, 'grado', q.grado)
                                 from personas q where q.id = l.cerrado_por),
               'nota', l.cierre_nota, 'reabierto', l.reabierto,
               'serie', app.serie_de_pendiente(l.id, v_servicio),
               'resultado', case when l.estado <> 'abierto' then app.resultado_de_pendiente_id(l.id, v_servicio) end,
               'solicitud', (select jsonb_build_object(
                                      'modo', s.modo, 'folio', s.folio, 'desde', s.desde,
                                      'por', (select jsonb_build_object('id', q.id, 'nombre', q.nombre_completo,
                                                                        'tipo', q.tipo, 'grado', q.grado)
                                                from personas q where q.id = s.registrada_por))
                               from public.pendiente_solicitudes s
                              where s.servicio_id = v_servicio and s.pendiente_id = l.id
                                and s.deshecha_en is null
                              -- La que espera respuesta; si ninguna espera, la más reciente.
                              order by (s.contestada_en is null) desc, s.desde desc, s.creado_en desc, s.id
                              limit 1),
               -- Abierto y sin ninguna que espere: la de arriba ya se contestó (1303).
               'solicitud_contestada', l.estado = 'abierto'
                 and exists (select from public.pendiente_solicitudes s
                              where s.servicio_id = v_servicio and s.pendiente_id = l.id
                                and s.deshecha_en is null and s.contestada_en is not null)
                 and not exists (select from public.pendiente_solicitudes s
                                  where s.servicio_id = v_servicio and s.pendiente_id = l.id
                                    and s.deshecha_en is null and s.contestada_en is null))
             order by l.creado_en, l.id)
        from lista l), '[]'::jsonb)
  ) into v_resultado;
  return v_resultado;
end $$;
revoke all on function app.pendientes_del_servicio_en(timestamptz) from public, anon, authenticated, service_role;

revoke all on function app.hilos_nodos(uuid[]) from public, anon, authenticated, service_role;
revoke all on function app.con_su_avance(jsonb) from public, anon, authenticated, service_role;
