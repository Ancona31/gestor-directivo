-- Dora modera la colegiada de A con su cuenta, sin ser jefa ni suplente (después de lib/quirofano_dos_personas.sql).
insert into auth.users (id, is_anonymous) values (pg_temp.k('dora'), false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
  values (pg_temp.k('p-dora'), pg_temp.k('ua'), pg_temp.k('sa'), 'medico_base', 'Dora', pg_temp.k('dora'));
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  values (pg_temp.k('p-dora'), pg_temp.k('ua'), pg_temp.k('sa'), '814600009');
select pg_temp.soy('ana');
select app.fn_nombrar_moderador(pg_temp.k('p-dora'), pg_temp.k('sa'));
