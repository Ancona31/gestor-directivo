-- 1156 · Mesa de la colegiada (P0): configuración, requisitos y programación oficial
-- (mesa-decisiones.md §4.1, §6, §13, §15; mesa-plan.md §3.3).
--
--  · Horarios (hospital o sala con horario propio; p_horarios nulo en una sala = volver a heredar),
--    reglas (espacios por turno, «ofrecer extra si sobran más de») e icono / apoyo / abreviatura de
--    cada servicio del hospital. Editan los moderadores y el jefe o suplente del anfitrión
--    (app.puede_configurar_quirofano()). Cambiar un horario recalcula lo apartado de hoy en adelante.
--  · Requisitos de una cirugía de la cola (aclaraciones 3 y 4 del orquestador): las palomitas de
--    protocolo (solo pendientes de servicios sin Piso) las pone SOLO el servicio dueño; donadores
--    (0 · 1 · 2; cumplido con ≥ 1; no cuenta para «protocolo completo» ni bloquea) y la duración, el
--    dueño o el moderador.
--  · «Adelantar» (moderador) y «Subir a la colegiada» (el jefe pone una cirugía de Argus a la vista
--    del moderador; las pendientes de la colegiada ya lo están).
--  · Imprimir la programación oficial (moderador): si no hubo cambios desde la última, es la misma.
--
-- Varias unidades: la sesión en la primera línea; todo id dentro de su unidad.

create or replace function app.mesa_exigir_configurar(c jsonb) returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if not coalesce((c ->> 'moderador')::boolean, false) and not app.puede_configurar_quirofano() then
    raise exception 'Solo los moderadores y la jefatura del quirófano configuran la mesa' using errcode = '42501';
  end if;
end $$;
revoke all on function app.mesa_exigir_configurar(jsonb) from public, anon, authenticated, service_role;

