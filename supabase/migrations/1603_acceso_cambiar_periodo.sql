-- 1603 · Acceso: la ficha cambia el periodo completo de la rotación (primer y último día), o regresa al residente a planta.
-- Origen: PEDIDO 2026-12-27-120, cuarta vuelta aprobada por Ángel el 27-dic; docs/estado/modulos/acceso.md.
--
-- · fn_cambiar_periodo compara y guarda los tres datos juntos: rotante, primer día y último día. fn_cambiar_rotacion queda
--   para las pantallas que solo enseñan el último día.
-- · Su primer día nuevo no se encima con una rotación anterior, ni lo deja fuera de una guardia: la suya de hoy o las que suple.
-- · Quien ya terminó no cambia sus fechas: vuelve con fn_reactivar_rotacion, que guarda su periodo anterior.
-- · Si todavía no entra a su guardia, la guardia lo espera a su primer día. Quien ya está en una no puede empezar después de hoy.
--
-- Varias unidades: el servicio sale de la sesión; el día, del reloj de su hospital.
create function app.fn_cambiar_periodo(p_residente uuid, p_rotante boolean, p_inicio date, p_fin date,
                                       p_visto jsonb default null, p_clave uuid default null)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  v_columnas constant jsonb := '{"rotacion": ["rotante", "inicio_rotacion", "fin_rotacion"]}';
  v_nuevo jsonb := jsonb_build_object('rotacion', jsonb_build_object(
    'rotante', coalesce(p_rotante, false), 'inicio', p_inicio, 'fin', p_fin));
  v_ahora jsonb;
  v_previo jsonb;
  v_hoy date := app.hoy_del_servicio(j.servicio_id);
  v_dia date := app.dia_de_guardia_de(j.servicio_id, now());
  r public.residentes;
  g public.guardia_asignaciones;
begin
  v_previo := app.guardado_repetido(p_clave, 'cambiar_periodo', jsonb_build_object(
    'residente', p_residente, 'nuevo', v_nuevo, 'visto', p_visto));
  select * into r from public.residentes x
   where x.personal_id = p_residente and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id
     for no key update;
  if not found or not exists (select from public.personal p
                               where p.id = p_residente and p.servicio_id = j.servicio_id and p.activo) then
    raise exception 'Ese residente no está activo en el servicio' using errcode = 'P0002';
  end if;
  v_ahora := app.rotacion_como_esta(r) - 'guardia';
  if v_previo is not null then
    perform app.revisar_repetido('public.residentes', p_residente, v_ahora, v_nuevo, v_columnas);
    return v_previo;
  end if;
  if app.revisar_guardado('acceso', 'public.residentes', p_residente, p_visto, v_ahora, v_nuevo, v_columnas) = 'igual' then
    return app.guardado_listo(p_clave, v_ahora -> 'rotacion' || '{"igual": true}');
  end if;
  if r.fin_rotacion < v_hoy then
    raise exception 'Su rotación ya terminó' using errcode = '22023', hint = 'ya_termino';
  end if;
  if (not coalesce(p_rotante, false) and (p_inicio is not null or p_fin is not null))
     or (p_inicio is not null and p_fin is null) or p_fin < p_inicio or p_fin < v_hoy then
    raise exception 'El periodo de la rotación no es válido' using errcode = '22023', hint = 'periodo';
  end if;
  -- Solo si cambia: quien ya tenía ese primer día puede mover el último.
  if coalesce(p_rotante, false) and (p_inicio is distinct from r.inicio_rotacion or not r.rotante) then
    -- Sin ninguna fecha no hay nada que encimar: así vuelve, al deshacer, quien no las tenía.
    if (p_inicio is not null or p_fin is not null) and exists (
      select from public.rotaciones_residente x
       where x.residente_id = p_residente and x.servicio_id = j.servicio_id and x.anulado_en is null
         and x.fin >= coalesce(p_inicio, '-infinity')) then
      raise exception 'Se encima con una rotación anterior' using errcode = '22023', hint = 'encimada';
    end if;
    if p_inicio > v_hoy and exists (select from public.guardia_asignaciones a
                                     where a.residente_id = p_residente and a.servicio_id = j.servicio_id and a.anulado_en is null
                                       and a.desde <= v_dia and (a.hasta is null or a.hasta >= v_dia)) then
      raise exception 'Ya está en una guardia' using errcode = '22023', hint = 'ya_en_guardia';
    end if;
    -- Solo las suplencias que la agenda enseña: si ya no falta nadie, ese día no lo espera.
    if p_inicio > v_hoy and exists (
      select from public.suplencias_guardia s
       where s.residente_id = p_residente and s.servicio_id = j.servicio_id and s.dia >= v_dia and s.dia < p_inicio
         and app.agenda_guardia(j.servicio_id, s.dia, '{}', false) #>> '{suplente,id}' = p_residente::text) then
      raise exception 'Suple una guardia antes de ese día' using errcode = '22023', hint = 'suple_antes';
    end if;
  end if;

  -- La guardia que le espera entra con él: se recorre si empieza después, y se adelanta si lo esperaba a su primer día.
  for g in
    update public.guardia_asignaciones x set anulado_en = now()
     where x.residente_id = p_residente and x.servicio_id = j.servicio_id and x.anulado_en is null and x.desde > v_dia
       and (x.desde < p_inicio or (x.desde = r.inicio_rotacion and x.desde <> greatest(v_dia + 1, p_inicio)))
    returning x.*
  loop
    -- Sin renglón si acababa antes de su primer día.
    insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde, hasta)
    select g.unidad_id, g.servicio_id, g.residente_id, g.guardia_id, greatest(v_dia + 1, p_inicio), g.hasta
     where g.hasta is null or g.hasta >= greatest(v_dia + 1, p_inicio);
  end loop;
  update public.residentes x set rotante = coalesce(p_rotante, false), inicio_rotacion = p_inicio, fin_rotacion = p_fin
   where x.personal_id = p_residente and x.servicio_id = j.servicio_id;
  return app.guardado_listo(p_clave, v_ahora -> 'rotacion' || '{"igual": false}');
end $$;
comment on function app.fn_cambiar_periodo(uuid, boolean, date, date, jsonb, uuid) is
  'guardado: compara {"rotacion": {"rotante", "inicio", "fin"}} (p_visto); p_clave evita repetirlo. Devuelve lo que había.';
revoke all on function app.fn_cambiar_periodo(uuid, boolean, date, date, jsonb, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_cambiar_periodo(uuid, boolean, date, date, jsonb, uuid) to authenticated;
