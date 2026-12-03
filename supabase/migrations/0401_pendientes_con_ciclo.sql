-- 0401 · Pendientes que cierran su ciclo con un formato (docs/decisiones/2026-12-03-pendientes-con-formato.md).
--
-- Dictado por Ángel: un pendiente que nace de PEDIR algo termina su primer tiempo cuando se imprime
-- la solicitud (o se entrega sin la hoja de Argus) y EVOLUCIONA a «recabar»: el MISMO pendiente,
-- con su antigüedad (nacio_en, 0141) intacta, cambia de texto y se cierra cuando el resultado está.
--
--  · public.pendiente_solicitudes: el primer tiempo cumplido de un pendiente de solicitud. Una fila
--    por «Imprimir solicitud» (modo 'impresa', con la hoja de formatos_emitidos y su folio) o por
--    «Ya la entregué sin imprimir» (modo 'sin_imprimir'). Vigente = sin deshacer; una vigente por
--    pendiente. «Deshacer» la marca deshecha (fecha, quién) y el pendiente regresa a «pedir»; nunca
--    se borra. La fila del pendiente NO se toca (como los prioritarios de 0380): la fase se deduce
--    (abierto + solicitud vigente = recabar, desde `desde`).
--  · Reapertura (Deshacer un cierre, 0141): el renglón nuevo hereda la solicitud vigente del cerrado
--    (disparador AFTER INSERT): sigue en «recabar» y con el mismo «desde».
--  · Cadena «Pedir laboratorios → ¿Ya se tomaron?» (labs_tomados, 0042): se unifica. Desde aquí el
--    «Hecho» de un pendiente de laboratorio en su primer tiempo NO lo cierra ni abre «¿Ya se
--    tomaron?»: registra la solicitud sin hoja y el mismo pendiente pasa a «Recabar laboratorios».
--    Se cierra al capturar los resultados (censo_capturar_fijos, como siempre). Los «¿Ya se
--    tomaron?» que ya existían siguen abiertos y se leen como «Recabar laboratorios» (la app los
--    trata como el segundo tiempo de la solicitud); se cierran igual, con los resultados.
--  · Médicos de base fuera del flujo de completar (decisión 5): app.exigir_quien_completa() en
--    decidir/resolver, solicitar e imprimir ligado a un pendiente. Asignan con
--    app.fn_asignar_pendiente (también el jefe: «asignar y dirigir», decisión 3).
--  · «Otro» se cierra diciendo cómo (decisión 2): el «Hecho» de un pendiente de texto libre exige
--    una nota o una foto ligada al pendiente (pendientes_con_foto admite 'otro' como documento).
--
-- Regla para los datos existentes (staging): todo pendiente de solicitud abierto queda en «pedir»,
-- salvo los que ya tienen una hoja ORIGINAL de su formato emitida ligada a ellos (h2): esos quedan en
-- «recabar» con esa hoja, su folio, quién y cuándo. Los «¿Ya se tomaron?» abiertos se leen en
-- «recabar». Nada más cambia: ni nacio_en ni estados.
--
-- Todo con el servicio y la persona de la sesión (app.exigir_captura en la primera línea); los ids
-- que llegan se buscan solo dentro de ese servicio. Sin escrituras directas ni delete.

-- ── 1. Tipos de solicitud y su formato ────────────────────────────────────────
create or replace function app.tipos_de_solicitud() returns public.tipo_pendiente[]
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select array['labs_prequirurgicos', 'actualizar_labs', 'tomar_tsh', 'hb_posquirurgica', 'lab_especial',
               'rx_lesion', 'rx_torax', 'rx_control', 'ecg', 'vpo', 'vpa', 'interconsulta', 'otra_unidad',
               'transfundir', 'hoja_quirurgica', 'consentimiento',
               'material_osteosintesis']::public.tipo_pendiente[]
$$;

create or replace function app.pendiente_de_solicitud(t public.tipo_pendiente) returns boolean
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select t = any (app.tipos_de_solicitud())
$$;

-- Laboratorios cuyo «Hecho» en el primer tiempo era la cadena «¿Ya se tomaron?» (0042, 0143).
create or replace function app.tipos_de_laboratorio_con_resultado() returns public.tipo_pendiente[]
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select array['labs_prequirurgicos', 'actualizar_labs', 'hb_posquirurgica', 'tomar_tsh']::public.tipo_pendiente[]
$$;

