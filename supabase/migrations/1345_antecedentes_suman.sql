-- 1345 · Piso: alergias, enfermedades crónicas y anticoagulante no se pisan entre dos personas (pedido 2026-12-26-18).
-- Origen: docs/propuestas/fase-1-guardados.md § Alergias; Ángel, 25 y 26-dic.
--
--  · app.fn_contestar_antecedente recibe lo VISTO, lo CONFIRMADO y una clave (1308 y 1309). Agregar suma a lo que haya y
--    quitar se lleva solo lo quitado. Nada quita lo que otra persona anotó y quien toca no vio, también con el interruptor
--    «piso» apagado y sin lo visto (versión vieja): se rechaza con lo que hay ahora, para enseñarlo y preguntar. Encendido,
--    además se confirma quitar lo que sí se veía y el anticoagulante no pisa un «no» que no se vio.
--  · Una lista vacía no basta para saber qué se quiso decir: «Ninguna» llega dicha (p_ninguna). Quitar la última alergia
--    o crónica regresa la pregunta a «Sin preguntar» y abre otra vez su pendiente.
--  · app.fn_deshacer_antecedente (nueva): regresa lo que ESE guardado reemplazó en la base (lo dice la bitácora, no la
--    pantalla), en su mismo lugar de la lista, y conserva lo demás que otra persona anotó en medio. Solo si lo que puso o
--    quitó sigue siendo suyo: si alguien lo tocó después, no escribe y lo dice. Protege siempre, también con el
--    interruptor apagado: antes no existía. Lo que nació con una crónica se queda si alguien ya lo tocó.
--  · La nota de cierre de estas preguntas ya no copia la respuesta: cambiaba después y la nota seguía diciendo la de
--    entonces. Dice «Respuesta anotada», y las listas de lo hecho (app.nota_vigente) dicen lo que hay al leerlas. Las notas
--    ya guardadas se corrigen; quién contestó y cuándo no cambia, y lo que decían queda en la bitácora.
--  · app.antecedentes_sin_contestar (nueva): crónicas o anticoagulante que nadie ha contestado: su pregunta sigue abierta,
--    se cerró con «No aplica» o se anuló. La pantalla no dice «Ninguna» ni «No toma», y se puede contestar.
--  · app.datos_para_ingreso: los antecedentes del internamiento anterior que nadie contestó salen null, no «ninguna».
--
-- Varias unidades: el servicio sale de la sesión en la primera línea; el paciente, la clave y los pendientes se buscan
-- dentro de él.

-- La última pregunta del ingreso, si se cerró sin respuesta («No aplica», anulada…): su id. Contestar la da por hecha.
create function app.antecedente_sin_contestar(e public.estancias, p_pregunta text) returns uuid
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select u.id
    from (select x.id, x.estado, x.cierre_decision from public.pendientes x
           where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.tipo::text = 'preguntar_' || p_pregunta
           order by x.creado_en desc,
                    exists (select from public.pendientes y where y.anterior_id = x.id and y.servicio_id = x.servicio_id),
                    x.id
           limit 1) u
   where u.estado <> 'abierto' and (u.estado = 'cancelado' or u.cierre_decision <> 'hecho')
$$;

-- El paciente de esa estancia. Es de todo el hospital: se busca dentro de su unidad.
create function app.antecedente_paciente(e public.estancias) returns public.pacientes
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select p from public.pacientes p where p.id = e.paciente_id and p.unidad_id = e.unidad_id
$$;

-- El servicio con que la bitácora guarda el cambio: el del renglón que cambió (en alergias, el de su paciente).
create function app.antecedente_servicio(e public.estancias, p_pregunta text) returns uuid
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case when p_pregunta = 'alergias' then (app.antecedente_paciente(e)).servicio_id else e.servicio_id end
$$;

-- Lo anotado: null si falta contestar, [] si contestó que no, o la lista. El anticoagulante, con uno solo.
create function app.antecedente_anotado(e public.estancias, p_pregunta text) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case
    when p_pregunta = 'alergias' then
      (select case when cardinality(p.alergias) > 0 or p.sin_alergias_conocidas then to_jsonb(p.alergias) end
         from app.antecedente_paciente(e) p)
    when p_pregunta = 'cronicas' and cardinality(e.comorbilidades) > 0 then to_jsonb(e.comorbilidades)
    when p_pregunta = 'anticoagulante' and e.anticoagulante
      then jsonb_build_array(coalesce(e.anticoagulante_detalle, 'Sin especificar'))
    when exists (select from public.pendientes x
                  where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.estado = 'abierto'
                    and x.tipo::text = 'preguntar_' || p_pregunta) then null
    when app.antecedente_sin_contestar(e, p_pregunta) is not null then null
    else '[]'::jsonb end
$$;

