-- 1201 · «Mi servicio» por bloques (S0): el cálculo compartido con la mesa (miservicio-decisiones.md
-- §2, §3, §4, §7–§9; miservicio-plan.md §3.3). Todo interno (sin grant).
--
--  · app.sala_propia_de(unidad, sala): el único servicio de los chips de la sala (lista de uno);
--    nulo = sala de la colegiada («Todos» o dos o más). Nada se guarda aparte.
--  · app.ms_prestamo_en(…): el préstamo vivo de un espacio.
--  · app.mesa_filas_turno (misma firma): además de programaciones y bloqueos, cada préstamo vivo NO
--    tomado es una fila de tiempo de sala (quirofano_unidad.tiempo_sala_min; también el turno
--    completo prestado: decisiones M8 «suma = 120 reservados»). Lo tomado ya es una programación.
--    El id de esa fila es el del préstamo (es_bloqueo = true: la cadena lo cuenta, nadie lo recalcula).
--  · app.quirofano_turnos_minutos (misma firma): UN solo horario. Lee el horario en papel del
--    hospital, entre semana (mesa_horarios o el de fábrica). quirofano_turnos deja de leerse.
--  · app.mesa_turno_abierto (misma firma): + propia (uuid|null), propia_abrev, ofrece (sala propia
--    que ofrece sus libres), ofrecido_abierto (y la fase ya lo abre: en_sesion, congelada o cerrada),
--    prestados [{espacio, completo, tomado}]; solo_servicio_hospital_id := propia.
--  · app.mesa_no_permitido(abierto, sh, espacio, es_mod): la regla con sala propia (reemplaza a la de
--    dos argumentos; las llamadas de dos siguen valiendo por los valores por omisión):
--      cerrada → el motivo de siempre; sala propia: solo el espacio prestado libre o lo ofrecido
--      (abierto por la fase); el dueño, «Tu sala propia se programa en Mi servicio»; colegiada: chips.
--  · app.mesa_lugar (misma firma): se quita la rama del «propio tramo» (el jefe ya no aparta directo en
--    la mesa: lo propio se hace en «Mi servicio»). Fases como siempre.
--
-- Varias unidades: cada función recibe la unidad que su llamador ya tomó de la sesión y filtra por ella.

-- ── 1. Sala propia ──────────────────────────────────────────────────────────────────────────────
create or replace function app.sala_propia_de(p_unidad uuid, p_sala uuid) returns uuid
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case when s.admite = 'lista' and cardinality(a.l) = 1 then a.l[1] end
    from public.salas s
    cross join lateral (
      select coalesce(array_agg(p.servicio_hospital_id), '{}') as l
        from public.sala_servicios_permitidos p
        join public.servicios_hospital h on h.id = p.servicio_hospital_id and h.unidad_id = p.unidad_id
                                        and h.quitado_en is null
       where p.unidad_id = s.unidad_id and p.sala_id = s.id and p.anulado_en is null) a
   where s.id = p_sala and s.unidad_id = p_unidad and s.quitada_en is null
$$;
revoke all on function app.sala_propia_de(uuid, uuid) from public, anon, authenticated, service_role;

-- Tiempo de sala de fábrica de la unidad (lo que reserva un préstamo y prellena la duración).
create or replace function app.ms_tiempo_sala(p_unidad uuid) returns integer
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((select q.tiempo_sala_min from public.quirofano_unidad q where q.unidad_id = p_unidad), 120)::integer
$$;
revoke all on function app.ms_tiempo_sala(uuid) from public, anon, authenticated, service_role;

-- El préstamo vivo (no recuperado) de un espacio, tomado o no.
create or replace function app.ms_prestamo_en(p_unidad uuid, p_sala uuid, p_fecha date, p_turno public.turno_quirurgico,
                                              p_espacio integer) returns public.mesa_prestamos
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select x.* from public.mesa_prestamos x
   where x.unidad_id = p_unidad and x.sala_id = p_sala and x.fecha = p_fecha and x.turno = p_turno
     and x.espacio = p_espacio and x.recuperado_en is null
$$;
revoke all on function app.ms_prestamo_en(uuid, uuid, date, public.turno_quirurgico, integer)
  from public, anon, authenticated, service_role;

-- ── 2. Lo vivo del turno: + préstamos libres ────────────────────────────────────────────────────
create or replace function app.mesa_filas_turno(p_unidad uuid, p_sala uuid, p_fecha date, p_turno public.turno_quirurgico,
                                                p_excluir uuid default null)
