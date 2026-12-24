#!/usr/bin/env bash
# Material: guardados que pisan. Datos ficticios; se borran al terminar. Cada llamada es otra conexión, como `authenticated`.
set -euo pipefail
export PGHOST=localhost PGUSER=postgres PGPASSWORD=postgres PGDATABASE="${BD_LOCAL:-base_f1_material}"
RAIZ=/home/user/gestor-directivo
q() { psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }
qt() { psql -X -q -At -v VERBOSITY=verbose 2>&1 | grep -E '^R:|ERROR' | sed 's/^R://' | cut -c1-170 || true; }
u() { q -c "select gen_random_uuid()"; }
TMP="$(mktemp -d)"
U=$(u); S=$(u); J1=$(u); J2=$(u); C1=$(u); C2=$(u); R1=$(u); R2=$(u); D1=$(u); D2=$(u); V1=$(u); V2=$(u); W1=$(u); W2=$(u)
limpiar() {
  q -c "delete from auditoria.cambios where cadena_id='$S'" -c "delete from auditoria.cadenas where cadena_id='$S'" >/dev/null 2>&1 || true
  q -v unidades="$U" -f $RAIZ/supabase/tests/lib/barrer_unidades.sql >/dev/null 2>"$TMP/b" || cat "$TMP/b"
  q -c "delete from auth.users where id in ('$C1','$C2','$D1','$D2','$W1','$W2')" >/dev/null 2>&1 || true
  rm -rf "$TMP"
}
trap limpiar EXIT
q <<SQL >/dev/null
begin;
insert into public.unidades (id,nombre,zona_horaria) values ('$U','Hospital repro material ${U:0:8}','America/Mexico_City');
insert into public.servicios (id,unidad_id,nombre,clave) values ('$S','$U','Ortopedia','ortopedia');
insert into public.configuracion_servicio (servicio_id,unidad_id,camas_censables,banderas) values ('$S','$U',40,'{}');
insert into auth.users (id,is_anonymous) values ('$C1',false),('$C2',false),('$D1',true),('$D2',true),('$W1',true),('$W2',true);
insert into public.personal (id,unidad_id,servicio_id,tipo,nombre_completo,auth_user_id) values
 ('$J1','$U','$S','jefe','Jefa A','$C1'),('$J2','$U','$S','jefe','Jefe B','$C2'),
 ('$R1','$U','$S','residente','Residente A',null),('$R2','$U','$S','residente','Residente B',null),
 ('$V1','$U','$S','proveedor','Proveedor A',null),('$V2','$U','$S','proveedor','Proveedor B',null);
insert into public.residentes (personal_id,unidad_id,servicio_id,grado) values ('$R1','$U','$S','R2'),('$R2','$U','$S','R3');
insert into public.proveedores_miembros (personal_id,unidad_id,servicio_id,empresa_nombre) values ('$V1','$U','$S','Ficticia'),('$V2','$U','$S','Ficticia');
insert into public.sesiones_dispositivo (id,servicio_id,unidad_id,ambito,personal_declarado_id,nombre_fijo,compartida,origen,recordado) values
 ('$D1','$S','$U','personal','$R1',true,false,'pin',true),('$D2','$S','$U','personal','$R2',true,false,'pin',true),
 ('$W1','$S','$U','proveedor','$V1',true,false,'pin',true),('$W2','$S','$U','proveedor','$V2',true,false,'pin',true);