-- Igual que 0391 más los tipos nuevos (0400): cada formato tiene su pendiente rápido.
create or replace function app.formatos_de_pendiente(t public.tipo_pendiente) returns text[]
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select case t::text
    when 'labs_prequirurgicos' then array['estudios']
    when 'actualizar_labs' then array['estudios']
    when 'tomar_tsh' then array['estudios']
    when 'hb_posquirurgica' then array['estudios']
    when 'lab_especial' then array['estudios']
    when 'rx_lesion' then array['estudios']
    when 'rx_torax' then array['estudios']
    when 'rx_control' then array['estudios']
    when 'vpo' then array['servicios']
    when 'vpa' then array['servicios']
    when 'ecg' then array['servicios']
    when 'interconsulta' then array['servicios']
    when 'a_cargo_otro_servicio' then array['servicios']
    when 'otro' then array['servicios', 'referencia']
    when 'envio_tercer_nivel' then array['referencia']
    when 'otra_unidad' then array['referencia']
    when 'donadores' then array['transfusion']
    when 'transfundir' then array['transfusion']
    when 'hoja_quirurgica' then array['hoja_quirurgica']
    when 'consentimiento' then array['consentimiento']
    when 'material_osteosintesis' then array['material']
    when 'programar_cirugia' then array['hoja_quirurgica', 'consentimiento', 'material', 'transfusion']
    else '{}'::text[] end
$$;

-- Igual que 0153 más los grupos de los tipos nuevos.
create or replace function app.grupo_pendiente(tipo public.tipo_pendiente) returns text
language sql immutable parallel safe as $$
  select case tipo::text
    when 'labs_prequirurgicos' then 'laboratorios' when 'labs_tomados' then 'laboratorios'
    when 'actualizar_labs' then 'laboratorios' when 'tomar_tsh' then 'laboratorios'
    when 'lab_especial' then 'laboratorios'
    when 'hb_posquirurgica' then 'hb_posquirurgica'
    when 'rx_torax' then 'rayos_x' when 'rx_control' then 'rayos_x' when 'rx_lesion' then 'rayos_x'
    when 'ecg' then 'ecg' when 'vpo' then 'vpo' when 'vpa' then 'vpa'
    when 'interconsulta' then 'interconsultas'
    when 'envio_tercer_nivel' then 'tercer_nivel' when 'otra_unidad' then 'tercer_nivel'
    when 'curacion' then 'curaciones'
    when 'donadores' then 'sangre' when 'transfundir' then 'sangre'
    when 'hoja_quirurgica' then 'quirofano' when 'consentimiento' then 'quirofano'
    when 'material_osteosintesis' then 'quirofano'
    when 'preguntar_cronicas' then 'preguntas' when 'preguntar_alergias' then 'preguntas'
    when 'preguntar_anticoagulante' then 'preguntas' when 'preguntar_cirugia' then 'preguntas'
    when 'codigo_cie10' then 'preguntas' when 'complemento_diagnostico' then 'preguntas'
    when 'solicitar_ambulancia' then 'ambulancia'
    when 'a_cargo_otro_servicio' then 'otro_servicio' when 'anotar_cama' then 'otro_servicio'
    when 'programar_cirugia' then 'programar'
    else 'otros' end
$$;

-- La evidencia de un «Otro» es un documento (foto recortada en PDF) ligado al pendiente.
create or replace function app.pendientes_con_foto(t public.tipo_archivo) returns public.tipo_pendiente[]
language sql immutable parallel safe as $$
  select case t
    when 'documento' then array['vpo', 'vpa', 'ecg', 'otro']::public.tipo_pendiente[]
    when 'estudio' then array['rx_lesion', 'rx_torax', 'rx_control']::public.tipo_pendiente[]
    else '{}'::public.tipo_pendiente[] end
$$;

