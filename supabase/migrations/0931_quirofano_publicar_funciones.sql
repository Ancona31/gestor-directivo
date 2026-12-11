-- 0931 · Quirófano, etapa 3 (Q3A): publicar el día, la hoja del día, las hojas quirúrgicas con su
-- QR de cierre y la lectura del estado de publicación (plan técnico §2.3 y §7.4; quirofano-dia.md
-- §1 y §2).
--
-- Escritura (authenticated):
--   app.fn_publicar_dia(p_fecha) → jsonb                       jefe o suplente
--   app.fn_emitir_hoja_del_dia(p_fecha, p_clave) → jsonb       todo el servicio (la ve y la imprime)
--   app.fn_emitir_hojas_quirurgicas(p_fecha, p_programaciones, p_clave) → jsonb   jefe o suplente
-- Lectura (authenticated, todo el servicio):
--   app.publicaciones_rango(p_desde, p_hasta) → jsonb          banda del día en «Mi servicio»
--   app.cirugia_de_token(p_hash bytea) → uuid                  el QR de la hoja (para el cierre, Q3B)
-- Internas (sin grant): app.hoja_del_dia_entrada, app.hoja_del_dia_contenido,
--   app.huella_hoja_quirurgica, app.cambios_tras_publicar, app.salas_del_dia, app.turnos_del_dia.
--
-- Varias unidades: cada función toma el servicio y la unidad de la sesión en su primera línea
-- (app.quirofano_exigir_servicio y app.unidad_quirofano) y filtra por ellos en cada búsqueda; ningún
-- parámetro trae servicio ni unidad. Una programación o un token de otro servicio no existe.

