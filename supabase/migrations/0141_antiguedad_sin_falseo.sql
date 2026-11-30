-- La antigüedad no se puede falsear (docs/decisiones/2026-11-30-historial-de-pendientes.md,
-- "La antigüedad no se puede falsear; alerta de 72 horas").
--
-- Para qué: el jefe da seguimiento con la fecha de nacimiento de cada pendiente (desde cuándo se
-- pidió una interconsulta, para reclamar) y comprueba que el trabajo se hace. Ninguna vía debe
-- reiniciar la antigüedad de algo que sigue sin hacerse.
--
-- Modelo: lo cerrado sigue sin reabrirse (0040, app.censo_fila_fija); "Deshacer" abre otro
-- registro encadenado al cerrado (0070). Por eso la antigüedad deja de leerse de creado_en (cuándo
-- se insertó el registro) y pasa a tres columnas que pone SOLO la base, en un disparador antes de
-- insertar que ignora lo que llegue, y que después nadie cambia (no están entre las columnas
-- libres de app.censo_fila_fija):
--
--   nacio_en       nacimiento del pendiente: lo que mide "hace 3 días" y la alerta.
--   nacio_de       el pendiente original cuyo nacimiento se heredó (rastro), o nulo si es propio.
--   proceso_desde  nacimiento del primer eslabón de una cadena ("pedir labs" → "¿ya se tomaron?").
--
-- Reglas del disparador (app.pendiente_nacimiento):
--   1. Reapertura (anterior_id del MISMO tipo: deshacer, valoración anulada, ingreso restituido):
--      hereda nacio_en, nacio_de y proceso_desde del anterior. El contador nunca vuelve a cero.
--   2. Eslabón de una cadena (anterior de otro tipo, p. ej. "¿ya se tomaron?" tras pedir labs):
--      nacimiento propio (es otro trabajo), y proceso_desde = el del primer eslabón. La interfaz
--      muestra además "en proceso desde".
--   3. Volver a pedir lo que se cerró hace menos del plazo de deshacer (10 min; resolver y
--      recrear, anular y recrear, "Después" de un embudo): hereda el nacimiento del cerrado. Pasado
--      ese plazo nace de nuevo, pero el cierre anterior queda en el historial con quién y cuándo.
--   4. Lo demás: nacimiento propio (= creado_en).
--
-- Quitar un pendiente agregado por error = ANULAR (app.fn_anular_pendiente), no borrar: cierre
-- con decisión 'anulado', motivo obligatorio, quién y cuándo, en la auditoría. Quien lo creó, en
-- sus primeros 10 minutos; después, solo el jefe (titular o suplente vigente). Los que nacen
-- solos (protocolo, Rx de control, Hb posquirúrgica, diagnóstico, preguntas) no los anula el
-- personal.
--
-- Migración de datos: los pendientes reabiertos por "Deshacer" antes de esta migración tenían el
-- nacimiento reiniciado; se reconstruye desde su cadena (anterior_id, que 0070 siempre llenó), sin
-- tocar creado_en. Esa corrección queda en la auditoría.

-- ── Columnas ─────────────────────────────────────────────────────────────────────
alter table public.pendientes
  add column nacio_en timestamptz,
  add column nacio_de uuid references public.pendientes (id),
  add column proceso_desde timestamptz;

comment on column public.pendientes.nacio_en is
  'Nacimiento del pendiente (antigüedad). Lo pone la base; hereda el del original al reabrir.';
comment on column public.pendientes.nacio_de is
  'Pendiente original cuyo nacimiento heredó este (rastro); nulo si el nacimiento es propio.';
comment on column public.pendientes.proceso_desde is
  'Nacimiento del primer eslabón de su cadena ("en proceso desde").';

-- Relleno trivial (= creado_en): sin auditoría ni versión, no es un cambio de nadie.
alter table public.pendientes disable trigger auditar;
alter table public.pendientes disable trigger fila_fija;
alter table public.pendientes disable trigger tocar;
update public.pendientes set nacio_en = creado_en, proceso_desde = creado_en;
-- Reconstrucción de los reabiertos por "Deshacer": sí queda en la auditoría.
alter table public.pendientes enable trigger auditar;

