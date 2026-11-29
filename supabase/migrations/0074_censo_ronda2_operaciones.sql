-- Ronda 2 del censo (docs/decisiones/2026-11-29-ronda-nocturna.md): reglas y operaciones.
--
--  · app.fn_ingresar_paciente (misma firma que 0046): guarda quién ingresó, aplica
--    banderas.censo.tratante_modo (por omisión "quien ingresa": el médico de base que ingresa se
--    lo queda; residente → por rol), guarda el turno del rol que consume (para devolverlo al
--    anular) y ya no toma como "estancia previa" un registro inválido. Reingreso, consulta
--    externa y posquirúrgico no cambian.
--  · Modo "rol al asignar cama": tratante temporal hasta que tiene cama (disparador
--    censo_tratante_cama).
--  · app.fn_anular_ingreso: quien ingresó o el jefe, dentro de anular_ingreso_min.
--  · app.fn_retirar_por_error / app.fn_restituir_estancia: solo el jefe; reversible.
--  · app.fn_deshacer_egreso no toca registros inválidos.
--  · Pendientes: del jefe y novedad (app.fn_crear_pendiente, app.fn_marcar_pendientes_vistos).
--  · Catálogo de camas: alta (una o varias), edición, activar/desactivar; camas libres y cama
--    censable.
--  · Jefatura: app.fn_configurar_tratante_modo y app.carga_por_medico.
-- Mismas reglas de 0042: security definer, search_path fijo, app.exigir_captura, candados
-- persona → rol_tratante → estancia → filas hijas.

