-- Censo: operaciones (única vía de escritura de las tablas de 0040 y de los cambios clínicos de
-- la estancia). Todas: security definer, search_path fijo, exigen sesión de captura (jefe o
-- dispositivo "personal") del mismo servicio con app.exigir_captura(), y toman los candados en el
-- orden fijo de 0041 (estancia → candado de cama → filas hijas → notificaciones). Ninguna toma la
-- fila de la persona. Errores con mensaje en español y SQLSTATE estable:
--   22023 dato inválido · 42501 sin permiso · P0002 no encontrado · P0001 regla de negocio ·
--   23505 cama ocupada (hint cama_ocupada) · 40001 versión vieja (hint conflicto_version).
--
-- El ingreso sigue siendo app.fn_ingresar_paciente (0016): obligatorios nombre, diagnóstico, NSS
-- (10 dígitos ± verificador) y agregado; cama opcional; médico tratante por rol. Al insertarse la
-- estancia, 0041 crea los pendientes de regla. app.fn_completar_ingreso captura en seguida lo que
-- el residente ya traía (laboratorios, protocolo, impedimentos); es idempotente.

-- ── Ayudas internas (sin grant: solo las llaman estas funciones) ────────────────
-- Estancia activa del servicio de quien llama, con candado. version_leida: concurrencia optimista.
create or replace function app.censo_tomar_estancia(estancia uuid, version_leida integer default null)
returns public.estancias
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
begin
  select * into e from public.estancias
   where id = censo_tomar_estancia.estancia and servicio_id = v_servicio for update;
  if not found then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  if e.egreso_en is not null then
    raise exception 'El paciente ya egresó del censo' using errcode = 'P0001';
  end if;
  if version_leida is not null and e.version <> version_leida then
    raise exception 'El paciente cambió mientras lo editabas; vuelve a cargar el censo'
      using errcode = '40001', hint = 'conflicto_version';
  end if;
  return e;
end $$;

-- Cierra los pendientes abiertos de esos tipos. Devuelve cuántos.
create or replace function app.censo_cerrar_pendientes(
  estancia uuid, tipos public.tipo_pendiente[], estado public.estado_pendiente, nota text
) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare n integer;
begin
  update public.pendientes p
     set estado = censo_cerrar_pendientes.estado, cerrado_en = now(), cerrado_por = app.personal_actual(),
         cierre_nota = left(nullif(trim(nota), ''), 300)
   where p.estancia_id = censo_cerrar_pendientes.estancia and p.estado = 'abierto' and p.tipo = any (tipos);
  get diagnostics n = row_count;
  return n;
end $$;

