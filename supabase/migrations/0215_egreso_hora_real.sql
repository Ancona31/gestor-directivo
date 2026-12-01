-- 0215 · Hora real del egreso (f1-cierre-piso, punto 6)
--
-- Hasta hoy `estancias.egreso_en` la ponía el servidor al capturar: un egreso registrado tarde
-- alargaba la estancia y falseaba los indicadores (docs/indicadores/mapa-argus.md: días estancia,
-- ocupación). Ahora el embudo de egreso (alta, defunción, traslado, alta voluntaria) dice «Ahora»
-- por omisión (un toque, igual que antes) u «otra hora» anterior.
--
--  · egreso_en: la hora en que egresó (la que se declara). Nunca futura ni anterior al ingreso.
--  · egreso_capturado_en (nueva): cuándo se registró. La pone SOLO un disparador (el cliente no
--    la manda ni la puede escribir: no hay grant de update en esa columna), como creado_en del
--    ingreso. Nunca es anterior a egreso_en (check).
--  · egreso_registrado_despues (nueva, generada): marca el egreso que se registró más de un minuto
--    después de ocurrir. Queda a la vista de los indicadores y de la auditoría.
--  · registro_invalido sigue igual (lo pone retirar/anular con su propia hora) y sigue excluido.
--  · Deshacer el egreso: el corte de las 07:00 se mide con la hora de CAPTURA (si no, un egreso de
--    las 06:30 registrado a las 07:30 ya no lo podría deshacer quien lo capturó).
--
-- Egresos anteriores a esta migración: egreso_capturado_en queda nulo (no se sabe); no se marcan.

alter table public.estancias add column if not exists egreso_capturado_en timestamptz;
alter table public.estancias add column if not exists egreso_registrado_despues boolean
  generated always as (
    egreso_capturado_en is not null and egreso_capturado_en - egreso_en > interval '1 minute'
  ) stored;

alter table public.estancias drop constraint if exists estancias_egreso_capturado;
alter table public.estancias add constraint estancias_egreso_capturado
  check (egreso_capturado_en is null or (egreso_en is not null and egreso_en <= egreso_capturado_en));

comment on column public.estancias.egreso_capturado_en is
  'Cuándo se registró el egreso (lo pone el disparador estancia_egreso_sello). egreso_en es la hora declarada.';
comment on column public.estancias.egreso_registrado_despues is
  'El egreso se registró más de un minuto después de la hora declarada (egreso_en).';

-- ── Sello de captura: solo el disparador lo escribe ───────────────────────────
-- greatest(now(), egreso_en): el egreso inmediato usa greatest(now(), ingreso_en) (un ingreso
-- confirmado después de que empezó esta transacción), así nunca queda «capturado antes».
create or replace function app.estancia_egreso_sello() returns trigger
language plpgsql as $$
begin
  if new.egreso_en is null then
    new.egreso_capturado_en := null;
  elsif tg_op = 'INSERT' or old.egreso_en is null then
    new.egreso_capturado_en := greatest(now(), new.egreso_en);
  else
    new.egreso_capturado_en := old.egreso_capturado_en;
  end if;
  return new;
end $$;
revoke all on function app.estancia_egreso_sello() from public, anon, authenticated, service_role;

drop trigger if exists estancia_egreso_sello on public.estancias;
create trigger estancia_egreso_sello before insert or update on public.estancias
  for each row execute function app.estancia_egreso_sello();