-- ── 2. Tabla ───────────────────────────────────────────────────────────────────
create table public.pendiente_solicitudes (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  pendiente_id uuid not null,
  estancia_id uuid not null,
  -- 'impresa': con hoja de Argus (formatos_emitidos); 'sin_imprimir': «Ya la entregué sin imprimir».
  modo text not null check (modo in ('impresa', 'sin_imprimir')),
  formato_emitido_id uuid,
  folio integer check (folio > 0),
  -- Desde cuándo está en «recabar» (al heredar de un reabierto, el del original).
  desde timestamptz not null default now(),
  -- Copia de la solicitud del renglón cerrado cuando «Deshacer» lo reabre (0141).
  heredada_de uuid,
  registrada_por uuid not null,
  clave_idempotencia uuid,
  deshecha_en timestamptz,
  deshecha_por uuid,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (pendiente_id, servicio_id) references public.pendientes (id, servicio_id),
  foreign key (formato_emitido_id, servicio_id) references public.formatos_emitidos (id, servicio_id),
  foreign key (registrada_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (deshecha_por, servicio_id) references public.personal (id, servicio_id),
  constraint pendiente_solicitudes_id_servicio unique (id, servicio_id),
  check ((modo = 'impresa') = (formato_emitido_id is not null)),
  check ((modo = 'impresa') = (folio is not null)),
  check ((deshecha_en is null) = (deshecha_por is null)),
  check (desde <= creado_en)
);
alter table public.pendiente_solicitudes
  add foreign key (heredada_de, servicio_id) references public.pendiente_solicitudes (id, servicio_id);
comment on table public.pendiente_solicitudes is
  'Primer tiempo cumplido de un pendiente de solicitud (0401): impresa con folio o entregada sin imprimir. Vigente = sin deshacer.';
create unique index pendiente_solicitudes_vigente on public.pendiente_solicitudes (servicio_id, pendiente_id)
  where deshecha_en is null;
create unique index pendiente_solicitudes_clave on public.pendiente_solicitudes (servicio_id, clave_idempotencia)
  where clave_idempotencia is not null;
create index pendiente_solicitudes_estancia on public.pendiente_solicitudes (estancia_id) where deshecha_en is null;

create trigger tocar before update on public.pendiente_solicitudes
  for each row execute function app.tocar_fila();

-- Fila fija: solo se deshace (deshecha_en, deshecha_por) una vez.
create or replace function app.pendiente_solicitud_fija() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if (new.unidad_id, new.servicio_id, new.pendiente_id, new.estancia_id, new.modo, new.formato_emitido_id,
      new.folio, new.desde, new.heredada_de, new.registrada_por, new.clave_idempotencia, new.creado_en)
     is distinct from
     (old.unidad_id, old.servicio_id, old.pendiente_id, old.estancia_id, old.modo, old.formato_emitido_id,
      old.folio, old.desde, old.heredada_de, old.registrada_por, old.clave_idempotencia, old.creado_en)
     or old.deshecha_en is not null then
    raise exception 'Una solicitud registrada solo se deshace' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger fija before update on public.pendiente_solicitudes
  for each row execute function app.pendiente_solicitud_fija();

-- El pendiente es de ese paciente y servicio, y es de solicitud; la hoja, de ese paciente.
create or replace function app.pendiente_solicitud_coherente() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if not exists (select from public.pendientes x
                  where x.id = new.pendiente_id and x.servicio_id = new.servicio_id
                    and x.estancia_id = new.estancia_id and app.pendiente_de_solicitud(x.tipo)) then
    raise exception 'El pendiente no es una solicitud de ese paciente ni de ese servicio' using errcode = '23503';
  end if;
  if new.formato_emitido_id is not null and not exists (
       select from public.formatos_emitidos f
        where f.id = new.formato_emitido_id and f.servicio_id = new.servicio_id
          and f.estancia_id = new.estancia_id and f.folio = new.folio) then
    raise exception 'La hoja no es de ese paciente' using errcode = '23503';
  end if;
  return new;
end $$;
create trigger coherente before insert on public.pendiente_solicitudes
  for each row execute function app.pendiente_solicitud_coherente();

revoke all on function app.pendiente_solicitud_fija() from public, anon, authenticated, service_role;
revoke all on function app.pendiente_solicitud_coherente() from public, anon, authenticated, service_role;

alter table public.pendiente_solicitudes enable row level security;
alter table public.pendiente_solicitudes force row level security;
revoke all on public.pendiente_solicitudes from anon, authenticated, service_role;
grant select on public.pendiente_solicitudes to authenticated;
-- La ve el personal y el jefe de su servicio (como los pendientes); nadie escribe directo.
create policy pendiente_solicitudes_leer on public.pendiente_solicitudes for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) in ('jefe', 'personal'));
call auditoria.activar('public.pendiente_solicitudes', '{version}');

