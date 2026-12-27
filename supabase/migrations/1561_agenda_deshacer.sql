-- Agenda del servicio: «Deshacer» una ausencia quitada (PR 3 del pedido 117). Número provisional.
-- Quitar una ausencia suelta a los suplentes de guardia que ya no hacen falta. Ahora contesta qué había (la persona,
-- los datos y esos suplentes) para que «Deshacer» lo regrese completo con app.fn_guardar_ausencia.

create or replace function app.fn_quitar_ausencia(p_id uuid, p_visto jsonb default null, p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  a public.ausentismos;
  v_previo jsonb;
  v_guardias jsonb;
begin
  v_previo := app.guardado_repetido(p_clave, 'quitar_ausencia', jsonb_build_object('id', p_id, 'visto', p_visto));
  if v_previo is not null then
    return v_previo;
  end if;
  select * into a from public.ausentismos x
   where x.id = p_id and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id for update;
  if not found then
    raise exception 'Esa ausencia no existe' using errcode = 'P0002';
  end if;
  -- Ya la había quitado otra persona: no hay nada propio que deshacer.
  if a.anulado_en is not null then
    return app.guardado_listo(p_clave, jsonb_build_object('id', a.id));
  end if;
  perform app.agenda_revisar_quitar('public.ausentismos', a.id, p_visto, app.agenda_ausencia_datos(a),
                                    '{"suplente": ["suplente_id"], "cubre": ["cubre_dias"]}');
  -- Por día, como agenda_soltar_suplentes: nadie los cambia entre lo que se contesta y lo que se suelta.
  perform 1 from public.suplencias_guardia s
    where s.servicio_id = j.servicio_id and s.dia between a.desde and a.hasta order by s.dia for update;
  select coalesce(jsonb_object_agg(s.dia, s.residente_id), '{}') into v_guardias from public.suplencias_guardia s
   where s.servicio_id = j.servicio_id and s.dia between a.desde and a.hasta and s.residente_id is not null;
  update public.ausentismos x set anulado_en = now() where x.id = a.id and x.servicio_id = j.servicio_id;
  perform app.agenda_soltar_suplentes(j, a.desde, a.hasta);
  select coalesce(jsonb_object_agg(g.key, g.value), '{}') into v_guardias from jsonb_each(v_guardias) g
   where not exists (select from public.suplencias_guardia s
                      where s.servicio_id = j.servicio_id and s.dia = g.key::date and s.residente_id is not null);
  return app.guardado_listo(p_clave, jsonb_build_object(
    'id', a.id, 'persona', a.personal_id, 'datos', app.agenda_ausencia_datos(a), 'guardias', v_guardias));
end $$;

-- «Deshacer» de un evento. Sin día: regresa el que se quitó, con los días que ya le faltaban. Con día: ese día vuelve a
-- su serie y, si nació un evento aparte (p_aparte), se quita; p_visto es cómo quedó el aparte.
create function app.fn_regresar_evento(p_id uuid, p_dia date default null, p_aparte uuid default null, p_visto jsonb default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  e public.eventos_servicio;
  a public.eventos_servicio;
begin
  -- Siempre en el mismo orden: dos a la vez se esperan, no se traban.
  perform 1 from public.eventos_servicio x
    where x.id in (p_id, p_aparte) and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id order by x.id for update;
  select * into e from public.eventos_servicio x
   where x.id = p_id and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id;
  if not found or (p_dia is not null and e.anulado_en is not null) then
    raise exception 'Ese evento no existe' using errcode = 'P0002';
  end if;
  if p_dia is null then
    update public.eventos_servicio x set anulado_en = null where x.id = e.id and x.servicio_id = j.servicio_id;
    return jsonb_build_object('id', e.id);
  end if;
  if p_aparte is not null then
    select * into a from public.eventos_servicio x
     where x.id = p_aparte and x.id <> e.id and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id;
    if not found then
      raise exception 'Ese evento no existe' using errcode = 'P0002';
    end if;
    if a.anulado_en is null then
      perform app.agenda_revisar_quitar('public.eventos_servicio', a.id, p_visto, app.agenda_evento_datos(a));
      update public.eventos_servicio x set anulado_en = now() where x.id = a.id and x.servicio_id = j.servicio_id;
    end if;
  end if;
  update public.eventos_servicio x set sin_dias = array_remove(x.sin_dias, p_dia)
   where x.id = e.id and x.servicio_id = j.servicio_id;
  return jsonb_build_object('id', e.id);
end $$;
comment on function app.fn_regresar_evento(uuid, date, uuid, jsonb) is
  'guardado: el evento aparte se compara con lo que se vio; regresar dos veces es lo mismo';
revoke all on function app.fn_regresar_evento(uuid, date, uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function app.fn_regresar_evento(uuid, date, uuid, jsonb) to authenticated;
