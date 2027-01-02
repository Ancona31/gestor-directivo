-- 1547 · Todo lo que se guarda queda anotado en el registro de cambios: qué cambió y de quién, y nada a nombre de otro servicio. Con
-- dos hospitales y dos servicios en cada uno. Una tabla nueva de «public» entra sola: anota, o se declara aquí con su razón.
begin;
\ir lib/dos_hospitales.sql

create temp table no_anotan (tabla text primary key, porque text not null) on commit drop;
insert into no_anotan values
  ('cat_cie9', 'catálogo nacional: solo cambia con una migración'),
  ('cat_diagnosticos', 'catálogo nacional: solo cambia con una migración'),
  ('claves_material_nacional', 'catálogo nacional: solo cambia con una migración'),
  ('servicios', 'solo cambia al instalar un servicio'),
  ('proteccion_guardados', 'interruptor: lo lee cada guardado, no las pantallas'),
  ('pacientes_agregados_cambiados', 'historial: en el mismo guardado cambia pacientes, que sí anota'),
  ('programacion_cambios', 'historial: en el mismo guardado cambia programaciones_quirofano, que sí anota'),
  ('configuracion_historial', 'historial: en el mismo guardado cambia configuracion_servicio, que sí anota'),
  ('importacion_renglones', 'copia del Excel: en el mismo guardado cambia importaciones_contrato, que sí anota'),
  ('miniaturas_de_adjuntos', 'se hace sola a partir de una foto que ya se anotó'),
  ('censos_diarios', 'historial: se lee al abrirlo'),
  ('exportaciones_censos', 'historial: se lee al abrirlo'),
  ('depuraciones_censos', 'historial: se lee al abrirlo'),
  ('fotos_ocupacion', 'una al día, de una tarea: se lee al abrir'),
  ('eventos_acceso', 'bitácora: se lee al abrirla'),
  ('envios_codigo', 'bitácora: se lee al abrirla'),
  ('mensajes_salientes', 'cola de envíos: ninguna pantalla la enseña'),
  ('telegram_entrantes', 'cola de envíos: ninguna pantalla la enseña'),
  ('pendientera_presencias', 'quién está ahora en el modo pendientes: lo dice su latido'),
  ('pendientes_vistos', 'de cada persona: solo cambia lo que ella misma ve'),
  ('prioridad_avisos_vistos', 'de cada persona: solo cambia lo que ella misma ve'),
  ('preferencias_apariencia', 'de cada persona: solo cambia lo que ella misma ve'),
  ('vistas_de_censo', 'de cada persona: solo cambia lo que ella misma ve');

do $$
declare v text;
begin
  -- Anota en las tres (al agregar, cambiar y borrar) con la misma función.
  select string_agg(c.relname, ', ' order by c.relname) into v
    from pg_class c left join no_anotan n on n.tabla = c.relname
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and c.relname <> 'sesiones_dispositivo' and (n.tabla is null) is distinct from
         (select count(*) = 3 and count(distinct t.tgfoid) = 1 and bool_and(t.tgenabled = 'O') from pg_trigger t
           where t.tgrelid = c.oid and t.tgname in ('anotar_nuevas', 'anotar_cambiadas', 'anotar_borradas'));
  assert v is null, E'No anota sus cambios, o anota y está declarada. Ponla en su grupo (como en 1547_cada_tabla_anota.sql) o dila arriba con su razón:\n  ' || v;
  select string_agg(tabla, ', ') into v from no_anotan where to_regclass('public.' || tabla) is null;
  assert v is null, 'Ya no existe: ' || v;
  -- Nadie más llama a estas funciones.
  select string_agg(distinct p.proname, ', ') into v from pg_proc p, unnest(array['anon', 'authenticated', 'service_role']) r
   where p.pronamespace = 'app'::regnamespace and p.proname ~ '^(anotar|registro_sin_pausa)' and has_function_privilege(r, p.oid, 'execute');
  assert v is null, 'Con permiso de más: ' || v;
end $$;

