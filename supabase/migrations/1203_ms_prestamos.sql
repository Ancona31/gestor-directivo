-- 1203 · «Mi servicio» por bloques (S0): préstamos y la sala propia en la mesa
-- (miservicio-decisiones.md §7–§9; miservicio-plan.md §3.3).
--
--  · app.fn_ms_prestar(sala, fecha, turno, completo, clave): el dueño (jefe o suplente) presta el ÚLTIMO
--    espacio base libre de su sala propia (reserva tiempo_sala_min en la cadena y debe caber) o el turno
--    completo vacío. No durante la junta abierta (en_sesion/congelada: lo prestado es del moderador
--    mientras sesiona). Avisa a los moderadores en la app. → {prestamo_id, version, espacio, turno_completo}
--  · app.fn_ms_recuperar(préstamo, versión): mientras nadie lo haya tomado y no haya junta abierta.
--  · La mesa: mesa_apartar_interno y mesa_mover_interno (1152) se redefinen con la misma firma y el mismo
--    cuerpo, más: el permiso por espacio (app.mesa_no_permitido con espacio: el prestado libre lo aparta
--    CUALQUIER servicio que opera, ignorando los chips; lo ofrecido, según la fase), tomar el préstamo
--    (la programación ocupa EXACTAMENTE ese espacio; la cadena ya no cuenta la reserva), y colocada_*
--    al mover. Soltarlo (liberar, suspender, cancelar o irse de ese lugar) lo hace el disparador de 1200:
--    el préstamo vuelve a «libre en la mesa» (no regresa solo al dueño).
--  · app.mesa_tomar (misma firma): lo del dueño en su sala propia es de solo lectura en la mesa («se
--    cambia en Mi servicio»).
--
-- Varias unidades: la sesión en la primera línea (app.ms_contexto / app.mesa_contexto); todo id se busca
-- dentro de la unidad y, en lo del dueño, de su servicio (uno de la vecina = no existe).

