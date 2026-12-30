-- 1473 · La salida del operado no se guarda encima de lo que no se vio (la misma forma que la 1459 de Piso).
--  · app.fn_salida_operado recibe lo VISTO (p_visto: {estado: {estado, motivo}, grave: {grave, motivo}, …}, como la 1459). Si
--    otra persona ya le cambió el estado, no se guarda nada y se contesta qué hay, quién y cuándo (PT409, dato_cambio).
--  · p_grave: por qué está grave, si se marca ahí mismo. Va en el mismo guardado: o quedan los dos, o ninguno. Compara como
--    app.fn_marcar_grave (1419).
--  · p_clave: el mismo envío repetido contesta lo que ya quedó, antes de comparar y aunque después lo egresaran.
--  · Si ya egresó, dice quién y cuándo (app.avisar_egreso, 1309).
--  · Sin ellos hace lo mismo que antes: así la llaman el cierre, el ingreso tras la cirugía y «¿Cómo sale?» (1262, 1261, 1381),
--    que ya miran lo suyo.
-- Y al ingresar a un operado: el médico de fuera (1446) puede ser quien operó solo si suplía el día de la cirugía, no el día
-- en que se captura (1448); si no se sabe la hora de la cirugía, el día del ingreso o el anterior. El de una cirugía ya registrada no se vuelve a mirar.
-- La urgencia que se registra con ese ingreso (0967) decide igual.

drop function app.fn_salida_operado(uuid, public.salida_operado, text, uuid);
create function app.fn_salida_operado(
  p_estancia uuid, p_salida public.salida_operado, p_motivo text default null, p_cirugia uuid default null,
  p_visto jsonb default null, p_grave text default null, p_clave uuid default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
  cfg jsonb := app.config_censo(v_servicio);
  v_motivo text := left(nullif(trim(p_motivo), ''), 300);
  v_grave text := nullif(trim(p_grave), '');
  v_repetido jsonb;
  c public.cirugias;
  s public.salidas_operado;
  v_mayor boolean;
  v_sugerir boolean;
begin
  select * into e from public.estancias x where x.id = p_estancia and x.servicio_id = v_servicio for update;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  if p_salida is null then
    raise exception 'Falta la salida del operado (alta, prealta o en evolución)' using errcode = '22023';
  end if;
  if p_salida = 'en_evolucion' and v_motivo is null then
    raise exception 'En evolución requiere motivo (p. ej. complicación, se agravó)' using errcode = '22023';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'salida_operado', jsonb_build_object(
    'estancia', e.id, 'salida', p_salida, 'motivo', v_motivo, 'cirugia', p_cirugia, 'grave', v_grave));
  if v_repetido is not null then
    return v_repetido;
  end if;
  perform app.avisar_egreso(e.id);  -- después de lo repetido: lo que ya quedó guardado se contesta aunque luego egresara
  perform app.revisar_lo_visto(e, p_visto);
  select * into c from public.cirugias x
   where x.estancia_id = e.id and x.servicio_id = v_servicio and x.estado = 'realizada'
     and (p_cirugia is null or x.id = p_cirugia)
   order by coalesce(x.salida_quirofano, x.entrada_quirofano, x.cerrada_en, x.solicitada_en) desc
   limit 1;
  if c.id is null then
    raise exception 'No hay una cirugía realizada registrada para este paciente' using errcode = 'P0001';
  end if;
  if v_grave is not null then
    perform app.fn_marcar_grave(e.id, true, v_grave,
      p_visto => case when p_visto ? 'grave' then jsonb_build_object('grave', p_visto -> 'grave') end);
  end if;
  insert into public.salidas_operado (unidad_id, servicio_id, estancia_id, cirugia_id, salida, motivo, creado_por)
  values (e.unidad_id, e.servicio_id, e.id, c.id, p_salida, v_motivo, app.personal_actual())
  returning * into s;
  update public.estancias x
     set estado = case p_salida when 'alta' then 'listo_para_alta' when 'prealta' then 'prealta'
                                else 'en_evolucion' end::public.estado_estancia,
         estado_manual = true,
         estado_motivo = coalesce(v_motivo, case p_salida when 'alta' then 'Alta tras cirugía'
                                                         when 'prealta' then 'Prealta (24 h)' end)
   where x.id = e.id and x.servicio_id = v_servicio returning * into e;
  v_mayor := app.cirugia_hb_control(c);
  v_sugerir := (v_mayor or coalesce(c.sangrado_ml > (cfg ->> 'sangrado_sugiere_hb_ml')::numeric, false))
    and not exists (select from public.laboratorios l
                     where l.estancia_id = e.id and l.servicio_id = v_servicio and l.anulado_en is null and l.hb is not null
                       and l.tomado_en >= coalesce(c.salida_quirofano, c.entrada_quirofano, c.cerrada_en));
  return app.guardado_listo(p_clave, jsonb_build_object('salida_id', s.id, 'cirugia_id', c.id, 'estancia_id', e.id,
    'estado', e.estado, 'version', e.version, 'prealta_hasta', e.prealta_hasta, 'sugerir_hb', v_sugerir, 'cirugia_mayor', v_mayor));
