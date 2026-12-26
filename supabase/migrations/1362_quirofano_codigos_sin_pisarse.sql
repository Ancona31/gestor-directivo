-- 1362 · Quirófano: código, donadores, anestesiólogo y procedencia sin pisarse (fase 1 de guardados, pieza 2;
-- docs/propuestas/fase-1-guardados.md). Parte de las versiones vigentes; parámetros nuevos, opcionales y al final.
--
--  · Código de la operación y del diagnóstico: ya ganaba el primero, pero al segundo se le decía «guardado». Ahora se le
--    dice qué quedó, quién y cuándo. Poner el suyo encima es corregirlo: en la mesa, solo el servicio de la cirugía.
--  · Donadores, anestesiólogo y procedencia: quedaba el último sin aviso. Ahora choca solo el mismo dato.
--  · p_visto: {dato: lo que se vio al abrir}, solo de lo que se toca. p_clave: repetir contesta lo mismo.
--  · Sin p_visto o con el interruptor apagado, todo se guarda como antes.
--
-- Varias unidades: unidad, servicio y persona salen de la sesión, y el renglón se busca en esa unidad antes de comparar.

-- Un código como se compara y se enseña: con su complemento; sin código, no hay nada que pisar.
create function app.codigo_visto(p_codigo text, p_texto text) returns jsonb
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case when p_codigo is not null then jsonb_build_object('codigo', p_codigo, 'texto', p_texto) end
$$;
revoke all on function app.codigo_visto(text, text) from public, anon, authenticated, service_role;

drop function app.fn_completar_codigo(uuid, text, text, text, text);
create function app.fn_completar_codigo(
  p_cirugia uuid, p_procedimiento_cie9 text default null, p_procedimiento_texto text default null,
  p_diagnostico_cie10 text default null, p_diagnostico_texto text default null,
  p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_quirofano();
  c public.cirugias;
  v_op jsonb;
  v_dx jsonb;
  v_protegido boolean;
  v_repetido jsonb;
begin
  perform app.quirofano_exigir_programar(v_unidad);
  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object' or p_visto - '{operacion,diagnostico}'::text[] <> '{}') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'completar_codigo', jsonb_build_array(p_cirugia, p_procedimiento_cie9,
    p_procedimiento_texto, p_diagnostico_cie10, p_diagnostico_texto));
  if v_repetido is not null then
    return v_repetido;
  end if;
  v_protegido := p_visto is not null and app.guardados_protegidos('quirofano');
  select * into c from public.cirugias x
   where x.id = p_cirugia and x.servicio_id = v_servicio and x.unidad_id = v_unidad for update;
  if c.id is null then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  if c.estado not in ('en_cola', 'programada', 'suspendida') then
    raise exception 'Esa cirugía ya se cerró: su código se pone en el cierre' using errcode = 'P0001', hint = 'estado';
  end if;
  if c.procedimiento_planeado_cie9 is null or v_protegido and p_visto ? 'operacion' then
    v_op := app.operacion_capturada(p_procedimiento_cie9, p_procedimiento_texto);
  end if;
  if c.diagnostico_cie10 is null or v_protegido and p_visto ? 'diagnostico' then
    v_dx := app.diagnostico_capturado(p_diagnostico_cie10, p_diagnostico_texto);
  end if;
  if v_protegido and app.revisar_guardado('quirofano', 'public.cirugias', c.id, p_visto,
       jsonb_build_object('operacion', app.codigo_visto(c.procedimiento_planeado_cie9, c.procedimiento_planeado_texto),
                          'diagnostico', app.codigo_visto(c.diagnostico_cie10, c.diagnostico_texto)),
       jsonb_strip_nulls(jsonb_build_object('operacion', case when p_visto ? 'operacion' then v_op end,
                                            'diagnostico', case when p_visto ? 'diagnostico' then v_dx end)),
       '{"operacion": ["procedimiento_planeado_cie9", "procedimiento_planeado_texto"],
         "diagnostico": ["diagnostico_cie10", "diagnostico_texto"]}') = 'igual' then
    -- Lo que se tocó ya está así; lo demás, solo si faltaba.
    v_op := case when c.procedimiento_planeado_cie9 is null then v_op end;
    v_dx := case when c.diagnostico_cie10 is null then v_dx end;
  end if;
  if v_op is null and v_dx is null then
    return app.guardado_listo(p_clave, jsonb_build_object('cirugia_id', c.id, 'cambio', false));
  end if;
  update public.cirugias x
     set procedimiento_planeado_cie9 = coalesce(v_op ->> 'codigo', x.procedimiento_planeado_cie9),
         procedimiento_planeado_texto = case when v_op is not null then v_op ->> 'texto'
                                             else x.procedimiento_planeado_texto end,
         diagnostico_cie10 = coalesce(v_dx ->> 'codigo', x.diagnostico_cie10),
         diagnostico_texto = case when v_dx is not null then v_dx ->> 'texto' else x.diagnostico_texto end
   where x.id = c.id;
  return app.guardado_listo(p_clave, jsonb_build_object('cirugia_id', c.id, 'cambio', true));
