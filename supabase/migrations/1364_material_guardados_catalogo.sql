-- 1364 · Material: sistemas, juegos y claves usan la regla de los guardados (docs/propuestas/fase-1-guardados.md §3), y lo
-- demás de proveedores y contratos deja de chocar por la versión de la fila.
--
-- Qué se perdía o se rechazaba de más:
--  · Sistemas y juegos: el segundo «Guardar» borraba la pieza que otro acababa de agregar.
--  · Equivalencia: quedaba la última, sin aviso.
--  · Nombre corto y otros nombres: cambiar uno hacía fallar el otro.
--
-- Cómo quedan, con el módulo encendido:
--  · Los renglones de un sistema o de un juego son una lista: lo que cada quien agregó o quitó se aplica a la de ahora.
--    La misma pieza cambiada por dos sí choca; el orden es un solo dato (app.mezclar_renglones_material).
--  · Los otros nombres, igual (app.lista_protegida). La equivalencia, el nombre corto y los datos del sistema, uno por uno.
--  · Quitar un grupo del contrato choca si tiene claves que la persona no vio.
--  · Activar y desactivar, y quitar y reponer una clave, tienen solo dos valores: la primera vez no pueden chocar (si otro ya
--    lo dejó así, contestan lo mismo). Al repetir por mala señal sí: otra persona pudo regresarlo, y repetir lo deshacía.
--  · Agregar grupos y quitar una extensión no pueden chocar: solo agregan, o no hay cómo regresarla.
-- Apagado, o sin lo visto, siguen con la versión de la fila, como antes.
-- La clave contra repetidos vale siempre e incluye lo visto. Repetir contesta lo mismo solo si sigue lo que esa persona dejó:
-- encendido se compara dato por dato y se dice quién lo cambió; apagado, la versión que dejó (app.material_sigue_igual).
--
-- Lo de siempre de cada guardado (validar y escribir) no cambia: pasa a una función interna y la de la app decide qué se
-- le manda. Varias unidades: cada renglón se aparta dentro del servicio de la sesión antes de llamar a la regla.

-- ── Piezas internas ─────────────────────────────────────────────────────────────────────────────
alter function app.fn_guardar_sistema_material(uuid, text, text, text, jsonb, text[], integer) rename to guardar_sistema_material;
alter function app.fn_guardar_juego_material(uuid, text, text[], integer) rename to guardar_juego_material;
alter function app.fn_editar_clave_material(text, text, text[], boolean, integer) rename to guardar_clave_material;
revoke all on function app.guardar_sistema_material(uuid, text, text, text, jsonb, text[], integer),
  app.guardar_juego_material(uuid, text, text[], integer),
  app.guardar_clave_material(text, text, text[], boolean, integer) from public, anon, authenticated, service_role;

-- Repetido sin comparar dato por dato (apagado, sin lo visto, o al crear): la versión tiene que ser la que dejó. Si no, se
-- rechaza como siempre que la versión no es la vista: decir «guardado» sería mentira.
create function app.material_sigue_igual(p_dejo jsonb, p_version integer, p_que text) returns void
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
begin
  if (p_dejo ->> 'version')::integer is distinct from p_version then
    raise exception 'Alguien cambió %', p_que using errcode = 'PT409', hint = 'conflicto_version';
  end if;
end $$;
revoke all on function app.material_sigue_igual(jsonb, integer, text) from public, anon, authenticated, service_role;

-- Los renglones de tres listas (lo visto, lo de ahora, lo nuevo) hechos uno solo. Cada renglón es un dato:
-- «renglon:<clave o juego>», o «renglon:<clave>|<medida>» si la misma pieza va en varias medidas. Con una sola medida, dos
-- que la cambian a medidas distintas chocan.
--  · final: lo de ahora, más lo que agregó o cambió, menos lo que quitó. Lo agregado al final se queda al final.
--  · choques: [{dato, ahora}]; «orden» solo si los dos movieron lo que ya estaba.
--  · p_repetida: ya se había guardado y se manda otra vez. Choca lo que tocó y ya no está como lo dejó, y no hay qué escribir.
--  · p_en_su_lugar: al deshacer, lo que regresa va detrás de su vecino aunque fuera lo último.
create function app.mezclar_renglones_material(
  p_visto jsonb, p_ahora jsonb, p_nuevo jsonb, p_en_su_lugar boolean default false, p_repetida boolean default false,
  out final jsonb, out choques jsonb)
language plpgsql immutable set search_path = pg_catalog, public, pg_temp as $$
declare
  v_filas jsonb;
  v_visto jsonb;
  v_ahora jsonb;
  v_nuevo jsonb;
  o_visto text[];
  o_ahora text[];
  o_nuevo text[];
  v_comun text[];
  s_visto text[];
  s_ahora text[];
  s_nuevo text[];
  v_quedan jsonb := '{}';
  v_base text[];
  v_otra text[];
  v_orden text[];
  k text;
  i integer;
  v_antes text;