-- ── 3. Reapertura: el renglón nuevo sigue en «recabar» ───────────────────────────
-- «Deshacer» un cierre reabre el pendiente en un renglón nuevo del mismo tipo (0141: anterior_id).
-- Si el cerrado tenía solicitud vigente, el nuevo la hereda (mismo modo, hoja, folio y «desde»).
-- No toca la fila del pendiente (AFTER INSERT; solo escribe aquí).
create or replace function app.pendiente_solicitud_sigue() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s public.pendiente_solicitudes;
begin
  if new.anterior_id is null or new.estado <> 'abierto' or not app.pendiente_de_solicitud(new.tipo) then
    return null;
  end if;
  select x.* into s from public.pendiente_solicitudes x
    join public.pendientes a on a.id = x.pendiente_id and a.tipo = new.tipo
   where x.servicio_id = new.servicio_id and x.pendiente_id = new.anterior_id and x.deshecha_en is null;
  if s.id is not null then
    insert into public.pendiente_solicitudes
      (unidad_id, servicio_id, pendiente_id, estancia_id, modo, formato_emitido_id, folio, desde, heredada_de,
       registrada_por)
    values (new.unidad_id, new.servicio_id, new.id, new.estancia_id, s.modo, s.formato_emitido_id, s.folio,
            s.desde, s.id, s.registrada_por)
    on conflict do nothing;
  end if;
  return null;
end $$;
revoke all on function app.pendiente_solicitud_sigue() from public, anon, authenticated, service_role;
create trigger solicitud_sigue after insert on public.pendientes
  for each row execute function app.pendiente_solicitud_sigue();

-- ── 4. Quién completa ──────────────────────────────────────────────────────────
-- Los médicos de base no completan pendientes (decisión 5): agregan, asignan y miran. El jefe (o
-- su suplente vigente) sí puede: es administrador, aunque no es lo suyo.
create or replace function app.exigir_quien_completa() returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if not app.es_jefe() and exists (select from public.personal x
                                    where x.id = app.personal_actual() and x.servicio_id = app.servicio_id()
                                      and x.tipo = 'medico_base') then
    raise exception 'Los médicos de base no completan pendientes: asígnalo a un residente'
      using errcode = '42501', hint = 'medico_base_no_completa';
  end if;
end $$;

-- Registra el primer tiempo (interna, sin grant): la pendiente ya bloqueada y abierta.
create or replace function app.registrar_solicitud(
  p public.pendientes, p_modo text, p_formato uuid, p_folio integer, p_clave uuid
) returns public.pendiente_solicitudes
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s public.pendiente_solicitudes;
begin
  select * into s from public.pendiente_solicitudes x
   where x.servicio_id = p.servicio_id and x.pendiente_id = p.id and x.deshecha_en is null;
  if s.id is not null then
    return s;
  end if;
  insert into public.pendiente_solicitudes
    (unidad_id, servicio_id, pendiente_id, estancia_id, modo, formato_emitido_id, folio, registrada_por,
     clave_idempotencia)
  values (p.unidad_id, p.servicio_id, p.id, p.estancia_id, p_modo, p_formato, p_folio, app.personal_actual(),
          p_clave)
  returning * into s;
  return s;
end $$;

