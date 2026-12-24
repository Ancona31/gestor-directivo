-- 1306 · Prestar cualquiera de los espacios del turno (Ángel, 24-dic: «se deben de poder prestar los 2 por igual»).
--
--   · app.fn_ms_prestar recibe el espacio: se presta exactamente el que se tocó, en cualquier orden. Sin él
--     (una app abierta con la versión de antes), el último libre, como hasta hoy. Una sola firma.
--   · Prestar o recuperar recorre lo que ya está en el turno, como al programar o mover: la reserva de un
--     espacio de en medio (o del primero) nunca queda encima de una cirugía.
--   · En la mesa, quien toma un espacio prestado no se queda con el turno completo: eso solo si el dueño lo
--     prestó completo o si la sala se ofrece. Antes no podía pasar: con el turno vacío solo se prestaba el último.
--   · app.mesa_mes: los mismos números que la semana (Ángel, 24-dic: «Igual que la semana»). Misma firma y llaves.
-- Cuerpos vigentes (1203) con esos cambios; mismos permisos.
--
-- Varias unidades: la unidad y el servicio salen de la sesión (app.ms_contexto, app.mesa_contexto).

-- ── 1. Prestar ──────────────────────────────────────────────────────────────────────────────────
drop function app.fn_ms_prestar(uuid, date, public.turno_quirurgico, boolean, uuid);
create function app.fn_ms_prestar(p_sala uuid, p_fecha date, p_turno public.turno_quirurgico,
                                  p_completo boolean default false, p_clave uuid default null,
                                  p_espacio integer default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.ms_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_quien uuid := (c ->> 'personal_id')::uuid;
  v_regla jsonb;
  h0 jsonb;
  h jsonb;
  v_esp integer;
  k public.mesa_prestamos;
begin
  perform app.ms_exigir_programar(c);
  if p_clave is not null then
    select * into k from public.mesa_prestamos x
     where x.unidad_id = v_unidad and x.clave_idempotencia = p_clave and x.servicio_id = (c ->> 'servicio')::uuid;
    if k.id is not null then
      return app.ms_prestamo_respuesta(k, true);
    end if;
  end if;
  perform app.ms_validar_destino(c, p_sala, p_fecha, p_turno);
  v_regla := app.ms_exigir_sin_junta(v_unidad, p_fecha);
  perform app.mesa_bloquear_turno(p_sala, p_fecha);
  h0 := app.mesa_horas(v_unidad, p_sala, p_fecha, p_turno, null);
  if coalesce(p_completo, false) then
    if jsonb_array_length(h0 -> 'filas') > 0 then
      raise exception 'El turno completo solo se presta con el turno vacío' using errcode = 'P0001', hint = 'no_vacio';
    end if;
    v_esp := 1;
  else
    if (h0 ->> 'completo')::boolean then
      raise exception 'Ese turno ya está completo' using errcode = 'P0001', hint = 'ocupado';
    end if;
    if p_espacio is not null and p_espacio not between 1 and (h0 ->> 'n')::integer then
      raise exception 'Solo se prestan los espacios del turno' using errcode = '22023', hint = 'espacio';
    end if;
    if (h0 -> 'ocupados') @> to_jsonb(p_espacio) then
      raise exception 'Ese espacio se acaba de ocupar' using errcode = 'P0001', hint = 'ocupado';
    end if;
    -- El que se tocó; sin decir cuál, el último base libre (N, o N-1…).
    v_esp := coalesce(p_espacio, (select max(e) from generate_series(1, (h0 ->> 'n')::integer) e
                                   where not ((h0 -> 'ocupados') @> to_jsonb(e))));
    if v_esp is null then
      raise exception 'No queda un espacio libre para prestar en ese turno' using errcode = 'P0001', hint = 'ocupado';
    end if;
    h := app.mesa_horas(v_unidad, p_sala, p_fecha, p_turno,
                        jsonb_build_object('espacio', v_esp, 'duracion_min', app.ms_tiempo_sala(v_unidad)));
    if (h ->> 'fin_cadena')::integer > (h ->> 'f')::integer then
      raise exception 'No cabe: terminaría a las % y el turno se aprovecha hasta las %',
        app.mesa_hhmm((h ->> 'fin_cadena')::integer - 1), app.mesa_hhmm((h ->> 'f')::integer)
        using errcode = 'P0001', hint = 'no_cabe';
    end if;
  end if;
  begin
    insert into public.mesa_prestamos (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, espacio,
                                       turno_completo, prestado_por, clave_idempotencia)
    values (v_unidad, (c ->> 'servicio')::uuid, (c ->> 'sh')::uuid, p_sala, p_fecha, p_turno, v_esp,
            coalesce(p_completo, false), v_quien, p_clave)
    returning * into k;
  exception when unique_violation then
    raise exception 'Ese espacio se acaba de ocupar' using errcode = 'P0001', hint = 'ocupado';
  end;
  -- Lo que ya estaba en el turno se recorre a la cadena con (o sin) la reserva.
  perform app.mesa_diferir();
  perform app.mesa_recalcular(v_unidad, k.sala_id, k.fecha, k.turno, v_quien);
  perform app.mesa_terminar();
  perform app.mesa_registrar(v_unidad, (v_regla ->> 'ciclo_id')::uuid, 'prestado', null, null, (c ->> 'sh')::uuid, null,
                             app.mesa_lugar_texto(v_unidad, p_sala, p_fecha, p_turno)
                             || case when k.turno_completo then ' · turno completo' else ' · espacio ' || k.espacio end,
                             v_quien, p_fecha);
  perform app.ms_avisar_prestamo(v_unidad, k);
  return app.ms_prestamo_respuesta(k, false);
end
$$;
revoke all on function app.fn_ms_prestar(uuid, date, public.turno_quirurgico, boolean, uuid, integer) from public, anon, authenticated, service_role;
grant execute on function app.fn_ms_prestar(uuid, date, public.turno_quirurgico, boolean, uuid, integer) to authenticated;

-- ── 2. Recuperar ────────────────────────────────────────────────────────────────────────────────
create or replace function app.fn_ms_recuperar(p_prestamo uuid, p_version integer DEFAULT NULL::integer)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.ms_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_quien uuid := (c ->> 'personal_id')::uuid;
  v_regla jsonb;
  k public.mesa_prestamos;
begin
  perform app.ms_exigir_programar(c);
  select * into k from public.mesa_prestamos x
   where x.id = p_prestamo and x.unidad_id = v_unidad and x.servicio_id = (c ->> 'servicio')::uuid
     and x.servicio_hospital_id = (c ->> 'sh')::uuid
     for update;
  if k.id is null then
    raise exception 'Préstamo no encontrado' using errcode = 'P0002';
  end if;
  if k.recuperado_en is not null then
    raise exception 'Ese préstamo ya se recuperó' using errcode = 'P0001', hint = 'recuperado';
  end if;
  if p_version is not null and k.version <> p_version then
    raise exception 'El préstamo cambió; vuelve a cargar' using errcode = '40001', hint = 'conflicto_version';
  end if;
  if k.fecha < app.hoy_de_la_unidad(v_unidad) then
    raise exception 'Esa fecha ya pasó' using errcode = 'P0001', hint = 'pasado';
  end if;
  v_regla := app.ms_exigir_sin_junta(v_unidad, k.fecha);
  perform app.mesa_bloquear_turno(k.sala_id, k.fecha);
  select * into k from public.mesa_prestamos x where x.id = k.id for update;
  if k.tomado_en is not null then
    raise exception 'Ya lo apartó otro servicio: no se recupera' using errcode = 'P0001', hint = 'tomado';
  end if;
  update public.mesa_prestamos set recuperado_en = now(), recuperado_por = v_quien
   where id = k.id and unidad_id = v_unidad returning * into k;
  -- Lo que ya estaba en el turno se recorre a la cadena con (o sin) la reserva.
  perform app.mesa_diferir();
  perform app.mesa_recalcular(v_unidad, k.sala_id, k.fecha, k.turno, v_quien);
  perform app.mesa_terminar();
  perform app.mesa_registrar(v_unidad, (v_regla ->> 'ciclo_id')::uuid, 'recuperado', null, null, k.servicio_hospital_id,
                             null, app.mesa_lugar_texto(v_unidad, k.sala_id, k.fecha, k.turno), v_quien, k.fecha);
  return app.ms_prestamo_respuesta(k, false);
end
$$;

-- ── 3. El turno completo de una sala propia, en la mesa ──────────────────────────────────────────
-- p_abierto: app.mesa_turno_abierto. El motivo (el mismo de app.mesa_no_permitido), o nulo si se puede.
create function app.mesa_no_completo(p_abierto jsonb) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case
    when p_abierto ->> 'propia' is not null
         and not coalesce((p_abierto ->> 'ofrecido_abierto')::boolean, false)
         and not exists (select from jsonb_array_elements(coalesce(p_abierto -> 'prestados', '[]'::jsonb)) x
                          where (x ->> 'completo')::boolean) then
      'Esa sala no la usa ese servicio'
  end
$$;
revoke all on function app.mesa_no_completo(jsonb) from public, anon, authenticated, service_role;

create or replace function app.mesa_apartar_interno(c jsonb, p_ref_tipo text, p_ref_id uuid, p_sala uuid, p_fecha date, p_turno public.turno_quirurgico, p_espacio integer, p_completo boolean, p_duracion_min integer, p_forzar boolean, p_clave uuid)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_quien uuid := (c ->> 'personal_id')::uuid;
  v_mod boolean := coalesce((c ->> 'moderador')::boolean, false);
  r jsonb;
  pr jsonb;
  ab jsonb;
  lu jsonb;
  dst jsonb;
  v_no text;
  v_dur integer;
  v_sh uuid;
  v_esp integer := case when coalesce(p_completo, false) then 1 else p_espacio end;
  k public.mesa_prestamos;
  p public.programaciones_quirofano;
  v_avisos jsonb := '[]'::jsonb;
begin
  if not v_mod and c ->> 'rol' <> 'jefe' then
    raise exception 'Ves la mesa; no apartas lugares' using errcode = '42501';
  end if;
  if p_clave is not null then
    select * into p from public.programaciones_quirofano x where x.unidad_id = v_unidad and x.clave_idempotencia = p_clave;
    if p.id is not null then
      return app.mesa_respuesta(p, '[]'::jsonb) || jsonb_build_object('repetido', true);
    end if;
  end if;
  if p_sala is null or p_fecha is null or p_turno is null then
    raise exception 'Elige el lugar' using errcode = '22023', hint = 'lugar';
  end if;
  r := app.mesa_ref_normal(v_unidad, p_ref_tipo, p_ref_id);
  pr := app.mesa_protocolo(v_unidad, r ->> 'tipo', (r ->> 'id')::uuid);
  if not coalesce((pr ->> 'existe')::boolean, false) then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  v_sh := (pr ->> 'servicio_hospital_id')::uuid;
  if v_sh is null then
    raise exception 'Ese servicio no está en el quirófano del hospital' using errcode = 'P0001';
  end if;
  -- Quién: el jefe, lo de su servicio; el moderador, cualquiera (de otro servicio de Argus, solo lo
  -- que su jefe subió a la colegiada).
  if v_mod then
    if r ->> 'tipo' <> 'pendiente' and v_sh::text is distinct from c ->> 'sh'
       and not exists (select from public.mesa_cirugia_datos d
                        where d.unidad_id = v_unidad and d.ref_tipo = r ->> 'tipo' and d.ref_id = (r ->> 'id')::uuid
                          and d.subida_en is not null) then
      raise exception 'Cirugía no encontrada' using errcode = 'P0002';
    end if;
  elsif not app.mesa_es_suyo(c, v_sh, case when r ->> 'tipo' <> 'pendiente' then (pr ->> 'servicio_id')::uuid end) then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  if pr ->> 'estado' <> 'pendiente' then
    raise exception 'Esa cirugía ya tiene lugar' using errcode = 'P0001', hint = 'estado';
  end if;
  if r ->> 'tipo' = 'pendiente' and exists (select from public.colegiada_pendientes x
                                             where x.id = (r ->> 'id')::uuid and x.unidad_id = v_unidad
                                               and x.solicitud_id is not null) then
    raise exception 'Esa cirugía ya tiene una solicitud por resolver' using errcode = 'P0001', hint = 'solicitada';
  end if;
  ab := app.mesa_turno_abierto(v_unidad, p_sala, p_fecha, p_turno);
  if not exists (select from public.salas s where s.id = p_sala and s.unidad_id = v_unidad and s.quitada_en is null) then
    raise exception 'Sala no encontrada' using errcode = 'P0002';
  end if;
  lu := app.mesa_lugar(c, p_fecha, ab, v_sh);
  perform app.mesa_bloquear_turno(p_sala, p_fecha);
  -- 1203: el permiso es por espacio (prestado libre: cualquiera; ofrecido: según la fase).
  v_no := app.mesa_no_permitido(ab, v_sh, v_esp, v_mod);
  if v_no is null and coalesce(p_completo, false) then
    v_no := app.mesa_no_completo(ab);
  end if;
  if v_no is not null then
    raise exception '%', v_no using errcode = 'P0001', hint = 'tramo';
  end if;
  if not coalesce((pr ->> 'completo')::boolean, false) then
    raise exception 'Falta: %', (select string_agg(x, ', ') from jsonb_array_elements_text(pr -> 'falta') x)
      using errcode = 'P0001', hint = 'protocolo';
  end if;
  v_dur := coalesce(p_duracion_min, (pr ->> 'duracion_min')::integer,
                    app.mesa_duracion_sugerida(v_unidad, r ->> 'tipo', (r ->> 'id')::uuid));
  -- 1203: el préstamo de ese espacio deja de reservar (lo ocupa la que se aparta).
  if v_esp is not null then
    k := app.ms_tomar_prestamo(v_unidad, p_sala, p_fecha, p_turno, v_esp);
  end if;
  dst := app.mesa_revisar_destino(v_unidad, p_sala, p_fecha, p_turno, p_espacio, p_completo, v_dur, null,
                                  v_mod, p_forzar);
  perform app.mesa_diferir();
  p := app.mesa_crear_programacion(v_unidad, r ->> 'tipo', (r ->> 'id')::uuid, v_sh, p_sala, p_fecha, p_turno,
                                   (dst ->> 'espacio')::integer, coalesce(p_completo, false),
                                   app.instante_en_unidad(v_unidad, p_fecha, (dst ->> 'inicio_min')::integer),
                                   app.instante_en_unidad(v_unidad, p_fecha, (dst ->> 'fin_min')::integer),
                                   (lu ->> 'estado')::public.estado_programacion, lu ->> 'origen', lu ->> 'autorizacion',
                                   lu ->> 'aceptacion', (dst ->> 'forzada')::boolean, v_quien, p_clave,
                                   (lu ->> 'ciclo_id')::uuid);
  if k.id is not null then
    update public.mesa_prestamos set tomado_programacion_id = p.id where id = k.id and unidad_id = v_unidad;
  end if;
  -- La duración que se usó queda como la preferida.
  insert into public.mesa_cirugia_datos (unidad_id, servicio_id, ref_tipo, ref_id, servicio_hospital_id, duracion_min,
                                         actualizado_por)
  values (v_unidad, (pr ->> 'servicio_id')::uuid, r ->> 'tipo', (r ->> 'id')::uuid, v_sh, v_dur, v_quien)
  on conflict (unidad_id, ref_tipo, ref_id) do update set duracion_min = excluded.duracion_min
   where public.mesa_cirugia_datos.duracion_min is distinct from excluded.duracion_min;
  perform app.mesa_recalcular(v_unidad, p_sala, p_fecha, p_turno, v_quien);
  perform app.mesa_terminar();
  select * into p from public.programaciones_quirofano x where x.id = p.id;
  perform app.mesa_registrar(v_unidad, (lu ->> 'ciclo_id')::uuid,
                             case when coalesce(p_completo, false) then 'turno_completo'
                                  when lu ->> 'origen' = 'junta' then 'propuesto'
                                  when lu ->> 'origen' = 'extemporaneo' and v_mod then 'extemporaneo_moderador'
                                  else 'apartado' end,
                             p.id, null, v_sh, null, null, v_quien);
  if k.id is not null then
    perform app.mesa_registrar(v_unidad, (lu ->> 'ciclo_id')::uuid, 'prestado_tomado', p.id, null, v_sh,
                               k.servicio_hospital_id, null, v_quien);
  end if;
  if (dst ->> 'forzada')::boolean then
    perform app.mesa_registrar(v_unidad, (lu ->> 'ciclo_id')::uuid, 'forzado', p.id, null, v_sh, null,
                               'Terminaría a las ' || app.mesa_hhmm(app.mesa_minuto_de(v_unidad, p.fecha, p.fin) - 1), v_quien);
    v_avisos := v_avisos || jsonb_build_object('clave', 'forzada', 'texto',
                  'Terminaría a las ' || app.mesa_hhmm(app.mesa_minuto_de(v_unidad, p.fecha, p.fin) - 1)
                  || ': se pasa del fin aprovechable.');
  end if;
  if (lu ->> 'extemporaneo')::boolean then
    perform app.mesa_solicitar(c, p, 'apartar', (lu ->> 'ciclo_id')::uuid, '{}'::jsonb);
  end if;
  if pr ->> 'material' = 'sin_confirmar' then
    v_avisos := v_avisos || jsonb_build_object('clave', 'material_sin_confirmar', 'texto', 'El material aún no está confirmado.');
  end if;
  return app.mesa_respuesta(p, v_avisos) || jsonb_build_object('repetido', false);
end
$$;

create or replace function app.mesa_mover_interno(c jsonb, p public.programaciones_quirofano, p_sala uuid, p_fecha date, p_turno public.turno_quirurgico, p_espacio integer, p_completo boolean, p_forzar boolean, p_reglas boolean)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_quien uuid := (c ->> 'personal_id')::uuid;
  v_mod boolean := coalesce((c ->> 'moderador')::boolean, false);
  antes public.programaciones_quirofano := p;
  ab0 jsonb;
  ab1 jsonb;
  lu0 jsonb;
  lu1 jsonb;
  dst jsonb;
  v_no text;
  v_ext boolean := false;
  v_sol uuid;
  v_ciclo uuid;
  v_hoy date := app.hoy_de_la_unidad(v_unidad);
  v_avisos jsonb := '[]'::jsonb;
  v_lote uuid := gen_random_uuid();
  v_esp integer := case when coalesce(p_completo, false) then 1 else p_espacio end;
  k public.mesa_prestamos;
begin
  if p_sala is null or p_fecha is null or p_turno is null then
    raise exception 'Elige el lugar' using errcode = '22023', hint = 'lugar';
  end if;
  if not exists (select from public.salas s where s.id = p_sala and s.unidad_id = v_unidad and s.quitada_en is null) then
    raise exception 'Sala no encontrada' using errcode = 'P0002';
  end if;
  ab1 := app.mesa_turno_abierto(v_unidad, p_sala, p_fecha, p_turno);
  if p_reglas then
    if app.mesa_por_autorizar(p) is not null then
      raise exception 'Ya tiene un cambio por autorizar' using errcode = 'P0001', hint = 'por_autorizar';
    end if;
    if p.fecha < v_hoy then
      raise exception 'Esa cirugía ya pasó: no se mueve' using errcode = 'P0001', hint = 'pasado';
    end if;
    if p.fecha = v_hoy and p_fecha <> v_hoy then
      raise exception 'Hoy solo se cambia la sala o el turno' using errcode = 'P0001', hint = 'hoy';
    end if;
    ab0 := app.mesa_turno_abierto(v_unidad, p.sala_id, p.fecha, p.turno);
    lu0 := app.mesa_lugar(c, p.fecha, ab0, p.servicio_hospital_id);
    lu1 := app.mesa_lugar(c, p_fecha, ab1, p.servicio_hospital_id);
    v_ext := coalesce((lu0 ->> 'extemporaneo')::boolean, false) or coalesce((lu1 ->> 'extemporaneo')::boolean, false);
    v_ciclo := coalesce((lu1 ->> 'ciclo_id')::uuid, (lu0 ->> 'ciclo_id')::uuid);
  end if;
  perform app.mesa_bloquear_turno(p.sala_id, p.fecha, p_sala, p_fecha);
  -- 1203: el permiso es por espacio (prestado libre: cualquiera; ofrecido: según la fase).
  v_no := app.mesa_no_permitido(ab1, p.servicio_hospital_id, v_esp, v_mod);
  if v_no is null and coalesce(p_completo, false) then
    v_no := app.mesa_no_completo(ab1);
  end if;
  if v_no is not null and p_reglas then
    raise exception '%', v_no using errcode = 'P0001', hint = 'tramo';
  end if;
  perform app.mesa_diferir();
  -- Extemporáneo de un jefe: su lugar viejo queda bloqueado mientras el moderador decide.
  if v_ext then
    v_sol := app.mesa_solicitar(c, p, 'mover', v_ciclo, jsonb_build_object(
               'de', jsonb_build_object('sala_id', p.sala_id, 'fecha', p.fecha, 'turno', p.turno, 'espacio', p.espacio,
                                        'turno_completo', p.turno_completo, 'inicio', p.inicio, 'fin', p.fin),
               'a', jsonb_build_object('sala_id', p_sala, 'fecha', p_fecha, 'turno', p_turno, 'espacio', p_espacio,
                                       'turno_completo', coalesce(p_completo, false)),
               'autorizacion_antes', p.autorizacion, 'estado_antes', p.estado, 'origen_antes', p.origen));
    insert into public.mesa_bloqueos (unidad_id, servicio_id, sala_id, fecha, turno, espacio, turno_completo,
                                      duracion_min, programacion_id, solicitud_id)
    values (v_unidad, app.anfitrion_de(v_unidad), p.sala_id, p.fecha, p.turno, coalesce(p.espacio, 1), p.turno_completo,
            greatest(10, least(960, p.duracion_min)), p.id, v_sol);
  end if;
  -- 1203: el préstamo del destino deja de reservar (lo ocupa la que llega).
  if v_esp is not null then
    k := app.ms_tomar_prestamo(v_unidad, p_sala, p_fecha, p_turno, v_esp, p.id);
  end if;
  dst := app.mesa_revisar_destino(v_unidad, p_sala, p_fecha, p_turno, p_espacio, p_completo, p.duracion_min, p.id,
                                  v_mod or not p_reglas, p_forzar);
  update public.programaciones_quirofano
     set sala_id = p_sala, fecha = p_fecha, turno = p_turno, espacio = (dst ->> 'espacio')::integer,
         turno_completo = coalesce(p_completo, false), hora_fija = false,
         inicio = app.instante_en_unidad(v_unidad, p_fecha, (dst ->> 'inicio_min')::integer),
         fin = app.instante_en_unidad(v_unidad, p_fecha, (dst ->> 'fin_min')::integer),
         forzada = (dst ->> 'forzada')::boolean,
         estado = case when not v_ext and p_reglas then (lu1 ->> 'estado')::public.estado_programacion else estado end,
         autorizacion = case when v_ext then 'por_autorizar'
                             when p_reglas and lu1 ->> 'fase' = 'cerrada' and v_mod then 'autorizada'
                             else autorizacion end,
         origen = case when p_reglas and lu1 ->> 'origen' = 'junta' then 'junta' else origen end,
         aceptacion = case when p_reglas and lu1 ->> 'origen' = 'junta' then lu1 ->> 'aceptacion' else aceptacion end,
         ciclo_id = coalesce(ciclo_id, v_ciclo),
         colocada_en = case when (sala_id, fecha, turno, espacio) is distinct from (p_sala, p_fecha, p_turno, (dst ->> 'espacio')::smallint)
                            then now() else colocada_en end,
         colocada_por = case when (sala_id, fecha, turno, espacio) is distinct from (p_sala, p_fecha, p_turno, (dst ->> 'espacio')::smallint)
                             then v_quien else colocada_por end
   where id = p.id and unidad_id = v_unidad
  returning * into p;
  if k.id is not null and k.tomado_programacion_id is distinct from p.id then
    update public.mesa_prestamos set tomado_programacion_id = p.id where id = k.id and unidad_id = v_unidad;
  end if;
  perform app.mesa_recalcular(v_unidad, antes.sala_id, antes.fecha, antes.turno, v_quien, v_lote);
  if (antes.sala_id, antes.fecha, antes.turno) is distinct from (p_sala, p_fecha, p_turno) then
    perform app.mesa_recalcular(v_unidad, p_sala, p_fecha, p_turno, v_quien, v_lote);
  end if;
  perform app.mesa_terminar();
  select * into p from public.programaciones_quirofano x where x.id = p.id;
  insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues,
                                           tras_cierre_colegiada, lote, por)
  values (v_unidad, p.servicio_id, p.id, 'movida', app.programacion_foto(antes), app.programacion_foto(p),
          coalesce(lu1 ->> 'fase', '') = 'cerrada', v_lote, v_quien);
  v_avisos := v_avisos || app.quirofano_cambio_de_dia(p, antes.fecha);
  if p_reglas then
    perform app.mesa_registrar(v_unidad, v_ciclo,
                               case when v_mod and lu1 ->> 'fase' = 'cerrada' then 'extemporaneo_moderador' else 'movido' end,
                               p.id, null, p.servicio_hospital_id, null,
                               app.mesa_lugar_texto(v_unidad, antes.sala_id, antes.fecha, antes.turno) || ' → '
                               || app.mesa_lugar_texto(v_unidad, p_sala, p_fecha, p_turno), v_quien);
    if (dst ->> 'forzada')::boolean then
      perform app.mesa_registrar(v_unidad, v_ciclo, 'forzado', p.id, null, p.servicio_hospital_id, null,
                                 'Terminaría a las ' || app.mesa_hhmm(app.mesa_minuto_de(v_unidad, p.fecha, p.fin) - 1), v_quien);
    end if;
  end if;
  return app.mesa_respuesta(p, v_avisos) || jsonb_build_object('por_autorizar', v_ext);
