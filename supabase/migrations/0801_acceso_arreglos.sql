-- 0801 · Acceso, arreglos previos (plan técnico §2 y §5, tanda 0).
--
-- Cada función parte de su definición VIGENTE (pg_get_functiondef tras 0711: la de 0080/0081 con
-- la reescritura de 0173, app.fin_de_acceso en lugar de acceso_hasta). Solo cambia lo que se dice.
--
-- a) Zona de la unidad: app.estado_de_sesion, app.canjear_enlace, app.crear_enlace_persona,
--    app.fn_desbloquear_piso y app.mantener_accesos comparan el fin del acceso con
--    app.hoy_del_servicio(<servicio de la sesión, del enlace o de la persona>) en lugar de
--    app.fecha_merida(now()). En estado_de_sesion (la base de app.sesion() y de toda la RLS) la
--    zona solo se consulta si la persona tiene fecha de fin.
--    En la computadora del piso solo desbloquean médicos de base y residentes (antes «todos menos
--    el jefe»: hoy es lo mismo; con los tipos nuevos de 0800 ya no lo sería).
-- b) app.revocar_sesion(sesion, nueva): el servidor revoca la sesión anterior de un dispositivo
--    solo si es del MISMO servicio y unidad que la sesión nueva (ya canjeada y vigente; o, cuando
--    el jefe entra con su cuenta en ese navegador, la de su fila de personal). Sustituye a
--    app.revocar_sesion(sesion), que revocaba cualquier sesión de la base.
-- c) app.fn_cerrar_equipos_de(persona): el jefe o su suplente cierra los equipos de una persona de
--    SU servicio. Las sesiones personales (con nombre fijo) se revocan; la computadora del piso
--    solo se bloquea y se le borra el nombre (no se revoca: es de todos); un dispositivo
--    compartido de otro ámbito que la tenía elegida pierde el nombre (vuelve a pedirlo). Antes la
--    app lo hacía con un update directo que también revocaba la computadora del piso.
-- d) app.mantener_accesos(): servicio por servicio (app.mantener_accesos_servicio), cada uno en
--    su propio bloque begin … exception: el error de un servicio no detiene a los demás. Cada
--    servicio usa su propio «hoy». Hace lo mismo que antes: cierra sesiones vencidas o
--    inactivas, revoca los enlaces de quien ya no tiene acceso y avisa una semana antes del fin.

-- ── a) Zona de la unidad ───────────────────────────────────────────────────────
create or replace function app.estado_de_sesion(s public.sesiones_dispositivo)
returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  a privado.actividad_sesiones;
  ultima timestamptz;
  hasta date;
begin
  if s.id is null or s.revocada_en is not null then
    return 'cerrada';
  end if;
  select * into a from privado.actividad_sesiones x where x.sesion_id = s.id;
  ultima := greatest(s.ultimo_uso_en, s.creado_en, a.actividad_en, a.desbloqueada_en);
  if ultima < now() - make_interval(days => app.parametro_acceso(s.servicio_id, 'sesion_inactiva_dias', 30)) then
    return 'cerrada';
  end if;
  if s.nombre_fijo then
    select app.fin_de_acceso(p.id) into hasta from public.personal p where p.id = s.personal_declarado_id;
    if hasta is not null then
      if hasta < app.hoy_del_servicio(s.servicio_id) then
        return 'cerrada';
      end if;
    end if;
    if a.bloqueada_en is not null and a.bloqueada_en >= coalesce(a.desbloqueada_en, '-infinity') then
      return 'bloqueada';
    end if;
    if ultima < now() - make_interval(mins => app.parametro_acceso(s.servicio_id, 'bloqueo_personal_min', 15)) then
      return 'bloqueada';
    end if;
  elsif s.compartida then
    if s.personal_declarado_id is null or a.desbloqueada_en is null
       or (a.bloqueada_en is not null and a.bloqueada_en >= a.desbloqueada_en) then
      return 'bloqueada';
    end if;
    if greatest(a.actividad_en, a.desbloqueada_en)
       < now() - make_interval(mins => app.parametro_acceso(s.servicio_id, 'bloqueo_piso_min', 3)) then
      return 'bloqueada';
    end if;
    select app.fin_de_acceso(p.id) into hasta from public.personal p where p.id = s.personal_declarado_id;
    if hasta is not null then
      if hasta < app.hoy_del_servicio(s.servicio_id) then
        return 'bloqueada';
      end if;
    end if;
  end if;
  return 'vigente';
end $$;

create or replace function app.canjear_enlace(
  token text, usuario uuid, navegador text, ip inet, reemplaza uuid default null
) returns public.sesiones_dispositivo
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  enlace privado.enlaces_acceso;
  sesion public.sesiones_dispositivo;
  persona public.personal;
  v_max integer;
  v_vigentes integer;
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
     or (enlace.personal_id is not null and (
           not persona.activo
           or (app.fin_de_acceso(persona.id) is not null
               and app.fin_de_acceso(persona.id) < app.hoy_del_servicio(enlace.servicio_id))
           or enlace.creado_en < now() - app.caducidad_enlace(enlace.servicio_id))) then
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

  insert into public.sesiones_dispositivo
    (id, servicio_id, unidad_id, ambito, enlace_id, navegador, ip, personal_declarado_id,
     nombre_fijo, compartida)
  values
    (usuario, enlace.servicio_id, enlace.unidad_id, enlace.ambito, enlace.id,
     left(navegador, 512), ip, enlace.personal_id, enlace.personal_id is not null, enlace.para_piso)
  returning * into sesion;

  if enlace.personal_id is not null then
    v_max := app.parametro_acceso(enlace.servicio_id, 'dispositivos_por_persona', 2);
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

