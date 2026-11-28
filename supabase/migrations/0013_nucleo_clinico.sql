-- Núcleo clínico-quirúrgico (F0-08): la FORMA de las tablas frontera que operan los equipos
-- A (censo) y B (quirúrgico): pacientes, estancias (+ historial de estados), cirugias e
-- incapacidades. H-01 persona ≠ internamiento · H-02 una sola cirugía con ciclo de vida ·
-- H-07 estados con historial · H-10 tipos de egreso · H-11 deshacer egreso · H-12 clave natural
-- (unidad, NSS, agregado) con verificador · H-13 edad y sexo desde la CURP.
--
-- Escritura delicada solo por funciones security definer (ingreso, egreso, deshacer egreso);
-- lo demás por grants de columna + RLS (MODELO-DE-DATOS §8). Sin disparadores de auditoría:
-- los agrega la migración de auditoría.
--
-- IDEMPOTENCIA DEL INGRESO: el cliente genera un UUID al abrir el formulario de ingreso y lo
-- conserva mientras el formulario siga abierto (también tras recargar). Lo manda como
-- p_clave_idempotencia a app.fn_ingresar_paciente; queda guardado en
-- estancias.clave_idempotencia (único). Repetir el envío con la misma clave devuelve la misma
-- estancia sin crear nada; dos envíos con la misma clave al mismo tiempo se forman en fila por
-- un candado consultivo. Si la clave se perdió (dos pestañas), el índice "una estancia activa
-- por paciente" y el candado sobre la fila del paciente evitan el duplicado: el segundo envío
-- recibe la estancia activa existente.

-- ── Validaciones de identidad (equivalentes a src/lib/dominio/nss.ts y curp.ts) ──────────
create or replace function app.normalizar_nss(t text) returns text
language sql immutable parallel safe strict as $$
  select nullif(regexp_replace(t, '[\s.-]', '', 'g'), '')
$$;

-- Dígito verificador: Luhn sobre los 10 primeros dígitos (pesos 1,2,1,2… de izquierda a derecha).
create or replace function app.nss_valido(t text) returns boolean
language plpgsql immutable parallel safe as $$
declare
  nss text := app.normalizar_nss(t);
  suma integer := 0;
  producto integer;
begin
  if nss is null or nss !~ '^[0-9]{11}$' then
    return false;
  end if;
  for i in 1..10 loop
    producto := substr(nss, i, 1)::integer * (case when i % 2 = 1 then 1 else 2 end);
    if producto > 9 then producto := producto - 9; end if;
    suma := suma + producto;
  end loop;
  return (10 - suma % 10) % 10 = substr(nss, 11, 1)::integer;
end $$;

create or replace function app.normalizar_curp(t text) returns text
language sql immutable parallel safe strict as $$
  select nullif(upper(regexp_replace(t, '\s', '', 'g')), '')
$$;

-- Algoritmo de RENAPO: valor de cada carácter en el alfabeto × (18 − i).
create or replace function app.digito_verificador_curp(diecisiete text) returns integer
language plpgsql immutable parallel safe strict as $$
declare
  alfabeto constant text := '0123456789ABCDEFGHIJKLMNÑOPQRSTUVWXYZ';
  suma integer := 0;
  valor integer;
begin
  if length(diecisiete) <> 17 then
    raise exception 'Se esperaban 17 caracteres' using errcode = '22023';
  end if;
  for i in 1..17 loop
    valor := strpos(alfabeto, substr(diecisiete, i, 1)) - 1;
    if valor < 0 then
      raise exception 'Carácter inválido en CURP: %', substr(diecisiete, i, 1) using errcode = '22023';
    end if;
    suma := suma + valor * (19 - i);  -- i desde 1: pesos 18..2
  end loop;
  return (10 - suma % 10) % 10;
end $$;

-- Fecha de nacimiento de una CURP bien estructurada (nula si la fecha no existe).
create or replace function app.curp_fecha_nacimiento(t text) returns date
language plpgsql immutable parallel safe strict as $$
declare
  c text := app.normalizar_curp(t);
  anio integer;
begin
  if c is null or c !~ '^[A-Z]{4}[0-9]{6}[HMX][A-Z]{2}[A-Z]{3}[0-9A-Z][0-9]$' then
    return null;
  end if;
  anio := (case when substr(c, 17, 1) ~ '[0-9]' then 1900 else 2000 end) + substr(c, 5, 2)::integer;
  return make_date(anio, substr(c, 7, 2)::integer, substr(c, 9, 2)::integer);
exception when datetime_field_overflow or invalid_datetime_format then
  return null;
end $$;

-- Estructura, entidad, fecha y dígito verificador, como validarCurp().
create or replace function app.curp_valida(t text) returns boolean
language sql immutable parallel safe as $$
  select coalesce(
    c ~ '^[A-Z][AEIOUX][A-Z]{2}[0-9]{6}[HMX][A-Z]{2}[B-DF-HJ-NP-TV-Z]{3}[0-9A-Z][0-9]$'
    and substr(c, 12, 2) = any (string_to_array(
      'AS BC BS CC CL CM CS CH DF DG GT GR HG JC MC MN MS NT NL OC PL QT QR SP SL SR TC TS TL VZ YN ZS NE', ' '))
    and app.curp_fecha_nacimiento(c) is not null
    and app.digito_verificador_curp(left(c, 17)) = substr(c, 18, 1)::integer,
    false)
    from (select app.normalizar_curp(t) as c) x
$$;

