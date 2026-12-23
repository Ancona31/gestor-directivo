-- 0972 · Quirófano: la primera hoja quirúrgica la imprime cualquiera del servicio, y la urgencia de
-- un ingreso posquirúrgico anulado se quita. Ninguna migración anterior se edita; cada función se
-- vuelve a crear completa (cuerpo de su última versión más lo marcado «0972»).
--
-- 1. Imprimir la hoja quirúrgica de UNA cirugía (decisión del jefe, 16-dic: «Que cualquiera puede
--    imprimir la primera impresión también»). Jefe, suplente, médico de base y residente del
--    servicio, con sesión de captura y su nombre, imprimen la hoja de una cirugía programada aunque
--    nunca se haya impreso (0966 lo dejaba solo para reimprimir). Imprimir de golpe todas las del
--    día (o varias a la vez) y publicar el día siguen siendo del jefe y su suplente.
--    app.fn_emitir_hojas_quirurgicas: el resto del servicio pide exactamente una programación.
--    app.fn_reimprimir_hoja_quirurgica (0966) no cambia: llama a la de arriba.
--
-- 2. Urgencia de un ingreso posquirúrgico anulado (decisión del jefe, 16-dic: «si el ingreso
--    posquirúrgico de urgencia se anula, la cirugía se quita también: no hubo procedimiento
--    quirúrgico, no hubo cirugía»). Anular el ingreso es de Piso (app.fn_anular_ingreso); aquí solo
--    queda lista la función INTERNA que Piso llamará:
--
--      app.quirofano_anular_urgencia_de_estancia(p_estancia uuid) returns integer
--
--    · Sin grants: la llama la función de Piso (security definer del mismo dueño) con la sesión de
--      quien anula. El servicio y la unidad salen de la sesión (primera línea) y la estancia se
--      busca dentro de ellos; si no es del servicio y la unidad de la sesión, devuelve 0 sin tocar
--      nada. No exige que la estancia siga vigente (Piso puede llamarla antes o después de marcarla
--      anulada), pero SÍ debe llamarse ANTES del paso de fn_anular_ingreso que suelta las cirugías
--      de la estancia (`update public.cirugias set estancia_id = null … origen <> 'piso'`): después
--      de ese paso ya no hay urgencia ligada que encontrar.
--    · Cada cirugía `origen = 'urgencia'` ligada a esa estancia (cirugias.estancia_id, como la deja
--      app.fn_urgencia_del_ingreso, 0967, al registrarla o al ligar la que ya existía) que no esté
--      cerrada (`realizada`) ni ya cancelada queda fuera de todo:
--        - estado `cancelada` (no abierta: sale de «sin cierre», su QR deja de servir y la entrega de
--          guardia de Piso, 0969, ya no la cuenta: solo cuenta urgencias programadas o realizadas);
--        - la marca en su urgencia: cirugia_urgencias.anulada_en y anulada_motivo = 'ingreso_anulado'.
--          NO se registra en cirugia_suspensiones: ninguna de las 5 causas oficiales de cancelación
--          del IMSS (0940) es «ingreso anulado» y no se inventa una; sin ese registro no cuenta como
--          cancelación en los indicadores (es el mismo camino que el retiro de una solicitud externa,
--          0891: estado `cancelada` con la marca en su propia tabla);
--        - «Urgencias de la guardia» (app.urgencias_de_la_guardia) ya no la lista ni la cuenta;
--        - su pendiente «Cerrar la cirugía (sin cierre registrado)», si existía y seguía abierto, se
--          cancela como los demás del ingreso anulado (no_aplica, «Ingreso anulado: no hubo
--          cirugía»);
--        - lo que colgaba de ella se suelta como en una cancelación: su programación viva (si la
--          tuviera) se libera como `anulada` (sin contarse como suspensión ni cancelación), el
--          material pedido se anula, su incapacidad abierta se cierra y los QR viejos se consumen.
--    · La realizada no se toca (si se operó, hubo cirugía: la corrige Quirófano con su cierre) y no
--      cuenta; tampoco la que ya estaba cancelada o suspendida-cancelada. Devuelve cuántas quitó.
--      Repetirla devuelve 0.
--    · app.cirugia_de_qr dice en llano que el ingreso se anuló.
--
-- Varias unidades: servicio y unidad de la sesión en la primera línea de cada función; toda
-- búsqueda filtra por ellos; ningún parámetro de servicio o unidad.

