-- 0310 · Las preguntas del ingreso se cierran con su respuesta (defecto D1 de la mesa de Piso,
-- docs/propuestas/mesa/02-piso.md y docs/estado/reportes/d0-defectos-piso.md).
--
-- Antes: «Preguntar alergias», «Preguntar enfermedades crónicas» y «Preguntar si toma
-- anticoagulante» se palomeaban con fn_resolver_pendiente sin anotar nada; la ficha seguía
-- diciendo «Alergias sin preguntar» y el pendiente ya no existía. No había manera de anotar la
-- respuesta después del ingreso: desde 0250 authenticated no escribe directo en pacientes ni en
-- estancias, y ninguna función lo hacía fuera de fn_ingresar_paciente.
--
-- app.fn_contestar_antecedente guarda la respuesta DONDE LA GUARDA EL INGRESO y, en la misma
-- operación, cierra el pendiente de esa pregunta (si está abierto) como «hecho» con la respuesta
-- de nota:
--   alergias        pacientes.alergias y pacientes.sin_alergias_conocidas ([] = sin alergias
--                   conocidas). «Otra» deja «Especificar la alergia «otra»», igual que el ingreso.
--   cronicas        estancias.comorbilidades ([] = ninguna). El disparador censo_estancia_despues
--                   (0041) crea VPO, VPA y TSH si la respuesta lo pide, igual que al ingresar.
--   anticoagulante  estancias.anticoagulante y anticoagulante_detalle ([] = no toma; un elemento
--                   = cuál toma).
-- La respuesta reemplaza lo anotado (sirve también para contestar una pregunta que se cerró sin
-- respuesta antes de este cambio: la ficha sigue diciendo «sin preguntar» y ofrece contestarla).
--
-- Reglas del repo: el servicio sale de la sesión (app.exigir_captura) en la primera línea; la
-- estancia se toma con app.censo_tomar_estancia (filtra por ese servicio y exige que siga
-- internada); el paciente se toca solo a través de esa estancia y dentro de su misma unidad. Sin
-- tablas nuevas, sin escrituras directas, sin delete. El cierre del pendiente pasa por
-- app.fn_decidir_pendiente (recalcula el estado). Datos existentes: no se tocan.

create or replace function app.fn_contestar_antecedente(
  p_estancia uuid, p_pregunta text, p_respuesta text[]
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
  v_resp text[];
  v_tipo public.tipo_pendiente;
  v_nota text;
  v_pendiente uuid;
  n integer;
begin
  if p_pregunta is null or p_pregunta not in ('alergias', 'cronicas', 'anticoagulante') then
    raise exception 'Pregunta no reconocida' using errcode = '22023';
  end if;
  if p_respuesta is null then
    raise exception 'Falta la respuesta' using errcode = '22023';
  end if;
  if cardinality(p_respuesta) > 12
     or exists (select from unnest(p_respuesta) a where a is null or a ~ '[[:cntrl:]]' or length(a) > 60) then
    raise exception 'Respuesta inválida' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct x order by x), '{}') into v_resp
    from (select regexp_replace(trim(a), '\s+', ' ', 'g') x from unnest(p_respuesta) a) s
   where x <> '';

  e := app.censo_tomar_estancia(p_estancia);
  if e.servicio_id <> v_servicio then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;

  if p_pregunta = 'alergias' then
    update public.pacientes p
       set alergias = v_resp, sin_alergias_conocidas = cardinality(v_resp) = 0
     where p.id = e.paciente_id and p.unidad_id = e.unidad_id;
    get diagnostics n = row_count;
    if n = 0 then
      raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
    end if;
    v_nota := case when cardinality(v_resp) = 0 then 'Sin alergias conocidas'
                   else 'Alergia: ' || array_to_string(v_resp, ', ') end;
  elsif p_pregunta = 'cronicas' then
    if not v_resp <@ array['hipertension', 'diabetes', 'tiroides', 'cardiopatia', 'otra'] then
      raise exception 'Enfermedad crónica no reconocida' using errcode = '22023';
    end if;
    update public.estancias set comorbilidades = v_resp where id = e.id;
    v_nota := case when cardinality(v_resp) = 0 then 'Sin enfermedades crónicas'
                   else 'Crónicas: ' || array_to_string(v_resp, ', ') end;
  else
    if cardinality(v_resp) > 1 then
      raise exception 'Elige un solo anticoagulante' using errcode = '22023';
    end if;
    update public.estancias
       set anticoagulante = cardinality(v_resp) = 1, anticoagulante_detalle = v_resp[1]
     where id = e.id;
    v_nota := case when cardinality(v_resp) = 0 then 'No toma anticoagulante'
                   else 'Toma ' || v_resp[1] end;
  end if;

  v_tipo := ('preguntar_' || p_pregunta)::public.tipo_pendiente;
  select x.id into v_pendiente from public.pendientes x
   where x.estancia_id = e.id and x.servicio_id = v_servicio and x.tipo = v_tipo and x.estado = 'abierto';
  if v_pendiente is not null then
    perform app.fn_decidir_pendiente(v_pendiente, 'hecho', v_nota);
  else
    perform app.recalcular_estado(e.id);
  end if;
  if p_pregunta = 'alergias' and 'Otra' = any (v_resp)
     and not exists (select from public.pendientes x
                      where x.estancia_id = e.id and x.servicio_id = v_servicio and x.tipo = 'otro'
                        and x.estado = 'abierto' and x.descripcion = 'Especificar la alergia «otra»') then
    perform app.fn_crear_pendiente(e.id, 'otro', 'Especificar la alergia «otra»');
  end if;

  return jsonb_build_object('pendiente_id', v_pendiente, 'nota', v_nota, 'respuesta', to_jsonb(v_resp));
end $$;

revoke all on function app.fn_contestar_antecedente(uuid, text, text[]) from public, anon;
grant execute on function app.fn_contestar_antecedente(uuid, text, text[]) to authenticated;
