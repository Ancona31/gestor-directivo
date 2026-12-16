-- 0992 · Quirófano, etapa 4 (E4C): acta y anexo de la colegiada (especificación §5.1 y §6.5;
-- origen §7 y §11: «se debe de grabar como el censo, así que se graba directamente el archivo…
-- opcional se puede subir una foto del acta firmada»; maqueta quirofano-colegiada.html, `vActa`).
--
-- 1. public.colegiada_actas: el acta (una por ciclo) y sus anexos, con el contenido CONGELADO tal
--    como se generó (como public.censos_diarios). El acta nace sola al cerrar la colegiada
--    (disparador en colegiada_ciclos.cerrada_en: quien cierre, la función de Q4A o la de E4B,
--    deja el acta). El anexo lo genera el moderador con los cambios posteriores al cierre que aún
--    no estaban en un anexo. Lo único que cambia después es la foto opcional del acta firmada.
-- 2. LA costura con E4B (tablero colegiado, compromisos, asistencias, solicitudes de cambio), interna
--    y con firma fija:
--      app.colegiada_acta_datos(p_ciclo uuid) → jsonb
--        {tablero, asistentes, revision, compromisos, suspendidas}. Hoy lee lo que existe: el
--        tablero autorizado de la semana del ciclo (programaciones_quirofano, salas, turnos,
--        servicios del hospital; cada cirugía de Argus o de otro servicio con hora, paciente, NSS,
--        edad, diagnóstico, operación, cirujano, servicio y sangre) y deja vacías las listas de la
--        junta. El integrador la recrea (misma firma y misma forma) leyendo las tablas de E4B.
--    Y los cambios posteriores al cierre para el anexo (también ampliable por E4B: quién solicitó y
--    quién decidió):
--      app.colegiada_cambios_posteriores(p_unidad, p_ciclo, p_desde, p_hasta) → jsonb
-- 3. Funciones de la sesión (security definer; la unidad sale de la sesión):
--      app.actas_colegiada() → jsonb                    quien ve la colegiada
--      app.acta_colegiada(p_acta uuid) → jsonb          quien ve la colegiada; anota la lectura
--      app.fn_generar_anexo(p_ciclo uuid, p_clave uuid default null) → jsonb    moderador
--      app.fn_reservar_foto_acta(p_acta uuid, p_mime text, p_bytes bigint) → jsonb   moderador
--      app.fn_poner_foto_acta(p_acta uuid, p_archivo uuid) → jsonb              moderador
--      app.fn_quitar_foto_acta(p_acta uuid) → void                              moderador
--      app.foto_acta(p_acta uuid) → jsonb {bucket, ruta, mime}                   quien ve la colegiada
--
-- Varias unidades: unidad y anfitrión obligatorios, ciclo con llave compuesta (id, unidad_id);
-- RLS activa y forzada (lectura directa solo del moderador de su unidad); nada se borra; números
-- únicos por unidad.

-- ── 1. La tabla ────────────────────────────────────────────────────────────────────────────────
create table public.colegiada_actas (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null,
  ciclo_id uuid not null,
  tipo text not null check (tipo in ('acta', 'anexo')),
  -- «50/2026» (semana ISO de la junta y su año); el anexo, «50/2026-A1».
  numero text not null check (numero ~ '^[0-9]{1,2}/[0-9]{4}(-[0-9]+)?(-A[0-9]+)?$'),
  contenido jsonb not null check (jsonb_typeof(contenido) = 'object'),
  -- Hasta dónde llega (el anexo siguiente empieza aquí).
  corte_en timestamptz not null,
  generada_por uuid references public.personal (id),
  generada_en timestamptz not null default now(),
  clave_idempotencia uuid,
  foto_archivo_id uuid references public.archivos (id),
  foto_subida_por uuid references public.personal (id),
  foto_subida_en timestamptz,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (ciclo_id, unidad_id) references public.colegiada_ciclos (id, unidad_id),
  unique (id, unidad_id),
  unique (unidad_id, tipo, numero),
  check ((foto_archivo_id is null) = (foto_subida_en is null))
);
comment on table public.colegiada_actas is
  'Acta de la colegiada y sus anexos (Quirófano, 0992): contenido congelado tal como se generó, como el censo de cada día. Solo cambia la foto opcional del acta firmada. Nunca se borra.';
