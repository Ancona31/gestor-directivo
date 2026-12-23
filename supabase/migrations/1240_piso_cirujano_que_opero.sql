-- 1240 · Piso: el cirujano es QUIEN OPERÓ, no quien llenó el cierre.
--
-- «Quién operó y quién llenó el cierre son dos datos distintos» (docs/especificacion/quirurgico.md
-- §8, 1 bis). Piso tomaba como cirujano a cirugias.cerrada_por (quien capturó); ahora toma
-- cirugias.cirujano_id (quien operó). Si cierra un residente, nada queda a su nombre como cirujano.
-- Sin cirujano_id, el cirujano queda vacío y el tratante se elige a mano: nunca se cae en
-- cerrada_por.
--
-- Se recrean desde su última definición vigente (1140) cambiando solo eso (misma firma, security,
-- search_path y permisos):
--   app.fn_ingresar_paciente  tratante (y suplente) del ingreso posquirúrgico
--   app.censo_del_dia         cirujano de «Cirugías realizadas» (también el censo impreso)
--   app.entrega_de_guardia    cirujano de la cirugía de la guardia (cirugia_guardia)
--   app.datos_para_ingreso    cirujano de las cirugías que ofrece el ingreso posquirúrgico
-- Los historiales que dicen «por» (app.entradas_de_estancia) sí son de quien cerró: no cambian.