-- hb_ultima / hb_ultima_en: copia de la última Hb no anulada (columna del censo).
create or replace function app.censo_actualizar_hb(estancia uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_hb numeric;
  v_en timestamptz;
begin
  select l.hb, l.tomado_en into v_hb, v_en from public.laboratorios l
   where l.estancia_id = censo_actualizar_hb.estancia and l.anulado_en is null and l.hb is not null
   order by l.tomado_en desc, l.secuencia desc limit 1;
  update public.estancias set hb_ultima = v_hb, hb_ultima_en = v_en
   where id = censo_actualizar_hb.estancia and (hb_ultima, hb_ultima_en) is distinct from (v_hb, v_en);
end $$;

-- ── Ingreso: completar lo que ya traía ─────────────────────────────────────────
-- p_protocolo: lo que ya tiene de protocolo ('labs', 'ecg', 'rx_torax'): cierra esos pendientes.
-- Los laboratorios se capturan con una clave derivada de la estancia: repetir no duplica.
create or replace function app.fn_completar_ingreso(
  p_estancia uuid,
  p_hb numeric default null,
  p_tp_seg numeric default null,
  p_plaquetas integer default null,
  p_glucosa numeric default null,
  p_tsh numeric default null,
  p_labs_tomados_en timestamptz default null,
  p_protocolo text[] default '{}',
  p_impedimentos text[] default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  v_tipos public.tipo_pendiente[];
begin
  if not coalesce(p_protocolo, '{}') <@ array['labs', 'ecg', 'rx_torax'] then
    raise exception 'Protocolo desconocido (labs, ecg, rx_torax)' using errcode = '22023';
  end if;
  if coalesce(p_hb, p_tp_seg, p_plaquetas, p_glucosa, p_tsh) is not null then
    perform app.fn_capturar_laboratorios(
      p_estancia => e.id, p_hb => p_hb, p_tp_seg => p_tp_seg, p_plaquetas => p_plaquetas,
      p_glucosa => p_glucosa, p_tsh => p_tsh, p_tomado_en => coalesce(p_labs_tomados_en, e.ingreso_en),
      p_contexto => 'prequirurgico',
      p_clave_idempotencia => md5('censo:ingreso:labs:' || e.id::text)::uuid);
  end if;
  v_tipos := array(select case t when 'labs' then 'labs_prequirurgicos' else t end::public.tipo_pendiente
                     from unnest(coalesce(p_protocolo, '{}')) t);
  if cardinality(v_tipos) > 0 then
    perform app.censo_cerrar_pendientes(e.id, v_tipos, 'resuelto', 'Ya lo tenía al ingresar');
  end if;
  if p_impedimentos is not null then
    update public.estancias set impedimentos = p_impedimentos where id = e.id;
  end if;
  perform app.recalcular_estado(e.id);
  select * into e from public.estancias where id = e.id;
  return jsonb_build_object('estancia_id', e.id, 'estado', e.estado, 'version', e.version,
                            'semaforo', app.semaforo_prequirurgico(e));
end $$;

-- ── Médico tratante por rol para quien quedó sin médico ─────────────────────────
-- (consulta externa sin médico indicado, o ingreso cuando nadie del rol estaba disponible).
-- Idempotente: si ya tiene médico, no cambia nada ni mueve el rol. Reasignar es del jefe (0016).
create or replace function app.fn_asignar_tratante_rol(p_estancia uuid) returns public.estancias
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  v_medico uuid;
begin
  if e.medico_tratante_id is not null then
    return e;
  end if;
  v_medico := app.asignar_medico_rol(e.servicio_id, app.fecha_merida(now()));
  if v_medico is null then
    raise exception 'No hay médico de base disponible en el rol' using errcode = 'P0001';
  end if;
  update public.estancias set medico_tratante_id = v_medico where id = e.id returning * into e;
  return e;
end $$;

-- ── Estado ─────────────────────────────────────────────────────────────────────
-- Cualquier regreso está permitido y queda en el historial (estancia_estados) y la auditoría.
-- "Recién ingresado" y "listo para programar" vuelven al cálculo del sistema (semáforo): se
-- pide cualquiera de los dos y el sistema pone el que corresponda. "Programado" solo si hay una
-- cirugía programada (lo fija el calendario). "Alta demorada" exige la causa (no médica).
create or replace function app.fn_cambiar_estado(
  p_estancia uuid, p_estado public.estado_estancia, p_motivo text default null, p_version integer default null
) returns public.estancias
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia, p_version);
  v_motivo text := left(nullif(trim(p_motivo), ''), 300);
  v_manual boolean;
begin
  if p_estado is null then
    raise exception 'Falta el estado' using errcode = '22023';
  end if;
  if p_estado = 'alta_demorada' and v_motivo is null then
    raise exception 'El alta demorada requiere la causa (p. ej. sin ambulancia, papeleo)' using errcode = '22023';
  end if;
  if p_estado = 'programado' and not exists (
       select from public.cirugias c where c.estancia_id = e.id and c.estado = 'programada') then
    raise exception 'Programado se marca al asignar fecha en el calendario de quirófano' using errcode = '22023';
  end if;
  v_manual := p_estado in ('en_evolucion', 'prealta', 'listo_para_alta', 'alta_demorada');
  -- Recién ingresado / listo para programar: el que diga el semáforo (sin pasar por el otro).
  e.estado := p_estado;
  e.estado_manual := v_manual;
  update public.estancias
     set estado = app.estado_derivado(e), estado_manual = v_manual,
         estado_motivo = case when v_manual then v_motivo end
   where id = e.id
  returning * into e;
  return e;
end $$;

-- Bandera "grave" (con motivo): sección propia, nunca verde.
create or replace function app.fn_marcar_grave(p_estancia uuid, p_grave boolean, p_motivo text default null)
returns public.estancias
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  v_motivo text := left(nullif(trim(p_motivo), ''), 200);
begin
  if p_grave is null then
    raise exception 'Falta indicar si está grave' using errcode = '22023';
  end if;
  if p_grave and v_motivo is null and nullif(trim(e.grave_motivo), '') is null then
    raise exception 'Un paciente grave requiere motivo' using errcode = '22023';
  end if;
  update public.estancias
     set grave = p_grave,
         grave_motivo = case when p_grave then coalesce(v_motivo, e.grave_motivo) end
   where id = e.id;
  perform app.recalcular_estado(e.id);
  select * into e from public.estancias where id = e.id;
  return e;
end $$;

-- Lo que impide operar además de "grave" (§4).
create or replace function app.fn_marcar_impedimentos(p_estancia uuid, p_impedimentos text[])
returns public.estancias
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
begin
  if not coalesce(p_impedimentos, '{}') <@ array['tce_sin_resolver', 'derrame_pleural'] then
    raise exception 'Impedimento desconocido (tce_sin_resolver, derrame_pleural)' using errcode = '22023';
  end if;
  update public.estancias
     set impedimentos = array(select distinct i from unnest(coalesce(p_impedimentos, '{}')) i order by 1)
   where id = e.id;
  perform app.recalcular_estado(e.id);
  select * into e from public.estancias where id = e.id;
  return e;
end $$;

-- ── Laboratorios ───────────────────────────────────────────────────────────────
-- Captura con fecha (por omisión, ahora). Contexto por omisión: posquirúrgico si hay una cirugía
-- realizada de esta estancia antes de la toma; si no, prequirúrgico.
-- Efectos: hb_ultima, cierra pendientes de laboratorio ("¿ya se tomaron?", actualizar labs,
-- labs prequirúrgicos cuando ya hay Hb, TP y plaquetas, TSH, Hb posquirúrgica), recalcula el
-- estado y, con Hb posquirúrgica:
--   < hb_baja (10)        → una notificación breve, UNA sola vez por estancia y cirugía;
--   < hb_transfusion (8)  → notificación urgente "valorar transfusión" por cada toma así.
-- Devuelve {laboratorio_id, repetido, contexto, cirugia_id, alertas: [{clave, nueva}]}.
create or replace function app.fn_capturar_laboratorios(
  p_estancia uuid,
  p_hb numeric default null,
  p_tp_seg numeric default null,
  p_plaquetas integer default null,
  p_glucosa numeric default null,
  p_tsh numeric default null,
  p_tomado_en timestamptz default null,
  p_contexto public.contexto_laboratorio default null,
  p_cirugia uuid default null,
  p_clave_idempotencia uuid default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  cfg jsonb := app.config_censo(e.servicio_id);
  v_tomado timestamptz := coalesce(p_tomado_en, now());
  v_cirugia uuid := p_cirugia;
  v_contexto public.contexto_laboratorio;
  l public.laboratorios;
  v_labs jsonb;
  v_cerrar public.tipo_pendiente[] := array['labs_tomados', 'actualizar_labs']::public.tipo_pendiente[];
  v_alertas jsonb := '[]'::jsonb;
  v_nombre text;
  v_id uuid;
begin
  if coalesce(p_hb, p_tp_seg, p_plaquetas, p_glucosa, p_tsh) is null then
    raise exception 'Captura al menos un valor de laboratorio' using errcode = '22023';
  end if;
  if v_tomado > now() + interval '5 minutes' then
    raise exception 'La fecha del laboratorio no puede ser futura' using errcode = '22023';
  end if;
  if p_clave_idempotencia is not null then
    select * into l from public.laboratorios where clave_idempotencia = p_clave_idempotencia;
    if found then
      if l.estancia_id <> e.id then
        raise exception 'Clave de idempotencia ya usada' using errcode = '22023';
      end if;
      return jsonb_build_object('laboratorio_id', l.id, 'repetido', true, 'contexto', l.contexto,
                                'cirugia_id', l.cirugia_id, 'alertas', '[]'::jsonb);
    end if;
  end if;

  if v_cirugia is not null then
    if not exists (select from public.cirugias c where c.id = v_cirugia and c.estancia_id = e.id) then
      raise exception 'La cirugía no es de este internamiento' using errcode = '22023';
    end if;
  else
    select c.id into v_cirugia from public.cirugias c
     where c.estancia_id = e.id and c.estado = 'realizada'
       and coalesce(c.salida_quirofano, c.entrada_quirofano, c.cerrada_en) <= v_tomado
     order by coalesce(c.salida_quirofano, c.entrada_quirofano, c.cerrada_en) desc limit 1;
  end if;
  v_contexto := coalesce(p_contexto, (case when v_cirugia is not null then 'posquirurgico' else 'prequirurgico' end)::public.contexto_laboratorio);
  if v_contexto <> 'posquirurgico' and p_cirugia is null then
    v_cirugia := null;
  end if;

  insert into public.laboratorios
    (unidad_id, servicio_id, estancia_id, cirugia_id, clave_idempotencia, tomado_en, contexto,
     hb, tp_seg, plaquetas, glucosa, tsh, capturado_por)
  values (e.unidad_id, e.servicio_id, e.id, v_cirugia, p_clave_idempotencia, v_tomado, v_contexto,
          p_hb, p_tp_seg, p_plaquetas, p_glucosa, p_tsh, app.personal_actual())
  returning * into l;

  perform app.censo_actualizar_hb(e.id);

  v_labs := app.censo_labs_vigentes(e.id);
  if v_labs -> 'hb' <> 'null'::jsonb and v_labs -> 'tp' <> 'null'::jsonb
     and v_labs -> 'plaquetas' <> 'null'::jsonb then
    v_cerrar := v_cerrar || 'labs_prequirurgicos'::public.tipo_pendiente;
  end if;
  if p_tsh is not null then
    v_cerrar := v_cerrar || 'tomar_tsh'::public.tipo_pendiente;
  end if;
  if p_hb is not null and v_contexto = 'posquirurgico' then
    v_cerrar := v_cerrar || 'hb_posquirurgica'::public.tipo_pendiente;
  end if;
  perform app.censo_cerrar_pendientes(e.id, v_cerrar, 'resuelto', 'Resultados capturados');

  if p_hb is not null and v_contexto = 'posquirurgico' and p_hb < (cfg ->> 'hb_baja')::numeric then
    select p.nombre_completo into v_nombre from public.pacientes p where p.id = e.paciente_id;
    insert into public.notificaciones
      (unidad_id, servicio_id, destinatario_id, tipo, severidad, titulo, cuerpo, recurso_tipo, recurso_id, clave_dedupe)
    values (e.unidad_id, e.servicio_id, e.medico_tratante_id, 'hb_posquirurgica_baja', 'atencion',
            left(format('Hb posquirúrgica %s g/dL · %s', p_hb, coalesce('cama ' || e.cama, v_nombre)), 200),
            left(format('%s: hemoglobina posquirúrgica menor de %s g/dL.', v_nombre, cfg ->> 'hb_baja'), 2000),
            'estancia', e.id,
            'censo:hb_posquirurgica:' || e.id::text || ':' || coalesce(v_cirugia::text, 'sin_cirugia'))
    on conflict (servicio_id, clave_dedupe) do nothing
    returning id into v_id;
    v_alertas := v_alertas || jsonb_build_object('clave', 'hb_posquirurgica_baja', 'nueva', v_id is not null);
    v_id := null;
    if p_hb < (cfg ->> 'hb_transfusion')::numeric then
      insert into public.notificaciones
        (unidad_id, servicio_id, destinatario_id, tipo, severidad, titulo, cuerpo, recurso_tipo, recurso_id, clave_dedupe)
      values (e.unidad_id, e.servicio_id, e.medico_tratante_id, 'valorar_transfusion', 'urgente',
              left(format('Valorar transfusión · Hb %s g/dL · %s', p_hb, coalesce('cama ' || e.cama, v_nombre)), 200),
              left(format('%s: hemoglobina posquirúrgica menor de %s g/dL. Valorar transfusión.', v_nombre,
                          cfg ->> 'hb_transfusion'), 2000),
              'estancia', e.id, 'censo:transfusion:' || l.id::text)
      on conflict (servicio_id, clave_dedupe) do nothing
      returning id into v_id;
      v_alertas := v_alertas || jsonb_build_object('clave', 'valorar_transfusion', 'nueva', v_id is not null);
    end if;
  end if;

  perform app.recalcular_estado(e.id);
  return jsonb_build_object('laboratorio_id', l.id, 'repetido', false, 'contexto', l.contexto,
                            'cirugia_id', l.cirugia_id, 'alertas', v_alertas);
end $$;

-- Anular una captura equivocada (no se borra ni se edita).
create or replace function app.fn_anular_laboratorio(p_laboratorio uuid, p_motivo text default null)
returns public.laboratorios
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  l public.laboratorios;
begin
  select * into l from public.laboratorios where id = p_laboratorio and servicio_id = v_servicio;
  if not found then
    raise exception 'Laboratorio no encontrado' using errcode = 'P0002';
  end if;
  perform app.censo_tomar_estancia(l.estancia_id);
  if l.anulado_en is not null then
    return l;
  end if;
  update public.laboratorios set anulado_en = now(), anulado_motivo = left(nullif(trim(p_motivo), ''), 300)
   where id = l.id returning * into l;
  perform app.censo_actualizar_hb(l.estancia_id);
  perform app.recalcular_estado(l.estancia_id);
  return l;
end $$;

-- ── Valoraciones VPO / VPA ─────────────────────────────────────────────────────
-- Cierra el pendiente de ese tipo (cualquiera que sea el resultado; "no apto" pone el semáforo
-- en rojo). Lo que pida el valorador va como pendiente manual aparte.
create or replace function app.fn_capturar_valoracion(
  p_estancia uuid,
  p_tipo public.tipo_valoracion,
  p_resultado public.resultado_valoracion,
  p_fecha date default null,
  p_riesgo text default null,
  p_nota text default null,
  p_clave_idempotencia uuid default null
) returns public.valoraciones
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  v public.valoraciones;
  v_fecha date := coalesce(p_fecha, app.fecha_merida(now()));
begin
  if p_tipo is null or p_resultado is null then
    raise exception 'Faltan el tipo y el resultado de la valoración' using errcode = '22023';
  end if;
  if v_fecha > app.fecha_merida(now()) then
    raise exception 'La fecha de la valoración no puede ser futura' using errcode = '22023';
  end if;
  if p_clave_idempotencia is not null then
    select * into v from public.valoraciones where clave_idempotencia = p_clave_idempotencia;
    if found then
      if v.estancia_id <> e.id then
        raise exception 'Clave de idempotencia ya usada' using errcode = '22023';
      end if;
      return v;
    end if;
  end if;
  insert into public.valoraciones
    (unidad_id, servicio_id, estancia_id, tipo, resultado, fecha, riesgo, nota, clave_idempotencia, capturado_por)
  values (e.unidad_id, e.servicio_id, e.id, p_tipo, p_resultado, v_fecha,
          left(nullif(trim(p_riesgo), ''), 60), left(nullif(trim(p_nota), ''), 300), p_clave_idempotencia,
          app.personal_actual())
  returning * into v;
  perform app.censo_cerrar_pendientes(e.id, array[p_tipo::text::public.tipo_pendiente], 'resuelto',
    'Valoración capturada: ' || replace(p_resultado::text, '_', ' '));
  perform app.recalcular_estado(e.id);
  return v;
end $$;

-- Anular una valoración. Si ya no queda otra vigente de ese tipo y la valoración se había pedido,
-- el pendiente vuelve a abrirse (como manual) para que el semáforo no quede en verde por error.
create or replace function app.fn_anular_valoracion(p_valoracion uuid, p_motivo text default null)
returns public.valoraciones
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v public.valoraciones;
  e public.estancias;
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
    insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, creado_por)
    values (e.unidad_id, e.servicio_id, e.id, v.tipo::text::public.tipo_pendiente, 'manual', app.personal_actual())
    on conflict do nothing;
  end if;
  perform app.recalcular_estado(e.id);
  return v;
end $$;

-- ── Pendientes ─────────────────────────────────────────────────────────────────
-- Manuales rápidos (y los de protocolo, si alguien los vuelve a pedir). Idempotente: si ya hay
-- uno abierto del mismo tipo (o con el mismo texto, si es "otro"), devuelve ese.
-- "¿Ya se tomaron?" lo crea la cadena; "a cargo de otro servicio" y "envío a tercer nivel"
-- tienen su propia función.
create or replace function app.fn_crear_pendiente(
  p_estancia uuid, p_tipo public.tipo_pendiente, p_descripcion text default null, p_datos jsonb default '{}'
) returns public.pendientes
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  v_desc text := left(nullif(trim(p_descripcion), ''), 300);
  p public.pendientes;
begin
  if p_tipo is null then
    raise exception 'Falta el tipo de pendiente' using errcode = '22023';
  end if;
  if p_tipo in ('labs_tomados', 'a_cargo_otro_servicio', 'envio_tercer_nivel') then
    raise exception 'Ese pendiente se registra con su propia operación' using errcode = '22023';
  end if;
  if p_tipo = 'otro' and v_desc is null then
    raise exception 'Escribe el pendiente' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_datos, '{}'::jsonb)) <> 'object' then
    raise exception 'Datos del pendiente inválidos' using errcode = '22023';
  end if;
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, datos, creado_por)
  values (e.unidad_id, e.servicio_id, e.id, p_tipo, v_desc, 'manual', coalesce(p_datos, '{}'::jsonb),
          app.personal_actual())
  on conflict do nothing
  returning * into p;
  if p.id is null then
    select * into p from public.pendientes x
     where x.estancia_id = e.id and x.tipo = p_tipo and x.estado = 'abierto'
       and (p_tipo <> 'otro' or lower(trim(x.descripcion)) = lower(v_desc));
  end if;
  perform app.recalcular_estado(e.id);
  return p;
