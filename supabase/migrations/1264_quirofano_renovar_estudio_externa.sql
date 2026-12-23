-- 1264 · Quirófano: la fecha del estudio nuevo en una solicitud de consulta externa.
-- (Número provisional: se fija al integrar.)
--
-- Una solicitud espera semanas en la cola y sus laboratorios (o una valoración) vencen antes de que
-- le toque. Quien la mandó pone aquí la fecha del estudio nuevo, sin volver a solicitar. La cola, el
-- tablero, la mesa y «Solicitudes» calculan la vigencia de estas mismas columnas: al quedar vigente,
-- el aviso desaparece en todos.
--
--  · app.fn_renovar_estudio_externa(cirugía, punto, fecha): solo quien la mandó (la jefatura, las
--    suyas: ninguna operación le deja corregir las de otro) y mientras no se opere, cancele o retire.
--  · La fecha: ni futura, ni anterior a la que había, ni de un estudio que ya venció (como al enviar).
--    La misma que ya estaba no cambia nada (un reintento no falla).
--  · Quién, cuándo y la fecha anterior quedan en la bitácora de auditoría, que ya vigila la tabla
--    (0890): no hace falta otra tabla.

create or replace function app.fn_renovar_estudio_externa(p_cirugia uuid, p_punto text, p_fecha date)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  v_yo uuid := app.personal_actual();
  c public.cirugias;
  se public.solicitudes_externa;
  v_cfg record;
  v_hoy date;
  v_antes date;
  v_vence date;
begin
  if v_unidad is null then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  select x.* into c from public.cirugias x
   where x.id = p_cirugia and x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.origen = 'externa'
     for update;
  if c.id is null then
    raise exception 'Solicitud no encontrada' using errcode = 'P0002';
  end if;
  select x.* into se from public.solicitudes_externa x
   where x.cirugia_id = c.id and x.servicio_id = v_servicio and x.unidad_id = v_unidad
     for update;
  if se.id is null then
    raise exception 'Solicitud no encontrada' using errcode = 'P0002';
  end if;
  -- Quién: quien la mandó, si sigue activo como médico de base o jefe del servicio.
  if v_yo is distinct from se.declarado_por then
    raise exception 'Solo quien la mandó pone la fecha del estudio' using errcode = '42501';
  end if;
  perform app.externa_solicitante(v_servicio);
  if se.retirada_en is not null then
    raise exception 'Esta solicitud ya se retiró' using errcode = 'P0001', hint = 'retirada';
  end if;
  if c.estado not in ('en_cola', 'programada', 'suspendida') then
    raise exception 'Esta cirugía ya se cerró' using errcode = 'P0001', hint = 'cerrada';
  end if;

  if p_punto is null or p_punto not in ('laboratorios', 'vpo', 'vpa') then
    raise exception 'Ese estudio no existe' using errcode = '22023';
  end if;
  if p_fecha is null then
    raise exception 'Pon la fecha del estudio nuevo' using errcode = '22023';
  end if;
  v_antes := case p_punto when 'laboratorios' then se.labs_fecha when 'vpo' then se.vpo_fecha else se.vpa_fecha end;
  v_hoy := app.hoy_de_la_unidad(v_unidad);
  if p_fecha > v_hoy then
    raise exception 'La fecha del estudio no puede ser futura' using errcode = '22023';
  end if;
  if p_fecha < v_antes then
    raise exception 'La fecha no puede ser anterior a la que ya tenía (%)', app.fecha_en_llano(v_antes)
      using errcode = '22023';
  end if;
  if p_fecha > v_antes then
    select * into v_cfg from app.config_externa(v_servicio);
    v_vence := app.vence_protocolo(p_fecha, case p_punto when 'laboratorios' then v_cfg.laboratorios
                                                         when 'vpo' then v_cfg.vpo else v_cfg.vpa end);
    if v_vence <= v_hoy then
      raise exception 'Con esa fecha también está vencido (venció el %)', app.fecha_en_llano(v_vence)
        using errcode = '22023';
    end if;
    update public.solicitudes_externa
       set labs_fecha = case when p_punto = 'laboratorios' then p_fecha else labs_fecha end,
           vpo_fecha = case when p_punto = 'vpo' then p_fecha else vpo_fecha end,
           vpa_fecha = case when p_punto = 'vpa' then p_fecha else vpa_fecha end
     where id = se.id and servicio_id = v_servicio and unidad_id = v_unidad;
  end if;
  return jsonb_build_object('solicitud_id', se.id, 'cirugia_id', c.id, 'punto', p_punto,
                            'antes', v_antes, 'fecha', p_fecha);
end $$;
revoke all on function app.fn_renovar_estudio_externa(uuid, text, date) from public, anon, authenticated, service_role;
grant execute on function app.fn_renovar_estudio_externa(uuid, text, date) to authenticated;
comment on function app.fn_renovar_estudio_externa(uuid, text, date) is
  'Fecha del estudio nuevo (laboratorios, vpo, vpa) de una solicitud externa sin operar; solo quien la mandó. La fecha anterior, quién y cuándo quedan en auditoria.cambios.';