create unique index colegiada_actas_una_por_ciclo on public.colegiada_actas (unidad_id, ciclo_id) where tipo = 'acta';
create unique index colegiada_actas_clave on public.colegiada_actas (unidad_id, clave_idempotencia)
  where clave_idempotencia is not null;
create index colegiada_actas_ciclo on public.colegiada_actas (ciclo_id, generada_en);

-- Lo congelado no cambia; nada se borra.
create or replace function app.colegiada_acta_fija() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'El acta no se borra' using errcode = 'P0001';
  end if;
  if (new.id, new.unidad_id, new.servicio_id, new.ciclo_id, new.tipo, new.numero, new.contenido, new.corte_en,
      new.generada_por, new.generada_en, new.clave_idempotencia, new.creado_en)
     is distinct from
     (old.id, old.unidad_id, old.servicio_id, old.ciclo_id, old.tipo, old.numero, old.contenido, old.corte_en,
      old.generada_por, old.generada_en, old.clave_idempotencia, old.creado_en) then
    raise exception 'El acta queda tal como se generó' using errcode = 'P0001';
  end if;
  if new.tipo <> 'acta' and new.foto_archivo_id is not null then
    raise exception 'La foto es del acta' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.colegiada_acta_fija() from public, anon, authenticated, service_role;
create trigger fija before update or delete on public.colegiada_actas
  for each row execute function app.colegiada_acta_fija();
create trigger tocar before update on public.colegiada_actas
  for each row execute function app.tocar_fila();
alter table public.colegiada_actas enable row level security;
alter table public.colegiada_actas force row level security;
revoke all on public.colegiada_actas from public, anon, authenticated, service_role;
grant select on public.colegiada_actas to authenticated;
-- Lectura directa solo del moderador de la unidad; los demás, por app.actas_colegiada.
create policy colegiada_actas_leer on public.colegiada_actas for select to authenticated
  using (unidad_id = (select app.unidad_quirofano()) and coalesce((select app.es_moderador()), false));
-- El contenido trae pacientes: a la bitácora va solo que se generó.
call auditoria.activar('public.colegiada_actas', '{contenido}');

-- ── 2. Lecturas del contenido (costuras) ───────────────────────────────────────────────────────
-- Una cirugía del tablero, sea de Argus o de otro servicio del hospital. Interna.
create or replace function app.colegiada_cirugia_json(p public.programaciones_quirofano) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_zona text := app.zona_horaria_unidad(p.unidad_id);
  h public.servicios_hospital;
  o public.cirugias_otros_servicios;
  v jsonb;
