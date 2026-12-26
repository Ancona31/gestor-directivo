-- 1329 · Acceso: poner, cambiar o quitar el teléfono de alguien sigue la regla «esto es lo que vi».
-- Origen: docs/propuestas/fase-1-guardados.md §3. Reemplaza app.fn_poner_telefono (0816) y conserva sus permisos y todo lo
-- demás: la llama el jefe, su suplente o el moderador, para alguien a su cargo, y contesta el teléfono tapado.
--  · p_visto: {"telefono": <el que decía al abrir, o null>}. Sin p_visto queda lo último.
--  · p_clave: repetir el mismo envío contesta lo mismo sin guardar otra vez.
--  · En el aviso de choque el teléfono va tapado, porque queda en el registro de errores; el completo se pide aparte con
--    app.telefono_de, que comprueba el permiso.
--  · Los teléfonos no están en la bitácora: quién y cuándo salen del renglón, y si se quitó, de eventos_acceso.
-- Varias unidades: la unidad y el servicio salen de la sesión (app.persona_administrada).

drop function app.fn_poner_telefono(uuid, text);
create function app.fn_poner_telefono(
  p_persona uuid, p_telefono text, p_visto jsonb default null, p_clave uuid default null)
returns text
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  a record;
  v_tel text := app.telefono_normalizado(p_telefono);
  v_antes text;
  v_previo jsonb;
  v_donde jsonb;
  v_que text := 'guardar';
begin
  a := app.persona_administrada(p_persona);
  v_previo := app.autor_repetido(a.autor, p_clave, 'telefono', jsonb_build_object(
    'persona', p_persona, 'telefono', p_telefono, 'visto', p_visto));
  if v_previo is not null then
    return v_previo ->> 'tapado';
  end if;
  if nullif(btrim(coalesce(p_telefono, '')), '') is not null and v_tel is null then
    raise exception 'El teléfono lleva 10 números' using errcode = '22023';
  end if;
  select t.telefono, jsonb_build_object('por', app.autor_quien(a.autor, t.actualizado_por), 'en', t.actualizado_en)
    into v_antes, v_donde
    from privado.telefonos_personal t where t.personal_id = (a.persona).id;
  if p_visto is not null then
    if v_antes is null then
      select jsonb_build_object('en', e.ocurrido_en, 'por', app.autor_quien(a.autor,
               (select x.id from public.personal x
                 where x.auth_user_id = e.auth_user_id and x.unidad_id = (a.persona).unidad_id)))
        into v_donde
        from public.eventos_acceso e
       where e.personal_id = (a.persona).id and e.unidad_id = (a.persona).unidad_id and e.tipo = 'telefono_quitado'
       order by e.ocurrido_en desc, e.id desc
       limit 1;
    end if;
    v_que := app.autor_revisar(a.autor, (a.persona).id,
      case when p_visto ? 'telefono'
           then jsonb_build_object('telefono', app.telefono_normalizado(p_visto ->> 'telefono')) else '{}' end,
      jsonb_build_object('telefono', v_antes), jsonb_build_object('telefono', v_tel),
      jsonb_build_object('telefono', coalesce(v_donde, '{"por": null, "en": null}')),
      jsonb_build_object('telefono', app.telefono_tapado(v_antes)));
  end if;
  if v_que = 'guardar' then
    perform app.guardar_telefono(a.persona, v_tel, (a.autor).id);
    if v_tel is distinct from v_antes then
      perform app.registrar_evento_acceso((a.persona).servicio_id,
        case when v_tel is null then 'telefono_quitado' else 'telefono_cambiado' end,
        (a.persona).id, null,
        concat_ws(' · ', app.telefono_tapado(coalesce(v_tel, v_antes)),
                  format('Por %s', (a.autor).nombre_completo)),
        auth.uid());
    end if;
  end if;
  perform app.autor_listo(a.autor, p_clave, jsonb_build_object('tapado', app.telefono_tapado(v_tel)));
  return app.telefono_tapado(v_tel);
end $$;

comment on function app.fn_poner_telefono(uuid, text, jsonb, uuid) is
  'guardado: compara con el teléfono que vio la persona (p_visto) en app.autor_revisar, que también sirve al moderador sin jefatura';
revoke all on function app.fn_poner_telefono(uuid, text, jsonb, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_poner_telefono(uuid, text, jsonb, uuid) to authenticated;
