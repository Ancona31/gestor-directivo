-- 1410 · Piso: alergias, enfermedades crónicas y anticoagulante no se pisan entre dos personas (pedido 2026-12-26-18).
-- NÚMERO PROVISIONAL: 1410 aparta el lugar; se cambia al unir el PR.
-- Origen: docs/propuestas/fase-1-guardados.md § Alergias; Ángel, 25 y 26-dic.
--
--  · app.fn_contestar_antecedente recibe lo VISTO, lo CONFIRMADO y una clave (1308 y 1309). Agregar suma a lo que haya.
--    Quitar, o decir «sin alergias» o «ninguna» cuando ya hay algo, pide confirmar la lista que hay ahora. El
--    anticoagulante es un solo dato: si otra persona ya contestó otra cosa, lo dice y no lo cambia.
--    Agregar suma siempre que la pantalla mande lo visto. Quitar, «ninguna» y el anticoagulante dependen del interruptor
--    «piso»: apagado, guardan como antes. Sin lo visto (versión vieja) todo guarda como antes.
--  · app.fn_deshacer_antecedente (nueva): regresa lo que ESE guardado reemplazó en la base (lo dice la bitácora, no la
--    pantalla), en su mismo lugar de la lista, y conserva lo que otra persona anotó en medio. Si el guardado no cambió
--    nada, no hay qué deshacer. Protege siempre, también con el interruptor apagado: antes no existía.
--  · app.antecedentes_sin_contestar (nueva): crónicas o anticoagulante cuya pregunta se cerró con «No aplica» o se anuló.
--    Nadie la contestó: la pantalla no dice «Ninguna» ni «No toma», y se puede contestar.
--
-- Varias unidades: el servicio sale de la sesión en la primera línea; el paciente, la clave y los pendientes se buscan
-- dentro de él.

-- La última pregunta del ingreso, si se cerró sin respuesta («No aplica», anulada…): su id. Contestar la da por hecha.
create function app.antecedente_sin_contestar(e public.estancias, p_pregunta text) returns uuid
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select u.id
    from (select x.id, x.estado, x.cierre_decision from public.pendientes x
           where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.tipo::text = 'preguntar_' || p_pregunta
           order by x.creado_en desc, exists (select from public.pendientes y where y.anterior_id = x.id), x.id
           limit 1) u
   where u.estado <> 'abierto' and (u.estado = 'cancelado' or u.cierre_decision <> 'hecho')
$$;

-- Lo anotado: null si falta contestar, [] si contestó que no, o la lista. El anticoagulante, con uno solo.
create function app.antecedente_anotado(e public.estancias, p_pregunta text) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case
    when p_pregunta = 'alergias' then
      (select case when cardinality(p.alergias) > 0 or p.sin_alergias_conocidas then to_jsonb(p.alergias) end
         from public.pacientes p where p.id = e.paciente_id and p.unidad_id = e.unidad_id)
    when p_pregunta = 'cronicas' and cardinality(e.comorbilidades) > 0 then to_jsonb(e.comorbilidades)
    when p_pregunta = 'anticoagulante' and e.anticoagulante
      then jsonb_build_array(coalesce(e.anticoagulante_detalle, 'Sin especificar'))
    when exists (select from public.pendientes x
                  where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.estado = 'abierto'
                    and x.tipo::text = 'preguntar_' || p_pregunta) then null
    when app.antecedente_sin_contestar(e, p_pregunta) is not null then null
    else '[]'::jsonb end
$$;

