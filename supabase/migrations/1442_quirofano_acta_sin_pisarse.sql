-- 1442 · Quirófano: la foto del acta sin pisarse (fase 1 de guardados, pieza 8;
-- docs/propuestas/fase-1-guardados.md). Parte de las versiones vigentes; parámetros nuevos, opcionales y al final.
--
-- Reproducido (supabase/tests/guardados_quirofano.sh): Beto, que veía el acta sin foto, reemplaza la que Ana ya subió;
-- Ana quita «la foto» y se va la que Beto puso después.
--
--  · Foto: se compara con la que se veía ({"foto": null} o {"foto": {"subida_en": …}}).
--    Se compara antes de subir y al ponerla; la que se elige y no se pone se da de baja.
--  · p_clave: repetir contesta lo mismo sin guardar otra vez, si lo que dejó sigue ahí; si otra persona ya lo cambió,
--    choca, también con el interruptor apagado y sin p_visto (app.quirofano_revisar, 1425).
--  · Sin p_visto o con el interruptor apagado, todo se guarda como antes.
--
-- Varias unidades: el acta se busca en la unidad de quien modera antes de comparar.

-- La foto como se compara y se enseña; la misma foto se reconoce por cuándo se subió, que es lo que ve la pantalla.
create function app.colegiada_foto_vista(a public.colegiada_actas) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case when a.foto_archivo_id is null then 'null'::jsonb else jsonb_build_object('subida_en', a.foto_subida_en) end
$$;
-- Lo visto, con el instante escrito como lo escribe la base.
create function app.colegiada_foto_del_visto(p_visto jsonb) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_visto is null then
    return null;
  end if;
  if jsonb_typeof(p_visto) <> 'object' or p_visto - 'foto' <> '{}' or not p_visto ? 'foto'
     or (p_visto -> 'foto' <> 'null' and p_visto #>> '{foto,subida_en}' is null) then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  if p_visto -> 'foto' = 'null' then
    return p_visto;
  end if;
  return jsonb_build_object('foto', jsonb_build_object('subida_en', (p_visto #>> '{foto,subida_en}')::timestamptz));
exception when invalid_datetime_format or datetime_field_overflow then
  raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
end $$;
revoke all on function app.colegiada_foto_vista(public.colegiada_actas), app.colegiada_foto_del_visto(jsonb)
  from public, anon, authenticated, service_role;

drop function app.fn_poner_foto_acta(uuid, uuid);
create function app.fn_poner_foto_acta(
  p_acta uuid, p_archivo uuid, p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  q record := app.colegiada_acta_del_moderador(p_acta);
  f public.archivos;
  v_visto jsonb := app.colegiada_foto_del_visto(p_visto);
  v_repetido jsonb;
begin
  v_repetido := app.guardado_repetido(p_clave, 'poner_foto_acta', jsonb_build_array(p_acta, p_archivo));
  if v_repetido is not null then
    if (q.a).foto_archivo_id is distinct from p_archivo then
      perform app.quirofano_revisar(v_repetido, 'public.colegiada_actas', (q.a).id, v_visto,
        jsonb_build_object('foto', app.colegiada_foto_vista(q.a)), jsonb_build_object('foto', jsonb_build_object('archivo', p_archivo)),
        '{"foto": ["foto_archivo_id"]}');
    end if;
    return v_repetido || jsonb_build_object('por', (q.m).nombre_completo);
  end if;
  select * into f from public.archivos x
   where x.id = p_archivo and x.servicio_id = (q.a).servicio_id and x.unidad_id = (q.a).unidad_id
     and x.recurso_tipo = 'colegiada_acta' and x.recurso_id = (q.a).id
     and x.subido_en is not null and x.anulado_en is null;
  if f.id is null then
    raise exception 'La foto no se subió' using errcode = 'P0002';
  end if;
  -- La misma foto otra vez no choca con ella misma.
  if v_visto is not null and app.guardados_protegidos('quirofano') and (q.a).foto_archivo_id is distinct from f.id then
    perform app.revisar_guardado('quirofano', 'public.colegiada_actas', (q.a).id, v_visto,
      jsonb_build_object('foto', app.colegiada_foto_vista(q.a)), jsonb_build_object('foto', jsonb_build_object('archivo', f.id)),
      '{"foto": ["foto_archivo_id"]}');
  end if;
  update public.colegiada_actas set foto_archivo_id = f.id, foto_subida_por = (q.m).id, foto_subida_en = now()
   where id = (q.a).id and unidad_id = (q.a).unidad_id;
  perform app.guardado_listo(p_clave, jsonb_build_object('subida_en', now()));
  return jsonb_build_object('subida_en', now(), 'por', (q.m).nombre_completo);
end $$;
revoke all on function app.fn_poner_foto_acta(uuid, uuid, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_poner_foto_acta(uuid, uuid, jsonb, uuid) to authenticated;

drop function app.fn_quitar_foto_acta(uuid);
create function app.fn_quitar_foto_acta(p_acta uuid, p_visto jsonb default null, p_clave uuid default null)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  q record := app.colegiada_acta_del_moderador(p_acta);
  v_visto jsonb := app.colegiada_foto_del_visto(p_visto);
  v_repetido jsonb := app.guardado_repetido(p_clave, 'quitar_foto_acta', to_jsonb(p_acta));
begin
  if v_repetido is not null or (v_visto is not null and app.guardados_protegidos('quirofano')) then
    perform app.quirofano_revisar(v_repetido, 'public.colegiada_actas', (q.a).id, v_visto,
      jsonb_build_object('foto', app.colegiada_foto_vista(q.a)), '{"foto": null}', '{"foto": ["foto_archivo_id"]}');
  end if;
  if v_repetido is not null then
    return;
  end if;
  -- El archivo se queda (nada se borra); solo deja de ser la foto del acta.
  update public.colegiada_actas set foto_archivo_id = null, foto_subida_por = null, foto_subida_en = null
   where id = (q.a).id and unidad_id = (q.a).unidad_id and foto_archivo_id is not null;
  perform app.guardado_listo(p_clave, '{}');
end $$;
revoke all on function app.fn_quitar_foto_acta(uuid, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_quitar_foto_acta(uuid, jsonb, uuid) to authenticated;

-- Se compara antes de reservar: si el acta ya cambió, se dice sin haber subido nada. Al ponerla se vuelve a comparar.
drop function app.fn_reservar_foto_acta(uuid, text, bigint);
create function app.fn_reservar_foto_acta(p_acta uuid, p_mime text, p_bytes bigint, p_visto jsonb default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  q record := app.colegiada_acta_del_moderador(p_acta);
  f public.archivos;
  v_visto jsonb := app.colegiada_foto_del_visto(p_visto);
begin
  if p_mime is null or p_mime not in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf') then
    raise exception 'La foto va en JPG, PNG, WEBP o PDF' using errcode = '22023';
  end if;
  if v_visto is not null and app.guardados_protegidos('quirofano') then
    perform app.revisar_guardado('quirofano', 'public.colegiada_actas', (q.a).id, v_visto,
      jsonb_build_object('foto', app.colegiada_foto_vista(q.a)), '{"foto": {"archivo": null}}', '{"foto": ["foto_archivo_id"]}');
  end if;
  f := app.insertar_archivo((q.a).servicio_id, 'otro', p_mime, p_bytes, 'colegiada_acta', (q.a).id, null);
  return jsonb_build_object('archivo_id', f.id, 'bucket', f.bucket, 'ruta', f.ruta);
end $$;
revoke all on function app.fn_reservar_foto_acta(uuid, text, bigint, jsonb) from public, anon, service_role;
grant execute on function app.fn_reservar_foto_acta(uuid, text, bigint, jsonb) to authenticated;
comment on function app.fn_reservar_foto_acta(uuid, text, bigint, jsonb) is
  'guardado: compara la foto que se veía y solo agrega un archivo por subir; la pone app.fn_poner_foto_acta';

-- La que se eligió y al final no se puso: el archivo se da de baja, como los demás, y no queda suelto. Solo la que reservó
-- la misma sesión para esa acta y que no es la foto que el acta tiene.
create function app.fn_descartar_foto_acta(p_acta uuid, p_archivo uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  q record := app.colegiada_acta_del_moderador(p_acta);
begin
  update public.archivos x set anulado_en = now(), anulado_motivo = 'No se puso en el acta'
   where x.id = p_archivo and x.unidad_id = (q.a).unidad_id and x.servicio_id = (q.a).servicio_id
     and x.recurso_tipo = 'colegiada_acta' and x.recurso_id = (q.a).id and x.creado_por_sesion = auth.uid()
     and x.anulado_en is null and x.id is distinct from (q.a).foto_archivo_id;
end $$;
revoke all on function app.fn_descartar_foto_acta(uuid, uuid) from public, anon, service_role;
grant execute on function app.fn_descartar_foto_acta(uuid, uuid) to authenticated;
comment on function app.fn_descartar_foto_acta(uuid, uuid) is
  'guardado: da de baja un archivo propio que no se puso; repetirlo deja lo mismo';

comment on function app.fn_enlace_envio_automatico(boolean) is
  'guardado: encendido o apagado; si otra persona ya lo cambió, quedó como se quería y repetirlo deja lo mismo';

comment on function app.fn_quitar_foto_acta(uuid, jsonb, uuid) is
  'guardado: lo compara app.quirofano_revisar (1425), también al repetir';
