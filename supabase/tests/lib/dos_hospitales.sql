-- Dos hospitales completos y ficticios, para cualquier prueba SQL. Dentro de una transacción:
--   begin;
--   \ir lib/dos_hospitales.sql
--   select pg_temp.entrar('a', 'residente');
--   set local role authenticated;
-- «a» está en la hora del centro y «b» en la de Tijuana. Cada uno tiene otro servicio, sembrado igual: «e» es del hospital «a» y
-- «f» del «b». Lo que sirve para buscar (la cama, el nombre, el NSS, un folio) dice lo mismo en los cuatro, para que se note si
-- algo busca sin su servicio; donde la base no deja repetirlo, lleva la letra. Cada servicio tiene al menos un renglón en toda tabla de public y
-- privado, y ese renglón siempre lleva el mismo id, pg_temp.id_de('a'): así la estancia, su paciente, su cirugía y su
-- material se corresponden sin anotarlos. Las personas y sus sesiones son del 1 al 8 (tabla temporal `personas`).
-- Otro renglón, o uno con lo que la prueba necesite:
--   select pg_temp.agregar('a', 'pendientes', '{"id": 2, "tipo": "ecg", "origen": "manual", "anterior_id": null}');
-- Una tabla nueva entra sola. Si tiene una regla que el valor de relleno no cumple, la siembra se detiene y lo dice:
-- anota el valor en pg_temp.datos_de. Se siembra sin disparadores: no hay bitácora, avisos ni lo que otra tabla crearía sola.

create function pg_temp.id_de(h text, n int default 1) returns uuid language sql immutable as $$
  select (repeat(h, 8) || '-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
grant execute on function pg_temp.id_de(text, int) to authenticated;

create temp table personas (n int primary key, quien text unique, tipo public.tipo_personal, ambito public.ambito_acceso) on commit drop;
insert into personas values
  (1, 'jefe', 'jefe', null), (2, 'suplente', 'medico_base', null), (3, 'moderador', 'moderador', null),
  (4, 'medico_base', 'medico_base', 'personal'), (5, 'residente', 'residente', 'personal'),
  (6, 'colegiada', 'colegiada_medico', 'colegiada'), (7, 'proveedor', 'proveedor', 'proveedor'),
  (8, 'computadora', null, 'personal');
grant select on personas to authenticated;

-- El hospital de cada servicio.
create function pg_temp.hospital_de(h text) returns text language sql immutable as $$ select case h when 'e' then 'a' when 'f' then 'b' else h end $$;
grant execute on function pg_temp.hospital_de(text) to authenticated;

-- Quien usa la base a partir de aquí. El rol se cambia aparte: set local role authenticated.
create function pg_temp.entrar(h text, quien text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.id_de(h, p.n)::text, true),
         set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.id_de(h, p.n), 'role', 'authenticated',
                                                             'session_id', pg_temp.id_de(h, p.n))::text, true)
    from personas p where p.quien = entrar.quien $$;

-- Un renglón: lo que se le da (un id, con su número) y, de relleno, lo obligatorio y las llaves a otras tablas.
-- `letra` va en los textos que sirven para buscar: la misma para los cuatro servicios, o la propia si la base no deja repetirlos.
create function pg_temp.agregar(h text, tabla regclass, datos jsonb default '{}', letra text default 'a') returns void language plpgsql as $$
declare
  fila jsonb;
  columnas text;