-- Nombre para buscar: mayúsculas, sin acentos, espacios simples.
create or replace function app.nombre_busqueda(t text) returns text
language sql immutable parallel safe strict as $$
  select upper(app.sin_acentos(regexp_replace(trim(t), '\s+', ' ', 'g')))
$$;

-- ── Tipos ───────────────────────────────────────────────────────────────────
create type public.sexo_paciente as enum ('M', 'F');
create type public.origen_estancia as enum ('urgencias', 'consulta_externa', 'traslado', 'reingreso');
create type public.estado_estancia as enum (
  'recien_ingresado', 'listo_para_programar', 'programado', 'en_evolucion',
  'listo_para_alta', 'alta_demorada');
create type public.tipo_egreso as enum ('alta', 'defuncion', 'traslado', 'alta_voluntaria');
create type public.origen_cirugia as enum ('piso', 'externa', 'urgencia');
create type public.estado_cirugia as enum ('en_cola', 'programada', 'realizada', 'suspendida', 'cancelada');
create type public.valoracion_preop as enum ('si', 'no', 'no_requiere');
create type public.sangrado_cirugia as enum ('minimo', 'moderado', 'importante');
create type public.modalidad_cirugia as enum ('ambulatoria', 'hospitalizacion');
create type public.tipo_incapacidad as enum ('riesgo_trabajo', 'enfermedad_general');

