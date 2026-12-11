-- 0808 · Acceso, transición desde los enlaces personales (plan técnico docs/propuestas/
-- acceso-plan-tecnico.md §1 «Transición», §2, §3.8–3.9 y tanda 3 K; especificación
-- docs/especificacion/acceso.md §6.6 y §8; maqueta docs/especificacion/origen/maquetas/acceso.html,
-- sección L).
--
-- 1. privado.transicion_acceso (servicio_id, unidad_id, enlaces_hasta): por SERVICIO, la fecha en
--    que se apagan sus enlaces personales. Los enlaces sirven 30 días desde el arranque del
--    servicio con el acceso nuevo: hasta el día anterior a enlaces_hasta (en la zona de su unidad);
--    enlaces_hasta es el día en que ya no sirven («Los enlaces se van a apagar el 8 ene»). Se siembra
--    con hoy + 30 para cada servicio que ya existe, y un disparador la siembra igual para cada
--    servicio nuevo (su arranque es el día en que se crea). Sin fila (no debería pasar): apagados.
--    Solo la lee y escribe la base (sin grants).
-- 2. app.transicion_vigente(servicio) y app.pin_v1_vigente(servicio) (redefinida; era «siempre», 0802):
--    el PIN de 4 de antes deja de valer el mismo día que los enlaces.
-- 3. app.canjear_enlace (parte de 0803): un enlace PERSONAL (de una persona, o de ámbito personal
--    sin persona y que no es el de la computadora del piso: las «sesiones sin nombre») ya no se canjea
--    desde enlaces_hasta (28000, la misma respuesta que un enlace inválido; la pantalla la distingue
--    con app.enlace_apagado). La sesión nueva de un enlace de persona cuenta para el máximo de 2
--    equipos recordados POR PERSONA (antes solo contaba los de ese enlace): con 2 ya ocupados nace
--    sin recordar. El límite por enlace (agotado) sigue igual. La computadora del piso y los
--    dispositivos compartidos de otros ámbitos no cambian.
-- 4. app.enlace_apagado(token) → (enlaces_hasta, hospital): solo service_role. Para la pantalla
--    «Este enlace ya no sirve» (maqueta L, «Después del 8 ene»): si el token es de un enlace personal
--    (revocado o no) de un servicio cuya transición ya terminó, la fecha y el código vigente del
--    hospital (para mandar a su dirección /h/<código>); si no, ninguna fila.
-- 5. app.mi_transicion() → (enlaces_hasta, vigente, migrable): desde la sesión. migrable: es un
--    teléfono de enlace personal que aún no pasa al acceso nuevo.
-- 6. app.fn_migrar_mi_equipo() → boolean (quedó recordado): tras crear el PIN de 6 en el teléfono
--    que entró con su enlace (maqueta L: aviso → Crear PIN → foto → huella → listo). La sesión
--    queda migrada (migrada_en: revocar el enlace ya no la tumba, 0803) y por persona (30 días →
--    PIN, 180 → cerrada; «Usar mi PIN»); recordada si hay lugar en su máximo de 2 (los demás
--    equipos de la persona cuentan, este no). Exige sesión propia vigente, transición vigente y PIN
--    de 6 encendido; si no, 42501. Ya migrada: devuelve si está recordada. Registra enlace_migrado.
-- 7. app.fn_recordar_este_equipo (parte de 0803): también para un teléfono ya migrado.
-- 8. app.mantener_accesos_servicio (parte de 0801): desde enlaces_hasta, cierra los teléfonos de
--    enlace personal sin migrar (y las sesiones sin nombre del ámbito personal) y revoca esos
--    enlaces. La computadora del piso no cambia.
-- 9. app.resumen_accesos_del_servicio (0807) agrega enlaces_hasta para el contador de Jefatura
--    («Los enlaces se apagan el 8 ene»).
--
-- Reglas de varias unidades: la tabla lleva unidad_id y servicio_id con llave compuesta a
-- servicios; RLS activo y forzado sin políticas (solo funciones de la base); cada servicio con su
-- fecha y su «hoy» (app.hoy_del_servicio); la tarea diaria sigue servicio por servicio.

