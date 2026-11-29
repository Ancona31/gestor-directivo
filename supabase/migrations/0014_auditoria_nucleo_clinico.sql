-- Auditoría del núcleo clínico (0013) con la bitácora genérica de 0012, y una incapacidad
-- abierta por paciente y tipo.
--
-- Columnas excluidas (además de las reservadas, las generadas y actualizado_en, que 0012 ya quita):
-- · version (las cuatro tablas): la sube app.tocar_fila en cada update; no dice nada clínico y
--   el orden de los cambios ya lo da la posición en la cadena. Sin ella, cada fila de la bitácora
--   trae solo lo que alguien cambió.
-- · estancias.estado_desde y grave_desde: sellos que pone el disparador (estancia_antes) a la hora
--   del cambio de estado o de gravedad; repiten ocurrido_en de la misma fila de la bitácora.
-- · estancias.hb_ultima y hb_ultima_en: copia desnormalizada del último laboratorio para la columna
--   del censo; el dato y su autoría quedan en la auditoría de laboratorios (equipo A).
-- · pacientes.nombre_busqueda: generada (0012 la excluye sola; se nombra por claridad).
--
-- Exentas (ver 999_guardas_globales.sql): estancia_estados (historial que escribe solo el
-- disparador desde estancias, cuya auditoría ya registra cada cambio de estado con su autoría) y
-- estancia_egresos_deshechos (evidencia de solo inserción e inmutable, escrita solo por
-- app.fn_deshacer_egreso; el deshacer también queda en la auditoría de estancias).

call auditoria.activar('public.pacientes', '{version,nombre_busqueda}');
call auditoria.activar('public.estancias', '{version,estado_desde,grave_desde,hb_ultima,hb_ultima_en}');
call auditoria.activar('public.cirugias', '{version}');
call auditoria.activar('public.incapacidades', '{version}');

-- Una incapacidad abierta por paciente, tipo y servicio: un segundo registro del mismo ramo
-- abierto a la vez es una captura duplicada (el formulario de externa enviado dos veces).
-- Por servicio y no por unidad: otro servicio no ve las incapacidades de este (RLS) y no podría
-- explicar el rechazo.
create unique index incapacidades_una_abierta
  on public.incapacidades (servicio_id, paciente_id, tipo) where cerrada_en is null;

-- ── Ingreso, egreso y deshacer sin bloqueos mutuos ni carreras de hora ──────────
-- Se redefinen tres funciones de 0013 (ver concurrencia_clinico.sh d y e, que los reproducían):
-- · fn_deshacer_egreso tomaba estancia → persona; el ingreso toma persona → estancia anterior
--   (llave de reingreso). Ahora ambos toman primero la persona.
-- · fn_ingresar_paciente completaba datos de una persona registrada por OTRO servicio: esa fila
--   va a la cadena de auditoría del otro servicio y la transacción encadenaba en dos cadenas;
--   dos ingresos cruzados se trababan al confirmar. Ahora solo completa a las personas propias.
-- · Hora por omisión del ingreso nunca antes del egreso previo, ni la del egreso antes del ingreso,
--   cuando la otra transacción se confirmó mientras esta esperaba un candado.

