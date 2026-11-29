-- Catálogos clínicos (H-05, H-15): diagnóstico CIE-10 y procedimiento estructurados,
-- elegidos con una búsqueda tolerante ("fx cadera" → S72.0), más los catálogos que
-- alimentan los días de estancia esperados, el reloj de metas y las interconsultas.
--
-- Los diagnósticos CIE-10 se cargan en la migración de datos 0008_semilla_cie10_ortopedia.sql.
--
-- RLS activo y forzado en todo; las políticas llegan con el acceso. Mientras tanto,
-- el catálogo global de diagnósticos se lee solo vía app.buscar_diagnosticos.

create type public.region_anatomica as enum (
  'hombro', 'humero', 'codo', 'antebrazo', 'muneca', 'mano', 'columna', 'pelvis',
  'cadera', 'femur', 'rodilla', 'tibia', 'tobillo', 'pie', 'otro'
);
create type public.complejidad_procedimiento as enum ('menor', 'mayor', 'alta');

-- ── Normalización ──────────────────────────────────────────────────────────────
-- unaccent() es STABLE; para columnas generadas e índices se envuelve en una función
-- IMMUTABLE con el esquema de la extensión escrito, sin depender del search_path.
do $$
declare esquema text;
begin
  select n.nspname into esquema
    from pg_extension e join pg_namespace n on n.oid = e.extnamespace
   where e.extname = 'unaccent';
  execute format($f$
    create or replace function app.sin_acentos(t text) returns text
    language sql immutable parallel safe strict
    as $c$ select %1$I.unaccent(%2$L::regdictionary, t) $c$
  $f$, esquema, esquema || '.unaccent');
end $$;

-- Abreviaturas del habla clínica → palabra completa; lateralidad y artículos → nada.
create or replace function app.expandir_termino(p text) returns text
language sql immutable parallel safe strict as $$
  select case p
    when 'fx' then 'fractura' when 'frx' then 'fractura' when 'fract' then 'fractura'
    when 'lux' then 'luxacion'
    when 'mtc' then 'metacarpiano' when 'mtt' then 'metatarsiano'
    when 'izq' then null when 'izquierda' then null when 'izquierdo' then null
    when 'der' then null when 'derecha' then null when 'derecho' then null
    when 'de' then null when 'del' then null when 'la' then null when 'las' then null
    when 'el' then null when 'los' then null when 'y' then null when 'e' then null
    when 'o' then null when 'en' then null when 'con' then null when 'a' then null
    when 'al' then null when 'por' then null when 'sin' then null
    else p
  end
$$;

-- Texto de búsqueda: minúsculas, sin acentos ni signos, abreviaturas expandidas.
-- Se aplica igual al catálogo y a lo que teclea el usuario.
create or replace function app.normalizar_busqueda(t text) returns text
language sql immutable parallel safe as $$
  select coalesce(string_agg(app.expandir_termino(p), ' ' order by o), '')
    from unnest(regexp_split_to_array(lower(app.sin_acentos(coalesce(t, ''))), '[^a-z0-9]+'))
         with ordinality as x (p, o)
   where p <> '' and app.expandir_termino(p) is not null
$$;

-- Código CIE-10 canónico: mayúsculas y punto tras la tercera posición ("s720" → "S72.0").
create or replace function app.normalizar_cie10(t text) returns text
language sql immutable parallel safe strict as $$
  select case when length(c) > 3 then left(c, 3) || '.' || substr(c, 4) else nullif(c, '') end
    from (select upper(regexp_replace(t, '[^A-Za-z0-9]', '', 'g')) as c) x
$$;

-- Texto indexado de un renglón: nombre más sinónimos, normalizados.
-- (array_to_string es STABLE en general; con text[] el resultado no cambia.)
create or replace function app.texto_de_busqueda(base text, sinonimos text[]) returns text
language sql immutable parallel safe as $$
  select app.normalizar_busqueda(coalesce(base, '') || ' ' || coalesce(array_to_string(sinonimos, ' '), ''))
$$;

