-- 1398 · Material: el cotejo del Excel marca lo dudoso y deja de marcar la misma pieza con otra redacción.
--
-- Antes (1277) bastaba con que el catálogo trajera el 75 % de las palabras del contrato, sin ver si otra clave
-- correspondía mejor: se marcaba la misma pieza con frases de más y pasaba una parecida, o una con otro número.
--
-- Ahora un renglón cuadra solo si cumple las tres:
--   1. Texto: el catálogo trae el 75 % de lo que dice el contrato, o el contrato trae el 90 % de lo que dice el catálogo
--      con todos sus números.
--   2. Números: todos los del contrato están en el catálogo. Uno que no coincide se marca siempre.
--   3. Ninguna otra clave corresponde mejor, igual ni casi igual. La correspondencia de dos textos es
--      2 × palabras en común ÷ (palabras de uno + palabras del otro); «casi» es a 0.05 o menos. No compite una clave a la
--      que le falte un número del contrato. Si el contrato copia palabra por palabra lo que dice la clave, solo
--      cuenta el empate exacto (hay claves del catálogo con el mismo texto).
-- Lo demás es 'otra' y lo decide una persona. La sugerencia es la clave que mejor corresponde; trae `empate: true` si no
-- hay una claramente mejor. Además, «3.5mm» se lee como «3.5 mm».
--
-- El 0.05 se midió quitando y agregando palabras al azar a los textos del catálogo: es donde dejan de aceptarse claves
-- equivocadas con 1 de cada 10 palabras cambiadas. El 90 % y las falsas alarmas se midieron con un solo contrato: si otro
-- proveedor redacta distinto, hay que volver a medir.
--
-- Solo cambia los cotejos nuevos: lo ya guardado o aplicado no se toca. Mismos permisos.

create or replace function app.fichas_material(t text) returns text[]
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  with vacias as (
    select array_agg(app.ficha_material(s)) as a
      from unnest(string_to_array(
             'de la el los las y o a en con para por del al que sin un una se su sus mm incluye '
             'medidas intermedias entre especificadas ademas comprende dimensiones equivalentes '
             'sistemas lo requieran', ' ')) s
  ), palabras as (
    select app.ficha_material(btrim(w, './')) as f
      from regexp_split_to_table(
             -- El número pegado a su unidad se separa: «3.5mm», «x40».
             regexp_replace(
               regexp_replace(lower(app.sin_acentos(replace(coalesce(t, ''), '°', ' grados '))),
                              '(\d),(\d)', '\1.\2', 'g'),
               '(?<=\d)(?=[a-z])|(?<=[a-z])(?=\d)', ' ', 'g'),
             '[^a-z0-9./]+') w
  )
  select coalesce(array_agg(distinct p.f order by p.f), '{}')
    from palabras p, vacias v
   where p.f <> '' and p.f <> all (v.a)
$$;

-- Números de a que b no trae: «4.5», «10», «1/3». Antes solo los que llevan punto.
create or replace function app.medidas_faltantes_material(a text[], b text[]) returns text[]
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select coalesce(array_agg(x order by x), '{}')
    from unnest(coalesce(a, '{}')) x
   where x ~ '^\d+([./]\d+)*$' and not x = any (coalesce(b, '{}'))
$$;

