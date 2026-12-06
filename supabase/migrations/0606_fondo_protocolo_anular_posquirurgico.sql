-- 0606 · Fallas de fondo del 6 dic (r1): una sola fuente de «qué le falta» del protocolo, anular y
-- «No aplica» según el origen real, «posquirúrgico» solo con cirugía y una captura de Hb
-- posquirúrgica que cierra una sola.
-- Origen: docs/especificacion/origen/fallas-de-fondo-6-dic.md (diagnóstico demostrado y decisiones
-- de Ángel). Guiones de reproducción y detección: docs/estado/diagnosticos/.
--
-- A. Protocolo. Había tres cálculos de «qué le falta»: el semáforo (app.semaforo_de, que decidía
--    el estado con app.estado_derivado), app.protocolo_de (que decidía «Programar») y, en la app,
--    faltaDelProtocolo (lo único que leía la página «Completar protocolo»). El estado podía quedar
--    «Listo para programar» con un «Programar» que dice «le falta» (laboratorios por recabar,
--    piel o infección), y la página decía «no le falta nada» con la base sin listo.
--    · app.protocolo_detalle(e, semáforo, labs abiertos): LA lista de motivos, cada uno con su
--      clave (estado, semáforo, laboratorios por recabar). app.protocolo_de ya no los arma: los
--      toma de ahí (misma salida que antes: cumple y textos).
--    · app.protocolo_juicio(e, semáforo): el juez. Motivos con clave = el detalle más lo que
--      detiene al «Programar» abierto (piel o infección, otro); listo = sin motivos. Sin protocolo
--      (requiere_protocolo = false) el estado sigue la regla de antes (semáforo verde): ese
--      paciente no tiene «Programar» y su estado lo fija «Sin protocolo» (en evolución, a mano).
--    · FALTA y AVISO (Ángel, 6 dic: «los labs alterados avisan, no bloquean»): Hb baja, TP
--      prolongado, plaquetas bajas, glucosa no operable y TSH elevada, baja o crítica son AVISO
--      (app.protocolo_avisos; el juicio los trae en `avisos`) y no impiden «Listo para programar»
--      ni «Programar». Lo que falta (no hecho, vencido, por recabar), VPO/VPA «no apto», «grave»
--      y las detenciones de «Programar» siguen bloqueando.
--    · app.estado_derivado usa el juez: «Listo para programar» ⇔ «Programar» abierto y listo.
--    · app.recalcular_estado sincroniza «Programar» ANTES de derivar el estado (para que lo vea) y
--      app.fn_cambiar_estado termina recalculando (antes dejaba el estado sin sincronizar).
--    · La lectura del censo trae `protocolo` (el juicio, con claves), `operado` y, por pendiente,
--      `puede_no_aplica`: la página y la ficha muestran los motivos de la base.
--    · VPA (0598, «sí o sí»): en protocolo y sin VPA con resultado siempre hay una VPA abierta. Si
--      su pendiente se cerró (no aplica, anulado, cancelado) sin capturarla, la regla la reabre
--      encadenada (antigüedad y quién la cerró quedan en la anterior). Antes el semáforo decía
--      «Falta VPA» sin pendiente que capturar: el paciente quedaba atorado. 0598 la reparaba solo
--      si nunca hubo pendiente de VPA (omitía la pedida y cancelada); app.vpa_faltante_del_protocolo
--      ahora usa la misma regla.
-- B. Anular / «No aplica».
--    · app.pendiente_nace_solo depende del ORIGEN real: escrito a mano = origen 'manual' y
--      `datos.escrito` (lo que se escribe en «Agregar pendiente», los 10 tipos). Todo lo demás
--      (reglas, cadenas, lo que nace de una acción: protocolo iniciado, revaloración, «no apto»,
--      detenciones) nace solo. Antes clasificaba por TIPO y la Hb posquirúrgica o el estudio de
--      imagen escritos a mano no los podía quitar nadie desde la ficha.
--    · Lo escrito a mano lo anula quien lo escribió (10 min) y el jefe siempre (app.puede_anular_
--      pendiente_de / app.fn_anular_pendiente, sin cambio de forma).
--    · Lo que nace solo: «No aplica» con motivo lo marca CUALQUIERA del servicio que completa
--      pendientes (Ángel: «Cualquiera, con motivo»); queda quién, cuándo y por qué en el pendiente
--      y en la auditoría. Salvo «Programar cirugía» y «A cargo de otro servicio», que tienen su
--      propia operación (regla de antes: quien lo agregó, los primeros 10 min o el jefe).
--      app.puede_no_aplica_de lo dice para la pantalla.
-- C. «Posquirúrgico» solo con cirugía. app.estancia_operada(e): cirugía realizada de la estancia o
--    ingreso por vía posquirúrgica (el operado de urgencia sin registro, como ya lo leía la toma de
--    laboratorios en 0593). Disparador: una Hb posquirúrgica solo nace en una estancia operada
--    (22023, hint no_operado).
-- D. Dos Hb posquirúrgicas abiertas: una captura cierra solo una (la que se recaba si se capturó
--    desde ella; si no, la más antigua). Antes cerraba todas.
--
-- Varias unidades: sin tablas nuevas. Toda función de escritura obtiene el servicio de la sesión
-- en su primera línea (app.exigir_captura) y busca con él; las de lectura reciben la estancia ya
-- leída con RLS. Las definiciones que se ajustan en sitio (como 0461/0605) se buscan en la vigente:
-- si cambió, la migración falla.

