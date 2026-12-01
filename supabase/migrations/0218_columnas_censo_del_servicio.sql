-- Columnas del censo prendidas o apagadas para todo el servicio (decisión del dueño, 1 dic):
--
--   «La columna "#" queda apagada por omisión (el total ya se ve en el conteo). El impreso sale
--    igual que el censo configurado: mismo orden y mismas columnas prendidas/apagadas. El jefe
--    define para todo el servicio el orden Y qué columnas están prendidas (Cama siempre prendida y
--    fija); el impreso usa exactamente eso. Cada usuario puede seguir ocultando columnas solo en
--    su propia pantalla, sin afectar el impreso ni a los demás.»
--
-- · Se guarda en configuracion_servicio.banderas.censo.columnas_apagadas (versionado como el
--   orden de 0206). app.config_censo lo devuelve como 'columnas_apagadas'; de fábrica, '{numero}'.
-- · app.fn_apagar_columnas_censo(text[]): solo el jefe; el servicio sale de la sesión. Valida
--   claves conocidas (las de app.columnas_censo_fabrica), sin la cama y sin nombre ni NSS (siempre
--   prendidas); null o el de fábrica = restablecer. Devuelve las apagadas vigentes (en el orden de
--   fábrica, sin repetir).
-- · Las que cada quien oculta en su pantalla siguen siendo de su pantalla (no se guardan aquí).

create or replace function app.columnas_censo_apagadas_fabrica() returns text[]
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select array['numero']
$$;

do $$
declare
  def text := pg_get_functiondef('app.censo_valores_de_fabrica()'::regprocedure);
  nueva text;
begin
  if position('columnas_apagadas' in def) > 0 then
    return;
  end if;
  nueva := regexp_replace(def, 'jsonb_build_object\(',
    'jsonb_build_object(''columnas_apagadas'', to_jsonb(app.columnas_censo_apagadas_fabrica()), ');
  if nueva = def then
    raise exception 'app.censo_valores_de_fabrica cambió: revisa dónde agregar columnas_apagadas';
  end if;
  execute nueva;
end $$;

create or replace function app.fn_apagar_columnas_censo(p_apagadas text[]) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_fabrica text[] := app.columnas_censo_fabrica();
  v_apagadas text[];
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe decide las columnas del censo' using errcode = '42501';
  end if;
  if p_apagadas is not null then
    if 'cama' = any(p_apagadas) then
      raise exception 'La cama va siempre prendida' using errcode = '22023';
    end if;
    if exists (select from unnest(p_apagadas) c where c is null or not c = any(v_fabrica)) then
      raise exception 'Columna desconocida en el censo' using errcode = '22023';
    end if;
    if 'nombre' = any(p_apagadas) or 'nss' = any(p_apagadas) then
      raise exception 'Nombre y NSS van siempre prendidas' using errcode = '22023';
    end if;
    -- En el orden de fábrica y sin repetir: la misma elección guarda lo mismo.
    v_apagadas := array(select f.c from unnest(v_fabrica) with ordinality f (c, i)
                         where f.c = any(p_apagadas) order by f.i);
  end if;
  if v_apagadas is null or v_apagadas = app.columnas_censo_apagadas_fabrica() then
    update public.configuracion_servicio c
       set banderas = c.banderas #- '{censo,columnas_apagadas}'
     where c.servicio_id = v_servicio
       and c.banderas #> '{censo,columnas_apagadas}' is not null;
  else
    update public.configuracion_servicio c
       set banderas = jsonb_set(case when jsonb_typeof(c.banderas -> 'censo') = 'object' then c.banderas
                                     else c.banderas || '{"censo": {}}'::jsonb end,
                                '{censo,columnas_apagadas}', to_jsonb(v_apagadas))
     where c.servicio_id = v_servicio
       and c.banderas #> '{censo,columnas_apagadas}' is distinct from to_jsonb(v_apagadas);
  end if;
  return app.config_censo(v_servicio) -> 'columnas_apagadas';
end $$;

revoke all on function app.columnas_censo_apagadas_fabrica() from public, anon;
grant execute on function app.columnas_censo_apagadas_fabrica() to authenticated, service_role;
revoke all on function app.fn_apagar_columnas_censo(text[]) from public, anon;
grant execute on function app.fn_apagar_columnas_censo(text[]) to authenticated;
