-- Turnos de atención de la jefatura (BACKLOG C-04, MODELO §6): datos y reglas.
-- Fuente: docs/especificacion/origen/administrativo.md §6.4.
--   [Ángel] turnos limitados por horario y por día; al llegar al cupo o a la hora se corta hasta el
--   día siguiente; se pasa conforme van llegando (numeración en orden, sin prioridades).
--   [Decidido 27-nov] válvula manual: solo el jefe mete un turno fuera de cupo o de horario y
--   queda marcado como tal. El paciente se identifica con afiliación y CURP.
-- Fuera de esta migración (sin decisión del dueño o de otra tarea): desenlaces al cerrar un turno,
-- cierre automático del día, aviso de inactividad, hora estimada, nombre en la tele, kiosko,
-- panel del jefe y pantalla (C-05…C-07), conflictos (C-08).
--
-- 1. configuracion_servicio.turnos_atencion: {} = sin configurar (no se toman turnos); si no,
--    {"dias": [1..7 ISO], "abre": "HH:MM", "cierra": "HH:MM", "cupo": n}. Validado con un check
--    (app.turnos_atencion_validos) igual que src/lib/dominio/turnos.ts.
-- 2. turnos_jornadas: una fila por servicio y día de Mérida; guarda el siguiente número. Se crea
--    al tomar el primer turno del día. Su candado de fila forma en fila a las tomas simultáneas
--    (nadie repite número y el cupo se respeta).
-- 3. turnos: número del día, afiliación, CURP, nombre, motivo, canal y si entró fuera de cupo u
--    horario (solo por la válvula del jefe). Un turno abierto por afiliación y jornada: pedirlo
--    otra vez devuelve el mismo número (doble envío del kiosko).
-- 4. app.fn_tomar_turno (dispositivo de kiosko) y app.fn_turno_jefe (válvula). Solo el jefe lee
--    los turnos; nadie los inserta directo.

-- ── 1. Configuración ───────────────────────────────────────────────────────────
create or replace function app.turnos_atencion_validos(t jsonb) returns boolean
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select jsonb_typeof(t) = 'object' and (
    t = '{}'::jsonb or (
      (select count(*) from jsonb_object_keys(t)) = 4
      and jsonb_typeof(t -> 'dias') = 'array'
      and jsonb_array_length(t -> 'dias') between 1 and 7
      and not exists (select from jsonb_array_elements(t -> 'dias') d
                       where jsonb_typeof(d) <> 'number' or d::text !~ '^[1-7]$')
      and (select count(distinct d::text) from jsonb_array_elements(t -> 'dias') d)
          = jsonb_array_length(t -> 'dias')
      and jsonb_typeof(t -> 'abre') = 'string' and (t ->> 'abre') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      and jsonb_typeof(t -> 'cierra') = 'string' and (t ->> 'cierra') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      and (t ->> 'abre') < (t ->> 'cierra')
      and jsonb_typeof(t -> 'cupo') = 'number' and (t ->> 'cupo') ~ '^[0-9]{1,3}$'
      and (t ->> 'cupo')::integer between 1 and 500
    )
  )
$$;

alter table public.configuracion_servicio
  add constraint configuracion_turnos_atencion_validos
  check (app.turnos_atencion_validos(turnos_atencion));

-- ── 2–3. Tablas ────────────────────────────────────────────────────────────────
create type public.motivo_turno as enum ('fecha_cirugia', 'duda', 'conflicto', 'otro');
create type public.canal_turno as enum ('qr', 'tablet', 'jefe');

create table public.turnos_jornadas (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  fecha date not null,
  siguiente_numero integer not null default 1 check (siguiente_numero > 0),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  unique (servicio_id, fecha),
  unique (id, servicio_id)
);

