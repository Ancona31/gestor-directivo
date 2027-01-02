-- Guardas globales del esquema: recorren el catálogo de Postgres y fallan con un mensaje que
-- nombra las tablas o funciones culpables. Corren al final de las pruebas .sql.
-- Si agregas una tabla en public y esto falla, te faltan sus políticas o te sobra un grant.
begin;

-- 1. Toda tabla de public tiene RLS activo y forzado
do $$
declare culpables text;
begin
  select string_agg(c.relname, ', ' order by c.relname) into culpables
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'p')
     and not (c.relrowsecurity and c.relforcerowsecurity);
  assert culpables is null, 'Tablas de public sin RLS activo y forzado: ' || culpables;
end $$;

-- 2. Toda tabla de public tiene al menos una política (sin política = nadie entra: un olvido)
do $$
declare culpables text;
begin
  select string_agg(c.relname, ', ' order by c.relname) into culpables
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'p')
     and not exists (select from pg_policy p where p.polrelid = c.oid);
  assert culpables is null, 'Tablas de public sin políticas: ' || culpables;
end $$;

-- 3. Toda vista de public respeta la RLS de quien consulta (security_invoker)
do $$
declare culpables text;
begin
  select string_agg(c.relname, ', ' order by c.relname) into culpables
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('v', 'm')
     and not coalesce('security_invoker=true' = any (c.reloptions)
                      or 'security_invoker=on' = any (c.reloptions), false);
  assert culpables is null, 'Vistas de public sin security_invoker: ' || culpables;
end $$;

-- 4. Privilegios sobre tablas y vistas (a nivel tabla o columna)
do $$
declare culpables text;
begin
  -- anon: nada en public, privado ni auditoria
  select string_agg(n.nspname || '.' || c.relname, ', ' order by 1) into culpables
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname in ('public', 'privado', 'auditoria') and c.relkind in ('r', 'p', 'v', 'm')
     and (has_any_column_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, REFERENCES')
          or has_table_privilege('anon', c.oid, 'DELETE, TRUNCATE, TRIGGER'));
  assert culpables is null, 'anon tiene privilegios en: ' || culpables;

  -- authenticated: nunca delete ni truncate en public
  select string_agg(c.relname, ', ' order by 1) into culpables
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm')
     and has_table_privilege('authenticated', c.oid, 'DELETE, TRUNCATE');
  assert culpables is null, 'authenticated puede borrar en: ' || culpables;

  -- authenticated: nada en privado ni auditoria (auditoría llegará por función o política propia)
  select string_agg(n.nspname || '.' || c.relname, ', ' order by 1) into culpables
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname in ('privado', 'auditoria') and c.relkind in ('r', 'p', 'v', 'm')
     and (has_any_column_privilege('authenticated', c.oid, 'SELECT, INSERT, UPDATE, REFERENCES')
          or has_table_privilege('authenticated', c.oid, 'DELETE, TRUNCATE, TRIGGER'));
  assert culpables is null, 'authenticated tiene privilegios en: ' || culpables;

  -- trabajador_mensajes: ninguna tabla directa; solo sus funciones
  if exists (select from pg_roles where rolname = 'trabajador_mensajes') then
    select string_agg(n.nspname || '.' || c.relname, ', ' order by 1) into culpables
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname in ('public', 'privado', 'auditoria') and c.relkind in ('r', 'p', 'v', 'm')
       and (has_any_column_privilege('trabajador_mensajes', c.oid, 'SELECT, INSERT, UPDATE, REFERENCES')
            or has_table_privilege('trabajador_mensajes', c.oid, 'DELETE, TRUNCATE, TRIGGER'));
    assert culpables is null, 'trabajador_mensajes tiene privilegios en: ' || culpables;
  end if;
end $$;

-- 5. Columnas que nunca lee el rol de la app
do $$
declare culpables text;
begin
  select string_agg(t || '.' || col, ', ') into culpables
    from (values ('personal', 'telegram_usuario'), ('personal', 'auth_user_id'),
                 ('mensajes_salientes', 'correo_destino'), ('mensajes_salientes', 'variables'),
                 ('telegram_vinculos', 'chat_id'), ('telegram_entrantes', 'chat_id')) v (t, col)
   where to_regclass('public.' || t) is not null
     and has_column_privilege('authenticated', ('public.' || t)::regclass, col, 'SELECT');
  assert culpables is null, 'authenticated lee columnas reservadas: ' || culpables;
end $$;

-- 6. Funciones security definer de app y public con search_path fijo
do $$
declare culpables text;
begin
  select string_agg(n.nspname || '.' || p.proname, ', ' order by 1) into culpables
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('app', 'public') and p.prosecdef
     and not exists (select from unnest(p.proconfig) c where c like 'search_path=%');
  assert culpables is null, 'Funciones security definer sin search_path fijo: ' || culpables;
end $$;

-- 7. Ninguna función security definer de app ejecutable por anon
--    (las de disparador no cuentan: Postgres no deja invocarlas directamente)
do $$
declare culpables text;
begin
  select string_agg(p.oid::regprocedure::text, ', ' order by 1) into culpables
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'app' and p.prosecdef and p.prorettype <> 'trigger'::regtype
     and has_function_privilege('anon', p.oid, 'EXECUTE');
  assert culpables is null, 'anon ejecuta funciones security definer: ' || culpables;
end $$;

-- 8. Toda tabla de public está auditada (disparador auditoria.registrar habilitado) o exenta
--    con motivo. Si agregas una tabla de negocio: call auditoria.activar('public.<tabla>').
do $$
declare culpables text;
begin
  create temp table exentas_auditoria (tabla text primary key, motivo text not null) on commit drop;
  insert into exentas_auditoria values
    ('configuracion_historial', 'ya es el historial inmutable de la configuración'),
    ('cat_diagnosticos', 'catálogo global CIE-10; solo cambia por migración'),
    ('cat_cie9', 'catálogo global CIE-9 de procedimientos; solo cambia por migración'),
    ('mensajes_salientes', 'outbox técnico que mueve el worker; su contenido es reservado'),
    ('telegram_entrantes', 'ya es un registro de solo inserción de lo que llega al bot'),
    ('estancia_estados', 'historial que escribe solo el disparador desde estancias; la auditoría de estancias ya registra cada cambio de estado con su autoría'),
    ('estancia_egresos_deshechos', 'evidencia inmutable de solo inserción escrita por app.fn_deshacer_egreso; el deshacer también queda en la auditoría de estancias'),
    ('pendientes_vistos', 'registro de solo inserción de quién abrió qué pendiente (novedad por persona); no es dato clínico ni se edita'),
    ('eventos_acceso', 'registro de solo inserción de los eventos del acceso (desbloqueos, PIN, passkeys); ya es la bitácora de lo que registra'),
    ('fotos_ocupacion', 'cálculo derivado que escriben solo la tarea programada y la reconstrucción (0244); no es captura de nadie y se rehace cada hora el día en curso'),
    ('censos_diarios', 'copia inmutable de solo inserción que escribe solo la tarea programada (0680); no es captura de nadie, no cambia ni se borra'),
    ('programaciones_guardadas', 'copia inmutable de solo inserción que escribe solo la tarea programada (1470); no es captura de nadie, no cambia ni se borra'),
    ('colegiadas_guardadas', 'copia inmutable de solo inserción que escribe solo la tarea programada (1470); no es captura de nadie, no cambia ni se borra'),
    ('exportaciones_censos', 'registro inmutable de solo inserción de cada exportación del historial de censos (0691); ya es la bitácora de lo que registra'),
    ('depuraciones_censos', 'registro permanente e inmutable de solo inserción de cada depuración del historial de censos (0691); ya es la bitácora de lo que registra'),
    ('rol_tratante', 'puntero técnico del rol que mueve app.asignar_medico_rol; cada asignación queda en la auditoría de estancias (medico_tratante_id)'),
    ('valoracion_pelotas', 'tramos derivados (quién tiene la pelota y desde cuándo) que escribe solo app.hilo_anotar_pelota; no son captura de nadie y se deducen de pendientes, solicitudes y respuestas, ya auditadas'),
    ('pendientera_presencias', 'latido del modo pendientes (quién trabaja ahora y desde qué aparato) que refresca solo el sondeo cada 30 s; no es captura de nadie'),
    ('claves_material_nacional', 'catálogo nacional de claves de material (IMSS), global; solo cambia por migración (1266), como cat_diagnosticos'),
    ('material_cambios_proveedor', 'bitácora de solo inserción de cada cambio de proveedor de unas claves (1281); la escribe solo el disparador diferido desde las tablas de contrato, que ya están auditadas');

  select string_agg(c.relname, ', ' order by c.relname) into culpables
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'p')
     and not exists (select from exentas_auditoria e where e.tabla = c.relname)
     and not exists (select from pg_trigger t
                      where t.tgrelid = c.oid and t.tgfoid = 'auditoria.registrar'::regproc
                        and t.tgenabled = 'O');
  assert culpables is null, 'Tablas de public sin auditoría (ni exentas con motivo): ' || culpables;

  select string_agg(e.tabla, ', ') into culpables
    from exentas_auditoria e where to_regclass('public.' || e.tabla) is null;
  assert culpables is null, 'Exentas de auditoría que ya no existen: ' || culpables;
end $$;

-- 9. La bitácora no se escribe ni se lee directo por ningún rol de la app (ni service_role)
do $$
declare culpables text;
begin
  select string_agg(r.rolname || ' en ' || c.relname, ', ') into culpables
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    cross join (values ('anon'), ('authenticated'), ('service_role'), ('trabajador_mensajes')) r (rolname)
   where n.nspname = 'auditoria' and c.relkind = 'r'
     and exists (select from pg_roles where pg_roles.rolname = r.rolname)
     and (has_any_column_privilege(r.rolname, c.oid, 'SELECT, INSERT, UPDATE, REFERENCES')
          or has_table_privilege(r.rolname, c.oid, 'DELETE, TRUNCATE, TRIGGER'));
  assert culpables is null, 'Privilegios directos sobre auditoria: ' || culpables;
end $$;