end
$$;

-- ── 4. Los turnos del periodo: los vacíos iguales, una sola cuenta ──────────────────────────────────────────────────
-- app.mesa_turnos_de (1305), con la misma respuesta: la regla se calcula por turno con algo dentro y,
-- para los vacíos, una vez por sala, turno, jornada, asignación y fase (de nada más depende). El Mes de la mesa
-- mira todos los turnos del mes: así sigue igual de rápido. p_solo_reparto: sin los turnos de una sala propia donde
-- la mesa no tiene nada que contar (ni se ofrece, ni hay algo prestado o de otro servicio).
drop function app.mesa_turnos_de(uuid, date, date, uuid[]);
create function app.mesa_turnos_de(p_unidad uuid, p_desde date, p_hasta date, p_salas uuid[] default null,
                                   p_solo_reparto boolean default false)
returns table (sala_id uuid, fecha date, turno public.turno_quirurgico, abierto jsonb, horas jsonb)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_config jsonb := app.mesa_config_turnos(p_unidad, p_salas);
  v_salas jsonb;
  v_fases jsonb;
begin
  -- La dueña de cada sala, y la fase de cada día si alguna ofrece lo suyo a la colegiada.
  select coalesce(jsonb_object_agg(s.id, app.sala_propia_de(p_unidad, s.id)), '{}'::jsonb) into v_salas
    from public.salas s
   where s.unidad_id = p_unidad and s.quitada_en is null and (p_salas is null or s.id = any (p_salas));
  if exists (select from public.salas s where s.unidad_id = p_unidad and s.ofrece_libres and v_salas ->> s.id::text is not null) then
    select jsonb_object_agg(d::date::text, coalesce(app.colegiada_regla_carga(p_unidad, d::date, true) ->> 'fase', 'por_abrir')) into v_fases
      from generate_series(p_desde, p_hasta, interval '1 day') d;
  end if;
  return query
  with con_algo as materialized (
    select z.sala_id, z.fecha, z.turno, bool_or(z.reparto) as reparto from (
      select x.sala_id, x.fecha, x.turno, x.servicio_hospital_id::text is distinct from v_salas ->> x.sala_id::text as reparto
        from public.programaciones_quirofano x
       where x.unidad_id = p_unidad and x.fecha between p_desde and p_hasta and x.liberada_en is null and x.espacio is not null
      union all
      select x.sala_id, x.fecha, x.turno, false from public.mesa_bloqueos x
       where x.unidad_id = p_unidad and x.fecha between p_desde and p_hasta and x.liberado_en is null
      union all
      select x.sala_id, x.fecha, x.turno, true from public.mesa_prestamos x
       where x.unidad_id = p_unidad and x.fecha between p_desde and p_hasta and x.recuperado_en is null) z
     group by z.sala_id, z.fecha, z.turno
  ), tramos as materialized (
    select t.sala_id, t.fecha, t.turno, t.asignacion, t.orden, app.mesa_jornada(t.fecha)::text as jornada,
           case when s.ofrece_libres and v_salas ->> s.id::text is not null then v_fases ->> t.fecha::text end as fase,
           case when a.sala_id is not null then t.orden end as suyo
      from app.tramos_de_la_unidad(p_unidad, p_desde, p_hasta) with ordinality
             t (sala_id, fecha, turno, asignacion, servicio_hospital_id, ofrecido, excepcion_id, orden)
      join public.salas s on s.id = t.sala_id and s.unidad_id = p_unidad
      left join con_algo a on a.sala_id = t.sala_id and a.fecha = t.fecha and a.turno = t.turno
     where (p_salas is null or t.sala_id = any (p_salas))
       and (not p_solo_reparto or v_salas ->> s.id::text is null or s.ofrece_libres or a.reparto)
  ), modelos as materialized (
    -- `modelo`: el primer turno igual (él mismo, si tiene algo).
    select t.*, min(t.orden) over (partition by t.sala_id, t.turno, t.jornada, t.asignacion, t.fase, t.suyo) as modelo
      from tramos t
  ), cuentas as materialized (
    select t.orden,
           app.mesa_abierto_con(p_unidad, s, t.fecha, t.turno, t.asignacion, (v_salas ->> s.id::text)::uuid, t.fase) as abierto,
           app.mesa_horas_con(p_unidad, t.sala_id, t.fecha, t.turno, null,
                              v_config -> 'horarios' -> t.sala_id::text -> t.jornada -> t.turno::text,
                              (v_config ->> 'n')::integer, (v_config ->> 'umbral')::integer) as horas
      from modelos t
      join public.salas s on s.id = t.sala_id and s.unidad_id = p_unidad
     where t.orden = t.modelo
  )
  select t.sala_id, t.fecha, t.turno, c.abierto, c.horas
    from modelos t
    join cuentas c on c.orden = t.modelo
   order by t.orden;