begin
  select * into h from public.servicios_hospital x where x.id = p.servicio_hospital_id and x.unidad_id = p.unidad_id;
  if p.cirugia_id is not null then
    v := app.quirofano_cirugia_vista(p, null);
    v := jsonb_build_object(
      'paciente', v ->> 'paciente', 'nss', v ->> 'nss', 'agregado', v ->> 'agregado',
      'edad', (v ->> 'edad')::integer, 'diagnostico', v ->> 'diagnostico',
      'diagnostico_cie10', nullif(v ->> 'diagnostico_cie10', ''),
      'procedimiento', v ->> 'procedimiento', 'procedimiento_cie9', nullif(v ->> 'procedimiento_cie9', ''),
      'cirujano', v ->> 'cirujano', 'sangre', v -> 'sangre',
      'hospitalizado', case when v ->> 'origen' = 'piso' then jsonb_build_object('cama', v ->> 'cama') end);
  else
    select * into o from public.cirugias_otros_servicios x where x.id = p.cirugia_otro_id and x.unidad_id = p.unidad_id;
    v := jsonb_build_object(
      'paciente', o.paciente_nombre, 'nss', o.nss, 'agregado', o.agregado, 'edad', o.edad,
      'diagnostico', coalesce(nullif(btrim(o.diagnostico_texto), ''),
                              (select d.descripcion from public.cat_diagnosticos d where d.cie10 = o.diagnostico_cie10), ''),
      'diagnostico_cie10', o.diagnostico_cie10,
      'procedimiento', coalesce(nullif(btrim(o.procedimiento_texto), ''),
                                (select x.descripcion from public.cat_cie9 x where x.codigo = o.procedimiento_cie9), ''),
      'procedimiento_cie9', o.procedimiento_cie9, 'cirujano', coalesce(o.cirujano_nombre, ''),
      'sangre', case when o.sangre_paquetes is not null
                     then jsonb_build_object('paquetes', o.sangre_paquetes, 'tipo', o.sangre_tipo) end,
      'hospitalizado', null);
  end if;
  return v || jsonb_build_object(
    'id', p.id, 'sala_id', p.sala_id, 'fecha', p.fecha, 'turno', p.turno,
    'inicio', p.inicio, 'fin', p.fin, 'duracion_min', p.duracion_min,
    'hora_inicio', to_char(p.inicio at time zone v_zona, 'HH24:MI'),
    'hora_fin', to_char(p.fin at time zone v_zona, 'HH24:MI'),
    'estado', p.estado, 'cancelada', p.liberada_en is not null,
    'servicio', jsonb_build_object('id', h.id, 'abreviatura', h.abreviatura, 'nombre', h.nombre, 'color', h.color));
end $$;
revoke all on function app.colegiada_cirugia_json(public.programaciones_quirofano) from public, anon, authenticated, service_role;

-- El tablero de la unidad en esos días (inclusivo). p_liberadas_desde: también las que se
-- liberaron (canceladas, suspendidas…) después de ese instante, marcadas «cancelada». Interna.
create or replace function app.colegiada_tablero_semana(p_unidad uuid, p_desde date, p_hasta date,
                                                       p_liberadas_desde timestamptz default null)
returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'desde', p_desde, 'hasta', p_hasta, 'zona', app.zona_horaria_unidad(p_unidad),
    'turnos', app.turnos_del_dia(p_unidad),
    'salas', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'nombre', s.nombre, 'orden', s.orden,
                                                           'turnos', to_jsonb(s.turnos))
                                        order by s.orden, s.nombre, s.id), '[]')
                from public.salas s
               where s.unidad_id = p_unidad
                 and (s.quitada_en is null
                      or exists (select from public.programaciones_quirofano p
                                  where p.unidad_id = p_unidad and p.sala_id = s.id
                                    and p.fecha between p_desde and p_hasta and p.liberada_en is null))),
    'cirugias', (select coalesce(jsonb_agg(app.colegiada_cirugia_json(p)
                                           order by p.fecha, s.orden, s.nombre, p.inicio, p.id), '[]')
                   from public.programaciones_quirofano p
                   join public.salas s on s.id = p.sala_id and s.unidad_id = p.unidad_id
                  where p.unidad_id = p_unidad and p.fecha between p_desde and p_hasta
                    and (p.liberada_en is null
                         or (p_liberadas_desde is not null and p.liberada_en > p_liberadas_desde))))
$$;
revoke all on function app.colegiada_tablero_semana(uuid, date, date, timestamptz) from public, anon, authenticated, service_role;

-- COSTURA con E4B: lo que va en el acta de un ciclo. La unidad sale del ciclo (quien llama ya
-- comprobó que el ciclo es de SU unidad). Forma (el integrador la conserva al recrearla):
--   {tablero: <app.colegiada_tablero_semana>,
--    asistentes: [{nombre, cargo, servicio}],
--    revision: [{texto, responsable, para_fecha, cirugia, resultado: cumplido|no_cumplido|pendiente}],
--    compromisos: [{responsable, servicio, texto, para_fecha, cirugia}],
--    suspendidas: [{paciente, operacion, servicio, fecha, causa, que_paso, a_mano}]}
-- Hoy las cuatro listas van vacías (sus tablas son de E4B). Interna.
create or replace function app.colegiada_acta_datos(p_ciclo uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'tablero', app.colegiada_tablero_semana(c.unidad_id, lower(c.rango), upper(c.rango) - 1, null),
    'asistentes', '[]'::jsonb, 'revision', '[]'::jsonb, 'compromisos', '[]'::jsonb,
    'suspendidas', '[]'::jsonb)
    from public.colegiada_ciclos c
   where c.id = p_ciclo
