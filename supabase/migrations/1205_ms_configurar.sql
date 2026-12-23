-- 1205 · «Mi servicio» por bloques (S0): configuración única (miservicio-decisiones.md §2, §3, §8, §11;
-- miservicio-plan.md §3.3).
--
--  · app.fn_mesa_guardar_reglas: + tiempo de sala de fábrica (p_tiempo_sala, 30–600; nulo = no cambia).
--    Misma firma de antes más un parámetro al final con valor por omisión (drop + create, mismos permisos).
--  · app.fn_ms_ofrecer(sala, ofrecer, versión): «Ofrecer los espacios libres» de una sala propia. Quien
--    configura el quirófano o la colegiada, o el jefe dueño de esa sala propia.
--  · app.fn_ms_cerrar_fecha / app.fn_ms_quitar_cierre: «Cerrar por fecha» (mantenimiento u otro motivo):
--    una excepción «cerrada» del día o de un turno; se niega con cirugías vivas ahí. Quitar la anula.
--  · app.fn_mesa_guardar_permitidos (misma firma): además, pasar una sala a propia de X (lista de UN
--    servicio) con cirugías futuras vivas de OTROS servicios se niega (hint 'ajenas'). Pasar de propia a
--    colegiada no mueve nada (supuesto 2). Envuelve a la de 1187.
--  · app.mesa_configuracion_salas (misma firma): + propiaDe, ofreceLibres y cierres futuros por sala.
--    Envuelve a la de 1180.
--
-- Varias unidades: la sesión en la primera línea; todo id dentro de su unidad.

-- ── 1. Reglas: + tiempo de sala ─────────────────────────────────────────────────────────────────
drop function app.fn_mesa_guardar_reglas(smallint, smallint, integer);
create function app.fn_mesa_guardar_reglas(p_espacios smallint, p_extra_min smallint, p_version integer default null,
                                           p_tiempo_sala smallint default null)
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
  if p_tiempo_sala is not null and p_tiempo_sala not between 30 and 600 then
    raise exception 'El tiempo de sala va de 30 a 600 minutos' using errcode = '22023', hint = 'tiempo_sala';
  end if;
  select * into q from public.quirofano_unidad x where x.unidad_id = v_unidad for update;
  if p_version is not null and q.version <> p_version then
    raise exception 'Alguien más cambió las reglas; vuelve a cargar' using errcode = '40001', hint = 'conflicto_version';
  end if;
  update public.quirofano_unidad
     set espacios_por_turno = p_espacios, extra_si_sobran_min = p_extra_min,
         tiempo_sala_min = coalesce(p_tiempo_sala, tiempo_sala_min)
   where id = q.id and unidad_id = v_unidad returning * into q;
  return jsonb_build_object('espaciosPorTurno', q.espacios_por_turno, 'extraSiSobranMin', q.extra_si_sobran_min,
                            'tiempoSalaMin', q.tiempo_sala_min, 'version', q.version);
end $$;

-- ── 2. Quién configura una sala propia ──────────────────────────────────────────────────────────
-- La jefatura del quirófano y los moderadores (sin exigir la colegiada a quien no la ve), o el jefe o
-- suplente del servicio dueño de esa sala propia. → la sala (con candado y versión).
create or replace function app.ms_tomar_sala(p_sala uuid, p_version integer, p_exigir_propia boolean)
returns public.salas
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  v_sh uuid := app.servicio_hospital_propio();
  v_propia uuid;
  s public.salas;
begin
  if v_unidad is null then
    raise exception 'Sin acceso a Quirófano' using errcode = '42501';
  end if;
  s := app.sala_tomar(v_unidad, p_sala, p_version);
  v_propia := app.sala_propia_de(v_unidad, s.id);
  if p_exigir_propia and v_propia is null then
    raise exception 'Solo una sala propia ofrece sus espacios libres' using errcode = 'P0001', hint = 'no_propia';
  end if;
  if not (coalesce(app.puede_configurar_quirofano(), false)
          or (app.ve_colegiada() and coalesce((select m.moderador from app.mesa_sesion() m), false))
          or (coalesce(app.es_jefe(), false) and v_sh is not null and v_propia = v_sh)) then
    raise exception 'Solo la jefatura del quirófano, los moderadores o el jefe de esa sala la configuran'
      using errcode = '42501';
  end if;
  return s;