create or replace function app.crear_enlace_persona(persona uuid)
returns text
language plpgsql security definer
set search_path = pg_catalog, extensions, public, pg_temp as $$
declare
  p public.personal;
  token text;
begin
  select * into p from public.personal x where x.id = persona for no key update;
  if p.id is null or not p.activo
     or (app.fin_de_acceso(p.id) is not null
         and app.fin_de_acceso(p.id) < app.hoy_del_servicio(p.servicio_id)) then
    raise exception 'Persona no disponible en este servicio' using errcode = 'P0002';
  end if;
  if p.tipo = 'jefe' then
    raise exception 'El jefe entra con su cuenta, no con enlace' using errcode = '22023';
  end if;
  if not exists (select from public.servicios s where s.id = p.servicio_id and s.activo) then
    raise exception 'Servicio inexistente o inactivo' using errcode = 'P0002';
  end if;
  update privado.enlaces_acceso e set revocado_en = now()
   where e.personal_id = persona and e.revocado_en is null;
  token := translate(encode(gen_random_bytes(32), 'base64'), E'+/=\n', '-_');
  insert into privado.enlaces_acceso (servicio_id, unidad_id, ambito, token_hash, personal_id)
  values (p.servicio_id, p.unidad_id, 'personal', pg_catalog.sha256(convert_to(token, 'UTF8')), p.id);
  return token;
end $$;

create or replace function app.fn_desbloquear_piso(persona uuid, pin text)
returns text
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.sesiones_dispositivo;
  p public.personal;
  r text;
begin
  select * into s from public.sesiones_dispositivo x where x.id = auth.uid() and x.revocada_en is null;
  if s.id is null or not s.compartida or app.estado_de_sesion(s) = 'cerrada' then
    raise exception 'Sin sesión de computadora del piso' using errcode = '42501';
  end if;
  select * into p from public.personal x
   where x.id = persona and x.servicio_id = s.servicio_id and x.unidad_id = s.unidad_id and x.activo
     and x.tipo in ('medico_base', 'residente')
     and (app.fin_de_acceso(x.id) is null or app.fin_de_acceso(x.id) >= app.hoy_del_servicio(s.servicio_id));
  if p.id is null then
    raise exception 'Persona no disponible en este servicio' using errcode = '42501';
  end if;
  r := app.verificar_pin(persona, s.id, pin);
  if r = 'ok' then
    update public.sesiones_dispositivo set personal_declarado_id = persona, ultimo_uso_en = now()
     where id = s.id;
    insert into privado.actividad_sesiones as a (sesion_id, actividad_en, desbloqueada_en)
    values (s.id, now(), now())
    on conflict (sesion_id) do update set actividad_en = now(), desbloqueada_en = now(), bloqueada_en = null;
    perform app.registrar_evento_acceso(s.servicio_id, 'desbloqueo_piso', persona, s.id);
  end if;
  return r;
end $$;

-- ── b) Revocar la sesión anterior de un dispositivo, solo del mismo servicio ───
drop function app.revocar_sesion(uuid);
create or replace function app.revocar_sesion(sesion uuid, nueva uuid)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid;
  v_unidad uuid;
begin
  -- El servicio y la unidad salen de la sesión nueva: la sesión de dispositivo que el servidor
  -- acaba de canjear o, cuando el jefe entra con su cuenta en ese navegador, su usuario de Auth
  -- (su fila de personal activa).
  select x.servicio_id, x.unidad_id into v_servicio, v_unidad
    from public.sesiones_dispositivo x where x.id = nueva and x.revocada_en is null;
  if v_servicio is null then
    select p.servicio_id, p.unidad_id into v_servicio, v_unidad
      from public.personal p where p.auth_user_id = nueva and p.activo;
  end if;
  if v_servicio is null then
    raise exception 'Sin sesión nueva vigente' using errcode = '42501';
  end if;
  update public.sesiones_dispositivo x
     set revocada_en = now()
   where x.id = revocar_sesion.sesion and x.id <> nueva and x.revocada_en is null
     and x.servicio_id = v_servicio and x.unidad_id = v_unidad;
end $$;

-- ── c) Jefatura: cerrar los equipos de una persona ─────────────────────────────
create or replace function app.fn_cerrar_equipos_de(persona uuid)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  v_cerradas integer;
  v_otras integer;
  r record;
  v_piso integer := 0;
