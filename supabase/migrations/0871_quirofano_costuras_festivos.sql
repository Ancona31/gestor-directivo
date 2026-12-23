-- 0871 · Quirófano, integración de la segunda tanda (I2): costuras entre Q1 (0860–0862) y Q1F (0870).
--
-- 1. app.quirofano_version(p_desde, p_hasta): la de 0862 (material del servicio de la sesión y las
--    siete tablas del hospital) MÁS public.festivos. Q1F no la rehízo para no pisar la de Q1 (0860
--    corre antes que 0870), así que el cambio de un festivo avisaba por el canal pero el sondeo de
--    respaldo no lo veía. Festivos: TODOS los de la unidad, no solo los del rango: un festivo mueve
--    los días hábiles de esperas que empezaron antes del rango visible (semáforo de 20 días hábiles)
--    y la tabla es chica (unos cuantos cambios por año). La guarda 22 de 999_guardas_globales.sql
--    falla si una tabla con el disparador `quirofano` queda fuera de esta huella.
-- 2. La jornada electoral al estrenar: app.sembrar_festivos(p_unidad) (0870) solo se llamó en la
--    migración, para las unidades que ya tenían anfitrión. Ahora app.quirofano_sembrar (0860), que
--    siembra lo de fábrica la PRIMERA vez que una unidad tiene quirófano, también siembra la
--    jornada electoral. Así la reciben las dos puertas de entrada sin tocar funciones de Acceso:
--      - app.fn_estrenar_quirofano() (Q1; llega por app.quirofano_exigir_configurar), y
--      - una unidad cuyo anfitrión estrenó Acceso (app.fn_estrenar_colegiada, 0810) y cuyo jefe
--        configura algo antes de pasar por el estreno (toda función de configurar siembra).
--    Idempotente y sin revivir lo que el jefe anuló (lo decide app.sembrar_festivos). Las firmas y
--    el resto del comportamiento de app.quirofano_sembrar y app.fn_estrenar_quirofano no cambian.

-- ── 1. Huella (0862 más los festivos) ──────────────────────────────────────────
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
    -- Festivos (0870): todos los cambios de la unidad (ver arriba por qué no solo el rango).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.festivos x where x.unidad_id = v_unidad)));
end $$;
revoke all on function app.quirofano_version(date, date) from public, anon, authenticated, service_role;
grant execute on function app.quirofano_version(date, date) to authenticated;

-- ── 2. Lo de fábrica de la primera vez, con la jornada electoral ───────────────
-- Igual que en 0860, más app.sembrar_festivos dentro de la primera siembra. Interna.
create or replace function app.quirofano_sembrar(p_unidad uuid, p_anfitrion uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_unidad is null or p_anfitrion is null then
    raise exception 'Sin quirófano en el hospital' using errcode = '42501';
  end if;
  if not exists (select from public.quirofano_unidad q where q.unidad_id = p_unidad) then
    perform pg_advisory_xact_lock(hashtextextended('quirofano_sembrar:' || p_unidad::text, 0));
  end if;
  if not exists (select from public.quirofano_unidad q where q.unidad_id = p_unidad) then
    insert into public.quirofano_unidad (unidad_id, servicio_id) values (p_unidad, p_anfitrion);
    insert into public.quirofano_turnos (unidad_id, servicio_id, turno, inicio, fin)
      select p_unidad, p_anfitrion, f.turno, f.inicio, f.fin from app.turnos_quirofano_de_fabrica() f;
    insert into public.servicios_hospital (unidad_id, servicio_id, nombre, abreviatura, color, opera,
                                           de_fabrica, orden)
      select p_unidad, p_anfitrion, f.nombre, f.abreviatura,
             ((row_number() over (partition by f.opera order by f.orden) - 1) % 12)::smallint,
             f.opera, true, f.orden
        from app.servicios_hospital_de_fabrica() f
       where not exists (select from public.servicios_hospital h
                          where h.unidad_id = p_unidad and h.quitado_en is null
                            and (h.abreviatura = f.abreviatura or lower(h.nombre) = lower(f.nombre)));
    -- La jornada electoral sembrada (0870): la unidad que estrena después de las migraciones
    -- también la recibe. No revive la que el jefe ya anuló.
    perform app.sembrar_festivos(p_unidad);
  end if;
  perform app.quirofano_ligar_servicios(p_unidad, p_anfitrion);
end $$;
revoke all on function app.quirofano_sembrar(uuid, uuid) from public, anon, authenticated, service_role;