-- ── app.fn_ingresar_paciente ──
CREATE OR REPLACE FUNCTION app.fn_ingresar_paciente(p_clave_idempotencia uuid, p_nombre_completo text, p_via_ingreso via_ingreso, p_nss text DEFAULT NULL::text, p_agregado text DEFAULT NULL::text, p_diagnostico_cie10 text DEFAULT NULL::text, p_diagnostico_texto text DEFAULT NULL::text, p_cama text DEFAULT NULL::text, p_via_ingreso_detalle text DEFAULT NULL::text, p_curp text DEFAULT NULL::text, p_sexo sexo_paciente DEFAULT NULL::sexo_paciente, p_fecha_nacimiento date DEFAULT NULL::date, p_edad_al_ingreso integer DEFAULT NULL::integer, p_ingreso_en timestamp with time zone DEFAULT NULL::timestamp with time zone, p_comorbilidades text[] DEFAULT '{}'::text[], p_comorbilidad_otra text DEFAULT NULL::text, p_alergias text[] DEFAULT '{}'::text[], p_sin_alergias_conocidas boolean DEFAULT false, p_anticoagulante boolean DEFAULT false, p_anticoagulante_detalle text DEFAULT NULL::text, p_tipo_sangre text DEFAULT NULL::text, p_telefono text DEFAULT NULL::text, p_estudios_imagen text[] DEFAULT '{}'::text[], p_grave boolean DEFAULT false, p_grave_motivo text DEFAULT NULL::text, p_envio_tercer_nivel boolean DEFAULT false, p_envio_tercer_nivel_en timestamp with time zone DEFAULT NULL::timestamp with time zone, p_envio_tercer_nivel_folio text DEFAULT NULL::text, p_medico_tratante_id uuid DEFAULT NULL::uuid, p_sin_afiliacion boolean DEFAULT false, p_lado lado_diagnostico DEFAULT NULL::lado_diagnostico, p_requiere_protocolo boolean DEFAULT NULL::boolean, p_cirugia_id uuid DEFAULT NULL::uuid, p_cirujano_id uuid DEFAULT NULL::uuid, p_tratante_suplido boolean DEFAULT false, p_manejo_inicial text DEFAULT NULL::text, p_tratamiento_requerido text DEFAULT NULL::text, p_sin_contestar text[] DEFAULT '{}'::text[], p_corregir_nombre boolean DEFAULT false, p_cama_propia boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  v_zona text := app.zona_horaria_servicio(v_servicio);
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
  if length(regexp_replace(trim(coalesce(p_diagnostico_texto, '')), '\s+', ' ', 'g')) < 3 then
    raise exception 'Falta el complemento diagnóstico' using errcode = '22023';
  end if;
  if length(regexp_replace(trim(coalesce(p_diagnostico_texto, '')), '\s+', ' ', 'g')) > 300 then
    raise exception 'El complemento diagnóstico es muy largo (máximo 300 caracteres)' using errcode = '22023';
  end if;
  -- 1137: el código CIE-10 es obligatorio en todas las vías (también de otro servicio y el ligado a
  -- una cirugía de Quirófano), y el complemento no puede ser solo su nombre oficial.
  if v_cie10 is null then
    raise exception 'Falta el código CIE-10 del diagnóstico: búscalo y elígelo' using errcode = '22023';
  end if;
  if not exists (select from public.cat_diagnosticos d where d.cie10 = v_cie10) then
    raise exception 'El código CIE-10 no está en el catálogo' using errcode = '22023';
  end if;
  perform app.exigir_complemento(p_diagnostico_texto, 'cie10', v_cie10, 'complemento');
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
  if app.agregado_anio(v_agregado) > extract(year from app.fecha_local(now(), v_zona)) then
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
    extract(year from age(app.fecha_local(v_ingreso, v_zona), v_nacimiento))::integer,
    extract(year from app.fecha_local(v_ingreso, v_zona))::integer - app.agregado_anio(v_agregado));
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
      -- El nombre guardado solo cambia si quien ingresa lo corrigió a propósito («Corregir el
      -- nombre» del embudo): un nombre mal tecleado no pisa al guardado.
      if coalesce(p_corregir_nombre, false) then
        if v_dueno <> v_servicio and not exists (
             select from public.estancias e where e.paciente_id = v_paciente and e.servicio_id = v_servicio) then
          raise exception 'Este paciente no es del servicio: su nombre no se corrige aquí' using errcode = '42501';
        end if;
        update public.pacientes p set nombre_completo = regexp_replace(trim(p_nombre_completo), '\s+', ' ', 'g')
         where p.id = v_paciente
           and p.nombre_completo is distinct from regexp_replace(trim(p_nombre_completo), '\s+', ' ', 'g');
      end if;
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

  select e.id, e.egreso_en into v_previa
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
    v_dias := app.fecha_local(v_ingreso, v_zona) - app.fecha_local(v_previa.egreso_en, v_zona);
  end if;

  -- Médico tratante (censo §5 y decisiones del 29-nov).
  if p_via_ingreso = 'posquirurgico' then
    -- El cirujano: quien operó (1240; nunca quien cerró la cirugía), o el indicado (cirugía de urgencia sin registro).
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
    v_cirujano := coalesce(v_cx.cirujano_id, p_cirujano_id);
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
    v_medico := app.asignar_medico_rol(v_servicio, app.fecha_local(v_ingreso, v_zona));
    if v_medico is not null then
      select app.orden_rol(p.id) into v_rol_orden from public.personal p where p.id = v_medico;
    end if;
  end if;

  -- De otro servicio con cama nueva de Ortopedia (0558): la cama es propia (censo_cama).
  if coalesce(p_cama_propia, false) then
    if p_via_ingreso <> 'otro_servicio' then
      raise exception 'La cama propia solo aplica al ingreso de otro servicio' using errcode = '22023';
    end if;
    if nullif(trim(p_cama), '') is null then
      raise exception 'Elige su cama de Ortopedia o deja la suya' using errcode = '22023';
    end if;
  end if;
  perform set_config('app.ingreso_cama_propia', case when coalesce(p_cama_propia, false) then 'on' else '' end, true);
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
     nullif(trim(p_via_ingreso_detalle), ''), v_ingreso, v_edad, v_cie10, nullif(regexp_replace(trim(p_diagnostico_texto), '\s+', ' ', 'g'), ''),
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
  perform set_config('app.ingreso_cama_propia', '', true);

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
end $function$;

