-- 1489 · Base (función de Acceso, cedida para esto): anotar cómo va el envío de un código.
-- Regla: busca dentro del servicio de la sesión y contesta igual exista o no el id.
--
-- Quien modera la colegiada también anota los envíos de su colegiada, que cuelgan del servicio anfitrión de su hospital.
-- Lo demás no cambia: quién puede, los estados, los canales y lo que contesta.
create or replace function app.fn_actualizar_envio(p_envio uuid, p_estado text) returns boolean
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  m public.personal := app.moderador();
  e public.envios_codigo;
  a record;
begin
  if p_estado is null or p_estado not in ('pendiente', 'entregado', 'sin_telegram', 'fallo', 'sin_saldo') then
    raise exception 'Estado inválido' using errcode = '22023';
  end if;
  select x.* into e from public.envios_codigo x
   where x.id = p_envio
     and ((x.servicio_id = v_servicio and x.unidad_id = v_unidad)
          or (x.unidad_id = m.unidad_id and (app.persona_de_la_colegiada(x.personal_id, m.unidad_id)).id is not null));
  if e.id is null then
    raise exception 'Envío inexistente' using errcode = '42501';
  end if;
  -- Quien llama administra a esa persona (si no, 42501), y el envío es de su servicio y unidad.
  a := app.persona_administrada(e.personal_id);
  if (a.persona).servicio_id <> e.servicio_id or (a.persona).unidad_id <> e.unidad_id then
    raise exception 'Envío inexistente' using errcode = '42501';
  end if;
  if e.canal <> 'telegram' then
    return false;
  end if;
  update public.envios_codigo x set estado = p_estado, actualizado_en = now()
   where x.id = e.id and x.estado is distinct from p_estado;
  return found;
end $$;
