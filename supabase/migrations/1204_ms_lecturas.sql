-- 1204 · «Mi servicio» por bloques (S0): lecturas (miservicio-decisiones.md §5, §7, §8, §10;
-- miservicio-plan.md §3.3–§3.4). Devuelven jsonb con las llaves de los tipos de TypeScript
-- (src/lib/dominio/quirofano/mi-servicio/tipos.ts y mesa/tipos.ts), en camelCase.
--
--   app.ms_semana(lunes) → LecturaMiServicio: las salas PROPIAS del servicio de la sesión con sus turnos
--                          y espacios (cadena de la mesa), préstamos, no realizadas, la franja «En la
--                          colegiada» (lo del servicio en salas de la colegiada, solo lectura), festivos,
--                          publicados, fase de la junta de esa semana y si puede programar.
--   app.ms_mes(mes)      → [{fecha, cirugias, libres, festivo, publicado}]
--   app.ms_cola()        → {piso, externa, suspendidas}: las colas de siempre (cola_piso 0980,
--                          cola_externa 0904, cola_suspendidas 0941, mismo orden) como ItemColaMs, con
--                          subida, duración sugerida, protocolo de la mesa, detenido y sin código.
--   app.tablero_servicio (MISMA firma y claves; lo leen Jefatura y el calendario del servicio):
--                          sala_propia y salas = la regla nueva (chips de un solo servicio); tramos = turnos
--                          abiertos de las salas propias; turnos = el papel del hospital; preparacion_min = 0.
--   app.salas_del_dia (misma firma): las salas propias del servicio + las que tengan sus cirugías.
--   La mesa (mesa_semana, mesa_cola y las demás lecturas, sin cambiar su cuerpo):
--     · CirugiaMesa gana subidaEn, colocadaEn, colocadaPor (app.mesa_cirugia_json envuelve a la de 1155);
--     · TurnoMesa gana propiaDe, ofrecido, prestados y cada espacio su préstamo (app.mesa_turno_json
--       envuelve a la de 1155: un préstamo libre ya no sale como «bloqueo»).
--
-- Quién lee: «Mi servicio», quien ve el Quirófano de su servicio (jefe, suplente, médico de base,
-- residente: app.quirofano_exigir_servicio en la primera línea); la mesa, como siempre. Nombres: el
-- servicio dueño los ve; lo de otros servicios (un préstamo tomado) va con iniciales.

-- ── 1. La mesa: envolturas (mismo nombre y firma; el cuerpo de 1155 queda con otro nombre) ──────
alter function app.mesa_cirugia_json(public.programaciones_quirofano, boolean) rename to mesa_cirugia_json_1155;
alter function app.mesa_turno_json(jsonb, uuid, date, public.turno_quirurgico) rename to mesa_turno_json_1155;

create or replace function app.mesa_cirugia_json(p public.programaciones_quirofano, p_ver boolean) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  r jsonb := app.mesa_ref_de(p);
begin
  return app.mesa_cirugia_json_1155(p, p_ver) || jsonb_build_object(
    'subidaEn', case when r ->> 'id' is not null then app.ms_subida(r ->> 'tipo', (r ->> 'id')::uuid) end,
    'colocadaEn', p.colocada_en,
    'colocadaPor', (select x.nombre_completo from public.personal x where x.id = p.colocada_por and x.unidad_id = p.unidad_id));
end $$;
revoke all on function app.mesa_cirugia_json(public.programaciones_quirofano, boolean) from public, anon, authenticated, service_role;

-- El préstamo de un espacio, en la mesa: {id, servicioHospitalId (dueño), completo, tomado}.
create or replace function app.mesa_turno_json(s jsonb, p_sala uuid, p_fecha date, p_turno public.turno_quirurgico)
returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := (s ->> 'unidad')::uuid;
  t jsonb := app.mesa_turno_json_1155(s, p_sala, p_fecha, p_turno);
  ab jsonb := app.mesa_turno_abierto(v_unidad, p_sala, p_fecha, p_turno);
  v_esp jsonb := '[]'::jsonb;
  e jsonb;
  k public.mesa_prestamos;