-- Lo escribe donde lo guarda el ingreso y contesta cómo se dice. Sin nada y sin p_contestada queda sin preguntar: null.
create function app.antecedente_escribir(
  e public.estancias, p_pregunta text, p_lista text[], p_contestada boolean default true) returns text
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_nada constant boolean := cardinality(p_lista) = 0;
begin
  if p_pregunta = 'alergias' then
    update public.pacientes p set alergias = p_lista, sin_alergias_conocidas = v_nada and p_contestada
     where p.id = e.paciente_id and p.unidad_id = e.unidad_id
       and (p.alergias, p.sin_alergias_conocidas) is distinct from (p_lista, v_nada and p_contestada);
    return case when v_nada and p_contestada then 'Sin alergias conocidas' when not v_nada then 'Alergia: ' || array_to_string(p_lista, ', ') end;
  elsif p_pregunta = 'cronicas' then
    update public.estancias x
       set comorbilidades = p_lista,
           comorbilidad_otra = case when 'otra' = any (p_lista) then x.comorbilidad_otra end
     where x.id = e.id and x.servicio_id = e.servicio_id and x.comorbilidades is distinct from p_lista;
    return case when v_nada and p_contestada then 'Sin enfermedades crónicas' when not v_nada then 'Crónicas: ' || array_to_string(p_lista, ', ') end;
  end if;
  update public.estancias x
     set anticoagulante = not v_nada, anticoagulante_detalle = nullif(p_lista[1], 'Sin especificar')
   where x.id = e.id and x.servicio_id = e.servicio_id
     and (x.anticoagulante, x.anticoagulante_detalle)
         is distinct from (not v_nada, nullif(p_lista[1], 'Sin especificar'));
  return case when v_nada and p_contestada then 'No toma anticoagulante' when not v_nada then 'Toma ' || p_lista[1] end;
end $$;

-- El paciente y sus alergias, apartados. El mismo rechazo de siempre si ya egresó, ahora con quién y cuándo.
create function app.antecedente_tomar(p_estancia uuid, p_pregunta text) returns public.estancias
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
begin
  if p_pregunta is null or p_pregunta not in ('alergias', 'cronicas', 'anticoagulante') then
    raise exception 'Pregunta no reconocida' using errcode = '22023';
  end if;
  perform from public.estancias x where x.id = p_estancia and x.servicio_id = v_servicio for update;
  perform app.avisar_egreso(p_estancia);
  e := app.censo_tomar_estancia(p_estancia);
  perform from public.pacientes p where p.id = e.paciente_id and p.unidad_id = e.unidad_id for update;
  if not found then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  return e;
end $$;

-- Cómo se dice lo que hay ahora.
create function app.antecedente_en_palabras(e public.estancias, p_pregunta text) returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case
    when a.lista is null then 'sin preguntar'
    when a.lista = '[]' then case p_pregunta when 'alergias' then 'sin alergias conocidas'
                                             when 'cronicas' then 'sin enfermedades crónicas'
                                             else 'no toma anticoagulante' end
    else case p_pregunta when 'alergias' then 'alergia a ' when 'cronicas' then 'con ' else 'toma ' end
         || (select string_agg(case when p_pregunta = 'anticoagulante' and u.x = 'Sin especificar' then 'anticoagulante, sin especificar cuál'
                                    when p_pregunta <> 'cronicas' then u.x
                                    else case u.x when 'hipertension' then 'hipertensión' when 'cardiopatia' then 'enfermedad cardiaca'
                                                  when 'tiroides' then 'enfermedad de tiroides'
                                                  when 'otra' then coalesce(e.comorbilidad_otra, 'otra enfermedad') else u.x end end,
                               ', ' order by u.i)
               from jsonb_array_elements_text(a.lista) with ordinality u(x, i)) end
    from (select app.antecedente_anotado(e, p_pregunta) as lista) a
$$;

-- La nota de un pendiente cerrado, para las listas: si contestó un antecedente, lo que hay al leerla. Solo del servicio de
-- la sesión; sin ella, no dice ninguna respuesta.
create function app.nota_vigente(p_estancia uuid, p_tipo text, p_decision text, p_nota text) returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case
    when p_tipo in ('preguntar_alergias', 'preguntar_cronicas', 'preguntar_anticoagulante') and p_decision = 'hecho'
      then coalesce((select 'Ahora: ' || app.antecedente_en_palabras(e, substr(p_tipo, 11))
                       from public.estancias e where e.id = p_estancia and e.servicio_id = app.servicio_id()), 'Respuesta anotada')
    else p_nota end
$$;

create function app.antecedente_abierto(e public.estancias, p_pregunta text) returns uuid
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select x.id from public.pendientes x
   where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.estado = 'abierto'
     and x.tipo::text = 'preguntar_' || p_pregunta
   limit 1
$$;

-- Abre la pregunta: sigue de la última que hubo o, si se contestó en el ingreso, nace como las del ingreso.
create function app.antecedente_preguntar(e public.estancias, p_pregunta text) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_id uuid;
begin
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, regla_clave,
                                 anterior_id, datos, creado_por)
  select e.unidad_id, e.servicio_id, e.id, ('preguntar_' || p_pregunta)::public.tipo_pendiente, u.descripcion,
         case when u.id is null then 'regla' else 'cadena' end::public.origen_pendiente,
         case when u.id is null then 'preguntar_' || p_pregunta end, u.id,
         coalesce(u.datos, '{}') - array['anulado', 'al_deshacer', 'deshace', 'reabre', 'deshecho'], app.personal_actual()
    from (select) uno
    left join lateral (select x.id, x.descripcion, x.datos from public.pendientes x
                        where x.estancia_id = e.id and x.servicio_id = e.servicio_id
                          and x.tipo::text = 'preguntar_' || p_pregunta
                        order by x.creado_en desc,
                                 exists (select from public.pendientes y
                                          where y.anterior_id = x.id and y.servicio_id = x.servicio_id), x.id
                        limit 1) u on true
  on conflict do nothing
  returning id into v_id;
  return v_id;
end $$;

create function app.antecedente_respuesta(p_respuesta text[]) returns text[]
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
begin
  if p_respuesta is null then
    raise exception 'Falta la respuesta' using errcode = '22023';
  end if;
  if cardinality(p_respuesta) > 12
     or exists (select from unnest(p_respuesta) a where a is null or a ~ '[[:cntrl:]]' or length(a) > 60) then
    raise exception 'Respuesta inválida' using errcode = '22023';
  end if;
  return (select coalesce(array_agg(distinct x order by x), '{}')
            from (select regexp_replace(trim(a), '\s+', ' ', 'g') x from unnest(p_respuesta) a) s where x <> '');
