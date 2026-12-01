-- Residentes aparte (docs/decisiones/2026-11-30-residentes-y-guardias.md): identidad común en
-- public.personal; lo propio de cada tipo en su tabla 1:1.
--
--   personal       id, unidad, servicio, tipo, nombre, activo, cuenta (auth_user_id, segundo
--                  factor), Telegram, versión. Es lo que usan enlaces, dispositivos, PIN,
--                  sesiones, auditoría y todas las llaves foráneas "quién capturó".
--   medicos_base   matrícula (obligatoria), turno, lugar en el rol de médico tratante.
--   residentes     matrícula (opcional), grado R1–R4, rotante y fin de rotación (el último día
--                  con acceso: sustituye a personal.acceso_hasta). La guardia es una ASIGNACIÓN
--                  con vigencia (0172), no un campo.
--
-- Garantías (ningún tipo guarda campos del otro):
--   · Cada tabla propia apunta a personal por (id, servicio, tipo) con su tipo fijo por check:
--     una fila de medicos_base solo puede colgar de un médico de base y una de residentes solo
--     de un residente. Cambiar personal.tipo con fila propia falla (llave foránea).
--   · Llave primaria = personal_id: a lo más una fila propia.
--   · Disparador de restricción DIFERIDO (al confirmar la transacción): todo médico de base
--     tiene exactamente su fila en medicos_base y ninguna en residentes; todo residente al revés;
--     el jefe no tiene ninguna (es la cuenta de jefatura; el jefe suplente es un médico de base).
--     Por eso las altas van por app.fn_alta_medico_base / app.fn_alta_residente (0173), que
--     insertan las dos filas en una transacción.
--   · Matrícula única en la unidad entre las dos tablas.
--
-- Datos: se copian de personal SIN cambiar ids (enlaces, sesiones, PIN, auditoría y todas las
-- llaves siguen apuntando a la misma fila). Antes de retirar columnas (0175) se archiva una foto
-- de las columnas trasladadas de cada fila en privado.personal_columnas_retiradas, también lo
-- que no tiene lugar en el modelo nuevo (p. ej. un turno capturado a un residente): no se pierde
-- nada. Idempotente: tablas y copias con "if not exists" / "on conflict do nothing".

-- ── Llave compuesta para que las tablas propias fijen el tipo ──────────────────
do $$
begin
  if not exists (select from pg_constraint where conname = 'personal_id_servicio_tipo_unico'
                    and conrelid = 'public.personal'::regclass) then
    alter table public.personal
      add constraint personal_id_servicio_tipo_unico unique (id, servicio_id, tipo);
  end if;
end $$;

-- ── Médicos de base ────────────────────────────────────────────────────────────
create table if not exists public.medicos_base (
  personal_id uuid primary key,
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  tipo public.tipo_personal not null default 'medico_base' check (tipo = 'medico_base'),
  -- Se identifican por matrícula (Parte XI §11.4).
  matricula text not null check (matricula ~ '^[0-9]{5,12}$'),
  turno public.turno_laboral,
  -- Lugar en el rol de médico tratante; nulo = no entra al rol.
  orden_rol smallint check (orden_rol > 0),
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  constraint medicos_base_personal foreign key (personal_id, servicio_id, tipo)
    references public.personal (id, servicio_id, tipo),
  -- Diferible: el jefe intercambia dos lugares del rol en una transacción (app.fn_ordenar_rol).
  constraint medicos_base_orden_rol_unico unique (servicio_id, orden_rol) deferrable initially immediate
);
create unique index if not exists medicos_base_matricula_unica on public.medicos_base (unidad_id, matricula);

-- ── Residentes ─────────────────────────────────────────────────────────────────
create table if not exists public.residentes (
  personal_id uuid primary key,
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  tipo public.tipo_personal not null default 'residente' check (tipo = 'residente'),
  matricula text check (matricula ~ '^[0-9]{5,12}$'),
  grado text check (grado in ('R1', 'R2', 'R3', 'R4')),
  -- Rotante (de otro hospital o especialidad): fecha de fin opcional. Desde el día siguiente a
  -- fin_rotacion su acceso se apaga solo y se avisa al jefe 7 días antes (0080).
  rotante boolean not null default false,
  fin_rotacion date,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  constraint residentes_personal foreign key (personal_id, servicio_id, tipo)
    references public.personal (id, servicio_id, tipo),
  constraint residentes_fin_solo_rotante check (fin_rotacion is null or rotante),
  -- Para las asignaciones de guardia (0172): residente del mismo servicio.
  constraint residentes_id_servicio unique (personal_id, servicio_id)
);
create unique index if not exists residentes_matricula_unica
  on public.residentes (unidad_id, matricula) where matricula is not null;