-- ── app.censo_del_dia ──
CREATE OR REPLACE FUNCTION app.censo_del_dia()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
with s as (
  select app.servicio_id() as id
), p as (
  select app.guardia_desde() as desde, app.guardia_desde() + interval '24 hours' as hasta
), cfg as materialized (
  select app.config_censo((select id from s)) as conf
)
select jsonb_build_object(
  'fecha_bitacora', (select app.fecha_local(desde, app.zona_horaria_sesion()) from p),
  'desde', (select desde from p),
  'hasta', (select hasta from p),
  'generado_en', now(),
  'zona_horaria', app.zona_horaria_sesion(),
  'servicio', (select jsonb_build_object('id', sv.id, 'nombre', sv.nombre)
                 from public.servicios sv where sv.id = (select id from s)),
  'config', (select conf from cfg), 'config_labs', app.config_labs((select id from s)),
  'ocupacion', (select to_jsonb(o) from app.ocupacion_servicio((select id from s)) o),
  'camas_libres', app.camas_libres((select id from s)),
  'contadores_base', jsonb_build_object(
    'ingresos', (select count(*) from public.estancias e
                  where e.servicio_id = (select id from s) and e.invalidada_en is null
                    and e.ingreso_en >= (select desde from p) - interval '24 hours' and e.ingreso_en < (select desde from p)),
    'egresos', (select count(*) from public.estancias e
                 where e.servicio_id = (select id from s) and e.invalidada_en is null
                   and e.egreso_en >= (select desde from p) and e.egreso_en < (select hasta from p)),
    'cirugias_realizadas', (select count(*) from public.cirugias c
                             where c.servicio_id = (select id from s) and c.estado = 'realizada'
                               and coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en)
                                   >= (select desde from p) - interval '24 hours'
                               and coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en)
                                   < (select desde from p))),
  'pacientes', coalesce((select jsonb_agg(f.fila order by e.cama nulls last, e.ingreso_en)
                           from public.estancias e
                           join app.censo_filas() f on f.estancia_id = e.id
                          where e.servicio_id = (select id from s) and e.egreso_en is null), '[]'::jsonb),
  'egresos_del_dia', coalesce((
    select jsonb_agg(jsonb_build_object('estancia_id', e.id, 'nombre', pa.nombre_completo, 'cama', e.cama,
                                        'nss', pa.nss, 'egreso_en', e.egreso_en, 'egreso_tipo', e.egreso_tipo,
                                        'egreso_medio', e.egreso_medio,
                                        'registrado_despues', e.egreso_registrado_despues)
                     order by e.egreso_en)
      from public.estancias e join public.pacientes pa on pa.id = e.paciente_id
     where e.servicio_id = (select id from s) and e.invalidada_en is null
       and e.egreso_en >= (select desde from p) and e.egreso_en < (select hasta from p)), '[]'::jsonb),
  'cirugias_dia_previo', coalesce((
    select jsonb_agg(jsonb_build_object(
             'cirugia_id', c.id, 'estancia_id', c.estancia_id, 'paciente', pa.nombre_completo,
             'cama', e.cama, 'estancia_activa', e.id is not null and e.egreso_en is null,
             'estado_paciente', e.estado,
             'planeada', app.procedimiento_de_cirugia(c.procedimiento_planeado_texto, c.procedimiento_planeado_id, c.procedimiento_planeado_cie9), 'planeada_cie9', app.cie9_de_cirugia(c.procedimiento_planeado_cie9, c.procedimiento_planeado_id),
             'fue_la_planeada', c.fue_la_planeada,
             'realizada', app.procedimiento_de_cirugia(c.procedimiento_realizado_texto, c.procedimiento_realizado_id, c.procedimiento_realizado_cie9), 'realizada_cie9', app.cie9_de_cirugia(c.procedimiento_realizado_cie9, c.procedimiento_realizado_id),
             'mayor', (select h from app.cirugia_hb_control_de(c, (select conf from cfg) -> 'hb_control_cie10') h),
             'sangrado_ml', c.sangrado_ml, 'sangrado', c.sangrado, 'paciente_estable', c.paciente_estable,
             'entrada_quirofano', c.entrada_quirofano, 'salida_quirofano', c.salida_quirofano,
             'cirujano', (select m.nombre_completo from public.personal m where m.id = c.cirujano_id),
             'salida', (select jsonb_build_object('salida', so.salida, 'motivo', so.motivo, 'creado_en', so.creado_en)
                          from public.salidas_operado so where so.cirugia_id = c.id
                         order by so.secuencia desc limit 1))
           order by coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en))
      from public.cirugias c
      join public.pacientes pa on pa.id = c.paciente_id
      left join public.estancias e on e.id = c.estancia_id
     where c.servicio_id = (select id from s) and c.estado = 'realizada'
       and coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en) >= (select desde from p) - interval '24 hours'
       and coalesce(c.entrada_quirofano, c.salida_quirofano, c.cerrada_en) < (select desde from p)), '[]'::jsonb)
)
$function$;