end $$;

drop function app.fn_contestar_antecedente(uuid, text, text[]);

-- p_visto: {pregunta: null | [] | [...]}, como se veía al tocar. p_confirmado: la lista que se enseñó al confirmar.
-- p_ninguna: se tocó «Ninguna». Una respuesta vacía sin ella es que se quitó lo último. La versión vieja no quitaba la
-- última: sin lo visto, vacía es «ninguna», y nada de lo que hay cuenta como visto.
create function app.fn_contestar_antecedente(
  p_estancia uuid, p_pregunta text, p_respuesta text[],
  p_visto jsonb default null, p_clave uuid default null, p_confirmado text[] default null,
  p_ninguna boolean default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_resp text[] := app.antecedente_respuesta(p_respuesta);
  e public.estancias;
  r jsonb;
  v_antes jsonb;
  v_ahora text[];
  v_visto text[];
  v_final text[];
  v_quita text[];
  v_ya_estaba boolean;
  v_ninguna boolean := cardinality(v_resp) = 0
                       and (p_pregunta = 'anticoagulante' or coalesce(p_ninguna, p_visto is null));
  -- Con respuesta: algo anotado o «ninguna» dicha. Si no, queda sin preguntar.
  v_contestada boolean;
  v_nota text;
  v_pendiente uuid;
  v_nacio boolean := false;
  v_abrio uuid;
  v_cambio bigint;
  c constant jsonb := '{"alergias": ["alergias", "sin_alergias_conocidas"], "cronicas": ["comorbilidades"],
                        "anticoagulante": ["anticoagulante", "anticoagulante_detalle"]}';
  v_hasta bigint;
  -- Sin clave (versión vieja) también se recuerda: «Deshacer» de otra persona tiene que verlo.
  v_clave uuid := coalesce(p_clave, gen_random_uuid());