-- ── Ingreso ────────────────────────────────────────────────────────────────────
create or replace function app.fn_ingresar_paciente(
  p_clave_idempotencia uuid,
  p_nombre_completo text,
  p_via_ingreso public.via_ingreso,
  p_nss text default null,
  p_agregado text default null,
  p_diagnostico_cie10 text default null,
  p_diagnostico_texto text default null,
  p_cama text default null,
  p_via_ingreso_detalle text default null,
  p_curp text default null,
  p_sexo public.sexo_paciente default null,
  p_fecha_nacimiento date default null,
  p_edad_al_ingreso integer default null,
  p_ingreso_en timestamptz default null,
  p_comorbilidades text[] default '{}',
  p_comorbilidad_otra text default null,
  p_alergias text[] default '{}',
  p_sin_alergias_conocidas boolean default false,
  p_anticoagulante boolean default false,
  p_anticoagulante_detalle text default null,
  p_tipo_sangre text default null,
  p_telefono text default null,
  p_estudios_imagen text[] default '{}',
  p_grave boolean default false,
  p_grave_motivo text default null,
  p_envio_tercer_nivel boolean default false,
  p_envio_tercer_nivel_en timestamptz default null,
  p_envio_tercer_nivel_folio text default null,
  p_medico_tratante_id uuid default null,
  p_sin_afiliacion boolean default false,
  p_lado public.lado_diagnostico default null,
  p_requiere_protocolo boolean default null,
  p_cirugia_id uuid default null,
  p_cirujano_id uuid default null,
  p_tratante_suplido boolean default false,
  p_manejo_inicial text default null,
  p_tratamiento_requerido text default null,
  p_sin_contestar text[] default '{}'
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  v_nss text := app.nss_canonico(p_nss);
  v_agregado text := app.normalizar_agregado(p_agregado);
  v_curp text := app.normalizar_curp(p_curp);
  v_cie10 text := app.normalizar_cie10(p_diagnostico_cie10);
  v_ingreso timestamptz := coalesce(p_ingreso_en, now());
  v_protocolo boolean := case when p_via_ingreso = 'posquirurgico' then false
                              else coalesce(p_requiere_protocolo, app.protocolo_sugerido(p_via_ingreso), true) end;
  v_nacimiento date;
  v_sexo public.sexo_paciente := p_sexo;
  v_edad integer;
  v_paciente uuid;
  v_dueno uuid;
  v_previa record;
  v_e public.estancias;
  v_dias integer;
  v_medico uuid;
  v_cx public.cirugias;
  v_cirujano uuid;
  v_suplente uuid;
  v_suplido_de uuid;
  v_yo uuid := app.personal_actual();
  v_modo text := app.tratante_modo(v_servicio);
  v_temporal boolean := false;
  v_rol public.rol_tratante;
  v_rol_orden smallint;
begin
  if p_clave_idempotencia is null then
    raise exception 'Falta la clave de idempotencia del envío' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('fn_ingresar_paciente:' || p_clave_idempotencia::text, 0));

  select * into v_e from public.estancias where clave_idempotencia = p_clave_idempotencia;
  if found then
    if v_e.servicio_id <> v_servicio then
      raise exception 'Clave de idempotencia ya usada' using errcode = '22023';
    end if;
    return jsonb_build_object('estancia_id', v_e.id, 'paciente_id', v_e.paciente_id,
      'resultado', 'repetida', 'reingreso_de_id', v_e.reingreso_de_id,
      'reingreso_dias', v_e.reingreso_dias, 'medico_tratante_id', v_e.medico_tratante_id,
      'requiere_protocolo', v_e.requiere_protocolo, 'estado', v_e.estado);
  end if;

  -- Obligatorios: nombre, diagnóstico (y su lado si lo admite), NSS y agregado.
  if length(trim(coalesce(p_nombre_completo, ''))) < 3 then
    raise exception 'Falta el nombre del paciente' using errcode = '22023';
  end if;
  if v_cie10 is null and length(trim(coalesce(p_diagnostico_texto, ''))) = 0 then
    raise exception 'Falta el diagnóstico' using errcode = '22023';
  end if;
  if p_lado is null and exists (select from public.cat_diagnosticos d where d.cie10 = v_cie10 and d.admite_lado) then
    raise exception 'Falta el lado del diagnóstico (derecho, izquierdo o bilateral)' using errcode = '22023';
  end if;
  if not coalesce(p_sin_contestar, '{}') <@ array['cronicas', 'alergias', 'anticoagulante'] then
    raise exception 'Lo no contestado solo puede ser cronicas, alergias o anticoagulante' using errcode = '22023';
  end if;
  if coalesce(p_sin_afiliacion, false) and not app.es_jefe() then
    raise exception 'Solo el jefe puede ingresar a un paciente sin afiliación' using errcode = '42501';
  end if;
  if p_nss is not null and v_nss is null then
    raise exception 'El NSS no es válido: 10 dígitos, o 11 con el dígito verificador correcto'
      using errcode = '22023';
  end if;
  if v_agregado is not null and not app.agregado_valido(v_agregado) then
    raise exception 'El agregado no es válido (ejemplo: 1M1990OR)' using errcode = '22023';
  end if;
  if app.agregado_anio(v_agregado) > extract(year from app.fecha_merida(now())) then
    raise exception 'El año de nacimiento del agregado no es posible' using errcode = '22023';
  end if;
  if not coalesce(p_sin_afiliacion, false) and (v_nss is null or v_agregado is null) then
    raise exception 'Faltan el NSS y el agregado' using errcode = '22023';
  end if;
  if v_agregado is not null and v_nss is null then
    raise exception 'El agregado requiere NSS' using errcode = '22023';
  end if;
  if v_curp is not null and not app.curp_valida(v_curp) then
    raise exception 'La CURP no es válida' using errcode = '22023';
  end if;
  if v_ingreso > now() + interval '5 minutes' then
    raise exception 'La hora de ingreso no puede ser futura' using errcode = '22023';
  end if;
  if p_grave and length(trim(coalesce(p_grave_motivo, ''))) = 0 then
    raise exception 'Un paciente grave requiere motivo' using errcode = '22023';
  end if;
  if (p_cirugia_id is not null or p_cirujano_id is not null or coalesce(p_tratante_suplido, false))
     and p_via_ingreso <> 'posquirurgico' then
    raise exception 'Cirugía, cirujano y suplencia son solo del ingreso posquirúrgico' using errcode = '22023';
  end if;

  v_nacimiento := coalesce(p_fecha_nacimiento, app.curp_fecha_nacimiento(v_curp));
  if v_sexo is null and v_curp is not null then
    v_sexo := case substr(v_curp, 11, 1) when 'H' then 'M' when 'M' then 'F' end;
  end if;
  v_sexo := coalesce(v_sexo, app.agregado_sexo(v_agregado));
  v_edad := coalesce(p_edad_al_ingreso,
    extract(year from age(app.fecha_merida(v_ingreso), v_nacimiento))::integer,
    extract(year from app.fecha_merida(v_ingreso))::integer - app.agregado_anio(v_agregado));
  if v_edad is null then
    raise exception 'Falta la edad (o la fecha de nacimiento, la CURP o el agregado)' using errcode = '22023';
  end if;

  if v_nss is not null then
    insert into public.pacientes as p
      (unidad_id, servicio_id, nss, agregado, curp, nombre_completo, sexo, fecha_nacimiento,
       alergias, sin_alergias_conocidas, tipo_sangre, telefono, provisional)
    values (v_unidad, v_servicio, v_nss, v_agregado, v_curp, trim(p_nombre_completo), v_sexo,
            v_nacimiento, coalesce(p_alergias, '{}'), coalesce(p_sin_alergias_conocidas, false),
            p_tipo_sangre, p_telefono, v_agregado is null)
    on conflict (unidad_id, nss, (coalesce(agregado, '')))
      where nss is not null and fusionado_en_id is null
      do nothing
    returning p.id into v_paciente;

    if v_paciente is null then
      select p.id, p.servicio_id into v_paciente, v_dueno from public.pacientes p
       where p.unidad_id = v_unidad and p.nss = v_nss
         and coalesce(p.agregado, '') = coalesce(v_agregado, '') and p.fusionado_en_id is null
         for update;
      update public.pacientes p set
        curp = coalesce(p.curp, v_curp),
        sexo = coalesce(p.sexo, v_sexo),
        fecha_nacimiento = coalesce(p.fecha_nacimiento, v_nacimiento),
        tipo_sangre = coalesce(p.tipo_sangre, p_tipo_sangre),
        telefono = coalesce(p.telefono, p_telefono),
        alergias = (select coalesce(array_agg(distinct a order by a), '{}')
                      from unnest(p.alergias || coalesce(p_alergias, '{}')) a),
        sin_alergias_conocidas = p.sin_alergias_conocidas and cardinality(coalesce(p_alergias, '{}')) = 0
       where p.id = v_paciente and v_dueno = v_servicio;
    end if;
  else
    insert into public.pacientes
      (unidad_id, servicio_id, curp, nombre_completo, sexo, fecha_nacimiento, alergias,
       sin_alergias_conocidas, tipo_sangre, telefono, provisional)
    values (v_unidad, v_servicio, v_curp, trim(p_nombre_completo), v_sexo, v_nacimiento,
            coalesce(p_alergias, '{}'), coalesce(p_sin_alergias_conocidas, false),
            p_tipo_sangre, p_telefono, true)
    returning id into v_paciente;
  end if;

  perform from public.pacientes where id = v_paciente for update;

  select * into v_e from public.estancias where paciente_id = v_paciente and egreso_en is null;
  if found then
    if v_e.servicio_id <> v_servicio then
      raise exception 'El paciente tiene una estancia activa en otro servicio' using errcode = 'P0001';
    end if;
    return jsonb_build_object('estancia_id', v_e.id, 'paciente_id', v_paciente,
      'resultado', 'ya_internado', 'reingreso_de_id', v_e.reingreso_de_id,
      'reingreso_dias', v_e.reingreso_dias, 'medico_tratante_id', v_e.medico_tratante_id,
      'requiere_protocolo', v_e.requiere_protocolo, 'estado', v_e.estado);
  end if;

  select e.id, e.egreso_en, e.medico_tratante_id into v_previa
    from public.estancias e
   where e.paciente_id = v_paciente and e.servicio_id = v_servicio and e.egreso_en is not null
     and e.invalidada_en is null  -- un ingreso anulado o retirado por error no es estancia previa
   order by e.egreso_en desc limit 1;
  if v_previa.id is not null then
    if p_ingreso_en is null and v_previa.egreso_en > v_ingreso then
      v_ingreso := v_previa.egreso_en;
    end if;
    if v_previa.egreso_en > v_ingreso then
      raise exception 'El ingreso es anterior al último egreso del paciente' using errcode = '22023';
    end if;
    v_dias := app.fecha_merida(v_ingreso) - app.fecha_merida(v_previa.egreso_en);
  end if;

  -- Médico tratante (censo §5 y decisiones del 29-nov).
  if p_via_ingreso = 'posquirurgico' then
    -- El cirujano: el que cerró la cirugía, o el indicado (cirugía de urgencia sin registro).
    if p_cirugia_id is not null then
      select * into v_cx from public.cirugias c
       where c.id = p_cirugia_id and c.servicio_id = v_servicio and c.paciente_id = v_paciente for update;
      if v_cx.id is null then
        raise exception 'La cirugía no es de este paciente' using errcode = '22023';
      end if;
      if v_cx.estado <> 'realizada' then
        raise exception 'La cirugía aún no está realizada' using errcode = '22023';
      end if;
      if v_cx.estancia_id is not null then
        raise exception 'La cirugía ya pertenece a otro internamiento' using errcode = '22023';
      end if;
    end if;
    if p_cirujano_id is not null and not exists (
         select from public.personal p where p.id = p_cirujano_id and p.servicio_id = v_servicio and p.activo
           and p.tipo in ('medico_base', 'jefe')) then
      raise exception 'El cirujano debe ser médico activo del servicio' using errcode = '22023';
    end if;
    v_cirujano := coalesce(v_cx.cerrada_por, p_cirujano_id);
    if coalesce(p_tratante_suplido, false) then
      if p_medico_tratante_id is null then
        raise exception 'Indica el médico tratante titular al que suplió el cirujano' using errcode = '22023';
      end if;
      if not app.medico_tratante_valido(p_medico_tratante_id, v_servicio) then
        raise exception 'El médico tratante titular debe ser médico de base activo del servicio' using errcode = '22023';
      end if;
      if v_cirujano is null then
        raise exception 'Falta el cirujano que operó en suplencia' using errcode = '22023';
      end if;
      if v_cirujano = p_medico_tratante_id then
        raise exception 'El titular y el cirujano que lo suplió deben ser distintos' using errcode = '22023';
      end if;
      v_medico := p_medico_tratante_id;
      v_suplente := v_cirujano;
      v_suplido_de := p_medico_tratante_id;
    else
      if p_medico_tratante_id is not null and not app.medico_tratante_valido(p_medico_tratante_id, v_servicio) then
        raise exception 'El médico tratante debe ser médico de base activo del servicio' using errcode = '22023';
      end if;
      v_medico := coalesce(p_medico_tratante_id,
        case when app.medico_tratante_valido(v_cirujano, v_servicio) then v_cirujano end);
    end if;
  elsif v_previa.id is not null and app.medico_tratante_valido(v_previa.medico_tratante_id, v_servicio) then
    v_medico := v_previa.medico_tratante_id;
  elsif p_via_ingreso = 'consulta_externa' then
    v_medico := coalesce(p_medico_tratante_id,
      case when app.medico_tratante_valido(app.personal_declarado(), v_servicio) then app.personal_declarado() end);
    if v_medico is not null and not app.medico_tratante_valido(v_medico, v_servicio) then
      raise exception 'El médico tratante debe ser médico de base activo del servicio' using errcode = '22023';
    end if;
  elsif v_modo = 'quien_ingresa' and app.medico_tratante_valido(v_yo, v_servicio) then
    -- Modo A (por omisión): el médico de base que ingresa se lo queda (no avanza el rol).
    v_medico := v_yo;
  elsif v_modo = 'rol_al_asignar_cama' and p_via_ingreso <> 'otro_servicio'
        and nullif(trim(p_cama), '') is null then
    -- Modo B sin cama: tratante TEMPORAL = quien ingresa; el rol avanza al asignarle cama
    -- (disparador censo_tratante_cama).
    v_medico := v_yo;
    v_temporal := true;
  else
    -- Por rol ahora (modo rol_al_ingresar; modo A con residente; modo B con cama desde el
    -- ingreso o de otro servicio). Se guarda cómo estaba
    -- el puntero para poder devolver el turno si el ingreso se anula.
    insert into public.rol_tratante (servicio_id, unidad_id) values (v_servicio, v_unidad)
    on conflict (servicio_id) do nothing;
    select * into v_rol from public.rol_tratante where servicio_id = v_servicio for update;
    v_medico := app.asignar_medico_rol(v_servicio, app.fecha_merida(v_ingreso));
    if v_medico is not null then
      select p.orden_rol into v_rol_orden from public.personal p where p.id = v_medico;
    end if;
  end if;

  insert into public.estancias
    (unidad_id, servicio_id, paciente_id, clave_idempotencia, cama, via_ingreso, via_ingreso_detalle,
     ingreso_en, edad_al_ingreso, diagnostico_cie10, diagnostico_texto, comorbilidades,
     comorbilidad_otra, estudios_imagen, anticoagulante, anticoagulante_detalle, grave,
     grave_motivo, envio_tercer_nivel, envio_tercer_nivel_en, envio_tercer_nivel_folio,
     medico_tratante_id, reingreso_de_id, reingreso_dias, requiere_protocolo, lado,
     manejo_inicial, tratamiento_requerido, suplente_cirujano_id, suplente_de_id,
     estado, estado_manual, estado_motivo, ingresado_por, ingresado_sesion, tratante_temporal,
     rol_consumido_orden, rol_previo_orden, rol_previo_personal_id)
  values
    (v_unidad, v_servicio, v_paciente, p_clave_idempotencia, nullif(trim(p_cama), ''), p_via_ingreso,
     nullif(trim(p_via_ingreso_detalle), ''), v_ingreso, v_edad, v_cie10, nullif(trim(p_diagnostico_texto), ''),
     coalesce(p_comorbilidades, '{}'), nullif(trim(p_comorbilidad_otra), ''),
     coalesce(p_estudios_imagen, '{}'), coalesce(p_anticoagulante, false), p_anticoagulante_detalle,
     coalesce(p_grave, false), p_grave_motivo, coalesce(p_envio_tercer_nivel, false),
     p_envio_tercer_nivel_en, nullif(trim(p_envio_tercer_nivel_folio), ''), v_medico,
     v_previa.id, v_dias, v_protocolo, p_lado, nullif(trim(p_manejo_inicial), ''),
     nullif(trim(p_tratamiento_requerido), ''), v_suplente, v_suplido_de,
     case when v_protocolo then 'recien_ingresado' else 'en_evolucion' end::public.estado_estancia,
     not v_protocolo,
     case when v_protocolo then null
          when p_via_ingreso = 'posquirurgico' then 'Vigilancia posquirúrgica' else 'Manejo médico' end,
     v_yo, auth.uid(), v_temporal, v_rol_orden,
     case when v_rol_orden is not null then v_rol.ultimo_orden end,
     case when v_rol_orden is not null then v_rol.ultimo_personal_id end)
  returning * into v_e;

  if v_cx.id is not null then
    update public.cirugias set estancia_id = v_e.id where id = v_cx.id;
  end if;
  -- Lo saltado con "Ir al resumen" queda como pregunta pendiente.
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, regla_clave, creado_por)
  select v_e.unidad_id, v_e.servicio_id, v_e.id, ('preguntar_' || s)::public.tipo_pendiente, 'regla',
         'preguntar_' || s, app.personal_actual()
    from unnest(coalesce(p_sin_contestar, '{}')) s
  on conflict do nothing;

  return jsonb_build_object('estancia_id', v_e.id, 'paciente_id', v_paciente,
    'resultado', 'creada', 'reingreso_de_id', v_e.reingreso_de_id,
    'reingreso_dias', v_e.reingreso_dias, 'medico_tratante_id', v_e.medico_tratante_id,
    'requiere_protocolo', v_e.requiere_protocolo, 'estado', v_e.estado,
    'tratante_temporal', v_e.tratante_temporal);
