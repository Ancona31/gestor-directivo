-- Políticas y permisos de mensajería (0010) según MODELO-DE-DATOS §8.
--
-- · notificaciones: el jefe lee las de su servicio y marca leída/resuelta; un dispositivo de
--   ámbito personal lee y marca como leídas solo las dirigidas a su personal declarado.
-- · mensajes_salientes, telegram_vinculos, telegram_entrantes: solo lectura del jefe de su
--   servicio y sin columnas de destino. Mínimo decidido:
--     - mensajes_salientes sin correo_destino (dirección de paciente/proveedor), variables
--       (pueden llevar enlaces con token de un solo recurso), toma_id ni clave_idempotencia.
--       El jefe ve qué se mandó, a quién (tipo e id), por qué canal, estado y error.
--     - telegram_vinculos y telegram_entrantes sin chat_id: al jefe le basta saber quién está
--       vinculado y desde cuándo; el chat_id solo lo usa el worker (por tomar_mensajes).
-- · app.fn_notificar y app.fn_encolar_mensaje siguen sin ejecutarse por authenticated (0010
--   las dejó solo a service_role): la app nunca notifica ni encola a mano; lo hacen el servidor
--   y las funciones security definer de dominio, que validan la operación de negocio.
-- · El jefe genera códigos de vinculación con app.generar_codigo_telegram_jefe(): exige ser
--   jefe y que la persona sea activa de su servicio. app.generar_codigo_vinculo_telegram
--   (sin esas comprobaciones) sigue solo para service_role.
-- · trabajador_mensajes sigue sin privilegios sobre tablas; solo sus funciones.

revoke all on public.notificaciones, public.mensajes_salientes, public.telegram_vinculos,
  public.telegram_entrantes
  from anon, authenticated, trabajador_mensajes;

-- ── notificaciones ─────────────────────────────────────────────────────────────
grant select on public.notificaciones to authenticated;
grant update (leida_en, resuelta_en) on public.notificaciones to authenticated;

create policy notificaciones_leer_jefe on public.notificaciones for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.es_jefe()));
create policy notificaciones_leer_propias on public.notificaciones for select to authenticated
  using (servicio_id = (select app.servicio_id())
         and (select app.ambito()) = 'personal'
         and destinatario_id = (select app.personal_declarado()));
create policy notificaciones_marcar_jefe on public.notificaciones for update to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.es_jefe()))
  with check (servicio_id = (select app.servicio_id()));
create policy notificaciones_marcar_propias on public.notificaciones for update to authenticated
  using (servicio_id = (select app.servicio_id())
         and (select app.ambito()) = 'personal'
         and destinatario_id = (select app.personal_declarado()))
  with check (servicio_id = (select app.servicio_id()));

-- Desde la app (rol authenticated): los sellos solo se ponen, nunca se quitan ni se mueven,
-- y llevan la hora del servidor; resolver es solo del jefe. Las funciones de dominio
-- (security definer, otro current_user) no tienen esta restricción.
create or replace function app.marcar_notificacion() returns trigger
language plpgsql as $$
begin
  if current_user <> 'authenticated' then
    return new;
  end if;
  if new.resuelta_en is distinct from old.resuelta_en and not app.es_jefe() then
    raise exception 'Solo el jefe resuelve notificaciones' using errcode = '42501';
  end if;
  if (old.leida_en is not null and new.leida_en is distinct from old.leida_en)
     or (old.resuelta_en is not null and new.resuelta_en is distinct from old.resuelta_en) then
    raise exception 'Una notificación marcada no se desmarca' using errcode = 'P0001';
  end if;
  if old.leida_en is null and new.leida_en is not null then
    new.leida_en := now();
  end if;
  if old.resuelta_en is null and new.resuelta_en is not null then
    new.resuelta_en := now();
  end if;
  return new;
end $$;

create trigger marcar before update of leida_en, resuelta_en on public.notificaciones
  for each row execute function app.marcar_notificacion();

-- ── mensajes_salientes: lectura del jefe sin destino ni variables ──────────────
grant select (id, unidad_id, servicio_id, canal, destinatario_tipo, destinatario_id, plantilla,
              estado, intentos, proximo_intento_en, tomado_en, enviado_en, error,
              notificacion_id, creado_en, actualizado_en)
  on public.mensajes_salientes to authenticated;

create policy mensajes_leer_jefe on public.mensajes_salientes for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.es_jefe()));

-- ── telegram_vinculos y telegram_entrantes: lectura del jefe sin chat_id ───────
grant select (unidad_id, servicio_id, tipo, personal_id, paciente_id, consentimiento_en,
              vinculado_en, revocado_en, actualizado_en)
  on public.telegram_vinculos to authenticated;

create policy telegram_vinculos_leer_jefe on public.telegram_vinculos for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.es_jefe()));

grant select (id, recibido_en, comando, resultado, unidad_id, servicio_id)
  on public.telegram_entrantes to authenticated;

create policy telegram_entrantes_leer_jefe on public.telegram_entrantes for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.es_jefe()));

-- ── Código de vinculación de Telegram pedido por el jefe ───────────────────────
create or replace function app.generar_codigo_telegram_jefe(personal uuid)
returns text
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe del servicio' using errcode = '42501';
  end if;
  if not exists (
    select from public.personal p
     where p.id = generar_codigo_telegram_jefe.personal
       and p.servicio_id = app.servicio_id() and p.activo
  ) then
    raise exception 'Personal no disponible en este servicio' using errcode = '42501';
  end if;
  return app.generar_codigo_vinculo_telegram(generar_codigo_telegram_jefe.personal);
end $$;

revoke all on function app.generar_codigo_telegram_jefe(uuid) from public, anon, trabajador_mensajes;
grant execute on function app.generar_codigo_telegram_jefe(uuid) to authenticated;
revoke all on function app.marcar_notificacion() from public, anon, authenticated;
