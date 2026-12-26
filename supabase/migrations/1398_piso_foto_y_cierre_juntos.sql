-- 1398 · Piso: la foto y el cierre del pendiente van juntos. Completar con foto anota qué fotos se guardaron en ese toque,
-- y «Deshacer» regresa exactamente eso, todo o nada, en una sola operación. Antes se deducía por la hora, y a veces quitaba
-- una foto anterior o dejaba la de ese cierre. Lo que se cerró sin esta anotación se reabre y su foto se queda.
-- La anotación vive en el renglón cerrado: datos.fotos_del_cierre = {en, fotos: {<archivo>: <versión de su adjunto>}}.
-- `en` es la hora de ese cierre: si un renglón nuevo copia los datos, la anotación ya no vale.

create function app.fn_cerrar_con_fotos(p_pendiente uuid, p_fotos uuid[], p_nota text default null, p_clave uuid default null)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo uuid := app.personal_actual();
  v_fotos uuid[] := array(select distinct f from unnest(p_fotos) f where f is not null order by f);
  p public.pendientes;
  r jsonb;
  c jsonb;
  f record;
  v_versiones jsonb := '{}';
begin
  if cardinality(v_fotos) not between 1 and 20 then
    raise exception 'Falta la foto' using errcode = '22023';
  end if;
  select * into p from public.pendientes x where x.id = p_pendiente and x.servicio_id = v_servicio;
  if p.id is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  perform app.censo_tomar_estancia(p.estancia_id);
  -- El reintento de un guardado sin respuesta contesta lo mismo, para que también ofrezca «Deshacer».
  r := app.guardado_repetido(p_clave, 'cerrar_con_fotos', jsonb_build_object('pendiente', p.id, 'fotos', to_jsonb(v_fotos)));
  if r is not null then
    if (app.pendiente_siguiente(p)).id is not null then
      raise exception 'Ese pendiente se deshizo y sigue abierto: complétalo de nuevo' using errcode = 'P0001';
    end if;
    return r;
  end if;

  for f in
    select x.id, j.version, j.creado_por, a.subido_en, a.anulado_en
      from unnest(v_fotos) x(id)
      left join public.adjuntos j on j.archivo_id = x.id and j.servicio_id = v_servicio
                                 and j.pendiente_id = any (app.serie_cadena_de_pendiente(p.id, v_servicio))
      left join public.archivos a on a.id = j.archivo_id and a.servicio_id = v_servicio
     order by x.id
  loop
    if f.version is null or f.subido_en is null then
      raise exception 'Foto no encontrada' using errcode = 'P0002';
    elsif f.creado_por is distinct from v_yo then
      raise exception 'Solo quien tomó la foto cierra con ella' using errcode = '42501', hint = 'no_completa';
    elsif f.anulado_en is not null then
      c := app.quien_lo_anulo('archivos', f.id);
      if (c ->> 'tu')::boolean then
        raise exception 'Esa foto ya se quitó: tómala de nuevo' using errcode = 'P0001';
      end if;
      perform app.rechazar_por_cambio(c, 'ya anuló esa foto: tómala de nuevo');
    end if;
    v_versiones := v_versiones || jsonb_build_object(f.id::text, f.version);
  end loop;

  -- Cierra la operación de siempre, con sus permisos y con lo que pide foto (app.exige_su_foto).
  if p.tipo in ('rx_lesion', 'rx_control') then
    r := app.fn_cerrar_estudio_de_imagen(p.id, 'fotos');
    r := jsonb_build_object('pendiente_id', r ->> 'pendiente_id', 'cambio', not coalesce((r ->> 'repetido')::boolean, false));
  else
    r := app.fn_resolver_pendiente(p.id, p_nota);
    r := jsonb_build_object('pendiente_id', r #>> '{pendiente,id}', 'cambio', not coalesce((r ->> 'repetido')::boolean, false));
  end if;
  select * into p from public.pendientes x where x.id = (r ->> 'pendiente_id')::uuid and x.servicio_id = v_servicio for update;
  if (r ->> 'cambio')::boolean and p.estado = 'resuelto' then
    update public.pendientes
       set datos = datos || jsonb_build_object('fotos_del_cierre', jsonb_build_object('en', p.cerrado_en, 'fotos', v_versiones))
     where id = p.id and servicio_id = v_servicio;
  end if;
  return app.guardado_listo(p_clave, r || jsonb_build_object('estado', p.estado, 'nota', p.cierre_nota));
end $$;
comment on function app.fn_cerrar_con_fotos(uuid, uuid[], text, uuid) is
  'guardado: cierra con la operación de siempre, que dice quién si otra persona ya lo cerró, y anota las fotos de ese toque';

create function app.fn_deshacer_con_fotos(p_pendiente uuid, p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  p public.pendientes;
  r jsonb;
  c jsonb;
  f record;
  v_quitar uuid[] := '{}';
  v_se_queda boolean;
begin
  select * into p from public.pendientes x where x.id = p_pendiente and x.servicio_id = v_servicio;
  if p.id is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  perform app.censo_tomar_estancia(p.estancia_id);
  select * into p from public.pendientes x where x.id = p_pendiente and x.servicio_id = v_servicio for update;
  r := app.guardado_repetido(p_clave, 'deshacer_con_fotos', jsonb_build_object('pendiente', p.id));
  if r is not null then
    return r;
  end if;

  if p.cerrado_por = app.personal_actual() and (p.datos #>> '{fotos_del_cierre,en}')::timestamptz = p.cerrado_en then
    for f in
      select a.id, a.anulado_en, a.anulado_motivo, j.id as adjunto, j.version, k.value::int as version_al_cerrar
        from jsonb_each_text(p.datos #> '{fotos_del_cierre,fotos}') k
        join public.archivos a on a.id = k.key::uuid and a.servicio_id = v_servicio
        join public.adjuntos j on j.archivo_id = a.id and j.servicio_id = v_servicio
       order by a.id for update of a, j
    loop
      if f.anulado_en is not null then
        c := app.quien_lo_anulo('archivos', f.id);
        if not coalesce((c ->> 'tu')::boolean, false) then
          perform app.rechazar_por_cambio(c, 'ya anuló esa foto: el pendiente se queda como está');
        end if;
        continue;
      end if;
      if f.version <> f.version_al_cerrar then
        c := app.guardado_ultimo_cambio('public.adjuntos', f.adjunto, array['modalidad', 'descripcion', 'titulo', 'fecha']);
        if (c ->> 'en')::timestamptz >= p.cerrado_en and not coalesce((c #>> '{por,tu}')::boolean, false) then
          perform app.rechazar_por_cambio(c -> 'por', 'ya cambió los datos de esa foto: todo se queda como está');
        end if;
      end if;
      v_quitar := v_quitar || f.id;
    end loop;
  end if;

  perform app.fn_deshacer_hecho(p.id, null);
  -- Las de ese toque, en los 10 minutos de siempre, contados desde el cierre.
  if p.cerrado_en >= now() - interval '10 minutes' then
    update public.archivos set anulado_en = now(), anulado_motivo = 'Se deshizo al guardarla'
     where id = any (v_quitar) and servicio_id = v_servicio;
  else
    v_quitar := '{}';
  end if;
  -- Sin la anotación no se adivina: si tiene foto, se queda y se dice.
  v_se_queda := v_quitar = '{}' and not p.datos ? 'fotos_del_cierre' and exists (
    select from public.adjuntos j join public.archivos a on a.id = j.archivo_id and a.servicio_id = v_servicio
     where j.servicio_id = v_servicio and j.pendiente_id = p.id and a.subido_en <= p.cerrado_en and a.anulado_en is null);
  return app.guardado_listo(p_clave, jsonb_build_object('pendiente_id', p.id, 'fotos', cardinality(v_quitar), 'se_queda', v_se_queda));
end $$;
comment on function app.fn_deshacer_con_fotos(uuid, uuid) is
  'guardado: deshace lo que cerró esa persona y las fotos de ese mismo toque, todo o nada; si alguien cambió una, dice quién';

-- Lo reabierto nace sin las fotos del cierre anterior: las suyas son las del siguiente toque.
create or replace function app.pendiente_reabrir(p_pendiente uuid, p_servicio uuid, p_datos jsonb) returns public.pendientes
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.pendientes;
  n public.pendientes;
begin
  select * into p from public.pendientes x where x.id = p_pendiente and x.servicio_id = p_servicio for update;
  perform app.rechazar_si_cambio(p);
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, anterior_id, datos, creado_por,
                                 visto_en, visto_por)
  values (p.unidad_id, p.servicio_id, p.estancia_id, p.tipo, p.descripcion, 'cadena', p.id,
          coalesce(p_datos, (p.datos - '{anulado,del_egreso}'::text[]) || jsonb_build_object('deshace', p.id)) - 'fotos_del_cierre',
          app.personal_actual(), p.visto_en, p.visto_por)
  returning * into n;
  return n;
end $$;

revoke all on function app.fn_cerrar_con_fotos(uuid, uuid[], text, uuid), app.fn_deshacer_con_fotos(uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_cerrar_con_fotos(uuid, uuid[], text, uuid), app.fn_deshacer_con_fotos(uuid, uuid) to authenticated;
