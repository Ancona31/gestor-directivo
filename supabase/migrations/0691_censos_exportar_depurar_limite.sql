-- 0691 · Censos anteriores: exportar, depurar con candados y límite de almacenamiento (m1; Ángel,
-- 8 dic; docs/especificacion/origen/historial-de-censos.md, «Exportar, depurar y límite»).
--
-- Ángel: «las copias del censo que se queden para siempre, agrega un boton de exportar uno por uno
-- o exportar todos, asi como boton de depurar el almacenamiento. seria bueno añadir un limite de
-- almacenamiento para los censos». En entrevista eligió: exportar un día (PDF) o un mes o un año
-- («ZIP por mes o año»); depurar «con candados»; el límite «avisar y seguir guardando».
--
-- 1. public.exportaciones_censos: cada exportación del historial (quién, cuándo, qué periodo y
--    cuántas copias). La escribe solo app.fn_registrar_exportacion_censos, con el servicio de la
--    sesión del jefe, DESPUÉS de que el servidor terminó de armar el PDF o el ZIP. Es lo que
--    después permite depurar: una copia está «exportada» si una exportación de su servicio cubre
--    su fecha y la copia ya existía cuando se armó (`cubre_hasta`: la hora de toma de la copia más
--    nueva que entró en el archivo; una copia tomada mientras se armaba el ZIP no cuenta). Sin datos
--    de pacientes. Inmutable.
-- 2. public.depuraciones_censos: registro PERMANENTE de cada depuración (quién, cuándo, qué
--    periodo, cuántas copias y cuánto ocupaban). Sin datos de pacientes. Inmutable.
-- 3. Límite del archivo de censos por servicio (banderas.historial_censos.limite_mb; de fábrica
--    500 MB; el jefe lo ajusta con app.fn_configurar_limite_censos). Solo avisa: la copia diaria
--    (app.tomar_censos_diarios, 0680) NO se toca y nunca deja de tomarse.
--    app.almacenamiento_censos() da el medidor (usado, límite, copias, desde cuándo) y
--    app.meses_de_censos() cada mes con sus copias, lo que ocupa y cuántas ya están exportadas.
-- 4. Depurar (app.fn_depurar_censos) — EXCEPCIÓN EXPLÍCITA, decidida por el jefe el 8 dic, a la
--    regla «sin delete desde la app» (CLAUDE.md) y a la inmutabilidad de public.censos_diarios
--    (0680). Es el ÚNICO camino por el que una copia del historial se borra:
--      · Toma el servicio de la sesión en su primera línea; nada del cliente elige servicio,
--        unidad ni copias: solo el periodo (un mes o un año completos).
--      · Solo el jefe TITULAR de ese servicio (app.jefe() con tipo 'jefe'; el suplente exporta y
--        consulta, pero no borra), con su PIN de la computadora (0597/0603: los mismos 5 fallos
--        por equipo → 10 min y 15 en 24 h → apagado; cada fallo queda en sus intentos) y la
--        palabra «DEPURAR» escrita.
--      · Solo si TODAS las copias del periodo están exportadas (ver 1) y el periodo terminó hace
--        más de 12 meses (los últimos 12 meses nunca se depuran).
--      · Deja su fila en public.depuraciones_censos en la misma transacción.
--    Sin grant de delete a nadie de la app. El disparador de inmutabilidad (app.censo_diario_fijo)
--    sigue rechazando todo update y todo delete, salvo el delete que ocurre DENTRO de esta
--    función: ella anota, para SU transacción, el servicio y el periodo en
--    privado.depuracion_en_curso (llave: txid_current(); como el contexto de tarea de 0680), borra
--    y quita la anotación antes de terminar. Nadie de la app escribe en privado, una transacción
--    ajena nunca tiene ese txid y no hay parámetro de sesión (set_config) que lo imite.
-- 5. Las copias siguen sin borrarse solas: para siempre, salvo esta depuración manual.
--
-- Parte 2 (aviso naranja; Ángel, 8 dic: «el aviso naranja quitalo»): app.resultado_de_pendiente
-- dice `de_valoracion: true` cuando el pendiente es un «otro» que nació de lo que pidió una
-- valoración (app.hilo_crear_pedidos: «Actualizar indicaciones: …» y el texto libre «Otro»). La
-- base ya marca ese origen al nacer (datos.para = 'vpo' | 'vpa' y su fila en
-- public.valoracion_pedidos); aquí solo se dice. La regla de qué se muestra sigue en un único
-- lugar: src/lib/dominio/censo/resultado.ts.