-- ── C. Operado: una sola fuente ─────────────────────────────────────────────────
create or replace function app.estancia_operada(e public.estancias) returns boolean
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select e.via_ingreso = 'posquirurgico'
      or exists (select from public.cirugias c
                  where c.estancia_id = e.id and c.servicio_id = e.servicio_id and c.estado = 'realizada')
$$;
comment on function app.estancia_operada(public.estancias) is
  'Operado (0606): cirugía realizada de la estancia o ingreso posquirúrgico (operado de urgencia sin registro).';
revoke all on function app.estancia_operada(public.estancias) from public, anon, authenticated, service_role;
grant execute on function app.estancia_operada(public.estancias) to authenticated;

create or replace function app.posquirurgica_solo_operado() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias;
begin
  if new.tipo <> 'hb_posquirurgica' then
    return new;
  end if;
  select * into e from public.estancias x where x.id = new.estancia_id and x.servicio_id = new.servicio_id;
  if e.id is not null and not app.estancia_operada(e) then
    raise exception 'No está operado: la Hb posquirúrgica se pide después de la cirugía'
      using errcode = '22023', hint = 'no_operado';
  end if;
  return new;
end $$;
revoke all on function app.posquirurgica_solo_operado() from public, anon, authenticated, service_role;
create trigger posquirurgica_solo_operado before insert on public.pendientes
  for each row execute function app.posquirurgica_solo_operado();

-- ── B. Origen real ──────────────────────────────────────────────────────────────
create or replace function app.pendiente_nace_solo(x public.pendientes) returns boolean
language sql immutable as $$
  -- Escrito a mano: origen manual y escrito en «Agregar pendiente» (0565/0604/0605). Lo demás nace
  -- solo (reglas, cadenas, lo que deja una acción). Sin lista de tipos (0606).
  select not (x.origen = 'manual' and coalesce(x.datos ? 'escrito', false))
$$;

-- «No aplica» de cualquiera: lo que nace solo, salvo lo que tiene su propia operación.
create or replace function app.pendiente_no_aplica_libre(x public.pendientes) returns boolean
language sql immutable as $$
  select app.pendiente_nace_solo(x) and x.tipo not in ('programar_cirugia', 'a_cargo_otro_servicio')
$$;
revoke all on function app.pendiente_no_aplica_libre(public.pendientes) from public, anon, authenticated, service_role;
grant execute on function app.pendiente_no_aplica_libre(public.pendientes) to authenticated;

-- ── A. VPA del protocolo siempre abierta mientras falte ─────────────────────────
-- La misma condición con la que el semáforo dice «Falta VPA» aunque su pendiente esté cerrado (0598).
create or replace function app.vpa_exigida(e public.estancias) returns boolean
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(e.requiere_protocolo, false) and e.egreso_en is null and e.invalidada_en is null
     and e.estado in ('recien_ingresado', 'listo_para_programar', 'programado')
     and coalesce(app.censo_valoracion_vigente(e.id, 'vpa') ->> 'resultado', '')
           not in ('apto', 'apto_con_recomendaciones', 'condicionada', 'no_apto')
     and (e.grave or app.urgencia_de(e.id) is null)