end $$;
revoke all on function app.fn_completar_codigo(uuid, text, text, text, text, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_completar_codigo(uuid, text, text, text, text, jsonb, uuid) to authenticated;

drop function app.fn_mesa_completar_codigo(text, uuid, text, text, text, text);
create function app.fn_mesa_completar_codigo(
  p_ref_tipo text, p_ref_id uuid, p_procedimiento_cie9 text default null, p_procedimiento_texto text default null,
  p_diagnostico_cie10 text default null, p_diagnostico_texto text default null,
  p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.mesa_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_quien uuid := (c ->> 'personal_id')::uuid;
  v_mod boolean := coalesce((c ->> 'moderador')::boolean, false);
  r jsonb;
  pr jsonb;
  v_sh uuid;
  e public.estancias;
  x public.cirugias;
  v_mat jsonb;
  v_op jsonb;
  v_dx jsonb;
  v_ahora jsonb;
  v_protegido boolean;
  v_repetido jsonb;
begin
  if not v_mod and c ->> 'rol' <> 'jefe' then
    raise exception 'Ves la mesa; no apartas lugares' using errcode = '42501';
  end if;
  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object' or p_visto - '{operacion,diagnostico}'::text[] <> '{}') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  v_protegido := p_visto is not null and app.guardados_protegidos('quirofano');
  r := app.mesa_ref_normal(v_unidad, p_ref_tipo, p_ref_id);
  if r ->> 'tipo' = 'pendiente' then
    raise exception 'Esa cirugía ya trae su código' using errcode = 'P0001', hint = 'estado';
  end if;
  pr := app.mesa_protocolo(v_unidad, r ->> 'tipo', (r ->> 'id')::uuid);
  if not coalesce((pr ->> 'existe')::boolean, false) then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  v_sh := (pr ->> 'servicio_hospital_id')::uuid;
  if v_mod then
    if v_sh::text is distinct from c ->> 'sh'
       and not exists (select from public.mesa_cirugia_datos d
                        where d.unidad_id = v_unidad and d.ref_tipo = r ->> 'tipo' and d.ref_id = (r ->> 'id')::uuid
                          and d.subida_en is not null) then
      raise exception 'Cirugía no encontrada' using errcode = 'P0002';
    end if;
  elsif not app.mesa_es_suyo(c, v_sh, (pr ->> 'servicio_id')::uuid) then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'mesa_completar_codigo', jsonb_build_array(r, p_procedimiento_cie9,
    p_procedimiento_texto, p_diagnostico_cie10, p_diagnostico_texto));
  if v_repetido is not null then
    return v_repetido;
  end if;
  -- Poner el suyo sobre un código que ya se vio es corregirlo: solo el servicio de la cirugía.
  if v_protegido and jsonb_strip_nulls(p_visto) <> '{}' and v_sh::text is distinct from c ->> 'sh' then
    raise exception 'Ya tiene código. Lo corrige su servicio' using errcode = 'P0001', hint = 'codigo_ajeno';
  end if;
  if pr ->> 'estado' <> 'pendiente' then
    raise exception 'Esa cirugía ya tiene lugar' using errcode = 'P0001', hint = 'estado';
  end if;
  if r ->> 'tipo' = 'estancia' then
    select * into e from public.estancias y
     where y.id = (r ->> 'id')::uuid and y.unidad_id = v_unidad and y.egreso_en is null and y.invalidada_en is null
       for update;
    if e.id is null then
      raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
    end if;
    select * into x from public.cirugias y
     where y.estancia_id = e.id and y.servicio_id = e.servicio_id and y.unidad_id = v_unidad and y.estado = 'en_cola'
     order by y.creado_en, y.id limit 1 for update;
    if x.procedimiento_planeado_cie9 is null or v_protegido and p_visto ? 'operacion' then
      v_op := app.operacion_capturada(p_procedimiento_cie9, p_procedimiento_texto);
    end if;
    if coalesce(x.diagnostico_cie10, e.diagnostico_cie10) is null or v_protegido and p_visto ? 'diagnostico' then
      v_dx := app.diagnostico_capturado(p_diagnostico_cie10, p_diagnostico_texto);
    end if;
    if v_protegido and p_visto ? 'operacion' then
      v_ahora := app.codigo_visto(x.procedimiento_planeado_cie9, x.procedimiento_planeado_texto);
      if app.revisar_guardado('quirofano', 'public.cirugias', x.id, p_visto, jsonb_build_object('operacion', v_ahora),
           jsonb_build_object('operacion', v_op),
           '{"operacion": ["procedimiento_planeado_cie9", "procedimiento_planeado_texto"]}') = 'igual' then
        v_op := null;
      end if;
    end if;
    if v_protegido and p_visto ? 'diagnostico' then
      -- Sin el suyo, la cirugía lleva el de la estancia, que se pone en Piso.
      v_ahora := case when x.diagnostico_cie10 is not null then app.codigo_visto(x.diagnostico_cie10, x.diagnostico_texto)
                      else app.codigo_visto(e.diagnostico_cie10, left(e.diagnostico_texto, 500)) end;
      if app.revisar_guardado('quirofano',
           case when x.diagnostico_cie10 is not null then 'public.cirugias' else 'public.estancias' end,
           case when x.diagnostico_cie10 is not null then x.id else e.id end, p_visto,
           jsonb_build_object('diagnostico', v_ahora), jsonb_build_object('diagnostico', v_dx),
           '{"diagnostico": ["diagnostico_cie10", "diagnostico_texto"]}') = 'igual' then
        v_dx := null;
      end if;
    end if;
    if x.id is null then
      v_mat := app.material_de_estancia(e);
      insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, solicitante_id,
                                   diagnostico_cie10, diagnostico_texto, procedimiento_planeado_cie9,
                                   procedimiento_planeado_texto, requiere_material, modalidad)
      values (e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso',
              (select y.id from public.personal y where y.id = v_quien and y.servicio_id = e.servicio_id),
              coalesce(v_dx ->> 'codigo', e.diagnostico_cie10),
              case when v_dx is null then left(e.diagnostico_texto, 500) else v_dx ->> 'texto' end,
              v_op ->> 'codigo', v_op ->> 'texto',
              coalesce((v_mat ->> 'requiere')::boolean, false), 'hospitalizacion')
      returning * into x;
      return app.guardado_listo(p_clave, jsonb_build_object('cirugia_id', x.id, 'cambio', true));
    end if;
    if v_op is null and v_dx is null and x.diagnostico_cie10 is not null then
      return app.guardado_listo(p_clave, jsonb_build_object('cirugia_id', x.id, 'cambio', false));
    end if;
    update public.cirugias y
       set procedimiento_planeado_cie9 = coalesce(v_op ->> 'codigo', y.procedimiento_planeado_cie9),
           procedimiento_planeado_texto = case when v_op is not null then v_op ->> 'texto'
                                               else y.procedimiento_planeado_texto end,
           diagnostico_cie10 = coalesce(v_dx ->> 'codigo', y.diagnostico_cie10, e.diagnostico_cie10),
           diagnostico_texto = case when v_dx is not null then v_dx ->> 'texto'
                                    when y.diagnostico_cie10 is not null then y.diagnostico_texto
                                    else left(e.diagnostico_texto, 500) end
     where y.id = x.id
    returning * into x;
    return app.guardado_listo(p_clave, jsonb_build_object('cirugia_id', x.id, 'cambio', true));
  end if;
  select * into x from public.cirugias y where y.id = (r ->> 'id')::uuid and y.unidad_id = v_unidad for update;
  if x.id is null then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  if x.estado <> 'en_cola' then
    raise exception 'Esa cirugía ya tiene fecha o ya no está en la cola' using errcode = 'P0001', hint = 'estado';
  end if;
  if x.procedimiento_planeado_cie9 is not null and not (v_protegido and p_visto ? 'operacion') then
    return app.guardado_listo(p_clave, jsonb_build_object('cirugia_id', x.id, 'cambio', false));
  end if;
  v_op := app.operacion_capturada(p_procedimiento_cie9, p_procedimiento_texto);
  if v_protegido and p_visto ? 'operacion'
     and app.revisar_guardado('quirofano', 'public.cirugias', x.id, p_visto,
       jsonb_build_object('operacion', app.codigo_visto(x.procedimiento_planeado_cie9, x.procedimiento_planeado_texto)),
       jsonb_build_object('operacion', v_op),
       '{"operacion": ["procedimiento_planeado_cie9", "procedimiento_planeado_texto"]}') = 'igual' then
    return app.guardado_listo(p_clave, jsonb_build_object('cirugia_id', x.id, 'cambio', false));
  end if;
  update public.cirugias y
     set procedimiento_planeado_cie9 = v_op ->> 'codigo', procedimiento_planeado_texto = v_op ->> 'texto'
   where y.id = x.id;
  return app.guardado_listo(p_clave, jsonb_build_object('cirugia_id', x.id, 'cambio', true));
