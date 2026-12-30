#!/usr/bin/env bash
# Prueba de la demo de staging (supabase/demo/) en una base LOCAL desechable:
#   1. base nueva con todas las migraciones y la instalación simulada «estilo staging»;
#   2. siembra dos veces: la segunda no agrega nada (ni filas ni bitácora) y los conteos cuadran;
#      ninguna fecha (de ninguna tabla) queda en el futuro ni antes del ingreso de su estancia;
#   3. guardas globales (999) en verde y las lecturas de las pantallas (censo, Hoy en el piso,
#      programación del tablero, pendientes antiguos, entrega) sin error, con sus tiempos, y la
#      prueba 230 (la lectura del censo en un paso devuelve lo mismo que antes) sobre la demo;
#   4. corrida nueva: retira la anterior y siembra otra igual; luego «retirar» deja fuera todo;
#   5. lo que el jefe tenía antes (su paciente, su cama, su médico, su residente) sigue intacto.
# Uso: scripts/probar-demo.sh   (BD_LOCAL, por omisión gestor_demo_prueba; PG* como bd-local.sh)
set -euo pipefail

RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
export BD_LOCAL="${BD_LOCAL:-gestor_demo_prueba}"
export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}"
sql() { psql -X -q -At -v ON_ERROR_STOP=1 -d "$BD_LOCAL" "$@"; }
falla() { echo "✗ $*" >&2; exit 1; }

"$RAIZ/scripts/bd-local.sh" reiniciar >/dev/null
DEMO_CORRIDA=1 "$RAIZ/scripts/demo.sh" simular

CONTEO="select json_build_object(
  'estancias', (select count(*) from public.estancias), 'pacientes', (select count(*) from public.pacientes),
  'pendientes', (select count(*) from public.pendientes), 'cirugias', (select count(*) from public.cirugias),
  'personal', (select count(*) from public.personal), 'camas', (select count(*) from public.camas),
  'guardias', (select count(*) from public.guardias), 'rotaciones', (select count(*) from public.guardia_rotaciones),
  'asignaciones', (select count(*) from public.guardia_asignaciones), 'ausentismos', (select count(*) from public.ausentismos),
  'laboratorios', (select count(*) from public.laboratorios), 'valoraciones', (select count(*) from public.valoraciones),
  'salidas_unidad', (select count(*) from public.salidas_de_unidad), 'bitacora', (select count(*) from auditoria.cambios),
  'formatos', (select count(*) from public.formatos_emitidos), 'solicitudes', (select count(*) from public.pendiente_solicitudes),
  'segundo_factor', (select count(*) from privado.segundo_factor_sesiones))::text"