end $$;
revoke all on function app.mesa_turnos_de(uuid, date, date, uuid[], boolean) from public, anon, authenticated, service_role;

-- ── 5. El Mes de la mesa: los mismos números que la semana ───────────────────────────────────────
-- Ángel, 24-dic: «Igual que la semana». Antes el Mes sumaba también los huecos de las salas propias que
-- nadie prestó ni ofreció, y lo del dueño en su sala.
-- Lo que la mesa puede repartir de un turno (espejo: `libresEnLaMesa`, src/lib/dominio/quirofano/mesa/contadores.ts).
-- p_abierto: app.mesa_turno_abierto; p_horas: app.mesa_horas. Lo prestado y libre no ocupa: se puede tomar.
create function app.mesa_libres(p_abierto jsonb, p_horas jsonb) returns integer
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare
  v_propia boolean := p_abierto ->> 'propia' is not null;
  v_ofrecido boolean := coalesce((p_abierto ->> 'ofrecido_abierto')::boolean, false);
  v_lleno boolean := (p_horas ->> 'lleno')::boolean;
  v_hay boolean := not v_lleno and (p_horas ->> 'quedan')::integer > 0;
  v_prestados integer[] := '{}';
  v_ocupados integer[] := '{}';
  v_extra integer := case when p_horas ->> 'extra_libre' is not null then 1 else 0 end;
