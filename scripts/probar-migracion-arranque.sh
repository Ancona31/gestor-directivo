#!/usr/bin/env bash
# Prueba las migraciones de la auditoría de arranque de Acceso (0822–0828) sobre una base COMO
# STAGING: 0800–0821 ya aplicadas y gente viva (enlaces personales con su teléfono, PIN de 6 con su
# versión de pimienta, PIN de 4, códigos de alta vigentes, cuentas de fallos de hoy, el plazo de
# 0808 corriendo). Dos unidades: A (sin dirección, como staging) y B (con una dirección puesta a
# mano, derivada del nombre: se revoca y se sustituye por una al azar, con aviso a su jefatura). En A hubo ya un canje con PIN (su plazo empieza en esa fecha); en B no
# (su plazo se borra: los enlaces siguen). Tercera auditoría: también gente de la colegiada y un
# proveedor con códigos vivos (se anulan por la clave, con un aviso a la jefatura que dice cuántos,
# y la lista los muestra «Código anulado»), y un PIN apagado y otro en pausa que siguen igual.
# Quinta auditoría: 0822–0827 primero; luego frenos de 0825 en uso (una pareja en espera, una red
# barrida, el presupuesto de la unidad agotado, el tope de códigos lleno y boletos con IP de esta
# semana); luego 0828 encima.
#
#   BD_LOCAL=<base> scripts/probar-migracion-arranque.sh
#
# Solo bases locales; Postgres simple con el sustituto de auth. Datos ficticios.
set -euo pipefail

RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
BD="${BD_LOCAL:-gestor_migracion_arranque}"
export PGHOST="${PGHOST:-localhost}" PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}" PGPASSWORD="${PGPASSWORD:-postgres}"
case "$PGHOST" in localhost | 127.0.0.1 | ::1 | /*) ;; *) echo "Solo bases locales" >&2; exit 2 ;; esac

sql() { PGOPTIONS="-c client_min_messages=warning -c search_path=public,extensions" psql -X -q -v ON_ERROR_STOP=1 -d "$BD" "$@"; }

psql -X -q -v ON_ERROR_STOP=1 -d postgres -c "drop database if exists $BD with (force)" -c "create database $BD"
sql -f "$RAIZ/supabase/local/sustituto_auth.sql" >/dev/null
for f in "$RAIZ"/supabase/migrations/*.sql; do
  n="$(basename "$f" | cut -c1-4)"
  [[ "$n" < 0822 ]] || continue
  sql -f "$f" >/dev/null 2>&1 || { echo "✗ $(basename "$f")"; exit 1; }
done
echo "→ base con 0800–0821"

# ── Datos como staging ─────────────────────────────────────────────────────────
sql <<'SQL' >/dev/null
begin;
set constraints public.datos_propios deferred;
create or replace function pg_temp.u(n text) returns uuid
language sql as $$ select ('00000000-0000-0000-0000-0000009' || n)::uuid $$;
create or replace function pg_temp.hx(persona uuid, pin text) returns text
language sql as $$ select encode(hmac(persona::text || ':' || pin, 'pimienta-staging', 'sha256'), 'hex') $$;
insert into public.unidades (id, nombre) values
  (pg_temp.u('000a1'), 'Hospital Staging A'), (pg_temp.u('000a2'), 'Hospital Staging B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('000b1'), pg_temp.u('000a1'), 'Cirugía A', 'cirugia'),
  (pg_temp.u('000b2'), pg_temp.u('000a2'), 'Cirugía B', 'cirugia');
insert into public.configuracion_servicio (servicio_id, unidad_id)
  select id, unidad_id from public.servicios where id in (pg_temp.u('000b1'), pg_temp.u('000b2'));
-- 0808 ya sembró el plazo (hoy + 30) para estos servicios: así está staging.
insert into privado.transicion_acceso (servicio_id, unidad_id, enlaces_hasta)
  select id, unidad_id, app.hoy_del_servicio(id) + 29 from public.servicios
   where id in (pg_temp.u('000b1'), pg_temp.u('000b2'))
  on conflict (servicio_id) do update set enlaces_hasta = excluded.enlaces_hasta;
-- B ya tenía una dirección puesta a mano, derivada del nombre (adivinable).
insert into privado.codigos_hospital (unidad_id, codigo) values (pg_temp.u('000a2'), 'hgz-staging-b');
insert into auth.users (id, is_anonymous) values (pg_temp.u('000f1'), false), (pg_temp.u('000f2'), false);
insert into auth.users (id, is_anonymous) select pg_temp.u('000d' || n), true from generate_series(1, 4) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('000e1'), pg_temp.u('000a1'), pg_temp.u('000b1'), 'jefe', 'Jefa Staging A', pg_temp.u('000f1')),
  (pg_temp.u('000e2'), pg_temp.u('000a2'), pg_temp.u('000b2'), 'jefe', 'Jefe Staging B', pg_temp.u('000f2'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('000c1'), pg_temp.u('000a1'), pg_temp.u('000b1'), 'residente', 'Ana Staging'),
  (pg_temp.u('000c2'), pg_temp.u('000a1'), pg_temp.u('000b1'), 'residente', 'Bruno Staging'),
  (pg_temp.u('000c3'), pg_temp.u('000a1'), pg_temp.u('000b1'), 'residente', 'Carla Staging'),
  (pg_temp.u('000c8'), pg_temp.u('000a2'), pg_temp.u('000b2'), 'residente', 'Diana Staging');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select id, unidad_id, servicio_id, 'R1' from public.personal where tipo = 'residente'
     and servicio_id in (pg_temp.u('000b1'), pg_temp.u('000b2'));
-- PIN de 6 con la versión 101 (Ana), PIN de 4 (Bruno), y Carla con código de alta vigente.
insert into privado.pines (personal_id, hash, version, pimienta_version) values
  (pg_temp.u('000c1'), crypt(pg_temp.hx(pg_temp.u('000c1'), '135792'), gen_salt('bf', 4)), 2, 101),
  (pg_temp.u('000c8'), crypt(pg_temp.hx(pg_temp.u('000c8'), '135792'), gen_salt('bf', 4)), 2, 101);
insert into privado.pines (personal_id, hash) values (pg_temp.u('000c2'), crypt('4321', gen_salt('bf', 4)));
insert into privado.codigos_acceso (unidad_id, servicio_id, personal_id, tipo, huella, creado_por, vence_en)
  values (pg_temp.u('000a1'), pg_temp.u('000b1'), pg_temp.u('000c3'), 'alta',
          hmac('codigo:4829', 'pimienta-staging', 'sha256'), pg_temp.u('000e1'), now() + interval '6 days');
-- Colegiada (Eva) y proveedor (Félix) con su código de alta vivo, sin versión.
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('000c4'), pg_temp.u('000a1'), pg_temp.u('000b1'), 'colegiada_medico', 'Eva Colegiada'),
  (pg_temp.u('000c5'), pg_temp.u('000a1'), pg_temp.u('000b1'), 'proveedor', 'Félix Proveedor');
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
  values (pg_temp.u('000c4'), pg_temp.u('000a1'), pg_temp.u('000b1'), 'colegiada_medico', 'Anestesiología');
insert into public.proveedores_miembros (personal_id, unidad_id, servicio_id, empresa_nombre)
  values (pg_temp.u('000c5'), pg_temp.u('000a1'), pg_temp.u('000b1'), 'Empresa Staging');
insert into privado.codigos_acceso (unidad_id, servicio_id, personal_id, tipo, huella, creado_por, vence_en)
  values (pg_temp.u('000a1'), pg_temp.u('000b1'), pg_temp.u('000c4'), 'alta',
          hmac('codigo:5173', 'pimienta-staging', 'sha256'), pg_temp.u('000e1'), now() + interval '6 days'),
         (pg_temp.u('000a1'), pg_temp.u('000b1'), pg_temp.u('000c5'), 'alta',
          hmac('codigo:6284', 'pimienta-staging', 'sha256'), pg_temp.u('000e1'), now() + interval '5 days');
-- Gina con su PIN apagado (10 fallos) y Hugo en pausa (5 fallos hace un momento).
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('000c6'), pg_temp.u('000a1'), pg_temp.u('000b1'), 'residente', 'Gina Staging'),
  (pg_temp.u('000c7'), pg_temp.u('000a1'), pg_temp.u('000b1'), 'residente', 'Hugo Staging');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select id, unidad_id, servicio_id, 'R2' from public.personal where id in (pg_temp.u('000c6'), pg_temp.u('000c7'));
insert into privado.pines (personal_id, hash, version, pimienta_version, apagado_en) values
  (pg_temp.u('000c6'), crypt(pg_temp.hx(pg_temp.u('000c6'), '135792'), gen_salt('bf', 4)), 2, 101, now() - interval '1 day'),
  (pg_temp.u('000c7'), crypt(pg_temp.hx(pg_temp.u('000c7'), '135792'), gen_salt('bf', 4)), 2, 101, null);
insert into privado.pin_fallos (personal_id, unidad_id, servicio_id, clase, fallos_tanda, tandas, fallos_desde_ok, pausado_hasta)
  values (pg_temp.u('000c6'), pg_temp.u('000a1'), pg_temp.u('000b1'), 'otros', 0, 1, 10, null),
         (pg_temp.u('000c7'), pg_temp.u('000a1'), pg_temp.u('000b1'), 'otros', 0, 1, 5, now() + interval '8 minutes');
-- Cuentas de fallos de hoy, como las dejaba 0817.
insert into privado.codigo_fallos (personal_id, unidad_id, servicio_id, fallos)
  values (pg_temp.u('000c3'), pg_temp.u('000a1'), pg_temp.u('000b1'), 2);
insert into privado.limites_intentos (clave, ventana, conteo)
  values ('codigo_persona:' || pg_temp.u('000a1') || ':' || pg_temp.u('00099'), date_trunc('day', now(), 'UTC'), 3);
-- Enlaces personales con su teléfono (Bruno en A, Diana en B).
create table enlaces_viejos as
  select app.crear_enlace_persona(pg_temp.u('000c2')) as a, app.crear_enlace_persona(pg_temp.u('000c8')) as b;
select (app.canjear_enlace((select a from enlaces_viejos), pg_temp.u('000d1'), 'Tel Bruno', null)).id;
select (app.canjear_enlace((select b from enlaces_viejos), pg_temp.u('000d2'), 'Tel Diana', null)).id;
-- En A ya hubo una entrada con nombre y PIN hace 3 días (con una dirección puesta a mano y luego quitada).
insert into privado.boletos_acceso (unidad_id, servicio_id, personal_id, origen, huella, equipo, creado_en,
                                    vence_en, usado_en, sesion_id)
  select pg_temp.u('000a1'), pg_temp.u('000b1'), pg_temp.u('000c1'), 'pin', sha256('boleto-viejo'),
         sha256('equipo-viejo'), now() - interval '3 days', now() - interval '3 days' + interval '1 minute',
         now() - interval '3 days', pg_temp.u('000d1');
commit;
SQL
echo "→ gente viva sembrada"

for f in "$RAIZ"/supabase/migrations/082[2-7]_*.sql; do
  sql -f "$f" >/dev/null || { echo "✗ $(basename "$f")"; exit 1; }
  echo "→ $(basename "$f")"
done

# ── Frenos de 0825 en uso, como los tendría staging al subir 0828 ──────────────
sql <<'SQL' >/dev/null
begin;
create or replace function pg_temp.u(n text) returns uuid
language sql as $$ select ('00000000-0000-0000-0000-0000009' || n)::uuid $$;
-- Ana (PIN de hace 10 días): 6 fallos hace una hora desde 198.51.100.50 (su pareja en espera, 8 h).
update privado.pines set actualizado_en = now() - interval '10 days' where personal_id = pg_temp.u('000c1');
insert into privado.limites_intentos (clave, ventana, conteo) values
  ('pin_par:' || pg_temp.u('000a1') || ':' || pg_temp.u('000c1') || ':' || md5('198.51.100.50'), now() - interval '1 hour', 6),
  -- Una pareja de hace 31 días (la tarea diaria la borra) y una red barrida (10 contados).
  ('pin_par:' || pg_temp.u('000a1') || ':' || pg_temp.u('000c2') || ':' || md5('198.51.100.52'), now() - interval '31 days', 2),
  ('pin_contados_origen:' || pg_temp.u('000a1') || ':' || md5('198.51.100.51'), date_trunc('minute', now()) - interval '2 hours', 10),
  -- El presupuesto sin contar de A agotado (100) y el tope de códigos de 0815 lleno (600 en la hora).
  ('pin_sin_contar:' || pg_temp.u('000a1'), date_trunc('minute', now()) - interval '1 hour', 100),
  ('codigo_unidad:' || pg_temp.u('000a1'), date_trunc('hour', now()), 600);
-- Cinco personas de A entraron bien por 203.0.113.20 esta semana (sus boletos, con la IP).
insert into privado.boletos_acceso (unidad_id, servicio_id, personal_id, origen, huella, equipo, ip,
                                    creado_en, vence_en)
  select pg_temp.u('000a1'), pg_temp.u('000b1'), p, 'pin', sha256(('boleto-red-' || p)::bytea),
         sha256(('equipo-red-' || p)::bytea), '203.0.113.20', now() - interval '2 days',
         now() - interval '2 days' + interval '1 minute'
    from unnest(array[pg_temp.u('000c1'), pg_temp.u('000c2'), pg_temp.u('000c3'), pg_temp.u('000c4'),
                      pg_temp.u('000c5')]) p;
commit;
SQL
echo "→ frenos de 0825 en uso"
for f in "$RAIZ"/supabase/migrations/08[2-9][0-9]_*.sql; do
  n="$(basename "$f" | cut -c1-4)"
  [[ "$n" > 0827 ]] || continue
  sql -f "$f" >/dev/null || { echo "✗ $(basename "$f")"; exit 1; }
  echo "→ $(basename "$f")"
done

# ── Comprobaciones ─────────────────────────────────────────────────────────────
sql <<'SQL'
create or replace function pg_temp.u(n text) returns uuid
language sql as $$ select ('00000000-0000-0000-0000-0000009' || n)::uuid $$;
create or replace function pg_temp.hx(persona uuid, pin text) returns text
language sql as $$ select encode(hmac(persona::text || ':' || pin, 'pimienta-staging', 'sha256'), 'hex') $$;
do $$
declare
  r record;
  a text := (select codigo from privado.codigos_hospital where unidad_id = pg_temp.u('000a1') and revocado_en is null);
begin
  -- G4: cada unidad con una sola dirección vigente; la puesta a mano se conserva.
  assert not exists (select from public.unidades u where (select count(*) from privado.codigos_hospital c
                       where c.unidad_id = u.id and c.revocado_en is null) <> 1), 'una vigente por unidad';
  assert a ~ '^[2-9a-hjkmnp-z]{4}-[2-9a-hjkmnp-z]{4}-[2-9a-hjkmnp-z]{4}$', a;
  assert app.unidad_de_codigo('hgz-staging-b') is null, 'la puesta a mano de B ya no sirve';
  assert (select codigo from privado.codigos_hospital where unidad_id = pg_temp.u('000a2') and revocado_en is null)
         ~ '^[2-9a-hjkmnp-z]{4}-[2-9a-hjkmnp-z]{4}-[2-9a-hjkmnp-z]{4}$', 'B: una al azar';
  assert (select count(*) from public.eventos_acceso where tipo = 'direccion_creada'
           and servicio_id = pg_temp.u('000b1')) = 1;
  assert (select count(*) from public.eventos_acceso where tipo = 'direccion_creada'
           and servicio_id = pg_temp.u('000b2')) = 1;
  assert (select count(*) from public.notificaciones where tipo = 'direccion_cambiada'
           and servicio_id = pg_temp.u('000b2')) = 1, 'B: la jefatura sabe que hay que volver a compartirla';
  assert (select count(*) from public.notificaciones where tipo = 'direccion_cambiada'
           and servicio_id = pg_temp.u('000b1')) = 0;
  -- G1: A empezó su plazo con el canje de hace 3 días; B no tiene plazo y sus enlaces siguen.
  assert (select plazo_desde from privado.transicion_acceso where servicio_id = pg_temp.u('000b1'))
         = (select usado_en from privado.boletos_acceso where huella = sha256('boleto-viejo'));
  assert (select enlaces_hasta from privado.transicion_acceso where servicio_id = pg_temp.u('000b1'))
         = app.fecha_local((select usado_en from privado.boletos_acceso where huella = sha256('boleto-viejo')),
                           app.zona_horaria_servicio(pg_temp.u('000b1'))) + 30;
  assert (select enlaces_hasta is null from privado.transicion_acceso where servicio_id = pg_temp.u('000b2'));
  assert app.transicion_vigente(pg_temp.u('000b1')) and app.transicion_vigente(pg_temp.u('000b2'));
  -- La tarea diaria no cierra a nadie.
  perform app.mantener_accesos();
  assert (select count(*) from public.sesiones_dispositivo
           where id in (pg_temp.u('000d1'), pg_temp.u('000d2')) and revocada_en is null) = 2;
  -- El PIN de 6 de Ana sigue entrando (con su versión y sin ella); el de 4 de Bruno sigue vigente.
  r := app.entrar_con_pin(a, pg_temp.u('000c1'), pg_temp.hx(pg_temp.u('000c1'), '135792') || ':101',
                          sha256('equipo-ana'), 'x', '203.0.113.10');
  assert r.resultado = 'ok', r::text;
  assert app.pin_v1_vigente(pg_temp.u('000b1'));
  -- La de B con una clave que ya no está: no cuenta (configuracion).
  r := app.entrar_con_pin((select codigo from privado.codigos_hospital
                            where unidad_id = pg_temp.u('000a2') and revocado_en is null), pg_temp.u('000c8'), pg_temp.hx(pg_temp.u('000c8'), '135792') || ':202',
                          sha256('equipo-diana'), 'x', '203.0.113.11');
  assert r.resultado = 'configuracion', r::text;
  -- El código vivo de Carla (sin versión, de antes) se anula con motivo propio: la jefatura manda
  -- otro (ya con versión). Si lo escribe, «vencido» (no cuenta como fallo).
  assert (select anulado_motivo from privado.codigos_acceso where personal_id = pg_temp.u('000c3')) = 'clave';
  r := app.revisar_codigo(a, pg_temp.u('000c3'), hmac('codigo:4829', 'pimienta-staging', 'sha256'),
                          sha256('equipo-carla'));
  assert r.resultado = 'vencido', r::text;
  -- Tercera auditoría (D): los tres códigos vivos de A (Carla, Eva de la colegiada y Félix el
  -- proveedor) se anularon por la clave, con UN aviso a la jefatura de A que dice cuántos.
  assert (select count(*) from privado.codigos_acceso where servicio_id = pg_temp.u('000b1')
           and anulado_motivo = 'clave') = 3;
  assert (select titulo from public.notificaciones where servicio_id = pg_temp.u('000b1')
           and clave_dedupe = 'codigos_anulados_clave:' || pg_temp.u('000b1')) = 'Anulamos 3 códigos para entrar';
  assert not exists (select from public.notificaciones where servicio_id = pg_temp.u('000b2')
                       and clave_dedupe like 'codigos_anulados_clave:%'), 'B no tenía códigos vivos';
  -- El PIN apagado y el que estaba en pausa siguen igual tras migrar (desde la red de confianza:
  -- desde otra, con el presupuesto de A agotado, la respuesta sería «en espera»).
  r := app.entrar_con_pin(a, pg_temp.u('000c6'), pg_temp.hx(pg_temp.u('000c6'), '135792') || ':101',
                          sha256('equipo-gina'), 'x', '203.0.113.20');
  assert r.resultado = 'apagado', r::text;
  r := app.entrar_con_pin(a, pg_temp.u('000c7'), pg_temp.hx(pg_temp.u('000c7'), '135792') || ':101',
                          sha256('equipo-hugo'), 'x', '203.0.113.20');
  assert r.resultado = 'pausado' and r.pausado_hasta > now() + interval '7 minutes', r::text;
  assert (select fallos_desde_ok from privado.pin_fallos where personal_id = pg_temp.u('000c7') and clase = 'otros') = 5;
  -- La cuenta de hoy de «nadie» (0817) sigue contando (ya no se borra cada día).
  r := app.revisar_codigo(a, pg_temp.u('00099'), hmac('codigo:0000', 'pimienta-staging', 'sha256'),
                          sha256('equipo-nadie'));
  assert r.resultado = 'incorrecto' and r.restantes = 1, r::text;
  -- 0828 sobre los frenos de 0825: la pareja de Ana sigue en espera; la red por la que entraron 5
  -- personas esta semana ya es de confianza (de los boletos) y otra no; el tope de códigos de 600
  -- por hora ya no frena a nadie (arriba: el 00099 entró a revisar su código).
  r := app.entrar_con_pin(a, pg_temp.u('000c1'), pg_temp.hx(pg_temp.u('000c1'), '135792') || ':101',
                          sha256('equipo-ana-2'), 'x', '198.51.100.50');
  assert r.resultado = 'en_espera' and not r.comprobado, r::text;
  assert app.origen_de_confianza(a, '203.0.113.20') = 'confianza';
  assert app.origen_de_confianza(a, '203.0.113.21') = 'normal';
  assert app.origen_de_confianza('no-existe', '203.0.113.20') is null;
  -- Con el presupuesto de A agotado, en la red de confianza un error de dedo y luego el PIN bueno.
  r := app.entrar_con_pin(a, pg_temp.u('000c1'), pg_temp.hx(pg_temp.u('000c1'), '999999') || ':101',
                          sha256('equipo-ana-3'), 'x', '203.0.113.20');
  assert r.resultado = 'incorrecto' and r.comprobado, r::text;
  r := app.entrar_con_pin(a, pg_temp.u('000c1'), pg_temp.hx(pg_temp.u('000c1'), '135792') || ':101',
                          sha256('equipo-ana-3'), 'x', '203.0.113.20');
  assert r.resultado = 'ok', r::text;
  perform app.mantener_accesos();
  assert not exists (select from privado.limites_intentos where clave like 'pin\_par:%' || pg_temp.u('000c2') || '%');
  assert exists (select from privado.limites_intentos where clave like 'pin\_par:%' || pg_temp.u('000c1') || ':' || md5('198.51.100.50'));
  -- Salud: nada falta en la base salvo la tarea (sin pg_cron aquí).
  assert (select unidades_sin_direccion from app.salud_acceso()) = 0;
end $$;
SQL
# La lista de la jefatura de A: «Código anulado: mándale otro» también por la clave (D).
sql <<'SQL'
begin;
set local role authenticated;
do $$ begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000009000f1', true);
  assert (select estado from app.accesos_del_servicio() where personal_id = '00000000-0000-0000-0000-0000009000c3')
         = 'codigo_anulado', 'Carla: código anulado';
  assert (select estado from app.proveedores_del_servicio() where personal_id = '00000000-0000-0000-0000-0000009000c5')
         = 'codigo_anulado', 'Félix: código anulado';
end $$;
rollback;
SQL
echo "✓ 0822–0827 y luego 0828 (con frenos en uso) sobre datos como staging: direcciones, plazos, PIN (también apagados y en pausa), códigos (personal, colegiada y proveedores), enlaces, parejas, redes de confianza y tarea diaria bien"
psql -X -q -d postgres -c "drop database if exists $BD with (force)"
