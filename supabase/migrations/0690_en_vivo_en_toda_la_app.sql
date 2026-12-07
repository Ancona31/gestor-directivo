-- 0690 · «En vivo» en toda la app del piso (Ángel, 6 dic: «la función de en tiempo real… la íbamos
-- a aplicar para toda la app»; docs/especificacion/origen/tiempo-real-pase.md, «Etapa 3»).
--
-- 0590 avisaba de lo que enseña la tarjeta del pase (16 tablas, más las series de 0599). Ahora lo
-- escuchan también el censo (lista, tarjetas, tablero de camas), la ficha completa, modo pendientes,
-- Pendientes de hoy, Pendientes más antiguos, Resumen de piso y el tablero del jefe, que enseñan
-- más cosas. Aquí se suman los disparadores de lo que faltaba, con el MISMO patrón y la misma
-- señal (solo ids opacos: la estancia y quién; nunca datos del paciente), y la huella del sondeo
-- de respaldo crece con ellas.
--
-- 1. app.en_vivo_enviar(servicio, estancia): lo que hacía el cuerpo de app.en_vivo_avisar (una
--    señal por transacción, servicio y paciente; sin Realtime no hace nada; un fallo nunca tumba la
--    escritura), aparte para que lo use también el disparador de pacientes. Interno: nadie de la
--    app lo puede llamar.
-- 2. Disparadores AFTER por renglón en lo que faltaba:
--    · Con estancia: resultados de pendientes (y lo agregado al lab especial), estudios y
--      documentos (adjuntos, fotos), baterías de laboratorio, estado del paciente, salidas de la
--      unidad y del operado, cambios de servicio, egreso deshecho, cirugías y su preparación,
--      «Programar» (eventos y detenciones), excepciones del protocolo, formatos emitidos,
--      «Vigilar» de la entrega, envíos y aplazamientos de pendientes, cambios de series y el hilo
--      de valoraciones (pedidos, vueltas, pelotas, decisiones). El material solicitado (0642) ya
--      avisaba: es una solicitud y el cierre de un pendiente.
--    · Sin estancia (la señal dice «algo cambió en tu servicio»): camas (tablero), configuración
--      del servicio (umbrales y cuota de adjuntos), entregas de guardia, sus acuses y las pedidas
--      por el jefe, asignación de guardias y «No se pudo» de prioritarios.
--    · Pacientes (nombre, alergias, crónicos…): la señal lleva cada internamiento vivo o reciente
--      de ese paciente en ESE servicio (sin ninguno no avisa: no se ve en ninguna pantalla).
--    No avisan, a propósito: el latido de modo pendientes (pendientera_presencias, cada 8 s por
--    persona; sería ruido), lo que es de una sola persona (vistos, vistas del censo, apariencia),
--    mensajería, accesos y catálogos.
-- 3. app.en_vivo_version(): la huella de 0590 más la de cada tabla nueva. Para las del paciente
--    cuenta los renglones de los internamientos vivos o de hoy y su xmin más alto (la transacción
--    que los escribió por última vez: capta inserciones y cambios aunque la tabla no tenga
--    `actualizado_en`). Solo lectura, el servicio de la sesión en su primera línea.
--
-- Varias unidades: sin tablas nuevas. El tema sigue siendo uno por servicio y lo decide la base
-- (`app.en_vivo_canal()`); los disparadores toman el servicio de la fila ya escrita (RLS ya la
-- validó), como en 0590.