-- ── Piezas internas ───────────────────────────────────────────────────────────────────────────
-- Un renglón de la hoja: lo del tablero (0903) sin lo que cambia solo con los días (días de
-- estancia) ni lo de la pantalla (versión, último lote), más lo que lleva el papel. Las horas en UTC
-- (texto fijo: la huella no depende de la zona de la sesión) y en la hora local de la unidad.
create or replace function app.hoja_del_dia_entrada(p public.programaciones_quirofano, p_propio uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v jsonb := app.quirofano_cirugia_vista(p, p_propio);
  c public.cirugias;
  pa public.pacientes;
  v_zona text := app.zona_horaria_unidad(p.unidad_id);
begin
  select * into c from public.cirugias x where x.id = p.cirugia_id and x.servicio_id = p.servicio_id;
  select * into pa from public.pacientes x where x.id = c.paciente_id;
  return (v - array['version', 'ultimo_lote', 'dias_estancia', 'sala_propia'])
    || jsonb_build_object(
      'inicio', to_char(p.inicio at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      'fin', to_char(p.fin at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      'hora_inicio', to_char(p.inicio at time zone v_zona, 'HH24:MI'),
      'hora_fin', to_char(p.fin at time zone v_zona, 'HH24:MI'),
      'sala_orden', (select s.orden from public.salas s where s.id = p.sala_id and s.unidad_id = p.unidad_id),
      'sexo', pa.sexo,
      'alergias', to_jsonb(coalesce(pa.alergias, '{}'::text[])),
      'folio', c.folio,
      'folio_texto', case when c.folio is not null then
                       coalesce((select h.abreviatura from public.servicios_hospital h
                                  where h.id = p.servicio_hospital_id and h.unidad_id = p.unidad_id), 'QX')
                       || '-' || lpad(c.folio::text, 6, '0') end,
      'cirujano_matricula', (select m.matricula from public.medicos_base m
                              where m.personal_id = c.cirujano_id and m.servicio_id = p.servicio_id));
end $$;
revoke all on function app.hoja_del_dia_entrada(public.programaciones_quirofano, uuid)
  from public, anon, authenticated, service_role;

-- La hoja del día del servicio, ya resuelta: {fecha, cirugias: [...]} por sala y hora.
create or replace function app.hoja_del_dia_contenido(p_servicio uuid, p_unidad uuid, p_fecha date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_propio uuid := app.servicio_hospital_propio();
begin
  return jsonb_build_object('fecha', p_fecha, 'cirugias', (
    select coalesce(jsonb_agg(app.hoja_del_dia_entrada(p, v_propio) order by s.orden, s.nombre, p.inicio, p.id), '[]')
      from public.programaciones_quirofano p
      join public.salas s on s.id = p.sala_id and s.unidad_id = p.unidad_id
     where p.servicio_id = p_servicio and p.unidad_id = p_unidad and p.fecha = p_fecha
       and p.liberada_en is null and p.cirugia_id is not null));
end $$;
revoke all on function app.hoja_del_dia_contenido(uuid, uuid, date) from public, anon, authenticated, service_role;

-- Lo que lleva la hoja quirúrgica de una cirugía: si cambia, su hoja impresa ya no coincide. El
-- material no cuenta (su estado cambia solo al confirmarse y la hoja lo dice al imprimir).
create or replace function app.huella_hoja_quirurgica(e jsonb) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select md5(jsonb_build_array(e -> 'sala_id', e -> 'inicio', e -> 'fin', e -> 'paciente', e -> 'nss',
                               e -> 'agregado', e -> 'diagnostico', e -> 'diagnostico_cie10',
                               e -> 'procedimiento', e -> 'procedimiento_cie9', e -> 'cirujano_id',
                               e -> 'sangre', e -> 'notas')::text)
$$;
revoke all on function app.huella_hoja_quirurgica(jsonb) from public, anon, authenticated, service_role;

-- Lo que cambió desde que se publicó (por cirugía): movida (sala u hora), datos, nueva o quitada;
-- y si su hoja ya se reimprimió como está ahora (después de publicar).
create or replace function app.cambios_tras_publicar(p_publicado jsonb, p_actual jsonb, p_servicio uuid,
                                                     p_desde timestamptz) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(x.cambio order by x.orden_sala, x.inicio, x.k), '[]')
    from (
      select coalesce(a.k, b.k) as k,
             coalesce((a.e ->> 'sala_orden')::integer, (b.e ->> 'sala_orden')::integer, 0) as orden_sala,
             coalesce(a.e ->> 'inicio', b.e ->> 'inicio') as inicio,
             jsonb_build_object(
               'cirugia_id', coalesce(a.k, b.k),
               'programacion_id', coalesce(a.e ->> 'id', b.e ->> 'id'),
               'paciente', coalesce(a.e ->> 'paciente', b.e ->> 'paciente'),
               'tipo', case when b.e is null then 'nueva'
                            when a.e is null then 'quitada'
                            when (a.e -> 'sala_id', a.e -> 'inicio', a.e -> 'fin')
                                 is distinct from (b.e -> 'sala_id', b.e -> 'inicio', b.e -> 'fin') then 'movida'
                            else 'datos' end,
               'antes', case when b.e is not null then jsonb_build_object(
                          'sala', b.e -> 'sala', 'hora_inicio', b.e -> 'hora_inicio', 'hora_fin', b.e -> 'hora_fin') end,
               'ahora', case when a.e is not null then jsonb_build_object(
                          'sala', a.e -> 'sala', 'hora_inicio', a.e -> 'hora_inicio', 'hora_fin', a.e -> 'hora_fin') end,
               'reimpresa', a.e is not null and exists (
                  select from public.impresos_quirofano i
                   where i.servicio_id = p_servicio and i.tipo = 'hoja_quirurgica'
                     and i.cirugia_id = a.k::uuid and i.emitido_en >= p_desde
                     and app.huella_hoja_quirurgica(i.contenido) = app.huella_hoja_quirurgica(a.e))) as cambio
        from (select e ->> 'cirugia_id' as k, e from jsonb_array_elements(p_actual -> 'cirugias') e) a
        full join (select e ->> 'cirugia_id' as k, e from jsonb_array_elements(p_publicado -> 'cirugias') e) b
          on a.k = b.k
       where a.e is null or b.e is null
          or app.huella_hoja_quirurgica(a.e) <> app.huella_hoja_quirurgica(b.e)) x
$$;
revoke all on function app.cambios_tras_publicar(jsonb, jsonb, uuid, timestamptz)
  from public, anon, authenticated, service_role;

-- Las salas del servicio ese día (las fijas o con tramo suyo) y las colegiadas donde tiene cirugías.
create or replace function app.salas_del_dia(p_unidad uuid, p_fecha date, p_propio uuid, p_cirugias jsonb) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'nombre', s.nombre, 'orden', s.orden,
                                               'turnos', to_jsonb(s.turnos))
                            order by s.orden, s.nombre, s.id), '[]')
    from public.salas s
   where s.unidad_id = p_unidad
     and ((s.quitada_en is null and p_propio is not null
           and (s.fija_servicio_hospital_id = p_propio
                or exists (select from app.tramos_de_la_unidad(p_unidad, p_fecha, p_fecha, s.id) t
                            where t.asignacion = 'servicio' and t.servicio_hospital_id = p_propio)))
          or s.id in (select (e ->> 'sala_id')::uuid from jsonb_array_elements(p_cirugias) e))
