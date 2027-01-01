#!/usr/bin/env bash
# Prueba de «vaciar» (supabase/demo/vaciar-pacientes.sql) en una base LOCAL desechable:
#   A. Staging simulado con la demo sembrada (unidad A) y una segunda unidad (B) con pacientes
#      capturados «a mano» por las funciones de la app, más lo que cuelga de ellos (fotos de
#      ocupación, lecturas, archivo, avisos, vínculo de Telegram, entrega pedida). Luego:
#        1. una tabla sin clasificar con vaciar_estricto=1 detiene todo: rollback, nada cambia;
#        2. vaciar (no estricto: la tabla sin clasificar con estancia_id se vacía sola) deja en cero
#           toda tabla con llave de paciente y el historial operativo, y deja IDÉNTICO (mismas filas,
#           mismo contenido) todo lo que se conserva, en las dos unidades; la bitácora íntegra y
#           sin filas de las tablas vaciadas; guardas globales (999) en verde;
#        3. vaciar otra vez no cambia nada (idempotente).
#   B. Base nueva: simular → vaciar → sembrar (corrida nueva, sobre el piso vacío) → vaciar.
# Uso: scripts/probar-vaciar.sh   (BD_LOCAL, por omisión gestor_vaciar_prueba; PG* como bd-local.sh)
set -euo pipefail

RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
export BD_LOCAL="${BD_LOCAL:-gestor_vaciar_prueba}"
export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}"
export DEMO_VACIAR_ESTRICTO=1
sql() { psql -X -q -At -v ON_ERROR_STOP=1 -d "$BD_LOCAL" "$@"; }
falla() { echo "✗ $*" >&2; exit 1; }
REGISTRO="$(mktemp)"
trap 'rm -f "$REGISTRO"' EXIT

# Foto de una tabla: filas y huella de su contenido (todas las columnas, en orden fijo).
FOTO="create or replace function pg_temp.foto(t regclass) returns text language plpgsql as \$f\$
declare v text;
begin
  execute format('select count(*) || '':'' || coalesce(md5(string_agg(x::text, '','' order by x::text)), ''-'') from %s x', t)
    into v;
  return v;
end \$f\$;"
# Las tablas que se conservan (independiente del guion: si el guion vaciara una, la prueba lo ve).
CONSERVADAS="public.unidades public.servicios public.configuracion_servicio public.configuracion_historial
  public.personal public.jefes public.residentes public.rotaciones_residente public.medicos_base public.suplencias_jefatura public.ausentismos
  public.suplencias_guardia public.eventos_servicio public.fechas_sin_vacaciones public.reglas_residentes public.decisiones_r1
  public.asignaciones_semanales public.camas public.guardias public.guardia_rotaciones public.guardia_asignaciones
  public.cat_diagnosticos public.cat_cie9 public.cat_procedimientos public.cat_servicios_interconsulta public.estancia_esperada
  public.metas_tiempo public.preferencias_apariencia public.vistas_de_censo public.sesiones_dispositivo
  public.eventos_acceso public.telegram_entrantes privado.actividad_sesiones privado.codigos_vinculo_telegram
  privado.credenciales_webauthn privado.enlaces_acceso privado.instalaciones_cuenta privado.limites_intentos
  privado.personal_columnas_retiradas privado.pin_intentos privado.pines privado.recuperaciones_usadas
  privado.retos_webauthn privado.segundo_factor_sesiones privado.boletos_acceso
  privado.manejadores_webauthn privado.codigos_acceso auth.users"