# Ninguna fecha sembrada en el futuro ni antes del ingreso de su estancia, en TODAS las tablas con
# fechas (public y auditoria), no solo las que hoy siembra la demo: así una tabla o un escenario
# nuevos quedan cubiertos solos. Se corre bajo el reloj falso (scripts/bd-reloj.sh, acción demo)
# a las horas traicioneras: la siembra no puede depender de la hora a la que corre.
comprobar_fechas() {
  sql <<'SQL'
do $$
declare
  r record;
  v_n bigint;
  v_malas text[] := '{}';
  -- Plazos y planes: futuros por diseño (vencimientos, vacaciones, fin de rotación, cirugía de mañana).
  v_futuras text[] := array['public.estancias.prealta_hasta', 'public.archivos.caduca_en',
    'public.mensajes_salientes.proximo_intento_en', 'public.configuracion_historial.vigente_hasta',
    'public.ausentismos.hasta', 'public.guardia_asignaciones.hasta', 'public.suplencias_jefatura.hasta',
    'public.cirugia_preparacion.fecha_cirugia', 'public.residentes.fin_rotacion',
    -- Calendario: los festivos se declaran por adelantado (de fábrica, la jornada electoral 2027).
    'public.festivos.fecha',
    -- La mesa de la colegiada (1150–1185) programa la semana que viene: la carga abierta (su semana,
    -- su junta y su límite), lo apartado en ella y el día del que habla cada registro de la mesa
    -- (mesa_registro.en, cuándo pasó, sí se revisa). Acotado abajo: solo dentro de una carga abierta.
    'public.colegiada_ciclos.semana', 'public.colegiada_ciclos.junta_en', 'public.colegiada_ciclos.limite_en',
    'public.colegiada_ciclos.dia_junta',
    'public.programaciones_quirofano.fecha', 'public.programaciones_quirofano.inicio',
    'public.programaciones_quirofano.fin', 'public.mesa_registro.fecha'];
  -- Fechas que sí pueden ser anteriores al ingreso: la toma de laboratorios traídos de su unidad.
  v_previas text[] := array['laboratorios.tomado_en', 'baterias_laboratorio.tomado_en',
    'laboratorios_personalizados.tomado_en', 'estancias.hb_ultima_en'];
begin
  -- (Sin «timestamp without time zone»: el esquema no lo usa; si apareciera, esta guarda lo dice.)
  assert not exists (select from information_schema.columns where table_schema in ('public', 'auditoria')
                       and data_type = 'timestamp without time zone'), 'columna de fecha sin zona: revisar esta guarda';
  for r in select c.table_schema s, c.table_name t, c.column_name col, c.data_type tipo
             from information_schema.columns c
             join information_schema.tables x using (table_schema, table_name)
            where c.table_schema in ('public', 'auditoria') and x.table_type = 'BASE TABLE'
              and c.data_type in ('timestamp with time zone', 'date')
              and not (c.table_schema || '.' || c.table_name || '.' || c.column_name = any (v_futuras)) loop
    execute format('select count(*) from %I.%I where %I > %s', r.s, r.t, r.col,
                   case r.tipo when 'date' then 'app.fecha_merida(now())' else 'now()' end) into v_n;
    if v_n > 0 then v_malas := v_malas || format('%s.%s.%s (%s)', r.s, r.t, r.col, v_n); end if;
  end loop;
  assert cardinality(v_malas) = 0, 'fechas sembradas en el futuro: ' || array_to_string(v_malas, ', ');
  -- La excepción de la mesa, acotada: lo futuro de la mesa vive solo en una carga ABIERTA (la semana
  -- que se programa), nunca en una cerrada ni fuera de toda carga.
  select count(*) into v_n from public.colegiada_ciclos k
   where k.cerrada_en is not null and (k.semana > app.fecha_merida(now()) or k.dia_junta > app.fecha_merida(now())
                                       or k.junta_en > now() or k.limite_en > now());
  assert v_n = 0, 'cargas de la colegiada cerradas con fechas en el futuro: ' || v_n;
  select count(*) into v_n from public.programaciones_quirofano p
   where (p.fecha > app.fecha_merida(now()) or p.inicio > now())
     and not exists (select from public.colegiada_ciclos k where k.id = p.ciclo_id and k.unidad_id = p.unidad_id
                       and k.cerrada_en is null and p.fecha <@ k.rango);
  assert v_n = 0, 'programaciones sembradas en el futuro fuera de una carga abierta: ' || v_n;
  select count(*) into v_n from public.mesa_registro m
   where m.fecha > app.fecha_merida(now())
     and not exists (select from public.colegiada_ciclos k where k.id = m.ciclo_id and k.unidad_id = m.unidad_id
                       and k.cerrada_en is null and m.fecha <@ k.rango);
  assert v_n = 0, 'registros de la mesa sembrados en el futuro fuera de una carga abierta: ' || v_n;

  for r in select c.table_name t, c.column_name col
             from information_schema.columns c
             join information_schema.tables x using (table_schema, table_name)
            where c.table_schema = 'public' and x.table_type = 'BASE TABLE'
              and c.data_type = 'timestamp with time zone'
              and (c.table_name = 'estancias'
                   or exists (select from information_schema.columns k where k.table_schema = 'public'
                                and k.table_name = c.table_name and k.column_name = 'estancia_id'))
              and not (c.table_name || '.' || c.column_name = any (v_previas)) loop
    execute format('select count(*) from public.%I x join public.estancias e on e.id = x.%I where x.%I < e.ingreso_en',
                   r.t, case when r.t = 'estancias' then 'id' else 'estancia_id' end, r.col) into v_n;
    if v_n > 0 then v_malas := v_malas || format('%s.%s (%s)', r.t, r.col, v_n); end if;
  end loop;
  assert cardinality(v_malas) = 0, 'fechas anteriores al ingreso de su estancia: ' || array_to_string(v_malas, ', ');
end $$;
SQL
}