end $$;
revoke all on function app.ms_tomar_sala(uuid, integer, boolean) from public, anon, authenticated, service_role;

-- ── 3. Ofrecer los espacios libres ──────────────────────────────────────────────────────────────
create or replace function app.fn_ms_ofrecer(p_sala uuid, p_ofrecer boolean, p_version integer default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  s public.salas;
begin
  if p_ofrecer is null then
    raise exception 'Di si la sala ofrece sus espacios libres' using errcode = '22023';
  end if;
  s := app.ms_tomar_sala(p_sala, p_version, true);
  update public.salas x set ofrece_libres = p_ofrecer, actualizado_en = now()
   where x.id = s.id and x.unidad_id = v_unidad
  returning * into s;
  return jsonb_build_object('salaId', s.id, 'ofreceLibres', s.ofrece_libres, 'version', s.version);
end $$;

-- ── 4. Cerrar por fecha ─────────────────────────────────────────────────────────────────────────
-- p_turno nulo: el día completo. → {excepcion_id, version, repetido}
create or replace function app.fn_ms_cerrar_fecha(p_sala uuid, p_fecha date, p_turno public.turno_quirurgico default null,
                                                  p_motivo text default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  s public.salas;
  x public.sala_excepciones;
  n integer;
begin
  s := app.ms_tomar_sala(p_sala, null, false);
  if p_fecha is null then
    raise exception 'Elige la fecha' using errcode = '22023';
  end if;
  if p_fecha < app.hoy_de_la_unidad(v_unidad) then
    raise exception 'Esa fecha ya pasó' using errcode = 'P0001', hint = 'pasado';
  end if;
  if length(coalesce(v_motivo, '')) > 200 then
    raise exception 'El motivo cabe en 200 letras' using errcode = '22023';
  end if;
  perform app.mesa_bloquear_turno(s.id, p_fecha);
  select count(*) into n from public.programaciones_quirofano p
   where p.unidad_id = v_unidad and p.sala_id = s.id and p.fecha = p_fecha and p.liberada_en is null
     and (p_turno is null or p.turno = p_turno);
  if n > 0 then
    raise exception 'Esa sala tiene % cirugía(s) ese día; muévelas o libéralas antes', n
      using errcode = 'P0001', hint = 'con_cirugias';
  end if;
  if exists (select from public.mesa_prestamos r
              where r.unidad_id = v_unidad and r.sala_id = s.id and r.fecha = p_fecha and r.recuperado_en is null
                and (p_turno is null or r.turno = p_turno)) then
    raise exception 'Esa sala tiene un espacio prestado ese día; recupéralo antes' using errcode = 'P0001', hint = 'con_prestamo';
  end if;
  select * into x from public.sala_excepciones e
   where e.unidad_id = v_unidad and e.sala_id = s.id and e.fecha = p_fecha and e.anulada_en is null
     and e.asignacion = 'cerrada' and e.turno is not distinct from p_turno;
  if x.id is not null then
    return jsonb_build_object('excepcion_id', x.id, 'version', x.version, 'repetido', true);
  end if;
  insert into public.sala_excepciones (unidad_id, servicio_id, sala_id, fecha, turno, asignacion, motivo, creada_por)
  values (v_unidad, s.servicio_id, s.id, p_fecha, p_turno, 'cerrada', v_motivo,
          (select y.id from public.personal y where y.id = app.personal_actual() and y.unidad_id = v_unidad))
  returning * into x;
  return jsonb_build_object('excepcion_id', x.id, 'version', x.version, 'repetido', false);
end $$;

create or replace function app.fn_ms_quitar_cierre(p_excepcion uuid, p_version integer default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  x public.sala_excepciones;
begin
  if v_unidad is null then
    raise exception 'Sin acceso a Quirófano' using errcode = '42501';
  end if;
  select * into x from public.sala_excepciones e
   where e.id = p_excepcion and e.unidad_id = v_unidad and e.asignacion = 'cerrada' and e.anulada_en is null
     for update;
  if x.id is null then
    raise exception 'Cierre no encontrado' using errcode = 'P0002';
  end if;
  perform app.ms_tomar_sala(x.sala_id, null, false);
  if p_version is not null and x.version <> p_version then
    raise exception 'El cierre cambió; vuelve a cargar' using errcode = '40001', hint = 'conflicto_version';
  end if;
  update public.sala_excepciones set anulada_en = now() where id = x.id and unidad_id = v_unidad returning * into x;
  return jsonb_build_object('excepcion_id', x.id, 'version', x.version, 'quitado', true);
end $$;

-- ── 5. Chips: no pasar a propia con cirugías futuras de otros servicios ─────────────────────────
alter function app.fn_mesa_guardar_permitidos(uuid, boolean, jsonb, integer) rename to fn_mesa_guardar_permitidos_1187;
revoke all on function app.fn_mesa_guardar_permitidos_1187(uuid, boolean, jsonb, integer) from public, anon, authenticated, service_role;

create function app.fn_mesa_guardar_permitidos(p_sala uuid, p_todos boolean, p_servicios jsonb,
                                               p_version integer default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.mesa_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_propia uuid;
  r jsonb;
  n integer;
begin
  perform app.mesa_exigir_configurar(c);
  -- Primero lo de siempre (sus validaciones y lo que suelta); si la sala queda propia con cirugías
  -- futuras de otros servicios, se niega todo (nada queda guardado).
  r := app.fn_mesa_guardar_permitidos_1187(p_sala, p_todos, p_servicios, p_version);
  v_propia := app.sala_propia_de(v_unidad, p_sala);
  if v_propia is not null then
    select count(*) into n from public.programaciones_quirofano p
     where p.unidad_id = v_unidad and p.sala_id = p_sala and p.liberada_en is null
       and p.fecha >= app.hoy_de_la_unidad(v_unidad) and p.servicio_hospital_id <> v_propia;
    if n > 0 then
      raise exception 'Esa sala tiene % cirugía(s) de otros servicios; muévelas o libéralas antes', n
        using errcode = 'P0001', hint = 'ajenas';
    end if;
  end if;
  return r;
end $$;

-- ── 6. La lectura de las salas: + propia, ofrece y cierres ──────────────────────────────────────
alter function app.mesa_configuracion_salas() rename to mesa_configuracion_salas_1180;
revoke all on function app.mesa_configuracion_salas_1180() from public, anon, authenticated, service_role;

create function app.mesa_configuracion_salas() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s jsonb := app.mesa_sesion_json();
  v_unidad uuid := (s ->> 'unidad')::uuid;
  v_hoy date := app.hoy_de_la_unidad(v_unidad);
begin
  return coalesce((
    select jsonb_agg(x || jsonb_build_object(
             'propiaDe', app.sala_propia_de(v_unidad, (x ->> 'salaId')::uuid),
             'ofreceLibres', sa.ofrece_libres,
             'cierres', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'version', e.version, 'fecha', e.fecha,
                                                                     'turno', e.turno, 'motivo', e.motivo)
                                                  order by e.fecha, e.turno nulls first)
                                    from public.sala_excepciones e
                                   where e.unidad_id = v_unidad and e.sala_id = sa.id and e.asignacion = 'cerrada'
                                     and e.anulada_en is null and e.fecha >= v_hoy), '[]'::jsonb))
             order by o)
      from jsonb_array_elements(app.mesa_configuracion_salas_1180()) with ordinality z (x, o)
      join public.salas sa on sa.id = (x ->> 'salaId')::uuid and sa.unidad_id = v_unidad), '[]'::jsonb);
end $$;

-- ── 7. Permisos ─────────────────────────────────────────────────────────────────────────────────
do $$
declare
  f text;
begin
  foreach f in array array['app.fn_mesa_guardar_reglas(smallint, smallint, integer, smallint)',
                           'app.fn_ms_ofrecer(uuid, boolean, integer)',
                           'app.fn_ms_cerrar_fecha(uuid, date, public.turno_quirurgico, text)',
                           'app.fn_ms_quitar_cierre(uuid, integer)',
                           'app.fn_mesa_guardar_permitidos(uuid, boolean, jsonb, integer)',
                           'app.mesa_configuracion_salas()'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
