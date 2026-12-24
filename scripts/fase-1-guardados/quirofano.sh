#!/usr/bin/env bash
# Guardados de Quirófano que se pisan. Dos personas (A = jefe, B = suplente y moderadora), cada una en
# su propia conexión como «authenticated». Datos ficticios; crea su unidad y la borra al terminar.
set -uo pipefail
export PGHOST=localhost PGUSER=postgres PGPASSWORD=postgres PGDATABASE="${BD_LOCAL:-base_f1_quirofano}"
R=/home/user/gestor-directivo/supabase/tests
q() { psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }
id() { q -c "select gen_random_uuid()"; }
U=$(id); S=$(id); JA=$(id); JB=$(id); CA=$(id); CB=$(id); PM=$(id); TMP=$(mktemp -d)
limpiar() {
  q >/dev/null 2>&1 <<SQL
delete from auditoria.cambios where cadena_id = '$S'; delete from auditoria.cadenas where cadena_id = '$S';
SQL
  q -v unidades="$U" -f $R/lib/barrer_unidades.sql >/dev/null 2>"$TMP/b" || grep -m1 -E 'Quedaron|ERROR' "$TMP/b"
  q -c "delete from auth.users where id in ('$CA','$CB')" >/dev/null 2>&1; rm -rf "$TMP"; }
trap limpiar EXIT
# a / b: una consulta de A o de B, en conexión nueva y como authenticated. El error sale en una línea.
como() { local c=$1; shift
  { echo "set role authenticated; select set_config('request.jwt.claim.sub','$c',false) is null, set_config('request.jwt.claims','{\"session_id\":\"'||gen_random_uuid()||'\"}',false) is null;"
    [[ -n "${BARRERA:-}" ]] && echo "do \$\$ begin perform pg_advisory_lock_shared($BARRERA); perform pg_advisory_unlock_shared($BARRERA); end \$\$;"
    echo "$1"; } | psql -X -q -At -v VERBOSITY=verbose 2>&1 | grep -vE '^f\|f$|^LOCATION|^CONTEXT|^PL/pgSQL|^SQL ' | sed -E 's/^ERROR: +/RECHAZO /' | paste -sd' ' ; }
a() { como "$CA" "$1"; }; b() { como "$CB" "$1"; }
t() { echo; echo "── $*"; }; di() { printf '   %-26s %s\n' "$1" "${2:0:190}"; }
q >/dev/null <<SQL || exit 1
begin;
insert into public.unidades (id,nombre) values ('$U','Hospital ficticio pisadas');
insert into public.servicios (id,unidad_id,nombre,clave) values ('$S','$U','Ortopedia','pis-${S:0:8}');
insert into public.configuracion_servicio (servicio_id,unidad_id) values ('$S','$U');
insert into auth.users (id,is_anonymous) values ('$CA',false),('$CB',false);
insert into public.personal (id,unidad_id,servicio_id,tipo,nombre_completo,auth_user_id) values
 ('$JA','$U','$S','jefe','Persona A','$CA'),('$JB','$U','$S','medico_base','Persona B','$CB'),
 ('$PM','$U','$S','colegiada_medico','Urologo Ficticio',null);
