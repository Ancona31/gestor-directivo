-- 0440 · Reingreso por afiliación y siempre por rol
-- (docs/decisiones/2026-12-03-reingreso-y-cuelgue-del-ingreso.md; reporte
-- docs/estado/reportes/m1-reingreso-y-cuelgue.md).
--
-- · app.paciente_por_nss(nss, agregado): además del internado activo, devuelve los PACIENTES del
--   servicio de la sesión con ese número de afiliación (uno por agregado: el titular y sus
--   beneficiarios comparten el número) con su identidad guardada (nombre, agregado, sexo, fecha de
--   nacimiento) y su último egreso del servicio (si lo hay, es reingreso). Así el embudo de ingreso
--   pide primero el NSS y carga solos los datos. «Del servicio»: el paciente es del servicio o tuvo
--   un internamiento en él (no anulado). La unidad y el servicio salen de la sesión, nunca del
--   cliente; otra unidad (y otro servicio) no ve nada. Ya no devuelve «previo» ni el médico
--   anterior.
-- · app.fn_ingresar_paciente: el reingreso ya NO vuelve con su médico anterior: se asigna como
--   cualquier ingreso de su vía (banderas.censo.tratante_modo; por rol). Solo se marca reingreso
--   (reingreso_de_id, reingreso_dias). Nuevo p_corregir_nombre: el nombre guardado de un paciente
--   que ya existe solo cambia si quien ingresa lo corrigió a propósito; sin él manda el guardado
--   (como antes). Las fechas de calendario (edad, días del reingreso, día del rol) salen de la zona
--   de la unidad (app.fecha_local + app.zona_horaria_servicio), no de Mérida fija (pendiente
--   anotado en 0240). Firma nueva (un parámetro al final): se borra la anterior.

-- ── Ingreso ────────────────────────────────────────────────────────────────────
drop function app.fn_ingresar_paciente(uuid, text, public.via_ingreso, text, text, text, text, text,
  text, text, public.sexo_paciente, date, integer, timestamptz, text[], text, text[], boolean, boolean, text, text,
  text, text[], boolean, text, boolean, timestamptz, text, uuid, boolean, public.lado_diagnostico, boolean, uuid,
  uuid, boolean, text, text, text[]);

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
  p_sin_contestar text[] default '{}',
  p_corregir_nombre boolean default false
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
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

revoke all on function app.fn_ingresar_paciente(uuid, text, public.via_ingreso, text, text, text, text, text,
  text, text, public.sexo_paciente, date, integer, timestamptz, text[], text, text[], boolean, boolean, text, text,
  text, text[], boolean, text, boolean, timestamptz, text, uuid, boolean, public.lado_diagnostico, boolean, uuid,
  uuid, boolean, text, text, text[], boolean) from public, anon;
grant execute on function app.fn_ingresar_paciente(uuid, text, public.via_ingreso, text, text, text, text, text,
  text, text, public.sexo_paciente, date, integer, timestamptz, text[], text, text[], boolean, boolean, text, text,
  text, text[], boolean, text, boolean, timestamptz, text, uuid, boolean, public.lado_diagnostico, boolean, uuid,
  uuid, boolean, text, text, text[], boolean) to authenticated;

-- ── Pacientes del servicio por número de afiliación ────────────────────────────
create or replace function app.paciente_por_nss(p_nss text, p_agregado text default null)
returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  v_zona text := app.zona_horaria_servicio(v_servicio);
  v_nss text := app.nss_canonico(p_nss);
  v_agregado text := app.normalizar_agregado(nullif(trim(p_agregado), ''));
  v_activo jsonb;
  v_pacientes jsonb;
begin
  if v_nss is null then
    return jsonb_build_object('activo', null, 'pacientes', '[]'::jsonb);
  end if;
  select jsonb_build_object('estancia_id', e.id, 'nombre', pa.nombre_completo, 'cama', e.cama,
                            'agregado', pa.agregado, 'otro_servicio', e.servicio_id <> v_servicio)
    into v_activo
    from public.pacientes pa
    join public.estancias e on e.paciente_id = pa.id and e.egreso_en is null
   where pa.unidad_id = v_unidad and pa.nss = v_nss and pa.fusionado_en_id is null
     and (v_agregado is null or pa.agregado = v_agregado)
   order by e.ingreso_en desc limit 1;
  if v_activo is not null and (v_activo ->> 'otro_servicio')::boolean then
    -- De otro servicio solo se dice que existe, sin datos.
    v_activo := jsonb_build_object('otro_servicio', true);
  end if;

  -- Los que no están internados: su identidad guardada y su último egreso de ESTE servicio.
  select coalesce(jsonb_agg(x.fila order by x.egreso_en desc nulls last, x.nombre), '[]'::jsonb)
    into v_pacientes
    from (
      select pa.nombre_completo as nombre, u.egreso_en,
             jsonb_build_object(
               'nombre', pa.nombre_completo, 'agregado', pa.agregado, 'sexo', pa.sexo,
               'fecha_nacimiento', pa.fecha_nacimiento, 'egreso_en', u.egreso_en,
               'dias', case when u.egreso_en is not null
                         then app.fecha_local(now(), v_zona) - app.fecha_local(u.egreso_en, v_zona) end) as fila
        from public.pacientes pa
        left join lateral (
          select max(e.egreso_en) as egreso_en, count(*) as estancias
            from public.estancias e
           where e.paciente_id = pa.id and e.servicio_id = v_servicio and e.invalidada_en is null
        ) u on true
       where pa.unidad_id = v_unidad and pa.nss = v_nss and pa.fusionado_en_id is null
         and (v_agregado is null or pa.agregado = v_agregado)
         and (pa.servicio_id = v_servicio or u.estancias > 0)
         and not exists (select from public.estancias a where a.paciente_id = pa.id and a.egreso_en is null)
       order by u.egreso_en desc nulls last, pa.nombre_completo
       limit 12
    ) x;

  return jsonb_build_object('activo', v_activo, 'pacientes', v_pacientes);
end $$;
-- Conserva sus grants (create or replace, misma firma).