-- Lo escribe donde lo guarda el ingreso y contesta cómo se dice. p_contestada solo importa en alergias sin ninguna.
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
    return case when v_nada then 'Sin alergias conocidas' else 'Alergia: ' || array_to_string(p_lista, ', ') end;
  elsif p_pregunta = 'cronicas' then
    update public.estancias x
       set comorbilidades = p_lista,
           comorbilidad_otra = case when 'otra' = any (p_lista) then x.comorbilidad_otra end
     where x.id = e.id and x.servicio_id = e.servicio_id and x.comorbilidades is distinct from p_lista;
    return case when v_nada then 'Sin enfermedades crónicas' else 'Crónicas: ' || array_to_string(p_lista, ', ') end;
  end if;
  update public.estancias x
     set anticoagulante = not v_nada, anticoagulante_detalle = nullif(p_lista[1], 'Sin especificar')
   where x.id = e.id and x.servicio_id = e.servicio_id
     and (x.anticoagulante, x.anticoagulante_detalle)
         is distinct from (not v_nada, nullif(p_lista[1], 'Sin especificar'));
  return case when v_nada then 'No toma anticoagulante' else 'Toma ' || p_lista[1] end;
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
create function app.fn_contestar_antecedente(
  p_estancia uuid, p_pregunta text, p_respuesta text[],
  p_visto jsonb default null, p_clave uuid default null, p_confirmado text[] default null)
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
  v_ya_estaba boolean;
  v_nota text;
  v_pendiente uuid;
  v_cambio bigint;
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
  if p_visto is not null and not p_visto ? p_pregunta then
    raise exception 'Falta lo que se vio de: %', p_pregunta using errcode = '22023', hint = 'falta_visto';
  end if;

  r := app.guardado_repetido(v_clave, 'antecedente',
    jsonb_build_object('estancia', p_estancia, 'pregunta', p_pregunta, 'respuesta', v_resp));
  if r is not null then
    return r || jsonb_build_object('repetido', true, 'nota', null, 'respuesta', app.antecedente_anotado(e, p_pregunta),
                                   'leido_en', clock_timestamp());
  end if;

  v_antes := app.antecedente_anotado(e, p_pregunta);
  v_hasta := app.antecedente_ultimo_cambio(e, p_pregunta);
  v_ahora := array(select jsonb_array_elements_text(coalesce(v_antes, '[]')));
  v_visto := case when p_visto is not null
    then array(select jsonb_array_elements_text(case when jsonb_typeof(p_visto -> p_pregunta) = 'array'
                                                     then p_visto -> p_pregunta else '[]' end)) end;
  if p_pregunta = 'anticoagulante' then
    perform app.revisar_guardado('piso', 'public.estancias', e.id, p_visto,
      jsonb_build_object(p_pregunta, v_antes), jsonb_build_object(p_pregunta, v_resp),
      '{"anticoagulante": ["anticoagulante", "anticoagulante_detalle"]}');
    v_final := v_resp;
    v_ya_estaba := coalesce(v_antes = to_jsonb(v_resp), false);
  else
    if cardinality(v_resp) > 0 and v_visto <@ v_resp then
      -- Solo agrega: suma siempre, también con el interruptor apagado. Nada de lo que hay se quita.
      v_final := app.mezclar_lista(v_visto, v_ahora, v_resp);
    else
      v_final := app.lista_por_confirmar('piso',
        case p_pregunta when 'alergias' then 'public.pacientes' else 'public.estancias' end,
        case p_pregunta when 'alergias' then e.paciente_id else e.id end,
        p_pregunta, v_visto, v_ahora, v_resp, p_confirmado,
        '{"alergias": ["alergias", "sin_alergias_conocidas"], "cronicas": ["comorbilidades"]}');
    end if;
    -- Cada cosa se queda en su lugar; lo nuevo va al final.
    v_final := array(select u.x from unnest(v_final) with ordinality u(x, i)
                      order by array_position(v_ahora, u.x) nulls last, u.i);
    v_ya_estaba := case when cardinality(v_resp) = 0 then coalesce(v_antes = '[]', false)
      else exists (select from unnest(v_resp) x where not x = any (coalesce(v_visto, '{}')) and x = any (v_ahora)) end;
  end if;
  v_nota := app.antecedente_escribir(e, p_pregunta, v_final);
  if v_antes is distinct from to_jsonb(v_final) then
    v_cambio := app.antecedente_ultimo_cambio(e, p_pregunta, v_hasta);
  end if;
  -- Lo que un «Deshacer» de crónicas quitó vuelve a pedirse: la regla solo nace una vez por ingreso.
  if p_pregunta = 'cronicas' then
    perform app.antecedente_volver_a_pedir(e.id);
  end if;

  select x.id into v_pendiente from public.pendientes x
   where x.estancia_id = e.id and x.servicio_id = v_servicio and x.estado = 'abierto'
     and x.tipo = ('preguntar_' || p_pregunta)::public.tipo_pendiente;
  if v_pendiente is null and p_pregunta <> 'alergias' then
    -- Se había marcado «No aplica» y ahora sí se contesta: la pregunta sigue de aquella y se cierra con la respuesta.
    -- Las alergias no lo necesitan: «sin alergias conocidas» es un dato propio.
    insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, anterior_id, datos,
                                   creado_por)
    select x.unidad_id, x.servicio_id, x.estancia_id, x.tipo, x.descripcion, 'cadena', x.id, x.datos - 'anulado',
           app.personal_actual()
      from public.pendientes x
     where x.id = app.antecedente_sin_contestar(e, p_pregunta) and x.servicio_id = v_servicio
    returning id into v_pendiente;
  end if;
  if v_pendiente is not null then
    -- 0970: la respuesta ya quedó guardada; este cierre sí vale (solo ese pendiente).
    perform set_config('argus.cierre_haciendo', v_pendiente::text || '@' || statement_timestamp()::text, true);
    perform app.fn_decidir_pendiente(v_pendiente, 'hecho', v_nota);
    perform set_config('argus.cierre_haciendo', '', true);
  else
    perform app.antecedente_nota_al_dia(e, p_pregunta, v_nota);
    perform app.recalcular_estado(e.id);
  end if;
  if p_pregunta = 'alergias' and 'Otra' = any (v_final) and not 'Otra' = any (v_ahora)
     and not exists (select from public.pendientes x
                      where x.estancia_id = e.id and x.servicio_id = v_servicio and x.tipo = 'otro'
                        and x.estado = 'abierto' and x.descripcion = 'Especificar la alergia «otra»') then
    perform app.fn_crear_pendiente(e.id, 'otro', 'Especificar la alergia «otra»');
  end if;

  -- Se recuerda solo lo que «Deshacer» necesita: ids, la hora en que tuvo apartado el renglón y tres banderas. Lo que
  -- reemplazó está en la bitácora (cambio_id); aquí no se copian datos del paciente.
  r := app.guardado_listo(v_clave, jsonb_build_object(
    'estancia_id', e.id, 'pregunta', p_pregunta, 'pendiente_id', v_pendiente, 'en', clock_timestamp(),
    'sin_contestar', v_antes is null, 'ya_estaba', v_ya_estaba,
    'cambio_id', v_cambio, 'cambio', v_cambio is not null or v_pendiente is not null));
  return r || jsonb_build_object('nota', v_nota, 'respuesta', to_jsonb(v_final), 'leido_en', clock_timestamp());