end $$;

-- Resolver con un toque. Encadenados: pedir laboratorios (prequirúrgicos, actualizar, Hb
-- posquirúrgica, TSH) abre "¿ya se tomaron?", que el sistema recuerda hasta que se resuelve o
-- se capturan los resultados. Repetir sobre uno ya cerrado no hace nada.
-- Devuelve {pendiente, siguiente} (siguiente: el encadenado abierto, o null).
create or replace function app.fn_resolver_pendiente(p_pendiente uuid, p_nota text default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_estancia uuid;
  e public.estancias;
  p public.pendientes;
  s public.pendientes;
begin
  select x.estancia_id into v_estancia from public.pendientes x
   where x.id = p_pendiente and x.servicio_id = v_servicio;
  if v_estancia is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(v_estancia);
  select * into p from public.pendientes where id = p_pendiente for update;
  if p.estado = 'abierto' then
    update public.pendientes
       set estado = 'resuelto', cerrado_en = now(), cerrado_por = app.personal_actual(),
           cierre_nota = left(nullif(trim(p_nota), ''), 300)
     where id = p.id returning * into p;
    if p.tipo in ('labs_prequirurgicos', 'actualizar_labs', 'hb_posquirurgica', 'tomar_tsh') then
      insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, anterior_id, creado_por)
      values (e.unidad_id, e.servicio_id, e.id, 'labs_tomados', 'cadena', p.id, app.personal_actual())
      on conflict do nothing;
    end if;
    perform app.recalcular_estado(e.id);
  end if;
  if p.tipo in ('labs_prequirurgicos', 'actualizar_labs', 'hb_posquirurgica', 'tomar_tsh') then
    select * into s from public.pendientes x
     where x.estancia_id = e.id and x.tipo = 'labs_tomados' and x.estado = 'abierto';
  end if;
  return jsonb_build_object('pendiente', to_jsonb(p),
                            'siguiente', case when s.id is not null then to_jsonb(s) end);