begin
  e := app.antecedente_tomar(p_estancia, p_pregunta);
  if e.servicio_id <> v_servicio then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  if p_pregunta = 'cronicas'
     and not v_resp <@ array['hipertension', 'diabetes', 'tiroides', 'cardiopatia', 'otra'] then
    raise exception 'Enfermedad crónica no reconocida' using errcode = '22023';
  end if;
  if p_pregunta = 'anticoagulante' and cardinality(v_resp) > 1 then
    raise exception 'Elige un solo anticoagulante' using errcode = '22023';
  end if;
  if p_ninguna and cardinality(v_resp) > 0 then
    raise exception 'Respuesta inválida' using errcode = '22023';
  end if;
  if p_visto is not null and not p_visto ? p_pregunta then
    raise exception 'Falta lo que se vio de: %', p_pregunta using errcode = '22023', hint = 'falta_visto';
  end if;

  r := app.guardado_repetido(v_clave, 'antecedente',
    jsonb_build_object('estancia', p_estancia, 'pregunta', p_pregunta, 'respuesta', v_resp,
                       'ninguna', v_ninguna));
  if r is not null then
    return r || jsonb_build_object('repetido', true, 'nota', null, 'respuesta', app.antecedente_anotado(e, p_pregunta),
      'abierta', app.antecedente_abierto(e, p_pregunta) is not null, 'leido_en', clock_timestamp());
  end if;

  v_antes := app.antecedente_anotado(e, p_pregunta);
  v_hasta := app.antecedente_ultimo_cambio(e, p_pregunta);
  v_ahora := array(select jsonb_array_elements_text(coalesce(v_antes, '[]')));
  v_visto := case when p_visto is not null
    then array(select jsonb_array_elements_text(case when jsonb_typeof(p_visto -> p_pregunta) = 'array'
                                                     then p_visto -> p_pregunta else '[]' end)) end;
  if p_pregunta = 'anticoagulante' then
    if cardinality(v_ahora) > 0 and v_resp <> v_ahora and v_visto is distinct from v_ahora
       and p_confirmado is distinct from v_ahora then
      perform app.guardado_choque('dato_cambio', 'public.estancias', e.id, array[p_pregunta],
                                  jsonb_build_object(p_pregunta, v_antes), c);
    end if;
    perform app.revisar_guardado('piso', 'public.estancias', e.id, p_visto,
      jsonb_build_object(p_pregunta, v_antes), jsonb_build_object(p_pregunta, v_resp),
      c);
    v_final := v_resp;
    v_ya_estaba := coalesce(v_antes = to_jsonb(v_resp), false);
  else
    -- Suma lo agregado y se lleva solo lo quitado: lo de otra persona se queda. «Ninguna» y la versión vieja traen la
    -- lista entera.
    v_final := case when v_ninguna or v_visto is null then v_resp else app.mezclar_lista(v_visto, v_ahora, v_resp) end;
    v_quita := array(select x from unnest(v_ahora) x where not x = any (v_final));
    if (app.guardados_protegidos('piso') and cardinality(v_quita) > 0 or not v_quita <@ coalesce(v_visto, '{}'))
       and (p_confirmado is null or not (p_confirmado <@ v_ahora and v_ahora <@ p_confirmado)) then
      perform app.guardado_choque('confirmar_quitar',
        case p_pregunta when 'alergias' then 'public.pacientes' else 'public.estancias' end,
        case p_pregunta when 'alergias' then e.paciente_id else e.id end,
        array[p_pregunta], jsonb_build_object(p_pregunta, v_ahora), c);
    end if;
    -- Cada cosa se queda en su lugar; lo nuevo va al final.
    v_final := array(select u.x from unnest(v_final) with ordinality u(x, i)
                      order by array_position(v_ahora, u.x) nulls last, u.i);
    v_ya_estaba := case when v_ninguna then coalesce(v_antes = '[]', false)
      else exists (select from unnest(v_resp) x where not x = any (coalesce(v_visto, '{}')) and x = any (v_ahora)) end;
  end if;
  -- Sin nada y sin «ninguna»: sin preguntar, salvo que alguien ya hubiera dicho que ninguna.
  v_contestada := v_ninguna or cardinality(v_final) > 0 or coalesce(v_antes = '[]', false);
  v_nota := app.antecedente_escribir(e, p_pregunta, v_final, v_contestada);
  -- Las alergias son del paciente y su renglón no avisa solo: que las demás pantallas las lean ya.
  perform app.en_vivo_enviar(v_servicio, e.id);
  if v_antes is distinct from (case when v_contestada then to_jsonb(v_final) end) then
    v_cambio := app.antecedente_ultimo_cambio(e, p_pregunta, v_hasta);
  end if;
  -- Lo que un «Deshacer» de crónicas quitó vuelve a pedirse: la regla solo nace una vez por ingreso.
  if p_pregunta = 'cronicas' then
    perform app.antecedente_volver_a_pedir(e.id);
  end if;

  if v_contestada then
    v_pendiente := app.antecedente_abierto(e, p_pregunta);
    if v_pendiente is null and p_pregunta <> 'alergias' and (v_antes is null or cardinality(v_final) = 0)
       and app.antecedente_sin_contestar(e, p_pregunta) is not null then
      -- Se había marcado «No aplica» y ahora sí se contesta: la pregunta sigue de aquella y se cierra con la respuesta.
      -- Las alergias no lo necesitan: «sin alergias conocidas» es un dato propio.
      v_pendiente := app.antecedente_preguntar(e, p_pregunta);
      v_nacio := true;
    end if;
  elsif v_antes is not null then
    v_abrio := app.antecedente_preguntar(e, p_pregunta);  -- se quitó lo último: hay que volver a preguntar
  end if;
  if v_pendiente is not null then
    -- 0970: la respuesta ya quedó guardada; este cierre sí vale (solo ese pendiente).
    perform set_config('argus.cierre_haciendo', v_pendiente::text || '@' || statement_timestamp()::text, true);
    perform app.fn_decidir_pendiente(v_pendiente, 'hecho', 'Respuesta anotada');
    perform set_config('argus.cierre_haciendo', '', true);
  else
    perform app.recalcular_estado(e.id);
  end if;
  if p_pregunta = 'alergias' and 'Otra' = any (v_final) and not 'Otra' = any (v_ahora)
     and not exists (select from public.pendientes x
                      where x.estancia_id = e.id and x.servicio_id = v_servicio and x.tipo = 'otro'
                        and x.estado = 'abierto' and x.descripcion = 'Especificar la alergia «otra»') then
    perform app.fn_crear_pendiente(e.id, 'otro', 'Especificar la alergia «otra»');
  end if;

  -- Se recuerda solo lo que «Deshacer» necesita: ids, la hora en que tuvo apartado el renglón y banderas. Lo que
  -- reemplazó está en la bitácora (cambio_id); aquí no se copian datos del paciente. pendiente_id: la pregunta que cerró
  -- (nacio: la abrió él mismo, sobre un «No aplica»); abrio: la que volvió a abrir al quitar lo último.
  r := app.guardado_listo(v_clave, jsonb_build_object(
    'estancia_id', e.id, 'pregunta', p_pregunta, 'pendiente_id', v_pendiente, 'nacio', v_nacio, 'abrio', v_abrio,
    'en', clock_timestamp(), 'sin_contestar', v_antes is null, 'quedo_contestada', v_contestada,
    'ya_estaba', v_ya_estaba,
    'cambio_id', v_cambio, 'cambio', v_cambio is not null or v_pendiente is not null));
  return r || jsonb_build_object('nota', v_nota, 'respuesta', case when v_contestada then to_jsonb(v_final) end,
    'abierta', app.antecedente_abierto(e, p_pregunta) is not null, 'leido_en', clock_timestamp());
end $$;
comment on function app.fn_contestar_antecedente(uuid, text, text[], jsonb, uuid, text[], boolean) is
  'guardado: agregar y quitar se mezclan con lo que haya; lo que otra persona anotó y no se vio nunca se quita sin confirmarlo, con el interruptor encendido o apagado; confirmar lo que sí se veía depende del interruptor';

create function app.antecedente_volver_a_pedir(p_estancia uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias;
begin
  select * into e from public.estancias x where x.id = p_estancia and x.servicio_id = app.servicio_id();
  if e.id is null or not e.requiere_protocolo then
    return;
  end if;
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, anterior_id, datos,
                                 creado_por)
  select distinct on (x.tipo) x.unidad_id, x.servicio_id, x.estancia_id, x.tipo, x.descripcion, 'cadena', x.id,
         x.datos - array['al_deshacer', 'deshace', 'reabre', 'deshecho'], app.personal_actual()
    from public.pendientes x
   where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.estado = 'cancelado' and x.datos ? 'al_deshacer'
     and x.tipo::text = any (app.protocolo_tipos_regla(e, false))
     and not exists (select from public.pendientes y where y.anterior_id = x.id and y.servicio_id = x.servicio_id)
   order by x.tipo, x.creado_en desc
  on conflict do nothing;