-- En el servicio «a», el id de cada renglón pasa a decir de qué tabla es, y las llaves lo siguen: así se nota si el sujeto se tomó de otra columna.
create function pg_temp.de(tabla text) returns uuid language sql immutable as $$ select md5(tabla)::uuid $$;
set local session_replication_role = replica;
do $$
declare t record; v_id uuid := pg_temp.id_de('a');
begin
  for t in
    select c.oid::regclass as tabla, string_agg(format('%I = case when %1$I = %L then %L::uuid else %1$I end', x.col, v_id, pg_temp.de(x.ref)), ', ') as pone
      from pg_class c join lateral (
        select distinct on (a.attname) a.attname as col, r.relname as ref from pg_constraint k, unnest(k.conkey, k.confkey) u (mia, suya), pg_attribute a, pg_attribute b, pg_class r
         where k.conrelid = c.oid and k.contype = 'f' and a.attrelid = c.oid and a.attnum = u.mia and b.attrelid = k.confrelid and b.attnum = u.suya and b.attname = 'id'
           and r.oid = k.confrelid and r.relnamespace = 'public'::regnamespace and r.relname not in ('unidades', 'servicios', 'personal', 'sesiones_dispositivo', 'archivos')
         order by a.attname, r.relname
      ) x on true
     where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' group by c.oid
    union all
    select c.oid::regclass, format('id = %L', pg_temp.de(c.relname)) from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'id' and a.atttypid = 'uuid'::regtype
     where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname not in ('unidades', 'servicios', 'personal', 'sesiones_dispositivo', 'archivos')
  loop
    if t.pone like 'id = %' then
      execute format('update %s set %s where id = %L', t.tabla, t.pone, v_id);
    else
      execute format('update %s set %s where servicio_id = %L', t.tabla, t.pone, v_id);
    end if;
  end loop;
end $$;
-- Una cirugía por hacer, su pedido y su empresa; y la junta ya subió a este paciente.
update public.cirugias set estado = 'programada', cerrada_en = null, estancia_id = pg_temp.de('estancias') where servicio_id = pg_temp.id_de('a');
update public.mesa_cirugia_datos set ref_tipo = 'estancia', ref_id = pg_temp.de('estancias'), vpo = null, vpa = null, labs = null, subida_en = now(), subida_por = pg_temp.id_de('a') where servicio_id = pg_temp.id_de('a');
set local session_replication_role = origin;

-- Solo lo de anotar: los demás disparadores prohíben o corrigen cambios que aquí no importan.
do $$
declare t record;
begin
  for t in select c.oid::regclass as tabla, array_agg(g.tgname) as anota from pg_class c join pg_trigger g on g.tgrelid = c.oid and g.tgname ~ '^anotar_'
            where c.relnamespace = 'public'::regnamespace group by c.oid loop
    execute format('alter table %s disable trigger all', t.tabla);
    execute (select string_agg(format('alter table %s enable trigger %I', t.tabla, a), '; ') from unnest(t.anota) a);
  end loop;
end $$;

-- Lo anotado desde la última vez: alcance, clase y de qué es el sujeto.
create function pg_temp.anotado() returns text language plpgsql as $$
declare v text;
begin
  assert not exists (select from privado.registro_cambios where servicio_id <> pg_temp.id_de('a') or unidad_id <> pg_temp.id_de('a')), 'anotó a nombre de otro servicio';
  select string_agg(x, ', ' order by x) into v from (
    select concat_ws(' ', r.alcance, r.clase, coalesce((select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and pg_temp.de(c.relname) = r.sujeto),
             case when r.sujeto = pg_temp.id_de('a') then 'todo' else r.sujeto::text end), case when r.dia is not null then 'con día' end) as x
      from privado.registro_cambios r where r.empresa_id is null or r.empresa_id = pg_temp.de('empresas_proveedoras')) y;
  delete from privado.registro_cambios;
  return v;
end $$;
delete from privado.registro_cambios;

