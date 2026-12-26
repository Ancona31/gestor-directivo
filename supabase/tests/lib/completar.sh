# Para las pruebas de completar y deshacer (supabase/tests/1360_*.sh): dos hospitales, sus personas y cómo guardan, cada
# una con su conexión, como `authenticated`. Se carga con «source». Ids al azar, que se borran al terminar. Todo inventado.
export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}" PGDATABASE="${BD_LOCAL:-gestor_local}"

q() { psql -X -q -At -v ON_ERROR_STOP=1 -v VERBOSITY=verbose "$@"; }
TMP="$(mktemp -d)"
fallas=0
read -r UA SA UB SB ANA BETO CARLA P_ANA P_BETO P_CARLA BASE P_BASE ANA2 BASE2 P_BASE2 JEFE P_JEFE <<<"$(q -c \
  "select string_agg(gen_random_uuid()::text, ' ') from generate_series(1, 17)")"

limpiar() {
  local salida=$?
  q <<SQL >/dev/null 2>&1 || true
set session_replication_role = replica;
delete from auditoria.cambios where cadena_id in ('$SA', '$SB');
delete from auditoria.cadenas where cadena_id in ('$SA', '$SB');
SQL
  if ! q -v unidades="$UA,$UB" -f "$(dirname "${BASH_SOURCE[0]}")/barrer_unidades.sql" >/dev/null 2>"$TMP/barrido"; then
    echo "  ✗ limpieza: $(grep -m1 -oE 'Quedaron.*|ERROR.*' "$TMP/barrido")"
    salida=1
  fi
  q -c "delete from auth.users where id in ('$ANA', '$BETO', '$CARLA', '$BASE', '$ANA2', '$BASE2', '$JEFE')" >/dev/null || salida=1
  rm -rf "$TMP"
  exit "$salida"
}
trap limpiar EXIT