-- Linaje de reaperturas: cada pendiente sube por anterior_id mientras el anterior sea del mismo tipo.
with recursive linaje (id, tipo, raiz, nacio) as (
  select p.id, p.tipo, p.id, p.creado_en
    from public.pendientes p
   where not exists (select from public.pendientes a where a.id = p.anterior_id and a.tipo = p.tipo)
  union all
  select h.id, h.tipo, l.raiz, l.nacio
    from linaje l join public.pendientes h on h.anterior_id = l.id and h.tipo = l.tipo
)
update public.pendientes p
   set nacio_en = l.nacio, nacio_de = l.raiz
  from linaje l
 where l.id = p.id and l.raiz <> p.id;

-- Cadenas completas: proceso_desde = nacimiento del primer eslabón.
with recursive cadena (id, desde) as (
  select p.id, p.nacio_en from public.pendientes p where p.anterior_id is null
  union all
  select h.id, c.desde from cadena c join public.pendientes h on h.anterior_id = c.id
)
update public.pendientes p
   set proceso_desde = c.desde
  from cadena c
 where c.id = p.id and p.proceso_desde is distinct from c.desde;

alter table public.pendientes enable trigger fila_fija;
alter table public.pendientes enable trigger tocar;

alter table public.pendientes
  alter column nacio_en set not null,
  alter column proceso_desde set not null,
  -- Valor por omisión solo para que nadie tenga que mandarlo: el disparador lo pisa siempre.
  alter column nacio_en set default now(),
  alter column proceso_desde set default now(),
  add constraint pendientes_nacimiento check (nacio_en <= creado_en and proceso_desde <= nacio_en),
  -- Nacimiento propio ⇔ igual a creado_en; heredado ⇔ dice de quién.
  add constraint pendientes_nacimiento_rastro check (nacio_de is not null or nacio_en = creado_en),
  -- La anulación lleva motivo.
  add constraint pendientes_anulado_motivo
    check (cierre_decision is distinct from 'anulado' or (estado = 'cancelado' and cierre_nota is not null));

create index pendientes_abiertos_nacimiento on public.pendientes (servicio_id, nacio_en)
  where estado = 'abierto';

-- ── Nacimiento: solo lo pone la base ─────────────────────────────────────────────
create or replace function app.pendiente_nacimiento() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  a public.pendientes;
  r public.pendientes;
begin
  -- Lo que llegue en estas columnas no cuenta.
  new.nacio_de := null;
  new.nacio_en := new.creado_en;
  new.proceso_desde := new.creado_en;
  if new.anterior_id is not null then
    select * into a from public.pendientes x where x.id = new.anterior_id;
    if a.tipo = new.tipo then
      -- 1. Reapertura: el mismo pendiente sigue sin hacerse.
      new.nacio_en := a.nacio_en;
      new.nacio_de := coalesce(a.nacio_de, a.id);
      new.proceso_desde := a.proceso_desde;
    elsif a.id is not null then
      -- 2. Eslabón: nacimiento propio; el proceso viene de antes.
      new.proceso_desde := least(a.proceso_desde, new.creado_en);
    end if;
  elsif new.origen = 'manual' then
    -- 3. Se vuelve a pedir algo que se cerró hace menos del plazo de deshacer.
    select * into r from public.pendientes x
     where x.estancia_id = new.estancia_id and x.tipo = new.tipo and x.estado <> 'abierto'
       and x.cerrado_en >= new.creado_en - interval '10 minutes'
       and (new.tipo not in ('otro', 'lab_especial')
            or lower(trim(x.descripcion)) = lower(trim(new.descripcion)))
     order by x.cerrado_en desc, x.id
     limit 1;
    if r.id is not null then
      new.nacio_en := r.nacio_en;
      new.nacio_de := coalesce(r.nacio_de, r.id);
      new.proceso_desde := r.proceso_desde;
    end if;
  end if;
  return new;
end $$;
revoke all on function app.pendiente_nacimiento() from public;

create trigger nacimiento before insert on public.pendientes
  for each row execute function app.pendiente_nacimiento();

