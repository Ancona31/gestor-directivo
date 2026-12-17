-- 1126 · Alta demorada guardada: en espera, con quién y cuándo (p20, opción B del dueño).
--
-- Defecto: una alta demorada «Sin ambulancia» seguía ofreciéndose como «Egresar»; al tocarlo volvía
-- a preguntar por la ambulancia y nada cambiaba. La pantalla ya no la propone como tarea (dominio,
-- `siguientePaso`); aquí queda el rastro para mostrar la espera con causa, quién y cuándo.
--
-- 1. public.estancia_estados: quién marcó la demora y cuándo (`marcado_por`, `marcado_en`) y, para la
--    ambulancia, quién contestó «Ya se pidió» y cuándo (`ambulancia_pedida_por`, `_en`). Las
--    personas con llave compuesta (persona, servicio) a public.personal: nunca de otro servicio.
-- 2. app.es_sin_ambulancia(text): «Sin ambulancia» (el egreso) y «Sin ambulancia para traslado» (el
--    embudo, hasta hoy) son la misma causa. Desde aquí las dos pantallas escriben «Sin ambulancia»;
--    lo ya guardado no se reescribe y se sigue leyendo igual.
-- 3. app.estancia_historial (disparador; vigente desde 0013/0016): al entrar a alta demorada o al
--    cambiar su causa, sella la persona de la sesión (app.personal_actual, del servicio de la fila;
--    nunca del cliente) y la hora. Vale para el embudo de alta demorada y para el egreso.
-- 4. app.fn_egresar_censo (parche sobre la vigente, como 0670): sin ambulancia,
--    · «No, hay que pedirla»: crea «Solicitar ambulancia» solo si no hay uno abierto;
--    · «Ya se pidió»: cierra (resuelto) el «Solicitar ambulancia» abierto y anota quién y cuándo
--      se pidió (la primera vez; repetir no la mueve);
--    · ya en alta demorada por la misma causa: no toca el estado (sin intervalo ni sello nuevo);
--      en alta demorada por otra causa (p. ej. papeleo), la causa pasa a «Sin ambulancia».
-- 5. app.demoras_de_alta() → jsonb                                              [authenticated]
--    Las altas demoradas guardadas del servicio de la sesión: causa, quién, cuándo y la ambulancia.
--
-- Varias unidades: sin tablas nuevas; columnas nuevas con llave compuesta al servicio de la fila.
-- La función de lectura toma el servicio de la sesión en su primera línea y filtra cada búsqueda.

-- ── 1. Rastro de la demora ────────────────────────────────────────────────────
alter table public.estancia_estados
  add column marcado_por uuid,
  add column marcado_en timestamptz,
  add column ambulancia_pedida_por uuid,
  add column ambulancia_pedida_en timestamptz,
  add constraint estancia_estados_marcado_por_fk
    foreign key (marcado_por, servicio_id) references public.personal (id, servicio_id),
  add constraint estancia_estados_ambulancia_pedida_por_fk
    foreign key (ambulancia_pedida_por, servicio_id) references public.personal (id, servicio_id),
  add constraint estancia_estados_ambulancia_pedida_check
    check (ambulancia_pedida_por is null or ambulancia_pedida_en is not null);

comment on column public.estancia_estados.marcado_por is
  'Alta demorada: quién la marcó o cambió su causa (persona de la sesión; 1126).';
comment on column public.estancia_estados.marcado_en is
  'Alta demorada: cuándo se marcó o cambió su causa (1126).';
comment on column public.estancia_estados.ambulancia_pedida_por is
  'Alta demorada sin ambulancia: quién contestó «Ya se pidió» (1126).';
comment on column public.estancia_estados.ambulancia_pedida_en is
  'Alta demorada sin ambulancia: cuándo se contestó «Ya se pidió» (1126).';

-- ── 2. Una sola causa de ambulancia ───────────────────────────────────────────
create or replace function app.es_sin_ambulancia(p_motivo text) returns boolean
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select lower(trim(coalesce(p_motivo, ''))) in ('sin ambulancia', 'sin ambulancia para traslado')
$$;
revoke all on function app.es_sin_ambulancia(text) from public, anon, authenticated, service_role;

-- ── 3. El historial sella quién y cuándo de la alta demorada ─────────────────
create or replace function app.estancia_historial() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_quien uuid;
begin
  -- 1126 · En alta demorada, la persona de la sesión, solo si es del servicio de la fila (el
  -- disparador toma el servicio de la fila: la función que la cambió ya lo tomó de la sesión).
  if new.estado = 'alta_demorada' then
    v_quien := (select m.id from public.personal m
                 where m.id = app.personal_actual() and m.servicio_id = new.servicio_id);
  end if;
  if tg_op = 'INSERT' then
    insert into public.estancia_estados (unidad_id, servicio_id, estancia_id, estado, motivo, manual, desde,
                                         marcado_por, marcado_en)
    values (new.unidad_id, new.servicio_id, new.id, new.estado, new.estado_motivo, new.estado_manual,
            new.estado_desde,
            case when new.estado = 'alta_demorada' then v_quien end,
            case when new.estado = 'alta_demorada' then now() end);
    return null;
  end if;

  if new.estado is distinct from old.estado then
    update public.estancia_estados set hasta = new.estado_desde
     where estancia_id = new.id and hasta is null;
    insert into public.estancia_estados (unidad_id, servicio_id, estancia_id, estado, motivo, manual, desde,
                                         marcado_por, marcado_en)
    values (new.unidad_id, new.servicio_id, new.id, new.estado, new.estado_motivo, new.estado_manual,
            new.estado_desde,
            case when new.estado = 'alta_demorada' then v_quien end,
            case when new.estado = 'alta_demorada' then now() end);
  elsif (new.estado_motivo, new.estado_manual) is distinct from (old.estado_motivo, old.estado_manual) then
    update public.estancia_estados
       set motivo = new.estado_motivo, manual = new.estado_manual,
           marcado_por = case when new.estado = 'alta_demorada' then v_quien else marcado_por end,
           marcado_en = case when new.estado = 'alta_demorada' then now() else marcado_en end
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
revoke all on function app.estancia_historial() from public, anon, authenticated, service_role;

