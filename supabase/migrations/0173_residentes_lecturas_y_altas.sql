-- Residentes aparte, parte 2: todas las funciones, vistas y altas leen lo propio de cada tipo de
-- su tabla (0171). Las columnas de personal se retiran después (0175), cuando nada las usa.
--
-- 1. Lugar en el rol y fin del acceso: app.orden_rol(persona) (medicos_base) y
--    app.fin_de_acceso(persona) (residentes.fin_rotacion). Toda función de app que aún lea
--    <alias>.orden_rol o <alias>.acceso_hasta de personal se reescribe aquí con esas dos (el
--    resto del cuerpo queda igual y conserva sus grants): rol, ingreso, carga por médico,
--    tratante al asignar cama, canje de enlace, enlace personal, estado de la sesión, computadora
--    del piso y mantenimiento de accesos. Se hace sobre la definición VIGENTE de cada función
--    (pg_get_functiondef), así que también alcanza a las que otra migración haya cambiado antes,
--    y no vuelve a tocar lo ya reescrito (app.orden_rol( no coincide): re-ejecutable.
-- 2. app.fn_ordenar_rol escribe el orden en medicos_base (misma regla y misma barrera: corre
--    con la sesión del jefe y la RLS).
-- 3. Altas atómicas (persona + sus datos propios en una transacción, como pide el disparador
--    diferido de 0171): app.fn_alta_medico_base y app.fn_alta_residente (este con su guardia).
-- 4. public.personal_lista y app.personal_para_piso dicen también grado y guardia vigente del
--    residente ("R2 · Guardia A") para la lista de nombres, la entrega y la computadora del piso.

-- ── 1. Lecturas con nombre ─────────────────────────────────────────────────────
create or replace function app.orden_rol(persona uuid) returns smallint
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select m.orden_rol from public.medicos_base m where m.personal_id = persona
$$;
revoke all on function app.orden_rol(uuid) from public, anon, authenticated, service_role;

-- Último día con acceso (residente rotante); nulo = sin fecha de fin.
create or replace function app.fin_de_acceso(persona uuid) returns date
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select r.fin_rotacion from public.residentes r where r.personal_id = persona
$$;
revoke all on function app.fin_de_acceso(uuid) from public, anon, authenticated, service_role;

do $$
declare
  f record;
  antes text;
  despues text;
begin
  for f in
    select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'app' and p.prokind = 'f'
       and p.proname not in ('orden_rol', 'fin_de_acceso', 'fn_ordenar_rol', 'fn_alta_medico_base')
       and p.prosrc ~ '\m\w+\.(orden_rol|acceso_hasta)\M(?!\()'
  loop
    antes := pg_get_functiondef(f.oid);
    despues := regexp_replace(antes, '\m(\w+)\.orden_rol\M(?!\()', 'app.orden_rol(\1.id)', 'g');
    despues := regexp_replace(despues, '\m(\w+)\.acceso_hasta\M(?!\()', 'app.fin_de_acceso(\1.id)', 'g');
    execute despues;
  end loop;
end $$;

-- ── 2. Orden del rol ───────────────────────────────────────────────────────────
create or replace function app.fn_ordenar_rol(orden uuid[]) returns integer
language plpgsql set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_total integer := coalesce(cardinality(orden), 0);
  v_validos integer;
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe ordena el rol' using errcode = '42501';
  end if;
  if v_total <> (select count(distinct x) from unnest(orden) x where x is not null) then
    raise exception 'El rol no puede repetir ni dejar huecos' using errcode = '22023';
  end if;
  select count(*) into v_validos
    from public.personal p join public.medicos_base m on m.personal_id = p.id
   where p.id = any (orden) and p.servicio_id = v_servicio
     and p.tipo = 'medico_base' and p.activo;
  if v_validos <> v_total then
    raise exception 'En el rol solo entran médicos de base activos del servicio' using errcode = '22023';
  end if;

  set constraints public.medicos_base_orden_rol_unico deferred;
  update public.medicos_base m set orden_rol = null
   where m.servicio_id = v_servicio and m.orden_rol is not null and not (m.personal_id = any (orden));
  update public.medicos_base m set orden_rol = o.lugar
    from unnest(orden) with ordinality as o (id, lugar)
   where m.personal_id = o.id and m.servicio_id = v_servicio and m.orden_rol is distinct from o.lugar;
  set constraints public.medicos_base_orden_rol_unico immediate;
  return v_total;
end $$;

-- ── 3. Altas ───────────────────────────────────────────────────────────────────
-- Médico de base: nombre, matrícula, turno y, si entra al rol, al final.
create or replace function app.fn_alta_medico_base(
  p_nombre text, p_matricula text, p_turno public.turno_laboral default null,
  p_entra_al_rol boolean default false
) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  v_id uuid;
  v_orden smallint;
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe da de alta' using errcode = '42501';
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
  values (v_id, v_unidad, v_servicio, nullif(regexp_replace(coalesce(p_matricula, ''), '[\s.-]', '', 'g'), ''),
          p_turno, v_orden);
  return v_id;
end $$;
revoke all on function app.fn_alta_medico_base(text, text, public.turno_laboral, boolean)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_alta_medico_base(text, text, public.turno_laboral, boolean) to authenticated;

-- Residente: nombre, grado, guardia (obligatoria: todo residente pertenece a una, de planta o
-- rotante; desde el día de guardia de hoy), matrícula (opcional) y rotante con fecha de fin
-- (opcional).
create or replace function app.fn_alta_residente(
  p_nombre text, p_grado text, p_guardia uuid, p_matricula text default null,
  p_rotante boolean default false, p_fin_rotacion date default null
) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  v_id uuid;
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe da de alta' using errcode = '42501';
  end if;
  if p_guardia is null or not exists (select from public.guardias g
                                       where g.id = p_guardia and g.servicio_id = v_servicio and g.activa) then
    raise exception 'Elige la guardia del residente' using errcode = '22023';
  end if;
  if p_fin_rotacion is not null and p_fin_rotacion < app.fecha_merida(now()) then
    raise exception 'La fecha de fin ya pasó' using errcode = '22023';
  end if;
  insert into public.personal (unidad_id, servicio_id, tipo, nombre_completo)
  values (v_unidad, v_servicio, 'residente', btrim(regexp_replace(p_nombre, '\s+', ' ', 'g')))
  returning id into v_id;
  insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado, rotante, fin_rotacion)
  values (v_id, v_unidad, v_servicio, nullif(regexp_replace(coalesce(p_matricula, ''), '[\s.-]', '', 'g'), ''),
          p_grado, coalesce(p_rotante, false) or p_fin_rotacion is not null, p_fin_rotacion);
  insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
  values (v_unidad, v_servicio, v_id, p_guardia, app.fecha_merida(app.guardia_desde()));
  return v_id;
