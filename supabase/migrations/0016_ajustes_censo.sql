-- Ajustes del núcleo clínico a la especificación del censo (docs/especificacion/censo.md, que
-- manda sobre plan y auditoría). Todo es aditivo o migra los datos existentes en su lugar.
--
-- 1. NSS: 10 dígitos obligatorios; el 11.º (verificador) es opcional al capturar y, si viene, se
--    valida. Se guarda SOLO la forma canónica de 10 dígitos: el verificador es un Luhn de los 10
--    (siempre se puede recalcular con app.nss_completo), así que la unicidad (unidad, NSS,
--    agregado) no puede ver como distintas la versión de 10 y la de 11 del mismo NSS. Los NSS de
--    11 ya guardados se recortan (su verificador ya se había validado).
-- 2. Agregado: [1-6][MF]AAAA(OR|ES|PE), p. ej. 1M1990OR (app.agregado_valido, igual que
--    src/lib/dominio/agregado.ts). Sexo y año de nacimiento se proponen desde él; sin edad ni fecha
--    de nacimiento, la edad propuesta es año del ingreso − año del agregado (aproximada, ±1).
--    NSS y agregado son obligatorios al ingresar; el ingreso sin afiliación (paciente provisional)
--    queda solo para el jefe, con p_sin_afiliacion => true.
-- 3. Cama opcional: nula = "en espera de asignación" (0013 ya la dejaba nula; sin índice ni check
--    que la exija).
-- 4. Vías de ingreso: posquirurgico, urgencias, otro_servicio, consulta_externa (columna
--    estancias.via_ingreso, antes origen). El reingreso se deduce (reingreso_de_id). Lo guardado
--    con las vías viejas se traduce: traslado → otro_servicio, reingreso → urgencias.
--    via_ingreso_detalle: servicio de origen y cama ajena, solo para otro_servicio.
-- 5. Estado prealta con reloj de 24 h (prealta_hasta) desde la salida de quirófano de la última
--    cirugía de la estancia, o desde que se marca; app.avanzar_prealtas() pasa las vencidas a
--    listo_para_alta (historial desde la hora en que se cumplieron las 24 h). Salir de prealta
--    cancela el reloj. Los enum se rehacen con tipos nuevos (sin ALTER TYPE ... ADD VALUE, que no
--    puede usarse en la misma transacción en que se agrega).
-- 6. Regresar estados: ya lo permitían la RLS y los grants (personal y jefe, estancia activa); el
--    disparador lo deja en el historial y la auditoría. Se prueba en 016.
-- 7. Médico tratante por rol: personal.orden_rol (solo médicos de base), puntero por servicio en
--    rol_tratante con candado de fila, ausencias en una tabla mínima ausentismos (la del equipo C,
--    con las columnas del MODELO §6, para que la extienda en lugar de crearla) y el punto de
--    extensión app.personal_ausente(personal, fecha), que C puede reemplazar.
-- 9. Campos de ingreso: comorbilidades de un catálogo corto (+ texto para "otra"), estudios de
--    imagen con que ya cuenta, y envío a tercer nivel en la estancia (indicador del censo, a lo más
--    uno vigente por internamiento, se imprime; el seguimiento lo hará un pendiente del equipo A).
-- 11. Camas censables por servicio (las fija el jefe) y app.ocupacion_servicio(servicio): la
--     vía otro_servicio no ocupa cama del servicio y se cuenta aparte.

-- ── 1–2. NSS y agregado ────────────────────────────────────────────────────────
create or replace function app.digito_verificador_nss(diez text) returns integer
language plpgsql immutable parallel safe strict as $$
declare
  suma integer := 0;
  producto integer;
begin
  if diez !~ '^[0-9]{10}$' then
    raise exception 'Se esperaban exactamente 10 dígitos' using errcode = '22023';
  end if;
  for i in 1..10 loop
    producto := substr(diez, i, 1)::integer * (case when i % 2 = 1 then 1 else 2 end);
    if producto > 9 then producto := producto - 9; end if;
    suma := suma + producto;
  end loop;
  return (10 - suma % 10) % 10;
end $$;

-- 10 dígitos canónicos, o nulo si no es un NSS válido (10 dígitos, u 11 con verificador correcto).
create or replace function app.nss_canonico(t text) returns text
language sql immutable parallel safe as $$
  select case
    when n ~ '^[0-9]{10}$' then n
    when n ~ '^[0-9]{11}$' and app.digito_verificador_nss(left(n, 10)) = substr(n, 11, 1)::integer
      then left(n, 10)
  end
    from (select app.normalizar_nss(t) as n) x
