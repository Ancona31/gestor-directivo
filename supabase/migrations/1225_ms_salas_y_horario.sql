-- 1225 · «Mi servicio» por bloques (S5): una sola configuración de salas (Configuración › Quirófano ›
-- Salas y horario; miservicio-decisiones.md §11, miservicio-plan.md S5).
--
--  · app.mesa_configuracion (misma firma): las reglas traen además el tiempo de sala de fábrica
--    (`reglas.tiempoSalaMin`, quirofano_unidad.tiempo_sala_min de 1200), que la pantalla edita junto a
--    los espacios por turno y el espacio extra (fn_mesa_guardar_reglas ya lo guarda, 1205). Envuelve a
--    la de 1155 (renombrada, sin grant).
--  · app.fn_ms_restaurar_sala(sala): «Deshacer» de «Quitar la sala». Quitar una sala la desactiva
--    (salas.quitada_en, 0861; nada se borra); esto la vuelve a activar tal como estaba (chips, días y
--    turnos, horario propio y cierres siguen en sus tablas). Solo la jefatura que configura el
--    quirófano (la misma puerta que quitar: app.quirofano_exigir_configurar). Se niega si mientras
--    tanto otra sala viva tomó su nombre.
--
-- Varias unidades: la sesión en la primera línea; la sala se busca solo dentro de esa unidad (otra
-- unidad = «no encontrada»).

-- ── 1. Lectura: + tiempo de sala de fábrica ────────────────────────────────────────────────────
alter function app.mesa_configuracion() rename to mesa_configuracion_1155;
revoke all on function app.mesa_configuracion_1155() from public, anon, authenticated, service_role;

create function app.mesa_configuracion() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s jsonb := app.mesa_sesion_json();
  v_unidad uuid := (s ->> 'unidad')::uuid;
  r jsonb;
begin
  r := app.mesa_configuracion_1155();
  if r is null or v_unidad is null or jsonb_typeof(r -> 'reglas') <> 'object' then
    return r;
  end if;
  return jsonb_set(r, '{reglas,tiempoSalaMin}', to_jsonb(app.ms_tiempo_sala(v_unidad)));
end $$;

-- ── 2. Deshacer «Quitar la sala» ───────────────────────────────────────────────────────────────
create or replace function app.fn_ms_restaurar_sala(p_sala uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  s public.salas;
begin
  if v_unidad is null then
    raise exception 'Sin acceso a Quirófano' using errcode = '42501';
  end if;
  perform app.quirofano_exigir_configurar(v_unidad);
  select * into s from public.salas x
   where x.id = p_sala and x.unidad_id = v_unidad and x.quitada_en is not null
     for update;
  if s.id is null then
    raise exception 'Sala no encontrada' using errcode = 'P0002';
  end if;
  if exists (select from public.salas x
              where x.unidad_id = v_unidad and x.quitada_en is null and x.id <> s.id
                and lower(x.nombre) = lower(s.nombre)) then
    raise exception 'Ya hay otra sala que se llama «%»; cámbiale el nombre antes', s.nombre
      using errcode = '23505';
  end if;
  update public.salas x set quitada_en = null
   where x.id = s.id and x.unidad_id = v_unidad
  returning * into s;
  return jsonb_build_object('salaId', s.id, 'nombre', s.nombre, 'version', s.version);
end $$;

-- ── 3. Permisos ────────────────────────────────────────────────────────────────────────────────
do $$
declare
  f text;
begin
  foreach f in array array['app.mesa_configuracion()', 'app.fn_ms_restaurar_sala(uuid)'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
