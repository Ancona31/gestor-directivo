-- Diagnóstico en dos partes (decisión del 30-nov, docs/decisiones/2026-11-30-entrevista-3.md):
--
--  · Código CIE-10 (estancias.diagnostico_cie10, del catálogo): opcional al ingresar; "Después"
--    deja el pendiente "Anotar código CIE-10".
--  · Complemento diagnóstico: el diagnóstico como lo maneja el servicio, texto libre y
--    obligatorio. Se REUTILIZA estancias.diagnostico_texto (ya era el texto libre del
--    diagnóstico); no se duplica la columna.
--  · En pantalla e impreso se muestra `CÓDIGO - Complemento` (formatoDiagnostico en
--    src/lib/dominio/censo/diagnostico.ts). La descripción oficial del CIE-10 solo sirve para
--    buscar el código.
--
-- Aquí:
--  · app.sincronizar_pendientes_diagnostico: abre o cierra los pendientes de regla
--    codigo_cie10 / complemento_diagnostico según lo que falte.
--  · app.fn_pendientes_diagnostico: la llama el embudo de ingreso después de ingresar.
--  · app.fn_corregir_diagnostico: corregir código, complemento y lado desde la ficha (mismos
--    permisos de captura que hoy editan la estancia; queda en la auditoría de estancias).
--  · app.grupo_pendiente: los dos tipos van a "Preguntas pendientes del ingreso".
--  · Datos existentes: el texto libre que ya había ES el complemento; las estancias activas con
--    código y sin complemento muestran el código y su descripción como respaldo y reciben el
--    pendiente "Escribir complemento diagnóstico"; las que tienen solo texto reciben
--    "Anotar código CIE-10".
-- Mismas reglas de 0042: security definer, search_path fijo, app.exigir_captura (vía
-- app.censo_tomar_estancia), candado estancia → filas hijas.

comment on column public.estancias.diagnostico_cie10 is
  'Código CIE-10 del diagnóstico (catálogo). Opcional al ingresar: sin él queda el pendiente codigo_cie10.';
comment on column public.estancias.diagnostico_texto is
  'Complemento diagnóstico: el diagnóstico como lo maneja el servicio (texto libre, obligatorio desde 0101). Se muestra "CÓDIGO - Complemento".';

-- ── Grupo de "Hoy en el piso" (igual que GRUPO_PENDIENTE en TS) ──────────────────
create or replace function app.grupo_pendiente(tipo public.tipo_pendiente) returns text
language sql immutable parallel safe as $$
  select case tipo::text
    when 'labs_prequirurgicos' then 'laboratorios' when 'labs_tomados' then 'laboratorios'
    when 'actualizar_labs' then 'laboratorios' when 'tomar_tsh' then 'laboratorios'
    when 'lab_especial' then 'laboratorios'
    when 'hb_posquirurgica' then 'hb_posquirurgica'
    when 'rx_torax' then 'rayos_x' when 'rx_control' then 'rayos_x'
    when 'ecg' then 'ecg' when 'vpo' then 'vpo' when 'vpa' then 'vpa'
    when 'envio_tercer_nivel' then 'tercer_nivel' when 'curacion' then 'curaciones'
    when 'donadores' then 'sangre' when 'transfundir' then 'sangre'
    when 'preguntar_cronicas' then 'preguntas' when 'preguntar_alergias' then 'preguntas'
    when 'preguntar_anticoagulante' then 'preguntas'
    when 'codigo_cie10' then 'preguntas' when 'complemento_diagnostico' then 'preguntas'
    when 'solicitar_ambulancia' then 'ambulancia'
    when 'a_cargo_otro_servicio' then 'otro_servicio'
    else 'otros' end
$$;

-- ── Pendientes del diagnóstico ──────────────────────────────────────────────────
-- De regla (uno por estancia y clave): lo que falta se abre, lo que ya está se cierra. Solo en
-- estancias vivas (sin egreso). Sin candado propio: quien la llama ya tomó la estancia (o es la
-- migración). Nadie la llama directo.
create or replace function app.sincronizar_pendientes_diagnostico(p_estancia uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias;
  v_sin_codigo boolean;
  v_sin_complemento boolean;
begin
  select * into e from public.estancias where id = p_estancia;
  if e.id is null or e.egreso_en is not null then
    return;
  end if;
  v_sin_codigo := e.diagnostico_cie10 is null;
  v_sin_complemento := nullif(trim(coalesce(e.diagnostico_texto, '')), '') is null;

  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, regla_clave, creado_por)
  select e.unidad_id, e.servicio_id, e.id, t.tipo::public.tipo_pendiente, 'regla', t.tipo, app.personal_actual()
    from (values ('codigo_cie10', v_sin_codigo), ('complemento_diagnostico', v_sin_complemento)) t (tipo, falta)
   where t.falta
  on conflict do nothing;

  if not v_sin_codigo then
    perform app.censo_cerrar_pendientes(e.id, array['codigo_cie10']::public.tipo_pendiente[], 'resuelto',
                                        'Código CIE-10 anotado');
  end if;
  if not v_sin_complemento then
    perform app.censo_cerrar_pendientes(e.id, array['complemento_diagnostico']::public.tipo_pendiente[],
                                        'resuelto', 'Complemento diagnóstico escrito');
  end if;
