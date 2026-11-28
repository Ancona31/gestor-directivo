-- Endurecimiento de privilegios (hallazgos al probar contra Supabase real) y encadenado de la
-- auditoría sin bloqueos mutuos. Funciona igual en Postgres simple y en Supabase.
--
-- A. Funciones. Postgres concede EXECUTE a PUBLIC en toda función nueva, y Supabase además a
--    anon/authenticated/service_role en public. Con el esquema app expuesto por la API, anon
--    podía ejecutar las funciones invoker de app (p. ej. app.plantillas_mensaje). Aquí:
--    1) se quita TODO privilegio de ejecución en las funciones propias (app, auditoria,
--       privado y las no-extensión de public) a PUBLIC, anon, authenticated, service_role y
--       trabajador_mensajes;
--    2) se concede de nuevo, función por función, lo mínimo a cada rol (lista revisada abajo;
--       999_guardas_globales.sql tiene la misma lista y falla si una función no está en ella).
--    Postgres SÍ revisa EXECUTE para el rol que escribe o lee en: CHECK, columnas generadas,
--    valores por omisión, políticas RLS, vistas security_invoker y llamadas dentro de funciones
--    invoker. NO lo revisa en expresiones de índice ni para la función de un disparador (sí para
--    lo que ese disparador llame si es invoker). Por eso las funciones "puras" que usan los CHECK
--    y columnas generadas van a authenticated y service_role (ambos escriben tablas), y las de
--    contexto RLS solo a authenticated (service_role salta RLS).
-- B. Tablas: service_role (la clave del servidor) pierde DELETE, TRUNCATE, TRIGGER y REFERENCES
--    en public. Ninguna tabla necesita que el servidor borre: lo que "se quita" se anula o se
--    desactiva (MODELO-DE-DATOS §0), y las limpiezas de pruebas usan el rol dueño (postgres).
--    privado y auditoria quedan sin nada para los roles de la API (incluido service_role).
-- C. Privilegios por omisión del rol que corre las migraciones: funciones nuevas sin EXECUTE
--    para PUBLIC (global; en Postgres es la única forma de quitar ese default) ni para
--    anon/authenticated/service_role; tablas y secuencias nuevas de public sin nada para
--    anon/authenticated, y service_role sin borrar. Consecuencia: toda migración futura concede
--    explícitamente lo que cada función o tabla necesita (y la guarda lo obliga).
--    Ojo: el default global aplica también a extensiones que se creen después con este rol.
-- D. Auditoría (0012): el encadenado al confirmar tomaba la cabeza de cada cadena en el orden de
--    inserción; una transacción que escribía en los servicios A y B y otra en B y A se esperaban
--    mutuamente. Ahora la primera invocación diferida de la transacción encadena TODAS sus filas
--    pendientes tomando las cabezas en orden fijo de cadena_id; las demás invocaciones ya no
--    tienen nada que hacer.
-- E. Contexto de navegador e IP (0012), corregido tras probar en Supabase real: todas las
--    llamadas de la app pasan por el servidor de Next, así que las cabeceras genéricas que ve
--    PostgREST (user-agent, x-forwarded-for) son las del servidor ("node", su IP), no las del
--    dispositivo, y tapaban lo que el servidor guardó al canjear. Nuevo orden, campo por campo:
--      1) set_config('app.navegador' / 'app.ip')             → contexto_origen 'servidor'
--      2) cabeceras propias x-dispositivo-navegador / -ip    → 'cabeceras_app'
--         (el servidor de la app las reenvía desde la petición original del dispositivo)
--      3) navegador e IP guardados al canjear el enlace      → 'sesion'
--      4) cabeceras genéricas user-agent / x-forwarded-for   → 'cabeceras' (útiles solo si el
--         navegador habla directo con la API; el jefe sin sesión de dispositivo cae aquí)
--    Las cabeceras 2) y 4) las puede fijar quien llame a la API: sirven para reconstruir, no
--    como prueba; la IP del canje la fijó el servidor.

-- ── D. Encadenado en orden fijo ────────────────────────────────────────────────
-- Las filas sin hash solo pueden ser de la transacción en curso: las de otras transacciones
-- no se ven hasta confirmar, y al confirmar ya van encadenadas.
create index if not exists cambios_pendientes on auditoria.cambios (cadena_id, id) where hash is null;

create or replace function auditoria.encadenar() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  c uuid;
  r auditoria.cambios;
  cabeza auditoria.cadenas;