-- 10. Ninguna función propia (app, auditoria, privado, public no-extensión) ejecutable por anon
--     ni por PUBLIC. Ojo: proacl nulo = privilegios por omisión = EXECUTE para PUBLIC.
do $$
declare culpables text;
begin
  select string_agg(p.oid::regprocedure::text, ', ' order by 1) into culpables
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('app', 'auditoria', 'privado', 'public')
     and not exists (select from pg_depend d
                      where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
     and (p.proacl is null
          or exists (select from aclexplode(p.proacl) a where a.grantee = 0)
          or (has_function_privilege('anon', p.oid, 'EXECUTE')
              -- Única excepción (0091): app.salud(), security invoker, sin tablas, devuelve true.
              and p.oid <> 'app.salud()'::regprocedure));
  assert culpables is null, 'Funciones ejecutables por anon o PUBLIC: ' || culpables;
  assert not (select prosecdef from pg_proc where oid = 'app.salud()'::regprocedure)
     and (select prorettype = 'boolean'::regtype from pg_proc where oid = 'app.salud()'::regprocedure),
    'app.salud() debe seguir siendo security invoker y devolver solo boolean';
end $$;

-- 11. service_role (clave del servidor) no borra en public
do $$
declare culpables text;
begin
  select string_agg(c.relname, ', ' order by 1) into culpables
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm')
     and has_table_privilege('service_role', c.oid, 'DELETE, TRUNCATE');
  assert culpables is null, 'service_role puede borrar en: ' || culpables;
end $$;

-- 12. Lista blanca de quién ejecuta cada función propia. Agregar una función obliga a decidirlo
--     aquí (y a concederlo en su migración). Las de disparador no llevan grant a nadie.
--     Misma lista que 0015_endurecer_privilegios.sql.
do $$
declare culpables text;
begin
  create temp table lista_blanca (firma text primary key, roles text[] not null) on commit drop;
  insert into lista_blanca values
    ('app.fecha_merida(timestamptz)', '{authenticated,service_role}'),
    ('app.umbrales_de_fabrica()', '{authenticated,service_role}'),
    ('app.umbrales_validos(jsonb)', '{authenticated,service_role}'),
    ('app.sin_acentos(text)', '{authenticated,service_role}'),
    ('app.expandir_termino(text)', '{authenticated,service_role}'),
    ('app.normalizar_busqueda(text)', '{authenticated,service_role}'),
    ('app.texto_de_busqueda(text, text[])', '{authenticated,service_role}'),
    ('app.normalizar_cie10(text)', '{authenticated,service_role}'),
    ('app.prefijos_cie10_validos(text[])', '{authenticated,service_role}'),
    ('app.cie10_empieza_con(text, text)', '{authenticated,service_role}'),
    ('app.tsquery_prefijos(text)', '{authenticated,service_role}'),
    ('app.normalizar_nss(text)', '{authenticated,service_role}'),
    ('app.nss_valido(text)', '{authenticated,service_role}'),
    ('app.normalizar_curp(text)', '{authenticated,service_role}'),
    ('app.digito_verificador_curp(text)', '{authenticated,service_role}'),
    ('app.curp_fecha_nacimiento(text)', '{authenticated,service_role}'),
    ('app.curp_valida(text)', '{authenticated,service_role}'),
    ('app.nombre_busqueda(text)', '{authenticated,service_role}'),
    ('app.sesion()', '{authenticated}'),
    ('app.jefe()', '{authenticated}'),
    -- 1352–1356: la zona válida, y la sesión y el jefe con la zona de su unidad.
    ('app.es_zona_de_mexico(text)', '{}'),
    ('app.unidad_zona_valida()', '{}'),
    ('app.incapacidad_cierre_en_orden()', '{}'),
    ('app.sesion_con_zona()', '{authenticated}'),
    ('app.jefe_con_zona()', '{authenticated}'),
    ('app.es_jefe()', '{authenticated}'),
    ('app.servicio_id()', '{authenticated}'),
    ('app.unidad_id()', '{authenticated}'),
    ('app.ambito()', '{authenticated}'),
    ('app.personal_declarado()', '{authenticated}'),
    ('app.declarar_personal(uuid)', '{authenticated}'),
    ('app.personal_telegram()', '{authenticated}'),
    ('app.generar_codigo_telegram_jefe(uuid)', '{authenticated}'),
    ('app.registrar_lectura(text, uuid, text)', '{authenticated}'),
    ('app.historial_de(text, uuid)', '{authenticated}'),
    ('app.cambios_del_servicio(timestamptz, timestamptz, integer)', '{authenticated}'),
    ('app.lecturas_del_servicio(timestamptz, timestamptz, integer)', '{authenticated}'),
    ('app.buscar_diagnosticos(text, integer)', '{authenticated}'),
    ('app.buscar_procedimientos(uuid, text, integer)', '{authenticated}'),
    ('app.normalizar_cie9(text)', '{authenticated,service_role}'),
    ('app.buscar_cie9(text, integer)', '{authenticated}'),
    ('app.dias_estancia_esperados(uuid, text)', '{authenticated}'),
    ('app.meta_tiempo_para(uuid, text)', '{authenticated}'),
    ('app.dias_estancia(public.estancias)', '{authenticated}'),
    ('app.dias_estancia(uuid)', '{authenticated}'),
    ('app.exigir_captura()', '{authenticated}'),
    ('app.fn_ingresar_paciente(uuid, text, public.via_ingreso, text, text, text, text, text, text, text, public.sexo_paciente, date, integer, timestamptz, text[], text, text[], boolean, boolean, text, text, text, text[], boolean, text, boolean, timestamptz, text, uuid, boolean, public.lado_diagnostico, boolean, uuid, uuid, boolean, text, text, text[], boolean, boolean)', '{authenticated}'),
    ('app.fn_reasignar_medico_tratante(uuid, uuid)', '{authenticated}'),
    ('app.digito_verificador_nss(text)', '{authenticated,service_role}'),
    ('app.nss_canonico(text)', '{authenticated,service_role}'),
    ('app.nss_completo(text)', '{authenticated,service_role}'),
    ('app.normalizar_agregado(text)', '{authenticated,service_role}'),
    ('app.agregado_valido(text)', '{authenticated,service_role}'),
    ('app.agregado_sexo(text)', '{authenticated,service_role}'),
    ('app.agregado_anio(text)', '{authenticated,service_role}'),
    ('app.avanzar_prealtas()', '{service_role}'),
    ('app.avanzar_prealtas_del_servicio(uuid)', '{}'),
    ('app.ocupacion_servicio(uuid)', '{authenticated,service_role}'),
    ('app.personal_ausente(uuid, date)', '{}'),
    ('app.asignar_medico_rol(uuid, uuid, date)', '{}'),
    ('app.medico_tratante_valido(uuid, uuid)', '{}'),
    -- Censo (0040–0043)
    ('app.censo_valores_de_fabrica()', '{authenticated,service_role}'),
    ('app.config_censo(uuid)', '{authenticated,service_role}'),
    ('app.rango_bandera_censo(text)', '{authenticated,service_role}'),  -- 0254: la usa config_censo (invoker)
    ('app.quirofano_valido(jsonb)', '{authenticated,service_role}'),    -- 0254: restricción de configuracion_servicio
    ('app.censo_labs_vigentes(uuid)', '{authenticated,service_role}'),
    ('app.censo_valoracion_vigente(uuid, public.tipo_valoracion)', '{authenticated,service_role}'),
    ('app.semaforo_prequirurgico(public.estancias)', '{authenticated,service_role}'),
    ('app.estado_derivado(public.estancias)', '{authenticated}'),
    ('app.personal_actual()', '{}'),
    ('app.recalcular_estado(uuid)', '{}'),
    ('app.asegurar_pendientes_regla(public.estancias, boolean)', '{}'),
    ('app.censo_tomar_estancia(uuid, integer)', '{}'),
    ('app.censo_cerrar_pendientes(uuid, public.tipo_pendiente[], public.estado_pendiente, text)', '{}'),
    ('app.censo_actualizar_hb(uuid)', '{}'),
    ('app.fn_completar_ingreso(uuid, numeric, numeric, integer, numeric, numeric, timestamptz, text[], text[], boolean, text[])', '{authenticated}'),
    ('app.fn_asignar_tratante_rol(uuid)', '{authenticated}'),
    ('app.fn_cambiar_estado(uuid, public.estado_estancia, text, integer, jsonb, text)', '{authenticated}'),
    ('app.fn_marcar_grave(uuid, boolean, text, integer, jsonb)', '{authenticated}'),
    ('app.fn_marcar_impedimentos(uuid, text[])', '{authenticated}'),
    ('app.fn_capturar_laboratorios(uuid, numeric, numeric, integer, numeric, numeric, timestamptz, public.contexto_laboratorio, uuid, uuid)', '{authenticated}'),
    ('app.fn_anular_laboratorio(uuid, text)', '{authenticated}'),
    ('app.fn_capturar_valoracion(uuid, public.tipo_valoracion, public.resultado_valoracion, date, text, text, uuid, uuid, jsonb)', '{authenticated}'),
    ('app.fn_anular_valoracion(uuid, text)', '{authenticated}'),
    -- Recomendaciones escritas (0450).
    ('app.fn_deshacer_valoracion(uuid)', '{authenticated}'),
    ('app.fn_corregir_recomendaciones(uuid, text, uuid)', '{authenticated}'),
    -- 0463–0464: la valoración que no se suelta.
    ('app.fn_valoracion_no_apta(uuid, text, text, text, jsonb, uuid, jsonb)', '{authenticated}'),
    ('app.fn_contestar_interconsulta(uuid, text, text, jsonb, uuid)', '{authenticated}'),
    ('app.fn_agregar_pedido(uuid, jsonb, jsonb)', '{authenticated}'),
    ('app.fn_deshacer_vuelta(uuid)', '{authenticated}'),
    ('app.hilos_de_valoracion(uuid[])', '{authenticated}'),
    ('app.tipos_por_texto()', '{authenticated,service_role}'),
    -- Internas del hilo (0462–0464): solo las llaman las funciones de arriba.
    ('app.hilo_dueno(uuid, public.tipo_valoracion)', '{}'),
    ('app.hilo_quien(public.pendientes)', '{}'),
    ('app.hilo_descendientes(uuid)', '{}'),
    -- Las listas dicen lo mismo que la tarjeta (1303): internas.
    ('app.hilos_nodos(uuid[])', '{}'),
    ('app.con_su_avance(jsonb)', '{}'),
    ('app.solicitud_vigente(uuid)', '{}'),
    ('app.hilo_fase(public.pendientes)', '{}'),
    ('app.hilo_pelota(public.pendientes, integer)', '{}'),
    ('app.hilo_anotar_pelota(uuid)', '{}'),
    ('app.hilo_crear_pedidos(public.estancias, public.pendientes, uuid, uuid, text, jsonb)', '{}'),
    ('app.hilo_respuesta(public.valoracion_vueltas, jsonb)', '{}'),
    ('app.hilo_contestar_solicitud(uuid)', '{}'),
    ('app.hilo_ultima(uuid)', '{}'),
    -- 0467–0469: cierre del flujo de valoraciones.
    ('app.fn_decidir_no_candidato(uuid, text, text, text, uuid, uuid)', '{authenticated}'),
    ('app.fn_decidir_no_se_pudo(uuid, text, uuid, uuid)', '{authenticated}'),
    ('app.fn_deshacer_decision(uuid)', '{authenticated}'),
    ('app.fn_pedir_revaloracion(uuid, public.tipo_valoracion, text, uuid)', '{authenticated}'),
    ('app.fn_deshacer_pedir_revaloracion(uuid)', '{authenticated}'),
    ('app.fn_ya_en_condiciones(uuid, text, uuid, text, text, jsonb)', '{authenticated}'),
    ('app.fn_deshacer_en_condiciones(uuid)', '{authenticated}'),
    ('app.fn_todavia_no_en_condiciones(uuid, jsonb)', '{authenticated}'),
    -- Invocadora: la RLS de quien lee decide (como censo_valoracion_vigente).
    ('app.urgencia_de(uuid)', '{authenticated,service_role}'),
    ('app.hilo_linaje(uuid)', '{}'),
    ('app.hilo_vuelta_madre(public.pendientes)', '{}'),
    ('app.hilo_decision_de(uuid)', '{}'),
    ('app.hilo_no_se_pudo(public.pendientes)', '{}'),
    ('app.hilo_decision_json(public.pendientes)', '{}'),
    ('app.hilo_decision_respuesta(public.valoracion_decisiones, jsonb)', '{}'),
    -- 0510: «Iniciar protocolo quirúrgico».
    ('app.fn_protocolo_propuesto(uuid)', '{authenticated}'),
    ('app.fn_iniciar_protocolo(uuid, text[], text, uuid, boolean, jsonb)', '{authenticated}'),
    ('app.fn_deshacer_inicio_protocolo(uuid)', '{authenticated}'),
    ('app.protocolo_tipos_regla(public.estancias, boolean)', '{}'),
    ('app.protocolo_renglones()', '{}'),
    ('app.protocolo_propuesto_de(public.estancias)', '{}'),
    -- 0598: la VPA para todo paciente con protocolo (la regla y el arreglo de datos existentes).
    ('app.valoraciones_del_protocolo(numeric, text[], jsonb)', '{}'),
    ('app.vpa_faltante_del_protocolo(uuid)', '{}'),
    -- 0530: «Dar de alta» al paciente al corriente.
    ('app.alta_bloqueos(public.estancias)', '{}'),
    ('app.al_corriente(public.estancias)', '{}'),
    ('app.inicio_dia_alta(date, text)', '{}'),
    ('app.alta_fecha_pedida(date, integer, date)', '{}'),
    ('app.alta_aplicar_fecha(public.estancias, date, date, text)', '{}'),
    ('app.alta_iniciada_json(public.altas_iniciadas, public.estancias, date)', '{}'),
    ('app.alta_tomar(uuid)', '{}'),
    ('app.fn_dar_de_alta(uuid, integer, date, uuid)', '{authenticated}'),
    ('app.fn_cambiar_fecha_alta(uuid, integer, date)', '{authenticated}'),
    ('app.fn_cancelar_alta(uuid)', '{authenticated}'),
    ('app.altas_iniciadas_vigentes()', '{authenticated}'),
    -- 1126: alta demorada guardada, con quién y cuándo.
    ('app.es_sin_ambulancia(text)', '{}'),
    ('app.demoras_de_alta()', '{authenticated}'),
    -- 0550: «Diferir alta».
    ('app.estados_de_alta()', '{}'),
    ('app.fn_diferir_alta(uuid, boolean, text, uuid, uuid)', '{authenticated}'),
    ('app.fn_deshacer_diferir_alta(uuid)', '{authenticated}'),
    -- 0551: donadores con la solicitud de hemoderivados.
    ('app.hoja_transfusion_vigente(uuid, uuid)', '{}'),
    ('app.donadores_con_hoja(public.pendiente_solicitudes, uuid)', '{}'),
    ('app.hilo_tomar_madre(uuid, uuid)', '{}'),
    ('app.no_apto_vigente(public.estancias)', '{}'),
    ('app.fn_crear_pendiente(uuid, public.tipo_pendiente, text, jsonb, uuid)', '{authenticated}'),
    ('app.fn_resolver_pendiente(uuid, text)', '{authenticated}'),
    ('app.fn_cancelar_pendiente(uuid, text)', '{authenticated}'),
    ('app.fn_envio_tercer_nivel(uuid, boolean, timestamptz, text, text)', '{authenticated}'),
    ('app.fn_a_cargo_otro_servicio(uuid, text, text, jsonb)', '{authenticated}'),
    ('app.fn_actualizacion_diaria(uuid, public.valor_actualizacion, text, uuid, text, text, text, jsonb)', '{authenticated}'),
    -- «Sigue igual» de un toque, «Deshacer» de la actualización y su medición (0340)
    ('app.fn_anular_actualizacion(uuid)', '{authenticated}'),
    ('app.uso_actualizaciones(date, date)', '{authenticated}'),
    -- Censo, decisiones del 29-nov (0044–0048)
    ('app.cie10_en_lista(text, jsonb)', '{authenticated,service_role}'),
    ('app.motivos_en_evolucion()', '{authenticated,service_role}'),
    ('app.protocolo_sugerido(public.via_ingreso)', '{authenticated,service_role}'),
    ('app.cirugia_hb_control(public.cirugias)', '{authenticated,service_role}'),
    ('app.grupo_pendiente(public.tipo_pendiente)', '{authenticated,service_role}'),
    ('app.guardia_desde()', '{authenticated,service_role}'),
    ('app.censo_fila(public.estancias)', '{authenticated}'),
    ('app.hoy_en_el_piso()', '{authenticated}'),
    ('app.entrega_de_guardia()', '{authenticated}'),
    ('app.fn_requiere_protocolo(uuid, boolean)', '{authenticated}'),
    ('app.fn_decidir_pendiente(uuid, public.decision_pendiente, text, jsonb)', '{authenticated}'),
    ('app.fn_requiere_material(uuid, boolean, jsonb, uuid)', '{authenticated}'),
    -- Preguntas del ingreso contestadas al cerrarlas (0310, defecto D1 de la mesa de Piso)
    ('app.fn_contestar_antecedente(uuid, text, text[], jsonb, uuid, text[], boolean)', '{authenticated}'),
    -- 1345: sumar sin pisar a otra persona, y deshacer solo lo propio.
    ('app.fn_deshacer_antecedente(uuid, text, uuid, uuid)', '{authenticated}'),
    ('app.antecedente_ultimo_cambio(public.estancias, text, bigint)', '{}'),
    ('app.antecedente_en_bitacora(text, jsonb)', '{}'),
    ('app.antecedente_abierto(public.estancias, text)', '{}'),
    ('app.antecedente_preguntar(public.estancias, text)', '{}'),
    ('app.antecedente_tocado(public.estancias, text, bigint, text[], text[])', '{}'),
    ('app.lista_regresar(text[], text[], text[])', '{}'),
    ('app.antecedentes_sin_contestar()', '{authenticated}'),
    ('app.antecedente_sin_contestar(public.estancias, text)', '{}'),
    ('app.antecedente_anotado(public.estancias, text)', '{}'),
    ('app.antecedente_escribir(public.estancias, text, text[], boolean)', '{}'),
    ('app.antecedente_tomar(uuid, text)', '{}'),
    ('app.antecedente_respuesta(text[])', '{}'),
    ('app.antecedente_paciente(public.estancias)', '{}'),
    ('app.antecedente_servicio(public.estancias, text)', '{}'),
    ('app.antecedente_en_palabras(public.estancias, text)', '{}'),
    ('app.nota_vigente(uuid, text, text, text)', '{authenticated}'),
    ('app.antecedente_nacido_tocado(public.pendientes)', '{}'),
    ('app.antecedente_notas_sin_respuesta(uuid)', '{}'),
    ('app.antecedente_volver_a_pedir(uuid)', '{}'),
    ('app.fn_egresar_censo(uuid, public.tipo_egreso, public.medio_egreso, text, text, jsonb, text, timestamptz, text, uuid, jsonb, jsonb)', '{authenticated}'),
    ('app.cirugias_para_egreso(uuid)', '{authenticated}'),
    ('app.egreso_revisar_vistas(jsonb, jsonb)', '{}'),
    ('app.egreso_vistas(jsonb)', '{}'),
    ('app.egreso_previsto(uuid)', '{}'),
    ('app.egreso_guardar_motivo(public.estancias, text, text, text)', '{}'),
    ('app.egreso_motivo_cirugia(public.estancias, public.tipo_egreso, jsonb)', '{}'),
    ('app.fn_preparar_cirugia(uuid, date)', '{authenticated}'),
    ('app.fn_marcar_preparacion(uuid, public.tarea_preparacion, boolean)', '{authenticated}'),
    ('app.fn_salida_operado(uuid, public.salida_operado, text, uuid, jsonb, text, uuid)', '{authenticated}'),
    ('app.fn_cambiar_cama(uuid, text, boolean, integer, boolean, jsonb, uuid)', '{authenticated}'),
    ('app.censo_del_dia(uuid[])', '{authenticated}'),
    -- Embudo de ingreso (0071)
    ('app.lado_de_texto(text)', '{authenticated,service_role}'),
    ('app.datos_para_ingreso()', '{authenticated}'),
    ('app.buscar_diagnosticos_ingreso(text, integer)', '{authenticated}'),
    -- Buscador de diagnósticos por raíces (1005): «Frecuentes» para Corregir diagnóstico; internas.
    ('app.diagnosticos_frecuentes_ingreso()', '{authenticated}'),
    ('app.raiz_busqueda(text)', '{}'),
    ('app.tsquery_diagnosticos(text, boolean)', '{}'),
    ('app.texto_raices(text)', '{}'),
    ('app.uso_diagnosticos_servicio(uuid)', '{}'),
    ('app.lista_diagnosticos_frecuentes(uuid)', '{}'),
    ('app.buscar_diagnosticos_orden(text, integer, uuid)', '{}'),
    ('app.paciente_por_nss(text, text)', '{authenticated}'),
    ('app.fn_actualizar_agregado(uuid, text, text, text)', '{authenticated}'),
    -- Pantallas del censo (0070)
    ('app.fn_deshacer_pendiente(uuid, uuid)', '{authenticated}'),
    -- 1386: «Deshacer» de lo propio en Pendientes, y las fotos de cada uno.
    ('app.pendiente_siguiente(public.pendientes)', '{}'),
    ('app.fn_deshacer_asignacion(uuid, uuid, uuid)', '{authenticated}'),
    ('app.fn_deshacer_foto(uuid)', '{authenticated}'),
    ('app.fn_deshacer_bateria(uuid)', '{authenticated}'),
    ('app.fn_deshacer_hecho(uuid, uuid)', '{authenticated}'),
    -- 1406 · Completar con foto y su «Deshacer», juntos.
    ('app.fn_cerrar_con_fotos(uuid, uuid[], text, uuid)', '{authenticated}'),
    ('app.fn_deshacer_con_fotos(uuid, uuid)', '{authenticated}'),
    -- 1527 · «No se imprimió»: regresa una solicitud, por su id.
    ('app.fn_no_se_imprimio(uuid, uuid)', '{authenticated}'),
    -- En qué van unas hojas con folio: solo las del servicio de la sesión.
    ('app.fn_estado_de_hojas(uuid[])', '{authenticated}'),
    ('app.quien_cambio_tras_pedir(public.pendientes, timestamp with time zone)', '{}'),
    ('app.solicitud_json(uuid)', '{}'),
    ('app.hoja_reemplazada_por(uuid, uuid)', '{}'),
    ('app.exigir_hoja_que_vale(uuid, uuid)', '{}'),
    ('app.pendiente_deshecho(public.pendientes)', '{authenticated}'),
    ('app.pendiente_se_deshizo(public.pendientes)', '{authenticated}'),
    ('app.pendiente_se_deshizo_json(public.pendientes)', '{}'),
    ('app.pendiente_con_lo_deshecho(public.pendientes)', '{authenticated}'),
    ('app.pendientes_deshechos(uuid)', '{authenticated}'),
    ('app.instantes_deshechos(uuid, uuid)', '{authenticated}'),
    ('app.pendiente_vuelve_lo_que_cerro(uuid, uuid, uuid)', '{}'),
    ('app.rechazar_si_otra_persona_anoto(public.pendientes)', '{}'),
    ('app.rechazar_por_cambio(jsonb, text)', '{}'),
    ('app.quien_lo_anulo(text, uuid)', '{}'),
    ('app.quien_le_puso_algo(public.pendientes)', '{}'),
    ('app.rechazar_si_cambio(public.pendientes)', '{}'),
    ('app.rechazar_si_lo_rehicieron(public.pendientes)', '{}'),
    ('app.pendiente_reabrir(uuid, uuid, jsonb)', '{}'),
    ('app.pendiente_de_ahora(uuid, uuid)', '{}'),
    ('app.tomas_vuelven(uuid[], uuid, uuid, timestamptz)', '{}'),
    ('app.permisos_vuelven(uuid, uuid, timestamptz)', '{}'),
    ('app.pendiente_deshacer_su_origen(public.pendientes)', '{}'),
    ('app.pendiente_deshacer(uuid, uuid, uuid, boolean)', '{}'),
    ('app.pendiente_pasar_quien_lo_tiene(uuid, uuid, uuid)', '{}'),
    ('app.pendiente_usa_captura(public.pendientes, timestamptz, text[])', '{}'),
    ('app.labs_prequirurgicos_completos(uuid)', '{}'),
    ('app.rechazar_captura_usada(public.pendientes)', '{}'),
    ('app.fotos_del_pendiente(uuid)', '{authenticated}'),
    -- Jefatura (0030–0031)
    ('app.fn_ordenar_rol(uuid[], jsonb, uuid)', '{authenticated}'),
    ('app.orden_comun(uuid[], uuid[], boolean)', '{}'),
    ('app.orden_con_su_lugar(uuid[], uuid, uuid[])', '{}'),
    ('app.orden_con_las_de_fuera(uuid, uuid[])', '{}'),
    ('app.mezclar_orden(uuid[], uuid[], uuid[], boolean)', '{}'),
    ('app.rol_del_servicio(date)', '{authenticated}'),
    ('app.turnos_atencion_validos(jsonb)', '{authenticated,service_role}'),
    ('app.tomar_turno(uuid, text, text, text, public.motivo_turno, public.canal_turno, boolean)', '{}'),
    ('app.fn_tomar_turno(text, text, text, public.motivo_turno, public.canal_turno)', '{authenticated}'),
    ('app.fn_turno_jefe(text, public.motivo_turno, text, text, uuid)', '{authenticated}'),
    -- 1432: turnos de la jefatura y la tele.
    ('app.nombre_para_la_tele(text)', '{}'),
    ('app.turnos_del_servicio(uuid)', '{}'),
    ('app.atencion_del_dia()', '{authenticated}'),
    ('app.fn_pasar_turno(uuid, uuid, uuid)', '{authenticated}'),
    ('app.fn_limite_de_turnos(date, integer, jsonb, uuid)', '{authenticated}'),
    ('app.fn_mensaje_de_turnos(text, jsonb, uuid)', '{authenticated}'),
    ('app.fn_enlace_de_la_tele(text, uuid, bytea, integer, uuid)', '{authenticated}'),
    ('app.tele_de_turnos(bytea, text)', '{service_role}'),
    -- 1439: la entrada del paciente.
    ('app.atencion_caso_atendido()', '{}'),
    ('app.atencion_enlace_de(bytea)', '{}'),
    ('app.atencion_persona_de(bytea, uuid)', '{}'),
    ('app.atencion_cabe(text, integer, interval)', '{}'),
    ('app.atencion_turno_para(public.turnos, uuid, public.motivo_turno)', '{}'),
    ('app.atencion_caso_json(public.atencion_casos)', '{}'),
    ('app.atencion_canal(bytea, text)', '{service_role}'),
    ('app.atencion_canal_de_la_tele(bytea, integer, uuid, bytea)', '{service_role}'),
    ('app.atencion_entrar(bytea, text, text, text, text, bytea)', '{service_role}'),
    ('app.atencion_inicio(bytea, uuid)', '{service_role}'),
    ('app.atencion_contacto(bytea, uuid, text, text)', '{service_role}'),
    ('app.atencion_escribir(bytea, uuid, public.motivo_turno, text, boolean, text)', '{service_role}'),
    -- 1440: Incapacidad.
    ('app.atencion_comprobante(bytea, uuid, text, uuid, text, text, date, date, uuid, bytea, integer)', '{service_role}'),
    ('app.atencion_turno_incapacidad(bytea, uuid, text)', '{service_role}'),
    ('app.atencion_identidad(uuid)', '{}'),
    ('app.atencion_documento(bytea, text)', '{service_role}'),
    ('app.atencion_apagada(uuid)', '{}'), ('app.atencion_hoja(uuid, bytea)', '{}'),  -- 1526
    ('app.fn_hoja_del_paciente(bytea)', '{authenticated}'),
    ('app.fn_pagina_de_pacientes(boolean, integer, uuid)', '{authenticated}'),
    ('app.fn_textos_de_incapacidad(jsonb, jsonb, uuid)', '{authenticated}'),
    -- 1447: los anuncios de la tele.
    ('app.ruta_de_anuncio(uuid, uuid)', '{}'),
    ('app.puede_con_anuncio(text)', '{authenticated}'),
    ('app.configurar_almacenamiento_anuncios()', '{}'),
    ('app.fn_anuncio(uuid, jsonb, jsonb, uuid)', '{authenticated}'),
    ('app.fn_anuncio_del_dia(boolean, jsonb, uuid)', '{authenticated}'),
    -- 1468: la lista de turnos en la tele, «Ya entró» y «Terminó».
    ('app.fn_paso_del_turno(uuid, text, uuid)', '{authenticated}'),
    ('app.fn_quitar_turno(uuid, boolean, uuid)', '{authenticated}'),
    ('app.fn_lista_en_tele(boolean, jsonb, uuid)', '{authenticated}'),
    -- 1451: Quejas y cambio de médico.
    ('app.atencion_queja(bytea, uuid, uuid, text, date, text)', '{service_role}'),
    ('app.atencion_conocido(uuid, uuid, text, text)', '{}'),
    ('app.turno_sin_expediente(turnos)', '{}'),
    ('app.atencion_lleno(text, integer, interval)', '{}'),
    ('app.atencion_cabe_hoy(public.atencion_personas, text, text)', '{}'),
    ('app.atencion_cambio_de_medico(bytea, uuid, uuid, text, bytea, integer)', '{service_role}'),
    ('app.atencion_turno_queja(bytea, uuid, uuid)', '{service_role}'),
    ('app.atencion_su_queja(bytea, uuid, uuid)', '{service_role}'),
    ('app.atencion_quejas_del_mes(date)', '{authenticated}'),
    ('app.fn_descartar_queja(uuid, boolean, jsonb, uuid)', '{authenticated}'),
    -- 1456: «Mi fecha de cirugía». La comprueba y la contesta la base; Quirófano solo lee cuáles ya vieron.
    ('app.atencion_pacientes_de(public.atencion_personas)', '{}'),
    ('app.atencion_las_mismas(public.atencion_personas)', '{}'),
    ('app.atencion_tomar_turno(public.atencion_personas, public.motivo_turno)', '{}'),
    ('app.nombre_clave(text)', '{}'),
    ('app.nombre_palabras(text)', '{}'),
    ('app.mismo_nombre(text, text)', '{}'),
    ('app.atencion_cirugia_de(public.atencion_personas, uuid)', '{}'), ('app.atencion_motivos(public.estancias, jsonb, boolean)', '{}'),
    ('app.atencion_defuncion(uuid, uuid[])', '{}'),
    ('app.atencion_pidio_hoy(public.atencion_personas)', '{}'),
    ('app.atencion_vio_fecha(bytea, uuid)', '{service_role}'),
    ('app.atencion_quiere_fecha(bytea, uuid)', '{service_role}'),
    ('app.fechas_vistas(uuid[])', '{authenticated}'),
    -- 1458: «Mi paciente está en piso».
    ('app.atencion_en_piso(public.atencion_personas)', '{}'),
    ('app.atencion_tratante(public.estancias)', '{}'), ('app.atencion_dice_su_cirugia(public.atencion_personas, jsonb)', '{}'), ('app.atencion_calla_su_cirugia(public.atencion_personas)', '{}'),
    ('app.atencion_decir_piso(public.atencion_personas)', '{}'),
    ('app.atencion_grupo_de(text)', '{}'),
    ('app.atencion_valoraciones(public.estancias, jsonb)', '{}'),  -- 1508
    ('app.especialidades_conocidas()', '{}'), ('app.especialidad_de(uuid, text)', '{}'),  -- 1516
    ('app.atencion_turno_piso(bytea, uuid)', '{service_role}'),
    -- 1457: Suspendidos.
    ('app.atencion_personas_suspendidas(public.cirugias)', '{}'),
    ('app.atencion_dicho_al_suspendido(public.cirugias, uuid)', '{}'),
    ('app.atencion_fallecio(public.atencion_personas)', '{}'),
    ('app.atencion_sin_turno(public.atencion_personas)', '{}'),
    ('app.atencion_suspendidas()', '{authenticated}'),
    ('app.fn_contestar_suspendida(uuid, uuid, text, text, uuid)', '{authenticated}'),
    ('app.fn_enlace_del_paciente(text, uuid, bytea, integer, uuid)', '{authenticated}'),
    ('app.fn_direccion_para_el_paciente()', '{authenticated}'),
    ('app.fn_contestar_caso(uuid, text, text, uuid)', '{authenticated}'),
    ('app.fn_respuestas_de_atencion(jsonb, jsonb, uuid)', '{authenticated}'),
    -- Archivos (0018)
    ('app.bucket_de_tipo_archivo(public.tipo_archivo)', '{authenticated,service_role}'),
    ('app.mimes_de_tipo_archivo(public.tipo_archivo)', '{authenticated,service_role}'),
    ('app.lectores_de_tipo_archivo(public.tipo_archivo)', '{authenticated,service_role}'),
    ('app.cargadores_de_tipo_archivo(public.tipo_archivo)', '{authenticated,service_role}'),
    ('app.limite_bytes_bucket(text)', '{authenticated,service_role}'),
    ('app.extension_de_mime(text)', '{authenticated,service_role}'),
    ('app.fn_reservar_archivo(public.tipo_archivo, text, bigint, text, uuid)', '{}'),  -- 1548: interna
    ('app.revisar_tope_de_archivos(uuid, uuid, bigint)', '{}'), ('app.objetos_sin_confirmar(uuid)', '{service_role}'),  -- 1548
    ('app.fn_abrir_archivo(uuid, text)', '{authenticated}'),
    ('app.fn_anular_archivo(uuid, text)', '{authenticated}'),
    ('app.puede_subir_objeto(text, text)', '{authenticated}'),
    ('app.puede_leer_objeto(text, text)', '{authenticated}'),
    ('app.fn_reservar_archivo_servidor(uuid, public.tipo_archivo, text, bigint, text, uuid)', '{service_role}'),
    ('app.fn_confirmar_archivo(uuid, bytea)', '{service_role}'),
    -- Miniaturas de los adjuntos (1304)
    ('app.fn_ver_miniaturas(uuid[])', '{authenticated}'),
    ('app.fn_guardar_miniatura(uuid, bytea)', '{service_role}'),
    ('app.insertar_archivo(uuid, public.tipo_archivo, text, bigint, text, uuid, uuid)', '{}'),
    ('app.configurar_almacenamiento()', '{}'),
    -- Censo, ronda 2 (0072–0075)
    ('app.tratante_modo(uuid)', '{authenticated,service_role}'),
    ('app.motivos_grave()', '{authenticated,service_role}'),
    ('app.camas_censables_servicio(uuid)', '{authenticated,service_role}'),
    ('app.camas_libres(uuid)', '{authenticated,service_role}'),
    ('app.cama_censable(uuid, text)', '{authenticated,service_role}'),
    ('app.avisos_programacion(public.estancias)', '{authenticated,service_role}'),
    ('app.fn_anular_ingreso(uuid, text, jsonb)', '{authenticated}'),
    ('app.cirugias_para_retirar(uuid)', '{authenticated}'),
    ('app.registro_error_cirugias(uuid)', '{}'),
    ('app.registro_error_revisar(jsonb, jsonb)', '{}'),
    ('app.puede_deshacer_anulado(public.estancias)', '{}'),
    ('app.fn_retirar_del_censo(uuid, text, jsonb)', '{authenticated}'),
    ('app.fn_deshacer_registro_error(uuid, timestamptz)', '{authenticated}'),
    ('app.fn_retirar_por_error(uuid, text)', '{authenticated}'),
    ('app.fn_restituir_estancia(uuid, text)', '{authenticated}'),
    ('app.fn_marcar_pendientes_vistos(uuid)', '{authenticated}'),
    -- Pantallas del censo, lote 4 (0090)
    ('app.pendiente_nuevo(public.pendientes)', '{authenticated}'),
    ('app.fn_alta_cama(text, integer)', '{authenticated}'),
    ('app.fn_alta_camas(text[])', '{authenticated}'),
    ('app.fn_editar_cama(uuid, text, integer)', '{authenticated}'),
    ('app.fn_activar_cama(uuid, boolean)', '{authenticated}'),
    ('app.fn_configurar_servicio(jsonb, jsonb, uuid)', '{authenticated}'),
    ('app.fn_configurar_tratante_modo(text)', '{authenticated}'),
    ('app.carga_por_medico()', '{authenticated}'),
    -- Ronda 3 (0077–0078): laboratorios personalizados y adjuntos
    ('app.limite_bytes_tipo_archivo(public.tipo_archivo)', '{authenticated,service_role}'),
    ('app.texto_corto(text)', '{authenticated,service_role}'),
    ('app.lab_personalizado_validar(text, text, text, timestamptz, timestamptz)', '{}'),
    ('app.fn_agregar_laboratorio(uuid, text, text, text, timestamptz, uuid)', '{authenticated}'),
    ('app.fn_corregir_laboratorio_personalizado(uuid, text, text, text, timestamptz, integer)', '{authenticated}'),
    ('app.fn_anular_laboratorio_personalizado(uuid, text)', '{authenticated}'),
    ('app.lab_personalizado_json(public.laboratorios_personalizados)', '{authenticated}'),
    ('app.laboratorios_personalizados_de(uuid, boolean)', '{authenticated}'),
    ('app.censo_labs_personalizados(uuid)', '{authenticated}'),
    ('app.sugerencias_laboratorio(text)', '{authenticated}'),
    ('app.adjuntos_ocupacion(uuid)', '{}'),
    ('app.fn_reservar_adjunto(uuid, public.tipo_archivo, text, bigint, public.modalidad_estudio, text, text, date, integer, uuid, text)', '{authenticated}'),
    ('app.fotos_de_pendientes(uuid)', '{authenticated}'),
    ('app.historial_pendientes(uuid)', '{authenticated}'),
    ('app.historial_de_estancia(uuid, timestamptz, integer)', '{authenticated}'),
    ('app.entradas_de_estancia(uuid, timestamptz, boolean)', '{}'),
    ('app.novedades_del_pase(uuid[])', '{authenticated}'), ('app.piezas_del_censo(uuid[])', '{authenticated}'),
    ('app.pendiente_historial_json(public.pendientes)', '{authenticated}'),
    -- Antigüedad sin falseo y alerta de pendientes antiguos (0141–0142)
    ('app.pendiente_nace_solo(public.pendientes)', '{authenticated}'),
    ('app.puede_anular_pendiente(public.pendientes)', '{authenticated}'),
    ('app.pendiente_anulable_hasta(public.pendientes)', '{authenticated}'),
    ('app.fn_anular_pendiente(uuid, text, text)', '{authenticated}'),
    ('app.fn_configurar_alerta_pendientes(integer)', '{authenticated}'),
    ('app.pendientes_antiguos()', '{authenticated}'),
    -- Cierre de la antigüedad sin falseo (0143): solo la usa el disparador de nacimiento.
    ('app.texto_pendiente_normalizado(text)', '{}'),
    ('app.pendientes_con_foto(public.tipo_archivo)', '{authenticated,service_role}'),
    ('app.fn_editar_adjunto(uuid, public.modalidad_estudio, text, text, date, integer)', '{authenticated}'),
    ('app.fn_registrar_compartido(uuid)', '{authenticated}'),
    ('app.fn_registrar_impreso(uuid)', '{authenticated}'),
    ('app.adjunto_json(public.adjuntos, public.archivos)', '{authenticated}'),
    ('app.adjuntos_de_estancia(uuid)', '{authenticated}'),
    ('app.adjuntos_de_paciente(uuid)', '{authenticated}'),
    ('app.censo_adjuntos_conteo(uuid)', '{authenticated}'),
    -- Baterías de laboratorio (0154)
    ('app.censo_validar_toma(timestamptz, timestamptz)', '{}'),
    ('app.censo_contexto_de_toma(public.estancias, timestamptz, public.contexto_laboratorio, uuid)', '{}'),
    ('app.censo_nueva_bateria(public.estancias, timestamptz, boolean, public.contexto_laboratorio, uuid, uuid)', '{}'),
    ('app.censo_capturar_fijos(public.estancias, public.baterias_laboratorio, numeric, numeric, integer, numeric, numeric, uuid, uuid)', '{}'),
    -- 0640: el juez del protocolo, «operado» y «No aplica» según el origen real
    ('app.estancia_operada(public.estancias)', '{authenticated}'),
    ('app.pendiente_no_aplica_libre(public.pendientes)', '{authenticated}'),
    ('app.vpa_exigida(public.estancias)', '{authenticated}'),
    ('app.puede_no_aplica_de(public.pendientes, public.estancias, boolean, uuid, boolean)', '{authenticated}'),
    ('app.protocolo_vpa_abierta(uuid)', '{}'),
    ('app.protocolo_labs_abiertos(public.estancias)', '{authenticated,service_role}'),
    ('app.protocolo_es_aviso(text)', '{authenticated,service_role}'),
    ('app.protocolo_avisos(jsonb)', '{authenticated,service_role}'),
    ('app.protocolo_detalle(public.estancias, jsonb, text[])', '{authenticated,service_role}'),
    ('app.valoraciones_que_faltan(public.estancias)', '{authenticated,service_role}'),
    ('app.protocolo_detenciones(public.estancias)', '{authenticated,service_role}'),
    ('app.protocolo_juicio(public.estancias, jsonb)', '{authenticated}'),
    ('app.motivo_sin_protocolo_texto(text)', '{authenticated,service_role}'),
    ('app.protocolo_excepcion_vigente(public.estancias)', '{authenticated}'),
    ('app.protocolo_faltas_de(jsonb)', '{authenticated,service_role}'),
    ('app.protocolo_excepcion_terminar(uuid)', '{}'),
    ('app.fn_programar_sin_protocolo(uuid, text, text, uuid)', '{authenticated}'),
    ('app.fn_deshacer_sin_protocolo(uuid)', '{authenticated}'),
    -- «Programar sin protocolo quirúrgico», directo a Quirófano (1509).
    ('app.programar_directo_vigente(public.estancias)', '{authenticated}'),
    ('app.programar_directo_faltas(public.estancias)', '{}'),
    ('app.programar_directo_impide(public.estancias)', '{}'),
    ('app.puede_programar_directo()', '{}'),
    ('app.programar_directo_ver(uuid)', '{authenticated}'),
    ('app.fn_programar_directo(uuid, uuid)', '{authenticated}'),
    ('app.fn_deshacer_programar_directo(uuid)', '{authenticated}'),
    ('app.programacion_directa_fija()', '{}'),
    ('app.programacion_directa_terminar()', '{}'),
    -- Hb para transfundir y glucosa no operable detienen el «listo»; «Programar de todos modos» (0960).
    ('app.num_corto(numeric)', '{authenticated,service_role}'),
    ('app.labs_graves(jsonb, jsonb)', '{authenticated,service_role}'),
    ('app.labs_graves_motivos(jsonb, jsonb)', '{authenticated,service_role}'),
    ('app.protocolo_es_grave(text)', '{authenticated,service_role}'),
    ('app.protocolo_graves(jsonb)', '{authenticated,service_role}'),
    ('app.nombre_del_servicio(uuid)', '{authenticated}'),  -- 1317
    ('app.suyo_o_del_jefe(uuid)', '{authenticated}'),  -- 1317
    ('app.labs_excepcion_vigente(public.estancias)', '{authenticated}'),
    ('app.protocolo_graves_de(public.estancias, jsonb)', '{authenticated}'),
    ('app.labs_alterados_con(public.estancias)', '{authenticated,service_role}'),
    ('app.labs_excepcion_terminar(uuid)', '{}'),
    ('app.fn_programar_con_labs_alterados(uuid, text, text, uuid)', '{authenticated}'),
    ('app.fn_deshacer_labs_alterados(uuid)', '{authenticated}'),
    ('app.labs_alterados_de(uuid)', '{authenticated}'),
    -- «Laboratorio» con estudios marcados (0962).
    ('app.estudios_de_pendiente()', '{authenticated,service_role}'),
    ('app.estudio_etiqueta(text)', '{authenticated,service_role}'),
    ('app.estudio_valor(public.laboratorios, text)', '{authenticated,service_role}'),
    ('app.estudios_faltantes(jsonb)', '{authenticated,service_role}'),
    ('app.estudios_resumen(jsonb)', '{authenticated,service_role}'),
    ('app.material_solicitado_de(public.estancias)', '{}'),
    ('app.fn_capturar_bateria(uuid, timestamptz, uuid, jsonb, jsonb, boolean, public.contexto_laboratorio, uuid, uuid, jsonb)', '{authenticated}'),
    ('app.fn_reservar_hoja_laboratorio(uuid, bigint, integer)', '{authenticated}'),
    ('app.baterias_de(uuid)', '{authenticated}'),
    ('app.fn_deshacer_egreso(uuid, text, timestamptz, boolean)', '{authenticated}'),
    ('app.fn_regresar_al_censo(uuid, text, timestamptz, boolean)', '{authenticated}'),
    ('app.crear_enlace_persona(uuid)', '{service_role}'),
    ('app.caducidad_enlace(uuid)', '{}'),
    ('app.fn_crear_enlace_persona(uuid)', '{authenticated}'),
    ('app.fn_revocar_enlace_persona(uuid)', '{authenticated}'),
    ('app.enlaces_del_personal()', '{authenticated}'),
    ('app.canjear_enlace(text, uuid, text, inet, uuid)', '{service_role}'),
    ('app.parametro_acceso(uuid, text, integer)', '{}'),
    ('app.parametro_de(jsonb, text, integer)', '{}'),  -- 1300: solo por app.estado_de_sesion
    ('app.registrar_evento_acceso(uuid, text, uuid, uuid, text, uuid)', '{}'),
    ('app.estado_de_sesion(public.sesiones_dispositivo)', '{}'),
    -- 1546 · La libreta de cambios: la sesión solo pregunta; lo demás es interno.
    ('app.cambios_desde(text)', '{authenticated}'), ('app.temas_de_la_sesion()', '{}'), ('app.anotar_su_cuenta(uuid, uuid, uuid)', '{}'), ('app.anotar(uuid, uuid, text, uuid, date, text, uuid)', '{}'),
    ('app.pausar_registro(uuid, boolean)', '{}'), ('app.cambiar_epoca_del_registro()', '{}'), ('app.limpiar_registro_del_servicio(uuid)', '{}'), ('app.limpiar_registro_de_cambios()', '{}'),
    -- 1550 · El aviso: la sesión pregunta sus canales; Realtime, si puede oír uno.
    ('app.cambios_de_la_sesion()', '{authenticated}'), ('app.oye_cambios(text)', '{authenticated}'), ('app.canal_de_cambios(text, uuid, uuid, uuid, uuid)', '{}'),
    ('app.leer_por_cambios(uuid, text, boolean)', '{}'), ('app.leer_por_cambios_al_nacer()', '{}'), ('app.instalar_avisos_de_cambios()', '{}'),
    -- 1547 · Lo que arrastra un cambio al anotarlo: solo lo llaman los disparadores.
    ('app.clase_del_pendiente(tipo_pendiente)', '{}'),
    ('app.anotar_en_quirofano(uuid[])', '{}'), ('app.anotar_lo_de_la_cirugia(uuid[])', '{}'), ('app.anotar_pedidos(uuid[])', '{}'), ('app.anotar_pedidos_una_vez(uuid[], uuid)', '{}'),
    -- 1532: internas; las usan app.sesion, app.jefe y app.moderador.
    ('app.resumen_de_persona(uuid)', '{}'), ('app.revisar_persona(uuid, boolean)', '{}'),
    ('app.fn_marcar_actividad()', '{}'),  -- 0251: solo por app.fn_estado_sesion
    ('app.fn_bloquear_ahora()', '{authenticated}'),
    ('app.crear_enlace_piso(uuid)', '{service_role}'),
    ('app.fn_crear_enlace_piso()', '{authenticated}'),
    ('app.mis_dispositivos()', '{authenticated}'),
    ('app.fn_cerrar_mi_dispositivo(uuid)', '{authenticated}'),
    ('app.mantener_accesos()', '{service_role}'),
    ('app.mantener_accesos_de_la_hora(timestamptz)', '{}'),  -- 1373: solo la tarea programada
    ('app.fn_definir_pin(text)', '{authenticated}'),
    ('app.verificar_pin(uuid, uuid, text)', '{}'),  -- 0802: en desuso (pin_intentos)
    ('app.personal_para_piso()', '{}'),  -- 0802: retirada (la sustituye app.buscar_en_piso)
    -- Residentes aparte y guardias (0171–0175).
    ('app.orden_rol(uuid)', '{}'),
    ('app.fin_de_acceso(uuid)', '{}'),
    ('app.guardia_de(uuid, date)', '{}'),
    ('app.detalle_persona(uuid, date)', '{}'),
    ('app.fn_alta_medico_base(text, text, public.turno_laboral, boolean, uuid)', '{authenticated}'),
    ('app.fn_alta_residente(text, text, uuid, text, boolean, date, uuid)', '{authenticated}'),
    ('app.dia_de_guardia(timestamptz)', '{authenticated,service_role}'),
    ('app.guardia_del_dia(uuid, date)', '{}'),
    ('app.cobertura_guardia(uuid, date)', '{}'),
    ('app.cobertura_personas(uuid, date, uuid)', '{}'),
    ('app.guardia_en(timestamptz)', '{authenticated}'),
    ('app.calendario_guardias(date, date)', '{authenticated}'),
    -- Ausencias: el motivo solo al jefe y a la propia persona (0270).
    ('app.motivo_ausencia_visible(uuid)', '{}'),
    ('app.ausentes(date, date)', '{authenticated}'),
    ('app.exigir_jefe_guardias()', '{}'),
    ('app.guardar_rotacion(uuid, date, uuid[], date)', '{}'),
    ('app.continuar_rotacion(uuid, uuid[])', '{}'),
    ('app.orden_vigente(uuid)', '{}'),
    ('app.fn_guardias_iniciar(text[], jsonb, uuid)', '{authenticated}'),
    ('app.fn_guardia_crear(text, uuid)', '{authenticated}'),
    ('app.fn_guardia_renombrar(uuid, text, jsonb, uuid)', '{authenticated}'),
    ('app.fn_guardia_activa(uuid, boolean, jsonb, uuid, boolean)', '{authenticated}'),
    ('app.fn_fijar_rotacion(date, uuid[], jsonb, uuid)', '{authenticated}'),
    ('app.apartar_guardias()', '{}'),
    ('app.rotacion_vigente(uuid)', '{}'),
    ('app.fn_asignar_guardia(uuid, uuid, date, jsonb, uuid)', '{authenticated}'),
    ('app.pines_bloqueados()', '{authenticated}'),
    ('app.fn_desbloquear_pin(uuid)', '{authenticated}'),
    ('app.fn_restablecer_pin(uuid)', '{authenticated}'),
    ('app.fn_estado_sesion(boolean)', '{authenticated}'),
    ('app.reto_crear(uuid, text, text)', '{service_role}'),
    ('app.reto_consumir(uuid, uuid, text)', '{service_role}'),
    ('app.passkey_registrar(text, uuid, uuid, bytea, bigint, text[])', '{service_role}'),
    ('app.passkeys_de(uuid, uuid)', '{service_role}'),
    ('app.passkey_usada(text, uuid, bigint)', '{service_role}'),  -- 0804: sustituye a passkey_usada_dispositivo
    ('app.sesion_auth_id()', '{authenticated,service_role}'),
    ('app.fn_estado_cuenta()', '{authenticated}'),
    ('app.marcar_segundo_factor(uuid, uuid)', '{service_role}'),
    -- PIN del jefe (0597): solo el servidor, tras comprobar la sesión con contraseña.
    ('app.pin_cuenta_estado(uuid, uuid, bytea)', '{service_role}'),
    ('app.pin_cuenta_verificar(uuid, uuid, bytea, text, text)', '{service_role}'),
    ('app.pin_cuenta_definir(uuid, uuid, text)', '{service_role}'),
    ('app.pin_cuenta_quitar(uuid, uuid)', '{service_role}'),
    ('app.pin_cuenta_desbloquear(uuid, uuid)', '{service_role}'),
    ('app.pin_cuenta_intentos(uuid, uuid)', '{service_role}'),
    ('app.pin_cuenta_visto(uuid, uuid)', '{service_role}'),
    ('app.fn_verificada_con()', '{authenticated}'),
    ('app.cuenta_con_contrasena(uuid)', '{}'),
    ('app.verificada_con(uuid, uuid)', '{}'),
    ('app.pin_cuenta_fallos_vigentes(uuid)', '{}'),
    ('app.cuenta_con_passkey(uuid, uuid)', '{}'),
    ('app.pin_cuenta_perdonar(uuid)', '{}'),
    -- PIN del jefe, ajustes (0603): último uso del segundo factor y PIN obvios.
    ('app.fn_segundo_factor_uso(boolean)', '{authenticated}'),
    ('app.pin_es_obvio(text)', '{}'),
    ('app.passkey_usada_cuenta(text, uuid, bigint)', '{service_role}'),
    -- Primer arranque y salud (0091)
    ('app.hay_cuenta_ligada()', '{service_role}'),
    ('app.primer_arranque(text, text, text, text, uuid)', '{service_role}'),
    ('app.salud()', '{anon,authenticated,service_role}'),
    ('app.recuperacion_disponible(bytea)', '{service_role}'),
    ('app.recuperar_jefe(bytea, text)', '{service_role}'),
    ('app.crear_instalacion_cuenta(uuid)', '{service_role}'),
    ('app.consumir_instalacion_cuenta(text)', '{service_role}'),
    ('app.instalacion_vigente(text)', '{service_role}'),
    ('app.ligar_cuenta(uuid, uuid)', '{service_role}'),
    ('app.fn_puede_instalar_suplente(uuid)', '{authenticated}'),
    -- Entrevista 3 (0094)
    ('app.fn_marcar_cirugia_mayor(uuid, boolean)', '{authenticated}'),
    ('app.fn_configurar_unidades_destino(text[])', '{authenticated}'),
    -- La entrega es de guardia a guardia (0185): retira fn_registrar_entrega_guardia.
    -- Solo la guardia que entrega la cierra; el arranque es un ancla (0186–0187).
    ('app.fn_entregar_guardia(uuid, integer, jsonb, uuid, uuid)', '{authenticated}'),
    ('app.es_de_la_guardia(uuid, uuid, uuid, date)', '{}'),
    ('app.estado_entrega()', '{authenticated}'),
    -- Entrega: una por relevo, hora de corte y quién la cierra si falta la guardia (0219).
    ('app.hora_corte_entrega(uuid)', '{authenticated,service_role}'),
    ('app.limite_entrega(uuid, date)', '{}'),
    ('app.fn_configurar_corte_entrega(time without time zone)', '{authenticated}'),
    ('app.entrega_del_relevo(uuid, date)', '{}'),
    ('app.guardia_que_cierra(uuid, uuid, date)', '{}'),
    -- Entrega clínica (0330): horario en la base, «Recibido» y «qué vigilar».
    ('app.inicio_entrega(uuid, date)', '{}'),
    ('app.fn_acusar_entrega(uuid)', '{authenticated}'),
    ('app.fn_guardar_vigilar(uuid, text[], text)', '{authenticated}'),
    ('app.vigilar_del_relevo()', '{authenticated}'),
    -- El periodo de la entrega es el del relevo (0331).
    ('app.periodo_de_la_entrega()', '{authenticated}'),
    ('app.inicio_guardia_del_relevo(uuid, date)', '{}'),
    -- Egresos del día natural en el censo (0221) y entregas no hechas del mes (0222).
    ('app.egresos_de_hoy()', '{authenticated}'),
    ('app.egresos_de_la_guardia()', '{authenticated}'),
    ('app.egresos_entre(uuid, timestamptz, timestamptz)', '{}'),
    ('app.entregas_no_hechas(uuid, date, date)', '{}'),
    ('app.entregas_no_hechas_mes()', '{authenticated}'),
    -- Corte de guardia, «Ingresos nuevos», la entrega que cierra el jefe y su pedido (0580–0582).
    ('app.dia_de_guardia_de(uuid, timestamptz)', '{}'),
    ('app.inicio_de_guardia(uuid, date)', '{}'),
    ('app.recien_ingresado_hasta(uuid, timestamptz)', '{}'),
    ('app.guardia_anterior_del_piso()', '{authenticated}'),
    ('app.cirugias_de_la_guardia(date)', '{authenticated}'),  -- 1312
    -- 1403 · Todo lo que se operó y la entrega tardía: solo leen, con el servicio de la sesión.
    ('app.cirugias_de_la_entrega(date)', '{authenticated}'),
    ('app.datos_por_recibir()', '{authenticated}'),
    ('app.entrega_de_guardia_en(date)', '{authenticated}'),
    ('app.entrega_por_recibir()', '{authenticated}'),
    ('app.lo_que_dice_el_cierre(public.cirugias)', '{}'),
    ('app.entrega_resuelta(uuid, date, timestamptz)', '{}'),
    ('app.estado_por_recibir(uuid, uuid, timestamptz)', '{}'),
    ('app.inicio_del_dia_de_guardia(date)', '{authenticated}'),
    ('app.relevo_por_recibir(uuid, uuid, timestamptz)', '{}'),
    ('app.vigilar_del_corte(date)', '{authenticated}'),
    ('app.relevo_con_residentes(uuid, date, uuid, uuid)', '{}'),
    ('app.fn_dar_por_entregada(uuid)', '{authenticated}'),
    ('app.fn_pedir_entrega(text, uuid)', '{authenticated}'),
    ('app.entrega_pedida_en(uuid, timestamptz)', '{}'),
    -- Entrega tardía y la guardia que se debe (0592).
    ('app.fin_de_la_entrega(uuid, date)', '{}'),
    ('app.puede_cerrar_relevo(uuid, uuid, date)', '{}'),
    ('app.relevo_que_se_debe(uuid, timestamptz)', '{}'),
    ('app.relevo_para(uuid, uuid, timestamptz)', '{}'),
    ('app.abre_el_relevo_siguiente(uuid, date)', '{}'),
    ('app.rotar_orden(uuid[], integer)', '{}'),
    ('app.fn_ordenar_rotacion(uuid[], jsonb, uuid)', '{authenticated}'),
    ('app.relevo_de_entrega(uuid, timestamptz)', '{}'),
    ('app.entrega_guardia_json(public.entregas_guardia)', '{}'),
    ('app.puede_anular_ingreso(public.estancias)', '{authenticated}'),
    ('app.texto_destino(text)', '{}'),
    -- Complemento diagnóstico (0101)
    ('app.fn_pendientes_diagnostico(uuid)', '{authenticated}'),
    ('app.fn_corregir_diagnostico(uuid, text, text, public.lado_diagnostico, integer)', '{authenticated}'),
    ('app.sincronizar_pendientes_diagnostico(uuid)', '{}'),
    -- 0801: solo del mismo servicio y unidad que la sesión nueva.
    ('app.revocar_sesion(uuid, uuid)', '{service_role}'),
    ('app.registrar_intento(text, integer, interval)', '{service_role}'),
    ('app.fn_notificar(uuid, text, public.severidad_notificacion, text, text, text, uuid, text, uuid)', '{service_role}'),
    ('app.fn_encolar_mensaje(uuid, public.canal_mensaje, public.destinatario_mensaje, uuid, text, jsonb, text, text, uuid, timestamptz)', '{service_role}'),
    ('app.generar_codigo_vinculo_telegram(uuid)', '{service_role}'),
    ('app.sembrar_catalogos_servicio(uuid)', '{service_role}'),
    ('auditoria.verificar_cadena(uuid, timestamptz, timestamptz)', '{service_role}'),
    ('app.tomar_mensajes(integer)', '{trabajador_mensajes}'),
    ('app.marcar_enviado(uuid, uuid)', '{trabajador_mensajes}'),
    ('app.marcar_fallido(uuid, text, uuid, boolean)', '{trabajador_mensajes}'),
    ('app.vincular_telegram_personal(bigint, text)', '{trabajador_mensajes}'),
    ('app.registrar_entrante_telegram(bigint, text, text)', '{trabajador_mensajes}'),
    -- Otro servicio y "Programar" (0151–0152).
    ('app.fn_pasa_a_otro_servicio(uuid, text, text, boolean, text, jsonb)', '{authenticated}'),
    ('app.fn_regresa_ortopedia(uuid, text, boolean, text, uuid)', '{authenticated}'),
    ('app.fn_deshacer_cambio_servicio(uuid)', '{authenticated}'),
    -- 0556: manejo conjunto (marca) y egreso por cambio de servicio.
    ('app.fn_manejo_conjunto(uuid, text, text, text, uuid, jsonb)', '{authenticated}'),
    ('app.fn_concluir_manejo_conjunto(uuid, uuid)', '{authenticated}'),
    ('app.fn_reabrir_manejo_conjunto(uuid)', '{authenticated}'),
    ('app.fn_egresar_cambio_servicio(uuid, text, text, text, jsonb, timestamptz, uuid, jsonb, jsonb)', '{authenticated}'),
    ('app.manejo_conjunto_iniciar(public.estancias, text, text, text, uuid)', '{}'),
    ('app.manejo_conjunto_json(public.manejos_conjuntos)', '{}'),
    ('app.texto_manejo_conjunto(text, text)', '{}'),
    ('app.fn_responder_cirugia(uuid, boolean, boolean, jsonb, uuid)', '{authenticated}'),
    ('app.protocolo_para_programar(public.estancias)', '{authenticated}'),
    ('app.programar_json(public.estancias)', '{authenticated}'),
    ('app.es_mio_o_jefe(uuid)', '{authenticated}'),
    ('app.programar_hecho(public.estancias, timestamptz)', '{}'),
    ('app.programar_evento(public.pendientes, text, text, text[])', '{}'),
    ('app.programar_tomar(uuid)', '{}'),
    ('app.sincronizar_programar(uuid)', '{}'),
    ('app.sincronizar_programar_todos()', '{}'),
    ('app.sincronizar_programar_del_servicio(uuid)', '{}'),
    -- Programar sin pregunta: «Algo lo detiene» (0451).
    ('app.fn_detener_programar(uuid, text, text, uuid)', '{authenticated}'),
    ('app.fn_quitar_detencion(uuid)', '{authenticated}'),
    -- Pase de visita: «Visto», su «Deshacer» y la lectura del pase (0480).
    ('app.fn_pase_visto(uuid, text, uuid)', '{authenticated}'),
    ('app.fn_pase_anular_visto(uuid)', '{authenticated}'),
    ('app.pase_de_visita(uuid[])', '{authenticated}'),
    ('app.pase_de_visita_en(timestamptz, uuid[])', '{}'),
    ('app.pase_vistos_de(uuid)', '{authenticated}'),
    ('app.pase_visto_solo_anular()', '{}'),
    -- Pendientes de hoy: lo pedido hoy y lo de ayer abierto (0575).
    ('app.pendientes_de_hoy()', '{authenticated}'),
    ('app.pendientes_de_hoy_en(timestamptz)', '{}'),
    -- Reporte del piso (0596): solo el jefe o su suplente; nadie de la app elige la hora.
    ('app.reportes_del_jefe(date)', '{authenticated}'),
    ('app.reporte_del_piso()', '{authenticated}'),
    ('app.reporte_del_piso_en(timestamptz)', '{}'),
    -- «En vivo»: el aviso «algo cambió» por servicio y su versión de respaldo (0590).
    ('app.en_vivo_avisar()', '{}'),
    ('app.en_vivo_canal()', '{authenticated}'),
    ('app.en_vivo_version()', '{authenticated}'), ('app.huella_de_la_pantalla()', '{authenticated}'), ('app.orden_del_censo()', '{authenticated}'), ('app.huella_de_quirofano(date, date)', '{authenticated}'),
    ('app.instalar_en_vivo()', '{}'),
    -- «En vivo» en toda la app: el envío aparte y el aviso de pacientes (0690).
    ('app.en_vivo_enviar(uuid, uuid)', '{}'),
    ('app.en_vivo_avisar_paciente()', '{}'),
    -- Y el aviso al confirmar o anular el archivo de un adjunto (0700).
    ('app.en_vivo_avisar_archivo()', '{}'),
    -- Histórico de laboratorios: rangos del servicio, los cinco nuevos, lecturas (0710).
    ('app.lab_nombre_normal(text)', '{authenticated,service_role}'),
    ('app.lab_clave_de_nombre(text)', '{authenticated,service_role}'),
    ('app.lab_unidad_de(text, text)', '{authenticated,service_role}'),
    ('app.labs_de_fabrica()', '{authenticated,service_role}'),
    ('app.labs_claves()', '{authenticated,service_role}'),
    ('app.lab_limite(text, text)', '{authenticated,service_role}'),
    ('app.rango_lab_valido(text, text, jsonb)', '{authenticated,service_role}'),
    ('app.lab_limite_corte(text)', '{authenticated,service_role}'),
    ('app.banderas_labs(jsonb, text)', '{authenticated,service_role}'),
    ('app.config_labs(uuid)', '{authenticated,service_role}'),
    ('app.config_labs_de_sesion()', '{authenticated}'),
    ('app.labs_ultimos(uuid)', '{authenticated}'),
    ('app.historico_laboratorios(uuid)', '{authenticated}'),
    ('app.lab_otro_motivo(text, text)', '{}'),
    ('app.lab_otro_valido(text, text, boolean, text, text)', '{}'),
    ('app.estudio_de_nombre(text)', '{}'),
    ('app.lab_sin_relleno(text)', '{}'),
    -- 1433 (pedido 98): lo cerrado como texto se lee con la sesión de quien mira; solo la última escribe.
    ('app.lab_texto_de_cierre(jsonb, text)', '{authenticated}'),
    ('app.lab_partes_en_texto(public.pendientes)', '{authenticated}'),
    ('app.lab_parte_pasada_por(uuid, uuid, timestamptz, text)', '{authenticated}'),
    ('app.labs_en_texto(uuid)', '{authenticated}'),
    ('app.fn_pasar_a_laboratorios(uuid, timestamptz, timestamptz, uuid, jsonb, jsonb)', '{authenticated}'),
    ('app.lab_piezas(text)', '{authenticated}'),
    ('app.lab_frase(text)', '{}'),
    ('app.lab_sin_unidades(text)', '{}'),
    ('app.lab_es_capilar(text)', '{}'),
    ('app.estudios_parecidos(text)', '{}'),
    ('app.lab_leer(text)', '{}'),
    ('app.lab_valor_nombra(text)', '{}'),
    ('app.lab_solo_de_sangre(text)', '{}'),
    ('app.lab_capilar_en(text)', '{}'),
    ('app.glucosa_capilar_avisa()', '{}'),
    ('app.lab_pedido_completo(jsonb, text)', '{}'),
    ('app.raros_faltantes(jsonb)', '{authenticated}'),
    ('app.lab_especial_completo(jsonb)', '{authenticated}'),
    ('app.lab_especial_resumen(jsonb)', '{authenticated}'),
    ('app.lab_canonico(text)', '{}'),
    ('app.lab_responde_a(text, text)', '{}'),
    ('app.lab_especial_con_otros(public.baterias_laboratorio, uuid, jsonb)', '{}'),  -- pedido 98: el resultado del valorador
    ('app.labs_exigir_jefe()', '{}'),
    ('app.censo_capturar_ampliados(public.estancias, public.baterias_laboratorio, jsonb)', '{}'),
    ('app.fn_configurar_rango_lab(text, numeric, numeric)', '{authenticated}'),
    ('app.fn_configurar_corte_lab(text, numeric)', '{authenticated}'),
    ('app.fn_configurar_unidad_pcr(text)', '{authenticated}'),
    ('app.fn_configurar_labs_del_pase(text[])', '{authenticated}'),
    ('app.fn_restaurar_rangos_lab()', '{authenticated}'),
    -- Glucosa en tres bandas: el normal y el corte del servicio; el ajuste de datos (0711).
    ('app.glucosa_corte_guardado(jsonb)', '{authenticated,service_role}'),
    ('app.glucosa_rango_guardado(jsonb)', '{authenticated,service_role}'),
    ('app.glucosa_normal(uuid)', '{authenticated,service_role}'),
    ('app.glucosa_de_fabrica_al_dia()', '{}'),
    -- Candado contra el doble trabajo: el rechazo con quién y cuándo (0591).
    ('app.persona_breve(uuid, uuid)', '{}'),
    ('app.hace_cuanto(timestamptz)', '{}'),
    ('app.rechazar_ya_hecho(text, uuid, timestamptz, uuid)', '{}'),
    ('app.pendiente_ya_cerrado_por_mi(public.pendientes)', '{}'),
    ('app.solicitud_ya_registrada_por_mi(public.pendientes)', '{}'),
    -- Capturar cierra el pendiente que se recaba; prioritarios al egreso (0593).
    ('app.tipos_que_cierra_la_bateria()', '{}'),
    ('app.lab_pendiente_falta(public.estancias, public.pendientes)', '{}'),
    ('app.labs_abiertos(public.estancias, uuid)', '{}'),
    ('app.lab_pendiente_respuesta(public.estancias, uuid, jsonb)', '{}'),
    ('app.texto_breve_pendiente(public.pendientes)', '{}'),
    ('app.prioritarios_activos_de(public.estancias)', '{}'),
    ('app.cerrar_prioritarios_al_salir(public.estancias, text)', '{}'),
    -- Aviso de asignados: lo asignado a quien mira (0595).
    ('app.mis_asignados()', '{authenticated}'),
    ('app.fn_series_al_dia()', '{authenticated}'),
    ('app.fn_serie_crear(uuid, public.tipo_pendiente, text, jsonb, public.frecuencia_serie, text, integer, date, boolean, uuid, boolean, uuid)', '{authenticated}'),
    ('app.fn_serie_cambiar(uuid, text, public.frecuencia_serie, uuid)', '{authenticated}'),
    ('app.series_del_piso()', '{authenticated}'),
    ('app.series_de_estancia(uuid)', '{authenticated}'),
    ('app.tipos_que_se_repiten()', '{}'),
    ('app.tipos_con_foto_de_vuelta()', '{}'),
    ('app.le_falta_su_foto(public.pendientes)', '{}'),
    ('app.periodo_de_serie(uuid, public.frecuencia_serie, date, timestamptz)', '{}'),
    ('app.serie_nombre(public.tipo_pendiente, text)', '{}'),
    ('app.serie_motivo_omision(public.estancias, timestamptz, timestamptz)', '{}'),
    ('app.serie_nota_de_cierre(text, text)', '{}'),
    ('app.serie_cerrar_vuelta(public.pendiente_serie_vueltas, text, text, uuid)', '{}'),
    ('app.serie_nueva_vuelta(public.pendiente_series, timestamptz, timestamptz)', '{}'),
    ('app.serie_terminar_una(public.pendiente_series, text, uuid, uuid)', '{}'),
    -- 1570: lo de quien se da de baja es de la guardia.
    ('app.sigue_desde(uuid, uuid, timestamptz)', '{}'),
    ('app.baja_suelta_pendientes()', '{}'),  -- disparador
    ('app.lo_suyo_si_sigue()', '{}'),  -- disparador
    -- 1573: «Deshacer» una baja.
    ('app.cambio_tras_la_baja(privado.bajas_que_soltaron, uuid)', '{}'),
    ('app.baja_regresa_pendientes(uuid, bigint)', '{}'),
    -- 1578: al vencerse la rotación, lo suyo es de la guardia.
    ('app.rotacion_terminada(uuid, uuid)', '{}'),
    ('app.rotacion_vencio_desde(uuid, uuid, timestamptz)', '{}'),
    ('app.suelta_pendientes(uuid, uuid[], uuid, boolean)', '{}'),
    ('app.rotaciones_por_soltar(uuid)', '{}'),
    ('app.rotaciones_vencidas_servicio(uuid)', '{}'),
    ('app.rotaciones_vencidas_todas()', '{}'),
    ('app.series_terminar(uuid, uuid, text, uuid)', '{}'),
    ('app.serie_poner_al_dia(uuid, uuid, timestamptz)', '{}'),
    ('app.series_al_dia_en(uuid, timestamptz)', '{}'),
    ('app.series_al_dia_todas()', '{}'),
    -- 1308–1309: la regla de los guardados; internas, las llaman las funciones de cada módulo.
    ('app.avisar_egreso(uuid)', '{}'),
    -- Una cama, un paciente, y el egreso que se nombró (1376).
    ('app.avisar_ya_egresado(uuid)', '{}'),
    ('app.texto_del_egreso(uuid)', '{}'),
    ('app.texto_quien_y_cuando(jsonb, text, text)', '{}'),
    ('app.cama_del_servicio(uuid, text)', '{}'),
    ('app.cama_por_aclarar(uuid, uuid, text)', '{authenticated,service_role}'),
    ('app.apuntar_camas_por_aclarar()', '{}'),
    ('app.clave_de_cama(uuid, text)', '{authenticated,service_role}'),
    ('app.cama_por_aclarar_al_cambiar()', '{}'),
    ('app.avisar_egreso_regresado(uuid, uuid, timestamptz)', '{}'),
    ('app.pendientes_vuelven_al_deshacer(public.estancias, timestamptz)', '{}'),
    ('app.pendientes_siguen_al_reabierto(public.estancias, jsonb, timestamptz)', '{}'),
    ('app.pendiente_reabrir_del_egreso(public.pendientes)', '{}'),
    ('app.pendiente_pedido_de_nuevo(public.pendientes)', '{authenticated}'),
    ('app.solo_sigue_al_reabierto(jsonb, jsonb)', '{authenticated,service_role}'),
    -- La cama, dónde espera y salir de la unidad con lo que se veía; «Deshacer» solo lo propio (1419).
    ('app.fn_usar_cama_apartada(uuid, uuid, text, jsonb, uuid)', '{authenticated}'),
    ('app.fn_deshacer_en_censo(uuid, uuid, uuid)', '{authenticated}'),
    ('app.censo_apartar(uuid, integer)', '{}'),
    ('app.cama_como_dato(text, boolean)', '{}'),
    ('app.visto_sin_lo_mio(text, uuid, jsonb, jsonb, jsonb)', '{}'),
    ('app.revisar_cama(public.estancias, jsonb, text, boolean)', '{}'),
    ('app.cama_repetida(public.estancias, text, boolean)', '{}'),
    ('app.espera_lista(uuid, public.esperas_de_cama)', '{}'),
    ('app.cama_ultimo_cambio(public.estancias)', '{}'),
    ('app.revisar_siempre(text, uuid, jsonb, jsonb, jsonb, jsonb)', '{}'),
    ('app.revisar_estado(public.estancias, jsonb, text, text)', '{}'),
    ('app.cirugia_contestada(public.estancias)', '{}'),
    ('app.material_dicho(public.estancias)', '{}'),
    ('app.protocolo_quien(public.estancias, text)', '{}'),
    ('app.protocolo_revisar(public.estancias, text, jsonb, jsonb, boolean)', '{}'),
    ('app.protocolo_material(public.estancias, boolean)', '{}'),
    ('app.choque_de_dato(jsonb)', '{}'),
    ('app.choque_si_es_ajeno(text, jsonb, jsonb)', '{}'),
    ('app.pendiente_quien_lo_dejo(public.pendientes)', '{}'),
    ('app.revisar_protocolo(public.estancias, jsonb)', '{}'),
    ('app.pendientes_sin_ver(public.estancias, jsonb, jsonb)', '{}'),
    ('app.revisar_ultimo(text, jsonb, jsonb, jsonb)', '{}'),
    ('app.revisar_lo_visto(public.estancias, jsonb, uuid)', '{}'),
    ('app.revisar_decision(text, uuid, uuid)', '{}'),
    ('app.guardado_ambito()', '{}'),
    ('app.guardado_choque(text,text,uuid,text[],jsonb,jsonb)', '{}'),
    ('app.guardado_listo(uuid,jsonb)', '{}'),
    ('app.guardado_quien(uuid)', '{}'),
    ('app.autor_del_cambio(uuid, uuid, uuid, uuid, timestamptz)', '{}'),
    ('app.guardado_repetido(uuid,text,jsonb)', '{}'),
    ('app.guardado_ultimo_cambio(text,uuid,text[])', '{}'),
    ('app.guardados_protegidos(text)', '{}'),
    ('app.limpiar_guardados_recibidos()', '{}'),
    ('app.lista_por_confirmar(text,text,uuid,text,text[],text[],text[],text[],jsonb)', '{}'),
    ('app.lista_protegida(text,text[],text[],text[])', '{}'),
    ('app.mezclar_lista(text[],text[],text[])', '{}'),
    ('app.proteger_guardados(uuid,text,boolean)', '{}'),
    ('app.revisar_guardado(text,text,uuid,jsonb,jsonb,jsonb,jsonb)', '{}'),
    -- 1367: repetir un guardado enseña el choque.
    ('app.revisar_repetido(text,uuid,jsonb,jsonb,jsonb)', '{}'),
    ('app.datos_que_ya_no(jsonb,jsonb)', '{}'),
    ('app.lista_sigue(text[],text[],text[])', '{}'),
    ('app.lista_como_quedo(text[],text[],text[],text[])', '{}'),
    ('app.repetido_se_retiro(boolean,text,uuid,text[])', '{}'),
    ('app.repetido_ya_no(boolean,uuid,timestamptz)', '{}'),
    ('app.serie_de_pendiente(uuid, uuid)', '{}'),
    ('app.serie_resumen(public.pendiente_series)', '{}'),
    ('app.serie_cadena_de_pendiente(uuid, uuid)', '{}'),
    -- Decisiones del piso (0602): las series vuelven al deshacer el egreso; «visto» del asignado.
    ('app.series_vuelven_al_deshacer(public.estancias, timestamptz)', '{}'),
    -- 1313: lo cerró el egreso (su marca, no el texto de la nota).
    ('app.lo_cerro_el_egreso(public.pendientes, timestamptz)', '{}'),
    ('app.fn_asignados_vistos(uuid[])', '{authenticated}'),
    -- Resultados en completados (0630, t1): lecturas invoker del historial y su enlace.
    ('app.resultados_ligados_desde()', '{authenticated}'),
    ('app.tipos_con_resultado_de_laboratorio()', '{authenticated}'),
    ('app.resultado_anotar(uuid, text, uuid)', '{}'),
    ('app.bateria_resultado_json(public.baterias_laboratorio)', '{authenticated}'),
    ('app.bateria_sirve_a(public.baterias_laboratorio, public.tipo_pendiente)', '{authenticated}'),
    ('app.resultado_de_pendiente(public.pendientes)', '{authenticated}'),
    ('app.resultado_de_pendiente_id(uuid, uuid)', '{}'),
    ('app.ultimo_pase_de(uuid, timestamptz)', '{authenticated}'),
    -- Evolución de fotos y espacio para fotos (0660, f1).
    ('app.evolucion_de_fotos(uuid)', '{authenticated}'),
    ('app.fn_configurar_cuota_adjuntos(integer, integer)', '{authenticated}'),
    ('app.cuota_de_fabrica_al_dia()', '{}'),
    -- Resultado agregado después al laboratorio especial (0671, g1).
    ('app.fn_agregar_resultado_pendiente(uuid, text, uuid)', '{authenticated}'),
    -- 1501: cuántos paquetes llegaron de los donadores.
    ('app.pendiente_donadores_solo_se_anula()', '{}'),
    ('app.donadores_cuenta(uuid, uuid)', '{authenticated}'),
    ('app.donadores_de_pacientes(uuid[])', '{authenticated}'),
    ('app.fn_registrar_donadores(uuid, integer, text, uuid, uuid)', '{authenticated}'),
    ('app.fn_deshacer_donadores(uuid)', '{authenticated}'),
    -- Fuera de la unidad (0166).
    -- Se guarda o se libera su cama (0191–0192).
    ('app.fn_sale_de_unidad(uuid, text, public.motivo_salida_unidad, text, timestamptz, uuid, boolean, text, jsonb)', '{authenticated}'),
    ('app.fn_regreso_a_unidad(uuid, timestamptz, uuid, text, boolean, jsonb)', '{authenticated}'),
    ('app.fn_liberar_cama_fuera(uuid, uuid, text, jsonb)', '{authenticated}'),
    ('app.fn_deshacer_liberar_cama(uuid)', '{authenticated}'),
    ('app.fuera_sin_cama(public.estancias)', '{authenticated,service_role}'),
    ('app.salida_tomar_cama(public.estancias, text, text)', '{}'),
    ('app.camas_apartadas(uuid)', '{}'),
    ('app.zona_horaria_servicio(uuid)', '{}'),
    ('app.ultimo_hecho_de_estancia(public.estancias)', '{}'),  -- 0253: interna del disparador del egreso
    -- Espera de cama en Urgencias (0193).
    ('app.fn_espera_cama(uuid, text, timestamptz, boolean, text, jsonb, uuid)', '{authenticated}'),
    ('app.fn_configurar_alerta_espera_cama(integer)', '{authenticated}'),
    ('app.espera_cama_json(public.esperas_de_cama)', '{authenticated}'),
    ('app.espera_cama_abierta_json(public.estancias)', '{authenticated}'),
    ('app.umbral_espera_cama(uuid)', '{authenticated,service_role}'),
    ('app.llegada_urgencias(public.estancias)', '{authenticated}'),
    ('app.llegada_urgencias_aproximada(public.estancias)', '{authenticated}'),
    ('app.sincronizar_espera_cama(uuid, timestamptz, timestamptz, text)', '{}'),
    -- Esperas de cama por tramo, con origen; base de la llegada en todo ingreso (0242).
    ('app.espera_inicio(public.esperas_de_cama)', '{authenticated}'),
    ('app.espera_tiempo_fuera(public.esperas_de_cama)', '{authenticated}'),
    ('app.espera_duracion(public.esperas_de_cama)', '{authenticated}'),
    ('app.registrar_llegada_urgencias(uuid, timestamptz, boolean)', '{}'),
    -- Zona de la unidad (0240, 0245), umbral oficial (0241), ocupación única (0243), foto diaria (0244).
    ('app.fecha_local(timestamptz, text)', '{authenticated,service_role}'),
    ('app.zona_horaria_de_fabrica()', '{authenticated,service_role}'),
    ('app.zona_horaria_sesion()', '{authenticated,service_role}'),
    ('app.umbral_indicador_espera_urgencias(uuid)', '{authenticated,service_role}'),
    ('app.ocupacion_cuenta_a_cargo_de_otro()', '{authenticated,service_role}'),
    ('app.ocupacion_en(uuid, timestamptz)', '{authenticated,service_role}'),
    ('app.guardar_foto_ocupacion(uuid, date, boolean)', '{}'),
    ('app.tomar_fotos_ocupacion_servicio(uuid)', '{}'),
    ('app.tomar_fotos_ocupacion()', '{}'),
    ('app.fn_reconstruir_fotos_ocupacion(date, date)', '{authenticated}'),
    ('app.servicio_de_tarea()', '{}'),
    ('app.congelar_censo(uuid)', '{}'),
    ('app.tomar_censo_diario_servicio(uuid)', '{}'),
    ('app.tomar_censos_diarios()', '{}'),
    -- Copia guardada de la programación (1470).
    ('app.ms_dias(jsonb, date, date)', '{}'),
    ('app.mesa_dias(jsonb, date, date, jsonb)', '{}'),
    ('app.copia_alergias(uuid, uuid[])', '{}'),
    ('app.copia_ve(jsonb, jsonb)', '{}'),
    ('app.copia_cirugias(jsonb)', '{}'),
    ('app.copia_contexto(uuid, uuid)', '{}'),
    ('app.guardar_programacion_del_servicio(uuid, timestamptz)', '{}'),
    ('app.guardar_colegiada(uuid, timestamptz)', '{}'),
    ('app.guardar_colegiadas_de_la_unidad(uuid, timestamptz)', '{}'),
    ('app.guardar_programaciones(timestamptz)', '{}'),
    ('app.colegiada_guardada(uuid)', '{authenticated}'),
    -- Exportar, depurar y límite del historial de censos (0691, m1).
    ('app.bytes_de_censo(public.censos_diarios)', '{}'),
    ('app.limite_censos_mb(uuid)', '{}'),
    ('app.fn_configurar_limite_censos(integer)', '{authenticated}'),
    ('app.almacenamiento_censos()', '{authenticated}'),
    ('app.cobertura_censos(uuid, date, date)', '{}'),
    ('app.meses_de_censos()', '{authenticated}'),
    ('app.fn_registrar_exportacion_censos(date, date, timestamptz)', '{authenticated}'),
    ('app.periodo_de_depuracion(uuid, integer, integer)', '{}'),
    ('app.depuracion_censos_posible(integer, integer)', '{authenticated}'),
    ('app.pin_cuenta_comprobar(public.personal, bytea, text, text)', '{}'),
    ('app.fn_depurar_censos(integer, integer, text, text, bytea, text)', '{authenticated}'),
    ('app.fn_deshacer_salida_unidad(uuid, text)', '{authenticated}'),
    ('app.fn_configurar_alerta_fuera(integer)', '{authenticated}'),
    ('app.salida_unidad_json(public.salidas_de_unidad)', '{authenticated}'),
    ('app.fuera_de_unidad_json(public.estancias)', '{authenticated}'),
    ('app.salidas_de_unidad_json(public.estancias)', '{authenticated}'),
    -- Tipo de hospital y orden de las columnas del censo (0205–0206).
    ('app.nivel_de_tipo_hospital(public.tipo_hospital)', '{authenticated,service_role}'),
    ('app.umbral_urgencias_por_tipo(uuid)', '{authenticated,service_role}'),
    ('app.tipo_hospital_servicio(uuid)', '{authenticated,service_role}'),
    ('app.fn_elegir_tipo_hospital(public.tipo_hospital, jsonb, uuid, integer)', '{authenticated}'),
    ('app.columnas_censo_fabrica()', '{authenticated,service_role}'),
    ('app.fn_ordenar_columnas_censo(text[])', '{authenticated}'),
    -- Columnas del censo prendidas o apagadas para el servicio (0218).
    ('app.columnas_censo_apagadas_fabrica()', '{authenticated,service_role}'),
    ('app.fn_apagar_columnas_censo(text[])', '{authenticated}'),
    -- Vigencia de laboratorios, programación en el tablero y hoja con valores (0155–0157).
    ('app.lab_dias_restantes(timestamptz, integer, timestamptz)', '{authenticated,service_role}'),
    ('app.vigencia_aplica(public.estancias)', '{authenticated,service_role}'),
    ('app.vigencia_labs(public.estancias)', '{authenticated,service_role}'),
    ('app.texto_labs_vencidos(jsonb)', '{authenticated,service_role}'),
    ('app.fn_configurar_vigencia_labs(integer)', '{authenticated}'),
    ('app.vencer_laboratorios(uuid)', '{}'),
    -- El censo en un paso (0230): las reglas con lo ya leído las ejecuta quien ejecutaba la
    -- función de siempre que las envuelve; censo_filas y censo_reglas, como censo_fila.
    ('app.censo_filas(uuid[])', '{authenticated}'),
    ('app.censo_reglas(uuid[])', '{authenticated}'),
    -- Lecturas ligeras (1542 y 1543): la regla con lo ya leído. Ninguna es security definer; las cuida la RLS de quien llama.
    ('app.bateria_resultado_con(public.baterias_laboratorio, jsonb)', '{authenticated}'),
    ('app.config_labs_con(jsonb, jsonb)', '{authenticated,service_role}'),
    ('app.dias_estancia_en(public.estancias, text)', '{authenticated}'),
    ('app.estancia_operada_fila(public.estancias)', '{authenticated}'),
    ('app.instantes_deshechos_fila(uuid)', '{authenticated}'),
    ('app.labs_alterados_json(jsonb, jsonb)', '{authenticated,service_role}'),
    ('app.labs_ultimos_de(uuid[])', '{authenticated}'),
    ('app.llegada_urgencias_fila(public.estancias)', '{authenticated}'),
    ('app.programar_directo_fila(public.estancias)', '{authenticated}'),
    ('app.programar_directo_json(public.estancias, public.programaciones_directas)', '{authenticated}'),
    ('app.protocolo_con(public.estancias, jsonb, jsonb, jsonb)', '{authenticated}'),
    ('app.protocolo_detalle_con(public.estancias, jsonb, text[], jsonb)', '{authenticated,service_role}'),
    ('app.protocolo_detenciones_fila(public.estancias)', '{authenticated,service_role}'),
    ('app.protocolo_excepcion_fila(public.estancias)', '{authenticated}'),
    ('app.protocolo_excepcion_json(public.estancias, public.protocolo_excepciones, jsonb)', '{authenticated}'),
    ('app.protocolo_juicio_con(public.estancias, jsonb, jsonb, jsonb, jsonb)', '{authenticated}'),
    ('app.puede_no_aplica_con(public.pendientes, boolean, boolean, uuid, boolean)', '{authenticated}'),
    ('app.resultado_de_pendiente_con(public.pendientes, jsonb)', '{authenticated}'),
    ('app.semaforo_con(public.estancias, jsonb, jsonb, jsonb, jsonb, jsonb, text[], jsonb)', '{authenticated,service_role}'),
    ('app.urgencia_de_fila(uuid)', '{authenticated,service_role}'),
    ('app.valoraciones_que_faltan_fila(public.estancias)', '{authenticated,service_role}'),
    ('app.vpa_exigida_con(public.estancias, jsonb, jsonb)', '{authenticated}'),
    ('app.vigencia_aplica_de(public.estancias, boolean)', '{authenticated,service_role}'),
    ('app.vigencia_labs_de(public.estancias, jsonb, jsonb, boolean)', '{authenticated,service_role}'),
    ('app.semaforo_de(public.estancias, jsonb, jsonb, jsonb, jsonb, jsonb, text[])', '{authenticated,service_role}'),
    ('app.avisos_de(jsonb, jsonb, jsonb, jsonb)', '{authenticated,service_role}'),
    ('app.cirugia_hb_control_de(public.cirugias, jsonb)', '{authenticated,service_role}'),
    ('app.protocolo_de(public.estancias, jsonb, text[])', '{authenticated}'),
    ('app.programar_json_de(public.estancias, jsonb)', '{authenticated}'),
    ('app.programar_condicion_con(public.pendientes, public.estancias, jsonb)', '{authenticated}'),
    ('app.puede_anular_ingreso_de(public.estancias, boolean, uuid, uuid)', '{authenticated}'),
    ('app.puede_anular_pendiente_de(public.pendientes, boolean, uuid)', '{authenticated}'),
    ('app.pendiente_anulable_hasta_de(public.pendientes, boolean, uuid)', '{authenticated}'),
    ('app.pendiente_nuevo_de(public.pendientes, uuid)', '{authenticated}'),
    ('app.bateria_tiene_valores(uuid)', '{}'),
    -- Apariencia por persona (0130).
    ('app.fn_mi_apariencia()', '{authenticated}'),
    ('app.fn_guardar_apariencia(text, integer, text)', '{authenticated}'),
    ('app.persona_apariencia()', '{}'),
    -- «Mi vista» del censo (0290): solo presentación, por persona y servicio.
    ('app.vista_censo_valida(jsonb)', '{authenticated,service_role}'),
    ('app.fn_mi_vista_censo()', '{authenticated}'),
    ('app.fn_guardar_vista_censo(jsonb)', '{authenticated}'),
    ('app.fn_guardar_pestana_censo(text)', '{authenticated}'),
    ('app.persona_vista_censo(uuid)', '{}'),
    -- Estilo del censo impreso: el de la jefatura y el de cada persona (0360).
    ('app.impreso_censo_valido(jsonb)', '{authenticated,service_role}'),
    ('app.impreso_censo_fabrica()', '{authenticated,service_role}'),
    ('app.fn_impreso_censo()', '{authenticated}'),
    ('app.fn_configurar_impreso_censo(jsonb)', '{authenticated}'),
    ('app.fn_guardar_impreso_censo(jsonb)', '{authenticated}'),
    -- Filas del impreso por pestaña, de cada persona (0430).
    ('app.impreso_filas_valido(jsonb)', '{authenticated,service_role}'),
    ('app.fn_guardar_filas_impreso(jsonb)', '{authenticated}'),
    -- Identidad de la unidad: textos y logos del servicio (0390).
    ('app.renglon_identidad_valido(jsonb, integer)', '{authenticated,service_role}'),
    ('app.identidad_textos_validos(jsonb)', '{authenticated,service_role}'),
    ('app.ruta_logo_valida(uuid, text, text)', '{authenticated,service_role}'),
    ('app.limite_bytes_logo()', '{authenticated,service_role}'),
    ('app.fn_identidad()', '{authenticated}'),
    ('app.fn_configurar_identidad(jsonb, jsonb, uuid)', '{authenticated}'),
    ('app.fn_registrar_logo(text, text)', '{authenticated}'),
    ('app.fn_quitar_logo(text)', '{authenticated}'),
    ('app.puede_leer_logo(text)', '{authenticated}'),
    ('app.puede_subir_logo(text)', '{authenticated}'),
    ('app.configurar_almacenamiento_identidad()', '{}'),
    -- Formatos imprimibles: hojas emitidas, catálogos y lo que se precarga (0391).
    ('app.formatos_imprimibles()', '{authenticated,service_role}'),
    ('app.formatos_de_pendiente(public.tipo_pendiente)', '{authenticated,service_role}'),
    ('app.llaves_contenido_formato(text)', '{authenticated,service_role}'),
    ('app.contenido_formato_valido(text, jsonb)', '{authenticated,service_role}'),
    ('app.formatos_config_fabrica()', '{authenticated,service_role}'),
    ('app.formatos_config_valida(jsonb)', '{authenticated,service_role}'),
    ('app.fn_formatos_config()', '{authenticated}'),
    ('app.fn_configurar_formatos(jsonb, jsonb, uuid)', '{authenticated}'),
    ('app.fn_emitir_formato(uuid, text, jsonb, uuid, uuid, boolean)', '{authenticated}'),
    ('app.fn_reimprimir_formato(uuid, uuid)', '{authenticated}'),
    ('app.fn_formatos_de_estancia(uuid)', '{authenticated}'),
    ('app.persona_de_formato(uuid, uuid)', '{}'),
    -- A nombre de quién sale cada formato (1503).
    ('app.jefatura_de_hoy(uuid)', '{}'),
    ('app.firma_ese_dia(uuid, uuid, date)', '{}'),
    ('app.firma_de_formato(uuid, uuid, uuid)', '{}'),
    ('app.firma_de_hoja(uuid, uuid)', '{}'),
    ('app.fn_firma_de_hoja(uuid)', '{authenticated}'),
    ('app.autoriza_de_formato(uuid)', '{}'),
    ('app.guardado_en_hoja(uuid, uuid, boolean)', '{}'),
    ('app.autoriza_de_hoja(uuid, uuid)', '{}'),
    ('app.fn_autoriza_de_hoja(uuid)', '{authenticated}'),
    ('app.fn_datos_formato(uuid)', '{authenticated}'),
    -- Pendientes que pide el médico de base y su asignación a un residente (0352).
    ('app.crear_pendiente_manual(uuid, public.tipo_pendiente, text, jsonb, uuid)', '{}'),
    ('app.fn_pedir_pendiente(uuid, public.tipo_pendiente, text, uuid, uuid, jsonb)', '{authenticated}'),
    ('app.asignaciones_de_pendientes()', '{authenticated}'),
    -- Prioritarios del jefe (0380): el jefe marca, dirige y quita; el residente toma, dice «no se
    -- pudo» y da «Enterado»; la lectura con hora inyectada no la ejecuta nadie de la app.
    ('app.prioridad_ajustes()', '{authenticated}'),
    ('app.prioridad_ronda(timestamptz, timestamptz)', '{authenticated}'),
    ('app.fn_prioridad_marcar(uuid, text, uuid, uuid)', '{authenticated}'),
    ('app.fn_pendiente_prioritario_crear(uuid, public.tipo_pendiente, text, text, uuid, uuid, jsonb)', '{authenticated}'),
    ('app.fn_prioridad_dirigir(uuid, uuid)', '{authenticated}'),
    ('app.fn_prioridad_reintentar(uuid)', '{authenticated}'),
    ('app.fn_prioridad_retirar(uuid)', '{authenticated}'),
    ('app.fn_prioridad_tomar(uuid)', '{authenticated}'),
    ('app.fn_prioridad_no_se_pudo(uuid, text, text)', '{authenticated}'),
    ('app.fn_prioridad_enterado(jsonb)', '{authenticated}'),
    ('app.modo_ajustes()', '{authenticated}'),
    ('app.fn_modo_tomar(uuid[], uuid)', '{authenticated}'),
    ('app.fn_modo_soltar(uuid[])', '{authenticated}'),
    ('app.fn_modo_aplazar(uuid[], text, text, text, uuid)', '{authenticated}'),
    ('app.fn_modo_latido(text)', '{authenticated}'),
    ('app.modo_version()', '{authenticated}'),
    ('app.modo_estado()', '{authenticated}'),
    ('app.modo_exigir_residente(uuid)', '{}'),
    ('app.modo_toma_caduca(uuid, public.pendiente_tomas)', '{}'),
    ('app.modo_sellar_caducas(uuid, uuid[])', '{}'),
    ('app.modo_avanzar_tandas(uuid, uuid[])', '{}'),
    ('app.prioritarios()', '{authenticated}'),
    ('app.prioritarios_del_jefe()', '{authenticated}'),
    ('app.prioritarios_version()', '{authenticated}'),
    ('app.prioritarios_en(timestamptz, boolean)', '{}'),
    ('app.residente_activo(uuid, uuid)', '{}'),
    ('app.exigir_jefe_prioritarios()', '{}'),
    ('app.prioridad_tomar_fila(uuid, uuid)', '{}'),
    ('app.toma_vigente(uuid, uuid)', '{}'),
    ('app.prioridad_asignar(uuid, uuid, uuid, uuid)', '{}'),
    ('app.prioridad_marcar(uuid, uuid, text, uuid, boolean, uuid)', '{}'),
    -- Pendientes que cierran su ciclo con un formato (0401): pedir → recabar, quién completa y asignar.
    ('app.tipos_de_solicitud()', '{authenticated,service_role}'),
    ('app.pendiente_de_solicitud(public.tipo_pendiente)', '{authenticated,service_role}'),
    ('app.tipos_de_laboratorio_con_resultado()', '{authenticated,service_role}'),
    ('app.exigir_quien_completa()', '{}'),
    ('app.puedo_completar()', '{authenticated}'),
    ('app.registrar_solicitud(public.pendientes, text, uuid, integer, uuid)', '{}'),
    ('app.fn_pendiente_solicitar(uuid, uuid)', '{authenticated}'),
    -- La solicitud cuenta como impresa cuando la hoja salió (0540).
    ('app.fn_marcar_solicitud_impresa(uuid, uuid)', '{authenticated}'),
    ('app.formato_de_primer_tiempo(public.pendientes)', '{}'),
    ('app.fn_asignar_pendiente(uuid, uuid, uuid)', '{authenticated}'),
    ('app.solicitudes_de_pendientes()', '{authenticated}'),
    -- 0421: candado de alta con el protocolo abierto.
    ('app.fn_se_va_sin_operarse(uuid, text)', '{authenticated}'),
    ('app.fn_deshacer_sin_operarse(uuid)', '{authenticated}'),
    ('app.tipos_protocolo()', '{}'),
    ('app.protocolo_pendiente(public.estancias)', '{}'),
    ('app.texto_sin_cirugia(text)', '{}'),
    -- 0422: estados automáticos (la regla al leer, la usan lecturas invoker).
    ('app.horas_demora_alta(jsonb)', '{authenticated,service_role}'),
    ('app.alta_demorada_desde(public.estado_estancia, timestamptz, timestamptz, numeric, timestamptz)', '{authenticated,service_role}'),
    ('app.estado_vigente(public.estado_estancia, timestamptz, timestamptz, numeric, timestamptz)', '{authenticated,service_role}'),
    -- Nadie: las llaman funciones security definer o solo el dueño.
    ('app.fecha_bitacora(timestamptz)', '{}'),
    ('app.motivo_a_la_vista(uuid)', '{}'),
    ('app.motivo_choque(uuid, text, text)', '{}'),
    ('app.actualizacion_repetida(uuid, uuid, public.valor_actualizacion, text, text, text, boolean)', '{}'),
    ('app.plantillas_mensaje()', '{}'),
    ('app.renderizar_mensaje(text, jsonb)', '{}'),
    ('app.valor_variable_valido(text, jsonb)', '{}'),
    ('app.mensajes_max_intentos()', '{}'),
    ('app.espera_reintento(integer)', '{}'),
    ('auditoria.contexto()', '{}'),
    ('auditoria.hash_fila(auditoria.cambios)', '{}'),
    ('auditoria.quitar(text[], text[])', '{}'),
    ('auditoria.uuid_seguro(text)', '{}'),
    ('auditoria.ip_segura(text)', '{}'),
    ('auditoria.columnas_reservadas()', '{}'),
    ('auditoria.activar(regclass, text[], text[])', '{}'),
    -- Acceso, base (0800): hoy en la zona de la unidad, código del hospital y contrato con Quirófano.
    ('app.hoy_del_servicio(uuid)', '{}'),
    ('app.unidad_de_codigo(text)', '{service_role}'),
    ('app.contexto_acceso()', '{authenticated}'),
    ('app.unidad_de_acceso()', '{authenticated}'),
    ('app.servicio_colegiada()', '{authenticated}'),
    ('app.es_moderador()', '{authenticated}'),
    ('app.fn_alta_colegiada_en_bloque(jsonb)', '{authenticated}'),
    -- Acceso, arreglos (0801): cerrar equipos (jefatura) y la tarea diaria servicio por servicio.
    ('app.fn_cerrar_equipos_de(uuid)', '{authenticated}'),
    ('app.mantener_accesos_servicio(uuid)', '{}'),
    -- Acceso, PIN de 6 con prehash (0802): comprobación interna, tope del hospital y búsquedas.
    ('app.hash_pin_ficticio()', '{}'),
    ('app.pin_v1_vigente(uuid)', '{}'),
    ('app.tope_hospital_vigente(uuid)', '{}'),
    ('app.tope_hospital_contar(uuid)', '{}'),
    ('app.comprobar_pin(uuid, text, text, text, boolean)', '{}'),
    ('app.fn_desbloquear_con_pin(text, text)', '{authenticated}'),
    ('app.fn_desbloquear_piso(uuid, text, text)', '{authenticated}'),
    ('app.palabras_de_busqueda(text)', '{}'),
    ('app.nombre_coincide(text, text[])', '{}'),
    ('app.buscar_en_piso(text)', '{authenticated}'),
    ('app.buscar_personas(text, text, bytea)', '{service_role}'),
    -- Acceso, sesiones por persona y boletos (0803): entrada con nombre + PIN en equipo nuevo.
    ('app.entrar_con_pin(text, uuid, text, bytea, text, inet)', '{service_role}'),
    ('app.canjear_boleto(text, uuid, boolean, bytea)', '{service_role}'),
    ('app.fn_recordar_este_equipo()', '{authenticated}'),
    -- Acceso, passkeys por persona y olvido con huella (0804).
    ('app.manejador_webauthn(uuid)', '{service_role}'),
    ('app.persona_de_credencial(text, text)', '{service_role}'),
    ('app.entrar_con_passkey(text, text, bigint, bytea, text, inet)', '{service_role}'),
    ('app.passkey_para_olvido(text, uuid, bigint)', '{service_role}'),
    ('app.fn_olvide_con_passkey(text)', '{authenticated}'),
    -- Acceso, códigos de alta y de PIN, alta en bloque (0805).
    ('app.emitir_boleto(uuid, text, bytea, text, inet, uuid)', '{}'),
    ('app.nombre_normalizado(text)', '{}'),
    ('app.persona_para_codigo(uuid, uuid, uuid)', '{}'),
    ('app.tiene_pin_v2(uuid)', '{}'),
    ('app.guardar_codigo(public.personal, text, bytea, uuid)', '{}'),
    ('app.intento_de_codigo(uuid, bytea, bytea)', '{}'),
    ('app.fn_nuevo_codigo_alta(uuid, bytea)', '{authenticated}'),
    ('app.fn_dar_codigo_pin(uuid, bytea)', '{authenticated}'),
    ('app.fn_anular_codigo(uuid)', '{authenticated}'),
    -- 0816: fn_agregar_personas con teléfonos; revisar/canjear con la persona.
    ('app.fn_agregar_personas(text[], bytea[], text, date, text[])', '{authenticated}'),
    ('app.revisar_codigo(text, uuid, bytea, bytea)', '{service_role}'),
    ('app.canjear_codigo(text, uuid, bytea, bytea, text, inet)', '{service_role}'),
    -- Acceso, «Mi acceso» (0806): mis equipos, cerrar uno o todos, cambiar PIN, quitar huella.
    ('app.mis_equipos()', '{authenticated}'),
    ('app.fn_cerrar_mi_equipo(uuid)', '{authenticated}'),
    ('app.fn_cerrar_todos_mis_accesos()', '{authenticated}'),
    ('app.fn_cambiar_pin(text, text)', '{authenticated}'),
    ('app.fn_quitar_huella_aqui()', '{authenticated}'),
    -- Acceso, lecturas de Jefatura › Accesos (0807).
    ('app.accesos_del_servicio()', '{authenticated}'),
    ('app.resumen_accesos_del_servicio()', '{authenticated}'),
    ('app.revisar_personas_nuevas(text[])', '{authenticated}'),
    -- Acceso, transición desde los enlaces personales (0808).
    ('app.enlaces_hasta(uuid)', '{}'),
    ('app.transicion_vigente(uuid)', '{}'),
    ('app.enlace_apagado(text)', '{service_role}'),
    ('app.mi_transicion()', '{authenticated}'),
    ('app.fn_migrar_mi_equipo()', '{authenticated}'),
    -- 0809: foto de perfil (bucket privado «perfiles»; sube solo el servidor a la ruta reservada).
    ('app.limite_bytes_foto_perfil()', '{}'),
    ('app.foto_obligatoria(public.tipo_personal)', '{}'),
    ('app.ruta_foto_perfil(uuid, uuid, uuid, uuid)', '{}'),
    ('app.persona_de_mi_foto()', '{}'),
    ('app.fn_reservar_foto()', '{authenticated}'),
    ('app.fn_confirmar_foto(uuid)', '{authenticated}'),
    ('app.fn_quitar_mi_foto()', '{authenticated}'),
    ('app.fn_quitar_foto(uuid)', '{authenticated}'),
    ('app.mi_foto()', '{authenticated}'),
    ('app.fotos_de(uuid[])', '{authenticated}'),
    ('app.puede_leer_foto(text)', '{authenticated}'),
    ('app.configurar_almacenamiento_perfiles()', '{}'),
    -- 0810 · Acceso: colegiada, moderador y contrato v2 (las del contrato ya están en 0800).
    ('app.anfitrion_de(uuid)', '{}'),
    ('app.moderador()', '{}'),
    ('app.persona_de_entrada(uuid, uuid)', '{}'),
    ('app.persona_de_la_colegiada(uuid, uuid)', '{}'),
    ('app.exigir_moderador()', '{}'),
    ('app.fn_cambiar_datos_colegiada(uuid, text, text, text, jsonb, uuid)', '{authenticated}'),
    ('app.fn_baja_colegiada(uuid)', '{authenticated}'),
    ('app.fn_estrenar_colegiada()', '{authenticated}'),
    ('app.fn_nombrar_moderador(uuid, uuid)', '{authenticated}'),
    ('app.fn_quitar_moderador(uuid, uuid, bytea, integer, uuid, integer)', '{authenticated}'),
    ('app.fn_alta_moderador(text, uuid)', '{authenticated}'),
    ('app.personas_de_la_colegiada()', '{authenticated}'),
    ('app.moderadores_de_la_colegiada()', '{authenticated}'),
    ('app.fn_puede_instalar_cuenta(uuid)', '{authenticated}'),
    ('app.avisos_de_la_colegiada()', '{authenticated}'),
    ('app.fn_marcar_aviso_colegiada(uuid)', '{authenticated}'),
    ('app.sesion_de_colegiada()', '{}'),  -- disparador del ámbito de la colegiada
    -- 0813 · Acceso: pantalla /colegiada del moderador.
    ('app.candidatos_a_moderador(text)', '{authenticated}'),
    ('app.hospital_de_la_colegiada()', '{authenticated}'),
    -- 0815 · Acceso: rotación de la pimienta (partes del prehash; interna).
    ('app.prehash_partes(text)', '{}'),
    -- 0816 · Acceso: códigos de un solo uso atados a la persona, teléfono y bitácora de envíos.
    ('app.comprobar_codigo(uuid, uuid, bytea)', '{}'),
    ('app.telefono_normalizado(text)', '{}'),
    ('app.telefono_tapado(text)', '{}'),
    ('app.persona_administrada(uuid)', '{}'),
    ('app.guardar_telefono(public.personal, text, uuid)', '{}'),
    ('app.telefonos_de_la_lista(text[], integer, text)', '{}'),
    ('app.telefono_de(uuid)', '{authenticated}'),
    ('app.fn_poner_telefono(uuid, text, jsonb, uuid)', '{authenticated}'),
    ('app.fn_registrar_envio(uuid, text, text, text, text)', '{authenticated}'),
    ('app.fn_actualizar_envio(uuid, text)', '{authenticated}'),
    ('app.envios_de(uuid, uuid, boolean, integer)', '{}'),
    ('app.envios_del_servicio(integer)', '{authenticated}'),
    ('app.envios_de_la_colegiada(integer)', '{authenticated}'),
    -- 0819 · Acceso: grupo «Proveedores» (alta, datos, baja y lista de la jefatura; contrato).
    ('app.proveedor_del_servicio(uuid, uuid, uuid, boolean)', '{}'),
    ('app.exigir_jefatura_de_proveedores()', '{}'),
    ('app.sesion_de_proveedor()', '{}'),  -- disparador del ámbito del proveedor
    ('app.servicio_proveedor()', '{authenticated}'),
    ('app.avisos_del_proveedor()', '{authenticated}'),
    ('app.fn_marcar_aviso_proveedor(uuid)', '{authenticated}'),
    ('app.fn_alta_proveedores_en_bloque(jsonb)', '{authenticated}'),
    ('app.fn_cambiar_datos_proveedor(uuid, text, text, text, jsonb, uuid)', '{authenticated}'),
    ('app.fn_baja_proveedor(uuid)', '{authenticated}'),
    ('app.proveedores_del_servicio()', '{authenticated}'),
    -- 0820 · Acceso: nombre y empresa de los proveedores en Jefatura › Dispositivos.
    ('app.nombres_de_proveedores_con_equipo()', '{authenticated}'),
    -- Acceso, entrada en equipo nuevo (0811): nombre del hospital de la dirección fija.
    ('app.hospital_de_codigo(text)', '{service_role}'),
    -- Acceso, dirección del hospital para la hoja de códigos de Jefatura › Accesos (0812).
    ('app.direccion_del_hospital()', '{authenticated}'),
    -- 1265–1267 · Material: catálogo de claves (texto de búsqueda en columnas generadas, lecturas
    -- para jefe, personal y quirófano; edición y equivalencias solo de la jefatura).
    ('app.texto_material(text, text[])', '{authenticated,service_role}'),
    ('app.clave_material_canonica(text)', '{}'),
    ('app.lector_de_material()', '{}'),
    ('app.exigir_jefatura_de_material()', '{}'),
    ('app.categorias_claves_material()', '{authenticated}'),
    ('app.buscar_claves_material(text, text, integer)', '{authenticated}'),
    ('app.clave_material(text)', '{authenticated}'),
    ('app.fn_editar_clave_material(text, text, text[], boolean, integer, jsonb, uuid)', '{authenticated}'),
    ('app.fn_marcar_equivalencia(text, text, text, jsonb, uuid)', '{authenticated}'),
    -- 1485 · Material: claves propias del servicio (el catálogo de cada servicio, interno; avisar de parecidas, agregar, deshacer y
    -- su ficha, solo de la jefatura).
    ('app.clave_de_material(text)', '{}'),
    ('app.clave_material_comparable(text)', '{authenticated,service_role}'),
    ('app.catalogo_material(uuid)', '{}'),
    ('app.parecidas_a_clave_material(uuid, text, text)', '{}'),
    ('app.claves_parecidas_material(text, text)', '{authenticated}'),
    ('app.fn_agregar_clave_propia(text, text, text[], uuid)', '{authenticated}'),
    ('app.fn_deshacer_clave_propia(text)', '{authenticated}'),
    ('app.clave_propia_material(text)', '{authenticated}'),
    -- 1271–1273 · Material: sistemas de osteosíntesis y juegos completos (comparar nombres y
    -- prefijos CIE-9 en columnas generadas y CHECK; siembra interna por servicio; lecturas para
    -- jefe, personal y quirófano; escrituras solo de la jefatura).
    ('app.nombre_material_comparable(text)', '{authenticated,service_role}'),
    ('app.medida_material_comparable(text)', '{authenticated,service_role}'),
    ('app.prefijos_cie9_validos(text[])', '{authenticated,service_role}'),
    ('app.sembrar_sistemas_material(uuid)', '{}'),
    ('app.renglon_de_texto(text)', '{}'),
    ('app.prefijos_cie9_de(text[])', '{}'),
    ('app.sistemas_material(text, text)', '{authenticated}'),
    ('app.sistema_material(uuid)', '{authenticated}'),
    ('app.regiones_sistemas_material()', '{authenticated}'),
    ('app.juegos_material()', '{authenticated}'),
    ('app.fn_guardar_sistema_material(uuid, text, text, text, jsonb, text[], integer, jsonb, uuid)', '{authenticated}'),
    ('app.fn_activar_sistema_material(uuid, boolean, integer, jsonb, uuid)', '{authenticated}'),
    ('app.fn_guardar_juego_material(uuid, text, text[], integer, jsonb, uuid)', '{authenticated}'),
    -- 1268–1269 · Material: proveedores y contratos a mano (piezas internas sin conceder; todo,
    -- lecturas incluidas, solo de la jefatura: hay precios).
    ('app.estado_contrato_material(public.contratos_material, date)', '{}'),
    ('app.contratos_de_claves_en(uuid, date)', '{}'),
    ('app.recalcular_vigencias_contrato(uuid)', '{}'),
    ('app.choques_contrato_material(uuid, uuid, uuid, date, date, text[], text[])', '{}'),
    ('app.validar_contrato_material(uuid, uuid, text, integer, date, date, text, numeric, numeric)', '{}'),
    ('app.poner_grupos_contrato_material(public.personal, uuid, jsonb)', '{}'),
    ('app.contrato_para_cambiar(public.personal, uuid, integer)', '{}'),
    ('app.guardar_empresa_material(public.personal, uuid, text, text, text, text, integer)', '{}'),
    ('app.empresas_proveedoras()', '{authenticated}'),
    ('app.empresa_proveedora(uuid)', '{authenticated}'),
    ('app.grupo_contrato_material(uuid)', '{authenticated}'),
    ('app.grupos_material_disponibles(date, date, uuid)', '{authenticated}'),
    ('app.claves_contratadas_material(date)', '{authenticated}'),
    ('app.reparto_sistemas_material(date)', '{authenticated}'),
    ('app.fn_agregar_contrato_material(uuid, jsonb, jsonb, jsonb, uuid)', '{authenticated}'),
    ('app.fn_guardar_empresa_proveedora(uuid, text, text, text, text, integer, jsonb, uuid)', '{authenticated}'),
    ('app.fn_guardar_contrato_material(uuid, text, integer, date, date, text, numeric, numeric, integer, jsonb, uuid)', '{authenticated}'),
    ('app.fn_agregar_grupos_contrato(uuid, jsonb, integer, uuid)', '{authenticated}'),
    ('app.fn_quitar_grupo_contrato(uuid, integer, jsonb, uuid)', '{authenticated}'),
    ('app.fn_mover_clave_contrato(uuid, uuid, integer, jsonb, uuid)', '{authenticated}'),
    ('app.fn_poner_precio_contrato(uuid, numeric, integer, jsonb, uuid)', '{authenticated}'),
    ('app.fn_anotar_extension_contrato(uuid, date, numeric, text, uuid)', '{authenticated}'),
    -- 1357 · Material: los guardados de contratos revisan dato por dato.
    ('app.fn_ligar_proveedor_material(uuid, uuid, jsonb, uuid)', '{authenticated}'),
    ('app.datos_tocados(jsonb, jsonb)', '{}'),
    ('app.material_revisar_repetido(text, uuid, jsonb, jsonb, jsonb, jsonb)', '{}'),
    ('app.contrato_apartado(public.personal, uuid, integer, boolean)', '{}'),
    -- 1387 · Material: si una carga de Excel cambió algo.
    ('app.carga_excel_cambio(jsonb, jsonb)', '{}'),
    -- 1382 · Material: sistemas, juegos y claves; lo de escribir queda interno.
    ('app.guardar_sistema_material(uuid, text, text, text, jsonb, text[], integer)', '{}'),
    ('app.guardar_juego_material(uuid, text, text[], integer)', '{}'),
    ('app.guardar_clave_material(text, text, text[], boolean, integer)', '{}'),
    ('app.mezclar_renglones_material(jsonb, jsonb, jsonb, boolean, boolean)', '{}'),
    ('app.nombres_como_renglones(text[])', '{}'),
    ('app.clave_material_reemplazo(uuid, text, public.claves_material, integer)', '{}'),
    ('app.choque_de_renglones(text, jsonb)', '{}'),
    ('app.material_sigue_igual(jsonb, integer, text)', '{}'),
    ('app.clave_de_contrato_repetida(jsonb, public.contrato_claves, integer, jsonb, boolean, date)', '{}'),
    ('app.fn_anular_extension_contrato(uuid, integer)', '{authenticated}'),
    -- 1280–1281 · Material: resolver el proveedor y aviso de cambio de proveedor (internas: las
    -- llaman las funciones security definer de Quirófano y los disparadores; nadie de la app).
    ('app.claves_pedidas_material(text[])', '{}'),
    ('app.proveedores_de_claves(uuid, text[], date)', '{}'),
    ('app.equivalentes_contratadas(uuid, text[], date)', '{}'),
    ('app.claves_de_juego(uuid, uuid)', '{}'),
    ('app.reparto_claves_material(uuid)', '{}'),
    ('app.reparto_material_json(uuid)', '{}'),
    ('app.cambios_de_reparto_material(jsonb, jsonb)', '{}'),
    -- 1276–1278 · Material: subir el Excel del contrato y cotejarlo (comparar textos y el cotejo
    -- son piezas internas sin conceder; todo lo demás, solo de la jefatura: hay precios).
    ('app.ficha_material(text)', '{}'),
    ('app.fichas_material(text)', '{}'),
    ('app.parecido_material(text[], text[])', '{}'),
    ('app.medidas_faltantes_material(text[], text[])', '{}'),
    ('app.un_digito_material(text, text)', '{}'),
    ('app.cotejar_excel_material(public.personal, public.contratos_material, jsonb, jsonb)', '{}'),
    ('app.elementos_cotejo_excel(public.contratos_material)', '{}'),
    ('app.cotejo_excel_material(uuid, jsonb, jsonb)', '{authenticated}'),
    ('app.fn_aplicar_excel_material(uuid, integer, uuid, jsonb, jsonb, jsonb, jsonb)', '{authenticated}'),
    ('app.fn_deshacer_excel_material(uuid, integer)', '{authenticated}'),
    ('app.carga_excel_material(uuid)', '{authenticated}'),
    ('app.cargas_excel_material(uuid)', '{authenticated}'),
    ('app.acomodo_excel_material(uuid)', '{authenticated}'),
    -- 1270, 1274, 1275 y 1282 · Material: desactivar desde la pantalla, prefijos CIE-9 de fábrica
    -- (siembra interna) y el aviso de cambio de proveedor (lectura solo de la jefatura).
    ('app.fn_activar_empresa_proveedora(uuid, boolean, integer, jsonb, uuid)', '{authenticated}'),
    ('app.fn_activar_contrato_material(uuid, boolean, integer, jsonb, uuid)', '{authenticated}'),
    ('app.fn_quitar_clave_contrato(uuid, integer, jsonb, uuid)', '{authenticated}'),
    ('app.fn_reponer_clave_contrato(uuid, integer, jsonb, uuid)', '{authenticated}'),
    ('app.cie9_de_fabrica(text)', '{}'),
    ('app.sembrar_cie9_material(uuid)', '{}'),
    ('app.fn_activar_juego_material(uuid, boolean, integer, jsonb, uuid)', '{authenticated}'),
    ('app.cambios_proveedor_material(uuid)', '{authenticated}'),
    -- 1283–1288 · Material, etapa B: el pedido, el proveedor y el material usado (internas sin
    -- conceder; pedir, leer y registrar, el servicio; marcar a mano y ensayar un contrato, la jefatura;
    -- lo del proveedor, su sesión).
    ('app.material_destino(uuid, uuid, uuid, uuid)', '{}'),
    -- 1318: a un operado no se le pide elegir material (internas).
    ('app.material_salida(public.cirugias)', '{}'),
    ('app.material_desde(public.estancias)', '{}'),
    ('app.material_va_a_otra(public.estancias, timestamptz)', '{}'),
    ('app.material_espera(public.estancias)', '{}'),
    ('app.material_ya_le_tocaba(public.cirugias)', '{}'),
    ('app.material_tomar_paciente(uuid, uuid, uuid)', '{}'),
    ('app.material_espera_a(public.cirugias, public.estancias)', '{}'),
    ('app.material_ya_es_de_otra(public.cirugias, public.estancias)', '{}'),
    ('app.material_al_operar(public.cirugias, uuid)', '{}'),
    ('app.material_cerrar_de_operados(uuid)', '{}'),  -- 1342
    ('app.material_sin_senas_de_otra(public.cirugias)', '{}'),  -- 1342
    ('app.material_al_anular_cierre(uuid, uuid, uuid)', '{}'),  -- 1343
    ('app.material_revivir(public.cirugias)', '{}'),  -- 1343
    ('app.material_apartados(public.cirugias, public.estancias)', '{}'),  -- 1344
    ('app.material_esperan(public.estancias)', '{}'),  -- 1344
    ('app.material_otros(public.cirugias, public.estancias, uuid)', '{}'),  -- 1344
    -- 1387: el pedido, la marca, lo usado y el Excel, con la regla de los guardados (internas; los precios, la jefatura).
    ('app.material_revisar(jsonb, jsonb, jsonb, jsonb, boolean)', '{}'),
    ('app.material_pedido_protegido(uuid, public.solicitudes_material, public.solicitud_material_pedidos, jsonb, text, jsonb, boolean)', '{}'),
    ('app.material_usado_valores(jsonb)', '{}'),
    -- 1413: el pedido de un paciente programado que egresa (internas: las llama Quirófano).
    ('app.material_tomar_cirugia(uuid, uuid, uuid)', '{}'),
    ('app.material_al_quitar_cirugia(uuid)', '{}'),
    ('app.material_al_regresar_cirugia(uuid)', '{}'),
    ('app.material_respuestas_de(uuid, uuid)', '{}'),
    ('app.material_usado_protegido(uuid, public.material_usado, uuid, boolean, jsonb, jsonb, boolean)', '{}'),
    ('app.material_texto_con_fecha(uuid, timestamptz)', '{}'),
    ('app.exigir_contrato_con(uuid, uuid, jsonb)', '{}'),
    ('app.precios_contrato_material(uuid)', '{authenticated}'),
    ('app.material_pedido_de(uuid, uuid)', '{}'),
    ('app.material_cuando(public.solicitudes_material)', '{}'),
    ('app.material_dia_sin_fecha(uuid)', '{}'),
    ('app.material_recalcular(uuid)', '{}'),
    ('app.material_resolver(uuid)', '{}'),
    ('app.material_reconfirmar(uuid, uuid)', '{}'),
    ('app.material_al_dia(uuid)', '{}'),
    ('app.material_texto_corto(text)', '{}'),
    ('app.material_nombre_con_medida(text, text)', '{}'),
    ('app.material_opciones_validas(uuid, uuid, jsonb)', '{}'),
    ('app.material_firma_opcion(uuid, jsonb)', '{}'),
    ('app.material_renglones_de(uuid, uuid)', '{}'),
    ('app.material_poner_opciones(public.solicitudes_material, jsonb, uuid)', '{}'),
    ('app.fn_pedir_material(uuid, uuid, jsonb, text, integer, uuid, jsonb)', '{authenticated}'),
    ('app.material_folio(integer)', '{}'),
    ('app.material_nota_de_vale(integer)', '{}'),
    ('app.fn_marcar_vale_impreso(uuid, uuid, uuid, jsonb)', '{authenticated}'),
    ('app.fn_quitar_vale_impreso(uuid)', '{authenticated}'),
    ('app.material_impresion_mia(solicitud_material_pedidos)', '{}'),
    ('app.material_firma_del_vale(uuid, jsonb, uuid, uuid)', '{}'),
    ('app.fn_material_no_requiere(uuid, jsonb, uuid)', '{authenticated}'),
    -- 1341: la respuesta del proveedor, clave por clave, y quitar los pendientes de quien no requiere (internas).
    ('app.material_respuesta_protegida(uuid, uuid[], uuid[], text, jsonb, boolean)', '{}'),
    ('app.material_quitar_pendientes(uuid, uuid)', '{}'),
    ('app.material_repetir_no(uuid, uuid)', '{}'),
    ('app.material_estado_de(public.cirugias, public.estancias, public.solicitudes_material)', '{}'),
    -- 1293: quién puede cambiar un pedido (interna; la leen pedido_material y fn_pedir_material).
    ('app.material_motivo_no_cambia(uuid, public.cirugias, public.estancias, public.solicitudes_material)', '{}'),
    ('app.material_sin_confirmar(public.cirugias, date)', '{}'),
    -- 1531 · Piso: los datos del pendiente, cada uno con su tipo. La primera, interna;
    -- la segunda la usan lecturas con la sesión de quien mira.
    ('app.pendiente_datos_de_la_pantalla(jsonb)', '{}'),
    ('app.uuid_o_nulo(text)', '{authenticated}'),
    -- 1295 · Piso: elegir el material y confirmar que llegó. La primera la usa el historial, con la sesión de
    -- quien lo lee; las demás, internas.
    ('app.material_es_llegada(public.pendientes)', '{authenticated}'),
    ('app.material_se_eligio(public.pendientes)', '{}'),
    ('app.material_nace_llegada(public.pendiente_solicitudes, uuid)', '{}'),
    ('app.material_pendiente_de_detencion(uuid, uuid, uuid, uuid)', '{}'),
    ('app.material_nombre_de(uuid, text)', '{}'),
    ('app.pedido_material(uuid, uuid)', '{authenticated}'),
    ('app.estados_material(uuid[], uuid[])', '{authenticated}'),
    ('app.vale_impreso_mio(uuid)', '{authenticated}'),
    ('app.vale_material(uuid, uuid)', '{authenticated}'),
    ('app.fn_marcar_opcion_material(uuid, text, integer, jsonb, uuid)', '{authenticated}'),
    ('app.proveedor_de_la_sesion()', '{}'),
    ('app.material_claves_de_empresa(uuid, uuid, uuid)', '{}'),
    ('app.material_opciones_de_empresa(uuid, uuid, uuid)', '{}'),
    ('app.material_con_fecha_de_empresa(uuid, uuid, uuid, date, date, date)', '{}'),
    ('app.material_paciente_para_proveedor(uuid, uuid)', '{}'),
    ('app.solicitudes_del_proveedor(date, date)', '{authenticated}'),
    ('app.proximos_por_programar()', '{authenticated}'),
    ('app.fn_responder_material(uuid, date, uuid[], uuid[], text, jsonb, uuid)', '{authenticated}'),
    ('app.concentrado_material_proveedor(date)', '{authenticated}'),
    ('app.cirugias_canceladas_del_proveedor()', '{authenticated}'),  -- 1413
    -- 1289 · Material, etapa D: el día y la zona de su hospital, para su página.
    ('app.dia_del_proveedor()', '{authenticated}'),
    ('app.pedidos_que_cambian(text, jsonb)', '{authenticated}'),
    ('app.material_usado_falta(uuid, uuid)', '{}'),
    ('app.material_usado_pendiente()', '{authenticated}'),
    ('app.material_usado_de(uuid)', '{authenticated}'),
    ('app.fn_guardar_material_usado(uuid, jsonb, integer, uuid, jsonb)', '{authenticated}'),
    -- Acceso, auditoría de arranque (0822–0826): dirección al azar, plazo de la transición, clave
    -- equivocada, códigos por vida, frenos por origen y salud. Internas sin grants.
    ('app.agregar_tipos_evento_acceso(text[])', '{}'),
    ('app.codigo_hospital_al_azar()', '{}'),
    ('app.crear_codigo_hospital(uuid)', '{}'),
    ('app.fn_cambiar_direccion_hospital()', '{authenticated}'),
    ('app.iniciar_plazo_transicion(uuid, timestamp with time zone)', '{}'),
    ('app.huella_partes(bytea)', '{}'),
    ('app.contar_desde_el_primero(text, interval)', '{}'),
    ('app.origen_de_ip(inet)', '{}'),
    ('app.sumar_al_minuto(text)', '{}'),
    ('app.cuenta_reciente(text, interval)', '{}'),
    ('app.liberar_frenos_de_persona(uuid, uuid)', '{}'),
    ('app.freno_por_ip(text, integer, interval, boolean)', '{service_role}'),
    ('app.registrar_freno_ip(text, text)', '{service_role}'),
    ('app.fn_quitar_espera_colegiada(uuid)', '{authenticated}'),
    ('app.libre_desde(text, integer)', '{}'),
    ('app.version_de_codigos_nuevos(bytea[], smallint)', '{service_role}'),
    ('app.tarea_de_accesos_programada()', '{}'),
    ('app.salud_acceso()', '{service_role}'),
    ('app.registrar_limite_anonimos(text, text)', '{service_role}'),
    ('app.salud_acceso_del_servicio()', '{authenticated}'),
    -- 1003–1004 · Acceso: registro con un enlace o un QR y bandeja de autorización.
    ('app.crear_invitacion_registro(uuid, uuid)', '{}'),
    ('app.invitacion_vigente_de_codigo(text)', '{}'),
    ('app.invitacion_de_codigo(text)', '{service_role}'),
    ('app.fn_registrar_solicitud(text, uuid, text, text, text, boolean, text, bytea, uuid, text)', '{service_role}'),
    ('app.estado_de_mi_solicitud(text, bytea)', '{service_role}'),
    ('app.fn_retirar_solicitud(text, bytea)', '{service_role}'),
    ('app.jefatura_de_la_sesion()', '{}'),
    ('app.invitacion_de_mi_servicio()', '{authenticated}'),
    ('app.fn_invitacion_recibir(boolean)', '{authenticated}'),
    ('app.fn_cambiar_invitacion()', '{authenticated}'),
    ('app.solicitudes_de_mi_servicio()', '{authenticated}'),
    ('app.fn_autorizar_solicitudes(uuid[], jsonb)', '{authenticated}'),
    -- 1422 · Acceso: autorizar a un residente con su grado, su guardia y su periodo.
    ('app.fn_autorizar_residente(uuid, text, uuid, date, date, jsonb)', '{authenticated}'),
    -- 1434 · Acceso: el fin de la rotación y reactivarla.
    ('app.cierre_de_rotacion(uuid)', '{}'),
    ('app.cierre_de_periodo(uuid, date)', '{}'),
    ('app.sin_empezar(uuid)', '{}'),
    ('app.dentro_de_su_rotacion(uuid)', '{}'),
    ('app.mi_primer_dia()', '{authenticated}'),
    ('app.sigue_en_rotacion(uuid)', '{authenticated,service_role}'),
    ('app.rotaciones_del_servicio()', '{authenticated}'),
    ('app.rotacion_como_esta(residentes)', '{}'),
    ('app.fn_reactivar_rotacion(uuid, date, date, uuid, jsonb, uuid)', '{authenticated}'),
    -- 1436 · Acceso: el cambio de guardia desde las 07:00 siguientes.
    ('app.fn_cambiar_guardia(uuid, uuid, jsonb, uuid, date)', '{authenticated}'),
    -- 1437 · Acceso: el periodo completo de la rotación, desde la ficha.
    ('app.suple_ese_dia(uuid, uuid, date)', '{}'),
    -- 1450 · Agenda: el suplente cuenta solo dentro de su rotación.
    ('app.agenda_visto_de_guardia(uuid, date, jsonb)', '{}'),
    ('app.ausencia_antes_de(uuid, uuid, bigint, text, date)', '{}'),
    ('app.rota_ese_dia(uuid, uuid, date)', '{}'),
    ('app.falto_ese_dia(uuid, uuid, date)', '{}'),
    ('app.fn_cambiar_periodo(uuid, boolean, date, date, jsonb, uuid)', '{authenticated}'),
    ('app.fn_deshacer_reactivacion(uuid, jsonb, uuid)', '{authenticated}'),
    ('app.fn_rechazar_solicitudes(uuid[], jsonb)', '{authenticated}'),
    ('app.mantener_registro_servicio(uuid)', '{}'),
    -- 1101 · Acceso: registro con enlace, la colegiada.
    ('app.servicios_de_registro(text)', '{service_role}'),
    ('app.renglones_de_solicitudes(uuid, uuid, boolean)', '{}'),
    ('app.solicitudes_aparte(uuid)', '{}'),
    ('app.dar_alta_solicitud(privado.solicitudes_acceso, uuid)', '{}'),
    -- Guardados de personas con la regla común (1320–1323).
    ('app.fn_cambiar_rotacion(uuid, boolean, date, jsonb, uuid)', '{authenticated}'),
    ('app.fn_guardar_dias(uuid, public.actividad_semanal, integer[], jsonb, uuid)', '{authenticated}'),
    ('app.solicitudes_por_comparar(uuid, uuid[], jsonb)', '{}'),
    ('app.solicitud_como_esta(privado.solicitudes_acceso, uuid)', '{}'),
    ('app.autor_quien(public.personal, uuid)', '{}'),
    ('app.autor_ultimo_cambio(public.personal, text, uuid, text[])', '{}'),
    ('app.autor_revisar(public.personal, uuid, jsonb, jsonb, jsonb, jsonb, jsonb)', '{}'),
    ('app.autor_choque(public.personal, uuid, text[], jsonb, jsonb, jsonb)', '{}'),
    ('app.autor_revisar_repetido(public.personal, uuid, jsonb, jsonb, jsonb, jsonb)', '{}'),
    ('app.autor_repetido(public.personal, uuid, text, jsonb)', '{}'),
    ('app.autor_listo(public.personal, uuid, jsonb)', '{}'),
    ('app.mezclar_renglones(text[], text[], text[], integer)', '{}'),
    ('app.avisar_solicitudes(jsonb)', '{}'),
    -- Suplencias de jefatura con la regla común (1331).
    ('app.exigir_jefe_titular()', '{}'),
    ('app.fn_nombrar_suplente(uuid, date, date, jsonb, uuid)', '{authenticated}'),
    ('app.fn_anular_suplencia(uuid)', '{authenticated}'),
    ('app.persona_de_la_jefatura(public.personal, uuid)', '{}'),
    ('app.exigir_matricula_al_alta()', '{}'),  -- 1493: disparador
    ('app.matricula_de(uuid, uuid)', '{}'),  -- 1480: la leen las funciones de los formatos
    ('app.fn_editar_persona(uuid, text, text, jsonb, uuid)', '{authenticated}'),
    ('app.cambio_de_activo(uuid)', '{}'),
    ('app.revisar_cambio_de_activo(uuid, bigint)', '{}'),
    ('app.fn_baja_persona(uuid, uuid, bigint)', '{authenticated}'),
    ('app.fn_reactivar_persona(uuid, smallint, uuid, bigint)', '{authenticated}'),
    ('app.solicitudes_de_mi_colegiada()', '{authenticated}'),
    ('app.fn_autorizar_solicitudes_colegiada(uuid[], jsonb)', '{authenticated}'),
    ('app.fn_rechazar_solicitudes_colegiada(uuid[], jsonb)', '{authenticated}'),
    -- 0850 · Quirófano, contrato: zona y «hoy» de la unidad (internas), contexto y tomar cirugía.
    ('app.zona_horaria_unidad(uuid)', '{}'),
    ('app.hoy_de_la_unidad(uuid)', '{}'),
    ('app.unidad_quirofano()', '{authenticated}'),
    ('app.anfitrion_quirofano()', '{authenticated}'),
    ('app.puede_configurar_quirofano()', '{authenticated}'),
    ('app.cirugia_tomar(uuid, integer)', '{}'),
    ('app.solicitud_material_fija()', '{}'),  -- disparador
    -- 0851 · Quirófano en vivo: tema `quirofano:<unidad>`.
    ('app.quirofano_enviar(uuid, uuid, date, uuid)', '{}'),
    ('app.quirofano_avisar()', '{}'),  -- disparador
    ('app.quirofano_canal()', '{authenticated}'),
    ('app.quirofano_version(date, date)', '{authenticated}'),
    ('app.instalar_en_vivo_quirofano()', '{}'),
    -- 0860 · Quirófano, el hospital: de fábrica, siembra y contexto (internas salvo el contexto).
    ('app.quirofano_fila_fija()', '{}'),  -- disparador
    ('app.servicios_hospital_de_fabrica()', '{}'),
    ('app.turnos_quirofano_de_fabrica()', '{}'),
    ('app.texto_comparable(text)', '{}'),
    ('app.abreviatura_libre(uuid, text)', '{}'),
    ('app.color_libre(uuid)', '{}'),
    ('app.quirofano_ligar_servicios(uuid, uuid)', '{}'),
    ('app.quirofano_sembrar(uuid, uuid)', '{}'),
    ('app.servicio_hospital_propio()', '{authenticated}'),
    -- 0861 · Quirófano, configurar el hospital (solo el jefe y su suplente del anfitrión).
    ('app.quirofano_exigir_configurar(uuid)', '{}'),
    ('app.programaciones_vivas(uuid, uuid, uuid, date, public.turno_quirurgico, boolean)', '{}'),
    ('app.personas_de_servicio_hospital(uuid, uuid)', '{}'),
    ('app.uso_de_servicio_hospital(uuid, uuid)', '{}'),
    ('app.lista_en_llano(text[])', '{}'),
    ('app.texto_uso_servicio(jsonb)', '{}'),
    ('app.servicio_hospital_que_opera(uuid, uuid)', '{}'),
    ('app.sala_tomar(uuid, uuid, integer)', '{}'),
    ('app.hora_de_texto(text)', '{}'),
    ('app.servicio_hospital_no_se_quita(uuid, public.servicios_hospital)', '{}'),
    ('app.sala_soltar_servicio(uuid, uuid, uuid)', '{}'),
    ('app.fn_estrenar_quirofano()', '{authenticated}'),
    ('app.fn_guardar_turnos(jsonb, integer, integer)', '{}'),
    ('app.fn_guardar_servicio_hospital(uuid, jsonb, integer, jsonb, uuid)', '{authenticated}'),
    ('app.fn_quitar_servicio_hospital(uuid,uuid)', '{authenticated}'),
    ('app.fn_elegir_servicios_hospital(uuid[],jsonb,uuid)', '{authenticated}'),
    ('app.fn_guardar_sala(uuid, jsonb, integer, jsonb, uuid)', '{authenticated}'),
    ('app.fn_sala_renombrar(uuid, text, jsonb, uuid)', '{authenticated}'),
    ('app.fn_quitar_sala(uuid,uuid)', '{authenticated}'),
    ('app.fn_guardar_semana_tipo(uuid, jsonb, integer)', '{}'),
    ('app.fn_guardar_excepcion(uuid, date, public.turno_quirurgico, public.asignacion_tramo, uuid, text)', '{}'),
    ('app.fn_anular_excepcion(uuid)', '{}'),
    -- 0862 · Quirófano, lecturas del hospital.
    ('app.tramos_de_la_unidad(uuid, date, date, uuid)', '{}'),
    ('app.tramos_quirofano(date, date)', '{authenticated}'),
    ('app.dueno_del_tramo(uuid, date, public.turno_quirurgico)', '{authenticated}'),
    ('app.configuracion_quirofano()', '{authenticated}'),
    ('app.uso_servicio_hospital(uuid)', '{authenticated}'),
    ('app.cirugias_futuras_en_sala(uuid)', '{authenticated}'),
    -- 0870 · Quirófano, festivos y días hábiles: de fábrica (puras), de la unidad (internas),
    -- lecturas y escrituras de la sesión, siembra de la jornada electoral.
    ('app.domingo_de_pascua(integer)', '{}'),
    ('app.n_esimo_lunes(integer, integer, integer)', '{}'),
    ('app.festivos_de_fabrica(integer)', '{}'),
    ('app.festivo_fijo()', '{}'),  -- disparador
    ('app.festivos_de_unidad(uuid, date, date)', '{}'),
    ('app.dias_habiles_entre_unidad(uuid, date, date)', '{}'),
    ('app.festivos_rango_valido(date, date)', '{}'),
    ('app.festivos_de(date, date)', '{authenticated}'),
    ('app.dias_habiles_entre(date, date)', '{authenticated}'),
    ('app.fn_guardar_festivo(date, text, text, integer, jsonb, uuid)', '{authenticated}'),
    ('app.festivo_visto(public.festivos)', '{}'),
    ('app.fn_anular_festivo(uuid, integer, jsonb, uuid)', '{authenticated}'),
    ('app.sembrar_festivos(uuid)', '{}'),
    -- 0900–0903 · Quirófano, programación (Q2A): internas sin grant; lo de la sesión, authenticated.
    ('app.programacion_tomar(uuid, integer)', '{}'),
    ('app.quirofano_turnos_minutos(uuid)', '{}'),
    ('app.quirofano_ubicar(uuid, timestamptz)', '{}'),
    ('app.quirofano_turno_dueno(uuid, public.turno_quirurgico, integer)', '{}'),
    ('app.instante_en_unidad(uuid, date, integer)', '{}'),
    ('app.instante_quirofano(date, integer)', '{authenticated}'),
    ('app.preparar_cirugia_interna(uuid, date)', '{}'),
    ('app.soltar_programado(uuid)', '{}'),
    ('app.fecha_dia_mes(date)', '{authenticated,service_role}'),
    ('app.ordinal_femenino(integer)', '{authenticated,service_role}'),
    ('app.nombre_de_programacion(public.programaciones_quirofano)', '{}'),
    ('app.cirugia_programada_de(uuid)', '{authenticated}'),
    ('app.quirofano_candados(text[])', '{}'),
    ('app.quirofano_libre(uuid, timestamptz, timestamptz, uuid[])', '{}'),
    ('app.quirofano_exigir_programar(uuid)', '{}'),
    ('app.quirofano_lugar(uuid, uuid, timestamptz, uuid, boolean)', '{}'),
    ('app.quirofano_avisos(uuid, uuid, jsonb, timestamptz, timestamptz, uuid[])', '{}'),
    ('app.quirofano_aviso_cirujano(uuid, uuid, date)', '{}'),
    ('app.cirugias_previas(public.estancias)', '{}'),
    ('app.juicio_para_programar(public.estancias)', '{}'),  -- 1510
    ('app.programacion_aviso_ausente(public.programaciones_quirofano)', '{}'),
    ('app.quirofano_aviso_vigencia(uuid, date)', '{}'),
    ('app.material_de_estancia(public.estancias)', '{}'),
    ('app.quirofano_material_de_cirugia(public.cirugias, boolean)', '{}'),
    ('app.programacion_foto(public.programaciones_quirofano)', '{}'),
    ('app.quirofano_cambio_de_dia(public.programaciones_quirofano, date)', '{}'),
    ('app.quirofano_puede_mover(uuid, date, date)', '{}'),
    ('app.quirofano_tomar_propia(uuid, integer, uuid)', '{}'),
    ('app.quirofano_es_piso(public.programaciones_quirofano)', '{}'),
    ('app.fn_intercambiar(uuid, uuid, integer, integer)', '{}'),
    ('app.fn_recorrer(uuid, uuid, timestamptz, integer)', '{}'),
    ('app.fn_desprogramar(uuid, text, integer)', '{}'),
    ('app.fn_deshacer_cambio(uuid)', '{}'),
    ('app.fn_ordenar_cola(text, uuid[], jsonb, uuid)', '{authenticated}'),
    ('app.fn_marcar_material(uuid, uuid, public.estado_material)', '{authenticated}'),
    ('app.quirofano_edad(uuid, date, smallint)', '{}'),
    ('app.quirofano_exigir_servicio()', '{}'),
    ('app.cola_piso()', '{authenticated}'),
    -- 1579 · La lectura corta de Mi servicio: el cuerpo de cada cola, interno, y la que llama la pantalla.
    ('app.cola_piso_de(uuid[])', '{}'), ('app.ms_cola_de(uuid[])', '{}'), ('app.ms_renglones(uuid[], date, date[])', '{authenticated}'),
    -- 1138 · El código se pide al programar: la regla de cirugía y la captura (internas), lo
    -- programado sin código y su completar (jefe o suplente, lo comprueba la función).
    ('app.cie9_quirurgico(text)', '{}'),
    ('app.operacion_capturada(text, text)', '{}'),
    ('app.diagnostico_capturado(text, text)', '{}'),
    ('app.cirugias_sin_codigo()', '{authenticated}'),
    ('app.fn_completar_codigo(uuid, text, text, text, text, jsonb, uuid)', '{authenticated}'),
    ('app.fn_corregir_procedimiento(uuid, text, text, jsonb, uuid)', '{authenticated}'),
    ('app.fn_mesa_corregir_procedimiento(uuid, text, text, jsonb, uuid)', '{authenticated}'),
    ('app.corregir_procedimiento(uuid, uuid, uuid, text, text, jsonb, uuid)', '{}'),
    ('app.procedimiento_correccion_de(public.programaciones_quirofano)', '{}'),
    ('app.procedimiento_por_revisar(public.programaciones_quirofano)', '{}'),
    ('app.quirofano_cirugia_vista(public.programaciones_quirofano, uuid)', '{}'),
    ('app.tablero_servicio(date, date)', '{authenticated}'),
    ('app.quirofano_mes(date)', '{authenticated}'),
    -- 0890 · Quirófano, solicitud de consulta externa: reglas puras e internas sin grant; lecturas
    -- y escrituras de la sesión.
    ('app.fecha_en_llano(date)', '{}'),
    ('app.entero_en_rango(jsonb, integer, integer, integer)', '{}'),
    ('app.config_externa(uuid)', '{}'),
    ('app.vence_protocolo(date, integer)', '{}'),
    ('app.estado_vigencia(date, date)', '{}'),
    ('app.dias_de_incapacidad(date, date)', '{}'),
    ('app.semaforo_espera(integer, integer)', '{}'),
    ('app.solicitud_externa_fija()', '{}'),  -- disparador
    ('app.telefono_diez(text)', '{}'),
    ('app.externa_solicitante(uuid)', '{}'),
    ('app.solicitud_externa_estudio_fijo()', '{}'),  -- disparador (1416)
    ('app.suspension_quitar_aviso()', '{}'),  -- disparador (1416)
    ('app.estancia_de_externa(uuid)', '{}'),
    ('app.estudio_externa_desde(uuid, text)', '{}'),
    ('app.faltan_de_externa(uuid)', '{}'),
    ('app.pendientes_de_externa(uuid)', '{}'),
    ('app.estudios_de_externa(uuid)', '{}'),
    ('app.ve_solicitudes(boolean)', '{}'),
    ('app.vigencias_externa()', '{authenticated}'),
    ('app.fn_configurar_vigencias_externa(integer, integer, integer, integer, integer, jsonb, uuid)', '{authenticated}'),
    ('app.fn_solicitar_externa(jsonb, jsonb, jsonb, jsonb, jsonb, uuid)', '{authenticated}'),
    ('app.fn_comprobante_externa(uuid)', '{authenticated}'),
    -- Retirar la solicitud (QX, 0891): quien la mandó (sin fecha) o la jefatura.
    ('app.fn_retirar_externa(uuid, text, integer)', '{authenticated}'),
    ('app.fn_prioritaria_externa(uuid, boolean)', '{authenticated}'),
    -- La fecha del estudio nuevo (1264): solo quien la mandó, mientras no se opere.
    ('app.fn_renovar_estudios_externa(uuid, jsonb, jsonb, uuid)', '{authenticated}'),
    ('app.fn_reservar_archivo_externa(uuid, text, text, bigint)', '{authenticated}'),
    ('app.archivos_de_solicitud_externa(uuid)', '{authenticated}'),
    ('app.cola_externa()', '{authenticated}'),
    ('app.mis_solicitudes()', '{authenticated}'),
    -- Concentrado de solicitudes de la jefatura (E4D, 0995).
    ('app.solicitudes_del_servicio(date, date)', '{authenticated}'),
    -- Las cerradas, por tramos de 3 meses (1298): internas sin grant; carga, «Ver más» y buscador.
    ('app.solicitudes_servicio_detalle(date, date, uuid[], boolean)', '{}'),
    ('app.solicitudes_servicio_cierres(boolean)', '{}'),
    ('app.concentrado_solicitudes(integer, boolean)', '{authenticated}'),
    ('app.concentrado_buscar(text, integer, boolean)', '{authenticated}'),
    -- 0930–0931 · Quirófano, publicar el día y sus impresos (Q3A): internas sin grant; publicar,
    -- emitir y leer con la sesión.
    ('app.candado_publicar(uuid, date)', '{}'),
    ('app.hoja_del_dia_entrada(public.programaciones_quirofano, uuid)', '{}'),
    ('app.hoja_del_dia_contenido(uuid, uuid, date)', '{}'),
    ('app.huella_hoja_quirurgica(jsonb)', '{}'),
    ('app.cambios_tras_publicar(jsonb, jsonb, uuid, timestamp with time zone)', '{}'),
    ('app.salas_del_dia(uuid, date, uuid, jsonb)', '{}'),
    ('app.turnos_del_dia(uuid)', '{}'),
    ('app.publicacion_vigente(uuid, date)', '{}'),
    ('app.fn_publicar_dia(date)', '{}'),
    ('app.publicaciones_rango(date, date)', '{authenticated}'),
    ('app.fn_emitir_hoja_del_dia(date, uuid)', '{authenticated}'),
    ('app.fn_emitir_hojas_quirurgicas(date, uuid[], uuid)', '{authenticated}'),
    -- 0940–0942 · Quirófano, cierre, suspensión y cancelación (Q3B): causas oficiales (puras),
    -- internas sin grant, lecturas y escrituras de la sesión.
    ('app.causas_oficiales()', '{authenticated,service_role}'),
    ('app.causas_de(text)', '{authenticated,service_role}'),
    ('app.causa_grupo(text)', '{authenticated,service_role}'),
    ('app.causa_texto(text)', '{authenticated,service_role}'),
    ('app.causa_con_grupo(text)', '{authenticated,service_role}'),
    ('app.suspension_fija()', '{}'),  -- disparador
    ('app.material_usado_fijo()', '{}'),  -- disparador
    ('app.quirofano_sin_cierre_horas(uuid)', '{}'),
    ('app.programacion_viva_de(public.cirugias)', '{}'),
    -- 1424: egresar con cirugía programada. Las tres piezas las llama solo la función de egreso de Piso.
    ('app.causas_de_egreso()', '{authenticated,service_role}'),
    ('app.apartar_internamiento(uuid, text, uuid, uuid)', '{}'),
    ('app.oficial_quitadas_por_egreso(uuid, jsonb, jsonb)', '{}'),
    ('app.egreso_cirugia_json(public.cirugias, public.programaciones_quirofano)', '{}'),
    ('app.egreso_por_cerrar(public.cirugias, public.programaciones_quirofano)', '{}'),
    ('app.egreso_material(public.cirugias)', '{}'),
    ('app.egreso_aviso_texto(uuid, uuid)', '{}'),
    ('app.egreso_ya_suspendidas(uuid, uuid, text, jsonb)', '{}'),
    ('app.servicios_del_hospital(uuid)', '{}'),
    ('app.egreso_no_se_reprograma()', '{}'),  -- disparador
    ('app.suspension_salio_en(public.cirugia_suspensiones)', '{}'),
    ('app.egreso_aviso_al_dia()', '{}'),
    ('app.egreso_cirugias(uuid)', '{}'),
    ('app.egreso_quitar_cirugias(uuid, text, text)', '{}'),
    ('app.egreso_volver_al_lugar(public.programaciones_quirofano, uuid)', '{}'),
    ('app.egreso_regresar_cirugias(uuid)', '{}'),
    ('app.cirugia_tope_cierre(public.cirugias)', '{}'),
    ('app.cirugia_abierta(public.cirugias)', '{}'),
    ('app.cirugia_para_cerrar(uuid, uuid)', '{}'),
    -- 1261 a 1263 · Ingreso tras la cirugía y «Anular cierre»: las piezas internas no las ejecuta nadie.
    ('app.tratante_tras_cirugia(cirugias)', '{}'),
    ('app.complemento_sirve_para_ingresar(text, text)', '{}'),
    ('app.estancia_para_ligar(cirugias, timestamp with time zone)', '{}'),
    ('app.impedimento_de_ingreso(cirugias, timestamp with time zone, text)', '{}'),
    ('app.quirofano_tomar_externa(uuid, uuid)', '{}'),
    ('app.ingreso_tras_cirugia(cirugias, text)', '{}'),
    ('app.ingreso_tocado(estancias, cirugias)', '{}'),
    ('app.retirar_ingreso_de_cirugia(estancias, cirugias, text)', '{}'),
    ('app.quirofano_volver_a_pedir_control(estancias, cirugias)', '{}'),
    ('app.faltan_del_ingreso(estancias)', '{}'),
    ('app.fn_destino_tras_cirugia(uuid, text, text)', '{authenticated}'),
    ('app.fn_como_sale(uuid, public.salida_operado, text)', '{authenticated}'),  -- 1381
    ('app.fn_anular_cierre(uuid, text)', '{authenticated}'),
    ('app.ingresos_por_completar()', '{authenticated}'),
    ('app.consumir_tokens_cierre(uuid, uuid)', '{}'),
    ('app.causa_inherente(text)', '{authenticated,service_role}'),
    ('app.quirofano_detener_por_causa(uuid, uuid, text, text, uuid)', '{}'),
    ('app.quirofano_pendiente_sin_cierre(uuid)', '{}'),
    ('app.quirofano_pendientes_sin_cierre_todos()', '{}'),
    ('app.quirofano_cumplir_pendiente_cierre(public.cirugias, uuid, text)', '{}'),
    ('app.cierre_de_cirugia(uuid)', '{authenticated}'),
    ('app.fn_cerrar_cirugia(uuid, jsonb, text, uuid)', '{authenticated}'),
    ('app.fn_deshacer_suspendida_operada(uuid)', '{authenticated}'),  -- 1528
    ('app.exigir_sin_suspendida(public.estancias, text, text)', '{}'),
    ('app.lado_de_cirugia(public.cirugias)', '{}'),
    ('app.suspendida_operada_json(public.cirugias)', '{}'),
    ('app.suspension_cuenta(public.cirugia_suspensiones)', '{}'),
    ('app.suspendida_operada_regresa(public.cirugias, boolean)', '{}'),
    ('app.suspendida_que_se_opero(public.cirugias)', '{}'),
    ('app.suspendida_ya_operada(public.cirugias, uuid)', '{}'),
    ('app.suspension_operada_el(public.cirugia_suspensiones)', '{}'),
    ('app.fn_suspender(uuid, text, text, text, text, text, uuid, text[])', '{authenticated}'),
    ('app.cola_suspendidas()', '{authenticated}'),
    ('app.sin_cierre_registrado()', '{authenticated}'),
    -- 0950–0951 · Quirófano, urgencias y paso de la consulta externa al censo (Q3C): internas sin
    -- grant; lo de la sesión, authenticated.
    ('app.guardia_de_la_unidad(uuid, timestamptz)', '{}'),
    ('app.inicio_guardia_unidad(uuid, date)', '{}'),
    ('app.guardia_en_llano(date)', '{}'),
    ('app.motivo_urgencia_en_llano(text, text)', '{}'),
    ('app.cirugia_urgencia_fija()', '{}'),  -- disparador
    ('app.urgencia_solicitante(uuid)', '{}'),
    ('app.urgencia_exigir_servicio()', '{}'),
    ('app.urgencia_json(public.cirugia_urgencias)', '{}'),
    ('app.token_cierre_nuevo(uuid, uuid, uuid)', '{}'),
    ('app.fn_solicitar_urgencia(jsonb, jsonb, uuid)', '{authenticated}'),
    ('app.urgencia_formulario()', '{authenticated}'),
    ('app.urgencias_de_la_guardia()', '{authenticated}'),
    ('app.fn_paquete_urgencia(uuid)', '{authenticated}'),
    ('app.cirugia_ligable_json(public.cirugias)', '{}'),
    ('app.cirugia_es_ligable(public.cirugias)', '{}'),
    ('app.cirugia_ligada_a_estancia()', '{}'),  -- disparador
    ('app.cirugias_ligables(text, text)', '{authenticated}'),
    ('app.fn_ligar_cirugia(uuid, uuid, integer)', '{authenticated}'),
    -- 0952–0954 · Quirófano, costuras de la etapa 3 (I4): internas sin grant.
    ('app.cirugia_urgencia_de(public.cirugias)', '{}'),
    ('app.quirofano_soltar_cancelada(uuid, uuid, text)', '{}'),
    ('app.quirofano_avisar_urgencia()', '{}'),  -- disparador
    -- 0966 · Quirófano, un solo QR por cirugía: la validación y reimprimir una hoja, de la sesión.
    ('app.cirugia_de_qr(text)', '{authenticated}'),
    ('app.fn_reimprimir_hoja_quirurgica(uuid)', '{authenticated}'),
    -- 0967–0968 · Piso: ingreso posquirúrgico con su urgencia y material Sí/No.
    ('app.fn_urgencia_del_ingreso(uuid, jsonb, uuid)', '{authenticated}'),
    ('app.fn_contestar_material(uuid, boolean, text, jsonb, uuid)', '{authenticated}'),
    ('app.material_contestado_de(public.estancias)', '{}'),
    -- 0970 · Piso: lo que tiene su pantalla no se da por hecho con un toque (interna, sin grant).
    ('app.pendiente_se_cierra_haciendo(public.pendientes)', '{}'),
    -- 0971 · Piso: «Cerrar la cirugía» solo sale de Quirófano (la leen las funciones de pantalla).
    ('app.pendiente_es_cierre_de_cirugia(public.pendientes)', '{authenticated}'),
    -- 0974 · Piso: la preparación del día previo son pendientes (internas y la tarea programada).
    ('app.preparacion_tareas(public.estancias)', '{}'),
    ('app.preparacion_texto(public.tarea_preparacion, public.estancias, date)', '{}'),
    ('app.preparacion_clave(public.tarea_preparacion)', '{}'),
    ('app.preparacion_asegurar(uuid)', '{}'),
    ('app.preparacion_del_servicio(uuid)', '{}'),
    ('app.preparar_cirugias_de_manana()', '{}'),
    -- 0976 · Piso: la lista única de pendientes (de la sesión) y lo que se deja en la entrega (interna).
    ('app.pendientes_del_servicio()', '{authenticated}'),
    ('app.pendientes_del_servicio_en(timestamptz)', '{}'),
    ('app.pendientes_que_se_dejan(uuid)', '{}'),
    -- 0972 · Quirófano: quitar la urgencia de un ingreso anulado (interna, la llamará Piso).
    ('app.quirofano_anular_urgencia_de_estancia(uuid)', '{}'),
    -- 0980 · Quirófano: el jefe o su suplente pide el material al programar (de la sesión).
    ('app.fn_pedir_material_simple(uuid, text, uuid)', '{authenticated}'),
    -- 0981–0983 · Quirófano, ciclo de la colegiada (Q4A): reglas puras e internas sin grant;
    -- lo del moderador y la lectura, authenticated.
    ('app.rango_dias_valido(smallint[])', '{authenticated,service_role}'),  -- restricción CHECK
    ('app.ve_colegiada()', '{authenticated}'),  -- política
    ('app.colegiada_fila_fija()', '{}'),  -- disparador
    ('app.colegiada_al_estrenar()', '{}'),  -- disparador
    ('app.colegiada_sembrar(uuid, uuid)', '{}'),
    ('app.lunes_de(date)', '{}'),
    ('app.minutos_de(time)', '{}'),
    ('app.colegiada_pausada(uuid)', '{}'),
    ('app.fase_ciclo(timestamptz, timestamptz, timestamptz, timestamptz, boolean, timestamptz)', '{}'),
    ('app.colegiada_horario(uuid, public.colegiada_juntas, date)', '{}'),
    ('app.colegiada_servicio_de_persona(uuid, uuid)', '{}'),
    ('app.colegiada_exigir(uuid)', '{}'),
    ('app.colegiada_junta_tomar(uuid, uuid, integer)', '{}'),
    ('app.colegiada_ciclo_tomar(uuid, uuid, integer)', '{}'),
    ('app.colegiada_abrir_interna(uuid, public.colegiada_juntas, date, timestamptz, uuid)', '{}'),
    ('app.colegiada_proximo(uuid, uuid, timestamptz)', '{}'),
    ('app.colegiada_motivo_fase(public.fase_ciclo)', '{}'),
    ('app.colegiada_permisos_de(public.fase_ciclo, boolean, text, uuid)', '{}'),
    ('app.colegiada_regla_carga(uuid, date, boolean)', '{}'),
    ('app.colegiada_ciclo_json(public.colegiada_ciclos, boolean, timestamptz, boolean, text, uuid)', '{}'),
    ('app.colegiada_otro_servicio(public.programaciones_quirofano)', '{}'),
    ('app.colegiada_junta_vista(public.colegiada_juntas)', '{}'),
    ('app.colegiada_pendiente_vista(public.colegiada_pendientes)', '{}'),
    ('app.fn_guardar_junta(uuid, jsonb, integer, jsonb, uuid)', '{authenticated}'),
    ('app.fn_quitar_junta(uuid, integer, jsonb, uuid)', '{authenticated}'),
    ('app.fn_pausar_colegiada(boolean)', '{authenticated}'),
    ('app.fn_abrir_ciclo(uuid, date)', '{authenticated}'),
    ('app.fn_mover_junta(uuid, timestamptz, integer, jsonb, uuid)', '{authenticated}'),
    ('app.fn_iniciar_junta(uuid, integer)', '{authenticated}'),
    ('app.fn_cerrar_colegiada(uuid, integer)', '{authenticated}'),
    ('app.estado_colegiada()', '{authenticated}'),
    ('app.colegiada_al_dia(uuid, timestamptz)', '{}'),
    ('app.colegiada_al_dia_todas()', '{}'),
    -- 0985–0989 · Quirófano, etapa 4 (E4B): tablero colegiado, junta y cambios después del cierre.
    -- Internas sin ejecución (la unidad la toman de la sesión las de la app); la app, las de la
    -- sesión (moderador, jefe y suplente, gente de la colegiada: lo comprueba cada función).
    ('app.colegiada_directorio(uuid)', '{}'),
    ('app.colegiada_sesion()', '{}'),
    ('app.colegiada_lugar(uuid, uuid, timestamptz, uuid, boolean, boolean, text)', '{}'),
    ('app.colegiada_tramo_de(public.programaciones_quirofano)', '{}'),
    ('app.colegiada_tras_cierre(public.programaciones_quirofano)', '{}'),
    ('app.colegiada_tomar(uuid, uuid, integer, boolean, uuid, uuid)', '{}'),
    ('app.colegiada_puede_tocar(public.programaciones_quirofano, boolean)', '{}'),
    ('app.colegiada_avisar_cambio(public.programaciones_quirofano, uuid, text, text, uuid)', '{}'),
    ('app.colegiada_cirugia_corta(jsonb)', '{}'),
    ('app.colegiada_crear_corta(uuid, uuid, uuid, jsonb, uuid, timestamptz, jsonb, uuid, text, uuid)', '{}'),
    ('app.fn_cargar_colegiada(jsonb, uuid, timestamptz, text, uuid)', '{}'),
    ('app.fn_mover_colegiada(uuid, uuid, timestamptz, integer, text)', '{}'),
    ('app.fn_intercambiar_colegiada(uuid, uuid, integer, integer, text)', '{}'),
    ('app.fn_recorrer_colegiada(uuid, uuid, timestamptz, integer, text)', '{}'),
    ('app.fn_cancelar_colegiada(uuid, text, integer)', '{}'),
    ('app.colegiada_en_directorio(uuid, uuid)', '{}'),
    ('app.colegiada_compromiso_tomar(uuid, uuid, integer)', '{}'),
    ('app.colegiada_resumen_cierre(public.colegiada_ciclos)', '{}'),
    ('app.fn_guardar_compromiso(uuid, jsonb, integer, uuid, jsonb)', '{authenticated}'),
    ('app.fn_anular_compromiso(uuid, integer, jsonb, uuid)', '{authenticated}'),
    ('app.fn_revisar_compromiso(uuid, text, integer, jsonb, uuid)', '{authenticated}'),
    ('app.fn_marcar_asistencia(uuid, uuid, boolean)', '{}'),
    ('app.fn_anotar_suspendida(uuid, jsonb, uuid)', '{}'),
    ('app.fn_anular_suspendida(uuid)', '{}'),
    ('app.colegiada_programar_cirugia(uuid, uuid, uuid, timestamptz, integer, uuid, text)', '{}'),
    ('app.colegiada_avisar_solicitante(public.colegiada_solicitudes_cambio, text, text)', '{}'),
    ('app.fn_solicitar_cambio(text, uuid, jsonb, text, uuid)', '{}'),
    ('app.fn_resolver_cambio(uuid, boolean, text, text, integer)', '{}'),
    ('app.colegiada_cirugia_vista(public.programaciones_quirofano, boolean, uuid, uuid, uuid)', '{}'),
    ('app.colegiada_labs_de(public.cirugias, public.estancias)', '{}'),
    ('app.tablero_colegiado(date, date)', '{}'),
    ('app.colegiada_compromiso_json(public.colegiada_compromisos)', '{}'),
    ('app.colegiada_lugar_json(uuid, uuid, timestamptz)', '{}'),
    ('app.panel_colegiada(uuid)', '{}'),
    -- 0990–0993 · Quirófano, personas, acta y enlace de la colegiada (E4C): internas sin grant; las
    -- de la sesión, authenticated (moderador o quien ve la colegiada, lo decide la base); la página
    -- pública, SOLO service_role (privilegiado/enlace-colegiada.ts, tras validar el token).
    ('app.colegiada_persona_fija()', '{}'),  -- disparador
    ('app.colegiada_servicio_por_texto(uuid, text)', '{}'),
    ('app.colegiada_moderador_unidad()', '{}'),
    ('app.envio_de(boolean, boolean)', '{}'),
    ('app.correo_colegiada(text, text)', '{}'),
    ('app.telegram_colegiada(text, text)', '{}'),
    ('app.cargo_colegiada(text, text)', '{}'),
    ('app.colegiada_servicio_hospital(uuid, uuid, text)', '{}'),
    ('app.colegiada_moderadores_de(uuid)', '{}'),
    ('app.colegiada_persona_del_panel(uuid, uuid)', '{}'),
    ('app.colegiada_persona_json(uuid, public.personal, text, boolean, jsonb)', '{}'),
    ('app.directorio_colegiada()', '{authenticated}'),
    ('app.fn_agregar_personas_colegiada(jsonb)', '{authenticated}'),
    ('app.colegiada_canales_de(text)', '{}'),
    ('app.colegiada_envio_de(text[])', '{}'),
    ('app.fn_guardar_persona_colegiada(uuid, jsonb, integer, jsonb, uuid)', '{authenticated}'),
    ('app.fn_quitar_persona_colegiada(uuid, uuid, bytea, integer, uuid, integer)', '{authenticated}'),
    ('app.colegiada_destinatarios_enlace(uuid)', '{}'),
    ('app.colegiada_acta_fija()', '{}'),  -- disparador
    ('app.colegiada_cirugia_json(public.programaciones_quirofano)', '{}'),
    ('app.colegiada_tablero_semana(uuid, date, date, timestamptz)', '{}'),
    ('app.colegiada_acta_datos(uuid)', '{}'),
    ('app.colegiada_cambios_posteriores(uuid, uuid, timestamptz, timestamptz)', '{}'),
    ('app.colegiada_numero_acta(uuid, timestamptz)', '{}'),
    ('app.colegiada_encabezado_acta(public.colegiada_ciclos)', '{}'),
    ('app.colegiada_acta_al_cerrar()', '{}'),  -- disparador
    ('app.colegiada_generar_acta(public.colegiada_ciclos)', '{}'),
    ('app.colegiada_anotar_lectura(uuid, text, uuid, text)', '{}'),
    ('app.colegiada_unidad_que_ve()', '{}'),
    ('app.actas_colegiada()', '{authenticated}'),
    ('app.acta_colegiada(uuid, text)', '{authenticated}'),
    ('app.fn_generar_anexo(uuid, uuid)', '{authenticated}'),
    ('app.colegiada_acta_del_moderador(uuid)', '{}'),
    ('app.colegiada_foto_vista(public.colegiada_actas)', '{}'),
    ('app.colegiada_foto_del_visto(jsonb)', '{}'),
    ('app.fn_reservar_foto_acta(uuid, text, bigint, jsonb)', '{authenticated}'),
    ('app.fn_descartar_foto_acta(uuid, uuid)', '{authenticated}'),
    ('app.fn_poner_foto_acta(uuid, uuid, jsonb, uuid)', '{authenticated}'),
    ('app.fn_quitar_foto_acta(uuid, jsonb, uuid)', '{authenticated}'),
    ('app.foto_acta(uuid)', '{authenticated}'),
    ('app.colegiada_enlace_caduca(public.colegiada_ciclos)', '{}'),
    ('app.colegiada_clave_publica(bytea, uuid)', '{}'),
    ('app.fn_enlace_envio_automatico(boolean)', '{authenticated}'),
    ('app.programacion_publica(bytea, text)', '{service_role}'),
    ('app.programacion_publica_huella(bytea, text)', '{service_role}'),
    ('app.programacion_publica_semana(bytea, public.colegiada_ciclos)', '{}'),
    ('app.colegiada_enlace_de(bytea)', '{}'),
    ('app.colegiada_enlace_semanas(uuid, uuid, uuid)', '{}'),
    ('app.colegiada_enlace_huella(uuid, uuid, uuid, uuid)', '{}'),
    -- 1002 · Identidad (logos) del acta de la colegiada: quien ve la colegiada, solo lectura (E4G).
    ('app.identidad_de_la_colegiada()', '{authenticated}'),
    -- 1007 · Autorregistro de la colegiada (piezas de Quirófano para Acceso). La ficha recibe la
    -- unidad como parámetro (excepción a «la unidad nunca viene del cliente»): no se concede a
    -- nadie; solo la llama una función security definer de Acceso que ya comprobó sesión y unidad.
    ('app.colegiada_ficha_de_registro(uuid, uuid, uuid, text)', '{}'),
    -- La lista de servicios del hospital: solo el servidor de Acceso, tras validar el código del enlace.
    ('app.colegiada_servicios_del_hospital(uuid)', '{service_role}'),
    -- 1121 · Pendientes de programar de la colegiada (E4K): internas sin ejecución; las de la sesión
    -- (médico de la colegiada de su servicio del hospital; el moderador solo lee), authenticated.
    ('app.colegiada_pendientes_quien()', '{}'),
    ('app.colegiada_pendiente_tomar(uuid, uuid, uuid, integer)', '{}'),
    ('app.colegiada_pendiente_libre(public.colegiada_pendientes)', '{}'),
    ('app.colegiada_pendiente_corta(public.colegiada_pendientes, integer)', '{}'),
    ('app.colegiada_pendiente_json(public.colegiada_pendientes)', '{}'),
    ('app.colegiada_pendiente_fija()', '{}'),  -- disparador
    ('app.colegiada_pendiente_por_solicitud()', '{}'),  -- disparador
    ('app.fn_anotar_pendiente(jsonb, uuid)', '{authenticated}'),
    ('app.fn_editar_pendiente(uuid, jsonb, integer, jsonb, uuid)', '{authenticated}'),
    ('app.fn_quitar_pendiente(uuid, integer, jsonb, uuid)', '{authenticated}'),
    ('app.fn_restaurar_pendiente(uuid, jsonb, uuid)', '{authenticated}'),
    ('app.fn_programar_pendiente(uuid, uuid, timestamp with time zone, integer, integer, uuid)', '{authenticated}'),
    ('app.fn_solicitar_pendiente(uuid, uuid, timestamp with time zone, integer, text, uuid)', '{authenticated}'),
    ('app.fn_regresar_a_pendientes(uuid, integer)', '{authenticated}'),
    ('app.colegiada_mis_pendientes()', '{authenticated}'),
    ('app.colegiada_pendientes_de_todos()', '{authenticated}'),
    -- 1129 · Fotos del estudio de imagen con su vista: el pendiente al que se ligan y cómo queda.
    ('app.momento_de_estudio(public.pendientes)', '{authenticated}'),
    ('app.fn_preparar_estudio_de_imagen(public.tipo_pendiente, uuid, uuid)', '{authenticated}'),
    ('app.fn_deshacer_respuesta_de_imagen(uuid)', '{authenticated}'),
    ('app.fn_responder_estudio_de_imagen(uuid, public.tipo_pendiente, boolean, uuid, public.estado_pendiente)', '{authenticated}'),
    ('app.cadena_de_estudio(public.pendientes)', '{authenticated}'),
    ('app.estudio_vigente(public.pendientes)', '{}'),
    ('app.nota_de_estudio(public.pendientes)', '{}'),
    ('app.fotos_guardadas(uuid)', '{authenticated}'),
    ('app.fn_cerrar_estudio_de_imagen(uuid, text, text, text)', '{authenticated}'),
    -- 1133 · Piso pinta el procedimiento y el diagnóstico de la cirugía desde el catálogo.
    ('app.procedimiento_de_cirugia(text, uuid, text)', '{authenticated}'),
    ('app.diagnostico_de_cirugia(text, text)', '{authenticated}'),
    -- 1134 · Código y complemento: la regla pura que usa el disparador app.complemento_aparte
    -- (corre con el rol de quien escribe).
    ('app.complemento_limpio(text, text[])', '{authenticated,service_role}'),
    -- 1136 · El nombre oficial CIE-9 de Quirófano y el disparador que pone el código desde la lista
    -- del servicio (internos).
    ('app.quirofano_nombre_cie9(text, text)', '{}'),
    ('app.codigo_desde_la_lista()', '{}'),
    -- 1136 · Comunes (Quirófano y Piso): nombre oficial por código y el complemento obligatorio.
    ('app.nombre_oficial_cie9(text)', '{authenticated}'),
    ('app.nombre_oficial_cie10(text)', '{authenticated}'),
    ('app.exigir_complemento(text, text, text, text)', '{authenticated}'),
    -- 1137 · El código CIE-9 del procedimiento que leen las lecturas de Piso (invoker).
    ('app.cie9_de_cirugia(text, uuid)', '{authenticated}'),
    ('app.cie9_de_cirugia_mostrada(text, uuid, text, text, uuid)', '{authenticated}'),
    -- 1136 · El formulario corto de la colegiada cuando captura (interna).
    ('app.colegiada_cirugia_capturada(jsonb)', '{}'),
    -- 1150–1156 · Mesa de la colegiada: RPC de la app (authenticated) e internas.
    ('app.fn_mesa_adelantar(text,uuid,boolean,jsonb,uuid)', '{authenticated}'),
    ('app.fn_mesa_apartar(text,uuid,uuid,date,turno_quirurgico,smallint,boolean,integer,boolean,uuid,jsonb,jsonb)', '{authenticated}'),
    ('app.fn_mesa_apartar_lote(jsonb,uuid)', '{authenticated}'),
    ('app.fn_mesa_completar_codigo(text,uuid,text,text,text,text,jsonb,uuid)', '{authenticated}'),
    ('app.fn_mesa_autorizar(uuid,boolean,text)', '{authenticated}'),
    ('app.fn_mesa_decidir(uuid,text)', '{authenticated}'),
    ('app.fn_mesa_duracion(uuid,integer,integer,boolean,jsonb,uuid)', '{authenticated}'),
    ('app.fn_mesa_guardar_compromiso(uuid,jsonb,integer,uuid,jsonb)', '{authenticated}'),
    ('app.fn_mesa_guardar_horario(uuid,jsonb,integer,jsonb,uuid)', '{authenticated}'),
    ('app.mesa_horario_vigente(uuid,uuid)', '{}'),
    ('app.quirofano_revisar(jsonb, text, uuid, jsonb, jsonb, jsonb, jsonb, boolean)', '{}'),
    ('app.fn_mesa_guardar_reglas(smallint,smallint,integer,smallint,jsonb,uuid)', '{authenticated}'),
    ('app.fn_mesa_guardar_servicio(uuid,jsonb,integer,jsonb,uuid)', '{authenticated}'),
    ('app.fn_mesa_liberar(uuid,integer,jsonb,uuid,jsonb)', '{authenticated}'),
    ('app.fn_mesa_llegue(uuid)', '{authenticated}'),
    ('app.fn_mesa_mover(uuid,integer,uuid,date,turno_quirurgico,smallint,boolean,boolean,jsonb,uuid,jsonb)', '{authenticated}'),
    ('app.fn_mesa_no_listo(uuid,text,text,uuid,jsonb)', '{authenticated}'),
    -- 1454: el mensaje de quién y cuándo ya lo hizo. Interna.
    ('app.ya_lo_hizo(uuid, uuid, timestamptz, text, text, uuid)', '{}'),
    ('app.fn_mesa_pedir_lugar(uuid,text,uuid,uuid)', '{authenticated}'),
    ('app.fn_mesa_presente(uuid,uuid,boolean,text)', '{authenticated}'),
    ('app.fn_mesa_requisitos(text,uuid,jsonb,integer,jsonb,uuid)', '{authenticated}'),
    ('app.fn_mesa_responder_peticion(uuid,boolean)', '{authenticated}'),
    ('app.fn_mesa_responder_propuesta(uuid,boolean)', '{authenticated}'),
    ('app.fn_mesa_subir(text,uuid,boolean,jsonb,uuid)', '{authenticated}'),
    ('app.mesa_acta_datos(uuid)', '{authenticated}'),
    ('app.mesa_apartar_interno(jsonb,text,uuid,uuid,date,turno_quirurgico,integer,boolean,integer,boolean,uuid,jsonb)', '{}'),
    ('app.mesa_avisar_moderadores(uuid,text,text,uuid)', '{}'),
    ('app.mesa_bandeja()', '{authenticated}'),
    ('app.mesa_bloquear_turno(uuid,date,uuid,date)', '{}'),
    ('app.mesa_ciclo_json(colegiada_ciclos)', '{}'),
    ('app.mesa_cirugia_json(programaciones_quirofano,boolean)', '{}'),
    ('app.mesa_cola(uuid)', '{authenticated}'),
    ('app.mesa_compromiso_json(colegiada_compromisos)', '{}'),
    ('app.mesa_compromisos(uuid)', '{authenticated}'),
    ('app.mesa_configuracion()', '{authenticated}'),
    ('app.mesa_contexto()', '{}'),
    ('app.mesa_crear_programacion(uuid,text,uuid,uuid,uuid,date,turno_quirurgico,integer,boolean,timestamp with time zone,timestamp with time zone,estado_programacion,text,text,text,boolean,uuid,uuid,uuid)', '{}'),
    ('app.mesa_datos_tomar(uuid,jsonb,jsonb,uuid)', '{}'),
    ('app.mesa_de_su_servicio(jsonb,uuid,uuid)', '{}'),
    ('app.mesa_diferir()', '{}'),
    ('app.mesa_duracion_sugerida(uuid,text,uuid)', '{}'),
    ('app.mesa_es_suyo(jsonb,uuid,uuid)', '{}'),
    ('app.mesa_la_toca(jsonb,uuid,uuid,text,uuid)', '{}'),
    ('app.mesa_exigir_configurar(jsonb)', '{}'),
    ('app.mesa_filas_turno(uuid,uuid,date,turno_quirurgico,uuid)', '{}'),
    ('app.mesa_hhmm(integer)', '{}'),
    ('app.mesa_horario(uuid,uuid,date,turno_quirurgico)', '{}'),
    ('app.mesa_horario_invalido(time without time zone,time without time zone,time without time zone,time without time zone,time without time zone)', '{}'),
    ('app.mesa_horario_json(time without time zone,time without time zone,time without time zone,time without time zone,time without time zone)', '{}'),
    ('app.mesa_horarios_de_fabrica()', '{}'),
    ('app.mesa_horas(uuid,uuid,date,turno_quirurgico,jsonb)', '{}'),
    ('app.mesa_icono_de_fabrica(text)', '{}'),
    ('app.mesa_iniciales(text)', '{}'),
    ('app.mesa_item_json(uuid,text,uuid,boolean)', '{}'),
    ('app.mesa_jornada(date)', '{}'),
    ('app.mesa_liberar_interno(uuid,programaciones_quirofano,uuid,text,boolean)', '{}'),
    ('app.mesa_lugar(jsonb,date,jsonb,uuid)', '{}'),
    ('app.mesa_lugar_texto(uuid,uuid,date,turno_quirurgico)', '{}'),
    ('app.mesa_mes(date)', '{authenticated}'),
    ('app.mesa_min(time without time zone)', '{}'),
    ('app.mesa_minuto_de(uuid,date,timestamp with time zone)', '{}'),
    ('app.mesa_mover_interno(jsonb,programaciones_quirofano,uuid,date,turno_quirurgico,integer,boolean,boolean,boolean,jsonb)', '{}'),
    ('app.mesa_no_permitido(jsonb,uuid,integer,boolean)', '{}'),
    ('app.mesa_no_completo(jsonb)', '{}'),
    ('app.mesa_oficial(date)', '{authenticated}'),
    ('app.mesa_paciente_json(text,integer,text,boolean)', '{}'),
    ('app.mesa_peticion_json(jsonb,mesa_peticiones)', '{}'),
    ('app.mesa_por_autorizar(programaciones_quirofano)', '{}'),
    ('app.mesa_presentes(uuid)', '{authenticated}'),
    ('app.mesa_primer_lugar(uuid,uuid,integer,date,date)', '{}'),
    ('app.mesa_protocolo(uuid,text,uuid)', '{}'),
    ('app.mesa_protocolo_json(jsonb)', '{}'),
    ('app.mesa_recalcular(uuid,uuid,date,turno_quirurgico,uuid,uuid)', '{}'),
    ('app.mesa_ref_de(programaciones_quirofano)', '{}'),
    ('app.mesa_ref_normal(uuid,text,uuid)', '{}'),
    ('app.mesa_registrar(uuid,uuid,text,uuid,uuid,uuid,uuid,text,uuid,date)', '{}'),
    ('app.mesa_reglas(uuid)', '{}'),
    ('app.mesa_respuesta(programaciones_quirofano,jsonb)', '{}'),
    ('app.mesa_revisar_destino(uuid,uuid,date,turno_quirurgico,integer,boolean,integer,uuid,boolean,boolean)', '{}'),
    ('app.mesa_rol()', '{}'),
    ('app.mesa_semana(date)', '{authenticated}'),
    ('app.mesa_servicios_json(uuid)', '{}'),
    ('app.mesa_sesion()', '{}'),
    ('app.mesa_sesion_json()', '{}'),
    ('app.mesa_solicitar(jsonb,programaciones_quirofano,text,uuid,jsonb)', '{}'),
    ('app.mesa_terminar()', '{}'),
    ('app.mesa_texto_falta(text,jsonb)', '{}'),
    ('app.mesa_tomar(jsonb,uuid,integer)', '{}'),
    ('app.mesa_turno_abierto(uuid,uuid,date,turno_quirurgico)', '{}'),
    ('app.mesa_turno_json(jsonb,uuid,date,turno_quirurgico)', '{}'),
    ('app.mesa_ve_nombre(jsonb,uuid)', '{}'),
    ('app.mesa_subida(uuid,text,uuid)', '{}'),
    ('app.mesa_alcance(jsonb,uuid)', '{}'),
    ('app.mesa_ve(jsonb,uuid,text,uuid)', '{}'),
    -- 1180 · Mesa (P5): salas y servicios de apoyo desde la configuración de la colegiada.
    ('app.mesa_configuracion_salas()', '{authenticated}'),
    ('app.fn_mesa_guardar_dias_sala(uuid,jsonb,integer,jsonb,uuid)', '{authenticated}'),
    ('app.fn_mesa_guardar_permitidos(uuid,boolean,jsonb,integer,jsonb,uuid,jsonb)', '{authenticated}'),
    ('app.sala_servicios_visto(boolean,text[])', '{}'),
    ('app.casillas_visto(text[])', '{}'),
    ('app.fn_mesa_agregar_apoyo(text,text,text)', '{authenticated}'),
    ('app.mesa_casilla_abierta(salas,integer,turno_quirurgico,asignacion_tramo)', '{}'),
    ('app.mesa_cirugias_casilla(uuid,uuid,integer,turno_quirurgico,date)', '{}'),
    ('app.mesa_rotulo_turno(turno_quirurgico,integer)', '{}'),
    -- 1187 · Colegiada: deshacer lo que soltó quitar un servicio de la lista de una sala.
    ('app.fn_mesa_devolver_tramos(uuid,jsonb)', '{authenticated}'),
    -- 1170 · Mesa (P3): junta pasada y «Otro» servicio al dar de alta en la junta.
    ('app.mesa_junta_pasada(uuid)', '{authenticated}'),
    ('app.fn_mesa_servicio_otro(text)', '{authenticated}'),
    -- 1175 · Mesa (P4): contenido del acta (interna) y avisos de la mesa en la app.
    ('app.mesa_acta_contenido(uuid,uuid,text)', '{}'),
    -- 1256–1257 · Mesa: la lista de todas las cirugías y el acta con su anexo semanal.
    ('app.mesa_acta_contenido_1175(uuid,uuid,text)', '{}'),
    ('app.mesa_cirugias(date)', '{authenticated}'),
    ('app.mesa_aviso_mio(jsonb,notificaciones)', '{}'),
    ('app.mesa_avisos()', '{authenticated}'),
    ('app.fn_mesa_avisos_vistos(uuid[])', '{authenticated}'),
    -- 1200–1205 · «Mi servicio» por bloques (S0): sala propia, préstamos y lecturas.
    ('app.programacion_colocada()', '{}'),
    ('app.ms_convertir_fijas(uuid)', '{}'),
    ('app.prestamo_soltar()', '{}'),
    ('app.sala_propia_de(uuid,uuid)', '{}'),
    ('app.ms_tiempo_sala(uuid)', '{}'),
    ('app.ms_prestamo_en(uuid,uuid,date,turno_quirurgico,integer)', '{}'),
    ('app.programar_paciente(uuid,uuid,uuid,uuid,uuid,uuid,jsonb,boolean,boolean,text,text,text,text)', '{}'),
    ('app.programar_exigir_codigo(text)', '{}'),
    ('app.programar_efectos(programaciones_quirofano,jsonb,text,uuid,uuid)', '{}'),
    ('app.ms_contexto()', '{}'),
    ('app.ms_exigir_programar(jsonb)', '{}'),
    ('app.ms_validar_destino(jsonb,uuid,date,turno_quirurgico)', '{}'),
    ('app.ms_festivo(uuid,date)', '{}'),
    ('app.ms_exigir_festivo(uuid,date,boolean)', '{}'),
    ('app.ms_duracion_sugerida(uuid,text,uuid)', '{}'),
    ('app.ms_subida(text,uuid)', '{}'),
    ('app.ms_puntos_externa(uuid)', '{}'),
    ('app.ms_puntos_piso(uuid)', '{}'),
    ('app.ms_sangre_de(uuid,uuid)', '{}'),
    ('app.quirofano_donadores_de_piso(uuid)', '{}'),
    ('app.ms_respuesta(programaciones_quirofano,jsonb,boolean)', '{}'),
    ('app.ms_crear_programacion(jsonb,text,uuid,uuid,date,turno_quirurgico,integer,boolean,timestamp with time zone,timestamp with time zone,uuid,jsonb,text,boolean,jsonb,uuid)', '{}'),
    ('app.ms_tomar(jsonb,uuid,integer)', '{}'),
    ('app.programacion_repetida(uuid,uuid,jsonb,jsonb,jsonb)', '{}'),
    ('app.programacion_viva(uuid,uuid,jsonb)', '{}'),
    ('app.deshacer_visto(jsonb,boolean)', '{}'),
    ('app.programacion_fijar_hora(uuid,uuid,timestamp with time zone,uuid)', '{}'),
    ('app.lugar_ahora(programaciones_quirofano,jsonb)', '{}'),
    ('app.aviso_se_queda(programaciones_quirofano,integer,jsonb)', '{}'),
    ('app.suspendidas_de(uuid,uuid,uuid[])', '{}'),
    ('app.colegiada_arranque(public.colegiada_ciclos)', '{}'),
    ('app.colegiada_de_semana(uuid,date)', '{}'),
    ('app.colegiada_dias_semana(smallint[])', '{}'),
    ('app.colegiada_poner_dia_junta()', '{}'),
    ('app.colegiada_proximo_de(uuid,public.colegiada_juntas,timestamptz)', '{}'),
    ('app.colegiada_rango_libre(uuid,smallint[],date,daterange)', '{}'),
    ('app.colegiada_siete_que_siguen(smallint)', '{}'),
    ('app.colegiada_sin_huecos(uuid,public.colegiada_juntas,timestamptz)', '{}'),
    ('app.mesa_item_suspendida(uuid,jsonb,boolean,boolean)', '{}'),
    ('app.suspension_abierta(uuid,text,uuid)', '{}'),
    ('app.suspension_resolver(uuid,text,uuid)', '{}'),
    ('app.suspension_exigir(uuid,jsonb)', '{}'),
    ('app.suspension_regresar(programaciones_quirofano)', '{}'),
    ('app.lugar_json(uuid,date,turno_quirurgico,integer,boolean)', '{}'),
    ('app.lugar_visto(jsonb)', '{}'),
    ('app.ms_turno_ordenado(uuid,uuid,uuid,date,turno_quirurgico)', '{}'),
    ('app.programacion_de_ref(uuid,text,uuid,boolean)', '{}'),
    ('app.recien_puesta(programaciones_quirofano, uuid, jsonb)', '{}'),  -- 1489
    ('app.programacion_formar(uuid,uuid,uuid,uuid,date)', '{}'),
    ('app.programacion_vista(programaciones_quirofano)', '{}'),
    ('app.fn_ms_programar(text,uuid,uuid,date,turno_quirurgico,smallint,boolean,integer,uuid,jsonb,text,boolean,boolean,jsonb,uuid,jsonb,jsonb)', '{authenticated}'),
    ('app.fn_ms_mover(uuid,integer,uuid,date,turno_quirurgico,smallint,boolean,boolean,jsonb,uuid,jsonb)', '{authenticated}'),
    ('app.fn_ms_ordenar_turno(uuid,date,turno_quirurgico,jsonb,jsonb,jsonb,uuid)', '{authenticated}'),
    ('app.fn_ms_desprogramar(uuid,integer,jsonb,uuid,jsonb)', '{authenticated}'),
    ('app.fn_ms_duracion(uuid,integer,integer,jsonb,uuid)', '{authenticated}'),
    ('app.fn_ms_reprogramar(uuid,uuid,date,turno_quirurgico,smallint,boolean,integer,uuid,boolean,boolean,jsonb)', '{authenticated}'),
    ('app.ms_exigir_sin_junta(uuid,date)', '{}'),
    ('app.ms_avisar_prestamo(uuid,mesa_prestamos)', '{}'),
    ('app.ms_prestamo_respuesta(mesa_prestamos,boolean)', '{}'),
    ('app.ms_tomar_prestamo(uuid,uuid,date,turno_quirurgico,integer,uuid)', '{}'),
    ('app.fn_ms_prestar(uuid,date,turno_quirurgico,boolean,uuid,integer,jsonb)', '{authenticated}'),
    ('app.fn_ms_recuperar(uuid,integer,jsonb,uuid)', '{authenticated}'),
    ('app.mesa_cirugia_json_1155(programaciones_quirofano,boolean)', '{}'),
    ('app.mesa_turno_json_1155(jsonb,uuid,date,turno_quirurgico)', '{}'),
    ('app.ms_cirugia_json(programaciones_quirofano,boolean)', '{}'),
    ('app.ms_prestamo_json(mesa_prestamos,uuid)', '{}'),
    ('app.ms_turno_json(jsonb,uuid,date,turno_quirurgico)', '{}'),
    -- Los turnos y su configuración, una vez por lectura: internas de ms_semana, ms_mes, mesa_semana y mesa_mes.
    ('app.mesa_config_turnos(uuid,uuid[])', '{}'),
    ('app.mesa_horas_con(uuid,uuid,date,turno_quirurgico,jsonb,jsonb,integer,integer)', '{}'),
    ('app.mesa_abierto_con(uuid,salas,date,turno_quirurgico,asignacion_tramo,uuid,text)', '{}'),
    ('app.mesa_turnos_de(uuid,date,date,uuid[],boolean)', '{}'),
    ('app.mesa_libres(jsonb,jsonb)', '{}'),
    ('app.mesa_turno_json_1155_con(jsonb,uuid,date,turno_quirurgico,jsonb,jsonb,boolean)', '{}'),
    ('app.mesa_turno_json_con(jsonb,uuid,date,turno_quirurgico,jsonb,jsonb,boolean)', '{}'),
    ('app.ms_turno_json_con(jsonb,uuid,date,turno_quirurgico,jsonb,jsonb)', '{}'),
    ('app.ms_sesion_json()', '{}'),
    ('app.ms_semana(date)', '{authenticated}'),
    ('app.ms_mes(date)', '{authenticated}'),
    ('app.ms_material(boolean,boolean,text)', '{}'),
    ('app.ms_cola()', '{authenticated}'),
    ('app.ms_tomar_sala(uuid,integer,boolean)', '{}'),
    ('app.fn_ms_ofrecer(uuid,boolean,integer,jsonb,uuid)', '{authenticated}'),
    ('app.fn_ms_cerrar_fecha(uuid,date,turno_quirurgico,text,jsonb,uuid)', '{authenticated}'),
    ('app.fn_ms_quitar_cierre(uuid,integer,jsonb,uuid)', '{authenticated}'),
    ('app.fn_mesa_guardar_permitidos_1187(uuid,boolean,jsonb,integer)', '{}'),
    ('app.mesa_configuracion_salas_1180()', '{}'),
    -- 1225 · Configuración única de salas (S5): tiempo de sala en la lectura y «Deshacer» de quitar.
    ('app.mesa_configuracion_1155()', '{}'),
    ('app.fn_ms_restaurar_sala(uuid,jsonb,uuid)', '{authenticated}'),
    -- 1230 · Mi servicio (S6): lo que ya estaba en las salas y los datos de la ficha.
    ('app.ms_heredar_ajenas(uuid)', '{}'),
    ('app.ms_cirugia_json_1204(programaciones_quirofano,boolean)', '{}'),
    ('app.fn_ms_datos(uuid,integer,uuid,jsonb,text,jsonb,uuid)', '{authenticated}'),
    -- 1244 · «Cama o externo» en la mesa.
    ('app.procedencia_normal(text)', '{}'),
    ('app.mesa_procedencia(programaciones_quirofano)', '{}'),
    ('app.pendiente_pasa_procedencia()', '{}'),
    ('app.fn_mesa_poner_procedencia(uuid,text,jsonb,uuid)', '{authenticated}'),
    -- 1245–1247 · Programación oficial: copia por día, anestesiólogo, liberar, papel y aviso.
    ('app.mesa_anestesiologo_fijo()', '{}'),
    ('app.oficial_ahora(uuid)', '{}'),
    ('app.oficial_minuto()', '{}'),
    ('app.oficial_habil(uuid,date)', '{}'),
    ('app.oficial_habil_junto(uuid,date,integer)', '{}'),
    ('app.oficial_paquete(uuid,date)', '{}'),
    ('app.oficial_momento(uuid)', '{}'),
    -- La dirección pública de la programación (1334 y 1394).
    ('app.fn_programacion_enlace(text, uuid, bytea, integer, uuid, integer, text)', '{authenticated}'),
    ('app.programacion_enlace_de(bytea)', '{}'),
    ('app.programacion_enlace_vigentes(uuid, date[], date)', '{}'),
    ('app.programacion_enlace_huella(uuid, uuid, date[], date)', '{}'),
    ('app.programacion_logo_de(uuid, uuid)', '{}'),
    ('app.oficial_fila_publica(jsonb, jsonb, date)', '{}'),
    ('app.programacion_del_dia(bytea, text)', '{service_role}'),
    ('app.programacion_del_dia_huella(bytea, text)', '{service_role}'),
    ('app.programacion_del_dia_logo(bytea, text)', '{service_role}'),
    ('app.oficial_enlace_inventado(text)', '{}'),
    ('app.mesa_anestesiologo_de(uuid,date,uuid,turno_quirurgico,uuid,timestamp with time zone)', '{}'),
    ('app.oficial_filas(uuid,date)', '{}'),
    ('app.oficial_lugar(jsonb,date)', '{}'),
    ('app.oficial_cambios(jsonb,jsonb,date)', '{}'),
    ('app.oficial_publicar_servicios(uuid,date,uuid)', '{}'),
    ('app.oficial_publicar_primera(uuid,uuid,date)', '{}'),
    ('app.oficial_guardar(personal,date,timestamp with time zone)', '{}'),
    ('app.oficial_procedencia(uuid,jsonb)', '{}'),
    ('app.oficial_al_dia(uuid,date,jsonb,uuid)', '{}'),
    ('app.fn_mesa_liberar_oficial(date[])', '{authenticated}'),
    ('app.fn_mesa_version_oficial(date,integer)', '{authenticated}'),
    ('app.fn_mesa_poner_anestesiologo(date,uuid,turno_quirurgico,uuid,text,jsonb,uuid)', '{authenticated}'),
    -- 1362 · Quirófano sin pisarse: cómo se compara un código.
    ('app.codigo_visto(text,text)', '{}'),
    ('app.fn_mesa_papel_oficial(date[],integer,text)', '{authenticated}'),
    ('app.oficial_aviso(jsonb)', '{}'),
    ('app.mesa_avisos_1175()', '{}'),
    ('app.fn_mesa_avisos_vistos_1175(uuid[])', '{}'),
    -- 1409 · Agenda del servicio: guardar es del jefe; la lectura, de todo el servicio.
    ('app.agenda_del_servicio(date,date)', '{authenticated}'),
    ('app.fn_guardar_ausencia(uuid,uuid,jsonb,jsonb,jsonb,uuid)', '{authenticated}'),
    ('app.fn_quitar_ausencia(uuid,jsonb,uuid)', '{authenticated}'),
    ('app.fn_suplente_de_guardia(date,uuid,jsonb,uuid)', '{authenticated}'),
    ('app.fn_guardar_evento(uuid,jsonb,date,jsonb,uuid)', '{authenticated}'),
    ('app.fn_quitar_evento(uuid,date,jsonb,uuid)', '{authenticated}'),
    ('app.fn_marcar_sin_vacaciones(date,date,text,uuid)', '{authenticated}'),
    ('app.fn_quitar_sin_vacaciones(uuid)', '{authenticated}'),
    ('app.fn_regresar_evento(uuid,date,uuid,jsonb)', '{authenticated}'),
    ('app.fn_guardar_reglas_residentes(jsonb,jsonb,uuid)', '{authenticated}'),
    ('app.fn_decidir_r1(integer,text,jsonb,uuid)', '{authenticated}'),
    ('app.agenda_ausencia_datos(ausentismos)', '{}'),
    -- 1446 y 1465 · Suplente de fuera: piezas internas.
    ('app.es_de_fuera(uuid)', '{}'),
    ('app.suplente_de_fuera(personal, jsonb)', '{}'),
    ('app.exigir_matricula_sin_suplente(uuid,uuid,text)', '{}'),
    ('app.paso_a_base_con_su_turno(personal)', '{}'),
    -- 1448 · Suplente de fuera en Quirófano: piezas internas.
    ('app.opera_ese_dia(uuid, uuid, date)', '{}'),
    ('app.cirujano_para_elegir(personal)', '{}'),
    ('app.agenda_evento_datos(eventos_servicio)', '{}'),
    ('app.agenda_evento_sin_dia(eventos_servicio,date,jsonb)', '{}'),
    ('app.agenda_exigir_datos(jsonb,text[],boolean)', '{}'),
    ('app.agenda_guardia(uuid,date,jsonb,boolean)', '{}'),
    ('app.agenda_entraron_despues(uuid,date,jsonb)', '{}'),
    ('app.agenda_poner_suplente_guardia(personal,date,uuid,jsonb,boolean)', '{}'),
    ('app.agenda_revisar_quitar(text,uuid,jsonb,jsonb,jsonb)', '{}'),
    ('app.agenda_soltar_suplentes(personal,date,date)', '{}'),
    ('app.reglas_residentes_de(uuid)', '{}');

  select string_agg(firma, ', ') into culpables
    from lista_blanca where to_regprocedure(firma) is null;
  assert culpables is null, 'En la lista blanca pero no existen: ' || culpables;

  with propias as (
    select p.oid, p.oid::regprocedure::text as firma, p.prorettype = 'trigger'::regtype as disparador,
           coalesce(array(select r.rolname::text from aclexplode(p.proacl) a
                            join pg_roles r on r.oid = a.grantee
                           where a.privilege_type = 'EXECUTE' and r.rolname <> o.rolname
                           order by 1), '{}') as reales
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      join pg_roles o on o.oid = p.proowner
     where n.nspname in ('app', 'auditoria', 'privado', 'public')
       and not exists (select from pg_depend d
                        where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
  )
  select string_agg(format('%s (tiene %s, debe %s)', x.firma, x.reales, coalesce(x.esperados::text, 'NO ESTÁ EN LA LISTA')), '; ' order by x.firma)
    into culpables
    from (select pr.firma, pr.reales,
                 case when pr.disparador then '{}'::text[] else l.roles end as esperados
            from propias pr
            left join lista_blanca l on to_regprocedure(l.firma) = pr.oid) x
   where x.esperados is null
      or (select array_agg(e order by e) from unnest(x.esperados) e) is distinct from
         nullif(x.reales, '{}');
  assert culpables is null, 'Ejecución de funciones fuera de la lista blanca: ' || culpables;
end $$;

-- 13. Coherencia: lo que el catálogo usa debe poder ejecutarlo quien lo dispara
--     (políticas → authenticated; CHECK, valores por omisión, columnas generadas y vistas →
--     authenticated y service_role; una función invoker concedida a un rol → lo que llame).
do $$
declare culpables text;
begin
  with usos as (
    select d.refobjid as funcion,
           case d.classid when 'pg_policy'::regclass then array['authenticated']
                          else array['authenticated', 'service_role'] end as roles,
           d.classid::regclass::text as donde
      from pg_depend d join pg_proc p on p.oid = d.refobjid join pg_namespace n on n.oid = p.pronamespace
     where d.refclassid = 'pg_proc'::regclass and n.nspname in ('app', 'auditoria', 'privado')
       and d.classid in ('pg_policy'::regclass, 'pg_constraint'::regclass,
                         'pg_attrdef'::regclass, 'pg_rewrite'::regclass)
  )
  select string_agg(distinct format('%s para %s (%s)', u.funcion::regprocedure, r, u.donde), ', ')
    into culpables
    from usos u cross join unnest(u.roles) r
   where not has_function_privilege(r, u.funcion, 'EXECUTE');
  assert culpables is null, 'Funciones del catálogo sin EXECUTE para quien las dispara: ' || culpables;

  with llamadas as (
    select p.oid as llamadora, r.rolname, m[1] as esquema, m[2] as nombre
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      cross join lateral regexp_matches(p.prosrc, '(app|auditoria)\.([a-z0-9_]+)\s*\(', 'g') m
      cross join (values ('authenticated'), ('service_role'), ('trabajador_mensajes')) r (rolname)
     where n.nspname in ('app', 'auditoria') and not p.prosecdef
       and p.prorettype <> 'trigger'::regtype
       and has_function_privilege(r.rolname, p.oid, 'EXECUTE')
  )
  select string_agg(distinct format('%s llama a %s.%s sin EXECUTE para %s',
                                    l.llamadora::regprocedure, l.esquema, l.nombre, l.rolname), '; ')
    into culpables
    from llamadas l
   where not exists (select from pg_proc q join pg_namespace qn on qn.oid = q.pronamespace
                      where qn.nspname = l.esquema and q.proname = l.nombre
                        and has_function_privilege(l.rolname, q.oid, 'EXECUTE'));
  assert culpables is null, 'Funciones invoker que llaman lo que su rol no puede: ' || culpables;
end $$;

-- 14. Todas las cadenas de auditoría íntegras. Si falla tras correr un guion de prueba, su
--     limpieza borró filas de una cadena ajena (p. ej. la global de unidades): borra solo
--     las cadenas de los servicios que el guion creó.
do $$
declare culpables text;
begin
  select string_agg(format('%s → %s', c.cadena_id, (auditoria.verificar_cadena(
           nullif(c.cadena_id, '00000000-0000-0000-0000-000000000000'))).motivo), ', ')
    into culpables
    from auditoria.cadenas c
   where auditoria.verificar_cadena(nullif(c.cadena_id, '00000000-0000-0000-0000-000000000000')) is not null;
  assert culpables is null, 'Cadenas de auditoría rotas: ' || culpables;
end $$;

-- 15. Storage (0018): los buckets de la app son privados y sus políticas en storage.objects
--     son solo para authenticated y solo de lectura o inserción (nada para anon, ni update ni
--     delete). Sin Storage (Postgres simple sin sustituto) no hay nada que revisar.
do $$
declare culpables text;
begin
  if to_regclass('storage.objects') is null then
    return;
  end if;
  execute $q$
    select string_agg(id, ', ') from storage.buckets
     where id in ('evidencia', 'snapshots', 'temporal', 'respaldos', 'identidad', 'anuncios') and public$q$ into culpables;
  assert culpables is null, 'Buckets de la app públicos: ' || culpables;
  execute $q$select count(*)::text from storage.buckets
               where id in ('evidencia', 'snapshots', 'temporal', 'respaldos', 'identidad', 'anuncios')$q$ into culpables;
  assert culpables = '6', 'Faltan buckets de la app (hay ' || culpables || ' de 6)';

  select string_agg(p.polname, ', ') into culpables
    from pg_policy p
   where p.polrelid = 'storage.objects'::regclass and p.polname like 'gestor\_%'
     and (p.polcmd not in ('r', 'a')
          or p.polroles <> array[(select oid from pg_roles where rolname = 'authenticated')]);
  assert culpables is null, 'Políticas de Storage de la app que no son solo lectura/inserción de authenticated: ' || culpables;

  select string_agg(p.polname, ', ') into culpables
    from pg_policy p
   where p.polrelid = 'storage.objects'::regclass and p.polcmd in ('w', 'd', '*')
     and (pg_get_expr(p.polqual, p.polrelid) ~ '(evidencia|snapshots|temporal|respaldos|identidad)'
          or p.polroles @> array[0::oid]);
  assert culpables is null, 'Políticas de update/delete que alcanzan los buckets de la app: ' || culpables;

  -- 1533: lo clínico se lee solo por el servidor de la app.
  select string_agg(p.polname, ', ') into culpables
    from pg_policy p
   where p.polrelid = 'storage.objects'::regclass and p.polcmd in ('r', '*')
     and (pg_get_expr(p.polqual, p.polrelid) ~ '(evidencia|snapshots|temporal|respaldos)'
          or pg_get_expr(p.polqual, p.polrelid) !~ 'bucket_id' or p.polroles @> array[0::oid]);
  assert culpables is null, 'Políticas de lectura que alcanzan los archivos clínicos: ' || culpables;
end $$;

-- 16. Sin privilegios implícitos (0102). El proyecto hospedado NO da privilegios por omisión en
--     public a anon, authenticated ni service_role: lo que la app usa debe concederlo su
--     migración. a) Los privilegios por omisión de quien crea las tablas (el dueño de
--     public.archivos, el rol que corre las migraciones) no dan nada a esos tres roles. b) La clave
--     de servicio solo tiene lo que el servidor lee directo (lista blanca, por columna); todo lo
--     demás lo hace con funciones security definer. Agregar un .from() con la clave de servicio
--     obliga a decidirlo aquí y en una migración.
do $$
declare culpables text;
begin
  select string_agg(format('%s %s → %s', d.defaclobjtype, coalesce(d.defaclnamespace::regnamespace::text, '(todos)'),
                           r.rolname), ', ') into culpables
    from pg_default_acl d
    cross join lateral aclexplode(d.defaclacl) a
    join pg_roles r on r.oid = a.grantee
   where d.defaclrole = (select relowner from pg_class where oid = 'public.archivos'::regclass)
     and (d.defaclnamespace = 'public'::regnamespace or d.defaclnamespace = 0)
     and d.defaclobjtype in ('r', 'S')
     and r.rolname in ('anon', 'authenticated', 'service_role');
  assert culpables is null, 'Privilegios por omisión en public (en la nube no existen): ' || culpables;

  create temp table servicio_permitido (tabla text, columna text, privilegio text) on commit drop;
  insert into servicio_permitido values
    ('archivos', 'id', 'SELECT'), ('archivos', 'bucket', 'SELECT'), ('archivos', 'ruta', 'SELECT'),
    ('atencion_anuncios', 'servicio_id', 'SELECT'), ('atencion_anuncios', 'imagen', 'SELECT'),
    ('atencion_anuncios', 'retirado', 'SELECT'), ('atencion_anuncios', 'actualizado_en', 'SELECT');

  select string_agg(format('%s.%s %s', c.relname, a.attname, p.privilegio), ', ' order by 1) into culpables
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
    cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('REFERENCES')) p (privilegio)
   where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm')
     and has_column_privilege('service_role', c.oid, a.attnum, p.privilegio)
     and not exists (select from servicio_permitido s
                      where s.tabla = c.relname and s.columna = a.attname and s.privilegio = p.privilegio);
  assert culpables is null, 'service_role con privilegios fuera de la lista blanca: ' || culpables;

  select string_agg(format('%s.%s', s.tabla, s.columna), ', ') into culpables
    from servicio_permitido s
   where not has_column_privilege('service_role', ('public.' || s.tabla)::regclass, s.columna, s.privilegio);
  assert culpables is null, 'A service_role le falta lo que el servidor usa: ' || culpables;