end $$;
-- ── Tratante temporal: el rol avanza al asignar cama ────────────────────────────
-- Antes de escribir la estancia (después de censo_cama por orden alfabético). Si el tratante era
-- temporal y alguien lo cambia a mano, deja de ser temporal. Si recibe cama (de "en espera" a una
-- cama del servicio), toma el siguiente del rol y guarda cómo estaba el puntero. Candados:
-- estancia → rol_tratante (el ingreso toma rol_tratante sin tocar estancias existentes).
create or replace function app.censo_tratante_cama() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  r public.rol_tratante;
  v uuid;
begin
  if new.egreso_en is not null or not new.tratante_temporal then
    return new;
  end if;
  if new.medico_tratante_id is distinct from old.medico_tratante_id then
    new.tratante_temporal := false;
    return new;
  end if;
  if old.cama is null and new.cama is not null and new.via_ingreso <> 'otro_servicio' then
    insert into public.rol_tratante (servicio_id, unidad_id) values (new.servicio_id, new.unidad_id)
    on conflict (servicio_id) do nothing;
    select * into r from public.rol_tratante where servicio_id = new.servicio_id for update;
    v := app.asignar_medico_rol(new.servicio_id, app.fecha_merida(now()));
    if v is not null then
      new.medico_tratante_id := v;
      new.tratante_temporal := false;
      new.rol_consumido_orden := (select p.orden_rol from public.personal p where p.id = v);
      new.rol_previo_orden := r.ultimo_orden;
      new.rol_previo_personal_id := r.ultimo_personal_id;
    end if;
  end if;
  return new;