begin
  for e in select x from jsonb_array_elements(t -> 'espacios') x loop
    k := app.ms_prestamo_en(v_unidad, p_sala, p_fecha, p_turno, (e ->> 'espacio')::integer);
    if k.id is not null then
      e := e || jsonb_build_object('prestamo', jsonb_build_object('id', k.id, 'servicioHospitalId', k.servicio_hospital_id,
                                                                  'completo', k.turno_completo,
                                                                  'tomado', k.tomado_en is not null));
      -- Un préstamo libre no es un bloqueo (es un «+» de la mesa que reserva su tiempo de sala).
      if k.tomado_en is null and e -> 'bloqueo' ->> 'programacionId' = k.id::text then
        e := e || jsonb_build_object('bloqueo', null);
      end if;
    else
      e := e || jsonb_build_object('prestamo', null);
    end if;
    v_esp := v_esp || e;
  end loop;
  return t || jsonb_build_object('espacios', v_esp, 'propiaDe', ab -> 'propia',
                                 'ofrecido', coalesce((ab ->> 'ofrece')::boolean, false),
                                 'ofrecidoAbierto', coalesce((ab ->> 'ofrecido_abierto')::boolean, false),
                                 'prestados', coalesce((select jsonb_agg(jsonb_build_object('espacio', (x ->> 'espacio')::integer,
                                                                                            'completo', (x ->> 'completo')::boolean,
                                                                                            'tomado', (x ->> 'tomado')::boolean))
                                                          from jsonb_array_elements(ab -> 'prestados') x), '[]'::jsonb));
end $$;
revoke all on function app.mesa_turno_json(jsonb, uuid, date, public.turno_quirurgico) from public, anon, authenticated, service_role;

-- ── 2. Piezas de «Mi servicio» ──────────────────────────────────────────────────────────────────
-- Una programación del servicio en «Mi servicio» (CirugiaMs).
create or replace function app.ms_cirugia_json(p public.programaciones_quirofano, p_ver boolean) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j jsonb := app.mesa_cirugia_json(p, p_ver);
  c public.cirugias;
  e public.estancias;
begin
  select * into c from public.cirugias x where x.id = p.cirugia_id;
  select * into e from public.estancias x where x.id = c.estancia_id;
  return j || jsonb_build_object(
    'cirugiaId', p.cirugia_id,
    'estadoChip', case
                    when p.liberada_motivo = 'suspendida' or (p.liberada_en is not null and c.estado = 'suspendida') then 'suspendida'
                    when p.liberada_motivo = 'cancelada' or (p.liberada_en is not null and c.estado = 'cancelada') then 'cancelada'
                    when c.estado = 'realizada' then 'operada'
                    else 'programada' end,
    'origenCola', case when exists (select from public.cirugia_urgencias u where u.cirugia_id = c.id and u.servicio_id = c.servicio_id)
                       then 'urgencia' when c.estancia_id is not null then 'piso' else 'externa' end,
    'cama', e.cama,
    'sinCodigo', c.id is not null and (c.procedimiento_planeado_cie9 is null or c.diagnostico_cie10 is null),
    'protocoloIncompleto', coalesce(j -> 'protocolo' -> 'falta', '[]'::jsonb),
    'hojaImpresa', exists (select from public.impresos_quirofano i
                            where i.servicio_id = p.servicio_id and i.tipo = 'hoja_quirurgica' and i.cirugia_id = c.id),
    'publicada', exists (select from public.publicaciones_dia d where d.servicio_id = p.servicio_id and d.fecha = p.fecha));
end $$;
revoke all on function app.ms_cirugia_json(public.programaciones_quirofano, boolean) from public, anon, authenticated, service_role;