end $$;

-- Quitar un pendiente (ya no aplica). Cancelar el envío a tercer nivel quita también su indicador.
create or replace function app.fn_cancelar_pendiente(p_pendiente uuid, p_motivo text default null)
returns public.pendientes
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_estancia uuid;
  e public.estancias;
  p public.pendientes;
begin
  select x.estancia_id into v_estancia from public.pendientes x
   where x.id = p_pendiente and x.servicio_id = v_servicio;
  if v_estancia is null then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  e := app.censo_tomar_estancia(v_estancia);
  select * into p from public.pendientes where id = p_pendiente for update;
  if p.estado <> 'abierto' then
    return p;
  end if;
  update public.pendientes
     set estado = 'cancelado', cerrado_en = now(), cerrado_por = app.personal_actual(),
         cierre_nota = left(nullif(trim(p_motivo), ''), 300)
   where id = p.id returning * into p;
  if p.tipo = 'envio_tercer_nivel' and e.envio_tercer_nivel then
    update public.estancias
       set envio_tercer_nivel = false, envio_tercer_nivel_en = null, envio_tercer_nivel_folio = null
     where id = e.id;
  end if;
  perform app.recalcular_estado(e.id);
  return p;
end $$;

-- ── Envío a tercer nivel (fecha y hora, folio) ─────────────────────────────────
-- Indicador propio en la estancia + pendiente de seguimiento con los datos. p_enviar = false lo
-- quita (y cancela el pendiente).
create or replace function app.fn_envio_tercer_nivel(
  p_estancia uuid, p_enviar boolean default true, p_fecha timestamptz default null, p_folio text default null
) returns public.estancias
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  v_datos jsonb;
begin
  if coalesce(p_enviar, true) then
    update public.estancias
       set envio_tercer_nivel = true,
           envio_tercer_nivel_en = coalesce(p_fecha, envio_tercer_nivel_en),
           envio_tercer_nivel_folio = coalesce(left(nullif(trim(p_folio), ''), 60), envio_tercer_nivel_folio)
     where id = e.id returning * into e;
    v_datos := jsonb_strip_nulls(jsonb_build_object('fecha', e.envio_tercer_nivel_en, 'folio', e.envio_tercer_nivel_folio));
    insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, datos, creado_por)
    values (e.unidad_id, e.servicio_id, e.id, 'envio_tercer_nivel', 'manual', v_datos, app.personal_actual())
    on conflict do nothing;
    update public.pendientes set datos = v_datos
     where estancia_id = e.id and tipo = 'envio_tercer_nivel' and estado = 'abierto' and datos is distinct from v_datos;
  else
    perform app.censo_cerrar_pendientes(e.id, array['envio_tercer_nivel']::public.tipo_pendiente[], 'cancelado',
                                        'Envío cancelado');
    update public.estancias
       set envio_tercer_nivel = false, envio_tercer_nivel_en = null, envio_tercer_nivel_folio = null
     where id = e.id returning * into e;
  end if;
  return e;