create or replace function app.prefijos_cie10_validos(p text[]) returns boolean
language sql immutable parallel safe as $$
  select coalesce(cardinality(p), 0) > 0
     and not exists (
       select from unnest(p) e
        where e is null or e <> app.normalizar_cie10(e)
           or e !~ '^[A-Z]([0-9]{1,2}(\.[0-9A-Z]{0,2})?)?$')
$$;

-- ¿El código empieza con el prefijo? (sin importar el punto)
create or replace function app.cie10_empieza_con(codigo text, prefijo text) returns boolean
language sql immutable parallel safe strict as $$
  select replace(app.normalizar_cie10(codigo), '.', '')
         like replace(app.normalizar_cie10(prefijo), '.', '') || '%'
$$;

-- ── Diagnósticos (global) ──────────────────────────────────────────────────────
create table public.cat_diagnosticos (
  cie10 text primary key
    check (cie10 = app.normalizar_cie10(cie10) and cie10 ~ '^[A-Z][0-9]{2}(\.[0-9A-Z]{1,2})?$'),
  descripcion text not null check (length(trim(descripcion)) > 0),
  sinonimos text[] not null default '{}',
  region_anatomica public.region_anatomica,
  busqueda_texto text generated always as (
    app.texto_de_busqueda(descripcion, sinonimos)
  ) stored,
  busqueda tsvector generated always as (
    to_tsvector('simple'::regconfig,
      app.texto_de_busqueda(descripcion, sinonimos))
  ) stored,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create index cat_diagnosticos_busqueda on public.cat_diagnosticos using gin (busqueda);
create index cat_diagnosticos_trgm on public.cat_diagnosticos using gin (busqueda_texto gin_trgm_ops);
create index cat_diagnosticos_codigo on public.cat_diagnosticos (cie10 text_pattern_ops);

-- ── Procedimientos (por servicio; los edita el jefe) ───────────────────────────
create table public.cat_procedimientos (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  nombre text not null check (length(trim(nombre)) > 0),
  sinonimos text[] not null default '{}',
  cie9mc text check (cie9mc ~ '^[0-9]{2}(\.[0-9]{1,2})?$'),
  region_anatomica public.region_anatomica not null,
  complejidad public.complejidad_procedimiento not null,
  duracion_estimada_min integer check (duracion_estimada_min between 5 and 1440),
  activo boolean not null default true,
  busqueda_texto text generated always as (
    app.texto_de_busqueda(nombre, sinonimos)
  ) stored,
  busqueda tsvector generated always as (
    to_tsvector('simple'::regconfig,
      app.texto_de_busqueda(nombre, sinonimos))
  ) stored,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id)
);

create unique index cat_procedimientos_nombre_unico
  on public.cat_procedimientos (servicio_id, app.normalizar_busqueda(nombre));
create index cat_procedimientos_lista on public.cat_procedimientos (servicio_id, activo, nombre);
create index cat_procedimientos_busqueda on public.cat_procedimientos using gin (busqueda);
create index cat_procedimientos_trgm on public.cat_procedimientos using gin (busqueda_texto gin_trgm_ops);

-- ── Días de estancia esperados por prefijo CIE-10 ──────────────────────────────
create table public.estancia_esperada (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  cie10_prefijo text not null check (app.prefijos_cie10_validos(array[cie10_prefijo])),
  dias integer not null check (dias between 1 and 365),
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (servicio_id, cie10_prefijo),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id)
);

-- ── Metas de tiempo (reloj de cadera generalizado, H-15) ───────────────────────
create table public.metas_tiempo (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  nombre text not null check (length(trim(nombre)) > 0),
  cie10_prefijos text[] not null check (app.prefijos_cie10_validos(cie10_prefijos)),
  horas_amarillo numeric(6,1) not null check (horas_amarillo > 0),
  horas_rojo numeric(6,1) not null,
  activo boolean not null default true,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check (horas_rojo > horas_amarillo),
  unique (servicio_id, nombre),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id)
);

create index metas_tiempo_activas on public.metas_tiempo (servicio_id) where activo;

-- ── Servicios a los que se pide interconsulta ──────────────────────────────────
create table public.cat_servicios_interconsulta (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  nombre text not null check (length(trim(nombre)) > 0),
  activo boolean not null default true,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id)
);

