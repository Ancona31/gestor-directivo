-- Jefatura (Fase 1): plantilla del personal y rol de médico tratante.
-- Fuentes: docs/especificacion/origen/administrativo.md §2 (plantilla), decisiones del
-- 28-nov-2026 "Rol de médico tratante (reglas confirmadas)", BACKLOG C-01.
--
-- 1. asignaciones_semanales: días quirúrgicos y de consulta de cada persona ("el doctor Ordaz
--    opera los martes y los jueves, en el turno matutino"). Solo las dos actividades que dijo
--    Ángel (quirófano y consulta); piso y guardia quedan fuera hasta que se hable de ellas.
--    Sin delete: lo que se quita se anula (anulado_en). Una asignación vigente por persona,
--    día y actividad.
-- 2. app.fn_ordenar_rol(orden): el jefe fija de una vez el orden del rol (1, 2, 3…) con los
--    médicos de base activos que le pase; los que no estén en la lista salen del rol. Corre
--    como quien llama (RLS y grants del jefe sobre personal) y difiere la unicidad del lugar
--    para poder intercambiar lugares en una sola transacción.
-- 3. app.rol_del_servicio(fecha): vista del rol para la pantalla del jefe: lugar, si está
--    ausente esa fecha (no entra al rol mientras dure la ausencia), quién fue el último y quién
--    sigue. "Sigue" usa la MISMA regla que app.asignar_medico_rol (0016) sin mover el puntero;
--    la prueba 030 compara ambas.

-- ── 1. Días quirúrgicos y de consulta ──────────────────────────────────────────
create type public.actividad_semanal as enum ('quirofano', 'consulta');

create table public.asignaciones_semanales (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  personal_id uuid not null,
  -- ISO: 1 = lunes … 7 = domingo
  dia_semana smallint not null check (dia_semana between 1 and 7),
  actividad public.actividad_semanal not null,
  turno public.turno_laboral,
  anulado_en timestamptz,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (personal_id, servicio_id) references public.personal (id, servicio_id)
);

create unique index asignaciones_semanales_vigente
  on public.asignaciones_semanales (personal_id, dia_semana, actividad) where anulado_en is null;
create index asignaciones_semanales_servicio
  on public.asignaciones_semanales (servicio_id, dia_semana) where anulado_en is null;

create trigger tocar before update on public.asignaciones_semanales
  for each row execute function app.tocar_fila();

-- Una asignación anulada no revive ni cambia de persona, día o actividad (se crea otra).
create or replace function app.asignacion_semanal_definitiva() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if old.anulado_en is not null then
    raise exception 'Una asignación anulada no se modifica' using errcode = 'P0001';
  end if;
  if (new.personal_id, new.dia_semana, new.actividad, new.servicio_id, new.unidad_id)
     is distinct from (old.personal_id, old.dia_semana, old.actividad, old.servicio_id, old.unidad_id) then
    raise exception 'La persona, el día y la actividad de una asignación no cambian' using errcode = 'P0001';
  end if;
  if new.anulado_en is not null then
    new.anulado_en := now();
  end if;
  return new;
end $$;

create trigger definitiva before update on public.asignaciones_semanales
  for each row execute function app.asignacion_semanal_definitiva();

alter table public.asignaciones_semanales enable row level security;
alter table public.asignaciones_semanales force row level security;

revoke all on public.asignaciones_semanales from anon, authenticated;
grant select on public.asignaciones_semanales to authenticated;
grant insert (unidad_id, servicio_id, personal_id, dia_semana, actividad, turno)
  on public.asignaciones_semanales to authenticated;
grant update (turno, anulado_en) on public.asignaciones_semanales to authenticated;

-- El personal la lee (plantilla, programación); el jefe la da de alta, corrige y anula.
create policy asignaciones_leer on public.asignaciones_semanales for select to authenticated
  using (servicio_id = (select app.servicio_id())
         and (select app.ambito()) in ('jefe', 'personal', 'quirofano'));
create policy asignaciones_alta_jefe on public.asignaciones_semanales for insert to authenticated
  with check (servicio_id = (select app.servicio_id()) and unidad_id = (select app.unidad_id())
              and (select app.es_jefe()));
create policy asignaciones_editar_jefe on public.asignaciones_semanales for update to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.es_jefe()))
  with check (servicio_id = (select app.servicio_id()));

