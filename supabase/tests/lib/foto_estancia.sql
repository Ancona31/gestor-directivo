-- La foto de todo lo que cuelga de una estancia: cada columna de cada tabla de public que lleva a ella por una llave, directa o a
-- través de otra tabla. Sale del catálogo: una tabla o una columna nueva entra sola. La usa 1376_cama_y_egreso_seguros.sh para
-- comparar antes de egresar y después de deshacer. Todo es temporal (pg_temp).
set client_min_messages = warning;
create temp table hilera (tabla text, id text, fila jsonb);
create temp table nombres (id text primary key, nombre text); -- lo que cambia de id al reabrirse se compara por lo que es

create function pg_temp.juntar(p_estancia uuid) returns void language plpgsql as $$
declare
  r record;
  n integer;
  vistas text[] := '{estancias}';
begin
  insert into hilera select 'estancias', e.id::text, to_jsonb(e) from public.estancias e where e.id = p_estancia;
  loop
    n := cardinality(vistas);
    for r in select distinct on (h.relname) h.relname as hija, m.relname as madre,
                    (select string_agg(format('to_jsonb(x) ->> %L in (select f.fila ->> %L from hilera f where f.tabla = %L)', a.attname, b.attname, m2.relname), ' or ')
                       from pg_constraint c2
                       join pg_class m2 on m2.oid = c2.confrelid and m2.relname = any (vistas)
                       cross join lateral unnest(c2.conkey, c2.confkey) k (de, a_col)
                       join pg_attribute a on a.attrelid = c2.conrelid and a.attnum = k.de
                       join pg_attribute b on b.attrelid = c2.confrelid and b.attnum = k.a_col
                                              and b.attname not in ('unidad_id', 'servicio_id', 'paciente_id')
                      where c2.contype = 'f' and c2.conrelid = h.oid) as condicion
               from pg_constraint c
               join pg_class h on h.oid = c.conrelid and h.relnamespace = 'public'::regnamespace and h.relkind = 'r'
               join pg_class m on m.oid = c.confrelid and m.relname = any (vistas)
              where c.contype = 'f' and not h.relname = any (vistas)
              order by h.relname loop
      execute format('insert into hilera select %L, coalesce(to_jsonb(x) ->> ''id'', ''''), to_jsonb(x) from public.%I x where %s', r.hija, r.hija, r.condicion);
      vistas := vistas || r.hija::text;
    end loop;
    exit when cardinality(vistas) = n;
  end loop;
end $$;

-- LO QUE SÍ PUEDE CAMBIAR al deshacer. Lo demás, tal cual.
create function pg_temp.sin_lo_permitido(t text, f jsonb) returns jsonb language sql as $$
  select f - '{version,actualizado_en}'::text[] -- cuántas veces y cuándo se tocó el renglón
    - case t
        when 'estancias' then '{egreso_clave}' -- se queda: con ella se sabe que ese envío ya se guardó (y ya se deshizo)
        when 'pendientes' then '{id,anterior_id,nacio_de}' -- es un renglón nuevo que sigue al cerrado
        when 'pendiente_series' then '{vigente_desde}' -- corre desde que se deshizo: el tiempo fuera no cuenta como omisión
        -- Lo que terminó el egreso se repite como estaba, en un renglón nuevo; la clave contra repetidos es de aquel envío.
        when 'programar_detenciones' then '{id,clave_idempotencia}'
        when 'pendiente_tomas' then '{id}' when 'prioridad_no_se_pudo' then '{id}' when 'valoracion_pelotas' then '{id}'
        else '{}' end::text[]
    -- En el pendiente: de qué egreso vuelve, y quién y cuándo lo deshizo.
    || case when t = 'pendientes' then jsonb_build_object('datos', (f -> 'datos') - '{reabre,reabria,del_egreso,deshecho}'::text[]
              || jsonb_strip_nulls(jsonb_build_object('reabre', coalesce(f #> '{datos,reabria}', case when f #>> '{datos,reabre}' <> 'egreso_deshecho' then f #> '{datos,reabre}' end))))
            else '{}' end
$$;

-- Lo que queda del egreso y de haberlo deshecho: renglones terminados, que ya no cuentan. Son los únicos que pueden sobrar.
create function pg_temp.es_del_egreso(t text, f jsonb, d timestamptz) returns boolean language sql as $$
  select coalesce(case t
    when 'pendientes' then f ->> 'estado' <> 'abierto' and (f ->> 'cerrado_en')::timestamptz >= d
    when 'pendiente_tomas' then (f ->> 'soltada_en')::timestamptz >= d
    when 'prioridad_no_se_pudo' then (f ->> 'atendido_en')::timestamptz >= d
    when 'programar_detenciones' then (f ->> 'terminada_en')::timestamptz >= d
    when 'valoracion_pelotas' then (f ->> 'hasta')::timestamptz >= d
    when 'valoracion_decisiones' then (f ->> 'creado_en')::timestamptz >= d and f ->> 'anulada_en' is not null
    when 'pendiente_serie_cambios' then (f ->> 'en')::timestamptz >= d
    when 'estancia_egresos_deshechos' then (f ->> 'deshecho_en')::timestamptz >= d end, false)
$$;

-- Un renglón por fila; los que solo son constancia del egreso empiezan con «~».
create function pg_temp.foto(p_estancia uuid, p_desde timestamptz) returns setof text language plpgsql as $$
declare
  x record;
  v text;
  m record;
begin
  perform pg_temp.juntar(p_estancia);
  insert into nombres
  with recursive l as (
    select p.id as quien, p.id, p.anterior_id, p.datos from public.pendientes p where p.estancia_id = p_estancia
    union all
    select l.quien, a.id, a.anterior_id, a.datos from l join public.pendientes a on a.id = l.anterior_id and l.datos ->> 'del_egreso' = a.id::text)
  select l.quien::text, 'pendiente ' || l.id || ' ' || (select case p.estado when 'abierto' then 'abierto' else 'cerrado' end from public.pendientes p where p.id = l.quien)
    from l where l.datos ->> 'del_egreso' is null or l.datos ->> 'del_egreso' is distinct from l.anterior_id::text;
  insert into nombres select d.id::text, 'detención ' || d.motivo || coalesce(' ' || d.texto, '') || ' ' || d.creado_en || (d.terminada_en is null)
    from public.programar_detenciones d where d.estancia_id = p_estancia;
  for x in select h.tabla, h.fila, pg_temp.es_del_egreso(h.tabla, h.fila, p_desde) as sobra,
                  case when h.tabla = 'pendientes' then (select n.nombre from nombres n where n.id = h.id) || ' ' else '' end as quien from hilera h loop
    v := pg_temp.sin_lo_permitido(x.tabla, x.fila)::text;
    for m in select n.* from nombres n where position(n.id in v) > 0 loop
      v := replace(v, m.id, m.nombre);
    end loop;
    -- La detención apunta al primer renglón de «Programar», no al de ahora: así se lee.
    v := regexp_replace(v, '("programar_id": "pendiente \S+) (abierto|cerrado)"', '\1"');
    -- Lo que faltaba al poner «Sin protocolo completo» es constancia de ese momento (1507): la interconsulta de entonces es la misma.
    if x.tabla = 'protocolo_excepciones' then
      v := regexp_replace(v, '("pendiente_id": "pendiente \S+) (abierto|cerrado)"', '\1"', 'g');
    end if;
    return next case when x.sobra then '~' else '' end || x.tabla || ' ' || x.quien || v;
  end loop;
end $$;

-- Lo que el paciente de la prueba no trae y por eso no se estaría comparando. Una columna nueva sale aquí hasta que se le ponga valor.
create function pg_temp.sin_probar(p_estancia uuid) returns setof text language plpgsql as $$
begin
  perform pg_temp.juntar(p_estancia);
  -- 1. Las tablas cuyo renglón se escribe de nuevo: cada columna con un valor que no sea el de fábrica.
  return query
  select 'columna ' || c.relname || '.' || a.attname
    from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
    left join pg_attrdef d on d.adrelid = c.oid and d.adnum = a.attnum
   where c.relnamespace = 'public'::regnamespace
     and c.relname in ('pendientes', 'pendiente_tomas', 'prioridad_no_se_pudo', 'programar_detenciones', 'valoracion_pelotas')
     and a.attname not in ('version', 'actualizado_en')
     and not a.attname = any (case c.relname
       when 'pendientes' then '{estado,anterior_id,nacio_de,cerrado_en,cerrado_por,cierre_nota,cierre_decision,cerrado_al_egreso}' -- de lo cerrado
       when 'pendiente_tomas' then '{soltada_en,soltada_motivo}' when 'prioridad_no_se_pudo' then '{atendido_en,atendido_por,decision}'
       when 'programar_detenciones' then '{clave_idempotencia,terminada_en,terminada_por,terminada_nota}' when 'valoracion_pelotas' then '{hasta}' end::text[])
     and not exists (select from hilera h where h.tabla = c.relname and h.fila ->> a.attname <> coalesce(regexp_replace(pg_get_expr(d.adbin, d.adrelid), '^''?(.*?)''?(::.*)?$', '\1'), '')
                        and coalesce(h.fila ->> 'estado', 'abierto') = 'abierto'
                        and coalesce(h.fila ->> 'soltada_en', h.fila ->> 'atendido_en', h.fila ->> 'terminada_en', h.fila ->> 'hasta') is null);
  -- 2. Las llaves hacia un pendiente: alguna fila apunta a uno abierto.
  return query
  select 'llave ' || c.conrelid::regclass || '.' || a.attname
    from pg_constraint c cross join lateral unnest(c.conkey, c.confkey) k (de, a_col)
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.de
    join pg_attribute b on b.attrelid = c.confrelid and b.attnum = k.a_col and b.attname = 'id'
   where c.contype = 'f' and c.confrelid = 'public.pendientes'::regclass
     and c.conrelid <> all (array['public.pendientes', 'public.pendiente_resultados', 'public.pendiente_resultados_agregados', 'public.pendiente_donadores', 'public.laboratorios_del_texto']::regclass[]) -- el resultado es de lo ya cerrado
     and not exists (select from hilera h join public.pendientes p on p.id::text = h.fila ->> a.attname and p.estado = 'abierto'
                      where h.tabla = c.conrelid::regclass::text);
  -- 3. Los tipos de pendiente: uno abierto de cada uno.
  return query
  select 'tipo ' || t from unnest(enum_range(null::public.tipo_pendiente)) t
   where not exists (select from hilera h where h.tabla = 'pendientes' and h.fila ->> 'tipo' = t::text and h.fila ->> 'estado' = 'abierto');
end $$;