-- ── Anulación ────────────────────────────────────────────────────────────────────
-- Los que nacen solos (reglas, cadenas, y los tipos que crean los flujos del sistema): el
-- personal no los anula aunque se hayan agregado a mano desde un flujo.
create or replace function app.pendiente_nace_solo(x public.pendientes) returns boolean
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select x.origen <> 'manual'
      or x.tipo in ('labs_prequirurgicos', 'labs_tomados', 'ecg', 'rx_lesion', 'rx_torax', 'vpo', 'vpa',
                    'tomar_tsh', 'rx_control', 'hb_posquirurgica', 'codigo_cie10', 'complemento_diagnostico',
                    'preguntar_cronicas', 'preguntar_alergias', 'preguntar_anticoagulante',
                    'a_cargo_otro_servicio', 'envio_tercer_nivel')
$$;

-- ¿Quien mira puede anular este pendiente abierto? (security definer: lee app.personal_actual().) El jefe, cualquiera (salvo los que tienen su
-- propia operación); el personal, solo el que agregó a mano y durante sus primeros 10 minutos.
create or replace function app.puede_anular_pendiente(x public.pendientes) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select x.estado = 'abierto'
     and x.tipo not in ('a_cargo_otro_servicio', 'envio_tercer_nivel')
     and (app.es_jefe()
          or (not app.pendiente_nace_solo(x) and x.nacio_de is null
              and x.creado_por is not null and x.creado_por = app.personal_actual()
              and now() < x.creado_en + interval '10 minutes'))
$$;

-- Hasta cuándo lo puede anular el personal que lo agregó (nulo: sin plazo para el jefe o sin permiso).
create or replace function app.pendiente_anulable_hasta(x public.pendientes) returns timestamptz
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case when not app.es_jefe() and app.puede_anular_pendiente(x)
              then x.creado_en + interval '10 minutes' end
$$;

create or replace function app.fn_anular_pendiente(p_pendiente uuid, p_motivo text, p_detalle text default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_estancia uuid;
  e public.estancias;
  p public.pendientes;
  v_detalle text := left(nullif(regexp_replace(trim(coalesce(p_detalle, '')), '\s+', ' ', 'g'), ''), 120);
  v_texto text;
begin
  if p_motivo is null or p_motivo not in ('repetido', 'paciente_equivocado', 'no_se_pidio', 'otro') then
    raise exception 'Elige el motivo' using errcode = '22023';
  end if;
  if v_detalle ~ '[[:cntrl:]]' then
    raise exception 'Motivo inválido' using errcode = '22023';
  end if;
  if p_motivo = 'otro' and v_detalle is null then
    raise exception 'Escribe el motivo' using errcode = '22023';
  end if;
  v_texto := case p_motivo
    when 'repetido' then 'Repetido'
    when 'paciente_equivocado' then 'Paciente equivocado'
    when 'no_se_pidio' then 'No se pidió'
    else v_detalle end;

  select x.estancia_id into v_estancia from public.pendientes x
   where x.id = p_pendiente and x.servicio_id = v_servicio;
  if v_estancia is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  -- Mismo orden de candados que las demás operaciones: estancia y luego sus filas hijas.
  e := app.censo_tomar_estancia(v_estancia);
  select * into p from public.pendientes where id = p_pendiente for update;
  if p.estado <> 'abierto' then
    if p.cierre_decision = 'anulado' then
      return jsonb_build_object('pendiente', to_jsonb(p), 'repetido', true);
    end if;
    raise exception 'Ese pendiente ya está cerrado: no se anula' using errcode = 'P0001';
  end if;
  if p.tipo in ('a_cargo_otro_servicio', 'envio_tercer_nivel') then
    raise exception 'Ese pendiente se cierra con su propia operación' using errcode = '22023';
  end if;
  if not app.es_jefe() then
    if app.pendiente_nace_solo(p) or p.nacio_de is not null then
      raise exception 'Este pendiente nació solo: solo el jefe lo anula' using errcode = '42501';
    end if;
    if p.creado_por is null or p.creado_por is distinct from app.personal_actual() then
      raise exception 'Solo quien lo agregó (o el jefe) puede anularlo' using errcode = '42501';
    end if;
    if now() >= p.creado_en + interval '10 minutes' then
      raise exception 'Ya pasó el tiempo para anularlo; pídeselo al jefe' using errcode = 'P0001';
    end if;
  end if;

  update public.pendientes
     set estado = 'cancelado', cerrado_en = now(), cerrado_por = app.personal_actual(),
         cierre_decision = 'anulado', cierre_nota = v_texto,
         datos = datos || jsonb_build_object('anulado',
                   jsonb_strip_nulls(jsonb_build_object('motivo', p_motivo, 'detalle', v_detalle)))
   where id = p.id
  returning * into p;
  perform app.recalcular_estado(e.id);
  return jsonb_build_object('pendiente', to_jsonb(p), 'repetido', false);
end $$;

-- ── Valoración anulada: reabre el MISMO pendiente (antes abría uno nuevo, con el contador en cero)
create or replace function app.fn_anular_valoracion(p_valoracion uuid, p_motivo text default null)
returns public.valoraciones
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v public.valoraciones;
  e public.estancias;
  c public.pendientes;
begin
  select * into v from public.valoraciones where id = p_valoracion and servicio_id = v_servicio;
  if not found then
    raise exception 'Valoración no encontrada' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(v.estancia_id);
  if v.anulado_en is not null then
    return v;
  end if;
  update public.valoraciones set anulado_en = now(), anulado_motivo = left(nullif(trim(p_motivo), ''), 300)
   where id = v.id returning * into v;
  if app.censo_valoracion_vigente(e.id, v.tipo) is null
     and exists (select from public.pendientes p where p.estancia_id = e.id and p.tipo::text = v.tipo::text) then
    -- El que cerró la captura (el más reciente cerrado de ese tipo, sin reabrir aún).
    select * into c from public.pendientes x
     where x.estancia_id = e.id and x.tipo::text = v.tipo::text and x.estado <> 'abierto'
       and not exists (select from public.pendientes s where s.anterior_id = x.id and s.tipo = x.tipo)
     order by x.cerrado_en desc, x.id
     limit 1;
    insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, anterior_id, datos, creado_por)
    values (e.unidad_id, e.servicio_id, e.id, v.tipo::text::public.tipo_pendiente,
            case when c.id is null then 'manual' else 'cadena' end::public.origen_pendiente, c.id,
            jsonb_build_object('reabre', 'valoracion_anulada', 'valoracion_id', v.id), app.personal_actual())
    on conflict do nothing;
  end if;
  perform app.recalcular_estado(e.id);
  return v;
