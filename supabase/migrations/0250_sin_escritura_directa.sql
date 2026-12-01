-- 0250 · Sin escrituras directas que se salten las funciones (f1-endurecer-piso, hallazgo 1 de
-- docs/auditoria/2026-12-01-cierre-piso.md y barrido de las demás tablas).
--
-- Antes: cualquier sesión del personal podía hacer `update public.estancias set cama = …,
-- estado = …, envio_tercer_nivel = …` (grant por columnas de 0013:782-784 y 0045:116, política
-- estancias_editar) y saltarse fn_cambiar_cama, fn_cambiar_estado, fn_envio_tercer_nivel y las
-- reglas de 0191/0193/0215 (p. ej. dejar sin cama a un paciente fuera de la unidad con su cama
-- guardada, sin registro de la liberación). Igual con pacientes (identidad, 0190), cirugías,
-- incapacidades, catálogos del servicio, la unidad, el servicio y los turnos de atención.
--
-- Regla desde hoy: authenticated solo escribe directo lo que la app escribe directo (jefatura:
-- plantilla, ausencias, suplencias, avisos, dispositivos y parámetros sin regla propia), y solo
-- esas columnas. Todo lo clínico va por funciones security definer. La lista blanca está en la
-- guarda 21 de supabase/tests/999_guardas_globales.sql; agregar una escritura directa obliga a
-- justificarla allí.
--
-- Evidencia de que nada legítimo usa lo que se cierra (rama f1-endurecer-piso):
--   * src/ y worker/src: los únicos .update()/.insert() sobre tablas son de jefatura/acciones.ts
--     (personal, medicos_base, residentes, sesiones_dispositivo, asignaciones_semanales,
--     ausentismos, configuracion_servicio, suplencias_jefatura, notificaciones) y
--     lib/servidor/acceso-personal.ts (notificaciones.leida_en). Ninguno sobre estancias,
--     pacientes, cirugias, incapacidades, catálogos, servicios, unidades ni turnos.
--   * Funciones invoker (corren con los permisos de authenticated) que escriben: solo
--     app.fn_ordenar_rol (medicos_base.orden_rol, se conserva).
--   * e2e siembra con el rol pruebas_e2e (supabase/local/rol_pruebas_e2e.sql) y la demo y la
--     semilla con el dueño: no dependen de estos grants.
-- Sin datos que migrar: solo privilegios y políticas.

-- ── Clínico: nada directo ────────────────────────────────────────────────────────
-- Revocar a nivel tabla también revoca los grants por columna.
revoke insert, update on public.estancias, public.pacientes, public.cirugias, public.incapacidades
  from authenticated;
drop policy if exists estancias_editar on public.estancias;
drop policy if exists pacientes_alta on public.pacientes;
drop policy if exists pacientes_editar on public.pacientes;
drop policy if exists cirugias_solicitar on public.cirugias;
drop policy if exists cirugias_editar on public.cirugias;
drop policy if exists incapacidades_alta on public.incapacidades;
drop policy if exists incapacidades_editar_jefe on public.incapacidades;

-- ── Catálogos y estructura que la app no edita (sin pantalla; cuando la tengan, por función) ─
revoke insert, update on public.cat_procedimientos, public.cat_servicios_interconsulta,
  public.estancia_esperada, public.metas_tiempo, public.servicios, public.unidades, public.turnos
  from authenticated;
drop policy if exists cat_procedimientos_alta_jefe on public.cat_procedimientos;
drop policy if exists cat_procedimientos_editar_jefe on public.cat_procedimientos;
drop policy if exists cat_servicios_interconsulta_alta_jefe on public.cat_servicios_interconsulta;
drop policy if exists cat_servicios_interconsulta_editar_jefe on public.cat_servicios_interconsulta;
drop policy if exists estancia_esperada_alta_jefe on public.estancia_esperada;
drop policy if exists estancia_esperada_editar_jefe on public.estancia_esperada;
drop policy if exists metas_tiempo_alta_jefe on public.metas_tiempo;
drop policy if exists metas_tiempo_editar_jefe on public.metas_tiempo;
-- servicios.activo = false apagaba de golpe todas las sesiones del servicio; unidades es de toda
-- la unidad (varios servicios): un jefe de un servicio no la renombra.
drop policy if exists servicios_editar_jefe on public.servicios;
drop policy if exists unidades_editar_jefe on public.unidades;
drop policy if exists turnos_editar_jefe on public.turnos;

-- ── Jefatura: solo las columnas que la app escribe ───────────────────────────────
-- personal: nombre, Telegram y activo (acciones.ts). El tipo y las altas van por
-- fn_alta_medico_base / fn_alta_residente (0171): cambiar el tipo directo dejaba a la persona sin
-- sus datos propios.
revoke insert, update on public.personal from authenticated;
grant update (nombre_completo, telegram_usuario, activo) on public.personal to authenticated;
drop policy if exists personal_alta_jefe on public.personal;

-- asignaciones_semanales: alta de días y anulación (el turno no se edita).
revoke insert, update on public.asignaciones_semanales from authenticated;
grant insert (unidad_id, servicio_id, personal_id, dia_semana, actividad)
  on public.asignaciones_semanales to authenticated;
grant update (anulado_en) on public.asignaciones_semanales to authenticated;

-- ausentismos y suplencias: alta y anulación (no se corrigen las fechas: se anula y se registra
-- otra, así queda en la bitácora).
revoke insert, update on public.ausentismos from authenticated;
grant insert (unidad_id, servicio_id, personal_id, tipo, desde, hasta) on public.ausentismos to authenticated;
grant update (anulado_en) on public.ausentismos to authenticated;
revoke insert, update on public.suplencias_jefatura from authenticated;
grant insert (unidad_id, servicio_id, personal_id, desde, hasta) on public.suplencias_jefatura to authenticated;
grant update (anulado_en) on public.suplencias_jefatura to authenticated;

-- Avisos: se marcan leídos (resolverlos es del sistema).
revoke update on public.notificaciones from authenticated;
grant update (leida_en) on public.notificaciones to authenticated;

-- Dispositivos: el jefe los revoca (la etiqueta no se edita desde la app).
revoke update on public.sesiones_dispositivo from authenticated;
grant update (revocada_en) on public.sesiones_dispositivo to authenticated;

-- Configuración: camas, umbrales, quirófano y turnos (guardarConfiguracion). El membrete no se
-- edita desde la app. Las banderas se cierran en 0254 (hallazgo 10).
revoke update (membrete) on public.configuracion_servicio from authenticated;