returns table (espacio smallint, duracion_min integer, turno_completo boolean, hora_fija boolean,
               inicio_min integer, fin_min integer, programacion_id uuid, es_bloqueo boolean)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select x.espacio, (extract(epoch from x.fin - x.inicio) / 60)::integer, x.turno_completo, x.hora_fija,
         app.mesa_minuto_de(p_unidad, p_fecha, x.inicio), app.mesa_minuto_de(p_unidad, p_fecha, x.fin), x.id, false
    from public.programaciones_quirofano x
   where x.unidad_id = p_unidad and x.sala_id = p_sala and x.fecha = p_fecha and x.turno = p_turno
     and x.liberada_en is null and x.espacio is not null
     and (p_excluir is null or x.id <> p_excluir)
  union all
  select b.espacio, b.duracion_min, b.turno_completo, false, null, null, b.programacion_id, true
    from public.mesa_bloqueos b
   where b.unidad_id = p_unidad and b.sala_id = p_sala and b.fecha = p_fecha and b.turno = p_turno
     and b.liberado_en is null
  union all
  -- 1201: el préstamo libre reserva el tiempo de sala de fábrica en su espacio.
  select r.espacio, app.ms_tiempo_sala(p_unidad), r.turno_completo, false, null, null, r.id, true
    from public.mesa_prestamos r
   where r.unidad_id = p_unidad and r.sala_id = p_sala and r.fecha = p_fecha and r.turno = p_turno
     and r.recuperado_en is null and r.tomado_en is null
     and (p_excluir is null or r.id <> p_excluir)
$$;
revoke all on function app.mesa_filas_turno(uuid, uuid, date, public.turno_quirurgico, uuid)
  from public, anon, authenticated, service_role;

-- ── 3. Un solo horario: el papel del hospital, entre semana ─────────────────────────────────────
-- Misma firma que 0901. Lo usan ubicar el turno de una hora (Mi servicio por horas, publicar, hoja
-- del día) y el tablero. Supuesto 3: 07:30–08:00 ahora es matutino (papel de fábrica).
create or replace function app.quirofano_turnos_minutos(p_unidad uuid)
returns table (turno public.turno_quirurgico, ini integer, fin integer)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with t as (
    select h.turno, h.papel_inicio as inicio, h.papel_fin as fin
      from public.mesa_horarios h
     where h.unidad_id = p_unidad and h.sala_id is null and h.jornada = 'entre_semana' and h.anulado_en is null
    union all
    select f.turno, f.papel_inicio, f.papel_fin from app.mesa_horarios_de_fabrica() f
     where not exists (select from public.mesa_horarios h
                        where h.unidad_id = p_unidad and h.sala_id is null and h.jornada = 'entre_semana'
                          and h.anulado_en is null and h.turno = f.turno)
  )
  select t.turno,
         (extract(hour from t.inicio) * 60 + extract(minute from t.inicio))::integer,
         (extract(hour from t.fin) * 60 + extract(minute from t.fin))::integer
           + case when t.fin <= t.inicio then 1440 else 0 end
    from t
   order by t.turno
$$;
revoke all on function app.quirofano_turnos_minutos(uuid) from public, anon, authenticated, service_role;

-- «Primera hora» (lo que Piso lee en app.cirugia_programada_de): la primera del turno que empieza a la
-- hora de la primera cirugía del horario (08:00 de fábrica) o al inicio del papel. Con el papel de
-- fábrica (07:30) el texto de una de las 08:00 sigue siendo el mismo de antes. Misma firma que 0901.
create or replace function app.nombre_de_programacion(p public.programaciones_quirofano) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  u record;
  v_orden integer;
  v_ini integer;
  v_primera integer;
  v_hora text;
  v_texto text;