begin
  select coalesce(jsonb_object_agg(a.attname, case
           when a.attname = 'unidad_id' then to_jsonb(pg_temp.id_de(pg_temp.hospital_de(h)))
           -- La misma clave contra repetidos en todos los demás: quien la use en el «a» no debe encontrar la de otro.
           when t.typname = 'uuid' and a.attname ~ 'clave' and letra <> h then to_jsonb(pg_temp.id_de('c', coalesce(substring(datos ->> 'id' from '^\d{1,3}$')::int, 1)))
           when t.typname = 'uuid' then to_jsonb(pg_temp.id_de(h))
           when t.typtype = 'e' then (select to_jsonb(e.enumlabel) from pg_enum e where e.enumtypid = t.oid order by e.enumsortorder limit 1)
           when t.typname = 'date' then to_jsonb(current_date)
           when t.typname like 'timestamp%' then to_jsonb(now())
           when t.typname like 'time%' then '"08:00"'
           when t.typname = 'bool' then 'true'
           when t.typname = 'jsonb' then '{}'
           when t.typname = 'bytea' then to_jsonb(sha256(concat(letra, a.attname, datos ->> 'id')::bytea))
           -- Un folio más alto en los demás: quien cuente los de todos daría otro número.
           when t.typcategory = 'N' then case when a.attname = 'folio' then to_jsonb(strpos('abef', h)) else '1' end
           when t.typcategory = 'A' then '[]'
           -- Texto: el primero de su lista cerrada, si la tiene.
           else to_jsonb(coalesce((select substring(pg_get_constraintdef(k.oid) from '\(' || a.attname || ' = ANY \(ARRAY\[''([^'']+)''') as v
                                     from pg_constraint k where k.conrelid = tabla and k.contype = 'c' order by v limit 1),
                                  case when exists (select from pg_index i where i.indrelid = tabla and i.indisunique and a.attnum = any (i.indkey))
                                       then 'Dato ' || letra else 'Dato ' || h end)) end), '{}') || datos
         || coalesce((select jsonb_object_agg(d.key, pg_temp.id_de(h, d.value::text::int)) from jsonb_each(datos) d
                       where jsonb_typeof(d.value) = 'number' and exists (select from pg_attribute u
                              where u.attrelid = tabla and u.attname = d.key and u.atttypid = 'uuid'::regtype)), '{}')
    into fila
    from pg_attribute a join pg_type t on t.oid = a.atttypid
   where a.attrelid = tabla and a.attnum > 0 and not a.attisdropped and a.attgenerated = '' and a.attidentity = ''
     and (a.attnotnull and not a.atthasdef or t.typname = 'uuid' and (a.attnotnull or a.attname ~ '(_id|clave_idempotencia)$'));
  select string_agg(quote_ident(k), ', ') into columnas from jsonb_object_keys(fila) k;
  execute format('insert into %s (%s) select %2$s from jsonb_populate_record(null::%1$s, $1)', tabla, columnas) using fila;
exception when unique_violation or exclusion_violation then
  if letra = h then raise; end if;
  perform pg_temp.agregar(h, tabla, datos, h);
when others then
  raise exception 'No se pudo sembrar % (%). Anota su valor en pg_temp.datos_de (supabase/tests/lib/dos_hospitales.sql).', tabla, sqlerrm;
end $$;

