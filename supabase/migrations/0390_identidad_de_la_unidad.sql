-- 0390 · Identidad de la unidad: lo que sale arriba en el censo impreso y en los siete formatos
-- (docs/propuestas/censo-impreso-diseno.md §6 «Identidad de la unidad»; formatos-imprimibles.md §2;
-- entrevista del 2 dic, punto 27: delegación y ciudad una vez en Configuración).
--
-- La plataforma NO trae ningún logo ni nombre institucional: cada jefatura escribe los suyos.
--
--  · public.configuracion_servicio.membrete (ya existía en 0002, versionado por el disparador
--    versionar y auditado; 0250 quitó la escritura directa): renglones de la institución (hasta
--    tres), nombre de la unidad como se imprime, delegación y ciudad, y la ruta de cada logo
--    (principal y, opcional, secundario). El servicio es servicios.nombre (no se duplica).
--    Lo escribe solo app.fn_configurar_identidad / fn_registrar_logo / fn_quitar_logo (solo jefe).
--  · Bucket privado «identidad» de Storage: un PNG por logo, en <servicio>/logo-<ranura>-<id>.png.
--    El servidor de la app valida el archivo (PNG, JPG o SVG; tipo y tamaño), lo convierte a PNG y
--    lo sube con la sesión del jefe: la política de inserción exige jefe, su propio servicio y la
--    forma de la ruta. Leer: solo el propio servicio (jefe, personal y quirófano). Sin update ni
--    delete (cambiar el logo = subir otro; el anterior se queda). Sin URLs públicas: el motor PDF lo
--    descarga en el servidor con la sesión de quien imprime. La versión en escala de grises se
--    genera al imprimir; no se guarda.
--
-- El servicio sale SIEMPRE de la sesión (primera línea de cada función); ningún id llega del
-- cliente. Lo viejo o mal formado del membrete (la semilla trae otras llaves) se lee con tolerancia.

