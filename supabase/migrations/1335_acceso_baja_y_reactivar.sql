-- 1335 · Acceso: dar de baja y reactivar, cada una en un solo paso de la base. Origen:
-- docs/propuestas/fase-1-guardados.md §3. Sustituyen la escritura directa de 0250.
--
--  · app.fn_baja_persona: sale de la lista de nombres y del rol, y se cierran sus accesos (disparadores de 0050, 0171 y
--    0801). Contesta el lugar que tenía en el rol, para «Deshacer».
--  · app.fn_reactivar_persona: vuelve a la lista. Con p_lugar, el médico de base regresa a ese lugar del rol si sigue
--    libre; si no, al final. Todo o nada.
--  · Las dos contestan {igual, lugar}; «igual»: ya estaba así, y no se escribe ni se mueve el rol.
--  · No llevan p_visto: activo o de baja no puede chocar (o sigue como se vio, o ya está como se quiere) y lo que otra
--    persona haya cambiado en otro dato se queda. p_clave: repetir el mismo envío contesta lo mismo.
-- Quién puede, igual que en 1310: el titular o su suplente vigente, a médicos de base y residentes; a un jefe, solo un
-- titular, y el servicio no se queda sin jefe (app.conservar_jefe).
-- Varias unidades: la unidad y el servicio salen de la sesión.

-- El último cambio de activo a baja, o al revés, de una persona: con él, «Deshacer» sabe si después lo cambió alguien.
create function app.cambio_de_activo(p_persona uuid) returns bigint
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select max(b.id) from auditoria.cambios b
   where b.tabla = 'public.personal' and b.registro_id = p_persona and b.campos && '{activo}'
$$;

-- «Deshacer» (p_cambio: el cambio que se deshace) solo vale mientras ese siga siendo el último.
create function app.revisar_cambio_de_activo(p_persona uuid, p_cambio bigint) returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_cambio is not null and p_cambio is distinct from app.cambio_de_activo(p_persona) then
    raise exception 'Alguien cambió a esta persona' using errcode = 'PT409', hint = 'conflicto_version';
  end if;
end $$;

create function app.fn_baja_persona(p_persona uuid, p_clave uuid default null, p_cambio bigint default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  p public.personal;
  v_previo jsonb;
  v_lugar smallint;
begin
  v_previo := app.guardado_repetido(p_clave, 'baja', jsonb_build_object('persona', p_persona, 'cambio', p_cambio));
  if v_previo is not null then
    return v_previo;
  end if;
  -- El mismo candado del rol y del alta, antes que las personas.
  perform from public.servicios s where s.id = j.servicio_id for no key update;
  p := app.persona_de_la_jefatura(j, p_persona);
  perform app.revisar_cambio_de_activo(p.id, p_cambio);
  if p.activo then
    select m.orden_rol into v_lugar from public.medicos_base m where m.personal_id = p.id for update;
  end if;
  -- Se contesta antes de escribir: quien se da de baja a sí mismo ya no tiene sesión después.
  if p.activo then
    update public.personal x set activo = false where x.id = p.id;
  end if;
  v_previo := jsonb_build_object('igual', not p.activo, 'lugar', v_lugar, 'cambio', app.cambio_de_activo(p.id));
  -- Sin app.guardado_listo: quien se da de baja a sí mismo ya no tiene sesión en este punto.
  update privado.guardados_recibidos g set resultado = v_previo
   where g.servicio_id = j.servicio_id and g.clave = p_clave;
  return v_previo;
end $$;
comment on function app.fn_baja_persona(uuid, uuid, bigint) is
  'guardado: de baja o activo no choca; si ya estaba de baja no escribe, y no toca ningún otro dato';

create function app.fn_reactivar_persona(
  p_persona uuid, p_lugar smallint default null, p_clave uuid default null, p_cambio bigint default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefatura_de_la_sesion();
  p public.personal;
  v_previo jsonb;
  v_lugar smallint := p_lugar;
begin
  v_previo := app.guardado_repetido(p_clave, 'reactivar', jsonb_build_object(
    'persona', p_persona, 'lugar', p_lugar, 'cambio', p_cambio));
  if v_previo is not null then
    return v_previo;
  end if;
  perform from public.servicios s where s.id = j.servicio_id for no key update;
  p := app.persona_de_la_jefatura(j, p_persona);
  perform app.revisar_cambio_de_activo(p.id, p_cambio);
  if p.activo then
    return app.guardado_listo(p_clave, '{"igual": true, "lugar": null}');
  end if;
  if p.tipo <> 'medico_base' then
    v_lugar := null;
  elsif exists (select from public.medicos_base m
                 where m.servicio_id = j.servicio_id and m.orden_rol = v_lugar and m.personal_id <> p.id) then
    select max(m.orden_rol) + 1 into v_lugar from public.medicos_base m where m.servicio_id = j.servicio_id;
  end if;
  update public.personal x set activo = true where x.id = p.id;
  if v_lugar is not null then
    update public.medicos_base m set orden_rol = v_lugar where m.personal_id = p.id;
  end if;
  return app.guardado_listo(p_clave, jsonb_build_object(
    'igual', false, 'lugar', v_lugar, 'cambio', app.cambio_de_activo(p.id)));
end $$;
comment on function app.fn_reactivar_persona(uuid, smallint, uuid, bigint) is
  'guardado: de baja o activo no choca; si ya estaba activo no escribe, y nunca toma el lugar del rol de otra persona';

revoke all on function app.cambio_de_activo(uuid), app.revisar_cambio_de_activo(uuid, bigint),
  app.fn_baja_persona(uuid, uuid, bigint), app.fn_reactivar_persona(uuid, smallint, uuid, bigint)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_baja_persona(uuid, uuid, bigint), app.fn_reactivar_persona(uuid, smallint, uuid, bigint)
  to authenticated;
