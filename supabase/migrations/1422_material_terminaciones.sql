-- 1422 · Material: la misma clave del catálogo con distinta terminación (.00.01 y .00.02) son piezas distintas (Ángel,
-- 27 dic). Cada una se guarda aparte en el contrato, con su precio, y su terminación viaja en el pedido y en lo usado.
-- Todas las terminaciones de una clave son del mismo contrato a la vez: quién trae una clave sigue siendo por clave.
-- Lo ya guardado no cambia solo. Al volver a subir su Excel, el renglón que no la tenía toma la primera y conserva su id.

create or replace function pg_temp.parchar(p_funcion regprocedure, p_cambios text[]) returns text language plpgsql as $$
declare
  def text := pg_get_functiondef(p_funcion);
  cambio text[];
begin
  foreach cambio slice 1 in array p_cambios loop
    if (length(def) - length(replace(def, cambio[1], ''))) / length(cambio[1]) <> 1 then
      raise exception '% cambió: revisa 1422 (%)', p_funcion, cambio[1];
    end if;
    def := replace(def, cambio[1], cambio[2]);
  end loop;
  return def;
end $$;

-- ── 1. Dónde se guarda ──────────────────────────────────────────────────────────────────────────
-- «060.725.5338.00.01» → «.00.01»; '' si no trae. La clave del catálogo son los primeros 3-3-4 dígitos.
create function app.terminacion_de_clave(p_clave text) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select coalesce('.' || array_to_string(regexp_split_to_array(
           (regexp_match(btrim(p_clave), '^\d{2,3}\s*[-._/ ]\s*\d{2,3}\s*[-._/ ]\s*\d{3,4}\s*[-._/ ]\s*(\d{2}(?:\s*[-._/ ]\s*\d{2})?)$'))[1],
           '\s*[-._/ ]\s*'), '.'), '')
$$;
revoke all on function app.terminacion_de_clave(text) from public;
comment on function app.terminacion_de_clave(text) is 'La terminación de una clave escrita («.00.01»), o vacío. Interna (1422).';

alter table public.contrato_claves
  add column terminacion text not null default '' check (terminacion ~ '^(\.\d{2}){0,2}$'),
  drop constraint contrato_claves_clave,
  -- Se revisa al final de cada instrucción: dos renglones pueden intercambiar su terminación.
  add constraint contrato_claves_clave unique (servicio_id, contrato_id, clave, terminacion) deferrable initially immediate,
  drop constraint contrato_claves_un_proveedor,
  add constraint contrato_claves_un_proveedor exclude using gist (
    servicio_id with =, clave with =, contrato_id with <>, daterange(vigente_desde, vigente_hasta, '[)') with &&) where (activo);
alter table public.solicitud_material_renglones
  add column terminacion text not null default ''
    check (terminacion ~ '^(\.\d{2}){0,2}$' and (terminacion = '' or tipo = 'pieza'));
drop index public.solicitud_material_renglones_pieza;
create unique index solicitud_material_renglones_pieza on public.solicitud_material_renglones
  (servicio_id, opcion_id, clave, terminacion, app.medida_material_comparable(medida), app.medida_material_comparable(complemento))
  where clave is not null;
alter table public.material_usado_renglones
  add column terminacion text not null default '' check (terminacion ~ '^(\.\d{2}){0,2}$');

-- Los renglones de un contrato a los que se refiere una clave escrita, en el grupo que estén. Con terminación (o si p_exacta),
-- ese. Sin ella, el que no la tiene si sigue vigente; si no, los vigentes; si ninguno, el que no la tiene o todos los quitados.
create function app.renglones_de_clave(p_servicio uuid, p_contrato uuid, p_escrita text, p_exacta boolean default false) returns setof uuid
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with e as (
    select t, app.clave_material_canonica(left(p_escrita, length(p_escrita) - length(t))) as clave
      from app.terminacion_de_clave(p_escrita) t
  ), r as (
    select k.id, rank() over (order by not v.vigente, k.terminacion <> '') as lugar
      from e
      join public.contrato_claves k on k.servicio_id = p_servicio and k.contrato_id = p_contrato and k.clave = e.clave
       and (k.terminacion = e.t or (e.t = '' and not p_exacta))
      join public.contrato_grupos g on g.id = k.grupo_id and g.servicio_id = k.servicio_id
     cross join lateral (select k.activo and g.activo
                                and least(coalesce(k.pasa_en, 'infinity'), coalesce(g.pasa_en, 'infinity')) > app.hoy_del_servicio(p_servicio) as vigente) v
  )
  select id from r where lugar = 1
$$;
revoke all on function app.renglones_de_clave(uuid, uuid, text, boolean) from public, anon, authenticated;
comment on function app.renglones_de_clave(uuid, uuid, text, boolean) is
  'Los renglones de un contrato a los que se refiere una clave escrita, con o sin terminación. Interna (1422).';

-- Los renglones del mismo contrato y la misma clave que valen el mismo día que uno de app.contratos_de_claves_en.
create function app.renglones_hermanos(p_servicio uuid, p_renglon uuid, p_dia date, p_extension boolean)
returns table (id uuid, clave text, terminacion text, precio_unitario numeric)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select k.id, k.clave, k.terminacion, k.precio_unitario
    from public.contrato_claves y
    join public.contrato_claves k on k.servicio_id = y.servicio_id and k.contrato_id = y.contrato_id and k.clave = y.clave and k.activo
    join public.contrato_grupos g on g.id = k.grupo_id and g.servicio_id = k.servicio_id
   where y.id = p_renglon and y.servicio_id = p_servicio
     and case when p_extension then k.vigente_hasta >= y.vigente_hasta
                                    and least(coalesce(k.pasa_en, 'infinity'), coalesce(g.pasa_en, 'infinity')) > p_dia
              else k.vigente_desde <= p_dia and p_dia < k.vigente_hasta end
