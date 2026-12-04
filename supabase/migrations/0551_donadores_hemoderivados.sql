-- 0551 · Donadores → solicitud de hemoderivados (Ángel, 4 dic: «los donadores usan el formato de
-- solicitud de hemoderivados»; docs/especificacion/origen/iniciar-protocolo-y-material.md, sección
-- «Donadores»).
--
-- Hasta aquí «Donadores de sangre» se cerraba con una nota (la decisión del 3-dic decía «preguntar»).
-- Ahora es un pendiente de «pedir» con sus dos tiempos, como el material de osteosíntesis (t3):
--   1. imprimir la solicitud de hemoderivados (formato «transfusion», ya en app.formatos_de_pendiente
--      desde 0391) → el primer tiempo queda cumplido con su folio;
--   2. «Confirmar donadores» → «Ya están los donadores» (cierre «Ya está», con nota opcional).
--
-- Sin duplicar la hoja: si el paciente ya tiene la solicitud de transfusión impresa (pendiente
-- «Transfundir» abierto con su hoja vigente), el pendiente de donadores nace en su segundo tiempo con
-- ESA hoja y ese folio. Y si se pide donadores y después se imprime la de «Transfundir», la misma hoja
-- cumple también el primer tiempo de los donadores que esperaban. «Deshacer» esa impresión en
-- «Transfundir» deshace también lo que compartió. Al revés no: «Transfundir» pide paquetes con
-- urgencia y lleva su propia hoja aunque los donadores ya tengan una.
--
-- Todo dentro del servicio de la fila (disparadores); nada llega del cliente.

-- ── 1. Donadores es un pendiente de solicitud ──────────────────────────────────
create or replace function app.tipos_de_solicitud() returns public.tipo_pendiente[]
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select array['labs_prequirurgicos', 'actualizar_labs', 'tomar_tsh', 'hb_posquirurgica', 'lab_especial',
               'rx_lesion', 'rx_torax', 'rx_control', 'ecg', 'vpo', 'vpa', 'interconsulta', 'otra_unidad',
               'transfundir', 'hoja_quirurgica', 'consentimiento',
               'material_osteosintesis', 'estudio_gabinete', 'donadores']::public.tipo_pendiente[]
$$;

-- ── 2. La hoja de transfusión vigente de un paciente ───────────────────────────
-- La más reciente impresa y vigente de un «Transfundir» abierto (invoker, sin grant).
create or replace function app.hoja_transfusion_vigente(p_servicio uuid, p_estancia uuid)
returns public.pendiente_solicitudes
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select s.* from public.pendiente_solicitudes s
    join public.pendientes t on t.id = s.pendiente_id and t.servicio_id = s.servicio_id
    join public.formatos_emitidos f on f.id = s.formato_emitido_id and f.servicio_id = s.servicio_id
   where s.servicio_id = p_servicio and s.estancia_id = p_estancia and s.modo = 'impresa'
     and s.deshecha_en is null and t.tipo = 'transfundir' and t.estado = 'abierto' and f.formato = 'transfusion'
   order by s.creado_en desc, s.id
   limit 1
$$;

-- Da por cumplido el primer tiempo de los donadores abiertos (sin solicitud vigente) de un paciente
-- con la hoja `s`. Devuelve cuántos.
create or replace function app.donadores_con_hoja(s public.pendiente_solicitudes, p_solo uuid default null)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare n integer;
begin
  if s.id is null then
    return 0;
  end if;
  insert into public.pendiente_solicitudes
    (unidad_id, servicio_id, pendiente_id, estancia_id, modo, formato_emitido_id, folio, registrada_por)
  select d.unidad_id, d.servicio_id, d.id, d.estancia_id, 'impresa', s.formato_emitido_id, s.folio,
         coalesce(app.personal_actual(), s.registrada_por)
    from public.pendientes d
   where d.servicio_id = s.servicio_id and d.estancia_id = s.estancia_id and d.tipo = 'donadores'
     and d.estado = 'abierto' and (p_solo is null or d.id = p_solo)
     and not exists (select from public.pendiente_solicitudes x
                      where x.servicio_id = d.servicio_id and x.pendiente_id = d.id and x.deshecha_en is null)
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- Nace un pendiente de donadores (no reabierto: ese hereda lo suyo, 0401): si ya hay hoja de
-- transfusión impresa, nace en «Confirmar donadores» con ella.
create or replace function app.donadores_al_nacer() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.tipo = 'donadores' and new.estado = 'abierto' and new.anterior_id is null then
    perform app.donadores_con_hoja(app.hoja_transfusion_vigente(new.servicio_id, new.estancia_id), new.id);
  end if;
  return null;
end $$;
create trigger donadores_al_nacer after insert on public.pendientes
  for each row execute function app.donadores_al_nacer();

-- Se imprime la de «Transfundir»: los donadores que esperaban su hoja la comparten.
create or replace function app.donadores_al_imprimir() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.modo = 'impresa' and new.deshecha_en is null and new.heredada_de is null
     and exists (select from public.pendientes t
                  join public.formatos_emitidos f on f.id = new.formato_emitido_id and f.servicio_id = new.servicio_id
                 where t.id = new.pendiente_id and t.servicio_id = new.servicio_id and t.tipo = 'transfundir'
                   and f.formato = 'transfusion') then
    perform app.donadores_con_hoja(new);
  end if;
  return null;
end $$;
create trigger donadores_al_imprimir after insert on public.pendiente_solicitudes
  for each row execute function app.donadores_al_imprimir();

-- «Deshacer» la impresión de «Transfundir»: lo que compartió esa hoja después también se deshace.
create or replace function app.donadores_al_deshacer() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if old.deshecha_en is null and new.deshecha_en is not null and new.modo = 'impresa'
     and exists (select from public.pendientes t
                  where t.id = new.pendiente_id and t.servicio_id = new.servicio_id and t.tipo = 'transfundir') then
    update public.pendiente_solicitudes x
       set deshecha_en = new.deshecha_en, deshecha_por = new.deshecha_por
      from public.pendientes d
     where x.servicio_id = new.servicio_id and x.formato_emitido_id = new.formato_emitido_id
       and x.deshecha_en is null and x.creado_en >= new.creado_en
       and d.id = x.pendiente_id and d.servicio_id = x.servicio_id and d.tipo = 'donadores';
  end if;
  return null;
end $$;
create trigger donadores_al_deshacer after update of deshecha_en on public.pendiente_solicitudes
  for each row execute function app.donadores_al_deshacer();

-- ── Privilegios (misma lista en 999) ───────────────────────────────────────────
revoke all on function app.hoja_transfusion_vigente(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function app.donadores_con_hoja(public.pendiente_solicitudes, uuid)
  from public, anon, authenticated, service_role;
revoke all on function app.donadores_al_nacer() from public, anon, authenticated, service_role;
revoke all on function app.donadores_al_imprimir() from public, anon, authenticated, service_role;
revoke all on function app.donadores_al_deshacer() from public, anon, authenticated, service_role;