DEMO_CORRIDA=1 "$RAIZ/scripts/demo.sh" sembrar
comprobar_fechas
echo "✓ ninguna fecha sembrada en el futuro ni antes del ingreso de su estancia"
primera="$(sql -c "$CONTEO")"
DEMO_CORRIDA=1 "$RAIZ/scripts/demo.sh" sembrar
segunda="$(sql -c "$CONTEO")"
[[ "$primera" == "$segunda" ]] || falla "la segunda siembra cambió algo:
  1.ª $primera
  2.ª $segunda"
echo "✓ idempotente: la segunda siembra no agrega nada ($primera)"

# «solicitudes»: con todas puestas no cambia nada; si faltan las de otros médicos, agrega solo esas.
DEMO_CORRIDA=1 "$RAIZ/scripts/demo.sh" solicitudes
[[ "$segunda" == "$(sql -c "$CONTEO")" ]] || falla "«solicitudes» cambió algo con todas puestas"
sql <<'SQL'
begin;
set local session_replication_role = replica;
create temp table quitar on commit drop as
  select k.id, k.paciente_id from public.cirugias k join public.pacientes p on p.id = k.paciente_id
   where p.nss in ('9901900007', '9901900008', '9901900009', '9901900010');
delete from public.solicitudes_externa where cirugia_id in (select id from quitar);
delete from public.mesa_cirugia_datos where ref_id in (select id from quitar);
delete from public.cirugias where id in (select id from quitar);
delete from public.pacientes where id in (select paciente_id from quitar);
commit;
SQL
externas="select count(*) || ' de ' || count(distinct s.declarado_por) from public.solicitudes_externa s
            join public.cirugias k on k.id = s.cirugia_id join public.pacientes p on p.id = k.paciente_id where p.nss ~ '^99019'"
[[ "$(sql -c "$externas")" == "6 de 4" ]] || falla "se esperaban 6 solicitudes de 4 personas: $(sql -c "$externas")"
DEMO_CORRIDA=1 "$RAIZ/scripts/demo.sh" solicitudes
[[ "$(sql -c "$externas")" == "10 de 5" ]] || falla "se esperaban 10 solicitudes de 5 personas: $(sql -c "$externas")"
echo "✓ solicitudes: agrega solo las que faltan"

# Lo que debe haber tras la siembra (con la instalación simulada: 1 cama de 301–330 ocupada por el jefe).
sql <<'SQL'
do $$
declare
  v_demo int; v_libres int; v_ajenas int; v_graves int;
  c jsonb;
