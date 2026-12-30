-- Otro servicio del mismo Hospital A de acceso_dos_hospitales.sql (se carga después de ella): Sara (titular), un médico
-- de base y un residente. Las reglas son por servicio, no solo por hospital.
insert into public.servicios (id, unidad_id, nombre, clave) values (pg_temp.k('so'), pg_temp.k('ua'), 'Otro servicio de A', 'dos-a-otro');
insert into public.configuracion_servicio (servicio_id, unidad_id) values (pg_temp.k('so'), pg_temp.k('ua'));
insert into auth.users (id, is_anonymous) values (pg_temp.k('c-sara'), false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.k('sara'), pg_temp.k('ua'), pg_temp.k('so'), 'jefe', 'Sara Ficticia', pg_temp.k('c-sara')),
  (pg_temp.k('med-o'), pg_temp.k('ua'), pg_temp.k('so'), 'medico_base', 'Médico de Otro', null),
  (pg_temp.k('res-o1'), pg_temp.k('ua'), pg_temp.k('so'), 'residente', 'Residente de Otro', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values (pg_temp.k('med-o'), pg_temp.k('ua'), pg_temp.k('so'), '77200001');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values (pg_temp.k('res-o1'), pg_temp.k('ua'), pg_temp.k('so'), 'R1');
