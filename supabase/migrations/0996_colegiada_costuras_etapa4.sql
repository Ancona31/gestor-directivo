-- 0996 · Quirófano, etapa 4 (integración E4B + E4C): costuras de la colegiada.
-- (docs/especificacion/quirofano-colegiada.md §5, §6.3, §6.4 y §6.6; reportes e4b y e4c en
-- docs/estado/reportes/.)
--
--  · app.colegiada_directorio(p_unidad) (0985, misma firma): ya lee la ficha de Personas
--    (public.colegiada_personas, 0990): cargo y servicio del hospital de la ficha vigente; sin ficha,
--    lo de siempre (Acceso, moderadores, jefes de los servicios de Argus que operan).
--  · app.colegiada_acta_datos(p_ciclo) (0992, misma firma y forma): con lo que anotó la junta (E4B):
--      tablero      el de app.colegiada_tablero_semana con cada cirugía viva completada por
--                   app.colegiada_cirugia_vista(p, true, null, null, null) (autorizada, tramo,
--                   material, laboratorios alterados, compromisos, cambio posterior); la forma de
--                   E4C (app.colegiada_cirugia_json) manda en las claves que comparten.
--      asistentes   colegiada_asistencias presentes + directorio → las firmas del acta.
--      revision     los compromisos de la sesión pasada (o revisados en ésta) y su resultado.
--      compromisos  los del ciclo (app.colegiada_compromiso_json).
--      suspendidas  las de la app de la semana pasada y las anotadas a mano en esta junta.
--  · app.colegiada_cambios_posteriores (0992, misma firma): suma `solicito` (quien pidió el cambio,
--    si vino de una solicitud aprobada) y `decidio` (quien lo hizo o lo aprobó). La página pública
--    (0993) elige sus claves: no las expone.
--
-- fn_cerrar_colegiada queda la de 0988 (E4C no la recrea): el acta sigue naciendo por el disparador
-- acta_al_cerrar (0992) en la misma transacción, después de autorizar lo propuesto. La huella
-- app.quirofano_version final sigue siendo la de 0989 (E4C y E4D no agregan tablas con el
-- disparador quirofano; guarda 22).
--
-- Varias unidades: todas son internas (sin grant); la unidad sale del ciclo o la da quien llama,
-- que ya la tomó de la sesión, y cada búsqueda filtra por ella.