-- ── app.entrega_de_guardia ──
CREATE OR REPLACE FUNCTION app.entrega_de_guardia()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
with s as (
  select app.servicio_id() as id
), g as (
  select p.desde, p.hasta, p.corte from app.periodo_de_la_entrega() p
), vig as (
  select app.vigilar_del_relevo() as m
), act as (
  select e.* from public.estancias e where e.servicio_id = (select id from s) and e.egreso_en is null
), rel as materialized (
  -- Los de la guardia aunque ya hayan egresado (0969): egresó durante o después de la guardia.
  select e.* from public.estancias e
   where e.servicio_id = (select id from s) and e.invalidada_en is null
     and e.egreso_tipo is distinct from 'registro_invalido'
     and (e.egreso_en is null or e.egreso_en >= (select desde from g))
), graves as materialized (
  -- Todos los graves del servicio, caigan o no en otra sección (entrevista del 2 dic, punto 10).
  select e.* from act e where e.grave
), ingresos as materialized (
  select e.* from rel e
   where e.ingreso_en >= (select desde from g) and e.ingreso_en < (select hasta from g)
), posoperados as materialized (
  -- Uno por paciente: la cirugía realizada en la guardia, la urgencia de Quirófano (0950) que entró
  -- en ella aunque no se haya cerrado, o el ingreso posquirúrgico de la guardia (0969).
  select distinct on (x.id) x.id, x.entrada_quirofano, x.extra
    from (
      select e.id, coalesce(c.entrada_quirofano, c.salida_quirofano, u.entrada_en) as entrada_quirofano,
             jsonb_build_object('cirugia_guardia', jsonb_build_object(
               'cirugia_id', c.id,
               'procedimiento', coalesce(app.procedimiento_de_cirugia(c.procedimiento_realizado_texto, c.procedimiento_realizado_id, c.procedimiento_realizado_cie9),
                                         app.procedimiento_de_cirugia(c.procedimiento_planeado_texto, c.procedimiento_planeado_id, c.procedimiento_planeado_cie9)),
                                         'procedimiento_cie9', app.cie9_de_cirugia_mostrada(c.procedimiento_realizado_texto, c.procedimiento_realizado_id, c.procedimiento_realizado_cie9,
                                           c.procedimiento_planeado_cie9, c.procedimiento_planeado_id),
               'fue_la_planeada', c.fue_la_planeada, 'sangrado_ml', c.sangrado_ml,
               'paciente_estable', c.paciente_estable,
               'cirujano', (select m.nombre_completo from public.personal m where m.id = c.cirujano_id))) as extra,
             0 as prioridad
        from public.cirugias c
        join rel e on e.id = c.estancia_id and e.servicio_id = c.servicio_id
        left join public.cirugia_urgencias u on u.cirugia_id = c.id and u.servicio_id = c.servicio_id
              and u.entrada_en >= (select desde from g) and u.entrada_en < (select hasta from g)
       where (c.estado = 'realizada'
              and coalesce(c.entrada_quirofano, c.salida_quirofano) >= (select desde from g)
              and coalesce(c.entrada_quirofano, c.salida_quirofano) < (select hasta from g))
          or (c.estado in ('programada', 'realizada') and u.id is not null)
      union all
      select e.id, e.ingreso_en, '{}'::jsonb, 1
        from rel e
       where e.via_ingreso = 'posquirurgico'
         and e.ingreso_en >= (select desde from g) and e.ingreso_en < (select hasta from g)
    ) x
   order by x.id, x.prioridad, x.entrada_quirofano desc nulls last
), altas as materialized (
  select e.* from act e
   where app.estado_vigente(e.estado, e.estado_desde, e.prealta_hasta, (select app.horas_demora_alta(app.config_censo(s.id)) from s), now()) = 'listo_para_alta'
), prealtas as materialized (
  select e.* from act e where e.estado = 'prealta' and e.prealta_hasta > now()
  union all
  -- Estuvo en prealta durante la guardia y ya egresó (0969): sale aunque se haya ido de día.
  select e.* from rel e
   where e.egreso_en is not null
     and exists (select from public.estancia_estados h
                  where h.estancia_id = e.id and h.servicio_id = e.servicio_id and h.estado = 'prealta'
                    and h.desde < least(e.egreso_en, (select hasta from g))
                    and coalesce(h.hasta, 'infinity') > (select desde from g))
), detenidos as materialized (
  select e.* from act e where app.estado_vigente(e.estado, e.estado_desde, e.prealta_hasta, (select app.horas_demora_alta(app.config_censo(s.id)) from s), now()) = 'alta_demorada' or e.envio_tercer_nivel
), fuera as materialized (
  select e.id, e.cama, e.ingreso_en, fa.salio_en, fg.lista
    from act e
    left join lateral (
      select x.salio_en from public.salidas_de_unidad x
       where x.estancia_id = e.id and x.cierre is null) fa on true
    cross join lateral (
      select coalesce(jsonb_agg(app.salida_unidad_json(x) order by x.salio_en), '[]'::jsonb) as lista,
             count(*) as n
        from public.salidas_de_unidad x
       where x.estancia_id = e.id and x.cierre = 'regreso'
         and x.cerrada_en >= (select desde from g) and x.cerrada_en < (select hasta from g)) fg
   where fa.salio_en is not null or fg.n > 0
), laboratorios as materialized (
  select e.id, e.cama, e.ingreso_en, lg.lista
    from act e
    cross join lateral (
      select jsonb_agg(app.lab_personalizado_json(l) order by l.tomado_en, l.secuencia) as lista
        from public.laboratorios_personalizados l
       where l.estancia_id = e.id and l.anulado_en is null
         and greatest(l.tomado_en, l.creado_en) >= (select desde from g)
         and greatest(l.tomado_en, l.creado_en) < (select hasta from g)) lg
   where lg.lista is not null
), programados as materialized (
  -- Todos los que se operan el día que empieza (la fecha del corte); las recomendaciones llegan
  -- ya escritas, como «qué vigilar» (0452, 0466).
  select e.* from act e
   where exists (select from public.cirugias c
                   join public.cirugia_preparacion cp on cp.cirugia_id = c.id
                  where c.estancia_id = e.id and c.servicio_id = e.servicio_id and c.estado = 'programada'
                    and cp.fecha_cirugia = (select corte from g))
), filas as materialized (
  select f.estancia_id,
         f.fila || jsonb_build_object('vigilar', (select m from vig) -> f.estancia_id::text,
                                      'egreso', case when e.egreso_en is not null then
                                        jsonb_build_object('egreso_en', e.egreso_en, 'egreso_tipo', e.egreso_tipo) end) as fila
    from app.censo_filas(array(select id from graves union select id from ingresos
                               union select id from posoperados
                               union select id from altas union select id from prealtas
                               union select id from detenidos union select id from fuera
                               union select id from laboratorios union select id from programados)) f
    join public.estancias e on e.id = f.estancia_id
)
select jsonb_build_object(
  'guardia', (select jsonb_build_object('fecha', app.fecha_local(desde, app.zona_horaria_sesion()),
                                        'desde', desde, 'hasta', hasta, 'corte', corte) from g),
  'generado_en', now(),
  'secciones', jsonb_build_array(
    jsonb_build_object('clave', 'graves', 'titulo', 'Graves', 'pacientes', coalesce((
      select jsonb_agg(
               (select f.fila from filas f where f.estancia_id = e.id)
               || coalesce((select p.extra from posoperados p where p.id = e.id
                             order by p.entrada_quirofano desc nulls last limit 1), '{}'::jsonb)
               || coalesce((select jsonb_build_object('salidas_guardia', x.lista) from fuera x where x.id = e.id), '{}'::jsonb)
               || coalesce((select jsonb_build_object('laboratorios_guardia', x.lista) from laboratorios x where x.id = e.id), '{}'::jsonb)
               || jsonb_build_object('tambien', to_jsonb(array_remove(array[
                    case when exists (select from ingresos x where x.id = e.id) then 'ingresos' end,
                    case when exists (select from posoperados x where x.id = e.id) then 'posoperados' end,
                    case when exists (select from altas x where x.id = e.id) then 'altas' end,
                    case when exists (select from prealtas x where x.id = e.id) then 'prealtas' end,
                    case when exists (select from detenidos x where x.id = e.id) then 'detenidos' end,
                    case when exists (select from fuera x where x.id = e.id) then 'fuera' end,
                    case when exists (select from laboratorios x where x.id = e.id) then 'laboratorios' end,
                    case when exists (select from programados x where x.id = e.id) then 'programados' end
                  ], null)))
               order by e.cama nulls last, e.ingreso_en)
        from graves e), '[]'::jsonb)),
    jsonb_build_object('clave', 'ingresos', 'titulo', 'Ingresos de la guardia', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) order by e.ingreso_en)
        from ingresos e where not exists (select from graves x where x.id = e.id)), '[]'::jsonb)),
    jsonb_build_object('clave', 'posoperados', 'titulo', 'Posoperados', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) || e.extra order by e.entrada_quirofano)
        from posoperados e where not exists (select from graves x where x.id = e.id)), '[]'::jsonb)),
    jsonb_build_object('clave', 'programados', 'titulo', 'Se operan hoy', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id)
                       || jsonb_build_object('otras_recomendaciones', coalesce((
                            select jsonb_agg(jsonb_build_object('quien', u.quien, 'texto', u.motivo)
                                             order by u.orden)
                              from public.valoracion_vueltas u
                             where u.estancia_id = e.id and u.servicio_id = e.servicio_id
                               and u.anulada_en is null
                               and (u.respuesta = 'sin_pendientes'
                                    or (u.respuesta = 'pidio_y_no_vuelve' and u.motivo is not null))), '[]'::jsonb))
                       order by e.cama nulls last, e.ingreso_en)
        from programados e), '[]'::jsonb)),
    jsonb_build_object('clave', 'altas', 'titulo', 'Amanecieron en alta', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) order by e.estado_desde)
        from altas e where not e.grave), '[]'::jsonb)),
    jsonb_build_object('clave', 'prealtas', 'titulo', 'Prealtas', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) order by e.prealta_hasta)
        from prealtas e where not exists (select from graves x where x.id = e.id)), '[]'::jsonb)),
    jsonb_build_object('clave', 'detenidos', 'titulo', 'Egresos detenidos y traslados', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) order by e.estado_desde)
        from detenidos e where not e.grave), '[]'::jsonb)),
    jsonb_build_object('clave', 'fuera', 'titulo', 'Fuera de la unidad',
                       'umbral_horas', (app.config_censo((select id from s)) ->> 'fuera_alerta_horas')::numeric,
                       'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) || jsonb_build_object('salidas_guardia', e.lista)
                       order by e.salio_en nulls last, e.cama nulls last, e.ingreso_en)
        from fuera e where not exists (select from graves x where x.id = e.id)), '[]'::jsonb)),
    jsonb_build_object('clave', 'laboratorios', 'titulo', 'Laboratorios de la guardia', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) || jsonb_build_object('laboratorios_guardia', e.lista)
                       order by e.cama nulls last, e.ingreso_en)
        from laboratorios e where not exists (select from graves x where x.id = e.id)), '[]'::jsonb)))
)
$function$;