-- ── Forma ──────────────────────────────────────────────────────────────────────
-- Texto corto de un renglón: sin saltos ni caracteres de control.
create or replace function app.renglon_identidad_valido(t jsonb, maximo integer) returns boolean
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select t is null or jsonb_typeof(t) = 'null'
      or (jsonb_typeof(t) = 'string'
          and length(btrim(t #>> '{}')) between 1 and maximo
          and (t #>> '{}') !~ '[[:cntrl:]]')
$$;

-- Lo que escribe la jefatura (sin los logos, que tienen su función).
create or replace function app.identidad_textos_validos(p jsonb) returns boolean
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select coalesce(jsonb_typeof(p) = 'object'
     and not exists (select from jsonb_object_keys(p) k
                      where k not in ('instituciones', 'unidad', 'delegacion', 'ciudad'))
     and (not p ? 'instituciones'
          or (jsonb_typeof(p -> 'instituciones') = 'array'
              and jsonb_array_length(p -> 'instituciones') <= 3
              and not exists (select from jsonb_array_elements(p -> 'instituciones') x
                               where jsonb_typeof(x) <> 'string'
                                  or not app.renglon_identidad_valido(x, 90))))
     and app.renglon_identidad_valido(p -> 'unidad', 120)
     and app.renglon_identidad_valido(p -> 'delegacion', 80)
     and app.renglon_identidad_valido(p -> 'ciudad', 80), false)
$$;

-- Ruta del objeto de un logo: <servicio>/logo-<ranura>-<uuid>.png (la fija el servidor).
create or replace function app.ruta_logo_valida(p_servicio uuid, p_ranura text, p_ruta text)
returns boolean
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select coalesce(p_servicio is not null and p_ranura in ('principal', 'secundario')
     and p_ruta ~ ('^' || p_servicio::text || '/logo-' || p_ranura
                   || '-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.png$'), false)
$$;

-- Tamaño máximo del PNG ya convertido (el original se valida en el servidor: 1 MB).
create or replace function app.limite_bytes_logo() returns bigint
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select 2097152::bigint
$$;

revoke all on function app.renglon_identidad_valido(jsonb, integer) from public, anon;
revoke all on function app.identidad_textos_validos(jsonb) from public, anon;
revoke all on function app.ruta_logo_valida(uuid, text, text) from public, anon;
revoke all on function app.limite_bytes_logo() from public, anon;
grant execute on function app.renglon_identidad_valido(jsonb, integer) to authenticated, service_role;
grant execute on function app.identidad_textos_validos(jsonb) to authenticated, service_role;
grant execute on function app.ruta_logo_valida(uuid, text, text) to authenticated, service_role;
grant execute on function app.limite_bytes_logo() to authenticated, service_role;

-- ── Leer ───────────────────────────────────────────────────────────────────────
-- La identidad del servicio de la sesión, normalizada. La leen jefe, personal y quirófano (todos
-- imprimen); `editable` solo el jefe.
create or replace function app.fn_identidad() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_m jsonb;
  v_servicio_nombre text;
  v_unidad_nombre text;
  v_version integer;
  v_inst jsonb;
  v_logo jsonb;
  v_logo2 jsonb;
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal', 'quirofano') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  select c.membrete, s.nombre, u.nombre, c.version
    into v_m, v_servicio_nombre, v_unidad_nombre, v_version
    from public.servicios s
    join public.unidades u on u.id = s.unidad_id
    left join public.configuracion_servicio c on c.servicio_id = s.id
   where s.id = v_servicio;
  v_m := coalesce(v_m, '{}'::jsonb);
  -- Renglones de la institución; la semilla vieja trae «institucion» (uno solo).
  v_inst := case
    when jsonb_typeof(v_m -> 'instituciones') = 'array' then
      (select coalesce(jsonb_agg(btrim(x #>> '{}')), '[]'::jsonb)
         from jsonb_array_elements(v_m -> 'instituciones') with ordinality a(x, n)
        where jsonb_typeof(x) = 'string' and app.renglon_identidad_valido(x, 90) and n <= 3)
    when app.renglon_identidad_valido(v_m -> 'institucion', 90) and jsonb_typeof(v_m -> 'institucion') = 'string'
      then jsonb_build_array(btrim(v_m ->> 'institucion'))
    else '[]'::jsonb end;
  v_logo := case when app.ruta_logo_valida(v_servicio, 'principal', v_m #>> '{logo,ruta}')
                 then jsonb_build_object('ruta', v_m #>> '{logo,ruta}') end;
  v_logo2 := case when app.ruta_logo_valida(v_servicio, 'secundario', v_m #>> '{logo_secundario,ruta}')
                  then jsonb_build_object('ruta', v_m #>> '{logo_secundario,ruta}') end;
  return jsonb_build_object(
    'instituciones', v_inst,
    'unidad', case when jsonb_typeof(v_m -> 'unidad') = 'string' and app.renglon_identidad_valido(v_m -> 'unidad', 120)
                   then btrim(v_m ->> 'unidad') end,
    'unidad_registrada', v_unidad_nombre,
    'servicio', v_servicio_nombre,
    'delegacion', case when jsonb_typeof(v_m -> 'delegacion') = 'string' and app.renglon_identidad_valido(v_m -> 'delegacion', 80)
                       then btrim(v_m ->> 'delegacion') end,
    'ciudad', case when jsonb_typeof(v_m -> 'ciudad') = 'string' and app.renglon_identidad_valido(v_m -> 'ciudad', 80)
                   then btrim(v_m ->> 'ciudad') end,
    'logo', v_logo,
    'logo_secundario', v_logo2,
    'version', v_version,
    'editable', app.es_jefe());
end $$;

-- ── Escribir (solo el jefe) ────────────────────────────────────────────────────
-- Textos: renglones de la institución, unidad, delegación y ciudad. Lo que no venga se borra (la
-- pantalla manda todo). Los logos se conservan.
create or replace function app.fn_configurar_identidad(p_identidad jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_limpio jsonb;
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe cambia la identidad de la unidad' using errcode = '42501';
  end if;
  if p_identidad is null or not app.identidad_textos_validos(p_identidad) then
    raise exception 'Identidad de la unidad mal formada' using errcode = '22023';
  end if;
  v_limpio := jsonb_strip_nulls(jsonb_build_object(
    'instituciones', (select coalesce(jsonb_agg(to_jsonb(btrim(x #>> '{}'))), '[]'::jsonb)
                        from jsonb_array_elements(coalesce(p_identidad -> 'instituciones', '[]'::jsonb)) x),
    'unidad', to_jsonb(nullif(btrim(p_identidad ->> 'unidad'), '')),
    'delegacion', to_jsonb(nullif(btrim(p_identidad ->> 'delegacion'), '')),
    'ciudad', to_jsonb(nullif(btrim(p_identidad ->> 'ciudad'), ''))));
  update public.configuracion_servicio c
     set membrete = (c.membrete - 'instituciones' - 'institucion' - 'unidad' - 'delegacion' - 'ciudad'
                     - 'servicio' - 'leyenda') || v_limpio
   where c.servicio_id = v_servicio
     and c.membrete is distinct from
         ((c.membrete - 'instituciones' - 'institucion' - 'unidad' - 'delegacion' - 'ciudad'
           - 'servicio' - 'leyenda') || v_limpio);
  return app.fn_identidad();
end $$;

-- Liga un logo ya subido (el servidor lo subió con la sesión del jefe a la ruta de su servicio).
-- Comprueba que el objeto exista en Storage, sea PNG y no pase del límite.
create or replace function app.fn_registrar_logo(p_ranura text, p_ruta text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_tamano bigint;
  v_mime text;
  v_llave text;
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe cambia el logo' using errcode = '42501';
  end if;
  if not app.ruta_logo_valida(v_servicio, p_ranura, p_ruta) then
    raise exception 'Ruta de logo inválida' using errcode = '22023';
  end if;
  if to_regclass('storage.objects') is null then
    raise exception 'Storage no está disponible' using errcode = '55000';
  end if;
  execute 'select (o.metadata ->> ''size'')::bigint, o.metadata ->> ''mimetype''
             from storage.objects o where o.bucket_id = ''identidad'' and o.name = $1'
    into v_tamano, v_mime using p_ruta;
  if v_tamano is null then
    raise exception 'El logo no está en Storage' using errcode = 'P0002';
  end if;
  if v_mime is distinct from 'image/png' or v_tamano <= 0 or v_tamano > app.limite_bytes_logo() then
    raise exception 'El logo debe ser un PNG de hasta 2 MB' using errcode = '22023';
  end if;
  v_llave := case p_ranura when 'principal' then 'logo' else 'logo_secundario' end;
  update public.configuracion_servicio c
     set membrete = jsonb_set(c.membrete, array[v_llave],
                              jsonb_build_object('ruta', p_ruta, 'bytes', v_tamano))
   where c.servicio_id = v_servicio
     and c.membrete #>> array[v_llave, 'ruta'] is distinct from p_ruta;
  return app.fn_identidad();
end $$;

-- Quita un logo de la identidad (el objeto se queda en Storage: sin delete desde la app).
create or replace function app.fn_quitar_logo(p_ranura text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe cambia el logo' using errcode = '42501';
  end if;
  if p_ranura is null or p_ranura not in ('principal', 'secundario') then
    raise exception 'Logo desconocido' using errcode = '22023';
  end if;
  update public.configuracion_servicio c
     set membrete = c.membrete - (case p_ranura when 'principal' then 'logo' else 'logo_secundario' end)
   where c.servicio_id = v_servicio
     and c.membrete ? (case p_ranura when 'principal' then 'logo' else 'logo_secundario' end);
  return app.fn_identidad();
end $$;

-- ── Storage: bucket privado y sus dos políticas ────────────────────────────────
-- Para las políticas (security definer: miran la sesión). Leer: el objeto es de la carpeta del
-- servicio de la sesión. Subir: además jefe y ruta con la forma exacta.
create or replace function app.puede_leer_logo(p_ruta text) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select auth.uid() is not null and app.servicio_id() is not null
     and coalesce(app.ambito(), '') in ('jefe', 'personal', 'quirofano')
     and split_part(p_ruta, '/', 1) = app.servicio_id()::text
$$;

create or replace function app.puede_subir_logo(p_ruta text) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select auth.uid() is not null and app.es_jefe()
     and (app.ruta_logo_valida(app.servicio_id(), 'principal', p_ruta)
          or app.ruta_logo_valida(app.servicio_id(), 'secundario', p_ruta))
$$;

create or replace procedure app.configurar_almacenamiento_identidad()
language plpgsql set search_path = pg_catalog, public, pg_temp as $$
begin
  if to_regclass('storage.objects') is null or to_regclass('storage.buckets') is null then
    raise notice 'Storage no está disponible: el bucket de identidad queda pendiente (llama a app.configurar_almacenamiento_identidad() cuando exista)';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('identidad', 'identidad', false, app.limite_bytes_logo(), array['image/png'])
  on conflict (id) do update
    set public = false, file_size_limit = excluded.file_size_limit,
        allowed_mime_types = excluded.allowed_mime_types;

  drop policy if exists gestor_identidad_leer on storage.objects;
  drop policy if exists gestor_identidad_subir on storage.objects;
  -- Las dos filtran por el servicio de la sesión: la carpeta es el id del servicio.
  create policy gestor_identidad_leer on storage.objects for select to authenticated
    using (bucket_id = 'identidad'
           and split_part(name, '/', 1) = (select app.servicio_id())::text
           and app.puede_leer_logo(name));
  create policy gestor_identidad_subir on storage.objects for insert to authenticated
    with check (bucket_id = 'identidad'
                and split_part(name, '/', 1) = (select app.servicio_id())::text
                and app.puede_subir_logo(name));
end $$;

call app.configurar_almacenamiento_identidad();

revoke all on function app.fn_identidad() from public, anon, service_role;
revoke all on function app.fn_configurar_identidad(jsonb) from public, anon, service_role;
revoke all on function app.fn_registrar_logo(text, text) from public, anon, service_role;
revoke all on function app.fn_quitar_logo(text) from public, anon, service_role;
revoke all on function app.puede_leer_logo(text) from public, anon, service_role;
revoke all on function app.puede_subir_logo(text) from public, anon, service_role;
revoke all on procedure app.configurar_almacenamiento_identidad() from public, anon, authenticated, service_role;
grant execute on function app.fn_identidad() to authenticated;
grant execute on function app.fn_configurar_identidad(jsonb) to authenticated;
grant execute on function app.fn_registrar_logo(text, text) to authenticated;
grant execute on function app.fn_quitar_logo(text) to authenticated;
grant execute on function app.puede_leer_logo(text) to authenticated;
grant execute on function app.puede_subir_logo(text) to authenticated;