commit;
SQL
# como <cuenta|equipo> <<< sql   (cada «select 'R:'||…» se imprime)
como() { { echo "set role authenticated; select set_config('request.jwt.claim.sub','$1',false) is null, set_config('request.jwt.claims','{\"session_id\":\"'||gen_random_uuid()||'\"}',false) is null;"; cat; } | qt; }
K1=060.725.1642; K2=060.899.0305; K3=060.211.1718; K4=060.899.0370
val() { q -c "$1"; }
ingresar() { como "$D1" <<SQL
create temp table e as select (app.fn_ingresar_paciente(gen_random_uuid(),'Paciente $1','urgencias','$1','1M2000OR','T14.2','Fractura de prueba',
 p_ingreso_en=>now()-interval '1 day',p_comorbilidades=>'{}',p_sin_alergias_conocidas=>true,p_anticoagulante=>false,p_requiere_protocolo=>true)->>'estancia_id')::uuid as id;
select app.fn_capturar_laboratorios(id,13,12,250000,100,null,now()-interval '1 hour','prequirurgico',null,gen_random_uuid()) is null from e;
select app.fn_resolver_pendiente(p.id,'Ya está') is null from public.pendientes p,e where p.estancia_id=e.id and p.estado='abierto' and p.tipo in ('ecg','rx_torax','rx_lesion');
select app.fn_capturar_valoracion(id,'vpa','apto',(now() at time zone 'America/Mexico_City')::date,null,null,gen_random_uuid(),null) is null from e;
select 'R:'||id from e;
SQL
}
est() { val "select 'requiere='||coalesce(e.requiere_material::text,'nulo')||' por '||coalesce(p.nombre_completo,'-')||'; pendientes='||coalesce((select string_agg(x.estado||'/'||coalesce(x.cierre_decision::text,'-'),',') from public.pendientes x where x.estancia_id=e.id and x.tipo='material_osteosintesis'),'ninguno')||'; pedidos vivos='||(select count(*) from public.solicitudes_material m where m.estancia_id=e.id and m.anulada_en is null) from public.estancias e left join public.personal p on p.id=e.requiere_material_por where e.id='$1'"; }
pedir() { echo "select 'R:'||(app.fn_pedir_material(null,'$1','[{\"renglones\":[{\"tipo\":\"pieza\",\"clave\":\"$2\"}]}]',$3,$4,$5)->>'version');"; }

echo "1) «Sí» de B borrado por el «No requiere» de A (pantalla vieja: sin contestar)"
E1=$(ingresar 9000000011)
como "$D2" <<<"select 'R:B contesta Sí: '||(app.fn_contestar_material('$E1',true)->>'requiere');"
echo "   $(est $E1)"
como "$C1" <<<"select 'R:A (jefa) toca No requiere: '||(app.fn_material_no_requiere('$E1')->>'estado');"
echo "   $(est $E1)"
echo "1b) lo mismo entre residentes, por fn_contestar_material (protocolo / ¿requiere cirugía?)"
E2=$(ingresar 9000000029); v0=$(val "select version from public.estancias where id='$E2'")
como "$D1" <<<"select 'R:A contesta Sí: '||(app.fn_contestar_material('$E2',true)->>'requiere');"
como "$D2" <<<"select 'R:B contesta No: '||(app.fn_contestar_material('$E2',false)->>'requiere');"
echo "   $(est $E2); versión de estancia $v0 → $(val "select version from public.estancias where id='$E2'")"
echo "1c) el «No» viejo después de un pedido completo"
E3=$(ingresar 9000000037)
echo "   A pide, versión $(como "$D1" <<<"$(pedir $E3 $K1 null null null)")"
como "$D2" <<<"select 'R:B contesta No: '||(app.fn_contestar_material('$E3',false)->>'requiere');"
echo "   $(est $E3)"

echo "2) Pedido: dos lo abren sin pedido; misma clave; y uno viejo"
E4=$(ingresar 9000000045); KA=$(u)
echo "   A pide: versión $(como "$D1" <<<"$(pedir $E4 $K1 null null "'$KA'")")"
echo "   A reintenta con su clave: $(como "$D1" <<<"$(pedir $E4 $K1 null null "'$KA'")")"
echo "   B, con la pantalla vacía: $(como "$D2" <<<"$(pedir $E4 $K2 null null "'$(u)'")")"