begin
  select count(*) into v_demo from public.estancias e join public.pacientes p on p.id = e.paciente_id
   where e.egreso_en is null and p.nss ~ '^99017[0-9]{5}$';
  -- +4 esperando cama en Urgencias (7a, f1-fuera-cama); +5 en cama ajena del cierre de valoraciones;
  -- +1 al corriente en cama ajena («Dar de alta», 0530).
  assert v_demo between 43 and 50, 'internados de la demo: ' || v_demo;
  select count(*) into v_libres from public.camas c
   where c.activa and c.identificador ~ '^3[0-3][0-9]$' and c.identificador::int between 301 and 330
     and not exists (select from public.estancias e where e.egreso_en is null and not e.cama_ajena and e.cama = c.identificador);
  assert v_libres = 0, 'quedan camas 301–330 libres: ' || v_libres;
  assert (select count(*) from public.camas where identificador ~ '^3[0-3][0-9]$' and identificador::int between 301 and 330) = 30, 'camas 301–330';
  select count(*) into v_ajenas from public.estancias where egreso_en is null and cama_ajena;
  assert v_ajenas between 11 and 13, 'en cama de otro servicio: ' || v_ajenas;
  select count(*) into v_graves from public.estancias where egreso_en is null and grave;
  -- +1 grave esperando cama en Urgencias (7a, f1-fuera-cama).
  assert v_graves = 4, 'graves: ' || v_graves;
  assert (select count(*) from public.medicos_base where matricula ~ '^998000') = 10, 'médicos de la demo';
  assert (select count(*) from public.medicos_base where orden_rol is not null) = 11, 'todos en el rol';
  assert (select count(*) from public.residentes where matricula ~ '^998100') = 20, 'residentes de la demo';
  assert (select count(*) from public.residentes where rotante) = 2, 'rotantes';
  assert (select count(*) from public.guardias) = 4, 'guardias A–D (reutiliza A y B)';
  assert (select count(*) from public.estancias where egreso_en is null and estado = 'alta_demorada') = 1;
  assert (select count(*) from public.estancias where egreso_en is null and estado = 'prealta') = 1;
  assert (select count(*) from public.estancias where egreso_en is null and estado = 'programado') = 2;
  assert (select count(*) from public.estancias where egreso_en is null and envio_tercer_nivel) = 1;
  assert (select count(*) from public.estancias where reingreso_de_id is not null) = 1, 'un reingreso';
  assert (select count(*) from public.salidas_de_unidad where cierre is null) = 2, 'dos fuera de la unidad';
  assert (select count(*) from public.salidas_de_unidad where cierre is null and salio_en < now() - interval '8 hours') = 1,
    'uno fuera de muchas horas';
  -- f1-fuera-cama: el de muchas horas salió con su cama liberada (7b); cuatro esperan cama en
  -- Urgencias (7a), uno de más de 12 h (umbral del HGR) y otro de varios días, con su lugar.
  assert (select tipo_hospital from public.unidades) = 'hgr', 'la demo elige HGR si no había tipo';
  assert app.umbral_espera_cama((select id from public.servicios)) = 12, 'umbral derivado del tipo: 12 h';
  assert (select count(*) from public.esperas_de_cama where hasta is null and desde < now() - interval '12 hours') >= 2,
    'pasados del umbral de 12 h';
  assert (select count(*) from public.salidas_de_unidad where cierre is null and cama_liberada is not null) = 1,
    'uno fuera con la cama liberada';
  assert (select count(*) from public.esperas_de_cama where hasta is null) >= 4, 'esperando cama en Urgencias';
  assert (select count(*) from public.esperas_de_cama where hasta is null and desde < now() - interval '48 hours') >= 1,
    'uno esperando cama varios días';
  assert (select count(*) from public.esperas_de_cama where hasta is null and lugar = 'urgencias'
            and detalle is not null) = 3, 'lugares de espera escritos';
  -- k1-espera-cama (0410): dos esperan cama en recuperación, uno pasado del umbral; el indicador
  -- (en_espera_cama) cuenta solo a los de urgencias.
  assert (select count(*) from public.esperas_de_cama where hasta is null and lugar = 'recuperacion') = 2,
    'esperan cama en recuperación';
  assert (select count(*) from public.esperas_de_cama where hasta is null and lugar = 'recuperacion'
            and desde < now() - interval '12 hours') = 1, 'uno en recuperación pasado del umbral';
  assert (select en_espera_cama from app.ocupacion_servicio((select id from public.servicios)))
         = (select count(*) from public.esperas_de_cama where hasta is null and lugar = 'urgencias'),
    'en_espera_cama: solo urgencias';
  assert (select en_espera_recuperacion from app.ocupacion_servicio((select id from public.servicios))) = 2,
    'en recuperación, aparte';
  assert (select count(*) from public.esperas_de_cama where hasta is null and llegada_aproximada) = 1,
    'una llegada a urgencias aproximada';
  assert (select count(*) from public.pendientes where tipo = 'programar_cirugia' and estado = 'abierto'
            and datos ->> 'condicion' = 'le_falta') >= 4, 'a «Programar» le falta algo';
  assert not exists (select from public.pendientes where tipo = 'programar_cirugia' and estado = 'abierto'
                      and (datos ->> 'condicion' not in ('listo', 'le_falta') or datos ? 'confirmado_en')),
    'solo «listo» o «le falta», sin confirmación';
  assert exists (select from public.pendientes p
                  where p.tipo = 'programar_cirugia' and p.estado = 'abierto' and p.datos ->> 'condicion' = 'listo'
                    and exists (select from public.valoraciones v
                                 where v.estancia_id = p.estancia_id and v.anulado_en is null
                                   and v.resultado = 'apto_con_recomendaciones' and v.nota is not null)),
    'un listo con recomendaciones';
  assert exists (select from public.programar_detenciones d
                   join public.pendientes p on p.id = d.programar_id
                  where d.terminada_en is null and d.motivo = 'material' and p.estado = 'abierto'
                    and p.datos ->> 'condicion' = 'listo' and d.creado_en < now() - interval '2 days'),
    '«Algo lo detiene»: espera material, sigue en listos';
  assert not exists (select from public.valoraciones where anulado_en is null and resultado = 'apto' and nota is not null),
    '«Apto» sin texto';
  assert (select count(*) from public.pendientes where tipo = 'programar_cirugia' and estado = 'abierto'
            and coalesce(datos ->> 'condicion', 'listo') = 'listo') >= 4, 'listos para programar';
  assert (select count(*) from public.pendientes where estado = 'abierto' and nacio_en < now() - interval '72 hours') >= 8,
    'pendientes de más de 72 h';
  assert (select count(*) from public.pendientes where cierre_decision = 'no_aplica') >= 2, '«No aplica» con motivo';
  assert (select count(*) from public.pendientes where cierre_decision = 'anulado') >= 1, 'un anulado';
  assert (select count(*) from public.pendientes where tipo = 'labs_prequirurgicos' and estado = 'abierto'
            and descripcion ilike '%vencieron%') = 1, 'laboratorios vencidos que renacen';
  assert (select count(*) from public.cirugias where estado = 'realizada') >= 7, 'cirugías realizadas';
  assert (select count(*) from public.incapacidades) = 1, 'incapacidad';
  -- Prioritarios del jefe (0380, h1): tres activos, uno dirigido con nota, uno que ya realerta.
  assert (select count(*) from public.pendiente_prioridades pr join public.pendientes x on x.id = pr.pendiente_id
           where pr.retirada_en is null and x.estado = 'abierto') = 3, 'tres prioritarios del jefe';
  assert (select count(*) from public.pendiente_prioridades where nota = 'antes del pase') = 1, 'uno con nota';
  assert (select count(*) from public.pendiente_asignaciones where origen = 'jefe' and retirada_en is null) = 1,
    'uno dirigido a un residente';
  assert (select count(*) from public.pendiente_prioridades where marcada_en < now() - interval '2 hours') = 1,
    'uno que ya lleva más de dos horas (realerta)';
  -- Pendientes en sus dos tiempos (0401, i1): tres con su solicitud impresa (folio), una entregada
  -- sin imprimir, dos atoradas (más de 12 h sin recabar) y un consentimiento en «pedir». Cuenta la
  -- solicitud vigente (0461: ni deshecha ni contestada); a esas se suma la glucosa que pidió Interna
  -- en la VPO no apta (escenario vpo_glucosa), entregada sin imprimir hace 18 h. Las cuatro
  -- solicitudes de valoración ya contestadas (vpo_glucosa, vpa_infeccion y las dos vueltas de
  -- vpo_cardiologia) quedan como historia. El cierre (0467–0470) suma la VPO que espera a Interna
  -- (vpo_espera_interna, sin imprimir hace 30 h) y tres contestadas (no candidato, urgencia y no se pudo).
  assert (select count(*) from public.pendiente_solicitudes s join public.pendientes x on x.id = s.pendiente_id
           where s.deshecha_en is null and s.contestada_en is null and x.estado = 'abierto' and s.modo = 'impresa') = 3, 'tres solicitudes impresas';
  assert (select count(*) from public.pendiente_solicitudes s join public.pendientes x on x.id = s.pendiente_id
           where s.deshecha_en is null and s.contestada_en is null and x.estado = 'abierto' and s.modo = 'sin_imprimir') = 3,
    'una sin imprimir, la glucosa que pidió Interna y la VPO que espera a Interna';
  assert (select count(*) from public.pendiente_solicitudes s join public.pendientes x on x.id = s.pendiente_id
           where s.deshecha_en is null and s.contestada_en is null and x.estado = 'abierto' and s.desde < now() - interval '12 hours') = 4,
    'dos atoradas para el jefe, la glucosa que pidió Interna y la VPO que espera a Interna';
  assert exists (select from public.pendiente_solicitudes s join public.pendientes x on x.id = s.pendiente_id
                  where s.deshecha_en is null and s.contestada_en is null and x.estado = 'abierto'
                    and x.tipo = 'lab_especial' and x.descripcion = 'Glucosa central en ayuno'
                    and s.modo = 'sin_imprimir' and s.desde < now() - interval '12 hours'),
    'la glucosa que pidió Interna, en recabar';
  assert (select count(*) from public.pendiente_solicitudes where deshecha_en is null and contestada_en is not null) = 7,
    'solicitudes de valoración contestadas';
  -- Cierre de valoraciones (0467–0470): la pelota en cada mano y la decisión del jefe.
  assert (select count(*) from public.valoracion_decisiones where anulada_en is null and sobre = 'no_candidato'
            and decision is null) = 1, 'un «No es candidato» esperando al jefe';
  assert (select count(*) from public.valoracion_decisiones where anulada_en is null
            and decision = 'se_opera_con_riesgo') = 1, 'uno que se opera aceptando el riesgo';
  assert (select count(*) from public.valoracion_decisiones where anulada_en is null and sobre = 'no_se_pudo'
            and decision is null) = 1, 'un «no se pudo» por decidir';
  assert (select count(distinct p) from (
            select app.hilo_pelota(x) ->> 'pelota' p from public.pendientes x
             where x.estado = 'abierto' and x.tipo in ('vpo', 'vpa')) y
           where p in ('residente', 'interconsultante', 'estudio', 'paciente', 'jefatura')) = 5,
    'la pelota en las cinco manos';
  assert (select count(*) from public.pendientes where tipo = 'transfundir' and estado = 'abierto'
            and exists (select from public.pendiente_solicitudes s where s.pendiente_id = pendientes.id
                          and s.deshecha_en is null and s.contestada_en is null)) = 1, 'transfundir en espera de paquetes';
  assert (select count(*) from public.pendientes x where x.tipo = 'consentimiento' and x.estado = 'abierto'
            and not exists (select from public.pendiente_solicitudes s where s.pendiente_id = x.id
                              and s.deshecha_en is null and s.contestada_en is null)) = 1, 'un consentimiento en «pedir»';
  assert not exists (select from public.pendiente_solicitudes where registrada_por = (
                       select id from public.personal where tipo = 'jefe' and auth_user_id is not null limit 1)),
    'atribuidas a residentes';
  -- Carga por tratante desigual: el que más tiene, al menos el triple que el que menos (con alguno).
  select jsonb_object_agg(medico_tratante_id, n) into c from (
    select medico_tratante_id, count(*) n from public.estancias where egreso_en is null group by 1) x;
  assert (select max(v::int) from jsonb_each_text(c) t(k, v)) >= 3 * (select min(v::int) from jsonb_each_text(c) t(k, v)),
    'carga desigual: ' || c::text;
  -- Nada en el futuro.
  assert not exists (select from public.pendientes where nacio_en > now() or creado_en > now()), 'pendientes futuros';
  assert not exists (select from public.estancias where ingreso_en > now() or estado_desde > now()), 'estancias futuras';
  -- Lo del jefe sigue intacto.
  assert (select count(*) from public.estancias e join public.pacientes p on p.id = e.paciente_id
           where p.nss = '9911223344' and e.egreso_en is null and e.cama = '302') = 1, 'paciente del jefe intacto';
  assert (select activo from public.personal where nombre_completo = 'Dr. Médico de Prueba Staging'), 'médico del jefe';
  -- Todos los disparadores encendidos y sin verificación de segundo factor inventada.
  assert not exists (select from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
                      where n.nspname = 'public' and not t.tgisinternal and t.tgenabled = 'D'), 'disparador apagado';
  assert not exists (select from privado.segundo_factor_sesiones), 'segundo factor inventado';