end $$;

-- 17–19. Aislamiento por unidad (docs/propuestas/multiunidad-auditoria-bd.md §7b y §8, reglas
--     1–3). Cada guarda es una función temporal que devuelve los culpables (o null): la misma
--     función corre sobre el esquema real (abajo) y sobre infractores sembrados (20). Las listas
--     blancas son deuda visible: agregar una entrada exige su motivo; quitar el objeto obliga a
--     quitar su entrada (falla "ya no existen").

-- 17. Toda tabla de public tiene unidad_id y servicio_id NOT NULL, o está exenta con motivo (y
--     entonces exige solo las columnas que diga `exige`).
create temp table exentas_pertenencia (tabla text primary key, exige text[] not null, motivo text not null) on commit drop;
insert into exentas_pertenencia values
  ('unidades', '{}', 'raíz: la unidad es ella misma; su política compara su id con app.unidad_id()'),
  ('servicios', '{unidad_id}', 'raíz del servicio: su servicio_id sería su propio id; lleva unidad_id obligatorio'),
  ('cat_diagnosticos', '{}', 'catálogo CIE-10 global, sin datos de pacientes; solo cambia por migración'),
  ('cat_cie9', '{}', 'catálogo CIE-9 global, sin datos de pacientes; solo cambia por migración'),
  ('telegram_entrantes', '{}', 'bitácora de lo que llega al bot: un chat desconocido no tiene servicio (null = nadie lo ve)'),
  ('claves_material_nacional', '{}', 'catálogo nacional de claves de material (IMSS), global, sin datos de pacientes; solo cambia por migración (1266); la capa de cada servicio es claves_material');

