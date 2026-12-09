-- 0711 · Glucosa en tres bandas (Ángel, 9 dic; docs/especificacion/origen/historico-de-laboratorios.md).
--
-- Ángel vio un paciente con glucosa 86 marcado como «baja» (el normal de 0710 era 100–180, la meta
-- de hospital) y lo cambió. Glucosa en mg/dL, por servicio, editable por el jefe en Jefatura →
-- Servicio → «Rangos de laboratorio»:
--   · menor de 60: rojo, «hipoglucemia»;
--   · 60 a 125: normal (en ayuno; los extremos cuentan como normales);
--   · 126 a 190: amarillo, alerta (no bloquea cirugía ni genera pendiente);
--   · mayor de 190: rojo, «descontrol metabólico» y no operable.
--
-- Un solo número arriba: el rojo de la gráfica y el «no operable» son el MISMO corte
-- (banderas.censo.glucosa_no_operable, de fábrica 190, antes 200). El normal es el rango de la glucosa
-- (banderas.labs.rangos.glucosa, de fábrica 60–125, antes 100–180): su mínimo es el corte de la
-- hipoglucemia y su máximo, el principio del amarillo. No hay un tercer número: la banda amarilla va
-- del máximo del normal al corte de no operable. Para que no se desalineen, el máximo del normal
-- siempre queda debajo del corte (las dos funciones del jefe lo exigen; la lectura lo garantiza).
--
-- 1. app.censo_valores_de_fabrica: glucosa_no_operable 190, y glucosa_normal_min / glucosa_normal_max
--    (60 / 125). Estos dos NO se escriben en banderas.censo: app.config_censo los resuelve desde el
--    rango de la glucosa (app.glucosa_normal), para que todo lo que lee la configuración del censo
--    (alertas del censo y la ficha, ingreso, protocolo, completados, censo congelado) vea el mismo
--    normal que la gráfica.
-- 2. app.labs_de_fabrica: glucosa 60–125. app.config_labs toma el rango de la glucosa de
--    app.config_censo (una sola lectura de verdad).
-- 3. app.fn_configurar_rango_lab (glucosa: mínimo y máximo obligatorios; el máximo debajo del corte)
--    y app.fn_configurar_corte_lab (el corte arriba del máximo del normal).
-- 4. app.bateria_resultado_json (resultado de un pendiente completado): la glucosa está «fuera» si es
--    hipoglucemia o descontrol, y en «alerta» en la banda amarilla.
-- 5. Datos, servicio por servicio: el de fábrica viejo guardado (200; 100–180) pasa al nuevo; lo
--    personalizado se queda si sigue alineado (ver app.glucosa_de_fabrica_al_dia).
--
-- El semáforo (app.semaforo_de), los pendientes y la vigencia no cambian de código: ya leen
-- glucosa_no_operable con «mayor que», así que el rojo «no operable» empieza en 191. La hipoglucemia
-- y el amarillo NO tocan el semáforo, el protocolo ni los pendientes (Ángel: «no bloquea»). El censo
-- congelado (0680) no se reescribe.
--
-- Varias unidades: sin tablas nuevas. Lo que se lee es SECURITY INVOKER y filtra por el servicio que
-- recibe (la RLS de configuracion_servicio decide); lo que escribe el jefe es SECURITY DEFINER y toma
-- el servicio de la sesión en su primera línea (app.labs_exigir_jefe).

-- ── 1. Fábrica del censo ────────────────────────────────────────────────────────
-- Sobre la definición vigente (como 0420/0592/0660): otros escritores agregan sus claves.
do $$
declare
  def text := pg_get_functiondef('app.censo_valores_de_fabrica()'::regprocedure);
  nueva text;
begin
  if position('glucosa_normal_min' in def) > 0 then
    return;
  end if;
  nueva := replace(def, $v$'glucosa_no_operable', 200,$v$,
                   $v$'glucosa_no_operable', 190, 'glucosa_normal_min', 60, 'glucosa_normal_max', 125,$v$);
  if nueva = def then
    raise exception '0711: app.censo_valores_de_fabrica cambió; revisa el corte de glucosa de fábrica';
  end if;
  execute nueva;
end $$;

