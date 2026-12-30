-- 1461 · Base: avisos, mensajes y Telegram solo apuntan a lo de su mismo hospital, y la llave lo cuida.
-- Regla: toda llave entre tablas incluye el servicio o la unidad, y todo servicio va con su unidad.
--
-- No cambia ningún renglón ni lo que se puede hacer: si algún dato de hoy no cumpliera, la migración se detiene entera.
-- A la persona se le compara la unidad y no el servicio, porque un aviso puede ir a alguien de otro servicio del hospital.

alter table public.notificaciones
  add constraint notificaciones_id_servicio_unico unique (id, servicio_id),
  drop constraint notificaciones_destinatario_id_fkey,
  add constraint notificaciones_destinatario_id_unidad_id_fkey
    foreign key (destinatario_id, unidad_id) references public.personal (id, unidad_id);

alter table public.mensajes_salientes
  drop constraint mensajes_salientes_notificacion_id_fkey,
  add constraint mensajes_salientes_notificacion_id_servicio_id_fkey
    foreign key (notificacion_id, servicio_id) references public.notificaciones (id, servicio_id);

alter table public.telegram_vinculos
  drop constraint telegram_vinculos_personal_id_fkey,
  add constraint telegram_vinculos_personal_id_unidad_id_fkey
    foreign key (personal_id, unidad_id) references public.personal (id, unidad_id);

alter table public.configuracion_historial
  add constraint configuracion_historial_servicio_id_unidad_id_fkey
    foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id);

-- Un chat desconocido no tiene hospital: van los dos vacíos o los dos llenos.
alter table public.telegram_entrantes
  add constraint telegram_entrantes_servicio_id_unidad_id_fkey
    foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id) match full;

-- Para que las tablas de cada módulo puedan apuntar a un archivo de su mismo servicio.
alter table public.archivos add constraint archivos_id_servicio_unico unique (id, servicio_id);