insert into public.medicos_base (personal_id,unidad_id,servicio_id,matricula) values ('$JB','$U','$S','98${RANDOM}1');
insert into public.suplencias_jefatura (unidad_id,servicio_id,personal_id,desde,hasta) values ('$U','$S','$JB',current_date-2,current_date+30);
insert into public.colegiada_miembros (personal_id,unidad_id,servicio_id,tipo,servicio_origen_nombre) values ('$PM','$U','$S','colegiada_medico','Urología');
insert into privado.colegiada_anfitrion (unidad_id,servicio_id) values ('$U','$S');
commit;
SQL
a "select app.fn_estrenar_quirofano(); select app.fn_nombrar_moderador('$JB','$S') is null;" >/dev/null
sh() { q -c "select id from servicios_hospital where unidad_id='$U' and upper(abreviatura)=upper('$1')"; }
TYO=$(sh TyO); URO=$(q -c "select id from servicios_hospital where unidad_id='$U' and nombre ilike 'urolog%'"); CG=$(sh CG)
SALA=$(a "select app.fn_guardar_sala(null,'{\"nombre\":\"Propia\"}',null)"); SALC=$(a "select app.fn_guardar_sala(null,'{\"nombre\":\"Colegiada\"}',null)")
a "select app.fn_mesa_guardar_permitidos('$SALA',false,'[\"$TYO\"]')" >/dev/null
D=$(q -c "select app.lunes_de(app.hoy_de_la_unidad('$U'))+15+7*g from generate_series(0,3) g where not exists(select from app.festivos_de_unidad('$U',app.lunes_de(app.hoy_de_la_unidad('$U'))+15+7*g,app.lunes_de(app.hoy_de_la_unidad('$U'))+15+7*g)) limit 1")
ver() { q -c "select version from public.$1 where id='$2'"; }
CX=()
externa() { local c p; c=$(id); p=$(id); q >/dev/null <<SQL
insert into pacientes (id,unidad_id,servicio_id,nss,agregado,nombre_completo) values ('$p','$U','$S','980120001$1','1M1990OR','Externa Ficticia $1');
insert into cirugias (id,unidad_id,servicio_id,paciente_id,origen,procedimiento_planeado_cie9,procedimiento_planeado_texto,diagnostico_cie10,diagnostico_texto)
 values ('$c','$U','$S','$p','externa',$2,$3,'S72.0','Fractura ficticia Garden IV');
insert into solicitudes_externa (unidad_id,servicio_id,cirugia_id,edad,labs_fecha,vpo_fecha,vpa_fecha,declarado_por,declarado_en,enviada_el,clave_idempotencia)
 values ('$U','$S','$c',40,current_date-3,current_date-3,current_date-3,'$JA',now(),current_date-2,gen_random_uuid());
SQL
CX+=("$c"); }
for n in 1 2 3 4 5; do externa $n "'47.09'" "'Operación ficticia $n'"; done; externa 6 null null; externa 7 "'47.09'" "'Operación ficticia 7'"

t "1 Orden de la cola (lista completa)"
a "select app.fn_ordenar_cola('externa',array['${CX[2]}','${CX[0]}','${CX[1]}']::uuid[])" >/dev/null
cola() { q -c "select string_agg(right(p.nss,2),' ' order by o.posicion) from cola_orden o join cirugias c on c.id=o.cirugia_id join pacientes p on p.id=c.paciente_id where o.servicio_id='$S' and o.anulado_en is null"; }
di "A sube la 3:" "$(cola)"
b "select app.fn_ordenar_cola('externa',array['${CX[1]}','${CX[0]}','${CX[2]}']::uuid[])" >/dev/null; di "B (vio 1 2 3) sube la 2:" "$(cola)  ← lo de A se perdió"

t "2 Código que faltaba (cirugía sin código)"
di "A pone 47.01:" "$(a "select app.fn_completar_codigo('${CX[5]}','47.01','Apéndice por laparoscopia')->>'cambio'")"
di "B pone 47.09:" "cambio=$(b "select app.fn_completar_codigo('${CX[5]}','47.09','Apéndice abierta con lavado')->>'cambio'") (sin error)"
di "queda:" "$(q -c "select procedimiento_planeado_cie9||' '||procedimiento_planeado_texto from cirugias where id='${CX[5]}'")"

t "3 Cirujano, sangre y notas de una programada (fn_ms_datos, CON versión)"
prog() { a "select app.fn_ms_programar('cirugia','$1','$SALA','$D','matutino',$2::smallint,false,60)->>'programacion_id'"; }
P1=$(prog ${CX[0]} 1); P2=$(prog ${CX[1]} 2); V=$(ver programaciones_quirofano "$P1")
di "los dos abren:" "versión $V"
a "select app.fn_ms_datos('$P1',$V,'$JA',null,'Torre de artroscopia')" >/dev/null; di "A pone nota y cirujano:" "versión $(ver programaciones_quirofano "$P1")"
di "B pone sangre con $V:" "$(b "select (app.fn_ms_datos('$P1',$V,null,'{\"paquetes\":2,\"tipo\":\"O+\"}','')->>'version')")"
di "queda:" "$(q -c "select 'cirujano='||coalesce(cirujano_id::text,'—')||' notas='||coalesce(notas,'—')||' sangre='||sangre_paquetes from cirugias where id='${CX[0]}'")"

