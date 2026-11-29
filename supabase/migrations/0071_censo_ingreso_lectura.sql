-- Lecturas que necesitan las pantallas del embudo de ingreso y de "Completar protocolo"
-- (docs/maquetas/embudos-ingreso.html, aprobada el 29-nov-2026). Solo leen: las reglas y las
-- escrituras siguen en 0040–0048. Sin tablas nuevas.
--
--   app.datos_para_ingreso()            una llamada al abrir el embudo: quién sigue en el rol,
--                                       médicos de base, camas libres conocidas, cirugías
--                                       realizadas sin internamiento (para el posquirúrgico) y
--                                       diagnósticos frecuentes con su lateralidad.
--   app.buscar_diagnosticos_ingreso(t)  app.buscar_diagnosticos + admite_lado + cirugía mayor.
--   app.paciente_por_nss(nss, agr)      ¿ya está internado? ¿es reingreso? (para avisar en vivo;
--                                       la decisión final sigue siendo de app.fn_ingresar_paciente).
--
-- Todas exigen sesión de captura (personal o jefe) y devuelven solo datos del propio servicio.
-- Camas: el servicio no tiene catálogo de camas (solo camas_censables). Las "camas libres" son
-- las que el servicio ha usado en los últimos 120 días y hoy no ocupa nadie; la pantalla deja
-- además escribir otra. Ver "Requiere decisión" en docs/estado/reportes/f1-ingreso-pantallas.md.

-- ── Lado leído del texto del procedimiento ("RAFI de tobillo derecho") ───────────
create or replace function app.lado_de_texto(t text) returns public.lado_diagnostico
language sql immutable parallel safe set search_path = pg_catalog, public, pg_temp as $$
  select case
    when x ~ '\mbilateral' then 'bilateral'
    when x ~ '\m(derech[oa]|der\.?)\M' and x !~ '\m(izquierd[oa]|izq\.?)\M' then 'derecho'
    when x ~ '\m(izquierd[oa]|izq\.?)\M' and x !~ '\m(derech[oa]|der\.?)\M' then 'izquierdo'
  end::public.lado_diagnostico
  from (select lower(app.sin_acentos(coalesce(t, ''))) as x) s
$$;

-- ── Datos para abrir el embudo ─────────────────────────────────────────────────
create or replace function app.datos_para_ingreso() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_fecha date := app.fecha_merida(now());
  v_cfg jsonb := app.config_censo(v_servicio);
  v_ultimo_orden smallint;
  v_siguiente jsonb;
  v_yo uuid := app.personal_actual();
