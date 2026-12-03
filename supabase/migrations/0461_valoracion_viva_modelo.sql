-- 0461 · La valoración que no se suelta: el modelo (entregas 3 y 4 de
-- docs/propuestas/flujo-valoraciones-preoperatorias.md; manda docs/decisiones/2026-12-03-flujo-valoraciones-y-reingreso.md
-- y el origen docs/especificacion/origen/valoraciones-preoperatorias.md).
--
-- La «madre» es el pendiente VPO/VPA que ya existe: con «no apto» ya NO se cierra (0463). Lo que pidió
-- el valorador nace como pendientes hijos colgados de ella, cada uno con su formato; cuando todo lo
-- pedido está, la madre vuelve sola a «Solicitar revaloración a …». Aquí, lo que eso necesita:
--
--  1. Varios pendientes abiertos del mismo tipo, distinguidos por su texto: interconsulta (neumología
--     y cardiología a la vez), estudio de imagen, envío a otra unidad, estudio de gabinete y «Revisar
--     si ya está en condiciones», además de «Otro» y «Laboratorio especial» (0045). app.tipos_por_texto
--     dice cuáles; los índices y las búsquedas de «el que ya estaba abierto» usan esa lista.
--  2. Tipos nuevos (0460) en las listas de solicitud y formatos: el estudio de gabinete se pide con
--     4-30-200 de fábrica o con 4-30-8 si el usuario lo elige (decisión 6); la hoja elegida queda en
--     `datos.formato` del pendiente y es la que cumple su primer tiempo.
--  3. Solicitud «contestada»: cada vuelta es una solicitud nueva; la anterior no se deshace (el papel
--     sí salió y la contestaron): queda contestada, con quién y cuándo. Vigente = ni deshecha ni
--     contestada. Las lecturas y operaciones de 0401 se ajustan a esa definición.
--  4. valoraciones.valoro: qué servicio dio la valoración (Medicina interna, Anestesiología,
--     Cardiología). Solo medicina interna o cardiología dan la VPO (riesgo cardiaco).
--  5. Tablas nuevas, con unidad y servicio obligatorios, llaves compuestas y RLS forzado por
--     app.servicio_id(); sin escritura directa ni delete:
--       · valoracion_vueltas: cada respuesta del hilo (no apto de la madre con su motivo y qué sigue;
--         respuesta de una interconsulta del hilo). Fija; solo se anula (Deshacer).
--       · valoracion_pedidos: lo que se pidió, colgado de su padre (la madre u otra interconsulta del
--         hilo: varios niveles). Un mismo pendiente puede servir a la VPO y a la VPA.
--       · valoracion_pelotas: quién tiene la pelota y desde cuándo (residente, interconsultante,
--         estudio, paciente, jefatura), por madre. Se guarda desde hoy (los indicadores son de la
--         entrega 6).

-- ── 1. Varios abiertos por texto ───────────────────────────────────────────────
create or replace function app.tipos_por_texto() returns public.tipo_pendiente[]
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select array['otro', 'lab_especial', 'interconsulta', 'otra_unidad', 'rx_control', 'estudio_gabinete',
               'en_condiciones']::public.tipo_pendiente[]
$$;
revoke all on function app.tipos_por_texto() from public, anon;
grant execute on function app.tipos_por_texto() to authenticated, service_role;

drop index public.pendientes_uno_abierto;
drop index public.pendientes_texto_abierto;
create unique index pendientes_uno_abierto on public.pendientes (estancia_id, tipo)
  where estado = 'abierto'
    and tipo not in ('otro', 'lab_especial', 'interconsulta', 'otra_unidad', 'rx_control', 'estudio_gabinete',
                     'en_condiciones');
create unique index pendientes_texto_abierto
  on public.pendientes (estancia_id, tipo, (coalesce(lower(trim(descripcion)), '')))
  where estado = 'abierto'
    and tipo in ('otro', 'lab_especial', 'interconsulta', 'otra_unidad', 'rx_control', 'estudio_gabinete',
                 'en_condiciones');
alter table public.pendientes
  add constraint pendientes_hilo_con_texto
    check (tipo not in ('estudio_gabinete', 'en_condiciones') or descripcion is not null);

-- «El que ya estaba abierto» (doble toque, deshacer, nacimiento heredado) por la misma lista y sin
-- perder los de texto nulo. Sobre la definición vigente; si cambió, se avisa.
do $$
declare
  f text;
  def text;
  nueva text;
