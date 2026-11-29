-- Ronda 2 del censo (docs/decisiones/2026-11-29-ronda-nocturna.md): el modelo. Las reglas y
-- operaciones van en 0074 y las lecturas en 0075. Todo es aditivo y corre limpio sobre datos
-- existentes (staging tiene 0001–0071 con datos): columnas nuevas nulas o con valor por omisión,
-- sin reescribir filas por UPDATE (no deja ruido en la auditoría).
--
--  1. Configuración del censo: tratante_modo y anular_ingreso_min.
--  2. Catálogo de camas del servicio (public.camas): identificador libre, activo/inactivo, sin
--     delete, auditado y con versión. El número de camas censables sale de él cuando tiene camas
--     activas; si está vacío, de configuracion_servicio.camas_censables (respaldo).
--  3. Ocupación: el que espera cama ocupa cama; sobreocupación (puede pasar de 100 %).
--  4. Estancia: quién ingresó, tratante temporal, el turno del rol que consumió (para devolverlo
--     al anular) e invalidación (anulado / registrado por error).
--  5. Pendientes: del jefe y novedad (no visto) para el equipo.

-- ── 1. Configuración ───────────────────────────────────────────────────────────
-- tratante_modo (ingresos que no son posquirúrgicos ni reingresos; consulta externa conserva su
-- regla de 0016):
--   quien_ingresa       (POR OMISIÓN, decisión del dueño): el médico de base que ingresa se lo
--                       queda y el rol no avanza; si ingresa un residente (u otro perfil que no
--                       puede ser tratante), el siguiente del rol al ingresar;
--   rol_al_ingresar     el de 0016: el siguiente del rol al ingresar, lo ingrese quien lo ingrese;
--   rol_al_asignar_cama mientras no tenga cama, el tratante es TEMPORAL (quien hizo el ingreso);
--                       el rol avanza cuando se le asigna cama. Con cama desde el ingreso, el rol
--                       avanza al ingresar.
-- El jefe lo cambia con app.fn_configurar_tratante_modo (0074).
-- anular_ingreso_min: minutos en que quien ingresó (o el jefe) puede anular el ingreso.
create or replace function app.censo_valores_de_fabrica() returns jsonb
language sql immutable parallel safe as $$
  select jsonb_build_object(
    'hb_baja', 10,
    'hb_transfusion', 8,
    'tp_prolongado_seg', 15,
    'plaquetas_bajas', 150000,
    'glucosa_no_operable', 200,
    'tsh_baja', 0.4,
    'tsh_alta', 4.5,
    'tsh_critica', 10,
    'edad_valoracion', 45,
    'sangrado_sugiere_hb_ml', 100,
    'estancia_prolongada_dias', 7,
    'alerta_listo_alta_dias', 1,
    'alerta_en_evolucion_dias', 3,
    'cama_unica', true,
    'actualizacion_diaria', 'aviso',
    'hb_control_cie10', jsonb_build_array('S72', 'M16', 'S82.1', 'S82.2', 'S82.3', 'S82.7', 'S42.2',
                                          'S32.3', 'S32.4', 'S32.5', 'S32.7'),
    'ambulancia_cie10', jsonb_build_array('S72', 'M16', 'S73', 'S42.2', 'S42.3', 'S42.4', 'S52.2', 'S52.3',
                                          'S52.4', 'S82.1', 'S82.2', 'S82.3', 'S82.7', 'S32', 'S33', 'S12',
                                          'S13', 'S22.0', 'S22.1', 'M41', 'M43', 'M48', 'M50', 'M51'),
    'tratante_modo', 'quien_ingresa',
    'anular_ingreso_min', 15
  )
$$;

-- Modo válido (un texto desconocido en banderas.censo vale como el de fábrica).
create or replace function app.tratante_modo(servicio uuid) returns text
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select case when m in ('rol_al_ingresar', 'quien_ingresa', 'rol_al_asignar_cama') then m else 'quien_ingresa' end
    from (select app.config_censo(tratante_modo.servicio) ->> 'tratante_modo' as m) x
