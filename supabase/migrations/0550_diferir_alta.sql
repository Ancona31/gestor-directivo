-- 0550 · «Diferir alta» (Ángel, 4 dic; docs/especificacion/origen/dar-de-alta-al-corriente.md,
-- sección «Diferir alta»).
--
-- «Cuando un paciente está de alta y se complica debe haber opción de diferir alta; al agregar un
-- pendiente a un paciente de alta el sistema debe preguntar si se difiere alta; en caso de que no,
-- el pendiente no impide el estado de alta; en caso de que se elija diferir alta el sistema pregunta
-- ¿está grave?; el paciente debe cambiar de estado a evolución.»
--
-- «De alta» = estado guardado prealta (la del operado o la de «Dar de alta» con fecha), listo para
-- alta («Ya puede irse» o «Dar de alta · Hoy») o alta demorada. Un solo «Diferir alta» para todos.
--
--  1. public.altas_diferidas: una fila por alta diferida (quién, cuándo, desde qué estado, si quedó
--     grave y con qué motivo, el pendiente que lo motivó y el alta iniciada que se canceló). Auditada;
--     RLS forzado por app.servicio_id(); sin escritura directa ni delete. Solo se marca deshecha.
--  2. app.fn_diferir_alta(estancia, grave, motivo, pendiente, clave): rechaza si el paciente no está
--     de alta (la base no confía en el cliente). Pasa a «en evolución» (no al estado de antes: así lo
--     pidió Ángel) con el motivo «Se difirió el alta». Si está grave, lo marca grave con su motivo
--     (el mismo requisito de app.fn_marcar_grave: un paciente grave requiere motivo, salvo que ya lo
--     tenga). Si tenía un alta iniciada (0530), la cancela a nombre de quien difiere. Idempotente
--     por clave (servicio + clave). Cualquiera con captura (residente, médico de base o jefe).
--  3. app.fn_deshacer_diferir_alta(diferida): «Deshacer» del aviso, 10 minutos, quien la difirió o
--     el jefe. Regresa el estado, el reloj de la prealta, la gravedad y, si había, el alta iniciada
--     con su día. El pendiente que se agregó se queda (es otra acción).
--
-- Toda función security definer toma el servicio de la sesión en su primera línea
-- (app.exigir_captura) y busca solo dentro de él. Nada recibe unidad ni servicio.

-- ── 1. Tabla ───────────────────────────────────────────────────────────────────
create table public.altas_diferidas (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  estancia_id uuid not null,
  -- Cómo estaba (para «Deshacer»).
  estado_previo public.estado_estancia not null
    check (estado_previo in ('prealta', 'listo_para_alta', 'alta_demorada')),
  estado_manual_previo boolean not null,
  estado_motivo_previo text,
  prealta_hasta_previo timestamptz,
  grave_previo boolean not null,
  grave_motivo_previo text,
  -- La respuesta a «¿Está grave?» y el motivo con que quedó.
  grave boolean not null,
  grave_motivo text,
  -- El alta iniciada (0530) que se canceló al diferir, y el pendiente que lo motivó (si vino de
  -- «Agregar pendiente»).
  alta_iniciada_id uuid,
  pendiente_id uuid,
  clave_idempotencia uuid,
  diferida_por uuid not null,
  diferida_en timestamptz not null default now(),
  deshecha_en timestamptz,
  deshecha_por uuid,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (diferida_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (deshecha_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (pendiente_id, servicio_id) references public.pendientes (id, servicio_id),
  check ((deshecha_en is null) = (deshecha_por is null)),
  check (not grave or nullif(trim(grave_motivo), '') is not null)
);
-- El alta iniciada es del mismo servicio (llave compuesta: altas_iniciadas no la declara única).
create unique index altas_iniciadas_id_servicio on public.altas_iniciadas (id, servicio_id);
alter table public.altas_diferidas
  add foreign key (alta_iniciada_id, servicio_id) references public.altas_iniciadas (id, servicio_id);
comment on table public.altas_diferidas is
  '«Diferir alta» (0550): quién, cuándo, desde qué estado de alta, si quedó grave y por qué. Pasa a en evolución. Solo se deshace; nunca se borra.';
create unique index altas_diferidas_clave on public.altas_diferidas (servicio_id, clave_idempotencia)
  where clave_idempotencia is not null;
create index altas_diferidas_estancia on public.altas_diferidas (estancia_id, diferida_en desc);

create trigger tocar before update on public.altas_diferidas
  for each row execute function app.tocar_fila();

-- Fila fija: solo se deshace, una vez.
create or replace function app.alta_diferida_fija() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  movibles constant text[] := array['deshecha_en', 'deshecha_por', 'version', 'actualizado_en'];
begin
  if (to_jsonb(new) - movibles) is distinct from (to_jsonb(old) - movibles) or old.deshecha_en is not null then
    raise exception 'Un alta diferida solo se deshace' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.alta_diferida_fija() from public, anon, authenticated, service_role;
create trigger fija before update on public.altas_diferidas
  for each row execute function app.alta_diferida_fija();

alter table public.altas_diferidas enable row level security;
alter table public.altas_diferidas force row level security;
revoke all on public.altas_diferidas from anon, authenticated, service_role;
grant select on public.altas_diferidas to authenticated;
create policy altas_diferidas_leer on public.altas_diferidas for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));
call auditoria.activar('public.altas_diferidas', '{version}');