create unique index cat_servicios_interconsulta_unico
  on public.cat_servicios_interconsulta (servicio_id, app.normalizar_busqueda(nombre));

create trigger tocar before update on public.cat_diagnosticos
  for each row execute function app.tocar_fila();
create trigger tocar before update on public.cat_procedimientos
  for each row execute function app.tocar_fila();
create trigger tocar before update on public.estancia_esperada
  for each row execute function app.tocar_fila();
create trigger tocar before update on public.metas_tiempo
  for each row execute function app.tocar_fila();
create trigger tocar before update on public.cat_servicios_interconsulta
  for each row execute function app.tocar_fila();

alter table public.cat_diagnosticos enable row level security;
alter table public.cat_procedimientos enable row level security;
alter table public.estancia_esperada enable row level security;
alter table public.metas_tiempo enable row level security;
alter table public.cat_servicios_interconsulta enable row level security;
alter table public.cat_diagnosticos force row level security;
alter table public.cat_procedimientos force row level security;
alter table public.estancia_esperada force row level security;
alter table public.metas_tiempo force row level security;
alter table public.cat_servicios_interconsulta force row level security;

-- ── Búsqueda tolerante ─────────────────────────────────────────────────────────
-- Candidatos por tres vías indexadas: todas las palabras como prefijo (tsvector),
-- parecido por trigramas por palabra (errores de tecleo) o código CIE-10 tecleado.
-- Relevancia: código tecleado primero (en orden de código); luego parecido estricto,
-- con bono si están todas las palabras y si la descripción oficial se parece.
-- El planificador subestima el costo de <% (word_similarity por fila) y con miles de
-- filas prefiere recorrer la tabla entera: ≈140 ms con 14 mil contra ≈3 ms por índice.
-- Por eso cada vía va en su propio brazo de UNION y la función apaga enable_seqscan.
-- pg_trgm puede vivir en public (local) o en extensions (Supabase): ambos en la ruta.

-- Consulta como tsquery de prefijos ("fractura cadera" → 'fractura':* & 'cadera':*).
create or replace function app.tsquery_prefijos(q text) returns tsquery
language sql immutable parallel safe strict as $$
  select case when q = '' then null
    else to_tsquery('simple'::regconfig, regexp_replace(q, ' ', ':* & ', 'g') || ':*') end
$$;

create or replace function app.buscar_diagnosticos(texto text, limite integer default 10)
returns table (cie10 text, descripcion text, region_anatomica public.region_anatomica, relevancia real)
language plpgsql stable security definer
set search_path = public, extensions, pg_temp
set pg_trgm.word_similarity_threshold = 0.5
set enable_seqscan = off
as $$
declare
  q text := app.normalizar_busqueda(left(texto, 200));
  tsq tsquery := app.tsquery_prefijos(q);
  codigo text := case when trim(coalesce(texto, '')) ~* '^[a-z][0-9]' then
                   app.normalizar_cie10(split_part(trim(texto), ' ', 1)) end;
begin
  if q = '' then return; end if;
  return query
    select d.cie10, d.descripcion, d.region_anatomica,
           (case when codigo is not null and d.cie10 like codigo || '%' then 2
            else strict_word_similarity(q, d.busqueda_texto)
               + case when d.busqueda @@ tsq then 0.5 else 0 end
               + 0.2 * similarity(q, lower(app.sin_acentos(d.descripcion))) end)::real as relevancia
      from public.cat_diagnosticos d
     where d.cie10 in (
             select c.cie10 from public.cat_diagnosticos c where c.busqueda @@ tsq
             union
             select c.cie10 from public.cat_diagnosticos c where q <% c.busqueda_texto
             union
             select c.cie10 from public.cat_diagnosticos c where codigo is not null and c.cie10 like codigo || '%')
     order by relevancia desc, d.cie10
     limit greatest(1, least(coalesce(limite, 10), 50));
end $$;

