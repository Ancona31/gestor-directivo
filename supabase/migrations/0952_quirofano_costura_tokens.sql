-- 0952 · Quirófano, integración de la etapa 3 (I4): un solo camino para el QR de cierre y el paquete
-- de urgencia en los impresos. Ninguna migración anterior se edita; cada función se vuelve a crear
-- completa (cuerpo de su última versión más lo marcado «0952»).
--
-- 1. Emitir: el token lo emiten SOLO las hojas quirúrgicas (Q3A, app.fn_emitir_hojas_quirurgicas) y el
--    paquete de urgencia (Q3C, app.fn_paquete_urgencia), las dos con la misma pieza interna
--    app.token_cierre_nuevo: 32 bytes aleatorios en base64url (43 caracteres), solo su sha256 en
--    privado.tokens_recurso (`cierre_cirugia`, con servicio y unidad) y una caducidad COHERENTE para
--    los dos: las 00:00 (zona de la unidad) del día de la cirugía + 30; el día es el de su
--    programación viva o, en una urgencia, el de su guardia. Antes Q3A caducaba a 30 días y Q3C
--    nunca.
-- 2. Validar: una sola función, app.cirugia_de_token (0941, Q3B): exige la sesión de captura, el
--    servicio Y la unidad de la sesión; dice «ya se usó» o «venció». La versión de Q3A (0931, misma
--    firma) quedó sustituida por la de 0941; aquí no se toca.
-- 3. Consumir: cerrar, suspender o cancelar consumen TODOS los tokens vivos de la cirugía
--    (app.consumir_tokens_cierre, 0941): no cambia.
-- 4. app.token_cierre_para_pruebas (0941) se elimina: las pruebas emiten con app.token_cierre_nuevo,
--    la misma pieza que usa la app (sin grant a nadie: solo el superusuario de las pruebas).
-- 5. El paquete de urgencia queda en public.impresos_quirofano (tipo `paquete_urgencia`, día de su
--    guardia, lo que llevó impreso), como las hojas de Q3A; y solo trae token mientras la cirugía
--    sigue abierta (app.cirugia_abierta, 0941).
--
-- Varias unidades: igual que antes; servicio y unidad de la sesión en la primera línea de cada
-- función de la sesión; la pieza interna recibe los de la cirugía ya tomada dentro de ellos.

-- ── 1. La pieza interna: token nuevo con caducidad ──────────────────────────────────────────────
-- 0952: caduca a las 00:00 de la unidad del día de la cirugía + 30 (programación viva o guardia de la
-- urgencia; sin ninguna de las dos, hoy de la unidad). Busca la cirugía dentro del servicio y la
-- unidad que recibe (los del llamador, que ya la tomó con la sesión).
create or replace function app.token_cierre_nuevo(p_cirugia uuid, p_servicio uuid, p_unidad uuid) returns text
language plpgsql security definer
-- extensions va antes de public: en Supabase pgcrypto vive ahí; en local, en public.
set search_path = pg_catalog, extensions, public, pg_temp as $$
declare
  c public.cirugias;
  v_dia date;
  v_token text := translate(encode(gen_random_bytes(32), 'base64'), E'+/=\n', '-_');
begin
  select * into c from public.cirugias x
   where x.id = p_cirugia and x.servicio_id = p_servicio and x.unidad_id = p_unidad;
  if c.id is null then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  v_dia := coalesce((app.programacion_viva_de(c)).fecha,
                    (select u.guardia from public.cirugia_urgencias u
                      where u.cirugia_id = c.id and u.servicio_id = c.servicio_id),
                    app.hoy_de_la_unidad(c.unidad_id));
  insert into privado.tokens_recurso (tipo, recurso_id, token_hash, expira_en, servicio_id, unidad_id)
  values ('cierre_cirugia', c.id, pg_catalog.sha256(convert_to(v_token, 'UTF8')),
          app.instante_en_unidad(c.unidad_id, v_dia + 30, 0), c.servicio_id, c.unidad_id);
  return v_token;
end $$;
revoke all on function app.token_cierre_nuevo(uuid, uuid, uuid) from public, anon, authenticated, service_role;

-- La función «solo para pruebas» ya no hace falta: las pruebas usan la pieza de arriba.
drop function app.token_cierre_para_pruebas(uuid);

-- ── 2. Hojas quirúrgicas (0931) con la pieza común ──────────────────────────────────────────────
create or replace function app.fn_emitir_hojas_quirurgicas(p_fecha date, p_programaciones uuid[] default null,
                                                           p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, extensions, public, pg_temp as $$
declare
  v_servicio uuid := app.quirofano_exigir_servicio();
  v_unidad uuid := app.unidad_quirofano();
  v_quien uuid := app.personal_actual();
  v_propio uuid := app.servicio_hospital_propio();
  v_contenido jsonb;
  v_pub jsonb;
  v_cambios jsonb := '[]';
  e jsonb;
  v_token text;
  v_impreso uuid;
  v_hojas jsonb := '[]';
begin
  if not coalesce(app.es_jefe(), false) then
    raise exception 'Solo el jefe del servicio y su suplente imprimen las hojas quirúrgicas' using errcode = '42501';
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
    -- 0952: la pieza común (caduca a las 00:00 del día + 30, como antes).
    v_token := app.token_cierre_nuevo((e ->> 'cirugia_id')::uuid, v_servicio, v_unidad);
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
      'token', v_token,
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

-- ── 3. Paquete de urgencia (0950) en los impresos de Quirófano ─────────────────────────────────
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
  -- 0952: token solo mientras siga abierta (la misma regla que el cierre).
  if app.cirugia_abierta(c) then
    v_token := app.token_cierre_nuevo(c.id, v_servicio, v_unidad);
  end if;
  v_json := app.urgencia_json(u);
  v_hojas := case when c.sangre_paquetes is not null then 3 else 2 end;
  -- 0952: la impresión queda en impresos_quirofano (día de su guardia, lo que llevó impreso).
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