end $$;
revoke all on function app.fn_alta_residente(text, text, uuid, text, boolean, date)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_alta_residente(text, text, uuid, text, boolean, date) to authenticated;

-- ── 4. Lista de nombres con grado y guardia ────────────────────────────────────
-- Guardia vigente de un residente en un día de guardia (nula si no tiene o está desactivada).
create or replace function app.guardia_de(persona uuid, dia date) returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select g.nombre
    from public.guardia_asignaciones a
    join public.guardias g on g.id = a.guardia_id and g.activa
   where a.residente_id = persona and a.anulado_en is null
     and a.desde <= dia and (a.hasta is null or a.hasta >= dia)
   limit 1
$$;
revoke all on function app.guardia_de(uuid, date) from public, anon, authenticated, service_role;

-- "R2 · Guardia A" (lo que se ve junto al nombre de un residente); nulo para los demás.
create or replace function app.detalle_persona(persona uuid, dia date default null) returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select nullif(concat_ws(' · ', r.grado,
                          'Guardia ' || app.guardia_de(r.personal_id,
                                                       coalesce(dia, app.fecha_merida(app.guardia_desde())))), '')
    from public.residentes r where r.personal_id = persona
$$;
revoke all on function app.detalle_persona(uuid, date) from public, anon, authenticated, service_role;

-- La vista es security_invoker: lee residentes, asignaciones y guardias con la RLS de quien
-- consulta (jefe, personal o quirófano de su servicio).
create or replace view public.personal_lista with (security_invoker = true) as
  select p.id, p.nombre_completo, p.tipo, r.grado, g.nombre as guardia
    from public.personal p
    left join public.residentes r on r.personal_id = p.id
    left join lateral (
      select gg.nombre
        from public.guardia_asignaciones a
        join public.guardias gg on gg.id = a.guardia_id and gg.activa
       where a.residente_id = p.id and a.anulado_en is null
         and a.desde <= app.fecha_merida(app.guardia_desde())
         and (a.hasta is null or a.hasta >= app.fecha_merida(app.guardia_desde()))
       limit 1) g on true
   where p.activo;
revoke all on public.personal_lista from public, anon, authenticated, service_role;
grant select on public.personal_lista to authenticated;

-- Computadora del piso: la lista para elegir nombre, con el detalle del residente.
drop function if exists app.personal_para_piso();
create function app.personal_para_piso()
returns table (id uuid, nombre_completo text, tipo public.tipo_personal, detalle text)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.sesiones_dispositivo;
begin
  select * into s from public.sesiones_dispositivo x where x.id = auth.uid() and x.revocada_en is null;
  if s.id is null or not s.compartida or app.estado_de_sesion(s) = 'cerrada' then
    return;
  end if;
  return query
    select p.id, p.nombre_completo, p.tipo, app.detalle_persona(p.id)
      from public.personal p
     where p.servicio_id = s.servicio_id and p.activo and p.tipo <> 'jefe'
       and (app.fin_de_acceso(p.id) is null or app.fin_de_acceso(p.id) >= app.fecha_merida(now()))
     order by p.nombre_completo;
end $$;
revoke all on function app.personal_para_piso() from public, anon, authenticated, service_role;
grant execute on function app.personal_para_piso() to authenticated;
