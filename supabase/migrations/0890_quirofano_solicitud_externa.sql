-- 0890 · Quirófano, Q2B: solicitud de consulta externa (docs/propuestas/quirofano-plan-tecnico.md
-- §1.4 «solicitudes_externa», §2.2, §2.3 y §7.3; docs/especificacion/quirofano-servicio.md §3–§4;
-- docs/especificacion/origen/programacion-del-servicio.md §4–§8).
--
-- El médico de base (o el jefe) manda a un paciente de la consulta a la cola de programación de su
-- servicio, con su sesión de siempre (nombre y PIN). Los residentes no. Solo se envía con el
-- protocolo COMPLETO y VIGENTE (tres puntos, cada uno con palomita y su fecha: laboratorios,
-- valoración preoperatoria y valoración preanestésica); lo que falta o venció se dice en llano. No
-- se aparta fecha: la da la jefatura (Q2A).
--
-- 1. Configuración del servicio (`configuracion_servicio.quirofano`, plan §4.3): vigencias de la
--    consulta externa en meses (preoperatoria 6, preanestésica 3, laboratorios 3 de fábrica; 1 a 12)
--    y el semáforo de espera en días hábiles (20 de fábrica; 5 a 60). Las de Piso (laboratorios 30
--    días) no se tocan. Lectura app.vigencias_externa(); escritura app.fn_configurar_vigencias_externa
--    (jefe y suplente). Al leer, lo que falte o esté fuera de rango vale lo de fábrica.
-- 2. public.solicitudes_externa (1:1 con su cirugía `origen = 'externa'`): las tres fechas, quién lo
--    declaró y cuándo, el día en que se mandó (cuenta la espera), la edad que se capturó y la clave
--    de idempotencia (por servicio). Prioridad y ruta NO se duplican: viven en la cirugía
--    (`prioridad_solicitada`, `modalidad`). La incapacidad va en public.incapacidades con su cirugía.
--    El material deja su punto de enganche en public.solicitudes_material (Q0): sí/no y el texto; las
--    opciones con plantilla y proveedor llegan en la etapa 5.
-- 3. app.fn_solicitar_externa: busca o crea al paciente por NSS + agregado DENTRO de la unidad de la
--    sesión (la vecina nunca se encuentra), crea la cirugía en cola, la incapacidad, el material y la
--    solicitud en una sola transacción. Repetir la clave no duplica.
-- 4. Archivos del protocolo (opcionales; PDF; la captura se vuelve PDF en el teléfono, como los
--    documentos de Piso): public.archivos tipo `documento` en el bucket privado `evidencia`, ruta por
--    servicio (la fija la base), recurso `solicitud_externa_<punto>` = la solicitud. Hasta 3 por punto
--    y 30 MB por solicitud. Subida directa con URL firmada y confirmación con el SHA-256 del
--    servidor (0018); se leen con app.fn_abrir_archivo (queda en auditoria.lecturas); se anulan con
--    app.fn_anular_archivo (jefe, con motivo). Nada público.
-- 5. Lecturas: app.cola_externa() (la pestaña «Consulta externa» del jefe, para Q2A),
--    app.mis_solicitudes() (el médico ve las suyas y su estado) y app.archivos_de_solicitud_externa.
--    Días esperando en días hábiles de la unidad (app.dias_habiles_entre_unidad, Q1F); prolongada =
--    MÁS de `incapacidad_prolongada_dias` (100) días desde el inicio, el día de inicio cuenta 0 (igual
--    que src/lib/dominio/quirofano/incapacidad.ts; no se usa `nivel` de v_incapacidades_dias, que
--    cuenta el inicio como día 1 y compara con «>=»); vigencia = fecha + meses (fin de mes si no
--    existe el día, como sumarMeses), vencida el día del vencimiento (vigencias.ts).
--
-- Varias unidades: tabla con unidad y servicio y llave compuesta; la política filtra por el servicio
-- de la sesión; el único de idempotencia incluye el servicio; toda función toma el servicio de la
-- sesión en su primera línea y busca con él; ninguna recibe unidad ni servicio; la zona es la de la
-- unidad (app.hoy_de_la_unidad).

-- ── 1. Vigencias del servicio ─────────────────────────────────────────────────
-- Fecha en llano: «6 de diciembre de 2026» (los mensajes de la base).
create or replace function app.fecha_en_llano(p_fecha date) returns text
language sql immutable strict set search_path = pg_catalog, pg_temp as $$
  select extract(day from p_fecha)::integer || ' de '
         || (array['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
                   'septiembre', 'octubre', 'noviembre', 'diciembre'])[extract(month from p_fecha)::integer]
         || ' de ' || extract(year from p_fecha)::integer
$$;
revoke all on function app.fecha_en_llano(date) from public, anon, authenticated, service_role;