create or replace function app.fn_ingresar_paciente(
  p_clave_idempotencia uuid,
  p_nombre_completo text,
  p_origen public.origen_estancia,
  p_nss text default null,
  p_agregado text default null,
  p_curp text default null,
  p_sexo public.sexo_paciente default null,
  p_fecha_nacimiento date default null,
  p_edad_al_ingreso integer default null,
  p_cama text default null,
  p_ingreso_en timestamptz default null,
  p_diagnostico_cie10 text default null,
  p_diagnostico_texto text default null,
  p_comorbilidades text[] default '{}',
  p_alergias text[] default '{}',
  p_sin_alergias_conocidas boolean default false,
  p_tipo_sangre text default null,
  p_telefono text default null,
  p_anticoagulante boolean default false,
  p_anticoagulante_detalle text default null,
  p_grave boolean default false,
  p_grave_motivo text default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_id();
  v_nss text := app.normalizar_nss(p_nss);
  v_agregado text := nullif(upper(regexp_replace(coalesce(p_agregado, ''), '\s', '', 'g')), '');
  v_curp text := app.normalizar_curp(p_curp);
  v_ingreso timestamptz := coalesce(p_ingreso_en, now());
  v_nacimiento date;
  v_sexo public.sexo_paciente := p_sexo;
  v_edad integer;
  v_paciente uuid;
  v_previa record;
  v_e public.estancias;
  v_dias integer;
  v_dueno uuid;
begin
  if p_clave_idempotencia is null then
    raise exception 'Falta la clave de idempotencia del envío' using errcode = '22023';
  end if;
  -- Misma clave al mismo tiempo: en fila.
  perform pg_advisory_xact_lock(hashtextextended('fn_ingresar_paciente:' || p_clave_idempotencia::text, 0));

  select * into v_e from public.estancias where clave_idempotencia = p_clave_idempotencia;
  if found then
    if v_e.servicio_id <> v_servicio then
      raise exception 'Clave de idempotencia ya usada' using errcode = '22023';
    end if;
    return jsonb_build_object('estancia_id', v_e.id, 'paciente_id', v_e.paciente_id,
      'resultado', 'repetida', 'reingreso_de_id', v_e.reingreso_de_id, 'reingreso_dias', v_e.reingreso_dias);
  end if;

  -- Validaciones con mensaje en español (las restricciones de tabla son la última red).
  if length(trim(coalesce(p_nombre_completo, ''))) < 3 then
    raise exception 'Falta el nombre del paciente' using errcode = '22023';
  end if;
  if v_nss is not null and not app.nss_valido(v_nss) then
    raise exception 'El NSS no es válido (revise el dígito verificador)' using errcode = '22023';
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

  -- H-13: con CURP, fecha de nacimiento y sexo salen de ella.
  v_nacimiento := coalesce(p_fecha_nacimiento, app.curp_fecha_nacimiento(v_curp));
  if v_sexo is null and v_curp is not null then
    v_sexo := case substr(v_curp, 11, 1) when 'H' then 'M' when 'M' then 'F' end;
  end if;
  v_edad := coalesce(p_edad_al_ingreso,
    extract(year from age(app.fecha_merida(v_ingreso), v_nacimiento))::integer);
  if v_edad is null then
    raise exception 'Falta la edad (o la fecha de nacimiento o la CURP)' using errcode = '22023';
  end if;

  -- Persona: con NSS se reutiliza; sin NSS es provisional y siempre nueva.
  if v_nss is not null then
    insert into public.pacientes as p
      (unidad_id, servicio_id, nss, agregado, curp, nombre_completo, sexo, fecha_nacimiento,
       alergias, sin_alergias_conocidas, tipo_sangre, telefono, provisional)
    values (v_unidad, v_servicio, v_nss, v_agregado, v_curp, trim(p_nombre_completo), v_sexo,
            v_nacimiento, coalesce(p_alergias, '{}'), coalesce(p_sin_alergias_conocidas, false),
            p_tipo_sangre, p_telefono, false)
    on conflict (unidad_id, nss, (coalesce(agregado, '')))
      where nss is not null and fusionado_en_id is null
      do nothing
    returning p.id into v_paciente;

    if v_paciente is null then
      select p.id, p.servicio_id into v_paciente, v_dueno from public.pacientes p
       where p.unidad_id = v_unidad and p.nss = v_nss
         and coalesce(p.agregado, '') = coalesce(v_agregado, '') and p.fusionado_en_id is null
         for update;
      -- Lo ya registrado manda; solo se completan huecos y se suman alergias nuevas. Solo si la
      -- persona es de este servicio: el cambio iría a la cadena de auditoría del servicio dueño,
      -- y una transacción que encadena en dos servicios puede trabarse con otra que lo hace al
      -- revés (bloqueo mutuo reproducido). La persona ajena se edita después por update directo.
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

  -- Candado sobre la persona: dos ingresos simultáneos se forman en fila y el segundo ve al primero.
  perform from public.pacientes where id = v_paciente for update;

  select * into v_e from public.estancias where paciente_id = v_paciente and egreso_en is null;
  if found then
    if v_e.servicio_id <> v_servicio then
      raise exception 'El paciente tiene una estancia activa en otro servicio' using errcode = 'P0001';
    end if;
    return jsonb_build_object('estancia_id', v_e.id, 'paciente_id', v_paciente,
      'resultado', 'ya_internado', 'reingreso_de_id', v_e.reingreso_de_id, 'reingreso_dias', v_e.reingreso_dias);
  end if;

  select e.id, e.egreso_en into v_previa
    from public.estancias e
   where e.paciente_id = v_paciente and e.servicio_id = v_servicio and e.egreso_en is not null
   order by e.egreso_en desc limit 1;
  if v_previa.id is not null then
    -- Sin hora explícita, el ingreso es "ahora"; si el egreso previo se confirmó mientras este
    -- envío esperaba el candado, now() (inicio de la transacción) quedaría antes que él.
    if p_ingreso_en is null and v_previa.egreso_en > v_ingreso then
      v_ingreso := v_previa.egreso_en;
    end if;
    if v_previa.egreso_en > v_ingreso then
      raise exception 'El ingreso es anterior al último egreso del paciente' using errcode = '22023';
    end if;
    v_dias := app.fecha_merida(v_ingreso) - app.fecha_merida(v_previa.egreso_en);
  end if;

  insert into public.estancias
    (unidad_id, servicio_id, paciente_id, clave_idempotencia, cama, origen, ingreso_en,
     edad_al_ingreso, diagnostico_cie10, diagnostico_texto, comorbilidades, anticoagulante,
     anticoagulante_detalle, grave, grave_motivo, reingreso_de_id, reingreso_dias)
  values
    (v_unidad, v_servicio, v_paciente, p_clave_idempotencia, nullif(trim(p_cama), ''), p_origen,
     v_ingreso, v_edad, app.normalizar_cie10(p_diagnostico_cie10), p_diagnostico_texto,
     coalesce(p_comorbilidades, '{}'), coalesce(p_anticoagulante, false), p_anticoagulante_detalle,
     coalesce(p_grave, false), p_grave_motivo, v_previa.id, v_dias)
  returning * into v_e;

  return jsonb_build_object('estancia_id', v_e.id, 'paciente_id', v_paciente,
    'resultado', 'creada', 'reingreso_de_id', v_e.reingreso_de_id, 'reingreso_dias', v_e.reingreso_dias);
end $$;

create or replace function app.fn_deshacer_egreso(p_estancia uuid, p_motivo text default null)
returns public.estancias
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_e public.estancias;
  v_despues boolean;
begin
  -- Orden de candados igual al del ingreso: primero la persona, luego la estancia. Al revés
  -- (estancia → persona) chocaba con un ingreso de la misma persona, que con la persona ya
  -- tomada espera la estancia anterior por la llave de reingreso (bloqueo mutuo reproducido).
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

-- Egreso (alta, defunción, traslado, alta voluntaria). Repetirlo con el mismo tipo no hace nada.
create or replace function app.fn_egresar(p_estancia uuid, p_tipo public.tipo_egreso)
returns public.estancias
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_e public.estancias;
begin
  if p_tipo is null then
    raise exception 'Falta el tipo de egreso' using errcode = '22023';
  end if;
  select * into v_e from public.estancias
   where id = p_estancia and servicio_id = v_servicio for update;
  if not found then
    raise exception 'Estancia no encontrada' using errcode = 'P0002';
  end if;
  if v_e.egreso_en is not null then
    if v_e.egreso_tipo = p_tipo then
      return v_e;
    end if;
    raise exception 'La estancia ya está egresada' using errcode = 'P0001';
  end if;
  -- greatest: un ingreso confirmado después de que empezó esta transacción no queda "después" del egreso.
  update public.estancias set egreso_en = greatest(now(), v_e.ingreso_en), egreso_tipo = p_tipo
   where id = p_estancia returning * into v_e;
  return v_e;
end $$;