como "$C1" <<<"select app.fn_estrenar_quirofano() is null;"
SH=$(val "select id from public.servicios_hospital where unidad_id='$U' and servicio_argus_id='$S' and quitado_en is null")
SALA=$(como "$C1" <<<"select 'R:'||app.fn_guardar_sala(null,jsonb_build_object('nombre','Sala 1','turnos',jsonb_build_array('matutino','vespertino','nocturno'),'opera_fin_de_semana',true,'fija','$SH'),null);")
contrato() { como "$C1" <<SQL
with h as (select (now() at time zone 'America/Mexico_City')::date d)
select 'R:'||c.contrato_id from h, app.fn_agregar_contrato_material(null,'{"nombre":"$1"}',jsonb_build_object('numero','LP-REPRO-$1','anio',extract(year from d)::int,'vigente_desde',d-100,'vigente_hasta',d+100),'$2') c;
SQL
}
CT=$(contrato Ficticia "[{\"nombre\":\"Grupo uno\",\"claves\":[\"$K1\",\"$K2\"]},{\"nombre\":\"Grupo dos\",\"claves\":[]}]")
EMP=$(val "select empresa_id from public.contratos_material where id='$CT'")
echo "   reintento de «Agregar contrato» tras perder la respuesta: $(contrato Ficticia '[]')"

echo "3) Dos personas de la misma empresa contestan el mismo pedido (a la vez)"
val "update public.proveedores_miembros set referencia_externa='$EMP' where servicio_id='$S'" >/dev/null
E5=$(ingresar 9000000052)
como "$D1" <<<"$(pedir $E5 $K1 null null null)" >/dev/null
CIR=$(como "$C1" <<SQL
select app.fn_programar(null,'$E5','$SALA',(((now() at time zone 'America/Mexico_City')::date+3)::timestamp+interval '8 hours') at time zone 'America/Mexico_City',30,p_procedimiento_cie9=>'79.36',p_procedimiento_texto=>'RAFI',p_diagnostico_cie10=>'S82.2',p_diagnostico_texto=>'Fractura') is null;
select 'R:'||id from public.cirugias where estancia_id='$E5' and estado='programada';
SQL
)
SOL=$(val "select id from public.solicitudes_material where estancia_id='$E5' and anulada_en is null")
KS=$(val "select id from public.solicitud_material_claves where solicitud_id='$SOL'"); FE=$(val "select (now() at time zone 'America/Mexico_City')::date+3")
vsol() { val "select version from public.solicitudes_material where id='$SOL'"; }
VJ=$(vsol)
{ echo "begin; select 'R:B dice no tengo: '||(app.fn_responder_material('$SOL','$FE','{}','{$KS}','No llega a tiempo')->>'estado'); select pg_sleep(1); commit;" | como "$W2"; } & sleep 0.4
como "$W1" <<<"select 'R:A (abrió antes) dice tengo todo: '||(app.fn_responder_material('$SOL','$FE','{$KS}','{}',null)->>'estado');"; wait
echo "   queda: $(val "select estado||'; nota='||coalesce(nota,'(borrada)') from public.solicitud_material_claves where id='$KS'"); solicitud $(val "select estado from public.solicitudes_material where id='$SOL'")"
echo "3b) La jefa, con el pedido abierto desde antes, solo cambia Observaciones (rechazo de más)"
echo "   versión vista $VJ, hoy $(vsol): $(como "$C1" <<<"$(pedir $E5 $K1 "'Traer motor'" $VJ null)")"
echo "3c) Marca a mano: dos jefes con la misma versión"
OP=$(val "select id from public.solicitud_material_opciones where solicitud_id='$SOL' and anulada_en is null"); VJ=$(vsol)
for x in "$C1 sin_existencia" "$C2 confirmada"; do set -- $x; echo "   $2: $(como "$1" <<<"select 'R:'||(app.fn_marcar_opcion_material('$OP','$2',$VJ)->>'estado');")"; done

