-- 1332 · Acceso: dar de alta a un residente o a un médico de base lleva clave contra repetidos.
-- Origen: docs/propuestas/fase-1-guardados.md §3. Reemplaza las funciones de 0173 y 0805 y conserva sus permisos y sus
-- reglas: las llama el jefe o su suplente vigente, para su servicio.
--  · p_clave: repetir el mismo envío contesta la misma persona, sin crear otra. Sin clave, como antes.
-- Varias unidades: la unidad y el servicio salen de la sesión, y las fechas son las del servicio, no las de una zona fija.

drop function app.fn_alta_residente(text, text, uuid, text, boolean, date);
create function app.fn_alta_residente(
  p_nombre text, p_grado text, p_guardia uuid, p_matricula text default null, p_rotante boolean default false,
  p_fin_rotacion date default null, p_clave uuid default null)
returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  v_previo jsonb;
  v_id uuid;
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe da de alta' using errcode = '42501';
  end if;
  v_previo := app.guardado_repetido(p_clave, 'alta_residente', jsonb_build_object(
    'nombre', p_nombre, 'grado', p_grado, 'guardia', p_guardia, 'matricula', p_matricula, 'rotante', p_rotante,
    'fin', p_fin_rotacion));
  if v_previo is not null then
    return (v_previo ->> 'id')::uuid;
  end if;
  if p_guardia is null or not exists (select from public.guardias g
                                       where g.id = p_guardia and g.servicio_id = v_servicio and g.activa) then
    raise exception 'Elige la guardia del residente' using errcode = '22023';
  end if;
  if p_fin_rotacion is not null and p_fin_rotacion < app.hoy_del_servicio(v_servicio) then
    raise exception 'La fecha de fin ya pasó' using errcode = '22023';
  end if;
  insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
  values (v_unidad, v_servicio, 'residente', btrim(regexp_replace(p_nombre, '\s+', ' ', 'g')))
  returning id into v_id;
  insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado, rotante, fin_rotacion)
  values (v_id, v_unidad, v_servicio, nullif(regexp_replace(coalesce(p_matricula, ''), '[\s.-]', '', 'g'), ''),
          p_grado, coalesce(p_rotante, false) or p_fin_rotacion is not null, p_fin_rotacion);
  insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
  values (v_unidad, v_servicio, v_id, p_guardia, app.dia_de_guardia(now()));
  perform app.guardado_listo(p_clave, jsonb_build_object('id', v_id));
  return v_id;
end $$;

drop function app.fn_alta_medico_base(text, text, public.turno_laboral, boolean);
create function app.fn_alta_medico_base(
  p_nombre text, p_matricula text, p_turno public.turno_laboral default null, p_entra_al_rol boolean default false,
  p_clave uuid default null)
returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  v_previo jsonb;
  v_id uuid;
  v_orden smallint;
  v_matricula text := nullif(regexp_replace(coalesce(p_matricula, ''), '[\s.-]', '', 'g'), '');
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe da de alta' using errcode = '42501';
  end if;
  v_previo := app.guardado_repetido(p_clave, 'alta_medico_base', jsonb_build_object(
    'nombre', p_nombre, 'matricula', p_matricula, 'turno', p_turno, 'rol', p_entra_al_rol));
  if v_previo is not null then
    return (v_previo ->> 'id')::uuid;
  end if;
  if v_matricula is null then
    raise exception 'El médico de base lleva matrícula' using errcode = '23502';
  end if;
  insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
  values (v_unidad, v_servicio, 'medico_base', btrim(regexp_replace(p_nombre, '\s+', ' ', 'g')))
  returning id into v_id;
  if p_entra_al_rol then
    -- Mismo candado que el rol: dos altas a la vez no toman el mismo lugar.
    perform from public.servicios s where s.id = v_servicio for no key update;
    select coalesce(max(m.orden_rol), 0) + 1 into v_orden
      from public.medicos_base m where m.servicio_id = v_servicio;
  end if;
  insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
  values (v_id, v_unidad, v_servicio, v_matricula, p_turno, v_orden);
  perform app.guardado_listo(p_clave, jsonb_build_object('id', v_id));
  return v_id;
end $$;

do $$
declare
  f text;
begin
  foreach f in array array['app.fn_alta_residente(text, text, uuid, text, boolean, date, uuid)',
                           'app.fn_alta_medico_base(text, text, public.turno_laboral, boolean, uuid)'] loop
    execute format('comment on function %s is %L', f,
      'guardado: solo agrega a una persona nueva; p_clave evita darla de alta dos veces');
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
