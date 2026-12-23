-- Pruebas de la semilla de datos de prueba (F0-16, supabase/seed/semilla.sql): el escenario del
-- censo completo, solo datos evidentemente ficticios, idempotencia (dos corridas = lo mismo, sin
-- filas nuevas en la auditoría) y cadenas íntegras. Las guardas (sin marca, host remoto, base con
-- pacientes reales) están en semilla_guardas.sh.
begin;
set constraints all immediate;  -- encadena la auditoría en cada sentencia para poder verificarla
-- Alta de personal en dos sentencias (persona y datos propios): se comprueba al confirmar (0171).
set constraints public.datos_propios deferred;
select set_config('gestor.semilla', 'local', true) as marca \gset

\ir ../seed/semilla.sql

create temp table conteo_1 as
  select (select count(*) from auditoria.cambios) as auditoria,
         (select count(*) from public.pacientes) as pacientes,
         (select count(*) from public.estancias) as estancias,
         (select count(*) from public.estancia_estados) as estados,
         (select count(*) from public.cirugias) as cirugias,
         (select count(*) from public.personal) as personal,
         (select sum(version) from public.estancias) as versiones,
         (select ultimo_orden from public.rol_tratante) as rol;

do $$
declare
  s constant uuid := '5e3d0000-0000-4000-8000-000000000101';
  n bigint;