end $$;

create trigger censo_tratante_cama before update of cama, medico_tratante_id on public.estancias
  for each row execute function app.censo_tratante_cama();

-- ── Anular el ingreso (primeros minutos) ───────────────────────────────────────
-- Quien lo ingresó (misma persona declarada o mismo dispositivo) o el jefe, dentro de
-- anular_ingreso_min (15 de fábrica). La estancia sale del censo como "registro inválido":
-- libera la cama, cancela sus pendientes abiertos, devuelve el turno del rol si nadie lo ha usado
-- después, y suelta la cirugía que había tomado (posquirúrgico de urgencia). Sin delete; auditado;
-- fuera de toda estadística. Repetir no hace nada.
create or replace function app.fn_anular_ingreso(p_estancia uuid, p_motivo text default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
  r public.rol_tratante;
  v_min integer;
  v_devuelto boolean := false;
  n integer;
begin
  select * into e from public.estancias where id = p_estancia and servicio_id = v_servicio;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  if e.invalidada_tipo = 'anulado' then
    return jsonb_build_object('estancia_id', e.id, 'anulada', true, 'repetida', true, 'rol_devuelto', false);
  end if;
  e := app.censo_tomar_estancia(p_estancia);
  if not app.es_jefe()
     and not ((e.ingresado_por is not null and e.ingresado_por = app.personal_actual())
              or (e.ingresado_sesion is not null and e.ingresado_sesion = auth.uid())) then
    raise exception 'Solo quien hizo el ingreso (o el jefe) puede anularlo' using errcode = '42501';
  end if;
  v_min := coalesce((app.config_censo(v_servicio) ->> 'anular_ingreso_min')::integer, 15);
  if now() > e.creado_en + make_interval(mins => v_min) then
    raise exception 'Ya pasaron % minutos del ingreso; el jefe puede retirarlo por error', v_min
      using errcode = 'P0001';
  end if;

  update public.pendientes
     set estado = 'cancelado', cerrado_en = now(), cerrado_por = app.personal_actual(),
         cierre_decision = 'no_aplica', cierre_nota = 'Ingreso anulado'
   where estancia_id = e.id and estado = 'abierto';
  get diagnostics n = row_count;

  if e.rol_consumido_orden is not null then
    select * into r from public.rol_tratante where servicio_id = v_servicio for update;
    if r.ultimo_personal_id = e.medico_tratante_id and r.ultimo_orden = e.rol_consumido_orden then
      update public.rol_tratante
         set ultimo_orden = e.rol_previo_orden, ultimo_personal_id = e.rol_previo_personal_id, actualizado_en = now()
       where servicio_id = v_servicio;
      v_devuelto := true;
    end if;
  end if;

  update public.cirugias set estancia_id = null where estancia_id = e.id and origen <> 'piso';

  update public.estancias
     set egreso_en = greatest(now(), ingreso_en), egreso_tipo = 'registro_invalido',
         invalidada_en = now(), invalidada_tipo = 'anulado',
         invalidada_motivo = left(nullif(trim(p_motivo), ''), 300), invalidada_por = app.personal_actual()
   where id = e.id;
  return jsonb_build_object('estancia_id', e.id, 'anulada', true, 'repetida', false, 'rol_devuelto', v_devuelto,
                            'pendientes_cancelados', n);
end $$;

-- ── Retirar del censo por error (solo el jefe, con motivo) ─────────────────────
-- En cualquier momento, sobre una estancia activa. Sale del censo SIN egreso clínico y no cuenta
-- en ninguna estadística; sus pendientes y su cirugía quedan como estaban (es reversible).
create or replace function app.fn_retirar_por_error(p_estancia uuid, p_motivo text)
returns public.estancias
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe retira a un paciente por error' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'Escribe por qué se registró por error' using errcode = '22023';
  end if;
  select * into e from public.estancias where id = p_estancia and servicio_id = v_servicio;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  if e.invalidada_tipo = 'error' then
    return e;
  end if;
  e := app.censo_tomar_estancia(p_estancia);
  update public.estancias
     set egreso_en = greatest(now(), ingreso_en), egreso_tipo = 'registro_invalido',
         invalidada_en = now(), invalidada_tipo = 'error',
         invalidada_motivo = left(trim(p_motivo), 300), invalidada_por = app.personal_actual()
   where id = e.id returning * into e;
  return e;
end $$;

-- Devolver al censo una estancia anulada o retirada por error (solo el jefe). Candados como al
-- deshacer un egreso: persona → estancia. Si su cama ya es de otro, vuelve "en espera" (0041).
create or replace function app.fn_restituir_estancia(p_estancia uuid, p_motivo text default null)
returns public.estancias
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  e public.estancias;
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe devuelve al censo un registro retirado' using errcode = '42501';
  end if;
  perform from public.pacientes p
   where p.id = (select x.paciente_id from public.estancias x where x.id = p_estancia and x.servicio_id = v_servicio)
     for update;
  select * into e from public.estancias where id = p_estancia and servicio_id = v_servicio for update;
  if e.id is null then
    raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
  end if;
  if e.invalidada_en is null then
    if e.egreso_en is null then
      return e;
    end if;
    raise exception 'Ese internamiento no fue retirado por error (para un egreso, deshacer egreso)' using errcode = 'P0001';
  end if;
  if exists (select from public.estancias x where x.paciente_id = e.paciente_id and x.egreso_en is null) then
    raise exception 'El paciente ya tiene otra estancia activa' using errcode = 'P0001';
  end if;
  update public.estancias
     set egreso_en = null, egreso_tipo = null, invalidada_en = null, invalidada_tipo = null,
         invalidada_motivo = null, invalidada_por = null
   where id = e.id returning * into e;
  return e;
end $$;

-- Deshacer egreso (0014) no aplica a un registro inválido: para eso está restituir.
create or replace function app.fn_deshacer_egreso(p_estancia uuid, p_motivo text default null)
returns public.estancias
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_e public.estancias;
  v_despues boolean;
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
  v_despues := app.fecha_bitacora(now()) <> app.fecha_bitacora(v_e.egreso_en);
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
   where id = p_estancia returning * into v_e;
  return v_e;
end $$;

-- ── Pendientes: del jefe y novedad ─────────────────────────────────────────────
-- Igual que 0047 más: el del jefe queda marcado (tarea para el equipo) y todo pendiente manual
-- nace "nuevo" (no visto) hasta que alguien distinto de quien lo creó abre la ficha.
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
  if p_tipo in ('otro', 'lab_especial') and v_desc is null then
    raise exception 'Escribe el pendiente' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_datos, '{}'::jsonb)) <> 'object' then
    raise exception 'Datos del pendiente inválidos' using errcode = '22023';
  end if;
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, datos, creado_por,
                                 del_jefe)
  values (e.unidad_id, e.servicio_id, e.id, p_tipo, v_desc, 'manual', coalesce(p_datos, '{}'::jsonb),
          app.personal_actual(), app.es_jefe())
  on conflict do nothing
  returning * into p;
  if p.id is null then
    select * into p from public.pendientes x
     where x.estancia_id = e.id and x.tipo = p_tipo and x.estado = 'abierto'
       and (p_tipo not in ('otro', 'lab_especial') or lower(trim(x.descripcion)) = lower(v_desc));
  end if;
  perform app.recalcular_estado(e.id);
  return p;