$$;

-- ── 2. Catálogo de camas ───────────────────────────────────────────────────────
create table public.camas (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  -- Lo que teclea el jefe ("253": piso 2, cubículo 5, cama 3); no se valida su lógica.
  identificador text not null check (length(trim(identificador)) between 1 and 20 and identificador = trim(identificador)),
  activa boolean not null default true,
  orden integer,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id)
);
-- Una por identificador (sin importar mayúsculas): una cama dada de baja se reactiva, no se repite.
create unique index camas_identificador on public.camas (servicio_id, (upper(identificador)));
create index camas_activas on public.camas (servicio_id) where activa;
create trigger tocar before update on public.camas for each row execute function app.tocar_fila();

alter table public.camas enable row level security;
alter table public.camas force row level security;
revoke all on public.camas from anon, authenticated;
grant select on public.camas to authenticated;
create policy camas_leer on public.camas for select to authenticated
  using (servicio_id = (select app.servicio_id())
         and (select app.ambito()) in ('jefe', 'personal', 'quirofano'));
call auditoria.activar('public.camas', '{version}');

-- Camas censables del servicio: las activas del catálogo; sin catálogo, el parámetro del jefe.
-- SECURITY INVOKER (cuenta con la RLS de quien llama).
create or replace function app.camas_censables_servicio(servicio uuid)
returns table (camas integer, fuente text)
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select case when n > 0 then n else (select cs.camas_censables from public.configuracion_servicio cs
                                        where cs.servicio_id = camas_censables_servicio.servicio) end,
         case when n > 0 then 'catalogo'
              when (select cs.camas_censables from public.configuracion_servicio cs
                     where cs.servicio_id = camas_censables_servicio.servicio) is not null then 'parametro' end
    from (select count(*)::integer as n from public.camas c
           where c.servicio_id = camas_censables_servicio.servicio and c.activa) x
$$;

-- ── 3. Ocupación ───────────────────────────────────────────────────────────────
-- Se agregan columnas (las de 0016 quedan igual y en el mismo orden): en_espera_cama (ya
-- contaban como ocupadas; ahora se dicen aparte), camas_fuente y sobreocupacion (puntos
-- porcentuales sobre 100). Las de otro servicio siguen sin ocupar cama del servicio.
drop function app.ocupacion_servicio(uuid);
create function app.ocupacion_servicio(servicio uuid)
returns table (estancias_activas integer, en_cama_ajena integer, camas_censables integer,
               porcentaje numeric, en_espera_cama integer, camas_fuente text, sobreocupacion numeric)
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select o.ocupan, o.ajenas, c.camas,
         case when c.camas is not null then round(100.0 * o.ocupan / c.camas, 1) end,
         o.espera, c.fuente,
         case when c.camas is not null then greatest(round(100.0 * o.ocupan / c.camas, 1) - 100, 0) end
    from (select count(*) filter (where e.via_ingreso <> 'otro_servicio')::integer as ocupan,
                 count(*) filter (where e.via_ingreso = 'otro_servicio')::integer as ajenas,
                 count(*) filter (where e.via_ingreso <> 'otro_servicio' and e.cama is null)::integer as espera
            from public.estancias e
           where e.servicio_id = ocupacion_servicio.servicio and e.egreso_en is null) o
    cross join lateral app.camas_censables_servicio(ocupacion_servicio.servicio) c
$$;

-- ── 4. Estancia ────────────────────────────────────────────────────────────────
alter table public.estancias
  add column ingresado_por uuid,
  add column ingresado_sesion uuid,
  add column tratante_temporal boolean not null default false,
  -- El turno del rol que consumió esta estancia y cómo estaba el puntero antes (para devolverlo).
  add column rol_consumido_orden smallint,
  add column rol_previo_orden smallint,
  add column rol_previo_personal_id uuid,
  add column invalidada_en timestamptz,
  add column invalidada_tipo public.invalidacion_estancia,
  add column invalidada_motivo text check (length(trim(invalidada_motivo)) between 1 and 300),
  add column invalidada_por uuid,
  add constraint estancias_ingresado_por_fk foreign key (ingresado_por, servicio_id)
    references public.personal (id, servicio_id),
  add constraint estancias_invalidada_por_fk foreign key (invalidada_por, servicio_id)
    references public.personal (id, servicio_id),
  add constraint estancias_invalidada
    check ((invalidada_en is null) = (invalidada_tipo is null)
           and (invalidada_en is null) = (egreso_tipo is distinct from 'registro_invalido'));
