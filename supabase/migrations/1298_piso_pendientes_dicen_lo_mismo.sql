-- 1298 · La lista de pendientes dice lo mismo que la tarjeta del paciente.
--
-- La lista (y su PDF) armaba el texto con menos datos que la tarjeta. Dos cosas le faltaban de la base:
--   · datos: solo llegaban tres llaves. Lo escrito a mano perdía su nombre («Curación de herida
--     quirúrgica cada 24 h» salía «Curación»; los donadores, sin sus paquetes; el laboratorio por
--     partes, sin lo que falta). Ahora llegan completos, como en el censo (app.censo_filas), a la misma
--     sesión del servicio.
--   · solicitud_contestada: tras un «No apto» la última solicitud ya se contestó y la lista seguía
--     diciendo «falta recabar». La solicitud sigue viniendo igual (1296); esto dice que ya no espera.
-- En qué va cada valoración viva lo dice app.hilos_de_valoracion() (0469, sin cambios), que lee la app.
--
-- Se vuelve a crear app.pendientes_del_servicio_en completa desde 1296 (misma firma, atributos y
-- permisos); solo cambian esas dos llaves del renglón.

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
               -- Abierto y sin ninguna que espere: la de arriba ya se contestó (1298).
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