end $$;

-- El último renglón de la bitácora que tocó ese antecedente, después de p_desde. Con el paciente ya apartado, el que
-- sale después de escribir es el de este guardado.
create function app.antecedente_ultimo_cambio(e public.estancias, p_pregunta text, p_desde bigint default null)
returns bigint
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select k.id from auditoria.cambios k
   where k.tabla = case p_pregunta when 'alergias' then 'public.pacientes' else 'public.estancias' end
     and k.registro_id = case p_pregunta when 'alergias' then e.paciente_id else e.id end
     and k.unidad_id = e.unidad_id and k.servicio_id = app.antecedente_servicio(e, p_pregunta)
     and k.operacion = 'U' and k.id > coalesce(p_desde, 0)
     and k.campos && case p_pregunta when 'alergias' then array['alergias', 'sin_alergias_conocidas']
                                     when 'cronicas' then array['comorbilidades']
                                     else array['anticoagulante', 'anticoagulante_detalle'] end
   order by k.id desc limit 1
$$;

-- La lista que dice un lado de la bitácora. Lo que no cambió no viene: si solo cambió «sin alergias», no había ninguna;
-- si solo cambió cuál anticoagulante, sí tomaba.
create function app.antecedente_en_bitacora(p_pregunta text, p_lado jsonb) returns text[]
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case
    when p_pregunta <> 'anticoagulante' then array(select jsonb_array_elements_text(
      coalesce(p_lado -> case p_pregunta when 'alergias' then 'alergias' else 'comorbilidades' end, '[]')))
    when coalesce((p_lado ->> 'anticoagulante')::boolean, true)
      then array[coalesce(p_lado ->> 'anticoagulante_detalle', 'Sin especificar')]
    else '{}' end
$$;

-- Lo que hay ahora, sin lo que ese guardado agregó y con lo que quitó, cada cosa después de la que tenía antes.
create function app.lista_regresar(p_antes text[], p_quedo text[], p_ahora text[]) returns text[]
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare
  v text[] := array(select a.x from unnest(p_ahora) with ordinality a(x, i)
                     where a.x = any (p_antes) or not a.x = any (p_quedo) order by a.i);
  v_lugar int := 0;
  x text;
begin
  if p_ahora <@ p_quedo and p_quedo <@ p_ahora then
    return p_antes;  -- nadie más la tocó: justo como estaba
  end if;
  foreach x in array p_antes loop
    if x = any (v) then
      v_lugar := array_position(v, x);
    elsif not x = any (p_quedo) then
      v := v[:v_lugar] || x || v[v_lugar + 1:];
      v_lugar := v_lugar + 1;
    end if;
  end loop;
  return v;
end $$;

-- ¿Tocó alguien después lo que ese guardado puso o quitó? Lo dice la bitácora: cada alergia o crónica por separado; el
-- anticoagulante, entero.
create function app.antecedente_tocado(
  e public.estancias, p_pregunta text, p_desde bigint, p_antes text[], p_quedo text[]) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (
    select from auditoria.cambios k
     where k.tabla = case p_pregunta when 'alergias' then 'public.pacientes' else 'public.estancias' end
       and k.registro_id = case p_pregunta when 'alergias' then e.paciente_id else e.id end
       and k.unidad_id = e.unidad_id and k.servicio_id = app.antecedente_servicio(e, p_pregunta)
       and k.operacion = 'U' and k.id > p_desde
       and k.campos && case p_pregunta when 'alergias' then array['alergias']
                                       when 'cronicas' then array['comorbilidades']
                                       else array['anticoagulante', 'anticoagulante_detalle'] end
       and (p_pregunta = 'anticoagulante'
            or exists (select from unnest(p_antes || p_quedo) x
                        where (x = any (p_antes)) <> (x = any (p_quedo))
                          and (x = any (app.antecedente_en_bitacora(p_pregunta, k.antes)))
                              <> (x = any (app.antecedente_en_bitacora(p_pregunta, k.despues))))))
$$;

-- ¿Alguien ya hizo algo con lo que nació de una respuesta? Lo asignó, lo tomó, lo pidió, le puso foto, documento, nota o
-- resultado, dijo que no se pudo, lo completó y lo reabrió, o cambió su renglón. Cuenta aunque después se haya retirado: ya
-- no es solo de quien contestó.
create function app.antecedente_nacido_tocado(p public.pendientes) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select p.version > 1 or p.datos ?| array['deshace', 'reabre', 'deshecho']
      or exists (select from public.pendiente_solicitudes s where s.pendiente_id = p.id and s.servicio_id = p.servicio_id)
      or exists (select from public.pendiente_asignaciones s where s.pendiente_id = p.id and s.servicio_id = p.servicio_id)
      or exists (select from public.pendiente_prioridades s where s.pendiente_id = p.id and s.servicio_id = p.servicio_id)
      or exists (select from public.pendiente_tomas s where s.pendiente_id = p.id and s.servicio_id = p.servicio_id)
      or exists (select from public.pendiente_aplazamientos s where s.pendiente_id = p.id and s.servicio_id = p.servicio_id)
      or exists (select from public.pendiente_actualizaciones s where s.pendiente_id = p.id and s.servicio_id = p.servicio_id)
      or exists (select from public.pendiente_resultados s where s.pendiente_id = p.id and s.servicio_id = p.servicio_id)
      or exists (select from public.pendiente_resultados_agregados s
                  where s.pendiente_id = p.id and s.servicio_id = p.servicio_id)
      or exists (select from public.adjuntos s where s.pendiente_id = p.id and s.servicio_id = p.servicio_id)
      or exists (select from public.formatos_emitidos s where s.pendiente_id = p.id and s.servicio_id = p.servicio_id)
      or exists (select from public.valoracion_pedidos s where s.madre_id = p.id and s.servicio_id = p.servicio_id)
      or exists (select from public.valoracion_vueltas s
                  where p.id in (s.madre_id, s.nodo_id) and s.servicio_id = p.servicio_id)
      or exists (select from public.valoraciones s
                  where s.estancia_id = p.estancia_id and s.servicio_id = p.servicio_id and s.tipo::text = p.tipo::text
                    and s.creado_en >= p.creado_en)
