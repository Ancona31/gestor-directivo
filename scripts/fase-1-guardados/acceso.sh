#!/usr/bin/env bash
# Dos personas (A = jefa titular, B = jefe suplente; M1/M2 = moderadoras) guardando con lo que vieron al abrir.
# Cada guardado es una conexión psql aparte, con rol authenticated y los argumentos que manda la app.
# Uso: ./reproducir.sh   (base_f1_acceso; datos ficticios, se borran al final)
set -uo pipefail
export PGHOST=localhost PGUSER=postgres PGPASSWORD=postgres PGDATABASE=base_f1_acceso
REPO=/home/user/gestor-directivo
q() { psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }
como() { # como <cuenta> <sql>: una conexión propia, authenticated, con su sesión; devuelve la última salida o el error
  psql -X -q -At -v VERBOSITY=sqlstate <<SQL 2>&1 | sed 's/^psql:.*ERROR: */ERROR /' | tail -1
set role authenticated;
do \$c\$ begin perform set_config('request.jwt.claim.sub','$1',false), set_config('request.jwt.claims','{"session_id":"$1"}',false); end \$c\$;
$2
SQL
}
u() { q -c "select gen_random_uuid()"; }
U=$(u); S=$(u); J=$(u); SU=$(u); JA=$(u); SUA=$(u); M=$(u); MA=$(u); J2=$(u); J2A=$(u)
D1=$(u); D2=$(u); D3=$(u); D4=$(u); R=$(u); CO=$(u); PR=$(u); GX=$(u)
limpiar() {
  q <<SQL >/dev/null
set session_replication_role = replica;
delete from auth.users where id in ('$JA','$SUA','$MA','$J2A');
delete from auditoria.cambios where cadena_id = '$S'; delete from auditoria.cadenas where cadena_id = '$S';
SQL
  q -v unidades="$U" -f $REPO/supabase/tests/lib/barrer_unidades.sql >/dev/null && echo "(datos de prueba borrados)"
}
trap limpiar EXIT
q <<SQL >/dev/null || exit 1
begin;
insert into public.unidades (id, nombre) values ('$U','Hospital ficticio');
insert into public.servicios (id, unidad_id, nombre, clave) values ('$S','$U','Servicio ficticio','f1-acceso');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values ('$S','$U',20,'{}');
insert into auth.users (id, is_anonymous) values ('$JA',false),('$SUA',false),('$MA',false),('$J2A',false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
 ('$J','$U','$S','jefe','Jefa Titular','$JA'),('$SU','$U','$S','medico_base','Suplente Ficticio','$SUA'),
 ('$J2','$U','$S','jefe','Segundo Jefe','$J2A'),('$M','$U','$S','moderador','Moderadora Ficticia','$MA'),
 ('$CO','$U','$S','colegiada_medico','Ana Peres Ficticia',null),('$PR','$U','$S','proveedor','Luis Prov Ficticio',null);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
 ('$D1','$U','$S','medico_base','Doctor Uno'),('$D2','$U','$S','medico_base','Doctor Dos'),('$D3','$U','$S','medico_base','Doctor Tres'),
 ('$D4','$U','$S','medico_base','Doctor Cuatro'),('$R','$U','$S','residente','Residente Uno');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, orden_rol) values
 ('$SU','$U','$S','88110009',null),('$D1','$U','$S','88110001',1),('$D2','$U','$S','88110002',2),('$D3','$U','$S','88110003',3),('$D4','$U','$S','88110004',null);
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values ('$R','$U','$S','R1');
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta) values ('$U','$S','$SU',current_date-2,current_date+2);
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values ('$U','$S');
insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id) values ('$U','$S','$M','$S');
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre) values ('$CO','$U','$S','colegiada_medico','Urología');
insert into public.proveedores_miembros (personal_id, unidad_id, servicio_id, empresa_nombre) values ('$PR','$U','$S','Empresa Vieja');
commit;
SQL
A=$JA; B=$SUA
rol() { q -c "select string_agg(right(p.nombre_completo,-7), ',' order by m.orden_rol) from public.medicos_base m join public.personal p on p.id=m.personal_id where m.servicio_id='$S' and m.orden_rol is not null"; }
conf() { q -c "select $1 from public.configuracion_servicio where servicio_id='$S'"; }
nom() { q -c "select string_agg(g.nombre, ',' order by o.i) from unnest('$1'::uuid[]) with ordinality o(id,i) join public.guardias g on g.id=o.id"; }

