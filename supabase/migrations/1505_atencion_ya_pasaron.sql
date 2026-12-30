-- 1505 · Atención a pacientes: los turnos de hoy que ya se cerraron, para el jefe (docs/especificacion/atencion-a-pacientes.md §5).
-- La tele ya los enseña (1468). Van aparte de `turnos`: una pantalla abierta desde antes los contaría como en espera.
do $$
declare
  v text := pg_get_functiondef('app.atencion_del_dia()'::regprocedure);
  v_antes constant text := $x$    -- Sin contestar y sin turno de hoy:$x$;
begin
  if length(v) - length(replace(v, v_antes, '')) <> length(v_antes) then
    raise exception 'app.atencion_del_dia() ya no es la que se esperaba';
  end if;
  execute replace(v, v_antes, $x$    'pasaron', (select coalesce(jsonb_agg(jsonb_build_object(
                   'id', t.id, 'numero', t.numero, 'nombre', t.nombre, 'corto', app.nombre_para_la_tele(t.nombre), 'motivo', t.motivo,
                   'fuera_de_cupo', t.fuera_de_cupo, 'tomado_en', t.tomado_en, 'llamado_en', t.llamado_en, 'entro_en', t.entro_en,
                   'caso', (select app.atencion_caso_json(c) from public.atencion_casos c
                             where c.turno_id = t.id and c.servicio_id = t.servicio_id order by c.creado_en desc limit 1)) order by t.numero), '[]')
                 from public.turnos t join public.turnos_jornadas x on x.id = t.jornada_id and x.servicio_id = t.servicio_id
                where t.servicio_id = j.servicio_id and x.fecha = (v ->> 'hoy')::date and t.cerrado_en is not null),
$x$ || v_antes);
end $$;
