-- 1467 · Una incapacidad no puede apuntar a la cirugía de otro servicio ni de otro hospital.
-- Con dos hospitales (a y b) y otro servicio del «a» (e), con el mismo paciente en los dos servicios.
begin;
\ir lib/dos_hospitales.sql

create function pg_temp.pone(p_servicio text, p_paciente text, p_cirugia text) returns text language plpgsql as $$
declare v_llave text;
begin
  update public.incapacidades set servicio_id = pg_temp.id_de(p_servicio), unidad_id = pg_temp.id_de(pg_temp.hospital_de(p_servicio)),
         paciente_id = pg_temp.id_de(p_paciente), cirugia_id = pg_temp.id_de(p_cirugia), capturada_por = null
   where id = pg_temp.id_de(p_servicio);
  return 'bien';
exception when foreign_key_violation then
  get stacked diagnostics v_llave = constraint_name;
  return v_llave;
end $$;

-- El mismo paciente, operado por los dos servicios de su hospital.
set local session_replication_role = replica;
update public.cirugias set paciente_id = pg_temp.id_de('a') where id = pg_temp.id_de('e');
set local session_replication_role = origin;
alter table public.incapacidades disable trigger identidad_fija;

do $$
begin
  assert pg_temp.pone('a', 'a', 'a') = 'bien' and pg_temp.pone('b', 'b', 'b') = 'bien';
  assert pg_temp.pone('a', 'a', 'e') = 'incapacidades_cirugia_del_servicio', 'del mismo paciente, pero de otro servicio';
  assert pg_temp.pone('e', 'a', 'a') = 'incapacidades_cirugia_del_servicio';
  assert pg_temp.pone('e', 'a', 'e') = 'bien', 'cada servicio con la suya';
  assert pg_temp.pone('a', 'a', 'b') <> 'bien' and pg_temp.pone('b', 'b', 'a') <> 'bien', 'de otro hospital';
  assert pg_temp.pone('a', 'e', 'a') = 'incapacidades_cirugia_del_servicio', 'como antes: la cirugía es de ese paciente';
end $$;
rollback;