begin
  -- Plantilla
  assert (select count(*) from public.personal where servicio_id = s and tipo = 'jefe' and auth_user_id is not null) = 1;
  assert (select count(*) from public.medicos_base where servicio_id = s and orden_rol is not null) = 6;
  assert (select count(*) from public.personal where servicio_id = s and tipo = 'residente') = 9;
  assert (select count(*) from public.residentes where servicio_id = s and rotante and fin_rotacion is not null) = 1, 'un rotante';
  assert (select count(*) from public.guardias where servicio_id = s and activa) = 4, 'cuatro guardias';
  assert (select count(*) from public.guardia_asignaciones where servicio_id = s and anulado_en is null) = 9;
  assert (select nombre from app.guardia_del_dia(s, app.dia_de_guardia(now()))) = 'A', 'hoy cubre A';
  assert jsonb_array_length(app.cobertura_guardia(s, app.dia_de_guardia(now())) -> 'faltan') = 1,
    'la residente de vacaciones falta en su guardia';
  -- Entregas de guardia a guardia (0185): ayer C → D, hoy D → A; ninguna a una persona.
  assert (select string_agg(ge.nombre || '>' || gr.nombre, ',' order by e.entregada_en)
            from public.entregas_guardia e
            join public.guardias ge on ge.id = e.guardia_entrega_id
            join public.guardias gr on gr.id = e.guardia_recibe_id
           where e.servicio_id = s and e.recibe_id is null) = 'C>D,D>A', 'entregas de guardia a guardia';
  assert (select camas_censables from public.configuracion_servicio where servicio_id = s) = 24;
  assert (select count(*) from public.cat_procedimientos where servicio_id = s) > 20, 'catálogos sembrados';

  -- Todos los estados del censo, 24 internados y 2 egresos recientes
  assert (select count(*) from public.estancias where servicio_id = s and egreso_en is null) = 24;
  assert (select count(distinct estado) from public.estancias where servicio_id = s and egreso_en is null)
       = cardinality(enum_range(null::public.estado_estancia)), 'cada estado tiene al menos un paciente';
  assert (select count(*) from public.estancias where servicio_id = s and egreso_en is not null
            and invalidada_en is null) = 2;
  assert (select count(*) from public.estancias where servicio_id = s and invalidada_tipo = 'error') = 1,
    'un ingreso retirado por error';
  assert (select count(*) from public.camas where servicio_id = s and activa) = 24, 'catálogo de camas';
  assert exists (select from public.pendientes where servicio_id = s and del_jefe and visto_en is null),
    'tarea del jefe, nueva para el equipo';
  -- Ronda 3: laboratorios personalizados y adjuntos ficticios (sin archivo real)
  assert (select count(*) from public.laboratorios_personalizados where servicio_id = s and anulado_en is null) = 3;
  assert exists (select from public.laboratorios_personalizados where servicio_id = s and nombre = 'NT-proBNP'
                    and valor_numero = 1450 and unidad = 'pg/mL'), 'NT-proBNP';
  assert exists (select from public.laboratorios_personalizados where servicio_id = s and valor = '1:160'
                    and valor_numero is null), 'resultado que no es número';
  assert (select count(*) from public.adjuntos j join public.archivos a on a.id = j.archivo_id
           where j.servicio_id = s and a.subido_en is not null and a.sha256 is not null and a.anulado_en is null) = 3;
  assert (select count(*) from public.adjuntos where servicio_id = s and tipo = 'documento' and paginas = 2) = 1;
  assert (select count(*) from public.estancias where servicio_id = s and egreso_en is null
            and estado = 'alta_demorada' and length(estado_motivo) > 0) = 2;
  assert (select count(*) from public.estancias where servicio_id = s and egreso_en is null
            and estado = 'prealta' and prealta_hasta > now()) = 2, 'prealtas con su reloj corriendo';

  -- Banderas del censo
  assert (select count(*) from public.estancias where servicio_id = s and egreso_en is null and grave) = 2;
  assert (select count(*) from public.estancias where servicio_id = s and egreso_en is null
            and via_ingreso = 'otro_servicio' and via_ingreso_detalle is not null) = 1, 'en cama de otro servicio';
  assert (select count(*) from public.estancias where servicio_id = s and egreso_en is null
            and cama is null and via_ingreso <> 'otro_servicio') = 2, 'en espera de cama';
  assert (select count(*) from public.estancias where servicio_id = s and egreso_en is null
            and envio_tercer_nivel and envio_tercer_nivel_folio is not null) = 1;
  assert (select count(*) from public.estancias where servicio_id = s and egreso_en is null and anticoagulante) = 3;
  assert (select count(*) from public.estancias e join public.pacientes p on p.id = e.paciente_id
           where e.servicio_id = s and e.egreso_en is null and cardinality(p.alergias) > 0) = 4;
  assert (select count(*) from public.estancias where servicio_id = s and egreso_en is null
            and hb_ultima < 10) = 5, 'hemoglobina fuera de rango';
  assert (select count(*) from public.estancias where servicio_id = s and egreso_en is null
            and via_ingreso = 'consulta_externa'
            and medico_tratante_id = '5e3d0000-0000-4000-8000-000000000212') = 1, 'consulta externa con su médico';
  assert (select count(*) from public.estancias where servicio_id = s and egreso_en is null
            and app.dias_estancia(estancias) > 7) >= 3, 'estancias prolongadas';
  -- (0243) Camas propias 20 de 24; los 2 que esperan cama y la cama fuera del catálogo ya no
  -- cuentan como cama propia (antes: 23); la carga real cuenta a los 24.
  assert (select o.estancias_activas = 20 and o.en_cama_ajena = 1 and o.camas_censables = 24
                 and o.en_espera_cama = 2 and o.fuera_de_catalogo = 1 and o.carga_real = 24
            from app.ocupacion_servicio(s) o), 'ocupación';

  -- Reingreso detectado por la base (su tratante va por la regla de su vía, no el anterior: 0440)
  assert (select count(*) from public.estancias e join public.estancias previa on previa.id = e.reingreso_de_id
           where e.servicio_id = s and e.egreso_en is null and e.reingreso_dias = 12) = 1, 'reingreso';

  -- Rol: todos los internados con médico de base activo; la de vacaciones no recibe a nadie
  assert not exists (select from public.estancias where servicio_id = s and medico_tratante_id is null);
  assert not exists (select from public.estancias
                      where servicio_id = s and medico_tratante_id = '5e3d0000-0000-4000-8000-000000000216');

  -- Cirugías: operados de ayer con cirugía cerrada, en cola, programadas y una suspendida
  assert (select count(*) from public.cirugias where servicio_id = s) = 18;
  assert (select count(*) from public.cirugias
           where servicio_id = s and estado = 'realizada' and cerrada_en is not null
             and app.fecha_bitacora(salida_quirofano) >= app.fecha_bitacora(now()) - 1) >= 3,
    'operados de la bitácora previa o de la actual';
  assert (select count(*) from public.cirugias where servicio_id = s and estado = 'programada') = 3;
  assert (select count(*) from public.cirugias where servicio_id = s and estado = 'en_cola') = 4;
  assert (select count(*) from public.cirugias where servicio_id = s and estado = 'suspendida' and veces_suspendida = 1) = 1;

  -- Solo datos evidentemente ficticios
  assert not exists (select from public.pacientes where unidad_id = '5e3d0000-0000-4000-8000-000000000001'
                      and (nombre_completo !~ '^Paciente Prueba [0-9]{2}$' or nss !~ '^99000000[0-9]{2}$'
                           or not app.agregado_valido(agregado)));
  assert not exists (select from public.personal where servicio_id = s and nombre_completo !~ 'Prueba');
  assert (select email from auth.users where id = '5e3d0000-0000-4000-8000-00000000a001') like '%@ejemplo.invalid';

  -- Auditoría: lo clínico a nombre del jefe de prueba, con la marca de la semilla
  select count(*) into n from auditoria.cambios
   where servicio_id = s and tabla = 'public.estancias' and operacion = 'I'
     and ambito = 'jefe' and personal_declarado_id = '5e3d0000-0000-4000-8000-000000000201'
     and navegador like 'Semilla de datos de prueba%' and contexto_origen = 'servidor';
  assert n = 27, 'ingresos auditados a nombre del jefe: ' || n;
  assert not exists (select from auditoria.cambios where servicio_id = s and ambito <> 'jefe'
                       and tabla in ('public.estancias', 'public.pacientes', 'public.cirugias'));
  -- Lo que fija la semilla no se queda en la sesión
  assert coalesce(current_setting('request.jwt.claim.sub', true), '') = '';
  assert coalesce(current_setting('app.navegador', true), '') = '';