call auditoria.activar('public.asignaciones_semanales', '{version}');

-- ── 2. Ordenar el rol ──────────────────────────────────────────────────────────
-- Devuelve cuántos médicos quedaron en el rol. Errores: 42501 (no es el jefe), 22023 (lista
-- con repetidos o con alguien que no es médico de base activo del servicio).
create or replace function app.fn_ordenar_rol(orden uuid[])
returns integer
language plpgsql set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_total integer := coalesce(cardinality(orden), 0);
  v_validos integer;
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe ordena el rol' using errcode = '42501';
  end if;
  if v_total <> (select count(distinct x) from unnest(orden) x where x is not null) then
    raise exception 'El rol no puede repetir ni dejar huecos' using errcode = '22023';
  end if;
  select count(*) into v_validos
    from public.personal p
   where p.id = any (orden) and p.servicio_id = v_servicio
     and p.tipo = 'medico_base' and p.activo;
  if v_validos <> v_total then
    raise exception 'En el rol solo entran médicos de base activos del servicio' using errcode = '22023';
  end if;

  set constraints public.personal_orden_rol_unico deferred;
  update public.personal p set orden_rol = null
   where p.servicio_id = v_servicio and p.orden_rol is not null and not (p.id = any (orden));
  update public.personal p set orden_rol = o.lugar
    from unnest(orden) with ordinality as o (id, lugar)
   where p.id = o.id and p.servicio_id = v_servicio and p.orden_rol is distinct from o.lugar;
  set constraints public.personal_orden_rol_unico immediate;
  return v_total;
end $$;

-- ── 3. Rol para la pantalla del jefe ───────────────────────────────────────────
create or replace function app.rol_del_servicio(fecha date default null)
returns table (personal_id uuid, nombre_completo text, orden_rol smallint, ausente boolean,
               ausente_hasta date, ultimo boolean, siguiente boolean)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_fecha date := coalesce(fecha, app.fecha_merida(now()));
  v_ultimo_orden smallint;
  v_ultimo uuid;
  v_siguiente uuid;
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe del servicio' using errcode = '42501';
  end if;
  select r.ultimo_orden, r.ultimo_personal_id into v_ultimo_orden, v_ultimo
    from public.rol_tratante r where r.servicio_id = v_servicio;

  -- Misma regla que app.asignar_medico_rol (0016), sin mover el puntero.
  select p.id into v_siguiente
    from public.personal p
   where p.servicio_id = v_servicio and p.tipo = 'medico_base' and p.activo and p.orden_rol is not null
     and not app.personal_ausente(p.id, v_fecha)
   order by (p.orden_rol <= coalesce(v_ultimo_orden, 0)), p.orden_rol
   limit 1;

  return query
    select p.id, p.nombre_completo, p.orden_rol, a.hasta is not null, a.hasta,
           coalesce(p.id = v_ultimo, false), coalesce(p.id = v_siguiente, false)
      from public.personal p
      left join lateral (
        select max(x.hasta) as hasta from public.ausentismos x
         where x.personal_id = p.id and x.anulado_en is null and v_fecha between x.desde and x.hasta
      ) a on true
     where p.servicio_id = v_servicio and p.tipo = 'medico_base' and p.activo
     order by p.orden_rol nulls last, p.nombre_completo;
end $$;

-- Ejecución (0015: las funciones nuevas nacen sin EXECUTE; misma lista en 999).
revoke all on function app.fn_ordenar_rol(uuid[]) from public, anon;
revoke all on function app.rol_del_servicio(date) from public, anon;
grant execute on function app.fn_ordenar_rol(uuid[]) to authenticated;
grant execute on function app.rol_del_servicio(date) to authenticated;
-- app.asignacion_semanal_definitiva: disparador, sin nadie.
revoke all on function app.asignacion_semanal_definitiva() from public, anon, authenticated;