begin
  select r.ultimo_orden into v_ultimo_orden from public.rol_tratante r where r.servicio_id = v_servicio;
  -- Misma regla que app.asignar_medico_rol (0016) y app.rol_del_servicio (0030), sin mover el puntero.
  select jsonb_build_object('id', p.id, 'nombre', p.nombre_completo) into v_siguiente
    from public.personal p
   where p.servicio_id = v_servicio and p.tipo = 'medico_base' and p.activo and p.orden_rol is not null
     and not app.personal_ausente(p.id, v_fecha)
   order by (p.orden_rol <= coalesce(v_ultimo_orden, 0)), p.orden_rol
   limit 1;

  return jsonb_build_object(
    'yo', (select jsonb_build_object('id', p.id, 'nombre', p.nombre_completo, 'tipo', p.tipo)
             from public.personal p where p.id = v_yo and p.servicio_id = v_servicio),
    'siguiente_rol', v_siguiente,
    'medicos', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'nombre', p.nombre_completo,
                                          'en_rol', p.orden_rol is not null,
                                          'ausente', app.personal_ausente(p.id, v_fecha))
                       order by p.orden_rol nulls last, p.nombre_completo)
        from public.personal p
       where p.servicio_id = v_servicio and p.tipo = 'medico_base' and p.activo), '[]'::jsonb),
    'camas_libres', coalesce((
      select jsonb_agg(c order by length(c), c)
        from (select distinct e.cama as c from public.estancias e
               where e.servicio_id = v_servicio and e.cama is not null and e.via_ingreso <> 'otro_servicio'
                 and e.ingreso_en > now() - interval '120 days'
              except
              select e.cama from public.estancias e
               where e.servicio_id = v_servicio and e.egreso_en is null and e.cama is not null) x
       limit 40), '[]'::jsonb),
    'camas_ocupadas', coalesce((
      select jsonb_agg(e.cama order by e.cama) from public.estancias e
       where e.servicio_id = v_servicio and e.egreso_en is null and e.cama is not null
         and e.via_ingreso <> 'otro_servicio'), '[]'::jsonb),
    -- Cirugías realizadas en las últimas 36 h que aún no tienen internamiento: el posquirúrgico
    -- las elige y su cirujano queda como tratante. Antecedentes: los de la última estancia del
    -- paciente en el servicio, si la hubo (si no, el embudo los pregunta).
    'cirugias', coalesce((
      select jsonb_agg(x.j order by x.fin desc nulls last) from (
        select coalesce(c.salida_quirofano, c.entrada_quirofano, c.cerrada_en) as fin,
          jsonb_build_object(
            'id', c.id,
            'paciente', jsonb_build_object('nombre', pa.nombre_completo, 'nss', pa.nss,
                                           'agregado', pa.agregado, 'alergias', to_jsonb(pa.alergias),
                                           'sin_alergias_conocidas', pa.sin_alergias_conocidas),
            'diagnostico', jsonb_build_object(
              'cie10', c.diagnostico_cie10,
              'descripcion', d.descripcion,
              'texto', c.diagnostico_texto,
              'admite_lado', coalesce(d.admite_lado, false)),
            'procedimiento', coalesce(c.procedimiento_realizado_texto, pr.nombre,
                                      c.procedimiento_planeado_texto, pp.nombre),
            'lado', app.lado_de_texto(coalesce(c.procedimiento_realizado_texto, pr.nombre,
                                               c.procedimiento_planeado_texto, pp.nombre)),
            'fin', coalesce(c.salida_quirofano, c.entrada_quirofano, c.cerrada_en),
            'sangrado_ml', c.sangrado_ml,
            'mayor', app.cirugia_hb_control(c),
            'cirujano', case when cx.id is not null
                          then jsonb_build_object('id', cx.id, 'nombre', cx.nombre_completo) end,
            'antecedentes', case when prev.id is not null then jsonb_build_object(
                'comorbilidades', to_jsonb(prev.comorbilidades),
                'anticoagulante', prev.anticoagulante,
                'anticoagulante_detalle', prev.anticoagulante_detalle) end) as j
          from public.cirugias c
          join public.pacientes pa on pa.id = c.paciente_id
          left join public.cat_diagnosticos d on d.cie10 = c.diagnostico_cie10
          left join public.cat_procedimientos pr on pr.id = c.procedimiento_realizado_id
          left join public.cat_procedimientos pp on pp.id = c.procedimiento_planeado_id
          left join public.personal cx on cx.id = c.cerrada_por and cx.servicio_id = v_servicio
          left join lateral (
            select e.id, e.comorbilidades, e.anticoagulante, e.anticoagulante_detalle
              from public.estancias e
             where e.paciente_id = c.paciente_id and e.servicio_id = v_servicio and e.egreso_en is not null
             order by e.egreso_en desc limit 1) prev on true
         where c.servicio_id = v_servicio and c.estado = 'realizada' and c.estancia_id is null
           and coalesce(c.salida_quirofano, c.entrada_quirofano, c.cerrada_en) > now() - interval '36 hours'
           and not exists (select from public.estancias e where e.paciente_id = c.paciente_id and e.egreso_en is null)
         order by fin desc nulls last
         limit 12) x), '[]'::jsonb),
    -- Frecuentes: los más usados por el servicio en 180 días, completados con los de fábrica.
    'diagnosticos_frecuentes', coalesce((
      select jsonb_agg(jsonb_build_object('cie10', d.cie10, 'descripcion', d.descripcion,
                                          'admite_lado', d.admite_lado,
                                          'mayor', app.cie10_en_lista(d.cie10, v_cfg -> 'hb_control_cie10'))
                       order by f.orden)
        from (select cie10, min(orden) as orden from (
                select u.cie10, row_number() over (order by u.n desc, u.cie10) as orden
                  from (select e.diagnostico_cie10 as cie10, count(*) as n from public.estancias e
                         where e.servicio_id = v_servicio and e.diagnostico_cie10 is not null
                           and e.ingreso_en > now() - interval '180 days'
                         group by 1 order by 2 desc limit 7) u
                union all
                select f.c, 100 + f.o from unnest(array['S72.0', 'S72.1', 'S52.5', 'S82.8', 'S72.3', 'S82.2', 'S42.2'])
                  with ordinality f (c, o)) t
              group by cie10 order by min(orden) limit 7) f
        join public.cat_diagnosticos d on d.cie10 = f.cie10), '[]'::jsonb),
    'config', v_cfg
  );
