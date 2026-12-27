-- 1399 · En el tablero del servicio, de la ausencia de otra persona los demás solo ven «ausente» y las fechas, sin motivo.
-- El tipo lo ven el jefe, su suplente vigente y la propia persona: la regla de 0270 (app.motivo_ausencia_visible).
-- Reemplaza app.tablero_servicio (1204): misma firma, mismas claves y mismos permisos; solo «tipo» puede venir nulo.
-- Varias unidades: el servicio y la unidad salen de la sesión, como antes.
create or replace function app.tablero_servicio(p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.quirofano_exigir_servicio();
  v_unidad uuid := app.unidad_quirofano();
  v_propio uuid := app.servicio_hospital_propio();
  v_zona text := app.zona_horaria_unidad(v_unidad);
begin
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_hasta - p_desde > 62 then
    raise exception 'Rango de fechas no válido' using errcode = '22023';
  end if;
  return jsonb_build_object(
    'hoy', app.hoy_de_la_unidad(v_unidad),
    'zona', v_zona,
    'desde', p_desde, 'hasta', p_hasta,
    'servicio', (select s.nombre from public.servicios s where s.id = v_servicio),
    'servicio_hospital', (select jsonb_build_object('id', h.id, 'abreviatura', h.abreviatura, 'color', h.color)
                            from public.servicios_hospital h where h.id = v_propio),
    'estrenado', exists (select from public.quirofano_unidad q where q.unidad_id = v_unidad),
    'puede_programar', coalesce(app.es_jefe(), false) and v_propio is not null,
    -- 1204: la preparación de 45 min desaparece (el tiempo de sala incluye el aseo).
    'preparacion_min', 0,
    'turnos', (select coalesce(jsonb_agg(jsonb_build_object(
                  'turno', t.turno,
                  'inicio', lpad((t.ini / 60)::text, 2, '0') || ':' || lpad((t.ini % 60)::text, 2, '0'),
                  'fin', lpad(((t.fin % 1440) / 60)::text, 2, '0') || ':' || lpad((t.fin % 60)::text, 2, '0'))
                  order by t.turno), '[]') from app.quirofano_turnos_minutos(v_unidad) t),
    -- 1204: las salas propias (chips de un solo servicio: el de la sesión).
    'salas', (select coalesce(jsonb_agg(jsonb_build_object(
                  'id', s.id, 'nombre', s.nombre, 'orden', s.orden, 'turnos', to_jsonb(s.turnos),
                  'fin_de_semana', s.opera_fin_de_semana) order by s.orden, s.nombre, s.id), '[]')
                from public.salas s
               where s.unidad_id = v_unidad and s.quitada_en is null and v_propio is not null
                 and app.sala_propia_de(v_unidad, s.id) = v_propio),
    -- 1204: los turnos que abren las salas propias.
    'tramos', (select coalesce(jsonb_agg(jsonb_build_object('sala_id', t.sala_id, 'fecha', t.fecha, 'turno', t.turno)
                                         order by t.fecha, t.sala_id, t.turno), '[]')
                 from app.tramos_de_la_unidad(v_unidad, p_desde, p_hasta) t
                where v_propio is not null and t.asignacion in ('servicio', 'colegiada')
                  and app.sala_propia_de(v_unidad, t.sala_id) = v_propio),
    'cerrados', (select coalesce(jsonb_object_agg(x.fecha, x.motivo), '{}')
                   from (select e.fecha, min(coalesce(e.motivo, 'Sin quirófano')) as motivo
                           from public.sala_excepciones e
                          where e.unidad_id = v_unidad and e.anulada_en is null and e.asignacion = 'cerrada'
                            and e.turno is null and e.fecha between p_desde and p_hasta
                          group by e.fecha) x),
    'festivos', (select coalesce(jsonb_object_agg(f.fecha, f.nombre), '{}')
                   from app.festivos_de_unidad(v_unidad, p_desde, p_hasta) f),
    'no_realizadas', (select coalesce(jsonb_agg(app.quirofano_cirugia_vista(p, v_propio) || jsonb_build_object(
                        'sala_propia', v_propio is not null and app.sala_propia_de(v_unidad, p.sala_id) is not distinct from v_propio,
                        'estado', x.tipo, 'no_realizada', jsonb_build_object(
                        'tipo', x.tipo, 'causa', x.causa, 'causa_texto', app.causa_con_grupo(x.causa),
                        'detalle', x.detalle, 'que_falta', x.que_falta,
                        'quien', (select y.nombre_completo from public.personal y where y.id = x.registrada_por),
                        'cuando', x.registrada_en, 'cirugia_id', x.cirugia_id,
                        'reprogramable', x.tipo = 'suspendida' and x.resuelta_en is null))
                        order by p.inicio, p.id), '[]')
                        from public.cirugia_suspensiones x
                        join public.programaciones_quirofano p on p.id = x.programacion_id and p.servicio_id = x.servicio_id
                       where x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.anulada_en is null
                         and p.unidad_id = v_unidad and p.liberada_en is not null and p.cirugia_id is not null
                         and p.fecha between p_desde - 1 and p_hasta + 1
                         and p.fecha <= app.hoy_de_la_unidad(v_unidad)),
    'cirugias', (select coalesce(jsonb_agg(app.quirofano_cirugia_vista(p, v_propio) || jsonb_build_object(
                    'sala_propia', v_propio is not null and app.sala_propia_de(v_unidad, p.sala_id) is not distinct from v_propio)
                    order by p.inicio, p.id), '[]')
                   from public.programaciones_quirofano p
                  where p.servicio_id = v_servicio and p.unidad_id = v_unidad and p.liberada_en is null
                    and p.cirugia_id is not null and p.fecha between p_desde - 1 and p_hasta + 1),
    'cirujanos', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'nombre', x.nombre_completo)
                                            order by (x.tipo = 'jefe') desc, x.nombre_completo), '[]')
                    from public.personal x
                   where x.servicio_id = v_servicio and x.activo and x.tipo in ('jefe', 'medico_base')),
    'ausencias', (select coalesce(jsonb_agg(jsonb_build_object('personal_id', a.personal_id, 'desde', a.desde,
                                                               'hasta', a.hasta, 'tipo',
                                                               case when app.motivo_ausencia_visible(a.personal_id)
                                                                 then a.tipo end)), '[]')
                    from public.ausentismos a
                   where a.servicio_id = v_servicio and a.anulado_en is null
                     and a.desde <= p_hasta and a.hasta >= p_desde));
end $$;