-- ── 1. Fecha de la transición por servicio ─────────────────────────────────────
create table privado.transicion_acceso (
  servicio_id uuid primary key,
  unidad_id uuid not null references public.unidades (id),
  enlaces_hasta date not null,
  creado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id) on update cascade
);
alter table privado.transicion_acceso enable row level security;
alter table privado.transicion_acceso force row level security;
revoke all on privado.transicion_acceso from public, anon, authenticated, service_role;

insert into privado.transicion_acceso (servicio_id, unidad_id, enlaces_hasta)
select s.id, s.unidad_id, app.hoy_del_servicio(s.id) + 30 from public.servicios s
on conflict (servicio_id) do nothing;

-- Servicio nuevo: arranca hoy con el acceso nuevo; sus enlaces (si se los dieran) sirven 30 días.
create or replace function app.transicion_de_servicio_nuevo()
returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_hoy date;
begin
  -- Una unidad con una zona que Postgres no conoce no impide crear el servicio: su «hoy» cae en
  -- UTC (a lo más un día de diferencia en un plazo de 30).
  begin
    v_hoy := app.hoy_del_servicio(new.id);
  exception when invalid_parameter_value then
    v_hoy := (now() at time zone 'UTC')::date;
  end;
  insert into privado.transicion_acceso (servicio_id, unidad_id, enlaces_hasta)
  values (new.id, new.unidad_id, v_hoy + 30)
  on conflict (servicio_id) do nothing;
  return null;
end $$;
create trigger transicion_acceso_nueva
  after insert on public.servicios
  for each row execute function app.transicion_de_servicio_nuevo();

-- Interna: la llaman funciones security definer con el servicio que ya tomaron de la sesión, del
-- enlace o de la fila que procesan; nunca del cliente.
create or replace function app.enlaces_hasta(p_servicio uuid)
returns date
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select t.enlaces_hasta from privado.transicion_acceso t where t.servicio_id = p_servicio
$$;

create or replace function app.transicion_vigente(p_servicio uuid)
returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(app.hoy_del_servicio(p_servicio) < app.enlaces_hasta(p_servicio), false)
$$;

-- ── 2. El PIN de 4 de antes vale mientras dure la transición ───────────────────
create or replace function app.pin_v1_vigente(p_servicio uuid)
returns boolean
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  return p_servicio is not null and app.transicion_vigente(p_servicio);
end $$;

-- ── 3. Canje del enlace (parte de 0803) ────────────────────────────────────────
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
     or (enlace.personal_id is not null and (
           not persona.activo
           or (app.fin_de_acceso(persona.id) is not null
               and app.fin_de_acceso(persona.id) < app.hoy_del_servicio(enlace.servicio_id))
           or enlace.creado_en < now() - app.caducidad_enlace(enlace.servicio_id)))
     -- Transición terminada: el enlace personal ya no sirve (la computadora del piso, sí).
     or ((enlace.personal_id is not null or (enlace.ambito = 'personal' and not enlace.para_piso))
         and not app.transicion_vigente(enlace.servicio_id)) then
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

-- ── 4. «Este enlace ya no sirve» ───────────────────────────────────────────────
create or replace function app.enlace_apagado(p_token text)
returns table (enlaces_hasta date, hospital text)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  enlace privado.enlaces_acceso;
begin
  -- El enlace (su servicio y unidad) es la credencial: nada de eso viene del cliente.
  select e.* into enlace from privado.enlaces_acceso e
   where e.token_hash = pg_catalog.sha256(convert_to(coalesce(p_token, ''), 'UTF8'));
  if enlace.id is null or enlace.para_piso
     or not (enlace.personal_id is not null or enlace.ambito = 'personal')
     or app.transicion_vigente(enlace.servicio_id) then
    return;
  end if;
  return query
    select app.enlaces_hasta(enlace.servicio_id),
           (select h.codigo from privado.codigos_hospital h
             where h.unidad_id = enlace.unidad_id and h.revocado_en is null);