end $$;
revoke all on function app.fn_salida_operado(uuid, public.salida_operado, text, uuid, jsonb, text, uuid)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_salida_operado(uuid, public.salida_operado, text, uuid, jsonb, text, uuid) to authenticated;
comment on function app.fn_salida_operado(uuid, public.salida_operado, text, uuid, jsonb, text, uuid) is
  'guardado: compara el estado y si está grave con lo que se veía (app.revisar_lo_visto, app.fn_marcar_grave)';

-- Quien operó, al ingresar a un operado: cambia un solo lugar, desde su versión vigente.
do $$
declare
  f regprocedure := (select p.oid from pg_proc p where p.pronamespace = 'app'::regnamespace and p.proname = 'fn_ingresar_paciente');
  v text := pg_get_functiondef(f);
  a constant text := E'    v_cirujano := coalesce(v_cx.cirujano_id, p_cirujano_id);\n';
begin
  if (length(v) - length(replace(v, a, ''))) <> length(a) then
    raise exception 'La función % ya no es la que se esperaba', f;
  end if;
  execute replace(v, a, a || $x$    if v_cirujano is distinct from v_cx.cirujano_id
       and not app.opera_ese_dia(v_servicio, v_cirujano, app.fecha_local(coalesce(v_cx.entrada_quirofano, v_ingreso), v_zona))
       -- Sin la hora de la cirugía, pudo operarse la noche anterior al ingreso.
       and (v_cx.entrada_quirofano is not null
            or not app.opera_ese_dia(v_servicio, v_cirujano, app.fecha_local(v_ingreso, v_zona) - 1)) then
      raise exception 'Ese médico no suplía ese día: elige a otro' using errcode = '22023', hint = 'cirujano';
    end if;
$x$);
end $$;

-- Y al registrar la urgencia de ese mismo ingreso, igual: si entró ya operado, pudo operarse la noche anterior.
do $$
declare
  f regprocedure := 'app.fn_solicitar_urgencia(jsonb, jsonb, uuid)';
  v text := pg_get_functiondef(f);
  a constant text := '  if not app.opera_ese_dia(v_servicio, v_cirujano, (v_entrada at time zone app.zona_horaria_unidad(v_unidad))::date) then';
begin
  if (length(v) - length(replace(v, a, ''))) <> length(a) then
    raise exception 'La función % ya no es la que se esperaba', f;
  end if;
  execute replace(v, a, $x$  if not app.opera_ese_dia(v_servicio, v_cirujano, app.fecha_local(v_entrada, app.zona_horaria_unidad(v_unidad)))
     and not (app.opera_ese_dia(v_servicio, v_cirujano, app.fecha_local(v_entrada, app.zona_horaria_unidad(v_unidad)) - 1)
              and exists (select from public.estancias x
                           where x.id::text = lower(p_paciente ->> 'estancia_id') and x.servicio_id = v_servicio and x.unidad_id = v_unidad
                             and x.via_ingreso = 'posquirurgico' and x.ingreso_en = v_entrada)) then$x$);
end $$;
