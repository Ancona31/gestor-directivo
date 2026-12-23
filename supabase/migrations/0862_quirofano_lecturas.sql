-- 0862 · Quirófano, etapa 1: lecturas del hospital (plan técnico §1.3 «Dueño de cada tramo», §7.2).
--
--   app.tramos_quirofano(p_desde date, p_hasta date)                         [authenticated]
--     → table (sala_id, fecha, turno, asignacion, servicio_hospital_id, ofrecido, excepcion_id)
--     Una fila por sala viva × día × turno del rango (≤ 62 días). Dueño: excepción vigente (la del
--     turno manda sobre la del día completo) > turno que la sala no opera o fin de semana sin
--     jornada acumulada (sin_turno) > sala fija (su servicio) > semana tipo > sin_turno.
--     ofrecido = tramo de un servicio en una sala que ofrece sus huecos («Disponible» en lo libre).
--   app.dueno_del_tramo(p_sala uuid, p_fecha date, p_turno turno_quirurgico) [authenticated]
--     → table (asignacion, servicio_hospital_id, ofrecido): lo mismo para un tramo; P0002 si la sala
--     no es de la unidad de la sesión (o está quitada).
--   app.configuracion_quirofano() → jsonb                                    [authenticated]
--     Todo lo del hospital para pantallas y programación (forma abajo).
--   app.uso_servicio_hospital(p_servicio uuid) → jsonb                       [authenticated]
--     Quien configura: {salas: [nombres], cirugias, personas, se_puede_quitar, porque}.
--   app.cirugias_futuras_en_sala(p_sala uuid) → integer                      [authenticated]
--     Quien configura: cuántas cirugías programadas a futuro tiene la sala (aviso antes de quitar).
--   app.quirofano_version(p_desde, p_hasta): la de 0851 más las tablas del hospital.
--
-- Leen: jefe, suplente, médico de base, residente, colegiada y moderador (app.unidad_quirofano());
-- proveedor, kiosko y sin sesión: 42501.

-- ── 1. Dueño de cada tramo ─────────────────────────────────────────────────────
-- Interna: la llaman las lecturas (y Q2A al programar) con la unidad ya tomada de la sesión.
-- Espejo: duenoDelTramo de src/lib/dominio/quirofano/tramos.ts.
create or replace function app.tramos_de_la_unidad(p_unidad uuid, p_desde date, p_hasta date, p_sala uuid default null)
returns table (sala_id uuid, fecha date, turno public.turno_quirurgico, asignacion public.asignacion_tramo,
               servicio_hospital_id uuid, ofrecido boolean, excepcion_id uuid)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select r.sala_id, r.fecha, r.turno, r.asignacion, r.servicio_hospital_id,
         r.asignacion = 'servicio' and r.ofrece_huecos, r.excepcion_id
    from (
      select s.id as sala_id, d::date as fecha, t.turno, s.ofrece_huecos,
             case
               when ex.id is not null then ex.asignacion
               when not (t.turno = any (s.turnos))
                    or (extract(isodow from d) >= 6 and not s.opera_fin_de_semana) then 'sin_turno'
               when s.fija_servicio_hospital_id is not null then 'servicio'
               else coalesce(st.asignacion, 'sin_turno')
             end::public.asignacion_tramo as asignacion,
             case
               when ex.id is not null then ex.servicio_hospital_id
               when not (t.turno = any (s.turnos))
                    or (extract(isodow from d) >= 6 and not s.opera_fin_de_semana) then null
               when s.fija_servicio_hospital_id is not null then s.fija_servicio_hospital_id
               else st.servicio_hospital_id
             end as servicio_hospital_id,
             ex.id as excepcion_id,
             s.orden, s.nombre
        from public.salas s
        cross join generate_series(p_desde, p_hasta, interval '1 day') d
        cross join unnest(enum_range(null::public.turno_quirurgico)) t (turno)
        left join public.sala_semana_tipo st
          on st.unidad_id = s.unidad_id and st.sala_id = s.id
         and st.dia_semana = extract(isodow from d) and st.turno = t.turno
        left join lateral (
          select e.id, e.asignacion, e.servicio_hospital_id
            from public.sala_excepciones e
           where e.unidad_id = s.unidad_id and e.sala_id = s.id and e.fecha = d::date and e.anulada_en is null
             and (e.turno = t.turno or e.turno is null)
           order by e.turno nulls last
           limit 1) ex on true
       where s.unidad_id = p_unidad and s.quitada_en is null
         and (p_sala is null or s.id = p_sala)
    ) r
   order by r.fecha, r.orden, r.nombre, r.sala_id, r.turno
$$;
revoke all on function app.tramos_de_la_unidad(uuid, date, date, uuid) from public, anon, authenticated, service_role;

create or replace function app.tramos_quirofano(p_desde date, p_hasta date)
returns table (sala_id uuid, fecha date, turno public.turno_quirurgico, asignacion public.asignacion_tramo,
               servicio_hospital_id uuid, ofrecido boolean, excepcion_id uuid)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
