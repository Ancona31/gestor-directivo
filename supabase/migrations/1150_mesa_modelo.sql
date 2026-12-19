-- 1150 · Mesa de la colegiada (P0): el modelo de bloques.
-- (scratchpad mesa-decisiones.md §4 y mesa-plan.md §2–§3; reemplaza para la colegiada el tablero por
-- horas: la junta acomoda cirugías en ESPACIOS numerados de cada turno y la hora se calcula sola.)
--
--  · programaciones_quirofano sigue siendo la verdad (inicio/fin reales, regla de oro, Piso y «Mi
--    servicio» intactos). Gana su lugar en la mesa: espacio, turno_completo, hora_fija, origen,
--    autorizacion, aceptacion y forzada. Un índice único vivo (unidad, sala, fecha, turno, espacio)
--    hace que «el primero gana».
--  · Compatibilidad: lo vivo con turno recibe hora_fija = true, origen 'mi_servicio' y su espacio
--    por orden de inicio (ninguna hora se mueve). El disparador mesa_espacio_de_mi_servicio hace lo
--    mismo con lo que escriba «Mi servicio» (o cualquier camino viejo) sin la marca de la mesa
--    (app.mesa_escribe = '1', solo la ponen las funciones de la mesa dentro de su transacción).
--  · Horarios por hospital (mesa_horarios, sala nula) con herencia a la sala («horario propio»);
--    sin filas, los de fábrica (en código SQL). Reglas por unidad en quirofano_unidad.
--  · Icono y «responde compromisos» por servicio del hospital; la abreviatura admite «TyO».
--  · Tablas nuevas chicas: mesa_bloqueos (lugar viejo de un movimiento por autorizar),
--    mesa_cirugia_datos (palomitas, donadores, duración, adelantada, subida a la colegiada),
--    mesa_peticiones («Pedir este lugar»), mesa_registro (bitácora inmutable para acta y oficial) y
--    mesa_impresiones (programación oficial).
--  · Columnas nuevas en compromisos (general), asistencias (origen, entro_en) y solicitudes de cambio
--    (mesa, tipos apartar/liberar, motivo opcional en las de la mesa).
--
-- Varias unidades: unidad y servicio obligatorios con llave compuesta; RLS activa y forzada con
-- lectura de la unidad de Quirófano para quien ve la colegiada; nadie escribe directo (todo por las
-- funciones de 1151–1156); nada se borra; todo único incluye la unidad.

-- ── 1. Tipos y reglas por unidad ───────────────────────────────────────────────
create type public.jornada_quirofano as enum ('entre_semana', 'acumulada');

alter table public.quirofano_unidad
  add column espacios_por_turno smallint not null default 2 check (espacios_por_turno between 1 and 6),
  add column extra_si_sobran_min smallint not null default 180 check (extra_si_sobran_min between 0 and 720);

-- ── 2. Servicios del hospital: icono, apoyo y abreviatura relajada ─────────────
alter table public.servicios_hospital
  add column icono text check (icono is null or icono ~ '^[a-z0-9-]{1,40}$'),
  add column responde_compromisos boolean not null default false;

-- «TyO»: mayúscula inicial y hasta tres letras más; única sin distinguir mayúsculas.
alter table public.servicios_hospital drop constraint servicios_hospital_abreviatura_check;
alter table public.servicios_hospital
  add constraint servicios_hospital_abreviatura_check check (abreviatura ~ '^[A-Z][A-Za-z]{1,3}$');
drop index public.servicios_hospital_abreviatura;
create unique index servicios_hospital_abreviatura on public.servicios_hospital (unidad_id, upper(abreviatura))
  where quitado_en is null;

-- Icono de fábrica por abreviatura (símbolos de iconos/catalogo.ts) y servicios de apoyo que
-- responden compromisos. Pura.
create or replace function app.mesa_icono_de_fabrica(p_abreviatura text) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case upper(p_abreviatura)
    when 'ORT' then 'fractura' when 'TYO' then 'fractura' when 'CG' then 'bisturi' when 'GIN' then 'utero'
    when 'URO' then 'rinon' when 'OFT' then 'ojo' when 'ORL' then 'oido' when 'ANG' then 'arteria'
    when 'NCX' then 'cerebro' when 'CPR' then 'llama' when 'CPED' then 'nino' when 'MAX' then 'mandibula'
    when 'ONC' then 'liston' when 'CPX' then 'colon' when 'CTX' then 'cardiotorax' when 'END' then 'laparoscopio'
    when 'ANE' then 'jeringa' when 'ENF' then 'estetoscopio' when 'CEYE' then 'instrumental' when 'BS' then 'bolsa'
    when 'ALM' then 'paquete' when 'UTI' then 'cama' when 'UCI' then 'cama' when 'LAB' then 'tubo'
    when 'IMG' then 'rayosx' when 'FAR' then 'cruz'
  end
