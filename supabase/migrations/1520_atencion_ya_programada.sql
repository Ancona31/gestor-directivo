-- 1520 · «Mi paciente está en piso» dice que la cirugía ya está programada (Ángel, 30-dic: «no decía que estaba programado»;
-- docs/especificacion/atencion-a-pacientes.md §3.3).
--
--  · Estado nuevo, `en_programacion`: ya se programó, pero su lugar no está confirmado (apartado, por autorizar o todavía sin lugar).
--    No trae el día. `paso_el`: el día que tenía, si ya pasó y Quirófano no la ha cerrado ni movido.
--  · La urgencia programada de esta estancia se dice igual, solo en piso.
--  · Ya programada, la valoración de otra especialidad que siga abierta se sigue diciendo.
--  · app.especialidad_de: lo que se cuenta como antecedente («cirugía cardiaca hace 2 años») no es a quién se le pide.

-- La misma función con unos cambios; cada texto debe estar una sola vez.
create function pg_temp.cambiar_1520(f regprocedure, variadic pares text[]) returns text language plpgsql as $$
declare v text := pg_get_functiondef(f);
begin
  for i in 1 .. array_length(pares, 1) by 2 loop
    if length(v) - length(replace(v, pares[i], '')) <> length(pares[i]) then
      raise exception '1520: % ya no es la que se esperaba: %', f, pares[i];
    end if;
    v := replace(v, pares[i], pares[i + 1]);
  end loop;
  return v;
end $$;

do $$
declare v text;
begin
  execute pg_temp.cambiar_1520('app.especialidades_conocidas()', E'    (\'Radioterapia\', \'{}\'),\n', '');
  execute pg_temp.cambiar_1520('app.especialidad_de(uuid, text)',
    $a$and not starts_with(t.x, f.forma || ' previ')$a$,
    $b$and t.x !~ ('^' || f.forma || ' (en )?(previ|hace |anterior|recient|antigu|curso|prolongad|deficient|[12][0-9]{3}( |$))')$b$);

  v := pg_temp.cambiar_1520('app.atencion_cirugia_de(public.atencion_personas, uuid)',
    'p_cirugia uuid DEFAULT NULL::uuid)', 'p_cirugia uuid DEFAULT NULL::uuid, p_urgencia_de uuid DEFAULT NULL::uuid)',
    $a$and x.origen <> 'urgencia' and$a$, $b$and (x.origen <> 'urgencia' or (x.estado = 'programada' and x.estancia_id = p_urgencia_de)) and$b$,
    $a$from jsonb_array_elements(app.protocolo_juicio(e, app.semaforo_prequirurgico(e)) -> 'motivos') m loop$a$,
    $b$from jsonb_array_elements(app.atencion_motivos(e, app.protocolo_juicio(e, app.semaforo_prequirurgico(e)) -> 'motivos', c.estado = 'programada')) m loop$b$,
    $a$'programacion_id', case when v_puesta then g.id end,$a$, $b$'programacion_id', case when v_puesta then g.id end, 'cirugia_id', c.id,$b$);
  drop function app.atencion_cirugia_de(public.atencion_personas, uuid);
  execute v;

  execute pg_temp.cambiar_1520('app.atencion_en_piso(public.atencion_personas)',
    $a$and c.origen <> 'urgencia'$a$, $b$and (c.origen <> 'urgencia' or c.estado = 'programada')$b$,
    $a$    -- La misma que «Mi fecha de cirugía».
    x := app.atencion_cirugia_de(p);
$a$, $b$    -- La misma que «Mi fecha de cirugía»; aquí, también la urgencia.
    x := app.atencion_cirugia_de(p, null, e.id);
    v_programada := x ->> 'cirugia_id' is not null and x ->> 'id' is null;
    if v_programada and x ->> 'estado' = 'espera' then
      x := x || '{"estado": "en_programacion"}';
    end if;
$b$,
    $a$  v_cirugia uuid;
$a$, $b$  v_cirugia uuid;
  v_programada boolean;
$b$,
    $a$  v_juicio := app.protocolo_juicio(e, v_semaforo);
$a$, $b$  v_juicio := app.protocolo_juicio(e, v_semaforo);
  v_juicio := jsonb_set(v_juicio, '{motivos}', app.atencion_motivos(e, v_juicio -> 'motivos', v_programada));
$b$,
    $a$coalesce((select g.cirugia_id from public.programaciones_quirofano g where g.id = (x ->> 'programacion_id')::uuid and g.servicio_id = e.servicio_id), (x ->> 'id')::uuid)$a$,
    $b$(x ->> 'cirugia_id')::uuid$b$,
    $a$case when g.id = (x ->> 'programacion_id')::uuid then$a$, $b$case when g.liberada_en is null then$b$,
    $a$    'estado', x -> 'estado',
$a$, $b$    'estado', x -> 'estado', 'paso_el', case when x ->> 'estado' = 'pasada' then x -> 'fecha' end,
$b$,
    $a$      (select max(greatest(u.registrada_en, u.resuelta_en, u.anulada_en)) from public.cirugia_suspensiones u$a$,
    $b$      -- Todavía sin lugar: desde cuándo se programó.
      case when x ->> 'estado' = 'en_programacion' then greatest(
        (select z.creado_en from public.cirugia_preparacion z where z.cirugia_id = v_cirugia and z.servicio_id = e.servicio_id),
        (select z.solicitada_en from public.cirugia_urgencias z where z.cirugia_id = v_cirugia and z.servicio_id = e.servicio_id)) end,
      (select max(greatest(u.registrada_en, u.resuelta_en, u.anulada_en)) from public.cirugia_suspensiones u$b$);
  -- Lo que se le había dicho antes de esta entrega no traía el día que pasó: no cuenta como cambio.
  execute pg_temp.cambiar_1520('app.atencion_decir_piso(public.atencion_personas)', '{"valoraciones": [], "listo": false}', '{"valoraciones": [], "listo": false, "paso_el": null}');
end $$;

-- Piso deja de contar la valoración de otra especialidad al programar, porque ya no estorba. A la familia se le sigue diciendo.
create function app.atencion_motivos(e public.estancias, p_motivos jsonb, p_programada boolean) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select case when p_programada then (select coalesce(jsonb_agg(m order by o), '[]') from jsonb_array_elements(p_motivos) with ordinality x (m, o)
                                       where m ->> 'clave' <> 'falta_valoracion') || app.valoraciones_que_faltan(e)
              else p_motivos end
$$;
comment on function app.atencion_motivos(public.estancias, jsonb, boolean) is
  'Lo que falta según Piso y, ya programada la cirugía, también las valoraciones de otra especialidad que sigan abiertas (1520).';
comment on function app.atencion_cirugia_de(public.atencion_personas, uuid, uuid) is
  'En qué va su cirugía. Con una cirugía, la de ese paciente. Con una estancia al final, cuenta también su urgencia ya programada (1456, 1520).';
revoke all on function app.atencion_motivos(public.estancias, jsonb, boolean), app.atencion_cirugia_de(public.atencion_personas, uuid, uuid)
  from public, anon, authenticated, service_role;

drop function pg_temp.cambiar_1520(regprocedure, text[]);
