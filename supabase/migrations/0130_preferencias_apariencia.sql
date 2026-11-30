-- 0130 · Apariencia por persona (docs/decisiones/2026-11-30-tema-por-usuario.md)
--
-- Cada persona (jefe, médico de base, residente) elige para SU aplicación:
--   · tema_claro: el color del modo claro ('actual' azul tenue, 'verde' institucional,
--     'acero' azul acero, 'piedra' piedra y grafito). De fábrica: 'actual' (corrección del dueño).
--   · intensidad: 40 a 140 % en pasos de 5 (de fábrica 100).
--   · apariencia: 'clara', 'oscura' o 'automatica' (sigue al sistema; de fábrica).
-- El modo oscuro no tiene variantes todavía: si llegan, serán otra columna (p. ej. tema_oscuro)
-- con su propio catálogo, sin tocar estas.
--
-- La preferencia sigue a la persona en todos sus dispositivos. La computadora compartida del
-- piso usa SIEMPRE la de fábrica, aunque alguien la desbloquee con su PIN: ni se lee ni se guarda
-- la de esa persona ahí.
--
--  · public.preferencias_apariencia: una fila por persona. RLS activo y forzado; cada quien lee
--    solo la suya; nadie escribe directo (ni delete): se escribe con app.fn_guardar_apariencia.
--  · app.fn_mi_apariencia(): la que toca aplicar a quien llama (o la de fábrica).
--  · app.fn_guardar_apariencia(tema, intensidad, apariencia): guarda la propia.
-- Privilegios explícitos y mínimos (lección de staging, 0102): authenticated solo SELECT con su
-- política y EXECUTE de las dos funciones; service_role nada.

create table public.preferencias_apariencia (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  personal_id uuid not null unique,
  tema_claro text not null default 'actual'
    check (tema_claro in ('actual', 'verde', 'acero', 'piedra')),
  intensidad smallint not null default 100
    check (intensidad between 40 and 140 and intensidad % 5 = 0),
  apariencia text not null default 'automatica'
    check (apariencia in ('clara', 'oscura', 'automatica')),
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (personal_id, servicio_id) references public.personal (id, servicio_id)
);
create trigger tocar before update on public.preferencias_apariencia
  for each row execute function app.tocar_fila();

alter table public.preferencias_apariencia enable row level security;
alter table public.preferencias_apariencia force row level security;
revoke all on public.preferencias_apariencia from anon, authenticated, service_role;
grant select on public.preferencias_apariencia to authenticated;
-- Cada quien lee solo la suya (dispositivo con su nombre o cuenta del jefe), nunca en la
-- computadora compartida del piso.
create policy preferencias_apariencia_leer_propia on public.preferencias_apariencia
  for select to authenticated
  using (servicio_id = (select app.servicio_id())
         and not coalesce((select (app.sesion()).compartida), false)
         and personal_id = coalesce((select app.personal_declarado()), (select (app.jefe()).id)));
call auditoria.activar('public.preferencias_apariencia', '{version}');

-- ── Quién elige ────────────────────────────────────────────────────────────────
-- La persona del dispositivo (aunque esté bloqueado por inactividad: el tema no es un dato
-- clínico y así la pantalla de desbloqueo ya trae el suyo) o el jefe con su cuenta. Nula en la
-- computadora compartida del piso, en una sesión revocada o sin sesión.
create or replace function app.persona_apariencia() returns uuid
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.sesiones_dispositivo;
begin
  select d.* into s
    from public.sesiones_dispositivo d
    join public.servicios sv on sv.id = d.servicio_id and sv.activo
   where d.id = auth.uid() and d.revocada_en is null and app.estado_de_sesion(d) <> 'cerrada';
  if s.id is not null then
    if s.compartida then
      return null;
    end if;
    return s.personal_declarado_id;
  end if;
  return (app.jefe()).id;
end $$;

-- ── Leer la que toca aplicar ───────────────────────────────────────────────────
-- Siempre devuelve una fila: la de la persona o la de fábrica (de_fabrica = true cuando no hay
-- persona, en la computadora del piso o si la persona nunca eligió). editable: si quien llama
-- puede guardar la suya.
create or replace function app.fn_mi_apariencia()
returns table (tema_claro text, intensidad integer, apariencia text, de_fabrica boolean, editable boolean)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with yo as (select app.persona_apariencia() as id)
  select coalesce(p.tema_claro, 'actual'), coalesce(p.intensidad, 100)::integer,
         coalesce(p.apariencia, 'automatica'), p.id is null, yo.id is not null
    from yo
    left join public.preferencias_apariencia p on p.personal_id = yo.id
$$;

-- ── Guardar la propia ──────────────────────────────────────────────────────────
-- Upsert de la fila de la persona. En la computadora del piso o sin persona: 42501.
create or replace function app.fn_guardar_apariencia(
  p_tema_claro text, p_intensidad integer, p_apariencia text
) returns table (tema_claro text, intensidad integer, apariencia text)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_yo uuid := app.persona_apariencia();
  v_persona public.personal;
begin
  if v_yo is null then
    raise exception 'La apariencia solo se guarda desde tu propio dispositivo o tu cuenta'
      using errcode = '42501';
  end if;
  if p_tema_claro is null or p_tema_claro not in ('actual', 'verde', 'acero', 'piedra') then
    raise exception 'Tema desconocido: %', p_tema_claro using errcode = '22023';
  end if;
  if p_intensidad is null or p_intensidad not between 40 and 140 or p_intensidad % 5 <> 0 then
    raise exception 'Intensidad fuera de rango: %', p_intensidad using errcode = '22023';
  end if;
  if p_apariencia is null or p_apariencia not in ('clara', 'oscura', 'automatica') then
    raise exception 'Apariencia desconocida: %', p_apariencia using errcode = '22023';
  end if;
  select * into v_persona from public.personal where id = v_yo and activo;
  if v_persona.id is null then
    raise exception 'Persona inactiva' using errcode = '42501';
  end if;

  insert into public.preferencias_apariencia as x
         (unidad_id, servicio_id, personal_id, tema_claro, intensidad, apariencia)
  values (v_persona.unidad_id, v_persona.servicio_id, v_persona.id,
          p_tema_claro, p_intensidad, p_apariencia)
  on conflict (personal_id) do update
     set tema_claro = excluded.tema_claro, intensidad = excluded.intensidad,
         apariencia = excluded.apariencia
   where (x.tema_claro, x.intensidad, x.apariencia)
         is distinct from (excluded.tema_claro, excluded.intensidad, excluded.apariencia);

  return query select p_tema_claro, p_intensidad, p_apariencia;
end $$;

revoke all on function app.persona_apariencia() from public, anon, authenticated;
revoke all on function app.fn_mi_apariencia() from public, anon;
revoke all on function app.fn_guardar_apariencia(text, integer, text) from public, anon;
grant execute on function app.fn_mi_apariencia() to authenticated;
grant execute on function app.fn_guardar_apariencia(text, integer, text) to authenticated;