$$;
revoke all on function app.mesa_icono_de_fabrica(text) from public, anon, authenticated, service_role;

update public.servicios_hospital
   set icono = app.mesa_icono_de_fabrica(abreviatura),
       responde_compromisos = upper(abreviatura) in ('ANE', 'CEYE', 'BS', 'ALM', 'UTI', 'LAB', 'IMG')
 where icono is null;

-- Lo que siembra el quirófano de fábrica también trae su icono (lo nuevo nace con icono y apoyo).
create or replace function app.mesa_servicio_de_fabrica() returns trigger
language plpgsql set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.icono is null then
    new.icono := app.mesa_icono_de_fabrica(new.abreviatura);
  end if;
  if tg_op = 'INSERT' and new.de_fabrica then
    new.responde_compromisos := upper(new.abreviatura) in ('ANE', 'CEYE', 'BS', 'ALM', 'UTI', 'LAB', 'IMG');
  end if;
  return new;
end $$;
revoke all on function app.mesa_servicio_de_fabrica() from public, anon, authenticated, service_role;
create trigger mesa_icono before insert on public.servicios_hospital
  for each row execute function app.mesa_servicio_de_fabrica();

-- ── 3. Horarios de la mesa ─────────────────────────────────────────────────────
create table public.mesa_horarios (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  -- El anfitrión del Quirófano de la unidad (dueño del registro).
  servicio_id uuid not null,
  -- Nulo: el del hospital; una sala: su «horario propio» (manda sobre el del hospital).
  sala_id uuid,
  jornada public.jornada_quirofano not null,
  turno public.turno_quirurgico not null,
  papel_inicio time not null check (papel_inicio = date_trunc('minute', papel_inicio)),
  papel_fin time not null check (papel_fin = date_trunc('minute', papel_fin)),
  primera time not null check (primera = date_trunc('minute', primera)),
  fin_aprovechable time not null check (fin_aprovechable = date_trunc('minute', fin_aprovechable)),
  segundo_no_antes time not null check (segundo_no_antes = date_trunc('minute', segundo_no_antes)),
  -- «Volver a heredar» (sala) o reemplazado por uno nuevo.
  anulado_en timestamptz,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check (papel_inicio <> papel_fin),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (sala_id, unidad_id) references public.salas (id, unidad_id),
  unique (id, unidad_id)
);
comment on table public.mesa_horarios is
  'Horario de la mesa de la colegiada (1150) por jornada y turno: el del hospital (sala nula) y el propio de una sala. Sin filas: el de fábrica. Nunca se borra (se anula).';
create unique index mesa_horarios_vivo on public.mesa_horarios (unidad_id, sala_id, jornada, turno)
  nulls not distinct where anulado_en is null;

-- ── 4. La programación gana su lugar en la mesa ────────────────────────────────
alter table public.programaciones_quirofano
  add column espacio smallint check (espacio between 1 and 24),
  add column turno_completo boolean not null default false,
  -- La hora la puso «Mi servicio» (o un camino viejo): la mesa no la recorre.
  add column hora_fija boolean not null default false,
  add column origen text not null default 'mi_servicio'
    check (origen in ('mi_servicio', 'apartado', 'junta', 'extemporaneo')),
  add column autorizacion text check (autorizacion in ('por_autorizar', 'autorizada')),
  add column aceptacion text check (aceptacion in ('pendiente', 'aceptada', 'desacuerdo')),
  -- El moderador la puso aunque se pasa del fin aprovechable.
  add column forzada boolean not null default false,
  add constraint programaciones_espacio_con_turno check (espacio is null or turno is not null),
  add constraint programaciones_completo_es_uno check (not turno_completo or espacio = 1);
-- El primero gana: un espacio vivo por turno de cada sala.
create unique index programaciones_espacio_vivo on public.programaciones_quirofano
  (unidad_id, sala_id, fecha, turno, espacio) where liberada_en is null and espacio is not null;

