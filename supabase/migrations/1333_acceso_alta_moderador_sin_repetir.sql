-- 1333 · Acceso: dar de alta a un moderador de la colegiada lleva clave contra repetidos.
-- Origen: docs/propuestas/fase-1-guardados.md §3. Reemplaza la función de 0810 y conserva sus permisos y sus reglas: la
-- llama un moderador vigente, y la persona nace en el servicio anfitrión de su hospital.
--  · p_clave: repetir el mismo envío contesta la misma persona, sin crear otra. Sin clave, como antes.
--
-- app.guardado_ambito es para jefatura y equipos, y quien modera puede no tener ni jefatura ni equipo: aquí se aplica la
-- regla de app.guardado_repetido con la persona y el servicio que da app.exigir_moderador. La clave cuenta dentro del
-- servicio anfitrión, donde se guarda la persona.
-- Varias unidades: hospital y anfitrión salen de la sesión.

drop function app.fn_alta_moderador(text);
create function app.fn_alta_moderador(p_nombre text, p_clave uuid default null) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_anfitrion uuid := app.anfitrion_de(m.unidad_id);
  v_nombre text := btrim(regexp_replace(coalesce(p_nombre, ''), '\s+', ' ', 'g'));
  v_huella bytea := sha256(convert_to(p_clave::text || v_nombre, 'UTF8'));
  r privado.guardados_recibidos;
  v_id uuid;
begin
  if p_clave is not null then
    insert into privado.guardados_recibidos (unidad_id, servicio_id, clave, personal_id, operacion, huella)
    values (m.unidad_id, v_anfitrion, p_clave, m.id, 'alta_moderador', v_huella)
    on conflict (servicio_id, clave) do nothing;
    if not found then
      select * into r from privado.guardados_recibidos g where g.servicio_id = v_anfitrion and g.clave = p_clave;
      if r.personal_id <> m.id or r.operacion <> 'alta_moderador' or r.huella <> v_huella then
        raise exception 'Esa clave ya se usó con otros datos' using errcode = '22023', hint = 'clave_usada';
      end if;
      return (r.resultado ->> 'id')::uuid;
    end if;
  end if;
  if length(v_nombre) not between 3 and 200 then
    raise exception 'El nombre lleva de 3 a 200 letras' using errcode = '22023';
  end if;
  insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
  values (m.unidad_id, v_anfitrion, 'moderador', v_nombre)
  returning id into v_id;
  insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id, nombrado_por)
  values (m.unidad_id, v_anfitrion, v_id, v_anfitrion, m.id);
  perform app.registrar_evento_acceso(v_anfitrion, 'moderador_nombrado', v_id, null,
                                      format('Alta por %s', m.nombre_completo), auth.uid());
  update privado.guardados_recibidos g set resultado = jsonb_build_object('id', v_id)
   where g.servicio_id = v_anfitrion and g.clave = p_clave;
  return v_id;
end $$;
comment on function app.fn_alta_moderador(text, uuid) is
  'guardado: solo agrega a una persona nueva; p_clave evita darla de alta dos veces';
revoke all on function app.fn_alta_moderador(text, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_alta_moderador(text, uuid) to authenticated;
