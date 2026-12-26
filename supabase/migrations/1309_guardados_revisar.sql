-- 1309 · Base: la regla que protege los guardados, «esto es lo que vi».
-- Origen: docs/propuestas/fase-1-guardados.md §3. Aquí solo están las piezas: ninguna función las llama todavía; cada
-- módulo las aplica en las suyas (1312–1326). Cómo se usan: docs/estado/modulos/base.md.
--
--  · app.revisar_guardado: compara dato por dato lo que hay con lo que la persona vio. Contesta «guardar» o «igual», o
--    rechaza con PT409 y la pista dato_cambio, con qué hay ahora, quién lo puso y cuándo.
--  · app.lista_protegida: en una lista, aplica solo lo que la persona agregó y quitó. No choca.
--  · app.lista_por_confirmar: igual, pero quitar algo exige confirmar la lista que hay (alergias). Pista confirmar_quitar.
--  · app.avisar_egreso: quién lo egresó y cuándo. Pista egresado.
--
-- Las llama una función que ya tiene el renglón con «for update» y ya comprobó que es de quien guarda. Son internas:
-- ningún papel de la app puede ejecutarlas. Sin lo visto (pantalla vieja) o con el módulo apagado, se guarda como antes.
--
-- Varias unidades: unidad, servicio y persona salen de la sesión (app.guardado_ambito); «quién» solo busca en la
-- bitácora de esa unidad.