begin
  foreach f in array array['app.crear_pendiente_manual(uuid, public.tipo_pendiente, text, jsonb)',
                           'app.fn_deshacer_pendiente(uuid)', 'app.pendiente_nacimiento()'] loop
    def := pg_get_functiondef(f::regprocedure);
    if position('tipos_por_texto' in def) > 0 then
      continue;
    end if;
    nueva := replace(def, $v$p_tipo not in ('otro', 'lab_especial') or lower(trim(x.descripcion)) = lower(v_desc)$v$,
                     $v$not (p_tipo = any (app.tipos_por_texto())) or coalesce(lower(trim(x.descripcion)), '') = coalesce(lower(v_desc), '')$v$);
    nueva := replace(nueva, $v$p.tipo not in ('otro', 'lab_especial')
            or lower(trim(x.descripcion)) = lower(trim(p.descripcion))$v$,
                     $v$not (p.tipo = any (app.tipos_por_texto()))
            or coalesce(lower(trim(x.descripcion)), '') = coalesce(lower(trim(p.descripcion)), '')$v$);
    nueva := replace(nueva, $v$new.tipo not in ('otro', 'lab_especial')$v$,
                     $v$not (new.tipo = any (app.tipos_por_texto()))$v$);
    if nueva = def then
      raise exception '% cambió: revisa la búsqueda del pendiente abierto por texto', f;
    end if;
    execute nueva;
  end loop;
end $$;

-- ── 2. Tipos nuevos en las listas ─────────────────────────────────────────────
create or replace function app.tipos_de_solicitud() returns public.tipo_pendiente[]
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select array['labs_prequirurgicos', 'actualizar_labs', 'tomar_tsh', 'hb_posquirurgica', 'lab_especial',
               'rx_lesion', 'rx_torax', 'rx_control', 'ecg', 'vpo', 'vpa', 'interconsulta', 'otra_unidad',
               'transfundir', 'hoja_quirurgica', 'consentimiento',
               'material_osteosintesis', 'estudio_gabinete']::public.tipo_pendiente[]
$$;

do $$
declare
  def text;
  nueva text;
begin
  def := pg_get_functiondef('app.formatos_de_pendiente(public.tipo_pendiente)'::regprocedure);
  if position('estudio_gabinete' in def) = 0 then
    nueva := replace(def, $v$    when 'otra_unidad' then array['referencia']$v$,
                     $v$    when 'otra_unidad' then array['referencia']
    when 'estudio_gabinete' then array['servicios', 'referencia']$v$);
    if nueva = def then
      raise exception 'app.formatos_de_pendiente cambió: revisa dónde agregar estudio_gabinete';
    end if;
    execute nueva;
  end if;
  def := pg_get_functiondef('app.grupo_pendiente(public.tipo_pendiente)'::regprocedure);
  if position('estudio_gabinete' in def) = 0 then
    nueva := replace(def, $v$    when 'interconsulta' then 'interconsultas'$v$,
                     $v$    when 'interconsulta' then 'interconsultas' when 'estudio_gabinete' then 'interconsultas'
    when 'en_condiciones' then 'otros'$v$);
    if nueva = def then
      raise exception 'app.grupo_pendiente cambió: revisa dónde agregar estudio_gabinete';
    end if;
    execute nueva;
  end if;
  -- La hoja que cumple el primer tiempo: la elegida (datos.formato) si es una de las suyas.
  def := pg_get_functiondef('app.fn_emitir_formato(uuid, text, jsonb, uuid, uuid)'::regprocedure);
  if position($v$p.datos ->> 'formato'$v$ in def) = 0 then
    nueva := replace(def, $v$     and p_formato = (app.formatos_de_pendiente(p.tipo))[1] then$v$,
                     $v$     and p_formato = (case when (p.datos ->> 'formato') = any (app.formatos_de_pendiente(p.tipo))
                           then p.datos ->> 'formato' else (app.formatos_de_pendiente(p.tipo))[1] end) then$v$);
    if nueva = def then
      raise exception 'app.fn_emitir_formato cambió: revisa la hoja que cumple el primer tiempo';
    end if;
    execute nueva;
  end if;
end $$;

-- ── 3. Solicitud contestada ───────────────────────────────────────────────────
alter table public.pendiente_solicitudes
  add column contestada_en timestamptz,
  add column contestada_por uuid,
  add constraint pendiente_solicitudes_contestada_por
    foreign key (contestada_por, servicio_id) references public.personal (id, servicio_id),
  add constraint pendiente_solicitudes_contestada check ((contestada_en is null) = (contestada_por is null)),
  add constraint pendiente_solicitudes_una_salida check (contestada_en is null or deshecha_en is null);
comment on column public.pendiente_solicitudes.contestada_en is
  'La valoración o interconsulta pedida con esta solicitud ya contestó (0461): deja de ser vigente; la siguiente vuelta es otra solicitud.';