-- Cada tabla: se toca su renglón sin cambiarle nada, y se mira qué dejó anotado.
create temp table visto (tabla text, anota text) on commit drop;
do $$
declare t text;
begin
  for t in select c.relname from pg_class c join pg_trigger g on g.tgrelid = c.oid and g.tgname = 'anotar_cambiadas' where c.relnamespace = 'public'::regnamespace
            and c.relname not in ('sesiones_dispositivo', 'unidades') order by 1 loop
    execute format('update public.%I set servicio_id = servicio_id where servicio_id = %L', t, pg_temp.id_de('a'));
    insert into visto values (t, pg_temp.anotado());
  end loop;
end $$;

-- Lo que se espera. Si cambiaste qué anota una tabla, cámbialo aquí a conciencia: una clase de menos es una pantalla que no se entera.
create temp table espera (tablas text, anota text) on commit drop;
insert into espera values
  ('acuses_entrega asignaciones_semanales decisiones_r1 entregas_guardia entregas_pedidas eventos_servicio fechas_sin_vacaciones guardia_asignaciones guardia_rotaciones guardias reglas_residentes suplencias_guardia', 'servicio guardia todo'),
  ('rol_tratante', 'servicio tratante estancias'),  -- 1581
  ('adjuntos archivos baterias_laboratorio laboratorios laboratorios_del_texto laboratorios_personalizados labs_alterados_excepciones valoracion_decisiones valoracion_pedidos valoracion_pelotas valoracion_vueltas valoraciones', 'servicio estudio estancias'),
  ('altas_diferidas altas_iniciadas camas_por_aclarar cambios_de_servicio esperas_de_cama estancia_egresos_deshechos estancia_estados estancias formatos_emitidos manejos_conjuntos pacientes programaciones_directas programar_detenciones programar_eventos protocolo_excepciones protocolo_inicios salidas_de_unidad salidas_operado', 'hospital operado cirugias, hospital operado estancias, servicio paciente estancias'),
  ('atencion_anuncios atencion_casos atencion_comprobantes atencion_fechas_vistas atencion_personas atencion_quejas turnos turnos_jornadas', 'servicio atencion todo'),
  ('ausentismos fotos_perfil jefes telegram_vinculos', 'persona acceso todo, servicio persona todo'),
  ('rotaciones_residente', 'servicio persona todo'),
  ('camas cat_procedimientos cat_servicios_interconsulta configuracion_servicio estancia_esperada metas_tiempo', 'servicio ajuste todo'),
  ('cirugia_cierres_anulados cirugia_material_usado cirugia_preparacion cirugia_suspensiones cirugia_urgencias cirugias incapacidades procedimiento_correcciones solicitudes_externa', 'empresa material solicitudes_material, hospital cirugia cirugias, servicio paciente estancias'),
  ('cirugias_otros_servicios', 'hospital cirugia cirugias_otros_servicios'),
  ('claves_equivalentes juego_claves material_cambios_proveedor sistema_renglones', 'servicio catalogo_material todo'),
  ('claves_material', 'servicio catalogo_material claves_material'),
  ('claves_material_propias', 'servicio catalogo_material claves_material_propias'),
  ('cola_orden', 'servicio cirugia estancias'),
  ('colegiada_actas colegiada_asistencias colegiada_ciclos colegiada_compromisos colegiada_juntas colegiada_pausas colegiada_pendientes colegiada_solicitudes_cambio colegiada_suspendidas_mano colegiadas_guardadas mesa_impresiones mesa_peticiones', 'hospital junta todo'),
  ('mesa_registro', 'hospital cirugia cirugias'),  -- 1579: el renglón de una cirugía, como ella; los demás, más abajo
  ('colegiada_miembros', 'hospital junta aaaaaaaa-0000-4000-8000-000000000006, persona acceso aaaaaaaa-0000-4000-8000-000000000006'),
  ('colegiada_personas', 'hospital junta todo, persona acceso todo'),
  ('contrato_claves contrato_discrepancias contrato_extensiones contrato_grupos contratos_material importaciones_contrato', 'servicio catalogo_material contratos_material'),
  ('empresas_proveedoras', 'empresa catalogo_material empresas_proveedoras, servicio catalogo_material empresas_proveedoras'),
  ('entrega_vigilar pase_vistos', 'servicio pase estancias'),
  ('festivos mesa_liberaciones', 'hospital sala todo con día'),
  ('impresos_quirofano', 'hospital cirugia cirugias con día'),
  ('juegos_material', 'servicio catalogo_material juegos_material'),
  ('material_usado material_usado_costos material_usado_renglones', 'servicio material cirugias'),
  ('medicos_base', 'persona acceso aaaaaaaa-0000-4000-8000-000000000002, persona acceso aaaaaaaa-0000-4000-8000-000000000004, servicio persona aaaaaaaa-0000-4000-8000-000000000002, servicio persona aaaaaaaa-0000-4000-8000-000000000004'),
  ('mesa_anestesiologos mesa_bloqueos mesa_prestamos sala_excepciones', 'hospital sala salas con día'),
  ('mesa_cirugia_datos', 'hospital cirugia estancias'),
  ('mesa_horarios sala_semana_tipo sala_servicios_permitidos salas', 'hospital sala salas'),
  ('moderadores_colegiada', 'hospital junta aaaaaaaa-0000-4000-8000-000000000003, persona acceso aaaaaaaa-0000-4000-8000-000000000003'),
  ('notificaciones', 'persona aviso todo'),
  ('pendiente_donadores pendiente_solicitudes pendientes', 'servicio pendiente estancias'),
  ('pendiente_actualizaciones pendiente_aplazamientos pendiente_envios pendiente_prioridades pendiente_resultados pendiente_resultados_agregados pendiente_tomas prioridad_no_se_pudo', 'servicio tarea estancias'),
  ('pendiente_asignaciones', 'persona asignado todo, servicio tarea estancias'),
  ('pendiente_serie_cambios pendiente_serie_vueltas pendiente_series', 'servicio serie estancias, servicio tarea estancias'),
  ('personal', 'hospital junta aaaaaaaa-0000-4000-8000-000000000002, hospital junta aaaaaaaa-0000-4000-8000-000000000003, hospital junta aaaaaaaa-0000-4000-8000-000000000004, hospital junta aaaaaaaa-0000-4000-8000-000000000005, hospital junta aaaaaaaa-0000-4000-8000-000000000006, hospital junta aaaaaaaa-0000-4000-8000-000000000007, hospital junta todo, persona acceso aaaaaaaa-0000-4000-8000-000000000002, persona acceso aaaaaaaa-0000-4000-8000-000000000003, persona acceso aaaaaaaa-0000-4000-8000-000000000004, persona acceso aaaaaaaa-0000-4000-8000-000000000005, persona acceso aaaaaaaa-0000-4000-8000-000000000006, persona acceso aaaaaaaa-0000-4000-8000-000000000007, persona acceso todo, servicio persona aaaaaaaa-0000-4000-8000-000000000002, servicio persona aaaaaaaa-0000-4000-8000-000000000003, servicio persona aaaaaaaa-0000-4000-8000-000000000004, servicio persona aaaaaaaa-0000-4000-8000-000000000005, servicio persona aaaaaaaa-0000-4000-8000-000000000006, servicio persona aaaaaaaa-0000-4000-8000-000000000007, servicio persona todo'),
  ('programaciones_guardadas publicaciones_dia', 'hospital cirugia todo con día'),
  ('programaciones_quirofano', 'empresa material solicitudes_material, hospital cirugia cirugias con día, servicio paciente estancias'),
  ('proveedores_miembros', 'persona acceso aaaaaaaa-0000-4000-8000-000000000007, servicio persona aaaaaaaa-0000-4000-8000-000000000007'),
  ('quirofano_turnos quirofano_unidad servicios_hospital', 'hospital sala todo'),
  ('residentes', 'persona acceso aaaaaaaa-0000-4000-8000-000000000005, servicio persona aaaaaaaa-0000-4000-8000-000000000005'),
  ('sistemas_material', 'servicio catalogo_material sistemas_material'),
  ('solicitud_externa_estudios', 'hospital cirugia cirugias'),
  ('solicitud_material_claves solicitud_material_opciones solicitud_material_pedidos solicitud_material_renglones solicitudes_material', 'empresa material solicitudes_material, hospital cirugia cirugias, servicio material solicitudes_material, servicio paciente estancias'),
  ('suplencias_jefatura', 'persona acceso aaaaaaaa-0000-4000-8000-000000000002, servicio persona aaaaaaaa-0000-4000-8000-000000000002');