$$;
revoke all on function app.salas_del_dia(uuid, date, uuid, jsonb) from public, anon, authenticated, service_role;

-- Los turnos de la unidad como en el tablero (HH:MI).
create or replace function app.turnos_del_dia(p_unidad uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'turno', t.turno,
           'inicio', lpad((t.ini / 60)::text, 2, '0') || ':' || lpad((t.ini % 60)::text, 2, '0'),
           'fin', lpad(((t.fin % 1440) / 60)::text, 2, '0') || ':' || lpad((t.fin % 60)::text, 2, '0'))
           order by t.turno), '[]')
    from app.quirofano_turnos_minutos(p_unidad) t
$$;
revoke all on function app.turnos_del_dia(uuid) from public, anon, authenticated, service_role;

-- La última versión publicada de un día del servicio, con el nombre de quien la publicó.
create or replace function app.publicacion_vigente(p_servicio uuid, p_fecha date) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('id', d.id, 'version', d.version, 'publicada_en', d.publicada_en,
                            'publicada_por', (select x.nombre_completo from public.personal x
                                               where x.id = d.publicada_por and x.servicio_id = d.servicio_id),
                            'contenido', d.contenido)
    from public.publicaciones_dia d
   where d.servicio_id = p_servicio and d.fecha = p_fecha
   order by d.version desc
   limit 1
$$;
revoke all on function app.publicacion_vigente(uuid, date) from public, anon, authenticated, service_role;

-- ── Publicar ──────────────────────────────────────────────────────────────────────────────────
-- Toma el candado EXCLUSIVO del día (las escrituras de esa fecha toman el compartido, 0930): lo
-- publicado es lo confirmado. Versión nueva solo si la hoja cambió desde la última; si no, devuelve
-- la misma con `nueva: false`. Un día pasado no se publica; uno vacío, solo si ya se había publicado
-- (para dejar constancia de que se quedó sin cirugías).
create or replace function app.fn_publicar_dia(p_fecha date) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.quirofano_exigir_servicio();
  v_unidad uuid := app.unidad_quirofano();
  v_quien uuid := app.personal_actual();
  v_hoy date;
  v_contenido jsonb;
  v_huella text;
  u public.publicaciones_dia;
  n public.publicaciones_dia;
