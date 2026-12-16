-- 0978 · Antibiótico e indicaciones prequirúrgicas van dentro de «Preparar para quirófano» (Ángel:
-- «deja antibiótico e indicaciones dentro de preparar para quirófano»).
--
-- Desde 0974 la cirugía de hoy o mañana creaba sola: Indicar ayuno · Indicaciones prequirúrgicas ·
-- Antibiótico profiláctico · Preparar para quirófano · Cruzar paquetes · Suspender <anticoagulante>.
-- Ahora dejan de nacer «Indicaciones prequirúrgicas» y «Antibiótico profiláctico»; «Preparar para
-- quirófano» lo dice en su texto («Preparar para quirófano · indicaciones y antibiótico · cirugía
-- del …»). Los que estén abiertos se retiran por sistema («Retirado: …», sin delete), como 0974.
--
-- Nada más cambia: app.preparacion_asegurar recorre app.preparacion_tareas, así que no vuelve a
-- crearlos (ni los retirados aquí); app.hoy_en_el_piso solo trae las tareas con pendiente abierto o
-- hecho; app.fn_marcar_preparacion responde «no aplica» si alguien insiste. El enum
-- public.tarea_preparacion se queda igual (lo usan pendientes ya cerrados).
-- Varias unidades: sin tablas nuevas; las funciones siguen recibiendo la cirugía y toman servicio y
-- unidad de su fila (0974).

create or replace function app.preparacion_tareas(e public.estancias) returns public.tarea_preparacion[]
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select array['ayuno']::public.tarea_preparacion[]
         || case when e.anticoagulante then array['suspender_anticoagulante']::public.tarea_preparacion[]
                 else array[]::public.tarea_preparacion[] end
         || array['preparar_quirofano', 'cruzar_paquetes']::public.tarea_preparacion[]
$$;
revoke all on function app.preparacion_tareas(public.estancias) from public, anon, authenticated, service_role;

create or replace function app.preparacion_texto(t public.tarea_preparacion, e public.estancias, p_fecha date) returns text
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select left(case t
                when 'ayuno' then 'Indicar ayuno'
                when 'indicaciones' then 'Indicaciones prequirúrgicas'
                when 'suspender_anticoagulante'
                  then 'Suspender ' || coalesce(nullif(trim(e.anticoagulante_detalle), ''), 'anticoagulante')
                when 'antibiotico' then 'Antibiótico profiláctico'
                when 'preparar_quirofano' then 'Preparar para quirófano · indicaciones y antibiótico'
                when 'cruzar_paquetes' then 'Cruzar paquetes'
              end
              || ' · cirugía del '
              || (array['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'])[extract(isodow from p_fecha)::integer]
              || ' ' || extract(day from p_fecha)::integer, 300)
$$;
revoke all on function app.preparacion_texto(public.tarea_preparacion, public.estancias, date)
  from public, anon, authenticated, service_role;

-- Los abiertos de las dos tareas que salen: retirados por sistema (todas las unidades).
update public.pendientes x
   set estado = 'cancelado', cerrado_en = now(), cerrado_por = null,
       cierre_decision = 'no_aplica',
       cierre_nota = 'Retirado: va dentro de «Preparar para quirófano»'
 where x.estado = 'abierto'
   and x.datos #>> '{preparacion,tarea}' in ('indicaciones', 'antibiotico');

-- Los «Preparar para quirófano» abiertos dicen ya qué incluyen.
update public.pendientes x
   set descripcion = left(replace(x.descripcion, 'Preparar para quirófano · cirugía del ',
                                  'Preparar para quirófano · indicaciones y antibiótico · cirugía del '), 300)
 where x.estado = 'abierto'
   and x.datos #>> '{preparacion,tarea}' = 'preparar_quirofano'
   and x.descripcion like 'Preparar para quirófano · cirugía del %';
