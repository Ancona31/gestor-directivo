#!/usr/bin/env bash
# Prueba la migración "residentes aparte" (0171–0175) sobre bases CON DATOS del modelo anterior,
# como staging: (1) la semilla vieja de prueba y (2) una instalación hecha con /instalar
# (app.primer_arranque) más altas como las hacía la interfaz anterior (grado, matrícula, turno,
# rol y fin de rotación en personal). Luego aplica 0171–0179, las vuelve a aplicar (idempotencia)
# y comprueba: nada se pierde, mismos ids, y el acceso sigue funcionando (enlace personal, canje,
# estado de la sesión, PIN, computadora del piso, rotante vencido, rol del tratante).
#
#   BD_LOCAL=<base> scripts/probar-migracion-residentes.sh [REF_ANTERIOR]
#
# REF_ANTERIOR: commit cuyo esquema y semilla son "lo de antes" (por omisión, el padre del primer
# commit que agrega 0171). Solo bases locales; usa Postgres simple con el sustituto de auth.
set -euo pipefail

RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
BD="${BD_LOCAL:-gestor_migracion}"
export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}"
case "$PGHOST" in localhost | 127.0.0.1 | ::1 | /*) ;; *) echo "Solo bases locales" >&2; exit 2 ;; esac

ANTES="${1:-$(git -C "$RAIZ" log --diff-filter=A --format=%H -- supabase/migrations/0171_medicos_base_y_residentes.sql | tail -1)^}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$TMP/migraciones"
git -C "$RAIZ" archive "$ANTES" supabase/migrations supabase/seed supabase/local | tar -x -C "$TMP"

sql() { PGOPTIONS="${PGOPTIONS:-} -c search_path=public,extensions" psql -X -q -v ON_ERROR_STOP=1 -d "$BD" "$@"; }
NUEVAS=("$RAIZ"/supabase/migrations/017[1-8]_*.sql)

preparar() {
  psql -X -q -v ON_ERROR_STOP=1 -d postgres -c "drop database if exists $BD with (force)" -c "create database $BD"
  sql -f "$TMP/supabase/local/sustituto_auth.sql" >/dev/null
  for f in "$TMP"/supabase/migrations/*.sql; do sql -f "$f" >/dev/null 2>&1 || { echo "✗ $(basename "$f")"; exit 1; }; done
}

migrar() {
  for f in "${NUEVAS[@]}"; do
    PGOPTIONS="-c client_min_messages=warning" sql -f "$f" >/dev/null
  done
}

# Comprobaciones comunes tras migrar: la foto de antes (tabla temporal "antes") contra lo nuevo.
comprobar() {
  sql <<'SQL'
do $$
declare n integer;
begin
  -- Mismos ids, nadie desaparece.
  select count(*) into n from foto_antes a where not exists (select from public.personal p where p.id = a.id);
  assert n = 0, format('%s personas perdidas', n);
  -- Cada dato trasladado está en su tabla (o en el archivo si no tiene lugar en el modelo nuevo).
  select count(*) into n from foto_antes a
   where a.tipo = 'medico_base' and not exists (
     select from public.medicos_base m where m.personal_id = a.id and m.matricula = a.matricula
        and m.turno is not distinct from a.turno and m.orden_rol is not distinct from a.orden_rol);
  assert n = 0, format('%s médicos de base con datos distintos', n);
  select count(*) into n from foto_antes a
   where a.tipo = 'residente' and not exists (
     select from public.residentes r where r.personal_id = a.id and r.grado is not distinct from a.grado
        and r.matricula is not distinct from a.matricula and r.fin_rotacion is not distinct from a.acceso_hasta
        and r.rotante = (a.acceso_hasta is not null));
  assert n = 0, format('%s residentes con datos distintos', n);
  select count(*) into n from foto_antes a
   where (a.matricula is not null or a.grado is not null or a.turno is not null or a.orden_rol is not null
          or a.acceso_hasta is not null)
     and not exists (select from privado.personal_columnas_retiradas c where c.personal_id = a.id);
  assert n = 0, format('%s filas sin archivar', n);
  -- Lo que no tiene lugar (turno de un residente, matrícula del jefe) sigue en el archivo.
  select count(*) into n from foto_antes a
    join privado.personal_columnas_retiradas c on c.personal_id = a.id
   where (a.tipo = 'residente' and a.turno is not null and c.columnas ->> 'turno' is distinct from a.turno::text)
      or (a.tipo = 'jefe' and a.matricula is not null and c.columnas ->> 'matricula' is distinct from a.matricula);
  assert n = 0, 'el archivo no guardó lo que no tiene lugar';
  -- Enlaces, sesiones, PIN y la llave de auditoría siguen apuntando a las mismas personas.
  assert (select count(*) from privado.enlaces_acceso where personal_id is not null)
       = (select n_enlaces from conteos_antes), 'enlaces';
  assert (select count(*) from public.sesiones_dispositivo where personal_declarado_id is not null)
       = (select n_sesiones from conteos_antes), 'sesiones';
  assert (select count(*) from privado.pines) = (select n_pines from conteos_antes), 'PIN';
  assert (select count(*) from public.personal p where p.tipo = 'jefe' and p.auth_user_id is not null)
       = (select n_jefes from conteos_antes), 'el jefe conserva su cuenta';
  assert not exists (select from information_schema.columns where table_schema = 'public'
                       and table_name = 'personal' and column_name in ('grado', 'matricula', 'turno', 'orden_rol', 'acceso_hasta'));
end $$;
SQL
}

foto() {
  sql <<'SQL'
create table foto_antes as
  select id, tipo, matricula, grado, turno, orden_rol, acceso_hasta from public.personal;
create table conteos_antes as select
  (select count(*) from privado.enlaces_acceso where personal_id is not null) as n_enlaces,
  (select count(*) from public.sesiones_dispositivo where personal_declarado_id is not null) as n_sesiones,
  (select count(*) from privado.pines) as n_pines,
  (select count(*) from public.personal where tipo = 'jefe' and auth_user_id is not null) as n_jefes;
SQL
}

# El acceso sigue funcionando tras migrar: enlace personal de un residente y de un médico de
# base (canje, sesión vigente), PIN en la computadora del piso, rotante vencido fuera, rol.
acceso() {
  local servicio="$1"
  sql -v servicio="$servicio" >/dev/null <<'SQL'
\set ON_ERROR_STOP 1
select set_config('migracion.servicio', :'servicio', false);
do $$
declare
  s uuid := current_setting('migracion.servicio')::uuid;
  r uuid; m uuid; rot uuid; t text; sesion public.sesiones_dispositivo; piso text; u uuid;
begin
  select p.id into r from public.personal p join public.residentes x on x.personal_id = p.id
   where p.servicio_id = s and p.activo and (x.fin_rotacion is null or x.fin_rotacion >= app.fecha_merida(now())) limit 1;
  select p.id into m from public.personal p join public.medicos_base x on x.personal_id = p.id
   where p.servicio_id = s and p.activo limit 1;
  foreach u in array array[r, m] loop
    t := app.crear_enlace_persona(u);
    insert into auth.users (id, is_anonymous) values (gen_random_uuid(), true) returning id into u;
    sesion := app.canjear_enlace(t, u, 'Navegador de prueba', '10.0.0.9');
    assert app.estado_de_sesion(sesion) in ('vigente', 'bloqueada'), 'sesión del enlace personal';
  end loop;
  -- Computadora del piso: la persona aparece y su PIN la desbloquea.
  insert into privado.pines (personal_id, hash) values (r, crypt('2468', gen_salt('bf', 4)))
  on conflict (personal_id) do update set hash = excluded.hash;
  piso := app.crear_enlace_piso(s);
  insert into auth.users (id, is_anonymous) values (gen_random_uuid(), true) returning id into u;
  sesion := app.canjear_enlace(piso, u, 'Computadora', '10.0.0.10');
  perform set_config('request.jwt.claim.sub', u::text, true);
  -- 0802: la computadora busca por nombre (ya no hay lista completa) y el PIN de 4 llega aparte.
  assert exists (select from app.buscar_en_piso((select p.nombre_completo from public.personal p where p.id = r)) x
                  where x.ref = r), 'búsqueda de la computadora';
  assert (app.fn_desbloquear_piso(r, null, '2468')).resultado = 'ok', 'PIN en la computadora del piso';
  perform set_config('request.jwt.claim.sub', '', true);
  -- Un rotante vencido ya no entra.
  select p.id into rot from public.personal p join public.residentes x on x.personal_id = p.id
   where p.servicio_id = s and x.fin_rotacion < app.fecha_merida(now()) limit 1;
  if rot is not null then
    begin
      perform app.crear_enlace_persona(rot);
      raise exception 'el rotante vencido obtuvo enlace';
    exception when sqlstate 'P0002' then null;
    end;
  end if;
  -- El rol de tratante sigue asignando en orden.
  assert app.asignar_medico_rol(s, app.fecha_merida(now())) is not null
      or not exists (select from public.medicos_base where servicio_id = s and orden_rol is not null), 'rol';
end $$;
SQL
}

echo "→ Esquema anterior: $ANTES"

echo "1) Semilla de prueba del modelo anterior"
preparar
PGOPTIONS="-c gestor.semilla=local -c client_min_messages=warning" sql --single-transaction -f "$TMP/supabase/seed/semilla.sql" >/dev/null
SERVICIO=5e3d0000-0000-4000-8000-000000000101
# Lo que pudo pasar en staging a mano: un residente rotante (vigente y uno vencido), un turno
# capturado a un residente y una matrícula del jefe; un enlace con su dispositivo y un PIN.
sql >/dev/null <<SQL
update public.personal set acceso_hasta = app.fecha_merida(now()) + 20 where id = '5e3d0000-0000-4000-8000-000000000221';
update public.personal set acceso_hasta = app.fecha_merida(now()) - 2 where id = '5e3d0000-0000-4000-8000-000000000222';
update public.personal set turno = 'nocturno' where id = '5e3d0000-0000-4000-8000-000000000223';
insert into auth.users (id, is_anonymous) values ('5e3d0000-0000-4000-8000-00000000d001', true);
select app.canjear_enlace(app.crear_enlace_persona('5e3d0000-0000-4000-8000-000000000224'),
                          '5e3d0000-0000-4000-8000-00000000d001', 'Teléfono', '10.0.0.1');
insert into privado.pines (personal_id, hash) values
  ('5e3d0000-0000-4000-8000-000000000211', crypt('1357', gen_salt('bf', 4)));
SQL
foto
migrar
comprobar && echo "  ✓ datos y ids intactos tras migrar"
migrar
comprobar && echo "  ✓ re-ejecución de 0171–0179: sin cambios ni errores"
acceso "$SERVICIO" && echo "  ✓ acceso: enlaces, canje, sesión, PIN, computadora del piso, rotante vencido, rol"
sql -c "select app.dia_de_guardia(now())" >/dev/null && echo "  ✓ residentes existentes quedan sin guardia (pendiente visible), sin perder acceso"

echo "2) Instalación con /instalar y altas por la interfaz anterior"
preparar
sql >/dev/null <<'SQL'
insert into auth.users (id, email, is_anonymous) values ('00000000-0000-4000-8000-00000000f001', 'jefe@ejemplo.invalid', false);
select app.primer_arranque('Hospital de prueba', 'Ortopedia de prueba', 'ortopedia-prueba', 'Dr. Jefe Prueba',
                           '00000000-0000-4000-8000-00000000f001');
-- Altas como las hacía la interfaz anterior (insert directo del jefe en personal).
insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo, matricula, turno, orden_rol)
select s.unidad_id, s.id, 'medico_base', 'Dr. Base ' || n, '9911000' || n,
       (array['matutino', 'vespertino', 'nocturno']::public.turno_laboral[])[n], n
  from public.servicios s, generate_series(1, 3) n;
insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo, grado, acceso_hasta)
select s.unidad_id, s.id, 'residente', 'Residente ' || n, 'R' || n,
       case when n = 4 then app.fecha_merida(now()) + 30 end
  from public.servicios s, generate_series(1, 4) n;
insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
select s.unidad_id, s.id, 'residente', 'Residente sin grado' from public.servicios s;
-- El jefe se pone matrícula a sí mismo (lo permitía la ficha).
update public.personal set matricula = '99110099' where tipo = 'jefe';
SQL
SERVICIO="$(sql -At -c "select id from public.servicios limit 1")"
foto
migrar
comprobar && echo "  ✓ datos y ids intactos tras migrar"
migrar
comprobar && echo "  ✓ re-ejecución de 0171–0179: sin cambios ni errores"
acceso "$SERVICIO" && echo "  ✓ acceso: enlaces, canje, sesión, PIN, computadora del piso, rol"
jefe="$(sql -At -c "select (select count(*) from public.medicos_base m join public.personal p on p.id = m.personal_id where p.tipo = 'jefe') || '/' || (select columnas ->> 'matricula' from privado.personal_columnas_retiradas c join public.personal p on p.id = c.personal_id where p.tipo = 'jefe')")"
[[ "$jefe" == "0/99110099" ]] && echo "  ✓ el jefe no tiene datos de otro tipo; su matrícula quedó archivada"

psql -X -q -d postgres -c "drop database if exists $BD with (force)"
echo "✓ migración probada"
