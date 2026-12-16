-- 0966 · Quirófano: un solo QR por cirugía (decisión del jefe, 15-dic: «¿por qué tiene que ser un QR
-- diferente siempre? Quisiera que fuera uno por evento» y «Que cualquiera pueda reimprimir la hoja»).
-- Ninguna migración anterior se edita; cada función se vuelve a crear completa (cuerpo de su última
-- versión, 0952, más lo marcado «0966»).
--
-- 1. El QR estable vive en la propia cirugía: public.cirugias.codigo_qr, 64 hexadecimales de dos
--    gen_random_uuid (244 bits al azar: ni adivinable ni enumerable), único por servicio, en claro
--    (no es secreto: cerrar exige la sesión del mismo servicio y unidad). Lo recibe cada cirugía al
--    nacer (valor por omisión) y las que ya existen aquí mismo. Nadie lo escribe: la app solo lee
--    cirugías (las escrituras son funciones que no lo tocan). Es el mismo en la primera impresión y
--    en cada reimpresión, y no cambia al reprogramar (es de la cirugía, no de la programación).
-- 2. Emitir: la hoja quirúrgica y el paquete de urgencia ya no crean token por impresión: llevan el
--    código de la cirugía. impresos_quirofano sigue anotando cada impresión y reimpresión.
-- 3. Validar: una sola función, app.cirugia_de_qr(p_codigo text) → la cirugía, con la sesión de
--    captura del MISMO servicio Y unidad. No caduca ni depende de la fecha. Si la cirugía ya no está
--    abierta lo dice en llano (P0001, hint = cómo terminó: realizada | suspendida | cancelada |
--    sin_fecha). Una suspendida que se reprograma vuelve a estar abierta: el mismo QR vuelve a servir.
--    Compatibilidad: los QR impresos antes (token con huella en privado.tokens_recurso, 0931/0952)
--    siguen abriendo su cirugía con la misma regla (abierta = sirve), sin importar su caducidad ni si
--    se consumieron en una suspensión. app.cirugia_de_token(bytea) se elimina.
-- 4. Cerrar, suspender o cancelar siguen consumiendo los tokens viejos (app.consumir_tokens_cierre,
--    sin cambios); el QR estable no se consume: deja de aceptar cierre porque la cirugía ya no está
--    abierta (app.cirugia_para_cerrar, sin cambios).
-- 5. Reimprimir la hoja quirúrgica de UNA cirugía: todo el personal del servicio con sesión de captura
--    y nombre (jefe, suplente, médico de base, residente), siempre que su hoja ya se haya impreso
--    alguna vez. Imprimir todas las del día y la primera hoja de una cirugía siguen siendo del jefe y
--    su suplente. app.fn_reimprimir_hoja_quirurgica(p_cirugia) resuelve la programación viva (para
--    el botón de la ficha de Piso y el detalle de «Mi servicio»).
--
-- Varias unidades: servicio y unidad de la sesión en la primera línea de cada función; toda búsqueda
-- filtra por ellos; ningún parámetro de servicio o unidad.

-- ── 1. El código del QR en la cirugía ──────────────────────────────────────────────────────────
-- Un valor por omisión volátil se evalúa fila por fila al agregar la columna (sin disparadores).
alter table public.cirugias
  add column codigo_qr text not null
    default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''))
    constraint cirugias_codigo_qr_forma check (codigo_qr ~ '^[0-9a-f]{64}$');
alter table public.cirugias
  add constraint cirugias_codigo_qr_unico unique (servicio_id, codigo_qr);
comment on column public.cirugias.codigo_qr is
  'El QR de la cirugía (0966): uno solo, el mismo en cada impresión y reimpresión y al reprogramar. Al azar, no secreto: cerrar exige la sesión del mismo servicio y unidad.';

-- ── 2. Hojas quirúrgicas (0952) con el QR de la cirugía y reimpresión para todo el servicio ────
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
  -- 0966: el jefe y su suplente imprimen todas (y la primera de cada cirugía); el resto del servicio
  -- reimprime la de una cirugía ya impresa, con su nombre.
  if not v_jefe then
    perform app.exigir_captura();
    if p_programaciones is null then
      raise exception 'Solo el jefe del servicio y su suplente imprimen todas las hojas quirúrgicas del día'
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
  -- 0966: reimprimir es de todos; la primera hoja de una cirugía, del jefe o su suplente.
  if not v_jefe and exists (
       select from jsonb_array_elements(v_contenido -> 'cirugias') c
        where (c ->> 'id')::uuid = any (p_programaciones)
          and not exists (select from public.impresos_quirofano i
                           where i.servicio_id = v_servicio and i.unidad_id = v_unidad
                             and i.tipo = 'hoja_quirurgica' and i.cirugia_id = (c ->> 'cirugia_id')::uuid)) then
    raise exception 'La primera hoja quirúrgica de esta cirugía la imprime el jefe del servicio o su suplente'
      using errcode = '42501', hint = 'jefatura';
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