create function pg_temp.guarda_pertenencia() returns text language sql stable as $$
  select string_agg(format('%s (%s)', t.relname, t.faltan), ', ' order by t.relname)
    from (select c.relname,
                 array_to_string(array(
                   select col || case when a.attname is null then ' no existe' else ' admite null' end
                     from unnest(coalesce(e.exige, '{unidad_id,servicio_id}')) with ordinality u (col, orden)
                     left join pg_attribute a
                       on a.attrelid = c.oid and a.attname = col and a.attnum > 0 and not a.attisdropped
                    where a.attname is null or not a.attnotnull
                    order by u.orden), '; ') as faltan
            from pg_class c join pg_namespace n on n.oid = c.relnamespace
            left join exentas_pertenencia e on e.tabla = c.relname
           where n.nspname = 'public' and c.relkind in ('r', 'p')) t
   where t.faltan <> ''
$$;

do $$
declare culpables text;
begin
  culpables := pg_temp.guarda_pertenencia();
  assert culpables is null,
    'Tablas de public sin unidad_id y servicio_id NOT NULL (ni exentas con motivo): ' || culpables;
  select string_agg(tabla, ', ') into culpables
    from exentas_pertenencia where to_regclass('public.' || tabla) is null;
  assert culpables is null, 'Exentas de pertenencia que ya no existen: ' || culpables;