-- Un préstamo en «Mi servicio» (PrestamoMs).
create or replace function app.ms_prestamo_json(k public.mesa_prestamos, p_sh uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.programaciones_quirofano;
  j jsonb;
begin
  if k.id is null then
    return null;
  end if;
  if k.tomado_programacion_id is not null then
    select * into p from public.programaciones_quirofano x where x.id = k.tomado_programacion_id and x.unidad_id = k.unidad_id;
    j := app.mesa_cirugia_json(p, p.servicio_hospital_id is not distinct from p_sh);
  end if;
  return jsonb_build_object(
    'id', k.id, 'version', k.version, 'salaId', k.sala_id, 'fecha', k.fecha, 'turno', k.turno, 'espacio', k.espacio,
    'turnoCompleto', k.turno_completo, 'prestadoEn', k.prestado_en,
    'prestadoPor', (select x.nombre_completo from public.personal x where x.id = k.prestado_por and x.unidad_id = k.unidad_id),
    'tomado', case when p.id is not null then jsonb_build_object(
                'servicioHospitalId', p.servicio_hospital_id,
                'cirugia', jsonb_build_object('paciente', j -> 'paciente', 'codigo', j -> 'codigo',
                                              'complemento', j -> 'complemento', 'inicio', p.inicio, 'fin', p.fin),
                'apartadoEn', p.colocada_en,
                'apartadoPor', (select x.nombre_completo from public.personal x where x.id = p.colocada_por and x.unidad_id = p.unidad_id))
              end);
end $$;
revoke all on function app.ms_prestamo_json(public.mesa_prestamos, uuid) from public, anon, authenticated, service_role;

-- Un turno de una sala propia (TurnoMs). s: {unidad, sh, servicio, moderador: false}.
create or replace function app.ms_turno_json(s jsonb, p_sala uuid, p_fecha date, p_turno public.turno_quirurgico)
returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := (s ->> 'unidad')::uuid;
  v_sh uuid := (s ->> 'sh')::uuid;
  t jsonb := app.mesa_turno_json(s, p_sala, p_fecha, p_turno);
  ab jsonb := app.mesa_turno_abierto(v_unidad, p_sala, p_fecha, p_turno);
  v_esp jsonb := '[]'::jsonb;
  e jsonb;
  p public.programaciones_quirofano;
begin
  for e in select x from jsonb_array_elements(t -> 'espacios') x loop
    p := null;
    if e -> 'cirugia' ->> 'programacionId' is not null then
      select * into p from public.programaciones_quirofano x
       where x.id = (e -> 'cirugia' ->> 'programacionId')::uuid and x.unidad_id = v_unidad;
    end if;
    v_esp := v_esp || (e || jsonb_build_object(
      'cirugia', case when p.id is not null then app.ms_cirugia_json(p, p.servicio_hospital_id is not distinct from v_sh) end,
      'prestamo', case when e -> 'prestamo' is not null and e -> 'prestamo' <> 'null'::jsonb
                       then app.ms_prestamo_json(app.ms_prestamo_en(v_unidad, p_sala, p_fecha, p_turno, (e ->> 'espacio')::integer), v_sh)
                  end));
  end loop;
  return t || jsonb_build_object(
    'espacios', v_esp,
    'ofrece', coalesce((ab ->> 'ofrece')::boolean, false),
    'cerrado', ab ->> 'asignacion' = 'cerrada',
    -- Suspendidas y canceladas de hoy y días pasados, junto a su turno (no ocupan ni suman).
    'noRealizadas', coalesce((select jsonb_agg(app.ms_cirugia_json(x, true) order by x.inicio, x.id)
                                from public.programaciones_quirofano x
                               where x.unidad_id = v_unidad and x.sala_id = p_sala and x.fecha = p_fecha
                                 and x.turno = p_turno and x.servicio_id = (s ->> 'servicio')::uuid
                                 and x.cirugia_id is not null and x.liberada_motivo in ('suspendida', 'cancelada')
                                 and x.fecha <= app.hoy_de_la_unidad(v_unidad)), '[]'::jsonb));
end $$;
revoke all on function app.ms_turno_json(jsonb, uuid, date, public.turno_quirurgico) from public, anon, authenticated, service_role;

-- La sesión de lectura de «Mi servicio»: {unidad, servicio, sh, moderador: false, rol, puede}.
create or replace function app.ms_sesion_json() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.ms_contexto();
begin
  return c || jsonb_build_object('moderador', false, 'rol', case when (c ->> 'puede')::boolean then 'jefe' else 'lector' end);
end $$;
revoke all on function app.ms_sesion_json() from public, anon, authenticated, service_role;

-- ── 3. La semana ────────────────────────────────────────────────────────────────────────────────
create or replace function app.ms_semana(p_lunes date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s jsonb := app.ms_sesion_json();
  v_unidad uuid := (s ->> 'unidad')::uuid;
  v_servicio uuid := (s ->> 'servicio')::uuid;
  v_sh uuid := (s ->> 'sh')::uuid;
  v_fin date := p_lunes + 6;
  c public.colegiada_ciclos;
  v_fase text := 'sin_ciclo';
  v_reglas record;
  v_turnos jsonb := '[]'::jsonb;
  t record;
begin
  if p_lunes is null or extract(isodow from p_lunes) <> 1 then
    raise exception 'La semana empieza en lunes' using errcode = '22023';
  end if;
  select * into c from public.colegiada_ciclos x
   where x.unidad_id = v_unidad and x.rango && daterange(p_lunes, p_lunes + 7)
   order by x.semana, x.junta_en limit 1;
  if c.id is not null then
    v_fase := app.fase_ciclo(c.carga_desde, c.junta_en, c.limite_en, c.cerrada_en, app.colegiada_pausada(v_unidad), now());
  end if;
  select * into v_reglas from app.mesa_reglas(v_unidad);
  if v_sh is not null then
    for t in select x.sala_id, x.fecha, x.turno from app.tramos_de_la_unidad(v_unidad, p_lunes, v_fin) x
              where app.sala_propia_de(v_unidad, x.sala_id) = v_sh loop
      v_turnos := v_turnos || app.ms_turno_json(s, t.sala_id, t.fecha, t.turno);
    end loop;
  end if;
  return jsonb_build_object(
    'lunes', p_lunes,
    'dias', (select jsonb_agg(p_lunes + i order by i) from generate_series(0, 6) i),
    'hoy', app.hoy_de_la_unidad(v_unidad),
    'zona', app.zona_horaria_unidad(v_unidad),
    'servicio', (select x from jsonb_array_elements(app.mesa_servicios_json(v_unidad)) x where x ->> 'id' = v_sh::text),
    'reglas', jsonb_build_object('espaciosPorTurno', v_reglas.n, 'extraSiSobranMin', v_reglas.umbral,
                                 'tiempoSalaMin', app.ms_tiempo_sala(v_unidad)),
    'salas', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'nombre', x.nombre, 'orden', x.orden,
                                                           'ofreceLibres', x.ofrece_libres)
                                        order by x.orden, x.nombre, x.id)
                         from public.salas x
                        where x.unidad_id = v_unidad and x.quitada_en is null and v_sh is not null
                          and app.sala_propia_de(v_unidad, x.id) = v_sh), '[]'::jsonb),
    'turnos', v_turnos,
    -- Lo del servicio en salas de la colegiada: solo lectura.
    'franjaColegiada', coalesce((select jsonb_agg(jsonb_build_object(
                                   'programacionId', p.id, 'salaNombre', sa.nombre, 'fecha', p.fecha, 'turno', p.turno,
                                   'inicio', p.inicio, 'fin', p.fin, 'paciente', j -> 'paciente',
                                   'complemento', j -> 'complemento', 'estado', j -> 'estado',
                                   'apartadaEn', p.colocada_en, 'apartadaPor', j -> 'colocadaPor')
                                   order by p.fecha, p.inicio, p.id)
                                  from public.programaciones_quirofano p
                                  join public.salas sa on sa.id = p.sala_id and sa.unidad_id = p.unidad_id
                                  cross join lateral app.mesa_cirugia_json(p, true) j
                                 where p.unidad_id = v_unidad and p.servicio_id = v_servicio and p.cirugia_id is not null
                                   and p.liberada_en is null and p.fecha between p_lunes and v_fin
                                   and app.sala_propia_de(v_unidad, p.sala_id) is distinct from v_sh), '[]'::jsonb),
    'fueraDeTurno', coalesce((select jsonb_agg(app.ms_cirugia_json(p, true) order by p.fecha, p.inicio)
                                from public.programaciones_quirofano p
                               where p.unidad_id = v_unidad and p.servicio_id = v_servicio and p.cirugia_id is not null
                                 and p.liberada_en is null and p.espacio is null and p.fecha between p_lunes and v_fin
                                 and app.sala_propia_de(v_unidad, p.sala_id) = v_sh), '[]'::jsonb),
    'festivos', (select coalesce(jsonb_object_agg(f.fecha, f.nombre), '{}'::jsonb)
                   from app.festivos_de_unidad(v_unidad, p_lunes, v_fin) f),
    'publicados', (select coalesce(jsonb_object_agg(z.fecha, z.en), '{}'::jsonb)
                     from (select d.fecha, max(d.publicada_en) as en from public.publicaciones_dia d
                            where d.servicio_id = v_servicio and d.unidad_id = v_unidad
                              and d.fecha between p_lunes and v_fin group by d.fecha) z),
    'faseJunta', v_fase,
    'puedeProgramar', coalesce((s ->> 'puede')::boolean, false),
    'generadoEn', now());
