-- 0490 · Modo pendientes (Pieza 2 de docs/propuestas/pase-de-visita-modo-pendientes-y-secciones.md;
-- etapa 2 de docs/especificacion/pendientera-inteligente.md §3.1, recortada a lo que usa el modo).
--
-- La fila del pendiente no se toca. Tomar, posponer y quién está trabajando viven en tablas propias:
--
--  · public.pendiente_tomas (0380) se amplía: además de «Voy yo» de un prioritario (origen
--    'prioritario') guarda «Empezar» del modo (origen 'modo'), con la tanda que se tomó junta
--    (tanda_clave) y su último avance (cualquier «Hecho» de la tanda la refresca). Una toma del modo
--    vale 45 min sin avance; se evalúa al leer, sin tareas de reloj: quien toma después sella la vieja.
--  · public.pendiente_aplazamientos: «No ahora». «Más tarde» (sin motivo, solo para quien lo dice,
--    una hora) o «No se pudo» (motivo de un toque; lo ven todos y, a la tercera, el jefe como atorado).
--    No cierra nada ni cambia la antigüedad. Solo se insertan filas.
--  · public.pendientera_presencias: quién está trabajando ahora y desde qué aparato (teléfono o
--    computadora), para ofrecer primero lo que se imprime a quien está sentado. Una fila por persona y
--    servicio; el sondeo la refresca (latido). No es captura de nadie: exenta de auditoría.
--
-- Reglas de varias unidades: unidad_id y servicio_id obligatorios con llaves compuestas; RLS activo y
-- forzado; políticas por app.servicio_id(); únicos con servicio; sin delete; escritura solo por
-- funciones security definer que toman servicio y persona de la sesión (0491).

-- ── 1. Tomas del modo ──────────────────────────────────────────────────────────
alter table public.pendiente_tomas drop constraint if exists pendiente_tomas_origen_check;
alter table public.pendiente_tomas
  add constraint pendiente_tomas_origen_check check (origen in ('prioritario', 'modo'));
alter table public.pendiente_tomas drop constraint if exists pendiente_tomas_soltada_motivo_check;
alter table public.pendiente_tomas
  add constraint pendiente_tomas_soltada_motivo_check check (soltada_motivo in (
    -- 0380
    'no_se_pudo', 'entrega', 'retirada', 'reasignada',
    -- 0490 (modo): lo cerró quien lo tenía, lo cerró otra persona, pasó a su siguiente tiempo
    -- (solicitud impresa o entregada), «Más tarde», 45 min sin avance, o tomó otra tanda.
    'hecho', 'otro_lo_hizo', 'paso', 'mas_tarde', 'inactividad', 'otra_tanda'));
alter table public.pendiente_tomas add column tanda_clave uuid;
alter table public.pendiente_tomas add column ultimo_avance_en timestamptz;
update public.pendiente_tomas set ultimo_avance_en = tomada_en where ultimo_avance_en is null;
alter table public.pendiente_tomas alter column ultimo_avance_en set default now();
alter table public.pendiente_tomas alter column ultimo_avance_en set not null;
alter table public.pendiente_tomas
  add constraint pendiente_tomas_tanda check ((origen = 'modo') = (tanda_clave is not null));
create index pendiente_tomas_tanda on public.pendiente_tomas (servicio_id, tanda_clave)
  where tanda_clave is not null;
create index pendiente_tomas_reciente on public.pendiente_tomas (servicio_id, tomada_en);
comment on column public.pendiente_tomas.tanda_clave is
  'Modo pendientes (0490): lo que se tomó junto con un «Empezar». Nulo en «Voy yo» de un prioritario.';
comment on column public.pendiente_tomas.ultimo_avance_en is
  'Último avance de la tanda (0490): cualquier «Hecho» de la tanda la refresca. Sin avance en 45 min deja de valer.';

-- La tanda y su origen tampoco cambian; solo el último avance (mientras siga vigente) y el sellado.
create or replace function app.pendiente_toma_fija() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if (new.unidad_id, new.servicio_id, new.pendiente_id, new.estancia_id, new.persona_id, new.origen,
      new.tomada_en, new.creado_en, new.tanda_clave)
     is distinct from
     (old.unidad_id, old.servicio_id, old.pendiente_id, old.estancia_id, old.persona_id, old.origen,
      old.tomada_en, old.creado_en, old.tanda_clave)
     or old.soltada_en is not null
     or new.ultimo_avance_en < old.ultimo_avance_en then
    raise exception 'Una toma solo se suelta, una vez' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- ── 2. «No ahora» ──────────────────────────────────────────────────────────────