-- El cotejo: se cambia el trozo que clasifica y sugiere, y de dónde salen las palabras del catálogo; lo demás sigue como lo dejó la 1388.
do $do$
declare
  f constant regprocedure := 'app.cotejar_excel_material(public.personal, public.contratos_material, jsonb, jsonb)';
  desde constant text := E'  update pg_temp.cotejo_excel r\n     set tipo = case';
  hasta constant text := E'  -- Quién trae la sugerida en el inicio de este contrato, y a qué precio.\n';
  def text := pg_get_functiondef(f);
  nuevo constant text := $nuevo$
  -- Cuánto corresponde cada renglón a cada clave. Se calcula una sola vez y por conjuntos: comparar uno por uno tardaría
  -- demasiado con 2000 renglones.
  -- comunes: palabras en ambos; corresponde: 2 × comunes ÷ las de los dos; contradice: le falta un número del contrato;
  -- digito: la clave del Excel no existe y a esta le cambia un dígito.
  create temp table if not exists cotejo_excel_parejas (
    fila integer not null, clave text not null, comunes integer not null, corresponde numeric not null,
    contradice boolean not null, digito boolean not null
  ) on commit drop;
  truncate pg_temp.cotejo_excel_parejas;
  -- Con estadísticas, el planeador no recorre todo el catálogo por renglón. A cotejo_excel no: sus columnas de decisión
  -- siguen vacías aquí y saldría mal estimado lo que falta (15 s con 1500 renglones repetidos).
  analyze pg_temp.cotejo_excel_catalogo;
  insert into pg_temp.cotejo_excel_parejas (fila, clave, comunes, corresponde, contradice, digito)
  with numeros as materialized (
    select y.fila, count(w) filter (where w ~ '^\d+([./]\d+)*$') as n
      from pg_temp.cotejo_excel y left join lateral unnest(y.fx) w on true
     group by y.fila
  ), del_contrato as materialized (
    select y.fila, w as f, w ~ '^\d+([./]\d+)*$' as numero from pg_temp.cotejo_excel y cross join unnest(y.fx) w
  ), del_catalogo as materialized (
    select z.clave, w as f from pg_temp.cotejo_excel_catalogo z cross join unnest(z.f) w
  ), palabras as (
    select p.fila, q.clave, count(*) as comunes, count(*) filter (where p.numero) as numeros
      from del_contrato p join del_catalogo q on q.f = p.f
     group by p.fila, q.clave
  ), sin_dos as materialized (
    -- Dos claves a un dígito son iguales si a las dos se les quitan los mismos dos dígitos seguidos.
    select z.clave, i, overlay(replace(z.clave, '.', '') placing '' from i for 2) as resto
      from pg_temp.cotejo_excel_catalogo z cross join generate_series(1, 9) i
  ), digitos as (
    select distinct y.fila, z.clave
      from pg_temp.cotejo_excel y
     cross join generate_series(1, 9) i
      join sin_dos z on z.i = i.i and z.resto = overlay(replace(y.clave, '.', '') placing '' from i.i for 2)
     where not y.existe and app.un_digito_material(y.clave, z.clave)
  )
  select r.fila, x.clave, coalesce(p.comunes, 0),
         round(2.0 * coalesce(p.comunes, 0) / greatest(cardinality(r.fx) + cardinality(x.f), 1), 4),
         coalesce(p.numeros, 0) < n.n, d.fila is not null
    from palabras p
    full join digitos d on d.fila = p.fila and d.clave = p.clave
    join pg_temp.cotejo_excel r on r.fila = coalesce(p.fila, d.fila)
    join numeros n on n.fila = r.fila
    join pg_temp.cotejo_excel_catalogo x on x.clave = coalesce(p.clave, d.clave)
   -- Las que contradicen no compiten: solo hacen falta la del renglón y la del dígito.
   where coalesce(p.numeros, 0) = n.n or x.clave = r.clave or d.fila is not null;
  create index if not exists cotejo_excel_parejas_i on pg_temp.cotejo_excel_parejas (fila, corresponde);
  analyze pg_temp.cotejo_excel_parejas;

  -- Cuadra si el texto coincide, los números también y ninguna otra clave corresponde igual, casi igual o mejor.
  update pg_temp.cotejo_excel r
     set tipo = case
                  when not r.existe then 'noesta'
                  when not v.cuadra then 'otra'
                  when r.precio is not null and (r.referencia ->> 'precio')::numeric > 0
                       and (r.precio > 3 * (r.referencia ->> 'precio')::numeric
                            or r.precio * 3 < (r.referencia ->> 'precio')::numeric) then 'precio'
                  else 'cuadra' end
    from (select y.fila,
                 a.fila is not null and cardinality(y.faltan) = 0
                 and (y.parecido >= 0.75
                      or (a.comunes >= 0.9 * cardinality(y.fc)
                          and cardinality(app.medidas_faltantes_material(y.fc, y.fx)) = 0))
                 and not exists (select from pg_temp.cotejo_excel_parejas b
                                  where b.fila = y.fila and b.clave <> y.clave and not b.contradice
                                    and b.corresponde >= a.corresponde
                                                         - case when a.corresponde = 1 then 0 else v_casi end) as cuadra
            from pg_temp.cotejo_excel y
            left join pg_temp.cotejo_excel_parejas a on a.fila = y.fila and a.clave = y.clave) v
   where v.fila = r.fila;

  -- Sugerencia para 'otra' y 'noesta': la clave que mejor corresponde (primero la que está a un dígito, si la clave no
  -- existe). `empate`: la del renglón u otra corresponde casi igual, así que no hay una segura.
  update pg_temp.cotejo_excel r
     set sugerencia = jsonb_build_object('clave', s.clave, 'nombre_corto', coalesce(m.nombre_corto, x.nombre_corto),
                                         'descripcion', x.descripcion, 'parecido', s.p, 'digito', s.digito,
                                         'empate', not s.digito and s.corresponde - case when s.corresponde = 1 then 0 else v_casi end
                                                                     <= greatest(s.propia, s.siguiente, 0))
    from (select o.*,
                 lead(case when o.sirve then o.corresponde end)
                   over (partition by o.fila order by o.sirve desc, o.corresponde desc, o.clave) as siguiente,
                 row_number() over (partition by o.fila
                                    order by (o.digito and o.p >= 0.5) desc, o.sirve desc, o.corresponde desc,
                                             o.digito desc, o.clave) as lugar
            from (select y.fila, b.clave, b.corresponde, b.digito, cardinality(y.fx) = 0 as sin_texto,
                         round(b.comunes::numeric / greatest(cardinality(y.fx), 1), 3) as p,
                         case when not a.contradice then a.corresponde end as propia,
                         not b.contradice and b.comunes > 0
                           and (b.comunes >= 0.6 * cardinality(y.fx) or b.comunes >= 0.9 * cardinality(z.f))
                           and b.corresponde >= coalesce(a.corresponde, 0) - v_casi as sirve
                    from pg_temp.cotejo_excel y
                    join pg_temp.cotejo_excel_parejas b on b.fila = y.fila and b.clave is distinct from y.clave
                    join pg_temp.cotejo_excel_catalogo z on z.clave = b.clave
                    left join pg_temp.cotejo_excel_parejas a on a.fila = y.fila and a.clave = y.clave
                   where y.tipo in ('otra', 'noesta')) o
           where o.sirve or (o.digito and (o.sin_texto or o.p >= 0.3))) s
    join pg_temp.cotejo_excel_catalogo x on x.clave = s.clave
    left join public.claves_material m on m.clave = s.clave and m.servicio_id = v_servicio and m.unidad_id = v_unidad
   where s.fila = r.fila and s.lugar = 1;