$$;
revoke all on function app.colegiada_acta_datos(uuid) from public, anon, authenticated, service_role;

-- Los cambios de la programación de los días del ciclo hechos entre p_desde y p_hasta (sin la
-- autorización del cierre), del más viejo al más nuevo:
--   [{programacion_id, tipo, en, por, motivo, antes, despues, paciente, servicio}]
-- `antes`/`despues`: {sala, fecha, hora_inicio, hora_fin} en la hora de la unidad. Interna.
create or replace function app.colegiada_cambios_posteriores(p_unidad uuid, p_ciclo uuid,
                                                            p_desde timestamptz, p_hasta timestamptz)
returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with c as (select * from public.colegiada_ciclos x where x.id = p_ciclo and x.unidad_id = p_unidad),
  lugar as (
    select k.id, k.programacion_id, k.tipo, k.en, k.motivo, k.orden,
           (select x.nombre_completo from public.personal x where x.id = k.por) as por,
           case when k.antes is not null then jsonb_build_object(
             'sala', (select s.nombre from public.salas s where s.id = (k.antes ->> 'sala_id')::uuid and s.unidad_id = p_unidad),
             'fecha', k.antes ->> 'fecha',
             'hora_inicio', to_char((k.antes ->> 'inicio')::timestamptz at time zone app.zona_horaria_unidad(p_unidad), 'HH24:MI'),
             'hora_fin', to_char((k.antes ->> 'fin')::timestamptz at time zone app.zona_horaria_unidad(p_unidad), 'HH24:MI')) end as antes,
           case when k.despues is not null and k.tipo not in ('desprogramada', 'suspendida', 'cancelada') then jsonb_build_object(
             'sala', (select s.nombre from public.salas s where s.id = (k.despues ->> 'sala_id')::uuid and s.unidad_id = p_unidad),
             'fecha', k.despues ->> 'fecha',
             'hora_inicio', to_char((k.despues ->> 'inicio')::timestamptz at time zone app.zona_horaria_unidad(p_unidad), 'HH24:MI'),
             'hora_fin', to_char((k.despues ->> 'fin')::timestamptz at time zone app.zona_horaria_unidad(p_unidad), 'HH24:MI')) end as despues
      from public.programacion_cambios k
      join public.programaciones_quirofano p on p.id = k.programacion_id and p.servicio_id = k.servicio_id
     cross join c
     where k.unidad_id = p_unidad and p.unidad_id = p_unidad
       and k.tipo not in ('autorizada')
       and k.en > p_desde and (p_hasta is null or k.en <= p_hasta)
       and (p.fecha >= lower(c.rango) and p.fecha < upper(c.rango)
            or coalesce((k.antes ->> 'fecha')::date >= lower(c.rango) and (k.antes ->> 'fecha')::date < upper(c.rango), false))
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'programacion_id', l.programacion_id, 'tipo', l.tipo, 'en', l.en, 'por', l.por, 'motivo', l.motivo,
           'antes', l.antes, 'despues', l.despues,
           'paciente', app.colegiada_cirugia_json(p) ->> 'paciente',
           'servicio', (select h.abreviatura from public.servicios_hospital h
                         where h.id = p.servicio_hospital_id and h.unidad_id = p_unidad))
           order by l.en, l.orden), '[]')
    from lugar l join public.programaciones_quirofano p on p.id = l.programacion_id and p.unidad_id = p_unidad
$$;
revoke all on function app.colegiada_cambios_posteriores(uuid, uuid, timestamptz, timestamptz)
  from public, anon, authenticated, service_role;

-- Número de un acta nueva de esa junta: «50/2026» (semana ISO y su año), con «-2» si ya hay
-- otra en la misma semana (dos juntas). Interna.
create or replace function app.colegiada_numero_acta(p_unidad uuid, p_junta_en timestamptz) returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_base text := ltrim(to_char(p_junta_en at time zone app.zona_horaria_unidad(p_unidad), 'IW'), '0')
                 || '/' || to_char(p_junta_en at time zone app.zona_horaria_unidad(p_unidad), 'IYYY');
  v text := v_base;
  n integer := 1;
