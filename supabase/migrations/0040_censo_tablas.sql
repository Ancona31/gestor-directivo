-- Censo (equipo A, capa de servidor): tablas propias del censo según
-- docs/especificacion/censo.md (manda) y MODELO-DE-DATOS §4.
--
--   laboratorios               §6: valores con fecha; solo referencia, nunca bloquean.
--   valoraciones               §7: VPO (medicina interna) y VPA (preanestésica), separadas.
--   pendientes                 §7: automáticos por regla, manuales rápidos y encadenados.
--   pendiente_actualizaciones  §7: "actualización diaria" del paciente a cargo de otro servicio.
--   salidas_operado            §12: alta / prealta / en evolución marcada desde "Cirugías realizadas".
--   estancias.impedimentos     §4: TCE sin resolver y derrame pleural impiden programar.
--
-- Escritura: SOLO por las funciones app.fn_* de 0042 (security definer, search_path fijo, que
-- validan servicio y ámbito de captura). La app no tiene INSERT/UPDATE directo sobre estas
-- tablas, y nadie tiene DELETE: lo que "se quita" se anula (anulado_en) o se cancela.
-- Todas se auditan con la bitácora genérica (0012) en la cadena del servicio.
--
-- Valores de configuración del censo: app.config_censo(servicio). Sale de los valores de
-- fábrica del censo (decisiones del 28-nov-2026), luego las claves equivalentes de
-- configuracion_servicio.umbrales que sí coinciden con las decisiones, y al final
-- configuracion_servicio.banderas -> 'censo' (lo que el jefe sobrescriba). No se tocan los
-- umbrales de fábrica de F0: tp_maximo_seg (12), plaquetas_minimas (100000), inr, ttpa y
-- regiones_control_hb quedaron sustituidos por las decisiones y el censo NO los lee.

-- ── Valores de fábrica del censo ───────────────────────────────────────────────
create or replace function app.censo_valores_de_fabrica() returns jsonb
language sql immutable parallel safe as $$
  select jsonb_build_object(
    'hb_baja', 10,                    -- g/dL: rojo; posquirúrgica: un solo aviso breve
    'hb_transfusion', 8,              -- g/dL posquirúrgica: "valorar transfusión"
    'tp_prolongado_seg', 15,          -- TP > 15 s en rojo (bajo no es problema)
    'plaquetas_bajas', 150000,        -- < 150,000 en rojo
    'glucosa_no_operable', 200,       -- > 200: no operable
    'edad_valoracion', 45,            -- > 45 años o comorbilidad: VPO y VPA
    'sangrado_sugiere_hb_ml', 100,    -- sangrado transquirúrgico > 100 ml: sugiere Hb
    'estancia_prolongada_dias', 7,    -- > 7 días: resaltada
    'alerta_listo_alta_dias', 1,      -- parpadeo en "listo para alta"
    'alerta_en_evolucion_dias', 3,    -- parpadeo en "en evolución"
    'cama_unica', true,               -- dos activos no comparten cama del servicio
    'actualizacion_diaria', 'aviso',  -- presión del pendiente "a cargo de otro servicio"
    'vias_sin_protocolo', '[]'::jsonb -- vías que no generan protocolo prequirúrgico automático
  )
$$;

-- Configuración vigente del censo de un servicio. Una sobrescritura solo se toma si es del mismo
-- tipo JSON que el valor de fábrica (un texto donde va un número no tumba el censo).
-- SECURITY INVOKER: lee configuracion_servicio con la RLS de quien llama.
create or replace function app.config_censo(servicio uuid) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  with c as (
    select cs.umbrales, cs.banderas from public.configuracion_servicio cs
     where cs.servicio_id = config_censo.servicio
  ), sobre as (
    select jsonb_strip_nulls(jsonb_build_object(
             'hb_baja', (select umbrales -> 'hb_minima_cirugia' from c),
             'hb_transfusion', (select umbrales -> 'hb_critica_posquirurgica' from c),
             'edad_valoracion', (select umbrales -> 'edad_valoracion_prequirurgica' from c),
             'estancia_prolongada_dias', (select umbrales -> 'estancia_prolongada_dias' from c),
             'alerta_listo_alta_dias', (select umbrales -> 'alerta_listo_alta_dias' from c),
             'alerta_en_evolucion_dias', (select umbrales -> 'alerta_en_evolucion_dias' from c)))
           || coalesce((select case when jsonb_typeof(banderas -> 'censo') = 'object'
                                    then banderas -> 'censo' end from c), '{}'::jsonb) as o
  )
  select jsonb_object_agg(f.key,
           case when jsonb_typeof(s.o -> f.key) = jsonb_typeof(f.value) then s.o -> f.key else f.value end)
    from jsonb_each(app.censo_valores_de_fabrica()) f cross join sobre s
