-- 0252 · Nadie captura a nombre de nadie (f1-endurecer-piso, hallazgo 3 de
-- docs/auditoria/2026-12-01-cierre-piso.md).
--
-- Antes: app.exigir_captura() solo pedía servicio y ámbito. Un dispositivo de ámbito "personal"
-- que canjeó un enlace de GRUPO (app.crear_enlace(servicio, 'personal'): sin persona, sin piso) y
-- no eligió su nombre podía cambiar dónde espera un paciente, sacarlo de la unidad o egresarlo,
-- con creado_por / cerrada_por nulos (reproducción: fn_egresar_censo como esa sesión → egresado).
--
-- Un solo punto: app.exigir_captura() exige además a la persona (app.personal_actual(): el
-- nombre declarado del dispositivo, o el jefe con su cuenta). Toda función que captura o cambia
-- datos clínicos pasa por ella directamente o por app.censo_tomar_estancia /
-- app.programar_tomar (que la llaman en su primera línea). Rechazo: 42501 con pista
-- «sin_nombre»; la app lleva a «Elige tu nombre» antes de llegar aquí.
--
-- Sesiones que ya existen (no se pudo revisar staging):
--   * Enlace por persona (nombre fijo): ya traen persona (restricción
--     sesiones_nombre_fijo_con_persona). Sin cambio.
--   * Computadora del piso (compartida): sin persona está «bloqueada» (app.estado_de_sesion) y
--     app.servicio_id() es nulo; al desbloquear con nombre y PIN queda declarada. Sin cambio: no
--     se rompe.
--   * Enlace de grupo sin nombre (lo de este hallazgo): siguen vigentes para leer, pero NO
--     capturan hasta elegir su nombre (/elige-nombre, app.declarar_personal, que ya lo permite a
--     estas sesiones; las pantallas del piso ya mandan ahí a quien no tiene nombre).
--   * NO se revocan los enlaces de grupo que queden ni sus sesiones: revocar un enlace revoca
--     todas sus sesiones (disparador revocar_sesiones de privado.enlaces_acceso), también las que
--     ya eligieron nombre, y esos teléfonos se quedarían sin manera de volver a entrar (la app ya
--     no reparte enlaces de grupo). Con esta regla una sesión nueva de un enlace de grupo tampoco
--     captura sin nombre. Revisar en staging si quedan (consulta en el reporte de la rama) es una
--     decisión del jefe.

create or replace function app.exigir_captura()
returns uuid
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare s uuid := app.servicio_id();
begin
  if s is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión con permiso de captura' using errcode = '42501';
  end if;
  if app.personal_actual() is null then
    raise exception 'Elige tu nombre antes de capturar: lo que guardes queda a tu nombre'
      using errcode = '42501', hint = 'sin_nombre';
  end if;
  return s;
end $$;
-- create or replace conserva los grants (solo authenticated; guarda 12).