end $$;

-- ── Ingreso restituido: reabre lo que canceló la anulación del ingreso, con su nacimiento ──────
create or replace function app.fn_restituir_estancia(p_estancia uuid, p_motivo text default null)
returns public.estancias
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
  n integer;
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe devuelve al censo un registro retirado' using errcode = '42501';
  end if;
  perform from public.pacientes p
   where p.id = (select x.paciente_id from public.estancias x where x.id = p_estancia and x.servicio_id = v_servicio)
     for update;
  select * into e from public.estancias where id = p_estancia and servicio_id = v_servicio for update;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  if e.invalidada_en is null then
    if e.egreso_en is null then
      return e;
    end if;
    raise exception 'Ese internamiento no fue retirado por error (para un egreso, deshacer egreso)' using errcode = 'P0001';
  end if;
  if exists (select from public.estancias x where x.paciente_id = e.paciente_id and x.egreso_en is null) then
    raise exception 'El paciente ya tiene otra estancia activa' using errcode = 'P0001';
  end if;
  update public.estancias
     set egreso_en = null, egreso_tipo = null, invalidada_en = null, invalidada_tipo = null,
         invalidada_motivo = null, invalidada_por = null
   where id = e.id returning * into e;
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, anterior_id, datos,
                                 creado_por, del_jefe)
  select x.unidad_id, x.servicio_id, x.estancia_id, x.tipo, x.descripcion, 'cadena', x.id,
         x.datos || jsonb_build_object('reabre', 'ingreso_restituido'), app.personal_actual(), x.del_jefe
    from public.pendientes x
   where x.estancia_id = e.id and x.estado = 'cancelado' and x.cierre_nota = 'Ingreso anulado'
     and not exists (select from public.pendientes s where s.anterior_id = x.id and s.tipo = x.tipo)
  on conflict do nothing;
  get diagnostics n = row_count;
  if n > 0 then
    perform app.recalcular_estado(e.id);
    select * into e from public.estancias where id = e.id;
  end if;
  return e;
end $$;