-- ── 1. El envío, aparte ──────────────────────────────────────────────────────
create or replace function app.en_vivo_enviar(p_servicio uuid, p_estancia uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_tx text := txid_current()::text;
  v_marca text := coalesce(current_setting('app.en_vivo', true), '');
  v_clave text := '|' || p_servicio::text || '/' || coalesce(p_estancia::text, '-');
begin
  if p_servicio is null then
    return;
  end if;
  if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is null then
    return;
  end if;
  -- Lo ya avisado en ESTA transacción: «tx|<servicio>/<estancia>|…».
  if split_part(v_marca, '|', 1) is distinct from v_tx then
    v_marca := v_tx;
  end if;
  if position(v_clave in v_marca) > 0 then
    return;
  end if;
  perform set_config('app.en_vivo', v_marca || v_clave, true);

  -- La señal: solo ids opacos del propio servicio. Nunca nombres, diagnósticos ni notas.
  begin
    execute 'select realtime.send($1, $2, $3, true)'
      using jsonb_build_object('estancia', p_estancia, 'por', app.personal_actual()),
            'cambio', 'en-vivo:' || p_servicio::text;
  exception when others then
    -- El aviso es una comodidad: la escritura ya está hecha y el sondeo la alcanza.
    raise warning 'en_vivo: no se pudo avisar (%)', sqlerrm;
  end;
end $$;
revoke all on function app.en_vivo_enviar(uuid, uuid) from public, anon, authenticated, service_role;

-- tg_argv[0]: la columna que dice el paciente (estancia_id, id en estancias, o '-' si la tabla no
-- es de un paciente: la señal va sin estancia).
create or replace function app.en_vivo_avisar() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_fila jsonb := to_jsonb(new);
begin
  perform app.en_vivo_enviar((v_fila ->> 'servicio_id')::uuid, (v_fila ->> tg_argv[0])::uuid);
  return null;
end $$;
revoke all on function app.en_vivo_avisar() from public, anon, authenticated, service_role;

-- Pacientes: la señal va por cada internamiento vivo (o egresado hoy) del paciente en su servicio.
create or replace function app.en_vivo_avisar_paciente() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_estancia uuid;
begin
  -- Sin internamiento en el servicio no se ve en ninguna pantalla: no avisa (al ingresar, avisa
  -- el internamiento que se crea en la misma transacción).
  for v_estancia in
    select e.id from public.estancias e
     where e.servicio_id = new.servicio_id and e.paciente_id = new.id
       and (e.egreso_en is null or e.egreso_en > now() - interval '1 day')
  loop
    perform app.en_vivo_enviar(new.servicio_id, v_estancia);
  end loop;
  return null;
end $$;
revoke all on function app.en_vivo_avisar_paciente() from public, anon, authenticated, service_role;

-- ── 2. Disparadores de lo que faltaba ────────────────────────────────────────
do $$
declare
  t record;
begin
  for t in
    select * from (values
      ('pendiente_resultados', 'estancia_id'),
      ('pendiente_resultados_agregados', 'estancia_id'),
      ('pendiente_envios', 'estancia_id'),
      ('pendiente_aplazamientos', 'estancia_id'),
      ('pendiente_serie_cambios', 'estancia_id'),
      ('adjuntos', 'estancia_id'),
      ('baterias_laboratorio', 'estancia_id'),
      ('estancia_estados', 'estancia_id'),
      ('estancia_egresos_deshechos', 'estancia_id'),
      ('salidas_de_unidad', 'estancia_id'),
      ('salidas_operado', 'estancia_id'),
      ('cambios_de_servicio', 'estancia_id'),
      ('cirugias', 'estancia_id'),
      ('cirugia_preparacion', 'estancia_id'),
      ('programar_eventos', 'estancia_id'),
      ('programar_detenciones', 'estancia_id'),
      ('protocolo_excepciones', 'estancia_id'),
      ('formatos_emitidos', 'estancia_id'),
      ('entrega_vigilar', 'estancia_id'),
      ('valoracion_pedidos', 'estancia_id'),
      ('valoracion_vueltas', 'estancia_id'),
      ('valoracion_pelotas', 'estancia_id'),
      ('valoracion_decisiones', 'estancia_id'),
      ('camas', '-'),
      ('configuracion_servicio', '-'),
      ('entregas_guardia', '-'),
      ('acuses_entrega', '-'),
      ('entregas_pedidas', '-'),
      ('guardia_asignaciones', '-'),
      ('prioridad_no_se_pudo', '-')
    ) as v (tabla, columna)
  loop
    execute format(
      'create trigger en_vivo after insert or update on public.%I
         for each row execute function app.en_vivo_avisar(%L)',
      t.tabla, t.columna);
  end loop;
end $$;

create trigger en_vivo after insert or update on public.pacientes
  for each row execute function app.en_vivo_avisar_paciente();

-- ── 3. La huella del sondeo de respaldo, con todo lo anterior ────────────────
-- Las ventanas de un día solo acotan la lectura: lo que cambia ahora siempre cae dentro.
create or replace function app.en_vivo_version() returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_desde timestamptz := now() - interval '1 day';
  v_vivas uuid[];
  v_pacientes uuid[];
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  -- Los internamientos que las pantallas enseñan: vivos, o que cambiaron (egreso) en el día.
  select coalesce(array_agg(e.id), '{}'), coalesce(array_agg(distinct e.paciente_id), '{}')
    into v_vivas, v_pacientes
    from public.estancias e
   where e.servicio_id = v_servicio and (e.egreso_en is null or e.actualizado_en > v_desde);

  return md5(concat_ws('|',
    -- Lo de 0590 (igual que antes).
    (select count(*) || '.' || coalesce(max(x.actualizado_en)::text, '') from public.pendientes x
      where x.servicio_id = v_servicio and (x.estado = 'abierto' or x.actualizado_en > v_desde)),
    (select count(*) || '.' || coalesce(max(x.actualizado_en)::text, '') from public.estancias x
      where x.servicio_id = v_servicio and (x.egreso_en is null or x.actualizado_en > v_desde)),
    (select count(*) || '.' || coalesce(max(coalesce(x.anulado_en, x.creado_en))::text, '')
       from public.pase_vistos x
      where x.servicio_id = v_servicio and (x.creado_en > v_desde or x.anulado_en > v_desde)),
    (select max(x.creado_en)::text from public.pendiente_actualizaciones x
      where x.servicio_id = v_servicio and x.creado_en > v_desde),
    (select max(x.actualizado_en)::text from public.pendiente_asignaciones x
      where x.servicio_id = v_servicio and x.actualizado_en > v_desde),
    (select max(x.actualizado_en)::text from public.pendiente_tomas x
      where x.servicio_id = v_servicio and x.actualizado_en > v_desde),
    (select max(x.actualizado_en)::text from public.pendiente_solicitudes x
      where x.servicio_id = v_servicio and x.actualizado_en > v_desde),
    (select max(x.actualizado_en)::text from public.pendiente_prioridades x
      where x.servicio_id = v_servicio and x.actualizado_en > v_desde),
    (select max(x.actualizado_en)::text from public.altas_iniciadas x
      where x.servicio_id = v_servicio and x.actualizado_en > v_desde),
    (select max(x.actualizado_en)::text from public.altas_diferidas x
      where x.servicio_id = v_servicio and x.actualizado_en > v_desde),
    (select max(x.actualizado_en)::text from public.protocolo_inicios x
      where x.servicio_id = v_servicio and x.actualizado_en > v_desde),
    (select max(x.actualizado_en)::text from public.laboratorios x
      where x.servicio_id = v_servicio and x.actualizado_en > v_desde),
    (select max(x.actualizado_en)::text from public.laboratorios_personalizados x
      where x.servicio_id = v_servicio and x.actualizado_en > v_desde),
    (select max(x.actualizado_en)::text from public.esperas_de_cama x
      where x.servicio_id = v_servicio and x.actualizado_en > v_desde),
    (select max(x.actualizado_en)::text from public.valoraciones x
      where x.servicio_id = v_servicio and x.actualizado_en > v_desde),
    (select max(x.actualizado_en)::text from public.manejos_conjuntos x
      where x.servicio_id = v_servicio and x.actualizado_en > v_desde),
    -- Series (0599) y lo de 0690: renglones de los internamientos a la vista y su última escritura.
    (select count(*) || '.' || coalesce(max(x.xmin::text::bigint), 0) from public.pendiente_series x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(max(x.xmin::text::bigint), 0) from public.pendiente_serie_vueltas x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(max(x.xmin::text::bigint), 0) from public.pendiente_resultados x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(max(x.xmin::text::bigint), 0) from public.pendiente_resultados_agregados x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(max(x.xmin::text::bigint), 0) from public.pendiente_envios x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(max(x.xmin::text::bigint), 0) from public.pendiente_aplazamientos x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(max(x.xmin::text::bigint), 0) from public.pendiente_serie_cambios x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(max(x.xmin::text::bigint), 0) from public.adjuntos x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(max(x.xmin::text::bigint), 0) from public.baterias_laboratorio x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(max(x.xmin::text::bigint), 0) from public.estancia_estados x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(max(x.xmin::text::bigint), 0) from public.estancia_egresos_deshechos x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(max(x.xmin::text::bigint), 0) from public.salidas_de_unidad x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(max(x.xmin::text::bigint), 0) from public.salidas_operado x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(max(x.xmin::text::bigint), 0) from public.cambios_de_servicio x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(max(x.xmin::text::bigint), 0) from public.cirugias x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(max(x.xmin::text::bigint), 0) from public.cirugia_preparacion x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(max(x.xmin::text::bigint), 0) from public.programar_eventos x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(max(x.xmin::text::bigint), 0) from public.programar_detenciones x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(max(x.xmin::text::bigint), 0) from public.protocolo_excepciones x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(max(x.xmin::text::bigint), 0) from public.formatos_emitidos x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(max(x.xmin::text::bigint), 0) from public.entrega_vigilar x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(max(x.xmin::text::bigint), 0) from public.valoracion_pedidos x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(max(x.xmin::text::bigint), 0) from public.valoracion_vueltas x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(max(x.xmin::text::bigint), 0) from public.valoracion_pelotas x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(max(x.xmin::text::bigint), 0) from public.valoracion_decisiones x
      where x.servicio_id = v_servicio and x.estancia_id = any (v_vivas)),
    (select count(*) || '.' || coalesce(max(x.xmin::text::bigint), 0) from public.pacientes x
      where x.servicio_id = v_servicio and x.id = any (v_pacientes)),
    -- Lo que no es de un paciente.
    (select count(*) || '.' || coalesce(max(x.xmin::text::bigint), 0) from public.camas x
      where x.servicio_id = v_servicio),
    (select coalesce(max(x.xmin::text::bigint), 0)::text from public.configuracion_servicio x
      where x.servicio_id = v_servicio),
    (select count(*) || '.' || coalesce(max(x.xmin::text::bigint), 0) from public.entregas_guardia x
      where x.servicio_id = v_servicio and (x.entregada_en is null or x.entregada_en > v_desde)),
    (select count(*) || '.' || coalesce(max(x.xmin::text::bigint), 0) from public.acuses_entrega x
      where x.servicio_id = v_servicio and x.recibido_en > v_desde),
    (select count(*) || '.' || coalesce(max(x.xmin::text::bigint), 0) from public.entregas_pedidas x
      where x.servicio_id = v_servicio and x.creado_en > v_desde),
    (select max(x.actualizado_en)::text from public.guardia_asignaciones x
      where x.servicio_id = v_servicio and x.actualizado_en > v_desde),
    (select max(x.actualizado_en)::text from public.prioridad_no_se_pudo x
      where x.servicio_id = v_servicio and x.actualizado_en > v_desde)));
end $$;

revoke all on function app.en_vivo_version() from public, anon;
grant execute on function app.en_vivo_version() to authenticated;
