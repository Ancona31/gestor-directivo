-- Baja (desactivar) quita los accesos al instante, para médicos de base y residentes (decisión del
-- dueño, 30 nov: sin fecha de fin para el médico de base; nunca se borra, solo se desactiva).
--
-- Ya existía (0050): revocar sus enlaces personales y sus sesiones. Faltaba la computadora
-- compartida del piso: si la persona era quien la tenía desbloqueada, se revocaba la sesión de la
-- COMPUTADORA entera (el resto del personal quedaba sin ella hasta un enlace nuevo). Ahora esa
-- sesión no se revoca: se le quita el nombre y queda bloqueada, como "Terminar". Su PIN deja de
-- servir porque app.fn_desbloquear_piso y app.personal_para_piso solo aceptan personas activas
-- (no se borra: si se reactiva, vuelve a valer). Queda en los eventos de acceso.
create or replace function app.baja_cierra_accesos() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s record;
begin
  update privado.enlaces_acceso set revocado_en = now()
   where personal_id = new.id and revocado_en is null;
  -- Sus dispositivos (enlace personal o nombre elegido en un dispositivo no compartido).
  update public.sesiones_dispositivo set revocada_en = now()
   where personal_declarado_id = new.id and revocada_en is null and not compartida;
  -- La computadora del piso que tenía desbloqueada: sin su nombre y bloqueada al instante.
  for s in
    select x.id, x.servicio_id from public.sesiones_dispositivo x
     where x.personal_declarado_id = new.id and x.revocada_en is null and x.compartida
  loop
    update public.sesiones_dispositivo set personal_declarado_id = null where id = s.id;
    insert into privado.actividad_sesiones as a (sesion_id, bloqueada_en) values (s.id, now())
    on conflict (sesion_id) do update set bloqueada_en = now();
    perform app.registrar_evento_acceso(s.servicio_id, 'terminar_piso', new.id, s.id, 'Baja de la persona');
  end loop;
  return null;
end $$;
revoke all on function app.baja_cierra_accesos() from public, anon, authenticated, service_role;