$$;

create or replace function app.nss_valido(t text) returns boolean
language sql immutable parallel safe as $$ select app.nss_canonico(t) is not null $$;

-- Los 11 dígitos (con verificador) de un NSS canónico, para mostrar o copiar a PHEDS.
create or replace function app.nss_completo(nss text) returns text
language sql immutable parallel safe strict as $$
  select nss || app.digito_verificador_nss(nss) where nss ~ '^[0-9]{10}$'
$$;

create or replace function app.normalizar_agregado(t text) returns text
language sql immutable parallel safe strict as $$
  select nullif(upper(regexp_replace(t, '[\s-]', '', 'g')), '')  -- espacios y guiones, como agregado.ts
$$;

create or replace function app.agregado_valido(t text) returns boolean
language sql immutable parallel safe as $$
  select coalesce(app.normalizar_agregado(t) ~ '^[1-6][MF](19|20)[0-9]{2}(OR|ES|PE)$', false)
$$;

create or replace function app.agregado_sexo(t text) returns public.sexo_paciente
language sql immutable parallel safe as $$
  select substr(app.normalizar_agregado(t), 2, 1)::public.sexo_paciente where app.agregado_valido(t)
$$;

create or replace function app.agregado_anio(t text) returns integer
language sql immutable parallel safe as $$
  select substr(app.normalizar_agregado(t), 3, 4)::integer where app.agregado_valido(t)
$$;

alter table public.pacientes drop constraint pacientes_nss_check;
alter table public.pacientes drop constraint pacientes_agregado_check;
update public.pacientes set nss = left(nss, 10) where length(nss) = 11;
alter table public.pacientes add constraint pacientes_nss_check check (nss ~ '^[0-9]{10}$');
-- Formato estricto y "afiliación completa" salvo provisional. NOT VALID y validación aparte: si
-- un ambiente tuviera agregados viejos fuera de formato, la migración no se cae (quedan como
-- están y las filas nuevas o editadas sí se revisan); en una base limpia queda validada.
alter table public.pacientes add constraint pacientes_agregado_check
  check (agregado is null or (agregado = app.normalizar_agregado(agregado) and app.agregado_valido(agregado))) not valid;
alter table public.pacientes add constraint pacientes_afiliacion_completa
  check (provisional or (nss is not null and agregado is not null)) not valid;
do $$
begin
  alter table public.pacientes validate constraint pacientes_agregado_check;
  alter table public.pacientes validate constraint pacientes_afiliacion_completa;
exception when check_violation then
  raise notice 'Hay pacientes con agregado fuera de formato o sin afiliación completa; se revisan al editarse';
end $$;

-- ── 4–5. Enumerados: vías de ingreso y estado con prealta ──────────────────────
-- La firma vieja del ingreso usa el tipo viejo: se reemplaza más abajo con la nueva.
drop function app.fn_ingresar_paciente(uuid, text, public.origen_estancia, text, text, text,
  public.sexo_paciente, date, integer, text, timestamptz, text, text, text[], text[], boolean, text,
  text, boolean, text, boolean, text);

create type public.via_ingreso as enum ('posquirurgico', 'urgencias', 'otro_servicio', 'consulta_externa');
alter table public.estancias rename column origen to via_ingreso;
alter table public.estancias alter column via_ingreso type public.via_ingreso using (
  case via_ingreso::text
    when 'traslado' then 'otro_servicio'
    when 'reingreso' then 'urgencias'
    else via_ingreso::text
  end)::public.via_ingreso;
drop type public.origen_estancia;

alter type public.estado_estancia rename to estado_estancia_0013;
create type public.estado_estancia as enum (
  'recien_ingresado', 'listo_para_programar', 'programado', 'en_evolucion', 'prealta',
  'listo_para_alta', 'alta_demorada');
-- Los check que comparan con constantes del tipo viejo se rehacen después.
alter table public.estancias drop constraint estancias_check7;
alter table public.estancias drop constraint estancias_check8;
alter table public.estancias alter column estado drop default;
alter table public.estancias alter column estado type public.estado_estancia
  using estado::text::public.estado_estancia;