# 0809: foto de perfil.
CONSERVADAS+=" public.fotos_perfil"
# 0808 · Acceso: transición desde los enlaces personales.
CONSERVADAS+=" privado.transicion_acceso"
# 0810 · Acceso: colegiada y moderador.
CONSERVADAS+=" privado.colegiada_anfitrion public.colegiada_miembros public.moderadores_colegiada"
# 0816 · Acceso: códigos por Telegram.
CONSERVADAS+=" privado.codigo_fallos privado.telefonos_personal public.envios_codigo"
# 0819 · Acceso: grupo «Proveedores».
CONSERVADAS+=" public.proveedores_miembros"
# 1003 · Acceso: registro con un enlace o un QR (enlace del servicio y solicitudes del personal).
CONSERVADAS+=" privado.invitaciones_registro privado.solicitudes_acceso"
# 0860 · Quirófano: el hospital (salas, turnos, servicios y reparto).
CONSERVADAS+=" public.servicios_hospital public.quirofano_unidad public.quirofano_turnos public.salas"
CONSERVADAS+=" public.sala_servicios_permitidos public.sala_semana_tipo public.sala_excepciones"
# 0870 · Quirófano: festivos de la unidad.
CONSERVADAS+=" public.festivos"
# 0981 · Quirófano: el ciclo de la colegiada.
CONSERVADAS+=" public.colegiada_juntas public.colegiada_pausas public.colegiada_ciclos"
# 0985 · Quirófano: asistentes de cada junta de la colegiada.
CONSERVADAS+=" public.colegiada_asistencias"
# 0990 · Quirófano: el directorio de la colegiada (sin pacientes).
CONSERVADAS+=" public.colegiada_personas"
# 1265 · Material: catálogo de claves.
CONSERVADAS+=" public.claves_material_nacional public.claves_material public.claves_equivalentes public.claves_material_propias"
# 1271 · Material: sistemas de osteosíntesis y juegos completos.
CONSERVADAS+=" public.juegos_material public.juego_claves public.sistemas_material public.sistema_renglones"
# 1268 · Material: proveedores y contratos.
CONSERVADAS+=" public.empresas_proveedoras public.contratos_material public.contrato_extensiones public.contrato_grupos public.contrato_claves"
# 1281 · Material: aviso de cambio de proveedor.
CONSERVADAS+=" public.material_cambios_proveedor"
# 1276 · Material: Excel del contrato y su cotejo.
CONSERVADAS+=" public.importaciones_contrato public.importacion_renglones public.contrato_discrepancias"
foto_conservadas() {
  local t salida=""
  for t in $CONSERVADAS; do salida+="$t=$(sql -c "$FOTO" -c "select pg_temp.foto('$t')")"$'\n'; done
  printf %s "$salida"
}
foto_todo() {
  sql -c "$FOTO" -c "select string_agg(n.nspname || '.' || c.relname || '=' || pg_temp.foto(c.oid), E'\n' order by 1)
                       from pg_class c join pg_namespace n on n.oid = c.relnamespace
                      where c.relkind = 'r' and n.nspname in ('public', 'privado', 'auditoria', 'app', 'auth')"
}

# ── A. Dos unidades, demo y captura a mano ──────────────────────────────────────
"$RAIZ/scripts/bd-local.sh" reiniciar >/dev/null 2>"$REGISTRO" || { cat "$REGISTRO"; falla "reiniciar la base"; }
DEMO_CORRIDA=1 "$RAIZ/scripts/demo.sh" simular
DEMO_CORRIDA=1 "$RAIZ/scripts/demo.sh" sembrar >/dev/null

sql <<'SQL'
-- Unidad B, instalada a mano (como las pruebas): su jefe captura por las funciones de la app.
do $$
declare
  v_jefe_b uuid := '5e3d0000-0000-4000-8000-0000000dbe01';
  v_usuario_b uuid := '5e3d0000-0000-4000-8000-0000000dbf01';
  v_usuario_a uuid := '5e3d0000-0000-4000-8000-0000000de001';
  v_sesion uuid := '5e3d0000-0000-4000-8000-0000000dbef1';
  v_guardias uuid[];
  v_estancia uuid;
  v_archivo uuid;
