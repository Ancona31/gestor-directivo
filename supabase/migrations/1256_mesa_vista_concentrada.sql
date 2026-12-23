-- 1256 · Todas las cirugías de una semana, para la vista concentrada de la mesa (VistaTodos.tsx).
--
-- app.mesa_cirugias(p_lunes) → {lunes, alcance, servicioHospitalId, cirugias: [...], generadoEn}
--  · El moderador recibe las de todos los servicios de su unidad (alcance «todos»); el jefe, su
--    suplente y el médico de la colegiada, solo las de SU servicio (alcance «servicio»). Los demás,
--    42501. El límite es de esta función: la pantalla no filtra nada que no deba ver.
--  · Trae lo que está puesto (apartada, propuesta, programada, por autorizar, operada) y lo que se
--    suspendió (la programación liberada con su registro de suspensión vigente). Lo desprogramado,
--    cancelado o anulado no sale.
--  · Diagnóstico y procedimiento: el código y lo que escribió el médico; nunca el nombre del catálogo.
--  · Procedencia (app.mesa_procedencia, 1244: «Cama 218» o «Externo»): con cama, piso; de un servicio sin
--    Argus, la de su formulario. En Argus, la urgencia sigue siendo urgencia, y quien se operó desde piso
--    conserva su cama aunque ya haya egresado. Sin anotar, nula («Sin dato»): no se infiere.
--  · Turno completo: la regla única (app.mesa_horas: marcado, o una sola cirugía que lo llena).
--
-- Varias unidades: la sesión en la primera línea; cada búsqueda filtra por su unidad.
create or replace function app.mesa_cirugias(p_lunes date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s jsonb := app.mesa_sesion_json();
  v_unidad uuid := (s ->> 'unidad')::uuid;
  v_moderador boolean := coalesce((s ->> 'moderador')::boolean, false);
  v_sh uuid := (s ->> 'sh')::uuid;
  v_cirugias jsonb;
begin
  if not v_moderador and (s ->> 'rol' is distinct from 'jefe' or v_sh is null) then
    raise exception 'Solo el moderador y los jefes ven esta lista' using errcode = '42501';
  end if;
  if p_lunes is null or extract(isodow from p_lunes) <> 1 then
    raise exception 'La semana empieza en lunes' using errcode = '22023';
  end if;
  with filas as materialized (
    select p.*
      from public.programaciones_quirofano p
     where p.unidad_id = v_unidad and p.fecha between p_lunes and p_lunes + 6
       and (v_moderador or p.servicio_hospital_id = v_sh)
       and (p.liberada_en is null
            or (p.liberada_motivo = 'suspendida'
                and exists (select from public.cirugia_suspensiones x
                             where x.programacion_id = p.id and x.unidad_id = v_unidad
                               and x.servicio_id = p.servicio_id and x.tipo = 'suspendida' and x.anulada_en is null)))
  ), turnos as materialized (
    select z.sala_id, z.fecha, z.turno, app.mesa_horas(v_unidad, z.sala_id, z.fecha, z.turno, null) as h
      from (select distinct f.sala_id, f.fecha, f.turno from filas f
             where f.liberada_en is null and f.espacio is not null and f.turno is not null) z
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'programacionId', p.id, 'servicioHospitalId', p.servicio_hospital_id,
           'fecha', p.fecha, 'salaId', p.sala_id, 'sala', sa.nombre, 'salaOrden', sa.orden, 'turno', p.turno,
           'inicio', app.mesa_hhmm(app.mesa_minuto_de(v_unidad, p.fecha, p.inicio)),
           'fin', app.mesa_hhmm(app.mesa_minuto_de(v_unidad, p.fecha, p.fin) - 1),
           'inicioMin', app.mesa_minuto_de(v_unidad, p.fecha, p.inicio),
           'duracionMin', p.duracion_min,
           -- Marcado, o el turno está lleno sin marca (y entonces es una sola).
           'turnoCompleto', p.turno_completo or coalesce((t.h ->> 'lleno')::boolean and not (t.h ->> 'completo')::boolean, false),
           'paciente', app.mesa_paciente_json(d.nombre, d.edad, d.nss, true)
                       || jsonb_build_object('agregado', d.agregado, 'sexo', d.sexo),
           'diagnostico', jsonb_build_object('codigo', d.cie10, 'texto', coalesce(d.diagnostico, '')),
           'codigo', d.cie9, 'complemento', coalesce(d.procedimiento, ''), 'cirujano', d.cirujano,
           'procedencia', d.procedencia, 'cama', d.cama,
           'estado', case
                       when p.liberada_en is not null then 'suspendida'
                       when d.operada then 'operada'
                       when p.autorizacion = 'por_autorizar' or so.tipo is not null then 'por_autorizar'
                       when p.estado = 'programada' then 'programada'
                       when p.origen = 'junta' then 'propuesta'
                       else 'apartada' end,
           'nota', case
                     when p.liberada_en is not null then
                       (select app.causa_con_grupo(x.causa) || coalesce('. ' || nullif(btrim(x.detalle), ''), '')
                          from public.cirugia_suspensiones x
                         where x.programacion_id = p.id and x.unidad_id = v_unidad and x.servicio_id = p.servicio_id
                           and x.tipo = 'suspendida' and x.anulada_en is null
                         order by x.registrada_en desc limit 1)
                     when d.operada then null
                     when so.tipo = 'mover' then 'Pide cambiar de lugar después del cierre'
                     when so.tipo = 'liberar' then 'Pide liberar el lugar después del cierre'
                     when so.tipo is not null or p.autorizacion = 'por_autorizar' then 'Pide lugar después del cierre' end)
         order by p.fecha, p.inicio, sa.orden, sa.nombre, p.id), '[]'::jsonb)
    into v_cirugias
    from filas p
    join public.salas sa on sa.id = p.sala_id and sa.unidad_id = v_unidad
    left join turnos t on t.sala_id = p.sala_id and t.fecha = p.fecha and t.turno = p.turno and p.liberada_en is null
    left join public.colegiada_solicitudes_cambio so
      on so.unidad_id = v_unidad and so.programacion_id = p.id and so.estado = 'pendiente' and so.mesa
    cross join lateral (
      select app.mesa_procedencia(x) as texto from public.programaciones_quirofano x where x.id = p.id) pr
    cross join lateral (
      select pa.nombre_completo as nombre, pa.nss::text as nss, pa.agregado::text as agregado,
             coalesce(pa.sexo::text, substring(pa.agregado::text from '^[0-9]([MF])')) as sexo,
             app.quirofano_edad(pa.id, p.fecha, coalesce(e.edad_al_ingreso,
               (select y.edad from public.solicitudes_externa y
                 where y.cirugia_id = c.id and y.servicio_id = c.servicio_id order by y.creado_en desc limit 1)))::integer as edad,
             coalesce(c.diagnostico_cie10, e.diagnostico_cie10)::text as cie10,
             coalesce(nullif(btrim(c.diagnostico_texto), ''), e.diagnostico_texto) as diagnostico,
             c.procedimiento_planeado_cie9::text as cie9, c.procedimiento_planeado_texto as procedimiento,
             (select y.nombre_completo from public.personal y where y.id = c.cirujano_id and y.unidad_id = v_unidad) as cirujano,
             case when c.origen <> 'urgencia' and pr.texto ~ '^Cama ' then 'piso' else c.origen::text end as procedencia,
             e.cama::text as cama, c.estado = 'realizada' as operada
        from public.cirugias c
        join public.pacientes pa on pa.id = c.paciente_id and pa.unidad_id = v_unidad
        left join public.estancias e on e.id = c.estancia_id and e.unidad_id = v_unidad
       where c.id = p.cirugia_id and c.unidad_id = v_unidad
      union all
      select o.paciente_nombre, o.nss, o.agregado, substring(o.agregado from '^[0-9]([MF])'), o.edad::integer,
             o.diagnostico_cie10, o.diagnostico_texto, o.procedimiento_cie9, o.procedimiento_texto, o.cirujano_nombre,
             case when pr.texto = 'Externo' then 'externa' when pr.texto ~ '^Cama ' then 'piso' end,
             substring(pr.texto from '^Cama (.+)$'), false
        from public.cirugias_otros_servicios o
       where o.id = p.cirugia_otro_id and o.unidad_id = v_unidad
    ) d;
  return jsonb_build_object(
    'lunes', p_lunes, 'alcance', case when v_moderador then 'todos' else 'servicio' end,
    'servicioHospitalId', case when not v_moderador then v_sh end,
    'cirugias', v_cirugias, 'generadoEn', now());
end $$;
revoke all on function app.mesa_cirugias(date) from public, anon, authenticated, service_role;
grant execute on function app.mesa_cirugias(date) to authenticated;
