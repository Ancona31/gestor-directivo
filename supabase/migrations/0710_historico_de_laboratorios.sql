-- 0710 · Histórico de laboratorios (Ángel, 9 dic; maqueta aprobada
-- docs/especificacion/origen/maquetas/historico-de-laboratorios.html; origen
-- docs/especificacion/origen/historico-de-laboratorios.md).
--
-- 1. Cinco laboratorios nuevos con clave en public.laboratorios: INR, TTPa (s), creatinina (mg/dL),
--    PCR (con la unidad con que se capturó: mg/L o mg/dL) y procalcitonina (ng/mL). Opcionales,
--    en la misma batería (app.fn_capturar_bateria). NO entran al protocolo, al semáforo ni a la
--    vigencia, y no cierran pendientes por sí solos: van en su propio renglón de la batería (los
--    cinco de siempre siguen en el suyo, con sus efectos de siempre), así que anular uno no toca
--    al otro y ninguna regla existente cambia.
-- 2. Lo ya capturado como «otro» con esos nombres no se reescribe: app.lab_clave_de_nombre lo
--    reconoce (nombre normalizado) y app.lab_unidad_de dice si su unidad es la del parámetro o
--    convertible. Una captura NUEVA con esos nombres se rechaza como «otro» (ya tiene renglón);
--    corregir un «otro» viejo sigue igual.
-- 3. Rangos normales por servicio (configuracion_servicio.banderas.labs) con valores de fábrica,
--    y los cortes del censo en su único lugar de verdad (umbrales hb_minima_cirugia y
--    hb_critica_posquirurgica para la Hb; banderas.censo para TP, plaquetas, glucosa y TSH). La
--    Hb no tiene rango propio: lo normal es 10 o más (hb_baja); la TSH usa tsh_baja–tsh_alta.
--    app.config_labs(servicio) da todo resuelto; solo el jefe escribe, cada ajuste con su función
--    (servicio de la sesión, nunca del cliente): rango, corte, unidad de la PCR, los 5 del pase y
--    «Restaurar valores de fábrica». Cambiar un rango no altera lo capturado.
-- 4. Lectura (y app.censo_del_dia trae config_labs): app.historico_laboratorios(estancia) (todas las tomas, con lo anulado y lo
--    corregido, las cirugías realizadas y la configuración) y app.labs_ultimos(estancia) (los dos
--    últimos valores de cada parámetro, para la tarjeta del pase y la ficha), que va en cada
--    renglón de app.censo_filas como `labs_ultimos`.
--
-- Varias unidades: sin tablas nuevas; las lecturas son SECURITY INVOKER (la RLS decide) y además
-- filtran por app.servicio_id(); las escrituras son SECURITY DEFINER, toman el servicio de la
-- sesión en su primera línea y solo actúan sobre la fila de configuración de ese servicio.

-- ── 1. Columnas ───────────────────────────────────────────────────────────────
alter table public.laboratorios
  add column inr numeric(4,2) check (inr between 0 and 20),
  add column ttpa_seg numeric(5,1) check (ttpa_seg between 0 and 300),
  add column creatinina numeric(5,2) check (creatinina between 0 and 40),
  add column pcr numeric(7,2) check (pcr between 0 and 2000),
  add column pcr_unidad text check (pcr_unidad in ('mg/L', 'mg/dL')),
  add column procalcitonina numeric(7,2) check (procalcitonina between 0 and 1000),
  add constraint laboratorios_pcr_con_unidad check ((pcr is null) = (pcr_unidad is null));
alter table public.laboratorios drop constraint laboratorios_check;
alter table public.laboratorios add constraint laboratorios_con_valor
  check (coalesce(hb, tp_seg, plaquetas, glucosa, tsh, inr, ttpa_seg, creatinina, pcr, procalcitonina) is not null);

comment on column public.laboratorios.pcr_unidad is
  'Unidad con que se capturó la PCR (la del servicio en ese momento). Lo capturado no se convierte.';

-- ── 2. Reconocer los «otros» por su nombre ────────────────────────────────────
-- Minúsculas, sin acentos, solo letras y números separados por un espacio.
create or replace function app.lab_nombre_normal(p text) returns text
language sql immutable parallel safe set search_path = pg_catalog as $$
  select nullif(trim(regexp_replace(translate(lower(coalesce(p, '')), 'áéíóúüñ', 'aeiouun'), '[^a-z0-9]+', ' ', 'g')), '')
$$;

-- La clave del parámetro con ese nombre (null si no es ninguno). Espejo:
-- src/lib/dominio/historico-labs.ts (claveDeNombre). La PCR ultrasensible es otro estudio.
create or replace function app.lab_clave_de_nombre(p text) returns text
language sql immutable parallel safe set search_path = pg_catalog as $$
  select case app.lab_nombre_normal(p)
    when 'pcr' then 'pcr'
    when 'proteina c reactiva' then 'pcr'
    when 'proteina c' then 'pcr'
    when 'pcr cuantitativa' then 'pcr'
    when 'proteina c reactiva cuantitativa' then 'pcr'
    when 'procalcitonina' then 'procalcitonina'
    when 'pct' then 'procalcitonina'
    when 'creatinina' then 'creatinina'
    when 'creatinina serica' then 'creatinina'
    when 'cr' then 'creatinina'
    when 'creat' then 'creatinina'
    when 'inr' then 'inr'
    when 'ttp' then 'ttpa'
    when 'ttpa' then 'ttpa'
    when 'ttp a' then 'ttpa'
    when 'tpt' then 'ttpa'
    when 'aptt' then 'ttpa'
    when 'tiempo de tromboplastina parcial' then 'ttpa'
    when 'tiempo de tromboplastina parcial activada' then 'ttpa'
  end
