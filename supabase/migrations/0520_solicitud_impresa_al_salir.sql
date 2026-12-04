-- 0520 · La solicitud cuenta como impresa cuando de verdad salió (t2-impresion, 4 dic).
--
-- Ángel (prueba en iPhone y PC): «se elige imprimir y a pesar de no haberlo impreso se marca como
-- realizado». Hasta aquí app.fn_emitir_formato registraba la hoja (folio) Y cumplía el primer tiempo
-- del pendiente (0401: «pedir» → «recabar») en el mismo toque, antes de saber si la hoja llegó al
-- papel o a la hoja de compartir del teléfono. Desde aquí son dos pasos:
--
--  · app.fn_emitir_formato gana un último parámetro `p_marcar_solicitud` (por omisión true: las
--    llamadas de antes, las pruebas y la demo siguen igual). La app lo manda en false: registra la
--    hoja con su folio (idempotente con su clave, como siempre) y el pendiente sigue en «pedir».
--  · app.fn_marcar_solicitud_impresa(hoja, clave): la app la llama cuando la hoja salió (la hoja de
--    compartir del teléfono terminó, o en escritorio se abrió de verdad el diálogo de impresión, sin
--    preguntar nada más). Cumple el
--    primer tiempo con ESA hoja y su folio (app.registrar_solicitud, 0401; «Deshacer» igual que
--    antes). Idempotente con su clave y con la solicitud vigente.
--
-- Servicio y persona de la sesión en la primera línea; la hoja se busca solo en ese servicio y el
-- pendiente sale de la hoja (nunca del cliente). Sin delete ni escrituras directas.

-- La hoja que cumple el primer tiempo de un pendiente de solicitud: la elegida (datos.formato) si
-- es una de las suyas; si no, la primera (0401, 0461).
create or replace function app.formato_de_primer_tiempo(p public.pendientes) returns text
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select case when (p.datos ->> 'formato') = any (app.formatos_de_pendiente(p.tipo))
              then p.datos ->> 'formato' else (app.formatos_de_pendiente(p.tipo))[1] end
$$;
revoke all on function app.formato_de_primer_tiempo(public.pendientes)
  from public, anon, authenticated, service_role;

drop function app.fn_emitir_formato(uuid, text, jsonb, uuid, uuid);

create function app.fn_emitir_formato(
  p_estancia uuid, p_formato text, p_contenido jsonb, p_pendiente uuid, p_clave uuid,
  p_marcar_solicitud boolean default true
) returns public.formatos_emitidos
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_persona uuid := app.personal_actual();
  v_unidad uuid;
  v_tipo public.tipo_pendiente;
  v_folio integer;
  v_fila public.formatos_emitidos;
  p public.pendientes;
begin
  if p_clave is null then
    raise exception 'Falta la clave de la emisión' using errcode = '22023';
  end if;
  -- Repetir con la misma clave devuelve la misma hoja (doble toque, reintento de red).
  select * into v_fila from public.formatos_emitidos f
   where f.servicio_id = v_servicio and f.clave_idempotencia = p_clave;
  if found then
    return v_fila;
  end if;
  if p_formato is null or not (p_formato = any (app.formatos_imprimibles())) then
    raise exception 'Formato desconocido' using errcode = '22023';
  end if;
  if p_contenido is null or not app.contenido_formato_valido(p_formato, p_contenido) then
    raise exception 'Lo capturado para el formato está mal formado' using errcode = '22023';
  end if;
  select e.unidad_id into v_unidad from public.estancias e
   where e.id = p_estancia and e.servicio_id = v_servicio and e.invalidada_en is null;
  if v_unidad is null then
    raise exception 'Paciente no encontrado en este servicio' using errcode = 'P0002';
  end if;
  if p_pendiente is not null then
    perform app.exigir_quien_completa();
    select x.tipo into v_tipo from public.pendientes x
     where x.id = p_pendiente and x.servicio_id = v_servicio and x.estancia_id = p_estancia;
    if v_tipo is null then
      raise exception 'Pendiente no encontrado en este paciente' using errcode = 'P0002';
    end if;
    if not (p_formato = any (app.formatos_de_pendiente(v_tipo))) then
      raise exception 'Ese pendiente no se pide con este formato' using errcode = '22023';
    end if;
    -- Mismo orden de candados que las demás operaciones: estancia y luego el pendiente.
    perform 1 from public.estancias e where e.id = p_estancia and e.servicio_id = v_servicio for update;
    select * into p from public.pendientes x where x.id = p_pendiente for update;
  end if;
  -- Folio consecutivo por servicio: un candado por servicio mientras se asigna.
  perform pg_advisory_xact_lock(hashtextextended('formatos_folio:' || v_servicio::text, 0));
  select coalesce(max(f.folio), 0) + 1 into v_folio
    from public.formatos_emitidos f where f.servicio_id = v_servicio;
  insert into public.formatos_emitidos
    (unidad_id, servicio_id, estancia_id, pendiente_id, formato, folio, contenido,
     clave_idempotencia, emitido_por)
  values (v_unidad, v_servicio, p_estancia, p_pendiente, p_formato, v_folio, p_contenido,
          p_clave, v_persona)
  returning * into v_fila;
  if coalesce(p_marcar_solicitud, true) and p.id is not null and p.estado = 'abierto'
     and app.pendiente_de_solicitud(p.tipo) and p_formato = app.formato_de_primer_tiempo(p) then
    perform app.registrar_solicitud(p, 'impresa', v_fila.id, v_fila.folio, null);
  end if;
  return v_fila;