drop index public.pendiente_solicitudes_vigente;
create unique index pendiente_solicitudes_vigente on public.pendiente_solicitudes (servicio_id, pendiente_id)
  where deshecha_en is null and contestada_en is null;

-- Fila fija: solo se deshace o se contesta, una vez.
create or replace function app.pendiente_solicitud_fija() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if (new.unidad_id, new.servicio_id, new.pendiente_id, new.estancia_id, new.modo, new.formato_emitido_id,
      new.folio, new.desde, new.heredada_de, new.registrada_por, new.clave_idempotencia, new.creado_en)
     is distinct from
     (old.unidad_id, old.servicio_id, old.pendiente_id, old.estancia_id, old.modo, old.formato_emitido_id,
      old.folio, old.desde, old.heredada_de, old.registrada_por, old.clave_idempotencia, old.creado_en)
     or old.deshecha_en is not null or old.contestada_en is not null then
    raise exception 'Una solicitud registrada solo se deshace o se contesta' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.pendiente_solicitud_fija() from public, anon, authenticated, service_role;

-- Vigente = ni deshecha ni contestada, en todas las lecturas y operaciones de 0401.
do $$
declare
  f text;
  def text;
  nueva text;
begin
  foreach f in array array['app.registrar_solicitud(public.pendientes, text, uuid, integer, uuid)',
                           'app.fn_decidir_pendiente(uuid, public.decision_pendiente, text)',
                           'app.fn_deshacer_pendiente(uuid)', 'app.pendiente_solicitud_sigue()',
                           'app.solicitudes_de_pendientes()'] loop
    def := pg_get_functiondef(f::regprocedure);
    if position('contestada_en' in def) > 0 then
      continue;
    end if;
    nueva := regexp_replace(def, '(\m[a-z]\.)deshecha_en is null', '\1deshecha_en is null and \1contestada_en is null', 'g');
    if nueva = def then
      raise exception '% cambió: revisa qué solicitud es la vigente', f;
    end if;
    execute nueva;
  end loop;
end $$;

-- ── 4. Quién dio la valoración ─────────────────────────────────────────────────
alter table public.valoraciones
  add column valoro text check (valoro is null or length(trim(valoro)) between 1 and 60);
comment on column public.valoraciones.valoro is
  'Servicio que dio la valoración (0461): Medicina interna o Cardiología (VPO), Anestesiología (VPA). Nulo en las de antes.';
-- Solo medicina interna o cardiología dan la VPO; la VPA, anestesiología (no se valida en las viejas).
alter table public.valoraciones add constraint valoraciones_quien_valora
  check (valoro is null
         or (tipo = 'vpo' and valoro in ('Medicina interna', 'Cardiología'))
         or (tipo = 'vpa' and valoro = 'Anestesiología'));