-- Lo que el relleno no adivina: valores con reglas y el estado que hace útil al renglón.
create function pg_temp.datos_de(h text, letra text default 'a') returns table (tabla text, datos jsonb, orden bigint) language sql as $$
  with v as (
    select pg_temp.id_de(h) id, now() ahora, now() - interval '1 hour' antes, now() + interval '1 day' despues,
           date_trunc('week', current_date)::date lunes, strpos('abef', letra) n,
           (select clave from public.claves_material_nacional order by clave limit 1) clave, repeat(letra, 20) largo)
  select t.tabla, t.datos, row_number() over () from v, lateral (values
    ('unidades', jsonb_build_object('nombre', 'Hospital ' || h, 'zona_horaria', case h when 'a' then 'America/Mexico_City' else 'America/Tijuana' end)),
    ('servicios', jsonb_build_object('nombre', 'Servicio ' || h, 'clave', 'servicio-' || h)),
    ('medicos_base', jsonb_build_object('personal_id', 4)),
    ('medicos_base', jsonb_build_object('personal_id', 2)),
    ('residentes', jsonb_build_object('personal_id', 5, 'grado', 'R2')),
    ('colegiada_miembros', jsonb_build_object('personal_id', 6, 'tipo', 'colegiada_medico', 'servicio_origen_nombre', 'Servicio externo ' || h, 'referencia_externa', id)),
    ('proveedores_miembros', jsonb_build_object('personal_id', 7, 'referencia_externa', 1)),
    ('suplencias_jefatura', jsonb_build_object('personal_id', 2, 'desde', current_date - 3, 'hasta', current_date + 3)),
    ('moderadores_colegiada', jsonb_build_object('personal_id', 3)),
    ('pacientes', jsonb_build_object('nombre_completo', 'Paciente ' || letra, 'nss', '990000000' || n, 'agregado', '1M1980OR', 'fusionado_en_id', null)),
    ('estancias', jsonb_build_object('cama', 'C-' || letra, 'edad_al_ingreso', 46, 'ingreso_en', now() - interval '2 days', 'diagnostico_cie10', 'S72.0',
       'diagnostico_texto', 'Fractura ' || h, 'medico_tratante_id', 4, 'reingreso_de_id', null, 'suplente_cirujano_id', null,
       'suplente_de_id', null, 'rol_previo_personal_id', null, 'ingreso_de_cirugia_id', null)),
    ('camas', jsonb_build_object('identificador', 'C-' || letra)),
    ('camas', jsonb_build_object('id', 2, 'identificador', 'D-' || letra)),
    ('pendientes', jsonb_build_object('origen', 'manual', 'anterior_id', null)),
    ('cirugias', jsonb_build_object('estado', 'programada', 'separada_en', ahora)),
    ('programaciones_quirofano', jsonb_build_object('inicio', ahora + interval '1 day', 'fin', ahora + interval '26 hours', 'fecha', current_date + 1,
       'turno', 'matutino', 'espacio', 1, 'estado', 'programada', 'cirugia_otro_id', null)),
    ('procedimiento_correcciones', jsonb_build_object('cirugia_otro_id', null)),
    ('archivos', jsonb_build_object('tipo', 'estudio', 'bucket', 'evidencia', 'mime', 'image/jpeg', 'ruta', id || '/estudio/2026/12/' || id || '.jpg',
       'subido_en', ahora, 'sha256', sha256(letra::bytea), 'recurso_tipo', 'estancia')),
    ('adjuntos', jsonb_build_object('tipo', 'estudio', 'modalidad', 'rx', 'bateria_id', null)),
    ('altas_diferidas', jsonb_build_object('grave', false, 'estado_previo', 'prealta')),
    ('cambios_de_servicio', jsonb_build_object('servicio_destino', 'Medicina interna', 'motivo', 'Dato ' || h)),
    ('censos_diarios', jsonb_build_object('contenido', '{"censo": []}'::jsonb)),
    ('programaciones_guardadas', jsonb_build_object('contenido', '{"lectura": {}}'::jsonb)),
    ('colegiadas_guardadas', jsonb_build_object('contenido', '{"lectura": {"turnos": [], "fueraDeTurno": []}, "alergias": {}}'::jsonb)),
    ('solicitud_externa_estudios', jsonb_build_object('antes', current_date - 30, 'fecha', current_date - 1)),
    ('cirugia_suspensiones', jsonb_build_object('causa', (app.causas_de('suspendida'))[1], 'grupo', app.causa_grupo((app.causas_de('suspendida'))[1]),
       'reprogramada_en_id', null, 'egreso_estancia_id', null, 'salida_estancia_id', null, 'operada_en_id', null)),
    ('cirugia_urgencias', jsonb_build_object('folio_texto', 'UR-261201-0' || n)),
    ('claves_equivalentes', jsonb_build_object('clave_b', 'Dato ' || letra || '2')),
    ('cola_orden', jsonb_build_object('cirugia_id', null)),
    ('colegiada_actas', jsonb_build_object('numero', '1/2026', 'foto_subida_en', ahora)),
    ('colegiada_ciclos', jsonb_build_object('semana', lunes, 'rango', format('[%s,%s)', lunes, lunes + 7), 'carga_desde', antes, 'junta_en', antes, 'limite_en', ahora + interval '20 hours')),
    ('colegiada_compromisos', jsonb_build_object('revisado_en_ciclo_id', null)),
    ('colegiada_juntas', jsonb_build_object('dia_semana', 4, 'rango_dias', '[1, 2, 3, 4, 5]'::jsonb, 'apertura_dia', 1, 'apertura_hora', '08:00', 'limite_hora', '10:00')),
    ('colegiada_pausas', jsonb_build_object('hasta', ahora)),
    ('colegiada_pendientes', jsonb_build_object('nss', '990000000' || n, 'agregado', '1M1980OR', 'duracion_min', 60, 'programacion_id', null, 'solicitud_id', null)),
    ('colegiada_solicitudes_cambio', jsonb_build_object('tipo', 'mover', 'motivo', 'Dato ' || h, 'resultado_programacion_id', null)),
    ('contratos_material', jsonb_build_object('anio', 2026)),
    ('entregas_guardia', jsonb_build_object('entrega_por', 5)),
    ('atencion_personas', jsonb_build_object('nombre', 'Paciente ' || letra, 'nombre_clave', app.nombre_busqueda('Paciente ' || letra), 'telefono', '5550000014', 'nss', '990000000' || n, 'agregado', '1M1980OR',
       'curp', 'XAXX800101HYNXXX0' || app.digito_verificador_curp('XAXX800101HYNXXX0'))),
    ('atencion_comprobantes', jsonb_build_object('tipo', 'error', 'anio', 2026, 'fecha', current_date, 'vence', current_date + 30, 'detalle', 'Dato ' || h,
       'empresa', 'Empresa ' || h, 'de', null, 'a', null, 'token_hash', sha256(convert_to('comprobante ' || letra, 'UTF8')), 'version_clave', 1)),
    ('atencion_anuncios', jsonb_build_object('dibujo', 'aviso', 'titulo', 'Dato ' || h, 'texto', null, 'imagen', null)),
    ('atencion_quejas', jsonb_build_object('anio', 2026, 'fecha', current_date, 'texto', 'Dato ' || h, 'cambio_motivo', 'Dato ' || h, 'cambio_fecha', current_date,
       'cambio_vence', current_date + 30, 'token_hash', sha256(convert_to('queja ' || letra, 'UTF8')), 'version_clave', 1)),
    ('atencion_casos', jsonb_build_object('motivo', 'conflicto', 'texto', 'Dato ' || h)),
    ('atencion_fechas_vistas', jsonb_build_object('fecha', ((ahora + interval '1 day') at time zone case pg_temp.hospital_de(h) when 'a' then 'America/Mexico_City' else 'America/Tijuana' end)::date, 'inicio', ahora + interval '1 day')),
    ('ausentismos', jsonb_build_object('suplente_id', null)),
    ('suplencias_guardia', jsonb_build_object('residente_id', 5)),
    ('rotaciones_residente', jsonb_build_object('residente_id', 5)),
    ('decisiones_r1', jsonb_build_object('anio', 2026)),
    ('eventos_servicio', jsonb_build_object('semanal', false)),
    ('reglas_residentes', jsonb_build_object('periodos', 2, 'dias_periodo', 10, 'minimo_guardia', 2, 'grado_alto', 'R3')),
    ('estancia_egresos_deshechos', jsonb_build_object('motivo', 'Dato ' || h)),
    ('estancia_esperada', jsonb_build_object('cie10_prefijo', 'S72')),
    ('privado.oficial_enlaces', jsonb_build_object('dias', jsonb_build_array(current_date + 1), 'token_hash', sha256(convert_to('enlace ' || letra, 'UTF8')), 'version_clave', 1,
       'caduca_en', despues, 'apagado_por', null)),
    ('eventos_acceso', jsonb_build_object('tipo', 'entrada_pin')),
    ('formatos_emitidos', jsonb_build_object('formato', 'consentimiento')),
    ('fotos_ocupacion', jsonb_build_object('en_curso', false, 'pacientes', 7, 'dias_paciente', 2)),
    ('guardia_rotaciones', jsonb_build_object('orden', jsonb_build_array(id))),
    ('importacion_renglones', jsonb_build_object('clave_aplicada', clave)),
    ('laboratorios', jsonb_build_object('hb', 12)),
    ('laboratorios_del_texto', jsonb_build_object('personalizado_id', null)),
    ('labs_alterados_excepciones', jsonb_build_object('valores', '[{"clave": "hb", "valor": 8, "texto": "Hb 8"}]'::jsonb)),
    ('material_cambios_proveedor', jsonb_build_object('claves', jsonb_build_array(clave), 'empresa_nueva', 1)),
    ('material_usado_renglones', jsonb_build_object('clave', clave, 'cantidad', 1)),
    ('mensajes_salientes', jsonb_build_object('clave_idempotencia', 'mensaje-' || letra)),
    ('mesa_bloqueos', jsonb_build_object('duracion_min', 60)),
    ('mesa_horarios', jsonb_build_object('papel_fin', '14:00')),
    ('mesa_impresiones', jsonb_build_object('semana', lunes)),
    ('mesa_prestamos', jsonb_build_object('tomado_programacion_id', null)),
    ('mesa_peticiones', jsonb_build_object('duracion_min', 60)),
    ('metas_tiempo', jsonb_build_object('cie10_prefijos', '["S72"]'::jsonb, 'horas_rojo', 2)),
    ('notificaciones', jsonb_build_object('tipo', 'prueba', 'recurso_tipo', 'estancia')),
    ('pacientes_agregados_cambiados', jsonb_build_object('agregado_nuevo', '1M1981OR')),
    ('pendiente_actualizaciones', jsonb_build_object('texto', 'Dato ' || h)),
    ('pendiente_resultados', jsonb_build_object('valoracion_id', null)),
    ('pendiente_serie_vueltas', jsonb_build_object('periodo_hasta', despues)),
    ('pendiente_solicitudes', jsonb_build_object('folio', 1)),
    ('programar_eventos', jsonb_build_object('deshace_id', null)),
    ('programaciones_directas', jsonb_build_object('faltaba', '[{}]'::jsonb, 'deshecha_por', null, 'cirugia_id', null)),
    ('protocolo_excepciones', jsonb_build_object('faltaba', '["vpo"]'::jsonb)),
    ('publicaciones_dia', jsonb_build_object('huella', md5(letra))),
    ('quirofano_turnos', jsonb_build_object('fin', '14:00')),
    ('servicios_hospital', jsonb_build_object('abreviatura', case letra when 'a' then 'Or' else 'O' || letra end)),
    ('servicios_hospital', jsonb_build_object('id', 2, 'nombre', 'Otro servicio ' || letra, 'abreviatura', case letra when 'a' then 'Ot' else 'T' || letra end, 'servicio_argus_id', null)),
    ('sistemas_material', jsonb_build_object('origen', 'propio', 'creado_por', 1)),
    ('sistema_renglones', jsonb_build_object('clave', clave, 'juego_id', null)),
    ('claves_material_propias', jsonb_build_object('clave', 'ORT-001', 'descripcion', 'Arpón de rodilla de prueba', 'retirada_en', null, 'retirada_por', null)),
    ('solicitud_material_renglones', jsonb_build_object('clave', clave, 'juego_id', null)),
    ('telegram_entrantes', jsonb_build_object('resultado', 'prueba')),
    ('telegram_vinculos', jsonb_build_object('chat_id', n, 'paciente_id', null)),
    ('turnos', jsonb_build_object('canal', 'jefe')),
    -- Hoy, en la hora de cada hospital.
    ('turnos_jornadas', jsonb_build_object('fecha', (now() at time zone case pg_temp.hospital_de(h) when 'a' then 'America/Mexico_City' else 'America/Tijuana' end)::date)),
    ('valoracion_decisiones', jsonb_build_object('hijo_id', null)),
    ('valoracion_pedidos', jsonb_build_object('hijo_id', 2)),
    ('valoracion_vueltas', jsonb_build_object('siguiente', 'revalora', 'motivo', 'Dato ' || h)),
    ('privado.boletos_acceso', jsonb_build_object('vence_en', despues, 'sesion_id', null, 'codigo_id', null)),
    ('privado.codigos_acceso', jsonb_build_object('vence_en', despues)),
    ('privado.codigos_hospital', jsonb_build_object('codigo', 'hospital-' || letra)),
    ('privado.credenciales_webauthn', jsonb_build_object('id', largo, 'auth_user_id', null)),
    ('privado.enlaces_acceso', jsonb_build_object('personal_id', null, 'para_piso', true)),
    ('privado.invitaciones_registro', jsonb_build_object('codigo', concat_ws('-', repeat(letra, 4), repeat(letra, 4), repeat(letra, 4)))),
    ('privado.registro_cambios', jsonb_build_object('alcance', 'servicio', 'empresa_id', null)),
    ('privado.retos_webauthn', jsonb_build_object('reto', largo)),
    ('privado.solicitudes_acceso', jsonb_build_object('nombre', 'Solicitante ' || letra, 'categoria', 'residente', 'grado', 'R1', 'equipo', sha256(letra::bytea), 'servicio_hospital_id', null, 'personal_id', null)),
    ('privado.telefonos_personal', jsonb_build_object('telefono', '555000000' || n))) t (tabla, datos) $$;