$$;
revoke all on function app.vpa_exigida(public.estancias) from public, anon, authenticated, service_role;
grant execute on function app.vpa_exigida(public.estancias) to authenticated;

-- Para la pantalla (la base decide igual en app.fn_decidir_pendiente). `p_completa`: quien mira
-- completa pendientes (no es médico de base, o es el jefe). La VPA del protocolo no se ofrece: la
-- regla la reabre (0598, «sí o sí»); se cierra capturándola.
create or replace function app.puede_no_aplica_de(x public.pendientes, e public.estancias, p_es_jefe boolean,
                                                  p_personal uuid, p_completa boolean) returns boolean
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select x.estado = 'abierto' and p_completa
     and x.tipo not in ('programar_cirugia', 'a_cargo_otro_servicio', 'envio_tercer_nivel')
     and not (x.tipo = 'vpa' and app.vpa_exigida(e))
     and (p_es_jefe or app.pendiente_no_aplica_libre(x)
          or (x.creado_por is not null and x.creado_por = p_personal)
          or now() < x.nacio_en + interval '10 minutes')
$$;

revoke all on function app.puede_no_aplica_de(public.pendientes, public.estancias, boolean, uuid, boolean)
  from public, anon, authenticated, service_role;
grant execute on function app.puede_no_aplica_de(public.pendientes, public.estancias, boolean, uuid, boolean)
  to authenticated;

create or replace function app.protocolo_vpa_abierta(p_estancia uuid) returns boolean
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias;
  a public.pendientes;
  n public.pendientes;
begin
  select * into e from public.estancias x where x.id = p_estancia;
  if e.id is null or not app.vpa_exigida(e)
     or exists (select from public.pendientes p
                 where p.estancia_id = e.id and p.servicio_id = e.servicio_id and p.tipo = 'vpa'
                   and p.estado = 'abierto') then
    return false;
  end if;
  -- La última cerrada sin sucesora: la nueva la continúa (misma antigüedad; la anterior guarda
  -- quién la cerró y por qué).
  select * into a from public.pendientes x
   where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.tipo = 'vpa' and x.estado <> 'abierto'
     and not exists (select from public.pendientes s where s.anterior_id = x.id and s.tipo = x.tipo)
   order by x.cerrado_en desc nulls last, x.id
   limit 1;
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, anterior_id, regla_clave, datos)
  values (e.unidad_id, e.servicio_id, e.id, 'vpa',
          case when a.id is null then 'regla' else 'cadena' end::public.origen_pendiente, a.id,
          case when a.id is null then 'vpa' end,
          jsonb_build_object('reabre', 'vpa_del_protocolo'))
  on conflict do nothing
  returning * into n;
  return n.id is not null;
end $$;
revoke all on function app.protocolo_vpa_abierta(uuid) from public, anon, authenticated, service_role;

-- Datos existentes (0598): la misma regla, servicio por servicio (ya no omite la VPA cancelada).
create or replace function app.vpa_faltante_del_protocolo(p_servicio uuid) returns integer
language plpgsql set search_path = pg_catalog, public, pg_temp as $$
declare
  x record;
  n integer := 0;
begin
  for x in select e.id from public.estancias e
            where e.servicio_id = p_servicio and e.egreso_en is null and e.invalidada_en is null
              and e.requiere_protocolo order by e.id loop
    if app.protocolo_vpa_abierta(x.id) then
      perform app.recalcular_estado(x.id);
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- ── A. El juez del protocolo ────────────────────────────────────────────────────
-- Laboratorios por recabar que miran el protocolo (los mismos de app.protocolo_para_programar).
create or replace function app.protocolo_labs_abiertos(e public.estancias) returns text[]
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select array(select distinct x.tipo::text from public.pendientes x
                where x.estancia_id = e.id and x.servicio_id = e.servicio_id and x.estado = 'abierto'
                  and x.tipo in ('labs_prequirurgicos', 'labs_tomados', 'actualizar_labs', 'tomar_tsh')
                order by 1)