end $$;

-- ── 4. El mes ───────────────────────────────────────────────────────────────────────────────────
create or replace function app.ms_mes(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s jsonb := app.ms_sesion_json();
  v_unidad uuid := (s ->> 'unidad')::uuid;
  v_servicio uuid := (s ->> 'servicio')::uuid;
  v_sh uuid := (s ->> 'sh')::uuid;
  v_desde date;
  v_hasta date;
  v_n integer;
  d date;
  t record;
  h jsonb;
  v_libres integer;
  out jsonb := '[]'::jsonb;
begin
  if p_mes is null then
    raise exception 'Elige el mes' using errcode = '22023';
  end if;
  v_desde := date_trunc('month', p_mes)::date;
  v_hasta := (date_trunc('month', p_mes) + interval '1 month - 1 day')::date;
  v_n := (select x.n from app.mesa_reglas(v_unidad) x);
  for d in select x::date from generate_series(v_desde, v_hasta, interval '1 day') x loop
    v_libres := 0;
    if v_sh is not null then
      for t in select x.sala_id, x.turno from app.tramos_de_la_unidad(v_unidad, d, d) x
                where x.asignacion in ('servicio', 'colegiada') and app.sala_propia_de(v_unidad, x.sala_id) = v_sh loop
        h := app.mesa_horas(v_unidad, t.sala_id, d, t.turno, null);
        if not (h ->> 'completo')::boolean then
          v_libres := v_libres + (select count(*) from generate_series(1, v_n) e where not ((h -> 'ocupados') @> to_jsonb(e)))::integer
                      + case when h ->> 'extra_libre' is not null then 1 else 0 end;
        end if;
      end loop;
    end if;
    out := out || jsonb_build_object(
      'fecha', d,
      'cirugias', (select count(*) from public.programaciones_quirofano p
                    where p.unidad_id = v_unidad and p.servicio_id = v_servicio and p.cirugia_id is not null
                      and p.fecha = d and p.liberada_en is null and app.sala_propia_de(v_unidad, p.sala_id) = v_sh),
      'libres', v_libres,
      'festivo', app.ms_festivo(v_unidad, d),
      'publicado', exists (select from public.publicaciones_dia x
                            where x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.fecha = d));
  end loop;
  return out;
end $$;

-- ── 5. La cola «Por programar» ──────────────────────────────────────────────────────────────────
create or replace function app.ms_material(p_requiere boolean, p_solicitado boolean, p_estado text) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case when not coalesce(p_requiere, false) then 'no_requiere'
              when p_estado = 'confirmado' then 'confirmado'
              when coalesce(p_solicitado, false) then 'pedido'
              else 'falta_pedir' end
$$;
revoke all on function app.ms_material(boolean, boolean, text) from public, anon, authenticated, service_role;

create or replace function app.ms_cola() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s jsonb := app.ms_sesion_json();
  v_unidad uuid := (s ->> 'unidad')::uuid;
  v_hoy date := app.hoy_de_la_unidad(v_unidad);
  x jsonb;
  e public.estancias;
  j jsonb;
  m jsonb;
  v_ref jsonb;
  v_piso jsonb := '[]'::jsonb;
  v_externa jsonb := '[]'::jsonb;
  v_susp jsonb := '[]'::jsonb;
  r record;
begin
  -- Piso (0980): por paciente.
  for x in select y from jsonb_array_elements(app.cola_piso()) with ordinality z (y, o) order by o loop
    select * into e from public.estancias y where y.id = (x ->> 'estancia_id')::uuid and y.unidad_id = v_unidad;
    j := app.protocolo_juicio(e, app.semaforo_prequirurgico(e));
    m := app.material_de_estancia(e);
    v_piso := v_piso || jsonb_build_object(
      'ref', jsonb_build_object('tipo', 'estancia', 'id', e.id), 'version', (x ->> 'version')::integer, 'cola', 'piso',
      'paciente', app.mesa_paciente_json(x ->> 'paciente', (x ->> 'edad')::integer, x ->> 'nss', true),
      'cama', x -> 'cama', 'diasEstancia', x -> 'dias_estancia',
      'codigo', nullif(x ->> 'procedimiento_cie9', ''), 'complemento', coalesce(x ->> 'procedimiento', ''),
      'duracionMin', (select d.duracion_min from public.mesa_cirugia_datos d
                       where d.unidad_id = v_unidad and d.ref_tipo = 'estancia' and d.ref_id = e.id),
      'duracionSugeridaMin', app.ms_duracion_sugerida(v_unidad, 'estancia', e.id),
      'protocolo', app.mesa_protocolo_json(app.mesa_protocolo(v_unidad, 'estancia', e.id)),
      'detenido', case when x -> 'detenido' is not null and x -> 'detenido' <> 'null'::jsonb
                       then jsonb_build_object('titulo', x -> 'detenido' ->> 'titulo', 'detalle', x -> 'detenido' ->> 'detalle') end,
      'sinProtocolo', case when x -> 'sin_protocolo' is not null and x -> 'sin_protocolo' <> 'null'::jsonb
                           then jsonb_build_object('motivo', x -> 'sin_protocolo' ->> 'motivo',
                                                   'falta', coalesce(x -> 'sin_protocolo' -> 'falta', '[]'::jsonb)) end,
      'labsAlterados', j ? 'labs_alterados',
      'material', app.ms_material((m ->> 'requiere')::boolean, (m ->> 'solicitado')::boolean, m ->> 'estado'),
      'sinCodigo', coalesce(x ->> 'procedimiento_cie9', '') = '' or coalesce(x ->> 'diagnostico_cie10', '') = '',
      'incapacidad', null, 'esperaDias', null, 'posicion', x -> 'posicion',
      'subidaEn', app.ms_subida('estancia', e.id), 'urgente', false);
  end loop;
  -- Consulta externa (0904): las cirugías en cola, en su orden.
  for r in select y.* from app.cola_externa() y loop
    v_externa := v_externa || jsonb_build_object(
      'ref', jsonb_build_object('tipo', 'cirugia', 'id', r.id), 'version', r.version, 'cola', 'externa',
      'paciente', app.mesa_paciente_json(r.paciente, r.edad, r.nss, true),
      'cama', null, 'diasEstancia', null,
      'codigo', r.procedimiento_cie9, 'complemento', coalesce(r.procedimiento, ''),
      'duracionMin', (select d.duracion_min from public.mesa_cirugia_datos d
                       where d.unidad_id = v_unidad and d.ref_tipo = 'cirugia' and d.ref_id = r.id),
      'duracionSugeridaMin', app.ms_duracion_sugerida(v_unidad, 'cirugia', r.id),
      'protocolo', app.mesa_protocolo_json(app.mesa_protocolo(v_unidad, 'cirugia', r.id)),
      'detenido', null, 'sinProtocolo', null, 'labsAlterados', false,
      'material', app.ms_material(r.requiere_material, r.material_estado is not null, r.material_estado::text),
      'sinCodigo', r.procedimiento_cie9 is null,
      'incapacidad', r.incapacidad_tipo, 'esperaDias', r.espera_dias_habiles, 'posicion', r.posicion,
      'subidaEn', app.ms_subida('cirugia', r.id), 'urgente', coalesce(r.prioritaria, false));
  end loop;
  -- Suspendidas por reprogramar (0941).
  for x in select y from jsonb_array_elements(app.cola_suspendidas()) with ordinality z (y, o) order by o loop
    v_ref := jsonb_build_object('tipo', 'cirugia', 'id', x ->> 'cirugia_id');
    v_susp := v_susp || jsonb_build_object(
      'ref', v_ref, 'version', (x ->> 'version')::integer, 'cola', 'suspendidas',
      'paciente', app.mesa_paciente_json(x ->> 'paciente', (x ->> 'edad')::integer, x ->> 'nss', true),
      'cama', x -> 'cama', 'diasEstancia', x -> 'dias_estancia',
      'codigo', nullif(x ->> 'procedimiento_cie9', ''), 'complemento', coalesce(x ->> 'procedimiento', ''),
      'duracionMin', x -> 'duracion_min',
      'duracionSugeridaMin', coalesce((x ->> 'duracion_min')::integer,
                                      app.ms_duracion_sugerida(v_unidad, 'cirugia', (x ->> 'cirugia_id')::uuid)),
      'protocolo', app.mesa_protocolo_json(app.mesa_protocolo(v_unidad, 'cirugia', (x ->> 'cirugia_id')::uuid)),
      'detenido', case when not coalesce((x -> 'suspension' ->> 'reprogramable')::boolean, true)
                       then jsonb_build_object('titulo', 'Detenido', 'detalle', x -> 'suspension' ->> 'motivo') end,
      'sinProtocolo', null, 'labsAlterados', false,
      'material', case when x -> 'material' is null or x -> 'material' = 'null'::jsonb then 'no_requiere'
                       when x -> 'material' ->> 'estado' = 'confirmado' then 'confirmado' else 'pedido' end,
      'sinCodigo', coalesce(x ->> 'procedimiento_cie9', '') = '' or coalesce(x ->> 'diagnostico_cie10', '') = '',
      'incapacidad', null, 'esperaDias', null, 'posicion', null,
      'subidaEn', app.ms_subida('cirugia', (x ->> 'cirugia_id')::uuid), 'urgente', false);
  end loop;
  return jsonb_build_object('piso', v_piso, 'externa', v_externa, 'suspendidas', v_susp);
end $$;

-- ── 6. app.tablero_servicio (1141), mismas claves, regla nueva de sala propia ───────────────────
create or replace function app.tablero_servicio(p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.quirofano_exigir_servicio();
  v_unidad uuid := app.unidad_quirofano();
  v_propio uuid := app.servicio_hospital_propio();
  v_zona text := app.zona_horaria_unidad(v_unidad);
begin
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_hasta - p_desde > 62 then
    raise exception 'Rango de fechas no válido' using errcode = '22023';
  end if;
  return jsonb_build_object(
    'hoy', app.hoy_de_la_unidad(v_unidad),
    'zona', v_zona,
    'desde', p_desde, 'hasta', p_hasta,
    'servicio', (select s.nombre from public.servicios s where s.id = v_servicio),
    'servicio_hospital', (select jsonb_build_object('id', h.id, 'abreviatura', h.abreviatura, 'color', h.color)
                            from public.servicios_hospital h where h.id = v_propio),
    'estrenado', exists (select from public.quirofano_unidad q where q.unidad_id = v_unidad),
    'puede_programar', coalesce(app.es_jefe(), false) and v_propio is not null,
    -- 1204: la preparación de 45 min desaparece (el tiempo de sala incluye el aseo).
    'preparacion_min', 0,
    'turnos', (select coalesce(jsonb_agg(jsonb_build_object(
                  'turno', t.turno,
                  'inicio', lpad((t.ini / 60)::text, 2, '0') || ':' || lpad((t.ini % 60)::text, 2, '0'),
                  'fin', lpad(((t.fin % 1440) / 60)::text, 2, '0') || ':' || lpad((t.fin % 60)::text, 2, '0'))
                  order by t.turno), '[]') from app.quirofano_turnos_minutos(v_unidad) t),
    -- 1204: las salas propias (chips de un solo servicio: el de la sesión).
    'salas', (select coalesce(jsonb_agg(jsonb_build_object(
                  'id', s.id, 'nombre', s.nombre, 'orden', s.orden, 'turnos', to_jsonb(s.turnos),
                  'fin_de_semana', s.opera_fin_de_semana) order by s.orden, s.nombre, s.id), '[]')
                from public.salas s
               where s.unidad_id = v_unidad and s.quitada_en is null and v_propio is not null
                 and app.sala_propia_de(v_unidad, s.id) = v_propio),
    -- 1204: los turnos que abren las salas propias.
    'tramos', (select coalesce(jsonb_agg(jsonb_build_object('sala_id', t.sala_id, 'fecha', t.fecha, 'turno', t.turno)
                                         order by t.fecha, t.sala_id, t.turno), '[]')
                 from app.tramos_de_la_unidad(v_unidad, p_desde, p_hasta) t
                where v_propio is not null and t.asignacion in ('servicio', 'colegiada')
                  and app.sala_propia_de(v_unidad, t.sala_id) = v_propio),
    'cerrados', (select coalesce(jsonb_object_agg(x.fecha, x.motivo), '{}')
                   from (select e.fecha, min(coalesce(e.motivo, 'Sin quirófano')) as motivo
                           from public.sala_excepciones e
                          where e.unidad_id = v_unidad and e.anulada_en is null and e.asignacion = 'cerrada'
                            and e.turno is null and e.fecha between p_desde and p_hasta
                          group by e.fecha) x),
    'festivos', (select coalesce(jsonb_object_agg(f.fecha, f.nombre), '{}')
                   from app.festivos_de_unidad(v_unidad, p_desde, p_hasta) f),
    'no_realizadas', (select coalesce(jsonb_agg(app.quirofano_cirugia_vista(p, v_propio) || jsonb_build_object(
                        'sala_propia', v_propio is not null and app.sala_propia_de(v_unidad, p.sala_id) is not distinct from v_propio,
                        'estado', x.tipo, 'no_realizada', jsonb_build_object(
                        'tipo', x.tipo, 'causa', x.causa, 'causa_texto', app.causa_con_grupo(x.causa),
                        'detalle', x.detalle, 'que_falta', x.que_falta,
                        'quien', (select y.nombre_completo from public.personal y where y.id = x.registrada_por),
                        'cuando', x.registrada_en, 'cirugia_id', x.cirugia_id,
                        'reprogramable', x.tipo = 'suspendida' and x.resuelta_en is null))
                        order by p.inicio, p.id), '[]')
                        from public.cirugia_suspensiones x
                        join public.programaciones_quirofano p on p.id = x.programacion_id and p.servicio_id = x.servicio_id
                       where x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.anulada_en is null
                         and p.unidad_id = v_unidad and p.liberada_en is not null and p.cirugia_id is not null
                         and p.fecha between p_desde - 1 and p_hasta + 1
                         and p.fecha <= app.hoy_de_la_unidad(v_unidad)),
    'cirugias', (select coalesce(jsonb_agg(app.quirofano_cirugia_vista(p, v_propio) || jsonb_build_object(
                    'sala_propia', v_propio is not null and app.sala_propia_de(v_unidad, p.sala_id) is not distinct from v_propio)
                    order by p.inicio, p.id), '[]')
                   from public.programaciones_quirofano p
                  where p.servicio_id = v_servicio and p.unidad_id = v_unidad and p.liberada_en is null
                    and p.cirugia_id is not null and p.fecha between p_desde - 1 and p_hasta + 1),
    'cirujanos', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'nombre', x.nombre_completo)
                                            order by (x.tipo = 'jefe') desc, x.nombre_completo), '[]')
                    from public.personal x
                   where x.servicio_id = v_servicio and x.activo and x.tipo in ('jefe', 'medico_base')),
    'ausencias', (select coalesce(jsonb_agg(jsonb_build_object('personal_id', a.personal_id, 'desde', a.desde,
                                                               'hasta', a.hasta, 'tipo', a.tipo)), '[]')
                    from public.ausentismos a
                   where a.servicio_id = v_servicio and a.anulado_en is null
                     and a.desde <= p_hasta and a.hasta >= p_desde));
end $$;
revoke all on function app.tablero_servicio(date, date) from public, anon, authenticated, service_role;
grant execute on function app.tablero_servicio(date, date) to authenticated;

-- ── 7. Las salas del día (publicar y hoja del día) ──────────────────────────────────────────────
create or replace function app.salas_del_dia(p_unidad uuid, p_fecha date, p_propio uuid, p_cirugias jsonb) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'nombre', s.nombre, 'orden', s.orden,
                                               'turnos', to_jsonb(s.turnos))
                            order by s.orden, s.nombre, s.id), '[]')
    from public.salas s
   where s.unidad_id = p_unidad
     and ((s.quitada_en is null and p_propio is not null and app.sala_propia_de(p_unidad, s.id) = p_propio)
          or s.id in (select (e ->> 'sala_id')::uuid from jsonb_array_elements(p_cirugias) e))
$$;
revoke all on function app.salas_del_dia(uuid, date, uuid, jsonb) from public, anon, authenticated, service_role;

-- ── 8. Permisos ─────────────────────────────────────────────────────────────────────────────────
do $$
declare
  f text;
begin
  foreach f in array array['app.ms_semana(date)', 'app.ms_mes(date)', 'app.ms_cola()'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