begin
  insert into public.unidades (id, nombre, zona_horaria)
  values ('5e3d0000-0000-4000-8000-0000000dba01', 'Hospital Vecino de Prueba', 'America/Mexico_City');
  insert into public.servicios (id, unidad_id, nombre, clave)
  values ('5e3d0000-0000-4000-8000-0000000dbb01', '5e3d0000-0000-4000-8000-0000000dba01', 'Ortopedia Vecina', 'ortopedia');
  insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  values ('5e3d0000-0000-4000-8000-0000000dbb01', '5e3d0000-0000-4000-8000-0000000dba01', 10, '{}');
  insert into auth.users (id, email, is_anonymous) values (v_usuario_b, 'jefe.vecino@ejemplo.invalid', false);
  insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
  values (v_jefe_b, '5e3d0000-0000-4000-8000-0000000dba01', '5e3d0000-0000-4000-8000-0000000dbb01', 'jefe',
          'Jefe Vecino de Prueba', v_usuario_b);

  -- Como el jefe B (segundo factor verificado en esta sesión).
  insert into privado.segundo_factor_sesiones (sesion_auth, user_id) values (v_sesion, v_usuario_b);
  perform set_config('request.jwt.claim.sub', v_usuario_b::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_usuario_b, 'session_id', v_sesion)::text, true);
  perform set_config('app.navegador', 'Prueba de vaciar (unidad B)', true);
  perform app.fn_alta_camas(array['1', '2', '3']);
  perform app.fn_alta_medico_base('Dra. Médica Vecina de Prueba', '22334455', 'matutino', true);
  v_guardias := app.fn_guardias_iniciar(array['A', 'B']);
  perform app.fn_alta_residente('Residente Vecino de Prueba', 'R1', v_guardias[1]);
  v_estancia := (app.fn_ingresar_paciente(
    p_clave_idempotencia => '5e3d0000-0000-4000-8000-0000000db101', p_nombre_completo => 'Paciente Vecino Uno',
    p_via_ingreso => 'urgencias', p_nss => '8811223344', p_agregado => '1M1970OR', p_cama => '1',
    p_ingreso_en => now() - interval '2 hours', p_diagnostico_cie10 => 'S72.0', p_lado => 'izquierdo',
    p_diagnostico_texto => 'Fractura de cuello femoral izquierdo',
    p_sin_alergias_conocidas => true) ->> 'estancia_id')::uuid;
  perform app.fn_ingresar_paciente(
    p_clave_idempotencia => '5e3d0000-0000-4000-8000-0000000db102', p_nombre_completo => 'Paciente Vecino Dos',
    p_via_ingreso => 'urgencias', p_nss => '8811223355', p_agregado => '1F1975OR', p_cama => '2',
    p_ingreso_en => now() - interval '1 hour', p_diagnostico_cie10 => 'S82.6', p_lado => 'derecho',
    p_diagnostico_texto => 'Fractura de tobillo derecho',
    p_sin_alergias_conocidas => true);
  perform app.fn_crear_pendiente(v_estancia, 'otro', 'Revisar la herida');
  perform app.fn_programar_directo(v_estancia);  -- 1509
  perform app.registrar_lectura('censo_impreso', '5e3d0000-0000-4000-8000-0000000dbb01', 'exportar');
  perform app.registrar_lectura('formato_impreso', v_estancia, 'exportar');
  v_archivo := (app.fn_reservar_archivo('otro', 'image/jpeg', 1000, 'estancia', v_estancia)).id;
  perform app.fn_pedir_entrega('Entreguen, por favor', gen_random_uuid());
  -- Avisos: uno de paciente (se va) y uno de dispositivo (se queda).
  perform app.fn_notificar('5e3d0000-0000-4000-8000-0000000dbb01', 'hb_posquirurgica_baja', 'atencion',
    'Hb baja · cama 1', 'prueba:hb:' || v_estancia, null, null, 'estancia', v_estancia);
  perform app.fn_notificar('5e3d0000-0000-4000-8000-0000000dbb01', 'dispositivo_nuevo', 'atencion',
    'Dispositivo nuevo', 'prueba:dispositivo', null, null, 'sesion_dispositivo', gen_random_uuid());
  -- Telegram: el vínculo de un paciente (se va) y el del jefe (se queda).
  insert into public.telegram_vinculos (chat_id, unidad_id, servicio_id, tipo, paciente_id, consentimiento_en)
  select 990001, e.unidad_id, e.servicio_id, 'paciente', e.paciente_id, now() from public.estancias e where e.id = v_estancia;
  insert into public.telegram_vinculos (chat_id, unidad_id, servicio_id, tipo, personal_id, consentimiento_en)
  values (990002, '5e3d0000-0000-4000-8000-0000000dba01', '5e3d0000-0000-4000-8000-0000000dbb01', 'personal', v_jefe_b, now());
  delete from privado.segundo_factor_sesiones where sesion_auth = v_sesion;

  -- Otro paciente a mano en la unidad A, como su jefe.
  insert into privado.segundo_factor_sesiones (sesion_auth, user_id) values (v_sesion, v_usuario_a);
  perform set_config('request.jwt.claim.sub', v_usuario_a::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_usuario_a, 'session_id', v_sesion)::text, true);
  v_estancia := (app.fn_ingresar_paciente(
    p_clave_idempotencia => '5e3d0000-0000-4000-8000-0000000da103', p_nombre_completo => 'Paciente Otro A Mano',
    p_via_ingreso => 'urgencias', p_nss => '9911223355', p_agregado => '1F1985OR',
    p_ingreso_en => now() - interval '3 hours', p_diagnostico_cie10 => 'S82.6', p_lado => 'izquierdo',
    p_diagnostico_texto => 'Fractura de tobillo izquierdo',
    p_sin_alergias_conocidas => true) ->> 'estancia_id')::uuid;
  perform app.fn_programar_directo(v_estancia);
  perform app.registrar_lectura('pendientes_de_hoy_impreso', (select id from public.servicios
                                where id <> '5e3d0000-0000-4000-8000-0000000dbb01'), 'exportar');
  delete from privado.segundo_factor_sesiones where sesion_auth = v_sesion;
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);

  -- Fotos diarias de ocupación de las dos unidades (la tarea programada).
  perform app.tomar_fotos_ocupacion();
  -- Y el censo congelado del día de cada servicio (historial de censos, 0680).
  perform app.tomar_censos_diarios();
  -- Y su exportación y una depuración registradas (0691), como las dejaría el jefe.
  insert into public.exportaciones_censos (unidad_id, servicio_id, personal_id, tipo, desde, hasta, copias,
                                          cubre_hasta)
  select c.unidad_id, c.servicio_id, p.id, 'dia', c.fecha, c.fecha, 1, c.tomado_en
    from public.censos_diarios c
    join lateral (select x.id from public.personal x where x.servicio_id = c.servicio_id
                   order by x.tipo = 'jefe' desc, x.id limit 1) p on true;
  insert into public.depuraciones_censos (unidad_id, servicio_id, personal_id, persona_nombre, tipo, desde, hasta,
                                          copias, bytes)
  select e.unidad_id, e.servicio_id, e.personal_id, 'Jefe de prueba', 'mes', date '2024-01-01', date '2024-01-31', 3, 1000
    from public.exportaciones_censos e;
