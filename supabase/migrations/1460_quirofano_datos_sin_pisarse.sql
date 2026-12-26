-- 1460 · Quirófano: cirujano, sangre y notas ya no se pisan (fase 1 de guardados; docs/propuestas/fase-1-guardados.md).
--
-- Antes: Ana pone cirujano y nota; Beto, con la ficha abierta desde antes, pone sangre, y se borra lo de Ana. La
-- pantalla mandaba los tres datos y la versión que mandaba es de otra tabla (la programación).
--
--  · p_visto: {dato: lo que se vio al abrir}, SOLO de los datos que la persona tocó («cirujano», «sangre», «notas»).
--    Con quirófano protegido solo se guardan esos; si otro ya cambió uno, se rechaza con lo que hay, quién y cuándo.
--    Tampoco cuenta la versión de la programación: que la muevan de lugar no choca con sus datos.
--  · p_clave: repetir el mismo guardado por mala señal contesta lo mismo, sin guardar otra vez.
--  · Sin p_visto (pantalla de antes) o con el interruptor apagado: los tres datos se reemplazan, como hasta ahora.
--
-- Varias unidades: la unidad y el servicio salen de la sesión (app.ms_contexto); la programación de otro servicio
-- contesta «no encontrada» antes de comparar nada.

-- Quien modera con su cuenta, sin ser jefe ni suplente y sin sesión de dispositivo, aún no tiene ámbito en la regla común
-- (app.guardado_ambito, de Base) y sus piezas lo rechazan, aun con el interruptor apagado. Mientras Base lo agrega, lo de
-- esa persona se guarda como antes: sin comparar y sin clave. Internas; las usan todas las piezas de Quirófano.
create function app.quirofano_con_regla() returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select (app.sesion()).id is not null or (app.jefe()).id is not null
$$;
create function app.quirofano_protegido() returns boolean
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if not app.quirofano_con_regla() then
    return false;
  end if;
  return app.guardados_protegidos('quirofano');