begin
  if not coalesce((p_abierto ->> 'abierto')::boolean, false) then
    return 0;
  end if;
  if p_horas -> 'filas' = '[]'::jsonb then
    -- Vacío: todos los del turno, si la mesa los reparte.
    return case when v_hay and (not v_propia or v_ofrecido) then (p_horas ->> 'n')::integer else 0 end;
  end if;
  v_prestados := array(select (x ->> 'espacio')::integer from jsonb_array_elements(p_abierto -> 'prestados') x
                          where not (x ->> 'tomado')::boolean);
  v_ocupados := array(select (x ->> 'espacio')::integer from jsonb_array_elements(p_horas -> 'filas') x
                         where not exists (select from jsonb_array_elements(p_abierto -> 'prestados') y
                                            where y ->> 'id' = x ->> 'programacion_id'));
  if not v_propia then
    return case when v_hay then (select count(*) from generate_series(1, (p_horas ->> 'n')::integer) e
                                  where e <> all (v_ocupados)) + v_extra else 0 end;
  end if;
  if v_lleno then
    -- El turno completo prestado y libre es un solo lugar.
    return case when 1 = any (v_prestados) and 1 <> all (v_ocupados) then 1 else 0 end;
  end if;
  return (select count(*) from generate_series(1, (p_horas ->> 'n')::integer) e
           where e <> all (v_ocupados) and ((v_ofrecido and v_hay) or e = any (v_prestados)))
         + case when v_ofrecido then v_extra else 0 end;