-- ── 4. El egreso sin ambulancia: un solo pendiente, «Ya se pidió» lo cierra ──
do $$
declare
  def text := pg_get_functiondef(
    'app.fn_egresar_censo(uuid, public.tipo_egreso, public.medio_egreso, text, text, jsonb, text, timestamptz)'::regprocedure);
  viejo text := $v$  if p_medio = 'ambulancia' and v_ambulancia <> 'disponible' then
    if v_ambulancia = 'no_solicitada' then
      perform app.fn_crear_pendiente(e.id, 'solicitar_ambulancia');
    end if;
    if e.estado <> 'alta_demorada' then
      update public.estancias
         set estado = 'alta_demorada', estado_manual = true, estado_motivo = 'Sin ambulancia'
       where id = e.id returning * into e;
    end if;
$v$;
  nuevo text := $v$  if p_medio = 'ambulancia' and v_ambulancia <> 'disponible' then
    -- 1126 · «No, hay que pedirla»: un solo «Solicitar ambulancia» abierto. «Ya se pidió»: lo cierra.
    if v_ambulancia = 'no_solicitada' then
      if not exists (select from public.pendientes x
                      where x.estancia_id = e.id and x.servicio_id = v_servicio
                        and x.tipo = 'solicitar_ambulancia' and x.estado = 'abierto') then
        perform app.fn_crear_pendiente(e.id, 'solicitar_ambulancia');
      end if;
    else
      update public.pendientes
         set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(),
             cierre_decision = 'hecho', cierre_nota = 'Ya se pidió la ambulancia'
       where estancia_id = e.id and servicio_id = v_servicio
         and tipo = 'solicitar_ambulancia' and estado = 'abierto';
    end if;
    -- 1126 · Ya demorada por lo mismo: no se toca (ni intervalo ni sello nuevo).
    if e.estado <> 'alta_demorada' or not app.es_sin_ambulancia(e.estado_motivo) then
      update public.estancias
         set estado = 'alta_demorada', estado_manual = true, estado_motivo = 'Sin ambulancia'
       where id = e.id and servicio_id = v_servicio returning * into e;
    end if;
    -- 1126 · Quién pidió la ambulancia y cuándo (la primera vez); «hay que pedirla» lo borra.
    update public.estancia_estados h
       set ambulancia_pedida_en = case when v_ambulancia = 'solicitada'
                                       then coalesce(h.ambulancia_pedida_en, now()) end,
           ambulancia_pedida_por = case when v_ambulancia <> 'solicitada' then null
                                        when h.ambulancia_pedida_en is not null then h.ambulancia_pedida_por
                                        else (select m.id from public.personal m
                                               where m.id = app.personal_actual() and m.servicio_id = v_servicio) end
     where h.estancia_id = e.id and h.servicio_id = v_servicio and h.hasta is null
       and h.estado = 'alta_demorada'
       and (h.ambulancia_pedida_en is null) = (v_ambulancia = 'solicitada');
$v$;
begin
  if position(viejo in def) = 0 or position(viejo in substr(def, position(viejo in def) + 1)) > 0 then
    raise exception '1126: app.fn_egresar_censo cambió; revisa el parche';
  end if;
  execute replace(def, viejo, nuevo);
end $$;

-- ── 5. Lectura: las altas demoradas guardadas, con quién y cuándo ─────────────
create or replace function app.demoras_de_alta() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_zona text;
begin
  if v_servicio is null then
    raise exception 'Sin sesión del servicio' using errcode = '42501';
  end if;
  if coalesce(app.ambito(), '') not in ('jefe', 'personal') then
    return '[]'::jsonb;
  end if;
  v_zona := app.zona_horaria_servicio(v_servicio);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'estancia_id', e.id,
             'motivo', h.motivo,
             -- Lo marcado antes de 1126 no tiene sello: cuenta desde que entró a alta demorada.
             'marcada_en', coalesce(h.marcado_en, h.desde),
             'por', case when m.id is not null
                         then jsonb_build_object('id', m.id, 'nombre', m.nombre_completo, 'grado', rm.grado) end,
             'ambulancia_pedida_en', h.ambulancia_pedida_en,
             'ambulancia_pedida_por', case when a.id is not null
                         then jsonb_build_object('id', a.id, 'nombre', a.nombre_completo, 'grado', ra.grado) end,
             'zona', v_zona)
           order by h.desde, e.id)
      from public.estancias e
      join public.estancia_estados h
        on h.estancia_id = e.id and h.servicio_id = v_servicio and h.hasta is null and h.estado = 'alta_demorada'
      left join public.personal m on m.id = h.marcado_por and m.servicio_id = v_servicio
      left join public.residentes rm on rm.personal_id = m.id and rm.servicio_id = v_servicio
      left join public.personal a on a.id = h.ambulancia_pedida_por and a.servicio_id = v_servicio
      left join public.residentes ra on ra.personal_id = a.id and ra.servicio_id = v_servicio
     where e.servicio_id = v_servicio and e.egreso_en is null and e.invalidada_en is null
       and e.estado = 'alta_demorada'), '[]'::jsonb);
end $$;
revoke all on function app.demoras_de_alta() from public, anon, authenticated, service_role;
grant execute on function app.demoras_de_alta() to authenticated;