t "4 Tiempo de sala de la 1.ª y mover la 2.ª (datos distintos)"
V2=$(ver programaciones_quirofano "$P2"); a "select app.fn_ms_duracion('$P1',$V,90)" >/dev/null
di "B mueve la 2.ª:" "$(b "select app.fn_ms_mover('$P2',$V2,'$SALA','$D','vespertino',1::smallint)->>'version'")"

t "5 «Deshacer» de mover en Mi servicio (va sin versión)"
a "select app.fn_ms_mover('$P1',null,'$SALA','$D','vespertino',1::smallint)" >/dev/null
di "B lo mueve de día:" "$(b "select 'a '||(app.fn_ms_mover('$P1',null,'$SALA','$D'::date+1,'matutino',1::smallint,false,true)->>'version')")"; di "A→vespertino, B→" "$(q -c "select fecha-'$D'::date||' día(s) después, '||turno from programaciones_quirofano where id='$P1'")"
a "select app.fn_ms_mover('$P1',null,'$SALA','$D','matutino',1::smallint)" >/dev/null; di "A toca «Deshacer»:" "$(q -c "select fecha-'$D'::date||' día(s) después, '||turno from programaciones_quirofano where id='$P1'")  ← lo de B se perdió"

t "6 Cirugía mayor (Piso, al ingresar)"
q -c "update cirugias set estado='realizada',cerrada_en=now(),entrada_quirofano=now()-interval '2 hours',salida_quirofano=now()-interval '1 hour' where id='${CX[4]}'" >/dev/null 2>"$TMP/e" || head -1 "$TMP/e"
a "select app.fn_marcar_cirugia_mayor('${CX[4]}',true) is null" >/dev/null; b "select app.fn_marcar_cirugia_mayor('${CX[4]}',false) is null" >/dev/null
di "A sí, B no; queda:" "$(q -c "select mayor_medico||' por '||(select nombre_completo from personal where id=mayor_marcada_por) from cirugias where id='${CX[4]}'")"

t "7 Anestesiólogo del turno"
a "select app.fn_mesa_poner_anestesiologo('$D','$SALC','matutino',null,'Dra. Ficticia Uno')" >/dev/null; b "select app.fn_mesa_poner_anestesiologo('$D','$SALC','matutino',null,'Dr. Ficticio Dos')" >/dev/null
di "queda:" "$(q -c "select string_agg(nombre||case when anulado_en is null then '' else ' (anulado)' end,', ' order by creado_en) from mesa_anestesiologos where unidad_id='$U'")"

t "8 Procedencia"
CO=$(id); PO=$(id); q >/dev/null <<SQL
insert into cirugias_otros_servicios (id,unidad_id,servicio_id,servicio_hospital_id,paciente_nombre) values ('$CO','$U','$S','$URO','Paciente Ficticio');
insert into programaciones_quirofano (id,unidad_id,servicio_id,servicio_hospital_id,sala_id,fecha,turno,inicio,fin,cirugia_otro_id,estado,espacio,origen)
 values ('$PO','$U','$S','$URO','$SALC','$D','matutino',('$D'::date+time '08:00') at time zone app.zona_horaria_unidad('$U'),('$D'::date+time '09:00') at time zone app.zona_horaria_unidad('$U'),'$CO','propuesta',1,'apartado');
SQL
a "select app.fn_mesa_poner_procedencia('$PO','Cama 218')" >/dev/null; b "select app.fn_mesa_poner_procedencia('$PO','Externo')" >/dev/null
di "A «Cama 218», B «Externo»:" "$(q -c "select procedencia from cirugias_otros_servicios where id='$CO'")"