end $$;

-- Abrir la ficha: los pendientes manuales nuevos que creó otra persona quedan vistos.
create or replace function app.fn_marcar_pendientes_vistos(p_estancia uuid) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_yo uuid := app.personal_actual();
  n integer;
begin
  update public.pendientes p
     set visto_en = now(), visto_por = v_yo
   where p.estancia_id = p_estancia and p.servicio_id = v_servicio and p.estado = 'abierto'
     and p.origen = 'manual' and p.visto_en is null and p.creado_por is distinct from v_yo;
  get diagnostics n = row_count;
  return n;
end $$;

-- ── Catálogo de camas (solo el jefe) ───────────────────────────────────────────
-- Alta idempotente: si ya existe (sin importar mayúsculas) y estaba inactiva, se reactiva.
create or replace function app.fn_alta_cama(p_identificador text, p_orden integer default null)
returns public.camas
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_id text := nullif(trim(p_identificador), '');
  c public.camas;
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe administra las camas' using errcode = '42501';
  end if;
  if v_id is null or length(v_id) > 20 then
    raise exception 'Escribe el número de la cama (hasta 20 caracteres)' using errcode = '22023';
  end if;
  insert into public.camas (unidad_id, servicio_id, identificador, orden)
  select s.unidad_id, s.id, v_id, p_orden from public.servicios s where s.id = v_servicio
  on conflict (servicio_id, (upper(identificador))) do nothing
  returning * into c;
  if c.id is null then
    select * into c from public.camas x where x.servicio_id = v_servicio and upper(x.identificador) = upper(v_id);
    if not c.activa then
      update public.camas set activa = true where id = c.id returning * into c;
    end if;
  end if;
  return c;