-- ── 0. La depuración en curso (contexto que solo app.fn_depurar_censos escribe) ──
create table privado.depuracion_en_curso (
  txid bigint primary key,
  servicio_id uuid not null,
  unidad_id uuid not null,
  desde date not null,
  hasta date not null,
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  check (desde <= hasta)
);
comment on table privado.depuracion_en_curso is
  'Periodo que app.fn_depurar_censos está borrando en SU transacción (0691). Siempre vacía fuera de ella.';
revoke all on privado.depuracion_en_curso from public, anon, authenticated, service_role;

-- La inmutabilidad de 0680, con su única excepción: el delete de la depuración en curso de ESTA
-- transacción, de ese servicio y dentro de ese periodo. Todo update sigue prohibido.
create or replace function app.censo_diario_fijo() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_txid bigint := txid_current_if_assigned();
begin
  if tg_op = 'DELETE' then
    if v_txid is not null and exists (
         select from privado.depuracion_en_curso d
          where d.txid = v_txid and d.servicio_id = old.servicio_id and d.unidad_id = old.unidad_id
            and old.fecha between d.desde and d.hasta) then
      return old;
    end if;
    raise exception 'Un censo del historial no se borra' using errcode = 'P0001';
  end if;
  raise exception 'Un censo del historial no se modifica' using errcode = 'P0001';
end $$;
revoke all on function app.censo_diario_fijo() from public, anon, authenticated, service_role;

-- ── 1. Exportaciones ──────────────────────────────────────────────────────────
create table public.exportaciones_censos (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  personal_id uuid not null,
  -- 'dia': el PDF de un día; 'mes': el ZIP de un mes.
  tipo text not null check (tipo in ('dia', 'mes')),
  desde date not null,
  hasta date not null,
  copias integer not null check (copias > 0),
  -- La hora de toma de la copia más nueva que entró en el archivo: cubre las que ya existían.
  cubre_hasta timestamptz not null,
  creado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (personal_id, servicio_id) references public.personal (id, servicio_id),
  check (desde <= hasta),
  check (tipo <> 'dia' or desde = hasta),
  check (cubre_hasta <= creado_en)
);
comment on table public.exportaciones_censos is
  'Cada exportación del historial de censos (0691): quién, cuándo, qué periodo. La escribe solo app.fn_registrar_exportacion_censos. Sin datos de pacientes; no cambia ni se borra.';
create index exportaciones_censos_servicio on public.exportaciones_censos (servicio_id, desde, hasta);

-- ── 2. Depuraciones ───────────────────────────────────────────────────────────
create table public.depuraciones_censos (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  personal_id uuid not null,
  -- El nombre de quien depuró, congelado (es personal, no paciente).
  persona_nombre text not null,
  tipo text not null check (tipo in ('mes', 'anio')),
  desde date not null,
  hasta date not null,
  copias integer not null check (copias > 0),
  bytes bigint not null check (bytes >= 0),
  creado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (personal_id, servicio_id) references public.personal (id, servicio_id),
  check (desde <= hasta)
);
comment on table public.depuraciones_censos is
  'Registro permanente de cada depuración del historial de censos (0691): quién, cuándo, qué periodo y cuántas copias. Sin datos de pacientes; no cambia ni se borra.';
create index depuraciones_censos_servicio on public.depuraciones_censos (servicio_id, creado_en desc);

create or replace function app.registro_censos_fijo() returns trigger
language plpgsql as $$
begin
  raise exception 'Este registro del historial de censos no cambia ni se borra' using errcode = 'P0001';
end $$;
revoke all on function app.registro_censos_fijo() from public, anon, authenticated, service_role;
create trigger fijo before update or delete on public.exportaciones_censos
  for each row execute function app.registro_censos_fijo();
create trigger fijo before update or delete on public.depuraciones_censos
  for each row execute function app.registro_censos_fijo();