end $$;
SQL
sql <<'SQL'
do $$
begin
  assert (select count(distinct unidad_id) from public.estancias where egreso_en is null) = 2, 'pacientes en las dos unidades';
  assert (select count(*) from public.estancias e join public.pacientes p on p.id = e.paciente_id
           where p.nss in ('9911223344', '9911223355', '8811223344', '8811223355')) = 4, 'los cuatro a mano';
  assert exists (select from public.fotos_ocupacion), 'fotos de ocupación';
  assert (select count(distinct unidad_id) from public.censos_diarios) = 2, 'censos del historial de las dos unidades';
  assert (select count(distinct unidad_id) from public.exportaciones_censos) = 2, 'exportaciones de las dos unidades';
  assert (select count(distinct unidad_id) from public.depuraciones_censos) = 2, 'depuraciones de las dos unidades';
  assert (select count(*) from auditoria.lecturas) >= 3, 'lecturas';
  assert exists (select from public.archivos), 'archivo';
  assert (select count(distinct unidad_id) from public.programaciones_directas) = 2, '«Programar sin protocolo quirúrgico» de las dos unidades';
  assert exists (select from public.entregas_pedidas), 'entrega pedida';
  assert (select count(*) from public.notificaciones) >= 2, 'avisos';
  assert (select count(*) from public.telegram_vinculos) = 2, 'vínculos';
  assert exists (select from public.pendientes where unidad_id = '5e3d0000-0000-4000-8000-0000000dba01'), 'pendiente de B';
  assert exists (select from public.rol_tratante), 'rol de tratantes';