end $$;

-- 18. Todo índice único (restricción unique, llave primaria o índice único, parcial o de
--     expresión) de public queda acotado a una unidad. Pasa sin lista blanca si sus columnas
--     llave (no las INCLUDE):
--       a) incluyen servicio_id o unidad_id; o
--       b) incluyen id y la llave primaria de la tabla es (id): un uuid ya es único, el resto es
--          una llave técnica "id + padre" para llaves foráneas compuestas; o
--       c) incluyen una columna que es llave foránea hacia una tabla de public con pertenencia
--          (unidad_id o servicio_id NOT NULL, o unidades): la unicidad queda dentro de un padre que
--          ya es de un solo servicio (p. ej. uno abierto por estancia, una preparación por cirugía).
--     Todo lo demás es unicidad global: va a la lista blanca con motivo, por nombre de índice.
create temp table unicos_exentos (indice text primary key, motivo text not null) on commit drop;
insert into unicos_exentos values
  -- Identidades externas que hoy son de toda la plataforma.
  ('personal_auth_user_id_key', 'una cuenta de Auth = una persona en toda la plataforma (deuda: presencia en varias unidades)'),
  ('telegram_vinculos_pkey', 'un chat de Telegram = un vínculo en toda la plataforma (deuda: llave primaria chat_id)'),
  -- Unicidad global por diseño.
  ('archivos_bucket_ruta_key', 'ruta única en el bucket compartido; la arma la base y empieza con el servicio'),
  ('unidades_clues_key', 'CLUES: clave nacional del establecimiento, única por definición'),
  ('cat_diagnosticos_pkey', 'catálogo global CIE-10: la clave es el código'),
  ('cat_cie9_pkey', 'catálogo global CIE-9: la clave es el código'),
  ('claves_material_nacional_pkey', 'catálogo nacional de claves de material (IMSS): la clave de 10 dígitos es única en todo el país');