$$;

-- p_deshace: la clave del guardado que se deshace.
create function app.fn_deshacer_antecedente(p_estancia uuid, p_pregunta text, p_deshace uuid, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo uuid := app.personal_actual();
  v_clave uuid := coalesce(p_clave, gen_random_uuid());
  v_quedo text[];
  v_antes text[];
  e public.estancias;
  g privado.guardados_recibidos;
  r jsonb;
  v_hay jsonb;
  v_ahora text[];
  v_final text[];
  v_alguien boolean;
  v_despues boolean;
  v_lo_mismo boolean;
  v_contestada boolean;
  v_igual boolean;
  v_abierto uuid;
  c constant jsonb := '{"alergias": ["alergias", "sin_alergias_conocidas"], "cronicas": ["comorbilidades"],
                        "anticoagulante": ["anticoagulante", "anticoagulante_detalle"]}';
begin
  e := app.antecedente_tomar(p_estancia, p_pregunta);
  r := app.guardado_repetido(v_clave, 'deshacer_antecedente',
    jsonb_build_object('estancia', p_estancia, 'pregunta', p_pregunta, 'deshace', p_deshace));
  if r is not null then
    return r || jsonb_build_object('repetido', true, 'respuesta', app.antecedente_anotado(e, p_pregunta),
      'abierta', app.antecedente_abierto(e, p_pregunta) is not null, 'leido_en', clock_timestamp());
  end if;
  select * into g from privado.guardados_recibidos x
   where x.servicio_id = v_servicio and x.clave = p_deshace and x.personal_id = v_yo and x.operacion = 'antecedente'
     and x.resultado ->> 'estancia_id' = e.id::text and x.resultado ->> 'pregunta' = p_pregunta;
  if g.clave is null then
    raise exception 'Ese cambio no se puede deshacer' using errcode = 'P0002';
  end if;
  if g.creado_en < now() - interval '10 minutes' then
    raise exception 'Ya pasó el tiempo para deshacer; usa «Cambiar»' using errcode = 'P0001';
  end if;

  v_hay := app.antecedente_anotado(e, p_pregunta);
  v_ahora := array(select jsonb_array_elements_text(coalesce(v_hay, '[]')));
  -- Lo que se guardó o se deshizo después, por la hora en que cada quien tuvo apartado el renglón.
  select count(*) > 0, coalesce(bool_or(x.personal_id <> v_yo), false),
         coalesce(bool_or(x.personal_id <> v_yo and (x.resultado ->> 'ya_estaba')::boolean), false)
    into v_despues, v_alguien, v_lo_mismo
    from privado.guardados_recibidos x
   where x.servicio_id = v_servicio and x.creado_en > g.creado_en - interval '10 minutes'
     and x.operacion in ('antecedente', 'deshacer_antecedente')
     and x.resultado ->> 'estancia_id' = e.id::text and x.resultado ->> 'pregunta' = p_pregunta
     and (x.resultado ->> 'en')::timestamptz > (g.resultado ->> 'en')::timestamptz;
  if v_lo_mismo or not (g.resultado ->> 'cambio')::boolean then
    raise exception 'Otra persona también lo anotó: se queda como está' using errcode = 'P0001';
  end if;

  -- Lo que ese guardado reemplazó. Sin renglón en la bitácora, solo contestó la pregunta: la lista ya era esa.
  select app.antecedente_en_bitacora(p_pregunta, k.antes), app.antecedente_en_bitacora(p_pregunta, k.despues)
    into v_antes, v_quedo
    from auditoria.cambios k
   where k.id = (g.resultado ->> 'cambio_id')::bigint and k.unidad_id = e.unidad_id
     and k.servicio_id = app.antecedente_servicio(e, p_pregunta)
     and k.registro_id = case p_pregunta when 'alergias' then e.paciente_id else e.id end;
  v_antes := coalesce(v_antes, v_ahora);
  v_quedo := coalesce(v_quedo, v_ahora);
  v_final := case when p_pregunta = 'anticoagulante' then v_antes
                  else app.lista_regresar(v_antes, v_quedo, v_ahora) end;
  -- «Ninguna» solo si ya lo decía antes de ese guardado; si la lista queda vacía por otro camino, sin preguntar.
  v_contestada := cardinality(v_final) > 0
                  or (cardinality(v_antes) = 0 and not (g.resultado ->> 'sin_contestar')::boolean);
  -- Solo se regresa lo que sigue siendo de ese guardado. No, si:
  if (v_antes <> v_quedo and app.antecedente_tocado(e, p_pregunta, (g.resultado ->> 'cambio_id')::bigint, v_antes, v_quedo))
     -- ya no está lo que dejó;
     or (p_pregunta = 'anticoagulante' and v_hay is distinct from to_jsonb(v_quedo))
     or (v_final = v_ahora and v_antes <> v_quedo)
     -- solo contestó la pregunta y alguien volvió a contestarla, a deshacerla o a cambiarla;
     or (v_antes = v_quedo and (v_despues or v_ahora <> v_quedo))
     -- dejó la lista vacía y sigue vacía, pero por lo que alguien contestó después;
     or (cardinality(v_quedo) = 0 and cardinality(v_ahora) = 0
         and (v_alguien or (v_hay is not null) <> (g.resultado ->> 'quedo_contestada')::boolean))
     -- quedaría en «ninguna» o sin preguntar, y otra persona ya anotó algo.
     or (cardinality(v_final) = 0 and cardinality(v_antes) = 0 and v_alguien) then
    perform app.guardado_choque('dato_cambio',
      case p_pregunta when 'alergias' then 'public.pacientes' else 'public.estancias' end,
      case p_pregunta when 'alergias' then e.paciente_id else e.id end,
      array[p_pregunta], jsonb_build_object(p_pregunta, v_hay), c);
  end if;

  perform app.antecedente_escribir(e, p_pregunta, v_final, v_contestada);
  perform app.en_vivo_enviar(v_servicio, e.id);
  if p_pregunta = 'cronicas' and 'otra' = any (v_final) and not 'otra' = any (v_ahora) then
    -- El detalle escrito de «otra» se fue al quitarla: vuelve con ella.
    update public.estancias x set comorbilidad_otra = b.antes ->> 'comorbilidad_otra'
      from (select k.antes from auditoria.cambios k
             where k.tabla = 'public.estancias' and k.registro_id = e.id and k.unidad_id = e.unidad_id
               and k.servicio_id = v_servicio
               and 'comorbilidad_otra' = any (k.campos) and k.ocurrido_en >= g.creado_en
             order by k.ocurrido_en desc, k.id desc limit 1) b
     where x.id = e.id and x.servicio_id = v_servicio;
  end if;
  -- Lo que nació con ese guardado (mismo instante) y nadie ha tocado: valoraciones, TSH y «especificar la otra».
  select * into e from public.estancias x where x.id = e.id and x.servicio_id = v_servicio;
  update public.pendientes x
     set estado = 'cancelado', cerrado_en = now(), cerrado_por = v_yo, cierre_decision = 'no_aplica',
         cierre_nota = 'Se deshizo el antecedente', datos = x.datos || '{"al_deshacer": true}'
   where x.estancia_id = e.id and x.servicio_id = v_servicio and x.estado = 'abierto' and x.creado_en = g.creado_en
     and case p_pregunta
           when 'cronicas' then x.tipo in ('vpo', 'vpa', 'tomar_tsh')
                                and not x.tipo::text = any (app.protocolo_tipos_regla(e, false))
           when 'alergias' then x.tipo = 'otro' and x.descripcion = 'Especificar la alergia «otra»'
                                and not 'Otra' = any (v_final)
           else false end
     and not app.antecedente_nacido_tocado(x);
  v_igual := v_final <@ v_antes and v_antes <@ v_final and not v_alguien;
  if (g.resultado ->> 'abrio' is not null and v_contestada) or ((g.resultado ->> 'nacio')::boolean and v_igual) then
    -- La pregunta que volvió a abrir al quitar lo último ya tiene su respuesta de regreso; o estaba en «No aplica» y
    -- regresa a «No aplica». Lo cerrado no se cambia: su «No aplica» es un renglón nuevo.
    v_abierto := coalesce((g.resultado ->> 'abrio')::uuid, app.antecedente_preguntar(e, p_pregunta));
    update public.pendientes x
       set estado = 'cancelado', cerrado_en = now(), cerrado_por = v_yo, cierre_decision = 'no_aplica',
           cierre_nota = 'Se deshizo el antecedente', datos = x.datos || '{"al_deshacer": true}'
     where x.id = v_abierto and x.servicio_id = v_servicio and x.estado = 'abierto';
  elsif v_igual and g.resultado ->> 'pendiente_id' is not null then
    perform app.fn_deshacer_pendiente((g.resultado ->> 'pendiente_id')::uuid);
  elsif not v_contestada then
    -- Sin pregunta que cerrar antes de ese guardado, tampoco hay que abrirla («No aplica» en alergias).
    if not (g.resultado ->> 'sin_contestar')::boolean then
      perform app.antecedente_preguntar(e, p_pregunta);
    end if;
  end if;
  perform app.recalcular_estado(e.id);
  v_abierto := app.antecedente_abierto(e, p_pregunta);
  r := app.guardado_listo(v_clave, jsonb_build_object('estancia_id', e.id, 'pregunta', p_pregunta,
    'pendiente_id', v_abierto, 'en', clock_timestamp()));
  return r || jsonb_build_object('respuesta', app.antecedente_anotado(e, p_pregunta), 'abierta', v_abierto is not null,
                                 'leido_en', clock_timestamp());