end $$;

-- ── 5. La transición vista desde la sesión ─────────────────────────────────────
create or replace function app.mi_transicion()
returns table (enlaces_hasta date, vigente boolean, migrable boolean)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  yo public.sesiones_dispositivo := app.sesion();
begin
  if yo.id is null then
    return;
  end if;
  return query
    select app.enlaces_hasta(yo.servicio_id), app.transicion_vigente(yo.servicio_id),
           yo.origen = 'enlace' and yo.nombre_fijo and not yo.compartida and yo.migrada_en is null;
end $$;

-- ── 6. El teléfono del enlace pasa al acceso nuevo ─────────────────────────────
create or replace function app.fn_migrar_mi_equipo()
returns boolean
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  yo public.sesiones_dispositivo := app.sesion();
  v_recordados integer;
  v_recordar boolean;
begin
  if yo.id is null or not yo.nombre_fijo or yo.compartida or yo.origen <> 'enlace' then
    raise exception 'Solo desde el teléfono que entró con tu enlace' using errcode = '42501';
  end if;
  if yo.migrada_en is not null then
    return yo.recordado;
  end if;
  if not app.transicion_vigente(yo.servicio_id) then
    raise exception 'Los enlaces ya se apagaron' using errcode = '42501';
  end if;
  if not exists (select from privado.pines k
                  where k.personal_id = yo.personal_declarado_id and k.hash is not null
                    and k.version = 2 and k.apagado_en is null) then
    raise exception 'Primero crea tu PIN' using errcode = '42501';
  end if;
  -- Candado de la persona (como canjear_boleto): el máximo de 2 no se rebasa.
  perform from public.personal x
   where x.id = yo.personal_declarado_id and x.servicio_id = yo.servicio_id and x.unidad_id = yo.unidad_id
     for no key update;
  select count(*) into v_recordados from public.sesiones_dispositivo x
   where x.personal_declarado_id = yo.personal_declarado_id and x.servicio_id = yo.servicio_id
     and x.unidad_id = yo.unidad_id and x.id <> yo.id and x.nombre_fijo and x.recordado
     and x.revocada_en is null and app.estado_de_sesion(x) <> 'cerrada';
  v_recordar := v_recordados < app.parametro_acceso(yo.servicio_id, 'dispositivos_por_persona', 2);
  update public.sesiones_dispositivo set migrada_en = now(), recordado = v_recordar where id = yo.id;
  perform app.registrar_evento_acceso(yo.servicio_id, 'enlace_migrado', yo.personal_declarado_id, yo.id,
                                      case when v_recordar then 'recordado' else 'solo esta vez' end);
  return v_recordar;
end $$;

-- ── 7. Recordar este equipo (parte de 0803): también el teléfono migrado ───────
create or replace function app.fn_recordar_este_equipo()
returns boolean
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  yo public.sesiones_dispositivo := app.sesion();
  v_recordados integer;
begin
  if yo.id is null or not yo.nombre_fijo
     or not (yo.origen in ('pin', 'passkey', 'codigo') or yo.migrada_en is not null) then
    raise exception 'Solo desde tu propio equipo' using errcode = '42501';
  end if;
  if yo.recordado then
    return true;
  end if;
  perform from public.personal x
   where x.id = yo.personal_declarado_id and x.servicio_id = yo.servicio_id and x.unidad_id = yo.unidad_id
     for no key update;
  select count(*) into v_recordados from public.sesiones_dispositivo x
   where x.personal_declarado_id = yo.personal_declarado_id and x.servicio_id = yo.servicio_id
     and x.unidad_id = yo.unidad_id and x.nombre_fijo and x.recordado and x.revocada_en is null
     and app.estado_de_sesion(x) <> 'cerrada';
  if v_recordados >= app.parametro_acceso(yo.servicio_id, 'dispositivos_por_persona', 2) then
    return false;
  end if;
  update public.sesiones_dispositivo set recordado = true where id = yo.id;
  perform app.registrar_evento_acceso(yo.servicio_id, 'equipo_nuevo', yo.personal_declarado_id, yo.id,
                                      'recordado después');
  return true;