end $$;

-- ── Búsqueda de diagnóstico con lateralidad y cirugía mayor ─────────────────────
create or replace function app.buscar_diagnosticos_ingreso(texto text, limite integer default 8)
returns table (cie10 text, descripcion text, admite_lado boolean, mayor boolean)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_cfg jsonb := app.config_censo(v_servicio);
begin
  return query
    select b.cie10, b.descripcion, coalesce(d.admite_lado, false),
           app.cie10_en_lista(b.cie10, v_cfg -> 'hb_control_cie10')
      from app.buscar_diagnosticos(texto, limite) b
      join public.cat_diagnosticos d on d.cie10 = b.cie10;
end $$;

-- ── ¿Ya está internado? ¿Es reingreso? ─────────────────────────────────────────
-- Por NSS (10 dígitos u 11 con verificador) y, si ya se escribió, agregado. Solo del servicio.
create or replace function app.paciente_por_nss(p_nss text, p_agregado text default null)
returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  v_nss text := app.nss_canonico(p_nss);
  v_agregado text := app.normalizar_agregado(nullif(trim(p_agregado), ''));
  v_activo jsonb;
  v_previo jsonb;
begin
  if v_nss is null then
    return jsonb_build_object('activo', null, 'previo', null);
  end if;
  select jsonb_build_object('estancia_id', e.id, 'nombre', pa.nombre_completo, 'cama', e.cama,
                            'agregado', pa.agregado, 'otro_servicio', e.servicio_id <> v_servicio)
    into v_activo
    from public.pacientes pa
    join public.estancias e on e.paciente_id = pa.id and e.egreso_en is null
   where pa.unidad_id = v_unidad and pa.nss = v_nss and pa.fusionado_en_id is null
     and (v_agregado is null or pa.agregado = v_agregado)
   order by e.ingreso_en desc limit 1;
  if v_activo is not null and (v_activo ->> 'otro_servicio')::boolean then
    -- De otro servicio solo se dice que existe, sin datos.
    v_activo := jsonb_build_object('otro_servicio', true);
  end if;

  select jsonb_build_object(
           'nombre', pa.nombre_completo, 'agregado', pa.agregado, 'egreso_en', e.egreso_en,
           'dias', app.fecha_merida(now()) - app.fecha_merida(e.egreso_en),
           'medico', case when app.medico_tratante_valido(e.medico_tratante_id, v_servicio)
                       then jsonb_build_object('id', m.id, 'nombre', m.nombre_completo) end)
    into v_previo
    from public.pacientes pa
    join public.estancias e on e.paciente_id = pa.id and e.servicio_id = v_servicio and e.egreso_en is not null
    left join public.personal m on m.id = e.medico_tratante_id
   where pa.unidad_id = v_unidad and pa.nss = v_nss and pa.fusionado_en_id is null
     and (v_agregado is null or pa.agregado = v_agregado)
   order by e.egreso_en desc limit 1;

  return jsonb_build_object('activo', v_activo, 'previo', v_previo);
end $$;

revoke all on function app.lado_de_texto(text) from public, anon;
revoke all on function app.datos_para_ingreso() from public, anon;
revoke all on function app.buscar_diagnosticos_ingreso(text, integer) from public, anon;
revoke all on function app.paciente_por_nss(text, text) from public, anon;
grant execute on function app.lado_de_texto(text) to authenticated, service_role;
grant execute on function app.datos_para_ingreso() to authenticated;
grant execute on function app.buscar_diagnosticos_ingreso(text, integer) to authenticated;
grant execute on function app.paciente_por_nss(text, text) to authenticated;