-- ── pacientes: la persona; pertenece a una unidad ──────────────────────────────
create table public.pacientes (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  -- Servicio que registró a la persona. La persona es de la unidad: otro servicio la ve
  -- en cuanto tiene una estancia o una cirugía con él.
  servicio_id uuid not null references public.servicios (id),
  nss text check (nss is null or (nss ~ '^[0-9]{11}$' and app.nss_valido(nss))),
  agregado text check (agregado ~ '^[0-9A-Z]{1,12}$'),
  curp text check (curp is null or (curp = app.normalizar_curp(curp) and app.curp_valida(curp))),
  nombre_completo text not null check (length(trim(nombre_completo)) >= 3),
  nombre_busqueda text generated always as (app.nombre_busqueda(nombre_completo)) stored,
  sexo public.sexo_paciente,
  fecha_nacimiento date check (fecha_nacimiento >= date '1900-01-01'),
  alergias text[] not null default '{}',
  sin_alergias_conocidas boolean not null default false,
  tipo_sangre text check (tipo_sangre in ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')),
  telefono text check (telefono ~ '^[0-9]{10}$'),
  -- Sin afiliación al ingreso (urgencias, no derechohabiente, sin cartilla): se completa después.
  provisional boolean not null default false,
  fusionado_en_id uuid references public.pacientes (id),
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  unique (id, unidad_id),
  check (nss is not null or provisional),
  check (agregado is null or nss is not null),
  check (not (sin_alergias_conocidas and cardinality(alergias) > 0)),
  check (fusionado_en_id is null or fusionado_en_id <> id)
);

-- Titular y beneficiarios comparten NSS; los distingue el agregado.
create unique index pacientes_afiliacion_unica
  on public.pacientes (unidad_id, nss, (coalesce(agregado, '')))
  where nss is not null and fusionado_en_id is null;
create index pacientes_nombre_trgm on public.pacientes using gin (nombre_busqueda gin_trgm_ops);
create index pacientes_curp on public.pacientes (unidad_id, curp) where curp is not null;

-- ── estancias: cada internamiento; el censo es "egreso_en is null" ─────────────
create table public.estancias (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  paciente_id uuid not null,
  clave_idempotencia uuid not null unique,
  cama text check (length(trim(cama)) between 1 and 20),
  origen public.origen_estancia not null,
  ingreso_en timestamptz not null default now(),
  edad_al_ingreso smallint not null check (edad_al_ingreso between 0 and 130),
  diagnostico_cie10 text references public.cat_diagnosticos (cie10),
  diagnostico_texto text check (length(diagnostico_texto) <= 500),
  comorbilidades text[] not null default '{}',
  anticoagulante boolean not null default false,
  anticoagulante_detalle text check (length(anticoagulante_detalle) <= 200),
  grave boolean not null default false,
  grave_motivo text check (length(grave_motivo) <= 200),
  grave_desde timestamptz,
  estado public.estado_estancia not null default 'recien_ingresado',
  estado_desde timestamptz not null default now(),
  estado_motivo text check (length(estado_motivo) <= 300),
  -- H-07: los estados que salen de hechos los deduce la app; los de juicio clínico se marcan.
  estado_manual boolean not null default false,
  hb_ultima numeric(4,1) check (hb_ultima between 0 and 30),
  hb_ultima_en timestamptz,
  reingreso_de_id uuid,
  reingreso_dias integer check (reingreso_dias >= 0),
  egreso_en timestamptz,
  egreso_tipo public.tipo_egreso,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (paciente_id, unidad_id) references public.pacientes (id, unidad_id),
  unique (id, paciente_id),
  unique (id, paciente_id, servicio_id),
  foreign key (reingreso_de_id, paciente_id) references public.estancias (id, paciente_id),
  check ((egreso_en is null) = (egreso_tipo is null)),
  check (egreso_en is null or egreso_en >= ingreso_en),
  check (not grave or coalesce(length(trim(grave_motivo)), 0) > 0),
  check ((reingreso_de_id is null) = (reingreso_dias is null)),
  check (reingreso_de_id is null or reingreso_de_id <> id),
  check ((hb_ultima is null) = (hb_ultima_en is null)),
  check (not anticoagulante or anticoagulante_detalle is null or length(trim(anticoagulante_detalle)) > 0),
  -- "Listo para alta" y "alta demorada" son juicio clínico: siempre marcados a mano;
  -- la demorada lleva su causa no médica (días-cama perdidos).
  check (estado not in ('listo_para_alta', 'alta_demorada') or estado_manual),
  check (estado <> 'alta_demorada' or coalesce(length(trim(estado_motivo)), 0) > 0)
);

create unique index estancias_una_activa_por_paciente
  on public.estancias (paciente_id) where egreso_en is null;
create index estancias_censo on public.estancias (servicio_id) where egreso_en is null;
create index estancias_ingreso on public.estancias (servicio_id, ingreso_en);
create index estancias_egreso on public.estancias (servicio_id, egreso_en);
create index estancias_paciente_egreso on public.estancias (paciente_id, egreso_en desc);

-- ── estancia_estados: historial con intervalos [desde, hasta) ──────────────────
create table public.estancia_estados (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  estancia_id uuid not null references public.estancias (id),
  -- Orden de inserción: varios cambios en una misma transacción comparten la hora.
  secuencia bigint generated always as identity,
  estado public.estado_estancia not null,
  motivo text,
  manual boolean not null,
  desde timestamptz not null,
  hasta timestamptz,
  check (hasta is null or hasta >= desde),
  -- Sin traslapes entre intervalos de la misma estancia (los vacíos [t, t) no chocan).
  exclude using gist (estancia_id with =, tstzrange(desde, hasta, '[)') with &&)
);

-- Nunca dos intervalos abiertos.
create unique index estancia_estados_uno_abierto
  on public.estancia_estados (estancia_id) where hasta is null;
create index estancia_estados_estancia on public.estancia_estados (estancia_id, secuencia);
create index estancia_estados_servicio on public.estancia_estados (servicio_id, estado, desde);

-- ── Evidencia de cada egreso deshecho (H-11): solo inserción, por función ──────
create table public.estancia_egresos_deshechos (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  estancia_id uuid not null references public.estancias (id),
  egreso_en timestamptz not null,
  egreso_tipo public.tipo_egreso not null,
  deshecho_en timestamptz not null default now(),
  despues_del_corte boolean not null,
  motivo text check (length(motivo) <= 500),
  sesion_id uuid,
  personal_declarado_id uuid references public.personal (id),
  check (not despues_del_corte or coalesce(length(trim(motivo)), 0) > 0)
);

create index estancia_egresos_deshechos_estancia on public.estancia_egresos_deshechos (estancia_id);

-- ── cirugias: entidad única con ciclo de vida (MODELO §5); la opera el equipo B ──
alter table public.cat_procedimientos
  add constraint cat_procedimientos_id_servicio_unico unique (id, servicio_id);

create table public.cirugias (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  -- Solicitud
  paciente_id uuid not null,
  estancia_id uuid,  -- nula en consulta externa hasta que ingresa
  origen public.origen_cirugia not null,
  solicitada_en timestamptz not null default now(),
  solicitante_id uuid,
  diagnostico_cie10 text references public.cat_diagnosticos (cie10),
  diagnostico_texto text check (length(diagnostico_texto) <= 500),
  procedimiento_planeado_id uuid,
  procedimiento_planeado_texto text check (length(procedimiento_planeado_texto) <= 300),
  requiere_material boolean not null default false,
  valoracion_preop public.valoracion_preop,
  prioridad_solicitada boolean not null default false,
  prioridad_calculada integer not null default 0,
  prioridad_manual integer,
  -- Estado
  estado public.estado_cirugia not null default 'en_cola',
  -- Programación vigente en cirugia_programaciones (tabla del equipo B). Sin llave foránea
  -- a propósito: la agrega B cuando cree esa tabla, para no acoplar la forma del núcleo.
  programacion_actual_id uuid,
  veces_suspendida smallint not null default 0 check (veces_suspendida >= 0),
  -- Cierre
  cerrada_en timestamptz,
  cerrada_por uuid,
  fue_la_planeada boolean,
  procedimiento_realizado_id uuid,
  procedimiento_realizado_texto text check (length(procedimiento_realizado_texto) <= 300),
  sangrado public.sangrado_cirugia,
  sangrado_ml integer check (sangrado_ml between 0 and 20000),
  paciente_estable boolean,
  entrada_quirofano timestamptz,
  salida_quirofano timestamptz,
  modalidad public.modalidad_cirugia,
  consumo_por_enfermeria boolean not null default false,
  notas text check (length(notas) <= 2000),
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (paciente_id, unidad_id) references public.pacientes (id, unidad_id),
  -- La estancia, si hay, es de la misma persona y del mismo servicio.
  foreign key (estancia_id, paciente_id, servicio_id)
    references public.estancias (id, paciente_id, servicio_id),
  foreign key (solicitante_id, servicio_id) references public.personal (id, servicio_id),
  foreign key (cerrada_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (procedimiento_planeado_id, servicio_id)
    references public.cat_procedimientos (id, servicio_id),
  foreign key (procedimiento_realizado_id, servicio_id)
    references public.cat_procedimientos (id, servicio_id),
  unique (id, paciente_id),
  check (origen <> 'piso' or estancia_id is not null),
  check (cerrada_en is null or estado = 'realizada'),
  check (salida_quirofano is null or entrada_quirofano is null or salida_quirofano >= entrada_quirofano),
  check (programacion_actual_id is null or estado = 'programada')
);

create index cirugias_estado on public.cirugias (servicio_id, estado);
create index cirugias_paciente on public.cirugias (paciente_id);
create index cirugias_estancia on public.cirugias (estancia_id) where estancia_id is not null;

-- ── incapacidades (H-39): la escribe B, la explota C ───────────────────────────
create table public.incapacidades (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  paciente_id uuid not null,
  cirugia_id uuid,
  tipo public.tipo_incapacidad not null,
  inicio date not null check (inicio >= date '2000-01-01'),
  capturada_por uuid,
  cerrada_en timestamptz,
  motivo_cierre text check (length(motivo_cierre) <= 300),
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (paciente_id, unidad_id) references public.pacientes (id, unidad_id),
  foreign key (cirugia_id, paciente_id) references public.cirugias (id, paciente_id),
  foreign key (capturada_por, servicio_id) references public.personal (id, servicio_id),
  check (motivo_cierre is null or cerrada_en is not null),
  check (cerrada_en is null or app.fecha_merida(cerrada_en) >= inicio)
);

create index incapacidades_abiertas on public.incapacidades (servicio_id, inicio) where cerrada_en is null;
create index incapacidades_paciente on public.incapacidades (paciente_id);

-- ── Disparadores ───────────────────────────────────────────────────────────────
create trigger tocar before update on public.pacientes
  for each row execute function app.tocar_fila();
create trigger tocar before update on public.estancias
  for each row execute function app.tocar_fila();
create trigger tocar before update on public.cirugias
  for each row execute function app.tocar_fila();
create trigger tocar before update on public.incapacidades
  for each row execute function app.tocar_fila();
create trigger inmutable before update or delete on public.estancia_egresos_deshechos
  for each row execute function app.impedir_cambios();

-- Antes de escribir la estancia: sellos de estado y de gravedad; sin cambios de estado ni de
-- paciente/servicio una vez egresada o creada.
create or replace function app.estancia_antes() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.estado_desde := new.ingreso_en;
    new.grave_desde := case when new.grave then new.ingreso_en end;
    return new;
  end if;
  if (new.paciente_id, new.servicio_id, new.unidad_id, new.clave_idempotencia)
     is distinct from (old.paciente_id, old.servicio_id, old.unidad_id, old.clave_idempotencia) then
    raise exception 'Paciente, servicio y clave de una estancia no cambian' using errcode = 'P0001';
  end if;
  if new.estado is distinct from old.estado then
    if old.egreso_en is not null or new.egreso_en is not null then
      raise exception 'Una estancia egresada no cambia de estado' using errcode = 'P0001';
    end if;
    new.estado_desde := greatest(now(), old.estado_desde);
  else
    new.estado_desde := old.estado_desde;
  end if;
  if new.grave and not old.grave then
    new.grave_desde := now();
  elsif not new.grave then
    new.grave_desde := null;
  end if;
  return new;
end $$;

-- Después: mantiene estancia_estados sin huecos ni traslapes.
create or replace function app.estancia_historial() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    insert into public.estancia_estados (unidad_id, servicio_id, estancia_id, estado, motivo, manual, desde)
    values (new.unidad_id, new.servicio_id, new.id, new.estado, new.estado_motivo, new.estado_manual,
            new.estado_desde);
    return null;
  end if;

  if new.estado is distinct from old.estado then
    update public.estancia_estados set hasta = new.estado_desde
     where estancia_id = new.id and hasta is null;
    insert into public.estancia_estados (unidad_id, servicio_id, estancia_id, estado, motivo, manual, desde)
    values (new.unidad_id, new.servicio_id, new.id, new.estado, new.estado_motivo, new.estado_manual,
            new.estado_desde);
  elsif (new.estado_motivo, new.estado_manual) is distinct from (old.estado_motivo, old.estado_manual) then
    update public.estancia_estados set motivo = new.estado_motivo, manual = new.estado_manual
     where estancia_id = new.id and hasta is null;
  end if;

  if old.egreso_en is null and new.egreso_en is not null then
    -- Egreso: el último intervalo se cierra en la hora del egreso.
    update public.estancia_estados set hasta = greatest(new.egreso_en, desde)
     where estancia_id = new.id and hasta is null;
  elsif old.egreso_en is not null and new.egreso_en is null then
    -- Egreso deshecho: el egreso no ocurrió; se reabre el último intervalo (sin hueco).
    update public.estancia_estados set hasta = null
     where id = (select id from public.estancia_estados
                  where estancia_id = new.id order by secuencia desc limit 1);
  end if;
  return null;
end $$;

create trigger estancia_antes before insert or update on public.estancias
  for each row execute function app.estancia_antes();
create trigger estancia_historial after insert or update on public.estancias
  for each row execute function app.estancia_historial();

revoke all on function app.estancia_antes() from public, anon, authenticated;
revoke all on function app.estancia_historial() from public, anon, authenticated;

-- Las identidades de cirugía e incapacidad tampoco cambian de dueño.
create or replace function app.identidad_fija() returns trigger
language plpgsql as $$
begin
  if (to_jsonb(new) ->> 'paciente_id', new.servicio_id, new.unidad_id)
     is distinct from (to_jsonb(old) ->> 'paciente_id', old.servicio_id, old.unidad_id) then
    raise exception 'Paciente, servicio y unidad de % no cambian', tg_table_name using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger identidad_fija before update on public.cirugias
  for each row execute function app.identidad_fija();
create trigger identidad_fija before update on public.incapacidades
  for each row execute function app.identidad_fija();

-- ── Días ───────────────────────────────────────────────────────────────────────
-- Días de estancia = días naturales en Mérida: fecha de egreso (o de hoy) − fecha de ingreso.
create or replace function app.dias_estancia(e public.estancias) returns integer
language sql stable parallel safe as $$
  select app.fecha_merida(coalesce(e.egreso_en, now())) - app.fecha_merida(e.ingreso_en)
$$;

create or replace function app.dias_estancia(estancia uuid) returns integer
language sql stable as $$
  select app.dias_estancia(e) from public.estancias e where e.id = estancia
$$;

-- Incapacidad: días naturales contando el día de inicio (inicio hoy = día 1), hasta hoy o
-- hasta el cierre. Nivel según los umbrales del servicio.
create view public.v_incapacidades_dias with (security_invoker = true) as
  select i.id, i.unidad_id, i.servicio_id, i.paciente_id, i.cirugia_id, i.tipo, i.inicio,
         i.cerrada_en, i.motivo_cierre,
         d.dias,
         case
           when d.dias >= (u.umbrales ->> 'incapacidad_prolongada_dias')::integer then 'prolongada'
           when d.dias >= (u.umbrales ->> 'incapacidad_aviso_2_dias')::integer then 'aviso_2'
           when d.dias >= (u.umbrales ->> 'incapacidad_aviso_1_dias')::integer then 'aviso_1'
           else 'normal'
         end as nivel,
         exists (select from public.cirugias c
                  where c.paciente_id = i.paciente_id and c.servicio_id = i.servicio_id
                    and c.estado in ('en_cola', 'programada', 'suspendida')) as en_espera_cirugia
    from public.incapacidades i
    cross join lateral (
      select app.fecha_merida(coalesce(i.cerrada_en, now())) - i.inicio + 1 as dias) d
    cross join lateral (
      select coalesce((select c.umbrales from public.configuracion_servicio c
                        where c.servicio_id = i.servicio_id), app.umbrales_de_fabrica()) as umbrales) u;

-- ── Funciones de dominio (única vía de escritura delicada) ─────────────────────
create or replace function app.exigir_captura() returns uuid
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare s uuid := app.servicio_id();
begin
  if s is null or coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    raise exception 'Sin sesión con permiso de captura' using errcode = '42501';
  end if;
  return s;
end $$;

-- Ingreso al censo: crea o reutiliza a la persona (unidad + NSS + agregado), crea la estancia
-- y detecta reingreso contra el último egreso de la persona en el mismo servicio.
-- Devuelve {estancia_id, paciente_id, resultado: creada|repetida|ya_internado,
--           reingreso_de_id, reingreso_dias}.
create or replace function app.fn_ingresar_paciente(
  p_clave_idempotencia uuid,
  p_nombre_completo text,
  p_origen public.origen_estancia,
  p_nss text default null,
  p_agregado text default null,
  p_curp text default null,
  p_sexo public.sexo_paciente default null,
  p_fecha_nacimiento date default null,
  p_edad_al_ingreso integer default null,
  p_cama text default null,
  p_ingreso_en timestamptz default null,
  p_diagnostico_cie10 text default null,
  p_diagnostico_texto text default null,
  p_comorbilidades text[] default '{}',
  p_alergias text[] default '{}',
  p_sin_alergias_conocidas boolean default false,
  p_tipo_sangre text default null,
  p_telefono text default null,
  p_anticoagulante boolean default false,
  p_anticoagulante_detalle text default null,
  p_grave boolean default false,
  p_grave_motivo text default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  v_nss text := app.normalizar_nss(p_nss);
  v_agregado text := nullif(upper(regexp_replace(coalesce(p_agregado, ''), '\s', '', 'g')), '');
  v_curp text := app.normalizar_curp(p_curp);
  v_ingreso timestamptz := coalesce(p_ingreso_en, now());
  v_nacimiento date;
  v_sexo public.sexo_paciente := p_sexo;
  v_edad integer;
  v_paciente uuid;
  v_previa record;
  v_e public.estancias;
  v_dias integer;
begin
  if p_clave_idempotencia is null then
    raise exception 'Falta la clave de idempotencia del envío' using errcode = '22023';
  end if;
  -- Misma clave al mismo tiempo: en fila.
  perform pg_advisory_xact_lock(hashtextextended('fn_ingresar_paciente:' || p_clave_idempotencia::text, 0));

  select * into v_e from public.estancias where clave_idempotencia = p_clave_idempotencia;
  if found then
    if v_e.servicio_id <> v_servicio then
      raise exception 'Clave de idempotencia ya usada' using errcode = '22023';
    end if;
    return jsonb_build_object('estancia_id', v_e.id, 'paciente_id', v_e.paciente_id,
      'resultado', 'repetida', 'reingreso_de_id', v_e.reingreso_de_id, 'reingreso_dias', v_e.reingreso_dias);
  end if;

  -- Validaciones con mensaje en español (las restricciones de tabla son la última red).
  if length(trim(coalesce(p_nombre_completo, ''))) < 3 then
    raise exception 'Falta el nombre del paciente' using errcode = '22023';
  end if;
  if v_nss is not null and not app.nss_valido(v_nss) then
    raise exception 'El NSS no es válido (revise el dígito verificador)' using errcode = '22023';
  end if;
  if v_agregado is not null and v_nss is null then
    raise exception 'El agregado requiere NSS' using errcode = '22023';
  end if;
  if v_curp is not null and not app.curp_valida(v_curp) then
    raise exception 'La CURP no es válida' using errcode = '22023';
  end if;
  if v_ingreso > now() + interval '5 minutes' then
    raise exception 'La hora de ingreso no puede ser futura' using errcode = '22023';
  end if;
  if p_grave and length(trim(coalesce(p_grave_motivo, ''))) = 0 then
    raise exception 'Un paciente grave requiere motivo' using errcode = '22023';
  end if;

  -- H-13: con CURP, fecha de nacimiento y sexo salen de ella.
  v_nacimiento := coalesce(p_fecha_nacimiento, app.curp_fecha_nacimiento(v_curp));
  if v_sexo is null and v_curp is not null then
    v_sexo := case substr(v_curp, 11, 1) when 'H' then 'M' when 'M' then 'F' end;
  end if;
  v_edad := coalesce(p_edad_al_ingreso,
    extract(year from age(app.fecha_merida(v_ingreso), v_nacimiento))::integer);
  if v_edad is null then
    raise exception 'Falta la edad (o la fecha de nacimiento o la CURP)' using errcode = '22023';
  end if;

  -- Persona: con NSS se reutiliza; sin NSS es provisional y siempre nueva.
  if v_nss is not null then
    insert into public.pacientes as p
      (unidad_id, servicio_id, nss, agregado, curp, nombre_completo, sexo, fecha_nacimiento,
       alergias, sin_alergias_conocidas, tipo_sangre, telefono, provisional)
    values (v_unidad, v_servicio, v_nss, v_agregado, v_curp, trim(p_nombre_completo), v_sexo,
            v_nacimiento, coalesce(p_alergias, '{}'), coalesce(p_sin_alergias_conocidas, false),
            p_tipo_sangre, p_telefono, false)
    on conflict (unidad_id, nss, (coalesce(agregado, '')))
      where nss is not null and fusionado_en_id is null
      do nothing
    returning p.id into v_paciente;

    if v_paciente is null then
      select p.id into v_paciente from public.pacientes p
       where p.unidad_id = v_unidad and p.nss = v_nss
         and coalesce(p.agregado, '') = coalesce(v_agregado, '') and p.fusionado_en_id is null
         for update;
      -- Lo ya registrado manda; solo se completan huecos y se suman alergias nuevas.
      update public.pacientes p set
        curp = coalesce(p.curp, v_curp),
        sexo = coalesce(p.sexo, v_sexo),
        fecha_nacimiento = coalesce(p.fecha_nacimiento, v_nacimiento),
        tipo_sangre = coalesce(p.tipo_sangre, p_tipo_sangre),
        telefono = coalesce(p.telefono, p_telefono),
        alergias = (select coalesce(array_agg(distinct a order by a), '{}')
                      from unnest(p.alergias || coalesce(p_alergias, '{}')) a),
        sin_alergias_conocidas = p.sin_alergias_conocidas and cardinality(coalesce(p_alergias, '{}')) = 0
       where p.id = v_paciente;
    end if;
  else
    insert into public.pacientes
      (unidad_id, servicio_id, curp, nombre_completo, sexo, fecha_nacimiento, alergias,
       sin_alergias_conocidas, tipo_sangre, telefono, provisional)
    values (v_unidad, v_servicio, v_curp, trim(p_nombre_completo), v_sexo, v_nacimiento,
            coalesce(p_alergias, '{}'), coalesce(p_sin_alergias_conocidas, false),
            p_tipo_sangre, p_telefono, true)
    returning id into v_paciente;
  end if;

  -- Candado sobre la persona: dos ingresos simultáneos se forman en fila y el segundo ve al primero.
  perform from public.pacientes where id = v_paciente for update;

  select * into v_e from public.estancias where paciente_id = v_paciente and egreso_en is null;
  if found then
    if v_e.servicio_id <> v_servicio then
      raise exception 'El paciente tiene una estancia activa en otro servicio' using errcode = 'P0001';
    end if;
    return jsonb_build_object('estancia_id', v_e.id, 'paciente_id', v_paciente,
      'resultado', 'ya_internado', 'reingreso_de_id', v_e.reingreso_de_id, 'reingreso_dias', v_e.reingreso_dias);
  end if;

  select e.id, e.egreso_en into v_previa
    from public.estancias e
   where e.paciente_id = v_paciente and e.servicio_id = v_servicio and e.egreso_en is not null
   order by e.egreso_en desc limit 1;
  if v_previa.id is not null then
    if v_previa.egreso_en > v_ingreso then
      raise exception 'El ingreso es anterior al último egreso del paciente' using errcode = '22023';
    end if;
    v_dias := app.fecha_merida(v_ingreso) - app.fecha_merida(v_previa.egreso_en);
  end if;

  insert into public.estancias
    (unidad_id, servicio_id, paciente_id, clave_idempotencia, cama, origen, ingreso_en,
     edad_al_ingreso, diagnostico_cie10, diagnostico_texto, comorbilidades, anticoagulante,
     anticoagulante_detalle, grave, grave_motivo, reingreso_de_id, reingreso_dias)
  values
    (v_unidad, v_servicio, v_paciente, p_clave_idempotencia, nullif(trim(p_cama), ''), p_origen,
     v_ingreso, v_edad, app.normalizar_cie10(p_diagnostico_cie10), p_diagnostico_texto,
     coalesce(p_comorbilidades, '{}'), coalesce(p_anticoagulante, false), p_anticoagulante_detalle,
     coalesce(p_grave, false), p_grave_motivo, v_previa.id, v_dias)
  returning * into v_e;

  return jsonb_build_object('estancia_id', v_e.id, 'paciente_id', v_paciente,
    'resultado', 'creada', 'reingreso_de_id', v_e.reingreso_de_id, 'reingreso_dias', v_e.reingreso_dias);
end $$;

-- Egreso (alta, defunción, traslado, alta voluntaria). Repetirlo con el mismo tipo no hace nada.
create or replace function app.fn_egresar(p_estancia uuid, p_tipo public.tipo_egreso)
returns public.estancias
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_e public.estancias;
begin
  if p_tipo is null then
    raise exception 'Falta el tipo de egreso' using errcode = '22023';
  end if;
  select * into v_e from public.estancias
   where id = p_estancia and servicio_id = v_servicio for update;
  if not found then
    raise exception 'Estancia no encontrada' using errcode = 'P0002';
  end if;
  if v_e.egreso_en is not null then
    if v_e.egreso_tipo = p_tipo then
      return v_e;
    end if;
    raise exception 'La estancia ya está egresada' using errcode = 'P0001';
  end if;
  update public.estancias set egreso_en = now(), egreso_tipo = p_tipo
   where id = p_estancia returning * into v_e;
  return v_e;
end $$;

-- Deshacer egreso (H-11): con sesión de captura hasta el siguiente corte de las 07:00 de
-- Mérida; después solo el jefe y con motivo. Queda evidencia en estancia_egresos_deshechos.
create or replace function app.fn_deshacer_egreso(p_estancia uuid, p_motivo text default null)
returns public.estancias
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_e public.estancias;
  v_despues boolean;
begin
  select * into v_e from public.estancias
   where id = p_estancia and servicio_id = v_servicio for update;
  if not found then
    raise exception 'Estancia no encontrada' using errcode = 'P0002';
  end if;
  if v_e.egreso_en is null then
    raise exception 'La estancia no está egresada' using errcode = 'P0001';
  end if;
  v_despues := app.fecha_bitacora(now()) <> app.fecha_bitacora(v_e.egreso_en);
  if v_despues and not app.es_jefe() then
    raise exception 'Pasado el corte de las 07:00 solo el jefe puede deshacer el egreso'
      using errcode = '42501';
  end if;
  if v_despues and length(trim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'Deshacer un egreso después del corte requiere motivo' using errcode = '22023';
  end if;
  perform from public.pacientes where id = v_e.paciente_id for update;
  if exists (select from public.estancias
              where paciente_id = v_e.paciente_id and egreso_en is null) then
    raise exception 'El paciente ya tiene otra estancia activa' using errcode = 'P0001';
  end if;

  insert into public.estancia_egresos_deshechos
    (unidad_id, servicio_id, estancia_id, egreso_en, egreso_tipo, despues_del_corte, motivo,
     sesion_id, personal_declarado_id)
  values (v_e.unidad_id, v_e.servicio_id, v_e.id, v_e.egreso_en, v_e.egreso_tipo, v_despues,
          nullif(trim(p_motivo), ''), auth.uid(), app.personal_declarado());

  update public.estancias set egreso_en = null, egreso_tipo = null
   where id = p_estancia returning * into v_e;
  return v_e;
end $$;

revoke all on function app.exigir_captura() from public, anon;
grant execute on function app.exigir_captura() to authenticated, service_role;
revoke all on function app.fn_ingresar_paciente(uuid, text, public.origen_estancia, text, text, text,
  public.sexo_paciente, date, integer, text, timestamptz, text, text, text[], text[], boolean, text,
  text, boolean, text, boolean, text) from public, anon;
grant execute on function app.fn_ingresar_paciente(uuid, text, public.origen_estancia, text, text, text,
  public.sexo_paciente, date, integer, text, timestamptz, text, text, text[], text[], boolean, text,
  text, boolean, text, boolean, text) to authenticated;
revoke all on function app.fn_egresar(uuid, public.tipo_egreso) from public, anon;
grant execute on function app.fn_egresar(uuid, public.tipo_egreso) to authenticated;
revoke all on function app.fn_deshacer_egreso(uuid, text) from public, anon;
grant execute on function app.fn_deshacer_egreso(uuid, text) to authenticated;

-- ── RLS ────────────────────────────────────────────────────────────────────────
alter table public.pacientes enable row level security;
alter table public.estancias enable row level security;
alter table public.estancia_estados enable row level security;
alter table public.estancia_egresos_deshechos enable row level security;
alter table public.cirugias enable row level security;
alter table public.incapacidades enable row level security;
alter table public.pacientes force row level security;
alter table public.estancias force row level security;
alter table public.estancia_estados force row level security;
alter table public.estancia_egresos_deshechos force row level security;
alter table public.cirugias force row level security;
alter table public.incapacidades force row level security;

revoke all on public.pacientes, public.estancias, public.estancia_estados,
  public.estancia_egresos_deshechos, public.cirugias, public.incapacidades,
  public.v_incapacidades_dias
  from anon, authenticated;

-- Grants por columna: nunca servicio_id, unidad_id, paciente_id, egreso_* ni columnas que
-- mantienen disparadores o funciones (version, estados derivados, sellos, fusión).
grant select on public.pacientes to authenticated;
grant insert (unidad_id, servicio_id, nss, agregado, curp, nombre_completo, sexo, fecha_nacimiento,
              alergias, sin_alergias_conocidas, tipo_sangre, telefono, provisional)
  on public.pacientes to authenticated;
grant update (nss, agregado, curp, nombre_completo, sexo, fecha_nacimiento, alergias,
              sin_alergias_conocidas, tipo_sangre, telefono, provisional)
  on public.pacientes to authenticated;

-- Estancias: alta solo por app.fn_ingresar_paciente; egreso solo por sus funciones.
-- hb_ultima la mantiene el disparador de laboratorios (equipo A).
grant select on public.estancias to authenticated;
grant update (cama, diagnostico_cie10, diagnostico_texto, comorbilidades, anticoagulante,
              anticoagulante_detalle, grave, grave_motivo, estado, estado_motivo, estado_manual)
  on public.estancias to authenticated;

grant select on public.estancia_estados to authenticated;
grant select on public.estancia_egresos_deshechos to authenticated;

-- Cirugías: estado, programación, prioridad calculada/manual y cerrada_en van por funciones
-- del equipo B.
grant select on public.cirugias to authenticated;
grant insert (unidad_id, servicio_id, paciente_id, estancia_id, origen, solicitante_id,
              diagnostico_cie10, diagnostico_texto, procedimiento_planeado_id,
              procedimiento_planeado_texto, requiere_material, valoracion_preop,
              prioridad_solicitada, notas)
  on public.cirugias to authenticated;
grant update (estancia_id, diagnostico_cie10, diagnostico_texto, procedimiento_planeado_id,
              procedimiento_planeado_texto, requiere_material, valoracion_preop,
              prioridad_solicitada, cerrada_por, fue_la_planeada, procedimiento_realizado_id,
              procedimiento_realizado_texto, sangrado, sangrado_ml, paciente_estable,
              entrada_quirofano, salida_quirofano, modalidad, consumo_por_enfermeria, notas)
  on public.cirugias to authenticated;

grant select on public.incapacidades to authenticated;
grant insert (unidad_id, servicio_id, paciente_id, cirugia_id, tipo, inicio, capturada_por)
  on public.incapacidades to authenticated;
grant update (cirugia_id, tipo, inicio, cerrada_en, motivo_cierre) on public.incapacidades to authenticated;
grant select on public.v_incapacidades_dias to authenticated;

-- pacientes: de la unidad; se ven desde el servicio que los registró o desde el que los tiene
-- en una estancia o cirugía. Captura (jefe, personal) y lectura de quirófano.
create policy pacientes_leer on public.pacientes for select to authenticated
  using (unidad_id = (select app.unidad_id())
         and (select app.ambito()) in ('jefe', 'personal', 'quirofano')
         and (servicio_id = (select app.servicio_id())
              or exists (select from public.estancias e
                          where e.paciente_id = pacientes.id and e.servicio_id = (select app.servicio_id()))
              or exists (select from public.cirugias c
                          where c.paciente_id = pacientes.id and c.servicio_id = (select app.servicio_id()))));
create policy pacientes_alta on public.pacientes for insert to authenticated
  with check (unidad_id = (select app.unidad_id()) and servicio_id = (select app.servicio_id())
              and (select app.ambito()) in ('jefe', 'personal'));
create policy pacientes_editar on public.pacientes for update to authenticated
  using (unidad_id = (select app.unidad_id())
         and (select app.ambito()) in ('jefe', 'personal')
         and (servicio_id = (select app.servicio_id())
              or exists (select from public.estancias e
                          where e.paciente_id = pacientes.id and e.servicio_id = (select app.servicio_id()))
              or exists (select from public.cirugias c
                          where c.paciente_id = pacientes.id and c.servicio_id = (select app.servicio_id()))))
  with check (unidad_id = (select app.unidad_id()));

-- estancias: del servicio; se editan solo las activas.
create policy estancias_leer on public.estancias for select to authenticated
  using (servicio_id = (select app.servicio_id())
         and (select app.ambito()) in ('jefe', 'personal', 'quirofano'));
create policy estancias_editar on public.estancias for update to authenticated
  using (servicio_id = (select app.servicio_id()) and egreso_en is null
         and (select app.ambito()) in ('jefe', 'personal'))
  with check (servicio_id = (select app.servicio_id()));

create policy estancia_estados_leer on public.estancia_estados for select to authenticated
  using (servicio_id = (select app.servicio_id())
         and (select app.ambito()) in ('jefe', 'personal', 'quirofano'));
create policy estancia_egresos_deshechos_leer on public.estancia_egresos_deshechos for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));

create policy cirugias_leer on public.cirugias for select to authenticated
  using (servicio_id = (select app.servicio_id())
         and (select app.ambito()) in ('jefe', 'personal', 'quirofano'));
create policy cirugias_solicitar on public.cirugias for insert to authenticated
  with check (servicio_id = (select app.servicio_id()) and unidad_id = (select app.unidad_id())
              and (select app.ambito()) in ('jefe', 'personal'));
create policy cirugias_editar on public.cirugias for update to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'))
  with check (servicio_id = (select app.servicio_id()));

-- incapacidades: el personal captura y consulta; cerrar o corregir es del jefe.
create policy incapacidades_leer on public.incapacidades for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));
create policy incapacidades_alta on public.incapacidades for insert to authenticated
  with check (servicio_id = (select app.servicio_id()) and unidad_id = (select app.unidad_id())
              and (select app.ambito()) in ('jefe', 'personal'));
create policy incapacidades_editar_jefe on public.incapacidades for update to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.es_jefe()))
  with check (servicio_id = (select app.servicio_id()));
