-- 1365 · Acceso: el alta de un residente, el detalle de una persona, los turnos y la lista de personal en la hora de su
-- hospital.
-- Origen: docs/propuestas/fase-2-hospitales-y-hora.md §2 (Hora, regla 2) y §3. Se parte de la definición vigente de cada
-- una (fn_alta_residente, de la 1332); solo cambia de dónde sale la hora. Mismas firmas y permisos.
--
--  · fn_alta_residente: la guardia empieza el día de guardia del servicio.
--  · detalle_persona: «Guardia X», la del día de guardia del servicio de la persona.
--  · tomar_turno y fn_tomar_turno: el día, el horario de atención y la fecha del turno.
--  · personal_lista: la guardia de hoy. La RLS ya limita la lista al servicio de la sesión, así que usa su zona.
--
-- Varias unidades: la zona sale del servicio de la sesión o del renglón; nada llega de quien llama.

CREATE OR REPLACE FUNCTION app.fn_alta_residente(p_nombre text, p_grado text, p_guardia uuid, p_matricula text DEFAULT NULL::text, p_rotante boolean DEFAULT false, p_fin_rotacion date DEFAULT NULL::date, p_clave uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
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
  values (v_unidad, v_servicio, v_id, p_guardia, app.dia_de_guardia_de(v_servicio, now()));
  perform app.guardado_listo(p_clave, jsonb_build_object('id', v_id));
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION app.detalle_persona(persona uuid, dia date DEFAULT NULL::date)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  select nullif(concat_ws(' · ', r.grado,
                          'Guardia ' || app.guardia_de(r.personal_id,
                                                       coalesce(dia, app.dia_de_guardia_de(r.servicio_id, now())))), '')
    from public.residentes r where r.personal_id = persona
$function$;

CREATE OR REPLACE FUNCTION app.tomar_turno(p_servicio uuid, p_nss text, p_curp text, p_nombre text, p_motivo motivo_turno, p_canal canal_turno, p_valvula boolean)
 RETURNS turnos
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_unidad uuid;
  v_config jsonb;
  v_ahora timestamp := now() at time zone app.zona_horaria_servicio(p_servicio);
  v_fecha date := v_ahora::date;
  v_jornada public.turnos_jornadas;
  v_dentro boolean;
  v_usados integer;
  v_existente public.turnos;
  v_turno public.turnos;
  v_nss text := app.nss_canonico(p_nss);
  v_curp text := app.normalizar_curp(p_curp);
begin
  if p_nss is not null and trim(p_nss) <> '' and v_nss is null then
    raise exception 'Número de afiliación no válido' using errcode = '22023';
  end if;
  if p_curp is not null and trim(p_curp) <> '' and not coalesce(app.curp_valida(v_curp), false) then
    raise exception 'CURP no válida' using errcode = '22023';
  end if;

  select s.unidad_id, c.turnos_atencion into v_unidad, v_config
    from public.servicios s
    join public.configuracion_servicio c on c.servicio_id = s.id
   where s.id = p_servicio and s.activo;
  if v_unidad is null then
    raise exception 'Servicio sin configuración' using errcode = 'P0002';
  end if;

  insert into public.turnos_jornadas (unidad_id, servicio_id, fecha)
  values (v_unidad, p_servicio, v_fecha)
  on conflict (servicio_id, fecha) do nothing;
  select * into v_jornada from public.turnos_jornadas j
   where j.servicio_id = p_servicio and j.fecha = v_fecha
     for update;

  -- Doble envío del mismo paciente: el turno que ya tiene abierto hoy.
  if v_nss is not null then
    select * into v_existente from public.turnos t
     where t.jornada_id = v_jornada.id and t.nss = v_nss and t.cerrado_en is null;
    if v_existente.id is not null then
      return v_existente;
    end if;
  end if;

  v_dentro := v_config <> '{}'::jsonb
    and extract(isodow from v_fecha)::integer in (select d::integer from jsonb_array_elements_text(v_config -> 'dias') d)
    and v_ahora::time >= (v_config ->> 'abre')::time
    and v_ahora::time < (v_config ->> 'cierra')::time;
  if not v_dentro and not p_valvula then
    raise exception 'Fuera del horario de atención' using errcode = 'GT001';
  end if;

  select count(*) into v_usados from public.turnos t
   where t.jornada_id = v_jornada.id and not t.fuera_de_cupo;
  if v_dentro and v_usados >= (v_config ->> 'cupo')::integer then
    v_dentro := false;
    if not p_valvula then
      raise exception 'Por hoy ya no hay turnos' using errcode = 'GT002';
    end if;
  end if;

  insert into public.turnos (unidad_id, servicio_id, jornada_id, numero, nss, curp, nombre, motivo,
                             canal, fuera_de_cupo)
  values (v_unidad, p_servicio, v_jornada.id, v_jornada.siguiente_numero, v_nss, v_curp,
          trim(p_nombre), p_motivo, p_canal, p_valvula and not v_dentro)
  returning * into v_turno;
  update public.turnos_jornadas set siguiente_numero = siguiente_numero + 1 where id = v_jornada.id;
  return v_turno;
end $function$;

CREATE OR REPLACE FUNCTION app.fn_tomar_turno(p_nss text, p_curp text, p_nombre text, p_motivo motivo_turno, p_canal canal_turno)
 RETURNS TABLE(numero integer, fecha date)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_sesion public.sesiones_dispositivo := app.sesion();
  v_turno public.turnos;
begin
  if v_sesion.id is null or v_sesion.ambito <> 'kiosko' then
    raise exception 'Solo desde el kiosko del servicio' using errcode = '42501';
  end if;
  if p_canal not in ('qr', 'tablet') or app.nss_canonico(p_nss) is null
     or coalesce(trim(p_curp), '') = '' then
    raise exception 'Faltan la afiliación o la CURP' using errcode = '22023';
  end if;
  v_turno := app.tomar_turno(v_sesion.servicio_id, p_nss, p_curp, p_nombre, p_motivo, p_canal, false);
  return query select v_turno.numero, app.fecha_local(v_turno.tomado_en, app.zona_horaria_servicio(v_turno.servicio_id));
end $function$;

create or replace view public.personal_lista with (security_invoker = true) as
select p.id, p.nombre_completo, p.tipo, r.grado, g.nombre as guardia
  from public.personal p
  left join public.residentes r on r.personal_id = p.id
  left join lateral (select gg.nombre
                       from public.guardia_asignaciones a
                       join public.guardias gg on gg.id = a.guardia_id and gg.activa
                      where a.residente_id = p.id and a.anulado_en is null
                        and a.desde <= app.dia_de_guardia(now())
                        and (a.hasta is null or a.hasta >= app.dia_de_guardia(now()))
                      limit 1) g on true
 where p.activo;