end $$;
SQL
echo "✓ dos unidades con pacientes (demo y a mano) y lo que cuelga de ellos"

# 1. Tabla sin clasificar + modo estricto: se detiene, rollback.
sql -c "create table public.prueba_sin_clasificar (id uuid primary key default gen_random_uuid(), estancia_id uuid)" \
    -c "insert into public.prueba_sin_clasificar (estancia_id) select id from public.estancias limit 3"
antes="$(foto_todo)"
if DEMO_CORRIDA=2 "$RAIZ/scripts/demo.sh" vaciar >"$REGISTRO" 2>&1; then
  falla "vaciar estricto con una tabla sin clasificar debió detenerse"
fi
grep -q "Tabla sin clasificar en supabase/demo/vaciar-pacientes.sql: public.prueba_sin_clasificar" "$REGISTRO" ||
  { cat "$REGISTRO"; falla "no dijo qué tabla falta clasificar"; }
[[ "$(foto_todo)" == "$antes" ]] || falla "el vaciado rechazado cambió algo (no hubo rollback)"
echo "✓ tabla sin clasificar en modo estricto: se detiene y no cambia nada"

# Registro de cambios (1546): un cambio anotado en cada servicio. Al vaciar se va, y cambia la época.
sql -c "select app.anotar(unidad_id, id, 'paciente', gen_random_uuid()) from public.servicios" >/dev/null
# 2. Vaciar de verdad (no estricto: la tabla nueva con estancia_id se vacía por su llave).
conservadas_antes="$(foto_conservadas)"
bitacora_conservada_antes="$(sql -c "select count(*) from auditoria.cambios
  where tabla in ('public.personal', 'public.camas', 'public.guardias', 'public.residentes', 'public.medicos_base',
                  'public.configuracion_servicio', 'public.unidades', 'public.servicios')")"