end $$;

-- Lo del censo (0040–0043): por sus funciones, a nombre del jefe de prueba
do $$
declare
  s constant uuid := '5e3d0000-0000-4000-8000-000000000101';
  c jsonb;
begin
  assert (select count(*) from public.laboratorios where servicio_id = s) = 22, 'un laboratorio por paciente con Hb';
  assert not exists (select from public.estancias e where e.servicio_id = s and e.hb_ultima is distinct from
           (select l.hb from public.laboratorios l where l.estancia_id = e.id and l.hb is not null
             order by l.tomado_en desc, l.secuencia desc limit 1)), 'hb_ultima sale del laboratorio';
  assert (select count(*) from public.valoraciones where servicio_id = s) > 0;
  assert (select count(*) from public.pendientes where servicio_id = s and origen = 'regla' and estado = 'abierto') > 0,
    'los recién ingresados conservan sus pendientes automáticos';
  assert (select count(*) from public.pendientes where servicio_id = s and origen = 'manual' and estado = 'abierto') >= 7;
  assert (select count(*) from public.salidas_operado where servicio_id = s) = 9;
  assert (select count(*) from public.pendiente_actualizaciones where servicio_id = s) = 1;
  assert exists (select from public.estancias where servicio_id = s and grave
                    and grave_motivo = 'Traumatismo craneoencefálico'), 'grave por TCE (ya no hay impedimentos)';
  assert not exists (select from public.estancias where servicio_id = s and cardinality(impedimentos) > 0);
  -- Decisiones del 29-nov: suplencia, preparación para mañana, preguntas del ingreso, lab especial
  assert (select count(*) from public.estancias where servicio_id = s and egreso_en is null
            and suplente_cirujano_id = '5e3d0000-0000-4000-8000-000000000215'
            and suplente_de_id = medico_tratante_id and medico_tratante_id = '5e3d0000-0000-4000-8000-000000000214') = 1,
    'posquirúrgico operado en suplencia del titular';
  assert (select count(*) from public.cirugia_preparacion where servicio_id = s) = 2;
  -- p3 (0974): la preparación son pendientes reales; la semilla palomea el ayuno de una.
  assert (select count(*) from public.pendientes where servicio_id = s and cierre_decision = 'hecho'
            and datos #>> '{preparacion,tarea}' = 'ayuno') = 1;
  assert (select count(*) from public.pendientes where servicio_id = s and estado = 'abierto'
            and tipo in ('preguntar_alergias', 'preguntar_anticoagulante')) = 2;
  assert exists (select from public.pendientes where servicio_id = s and tipo = 'lab_especial' and estado = 'abierto');
  assert not exists (select from public.estancias where servicio_id = s and egreso_en is null
                       and diagnostico_cie10 in (select cie10 from public.cat_diagnosticos where admite_lado) and lado is null),
    'lado en todo diagnóstico que lo admite';
  -- (1127) Un solo paciente "de antes" (el 2): código sin complemento, con su pendiente de
  -- escribirlo; todos los demás tienen complemento.
  assert (select array_agg(p.nss order by p.nss) from public.estancias e join public.pacientes p on p.id = e.paciente_id
           where e.servicio_id = s and nullif(trim(coalesce(e.diagnostico_texto, '')), '') is null)
         = array['9900000002'], 'solo el 2 queda sin complemento';
  assert (select array_agg(p.nss order by p.nss) from public.pendientes x
            join public.estancias e on e.id = x.estancia_id join public.pacientes p on p.id = e.paciente_id
           where x.servicio_id = s and x.tipo = 'complemento_diagnostico' and x.estado = 'abierto')
         = array['9900000002'], 'y solo él tiene el pendiente de escribirlo';
  assert (select count(*) from public.estancias where servicio_id = s and egreso_en is not null and egreso_medio is not null) = 2;
  assert exists (select from public.notificaciones where servicio_id = s and tipo = 'hb_posquirurgica_baja'),
    'aviso de Hb posquirúrgica baja (paciente 20)';
  -- Los listos para programar están en verde (el semáforo coincide con el estado sembrado)
  assert not exists (select from public.estancias e where e.servicio_id = s and e.egreso_en is null
                       and e.estado = 'listo_para_programar' and app.semaforo_prequirurgico(e) ->> 'color' <> 'verde');
  assert not exists (select from auditoria.cambios where servicio_id = s and ambito <> 'jefe'
                       and tabla in ('public.laboratorios', 'public.valoraciones', 'public.pendientes',
                                     'public.salidas_operado', 'public.pendiente_actualizaciones'));
  -- El censo del día se lee completo como el jefe de prueba
  perform set_config('request.jwt.claim.sub', '5e3d0000-0000-4000-8000-00000000a001', true);
  c := app.censo_del_dia();
  perform set_config('request.jwt.claim.sub', '', true);
  assert jsonb_array_length(c -> 'pacientes') = 24 and (c #>> '{ocupacion,en_cama_ajena}')::int = 1, c -> 'ocupacion';
end $$;

create temp table conteo_censo as
  select (select count(*) from public.laboratorios) as labs, (select count(*) from public.valoraciones) as val,
         (select count(*) from public.pendientes) as pend, (select count(*) from public.salidas_operado) as salidas,
         (select count(*) from public.pendiente_actualizaciones) as act, (select count(*) from public.notificaciones) as notif,
         (select sum(version) from public.cirugia_preparacion) as prep;

-- Segunda corrida: nada nuevo
\ir ../seed/semilla.sql

do $$
declare a conteo_1; b conteo_1;
begin
  select * into a from conteo_1;
  select (select count(*) from auditoria.cambios), (select count(*) from public.pacientes),
         (select count(*) from public.estancias), (select count(*) from public.estancia_estados),
         (select count(*) from public.cirugias), (select count(*) from public.personal),
         (select sum(version) from public.estancias), (select ultimo_orden from public.rol_tratante)
    into b;
  assert a = b, format('la segunda corrida cambió algo: %s → %s', a, b);
  assert (select c from conteo_censo c) = (select row((select count(*) from public.laboratorios),
           (select count(*) from public.valoraciones), (select count(*) from public.pendientes),
           (select count(*) from public.salidas_operado), (select count(*) from public.pendiente_actualizaciones),
           (select count(*) from public.notificaciones),
           (select sum(version) from public.cirugia_preparacion))::conteo_censo), 'la segunda corrida duplicó lo del censo';
  assert auditoria.verificar_cadena('5e3d0000-0000-4000-8000-000000000101') is null, 'cadena del servicio';
  assert auditoria.verificar_cadena(null) is null, 'cadena global';
end $$;

rollback;