create table public.turnos (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  jornada_id uuid not null,
  numero integer not null check (numero > 0),
  nss char(10) check (nss ~ '^[0-9]{10}$'),
  curp char(18),
  nombre text not null check (length(trim(nombre)) between 3 and 160),
  motivo public.motivo_turno not null,
  canal public.canal_turno not null,
  fuera_de_cupo boolean not null default false,
  tomado_en timestamptz not null default now(),
  llamado_en timestamptz,
  cerrado_en timestamptz,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (jornada_id, servicio_id) references public.turnos_jornadas (id, servicio_id),
  unique (jornada_id, numero),
  -- Por el kiosko siempre llegan afiliación y CURP; solo la válvula del jefe puede omitirlas.
  check (canal = 'jefe' or (nss is not null and curp is not null)),
  check (fuera_de_cupo = false or canal = 'jefe'),
  check (cerrado_en is null or cerrado_en >= tomado_en)
);

create unique index turnos_abierto_por_afiliacion
  on public.turnos (jornada_id, nss) where cerrado_en is null and nss is not null;
create index turnos_servicio on public.turnos (servicio_id, tomado_en);

create trigger tocar before update on public.turnos_jornadas
  for each row execute function app.tocar_fila();
create trigger tocar before update on public.turnos
  for each row execute function app.tocar_fila();

alter table public.turnos_jornadas enable row level security;
alter table public.turnos_jornadas force row level security;
alter table public.turnos enable row level security;
alter table public.turnos force row level security;

revoke all on public.turnos_jornadas, public.turnos from anon, authenticated;
grant select on public.turnos_jornadas to authenticated;
grant select on public.turnos to authenticated;
-- El panel del jefe (C-06) llama y cierra; los desenlaces esperan decisión del dueño.
grant update (llamado_en, cerrado_en) on public.turnos to authenticated;

create policy turnos_jornadas_leer_jefe on public.turnos_jornadas for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.es_jefe()));
create policy turnos_leer_jefe on public.turnos for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.es_jefe()));
create policy turnos_editar_jefe on public.turnos for update to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.es_jefe()))
  with check (servicio_id = (select app.servicio_id()));

-- La jornada solo guarda el contador: un UPDATE que solo lo mueve no deja fila de bitácora.
call auditoria.activar('public.turnos_jornadas', '{siguiente_numero}');
call auditoria.activar('public.turnos', '{version}');

-- ── 4. Tomar turno ─────────────────────────────────────────────────────────────
-- Núcleo compartido (sin EXECUTE para nadie): numera con el candado de la jornada.
--   p_valvula = false: kiosko; fuera de días/horario → GT001, sin cupo → GT002.
--   p_valvula = true: jefe; entra siempre y queda marcado si estaba fuera de cupo u horario.
create or replace function app.tomar_turno(
  p_servicio uuid, p_nss text, p_curp text, p_nombre text, p_motivo public.motivo_turno,
  p_canal public.canal_turno, p_valvula boolean
) returns public.turnos
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid;
  v_config jsonb;
  v_ahora timestamp := now() at time zone 'America/Merida';
  v_fecha date := (now() at time zone 'America/Merida')::date;
  v_jornada public.turnos_jornadas;
  v_dentro boolean;
  v_usados integer;
  v_existente public.turnos;
  v_turno public.turnos;
  v_nss text := app.nss_canonico(p_nss);
  v_curp text := app.normalizar_curp(p_curp);
