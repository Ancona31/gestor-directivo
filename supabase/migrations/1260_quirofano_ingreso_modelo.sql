-- 1260 · Quirófano: lo que guarda el ingreso automático tras la cirugía de consulta externa y la
-- anulación de un cierre (docs/especificacion/quirofano-dia.md §3 bis y §3 ter; Ángel, 23-dic).
--
-- cirugias (Quirófano):
--   lado                    el del diagnóstico, preguntado en la solicitud de consulta externa.
--   destino_tras_cirugia    a dónde fue de verdad: interna | casa | defuncion. `modalidad` se queda
--                           como lo que pidió la solicitud, para poder comparar.
--   ingreso_sale            cómo sale quien se interna (en evolución o prealta), para el reintento.
--   defuncion_en            la hora de la defunción en quirófano.
--   ingreso_resultado       cómo quedó su ingreso; los «falta_…» y «error» son «Falta ingresarlo».
--   ingreso_version         versión de la estancia al terminar de ingresarla: si cambió, Piso ya la tocó.
-- estancias (Piso): una columna nueva y nula, ingreso_de_cirugia_id: de qué cierre nació el ingreso.
--   No cambia el significado de ninguna otra.
-- cirugia_cierres_anulados: lo que decía cada cierre anulado, quién lo anuló, cuándo y por qué.

alter table public.cirugias
  add column lado public.lado_diagnostico,
  add column destino_tras_cirugia text
    constraint cirugias_destino_tras_cirugia_check check (destino_tras_cirugia in ('interna', 'casa', 'defuncion')),
  add column ingreso_sale public.salida_operado
    constraint cirugias_ingreso_sale_check check (ingreso_sale in ('prealta', 'en_evolucion')),
  add column defuncion_en timestamptz,
  add column ingreso_resultado text
    constraint cirugias_ingreso_resultado_check check (ingreso_resultado in
      ('creado', 'ligado', 'retirado', 'otro_servicio', 'ya_internado', 'egreso_posterior',
       'falta_tratante', 'falta_complemento', 'falta_dato', 'error')),
  add column ingreso_version integer,
  add constraint cirugias_destino_cerrada check (destino_tras_cirugia is null or estado = 'realizada'),
  add constraint cirugias_defuncion_hora check ((destino_tras_cirugia is not distinct from 'defuncion') = (defuncion_en is not null));

comment on column public.cirugias.lado is 'Lado del diagnóstico, preguntado en la solicitud de consulta externa (1260). Nulo = no lo admite o no se preguntó.';
comment on column public.cirugias.destino_tras_cirugia is 'A dónde fue el paciente al terminar (1260). Solo consulta externa sin internamiento previo.';
comment on column public.cirugias.ingreso_resultado is 'Cómo quedó su ingreso a Piso (1261). falta_tratante, falta_complemento, falta_dato y error = «Falta ingresarlo».';

create index cirugias_falta_ingresar on public.cirugias (servicio_id)
  where ingreso_resultado in ('falta_tratante', 'falta_complemento', 'falta_dato', 'error', 'otro_servicio');

alter table public.estancias
  add column ingreso_de_cirugia_id uuid,
  add constraint estancias_ingreso_de_cirugia_paciente
    foreign key (ingreso_de_cirugia_id, paciente_id) references public.cirugias (id, paciente_id),
  add constraint estancias_ingreso_de_cirugia_servicio
    foreign key (ingreso_de_cirugia_id, servicio_id) references public.cirugias (id, servicio_id);
create index estancias_ingreso_de_cirugia on public.estancias (ingreso_de_cirugia_id)
  where ingreso_de_cirugia_id is not null;
comment on column public.estancias.ingreso_de_cirugia_id is 'La cirugía de consulta externa de cuyo cierre nació este ingreso (1261). Nulo en los demás.';

-- ── Cierres anulados: nada se borra ───────────────────────────────────────────────────────────
create table public.cirugia_cierres_anulados (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades (id),
  servicio_id uuid not null,
  cirugia_id uuid not null,
  motivo text not null check (length(btrim(motivo)) between 3 and 300),
  -- Lo que decía el cierre (columnas de cirugias), para consultarlo.
  cierre jsonb not null check (jsonb_typeof(cierre) = 'object'),
  -- La clave del envío anulado: un reintento tardío de ese envío no vuelve a cerrar.
  cierre_clave uuid,
  estancia_id uuid,
  ingreso_retirado boolean not null default false,
  anulado_por uuid not null,
  anulado_en timestamptz not null default now(),
  foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id),
  foreign key (cirugia_id, servicio_id) references public.cirugias (id, servicio_id),
  foreign key (estancia_id, servicio_id) references public.estancias (id, servicio_id),
  foreign key (anulado_por, servicio_id) references public.personal (id, servicio_id),
  unique (servicio_id, cierre_clave)
);
create index cirugia_cierres_anulados_cirugia on public.cirugia_cierres_anulados (cirugia_id, servicio_id);
create index cirugia_cierres_anulados_estancia on public.cirugia_cierres_anulados (estancia_id, servicio_id)
  where estancia_id is not null;
create index cirugia_cierres_anulados_por on public.cirugia_cierres_anulados (anulado_por, servicio_id);

alter table public.cirugia_cierres_anulados enable row level security;
alter table public.cirugia_cierres_anulados force row level security;
revoke all on public.cirugia_cierres_anulados from public, anon, authenticated, service_role;
grant select on public.cirugia_cierres_anulados to authenticated;
create policy cirugia_cierres_anulados_leer on public.cirugia_cierres_anulados for select to authenticated
  using (servicio_id = (select app.servicio_id()) and (select app.ambito()) = any (array['jefe', 'personal']));

create trigger inmutable before update or delete on public.cirugia_cierres_anulados
  for each row execute function app.impedir_cambios();
create trigger auditar after insert or update or delete on public.cirugia_cierres_anulados
  for each row execute function auditoria.registrar(
    '{actualizado_en,auth_user_id,chat_id,codigo_hash,correo_destino,telegram_usuario,token_hash,variables,version}', '{id}');

-- Toda tabla con estancia avisa a las pantallas abiertas de ese paciente (0690).
create trigger en_vivo after insert on public.cirugia_cierres_anulados
  for each row execute function app.en_vivo_avisar('estancia_id');

-- ── La solicitud de consulta externa pregunta el lado ─────────────────────────────────────────
-- Recreada desde su última definición (1136): solo lo marcado «1260».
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

  -- 1260: el lado, si el diagnóstico lo admite (Ángel, 23-dic). Se pregunta: nunca se deduce del texto.
  if exists (select from public.cat_diagnosticos d where d.cie10 = v_cie10 and d.admite_lado) then
    if coalesce(p_cirugia ->> 'lado', '') not in ('derecho', 'izquierdo', 'bilateral', 'no_aplica') then
      raise exception 'Falta el lado del diagnóstico: derecho, izquierdo o bilateral' using errcode = '22023', hint = 'lado';
    end if;
    v_lado := (p_cirugia ->> 'lado')::public.lado_diagnostico;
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
end $function$
;