-- ── app.datos_para_ingreso ──
CREATE OR REPLACE FUNCTION app.datos_para_ingreso()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  v_fecha date := app.fecha_local(now(), app.zona_horaria_servicio(v_servicio));
  v_cfg jsonb := app.config_censo(v_servicio);
  v_ultimo_orden smallint;
  v_siguiente jsonb;
  v_yo uuid := app.personal_actual();
begin
  select r.ultimo_orden into v_ultimo_orden from public.rol_tratante r where r.servicio_id = v_servicio;
  -- Misma regla que app.asignar_medico_rol (0016) y app.rol_del_servicio (0030), sin mover el puntero.
  select jsonb_build_object('id', p.id, 'nombre', p.nombre_completo) into v_siguiente
    from public.personal p
   where p.servicio_id = v_servicio and p.tipo = 'medico_base' and p.activo and app.orden_rol(p.id) is not null
     and not app.personal_ausente(p.id, v_fecha)
   order by (app.orden_rol(p.id) <= coalesce(v_ultimo_orden, 0)), app.orden_rol(p.id)
   limit 1;

  return jsonb_build_object(
    'yo', (select jsonb_build_object('id', p.id, 'nombre', p.nombre_completo, 'tipo', p.tipo)
             from public.personal p where p.id = v_yo and p.servicio_id = v_servicio),
    'siguiente_rol', v_siguiente,
    'medicos', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'nombre', p.nombre_completo,
                                          'en_rol', app.orden_rol(p.id) is not null,
                                          'ausente', app.personal_ausente(p.id, v_fecha))
                       order by app.orden_rol(p.id) nulls last, p.nombre_completo)
        from public.personal p
       where p.servicio_id = v_servicio and p.tipo = 'medico_base' and p.activo), '[]'::jsonb),
    -- Del catálogo de camas cuando existe; si no, las usadas en 120 días (app.camas_libres).
    'camas_libres', app.camas_libres(v_servicio),
    'camas_catalogo', exists (select from public.camas c where c.servicio_id = v_servicio and c.activa),
    'tratante_modo', app.tratante_modo(v_servicio),
    -- Apartadas por una salida de la unidad (0191): se ven y se pueden liberar para usarlas.
    'camas_apartadas', app.camas_apartadas(v_servicio),
    'camas_ocupadas', coalesce((
      select jsonb_agg(e.cama order by e.cama) from public.estancias e
       where e.servicio_id = v_servicio and e.egreso_en is null and e.cama is not null
         and not e.cama_ajena), '[]'::jsonb),
    -- Cirugías realizadas en las últimas 36 h que aún no tienen internamiento: el posquirúrgico
    -- las elige y su cirujano queda como tratante. Antecedentes: los de la última estancia del
    -- paciente en el servicio, si la hubo (si no, el embudo los pregunta).
    'cirugias', coalesce((
      select jsonb_agg(x.j order by x.fin desc nulls last) from (
        select coalesce(c.salida_quirofano, c.entrada_quirofano, c.cerrada_en) as fin,
          jsonb_build_object(
            'id', c.id,
            'paciente', jsonb_build_object('nombre', pa.nombre_completo, 'nss', pa.nss,
                                           'agregado', pa.agregado, 'alergias', to_jsonb(pa.alergias),
                                           'sin_alergias_conocidas', pa.sin_alergias_conocidas),
            'diagnostico', jsonb_build_object(
              'cie10', c.diagnostico_cie10,
              'descripcion', d.descripcion,
              'texto', c.diagnostico_texto,
              'admite_lado', coalesce(d.admite_lado, false)),
            'procedimiento', coalesce(app.procedimiento_de_cirugia(c.procedimiento_realizado_texto, c.procedimiento_realizado_id, c.procedimiento_realizado_cie9),
                                      app.procedimiento_de_cirugia(c.procedimiento_planeado_texto, c.procedimiento_planeado_id, c.procedimiento_planeado_cie9)),
                                      'procedimiento_cie9', app.cie9_de_cirugia_mostrada(c.procedimiento_realizado_texto, c.procedimiento_realizado_id, c.procedimiento_realizado_cie9,
                                        c.procedimiento_planeado_cie9, c.procedimiento_planeado_id),
            'lado', app.lado_de_texto(coalesce(app.procedimiento_de_cirugia(c.procedimiento_realizado_texto, c.procedimiento_realizado_id, c.procedimiento_realizado_cie9),
                                      app.procedimiento_de_cirugia(c.procedimiento_planeado_texto, c.procedimiento_planeado_id, c.procedimiento_planeado_cie9))),
            'fin', coalesce(c.salida_quirofano, c.entrada_quirofano, c.cerrada_en),
            'sangrado_ml', c.sangrado_ml,
            'mayor', app.cirugia_hb_control(c),
            'cirujano', case when cx.id is not null
                          then jsonb_build_object('id', cx.id, 'nombre', cx.nombre_completo) end,
            'antecedentes', case when prev.id is not null then jsonb_build_object(
                'comorbilidades', to_jsonb(prev.comorbilidades),
                'anticoagulante', prev.anticoagulante,
                'anticoagulante_detalle', prev.anticoagulante_detalle) end) as j
          from public.cirugias c
          join public.pacientes pa on pa.id = c.paciente_id
          left join public.cat_diagnosticos d on d.cie10 = c.diagnostico_cie10
          left join public.personal cx on cx.id = c.cirujano_id and cx.servicio_id = v_servicio
          left join lateral (
            select e.id, e.comorbilidades, e.anticoagulante, e.anticoagulante_detalle
              from public.estancias e
             where e.paciente_id = c.paciente_id and e.servicio_id = v_servicio and e.egreso_en is not null
             order by e.egreso_en desc limit 1) prev on true
         where c.servicio_id = v_servicio and c.estado = 'realizada' and c.estancia_id is null
           and coalesce(c.salida_quirofano, c.entrada_quirofano, c.cerrada_en) > now() - interval '36 hours'
           and not exists (select from public.estancias e where e.paciente_id = c.paciente_id and e.egreso_en is null)
         order by fin desc nulls last
         limit 12) x), '[]'::jsonb),
    -- Frecuentes: los más usados por el servicio en 180 días, completados con los de fábrica.
    'diagnosticos_frecuentes', coalesce((
      select jsonb_agg(jsonb_build_object('cie10', d.cie10, 'descripcion', d.descripcion,
                                          'admite_lado', d.admite_lado,
                                          'mayor', app.cie10_en_lista(d.cie10, v_cfg -> 'hb_control_cie10'))
                       order by f.orden)
        from app.lista_diagnosticos_frecuentes(v_servicio) f
        join public.cat_diagnosticos d on d.cie10 = f.cie10), '[]'::jsonb),
    'config', v_cfg
  );
end $function$;