-- ── 1. La fase que impide prestar o recuperar ───────────────────────────────────────────────────
create or replace function app.ms_exigir_sin_junta(p_unidad uuid, p_fecha date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_regla jsonb := app.colegiada_regla_carga(p_unidad, p_fecha, true);
begin
  if v_regla ->> 'fase' in ('en_sesion', 'congelada') then
    raise exception 'Junta abierta: lo prestado es del moderador mientras sesiona; préstalo o recupéralo después'
      using errcode = 'P0001', hint = 'junta';
  end if;
  return v_regla;
end $$;
revoke all on function app.ms_exigir_sin_junta(uuid, date) from public, anon, authenticated, service_role;

-- Aviso a los moderadores (solo a ellos, dentro de la app; supuesto 16).
create or replace function app.ms_avisar_prestamo(p_unidad uuid, k public.mesa_prestamos) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_anfitrion uuid := app.anfitrion_de(p_unidad);
  v_texto text := coalesce((select h.abreviatura from public.servicios_hospital h
                             where h.id = k.servicio_hospital_id and h.unidad_id = p_unidad), 'Un servicio')
                  || ' prestó ' || case when k.turno_completo then 'el turno completo' else 'un espacio' end
                  || ': ' || app.mesa_lugar_texto(p_unidad, k.sala_id, k.fecha, k.turno);
begin
  insert into public.notificaciones (unidad_id, servicio_id, destinatario_id, tipo, severidad, titulo, cuerpo,
                                     recurso_tipo, recurso_id, clave_dedupe)
  select p_unidad, m.personal_servicio_id, m.personal_id, 'mesa_prestamo', 'info', left(v_texto, 200),
         'Está libre en la mesa de la colegiada; el primero que lo aparte se lo queda.', 'mesa_prestamo', k.id,
         'mesa_prestamo:' || k.id || ':' || m.personal_id
    from public.moderadores_colegiada m
   where m.unidad_id = p_unidad and m.servicio_id = v_anfitrion and m.anulado_en is null
  on conflict (servicio_id, clave_dedupe) do nothing;
end $$;
revoke all on function app.ms_avisar_prestamo(uuid, public.mesa_prestamos) from public, anon, authenticated, service_role;

create or replace function app.ms_prestamo_respuesta(k public.mesa_prestamos, p_repetido boolean) returns jsonb
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('prestamo_id', k.id, 'version', k.version, 'sala_id', k.sala_id, 'fecha', k.fecha,
                            'turno', k.turno, 'espacio', k.espacio, 'turno_completo', k.turno_completo,
                            'tomado', k.tomado_en is not null, 'recuperado', k.recuperado_en is not null,
                            'repetido', coalesce(p_repetido, false))
$$;
revoke all on function app.ms_prestamo_respuesta(public.mesa_prestamos, boolean) from public, anon, authenticated, service_role;

-- ── 2. Prestar ──────────────────────────────────────────────────────────────────────────────────
create or replace function app.fn_ms_prestar(p_sala uuid, p_fecha date, p_turno public.turno_quirurgico,
                                             p_completo boolean default false, p_clave uuid default null)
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
    -- El último espacio base libre (N, o N-1…).
    select max(e) into v_esp from generate_series(1, (h0 ->> 'n')::integer) e
     where not ((h0 -> 'ocupados') @> to_jsonb(e));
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
  perform app.mesa_registrar(v_unidad, (v_regla ->> 'ciclo_id')::uuid, 'prestado', null, null, (c ->> 'sh')::uuid, null,
                             app.mesa_lugar_texto(v_unidad, p_sala, p_fecha, p_turno)
                             || case when k.turno_completo then ' · turno completo' else ' · espacio ' || k.espacio end,
                             v_quien, p_fecha);
  perform app.ms_avisar_prestamo(v_unidad, k);
  return app.ms_prestamo_respuesta(k, false);
end $$;

-- ── 3. Recuperar ────────────────────────────────────────────────────────────────────────────────
create or replace function app.fn_ms_recuperar(p_prestamo uuid, p_version integer default null) returns jsonb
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
  perform app.mesa_registrar(v_unidad, (v_regla ->> 'ciclo_id')::uuid, 'recuperado', null, null, k.servicio_hospital_id,
                             null, app.mesa_lugar_texto(v_unidad, k.sala_id, k.fecha, k.turno), v_quien, k.fecha);
  return app.ms_prestamo_respuesta(k, false);
end $$;

-- Toma (en la misma transacción) el préstamo libre de un espacio para quien aparta o mueve ahí: deja
-- de contar como reserva en la cadena. → el préstamo tomado (o vacío si no hay).
create or replace function app.ms_tomar_prestamo(p_unidad uuid, p_sala uuid, p_fecha date, p_turno public.turno_quirurgico,
                                                 p_espacio integer, p_programacion uuid default null)
returns public.mesa_prestamos
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  k public.mesa_prestamos;
begin
  k := app.ms_prestamo_en(p_unidad, p_sala, p_fecha, p_turno, p_espacio);
  if k.id is null then
    return k;
  end if;
  if k.tomado_en is not null then
    if k.tomado_programacion_id is not distinct from p_programacion and p_programacion is not null then
      return k;
    end if;
    raise exception 'Ese espacio se acaba de ocupar' using errcode = 'P0001', hint = 'ocupado';
  end if;
  update public.mesa_prestamos set tomado_en = now()
   where id = k.id and unidad_id = p_unidad and tomado_en is null
  returning * into k;
  if k.id is null then
    raise exception 'Ese espacio se acaba de ocupar' using errcode = 'P0001', hint = 'ocupado';
  end if;
  return k;
end $$;
revoke all on function app.ms_tomar_prestamo(uuid, uuid, date, public.turno_quirurgico, integer, uuid)
  from public, anon, authenticated, service_role;

-- ── 4. La mesa: lo del dueño en su sala propia, solo lectura ────────────────────────────────────
create or replace function app.mesa_tomar(c jsonb, p_programacion uuid, p_version integer)
returns public.programaciones_quirofano
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.programaciones_quirofano;
begin
  select * into p from public.programaciones_quirofano x
   where x.id = p_programacion and x.unidad_id = (c ->> 'unidad')::uuid
     for update;
  if p.id is null then
    raise exception 'Cirugía no encontrada en la mesa' using errcode = 'P0002';
  end if;
  if not coalesce((c ->> 'moderador')::boolean, false)
     and not app.mesa_es_suyo(c, p.servicio_hospital_id, case when p.cirugia_id is not null then p.servicio_id end) then
    raise exception 'Solo tocas las cirugías de tu servicio' using errcode = '42501';
  end if;
  if p_version is not null and p.version <> p_version then
    raise exception 'La cirugía cambió mientras la movías; vuelve a cargar' using errcode = '40001', hint = 'conflicto_version';
  end if;
  if p.liberada_en is not null then
    raise exception 'Esa cirugía ya no está en la mesa' using errcode = 'P0001', hint = 'liberada';
  end if;
  if p.cirugia_id is not null and not exists (select from public.cirugias x where x.id = p.cirugia_id and x.estado = 'programada') then
    raise exception 'Esa cirugía ya no se mueve' using errcode = 'P0001', hint = 'estado';
  end if;
  -- 1203: en su sala propia, lo del dueño se cambia en «Mi servicio» (en la mesa es de lectura).
  if app.sala_propia_de(p.unidad_id, p.sala_id) is not distinct from p.servicio_hospital_id then
    raise exception 'Sala propia: esa cirugía se cambia en Mi servicio' using errcode = 'P0001', hint = 'sala_propia';
  end if;
  return p;
end $$;
revoke all on function app.mesa_tomar(jsonb, uuid, integer) from public, anon, authenticated, service_role;

-- ── 5. Apartar (1152, con préstamos y ofrecidos) ────────────────────────────────────────────────
create or replace function app.mesa_apartar_interno(c jsonb, p_ref_tipo text, p_ref_id uuid, p_sala uuid, p_fecha date,
                                                    p_turno public.turno_quirurgico, p_espacio integer,
                                                    p_completo boolean, p_duracion_min integer, p_forzar boolean,
                                                    p_clave uuid) returns jsonb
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
end $$;
revoke all on function app.mesa_apartar_interno(jsonb, text, uuid, uuid, date, public.turno_quirurgico, integer, boolean,
                                                integer, boolean, uuid)
  from public, anon, authenticated, service_role;

-- ── 6. Mover (1152, con préstamos, ofrecidos y colocada) ────────────────────────────────────────
create or replace function app.mesa_mover_interno(c jsonb, p public.programaciones_quirofano, p_sala uuid, p_fecha date,
                                                  p_turno public.turno_quirurgico, p_espacio integer, p_completo boolean,
                                                  p_forzar boolean, p_reglas boolean) returns jsonb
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
end $$;
revoke all on function app.mesa_mover_interno(jsonb, public.programaciones_quirofano, uuid, date, public.turno_quirurgico,
                                              integer, boolean, boolean, boolean)
  from public, anon, authenticated, service_role;

-- ── 7. Permisos ─────────────────────────────────────────────────────────────────────────────────
do $$
declare
  f text;
begin
  foreach f in array array['app.fn_ms_prestar(uuid, date, public.turno_quirurgico, boolean, uuid)',
                           'app.fn_ms_recuperar(uuid, integer)'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