create function pg_temp.guarda_unicos() returns text language sql stable as $$
  select string_agg(format('%s.%s', c.relname, x.relname), ', ' order by c.relname, x.relname)
    from pg_index i
    join pg_class c on c.oid = i.indrelid
    join pg_namespace n on n.oid = c.relnamespace
    join pg_class x on x.oid = i.indexrelid
    cross join lateral (select array(select i.indkey[s] from generate_series(0, i.indnkeyatts - 1) s
                                      where i.indkey[s] > 0) as llave) l
   where n.nspname = 'public' and c.relkind in ('r', 'p') and i.indisunique
     and not exists (select from unicos_exentos e where e.indice = x.relname)
     -- a) incluye servicio_id o unidad_id
     and not exists (select from pg_attribute a
                      where a.attrelid = c.oid and a.attnum = any (l.llave)
                        and a.attname in ('servicio_id', 'unidad_id'))
     -- b) incluye id y la llave primaria es (id)
     and not exists (select from pg_index pk join pg_attribute a
                       on a.attrelid = c.oid and a.attnum = pk.indkey[0] and a.attname = 'id'
                      where pk.indrelid = c.oid and pk.indisprimary and pk.indnatts = 1
                        and a.attnum = any (l.llave))
     -- c) incluye una llave foránea hacia una tabla de public con pertenencia
     and not exists (select from pg_constraint f
                       join pg_class r on r.oid = f.confrelid
                      where f.conrelid = c.oid and f.contype = 'f'
                        and r.relnamespace = 'public'::regnamespace
                        and f.conkey && l.llave
                        and (r.relname = 'unidades'
                             or exists (select from pg_attribute ra
                                         where ra.attrelid = r.oid and ra.attnotnull
                                           and not ra.attisdropped
                                           and ra.attname in ('servicio_id', 'unidad_id'))))