begin
  if p.id is null then
    return null;
  end if;
  select * into u from app.quirofano_ubicar(p.unidad_id, p.inicio);
  v_hora := to_char(p.inicio at time zone app.zona_horaria_unidad(p.unidad_id), 'HH24:MI');
  select count(*)::integer into v_orden from public.programaciones_quirofano x
   where x.sala_id = p.sala_id and x.unidad_id = p.unidad_id and x.fecha = p.fecha
     and x.turno is not distinct from p.turno and x.liberada_en is null and x.inicio < p.inicio;
  select t.ini into v_ini from app.quirofano_turnos_minutos(p.unidad_id) t where t.turno = p.turno;
  if p.turno is not null then
    select h.p into v_primera from app.mesa_horario(p.unidad_id, p.sala_id, p.fecha, p.turno) h;
  end if;
  v_texto := app.fecha_dia_mes(p.fecha) || ', ' || case
    when p.turno is null then 'fuera de turno, ' || v_hora
    when v_orden = 0 and (u.minuto = v_ini or u.minuto = v_primera) then 'turno ' || p.turno || ', primera hora'
    else 'turno ' || p.turno || ', ' || app.ordinal_femenino(v_orden) || ' cirugía, ' || v_hora end;
  return jsonb_build_object('fecha', p.fecha, 'turno', p.turno, 'orden', v_orden, 'inicio', p.inicio,
                            'texto', v_texto);
end $$;
revoke all on function app.nombre_de_programacion(public.programaciones_quirofano) from public, anon, authenticated, service_role;

-- ── 4. ¿Dónde se puede apartar? (con sala propia, préstamos y ofrecidos) ────────────────────────
--   → {abierto, asignacion, solo_servicio_hospital_id, permitidos, propia, propia_abrev, ofrece,
--      ofrecido_abierto, fase, prestados: [{espacio, completo, tomado, id}]}
create or replace function app.mesa_turno_abierto(p_unidad uuid, p_sala uuid, p_fecha date,
                                                  p_turno public.turno_quirurgico) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  t record;
  s public.salas;
  v_propia uuid;
  v_fase text;
begin
  select * into s from public.salas x where x.id = p_sala and x.unidad_id = p_unidad and x.quitada_en is null;
  if s.id is null then
    return jsonb_build_object('abierto', false, 'asignacion', 'sin_turno', 'solo_servicio_hospital_id', null,
                              'permitidos', null, 'propia', null, 'propia_abrev', null, 'ofrece', false,
                              'ofrecido_abierto', false, 'fase', null, 'prestados', '[]'::jsonb);
  end if;
  select * into t from app.tramos_de_la_unidad(p_unidad, p_fecha, p_fecha, p_sala) x where x.turno = p_turno;
  v_propia := app.sala_propia_de(p_unidad, p_sala);
  if v_propia is not null and s.ofrece_libres then
    v_fase := coalesce(app.colegiada_regla_carga(p_unidad, p_fecha, true) ->> 'fase', 'por_abrir');
  end if;
  return jsonb_build_object(
    'abierto', t.asignacion in ('servicio', 'colegiada'),
    'asignacion', t.asignacion,
    'solo_servicio_hospital_id', v_propia,
    'permitidos', case when s.admite = 'lista' then
                    to_jsonb(array(select a.servicio_hospital_id from public.sala_servicios_permitidos a
                                    where a.unidad_id = p_unidad and a.sala_id = p_sala and a.anulado_en is null
                                    order by a.servicio_hospital_id))
                  end,
    'propia', v_propia,
    'propia_abrev', (select h.abreviatura from public.servicios_hospital h where h.id = v_propia and h.unidad_id = p_unidad),
    'ofrece', v_propia is not null and s.ofrece_libres,
    'ofrecido_abierto', v_propia is not null and s.ofrece_libres and coalesce(v_fase in ('en_sesion', 'congelada', 'cerrada'), false),
    'fase', v_fase,
    'prestados', coalesce((select jsonb_agg(jsonb_build_object('espacio', r.espacio, 'completo', r.turno_completo,
                                                               'tomado', r.tomado_en is not null, 'id', r.id)
                                            order by r.espacio)
                             from public.mesa_prestamos r
                            where r.unidad_id = p_unidad and r.sala_id = p_sala and r.fecha = p_fecha
                              and r.turno = p_turno and r.recuperado_en is null), '[]'::jsonb));
end $$;
revoke all on function app.mesa_turno_abierto(uuid, uuid, date, public.turno_quirurgico) from public, anon, authenticated, service_role;