-- Compatibilidad: lo vivo con turno queda con hora fija y su espacio por orden de inicio. Ninguna
-- hora cambia. (Si un turno tuviera más de 24, las sobrantes quedan sin espacio: «Fuera de turno».)
with orden as (
  select p.id, row_number() over (partition by p.unidad_id, p.sala_id, p.fecha, p.turno order by p.inicio, p.id) as n
    from public.programaciones_quirofano p
   where p.liberada_en is null and p.turno is not null
)
update public.programaciones_quirofano p
   set hora_fija = true, origen = 'mi_servicio', espacio = case when o.n <= 24 then o.n end
  from orden o
 where o.id = p.id;

-- ── 5. Tablas nuevas de la mesa ────────────────────────────────────────────────
-- Lugar viejo de un movimiento extemporáneo mientras el moderador decide: cuenta como ocupado (en
-- la suma y para el extra) y garantiza el regreso si no se autoriza.
create table public.mesa_bloqueos (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  -- El anfitrión del Quirófano de la unidad.
  servicio_id uuid not null,
  sala_id uuid not null,
  fecha date not null,
  turno public.turno_quirurgico not null,
  espacio smallint not null check (espacio between 1 and 24),
  turno_completo boolean not null default false,
  duracion_min integer not null check (duracion_min between 10 and 960),
  programacion_id uuid not null,
  solicitud_id uuid not null,
  liberado_en timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  version integer not null default 1,
  check (not turno_completo or espacio = 1),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (sala_id, unidad_id) references public.salas (id, unidad_id),
  foreign key (programacion_id, unidad_id) references public.programaciones_quirofano (id, unidad_id),
  foreign key (solicitud_id, unidad_id) references public.colegiada_solicitudes_cambio (id, unidad_id),
  unique (id, unidad_id)
);
comment on table public.mesa_bloqueos is
  'Lugar bloqueado de la mesa (1150): el espacio que deja una cirugía movida después del cierre mientras el moderador autoriza. Nunca se borra (se libera).';
create unique index mesa_bloqueos_vivo on public.mesa_bloqueos (unidad_id, sala_id, fecha, turno, espacio)
  where liberado_en is null;
create index mesa_bloqueos_fecha on public.mesa_bloqueos (unidad_id, fecha) where liberado_en is null;

-- Lo que la mesa guarda de cada cirugía de su cola (una por cirugía): palomitas de protocolo de
-- los servicios sin Piso, donadores (todas), duración preferida (Argus no la guarda), adelantada
-- por el moderador y «subida a la colegiada» (una cirugía de Argus que su jefe pone a la vista
-- del moderador; las pendientes de la colegiada ya lo están).
--   ref_tipo: 'cirugia' (Argus, consulta externa), 'estancia' (Argus, Piso), 'pendiente'
--   (colegiada_pendientes de un servicio sin Argus).
create table public.mesa_cirugia_datos (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  -- Dueño: el servicio de Argus de la cirugía o de la estancia; el anfitrión para una pendiente.
  servicio_id uuid not null,
  ref_tipo text not null check (ref_tipo in ('cirugia', 'estancia', 'pendiente')),
  ref_id uuid not null,
  servicio_hospital_id uuid not null,
  -- Solo las pendientes (servicios sin Piso): en Argus se derivan del protocolo.
  vpo boolean,
  vpa boolean,
  labs boolean,
  donadores smallint not null default 0 check (donadores between 0 and 2),
  duracion_min integer check (duracion_min between 10 and 960),
  adelantada_en timestamptz,
  adelantada_por uuid references public.personal (id),
  subida_en timestamptz,
  subida_por uuid references public.personal (id),
  actualizado_por uuid references public.personal (id),
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check (ref_tipo = 'pendiente' or num_nulls(vpo, vpa, labs) = 3),
  check ((adelantada_en is null) = (adelantada_por is null)),
  check ((subida_en is null) = (subida_por is null)),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (servicio_hospital_id, unidad_id) references public.servicios_hospital (id, unidad_id),
  unique (unidad_id, ref_tipo, ref_id),
  unique (id, unidad_id)
);
comment on table public.mesa_cirugia_datos is
  'Requisitos palomeables, donadores (donación de hemocomponentes), duración, adelantada y subida de cada cirugía de la cola de la mesa (1150). Una por cirugía; nunca se borra.';