$$;
revoke all on function app.renglones_hermanos(uuid, uuid, date, boolean) from public, anon, authenticated;
comment on function app.renglones_hermanos(uuid, uuid, date, boolean) is
  'Las terminaciones de una clave que valen un día en el contrato que la trae. Interna (1422).';
comment on column public.contrato_claves.terminacion is 'Lo que la clave del contrato trae después de la del catálogo («.00.01»); vacío, nada (1422).';
comment on column public.solicitud_material_renglones.terminacion is 'La terminación que se pidió; vacío, no se eligió o la clave no lleva (1422).';
comment on column public.material_usado_renglones.terminacion is 'La terminación que se usó; vacío, no se sabe o la clave no lleva (1422).';

-- ── 2. El Excel ─────────────────────────────────────────────────────────────────────────────────
do $$
begin
  execute pg_temp.parchar('app.cotejar_excel_material(public.personal, public.contratos_material, jsonb, jsonb)', array[
    [$v$    rep_decision jsonb, principal boolean not null default false
  )$v$,
     $v$    rep_decision jsonb, principal boolean not null default false, terminacion text not null default '',
    destino uuid
  )$v$],
    [$v$region, precio, cantidad_maxima, marca, fabricante, registro)
    values$v$,
     $v$region, precio, cantidad_maxima, marca, fabricante, registro, terminacion)
    values$v$],
    [$v$            left(app.renglon_de_texto(e ->> 'registro_sanitario'), 60));$v$,
     $v$            left(app.renglon_de_texto(e ->> 'registro_sanitario'), 60),
            app.terminacion_de_clave(e ->> 'clave_excel'));$v$],
    -- El precio de antes: el de la misma terminación o, si alguno de los dos no la dice, el de la clave.
    [$v$    from (select distinct on (k.clave) k.clave,
                 jsonb_build_object($v$,
     $v$    from (select distinct on (r0.clave, r0.terminacion) k.clave, r0.terminacion,
                 jsonb_build_object($v$],
    [$v$            join public.empresas_proveedoras em on em.id = ct.empresa_id and em.servicio_id = v_servicio
           where k.servicio_id = v_servicio and k.unidad_id = v_unidad and k.contrato_id <> c.id$v$,
     $v$            join public.empresas_proveedoras em on em.id = ct.empresa_id and em.servicio_id = v_servicio
            join (select distinct y.clave, y.terminacion from pg_temp.cotejo_excel y where y.existe) r0
              on r0.clave = k.clave and (k.terminacion = r0.terminacion or '' in (k.terminacion, r0.terminacion))
           where k.servicio_id = v_servicio and k.unidad_id = v_unidad and k.contrato_id <> c.id$v$],
    [$v$
             and k.clave in (select y.clave from pg_temp.cotejo_excel y where y.existe)
           order by k.clave, (ct.vigente_desde < c.vigente_desde) desc, ct.vigente_desde desc,
                    k.actualizado_en desc) x
   where x.clave = r.clave;$v$,
     $v$
           order by r0.clave, r0.terminacion, (ct.vigente_desde < c.vigente_desde) desc, ct.vigente_desde desc,
                    k.terminacion = r0.terminacion desc, k.actualizado_en desc) x
   where x.clave = r.clave and x.terminacion = r.terminacion;$v$],
    -- Repetida: la misma clave con la misma terminación.
    [$v$p.k = r.k and not p.fuera and p.orden < r.orden$v$,
     $v$p.k = r.k and p.terminacion = r.terminacion and not p.fuera and p.orden < r.orden$v$],
    [$v$where q.k = r.k and not q.fuera$v$, $v$where q.k = r.k and q.terminacion = r.terminacion and not q.fuera$v$],
    -- La clave que ya trae otro se decide viendo cuáles terminaciones dejaría de traer y cuáles trae este Excel. También la que
    -- no viene del grupo que se pasa: antes pasaba con él sin decirse.
    [$v$                            'grupo', (select og.nombre from public.contrato_grupos og
                                       where og.id = x.grupo_id and og.servicio_id = v_servicio))$v$,
     $v$                            'grupo', (select og.nombre from public.contrato_grupos og
                                       where og.id = x.grupo_id and og.servicio_id = v_servicio),
                            'terminaciones', (select jsonb_agg(o.terminacion order by o.terminacion) from public.contrato_claves o
                                               where o.servicio_id = v_servicio and o.contrato_id = x.contrato_id and o.clave = x.clave and o.activo
                                                 and daterange(o.vigente_desde, o.vigente_hasta, '[)') && daterange(c.vigente_desde, c.vigente_hasta + 1, '[)')),
                            'trae', (select jsonb_agg(distinct y.terminacion) from pg_temp.cotejo_excel y where y.k = x.clave and not y.fuera))$v$],
    [$v$                     where not y.fuera and y.k is not null and g.dueno is null), '{}')) x$v$,
     $v$                     where not y.fuera and y.k is not null), '{}')) x$v$],
    [$v$                  where y.k = x.clave and not y.fuera and g.dueno is null
$v$, $v$                  where y.k = x.clave and not y.fuera
                    and (g.dueno is null or g.dueno ->> 'contrato_id' <> x.contrato_id::text
                         or not exists (select from public.contrato_grupos og where og.id = x.grupo_id and og.servicio_id = v_servicio
                                           and og.nombre_comparable = g.comp))
$v$],
    -- «Es otra clave»: la terminación era de la que venía escrita.
    [$v$               else r.clave end,
         fuera =$v$,
     $v$               else r.clave end,
         terminacion = case when r.decision ->> 'decision' = 'otra_clave' then '' else r.terminacion end,
         fuera =$v$]
  ]);

  execute pg_temp.parchar('app.fn_aplicar_excel_material(uuid, integer, uuid, jsonb, jsonb, jsonb, jsonb)', array[
    [$v$  -- 1387: el precio que alguien puso después del cotejo no se pisa sin verlo.$v$,
     $v$  -- 1422: en qué renglón guardado cae cada uno. El activo de su misma terminación; si no hay y la clave tiene un solo renglón
  -- activo que no la dice (o el Excel no la dice), ese: no se duplica y conserva su id. Si no, el apagado de su terminación.
  -- Un Excel sin terminación sobre una clave con varias no toca ninguna: entra en su propio renglón.
  update pg_temp.cotejo_excel r
     set destino = x.id, terminacion = case when r.terminacion = '' then x.terminacion else r.terminacion end
    from (select distinct on (q.fila) q.fila, k.id, k.terminacion
            from pg_temp.cotejo_excel q
            join public.contrato_claves k on k.contrato_id = c.id and k.servicio_id = j.servicio_id and k.clave = q.k
           where q.principal
             and (k.terminacion = q.terminacion
                  or ('' in (k.terminacion, q.terminacion) and k.activo
                      and not exists (select from public.contrato_claves o
                                       where o.contrato_id = c.id and o.servicio_id = j.servicio_id and o.clave = q.k and o.id <> k.id
                                         and o.activo)
                      -- Entre varios del Excel, el que la dice igual o el primero.
                      and not exists (select from pg_temp.cotejo_excel o
                                       where o.principal and o.k = q.k and o.fila <> q.fila
                                         and (q.terminacion = '' or o.terminacion = k.terminacion or o.orden < q.orden))))
           order by q.fila, k.activo desc, k.terminacion = q.terminacion desc) x
   where x.fila = r.fila;

  -- 1387: el precio que alguien puso después del cotejo no se pisa sin verlo.$v$],
    [$v$      jsonb_object_agg(k.clave, coalesce(p_visto -> k.clave, 'null')), jsonb_object_agg(k.clave, k.precio_unitario),
      coalesce(jsonb_object_agg(k.clave, r.precio) filter (where to_jsonb(r.precio) is distinct from p_visto -> k.clave), '{}'),
      jsonb_object_agg(k.clave, jsonb_build_object($v$,
     $v$      jsonb_object_agg(k.clave || k.terminacion, coalesce(p_visto -> (k.clave || k.terminacion), 'null')),
      jsonb_object_agg(k.clave || k.terminacion, k.precio_unitario),
      coalesce(jsonb_object_agg(k.clave || k.terminacion, r.precio)
                 filter (where to_jsonb(r.precio) is distinct from p_visto -> (k.clave || k.terminacion)), '{}'),
      jsonb_object_agg(k.clave || k.terminacion, jsonb_build_object($v$],
    [$v$k.servicio_id = j.servicio_id and k.clave = r.k and k.activo
     where$v$,
     $v$k.servicio_id = j.servicio_id and k.id = r.destino and k.activo
     where$v$],
    [$v$'registro_sanitario', k.registro_sanitario, 'orden', k.orden) as x$v$,
     $v$'registro_sanitario', k.registro_sanitario, 'orden', k.orden, 'terminacion', k.terminacion) as x$v$],
    [$v$  -- Grupos y claves (en el orden del Excel)$v$,
     $v$  -- 1422: si esa terminación ya la tenía un renglón apagado, se la intercambian; el apagado no se lleva los datos de la otra.
  update public.contrato_claves k
     set terminacion = w.nueva, actualizado_por = j.id,
         precio_unitario = case when w.sigue then k.precio_unitario end, cantidad_maxima = case when w.sigue then k.cantidad_maxima end,
         marca = case when w.sigue then k.marca end, fabricante = case when w.sigue then k.fabricante end,
         registro_sanitario = case when w.sigue then k.registro_sanitario end
    from pg_temp.cotejo_excel r
    join public.contrato_claves d on d.id = r.destino and d.servicio_id = j.servicio_id and d.terminacion <> r.terminacion
    left join public.contrato_claves a on a.servicio_id = d.servicio_id and a.contrato_id = d.contrato_id and a.clave = d.clave
     and a.terminacion = r.terminacion
   cross join lateral (values (d.id, r.terminacion, true), (a.id, d.terminacion, false)) w (id, nueva, sigue)
   where k.id = w.id and k.servicio_id = j.servicio_id;

  -- Grupos y claves (en el orden del Excel)$v$],
    [$v$'claves', z.claves, 'pasar', z.pasar)$v$, $v$'claves', z.claves, 'exactas', true, 'pasar', z.pasar)$v$],
    [$v$to_jsonb(array_agg(r.k order by r.orden)) as claves$v$, $v$to_jsonb(array_agg(r.k || r.terminacion order by r.orden)) as claves$v$],
    [$v$k.contrato_id = c.id and k.clave = r.k
     and k.activo$v$,
     $v$k.contrato_id = c.id and k.clave = r.k and k.terminacion = r.terminacion
     and k.activo$v$],
    [$v$k.contrato_id = c.id and k.clave = r.k and not r.fuera)$v$,
     $v$k.contrato_id = c.id and k.clave = r.k and k.terminacion = r.terminacion and not r.fuera)$v$],
    [$v$count(distinct r.k) from$v$, $v$count(distinct r.k || r.terminacion) from$v$]
  ]);

  execute pg_temp.parchar('app.fn_deshacer_excel_material(uuid, integer)', array[
    [$v$         orden = (a ->> 'orden')::smallint, actualizado_por = j.id
    from jsonb_array_elements(imp.antes) a
   where a ->> 't' = 'k'$v$,
     $v$         orden = (a ->> 'orden')::smallint, terminacion = coalesce(a ->> 'terminacion', k.terminacion), actualizado_por = j.id
    from jsonb_array_elements(imp.antes) a
   where a ->> 't' = 'k'$v$],
    [$v$          k.registro_sanitario, k.orden) is distinct from$v$,
     $v$          k.registro_sanitario, k.orden, k.terminacion) is distinct from$v$],
    [$v$          a ->> 'registro_sanitario', (a ->> 'orden')::smallint);$v$,
     $v$          a ->> 'registro_sanitario', (a ->> 'orden')::smallint, coalesce(a ->> 'terminacion', k.terminacion));$v$]
  ]);