$$;

-- La unidad de un «otro» reconocido, normalizada a la del parámetro; null si no coincide ni se
-- convierte (entonces solo va en la tabla). Sin unidad: la del parámetro, salvo la PCR (mg/L y
-- mg/dL difieren por 10: sin unidad no se sabe).
create or replace function app.lab_unidad_de(p_clave text, p_unidad text) returns text
language sql immutable parallel safe set search_path = pg_catalog as $$
  select case p_clave
    when 'pcr' then case u when 'mg/l' then 'mg/L' when 'mg/dl' then 'mg/dL' end
    when 'creatinina' then case when u in ('', 'mg/dl') then 'mg/dL' end
    when 'inr' then case when u = '' then '' end
    when 'ttpa' then case when u in ('', 's', 'seg', 'segs', 'segundos', 'sec') then 's' end
    when 'procalcitonina' then case when u in ('', 'ng/ml', 'ug/l', 'µg/l', 'mcg/l') then 'ng/mL' end
  end
    from (select replace(lower(coalesce(p_unidad, '')), ' ', '') as u) x
$$;

-- Captura nueva: un nombre con renglón propio no se agrega como «otro» si es un número (va en su
-- renglón). Un resultado que no es número («< 0.05», «negativa») sí se queda como «otro»: el
-- renglón es numérico y no lo admite; en el histórico va solo a la tabla.
create or replace function app.lab_otro_nuevo_valido(p_nombre text, p_valor text) returns void
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
begin
  if app.lab_clave_de_nombre(p_nombre) is not null
     and coalesce(p_valor, '') ~ '^-?[0-9]{1,12}(\.[0-9]{1,6})?$' then
    raise exception '% ya tiene su renglón: escríbelo ahí', p_nombre
      using errcode = '22023', hint = 'laboratorio_fijo';
  end if;
end $$;