alter table public.estancias alter column estado set default 'recien_ingresado';
alter table public.estancia_estados alter column estado type public.estado_estancia
  using estado::text::public.estado_estancia;
drop type public.estado_estancia_0013;

-- ── Columnas nuevas de la estancia ─────────────────────────────────────────────
alter table public.estancias
  add column via_ingreso_detalle text check (length(trim(via_ingreso_detalle)) between 1 and 200),
  add column prealta_hasta timestamptz,
  add column medico_tratante_id uuid,
  add column comorbilidad_otra text check (length(trim(comorbilidad_otra)) between 1 and 200),
  add column estudios_imagen text[] not null default '{}',
  add column envio_tercer_nivel boolean not null default false,
  add column envio_tercer_nivel_en timestamptz,
  add column envio_tercer_nivel_folio text check (length(trim(envio_tercer_nivel_folio)) between 1 and 60),
  add constraint estancias_medico_tratante_fk
    foreign key (medico_tratante_id, servicio_id) references public.personal (id, servicio_id),
  add constraint estancias_estado_manual
    check (estado not in ('prealta', 'listo_para_alta', 'alta_demorada') or estado_manual),
  add constraint estancias_alta_demorada_motivo
    check (estado <> 'alta_demorada' or coalesce(length(trim(estado_motivo)), 0) > 0),
  add constraint estancias_prealta_reloj check ((estado = 'prealta') = (prealta_hasta is not null)),
  add constraint estancias_via_detalle check (via_ingreso_detalle is null or via_ingreso = 'otro_servicio'),
  add constraint estancias_estudios_imagen check (estudios_imagen <@ array['radiografia', 'tac', 'rm']),
  add constraint estancias_comorbilidad_otra
    check (comorbilidad_otra is null or 'otra' = any (comorbilidades)),
  add constraint estancias_envio_tercer_nivel
    check (envio_tercer_nivel or (envio_tercer_nivel_en is null and envio_tercer_nivel_folio is null));
-- Comorbilidades de opción rápida (0013 las dejaba en texto libre): NOT VALID por lo ya guardado.
alter table public.estancias add constraint estancias_comorbilidades
  check (comorbilidades <@ array['hipertension', 'diabetes', 'tiroides', 'cardiopatia', 'otra']) not valid;
do $$
begin
  alter table public.estancias validate constraint estancias_comorbilidades;
exception when check_violation then
  raise notice 'Hay estancias con comorbilidades en texto libre; se revisan al editarse';
end $$;

create index estancias_medico_tratante on public.estancias (medico_tratante_id) where egreso_en is null;

-- Sellos de estado (0013) + reloj de prealta.
create or replace function app.estancia_antes() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.estado_desde := new.ingreso_en;
    new.grave_desde := case when new.grave then new.ingreso_en end;
    new.prealta_hasta := case when new.estado = 'prealta' then new.ingreso_en + interval '24 hours' end;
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
    if old.estado = 'prealta' and new.estado = 'listo_para_alta' and old.prealta_hasta <= now() then
      -- Cumplidas las 24 h: listo para alta desde que se cumplieron, no desde que alguien lo vio.
      new.estado_desde := greatest(old.prealta_hasta, old.estado_desde);
    else
      new.estado_desde := greatest(now(), old.estado_desde);
    end if;
    if new.estado = 'prealta' then
      new.prealta_hasta := coalesce(
        (select max(c.salida_quirofano) from public.cirugias c
          where c.estancia_id = new.id and c.estado <> 'cancelada' and c.salida_quirofano is not null),
        now()) + interval '24 hours';
    end if;
  else
    new.estado_desde := old.estado_desde;
    new.prealta_hasta := old.prealta_hasta;  -- el reloj no se edita a mano
  end if;
  if new.estado <> 'prealta' then
    new.prealta_hasta := null;  -- salir de prealta (p. ej. regresar a en evolución) cancela el reloj
  end if;
  if new.grave and not old.grave then
    new.grave_desde := now();
  elsif not new.grave then
    new.grave_desde := null;
  end if;
  return new;
end $$;

-- Prealtas con 24 h cumplidas → listo para alta. La llama una tarea programada (y el servidor);
-- el disparador deja historial e intervalo desde la hora en que se cumplieron.
create or replace function app.avanzar_prealtas() returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare n integer;
begin
  update public.estancias
     set estado = 'listo_para_alta', estado_manual = true,
         estado_motivo = 'Prealta cumplida (24 h)'
   where estado = 'prealta' and prealta_hasta <= now() and egreso_en is null;
  get diagnostics n = row_count;
  return n;