DEMO_VACIAR_ESTRICTO=0 DEMO_CORRIDA=2 "$RAIZ/scripts/demo.sh" vaciar >"$REGISTRO" 2>&1 || { cat "$REGISTRO"; falla "vaciar falló"; }
grep -q "Tabla sin clasificar: public.prueba_sin_clasificar → se vacía" "$REGISTRO" || { cat "$REGISTRO"; falla "aviso de la tabla nueva"; }
grep -q "✓ piso vacío · 0 pacientes · 0 estancias · 0 pendientes · 2 servicios" "$REGISTRO" || { cat "$REGISTRO"; falla "resumen"; }
grep -qE "vaciar +public.estancias +[0-9]+ → 0 " "$REGISTRO" || { cat "$REGISTRO"; falla "conteo antes → después"; }
[[ "$(sql -c "select count(*) from public.prueba_sin_clasificar")" == 0 ]] || falla "la tabla nueva con estancia_id no se vació"
sql -c "drop table public.prueba_sin_clasificar"
[[ "$(foto_conservadas)" == "$conservadas_antes" ]] || {
  diff <(echo "$conservadas_antes") <(foto_conservadas) >&2 || true
  falla "cambió una tabla que se conserva"
}
sql <<SQL
do \$\$
declare r record; v_n bigint; v_malas text[] := '{}';
begin
  -- Toda tabla con llave de paciente, y el historial operativo, en cero (telegram_vinculos aparte).
  for r in
    select distinct n.nspname || '.' || c.relname as t
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      left join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
     where c.relkind = 'r' and n.nspname in ('public', 'privado', 'auditoria')
       and (a.attname in ('estancia_id', 'paciente_id', 'pendiente_id', 'cirugia_id')
            or n.nspname || '.' || c.relname in ('public.pacientes', 'public.estancias', 'public.entregas_guardia',
                 'public.acuses_entrega', 'public.entregas_pedidas', 'public.fotos_ocupacion', 'public.censos_diarios',
                 'public.exportaciones_censos', 'public.depuraciones_censos',
                 'public.pendientera_presencias', 'public.rol_tratante', 'public.turnos', 'public.turnos_jornadas',
                 'public.archivos', 'auditoria.lecturas', 'privado.tokens_recurso'))
       and n.nspname || '.' || c.relname <> 'public.telegram_vinculos'
  loop
    execute format('select count(*) from %s', r.t) into v_n;
    if v_n <> 0 then v_malas := v_malas || format('%s (%s)', r.t, v_n); end if;
  end loop;
  assert cardinality(v_malas) = 0, 'quedaron filas: ' || array_to_string(v_malas, ', ');
  -- Mezcladas: se fue lo de pacientes, se quedó lo demás.
  assert (select count(*) from public.telegram_vinculos) = 1
     and (select tipo::text from public.telegram_vinculos) = 'personal', 'vínculos de Telegram';
  assert not exists (select from public.notificaciones where recurso_tipo = 'estancia'), 'aviso de paciente';
  assert exists (select from public.notificaciones where tipo = 'dispositivo_nuevo'), 'aviso de dispositivo';
  -- Bitácora: nada de las tablas vaciadas; lo del personal, camas y configuración, completo.
  assert not exists (select from auditoria.cambios where tabla in ('public.pacientes', 'public.estancias',
                       'public.pendientes', 'public.laboratorios', 'public.entregas_pedidas', 'public.archivos')),
    'bitácora de pacientes';
  assert (select count(*) from auditoria.cambios
           where tabla in ('public.personal', 'public.camas', 'public.guardias', 'public.residentes', 'public.medicos_base',
                           'public.configuracion_servicio', 'public.unidades', 'public.servicios')) = $bitacora_conservada_antes,
    'se perdió bitácora de lo que se conserva';
  -- Registro de cambios: vacío, y con época nueva en todos los servicios (las pantallas leen todo).
  assert not exists (select from privado.registro_cambios), 'registro de cambios';
  assert (select count(*) from privado.registro_estado) = (select count(*) from public.servicios), 'época del registro';
  -- Las dos unidades conservan a su gente, sus camas y sus guardias.
  assert (select count(*) from public.personal where unidad_id = '5e3d0000-0000-4000-8000-0000000dba01') = 3, 'personal de B';
  assert (select count(*) from public.camas where unidad_id = '5e3d0000-0000-4000-8000-0000000dba01' and activa) = 3, 'camas de B';
  assert (select count(*) from public.residentes where matricula ~ '^998100') = 20, 'residentes de la demo';
  assert (select count(*) from public.medicos_base where matricula ~ '^998000') = 10, 'médicos de la demo';
  -- Disparadores encendidos y sin segundo factor inventado.
  assert not exists (select from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
                      where n.nspname in ('public', 'auditoria', 'privado') and not t.tgisinternal and t.tgenabled = 'D'),
    'disparador apagado';
  assert not exists (select from privado.segundo_factor_sesiones), 'segundo factor inventado';
  -- Cadenas íntegras (demo.sh ya lo comprobó; aquí también la global).
  assert auditoria.verificar_cadena(null) is null, 'cadena global';
  assert (select bool_and(auditoria.verificar_cadena(id) is null) from public.servicios), 'cadenas de servicio';
end \$\$;
SQL
sql -f "$RAIZ/supabase/tests/999_guardas_globales.sql" >/dev/null && echo "✓ guardas globales (999)"
echo "✓ vaciar: cero pacientes y su historial en las dos unidades; lo conservado, idéntico; bitácora íntegra"

