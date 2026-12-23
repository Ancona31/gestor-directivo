-- 1257 · Acta de la sesión colegiada: lo que falta guardar para el anexo semanal «La semana como quedó».
--
-- app.mesa_acta_contenido (1175) arma lo que se CONGELA al cerrar en colegiada_actas.contenido -> 'mesa'.
-- Gana, sin quitar ni renombrar nada:
--  · «version»: 2. Sin ella es un acta de antes: se abre e imprime con su plantilla de siempre y no se le
--    completa nada (las actas guardadas no se tocan aquí ni en ninguna otra parte).
--  · cada cirugía: «salaId», «inicioMin», «edad», «cirujano» y «turnoCompleto».
--  · «semana[].turnoCompleto» y el de cada cirugía usan la regla única del turno lleno (app.mesa_horas,
--    1234): marcado «Turno completo», o una sola cirugía que llena el tiempo aprovechable.
--  · «turnos»: los que abren en los días que reparte ([{fecha, salaId, turno}], app.tramos_de_la_unidad).
--    Abierto sin cirugía = libre; lo que no está aquí = cerrado. Así el papel dice cómo estaba ese día
--    aunque después cambien las salas.
--
-- No es el «anexo al acta» (tipo «anexo», app.fn_generar_anexo): aquel lista los cambios posteriores al
-- cierre y sigue igual.
--
-- Varias unidades: interna; la unidad la da quien llama desde su sesión y todo se busca dentro de ella.
alter function app.mesa_acta_contenido(uuid, uuid, text) rename to mesa_acta_contenido_1175;
revoke all on function app.mesa_acta_contenido_1175(uuid, uuid, text) from public, anon, authenticated, service_role;

create or replace function app.mesa_acta_contenido(p_unidad uuid, p_ciclo uuid, p_numero text) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c public.colegiada_ciclos;
  j jsonb := app.mesa_acta_contenido_1175(p_unidad, p_ciclo, p_numero);
  v_cirugias jsonb;
  v_semana jsonb;
begin
  select * into c from public.colegiada_ciclos x where x.id = p_ciclo and x.unidad_id = p_unidad;
  if c.id is null then
    return null;
  end if;
  -- Las mismas cirugías de 1175 (con lugar, sin lo que espera autorización), con lo que faltaba.
  with vivas as materialized (
    select p.id, p.fecha, p.turno, p.espacio, p.sala_id, p.servicio_hospital_id, p.inicio, p.fin, p.turno_completo,
           sa.nombre as sala, sa.orden as sala_orden, h.abreviatura, h.nombre, h.orden,
           app.mesa_cirugia_json(p, true) as x
      from public.programaciones_quirofano p
      join public.servicios_hospital h on h.id = p.servicio_hospital_id and h.unidad_id = p_unidad
      join public.salas sa on sa.id = p.sala_id and sa.unidad_id = p_unidad
     where p.unidad_id = p_unidad and p.liberada_en is null and p.espacio is not null
       and p.autorizacion is distinct from 'por_autorizar'
       and p.fecha >= lower(c.rango) and p.fecha < upper(c.rango)
  ), llenos as materialized (
    select z.sala_id, z.fecha, z.turno, app.mesa_horas(p_unidad, z.sala_id, z.fecha, z.turno, null) as h
      from (select distinct v.sala_id, v.fecha, v.turno from vivas v) z
  ), listas as materialized (
    select v.*, v.turno_completo or ((l.h ->> 'lleno')::boolean and not (l.h ->> 'completo')::boolean) as completo
      from vivas v
      join llenos l on l.sala_id = v.sala_id and l.fecha = v.fecha and l.turno = v.turno
  )
  select (select coalesce(jsonb_agg(jsonb_build_object(
                   'servicioHospitalId', z.servicio_hospital_id, 'servicio', z.abreviatura, 'nombre', z.nombre,
                   'conteo', z.n, 'lista', z.lista) order by z.orden, z.abreviatura), '[]'::jsonb)
            from (select v.servicio_hospital_id, v.abreviatura, v.nombre, v.orden, count(*) as n,
                         jsonb_agg(jsonb_build_object(
                           'fecha', v.fecha, 'salaId', v.sala_id, 'sala', v.sala, 'turno', v.turno,
                           'inicioMin', app.mesa_minuto_de(p_unidad, v.fecha, v.inicio),
                           'horario', app.mesa_hhmm(app.mesa_minuto_de(p_unidad, v.fecha, v.inicio)) || '–'
                                      || app.mesa_hhmm(app.mesa_minuto_de(p_unidad, v.fecha, v.fin) - 1),
                           'duracionMin', (extract(epoch from v.fin - v.inicio) / 60)::integer,
                           'turnoCompleto', v.completo,
                           'paciente', v.x -> 'paciente' ->> 'nombre',
                           'iniciales', v.x -> 'paciente' ->> 'iniciales', 'edad', v.x -> 'paciente' -> 'edad',
                           'codigo', v.x ->> 'codigo', 'complemento', v.x ->> 'complemento',
                           'cirujano', v.x ->> 'cirujano')
                           order by v.fecha, v.sala_orden, v.sala, v.inicio) as lista
                    from listas v
                   group by v.servicio_hospital_id, v.abreviatura, v.nombre, v.orden) z),
         (select coalesce(jsonb_agg(jsonb_build_object(
                   'fecha', v.fecha, 'salaId', v.sala_id, 'sala', v.sala, 'turno', v.turno, 'espacio', v.espacio,
                   'turnoCompleto', v.completo, 'servicio', v.abreviatura)
                   order by v.fecha, v.sala_orden, v.turno, v.espacio), '[]'::jsonb)
            from listas v)
    into v_cirugias, v_semana;
  return j || jsonb_build_object(
    'version', 2, 'cirugias', v_cirugias, 'semana', v_semana,
    'turnos', coalesce((select jsonb_agg(jsonb_build_object('fecha', t.fecha, 'salaId', t.sala_id, 'turno', t.turno)
                                         order by t.fecha, sa.orden, sa.nombre, t.sala_id, t.turno)
                          from app.tramos_de_la_unidad(p_unidad, lower(c.rango), upper(c.rango) - 1) t
                          join public.salas sa on sa.id = t.sala_id and sa.unidad_id = p_unidad
                         where t.asignacion in ('servicio', 'colegiada')), '[]'::jsonb));
end $$;
revoke all on function app.mesa_acta_contenido(uuid, uuid, text) from public, anon, authenticated, service_role;
