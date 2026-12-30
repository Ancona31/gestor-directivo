-- 1467 · La cirugía de una incapacidad es de ese paciente y del mismo servicio.
--
-- La llave que había cuidaba solo el paciente, que es de todo el hospital. Una sola la reemplaza y cuida las dos cosas.
-- Si algún renglón no la cumple, la migración se detiene y no cambia nada: ese renglón se revisa a mano.

alter table public.cirugias add constraint cirugias_id_paciente_servicio_unico unique (id, paciente_id, servicio_id);

alter table public.incapacidades
  add constraint incapacidades_cirugia_del_servicio foreign key (cirugia_id, paciente_id, servicio_id)
    references public.cirugias (id, paciente_id, servicio_id),
  drop constraint incapacidades_cirugia_id_paciente_id_fkey;