-- ── 1. Horarios ────────────────────────────────────────────────────────────────
-- p_horarios: [{jornada, turno, papelInicio, papelFin, primera, fin, segundo}] («HH:MM»).
-- → {guardados, recalculados}
create or replace function app.fn_mesa_guardar_horario(p_sala uuid, p_horarios jsonb, p_version integer default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.mesa_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_anfitrion uuid := (c ->> 'anfitrion')::uuid;
  i jsonb;
  v_j public.jornada_quirofano;
  v_t public.turno_quirurgico;
  v_a0 time;
  v_a1 time;
  v_p time;
  v_f time;
  v_s time;
  v_err text;
  v_id uuid;
  n integer := 0;
  k integer := 0;
  t record;
begin
  perform app.mesa_exigir_configurar(c);
  if p_sala is not null and not exists (select from public.salas x where x.id = p_sala and x.unidad_id = v_unidad
                                                                     and x.quitada_en is null) then
    raise exception 'Sala no encontrada' using errcode = 'P0002';
  end if;
  if p_version is not null and p_version is distinct from
       (select max(x.version) from public.mesa_horarios x
         where x.unidad_id = v_unidad and x.sala_id is not distinct from p_sala and x.anulado_en is null) then
    raise exception 'Alguien más cambió el horario; vuelve a cargar' using errcode = '40001', hint = 'conflicto_version';
  end if;
  if p_horarios is null then
    if p_sala is null then
      raise exception 'Faltan los horarios' using errcode = '22023';
    end if;
    update public.mesa_horarios set anulado_en = now()
     where unidad_id = v_unidad and sala_id = p_sala and anulado_en is null;
  else
    if jsonb_typeof(p_horarios) <> 'array' or jsonb_array_length(p_horarios) = 0 or jsonb_array_length(p_horarios) > 6 then
      raise exception 'Revisa los horarios' using errcode = '22023';
    end if;
    for i in select x from jsonb_array_elements(p_horarios) x loop
      begin
        v_j := (i ->> 'jornada')::public.jornada_quirofano;
        v_t := (i ->> 'turno')::public.turno_quirurgico;
        v_a0 := (i ->> 'papelInicio')::time;
        v_a1 := (i ->> 'papelFin')::time;
        v_p := (i ->> 'primera')::time;
        v_f := (i ->> 'fin')::time;
        v_s := (i ->> 'segundo')::time;
      exception when others then
        raise exception 'Revisa los horarios' using errcode = '22023';
      end;
      if v_j is null or v_t is null then
        raise exception 'Revisa los horarios' using errcode = '22023';
      end if;
      v_err := app.mesa_horario_invalido(v_a0, v_a1, v_p, v_f, v_s);
      if v_err is not null then
        raise exception '%', v_err using errcode = '22023', hint = 'horario';
      end if;
      select x.id into v_id from public.mesa_horarios x
       where x.unidad_id = v_unidad and x.sala_id is not distinct from p_sala and x.jornada = v_j and x.turno = v_t
         and x.anulado_en is null for update;
      if v_id is null then
        insert into public.mesa_horarios (unidad_id, servicio_id, sala_id, jornada, turno, papel_inicio, papel_fin,
                                          primera, fin_aprovechable, segundo_no_antes)
        values (v_unidad, v_anfitrion, p_sala, v_j, v_t, date_trunc('minute', v_a0), date_trunc('minute', v_a1),
                date_trunc('minute', v_p), date_trunc('minute', v_f), date_trunc('minute', v_s));
      else
        update public.mesa_horarios
           set papel_inicio = date_trunc('minute', v_a0), papel_fin = date_trunc('minute', v_a1),
               primera = date_trunc('minute', v_p), fin_aprovechable = date_trunc('minute', v_f),
               segundo_no_antes = date_trunc('minute', v_s)
         where id = v_id and unidad_id = v_unidad;
      end if;
      v_id := null;
      n := n + 1;
    end loop;
  end if;
  -- Lo apartado de hoy en adelante se acomoda al horario nuevo.
  perform app.mesa_diferir();
  for t in select distinct x.sala_id, x.fecha, x.turno from public.programaciones_quirofano x
            where x.unidad_id = v_unidad and x.liberada_en is null and x.espacio is not null and not x.hora_fija
              and x.fecha >= app.hoy_de_la_unidad(v_unidad) and (p_sala is null or x.sala_id = p_sala)
            order by 1, 2, 3 loop
    k := k + app.mesa_recalcular(v_unidad, t.sala_id, t.fecha, t.turno, (c ->> 'personal_id')::uuid);
  end loop;
  perform app.mesa_terminar();
  return jsonb_build_object('guardados', n, 'recalculados', k);
end $$;

-- ── 2. Reglas ──────────────────────────────────────────────────────────────────
create or replace function app.fn_mesa_guardar_reglas(p_espacios smallint, p_extra_min smallint, p_version integer default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.mesa_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  q public.quirofano_unidad;
begin
  perform app.mesa_exigir_configurar(c);
  if p_espacios is null or p_espacios not between 1 and 6 then
    raise exception 'Los espacios por turno van de 1 a 6' using errcode = '22023', hint = 'espacios';
  end if;
  if p_extra_min is null or p_extra_min not between 0 and 720 then
    raise exception 'El extra se ofrece si sobran de 0 a 720 minutos' using errcode = '22023', hint = 'extra';
  end if;
  select * into q from public.quirofano_unidad x where x.unidad_id = v_unidad for update;
  if p_version is not null and q.version <> p_version then
    raise exception 'Alguien más cambió las reglas; vuelve a cargar' using errcode = '40001', hint = 'conflicto_version';
  end if;
  update public.quirofano_unidad set espacios_por_turno = p_espacios, extra_si_sobran_min = p_extra_min
   where id = q.id and unidad_id = v_unidad returning * into q;
  return jsonb_build_object('espaciosPorTurno', q.espacios_por_turno, 'extraSiSobranMin', q.extra_si_sobran_min,
                            'version', q.version);
end $$;

-- ── 3. Servicio del hospital: icono, apoyo y abreviatura ───────────────────────
-- p_datos: {icono? (clave del catálogo o null = sin icono), responde_compromisos?, abreviatura?}
create or replace function app.fn_mesa_guardar_servicio(p_servicio_hospital uuid, p_datos jsonb, p_version integer default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.mesa_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  h public.servicios_hospital;
  v_abrev text;
  v_otro text;
  k text;
begin
  perform app.mesa_exigir_configurar(c);
  if p_datos is null or jsonb_typeof(p_datos) <> 'object' then
    raise exception 'Revisa los datos del servicio' using errcode = '22023';
  end if;
  for k in select jsonb_object_keys(p_datos) loop
    if k not in ('icono', 'responde_compromisos', 'abreviatura') then
      raise exception 'Dato no válido: %', k using errcode = '22023';
    end if;
  end loop;
  select * into h from public.servicios_hospital x
   where x.id = p_servicio_hospital and x.unidad_id = v_unidad and x.quitado_en is null for update;
  if h.id is null then
    raise exception 'Servicio no encontrado' using errcode = 'P0002';
  end if;
  if p_version is not null and h.version <> p_version then
    raise exception 'Alguien más cambió el servicio; vuelve a cargar' using errcode = '40001', hint = 'conflicto_version';
  end if;
  if p_datos ? 'icono' then
    h.icono := nullif(btrim(p_datos ->> 'icono'), '');
    if h.icono is not null and h.icono !~ '^[a-z0-9-]{1,40}$' then
      raise exception 'Icono no válido' using errcode = '22023', hint = 'icono';
    end if;
  end if;
  if p_datos ? 'responde_compromisos' then
    begin
      h.responde_compromisos := coalesce((p_datos ->> 'responde_compromisos')::boolean, false);
    exception when others then
      raise exception 'Revisa los datos del servicio' using errcode = '22023';
    end;
  end if;
  if p_datos ? 'abreviatura' then
    v_abrev := app.sin_acentos(btrim(coalesce(p_datos ->> 'abreviatura', '')));
    v_abrev := upper(left(v_abrev, 1)) || substr(v_abrev, 2);
    if v_abrev !~ '^[A-Z][A-Za-z]{1,3}$' then
      raise exception 'La abreviatura lleva de 2 a 4 letras (la primera, mayúscula)' using errcode = '22023', hint = 'abreviatura';
    end if;
    select x.nombre into v_otro from public.servicios_hospital x
     where x.unidad_id = v_unidad and x.quitado_en is null and upper(x.abreviatura) = upper(v_abrev) and x.id <> h.id;
    if v_otro is not null then
      raise exception 'La abreviatura % ya es de %', v_abrev, v_otro using errcode = '23505';
    end if;
    h.abreviatura := v_abrev;
  end if;
  update public.servicios_hospital
     set icono = h.icono, responde_compromisos = h.responde_compromisos, abreviatura = h.abreviatura
   where id = h.id and unidad_id = v_unidad
  returning * into h;
  return jsonb_build_object('id', h.id, 'version', h.version, 'icono', h.icono, 'abreviatura', h.abreviatura,
                            'respondeCompromisos', h.responde_compromisos);
end $$;

-- ── 4. Requisitos, adelantar y subir ───────────────────────────────────────────
-- Fila de datos de una cirugía de la cola (la crea si falta), con candado. Interna.
create or replace function app.mesa_datos_tomar(p_unidad uuid, p_ref jsonb, pr jsonb, p_quien uuid)
returns public.mesa_cirugia_datos
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  d public.mesa_cirugia_datos;
begin
  insert into public.mesa_cirugia_datos (unidad_id, servicio_id, ref_tipo, ref_id, servicio_hospital_id, actualizado_por)
  values (p_unidad, (pr ->> 'servicio_id')::uuid, p_ref ->> 'tipo', (p_ref ->> 'id')::uuid,
          (pr ->> 'servicio_hospital_id')::uuid, p_quien)
  on conflict (unidad_id, ref_tipo, ref_id) do nothing;
  select * into d from public.mesa_cirugia_datos x
   where x.unidad_id = p_unidad and x.ref_tipo = p_ref ->> 'tipo' and x.ref_id = (p_ref ->> 'id')::uuid for update;
  return d;
end $$;
revoke all on function app.mesa_datos_tomar(uuid, jsonb, jsonb, uuid) from public, anon, authenticated, service_role;

-- p_datos: {vpo?, vpa?, labs?, donadores?, duracion_min?} → {version, protocolo}
create or replace function app.fn_mesa_requisitos(p_ref_tipo text, p_ref_id uuid, p_datos jsonb, p_version integer default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.mesa_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_quien uuid := (c ->> 'personal_id')::uuid;
  r jsonb;
  pr jsonb;
  d public.mesa_cirugia_datos;
  v_suyo boolean;
  k text;
begin
  if p_datos is null or jsonb_typeof(p_datos) <> 'object' then
    raise exception 'Revisa los requisitos' using errcode = '22023';
  end if;
  r := app.mesa_ref_normal(v_unidad, p_ref_tipo, p_ref_id);
  pr := app.mesa_protocolo(v_unidad, r ->> 'tipo', (r ->> 'id')::uuid);
  if not coalesce((pr ->> 'existe')::boolean, false) or pr ->> 'servicio_hospital_id' is null then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  v_suyo := app.mesa_es_suyo(c, (pr ->> 'servicio_hospital_id')::uuid,
                             case when r ->> 'tipo' <> 'pendiente' then (pr ->> 'servicio_id')::uuid end);
  if not v_suyo and not coalesce((c ->> 'moderador')::boolean, false) then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  for k in select jsonb_object_keys(p_datos) loop
    if k not in ('vpo', 'vpa', 'labs', 'donadores', 'duracion_min') then
      raise exception 'Dato no válido: %', k using errcode = '22023';
    end if;
    if k in ('vpo', 'vpa', 'labs') then
      if r ->> 'tipo' <> 'pendiente' then
        raise exception 'Ese requisito se ve en Piso o en la solicitud de consulta externa' using errcode = 'P0001', hint = 'derivado';
      end if;
      if not v_suyo then
        raise exception 'El protocolo lo palomea el servicio dueño de la cirugía' using errcode = '42501';
      end if;
    end if;
  end loop;
  d := app.mesa_datos_tomar(v_unidad, r, pr, v_quien);
  if p_version is not null and d.version <> p_version then
    raise exception 'Alguien más cambió los requisitos; vuelve a cargar' using errcode = '40001', hint = 'conflicto_version';
  end if;
  begin
    if p_datos ? 'vpo' then d.vpo := coalesce((p_datos ->> 'vpo')::boolean, false); end if;
    if p_datos ? 'vpa' then d.vpa := coalesce((p_datos ->> 'vpa')::boolean, false); end if;
    if p_datos ? 'labs' then d.labs := coalesce((p_datos ->> 'labs')::boolean, false); end if;
    if p_datos ? 'donadores' then d.donadores := (p_datos ->> 'donadores')::smallint; end if;
    if p_datos ? 'duracion_min' then d.duracion_min := (p_datos ->> 'duracion_min')::integer; end if;
  exception when others then
    raise exception 'Revisa los requisitos' using errcode = '22023';
  end;
  if d.donadores is null or d.donadores not between 0 and 2 then
    raise exception 'Donadores: 0, 1 o 2' using errcode = '22023', hint = 'donadores';
  end if;
  if d.duracion_min is not null and d.duracion_min not between 10 and 960 then
    raise exception 'Pon la duración de la cirugía (de 10 minutos a 16 horas)' using errcode = '22023', hint = 'duracion';
  end if;
  update public.mesa_cirugia_datos
     set vpo = d.vpo, vpa = d.vpa, labs = d.labs, donadores = d.donadores, duracion_min = d.duracion_min,
         actualizado_por = v_quien
   where id = d.id and unidad_id = v_unidad
  returning * into d;
  return jsonb_build_object('version', d.version,
                            'protocolo', app.mesa_protocolo_json(app.mesa_protocolo(v_unidad, r ->> 'tipo', (r ->> 'id')::uuid)));
end $$;

create or replace function app.fn_mesa_adelantar(p_ref_tipo text, p_ref_id uuid, p_adelantar boolean) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.mesa_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_quien uuid := (c ->> 'personal_id')::uuid;
  r jsonb;
  pr jsonb;
  d public.mesa_cirugia_datos;
begin
  if not coalesce((c ->> 'moderador')::boolean, false) then
    raise exception 'Solo el moderador adelanta' using errcode = '42501';
  end if;
  r := app.mesa_ref_normal(v_unidad, p_ref_tipo, p_ref_id);
  pr := app.mesa_protocolo(v_unidad, r ->> 'tipo', (r ->> 'id')::uuid);
  if not coalesce((pr ->> 'existe')::boolean, false) or pr ->> 'servicio_hospital_id' is null then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  d := app.mesa_datos_tomar(v_unidad, r, pr, v_quien);
  update public.mesa_cirugia_datos
     set adelantada_en = case when coalesce(p_adelantar, false) then coalesce(adelantada_en, now()) end,
         adelantada_por = case when coalesce(p_adelantar, false) then coalesce(adelantada_por, v_quien) end
   where id = d.id and unidad_id = v_unidad
  returning * into d;
  perform app.mesa_registrar(v_unidad, null, 'adelantado', null, null, (pr ->> 'servicio_hospital_id')::uuid, null,
                             case when coalesce(p_adelantar, false) then 'adelantada' else 'ya no adelantada' end, v_quien,
                             app.hoy_de_la_unidad(v_unidad));
  return jsonb_build_object('adelantada', d.adelantada_en is not null, 'version', d.version);
end $$;

-- El jefe sube (o baja) una cirugía de Argus a la colegiada: la ve el moderador en su cola.
create or replace function app.fn_mesa_subir(p_ref_tipo text, p_ref_id uuid, p_subir boolean) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.mesa_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_quien uuid := (c ->> 'personal_id')::uuid;
  r jsonb;
  pr jsonb;
  d public.mesa_cirugia_datos;
begin
  r := app.mesa_ref_normal(v_unidad, p_ref_tipo, p_ref_id);
  if r ->> 'tipo' = 'pendiente' then
    raise exception 'Las pendientes de la colegiada ya están a la vista del moderador' using errcode = 'P0001';
  end if;
  pr := app.mesa_protocolo(v_unidad, r ->> 'tipo', (r ->> 'id')::uuid);
  if not coalesce((pr ->> 'existe')::boolean, false)
     or not app.mesa_es_suyo(c, (pr ->> 'servicio_hospital_id')::uuid, (pr ->> 'servicio_id')::uuid) then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  d := app.mesa_datos_tomar(v_unidad, r, pr, v_quien);
  update public.mesa_cirugia_datos
     set subida_en = case when coalesce(p_subir, false) then coalesce(subida_en, now()) end,
         subida_por = case when coalesce(p_subir, false) then coalesce(subida_por, v_quien) end
   where id = d.id and unidad_id = v_unidad
  returning * into d;
  return jsonb_build_object('subida', d.subida_en is not null, 'version', d.version);
end $$;

-- ── 5. Programación oficial ────────────────────────────────────────────────────
-- → {impresion_id, impresa_en, nueva}
create or replace function app.fn_mesa_imprimir_oficial(p_semana date) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  v_ult public.mesa_impresiones;
  v_hasta bigint;
begin
  perform app.colegiada_exigir(v_unidad);
  if p_semana is null or extract(isodow from p_semana) <> 1 then
    raise exception 'La semana empieza en lunes' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('mesa_oficial:' || v_unidad || ':' || p_semana, 0));
  select coalesce(max(r.orden), 0) into v_hasta from public.mesa_registro r
   where r.unidad_id = v_unidad and r.fecha between p_semana and p_semana + 6;
  select * into v_ult from public.mesa_impresiones x
   where x.unidad_id = v_unidad and x.semana = p_semana order by x.impresa_en desc, x.registro_hasta desc limit 1;
  if v_ult.id is not null and v_ult.registro_hasta >= v_hasta then
    return jsonb_build_object('impresion_id', v_ult.id, 'impresa_en', v_ult.impresa_en, 'nueva', false);
  end if;
  insert into public.mesa_impresiones (unidad_id, servicio_id, semana, ciclo_id, impresa_por, registro_hasta)
  values (v_unidad, app.anfitrion_de(v_unidad), p_semana,
          (select x.id from public.colegiada_ciclos x where x.unidad_id = v_unidad and x.rango @> p_semana),
          m.id, v_hasta)
  returning * into v_ult;
  return jsonb_build_object('impresion_id', v_ult.id, 'impresa_en', v_ult.impresa_en, 'nueva', true);
end $$;

do $$
declare
  f text;
begin
  foreach f in array array['app.fn_mesa_guardar_horario(uuid, jsonb, integer)',
                           'app.fn_mesa_guardar_reglas(smallint, smallint, integer)',
                           'app.fn_mesa_guardar_servicio(uuid, jsonb, integer)',
                           'app.fn_mesa_requisitos(text, uuid, jsonb, integer)',
                           'app.fn_mesa_adelantar(text, uuid, boolean)',
                           'app.fn_mesa_subir(text, uuid, boolean)',
                           'app.fn_mesa_imprimir_oficial(date)'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