-- ¿Ese servicio del hospital puede ocupar ese turno (y ese espacio)? Nulo si sí; si no, el porqué.
-- Reemplaza a la de dos argumentos (1186): sin espacio, una sala propia solo la abre lo ofrecido.
drop function if exists app.mesa_no_permitido(jsonb, uuid);
create function app.mesa_no_permitido(p_abierto jsonb, p_servicio_hospital uuid, p_espacio integer default null,
                                      p_es_mod boolean default false) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case
    when not coalesce((p_abierto ->> 'abierto')::boolean, false) then
      case p_abierto ->> 'asignacion' when 'cerrada' then 'La sala está cerrada ese día'
                                      else 'La sala no opera en ese turno' end
    when p_abierto ->> 'propia' is not null then
      case
        when p_espacio is not null and exists (
               select from jsonb_array_elements(coalesce(p_abierto -> 'prestados', '[]'::jsonb)) x
                where (x ->> 'espacio')::integer = p_espacio and not coalesce((x ->> 'tomado')::boolean, false)) then null
        when coalesce((p_abierto ->> 'ofrecido_abierto')::boolean, false) then null
        when p_abierto ->> 'propia' = p_servicio_hospital::text then 'Tu sala propia se programa en Mi servicio'
        -- El mismo texto de los chips (1186): la sala no la usa ese servicio (salvo lo prestado u ofrecido).
        else 'Esa sala no la usa ese servicio'
      end
    when p_abierto -> 'permitidos' is not null and jsonb_typeof(p_abierto -> 'permitidos') = 'array'
         and not (p_abierto -> 'permitidos' ? p_servicio_hospital::text) then
      'Esa sala no la usa ese servicio'
  end
$$;
revoke all on function app.mesa_no_permitido(jsonb, uuid, integer, boolean) from public, anon, authenticated, service_role;

-- ── 5. El lugar según la fase, sin «propio tramo» ───────────────────────────────────────────────
--   → {ciclo_id, fase, propio (siempre false), estado, origen, autorizacion, aceptacion, extemporaneo}
create or replace function app.mesa_lugar(c jsonb, p_fecha date, p_abierto jsonb, p_sh uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_mod boolean := coalesce((c ->> 'moderador')::boolean, false);
  v_regla jsonb;
  v_fase text;
  v_ajeno boolean := v_mod and p_sh::text is distinct from c ->> 'sh';
begin
  if p_fecha < app.hoy_de_la_unidad(v_unidad) then
    raise exception 'Esa fecha ya pasó' using errcode = 'P0001', hint = 'pasado';
  end if;
  v_regla := app.colegiada_regla_carga(v_unidad, p_fecha, true);
  v_fase := coalesce(v_regla ->> 'fase', 'por_abrir');
  if not v_mod and c ->> 'rol' <> 'jefe' then
    raise exception 'Ves la mesa; no apartas lugares' using errcode = '42501';
  end if;
  if v_fase = 'carga' then
    return jsonb_build_object('ciclo_id', v_regla ->> 'ciclo_id', 'fase', v_fase, 'propio', false,
                              'estado', 'propuesta', 'origen', 'apartado', 'autorizacion', null, 'aceptacion', null,
                              'extemporaneo', false);
  end if;
  if v_fase in ('en_sesion', 'congelada') then
    if not v_mod then
      raise exception 'Durante la junta acomoda el moderador; tú aceptas o no lo que te propone'
        using errcode = 'P0001', hint = 'fase';
    end if;
    return jsonb_build_object('ciclo_id', v_regla ->> 'ciclo_id', 'fase', v_fase, 'propio', false,
                              'estado', 'propuesta', 'origen', 'junta', 'autorizacion', null,
                              'aceptacion', case when v_ajeno then 'pendiente' end, 'extemporaneo', false);
  end if;
  if v_fase = 'cerrada' then
    return jsonb_build_object('ciclo_id', v_regla ->> 'ciclo_id', 'fase', v_fase, 'propio', false,
                              'estado', case when v_mod then 'programada' else 'propuesta' end,
                              'origen', 'extemporaneo',
                              'autorizacion', case when v_mod then 'autorizada' else 'por_autorizar' end,
                              'aceptacion', null, 'extemporaneo', not v_mod);
  end if;
  raise exception '%', case when v_regla ->> 'ciclo_id' is null and v_fase = 'por_abrir'
                            then 'Esa semana todavía no se reparte en la colegiada'
                            else coalesce(app.colegiada_motivo_fase(v_fase::public.fase_ciclo), 'Ahora no se aparta') end
    using errcode = 'P0001', hint = 'fase';
end $$;
revoke all on function app.mesa_lugar(jsonb, date, jsonb, uuid) from public, anon, authenticated, service_role;
