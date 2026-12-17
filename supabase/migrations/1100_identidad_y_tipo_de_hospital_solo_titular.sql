-- 1100 · Configuración, entrega 2B: el logo y el membrete (identidad de la unidad) y el tipo de
-- hospital los cambia SOLO EL JEFE TITULAR (decisión del Dr. Ángel, 17-dic;
-- docs/propuestas/configuracion-organizacion.md §2 y §7). Hasta hoy bastaba app.es_jefe(), que
-- también es verdadero para el suplente vigente.
--
-- Mecanismo de «titular»: el mismo que ya usan fn_estrenar_colegiada (0810),
-- fn_cambiar_direccion_hospital (0822) y fn_depurar_censos (0691): la fila de app.jefe() (el jefe
-- o el suplente vigente, con su segundo factor) con tipo = 'jefe', del servicio y la unidad de la
-- sesión. El suplente es un médico de base con suplencia vigente: su fila trae tipo 'medico_base'.
--
-- Qué cambia (create or replace; el cuerpo es el de 0390/0205 con la barrera nueva):
--  · app.fn_configurar_identidad, app.fn_registrar_logo, app.fn_quitar_logo: solo titular.
--  · app.puede_subir_logo (política gestor_identidad_subir del almacén «identidad»): solo titular.
--    La política no se recrea: llama a la función.
--  · app.fn_elegir_tipo_hospital: solo titular.
--  · app.fn_identidad: `editable` ahora dice si quien llama es el titular (la leen igual jefe,
--    suplente, personal y quirófano).
-- Qué NO cambia: app.fn_configurar_formatos (catálogos de los formatos: banderas.formatos, otra
-- columna y otra función) sigue para jefe y suplente; leer la identidad y los logos, igual; y
-- app.identidad_de_la_colegiada() (1002) no se toca.
--
-- El servicio sale siempre de la sesión en la primera línea (app.exigir_captura / app.servicio_id);
-- ningún id llega del cliente. Sin datos nuevos: no hay tabla ni columna nueva.

-- ── Leer: `editable` solo para el titular ───────────────────────────────────────────────────────
create or replace function app.fn_identidad() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  j public.personal := app.jefe();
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
    'editable', coalesce(j.id is not null and j.tipo = 'jefe' and j.servicio_id = v_servicio, false));
end $$;

