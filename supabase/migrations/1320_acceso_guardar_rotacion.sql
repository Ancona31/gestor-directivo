-- 1320 · Acceso: la rotación y el fin de acceso de un residente se guardan con la regla «esto es lo que vi».
-- Origen: docs/propuestas/fase-1-guardados.md §3; las piezas son 1308 y 1309.
--
-- app.fn_cambiar_rotacion: de planta, o rotante con o sin fecha de fin (con fecha siempre es rotante). La llama el
-- jefe o su suplente vigente, para un residente de su servicio.
--  · p_visto: {"rotacion": {"rotante": …, "fin": …}}, lo que decía al abrir. Las dos cosas son un solo dato: se eligen
--    juntas. Si la pantalla solo enseña la fecha, manda solo "fin". Sin p_visto, queda lo último.
--  · p_clave: repetir el mismo envío contesta lo mismo sin guardar otra vez.
--  · Contesta lo que había antes (para «Deshacer») y si ya estaba así.
-- Varias unidades: la unidad y el servicio salen de la sesión.

create function app.fn_cambiar_rotacion(
  p_residente uuid, p_rotante boolean, p_fin date, p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  v_rotante boolean := coalesce(p_rotante, false) or p_fin is not null;
  v_nuevo jsonb := jsonb_build_object('rotante', v_rotante, 'fin', p_fin);
  v_ahora jsonb;
  v_previo jsonb;
  v_igual boolean := false;
  r public.residentes;
begin
  v_previo := app.guardado_repetido(p_clave, 'rotacion', jsonb_build_object(
    'residente', p_residente, 'nuevo', v_nuevo, 'visto', p_visto));
  if v_previo is not null then
    return v_previo;
  end if;
  select * into r from public.residentes x
   where x.personal_id = p_residente and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id
     for no key update;
  if not found then
    raise exception 'Ese residente no es del servicio' using errcode = 'P0002';
  end if;
  v_ahora := jsonb_build_object('rotante', r.rotante, 'fin', r.fin_rotacion);
  if p_visto is not null then
    if not coalesce(p_visto -> 'rotacion' ? 'fin', false) then
      raise exception 'Falta lo que se vio de: rotacion' using errcode = '22023', hint = 'falta_visto';
    end if;
    -- Lo que la pantalla no enseñaba no se compara.
    v_igual := app.revisar_guardado('acceso', 'public.residentes', p_residente, p_visto,
      jsonb_build_object('rotacion', case when p_visto -> 'rotacion' ? 'rotante' then v_ahora else v_ahora - 'rotante' end),
      jsonb_build_object('rotacion', case when p_visto -> 'rotacion' ? 'rotante' then v_nuevo else v_nuevo - 'rotante' end),
      '{"rotacion": ["rotante", "fin_rotacion"]}') = 'igual';
    -- En su propio paso, para que la revisión corra siempre.
    v_igual := v_igual and v_ahora = v_nuevo;
  end if;
  if not v_igual then
    update public.residentes x set rotante = v_rotante, fin_rotacion = p_fin where x.personal_id = p_residente;
  end if;
  return app.guardado_listo(p_clave, v_ahora || jsonb_build_object('igual', v_igual));
end $$;

revoke all on function app.fn_cambiar_rotacion(uuid, boolean, date, jsonb, uuid)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_cambiar_rotacion(uuid, boolean, date, jsonb, uuid) to authenticated;