end $$;

-- ── A cargo de otro servicio o fuera de la unidad ──────────────────────────────
-- Pendiente con motivo obligatorio; el paciente queda "en evolución" y exige actualización diaria
-- (app.fn_actualizacion_diaria). Resolver el pendiente = vuelve a cargo del servicio.
create or replace function app.fn_a_cargo_otro_servicio(
  p_estancia uuid, p_motivo text, p_servicio text default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  v_motivo text := left(nullif(trim(p_motivo), ''), 300);
  v_servicio text := left(nullif(trim(p_servicio), ''), 100);
  p public.pendientes;
begin
  if v_motivo is null then
    raise exception 'Escribe por qué está a cargo de otro servicio (p. ej. infarto, TEP, desaturación)'
      using errcode = '22023';
  end if;
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, datos, creado_por)
  values (e.unidad_id, e.servicio_id, e.id, 'a_cargo_otro_servicio', v_motivo, 'manual',
          jsonb_strip_nulls(jsonb_build_object('servicio', v_servicio)), app.personal_actual())
  on conflict do nothing
  returning * into p;
  if p.id is null then
    select * into p from public.pendientes x
     where x.estancia_id = e.id and x.tipo = 'a_cargo_otro_servicio' and x.estado = 'abierto';
  end if;
  update public.estancias
     set estado = 'en_evolucion', estado_manual = true,
         estado_motivo = left(coalesce('A cargo de ' || v_servicio, 'A cargo de otro servicio') || ': ' || v_motivo, 300)
   where id = e.id returning * into e;
  return jsonb_build_object('pendiente', to_jsonb(p), 'estancia_id', e.id, 'estado', e.estado, 'version', e.version);