$$;

do $$
declare culpables text;
begin
  culpables := pg_temp.guarda_unicos();
  assert culpables is null,
    'Únicos de public sin servicio_id ni unidad_id (ni exentos con motivo): ' || culpables;
  select string_agg(indice, ', ') into culpables
    from unicos_exentos e
   where not exists (select from pg_class x join pg_index i on i.indexrelid = x.oid
                      where x.relname = e.indice and x.relnamespace = 'public'::regnamespace
                        and i.indisunique);
  assert culpables is null, 'Únicos exentos que ya no existen: ' || culpables;
  -- La lista solo baja: sin exentas, la guarda debe señalar a cada una; la que ya cumple se quita.
  update unicos_exentos set indice = '~' || indice;
  select string_agg(substr(e.indice, 2), ', ') into culpables from unicos_exentos e
   where substr(e.indice, 2) <> all (regexp_split_to_array(coalesce(pg_temp.guarda_unicos(), ''), ', |\.'));
  update unicos_exentos set indice = substr(indice, 2);
  assert culpables is null, 'Únicos que ya cumplen; quítalos de unicos_exentos: ' || culpables;
end $$;

-- 19. Toda política RLS de public filtra por la unidad: cada expresión que tenga (USING y WITH
--     CHECK) menciona app.servicio_id() o app.unidad_id() (o una función envolvente de la lista,
--     comprobada abajo) en una rama que no se pueda saltar: dentro de un AND basta un término que
--     filtre; en un OR deben filtrar todas las ramas. Así `true` u `... OR true` no pasan.
create temp table politicas_exentas (tabla text, politica text, motivo text not null,
                                     primary key (tabla, politica)) on commit drop;