alter table public.exportaciones_censos enable row level security;
alter table public.exportaciones_censos force row level security;
alter table public.depuraciones_censos enable row level security;
alter table public.depuraciones_censos force row level security;
revoke all on public.exportaciones_censos, public.depuraciones_censos from anon, authenticated, service_role;
grant select on public.exportaciones_censos, public.depuraciones_censos to authenticated;
create policy exportaciones_censos_leer on public.exportaciones_censos for select to authenticated
  using (servicio_id = (select app.servicio_id()) and unidad_id = (select app.unidad_id())
         and (select app.es_jefe()));
create policy depuraciones_censos_leer on public.depuraciones_censos for select to authenticated
  using (servicio_id = (select app.servicio_id()) and unidad_id = (select app.unidad_id())
         and (select app.es_jefe()));

-- ── 3. Límite y medidor ───────────────────────────────────────────────────────
-- Lo que ocupa una copia: su contenido tal como está guardado (comprimido) más la fila.
create or replace function app.bytes_de_censo(c public.censos_diarios) returns bigint
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select pg_column_size(c.contenido)::bigint + 160
$$;
revoke all on function app.bytes_de_censo(public.censos_diarios) from public, anon, authenticated, service_role;

-- El límite del servicio en MB (de fábrica 500; lo guardado fuera de rango vale lo de fábrica).
create or replace function app.limite_censos_mb(p_servicio uuid) returns integer
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((select case when jsonb_typeof(c.banderas #> '{historial_censos,limite_mb}') = 'number'
                                and (c.banderas #>> '{historial_censos,limite_mb}')::numeric between 50 and 50000
                               then (c.banderas #>> '{historial_censos,limite_mb}')::numeric::integer end
                     from public.configuracion_servicio c where c.servicio_id = p_servicio), 500)
$$;
revoke all on function app.limite_censos_mb(uuid) from public, anon, authenticated, service_role;

-- Solo el jefe (titular o suplente vigente) de su servicio; 50–50 000 MB. Devuelve el vigente.
create or replace function app.fn_configurar_limite_censos(p_mb integer) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null or not app.es_jefe() then
    raise exception 'Solo el jefe cambia el límite del archivo de censos' using errcode = '42501';
  end if;
  if p_mb is null or p_mb < 50 or p_mb > 50000 then
    raise exception 'El límite va de 50 a 50 000 MB' using errcode = '22023';
  end if;
  update public.configuracion_servicio
     set banderas = jsonb_set(case when jsonb_typeof(banderas -> 'historial_censos') = 'object' then banderas
                                   else banderas || '{"historial_censos": {}}'::jsonb end,
                              '{historial_censos,limite_mb}', to_jsonb(p_mb))
   where servicio_id = v_servicio and app.limite_censos_mb(v_servicio) is distinct from p_mb;
  return app.limite_censos_mb(v_servicio);
end $$;
revoke all on function app.fn_configurar_limite_censos(integer) from public, anon, service_role;
grant execute on function app.fn_configurar_limite_censos(integer) to authenticated;

-- El medidor: {usado_bytes, limite_mb, copias, desde, hasta} y, para el diálogo de depurar, el
-- corte (hoy − 12 meses: lo que termina antes se puede depurar), si quien pregunta es el titular y
-- si tiene PIN. null si quien pregunta no es jefe.
create or replace function app.almacenamiento_censos() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_jefe public.personal := app.jefe();
  v jsonb;
begin
  if v_servicio is null or v_jefe.id is null or v_jefe.servicio_id is distinct from v_servicio then
    return null;
  end if;
  select jsonb_build_object(
           'usado_bytes', coalesce(sum(app.bytes_de_censo(c)), 0),
           'copias', count(*),
           'desde', min(c.fecha),
           'hasta', max(c.fecha),
           'limite_mb', app.limite_censos_mb(v_servicio),
           'corte', (app.dia_de_guardia_de(v_servicio, now()) - interval '12 months')::date,
           'titular', v_jefe.tipo = 'jefe',
           'tiene_pin', exists (select from privado.pines_cuenta x
                                 where x.personal_id = v_jefe.id and x.hash is not null))
    into v
    from public.censos_diarios c
   where c.servicio_id = v_servicio;
  return v;
end $$;
revoke all on function app.almacenamiento_censos() from public, anon, service_role;
grant execute on function app.almacenamiento_censos() to authenticated;

-- Copias de un servicio en un periodo y cuántas están cubiertas por una exportación que ya las
-- incluía (se armó cuando la copia ya existía). Interna: la llaman las funciones de arriba con el servicio de la sesión.
create or replace function app.cobertura_censos(p_servicio uuid, p_desde date, p_hasta date)
returns table (copias integer, exportadas integer, bytes bigint, ultima_exportacion timestamptz)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select count(*)::integer,
         count(*) filter (where x.cubierta)::integer,
         coalesce(sum(app.bytes_de_censo(c)), 0)::bigint,
         max(x.ultima)
    from public.censos_diarios c
    cross join lateral (
      select bool_or(true) is true as cubierta, max(e.creado_en) as ultima
        from public.exportaciones_censos e
       where e.servicio_id = c.servicio_id and e.unidad_id = c.unidad_id
         and c.fecha between e.desde and e.hasta and c.tomado_en <= e.cubre_hasta) x
   where c.servicio_id = p_servicio and c.fecha between p_desde and p_hasta
$$;
revoke all on function app.cobertura_censos(uuid, date, date) from public, anon, authenticated, service_role;

-- Cada mes con copias: {anio, mes, copias, exportadas, bytes, ultima_exportacion}, del más nuevo al
-- más viejo. Solo el jefe de su servicio ('[]' para cualquier otro).
create or replace function app.meses_de_censos() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v jsonb;
begin
  if v_servicio is null or not app.es_jefe() then
    return '[]'::jsonb;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'anio', m.anio, 'mes', m.mes, 'copias', k.copias, 'exportadas', k.exportadas,
           'bytes', k.bytes, 'ultima_exportacion', k.ultima_exportacion)
           order by m.anio desc, m.mes desc), '[]'::jsonb)
    into v
    from (select distinct extract(year from c.fecha)::integer as anio, extract(month from c.fecha)::integer as mes
            from public.censos_diarios c where c.servicio_id = v_servicio) m
    cross join lateral app.cobertura_censos(v_servicio, make_date(m.anio, m.mes, 1),
                                            (make_date(m.anio, m.mes, 1) + interval '1 month - 1 day')::date) k;
  return v;