end $$;

-- Varias de una vez (la lista que teclea el jefe). Devuelve cuántas quedaron activas.
create or replace function app.fn_alta_camas(p_identificadores text[]) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  i text;
  n integer := 0;
begin
  foreach i in array coalesce(p_identificadores, '{}') loop
    if nullif(trim(i), '') is not null then
      perform app.fn_alta_cama(i);
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- Cambiar el identificador o el orden. No si la ocupa un paciente: su cama quedaría con el nombre viejo.
create or replace function app.fn_editar_cama(p_cama uuid, p_identificador text, p_orden integer default null)
returns public.camas
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_id text := nullif(trim(p_identificador), '');
  c public.camas;
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe administra las camas' using errcode = '42501';
  end if;
  select * into c from public.camas where id = p_cama and servicio_id = v_servicio for update;
  if c.id is null then
    raise exception 'Cama no encontrada' using errcode = 'P0002';
  end if;
  if v_id is null or length(v_id) > 20 then
    raise exception 'Escribe el número de la cama (hasta 20 caracteres)' using errcode = '22023';
  end if;
  if upper(v_id) <> upper(c.identificador) and exists (
       select from public.estancias e where e.servicio_id = v_servicio and e.egreso_en is null
          and upper(trim(e.cama)) = upper(c.identificador)) then
    raise exception 'La cama está ocupada; cambia primero de cama al paciente' using errcode = 'P0001';
  end if;
  if (v_id, p_orden) is distinct from (c.identificador, c.orden) then
    update public.camas set identificador = v_id, orden = p_orden where id = c.id returning * into c;
  end if;
  return c;