$$;

-- «Laboratorios alterados avisan, no bloquean» (Ángel, 6 dic: «está bien que avise que los labs
-- están alterados pero eso no debe bloquear la programación si es que ya tiene el protocolo
-- completo, ya será decisión del servicio si pasa así o no»). Dos conceptos: FALTA (bloquea) y
-- AVISO (no bloquea). Y después: «deberá de ser solo aviso, de que tienen el protocolo completo
-- pero con analíticas anormales»: TODA analítica anormal es aviso (Hb, TP, plaquetas, glucosa no
-- operable, TSH elevada, baja o crítica), con su nivel para el color: «están alterados, no quiere
-- decir que no existan». Sigue siendo FALTA (camino normal detenido, «como ahora»): lo que no está
-- (laboratorio, vigencia, estudio, valoración, pendiente abierto del protocolo), la VPO/VPA «no apto»
-- («se puede detener de manera definitiva») y «grave» (como hoy; confirmación pendiente del jefe), y
-- lo que detiene a «Programar». Mover un motivo de lado = cambiar ESTA lista (y su espejo
-- AVISOS_DEL_PROTOCOLO en src/lib/dominio/censo/motivos-protocolo.ts) con su prueba.
create or replace function app.protocolo_es_aviso(p_clave text) returns boolean
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(p_clave in ('hb_baja', 'tp_prolongado', 'plaquetas_bajas', 'glucosa_alta',
                              'tsh_elevada', 'tsh_baja', 'tsh_critica'), false)
$$;

-- Los avisos del semáforo (no bloquean): {clave, nivel, texto}, en su orden.
create or replace function app.protocolo_avisos(p_semaforo jsonb) returns jsonb
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('clave', m ->> 'clave', 'nivel', m ->> 'nivel',
                                               'texto', m ->> 'texto') order by o), '[]'::jsonb)
    from jsonb_array_elements(coalesce(p_semaforo -> 'motivos', '[]'::jsonb)) with ordinality x (m, o)
   where app.protocolo_es_aviso(m ->> 'clave')
$$;

-- LA lista de lo que FALTA (sin lo que detiene a «Programar» ni los avisos). Mismos textos y orden
-- que protocolo_de.
create or replace function app.protocolo_detalle(e public.estancias, p_semaforo jsonb, p_labs_abiertos text[])
returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  d jsonb := '[]'::jsonb;
  m jsonb;
  t text;
  vencidos boolean := false;
begin
  if not e.requiere_protocolo then
    return jsonb_build_array(jsonb_build_object('clave', 'sin_protocolo', 'nivel', 'rojo',
                                                'texto', 'No requiere protocolo prequirúrgico'));
  end if;
  if e.estado not in ('recien_ingresado', 'listo_para_programar') then
    d := d || jsonb_build_object('clave', 'estado', 'nivel', 'rojo', 'texto', case e.estado
      when 'en_evolucion' then 'En evolución' || coalesce(': ' || nullif(trim(e.estado_motivo), ''), '')
      when 'programado' then 'Ya está programado'
      else 'Ya no está en protocolo (' || replace(e.estado::text, '_', ' ') || ')' end);
  end if;
  for m in select * from jsonb_array_elements(p_semaforo -> 'motivos') loop
    -- Una analítica presente pero fuera de rango avisa, no falta (Ángel, 6 dic).
    continue when app.protocolo_es_aviso(m ->> 'clave');
    d := d || jsonb_build_object('clave', m ->> 'clave', 'nivel', m ->> 'nivel', 'texto', m ->> 'texto');
    vencidos := vencidos or m ->> 'clave' = 'labs_vencidos';
  end loop;
  -- «Se opera aceptando el riesgo» (0467): sin valoración ni laboratorios. Antes el semáforo quedaba
  -- verde (estado listo) y «Programar» decía «le falta» por los laboratorios por recabar.
  if p_semaforo ? 'urgencia' then
    return d;
  end if;
  foreach t in array coalesce(p_labs_abiertos, '{}') loop
    -- El "Pedir laboratorios" que renació por vencimiento ya está dicho ("Laboratorios vencidos").
    continue when t = 'labs_prequirurgicos' and vencidos;
    d := d || jsonb_build_object('clave', t, 'nivel', 'amarillo', 'texto', case t
      when 'labs_prequirurgicos' then 'Faltan laboratorios prequirúrgicos'
      when 'labs_tomados' then 'Falta el resultado de laboratorios'
      when 'actualizar_labs' then 'Faltan laboratorios actualizados'
      else 'Falta TSH' end);
  end loop;
  return d;