end $$;
revoke all on function app.meses_de_censos() from public, anon, service_role;
grant execute on function app.meses_de_censos() to authenticated;

-- ── 1b. Registrar una exportación ─────────────────────────────────────────────
-- Un día (desde = hasta) o un mes completo. Solo el jefe (titular o suplente vigente) de su
-- servicio. `p_tomado_hasta`: la hora de toma de la copia más nueva que entró en el archivo (el
-- servidor la conoce: leyó las copias); cuenta él mismo las copias del periodo tomadas hasta ahí.
-- Devuelve {id, copias}.
create or replace function app.fn_registrar_exportacion_censos(p_desde date, p_hasta date, p_tomado_hasta timestamptz)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  v_jefe public.personal := app.jefe();
  v_tipo text;
  v_copias integer;
  v_id uuid;
begin
  if v_servicio is null or v_jefe.id is null or v_jefe.servicio_id is distinct from v_servicio then
    raise exception 'Solo el jefe exporta los censos anteriores' using errcode = '42501';
  end if;
  if p_desde is null or p_hasta is null or p_tomado_hasta is null or p_tomado_hasta > now() then
    raise exception 'Falta el periodo' using errcode = '22023';
  end if;
  if p_desde = p_hasta then
    v_tipo := 'dia';
  elsif extract(day from p_desde) = 1
        and p_hasta = (date_trunc('month', p_desde) + interval '1 month - 1 day')::date then
    v_tipo := 'mes';
  else
    raise exception 'Se exporta un día o un mes completo' using errcode = '22023';
  end if;
  select count(*) into v_copias from public.censos_diarios c
   where c.servicio_id = v_servicio and c.fecha between p_desde and p_hasta and c.tomado_en <= p_tomado_hasta;
  if v_copias = 0 then
    raise exception 'No hay censos guardados en ese periodo' using errcode = 'P0002';
  end if;
  insert into public.exportaciones_censos (unidad_id, servicio_id, personal_id, tipo, desde, hasta, copias, cubre_hasta)
  values (v_unidad, v_servicio, v_jefe.id, v_tipo, p_desde, p_hasta, v_copias, p_tomado_hasta)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'copias', v_copias);
