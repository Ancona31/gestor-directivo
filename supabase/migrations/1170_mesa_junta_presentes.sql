-- 1170 · Mesa de la colegiada (P3): compromisos con su lugar, «Junta pasada» y «Otro» servicio al
-- dar de alta a una persona en la junta (mesa-decisiones.md §9–§11).
--
--  · app.mesa_compromiso_json (misma firma que 1155): la cirugía de cada compromiso trae además su
--    lugar (sala, día, turno, espacio, turno completo) para que la lista diga «Sala 4 · lun 4 · TM»
--    sin otra lectura. Nada más cambia.
--  · app.mesa_junta_pasada(ciclo): para el paso 1 del orden del día. La junta anterior (la última
--    cerrada antes de la actual) y lo que quedó fuera de ella: lo que hoy sigue en la cola y ya
--    estaba ahí cuando se cerró. Solo el moderador.
--  · app.fn_mesa_servicio_otro(nombre): «Agregar persona nueva» con un servicio que no está en la
--    lista. El moderador lo agrega al hospital («solo asiste»: el jefe lo cambia en Configuración si
--    opera); si ya hay uno que se llama igual (sin acentos ni mayúsculas), se usa ese.
--  · app.mesa_presentes (misma firma que 1155): sin `colegiada_ciclo_tomar`, que bloquea la fila
--    (FOR UPDATE) y falla cuando PostgREST corre la lectura (stable) en una transacción de solo
--    lectura: la hoja de presentes salía vacía. Lo mismo le pasa a app.mesa_acta_datos (P4).
--
-- Varias unidades: la sesión en la primera línea; toda búsqueda dentro de su unidad.

-- ── 1. El lugar de la cirugía en cada compromiso ───────────────────────────────────────────────
create or replace function app.mesa_compromiso_json(k public.colegiada_compromisos) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'id', k.id, 'version', k.version, 'general', k.general, 'programacionId', k.programacion_id,
    'responsableServicioHospitalId', k.responsable_servicio_hospital_id,
    'responsablePersona', (select y.nombre_completo from public.personal y where y.id = k.responsable_personal_id),
    'texto', k.texto, 'paraFecha', k.para_fecha, 'estado', k.estado, 'cicloId', k.ciclo_id,
    'cirugia', (select jsonb_build_object('paciente', j -> 'paciente', 'codigo', j -> 'codigo',
                                          'complemento', j -> 'complemento', 'servicioHospitalId', j -> 'servicioHospitalId',
                                          'salaId', p.sala_id, 'sala', sa.nombre, 'fecha', p.fecha, 'turno', p.turno,
                                          'espacio', p.espacio, 'turnoCompleto', p.turno_completo,
                                          'liberada', p.liberada_en is not null)
                  from public.programaciones_quirofano p
                  join public.salas sa on sa.id = p.sala_id and sa.unidad_id = p.unidad_id,
                  lateral app.mesa_cirugia_json(p, false) j
                 where p.id = k.programacion_id and p.unidad_id = k.unidad_id))
$$;
revoke all on function app.mesa_compromiso_json(public.colegiada_compromisos) from public, anon, authenticated, service_role;

-- ── 1b. Presentes: lectura sin bloquear la junta ───────────────────────────────────────────────
create or replace function app.mesa_presentes(p_ciclo uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  c public.colegiada_ciclos;
begin
  select * into c from public.colegiada_ciclos x where x.id = p_ciclo and x.unidad_id = v_unidad;
  if c.id is null then
    raise exception 'Esa colegiada no existe' using errcode = 'P0002';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
                     'personalId', a.personal_id,
                     'nombre', coalesce(d.nombre, (select y.nombre_completo from public.personal y where y.id = a.personal_id)),
                     'cargo', d.cargo, 'servicio', d.servicio_nombre, 'origen', a.origen, 'presente', a.presente,
                     'hora', coalesce(a.entro_en, a.marcada_en))
                   order by a.presente desc, coalesce(a.entro_en, a.marcada_en))
                     from public.colegiada_asistencias a
                     left join app.colegiada_directorio(v_unidad) d on d.personal_id = a.personal_id
                    where a.unidad_id = v_unidad and a.ciclo_id = c.id), '[]'::jsonb);