-- ── 3. Rangos y cortes del servicio ───────────────────────────────────────────
-- Fábrica (fuentes en docs/especificacion/origen/historico-de-laboratorios.md). Plaquetas en /µL.
create or replace function app.labs_de_fabrica() returns jsonb
language sql immutable parallel safe set search_path = pg_catalog as $$
  select jsonb_build_object(
    'rangos', jsonb_build_object(
      'tp', jsonb_build_object('min', 11, 'max', 13.5),
      'inr', jsonb_build_object('min', 0.8, 'max', 1.1),
      'ttpa', jsonb_build_object('min', 25, 'max', 35),
      'plaquetas', jsonb_build_object('min', 150000, 'max', 400000),
      'glucosa', jsonb_build_object('min', 100, 'max', 180),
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

-- Los parámetros con clave (orden de la tabla y la lista).
create or replace function app.labs_claves() returns text[]
language sql immutable parallel safe set search_path = pg_catalog as $$
  select array['hb', 'tp', 'inr', 'ttpa', 'plaquetas', 'glucosa', 'creatinina', 'pcr', 'procalcitonina', 'tsh']
$$;

-- Límites de lo que se puede escribir en un rango (la misma escala que acepta la tabla).
create or replace function app.lab_limite(p_clave text, p_unidad_pcr text) returns numrange
language sql immutable parallel safe set search_path = pg_catalog as $$
  select case p_clave
    when 'tp' then numrange(0, 300, '[]')
    when 'inr' then numrange(0, 20, '[]')
    when 'ttpa' then numrange(0, 300, '[]')
    when 'plaquetas' then numrange(0, 3000000, '[]')
    when 'glucosa' then numrange(0, 3000, '[]')
    when 'creatinina' then numrange(0, 40, '[]')
    when 'pcr' then case when p_unidad_pcr = 'mg/dL' then numrange(0, 200, '[]') else numrange(0, 2000, '[]') end
    when 'procalcitonina' then numrange(0, 1000, '[]')
  end
$$;

-- ¿Es un rango válido? {min, max}: números o null, al menos uno, dentro del límite, min < max.
create or replace function app.rango_lab_valido(p_clave text, p_unidad_pcr text, r jsonb) returns boolean
language sql immutable parallel safe set search_path = pg_catalog as $$
  select coalesce(
    jsonb_typeof(r) = 'object'
    and jsonb_typeof(coalesce(r -> 'min', 'null')) in ('number', 'null')
    and jsonb_typeof(coalesce(r -> 'max', 'null')) in ('number', 'null')
    and (r ->> 'min' is not null or r ->> 'max' is not null)
    and app.lab_limite(p_clave, p_unidad_pcr) is not null
    and (r ->> 'min' is null or (r ->> 'min')::numeric <@ app.lab_limite(p_clave, p_unidad_pcr))
    and (r ->> 'max' is null or (r ->> 'max')::numeric <@ app.lab_limite(p_clave, p_unidad_pcr))
    and (r ->> 'min' is null or r ->> 'max' is null or (r ->> 'min')::numeric < (r ->> 'max')::numeric),
    false)
$$;

-- Límites de cada corte (los de la Hb, los mismos que la pantalla de umbrales).
create or replace function app.lab_limite_corte(p_clave text) returns numrange
language sql immutable parallel safe set search_path = pg_catalog as $$
  select case p_clave
    when 'hb_baja' then numrange(6, 14, '[]')
    when 'hb_transfusion' then numrange(5, 12, '[]')
    when 'tp_prolongado_seg' then numrange(5, 100, '[]')
    when 'plaquetas_bajas' then numrange(10000, 1000000, '[]')
    when 'glucosa_no_operable' then numrange(100, 1000, '[]')
    when 'tsh_baja' then numrange(0, 10, '[]')
    when 'tsh_alta' then numrange(0.1, 50, '[]')
    when 'tsh_critica' then numrange(0.1, 200, '[]')
    when 'procalcitonina_posible' then numrange(0.01, 100, '[]')
    when 'procalcitonina_probable' then numrange(0.01, 100, '[]')
    when 'procalcitonina_sepsis' then numrange(0.01, 100, '[]')
  end
$$;

-- La configuración de laboratorios de un servicio, resuelta: rangos (con la Hb y la TSH desde sus
-- cortes), cortes, unidad de la PCR, los 5 del pase y lo de fábrica. Lo guardado fuera de forma
-- vale lo de fábrica. SECURITY INVOKER: la RLS de configuracion_servicio decide (como
-- app.config_censo).
create or replace function app.config_labs(p_servicio uuid) returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  f jsonb := app.labs_de_fabrica();
  fc jsonb := app.censo_valores_de_fabrica();
  c jsonb := app.config_censo(p_servicio);
  b jsonb;
  u text;
  r jsonb := '{}'::jsonb;
  fr jsonb := '{}'::jsonb;
  cortes jsonb;
  pase jsonb;
  x record;
begin
  select case when jsonb_typeof(cs.banderas -> 'labs') = 'object' then cs.banderas -> 'labs' end into b
    from public.configuracion_servicio cs where cs.servicio_id = p_servicio;
  b := coalesce(b, '{}'::jsonb);
  u := case when b ->> 'pcr_unidad' in ('mg/L', 'mg/dL') then b ->> 'pcr_unidad' else f ->> 'pcr_unidad' end;
  for x in select key, value from jsonb_each((f -> 'rangos') || jsonb_build_object('pcr', f -> 'pcr' -> u)) loop
    fr := fr || jsonb_build_object(x.key, x.value);
    r := r || jsonb_build_object(x.key, case when app.rango_lab_valido(x.key, u, b -> 'rangos' -> x.key)
                                             then jsonb_build_object('min', b -> 'rangos' -> x.key -> 'min',
                                                                     'max', b -> 'rangos' -> x.key -> 'max')
                                             else x.value end);
  end loop;
  r := r || jsonb_build_object(
    'hb', jsonb_build_object('min', c -> 'hb_baja', 'max', null),
    'tsh', jsonb_build_object('min', c -> 'tsh_baja', 'max', c -> 'tsh_alta'));
  fr := fr || jsonb_build_object(
    'hb', jsonb_build_object('min', fc -> 'hb_baja', 'max', null),
    'tsh', jsonb_build_object('min', fc -> 'tsh_baja', 'max', fc -> 'tsh_alta'));
  cortes := jsonb_build_object(
    'hb_baja', c -> 'hb_baja', 'hb_transfusion', c -> 'hb_transfusion',
    'tp_prolongado_seg', c -> 'tp_prolongado_seg', 'plaquetas_bajas', c -> 'plaquetas_bajas',
    'glucosa_no_operable', c -> 'glucosa_no_operable',
    'tsh_baja', c -> 'tsh_baja', 'tsh_alta', c -> 'tsh_alta', 'tsh_critica', c -> 'tsh_critica');
  for x in select key, value from jsonb_each(f -> 'cortes') loop
    cortes := cortes || jsonb_build_object(x.key,
      case when jsonb_typeof(b -> 'cortes' -> x.key) = 'number'
                and (b -> 'cortes' ->> x.key)::numeric <@ app.lab_limite_corte(x.key)
           then b -> 'cortes' -> x.key else x.value end);
  end loop;
  pase := case when jsonb_typeof(b -> 'pase') = 'array' and jsonb_array_length(b -> 'pase') = 5
                    and (select count(distinct v) = 5 and bool_and(v = any (app.labs_claves()))
                           from jsonb_array_elements_text(b -> 'pase') v)
               then b -> 'pase' else f -> 'pase' end;
  return jsonb_build_object(
    'rangos', r, 'cortes', cortes, 'pcr_unidad', u, 'pase', pase,
    'fabrica', jsonb_build_object(
      'rangos', fr,
      'cortes', jsonb_build_object(
        'hb_baja', fc -> 'hb_baja', 'hb_transfusion', fc -> 'hb_transfusion',
        'tp_prolongado_seg', fc -> 'tp_prolongado_seg', 'plaquetas_bajas', fc -> 'plaquetas_bajas',
        'glucosa_no_operable', fc -> 'glucosa_no_operable',
        'tsh_baja', fc -> 'tsh_baja', 'tsh_alta', fc -> 'tsh_alta', 'tsh_critica', fc -> 'tsh_critica')
        || (f -> 'cortes'),
      'pcr_unidad', f -> 'pcr_unidad', 'pase', f -> 'pase'));
end $$;

-- La de la sesión (lo que pide la app): el servicio nunca viene del cliente.
create or replace function app.config_labs_de_sesion() returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select case when app.servicio_id() is not null then app.config_labs(app.servicio_id()) end
$$;

-- banderas.labs como objeto (o vacío) y una de sus partes como objeto (o vacía).
create or replace function app.banderas_labs(b jsonb, parte text default null) returns jsonb
language sql immutable parallel safe set search_path = pg_catalog as $$
  select case when parte is null
              then case when jsonb_typeof(b -> 'labs') = 'object' then b -> 'labs' else '{}'::jsonb end
              else case when jsonb_typeof(b -> 'labs' -> parte) = 'object' then b -> 'labs' -> parte else '{}'::jsonb end
         end
$$;

-- El jefe de la sesión, o 42501.
create or replace function app.labs_exigir_jefe() returns uuid
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null or not app.es_jefe() then
    raise exception 'Solo el jefe cambia los rangos de laboratorio' using errcode = '42501';
  end if;
  return v_servicio;
end $$;

-- Rango normal de un parámetro (min o max pueden ir vacíos, no los dos). La Hb y la TSH se
-- ajustan con sus cortes.
create or replace function app.fn_configurar_rango_lab(p_clave text, p_minimo numeric, p_maximo numeric)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.labs_exigir_jefe();
  u text := app.config_labs(v_servicio) ->> 'pcr_unidad';
  r jsonb := jsonb_build_object('min', p_minimo, 'max', p_maximo);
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
  update public.configuracion_servicio
     set banderas = banderas || jsonb_build_object('labs', app.banderas_labs(banderas)
                      || jsonb_build_object('rangos', app.banderas_labs(banderas, 'rangos') || jsonb_build_object(p_clave, r)))
   where servicio_id = v_servicio;
  return app.config_labs(v_servicio);
end $$;

-- Un corte: los de la Hb viven en umbrales (los mismos de «Hemoglobina para operar» y «Valorar
-- transfusión»); TP, plaquetas, glucosa y TSH en banderas.censo; los de la procalcitonina en
-- banderas.labs. Después del cambio el orden debe seguir teniendo sentido.
create or replace function app.fn_configurar_corte_lab(p_clave text, p_valor numeric) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.labs_exigir_jefe();
  k jsonb;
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
  return app.config_labs(v_servicio);
end $$;

-- Unidad de la PCR: al cambiarla, su rango vuelve al de fábrica de esa unidad. Lo capturado
-- conserva la suya.
create or replace function app.fn_configurar_unidad_pcr(p_unidad text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.labs_exigir_jefe();
begin
  if p_unidad is null or p_unidad not in ('mg/L', 'mg/dL') then
    raise exception 'La PCR va en mg/L o en mg/dL' using errcode = '22023';
  end if;
  update public.configuracion_servicio
     set banderas = banderas || jsonb_build_object('labs', app.banderas_labs(banderas)
                      || jsonb_build_object('pcr_unidad', p_unidad,
                                            'rangos', app.banderas_labs(banderas, 'rangos') - 'pcr'))
   where servicio_id = v_servicio and app.config_labs(v_servicio) ->> 'pcr_unidad' is distinct from p_unidad;
  return app.config_labs(v_servicio);
end $$;

-- Los cinco de la tarjeta del pase: cinco distintos de los parámetros con clave, en orden.
create or replace function app.fn_configurar_labs_del_pase(p_claves text[]) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.labs_exigir_jefe();
begin
  if p_claves is null or cardinality(p_claves) <> 5
     or (select count(distinct x) from unnest(p_claves) x) <> 5
     or not p_claves <@ app.labs_claves() then
    raise exception 'Elige cinco laboratorios distintos de la lista' using errcode = '22023';
  end if;
  update public.configuracion_servicio
     set banderas = banderas || jsonb_build_object('labs', app.banderas_labs(banderas)
                      || jsonb_build_object('pase', to_jsonb(p_claves)))
   where servicio_id = v_servicio;
  return app.config_labs(v_servicio);
end $$;

-- «Restaurar valores de fábrica»: rangos, cortes y unidad de la PCR (los 5 del pase no).
create or replace function app.fn_restaurar_rangos_lab() returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.labs_exigir_jefe();
  u jsonb := app.umbrales_de_fabrica();
begin
  update public.configuracion_servicio
     set umbrales = umbrales || jsonb_build_object('hb_minima_cirugia', u -> 'hb_minima_cirugia',
                                                   'hb_critica_posquirurgica', u -> 'hb_critica_posquirurgica'),
         banderas = (banderas || jsonb_build_object('labs', app.banderas_labs(banderas) - 'rangos' - 'cortes' - 'pcr_unidad'))
                    || case when jsonb_typeof(banderas -> 'censo') = 'object'
                            then jsonb_build_object('censo', (banderas -> 'censo') - array['hb_baja', 'hb_transfusion',
                                   'tp_prolongado_seg', 'plaquetas_bajas', 'glucosa_no_operable', 'tsh_baja',
                                   'tsh_alta', 'tsh_critica'])
                            else '{}'::jsonb end
   where servicio_id = v_servicio;
  return app.config_labs(v_servicio);
end $$;

-- ── 4. Captura: los cinco nuevos en la batería ────────────────────────────────
-- Su propio renglón de la batería, sin efectos (no cierran pendientes ni tocan el semáforo). La
-- PCR con la unidad del servicio en ese momento.
create or replace function app.censo_capturar_ampliados(e public.estancias, b public.baterias_laboratorio, f jsonb)
returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  l public.laboratorios;
begin
  if coalesce((f ->> 'inr')::numeric, (f ->> 'ttpa_seg')::numeric, (f ->> 'creatinina')::numeric,
              (f ->> 'pcr')::numeric, (f ->> 'procalcitonina')::numeric) is null then
    return null;
  end if;
  insert into public.laboratorios
    (unidad_id, servicio_id, estancia_id, cirugia_id, tomado_en, contexto,
     inr, ttpa_seg, creatinina, pcr, pcr_unidad, procalcitonina, capturado_por, bateria_id)
  values (e.unidad_id, e.servicio_id, e.id, b.cirugia_id, b.tomado_en, b.contexto,
          (f ->> 'inr')::numeric, (f ->> 'ttpa_seg')::numeric, (f ->> 'creatinina')::numeric,
          (f ->> 'pcr')::numeric,
          case when f ->> 'pcr' is not null then app.config_labs(e.servicio_id) ->> 'pcr_unidad' end,
          (f ->> 'procalcitonina')::numeric, app.personal_actual(), b.id)
  returning * into l;
  return l.id;
end $$;

-- La de 0593 con el parche de 0640, y además: acepta inr, ttpa_seg, creatinina, pcr y
-- procalcitonina en p_fijos, y rechaza como «otro» los nombres que ya tienen renglón.
create or replace function app.fn_capturar_bateria(
  p_estancia uuid,
  p_tomado_en timestamptz,
  p_clave_idempotencia uuid,
  p_fijos jsonb default '{}'::jsonb,
  p_otros jsonb default '[]'::jsonb,
  p_con_hora boolean default false,
  p_contexto public.contexto_laboratorio default null,
  p_cirugia uuid default null,
  p_pendiente uuid default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  b public.baterias_laboratorio;
  f jsonb := coalesce(p_fijos, '{}'::jsonb);
  o jsonb := coalesce(p_otros, '[]'::jsonb);
  v_hb numeric;
  v_tp numeric;
  v_plt numeric;
  v_glu numeric;
  v_tsh numeric;
  v_nuevos numeric;
  r jsonb := null;
  x jsonb;
  v_nombre text;
  v_valor text;
  v_unidad text;
  v_vistos text[] := '{}';
  v_ids jsonb := '[]'::jsonb;
  lp public.laboratorios_personalizados;
  v_p public.pendientes;
  v_ya jsonb := null;
  v_contexto public.contexto_laboratorio := p_contexto;
  v_cierra boolean;
  v_ampliado uuid;
begin
  if p_clave_idempotencia is null then
    raise exception 'Falta la clave de la captura' using errcode = '22023';
  end if;
  -- El pendiente que se recaba: de esta estancia (y por ella, del servicio de la sesión).
  if p_pendiente is not null then
    select * into v_p from public.pendientes x
     where x.id = p_pendiente and x.servicio_id = e.servicio_id and x.estancia_id = e.id for update;
    if v_p.id is null then
      raise exception 'Pendiente no encontrado' using errcode = 'P0002';
    end if;
    if not (v_p.tipo = any (app.tipos_que_cierra_la_bateria())) then
      raise exception 'Ese pendiente no se cierra capturando laboratorios' using errcode = '22023';
    end if;
    if v_p.tipo = 'hb_posquirurgica' then
      v_contexto := coalesce(v_contexto, 'posquirurgico');
    end if;
  end if;
  select * into b from public.baterias_laboratorio where clave_idempotencia = p_clave_idempotencia;
  if found then
    if b.estancia_id <> e.id then
      raise exception 'Clave de idempotencia ya usada' using errcode = '22023';
    end if;
    return jsonb_build_object(
      'bateria_id', b.id, 'repetido', true, 'tomado_en', b.tomado_en, 'contexto', b.contexto,
      'cirugia_id', b.cirugia_id,
      'laboratorio_id', (select l.id from public.laboratorios l where l.bateria_id = b.id
                          order by l.secuencia limit 1),
      'otros', (select coalesce(jsonb_agg(l.id order by l.secuencia), '[]'::jsonb)
                  from public.laboratorios_personalizados l where l.bateria_id = b.id),
      'alertas', '[]'::jsonb, 'estado', e.estado,
      'pendiente', app.lab_pendiente_respuesta(e, p_pendiente, null),
      'labs_abiertos', app.labs_abiertos(e, p_pendiente));
  end if;

  if jsonb_typeof(f) <> 'object' or jsonb_typeof(o) <> 'array' then
    raise exception 'Formato de la batería no reconocido' using errcode = '22023';
  end if;
  if exists (select from jsonb_object_keys(f) k
              where k not in ('hb', 'tp_seg', 'plaquetas', 'glucosa', 'tsh',
                              'inr', 'ttpa_seg', 'creatinina', 'pcr', 'procalcitonina')) then
    raise exception 'Laboratorio fijo desconocido (hb, tp_seg, plaquetas, glucosa, tsh, inr, ttpa_seg, creatinina, pcr, procalcitonina)'
      using errcode = '22023';
  end if;
  if exists (select from jsonb_each(f) k where jsonb_typeof(k.value) not in ('number', 'null')) then
    raise exception 'Los valores de los laboratorios fijos son números' using errcode = '22023';
  end if;
  v_hb := (f ->> 'hb')::numeric;
  v_tp := (f ->> 'tp_seg')::numeric;
  v_plt := (f ->> 'plaquetas')::numeric;
  v_glu := (f ->> 'glucosa')::numeric;
  v_tsh := (f ->> 'tsh')::numeric;
  v_nuevos := coalesce((f ->> 'inr')::numeric, (f ->> 'ttpa_seg')::numeric, (f ->> 'creatinina')::numeric,
                       (f ->> 'pcr')::numeric, (f ->> 'procalcitonina')::numeric);
  if v_plt is not null and v_plt <> trunc(v_plt) then
    raise exception 'Las plaquetas van en número entero' using errcode = '22023';
  end if;
  if jsonb_array_length(o) > 30 then
    raise exception 'Una batería lleva hasta 30 laboratorios agregados' using errcode = '22023';
  end if;
  if coalesce(v_hb, v_tp, v_plt, v_glu, v_tsh, v_nuevos) is null and jsonb_array_length(o) = 0 then
    raise exception 'Captura al menos un valor de laboratorio' using errcode = '22023';
  end if;

  -- Fecha primero (obligatoria, no futura, del internamiento), luego cada renglón agregado.
  perform app.censo_validar_toma(p_tomado_en, e.ingreso_en);
  for x in select value from jsonb_array_elements(o) loop
    if jsonb_typeof(x) <> 'object' then
      raise exception 'Formato de la batería no reconocido' using errcode = '22023';
    end if;
    v_nombre := app.texto_corto(x ->> 'nombre');
    v_valor := app.texto_corto(x ->> 'valor');
    v_unidad := app.texto_corto(x ->> 'unidad');
    perform app.lab_personalizado_validar(v_nombre, v_valor, v_unidad, p_tomado_en, e.ingreso_en);
    perform app.lab_otro_nuevo_valido(v_nombre, v_valor);
    if lower(v_nombre) = any (v_vistos) then
      raise exception '% está dos veces en la misma toma', v_nombre using errcode = '22023';
    end if;
    v_vistos := v_vistos || lower(v_nombre);
  end loop;

  -- Ya lo cerró otra persona (0591): los valores sí se guardan (son del paciente) y se dice quién.
  if v_p.id is not null and v_p.estado <> 'abierto' and v_p.cerrado_por is distinct from app.personal_actual() then
    v_ya := jsonb_build_object('por', app.persona_breve(v_p.cerrado_por, e.servicio_id), 'en', v_p.cerrado_en,
                               'estado', v_p.estado);
  end if;

  b := app.censo_nueva_bateria(e, p_tomado_en, p_con_hora, v_contexto, p_cirugia, p_clave_idempotencia);
  if coalesce(v_hb, v_tp, v_plt, v_glu, v_tsh) is not null then
    r := app.censo_capturar_fijos(e, b, v_hb, v_tp, v_plt::integer, v_glu, v_tsh, null,
                                    case when v_p.tipo = 'hb_posquirurgica' then v_p.id end);
  end if;
  v_ampliado := app.censo_capturar_ampliados(e, b, f);
  for x in select value from jsonb_array_elements(o) loop
    insert into public.laboratorios_personalizados
      (unidad_id, servicio_id, estancia_id, nombre, valor, unidad, tomado_en, capturado_por, capturado_sesion,
       bateria_id)
    values (e.unidad_id, e.servicio_id, e.id, app.texto_corto(x ->> 'nombre'), app.texto_corto(x ->> 'valor'),
            app.texto_corto(x ->> 'unidad'), b.tomado_en, app.personal_actual(), auth.uid(), b.id)
    returning * into lp;
    v_ids := v_ids || to_jsonb(lp.id);
  end loop;

  -- El pendiente que se recababa se cierra con lo suyo, aunque la regla por tipo no lo alcance.
  if v_p.id is not null then
    select * into v_p from public.pendientes where id = v_p.id;
    v_cierra := case v_p.tipo
      when 'hb_posquirurgica' then v_hb is not null
      when 'tomar_tsh' then v_tsh is not null
      when 'actualizar_labs' then true
      when 'labs_tomados' then true
      else false end;
    if v_p.estado = 'abierto' and v_cierra then
      update public.pendientes
         set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(),
             cierre_decision = 'hecho', cierre_nota = 'Resultados capturados'
       where id = v_p.id;
    end if;
  end if;

  perform app.recalcular_estado(e.id);
  select * into e from public.estancias where id = e.id;
  return jsonb_build_object(
    'bateria_id', b.id, 'repetido', false, 'tomado_en', b.tomado_en, 'contexto', b.contexto,
    'cirugia_id', b.cirugia_id, 'laboratorio_id', coalesce(r ->> 'laboratorio_id', v_ampliado::text), 'otros', v_ids,
    'alertas', coalesce(r -> 'alertas', '[]'::jsonb), 'estado', e.estado,
    'pendiente', app.lab_pendiente_respuesta(e, p_pendiente, v_ya),
    'labs_abiertos', app.labs_abiertos(e, p_pendiente));
end $$;

-- El «otro» suelto (fn_agregar_laboratorio) tampoco acepta esos nombres en una captura nueva.
do $$
declare
  d text := pg_get_functiondef('app.fn_agregar_laboratorio(uuid, text, text, text, timestamptz, uuid)'::regprocedure);
  viejo text := 'perform app.lab_personalizado_validar(v_nombre, v_valor, v_unidad, p_tomado_en, e.ingreso_en);';
begin
  if position(viejo in d) = 0 then
    raise exception '0710: app.fn_agregar_laboratorio cambió; revisa el parche';
  end if;
  execute replace(d, viejo, viejo || ' perform app.lab_otro_nuevo_valido(v_nombre, v_valor);');
end $$;

-- ── 5. Lectura ─────────────────────────────────────────────────────────────────
-- Los dos últimos valores no anulados de cada parámetro con clave (los de su renglón y los «otros»
-- reconocidos con número y unidad compatible), el más reciente primero:
-- {clave: [{valor, unidad, tomado_en, otro}, …]}. La unidad solo importa en la PCR. SECURITY
-- INVOKER (la RLS decide) y solo del servicio de la sesión.
create or replace function app.labs_ultimos(p_estancia uuid) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  with m as (
    select k.clave, k.valor, k.unidad, l.tomado_en, l.secuencia, false as otro
      from public.laboratorios l
     cross join lateral (values ('hb', l.hb, null::text), ('tp', l.tp_seg, null), ('inr', l.inr, null),
                                ('ttpa', l.ttpa_seg, null), ('plaquetas', l.plaquetas::numeric, null),
                                ('glucosa', l.glucosa, null), ('creatinina', l.creatinina, null),
                                ('pcr', l.pcr, l.pcr_unidad), ('procalcitonina', l.procalcitonina, null),
                                ('tsh', l.tsh, null)) k (clave, valor, unidad)
     where l.estancia_id = p_estancia and l.servicio_id = app.servicio_id() and l.anulado_en is null
       and k.valor is not null
    union all
    select c.clave, p.valor_numero, app.lab_unidad_de(c.clave, p.unidad), p.tomado_en, p.secuencia, true
      from public.laboratorios_personalizados p
     cross join lateral (select app.lab_clave_de_nombre(p.nombre) as clave) c
     where p.estancia_id = p_estancia and p.servicio_id = app.servicio_id() and p.anulado_en is null
       and p.valor_numero is not null and c.clave is not null
       and app.lab_unidad_de(c.clave, p.unidad) is not null
  ),
  o as (
    select m.*, row_number() over (partition by m.clave order by m.tomado_en desc, m.otro, m.secuencia desc) as n
      from m
  )
  select coalesce(jsonb_object_agg(y.clave, y.x), '{}'::jsonb)
    from (select o.clave,
                 jsonb_agg(jsonb_build_object('valor', o.valor, 'unidad', o.unidad, 'tomado_en', o.tomado_en,
                                              'otro', o.otro) order by o.n) as x
            from o where o.n <= 2 group by o.clave) y
$$;

-- Todo el histórico de un internamiento: cada renglón de laboratorios (con lo anulado), cada «otro»
-- (con lo anulado y lo corregido; su clave si se reconoce), la batería de cada uno (fecha, si tiene
-- hora), las cirugías realizadas y la configuración del servicio. null si la estancia no es del
-- servicio de la sesión. SECURITY INVOKER: la RLS de cada tabla decide además.
create or replace function app.historico_laboratorios(p_estancia uuid) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'estancia_id', e.id,
    'ingreso_en', e.ingreso_en,
    'egreso_en', e.egreso_en,
    'paciente', (select x.nombre_completo from public.pacientes x where x.id = e.paciente_id),
    'cama', e.cama,
    'zona', app.zona_horaria_sesion(),
    'config', app.config_labs(e.servicio_id),
    'fijos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', l.id, 'bateria_id', l.bateria_id, 'tomado_en', l.tomado_en,
               'con_hora', coalesce(b.con_hora, true), 'contexto', l.contexto, 'secuencia', l.secuencia,
               'valores', jsonb_strip_nulls(jsonb_build_object(
                 'hb', l.hb, 'tp', l.tp_seg, 'inr', l.inr, 'ttpa', l.ttpa_seg, 'plaquetas', l.plaquetas,
                 'glucosa', l.glucosa, 'creatinina', l.creatinina, 'pcr', l.pcr,
                 'procalcitonina', l.procalcitonina, 'tsh', l.tsh)),
               'pcr_unidad', l.pcr_unidad,
               'anulado_en', l.anulado_en, 'anulado_motivo', l.anulado_motivo)
             order by l.tomado_en, l.secuencia)
        from public.laboratorios l
        left join public.baterias_laboratorio b on b.id = l.bateria_id
       where l.estancia_id = e.id and l.servicio_id = e.servicio_id), '[]'::jsonb),
    'otros', coalesce((
      select jsonb_agg(app.lab_personalizado_json(l) || jsonb_build_object(
               'bateria_id', l.bateria_id, 'secuencia', l.secuencia,
               'con_hora', coalesce(b.con_hora, true),
               'clave', app.lab_clave_de_nombre(l.nombre),
               'unidad_normal', app.lab_unidad_de(app.lab_clave_de_nombre(l.nombre), l.unidad))
             order by l.tomado_en, l.secuencia)
        from public.laboratorios_personalizados l
        left join public.baterias_laboratorio b on b.id = l.bateria_id
       where l.estancia_id = e.id and l.servicio_id = e.servicio_id), '[]'::jsonb),
    'cirugias', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', c.id, 'en', coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en),
               'texto', coalesce(c.procedimiento_realizado_texto, c.procedimiento_planeado_texto))
             order by coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en))
        from public.cirugias c
       where c.estancia_id = e.id and c.servicio_id = e.servicio_id and c.estado = 'realizada'
         and coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en) is not null), '[]'::jsonb))
    from public.estancias e
   where e.id = p_estancia and e.servicio_id = app.servicio_id()