-- ── 2. Fábrica de los rangos ────────────────────────────────────────────────────
create or replace function app.labs_de_fabrica() returns jsonb
language sql immutable parallel safe set search_path = pg_catalog as $$
  select jsonb_build_object(
    'rangos', jsonb_build_object(
      'tp', jsonb_build_object('min', 11, 'max', 13.5),
      'inr', jsonb_build_object('min', 0.8, 'max', 1.1),
      'ttpa', jsonb_build_object('min', 25, 'max', 35),
      'plaquetas', jsonb_build_object('min', 150000, 'max', 400000),
      -- 0711: en ayuno (Ángel, 9 dic). Arriba del máximo y hasta glucosa_no_operable, amarillo.
      'glucosa', jsonb_build_object('min', 60, 'max', 125),
      'creatinina', jsonb_build_object('min', 0.7, 'max', 1.3),
      'procalcitonina', jsonb_build_object('min', null, 'max', 0.1)),
    'pcr', jsonb_build_object(
      'mg/L', jsonb_build_object('min', null, 'max', 5),
      'mg/dL', jsonb_build_object('min', null, 'max', 0.5)),
    'pcr_unidad', 'mg/L',
    'cortes', jsonb_build_object('procalcitonina_posible', 0.25, 'procalcitonina_probable', 0.5,
                                 'procalcitonina_sepsis', 2),
    'pase', jsonb_build_array('hb', 'tp', 'plaquetas', 'glucosa', 'creatinina'))
$$;

-- ── 3. El normal de la glucosa de un servicio ──────────────────────────────────
-- El corte de no operable guardado (o el de fábrica), con la misma regla que app.config_censo: si
-- lo guardado es número, vale.
create or replace function app.glucosa_corte_guardado(b jsonb) returns numeric
language sql stable parallel safe set search_path = pg_catalog, public, pg_temp as $$
  select case when jsonb_typeof(b -> 'censo' -> 'glucosa_no_operable') = 'number'
              then (b -> 'censo' ->> 'glucosa_no_operable')::numeric
              else (app.censo_valores_de_fabrica() ->> 'glucosa_no_operable')::numeric end
$$;

-- El rango guardado de la glucosa si tiene forma (mínimo y máximo, dentro del límite, mínimo debajo
-- del máximo); si no, el de fábrica. No mira el corte.
create or replace function app.glucosa_rango_guardado(b jsonb) returns jsonb
language sql immutable parallel safe set search_path = pg_catalog, public, pg_temp as $$
  select case when app.rango_lab_valido('glucosa', null, b -> 'labs' -> 'rangos' -> 'glucosa')
                   and jsonb_typeof(b -> 'labs' -> 'rangos' -> 'glucosa' -> 'min') = 'number'
                   and jsonb_typeof(b -> 'labs' -> 'rangos' -> 'glucosa' -> 'max') = 'number'
              then jsonb_build_object('min', b -> 'labs' -> 'rangos' -> 'glucosa' -> 'min',
                                      'max', b -> 'labs' -> 'rangos' -> 'glucosa' -> 'max')
              else app.labs_de_fabrica() -> 'rangos' -> 'glucosa' end
$$;

-- El normal vigente {min, max} de un servicio: el guardado si su máximo queda debajo del corte; si
-- no (no debería: las funciones del jefe lo exigen), el de fábrica con el máximo recortado al corte.
-- SECURITY INVOKER: la RLS de configuracion_servicio decide (como app.config_censo).
create or replace function app.glucosa_normal(p_servicio uuid) returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  b jsonb;
  corte numeric;
  r jsonb;
  f jsonb := app.labs_de_fabrica() -> 'rangos' -> 'glucosa';
begin
  select cs.banderas into b from public.configuracion_servicio cs where cs.servicio_id = p_servicio;
  b := coalesce(b, '{}'::jsonb);
  corte := app.glucosa_corte_guardado(b);
  r := app.glucosa_rango_guardado(b);
  if (r ->> 'max')::numeric < corte then
    return r;
  end if;
  return jsonb_build_object('min', f -> 'min', 'max', to_jsonb(least((f ->> 'max')::numeric, corte)));
end $$;

-- app.config_censo (0254): glucosa_normal_min y glucosa_normal_max salen de app.glucosa_normal, nunca
-- de banderas.censo.
do $$
declare
  def text := pg_get_functiondef('app.config_censo(uuid)'::regprocedure);
  viejo text := $v$case when f.key = 'espera_cama_alerta_horas'$v$;
  nueva text;