-- «Pedir este lugar» (en la carga): un jefe pide el lugar de otro servicio para una de las suyas.
create table public.mesa_peticiones (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  -- El anfitrión del Quirófano de la unidad.
  servicio_id uuid not null,
  ciclo_id uuid not null,
  -- El lugar pedido (programación de otro servicio).
  programacion_id uuid not null,
  pide_servicio_hospital_id uuid not null,
  ref_tipo text not null check (ref_tipo in ('cirugia', 'estancia', 'pendiente')),
  ref_id uuid not null,
  duracion_min integer not null check (duracion_min between 10 and 960),
  -- A dónde pasaría la del otro (calculado al pedir; al aceptar se vuelve a calcular).
  destino jsonb check (destino is null or jsonb_typeof(destino) = 'object'),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'aceptada', 'rechazada', 'caducada')),
  pedida_por uuid not null references public.personal (id),
  pedida_en timestamptz not null default now(),
  respondida_por uuid references public.personal (id),
  respondida_en timestamptz,
  aviso text check (aviso is null or length(aviso) <= 300),
  clave_idempotencia uuid,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check ((estado = 'pendiente') = (respondida_en is null)),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (ciclo_id, unidad_id) references public.colegiada_ciclos (id, unidad_id),
  foreign key (programacion_id, unidad_id) references public.programaciones_quirofano (id, unidad_id),
  foreign key (pide_servicio_hospital_id, unidad_id) references public.servicios_hospital (id, unidad_id),
  unique (id, unidad_id)
);
comment on table public.mesa_peticiones is
  '«Pedir este lugar» de la mesa (1150): una petición pendiente por programación; caduca al iniciar la junta. Nunca se borra.';
create unique index mesa_peticiones_una on public.mesa_peticiones (unidad_id, programacion_id) where estado = 'pendiente';
create unique index mesa_peticiones_clave on public.mesa_peticiones (unidad_id, clave_idempotencia)
  where clave_idempotencia is not null;

-- Bitácora de la mesa (acta y programación oficial). Inmutable.
create table public.mesa_registro (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  -- El anfitrión del Quirófano de la unidad.
  servicio_id uuid not null,
  ciclo_id uuid,
  tipo text not null check (tipo in ('apartado', 'propuesto', 'aceptado', 'desacuerdo', 'movido', 'liberado',
                                     'turno_completo', 'forzado', 'cedio', 'no_listo_se_queda',
                                     'no_listo_cambiada', 'extemporaneo_pedido', 'autorizado', 'no_autorizado',
                                     'extemporaneo_moderador', 'presente_app', 'presente_agregado',
                                     'presente_quitado', 'alta_en_junta', 'adelantado', 'duracion', 'cerrada')),
  programacion_id uuid,
  otra_programacion_id uuid,
  servicio_hospital_id uuid,
  otro_servicio_hospital_id uuid,
  -- La fecha quirúrgica que toca (para «cambios desde la última impresión» de la semana).
  fecha date,
  texto text check (texto is null or length(texto) <= 300),
  por uuid references public.personal (id),
  en timestamptz not null default now(),
  orden bigint generated always as identity,
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (ciclo_id, unidad_id) references public.colegiada_ciclos (id, unidad_id),
  foreign key (programacion_id, unidad_id) references public.programaciones_quirofano (id, unidad_id),
  foreign key (otra_programacion_id, unidad_id) references public.programaciones_quirofano (id, unidad_id),
  foreign key (servicio_hospital_id, unidad_id) references public.servicios_hospital (id, unidad_id),
  foreign key (otro_servicio_hospital_id, unidad_id) references public.servicios_hospital (id, unidad_id)
);
comment on table public.mesa_registro is
  'Registro de la mesa de la colegiada (1150): quién apartó, propuso, aceptó, cedió, autorizó… Fuente del acta y de los cambios de la programación oficial. Inmutable.';
create index mesa_registro_ciclo on public.mesa_registro (unidad_id, ciclo_id, orden);
create index mesa_registro_fecha on public.mesa_registro (unidad_id, fecha, orden);
create trigger inmutable before update or delete on public.mesa_registro
  for each row execute function app.impedir_cambios();