# Lo que sigue funcionando sobre el piso vacío: la foto de ocupación (la tarea programada) y un
# ingreso nuevo con el rol de tratantes desde el principio. Se prueba y se deshace.
sql <<'SQL'
begin;
do $$
declare v_usuario uuid := '5e3d0000-0000-4000-8000-0000000dbf01'; v_sesion uuid := gen_random_uuid(); v_r jsonb;
begin
  perform app.tomar_fotos_ocupacion();
  assert (select bool_and(pacientes = 0) from public.fotos_ocupacion), 'foto del piso vacío';
  insert into privado.segundo_factor_sesiones (sesion_auth, user_id) values (v_sesion, v_usuario);
  perform set_config('request.jwt.claim.sub', v_usuario::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_usuario, 'session_id', v_sesion)::text, true);
  v_r := app.fn_ingresar_paciente(
    p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente Nuevo Tras Vaciar',
    p_via_ingreso => 'urgencias', p_nss => '8811229999', p_agregado => '1M1990OR', p_cama => '1',
    p_diagnostico_cie10 => 'S72.0', p_lado => 'derecho',
    p_diagnostico_texto => 'Fractura de cuello femoral derecho', p_sin_alergias_conocidas => true);
  assert (select count(*) from public.estancias) = 1, 'ingreso tras vaciar';
end $$;
rollback;
SQL
echo "✓ tras vaciar: la foto de ocupación cuenta 0 y se puede ingresar de nuevo"

# 3. Idempotente.
antes="$(foto_todo)"
DEMO_CORRIDA=3 "$RAIZ/scripts/demo.sh" vaciar >"$REGISTRO" 2>&1 || { cat "$REGISTRO"; falla "segundo vaciar"; }
[[ "$(foto_todo)" == "$antes" ]] || falla "el segundo vaciar cambió algo"
echo "✓ idempotente: vaciar otra vez no cambia nada"

# ── B. vaciar → sembrar → vaciar (una sola unidad, como staging) ────────────────
"$RAIZ/scripts/bd-local.sh" reiniciar >/dev/null 2>"$REGISTRO" || { cat "$REGISTRO"; falla "reiniciar la base"; }
DEMO_CORRIDA=1 "$RAIZ/scripts/demo.sh" simular
DEMO_CORRIDA=1 "$RAIZ/scripts/demo.sh" vaciar >"$REGISTRO" 2>&1 || { cat "$REGISTRO"; falla "vaciar la instalación simulada"; }
[[ "$(sql -c "select count(*) from public.estancias")" == 0 ]] || falla "quedó el paciente a mano"
DEMO_CORRIDA=15 "$RAIZ/scripts/demo.sh" sembrar >"$REGISTRO" 2>&1 || { cat "$REGISTRO"; falla "sembrar sobre el piso vacío"; }
sql <<'SQL'
do $$
declare v_demo int;
begin
  select count(*) into v_demo from public.estancias e join public.pacientes p on p.id = e.paciente_id
   where e.egreso_en is null and p.nss ~ '^99157[0-9]{5}$';
  assert v_demo between 43 and 51, 'internados de la demo sobre el piso vacío: ' || v_demo;
  assert (select count(*) from public.medicos_base where matricula ~ '^998000') = 10, 'médicos de la demo';
  assert (select count(*) from public.residentes where matricula ~ '^998100') = 20, 'residentes de la demo';
  assert exists (select from public.pendientes where estado = 'abierto'), 'pendientes';
  assert exists (select from public.valoraciones), 'valoraciones';
end $$;
SQL
echo "✓ sembrar sobre el piso vacío: la demo completa"
plantilla="$(sql -c "$FOTO" -c "select pg_temp.foto('public.personal') || pg_temp.foto('public.camas') || pg_temp.foto('public.guardias')")"
DEMO_CORRIDA=16 "$RAIZ/scripts/demo.sh" vaciar >"$REGISTRO" 2>&1 || { cat "$REGISTRO"; falla "vaciar la demo"; }
[[ "$(sql -c "select count(*) from public.estancias") $(sql -c "select count(*) from public.pendientes")" == "0 0" ]] ||
  falla "quedaron pacientes de la demo"
[[ "$(sql -c "$FOTO" -c "select pg_temp.foto('public.personal') || pg_temp.foto('public.camas') || pg_temp.foto('public.guardias')")" == "$plantilla" ]] ||
  falla "vaciar tocó personal, camas o guardias de la demo"
sql -f "$RAIZ/supabase/tests/999_guardas_globales.sql" >/dev/null
echo "✓ vaciar → sembrar → vaciar: piso vacío, plantilla de la demo intacta, guardas en verde"
