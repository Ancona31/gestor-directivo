-- 1611 · Acceso: todo acceso lleva una persona elegida, y lo exige la base.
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

create or replace function app.canjear_enlace(token text, usuario uuid, navegador text, ip inet, reemplaza uuid DEFAULT NULL::uuid)
 RETURNS sesiones_dispositivo
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
as $$
declare
  enlace privado.enlaces_acceso;
  sesion public.sesiones_dispositivo;
  persona public.personal;
  v_max integer;
  v_vigentes integer;
  v_recordados integer;
begin
  select e.* into enlace
    from privado.enlaces_acceso e
    join public.servicios s on s.id = e.servicio_id and s.activo
   where e.token_hash = pg_catalog.sha256(convert_to(coalesce(token, ''), 'UTF8'))
     and e.revocado_en is null
  -- Candado exclusivo del enlace: canjes simultáneos del mismo enlace se forman en fila (el
  -- máximo de dispositivos no se rebasa); regeneración, revocación y baja esperan a que termine.
     for no key update of e;
  if enlace.personal_id is not null then
    select * into persona from public.personal p where p.id = enlace.personal_id;
  end if;
  if enlace.id is null or enlace.agotado_en is not null
     -- Todo acceso lleva una persona elegida; la computadora del piso la pide al entrar, con su PIN.
     or (enlace.personal_id is null and not enlace.para_piso)
     or (enlace.personal_id is not null and (
           not persona.activo
           or app.sin_empezar(persona.id) or (app.fin_de_acceso(persona.id) is not null
               and app.fin_de_acceso(persona.id) < app.hoy_del_servicio(enlace.servicio_id))
           or enlace.creado_en < now() - app.caducidad_enlace(enlace.servicio_id)))
     -- Transición terminada: el enlace personal ya no sirve (la computadora del piso, sí).
     or (enlace.personal_id is not null and not app.transicion_vigente(enlace.servicio_id)) then
    raise exception 'Enlace no válido' using errcode = '28000';
  end if;

  if not exists (select from auth.users u where u.id = usuario and u.is_anonymous) then
    raise exception 'El usuario de la sesión debe ser anónimo' using errcode = '22023';
  end if;

  -- El mismo dispositivo que vuelve a abrir su enlace: la sesión anterior no cuenta.
  if reemplaza is not null then
    update public.sesiones_dispositivo
       set revocada_en = now()
     where id = reemplaza and enlace_id = enlace.id and revocada_en is null;
  end if;

  v_max := app.parametro_acceso(enlace.servicio_id, 'dispositivos_por_persona', 2);
  -- Equipos recordados de la persona (de enlace, migrados o del acceso nuevo): el máximo es por
  -- persona. Con 2 ya ocupados, este teléfono no queda recordado.
  if enlace.personal_id is not null then
    select count(*) into v_recordados from public.sesiones_dispositivo x
     where x.personal_declarado_id = persona.id and x.servicio_id = enlace.servicio_id
       and x.unidad_id = enlace.unidad_id and x.nombre_fijo and x.recordado and x.revocada_en is null
       and app.estado_de_sesion(x) <> 'cerrada';
  end if;

  insert into public.sesiones_dispositivo
    (id, servicio_id, unidad_id, ambito, enlace_id, navegador, ip, personal_declarado_id,
     nombre_fijo, compartida, origen, recordado)
  values
    (usuario, enlace.servicio_id, enlace.unidad_id, enlace.ambito, enlace.id,
     left(navegador, 512), ip, enlace.personal_id, enlace.personal_id is not null, enlace.para_piso,
     case when enlace.para_piso then 'piso' else 'enlace' end,
     enlace.personal_id is not null and v_recordados < v_max)
  returning * into sesion;

  if enlace.personal_id is not null then
    select count(*) into v_vigentes from public.sesiones_dispositivo x
     where x.enlace_id = enlace.id and x.revocada_en is null;
    if v_vigentes >= v_max then
      update privado.enlaces_acceso set agotado_en = now() where id = enlace.id;
      perform app.registrar_evento_acceso(enlace.servicio_id, 'enlace_agotado', persona.id, sesion.id);
    end if;
    if reemplaza is null then
      perform app.registrar_evento_acceso(enlace.servicio_id, 'dispositivo_nuevo', persona.id, sesion.id,
                                          left(navegador, 200));
      perform app.fn_notificar(enlace.servicio_id, 'dispositivo_nuevo', 'atencion',
        format('%s registró un dispositivo nuevo', persona.nombre_completo),
        'dispositivo_nuevo:' || sesion.id::text,
        format('Dispositivo %s de %s.', v_vigentes, v_max), null, 'sesion_dispositivo', sesion.id);
      perform app.fn_notificar(enlace.servicio_id, 'dispositivo_nuevo', 'atencion',
        'Se registró un dispositivo nuevo con tu enlace',
        'dispositivo_nuevo_persona:' || sesion.id::text,
        '¿No fuiste tú? Cierra ese dispositivo.', persona.id, 'sesion_dispositivo', sesion.id);
    end if;
  end if;

  return sesion;
