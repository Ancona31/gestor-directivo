-- 0290 · «Mi vista» del censo, por persona y por servicio (ronda de correcciones del 2 dic,
-- docs/decisiones/2026-12-02-ronda-de-correcciones-piso.md, puntos 13, 16, 17 y 19).
--
-- El censo tiene dos pestañas: «Oficial» (orden y columnas que dicta el jefe para el servicio:
-- 0206 y 0218, sin cambio) y «Mi vista», que cada persona (también el jefe) acomoda, oculta,
-- colapsa, ordena y filtra. Se guarda en la base para que la tenga en el teléfono y en la
-- computadora. La app recuerda además la última pestaña abierta.
--
-- Solo se guarda PRESENTACIÓN: la vista no lee ni toca datos clínicos ni la configuración del
-- servicio; los pacientes son los mismos para todos (app.censo_del_dia). Ninguna función de aquí
-- escribe fuera de esta tabla.
--
--  · public.vistas_de_censo: una fila por persona y servicio. RLS activo y forzado; cada quien
--    lee solo la suya (nunca en la computadora compartida del piso). Nadie escribe directo ni
--    borra: se escribe con las funciones de abajo.
--  · app.fn_mi_vista_censo(): la vista y la pestaña de quien llama ({vista, pestana, editable});
--    vista null = «copia de la oficial» (la arma la app con el orden y las columnas del servicio).
--  · app.fn_guardar_vista_censo(jsonb): guarda la vista propia; null = «Restablecer a la oficial».
--  · app.fn_guardar_pestana_censo(text): recuerda la última pestaña ('oficial' o 'mi_vista').
--
-- El servicio y la persona salen SIEMPRE de la sesión (primera línea de cada función); ningún id
-- llega del cliente. La forma fina de la vista (columnas conocidas, filtros) la normaliza la app
-- al leer y al guardar (src/lib/dominio/censo/vista.ts); aquí se acota a un objeto con las llaves
-- conocidas y de tamaño pequeño, para que no sirva de almacén de otra cosa.
-- En la computadora compartida del piso no hay persona: «Mi vista» funciona en esa pantalla sin
-- guardarse (editable = false).

-- Forma mínima de la vista: un objeto pequeño con las llaves conocidas (o nada).
create or replace function app.vista_censo_valida(p jsonb) returns boolean
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select p is null or (
    jsonb_typeof(p) = 'object'
    and octet_length(p::text) <= 16384
    and not exists (select from jsonb_object_keys(p) k
                     where k not in ('orden', 'ocultas', 'colapsadas', 'filtros', 'ordenFilas',
                                     'tareaOficial'))
  )
$$;
revoke all on function app.vista_censo_valida(jsonb) from public, anon;
grant execute on function app.vista_censo_valida(jsonb) to authenticated, service_role;

create table public.vistas_de_censo (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  personal_id uuid not null,
  -- null: «Mi vista» es la copia de la oficial (nunca se acomodó o se restableció).
  vista jsonb check (app.vista_censo_valida(vista)),
  pestana text not null default 'oficial' check (pestana in ('oficial', 'mi_vista')),
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (servicio_id, personal_id),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (personal_id, servicio_id) references public.personal (id, servicio_id)
);
comment on table public.vistas_de_censo is
  '«Mi vista» del censo por persona y servicio (0290): solo presentación. La escriben app.fn_guardar_vista_censo y app.fn_guardar_pestana_censo.';

create trigger tocar before update on public.vistas_de_censo
  for each row execute function app.tocar_fila();

-- La persona y el servicio de una fila no cambian.
create or replace function app.vista_censo_fija() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if (new.unidad_id, new.servicio_id, new.personal_id)
     is distinct from (old.unidad_id, old.servicio_id, old.personal_id) then
    raise exception 'Una vista del censo no cambia de persona ni de servicio' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.vista_censo_fija() from public, anon, authenticated, service_role;
create trigger fija before update on public.vistas_de_censo
  for each row execute function app.vista_censo_fija();