-- ── 5. Decidir: el «Hecho» de siempre, con el ciclo ───────────────────────────────
-- Igual que 0143 salvo:
--   · médicos de base: no completan (app.exigir_quien_completa);
--   · laboratorios en su primer tiempo: «Hecho» registra la solicitud sin hoja y el MISMO
--     pendiente pasa a «Recabar laboratorios» (antes cerraba y abría «¿Ya se tomaron?»);
--   · «Otro»: el «Hecho» exige una nota o una foto ligada al pendiente.
create or replace function app.fn_decidir_pendiente(p_pendiente uuid, p_decision public.decision_pendiente,
                                                    p_nota text default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_estancia uuid;
  e public.estancias;
  p public.pendientes;
  s public.pendiente_solicitudes;
  v_nota text := left(nullif(regexp_replace(trim(coalesce(p_nota, '')), '\s+', ' ', 'g'), ''), 300);
begin
  if p_decision is null then
    raise exception 'Falta la decisión' using errcode = '22023';
  end if;
  if p_decision = 'anulado' then
    raise exception 'Para quitar un pendiente agregado por error, anúlalo' using errcode = '22023';
  end if;
  select x.estancia_id into v_estancia from public.pendientes x
   where x.id = p_pendiente and x.servicio_id = v_servicio;
  if v_estancia is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(v_estancia);
  -- Quien ingresa al paciente anota lo que ya trae (protocolo, preguntas) en la primera hora: es el
  -- ingreso, no completar un pendiente. Fuera de eso, el médico de base no completa.
  if not (e.ingresado_por = app.personal_actual() and e.creado_en > now() - interval '1 hour') then
    perform app.exigir_quien_completa();
  end if;
  select * into p from public.pendientes where id = p_pendiente for update;
  if p.estado = 'abierto' and p_decision = 'no_aplica' then
    if v_nota is null then
      raise exception 'Elige por qué ya no aplica' using errcode = '22023';
    end if;
    if v_nota ~ '[[:cntrl:]]' or length(v_nota) > 120 then
      raise exception 'Motivo inválido (hasta 120 caracteres)' using errcode = '22023';
    end if;
    if not app.es_jefe()
       and p.creado_por is distinct from app.personal_actual()
       and now() >= p.nacio_en + interval '10 minutes' then
      raise exception 'Pasados 10 minutos, solo el jefe marca "No aplica" en un pendiente que no agregaste'
        using errcode = '42501';
    end if;
  end if;
  -- Laboratorios en su primer tiempo: el «Hecho» es «ya se pidió» (sin hoja de Argus).
  if p.estado = 'abierto' and p_decision = 'hecho' and p.tipo = any (app.tipos_de_laboratorio_con_resultado())
     and not exists (select from public.pendiente_solicitudes x
                      where x.servicio_id = v_servicio and x.pendiente_id = p.id and x.deshecha_en is null) then
    s := app.registrar_solicitud(p, 'sin_imprimir', null, null, null);
    return jsonb_build_object('pendiente', to_jsonb(p), 'siguiente', to_jsonb(p), 'solicitud', to_jsonb(s),
                              'avanzo', true);
  end if;
  -- «Otro» se cierra diciendo cómo: nota o foto (decisión 2).
  if p.estado = 'abierto' and p_decision = 'hecho' and p.tipo = 'otro' and v_nota is null
     and not exists (select from public.adjuntos j join public.archivos a on a.id = j.archivo_id
                      where j.pendiente_id = p.id and j.servicio_id = v_servicio
                        and a.subido_en is not null and a.anulado_en is null) then
    raise exception 'Di cómo se cumplió: escribe una nota o agrega una foto' using errcode = '22023',
      hint = 'falta_evidencia';
  end if;
  if p.estado = 'abierto' then
    update public.pendientes
       set estado = case p_decision when 'no_aplica' then 'cancelado' else 'resuelto' end::public.estado_pendiente,
           cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = p_decision,
           cierre_nota = coalesce(v_nota, case p_decision when 'consulta_externa' then 'Se resuelve en consulta externa' end)
     where id = p.id returning * into p;
    if p_decision = 'no_aplica' and p.tipo = 'envio_tercer_nivel' and e.envio_tercer_nivel then
      update public.estancias
         set envio_tercer_nivel = false, envio_tercer_nivel_en = null, envio_tercer_nivel_folio = null
       where id = e.id;
    end if;
    perform app.recalcular_estado(e.id);
  end if;
  return jsonb_build_object('pendiente', to_jsonb(p), 'siguiente', null, 'avanzo', false);
end $$;

-- ── 6. Primer tiempo: «Ya la entregué sin imprimir» ─────────────────────────────
create or replace function app.fn_pendiente_solicitar(p_pendiente uuid, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_estancia uuid;
  p public.pendientes;
  s public.pendiente_solicitudes;
begin
  perform app.exigir_quien_completa();
  if p_clave is not null then
    select * into s from public.pendiente_solicitudes x
     where x.servicio_id = v_servicio and x.clave_idempotencia = p_clave;
    if s.id is not null then
      return jsonb_build_object('pendiente_id', s.pendiente_id, 'solicitud', to_jsonb(s), 'repetida', true);
    end if;
  end if;
  select x.estancia_id into v_estancia from public.pendientes x
   where x.id = p_pendiente and x.servicio_id = v_servicio;
  if v_estancia is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  perform app.censo_tomar_estancia(v_estancia);
  select * into p from public.pendientes where id = p_pendiente for update;
  if p.estado <> 'abierto' then
    raise exception 'Ese pendiente ya se cerró' using errcode = 'P0001';
  end if;
  if not app.pendiente_de_solicitud(p.tipo) then
    raise exception 'Ese pendiente no es una solicitud' using errcode = '22023';
  end if;
  s := app.registrar_solicitud(p, 'sin_imprimir', null, null, p_clave);
  return jsonb_build_object('pendiente_id', p.id, 'solicitud', to_jsonb(s), 'repetida', false);
end $$;

-- ── 7. Deshacer: también regresa al tiempo anterior ─────────────────────────────
-- Igual que 0141 salvo: un pendiente ABIERTO en «recabar» regresa a «pedir» (la solicitud queda
-- deshecha; la hoja impresa sigue registrada, el papel ya salió). Lo hace quien la registró en sus
-- primeros 10 minutos, o el jefe.
create or replace function app.fn_deshacer_pendiente(p_pendiente uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_estancia uuid;
  e public.estancias;
  p public.pendientes;
  n public.pendientes;
  c public.pendientes;
  s public.pendiente_solicitudes;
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
    select * into s from public.pendiente_solicitudes x
     where x.servicio_id = v_servicio and x.pendiente_id = p.id and x.deshecha_en is null
       for update;
    if s.id is null then
      -- Nada que deshacer: sigue abierto (y en su primer tiempo).
      return jsonb_build_object('pendiente', to_jsonb(p), 'cancelado', null, 'solicitud_deshecha', null);
    end if;
    if not app.es_jefe() and s.registrada_por is distinct from app.personal_actual() then
      raise exception 'Solo quien la registró puede deshacerla' using errcode = '42501';
    end if;
    if not app.es_jefe() and s.creado_en < now() - interval '10 minutes' then
      raise exception 'Ya pasó el tiempo para deshacer' using errcode = 'P0001';
    end if;
    update public.pendiente_solicitudes set deshecha_en = now(), deshecha_por = app.personal_actual()
     where id = s.id returning * into s;
    return jsonb_build_object('pendiente', to_jsonb(p), 'cancelado', null, 'solicitud_deshecha', to_jsonb(s));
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

  -- El "¿ya se tomaron?" que abrió este cierre antes de 0401 (cadena), si nadie lo ha tocado.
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

-- ── 8. Imprimir la solicitud cumple el primer tiempo ────────────────────────────
-- Igual que 0391 salvo: si la hoja va ligada a un pendiente de solicitud abierto en su primer
-- tiempo y es SU formato, en la misma operación queda registrada la solicitud impresa (folio,
-- quién, cuándo) y el pendiente pasa a «recabar». Un médico de base no imprime ligado a un
-- pendiente (decisión 5); sin pendiente, sí.
create or replace function app.fn_emitir_formato(
  p_estancia uuid, p_formato text, p_contenido jsonb, p_pendiente uuid, p_clave uuid
) returns public.formatos_emitidos
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_persona uuid := app.personal_actual();
  v_unidad uuid;
  v_tipo public.tipo_pendiente;
  v_folio integer;
  v_fila public.formatos_emitidos;
  p public.pendientes;
begin
  if p_clave is null then
    raise exception 'Falta la clave de la emisión' using errcode = '22023';
  end if;
  -- Repetir con la misma clave devuelve la misma hoja (doble toque, reintento de red).
  select * into v_fila from public.formatos_emitidos f
   where f.servicio_id = v_servicio and f.clave_idempotencia = p_clave;
  if found then
    return v_fila;
  end if;
  if p_formato is null or not (p_formato = any (app.formatos_imprimibles())) then
    raise exception 'Formato desconocido' using errcode = '22023';
  end if;
  if p_contenido is null or not app.contenido_formato_valido(p_formato, p_contenido) then
    raise exception 'Lo capturado para el formato está mal formado' using errcode = '22023';
  end if;
  select e.unidad_id into v_unidad from public.estancias e
   where e.id = p_estancia and e.servicio_id = v_servicio and e.invalidada_en is null;
  if v_unidad is null then
    raise exception 'Paciente no encontrado en este servicio' using errcode = 'P0002';
  end if;
  if p_pendiente is not null then
    perform app.exigir_quien_completa();
    select x.tipo into v_tipo from public.pendientes x
     where x.id = p_pendiente and x.servicio_id = v_servicio and x.estancia_id = p_estancia;
    if v_tipo is null then
      raise exception 'Pendiente no encontrado en este paciente' using errcode = 'P0002';
    end if;
    if not (p_formato = any (app.formatos_de_pendiente(v_tipo))) then
      raise exception 'Ese pendiente no se pide con este formato' using errcode = '22023';
    end if;
    -- Mismo orden de candados que las demás operaciones: estancia y luego el pendiente.
    perform 1 from public.estancias e where e.id = p_estancia and e.servicio_id = v_servicio for update;
    select * into p from public.pendientes x where x.id = p_pendiente for update;
  end if;
  -- Folio consecutivo por servicio: un candado por servicio mientras se asigna.
  perform pg_advisory_xact_lock(hashtextextended('formatos_folio:' || v_servicio::text, 0));
  select coalesce(max(f.folio), 0) + 1 into v_folio
    from public.formatos_emitidos f where f.servicio_id = v_servicio;
  insert into public.formatos_emitidos
    (unidad_id, servicio_id, estancia_id, pendiente_id, formato, folio, contenido,
     clave_idempotencia, emitido_por)
  values (v_unidad, v_servicio, p_estancia, p_pendiente, p_formato, v_folio, p_contenido,
          p_clave, v_persona)
  returning * into v_fila;
  if p.id is not null and p.estado = 'abierto' and app.pendiente_de_solicitud(p.tipo)
     and p_formato = (app.formatos_de_pendiente(p.tipo))[1] then
    perform app.registrar_solicitud(p, 'impresa', v_fila.id, v_fila.folio, null);
  end if;
  return v_fila;
end $$;

-- ── 9. Asignar (jefe y médico de base) ─────────────────────────────────────────
-- Asigna un pendiente abierto a un residente activo del servicio (o lo deja «a quien lo tome»
-- con p_para nulo). El jefe dirige; el médico de base asigna (decisiones 3 y 5). Un prioritario del
-- jefe se dirige con su propia operación (avisos y rondas, 0380).
create or replace function app.fn_asignar_pendiente(p_pendiente uuid, p_para uuid default null,
                                                    p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_jefe boolean := app.es_jefe();
  v_yo public.personal;
  v_para public.personal;
  v_previa public.pendiente_asignaciones;
  v_asig public.pendiente_asignaciones;
  v_prioridad uuid;
  p public.pendientes;
begin
  select * into v_yo from public.personal x
   where x.id = app.personal_actual() and x.servicio_id = v_servicio and x.activo;
  if not v_jefe and (v_yo.id is null or v_yo.tipo <> 'medico_base') then
    raise exception 'Solo el jefe o un médico de base asigna pendientes' using errcode = '42501';
  end if;
  if p_clave is not null then
    select * into v_asig from public.pendiente_asignaciones a
     where a.servicio_id = v_servicio and a.clave_idempotencia = p_clave;
    if v_asig.id is not null then
      return jsonb_build_object('pendiente_id', v_asig.pendiente_id, 'asignada_a', v_asig.asignada_a,
                                'repetida', true);
    end if;
  end if;
  select * into p from public.pendientes x where x.id = p_pendiente and x.servicio_id = v_servicio;
  if p.id is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  perform app.censo_tomar_estancia(p.estancia_id);
  select * into p from public.pendientes x where x.id = p_pendiente for update;
  if p.estado <> 'abierto' then
    raise exception 'Ese pendiente ya se cerró' using errcode = 'P0001';
  end if;
  if p_para is not null then
    v_para := app.residente_activo(v_servicio, p_para);
    if v_para.id is null then
      raise exception 'Elige un residente activo del servicio' using errcode = '22023';
    end if;
  end if;
  select r.id into v_prioridad from public.pendiente_prioridades r
   where r.servicio_id = v_servicio and r.pendiente_id = p.id and r.retirada_en is null;
  if v_prioridad is not null then
    if not v_jefe then
      raise exception 'Es prioritario del jefe: lo dirige el jefe' using errcode = '42501';
    end if;
    perform app.fn_prioridad_dirigir(v_prioridad, p_para);
    return jsonb_build_object('pendiente_id', p.id, 'asignada_a', p_para, 'repetida', false, 'prioritario', true);
  end if;
  select * into v_previa from public.pendiente_asignaciones a
   where a.servicio_id = v_servicio and a.pendiente_id = p.id and a.retirada_en is null
     for update;
  if v_previa.asignada_a is not distinct from p_para then
    return jsonb_build_object('pendiente_id', p.id, 'asignada_a', p_para, 'repetida', true);
  end if;
  if v_previa.id is not null then
    update public.pendiente_asignaciones set retirada_en = now(), retirada_por = v_yo.id
     where id = v_previa.id;
  end if;
  if p_para is not null then
    insert into public.pendiente_asignaciones
      (unidad_id, servicio_id, pendiente_id, estancia_id, asignada_a, asignada_por, origen, clave_idempotencia)
    values (p.unidad_id, v_servicio, p.id, p.estancia_id, p_para, v_yo.id,
            case when v_jefe then 'jefe' else 'medico_base' end, p_clave);
  end if;
  return jsonb_build_object('pendiente_id', p.id, 'asignada_a', p_para, 'repetida', false);
end $$;

-- ── 10. Lectura: solicitudes vigentes de los pendientes abiertos ────────────────
-- Lectura pequeña aparte (no toca app.censo_filas ni su prueba 230), en paralelo con el censo,
-- como app.asignaciones_de_pendientes (0352).
create or replace function app.solicitudes_de_pendientes() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_servicio uuid := app.servicio_id();
begin
  if v_servicio is null then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  if coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'pendiente_id', s.pendiente_id, 'estancia_id', s.estancia_id, 'modo', s.modo,
             'folio', s.folio, 'formato', f.formato, 'formato_emitido_id', s.formato_emitido_id,
             'desde', s.desde, 'registrada_en', s.creado_en,
             'por', jsonb_build_object('id', m.id, 'nombre', m.nombre_completo, 'grado', re.grado))
           order by s.desde, s.id)
      from public.pendiente_solicitudes s
      join public.pendientes x on x.id = s.pendiente_id and x.servicio_id = v_servicio and x.estado = 'abierto'
      left join public.formatos_emitidos f on f.id = s.formato_emitido_id and f.servicio_id = v_servicio
      left join public.personal m on m.id = s.registrada_por and m.servicio_id = v_servicio
      left join public.residentes re on re.personal_id = m.id and re.servicio_id = v_servicio
     where s.servicio_id = v_servicio and s.deshecha_en is null), '[]'::jsonb);
