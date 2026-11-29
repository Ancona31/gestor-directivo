-- Decisiones del 29-nov-2026 (docs/decisiones/2026-11-29-embudos.md, con la entrevista): el
-- modelo del censo que cambia. Las reglas van en 0046, las operaciones en 0047 y las lecturas
-- en 0048.
--
--  1. Protocolo prequirúrgico por estancia (estancias.requiere_protocolo). Sin protocolo no hay
--     pendientes de protocolo y el paciente entra "En evolución" con motivo "Manejo médico".
--  2. Posquirúrgico: el tratante es el cirujano, o el titular cuando el cirujano lo suplió
--     (estancias.suplente_cirujano_id / suplente_de_id). Cirugía mayor para la Hb de control:
--     cat_procedimientos.hb_control (lo edita el jefe) y la lista de CIE-10 hb_control_cie10 de
--     la configuración del censo.
--  3. TSH con cortes 0.4 / 4.5 / 10 mUI/L en la configuración.
--  4. Lado del diagnóstico (estancias.lado), obligatorio cuando cat_diagnosticos.admite_lado.
--     También los campos opcionales de la entrega de guardia: manejo inicial (inmovilización) y
--     tratamiento que requiere.
--  6. Actualización diaria de un toque (valor) con nota opcional; también para cualquier
--     paciente en evolución (pendiente_id nulo).
--  7. Egreso: medio (por sus medios o ambulancia; sugerida por la lista ambulancia_cie10) y la
--     decisión con que se cerró cada pendiente (pendientes.cierre_decision).
-- 10. Preparación prequirúrgica del día previo (cirugia_preparacion). La programación del
--     equipo B (cirugia_programaciones) todavía no existe: la fecha de la cirugía se guarda aquí
--     y la programación la fijará cuando exista (ver el reporte).

-- ── Configuración del censo (0040) ─────────────────────────────────────────────
-- Sale vias_sin_protocolo (lo reemplaza la pregunta por estancia). Entran los cortes de TSH y
-- las listas de CIE-10 por prefijo (editables por el jefe en banderas.censo).
create or replace function app.censo_valores_de_fabrica() returns jsonb
language sql immutable parallel safe as $$
  select jsonb_build_object(
    'hb_baja', 10,                    -- g/dL: amarillo; posquirúrgica: un solo aviso breve
    'hb_transfusion', 8,              -- g/dL posquirúrgica: "valorar transfusión"
    'tp_prolongado_seg', 15,          -- TP > 15 s: amarillo (bajo no es problema)
    'plaquetas_bajas', 150000,        -- < 150,000: amarillo
    'glucosa_no_operable', 200,       -- > 200: rojo, no operable
    'tsh_baja', 0.4,                  -- mUI/L: < 0.4 amarillo
    'tsh_alta', 4.5,                  -- > 4.5 amarillo
    'tsh_critica', 10,                -- > 10 rojo: probable hipotiroidismo sin control
    'edad_valoracion', 45,            -- > 45 años o comorbilidad: VPO y VPA
    'sangrado_sugiere_hb_ml', 100,    -- sangrado transquirúrgico > 100 ml: sugiere Hb
    'estancia_prolongada_dias', 7,
    'alerta_listo_alta_dias', 1,
    'alerta_en_evolucion_dias', 3,
    'cama_unica', true,
    'actualizacion_diaria', 'aviso',
    -- Cirugía mayor por diagnóstico (huesos largos o grandes): fémur y cadera, tibia (meseta,
    -- diáfisis, pilón), húmero proximal, acetábulo y pelvis.
    'hb_control_cie10', jsonb_build_array('S72', 'M16', 'S82.1', 'S82.2', 'S82.3', 'S82.7', 'S42.2',
                                          'S32.3', 'S32.4', 'S32.5', 'S32.7'),
    -- Ambulancia sugerida al egreso: cadera y fémur, huesos largos, pelvis, columna y hernia discal.
    'ambulancia_cie10', jsonb_build_array('S72', 'M16', 'S73', 'S42.2', 'S42.3', 'S42.4', 'S52.2', 'S52.3',
                                          'S52.4', 'S82.1', 'S82.2', 'S82.3', 'S82.7', 'S32', 'S33', 'S12',
                                          'S13', 'S22.0', 'S22.1', 'M41', 'M43', 'M48', 'M50', 'M51')
  )
$$;