end $$;
revoke all on function app.fn_registrar_exportacion_censos(date, date, timestamptz) from public, anon, service_role;
grant execute on function app.fn_registrar_exportacion_censos(date, date, timestamptz) to authenticated;

-- ── 4. Depurar ────────────────────────────────────────────────────────────────
-- El periodo (un mes, o un año con p_mes nulo) y si se puede depurar, con su porqué. Interna.
create or replace function app.periodo_de_depuracion(p_servicio uuid, p_anio integer, p_mes integer)
returns table (tipo text, desde date, hasta date, corte date, copias integer, exportadas integer,
               bytes bigint, motivo text)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_hoy date := app.dia_de_guardia_de(p_servicio, now());
  k record;
begin
  if p_anio is null or p_anio < 2000 or p_anio > 2999 or (p_mes is not null and (p_mes < 1 or p_mes > 12)) then
    raise exception 'Elige un mes o un año' using errcode = '22023';
  end if;
  tipo := case when p_mes is null then 'anio' else 'mes' end;
  desde := make_date(p_anio, coalesce(p_mes, 1), 1);
  hasta := (desde + case when p_mes is null then interval '1 year' else interval '1 month' end
                  - interval '1 day')::date;
  -- Los últimos 12 meses nunca: el periodo entero debe haber terminado antes de hoy − 12 meses.
  corte := (v_hoy - interval '12 months')::date;
  select * into k from app.cobertura_censos(p_servicio, desde, hasta);
  copias := k.copias;
  exportadas := k.exportadas;
  bytes := k.bytes;
  motivo := case when hasta >= corte then 'reciente'
                 when copias = 0 then 'vacio'
                 when exportadas < copias then 'sin_exportar' end;
  return next;
end $$;
revoke all on function app.periodo_de_depuracion(uuid, integer, integer) from public, anon, authenticated, service_role;

-- Para el diálogo: qué se borraría y, si no se puede, por qué. Solo el jefe de su servicio.
create or replace function app.depuracion_censos_posible(p_anio integer, p_mes integer) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_jefe public.personal := app.jefe();
  r record;
begin
  if v_servicio is null or v_jefe.id is null or v_jefe.servicio_id is distinct from v_servicio then
    raise exception 'Solo el jefe depura los censos anteriores' using errcode = '42501';
  end if;
  select * into r from app.periodo_de_depuracion(v_servicio, p_anio, p_mes);
  return jsonb_build_object('tipo', r.tipo, 'desde', r.desde, 'hasta', r.hasta, 'corte', r.corte,
                            'copias', r.copias, 'exportadas', r.exportadas, 'bytes', r.bytes,
                            'motivo', coalesce(r.motivo, case when v_jefe.tipo <> 'jefe' then 'suplente' end),
                            'tiene_pin', exists (select from privado.pines_cuenta x
                                                  where x.personal_id = v_jefe.id and x.hash is not null));
end $$;
revoke all on function app.depuracion_censos_posible(integer, integer) from public, anon, service_role;
grant execute on function app.depuracion_censos_posible(integer, integer) to authenticated;

-- Comprobar el PIN de la cuenta para una acción (no para entrar): las mismas reglas que
-- app.pin_cuenta_verificar (0603) — 5 fallos en un equipo → 10 min; 15 en 24 h → apagado; cada
-- fallo queda en sus intentos y en los eventos de acceso — pero SIEMPRE compara el PIN (aunque la
-- sesión ya esté confirmada) y no toca el segundo factor de la sesión. Interna.
create or replace function app.pin_cuenta_comprobar(p public.personal, p_equipo bytea, p_descripcion text, p_pin text)
returns table (resultado text, restantes integer, bloqueado_hasta timestamptz)
language plpgsql security definer
set search_path = pg_catalog, extensions, public, pg_temp as $$
declare
  k privado.pines_cuenta;
  e privado.pin_cuenta_equipos;
  v_desc text := nullif(left(btrim(coalesce(p_descripcion, '')), 80), '');