end $$;

-- ── 3. El contrato ──────────────────────────────────────────────────────────────────────────────
do $$
begin
  -- Cada clave puede venir con su terminación. Sin ella, son las que el contrato ya tenga (app.renglones_de_clave).
  execute pg_temp.parchar('app.poner_grupos_contrato_material(public.personal, uuid, jsonb)', array[
    [$v$  v_claves text[];
  v_clave text;$v$,
     $v$  v_claves text[];
  v_terminadas text[];
  v_terminada text;
  v_clave text;$v$],
    [$v$    v_claves := '{}';
    for x in$v$,
     $v$    v_claves := '{}';
    v_terminadas := '{}';
    for x in$v$],
    [$v$      v_clave := app.clave_material_canonica(x #>> '{}');
      if jsonb_typeof(x)$v$,
     $v$      v_terminada := app.terminacion_de_clave(x #>> '{}');
      v_clave := app.clave_material_canonica(left(x #>> '{}', length(x #>> '{}') - length(v_terminada)));
      if jsonb_typeof(x)$v$],
    [$v$      if v_clave = any (v_claves) then
        raise exception 'La clave % está dos veces en el grupo', v_clave using$v$,
     $v$      if v_clave || v_terminada = any (v_terminadas) then
        raise exception 'La clave % está dos veces en el grupo', v_clave || v_terminada using$v$],
    [$v$                        ch.clave, ch.nombre, ch.empresa, ch.numero) end$v$,
     $v$                        (select k.clave || k.terminacion from public.contrato_claves k where k.id = ch.fila_id and k.servicio_id = v_servicio),
                        ch.nombre, ch.empresa, ch.numero) end$v$],
    [$v$      v_claves := v_claves || v_clave;$v$,
     $v$      v_claves := v_claves || v_clave;
      v_terminadas := v_terminadas || (v_clave || v_terminada);$v$],
    [$v$    select coalesce(array_agg(app.clave_material_canonica(y #>> '{}') order by o), '{}') into v_claves
      from jsonb_array_elements(coalesce(e -> 'claves', '[]')) with ordinality z (y, o);$v$,
     $v$    select coalesce(array_agg(w.clave order by z.o), '{}'), coalesce(array_agg(w.clave || t.t order by z.o), '{}')
      into v_claves, v_terminadas
      from jsonb_array_elements(coalesce(e -> 'claves', '[]')) with ordinality z (y, o)
     cross join lateral (select app.terminacion_de_clave(y #>> '{}') as t) t
     cross join lateral (select app.clave_material_canonica(left(y #>> '{}', length(y #>> '{}') - length(t.t))) as clave) w;$v$],
    [$v$    foreach v_clave in array v_claves loop
      select * into v_fila from public.contrato_claves k
       where k.servicio_id = v_servicio and k.contrato_id = c.id and k.clave = v_clave;$v$,
     $v$    -- 1422: sin terminación, las que el contrato ya tenga de esa clave. El Excel siempre dice cuál.
    v_terminadas := array(
      select coalesce(k.clave || k.terminacion, z.t) from unnest(v_terminadas) with ordinality z (t, o)
        left join lateral app.renglones_de_clave(v_servicio, c.id, z.t, coalesce(e -> 'exactas' = 'true', false)
                                                   or exists (select from unnest(v_terminadas) w where w <> z.t and left(w, 12) = left(z.t, 12))) f on true
        left join public.contrato_claves k on k.id = f and k.servicio_id = v_servicio
       order by z.o, k.orden, k.terminacion);
    foreach v_terminada in array v_terminadas loop
      v_clave := left(v_terminada, 12);
      select * into v_fila from public.contrato_claves k
       where k.servicio_id = v_servicio and k.contrato_id = c.id and k.clave = v_clave
         and k.terminacion = substr(v_terminada, 13);$v$],
    [$v$grupo_id, clave,
                                            orden,$v$, $v$grupo_id, clave, terminacion,
                                            orden,$v$],
    [$v$c.id, v_grupo, v_clave, v_orden,$v$, $v$c.id, v_grupo, v_clave, substr(v_terminada, 13), v_orden,$v$]
  ]);
  execute pg_temp.parchar('app.exigir_contrato_con(uuid, uuid, jsonb)', array[
    [$v$      left join puestas p on p.clave = app.clave_material_canonica(k)$v$,
     $v$      left join lateral app.renglones_de_clave(p_servicio, p_contrato, k,
             exists (select from jsonb_array_elements_text(d.claves) w where w <> k and left(w, 12) = left(k, 12))) f on true
      left join puestas p on p.id = f$v$]
  ]);
  execute pg_temp.parchar('app.fn_agregar_grupos_contrato(uuid, jsonb, integer, uuid)', array[
    ['  v_quitadas text[];', '  v_quitadas uuid[];'],
    [$v$  v_quitadas := array(select k.clave from public.contrato_claves k
                       where k.servicio_id = j.servicio_id and k.contrato_id = c.id and k.activo
$v$, $v$  v_quitadas := array(select k.id
                        from jsonb_array_elements(p_grupos) g
                       cross join jsonb_array_elements_text(coalesce(nullif(g -> 'claves', 'null'), '[]')) y
                       cross join lateral app.renglones_de_clave(j.servicio_id, c.id, y,
                               exists (select from jsonb_array_elements_text(g -> 'claves') w where w <> y and left(w, 12) = left(y, 12))) f
                        join public.contrato_claves k on k.id = f
                       where k.servicio_id = j.servicio_id and k.contrato_id = c.id and k.activo
$v$],
    ['    from (select v.clave, v.grupo, row_number()', '    from (select v.id, v.grupo, row_number()'],
    [$v$            from (select distinct on (app.clave_material_canonica(y.clave)) app.clave_material_canonica(y.clave) as clave,
$v$, $v$            from (select distinct on (a.id) a.id,
$v$],
    [$v$                   order by app.clave_material_canonica(y.clave), z.n, y.n) v) d$v$,
     $v$                   cross join app.terminacion_de_clave(y.clave) t
                    join public.contrato_claves a on a.id = any (v_quitadas) and a.servicio_id = j.servicio_id and t in ('', a.terminacion)
                     and a.clave = app.clave_material_canonica(left(y.clave, length(y.clave) - length(t)))
                   order by a.id, t = '', z.n, y.n) v) d$v$],
    [$v$and k.clave = d.clave and k.activo
     and k.clave = any (v_quitadas);$v$, $v$and k.id = d.id and k.activo;$v$]
  ]);
  execute pg_temp.parchar('app.precios_contrato_material(uuid)', array[
    [$v$jsonb_object_agg(k.clave,$v$, $v$jsonb_object_agg(k.clave || k.terminacion,$v$]
  ]);
  -- Otra terminación del mismo contrato no es otro proveedor.
  execute pg_temp.parchar('app.fn_reponer_clave_contrato(uuid, integer, jsonb, uuid)', array[
    [$v$and o.clave = k.clave and o.id <> k.id and o.activo$v$, $v$and o.clave = k.clave and o.contrato_id <> k.contrato_id and o.activo$v$]
  ]);
  execute pg_temp.parchar('app.grupo_contrato_material(uuid)', array[
    [$v$'id', k.id, 'clave', k.clave,$v$, $v$'id', k.id, 'clave', k.clave, 'terminacion', k.terminacion,$v$],
    [$v$and o.id <> k.id and o.activo and oc.activo$v$, $v$and o.contrato_id <> k.contrato_id and o.activo and oc.activo$v$],
    [$v$order by k.orden, k.clave)$v$, $v$order by k.orden, k.clave, k.terminacion)$v$]
  ]);
  -- Volver a usar un grupo en otro contrato lleva sus terminaciones.
  execute pg_temp.parchar((select oid::regprocedure from pg_proc where pronamespace = 'app'::regnamespace and proname = 'grupos_material_disponibles'), array[
    [$v$array_agg(x.clave order by x.orden, x.clave)$v$, $v$array_agg(x.clave || x.terminacion order by x.orden, x.clave, x.terminacion)$v$],
    [$v$jsonb_build_object('clave', l.clave,$v$, $v$jsonb_build_object('clave', n.clave, 'terminacion', substr(l.clave, 13),$v$],
    [$v$on n.clave = l.clave$v$, $v$on n.clave = left(l.clave, 12)$v$],
    [$v$on m.clave = l.clave$v$, $v$on m.clave = n.clave$v$],
    [$v$array[u.nombre_comparable], u.lista)$v$,
     $v$array[u.nombre_comparable], array(select distinct left(y, 12) from unnest(u.lista) y))$v$]
  ]);
  -- «Quitar grupo» compara lo que se vio con terminación: una hermana nueva también avisa.
  execute pg_temp.parchar((select oid::regprocedure from pg_proc where pronamespace = 'app'::regnamespace and proname = 'fn_quitar_grupo_contrato'), array[
    [$v$jsonb_agg(k.clave order by k.orden, k.clave)$v$, $v$jsonb_agg(k.clave || k.terminacion order by k.orden, k.clave, k.terminacion)$v$],
    [$v$coalesce(p_visto -> 'claves', '[]') ? k.clave))[1]$v$, $v$coalesce(p_visto -> 'claves', '[]') ? (k.clave || k.terminacion)))[1]$v$]
  ]);
  -- El aviso: un Excel de este contrato traía varias terminaciones de una clave que se guardó en un solo renglón.
  execute pg_temp.parchar('app.empresa_proveedora(uuid)', array[
    [$v$                      'version', c.version,
                      'extensiones',$v$,
     $v$                      'version', c.version,
                      'juntadas', app.terminaciones_juntadas(j.servicio_id, c.id),
                      'extensiones',$v$]
  ]);
  -- La lista cuenta cada pieza, como la ficha y el grupo.
  execute pg_temp.parchar('app.empresas_proveedoras()', array[
    ['select x.contrato_id from app.contratos_de_claves_en', 'select x.contrato_id, x.contrato_clave_id, x.en_extension from app.contratos_de_claves_en'],
    ['from hoy h where h.contrato_id = a.id)',
     $v$from hoy h
                       cross join lateral app.renglones_hermanos(j.servicio_id, h.contrato_clave_id, v_hoy, h.en_extension) k
                       where h.contrato_id = a.id)$v$]
  ]);
end $$;

create function app.terminaciones_juntadas(p_servicio uuid, p_contrato uuid) returns integer
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select count(*)::integer
    from public.contrato_claves k
    -- La última carga que trajo la clave.
   cross join lateral (select count(distinct app.terminacion_de_clave(r.clave_excel)) as varias
                         from public.importaciones_contrato i
                         join public.importacion_renglones r on r.importacion_id = i.id and r.servicio_id = i.servicio_id
                        where i.servicio_id = p_servicio and i.contrato_id = p_contrato and i.estado = 'aplicada' and r.clave = k.clave
                        group by i.id order by i.creado_en desc, i.id limit 1) u
   where k.servicio_id = p_servicio and k.contrato_id = p_contrato and k.activo and k.terminacion = '' and u.varias > 1
     and not exists (select from public.contrato_claves o where o.servicio_id = p_servicio and o.contrato_id = p_contrato and o.clave = k.clave
                        and o.activo and o.terminacion <> '')
$$;
revoke all on function app.terminaciones_juntadas(uuid, uuid) from public, anon, authenticated;
comment on function app.terminaciones_juntadas(uuid, uuid) is
  'Cuántas claves de un contrato se guardaron en un renglón aunque su Excel traía varias terminaciones. Interna (1422).';

-- ── 4. Pedir ────────────────────────────────────────────────────────────────────────────────────
do $$
begin
  execute pg_temp.parchar('app.material_opciones_validas(uuid, uuid, jsonb)', array[
    [$v$        v_medida := app.material_texto_corto(r ->> 'medida');$v$,
     $v$        if coalesce(r ->> 'terminacion', '') !~ '^(\.\d{2}){0,2}$' then
          raise exception 'Revisa la terminación de % (opción %)', v_nombre, n using errcode = '22023', hint = 'material';
        end if;
        v_medida := app.material_texto_corto(r ->> 'medida');$v$],
    [$v$        v_vista := v_clave || '|' ||$v$, $v$        v_vista := v_clave || coalesce(r ->> 'terminacion', '') || '|' ||$v$],
    [$v$jsonb_build_object('orden', i, 'tipo', 'pieza', 'clave', v_clave,$v$,
     $v$jsonb_build_object('orden', i, 'tipo', 'pieza', 'clave', v_clave, 'terminacion', coalesce(r ->> 'terminacion', ''),$v$]
  ]);
  -- Sin terminación, la firma es la de antes.
  execute pg_temp.parchar('app.material_firma_opcion(uuid, jsonb)', array[
    [$v$coalesce(y ->> 'clave', y ->> 'juego_id'),$v$, $v$coalesce((y ->> 'clave') || coalesce(y ->> 'terminacion', ''), y ->> 'juego_id'),$v$]
  ]);
  execute pg_temp.parchar('app.material_renglones_de(uuid, uuid)', array[
    [$v$'clave', r.clave, 'juego_id'$v$, $v$'clave', r.clave, 'terminacion', r.terminacion, 'juego_id'$v$]
  ]);
  execute pg_temp.parchar('app.material_poner_opciones(public.solicitudes_material, jsonb, uuid)', array[
    [$v$opcion_id, orden, tipo, clave, juego_id,
$v$, $v$opcion_id, orden, tipo, clave, terminacion, juego_id,
$v$],
    [$v$r ->> 'tipo', r ->> 'clave',
$v$, $v$r ->> 'tipo', r ->> 'clave', coalesce(r ->> 'terminacion', ''),
$v$]
  ]);
  execute pg_temp.parchar((select oid::regprocedure from pg_proc where pronamespace = 'app'::regnamespace and proname = 'material_pedido_protegido'), array[
    [$v$'complemento', r ->> 'complemento')$v$, $v$'terminacion', r ->> 'terminacion', 'complemento', r ->> 'complemento')$v$]
  ]);
  execute pg_temp.parchar('app.pedido_material(uuid, uuid)', array[
    [$v$'tipo', r.tipo, 'clave', r.clave, 'juego_id', r.juego_id,$v$,
     $v$'tipo', r.tipo, 'clave', r.clave, 'terminacion', r.terminacion, 'juego_id', r.juego_id,$v$]
  ]);
  execute pg_temp.parchar('app.material_opciones_de_empresa(uuid, uuid, uuid)', array[
    [$v$'tipo', r.tipo, 'clave', r.clave, 'nombre'$v$, $v$'tipo', r.tipo, 'clave', r.clave, 'terminacion', r.terminacion, 'nombre'$v$]
  ]);
end $$;

-- Qué terminaciones trae ese día el contrato de cada clave, y qué dice de cada una su Excel. Si además trae la clave sola, va
-- con terminación vacía: también se puede elegir. Interna.
create function app.terminaciones_de(p_servicio uuid, p_dia date)
returns table (clave text, terminacion text, descripcion text)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select k.clave, k.terminacion, r.descripcion
    from app.contratos_de_claves_en(p_servicio, p_dia) x
   cross join lateral (select h.*, bool_or(h.terminacion <> '') over () as lleva
                         from app.renglones_hermanos(p_servicio, x.contrato_clave_id, p_dia, x.en_extension) h) k
    left join lateral (select z.descripcion from public.importacion_renglones z
                         join public.importaciones_contrato i on i.id = z.importacion_id and i.servicio_id = z.servicio_id
                        where z.contrato_clave_id = k.id and z.servicio_id = p_servicio and z.resultado = 'aplicada' and i.estado = 'aplicada'
                        order by z.creado_en desc limit 1) r on true
   where k.lleva
   order by k.clave, k.terminacion
$$;
revoke all on function app.terminaciones_de(uuid, date) from public, anon, authenticated;
comment on function app.terminaciones_de(uuid, date) is 'Las terminaciones contratadas de cada clave en un día. Interna (1422).';

create function app.terminaciones_material(p_dia date default null)
returns table (clave text, terminacion text, descripcion text)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  l record;
begin
  select * into l from app.lector_de_material();
  return query select t.clave, t.terminacion, t.descripcion
                 from app.terminaciones_de(l.servicio, coalesce(p_dia, app.hoy_del_servicio(l.servicio))) t;
end $$;
revoke all on function app.terminaciones_material(date) from public, anon, authenticated;
grant execute on function app.terminaciones_material(date) to authenticated;
comment on function app.terminaciones_material(date) is
  'Material: las terminaciones contratadas de cada clave ese día, con lo que dice de cada una el Excel. Sin precio ni proveedor (1422).';

-- El concentrado del proveedor, por terminación.
drop function app.concentrado_material_proveedor(date);
create function app.concentrado_material_proveedor(p_hasta date default null)
returns table (tipo text, clave text, terminacion text, nombre text, claves text[], complementos text[], cantidad integer,
               sin_numero integer, cirugias integer)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  v record;
begin
  v := app.proveedor_de_la_sesion();
  return query
    with ren as (
      select r.*, f.solicitud_id as sol, array_agg(k.clave order by k.clave) as suyas
        from app.material_con_fecha_de_empresa(v.servicio, v.unidad, v.empresa, v.hoy, v.hoy,
                                               least(coalesce(p_hasta, v.tope), v.tope)) f
       cross join lateral app.material_claves_de_empresa(f.solicitud_id, v.servicio, v.empresa) k
        join public.solicitud_material_renglones r on r.id = k.renglon_id and r.servicio_id = k.servicio_id
       group by r.id, f.solicitud_id
    )
    select r.tipo, r.clave, r.terminacion, max(r.nombre),
           array(select distinct y from ren z cross join unnest(z.suyas) y
                  where z.juego_id is not distinct from r.juego_id and z.clave is not distinct from r.clave order by y),
           coalesce(array_agg(distinct r.complemento) filter (where r.complemento is not null), '{}'),
           -- Un juego completo cuenta como uno; una pieza sin número va aparte.
           sum(case when r.tipo = 'juego' then 1 else coalesce(r.cantidad, 0) end)::integer,
           (count(*) filter (where r.tipo = 'pieza' and r.cantidad is null))::integer,
           count(distinct r.sol)::integer
      from ren r
     group by r.tipo, r.clave, r.terminacion, r.juego_id, app.medida_material_comparable(r.medida)
     order by r.tipo desc, max(r.nombre), r.clave, r.terminacion;
end $$;
revoke all on function app.concentrado_material_proveedor(date) from public, anon, authenticated;
grant execute on function app.concentrado_material_proveedor(date) to authenticated;

-- ── 5. Lo usado ─────────────────────────────────────────────────────────────────────────────────
-- La llave de una pieza es su clave con su terminación y su medida. Sin terminación queda como antes.
do $$
begin
  execute pg_temp.parchar('app.material_usado_valores(jsonb)', array[
    [$v$(f ->> 'clave') || '|'$v$, $v$(f ->> 'clave') || coalesce(f ->> 'terminacion', '') || '|'$v$]
  ]);
  execute (select pg_temp.parchar(p.oid::regprocedure, array[
    [$v$r.clave || '|' ||$v$, $v$r.clave || r.terminacion || '|' ||$v$],
    [$v$'["clave", "anulado_en"]'$v$, $v$'["clave", "terminacion", "anulado_en"]'$v$]
  ]) from pg_proc p where p.pronamespace = 'app'::regnamespace and p.proname = 'material_usado_protegido');

  execute pg_temp.parchar('app.fn_guardar_material_usado(uuid, jsonb, integer, uuid, jsonb)', array[
    [$v$    if length(v_medida) > 20 or$v$, $v$    if length(v_medida) > 20 or coalesce(r ->> 'terminacion', '') !~ '^(\.\d{2}){0,2}$' or$v$],
    [$v$    if n.clave || '|' ||$v$, $v$    if n.clave || coalesce(r ->> 'terminacion', '') || '|' ||$v$],
    [$v$    v_vistas := v_vistas || (n.clave || '|' ||$v$, $v$    v_vistas := v_vistas || (n.clave || coalesce(r ->> 'terminacion', '') || '|' ||$v$],
    [$v$'nombre', v_nombre, 'medida', v_medida,
                                               'cantidad', r -> 'cantidad');
      continue;
    end if;
    if$v$,
     $v$'nombre', v_nombre, 'medida', v_medida,
                                               'terminacion', coalesce(r ->> 'terminacion', ''), 'cantidad', r -> 'cantidad');
      continue;
    end if;
    if$v$],
    [$v$'pide', n.pide_medida, 'cantidad', r -> 'cantidad');$v$,
     $v$'terminacion', coalesce(r ->> 'terminacion', ''), 'pide', n.pide_medida, 'cantidad', r -> 'cantidad');$v$],
    [$v$'pide', n.pide_medida, 'valor', x -> 'valor',$v$,
     $v$'terminacion', coalesce(r ->> 'terminacion', ''), 'pide', n.pide_medida, 'valor', x -> 'valor',$v$],
    [$v$where (y ->> 'clave') || '|' ||$v$, $v$where (y ->> 'clave') || (y ->> 'terminacion') || '|' ||$v$],
    [$v$(v_llaves is null or clave || '|' ||$v$, $v$(v_llaves is null or clave || terminacion || '|' ||$v$],
    [$v$registro_id, orden, clave, nombre,$v$, $v$registro_id, orden, clave, terminacion, nombre,$v$],
    [$v$y ->> 'clave', y ->> 'nombre', y ->> 'medida'$v$, $v$y ->> 'clave', y ->> 'terminacion', y ->> 'nombre', y ->> 'medida'$v$],
    [$v$    returning id, clave
$v$, $v$    returning id, clave, terminacion
$v$],
    [$v$    select distinct on (rr.clave) rr.clave, k.dia,$v$, $v$    select distinct on (rr.clave, rr.terminacion) rr.clave, rr.terminacion, k.dia,$v$],
    [$v$     order by rr.clave, k.creado_en$v$, $v$     order by rr.clave, rr.terminacion, k.creado_en$v$],
    [$v$    left join previos a on a.clave = f.clave$v$, $v$    left join previos a on a.clave = f.clave and a.terminacion = f.terminacion$v$],
    -- El precio de su terminación. Si lo usado o el contrato no la dicen, el de la clave si ese día solo hay uno: ni entre
    -- varios ni de otra terminación se toma.
    [$v$    left join public.contrato_claves kc on kc.id = q.contrato_clave_id and kc.servicio_id = v_servicio;$v$,
     $v$    left join lateral (
      select case when count(*) filter (where z.terminacion = f.terminacion) > 0
                    then max(z.precio_unitario) filter (where z.terminacion = f.terminacion)
                  when count(*) = 1 and '' in (f.terminacion, max(z.terminacion)) then max(z.precio_unitario) end as precio_unitario
        from app.renglones_hermanos(v_servicio, q.contrato_clave_id, v_dia, q.en_extension) z) kc on true;$v$]
  ]);

  -- Falta decir cuál, solo si al anotarla no se supo su precio por eso: lo de antes no se vuelve pendiente.
  execute pg_temp.parchar('app.material_usado_falta(uuid, uuid)', array[
    [$v$             group by r.pide, r.nombre) x), '{}');$v$,
     $v$             group by r.pide, r.nombre
            union all
            select min(r.orden), 'terminación de ' || r.nombre
              from public.material_usado_renglones r
              join public.material_usado_costos k on k.renglon_id = r.id and k.servicio_id = r.servicio_id
             where r.registro_id = u.id and r.servicio_id = p_servicio and r.anulado_en is null
               and k.precio_unitario is null and k.contrato_id is not null
               -- Entre varias no se dijo cuál, o se dijo una que el contrato no trae.
               and (select count(*) > case when r.terminacion = '' then 1 else 0 end and count(*) filter (where t.terminacion = r.terminacion) = 0
                      from app.terminaciones_de(p_servicio, k.dia) t where t.clave = r.clave)
             group by r.nombre) x), '{}');$v$]
  ]);
  execute pg_temp.parchar('app.material_usado_de(uuid)', array[
    [$v$               'clave', y.clave, 'nombre', y.nombre,$v$, $v$               'clave', y.clave, 'terminacion', y.terminacion, 'nombre', y.nombre,$v$],
    [$v$select min(r.orden) as orden, r.clave, max(r.nombre)$v$, $v$select min(r.orden) as orden, r.clave, r.terminacion, max(r.nombre)$v$],
    [$v$group by r.clave, r.medida, r.pide$v$, $v$group by r.clave, r.terminacion, r.medida, r.pide$v$],
    [$v$'clave', k.clave, 'medida', r.medida,$v$, $v$'clave', k.clave, 'terminacion', r.terminacion, 'medida', r.medida,$v$],
    [$v$    -- Para palomear: lo que se pidió,$v$,
     $v$    'terminaciones', coalesce((
      select jsonb_agg(to_jsonb(t) order by t.clave, t.terminacion)
        from app.terminaciones_de(v_servicio, coalesce(app.fecha_local(c.entrada_quirofano, app.zona_horaria_unidad(v_unidad)),
                                                       (app.programacion_viva_de(c)).fecha, app.hoy_del_servicio(v_servicio))) t), '[]'),
    -- Para palomear: lo que se pidió,$v$]
  ]);
end $$;