begin
  if position('glucosa_normal' in def) > 0 then
    return;
  end if;
  if (length(def) - length(replace(def, viejo, ''))) / length(viejo) <> 1 then
    raise exception '0711: app.config_censo cambió; revisa el normal de la glucosa';
  end if;
  nueva := replace(def, viejo, $v$case when f.key = 'glucosa_normal_min'
                  then app.glucosa_normal(config_censo.servicio) -> 'min'
                when f.key = 'glucosa_normal_max'
                  then app.glucosa_normal(config_censo.servicio) -> 'max'
                when f.key = 'espera_cama_alerta_horas'$v$);
  execute nueva;
end $$;

-- app.config_labs (0710): el rango de la glucosa es el de app.config_censo (el mismo que ve el censo).
do $$
declare
  def text := pg_get_functiondef('app.config_labs(uuid)'::regprocedure);
  viejo text := $v$'tsh', jsonb_build_object('min', c -> 'tsh_baja', 'max', c -> 'tsh_alta'));
  fr := fr ||$v$;
  nueva text;
begin
  if position('glucosa_normal_min' in def) > 0 then
    return;
  end if;
  if (length(def) - length(replace(def, viejo, ''))) / length(viejo) <> 1 then
    raise exception '0711: app.config_labs cambió; revisa el rango de la glucosa';
  end if;
  nueva := replace(def, viejo, $v$'tsh', jsonb_build_object('min', c -> 'tsh_baja', 'max', c -> 'tsh_alta'),
    'glucosa', jsonb_build_object('min', c -> 'glucosa_normal_min', 'max', c -> 'glucosa_normal_max'));
  fr := fr ||$v$);
  execute nueva;
end $$;

-- ── 4. Lo que cambia el jefe ───────────────────────────────────────────────────
-- La de 0710, y además la glucosa: mínimo y máximo obligatorios, y el máximo debajo del corte de no
-- operable (si no, el amarillo y el rojo se desalinean).
create or replace function app.fn_configurar_rango_lab(p_clave text, p_minimo numeric, p_maximo numeric)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.labs_exigir_jefe();
  u text := app.config_labs(v_servicio) ->> 'pcr_unidad';
  r jsonb := jsonb_build_object('min', p_minimo, 'max', p_maximo);
  v_corte numeric;
begin
  if p_clave in ('hb', 'tsh') then
    raise exception 'El rango de % se ajusta con sus cortes', upper(p_clave) using errcode = '22023';
  end if;
  if app.lab_limite(p_clave, u) is null then
    raise exception 'Laboratorio desconocido' using errcode = '22023';
  end if;
  if not app.rango_lab_valido(p_clave, u, r) then
    raise exception 'Revisa el rango: el mínimo va debajo del máximo y dentro de lo que se puede capturar'
      using errcode = '22023';
  end if;
  if p_clave = 'glucosa' then
    if p_minimo is null or p_maximo is null then
      raise exception 'La glucosa lleva mínimo (debajo, hipoglucemia) y máximo (arriba, alerta)'
        using errcode = '22023';
    end if;
    v_corte := (app.config_censo(v_servicio) ->> 'glucosa_no_operable')::numeric;
    if p_maximo >= v_corte then
      raise exception 'El normal de la glucosa va debajo del corte de no operable (%)', v_corte
        using errcode = '22023';
    end if;
  end if;
  update public.configuracion_servicio
     set banderas = banderas || jsonb_build_object('labs', app.banderas_labs(banderas)
                      || jsonb_build_object('rangos', app.banderas_labs(banderas, 'rangos') || jsonb_build_object(p_clave, r)))
   where servicio_id = v_servicio;
  return app.config_labs(v_servicio);
end $$;

-- La de 0710, y además: el corte de no operable de la glucosa va arriba del máximo de su normal.
create or replace function app.fn_configurar_corte_lab(p_clave text, p_valor numeric) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.labs_exigir_jefe();
  k jsonb;
  v_normal numeric;