end $$;

-- ── 11. Datos existentes ───────────────────────────────────────────────────────
-- Pendientes de solicitud abiertos con una hoja ORIGINAL de su formato ya emitida y ligada (h2):
-- quedan en «recabar» con esa hoja (la primera), su folio, quién y cuándo. Los demás, en «pedir».
insert into public.pendiente_solicitudes
  (unidad_id, servicio_id, pendiente_id, estancia_id, modo, formato_emitido_id, folio, desde, registrada_por,
   creado_en)
select distinct on (p.id) p.unidad_id, p.servicio_id, p.id, p.estancia_id, 'impresa', f.id, f.folio,
       f.emitido_en, f.emitido_por, f.emitido_en
  from public.pendientes p
  join public.formatos_emitidos f
    on f.pendiente_id = p.id and f.servicio_id = p.servicio_id and f.reimpresion_de is null
   and f.formato = (app.formatos_de_pendiente(p.tipo))[1]
 where p.estado = 'abierto' and app.pendiente_de_solicitud(p.tipo)
 order by p.id, f.emitido_en, f.folio;

-- ── Privilegios (misma lista en 999) ───────────────────────────────────────────
revoke all on function app.tipos_de_solicitud() from public, anon;
revoke all on function app.pendiente_de_solicitud(public.tipo_pendiente) from public, anon;
revoke all on function app.tipos_de_laboratorio_con_resultado() from public, anon;
grant execute on function app.tipos_de_solicitud() to authenticated, service_role;
grant execute on function app.pendiente_de_solicitud(public.tipo_pendiente) to authenticated, service_role;
grant execute on function app.tipos_de_laboratorio_con_resultado() to authenticated, service_role;
revoke all on function app.exigir_quien_completa() from public, anon, authenticated, service_role;
revoke all on function app.registrar_solicitud(public.pendientes, text, uuid, integer, uuid)
  from public, anon, authenticated, service_role;
revoke all on function app.fn_pendiente_solicitar(uuid, uuid) from public, anon, service_role;
grant execute on function app.fn_pendiente_solicitar(uuid, uuid) to authenticated;
revoke all on function app.fn_asignar_pendiente(uuid, uuid, uuid) from public, anon, service_role;
grant execute on function app.fn_asignar_pendiente(uuid, uuid, uuid) to authenticated;
revoke all on function app.solicitudes_de_pendientes() from public, anon, service_role;
grant execute on function app.solicitudes_de_pendientes() to authenticated;
