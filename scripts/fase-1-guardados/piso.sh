#!/usr/bin/env bash
# Pérdidas del módulo Piso. Corre sobre una COPIA de base_f1_piso (base_f1_piso_r), que se borra al
# final. Ana y Beto son dos residentes, cada quien con su dispositivo; cada guardado es una conexión
# aparte, como authenticated, con los argumentos que manda la pantalla de hoy.
set -uo pipefail
export PGHOST=localhost PGUSER=postgres PGPASSWORD=postgres
BD=base_f1_piso_r
psql -X -q -d postgres -c "drop database if exists $BD" -c "create database $BD template base_f1_piso" 2>&1 | grep -v NOTICE || true
export PGDATABASE=$BD PGOPTIONS='--client-min-messages=warning'
trap 'psql -X -q -d postgres -c "drop database if exists $BD"' EXIT
U=00000000-0000-4000-8000-0000000000a1; S=00000000-0000-4000-8000-0000000000b1
DA=00000000-0000-4000-8000-0000000000d1; DB=00000000-0000-4000-8000-0000000000d2
A=00000000-0000-4000-8000-0000000000e1; B=00000000-0000-4000-8000-0000000000e2
q() { psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }
como() { # dispositivo, sql → resultado, o ERROR con su pista
  psql -X -q -At 2>&1 <<SQL | sed -E 's/^psql:.*ERROR/ERROR/' | grep -vE '^(LINE|CONTEXT|PL\/pgSQL|SQL statement|DETAIL|\s*\^)' || true
set role authenticated;
select set_config('request.jwt.claim.sub', '$1', false) \g /dev/null
$2
SQL
}
ana() { como $DA "$1"; }; beto() { como $DB "$1"; }
ve() { q -c "select $2 from public.estancias where id='$1'"; }
q >/dev/null <<SQL || exit 1
begin;
insert into public.unidades (id,nombre) values ('$U','Hospital ficticio');
insert into public.servicios (id,unidad_id,nombre,clave) values ('$S','$U','Orto ficticia','orto-f1');
insert into public.configuracion_servicio (servicio_id,unidad_id,camas_censables,banderas) values ('$S','$U',30,'{"censo":{"entrega_hora_corte":"19:00"}}');
insert into auth.users (id,is_anonymous) values ('$DA',true),('$DB',true);
insert into public.personal (id,unidad_id,servicio_id,tipo,nombre_completo) values ('$A','$U','$S','residente','Ana Ficticia'),('$B','$U','$S','residente','Beto Ficticio');
insert into public.residentes (personal_id,unidad_id,servicio_id,grado) values ('$A','$U','$S','R2'),('$B','$U','$S','R3');
insert into public.guardias (unidad_id,servicio_id,nombre) select '$U','$S',n from unnest(array['A','B','C','D']) n;
insert into public.guardia_rotaciones (unidad_id,servicio_id,desde,ancla,orden)
 select '$U','$S',app.dia_de_guardia(now())-1,app.dia_de_guardia(now()),array(select id from public.guardias where servicio_id='$S' order by nombre);
insert into public.guardia_asignaciones (unidad_id,servicio_id,residente_id,guardia_id,desde)
 select '$U','$S',p,(select r.entrega from app.relevo_para('$S',null,now()) r),app.dia_de_guardia(now())-30 from unnest(array['$A','$B']::uuid[]) p;