end $$;

create or replace function app.fn_actualizacion_diaria(
  p_pendiente uuid, p_texto text, p_clave_idempotencia uuid default null
) returns public.pendiente_actualizaciones
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  p public.pendientes;
  e public.estancias;
  a public.pendiente_actualizaciones;
begin
  select * into p from public.pendientes where id = p_pendiente and servicio_id = v_servicio;
  if not found then
    raise exception 'Pendiente no encontrado' using errcode = 'P0002';
  end if;
  if p.tipo <> 'a_cargo_otro_servicio' or p.estado <> 'abierto' then
    raise exception 'Solo se actualiza a diario un paciente a cargo de otro servicio' using errcode = 'P0001';
  end if;
  if length(trim(coalesce(p_texto, ''))) = 0 then
    raise exception 'Escribe en qué va el paciente' using errcode = '22023';
  end if;
  e := app.censo_tomar_estancia(p.estancia_id);
  if p_clave_idempotencia is not null then
    select * into a from public.pendiente_actualizaciones where clave_idempotencia = p_clave_idempotencia;
    if found then
      return a;
    end if;
  end if;
  insert into public.pendiente_actualizaciones
    (unidad_id, servicio_id, pendiente_id, estancia_id, fecha_bitacora, texto, clave_idempotencia, creado_por)
  values (e.unidad_id, e.servicio_id, p.id, e.id, app.fecha_bitacora(now()), left(trim(p_texto), 1000),
          p_clave_idempotencia, app.personal_actual())
  returning * into a;
  return a;