begin
  while exists (select from public.colegiada_actas a where a.unidad_id = p_unidad and a.tipo = 'acta' and a.numero = v) loop
    n := n + 1;
    v := v_base || '-' || n;
  end loop;
  return v;
end $$;
revoke all on function app.colegiada_numero_acta(uuid, timestamptz) from public, anon, authenticated, service_role;

-- Encabezado común del acta y del anexo. Interna.
create or replace function app.colegiada_encabezado_acta(c public.colegiada_ciclos) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'unidad', (select u.nombre from public.unidades u where u.id = c.unidad_id),
    'zona', app.zona_horaria_unidad(c.unidad_id),
    'ciclo_id', c.id, 'semana', c.semana, 'desde', lower(c.rango), 'hasta', upper(c.rango) - 1,
    'junta_en', c.junta_en, 'cerrada_en', c.cerrada_en,
    'moderador', jsonb_build_object(
      'nombre', (select x.nombre_completo from public.personal x where x.id = c.cerrada_por),
      'cargo', (select f.cargo from public.colegiada_personas f
                 where f.unidad_id = c.unidad_id and f.personal_id = c.cerrada_por and f.baja_en is null),
      'servicio', (select h.nombre from public.colegiada_personas f
                     join public.servicios_hospital h on h.id = f.servicio_hospital_id and h.unidad_id = f.unidad_id
                    where f.unidad_id = c.unidad_id and f.personal_id = c.cerrada_por and f.baja_en is null)))
$$;
revoke all on function app.colegiada_encabezado_acta(public.colegiada_ciclos) from public, anon, authenticated, service_role;

-- ── 3. El acta nace sola al cerrar ─────────────────────────────────────────────────────────────
-- Corre en la misma transacción del cierre, después de autorizar lo propuesto: el tablero queda
-- como quedó al cerrar. Sin acta no hay cierre: si algo fallara, el cierre entero se deshace.
-- Un ciclo cerrado antes de esta migración recibe su acta al pedir su primer anexo.
create or replace function app.colegiada_acta_al_cerrar() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app.colegiada_generar_acta(new);
  return null;
end $$;
revoke all on function app.colegiada_acta_al_cerrar() from public, anon, authenticated, service_role;

create or replace function app.colegiada_generar_acta(c public.colegiada_ciclos) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_id uuid;
  v_datos jsonb;
begin
  select a.id into v_id from public.colegiada_actas a
   where a.unidad_id = c.unidad_id and a.ciclo_id = c.id and a.tipo = 'acta';
  if v_id is not null or c.cerrada_en is null then
    return v_id;
  end if;
  v_datos := app.colegiada_acta_datos(c.id);
  insert into public.colegiada_actas (unidad_id, servicio_id, ciclo_id, tipo, numero, contenido, corte_en,
                                      generada_por, generada_en)
  values (c.unidad_id, c.servicio_id, c.id, 'acta', app.colegiada_numero_acta(c.unidad_id, c.junta_en),
          app.colegiada_encabezado_acta(c)
            || jsonb_build_object('tablero', v_datos -> 'tablero', 'junta', v_datos - 'tablero'),
          c.cerrada_en, c.cerrada_por, c.cerrada_en)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function app.colegiada_generar_acta(public.colegiada_ciclos) from public, anon, authenticated, service_role;

create trigger acta_al_cerrar after update of cerrada_en on public.colegiada_ciclos
  for each row when (old.cerrada_en is null and new.cerrada_en is not null)
  execute function app.colegiada_acta_al_cerrar();

