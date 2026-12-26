-- 1322 · Acceso: los días de quirófano o de consulta de una persona se guardan en una sola operación, con la regla común.
-- Origen: docs/propuestas/fase-1-guardados.md §3; las piezas son 1308 y 1309.
--
-- app.fn_guardar_dias: da de alta los días nuevos y anula los que se quitaron; entran todos o ninguno. La llama el jefe
-- o su suplente vigente, para una persona de su servicio.
--  · p_visto: {"dias": [1, 3]}, los que estaban marcados al abrir. Se aplica solo lo que la persona agregó y quitó a la
--    lista de ahora; no choca. Sin p_visto, quedan los que manda.
--  · p_clave: repetir el mismo envío contesta lo mismo sin guardar otra vez.
--  · Contesta los días que había y los que quedaron: «Deshacer» manda los primeros, con los segundos como lo visto.
-- Varias unidades: la unidad y el servicio salen de la sesión.

create function app.fn_guardar_dias(
  p_persona uuid, p_actividad public.actividad_semanal, p_dias integer[], p_visto jsonb default null,
  p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  v_dias integer[] := array(select distinct d from unnest(p_dias) d order by d);
  v_visto text[];
  v_antes integer[];
  v_previo jsonb;
begin
  if p_dias is null or p_actividad is null or exists (select from unnest(p_dias) d where d is null or d not between 1 and 7) then
    raise exception 'Días no válidos' using errcode = '22023';
  end if;
  if p_visto is not null then
    if jsonb_typeof(p_visto -> 'dias') is distinct from 'array' then
      raise exception 'Falta lo que se vio de: dias' using errcode = '22023', hint = 'falta_visto';
    end if;
    v_visto := array(select jsonb_array_elements_text(p_visto -> 'dias'));
  end if;
  v_previo := app.guardado_repetido(p_clave, 'dias', jsonb_build_object(
    'persona', p_persona, 'actividad', p_actividad, 'dias', v_dias, 'visto', p_visto));
  if v_previo is not null then
    return v_previo;
  end if;
  -- El renglón de la persona pone en fila a quienes cambian sus días a la vez.
  perform from public.personal p
   where p.id = p_persona and p.servicio_id = j.servicio_id and p.unidad_id = j.unidad_id for no key update;
  if not found then
    raise exception 'Esa persona no es del servicio' using errcode = 'P0002';
  end if;
  v_antes := array(select a.dia_semana from public.asignaciones_semanales a
                    where a.personal_id = p_persona and a.actividad = p_actividad and a.anulado_en is null
                    order by a.dia_semana);
  v_dias := array(select d::integer from unnest(app.lista_protegida('acceso', v_visto, v_antes::text[], v_dias::text[])) d
                   order by d);
  update public.asignaciones_semanales a set anulado_en = now()
   where a.personal_id = p_persona and a.actividad = p_actividad and a.anulado_en is null
     and a.dia_semana <> all (v_dias);
  insert into public.asignaciones_semanales (unidad_id, servicio_id, personal_id, dia_semana, actividad)
  select j.unidad_id, j.servicio_id, p_persona, d, p_actividad from unnest(v_dias) d where d <> all (v_antes);
  return app.guardado_listo(p_clave, jsonb_build_object('anteriores', v_antes, 'quedaron', v_dias));
end $$;

revoke all on function app.fn_guardar_dias(uuid, public.actividad_semanal, integer[], jsonb, uuid)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_guardar_dias(uuid, public.actividad_semanal, integer[], jsonb, uuid) to authenticated;
