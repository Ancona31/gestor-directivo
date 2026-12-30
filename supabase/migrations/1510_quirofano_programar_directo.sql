-- 1510 · «Programar sin protocolo quirúrgico» llega a la cola de «Mi servicio» (pedido 2026-12-30-143; docs/especificacion/
-- quirofano-servicio.md). En Piso, el jefe o un médico de base lo deja anotado en la ficha (1509, app.programar_directo_vigente);
-- aquí se acepta y se dice, también para quien ya se operó y sigue «En evolución».
--
--  · app.juicio_para_programar(estancia): el juicio de Piso, y con ese permiso vigente «directo» y listo. Una detención (piel,
--    infección u otra) sigue deteniendo, y quien se puso grave después se pide como urgencia.
--  · En la cola sale «Sin protocolo completo», con quién lo dejó y qué faltaba, sin motivo. No se vuelve a confirmar.
--  · Sin material elegido se programa y se avisa: se elige después en su ficha. Si nadie ha contestado si esta cirugía lleva material,
--    la cola y el aviso dicen «Falta decir si lleva material». Lo de la que ya se hizo no cuenta ni se toca: con el permiso, el material
--    que se elige en su renglón es el de la que sigue (app.material_va_a_otra).
--  · «cirugiasPrevias»: cuántas se le han hecho en este internamiento, para que se lea «Segunda cirugía» en su renglón.
--  · La suspendida con ese permiso se puede reprogramar, y trae su paciente para encontrarla al llegar desde Piso.
--  · La colegiada no cambia: ahí se sigue exigiendo el protocolo completo.
--
-- Varias unidades: todo parte de la estancia que ya se buscó con el servicio de la sesión.

create function app.juicio_para_programar(e public.estancias) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  j jsonb := app.protocolo_juicio(e, app.semaforo_prequirurgico(e));
  d jsonb := app.programar_directo_vigente(e);
  v_detenido jsonb;
begin
  if d is null then
    return j || jsonb_build_object('listo', e.estado = 'listo_para_programar' and coalesce((j ->> 'listo')::boolean, false));
  end if;
  v_detenido := (select coalesce(jsonb_agg(m order by o), '[]'::jsonb)
                   from jsonb_array_elements(coalesce(j -> 'motivos', '[]')) with ordinality x (m, o) where m ->> 'clave' = 'detencion');
  if e.grave then
    v_detenido := '[{"clave": "detencion", "texto": "Está grave: su cirugía se pide como urgencia"}]'::jsonb || v_detenido;
  end if;
  return (j - 'sin_protocolo_completo' - 'labs_alterados')
         || jsonb_build_object('listo', jsonb_array_length(v_detenido) = 0, 'motivos', v_detenido,
                               'directo', jsonb_build_object('quien', d -> 'quien', 'cuando', d -> 'cuando',
                                                             'falta', coalesce(d -> 'falta', '[]'::jsonb)));
end $$;
comment on function app.juicio_para_programar(public.estancias) is
  'Si ese paciente se puede programar: listo en Piso, o con «Programar sin protocolo quirúrgico» vigente («directo», 1510).';

create function app.cirugias_previas(e public.estancias) returns integer
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select count(*)::integer from public.cirugias c
   where c.estancia_id = e.id and c.servicio_id = e.servicio_id and c.unidad_id = e.unidad_id and c.estado = 'realizada'
$$;
comment on function app.cirugias_previas(public.estancias) is 'Cuántas cirugías se le han hecho en ese internamiento (1510).';

revoke all on function app.juicio_para_programar(public.estancias), app.cirugias_previas(public.estancias)
  from public, anon, authenticated, service_role;

do $$
declare
  f record;
  d text;
  n text;