create table public.pendiente_aplazamientos (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  pendiente_id uuid not null references public.pendientes (id),
  estancia_id uuid not null,
  persona_id uuid not null,
  clase text not null check (clase in ('mas_tarde', 'no_se_pudo')),
  motivo text check (motivo in ('paciente_en_estudio', 'sin_acceso_venoso', 'sin_material',
                                'espera_resultado', 'paciente_no_acepta', 'falta_otro_servicio', 'otro')),
  nota text check (nota is null or char_length(nota) between 1 and 140),
  clave_idempotencia uuid,
  creado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (pendiente_id, servicio_id) references public.pendientes (id, servicio_id),
  foreign key (persona_id, servicio_id) references public.personal (id, servicio_id),
  -- «Más tarde» no lleva motivo; «No se pudo» siempre, y «Otro» dice cuál.
  check ((clase = 'no_se_pudo') = (motivo is not null)),
  check (motivo is distinct from 'otro' or nota is not null)
);
comment on table public.pendiente_aplazamientos is
  '«No ahora» del modo pendientes (0490): «Más tarde» (sin motivo) o «No se pudo» (motivo). No cierra nada ni toca la antigüedad. Solo inserciones.';
create unique index pendiente_aplazamientos_clave
  on public.pendiente_aplazamientos (servicio_id, clave_idempotencia, pendiente_id)
  where clave_idempotencia is not null;
create index pendiente_aplazamientos_pendiente
  on public.pendiente_aplazamientos (servicio_id, pendiente_id, creado_en);
create index pendiente_aplazamientos_reciente
  on public.pendiente_aplazamientos (servicio_id, creado_en);

-- ── 3. Quién está trabajando y desde qué aparato ────────────────────────────────
create table public.pendientera_presencias (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  persona_id uuid not null,
  dispositivo text not null check (dispositivo in ('telefono', 'computadora')),
  -- Desde cuándo trabaja así (cambia al cambiar de aparato o al volver tras ausentarse).
  activa_desde timestamptz not null default now(),
  -- Latido: lo refresca el sondeo del modo. Activa = visto en los últimos 3 min (se evalúa al leer).
  visto_en timestamptz not null default now(),
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (persona_id, servicio_id) references public.personal (id, servicio_id)
);
comment on table public.pendientera_presencias is
  'Modo pendientes (0490): quién trabaja ahora y desde qué aparato. Una fila por persona y servicio; la refresca el sondeo. No se borra.';
create unique index pendientera_presencias_persona on public.pendientera_presencias (servicio_id, persona_id);

-- ── 4. Filas fijas y coherencia ────────────────────────────────────────────────
create trigger inmutable before update on public.pendiente_aplazamientos
  for each row execute function app.impedir_cambios();
create trigger tocar before update on public.pendientera_presencias
  for each row execute function app.tocar_fila();

create or replace function app.presencia_fija() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if (new.unidad_id, new.servicio_id, new.persona_id, new.creado_en)
     is distinct from (old.unidad_id, old.servicio_id, old.persona_id, old.creado_en) then
    raise exception 'La presencia es de una sola persona y servicio' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger fija before update on public.pendientera_presencias
  for each row execute function app.presencia_fija();

-- El aplazamiento es de un pendiente de ese paciente y de ese servicio (misma regla que 0380).
create trigger coherente before insert on public.pendiente_aplazamientos
  for each row execute function app.prioridad_coherente();
create or replace function app.prioridad_coherente() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if tg_table_name in ('pendiente_prioridades', 'pendiente_tomas', 'pendiente_aplazamientos') then
    if not exists (select from public.pendientes x
                    where x.id = new.pendiente_id and x.servicio_id = new.servicio_id
                      and x.estancia_id = new.estancia_id) then
      raise exception 'El pendiente no es de ese paciente ni de ese servicio' using errcode = '23503';
    end if;
  else
    if not exists (select from public.pendiente_prioridades r
                    where r.id = new.prioridad_id and r.servicio_id = new.servicio_id
                      and r.unidad_id = new.unidad_id) then
      raise exception 'El prioritario no es de ese servicio' using errcode = '23503';
    end if;
  end if;
  return new;
end $$;

revoke all on function app.presencia_fija() from public, anon, authenticated, service_role;
revoke all on function app.prioridad_coherente() from public, anon, authenticated, service_role;
revoke all on function app.pendiente_toma_fija() from public, anon, authenticated, service_role;

-- ── 5. RLS: lo ve el personal y el jefe de su servicio; nadie escribe directo ──
do $$
declare t text;
begin
  foreach t in array array['pendiente_aplazamientos', 'pendientera_presencias'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon, authenticated, service_role', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format($p$create policy %I on public.%I for select to authenticated
                      using (servicio_id = (select app.servicio_id())
                             and (select app.ambito()) in ('jefe', 'personal'))$p$, t || '_leer', t);
  end loop;
end $$;
call auditoria.activar('public.pendiente_aplazamientos');