end $$;
SQL
echo "✓ conteos y estados de la siembra"

sql -f "$RAIZ/supabase/tests/999_guardas_globales.sql" >/dev/null && echo "✓ guardas globales (999)"
# La lectura del censo en un paso (0230) devuelve lo mismo que las definiciones anteriores también
# con el servicio lleno de la demo (además de las dos unidades propias de la prueba).
sql -f "$RAIZ/supabase/tests/230_censo_en_un_paso.sql" >/dev/null 2>&1 ||
  falla "230: la lectura del censo cambió con los datos de la demo (corre la prueba a mano para ver qué)"
echo "✓ censo en un paso: mismo resultado que antes con la demo (230)"
"$RAIZ/scripts/demo.sh" lecturas

# Corrida nueva: retira la anterior y siembra otra igual.
DEMO_CORRIDA=2 "$RAIZ/scripts/demo.sh" sembrar
sql <<'SQL'
do $$
begin
  assert (select count(*) from public.estancias e join public.pacientes p on p.id = e.paciente_id
           where e.egreso_en is null and p.nss ~ '^99017') = 0, 'la corrida 1 sigue internada';
  assert (select count(*) from public.estancias e join public.pacientes p on p.id = e.paciente_id
           where e.egreso_en is null and p.nss ~ '^99027') between 43 and 50, 'la corrida 2 no se sembró';
  assert (select count(*) from public.estancias where invalidada_tipo = 'error') between 43 and 50, 'retiradas por error';
  assert (select count(*) from public.medicos_base where matricula ~ '^998000') = 10, 'no duplica médicos';
  assert (select count(*) from public.residentes where matricula ~ '^998100') = 20, 'no duplica residentes';
end $$;
SQL
comprobar_fechas
echo "✓ corrida nueva: la anterior retirada y la nueva sembrada sin duplicar plantilla, sin fechas futuras"

DEMO_CORRIDA=2 "$RAIZ/scripts/demo.sh" retirar
sql <<'SQL'
do $$
begin
  assert (select count(*) from public.estancias where egreso_en is null) = 1, 'solo queda el paciente del jefe';
  assert (select count(*) from public.personal where activo) = 3, 'solo quedan jefe, su médico y su residente';
  assert (select count(*) from public.camas where activa) = 5, 'solo las camas del jefe (301, 302, 303, 101, 102)';
  assert (select count(*) from public.guardias where activa) = 2, 'solo las guardias del jefe (A y B)';
  assert not exists (select from public.pendiente_prioridades where retirada_en is null), 'prioritarios de la demo';
  assert not exists (select from public.pendiente_solicitudes where deshecha_en is null and contestada_en is null), 'solicitudes de la demo';
  assert not exists (select from privado.segundo_factor_sesiones), 'segundo factor inventado';
end $$;
SQL
sql -f "$RAIZ/supabase/tests/999_guardas_globales.sql" >/dev/null
echo "✓ retirar: queda lo del jefe; guardas globales en verde"