-- Lo que vio (o imprimió) alguien de la colegiada: a la bitácora de lecturas del anfitrión.
create or replace function app.colegiada_anotar_lectura(p_unidad uuid, p_objeto text, p_id uuid, p_accion text)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  ctx auditoria.contexto_peticion := auditoria.contexto();
begin
  insert into auditoria.lecturas (unidad_id, servicio_id, objeto_tipo, objeto_id, accion, sesion_id,
                                  personal_declarado_id, ambito, navegador, ip, contexto_origen)
  values (p_unidad, app.anfitrion_de(p_unidad), p_objeto, p_id, p_accion::auditoria.accion_lectura,
          ctx.sesion_id, coalesce(ctx.personal_declarado_id, (select c.personal_id from app.contexto_acceso() c)),
          coalesce(ctx.ambito, 'colegiada'), ctx.navegador, ctx.ip, ctx.contexto_origen);
end $$;
revoke all on function app.colegiada_anotar_lectura(uuid, text, uuid, text) from public, anon, authenticated, service_role;

-- La unidad de quien ve la colegiada, o 42501. Interna.
create or replace function app.colegiada_unidad_que_ve() returns uuid
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v uuid := app.unidad_quirofano();
begin
  if v is null or not coalesce(app.ve_colegiada(), false) then
    raise exception 'Sin acceso a la colegiada' using errcode = '42501';
  end if;
  return v;
end $$;
revoke all on function app.colegiada_unidad_que_ve() from public, anon, authenticated, service_role;

-- ── 4. Funciones de la sesión ──────────────────────────────────────────────────────────────────
-- Las actas de los ciclos cerrados de la unidad (los 12 más recientes), con sus anexos, la foto y
-- cuántos cambios posteriores aún no van en un anexo:
--   {moderador, actas: [{id, ciclo_id, numero, semana, desde, hasta, junta_en, generada_en,
--    generada_por, foto: {subida_en, por}|null, anexos: [{id, numero, generada_en, cambios}],
--    cambios_sin_anexo}]}
create or replace function app.actas_colegiada() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.colegiada_unidad_que_ve();
begin
  return jsonb_build_object(
    'moderador', coalesce(app.es_moderador(), false),
    'actas', (select coalesce(jsonb_agg(x.j order by x.junta_en desc), '[]') from (
      select c.junta_en, jsonb_build_object(
        'id', a.id, 'ciclo_id', c.id, 'numero', a.numero, 'semana', c.semana, 'desde', lower(c.rango),
        'hasta', upper(c.rango) - 1, 'junta_en', c.junta_en, 'cerrada_en', c.cerrada_en,
        'generada_en', a.generada_en,
        'generada_por', (select p.nombre_completo from public.personal p where p.id = a.generada_por),
        'foto', case when a.foto_archivo_id is not null then jsonb_build_object(
                  'subida_en', a.foto_subida_en,
                  'por', (select p.nombre_completo from public.personal p where p.id = a.foto_subida_por)) end,
        'anexos', (select coalesce(jsonb_agg(jsonb_build_object(
                      'id', n.id, 'numero', n.numero, 'generada_en', n.generada_en,
                      'cambios', jsonb_array_length(n.contenido -> 'cambios')) order by n.generada_en), '[]')
                     from public.colegiada_actas n
                    where n.unidad_id = v_unidad and n.ciclo_id = c.id and n.tipo = 'anexo'),
        'cambios_sin_anexo', jsonb_array_length(app.colegiada_cambios_posteriores(v_unidad, c.id,
                               (select max(n.corte_en) from public.colegiada_actas n
                                 where n.unidad_id = v_unidad and n.ciclo_id = c.id), null))) as j
        from public.colegiada_actas a
        join public.colegiada_ciclos c on c.id = a.ciclo_id and c.unidad_id = a.unidad_id
       where a.unidad_id = v_unidad and a.tipo = 'acta'
       order by c.junta_en desc
       limit 12) x));
end $$;
revoke all on function app.actas_colegiada() from public, anon, authenticated, service_role;
grant execute on function app.actas_colegiada() to authenticated;

-- Un acta o un anexo, tal como se generó: {id, tipo, numero, generada_en, contenido}. p_accion:
-- 'ver' o 'exportar' (al imprimir). Queda en la bitácora de lecturas.
create or replace function app.acta_colegiada(p_acta uuid, p_accion text default 'ver') returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.colegiada_unidad_que_ve();
  a public.colegiada_actas;