create index if not exists residentes_fin_rotacion
  on public.residentes (fin_rotacion) where fin_rotacion is not null;

-- ── Copia de los datos existentes (mismos ids) ─────────────────────────────────
-- Se lee personal con to_jsonb para que esta migración siga corriendo aunque las columnas ya
-- se hayan retirado (re-ejecución tras 0175): sin columnas no hay nada que copiar.
create table if not exists privado.personal_columnas_retiradas (
  personal_id uuid primary key references public.personal (id),
  tipo public.tipo_personal not null,
  columnas jsonb not null,
  archivado_en timestamptz not null default now()
);
alter table privado.personal_columnas_retiradas enable row level security;
revoke all on privado.personal_columnas_retiradas from public, anon, authenticated, service_role;

insert into privado.personal_columnas_retiradas (personal_id, tipo, columnas)
select p.id, p.tipo,
       jsonb_strip_nulls(jsonb_build_object(
         'matricula', j ->> 'matricula', 'grado', j ->> 'grado', 'turno', j ->> 'turno',
         'orden_rol', j -> 'orden_rol', 'acceso_hasta', j ->> 'acceso_hasta'))
  from public.personal p
  cross join lateral (select to_jsonb(p) as j) x
 where j ?| array['matricula', 'grado', 'turno', 'orden_rol', 'acceso_hasta']
on conflict (personal_id) do nothing;

-- Médico de base sin matrícula no puede existir (check de 0003), así que la copia es directa.
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
select p.id, p.unidad_id, p.servicio_id, c.columnas ->> 'matricula',
       (c.columnas ->> 'turno')::public.turno_laboral, (c.columnas ->> 'orden_rol')::smallint
  from public.personal p
  join privado.personal_columnas_retiradas c on c.personal_id = p.id
 where p.tipo = 'medico_base'
on conflict (personal_id) do nothing;

-- Residente: grado y matrícula; quien tenía fecha de fin de acceso era rotante. Una matrícula
-- repetida con un médico de base (no debía pasar: el índice era de toda la unidad) se queda
-- solo en el archivo.
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado, rotante, fin_rotacion)
select p.id, p.unidad_id, p.servicio_id,
       case when not exists (select from public.medicos_base m
                              where m.unidad_id = p.unidad_id and m.matricula = c.columnas ->> 'matricula')
            then c.columnas ->> 'matricula' end,
       c.columnas ->> 'grado',
       c.columnas ? 'acceso_hasta', (c.columnas ->> 'acceso_hasta')::date
  from public.personal p
  join privado.personal_columnas_retiradas c on c.personal_id = p.id
 where p.tipo = 'residente'
on conflict (personal_id) do nothing;

-- Residentes que no tenían ninguna columna propia (sin fila en el archivo).
insert into public.residentes (personal_id, unidad_id, servicio_id)
select p.id, p.unidad_id, p.servicio_id from public.personal p
 where p.tipo = 'residente'
on conflict (personal_id) do nothing;

-- ── Matrícula única en la unidad entre las dos tablas ──────────────────────────
create or replace function app.matricula_libre() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.matricula is not null and (
       (tg_table_name = 'residentes' and exists (
          select from public.medicos_base m where m.unidad_id = new.unidad_id and m.matricula = new.matricula))
    or (tg_table_name = 'medicos_base' and exists (
          select from public.residentes r where r.unidad_id = new.unidad_id and r.matricula = new.matricula
             and r.personal_id <> new.personal_id))) then
    raise exception 'Ya hay alguien con esa matrícula en la unidad (matricula)' using errcode = '23505';
  end if;
  return new;
end $$;
revoke all on function app.matricula_libre() from public, anon, authenticated, service_role;

drop trigger if exists matricula_libre on public.medicos_base;
create trigger matricula_libre before insert or update of matricula on public.medicos_base
  for each row execute function app.matricula_libre();
drop trigger if exists matricula_libre on public.residentes;
create trigger matricula_libre before insert or update of matricula on public.residentes
  for each row execute function app.matricula_libre();

-- La identidad de la fila propia no cambia (persona, servicio, unidad, tipo).
create or replace function app.datos_propios_identidad() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if (new.personal_id, new.servicio_id, new.unidad_id, new.tipo, new.creado_en)
     is distinct from (old.personal_id, old.servicio_id, old.unidad_id, old.tipo, old.creado_en) then
    raise exception 'La persona de estos datos no cambia' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.datos_propios_identidad() from public, anon, authenticated, service_role;

drop trigger if exists identidad on public.medicos_base;
create trigger identidad before update on public.medicos_base
  for each row execute function app.datos_propios_identidad();