-- ¿El CIE-10 empieza con alguno de los prefijos de la lista (jsonb de textos)?
create or replace function app.cie10_en_lista(cie10 text, lista jsonb) returns boolean
language sql immutable parallel safe as $$
  select cie10 is not null and jsonb_typeof(lista) = 'array'
     and exists (select from jsonb_array_elements_text(lista) p where app.cie10_empieza_con(cie10, p))
$$;

-- Motivos frecuentes de "En evolución" (§4; "Manejo médico" del 29-nov). El motivo es texto
-- obligatorio; esta lista son las opciones de un toque (src/lib/dominio/censo/etiquetas.ts).
create or replace function app.motivos_en_evolucion() returns text[]
language sql immutable parallel safe as $$
  select array['Manejo médico', 'Vigilancia posquirúrgica', 'Complicación posquirúrgica', 'Se agravó',
               'A cargo de otro servicio', 'Espera de estudio', 'Espera de envío a tercer nivel']
$$;

-- ── Catálogos ──────────────────────────────────────────────────────────────────
-- Lateralidad: lo propio del código (extremidades, cadera, acetábulo, articulaciones). Global,
-- como el catálogo (solo cambia por migración).
alter table public.cat_diagnosticos add column admite_lado boolean not null default false;
update public.cat_diagnosticos set admite_lado = true
 where cie10 ~ '^S[4-9]' or cie10 = 'S32.4' or cie10 = 'G56.0' or cie10 = 'T79.6'
    or cie10 ~ '^M(00|16|17|19|20|65|67|71|72|75|77|84|86|87)' or cie10 ~ '^T84';

-- Cirugía mayor por procedimiento (Hb de control). La edita el jefe; la fija un disparador al
-- dar de alta un procedimiento sin decirla: fémur, cadera, tibia, pelvis y húmero proximal.
alter table public.cat_procedimientos add column hb_control boolean;
create or replace function app.procedimiento_hb_control() returns trigger
language plpgsql as $$
begin
  if new.hb_control is null then
    new.hb_control := new.region_anatomica in ('femur', 'cadera', 'tibia', 'pelvis')
      or (new.region_anatomica = 'humero' and app.normalizar_busqueda(new.nombre) like '%PROXIMAL%');
  end if;
  return new;
end $$;
create trigger hb_control before insert or update on public.cat_procedimientos
  for each row execute function app.procedimiento_hb_control();
update public.cat_procedimientos set hb_control = null where hb_control is null;
alter table public.cat_procedimientos alter column hb_control set not null;
grant update (hb_control) on public.cat_procedimientos to authenticated;
grant insert (hb_control) on public.cat_procedimientos to authenticated;

-- ── Estancia ───────────────────────────────────────────────────────────────────
alter table public.estancias
  add column requiere_protocolo boolean not null default true,
  add column lado public.lado_diagnostico,
  add column manejo_inicial text check (length(trim(manejo_inicial)) between 1 and 500),
  add column tratamiento_requerido text check (length(trim(tratamiento_requerido)) between 1 and 500),
  add column suplente_cirujano_id uuid,
  add column suplente_de_id uuid,
  add column egreso_medio public.medio_egreso,
  add constraint estancias_suplente_cirujano_fk
    foreign key (suplente_cirujano_id, servicio_id) references public.personal (id, servicio_id),
  add constraint estancias_suplente_de_fk
    foreign key (suplente_de_id, servicio_id) references public.personal (id, servicio_id),
  add constraint estancias_suplencia
    check ((suplente_cirujano_id is null) = (suplente_de_id is null)
           and (suplente_cirujano_id is null or suplente_cirujano_id <> suplente_de_id)),
  add constraint estancias_egreso_medio
    check (egreso_medio is null or (egreso_en is not null and egreso_tipo <> 'defuncion'));
-- Datos de presentación que se completan desde el censo (como cama o diagnóstico).
grant update (lado, manejo_inicial, tratamiento_requerido) on public.estancias to authenticated;

-- Deshacer el egreso borra también su medio.
create or replace function app.censo_egreso_medio() returns trigger
language plpgsql as $$
begin
  if new.egreso_en is null then
    new.egreso_medio := null;
  end if;
  return new;
end $$;
create trigger censo_egreso_medio before update of egreso_en on public.estancias
  for each row execute function app.censo_egreso_medio();

-- ── Pendientes ─────────────────────────────────────────────────────────────────
alter table public.pendientes
  add column cierre_decision public.decision_pendiente,
  add constraint pendientes_cierre_decision check (cierre_decision is null or estado <> 'abierto'),
  add constraint pendientes_lab_especial check (tipo <> 'lab_especial' or descripcion is not null);