do $$
declare v text;
begin
  select string_agg(format('%s · anotó: %s · se esperaba: %s', tabla, coalesce(v.anota, 'nada'), coalesce(e.anota, 'nada')), E'\n  ') into v
    from visto v full join (select unnest(string_to_array(tablas, ' ')) as tabla, anota from espera) e using (tabla) where v.anota is distinct from e.anota;
  assert v is null, E'No anotó lo que se esperaba:\n  ' || v;
end $$;

-- Agregar y borrar anotan igual que cambiar.
do $$
declare t text;
begin
  foreach t in array array['pendientes', 'pase_vistos', 'festivos', 'solicitud_material_claves'] loop
    execute format('create temp table copia on commit drop as select * from public.%I where servicio_id = %L', t, pg_temp.id_de('a'));
    execute format('delete from public.%I where servicio_id = %L', t, pg_temp.id_de('a'));
    assert pg_temp.anotado() = (select anota from visto where tabla = t), 'al borrar ' || t;
    if t <> 'solicitud_material_claves' then
      execute format('insert into public.%I select * from copia', t);
      assert pg_temp.anotado() = (select anota from visto where tabla = t), 'al agregar ' || t;
    end if;
    drop table copia;
  end loop;
end $$;

-- La bitácora de la mesa: el renglón que no es de una cirugía avisa como la junta.
do $$
begin
  insert into public.mesa_registro (unidad_id, servicio_id, tipo, texto) select unidad_id, servicio_id, 'cerrada', 'De prueba' from public.mesa_registro where servicio_id = pg_temp.id_de('a') limit 1;
  assert pg_temp.anotado() = 'hospital junta todo';