end $$;
comment on function app.fn_deshacer_antecedente(uuid, text, uuid, uuid) is
  'guardado: solo regresa lo que ese guardado reemplazó y sigue siendo suyo; si alguien lo tocó después, no escribe y lo dice';

-- {estancia: [preguntas]} de los pacientes del servicio: crónicas y anticoagulante sin respuesta, con su pregunta abierta
-- o cerrada con «No aplica». Van las dos: el censo se lee aparte, un instante antes o después. Solo lectura.
create function app.antecedentes_sin_contestar() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := case when coalesce(app.ambito(), '') in ('jefe', 'personal') then app.servicio_id() end;
  v_unidad uuid := app.unidad_id();
begin
  if v_servicio is null then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_object_agg(e.id, s.preguntas), '{}')
            from public.estancias e
            cross join lateral (select jsonb_agg(q order by q) as preguntas
                                  from unnest(array['cronicas', 'anticoagulante']) q
                                 where app.antecedente_abierto(e, q) is not null
                                    or app.antecedente_sin_contestar(e, q) is not null) s
           where e.servicio_id = v_servicio and e.unidad_id = v_unidad and e.egreso_en is null
             and s.preguntas is not null);
end $$;

-- Se cambia sobre la vigente (1240): solo de dónde salen los antecedentes del internamiento anterior.
do $$
declare
  v_def text := pg_get_functiondef('app.datos_para_ingreso()'::regprocedure);
  v_nueva text;
