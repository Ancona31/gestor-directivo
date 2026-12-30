-- 1477 · Quirófano: primero se comprueba de quién es la cirugía y después se aparta.
--
--  · app.apartar_internamiento y app.programacion_formar reciben el servicio de quien guarda y solo apartan lo suyo, y su turno. Vacío, el de
--    cualquier servicio del hospital: solo quien modera la colegiada (apartar en lote y autorizar).
--  · app.mesa_alcance dice, sin apartar, si la sesión puede tocar una cirugía de la mesa, y de qué servicio es.
--  · Lo que no es suyo contesta siempre lo mismo que si no existiera.
--  · Al agregar personas a la colegiada, el id de la ficha lo pone la base; se repite por persona y unidad.
--
-- El orden de los candados no cambia (1424): el internamiento, el turno, la programación.
--
-- Varias unidades: la unidad y el servicio salen de la sesión de quien llama a cada función fn_*.

create function app.mesa_alcance(c jsonb, p_programacion uuid) returns uuid
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.programaciones_quirofano;
begin
  select * into p from public.programaciones_quirofano x where x.id = p_programacion and x.unidad_id = (c ->> 'unidad')::uuid;
  if p.id is null or not (coalesce((c ->> 'moderador')::boolean, false)
       or app.mesa_la_toca(c, p.servicio_hospital_id, case when p.cirugia_id is not null then p.servicio_id end, 'cirugia', p.cirugia_id)) then
    raise exception 'Cirugía no encontrada en la mesa' using errcode = 'P0002';
  end if;
  return p.servicio_id;
end $$;
revoke all on function app.mesa_alcance(jsonb, uuid) from public, anon, authenticated;

-- Cada función conserva su versión viva: solo cambian los renglones que apartan. Las dos primeras llevan un dato más.
do $$
declare
  x record;
  def text;