-- ── 2. Diferir ─────────────────────────────────────────────────────────────────
-- Los estados «de alta» (guardados). Espejo de `ESTADOS_DE_ALTA` (src/lib/dominio/censo/alta.ts).
create or replace function app.estados_de_alta() returns public.estado_estancia[]
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select array['prealta', 'listo_para_alta', 'alta_demorada']::public.estado_estancia[]
$$;

create or replace function app.fn_diferir_alta(
  p_estancia uuid, p_grave boolean, p_motivo text default null, p_pendiente uuid default null,
  p_clave uuid default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_persona uuid := app.personal_actual();
  v_motivo text := left(nullif(trim(regexp_replace(coalesce(p_motivo, ''), '\s+', ' ', 'g')), ''), 200);
  e public.estancias;
  d public.altas_diferidas;
  a public.altas_iniciadas;
begin
  select * into e from public.estancias where id = p_estancia and servicio_id = v_servicio;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  -- Con la estancia tomada (doble toque: el segundo espera y encuentra el primero).
  e := app.censo_tomar_estancia(e.id);
  if p_clave is not null then
    select * into d from public.altas_diferidas where servicio_id = v_servicio and clave_idempotencia = p_clave;
    if found then
      return jsonb_build_object('diferida_id', d.id, 'estado', e.estado, 'grave', e.grave, 'repetido', true);
    end if;
  end if;
  if e.invalidada_en is not null then
    raise exception 'Ese registro se retiró por error o se anuló' using errcode = 'P0001';
  end if;
  if p_grave is null then
    raise exception 'Falta decir si está grave' using errcode = '22023';
  end if;
  if not e.estado = any (app.estados_de_alta()) then
    raise exception 'El paciente no está de alta: no hay alta que diferir' using errcode = 'P0001',
      hint = 'no_de_alta';
  end if;
  if p_grave and v_motivo is null and nullif(trim(e.grave_motivo), '') is null then
    raise exception 'Un paciente grave requiere motivo' using errcode = '22023';
  end if;
  if p_pendiente is not null and not exists (
       select from public.pendientes x
        where x.id = p_pendiente and x.servicio_id = v_servicio and x.estancia_id = e.id) then
    raise exception 'Ese pendiente no es de este paciente' using errcode = 'P0002';
  end if;
  if v_persona is null then
    raise exception 'Sin persona declarada' using errcode = '42501';
  end if;

  -- El alta iniciada vigente se cancela antes de cambiar el estado (así el disparador de 0530 no la
  -- da por terminada «por estado»: la terminó quien difirió).
  update public.altas_iniciadas
     set cancelada_en = now(), cancelada_por = v_persona
   where estancia_id = e.id and servicio_id = v_servicio and cancelada_en is null and terminada_en is null
  returning * into a;

  insert into public.altas_diferidas
    (unidad_id, servicio_id, estancia_id, estado_previo, estado_manual_previo, estado_motivo_previo,
     prealta_hasta_previo, grave_previo, grave_motivo_previo, grave, grave_motivo, alta_iniciada_id,
     pendiente_id, clave_idempotencia, diferida_por)
  values
    (e.unidad_id, e.servicio_id, e.id, e.estado, e.estado_manual, e.estado_motivo, e.prealta_hasta, e.grave,
     e.grave_motivo, p_grave, case when p_grave then coalesce(v_motivo, e.grave_motivo) end, a.id,
     p_pendiente, p_clave, v_persona)
  returning * into d;

  -- A evolución (no al estado de antes). «No está grave» no le quita la marca a quien ya la tenía.
  update public.estancias
     set estado = 'en_evolucion', estado_manual = true, estado_motivo = 'Se difirió el alta',
         grave = case when p_grave then true else grave end,
         grave_motivo = case when p_grave then coalesce(v_motivo, grave_motivo) else grave_motivo end
   where id = e.id and servicio_id = v_servicio
  returning * into e;
  perform app.recalcular_estado(e.id);
  select * into e from public.estancias where id = e.id;
  return jsonb_build_object('diferida_id', d.id, 'estado', e.estado, 'grave', e.grave,
                            'alta_iniciada_id', a.id, 'repetido', false);
end $$;

-- ── 3. Deshacer ────────────────────────────────────────────────────────────────
create or replace function app.fn_deshacer_diferir_alta(p_diferida uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  d public.altas_diferidas;
  a public.altas_iniciadas;
  e public.estancias;
begin
  select * into d from public.altas_diferidas where id = p_diferida and servicio_id = v_servicio;
  if d.id is null then
    raise exception 'No se encontró' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(d.estancia_id);
  select * into d from public.altas_diferidas where id = d.id for update;
  if d.deshecha_en is not null then
    return jsonb_build_object('diferida_id', d.id, 'estado', e.estado, 'repetido', true);
  end if;
  if not app.es_mio_o_jefe(d.diferida_por) then
    raise exception 'Solo quien la difirió (o el jefe) puede deshacerlo' using errcode = '42501';
  end if;
  if d.diferida_en < now() - interval '10 minutes' then
    raise exception 'Ya no se deshace: pasaron más de 10 minutos' using errcode = 'P0001';
  end if;
  if e.estado <> 'en_evolucion' then
    raise exception 'El paciente ya cambió de estado: no se puede deshacer' using errcode = 'P0001';
  end if;

  update public.altas_diferidas set deshecha_en = now(), deshecha_por = app.personal_actual() where id = d.id;
  -- El reloj de la prealta vuelve tal cual (0530: app.estancia_antes lo toma de la transacción).
  perform set_config('app.prealta_hasta',
                     case when d.estado_previo = 'prealta' then coalesce(d.prealta_hasta_previo::text, '') else '' end,
                     true);
  update public.estancias
     set estado = d.estado_previo, estado_manual = d.estado_manual_previo, estado_motivo = d.estado_motivo_previo,
         grave = d.grave_previo, grave_motivo = d.grave_motivo_previo
   where id = e.id and servicio_id = v_servicio
  returning * into e;
  perform set_config('app.prealta_hasta', '', true);
  -- El alta iniciada vuelve (una nueva con los mismos datos: la cancelada no cambia).
  if d.alta_iniciada_id is not null then
    select * into a from public.altas_iniciadas where id = d.alta_iniciada_id and servicio_id = v_servicio;
    insert into public.altas_iniciadas
      (unidad_id, servicio_id, estancia_id, fecha, estado_previo, estado_manual_previo, estado_motivo_previo,
       iniciada_por, iniciada_en)
    values (a.unidad_id, a.servicio_id, a.estancia_id, a.fecha, a.estado_previo, a.estado_manual_previo,
            a.estado_motivo_previo, a.iniciada_por, a.iniciada_en);
  end if;
  return jsonb_build_object('diferida_id', d.id, 'estado', e.estado, 'repetido', false);
end $$;

-- ── Privilegios (misma lista en 999) ───────────────────────────────────────────
revoke all on function app.estados_de_alta() from public, anon, authenticated, service_role;
revoke all on function app.fn_diferir_alta(uuid, boolean, text, uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_diferir_alta(uuid, boolean, text, uuid, uuid) to authenticated;
revoke all on function app.fn_deshacer_diferir_alta(uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_deshacer_diferir_alta(uuid) to authenticated;
