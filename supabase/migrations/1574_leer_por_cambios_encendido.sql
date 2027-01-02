-- Registro de cambios (fase 3, docs/propuestas/fase-3-registro-de-cambios.md): encendido en el piso y en Quirófano.
--
-- Un guardado ya no obliga a todas las pantallas a releer todo: cada una relee solo lo suyo. Lo enciende esta migración en los
-- servicios que ya existen y, desde aquí, en cada servicio nuevo.
--
-- PARA APAGARLO, quien opera la base (las pantallas abiertas vuelven solas a leer como antes):
--   en un servicio: select app.leer_por_cambios('<servicio>', 'piso', false);
--   Quirófano, en todo su hospital: select app.leer_por_cambios('<servicio>', 'quirofano', false);
--   en todos: select app.leer_por_cambios(s.id, m, false) from public.servicios s, unnest(array['piso', 'quirofano']) m;
-- Para encenderlo otra vez, lo mismo con true.

do $$
declare
  s record;
begin
  for s in select id from public.servicios order by unidad_id, id loop
    perform app.leer_por_cambios(s.id, 'piso', true);
    perform app.leer_por_cambios(s.id, 'quirofano', true);
  end loop;
end $$;

-- Un servicio nuevo nace encendido. Quirófano es de todo el hospital: si ahí está apagado, el nuevo nace igual que los demás.
create function app.leer_por_cambios_al_nacer() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.lectura_por_cambios (unidad_id, servicio_id, modulo, activo)
  values (new.unidad_id, new.id, 'piso', true),
         (new.unidad_id, new.id, 'quirofano',
          not exists (select from privado.lectura_por_cambios l where l.unidad_id = new.unidad_id and l.modulo = 'quirofano' and not l.activo))
  on conflict (servicio_id, modulo) do nothing;
  return null;
end $$;
revoke all on function app.leer_por_cambios_al_nacer() from public, anon, authenticated, service_role;
create trigger leer_por_cambios_al_nacer after insert on public.servicios for each row execute function app.leer_por_cambios_al_nacer();

-- «Mi vista» del censo y el estilo con que cada quien imprime no se anotan: solo cambian lo que ve quien los guarda, y su pantalla ya lo
-- sabe. Anotados (1569), su propia pantalla se releía al acomodarla y el censo por imprimir se pedía dos veces. Sin el registro tampoco avisan.
drop trigger anotar_nuevas on public.vistas_de_censo;
drop trigger anotar_cambiadas on public.vistas_de_censo;
drop trigger anotar_borradas on public.vistas_de_censo;
drop function app.anotar_ajuste_propio();