end $$;

-- ── 7. Médico tratante por rol ─────────────────────────────────────────────────
alter table public.personal add column orden_rol smallint check (orden_rol > 0);
alter table public.personal add constraint personal_orden_rol_solo_base
  check (orden_rol is null or tipo = 'medico_base');
-- Diferible: el jefe puede intercambiar dos lugares del rol en una transacción.
alter table public.personal add constraint personal_orden_rol_unico
  unique (servicio_id, orden_rol) deferrable initially immediate;

-- Ausencias del personal (tabla del equipo C según MODELO §6, aquí en su forma mínima).
create type public.tipo_ausentismo as enum ('vacaciones', 'incapacidad', 'permiso', 'comision', 'otro');
create table public.ausentismos (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  personal_id uuid not null,
  tipo public.tipo_ausentismo not null,
  desde date not null,
  hasta date not null,
  nota text check (length(nota) <= 300),
  anulado_en timestamptz,  -- sin delete: lo que se quita se anula
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (personal_id, servicio_id) references public.personal (id, servicio_id),
  check (hasta >= desde),
  -- Una ausencia vigente a la vez por persona, de cualquier tipo (MODELO §6 pedía "del mismo
  -- tipo"; el tipo enum en GiST depende de la versión de btree_gist y dos ausencias traslapadas
  -- de tipos distintos tampoco tienen sentido para el rol).
  exclude using gist (personal_id with =, daterange(desde, hasta, '[]') with &&)
    where (anulado_en is null)
);
create index ausentismos_servicio on public.ausentismos (servicio_id, desde, hasta) where anulado_en is null;
create trigger tocar before update on public.ausentismos
  for each row execute function app.tocar_fila();

-- Puntero del rol: último médico asignado por servicio. Una fila por servicio; el candado de esa
-- fila forma en fila a los ingresos simultáneos del servicio (nadie repite ni se salta).
create table public.rol_tratante (
  servicio_id uuid primary key references public.servicios (id),
  unidad_id uuid not null references public.unidades (id),
  ultimo_personal_id uuid references public.personal (id),
  ultimo_orden smallint,
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id)
);

-- Punto de extensión: ¿la persona está ausente esa fecha? El equipo C puede reemplazarla
-- (create or replace, misma firma) si agrega reglas (p. ej. guardias o comisiones parciales).
create or replace function app.personal_ausente(personal uuid, fecha date) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select from public.ausentismos a
                  where a.personal_id = personal_ausente.personal and a.anulado_en is null
                    and fecha between a.desde and a.hasta)
$$;

-- Siguiente médico del rol (activo, de base, con lugar en el rol, no ausente ese día) y avanza
-- el puntero. Nulo si no hay nadie disponible: el ingreso no se bloquea; el jefe asigna.
create or replace function app.asignar_medico_rol(servicio uuid, fecha date) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  puntero public.rol_tratante;
  elegido record;
begin
  insert into public.rol_tratante (servicio_id, unidad_id)
  select s.id, s.unidad_id from public.servicios s where s.id = servicio
  on conflict (servicio_id) do nothing;
  select * into puntero from public.rol_tratante r where r.servicio_id = servicio for update;

  select p.id, p.orden_rol into elegido
    from public.personal p
   where p.servicio_id = servicio and p.tipo = 'medico_base' and p.activo and p.orden_rol is not null
     and not app.personal_ausente(p.id, fecha)
   order by (p.orden_rol <= coalesce(puntero.ultimo_orden, 0)), p.orden_rol
   limit 1;
  if elegido.id is null then
    return null;
  end if;
  update public.rol_tratante
     set ultimo_personal_id = elegido.id, ultimo_orden = elegido.orden_rol, actualizado_en = now()
   where servicio_id = servicio;
  return elegido.id;
end $$;

-- Médico tratante válido para el servicio: de base y activo.
create or replace function app.medico_tratante_valido(medico uuid, servicio uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select from public.personal p
                  where p.id = medico and p.servicio_id = servicio and p.tipo = 'medico_base' and p.activo)
$$;

