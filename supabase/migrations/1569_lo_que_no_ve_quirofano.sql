-- Registro de cambios (fase 3, docs/propuestas/fase-3-registro-de-cambios.md §4): Quirófano no se relee con lo que no enseña.
--
-- De los pendientes de sus pacientes, Quirófano enseña los que detienen o preparan una cirugía: laboratorios, valoraciones,
-- radiografías, donadores, material, y si falta confirmar sus alergias. Una curación, un código o una nota de otro tipo no salen en ninguna de sus pantallas. Esos se
-- anotan como «tarea» en lugar de «pendiente»: el piso oye las dos clases; Quirófano, solo «pendiente».
--
-- Ante la duda, «pendiente»: la lista dice lo que con certeza no enseña, así que un tipo nuevo lo despierta mientras nadie lo agregue
-- aquí. La prueba 1569 comprueba que ninguna lectura de Quirófano cambia con ellos.
alter table privado.registro_cambios drop constraint registro_cambios_clase_check;
alter table privado.registro_cambios add constraint registro_cambios_clase_check check (clase in ('paciente', 'pendiente', 'tarea', 'pase', 'estudio', 'cirugia', 'operado', 'sala', 'junta', 'guardia', 'material', 'catalogo_material', 'persona', 'acceso', 'ajuste', 'atencion', 'aviso', 'asignado', 'serie'));

create function app.clase_del_pendiente(p_tipo public.tipo_pendiente) returns text
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select case when p_tipo in ('anotar_cama', 'codigo_cie10', 'complemento_diagnostico', 'curacion', 'estudio_gabinete', 'hb_posquirurgica', 'lab_especial', 'otro',
                              'preguntar_anticoagulante', 'preguntar_cirugia', 'preguntar_cronicas', 'rx_control', 'solicitar_ambulancia', 'transfundir')
              then 'tarea' else 'pendiente' end
$$;

create function app.anotar_pendiente() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select distinct f.unidad_id, f.servicio_id, 'servicio', app.clase_del_pendiente(f.tipo), coalesce(f.estancia_id, f.servicio_id) from filas f
  on conflict do nothing;
  return null;
end $$;

revoke all on function app.clase_del_pendiente(public.tipo_pendiente), app.anotar_pendiente() from public, anon, authenticated, service_role;

do $$
declare
  t text;
begin
  -- El pendiente: según su tipo. También el que tenía antes, por si cambia de uno a otro.
  drop trigger anotar_nuevas on public.pendientes;
  drop trigger anotar_cambiadas on public.pendientes;
  drop trigger anotar_borradas on public.pendientes;
  create trigger anotar_nuevas after insert on public.pendientes referencing new table as filas for each statement execute function app.anotar_pendiente();
  create trigger anotar_cambiadas after update on public.pendientes referencing new table as filas for each statement execute function app.anotar_pendiente();
  create trigger anotar_antes after update on public.pendientes referencing old table as filas for each statement execute function app.anotar_pendiente();
  create trigger anotar_borradas after delete on public.pendientes referencing old table as filas for each statement execute function app.anotar_pendiente();
  -- Lo que cuelga de un pendiente y ninguna lectura de Quirófano toca. Los donadores y las solicitudes sí las lee: siguen igual.
  foreach t in array array['pendiente_actualizaciones', 'pendiente_aplazamientos', 'pendiente_asignaciones', 'pendiente_envios', 'pendiente_prioridades', 'pendiente_resultados',
                           'pendiente_resultados_agregados', 'pendiente_serie_cambios', 'pendiente_serie_vueltas', 'pendiente_series', 'pendiente_tomas'] loop
    execute format('drop trigger anotar_nuevas on public.%I', t);
    execute format('drop trigger anotar_cambiadas on public.%I', t);
    execute format('drop trigger anotar_borradas on public.%I', t);
    execute format('create trigger anotar_nuevas after insert on public.%I referencing new table as filas for each statement execute function app.anotar_por_estancia(''tarea'')', t);
    execute format('create trigger anotar_cambiadas after update on public.%I referencing new table as filas for each statement execute function app.anotar_por_estancia(''tarea'')', t);
    execute format('create trigger anotar_borradas after delete on public.%I referencing old table as filas for each statement execute function app.anotar_por_estancia(''tarea'')', t);
  end loop;
end $$;

-- Un pendiente prioritario que no se pudo: igual que su prioridad.
create or replace function app.anotar_por_prioridad() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select distinct p.unidad_id, p.servicio_id, 'servicio', 'tarea', p.estancia_id from filas f join public.pendiente_prioridades p on p.id = f.prioridad_id and p.servicio_id = f.servicio_id
  on conflict do nothing;
  return null;
end $$;

-- «Mi vista» del censo es el acomodo de una persona y solo lo lee ella: se le anota a ella, no a todo el servicio.
create function app.anotar_ajuste_propio() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select distinct f.unidad_id, f.servicio_id, 'persona', 'ajuste', f.personal_id from filas f
  on conflict do nothing;
  return null;
end $$;
revoke all on function app.anotar_ajuste_propio() from public, anon, authenticated, service_role;
drop trigger anotar_nuevas on public.vistas_de_censo;
drop trigger anotar_cambiadas on public.vistas_de_censo;
drop trigger anotar_borradas on public.vistas_de_censo;
create trigger anotar_nuevas after insert on public.vistas_de_censo referencing new table as filas for each statement execute function app.anotar_ajuste_propio();
create trigger anotar_cambiadas after update on public.vistas_de_censo referencing new table as filas for each statement execute function app.anotar_ajuste_propio();
create trigger anotar_borradas after delete on public.vistas_de_censo referencing old table as filas for each statement execute function app.anotar_ajuste_propio();