-- Reimprimir la hoja de UNA cirugía por su id (ficha de Piso, detalle de «Mi servicio»): busca su
-- programación viva en el servicio y la unidad de la sesión y emite como arriba (mismas reglas).
create or replace function app.fn_reimprimir_hoja_quirurgica(p_cirugia uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.quirofano_exigir_servicio();
  v_unidad uuid := app.unidad_quirofano();
  c public.cirugias;
  p public.programaciones_quirofano;
begin
  select * into c from public.cirugias x
   where x.id = p_cirugia and x.servicio_id = v_servicio and x.unidad_id = v_unidad;
  if c.id is null then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  p := app.programacion_viva_de(c);
  if c.estado <> 'programada' or p.id is null then
    raise exception 'Esa cirugía ya no está programada' using errcode = 'P0002';
  end if;
  return app.fn_emitir_hojas_quirurgicas(p.fecha, array[p.id], null);
end $$;
revoke all on function app.fn_reimprimir_hoja_quirurgica(uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_reimprimir_hoja_quirurgica(uuid) to authenticated;

-- ── 3. Paquete de urgencia (0952) con el QR de la cirugía ──────────────────────────────────────
create or replace function app.fn_paquete_urgencia(p_cirugia uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  u public.cirugia_urgencias;
  c public.cirugias;
  v_token text;
  v_json jsonb;
  v_impreso uuid;
  v_hojas integer;
begin
  perform app.urgencia_solicitante(v_servicio);
  select * into u from public.cirugia_urgencias x
   where x.cirugia_id = p_cirugia and x.servicio_id = v_servicio and x.unidad_id = v_unidad;
  if u.id is null then
    raise exception 'Urgencia no encontrada' using errcode = 'P0002';
  end if;
  select * into c from public.cirugias x
   where x.id = u.cirugia_id and x.servicio_id = v_servicio and x.unidad_id = v_unidad;
  -- 0966: el QR de la cirugía (el mismo en cada impresión), solo mientras siga abierta.
  if app.cirugia_abierta(c) then
    v_token := c.codigo_qr;
  end if;
  v_json := app.urgencia_json(u);
  v_hojas := case when c.sangre_paquetes is not null then 3 else 2 end;
  insert into public.impresos_quirofano (unidad_id, servicio_id, tipo, fecha, cirugia_id, contenido, emitido_por)
  values (v_unidad, v_servicio, 'paquete_urgencia', u.guardia, c.id,
          v_json || jsonb_build_object('hojas', v_hojas, 'con_qr', v_token is not null),
          app.personal_actual())
  returning id into v_impreso;
  perform app.registrar_lectura('paquete_urgencia', c.id, case when exists (
    select from auditoria.lecturas l where l.objeto_tipo = 'paquete_urgencia' and l.objeto_id = c.id
                                       and l.servicio_id = v_servicio) then 'reimprimir' else 'exportar' end);
  return v_json || jsonb_build_object(
    'token', v_token,
    'impreso_id', v_impreso,
    'hojas', v_hojas,
    'zona', app.zona_horaria_unidad(v_unidad),
    'servicio', (select s.nombre from public.servicios s where s.id = v_servicio),
    'impreso_por', (select p.nombre_completo from public.personal p where p.id = app.personal_actual()));
end $$;
revoke all on function app.fn_paquete_urgencia(uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_paquete_urgencia(uuid) to authenticated;

-- ── 4. Una sola validación: QR → cirugía ───────────────────────────────────────────────────────
-- Con la sesión de captura (con nombre) del MISMO servicio y unidad. Primero el QR estable; si no,
-- un QR impreso antes de 0966 (huella del token). Un código que no es del servicio y la unidad de la
-- sesión es «no sirve» (P0002), sin decir de quién es. Si la cirugía ya no está abierta, P0001 con
-- el estado en el hint y el mensaje en llano.
drop function app.cirugia_de_token(bytea);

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
    raise exception '%', case c.estado
        when 'realizada' then 'Esta cirugía ya se cerró'
        when 'suspendida' then 'Esta cirugía se suspendió: el QR vuelve a servir cuando se reprograme'
        when 'cancelada' then 'Esta cirugía se canceló: ya no se opera'
        else 'Esta cirugía ya no tiene fecha: el QR vuelve a servir cuando se programe' end
      using errcode = 'P0001',
            hint = case when c.estado in ('realizada', 'suspendida', 'cancelada') then c.estado::text
                        else 'sin_fecha' end;
  end if;
  return c.id;
end $$;
revoke all on function app.cirugia_de_qr(text) from public, anon, authenticated, service_role;
grant execute on function app.cirugia_de_qr(text) to authenticated;
