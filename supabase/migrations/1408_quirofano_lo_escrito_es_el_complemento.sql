-- 1408 · Quirófano: lo escrito ya es el complemento, y el lado se lee de lo escrito
-- (Ángel, 26-dic-2026: «Propuesta 1 con aviso»; docs/especificacion/quirofano.md).
--
-- 1. El complemento puede ser igual al nombre del código. app.exigir_complemento deja de rechazarlo
--    (sigue pidiendo de 3 a 300 letras) y el disparador app.complemento_aparte deja de vaciarlo. La
--    regla es común: también la usan el ingreso y «Corregir diagnóstico» de Piso, cuya pantalla conserva
--    su propia regla. No se separa porque la cirugía cerrada «con ingreso» entra a Piso con el
--    complemento de su solicitud, por la misma función (app.fn_ingresar_paciente).
-- 2. La solicitud de consulta externa ya no exige el lado: cirugias.lado se llena con lo que se lee de
--    lo escrito, y así sigue llegando a Piso. Lo ya guardado no cambia.
--
-- No cambia ninguna firma ni permiso, ni app.lado_de_texto ni cat_diagnosticos.admite_lado (Piso).

-- ── 1. El complemento ─────────────────────────────────────────────────────────────────────────
create or replace function app.exigir_complemento(p_texto text, p_catalogo text, p_codigo text,
                                                  p_hint text default null)
returns void
language plpgsql
stable
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_que text := case p_catalogo when 'cie10' then 'del diagnóstico' else 'de la operación' end;
  v_como text := case p_catalogo when 'cie10' then 'lado, grado, nivel o clasificación'
                                 else 'técnica, niveles o lado' end;
  v text := regexp_replace(btrim(coalesce(p_texto, '')), '\s+', ' ', 'g');
begin
  if v = '' then
    raise exception 'Falta el complemento %: escríbelo como lo dices tú (%); es lo que verán todos', v_que, v_como
      using errcode = '22023', hint = coalesce(p_hint, 'complemento');
  end if;
  if length(v) < 3 then
    raise exception 'El complemento % es muy corto: escribe al menos 3 letras (%)', v_que, v_como
      using errcode = '22023', hint = coalesce(p_hint, 'complemento');
  end if;
  if length(v) > 300 then
    raise exception 'El complemento % es muy largo: 300 letras como máximo', v_que
      using errcode = '22023', hint = coalesce(p_hint, 'complemento');
  end if;
end $$;

comment on function app.exigir_complemento(text, text, text, text) is
  'Rechaza (22023, mensaje en español) el complemento vacío o que no tenga de 3 a 300 letras '
  '(p_catalogo cie10 o cie9). Desde 1408 puede ser igual al nombre de su código. Común a Quirófano y Piso.';

-- El disparador de cirugias, cirugias_otros_servicios y colegiada_pendientes: solo deja en nulo lo que
-- venga en blanco. Lo que escribió el médico se guarda tal cual.
create or replace function app.complemento_aparte() returns trigger
language plpgsql
set search_path = pg_catalog, public, pg_temp
as $$
begin
  new.diagnostico_texto := app.complemento_limpio(new.diagnostico_texto, null);
  if tg_table_name = 'cirugias' then
    new.procedimiento_planeado_texto := app.complemento_limpio(new.procedimiento_planeado_texto, null);
    new.procedimiento_realizado_texto := app.complemento_limpio(new.procedimiento_realizado_texto, null);
  else
    new.procedimiento_texto := app.complemento_limpio(new.procedimiento_texto, null);
  end if;
  return new;
end $$;

-- La misma regla, sin lanzar, para el ingreso tras la cirugía (1261).
create or replace function app.complemento_sirve_para_ingresar(p_texto text, p_cie10 text) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select length(regexp_replace(btrim(coalesce(p_texto, '')), '\s+', ' ', 'g')) between 3 and 300
$$;