commit;
-- Solo en la copia: que «Qué vigilar» no dependa de la hora en que se corre (como 330_entrega_clinica.sql).
create or replace function app.inicio_entrega(p_servicio uuid,p_corte date) returns timestamptz language sql stable security definer set search_path=pg_catalog,public,pg_temp as \$\$ select now()-interval '1 minute' \$\$;
create or replace function app.fin_de_la_entrega(p_servicio uuid,p_corte date) returns timestamptz language sql stable security definer set search_path=pg_catalog,public,pg_temp as \$\$ select now()+interval '1 hour' \$\$;
create or replace function app.abre_el_relevo_siguiente(p_servicio uuid,p_dia date) returns timestamptz language sql stable security definer set search_path=pg_catalog,public,pg_temp as \$\$ select 'infinity'::timestamptz \$\$;
SQL
TOK=$(q -c "select app.crear_enlace('$S','personal')")
for d in $DA $DB; do q -c "select (app.canjear_enlace('$TOK','$d','prueba',null)).id" >/dev/null; done
ana "select app.declarar_personal('$A');" >/dev/null; beto "select app.declarar_personal('$B');" >/dev/null
N=0
nuevo() { # cama → deja el id en E
  N=$((N+1)); local c; [ -n "$1" ] && c="'$1'" || c=null
  E=$(ana "select app.fn_ingresar_paciente(p_clave_idempotencia=>gen_random_uuid(),p_nombre_completo=>'Paciente Ficticio $N',p_via_ingreso=>'urgencias',p_nss=>'90000000$(printf %02d $N)',p_agregado=>'1M2000OR',p_diagnostico_cie10=>'T14.2',p_diagnostico_texto=>'Fractura',p_cama=>$c,p_requiere_protocolo=>false,p_comorbilidades=>'{}',p_sin_alergias_conocidas=>true,p_anticoagulante=>false)->>'estancia_id';")
  # Sin nada pendiente (para «Dar de alta»).
  q -c "update public.pendientes set estado='cancelado',cerrado_en=now(),cerrado_por='$A',cierre_nota='prueba' where estancia_id='$E' and estado='abierto'" >/dev/null 2>&1 || echo "  (aviso: quedaron pendientes)"
}
t() { echo; echo "== $*"; }