-- El jefe reasigna; el rol no se mueve.
create or replace function app.fn_reasignar_medico_tratante(p_estancia uuid, p_medico uuid)
returns public.estancias
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_e public.estancias;
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe reasigna el médico tratante' using errcode = '42501';
  end if;
  if not app.medico_tratante_valido(p_medico, v_servicio) then
    raise exception 'El médico tratante debe ser médico de base activo del servicio' using errcode = '22023';
  end if;
  update public.estancias set medico_tratante_id = p_medico
   where id = p_estancia and servicio_id = v_servicio and egreso_en is null
  returning * into v_e;
  if v_e.id is null then
    raise exception 'Estancia activa no encontrada' using errcode = 'P0002';
  end if;
  return v_e;
end $$;

-- ── 10. Ingreso ────────────────────────────────────────────────────────────────
-- Igual que 0013/0014 (idempotencia, candados persona → estancia, completar solo personas del
-- propio servicio) más: NSS canónico y agregado obligatorios (salvo excepción del jefe),
-- diagnóstico obligatorio (CIE-10 o texto), vía de ingreso, campos nuevos y médico tratante:
--   · reingreso → el médico de la estancia previa si sigue activo (no avanza el rol);
--   · consulta externa → p_medico_tratante_id, o quien ingresa si es médico de base (no avanza);
--   · demás vías → siguiente del rol (avanza el puntero).
create or replace function app.fn_ingresar_paciente(
  p_clave_idempotencia uuid,
  p_nombre_completo text,
  p_via_ingreso public.via_ingreso,
  p_nss text default null,
  p_agregado text default null,
  p_diagnostico_cie10 text default null,
  p_diagnostico_texto text default null,
  p_cama text default null,
  p_via_ingreso_detalle text default null,
  p_curp text default null,
  p_sexo public.sexo_paciente default null,
  p_fecha_nacimiento date default null,
  p_edad_al_ingreso integer default null,
  p_ingreso_en timestamptz default null,
  p_comorbilidades text[] default '{}',
  p_comorbilidad_otra text default null,
  p_alergias text[] default '{}',
  p_sin_alergias_conocidas boolean default false,
  p_anticoagulante boolean default false,
  p_anticoagulante_detalle text default null,
  p_tipo_sangre text default null,
  p_telefono text default null,
  p_estudios_imagen text[] default '{}',
  p_grave boolean default false,
  p_grave_motivo text default null,
  p_envio_tercer_nivel boolean default false,
  p_envio_tercer_nivel_en timestamptz default null,
  p_envio_tercer_nivel_folio text default null,
  p_medico_tratante_id uuid default null,
  p_sin_afiliacion boolean default false
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  v_nss text := app.nss_canonico(p_nss);
  v_agregado text := app.normalizar_agregado(p_agregado);
  v_curp text := app.normalizar_curp(p_curp);
  v_ingreso timestamptz := coalesce(p_ingreso_en, now());
  v_nacimiento date;
  v_sexo public.sexo_paciente := p_sexo;
  v_edad integer;
  v_paciente uuid;
  v_dueno uuid;
  v_previa record;
  v_e public.estancias;
  v_dias integer;
  v_medico uuid;
begin
  if p_clave_idempotencia is null then
    raise exception 'Falta la clave de idempotencia del envío' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('fn_ingresar_paciente:' || p_clave_idempotencia::text, 0));

  select * into v_e from public.estancias where clave_idempotencia = p_clave_idempotencia;
  if found then
    if v_e.servicio_id <> v_servicio then
      raise exception 'Clave de idempotencia ya usada' using errcode = '22023';
    end if;
    return jsonb_build_object('estancia_id', v_e.id, 'paciente_id', v_e.paciente_id,
      'resultado', 'repetida', 'reingreso_de_id', v_e.reingreso_de_id,
      'reingreso_dias', v_e.reingreso_dias, 'medico_tratante_id', v_e.medico_tratante_id);
  end if;

  -- Obligatorios: nombre, diagnóstico, NSS y agregado (censo §3).
  if length(trim(coalesce(p_nombre_completo, ''))) < 3 then
    raise exception 'Falta el nombre del paciente' using errcode = '22023';
  end if;
  if p_diagnostico_cie10 is null and length(trim(coalesce(p_diagnostico_texto, ''))) = 0 then
    raise exception 'Falta el diagnóstico' using errcode = '22023';
  end if;
  if coalesce(p_sin_afiliacion, false) and not app.es_jefe() then
    raise exception 'Solo el jefe puede ingresar a un paciente sin afiliación' using errcode = '42501';
  end if;
  if p_nss is not null and v_nss is null then
    raise exception 'El NSS no es válido: 10 dígitos, o 11 con el dígito verificador correcto'
      using errcode = '22023';
  end if;
  if v_agregado is not null and not app.agregado_valido(v_agregado) then
    raise exception 'El agregado no es válido (ejemplo: 1M1990OR)' using errcode = '22023';
  end if;
  -- El año futuro no lo puede rechazar el CHECK (no depende de la fecha); aquí sí, como agregado.ts.
  if app.agregado_anio(v_agregado) > extract(year from app.fecha_merida(now())) then
    raise exception 'El año de nacimiento del agregado no es posible' using errcode = '22023';
  end if;
  if not coalesce(p_sin_afiliacion, false) and (v_nss is null or v_agregado is null) then
    raise exception 'Faltan el NSS y el agregado' using errcode = '22023';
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

  -- Sexo y edad: lo capturado, si no la CURP, si no el agregado.
  v_nacimiento := coalesce(p_fecha_nacimiento, app.curp_fecha_nacimiento(v_curp));
  if v_sexo is null and v_curp is not null then
    v_sexo := case substr(v_curp, 11, 1) when 'H' then 'M' when 'M' then 'F' end;
  end if;
  v_sexo := coalesce(v_sexo, app.agregado_sexo(v_agregado));
  v_edad := coalesce(p_edad_al_ingreso,
    extract(year from age(app.fecha_merida(v_ingreso), v_nacimiento))::integer,
    extract(year from app.fecha_merida(v_ingreso))::integer - app.agregado_anio(v_agregado));
  if v_edad is null then
    raise exception 'Falta la edad (o la fecha de nacimiento, la CURP o el agregado)' using errcode = '22023';
  end if;

  if v_nss is not null then
    insert into public.pacientes as p
      (unidad_id, servicio_id, nss, agregado, curp, nombre_completo, sexo, fecha_nacimiento,
       alergias, sin_alergias_conocidas, tipo_sangre, telefono, provisional)
    values (v_unidad, v_servicio, v_nss, v_agregado, v_curp, trim(p_nombre_completo), v_sexo,
            v_nacimiento, coalesce(p_alergias, '{}'), coalesce(p_sin_alergias_conocidas, false),
            p_tipo_sangre, p_telefono, v_agregado is null)
    on conflict (unidad_id, nss, (coalesce(agregado, '')))
      where nss is not null and fusionado_en_id is null
      do nothing
    returning p.id into v_paciente;

    if v_paciente is null then
      select p.id, p.servicio_id into v_paciente, v_dueno from public.pacientes p
       where p.unidad_id = v_unidad and p.nss = v_nss
         and coalesce(p.agregado, '') = coalesce(v_agregado, '') and p.fusionado_en_id is null
         for update;
      -- Solo se completan personas de este servicio (ver 0014: dos cadenas de auditoría).
      update public.pacientes p set
        curp = coalesce(p.curp, v_curp),
        sexo = coalesce(p.sexo, v_sexo),
        fecha_nacimiento = coalesce(p.fecha_nacimiento, v_nacimiento),
        tipo_sangre = coalesce(p.tipo_sangre, p_tipo_sangre),
        telefono = coalesce(p.telefono, p_telefono),
        alergias = (select coalesce(array_agg(distinct a order by a), '{}')
                      from unnest(p.alergias || coalesce(p_alergias, '{}')) a),
        sin_alergias_conocidas = p.sin_alergias_conocidas and cardinality(coalesce(p_alergias, '{}')) = 0
       where p.id = v_paciente and v_dueno = v_servicio;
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

  perform from public.pacientes where id = v_paciente for update;

  select * into v_e from public.estancias where paciente_id = v_paciente and egreso_en is null;
  if found then
    if v_e.servicio_id <> v_servicio then
      raise exception 'El paciente tiene una estancia activa en otro servicio' using errcode = 'P0001';
    end if;
    return jsonb_build_object('estancia_id', v_e.id, 'paciente_id', v_paciente,
      'resultado', 'ya_internado', 'reingreso_de_id', v_e.reingreso_de_id,
      'reingreso_dias', v_e.reingreso_dias, 'medico_tratante_id', v_e.medico_tratante_id);
  end if;

  select e.id, e.egreso_en, e.medico_tratante_id into v_previa
    from public.estancias e
   where e.paciente_id = v_paciente and e.servicio_id = v_servicio and e.egreso_en is not null
   order by e.egreso_en desc limit 1;
  if v_previa.id is not null then
    if p_ingreso_en is null and v_previa.egreso_en > v_ingreso then
      v_ingreso := v_previa.egreso_en;
    end if;
    if v_previa.egreso_en > v_ingreso then
      raise exception 'El ingreso es anterior al último egreso del paciente' using errcode = '22023';
    end if;
    v_dias := app.fecha_merida(v_ingreso) - app.fecha_merida(v_previa.egreso_en);
  end if;

  -- Médico tratante (censo §5).
  if v_previa.id is not null and app.medico_tratante_valido(v_previa.medico_tratante_id, v_servicio) then
    v_medico := v_previa.medico_tratante_id;
  elsif p_via_ingreso = 'consulta_externa' then
    v_medico := coalesce(p_medico_tratante_id,
      case when app.medico_tratante_valido(app.personal_declarado(), v_servicio) then app.personal_declarado() end);
    if v_medico is not null and not app.medico_tratante_valido(v_medico, v_servicio) then
      raise exception 'El médico tratante debe ser médico de base activo del servicio' using errcode = '22023';
    end if;
  else
    v_medico := app.asignar_medico_rol(v_servicio, app.fecha_merida(v_ingreso));
  end if;

  insert into public.estancias
    (unidad_id, servicio_id, paciente_id, clave_idempotencia, cama, via_ingreso, via_ingreso_detalle,
     ingreso_en, edad_al_ingreso, diagnostico_cie10, diagnostico_texto, comorbilidades,
     comorbilidad_otra, estudios_imagen, anticoagulante, anticoagulante_detalle, grave,
     grave_motivo, envio_tercer_nivel, envio_tercer_nivel_en, envio_tercer_nivel_folio,
     medico_tratante_id, reingreso_de_id, reingreso_dias)
  values
    (v_unidad, v_servicio, v_paciente, p_clave_idempotencia, nullif(trim(p_cama), ''), p_via_ingreso,
     nullif(trim(p_via_ingreso_detalle), ''), v_ingreso, v_edad,
     app.normalizar_cie10(p_diagnostico_cie10), nullif(trim(p_diagnostico_texto), ''),
     coalesce(p_comorbilidades, '{}'), nullif(trim(p_comorbilidad_otra), ''),
     coalesce(p_estudios_imagen, '{}'), coalesce(p_anticoagulante, false), p_anticoagulante_detalle,
     coalesce(p_grave, false), p_grave_motivo, coalesce(p_envio_tercer_nivel, false),
     p_envio_tercer_nivel_en, nullif(trim(p_envio_tercer_nivel_folio), ''), v_medico,
     v_previa.id, v_dias)
  returning * into v_e;

  return jsonb_build_object('estancia_id', v_e.id, 'paciente_id', v_paciente,
    'resultado', 'creada', 'reingreso_de_id', v_e.reingreso_de_id,
    'reingreso_dias', v_e.reingreso_dias, 'medico_tratante_id', v_e.medico_tratante_id);
