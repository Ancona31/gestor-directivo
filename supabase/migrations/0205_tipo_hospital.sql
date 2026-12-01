-- Tipo de hospital (decisión de Ángel, 1 dic: docs/decisiones/2026-12-01-indicadores.md).
--
-- El jefe elige en Configuración › Servicio el tipo de hospital de su unidad. De ahí se DERIVAN
-- solos el nivel de atención (segundo o tercero), el juego de indicadores (CAISN o CUMAE) y el
-- umbral de espera de cama en urgencias (12 h en segundo nivel, 8 h en tercero; para el aviso y
-- para el indicador).
--
-- Dónde vive: en la UNIDAD (public.unidades), junto al nivel_atencion que ya existía. Es un dato
-- del hospital, no del servicio: dos servicios de la misma unidad no pueden ser de hospitales
-- distintos. El nivel queda coherente por construcción: un disparador lo deriva del tipo y una
-- restricción impide que se aparten. Sin tipo elegido (null) todo sigue como hoy (nivel 2 de
-- fábrica, CAISN, umbral del servicio).
--
-- Las variantes de UMAE son las que el manual distingue en sus metas (tablas CUMAE 1–4, pág.
-- 373–376; docs/indicadores/fichas): Traumatología y Ortopedia, Especialidades, Pediatría y
-- Cardiología; «Otra UMAE» para las demás (tercer nivel sin metas propias en el manual).
--
-- · app.nivel_de_tipo_hospital: el nivel que corresponde a un tipo (2 o 3; null sin tipo).
-- · app.tipo_hospital_servicio: tipo, nivel, juego de indicadores y umbral derivado de un servicio
--   (lectura con la RLS de quien llama).
-- · app.umbral_urgencias_por_tipo: 12 / 8 h según el tipo; null sin tipo. Es el punto de enganche
--   del umbral de espera de cama (app.umbral_espera_cama, rama de urgencias sin cama).
-- · app.fn_elegir_tipo_hospital: solo el jefe; la unidad sale de la sesión. Al cambiar el tipo se
--   quita el ajuste a mano del umbral de espera del servicio (el tipo lo asigna; el jefe puede
--   volver a ajustarlo después).

create type public.tipo_hospital as enum (
  'hgs',                 -- Hospital General de Subzona
  'hgz',                 -- Hospital General de Zona
  'hgr',                 -- Hospital General Regional
  'umae_traumatologia',  -- UMAE de Traumatología y Ortopedia
  'umae_especialidades', -- UMAE Hospital de Especialidades
  'umae_pediatria',      -- UMAE Hospital de Pediatría
  'umae_cardiologia',    -- UMAE Hospital de Cardiología
  'umae_otra'            -- Otra UMAE
);

alter table public.unidades add column tipo_hospital public.tipo_hospital;

create or replace function app.nivel_de_tipo_hospital(t public.tipo_hospital) returns smallint
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select case when t is null then null::smallint
              when t::text like 'umae\_%' then 3::smallint
              else 2::smallint end
$$;

-- El nivel se deriva del tipo (al elegirlo y si alguien escribiera el nivel a mano).
create or replace function app.unidad_nivel_del_tipo() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if new.tipo_hospital is not null then
    new.nivel_atencion := app.nivel_de_tipo_hospital(new.tipo_hospital);
  end if;
  return new;
end $$;

create trigger nivel_del_tipo before insert or update of tipo_hospital, nivel_atencion on public.unidades
  for each row execute function app.unidad_nivel_del_tipo();

alter table public.unidades add constraint unidades_nivel_del_tipo
  check (tipo_hospital is null or nivel_atencion = app.nivel_de_tipo_hospital(tipo_hospital));

-- 12 h en segundo nivel (CAISN 01), 8 h en tercero (CUMAE 02); null sin tipo elegido.
create or replace function app.umbral_urgencias_por_tipo(p_servicio uuid) returns integer
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select case app.nivel_de_tipo_hospital(u.tipo_hospital) when 2 then 12 when 3 then 8 end
    from public.servicios s
    join public.unidades u on u.id = s.unidad_id
   where s.id = p_servicio
$$;

-- Lo derivado del tipo para un servicio. Sin tipo: el nivel guardado (2 de fábrica) y su juego.
create or replace function app.tipo_hospital_servicio(p_servicio uuid) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
           'tipo', u.tipo_hospital,
           'nivel', u.nivel_atencion,
           'juego', case when u.nivel_atencion = 3 then 'CUMAE' else 'CAISN' end,
           'umbral_urgencias_horas', app.umbral_urgencias_por_tipo(s.id))
    from public.servicios s
    join public.unidades u on u.id = s.unidad_id
   where s.id = p_servicio
$$;

-- Solo el jefe. La unidad es la del servicio de la sesión (nunca viene del cliente). null quita el
-- tipo (deshacer): el nivel vuelve al de fábrica (2).
create or replace function app.fn_elegir_tipo_hospital(p_tipo public.tipo_hospital) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid;
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe elige el tipo de hospital' using errcode = '42501';
  end if;
  select s.unidad_id into v_unidad from public.servicios s where s.id = v_servicio;
  update public.unidades u
     set tipo_hospital = p_tipo,
         nivel_atencion = coalesce(app.nivel_de_tipo_hospital(p_tipo), 2)
   where u.id = v_unidad and u.tipo_hospital is distinct from p_tipo;
  if found then
    -- El tipo asigna el umbral de espera en urgencias: se retira el ajuste a mano del servicio.
    update public.configuracion_servicio c
       set banderas = c.banderas #- '{censo,espera_cama_alerta_horas}'
     where c.servicio_id = v_servicio
       and c.banderas #> '{censo,espera_cama_alerta_horas}' is not null;
  end if;
  return app.tipo_hospital_servicio(v_servicio);
end $$;

-- ── Privilegios ────────────────────────────────────────────────────────────────
-- El tipo no se escribe directo: solo con app.fn_elegir_tipo_hospital (grant por columnas de 0005
-- no lo incluye). El nivel tampoco: se deriva.
revoke update (nivel_atencion) on public.unidades from authenticated;
revoke all on function app.nivel_de_tipo_hospital(public.tipo_hospital) from public, anon;
grant execute on function app.nivel_de_tipo_hospital(public.tipo_hospital) to authenticated, service_role;
revoke all on function app.unidad_nivel_del_tipo() from public, anon;
revoke all on function app.umbral_urgencias_por_tipo(uuid) from public, anon;
grant execute on function app.umbral_urgencias_por_tipo(uuid) to authenticated, service_role;
revoke all on function app.tipo_hospital_servicio(uuid) from public, anon;
grant execute on function app.tipo_hospital_servicio(uuid) to authenticated, service_role;
revoke all on function app.fn_elegir_tipo_hospital(public.tipo_hospital) from public, anon;
grant execute on function app.fn_elegir_tipo_hospital(public.tipo_hospital) to authenticated;
