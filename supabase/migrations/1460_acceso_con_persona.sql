-- 1460 · Acceso: todo acceso lleva una persona elegida, y lo exige la base.
--
--  · Un enlace de acceso vigente es de una persona (0050) o de la computadora del piso (0080), donde cada quien entra
--    con su nombre y su PIN. Lo que no cumpla se cierra aquí, con sus equipos (disparador revocar_sesiones); la fila
--    queda como historia.
--  · Al canjear y en cada lectura se comprueba lo mismo.
--  · app.crear_enlace(uuid, ambito_acceso) se retira: quedan app.crear_enlace_persona y app.crear_enlace_piso.
--
-- No toca: nombre y PIN, código, huella, registro con enlace o QR (1003), la programación (1394), la colegiada (1415),
-- los proveedores (0818) ni la tele de turnos (1432): ninguno usa estos enlaces.

update privado.enlaces_acceso set revocado_en = now()
 where revocado_en is null and personal_id is null and not para_piso;
update public.sesiones_dispositivo set revocada_en = now()
 where revocada_en is null and origen = 'enlace' and not nombre_fijo;

alter table privado.enlaces_acceso
  add constraint enlaces_acceso_con_persona check (personal_id is not null or para_piso or revocado_en is not null);

drop function app.crear_enlace(uuid, public.ambito_acceso);

-- Se agrega sobre lo que ya hacen, sin reescribirlas: otras migraciones también les agregaron reglas (1434, 1446).
do $$
declare
  c record;
  v text;
begin
  for c in select * from (values
    ('app.canjear_enlace(text, uuid, text, inet, uuid)',
     '  if enlace.id is null or enlace.agotado_en is not null
',
     '  if enlace.id is null or enlace.agotado_en is not null
     -- Todo acceso lleva una persona elegida; la computadora del piso la pide al entrar, con su PIN.
     or (enlace.personal_id is null and not enlace.para_piso)
'),
    ('app.canjear_enlace(text, uuid, text, inet, uuid)',
     '     or ((enlace.personal_id is not null or (enlace.ambito = ''personal'' and not enlace.para_piso))
         and not app.transicion_vigente(enlace.servicio_id)) then
',
     '     or (enlace.personal_id is not null and not app.transicion_vigente(enlace.servicio_id)) then
'),
    ('app.estado_de_sesion(public.sesiones_dispositivo)',
     '  if s.id is null or s.revocada_en is not null then
',
     '  -- Un equipo que entró con un enlace es de la persona de ese enlace, o no abre.
  if s.id is null or s.revocada_en is not null or (s.origen = ''enlace'' and not s.nombre_fijo) then
')) z (funcion, antes, despues)
  loop
    v := pg_get_functiondef(c.funcion::regprocedure);
    if (length(v) - length(replace(v, c.antes, ''))) / length(c.antes) <> 1 then
      raise exception '% ya no es la que se esperaba', c.funcion;
    end if;
    execute replace(v, c.antes, c.despues);
  end loop;
end $$;

comment on column privado.enlaces_acceso.personal_id is 'La persona del enlace. Vigente, solo falta en el de la computadora del piso (para_piso).';