begin
  if p_nss is not null and trim(p_nss) <> '' and v_nss is null then
    raise exception 'Número de afiliación no válido' using errcode = '22023';
  end if;
  if p_curp is not null and trim(p_curp) <> '' and not coalesce(app.curp_valida(v_curp), false) then
    raise exception 'CURP no válida' using errcode = '22023';
  end if;

  select s.unidad_id, c.turnos_atencion into v_unidad, v_config
    from public.servicios s
    join public.configuracion_servicio c on c.servicio_id = s.id
   where s.id = p_servicio and s.activo;
  if v_unidad is null then
    raise exception 'Servicio sin configuración' using errcode = 'P0002';
  end if;

  insert into public.turnos_jornadas (unidad_id, servicio_id, fecha)
  values (v_unidad, p_servicio, v_fecha)
  on conflict (servicio_id, fecha) do nothing;
  select * into v_jornada from public.turnos_jornadas j
   where j.servicio_id = p_servicio and j.fecha = v_fecha
     for update;

  -- Doble envío del mismo paciente: el turno que ya tiene abierto hoy.
  if v_nss is not null then
    select * into v_existente from public.turnos t
     where t.jornada_id = v_jornada.id and t.nss = v_nss and t.cerrado_en is null;
    if v_existente.id is not null then
      return v_existente;
    end if;
  end if;

  v_dentro := v_config <> '{}'::jsonb
    and extract(isodow from v_fecha)::integer in (select d::integer from jsonb_array_elements_text(v_config -> 'dias') d)
    and v_ahora::time >= (v_config ->> 'abre')::time
    and v_ahora::time < (v_config ->> 'cierra')::time;
  if not v_dentro and not p_valvula then
    raise exception 'Fuera del horario de atención' using errcode = 'GT001';
  end if;

  select count(*) into v_usados from public.turnos t
   where t.jornada_id = v_jornada.id and not t.fuera_de_cupo;
  if v_dentro and v_usados >= (v_config ->> 'cupo')::integer then
    v_dentro := false;
    if not p_valvula then
      raise exception 'Por hoy ya no hay turnos' using errcode = 'GT002';
    end if;
  end if;

  insert into public.turnos (unidad_id, servicio_id, jornada_id, numero, nss, curp, nombre, motivo,
                             canal, fuera_de_cupo)
  values (v_unidad, p_servicio, v_jornada.id, v_jornada.siguiente_numero, v_nss, v_curp,
          trim(p_nombre), p_motivo, p_canal, p_valvula and not v_dentro)
  returning * into v_turno;
  update public.turnos_jornadas set siguiente_numero = siguiente_numero + 1 where id = v_jornada.id;
  return v_turno;
end $$;

-- Dispositivo de kiosko (QR o tablet). Devuelve solo el número y la fecha.
create or replace function app.fn_tomar_turno(
  p_nss text, p_curp text, p_nombre text, p_motivo public.motivo_turno, p_canal public.canal_turno
) returns table (numero integer, fecha date)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_sesion public.sesiones_dispositivo := app.sesion();
  v_turno public.turnos;
begin
  if v_sesion.id is null or v_sesion.ambito <> 'kiosko' then
    raise exception 'Solo desde el kiosko del servicio' using errcode = '42501';
  end if;
  if p_canal not in ('qr', 'tablet') or app.nss_canonico(p_nss) is null
     or coalesce(trim(p_curp), '') = '' then
    raise exception 'Faltan la afiliación o la CURP' using errcode = '22023';
  end if;
  v_turno := app.tomar_turno(v_sesion.servicio_id, p_nss, p_curp, p_nombre, p_motivo, p_canal, false);
  return query select v_turno.numero, app.fecha_merida(v_turno.tomado_en);
end $$;

-- Válvula del jefe: entra aunque no haya cupo o esté fuera de horario (queda marcado).
create or replace function app.fn_turno_jefe(
  p_nombre text, p_motivo public.motivo_turno, p_nss text default null, p_curp text default null
) returns public.turnos
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe cuela turnos' using errcode = '42501';
  end if;
  return app.tomar_turno(app.servicio_id(), p_nss, p_curp, p_nombre, p_motivo, 'jefe', true);
end $$;

-- Ejecución (0015; misma lista en 999).
revoke all on function app.turnos_atencion_validos(jsonb) from public, anon;
revoke all on function app.tomar_turno(uuid, text, text, text, public.motivo_turno, public.canal_turno, boolean)
  from public, anon, authenticated;
revoke all on function app.fn_tomar_turno(text, text, text, public.motivo_turno, public.canal_turno)
  from public, anon;
revoke all on function app.fn_turno_jefe(text, public.motivo_turno, text, text) from public, anon;
grant execute on function app.turnos_atencion_validos(jsonb) to authenticated, service_role;
grant execute on function app.fn_tomar_turno(text, text, text, public.motivo_turno, public.canal_turno)
  to authenticated;
grant execute on function app.fn_turno_jefe(text, public.motivo_turno, text, text) to authenticated;
