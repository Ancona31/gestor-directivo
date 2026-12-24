#!/usr/bin/env bash
# Pérdida de alergias con dos sesiones a la vez, datos ficticios, base local desechable.
set -euo pipefail
export PGHOST=localhost PGUSER=postgres PGPASSWORD=postgres PGDATABASE="${1:?base}"
q(){ psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }
u(){ q -c "select gen_random_uuid()"; }
U=$(u);S=$(u);DA=$(u);DB=$(u);RA=$(u);RB=$(u);M=$(u)
q >/dev/null <<SQL
begin;
insert into public.unidades(id,nombre) values('$U','Hospital ficticio');
insert into public.servicios(id,unidad_id,nombre,clave) values('$S','$U','Ortopedia ficticia','rep-${S:0:8}');
insert into public.configuracion_servicio(servicio_id,unidad_id) values('$S','$U');
insert into auth.users(id,is_anonymous) values('$DA',true),('$DB',true);
insert into public.personal(id,unidad_id,servicio_id,tipo,nombre_completo) values
 ('$M','$U','$S','medico_base','Médico Ficticio'),('$RA','$U','$S','residente','Residente A'),('$RB','$U','$S','residente','Residente B');
insert into public.medicos_base(personal_id,unidad_id,servicio_id,matricula,turno,orden_rol) values('$M','$U','$S','812345671',null,1);
insert into public.residentes(personal_id,unidad_id,servicio_id,grado) values('$RA','$U','$S','R2'),('$RB','$U','$S','R3');
commit;
SQL
T=$(q -c "select app.crear_enlace('$S','personal')")
for d in $DA $DB; do q -c "select (app.canjear_enlace('$T','$d','rep',null)).id" >/dev/null; done
q -c "update public.sesiones_dispositivo set personal_declarado_id=case auth_user_id when '$DA' then '$RA'::uuid else '$RB'::uuid end where servicio_id='$S'" >/dev/null 2>&1 || \
q -c "update public.sesiones_dispositivo set personal_declarado_id=case id when '$DA' then '$RA'::uuid else '$RB'::uuid end where servicio_id='$S'" >/dev/null
como(){ echo "set role authenticated; select set_config('request.jwt.claim.sub','$1',false) is null;"; }
paciente(){ # nombre, nss, cama
 { como $DA; echo "select app.fn_ingresar_paciente(gen_random_uuid(),'$1','urgencias',p_diagnostico_cie10=>'T14.2',p_nss=>'$2',p_agregado=>'1M1970OR',p_diagnostico_texto=>'Fractura',p_cama=>'$3',p_sin_contestar=>array['alergias'])->>'estancia_id';"; } | q | tail -1; }
quedo(){ q -c "select 'alergias='||coalesce(p.alergias::text,'NULL')||' sin_alergias_conocidas='||coalesce(p.sin_alergias_conocidas::text,'NULL') from pacientes p join estancias e on e.paciente_id=p.id where e.id='$1'"; }
guarda(){ { como $1; echo "begin; select app.fn_contestar_antecedente('$2','alergias',$3); select pg_sleep(${4:-0}); commit;"; } | psql -X -q -At 2>&1 | grep -v '^[tf]*$' | sed "s/^/   $5: /"; }
N=$((RANDOM%9000+1000))
echo "1) A la vez: A guarda Penicilina, B guarda Látex"
E=$(paciente "Paciente Uno" "111111$N" A1)
guarda $DA $E "array['Penicilina']" 0.6 "A" & sleep 0.2; guarda $DB $E "array['Látex']" 0 "B" & wait
echo "   queda: $(quedo $E)"
echo "2) A guarda Penicilina; B, con la hoja abierta desde antes, toca «Sin alergias conocidas»"
E2=$(paciente "Paciente Dos" "222222$N" A2)
guarda $DA $E2 "array['Penicilina']" 0 "A"; guarda $DB $E2 "'{}'::text[]" 0 "B"
echo "   queda: $(quedo $E2)"
echo "3) Lo que la bitácora ya sabe (quién y cuándo), del paciente Uno"
q -c "select '   '||coalesce(pe.nombre_completo,'?')||' · '||(c.antes->>'alergias')||' → '||(c.despues->>'alergias')||' · hora '||(c.ocurrido_en is not null) from auditoria.cambios c left join personal pe on pe.id=c.personal_declarado_id where c.tabla='public.pacientes' and c.operacion='U' and 'alergias'=any(c.campos) and c.registro_id=(select paciente_id from estancias where id='$E') order by c.id"