begin
  if p.id is null or p_equipo is null or length(p_equipo) <> 32 then
    raise exception 'Sin cuenta' using errcode = '42501';
  end if;
  select * into k from privado.pines_cuenta x where x.personal_id = p.id for update;
  if k.personal_id is null or k.hash is null then
    return query select 'sin_pin'::text, null::integer, null::timestamptz;
    return;
  end if;
  if app.pin_cuenta_fallos_vigentes(p.id) >= 15 then
    return query select 'bloqueo_total'::text, 0, null::timestamptz;
    return;
  end if;
  insert into privado.pin_cuenta_equipos (personal_id, unidad_id, servicio_id, equipo, descripcion)
  values (p.id, p.unidad_id, p.servicio_id, p_equipo, v_desc)
  on conflict do nothing;
  select * into e from privado.pin_cuenta_equipos x
   where x.personal_id = p.id and x.equipo = p_equipo for update;
  if e.bloqueado_hasta is not null and e.bloqueado_hasta > now() then
    return query select 'bloqueado'::text, 0, e.bloqueado_hasta;
    return;
  end if;
  if coalesce(p_pin, '') ~ '^[0-9]{4}$' and crypt(p_pin, k.hash) = k.hash then
    update privado.pin_cuenta_equipos x set fallos = 0, bloqueado_hasta = null
     where x.personal_id = p.id and x.equipo = p_equipo;
    return query select 'ok'::text, null::integer, null::timestamptz;
    return;
  end if;
  insert into privado.pin_cuenta_fallos (personal_id, unidad_id, servicio_id, equipo, descripcion)
  values (p.id, p.unidad_id, p.servicio_id, p_equipo, coalesce(v_desc, e.descripcion));
  perform app.registrar_evento_acceso(p.servicio_id, 'pin_cuenta_fallido', p.id, null, v_desc, p.auth_user_id);
  if e.fallos + 1 >= 5 then
    update privado.pin_cuenta_equipos x
       set fallos = 0, bloqueado_hasta = now() + interval '10 minutes'
     where x.personal_id = p.id and x.equipo = p_equipo
    returning x.bloqueado_hasta into e.bloqueado_hasta;
    perform app.registrar_evento_acceso(p.servicio_id, 'pin_cuenta_bloqueado', p.id, null, v_desc, p.auth_user_id);
    return query select 'bloqueado'::text, 0, e.bloqueado_hasta;
    return;
  end if;
  update privado.pin_cuenta_equipos x set fallos = x.fallos + 1
   where x.personal_id = p.id and x.equipo = p_equipo;
  if app.pin_cuenta_fallos_vigentes(p.id) >= 15 then
    perform app.registrar_evento_acceso(p.servicio_id, 'pin_cuenta_bloqueado', p.id, null,
                                        'Tope de la cuenta', p.auth_user_id);
    return query select 'bloqueo_total'::text, 0, null::timestamptz;
    return;
  end if;
  return query select 'incorrecto'::text, 4 - e.fallos, null::timestamptz;
end $$;
revoke all on function app.pin_cuenta_comprobar(public.personal, bytea, text, text) from public, anon, authenticated, service_role;

