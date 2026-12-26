-- 1437 · Acceso: las personas y sus datos ya no se escriben directo en las tablas. Todo pasa por las funciones que
-- comprueban quién guarda y lo que vio: ficha (1435), baja y reactivar (1436), rotación (1420), días (1422) y rol (1424).
-- Leer no cambia. «ausentismos» sigue como estaba.
revoke update (nombre_completo, telegram_usuario, activo) on public.personal from authenticated;
revoke update (matricula, turno, orden_rol) on public.medicos_base from authenticated;
revoke update (matricula, grado, rotante, fin_rotacion) on public.residentes from authenticated;
revoke insert (unidad_id, servicio_id, personal_id, dia_semana, actividad), update (anulado_en)
  on public.asignaciones_semanales from authenticated;
drop policy personal_editar_jefe on public.personal;
drop policy medicos_base_editar_jefe on public.medicos_base;
drop policy residentes_editar_jefe on public.residentes;
drop policy asignaciones_alta_jefe on public.asignaciones_semanales;
drop policy asignaciones_editar_jefe on public.asignaciones_semanales;
