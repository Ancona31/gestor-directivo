-- 0380 · Prioritarios del jefe (etapa 1 de la pendientera; docs/decisiones/2026-12-02-pendientera-inteligente.md
-- puntos 6–9, entrevista del 2 dic puntos 13, 14 y 17, docs/especificacion/pendientera-inteligente.md §2).
--
-- Dos niveles que nunca se confunden: «Del jefe» (pendientes.del_jefe, 0073) es una etiqueta, no
-- urgente, y no cambia. «Prioritario del jefe» = a la brevedad: vive en TABLAS APARTE, con su propio
-- reloj (marcada_en); la fila del pendiente no se toca (ni nacio_en, ni creado_en, ni columnas
-- nuevas). «Hecho» es la operación de siempre (app.fn_resolver_pendiente o su embudo).
--
--  · public.pendiente_prioridades: una fila por vez que el jefe (o su suplente vigente: app.es_jefe)
--    marca un pendiente. Activa = sin retirar y con el pendiente abierto (se deduce: deshacer un
--    «hecho» la reactiva con su reloj original, porque la prioridad sigue al renglón reabierto).
--  · Dirigir REUTILIZA public.pendiente_asignaciones (0352) con origen 'jefe': «a quién se le pidió».
--  · public.pendiente_tomas: «Voy yo». Una vigente por pendiente (índice único parcial): dos que tocan
--    a la vez no chocan, el segundo lee «Ya lo tomó …». Una toma deja de valer al cerrarse una entrega
--    de guardia posterior (el prioritario pasa a la guardia entrante, que dice su propio «Voy yo»).
--  · public.prioridad_no_se_pudo: «No se pudo» con motivo de un toque; queda abierto hasta que el
--    jefe decide (reintentar, reasignar o quitar).
--  · public.prioridad_avisos_vistos: quién vio qué aviso («Enterado»), por ronda. La ronda se deriva al
--    leer: floor((ahora − marcada_en) / 60 min). Sin tareas de reloj.
--
-- Avisos (dentro de la app): ronda 0 (marcado o asignado) a TODOS los residentes del servicio; la
-- realerta de cada hora interrumpe SOLO a quien puede actuar: quien lo tiene; si nadie, el asignado;
-- si tampoco, los residentes de la guardia activa (sin rotación: todos). Una sola hoja por persona.
--
-- Reglas de varias unidades: unidad_id y servicio_id obligatorios con llaves compuestas; RLS activo
-- y forzado; políticas por app.servicio_id(); únicos con servicio; sin delete; solo funciones
-- security definer que toman servicio y persona de la sesión en su primera línea.

-- ── 0. La asignación de 0352 también la escribe el jefe ─────────────────────────
alter table public.pendiente_asignaciones drop constraint if exists pendiente_asignaciones_origen_check;
alter table public.pendiente_asignaciones
  add constraint pendiente_asignaciones_origen_check check (origen in ('medico_base', 'jefe'));
comment on table public.pendiente_asignaciones is
  'A quién se asignó un pendiente (0352: médico de base; 0380: el jefe al dirigir un prioritario). Una vigente por pendiente; se retira con fecha.';

-- Ajustes de fábrica del prioritario (minutos). Inmutables: el mismo número en lectura y pruebas.
create or replace function app.prioridad_ajustes() returns jsonb
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select jsonb_build_object('realerta_min', 60, 'sin_tomar_min', 15, 'nota_max', 140)
$$;

-- Ronda de aviso: 0 la primera hora, 1 a partir de los 60 min, 2 a los 120… Resta de instantes:
-- la zona horaria no interviene.
create or replace function app.prioridad_ronda(p_marcada timestamptz, p_ahora timestamptz) returns integer
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select greatest(0, floor(extract(epoch from (p_ahora - p_marcada))
                           / ((app.prioridad_ajustes() ->> 'realerta_min')::int * 60))::int)
$$;