create index estancias_validas_ingreso on public.estancias (servicio_id, ingreso_en) where invalidada_en is null;

-- ── 5. Pendientes ──────────────────────────────────────────────────────────────
-- del_jefe: lo creó el jefe (tarea para el equipo). visto_en/visto_por: alguien del equipo
-- distinto de quien lo creó abrió la ficha; mientras sea nulo, el pendiente manual abierto es
-- "nuevo". Los ya existentes nacen vistos (sin UPDATE: valor por omisión al agregar la columna).
alter table public.pendientes
  add column del_jefe boolean not null default false,
  add column visto_en timestamptz default now(),
  add column visto_por uuid,
  add constraint pendientes_visto_por_fk foreign key (visto_por, servicio_id)
    references public.personal (id, servicio_id);
alter table public.pendientes alter column visto_en drop default;

create or replace function app.censo_fila_fija() returns trigger
language plpgsql as $$
declare
  libres text[] := case tg_table_name
    when 'pendientes' then array['estado', 'cerrado_en', 'cerrado_por', 'cierre_nota', 'cierre_decision', 'datos',
                                 'visto_en', 'visto_por', 'version', 'actualizado_en']
    when 'cirugia_preparacion' then array['ayuno_en', 'ayuno_por', 'indicaciones_en', 'indicaciones_por',
                                          'suspender_anticoagulante_en', 'suspender_anticoagulante_por',
                                          'antibiotico_en', 'antibiotico_por', 'fecha_cirugia', 'version',
                                          'actualizado_en']
    else array['anulado_en', 'anulado_motivo', 'version', 'actualizado_en'] end;
begin
  if (to_jsonb(new) - libres) is distinct from (to_jsonb(old) - libres) then
    raise exception 'Lo capturado en % no se edita: se anula y se captura de nuevo', tg_table_name
      using errcode = 'P0001';
  end if;
  if tg_table_name = 'pendientes' then
    if to_jsonb(old) ->> 'estado' <> 'abierto' and to_jsonb(new) -> 'estado' is distinct from to_jsonb(old) -> 'estado' then
      raise exception 'Un pendiente cerrado no se reabre' using errcode = 'P0001';
    end if;
  elsif tg_table_name <> 'cirugia_preparacion' and to_jsonb(old) -> 'anulado_en' <> 'null'::jsonb
     and (to_jsonb(new) -> 'anulado_en', to_jsonb(new) -> 'anulado_motivo')
         is distinct from (to_jsonb(old) -> 'anulado_en', to_jsonb(old) -> 'anulado_motivo') then
    raise exception 'Una anulación no se deshace' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- ── Impedimentos obsoletos y motivos de gravedad ───────────────────────────────
comment on column public.estancias.impedimentos is
  'OBSOLETA (ronda 2, 0073): eran ejemplos de motivo de gravedad. No se escribe ni se lee; se conserva por los datos ya guardados.';
-- Sugerencias de un toque para el motivo de "grave" (el motivo sigue siendo texto libre).
create or replace function app.motivos_grave() returns text[]
language sql immutable parallel safe as $$
  select array['Posinfartado', 'Traumatismo craneoencefálico', 'Derrame pleural']
$$;

-- ── Ejecución ──────────────────────────────────────────────────────────────────
grant execute on function app.tratante_modo(uuid) to authenticated, service_role;
grant execute on function app.motivos_grave() to authenticated, service_role;
grant execute on function app.camas_censables_servicio(uuid) to authenticated, service_role;
grant execute on function app.ocupacion_servicio(uuid) to authenticated, service_role;
