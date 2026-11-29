-- Decisiones del 29-nov-2026: reglas del censo (espejo en src/lib/dominio/censo/).
--
-- Semáforo (entrevista): Hb < 10, TP > 15 s, plaquetas < 150,000 → amarillo. Rojo SOLO: grave,
-- glucosa > 200, TSH > 10 y valoración "no apto". TSH: 0.4–4.5 normal; > 4.5 hasta 10 y < 0.4
-- amarillo; > 10 rojo. TCE sin resolver y derrame pleural siguen impidiendo "listo para
-- programar", ahora en amarillo (la entrevista dejó el rojo solo para lo de arriba). La
-- valoración condicionada cuenta como hecha (su condición viaja como aviso a la programación).
--
-- Ingreso (app.fn_ingresar_paciente, nueva firma):
--   · ¿requiere protocolo prequirúrgico? Sugerido por vía: urgencias sí, consulta externa no,
--     de otro servicio sin respuesta = sí, posquirúrgico nunca. Sin protocolo: ningún pendiente
--     de protocolo y entra "En evolución" (motivo "Manejo médico"; posquirúrgico "Vigilancia
--     posquirúrgica").
--   · lado obligatorio cuando el CIE-10 lo admite (texto libre no lo exige);
--   · lo que se saltó con "Ir al resumen" (crónicas, alergias, anticoagulante) queda como
--     pendiente "preguntar …";
--   · posquirúrgico: tratante = el cirujano (de la cirugía o el indicado); con suplencia, el
--     titular, y queda "operó X en suplencia de Y". El rol no avanza. La cirugía queda ligada a
--     la nueva estancia.

-- ── Semáforo ───────────────────────────────────────────────────────────────────
create or replace function app.semaforo_prequirurgico(e public.estancias) returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  cfg jsonb := app.config_censo(e.servicio_id);
  labs jsonb := app.censo_labs_vigentes(e.id);
  motivos jsonb := '[]'::jsonb;
  hay_rojo boolean := false;
  v numeric;
  tsh numeric;
  abiertos text[];
  r text;
  m record;
begin
  -- Rojo: no operable
  if e.grave then
    motivos := motivos || jsonb_build_object('clave', 'grave', 'nivel', 'rojo', 'texto',
      'Grave' || coalesce(': ' || nullif(trim(e.grave_motivo), ''), ''));
  end if;
  v := (labs #>> '{glucosa,valor}')::numeric;
  if v > (cfg ->> 'glucosa_no_operable')::numeric then
    motivos := motivos || jsonb_build_object('clave', 'glucosa_alta', 'nivel', 'rojo',
      'texto', format('Glucosa mayor de %s mg/dL', cfg ->> 'glucosa_no_operable'));
  end if;
  tsh := (labs #>> '{tsh,valor}')::numeric;
  if tsh > (cfg ->> 'tsh_critica')::numeric then
    motivos := motivos || jsonb_build_object('clave', 'tsh_critica', 'nivel', 'rojo',
      'texto', format('TSH mayor de %s: probable hipotiroidismo sin control', cfg ->> 'tsh_critica'));
  end if;
  for m in select * from (values ('vpo', 'VPO'), ('vpa', 'VPA')) x (tipo, etiqueta) loop
    r := app.censo_valoracion_vigente(e.id, m.tipo::public.tipo_valoracion) ->> 'resultado';
    if r = 'no_apto' then
      motivos := motivos || jsonb_build_object('clave', m.tipo || '_no_apto', 'nivel', 'rojo',
        'texto', m.etiqueta || ': no apto');
    end if;
  end loop;
  hay_rojo := jsonb_array_length(motivos) > 0;

  -- Amarillo: le falta algo o algo está fuera de rango
  if 'tce_sin_resolver' = any (e.impedimentos) then
    motivos := motivos || jsonb_build_object('clave', 'tce_sin_resolver', 'nivel', 'amarillo', 'texto', 'TCE sin resolver');
  end if;
  if 'derrame_pleural' = any (e.impedimentos) then
    motivos := motivos || jsonb_build_object('clave', 'derrame_pleural', 'nivel', 'amarillo', 'texto', 'Derrame pleural');
  end if;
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
  if tsh is null then
    if 'tiroides' = any (e.comorbilidades) then
      motivos := motivos || jsonb_build_object('clave', 'falta_tsh', 'nivel', 'amarillo', 'texto', 'Falta TSH');
    end if;
  elsif tsh <= (cfg ->> 'tsh_critica')::numeric and tsh > (cfg ->> 'tsh_alta')::numeric then
    motivos := motivos || jsonb_build_object('clave', 'tsh_elevada', 'nivel', 'amarillo',
      'texto', format('TSH elevada (mayor de %s)', cfg ->> 'tsh_alta'));
  elsif tsh < (cfg ->> 'tsh_baja')::numeric then
    motivos := motivos || jsonb_build_object('clave', 'tsh_baja', 'nivel', 'amarillo',
      'texto', format('TSH baja (menor de %s)', cfg ->> 'tsh_baja'));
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

-- ── Pendientes de regla: solo con protocolo ────────────────────────────────────
create or replace function app.asegurar_pendientes_regla(e public.estancias, al_ingresar boolean)
returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  cfg jsonb := app.config_censo(e.servicio_id);
  tipos text[] := '{}';
  n integer;
begin
  if not e.requiere_protocolo or e.egreso_en is not null then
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

-- ── Ayudas de regla ────────────────────────────────────────────────────────────
-- Protocolo sugerido por vía (null = se pregunta; sin respuesta vale sí). Posquirúrgico: nunca.
create or replace function app.protocolo_sugerido(via public.via_ingreso) returns boolean
language sql immutable parallel safe as $$
  select case via when 'urgencias' then true when 'consulta_externa' then false
                  when 'posquirurgico' then false end
$$;

-- ¿La cirugía es "mayor" para la Hb de control? Por el procedimiento (cat_procedimientos.hb_control)
-- o por el diagnóstico (lista hb_control_cie10 de la configuración del servicio).
create or replace function app.cirugia_hb_control(c public.cirugias) returns boolean
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((select p.hb_control from public.cat_procedimientos p
                    where p.id = coalesce(c.procedimiento_realizado_id, c.procedimiento_planeado_id)), false)
      or app.cie10_en_lista(coalesce(c.diagnostico_cie10,
                                     (select e.diagnostico_cie10 from public.estancias e where e.id = c.estancia_id)),
                            app.config_censo(c.servicio_id) -> 'hb_control_cie10')
$$;

-- Grupo de "Hoy en el piso" de cada tipo de pendiente (igual que GRUPO_PENDIENTE en TS).
create or replace function app.grupo_pendiente(tipo public.tipo_pendiente) returns text
language sql immutable parallel safe as $$
  select case tipo::text
    when 'labs_prequirurgicos' then 'laboratorios' when 'labs_tomados' then 'laboratorios'
    when 'actualizar_labs' then 'laboratorios' when 'tomar_tsh' then 'laboratorios'
    when 'lab_especial' then 'laboratorios'
    when 'hb_posquirurgica' then 'hb_posquirurgica'
    when 'rx_torax' then 'rayos_x' when 'rx_control' then 'rayos_x'
    when 'ecg' then 'ecg' when 'vpo' then 'vpo' when 'vpa' then 'vpa'
    when 'envio_tercer_nivel' then 'tercer_nivel' when 'curacion' then 'curaciones'
    when 'donadores' then 'sangre' when 'transfundir' then 'sangre'
    when 'preguntar_cronicas' then 'preguntas' when 'preguntar_alergias' then 'preguntas'
    when 'preguntar_anticoagulante' then 'preguntas'
    when 'solicitar_ambulancia' then 'ambulancia'
    when 'a_cargo_otro_servicio' then 'otro_servicio'
    else 'otros' end
$$;

-- ── Ingreso ────────────────────────────────────────────────────────────────────
drop function app.fn_ingresar_paciente(uuid, text, public.via_ingreso, text, text, text, text, text, text, text,
  public.sexo_paciente, date, integer, timestamptz, text[], text, text[], boolean, boolean, text, text, text,
  text[], boolean, text, boolean, timestamptz, text, uuid, boolean);

-- Igual que 0016 (idempotencia, candados persona → rol → estancia, completar solo personas del
-- propio servicio, NSS/agregado/diagnóstico obligatorios, reingreso) más lo de arriba.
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
  else
    v_medico := app.asignar_medico_rol(v_servicio, app.fecha_merida(v_ingreso));
  end if;

  insert into public.estancias
    (unidad_id, servicio_id, paciente_id, clave_idempotencia, cama, via_ingreso, via_ingreso_detalle,
     ingreso_en, edad_al_ingreso, diagnostico_cie10, diagnostico_texto, comorbilidades,
     comorbilidad_otra, estudios_imagen, anticoagulante, anticoagulante_detalle, grave,
     grave_motivo, envio_tercer_nivel, envio_tercer_nivel_en, envio_tercer_nivel_folio,
     medico_tratante_id, reingreso_de_id, reingreso_dias, requiere_protocolo, lado,
     manejo_inicial, tratamiento_requerido, suplente_cirujano_id, suplente_de_id,
     estado, estado_manual, estado_motivo)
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
          when p_via_ingreso = 'posquirurgico' then 'Vigilancia posquirúrgica' else 'Manejo médico' end)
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
    'requiere_protocolo', v_e.requiere_protocolo, 'estado', v_e.estado);
end $$;

-- ── Ejecución ──────────────────────────────────────────────────────────────────
grant execute on function app.protocolo_sugerido(public.via_ingreso) to authenticated, service_role;
grant execute on function app.cirugia_hb_control(public.cirugias) to authenticated, service_role;
grant execute on function app.grupo_pendiente(public.tipo_pendiente) to authenticated, service_role;
grant execute on function app.fn_ingresar_paciente(uuid, text, public.via_ingreso, text, text, text, text, text,
  text, text, public.sexo_paciente, date, integer, timestamptz, text[], text, text[], boolean, boolean, text, text,
  text, text[], boolean, text, boolean, timestamptz, text, uuid, boolean, public.lado_diagnostico, boolean, uuid,
  uuid, boolean, text, text, text[]) to authenticated;