t "9 Vigencias de consulta externa (las cuatro, sin versión)"
VIG() { q -c "select 'vpo='||(quirofano->>'vigencia_vpo_meses')||' labs='||(quirofano->>'vigencia_labs_meses') from configuracion_servicio where servicio_id='$S'"; }
di "de fábrica:" "$(a "select app.vigencias_externa()")"
a "select app.fn_configurar_vigencias_externa(9,3,3,20,null)" >/dev/null; di "A pone VPO 9:" "$(VIG)"
b "select app.fn_configurar_vigencias_externa(6,3,4,20,null)" >/dev/null; di "B (vio VPO 6) labs 4:" "$(VIG)"

t "10 Servicios del hospital"
LISTA=$(q -c "select string_agg(quote_literal(id),',') from servicios_hospital where unidad_id='$U' and quitado_en is null")
a "select app.fn_guardar_servicio_hospital(null,'{\"nombre\":\"Clínica Nueva\",\"abreviatura\":\"Cnv\"}',null)" >/dev/null
b "select app.fn_elegir_servicios_hospital(array[$LISTA]::uuid[])" >/dev/null
di "A agrega, B marca otro:" "Clínica Nueva $(q -c "select case when quitado_en is null then 'sigue' else 'QUITADA' end from servicios_hospital where unidad_id='$U' and nombre='Clínica Nueva'")"
a "select app.fn_guardar_servicio_hospital('$URO','{\"nombre\":\"Urología de A\"}',null)" >/dev/null; b "select app.fn_guardar_servicio_hospital('$URO','{\"nombre\":\"Urología de B\"}',null)" >/dev/null
di "mismo nombre a la vez:" "$(q -c "select nombre from servicios_hospital where id='$URO'")"
V=$(ver servicios_hospital "$URO"); a "select app.fn_mesa_guardar_servicio('$URO','{\"icono\":\"rinon\"}',$V)" >/dev/null
di "A icono, B siglas:" "$(b "select app.fn_mesa_guardar_servicio('$URO','{\"abreviatura\":\"Urg\"}',$V)")"

t "11 Días y turnos de una sala"
ab() { q -c "select jsonb_agg(jsonb_build_object('dia',dia_semana,'turno',turno)) from sala_semana_tipo where sala_id='$SALC' and asignacion<>'sin_turno' and not ($1)"; }
est() { q -c "select string_agg(dia_semana||left(turno::text,1)||'='||case when asignacion='sin_turno' then 'cerrado' else 'abierto' end,' ' order by dia_semana) from sala_semana_tipo where sala_id='$SALC' and dia_semana in (6,7) and turno='nocturno'"; }
ANTES=$(ab false); V=$(ver salas "$SALC"); X=$(ab "dia_semana=6 and turno='nocturno'"); a "select app.fn_mesa_guardar_dias_sala('$SALC','$X',$V)" >/dev/null
Y=$(ab "dia_semana=7 and turno='nocturno'"); di "B cierra otro, versión vieja:" "$(b "select app.fn_mesa_guardar_dias_sala('$SALC','$Y',$V)")"
b "select app.fn_mesa_guardar_dias_sala('$SALC','$Y',$(ver salas "$SALC"))" >/dev/null; di "B vuelve a cargar y cierra:" "$(est)"
a "select app.fn_mesa_guardar_dias_sala('$SALC','$ANTES')" >/dev/null; di "A «Deshacer» lo suyo:" "$(est)  ← reabre lo de B"

t "12 Servicios permitidos y nombre de la sala"
per() { q -c "select s.admite||': '||coalesce(string_agg(h.abreviatura,',' order by h.abreviatura),'') from salas s left join sala_servicios_permitidos p on p.sala_id=s.id and p.anulado_en is null left join servicios_hospital h on h.id=p.servicio_hospital_id where s.id='$SALC' group by s.admite"; }
a "select app.fn_mesa_guardar_permitidos('$SALC',false,'[\"$TYO\",\"$URO\"]')" >/dev/null; b "select app.fn_mesa_guardar_permitidos('$SALC',false,'[\"$TYO\",\"$URO\",\"$CG\"]',$(ver salas "$SALC"))" >/dev/null; di "B agrega CG:" "$(per)"
a "select app.fn_mesa_guardar_permitidos('$SALC',true,'[]')" >/dev/null; di "A «Deshacer» a «Todos»:" "$(per)"
a "select app.fn_guardar_sala('$SALC','{\"nombre\":\"Nombre de A\"}',null)" >/dev/null; b "select app.fn_guardar_sala('$SALC','{\"nombre\":\"Nombre de B\"}',null)" >/dev/null; di "nombre, los dos:" "$(q -c "select nombre from salas where id='$SALC'")"