-- Laboratorio especial: como "otro", uno abierto por texto.
drop index public.pendientes_uno_abierto;
drop index public.pendientes_otro_abierto;
create unique index pendientes_uno_abierto on public.pendientes (estancia_id, tipo)
  where estado = 'abierto' and tipo not in ('otro', 'lab_especial');
create unique index pendientes_texto_abierto on public.pendientes (estancia_id, tipo, (lower(trim(descripcion))))
  where estado = 'abierto' and tipo in ('otro', 'lab_especial');

create or replace function app.censo_fila_fija() returns trigger
language plpgsql as $$
declare
  libres text[] := case tg_table_name
    when 'pendientes' then array['estado', 'cerrado_en', 'cerrado_por', 'cierre_nota', 'cierre_decision', 'datos',
                                 'version', 'actualizado_en']
    when 'cirugia_preparacion' then array['ayuno_en', 'ayuno_por', 'indicaciones_en', 'indicaciones_por',
                                          'suspender_anticoagulante_en', 'suspender_anticoagulante_por',
                                          'antibiotico_en', 'antibiotico_por', 'fecha_cirugia', 'version',
                                          'actualizado_en']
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
  elsif tg_table_name <> 'cirugia_preparacion' and to_jsonb(old) -> 'anulado_en' <> 'null'::jsonb
     and (to_jsonb(new) -> 'anulado_en', to_jsonb(new) -> 'anulado_motivo')
         is distinct from (to_jsonb(old) -> 'anulado_en', to_jsonb(old) -> 'anulado_motivo') then
    raise exception 'Una anulación no se deshace' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- ── Actualización diaria de un toque ───────────────────────────────────────────
alter table public.pendiente_actualizaciones
  alter column pendiente_id drop not null,
  alter column texto drop not null,
  add column valor public.valor_actualizacion,
  drop constraint pendiente_actualizaciones_texto_check,
  add constraint pendiente_actualizaciones_texto check (texto is null or length(trim(texto)) between 1 and 1000),
  add constraint pendiente_actualizaciones_algo check (valor is not null or texto is not null),
  add constraint pendiente_actualizaciones_regresa
    check (valor is distinct from 'regresa_ortopedia' or pendiente_id is not null);
create index pendiente_actualizaciones_estancia
  on public.pendiente_actualizaciones (estancia_id, fecha_bitacora, secuencia desc);

-- ── Preparación prequirúrgica del día previo ───────────────────────────────────
-- Una fila por cirugía programada: la fecha en que se opera y cuatro tareas marcables (cada una
-- con quién y cuándo; desmarcar las vuelve nulas y queda en la auditoría). "Suspender
-- anticoagulante" solo aplica si la estancia toma anticoagulante.
create table public.cirugia_preparacion (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null references public.servicios (id),
  cirugia_id uuid not null unique references public.cirugias (id),
  estancia_id uuid not null,
  fecha_cirugia date not null,
  ayuno_en timestamptz,
  ayuno_por uuid,
  indicaciones_en timestamptz,
  indicaciones_por uuid,
  suspender_anticoagulante_en timestamptz,
  suspender_anticoagulante_por uuid,
  antibiotico_en timestamptz,
  antibiotico_por uuid,
  version integer not null default 1,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (ayuno_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (indicaciones_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (suspender_anticoagulante_por, servicio_id) references public.personal (id, servicio_id),
  foreign key (antibiotico_por, servicio_id) references public.personal (id, servicio_id)
);
create index cirugia_preparacion_fecha on public.cirugia_preparacion (servicio_id, fecha_cirugia);

create trigger tocar before update on public.cirugia_preparacion
  for each row execute function app.tocar_fila();
create trigger fila_fija before update on public.cirugia_preparacion
  for each row execute function app.censo_fila_fija();

alter table public.cirugia_preparacion enable row level security;
alter table public.cirugia_preparacion force row level security;
revoke all on public.cirugia_preparacion from anon, authenticated;
grant select on public.cirugia_preparacion to authenticated;
create policy cirugia_preparacion_leer on public.cirugia_preparacion for select to authenticated
  using (servicio_id = (select app.servicio_id())
         and (select app.ambito()) in ('jefe', 'personal', 'quirofano'));
call auditoria.activar('public.cirugia_preparacion', '{version}');

-- ── Ejecución ──────────────────────────────────────────────────────────────────
grant execute on function app.cie10_en_lista(text, jsonb) to authenticated, service_role;
grant execute on function app.motivos_en_evolucion() to authenticated, service_role;
-- app.procedimiento_hb_control y app.censo_egreso_medio: disparadores, sin grant.