end $$;

-- Lo que cambia de día, de dueño o de empresa avisa a los dos lados.
do $$
declare h uuid := pg_temp.id_de('a'); v_dia date;
begin
  select fecha into v_dia from public.programaciones_quirofano where servicio_id = h;
  update public.programaciones_quirofano set fecha = fecha + 1 where servicio_id = h;
  assert (select array_agg(dia order by dia) from privado.registro_cambios where clase = 'cirugia') = array[v_dia, v_dia + 1], 'el día de antes y el de ahora';
  delete from privado.registro_cambios;
  update public.sala_excepciones set fecha = fecha + 1 where servicio_id = h;
  assert (select count(distinct dia) from privado.registro_cambios where clase = 'sala') = 2, 'la sala, los dos días';
  delete from privado.registro_cambios;
  update public.cirugias set estancia_id = null, origen = 'externa' where servicio_id = h;
  assert exists (select from privado.registro_cambios where clase = 'paciente' and sujeto = pg_temp.de('estancias')), 'el paciente del que se separó la cirugía';
  delete from privado.registro_cambios;
end $$;

-- La empresa a la que le quitan una clave también se entera.
set local session_replication_role = replica;
insert into public.solicitud_material_claves select * from jsonb_populate_record(null::public.solicitud_material_claves, (select to_jsonb(k) from public.solicitud_material_claves k where servicio_id = pg_temp.id_de('e'))
  || jsonb_build_object('id', pg_temp.de('solicitud_material_claves'), 'servicio_id', pg_temp.id_de('a'), 'unidad_id', pg_temp.id_de('a'), 'solicitud_id', pg_temp.de('solicitudes_material'), 'empresa_id', pg_temp.de('empresas_proveedoras')));