$nuevo$;
  -- Las palabras del catálogo se sacan una sola vez, antes de comparar.
  contra constant text := E'  -- Contra el catálogo: clave y descripción.\n';
  fc constant text := E'fc = app.fichas_material(n.descripcion_completa)\n    from public.claves_material_nacional n\n';
  catalogo constant text := $catalogo$  create temp table if not exists cotejo_excel_catalogo (
    clave text primary key, nombre_corto text not null, descripcion text not null, f text[] not null
  ) on commit drop;
  if not exists (select from pg_temp.cotejo_excel_catalogo) then
    insert into pg_temp.cotejo_excel_catalogo (clave, nombre_corto, descripcion, f)
    select n.clave, n.nombre_corto, n.descripcion, app.fichas_material(n.descripcion_completa)
      from public.claves_material_nacional n;
  end if;

$catalogo$;
  v_ini integer := strpos(def, desde);
  v_fin integer := strpos(def, hasta);
begin
  if md5((select prosrc from pg_proc where oid = f)) <> 'bc4131fa864cb0621e667070dcaf157c' then
    raise exception '% ya no es la de la 1388: revisa esta migración', f;
  end if;
  def := left(def, v_ini - 1) || ltrim(nuevo, E'\n') || substr(def, v_fin);
  def := replace(def, E'  v_vistas integer[] := ''{}'';\n',
                 E'  v_vistas integer[] := ''{}'';\n  v_casi constant numeric := 0.05;\n');
  def := replace(def, contra, catalogo || contra);
  def := replace(def, fc, E'fc = z.f\n    from public.claves_material_nacional n\n    join pg_temp.cotejo_excel_catalogo z on z.clave = n.clave\n');
  execute def;
end $do$;