begin
  if v_unidad is null then
    raise exception 'Sin acceso a Quirófano' using errcode = '42501';
  end if;
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_hasta - p_desde > 62 then
    raise exception 'Rango de fechas no válido' using errcode = '22023';
  end if;
  return query select * from app.tramos_de_la_unidad(v_unidad, p_desde, p_hasta);
end $$;
revoke all on function app.tramos_quirofano(date, date) from public, anon, authenticated, service_role;
grant execute on function app.tramos_quirofano(date, date) to authenticated;

create or replace function app.dueno_del_tramo(p_sala uuid, p_fecha date, p_turno public.turno_quirurgico)
returns table (asignacion public.asignacion_tramo, servicio_hospital_id uuid, ofrecido boolean)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
begin
  if v_unidad is null then
    raise exception 'Sin acceso a Quirófano' using errcode = '42501';
  end if;
  if p_fecha is null or p_turno is null then
    raise exception 'Falta la fecha o el turno' using errcode = '22023';
  end if;
  if not exists (select from public.salas s where s.id = p_sala and s.unidad_id = v_unidad and s.quitada_en is null) then
    raise exception 'Sala no encontrada' using errcode = 'P0002';
  end if;
  return query select t.asignacion, t.servicio_hospital_id, t.ofrecido
                 from app.tramos_de_la_unidad(v_unidad, p_fecha, p_fecha, p_sala) t
                where t.turno = p_turno;
end $$;
revoke all on function app.dueno_del_tramo(uuid, date, public.turno_quirurgico) from public, anon, authenticated, service_role;
grant execute on function app.dueno_del_tramo(uuid, date, public.turno_quirurgico) to authenticated;

-- ── 2. La configuración completa ───────────────────────────────────────────────
-- {
--   "estrenado": bool (ya hay quirófano sembrado; si no, turnos y preparación son los de fábrica
--                y no hay salas ni servicios),
--   "puede_configurar": bool, "puede_estrenar": bool (jefe titular de una unidad sin anfitrión),
--   "hoy": "AAAA-MM-DD" (de la unidad), "version": int (del quirófano: turnos y preparación),
--   "preparacion_min": int,
--   "turnos": [{"turno", "inicio": "HH:MM", "fin": "HH:MM"}] (en orden),
--   "servicio_propio": uuid|null (app.servicio_hospital_propio()),
--   "servicios": [{"id", "nombre", "abreviatura", "color", "opera", "de_fabrica", "quitado",
--                  "usa_plataforma", "anfitrion", "propio", "version"}]
--                (los quitados solo para quien configura: son las casillas desmarcadas),
--   "salas": [{"id", "nombre", "orden", "fija", "admite", "permitidos": [uuid], "ofrece_huecos",
--              "turnos": [...], "opera_fin_de_semana", "version",
--              "semana": [{"dia", "turno", "asignacion", "servicio_hospital_id"}] (7 × 3)}],
--   "excepciones": [{"id", "sala_id", "fecha", "turno", "asignacion", "servicio_hospital_id",
--                    "motivo"}] (vigentes, de hoy en adelante)
-- }
create or replace function app.configuracion_quirofano() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  v_anfitrion uuid;
  v_configura boolean;
  v_hoy date;
  q public.quirofano_unidad;