-- ── Egreso desde el censo con la hora real ─────────────────────────────────────
-- Igual que 0094 más p_egreso_en (nulo = ahora). La validación es de la base: nunca futura (contra
-- el reloj del servidor) ni anterior al ingreso.
drop function if exists app.fn_egresar_censo(uuid, public.tipo_egreso, public.medio_egreso, text, text, jsonb, text);
create or replace function app.fn_egresar_censo(
  p_estancia uuid,
  p_tipo public.tipo_egreso,
  p_medio public.medio_egreso default null,
  p_ambulancia text default null,
  p_pendientes text default null,
  p_decisiones jsonb default '[]',
  p_destino text default null,
  p_egreso_en timestamptz default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
  d record;
  n integer := 0;
  v_ambulancia text := coalesce(p_ambulancia, 'disponible');
  v_destino text := app.texto_destino(p_destino);
begin
  if p_tipo is null then
    raise exception 'Falta el tipo de egreso' using errcode = '22023';
  end if;
  if p_tipo = 'registro_invalido' then
    raise exception 'Un registro inválido se retira o se anula, no se egresa' using errcode = '22023';
  end if;
  select * into e from public.estancias where id = p_estancia and servicio_id = v_servicio;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  if e.egreso_en is not null and e.egreso_tipo = p_tipo then
    return jsonb_build_object('estancia_id', e.id, 'egresado', true, 'repetido', true, 'estado', e.estado,
                              'pendientes_cerrados', 0, 'egreso_en', e.egreso_en,
                              'egreso_capturado_en', e.egreso_capturado_en);
  end if;
  if p_egreso_en is not null and p_egreso_en > now() then
    raise exception 'La hora del egreso no puede ser futura' using errcode = '22023';
  end if;
  if p_egreso_en is not null and p_egreso_en < e.ingreso_en then
    raise exception 'La hora del egreso no puede ser anterior al ingreso' using errcode = '22023';
  end if;
  if p_tipo = 'defuncion' and p_medio is not null then
    raise exception 'El medio de egreso no aplica en defunción' using errcode = '22023';
  end if;
  if p_tipo <> 'defuncion' and p_medio is null then
    raise exception 'Indica el medio de egreso (por sus medios o ambulancia)' using errcode = '22023';
  end if;
  if v_destino is not null and p_tipo <> 'traslado' then
    raise exception 'La unidad de destino solo aplica al traslado' using errcode = '22023';
  end if;
  if v_ambulancia not in ('disponible', 'solicitada', 'no_solicitada') then
    raise exception 'Ambulancia: disponible, solicitada o no_solicitada' using errcode = '22023';
  end if;
  if p_pendientes is not null and p_pendientes not in ('resueltos', 'no_aplican', 'uno_por_uno') then
    raise exception 'Pendientes: resueltos, no_aplican o uno_por_uno' using errcode = '22023';
  end if;
  e := app.censo_tomar_estancia(p_estancia);

  -- Necesita ambulancia y no está: alta demorada "Sin ambulancia", sin egresar.
  if p_medio = 'ambulancia' and v_ambulancia <> 'disponible' then
    if v_ambulancia = 'no_solicitada' then
      perform app.fn_crear_pendiente(e.id, 'solicitar_ambulancia');
    end if;
    if e.estado <> 'alta_demorada' then
      update public.estancias
         set estado = 'alta_demorada', estado_manual = true, estado_motivo = 'Sin ambulancia'
       where id = e.id returning * into e;
    end if;
    return jsonb_build_object('estancia_id', e.id, 'egresado', false, 'repetido', false, 'estado', e.estado,
                              'pendientes_cerrados', 0);
  end if;

  if p_medio = 'ambulancia' then
    update public.pendientes
       set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'hecho',
           cierre_nota = 'Ambulancia disponible al egreso'
     where estancia_id = e.id and tipo = 'solicitar_ambulancia' and estado = 'abierto';
  end if;
  if p_pendientes in ('resueltos', 'no_aplican') then
    update public.pendientes
       set estado = case p_pendientes when 'resueltos' then 'resuelto' else 'cancelado' end::public.estado_pendiente,
           cerrado_en = now(), cerrado_por = app.personal_actual(),
           cierre_decision = case p_pendientes when 'resueltos' then 'hecho' else 'no_aplica' end::public.decision_pendiente,
           cierre_nota = 'Al egreso: ' || case p_pendientes when 'resueltos' then 'ya se resolvieron' else 'ya no aplican' end
     where estancia_id = e.id and estado = 'abierto';
    get diagnostics n = row_count;
  elsif p_pendientes = 'uno_por_uno' then
    if jsonb_typeof(coalesce(p_decisiones, '[]'::jsonb)) <> 'array' then
      raise exception 'Decisiones inválidas' using errcode = '22023';
    end if;
    for d in select (x ->> 'pendiente_id')::uuid as id, (x ->> 'decision')::public.decision_pendiente as decision
               from jsonb_array_elements(coalesce(p_decisiones, '[]'::jsonb)) x loop
      update public.pendientes
         set estado = case d.decision when 'no_aplica' then 'cancelado' else 'resuelto' end::public.estado_pendiente,
             cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = d.decision,
             cierre_nota = 'Al egreso: ' || case d.decision when 'hecho' then 'hecho' when 'no_aplica' then 'ya no aplica'
                                                            else 'se resuelve en consulta externa' end
       where id = d.id and estancia_id = e.id and estado = 'abierto';
      n := n + (case when found then 1 else 0 end);
    end loop;
  end if;

  -- Como app.fn_egresar, con la hora declarada si la hay (la captura la sella el disparador).
  update public.estancias
     set egreso_en = coalesce(p_egreso_en, greatest(now(), e.ingreso_en)), egreso_tipo = p_tipo,
         egreso_medio = p_medio, egreso_destino = v_destino
   where id = e.id and servicio_id = v_servicio
  returning * into e;
  return jsonb_build_object('estancia_id', e.id, 'egresado', true, 'repetido', false, 'estado', e.estado,
                            'egreso_en', e.egreso_en, 'egreso_capturado_en', e.egreso_capturado_en,
                            'registrado_despues', e.egreso_registrado_despues,
                            'pendientes_cerrados', n, 'destino', e.egreso_destino);
end $$;
revoke all on function app.fn_egresar_censo(uuid, public.tipo_egreso, public.medio_egreso, text, text, jsonb, text, timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_egresar_censo(uuid, public.tipo_egreso, public.medio_egreso, text, text, jsonb, text, timestamptz)
  to authenticated;

-- ── Deshacer el egreso: el corte se mide con la hora de captura ────────────────
-- Igual que 0144 (reabre lo que cerró ese egreso) salvo que el corte y la reapertura se miden con
-- la hora de CAPTURA (coalesce: los egresos anteriores a 0215 no la tienen).
create or replace function app.fn_deshacer_egreso(p_estancia uuid, p_motivo text default null)
returns public.estancias
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_e public.estancias;
  v_despues boolean;
  v_captura timestamptz;
  n integer;
begin
  perform from public.pacientes p
   where p.id = (select e.paciente_id from public.estancias e
                  where e.id = p_estancia and e.servicio_id = v_servicio)
     for update;
  select * into v_e from public.estancias
   where id = p_estancia and servicio_id = v_servicio for update;
  if not found then
    raise exception 'Estancia no encontrada' using errcode = 'P0002';
  end if;
  if v_e.egreso_en is null then
    raise exception 'La estancia no está egresada' using errcode = 'P0001';
  end if;
  if v_e.invalidada_en is not null then
    raise exception 'Ese registro se retiró por error o se anuló; el jefe puede devolverlo al censo'
      using errcode = 'P0001';
  end if;
  v_captura := coalesce(v_e.egreso_capturado_en, v_e.egreso_en);
  v_despues := app.fecha_bitacora(now()) <> app.fecha_bitacora(v_captura);
  if v_despues and not app.es_jefe() then
    raise exception 'Pasado el corte de las 07:00 solo el jefe puede deshacer el egreso'
      using errcode = '42501';
  end if;
  if v_despues and length(trim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'Deshacer un egreso después del corte requiere motivo' using errcode = '22023';
  end if;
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
   where id = p_estancia and servicio_id = v_servicio returning * into v_e;

  -- Lo que cerró ese egreso vuelve abierto, con su nacimiento (reapertura, 0141). Se cerró al
  -- capturarlo, no a la hora declarada.
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, anterior_id,
                                 datos, creado_por, del_jefe)
  select x.unidad_id, x.servicio_id, x.estancia_id, x.tipo, x.descripcion, 'cadena', x.id,
         x.datos || jsonb_build_object('reabre', 'egreso_deshecho'), app.personal_actual(), x.del_jefe
    from public.pendientes x
   where x.estancia_id = v_e.id and x.servicio_id = v_servicio and x.estado <> 'abierto'
     and x.cierre_nota like 'Al egreso:%'
     and x.cerrado_en >= v_captura - interval '1 minute'
     and not exists (select from public.pendientes s where s.anterior_id = x.id and s.tipo = x.tipo)
  on conflict do nothing;
  get diagnostics n = row_count;
  if n > 0 then
    perform app.recalcular_estado(v_e.id);
    select * into v_e from public.estancias where id = v_e.id;
  end if;
  return v_e;
end $$;