-- ── 1. El directorio de la junta, con la ficha de Personas ─────────────────────
create or replace function app.colegiada_directorio(p_unidad uuid)
returns table (personal_id uuid, nombre text, cargo text, servicio_hospital_id uuid, servicio_nombre text,
               grupo text, moderador boolean)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with anf as (select app.anfitrion_de(p_unidad) as servicio_id),
  gente as (
    select x.id as personal_id, x.nombre_completo as nombre,
           case x.tipo when 'colegiada_medico' then 'Médico de la colegiada' else 'Asistente' end as cargo,
           app.colegiada_servicio_de_persona(p_unidad, x.id) as servicio_hospital_id,
           cm.servicio_origen_nombre as servicio_nombre, x.tipo::text as grupo,
           exists (select from public.moderadores_colegiada m
                    where m.unidad_id = p_unidad and m.personal_id = x.id and m.anulado_en is null) as moderador
      from public.colegiada_miembros cm
      join public.personal x on x.id = cm.personal_id and x.servicio_id = cm.servicio_id and x.activo
      join anf on anf.servicio_id = cm.servicio_id
     where cm.unidad_id = p_unidad
    union all
    -- Moderadores nombrados (con o sin cuenta en su servicio).
    select x.id, x.nombre_completo, 'Moderador',
           (select h.id from public.servicios_hospital h
             where h.unidad_id = p_unidad and h.servicio_argus_id = x.servicio_id and h.quitado_en is null),
           (select s.nombre from public.servicios s where s.id = x.servicio_id), 'moderador', true
      from public.moderadores_colegiada m
      join anf on anf.servicio_id = m.servicio_id
      join public.personal x on x.id = m.personal_id and x.servicio_id = m.personal_servicio_id and x.activo
     where m.unidad_id = p_unidad and m.anulado_en is null
       and x.tipo not in ('colegiada_medico', 'colegiada_asistente')
    union all
    -- Jefes titulares de los servicios de Argus de la unidad que operan (el del anfitrión, moderador de fábrica).
    select x.id, x.nombre_completo, 'Jefe de servicio', h.id, h.nombre, 'jefe',
           x.servicio_id = (select anf.servicio_id from anf)
      from public.servicios_hospital h
      join public.personal x on x.servicio_id = h.servicio_argus_id and x.tipo = 'jefe' and x.activo
     where h.unidad_id = p_unidad and h.servicio_argus_id is not null and h.quitado_en is null and h.opera
       and x.unidad_id = p_unidad
       and not exists (select from public.moderadores_colegiada m
                        where m.unidad_id = p_unidad and m.personal_id = x.id and m.anulado_en is null)
  ),
  uno as (
    select distinct on (g.personal_id) g.*
      from gente g
     where p_unidad is not null
     order by g.personal_id, g.moderador desc
  )
  -- La ficha vigente de Personas (0990) manda en cargo y servicio del hospital.
  select u.personal_id, u.nombre, coalesce(f.cargo, u.cargo),
         coalesce(hf.id, u.servicio_hospital_id),
         coalesce(hf.nombre, hu.nombre, u.servicio_nombre),
         u.grupo, u.moderador
    from uno u
    left join public.colegiada_personas f
           on f.unidad_id = p_unidad and f.personal_id = u.personal_id and f.baja_en is null
    left join public.servicios_hospital hf
           on hf.id = f.servicio_hospital_id and hf.unidad_id = p_unidad and hf.quitado_en is null
    left join public.servicios_hospital hu
           on hu.id = u.servicio_hospital_id and hu.unidad_id = p_unidad
$$;
revoke all on function app.colegiada_directorio(uuid) from public, anon, authenticated, service_role;