-- ── 1. Hojas quirúrgicas: la primera de una cirugía, todo el servicio ───────────────────────────
create or replace function app.fn_emitir_hojas_quirurgicas(p_fecha date, p_programaciones uuid[] default null,
                                                           p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, extensions, public, pg_temp as $$
declare
  v_servicio uuid := app.quirofano_exigir_servicio();
  v_unidad uuid := app.unidad_quirofano();
  v_quien uuid := app.personal_actual();
  v_propio uuid := app.servicio_hospital_propio();
  v_jefe boolean := coalesce(app.es_jefe(), false);
  v_contenido jsonb;
  v_pub jsonb;
  v_cambios jsonb := '[]';
  e jsonb;
  v_qr text;
  v_impreso uuid;
  v_hojas jsonb := '[]';
begin
  -- 0972: el jefe y su suplente imprimen todas (o varias a la vez); el resto del servicio, con su
  -- nombre, la de UNA cirugía, sea la primera vez o una reimpresión.
  if not v_jefe then
    perform app.exigir_captura();
    if p_programaciones is null then
      raise exception 'Solo el jefe del servicio y su suplente imprimen todas las hojas quirúrgicas del día'
        using errcode = '42501', hint = 'jefatura';
    end if;
    if cardinality(p_programaciones) <> 1 then
      raise exception 'Solo el jefe del servicio y su suplente imprimen varias hojas quirúrgicas a la vez'
        using errcode = '42501', hint = 'jefatura';
    end if;
  end if;
  if p_fecha is null then
    raise exception 'Falta el día' using errcode = '22023';
  end if;
  v_contenido := app.hoja_del_dia_contenido(v_servicio, v_unidad, p_fecha);
  -- Las pedidas deben ser programaciones vivas de ese día del servicio.
  if p_programaciones is not null and exists (
       select from unnest(p_programaciones) x
        where not exists (select from jsonb_array_elements(v_contenido -> 'cirugias') c where c ->> 'id' = x::text)) then
    raise exception 'Esa cirugía ya no está programada ese día' using errcode = 'P0002';
  end if;
  v_pub := app.publicacion_vigente(v_servicio, p_fecha);
  if v_pub is not null then
    v_cambios := app.cambios_tras_publicar(v_pub -> 'contenido', v_contenido, v_servicio,
                                           (v_pub ->> 'publicada_en')::timestamptz);
  end if;
  for e in select c from jsonb_array_elements(v_contenido -> 'cirugias') c
            where p_programaciones is null or (c ->> 'id')::uuid = any (p_programaciones) loop
    -- 0966: el QR de la cirugía (el mismo en cada impresión), no un token nuevo.
    select x.codigo_qr into v_qr from public.cirugias x
     where x.id = (e ->> 'cirugia_id')::uuid and x.servicio_id = v_servicio and x.unidad_id = v_unidad;
    v_impreso := null;
    insert into public.impresos_quirofano (unidad_id, servicio_id, tipo, fecha, cirugia_id, publicacion_id,
                                           contenido, emitido_por, clave_idempotencia)
    values (v_unidad, v_servicio, 'hoja_quirurgica', p_fecha, (e ->> 'cirugia_id')::uuid, (v_pub ->> 'id')::uuid,
            e, v_quien, case when p_clave is not null then md5(p_clave::text || (e ->> 'cirugia_id'))::uuid end)
    on conflict (servicio_id, clave_idempotencia) where clave_idempotencia is not null do nothing
    returning id into v_impreso;
    if v_impreso is not null then
      perform app.registrar_lectura('impreso_quirofano', v_impreso, 'exportar');
    end if;
    v_hojas := v_hojas || jsonb_build_array(e || jsonb_build_object(
      'token', v_qr,
      'cambio', (select x from jsonb_array_elements(v_cambios) x where x ->> 'cirugia_id' = e ->> 'cirugia_id')));
  end loop;
  return jsonb_build_object(
    'fecha', p_fecha,
    'servicio', (select s.nombre from public.servicios s where s.id = v_servicio),
    'servicio_hospital', (select h.abreviatura from public.servicios_hospital h where h.id = v_propio),
    'publicacion', v_pub - 'contenido',
    'hojas', v_hojas,
    'generada_en', now());
end $$;
revoke all on function app.fn_emitir_hojas_quirurgicas(date, uuid[], uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_emitir_hojas_quirurgicas(date, uuid[], uuid) to authenticated;

-- ── 2. La marca de la urgencia anulada ──────────────────────────────────────────────────────────
alter table public.cirugia_urgencias
  add column anulada_en timestamptz,
  add column anulada_motivo text constraint cirugia_urgencias_anulada_motivo check (anulada_motivo in ('ingreso_anulado')),
  add constraint cirugia_urgencias_anulada_junta check ((anulada_en is null) = (anulada_motivo is null));
comment on column public.cirugia_urgencias.anulada_en is
  'Se anuló el ingreso posquirúrgico que la registró (0972): no hubo cirugía. Su cirugía queda cancelada sin causa oficial (no cuenta como cancelación) y sale de las urgencias de la guardia.';
comment on column public.cirugia_urgencias.anulada_motivo is
  'Por qué se quitó (0972): ingreso_anulado. Va junto con anulada_en.';

-- Lo registrado no se reescribe (0950); la anulación se pone una sola vez y no se deshace (0972).
create or replace function app.cirugia_urgencia_fija() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if (new.unidad_id, new.servicio_id, new.cirugia_id, new.entrada_en, new.guardia, new.solicitada_por,
      new.solicitada_en, new.folio_texto, new.clave_idempotencia, new.creado_en)
     is distinct from
     (old.unidad_id, old.servicio_id, old.cirugia_id, old.entrada_en, old.guardia, old.solicitada_por,
      old.solicitada_en, old.folio_texto, old.clave_idempotencia, old.creado_en) then
    raise exception 'La urgencia no cambia de servicio, cirugía, guardia ni folio' using errcode = 'P0001';
  end if;
  -- 0972
  if old.anulada_en is not null
     and (new.anulada_en, new.anulada_motivo) is distinct from (old.anulada_en, old.anulada_motivo) then
    raise exception 'La anulación de la urgencia no se deshace' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.cirugia_urgencia_fija() from public, anon, authenticated, service_role;

-- ── 3. Quitar la urgencia de un ingreso anulado (interna; la llama Piso) ────────────────────────
create or replace function app.quirofano_anular_urgencia_de_estancia(p_estancia uuid) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  v_quien uuid := app.personal_actual();
  e public.estancias;
  c public.cirugias;
  p public.programaciones_quirofano;
  v_antes jsonb;
  v_quitadas integer := 0;
begin
  if v_servicio is null or v_unidad is null or p_estancia is null then
    return 0;
  end if;
  select * into e from public.estancias x
   where x.id = p_estancia and x.servicio_id = v_servicio and x.unidad_id = v_unidad;
  if e.id is null then
    return 0;
  end if;
  for c in select x.* from public.cirugias x
             join public.cirugia_urgencias u
               on u.cirugia_id = x.id and u.servicio_id = x.servicio_id and u.unidad_id = x.unidad_id
            where x.estancia_id = e.id and x.servicio_id = v_servicio and x.unidad_id = v_unidad
              and x.origen = 'urgencia' and x.estado not in ('realizada', 'cancelada')
              and u.anulada_en is null
            order by x.id
            for update of x loop
    -- Su programación viva (una urgencia nace sin ella; si se reprogramó en sala, se libera).
    p := app.programacion_viva_de(c);
    if p.id is not null then
      perform app.quirofano_candados(array[p.sala_id || '/' || p.fecha]);
      select * into p from public.programaciones_quirofano where id = p.id for update;
      v_antes := app.programacion_foto(p);
      update public.programaciones_quirofano
         set liberada_en = now(), liberada_motivo = 'anulada'
       where id = p.id
      returning * into p;
      insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues,
                                               motivo, lote, por)
      values (p.unidad_id, v_servicio, p.id, 'desprogramada', v_antes, null, 'Ingreso anulado: no hubo cirugía',
              gen_random_uuid(), v_quien);
    end if;
    update public.cirugias set estado = 'cancelada', programacion_actual_id = null
     where id = c.id and servicio_id = v_servicio
    returning * into c;
    update public.cirugia_urgencias set anulada_en = now(), anulada_motivo = 'ingreso_anulado'
     where cirugia_id = c.id and servicio_id = v_servicio and unidad_id = v_unidad;
    update public.solicitudes_material set anulada_en = now()
     where servicio_id = v_servicio and unidad_id = v_unidad and cirugia_id = c.id and anulada_en is null;
    update public.incapacidades
       set cerrada_en = now(), motivo_cierre = 'Ingreso anulado: no hubo cirugía'
     where servicio_id = v_servicio and unidad_id = v_unidad and cirugia_id = c.id and cerrada_en is null;
    perform app.consumir_tokens_cierre(c.id, v_servicio);
    -- Su pendiente «Cerrar la cirugía (sin cierre registrado)»: ya no hay nada que cerrar.
    update public.pendientes
       set estado = 'cancelado', cerrado_en = now(), cerrado_por = v_quien, cierre_decision = 'no_aplica',
           cierre_nota = 'Ingreso anulado: no hubo cirugía'
     where servicio_id = v_servicio and estancia_id = e.id
       and regla_clave = 'cierre_' || replace(c.id::text, '-', '') and estado = 'abierto';
    v_quitadas := v_quitadas + 1;
  end loop;
  return v_quitadas;
end $$;
revoke all on function app.quirofano_anular_urgencia_de_estancia(uuid) from public, anon, authenticated, service_role;
comment on function app.quirofano_anular_urgencia_de_estancia(uuid) is
  'Interna (0972), para app.fn_anular_ingreso de Piso, ANTES de soltar las cirugías de la estancia: cancela sin causa oficial las urgencias no realizadas ligadas a la estancia (servicio y unidad de la sesión) y devuelve cuántas quitó.';

-- ── 4. Urgencias de la guardia (0950) sin las anuladas ──────────────────────────────────────────
create or replace function app.urgencias_de_la_guardia() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.urgencia_exigir_servicio();
  v_unidad uuid := app.unidad_id();
  v_guardia date := app.guardia_de_la_unidad(v_unidad, now());
begin
  return jsonb_build_object(
    'zona', app.zona_horaria_unidad(v_unidad),
    'guardia', v_guardia,
    'guardia_texto', app.guardia_en_llano(v_guardia),
    'desde', app.inicio_guardia_unidad(v_unidad, v_guardia),
    'hasta', app.inicio_guardia_unidad(v_unidad, v_guardia + 1),
    'urgencias', coalesce((
      select jsonb_agg(app.urgencia_json(u) order by u.entrada_en desc)
        from public.cirugia_urgencias u
       where u.servicio_id = v_servicio and u.unidad_id = v_unidad and u.guardia = v_guardia
         and u.anulada_en is null), '[]'::jsonb),  -- 0972
    'sin_cerrar', coalesce((
      select jsonb_agg(app.urgencia_json(u) order by u.entrada_en desc)
        from public.cirugia_urgencias u
        join public.cirugias c on c.id = u.cirugia_id and c.servicio_id = u.servicio_id
       where u.servicio_id = v_servicio and u.unidad_id = v_unidad
         and u.guardia < v_guardia and u.guardia >= v_guardia - 7 and c.estado = 'programada'
         and u.anulada_en is null), '[]'::jsonb));  -- 0972
end $$;
revoke all on function app.urgencias_de_la_guardia() from public, anon, authenticated, service_role;
grant execute on function app.urgencias_de_la_guardia() to authenticated;

-- ── 5. El QR de una urgencia anulada lo dice en llano (0966 más «0972») ─────────────────────────
create or replace function app.cirugia_de_qr(p_codigo text) returns uuid
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  c public.cirugias;
begin
  if p_codigo is null or p_codigo !~ '^[A-Za-z0-9_-]{16,128}$' then
    raise exception 'Este QR no sirve' using errcode = 'P0002';
  end if;
  select * into c from public.cirugias x
   where x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.codigo_qr = p_codigo;
  if c.id is null then
    -- Compatibilidad: QR impreso antes de 0966 (solo su huella; ni caducidad ni consumo cuentan:
    -- manda el estado de la cirugía, como en el QR estable).
    select x.* into c
      from privado.tokens_recurso t
      join public.cirugias x on x.id = t.recurso_id and x.servicio_id = v_servicio and x.unidad_id = v_unidad
     where t.token_hash = pg_catalog.sha256(convert_to(p_codigo, 'UTF8')) and t.tipo = 'cierre_cirugia'
       and t.servicio_id = v_servicio and t.unidad_id = v_unidad;
  end if;
  if c.id is null then
    raise exception 'Este QR no es de tu servicio o ya no sirve' using errcode = 'P0002';
  end if;
  if not app.cirugia_abierta(c) then
    raise exception '%', case
        when c.estado = 'cancelada' and exists (
               select from public.cirugia_urgencias u
                where u.cirugia_id = c.id and u.servicio_id = v_servicio and u.unidad_id = v_unidad
                  and u.anulada_en is not null)
          then 'Se anuló el ingreso de esta urgencia: no hubo cirugía'  -- 0972
        when c.estado = 'realizada' then 'Esta cirugía ya se cerró'
        when c.estado = 'suspendida' then 'Esta cirugía se suspendió: el QR vuelve a servir cuando se reprograme'
        when c.estado = 'cancelada' then 'Esta cirugía se canceló: ya no se opera'
        else 'Esta cirugía ya no tiene fecha: el QR vuelve a servir cuando se programe' end
      using errcode = 'P0001',
            hint = case when c.estado in ('realizada', 'suspendida', 'cancelada') then c.estado::text
                        else 'sin_fecha' end;
  end if;
  return c.id;
end $$;
revoke all on function app.cirugia_de_qr(text) from public, anon, authenticated, service_role;
grant execute on function app.cirugia_de_qr(text) to authenticated;