end $$;
comment on function app.fn_contestar_antecedente(uuid, text, text[], jsonb, uuid, text[]) is
  'guardado: agregar suma siempre a lo que haya; quitar y el anticoagulante pasan por la regla del interruptor';

-- La nota del cierre dice la lista completa cuando la misma persona sigue agregando.
create function app.antecedente_nota_al_dia(e public.estancias, p_pregunta text, p_nota text) returns void
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  update public.pendientes x set cierre_nota = left(p_nota, 300)
   where x.servicio_id = e.servicio_id and x.cerrado_por = app.personal_actual()
     and x.cierre_decision = 'hecho' and x.cerrado_en > now() - interval '10 minutes'
     and x.cierre_nota is distinct from left(p_nota, 300)
     and x.id = (select y.id from public.pendientes y
                  where y.estancia_id = e.id and y.servicio_id = e.servicio_id
                    and y.tipo = ('preguntar_' || p_pregunta)::public.tipo_pendiente
                  order by y.creado_en desc, y.id limit 1)
$$;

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
         x.datos - 'al_deshacer', app.personal_actual()
    from public.pendientes x
   where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.estado = 'cancelado' and x.datos ? 'al_deshacer'
     and x.tipo::text = any (app.protocolo_tipos_regla(e, false))
     and not exists (select from public.pendientes y where y.anterior_id = x.id)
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
     and k.unidad_id = e.unidad_id and k.operacion = 'U' and k.id > coalesce(p_desde, 0)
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

-- p_deshace: la clave del guardado que se deshace.
create function app.fn_deshacer_antecedente(p_estancia uuid, p_pregunta text, p_deshace uuid, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo uuid := app.personal_actual();
  v_quedo text[];
  v_antes text[];
  e public.estancias;
  g privado.guardados_recibidos;
  r jsonb;
  v_hay jsonb;
  v_ahora text[];
  v_final text[];
  v_alguien boolean;
  v_lo_mismo boolean;
  v_a_preguntar boolean;
  v_nota text;
  v_reabierto uuid;
  c constant jsonb := '{"alergias": ["alergias", "sin_alergias_conocidas"], "cronicas": ["comorbilidades"],
                        "anticoagulante": ["anticoagulante", "anticoagulante_detalle"]}';