echo "== 1 orden del rol: A y B abren con Uno,Dos,Tres; A agrega a Cuatro; B sube a Dos"
como $A "select app.fn_ordenar_rol(array['$D1','$D2','$D3','$D4']::uuid[]);" >/dev/null; echo "  tras A: $(rol)"
echo "  B: $(como $B "select app.fn_ordenar_rol(array['$D2','$D1','$D3']::uuid[]);")   tras B: $(rol)   <- Cuatro salió"
echo "== 1b Deshacer de A (manda el orden de antes) después de lo de B"
como $A "select app.fn_ordenar_rol(array['$D1','$D2','$D3']::uuid[]);" >/dev/null; echo "  tras Deshacer de A: $(rol)   <- lo de B se borró"

echo "== 2 días del médico (quirófano): los dos ven 1,3; A pone 1,3,5; B pone 1,2,3 (las 3 llamadas de guardarDias)"
guardar_dias() { # cuenta, dias nuevos
  local ant; ant=$(como $1 "select coalesce(string_agg(dia_semana::text, ',' order by dia_semana),'') from public.asignaciones_semanales where personal_id='$D1' and actividad='quirofano' and anulado_en is null;")
  como $1 "update public.asignaciones_semanales set anulado_en=now() where personal_id='$D1' and actividad='quirofano' and anulado_en is null and dia_semana <> all(array[$2]);" >/dev/null
  como $1 "insert into public.asignaciones_semanales (unidad_id,servicio_id,personal_id,dia_semana,actividad) select '$U','$S','$D1',d,'quirofano' from unnest(array[$2]) d where d <> all(string_to_array('$ant',',')::int[]);" ; }
dias() { q -c "select string_agg(dia_semana::text, ',' order by dia_semana) from public.asignaciones_semanales where personal_id='$D1' and actividad='quirofano' and anulado_en is null"; }
guardar_dias $A 1,3; guardar_dias $A 1,3,5; echo "  tras A: $(dias)"; guardar_dias $B 1,2,3; echo "  tras B: $(dias)   <- el 5 de A se borró"

echo "== 3 rechazos de más por versión de fila"
v=$(como $B "select version from public.medicos_base where personal_id='$D2';")
como $A "select app.fn_ordenar_rol(array['$D2','$D1','$D3']::uuid[]);" >/dev/null
echo "  B cambia la matrícula de Dos tras mover A el rol: filas=$(como $B "with x as (update public.medicos_base set matricula='88119999' where personal_id='$D2' and version=$v returning 1) select count(*) from x;")"
v=$(como $B "select version from public.residentes where personal_id='$R';")
como $A "update public.residentes set rotante=true, fin_rotacion=current_date+30 where personal_id='$R';" >/dev/null
echo "  B cambia el grado tras poner A la rotación: filas=$(como $B "with x as (update public.residentes set grado='R2' where personal_id='$R' and version=$v returning 1) select count(*) from x;")"
v=$(como $B "select version from public.personal where id='$D3';")
como $A "update public.personal set telegram_usuario='@ficticio' where id='$D3' and version=$v;" >/dev/null
echo "  B corrige el nombre tras poner A el Telegram: filas=$(como $B "with x as (update public.personal set nombre_completo='Doctor Tres B' where id='$D3' and version=$v returning 1) select count(*) from x;")"
v=$(conf version); como $A "select app.fn_configurar_alerta_espera_cama(6);" >/dev/null
echo "  B cambia camas censables tras cambiar A la espera de cama: filas=$(como $B "with x as (update public.configuracion_servicio set camas_censables=25 where servicio_id='$S' and version=$v returning 1) select count(*) from x;")"
echo "  B cambia horario de la jefatura (misma versión vieja): filas=$(como $B "with x as (update public.configuracion_servicio set turnos_atencion='{}' where servicio_id='$S' and version=$v returning 1) select count(*) from x;")"

for t in "medicos_base set matricula='88119999' where personal_id='$D2'" "residentes set grado='R2' where personal_id='$R'" "personal set nombre_completo='Doctor Tres B' where id='$D3'" "configuracion_servicio set camas_censables=25 where servicio_id='$S'" "configuracion_servicio set turnos_atencion='{}' where servicio_id='$S'"; do
  tab=${t%% *}; v=$(q -c "select version from public.$tab where ${t#* where }")
  echo "  control con la versión vigente ($tab): filas=$(como $B "with x as (update public.$t and version=$v returning 1) select count(*) from x;")"
done
echo "== 3b guardarDias a medias: B (ve 1,2,3) quita 1 y pone 4; entre su lectura y su alta, A pone 4"
como $B "update public.asignaciones_semanales set anulado_en=now() where personal_id='$D1' and actividad='quirofano' and anulado_en is null and dia_semana=1;" >/dev/null
guardar_dias $A 2,3,4 >/dev/null
echo "  alta de B: $(como $B "insert into public.asignaciones_semanales (unidad_id,servicio_id,personal_id,dia_semana,actividad) values ('$U','$S','$D1',4,'quirofano');") (la app dice «No se pudo guardar»); queda $(dias), el 1 ya se había quitado"