t "1 CAMA · los dos abren con cama 301; Ana→302, Beto→303"
nuevo 301; ana "select app.fn_cambiar_cama('$E','302')->>'cama';"; beto "select app.fn_cambiar_cama('$E','303')->>'cama';"
echo "queda: $(ve $E cama)"
t "1b CAMA · «Deshacer» de Ana (manda 301, lo que vio al abrir) después de Beto"
ana "select app.fn_cambiar_cama('$E','301')->>'cama';"; echo "queda: $(ve $E cama)"
t "1c CAMA · a la vez de verdad (Ana retiene la fila 1 s; Beto espera)"
nuevo 304
( ana "begin; select 'Ana '||(app.fn_cambiar_cama('$E','305')->>'cama'); select pg_sleep(1) \g /dev/null
commit;" ) & sleep 0.4; beto "select 'Beto '||(app.fn_cambiar_cama('$E','306')->>'cama');"; wait
echo "queda: $(ve $E cama)"
t "1d CAMA · Ana lo pasa a Medicina interna, cama MI-4; Beto (pantalla vieja) le pone 307 de Ortopedia"
nuevo 308; ana "select app.fn_pasa_a_otro_servicio('$E','Medicina interna','Descontrol',false,'MI-4')->>'cama';" 
beto "select app.fn_cambiar_cama('$E','307')->>'cama';"
echo "queda: $(ve $E "cama||' · cama de otro servicio='||cama_ajena")"
t "1e CAMBIO DE SERVICIO · Ana pasa (cama MI-5); Beto corrige a MI-9; Ana «Deshacer»; antes estaba en 309"
nuevo 309; C=$(ana "select app.fn_pasa_a_otro_servicio('$E','Medicina interna','Descontrol',false,'MI-5')->>'cambio_id';")
beto "select app.fn_cambiar_cama('$E','MI-9')->>'cama';"; ana "select app.fn_deshacer_cambio_servicio('$C')->>'cama';"
echo "queda: $(ve $E "cama||' · ajena='||cama_ajena")"

t "2 ESTADO · alta lista. Ana «Empeoró»; Beto, con pantalla vieja, «Alta demorada · Papeleo»"
nuevo 310; ana "select app.fn_actualizacion_diaria('$E','puede_irse')->>'estado';"
ana "select app.fn_actualizacion_diaria('$E','empeoro','Fiebre')->>'estado';"
beto "select estado from app.fn_cambiar_estado('$E','alta_demorada','Papeleo');"
echo "queda: $(ve $E "estado||' · '||estado_motivo")"
t "2b ESTADO · «Deshacer»: Ana alta demorada (estaba en evolución); Beto corrige la causa; Ana deshace"
nuevo 311; ana "select estado||' '||estado_motivo from app.fn_cambiar_estado('$E','alta_demorada','Papeleo');"
beto "select estado||' '||estado_motivo from app.fn_cambiar_estado('$E','alta_demorada','Sin ambulancia');"
ana "select estado||' '||estado_motivo from app.fn_cambiar_estado('$E','en_evolucion','Manejo médico');"
echo "queda: $(ve $E "estado||' · '||estado_motivo")"

t "3 QUÉ VIGILAR · los dos ven la tarjeta vacía. Ana: [Sangrado]+texto; Beto: [Dolor]"
nuevo 312; ana "select app.fn_guardar_vigilar('$E','{Sangrado}','Hb a las 12')->>'etiquetas';"
beto "select app.fn_guardar_vigilar('$E','{Dolor}','')->>'etiquetas';"
q -c "select 'queda: '||etiquetas::text||' · texto='||coalesce(texto,'(nada)') from public.entrega_vigilar where estancia_id='$E'"

t "4 FECHA DE ALTA · los dos ven +1 día. Ana→+3; Beto→+5; Ana «Deshacer» (manda el +1 que vio)"
nuevo 313; H=$(q -c "select app.fecha_local(now(),app.zona_horaria_servicio('$S'))")
L=$(ana "select app.fn_dar_de_alta('$E',1,null,gen_random_uuid())->>'alta_id';")
f() { q -c "select 'queda: hoy+'||(fecha-date '$H') from public.altas_iniciadas where id='$L'"; }
ana "select 'Ana, antes: hoy+'||((app.fn_cambiar_fecha_alta('$L',3)->>'fecha_anterior')::date-date '$H');"
beto "select 'Beto, la base dice que antes era: hoy+'||((app.fn_cambiar_fecha_alta('$L',5)->>'fecha_anterior')::date-date '$H');"; f
ana "select app.fn_cambiar_fecha_alta('$L',p_fecha=>date '$H'+1) \g /dev/null"; f
t "4b DAR DE ALTA · dos la inician a la vez"
nuevo 314; ana "select app.fn_dar_de_alta('$E',0,null,gen_random_uuid())->>'estado';"; beto "select app.fn_dar_de_alta('$E',2,null,gen_random_uuid())->>'estado';"
t "4c DIFERIR · Ana difiere (no grave); Beto lo marca grave; Ana «Deshacer»"
DI=$(ana "select app.fn_diferir_alta('$E',false,null,null,gen_random_uuid())->>'diferida_id';")
V=$(ve $E version); beto "select 'Beto: grave='||grave||' '||grave_motivo from app.fn_marcar_grave('$E',true,'Choque séptico',$V);"
ana "select app.fn_deshacer_diferir_alta('$DI')->>'estado';"
echo "queda: $(ve $E "estado||' · grave='||grave||' · motivo='||coalesce(grave_motivo,'(nada)')")"

t "5 GRAVE DESDE LA SALIDA (sin versión) · Ana desde la ficha «Choque séptico»; Beto en la salida «Sangrado»"
nuevo 315; q -c "insert into public.cirugias (unidad_id,servicio_id,paciente_id,estancia_id,origen,estado,procedimiento_planeado_texto,entrada_quirofano,salida_quirofano,sangrado_ml) select unidad_id,servicio_id,paciente_id,id,'piso','realizada','Osteosíntesis',now()-interval '4 hours',now()-interval '2 hours',300 from public.estancias where id='$E'"
V=$(ve $E version); ana "select grave_motivo from app.fn_marcar_grave('$E',true,'Choque séptico',$V);"
beto "select app.fn_salida_operado('$E','en_evolucion','Se agravó')->>'estado';"
beto "select grave_motivo from app.fn_marcar_grave('$E',true,'Sangrado');"
echo "queda: $(ve $E "'grave='||grave||' · '||grave_motivo")"
echo "con versión (como la ficha): $(beto "select grave_motivo from app.fn_marcar_grave('$E',true,'Dolor',$V);")"
t "5b SALIDA · Beto reintenta la misma salida (sin clave): renglones de salida"
beto "select app.fn_salida_operado('$E','en_evolucion','Se agravó')->>'estado';"; q -c "select count(*) from public.salidas_operado where estancia_id='$E'"
t "5c SALIDA · dos la marcan: Ana «alta», Beto (pantalla vieja) «prealta»"
ana "select app.fn_salida_operado('$E','alta')->>'estado';"; beto "select app.fn_salida_operado('$E','prealta')->>'estado';"; echo "queda: $(ve $E estado)"

t "6 ESPERA DE CAMA · recién ingresado: Ana→recuperación; Beto solo quiso anotar «Pasillo 3» (manda urgencias)"
nuevo ""; e() { q -c "select 'queda: '||lugar||' · '||coalesce(detalle,'(sin detalle)') from public.esperas_de_cama where estancia_id='$E' and hasta is null"; }
ana "select app.fn_espera_cama(p_estancia=>'$E',p_lugar=>'recuperacion')->>'lugar';"; beto "select app.fn_espera_cama(p_estancia=>'$E',p_lugar=>'urgencias',p_detalle=>'Pasillo 3')->>'lugar';"; e
t "6b ESPERA DE CAMA · igual, con espera de hace 1 h (el paciente sí se movió de lugar)"
nuevo ""; q -c "set session_replication_role=replica; update public.esperas_de_cama set creado_en=now()-interval '1 hour',desde=now()-interval '1 hour' where estancia_id='$E'"
ana "select app.fn_espera_cama(p_estancia=>'$E',p_lugar=>'recuperacion')->>'lugar';"; beto "select app.fn_espera_cama(p_estancia=>'$E',p_lugar=>'urgencias',p_detalle=>'Pasillo 3')->>'lugar';"; e
t "6c ESPERA DE CAMA · mismo lugar, datos distintos: Ana anota la hora de llegada; Beto el detalle"
nuevo ""; ana "select app.fn_espera_cama(p_estancia=>'$E',p_lugar=>'urgencias',p_detalle=>'Cama 4')->>'detalle';"; beto "select app.fn_espera_cama(p_estancia=>'$E',p_lugar=>'urgencias',p_desde=>now()-interval '1 minute')->>'detalle';"; e

t "7 EGRESO «ya se resolvieron» · Beto agrega un pendiente mientras Ana tenía abierto el egreso"
nuevo 320; ana "select 'visto: '||(select 1) from app.fn_crear_pendiente('$E','otro','Curación');"
beto "select 'nuevo: '||descripcion from app.fn_crear_pendiente('$E','otro','Avisar cultivo positivo');"
ana "select 'cerrados: '||(app.fn_egresar_censo('$E','alta','propios_medios',null,'resueltos')->>'pendientes_cerrados');"
q -c "select descripcion||' → '||estado||' · '||cierre_nota from public.pendientes where estancia_id='$E' and tipo='otro' order by creado_en"
t "8 EGRESÓ mientras Beto capturaba"
for s in "app.fn_cambiar_cama('$E','399')" "app.fn_cambiar_estado('$E','alta_demorada','x')" "app.fn_marcar_grave('$E',true,'x')" "app.fn_guardar_vigilar('$E','{Dolor}','')" "app.fn_espera_cama('$E')" "app.fn_contestar_antecedente('$E','alergias','{Penicilina}')" "app.fn_contestar_material('$E',true)" "app.fn_capturar_bateria('$E',now()-interval '1 minute',gen_random_uuid(),'{\"hb\":9}','[]',true)"; do
  printf '%s: ' "$(sed -E 's/app\.([a-z_]+).*/\1/' <<<"$s")"; beto "select $s;"; done

t "9 VERSIÓN DEL PACIENTE ENTERO · Ana cambia la cama; Beto corrige el diagnóstico con la versión que vio"
nuevo 321; V=$(ve $E version); ana "select app.fn_cambiar_cama('$E','322')->>'cama';"
beto "select app.fn_corregir_diagnostico('$E','T14.2','Fractura de muñeca izquierda','izquierdo',$V)->>'cambio';"
t "9b GRAVE con versión · Ana cambia la cama; Beto marca grave con la versión que vio (nadie tocó la gravedad)"
nuevo 326; V=$(ve $E version); ana "select app.fn_cambiar_cama('$E','327')->>'cama';"
beto "select grave from app.fn_marcar_grave('$E',true,'Sangrado',$V);"
t "10 TRASLADO · Ana anota folio y destino; Beto registra otra fecha y luego «Cancelar el traslado»"
nuevo 323; ana "select envio_tercer_nivel_folio from app.fn_envio_tercer_nivel('$E',true,now(),'F-123','Mérida');"
beto "select envio_tercer_nivel_folio from app.fn_envio_tercer_nivel('$E',true,now()+interval '1 day',null,'Cancún');"
beto "select envio_tercer_nivel from app.fn_envio_tercer_nivel('$E',false);"
echo "queda: $(ve $E "'traslado='||envio_tercer_nivel||' folio='||coalesce(envio_tercer_nivel_folio,'(nada)')")"
t "11 CRÓNICAS y ANTICOAGULANTE · Ana [diabetes]/apixabán; Beto [hipertension]/no toma"
nuevo 324; ana "select app.fn_contestar_antecedente('$E','cronicas','{diabetes}')->>'nota'; select app.fn_contestar_antecedente('$E','anticoagulante','{apixaban}')->>'nota';"
beto "select app.fn_contestar_antecedente('$E','cronicas','{hipertension}')->>'nota'; select app.fn_contestar_antecedente('$E','anticoagulante','{}')->>'nota';"
echo "queda: $(ve $E "comorbilidades::text||' · anticoagulante='||anticoagulante")"
t "12 ¿REQUIERE CIRUGÍA? · Ana «Sí» con material; Beto (pantalla vieja) «No»"
nuevo 325; ana "select app.fn_responder_cirugia('$E',true)->>'requiere_protocolo'; select app.fn_contestar_material('$E',true)->>'requiere';"
beto "select app.fn_responder_cirugia('$E',false)->>'requiere_protocolo';"
echo "queda: $(ve $E "'protocolo='||requiere_protocolo||' material='||requiere_material")"
t "13 CONFIGURACIÓN (jefe en dos equipos) · unidades de destino: ven [HGR 1]; uno agrega HGR 12, el otro HGR 17"
J=00000000-0000-4000-8000-0000000000f1
q -c "begin" -c "insert into auth.users (id,is_anonymous) values ('$J',false)" -c "insert into public.personal (id,unidad_id,servicio_id,tipo,nombre_completo,auth_user_id) values ('00000000-0000-4000-8000-0000000000e9','$U','$S','jefe','Jefa Ficticia','$J')" -c "commit"
como $J "select app.fn_configurar_unidades_destino('{HGR 1}'); select app.fn_configurar_unidades_destino('{HGR 1,HGR 12}');"
como $J "select 'queda: '||app.fn_configurar_unidades_destino('{HGR 1,HGR 17}')::text;"
t "14 COLUMNAS APAGADAS · un equipo apaga edad; el otro (pantalla vieja) apaga días"
como $J "select app.fn_apagar_columnas_censo('{edad}'); select 'queda: '||app.fn_apagar_columnas_censo('{dias}')::text;"
t "15 CAMA DEL CATÁLOGO · renombrar sin mandar el orden (como la pantalla)"
como $J "select 'antes: '||identificador||' orden='||orden from app.fn_alta_cama('401',7);"
como $J "select 'después: '||identificador||' orden='||coalesce(orden::text,'(se perdió)') from app.fn_editar_cama((select id from public.camas where identificador='401'),'402');"