echo "4) Material usado: A anota la placa, B los tornillos, los dos desde vacío"
val "update public.programaciones_quirofano set fecha=(now() at time zone 'America/Mexico_City')::date where cirugia_id='$CIR'" >/dev/null
KU=$(u)
usar() { echo "select 'R:versión '||(app.fn_guardar_material_usado('$CIR','{\"renglones\":[{\"clave\":\"$1\",\"cantidad\":1}]}',null,'$2')->>'version');"; }
echo "   A: $(como "$D1" <<<"$(usar $K1 $KU)"); A reintenta: $(como "$D1" <<<"$(usar $K1 $KU)"); B: $(como "$D2" <<<"$(usar $K2 $(u))")"

echo "5) Equivalencia de claves"
como "$C1" <<<"select app.fn_marcar_equivalencia('$K1','$K2','distinta') is null;"
como "$C2" <<<"select app.fn_marcar_equivalencia('$K1','$K2','misma') is null;"
echo "   A dijo distinta, B (sin verlo) misma → $(val "select veredicto from public.claves_equivalentes where servicio_id='$S'")"
eq() { como "$1" <<<"select app.fn_marcar_equivalencia('$K1','$K3','$2') is null;"; }
eq "$C1" misma; eq "$C2" distinta; eq "$C2" misma; eq "$C1" distinta
echo "   A dijo misma, B la quitó y la volvió a poner, A toca «Deshacer» → $(val "select veredicto from public.claves_equivalentes where servicio_id='$S' and '$K3' in (clave_a,clave_b)")"

echo "6) Ligar una persona a una empresa"
CT2=$(contrato Segunda '[]'); EMP2=$(val "select empresa_id from public.contratos_material where id='$CT2'")
CT3=$(contrato Tercera '[]'); EMP3=$(val "select empresa_id from public.contratos_material where id='$CT3'")
como "$C1" <<<"select app.fn_cambiar_datos_proveedor('$V2',null,null,'$EMP2') is null;"
como "$C2" <<<"select app.fn_cambiar_datos_proveedor('$V2',null,null,'$EMP3') is null;"
echo "   A → Segunda, B (veía Ficticia) → Tercera; queda: $(val "select e.nombre from public.proveedores_miembros m join public.empresas_proveedoras e on e.id=m.referencia_externa where m.personal_id='$V2'"), sin rechazo"