-- Lo que hay uno solo por hospital no se repite en «e» ni en «f»: sus renglones apuntan al del «a» o al del «b».
create function pg_temp.enlazar() returns void language plpgsql as $$
declare
  k record;
begin
  for k in
    select distinct c.conrelid::regclass as tabla, a.attname as columna, c.confrelid::regclass as padre, b.attname as llave
      from pg_constraint c, unnest(c.conkey, c.confkey) u (de, a_cual)
      join pg_attribute a on a.attnum = u.de join pg_attribute b on b.attnum = u.a_cual
     where c.contype = 'f' and a.attrelid = c.conrelid and b.attrelid = c.confrelid and a.atttypid = 'uuid'::regtype
       and c.connamespace in ('public'::regnamespace, 'privado'::regnamespace) and b.attname not in ('unidad_id', 'servicio_id')
  loop
    begin
      execute format('update %1$s x set %2$I = (translate(left(x.%2$I::text, 8), ''ef'', ''ab'') || substr(x.%2$I::text, 9))::uuid
                       where x.%2$I::text ~ ''^(e{8}|f{8})-'' and not exists (select from %3$s p where p.%4$I = x.%2$I)
                         and exists (select from %3$s p where p.%4$I::text = translate(left(x.%2$I::text, 8), ''ef'', ''ab'') || substr(x.%2$I::text, 9))', k.tabla, k.columna, k.padre, k.llave);
    exception when unique_violation then
      -- También es uno solo por hospital, porque cuelga del que ya lo es.
      execute format('delete from %1$s x where x.%2$I::text ~ ''^(e{8}|f{8})-'' and not exists (select from %3$s p where p.%4$I = x.%2$I)', k.tabla, k.columna, k.padre, k.llave);
    end;
  end loop;
end $$;

set local session_replication_role = replica;
do $$
declare
  h text;
  t record;
begin
  foreach h in array array['a', 'b', 'e', 'f'] loop
    insert into auth.users (id, is_anonymous) select pg_temp.id_de(h, n), ambito is not null from personas;
    insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
      select pg_temp.id_de(h, n), pg_temp.id_de(pg_temp.hospital_de(h)), pg_temp.id_de(h), tipo, initcap(replace(quien, '_', ' ')) || ' a',
             case when ambito is null then pg_temp.id_de(h, n) end
        from personas where tipo is not null;
    insert into public.sesiones_dispositivo (id, unidad_id, servicio_id, ambito, personal_declarado_id, nombre_fijo, compartida, origen, enlace_id)
      select pg_temp.id_de(h, n), pg_temp.id_de(pg_temp.hospital_de(h)), pg_temp.id_de(h), ambito, pg_temp.id_de(h, case n when 8 then 5 else n end), n <> 8, n = 8,
             case n when 8 then 'piso' else 'pin' end, case n when 8 then pg_temp.id_de(h) end
        from personas where ambito is not null;
    insert into privado.actividad_sesiones (sesion_id, desbloqueada_en) select pg_temp.id_de(h, n), now() from personas where ambito is not null;
    insert into privado.segundo_factor_sesiones (sesion_auth, user_id) select pg_temp.id_de(h, n), pg_temp.id_de(h, n) from personas where ambito is null;

    -- Todas las demás tablas. Los catálogos nacionales ya vienen con la base; las que llevan txid son marcas de la transacción en curso.
    for t in
      select c.oid::regclass as tabla, coalesce(d.datos, '{}') as datos, d.orden
        from pg_class c left join pg_temp.datos_de(h) d on to_regclass(d.tabla) = c.oid
       where c.relkind in ('r', 'p') and (h in ('a', 'b') or c.oid <> 'public.unidades'::regclass) and c.relnamespace in ('public'::regnamespace, 'privado'::regnamespace)
         and c.oid <> all (array['public.personal', 'public.sesiones_dispositivo', 'privado.actividad_sesiones', 'privado.segundo_factor_sesiones',
                                 'public.cat_diagnosticos', 'public.cat_cie9', 'public.claves_material_nacional']::regclass[])
         and not exists (select from pg_attribute a where a.attrelid = c.oid and a.attname = 'txid')
    loop
      begin
        perform pg_temp.agregar(h, t.tabla, t.datos);
      exception when unique_violation or exclusion_violation then
        begin
          perform pg_temp.agregar(h, t.tabla, coalesce((select d.datos from pg_temp.datos_de(h, h) d where d.orden = t.orden), '{}'), h);
        exception when unique_violation or exclusion_violation then
          -- Uno solo por hospital: es el del «a» o el del «b».
          if h in ('a', 'b') then raise; end if;
        end;
      end;
    end loop;
    insert into storage.objects (bucket_id, name) select bucket, ruta from public.archivos where id = pg_temp.id_de(h);
  end loop;
  perform pg_temp.enlazar();
end $$;
set local session_replication_role = origin;