-- ── Escribir la identidad (solo el titular) ─────────────────────────────────────────────────────
create or replace function app.fn_configurar_identidad(p_identidad jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  j public.personal := app.jefe();
  v_limpio jsonb;
begin
  if j.id is null or j.tipo <> 'jefe' or j.servicio_id is distinct from v_servicio
     or j.unidad_id is distinct from app.unidad_id() then
    raise exception 'Solo el jefe titular cambia la identidad de la unidad' using errcode = '42501';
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
     and c.unidad_id = j.unidad_id
     and c.membrete is distinct from
         ((c.membrete - 'instituciones' - 'institucion' - 'unidad' - 'delegacion' - 'ciudad'
           - 'servicio' - 'leyenda') || v_limpio);
  return app.fn_identidad();
end $$;

create or replace function app.fn_registrar_logo(p_ranura text, p_ruta text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  j public.personal := app.jefe();
  v_tamano bigint;
  v_mime text;
  v_llave text;
begin
  if j.id is null or j.tipo <> 'jefe' or j.servicio_id is distinct from v_servicio
     or j.unidad_id is distinct from app.unidad_id() then
    raise exception 'Solo el jefe titular cambia el logo' using errcode = '42501';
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
     and c.unidad_id = j.unidad_id
     and c.membrete #>> array[v_llave, 'ruta'] is distinct from p_ruta;
  return app.fn_identidad();
end $$;

create or replace function app.fn_quitar_logo(p_ranura text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  j public.personal := app.jefe();
begin
  if j.id is null or j.tipo <> 'jefe' or j.servicio_id is distinct from v_servicio
     or j.unidad_id is distinct from app.unidad_id() then
    raise exception 'Solo el jefe titular cambia el logo' using errcode = '42501';
  end if;
  if p_ranura is null or p_ranura not in ('principal', 'secundario') then
    raise exception 'Logo desconocido' using errcode = '22023';
  end if;
  update public.configuracion_servicio c
     set membrete = c.membrete - (case p_ranura when 'principal' then 'logo' else 'logo_secundario' end)
   where c.servicio_id = v_servicio
     and c.unidad_id = j.unidad_id
     and c.membrete ? (case p_ranura when 'principal' then 'logo' else 'logo_secundario' end);
  return app.fn_identidad();
end $$;

-- ── Almacén «identidad»: subir, solo el titular ─────────────────────────────────────────────────
-- La política gestor_identidad_subir (0390) llama a esta función; no se recrea.
create or replace function app.puede_subir_logo(p_ruta text) returns boolean
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  j public.personal;
begin
  if auth.uid() is null or v_servicio is null then
    return false;
  end if;
  j := app.jefe();
  return coalesce(j.id is not null and j.tipo = 'jefe' and j.servicio_id = v_servicio
                  and (app.ruta_logo_valida(v_servicio, 'principal', p_ruta)
                       or app.ruta_logo_valida(v_servicio, 'secundario', p_ruta)), false);
end $$;

-- ── Tipo de hospital (solo el titular) ──────────────────────────────────────────────────────────
-- La unidad es la del servicio de la sesión (nunca viene del cliente). null quita el tipo.
create or replace function app.fn_elegir_tipo_hospital(p_tipo public.tipo_hospital) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  j public.personal := app.jefe();
  v_unidad uuid;
begin
  if j.id is null or j.tipo <> 'jefe' or j.servicio_id is distinct from v_servicio
     or j.unidad_id is distinct from app.unidad_id() then
    raise exception 'Solo el jefe titular elige el tipo de hospital' using errcode = '42501';
  end if;
  select s.unidad_id into v_unidad from public.servicios s
   where s.id = v_servicio and s.unidad_id = j.unidad_id;
  update public.unidades u
     set tipo_hospital = p_tipo,
         nivel_atencion = coalesce(app.nivel_de_tipo_hospital(p_tipo), 2)
   where u.id = v_unidad and u.tipo_hospital is distinct from p_tipo;
  if found then
    -- El tipo asigna el umbral de espera en urgencias: se retira el ajuste a mano del servicio.
    update public.configuracion_servicio c
       set banderas = c.banderas #- '{censo,espera_cama_alerta_horas}'
     where c.servicio_id = v_servicio
       and c.unidad_id = v_unidad
       and c.banderas #> '{censo,espera_cama_alerta_horas}' is not null;
  end if;
  return app.tipo_hospital_servicio(v_servicio);
end $$;

-- create or replace conserva los grants; se repiten para que el archivo se lea solo.
revoke all on function app.fn_identidad() from public, anon, service_role;
revoke all on function app.fn_configurar_identidad(jsonb) from public, anon, service_role;
revoke all on function app.fn_registrar_logo(text, text) from public, anon, service_role;
revoke all on function app.fn_quitar_logo(text) from public, anon, service_role;
revoke all on function app.puede_subir_logo(text) from public, anon, service_role;
revoke all on function app.fn_elegir_tipo_hospital(public.tipo_hospital) from public, anon;
grant execute on function app.fn_identidad() to authenticated;
grant execute on function app.fn_configurar_identidad(jsonb) to authenticated;
grant execute on function app.fn_registrar_logo(text, text) to authenticated;
grant execute on function app.fn_quitar_logo(text) to authenticated;
grant execute on function app.puede_subir_logo(text) to authenticated;
grant execute on function app.fn_elegir_tipo_hospital(public.tipo_hospital) to authenticated;