end $$;
revoke all on function app.fn_emitir_formato(uuid, text, jsonb, uuid, uuid, boolean)
  from public, anon, service_role;
grant execute on function app.fn_emitir_formato(uuid, text, jsonb, uuid, uuid, boolean) to authenticated;
comment on function app.fn_emitir_formato(uuid, text, jsonb, uuid, uuid, boolean) is
  'Registra una hoja de formatos con su folio (idempotente por clave). Con p_marcar_solicitud (por omisión) también cumple el primer tiempo del pendiente; la app manda false y lo cumple con app.fn_marcar_solicitud_impresa cuando la hoja salió (0520).';

create or replace function app.fn_marcar_solicitud_impresa(p_formato_emitido uuid, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  f public.formatos_emitidos;
  p public.pendientes;
  s public.pendiente_solicitudes;
begin
  perform app.exigir_quien_completa();
  if p_clave is not null then
    select * into s from public.pendiente_solicitudes x
     where x.servicio_id = v_servicio and x.clave_idempotencia = p_clave;
    if s.id is not null then
      return jsonb_build_object('pendiente_id', s.pendiente_id, 'solicitud', to_jsonb(s), 'repetida', true);
    end if;
  end if;
  select * into f from public.formatos_emitidos x
   where x.id = p_formato_emitido and x.servicio_id = v_servicio;
  if f.id is null then
    raise exception 'Hoja no encontrada en este servicio' using errcode = 'P0002';
  end if;
  if f.pendiente_id is null or f.reimpresion_de is not null then
    raise exception 'Esa hoja no es la solicitud de un pendiente' using errcode = '22023';
  end if;
  perform app.censo_tomar_estancia(f.estancia_id);
  select * into p from public.pendientes x
   where x.id = f.pendiente_id and x.servicio_id = v_servicio for update;
  if p.id is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  if p.estado <> 'abierto' then
    raise exception 'Ese pendiente ya se cerró' using errcode = 'P0001';
  end if;
  if not app.pendiente_de_solicitud(p.tipo) or f.formato <> app.formato_de_primer_tiempo(p) then
    raise exception 'Esa hoja no cumple la solicitud de su pendiente' using errcode = '22023';
  end if;
  s := app.registrar_solicitud(p, 'impresa', f.id, f.folio, p_clave);
  return jsonb_build_object('pendiente_id', p.id, 'solicitud', to_jsonb(s), 'repetida', false);
end $$;
revoke all on function app.fn_marcar_solicitud_impresa(uuid, uuid) from public, anon, service_role;
grant execute on function app.fn_marcar_solicitud_impresa(uuid, uuid) to authenticated;
comment on function app.fn_marcar_solicitud_impresa(uuid, uuid) is
  'La hoja emitida salió (compartida, o abierto el diálogo de impresión): cumple el primer tiempo de su pendiente con esa hoja y su folio. Idempotente (0520).';
