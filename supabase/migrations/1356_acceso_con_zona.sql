-- 1356 · Base: el contexto de acceso y los estados de sesión y de cuenta traen la zona de la unidad.
-- Origen: docs/propuestas/fase-2-hospitales-y-hora.md §2 (Hora, regla 4): la zona llega en la lectura que ya se hace.
-- Solo se agrega `zona_horaria` al final; las demás columnas y las reglas quedan igual, de la definición vigente. Se
-- borran y se crean porque cambia lo que devuelven; conservan sus permisos y su nota.
--
-- Varias unidades: la zona es la de la unidad de la sesión o de la cuenta; nada llega de quien llama.

drop function app.contexto_acceso();
CREATE FUNCTION app.contexto_acceso()
 RETURNS TABLE(personal_id uuid, nombre text, unidad_id uuid, grupo text, servicio_id uuid, servicio_anfitrion_id uuid, servicio_origen_nombre text, via text, es_moderador boolean, referencia uuid, empresa text,
               zona_horaria text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  s public.sesiones_dispositivo := app.sesion();
  j public.personal;
  m public.personal;
  v_anfitrion uuid;
begin
  if s.id is not null then
    if s.ambito = 'proveedor' then
      -- El proveedor: sin servicio de Piso ni colegiada; su empresa y la referencia de Quirófano.
      return query
        select p.id, p.nombre_completo, s.unidad_id, 'proveedor'::text, null::uuid, null::uuid,
               null::text, 'sesion'::text, false, pm.referencia_externa, pm.empresa_nombre,
               app.zona_horaria_unidad(s.unidad_id)
          from public.personal p
          join public.proveedores_miembros pm on pm.personal_id = p.id and pm.servicio_id = p.servicio_id
                                              and pm.unidad_id = p.unidad_id
         where p.id = s.personal_declarado_id and p.servicio_id = s.servicio_id
           and p.unidad_id = s.unidad_id and p.activo and p.tipo = 'proveedor';
      return;
    end if;
    v_anfitrion := app.anfitrion_de(s.unidad_id);
    if s.ambito = 'colegiada' then
      -- La colegiada: sin servicio de Piso; su anfitrión, su servicio de origen y su referencia.
      return query
        select p.id, p.nombre_completo, s.unidad_id, p.tipo::text, null::uuid,
               v_anfitrion, c.servicio_origen_nombre, 'sesion'::text, false,
               case when c.referencia_externa ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                    then c.referencia_externa::uuid end,
               null::text, app.zona_horaria_unidad(s.unidad_id)
          from public.personal p
          join public.colegiada_miembros c on c.personal_id = p.id and c.servicio_id = p.servicio_id
                                           and c.unidad_id = p.unidad_id
         where p.id = s.personal_declarado_id and p.servicio_id = s.servicio_id
           and p.unidad_id = s.unidad_id and p.activo
           and p.tipo in ('colegiada_medico', 'colegiada_asistente')
           and s.servicio_id = v_anfitrion;
      return;
    end if;
    -- Sesión de dispositivo vigente (su equipo o la computadora del piso con su nombre): la
    -- persona que la usa, de ESE servicio. Solo médico de base y residente (un jefe nunca obtiene
    -- su papel desde un dispositivo).
    return query
      select p.id, p.nombre_completo, s.unidad_id, p.tipo::text, s.servicio_id,
             case when s.servicio_id = v_anfitrion then v_anfitrion end, null::text, 'sesion'::text, false,
             null::uuid, null::text, app.zona_horaria_unidad(s.unidad_id)
        from public.personal p
       where p.id = s.personal_declarado_id and p.servicio_id = s.servicio_id
         and p.unidad_id = s.unidad_id and p.activo
         and p.tipo in ('medico_base', 'residente');
    return;
  end if;
  j := app.jefe();
  m := app.moderador();
  if j.id is not null then
    v_anfitrion := app.anfitrion_de(j.unidad_id);
    return query
      select j.id, j.nombre_completo, j.unidad_id,
             case when j.tipo = 'jefe' then 'jefe' else 'suplente' end, j.servicio_id,
             case when j.servicio_id = v_anfitrion or m.id is not null then v_anfitrion end,
             null::text, 'cuenta'::text, m.id is not null, null::uuid, null::text,
             app.zona_horaria_unidad(j.unidad_id);
    return;
  end if;
  if m.id is not null then
    v_anfitrion := app.anfitrion_de(m.unidad_id);
    return query
      select m.id, m.nombre_completo, m.unidad_id, 'moderador'::text, null::uuid, v_anfitrion,
             (select sv.nombre from public.servicios sv
               where sv.id = m.servicio_id and sv.unidad_id = m.unidad_id and sv.id <> v_anfitrion),
             'cuenta'::text, true, null::uuid, null::text, app.zona_horaria_unidad(m.unidad_id);
  end if;
end $function$;
revoke all on function app.contexto_acceso() from public, anon, authenticated, service_role;
grant execute on function app.contexto_acceso() to authenticated;

drop function app.fn_estado_sesion(boolean);
CREATE FUNCTION app.fn_estado_sesion(p_marcar boolean DEFAULT true)
 RETURNS TABLE(estado text, ambito text, compartida boolean, nombre_fijo boolean, personal_id uuid, personal_nombre text, tiene_passkey boolean, tiene_pin boolean, bloqueo_min integer, por_persona boolean, recordado boolean, tiene_pin_6 boolean, zona_horaria text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  s public.sesiones_dispositivo;
  e text;
  v_por_persona boolean;
begin
  select * into s from public.sesiones_dispositivo x where x.id = auth.uid();
  if s.id is null then
    return;
  end if;
  e := case when coalesce(p_marcar, true) then app.fn_marcar_actividad() else app.estado_de_sesion(s) end;
  v_por_persona := s.nombre_fijo and (s.origen in ('pin', 'passkey', 'codigo') or s.migrada_en is not null);
  return query
    select e, s.ambito::text, s.compartida, s.nombre_fijo,
           case when s.nombre_fijo then s.personal_declarado_id end,
           case when s.nombre_fijo then (select p.nombre_completo from public.personal p where p.id = s.personal_declarado_id) end,
           exists (select from privado.credenciales_webauthn c where c.sesion_id = s.id and c.revocada_en is null)
             or (v_por_persona and s.origen = 'passkey'
                 and exists (select from privado.credenciales_webauthn c
                              where c.personal_id = s.personal_declarado_id and c.auth_user_id is null
                                and c.revocada_en is null)),
           -- Solo de la propia persona y solo en su dispositivo: nunca de otros.
           s.nombre_fijo and exists (select from privado.pines k
                                      where k.personal_id = s.personal_declarado_id and k.hash is not null
                                        and k.apagado_en is null),
           case when s.compartida then app.parametro_acceso(s.servicio_id, 'bloqueo_piso_min', 3)
                when s.nombre_fijo then app.parametro_acceso(s.servicio_id, 'bloqueo_personal_min', 15) end,
           v_por_persona,
           s.recordado,
           s.nombre_fijo and exists (select from privado.pines k
                                      where k.personal_id = s.personal_declarado_id and k.hash is not null
                                        and k.version = 2 and k.apagado_en is null),
           app.zona_horaria_unidad(s.unidad_id);
end $function$;
revoke all on function app.fn_estado_sesion(boolean) from public, anon, authenticated, service_role;
grant execute on function app.fn_estado_sesion(boolean) to authenticated;
comment on function app.fn_estado_sesion(boolean) is
  'guardado: solo anota que ese equipo se está usando; no lo escribe una persona';

drop function app.fn_estado_cuenta();
CREATE FUNCTION app.fn_estado_cuenta()
 RETURNS TABLE(personal_id uuid, nombre text, titular boolean, suplencia_vigente boolean, requiere_segundo_factor boolean, tiene_passkey boolean, verificada boolean, grupo text, zona_horaria text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
begin
  return query
    with c as (
      select p.*,
             exists (select from public.suplencias_jefatura s
                      where s.personal_id = p.id and s.anulado_en is null
                        and app.fecha_local(now(), (select u.zona_horaria from public.unidades u
                                                     where u.id = p.unidad_id))
                            between s.desde and s.hasta) as suplencia,
             exists (select from public.moderadores_colegiada k
                      where k.personal_id = p.id and k.personal_servicio_id = p.servicio_id
                        and k.unidad_id = p.unidad_id and k.anulado_en is null
                        and k.servicio_id = app.anfitrion_de(p.unidad_id)) as membresia
        from public.personal p
       where p.auth_user_id = auth.uid() and p.activo
    )
    select c.id, c.nombre_completo, c.tipo = 'jefe', c.suplencia,
           c.requiere_segundo_factor,
           exists (select from privado.credenciales_webauthn w
                    where w.auth_user_id = auth.uid() and w.revocada_en is null),
           exists (select from privado.segundo_factor_sesiones v
                    where v.user_id = auth.uid() and v.sesion_auth = app.sesion_auth_id()
                      and v.verificado_en > now() - interval '12 hours'
                      and v.confirmado_en > now() - interval '7 days'),
           case when c.tipo = 'jefe' then 'jefe'
                when c.suplencia then 'suplente'
                when c.membresia or c.tipo = 'moderador' then 'moderador'
                else c.tipo::text end,
           app.zona_horaria_unidad(c.unidad_id)
      from c;
end $function$;
revoke all on function app.fn_estado_cuenta() from public, anon, authenticated, service_role;
grant execute on function app.fn_estado_cuenta() to authenticated;