-- ── 1. Tablas ──────────────────────────────────────────────────────────────────
create table public.pendiente_prioridades (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  pendiente_id uuid not null references public.pendientes (id),
  estancia_id uuid not null,
  marcada_por uuid not null,
  marcada_en timestamptz not null default now(),
  nota text check (nota is null or char_length(nota) between 1 and 140),
  retirada_en timestamptz,
  retirada_por uuid,
  clave_idempotencia uuid,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (marcada_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (retirada_por, servicio_id) references public.personal (id, servicio_id),
  check ((retirada_en is null) = (retirada_por is null))
);
comment on table public.pendiente_prioridades is
  'Prioritario del jefe (0380): reloj propio (marcada_en), aparte del pendiente. Activo = sin retirar y pendiente abierto.';
create unique index pendiente_prioridades_activa on public.pendiente_prioridades (servicio_id, pendiente_id)
  where retirada_en is null;
create unique index pendiente_prioridades_clave on public.pendiente_prioridades (servicio_id, clave_idempotencia)
  where clave_idempotencia is not null;
create index pendiente_prioridades_servicio on public.pendiente_prioridades (servicio_id, marcada_en)
  where retirada_en is null;

create table public.pendiente_tomas (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  pendiente_id uuid not null references public.pendientes (id),
  estancia_id uuid not null,
  persona_id uuid not null,
  -- Hoy solo la usan los prioritarios («Voy yo»); la etapa 2 agregará los suyos.
  origen text not null default 'prioritario' check (origen in ('prioritario')),
  tomada_en timestamptz not null default now(),
  soltada_en timestamptz,
  soltada_motivo text check (soltada_motivo in ('no_se_pudo', 'entrega', 'retirada', 'reasignada')),
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (persona_id, servicio_id) references public.personal (id, servicio_id),
  check ((soltada_en is null) = (soltada_motivo is null))
);
comment on table public.pendiente_tomas is
  '«Voy yo» (0380). Una vigente por pendiente: el índice único decide la carrera. Se suelta con fecha, nunca se borra.';
create unique index pendiente_tomas_vigente on public.pendiente_tomas (servicio_id, pendiente_id)
  where soltada_en is null;
create index pendiente_tomas_pendiente on public.pendiente_tomas (servicio_id, pendiente_id, tomada_en);

create table public.prioridad_no_se_pudo (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  prioridad_id uuid not null references public.pendiente_prioridades (id),
  persona_id uuid not null,
  motivo text not null check (motivo in ('paciente_no_disponible', 'falta_material', 'depende_de_otro',
                                         'ya_no_aplica', 'otro')),
  nota text check (nota is null or char_length(nota) between 1 and 200),
  registrado_en timestamptz not null default now(),
  -- La decisión del jefe: reintentar, reasignar o quitar la prioridad.
  atendido_en timestamptz,
  atendido_por uuid,
  decision text check (decision in ('reintentar', 'reasignar', 'quitar')),
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (persona_id, servicio_id) references public.personal (id, servicio_id),
  foreign key (atendido_por, servicio_id) references public.personal (id, servicio_id),
  check ((atendido_en is null) = (atendido_por is null) and (atendido_en is null) = (decision is null))
);
comment on table public.prioridad_no_se_pudo is
  '«No se pudo» de un prioritario (0380): motivo de un toque; abierto hasta que el jefe decide.';
create unique index prioridad_no_se_pudo_abierto on public.prioridad_no_se_pudo (servicio_id, prioridad_id)
  where atendido_en is null;
create index prioridad_no_se_pudo_prioridad on public.prioridad_no_se_pudo (servicio_id, prioridad_id, registrado_en);

create table public.prioridad_avisos_vistos (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  prioridad_id uuid not null references public.pendiente_prioridades (id),
  persona_id uuid not null,
  -- 0 = aviso inicial (o al asignar); 1 = realerta de la primera hora; 2 = de la segunda…
  ronda integer not null check (ronda >= 0),
  -- Desde cuándo corre ese aviso: la asignación vuelve a avisar como ronda 0 nueva.
  desde timestamptz not null,
  visto_en timestamptz not null default now(),
  creado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (persona_id, servicio_id) references public.personal (id, servicio_id)
);
comment on table public.prioridad_avisos_vistos is
  '«Enterado» por persona y ronda de un prioritario (0380). Solo se insertan filas.';
create unique index prioridad_avisos_vistos_unico
  on public.prioridad_avisos_vistos (servicio_id, prioridad_id, persona_id, ronda, desde);

-- ── 2. Filas fijas y coherencia ────────────────────────────────────────────────
create trigger tocar before update on public.pendiente_prioridades
  for each row execute function app.tocar_fila();
create trigger tocar before update on public.pendiente_tomas
  for each row execute function app.tocar_fila();
create trigger tocar before update on public.prioridad_no_se_pudo
  for each row execute function app.tocar_fila();
create trigger inmutable before update on public.prioridad_avisos_vistos
  for each row execute function app.impedir_cambios();

-- Una prioridad solo se retira (una vez) o sigue al renglón que reabre «Deshacer» su pendiente.
create or replace function app.pendiente_prioridad_fija() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if (new.unidad_id, new.servicio_id, new.estancia_id, new.marcada_por, new.marcada_en, new.nota,
      new.clave_idempotencia, new.creado_en)
     is distinct from
     (old.unidad_id, old.servicio_id, old.estancia_id, old.marcada_por, old.marcada_en, old.nota,
      old.clave_idempotencia, old.creado_en)
     or (old.retirada_en is not null and (new.retirada_en, new.retirada_por) is distinct from
                                         (old.retirada_en, old.retirada_por))
     or (new.pendiente_id <> old.pendiente_id
         and not exists (select from public.pendientes x
                          where x.id = new.pendiente_id and x.anterior_id = old.pendiente_id
                            and x.servicio_id = old.servicio_id and x.estancia_id = old.estancia_id)) then
    raise exception 'Un prioritario solo se retira; para otro se marca de nuevo' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger fija before update on public.pendiente_prioridades
  for each row execute function app.pendiente_prioridad_fija();

create or replace function app.pendiente_toma_fija() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if (new.unidad_id, new.servicio_id, new.pendiente_id, new.estancia_id, new.persona_id, new.origen,
      new.tomada_en, new.creado_en)
     is distinct from
     (old.unidad_id, old.servicio_id, old.pendiente_id, old.estancia_id, old.persona_id, old.origen,
      old.tomada_en, old.creado_en)
     or old.soltada_en is not null then
    raise exception 'Una toma solo se suelta, una vez' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger fija before update on public.pendiente_tomas
  for each row execute function app.pendiente_toma_fija();

create or replace function app.prioridad_no_se_pudo_fija() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if (new.unidad_id, new.servicio_id, new.prioridad_id, new.persona_id, new.motivo, new.nota,
      new.registrado_en, new.creado_en)
     is distinct from
     (old.unidad_id, old.servicio_id, old.prioridad_id, old.persona_id, old.motivo, old.nota,
      old.registrado_en, old.creado_en)
     or old.atendido_en is not null then
    raise exception 'Un «no se pudo» solo lo atiende el jefe, una vez' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger fija before update on public.prioridad_no_se_pudo
  for each row execute function app.prioridad_no_se_pudo_fija();

-- El pendiente (o la prioridad) es del mismo servicio y paciente que la fila.
create or replace function app.prioridad_coherente() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if tg_table_name in ('pendiente_prioridades', 'pendiente_tomas') then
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
create trigger coherente before insert on public.pendiente_prioridades
  for each row execute function app.prioridad_coherente();
create trigger coherente before insert on public.pendiente_tomas
  for each row execute function app.prioridad_coherente();
create trigger coherente before insert on public.prioridad_no_se_pudo
  for each row execute function app.prioridad_coherente();
create trigger coherente before insert on public.prioridad_avisos_vistos
  for each row execute function app.prioridad_coherente();

-- «Deshacer» un «hecho» reabre el pendiente en un renglón nuevo (0141: anterior_id, datos.deshace):
-- la prioridad activa y la asignación del jefe lo siguen, con su reloj original. No toca la fila
-- del pendiente (es AFTER INSERT y solo escribe en las tablas del prioritario).
create or replace function app.prioridad_sigue_al_reabierto() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare a public.pendiente_asignaciones;
begin
  if new.anterior_id is null or not (new.datos ? 'deshace') or new.estado <> 'abierto' then
    return null;
  end if;
  update public.pendiente_prioridades r set pendiente_id = new.id
   where r.servicio_id = new.servicio_id and r.pendiente_id = new.anterior_id and r.retirada_en is null;
  if found then
    select * into a from public.pendiente_asignaciones x
     where x.servicio_id = new.servicio_id and x.pendiente_id = new.anterior_id and x.retirada_en is null
       and x.origen = 'jefe';
    if a.id is not null then
      update public.pendiente_asignaciones set retirada_en = now(), retirada_por = a.asignada_por
       where id = a.id;
      insert into public.pendiente_asignaciones
        (unidad_id, servicio_id, pendiente_id, estancia_id, asignada_a, asignada_por, origen, asignada_en)
      values (a.unidad_id, a.servicio_id, new.id, new.estancia_id, a.asignada_a, a.asignada_por, 'jefe',
              a.asignada_en);
    end if;
  end if;
  return null;
end $$;
create trigger prioridad_sigue after insert on public.pendientes
  for each row execute function app.prioridad_sigue_al_reabierto();

revoke all on function app.pendiente_prioridad_fija() from public, anon, authenticated, service_role;
revoke all on function app.pendiente_toma_fija() from public, anon, authenticated, service_role;
revoke all on function app.prioridad_no_se_pudo_fija() from public, anon, authenticated, service_role;
revoke all on function app.prioridad_coherente() from public, anon, authenticated, service_role;
revoke all on function app.prioridad_sigue_al_reabierto() from public, anon, authenticated, service_role;

-- ── 3. RLS: lo ve el personal y el jefe de su servicio; nadie escribe directo ──
do $$
declare t text;
begin
  foreach t in array array['pendiente_prioridades', 'pendiente_tomas', 'prioridad_no_se_pudo',
                           'prioridad_avisos_vistos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon, authenticated, service_role', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format($p$create policy %I on public.%I for select to authenticated
                      using (servicio_id = (select app.servicio_id())
                             and (select app.ambito()) in ('jefe', 'personal'))$p$, t || '_leer', t);
  end loop;
end $$;
call auditoria.activar('public.pendiente_prioridades', '{version}');
call auditoria.activar('public.pendiente_tomas', '{version}');
call auditoria.activar('public.prioridad_no_se_pudo', '{version}');
call auditoria.activar('public.prioridad_avisos_vistos');

-- ── 4. Ayudas internas (sin grant) ─────────────────────────────────────────────
-- Residente activo del servicio (y en rotación) o null.
create or replace function app.residente_activo(p_servicio uuid, p_persona uuid) returns public.personal
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select p.* from public.personal p
    left join public.residentes r on r.personal_id = p.id and r.servicio_id = p_servicio
   where p.id = p_persona and p.servicio_id = p_servicio and p.activo and p.tipo = 'residente'
     and (r.fin_rotacion is null or r.fin_rotacion >= app.dia_de_guardia(now()))
$$;

-- Solo el jefe titular o su suplente vigente (app.es_jefe), con el servicio de la sesión.
create or replace function app.exigir_jefe_prioritarios() returns uuid
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_servicio uuid := app.exigir_captura();
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe o su suplente marca y dirige prioritarios' using errcode = '42501';
  end if;
  return v_servicio;
end $$;

-- La prioridad del servicio, bloqueada, con su pendiente abierto; o error.
create or replace function app.prioridad_tomar_fila(p_servicio uuid, p_prioridad uuid)
returns public.pendiente_prioridades
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r public.pendiente_prioridades;
begin
  select * into r from public.pendiente_prioridades x
   where x.id = p_prioridad and x.servicio_id = p_servicio;
  if r.id is null then
    raise exception 'Prioritario no encontrado' using errcode = 'P0002';
  end if;
  -- Mismo orden de candados que las demás operaciones: estancia y luego sus filas hijas.
  perform app.censo_tomar_estancia(r.estancia_id);
  select * into r from public.pendiente_prioridades where id = p_prioridad for update;
  if r.retirada_en is not null then
    raise exception 'El jefe ya quitó la prioridad' using errcode = 'P0001';
  end if;
  if not exists (select from public.pendientes x where x.id = r.pendiente_id and x.estado = 'abierto') then
    raise exception 'Ese pendiente ya se resolvió' using errcode = 'P0001';
  end if;
  return r;
end $$;

-- Toma vigente de un pendiente: sin soltar y sin una entrega de guardia cerrada después.
create or replace function app.toma_vigente(p_servicio uuid, p_pendiente uuid) returns public.pendiente_tomas
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select t.* from public.pendiente_tomas t
   where t.servicio_id = p_servicio and t.pendiente_id = p_pendiente and t.soltada_en is null
     and not exists (select from public.entregas_guardia g
                      where g.servicio_id = p_servicio and g.entregada_en > t.tomada_en)
$$;

-- Asigna (o deja abierto con null) el pendiente de un prioritario: pendiente_asignaciones de 0352.
create or replace function app.prioridad_asignar(p_servicio uuid, p_pendiente uuid, p_para uuid, p_por uuid)
returns boolean
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_previa public.pendiente_asignaciones;
  x public.pendientes;
begin
  select * into x from public.pendientes where id = p_pendiente and servicio_id = p_servicio;
  select * into v_previa from public.pendiente_asignaciones a
   where a.servicio_id = p_servicio and a.pendiente_id = p_pendiente and a.retirada_en is null
     for update;
  if v_previa.asignada_a is not distinct from p_para then
    return false;
  end if;
  if v_previa.id is not null then
    update public.pendiente_asignaciones set retirada_en = now(), retirada_por = p_por where id = v_previa.id;
  end if;
  if p_para is not null then
    insert into public.pendiente_asignaciones
      (unidad_id, servicio_id, pendiente_id, estancia_id, asignada_a, asignada_por, origen)
    values (x.unidad_id, p_servicio, x.id, x.estancia_id, p_para, p_por, 'jefe');
  end if;
  return true;
end $$;

-- Marca (interna): la llaman fn_prioridad_marcar y fn_pendiente_prioritario_crear.
create or replace function app.prioridad_marcar(
  p_servicio uuid, p_pendiente uuid, p_nota text, p_para uuid, p_dirigir boolean, p_clave uuid
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_yo uuid := app.personal_actual();
  v_nota text := left(nullif(trim(p_nota), ''), 140);
  x public.pendientes;
  r public.pendiente_prioridades;
  v_nueva boolean := false;
begin
  if p_clave is not null then
    select * into r from public.pendiente_prioridades a
     where a.servicio_id = p_servicio and a.clave_idempotencia = p_clave;
    if r.id is not null then
      return jsonb_build_object('prioridad_id', r.id, 'pendiente_id', r.pendiente_id, 'nueva', false,
        'activos', (select count(*) from public.pendiente_prioridades a
                      join public.pendientes y on y.id = a.pendiente_id and y.estado = 'abierto'
                     where a.servicio_id = p_servicio and a.retirada_en is null));
    end if;
  end if;
  select * into x from public.pendientes where id = p_pendiente and servicio_id = p_servicio;
  if x.id is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  perform app.censo_tomar_estancia(x.estancia_id);
  select * into x from public.pendientes where id = p_pendiente for update;
  if x.estado <> 'abierto' then
    raise exception 'Ese pendiente ya no está abierto' using errcode = 'P0001';
  end if;
  if p_dirigir and p_para is not null and (app.residente_activo(p_servicio, p_para)).id is null then
    raise exception 'Elige un residente activo del servicio' using errcode = '22023';
  end if;
  select * into r from public.pendiente_prioridades a
   where a.servicio_id = p_servicio and a.pendiente_id = x.id and a.retirada_en is null;
  if r.id is null then
    insert into public.pendiente_prioridades
      (unidad_id, servicio_id, pendiente_id, estancia_id, marcada_por, nota, clave_idempotencia)
    values (x.unidad_id, p_servicio, x.id, x.estancia_id, v_yo, v_nota, p_clave)
    returning * into r;
    v_nueva := true;
  end if;
  if p_dirigir then
    perform app.prioridad_asignar(p_servicio, x.id, p_para, v_yo);
  end if;
  return jsonb_build_object('prioridad_id', r.id, 'pendiente_id', x.id, 'nueva', v_nueva,
    'activos', (select count(*) from public.pendiente_prioridades a
                  join public.pendientes y on y.id = a.pendiente_id and y.estado = 'abierto'
                 where a.servicio_id = p_servicio and a.retirada_en is null));
end $$;

revoke all on function app.prioridad_ajustes() from public, anon;
grant execute on function app.prioridad_ajustes() to authenticated;
revoke all on function app.prioridad_ronda(timestamptz, timestamptz) from public, anon;
grant execute on function app.prioridad_ronda(timestamptz, timestamptz) to authenticated;
revoke all on function app.residente_activo(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function app.exigir_jefe_prioritarios() from public, anon, authenticated, service_role;
revoke all on function app.prioridad_tomar_fila(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function app.toma_vigente(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function app.prioridad_asignar(uuid, uuid, uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function app.prioridad_marcar(uuid, uuid, text, uuid, boolean, uuid)
  from public, anon, authenticated, service_role;

-- ── 5. Operaciones del jefe ────────────────────────────────────────────────────
-- Marcar como prioritario un pendiente abierto. p_para: residente al que se dirige (null = a quien
-- lo tome; no cambia una asignación previa). Devuelve cuántos prioritarios activos hay.
create or replace function app.fn_prioridad_marcar(
  p_pendiente uuid, p_nota text default null, p_para uuid default null, p_clave uuid default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_servicio uuid := app.exigir_jefe_prioritarios();
begin
  return app.prioridad_marcar(v_servicio, p_pendiente, p_nota, p_para, p_para is not null, p_clave);
end $$;

-- «Agregar pendiente prioritario»: crea el pendiente (queda «del jefe») y lo marca, en una transacción.
create or replace function app.fn_pendiente_prioritario_crear(
  p_estancia uuid, p_tipo public.tipo_pendiente, p_descripcion text default null,
  p_nota text default null, p_para uuid default null, p_clave uuid default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_jefe_prioritarios();
  r public.pendiente_prioridades;
  x public.pendientes;
begin
  if p_clave is not null then
    select * into r from public.pendiente_prioridades a
     where a.servicio_id = v_servicio and a.clave_idempotencia = p_clave;
    if r.id is not null then
      return app.prioridad_marcar(v_servicio, r.pendiente_id, p_nota, p_para, false, p_clave);
    end if;
  end if;
  if p_para is not null and (app.residente_activo(v_servicio, p_para)).id is null then
    raise exception 'Elige un residente activo del servicio' using errcode = '22023';
  end if;
  x := app.crear_pendiente_manual(p_estancia, p_tipo, p_descripcion, '{}'::jsonb);
  return app.prioridad_marcar(v_servicio, x.id, p_nota, p_para, p_para is not null, p_clave);
end $$;

-- Dirigir (reasignar) a un residente, o dejarlo abierto (null). Atiende un «no se pudo» abierto.
create or replace function app.fn_prioridad_dirigir(p_prioridad uuid, p_para uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_jefe_prioritarios();
  v_yo uuid := app.personal_actual();
  r public.pendiente_prioridades := app.prioridad_tomar_fila(v_servicio, p_prioridad);
  t public.pendiente_tomas;
  v_cambio boolean;
begin
  if p_para is not null and (app.residente_activo(v_servicio, p_para)).id is null then
    raise exception 'Elige un residente activo del servicio' using errcode = '22023';
  end if;
  v_cambio := app.prioridad_asignar(v_servicio, r.pendiente_id, p_para, v_yo);
  -- Quien lo tenía (si no es el nuevo asignado) lo suelta: ahora es de otro.
  t := app.toma_vigente(v_servicio, r.pendiente_id);
  if v_cambio and t.id is not null and t.persona_id is distinct from p_para and p_para is not null then
    update public.pendiente_tomas set soltada_en = now(), soltada_motivo = 'reasignada' where id = t.id;
  end if;
  update public.prioridad_no_se_pudo
     set atendido_en = now(), atendido_por = v_yo, decision = 'reasignar'
   where servicio_id = v_servicio and prioridad_id = r.id and atendido_en is null;
  return jsonb_build_object('prioridad_id', r.id, 'cambio', v_cambio);
end $$;

-- «Reintentar» tras un «no se pudo»: vuelve a quedar para quien pueda actuar.
create or replace function app.fn_prioridad_reintentar(p_prioridad uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_jefe_prioritarios();
  r public.pendiente_prioridades := app.prioridad_tomar_fila(v_servicio, p_prioridad);
begin
  update public.prioridad_no_se_pudo
     set atendido_en = now(), atendido_por = app.personal_actual(), decision = 'reintentar'
   where servicio_id = v_servicio and prioridad_id = r.id and atendido_en is null;
  return jsonb_build_object('prioridad_id', r.id, 'atendido', found);
end $$;

-- «Quitar prioridad»: el pendiente sigue abierto como uno más. La asignación del jefe se queda
-- (sigue siendo de esa persona, ya sin urgencia).
create or replace function app.fn_prioridad_retirar(p_prioridad uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_jefe_prioritarios();
  v_yo uuid := app.personal_actual();
  r public.pendiente_prioridades;
begin
  select * into r from public.pendiente_prioridades x where x.id = p_prioridad and x.servicio_id = v_servicio;
  if r.id is null then
    raise exception 'Prioritario no encontrado' using errcode = 'P0002';
  end if;
  if r.retirada_en is not null then
    return jsonb_build_object('prioridad_id', r.id, 'retirada', false);
  end if;
  -- Se puede quitar también si el paciente ya egresó (limpieza): solo se bloquea la marca.
  perform from public.pendiente_prioridades where id = r.id for update;
  update public.pendiente_prioridades set retirada_en = now(), retirada_por = v_yo
   where id = r.id and retirada_en is null;
  if not found then
    return jsonb_build_object('prioridad_id', r.id, 'retirada', false);
  end if;
  update public.pendiente_tomas set soltada_en = now(), soltada_motivo = 'retirada'
   where servicio_id = v_servicio and pendiente_id = r.pendiente_id and soltada_en is null;
  update public.prioridad_no_se_pudo
     set atendido_en = now(), atendido_por = v_yo, decision = 'quitar'
   where servicio_id = v_servicio and prioridad_id = r.id and atendido_en is null;
  return jsonb_build_object('prioridad_id', r.id, 'retirada', true);
end $$;

-- ── 6. Operaciones del residente ───────────────────────────────────────────────
-- «Voy yo». Cualquier residente activo del servicio (también si el jefe lo dirigió a otra persona:
-- la pantalla lo advierte y deja continuar). Nunca falla por carrera: el índice único decide y el
-- segundo recibe quién lo tiene. Mientras haya un «no se pudo» abierto, decide el jefe.
create or replace function app.fn_prioridad_tomar(p_prioridad uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo uuid := app.personal_actual();
  r public.pendiente_prioridades;
  t public.pendiente_tomas;
begin
  if (app.residente_activo(v_servicio, v_yo)).id is null then
    raise exception 'Solo un residente del servicio toma un prioritario' using errcode = '42501';
  end if;
  r := app.prioridad_tomar_fila(v_servicio, p_prioridad);
  if exists (select from public.prioridad_no_se_pudo n
              where n.servicio_id = v_servicio and n.prioridad_id = r.id and n.atendido_en is null) then
    raise exception 'No se pudo: el jefe decide si se reintenta, se reasigna o se quita'
      using errcode = 'P0001', hint = 'no_se_pudo';
  end if;
  -- La toma de una guardia que ya entregó deja de valer: se sella para que el índice la suelte.
  update public.pendiente_tomas x set soltada_en = now(), soltada_motivo = 'entrega'
   where x.servicio_id = v_servicio and x.pendiente_id = r.pendiente_id and x.soltada_en is null
     and exists (select from public.entregas_guardia g
                  where g.servicio_id = v_servicio and g.entregada_en > x.tomada_en);
  insert into public.pendiente_tomas (unidad_id, servicio_id, pendiente_id, estancia_id, persona_id)
  values (r.unidad_id, v_servicio, r.pendiente_id, r.estancia_id, v_yo)
  on conflict (servicio_id, pendiente_id) where soltada_en is null do nothing;
  t := app.toma_vigente(v_servicio, r.pendiente_id);
  -- Quien dice «Voy yo» ya está enterado del aviso que corre.
  insert into public.prioridad_avisos_vistos (unidad_id, servicio_id, prioridad_id, persona_id, ronda, desde)
  values (r.unidad_id, v_servicio, r.id, v_yo, app.prioridad_ronda(r.marcada_en, now()), r.marcada_en)
  on conflict do nothing;
  return jsonb_build_object(
    'prioridad_id', r.id, 'tomada', coalesce(t.persona_id = v_yo, false), 'desde', t.tomada_en,
    'lo_tiene', (select jsonb_build_object('id', p.id, 'nombre', p.nombre_completo)
                   from public.personal p where p.id = t.persona_id and p.servicio_id = v_servicio));
end $$;

-- «No se pudo» con motivo de un toque (nota opcional). Solo quien lo tiene; si nadie lo tiene, el
-- residente al que se dirigió. Suelta la toma; el prioritario sigue fijo y el jefe lo ve en el acto.
create or replace function app.fn_prioridad_no_se_pudo(p_prioridad uuid, p_motivo text, p_nota text default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo uuid := app.personal_actual();
  r public.pendiente_prioridades;
  t public.pendiente_tomas;
  n public.prioridad_no_se_pudo;
  v_asignado uuid;
begin
  if p_motivo is null or p_motivo not in ('paciente_no_disponible', 'falta_material', 'depende_de_otro',
                                          'ya_no_aplica', 'otro') then
    raise exception 'Elige el motivo' using errcode = '22023';
  end if;
  r := app.prioridad_tomar_fila(v_servicio, p_prioridad);
  select * into n from public.prioridad_no_se_pudo x
   where x.servicio_id = v_servicio and x.prioridad_id = r.id and x.atendido_en is null;
  if n.id is not null then
    return jsonb_build_object('prioridad_id', r.id, 'no_se_pudo_id', n.id, 'nuevo', false);
  end if;
  t := app.toma_vigente(v_servicio, r.pendiente_id);
  select a.asignada_a into v_asignado from public.pendiente_asignaciones a
   where a.servicio_id = v_servicio and a.pendiente_id = r.pendiente_id and a.retirada_en is null;
  if not (coalesce(t.persona_id = v_yo, false) or (t.id is null and coalesce(v_asignado = v_yo, false))) then
    raise exception 'Solo quien lo tiene (o a quien se lo asignó el jefe) dice que no se pudo'
      using errcode = '42501';
  end if;
  insert into public.prioridad_no_se_pudo (unidad_id, servicio_id, prioridad_id, persona_id, motivo, nota)
  values (r.unidad_id, v_servicio, r.id, v_yo, p_motivo, left(nullif(trim(p_nota), ''), 200))
  returning * into n;
  if t.id is not null then
    update public.pendiente_tomas set soltada_en = now(), soltada_motivo = 'no_se_pudo' where id = t.id;
  end if;
  return jsonb_build_object('prioridad_id', r.id, 'no_se_pudo_id', n.id, 'nuevo', true);
end $$;

-- «Enterado»: registra los avisos vistos (lista de {prioridad_id, ronda, desde}). Idempotente.
create or replace function app.fn_prioridad_enterado(p_avisos jsonb) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo uuid := app.personal_actual();
  n integer;
begin
  if jsonb_typeof(p_avisos) <> 'array' or jsonb_array_length(p_avisos) > 50 then
    raise exception 'Avisos inválidos' using errcode = '22023';
  end if;
  insert into public.prioridad_avisos_vistos (unidad_id, servicio_id, prioridad_id, persona_id, ronda, desde)
  select r.unidad_id, v_servicio, r.id, v_yo, a.ronda, a.desde
    from jsonb_to_recordset(p_avisos) as a (prioridad_id uuid, ronda integer, desde timestamptz)
    join public.pendiente_prioridades r on r.id = a.prioridad_id and r.servicio_id = v_servicio
   where a.ronda between 0 and app.prioridad_ronda(r.marcada_en, now())
     and a.desde between r.marcada_en and now()
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- ── 7. Lecturas ────────────────────────────────────────────────────────────────
-- Interna, con el instante inyectado (pruebas sin depender de la hora); la pública usa now().
-- p_jefe agrega lo de la tarjeta «Mis prioritarios»: vistos, hechos del día y el acumulado.
create or replace function app.prioritarios_en(p_ahora timestamptz, p_jefe boolean default false)
returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_yo uuid;
  v_soy_residente boolean;
  v_dia date;
  v_guardia uuid;
  v_activos jsonb;
  v_avisos jsonb;
  v_extra jsonb := '{}'::jsonb;
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_yo := app.personal_actual();
  v_soy_residente := v_yo is not null and (app.residente_activo(v_servicio, v_yo)).id is not null;
  v_dia := app.dia_de_guardia(p_ahora);
  select g.guardia_id into v_guardia from app.guardia_del_dia(v_servicio, v_dia) g;

  with
  res as materialized (
    select p.id, p.nombre_completo, r.grado,
           app.es_de_la_guardia(v_servicio, p.id, v_guardia, v_dia) as de_guardia
      from public.personal p
      left join public.residentes r on r.personal_id = p.id and r.servicio_id = v_servicio
     where p.servicio_id = v_servicio and p.activo and p.tipo = 'residente'
       and (r.fin_rotacion is null or r.fin_rotacion >= v_dia)
  ),
  hay_guardia as (select exists (select from res where de_guardia) as si),
  act as materialized (
    select pr.*, x.tipo, x.descripcion, x.datos, x.del_jefe, e.cama, pa.nombre_completo as paciente,
           app.prioridad_ronda(pr.marcada_en, p_ahora) as ronda,
           a.asignada_a, a.asignada_en, a.asignada_por, a.origen as asig_origen,
           t.persona_id as tiene, t.tomada_en,
           n.id as nsp_id, n.motivo as nsp_motivo, n.nota as nsp_nota, n.persona_id as nsp_por,
           n.registrado_en as nsp_en,
           greatest(pr.marcada_en, coalesce(a.asignada_en, pr.marcada_en)) as desde0
      from public.pendiente_prioridades pr
      join public.pendientes x on x.id = pr.pendiente_id and x.servicio_id = v_servicio and x.estado = 'abierto'
      join public.estancias e on e.id = pr.estancia_id and e.servicio_id = v_servicio
      join public.pacientes pa on pa.id = e.paciente_id
      left join public.pendiente_asignaciones a
        on a.servicio_id = v_servicio and a.pendiente_id = pr.pendiente_id and a.retirada_en is null
      left join lateral (select * from app.toma_vigente(v_servicio, pr.pendiente_id)) t on t.id is not null
      left join public.prioridad_no_se_pudo n
        on n.servicio_id = v_servicio and n.prioridad_id = pr.id and n.atendido_en is null
     where pr.servicio_id = v_servicio and pr.retirada_en is null and pr.marcada_en <= p_ahora
  ),
  -- Quién puede actuar: quien lo tiene; si nadie, el asignado; si tampoco, la guardia activa (sin
  -- rotación ni nadie en ella, todos los residentes). Con un «no se pudo» abierto, nadie: decide el jefe.
  actuan as (
    select a.id as prioridad_id, s.id as persona_id
      from act a
      cross join hay_guardia hg
      join res s on case when a.nsp_id is not null then false
                         when a.tiene is not null then s.id = a.tiene
                         when a.asignada_a is not null then s.id = a.asignada_a
                         when hg.si then s.de_guardia
                         else true end
  ),
  nombres as (select p.id, p.nombre_completo, r.grado from public.personal p
                left join public.residentes r on r.personal_id = p.id and r.servicio_id = v_servicio
               where p.servicio_id = v_servicio)
  select
    coalesce(jsonb_agg(jsonb_build_object(
      'id', a.id, 'pendiente_id', a.pendiente_id, 'estancia_id', a.estancia_id,
      'cama', a.cama, 'paciente', a.paciente, 'tipo', a.tipo, 'descripcion', a.descripcion,
      'datos', a.datos, 'del_jefe', a.del_jefe, 'nota', a.nota,
      'marcada_en', a.marcada_en,
      'marcada_por', (select jsonb_build_object('id', m.id, 'nombre', m.nombre_completo) from nombres m where m.id = a.marcada_por),
      'ronda', a.ronda,
      'para', case when a.asignada_a is not null then (select jsonb_build_object(
                'id', m.id, 'nombre', m.nombre_completo, 'grado', m.grado, 'desde', a.asignada_en,
                'por_jefe', a.asig_origen = 'jefe') from nombres m where m.id = a.asignada_a) end,
      'para_mi', v_yo is not null and a.asignada_a = v_yo,
      'lo_tiene', case when a.tiene is not null then (select jsonb_build_object(
                'id', m.id, 'nombre', m.nombre_completo, 'grado', m.grado, 'desde', a.tomada_en)
                from nombres m where m.id = a.tiene) end,
      'lo_tengo', v_yo is not null and a.tiene = v_yo,
      'no_se_pudo', case when a.nsp_id is not null then jsonb_build_object(
                'motivo', a.nsp_motivo, 'nota', a.nsp_nota, 'en', a.nsp_en,
                'por', (select jsonb_build_object('id', m.id, 'nombre', m.nombre_completo, 'grado', m.grado)
                          from nombres m where m.id = a.nsp_por)) end,
      'puedo_actuar', exists (select from actuan u where u.prioridad_id = a.id and u.persona_id = v_yo),
      'vistos', case when p_jefe then jsonb_build_object(
                'total', (select count(*) from res),
                'n', (select count(*) from res s
                       where s.id = a.tiene
                          or exists (select from public.prioridad_avisos_vistos v
                                      where v.servicio_id = v_servicio and v.prioridad_id = a.id
                                        and v.persona_id = s.id and v.desde >= a.desde0)),
                'sin_ver', coalesce((select jsonb_agg(s.nombre_completo order by s.nombre_completo) from res s
                       where s.id is distinct from a.tiene
                         and not exists (select from public.prioridad_avisos_vistos v
                                          where v.servicio_id = v_servicio and v.prioridad_id = a.id
                                            and v.persona_id = s.id and v.desde >= a.desde0)), '[]'::jsonb),
                'primera_toma', (select min(t2.tomada_en) from public.pendiente_tomas t2
                                  where t2.servicio_id = v_servicio and t2.pendiente_id = a.pendiente_id
                                    and t2.tomada_en >= a.marcada_en)) end)
      order by a.marcada_en, a.id), '[]'::jsonb),
    -- Avisos que se le deben a quien mira (solo residentes): uno por prioritario, en una sola hoja.
    coalesce((select jsonb_agg(z.aviso order by z.marcada_en, z.id) from (
      select a.id, a.marcada_en,
             case
               when a.ronda >= 1 and u.persona_id is not null and not exists (
                      select from public.prioridad_avisos_vistos v
                       where v.servicio_id = v_servicio and v.prioridad_id = a.id and v.persona_id = v_yo
                         and v.ronda = a.ronda and v.desde = a.marcada_en)
                 then jsonb_build_object('prioridad_id', a.id, 'clase', 'realerta', 'ronda', a.ronda,
                        'claves', jsonb_build_array(jsonb_build_object('prioridad_id', a.id, 'ronda', a.ronda,
                                                                       'desde', a.marcada_en))
                                  || case when v0.id is null and a.tiene is distinct from v_yo
                                          then jsonb_build_array(jsonb_build_object('prioridad_id', a.id,
                                                 'ronda', 0, 'desde', a.desde0)) else '[]'::jsonb end)
               when v0.id is null and a.tiene is distinct from v_yo
                 then jsonb_build_object('prioridad_id', a.id,
                        'clase', case when a.asignada_a is not null then 'asignado' else 'nuevo' end,
                        'ronda', 0,
                        'claves', jsonb_build_array(jsonb_build_object('prioridad_id', a.id, 'ronda', 0,
                                                                       'desde', a.desde0)))
             end as aviso
        from act a
        left join actuan u on u.prioridad_id = a.id and u.persona_id = v_yo
        left join lateral (select v.id from public.prioridad_avisos_vistos v
                            where v.servicio_id = v_servicio and v.prioridad_id = a.id and v.persona_id = v_yo
                              and v.ronda = 0 and v.desde = a.desde0) v0 on true
       where v_soy_residente) z where z.aviso is not null), '[]'::jsonb)
    into v_activos, v_avisos
    from act a;

  if p_jefe then
    v_extra := jsonb_build_object(
      -- Hechos (o cancelados) del día de guardia: cuánto tardó cada uno.
      'del_dia', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', pr.id, 'pendiente_id', x.id, 'estancia_id', pr.estancia_id, 'cama', e.cama,
                 'paciente', pa.nombre_completo, 'tipo', x.tipo, 'descripcion', x.descripcion,
                 'datos', x.datos, 'marcada_en', pr.marcada_en, 'cerrado_en', x.cerrado_en,
                 'estado', x.estado, 'egreso', e.egreso_en is not null,
                 'cerrado_por', (select jsonb_build_object('id', m.id, 'nombre', m.nombre_completo, 'grado', rr.grado)
                                   from public.personal m
                                   left join public.residentes rr on rr.personal_id = m.id and rr.servicio_id = v_servicio
                                  where m.id = x.cerrado_por and m.servicio_id = v_servicio),
                 'primera_toma', (select min(t.tomada_en) from public.pendiente_tomas t
                                   where t.servicio_id = v_servicio and t.pendiente_id = x.id))
               order by x.cerrado_en desc)
          from public.pendiente_prioridades pr
          join public.pendientes x on x.id = pr.pendiente_id and x.servicio_id = v_servicio
          join public.estancias e on e.id = pr.estancia_id and e.servicio_id = v_servicio
          join public.pacientes pa on pa.id = e.paciente_id
         where pr.servicio_id = v_servicio and pr.retirada_en is null and x.estado <> 'abierto'
           and x.cerrado_en <= p_ahora and app.dia_de_guardia(x.cerrado_en) = v_dia), '[]'::jsonb),
      -- Historial mínimo: los resueltos de los últimos 30 días (para la mediana de minutos).
      'mes', (select jsonb_build_object(
                'n', count(*),
                'mediana_min', round((percentile_cont(0.5) within group (
                   order by extract(epoch from (x.cerrado_en - pr.marcada_en)) / 60))::numeric))
                from public.pendiente_prioridades pr
                join public.pendientes x on x.id = pr.pendiente_id and x.servicio_id = v_servicio
               where pr.servicio_id = v_servicio and pr.retirada_en is null and x.estado = 'resuelto'
                 and x.cerrado_en between p_ahora - interval '30 days' and p_ahora));
  end if;

  return jsonb_build_object(
    'generado_en', p_ahora,
    'ajustes', app.prioridad_ajustes(),
    'yo', v_yo,
    'soy_residente', v_soy_residente,
    'activos', v_activos,
    'avisos', v_avisos) || v_extra;
end $$;

create or replace function app.prioritarios() returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select app.prioritarios_en(now(), false)
$$;

create or replace function app.prioritarios_del_jefe() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe ve «Mis prioritarios»' using errcode = '42501';
  end if;
  return app.prioritarios_en(now(), true);
end $$;

-- Versión barata para el sondeo de la pantalla: cambia cuando cambia algo que se ve (marcar,
-- dirigir, tomar, no se pudo, resolver, vistos de quien mira) o cuando empieza una ronda nueva.
create or replace function app.prioritarios_version() returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_yo uuid;
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_yo := app.personal_actual();
  return md5(coalesce((
    select string_agg(concat_ws(':', pr.id, pr.pendiente_id, pr.version, pr.retirada_en, x.estado,
                                app.prioridad_ronda(pr.marcada_en, now()),
                                (select count(*) || '.' || coalesce(sum(t.version), 0) from public.pendiente_tomas t
                                  where t.servicio_id = v_servicio and t.pendiente_id = pr.pendiente_id),
                                (select count(*) || '.' || coalesce(sum(a.version), 0) from public.pendiente_asignaciones a
                                  where a.servicio_id = v_servicio and a.pendiente_id = pr.pendiente_id),
                                (select count(*) || '.' || coalesce(sum(n.version), 0) from public.prioridad_no_se_pudo n
                                  where n.servicio_id = v_servicio and n.prioridad_id = pr.id),
                                (select count(*) from public.prioridad_avisos_vistos v
                                  where v.servicio_id = v_servicio and v.prioridad_id = pr.id
                                    and (v.persona_id = v_yo or app.es_jefe()))),
                      '|' order by pr.id)
      from public.pendiente_prioridades pr
      join public.pendientes x on x.id = pr.pendiente_id and x.servicio_id = v_servicio
     where pr.servicio_id = v_servicio
       and (pr.retirada_en is null and (x.estado = 'abierto' or x.cerrado_en > now() - interval '1 day')
            or pr.retirada_en > now() - interval '1 day')), ''));
end $$;

-- ── 8. Privilegios ─────────────────────────────────────────────────────────────
revoke all on function app.fn_prioridad_marcar(uuid, text, uuid, uuid) from public, anon, service_role;
grant execute on function app.fn_prioridad_marcar(uuid, text, uuid, uuid) to authenticated;
revoke all on function app.fn_pendiente_prioritario_crear(uuid, public.tipo_pendiente, text, text, uuid, uuid)
  from public, anon, service_role;
grant execute on function app.fn_pendiente_prioritario_crear(uuid, public.tipo_pendiente, text, text, uuid, uuid)
  to authenticated;
revoke all on function app.fn_prioridad_dirigir(uuid, uuid) from public, anon, service_role;
grant execute on function app.fn_prioridad_dirigir(uuid, uuid) to authenticated;
revoke all on function app.fn_prioridad_reintentar(uuid) from public, anon, service_role;
grant execute on function app.fn_prioridad_reintentar(uuid) to authenticated;
revoke all on function app.fn_prioridad_retirar(uuid) from public, anon, service_role;
grant execute on function app.fn_prioridad_retirar(uuid) to authenticated;
revoke all on function app.fn_prioridad_tomar(uuid) from public, anon, service_role;
grant execute on function app.fn_prioridad_tomar(uuid) to authenticated;
revoke all on function app.fn_prioridad_no_se_pudo(uuid, text, text) from public, anon, service_role;
grant execute on function app.fn_prioridad_no_se_pudo(uuid, text, text) to authenticated;
revoke all on function app.fn_prioridad_enterado(jsonb) from public, anon, service_role;
grant execute on function app.fn_prioridad_enterado(jsonb) to authenticated;
-- La de instante inyectado no la ejecuta nadie de la app: un cliente no elige «qué hora es».
revoke all on function app.prioritarios_en(timestamptz, boolean) from public, anon, authenticated, service_role;
revoke all on function app.prioritarios() from public, anon, service_role;
grant execute on function app.prioritarios() to authenticated;
revoke all on function app.prioritarios_del_jefe() from public, anon, service_role;
grant execute on function app.prioritarios_del_jefe() to authenticated;
revoke all on function app.prioritarios_version() from public, anon, service_role;
grant execute on function app.prioritarios_version() to authenticated;