begin
  if app.lab_limite_corte(p_clave) is null then
    raise exception 'Corte desconocido' using errcode = '22023';
  end if;
  if p_valor is null or not p_valor <@ app.lab_limite_corte(p_clave) then
    raise exception 'Revisa el valor: va de % a %', lower(app.lab_limite_corte(p_clave)), upper(app.lab_limite_corte(p_clave))
      using errcode = '22023';
  end if;
  if p_clave in ('hb_baja', 'hb_transfusion') then
    update public.configuracion_servicio
       set umbrales = umbrales || jsonb_build_object(
             case p_clave when 'hb_baja' then 'hb_minima_cirugia' else 'hb_critica_posquirurgica' end, p_valor),
           -- Un solo lugar de verdad: si alguna vez se escribió en banderas.censo, se quita.
           banderas = case when jsonb_typeof(banderas -> 'censo') = 'object'
                           then jsonb_set(banderas, '{censo}', (banderas -> 'censo') - p_clave) else banderas end
     where servicio_id = v_servicio;
  elsif p_clave like 'procalcitonina%' then
    update public.configuracion_servicio
       set banderas = banderas || jsonb_build_object('labs', app.banderas_labs(banderas)
                        || jsonb_build_object('cortes', app.banderas_labs(banderas, 'cortes') || jsonb_build_object(p_clave, p_valor)))
     where servicio_id = v_servicio;
  else
    update public.configuracion_servicio
       set banderas = banderas || jsonb_build_object('censo',
             case when jsonb_typeof(banderas -> 'censo') = 'object' then banderas -> 'censo' else '{}'::jsonb end
             || jsonb_build_object(p_clave, p_valor))
     where servicio_id = v_servicio;
  end if;
  k := app.config_labs(v_servicio) -> 'cortes';
  if (k ->> 'hb_transfusion')::numeric >= (k ->> 'hb_baja')::numeric then
    raise exception 'La Hb de transfusión va debajo de la Hb baja' using errcode = '22023';
  end if;
  if (k ->> 'tsh_baja')::numeric >= (k ->> 'tsh_alta')::numeric
     or (k ->> 'tsh_alta')::numeric > (k ->> 'tsh_critica')::numeric then
    raise exception 'La TSH baja va debajo de la alta, y la alta no pasa de la crítica' using errcode = '22023';
  end if;
  if (k ->> 'procalcitonina_posible')::numeric >= (k ->> 'procalcitonina_probable')::numeric
     or (k ->> 'procalcitonina_probable')::numeric >= (k ->> 'procalcitonina_sepsis')::numeric then
    raise exception 'Los cortes de procalcitonina van de menor a mayor' using errcode = '22023';
  end if;
  if p_clave = 'glucosa_no_operable' then
    select (app.glucosa_rango_guardado(cs.banderas) ->> 'max')::numeric into v_normal
      from public.configuracion_servicio cs where cs.servicio_id = v_servicio;
    if p_valor <= v_normal then
      raise exception 'El corte de no operable va arriba del normal de la glucosa (hasta %)', v_normal
        using errcode = '22023';
    end if;
  end if;
  return app.config_labs(v_servicio);
end $$;

-- ── 5. Resultado de un pendiente completado ───────────────────────────────────
-- La de 0630, y además la glucosa en tres bandas: «fuera» (rojo) si es hipoglucemia o descontrol;
-- «alerta» (amarillo) entre el normal y el corte de no operable.
create or replace function app.bateria_resultado_json(b public.baterias_laboratorio) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  with cfg as (select app.config_censo(b.servicio_id) as c),
  fijos as (
    select k.clave, k.orden, k.valor, l.anulado_en is not null as anulado,
           case k.clave
             when 'hb' then k.valor < (cfg.c ->> 'hb_baja')::numeric
             when 'tp' then k.valor > (cfg.c ->> 'tp_prolongado_seg')::numeric
             when 'plaquetas' then k.valor < (cfg.c ->> 'plaquetas_bajas')::numeric
             when 'glucosa' then k.valor > (cfg.c ->> 'glucosa_no_operable')::numeric
                                 or k.valor < (cfg.c ->> 'glucosa_normal_min')::numeric
             when 'tsh' then k.valor > (cfg.c ->> 'tsh_critica')::numeric end as fuera,
           k.clave = 'glucosa' and k.valor > (cfg.c ->> 'glucosa_normal_max')::numeric
             and k.valor <= (cfg.c ->> 'glucosa_no_operable')::numeric as alerta
      from public.laboratorios l
      cross join cfg
      cross join lateral (values ('hb', 1, l.hb), ('tp', 2, l.tp_seg), ('plaquetas', 3, l.plaquetas::numeric),
                                 ('glucosa', 4, l.glucosa), ('tsh', 5, l.tsh)) as k (clave, orden, valor)
     where l.bateria_id = b.id and l.estancia_id = b.estancia_id and k.valor is not null
  )
  select jsonb_build_object(
    'bateria_id', b.id, 'tomado_en', b.tomado_en, 'con_hora', b.con_hora, 'contexto', b.contexto,
    'valores', coalesce((select jsonb_agg(jsonb_build_object('clave', f.clave, 'valor', f.valor,
                                                            'fuera', coalesce(f.fuera, false),
                                                            'alerta', coalesce(f.alerta, false),
                                                            'anulado', f.anulado)
                                          order by f.anulado, f.orden) from fijos f), '[]'::jsonb),
    'otros', coalesce((select jsonb_agg(jsonb_build_object('nombre', o.nombre, 'valor', o.valor, 'unidad', o.unidad,
                                                          'anulado', o.anulado_en is not null)
                                        order by o.secuencia)
                         from public.laboratorios_personalizados o
                        where o.bateria_id = b.id and o.estancia_id = b.estancia_id), '[]'::jsonb))