-- ── 5. Tablas del hilo ─────────────────────────────────────────────────────────
create table public.valoracion_vueltas (
  id uuid primary key default gen_random_uuid(),
  -- Orden de captura (dos respuestas en la misma transacción comparten creado_en).
  orden bigint generated always as identity,
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  estancia_id uuid not null,
  -- El hilo (VPO o VPA) y su madre; el nodo que contestó: la madre o una interconsulta del hilo.
  tipo public.tipo_valoracion not null,
  madre_id uuid not null,
  nodo_id uuid not null,
  -- La valoración capturada (no apto de la madre) y la solicitud que contestó.
  valoracion_id uuid,
  solicitud_id uuid,
  -- Quién contestó: el dueño de la valoración o el servicio de la interconsulta.
  quien text not null check (length(trim(quien)) between 1 and 80),
  --   no_apto            madre: no apto (motivo obligatorio y qué sigue).
  --   sin_pendientes     interconsulta: por su parte se puede operar (lo que dijo, obligatorio).
  --   pidio_y_vuelve     interconsulta: pidió algo y vuelve a valorar.
  --   pidio_y_no_vuelve  interconsulta: pidió algo más y no vuelve.
  respuesta text not null check (respuesta in ('no_apto', 'sin_pendientes', 'pidio_y_vuelve', 'pidio_y_no_vuelve')),
  motivo text check (motivo is null or length(trim(motivo)) between 1 and 500),
  --   revalora               el mismo dueño vuelve a valorar (con lo pedido).
  --   pasa_a_otro_servicio   la VPO pasa a Cardiología (solo cardiología o interna dan la VPO).
  --   no_candidato           no es candidato a cirugía: lo decide la jefatura (entrega 5).
  siguiente text check (siguiente in ('revalora', 'pasa_a_otro_servicio', 'no_candidato')),
  pasa_a text check (pasa_a is null or pasa_a in ('Cardiología', 'Medicina interna')),
  clave_idempotencia uuid,
  creado_en timestamptz not null default now(),
  creado_por uuid not null,
  anulada_en timestamptz,
  anulada_por uuid,
  anulada_motivo text check (anulada_motivo is null or length(trim(anulada_motivo)) between 1 and 300),
  version integer not null default 1,
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (madre_id, servicio_id) references public.pendientes (id, servicio_id),
  foreign key (nodo_id, servicio_id) references public.pendientes (id, servicio_id),
  foreign key (creado_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (anulada_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (solicitud_id, servicio_id) references public.pendiente_solicitudes (id, servicio_id),
  constraint valoracion_vueltas_id_servicio unique (id, servicio_id),
  check ((respuesta = 'no_apto') = (siguiente is not null)),
  check ((respuesta = 'no_apto') = (valoracion_id is not null)),
  check ((respuesta = 'no_apto') = (nodo_id = madre_id)),
  check ((siguiente = 'pasa_a_otro_servicio') = (pasa_a is not null)),
  check (respuesta not in ('no_apto', 'sin_pendientes') or motivo is not null),
  check (tipo = 'vpo' or siguiente is distinct from 'pasa_a_otro_servicio'),
  check ((anulada_en is null) = (anulada_por is null)),
  check (anulada_motivo is null or anulada_en is not null)
);
alter table public.valoraciones add constraint valoraciones_id_servicio unique (id, servicio_id);
alter table public.valoracion_vueltas
  add constraint valoracion_vueltas_valoracion
    foreign key (valoracion_id, servicio_id) references public.valoraciones (id, servicio_id);
comment on table public.valoracion_vueltas is
  'Respuestas del hilo de una valoración (0461): no apto de la madre y respuestas de sus interconsultas. Fija; solo se anula.';
create unique index valoracion_vueltas_clave on public.valoracion_vueltas (servicio_id, clave_idempotencia)
  where clave_idempotencia is not null;
create index valoracion_vueltas_nodo on public.valoracion_vueltas (nodo_id, orden desc) where anulada_en is null;
create index valoracion_vueltas_estancia on public.valoracion_vueltas (estancia_id, tipo) where anulada_en is null;

create table public.valoracion_pedidos (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  estancia_id uuid not null,
  tipo public.tipo_valoracion not null,
  madre_id uuid not null,
  -- De quién cuelga: la madre o una interconsulta del hilo (nietos, varios niveles).
  padre_id uuid not null,
  hijo_id uuid not null,
  -- La respuesta que lo pidió (nulo: «Agregar algo que pidieron» o «Todavía no está en condiciones»).
  vuelta_id uuid,
  pedido_por text not null check (length(trim(pedido_por)) between 1 and 80),
  creado_en timestamptz not null default now(),
  creado_por uuid not null,
  retirado_en timestamptz,
  retirado_por uuid,
  version integer not null default 1,
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (madre_id, servicio_id) references public.pendientes (id, servicio_id),
  foreign key (padre_id, servicio_id) references public.pendientes (id, servicio_id),
  foreign key (hijo_id, servicio_id) references public.pendientes (id, servicio_id),
  foreign key (vuelta_id, servicio_id) references public.valoracion_vueltas (id, servicio_id),
  foreign key (creado_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (retirado_por, servicio_id) references public.personal (id, servicio_id),
  check (hijo_id <> padre_id and hijo_id <> madre_id),
  check ((retirado_en is null) = (retirado_por is null))
);
comment on table public.valoracion_pedidos is
  'Lo que pidió una valoración o una interconsulta de su hilo (0461): el pendiente hijo, de quién cuelga y quién lo pidió. Se retira (Deshacer), no se borra.';
create unique index valoracion_pedidos_vivo on public.valoracion_pedidos (servicio_id, madre_id, padre_id, hijo_id)
  where retirado_en is null;
create index valoracion_pedidos_padre on public.valoracion_pedidos (padre_id) where retirado_en is null;
create index valoracion_pedidos_hijo on public.valoracion_pedidos (hijo_id) where retirado_en is null;

create table public.valoracion_pelotas (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  estancia_id uuid not null,
  tipo public.tipo_valoracion not null,
  madre_id uuid not null,
  pelota text not null check (pelota in ('residente', 'interconsultante', 'estudio', 'paciente', 'jefatura')),
  quien text check (quien is null or length(trim(quien)) between 1 and 120),
  desde timestamptz not null,
  hasta timestamptz,
  creado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (madre_id, servicio_id) references public.pendientes (id, servicio_id),
  check (hasta is null or hasta >= desde)
);
comment on table public.valoracion_pelotas is
  'Quién tiene la pelota de una valoración y desde cuándo (0461): tramos por madre. Los escribe la base al cambiar el hilo.';
create unique index valoracion_pelotas_abierta on public.valoracion_pelotas (servicio_id, madre_id) where hasta is null;
create index valoracion_pelotas_madre on public.valoracion_pelotas (madre_id, desde);

create trigger tocar before update on public.valoracion_vueltas
  for each row execute function app.tocar_fila();
create trigger tocar before update on public.valoracion_pedidos
  for each row execute function app.tocar_fila();

-- Filas fijas: la vuelta solo se anula; el pedido solo se retira; el tramo solo se cierra. Una vez.
create or replace function app.valoracion_hilo_fijo() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  libres text[] := case tg_table_name
    when 'valoracion_vueltas' then array['anulada_en', 'anulada_por', 'anulada_motivo', 'version', 'actualizado_en']
    when 'valoracion_pedidos' then array['retirado_en', 'retirado_por', 'version', 'actualizado_en']
    else array['hasta'] end;
  antes jsonb := to_jsonb(old);
begin
  if (to_jsonb(new) - libres) is distinct from (antes - libres)
     or coalesce(antes ->> 'anulada_en', antes ->> 'retirado_en', antes ->> 'hasta') is not null then
    raise exception 'Lo registrado en % no se edita', tg_table_name using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.valoracion_hilo_fijo() from public, anon, authenticated, service_role;
create trigger fija before update on public.valoracion_vueltas
  for each row execute function app.valoracion_hilo_fijo();
create trigger fija before update on public.valoracion_pedidos
  for each row execute function app.valoracion_hilo_fijo();
create trigger fija before update on public.valoracion_pelotas
  for each row execute function app.valoracion_hilo_fijo();

-- Todo del mismo paciente: la madre es su VPO/VPA, el nodo y los hijos son pendientes suyos.
create or replace function app.valoracion_hilo_coherente() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  ids uuid[] := case tg_table_name
    when 'valoracion_vueltas' then array[new.madre_id, (to_jsonb(new) ->> 'nodo_id')::uuid]
    when 'valoracion_pedidos' then array[new.madre_id, (to_jsonb(new) ->> 'padre_id')::uuid,
                                         (to_jsonb(new) ->> 'hijo_id')::uuid]
    else array[new.madre_id] end;
begin
  if not exists (select from public.pendientes m
                  where m.id = new.madre_id and m.servicio_id = new.servicio_id and m.estancia_id = new.estancia_id
                    and m.tipo::text = new.tipo::text) then
    raise exception 'La madre no es la valoración de ese paciente' using errcode = '23503';
  end if;
  if (select count(*) from public.pendientes x
       where x.id = any (ids) and x.servicio_id = new.servicio_id and x.estancia_id = new.estancia_id)
     <> (select count(distinct i) from unnest(ids) i) then
    raise exception 'Los pendientes del hilo son de otro paciente' using errcode = '23503';
  end if;
  return new;
end $$;
revoke all on function app.valoracion_hilo_coherente() from public, anon, authenticated, service_role;
create trigger coherente before insert on public.valoracion_vueltas
  for each row execute function app.valoracion_hilo_coherente();
create trigger coherente before insert on public.valoracion_pedidos
  for each row execute function app.valoracion_hilo_coherente();
create trigger coherente before insert on public.valoracion_pelotas
  for each row execute function app.valoracion_hilo_coherente();

alter table public.valoracion_vueltas enable row level security;
alter table public.valoracion_vueltas force row level security;
alter table public.valoracion_pedidos enable row level security;
alter table public.valoracion_pedidos force row level security;
alter table public.valoracion_pelotas enable row level security;
alter table public.valoracion_pelotas force row level security;
revoke all on public.valoracion_vueltas, public.valoracion_pedidos, public.valoracion_pelotas
  from anon, authenticated, service_role;
grant select on public.valoracion_vueltas, public.valoracion_pedidos, public.valoracion_pelotas to authenticated;
-- Lo ve el personal y el jefe de su servicio (como los pendientes); nadie escribe directo.
create policy valoracion_vueltas_leer on public.valoracion_vueltas for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));
create policy valoracion_pedidos_leer on public.valoracion_pedidos for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));
create policy valoracion_pelotas_leer on public.valoracion_pelotas for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));
call auditoria.activar('public.valoracion_vueltas', '{version}');
call auditoria.activar('public.valoracion_pedidos', '{version}');