-- ── 2. El lado ────────────────────────────────────────────────────────────────────────────────
comment on column public.cirugias.lado is
  'Lado del diagnóstico. Desde 1408 se lee de lo que se escribió en la solicitud de consulta externa; '
  'antes se preguntaba (1260). Nulo = no lo dice. Llega a Piso al ingresar tras la cirugía si el código lo admite.';

-- Recreada desde su última definición (1260): solo cambia lo marcado «1408».
CREATE OR REPLACE FUNCTION app.fn_solicitar_externa(p_paciente jsonb, p_cirugia jsonb, p_protocolo jsonb, p_incapacidad jsonb, p_material jsonb, p_clave uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  v_yo uuid;
  v_hoy date;
  v_cfg record;
  v_nss text;
  v_agregado text;
  v_nombre text;
  v_edad integer;
  v_cie10 text;
  v_dx_texto text;
  v_lado public.lado_diagnostico;
  v_cie9 text;
  v_op_texto text;
  v_proc uuid;
  v_prioritaria boolean;
  v_ruta text;
  v_paquetes integer;
  v_tipo_sangre text;
  v_tiene_inc boolean;
  v_tipo_inc public.tipo_incapacidad;
  v_inicio_inc date;
  v_requiere boolean;
  v_material text;
  v_fechas date[] := array[null, null, null]::date[];
  v_faltas text[] := '{}';
  v_punto record;
  v_ok boolean;
  v_fecha date;
  v_vence date;
  v_paciente uuid;
  v_cirugia uuid;
  v_id uuid;
begin
  if p_clave is null then
    raise exception 'Falta la clave del envío' using errcode = '22023';
  end if;
  v_yo := app.externa_solicitante(v_servicio);
  perform pg_advisory_xact_lock(hashtextextended('fn_solicitar_externa:' || v_servicio || ':' || p_clave, 0));
  select s.id into v_id from public.solicitudes_externa s
   where s.servicio_id = v_servicio and s.clave_idempotencia = p_clave;
  if v_id is not null then
    return v_id;
  end if;

  v_hoy := app.hoy_de_la_unidad(v_unidad);
  select * into v_cfg from app.config_externa(v_servicio);

  -- Paciente: NSS y agregado obligatorios, nombre y edad.
  if nullif(btrim(coalesce(p_paciente ->> 'nss', '')), '') is null then
    raise exception 'Falta el NSS' using errcode = '22023';
  end if;
  v_nss := app.nss_canonico(p_paciente ->> 'nss');
  if v_nss is null then
    raise exception 'El NSS no es válido: 10 dígitos, o 11 con el dígito verificador correcto' using errcode = '22023';
  end if;
  v_agregado := app.normalizar_agregado(p_paciente ->> 'agregado');
  if v_agregado is null then
    raise exception 'Falta el agregado' using errcode = '22023';
  end if;
  if not app.agregado_valido(v_agregado) then
    raise exception 'El agregado no es válido: 8 caracteres, como 1M1985OR' using errcode = '22023';
  end if;
  if app.agregado_anio(v_agregado) > extract(year from v_hoy) then
    raise exception 'El año de nacimiento del agregado no es posible' using errcode = '22023';
  end if;
  v_nombre := regexp_replace(btrim(coalesce(p_paciente ->> 'nombre', '')), '\s+', ' ', 'g');
  if length(v_nombre) < 3 then
    raise exception 'Falta el nombre del paciente' using errcode = '22023';
  end if;
  if length(v_nombre) > 120 then
    raise exception 'El nombre es demasiado largo' using errcode = '22023';
  end if;
  if coalesce(p_paciente ->> 'edad', '') !~ '^[0-9]{1,3}$' or (p_paciente ->> 'edad')::integer > 120 then
    raise exception 'Falta la edad (de 0 a 120 años)' using errcode = '22023';
  end if;
  v_edad := (p_paciente ->> 'edad')::integer;

  -- Diagnóstico (CIE-10) y operación (CIE-9): se elige el código y luego se escribe el texto.
  v_cie10 := app.normalizar_cie10(p_cirugia ->> 'diagnostico_cie10');
  if v_cie10 is null or not exists (select from public.cat_diagnosticos d where d.cie10 = v_cie10) then
    raise exception 'Falta el diagnóstico: búscalo y elígelo del catálogo' using errcode = '22023';
  end if;
  v_dx_texto := nullif(regexp_replace(btrim(coalesce(p_cirugia ->> 'diagnostico_texto', '')), '\s+', ' ', 'g'), '');
  -- El tope del complemento es 300 letras, el mismo del ingreso a Piso: lo exige app.exigir_complemento
  -- (abajo). 1260 quita el «500» que ya no mandaba.
  v_cie9 := app.normalizar_cie9(p_cirugia ->> 'procedimiento_cie9');
  if v_cie9 is null or not exists (select from public.cat_cie9 c where c.codigo = v_cie9) then
    raise exception 'Falta la operación planeada: búscala y elígela del catálogo' using errcode = '22023';
  end if;
  v_op_texto := nullif(regexp_replace(btrim(coalesce(p_cirugia ->> 'procedimiento_texto', '')), '\s+', ' ', 'g'), '');
  if length(v_op_texto) > 300 then
    raise exception 'La operación es demasiado larga (300 letras)' using errcode = '22023';
  end if;
  -- 1136: el complemento es obligatorio (es lo que verán todos en el tablero y en la hoja).
  perform app.exigir_complemento(v_dx_texto, 'cie10', v_cie10, 'diagnostico');
  perform app.exigir_complemento(v_op_texto, 'cie9', v_cie9, 'procedimiento');
  if nullif(p_cirugia ->> 'procedimiento_id', '') is not null then
    -- Solo uno del servicio de la sesión con ese mismo código; si no, se ignora.
    select cp.id into v_proc from public.cat_procedimientos cp
     where cp.id = (case when (p_cirugia ->> 'procedimiento_id') ~ '^[0-9a-fA-F-]{36}$'
                         then (p_cirugia ->> 'procedimiento_id')::uuid end)
       and cp.servicio_id = v_servicio and app.normalizar_cie9(cp.cie9mc) = v_cie9;
  end if;

  -- 1408: el lado ya no se pregunta ni detiene el envío (Ángel, 26-dic). Se lee de lo que se escribió:
  -- primero del diagnóstico y, si no lo dice, de la operación. Una pantalla abierta desde antes todavía
  -- lo manda: si el diagnóstico lo admite, vale lo que contestó.
  if p_cirugia ->> 'lado' in ('derecho', 'izquierdo', 'bilateral', 'no_aplica')
     and exists (select from public.cat_diagnosticos d where d.cie10 = v_cie10 and d.admite_lado) then
    v_lado := (p_cirugia ->> 'lado')::public.lado_diagnostico;
  else
    v_lado := coalesce(app.lado_de_texto(v_dx_texto), app.lado_de_texto(v_op_texto));
  end if;

  if jsonb_typeof(p_cirugia -> 'prioritaria') is distinct from 'boolean' then
    raise exception 'Falta la prioridad: prioritario o puede esperar' using errcode = '22023';
  end if;
  v_prioritaria := (p_cirugia ->> 'prioritaria')::boolean;
  v_ruta := p_cirugia ->> 'ruta';
  if v_ruta is null or v_ruta not in ('ambulatoria', 'con_ingreso') then
    raise exception 'Falta la ruta: ambulatoria o con ingreso' using errcode = '22023';
  end if;
  if nullif(p_cirugia ->> 'sangre_paquetes', '') is not null then
    if (p_cirugia ->> 'sangre_paquetes') !~ '^[0-9]{1,2}$' or (p_cirugia ->> 'sangre_paquetes')::integer not between 1 and 10 then
      raise exception 'Los paquetes de sangre van de 1 a 10' using errcode = '22023';
    end if;
    v_paquetes := (p_cirugia ->> 'sangre_paquetes')::integer;
    v_tipo_sangre := p_cirugia ->> 'sangre_tipo';
    if v_tipo_sangre is null or v_tipo_sangre not in ('O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'sin_tipificar') then
      raise exception 'Falta el tipo de sangre (si no se sabe, «Sin tipificar»)' using errcode = '22023';
    end if;
  end if;

  -- Material: sí o no; si sí, qué (el pedido completo con sistemas llega en la etapa 5).
  if jsonb_typeof(p_material -> 'requiere') is distinct from 'boolean' then
    raise exception 'Falta decir si requiere material de osteosíntesis' using errcode = '22023';
  end if;
  v_requiere := (p_material ->> 'requiere')::boolean;
  if v_requiere then
    v_material := nullif(regexp_replace(btrim(coalesce(p_material ->> 'texto', '')), '\s+', ' ', 'g'), '');
    if v_material is null then
      raise exception 'Falta qué material de osteosíntesis' using errcode = '22023';
    end if;
    if length(v_material) > 200 then
      raise exception 'El material es demasiado largo (200 letras)' using errcode = '22023';
    end if;
  end if;

  -- Incapacidad: sí o no; si sí, tipo y fecha de inicio. «Prolongada» la calcula la app.
  if jsonb_typeof(p_incapacidad -> 'tiene') is distinct from 'boolean' then
    raise exception 'Falta decir si tiene incapacidad' using errcode = '22023';
  end if;
  v_tiene_inc := (p_incapacidad ->> 'tiene')::boolean;
  if v_tiene_inc then
    if coalesce(p_incapacidad ->> 'tipo', '') not in ('riesgo_trabajo', 'enfermedad_general') then
      raise exception 'Falta el tipo de incapacidad: riesgo de trabajo o enfermedad general' using errcode = '22023';
    end if;
    v_tipo_inc := (p_incapacidad ->> 'tipo')::public.tipo_incapacidad;
    if coalesce(p_incapacidad ->> 'inicio', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      raise exception 'Falta la fecha de inicio de la incapacidad' using errcode = '22023';
    end if;
    begin
      v_inicio_inc := (p_incapacidad ->> 'inicio')::date;
    exception when others then
      raise exception 'La fecha de inicio de la incapacidad no es válida' using errcode = '22023';
    end;
    if v_inicio_inc > v_hoy then
      raise exception 'La fecha de inicio de la incapacidad no puede ser después de hoy' using errcode = '22023';
    end if;
    if v_inicio_inc < date '2000-01-01' then
      raise exception 'La fecha de inicio de la incapacidad no es válida' using errcode = '22023';
    end if;
  end if;

  -- Protocolo: los tres puntos con palomita y fecha, y vigentes hoy. Todo lo que falte, junto.
  for v_punto in
    select * from (values (1, 'laboratorios', 'Laboratorios', v_cfg.laboratorios),
                          (2, 'vpo', 'Valoración preoperatoria', v_cfg.vpo),
                          (3, 'vpa', 'Valoración preanestésica', v_cfg.vpa)) x (n, k, nombre, meses)
     order by n
  loop
    v_ok := coalesce(jsonb_typeof(p_protocolo #> array[v_punto.k, 'ok']) = 'boolean'
                     and (p_protocolo #>> array[v_punto.k, 'ok'])::boolean, false);
    v_fecha := null;
    if coalesce(p_protocolo #>> array[v_punto.k, 'fecha'], '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      begin
        v_fecha := (p_protocolo #>> array[v_punto.k, 'fecha'])::date;
      exception when others then
        v_fecha := null;
      end;
    end if;
    if not v_ok and v_fecha is null then
      v_faltas := v_faltas || (v_punto.nombre || ': palomita y fecha');
    elsif not v_ok then
      v_faltas := v_faltas || (v_punto.nombre || ': falta la palomita');
    elsif v_fecha is null then
      v_faltas := v_faltas || (v_punto.nombre || ': falta la fecha');
    elsif v_fecha > v_hoy then
      v_faltas := v_faltas || (v_punto.nombre || ': la fecha no puede ser después de hoy');
    elsif v_fecha < date '2000-01-01' then
      v_faltas := v_faltas || (v_punto.nombre || ': la fecha no es válida');
    else
      v_vence := app.vence_protocolo(v_fecha, v_punto.meses);
      if v_vence <= v_hoy then
        v_faltas := v_faltas || (v_punto.nombre || ': venció el ' || app.fecha_en_llano(v_vence)
                                 || '; hace falta una nueva');
      end if;
    end if;
    v_fechas[v_punto.n] := v_fecha;
  end loop;
  if cardinality(v_faltas) > 0 then
    raise exception 'Todavía no se puede enviar. %', array_to_string(v_faltas, '. ') || '.'
      using errcode = '22023', hint = 'protocolo';
  end if;

  -- Paciente de la unidad por NSS + agregado (nunca de otra unidad); si no existe, se crea.
  insert into public.pacientes as p (unidad_id, servicio_id, nss, agregado, nombre_completo, sexo, provisional)
  values (v_unidad, v_servicio, v_nss, v_agregado, v_nombre, app.agregado_sexo(v_agregado), false)
  on conflict (unidad_id, nss, (coalesce(agregado, '')))
    where nss is not null and fusionado_en_id is null
    do nothing
  returning p.id into v_paciente;
  if v_paciente is null then
    select p.id into v_paciente from public.pacientes p
     where p.unidad_id = v_unidad and p.nss = v_nss and p.agregado = v_agregado and p.fusionado_en_id is null
       for update;
  end if;
  if v_paciente is null then
    raise exception 'No se pudo registrar al paciente' using errcode = 'P0001';
  end if;
  if exists (select from public.estancias e
              where e.paciente_id = v_paciente and e.servicio_id = v_servicio and e.egreso_en is null
                and e.invalidada_en is null) then
    raise exception 'Este paciente está internado en el servicio: su cirugía va por la cola de piso'
      using errcode = 'P0001';
  end if;
  if exists (select from public.cirugias c
              where c.paciente_id = v_paciente and c.servicio_id = v_servicio and c.origen = 'externa'
                and c.estado in ('en_cola', 'programada', 'suspendida')) then
    raise exception 'Este paciente ya está en la cola de consulta externa del servicio' using errcode = 'P0001';
  end if;

  insert into public.cirugias
    (unidad_id, servicio_id, paciente_id, origen, solicitante_id, diagnostico_cie10, diagnostico_texto, lado,
     procedimiento_planeado_id, procedimiento_planeado_cie9, procedimiento_planeado_texto, requiere_material,
     prioridad_solicitada, modalidad, sangre_paquetes, sangre_tipo, estado)
  values
    (v_unidad, v_servicio, v_paciente, 'externa', v_yo, v_cie10, v_dx_texto, v_lado, v_proc, v_cie9, v_op_texto,
     v_requiere, v_prioritaria,
     case v_ruta when 'ambulatoria' then 'ambulatoria' else 'hospitalizacion' end::public.modalidad_cirugia,
     v_paquetes, v_tipo_sangre, 'en_cola')
  returning id into v_cirugia;

  if v_tiene_inc then
    insert into public.incapacidades (unidad_id, servicio_id, paciente_id, cirugia_id, tipo, inicio, capturada_por)
    values (v_unidad, v_servicio, v_paciente, v_cirugia, v_tipo_inc, v_inicio_inc, v_yo);
  end if;

  if v_requiere then
    insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, nombre, estado, solicitada_por)
    values (v_unidad, v_servicio, 'externa', v_cirugia, v_material, 'solicitado', v_yo);
  end if;

  insert into public.solicitudes_externa
    (unidad_id, servicio_id, cirugia_id, edad, labs_fecha, vpo_fecha, vpa_fecha, declarado_por, enviada_el,
     clave_idempotencia)
  values (v_unidad, v_servicio, v_cirugia, v_edad, v_fechas[1], v_fechas[2], v_fechas[3], v_yo, v_hoy, p_clave)
  returning id into v_id;
  return v_id;
end $function$;