$$;

-- ── Tipos ───────────────────────────────────────────────────────────────────────
create type public.contexto_laboratorio as enum ('prequirurgico', 'posquirurgico', 'control');
create type public.tipo_valoracion as enum ('vpo', 'vpa');
create type public.resultado_valoracion as enum ('apto', 'no_apto', 'condicionada');
create type public.tipo_pendiente as enum (
  -- Automáticos al ingresar (regla)
  'labs_prequirurgicos', 'ecg', 'rx_torax', 'vpo', 'vpa', 'tomar_tsh',
  -- Encadenado: "¿ya se tomaron?" tras pedir laboratorios
  'labs_tomados',
  -- Manuales rápidos
  'hb_posquirurgica', 'rx_control', 'actualizar_labs', 'donadores', 'transfundir', 'curacion',
  'envio_tercer_nivel', 'a_cargo_otro_servicio', 'otro');
create type public.estado_pendiente as enum ('abierto', 'resuelto', 'cancelado');
create type public.origen_pendiente as enum ('regla', 'manual', 'cadena');
create type public.salida_operado as enum ('alta', 'prealta', 'en_evolucion');

-- Para llaves foráneas (estancia, servicio): la fila hija es del mismo servicio que la estancia.
alter table public.estancias add constraint estancias_id_servicio_unico unique (id, servicio_id);

-- §4: lo que impide operar además de "grave". Nunca bloquea nada: pone el semáforo en rojo.
alter table public.estancias
  add column impedimentos text[] not null default '{}',
  add constraint estancias_impedimentos
    check (impedimentos <@ array['tce_sin_resolver', 'derrame_pleural']);

-- ── laboratorios ────────────────────────────────────────────────────────────────
create table public.laboratorios (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  estancia_id uuid not null,
  cirugia_id uuid references public.cirugias (id),
  clave_idempotencia uuid unique,
  -- Orden de captura: desempata tomas con la misma hora (y transacciones con el mismo now()).
  secuencia bigint generated always as identity,
  tomado_en timestamptz not null,
  contexto public.contexto_laboratorio not null,
  hb numeric(4,1) check (hb between 0 and 30),
  tp_seg numeric(5,1) check (tp_seg between 0 and 300),
  plaquetas integer check (plaquetas between 0 and 3000000),
  glucosa numeric(6,1) check (glucosa between 0 and 3000),
  tsh numeric(7,3) check (tsh between 0 and 1000),
  capturado_por uuid,
  creado_en timestamptz not null default now(),
  anulado_en timestamptz,
  anulado_motivo text check (length(anulado_motivo) <= 300),
  version integer not null default 1,
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (capturado_por, servicio_id) references public.personal (id, servicio_id),
  check (coalesce(hb, tp_seg, plaquetas, glucosa, tsh) is not null),
  check (anulado_motivo is null or anulado_en is not null)
);
create index laboratorios_estancia on public.laboratorios (estancia_id, tomado_en desc) where anulado_en is null;

-- ── valoraciones ────────────────────────────────────────────────────────────────
create table public.valoraciones (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  estancia_id uuid not null,
  tipo public.tipo_valoracion not null,
  resultado public.resultado_valoracion not null,
  fecha date not null check (fecha >= date '2000-01-01'),
  secuencia bigint generated always as identity,
  riesgo text check (length(trim(riesgo)) between 1 and 60),
  nota text check (length(nota) <= 300),
  clave_idempotencia uuid unique,
  capturado_por uuid,
  creado_en timestamptz not null default now(),
  anulado_en timestamptz,
  anulado_motivo text check (length(anulado_motivo) <= 300),
  version integer not null default 1,
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (capturado_por, servicio_id) references public.personal (id, servicio_id),
  check (anulado_motivo is null or anulado_en is not null)
);
create index valoraciones_estancia on public.valoraciones (estancia_id, tipo, fecha desc) where anulado_en is null;