begin
  v_nueva := replace(replace(v_def,
    '''comorbilidades'', to_jsonb(prev.comorbilidades),', '''comorbilidades'', prev.cronicas,'),
    '''anticoagulante'', prev.anticoagulante,', '''anticoagulante'', prev.toma,');
  v_nueva := replace(v_nueva, 'select e.id, e.comorbilidades, e.anticoagulante, e.anticoagulante_detalle',
    'select e.id, app.antecedente_anotado(e, ''cronicas'') as cronicas, e.anticoagulante_detalle,
                   jsonb_array_length(app.antecedente_anotado(e, ''anticoagulante'')) > 0 as toma');
  if v_nueva like '%prev.comorbilidades%' or v_nueva like '%prev.anticoagulante,%' or v_nueva not like '%as toma%' then
    raise exception 'app.datos_para_ingreso cambió: revisa sus antecedentes a mano';
  end if;
  execute v_nueva;
end $$;

-- Las listas de lo hecho dicen lo que hay ahora, no la nota: ficha, historial, pase, pendientes de hoy y sus impresos.
do $$
declare
  x record;
  v_def text;
begin
  for x in select * from (values
    ('app.pendiente_historial_json(public.pendientes)', '''cierre_nota'', p.cierre_nota,',
     '''cierre_nota'', app.nota_vigente(p.estancia_id, p.tipo::text, p.cierre_decision::text, p.cierre_nota),'),
    ('app.resultado_de_pendiente(public.pendientes)', 'nullif(trim(p.cierre_nota), '''')',
     'nullif(trim(app.nota_vigente(p.estancia_id, p.tipo::text, p.cierre_decision::text, p.cierre_nota)), '''')'),
    ('app.pendientes_de_hoy_en(timestamptz)', '''nota'', l.cierre_nota,',
     '''nota'', app.nota_vigente(l.estancia_id, l.tipo::text, l.cierre_decision::text, l.cierre_nota),'),
    ('app.pendientes_del_servicio_en(timestamptz)', '''nota'', l.cierre_nota,',
     '''nota'', app.nota_vigente(l.estancia_id, l.tipo::text, l.cierre_decision::text, l.cierre_nota),')
  ) v (funcion, dice, dira) loop
    v_def := pg_get_functiondef(x.funcion::regprocedure);
    if length(v_def) - length(replace(v_def, x.dice, '')) <> length(x.dice) then
      raise exception '% cambió: revisa a mano de dónde sale su nota', x.funcion;
    end if;
    execute replace(v_def, x.dice, x.dira);
  end loop;
end $$;

-- Las notas ya guardadas con la respuesta de entonces, servicio por servicio. No toca quién contestó ni cuándo, la nota
-- anterior queda en la bitácora y una segunda vez no cambia nada.
create function app.antecedente_notas_sin_respuesta(p_servicio uuid) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_cuantas integer;
begin
  update public.pendientes x set cierre_nota = 'Respuesta anotada'
   where x.servicio_id = p_servicio and x.estado = 'resuelto' and x.cierre_decision = 'hecho'
     and x.tipo in ('preguntar_alergias', 'preguntar_cronicas', 'preguntar_anticoagulante')
     and x.cierre_nota <> 'Respuesta anotada';
  get diagnostics v_cuantas = row_count;
  return v_cuantas;
end $$;
do $$
declare
  s uuid;
begin
  for s in select id from public.servicios order by id loop
    perform app.antecedente_notas_sin_respuesta(s);
  end loop;
end $$;

revoke all on function app.antecedente_sin_contestar(public.estancias, text), app.antecedentes_sin_contestar(),
  app.antecedente_abierto(public.estancias, text), app.antecedente_preguntar(public.estancias, text),
  app.antecedente_tocado(public.estancias, text, bigint, text[], text[]),
  app.antecedente_anotado(public.estancias, text),
  app.antecedente_escribir(public.estancias, text, text[], boolean), app.antecedente_tomar(uuid, text),
  app.antecedente_respuesta(text[]), app.antecedente_paciente(public.estancias),
  app.antecedente_servicio(public.estancias, text), app.antecedente_en_palabras(public.estancias, text),
  app.nota_vigente(uuid, text, text, text), app.antecedente_nacido_tocado(public.pendientes),
  app.antecedente_notas_sin_respuesta(uuid),
  app.antecedente_volver_a_pedir(uuid), app.antecedente_ultimo_cambio(public.estancias, text, bigint),
  app.antecedente_en_bitacora(text, jsonb), app.lista_regresar(text[], text[], text[]),
  app.fn_contestar_antecedente(uuid, text, text[], jsonb, uuid, text[], boolean),
  app.fn_deshacer_antecedente(uuid, text, uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_contestar_antecedente(uuid, text, text[], jsonb, uuid, text[], boolean),
  app.fn_deshacer_antecedente(uuid, text, uuid, uuid), app.antecedentes_sin_contestar(),
  app.nota_vigente(uuid, text, text, text)
  to authenticated;