q <<SQL >/dev/null
begin;
insert into public.unidades (id, nombre) values ('$UA', 'Hospital completar A'), ('$UB', 'Hospital completar B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('$SA', '$UA', 'Ortopedia', 'ortopedia'), ('$SB', '$UB', 'Ortopedia', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id) values ('$SA', '$UA'), ('$SB', '$UB');
insert into auth.users (id, is_anonymous) values ('$ANA', true), ('$BETO', true), ('$CARLA', true), ('$BASE', true),
  ('$ANA2', true), ('$BASE2', true), ('$JEFE', false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('$P_ANA', '$UA', '$SA', 'residente', 'Ana Ficticia'), ('$P_BETO', '$UA', '$SA', 'residente', 'Beto Ficticio'),
  ('$P_CARLA', '$UB', '$SB', 'residente', 'Carla Vecina'),
  ('$P_BASE', '$UA', '$SA', 'medico_base', 'Berta Ficticia'),
  ('$P_BASE2', '$UA', '$SA', 'medico_base', 'Bruno Ficticio');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
  values ('$P_JEFE', '$UA', '$SA', 'jefe', 'Julia Ficticia', '$JEFE');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  ('$P_ANA', '$UA', '$SA', 'R2'), ('$P_BETO', '$UA', '$SA', 'R3'), ('$P_CARLA', '$UB', '$SB', 'R1');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
  values ('$P_BASE', '$UA', '$SA', '99134601', 'matutino', 1), ('$P_BASE2', '$UA', '$SA', '99134602', 'vespertino', 2);
insert into public.sesiones_dispositivo
    (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, compartida, origen, recordado) values
  ('$ANA', '$SA', '$UA', 'personal', '$P_ANA', true, false, 'pin', true),
  ('$BETO', '$SA', '$UA', 'personal', '$P_BETO', true, false, 'pin', true),
  ('$CARLA', '$SB', '$UB', 'personal', '$P_CARLA', true, false, 'pin', true),
  ('$BASE', '$SA', '$UA', 'personal', '$P_BASE', true, false, 'pin', true),
  ('$ANA2', '$SA', '$UA', 'personal', '$P_ANA', true, false, 'pin', true),
  ('$BASE2', '$SA', '$UA', 'personal', '$P_BASE2', true, false, 'pin', true);
commit;
SQL

como() {
  echo "set role authenticated;
        select set_config('request.jwt.claim.sub', '$1', false),
               set_config('request.jwt.claims', '{\"session_id\": \"' || gen_random_uuid() || '\"}', false) \\g /dev/null"
}
guarda() { { como "$1"; echo "select $2;"; } | q; }
pide() { { como "$1"; echo "select $2;"; } | q 2>&1 || true; } # contesta la respuesta o el rechazo
a_la_vez() { # persona guardado persona guardado → SEGUNDA: lo que se le contestó a la segunda
  { como "$1"; echo "begin; select $2; select pg_sleep(0.8); commit;"; } | PGAPPNAME="com-$SA" q >"$TMP/primera" &
  local primero=$! i
  for i in $(seq 60); do
    [[ "$(q -c "select count(*) from pg_stat_activity where application_name = 'com-$SA' and query ~ 'pg_sleep'")" == 1 ]] && break
    sleep 0.02
  done
  SEGUNDA="$(pide "$3" "$4")"
  wait "$primero"
}
N=0
clave() { q -c "select gen_random_uuid()"; }
es() { # qué, lo que hay, lo esperado
  if [[ "$2" == "$3" ]]; then echo "  ✓ $1"; else echo "  ✗ $1: «$2», no «$3»"; fallas=1; fi
}
dice() { # qué, texto, patrón
  if grep -qE "$3" <<<"$2"; then echo "  ✓ $1"; else echo "  ✗ $1: $2"; fallas=1; fi
}

ingresa() { # persona nss → E
  E="$(guarda "$1" "app.fn_ingresar_paciente(gen_random_uuid(), 'Paciente Ficticio $2', 'urgencias',
    p_nss => '94111000$2', p_agregado => '1M2000OR', p_diagnostico_cie10 => 'T14.2',
    p_diagnostico_texto => 'Fractura de prueba', p_requiere_protocolo => false) ->> 'estancia_id'")"
}
N=0
nuevo() { # [persona] [tipo] → P: un pendiente
  N=$((N + 1))
  P="$(guarda "${1:-$ANA}" "(app.fn_crear_pendiente('$E', '${2:-otro}', 'Avisar al familiar $N')).id")"
}
hecho() { echo "app.fn_resolver_pendiente('${1:-$P}')"; }
deshaz() { echo "app.fn_deshacer_pendiente('${1:-$P}', '${2:-$(clave)}')"; }
asigna() { echo "app.fn_asignar_pendiente('$P', '$1', gen_random_uuid())"; }
nota() { echo "app.fn_agregar_resultado_pendiente('$P', 'Se habló con la hija', gen_random_uuid())"; }
# La cadena del pendiente, de la primera fila a la última: «resuelto Ana, abierto».
cadena() {
  q -c "with recursive c as (select x.*, 1 as n from public.pendientes x where x.id = '$P'
          union all select x.*, c.n + 1 from public.pendientes x join c on x.anterior_id = c.id)
        select string_agg(concat_ws(' ', c.estado, split_part(m.nombre_completo, ' ', 1)), ', ' order by c.n)
          from c left join public.personal m on m.id = c.cerrado_por"
}
vigente() { q -c "select x.id from public.pendientes x where x.anterior_id = '$P'"; }
lo_tiene() {
  q -c "select coalesce(string_agg(split_part(m.nombre_completo, ' ', 1), ','), 'nadie') from public.pendiente_asignaciones a
          join public.personal m on m.id = a.asignada_a where a.pendiente_id = '$1' and a.retirada_en is null"
}

PACIENTE=10
otro_paciente() { PACIENTE=$((PACIENTE + 1)); ingresa "$ANA" "$PACIENTE"; }
labs() { # estudios(json) [más datos] → P: «Laboratorio» escrito, ya pedido
  N=$((N + 1))
  P="$(guarda "$ANA" "(app.fn_crear_pendiente('$E', 'lab_especial', 'Laboratorio $N',
    '{\"escrito\": true, \"estudios\": $1}'::jsonb || '${2:-{\}}'::jsonb)).id")"
  guarda "$ANA" "app.fn_pendiente_solicitar('$P', gen_random_uuid())" >/dev/null
}
captura() { # persona valores(json) [pendiente] → B: su captura
  B="$(guarda "$1" "app.fn_capturar_bateria('$E', now(), gen_random_uuid(), '$2'${3:+, p_pendiente => '$3'}) ->> 'bateria_id'")"
}
sin_captura() { echo "app.fn_deshacer_bateria('$1')"; }
subida() { # persona reserva → A: el archivo, ya subido
  A="$(guarda "$1" "$2 ->> 'archivo_id'")"
  q -c "insert into storage.objects (bucket_id, name, metadata)
    select a.bucket, a.ruta, jsonb_build_object('size', a.bytes, 'mimetype', a.mime) from public.archivos a where a.id = '$A'" >/dev/null
  { como "$1" | sed 's/^set role authenticated;//'; echo "select app.fn_confirmar_archivo('$A', sha256('$A'));"; } | q >/dev/null
}
foto() { # persona pendiente
  subida "$1" "app.fn_reservar_adjunto('$E', 'documento', 'application/pdf', 50000, p_titulo => 'Evidencia', p_paginas => 1, p_pendiente => '$2')"
}
hoja() { subida "$1" "app.fn_reservar_hoja_laboratorio('$2', 50000, 1)"; }
vivos() { # captura → cuántos de sus números siguen valiendo
  q -c "select count(*) from public.laboratorios where bateria_id = '$1' and anulado_en is null"
}
viva() { q -c "select anulado_en is null from public.archivos where id = '$1'"; }
capturados() { q -c "select coalesce((select string_agg(k, ',' order by k) from jsonb_object_keys(coalesce(datos -> 'capturados', '{}')) k), 'nada')
  from public.pendientes where id = '$1'"; }
corregir() { # el «Corregir Hb» abierto: su id
  q -c "select id from public.pendientes where estancia_id = '$E' and estado = 'abierto' and datos ? 'lab_grave'"
}
# Lo que «Deshacer» conserva: quién lo pidió, cuándo, si es del jefe, la guardia, la foto exigida, a quién y si es prioritario.
lo_mismo() {
  q -c "select concat_ws(' | ', x.creado_por, x.creado_en, x.nacio_en, x.del_jefe, x.guardia_dia, x.guardia_id,
      x.datos -> 'exige_foto',
      (select string_agg(a.asignada_a || ' ' || a.asignada_por || ' ' || a.origen || ' ' || a.asignada_en, ',') from public.pendiente_asignaciones a
        where a.pendiente_id = x.id and a.retirada_en is null),
      (select string_agg(r.marcada_por || ' ' || r.marcada_en, ',') from public.pendiente_prioridades r
        where r.pendiente_id = x.id and r.retirada_en is null)) from public.pendientes x where x.id = '$1'"
}