end $$;

-- ── Salida del operado (§12): alta / prealta / en evolución ───────────────────
-- Desde "Cirugías realizadas". p_cirugia: la cirugía realizada de este internamiento (por
-- omisión, la última). Alta → listo para alta (puede egresar de inmediato); prealta → reloj de
-- 24 h (0016); en evolución → motivo opcional. Devuelve también si se sugiere Hb posquirúrgica
-- (sangrado > 100 ml y sin Hb después de la cirugía).
create or replace function app.fn_salida_operado(
  p_estancia uuid, p_salida public.salida_operado, p_motivo text default null, p_cirugia uuid default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias := app.censo_tomar_estancia(p_estancia);
  cfg jsonb := app.config_censo(e.servicio_id);
  v_motivo text := left(nullif(trim(p_motivo), ''), 300);
  c public.cirugias;
  s public.salidas_operado;
  v_sugerir boolean;
begin
  if p_salida is null then
    raise exception 'Falta la salida del operado (alta, prealta o en evolución)' using errcode = '22023';
  end if;
  select * into c from public.cirugias x
   where x.estancia_id = e.id and x.estado = 'realizada' and (p_cirugia is null or x.id = p_cirugia)
   order by coalesce(x.salida_quirofano, x.entrada_quirofano, x.cerrada_en, x.solicitada_en) desc
   limit 1;
  if c.id is null then
    raise exception 'No hay una cirugía realizada registrada para este paciente' using errcode = 'P0001';
  end if;
  insert into public.salidas_operado (unidad_id, servicio_id, estancia_id, cirugia_id, salida, motivo, creado_por)
  values (e.unidad_id, e.servicio_id, e.id, c.id, p_salida, v_motivo, app.personal_actual())
  returning * into s;
  update public.estancias
     set estado = case p_salida when 'alta' then 'listo_para_alta' when 'prealta' then 'prealta'
                                else 'en_evolucion' end::public.estado_estancia,
         estado_manual = true,
         estado_motivo = coalesce(v_motivo, case p_salida when 'alta' then 'Alta tras cirugía'
                                                         when 'prealta' then 'Prealta (24 h)' end)
   where id = e.id returning * into e;
  v_sugerir := coalesce(c.sangrado_ml > (cfg ->> 'sangrado_sugiere_hb_ml')::numeric, false)
    and not exists (select from public.laboratorios l
                     where l.estancia_id = e.id and l.anulado_en is null and l.hb is not null
                       and l.tomado_en >= coalesce(c.salida_quirofano, c.entrada_quirofano, c.cerrada_en));
  return jsonb_build_object('salida_id', s.id, 'cirugia_id', c.id, 'estancia_id', e.id, 'estado', e.estado,
                            'version', e.version, 'prealta_hasta', e.prealta_hasta, 'sugerir_hb', v_sugerir);
end $$;

-- ── Cambio de cama ─────────────────────────────────────────────────────────────
-- p_cama nula o vacía = en espera de asignación. Si la cama está ocupada y p_intercambiar, los
-- dos pacientes intercambian camas (el otro recibe la cama anterior de este, o queda en espera
-- si este no tenía). Candados: las dos estancias en orden de id, luego los de cama (disparador).
create or replace function app.fn_cambiar_cama(
  p_estancia uuid, p_cama text, p_intercambiar boolean default false, p_version integer default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_cama text := left(nullif(trim(p_cama), ''), 20);
  e public.estancias;
  o public.estancias;
  v_otra uuid;
  v_anterior text;
begin
  if coalesce(p_intercambiar, false) and v_cama is not null then
    select x.id into v_otra from public.estancias x
     where x.servicio_id = v_servicio and x.egreso_en is null and x.via_ingreso <> 'otro_servicio'
       and upper(trim(x.cama)) = upper(v_cama) and x.id <> p_estancia
     limit 1;
  end if;
  if v_otra is not null then
    perform from public.estancias x where x.id in (p_estancia, v_otra) and x.servicio_id = v_servicio
     order by x.id for update;
  end if;
  e := app.censo_tomar_estancia(p_estancia, p_version);
  v_anterior := e.cama;
  if v_otra is not null then
    select * into o from public.estancias where id = v_otra;
    if o.egreso_en is null and upper(trim(o.cama)) = upper(v_cama) then
      update public.estancias set cama = null where id = e.id;
      update public.estancias set cama = v_anterior where id = o.id;
    else
      v_otra := null;
    end if;
  end if;
  update public.estancias set cama = v_cama where id = e.id returning * into e;
  return jsonb_build_object('estancia_id', e.id, 'cama', e.cama, 'version', e.version,
                            'intercambiada_con', v_otra, 'cama_de_la_otra', case when v_otra is not null then v_anterior end);
end $$;

-- ── Ejecución ──────────────────────────────────────────────────────────────────
grant execute on function app.fn_completar_ingreso(uuid, numeric, numeric, integer, numeric, numeric,
  timestamptz, text[], text[]) to authenticated;
grant execute on function app.fn_asignar_tratante_rol(uuid) to authenticated;
grant execute on function app.fn_cambiar_estado(uuid, public.estado_estancia, text, integer) to authenticated;
grant execute on function app.fn_marcar_grave(uuid, boolean, text) to authenticated;
grant execute on function app.fn_marcar_impedimentos(uuid, text[]) to authenticated;
grant execute on function app.fn_capturar_laboratorios(uuid, numeric, numeric, integer, numeric, numeric,
  timestamptz, public.contexto_laboratorio, uuid, uuid) to authenticated;
grant execute on function app.fn_anular_laboratorio(uuid, text) to authenticated;
grant execute on function app.fn_capturar_valoracion(uuid, public.tipo_valoracion, public.resultado_valoracion,
  date, text, text, uuid) to authenticated;
grant execute on function app.fn_anular_valoracion(uuid, text) to authenticated;
grant execute on function app.fn_crear_pendiente(uuid, public.tipo_pendiente, text, jsonb) to authenticated;
grant execute on function app.fn_resolver_pendiente(uuid, text) to authenticated;
grant execute on function app.fn_cancelar_pendiente(uuid, text) to authenticated;
grant execute on function app.fn_envio_tercer_nivel(uuid, boolean, timestamptz, text) to authenticated;
grant execute on function app.fn_a_cargo_otro_servicio(uuid, text, text) to authenticated;
grant execute on function app.fn_actualizacion_diaria(uuid, text, uuid) to authenticated;
grant execute on function app.fn_salida_operado(uuid, public.salida_operado, text, uuid) to authenticated;
grant execute on function app.fn_cambiar_cama(uuid, text, boolean, integer) to authenticated;
-- app.censo_tomar_estancia, app.censo_cerrar_pendientes y app.censo_actualizar_hb: sin nadie.