-- Procedimientos del servicio. SECURITY INVOKER: respeta las políticas de RLS del
-- catálogo del servicio (las agrega el acceso); solo devuelve los activos.
create or replace function app.buscar_procedimientos(servicio uuid, texto text, limite integer default 10)
returns table (id uuid, nombre text, region_anatomica public.region_anatomica,
               complejidad public.complejidad_procedimiento, cie9mc text,
               duracion_estimada_min integer, relevancia real)
language plpgsql stable
set search_path = public, extensions, pg_temp
set pg_trgm.word_similarity_threshold = 0.5
set enable_seqscan = off
as $$
declare
  q text := app.normalizar_busqueda(left(texto, 200));
  tsq tsquery := app.tsquery_prefijos(q);
begin
  if q = '' or servicio is null then return; end if;
  return query
    select p.id, p.nombre, p.region_anatomica, p.complejidad, p.cie9mc, p.duracion_estimada_min,
           (strict_word_similarity(q, p.busqueda_texto)
            + case when p.busqueda @@ tsq then 0.5 else 0 end
            + 0.2 * similarity(q, lower(app.sin_acentos(p.nombre))))::real as relevancia
      from public.cat_procedimientos p
     where p.id in (
             select c.id from public.cat_procedimientos c
              where c.servicio_id = servicio and c.activo and c.busqueda @@ tsq
             union
             select c.id from public.cat_procedimientos c
              where c.servicio_id = servicio and c.activo and q <% c.busqueda_texto)
     order by relevancia desc, p.nombre
     limit greatest(1, least(coalesce(limite, 10), 50));
end $$;

-- ── Reglas que dependen del diagnóstico ────────────────────────────────────────
-- Días esperados: el prefijo más largo que coincida; si no hay, el default del servicio.
create or replace function app.dias_estancia_esperados(servicio uuid, cie10 text)
returns integer language sql stable
set search_path = public, pg_temp as $$
  select coalesce(
    (select e.dias from public.estancia_esperada e
      where e.servicio_id = servicio and app.cie10_empieza_con(cie10, e.cie10_prefijo)
      order by length(replace(e.cie10_prefijo, '.', '')) desc limit 1),
    (select (c.umbrales ->> 'estancia_esperada_default_dias')::integer
       from public.configuracion_servicio c where c.servicio_id = servicio),
    (app.umbrales_de_fabrica() ->> 'estancia_esperada_default_dias')::integer)
$$;

-- Meta de tiempo activa que aplica al diagnóstico (la de prefijo más largo), o nula.
create or replace function app.meta_tiempo_para(servicio uuid, cie10 text)
returns public.metas_tiempo language sql stable
set search_path = public, pg_temp as $$
  select m.* from public.metas_tiempo m
    cross join lateral unnest(m.cie10_prefijos) as p (prefijo)
   where m.servicio_id = servicio and m.activo and app.cie10_empieza_con(cie10, p.prefijo)
   order by length(replace(p.prefijo, '.', '')) desc, m.nombre
   limit 1
$$;

-- ── Valores de fábrica de un servicio de ortopedia (idempotente) ───────────────
-- Fuente de verdad de las horas del reloj: metas_tiempo. Las claves reloj_cadera_*_h de
-- configuracion_servicio.umbrales son solo el valor de fábrica que esta función copia
-- UNA vez al sembrar; cambiarlas después no toca la meta. El jefe edita la meta.
create or replace function app.sembrar_catalogos_servicio(servicio uuid)
returns jsonb language plpgsql
set search_path = public, pg_temp as $$
declare
  unidad uuid;
  u jsonb;
  n_metas integer;
  n_inter integer;
  n_proc integer;
