-- 1034 · Material de osteosíntesis: desactivar un juego completo desde la pantalla.
-- Origen: docs/especificacion/material-de-osteosintesis.md §2 («Juego completo… definida una vez
-- con sus claves»; nada se borra) y §6; plan técnico docs/propuestas/material-plan-tecnico.md §6
-- («los juegos no se desactivan desde la pantalla: la columna activo queda lista») y §10.
--
-- ═══ Regla ═════════════════════════════════════════════════════════════════════════════════════
-- · Un juego desactivado deja de ofrecerse para sistemas nuevos (app.juegos_material ya lo esconde
--   a quien no es jefatura; la pantalla lo esconde del selector) pero NO rompe los sistemas que ya
--   lo llevan: el médico y el quirófano lo siguen viendo en el sistema (antes, app.sistema_material
--   escondía a no-jefatura los renglones de un juego inactivo) y la jefatura puede seguir guardando
--   ese sistema con él. Agregarlo a un sistema que no lo llevaba: 22023. Nada se borra.
--
-- ═══ Contrato ══════════════════════════════════════════════════════════════════════════════════
--   app.fn_activar_juego_material(p_id uuid, p_activo boolean, p_version integer) → integer
--     Solo el jefe o el suplente vigente del servicio de la sesión (42501 si no, o si el juego es de
--     otro servicio); 40001 (hint conflicto_version) si la versión no es la vigente. Devuelve la
--     versión nueva.
--   Cambian (misma firma; ver 1032): app.sistema_material y app.fn_guardar_sistema_material.
--
-- Varias unidades: servicio y unidad de la SESIÓN en la primera línea de cada función; cada id se
-- busca solo dentro de ellos.

-- ── 1. Lo que ya lleva un juego desactivado sigue igual ──────────────────────────────────────────
create or replace function app.sistema_material(p_id uuid)
returns table (id uuid, nombre text, region text, para text, origen text, por_revisar boolean,
               activo boolean, cie9_prefijos text[], version integer, renglones jsonb)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  l record;
begin
  select * into l from app.lector_de_material();
  return query
    select s.id, s.nombre, s.region, s.para, s.origen, s.por_revisar, s.activo, s.cie9_prefijos,
           s.version,
           coalesce((
             select jsonb_agg(x.renglon order by x.orden, x.id)
               from (
                 select r.orden, r.id,
                        case r.tipo when 'pieza' then jsonb_build_object(
                          'tipo', 'pieza', 'clave', r.clave,
                          'nombre_corto', coalesce(m.nombre_corto, n.nombre_corto),
                          'tipo_clave', n.tipo, 'principal', r.principal,
                          'complemento', r.complemento, 'nota', r.nota,
                          'excluida', n.excluida_en is not null)
                        else jsonb_build_object(
                          'tipo', 'juego', 'juego_id', r.juego_id, 'nombre', j.nombre,
                          'claves', coalesce((
                            select jsonb_agg(jsonb_build_object(
                                     'clave', jc.clave,
                                     'nombre_corto', coalesce(jm.nombre_corto, jn.nombre_corto))
                                   order by jc.orden, jc.clave)
                              from public.juego_claves jc
                              join public.claves_material_nacional jn on jn.clave = jc.clave
                              left join public.claves_material jm
                                on jm.clave = jc.clave and jm.servicio_id = l.servicio
                               and jm.unidad_id = l.unidad
                             where jc.servicio_id = l.servicio and jc.juego_id = r.juego_id
                               and jc.activo
                               and (l.es_jefe or not coalesce(jm.oculta, false))), '[]'::jsonb),
                          'principal', r.principal, 'complemento', r.complemento,
                          'nota', r.nota) end as renglon
                   from public.sistema_renglones r
                   left join public.claves_material_nacional n on n.clave = r.clave
                   left join public.claves_material m
                     on m.clave = r.clave and m.servicio_id = l.servicio and m.unidad_id = l.unidad
                   left join public.juegos_material j
                     on j.id = r.juego_id and j.servicio_id = l.servicio
                  where r.servicio_id = l.servicio and r.sistema_id = s.id and r.activo
                    and (l.es_jefe or not coalesce(m.oculta, false))
                    and (r.tipo = 'pieza' or j.id is not null)
               ) x), '[]'::jsonb)
      from public.sistemas_material s
     where s.id = p_id and s.servicio_id = l.servicio and s.unidad_id = l.unidad
       and (l.es_jefe or s.activo);
end $$;

create or replace function app.fn_guardar_sistema_material(p_id uuid, p_nombre text, p_region text,
                                                           p_para text, p_renglones jsonb,
                                                           p_cie9_prefijos text[], p_version integer)
returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  v_servicio uuid := j.servicio_id;
  v_unidad uuid := j.unidad_id;
  v_nombre text := app.renglon_de_texto(p_nombre);
  v_region text := app.renglon_de_texto(p_region);
  v_para text := app.renglon_de_texto(p_para);
  v_cie9 text[] := app.prefijos_cie9_de(p_cie9_prefijos);
  s public.sistemas_material;
  v_id uuid;
  v_choca text;
  e jsonb;
  i integer;
  v_tipo text;
  v_clave text;
  v_juego uuid;
  v_principal boolean;
  v_complemento boolean;
  v_nota text;
  v_hay_principal boolean := false;
  -- Los renglones ya validados: [{orden, tipo, clave, juego_id, principal, complemento, nota}].
  v_filas jsonb := '[]';
begin
  -- Cabecera.
  if v_nombre is null or length(v_nombre) not between 2 and 40 then
    raise exception 'El nombre corto del sistema lleva de 2 a 40 letras' using errcode = '22023';
  end if;
  if v_region is null or length(v_region) not between 2 and 40 then
    raise exception 'La región lleva de 2 a 40 letras' using errcode = '22023';
  end if;
  if v_para is not null and length(v_para) not between 2 and 120 then
    raise exception '«Para qué se usa» lleva hasta 120 letras' using errcode = '22023';
  end if;

  -- Renglones, validados antes de tocar nada.
  if p_renglones is null or jsonb_typeof(p_renglones) <> 'array'
     or jsonb_array_length(p_renglones) = 0 then
    raise exception 'El sistema necesita al menos una pieza o un juego' using errcode = '22023';
  end if;
  if jsonb_array_length(p_renglones) > 80 then
    raise exception 'Caben hasta 80 renglones por sistema' using errcode = '22023';
  end if;
  for e, i in select x, o - 1 from jsonb_array_elements(p_renglones) with ordinality r (x, o) loop
    if jsonb_typeof(e) <> 'object' then
      raise exception 'Renglón inválido' using errcode = '22023';
    end if;
    if coalesce(jsonb_typeof(e -> 'principal'), 'null') not in ('boolean', 'null')
       or coalesce(jsonb_typeof(e -> 'complemento'), 'null') not in ('boolean', 'null')
       or coalesce(jsonb_typeof(e -> 'nota'), 'null') not in ('string', 'null') then
      raise exception 'Renglón inválido' using errcode = '22023';
    end if;
    v_tipo := e ->> 'tipo';
    v_principal := coalesce((e ->> 'principal')::boolean, false);
    v_complemento := coalesce((e ->> 'complemento')::boolean, false);
    v_nota := app.renglon_de_texto(e ->> 'nota');
    v_clave := null;
    v_juego := null;
    if v_nota is not null and length(v_nota) > 300 then
      raise exception 'La nota de un renglón lleva hasta 300 letras' using errcode = '22023';
    end if;
    if v_principal and v_complemento then
      raise exception 'Un renglón es principal o complemento, no las dos cosas' using errcode = '22023';
    end if;
    if v_tipo = 'pieza' then
      v_clave := app.clave_material_canonica(e ->> 'clave');
      if v_clave is null or not exists (select from public.claves_material_nacional n
                                         where n.clave = v_clave) then
        raise exception 'Esa clave no está en el catálogo: %', coalesce(e ->> 'clave', 'vacía')
          using errcode = '22023';
      end if;
      if exists (select from jsonb_array_elements(v_filas) x where x ->> 'clave' = v_clave) then
        raise exception 'La clave % está dos veces en el sistema', v_clave using errcode = '22023';
      end if;
    elsif v_tipo = 'juego' then
      begin
        v_juego := (e ->> 'juego_id')::uuid;
      exception when invalid_text_representation then
        v_juego := null;
      end;
      if v_juego is null or not exists (select from public.juegos_material x
                                         where x.id = v_juego and x.servicio_id = v_servicio
                                           and x.unidad_id = v_unidad) then
        raise exception 'Ese juego completo no existe en tu servicio' using errcode = '22023';
      end if;
      -- Un juego desactivado ya no se ofrece para sistemas nuevos, pero el sistema que ya lo
      -- lleva se sigue guardando con él (1034).
      if not exists (select from public.juegos_material x
                      where x.id = v_juego and x.servicio_id = v_servicio and x.activo)
         and not exists (select from public.sistema_renglones r
                          where r.servicio_id = v_servicio and r.sistema_id = p_id
                            and r.juego_id = v_juego and r.activo) then
        raise exception 'Ese juego completo está desactivado: reactívalo para agregarlo' using errcode = '22023';
      end if;
      if exists (select from jsonb_array_elements(v_filas) x where (x ->> 'juego_id')::uuid = v_juego) then
        raise exception 'Un juego está dos veces en el sistema' using errcode = '22023';
      end if;
    else
      raise exception 'Renglón inválido: va una pieza o un juego' using errcode = '22023';
    end if;
    v_hay_principal := v_hay_principal or v_principal;
    v_filas := v_filas || jsonb_build_object('orden', i, 'tipo', v_tipo, 'clave', v_clave,
                                             'juego_id', v_juego, 'principal', v_principal,
                                             'complemento', v_complemento, 'nota', v_nota);
  end loop;
  if not v_hay_principal then
    raise exception 'Marca al menos un renglón como principal (el implante que define el sistema)'
      using errcode = '22023';
  end if;

  -- Un nombre, un sistema (dentro del servicio).
  select x.nombre into v_choca from public.sistemas_material x
   where x.servicio_id = v_servicio and x.unidad_id = v_unidad
     and x.nombre_comparable = app.nombre_material_comparable(v_nombre)
     and x.id is distinct from p_id
   limit 1;
  if v_choca is not null then
    raise exception 'Ya hay un sistema con ese nombre: «%». Ponle otro', v_choca using errcode = '22023';
  end if;

  if p_id is null then
    begin
      insert into public.sistemas_material (unidad_id, servicio_id, nombre, region, para, origen,
                                            cie9_prefijos, creado_por, actualizado_por)
      values (v_unidad, v_servicio, v_nombre, v_region, v_para, 'propio', v_cie9, j.id, j.id)
      returning id into v_id;
    exception when unique_violation then
      raise exception 'Ya hay un sistema con ese nombre. Ponle otro' using errcode = '22023';
    end;
  else
    select * into s from public.sistemas_material x
     where x.id = p_id and x.servicio_id = v_servicio and x.unidad_id = v_unidad
       for update;
    if s.id is null then
      raise exception 'Ese sistema no es de tu servicio' using errcode = '42501';
    end if;
    if p_version is null or s.version <> p_version then
      raise exception 'Alguien cambió este sistema' using errcode = '40001', hint = 'conflicto_version';
    end if;
    v_id := s.id;
    begin
      update public.sistemas_material x
         set nombre = v_nombre, region = v_region, para = v_para, cie9_prefijos = v_cie9,
             por_revisar = false, actualizado_por = j.id
       where x.id = v_id;
    exception when unique_violation then
      raise exception 'Ya hay un sistema con ese nombre. Ponle otro' using errcode = '22023';
    end;
  end if;

  -- Renglones: los que vienen quedan activos y en su orden; los demás, quitados.
  update public.sistema_renglones r
     set principal = n.principal, complemento = n.complemento, orden = n.orden, nota = n.nota,
         activo = true, actualizado_por = j.id
    from jsonb_to_recordset(v_filas) n (orden integer, tipo text, clave text, juego_id uuid,
                                        principal boolean, complemento boolean, nota text)
   where r.servicio_id = v_servicio and r.sistema_id = v_id
     and ((n.clave is not null and r.clave = n.clave) or (n.juego_id is not null and r.juego_id = n.juego_id))
     and (r.principal, r.complemento, r.orden, r.nota, r.activo)
         is distinct from (n.principal, n.complemento, n.orden, n.nota, true);
  insert into public.sistema_renglones (unidad_id, servicio_id, sistema_id, tipo, clave, juego_id,
                                        principal, complemento, orden, nota, creado_por,
                                        actualizado_por)
  select v_unidad, v_servicio, v_id, n.tipo, n.clave, n.juego_id, n.principal, n.complemento,
         n.orden, n.nota, j.id, j.id
    from jsonb_to_recordset(v_filas) n (orden integer, tipo text, clave text, juego_id uuid,
                                        principal boolean, complemento boolean, nota text)
   where not exists (select from public.sistema_renglones r
                      where r.servicio_id = v_servicio and r.sistema_id = v_id
                        and (r.clave = n.clave or r.juego_id = n.juego_id));
  update public.sistema_renglones r
     set activo = false, actualizado_por = j.id
   where r.servicio_id = v_servicio and r.sistema_id = v_id and r.activo
     and not exists (select from jsonb_to_recordset(v_filas) n (clave text, juego_id uuid)
                      where r.clave = n.clave or r.juego_id = n.juego_id);
  return v_id;
end $$;

-- ── 2. Desactivar o reactivar ────────────────────────────────────────────────────────────────────
create or replace function app.fn_activar_juego_material(p_id uuid, p_activo boolean, p_version integer)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  g public.juegos_material;
  v_version integer;
begin
  if p_activo is null then
    raise exception 'Datos inválidos' using errcode = '22023';
  end if;
  select * into g from public.juegos_material x
   where x.id = p_id and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id
     for update;
  if g.id is null then
    raise exception 'Ese juego no es de tu servicio' using errcode = '42501';
  end if;
  if p_version is null or g.version <> p_version then
    raise exception 'Alguien cambió este juego' using errcode = '40001', hint = 'conflicto_version';
  end if;
  if g.activo = p_activo then
    return g.version;
  end if;
  update public.juegos_material x set activo = p_activo, actualizado_por = j.id
   where x.id = g.id
  returning x.version into v_version;
  return v_version;
end $$;

revoke all on function app.fn_activar_juego_material(uuid, boolean, integer) from public, anon, authenticated, service_role;
grant execute on function app.fn_activar_juego_material(uuid, boolean, integer) to authenticated;
