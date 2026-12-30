-- 1508 · «Mi paciente está en piso»: la valoración de otro servicio que sigue abierta, y «Listo, en espera de que le asignen fecha»
-- (pedido 142; docs/especificacion/atencion-a-pacientes.md §3.3). Va encima de la 1507, que es la que la hace detener.
--
--  · app.atencion_grupo_de: grupo nuevo, `int`. Va en `faltan`, aquí, en «Mi fecha de cirugía» y en lo que lee el jefe.
--  · app.atencion_valoraciones(estancia, motivos): de qué servicios, con su nombre del catálogo. Lo que no está en el catálogo es texto
--    libre y sale como nulo, una sola vez: la página dice «otro servicio». Nunca el motivo ni el resultado.
--  · app.atencion_en_piso agrega `valoraciones` y `listo`. `listo`: Piso lo da por listo, no falta nada y espera fecha. Si algo lo
--    detiene y no se puede decir, falso, y queda solo el renglón de informes.
--
-- Varias unidades: el pendiente y el catálogo se buscan con el servicio de la estancia.

create or replace function app.atencion_grupo_de(p_clave text) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case when p_clave in ('falta_hb', 'falta_tp', 'falta_plaquetas', 'falta_glucosa', 'falta_tsh', 'labs_vencidos',
                               'labs_prequirurgicos', 'labs_tomados', 'actualizar_labs', 'tomar_tsh') then 'lab'
              when p_clave in ('falta_rx_lesion', 'falta_rx_torax', 'rx_lesion', 'rx_torax') then 'rx'
              when p_clave in ('falta_vpo', 'falta_vpa', 'falta_ecg', 'vpo', 'vpa', 'ecg') then 'val'
              -- La clave del motivo y el tipo del pendiente.
              when p_clave in ('falta_valoracion', 'interconsulta') then 'int' end
$$;

create function app.atencion_valoraciones(e public.estancias, p_motivos jsonb) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(x.nombre order by x.nombre nulls last), '[]')
    from (select distinct s.nombre
            from jsonb_array_elements(p_motivos) m
            left join public.pendientes q on q.id = (m ->> 'pendiente_id')::uuid and q.servicio_id = e.servicio_id and q.estancia_id = e.id
            left join public.cat_servicios_interconsulta s on s.servicio_id = e.servicio_id
                 -- Las especialidades que no se nombran (salen como «otro servicio»), como están en el catálogo. Hoy ninguna.
                 and s.nombre <> all ('{}'::text[])
                 and app.normalizar_busqueda(s.nombre) = app.normalizar_busqueda(trim(coalesce(nullif(trim(q.datos ->> 'servicio'), ''), q.descripcion)))
           where m ->> 'clave' = 'falta_valoracion') x
$$;
comment on function app.atencion_valoraciones(public.estancias, jsonb) is
  'De qué servicios falta valoración, como se le dice a la familia: el nombre del catálogo, o nulo si no está en él (1508).';
revoke all on function app.atencion_valoraciones(public.estancias, jsonb) from public, anon, authenticated, service_role;

do $$
declare
  v text;
  r record;
begin
  for r in select * from (values
    -- Lo que lee el jefe, y «Mi fecha».
    ('app.atencion_cirugia_de(public.atencion_personas, uuid)', $x$when k in ('falta_vpo', 'falta_vpa', 'falta_ecg') then 'val' end;$x$,
     $x$when k in ('falta_vpo', 'falta_vpa', 'falta_ecg') then 'val'
                                   when k = 'falta_valoracion' then 'int' end;$x$),
    ('app.atencion_cirugia_de(public.atencion_personas, uuid)', $x$unnest(array['lab', 'rx', 'val', 'mat'])$x$, $x$unnest(array['lab', 'rx', 'val', 'int', 'mat'])$x$),
    ('app.atencion_en_piso(public.atencion_personas)', $x$  v_semaforo jsonb;$x$, $x$  v_semaforo jsonb;
  v_juicio jsonb;
  v_listo boolean;$x$),
    ('app.atencion_en_piso(public.atencion_personas)', $x$  select coalesce(array_agg(distinct g.grupo), '{}') into v_faltan
    from jsonb_array_elements(app.protocolo_juicio(e, v_semaforo) -> 'motivos') m,$x$, $x$  v_juicio := app.protocolo_juicio(e, v_semaforo);
  select coalesce(array_agg(distinct g.grupo), '{}') into v_faltan
    from jsonb_array_elements(v_juicio -> 'motivos') m,$x$),
    ('app.atencion_en_piso(public.atencion_personas)', $x$  v_grupos := array(select k from unnest(array['lab', 'rx', 'val', 'mat']) k$x$,
     $x$  v_listo := x ->> 'estado' = 'espera' and e.estado = 'listo_para_programar' and (v_juicio ->> 'listo')::boolean and v_faltan = '{}';
  v_grupos := array(select k from unnest(array['lab', 'rx', 'val', 'int', 'mat']) k$x$),
    -- Las de seguimiento no salen: tampoco mueven la hora.
    ('app.atencion_en_piso(public.atencion_personas)', $x$and app.atencion_grupo_de(q.tipo::text) = any (v_grupos))$x$,
     $x$and app.atencion_grupo_de(q.tipo::text) = any (v_grupos)
          and not (q.tipo = 'interconsulta' and q.datos ? 'serie')),
      -- Vuelve a estar listo al terminar lo que lo detenía.
      case when v_listo then (select max(w.terminada_en) from public.programar_detenciones w where w.estancia_id = e.id and w.servicio_id = e.servicio_id) end$x$),
    ('app.atencion_en_piso(public.atencion_personas)', $x$    'faltan', to_jsonb(array(select k from unnest(array['lab', 'rx', 'val', 'mat']) k where k = any (v_faltan))),$x$,
     $x$    'faltan', to_jsonb(array(select k from unnest(array['lab', 'rx', 'val', 'int', 'mat']) k where k = any (v_faltan))),
    'valoraciones', app.atencion_valoraciones(e, v_juicio -> 'motivos'),
    'listo', v_listo,$x$),
    -- Lo que se le dijo antes de esta entrega no traía estas dos: sin esto «Actualizado…» se movería una vez al publicar.
    ('app.atencion_decir_piso(public.atencion_personas)', $x$(select a.dicho || jsonb_build_object($x$,
     $x$(select '{"valoraciones": [], "listo": false}' || a.dicho || jsonb_build_object($x$)) t(firma, antes, ahora)
  loop
    v := pg_get_functiondef(r.firma::regprocedure);
    if length(v) - length(replace(v, r.antes, '')) <> length(r.antes) then
      raise exception '1508: % ya no es la que se esperaba: %', r.firma, r.antes;
    end if;
    execute replace(v, r.antes, r.ahora);
  end loop;
end $$;