begin
  if coalesce(p_accion, '') not in ('ver', 'exportar', 'reimprimir') then
    raise exception 'Acción inválida' using errcode = '22023';
  end if;
  select * into a from public.colegiada_actas x where x.id = p_acta and x.unidad_id = v_unidad;
  if a.id is null then
    raise exception 'Esa acta no existe' using errcode = 'P0002';
  end if;
  perform app.colegiada_anotar_lectura(v_unidad, 'colegiada_acta', a.id, p_accion);
  return jsonb_build_object('id', a.id, 'tipo', a.tipo, 'numero', a.numero, 'generada_en', a.generada_en,
                            'contenido', a.contenido);
end $$;
revoke all on function app.acta_colegiada(uuid, text) from public, anon, authenticated, service_role;
grant execute on function app.acta_colegiada(uuid, text) to authenticated;

-- «Anexo al acta»: los cambios posteriores al cierre que aún no estaban en un anexo, congelados.
-- Sin cambios nuevos: P0001. Idempotente por clave.
create or replace function app.fn_generar_anexo(p_ciclo uuid, p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  m public.personal := app.exigir_moderador();
  v_unidad uuid := m.unidad_id;
  c public.colegiada_ciclos;
  acta public.colegiada_actas;
  a public.colegiada_actas;
  v_desde timestamptz;
  -- El reloj real: el corte incluye lo hecho hasta este momento.
  v_ahora timestamptz := clock_timestamp();
  v_cambios jsonb;
  n integer;
begin
  if p_clave is not null then
    select * into a from public.colegiada_actas x
     where x.unidad_id = v_unidad and x.clave_idempotencia = p_clave;
    if a.id is not null then
      return jsonb_build_object('id', a.id, 'numero', a.numero, 'nueva', false);
    end if;
  end if;
  select * into c from public.colegiada_ciclos x where x.id = p_ciclo and x.unidad_id = v_unidad for update;
  if c.id is null then
    raise exception 'Esa colegiada no existe' using errcode = 'P0002';
  end if;
  if c.cerrada_en is null then
    raise exception 'La colegiada aún no se cierra: todavía no hay anexo' using errcode = 'P0001';
  end if;
  perform app.colegiada_generar_acta(c);
  select * into acta from public.colegiada_actas x
   where x.unidad_id = v_unidad and x.ciclo_id = c.id and x.tipo = 'acta';
  select max(x.corte_en) into v_desde from public.colegiada_actas x
   where x.unidad_id = v_unidad and x.ciclo_id = c.id;
  v_cambios := app.colegiada_cambios_posteriores(v_unidad, c.id, v_desde, v_ahora);
  if jsonb_array_length(v_cambios) = 0 then
    raise exception 'No hay cambios nuevos después del cierre' using errcode = 'P0001';
  end if;
  n := 1 + (select count(*) from public.colegiada_actas x
             where x.unidad_id = v_unidad and x.ciclo_id = c.id and x.tipo = 'anexo');
  insert into public.colegiada_actas (unidad_id, servicio_id, ciclo_id, tipo, numero, contenido, corte_en,
                                      generada_por, generada_en, clave_idempotencia)
  values (v_unidad, c.servicio_id, c.id, 'anexo', acta.numero || '-A' || n,
          app.colegiada_encabezado_acta(c) || jsonb_build_object(
            'acta_numero', acta.numero, 'anexo', n, 'desde', v_desde, 'cambios', v_cambios,
            'generado_por', jsonb_build_object('nombre', m.nombre_completo,
              'cargo', (select f.cargo from public.colegiada_personas f
                         where f.unidad_id = v_unidad and f.personal_id = m.id and f.baja_en is null))),
          v_ahora, m.id, v_ahora, p_clave)
  returning * into a;
  return jsonb_build_object('id', a.id, 'numero', a.numero, 'nueva', true);
end $$;
revoke all on function app.fn_generar_anexo(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_generar_anexo(uuid, uuid) to authenticated;

-- Foto del acta firmada (opcional): el moderador reserva el archivo (tipo 'otro' del
-- anfitrión, ruta que fija la base), el servidor la sube con la clave a ESA ruta y la confirma, y
-- el moderador la pone en el acta.
create or replace function app.colegiada_acta_del_moderador(p_acta uuid, out m public.personal,
                                                           out a public.colegiada_actas)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  m := app.exigir_moderador();
  select * into a from public.colegiada_actas x
   where x.id = p_acta and x.unidad_id = m.unidad_id and x.tipo = 'acta' for update;
  if a.id is null then
    raise exception 'Esa acta no existe' using errcode = 'P0002';
  end if;
end $$;
revoke all on function app.colegiada_acta_del_moderador(uuid) from public, anon, authenticated, service_role;

create or replace function app.fn_reservar_foto_acta(p_acta uuid, p_mime text, p_bytes bigint) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  q record := app.colegiada_acta_del_moderador(p_acta);
  f public.archivos;
begin
  if p_mime is null or p_mime not in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf') then
    raise exception 'La foto va en JPG, PNG, WEBP o PDF' using errcode = '22023';
  end if;
  f := app.insertar_archivo((q.a).servicio_id, 'otro', p_mime, p_bytes, 'colegiada_acta', (q.a).id, null);
  return jsonb_build_object('archivo_id', f.id, 'bucket', f.bucket, 'ruta', f.ruta);
end $$;
revoke all on function app.fn_reservar_foto_acta(uuid, text, bigint) from public, anon, authenticated, service_role;
grant execute on function app.fn_reservar_foto_acta(uuid, text, bigint) to authenticated;

create or replace function app.fn_poner_foto_acta(p_acta uuid, p_archivo uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  q record := app.colegiada_acta_del_moderador(p_acta);
  f public.archivos;
begin
  select * into f from public.archivos x
   where x.id = p_archivo and x.servicio_id = (q.a).servicio_id and x.unidad_id = (q.a).unidad_id
     and x.recurso_tipo = 'colegiada_acta' and x.recurso_id = (q.a).id
     and x.subido_en is not null and x.anulado_en is null;
  if f.id is null then
    raise exception 'La foto no se subió' using errcode = 'P0002';
  end if;
  update public.colegiada_actas set foto_archivo_id = f.id, foto_subida_por = (q.m).id, foto_subida_en = now()
   where id = (q.a).id and unidad_id = (q.a).unidad_id;
  return jsonb_build_object('subida_en', now(), 'por', (q.m).nombre_completo);
end $$;
revoke all on function app.fn_poner_foto_acta(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_poner_foto_acta(uuid, uuid) to authenticated;

create or replace function app.fn_quitar_foto_acta(p_acta uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  q record := app.colegiada_acta_del_moderador(p_acta);
begin
  -- El archivo se queda (nada se borra); solo deja de ser la foto del acta.
  update public.colegiada_actas set foto_archivo_id = null, foto_subida_por = null, foto_subida_en = null
   where id = (q.a).id and unidad_id = (q.a).unidad_id and foto_archivo_id is not null;
end $$;
revoke all on function app.fn_quitar_foto_acta(uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_quitar_foto_acta(uuid) to authenticated;

-- Dónde está la foto del acta (el servidor la abre con la clave). Anota la lectura.
create or replace function app.foto_acta(p_acta uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.colegiada_unidad_que_ve();
  f public.archivos;
begin
  select x.* into f from public.colegiada_actas a
    join public.archivos x on x.id = a.foto_archivo_id and x.servicio_id = a.servicio_id and x.unidad_id = a.unidad_id
   where a.id = p_acta and a.unidad_id = v_unidad and x.subido_en is not null and x.anulado_en is null;
  if f.id is null then
    raise exception 'Esa acta no tiene foto' using errcode = 'P0002';
  end if;
  perform app.colegiada_anotar_lectura(v_unidad, 'colegiada_acta_foto', p_acta, 'ver');
  return jsonb_build_object('bucket', f.bucket, 'ruta', f.ruta, 'mime', f.mime);
end $$;
revoke all on function app.foto_acta(uuid) from public, anon, authenticated, service_role;
grant execute on function app.foto_acta(uuid) to authenticated;