end $$;
create function app.quirofano_repetido(p_clave uuid, p_operacion text, p_datos jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_clave is null or not app.quirofano_con_regla() then
    return null;
  end if;
  return app.guardado_repetido(p_clave, p_operacion, p_datos);
end $$;
create function app.quirofano_listo(p_clave uuid, p_resultado jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_clave is null or not app.quirofano_con_regla() then
    return p_resultado;
  end if;
  return app.guardado_listo(p_clave, p_resultado);
end $$;
revoke all on function app.quirofano_con_regla(), app.quirofano_protegido(), app.quirofano_repetido(uuid, text, jsonb),
  app.quirofano_listo(uuid, jsonb) from public, anon, authenticated, service_role;

-- Parámetros nuevos: se quita la firma anterior para que no queden dos con el mismo nombre.
drop function app.fn_ms_datos(uuid, integer, uuid, jsonb, text);

create function app.fn_ms_datos(
  p_programacion uuid, p_version integer, p_cirujano uuid default null, p_sangre jsonb default null,
  p_notas text default null, p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.ms_contexto();
  v_servicio uuid := (c ->> 'servicio')::uuid;
  v_notas text := nullif(btrim(coalesce(p_notas, '')), '');
  v_paquetes smallint;
  v_tipo text;
  v_protegido boolean;
  v_toca text[] := '{cirujano,sangre,notas}';
  v_nuevo jsonb;
  v_repetido jsonb;
  p public.programaciones_quirofano;
  x public.cirugias;
begin
  perform app.ms_exigir_programar(c);
  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object' or p_visto - v_toca <> '{}') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  v_repetido := app.quirofano_repetido(p_clave, 'ms_datos', jsonb_build_object(
    'programacion', p_programacion, 'cirujano', p_cirujano, 'sangre', p_sangre, 'notas', v_notas,
    'toca', case when p_visto is not null then (select jsonb_agg(k order by k) from jsonb_object_keys(p_visto) k) end));
  if v_repetido is not null then
    return v_repetido || '{"repetido": true}';
  end if;
  v_protegido := p_visto is not null and app.quirofano_protegido();
  if v_protegido then
    v_toca := array(select jsonb_object_keys(p_visto));
  end if;
  p := app.ms_tomar(c, p_programacion, case when not v_protegido then p_version end);
  if p.fecha < app.hoy_de_la_unidad(p.unidad_id) then
    raise exception 'Esa cirugía ya pasó' using errcode = 'P0001', hint = 'pasado';
  end if;
  select * into x from public.cirugias k where k.id = p.cirugia_id and k.servicio_id = v_servicio for update;
  if 'notas' = any (v_toca) and length(coalesce(v_notas, '')) > 500 then
    raise exception 'Las notas caben en 500 letras' using errcode = '22023';
  end if;
  if 'cirujano' = any (v_toca) and p_cirujano is not null and p_cirujano is distinct from x.cirujano_id
     and not exists (select from public.personal k where k.id = p_cirujano and k.servicio_id = v_servicio and k.activo) then
    raise exception 'Ese cirujano no es del servicio' using errcode = '22023';
  end if;
  if 'sangre' = any (v_toca) and p_sangre is not null and jsonb_typeof(p_sangre) = 'object' then
    if coalesce(p_sangre ->> 'paquetes', '') !~ '^[0-9]{1,2}$' then
      raise exception 'Revisa los paquetes de sangre (1 a 10) y el tipo' using errcode = '22023', hint = 'sangre';
    end if;
    v_paquetes := (p_sangre ->> 'paquetes')::smallint;
    v_tipo := coalesce(nullif(p_sangre ->> 'tipo', ''), 'sin_tipificar');
    if v_paquetes not between 1 and 10
       or v_tipo not in ('O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'sin_tipificar') then
      raise exception 'Revisa los paquetes de sangre (1 a 10) y el tipo' using errcode = '22023', hint = 'sangre';
    end if;
  end if;
  if v_protegido then
    select coalesce(jsonb_object_agg(k.key, k.value), '{}') into v_nuevo
      from jsonb_each(jsonb_build_object(
             'cirujano', p_cirujano, 'notas', v_notas,
             'sangre', case when v_paquetes is not null
                            then jsonb_build_object('paquetes', v_paquetes, 'tipo', v_tipo) end)) k
     where k.key = any (v_toca);
    if app.revisar_guardado('quirofano', 'public.cirugias', x.id, p_visto,
         jsonb_build_object('cirujano', x.cirujano_id, 'notas', x.notas,
           'sangre', case when x.sangre_paquetes is not null
                          then jsonb_build_object('paquetes', x.sangre_paquetes, 'tipo', x.sangre_tipo) end),
         v_nuevo,
         '{"cirujano": ["cirujano_id"], "sangre": ["sangre_paquetes", "sangre_tipo"]}') = 'igual' then
      v_toca := '{}';
    end if;
  end if;
  if cardinality(v_toca) > 0 then
    update public.cirugias k
       set cirujano_id = case when 'cirujano' = any (v_toca) then p_cirujano else k.cirujano_id end,
           sangre_paquetes = case when 'sangre' = any (v_toca) then v_paquetes else k.sangre_paquetes end,
           sangre_tipo = case when 'sangre' = any (v_toca) then v_tipo else k.sangre_tipo end,
           notas = case when 'notas' = any (v_toca) then v_notas else k.notas end
     where k.id = x.id and k.servicio_id = v_servicio;
  end if;
  return app.quirofano_listo(p_clave, app.ms_respuesta(p, '[]'::jsonb, false));
end $$;

revoke all on function app.fn_ms_datos(uuid, integer, uuid, jsonb, text, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_ms_datos(uuid, integer, uuid, jsonb, text, jsonb, uuid) to authenticated;