end $$;
revoke all on function app.fn_mesa_completar_codigo(text, uuid, text, text, text, text, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_mesa_completar_codigo(text, uuid, text, text, text, text, jsonb, uuid) to authenticated;

drop function app.fn_mesa_requisitos(text, uuid, jsonb, integer);
create function app.fn_mesa_requisitos(
  p_ref_tipo text, p_ref_id uuid, p_datos jsonb, p_version integer default null,
  p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.mesa_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_quien uuid := (c ->> 'personal_id')::uuid;
  r jsonb;
  pr jsonb;
  d public.mesa_cirugia_datos;
  v_suyo boolean;
  k text;
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('quirofano');
  v_repetido boolean;
  v_ahora jsonb;
  v_igual boolean := false;
begin
  if p_datos is null or jsonb_typeof(p_datos) <> 'object' then
    raise exception 'Revisa los requisitos' using errcode = '22023';
  end if;
  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object' or p_visto - '{vpo,vpa,labs,donadores,duracion_min}'::text[] <> '{}') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  r := app.mesa_ref_normal(v_unidad, p_ref_tipo, p_ref_id);
  pr := app.mesa_protocolo(v_unidad, r ->> 'tipo', (r ->> 'id')::uuid);
  if not coalesce((pr ->> 'existe')::boolean, false) or pr ->> 'servicio_hospital_id' is null then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  v_suyo := app.mesa_es_suyo(c, (pr ->> 'servicio_hospital_id')::uuid,
                             case when r ->> 'tipo' <> 'pendiente' then (pr ->> 'servicio_id')::uuid end);
  if not v_suyo and not coalesce((c ->> 'moderador')::boolean, false) then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  for k in select jsonb_object_keys(p_datos) loop
    if k not in ('vpo', 'vpa', 'labs', 'donadores', 'duracion_min') then
      raise exception 'Dato no válido: %', k using errcode = '22023';
    end if;
    if k in ('vpo', 'vpa', 'labs') then
      if r ->> 'tipo' <> 'pendiente' then
        raise exception 'Ese requisito se ve en Piso o en la solicitud de consulta externa' using errcode = 'P0001', hint = 'derivado';
      end if;
      if not v_suyo then
        raise exception 'El protocolo lo palomea el servicio dueño de la cirugía' using errcode = '42501';
      end if;
    end if;
  end loop;
  v_repetido := app.guardado_repetido(p_clave, 'mesa_requisitos', jsonb_build_array(r, p_datos)) is not null;
  d := app.mesa_datos_tomar(v_unidad, r, pr, v_quien);
  v_ahora := jsonb_build_object('vpo', coalesce(d.vpo, false), 'vpa', coalesce(d.vpa, false), 'labs', coalesce(d.labs, false),
                                'donadores', d.donadores, 'duracion_min', d.duracion_min);
  -- Por dato: donadores y tiempo no chocan entre sí, aunque la versión sea una sola.
  if v_protegido then
    -- Al repetir, lo visto es lo que dejó la primera vez: si otra persona lo cambió, choca.
    v_igual := app.revisar_guardado('quirofano', 'public.mesa_cirugia_datos', d.id,
      case when v_repetido then p_datos else p_visto end, v_ahora, p_datos) = 'igual';
  end if;
  if not v_protegido and ((v_repetido and not v_ahora @> p_datos) or (not v_repetido and d.version <> p_version)) then
    raise exception 'Alguien más cambió los requisitos; vuelve a cargar' using errcode = 'PT409', hint = 'conflicto_version';
  end if;
  if v_repetido then
    return jsonb_build_object('repetido', true, 'protocolo', app.mesa_protocolo_json(pr));
  end if;
  begin
    if p_datos ? 'vpo' then d.vpo := coalesce((p_datos ->> 'vpo')::boolean, false); end if;
    if p_datos ? 'vpa' then d.vpa := coalesce((p_datos ->> 'vpa')::boolean, false); end if;
    if p_datos ? 'labs' then d.labs := coalesce((p_datos ->> 'labs')::boolean, false); end if;
    if p_datos ? 'donadores' then d.donadores := (p_datos ->> 'donadores')::smallint; end if;
    if p_datos ? 'duracion_min' then d.duracion_min := (p_datos ->> 'duracion_min')::integer; end if;
  exception when others then
    raise exception 'Revisa los requisitos' using errcode = '22023';
  end;
  if d.donadores is null or d.donadores not between 0 and 2 then
    raise exception 'Donadores: 0, 1 o 2' using errcode = '22023', hint = 'donadores';
  end if;
  if d.duracion_min is not null and d.duracion_min not between 10 and 960 then
    raise exception 'Pon la duración de la cirugía (de 10 minutos a 16 horas)' using errcode = '22023', hint = 'duracion';
  end if;
  if not v_igual then
    update public.mesa_cirugia_datos
       set vpo = d.vpo, vpa = d.vpa, labs = d.labs, donadores = d.donadores, duracion_min = d.duracion_min,
           actualizado_por = v_quien
     where id = d.id and unidad_id = v_unidad
    returning * into d;
  end if;
  perform app.guardado_listo(p_clave, jsonb_build_object('version', d.version));
  return jsonb_build_object('version', d.version,
                            'protocolo', app.mesa_protocolo_json(app.mesa_protocolo(v_unidad, r ->> 'tipo', (r ->> 'id')::uuid)));
end $$;
revoke all on function app.fn_mesa_requisitos(text, uuid, jsonb, integer, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_mesa_requisitos(text, uuid, jsonb, integer, jsonb, uuid) to authenticated;

drop function app.fn_mesa_poner_anestesiologo(date, uuid, public.turno_quirurgico, uuid, text);
create function app.fn_mesa_poner_anestesiologo(
  p_fecha date, p_sala uuid, p_turno public.turno_quirurgico, p_programacion uuid, p_nombre text,
  p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  v_nombre text := btrim(regexp_replace(coalesce(p_nombre, ''), '\s+', ' ', 'g'));
  v_fecha date := p_fecha;
  v_sala uuid := p_sala;
  v_turno public.turno_quirurgico := p_turno;
  f jsonb;
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('quirofano');
  v_ahora text;
  v_visto jsonb;
  v_filas jsonb;
  v_puesto uuid;
  v_repetido jsonb;
begin
  perform app.colegiada_exigir(v_unidad);
  if v_fecha is null or length(v_nombre) > 120 then
    raise exception 'Revisa el nombre del anestesiólogo' using errcode = '22023';
  end if;
  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object' or p_visto - '{nombre,filas}'::text[] <> '{}') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'mesa_anestesiologo',
    jsonb_build_array(p_fecha, p_sala, p_turno, p_programacion, v_nombre));
  if v_repetido is not null then
    return v_repetido;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('mesa_anestesiologos:' || v_unidad || ':' || v_fecha, 0));
  if p_programacion is not null then
    -- El lugar de la cirugía, el de la hoja (nunca el que diga el cliente).
    select x into f from jsonb_array_elements(app.oficial_filas(v_unidad, v_fecha)) x
     where x ->> 'programacionId' = p_programacion::text;
    if f is null then
      raise exception 'Esa cirugía ya no está ese día' using errcode = 'P0002';
    end if;
    v_sala := (f ->> 'salaId')::uuid;
    v_turno := (f ->> 'turno')::public.turno_quirurgico;
    if v_protegido then
      -- Lo que se ve en su renglón: el suyo o, sin él, el del turno.
      v_ahora := app.mesa_anestesiologo_de(v_unidad, v_fecha, v_sala, v_turno, p_programacion);
      v_visto := jsonb_build_object('nombre', p_visto -> 'nombre');
      select a.id into v_puesto from public.mesa_anestesiologos a
       where a.unidad_id = v_unidad and a.fecha = v_fecha and a.sala_id = v_sala and a.turno is not distinct from v_turno
         and (a.programacion_id is null or a.programacion_id = p_programacion)
       order by a.anulado_en is not null, case when a.anulado_en is null then a.programacion_id is null end,
                coalesce(a.anulado_en, a.creado_en) desc limit 1;
      if app.revisar_guardado('quirofano', 'public.mesa_anestesiologos', v_puesto, v_visto,
           jsonb_build_object('nombre', v_ahora), jsonb_build_object('nombre', nullif(v_nombre, '')),
           '{"nombre": ["nombre", "anulado_en"]}') = 'igual'
         and exists (select from public.mesa_anestesiologos a where a.unidad_id = v_unidad and a.anulado_en is null
                                                                and a.programacion_id = p_programacion and a.nombre = v_nombre) then
        return app.guardado_listo(p_clave, jsonb_build_object('nombre', nullif(v_nombre, '')));
      end if;
    end if;
    update public.mesa_anestesiologos set anulado_en = clock_timestamp(), anulado_por = m.id
     where unidad_id = v_unidad and programacion_id = p_programacion and anulado_en is null;
    if v_nombre <> '' or app.mesa_anestesiologo_de(v_unidad, v_fecha, v_sala, v_turno, null) is not null then
      insert into public.mesa_anestesiologos (unidad_id, servicio_id, fecha, sala_id, turno, programacion_id, nombre, puesto_por)
      values (v_unidad, app.anfitrion_de(v_unidad), v_fecha, v_sala, v_turno, p_programacion, v_nombre, m.id);
    end if;
  else
    if not exists (select from public.salas s where s.id = v_sala and s.unidad_id = v_unidad) then
      raise exception 'Esa sala no existe' using errcode = 'P0002';
    end if;
    if v_protegido then
      -- Ponerlo a todo el turno quita el de cada cirugía: cuenta el nombre de cada una, como se ve en la hoja.
      select coalesce(jsonb_object_agg(x ->> 'programacionId', app.mesa_anestesiologo_de(
               v_unidad, v_fecha, v_sala, v_turno, (x ->> 'programacionId')::uuid)), '{}') into v_filas
        from jsonb_array_elements(app.oficial_filas(v_unidad, v_fecha)) x
       where x ->> 'salaId' = v_sala::text and x ->> 'turno' is not distinct from v_turno::text;
      if v_filas = '{}' then
        v_filas := jsonb_build_object('turno', app.mesa_anestesiologo_de(v_unidad, v_fecha, v_sala, v_turno, null));
      end if;
      select string_agg(distinct x.value collate "C", ', ' order by x.value collate "C") into v_ahora from jsonb_each_text(v_filas) x;
      v_visto := case
        when p_visto ? 'nombre' then jsonb_build_object('nombre', p_visto -> 'nombre')
        -- La que llegó después de abrir solo cuenta si ya trae uno que no es el del turno.
        when exists (select from jsonb_each_text(v_filas) x
                      where x.value is distinct from case when p_visto -> 'filas' ? x.key then p_visto -> 'filas' ->> x.key
                        else app.mesa_anestesiologo_de(v_unidad, v_fecha, v_sala, v_turno, null) end)
          then jsonb_build_object('nombre', p_visto -> 'filas')
        else jsonb_build_object('nombre', v_ahora) end;
      select a.id into v_puesto from public.mesa_anestesiologos a
       where a.unidad_id = v_unidad and a.fecha = v_fecha and a.sala_id = v_sala and a.turno is not distinct from v_turno
       order by coalesce(a.anulado_en, a.creado_en) desc, a.anulado_en is not null limit 1;
      if app.revisar_guardado('quirofano', 'public.mesa_anestesiologos', v_puesto, v_visto,
           jsonb_build_object('nombre', v_ahora), jsonb_build_object('nombre', nullif(v_nombre, '')),
           '{"nombre": ["nombre", "anulado_en"]}') = 'igual'
         and not exists (select from jsonb_each_text(v_filas) x where x.value is distinct from nullif(v_nombre, '')) then
        return app.guardado_listo(p_clave, jsonb_build_object('nombre', nullif(v_nombre, '')));
      end if;
    end if;
    update public.mesa_anestesiologos set anulado_en = clock_timestamp(), anulado_por = m.id
     where unidad_id = v_unidad and fecha = v_fecha and sala_id = v_sala and turno is not distinct from v_turno
       and anulado_en is null;
    if v_nombre <> '' then
      insert into public.mesa_anestesiologos (unidad_id, servicio_id, fecha, sala_id, turno, nombre, puesto_por)
      values (v_unidad, app.anfitrion_de(v_unidad), v_fecha, v_sala, v_turno, v_nombre, m.id);
    end if;
  end if;
  return app.guardado_listo(p_clave, jsonb_build_object('nombre', nullif(v_nombre, '')));
end $$;
revoke all on function app.fn_mesa_poner_anestesiologo(date, uuid, public.turno_quirurgico, uuid, text, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_mesa_poner_anestesiologo(date, uuid, public.turno_quirurgico, uuid, text, jsonb, uuid) to authenticated;

drop function app.fn_mesa_poner_procedencia(uuid, text);
create function app.fn_mesa_poner_procedencia(
  p_programacion uuid, p_procedencia text,
  p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  v_proc text := app.procedencia_normal(p_procedencia);
  p public.programaciones_quirofano;
  v_ahora text;
  v_repetido jsonb;
begin
  perform app.colegiada_exigir(v_unidad);
  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object' or p_visto - '{procedencia}'::text[] <> '{}') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'mesa_procedencia', jsonb_build_array(p_programacion, v_proc));
  if v_repetido is not null then
    return v_repetido;
  end if;
  select * into p from public.programaciones_quirofano x
   where x.id = p_programacion and x.unidad_id = v_unidad and x.liberada_en is null;
  if p.id is null then
    raise exception 'Esa cirugía ya no está en la mesa' using errcode = 'P0002';
  end if;
  if p.cirugia_otro_id is null then
    raise exception 'La cama de este paciente se cambia en Piso' using errcode = 'P0001', hint = 'piso';
  end if;
  select o.procedencia into v_ahora from public.cirugias_otros_servicios o
   where o.id = p.cirugia_otro_id and o.unidad_id = v_unidad for update;
  if app.guardados_protegidos('quirofano') and p_visto ? 'procedencia'
     and app.revisar_guardado('quirofano', 'public.cirugias_otros_servicios', p.cirugia_otro_id, p_visto,
           jsonb_build_object('procedencia', v_ahora), jsonb_build_object('procedencia', v_proc)) = 'igual' then
    return app.guardado_listo(p_clave, jsonb_build_object('programacion_id', p.id, 'procedencia', v_proc));
  end if;
  update public.cirugias_otros_servicios set procedencia = v_proc
   where id = p.cirugia_otro_id and unidad_id = v_unidad and cancelada_en is null
     and procedencia is distinct from v_proc;
  update public.colegiada_pendientes set procedencia = v_proc
   where programacion_id = p.id and unidad_id = v_unidad and procedencia is distinct from v_proc;
  return app.guardado_listo(p_clave, jsonb_build_object('programacion_id', p.id, 'procedencia', v_proc));
end $$;
revoke all on function app.fn_mesa_poner_procedencia(uuid, text, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_mesa_poner_procedencia(uuid, text, jsonb, uuid) to authenticated;