-- Impresiones de la programación oficial (una semana): «Última impresión … N cambios desde».
create table public.mesa_impresiones (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  -- El anfitrión del Quirófano de la unidad.
  servicio_id uuid not null,
  semana date not null check (extract(isodow from semana) = 1),
  ciclo_id uuid,
  impresa_por uuid not null references public.personal (id),
  impresa_en timestamptz not null default now(),
  -- El último renglón del registro de esa semana que ya cubre (lo posterior son «cambios desde»).
  registro_hasta bigint not null,
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (ciclo_id, unidad_id) references public.colegiada_ciclos (id, unidad_id),
  unique (id, unidad_id)
);
comment on table public.mesa_impresiones is
  'Impresiones de la programación oficial de la mesa (1150), por semana. Inmutable.';
create index mesa_impresiones_semana on public.mesa_impresiones (unidad_id, semana, impresa_en);
create trigger inmutable before update or delete on public.mesa_impresiones
  for each row execute function app.impedir_cambios();

-- ── 6. Columnas nuevas de la junta ─────────────────────────────────────────────
-- Compromiso «General» (sin cirugía): la regla nueva (ligado salvo general; responsable de apoyo)
-- la aplica app.fn_mesa_guardar_compromiso; las filas viejas y app.fn_guardar_compromiso siguen igual.
alter table public.colegiada_compromisos add column general boolean not null default false;

-- Cómo se registró el presente: solo al entrar a la mesa (app), el moderador o alta en la junta.
alter table public.colegiada_asistencias
  add column origen text not null default 'moderador' check (origen in ('app', 'moderador', 'alta_en_junta')),
  add column entro_en timestamptz;

-- Solicitudes extemporáneas de la mesa: apartar, mover o liberar después del cierre; sin motivo.
alter table public.colegiada_solicitudes_cambio
  add column mesa boolean not null default false,
  alter column motivo drop not null;
alter table public.colegiada_solicitudes_cambio drop constraint colegiada_solicitudes_cambio_tipo_check;
alter table public.colegiada_solicitudes_cambio
  add constraint colegiada_solicitudes_cambio_tipo_check
    check (tipo in ('mover', 'cancelar', 'agregar', 'apartar', 'liberar')),
  add constraint colegiada_solicitudes_motivo check (mesa or motivo is not null),
  add constraint colegiada_solicitudes_mesa_tipos check (mesa = (tipo in ('apartar', 'liberar')) or (mesa and tipo = 'mover'));

-- ── 7. Disparadores, RLS y auditoría de las tablas nuevas ──────────────────────
do $$
declare
  t text;