end $$;

create or replace function app.estado_de_sesion(s sesiones_dispositivo)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
as $$
declare
  a privado.actividad_sesiones;
  ultima timestamptz;
  v_inicio date;
  v_fin date;
  v_hoy date;
  v_por_empezar boolean := false;
  -- Los plazos del servicio, leídos una vez.
  b jsonb;
  -- Equipo de una persona del acceso nuevo (no un enlace sin migrar ni la computadora del piso).
  v_por_persona boolean := s.nombre_fijo and (s.origen in ('pin', 'passkey', 'codigo') or s.migrada_en is not null);
begin
  -- Un equipo que entró con un enlace es de la persona de ese enlace, o no abre.
  if s.id is null or s.revocada_en is not null or (s.origen = 'enlace' and not s.nombre_fijo) then
    return 'cerrada';
  end if;
  select * into a from privado.actividad_sesiones x where x.sesion_id = s.id;
  select c.banderas into b from public.configuracion_servicio c where c.servicio_id = s.servicio_id;
  ultima := greatest(s.ultimo_uso_en, s.creado_en, a.actividad_en, a.desbloqueada_en);
  if v_por_persona and s.recordado then
    if ultima < now() - make_interval(days => app.parametro_de(b, 'equipo_cierre_dias', 180)) then
      return 'cerrada';
    end if;
  elsif ultima < now() - make_interval(days => app.parametro_de(b, 'sesion_inactiva_dias', 30)) then
    return 'cerrada';
  end if;
  if s.personal_declarado_id is not null then
    select r.inicio_rotacion, r.fin_rotacion into v_inicio, v_fin from public.residentes r
     where r.personal_id = s.personal_declarado_id and r.servicio_id = s.servicio_id;
    if v_inicio is not null or v_fin is not null then
      v_hoy := app.hoy_del_servicio(s.servicio_id);
      if (coalesce(v_inicio > v_hoy, false) or coalesce(v_fin < v_hoy, false)) and not app.dentro_de_su_rotacion(s.personal_declarado_id) then
        v_por_empezar := s.nombre_fijo and s.origen = 'codigo' and app.sin_empezar(s.personal_declarado_id);
        if not v_por_empezar then
          return case when s.compartida and not s.nombre_fijo then 'bloqueada' else 'cerrada' end;
        end if;
      end if;
    end if;
  end if;
  if s.nombre_fijo then
    if v_por_persona and not s.recordado
       and s.creado_en < now() - make_interval(hours => app.parametro_de(b, 'solo_esta_vez_horas', 12)) then
      return 'cerrada';
    end if;
    if v_por_empezar then
      return 'por_empezar';
    end if;
    if v_por_persona and s.recordado
       and ultima < now() - make_interval(days => app.parametro_de(b, 'requiere_pin_dias', 30)) then
      return 'requiere_pin';
    end if;
    if a.bloqueada_en is not null and a.bloqueada_en >= coalesce(a.desbloqueada_en, '-infinity') then
      return 'bloqueada';
    end if;
    if ultima < now() - make_interval(mins => app.parametro_de(b, 'bloqueo_personal_min', 15)) then
      return 'bloqueada';
    end if;
  elsif s.compartida then
    if s.personal_declarado_id is null or a.desbloqueada_en is null
       or (a.bloqueada_en is not null and a.bloqueada_en >= a.desbloqueada_en) then
      return 'bloqueada';
    end if;
    if greatest(a.actividad_en, a.desbloqueada_en)
       < now() - make_interval(mins => app.parametro_de(b, 'bloqueo_piso_min', 3)) then
      return 'bloqueada';
    end if;
  end if;
  return 'vigente';
end $$;

comment on column privado.enlaces_acceso.personal_id is 'La persona del enlace. Vigente, solo falta en el de la computadora del piso (para_piso).';