begin
  select s.unidad_id into unidad from public.servicios s where s.id = servicio;
  if unidad is null then
    raise exception 'Servicio % no existe', servicio using errcode = 'P0002';
  end if;
  select c.umbrales into u from public.configuracion_servicio c where c.servicio_id = servicio;
  u := coalesce(u, app.umbrales_de_fabrica());

  insert into public.metas_tiempo
    (unidad_id, servicio_id, nombre, cie10_prefijos, horas_amarillo, horas_rojo, activo)
  values (unidad, servicio, 'Fractura de cadera', array['S72.0', 'S72.1', 'S72.2'],
          (u ->> 'reloj_cadera_amarillo_h')::numeric, (u ->> 'reloj_cadera_rojo_h')::numeric, true)
  on conflict do nothing;
  get diagnostics n_metas = row_count;

  insert into public.cat_servicios_interconsulta (unidad_id, servicio_id, nombre)
  select unidad, servicio, n from unnest(array[
    'Medicina interna', 'Cardiología', 'Anestesiología', 'Cirugía general',
    'Angiología y cirugía vascular', 'Neurocirugía', 'Nefrología', 'Infectología',
    'Medicina física y rehabilitación', 'Geriatría'
  ]) as n
  on conflict do nothing;
  get diagnostics n_inter = row_count;

  insert into public.cat_procedimientos
    (unidad_id, servicio_id, nombre, sinonimos, cie9mc, region_anatomica, complejidad, duracion_estimada_min)
  select unidad, servicio, v.nombre, v.sinonimos, v.cie9mc, v.region::public.region_anatomica,
         v.complejidad::public.complejidad_procedimiento, v.minutos
    from (values
      ('Hemiartroplastia de cadera', array['hemiartroplastia', 'prótesis parcial de cadera', 'prótesis bipolar', 'Thompson', 'Austin Moore'], '81.52', 'cadera', 'alta', 120),
      ('Artroplastia total de cadera', array['PTC', 'prótesis total de cadera', 'reemplazo total de cadera'], '81.51', 'cadera', 'alta', 150),
      ('RAFI de cadera con tornillo dinámico (DHS)', array['DHS', 'tornillo dinámico de cadera', 'RAFI cadera', 'osteosíntesis de cadera'], '79.35', 'cadera', 'alta', 120),
      ('Clavo cefalomedular de fémur proximal', array['clavo gamma', 'PFNA', 'clavo cefalomedular', 'enclavado de cadera'], null, 'cadera', 'alta', 120),
      ('Fijación de cuello femoral con tornillos canulados', array['tornillos canulados', 'canulados de cadera'], null, 'cadera', 'mayor', 90),
      ('Clavo centromedular de fémur', array['enclavado de fémur', 'clavo de fémur', 'CCM fémur'], null, 'femur', 'alta', 150),
      ('RAFI de fémur con placa', array['RAFI fémur', 'placa de fémur', 'RAFI fémur distal'], '79.35', 'femur', 'alta', 150),
      ('Amputación supracondílea', array['amputación arriba de rodilla', 'amputación de muslo'], '84.17', 'femur', 'mayor', 90),
      ('RAFI de acetábulo o pelvis', array['RAFI pelvis', 'RAFI acetábulo', 'osteosíntesis de pelvis'], null, 'pelvis', 'alta', 180),
      ('Instrumentación de columna con tornillos transpediculares', array['tornillos transpediculares', 'artrodesis de columna', 'instrumentación lumbar'], null, 'columna', 'alta', 180),
      ('Artroplastia total de rodilla', array['PTR', 'prótesis total de rodilla', 'reemplazo de rodilla'], '81.54', 'rodilla', 'alta', 150),
      ('Artroscopia de rodilla', array['artroscopia', 'meniscectomía artroscópica', 'lavado articular artroscópico'], '80.26', 'rodilla', 'mayor', 90),
      ('Reconstrucción de ligamento cruzado anterior', array['LCA', 'plastia de LCA', 'reconstrucción LCA'], null, 'rodilla', 'mayor', 120),
      ('RAFI de rótula', array['cerclaje de rótula', 'banda de tensión de rótula', 'obenque de rótula'], null, 'rodilla', 'mayor', 90),
      ('RAFI de platillo tibial', array['RAFI meseta tibial', 'platillos tibiales', 'placa de platillo'], '79.36', 'tibia', 'alta', 150),
      ('Clavo centromedular de tibia', array['enclavado de tibia', 'clavo de tibia', 'CCM tibia'], null, 'tibia', 'mayor', 120),
      ('RAFI de pilón tibial', array['pilón tibial', 'placa de tibia distal'], '79.36', 'tibia', 'alta', 150),
      ('Amputación infracondílea', array['amputación debajo de rodilla', 'amputación de pierna'], '84.15', 'tibia', 'mayor', 90),
      ('RAFI de tobillo', array['osteosíntesis de tobillo', 'RAFI maléolo', 'bimaleolar', 'trimaleolar'], '79.36', 'tobillo', 'mayor', 90),
      ('RAFI de calcáneo', array['placa de calcáneo', 'osteosíntesis de calcáneo'], '79.37', 'pie', 'mayor', 120),
      ('Amputación de dedos del pie', array['amputación de ortejo', 'amputación de dedo del pie'], '84.11', 'pie', 'menor', 45),
      ('RAFI de clavícula', array['placa de clavícula', 'osteosíntesis de clavícula'], null, 'hombro', 'mayor', 90),
      ('RAFI de húmero', array['placa de húmero', 'PHILOS', 'RAFI húmero proximal', 'RAFI húmero distal'], '79.31', 'humero', 'mayor', 120),
      ('RAFI de olécranon', array['banda de tensión de olécranon', 'obenque de olécranon', 'cerclaje de olécranon'], '79.32', 'codo', 'mayor', 90),
      ('RAFI de antebrazo', array['RAFI radio y cúbito', 'placas de antebrazo', 'RAFI diáfisis radio', 'RAFI diáfisis cúbito'], '79.32', 'antebrazo', 'mayor', 120),
      ('RAFI de radio distal', array['placa volar', 'placa de radio distal', 'RAFI muñeca'], '79.32', 'muneca', 'mayor', 90),
      ('Liberación del túnel del carpo', array['túnel del carpo', 'túnel carpiano', 'STC', 'neurólisis del mediano'], '04.43', 'muneca', 'menor', 30),
      ('Resección de ganglión', array['quiste sinovial', 'ganglión de muñeca', 'resección de quiste'], null, 'muneca', 'menor', 45),
      ('RAFI de metacarpianos o falanges', array['RAFI mano', 'placa de metacarpiano', 'RAFI MTC'], null, 'mano', 'menor', 60),
      ('Liberación de dedo en gatillo', array['dedo en gatillo', 'polea A1'], null, 'mano', 'menor', 30),
      ('Reducción cerrada y fijación percutánea con clavos de Kirschner', array['clavillos', 'Kirschner', 'pines percutáneos', 'fijación percutánea'], null, 'otro', 'menor', 45),
      ('Reducción cerrada y aparato de yeso', array['reducción cerrada', 'yeso', 'aparato de yeso', 'férula'], null, 'otro', 'menor', 30),
      ('Reducción cerrada de luxación', array['reducción de luxación', 'reducción de hombro', 'reducción de cadera'], null, 'otro', 'menor', 30),
      ('Colocación de fijador externo', array['fijador externo', 'tutor externo', 'fijación externa'], null, 'otro', 'mayor', 60),
      ('Retiro de material de osteosíntesis', array['RMO', 'retiro de material', 'extracción de material'], null, 'otro', 'menor', 60),
      ('Lavado y desbridamiento quirúrgico', array['lavado quirúrgico', 'aseo quirúrgico', 'desbridamiento', 'LQ'], '86.22', 'otro', 'menor', 60),
      ('Tenorrafia', array['reparación de tendón', 'sutura de tendón', 'tenorrafia de Aquiles'], null, 'otro', 'mayor', 60)
    ) as v (nombre, sinonimos, cie9mc, region, complejidad, minutos)
  on conflict do nothing;
  get diagnostics n_proc = row_count;

  return jsonb_build_object('metas', n_metas, 'interconsultas', n_inter, 'procedimientos', n_proc);
end $$;

-- ── Permisos de ejecución ──────────────────────────────────────────────────────
revoke execute on function app.buscar_diagnosticos(text, integer) from public, anon;
grant execute on function app.buscar_diagnosticos(text, integer) to authenticated, service_role;
revoke execute on function app.buscar_procedimientos(uuid, text, integer) from public, anon;
grant execute on function app.buscar_procedimientos(uuid, text, integer) to authenticated, service_role;
revoke execute on function app.sembrar_catalogos_servicio(uuid) from public, anon, authenticated;
grant execute on function app.sembrar_catalogos_servicio(uuid) to service_role;
