-- 1154 · Mesa de la colegiada (P0): presentes, compromisos y cierre (mesa-decisiones.md §9–§11, §7).
--
--  · app.fn_mesa_llegue(ciclo): quien abre la mesa durante la junta (en sesión) queda presente solo
--    («En la app · HH:MM»). Si el moderador lo quitó, no se vuelve a marcar.
--  · app.fn_mesa_presente(ciclo, persona, presente, origen): el moderador quita, vuelve a agregar,
--    agrega del directorio o marca «Alta en la junta» (la persona nueva se da de alta con la alta de
--    siempre de la colegiada; Acceso no cambia).
--  · app.fn_mesa_guardar_compromiso: la regla nueva (ligado a una cirugía salvo «General»; el
--    responsable es un servicio de apoyo que responde compromisos; persona opcional). Envuelve a
--    app.fn_guardar_compromiso (0988), que queda igual para lo viejo.
--  · app.fn_cerrar_colegiada (misma firma y cuerpo que 0988): además, las propuestas sin respuesta se
--    dan por aceptadas, las peticiones de lugar pendientes caducan y queda en el registro.
--
-- Varias unidades: la sesión en la primera línea; todo id dentro de su unidad.

-- ── 1. Presentes ───────────────────────────────────────────────────────────────
create or replace function app.fn_mesa_llegue(p_ciclo uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s record;
  c public.colegiada_ciclos;
  a public.colegiada_asistencias;
begin
  select * into s from app.mesa_sesion();
  if s.personal_id is null or s.rol = 'lector' and s.grupo is null then
    return jsonb_build_object('presente', false, 'hora', null, 'origen', null);
  end if;
  select * into c from public.colegiada_ciclos x where x.id = p_ciclo and x.unidad_id = s.unidad;
  if c.id is null then
    raise exception 'Esa colegiada no existe' using errcode = 'P0002';
  end if;
  if app.fase_ciclo(c.carga_desde, c.junta_en, c.limite_en, c.cerrada_en, app.colegiada_pausada(s.unidad), now())
     <> 'en_sesion' then
    select * into a from public.colegiada_asistencias x
     where x.unidad_id = s.unidad and x.ciclo_id = c.id and x.personal_id = s.personal_id;
    return jsonb_build_object('presente', coalesce(a.presente, false), 'hora', a.entro_en, 'origen', a.origen);
  end if;
  insert into public.colegiada_asistencias (unidad_id, servicio_id, ciclo_id, personal_id, presente, marcada_por,
                                            origen, entro_en)
  values (s.unidad, s.anfitrion, c.id, s.personal_id, true, s.personal_id, 'app', now())
  on conflict (unidad_id, ciclo_id, personal_id) do nothing
  returning * into a;
  if a.id is not null then
    perform app.mesa_registrar(s.unidad, c.id, 'presente_app', null, null, null, null,
                               (select x.nombre_completo from public.personal x where x.id = s.personal_id),
                               s.personal_id, lower(c.rango));
  else
    select * into a from public.colegiada_asistencias x
     where x.unidad_id = s.unidad and x.ciclo_id = c.id and x.personal_id = s.personal_id;
  end if;
  return jsonb_build_object('presente', a.presente, 'hora', coalesce(a.entro_en, a.marcada_en), 'origen', a.origen);
end $$;

-- p_origen: 'moderador' (del directorio o volver a agregar) | 'alta_en_junta'. → {personal_id, presente, origen}
create or replace function app.fn_mesa_presente(p_ciclo uuid, p_personal uuid, p_presente boolean,
                                                p_origen text default 'moderador') returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  v_anfitrion uuid := app.colegiada_exigir(m.unidad_id);
  c public.colegiada_ciclos;
  a public.colegiada_asistencias;
begin
  if p_presente is null then
    raise exception 'Falta decir si está' using errcode = '22023';
  end if;
  if p_origen is null or p_origen not in ('moderador', 'alta_en_junta') then
    raise exception 'Origen no válido' using errcode = '22023';
  end if;
  c := app.colegiada_ciclo_tomar(v_unidad, p_ciclo, null);
  if not app.colegiada_en_directorio(v_unidad, p_personal) then
    raise exception 'Esa persona no está en el directorio de la colegiada' using errcode = 'P0002';
  end if;
  insert into public.colegiada_asistencias (unidad_id, servicio_id, ciclo_id, personal_id, presente, marcada_por,
                                            origen, entro_en)
  values (v_unidad, v_anfitrion, c.id, p_personal, p_presente, m.id, p_origen, case when p_presente then now() end)
  on conflict (unidad_id, ciclo_id, personal_id) do update
     set presente = excluded.presente, marcada_por = excluded.marcada_por, marcada_en = now(),
         origen = case when excluded.origen = 'alta_en_junta' then 'alta_en_junta'
                       else public.colegiada_asistencias.origen end,
         entro_en = coalesce(public.colegiada_asistencias.entro_en, excluded.entro_en)
  returning * into a;
  perform app.mesa_registrar(v_unidad, c.id,
                             case when not p_presente then 'presente_quitado'
                                  when p_origen = 'alta_en_junta' then 'alta_en_junta' else 'presente_agregado' end,
                             null, null, null, null,
                             (select x.nombre_completo from public.personal x where x.id = p_personal), m.id, lower(c.rango));
  return jsonb_build_object('personal_id', a.personal_id, 'presente', a.presente, 'origen', a.origen);
end $$;

-- ── 2. Compromisos ─────────────────────────────────────────────────────────────
-- p_datos: los de app.fn_guardar_compromiso + general (bool). Ligado a una cirugía salvo general;
-- responsable: un servicio de apoyo que responde compromisos (persona opcional). → {id, version, repetido}
create or replace function app.fn_mesa_guardar_compromiso(p_compromiso uuid, p_datos jsonb, p_version integer default null,
                                                          p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  k public.colegiada_compromisos;
  v_general boolean;
  v_prog uuid;
  v_resp uuid;
  r jsonb;
begin
  if p_datos is null or jsonb_typeof(p_datos) <> 'object' then
    raise exception 'Datos del compromiso no válidos' using errcode = '22023';
  end if;
  if p_compromiso is not null then
    k := app.colegiada_compromiso_tomar(v_unidad, p_compromiso, p_version);
  end if;
  begin
    v_general := coalesce((p_datos ->> 'general')::boolean, k.general, false);
    v_prog := case when p_datos ? 'programacion_id' then (p_datos ->> 'programacion_id')::uuid else k.programacion_id end;
    v_resp := case when p_datos ? 'responsable_servicio_hospital_id'
                   then (p_datos ->> 'responsable_servicio_hospital_id')::uuid else k.responsable_servicio_hospital_id end;
  exception when others then
    raise exception 'Revisa los datos del compromiso' using errcode = '22023';
  end;
  if not v_general and v_prog is null then
    raise exception 'El compromiso va ligado a una cirugía (o márcalo «General»)' using errcode = '22023', hint = 'cirugia';
  end if;
  if v_resp is null then
    raise exception 'Elige el servicio que se compromete' using errcode = '22023', hint = 'responsable';
  end if;
  if not exists (select from public.servicios_hospital h
                  where h.id = v_resp and h.unidad_id = v_unidad and h.quitado_en is null and h.responde_compromisos) then
    raise exception 'Ese servicio no responde compromisos' using errcode = 'P0002';
  end if;
  r := app.fn_guardar_compromiso(p_compromiso, (p_datos - 'general')
                                 || case when v_general then jsonb_build_object('programacion_id', null) else '{}'::jsonb end,
                                 p_version, p_clave);
  update public.colegiada_compromisos set general = v_general
   where id = (r ->> 'id')::uuid and unidad_id = v_unidad and general is distinct from v_general
  returning * into k;
  if k.id is not null then
    r := r || jsonb_build_object('version', k.version);
  end if;
  return r;
end $$;

-- ── 3. Cerrar (misma firma que 0988) ───────────────────────────────────────────
create or replace function app.fn_cerrar_colegiada(p_ciclo uuid, p_version integer default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  c public.colegiada_ciclos;
  j public.colegiada_juntas;
  s public.colegiada_ciclos;
  p public.programaciones_quirofano;
  v_antes jsonb;
  v_resumen jsonb;
  v_lote uuid := gen_random_uuid();
  n integer := 0;
  v_aceptadas integer := 0;
begin
  perform app.colegiada_exigir(v_unidad);
  c := app.colegiada_ciclo_tomar(v_unidad, p_ciclo, p_version);
  case app.fase_ciclo(c.carga_desde, c.junta_en, c.limite_en, c.cerrada_en, app.colegiada_pausada(v_unidad), now())
    when 'cerrada' then raise exception 'Esa colegiada ya se cerró' using errcode = 'P0001';
    when 'pausada' then raise exception 'La colegiada está en pausa: reanúdala para cerrarla' using errcode = 'P0001';
    when 'carga', 'por_abrir' then
      raise exception 'La junta aún no empieza: iníciala para poder cerrarla' using errcode = 'P0001';
    else null;
  end case;
  -- La mesa (1154): sin respuesta del jefe, se da por aceptada; las peticiones de lugar caducan.
  perform set_config('app.mesa_escribe', '1', true);
  update public.programaciones_quirofano set aceptacion = 'aceptada'
   where unidad_id = v_unidad and aceptacion = 'pendiente' and liberada_en is null
     and fecha >= lower(c.rango) and fecha < upper(c.rango);
  get diagnostics v_aceptadas = row_count;
  update public.mesa_peticiones set estado = 'caducada', respondida_en = now(), respondida_por = m.id,
                                    aviso = 'Caducó al cerrar la junta'
   where unidad_id = v_unidad and ciclo_id = c.id and estado = 'pendiente';
  for p in select x.* from public.programaciones_quirofano x
            where x.unidad_id = v_unidad and x.estado = 'propuesta' and x.liberada_en is null
              and x.fecha >= lower(c.rango) and x.fecha < upper(c.rango)
              and x.autorizacion is distinct from 'por_autorizar'
            order by x.fecha, x.inicio, x.id
              for update loop
    v_antes := app.programacion_foto(p);
    update public.programaciones_quirofano set estado = 'programada', ciclo_id = c.id
     where id = p.id and unidad_id = v_unidad
    returning * into p;
    insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues,
                                             lote, por)
    values (v_unidad, p.servicio_id, p.id, 'autorizada', v_antes, app.programacion_foto(p), v_lote, m.id);
    n := n + 1;
  end loop;
  perform set_config('app.mesa_escribe', '', true);
  update public.colegiada_ciclos set cerrada_en = now(), cerrada_por = m.id
   where id = c.id and unidad_id = v_unidad
  returning * into c;
  perform app.mesa_registrar(v_unidad, c.id, 'cerrada', null, null, null, null,
                             n || ' confirmadas', m.id, lower(c.rango));
  -- El siguiente, si abre al cerrar éste.
  select * into j from public.colegiada_juntas x
   where x.id = c.junta_id and x.unidad_id = v_unidad and x.quitada_en is null and x.apertura = 'al_cerrar';
  if j.id is not null and not app.colegiada_pausada(v_unidad)
     and (select h.limite_en from app.colegiada_horario(v_unidad, j, c.semana) h) > now() then
    s := app.colegiada_abrir_interna(v_unidad, j, c.semana, now(), null);
  end if;
  v_resumen := app.colegiada_resumen_cierre(c);
  return jsonb_build_object('ciclo_id', c.id, 'cerrada_en', c.cerrada_en, 'autorizadas', n,
                            'lote', case when n > 0 then v_lote end, 'siguiente_ciclo_id', s.id,
                            'compromisos', (v_resumen ->> 'compromisos')::integer,
                            'presentes', v_resumen -> 'presentes', 'aceptadas', v_aceptadas);
end $$;

do $$
declare
  f text;
begin
  foreach f in array array['app.fn_mesa_llegue(uuid)',
                           'app.fn_mesa_presente(uuid, uuid, boolean, text)',
                           'app.fn_mesa_guardar_compromiso(uuid, jsonb, integer, uuid)',
                           'app.fn_cerrar_colegiada(uuid, integer)'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