begin
  if v_unidad is null then
    raise exception 'Sin acceso a Quirófano' using errcode = '42501';
  end if;
  v_anfitrion := app.anfitrion_de(v_unidad);
  v_configura := coalesce(app.puede_configurar_quirofano(), false);
  v_hoy := app.hoy_de_la_unidad(v_unidad);
  select * into q from public.quirofano_unidad x where x.unidad_id = v_unidad;
  return jsonb_build_object(
    'estrenado', q.id is not null,
    'puede_configurar', v_configura,
    'puede_estrenar', v_anfitrion is null and coalesce(app.ambito(), '') = 'jefe'
                      and coalesce((app.jefe()).tipo = 'jefe' and (app.jefe()).servicio_id = app.servicio_id(), false),
    'hoy', v_hoy,
    'version', coalesce(q.version, 0),
    'preparacion_min', coalesce(q.preparacion_min, 45),
    'turnos', case when q.id is null then
        (select jsonb_agg(jsonb_build_object('turno', f.turno, 'inicio', to_char(f.inicio, 'HH24:MI'),
                                             'fin', to_char(f.fin, 'HH24:MI')) order by f.turno)
           from app.turnos_quirofano_de_fabrica() f)
      else
        (select jsonb_agg(jsonb_build_object('turno', t.turno, 'inicio', to_char(t.inicio, 'HH24:MI'),
                                             'fin', to_char(t.fin, 'HH24:MI')) order by t.turno)
           from public.quirofano_turnos t where t.unidad_id = v_unidad)
      end,
    'servicio_propio', app.servicio_hospital_propio(),
    'servicios', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', h.id, 'nombre', h.nombre, 'abreviatura', h.abreviatura, 'color', h.color,
               'opera', h.opera, 'de_fabrica', h.de_fabrica, 'quitado', h.quitado_en is not null,
               'usa_plataforma', h.servicio_argus_id is not null,
               'anfitrion', h.servicio_argus_id is not distinct from v_anfitrion and h.servicio_argus_id is not null,
               'propio', h.servicio_argus_id is not null and h.servicio_argus_id = app.servicio_id()
                         and coalesce(app.ambito(), '') in ('jefe', 'personal'),
               'version', h.version)
             order by h.opera desc, h.orden, h.nombre)
        from public.servicios_hospital h
       where h.unidad_id = v_unidad and (h.quitado_en is null or v_configura)), '[]'::jsonb),
    'salas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', s.id, 'nombre', s.nombre, 'orden', s.orden, 'fija', s.fija_servicio_hospital_id,
               'admite', s.admite,
               'permitidos', coalesce((select jsonb_agg(p.servicio_hospital_id order by h.orden, h.nombre)
                                         from public.sala_servicios_permitidos p
                                         join public.servicios_hospital h
                                           on h.id = p.servicio_hospital_id and h.unidad_id = p.unidad_id
                                        where p.unidad_id = v_unidad and p.sala_id = s.id and p.anulado_en is null),
                                      '[]'::jsonb),
               'ofrece_huecos', s.ofrece_huecos, 'turnos', to_jsonb(s.turnos),
               'opera_fin_de_semana', s.opera_fin_de_semana, 'version', s.version,
               'semana', coalesce((select jsonb_agg(jsonb_build_object(
                                            'dia', t.dia_semana, 'turno', t.turno, 'asignacion', t.asignacion,
                                            'servicio_hospital_id', t.servicio_hospital_id)
                                          order by t.dia_semana, t.turno)
                                     from public.sala_semana_tipo t
                                    where t.unidad_id = v_unidad and t.sala_id = s.id), '[]'::jsonb))
             order by s.orden, s.nombre)
        from public.salas s
       where s.unidad_id = v_unidad and s.quitada_en is null), '[]'::jsonb),
    'excepciones', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', e.id, 'sala_id', e.sala_id, 'fecha', e.fecha, 'turno', e.turno,
               'asignacion', e.asignacion, 'servicio_hospital_id', e.servicio_hospital_id, 'motivo', e.motivo)
             order by e.fecha, e.turno nulls first)
        from public.sala_excepciones e
        join public.salas s on s.id = e.sala_id and s.unidad_id = e.unidad_id and s.quitada_en is null
       where e.unidad_id = v_unidad and e.anulada_en is null and e.fecha >= v_hoy), '[]'::jsonb));
end $$;
revoke all on function app.configuracion_quirofano() from public, anon, authenticated, service_role;
grant execute on function app.configuracion_quirofano() to authenticated;

-- ── 3. Avisos antes de quitar ──────────────────────────────────────────────────
create or replace function app.uso_servicio_hospital(p_servicio uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  h public.servicios_hospital;
  v_uso jsonb;
  v_porque text;
begin
  if v_unidad is null or not coalesce(app.puede_configurar_quirofano(), false) then
    raise exception 'Solo el jefe del servicio y su suplente configuran el quirófano' using errcode = '42501';
  end if;
  select * into h from public.servicios_hospital x where x.id = p_servicio and x.unidad_id = v_unidad;
  if not found then
    raise exception 'Servicio no encontrado' using errcode = 'P0002';
  end if;
  v_uso := app.uso_de_servicio_hospital(v_unidad, h.id);
  v_porque := app.servicio_hospital_no_se_quita(v_unidad, h);
  return v_uso || jsonb_build_object('se_puede_quitar', v_porque is null, 'porque', v_porque);
end $$;
revoke all on function app.uso_servicio_hospital(uuid) from public, anon, authenticated, service_role;
grant execute on function app.uso_servicio_hospital(uuid) to authenticated;

create or replace function app.cirugias_futuras_en_sala(p_sala uuid) returns integer
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
begin
  if v_unidad is null or not coalesce(app.puede_configurar_quirofano(), false) then
    raise exception 'Solo el jefe del servicio y su suplente configuran el quirófano' using errcode = '42501';
  end if;
  if not exists (select from public.salas s where s.id = p_sala and s.unidad_id = v_unidad and s.quitada_en is null) then
    raise exception 'Sala no encontrada' using errcode = 'P0002';
  end if;
  return app.programaciones_vivas(v_unidad, p_sala, null, null, null, true);
end $$;
revoke all on function app.cirugias_futuras_en_sala(uuid) from public, anon, authenticated, service_role;
grant execute on function app.cirugias_futuras_en_sala(uuid) to authenticated;

-- ── 4. Huella (0851 más el hospital) ───────────────────────────────────────────
-- Misma firma; suma la configuración de la unidad (tablas chicas) y las excepciones del rango.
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
    -- Material: lo del servicio de la sesión (no tiene fecha propia; es una tabla chica).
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
      where x.unidad_id = v_unidad and x.fecha between p_desde and p_hasta)));
end $$;
revoke all on function app.quirofano_version(date, date) from public, anon, authenticated, service_role;
grant execute on function app.quirofano_version(date, date) to authenticated;