-- Cómo se nombra a quien hizo un cambio. Único lugar: la cuenta del dueño saldrá aquí como «Admin» (fase 6).
create function app.guardado_quien(p_personal uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  a record := app.guardado_ambito();
begin
  return (select jsonb_build_object('nombre', p.nombre_completo, 'tipo', p.tipo, 'grado', r.grado,
                                    'tu', p.id = a.personal_id)
            from public.personal p
            left join public.residentes r on r.personal_id = p.id
           where p.id = p_personal and p.unidad_id = a.unidad_id);
end $$;

-- El último cambio de un dato según la bitácora: {por, en}. p_columnas son las columnas que lo guardan; «columna.clave»
-- es una clave dentro de una columna jsonb.
create function app.guardado_ultimo_cambio(p_tabla text, p_registro uuid, p_columnas text[]) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  a record := app.guardado_ambito();
  v_base text[] := array(select distinct split_part(x, '.', 1) from unnest(p_columnas) x);
  c record;
begin
  for c in
    select b.antes, b.despues, b.ocurrido_en, b.personal_declarado_id
      from auditoria.cambios b
     where b.tabla = p_tabla and b.registro_id = p_registro and b.unidad_id = a.unidad_id and b.campos && v_base
     order by b.ocurrido_en desc, b.id desc
     limit 200
  loop
    if exists (select from unnest(p_columnas) x
                where split_part(x, '.', 1) = any (coalesce(array(select jsonb_object_keys(c.despues)), '{}'))
                  and c.antes #> string_to_array(x, '.') is distinct from c.despues #> string_to_array(x, '.')) then
      return jsonb_build_object('por', app.guardado_quien(c.personal_declarado_id), 'en', c.ocurrido_en);
    end if;
  end loop;
  return jsonb_build_object('por', null, 'en', null);
end $$;

create function app.guardado_choque(
  p_pista text, p_tabla text, p_registro uuid, p_datos text[], p_ahora jsonb, p_columnas jsonb)
returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_detalle jsonb;
begin
  select jsonb_agg(jsonb_build_object('dato', d, 'ahora', p_ahora -> d)
                   || app.guardado_ultimo_cambio(p_tabla, p_registro,
                        case when p_columnas ? d then array(select jsonb_array_elements_text(p_columnas -> d))
                             else array[d] end)
                   order by d)
    into v_detalle from unnest(p_datos) d;
  raise exception '%', case p_pista when 'confirmar_quitar' then 'Ya hay algo anotado. Revísalo antes de quitarlo'
                                    else 'Alguien lo cambió mientras lo veías. Revísalo antes de guardar' end
    using errcode = 'PT409', hint = p_pista, detail = jsonb_build_object('datos', v_detalle)::text;
end $$;

-- p_nuevo: solo los datos que se tocan, {dato: valor}. p_visto y p_ahora: esos mismos datos, como se vieron al abrir y
-- como están. p_columnas (opcional): {dato: [columnas]} si el dato no se llama como su columna.
create function app.revisar_guardado(
  p_modulo text, p_tabla text, p_registro uuid, p_visto jsonb, p_ahora jsonb, p_nuevo jsonb, p_columnas jsonb default '{}')
returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_choque text[];
  v_falta text;
begin
  if p_visto is null then
    return 'guardar';
  end if;
  select string_agg(k, ', ' order by k) into v_falta
    from jsonb_object_keys(p_nuevo) k where not (p_visto ? k and p_ahora ? k);
  if v_falta is not null then
    raise exception 'Falta lo que se vio de: %', v_falta using errcode = '22023', hint = 'falta_visto';
  end if;
  if not app.guardados_protegidos(p_modulo) then
    return 'guardar';
  end if;
  select array_agg(k order by k) into v_choque
    from jsonb_object_keys(p_nuevo) k
   where p_ahora -> k <> p_visto -> k and p_ahora -> k <> p_nuevo -> k;
  if v_choque is not null then
    perform app.guardado_choque('dato_cambio', p_tabla, p_registro, v_choque, p_ahora, p_columnas);
  end if;
  if not exists (select from jsonb_object_keys(p_nuevo) k where p_ahora -> k <> p_nuevo -> k) then
    return 'igual';
  end if;
  return 'guardar';
end $$;

-- Lo que hay, menos lo que la persona quitó, más lo que agregó. Conserva el orden de lo que hay.
create function app.mezclar_lista(p_visto text[], p_ahora text[], p_nueva text[]) returns text[]
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select coalesce(array_agg(z.x order by z.lado, z.i), '{}')
    from (select a.x, 0 as lado, a.i from unnest(p_ahora) with ordinality a(x, i)
           where a.x = any (p_nueva) or not a.x = any (p_visto)
          union all
          select n.x, 1, n.i from unnest(p_nueva) with ordinality n(x, i)
           where not n.x = any (p_visto) and not n.x = any (coalesce(p_ahora, '{}'))) z
$$;

create function app.lista_protegida(p_modulo text, p_visto text[], p_ahora text[], p_nueva text[]) returns text[]
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_visto is null or not app.guardados_protegidos(p_modulo) then
    return p_nueva;
  end if;
  return app.mezclar_lista(p_visto, p_ahora, p_nueva);
end $$;

-- Agregar suma. Quitar algo de lo que hay, o dejar la lista vacía («sin alergias»), exige que p_confirmado sea la lista
-- que hay ahora: la que se le acaba de enseñar. Si cambió otra vez, se vuelve a preguntar.
create function app.lista_por_confirmar(
  p_modulo text, p_tabla text, p_registro uuid, p_dato text, p_visto text[], p_ahora text[], p_nueva text[],
  p_confirmado text[] default null, p_columnas jsonb default '{}')
returns text[]
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_ahora text[] := coalesce(p_ahora, '{}');
  v_final text[];
begin
  if p_visto is null or not app.guardados_protegidos(p_modulo) then
    return p_nueva;
  end if;
  v_final := case when cardinality(p_nueva) = 0 then '{}' else app.mezclar_lista(p_visto, v_ahora, p_nueva) end;
  if v_ahora <@ v_final then
    return v_final;
  end if;
  if p_confirmado is null or not (p_confirmado <@ v_ahora and v_ahora <@ p_confirmado) then
    perform app.guardado_choque('confirmar_quitar', p_tabla, p_registro, array[p_dato],
                                jsonb_build_object(p_dato, v_ahora), p_columnas);
  end if;
  return v_final;
end $$;

-- El mismo rechazo de hoy («ya egresó»), con quién y cuándo. No hace nada si el paciente sigue aquí.
create function app.avisar_egreso(p_estancia uuid) returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  a record := app.guardado_ambito();
  e public.estancias;
begin
  select * into e from public.estancias x where x.id = p_estancia and x.servicio_id = a.servicio_id;
  if e.egreso_en is null then
    return;
  end if;
  raise exception 'El paciente ya egresó del censo'
    using errcode = 'P0001', hint = 'egresado',
          detail = jsonb_build_object('egreso', jsonb_build_object(
            'tipo', e.egreso_tipo, 'por', app.guardado_quien(e.egreso_registrado_por),
            'en', coalesce(e.egreso_capturado_en, e.egreso_en)))::text;
end $$;

revoke all on function app.guardado_quien(uuid), app.guardado_ultimo_cambio(text, uuid, text[]),
  app.guardado_choque(text, text, uuid, text[], jsonb, jsonb),
  app.revisar_guardado(text, text, uuid, jsonb, jsonb, jsonb, jsonb), app.mezclar_lista(text[], text[], text[]),
  app.lista_protegida(text, text[], text[], text[]),
  app.lista_por_confirmar(text, text, uuid, text, text[], text[], text[], text[], jsonb), app.avisar_egreso(uuid)
  from public, anon, authenticated, service_role;