begin
  choques := '[]';
  with filas as (
    select l.lado, z.i, z.e,
           coalesce(app.clave_material_canonica(z.e ->> 'clave'), lower(z.e ->> 'juego_id'), '?') as base,
           case when z.e ->> 'juego_id' is null then app.medida_material_comparable(z.e ->> 'medida') else '' end as medida
      from (values ('v', p_visto), ('a', p_ahora), ('n', p_nuevo)) l (lado, lista),
           jsonb_array_elements(l.lista) with ordinality z (e, i)),
  cuantas as (
    select f.base, count(*) filter (where lado = 'v') = 1 and count(*) filter (where lado = 'a') <= 1
                   and count(*) filter (where lado = 'n') <= 1 as sola
      from filas f group by f.base),
  datos as (
    select f.*, 'renglon:' || f.base || case when c.sola or f.medida = '' then '' else '|' || f.medida end as dato,
           jsonb_build_object('m', f.medida, 'o', coalesce(f.e -> 'opcional' = 'true', false),
                              'n', app.renglon_de_texto(f.e ->> 'nota')) as valor
      from filas f join cuantas c using (base))
  select jsonb_object_agg(lado, x) into v_filas from (
    select d.lado, jsonb_build_object(
             'orden', jsonb_agg(d.dato order by d.i),
             'datos', jsonb_object_agg(d.dato, jsonb_build_object('valor', d.valor, 'e', d.e))) as x
      from datos d group by d.lado) y;
  v_visto := coalesce(v_filas #> '{v,datos}', '{}');
  v_ahora := coalesce(v_filas #> '{a,datos}', '{}');
  v_nuevo := coalesce(v_filas #> '{n,datos}', '{}');
  o_visto := array(select jsonb_array_elements_text(v_filas #> '{v,orden}'));
  o_ahora := array(select jsonb_array_elements_text(v_filas #> '{a,orden}'));
  o_nuevo := array(select jsonb_array_elements_text(v_filas #> '{n,orden}'));
  -- Repetida en lo que manda: quien guarda lo dice con su mensaje.
  if cardinality(o_nuevo) <> (select count(*) from jsonb_object_keys(v_nuevo)) then
    final := p_nuevo;
    return;
  end if;

  for k in select distinct x from unnest(o_visto || o_ahora || o_nuevo) x order by x loop
    if v_nuevo #> array[k, 'valor'] is not distinct from v_visto #> array[k, 'valor'] then
      -- No la tocó: como está ahora.
      if v_ahora ? k then
        v_quedan := v_quedan || jsonb_build_object(k, v_ahora #> array[k, 'e']);
      end if;
    else
      if (p_repetida or v_ahora #> array[k, 'valor'] is distinct from v_visto #> array[k, 'valor'])
         and v_ahora #> array[k, 'valor'] is distinct from v_nuevo #> array[k, 'valor'] then
        choques := choques || jsonb_build_object('dato', k, 'ahora', v_ahora #> array[k, 'e']);
      end if;
      if v_nuevo ? k then
        v_quedan := v_quedan || jsonb_build_object(k, v_nuevo #> array[k, 'e']);
      end if;
    end if;
  end loop;

  -- El orden, solo entre lo que está en las tres.
  v_comun := array(select x from unnest(o_visto) x where x = any (o_ahora) and x = any (o_nuevo));
  s_visto := v_comun;
  s_ahora := array(select x from unnest(o_ahora) with ordinality u (x, n) where x = any (v_comun) order by n);
  s_nuevo := array(select x from unnest(o_nuevo) with ordinality u (x, n) where x = any (v_comun) order by n);
  if s_nuevo <> s_visto and (p_repetida or s_ahora <> s_visto) and s_ahora <> s_nuevo then
    choques := choques || jsonb_build_object('dato', 'orden', 'ahora', p_ahora);
  end if;
  if s_nuevo = s_visto then
    v_base := o_ahora; v_otra := o_nuevo;
  else
    v_base := o_nuevo; v_otra := o_ahora;
  end if;
  v_orden := array(select x from unnest(v_base) with ordinality u (x, n) where v_quedan ? x order by n);
  -- Lo que solo está en la otra: detrás de su vecino de antes, o al final si allá iba al final.
  for i in 1 .. cardinality(v_otra) loop
    k := v_otra[i];
    continue when k = any (v_orden) or not v_quedan ? k;
    v_antes := null;
    if p_en_su_lugar or v_otra[i + 1 :] && v_base then
      select x into v_antes from unnest(v_otra[: i - 1]) with ordinality u (x, n)
       where x = any (v_orden) order by n desc limit 1;
      v_orden := case when v_antes is null then array[k] || v_orden
                      else v_orden[: array_position(v_orden, v_antes)] || k
                           || v_orden[array_position(v_orden, v_antes) + 1 :] end;
    else
      v_orden := v_orden || k;
    end if;
  end loop;
  final := coalesce((select jsonb_agg(v_quedan -> x order by n) from unnest(v_orden) with ordinality u (x, n)), '[]');
end $$;

-- Rechaza con lo mismo que app.guardado_choque, cuando los datos están en varios renglones de una tabla.
-- p_datos: [{dato, ahora, registro, columnas}].
create function app.choque_de_renglones(p_tabla text, p_datos jsonb) returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if jsonb_array_length(p_datos) = 0 then
    return;
  end if;
  raise exception 'Alguien lo cambió mientras lo veías. Revísalo antes de guardar'
    using errcode = 'PT409', hint = 'dato_cambio', detail = jsonb_build_object('datos', (
      select jsonb_agg(jsonb_build_object('dato', d ->> 'dato', 'ahora', d -> 'ahora')
                       || app.guardado_ultimo_cambio(p_tabla, (d ->> 'registro')::uuid,
                                                     array(select jsonb_array_elements_text(d -> 'columnas')))
                       order by d ->> 'dato')
        from jsonb_array_elements(p_datos) d))::text;
end $$;

-- ── 1. Sistemas ─────────────────────────────────────────────────────────────────────────────────
-- p_visto: {nombre, region, para, cie9: [...], renglones: [los de p_renglones, como se vieron]}. Nulo al crear.
create function app.fn_guardar_sistema_material(
  p_id uuid, p_nombre text, p_region text, p_para text, p_renglones jsonb, p_cie9_prefijos text[], p_version integer,
  p_visto jsonb default null, p_clave uuid default null)
returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  s public.sistemas_material;
  v_datos jsonb := jsonb_build_object('nombre', app.renglon_de_texto(p_nombre), 'region', app.renglon_de_texto(p_region),
                                      'para', app.renglon_de_texto(p_para));
  v_ahora jsonb;
  v_nuevo jsonb;
  v_renglones jsonb;
  v_cie9 text[];
  v_que text;
  m record;
  v_id uuid;
  r jsonb;
begin
  if p_id is not null then
    select * into s from public.sistemas_material x
     where x.id = p_id and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id
       for update;
    if s.id is null then
      raise exception 'Ese sistema no es de tu servicio' using errcode = '42501';
    end if;
  end if;
  r := app.guardado_repetido(p_clave, 'sistema_material', jsonb_build_object(
    'id', p_id, 'datos', v_datos, 'renglones', p_renglones, 'cie9', p_cie9_prefijos, 'visto', p_visto));
  if r is not null and (s.id is null or p_visto is null or not app.guardados_protegidos('material')) then
    perform app.material_sigue_igual(r, (select x.version from public.sistemas_material x
                                          where x.id = (r ->> 'id')::uuid and x.servicio_id = j.servicio_id), 'este sistema');
    return (r ->> 'id')::uuid;
  end if;
  if s.id is null or p_visto is null or not app.guardados_protegidos('material')
     or jsonb_typeof(p_renglones) is distinct from 'array' then
    v_id := app.guardar_sistema_material(p_id, p_nombre, p_region, p_para, p_renglones, p_cie9_prefijos, p_version);
    perform app.guardado_listo(p_clave, jsonb_build_object('id', v_id, 'version', (
      select x.version from public.sistemas_material x where x.id = v_id and x.servicio_id = j.servicio_id)));
    return v_id;
  end if;
  if jsonb_typeof(p_visto -> 'renglones') is distinct from 'array' or jsonb_typeof(p_visto -> 'cie9') is distinct from 'array' then
    raise exception 'Falta lo que se vio de: renglones' using errcode = '22023', hint = 'falta_visto';
  end if;

  v_ahora := jsonb_build_object('nombre', s.nombre, 'region', s.region, 'para', s.para);
  v_nuevo := app.datos_tocados(p_visto, v_datos);
  if r is null then
    v_que := app.revisar_guardado('material', 'public.sistemas_material', s.id, p_visto, v_ahora, v_nuevo);
  else
    perform app.material_revisar_repetido('public.sistemas_material', s.id, p_visto, v_ahora, v_nuevo);
  end if;
  v_datos := v_ahora || v_nuevo;
  v_cie9 := app.lista_protegida('material', array(select jsonb_array_elements_text(p_visto -> 'cie9')), s.cie9_prefijos,
                                app.prefijos_cie9_de(p_cie9_prefijos));
  if r is not null and not (v_cie9 <@ s.cie9_prefijos and s.cie9_prefijos <@ v_cie9) then
    perform app.guardado_choque('dato_cambio', 'public.sistemas_material', s.id, '{cie9}',
                                jsonb_build_object('cie9', s.cie9_prefijos), '{"cie9": ["cie9_prefijos"]}');
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('tipo', x.tipo, 'clave', x.clave, 'medida', x.medida, 'juego_id', x.juego_id,
                                               'opcional', x.opcional, 'nota', x.nota) order by x.orden, x.id), '[]')
    into v_renglones from public.sistema_renglones x
   where x.servicio_id = j.servicio_id and x.sistema_id = s.id and x.activo;
  m := app.mezclar_renglones_material(p_visto -> 'renglones', v_renglones, p_renglones, p_repetida => r is not null);
  perform app.choque_de_renglones('public.sistema_renglones', (
    select coalesce(jsonb_agg(d || jsonb_build_object(
             'columnas', case when d ->> 'dato' = 'orden' then '["orden"]'::jsonb
                              else '["opcional", "nota", "medida", "activo"]' end,
             'registro', (select x.id from public.sistema_renglones x
                           where x.servicio_id = j.servicio_id and x.sistema_id = s.id
                             and (d ->> 'dato' = 'orden'
                                  or 'renglon:' || coalesce(x.clave, x.juego_id::text) = split_part(d ->> 'dato', '|', 1)
                                     and (position('|' in d ->> 'dato') = 0
                                          or x.medida_comparable = split_part(d ->> 'dato', '|', 2)))
                           order by x.actualizado_en desc, x.version desc, x.id limit 1))), '[]')
      from jsonb_array_elements(m.choques) d));
  if r is not null then
    return (r ->> 'id')::uuid;
  end if;

  if v_que = 'igual' and v_cie9 = s.cie9_prefijos and m.final = v_renglones and not s.por_revisar then
    v_id := s.id;
  else
    v_id := app.guardar_sistema_material(s.id, v_datos ->> 'nombre', v_datos ->> 'region', v_datos ->> 'para', m.final,
                                         v_cie9, s.version);
  end if;
  perform app.guardado_listo(p_clave, jsonb_build_object('id', v_id, 'version', (
      select x.version from public.sistemas_material x where x.id = v_id and x.servicio_id = j.servicio_id)));
  return v_id;
end $$;

-- ── 2. Juegos ───────────────────────────────────────────────────────────────────────────────────
-- p_visto: {nombre, claves: [...]}. Nulo al crear.
create function app.fn_guardar_juego_material(
  p_id uuid, p_nombre text, p_claves text[], p_version integer, p_visto jsonb default null, p_clave uuid default null)
returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  g public.juegos_material;
  v_nombre text := app.renglon_de_texto(p_nombre);
  v_nuevo jsonb;
  v_que text;
  v_claves text[];
  m record;
  v_id uuid;
  r jsonb;
begin
  if p_id is not null then
    select * into g from public.juegos_material x
     where x.id = p_id and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id
       for update;
    if g.id is null then
      raise exception 'Ese juego no es de tu servicio' using errcode = '42501';
    end if;
  end if;
  r := app.guardado_repetido(p_clave, 'juego_material',
                             jsonb_build_object('id', p_id, 'nombre', v_nombre, 'claves', p_claves, 'visto', p_visto));
  if r is not null and (g.id is null or p_visto is null or not app.guardados_protegidos('material')) then
    perform app.material_sigue_igual(r, (select x.version from public.juegos_material x
                                          where x.id = (r ->> 'id')::uuid and x.servicio_id = j.servicio_id), 'este juego');
    return (r ->> 'id')::uuid;
  end if;
  if g.id is null or p_visto is null or not app.guardados_protegidos('material') or p_claves is null then
    v_id := app.guardar_juego_material(p_id, p_nombre, p_claves, p_version);
    perform app.guardado_listo(p_clave, jsonb_build_object('id', v_id, 'version', (
      select x.version from public.juegos_material x where x.id = v_id and x.servicio_id = j.servicio_id)));
    return v_id;
  end if;
  if jsonb_typeof(p_visto -> 'claves') is distinct from 'array' then
    raise exception 'Falta lo que se vio de: claves' using errcode = '22023', hint = 'falta_visto';
  end if;

  v_nuevo := app.datos_tocados(p_visto, jsonb_build_object('nombre', v_nombre));
  if r is null then
    v_que := app.revisar_guardado('material', 'public.juegos_material', g.id, p_visto,
                                  jsonb_build_object('nombre', g.nombre), v_nuevo);
  else
    perform app.material_revisar_repetido('public.juegos_material', g.id, p_visto, jsonb_build_object('nombre', g.nombre), v_nuevo);
  end if;
  v_claves := array(select x.clave from public.juego_claves x
                     where x.servicio_id = j.servicio_id and x.juego_id = g.id and x.activo order by x.orden, x.clave);
  -- Una pieza está o no está: solo puede chocar el orden o, al repetir, que alguien quitó lo agregado o regresó lo quitado.
  m := app.mezclar_renglones_material(
    (select coalesce(jsonb_agg(jsonb_build_object('clave', x) order by n), '[]')
       from jsonb_array_elements_text(p_visto -> 'claves') with ordinality u (x, n)),
    (select coalesce(jsonb_agg(jsonb_build_object('clave', x) order by n), '[]') from unnest(v_claves) with ordinality u (x, n)),
    (select coalesce(jsonb_agg(jsonb_build_object('clave', x) order by n), '[]') from unnest(p_claves) with ordinality u (x, n)),
    p_repetida => r is not null);
  perform app.choque_de_renglones('public.juego_claves', (
    select coalesce(jsonb_agg(jsonb_build_object(
             'dato', d.dato, 'ahora', to_jsonb(v_claves), 'columnas', case d.dato when 'orden' then '["orden"]'::jsonb else '["activo"]' end,
             'registro', (select x.id from public.juego_claves x
                           where x.servicio_id = j.servicio_id and x.juego_id = g.id
                           order by x.actualizado_en desc, x.version desc, x.id limit 1))), '[]')
      from (select distinct case x ->> 'dato' when 'orden' then 'orden' else 'claves' end as dato
              from jsonb_array_elements(m.choques) x) d));
  if r is not null then
    return (r ->> 'id')::uuid;
  end if;

  if v_que = 'igual' and v_claves = array(select e ->> 'clave' from jsonb_array_elements(m.final) with ordinality u (e, n) order by n) then
    v_id := g.id;
  else
    v_id := app.guardar_juego_material(
      g.id, coalesce(v_nuevo ->> 'nombre', g.nombre),
      array(select e ->> 'clave' from jsonb_array_elements(m.final) with ordinality u (e, n) order by n), g.version);
  end if;
  perform app.guardado_listo(p_clave, jsonb_build_object('id', v_id, 'version', (
      select x.version from public.juegos_material x where x.id = v_id and x.servicio_id = j.servicio_id)));
  return v_id;
end $$;

-- ── 3. Claves: nombre corto, otros nombres y equivalencias ──────────────────────────────────────
create function app.nombres_como_renglones(p text[]) returns jsonb
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('juego_id', x) order by i), '[]') from unnest(p) with ordinality u (x, i)
$$;

-- Lo que contesta un guardado de clave. «antes» y «dejo» solo si escribió; si no caben en la clave contra repetidos, tampoco.
create function app.clave_material_reemplazo(p_servicio uuid, p_clave text, p_antes public.claves_material, p_version integer)
returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_antes jsonb := jsonb_build_object('nombre_corto', p_antes.nombre_corto, 'otros_nombres', p_antes.otros_nombres,
                                      'oculta', coalesce(p_antes.oculta, false));
  v_dejo jsonb;
  v jsonb;
begin
  select jsonb_build_object('nombre_corto', x.nombre_corto, 'otros_nombres', x.otros_nombres, 'oculta', x.oculta)
    into v_dejo from public.claves_material x where x.servicio_id = p_servicio and x.clave = p_clave;
  v := jsonb_build_object('version', p_version, 'antes', v_antes, 'dejo', v_dejo);
  return case when v_antes = v_dejo or length(v::text) > 2000 then jsonb_build_object('version', p_version) else v end;
end $$;
revoke all on function app.nombres_como_renglones(text[]),
  app.clave_material_reemplazo(uuid, text, public.claves_material, integer) from public, anon, authenticated, service_role;

-- p_visto: {nombre_corto, otros_nombres, oculta}; nulo = lo de fábrica, como en los parámetros. Al deshacer lleva además
-- "deshacer": true, para que un nombre quitado regrese a su lugar.
-- Contesta {version, antes, dejo}: lo que este guardado reemplazó y cómo quedó, para «Deshacer». Sin ellos, ya estaba igual.
create function app.fn_editar_clave_material(
  p_clave text, p_nombre_corto text, p_otros_nombres text[], p_oculta boolean, p_version integer,
  p_visto jsonb default null, p_guardado uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  n public.claves_material_nacional;
  c public.claves_material;
  v_visto jsonb := p_visto;
  v_datos jsonb;
  v_ahora jsonb;
  v_nuevo jsonb;
  v_otros text[];
  v_que text;
  m record;
  v_version integer;
  r jsonb;
begin
  select * into n from public.claves_material_nacional x where x.clave = app.clave_material_canonica(p_clave);
  if n.clave is null then
    raise exception 'Esa clave no está en el catálogo' using errcode = '22023';
  end if;
  r := app.guardado_repetido(p_guardado, 'clave_material', jsonb_build_object(
    'clave', n.clave, 'nombre', p_nombre_corto, 'otros', p_otros_nombres, 'oculta', p_oculta, 'visto', p_visto));
  if r is not null and (p_visto is null or p_oculta is null or not app.guardados_protegidos('material')) then
    perform app.material_sigue_igual(r, (select x.version from public.claves_material x
                                          where x.servicio_id = j.servicio_id and x.clave = n.clave), 'esta clave');
    return r;
  end if;
  if p_visto is null or p_oculta is null or not app.guardados_protegidos('material') then
    select * into c from public.claves_material x
     where x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id and x.clave = n.clave
       for update;
    v_version := app.guardar_clave_material(p_clave, p_nombre_corto, p_otros_nombres, p_oculta, p_version);
    return app.guardado_listo(p_guardado, app.clave_material_reemplazo(j.servicio_id, n.clave, c, v_version));
  end if;
  if not p_visto ? 'otros_nombres' then
    raise exception 'Falta lo que se vio de: otros_nombres' using errcode = '22023', hint = 'falta_visto';
  end if;

  -- Quien escribió el nombre de fábrica lo vio con su texto; guardado es nulo.
  if v_visto ->> 'nombre_corto' = n.nombre_corto then
    v_visto := jsonb_set(v_visto, '{nombre_corto}', 'null');
  end if;
  -- La primera vez que alguien la cambia todavía no tiene renglón que apartar.
  insert into public.claves_material (unidad_id, servicio_id, clave, oculta, creado_por, actualizado_por)
  values (j.unidad_id, j.servicio_id, n.clave, false, j.id, j.id)
  on conflict (servicio_id, clave) do nothing;
  select * into c from public.claves_material x
   where x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id and x.clave = n.clave
     for update;
  v_datos := jsonb_build_object('nombre_corto', nullif(app.renglon_de_texto(p_nombre_corto), n.nombre_corto), 'oculta', p_oculta);
  v_ahora := jsonb_build_object('nombre_corto', c.nombre_corto, 'oculta', c.oculta);
  v_nuevo := app.datos_tocados(v_visto, v_datos);
  if r is null then
    v_que := app.revisar_guardado('material', 'public.claves_material', c.id, v_visto, v_ahora, v_nuevo);
  else
    perform app.material_revisar_repetido('public.claves_material', c.id, v_visto, v_ahora, v_nuevo);
  end if;
  v_datos := v_ahora || v_nuevo;
  if cardinality(p_otros_nombres) > (select count(distinct lower(app.sin_acentos(x))) from unnest(p_otros_nombres) x) then
    raise exception 'Otro nombre repetido' using errcode = '22023';
  end if;
  -- Un nombre está o no está: solo puede chocar el orden.
  m := app.mezclar_renglones_material(
    app.nombres_como_renglones(case when jsonb_typeof(p_visto -> 'otros_nombres') = 'array'
      then array(select jsonb_array_elements_text(p_visto -> 'otros_nombres')) else n.otros_nombres end),
    app.nombres_como_renglones(coalesce(c.otros_nombres, n.otros_nombres)),
    app.nombres_como_renglones(coalesce(p_otros_nombres, n.otros_nombres)), p_visto @> '{"deshacer": true}');
  if jsonb_array_length(m.choques) > 0 then
    perform app.guardado_choque('dato_cambio', 'public.claves_material', c.id, '{otros_nombres}',
                                jsonb_build_object('otros_nombres', coalesce(c.otros_nombres, n.otros_nombres)), '{}');
  end if;
  v_otros := array(select e ->> 'juego_id' from jsonb_array_elements(m.final) with ordinality u (e, i) order by i);
  -- El mismo nombre agregado por dos, uno con acento o mayúscula: queda el primero.
  v_otros := array(select o from (select x as o, i, row_number() over (partition by lower(app.sin_acentos(x)) order by i) as v
                                    from unnest(v_otros) with ordinality u (x, i)) d where v = 1 order by i);
  if r is not null then
    -- Repetir tendría que dejarlos como están; si no, alguien quitó, regresó o movió lo suyo.
    if v_otros <> coalesce(c.otros_nombres, n.otros_nombres) then
      perform app.guardado_choque('dato_cambio', 'public.claves_material', c.id, '{otros_nombres}',
                                  jsonb_build_object('otros_nombres', coalesce(c.otros_nombres, n.otros_nombres)), '{}');
    end if;
    return r;
  end if;
  if v_que = 'igual' and v_otros = coalesce(c.otros_nombres, n.otros_nombres) then
    v_version := c.version;
  else
    v_version := app.guardar_clave_material(n.clave, v_datos ->> 'nombre_corto', v_otros, (v_datos ->> 'oculta')::boolean,
                                            c.version);
  end if;
  return app.guardado_listo(p_guardado, app.clave_material_reemplazo(j.servicio_id, n.clave, c, v_version));
end $$;

drop function app.fn_marcar_equivalencia(text, text, text);
-- Nulo = nadie lo ha dicho: a eso regresa «Deshacer» si antes no había nada. No se borra el renglón.
alter table public.claves_equivalentes alter column veredicto drop not null;
-- p_visto: {"veredicto": "misma" | "distinta" | null}. p_veredicto nulo, solo al deshacer (con lo visto).
-- Contesta {"antes": lo que este guardado reemplazó}; {} si ya estaba igual.
create function app.fn_marcar_equivalencia(
  p_clave_a text, p_clave_b text, p_veredicto text, p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  v_a text := app.clave_material_canonica(p_clave_a);
  v_b text := app.clave_material_canonica(p_clave_b);
  q public.claves_equivalentes;
  r jsonb;
begin
  if p_veredicto not in ('misma', 'distinta') or p_veredicto is null and p_visto is null then
    raise exception 'Veredicto desconocido' using errcode = '22023';
  end if;
  if v_a is null or v_b is null
     or (select count(*) from public.claves_material_nacional x where x.clave in (v_a, v_b))
        <> (case when v_a = v_b then 1 else 2 end) then
    raise exception 'Esa clave no está en el catálogo' using errcode = '22023';
  end if;
  if v_a = v_b then
    raise exception 'Una clave no es equivalente de sí misma' using errcode = '22023';
  end if;
  r := app.guardado_repetido(p_clave, 'equivalencia_material', jsonb_build_object(
    'a', least(v_a, v_b), 'b', greatest(v_a, v_b), 'veredicto', p_veredicto, 'visto', p_visto));
  if r is not null then
    select * into q from public.claves_equivalentes x
     where x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id
       and x.clave_a = least(v_a, v_b) and x.clave_b = greatest(v_a, v_b)
       for update;
    -- Sin versión que comparar: el veredicto.
    if (p_visto is null or not app.guardados_protegidos('material')) and q.veredicto is distinct from p_veredicto then
      raise exception 'Alguien cambió esta equivalencia' using errcode = 'PT409', hint = 'conflicto_version';
    end if;
    perform app.material_revisar_repetido('public.claves_equivalentes', q.id, p_visto, jsonb_build_object('veredicto', q.veredicto),
                                 jsonb_build_object('veredicto', p_veredicto));
    return r;
  end if;
  insert into public.claves_equivalentes (unidad_id, servicio_id, clave_a, clave_b, veredicto, creado_por, actualizado_por)
  select j.unidad_id, j.servicio_id, least(v_a, v_b), greatest(v_a, v_b), p_veredicto, j.id, j.id where p_veredicto is not null
  on conflict (servicio_id, clave_a, clave_b) do nothing;
  if found then
    return app.guardado_listo(p_clave, '{"antes": null}');
  end if;
  select * into q from public.claves_equivalentes x
   where x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id
     and x.clave_a = least(v_a, v_b) and x.clave_b = greatest(v_a, v_b)
     for update;
  r := '{}';
  if app.revisar_guardado('material', 'public.claves_equivalentes', q.id, p_visto,
                          jsonb_build_object('veredicto', q.veredicto), jsonb_build_object('veredicto', p_veredicto)) = 'guardar'
     and q.veredicto is distinct from p_veredicto then
    update public.claves_equivalentes x set veredicto = p_veredicto, actualizado_por = j.id where x.id = q.id;
    r := jsonb_build_object('antes', q.veredicto);
  end if;
  return app.guardado_listo(p_clave, r);
end $$;

-- La ficha dice también con cuáles ya se dijo que no: sin eso, la pantalla no sabría qué vio.
do $$
declare
  t text := pg_get_functiondef('app.clave_material(text)'::regprocedure);
  a constant text := 'version integer, equivalentes jsonb)';
begin
  if position(a in t) = 0 then
    raise exception '1364: app.clave_material no es la que se esperaba';
  end if;
  t := replace(t, a, 'version integer, equivalentes jsonb, distintas text[])');
  t := replace(t, E'\n      from public.claves_material_nacional n\n', E',\n'
    || E'           array(select case when d.clave_a = n.clave then d.clave_b else d.clave_a end\n'
    || E'                   from public.claves_equivalentes d\n'
    || E'                  where d.servicio_id = l.servicio and d.unidad_id = l.unidad and d.veredicto = ''distinta''\n'
    || E'                    and n.clave in (d.clave_a, d.clave_b) order by 1)\n'
    || E'      from public.claves_material_nacional n\n');
  if position('''distinta''' in t) = 0 then
    raise exception '1364: app.clave_material no es la que se esperaba';
  end if;
  drop function app.clave_material(text);
  execute t;
end $$;

-- ── 4. Lo demás de proveedores y contratos ──────────────────────────────────────────────────────
-- Dos valores (activo o no): la primera vez, si ahora no es lo que vio, es lo que quiere. Al repetir, alguien pudo
-- regresarlo. p_visto: {"activo": lo que decía la pantalla}.
do $$
declare
  x record;
  f regprocedure;
  t text;
  v text;
begin
  for x in select * from (values
    ('sistema_material', 'sistemas_material', 'activo', '%s.activo', 'este sistema'),
    ('juego_material', 'juegos_material', 'activo', '%s.activo', 'este juego'),
    ('empresa_proveedora', 'empresas_proveedoras', 'activo', '%s.activo', 'este proveedor'),
    ('contrato_material', 'contratos_material', 'desactivado_en', '%s.desactivado_en is null', 'este contrato')) y (nombre, tabla, columna, ahora, que)
  loop
    f := format('app.fn_activar_%s(uuid, boolean, integer)', x.nombre)::regprocedure;
    t := pg_get_functiondef(f);
    v := (regexp_match(t, 'if p_version is null or ([a-z])\.version <> p_version then'))[1];
    if v is null or position('p_version integer)' in t) = 0 or position(E'\nbegin\n' in t) = 0 then
      raise exception '1364: % no es la que se esperaba', f;
    end if;
    t := replace(t, 'p_version integer)', 'p_version integer, p_visto jsonb DEFAULT NULL::jsonb, p_clave uuid DEFAULT NULL::uuid)');
    t := regexp_replace(t, E'\nbegin\n', E'\n  r jsonb;\nbegin\n');
    t := regexp_replace(t, 'return (v_version|[a-z]\.version);',
                        'return (app.guardado_listo(p_clave, jsonb_build_object(''version'', \1)) ->> ''version'')::integer;', 'g');
    t := replace(t, format('if p_version is null or %s.version <> p_version then', v), format($q$r := app.guardado_repetido(p_clave, 'activar_%1$s', jsonb_build_object('id', p_id, 'activo', p_activo, 'visto', p_visto));
  if r is not null then
    if p_visto is null or not app.guardados_protegidos('material') then
      perform app.material_sigue_igual(r, %2$s.version, '%6$s');
    end if;
    perform app.material_revisar_repetido('public.%3$s', %2$s.id, p_visto, jsonb_build_object('activo', %4$s),
                                          jsonb_build_object('activo', p_activo), '{"activo": ["%5$s"]}');
    return (r ->> 'version')::integer;
  end if;
  if (p_version is null or %2$s.version <> p_version) and not app.guardados_protegidos('material') then$q$,
      x.nombre, v, x.tabla, format(x.ahora, v), x.columna, x.que));
    execute format('drop function %s', f);
    execute t;
    f := format('app.fn_activar_%s(uuid, boolean, integer, jsonb, uuid)', x.nombre)::regprocedure;
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
    execute format('comment on function %s is %L', f,
                   'guardado: activo o no; si otro ya lo dejó así, contesta lo mismo. Al repetir, choca si alguien lo regresó');
  end loop;
end $$;

-- Quitar o reponer una clave y se repite: ¿sigue como la dejó? p_visto: {"en_contrato": lo que decía la pantalla}.
create function app.clave_de_contrato_repetida(
  p_dejo jsonb, k public.contrato_claves, p_version integer, p_visto jsonb, p_en_contrato boolean, p_hoy date) returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_visto is null or not app.guardados_protegidos('material') then
    perform app.material_sigue_igual(p_dejo, p_version, 'este contrato');
  end if;
  perform app.material_revisar_repetido(
    'public.contrato_claves', k.id, p_visto,
    jsonb_build_object('en_contrato', k.activo and coalesce(k.pasa_en > p_hoy, true)),
    jsonb_build_object('en_contrato', p_en_contrato), '{"en_contrato": ["activo", "pasa_en"]}');
end $$;
revoke all on function app.clave_de_contrato_repetida(jsonb, public.contrato_claves, integer, jsonb, boolean, date)
  from public, anon, authenticated, service_role;

drop function app.fn_quitar_clave_contrato(uuid, integer);
create function app.fn_quitar_clave_contrato(
  p_fila uuid, p_version integer, p_visto jsonb default null, p_clave uuid default null) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  v_hoy date := app.hoy_del_servicio(j.servicio_id);
  v_por_dato boolean := app.guardados_protegidos('material');
  k public.contrato_claves;
  c public.contratos_material;
  v_version integer;
  r jsonb;
begin
  select * into k from public.contrato_claves x
   where x.id = p_fila and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id;
  if k.id is null then
    raise exception 'Esa clave no es de tu servicio' using errcode = '42501';
  end if;
  r := app.guardado_repetido(p_clave, 'quitar_clave_contrato', jsonb_build_object('fila', k.id, 'visto', p_visto));
  if r is null and not k.activo and not v_por_dato then
    raise exception 'Esa clave no es de tu servicio' using errcode = '42501';
  end if;
  c := app.contrato_apartado(j, k.contrato_id, p_version, v_por_dato or r is not null);
  -- Con el contrato ya apartado: mientras esperaba, otro pudo quitarla.
  select * into k from public.contrato_claves x where x.id = k.id and x.servicio_id = j.servicio_id;
  if r is not null then
    perform app.clave_de_contrato_repetida(r, k, c.version, p_visto, false, v_hoy);
    return (r ->> 'version')::integer;
  end if;
  if v_por_dato and (not k.activo or k.pasa_en <= v_hoy) then
    perform app.guardado_listo(p_clave, jsonb_build_object('version', c.version));
    return c.version;
  end if;
  if k.pasa_en is not null and k.pasa_en <= v_hoy then
    raise exception 'Esa clave ya no está en el contrato desde el %', to_char(k.pasa_en, 'DD/MM/YYYY')
      using errcode = '22023';
  end if;
  -- El motivo del aviso de cambio de proveedor (1282).
  perform set_config('app.material_accion', 'clave quitada', true);
  if v_hoy <= k.vigente_desde then
    update public.contrato_claves x set activo = false, actualizado_por = j.id where x.id = k.id;
  else
    update public.contrato_claves x set pasa_en = v_hoy, actualizado_por = j.id where x.id = k.id;
  end if;
  perform app.recalcular_vigencias_contrato(c.id);
  perform set_config('app.material_accion', '', true);
  update public.contratos_material x set actualizado_por = j.id where x.id = c.id
  returning x.version into v_version;
  perform app.guardado_listo(p_clave, jsonb_build_object('version', v_version));
  return v_version;
end $$;
comment on function app.fn_quitar_clave_contrato(uuid, integer, jsonb, uuid) is
  'guardado: está o no está; si otro ya la quitó, contesta lo mismo. Al repetir, choca si alguien la repuso';

drop function app.fn_reponer_clave_contrato(uuid, integer);
create function app.fn_reponer_clave_contrato(
  p_fila uuid, p_version integer, p_visto jsonb default null, p_clave uuid default null) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  k public.contrato_claves;
  c public.contratos_material;
  ch record;
  v_version integer;
  r jsonb;
begin
  select * into k from public.contrato_claves x
   where x.id = p_fila and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id;
  if k.id is null then
    raise exception 'Esa clave no es de tu servicio' using errcode = '42501';
  end if;
  r := app.guardado_repetido(p_clave, 'reponer_clave_contrato', jsonb_build_object('fila', k.id, 'visto', p_visto));
  if r is null and not k.activo then
    raise exception 'Esa clave no es de tu servicio' using errcode = '42501';
  end if;
  c := app.contrato_apartado(j, k.contrato_id, p_version, r is not null or app.guardados_protegidos('material'));
  select * into k from public.contrato_claves x where x.id = k.id and x.servicio_id = j.servicio_id;
  if r is not null then
    perform app.clave_de_contrato_repetida(r, k, c.version, p_visto, true, app.hoy_del_servicio(j.servicio_id));
    return (r ->> 'version')::integer;
  end if;
  if not k.activo then
    raise exception 'Esa clave ya no está en el contrato' using errcode = '22023';
  end if;
  if k.pasa_en is null then
    perform app.guardado_listo(p_clave, jsonb_build_object('version', c.version));
    return c.version;
  end if;
  select e.nombre as empresa, oc.numero into ch
    from public.contrato_claves o
    join public.contratos_material oc on oc.id = o.contrato_id and oc.servicio_id = j.servicio_id and oc.activo
    join public.empresas_proveedoras e on e.id = oc.empresa_id and e.servicio_id = j.servicio_id
   where o.servicio_id = j.servicio_id and o.clave = k.clave and o.id <> k.id and o.activo
     and o.vigente_hasta > k.pasa_en and o.vigente_desde < c.vigente_hasta + 1
   order by o.vigente_desde
   limit 1;
  if found then
    raise exception 'Esa clave ya la trae % (contrato %): no se puede volver a poner aquí', ch.empresa, ch.numero
      using errcode = '22023', hint = 'exclusividad';
  end if;
  perform set_config('app.material_accion', 'clave vuelta a poner', true);
  begin
    update public.contrato_claves x set pasa_en = null, actualizado_por = j.id where x.id = k.id;
    perform app.recalcular_vigencias_contrato(c.id);
  exception when exclusion_violation then
    raise exception 'Esa clave quedaría con dos proveedores a la vez' using errcode = '22023', hint = 'exclusividad';
  end;
  perform set_config('app.material_accion', '', true);
  update public.contratos_material x set actualizado_por = j.id where x.id = c.id
  returning x.version into v_version;
  perform app.guardado_listo(p_clave, jsonb_build_object('version', v_version));
  return v_version;
end $$;
comment on function app.fn_reponer_clave_contrato(uuid, integer, jsonb, uuid) is
  'guardado: está o no está; si otro ya la repuso, contesta lo mismo. Al repetir, choca si alguien la quitó';

do $$
declare
  t text := pg_get_functiondef('app.fn_agregar_grupos_contrato(uuid, jsonb, integer)'::regprocedure);
begin
  if position('app.contrato_para_cambiar(j, p_contrato, p_version)' in t) = 0 then
    raise exception '1364: app.fn_agregar_grupos_contrato no es la que se esperaba';
  end if;
  execute replace(t, 'app.contrato_para_cambiar(j, p_contrato, p_version)',
                  'app.contrato_apartado(j, p_contrato, p_version, app.guardados_protegidos(''material''))');
end $$;
comment on function app.fn_agregar_grupos_contrato(uuid, jsonb, integer) is
  'guardado: solo agrega; lo que ya está en el contrato se queda como está';

create or replace function app.fn_anular_extension_contrato(p_id uuid, p_version integer) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  v_por_dato boolean := app.guardados_protegidos('material');
  x public.contrato_extensiones;
begin
  select * into x from public.contrato_extensiones y
   where y.id = p_id and y.servicio_id = j.servicio_id and y.unidad_id = j.unidad_id and (y.activo or v_por_dato)
     for update;
  if x.id is null then
    raise exception 'Esa extensión no es de tu servicio' using errcode = '42501';
  end if;
  if not x.activo then
    return;
  end if;
  if p_version is null or x.version <> p_version then
    raise exception 'Alguien cambió esta extensión' using errcode = 'PT409', hint = 'conflicto_version';
  end if;
  update public.contrato_extensiones y set activo = false, actualizado_por = j.id where y.id = x.id;
end $$;
comment on function app.fn_anular_extension_contrato(uuid, integer) is
  'guardado: una extensión no se edita, solo se quita; si otro ya la quitó, contesta lo mismo';

-- Quitar un grupo se lleva sus claves: si otro le agregó una que la persona no vio, se le dice. Al repetir, si alguien lo
-- volvió a agregar, también.
drop function app.fn_quitar_grupo_contrato(uuid, integer);
create function app.fn_quitar_grupo_contrato(
  p_grupo uuid, p_version integer, p_visto jsonb default null, p_clave uuid default null)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.exigir_jefatura_de_material();
  v_por_dato boolean := p_visto is not null and app.guardados_protegidos('material');
  g public.contrato_grupos;
  c public.contratos_material;
  v_claves jsonb;
  v_nueva uuid;
  v_version integer;
  r jsonb;
begin
  select * into g from public.contrato_grupos x
   where x.id = p_grupo and x.servicio_id = j.servicio_id and x.unidad_id = j.unidad_id;
  if g.id is null then
    raise exception 'Ese grupo no es de tu servicio' using errcode = '42501';
  end if;
  r := app.guardado_repetido(p_clave, 'quitar_grupo_contrato', jsonb_build_object('grupo', g.id, 'visto', p_visto));
  if r is null and not g.activo and not v_por_dato then
    raise exception 'Ese grupo no es de tu servicio' using errcode = '42501';
  end if;
  c := app.contrato_apartado(j, g.contrato_id, p_version, v_por_dato or r is not null);
  select * into g from public.contrato_grupos x where x.id = g.id and x.servicio_id = j.servicio_id;
  if r is not null and not v_por_dato then
    perform app.material_sigue_igual(r, c.version, 'este contrato');
  end if;
  if r is not null and not g.activo then
    return (r ->> 'version')::integer;
  end if;
  if v_por_dato and not g.activo then
    perform app.guardado_listo(p_clave, jsonb_build_object('version', c.version));
    return c.version;
  end if;
  select coalesce(jsonb_agg(k.clave order by k.orden, k.clave), '[]'),
         (array_agg(k.id order by k.actualizado_en desc, k.id) filter (where not coalesce(p_visto -> 'claves', '[]') ? k.clave))[1]
    into v_claves, v_nueva
    from public.contrato_claves k where k.servicio_id = j.servicio_id and k.grupo_id = g.id and k.activo;
  if r is not null then
    perform app.guardado_choque('dato_cambio', 'public.contrato_grupos', g.id, '{grupo}',
                                jsonb_build_object('grupo', v_claves), '{"grupo": ["activo"]}');
  end if;
  -- Que falte alguna de las que vio no estorba: iba a quitarlas.
  perform app.revisar_guardado('material', 'public.contrato_claves', v_nueva, p_visto,
                               jsonb_build_object('claves', case when v_nueva is null then coalesce(p_visto -> 'claves', '[]')
                                                                 else v_claves end),
                               '{"claves": []}', '{"claves": ["activo", "grupo_id"]}');
  update public.contrato_claves k set activo = false, actualizado_por = j.id
   where k.servicio_id = j.servicio_id and k.grupo_id = g.id and k.activo;
  update public.contrato_grupos x set activo = false, actualizado_por = j.id where x.id = g.id;
  update public.contratos_material x set actualizado_por = j.id where x.id = c.id
  returning x.version into v_version;
  perform app.guardado_listo(p_clave, jsonb_build_object('version', v_version));
  return v_version;
end $$;

-- ── Permisos: los de antes ──────────────────────────────────────────────────────────────────────
do $$
declare
  f regprocedure;
begin
  foreach f in array array[
    'app.fn_guardar_sistema_material(uuid, text, text, text, jsonb, text[], integer, jsonb, uuid)',
    'app.fn_guardar_juego_material(uuid, text, text[], integer, jsonb, uuid)',
    'app.fn_editar_clave_material(text, text, text[], boolean, integer, jsonb, uuid)',
    'app.fn_marcar_equivalencia(text, text, text, jsonb, uuid)',
    'app.fn_quitar_grupo_contrato(uuid, integer, jsonb, uuid)', 'app.fn_quitar_clave_contrato(uuid, integer, jsonb, uuid)',
    'app.fn_reponer_clave_contrato(uuid, integer, jsonb, uuid)', 'app.clave_material(text)']::regprocedure[] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
revoke all on function app.mezclar_renglones_material(jsonb, jsonb, jsonb, boolean, boolean), app.choque_de_renglones(text, jsonb)
  from public, anon, authenticated, service_role;