begin
  if not exists (select from auditoria.cambios where id = new.id and hash is null) then
    return null; -- otra invocación de esta transacción ya la encadenó
  end if;

  -- Cabezas en orden fijo: dos transacciones que tocan las mismas cadenas las piden igual.
  for c in select distinct p.cadena_id from auditoria.cambios p where p.hash is null order by 1 loop
    insert into auditoria.cadenas (cadena_id) values (c) on conflict do nothing;
    perform from auditoria.cadenas where cadena_id = c for update;
  end loop;

  for r in select * from auditoria.cambios p where p.hash is null order by p.cadena_id, p.id loop
    select * into cabeza from auditoria.cadenas where cadena_id = r.cadena_id;
    r.posicion := cabeza.posicion + 1;
    r.hash_previo := cabeza.ultimo_hash;
    r.hash := auditoria.hash_fila(r);
    update auditoria.cambios
       set posicion = r.posicion, hash_previo = r.hash_previo, hash = r.hash
     where id = r.id;
    update auditoria.cadenas
       set posicion = r.posicion, ultimo_hash = r.hash
     where cadena_id = r.cadena_id;
  end loop;
  return null;
end $$;

-- ── E. Contexto de la petición ─────────────────────────────────────────────────
create or replace function auditoria.contexto() returns auditoria.contexto_peticion
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare
  c auditoria.contexto_peticion;
  s public.sesiones_dispositivo := app.sesion();
  cabeceras jsonb;
  nav_config text := nullif(current_setting('app.navegador', true), '');
  ip_config inet := auditoria.ip_segura(current_setting('app.ip', true));
  nav_app text;
  ip_app inet;
  nav_gen text;
  ip_gen inet;
begin
  c.sesion_id := auth.uid();
  if s.id is not null then
    c.ambito := s.ambito::text;
    c.personal_declarado_id := s.personal_declarado_id;
  elsif app.es_jefe() then
    c.ambito := 'jefe';
    c.personal_declarado_id := (app.jefe()).id;
  else
    c.ambito := case current_setting('role', true)
                  when 'service_role' then 'servidor'
                  when 'trabajador_mensajes' then 'worker'
                  else 'sistema' end;
  end if;

  begin
    cabeceras := nullif(current_setting('request.headers', true), '')::jsonb;
  exception when others then
    cabeceras := null;
  end;
  nav_app := nullif(cabeceras ->> 'x-dispositivo-navegador', '');
  ip_app := auditoria.ip_segura(cabeceras ->> 'x-dispositivo-ip');
  nav_gen := nullif(cabeceras ->> 'user-agent', '');
  ip_gen := auditoria.ip_segura(split_part(cabeceras ->> 'x-forwarded-for', ',', 1));

  c.navegador := left(coalesce(nav_config, nav_app, s.navegador, nav_gen), 512);
  c.ip := coalesce(ip_config, ip_app, s.ip, ip_gen);
  c.contexto_origen := case
    when nav_config is not null or ip_config is not null then 'servidor'
    when nav_app is not null or ip_app is not null then 'cabeceras_app'
    when s.navegador is not null or s.ip is not null then 'sesion'
    when nav_gen is not null or ip_gen is not null then 'cabeceras'
    else 'ninguno' end;
  return c;
end $$;