end $$;

-- Activar o desactivar (sin delete). Desactivar una cama ocupada se permite: el paciente la
-- conserva escrita y deja de contarse como censable.
create or replace function app.fn_activar_cama(p_cama uuid, p_activa boolean)
returns public.camas
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  c public.camas;
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe administra las camas' using errcode = '42501';
  end if;
  select * into c from public.camas where id = p_cama and servicio_id = v_servicio for update;
  if c.id is null then
    raise exception 'Cama no encontrada' using errcode = 'P0002';
  end if;
  if c.activa is distinct from coalesce(p_activa, true) then
    update public.camas set activa = coalesce(p_activa, true) where id = c.id returning * into c;
  end if;
  return c;
end $$;

-- Camas libres para ofrecer al ingresar o al cambiar de cama. Con catálogo: las activas que hoy no
-- ocupa nadie, en su orden. Sin catálogo: las que el servicio usó en 120 días y hoy están libres
-- (como 0071). SECURITY INVOKER (lee con la RLS de quien llama).
create or replace function app.camas_libres(servicio uuid) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select case
    when exists (select from public.camas c where c.servicio_id = camas_libres.servicio and c.activa) then
      coalesce((select jsonb_agg(c.identificador order by c.orden nulls last, length(c.identificador), c.identificador)
                  from public.camas c
                 where c.servicio_id = camas_libres.servicio and c.activa
                   and not exists (select from public.estancias e
                                    where e.servicio_id = camas_libres.servicio and e.egreso_en is null
                                      and e.via_ingreso <> 'otro_servicio'
                                      and upper(trim(e.cama)) = upper(c.identificador))), '[]'::jsonb)
    else
      coalesce((select jsonb_agg(c order by length(c), c)
                  from (select distinct e.cama as c from public.estancias e
                         where e.servicio_id = camas_libres.servicio and e.cama is not null
                           and e.via_ingreso <> 'otro_servicio' and e.invalidada_en is null
                           and e.ingreso_en > now() - interval '120 days'
                        except
                        select e.cama from public.estancias e
                         where e.servicio_id = camas_libres.servicio and e.egreso_en is null and e.cama is not null) x),
               '[]'::jsonb)
  end
$$;

-- ¿La cama es censable? (está activa en el catálogo). Nulo si el servicio no tiene catálogo.
create or replace function app.cama_censable(servicio uuid, cama text) returns boolean
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select case when not exists (select from public.camas c where c.servicio_id = cama_censable.servicio and c.activa)
              then null
              when cama_censable.cama is null then null
              else exists (select from public.camas c where c.servicio_id = cama_censable.servicio and c.activa
                              and upper(c.identificador) = upper(trim(cama_censable.cama))) end
$$;

-- ── Impedimentos: obsoletos (ronda 2) ──────────────────────────────────────────
-- "TCE sin resolver" y "derrame pleural" eran ejemplos de motivo de GRAVEDAD, no casillas: se
-- marca grave con su motivo (app.motivos_grave son las sugerencias de un toque) y un grave ya es
-- rojo. La columna estancias.impedimentos queda en la base (staging ya la tiene con datos) pero
-- nadie la escribe ni la lee; completar el ingreso ignora el parámetro y la función de marcar
-- avisa que ya no se usa.
create or replace function app.fn_completar_ingreso(
  p_estancia uuid,
  p_hb numeric default null,
  p_tp_seg numeric default null,
  p_plaquetas integer default null,
  p_glucosa numeric default null,
  p_tsh numeric default null,
  p_labs_tomados_en timestamptz default null,
  p_protocolo text[] default '{}',
  p_impedimentos text[] default null,
  p_pedir_hb_posquirurgica boolean default false,
  p_labs_especiales text[] default '{}'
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
      p_contexto => case when e.via_ingreso = 'posquirurgico' then 'posquirurgico' else 'prequirurgico' end
                      ::public.contexto_laboratorio,
      p_clave_idempotencia => md5('censo:ingreso:labs:' || e.id::text)::uuid);
  end if;
  v_tipos := array(select case t when 'labs' then 'labs_prequirurgicos' else t end::public.tipo_pendiente
                     from unnest(coalesce(p_protocolo, '{}')) t);
  if cardinality(v_tipos) > 0 then
    perform app.censo_cerrar_pendientes(e.id, v_tipos, 'resuelto', 'Ya lo tenía al ingresar');
  end if;
  -- p_impedimentos ya no se usa (ronda 2): se acepta y se ignora para no romper llamadas viejas.
  if coalesce(p_pedir_hb_posquirurgica, false) then
    perform app.fn_crear_pendiente(e.id, 'hb_posquirurgica');
  end if;
  perform app.fn_crear_pendiente(e.id, 'lab_especial', l)
     from unnest(coalesce(p_labs_especiales, '{}')) l where length(trim(l)) > 0;
  perform app.recalcular_estado(e.id);
  select * into e from public.estancias where id = e.id;
  return jsonb_build_object('estancia_id', e.id, 'estado', e.estado, 'version', e.version,
                            'semaforo', app.semaforo_prequirurgico(e));
