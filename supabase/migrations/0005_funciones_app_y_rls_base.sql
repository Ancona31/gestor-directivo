-- Contexto de la petición para RLS y políticas base de las tablas F0.
-- Toda política se apoya en "¿esta sesión está vigente y de qué servicio es?".
-- Las funciones son "stable" y las políticas las envuelven en (select ...) para que
-- se evalúen una vez por consulta y no una vez por fila.
-- Son security definer para leer sesiones_dispositivo y personal sin depender de
-- sus propias políticas (evita recursión); el dueño de la migración debe saltar RLS
-- (superusuario en local; en Supabase el rol postgres tiene bypassrls).

-- Sesión de dispositivo vigente de quien llama; nula si no existe, está revocada
-- o su servicio está inactivo.
create or replace function app.sesion() returns public.sesiones_dispositivo
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select s.*
    from public.sesiones_dispositivo s
    join public.servicios sv on sv.id = s.servicio_id and sv.activo
   where s.id = auth.uid() and s.revocada_en is null
$$;

-- Fila de personal del jefe autenticado (login real), o nula.
create or replace function app.jefe() returns public.personal
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select p.*
    from public.personal p
   where p.auth_user_id = auth.uid() and p.tipo = 'jefe' and p.activo
$$;

create or replace function app.es_jefe() returns boolean
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select auth.uid() is not null and (app.jefe()).id is not null
$$;

create or replace function app.servicio_id() returns uuid
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select coalesce((app.sesion()).servicio_id, (app.jefe()).servicio_id)
$$;

create or replace function app.unidad_id() returns uuid
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select coalesce((app.sesion()).unidad_id, (app.jefe()).unidad_id)
$$;

-- 'personal' | 'quirofano' | 'kiosko' | 'pantalla' | 'jefe' | nulo (sin acceso).
create or replace function app.ambito() returns text
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select coalesce((app.sesion()).ambito::text, case when app.es_jefe() then 'jefe' end)
$$;

create or replace function app.personal_declarado() returns uuid
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select (app.sesion()).personal_declarado_id
$$;

revoke all on function app.sesion() from public, anon;
revoke all on function app.jefe() from public, anon;
revoke all on function app.es_jefe() from public, anon;
revoke all on function app.servicio_id() from public, anon;
revoke all on function app.unidad_id() from public, anon;
revoke all on function app.ambito() from public, anon;
revoke all on function app.personal_declarado() from public, anon;
grant execute on function app.sesion() to authenticated, service_role;
grant execute on function app.jefe() to authenticated, service_role;
grant execute on function app.es_jefe() to authenticated, service_role;
grant execute on function app.servicio_id() to authenticated, service_role;
grant execute on function app.unidad_id() to authenticated, service_role;
grant execute on function app.ambito() to authenticated, service_role;
grant execute on function app.personal_declarado() to authenticated, service_role;

-- Permisos mínimos. Primero se limpia lo que el proyecto pudiera conceder por defecto.
-- Nunca delete; nada para anon. Alta de unidades y servicios: solo servidor (service_role).
revoke all on public.unidades, public.servicios, public.configuracion_servicio,
  public.configuracion_historial, public.personal, public.sesiones_dispositivo
  from anon, authenticated;

grant select on public.unidades to authenticated;
grant update (nombre, clues, nivel_atencion) on public.unidades to authenticated;
grant select on public.servicios to authenticated;
grant update (nombre, activo) on public.servicios to authenticated;
grant select on public.configuracion_servicio to authenticated;
grant update (umbrales, quirofano, turnos_atencion, membrete, banderas)
  on public.configuracion_servicio to authenticated;
grant select on public.configuracion_historial to authenticated;
grant select on public.personal to authenticated;
grant insert (unidad_id, servicio_id, tipo, nombre_completo, matricula, grado, turno, activo,
              telegram_usuario)
  on public.personal to authenticated;
grant update (tipo, nombre_completo, matricula, grado, turno, activo, telegram_usuario)
  on public.personal to authenticated;
grant select on public.sesiones_dispositivo to authenticated;
grant update (revocada_en, etiqueta) on public.sesiones_dispositivo to authenticated;

-- unidades: jefe, personal y quirófano leen la propia; el jefe edita datos básicos.
create policy unidades_leer on public.unidades for select to authenticated
  using (id = (select app.unidad_id())
         and (select app.ambito()) in ('jefe', 'personal', 'quirofano'));
create policy unidades_editar_jefe on public.unidades for update to authenticated
  using (id = (select app.unidad_id()) and (select app.es_jefe()))
  with check (id = (select app.unidad_id()));

-- servicios
create policy servicios_leer on public.servicios for select to authenticated
  using (id = (select app.servicio_id())
         and (select app.ambito()) in ('jefe', 'personal', 'quirofano'));
create policy servicios_editar_jefe on public.servicios for update to authenticated
  using (id = (select app.servicio_id()) and (select app.es_jefe()))
  with check (id = (select app.servicio_id()));

-- configuración del servicio
create policy configuracion_leer on public.configuracion_servicio for select to authenticated
  using (servicio_id = (select app.servicio_id())
         and (select app.ambito()) in ('jefe', 'personal', 'quirofano'));
create policy configuracion_editar_jefe on public.configuracion_servicio for update to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.es_jefe()))
  with check (servicio_id = (select app.servicio_id()));

create policy configuracion_historial_jefe on public.configuracion_historial for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.es_jefe()));

-- personal: el jefe ve a todos (activos e inactivos) y da de alta/edita;
-- los dispositivos personal/quirófano solo ven activos.
create policy personal_leer_jefe on public.personal for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.es_jefe()));
create policy personal_leer_dispositivo on public.personal for select to authenticated
  using (servicio_id = (select app.servicio_id()) and activo
         and (select app.ambito()) in ('personal', 'quirofano'));
create policy personal_alta_jefe on public.personal for insert to authenticated
  with check (servicio_id = (select app.servicio_id())
              and unidad_id = (select app.unidad_id())
              and (select app.es_jefe()));
create policy personal_editar_jefe on public.personal for update to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.es_jefe()))
  with check (servicio_id = (select app.servicio_id()));

-- sesiones_dispositivo: el jefe lee y revoca las de su servicio; cada dispositivo
-- solo ve la propia mientras está vigente.
create policy sesiones_leer_jefe on public.sesiones_dispositivo for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.es_jefe()));
create policy sesiones_leer_propia on public.sesiones_dispositivo for select to authenticated
  using (id = (select (app.sesion()).id));
create policy sesiones_revocar_jefe on public.sesiones_dispositivo for update to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.es_jefe()))
  with check (servicio_id = (select app.servicio_id()));

-- Lista de nombres para elegir "quién soy": sin matrícula ni Telegram.
-- security_invoker: aplica la RLS de personal de quien consulta.
-- 0003 creó un índice con el nombre personal_lista; se renombra para liberar el nombre.
alter index public.personal_lista rename to personal_servicio_activo_tipo;
create view public.personal_lista with (security_invoker = true) as
  select p.id, p.nombre_completo, p.tipo
    from public.personal p
   where p.activo;

revoke all on public.personal_lista from anon, authenticated;
grant select on public.personal_lista to authenticated;