drop trigger if exists identidad on public.residentes;
create trigger identidad before update on public.residentes
  for each row execute function app.datos_propios_identidad();

drop trigger if exists tocar on public.medicos_base;
create trigger tocar before update on public.medicos_base
  for each row execute function app.tocar_fila();
drop trigger if exists tocar on public.residentes;
create trigger tocar before update on public.residentes
  for each row execute function app.tocar_fila();

-- ── Exactamente su fila propia (al confirmar) ──────────────────────────────────
create or replace function app.verificar_datos_propios() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_fila jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
  v_id uuid := coalesce(v_fila ->> 'personal_id', v_fila ->> 'id')::uuid;
  p public.personal;
  en_base boolean;
  en_residentes boolean;
begin
  select * into p from public.personal x where x.id = v_id;
  if p.id is null then
    return null;
  end if;
  en_base := exists (select from public.medicos_base m where m.personal_id = p.id);
  en_residentes := exists (select from public.residentes r where r.personal_id = p.id);
  if (p.tipo = 'medico_base' and (not en_base or en_residentes))
     or (p.tipo = 'residente' and (not en_residentes or en_base))
     or (p.tipo = 'jefe' and (en_base or en_residentes)) then
    raise exception 'Cada persona lleva exactamente los datos de su tipo (%): % no los tiene completos',
      p.tipo, p.nombre_completo using errcode = '23514';
  end if;
  return null;
end $$;
revoke all on function app.verificar_datos_propios() from public, anon, authenticated, service_role;

drop trigger if exists datos_propios on public.personal;
create constraint trigger datos_propios after insert or update of tipo on public.personal
  deferrable initially deferred for each row execute function app.verificar_datos_propios();
drop trigger if exists datos_propios on public.medicos_base;
create constraint trigger datos_propios after delete on public.medicos_base
  deferrable initially deferred for each row execute function app.verificar_datos_propios();
drop trigger if exists datos_propios on public.residentes;
create constraint trigger datos_propios after delete on public.residentes
  deferrable initially deferred for each row execute function app.verificar_datos_propios();

-- La baja saca del rol (antes lo hacía la app sobre personal.orden_rol).
create or replace function app.baja_sale_del_rol() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update public.medicos_base set orden_rol = null where personal_id = new.id and orden_rol is not null;
  return null;
end $$;
revoke all on function app.baja_sale_del_rol() from public, anon, authenticated, service_role;
drop trigger if exists baja_sale_del_rol on public.personal;
create trigger baja_sale_del_rol after update of activo on public.personal
  for each row when (old.activo and not new.activo) execute function app.baja_sale_del_rol();

-- ── Seguridad ──────────────────────────────────────────────────────────────────
alter table public.medicos_base enable row level security;
alter table public.medicos_base force row level security;
alter table public.residentes enable row level security;
alter table public.residentes force row level security;

-- Sin privilegios implícitos (guarda 16). Altas solo por funciones (0173): sin insert directo.
revoke all on public.medicos_base from public, anon, authenticated, service_role;
revoke all on public.residentes from public, anon, authenticated, service_role;
grant select on public.medicos_base to authenticated;
grant select on public.residentes to authenticated;
grant update (matricula, turno, orden_rol) on public.medicos_base to authenticated;
grant update (matricula, grado, rotante, fin_rotacion) on public.residentes to authenticated;

-- Leer: como personal (el jefe todo su servicio; los dispositivos del personal y de quirófano
-- solo lo de las personas activas, que es lo que les deja ver la RLS de personal).
drop policy if exists medicos_base_leer on public.medicos_base;
create policy medicos_base_leer on public.medicos_base for select to authenticated
  using (servicio_id = (select app.servicio_id())
         and ((select app.es_jefe())
              or ((select app.ambito()) in ('personal', 'quirofano')
                  and exists (select from public.personal p where p.id = personal_id))));
drop policy if exists medicos_base_editar_jefe on public.medicos_base;
create policy medicos_base_editar_jefe on public.medicos_base for update to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.es_jefe()))
  with check (servicio_id = (select app.servicio_id()));

drop policy if exists residentes_leer on public.residentes;
create policy residentes_leer on public.residentes for select to authenticated
  using (servicio_id = (select app.servicio_id())
         and ((select app.es_jefe())
              or ((select app.ambito()) in ('personal', 'quirofano')
                  and exists (select from public.personal p where p.id = personal_id))));
drop policy if exists residentes_editar_jefe on public.residentes;
create policy residentes_editar_jefe on public.residentes for update to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.es_jefe()))
  with check (servicio_id = (select app.servicio_id()));

call auditoria.activar('public.medicos_base', '{}', '{personal_id}');
call auditoria.activar('public.residentes', '{}', '{personal_id}');