begin
  if v_servicio is null or not app.es_jefe() then
    raise exception 'Solo el jefe del servicio o su suplente' using errcode = '42501';
  end if;
  if not exists (select from public.personal p
                  where p.id = persona and p.servicio_id = v_servicio and p.unidad_id = v_unidad) then
    raise exception 'Persona no disponible en este servicio' using errcode = '42501';
  end if;

  -- Sus equipos personales: se cierran.
  update public.sesiones_dispositivo s set revocada_en = now()
   where s.personal_declarado_id = persona and s.servicio_id = v_servicio and s.unidad_id = v_unidad
     and s.nombre_fijo and s.revocada_en is null;
  get diagnostics v_cerradas = row_count;

  -- La computadora del piso donde está su nombre: se bloquea y queda sin nombre.
  for r in
    select s.id from public.sesiones_dispositivo s
     where s.personal_declarado_id = persona and s.servicio_id = v_servicio and s.unidad_id = v_unidad
       and s.compartida and s.revocada_en is null
       for no key update
  loop
    insert into privado.actividad_sesiones as a (sesion_id, bloqueada_en) values (r.id, now())
    on conflict (sesion_id) do update set bloqueada_en = now();
    update public.sesiones_dispositivo set personal_declarado_id = null where id = r.id;
    perform app.registrar_evento_acceso(v_servicio, 'terminar_piso', persona, r.id, 'Por jefatura',
                                        auth.uid());
    v_piso := v_piso + 1;
  end loop;

  -- Otro dispositivo compartido que la tenía elegida: pierde el nombre.
  update public.sesiones_dispositivo s set personal_declarado_id = null
   where s.personal_declarado_id = persona and s.servicio_id = v_servicio and s.unidad_id = v_unidad
     and not s.nombre_fijo and not s.compartida and s.revocada_en is null;
  get diagnostics v_otras = row_count;

  if v_cerradas + v_piso + v_otras > 0 then
    perform app.registrar_evento_acceso(v_servicio, 'accesos_cerrados_por_persona', persona, null,
      format('Por jefatura: %s equipos cerrados, %s del piso bloqueados', v_cerradas + v_otras, v_piso),
      auth.uid());
  end if;
  return v_cerradas + v_piso + v_otras;
end $$;

-- ── d) Tarea diaria, servicio por servicio ─────────────────────────────────────
-- Lo de un servicio (su «hoy» en la zona de su unidad). Interna: solo la llama mantener_accesos.
create or replace function app.mantener_accesos_servicio(p_servicio uuid)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  hoy date := app.hoy_del_servicio(p_servicio);
  r record;
  n integer := 0;
begin
  for r in
    select s.* from public.sesiones_dispositivo s
     where s.servicio_id = p_servicio and s.revocada_en is null and app.estado_de_sesion(s) = 'cerrada'
  loop
    update public.sesiones_dispositivo set revocada_en = now() where id = r.id and revocada_en is null;
    perform app.registrar_evento_acceso(r.servicio_id,
      case when r.nombre_fijo and exists (select from public.personal p
                                           where p.id = r.personal_declarado_id and app.fin_de_acceso(p.id) < hoy)
           then 'acceso_vencido' else 'sesion_inactiva_cerrada' end,
      r.personal_declarado_id, r.id);
    n := n + 1;
  end loop;

  update privado.enlaces_acceso e set revocado_en = now()
    from public.personal p
   where e.personal_id = p.id and e.servicio_id = p_servicio and p.servicio_id = p_servicio
     and e.revocado_en is null and app.fin_de_acceso(p.id) < hoy;

  for r in
    select p.* from public.personal p
     where p.servicio_id = p_servicio and p.activo and app.fin_de_acceso(p.id) between hoy and hoy + 7
  loop
    perform app.fn_notificar(r.servicio_id, 'rotante_por_vencer', 'atencion',
      format('El acceso de %s termina el %s', r.nombre_completo, to_char(app.fin_de_acceso(r.id), 'DD/MM/YYYY')),
      'rotante_por_vencer:' || r.id::text || ':' || app.fin_de_acceso(r.id)::text,
      'Si sigue en el servicio, cambia su fecha de fin en la plantilla.', null, 'personal', r.id);
  end loop;
  return n;
end $$;

-- Todos los servicios (activos o no, como antes: una sesión de un servicio dado de baja también se
-- cierra), cada uno aparte. Devuelve cuántas sesiones cerró en total.
create or replace function app.mantener_accesos()
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v record;
  n integer := 0;
begin
  for v in select x.id from public.servicios x order by x.id loop
    begin
      n := n + app.mantener_accesos_servicio(v.id);
    exception when others then
      raise warning 'Mantenimiento de accesos del servicio %: % (%)', v.id, sqlerrm, sqlstate;
    end;
  end loop;
  return n;
end $$;

-- ── Ejecución (misma lista en 999) ─────────────────────────────────────────────
revoke all on function app.revocar_sesion(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function app.fn_cerrar_equipos_de(uuid) from public, anon, authenticated, service_role;
revoke all on function app.mantener_accesos_servicio(uuid) from public, anon, authenticated, service_role;
grant execute on function app.revocar_sesion(uuid, uuid) to service_role;
grant execute on function app.fn_cerrar_equipos_de(uuid) to authenticated;