end $$;

create or replace function app.fn_marcar_impedimentos(p_estancia uuid, p_impedimentos text[])
returns public.estancias
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app.exigir_captura();
  raise exception 'Ya no se usa: marca al paciente como grave con su motivo (p. ej. traumatismo craneoencefálico)'
    using errcode = '22023';
end $$;

-- ── Jefatura: modo de asignación del tratante y carga de cada médico ───────────
-- Cambia banderas.censo.tratante_modo (la configuración del servicio guarda su versión y queda en
-- la auditoría). La reasignación a mano sigue siendo app.fn_reasignar_medico_tratante (0016): NO
-- mueve el rol (decisión documentada) y quita la marca de temporal (censo_tratante_cama).
create or replace function app.fn_configurar_tratante_modo(p_modo text) returns text
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe cambia cómo se asigna el médico tratante' using errcode = '42501';
  end if;
  if p_modo is null or p_modo not in ('quien_ingresa', 'rol_al_ingresar', 'rol_al_asignar_cama') then
    raise exception 'Modo: quien_ingresa, rol_al_ingresar o rol_al_asignar_cama' using errcode = '22023';
  end if;
  update public.configuracion_servicio
     set banderas = jsonb_set(case when jsonb_typeof(banderas -> 'censo') = 'object' then banderas
                                   else banderas || '{"censo": {}}'::jsonb end,
                              '{censo,tratante_modo}', to_jsonb(p_modo))
   where servicio_id = v_servicio and app.tratante_modo(v_servicio) is distinct from p_modo;
  return app.tratante_modo(v_servicio);
end $$;

-- Carga actual por médico de base del servicio (para decidir reasignaciones): pacientes activos
-- a su cargo, cuántos graves, en evolución, temporales, y su lugar en el rol y si está ausente hoy.
-- Solo el jefe.
create or replace function app.carga_por_medico() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
begin
  if not app.es_jefe() then
    raise exception 'Solo el jefe del servicio' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'modo', app.tratante_modo(v_servicio),
    'sin_tratante', (select count(*) from public.estancias e
                      where e.servicio_id = v_servicio and e.egreso_en is null and e.medico_tratante_id is null),
    'medicos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id, 'nombre', p.nombre_completo, 'orden_rol', p.orden_rol,
               'ausente', app.personal_ausente(p.id, app.fecha_merida(now())),
               'pacientes', coalesce(c.n, 0), 'graves', coalesce(c.graves, 0),
               'en_evolucion', coalesce(c.evolucion, 0), 'temporales', coalesce(c.temporales, 0))
             order by p.orden_rol nulls last, p.nombre_completo)
        from public.personal p
        left join lateral (
          select count(*) as n, count(*) filter (where e.grave) as graves,
                 count(*) filter (where e.estado = 'en_evolucion') as evolucion,
                 count(*) filter (where e.tratante_temporal) as temporales
            from public.estancias e
           where e.servicio_id = v_servicio and e.egreso_en is null and e.medico_tratante_id = p.id) c on true
       where p.servicio_id = v_servicio and p.tipo = 'medico_base' and p.activo), '[]'::jsonb),
    -- Tratantes temporales que no son médicos de base (residentes que ingresaron sin cama).
    'temporales_sin_base', (select count(*) from public.estancias e
                             join public.personal p on p.id = e.medico_tratante_id
                            where e.servicio_id = v_servicio and e.egreso_en is null and e.tratante_temporal
                              and p.tipo <> 'medico_base'));
end $$;

-- ── Ejecución ──────────────────────────────────────────────────────────────────
grant execute on function app.fn_configurar_tratante_modo(text) to authenticated;
grant execute on function app.carga_por_medico() to authenticated;
grant execute on function app.fn_anular_ingreso(uuid, text) to authenticated;
grant execute on function app.fn_retirar_por_error(uuid, text) to authenticated;
grant execute on function app.fn_restituir_estancia(uuid, text) to authenticated;
grant execute on function app.fn_marcar_pendientes_vistos(uuid) to authenticated;
grant execute on function app.fn_alta_cama(text, integer) to authenticated;
grant execute on function app.fn_alta_camas(text[]) to authenticated;
grant execute on function app.fn_editar_cama(uuid, text, integer) to authenticated;
grant execute on function app.fn_activar_cama(uuid, boolean) to authenticated;
grant execute on function app.camas_libres(uuid) to authenticated, service_role;
grant execute on function app.cama_censable(uuid, text) to authenticated, service_role;
-- app.fn_ingresar_paciente, app.fn_crear_pendiente y app.fn_deshacer_egreso conservan sus
-- grants (create or replace, misma firma). app.censo_tratante_cama: disparador.