-- ── 2. Lo que va en el acta ────────────────────────────────────────────────────
create or replace function app.colegiada_acta_datos(p_ciclo uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c public.colegiada_ciclos;
  a public.colegiada_ciclos;
  v_tablero jsonb;
begin
  select * into c from public.colegiada_ciclos x where x.id = p_ciclo;
  if c.id is null then
    return null;
  end if;
  -- La junta anterior de la unidad (la «sesión pasada» que se revisa).
  select * into a from public.colegiada_ciclos x
   where x.unidad_id = c.unidad_id and x.semana < c.semana
   order by x.semana desc, x.junta_en desc, x.id
   limit 1;

  v_tablero := app.colegiada_tablero_semana(c.unidad_id, lower(c.rango), upper(c.rango) - 1, null);
  v_tablero := jsonb_set(v_tablero, '{cirugias}', (
    select coalesce(jsonb_agg((app.colegiada_cirugia_vista(p, true, null, null, null)
                                 - array['version', 'movible', 'solicitud', 'mis_compromisos'])
                              || app.colegiada_cirugia_json(p)
                              order by p.fecha, s.orden, s.nombre, p.inicio, p.id), '[]')
      from public.programaciones_quirofano p
      join public.salas s on s.id = p.sala_id and s.unidad_id = p.unidad_id
     where p.unidad_id = c.unidad_id and p.liberada_en is null
       and p.fecha >= lower(c.rango) and p.fecha < upper(c.rango)));

  return jsonb_build_object(
    'tablero', v_tablero,
    'asistentes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'nombre', coalesce(d.nombre, x.nombre_completo), 'cargo', d.cargo, 'servicio', d.servicio_nombre)
               order by coalesce(d.moderador, false) desc, coalesce(d.nombre, x.nombre_completo), x.id)
        from public.colegiada_asistencias s
        join public.personal x on x.id = s.personal_id
        left join app.colegiada_directorio(c.unidad_id) d on d.personal_id = s.personal_id
       where s.unidad_id = c.unidad_id and s.ciclo_id = c.id and s.presente), '[]'::jsonb),
    'revision', coalesce((
      select jsonb_agg(jsonb_build_object(
               'texto', j ->> 'texto', 'responsable', j ->> 'responsable', 'para_fecha', j ->> 'para_fecha',
               'cirugia', nullif(concat_ws(' · ', j -> 'programacion' ->> 'paciente', j -> 'programacion' ->> 'sala'), ''),
               'resultado', j ->> 'estado')
               order by j ->> 'para_fecha', k.creado_en, k.id)
        from public.colegiada_compromisos k
        join public.colegiada_ciclos kc on kc.id = k.ciclo_id and kc.unidad_id = k.unidad_id
        cross join lateral app.colegiada_compromiso_json(k) j
       where k.unidad_id = c.unidad_id and k.anulado_en is null and kc.semana < c.semana
         and (k.ciclo_id = a.id or k.revisado_en_ciclo_id = c.id)), '[]'::jsonb),
    'compromisos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'responsable', j ->> 'responsable',
               'servicio', (select h.abreviatura from public.servicios_hospital h
                             where h.id = (j ->> 'servicio_hospital_id')::uuid and h.unidad_id = c.unidad_id),
               'texto', j ->> 'texto', 'para_fecha', j ->> 'para_fecha',
               'cirugia', nullif(concat_ws(' · ', j -> 'programacion' ->> 'paciente', j -> 'programacion' ->> 'sala'), ''))
               order by k.para_fecha, k.creado_en, k.id)
        from public.colegiada_compromisos k
        cross join lateral app.colegiada_compromiso_json(k) j
       where k.unidad_id = c.unidad_id and k.ciclo_id = c.id and k.anulado_en is null), '[]'::jsonb),
    'suspendidas', coalesce((
      select jsonb_agg(z.j order by z.mano, z.fecha, z.orden)
        from (
          -- Las que registraron en la app los servicios de Argus, de la semana que repartió la junta anterior.
          select false as mano, p.fecha, p.inicio as orden, jsonb_build_object(
                   'paciente', pa.nombre_completo,
                   'operacion', nullif(btrim(ci.procedimiento_planeado_texto), ''),
                   'servicio', (select h.abreviatura from public.servicios_hospital h
                                 where h.id = p.servicio_hospital_id and h.unidad_id = c.unidad_id),
                   'fecha', p.fecha,
                   'causa', coalesce(app.causa_texto(x.causa), x.causa),
                   'que_paso', case when x.resuelta_en is not null then 'Reprogramada' else 'Sin reprogramar' end,
                   'a_mano', false) as j
            from public.cirugia_suspensiones x
            join public.programaciones_quirofano p on p.id = x.programacion_id and p.unidad_id = x.unidad_id
            join public.cirugias ci on ci.id = x.cirugia_id and ci.servicio_id = x.servicio_id
            join public.pacientes pa on pa.id = ci.paciente_id
           where x.unidad_id = c.unidad_id and x.anulada_en is null and x.tipo = 'suspendida'
             and p.fecha >= c.semana - 7 and p.fecha < c.semana
          union all
          -- Las de servicios sin la app, anotadas a mano por el moderador en esta junta.
          select true, null::date, x.anotada_en, jsonb_build_object(
                   'paciente', x.paciente_texto, 'operacion', x.operacion_texto,
                   'servicio', (select h.abreviatura from public.servicios_hospital h
                                 where h.id = x.servicio_hospital_id and h.unidad_id = c.unidad_id),
                   'fecha', null, 'causa', x.causa, 'que_paso', null, 'a_mano', true)
            from public.colegiada_suspendidas_mano x
           where x.unidad_id = c.unidad_id and x.ciclo_id = c.id and x.anulada_en is null
        ) z), '[]'::jsonb));