begin
  for f in select * from (values
    -- Programar.
    ('app.programar_paciente', $a$    j := app.protocolo_juicio(e, app.semaforo_prequirurgico(e));
    if e.estado <> 'listo_para_programar' or not coalesce((j ->> 'listo')::boolean, false) then$a$,
     $b$    j := app.juicio_para_programar(e);  -- 1510
    if not (j ->> 'listo')::boolean then$b$),
    ('app.programar_paciente', $a$    if (v_mat ->> 'requiere')::boolean and not (v_mat ->> 'solicitado')::boolean then$a$,
     $b$    if (v_mat ->> 'requiere')::boolean and not (v_mat ->> 'solicitado')::boolean and not j ? 'directo' then  -- 1510: se avisa$b$),
    -- Piso en la cola.
    ('app.cola_piso', $a$              and x.requiere_protocolo and x.estado in ('recien_ingresado', 'listo_para_programar')$a$,
     $b$              and (x.requiere_protocolo and x.estado in ('recien_ingresado', 'listo_para_programar')
                   or app.programar_directo_vigente(x) is not null)  -- 1510$b$),
    ('app.cola_piso', $a$    j := app.protocolo_juicio(e, app.semaforo_prequirurgico(e));$a$, $b$    j := app.juicio_para_programar(e);$b$),
    ('app.cola_piso', $a$    if e.estado = 'listo_para_programar' and coalesce((j ->> 'listo')::boolean, false) then$a$,
     $b$    if (j ->> 'listo')::boolean then$b$),
    ('app.cola_piso', $a$      if (m ->> 'requiere')::boolean and not (m ->> 'solicitado')::boolean then$a$,
     $b$      if (m ->> 'requiere')::boolean and not (m ->> 'solicitado')::boolean and not j ? 'directo' then$b$),
    ('app.cola_piso', $a$                         'falta', coalesce((select jsonb_agg(x ->> 'texto') from jsonb_array_elements(v_sin -> 'faltan') x), '[]'))
                       end,$a$,
     $b$                         'falta', coalesce((select jsonb_agg(x ->> 'texto') from jsonb_array_elements(v_sin -> 'faltan') x), '[]'))
                       else (j -> 'directo') || '{"motivo": null}' end,
      'cirugias_previas', app.cirugias_previas(e),$b$),
    ('app.ms_cola', $a$                           then jsonb_build_object('motivo', x -> 'sin_protocolo' ->> 'motivo',$a$,
     $b$                           then jsonb_build_object('motivo', x -> 'sin_protocolo' ->> 'motivo', 'quien', x -> 'sin_protocolo' ->> 'quien',$b$),
    ('app.ms_cola', $a$      'subidaEn', app.ms_subida('estancia', e.id), 'urgente', false,$a$,
     $b$      'subidaEn', case when x -> 'sin_protocolo' -> 'motivo' = 'null' then x -> 'sin_protocolo' -> 'cuando'  -- 1510
                       else to_jsonb(app.ms_subida('estancia', e.id)) end,
      'cirugiasPrevias', x -> 'cirugias_previas', 'urgente', false,$b$),
    ('app.ms_cola', $a$      'material', app.ms_material((m ->> 'requiere')::boolean, (m ->> 'solicitado')::boolean, m ->> 'estado'),$a$,
     $b$      'material', case when x -> 'sin_protocolo' -> 'motivo' = 'null' and not (m ->> 'requiere')::boolean and not (m ->> 'contestado')::boolean
                       then 'sin_contestar'  -- 1510
                       else app.ms_material((m ->> 'requiere')::boolean, (m ->> 'solicitado')::boolean, m ->> 'estado') end,$b$),
    -- El material de quien ya se operó es el de la que sigue, como al iniciar otro protocolo.
    ('app.material_va_a_otra', $a$                    and p.tipo = 'material_osteosintesis' and p.estado = 'abierto')$a$,
     $b$                    and p.tipo = 'material_osteosintesis' and p.estado = 'abierto')
      or app.programar_directo_vigente(e) is not null  -- 1510$b$),
    -- Contestar lo mismo que para la que ya se hizo también queda guardado: es otra cirugía.
    ('app.fn_contestar_material', $a$  if e.requiere_material is distinct from p_requiere then
    update$a$, $b$  if e.requiere_material is distinct from p_requiere or e.requiere_material_en <= app.material_desde(e) then  -- 1510
    update$b$),
    -- Suspendidas.
    ('app.suspendidas_de', $a$    e := null;$a$, $b$    e := null;
    j := null;$b$),
    ('app.suspendidas_de', $a$        j := app.protocolo_juicio(e, app.semaforo_prequirurgico(e));
        if e.estado <> 'listo_para_programar' or not coalesce((j ->> 'listo')::boolean, false) then$a$,
     $b$        j := app.juicio_para_programar(e);  -- 1510
        if not (j ->> 'listo')::boolean then$b$),
    ('app.suspendidas_de', $a$      'estancia_id', r.estancia_id,$a$, $b$      'estancia_id', r.estancia_id, 'directo', j -> 'directo',$b$),
    ('app.ms_cola', $a$      'sinProtocolo', null, 'labsAlterados', false,
      'material', case when$a$,
     $b$      'sinProtocolo', case when jsonb_typeof(x -> 'directo') = 'object'
                           then jsonb_build_object('motivo', null, 'quien', x -> 'directo' -> 'quien', 'falta', x -> 'directo' -> 'falta') end,
      'estanciaId', x -> 'estancia_id', 'labsAlterados', false,
      'material', case when$b$),
    -- Lo que falta, con las palabras de Piso.
    ('app.mesa_protocolo', $a$  v_estado text;
begin$a$, $b$  v_estado text;
  d_directo jsonb;
begin$b$),
    ('app.mesa_protocolo', $a$      if not v_vpo then
        v_falta := v_falta || coalesce(array(select y ->> 'texto' from jsonb_array_elements(coalesce(j -> 'motivos', '[]')) y),$a$,
     $b$      if not v_vpo then
        d_directo := app.juicio_para_programar(e) -> 'directo';  -- 1510
        if d_directo is not null then
          v_falta := array(select jsonb_array_elements_text(d_directo -> 'falta')) || 'Marcado «Sin protocolo completo» en Piso'::text;
          j := '{}';
        end if;
        v_falta := v_falta || coalesce(array(select y ->> 'texto' from jsonb_array_elements(coalesce(j -> 'motivos', '[]')) y),$b$),
    -- El aviso al programar sin material.
    ('app.fn_ms_programar', $a$                             'El material (' || m.nombre || ') aún no está confirmado.'))$a$,
     $b$                             'El material (' || m.nombre || ') aún no está confirmado.'))
                      when m.id is null and exists (select from public.cirugias x where x.id = p.cirugia_id and x.servicio_id = v_servicio
                                                                                    and x.requiere_material)  -- 1510
                      then '[{"clave": "falta_material", "texto": "Falta elegir el material."}]'::jsonb
                      when m.id is null and exists (select from public.cirugias x join public.estancias e on e.id = x.estancia_id and e.servicio_id = x.servicio_id
                                                     where x.id = p.cirugia_id and x.servicio_id = v_servicio
                                                       and app.programar_directo_vigente(e) is not null
                                                       and not (app.material_de_estancia(e) ->> 'contestado')::boolean)
                      then '[{"clave": "falta_material", "texto": "Falta decir si lleva material."}]'::jsonb$b$)
  ) x (funcion, antes, despues) loop
    select pg_get_functiondef(f.funcion::regproc) into d;
    n := replace(d, f.antes, f.despues);
    if n = d then raise exception '1510: % cambió: %', f.funcion, f.antes; end if;
    execute n;
  end loop;
end $$;