echo "== 4 rotación (de planta/fin): A pone fin +60; B, con lo de antes, «De planta»"
como $A "update public.residentes set rotante=true, fin_rotacion=current_date+60 where personal_id='$R';" >/dev/null
como $B "update public.residentes set rotante=false, fin_rotacion=null where personal_id='$R';" >/dev/null
echo "  queda: $(q -c "select rotante::text||' fin='||coalesce(fin_rotacion::text,'—') from public.residentes where personal_id='$R'")"

echo "== 5 colegiada: M1 corrige el nombre; M2 (abrió antes) cambia el servicio de origen"
como $MA "select app.fn_cambiar_datos_colegiada('$CO','Ana Pérez Ficticia','colegiada_medico','Urología');" >/dev/null
como $JA "select app.fn_cambiar_datos_colegiada('$CO','Ana Peres Ficticia','colegiada_medico','Anestesiología');" >/dev/null
echo "  queda: $(q -c "select p.nombre_completo||' / '||c.servicio_origen_nombre from public.personal p join public.colegiada_miembros c on c.personal_id=p.id where p.id='$CO'")   <- volvió «Peres»"

echo "== 6 proveedor: campos distintos y mismo campo"
como $A "select app.fn_cambiar_datos_proveedor('$PR',null,'Empresa Nueva','');" >/dev/null
como $B "select app.fn_cambiar_datos_proveedor('$PR','Luis Provi Ficticio',null,null);" >/dev/null
echo "  distintos: $(q -c "select p.nombre_completo||' / '||m.empresa_nombre from public.personal p join public.proveedores_miembros m on m.personal_id=p.id where p.id='$PR'") (bien)"
echo "  mismo campo, B con lo viejo: $(como $B "select 'aceptado'||app.fn_cambiar_datos_proveedor('$PR',null,'Empresa Tercera','')::text;") -> $(q -c "select empresa_nombre from public.proveedores_miembros where personal_id='$PR'")"

echo "== 7 identidad (dos titulares: Jefa y Segundo Jefe)"
como $A "select app.fn_configurar_identidad('{\"instituciones\":[\"Inst\"],\"unidad\":\"Hospital 1\",\"ciudad\":\"Ciudad A\"}');" >/dev/null
como $J2A "select app.fn_configurar_identidad('{\"instituciones\":[\"Inst\"],\"unidad\":\"Hospital 1\",\"delegacion\":\"Deleg B\"}');" >/dev/null
echo "  A puso ciudad, el otro delegación; queda: $(conf membrete)"

echo "== 8 catálogos de formatos: A cambia riesgos; B quita un estudio"
F=$(q -c "select app.formatos_config_fabrica()")
como $A "select app.fn_configurar_formatos(jsonb_set('$F','{riesgos}','\"Riesgos de A\"'));" >/dev/null; echo "  tras A: $(conf "banderas->'formatos'")"
como $B "select app.fn_configurar_formatos(jsonb_set('$F','{laboratorio}',('$F'::jsonb->'laboratorio') - 'Pruebas cruzadas'));" >/dev/null; echo "  tras B: claves=$(conf "(select string_agg(k, ',') from jsonb_object_keys(banderas->'formatos') k)")   <- «riesgos» de A se borró"

echo "== 9 unidades de destino: los dos ven H1; A agrega H2; B agrega H3"
como $A "select app.fn_configurar_unidades_destino(array['H1']);" >/dev/null
como $A "select app.fn_configurar_unidades_destino(array['H1','H2']);" >/dev/null
echo "  queda: $(como $B "select app.fn_configurar_unidades_destino(array['H1','H3']);")"

echo "== 10 censo impreso: A cambia tamaño; B cambia color"
como $A "select app.fn_configurar_impreso_censo('{\"estilo\":\"barra\",\"color\":\"color\",\"tamano\":\"grande\"}');" | sed 's/^/  A (tamaño): /'
como $B "select app.fn_configurar_impreso_censo('{\"estilo\":\"barra\",\"color\":\"grises\",\"tamano\":\"compacto\"}');" | sed 's/^/  B (color, con lo viejo): /'

echo "== 11 columnas del censo: A apaga «hb»; B apaga «labs»"
como $A "select app.fn_apagar_columnas_censo(app.columnas_censo_apagadas_fabrica()||'{hb}'::text[]);" | sed 's/^/  A: /'
como $B "select app.fn_apagar_columnas_censo(app.columnas_censo_apagadas_fabrica()||'{labs}'::text[]);" | sed 's/^/  B: /'