-- ── A. Funciones: quitar todo ──────────────────────────────────────────────────
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as firma
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('app', 'auditoria', 'privado', 'public')
       and not exists (select from pg_depend d
                        where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('revoke all on routine %s from public, anon, authenticated, service_role, trabajador_mensajes',
                   f.firma);
  end loop;
end $$;

-- ── A. Funciones: conceder lo mínimo, una por una ──────────────────────────────
do $$
declare
  g record;
begin
  for g in select * from (values
    -- Puras usadas por CHECK, columnas generadas, valores por omisión y vistas, y por las
    -- funciones invoker de abajo: las necesita quien escribe o lee (app y servidor).
    ('app.fecha_merida(timestamptz)', 'authenticated, service_role'),
    ('app.umbrales_de_fabrica()', 'authenticated, service_role'),
    ('app.umbrales_validos(jsonb)', 'authenticated, service_role'),
    ('app.sin_acentos(text)', 'authenticated, service_role'),
    ('app.expandir_termino(text)', 'authenticated, service_role'),
    ('app.normalizar_busqueda(text)', 'authenticated, service_role'),
    ('app.texto_de_busqueda(text, text[])', 'authenticated, service_role'),
    ('app.normalizar_cie10(text)', 'authenticated, service_role'),
    ('app.prefijos_cie10_validos(text[])', 'authenticated, service_role'),
    ('app.cie10_empieza_con(text, text)', 'authenticated, service_role'),
    ('app.tsquery_prefijos(text)', 'authenticated, service_role'),
    ('app.normalizar_nss(text)', 'authenticated, service_role'),
    ('app.nss_valido(text)', 'authenticated, service_role'),
    ('app.normalizar_curp(text)', 'authenticated, service_role'),
    ('app.digito_verificador_curp(text)', 'authenticated, service_role'),
    ('app.curp_fecha_nacimiento(text)', 'authenticated, service_role'),
    ('app.curp_valida(text)', 'authenticated, service_role'),
    ('app.nombre_busqueda(text)', 'authenticated, service_role'),
    -- Contexto de RLS (las políticas las evalúa authenticated; service_role salta RLS).
    ('app.sesion()', 'authenticated'),
    ('app.jefe()', 'authenticated'),
    ('app.es_jefe()', 'authenticated'),
    ('app.servicio_id()', 'authenticated'),
    ('app.unidad_id()', 'authenticated'),
    ('app.ambito()', 'authenticated'),
    ('app.personal_declarado()', 'authenticated'),
    -- Operaciones de la app con la sesión del dispositivo o del jefe.
    ('app.declarar_personal(uuid)', 'authenticated'),
    ('app.personal_telegram()', 'authenticated'),
    ('app.generar_codigo_telegram_jefe(uuid)', 'authenticated'),
    ('app.registrar_lectura(text, uuid, text)', 'authenticated'),
    ('app.historial_de(text, uuid)', 'authenticated'),
    ('app.cambios_del_servicio(timestamptz, timestamptz, integer)', 'authenticated'),
    ('app.lecturas_del_servicio(timestamptz, timestamptz, integer)', 'authenticated'),
    ('app.buscar_diagnosticos(text, integer)', 'authenticated'),
    ('app.buscar_procedimientos(uuid, text, integer)', 'authenticated'),
    ('app.dias_estancia_esperados(uuid, text)', 'authenticated'),
    ('app.meta_tiempo_para(uuid, text)', 'authenticated'),
    ('app.dias_estancia(public.estancias)', 'authenticated'),
    ('app.dias_estancia(uuid)', 'authenticated'),
    ('app.exigir_captura()', 'authenticated'),
    ('app.fn_ingresar_paciente(uuid, text, public.origen_estancia, text, text, text, public.sexo_paciente, date, integer, text, timestamptz, text, text, text[], text[], boolean, text, text, boolean, text, boolean, text)', 'authenticated'),
    ('app.fn_egresar(uuid, public.tipo_egreso)', 'authenticated'),
    ('app.fn_deshacer_egreso(uuid, text)', 'authenticated'),
    -- Solo el servidor (clave de servicio, src/lib/servidor/privilegiado/).
    ('app.crear_enlace(uuid, public.ambito_acceso)', 'service_role'),
    ('app.canjear_enlace(text, uuid, text, inet)', 'service_role'),
    ('app.revocar_sesion(uuid)', 'service_role'),
    ('app.registrar_intento(text, integer, interval)', 'service_role'),
    ('app.fn_notificar(uuid, text, public.severidad_notificacion, text, text, text, uuid, text, uuid)', 'service_role'),
    ('app.fn_encolar_mensaje(uuid, public.canal_mensaje, public.destinatario_mensaje, uuid, text, jsonb, text, text, uuid, timestamptz)', 'service_role'),
    ('app.generar_codigo_vinculo_telegram(uuid)', 'service_role'),
    ('app.sembrar_catalogos_servicio(uuid)', 'service_role'),
    ('auditoria.verificar_cadena(uuid, timestamptz, timestamptz)', 'service_role'),
    -- Solo el worker de mensajería.
    ('app.tomar_mensajes(integer)', 'trabajador_mensajes'),
    ('app.marcar_enviado(uuid, uuid)', 'trabajador_mensajes'),
    ('app.marcar_fallido(uuid, text, uuid, boolean)', 'trabajador_mensajes'),
    ('app.vincular_telegram_personal(bigint, text)', 'trabajador_mensajes'),
    ('app.registrar_entrante_telegram(bigint, text, text)', 'trabajador_mensajes')
    -- Sin nadie (las llaman funciones security definer, disparadores o solo el dueño):
    -- app.fecha_bitacora, app.plantillas_mensaje, app.renderizar_mensaje,
    -- app.valor_variable_valido, app.mensajes_max_intentos, app.espera_reintento,
    -- auditoria.contexto, auditoria.hash_fila, auditoria.quitar, auditoria.uuid_seguro,
    -- auditoria.ip_segura, auditoria.columnas_reservadas, auditoria.activar y todas las
    -- funciones de disparador.
  ) as v (firma, roles)
  loop
    execute format('grant execute on function %s to %s', g.firma, g.roles);
  end loop;
end $$;

-- ── B. Tablas ──────────────────────────────────────────────────────────────────
revoke delete, truncate, trigger, references on all tables in schema public from service_role;
revoke all on all tables in schema privado, auditoria from public, anon, authenticated, service_role, trabajador_mensajes;
revoke all on all sequences in schema privado, auditoria from public, anon, authenticated, service_role, trabajador_mensajes;
-- Las columnas identity no piden privilegios sobre su secuencia; la app no usa nextval.
revoke all on all sequences in schema public from public, anon, authenticated;

-- ── C. Privilegios por omisión ─────────────────────────────────────────────────
alter default privileges revoke execute on functions from public;
alter default privileges in schema public, app, auditoria, privado
  revoke execute on functions from anon, authenticated, service_role;
alter default privileges in schema public
  revoke all on tables from anon, authenticated;
alter default privileges in schema public
  revoke delete, truncate, trigger, references on tables from service_role;
alter default privileges in schema public
  revoke all on sequences from anon, authenticated;