end $$;

-- Tras ingresar: el embudo la llama si dejó el código para "Después" (idempotente).
create or replace function app.fn_pendientes_diagnostico(p_estancia uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
begin
  perform app.sincronizar_pendientes_diagnostico(e.id);
  perform app.recalcular_estado(e.id);
  return jsonb_build_object('estancia_id', e.id,
    'pendientes', coalesce((select jsonb_agg(p.tipo order by p.tipo) from public.pendientes p
                             where p.estancia_id = e.id and p.estado = 'abierto'
                               and p.tipo in ('codigo_cie10', 'complemento_diagnostico')), '[]'::jsonb));
end $$;

-- ── Corregir el diagnóstico desde la ficha ──────────────────────────────────────
-- Código (opcional mientras no haya uno: un código ya anotado se cambia, no se quita),
-- complemento (obligatorio) y lado (obligatorio si el código lo admite; si no se manda, se lee
-- del complemento o se conserva el que tenía con el mismo código). Sin cambios no escribe nada.
-- La auditoría de estancias registra quién, cuándo, antes y después.
create or replace function app.fn_corregir_diagnostico(
  p_estancia uuid,
  p_diagnostico_cie10 text,
  p_complemento text,
  p_lado public.lado_diagnostico default null,
  p_version integer default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia, p_version);
  v_cie10 text := app.normalizar_cie10(nullif(trim(coalesce(p_diagnostico_cie10, '')), ''));
  v_complemento text := nullif(regexp_replace(trim(coalesce(p_complemento, '')), '\s+', ' ', 'g'), '');
  v_admite boolean;
  v_lado public.lado_diagnostico;
  v_cambio boolean;
begin
  if v_complemento is null or length(v_complemento) < 3 then
    raise exception 'Escribe el complemento diagnóstico' using errcode = '22023';
  end if;
  if length(v_complemento) > 300 then
    raise exception 'El complemento diagnóstico es muy largo (máximo 300 caracteres)' using errcode = '22023';
  end if;
  if v_cie10 is not null and not exists (select from public.cat_diagnosticos d where d.cie10 = v_cie10) then
    raise exception 'El código CIE-10 no está en el catálogo' using errcode = '22023';
  end if;
  if v_cie10 is null and e.diagnostico_cie10 is not null then
    raise exception 'El código CIE-10 ya anotado se cambia por otro, no se quita' using errcode = '22023';
  end if;

  v_admite := coalesce((select d.admite_lado from public.cat_diagnosticos d where d.cie10 = v_cie10), false);
  v_lado := coalesce(p_lado,
                     case when v_admite then app.lado_de_texto(v_complemento) end,
                     case when v_cie10 is not distinct from e.diagnostico_cie10 then e.lado end);
  if v_admite and v_lado is null then
    raise exception 'Falta el lado del diagnóstico (derecho, izquierdo, bilateral o no aplica)' using errcode = '22023';
  end if;

  v_cambio := v_cie10 is distinct from e.diagnostico_cie10
           or v_complemento is distinct from e.diagnostico_texto
           or v_lado is distinct from e.lado;
  if v_cambio then
    update public.estancias
       set diagnostico_cie10 = v_cie10, diagnostico_texto = v_complemento, lado = v_lado
     where id = e.id;
  end if;
  perform app.sincronizar_pendientes_diagnostico(e.id);
  perform app.recalcular_estado(e.id);
  select * into e from public.estancias where id = e.id;
  return jsonb_build_object('estancia_id', e.id, 'cambio', v_cambio, 'version', e.version,
    'diagnostico', jsonb_build_object('cie10', e.diagnostico_cie10, 'texto', e.diagnostico_texto, 'lado', e.lado));
end $$;

-- ── Datos existentes ────────────────────────────────────────────────────────────
-- El texto libre ya es el complemento: nada que mover. Las estancias vivas reciben lo que les
-- falte (código o complemento) como pendiente de regla.
do $$
declare r record;
begin
  for r in select e.id from public.estancias e
            where e.egreso_en is null
              and (e.diagnostico_cie10 is null or nullif(trim(coalesce(e.diagnostico_texto, '')), '') is null)
  loop
    perform app.sincronizar_pendientes_diagnostico(r.id);
  end loop;
end $$;

-- ── Ejecución ──────────────────────────────────────────────────────────────────
revoke all on function app.sincronizar_pendientes_diagnostico(uuid) from public, anon, authenticated;
revoke all on function app.fn_pendientes_diagnostico(uuid) from public, anon;
revoke all on function app.fn_corregir_diagnostico(uuid, text, text, public.lado_diagnostico, integer)
  from public, anon;
grant execute on function app.fn_pendientes_diagnostico(uuid) to authenticated;
grant execute on function app.fn_corregir_diagnostico(uuid, text, text, public.lado_diagnostico, integer)
  to authenticated;