-- Un entero de la configuración dentro de su rango; si no, el de fábrica.
create or replace function app.entero_en_rango(p_valor jsonb, p_min integer, p_max integer, p_defecto integer)
returns integer
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case when jsonb_typeof(p_valor) = 'number'
                   and (p_valor #>> '{}')::numeric = trunc((p_valor #>> '{}')::numeric)
                   and (p_valor #>> '{}')::numeric between p_min and p_max
              then (p_valor #>> '{}')::integer else p_defecto end
$$;
revoke all on function app.entero_en_rango(jsonb, integer, integer, integer) from public, anon, authenticated, service_role;

-- Lo que la consulta externa usa del servicio. Interna: la llaman funciones que ya tomaron el
-- servicio de la sesión.
create or replace function app.config_externa(p_servicio uuid)
returns table (vpo integer, vpa integer, laboratorios integer, espera integer, prolongada integer)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select app.entero_en_rango(c.quirofano -> 'vigencia_vpo_meses', 1, 12, 6),
         app.entero_en_rango(c.quirofano -> 'vigencia_vpa_meses', 1, 12, 3),
         app.entero_en_rango(c.quirofano -> 'vigencia_labs_meses', 1, 12, 3),
         app.entero_en_rango(c.quirofano -> 'espera_semaforo_dias_habiles', 5, 60, 20),
         app.entero_en_rango(c.umbrales -> 'incapacidad_prolongada_dias', 1, 3650, 100)
    from (select 1) uno
    left join public.configuracion_servicio c on c.servicio_id = p_servicio
$$;
revoke all on function app.config_externa(uuid) from public, anon, authenticated, service_role;

-- La forma de quirófano también valida las llaves nuevas cuando están (0254 la creó para turnos).
create or replace function app.quirofano_valido(q jsonb)
returns boolean
language sql immutable parallel safe set search_path = pg_catalog as $$
  select jsonb_typeof(q) = 'object'
     and (not q ? 'turnos' or (
           jsonb_typeof(q -> 'turnos') = 'object'
           and (not (q -> 'turnos') ? 'matutino' or coalesce(q #>> '{turnos,matutino}', '') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
           and (not (q -> 'turnos') ? 'vespertino' or coalesce(q #>> '{turnos,vespertino}', '') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
           and (not ((q -> 'turnos') ? 'matutino' and (q -> 'turnos') ? 'vespertino')
                or q #>> '{turnos,matutino}' < q #>> '{turnos,vespertino}')))
     and (not q ? 'tiempo_muerto_min' or (
           jsonb_typeof(q -> 'tiempo_muerto_min') = 'number'
           and (q ->> 'tiempo_muerto_min')::numeric = trunc((q ->> 'tiempo_muerto_min')::numeric)
           and (q ->> 'tiempo_muerto_min')::numeric between 0 and 180))
     and (not q ? 'cirugias_por_turno_sin_aviso' or (
           jsonb_typeof(q -> 'cirugias_por_turno_sin_aviso') = 'number'
           and (q ->> 'cirugias_por_turno_sin_aviso')::numeric = trunc((q ->> 'cirugias_por_turno_sin_aviso')::numeric)
           and (q ->> 'cirugias_por_turno_sin_aviso')::numeric between 1 and 10))
     -- 0890: vigencias de consulta externa (1–12 meses) y semáforo de espera (5–60 días hábiles).
     and not exists (
           select from (values ('vigencia_vpo_meses', 1, 12), ('vigencia_vpa_meses', 1, 12),
                               ('vigencia_labs_meses', 1, 12), ('espera_semaforo_dias_habiles', 5, 60)) r (k, mi, ma)
            where q ? r.k
              and not (jsonb_typeof(q -> r.k) = 'number'
                       and (q ->> r.k)::numeric = trunc((q ->> r.k)::numeric)
                       and (q ->> r.k)::numeric between r.mi and r.ma))
$$;

-- Lectura para el formulario y la pantalla «Vigencias»: lo del servicio de la sesión.
create or replace function app.vigencias_externa() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_ambito text := app.ambito();
  c record;
begin
  if v_servicio is null or coalesce(v_ambito, '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  select * into c from app.config_externa(v_servicio);
  return jsonb_build_object(
    'vpo', c.vpo, 'vpa', c.vpa, 'laboratorios', c.laboratorios, 'espera', c.espera,
    'prolongada', c.prolongada, 'puede_editar', app.es_jefe(),
    'hoy', app.hoy_de_la_unidad(app.unidad_id()), 'zona', app.zona_horaria_unidad(app.unidad_id()),
    'version', (select cs.version from public.configuracion_servicio cs where cs.servicio_id = v_servicio));
end $$;
revoke all on function app.vigencias_externa() from public, anon, authenticated, service_role;
grant execute on function app.vigencias_externa() to authenticated;

-- El jefe y su suplente cambian las vigencias (y el semáforo). Con `p_version` (la de
-- configuracion_servicio), avisa si alguien más la cambió.
create or replace function app.fn_configurar_vigencias_externa(
  p_vpo integer, p_vpa integer, p_laboratorios integer, p_espera integer, p_version integer default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_actual public.configuracion_servicio;
begin
  if not app.es_jefe() then
    raise exception 'Solo la jefatura y su suplente cambian las vigencias' using errcode = '42501';
  end if;
  if p_vpo is null or p_vpa is null or p_laboratorios is null or p_espera is null
     or p_vpo not between 1 and 12 or p_vpa not between 1 and 12 or p_laboratorios not between 1 and 12 then
    raise exception 'Cada vigencia va de 1 a 12 meses' using errcode = '22023';
  end if;
  if p_espera not between 5 and 60 then
    raise exception 'El semáforo de espera va de 5 a 60 días hábiles' using errcode = '22023';
  end if;
  select * into v_actual from public.configuracion_servicio where servicio_id = v_servicio for update;
  if not found then
    raise exception 'El servicio no tiene configuración' using errcode = 'P0002';
  end if;
  if p_version is not null and v_actual.version <> p_version then
    raise exception 'Alguien más cambió la configuración; vuelve a cargar' using errcode = '40001',
      hint = 'conflicto_version';
  end if;
  update public.configuracion_servicio
     set quirofano = quirofano || jsonb_build_object(
           'vigencia_vpo_meses', p_vpo, 'vigencia_vpa_meses', p_vpa,
           'vigencia_labs_meses', p_laboratorios, 'espera_semaforo_dias_habiles', p_espera)
   where servicio_id = v_servicio
     and (quirofano -> 'vigencia_vpo_meses', quirofano -> 'vigencia_vpa_meses',
          quirofano -> 'vigencia_labs_meses', quirofano -> 'espera_semaforo_dias_habiles')
         is distinct from (to_jsonb(p_vpo), to_jsonb(p_vpa), to_jsonb(p_laboratorios), to_jsonb(p_espera));
  return app.vigencias_externa();
end $$;
revoke all on function app.fn_configurar_vigencias_externa(integer, integer, integer, integer, integer)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_configurar_vigencias_externa(integer, integer, integer, integer, integer) to authenticated;

-- ── 2. Reglas puras (espejo de vigencias.ts, incapacidad.ts y dias-habiles.ts) ──
-- Vence: fecha + meses (si el día no existe, el último del mes). Vencida desde ese día.
create or replace function app.vence_protocolo(p_fecha date, p_meses integer) returns date
language sql immutable strict set search_path = pg_catalog, pg_temp as $$
  select (p_fecha + make_interval(months => p_meses))::date
$$;
revoke all on function app.vence_protocolo(date, integer) from public, anon, authenticated, service_role;

-- vigente · por_vencer (30 días o menos) · vencida (el día del vencimiento ya no vale).
create or replace function app.estado_vigencia(p_vence date, p_hoy date) returns text
language sql immutable strict set search_path = pg_catalog, pg_temp as $$
  select case when p_vence - p_hoy <= 0 then 'vencida' when p_vence - p_hoy <= 30 then 'por_vencer'
              else 'vigente' end
$$;
revoke all on function app.estado_vigencia(date, date) from public, anon, authenticated, service_role;

-- Días de incapacidad: desde el inicio (el día de inicio es 0), nunca negativo.
create or replace function app.dias_de_incapacidad(p_inicio date, p_hoy date) returns integer
language sql immutable strict set search_path = pg_catalog, pg_temp as $$
  select greatest(0, p_hoy - p_inicio)
$$;
revoke all on function app.dias_de_incapacidad(date, date) from public, anon, authenticated, service_role;

-- Semáforo de la espera (dias-habiles.ts): rojo desde umbral − 2, naranja desde el 60 %.
create or replace function app.semaforo_espera(p_dias integer, p_umbral integer) returns text
language sql immutable strict set search_path = pg_catalog, pg_temp as $$
  select case when p_dias >= p_umbral - 2 then 'rojo'
              when p_dias >= round(p_umbral * 0.6) then 'naranja' else 'verde' end
$$;
revoke all on function app.semaforo_espera(integer, integer) from public, anon, authenticated, service_role;

-- ── 3. Tabla ──────────────────────────────────────────────────────────────────
create table public.solicitudes_externa (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  cirugia_id uuid not null,
  -- Edad que capturó el médico (la persona guarda la fecha de nacimiento, no la edad).
  edad smallint not null check (edad between 0 and 120),
  -- Protocolo: la fecha de cada punto (la palomita la exige la función: sin ella no se manda).
  labs_fecha date not null check (labs_fecha >= date '2000-01-01'),
  vpo_fecha date not null check (vpo_fecha >= date '2000-01-01'),
  vpa_fecha date not null check (vpa_fecha >= date '2000-01-01'),
  -- Quién lo declaró completo y cuándo (médico de base o jefe del servicio).
  declarado_por uuid not null,
  declarado_en timestamptz not null default now(),
  -- Día (de la unidad) en que se mandó: desde aquí corre la espera en días hábiles.
  enviada_el date not null,
  clave_idempotencia uuid not null,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (cirugia_id, servicio_id) references public.cirugias (id, servicio_id),
  foreign key (declarado_por, servicio_id) references public.personal (id, servicio_id),
  constraint solicitudes_externa_cirugia_unica unique (cirugia_id),
  constraint solicitudes_externa_clave unique (servicio_id, clave_idempotencia),
  unique (id, servicio_id)
);
comment on table public.solicitudes_externa is
  'Solicitud de cirugía de consulta externa (Quirófano, 0890): protocolo declarado, quién y cuándo. Una por cirugía. Nadie la escribe directo; nunca se borra.';
create index solicitudes_externa_declarante on public.solicitudes_externa (servicio_id, declarado_por, declarado_en desc);

create trigger tocar before update on public.solicitudes_externa
  for each row execute function app.tocar_fila();
-- Lo declarado no se reescribe: ni de quién, ni cuándo, ni de qué cirugía.
create or replace function app.solicitud_externa_fija() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if (new.unidad_id, new.servicio_id, new.cirugia_id, new.declarado_por, new.declarado_en, new.enviada_el,
      new.clave_idempotencia, new.creado_en)
     is distinct from
     (old.unidad_id, old.servicio_id, old.cirugia_id, old.declarado_por, old.declarado_en, old.enviada_el,
      old.clave_idempotencia, old.creado_en) then
    raise exception 'La solicitud no cambia de servicio, cirugía ni declarante' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.solicitud_externa_fija() from public, anon, authenticated, service_role;
create trigger fija before update on public.solicitudes_externa
  for each row execute function app.solicitud_externa_fija();

alter table public.solicitudes_externa enable row level security;
alter table public.solicitudes_externa force row level security;
revoke all on public.solicitudes_externa from public, anon, authenticated, service_role;
grant select on public.solicitudes_externa to authenticated;
-- Lo propio del servicio (L-S del plan).
create policy solicitudes_externa_leer on public.solicitudes_externa for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));
call auditoria.activar('public.solicitudes_externa', '{version}');

-- ── 4. Quién manda ────────────────────────────────────────────────────────────
-- El médico de base o el jefe del servicio de la sesión (no residentes, colegiada, moderador ni
-- proveedor). Devuelve su id de personal; si no, 42501.
create or replace function app.externa_solicitante(p_servicio uuid) returns uuid
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_yo uuid := app.personal_actual();
begin
  if v_yo is null or not exists (
       select from public.personal p
        where p.id = v_yo and p.servicio_id = p_servicio and p.activo
          and p.tipo in ('jefe', 'medico_base')) then
    raise exception 'Solo los médicos de base y la jefatura mandan pacientes de la consulta'
      using errcode = '42501';
  end if;
  return v_yo;
end $$;
revoke all on function app.externa_solicitante(uuid) from public, anon, authenticated, service_role;

-- ── 5. Enviar ─────────────────────────────────────────────────────────────────
-- p_paciente   {nss, agregado, nombre, edad}
-- p_cirugia    {diagnostico_cie10, diagnostico_texto, procedimiento_cie9, procedimiento_texto,
--               procedimiento_id (opcional: el del servicio), prioritaria (bool),
--               ruta ('ambulatoria'|'con_ingreso'), sangre_paquetes (1–10 o null), sangre_tipo}
-- p_protocolo  {laboratorios: {ok, fecha}, vpo: {ok, fecha}, vpa: {ok, fecha}}
-- p_incapacidad {tiene (bool), tipo ('riesgo_trabajo'|'enfermedad_general'), inicio (fecha)}
-- p_material   {requiere (bool), texto}
-- Devuelve el id de la solicitud. La misma clave devuelve la misma solicitud.
create or replace function app.fn_solicitar_externa(
  p_paciente jsonb, p_cirugia jsonb, p_protocolo jsonb, p_incapacidad jsonb, p_material jsonb, p_clave uuid
) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  v_yo uuid;
  v_hoy date;
  v_cfg record;
  v_nss text;
  v_agregado text;
  v_nombre text;
  v_edad integer;
  v_cie10 text;
  v_dx_texto text;
  v_cie9 text;
  v_op_texto text;
  v_proc uuid;
  v_prioritaria boolean;
  v_ruta text;
  v_paquetes integer;
  v_tipo_sangre text;
  v_tiene_inc boolean;
  v_tipo_inc public.tipo_incapacidad;
  v_inicio_inc date;
  v_requiere boolean;
  v_material text;
  v_fechas date[] := array[null, null, null]::date[];
  v_faltas text[] := '{}';
  v_punto record;
  v_ok boolean;
  v_fecha date;
  v_vence date;
  v_paciente uuid;
  v_cirugia uuid;
  v_id uuid;
begin
  if p_clave is null then
    raise exception 'Falta la clave del envío' using errcode = '22023';
  end if;
  v_yo := app.externa_solicitante(v_servicio);
  perform pg_advisory_xact_lock(hashtextextended('fn_solicitar_externa:' || v_servicio || ':' || p_clave, 0));
  select s.id into v_id from public.solicitudes_externa s
   where s.servicio_id = v_servicio and s.clave_idempotencia = p_clave;
  if v_id is not null then
    return v_id;
  end if;

  v_hoy := app.hoy_de_la_unidad(v_unidad);
  select * into v_cfg from app.config_externa(v_servicio);

  -- Paciente: NSS y agregado obligatorios, nombre y edad.
  if nullif(btrim(coalesce(p_paciente ->> 'nss', '')), '') is null then
    raise exception 'Falta el NSS' using errcode = '22023';
  end if;
  v_nss := app.nss_canonico(p_paciente ->> 'nss');
  if v_nss is null then
    raise exception 'El NSS no es válido: 10 dígitos, o 11 con el dígito verificador correcto' using errcode = '22023';
  end if;
  v_agregado := app.normalizar_agregado(p_paciente ->> 'agregado');
  if v_agregado is null then
    raise exception 'Falta el agregado' using errcode = '22023';
  end if;
  if not app.agregado_valido(v_agregado) then
    raise exception 'El agregado no es válido: 8 caracteres, como 1M1985OR' using errcode = '22023';
  end if;
  if app.agregado_anio(v_agregado) > extract(year from v_hoy) then
    raise exception 'El año de nacimiento del agregado no es posible' using errcode = '22023';
  end if;
  v_nombre := regexp_replace(btrim(coalesce(p_paciente ->> 'nombre', '')), '\s+', ' ', 'g');
  if length(v_nombre) < 3 then
    raise exception 'Falta el nombre del paciente' using errcode = '22023';
  end if;
  if length(v_nombre) > 120 then
    raise exception 'El nombre es demasiado largo' using errcode = '22023';
  end if;
  if coalesce(p_paciente ->> 'edad', '') !~ '^[0-9]{1,3}$' or (p_paciente ->> 'edad')::integer > 120 then
    raise exception 'Falta la edad (de 0 a 120 años)' using errcode = '22023';
  end if;
  v_edad := (p_paciente ->> 'edad')::integer;

  -- Diagnóstico (CIE-10) y operación (CIE-9): se elige el código y luego se escribe el texto.
  v_cie10 := app.normalizar_cie10(p_cirugia ->> 'diagnostico_cie10');
  if v_cie10 is null or not exists (select from public.cat_diagnosticos d where d.cie10 = v_cie10) then
    raise exception 'Falta el diagnóstico: búscalo y elígelo del catálogo' using errcode = '22023';
  end if;
  v_dx_texto := nullif(regexp_replace(btrim(coalesce(p_cirugia ->> 'diagnostico_texto', '')), '\s+', ' ', 'g'), '');
  v_dx_texto := coalesce(v_dx_texto, (select d.descripcion from public.cat_diagnosticos d where d.cie10 = v_cie10));
  if length(v_dx_texto) > 500 then
    raise exception 'El diagnóstico es demasiado largo (500 letras)' using errcode = '22023';
  end if;
  v_cie9 := app.normalizar_cie9(p_cirugia ->> 'procedimiento_cie9');
  if v_cie9 is null or not exists (select from public.cat_cie9 c where c.codigo = v_cie9) then
    raise exception 'Falta la operación planeada: búscala y elígela del catálogo' using errcode = '22023';
  end if;
  v_op_texto := nullif(regexp_replace(btrim(coalesce(p_cirugia ->> 'procedimiento_texto', '')), '\s+', ' ', 'g'), '');
  v_op_texto := coalesce(v_op_texto, (select c.descripcion from public.cat_cie9 c where c.codigo = v_cie9));
  if length(v_op_texto) > 300 then
    raise exception 'La operación es demasiado larga (300 letras)' using errcode = '22023';
  end if;
  if nullif(p_cirugia ->> 'procedimiento_id', '') is not null then
    -- Solo uno del servicio de la sesión con ese mismo código; si no, se ignora.
    select cp.id into v_proc from public.cat_procedimientos cp
     where cp.id = (case when (p_cirugia ->> 'procedimiento_id') ~ '^[0-9a-fA-F-]{36}$'
                         then (p_cirugia ->> 'procedimiento_id')::uuid end)
       and cp.servicio_id = v_servicio and app.normalizar_cie9(cp.cie9mc) = v_cie9;
  end if;

  if jsonb_typeof(p_cirugia -> 'prioritaria') is distinct from 'boolean' then
    raise exception 'Falta la prioridad: prioritario o puede esperar' using errcode = '22023';
  end if;
  v_prioritaria := (p_cirugia ->> 'prioritaria')::boolean;
  v_ruta := p_cirugia ->> 'ruta';
  if v_ruta is null or v_ruta not in ('ambulatoria', 'con_ingreso') then
    raise exception 'Falta la ruta: ambulatoria o con ingreso' using errcode = '22023';
  end if;
  if nullif(p_cirugia ->> 'sangre_paquetes', '') is not null then
    if (p_cirugia ->> 'sangre_paquetes') !~ '^[0-9]{1,2}$' or (p_cirugia ->> 'sangre_paquetes')::integer not between 1 and 10 then
      raise exception 'Los paquetes de sangre van de 1 a 10' using errcode = '22023';
    end if;
    v_paquetes := (p_cirugia ->> 'sangre_paquetes')::integer;
    v_tipo_sangre := p_cirugia ->> 'sangre_tipo';
    if v_tipo_sangre is null or v_tipo_sangre not in ('O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'sin_tipificar') then
      raise exception 'Falta el tipo de sangre (si no se sabe, «Sin tipificar»)' using errcode = '22023';
    end if;
  end if;

  -- Material: sí o no; si sí, qué (el pedido completo con sistemas llega en la etapa 5).
  if jsonb_typeof(p_material -> 'requiere') is distinct from 'boolean' then
    raise exception 'Falta decir si requiere material de osteosíntesis' using errcode = '22023';
  end if;
  v_requiere := (p_material ->> 'requiere')::boolean;
  if v_requiere then
    v_material := nullif(regexp_replace(btrim(coalesce(p_material ->> 'texto', '')), '\s+', ' ', 'g'), '');
    if v_material is null then
      raise exception 'Falta qué material de osteosíntesis' using errcode = '22023';
    end if;
    if length(v_material) > 200 then
      raise exception 'El material es demasiado largo (200 letras)' using errcode = '22023';
    end if;
  end if;

  -- Incapacidad: sí o no; si sí, tipo y fecha de inicio. «Prolongada» la calcula la app.
  if jsonb_typeof(p_incapacidad -> 'tiene') is distinct from 'boolean' then
    raise exception 'Falta decir si tiene incapacidad' using errcode = '22023';
  end if;
  v_tiene_inc := (p_incapacidad ->> 'tiene')::boolean;
  if v_tiene_inc then
    if coalesce(p_incapacidad ->> 'tipo', '') not in ('riesgo_trabajo', 'enfermedad_general') then
      raise exception 'Falta el tipo de incapacidad: riesgo de trabajo o enfermedad general' using errcode = '22023';
    end if;
    v_tipo_inc := (p_incapacidad ->> 'tipo')::public.tipo_incapacidad;
    if coalesce(p_incapacidad ->> 'inicio', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      raise exception 'Falta la fecha de inicio de la incapacidad' using errcode = '22023';
    end if;
    begin
      v_inicio_inc := (p_incapacidad ->> 'inicio')::date;
    exception when others then
      raise exception 'La fecha de inicio de la incapacidad no es válida' using errcode = '22023';
    end;
    if v_inicio_inc > v_hoy then
      raise exception 'La fecha de inicio de la incapacidad no puede ser después de hoy' using errcode = '22023';
    end if;
    if v_inicio_inc < date '2000-01-01' then
      raise exception 'La fecha de inicio de la incapacidad no es válida' using errcode = '22023';
    end if;
  end if;

  -- Protocolo: los tres puntos con palomita y fecha, y vigentes hoy. Todo lo que falte, junto.
  for v_punto in
    select * from (values (1, 'laboratorios', 'Laboratorios', v_cfg.laboratorios),
                          (2, 'vpo', 'Valoración preoperatoria', v_cfg.vpo),
                          (3, 'vpa', 'Valoración preanestésica', v_cfg.vpa)) x (n, k, nombre, meses)
     order by n
  loop
    v_ok := coalesce(jsonb_typeof(p_protocolo #> array[v_punto.k, 'ok']) = 'boolean'
                     and (p_protocolo #>> array[v_punto.k, 'ok'])::boolean, false);
    v_fecha := null;
    if coalesce(p_protocolo #>> array[v_punto.k, 'fecha'], '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      begin
        v_fecha := (p_protocolo #>> array[v_punto.k, 'fecha'])::date;
      exception when others then
        v_fecha := null;
      end;
    end if;
    if not v_ok and v_fecha is null then
      v_faltas := v_faltas || (v_punto.nombre || ': palomita y fecha');
    elsif not v_ok then
      v_faltas := v_faltas || (v_punto.nombre || ': falta la palomita');
    elsif v_fecha is null then
      v_faltas := v_faltas || (v_punto.nombre || ': falta la fecha');
    elsif v_fecha > v_hoy then
      v_faltas := v_faltas || (v_punto.nombre || ': la fecha no puede ser después de hoy');
    elsif v_fecha < date '2000-01-01' then
      v_faltas := v_faltas || (v_punto.nombre || ': la fecha no es válida');
    else
      v_vence := app.vence_protocolo(v_fecha, v_punto.meses);
      if v_vence <= v_hoy then
        v_faltas := v_faltas || (v_punto.nombre || ': venció el ' || app.fecha_en_llano(v_vence)
                                 || '; hace falta una nueva');
      end if;
    end if;
    v_fechas[v_punto.n] := v_fecha;
  end loop;
  if cardinality(v_faltas) > 0 then
    raise exception 'Todavía no se puede enviar. %', array_to_string(v_faltas, '. ') || '.'
      using errcode = '22023', hint = 'protocolo';
  end if;

  -- Paciente de la unidad por NSS + agregado (nunca de otra unidad); si no existe, se crea.
  insert into public.pacientes as p (unidad_id, servicio_id, nss, agregado, nombre_completo, sexo, provisional)
  values (v_unidad, v_servicio, v_nss, v_agregado, v_nombre, app.agregado_sexo(v_agregado), false)
  on conflict (unidad_id, nss, (coalesce(agregado, '')))
    where nss is not null and fusionado_en_id is null
    do nothing
  returning p.id into v_paciente;
  if v_paciente is null then
    select p.id into v_paciente from public.pacientes p
     where p.unidad_id = v_unidad and p.nss = v_nss and p.agregado = v_agregado and p.fusionado_en_id is null
       for update;
  end if;
  if v_paciente is null then
    raise exception 'No se pudo registrar al paciente' using errcode = 'P0001';
  end if;
  if exists (select from public.estancias e
              where e.paciente_id = v_paciente and e.servicio_id = v_servicio and e.egreso_en is null
                and e.invalidada_en is null) then
    raise exception 'Este paciente está internado en el servicio: su cirugía va por la cola de piso'
      using errcode = 'P0001';
  end if;
  if exists (select from public.cirugias c
              where c.paciente_id = v_paciente and c.servicio_id = v_servicio and c.origen = 'externa'
                and c.estado in ('en_cola', 'programada', 'suspendida')) then
    raise exception 'Este paciente ya está en la cola de consulta externa del servicio' using errcode = 'P0001';
  end if;

  insert into public.cirugias
    (unidad_id, servicio_id, paciente_id, origen, solicitante_id, diagnostico_cie10, diagnostico_texto,
     procedimiento_planeado_id, procedimiento_planeado_cie9, procedimiento_planeado_texto, requiere_material,
     prioridad_solicitada, modalidad, sangre_paquetes, sangre_tipo, estado)
  values
    (v_unidad, v_servicio, v_paciente, 'externa', v_yo, v_cie10, v_dx_texto, v_proc, v_cie9, v_op_texto,
     v_requiere, v_prioritaria,
     case v_ruta when 'ambulatoria' then 'ambulatoria' else 'hospitalizacion' end::public.modalidad_cirugia,
     v_paquetes, v_tipo_sangre, 'en_cola')
  returning id into v_cirugia;

  if v_tiene_inc then
    insert into public.incapacidades (unidad_id, servicio_id, paciente_id, cirugia_id, tipo, inicio, capturada_por)
    values (v_unidad, v_servicio, v_paciente, v_cirugia, v_tipo_inc, v_inicio_inc, v_yo);
  end if;

  if v_requiere then
    insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, nombre, estado, solicitada_por)
    values (v_unidad, v_servicio, 'externa', v_cirugia, v_material, 'solicitado', v_yo);
  end if;

  insert into public.solicitudes_externa
    (unidad_id, servicio_id, cirugia_id, edad, labs_fecha, vpo_fecha, vpa_fecha, declarado_por, enviada_el,
     clave_idempotencia)
  values (v_unidad, v_servicio, v_cirugia, v_edad, v_fechas[1], v_fechas[2], v_fechas[3], v_yo, v_hoy, p_clave)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function app.fn_solicitar_externa(jsonb, jsonb, jsonb, jsonb, jsonb, uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_solicitar_externa(jsonb, jsonb, jsonb, jsonb, jsonb, uuid) to authenticated;

-- ── 6. Archivos del protocolo ─────────────────────────────────────────────────
-- Reserva un PDF para un punto (laboratorios, vpo, vpa) de una solicitud del servicio de la sesión.
-- Lo sube quien la declaró o la jefatura. Hasta 3 por punto y 30 MB por solicitud (confirmados y
-- reservas de las últimas 2 h, sin anular). Después: URL firmada de subida con la misma sesión,
-- subida directa y app.fn_confirmar_archivo desde el servidor (0018). Devuelve
-- {archivo_id, bucket, ruta, mime, bytes}.
create or replace function app.fn_reservar_archivo_externa(
  p_solicitud uuid, p_punto text, p_mime text, p_bytes bigint
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo uuid := app.externa_solicitante(v_servicio);
  s public.solicitudes_externa;
  v_por_punto integer;
  v_bytes bigint;
  a public.archivos;
begin
  if p_punto is null or p_punto not in ('laboratorios', 'vpo', 'vpa') then
    raise exception 'El archivo es de laboratorios, valoración preoperatoria o preanestésica' using errcode = '22023';
  end if;
  select * into s from public.solicitudes_externa x
   where x.id = p_solicitud and x.servicio_id = v_servicio for update;
  if not found then
    raise exception 'Solicitud no encontrada' using errcode = 'P0002';
  end if;
  if s.declarado_por <> v_yo and not app.es_jefe() then
    raise exception 'Solo quien mandó la solicitud o la jefatura suben sus archivos' using errcode = '42501';
  end if;
  if p_mime is distinct from 'application/pdf' then
    raise exception 'Sube un PDF o una captura' using errcode = '22023';
  end if;
  select count(*) filter (where a2.recurso_tipo = 'solicitud_externa_' || p_punto), coalesce(sum(a2.bytes), 0)
    into v_por_punto, v_bytes
    from public.archivos a2
   where a2.servicio_id = v_servicio and a2.recurso_id = s.id and a2.recurso_tipo like 'solicitud\_externa\_%'
     and a2.anulado_en is null and (a2.subido_en is not null or a2.creado_en > now() - interval '2 hours');
  if v_por_punto >= 3 then
    raise exception 'Ya hay 3 archivos en este punto' using errcode = '22023', hint = 'cuota_archivos';
  end if;
  if v_bytes + coalesce(p_bytes, 0) > 31457280 then
    raise exception 'La solicitud llegó al límite de archivos (30 MB)' using errcode = '22023', hint = 'cuota_archivos';
  end if;
  a := app.insertar_archivo(v_servicio, 'documento', p_mime, p_bytes, 'solicitud_externa_' || p_punto, s.id, v_yo);
  return jsonb_build_object('archivo_id', a.id, 'bucket', a.bucket, 'ruta', a.ruta, 'mime', a.mime, 'bytes', a.bytes);
end $$;
revoke all on function app.fn_reservar_archivo_externa(uuid, text, text, bigint) from public, anon, authenticated, service_role;
grant execute on function app.fn_reservar_archivo_externa(uuid, text, text, bigint) to authenticated;

-- Los archivos confirmados de una solicitud. Invoker: la RLS de archivos decide (anulados solo el
-- jefe; pendientes solo la sesión que los reservó, y aquí solo confirmados).
create or replace function app.archivos_de_solicitud_externa(p_solicitud uuid)
returns table (archivo_id uuid, punto text, mime text, bytes bigint, subido_en timestamptz, anulado boolean)
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select a.id, substr(a.recurso_tipo, 19), a.mime, a.bytes, a.subido_en, a.anulado_en is not null
    from public.archivos a
   where a.servicio_id = app.servicio_id() and a.recurso_id = p_solicitud
     and a.recurso_tipo in ('solicitud_externa_laboratorios', 'solicitud_externa_vpo', 'solicitud_externa_vpa')
     and a.subido_en is not null
   order by a.subido_en
$$;
revoke all on function app.archivos_de_solicitud_externa(uuid) from public, anon, authenticated, service_role;
grant execute on function app.archivos_de_solicitud_externa(uuid) to authenticated;

-- ── 7. Cola de consulta externa (para el jefe; la consume Q2A en «Mi servicio») ──
-- Una fila por cirugía de consulta externa SIN fecha (`en_cola`) del servicio de la sesión, con lo
-- que piden los renglones de la cola (src/lib/dominio/quirofano/tablero/tipos.ts, PacienteCola) y lo
-- ya calculado con la unidad: espera en días hábiles y su semáforo, días de incapacidad y si es
-- prolongada, el punto del protocolo que vence primero y el lugar en el orden sugerido (riesgo de
-- trabajo y prolongadas → enfermedad general → sin incapacidad; dentro, prioritarias y luego más
-- espera; como compararExternaSugerido).
create or replace function app.cola_externa()
returns table (
  id uuid,                         -- la cirugía (lo que recibe fn_programar)
  solicitud_id uuid,
  version integer,                 -- de la cirugía
  paciente_id uuid,
  paciente text,
  edad integer,
  nss text,                        -- 10 dígitos
  agregado text,
  diagnostico text,
  diagnostico_cie10 text,
  procedimiento text,
  procedimiento_cie9 text,
  procedimiento_id uuid,
  mandada_por_id uuid,
  mandada_por text,                -- también el cirujano propuesto
  enviada_el date,
  enviada_en timestamptz,
  prioritaria boolean,
  ruta text,                       -- ambulatoria · con_ingreso
  incapacidad_tipo text,           -- RT · EG · null
  incapacidad_inicio date,
  dias_incapacidad integer,
  prolongada boolean,
  laboratorios_fecha date,
  vpo_fecha date,
  vpa_fecha date,
  vence_punto text,                -- laboratorios · vpo · vpa (el que vence primero)
  vence_el date,
  vence_en_dias integer,           -- de hoy al vencimiento (0 o menos: vencida)
  vigencia text,                   -- vigente · por_vencer · vencida
  archivos integer,
  requiere_material boolean,
  material_nombre text,
  material_estado public.estado_material,
  sangre_paquetes smallint,
  sangre_tipo text,
  espera_dias_habiles integer,
  espera_semaforo text,            -- verde · naranja · rojo
  orden_sugerido integer
)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  v_hoy date;
  c record;
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_hoy := app.hoy_de_la_unidad(v_unidad);
  select * into c from app.config_externa(v_servicio);
  return query
  with base as (
    select cx.id, se.id as solicitud_id, cx.version, pa.id as paciente_id, pa.nombre_completo as paciente,
           se.edad::integer as edad, pa.nss, pa.agregado,
           cx.diagnostico_texto as diagnostico, cx.diagnostico_cie10,
           cx.procedimiento_planeado_texto as procedimiento, cx.procedimiento_planeado_cie9 as procedimiento_cie9,
           cx.procedimiento_planeado_id as procedimiento_id,
           se.declarado_por as mandada_por_id, pe.nombre_completo as mandada_por,
           se.enviada_el, se.declarado_en as enviada_en, cx.prioridad_solicitada as prioritaria,
           case cx.modalidad when 'ambulatoria' then 'ambulatoria' else 'con_ingreso' end as ruta,
           case inc.tipo when 'riesgo_trabajo' then 'RT' when 'enfermedad_general' then 'EG' end as incapacidad_tipo,
           inc.inicio as incapacidad_inicio,
           case when inc.inicio is not null then app.dias_de_incapacidad(inc.inicio, v_hoy) end as dias_incapacidad,
           se.labs_fecha, se.vpo_fecha, se.vpa_fecha,
           app.vence_protocolo(se.labs_fecha, c.laboratorios) as vence_labs,
           app.vence_protocolo(se.vpo_fecha, c.vpo) as vence_vpo,
           app.vence_protocolo(se.vpa_fecha, c.vpa) as vence_vpa,
           (select count(*)::integer from public.archivos a
             where a.servicio_id = v_servicio and a.recurso_id = se.id
               and a.recurso_tipo in ('solicitud_externa_laboratorios', 'solicitud_externa_vpo', 'solicitud_externa_vpa')
               and a.subido_en is not null and a.anulado_en is null) as archivos,
           cx.requiere_material, sm.nombre as material_nombre, sm.estado as material_estado,
           cx.sangre_paquetes, cx.sangre_tipo,
           app.dias_habiles_entre_unidad(v_unidad, se.enviada_el, v_hoy) as espera
      from public.cirugias cx
      join public.solicitudes_externa se on se.cirugia_id = cx.id and se.servicio_id = v_servicio
      join public.pacientes pa on pa.id = cx.paciente_id and pa.unidad_id = v_unidad
      left join public.personal pe on pe.id = se.declarado_por and pe.servicio_id = v_servicio
      left join lateral (
        select i.tipo, i.inicio from public.incapacidades i
         where i.cirugia_id = cx.id and i.servicio_id = v_servicio and i.cerrada_en is null
         order by i.creado_en desc limit 1) inc on true
      left join public.solicitudes_material sm
        on sm.cirugia_id = cx.id and sm.servicio_id = v_servicio and sm.anulada_en is null
     where cx.servicio_id = v_servicio and cx.origen = 'externa' and cx.estado = 'en_cola'
  ), calc as (
    select b.*,
           b.dias_incapacidad is not null and b.dias_incapacidad > c.prolongada as prolongada,
           -- El que vence primero; empate: el orden del protocolo (laboratorios, vpo, vpa).
           case when b.vence_labs <= b.vence_vpo and b.vence_labs <= b.vence_vpa then 'laboratorios'
                when b.vence_vpo <= b.vence_vpa then 'vpo' else 'vpa' end as vence_punto,
           least(b.vence_labs, b.vence_vpo, b.vence_vpa) as vence_el
      from base b
  )
  select k.id, k.solicitud_id, k.version, k.paciente_id, k.paciente, k.edad, k.nss, k.agregado,
         k.diagnostico, k.diagnostico_cie10, k.procedimiento, k.procedimiento_cie9, k.procedimiento_id,
         k.mandada_por_id, k.mandada_por, k.enviada_el, k.enviada_en, k.prioritaria, k.ruta,
         k.incapacidad_tipo, k.incapacidad_inicio, k.dias_incapacidad, k.prolongada,
         k.labs_fecha, k.vpo_fecha, k.vpa_fecha, k.vence_punto, k.vence_el, k.vence_el - v_hoy,
         app.estado_vigencia(k.vence_el, v_hoy), k.archivos, k.requiere_material, k.material_nombre,
         k.material_estado, k.sangre_paquetes, k.sangre_tipo, k.espera,
         app.semaforo_espera(k.espera, c.espera),
         (row_number() over (order by
            case when k.incapacidad_tipo = 'RT' or k.prolongada then 0
                 when k.incapacidad_tipo = 'EG' then 1 else 2 end,
            k.prioritaria desc, k.espera desc, k.id))::integer
    from calc k
   order by 39;
end $$;
revoke all on function app.cola_externa() from public, anon, authenticated, service_role;
grant execute on function app.cola_externa() to authenticated;

-- ── 8. Mis solicitudes (el médico ve las suyas y su estado) ───────────────────
-- Las que mandó la persona de la sesión, de las más nuevas a las más viejas (hasta 200). Estado: el
-- de la cirugía (en_cola, programada, suspendida, realizada, cancelada). Si ya tiene fecha, la toma
-- de public.programaciones_quirofano (Q2A) cuando exista, con el servicio de la sesión.
create or replace function app.mis_solicitudes()
returns table (
  solicitud_id uuid,
  cirugia_id uuid,
  paciente text,
  edad integer,
  nss text,
  agregado text,
  diagnostico text,
  procedimiento text,
  estado public.estado_cirugia,
  enviada_el date,
  espera_dias_habiles integer,     -- solo en cola
  incapacidad_tipo text,
  incapacidad_inicio date,
  prolongada boolean,
  prioritaria boolean,
  ruta text,
  programada jsonb,                -- {fecha, turno, inicio, estado} o null
  archivos integer
)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
  v_yo uuid := app.personal_actual();
  v_hoy date;
  c record;
  r record;
  v_prog jsonb;
  v_hay_programaciones boolean := to_regclass('public.programaciones_quirofano') is not null;
begin
  if v_servicio is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  v_hoy := app.hoy_de_la_unidad(v_unidad);
  select * into c from app.config_externa(v_servicio);
  for r in
    select se.id as solicitud_id, cx.id as cirugia_id, pa.nombre_completo as paciente, se.edad::integer as edad,
           pa.nss, pa.agregado, cx.diagnostico_texto as diagnostico,
           cx.procedimiento_planeado_texto as procedimiento, cx.estado, se.enviada_el,
           case inc.tipo when 'riesgo_trabajo' then 'RT' when 'enfermedad_general' then 'EG' end as incapacidad_tipo,
           inc.inicio as incapacidad_inicio, cx.prioridad_solicitada as prioritaria,
           case cx.modalidad when 'ambulatoria' then 'ambulatoria' else 'con_ingreso' end as ruta,
           (select count(*)::integer from public.archivos a
             where a.servicio_id = v_servicio and a.recurso_id = se.id
               and a.recurso_tipo in ('solicitud_externa_laboratorios', 'solicitud_externa_vpo', 'solicitud_externa_vpa')
               and a.subido_en is not null and a.anulado_en is null) as archivos
      from public.solicitudes_externa se
      join public.cirugias cx on cx.id = se.cirugia_id and cx.servicio_id = v_servicio
      join public.pacientes pa on pa.id = cx.paciente_id and pa.unidad_id = v_unidad
      left join lateral (
        select i.tipo, i.inicio from public.incapacidades i
         where i.cirugia_id = cx.id and i.servicio_id = v_servicio and i.cerrada_en is null
         order by i.creado_en desc limit 1) inc on true
     where se.servicio_id = v_servicio and se.declarado_por = v_yo
     order by se.declarado_en desc
     limit 200
  loop
    v_prog := null;
    if v_hay_programaciones and r.estado = 'programada' then
      begin
        execute 'select jsonb_build_object(''fecha'', p.fecha, ''turno'', p.turno, ''inicio'', p.inicio, ''estado'', p.estado)
                   from public.programaciones_quirofano p
                  where p.cirugia_id = $1 and p.servicio_id = $2 and p.liberada_en is null
                  order by p.inicio desc limit 1'
          into v_prog using r.cirugia_id, v_servicio;
      exception when undefined_column or undefined_table then
        v_prog := null;
      end;
    end if;
    solicitud_id := r.solicitud_id;
    cirugia_id := r.cirugia_id;
    paciente := r.paciente;
    edad := r.edad;
    nss := r.nss;
    agregado := r.agregado;
    diagnostico := r.diagnostico;
    procedimiento := r.procedimiento;
    estado := r.estado;
    enviada_el := r.enviada_el;
    espera_dias_habiles := case when r.estado = 'en_cola'
                                then app.dias_habiles_entre_unidad(v_unidad, r.enviada_el, v_hoy) end;
    incapacidad_tipo := r.incapacidad_tipo;
    incapacidad_inicio := r.incapacidad_inicio;
    prolongada := r.incapacidad_inicio is not null
                  and app.dias_de_incapacidad(r.incapacidad_inicio, v_hoy) > c.prolongada;
    prioritaria := r.prioritaria;
    ruta := r.ruta;
    programada := v_prog;
    archivos := r.archivos;
    return next;
  end loop;
end $$;
revoke all on function app.mis_solicitudes() from public, anon, authenticated, service_role;
grant execute on function app.mis_solicitudes() to authenticated;