$$;

-- ── 6. El renglón del censo lleva `labs_ultimos` (pase y ficha) ────────────────
do $$
declare
  d text := pg_get_functiondef('app.censo_filas(uuid[])'::regprocedure);
  viejo text := $v$'labs', k.labs,$v$;
begin
  if (length(d) - length(replace(d, viejo, ''))) / length(viejo) <> 1 then
    raise exception '0710: app.censo_filas cambió; revisa el parche de labs_ultimos';
  end if;
  execute replace(d, viejo, $v$'labs', k.labs) || jsonb_build_object('labs_ultimos', app.labs_ultimos(e.id),$v$);
end $$;

-- Y el censo trae la configuración de laboratorios (rangos, unidad de la PCR, los 5 del pase).
do $$
declare
  d text := pg_get_functiondef('app.censo_del_dia()'::regprocedure);
  viejo text := $v$'config', (select conf from cfg),$v$;
begin
  if (length(d) - length(replace(d, viejo, ''))) / length(viejo) <> 1 then
    raise exception '0710: app.censo_del_dia cambió; revisa el parche de config_labs';
  end if;
  execute replace(d, viejo, viejo || $v$ 'config_labs', app.config_labs((select id from s)),$v$);
end $$;

-- La lista de baterías de la ficha (app.baterias_de, 0154) también lleva los cinco nuevos.
-- «Vigente» de un nuevo: el último no anulado de esa columna (no entran al semáforo).
do $$
declare
  d text := pg_get_functiondef('app.baterias_de(uuid)'::regprocedure);
  viejo text := $v$'vigente', (vig.v #>> '{tsh,laboratorio_id}') = l.id::text) end)) as valores$v$;
  nuevo text := $v$'vigente', (vig.v #>> '{tsh,laboratorio_id}') = l.id::text) end$v$;
  c text;
begin
  if (length(d) - length(replace(d, viejo, ''))) / length(viejo) <> 1 then
    raise exception '0710: app.baterias_de cambió; revisa el parche de los nuevos';
  end if;
  foreach c in array array['inr', 'ttpa_seg', 'creatinina', 'pcr', 'procalcitonina'] loop
    nuevo := nuevo || format(
      $f$,
             %L, case when l.%I is not null then jsonb_build_object('valor', l.%I, 'laboratorio_id', l.id,%s
                     'vigente', not exists (select from public.laboratorios m
                        where m.estancia_id = l.estancia_id and m.anulado_en is null and m.%I is not null
                          and (m.tomado_en, m.secuencia) > (l.tomado_en, l.secuencia))) end$f$,
      case c when 'ttpa_seg' then 'ttpa' else c end, c, c,
      case when c = 'pcr' then ' ''unidad'', l.pcr_unidad,' else '' end, c);
  end loop;
  execute replace(d, viejo, nuevo || ')) as valores');
end $$;

-- ── 7. Privilegios ─────────────────────────────────────────────────────────────
-- Puras (las usan lecturas invoker y restricciones): authenticated y service_role las ejecutan.
revoke all on function app.lab_nombre_normal(text) from public, anon;
revoke all on function app.lab_clave_de_nombre(text) from public, anon;
revoke all on function app.lab_unidad_de(text, text) from public, anon;
revoke all on function app.labs_de_fabrica() from public, anon;
revoke all on function app.labs_claves() from public, anon;
revoke all on function app.lab_limite(text, text) from public, anon;
revoke all on function app.rango_lab_valido(text, text, jsonb) from public, anon;
revoke all on function app.lab_limite_corte(text) from public, anon;
revoke all on function app.banderas_labs(jsonb, text) from public, anon;
grant execute on function app.lab_nombre_normal(text), app.lab_clave_de_nombre(text), app.lab_unidad_de(text, text),
  app.labs_de_fabrica(), app.labs_claves(), app.lab_limite(text, text), app.rango_lab_valido(text, text, jsonb),
  app.lab_limite_corte(text), app.banderas_labs(jsonb, text) to authenticated, service_role;
-- Lecturas invoker.
revoke all on function app.config_labs(uuid) from public, anon;
grant execute on function app.config_labs(uuid) to authenticated, service_role;
revoke all on function app.config_labs_de_sesion() from public, anon, service_role;
grant execute on function app.config_labs_de_sesion() to authenticated;
revoke all on function app.labs_ultimos(uuid) from public, anon, service_role;
grant execute on function app.labs_ultimos(uuid) to authenticated;
revoke all on function app.historico_laboratorios(uuid) from public, anon, service_role;
grant execute on function app.historico_laboratorios(uuid) to authenticated;
-- Internas: nadie de la app.
revoke all on function app.lab_otro_nuevo_valido(text, text) from public, anon, authenticated, service_role;
revoke all on function app.labs_exigir_jefe() from public, anon, authenticated, service_role;
revoke all on function app.censo_capturar_ampliados(public.estancias, public.baterias_laboratorio, jsonb)
  from public, anon, authenticated, service_role;
-- El jefe con su sesión.
revoke all on function app.fn_configurar_rango_lab(text, numeric, numeric) from public, anon, service_role;
revoke all on function app.fn_configurar_corte_lab(text, numeric) from public, anon, service_role;
revoke all on function app.fn_configurar_unidad_pcr(text) from public, anon, service_role;
revoke all on function app.fn_configurar_labs_del_pase(text[]) from public, anon, service_role;
revoke all on function app.fn_restaurar_rangos_lab() from public, anon, service_role;
grant execute on function app.fn_configurar_rango_lab(text, numeric, numeric), app.fn_configurar_corte_lab(text, numeric),
  app.fn_configurar_unidad_pcr(text), app.fn_configurar_labs_del_pase(text[]), app.fn_restaurar_rangos_lab()
  to authenticated;