echo "== 12 vigencias de consulta externa (la pantalla manda versión nula)"
q -c "select '  al abrir: '||(select vpo||'/'||vpa||'/'||laboratorios||'/'||espera from app.config_externa('$S'))"
W=$(q -c "select vpo||','||vpa||','||laboratorios||','||espera from app.config_externa('$S')"); IFS=, read w1 w2 w3 w4 <<<"$W"
como $A "select app.fn_configurar_vigencias_externa($((w1-1)),$w2,$w3,$w4,null);" >/dev/null
como $B "select app.fn_configurar_vigencias_externa($w1,$((w2-1)),$w3,$w4,null);" >/dev/null
q -c "select '  A bajó VPO, B bajó VPA; queda: '||(select vpo||'/'||vpa||'/'||laboratorios||'/'||espera from app.config_externa('$S'))"
v=$(conf version); como $A "select app.fn_configurar_alerta_espera_cama(7);" >/dev/null
echo "  si mandara la versión, tras un cambio ajeno de otra pantalla: $(como $B "select app.fn_configurar_vigencias_externa($w1,$w2,$w3,$w4,$v);")"

echo "== 13 espacio de adjuntos: A cambia archivos; B cambia MB (van juntos)"
como $A "select app.fn_configurar_cuota_adjuntos(300,60);" | sed 's/^/  A: /'
como $B "select app.fn_configurar_cuota_adjuntos(150,120);" | sed 's/^/  B: /'

echo "== 14 tipo de hospital y su Deshacer: la espera de cama (7 h) puesta por el suplente"
T=($(q -c "select unnest(enum_range(null::public.tipo_hospital))"))
como $A "select app.fn_elegir_tipo_hospital(null);" >/dev/null; echo "  espera antes: $(q -c "select app.umbral_espera_cama('$S')")"
como $A "select app.fn_elegir_tipo_hospital('${T[0]}');" >/dev/null; como $A "select app.fn_elegir_tipo_hospital(null);" >/dev/null
echo "  tras elegir tipo y Deshacer: $(q -c "select app.umbral_espera_cama('$S')")   <- no volvió"

echo "== 15 rotación de guardias"
como $A "select app.fn_guardias_iniciar(array['A','B','C']);" >/dev/null
O=$(como $B "select app.fn_guardia_crear('X') is null;"); O=$(q -c "select app.orden_vigente('$S')")
VIEJO=$(q -c "select array_remove('$O'::uuid[], (select id from public.guardias where servicio_id='$S' and nombre='X'))")
echo "  B creó X: $(nom "$O")"; como $A "select app.fn_ordenar_rotacion('$VIEJO');" >/dev/null
echo "  A guarda el orden que veía: $(nom "$(q -c "select app.orden_vigente('$S')")")   <- X quedó activa y fuera de la rotación"
echo "  carrera real: A y B crean guardias distintas a la vez"
( como $A "begin; select app.fn_guardia_crear('P'); select pg_sleep(1.5); commit;" >/dev/null ) & sleep 0.5
echo "    B: $(como $B "select app.fn_guardia_crear('Q') is not null;")"; wait
echo "    rotación: $(nom "$(q -c "select app.orden_vigente('$S')")")   activas: $(q -c "select string_agg(nombre, ',' order by nombre) from public.guardias where servicio_id='$S' and activa")"

echo "== 16 mismo residente, guardia: A lo pasa a B; B (viendo «A») lo pasa a C"
G() { q -c "select id from public.guardias where servicio_id='$S' and nombre='$1'"; }
como $A "select app.fn_asignar_guardia('$R','$(G A)');" >/dev/null; como $A "select app.fn_asignar_guardia('$R','$(G B)');" >/dev/null
echo "  B: $(como $B "select app.fn_asignar_guardia('$R','$(G C)') is not null;") queda: $(q -c "select g.nombre from public.guardia_asignaciones a join public.guardias g on g.id=a.guardia_id where a.residente_id='$R' and a.anulado_en is null order by a.desde desc limit 1")"

echo "== 17 reintentos que duplican"
for i in 1 2; do como $A "select app.fn_alta_residente('Residente Repetido','R1','$(G A)');" >/dev/null; como $A "insert into public.suplencias_jefatura (unidad_id,servicio_id,personal_id,desde,hasta) values ('$U','$S','$D1',current_date+10,current_date+12);" >/dev/null; como $MA "select app.fn_alta_moderador('Moderador Repetido');" >/dev/null; done
echo "  residentes sin matrícula iguales: $(q -c "select count(*) from public.personal where servicio_id='$S' and nombre_completo='Residente Repetido'"); suplencias iguales: $(q -c "select count(*) from public.suplencias_jefatura where personal_id='$D1'"); moderadores iguales: $(q -c "select count(*) from public.personal where servicio_id='$S' and nombre_completo='Moderador Repetido'")"