-- ── Deshacer: igual que 0070 (el nacimiento lo hereda el disparador); además cancela el
-- "¿ya se tomaron?" que abrió el cierre aunque se haya deshecho y reabierto antes.
create or replace function app.fn_deshacer_pendiente(p_pendiente uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_estancia uuid;
  e public.estancias;
  p public.pendientes;
  n public.pendientes;
  c public.pendientes;
begin
  select x.estancia_id into v_estancia from public.pendientes x
   where x.id = p_pendiente and x.servicio_id = v_servicio;
  if v_estancia is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  -- Mismo orden de candados que las demás operaciones: estancia y luego sus filas hijas.
  e := app.censo_tomar_estancia(v_estancia);
  select * into p from public.pendientes where id = p_pendiente for update;
  if p.estado = 'abierto' then
    -- Nada que deshacer: sigue abierto.
    return jsonb_build_object('pendiente', to_jsonb(p), 'cancelado', null);
  end if;

  -- ¿Ya se deshizo? Devuelve el que se abrió entonces.
  select * into n from public.pendientes x
   where x.anterior_id = p.id and x.tipo = p.tipo and x.estado = 'abierto';
  if n.id is not null then
    return jsonb_build_object('pendiente', to_jsonb(n), 'cancelado', null);
  end if;

  if p.cerrado_por is distinct from app.personal_actual() then
    raise exception 'Solo quien lo marcó puede deshacerlo' using errcode = '42501';
  end if;
  if p.cerrado_en < now() - interval '10 minutes' then
    raise exception 'Ya pasó el tiempo para deshacer; agrega el pendiente de nuevo' using errcode = 'P0001';
  end if;
  if p.tipo in ('a_cargo_otro_servicio', 'envio_tercer_nivel') then
    raise exception 'Ese pendiente se registra con su propia operación' using errcode = '22023';
  end if;

  -- El "¿ya se tomaron?" que abrió este cierre (cadena), si nadie lo ha tocado.
  -- (también si ese "¿ya se tomaron?" se había deshecho y reabierto: hereda de él, 0141)
  update public.pendientes x
     set estado = 'cancelado', cerrado_en = now(), cerrado_por = app.personal_actual(),
         cierre_decision = 'no_aplica', cierre_nota = 'Se deshizo el pendiente anterior'
   where x.estancia_id = p.estancia_id and x.estado = 'abierto' and x.tipo = 'labs_tomados'
     and (x.anterior_id = p.id
          or x.nacio_de in (select y.id from public.pendientes y where y.anterior_id = p.id and y.tipo = 'labs_tomados'))
  returning * into c;

  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen,
                                 anterior_id, datos, creado_por)
  values (p.unidad_id, p.servicio_id, p.estancia_id, p.tipo, p.descripcion, 'cadena', p.id,
          p.datos || jsonb_build_object('deshace', p.id), app.personal_actual())
  on conflict do nothing
  returning * into n;
  if n.id is null then
    -- Ya hay otro abierto del mismo tipo (lo agregó alguien más): ese es el vigente.
    select * into n from public.pendientes x
     where x.estancia_id = p.estancia_id and x.tipo = p.tipo and x.estado = 'abierto'
       and (p.tipo not in ('otro', 'lab_especial')
            or lower(trim(x.descripcion)) = lower(trim(p.descripcion)));
  end if;
  perform app.recalcular_estado(e.id);
  return jsonb_build_object('pendiente', to_jsonb(n),
                            'cancelado', case when c.id is not null then to_jsonb(c) end);
end $$;

-- ── Ejecución ────────────────────────────────────────────────────────────────────
revoke all on function app.pendiente_nace_solo(public.pendientes) from public;
revoke all on function app.puede_anular_pendiente(public.pendientes) from public;
revoke all on function app.pendiente_anulable_hasta(public.pendientes) from public;
revoke all on function app.fn_anular_pendiente(uuid, text, text) from public;
grant execute on function app.pendiente_nace_solo(public.pendientes) to authenticated;
grant execute on function app.puede_anular_pendiente(public.pendientes) to authenticated;
grant execute on function app.pendiente_anulable_hasta(public.pendientes) to authenticated;
grant execute on function app.fn_anular_pendiente(uuid, text, text) to authenticated;
