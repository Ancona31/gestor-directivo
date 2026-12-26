-- La clave contra repetidos de la bandeja de salida vale dentro de su servicio: dos hospitales pueden usar la misma y cada uno
-- encola y recibe el id del suyo. Tomar, marcar y reintentar van por id: no cambian.
alter table public.mensajes_salientes drop constraint mensajes_salientes_clave_idempotencia_key;
alter table public.mensajes_salientes add constraint mensajes_salientes_clave unique (servicio_id, clave_idempotencia);

create or replace function app.fn_encolar_mensaje(
  p_servicio_id uuid,
  p_canal public.canal_mensaje,
  p_destinatario_tipo public.destinatario_mensaje,
  p_destinatario_id uuid,
  p_plantilla text,
  p_variables jsonb,
  p_clave_idempotencia text,
  p_correo_destino text default null,
  p_notificacion_id uuid default null,
  p_enviar_desde timestamptz default null)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_id uuid;
begin
  insert into public.mensajes_salientes
    (unidad_id, servicio_id, canal, destinatario_tipo, destinatario_id, correo_destino,
     plantilla, variables, clave_idempotencia, notificacion_id, proximo_intento_en)
  select s.unidad_id, s.id, p_canal, p_destinatario_tipo, p_destinatario_id, p_correo_destino,
         p_plantilla, coalesce(p_variables, '{}'::jsonb), p_clave_idempotencia, p_notificacion_id,
         coalesce(p_enviar_desde, now())
    from public.servicios s where s.id = p_servicio_id
  on conflict (servicio_id, clave_idempotencia) do nothing
  returning id into v_id;

  if v_id is null then
    select m.id into v_id from public.mensajes_salientes m
     where m.servicio_id = p_servicio_id and m.clave_idempotencia = p_clave_idempotencia;
    if v_id is null then
      raise exception 'Servicio inexistente' using errcode = '23503';
    end if;
  end if;
  return v_id;
end $$;