end $$;

-- ── Camas censables y ocupación (decisión del médico responsable) ───────────────
-- Las configura el jefe a mano; nulo = sin configurar. Entra solo al historial de versiones
-- (registrar_version_config copia la fila completa) y a la auditoría (el disparador registra
-- toda columna nueva).
alter table public.configuracion_servicio
  add column camas_censables integer check (camas_censables > 0);

-- Ocupación del servicio: estancias activas que ocupan cama del servicio, contra las camas
-- censables. Las de vía otro_servicio están a cargo del servicio pero en cama de OTRO
-- servicio: no ocupan cama de este y se devuelven aparte. Porcentaje nulo sin configurar.
-- SECURITY INVOKER: cuenta lo que la RLS deja ver a quien consulta.
create or replace function app.ocupacion_servicio(servicio uuid)
returns table (estancias_activas integer, en_cama_ajena integer, camas_censables integer,
               porcentaje numeric)
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select o.ocupan, o.ajenas, c.camas,
         case when c.camas is not null then round(100.0 * o.ocupan / c.camas, 1) end
    from (select count(*) filter (where e.via_ingreso <> 'otro_servicio')::integer as ocupan,
                 count(*) filter (where e.via_ingreso = 'otro_servicio')::integer as ajenas
            from public.estancias e
           where e.servicio_id = ocupacion_servicio.servicio and e.egreso_en is null) o
    left join lateral (select cs.camas_censables as camas from public.configuracion_servicio cs
                        where cs.servicio_id = ocupacion_servicio.servicio) c on true