alter table public.vistas_de_censo enable row level security;
alter table public.vistas_de_censo force row level security;
revoke all on public.vistas_de_censo from anon, authenticated, service_role;
grant select on public.vistas_de_censo to authenticated;
-- Cada quien lee solo la suya, en su servicio, y nunca en la computadora compartida del piso.
create policy vistas_de_censo_leer_propia on public.vistas_de_censo
  for select to authenticated
  using (servicio_id = (select app.servicio_id())
         and not coalesce((select (app.sesion()).compartida), false)
         and personal_id = coalesce((select app.personal_declarado()), (select (app.jefe()).id)));
call auditoria.activar('public.vistas_de_censo', '{version}');

-- ── Quién ───────────────────────────────────────────────────────────────────────
-- La persona de la sesión en SU servicio: el nombre declarado del dispositivo o el jefe con su
-- cuenta. Nula sin servicio, en la computadora compartida del piso o si la persona no es de ese
-- servicio o está inactiva.
create or replace function app.persona_vista_censo(p_servicio uuid) returns public.personal
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_yo uuid;
  v public.personal;
begin
  if p_servicio is null or coalesce((app.sesion()).compartida, false) then
    return null;
  end if;
  v_yo := coalesce(app.personal_declarado(), (app.jefe()).id);
  select p.* into v from public.personal p
   where p.id = v_yo and p.servicio_id = p_servicio and p.activo;
  return v;
end $$;

-- ── Leer la propia ──────────────────────────────────────────────────────────────
create or replace function app.fn_mi_vista_censo() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_persona public.personal;
  v_fila public.vistas_de_censo;
begin
  if v_servicio is null then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_persona := app.persona_vista_censo(v_servicio);
  if v_persona.id is null then
    return jsonb_build_object('vista', null, 'pestana', 'oficial', 'editable', false);
  end if;
  select * into v_fila from public.vistas_de_censo x
   where x.servicio_id = v_servicio and x.personal_id = v_persona.id;
  return jsonb_build_object('vista', v_fila.vista, 'pestana', coalesce(v_fila.pestana, 'oficial'),
                            'editable', true);
end $$;

-- ── Guardar la propia ───────────────────────────────────────────────────────────
create or replace function app.fn_guardar_vista_censo(p_vista jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_persona public.personal;
begin
  if v_servicio is null then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_persona := app.persona_vista_censo(v_servicio);
  if v_persona.id is null then
    raise exception 'Mi vista se guarda desde tu propio dispositivo o tu cuenta'
      using errcode = '42501';
  end if;
  if p_vista is not null and jsonb_typeof(p_vista) = 'null' then
    p_vista := null;
  end if;
  insert into public.vistas_de_censo as x (unidad_id, servicio_id, personal_id, vista)
  values (v_persona.unidad_id, v_servicio, v_persona.id, p_vista)
  on conflict (servicio_id, personal_id) do update
     set vista = excluded.vista
   where x.vista is distinct from excluded.vista;
  return p_vista;
end $$;

create or replace function app.fn_guardar_pestana_censo(p_pestana text) returns text
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_persona public.personal;
begin
  if v_servicio is null then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  if p_pestana is null or p_pestana not in ('oficial', 'mi_vista') then
    raise exception 'Pestaña desconocida: %', p_pestana using errcode = '22023';
  end if;
  v_persona := app.persona_vista_censo(v_servicio);
  if v_persona.id is null then
    -- Computadora del piso: la pestaña no se recuerda (no hay de quién).
    return p_pestana;
  end if;
  insert into public.vistas_de_censo as x (unidad_id, servicio_id, personal_id, pestana)
  values (v_persona.unidad_id, v_servicio, v_persona.id, p_pestana)
  on conflict (servicio_id, personal_id) do update
     set pestana = excluded.pestana
   where x.pestana is distinct from excluded.pestana;
  return p_pestana;
end $$;

revoke all on function app.persona_vista_censo(uuid) from public, anon, authenticated, service_role;
revoke all on function app.fn_mi_vista_censo() from public, anon, service_role;
revoke all on function app.fn_guardar_vista_censo(jsonb) from public, anon, service_role;
revoke all on function app.fn_guardar_pestana_censo(text) from public, anon, service_role;
grant execute on function app.fn_mi_vista_censo() to authenticated;
grant execute on function app.fn_guardar_vista_censo(jsonb) to authenticated;
grant execute on function app.fn_guardar_pestana_censo(text) to authenticated;