end $$;

create or replace function app.protocolo_de(e public.estancias, p_semaforo jsonb, p_labs_abiertos text[])
returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  d jsonb := app.protocolo_detalle(e, p_semaforo, p_labs_abiertos);
begin
  return jsonb_build_object(
    'cumple', jsonb_array_length(d) = 0,
    'motivos', coalesce((select jsonb_agg(x ->> 'texto' order by o) from jsonb_array_elements(d) with ordinality y (x, o)),
                        '[]'::jsonb));
end $$;

-- Lo que detiene al «Programar» abierto (piel o infección, otro), con los textos de
-- app.programar_condicion_con. Sin «Programar» abierto no hay detención que cuente.
create or replace function app.protocolo_detenciones(e public.estancias) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'clave', 'detencion', 'nivel', 'amarillo', 'detencion_id', x.id, 'pendiente_id', x.pendiente_id,
           'texto', case x.motivo when 'piel_infeccion' then 'Piel o infección en el sitio: ' || x.texto else x.texto end)
           order by x.creado_en, x.id), '[]'::jsonb)
    from public.pendientes p
    join public.programar_detenciones x
      on x.estancia_id = e.id and x.programar_id = coalesce(p.nacio_de, p.id)
     and x.terminada_en is null and x.motivo in ('piel_infeccion', 'otro')
   where p.estancia_id = e.id and p.servicio_id = e.servicio_id and p.tipo = 'programar_cirugia'
     and p.estado = 'abierto'
$$;