$$;

-- ── RLS, grants y auditoría de lo nuevo ────────────────────────────────────────
alter table public.ausentismos enable row level security;
alter table public.ausentismos force row level security;
alter table public.rol_tratante enable row level security;
alter table public.rol_tratante force row level security;

-- Ausencias: el personal las ve (plantilla); el jefe da de alta, corrige y anula.
grant select on public.ausentismos to authenticated;
grant insert (unidad_id, servicio_id, personal_id, tipo, desde, hasta, nota) on public.ausentismos to authenticated;
grant update (tipo, desde, hasta, nota, anulado_en) on public.ausentismos to authenticated;
create policy ausentismos_leer on public.ausentismos for select to authenticated
  using (servicio_id = (select app.servicio_id())
         and (select app.ambito()) in ('jefe', 'personal', 'quirofano'));
create policy ausentismos_alta_jefe on public.ausentismos for insert to authenticated
  with check (servicio_id = (select app.servicio_id()) and unidad_id = (select app.unidad_id())
              and (select app.es_jefe()));
create policy ausentismos_editar_jefe on public.ausentismos for update to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.es_jefe()))
  with check (servicio_id = (select app.servicio_id()));

-- Puntero del rol: el jefe lo consulta; solo lo mueve app.asignar_medico_rol.
grant select on public.rol_tratante to authenticated;
create policy rol_tratante_leer_jefe on public.rol_tratante for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.es_jefe()));