begin
  for x in select * from (values
    ('app.apartar_internamiento(uuid, text, uuid)',
     $a$apartar_internamiento(p_unidad uuid, p_tipo text, p_id uuid)$a$, $d$apartar_internamiento(p_unidad uuid, p_tipo text, p_id uuid, p_servicio uuid)$d$),
    ('app.programacion_formar(uuid, uuid, uuid, date)',
     $a$p_programacion uuid, p_sala uuid DEFAULT$a$, $d$p_programacion uuid, p_servicio uuid, p_sala uuid DEFAULT$d$)
  ) v (f, antes, despues) loop
    def := pg_get_functiondef(x.f::regprocedure);
    if strpos(def, x.antes) = 0 then
      raise exception '1477: % cambió: %', x.f, x.antes;
    end if;
    execute format('drop function %s', x.f::regprocedure);
    execute replace(def, x.antes, x.despues);
  end loop;
  revoke all on function app.apartar_internamiento(uuid, text, uuid, uuid), app.programacion_formar(uuid, uuid, uuid, uuid, date)
    from public, anon, authenticated;

  for x in select z.f, z.antes, z.despues, y.fn from (values
    ('apartar_internamiento', $a$app.servicios_del_hospital(p_unidad);$a$,
     $d$case when p_servicio is null then app.servicios_del_hospital(p_unidad) else array[p_servicio] end;$d$),
    ('programacion_formar', $a$'programacion', p_programacion);$a$, $d$'programacion', p_programacion, p_servicio);$d$),
    ('programacion_formar', $a$     where x.id = p_programacion and x.unidad_id = p_unidad;$a$,
     $d$     where x.id = p_programacion and x.unidad_id = p_unidad and (p_servicio is null or x.servicio_id = p_servicio);$d$),
    ('programacion_formar', $a$where x.id = p_programacion and x.unidad_id = p_unidad
$a$, $d$where x.id = p_programacion and x.unidad_id = p_unidad and (p_servicio is null or x.servicio_id = p_servicio)
$d$),
    -- ── Mi servicio ──
    ('ms_tomar', $a$'programacion', p_programacion);$a$, $d$'programacion', p_programacion, (c ->> 'servicio')::uuid);$d$),
    ('fn_ms_programar', $a$  r := app.mesa_ref_normal(v_unidad, p_ref_tipo, p_ref_id);$a$,
     $d$  if not exists (select from public.cirugias x where p_ref_tipo = 'cirugia' and x.id = p_ref_id and x.unidad_id = v_unidad and x.servicio_id = v_servicio)
     and not exists (select from public.estancias x where p_ref_tipo = 'estancia' and x.id = p_ref_id and x.unidad_id = v_unidad and x.servicio_id = v_servicio) then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  r := app.mesa_ref_normal(v_unidad, p_ref_tipo, p_ref_id);$d$),
    ('fn_ms_programar', $a$app.apartar_internamiento(v_unidad, r ->> 'tipo', (r ->> 'id')::uuid)$a$,
     $d$app.apartar_internamiento(v_unidad, r ->> 'tipo', (r ->> 'id')::uuid, v_servicio)$d$),
    ('fn_ms_programar', $a$app.programacion_formar(v_unidad, viva.id, p_sala$a$, $d$app.programacion_formar(v_unidad, viva.id, v_servicio, p_sala$d$),
    ('fn_ms_reprogramar', $a$'cirugia', p_cirugia);$a$, $d$'cirugia', p_cirugia, v_servicio);$d$),
    ('fn_ms_reprogramar', $a$app.programacion_formar(v_unidad, viva.id, p_sala$a$, $d$app.programacion_formar(v_unidad, viva.id, v_servicio, p_sala$d$),
    ('fn_ms_ordenar_turno', $a$'programacion', v_arrastrada);$a$, $d$'programacion', v_arrastrada, v_servicio);$d$),
    ('fn_ms_mover', $a$app.programacion_formar(v_unidad, p_programacion, $a$,
     $d$app.programacion_formar(v_unidad, p_programacion, (c ->> 'servicio')::uuid, $d$),
    ('fn_ms_duracion', $a$app.programacion_formar(v_unidad, p_programacion)$a$, $d$app.programacion_formar(v_unidad, p_programacion, (c ->> 'servicio')::uuid)$d$),
    ('fn_ms_desprogramar', $a$app.programacion_formar(v_unidad, p_programacion)$a$, $d$app.programacion_formar(v_unidad, p_programacion, (c ->> 'servicio')::uuid)$d$),
    ('fn_reprogramar', $a$'cirugia', p_cirugia);$a$, $d$'cirugia', p_cirugia, v_servicio);$d$),
    ('cirugia_para_cerrar', $a$'cirugia', p_cirugia);$a$, $d$'cirugia', p_cirugia, p_servicio);$d$),
    -- De Material: el mismo renglón de la 1424, con el servicio que ya tiene.
    ('fn_pedir_material', $a$'cirugia', p_cirugia);  -- 1424$a$, $d$'cirugia', p_cirugia, v_servicio);  -- 1424$d$),
    -- ── La mesa ──
    ('mesa_tomar', $a$'programacion', p_programacion);$a$, $d$'programacion', p_programacion, app.mesa_alcance(c, p_programacion));$d$),
    ('mesa_tomar', $a$'Solo tocas las cirugías de tu servicio' using errcode = '42501'$a$, $d$'Cirugía no encontrada en la mesa' using errcode = 'P0002'$d$),
    ('fn_mesa_mover', $a$app.programacion_formar(v_unidad, p_programacion, $a$,
     $d$app.programacion_formar(v_unidad, p_programacion, app.mesa_alcance(c, p_programacion), $d$),
    ('fn_mesa_duracion', $a$app.programacion_formar(v_unidad, p_programacion)$a$, $d$app.programacion_formar(v_unidad, p_programacion, app.mesa_alcance(c, p_programacion))$d$),
    ('fn_mesa_liberar', $a$app.programacion_formar(v_unidad, p_programacion)$a$, $d$app.programacion_formar(v_unidad, p_programacion, app.mesa_alcance(c, p_programacion))$d$),
    ('mesa_apartar_interno', $a$  if v_sh is null then$a$, $d$  if v_sh is null and pr ->> 'servicio_id' = c ->> 'argus' then$d$),
    ('mesa_apartar_interno', $a$  -- Con lo visto (app.lugar_visto;$a$,
     $d$  if v_sh is null then
    raise exception 'Ese servicio no está en el quirófano del hospital' using errcode = 'P0001';
  end if;
  -- Con lo visto (app.lugar_visto;$d$),
    ('mesa_apartar_interno', $a$app.apartar_internamiento(v_unidad, r ->> 'tipo', (r ->> 'id')::uuid)$a$,
     $d$app.apartar_internamiento(v_unidad, r ->> 'tipo', (r ->> 'id')::uuid, (pr ->> 'servicio_id')::uuid)$d$),
    ('mesa_apartar_interno', $a$app.programacion_formar(v_unidad, viva.id, p_sala$a$, $d$app.programacion_formar(v_unidad, viva.id, viva.servicio_id, p_sala$d$),
    ('fn_mesa_responder_peticion', $a$  select * into k from public.mesa_peticiones x where x.id = p_peticion and x.unidad_id = v_unidad for update;$a$,
     $d$  if not exists (select from public.mesa_peticiones x join public.programaciones_quirofano y on y.id = x.programacion_id and y.unidad_id = x.unidad_id
                  where x.id = p_peticion and x.unidad_id = v_unidad
                    and app.mesa_la_toca(c, y.servicio_hospital_id, case when y.cirugia_id is not null then y.servicio_id end, 'cirugia', y.cirugia_id)) then
    raise exception 'Esa petición no existe' using errcode = 'P0002';
  end if;
  select * into k from public.mesa_peticiones x where x.id = p_peticion and x.unidad_id = v_unidad for update;$d$),
    ('fn_mesa_responder_propuesta', $a$  select * into p from public.programaciones_quirofano x$a$,
     $d$  if not exists (select from public.programaciones_quirofano y where y.id = p_programacion and y.unidad_id = v_unidad and y.liberada_en is null
                    and app.mesa_la_toca(c, y.servicio_hospital_id, case when y.cirugia_id is not null then y.servicio_id end, 'cirugia', y.cirugia_id)) then
    raise exception 'Cirugía no encontrada en la mesa' using errcode = 'P0002';
  end if;
  select * into p from public.programaciones_quirofano x$d$),
    -- Quien modera aparta lo de cualquier servicio del hospital.
    ('fn_mesa_apartar_lote', $a$app.apartar_internamiento(v_unidad, z.ref ->> 'tipo', (z.ref ->> 'id')::uuid)$a$,
     $d$app.apartar_internamiento(v_unidad, z.ref ->> 'tipo', (z.ref ->> 'id')::uuid, null)$d$),
    ('fn_mesa_autorizar', $a$x.servicio_id = any (app.servicios_del_hospital(v_unidad))));$a$,
     $d$x.servicio_id = any (app.servicios_del_hospital(v_unidad))), null);$d$),
    -- ── Personas de la colegiada ──
    ('fn_agregar_personas_colegiada', $a$select r.referencia, ctx.unidad$a$, $d$select gen_random_uuid(), ctx.unidad$d$),
    ('fn_agregar_personas_colegiada', $a$on conflict (id) do nothing$a$, $d$on conflict (unidad_id, personal_id) do nothing$d$)
  ) z (f, antes, despues)
    cross join lateral (select p.oid::regprocedure as fn from pg_proc p where p.pronamespace = 'app'::regnamespace and p.proname = z.f) y loop
    def := pg_get_functiondef(x.fn);
    if (length(def) - length(replace(def, x.antes, ''))) / length(x.antes) <> 1 then
      raise exception '1477: % cambió: %', x.f, x.antes;
    end if;
    execute replace(def, x.antes, x.despues);
  end loop;
end $$;