begin
  if not coalesce(app.es_jefe(), false) then
    raise exception 'Solo el jefe del servicio y su suplente publican la programación' using errcode = '42501';
  end if;
  v_hoy := app.hoy_de_la_unidad(v_unidad);
  if p_fecha is null or p_fecha > v_hoy + 62 then
    raise exception 'Elige un día de los próximos dos meses' using errcode = '22023';
  end if;
  if p_fecha < v_hoy then
    raise exception 'Ese día ya pasó' using errcode = 'P0001', hint = 'pasado';
  end if;
  perform pg_advisory_xact_lock(app.candado_publicar(v_servicio, p_fecha));
  v_contenido := app.hoja_del_dia_contenido(v_servicio, v_unidad, p_fecha);
  v_huella := md5(v_contenido::text);
  select * into u from public.publicaciones_dia d
   where d.servicio_id = v_servicio and d.unidad_id = v_unidad and d.fecha = p_fecha
   order by d.version desc
   limit 1;
  if u.id is null and jsonb_array_length(v_contenido -> 'cirugias') = 0 then
    raise exception 'No hay cirugías programadas ese día' using errcode = 'P0001', hint = 'vacio';
  end if;
  if u.id is not null and u.huella = v_huella then
    return jsonb_build_object('publicacion_id', u.id, 'fecha', u.fecha, 'version', u.version, 'nueva', false,
                              'publicada_en', u.publicada_en,
                              'cirugias', jsonb_array_length(v_contenido -> 'cirugias'));
  end if;
  insert into public.publicaciones_dia (unidad_id, servicio_id, fecha, version, contenido, huella, publicada_por)
  values (v_unidad, v_servicio, p_fecha, coalesce(u.version, 0) + 1, v_contenido, v_huella, v_quien)
  returning * into n;
  return jsonb_build_object('publicacion_id', n.id, 'fecha', n.fecha, 'version', n.version, 'nueva', true,
                            'publicada_en', n.publicada_en,
                            'cirugias', jsonb_array_length(v_contenido -> 'cirugias'));
end $$;
revoke all on function app.fn_publicar_dia(date) from public, anon, authenticated, service_role;
grant execute on function app.fn_publicar_dia(date) to authenticated;