t "13 Horario"
HOSP=$(a "select app.mesa_configuracion()->'hospital'")
hor() { q -c "select jsonb_agg(case when x->>'turno'='$1' and x->>'jornada'='entre_semana' then y||jsonb_build_object('primera',to_char((y->>'primera')::time+interval '30 min','HH24:MI')) else y end) from (select x,(x->'horario')||jsonb_build_object('turno',x->'turno','jornada',x->'jornada') y from jsonb_array_elements('$HOSP'::jsonb) x) z"; }
vh() { q -c "select coalesce(max(version),0) from mesa_horarios where unidad_id='$U' and sala_id is not distinct from $1 and anulado_en is null"; }
pri() { q -c "select string_agg(left(turno::text,3)||' '||to_char(primera,'HH24:MI'),' ' order by turno) from mesa_horarios where unidad_id='$U' and jornada='entre_semana' and anulado_en is null and sala_id is not distinct from $1"; }
M=$(hor matutino); W=$(hor vespertino); V=$(vh null); di "de fábrica (sin filas):" "v$V"
a "select app.fn_mesa_guardar_horario(null,'$M',null)" >/dev/null; di "A mat, primera vez:" "$(pri null)"; b "select app.fn_mesa_guardar_horario(null,'$W',null)" >/dev/null; di "B vesp, sin versión:" "$(pri null)  ← lo de A se perdió"
V=$(vh null)
a "select app.fn_mesa_guardar_horario(null,'$M',$V)" >/dev/null; di "A mat, B vesp (secuencia):" "$(b "select app.fn_mesa_guardar_horario(null,'$W',$V)")"
V=$(vh null); BARRERA=$((RANDOM+500000)); q -c "select pg_advisory_lock($BARRERA)" -c "select pg_sleep(1)" >/dev/null & sleep .3
a "select 'guardado '||app.fn_mesa_guardar_horario(null,'$M',$V)::text" >"$TMP/1" & b "select 'guardado '||app.fn_mesa_guardar_horario(null,'$W',$V)::text" >"$TMP/2" & wait; unset BARRERA
di "a la vez, los dos con v$V:" "A: $(cat "$TMP/1") | B: $(cat "$TMP/2")"; di "queda (v$(vh null)):" "$(pri null)"
a "select app.fn_mesa_guardar_horario('$SALC','$M')" >/dev/null; b "select app.fn_mesa_guardar_horario('$SALC','$W')" >/dev/null; di "horario propio nuevo:" "$(pri "'$SALC'")  ← el matutino de A se perdió"
b "select app.fn_mesa_guardar_horario('$SALC',null)" >/dev/null; di "B «Restablecer»:" "propio=$(pri "'$SALC'")"

t "14 Reglas (las tres, sin versión)"
reg() { q -c "select espacios_por_turno||' espacios, sala '||tiempo_sala_min from quirofano_unidad where unidad_id='$U'"; }
di "de fábrica:" "$(reg)"; a "select app.fn_mesa_guardar_reglas(3::smallint,180::smallint,null,120::smallint)" >/dev/null; di "A 3 espacios:" "$(reg)"
b "select app.fn_mesa_guardar_reglas(2::smallint,180::smallint,null,150::smallint)" >/dev/null; di "B (vio 2) sala 150:" "$(reg)"