set local session_replication_role = origin;
do $$
declare v_otra uuid := pg_temp.de('otra empresa'); h uuid := pg_temp.id_de('a'); r record;
begin
  update public.solicitud_material_claves set empresa_id = v_otra where servicio_id = pg_temp.id_de('a');
  assert (select array_agg(empresa_id order by empresa_id = v_otra) from privado.registro_cambios where alcance = 'empresa') = array[pg_temp.de('empresas_proveedoras'), v_otra], 'las dos empresas';
  delete from privado.registro_cambios;

  -- El acceso: abrir, quitar y renombrar un equipo avisan; usarlo no.
  update public.sesiones_dispositivo set ultimo_uso_en = now() + interval '1 minute' where servicio_id = pg_temp.id_de('a');
  assert not exists (select from privado.registro_cambios), 'usar la app no anota';
  -- A ella y a su servicio, por la lista de equipos; al hospital, solo lo de la colegiada, para quien la modera.
  for r in select * from (values (5, 'persona, servicio'), (7, 'persona, servicio'), (6, 'hospital, persona, servicio')) x (n, alcances) loop
    update public.sesiones_dispositivo set revocada_en = now() where servicio_id = h and personal_declarado_id = pg_temp.id_de('a', r.n) and revocada_en is null;
    assert (select string_agg(alcance, ', ' order by alcance) from privado.registro_cambios where clase = 'acceso' and sujeto = pg_temp.id_de('a', r.n)) = r.alcances
       and not exists (select from privado.registro_cambios where clase <> 'acceso' or sujeto <> pg_temp.id_de('a', r.n)), format('al cerrar el equipo de %s: %s', r.n, pg_temp.anotado());
    delete from privado.registro_cambios;
  end loop;
  -- Al quitarle el segundo factor a una cuenta, también; al usarlo, no.
  insert into privado.segundo_factor_sesiones (sesion_auth, user_id) select gen_random_uuid(), p.auth_user_id from public.personal p where p.id = pg_temp.id_de('a', 3);
  update privado.segundo_factor_sesiones set confirmado_en = now();
  assert not exists (select from privado.registro_cambios), 'usarlo no anota';
  update privado.segundo_factor_sesiones set verificado_en = '-infinity' where user_id = (select auth_user_id from public.personal where id = pg_temp.id_de('a', 3));
  assert pg_temp.anotado() = 'persona acceso ' || pg_temp.id_de('a', 3), 'sin segundo factor';
  -- Un aviso sin destinatario es del servicio.
  update public.notificaciones set destinatario_id = null where servicio_id = h;
  assert pg_temp.anotado() = 'servicio aviso todo', 'el de todos';
  delete from privado.registro_cambios;

  -- Los datos del hospital: en cada uno de sus servicios, y en ninguno del vecino.
  update public.unidades set nombre = nombre where id = pg_temp.id_de('a');
  assert (select array_agg(servicio_id order by servicio_id) from privado.registro_cambios where clase = 'ajuste') = array[pg_temp.id_de('a'), pg_temp.id_de('e')], 'los datos del hospital';
  delete from privado.registro_cambios;

  -- Una instrucción que no toca a nadie no anota; con varios servicios a la vez, cada renglón va a nombre del suyo.
  update public.pendientes set servicio_id = servicio_id where false;
  assert not exists (select from privado.registro_cambios), 'sin renglones, nada';
  update public.pendientes set servicio_id = servicio_id;
  assert (select array_agg(distinct (servicio_id, unidad_id)::text order by (servicio_id, unidad_id)::text) from privado.registro_cambios)
       = (select array_agg(distinct (servicio_id, unidad_id)::text order by (servicio_id, unidad_id)::text) from public.pendientes), 'cada quien lo suyo';
  delete from privado.registro_cambios;

  -- En pausa no se anota nada de ese servicio, y lo del otro sí.
  perform app.pausar_registro(pg_temp.id_de('a'));
  update public.pendientes set servicio_id = servicio_id where servicio_id in (pg_temp.id_de('a'), pg_temp.id_de('e'));
  assert (select array_agg(distinct servicio_id) from privado.registro_cambios) = array[pg_temp.id_de('e')], 'la pausa es de un servicio';
end $$;
rollback;
