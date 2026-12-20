-- 1220 · «Mi servicio» por bloques (S4): la sala propia, lo prestado y lo ofrecido en la mesa de la
-- colegiada (miservicio-decisiones.md §7–§9; miservicio-plan.md S4).
--
--  · app.mesa_no_permitido (misma firma): el DUEÑO va primero. En su sala propia el dueño no aparta en
--    la mesa ni siquiera lo que él mismo prestó u ofreció («Tu sala propia se programa en Mi servicio»:
--    lo recupera o lo programa ahí). Antes, un préstamo libre o un ofrecido abierto le dejaban apartar
--    su propia cirugía en su propia sala por la mesa (y en la junta cerrada, «por autorizar»).
--  · app.mesa_turno_json (misma firma, envoltura de 1204): un TURNO COMPLETO prestado y libre salía con
--    una «cirugía» vacía (todas sus llaves nulas) porque la lectura de 1155 buscaba una programación con
--    el id del préstamo; ahora sale sin cirugía. Cada préstamo de la mesa gana `reservaMin` (lo que
--    reserva en la cadena mientras nadie lo tome), para que la pantalla calcule igual que la base.
--  · app.ms_prestamo_json (misma firma, 1204): lo tomado gana `abreviatura` («Prestado a CG»).
--
-- La junta abierta (en_sesion / congelada) ya congela a los jefes en la base para apartar, mover,
-- liberar, cambiar el tiempo de sala y el turno completo (todas pasan por app.mesa_lugar, 1201); estas
-- piezas no cambian. Lo nuevo de S4 en eso es la pantalla (y las pruebas de 1220).
--
-- Varias unidades: sin cambios en quién lee; las funciones reciben la unidad que su llamador tomó de la
-- sesión y filtran por ella.

-- ── 1. Quién ocupa un espacio de una sala propia ────────────────────────────────────────────────
create or replace function app.mesa_no_permitido(p_abierto jsonb, p_servicio_hospital uuid, p_espacio integer default null,
                                                 p_es_mod boolean default false) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case
    when not coalesce((p_abierto ->> 'abierto')::boolean, false) then
      case p_abierto ->> 'asignacion' when 'cerrada' then 'La sala está cerrada ese día'
                                      else 'La sala no opera en ese turno' end
    when p_abierto ->> 'propia' is not null then
      case
        -- 1220: el dueño primero (lo suyo, prestado u ofrecido, se hace en «Mi servicio»).
        when p_abierto ->> 'propia' = p_servicio_hospital::text then 'Tu sala propia se programa en Mi servicio'
        when p_espacio is not null and exists (
               select from jsonb_array_elements(coalesce(p_abierto -> 'prestados', '[]'::jsonb)) x
                where (x ->> 'espacio')::integer = p_espacio and not coalesce((x ->> 'tomado')::boolean, false)) then null
        when coalesce((p_abierto ->> 'ofrecido_abierto')::boolean, false) then null
        -- El mismo texto de los chips (1186): la sala no la usa ese servicio (salvo lo prestado u ofrecido).
        else 'Esa sala no la usa ese servicio'
      end
    when p_abierto -> 'permitidos' is not null and jsonb_typeof(p_abierto -> 'permitidos') = 'array'
         and not (p_abierto -> 'permitidos' ? p_servicio_hospital::text) then
      'Esa sala no la usa ese servicio'
  end
$$;
revoke all on function app.mesa_no_permitido(jsonb, uuid, integer, boolean) from public, anon, authenticated, service_role;

-- ── 2. La lectura del turno en la mesa ──────────────────────────────────────────────────────────
-- Misma firma y forma que 1204; el préstamo gana `reservaMin` y el turno completo prestado libre ya
-- no trae una cirugía vacía.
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
  v_reserva integer;
begin
  for e in select x from jsonb_array_elements(t -> 'espacios') x loop
    -- 1220: una «cirugía» sin programación (la fila del préstamo en un turno completo) no es cirugía.
    if jsonb_typeof(e -> 'cirugia') = 'object' and e -> 'cirugia' ->> 'programacionId' is null then
      e := e || jsonb_build_object('cirugia', null);
    end if;
    k := app.ms_prestamo_en(v_unidad, p_sala, p_fecha, p_turno, (e ->> 'espacio')::integer);
    if k.id is not null then
      v_reserva := case when k.tomado_en is null
                        then coalesce((e -> 'bloqueo' ->> 'duracionMin')::integer, app.ms_tiempo_sala(v_unidad)) end;
      e := e || jsonb_build_object('prestamo', jsonb_build_object('id', k.id, 'servicioHospitalId', k.servicio_hospital_id,
                                                                  'completo', k.turno_completo,
                                                                  'tomado', k.tomado_en is not null,
                                                                  'reservaMin', v_reserva));
      -- Un préstamo libre no es un bloqueo (es un «+» de la mesa que reserva su tiempo de sala).
      if k.tomado_en is null and (e -> 'bloqueo' ->> 'programacionId' = k.id::text
                                  or e -> 'bloqueo' ->> 'programacionId' is null) then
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

-- ── 3. «Prestado a CG» en Mi servicio ───────────────────────────────────────────────────────────
-- Misma firma y forma que 1204 (PrestamoMs); lo tomado gana `abreviatura` (las siglas del servicio
-- que lo apartó), para decir «Prestado a CG» sin leer los servicios del hospital aparte.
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
                'abreviatura', (select h.abreviatura from public.servicios_hospital h
                                 where h.id = p.servicio_hospital_id and h.unidad_id = k.unidad_id),
                'cirugia', jsonb_build_object('paciente', j -> 'paciente', 'codigo', j -> 'codigo',
                                              'complemento', j -> 'complemento', 'inicio', p.inicio, 'fin', p.fin),
                'apartadoEn', p.colocada_en,
                'apartadoPor', (select x.nombre_completo from public.personal x where x.id = p.colocada_por and x.unidad_id = p.unidad_id))
              end);
end $$;
revoke all on function app.ms_prestamo_json(public.mesa_prestamos, uuid) from public, anon, authenticated, service_role;
