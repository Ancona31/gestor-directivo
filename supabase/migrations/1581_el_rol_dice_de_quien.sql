-- Registro de cambios (fase 3, docs/propuestas/fase-3-registro-de-cambios.md §4): el turno del rol de tratantes dice de qué paciente es.
--
-- Cada ingreso por rol mueve app.rol_tratante («a quién le toca el siguiente») y eso se anotaba como «guardia», de todo el servicio: las pantallas
-- del piso releían a todos sus pacientes por uno que entró. Ahora tiene su propia clase, «tratante», y su sujeto es el internamiento por el
-- que se movió: el que ingresó, el que tomó cama o el que se anuló, regresó o deshizo. Sin internamiento (alguien lo mueve a mano) sigue siendo
-- de todo el servicio. «guardia» queda solo para la guardia.
--
-- La oyen las pantallas que enseñan al tratante y oían «guardia»: las del piso y la mesa (CLASES_DE, src/lib/en-vivo/por-cambios.ts).
alter table privado.registro_cambios drop constraint registro_cambios_clase_check;
alter table privado.registro_cambios add constraint registro_cambios_clase_check check (clase in ('paciente', 'pendiente', 'tarea', 'pase', 'estudio', 'cirugia', 'operado', 'sala', 'junta', 'guardia', 'tratante', 'material', 'catalogo_material', 'persona', 'acceso', 'ajuste', 'atencion', 'aviso', 'asignado', 'serie'));

-- Al ingresar, el turno se toma antes de guardar el internamiento: ahí, y solo ahí, la llave se revisa al confirmar.
alter table public.rol_tratante add column estancia_id uuid;
alter table public.rol_tratante add constraint rol_tratante_estancia_id_servicio_id_fkey
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id) deferrable;
comment on column public.rol_tratante.estancia_id is 'El internamiento por el que se movió la última vez (1581); null: a mano, o antes de la 1581';

drop trigger anotar_nuevas on public.rol_tratante;
drop trigger anotar_cambiadas on public.rol_tratante;
drop trigger anotar_borradas on public.rol_tratante;
create trigger anotar_nuevas after insert on public.rol_tratante referencing new table as filas for each statement execute function app.anotar_por_estancia('tratante');
create trigger anotar_cambiadas after update on public.rol_tratante referencing new table as filas for each statement execute function app.anotar_por_estancia('tratante');
create trigger anotar_borradas after delete on public.rol_tratante referencing old table as filas for each statement execute function app.anotar_por_estancia('tratante');

-- La misma función con unos cambios; cada texto debe estar una sola vez.
create function pg_temp.cambiar_1581(f regprocedure, variadic pares text[]) returns text language plpgsql as $$
declare v text := pg_get_functiondef(f);
begin
  for i in 1 .. array_length(pares, 1) by 2 loop
    if length(v) - length(replace(v, pares[i], '')) <> length(pares[i]) then
      raise exception '1581: % ya no es la que se esperaba: %', f, pares[i];
    end if;
    v := replace(v, pares[i], pares[i + 1]);
  end loop;
  return v;
end $$;

do $$
declare
  v_ingreso regprocedure := (select p.oid from pg_proc p where p.pronamespace = 'app'::regnamespace and p.proname = 'fn_ingresar_paciente');
begin
  -- Quien toma el turno dice para qué internamiento.
  execute pg_temp.cambiar_1581('app.asignar_medico_rol(uuid, date)',
    'app.asignar_medico_rol(servicio uuid, fecha date)', 'app.asignar_medico_rol(servicio uuid, p_estancia uuid, fecha date)',
    'insert into public.rol_tratante (servicio_id, unidad_id)', 'insert into public.rol_tratante (servicio_id, unidad_id, estancia_id)',
    'select s.id, s.unidad_id from', 'select s.id, s.unidad_id, p_estancia from',
    'ultimo_orden = app.orden_rol(elegido.id), actualizado_en = now()', 'ultimo_orden = app.orden_rol(elegido.id), estancia_id = p_estancia, actualizado_en = now()');
  execute pg_temp.cambiar_1581('app.fn_asignar_tratante_rol(uuid)',
    'app.asignar_medico_rol(e.servicio_id, ', 'app.asignar_medico_rol(e.servicio_id, e.id, ');
  execute pg_temp.cambiar_1581('app.censo_tratante_cama()',
    'insert into public.rol_tratante (servicio_id, unidad_id) values (new.servicio_id, new.unidad_id)',
    'insert into public.rol_tratante (servicio_id, unidad_id, estancia_id) values (new.servicio_id, new.unidad_id, new.id)',
    'app.asignar_medico_rol(new.servicio_id, ', 'app.asignar_medico_rol(new.servicio_id, new.id, ');
  execute pg_temp.cambiar_1581(v_ingreso,
    'v_rol_orden smallint;', E'v_rol_orden smallint;\n  v_id uuid := gen_random_uuid();',
    'insert into public.rol_tratante (servicio_id, unidad_id) values (v_servicio, v_unidad)',
    E'set constraints public.rol_tratante_estancia_id_servicio_id_fkey deferred;\n    insert into public.rol_tratante (servicio_id, unidad_id, estancia_id) values (v_servicio, v_unidad, v_id)',
    'app.asignar_medico_rol(v_servicio, ', 'app.asignar_medico_rol(v_servicio, v_id, ',
    E'insert into public.estancias\n    (unidad_id, servicio_id,', E'insert into public.estancias\n    (id, unidad_id, servicio_id,',
    '(v_unidad, v_servicio, v_paciente, p_clave_idempotencia,', '(v_id, v_unidad, v_servicio, v_paciente, p_clave_idempotencia,');
  -- Y quien lo devuelve.
  execute pg_temp.cambiar_1581('app.fn_anular_ingreso(uuid, text, jsonb)',
    'ultimo_personal_id = e.rol_previo_personal_id, actualizado_en = now()', 'ultimo_personal_id = e.rol_previo_personal_id, estancia_id = e.id, actualizado_en = now()');
  execute pg_temp.cambiar_1581('app.fn_deshacer_en_censo(uuid, uuid, uuid)',
    'ultimo_personal_id = e.rol_previo_personal_id, actualizado_en = now()', 'ultimo_personal_id = e.rol_previo_personal_id, estancia_id = e.id, actualizado_en = now()');
  execute pg_temp.cambiar_1581('app.fn_deshacer_registro_error(uuid, timestamptz)',
    'ultimo_personal_id = v_era.medico_tratante_id, actualizado_en = now()', 'ultimo_personal_id = v_era.medico_tratante_id, estancia_id = e.id, actualizado_en = now()');
end $$;
drop function app.asignar_medico_rol(uuid, date);
revoke all on function app.asignar_medico_rol(uuid, uuid, date) from public, anon, authenticated, service_role;