-- El juez: ¿se puede programar? (listo) y por qué no (motivos con clave, nivel y texto).
create or replace function app.protocolo_juicio(e public.estancias, p_semaforo jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  d jsonb;
begin
  if e.requiere_protocolo is false then
    -- Sin protocolo: no hay «Programar»; el estado lo fija «Sin protocolo» (en evolución, a mano).
    -- Si algo lo dejó en recién ingresado o listo, manda el semáforo, como antes.
    -- Si algo lo dejó en recién ingresado o listo, manda el semáforo sin sus avisos, como antes.
    return jsonb_build_object('listo', not exists (
                                select from jsonb_array_elements(coalesce(p_semaforo -> 'motivos', '[]'::jsonb)) m
                                 where not app.protocolo_es_aviso(m ->> 'clave')),
                              'requiere', false,
                              'motivos', app.protocolo_detalle(e, p_semaforo, '{}'),
                              'avisos', app.protocolo_avisos(p_semaforo));
  end if;
  d := app.protocolo_detalle(e, p_semaforo, app.protocolo_labs_abiertos(e)) || app.protocolo_detenciones(e);
  return jsonb_build_object('listo', jsonb_array_length(d) = 0, 'requiere', true, 'motivos', d,
                            'avisos', app.protocolo_avisos(p_semaforo));
end $$;
comment on function app.protocolo_juicio(public.estancias, jsonb) is
  'El juez del protocolo (0606): listo ⇔ sin motivos que falten (semáforo sin sus avisos, laboratorios por recabar, lo que detiene a «Programar»). Las analíticas fuera de rango van en avisos: no bloquean. Lo usan el estado y la lectura del censo.';

do $$
declare
  f text;
begin
  foreach f in array array['app.protocolo_labs_abiertos(public.estancias)',
                           'app.protocolo_es_aviso(text)',
                           'app.protocolo_avisos(jsonb)',
                           'app.protocolo_detalle(public.estancias, jsonb, text[])',
                           'app.protocolo_detenciones(public.estancias)',
                           'app.protocolo_juicio(public.estancias, jsonb)'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    -- Como app.estado_derivado y app.semaforo_prequirurgico (que las llaman).
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;

create or replace function app.estado_derivado(e public.estancias) returns public.estado_estancia
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
begin
  if e.estado_manual or e.estado not in ('recien_ingresado', 'listo_para_programar') then
    return e.estado;
  end if;
  return case when (app.protocolo_juicio(e, app.semaforo_prequirurgico(e)) ->> 'listo')::boolean
              then 'listo_para_programar' else 'recien_ingresado' end::public.estado_estancia;
end $$;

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
  perform app.vencer_laboratorios(e.id);
  perform app.protocolo_vpa_abierta(e.id);
  -- «Programar» primero: el estado lo mira (listo ⇔ «Programar» abierto y listo).
  perform app.sincronizar_programar(e.id);
  select * into e from public.estancias where id = e.id;
  nuevo := app.estado_derivado(e);
  if nuevo is distinct from e.estado then
    update public.estancias set estado = nuevo where id = e.id;
  end if;
  return nuevo;
end $$;

-- fn_cambiar_estado: al volver «según su protocolo» (o cualquier cambio) termina recalculando, para
-- que «Programar» y el estado queden juntos (antes solo derivaba el estado).
do $$
declare
  d text := pg_get_functiondef('app.fn_cambiar_estado(uuid, public.estado_estancia, text, integer)'::regprocedure);
  viejo text := $v$   where id = e.id and servicio_id = v_servicio
  returning * into e;
  return e;$v$;
  nuevo text := $v$   where id = e.id and servicio_id = v_servicio
  returning * into e;
  -- 0606: «Programar» y el estado, juntos (laboratorios vencidos, VPA, detenciones).
  perform app.recalcular_estado(e.id);
  select * into e from public.estancias where id = e.id;
  return e;$v$;
begin
  if position(viejo in d) = 0 then
    raise exception '0606: app.fn_cambiar_estado cambió; revisa el parche';
  end if;
  execute replace(d, viejo, nuevo);
end $$;

-- ── B. «No aplica» de cualquiera en lo que nace solo ─────────────────────────────
do $$
declare
  d text := pg_get_functiondef('app.fn_decidir_pendiente(uuid, public.decision_pendiente, text)'::regprocedure);
  viejo text := $v$    if not app.es_jefe()
       and p.creado_por is distinct from app.personal_actual()
       and now() >= p.nacio_en + interval '10 minutes' then
      raise exception 'Pasados 10 minutos, solo el jefe marca "No aplica" en un pendiente que no agregaste'
        using errcode = '42501';
    end if;$v$;
  nuevo text := $v$    -- 0606: lo que nace solo, cualquiera con motivo (Ángel, 6 dic); lo escrito a mano, quien lo
    -- escribió, cualquiera en sus primeros 10 minutos o el jefe.
    if not app.es_jefe() and not app.pendiente_no_aplica_libre(p)
       and p.creado_por is distinct from app.personal_actual()
       and now() >= p.nacio_en + interval '10 minutes' then
      raise exception 'Pasados 10 minutos, solo el jefe marca "No aplica" en un pendiente escrito por otra persona'
        using errcode = '42501';
    end if;$v$;
begin
  if position(viejo in d) = 0 then
    raise exception '0606: app.fn_decidir_pendiente cambió; revisa el parche';
  end if;
  execute replace(d, viejo, nuevo);
end $$;

-- ── D. Una captura cierra una sola Hb posquirúrgica ─────────────────────────────
do $$
declare
  d text := pg_get_functiondef(
    'app.censo_capturar_fijos(public.estancias, public.baterias_laboratorio, numeric, numeric, integer, numeric, numeric, uuid)'::regprocedure);
  firma_vieja text := 'p_tsh numeric, p_clave uuid)';
  firma_nueva text := 'p_tsh numeric, p_clave uuid, p_hb_pendiente uuid DEFAULT NULL::uuid)';
  viejo text := $v$  if p_hb is not null and b.contexto = 'posquirurgico' then
    v_cerrar := v_cerrar || 'hb_posquirurgica'::public.tipo_pendiente;
  end if;
  perform app.censo_cerrar_pendientes(e.id, v_cerrar, 'resuelto', 'Resultados capturados');$v$;
  nuevo text := $v$  perform app.censo_cerrar_pendientes(e.id, v_cerrar, 'resuelto', 'Resultados capturados');
  -- 0606 (Ángel, 6 dic): con dos Hb posquirúrgicas abiertas, una captura cierra solo una: la que se
  -- recaba (si se capturó desde ella) o la más antigua.
  if p_hb is not null and b.contexto = 'posquirurgico' then
    update public.pendientes
       set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(),
           cierre_nota = 'Resultados capturados'
     where id = coalesce(
             (select x.id from public.pendientes x
               where p_hb_pendiente is not null and x.id = p_hb_pendiente and x.estancia_id = e.id
                 and x.servicio_id = e.servicio_id and x.tipo = 'hb_posquirurgica'),
             (select x.id from public.pendientes x
               where p_hb_pendiente is null and x.estancia_id = e.id and x.servicio_id = e.servicio_id
                 and x.tipo = 'hb_posquirurgica' and x.estado = 'abierto'
               order by x.nacio_en, x.creado_en, x.id
               limit 1))
       and estado = 'abierto';
  end if;$v$;
begin
  if position(viejo in d) = 0 or position(firma_vieja in d) = 0 then
    raise exception '0606: app.censo_capturar_fijos cambió; revisa el parche';
  end if;
  drop function app.censo_capturar_fijos(public.estancias, public.baterias_laboratorio, numeric, numeric, integer,
                                         numeric, numeric, uuid);
  execute replace(replace(d, viejo, nuevo), firma_vieja, firma_nueva);
end $$;
revoke all on function app.censo_capturar_fijos(public.estancias, public.baterias_laboratorio, numeric, numeric,
                                                integer, numeric, numeric, uuid, uuid)
  from public, anon, authenticated, service_role;

do $$
declare
  d text := pg_get_functiondef('app.fn_capturar_bateria(uuid, timestamptz, uuid, jsonb, jsonb, boolean, public.contexto_laboratorio, uuid, uuid)'::regprocedure);
  viejo text := 'r := app.censo_capturar_fijos(e, b, v_hb, v_tp, v_plt::integer, v_glu, v_tsh, null);';
  nuevo text := 'r := app.censo_capturar_fijos(e, b, v_hb, v_tp, v_plt::integer, v_glu, v_tsh, null,
                                    case when v_p.tipo = ''hb_posquirurgica'' then v_p.id end);';
begin
  if position(viejo in d) = 0 then
    raise exception '0606: app.fn_capturar_bateria cambió; revisa el parche';
  end if;
  execute replace(d, viejo, nuevo);
end $$;

-- ── Lectura del censo: el juicio, «operado» y «No aplica» ───────────────────────
do $$
declare
  d text := pg_get_functiondef('app.censo_filas(uuid[])'::regprocedure);
  cambios text[][] := array[
    array[$v$  v_es_jefe boolean := app.es_jefe();$v$,
          $v$  v_es_jefe boolean := app.es_jefe();
  -- 0606: quien mira completa pendientes (el médico de base no).
  v_completa boolean := app.es_jefe() or not exists (
    select from public.personal x where x.id = coalesce(app.personal_declarado(), (app.jefe()).id)
       and x.servicio_id = app.servicio_id() and x.tipo = 'medico_base');$v$],
    array[$v$                                          'nace_solo', app.pendiente_nace_solo(x),$v$,
          $v$                                          'nace_solo', app.pendiente_nace_solo(x),
                                          'puede_no_aplica', app.puede_no_aplica_de(x, e, v_es_jefe, v_personal, v_completa),$v$],
    -- (Aparte: el objeto grande ya va en el tope de 100 argumentos.)
    array[$v$ limit 20) s)) || jsonb_build_object($v$,
          $v$ limit 20) s)) || jsonb_build_object(
           'protocolo', app.protocolo_juicio(e, k.sem), 'operado', app.estancia_operada(e)) || jsonb_build_object($v$]];
  i integer;
begin
  for i in 1 .. array_length(cambios, 1) loop
    if position(cambios[i][1] in d) = 0 then
      raise exception '0606: app.censo_filas cambió (%); revisa el parche', i;
    end if;
    d := replace(d, cambios[i][1], cambios[i][2]);
  end loop;
  execute d;
end $$;
