-- 1381 · Quirófano: «¿Cómo sale?» de una cirugía ya cerrada se dice una sola vez.
-- Antes la app leía si ya había salida del operado y luego llamaba a app.fn_salida_operado: si otra persona la
-- marcaba entre los dos viajes, quedaban dos renglones, valía el último y nadie se enteraba. Aquí se aparta el
-- internamiento, se mira y se guarda en la misma operación. Lo que Piso cambie después, a propósito, sigue igual:
-- app.fn_salida_operado no se toca.
--
-- Contesta lo que quedó: {salida, motivo, repetido, otra}. `otra` trae quién y cuándo si lo que ya estaba es
-- distinto; entonces lo de este envío no se guarda. Si es lo mismo (dos personas, o un reintento), es `repetido`.
create function app.fn_como_sale(p_cirugia uuid, p_salida public.salida_operado, p_motivo text default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_motivo text := left(nullif(trim(p_motivo), ''), 300);
  v_estancia uuid;
  c public.cirugias;
  s public.salidas_operado;
  v_igual boolean;
begin
  if p_salida is null then
    raise exception 'Falta decir cómo sale: alta, prealta o en evolución' using errcode = '22023', hint = 'sale';
  end if;
  -- El mismo primer candado que Piso, «Anular cierre» y el cambio de destino: el internamiento. La cirugía no se
  -- aparta: quien la cierra la toma antes que el internamiento.
  select x.id into v_estancia from public.estancias x join public.cirugias y on y.estancia_id = x.id
   where y.id = p_cirugia and y.servicio_id = v_servicio and x.servicio_id = v_servicio for update of x;
  -- Ya con el candado: lo que haya quedado mientras se esperaba.
  select * into c from public.cirugias x where x.id = p_cirugia and x.servicio_id = v_servicio;
  if c.id is null then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  if c.estado <> 'realizada' or c.estancia_id is null then
    raise exception 'Esta cirugía no espera cómo sale.' using errcode = 'P0001', hint = 'estado';
  end if;
  if c.estancia_id is distinct from v_estancia then
    raise exception 'La cirugía cambió mientras tanto; vuelve a cargar' using errcode = 'PT409', hint = 'conflicto_version';
  end if;
  -- Solo la de este internamiento, como la pantalla (app.cierre_de_cirugia, 1263): la de un ingreso retirado no cuenta.
  select * into s from public.salidas_operado x
   where x.cirugia_id = c.id and x.estancia_id = c.estancia_id and x.servicio_id = v_servicio
   order by x.secuencia desc limit 1;
  if s.id is null then
    perform app.fn_salida_operado(c.estancia_id, p_salida, v_motivo, c.id);
    return jsonb_build_object('salida', p_salida, 'motivo', v_motivo, 'repetido', false, 'otra', null);
  end if;
  -- El motivo solo distingue a «En evolución»: alta y prealta se dicen sin él. «Complicación» es la misma razón con o
  -- sin su detalle: aquí no se escribe, lo agrega la app de lo anotado al cerrar.
  v_igual := s.salida = p_salida
    and (p_salida <> 'en_evolucion' or s.motivo is not distinct from v_motivo
         or (s.motivo ~ '^Complicación posquirúrgica(:|$)' and v_motivo ~ '^Complicación posquirúrgica(:|$)'));
  return jsonb_build_object('salida', s.salida, 'motivo', s.motivo, 'repetido', v_igual,
    'otra', case when not v_igual then jsonb_build_object('por', app.guardado_quien(s.creado_por), 'en', s.creado_en) end);
end $$;
revoke all on function app.fn_como_sale(uuid, public.salida_operado, text) from public, anon, authenticated, service_role;
grant execute on function app.fn_como_sale(uuid, public.salida_operado, text) to authenticated;
comment on function app.fn_como_sale(uuid, public.salida_operado, text) is
  'guardado: solo la primera vez, en fila por internamiento; si ya hay otra salida no la toca y contesta cuál, de quién y cuándo';