t "15 Cierre por fecha (excepción de sala)"
F=$(q -c "select '$D'::date+7"); a "select app.fn_ms_cerrar_fecha('$SALC','$F',null,'Fumigación')" >/dev/null
di "B cierra igual, otro motivo:" "$(b "select app.fn_ms_cerrar_fecha('$SALC','$F',null,'Falla del aire')->>'repetido'") → motivo $(q -c "select motivo from sala_excepciones where sala_id='$SALC' and anulada_en is null")"
di "fn_guardar_excepcion (sin pantalla):" "$(b "select app.fn_guardar_excepcion('$SALC','$F',null,'colegiada',null,null) is not null") → $(q -c "select asignacion from sala_excepciones where sala_id='$SALC' and anulada_en is null")"

t "16 Persona de la colegiada (nombre, con versión)"
a "select app.fn_guardar_persona_colegiada('$PM','{\"servicio_hospital_id\":\"$URO\",\"cargo\":\"Adscrito\"}',null) is null" >/dev/null; V=$(q -c "select version from colegiada_personas where personal_id='$PM'")
a "select app.fn_guardar_persona_colegiada('$PM','{\"nombre\":\"Nombre De A\"}',$V) is null" >/dev/null
di "B con la misma v$V:" "$(b "select app.fn_guardar_persona_colegiada('$PM','{\"nombre\":\"Nombre De B\"}',$V)->>'nombre'") → $(q -c "select nombre_completo from personal where id='$PM'")"
a "select app.fn_guardar_persona_colegiada('$PM','{\"cargo\":\"Jefe\"}',$V) is null" >/dev/null; di "A cargo, B correo:" "$(b "select app.fn_guardar_persona_colegiada('$PM','{\"correo\":\"b@ejemplo.mx\"}',$V)->>'nombre'")"

t "17 Junta: A cambia la hora, B la hora límite"
J=$(q -c "select id from colegiada_juntas where unidad_id='$U' and quitada_en is null limit 1"); V=$(ver colegiada_juntas "$J"); a "select app.fn_guardar_junta('$J','{\"hora\":\"12:30\"}',$V)" >/dev/null
di "B:" "$(b "select app.fn_guardar_junta('$J','{\"limite_hora\":\"16:00\"}',$V)")"

t "18 Compromiso de la junta pasada"
q >/dev/null 2>"$TMP/e" <<SQL || cat "$TMP/e"
insert into colegiada_ciclos (unidad_id,servicio_id,junta_id,semana,rango,carga_desde,junta_en,limite_en,cerrada_en,cerrada_por)
 select '$U','$S','$J',l,daterange(l,l+7),now()-c,now()-c+interval '1 hour',now()-c+interval '3 hours',x,case when x is not null then '$JA'::uuid end
 from (values (app.lunes_de(current_date)+28,interval '9 hours',now()-interval '5 hours'),(app.lunes_de(current_date)+35,interval '2 hours',null)) w(l,c,x);
SQL
K=$(id); q -c "insert into colegiada_compromisos (id,unidad_id,servicio_id,ciclo_id,responsable_servicio_hospital_id,texto,para_fecha,general,anotado_por) select '$K','$U','$S',id,'$URO','Traer sangre',current_date,true,'$JA' from colegiada_ciclos where unidad_id='$U' and cerrada_en is not null" >/dev/null
di "A cumplido:" "$(a "select app.fn_revisar_compromiso('$K','cumplido')->>'estado'")"; di "B no cumplido:" "$(b "select app.fn_revisar_compromiso('$K','no_cumplido')->>'estado'")"
di "queda:" "$(q -c "select estado||' por '||(select nombre_completo from personal where id=revisado_por) from colegiada_compromisos where id='$K'")"

t "19 Requisitos: A donadores, B tiempo; luego los dos donadores"
a "select app.fn_mesa_requisitos('cirugia','${CX[2]}','{\"donadores\":2}') is null" >/dev/null; b "select app.fn_mesa_requisitos('cirugia','${CX[2]}','{\"duracion_min\":70}') is null" >/dev/null
rq() { q -c "select 'donadores='||donadores||' min='||coalesce(duracion_min::text,'—') from mesa_cirugia_datos where ref_id='${CX[2]}'"; }; di "queda:" "$(rq)"
b "select app.fn_mesa_requisitos('cirugia','${CX[2]}','{\"donadores\":1}') is null" >/dev/null; di "B donadores 1:" "$(rq)"