$$;

-- ── 6. Datos: servicio por servicio ───────────────────────────────────────────
-- Como 0660: quien tenía guardado el de fábrica viejo recibe el nuevo (se quita la clave y vale la
-- fábrica). Lo personalizado:
--   · el corte de no operable distinto de 200 se queda (es una decisión del jefe sobre cuándo no
--     operar);
--   · un rango de glucosa distinto de 100–180 se queda solo si sigue alineado con el corte que queda
--     (máximo debajo del corte) y tiene mínimo y máximo; si no, vuelve al de fábrica.
-- Sin «el único»: cada fila de configuracion_servicio es de un servicio. Devuelve cuántas cambió.
-- Interna (nadie de la app la ejecuta), para que la prueba 711 compruebe la regla.
create or replace function app.glucosa_de_fabrica_al_dia() returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  n integer := 0;
  m integer;
begin
  update public.configuracion_servicio
     set banderas = jsonb_set(banderas, '{censo}', (banderas -> 'censo') - 'glucosa_no_operable')
   where jsonb_typeof(banderas -> 'censo') = 'object'
     and banderas #> '{censo,glucosa_no_operable}' = '200'::jsonb;
  get diagnostics m = row_count;
  n := n + m;
  update public.configuracion_servicio
     set banderas = jsonb_set(banderas, '{labs,rangos}', (banderas #> '{labs,rangos}') - 'glucosa')
   where jsonb_typeof(banderas #> '{labs,rangos}') = 'object'
     and banderas #> '{labs,rangos,glucosa}' is not null
     and (banderas #> '{labs,rangos,glucosa}' = '{"min": 100, "max": 180}'::jsonb
          or jsonb_typeof(banderas #> '{labs,rangos,glucosa,min}') is distinct from 'number'
          or jsonb_typeof(banderas #> '{labs,rangos,glucosa,max}') is distinct from 'number'
          or not app.rango_lab_valido('glucosa', null, banderas #> '{labs,rangos,glucosa}')
          or (banderas #>> '{labs,rangos,glucosa,max}')::numeric >= app.glucosa_corte_guardado(banderas));
  get diagnostics m = row_count;
  return n + m;
end $$;
select app.glucosa_de_fabrica_al_dia();

-- ── 7. Privilegios ─────────────────────────────────────────────────────────────
-- Puras y lectura invoker (las usa app.config_censo, que ejecutan authenticated y service_role).
revoke all on function app.glucosa_corte_guardado(jsonb) from public, anon;
revoke all on function app.glucosa_rango_guardado(jsonb) from public, anon;
revoke all on function app.glucosa_normal(uuid) from public, anon;
grant execute on function app.glucosa_corte_guardado(jsonb), app.glucosa_rango_guardado(jsonb),
  app.glucosa_normal(uuid) to authenticated, service_role;
-- Interna.
revoke all on function app.glucosa_de_fabrica_al_dia() from public, anon, authenticated, service_role;
-- create or replace conserva los privilegios de labs_de_fabrica, fn_configurar_rango_lab,
-- fn_configurar_corte_lab y bateria_resultado_json (0710 y 0630).