-- ── pendientes ──────────────────────────────────────────────────────────────────
-- cerrado_en / cerrado_por / cierre_nota: al resolverse o cancelarse.
-- regla_clave: las reglas son idempotentes (un pendiente de regla por estancia y clave, en
-- cualquier estado: lo resuelto o cancelado no renace). Un solo pendiente abierto por estancia
-- y tipo (salvo "otro", uno por texto): el doble toque devuelve el mismo.
create table public.pendientes (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  estancia_id uuid not null,
  tipo public.tipo_pendiente not null,
  descripcion text check (length(trim(descripcion)) between 1 and 300),
  origen public.origen_pendiente not null,
  regla_clave text check (regla_clave ~ '^[a-z0-9_]{1,40}$'),
  anterior_id uuid references public.pendientes (id),
  datos jsonb not null default '{}'::jsonb check (jsonb_typeof(datos) = 'object'),
  estado public.estado_pendiente not null default 'abierto',
  creado_en timestamptz not null default now(),
  creado_por uuid,
  cerrado_en timestamptz,
  cerrado_por uuid,
  cierre_nota text check (length(cierre_nota) <= 300),
  version integer not null default 1,
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (creado_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (cerrado_por, servicio_id) references public.personal (id, servicio_id),
  check ((estado = 'abierto') = (cerrado_en is null)),
  check (cierre_nota is null or estado <> 'abierto'),
  check ((origen = 'regla') = (regla_clave is not null)),
  check ((origen = 'cadena') = (anterior_id is not null)),
  check (tipo not in ('otro', 'a_cargo_otro_servicio') or descripcion is not null)
);
create unique index pendientes_regla on public.pendientes (estancia_id, regla_clave) where regla_clave is not null;
create unique index pendientes_uno_abierto on public.pendientes (estancia_id, tipo)
  where estado = 'abierto' and tipo <> 'otro';
create unique index pendientes_otro_abierto on public.pendientes (estancia_id, (lower(trim(descripcion))))
  where estado = 'abierto' and tipo = 'otro';
create index pendientes_abiertos on public.pendientes (servicio_id, estancia_id) where estado = 'abierto';

-- ── Actualización diaria del paciente a cargo de otro servicio (§7) ─────────────
-- Inmutable: cada día se agrega una nueva; "actualizado hoy" = hay una en la bitácora en curso.
create table public.pendiente_actualizaciones (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  pendiente_id uuid not null references public.pendientes (id),
  estancia_id uuid not null,
  secuencia bigint generated always as identity,
  fecha_bitacora date not null,
  texto text not null check (length(trim(texto)) between 1 and 1000),
  clave_idempotencia uuid unique,
  creado_en timestamptz not null default now(),
  creado_por uuid,
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (creado_por, servicio_id) references public.personal (id, servicio_id)
);
create index pendiente_actualizaciones_pendiente
  on public.pendiente_actualizaciones (pendiente_id, secuencia desc);

-- ── Salida del operado (§12) ─────────────────────────────────────────────────────
-- Inmutable: corregir es registrar otra; vale la más reciente de cada cirugía.
create table public.salidas_operado (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  estancia_id uuid not null,
  cirugia_id uuid not null references public.cirugias (id),
  secuencia bigint generated always as identity,
  salida public.salida_operado not null,
  motivo text check (length(trim(motivo)) between 1 and 300),
  creado_en timestamptz not null default now(),
  creado_por uuid,
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (creado_por, servicio_id) references public.personal (id, servicio_id)
);
create index salidas_operado_cirugia on public.salidas_operado (cirugia_id, secuencia desc);
create index salidas_operado_estancia on public.salidas_operado (estancia_id, secuencia desc);

-- ── Disparadores de forma ───────────────────────────────────────────────────────
create trigger tocar before update on public.laboratorios
  for each row execute function app.tocar_fila();
create trigger tocar before update on public.valoraciones
  for each row execute function app.tocar_fila();
create trigger tocar before update on public.pendientes
  for each row execute function app.tocar_fila();
create trigger inmutable before update or delete on public.pendiente_actualizaciones
  for each row execute function app.impedir_cambios();
create trigger inmutable before update or delete on public.salidas_operado
  for each row execute function app.impedir_cambios();

-- Lo capturado no cambia de dueño ni de valor: solo se anula (laboratorios, valoraciones) o se
-- cierra (pendientes). Las funciones de 0042 son la única vía; esto es la última red.
create or replace function app.censo_fila_fija() returns trigger
language plpgsql as $$
declare
  libres text[] := case tg_table_name
    when 'pendientes' then array['estado', 'cerrado_en', 'cerrado_por', 'cierre_nota', 'datos', 'version', 'actualizado_en']
    else array['anulado_en', 'anulado_motivo', 'version', 'actualizado_en'] end;
begin
  if (to_jsonb(new) - libres) is distinct from (to_jsonb(old) - libres) then
    raise exception 'Lo capturado en % no se edita: se anula y se captura de nuevo', tg_table_name
      using errcode = 'P0001';
  end if;
  if tg_table_name = 'pendientes' then
    if to_jsonb(old) ->> 'estado' <> 'abierto' and to_jsonb(new) -> 'estado' is distinct from to_jsonb(old) -> 'estado' then
      raise exception 'Un pendiente cerrado no se reabre' using errcode = 'P0001';
    end if;
  elsif to_jsonb(old) -> 'anulado_en' <> 'null'::jsonb
     and (to_jsonb(new) -> 'anulado_en', to_jsonb(new) -> 'anulado_motivo')
         is distinct from (to_jsonb(old) -> 'anulado_en', to_jsonb(old) -> 'anulado_motivo') then
    raise exception 'Una anulación no se deshace' using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger fila_fija before update on public.laboratorios
  for each row execute function app.censo_fila_fija();
create trigger fila_fija before update on public.valoraciones
  for each row execute function app.censo_fila_fija();
create trigger fila_fija before update on public.pendientes
  for each row execute function app.censo_fila_fija();

-- ── RLS ─────────────────────────────────────────────────────────────────────────
alter table public.laboratorios enable row level security;
alter table public.valoraciones enable row level security;
alter table public.pendientes enable row level security;
alter table public.pendiente_actualizaciones enable row level security;
alter table public.salidas_operado enable row level security;
alter table public.laboratorios force row level security;
alter table public.valoraciones force row level security;
alter table public.pendientes force row level security;
alter table public.pendiente_actualizaciones force row level security;
alter table public.salidas_operado force row level security;

revoke all on public.laboratorios, public.valoraciones, public.pendientes,
  public.pendiente_actualizaciones, public.salidas_operado from anon, authenticated;
-- Solo lectura directa; toda escritura por función.
grant select on public.laboratorios, public.valoraciones, public.pendientes,
  public.pendiente_actualizaciones, public.salidas_operado to authenticated;

-- Laboratorios y valoraciones: también quirófano (los consulta el día de la cirugía).
create policy laboratorios_leer on public.laboratorios for select to authenticated
  using (servicio_id = (select app.servicio_id())
         and (select app.ambito()) in ('jefe', 'personal', 'quirofano'));
create policy valoraciones_leer on public.valoraciones for select to authenticated
  using (servicio_id = (select app.servicio_id())
         and (select app.ambito()) in ('jefe', 'personal', 'quirofano'));
-- Pendientes y su seguimiento: solo captura (jefe y personal).
create policy pendientes_leer on public.pendientes for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));
create policy pendiente_actualizaciones_leer on public.pendiente_actualizaciones for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));
create policy salidas_operado_leer on public.salidas_operado for select to authenticated
  using (servicio_id = (select app.servicio_id())
         and (select app.ambito()) in ('jefe', 'personal', 'quirofano'));

-- ── Auditoría ───────────────────────────────────────────────────────────────────
-- version: la sube app.tocar_fila (ver 0014). estancias.impedimentos entra sola (el disparador
-- de estancias registra toda columna no excluida).
call auditoria.activar('public.laboratorios', '{version}');
call auditoria.activar('public.valoraciones', '{version}');
call auditoria.activar('public.pendientes', '{version}');
call auditoria.activar('public.pendiente_actualizaciones');
call auditoria.activar('public.salidas_operado');

-- ── Ejecución ───────────────────────────────────────────────────────────────────
grant execute on function app.censo_valores_de_fabrica() to authenticated, service_role;
grant execute on function app.config_censo(uuid) to authenticated, service_role;
-- app.censo_fila_fija: disparador, sin grant.
