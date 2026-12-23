-- 0976 · Una sola lista de pendientes para todos los roles, y la entrega guarda la que se deja (p3).
--
-- 1. app.pendientes_del_servicio(): LA lectura de la pantalla de pendientes (/pendientes) para el
--    jefe, el médico de base y los residentes, sin diferencias de qué entra según el rol. Hasta hoy
--    el jefe y la base veían solo lo escrito a mano (app.pendientes_de_hoy, 0575: origen 'manual')
--    y el residente su modo (sin prioritarios, sin «Programar», sin «A cargo de otro servicio»).
--    Ahora entra todo pendiente del servicio:
--      · abierto, de un paciente internado (de cualquier día y cualquier origen: a mano, por regla,
--        por cadena, de Quirófano);
--      · cerrado en la guardia en curso (lo hecho se queda palomeado), salvo lo retirado por sistema
--        («Retirado: …», 0974/0975), lo automático que se canceló sin persona y lo que «Deshacer»
--        ya reabrió (sale su renglón nuevo).
--    Cada renglón trae lo de 0575 (quién lo pidió, cierre, solicitud, serie, resultado) más: origen,
--    prioritario (prioridad del jefe vigente), a quién está asignado, la guardia que lo dejó (0973;
--    las filas de antes caen a su día de creación) y los datos que la pantalla necesita para saber si
--    se palomea o abre su pantalla (cirugia_id del cierre de Quirófano, preparacion, lab_grave). Las
--    ACCIONES de cada renglón siguen saliendo del censo y del rol (asignar es del jefe y la base).
--    app.pendientes_de_hoy (0575) queda en la base sin uso de la pantalla.
-- 2. public.entregas_guardia.pendientes_dejados (0973): al insertar la entrega (la cierre un residente
--    o el jefe la dé por entregada), un disparador guarda la lista de lo que queda abierto en el
--    servicio, renglón por renglón, con la guardia que dejó cada uno. «Entregas anteriores» la muestra.
--
-- Varias unidades: sin tablas nuevas. La lectura es security definer y toma el servicio de la sesión
-- en su primera línea; todo se filtra por él. El disparador toma el servicio de la fila de la entrega
-- (la escribe app.fn_entregar_guardia o la del jefe, que tomaron el servicio de la sesión).

-- ── 1. La lectura única ──────────────────────────────────────────────────────────
create function app.pendientes_del_servicio_en(p_ahora timestamptz) returns jsonb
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
               'datos', jsonb_strip_nulls(jsonb_build_object(
                  'cirugia_id', l.datos -> 'cirugia_id', 'preparacion', l.datos -> 'preparacion',
                  'lab_grave', l.datos -> 'lab_grave')),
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
                                and s.deshecha_en is null))
             order by l.creado_en, l.id)
        from lista l), '[]'::jsonb)
  ) into v_resultado;
  return v_resultado;
end $$;
revoke all on function app.pendientes_del_servicio_en(timestamptz) from public, anon, authenticated, service_role;
comment on function app.pendientes_del_servicio_en(timestamptz) is
  'p3 (0976): la lista única de pendientes del servicio de la sesión (abiertos de los internados y lo cerrado en la guardia en curso), igual para todos los roles. Con instante para las pruebas.';

create function app.pendientes_del_servicio() returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select app.pendientes_del_servicio_en(now())
$$;
revoke all on function app.pendientes_del_servicio() from public, anon, authenticated, service_role;
grant execute on function app.pendientes_del_servicio() to authenticated;
comment on function app.pendientes_del_servicio() is
  'p3 (0976): la lista única de pendientes del servicio de la sesión, la misma para jefe, médico de base y residentes.';

-- ── 2. La entrega guarda lo que se deja ──────────────────────────────────────────
create function app.pendientes_que_se_dejan(p_servicio uuid) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(r.fila order by r.orden_cama nulls last, r.nombre, r.creado_en, r.id), '[]'::jsonb)
    from (select x.id, x.creado_en, e.cama as orden_cama, pa.nombre_completo as nombre,
                 jsonb_build_object(
                   'pendiente_id', x.id, 'estancia_id', e.id, 'cama', e.cama, 'nombre', pa.nombre_completo,
                   'texto', app.texto_breve_pendiente(x), 'tipo', x.tipo,
                   'guardia', jsonb_build_object(
                     'dia', coalesce(x.guardia_dia,
                                     app.fecha_local(x.creado_en - interval '7 hours',
                                                     app.zona_horaria_servicio(p_servicio))),
                     'nombre', (select g.nombre from public.guardias g
                                 where g.id = x.guardia_id and g.servicio_id = p_servicio))) as fila
            from public.pendientes x
            join public.estancias e on e.id = x.estancia_id and e.servicio_id = p_servicio
                                   and e.egreso_en is null and e.invalidada_en is null
            join public.pacientes pa on pa.id = e.paciente_id
           where x.servicio_id = p_servicio and x.estado = 'abierto'
           order by e.cama nulls last, pa.nombre_completo, x.creado_en, x.id
           limit 400) r
$$;
revoke all on function app.pendientes_que_se_dejan(uuid) from public, anon, authenticated, service_role;
comment on function app.pendientes_que_se_dejan(uuid) is
  'p3 (0976): lo abierto del servicio al entregar la guardia, renglón por renglón (interna del disparador de la entrega).';

create function app.entrega_guarda_pendientes() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  new.pendientes_dejados := app.pendientes_que_se_dejan(new.servicio_id);
  return new;
end $$;
revoke all on function app.entrega_guarda_pendientes() from public, anon, authenticated, service_role;
create trigger guarda_pendientes before insert on public.entregas_guardia
  for each row execute function app.entrega_guarda_pendientes();