end $$;

-- ── 8. Tarea diaria (parte de 0801): tras la transición, se apagan los enlaces ─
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

  -- Transición terminada: los teléfonos de enlace personal sin migrar y las sesiones sin nombre
  -- del ámbito personal se cierran, y sus enlaces se apagan. La computadora del piso y los
  -- dispositivos compartidos de otros ámbitos siguen.
  if not app.transicion_vigente(p_servicio) then
    for r in
      select s.* from public.sesiones_dispositivo s
       where s.servicio_id = p_servicio and s.revocada_en is null and s.origen = 'enlace'
         and not s.compartida and s.migrada_en is null and (s.nombre_fijo or s.ambito = 'personal')
    loop
      update public.sesiones_dispositivo set revocada_en = now() where id = r.id and revocada_en is null;
      perform app.registrar_evento_acceso(r.servicio_id, 'sesion_inactiva_cerrada', r.personal_declarado_id,
                                          r.id, 'los enlaces se apagaron');
      n := n + 1;
    end loop;
    update privado.enlaces_acceso e set revocado_en = now()
     where e.servicio_id = p_servicio and e.revocado_en is null and not e.para_piso
       and (e.personal_id is not null or e.ambito = 'personal');
  end if;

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

-- ── 9. Contador de Jefatura (0807) con la fecha ────────────────────────────────
drop function app.resumen_accesos_del_servicio();
create function app.resumen_accesos_del_servicio()
returns table (total integer, con_pin integer, enlaces_hasta date)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
begin
  if v_servicio is null or not app.es_jefe() then
    raise exception 'Solo el jefe del servicio o su suplente' using errcode = '42501';
  end if;
  return query
    select count(*)::integer,
           count(*) filter (where exists (select from privado.pines k
                                           where k.personal_id = p.id and k.hash is not null
                                             and k.version = 2 and k.apagado_en is null))::integer,
           app.enlaces_hasta(v_servicio)
      from public.personal p
     where p.servicio_id = v_servicio and p.unidad_id = v_unidad and p.activo
       and p.tipo in ('medico_base', 'residente');
end $$;

-- ── Ejecución (misma lista en 999) ─────────────────────────────────────────────
revoke all on function app.transicion_de_servicio_nuevo() from public, anon, authenticated, service_role;
revoke all on function app.enlaces_hasta(uuid) from public, anon, authenticated, service_role;
revoke all on function app.transicion_vigente(uuid) from public, anon, authenticated, service_role;
revoke all on function app.pin_v1_vigente(uuid) from public, anon, authenticated, service_role;
revoke all on function app.canjear_enlace(text, uuid, text, inet, uuid) from public, anon, authenticated, service_role;
revoke all on function app.enlace_apagado(text) from public, anon, authenticated, service_role;
revoke all on function app.mi_transicion() from public, anon, authenticated, service_role;
revoke all on function app.fn_migrar_mi_equipo() from public, anon, authenticated, service_role;
revoke all on function app.fn_recordar_este_equipo() from public, anon, authenticated, service_role;
revoke all on function app.mantener_accesos_servicio(uuid) from public, anon, authenticated, service_role;
revoke all on function app.resumen_accesos_del_servicio() from public, anon, authenticated, service_role;
grant execute on function app.canjear_enlace(text, uuid, text, inet, uuid) to service_role;
grant execute on function app.enlace_apagado(text) to service_role;
grant execute on function app.mi_transicion() to authenticated;
grant execute on function app.fn_migrar_mi_equipo() to authenticated;
grant execute on function app.fn_recordar_este_equipo() to authenticated;
grant execute on function app.resumen_accesos_del_servicio() to authenticated;