end $$;
revoke all on function app.mesa_libres(jsonb, jsonb) from public, anon, authenticated, service_role;

-- `porServicio`: los espacios que ocupa cada servicio en lo que se reparte (`espaciosDeServicio`): lo del dueño
-- en su sala propia no cuenta; el turno lleno cuenta todos los suyos.
create or replace function app.mesa_mes(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s jsonb := app.mesa_sesion_json();
  v_unidad uuid := (s ->> 'unidad')::uuid;
  v_desde date := date_trunc('month', p_mes)::date;
  v_hasta date := (date_trunc('month', p_mes) + interval '1 month - 1 day')::date;
begin
  if p_mes is null then
    raise exception 'Elige el mes' using errcode = '22023';
  end if;
  return (
    with turnos as materialized (
      select t.sala_id, t.fecha, t.turno, t.abierto ->> 'propia' as propia, (t.horas ->> 'lleno')::boolean as lleno,
             (t.horas ->> 'n')::integer as n, app.mesa_libres(t.abierto, t.horas) as libres
        from app.mesa_turnos_de(v_unidad, v_desde, v_hasta, null, true) t
    ), libres as (
      select t.fecha, sum(t.libres)::integer as n from turnos t group by t.fecha
    ), ocupados as (
      select z.fecha, jsonb_object_agg(z.sh, z.n) as por
        from (select p.fecha, p.servicio_hospital_id::text as sh, sum(case when t.lleno then t.n else 1 end)::integer as n
                from public.programaciones_quirofano p
                join turnos t on t.sala_id = p.sala_id and t.fecha = p.fecha and t.turno = p.turno
               where p.unidad_id = v_unidad and p.fecha between v_desde and v_hasta
                 and p.liberada_en is null and p.espacio is not null
                 and p.servicio_hospital_id::text is distinct from t.propia
               group by p.fecha, p.servicio_hospital_id) z
       group by z.fecha
    )
    select jsonb_agg(jsonb_build_object('fecha', d.fecha, 'libres', coalesce(l.n, 0),
                                        'porServicio', coalesce(o.por, '{}'::jsonb)) order by d.fecha)
      from (select x::date as fecha from generate_series(v_desde, v_hasta, interval '1 day') x) d
      left join libres l on l.fecha = d.fecha
      left join ocupados o on o.fecha = d.fecha);
end $$;