-- La depuración. Devuelve {ok, motivo?, copias?, bytes?, restantes?, bloqueado_hasta?}: los
-- rechazos del PIN se DEVUELVEN (no se lanzan) para que el fallo quede contado.
create or replace function app.fn_depurar_censos(
  p_anio integer, p_mes integer, p_pin text, p_palabra text, p_equipo bytea, p_descripcion text
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  v_jefe public.personal := app.jefe();
  r record;
  q record;
  v_n integer;
begin
  -- Solo el jefe TITULAR de ESE servicio (el suplente vigente consulta y exporta, no borra).
  if v_servicio is null or v_jefe.id is null or v_jefe.servicio_id is distinct from v_servicio
     or v_jefe.unidad_id is distinct from v_unidad then
    raise exception 'Solo el jefe depura los censos anteriores' using errcode = '42501';
  end if;
  if v_jefe.tipo <> 'jefe' then
    return jsonb_build_object('ok', false, 'motivo', 'suplente');
  end if;
  if upper(btrim(coalesce(p_palabra, ''))) <> 'DEPURAR' then
    return jsonb_build_object('ok', false, 'motivo', 'palabra');
  end if;
  select * into r from app.periodo_de_depuracion(v_servicio, p_anio, p_mes);
  if r.motivo is not null then
    return jsonb_build_object('ok', false, 'motivo', r.motivo, 'copias', r.copias,
                              'exportadas', r.exportadas, 'corte', r.corte);
  end if;
  -- El PIN, al final: un periodo que no se puede depurar no gasta intentos.
  select * into q from app.pin_cuenta_comprobar(v_jefe, p_equipo, p_descripcion, p_pin);
  if q.resultado <> 'ok' then
    return jsonb_build_object('ok', false, 'motivo', 'pin_' || q.resultado,
                              'restantes', q.restantes, 'bloqueado_hasta', q.bloqueado_hasta);
  end if;

  -- Lo exportado se lee con candado: nadie cambia el periodo entre la comprobación y el borrado.
  perform 1 from public.censos_diarios c
   where c.servicio_id = v_servicio and c.fecha between r.desde and r.hasta for update;
  select * into r from app.periodo_de_depuracion(v_servicio, p_anio, p_mes);
  if r.motivo is not null then
    return jsonb_build_object('ok', false, 'motivo', r.motivo);
  end if;

  insert into privado.depuracion_en_curso (txid, servicio_id, unidad_id, desde, hasta)
  values (txid_current(), v_servicio, v_unidad, r.desde, r.hasta);
  delete from public.censos_diarios c
   where c.servicio_id = v_servicio and c.unidad_id = v_unidad and c.fecha between r.desde and r.hasta;
  get diagnostics v_n = row_count;
  delete from privado.depuracion_en_curso where txid = txid_current();
  if v_n <> r.copias then
    raise exception 'La depuración no borró lo esperado (% de %)', v_n, r.copias using errcode = 'P0001';
  end if;
  insert into public.depuraciones_censos (unidad_id, servicio_id, personal_id, persona_nombre, tipo,
                                          desde, hasta, copias, bytes)
  values (v_unidad, v_servicio, v_jefe.id, v_jefe.nombre_completo, r.tipo, r.desde, r.hasta, v_n, r.bytes);
  return jsonb_build_object('ok', true, 'copias', v_n, 'bytes', r.bytes, 'desde', r.desde, 'hasta', r.hasta);
end $$;
revoke all on function app.fn_depurar_censos(integer, integer, text, text, bytea, text) from public, anon, service_role;
grant execute on function app.fn_depurar_censos(integer, integer, text, text, bytea, text) to authenticated;
comment on function app.fn_depurar_censos(integer, integer, text, text, bytea, text) is
  'm1 (0691): única excepción a «sin delete desde la app», decidida por el jefe (8 dic). Borra las copias de un mes o un año del historial de censos del servicio de la sesión: solo el jefe titular, con su PIN y «DEPURAR», solo lo ya exportado y nunca los últimos 12 meses. Deja registro permanente en public.depuraciones_censos.';

-- ── Parte 2: el «otro» que pidió una valoración ───────────────────────────────
do $$
declare
  def text := pg_get_functiondef('app.resultado_de_pendiente(public.pendientes)'::regprocedure);
  viejo text := $v$    'serie', case when jsonb_typeof(p.datos -> 'serie') = 'object' then true end,$v$;
  nuevo text := $v$    'serie', case when jsonb_typeof(p.datos -> 'serie') = 'object' then true end,
    -- Un «otro» que nació de lo que pidió una valoración (0691; app.hilo_crear_pedidos: «Actualizar
    -- indicaciones: …» o el texto libre «Otro»): cerrado sin nada dice solo «Hecho».
    'de_valoracion', case when p.tipo = 'otro' and jsonb_typeof(p.datos -> 'para') = 'string'
                               and exists (select from public.valoracion_pedidos vp
                                            where vp.hijo_id = p.id and vp.servicio_id = p.servicio_id)
                          then true end,$v$;
begin
  if position(viejo in def) = 0 or position(viejo in substr(def, position(viejo in def) + 1)) > 0 then
    raise exception '0691: app.resultado_de_pendiente cambió; revisa el parche';
  end if;
  execute replace(def, viejo, nuevo);
end $$;