begin
  e := app.antecedente_tomar(p_estancia, p_pregunta);
  r := app.guardado_repetido(p_clave, 'deshacer_antecedente',
    jsonb_build_object('estancia', p_estancia, 'pregunta', p_pregunta, 'deshace', p_deshace));
  if r is not null then
    return r || jsonb_build_object('repetido', true, 'respuesta', app.antecedente_anotado(e, p_pregunta),
                                   'leido_en', clock_timestamp());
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
  -- Lo que otra persona guardó después: por la hora en que cada quien tuvo apartado el renglón.
  select coalesce(bool_or(true), false), coalesce(bool_or((x.resultado ->> 'ya_estaba')::boolean), false)
    into v_alguien, v_lo_mismo
    from privado.guardados_recibidos x
   where x.servicio_id = v_servicio and x.creado_en > g.creado_en - interval '10 minutes'
     and x.operacion = 'antecedente' and x.personal_id <> v_yo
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
     and k.registro_id = case p_pregunta when 'alergias' then e.paciente_id else e.id end;
  v_antes := coalesce(v_antes, v_ahora);
  v_quedo := coalesce(v_quedo, v_ahora);
  if p_pregunta = 'anticoagulante' then
    v_final := v_antes;
  else
    v_final := app.lista_regresar(v_antes, v_quedo, v_ahora);
  end if;
  v_a_preguntar := (g.resultado ->> 'sin_contestar')::boolean and cardinality(v_final) = 0;
  -- Ya no está lo que dejó, o regresarlo a «sin preguntar» borraría lo que otra persona contestó.
  if (p_pregunta = 'anticoagulante' and v_hay is distinct from to_jsonb(v_quedo))
     or (v_final = v_ahora and v_antes <> v_quedo)
     or (v_antes = v_quedo and (v_alguien or v_ahora <> v_quedo))
     or (v_a_preguntar and v_alguien) then
    perform app.guardado_choque('dato_cambio',
      case p_pregunta when 'alergias' then 'public.pacientes' else 'public.estancias' end,
      case p_pregunta when 'alergias' then e.paciente_id else e.id end,
      array[p_pregunta], jsonb_build_object(p_pregunta, v_hay), c);
  end if;

  v_nota := app.antecedente_escribir(e, p_pregunta, v_final, not v_a_preguntar);
  if p_pregunta = 'cronicas' and 'otra' = any (v_final) and not 'otra' = any (v_ahora) then
    -- El detalle escrito de «otra» se fue al quitarla: vuelve con ella.
    update public.estancias x set comorbilidad_otra = b.antes ->> 'comorbilidad_otra'
      from (select k.antes from auditoria.cambios k
             where k.tabla = 'public.estancias' and k.registro_id = e.id and k.unidad_id = e.unidad_id
               and 'comorbilidad_otra' = any (k.campos) and k.ocurrido_en >= g.creado_en
             order by k.ocurrido_en desc, k.id desc limit 1) b
     where x.id = e.id and x.servicio_id = v_servicio;
  end if;
  -- Lo que nació con ese guardado (mismo instante) y nadie ha tocado: valoraciones, TSH y «especificar la otra».
  select * into e from public.estancias x where x.id = e.id;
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
     and not exists (select from public.pendiente_solicitudes s where s.pendiente_id = x.id and s.servicio_id = v_servicio)
     and not exists (select from public.pendiente_asignaciones s where s.pendiente_id = x.id and s.servicio_id = v_servicio)
     and not exists (select from public.pendiente_prioridades s where s.pendiente_id = x.id and s.servicio_id = v_servicio)
     and not exists (select from public.valoracion_pedidos s where s.madre_id = x.id and s.servicio_id = v_servicio);
  if v_final <@ v_antes and v_antes <@ v_final and not v_alguien and g.resultado ->> 'pendiente_id' is not null then
    v_reabierto := (app.fn_deshacer_pendiente((g.resultado ->> 'pendiente_id')::uuid) -> 'pendiente' ->> 'id')::uuid;
  else
    perform app.antecedente_nota_al_dia(e, p_pregunta, v_nota);
  end if;
  perform app.recalcular_estado(e.id);
  r := app.guardado_listo(p_clave, jsonb_build_object('estancia_id', e.id, 'pregunta', p_pregunta,
    'pendiente_id', v_reabierto));
  return r || jsonb_build_object('respuesta', app.antecedente_anotado(e, p_pregunta), 'leido_en', clock_timestamp());
end $$;
comment on function app.fn_deshacer_antecedente(uuid, text, uuid, uuid) is
  'guardado: solo regresa lo que reemplazó ese guardado; si otra persona lo cambió o lo confirmó, no escribe y lo dice';

-- {estancia: [preguntas]} de los pacientes del servicio cuya pregunta se cerró sin respuesta. Solo lectura.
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
                                 where app.antecedente_sin_contestar(e, q) is not null) s
           where e.servicio_id = v_servicio and e.unidad_id = v_unidad and e.egreso_en is null
             and s.preguntas is not null);
end $$;

revoke all on function app.antecedente_sin_contestar(public.estancias, text), app.antecedentes_sin_contestar(),
  app.antecedente_anotado(public.estancias, text),
  app.antecedente_escribir(public.estancias, text, text[], boolean), app.antecedente_tomar(uuid, text),
  app.antecedente_respuesta(text[]), app.antecedente_nota_al_dia(public.estancias, text, text),
  app.antecedente_volver_a_pedir(uuid), app.antecedente_ultimo_cambio(public.estancias, text, bigint),
  app.antecedente_en_bitacora(text, jsonb), app.lista_regresar(text[], text[], text[]),
  app.fn_contestar_antecedente(uuid, text, text[], jsonb, uuid, text[]),
  app.fn_deshacer_antecedente(uuid, text, uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_contestar_antecedente(uuid, text, text[], jsonb, uuid, text[]),
  app.fn_deshacer_antecedente(uuid, text, uuid, uuid), app.antecedentes_sin_contestar()
  to authenticated;
