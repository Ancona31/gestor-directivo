-- Cierre de la antigüedad sin falseo (seguimiento de 0141 y 0143).
--
--  1. Bug previo: tras "Sin protocolo prequirúrgico", volver a "Requiere protocolo" no recreaba los
--     renglones (la regla_clave única por estancia chocaba con los cancelados y el protocolo
--     quedaba vacío). Ahora los renglones que canceló "Sin protocolo" se REABREN (reapertura
--     encadenada, 0141): vuelven con su nacimiento original. Los que nunca existieron (p. ej. TSH
--     por una comorbilidad nueva) nacen por la regla como siempre.
--  2. Deshacer un egreso reabre los pendientes que ese egreso cerró ("Al egreso: …", hechos o "ya
--     no aplica") con su nacimiento: egresar con "Ya se resolvieron" y deshacer no puede servir
--     para que, al volver a pedirlos, nazcan de nuevo.

create or replace function app.fn_requiere_protocolo(p_estancia uuid, p_requiere boolean)
returns public.estancias
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
begin
  if p_requiere is null then
    raise exception 'Indica si requiere protocolo' using errcode = '22023';
  end if;
  if p_requiere and e.via_ingreso = 'posquirurgico' then
    raise exception 'El posquirúrgico no lleva protocolo prequirúrgico' using errcode = '22023';
  end if;
  if e.requiere_protocolo = p_requiere then
    return e;
  end if;
  if p_requiere then
    update public.estancias
       set requiere_protocolo = true,
           estado = case when estado = 'en_evolucion' then 'recien_ingresado' else estado end,
           estado_manual = case when estado = 'en_evolucion' then false else estado_manual end,
           estado_motivo = case when estado = 'en_evolucion' then null else estado_motivo end
     where id = e.id returning * into e;
    -- Lo que canceló "Sin protocolo" vuelve, con su nacimiento (reapertura, 0141).
    insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, anterior_id,
                                   datos, creado_por, del_jefe)
    select x.unidad_id, x.servicio_id, x.estancia_id, x.tipo, x.descripcion, 'cadena', x.id,
           x.datos || jsonb_build_object('reabre', 'requiere_protocolo'), app.personal_actual(), x.del_jefe
      from public.pendientes x
     where x.estancia_id = e.id and x.estado = 'cancelado'
       and x.cierre_nota is not distinct from 'Sin protocolo prequirúrgico'
       and not exists (select from public.pendientes s where s.anterior_id = x.id and s.tipo = x.tipo)
    on conflict do nothing;
    perform app.asegurar_pendientes_regla(e, true);
  else
    perform app.censo_cerrar_pendientes(e.id,
      array['labs_prequirurgicos', 'labs_tomados', 'ecg', 'rx_lesion', 'rx_torax', 'vpo', 'vpa', 'tomar_tsh']::public.tipo_pendiente[],
      'cancelado', 'Sin protocolo prequirúrgico');
    update public.estancias
       set requiere_protocolo = false,
           estado = case when estado in ('recien_ingresado', 'listo_para_programar') then 'en_evolucion' else estado end,
           estado_manual = case when estado in ('recien_ingresado', 'listo_para_programar') then true else estado_manual end,
           estado_motivo = case when estado in ('recien_ingresado', 'listo_para_programar') then 'Manejo médico'
                                else estado_motivo end
     where id = e.id;
  end if;
  perform app.recalcular_estado(e.id);
  select * into e from public.estancias where id = e.id;
  return e;
end $$;

create or replace function app.fn_deshacer_egreso(p_estancia uuid, p_motivo text default null)
returns public.estancias
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_e public.estancias;
  v_despues boolean;
  v_egreso timestamptz;
  n integer;
begin
  perform from public.pacientes p
   where p.id = (select e.paciente_id from public.estancias e
                  where e.id = p_estancia and e.servicio_id = v_servicio)
     for update;
  select * into v_e from public.estancias
   where id = p_estancia and servicio_id = v_servicio for update;
  if not found then
    raise exception 'Estancia no encontrada' using errcode = 'P0002';
  end if;
  if v_e.egreso_en is null then
    raise exception 'La estancia no está egresada' using errcode = 'P0001';
  end if;
  if v_e.invalidada_en is not null then
    raise exception 'Ese registro se retiró por error o se anuló; el jefe puede devolverlo al censo'
      using errcode = 'P0001';
  end if;
  v_despues := app.fecha_bitacora(now()) <> app.fecha_bitacora(v_e.egreso_en);
  if v_despues and not app.es_jefe() then
    raise exception 'Pasado el corte de las 07:00 solo el jefe puede deshacer el egreso'
      using errcode = '42501';
  end if;
  if v_despues and length(trim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'Deshacer un egreso después del corte requiere motivo' using errcode = '22023';
  end if;
  if exists (select from public.estancias
              where paciente_id = v_e.paciente_id and egreso_en is null) then
    raise exception 'El paciente ya tiene otra estancia activa' using errcode = 'P0001';
  end if;

  insert into public.estancia_egresos_deshechos
    (unidad_id, servicio_id, estancia_id, egreso_en, egreso_tipo, despues_del_corte, motivo,
     sesion_id, personal_declarado_id)
  values (v_e.unidad_id, v_e.servicio_id, v_e.id, v_e.egreso_en, v_e.egreso_tipo, v_despues,
          nullif(trim(p_motivo), ''), auth.uid(), app.personal_declarado());

  v_egreso := v_e.egreso_en;
  update public.estancias set egreso_en = null, egreso_tipo = null
   where id = p_estancia returning * into v_e;

  -- Lo que cerró ese egreso vuelve abierto, con su nacimiento (reapertura, 0141).
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, anterior_id,
                                 datos, creado_por, del_jefe)
  select x.unidad_id, x.servicio_id, x.estancia_id, x.tipo, x.descripcion, 'cadena', x.id,
         x.datos || jsonb_build_object('reabre', 'egreso_deshecho'), app.personal_actual(), x.del_jefe
    from public.pendientes x
   where x.estancia_id = v_e.id and x.estado <> 'abierto' and x.cierre_nota like 'Al egreso:%'
     and x.cerrado_en >= v_egreso - interval '1 minute'
     and not exists (select from public.pendientes s where s.anterior_id = x.id and s.tipo = x.tipo)
  on conflict do nothing;
  get diagnostics n = row_count;
  if n > 0 then
    perform app.recalcular_estado(v_e.id);
    select * into v_e from public.estancias where id = v_e.id;
  end if;
  return v_e;
end $$;