echo "7) Lo que manda la pantalla: borrador viejo CON la versión recién leída (la versión no protege)"
ve() { val "select version from public.empresas_proveedoras where id='$EMP'"; }
como "$C2" <<<"select 'R:B pone teléfono, versión '||app.fn_guardar_empresa_proveedora('$EMP','Ficticia',null,'999 111 2222',null,$(ve));"
como "$C1" <<<"select 'R:A cambia contacto con sus datos viejos, versión '||app.fn_guardar_empresa_proveedora('$EMP','Ficticia','Contacto A',null,null,$(ve));"
echo "   empresa: $(val "select 'contacto='||coalesce(contacto,'-')||' teléfono='||coalesce(telefono,'(borrado)') from public.empresas_proveedoras where id='$EMP'")"
SIS=$(como "$C1" <<<"select 'R:'||app.fn_guardar_sistema_material(null,'Sistema repro','cadera',null,'[{\"tipo\":\"pieza\",\"clave\":\"$K1\"}]','{}',null);")
vs() { val "select version from public.sistemas_material where id='$SIS'"; }
V0=$(vs)
como "$C2" <<<"select app.fn_guardar_sistema_material('$SIS','Sistema repro','cadera',null,'[{\"tipo\":\"pieza\",\"clave\":\"$K1\"},{\"tipo\":\"pieza\",\"clave\":\"$K3\"}]','{}',$V0) is null;"
GA() { echo "select 'R:guardado '||(app.fn_guardar_sistema_material('$SIS','Sistema repro','cadera','uso de A','[{\"tipo\":\"pieza\",\"clave\":\"$K1\"}]','{}',$1) is not null);"; }
echo "   sistema: B agregó $K3. A guarda (versión vieja): $(como "$C1" <<<"$(GA $V0)")"
echo "   A vuelve a tocar Guardar (versión releída): $(como "$C1" <<<"$(GA $(vs))"); piezas: $(val "select string_agg(clave,',') from public.sistema_renglones where sistema_id='$SIS' and activo")"
JU=$(como "$C1" <<<"select 'R:'||app.fn_guardar_juego_material(null,'Juego repro',array['$K1'],null);")
vj() { val "select version from public.juegos_material where id='$JU'"; }
como "$C2" <<<"select app.fn_guardar_juego_material('$JU','Juego repro',array['$K1','$K2'],$(vj)) is null;"
como "$C1" <<<"select app.fn_guardar_juego_material('$JU','Juego repro A',array['$K1'],$(vj)) is null;"
echo "   juego: B agregó $K2; tras guardar A: $(val "select string_agg(clave,',') from public.juego_claves where juego_id='$JU' and activo")"
F=$(val "select id from public.contrato_claves where contrato_id='$CT' and clave='$K1'"); vf() { val "select version from public.contrato_claves where id='$F'"; }
como "$C1" <<<"select app.fn_poner_precio_contrato('$F',100,$(vf)) is null;"
como "$C2" <<<"select app.fn_poner_precio_contrato('$F',250,$(vf)) is null;"
como "$C1" <<<"select app.fn_poner_precio_contrato('$F',100,$(vf)) is null;"
echo "   precio: era 100, B puso 250; tras salir A del campo que aún dice 100: $(val "select precio_unitario from public.contrato_claves where id='$F'")"

echo "8) Extensión: reintento por mala señal"
for i in 1 2; do como "$C1" <<<"select app.fn_anotar_extension_contrato('$CT',(now() at time zone 'America/Mexico_City')::date,400000,'Oficio 1') is null;"; done
echo "   filas: $(val "select count(*)||', suma '||sum(monto) from public.contrato_extensiones where contrato_id='$CT' and activo")"

echo "9) Rechazos de más (datos distintos)"
vc() { val "select version from public.contratos_material where id='$CT'"; }
VC=$(vc); VF=$(vf); G2=$(val "select id from public.contrato_grupos where contrato_id='$CT' and nombre='Grupo dos'")
echo "   B mueve la clave de grupo: $(como "$C2" <<<"select 'R:versión del contrato '||app.fn_mover_clave_contrato('$F','$G2',$VC);")"
echo "   A pone el precio de esa clave: $(como "$C1" <<<"select 'R:'||app.fn_poner_precio_contrato('$F',300,$VF);")"
echo "   A cambia la partida: $(como "$C1" <<<"select 'R:'||app.fn_guardar_contrato_material(id,numero,anio,vigente_desde,vigente_hasta,'Partida 3',null,null,$VC) from public.contratos_material where id='$CT';")"
como "$C2" <<<"select app.fn_editar_clave_material('$K3',null,array['Apodo B'],false,0) is null;"
echo "   clave: B agregó otro nombre; A cambia el nombre corto: $(como "$C1" <<<"select 'R:'||app.fn_editar_clave_material('$K3','Clavo repro',null,false,0);")"
echo "10) «Impresa» después de cambiar el pedido"
como "$D1" <<<"select app.fn_marcar_vale_impreso(null,'$E4') is null;"
como "$D1" <<<"$(pedir $E4 $K2 null "(app.pedido_material(null,'$E4')->>'version')::int" null)" >/dev/null
echo "   el pedido ya lleva $K2 y dice impreso: $(como "$D1" <<<"select 'R:'||((app.pedido_material(null,'$E4')->>'impreso_en') is not null);")"