begin
  foreach t in array array['mesa_horarios', 'mesa_bloqueos', 'mesa_cirugia_datos', 'mesa_peticiones'] loop
    execute format('create trigger tocar before update on public.%I for each row execute function app.tocar_fila()', t);
  end loop;
  foreach t in array array['mesa_horarios', 'mesa_bloqueos', 'mesa_cirugia_datos', 'mesa_peticiones',
                           'mesa_registro', 'mesa_impresiones'] loop
    -- Señal al tema quirofano:<unidad> (0851) y huella (abajo).
    execute format('create trigger quirofano after insert or update on public.%I
                      for each row execute function app.quirofano_avisar()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', t);
    -- Sin grant: se lee por las funciones de la mesa (1155). La política existe por si algún día se
    -- concede: nunca fuera de la unidad.
    execute format('create policy %I on public.%I for select to authenticated
                      using (unidad_id = (select app.unidad_quirofano()) and (select app.ve_colegiada()))',
                   t || '_leer', t);
    execute format('call auditoria.activar(%L)', 'public.' || t);
  end loop;
end $$;

-- Unidad, servicio y lo que identifica la fila no cambian.
create or replace function app.mesa_fila_fija() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  n jsonb := to_jsonb(new);
  o jsonb := to_jsonb(old);
begin
  if (n -> 'unidad_id', n -> 'servicio_id', n -> 'creado_en', n -> 'ref_tipo', n -> 'ref_id', n -> 'programacion_id',
      n -> 'sala_id', n -> 'fecha', n -> 'turno', n -> 'espacio')
     is distinct from (o -> 'unidad_id', o -> 'servicio_id', o -> 'creado_en', o -> 'ref_tipo', o -> 'ref_id',
                       o -> 'programacion_id', o -> 'sala_id', o -> 'fecha', o -> 'turno', o -> 'espacio')
     and tg_table_name <> 'mesa_horarios' then
    raise exception 'El registro de la mesa no cambia de hospital ni de lugar' using errcode = 'P0001';
  end if;
  if tg_table_name = 'mesa_horarios'
     and (n -> 'unidad_id', n -> 'servicio_id', n -> 'sala_id', n -> 'jornada', n -> 'turno', n -> 'creado_en')
         is distinct from (o -> 'unidad_id', o -> 'servicio_id', o -> 'sala_id', o -> 'jornada', o -> 'turno', o -> 'creado_en') then
    raise exception 'El horario no cambia de hospital, sala ni turno' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.mesa_fila_fija() from public, anon, authenticated, service_role;
do $$
declare
  t text;
begin
  foreach t in array array['mesa_horarios', 'mesa_bloqueos', 'mesa_cirugia_datos', 'mesa_peticiones'] loop
    execute format('create trigger fija before update on public.%I for each row execute function app.mesa_fila_fija()', t);
  end loop;
end $$;

-- ── 8. «Mi servicio» y los caminos viejos: hora fija con su espacio ────────────
-- Lo que se escribe en programaciones sin la marca de la mesa (app.mesa_escribe, que solo ponen
-- las funciones de la mesa con set_config local) y cambia de sala, día, turno u hora queda con hora
-- fija: conserva su espacio si sigue en el mismo turno; si llega a otro turno toma el menor espacio
-- libre (contando los bloqueos; si los base están llenos, el siguiente: un extra). Fuera de turno:
-- sin espacio. La regla de oro sigue mandando.
create or replace function app.mesa_espacio_de_mi_servicio() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if coalesce(current_setting('app.mesa_escribe', true), '') = '1' or new.liberada_en is not null then
    return new;
  end if;
  if tg_op = 'UPDATE'
     and (new.sala_id, new.fecha, new.turno, new.inicio, new.fin)
         is not distinct from (old.sala_id, old.fecha, old.turno, old.inicio, old.fin) then
    return new;
  end if;
  new.hora_fija := true;
  new.turno_completo := false;
  if new.turno is null then
    new.espacio := null;
    return new;
  end if;
  if tg_op = 'UPDATE' and old.espacio is not null
     and (new.sala_id, new.fecha, new.turno) is not distinct from (old.sala_id, old.fecha, old.turno) then
    new.espacio := old.espacio;
    return new;
  end if;
  new.espacio := (select min(e)::smallint from generate_series(1, 24) e
                   where not exists (select from public.programaciones_quirofano x
                                      where x.unidad_id = new.unidad_id and x.sala_id = new.sala_id
                                        and x.fecha = new.fecha and x.turno = new.turno and x.espacio = e
                                        and x.liberada_en is null and x.id <> new.id)
                     and not exists (select from public.mesa_bloqueos b
                                      where b.unidad_id = new.unidad_id and b.sala_id = new.sala_id
                                        and b.fecha = new.fecha and b.turno = new.turno and b.espacio = e
                                        and b.liberado_en is null));
  return new;
end $$;
revoke all on function app.mesa_espacio_de_mi_servicio() from public, anon, authenticated, service_role;
create trigger mesa_espacio before insert or update on public.programaciones_quirofano
  for each row execute function app.mesa_espacio_de_mi_servicio();

-- ── 9. La huella de Quirófano en vivo (misma firma que 1121) + la mesa ─────────
create or replace function app.quirofano_version(p_desde date, p_hasta date) returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  v_servicio uuid := case when coalesce(app.ambito(), '') in ('jefe', 'personal') then app.servicio_id() end;
begin
  if v_unidad is null then
    raise exception 'Sin acceso a Quirófano' using errcode = '42501';
  end if;
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_hasta - p_desde > 62 then
    raise exception 'Rango de fechas no válido' using errcode = '22023';
  end if;
  return md5(concat_ws('|',
    v_unidad::text, p_desde::text, p_hasta::text,
    -- Material (0850): lo del servicio de la sesión (no tiene fecha propia; es una tabla chica).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.solicitudes_material x
      where x.servicio_id = v_servicio and x.unidad_id = v_unidad),
    -- El hospital (0860): configuración de la unidad.
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.quirofano_unidad x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.quirofano_turnos x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.servicios_hospital x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.salas x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.sala_servicios_permitidos x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.sala_semana_tipo x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.sala_excepciones x
      where x.unidad_id = v_unidad and x.fecha between p_desde and p_hasta),
    -- Festivos (0870): todos los cambios de la unidad (ver 0871).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.festivos x where x.unidad_id = v_unidad),
    -- Programación (0900).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.programaciones_quirofano x
      where x.unidad_id = v_unidad and x.fecha between p_desde - 1 and p_hasta + 1),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.cola_orden x where x.servicio_id = v_servicio and x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.cirugias_otros_servicios x where x.unidad_id = v_unidad),
    -- Consulta externa (0890, 0904): las solicitudes del servicio de la sesión (la cola externa).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.solicitudes_externa x
      where x.servicio_id = v_servicio and x.unidad_id = v_unidad),
    -- Cierre y suspensión (0942): las cirugías del servicio con programación en el rango (cerrar no
    -- cambia la programación viva) y sus suspensiones (la pestaña «Suspendidas»).
    (select count(*) || '.' || coalesce(sum(hashtext(c.xmin::text)::bigint), 0)
       from public.cirugias c
      where c.servicio_id = v_servicio and c.unidad_id = v_unidad
        and exists (select from public.programaciones_quirofano p
                     where p.cirugia_id = c.id and p.servicio_id = v_servicio
                       and p.fecha between p_desde - 1 and p_hasta + 1)),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.cirugia_suspensiones x
      where x.servicio_id = v_servicio and x.unidad_id = v_unidad),
    -- Publicar (0930, Q3A; 0942 lo había dejado fuera): lo publicado y las hojas quirúrgicas impresas
    -- del servicio en el rango.
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.publicaciones_dia x
      where x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.fecha between p_desde and p_hasta),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.impresos_quirofano x
      where x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.tipo = 'hoja_quirurgica'
        and x.fecha between p_desde and p_hasta),
    -- Urgencias (0950, Q3C; 0954): las de la última semana y las que siguen sin cerrar, con el
    -- estado de su cirugía (cerrar o suspender una urgencia cambia la cirugía, no la urgencia).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text || '/' || coalesce(
              (select c.xmin::text || c.estado::text from public.cirugias c
                where c.id = x.cirugia_id and c.servicio_id = v_servicio), ''))::bigint), 0)
       from public.cirugia_urgencias x
      where x.servicio_id = v_servicio and x.unidad_id = v_unidad
        and (x.guardia >= app.hoy_de_la_unidad(v_unidad) - 8
             or exists (select from public.cirugias c
                         where c.id = x.cirugia_id and c.servicio_id = v_servicio and c.estado = 'programada'))),
    -- Colegiada (0981, Q4A; 0984): juntas, pausas y ciclos de la unidad (tablas chicas).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.colegiada_juntas x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.colegiada_pausas x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.colegiada_ciclos x where x.unidad_id = v_unidad),
    -- La junta (0985, Q4B): compromisos, asistentes, suspendidas a mano y solicitudes de cambio de la
    -- unidad (tablas chicas; se ven en el panel y en el tablero colegiado).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.colegiada_compromisos x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.colegiada_asistencias x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.colegiada_suspendidas_mano x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.colegiada_solicitudes_cambio x where x.unidad_id = v_unidad),
    -- Las pendientes de la colegiada (1121, E4K): el cajón «Mis pendientes» del tablero.
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.colegiada_pendientes x where x.unidad_id = v_unidad),
    -- La mesa de la colegiada (1150): horarios, bloqueos, requisitos, peticiones, registro e
    -- impresiones de la unidad (tablas chicas o acotadas por fecha).
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.mesa_horarios x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.mesa_bloqueos x where x.unidad_id = v_unidad and x.fecha between p_desde - 1 and p_hasta + 1),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.mesa_cirugia_datos x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.mesa_peticiones x where x.unidad_id = v_unidad and x.estado = 'pendiente'),
    (select count(*) || '.' || coalesce(max(x.orden), 0)
       from public.mesa_registro x where x.unidad_id = v_unidad),
    (select count(*) || '.' || coalesce(sum(hashtext(x.xmin::text)::bigint), 0)
       from public.mesa_impresiones x where x.unidad_id = v_unidad)));
end $$;
revoke all on function app.quirofano_version(date, date) from public, anon, authenticated, service_role;
grant execute on function app.quirofano_version(date, date) to authenticated;
