-- 0975 · Un laboratorio grave y los laboratorios vencidos de un programado dejan su pendiente (p3).
--
-- 1. Laboratorio grave: las MISMAS claves graves de 0960 (app.labs_graves: hb_baja, glucosa_alta,
--    con los cortes del servicio; sin cortes nuevos). Cuando llega una toma que deja un valor grave
--    vigente, nace un pendiente «otro» por clave («Corregir Hb 9.9, menor de 10», «Corregir glucosa
--    210 mg/dL, mayor de 190»), con datos.lab_grave = la clave. Uno abierto por paciente y clave: si
--    ya hay uno abierto, no se duplica (capturar dos veces, o una toma nueva igual de grave). Si la
--    toma nueva ya no es grave, el abierto se retira por sistema («Retirado: ya se corrigió»).
--    La Hb posquirúrgica no entra: tiene su propio camino (pendiente hb_posquirurgica, «Valorar
--    transfusión» de 0961) y Quirófano escribe ese pendiente; aquí no se toca.
--    Mismo lugar que los avisos de 0961: un disparador después de insertar en public.laboratorios,
--    por donde pasa todo valor. Los avisos urgentes de 0961 no cambian.
-- 2. Laboratorios vencidos de un paciente ya programado: app.vencer_laboratorios (0155) solo creaba
--    «Los anteriores vencieron» en recién ingresado y listo para programar; ahora también en
--    PROGRAMADO (la vigencia ya le aplicaba, app.vigencia_aplica_de). Una sola vez: su regla_clave
--    (labs_vencidos_<fecha>) y «nada nuevo si ya hay laboratorios abiertos» no cambian. Corre donde
--    ya corría (app.recalcular_estado y la tarea programada de siempre, 0155).
--
-- Varias unidades: sin tablas nuevas. El disparador toma servicio y unidad de la fila que se inserta
-- (ya pasó por la función que la capturó con el servicio de la sesión, como 0961) y busca la estancia
-- con él; la clave de la regla es única por estancia, y la estancia es de un solo servicio.

-- ── 1. Laboratorio grave → pendiente ─────────────────────────────────────────────
create function app.labs_graves_dejan_pendiente() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias;
  g jsonb;
  m jsonb;
  v_texto text;
begin
  if new.anulado_en is not null or (new.hb is null and new.glucosa is null) or new.contexto = 'posquirurgico' then
    return null;
  end if;
  select * into e from public.estancias x where x.id = new.estancia_id and x.servicio_id = new.servicio_id;
  if e.id is null or e.egreso_en is not null or e.invalidada_en is not null then
    return null;
  end if;
  g := app.labs_graves(app.config_censo(new.servicio_id), app.censo_labs_vigentes(e.id));

  -- Ya no es grave con lo vigente: se retira el abierto (por sistema).
  update public.pendientes x
     set estado = 'cancelado', cerrado_en = now(), cerrado_por = null, cierre_decision = 'no_aplica',
         cierre_nota = 'Retirado: ya se corrigió'
   where x.servicio_id = new.servicio_id and x.estancia_id = e.id and x.estado = 'abierto'
     and x.datos ? 'lab_grave'
     and not exists (select from jsonb_array_elements(g) y where y ->> 'clave' = x.datos ->> 'lab_grave');

  for m in select y from jsonb_array_elements(g) y loop
    -- Solo lo que esta toma volvió grave, y sin duplicar el abierto equivalente.
    continue when m ->> 'laboratorio_id' is distinct from new.id::text;
    continue when exists (select from public.pendientes x
                           where x.servicio_id = new.servicio_id and x.estancia_id = e.id and x.estado = 'abierto'
                             and x.datos ->> 'lab_grave' = m ->> 'clave');
    v_texto := m ->> 'texto';
    if v_texto not like 'Corregir %' then
      v_texto := 'Corregir ' || lower(left(v_texto, 1)) || substr(v_texto, 2);
    end if;
    insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, regla_clave, datos)
    values (new.unidad_id, new.servicio_id, e.id, 'otro', left(v_texto, 300), 'regla',
            'labgrave_' || (m ->> 'clave') || '_' || left(replace(new.id::text, '-', ''), 16),
            jsonb_build_object('lab_grave', m ->> 'clave', 'laboratorio_id', new.id, 'valor', m -> 'valor'))
    on conflict do nothing;
  end loop;
  return null;
end $$;
revoke all on function app.labs_graves_dejan_pendiente() from public, anon, authenticated, service_role;
comment on function app.labs_graves_dejan_pendiente() is
  'p3 (0975): la toma que deja vigente un valor grave (app.labs_graves) crea su pendiente «Corregir …», uno abierto por clave; si ya no es grave, se retira.';
create trigger graves_dejan_pendiente after insert on public.laboratorios
  for each row execute function app.labs_graves_dejan_pendiente();

-- ── 2. Vencidos también en el programado ─────────────────────────────────────────
do $$
declare
  d text := pg_get_functiondef('app.vencer_laboratorios(uuid)'::regprocedure);
  viejo text := $v$  if e.estado not in ('recien_ingresado', 'listo_para_programar') then$v$;
  nuevo text := $v$  -- 0975: también el ya programado (p3, Ángel): sus laboratorios vencidos son un pendiente.
  if e.estado not in ('recien_ingresado', 'listo_para_programar', 'programado') then$v$;
begin
  if position(viejo in d) = 0 or position(viejo in substr(d, position(viejo in d) + 1)) > 0 then
    raise exception '0975: app.vencer_laboratorios cambió; revisa el parche';
  end if;
  execute replace(d, viejo, nuevo);
end $$;