-- ── Estado de publicación de un rango (la banda del día) ──────────────────────────────────────
-- {hoy, puede_publicar, dias: {fecha: {id, version, publicada_en, publicada_por, cambios[]}}}: solo los
-- días publicados del rango (≤ 62 días). Sin pacientes de otros servicios.
create or replace function app.publicaciones_rango(p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.quirofano_exigir_servicio();
  v_unidad uuid := app.unidad_quirofano();
begin
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_hasta - p_desde > 62 then
    raise exception 'Rango de fechas no válido' using errcode = '22023';
  end if;
  return jsonb_build_object(
    'hoy', app.hoy_de_la_unidad(v_unidad),
    'puede_publicar', coalesce(app.es_jefe(), false),
    'dias', (select coalesce(jsonb_object_agg(u.fecha, jsonb_build_object(
                'id', u.id, 'version', u.version, 'publicada_en', u.publicada_en,
                'publicada_por', (select x.nombre_completo from public.personal x
                                   where x.id = u.publicada_por and x.servicio_id = u.servicio_id),
                'cambios', app.cambios_tras_publicar(u.contenido,
                                                     app.hoja_del_dia_contenido(v_servicio, v_unidad, u.fecha),
                                                     v_servicio, u.publicada_en))), '{}')
               from (select distinct on (d.fecha) d.*
                       from public.publicaciones_dia d
                      where d.servicio_id = v_servicio and d.unidad_id = v_unidad
                        and d.fecha between p_desde and p_hasta
                      order by d.fecha, d.version desc) u));
end $$;
revoke all on function app.publicaciones_rango(date, date) from public, anon, authenticated, service_role;
grant execute on function app.publicaciones_rango(date, date) to authenticated;

-- ── Hoja del día (impreso) ────────────────────────────────────────────────────────────────────
-- La hoja de un día tal como está ahora (publicada o tentativa), con lo que cambió desde la última
-- publicación. Queda anotada como impreso y como lectura exportada. Todo el servicio la imprime.
create or replace function app.fn_emitir_hoja_del_dia(p_fecha date, p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.quirofano_exigir_servicio();
  v_unidad uuid := app.unidad_quirofano();
  v_quien uuid := app.personal_actual();
  v_propio uuid := app.servicio_hospital_propio();
  v_contenido jsonb;
  v_pub jsonb;
  v_cambios jsonb := '[]';
  v_impreso uuid;
begin
  if p_fecha is null then
    raise exception 'Falta el día' using errcode = '22023';
  end if;
  v_contenido := app.hoja_del_dia_contenido(v_servicio, v_unidad, p_fecha);
  v_pub := app.publicacion_vigente(v_servicio, p_fecha);
  if v_pub is not null then
    v_cambios := app.cambios_tras_publicar(v_pub -> 'contenido', v_contenido, v_servicio,
                                           (v_pub ->> 'publicada_en')::timestamptz);
  end if;
  insert into public.impresos_quirofano (unidad_id, servicio_id, tipo, fecha, publicacion_id, contenido,
                                         emitido_por, clave_idempotencia)
  values (v_unidad, v_servicio, 'hoja_dia', p_fecha, (v_pub ->> 'id')::uuid,
          v_contenido || jsonb_build_object('version', v_pub -> 'version', 'cambios', v_cambios),
          v_quien, p_clave)
  on conflict (servicio_id, clave_idempotencia) where clave_idempotencia is not null do nothing
  returning id into v_impreso;
  if v_impreso is null then
    select i.id into v_impreso from public.impresos_quirofano i
     where i.servicio_id = v_servicio and i.clave_idempotencia = p_clave;
  end if;
  perform app.registrar_lectura('impreso_quirofano', v_impreso, 'exportar');
  return jsonb_build_object(
    'impreso_id', v_impreso,
    'fecha', p_fecha,
    'hoy', app.hoy_de_la_unidad(v_unidad),
    'servicio', (select s.nombre from public.servicios s where s.id = v_servicio),
    'servicio_hospital', (select h.abreviatura from public.servicios_hospital h where h.id = v_propio),
    'turnos', app.turnos_del_dia(v_unidad),
    'salas', app.salas_del_dia(v_unidad, p_fecha, v_propio, v_contenido -> 'cirugias'),
    'festivo', (select f.nombre from app.festivos_de_unidad(v_unidad, p_fecha, p_fecha) f limit 1),
    'publicacion', v_pub - 'contenido',
    'cambios', v_cambios,
    'cirugias', v_contenido -> 'cirugias',
    'generada_en', now());
end $$;
revoke all on function app.fn_emitir_hoja_del_dia(date, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_emitir_hoja_del_dia(date, uuid) to authenticated;

-- ── Hojas quirúrgicas (impreso) ───────────────────────────────────────────────────────────────
-- Una por cirugía del día (todas, o las que se piden: «reimprimir su hoja»), cada una con un token
-- NUEVO de cierre (privado.tokens_recurso, `cierre_cirugia`, del servicio y la unidad): el QR de la
-- hoja lleva `/q/<token>`. Se guarda solo el sha256 del token; el texto sale una vez, aquí, para
-- dibujar el QR. Los de impresiones anteriores siguen sirviendo hasta que la cirugía se cierre (el
-- cierre, Q3B, los consume) o caduquen (30 días después de la fecha). Jefe o suplente.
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
  v_caduca timestamptz;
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
  v_caduca := app.instante_en_unidad(v_unidad, p_fecha + 30, 0);
  for e in select c from jsonb_array_elements(v_contenido -> 'cirugias') c
            where p_programaciones is null or (c ->> 'id')::uuid = any (p_programaciones) loop
    -- 32 bytes aleatorios en base64url sin relleno (43 caracteres), como los enlaces (0004).
    v_token := translate(encode(gen_random_bytes(32), 'base64'), E'+/=\n', '-_');
    insert into privado.tokens_recurso (tipo, recurso_id, token_hash, expira_en, servicio_id, unidad_id)
    values ('cierre_cirugia', (e ->> 'cirugia_id')::uuid, sha256(convert_to(v_token, 'UTF8')), v_caduca,
            v_servicio, v_unidad);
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

-- ── El QR de la hoja: ¿de qué cirugía es? ─────────────────────────────────────────────────────
-- p_hash = sha256 del token (el texto de `/q/<token>` en UTF-8). Devuelve la cirugía si el token es
-- de cierre, del servicio de la sesión, no se ha consumido ni caducado, y la cirugía es del
-- servicio; si no, null (sin decir por qué: un token de otro servicio o de la unidad vecina «no
-- existe»). No consume el token: lo consume el cierre (Q3B).
create or replace function app.cirugia_de_token(p_hash bytea) returns uuid
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.quirofano_exigir_servicio();
  v_unidad uuid := app.unidad_quirofano();
begin
  if p_hash is null or length(p_hash) <> 32 then
    return null;
  end if;
  return (select t.recurso_id
            from privado.tokens_recurso t
            join public.cirugias c on c.id = t.recurso_id and c.servicio_id = t.servicio_id
           where t.token_hash = p_hash and t.tipo = 'cierre_cirugia'
             and t.servicio_id = v_servicio and t.unidad_id = v_unidad
             and t.consumido_en is null and (t.expira_en is null or t.expira_en > now()));
end $$;
revoke all on function app.cirugia_de_token(bytea) from public, anon, authenticated, service_role;
grant execute on function app.cirugia_de_token(bytea) to authenticated;

-- ── Huella: la de 0904 más lo publicado y lo impreso del servicio ─────────────────────────────
create or replace function app.quirofano_version(p_desde date, p_hasta date) returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  v_servicio uuid := case when coalesce(app.ambito(), '') in ('jefe', 'personal') then app.servicio_id() end;
begin
  if v_unidad is null then
    raise exception 'Sin acceso a Quirófano' using errcode = '42501';
  end if;
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_hasta - p_desde > 62 then
    raise exception 'Rango de fechas no válido' using errcode = '22023';
  end if;
  return md5(concat_ws('|',
    v_unidad::text, p_desde::text, p_hasta::text,
    -- Material (0850): lo del servicio de la sesión (no tiene fecha propia; es una tabla chica).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.solicitudes_material x
      where x.servicio_id = v_servicio and x.unidad_id = v_unidad),
    -- El hospital (0860): configuración de la unidad.
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.quirofano_unidad x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.quirofano_turnos x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.servicios_hospital x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.salas x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.sala_servicios_permitidos x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.sala_semana_tipo x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.sala_excepciones x
      where x.unidad_id = v_unidad and x.fecha between p_desde and p_hasta),
    -- Festivos (0870): todos los cambios de la unidad (ver 0871).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.festivos x where x.unidad_id = v_unidad),
    -- Programación (0900).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.programaciones_quirofano x
      where x.unidad_id = v_unidad and x.fecha between p_desde - 1 and p_hasta + 1),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.cola_orden x where x.servicio_id = v_servicio and x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.cirugias_otros_servicios x where x.unidad_id = v_unidad),
    -- Consulta externa (0890, 0904): las solicitudes del servicio de la sesión (la cola externa).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.solicitudes_externa x
      where x.servicio_id = v_servicio and x.unidad_id = v_unidad),
    -- Publicar (0930): lo publicado y las hojas quirúrgicas impresas del servicio en el rango.
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.publicaciones_dia x
      where x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.fecha between p_desde and p_hasta),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.impresos_quirofano x
      where x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.tipo = 'hoja_quirurgica'
        and x.fecha between p_desde and p_hasta)));
end $$;
revoke all on function app.quirofano_version(date, date) from public, anon, authenticated, service_role;
grant execute on function app.quirofano_version(date, date) to authenticated;