insert into politicas_exentas values
  ('cat_diagnosticos', 'diagnosticos_leer', 'catálogo CIE-10 común, sin datos de pacientes, solo lectura'),
  ('cat_cie9', 'cie9_leer', 'catálogo CIE-9 común, sin datos de pacientes, solo lectura'),
  ('sesiones_dispositivo', 'sesiones_leer_propia', 'compara con el id de la propia sesión (app.sesion()), que ya es de un servicio');

-- Funciones envolventes admitidas en lugar de app.servicio_id()/app.unidad_id() (desde 0850, las de
-- Quirófano, que es de la unidad, filtran con app.unidad_quirofano()). Para agregar una: su cuerpo debe llamar a app.servicio_id() o
-- app.unidad_id() (se comprueba abajo) y filtrar con ella.
create temp table politicas_envolventes (funcion text primary key, motivo text not null) on commit drop;
insert into politicas_envolventes values
  ('app.unidad_quirofano', 'Quirófano es de la unidad (0850): app.unidad_id() del jefe y del personal; la de Acceso solo para la colegiada y el moderador con anfitrión; nula para proveedor y kiosko');

-- Parte una expresión deparseada por un operador lógico de nivel superior (fuera de paréntesis y
-- de literales entre comillas).
create function pg_temp.partir_expresion(e text, op text) returns text[] language plpgsql immutable as $$
declare
  partes text[] := '{}';
  nivel int := 0;
  en_texto boolean := false;
  desde int := 1;
  i int := 1;
  n int := length(e);
  ch text;
begin
  while i <= n loop
    ch := substr(e, i, 1);
    if ch = '''' then
      en_texto := not en_texto;
    elsif not en_texto and ch = '(' then
      nivel := nivel + 1;
    elsif not en_texto and ch = ')' then
      nivel := nivel - 1;
    elsif not en_texto and nivel = 0 and substr(e, i, length(op)) = op then
      partes := partes || btrim(substr(e, desde, i - desde));
      i := i + length(op);
      desde := i;
      continue;
    end if;
    i := i + 1;
  end loop;
  return partes || btrim(substr(e, desde));
end $$;

-- ¿El primer paréntesis cierra justo al final? "(a) AND (b)" no está envuelta; "((a) AND (b))" sí.
create function pg_temp.envuelta(e text) returns boolean language plpgsql immutable as $$
declare
  nivel int := 0;
  en_texto boolean := false;
  ch text;
begin
  if left(e, 1) <> '(' or right(e, 1) <> ')' then return false; end if;
  for i in 1 .. length(e) loop
    ch := substr(e, i, 1);
    if ch = '''' then
      en_texto := not en_texto;
    elsif not en_texto and ch = '(' then
      nivel := nivel + 1;
    elsif not en_texto and ch = ')' then
      nivel := nivel - 1;
      if nivel = 0 then return i = length(e); end if;
    end if;
  end loop;
  return false;
end $$;

create function pg_temp.expresion_filtra(e text, patron text) returns boolean language plpgsql immutable as $$
declare
  partes text[];
  p text;
begin
  e := btrim(regexp_replace(e, '\s+', ' ', 'g'));
  -- Quita paréntesis que envuelven toda la expresión.
  while pg_temp.envuelta(e) loop
    e := btrim(substr(e, 2, length(e) - 2));
  end loop;
  partes := pg_temp.partir_expresion(e, ' OR ');
  if array_length(partes, 1) > 1 then
    foreach p in array partes loop
      if not pg_temp.expresion_filtra(p, patron) then return false; end if;
    end loop;
    return true;
  end if;
  partes := pg_temp.partir_expresion(e, ' AND ');
  if array_length(partes, 1) > 1 then
    foreach p in array partes loop
      if pg_temp.expresion_filtra(p, patron) then return true; end if;
    end loop;
    return false;
  end if;
  return e ~ patron;
end $$;

create function pg_temp.guarda_politicas() returns text language plpgsql stable as $$
declare
  patron text;
  culpables text;
begin
  select '\mapp\.(servicio_id|unidad_id)\(\)'
         || coalesce('|' || string_agg(regexp_replace(funcion, '([.()])', '\\\1', 'g') || '\(', '|'), '')
    into patron from politicas_envolventes;
  select string_agg(format('%s.%s', c.relname, p.polname), ', ' order by c.relname, p.polname)
    into culpables
    from pg_policy p join pg_class c on c.oid = p.polrelid
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and not exists (select from politicas_exentas e where e.tabla = c.relname and e.politica = p.polname)
     and ((p.polqual is null and p.polwithcheck is null)
          or (p.polqual is not null
              and not pg_temp.expresion_filtra(pg_get_expr(p.polqual, p.polrelid), patron))
          or (p.polwithcheck is not null
              and not pg_temp.expresion_filtra(pg_get_expr(p.polwithcheck, p.polrelid), patron)));
  return culpables;
end $$;

do $$
declare culpables text;
begin
  culpables := pg_temp.guarda_politicas();
  assert culpables is null,
    'Políticas de public que no filtran por app.servicio_id() ni app.unidad_id() (ni exentas con motivo): '
    || culpables;
  select string_agg(tabla || '.' || politica, ', ') into culpables
    from politicas_exentas e
   where not exists (select from pg_policy p
                      where p.polrelid = to_regclass('public.' || e.tabla) and p.polname = e.politica);
  assert culpables is null, 'Políticas exentas que ya no existen: ' || culpables;
  select string_agg(funcion, ', ') into culpables
    from politicas_envolventes v
   where not exists (select from pg_proc q join pg_namespace qn on qn.oid = q.pronamespace
                      where qn.nspname || '.' || q.proname = v.funcion
                        and q.prosrc ~ 'app\.(servicio_id|unidad_id)\(\)');
  assert culpables is null, 'Envolventes que no existen o no llaman a app.servicio_id()/app.unidad_id(): ' || culpables;
end $$;

-- 21. Escrituras directas de authenticated (0250, f1-endurecer-piso): lista blanca exacta por
--     tabla, privilegio y columna. Lo clínico (estancias, pacientes, cirugías, incapacidades…)
--     va SIEMPRE por funciones security definer con sus reglas; aquí solo queda lo que la app
--     escribe directo hoy (src/app/(personal)/jefatura/acciones.ts y
--     src/lib/servidor/acceso-personal.ts), con su RLS de jefe o de la propia persona. Agregar
--     una escritura directa obliga a justificarla aquí; quitar una que la app ya no usa, también.
do $$
declare culpables text;
begin
  create temp table escritura_permitida (tabla text, privilegio text, columna text, por_que text)
    on commit drop;
  insert into escritura_permitida
  select t, p, c, por_que from (values
    -- Plantilla (jefe): nombre, Telegram y baja/alta de la persona; datos propios de cada tipo.
    -- La app ya los guarda con sus funciones (1320, 1322, 1336 y 1337); directo sigue permitido, con la RLS de jefe.
    ('personal', 'UPDATE', '{nombre_completo,telegram_usuario,activo}', 'fn_editar_persona / fn_baja_persona / fn_reactivar_persona'),
    ('medicos_base', 'UPDATE', '{matricula,turno,orden_rol}', 'fn_editar_persona; orden_rol: fn_reactivar_persona (reingreso)'),
    ('residentes', 'UPDATE', '{grado,matricula,rotante,fin_rotacion}', 'fn_editar_persona / fn_cambiar_rotacion'),
    -- Días quirúrgicos y de consulta (jefe): alta y anulación. Igual: la app usa su función.
    ('asignaciones_semanales', 'INSERT', '{unidad_id,servicio_id,personal_id,dia_semana,actividad}', 'fn_guardar_dias'),
    ('asignaciones_semanales', 'UPDATE', '{anulado_en}', 'fn_guardar_dias'),
    -- Ausencias (jefe): la app ya usa fn_guardar_ausencia y fn_quitar_ausencia (1409). Lo directo se quita unos días
    -- después de publicarlo, para no cortar a quien tenga la app abierta de antes.
    ('ausentismos', 'INSERT', '{unidad_id,servicio_id,personal_id,tipo,desde,hasta}', 'fn_guardar_ausencia'),
    ('ausentismos', 'UPDATE', '{anulado_en}', 'fn_quitar_ausencia'),
    -- Avisos: marcar leído (el jefe los del servicio; el dispositivo los suyos).
    ('notificaciones', 'UPDATE', '{leida_en}', 'marcarAvisoJefe / marcarAvisoLeido / cerrarMiDispositivo'),
    -- Dispositivos (jefe): revocar.
    ('sesiones_dispositivo', 'UPDATE', '{revocada_en}', 'revocarDispositivo (cerrarDispositivosDe usa app.fn_cerrar_equipos_de, 0801)'),
    -- Configuración (jefe): parámetros sin función propia, con versión e historial.
    -- Banderas no (0254): cada opción tiene su función con su rango.
    ('configuracion_servicio', 'UPDATE', '{camas_censables,umbrales,quirofano,turnos_atencion}', 'guardarConfiguracion')
  ) v (t, p, cols, por_que) cross join unnest(cols::text[]) c;

  select string_agg(format('%s.%s %s', c.relname, a.attname, p.privilegio), ', ' order by 1) into culpables
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
    cross join (values ('INSERT'), ('UPDATE')) p (privilegio)
   where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm')
     and has_column_privilege('authenticated', c.oid, a.attnum, p.privilegio)
     and not exists (select from escritura_permitida e
                      where e.tabla = c.relname and e.columna = a.attname and e.privilegio = p.privilegio);
  assert culpables is null, 'authenticated escribe directo fuera de la lista blanca: ' || culpables;

  select string_agg(format('%s.%s %s', e.tabla, e.columna, e.privilegio), ', ') into culpables
    from escritura_permitida e
   where not has_column_privilege('authenticated', ('public.' || e.tabla)::regclass, e.columna, e.privilegio);
  assert culpables is null, 'La lista blanca nombra escrituras que ya no existen (quítalas): ' || culpables;

  -- Toda política de escritura cae en una tabla de la lista (sin grant, una política de escritura
  -- es código muerto que confunde al leer).
  select string_agg(format('%s.%s', c.relname, p.polname), ', ' order by 1) into culpables
    from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and p.polcmd in ('a', 'w', '*')
     and not exists (select from escritura_permitida e where e.tabla = c.relname);
  assert culpables is null, 'Políticas de escritura en tablas sin escritura directa: ' || culpables;
end $$;

-- 22. Quirófano en vivo (0851): toda tabla de public con el disparador `quirofano` (avisa por el
--     tema `quirofano:<unidad>`) entra en la huella app.quirofano_version, que es lo que mira el
--     sondeo de respaldo cuando el aviso se pierde. Cada paquete que agrega una tabla así vuelve a
--     crear la huella sumándola (y conservando lo anterior); si no, sus cambios solo llegan en vivo.
--     La tabla debe leerse en la huella filtrada por la unidad (`x.unidad_id = v_unidad`).
--     Se prueba abajo que detecta una tabla nueva que la olvida.
create or replace function pg_temp.guarda_huella_quirofano() returns text
language sql stable as $$
  select string_agg(c.relname::text, ', ' order by c.relname)
    from pg_trigger g join pg_class c on c.oid = g.tgrelid
   where g.tgname = 'quirofano' and not g.tgisinternal
     and c.relnamespace = 'public'::regnamespace
     and pg_get_functiondef('app.quirofano_version(date, date)'::regprocedure)
         !~ ('from public\.' || c.relname || ' x\s+where (x\.servicio_id = v_servicio and )?x\.unidad_id = v_unidad')
$$;
do $$
begin
  assert (select count(*) from pg_trigger g where g.tgname = 'quirofano' and not g.tgisinternal) > 0,
    'No hay tablas con el disparador quirofano: la guarda no está mirando nada';
  assert pg_temp.guarda_huella_quirofano() is null,
    'Tablas con el disparador quirofano fuera de la huella app.quirofano_version: '
    || pg_temp.guarda_huella_quirofano();
end $$;
savepoint guarda_huella;
create table public.zz_sin_huella (id uuid primary key, unidad_id uuid);
create trigger quirofano after insert or update on public.zz_sin_huella
  for each row execute function app.quirofano_avisar();
do $$
begin
  assert pg_temp.guarda_huella_quirofano() = 'zz_sin_huella',
    'La guarda 22 no detectó una tabla con el disparador quirofano fuera de la huella: '
    || coalesce(pg_temp.guarda_huella_quirofano(), '(nada)');
end $$;
rollback to savepoint guarda_huella;

-- 20. Las guardas 17–19 detectan infractores: se siembran tablas, únicos y políticas que las
--     violan (y otros que las cumplen) y se deshace todo.
savepoint guardas_infractores;

create table public.zz_infractora (
  id uuid primary key,
  servicio_id uuid,                       -- admite null y falta unidad_id
  folio text unique,                      -- único global
  clave text
);
create unique index zz_infractora_clave on public.zz_infractora (lower(clave));
create policy zz_abierta on public.zz_infractora for select using (true);

create table public.zz_correcta (
  id uuid primary key,
  unidad_id uuid not null,
  servicio_id uuid not null,
  estancia_id uuid references public.estancias (id),
  diagnostico text references public.cat_diagnosticos (cie10),
  folio text,
  unique (servicio_id, folio),            -- a) acotado al servicio
  unique (id, estancia_id),               -- b) llave técnica id + padre
  unique (estancia_id),                   -- c) uno por estancia (padre con pertenencia)
  unique (diagnostico)                    -- global: cat_diagnosticos no tiene pertenencia
);
create policy zz_buena on public.zz_correcta for select
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) = 'jefe');
create policy zz_o_true on public.zz_correcta for select
  using (servicio_id = (select app.servicio_id()) or true);
create policy zz_check_abierto on public.zz_correcta for update
  using (servicio_id = (select app.servicio_id())) with check (true);
create policy zz_alta_buena on public.zz_correcta for insert
  with check (unidad_id = (select app.unidad_id()) and servicio_id = (select app.servicio_id()));
-- La envolvente de Quirófano (0850) filtra igual que app.unidad_id().
create policy zz_por_unidad_quirofano on public.zz_correcta for select
  using (unidad_id = (select app.unidad_quirofano()));

do $$
declare obtenido text;
begin
  obtenido := pg_temp.guarda_pertenencia();
  assert obtenido = 'zz_infractora (unidad_id no existe; servicio_id admite null)',
    'La guarda 17 no detectó lo sembrado: ' || coalesce(obtenido, '(nada)');

  obtenido := pg_temp.guarda_unicos();
  assert obtenido = 'zz_correcta.zz_correcta_diagnostico_key, zz_infractora.zz_infractora_clave, '
                    'zz_infractora.zz_infractora_folio_key',
    'La guarda 18 no detectó lo sembrado: ' || coalesce(obtenido, '(nada)');

  obtenido := pg_temp.guarda_politicas();
  assert obtenido = 'zz_correcta.zz_check_abierto, zz_correcta.zz_o_true, zz_infractora.zz_abierta',
    'La guarda 19 no detectó lo sembrado: ' || coalesce(obtenido, '(nada)');

  -- Exentar por motivo las silencia (y solo a ellas).
  insert into exentas_pertenencia values ('zz_infractora', '{servicio_id}', 'prueba');
  insert into unicos_exentos values ('zz_correcta_diagnostico_key', 'prueba');
  insert into politicas_exentas values ('zz_infractora', 'zz_abierta', 'prueba');
  assert pg_temp.guarda_pertenencia() = 'zz_infractora (servicio_id admite null)',
    'Exentar no debe dispensar las columnas que la exención exige';
  assert pg_temp.guarda_unicos() = 'zz_infractora.zz_infractora_clave, zz_infractora.zz_infractora_folio_key',
    'Exentar un único no debe silenciar otros';
  assert pg_temp.guarda_politicas() = 'zz_correcta.zz_check_abierto, zz_correcta.zz_o_true',
    'Exentar una política no debe silenciar otras';
end $$;

rollback to savepoint guardas_infractores;

-- 0809: el bucket de fotos de perfil es privado, solo WebP, y en él la app solo LEE (ninguna
-- política de inserción, update ni delete lo alcanza: sube solo el servidor con la clave).
do $$
declare culpables text;
begin
  if to_regclass('storage.objects') is null then
    return;
  end if;
  execute $q$select count(*)::text from storage.buckets
               where id = 'perfiles' and not public and allowed_mime_types = array['image/webp']$q$
    into culpables;
  assert culpables = '1', 'El bucket «perfiles» falta, es público o acepta otros tipos';
  select string_agg(p.polname, ', ') into culpables
    from pg_policy p
   where p.polrelid = 'storage.objects'::regclass and p.polcmd <> 'r'
     and (pg_get_expr(p.polqual, p.polrelid) ~ 'perfiles'
          or pg_get_expr(p.polwithcheck, p.polrelid) ~ 'perfiles'
          or p.polroles @> array[0::oid]);
  assert culpables is null, 'Políticas de escritura que alcanzan el bucket «perfiles»: ' || culpables;
end $$;

rollback;
