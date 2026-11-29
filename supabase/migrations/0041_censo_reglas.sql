-- Censo: reglas en base de datos (equivalentes a src/lib/dominio/censo/*.ts).
--
-- 1. Laboratorios vigentes: el último valor no anulado de cada estudio (Hb, TP, plaquetas,
--    glucosa, TSH), cada uno con su fecha.
-- 2. Semáforo prequirúrgico (§4): rojo = no operable (grave, TCE sin resolver, derrame pleural,
--    glucosa > 200, valoración "no apto"); amarillo = le falta algo (Hb, TP o plaquetas sin
--    capturar o fuera de rango; glucosa del diabético; TSH del tiroideo; ECG, tele de tórax, VPO
--    o VPA con pendiente abierto); verde = listo. Nunca bloquea nada: solo deduce el estado.
-- 3. Estado deducido: "recién ingresado" ↔ "listo para programar" los calcula el sistema
--    mientras el estado no sea de juicio clínico (estado_manual = false). Los demás (programado,
--    en evolución, prealta, listo para alta, alta demorada) no se tocan. Se recalcula en cada
--    operación del censo que mueve el semáforo (0042) y al cambiar comorbilidades o edad; no con
--    un disparador BEFORE sobre toda escritura de la estancia, para no pisar los updates directos
--    que 0013 permite (y que sus pruebas usan): el siguiente hecho capturado lo corrige.
-- 4. Pendientes de regla al ingresar (§7): labs prequirúrgicos, ECG y tele de tórax; VPO y VPA
--    si tiene más de 45 años o alguna comorbilidad; "tomar TSH" si tiene enfermedad tiroidea y no
--    hay TSH. Idempotentes (regla_clave). Si después se agregan comorbilidades, se crean las
--    valoraciones que falten; nunca se borran solas.
-- 5. Cama única: dos estancias activas del servicio no comparten cama (configurable:
--    config_censo.cama_unica). Candado consultivo por (servicio, cama) para que dos ingresos o
--    cambios simultáneos se formen en fila. Las estancias "de otro servicio" están en cama ajena
--    y no cuentan. Al deshacer un egreso cuya cama ya ocupa otro, vuelve "en espera de cama".
--
-- Orden fijo de candados del censo (para no trabarse con 0014/0016):
--   persona → [rol_tratante] → estancia → candado de cama → pendientes/labs/valoraciones →
--   notificaciones; la cadena de auditoría se toma al confirmar (0015, orden de cadena_id).
--   Ninguna función del censo toma la fila de la persona: no se cruzan con ingreso ni deshacer.

-- ── Quién captura ──────────────────────────────────────────────────────────────
create or replace function app.personal_actual() returns uuid
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(app.personal_declarado(), (app.jefe()).id)
$$;

-- ── 1. Laboratorios vigentes ───────────────────────────────────────────────────
create or replace function app.censo_labs_vigentes(estancia uuid) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'hb', (select jsonb_build_object('valor', l.hb, 'tomado_en', l.tomado_en, 'contexto', l.contexto,
                                     'laboratorio_id', l.id)
             from public.laboratorios l
            where l.estancia_id = censo_labs_vigentes.estancia and l.anulado_en is null and l.hb is not null
            order by l.tomado_en desc, l.secuencia desc limit 1),
    'tp', (select jsonb_build_object('valor', l.tp_seg, 'tomado_en', l.tomado_en, 'contexto', l.contexto,
                                     'laboratorio_id', l.id)
             from public.laboratorios l
            where l.estancia_id = censo_labs_vigentes.estancia and l.anulado_en is null and l.tp_seg is not null
            order by l.tomado_en desc, l.secuencia desc limit 1),
    'plaquetas', (select jsonb_build_object('valor', l.plaquetas, 'tomado_en', l.tomado_en,
                                            'contexto', l.contexto, 'laboratorio_id', l.id)
             from public.laboratorios l
            where l.estancia_id = censo_labs_vigentes.estancia and l.anulado_en is null and l.plaquetas is not null
            order by l.tomado_en desc, l.secuencia desc limit 1),
    'glucosa', (select jsonb_build_object('valor', l.glucosa, 'tomado_en', l.tomado_en,
                                          'contexto', l.contexto, 'laboratorio_id', l.id)
             from public.laboratorios l
            where l.estancia_id = censo_labs_vigentes.estancia and l.anulado_en is null and l.glucosa is not null
            order by l.tomado_en desc, l.secuencia desc limit 1),
    'tsh', (select jsonb_build_object('valor', l.tsh, 'tomado_en', l.tomado_en, 'contexto', l.contexto,
                                      'laboratorio_id', l.id)
             from public.laboratorios l
            where l.estancia_id = censo_labs_vigentes.estancia and l.anulado_en is null and l.tsh is not null
            order by l.tomado_en desc, l.secuencia desc limit 1))
$$;

-- Última valoración no anulada de un tipo.
create or replace function app.censo_valoracion_vigente(estancia uuid, tipo public.tipo_valoracion)
returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('valoracion_id', v.id, 'resultado', v.resultado, 'fecha', v.fecha,
                            'riesgo', v.riesgo, 'nota', v.nota)
    from public.valoraciones v
   where v.estancia_id = censo_valoracion_vigente.estancia and v.tipo = censo_valoracion_vigente.tipo
     and v.anulado_en is null
   order by v.fecha desc, v.secuencia desc
   limit 1
$$;

-- ── 2. Semáforo prequirúrgico ──────────────────────────────────────────────────
-- {color: verde|amarillo|rojo, motivos: [{clave, texto, nivel}]}: primero lo rojo, luego lo
-- amarillo, en el mismo orden que src/lib/dominio/censo/semaforo.ts.
create or replace function app.semaforo_prequirurgico(e public.estancias) returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  cfg jsonb := app.config_censo(e.servicio_id);
  labs jsonb := app.censo_labs_vigentes(e.id);
  motivos jsonb := '[]'::jsonb;
  hay_rojo boolean := false;
  v numeric;
  abiertos text[];
  r text;
  m record;
begin
  -- Rojo: no operable
  if e.grave then
    motivos := motivos || jsonb_build_object('clave', 'grave', 'nivel', 'rojo', 'texto',
      'Grave' || coalesce(': ' || nullif(trim(e.grave_motivo), ''), ''));
  end if;
  if 'tce_sin_resolver' = any (e.impedimentos) then
    motivos := motivos || jsonb_build_object('clave', 'tce_sin_resolver', 'nivel', 'rojo', 'texto', 'TCE sin resolver');
  end if;
  if 'derrame_pleural' = any (e.impedimentos) then
    motivos := motivos || jsonb_build_object('clave', 'derrame_pleural', 'nivel', 'rojo', 'texto', 'Derrame pleural');
  end if;
  v := (labs #>> '{glucosa,valor}')::numeric;
  if v > (cfg ->> 'glucosa_no_operable')::numeric then
    motivos := motivos || jsonb_build_object('clave', 'glucosa_alta', 'nivel', 'rojo',
      'texto', format('Glucosa mayor de %s mg/dL', cfg ->> 'glucosa_no_operable'));
  end if;
  for m in select * from (values ('vpo', 'VPO'), ('vpa', 'VPA')) x (tipo, etiqueta) loop
    r := app.censo_valoracion_vigente(e.id, m.tipo::public.tipo_valoracion) ->> 'resultado';
    if r = 'no_apto' then
      motivos := motivos || jsonb_build_object('clave', m.tipo || '_no_apto', 'nivel', 'rojo',
        'texto', m.etiqueta || ': no apto');
    end if;
  end loop;
  hay_rojo := jsonb_array_length(motivos) > 0;

  -- Amarillo: le falta algo
  v := (labs #>> '{hb,valor}')::numeric;
  if v is null then
    motivos := motivos || jsonb_build_object('clave', 'falta_hb', 'nivel', 'amarillo', 'texto', 'Falta hemoglobina');
  elsif v < (cfg ->> 'hb_baja')::numeric then
    motivos := motivos || jsonb_build_object('clave', 'hb_baja', 'nivel', 'amarillo',
      'texto', format('Hb menor de %s g/dL', cfg ->> 'hb_baja'));
  end if;
  v := (labs #>> '{tp,valor}')::numeric;
  if v is null then
    motivos := motivos || jsonb_build_object('clave', 'falta_tp', 'nivel', 'amarillo', 'texto', 'Falta tiempo de protrombina');
  elsif v > (cfg ->> 'tp_prolongado_seg')::numeric then
    motivos := motivos || jsonb_build_object('clave', 'tp_prolongado', 'nivel', 'amarillo',
      'texto', format('TP mayor de %s s', cfg ->> 'tp_prolongado_seg'));
  end if;
  v := (labs #>> '{plaquetas,valor}')::numeric;
  if v is null then
    motivos := motivos || jsonb_build_object('clave', 'falta_plaquetas', 'nivel', 'amarillo', 'texto', 'Faltan plaquetas');
  elsif v < (cfg ->> 'plaquetas_bajas')::numeric then
    motivos := motivos || jsonb_build_object('clave', 'plaquetas_bajas', 'nivel', 'amarillo',
      'texto', format('Plaquetas menores de %s', to_char((cfg ->> 'plaquetas_bajas')::numeric, 'FM999,999,999')));
  end if;
  if 'diabetes' = any (e.comorbilidades) and labs -> 'glucosa' = 'null'::jsonb then
    motivos := motivos || jsonb_build_object('clave', 'falta_glucosa', 'nivel', 'amarillo', 'texto', 'Falta glucosa (diabético)');
  end if;
  if 'tiroides' = any (e.comorbilidades) and labs -> 'tsh' = 'null'::jsonb then
    motivos := motivos || jsonb_build_object('clave', 'falta_tsh', 'nivel', 'amarillo', 'texto', 'Falta TSH');
  end if;
  abiertos := array(select distinct p.tipo::text from public.pendientes p
                     where p.estancia_id = e.id and p.estado = 'abierto'
                       and p.tipo in ('ecg', 'rx_torax', 'vpo', 'vpa'));
  if 'ecg' = any (abiertos) then
    motivos := motivos || jsonb_build_object('clave', 'falta_ecg', 'nivel', 'amarillo', 'texto', 'Falta electrocardiograma');
  end if;
  if 'rx_torax' = any (abiertos) then
    motivos := motivos || jsonb_build_object('clave', 'falta_rx_torax', 'nivel', 'amarillo', 'texto', 'Falta tele de tórax');
  end if;
  if 'vpo' = any (abiertos) then
    motivos := motivos || jsonb_build_object('clave', 'falta_vpo', 'nivel', 'amarillo',
      'texto', 'Falta valoración preoperatoria (VPO)');
  end if;
  if 'vpa' = any (abiertos) then
    motivos := motivos || jsonb_build_object('clave', 'falta_vpa', 'nivel', 'amarillo',
      'texto', 'Falta valoración preanestésica (VPA)');
  end if;

  return jsonb_build_object(
    'color', case when hay_rojo then 'rojo' when jsonb_array_length(motivos) > 0 then 'amarillo' else 'verde' end,
    'motivos', motivos);
end $$;

-- ── 3. Estado deducido ─────────────────────────────────────────────────────────
create or replace function app.estado_derivado(e public.estancias) returns public.estado_estancia
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
begin
  if e.estado_manual or e.estado not in ('recien_ingresado', 'listo_para_programar') then
    return e.estado;
  end if;
  return case when app.semaforo_prequirurgico(e) ->> 'color' = 'verde'
              then 'listo_para_programar' else 'recien_ingresado' end::public.estado_estancia;
end $$;

-- Recalcula tras capturar algo (laboratorios, valoraciones, pendientes, grave, impedimentos).
create or replace function app.recalcular_estado(estancia uuid) returns public.estado_estancia
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias;
  nuevo public.estado_estancia;
begin
  select * into e from public.estancias where id = recalcular_estado.estancia;
  if e.id is null or e.egreso_en is not null then
    return e.estado;
  end if;
  nuevo := app.estado_derivado(e);
  if nuevo is distinct from e.estado then
    update public.estancias set estado = nuevo where id = e.id;
  end if;
  return nuevo;
end $$;

-- ── 4. Pendientes de regla ─────────────────────────────────────────────────────
create or replace function app.asegurar_pendientes_regla(e public.estancias, al_ingresar boolean)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  cfg jsonb := app.config_censo(e.servicio_id);
  sin_protocolo boolean := coalesce((cfg -> 'vias_sin_protocolo') ? e.via_ingreso::text, false);
  tipos text[] := '{}';
  n integer;
begin
  if sin_protocolo or e.egreso_en is not null then
    return 0;
  end if;
  if al_ingresar then
    tipos := tipos || array['labs_prequirurgicos', 'ecg', 'rx_torax'];
  end if;
  if e.edad_al_ingreso > (cfg ->> 'edad_valoracion')::numeric or cardinality(e.comorbilidades) > 0 then
    tipos := tipos || array['vpo', 'vpa'];
  end if;
  if 'tiroides' = any (e.comorbilidades)
     and not exists (select from public.laboratorios l
                      where l.estancia_id = e.id and l.anulado_en is null and l.tsh is not null) then
    tipos := tipos || array['tomar_tsh'];
  end if;
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, regla_clave)
  select e.unidad_id, e.servicio_id, e.id, t::public.tipo_pendiente, 'regla', t
    from unnest(tipos) t
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- Después de escribir la estancia: pendientes de regla, envío a tercer nivel capturado en el
-- ingreso, y recálculo cuando cambian datos que mueven el semáforo.
create or replace function app.censo_estancia_despues() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.egreso_en is not null then
    return null;
  end if;
  if tg_op = 'INSERT' then
    perform app.asegurar_pendientes_regla(new, true);
    if new.envio_tercer_nivel then
      insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, datos)
      values (new.unidad_id, new.servicio_id, new.id, 'envio_tercer_nivel', 'manual',
              jsonb_strip_nulls(jsonb_build_object('fecha', new.envio_tercer_nivel_en,
                                                   'folio', new.envio_tercer_nivel_folio)))
      on conflict do nothing;
    end if;
    perform app.recalcular_estado(new.id);
    return null;
  end if;
  if (new.comorbilidades, new.edad_al_ingreso) is distinct from (old.comorbilidades, old.edad_al_ingreso) then
    perform app.asegurar_pendientes_regla(new, false);
    perform app.recalcular_estado(new.id);
  end if;
  return null;
end $$;

create trigger censo_estancia_despues after insert or update of comorbilidades, edad_al_ingreso
  on public.estancias for each row execute function app.censo_estancia_despues();

-- ── 5. Cama única ──────────────────────────────────────────────────────────────
create or replace function app.censo_cama() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  ocupante record;
begin
  if new.egreso_en is not null or new.cama is null or new.via_ingreso = 'otro_servicio' then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.egreso_en is null and old.via_ingreso <> 'otro_servicio'
     and upper(trim(new.cama)) = upper(trim(coalesce(old.cama, ''))) then
    return new;  -- sin cambio de cama
  end if;
  if not coalesce((app.config_censo(new.servicio_id) ->> 'cama_unica')::boolean, true) then
    return new;
  end if;
  perform pg_advisory_xact_lock(
    hashtextextended('censo_cama:' || new.servicio_id::text || ':' || upper(trim(new.cama)), 0));
  select e.id, p.nombre_completo into ocupante
    from public.estancias e join public.pacientes p on p.id = e.paciente_id
   where e.servicio_id = new.servicio_id and e.egreso_en is null and e.via_ingreso <> 'otro_servicio'
     and upper(trim(e.cama)) = upper(trim(new.cama)) and e.id <> new.id
   limit 1;
  if ocupante.id is not null then
    if tg_op = 'UPDATE' and old.egreso_en is not null then
      new.cama := null;  -- deshacer egreso: la cama ya es de otro paciente; queda en espera
      return new;
    end if;
    raise exception 'La cama % ya está ocupada por %', trim(new.cama), ocupante.nombre_completo
      using errcode = '23505', hint = 'cama_ocupada';
  end if;
  return new;
end $$;

create trigger censo_cama before insert or update of cama, egreso_en, via_ingreso on public.estancias
  for each row execute function app.censo_cama();

-- ── Ejecución ──────────────────────────────────────────────────────────────────
-- Invoker de lectura: las usa la consulta del censo (app.censo_del_dia) con la RLS de quien llama.
grant execute on function app.censo_labs_vigentes(uuid) to authenticated, service_role;
grant execute on function app.censo_valoracion_vigente(uuid, public.tipo_valoracion) to authenticated, service_role;
grant execute on function app.semaforo_prequirurgico(public.estancias) to authenticated, service_role;
grant execute on function app.estado_derivado(public.estancias) to authenticated, service_role;
-- app.personal_actual, app.recalcular_estado y app.asegurar_pendientes_regla: sin nadie (las
-- llaman funciones security definer y disparadores). Los disparadores no llevan grant.
