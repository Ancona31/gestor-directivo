-- Orden de las columnas del censo (decisión de Ángel, 1 dic: lo dicta SOLO el jefe).
--
-- · Uno para todo el servicio (configuración del servicio, no por usuario) y el mismo en la tabla
--   del censo y en el censo impreso.
-- · La cama va fija al inicio, siempre: no forma parte del orden (no se mueve ni se oculta).
-- · De fábrica: NSS, agregado, nombre, edad y género, y lo demás como estaba (#, ingreso, días,
--   diagnóstico, médico tratante, estado, Hb, laboratorios, pendientes, VPO · VPA).
-- · Mostrar u ocultar columnas sigue siendo de cada usuario en su pantalla (no se guarda aquí).
--
-- Se guarda en configuracion_servicio.banderas.censo.orden_columnas (versionado por
-- app.registrar_version_config, como el resto de la configuración). app.config_censo lo devuelve
-- como 'orden_columnas' (de fábrica, el arreglo de abajo). Las claves son las de la tabla de la
-- pantalla (src/lib/dominio/censo/columnas.ts, mismo arreglo).
--
-- · app.columnas_censo_fabrica: las columnas que se ordenan, en su orden de fábrica.
-- · app.fn_ordenar_columnas_censo: solo el jefe; el servicio sale de la sesión. Valida (claves
--   conocidas, sin repetir, sin la cama), completa con las que falten en orden de fábrica y guarda;
--   null o el de fábrica = restablecer. Devuelve el orden vigente.

create or replace function app.columnas_censo_fabrica() returns text[]
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select array['nss', 'agregado', 'nombre', 'edad', 'numero', 'ingreso', 'dias', 'diagnostico',
               'medico', 'estado', 'hb', 'labs', 'pendientes', 'valoraciones']
$$;

-- Valor de fábrica en app.censo_valores_de_fabrica (sobre la definición vigente, como 0167).
do $$
declare
  def text := pg_get_functiondef('app.censo_valores_de_fabrica()'::regprocedure);
  nueva text;
begin
  if position('orden_columnas' in def) > 0 then
    return;
  end if;
  nueva := regexp_replace(def, 'jsonb_build_object\(',
    'jsonb_build_object(''orden_columnas'', to_jsonb(app.columnas_censo_fabrica()), ');
  if nueva = def then
    raise exception 'app.censo_valores_de_fabrica cambió: revisa dónde agregar orden_columnas';
  end if;
  execute nueva;
end $$;

create or replace function app.fn_ordenar_columnas_censo(p_orden text[]) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_fabrica text[] := app.columnas_censo_fabrica();
  v_orden text[];
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe ordena las columnas del censo' using errcode = '42501';
  end if;
  if p_orden is not null then
    if 'cama' = any(p_orden) then
      raise exception 'La cama va siempre al inicio' using errcode = '22023';
    end if;
    if exists (select from unnest(p_orden) c where c is null or not c = any(v_fabrica)) then
      raise exception 'Columna desconocida en el orden del censo' using errcode = '22023';
    end if;
    if (select count(*) <> count(distinct c) from unnest(p_orden) c) then
      raise exception 'Una columna aparece dos veces en el orden del censo' using errcode = '22023';
    end if;
    -- Las que falten (p. ej. una columna nueva), al final y en su orden de fábrica.
    v_orden := p_orden || coalesce(array(select f.c from unnest(v_fabrica) with ordinality f (c, i)
                                          where not f.c = any(p_orden) order by f.i), '{}');
  end if;
  if v_orden is null or v_orden = v_fabrica then
    update public.configuracion_servicio c
       set banderas = c.banderas #- '{censo,orden_columnas}'
     where c.servicio_id = v_servicio
       and c.banderas #> '{censo,orden_columnas}' is not null;
  else
    update public.configuracion_servicio c
       set banderas = jsonb_set(case when jsonb_typeof(c.banderas -> 'censo') = 'object' then c.banderas
                                     else c.banderas || '{"censo": {}}'::jsonb end,
                                '{censo,orden_columnas}', to_jsonb(v_orden))
     where c.servicio_id = v_servicio
       and c.banderas #> '{censo,orden_columnas}' is distinct from to_jsonb(v_orden);
  end if;
  return app.config_censo(v_servicio) -> 'orden_columnas';
end $$;

-- ── Privilegios ────────────────────────────────────────────────────────────────
revoke all on function app.columnas_censo_fabrica() from public, anon;
grant execute on function app.columnas_censo_fabrica() to authenticated, service_role;
revoke all on function app.fn_ordenar_columnas_censo(text[]) from public, anon;
grant execute on function app.fn_ordenar_columnas_censo(text[]) to authenticated;