end $$;

-- ── 2. Junta pasada ────────────────────────────────────────────────────────────────────────────
-- p_ciclo: la junta de ahora (nulo: la abierta más reciente, como app.mesa_compromisos).
-- → {cicloId, anterior: {id, desde, hasta, cerradaEn} | null, fuera: [ItemCola]}
create or replace function app.mesa_junta_pasada(p_ciclo uuid default null) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  c public.colegiada_ciclos;
  a public.colegiada_ciclos;
begin
  if p_ciclo is not null then
    select * into c from public.colegiada_ciclos x where x.id = p_ciclo and x.unidad_id = v_unidad;
    if c.id is null then
      raise exception 'Esa colegiada no existe' using errcode = 'P0002';
    end if;
  else
    select * into c from public.colegiada_ciclos x
     where x.unidad_id = v_unidad order by x.cerrada_en is null desc, x.junta_en desc limit 1;
  end if;
  if c.id is null then
    return jsonb_build_object('cicloId', null, 'anterior', null, 'fuera', '[]'::jsonb);
  end if;
  select * into a from public.colegiada_ciclos x
   where x.unidad_id = v_unidad and x.id <> c.id and x.cerrada_en is not null and x.semana < c.semana
   order by x.semana desc, x.cerrada_en desc limit 1;
  if a.id is null then
    return jsonb_build_object('cicloId', c.id, 'anterior', null, 'fuera', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'cicloId', c.id,
    'anterior', jsonb_build_object('id', a.id, 'desde', lower(a.rango), 'hasta', upper(a.rango) - 1,
                                   'cerradaEn', a.cerrada_en),
    'fuera', coalesce((select jsonb_agg(i order by i ->> 'servicioHospitalId', (i ->> 'subidaEn')::timestamptz)
                         from jsonb_array_elements(app.mesa_cola(null)) i
                        where (i ->> 'subidaEn')::timestamptz <= a.cerrada_en), '[]'::jsonb));
end $$;

-- ── 3. «Otro» servicio del hospital al dar de alta en la junta ─────────────────────────────────
-- → {id, nombre, abreviatura, nuevo}
create or replace function app.fn_mesa_servicio_otro(p_nombre text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  v_anfitrion uuid := app.colegiada_exigir(m.unidad_id);
  v_nombre text := regexp_replace(btrim(coalesce(p_nombre, '')), '\s+', ' ', 'g');
  h public.servicios_hospital;
begin
  if length(v_nombre) not between 2 and 80 then
    raise exception 'Escribe el nombre del servicio (de 2 a 80 letras)' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('servicio_hospital_otro:' || v_unidad::text, 0));
  select * into h from public.servicios_hospital x
   where x.unidad_id = v_unidad and x.quitado_en is null
     and app.texto_comparable(x.nombre) = app.texto_comparable(v_nombre)
   order by x.orden, x.id;
  if h.id is not null then
    return jsonb_build_object('id', h.id, 'nombre', h.nombre, 'abreviatura', h.abreviatura, 'nuevo', false);
  end if;
  insert into public.servicios_hospital (unidad_id, servicio_id, nombre, abreviatura, color, opera, orden)
  values (v_unidad, v_anfitrion, v_nombre, app.abreviatura_libre(v_unidad, v_nombre), app.color_libre(v_unidad), false,
          coalesce((select max(x.orden) from public.servicios_hospital x where x.unidad_id = v_unidad), 0) + 1)
  returning * into h;
  return jsonb_build_object('id', h.id, 'nombre', h.nombre, 'abreviatura', h.abreviatura, 'nuevo', true);
end $$;

do $$
declare
  f text;
begin
  foreach f in array array['app.mesa_junta_pasada(uuid)', 'app.fn_mesa_servicio_otro(text)'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