-- Estancias: columnas nuevas editables desde el censo. medico_tratante_id solo por la
-- función del jefe; prealta_hasta solo por el disparador.
grant update (via_ingreso, via_ingreso_detalle, comorbilidad_otra, estudios_imagen,
              envio_tercer_nivel, envio_tercer_nivel_en, envio_tercer_nivel_folio)
  on public.estancias to authenticated;

-- Camas censables: solo el jefe (política configuracion_editar_jefe de 0005); la lectura ya es
-- por tabla.
grant update (camas_censables) on public.configuracion_servicio to authenticated;

-- Personal: el lugar en el rol lo leen todos y lo fija el jefe (políticas de 0005).
grant select (orden_rol) on public.personal to authenticated;
grant insert (orden_rol), update (orden_rol) on public.personal to authenticated;

-- Auditoría: prealta_hasta es un sello del disparador (como estado_desde). ausentismos se audita
-- completa; rol_tratante es exenta (cada asignación queda en la auditoría de estancias).
call auditoria.activar('public.estancias',
  '{version,estado_desde,grave_desde,hb_ultima,hb_ultima_en,prealta_hasta}');
call auditoria.activar('public.ausentismos', '{version}');

-- Ejecución (0015: las funciones nuevas nacen sin EXECUTE; misma lista en 999).
grant execute on function app.digito_verificador_nss(text) to authenticated, service_role;
grant execute on function app.nss_canonico(text) to authenticated, service_role;
grant execute on function app.nss_completo(text) to authenticated, service_role;
grant execute on function app.normalizar_agregado(text) to authenticated, service_role;
grant execute on function app.agregado_valido(text) to authenticated, service_role;
grant execute on function app.agregado_sexo(text) to authenticated, service_role;
grant execute on function app.agregado_anio(text) to authenticated, service_role;
grant execute on function app.fn_reasignar_medico_tratante(uuid, uuid) to authenticated;
grant execute on function app.fn_ingresar_paciente(uuid, text, public.via_ingreso, text, text, text,
  text, text, text, text, public.sexo_paciente, date, integer, timestamptz, text[], text, text[],
  boolean, boolean, text, text, text, text[], boolean, text, boolean, timestamptz, text, uuid, boolean)
  to authenticated;
grant execute on function app.avanzar_prealtas() to service_role;
grant execute on function app.ocupacion_servicio(uuid) to authenticated, service_role;
-- app.personal_ausente, app.asignar_medico_rol y app.medico_tratante_valido: sin nadie (las
-- llaman funciones security definer).
