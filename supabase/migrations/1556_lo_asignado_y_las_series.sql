-- Registro de cambios, PR 7 (fase 3, docs/propuestas/fase-3-registro-de-cambios.md): un guardado no despierta lo que no lo enseña.
--
-- Dos listas cortas acompañan a toda pantalla del piso: lo asignado a quien mira y los pendientes que se repiten. Se volvían a leer
-- con cada pendiente de cualquier paciente. Ahora la pantalla mira solo a los pacientes de su lista, y lo que entra o vuelve a ella
-- se anota aparte:
--  · asignado: solo para la persona a quien se le asignó (o se le quitó).
--  · serie: para el servicio, con su internamiento.
alter table privado.registro_cambios drop constraint registro_cambios_clase_check;
alter table privado.registro_cambios add constraint registro_cambios_clase_check
  check (clase in ('paciente', 'pendiente', 'pase', 'estudio', 'cirugia', 'sala', 'junta', 'guardia', 'material', 'catalogo_material', 'persona', 'acceso',
                   'ajuste', 'atencion', 'aviso', 'asignado', 'serie'));

create function app.anotar_asignado() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select distinct f.unidad_id, f.servicio_id, 'persona', 'asignado', f.asignada_a from filas f
  on conflict do nothing;
  return null;
end $$;

create function app.anotar_serie() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select distinct f.unidad_id, f.servicio_id, 'servicio', 'serie', f.estancia_id from filas f
  on conflict do nothing;
  return null;
end $$;

-- Un pendiente cerrado que se reabre vuelve a la lista de quien lo tenía.
create function app.anotar_asignado_del_pendiente() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select distinct a.unidad_id, a.servicio_id, 'persona', 'asignado', a.asignada_a from public.pendiente_asignaciones a
   where a.servicio_id = new.servicio_id and a.pendiente_id = new.id and a.retirada_en is null
  on conflict do nothing;
  return null;
end $$;

-- Un paciente que sale o vuelve saca o regresa lo suyo de las dos listas.
create function app.anotar_listas_de_la_estancia() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select distinct a.unidad_id, a.servicio_id, 'persona', 'asignado', a.asignada_a from public.pendiente_asignaciones a
   where a.servicio_id = new.servicio_id and a.estancia_id = new.id and a.retirada_en is null
  union all
  select new.unidad_id, new.servicio_id, 'servicio', 'serie', new.id
   where exists (select from public.pendiente_series s where s.servicio_id = new.servicio_id and s.estancia_id = new.id)
  on conflict do nothing;
  return null;
end $$;
-- Solo al salir o volver un paciente.
create index pendiente_asignaciones_estancia on public.pendiente_asignaciones (servicio_id, estancia_id) where retirada_en is null;

revoke all on function app.anotar_asignado(), app.anotar_serie(), app.anotar_asignado_del_pendiente(), app.anotar_listas_de_la_estancia()
  from public, anon, authenticated, service_role;

create trigger anotar_asignado_nuevas after insert on public.pendiente_asignaciones referencing new table as filas
  for each statement execute function app.anotar_asignado();
create trigger anotar_asignado_cambiadas after update on public.pendiente_asignaciones referencing new table as filas
  for each statement execute function app.anotar_asignado();
create trigger anotar_asignado_antes after update on public.pendiente_asignaciones referencing old table as filas
  for each statement execute function app.anotar_asignado();
create trigger anotar_asignado_borradas after delete on public.pendiente_asignaciones referencing old table as filas
  for each statement execute function app.anotar_asignado();
create trigger anotar_asignado_estado after update of estado on public.pendientes for each row
  when (old.estado is distinct from new.estado) execute function app.anotar_asignado_del_pendiente();
create trigger anotar_listas after update of egreso_en, invalidada_en on public.estancias for each row
  when (old.egreso_en is distinct from new.egreso_en or old.invalidada_en is distinct from new.invalidada_en)
  execute function app.anotar_listas_de_la_estancia();
do $$
declare t text;
begin
  foreach t in array array['pendiente_series', 'pendiente_serie_vueltas', 'pendiente_serie_cambios'] loop
    execute format('create trigger anotar_serie_nuevas after insert on public.%I referencing new table as filas for each statement execute function app.anotar_serie()', t);
    execute format('create trigger anotar_serie_cambiadas after update on public.%I referencing new table as filas for each statement execute function app.anotar_serie()', t);
    execute format('create trigger anotar_serie_borradas after delete on public.%I referencing old table as filas for each statement execute function app.anotar_serie()', t);
  end loop;
end $$;