end $$;
revoke all on function app.colegiada_acta_datos(uuid) from public, anon, authenticated, service_role;

-- ── 3. Cambios posteriores: quién lo pidió y quién lo decidió ──────────────────
create or replace function app.colegiada_cambios_posteriores(p_unidad uuid, p_ciclo uuid,
                                                            p_desde timestamptz, p_hasta timestamptz)
returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with c as (select * from public.colegiada_ciclos x where x.id = p_ciclo and x.unidad_id = p_unidad),
  lugar as (
    select k.id, k.programacion_id, k.tipo, k.en, k.motivo, k.orden,
           (select x.nombre_completo from public.personal x where x.id = k.por) as por,
           -- La solicitud aprobada que produjo este cambio (misma transacción: resuelta_en = en).
           (select x.nombre_completo
              from public.colegiada_solicitudes_cambio s
              join public.personal x on x.id = s.solicitada_por
             where s.unidad_id = p_unidad and s.estado = 'aprobada' and s.resuelta_en = k.en
               and s.resuelta_por is not distinct from k.por
               and (s.programacion_id = k.programacion_id or s.resultado_programacion_id = k.programacion_id)
             order by s.resuelta_en, s.id
             limit 1) as solicito,
           case when k.antes is not null then jsonb_build_object(
             'sala', (select s.nombre from public.salas s where s.id = (k.antes ->> 'sala_id')::uuid and s.unidad_id = p_unidad),
             'fecha', k.antes ->> 'fecha',
             'hora_inicio', to_char((k.antes ->> 'inicio')::timestamptz at time zone app.zona_horaria_unidad(p_unidad), 'HH24:MI'),
             'hora_fin', to_char((k.antes ->> 'fin')::timestamptz at time zone app.zona_horaria_unidad(p_unidad), 'HH24:MI')) end as antes,
           case when k.despues is not null and k.tipo not in ('desprogramada', 'suspendida', 'cancelada') then jsonb_build_object(
             'sala', (select s.nombre from public.salas s where s.id = (k.despues ->> 'sala_id')::uuid and s.unidad_id = p_unidad),
             'fecha', k.despues ->> 'fecha',
             'hora_inicio', to_char((k.despues ->> 'inicio')::timestamptz at time zone app.zona_horaria_unidad(p_unidad), 'HH24:MI'),
             'hora_fin', to_char((k.despues ->> 'fin')::timestamptz at time zone app.zona_horaria_unidad(p_unidad), 'HH24:MI')) end as despues
      from public.programacion_cambios k
      join public.programaciones_quirofano p on p.id = k.programacion_id and p.servicio_id = k.servicio_id
     cross join c
     where k.unidad_id = p_unidad and p.unidad_id = p_unidad
       and k.tipo not in ('autorizada')
       and k.en > p_desde and (p_hasta is null or k.en <= p_hasta)
       and (p.fecha >= lower(c.rango) and p.fecha < upper(c.rango)
            or coalesce((k.antes ->> 'fecha')::date >= lower(c.rango) and (k.antes ->> 'fecha')::date < upper(c.rango), false))
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'programacion_id', l.programacion_id, 'tipo', l.tipo, 'en', l.en, 'por', l.por, 'motivo', l.motivo,
           'solicito', l.solicito, 'decidio', l.por,
           'antes', l.antes, 'despues', l.despues,
           'paciente', app.colegiada_cirugia_json(p) ->> 'paciente',
           'servicio', (select h.abreviatura from public.servicios_hospital h
                         where h.id = p.servicio_hospital_id and h.unidad_id = p_unidad))
           order by l.en, l.orden), '[]')
    from lugar l join public.programaciones_quirofano p on p.id = l.programacion_id and p.unidad_id = p_unidad
$$;
revoke all on function app.colegiada_cambios_posteriores(uuid, uuid, timestamptz, timestamptz)
  from public, anon, authenticated, service_role;
