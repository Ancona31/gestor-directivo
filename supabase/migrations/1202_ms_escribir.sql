-- 1202 · «Mi servicio» por bloques (S0): programar, mover, reordenar, desprogramar, duración y
-- reprogramar en la sala propia con el MISMO motor de la mesa (miservicio-decisiones.md §4, §6;
-- miservicio-plan.md §3.3).
--
-- Núcleo común con Piso. app.fn_programar (1138) tenía dentro las reglas de Piso y sus efectos; aquí
-- se separan en dos piezas internas que usan, sin copiarse, fn_programar y las RPC nuevas:
--   · app.programar_paciente(…): el paciente (cirugía de la cola o estancia de Piso), las reglas duras
--     de Piso (listo para programar y su juicio, «Sin protocolo completo» y laboratorios alterados con
--     confirmación, material pedido), el código y su complemento (solo de la cola de Piso y solo si
--     faltan), cirujano del servicio y sangre. Crea o completa la cirugía en cola. → lo que sigue.
--   · app.programar_efectos(p, …): lo que pasa al tener lugar (cirugía «programada» con su
--     programación vigente, cirujano, sangre y notas; material; preparar la cirugía en Piso;
--     programacion_cambios «programada»).
-- app.fn_programar se redefine con la MISMA firma y el mismo orden de reglas, errores, efectos y
-- respuesta: solo llama a las dos piezas donde antes tenía su cuerpo (las pruebas de 0900/1138 y la
-- de compatibilidad de 1203 lo demuestran).
--
-- Sala propia («Mi servicio»): nace 'programada', origen 'mi_servicio', hora_fija false, sin ciclo,
-- con espacio y colocada_en/por; la hora la da la cadena (mesa_revisar_destino, mesa_recalcular) con
-- la regla de oro diferida (mesa_diferir/mesa_terminar, que además ponen la marca app.mesa_escribe:
-- sin ella el disparador de 1150 la dejaría con hora fija). Fase de la colegiada: no aplica (programa
-- directo siempre, también en junta y tras el cierre). Los requisitos de la mesa (VPO/VPA/labs de una
-- externa vencida) NO bloquean: avisan. Lo programado por horas antes (hora_fija) no se mueve; al
-- moverlo o reordenarlo entra a la cadena (hora_fija := false).
--
-- Varias unidades: la sesión en la primera línea (app.ms_contexto → app.quirofano_exigir_servicio);
-- todo id se busca dentro de la unidad y del servicio de la sesión (uno de la vecina = no existe).

-- ── 1. El núcleo común (interno) ────────────────────────────────────────────────────────────────
-- → {cirugia_id, estancia_id, cirujano, paquetes, tipo, falta ('procedimiento' | 'diagnostico' | null)}
create or replace function app.programar_paciente(p_servicio uuid, p_unidad uuid, p_quien uuid, p_cirugia uuid,
                                                  p_estancia uuid, p_cirujano uuid, p_sangre jsonb,
                                                  p_sin_protocolo boolean, p_pedir_codigo boolean,
                                                  p_procedimiento_cie9 text, p_procedimiento_texto text,
                                                  p_diagnostico_cie10 text, p_diagnostico_texto text)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  e public.estancias;
  c public.cirugias;
  j jsonb;
  v_mat jsonb;
  v_cirujano uuid;
  v_paquetes smallint;
  v_tipo text;
  v_op jsonb;
  v_dx jsonb;
  v_falta text;
begin
  -- El paciente: de Piso (estancia) o una cirugía en cola (consulta externa, o de Piso ya creada).
  if p_cirugia is not null then
    select * into c from public.cirugias x
     where x.id = p_cirugia and x.servicio_id = p_servicio and x.unidad_id = p_unidad for update;
    if c.id is null then
      raise exception 'Cirugía no encontrada' using errcode = 'P0002';
    end if;
    if c.estado <> 'en_cola' then
      raise exception 'Esa cirugía ya tiene fecha o ya no está en la cola' using errcode = 'P0001', hint = 'estado';
    end if;
    if c.estancia_id is not null then
      p_estancia := c.estancia_id;
    end if;
  end if;
  if p_estancia is not null then
    select * into e from public.estancias x
     where x.id = p_estancia and x.servicio_id = p_servicio and x.egreso_en is null and x.invalidada_en is null
     for update;
    if e.id is null then
      raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
    end if;
    if exists (select from public.cirugias x where x.estancia_id = e.id and x.servicio_id = p_servicio
                                               and x.estado = 'programada') then
      raise exception 'Ya está programado' using errcode = 'P0001', hint = 'estado';
    end if;
    -- Reglas del 6-dic: bloquea lo que falta o vence, «no apto», grave y las detenciones; los
    -- avisos no. La única salida es el camino 2 (Programar sin protocolo / de urgencia, en Piso).
    j := app.protocolo_juicio(e, app.semaforo_prequirurgico(e));
    if e.estado <> 'listo_para_programar' or not coalesce((j ->> 'listo')::boolean, false) then
      raise exception 'Todavía no está listo para programar: %',
        coalesce((select string_agg(m2 ->> 'texto', '; ' order by o)
                    from jsonb_array_elements(j -> 'motivos') with ordinality x (m2, o)), 'revisa su protocolo')
        using errcode = 'P0001', hint = 'protocolo';
    end if;
    if j ? 'sin_protocolo_completo' and not coalesce(p_sin_protocolo, false) then
      raise exception 'Está marcado «Sin protocolo completo»: confirma que lo programas así'
        using errcode = 'P0001', hint = 'sin_protocolo';
    end if;
    -- Piso 0960: «Programar de todos modos» con laboratorios alterados.
    if j ? 'labs_alterados' and not coalesce(p_sin_protocolo, false) then
      raise exception 'Tiene laboratorios alterados («Programar de todos modos»): confirma que lo programas así'
        using errcode = 'P0001', hint = 'labs_alterados';
    end if;
    v_mat := app.material_de_estancia(e);
    if (v_mat ->> 'requiere')::boolean and not (v_mat ->> 'solicitado')::boolean then
      raise exception 'Falta pedir el material' using errcode = 'P0001', hint = 'material';
    end if;
    if c.id is null then
      select * into c from public.cirugias x
       where x.estancia_id = e.id and x.servicio_id = p_servicio and x.estado = 'en_cola'
       order by x.creado_en, x.id limit 1 for update;
    end if;
    -- 1138: el código y su complemento, solo si le faltan (lo que llegue de más se ignora).
    if p_pedir_codigo then
      if (c.id is null or c.procedimiento_planeado_cie9 is null) then
        if nullif(btrim(coalesce(p_procedimiento_cie9, '')), '') is not null then
          v_op := app.operacion_capturada(p_procedimiento_cie9, p_procedimiento_texto);
        else
          v_falta := 'procedimiento';
        end if;
      end if;
      if coalesce(c.diagnostico_cie10, e.diagnostico_cie10) is null then
        if nullif(btrim(coalesce(p_diagnostico_cie10, '')), '') is not null then
          v_dx := app.diagnostico_capturado(p_diagnostico_cie10, p_diagnostico_texto);
        else
          v_falta := coalesce(v_falta, 'diagnostico');
        end if;
      end if;
    end if;
    if c.id is null then
      insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, solicitante_id,
                                   diagnostico_cie10, diagnostico_texto, procedimiento_planeado_cie9,
                                   procedimiento_planeado_texto, requiere_material, modalidad)
      values (e.unidad_id, p_servicio, e.paciente_id, e.id, 'piso', p_quien,
              coalesce(v_dx ->> 'codigo', e.diagnostico_cie10),
              case when v_dx is not null then v_dx ->> 'texto' else left(e.diagnostico_texto, 500) end,
              v_op ->> 'codigo',
              case when v_op is not null then v_op ->> 'texto'
                   else left(nullif(btrim(e.tratamiento_requerido), ''), 300) end,
              (v_mat ->> 'requiere')::boolean, 'hospitalizacion')
      returning * into c;
    elsif p_pedir_codigo and (v_op is not null or v_dx is not null
                              or (c.diagnostico_cie10 is null and e.diagnostico_cie10 is not null)) then
      -- La que estaba en cola (desprogramada) sin código: se completa; el diagnóstico de la
      -- estancia, si la cirugía no lo tenía.
      update public.cirugias x
         set procedimiento_planeado_cie9 = coalesce(v_op ->> 'codigo', x.procedimiento_planeado_cie9),
             procedimiento_planeado_texto = case when v_op is not null then v_op ->> 'texto'
                                                 else x.procedimiento_planeado_texto end,
             diagnostico_cie10 = coalesce(x.diagnostico_cie10, v_dx ->> 'codigo', e.diagnostico_cie10),
             diagnostico_texto = case when x.diagnostico_cie10 is not null then x.diagnostico_texto
                                      when v_dx is not null then v_dx ->> 'texto'
                                      else left(e.diagnostico_texto, 500) end
       where x.id = c.id
      returning * into c;
    end if;
  else
    -- Consulta externa: el material al menos solicitado si lo requiere.
    if c.requiere_material and not exists (select from public.solicitudes_material x
                                            where x.servicio_id = p_servicio and x.cirugia_id = c.id
                                              and x.anulada_en is null) then
      raise exception 'Falta pedir el material' using errcode = 'P0001', hint = 'material';
    end if;
  end if;

  -- Cirujano (de fábrica, el tratante), del servicio.
  v_cirujano := coalesce(p_cirujano, c.cirujano_id, e.medico_tratante_id);
  if v_cirujano is not null and not exists (select from public.personal x
                                             where x.id = v_cirujano and x.servicio_id = p_servicio and x.activo) then
    raise exception 'Ese cirujano no es del servicio' using errcode = '22023';
  end if;
  -- Sangre: paquetes y tipo (precargado del expediente; si no hay, «sin tipificar»).
  if p_sangre is not null and jsonb_typeof(p_sangre) = 'object' and coalesce(p_sangre ->> 'paquetes', '') <> '' then
    v_paquetes := (p_sangre ->> 'paquetes')::smallint;
    v_tipo := coalesce(nullif(p_sangre ->> 'tipo', ''),
                       (select pa.tipo_sangre from public.pacientes pa where pa.id = c.paciente_id), 'sin_tipificar');
    if v_paquetes not between 1 and 10
       or v_tipo not in ('O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'sin_tipificar') then
      raise exception 'Revisa los paquetes de sangre (1 a 10) y el tipo' using errcode = '22023', hint = 'sangre';
    end if;
  end if;
  return jsonb_build_object('cirugia_id', c.id, 'estancia_id', e.id, 'cirujano', v_cirujano,
                            'paquetes', v_paquetes, 'tipo', v_tipo, 'falta', v_falta);
end $$;
revoke all on function app.programar_paciente(uuid, uuid, uuid, uuid, uuid, uuid, jsonb, boolean, boolean, text, text,
                                              text, text)
  from public, anon, authenticated, service_role;

-- «Sin código no se programa» (la hoja lo pide antes de dar fecha). 1138.
create or replace function app.programar_exigir_codigo(p_falta text) returns void
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
begin
  if p_falta = 'procedimiento' then
    raise exception 'Falta la operación: búscala en el catálogo CIE-9 y escribe su complemento'
      using errcode = '22023', hint = 'procedimiento';
  elsif p_falta = 'diagnostico' then
    raise exception 'Falta el diagnóstico: búscalo en el catálogo CIE-10 y escribe su complemento'
      using errcode = '22023', hint = 'diagnostico';
  end if;
end $$;
revoke all on function app.programar_exigir_codigo(text) from public, anon, authenticated, service_role;

-- Los efectos de tener lugar. p_d: lo que devolvió app.programar_paciente. → el material (o vacío).
create or replace function app.programar_efectos(p public.programaciones_quirofano, p_d jsonb, p_notas text,
                                                 p_quien uuid, p_lote uuid)
returns public.solicitudes_material
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c public.cirugias;
  m public.solicitudes_material;
begin
  update public.cirugias
     set estado = 'programada', programacion_actual_id = p.id, cirujano_id = (p_d ->> 'cirujano')::uuid,
         sangre_paquetes = (p_d ->> 'paquetes')::smallint, sangre_tipo = p_d ->> 'tipo', notas = coalesce(p_notas, notas)
   where id = (p_d ->> 'cirugia_id')::uuid
  returning * into c;
  m := app.quirofano_material_de_cirugia(c, true);
  if p_d ->> 'estancia_id' is not null then
    perform app.preparar_cirugia_interna(c.id, p.fecha);
  end if;
  insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues, lote, por)
  values (p.unidad_id, p.servicio_id, p.id, 'programada', null, app.programacion_foto(p), p_lote, p_quien);
  return m;
end $$;
revoke all on function app.programar_efectos(public.programaciones_quirofano, jsonb, text, uuid, uuid)
  from public, anon, authenticated, service_role;

-- ── 2. app.fn_programar (1138), misma firma y mismo comportamiento, sobre el núcleo común ────────
create or replace function app.fn_programar(p_cirugia uuid, p_estancia uuid, p_sala uuid, p_inicio timestamptz,
                                            p_duracion_min integer, p_cirujano uuid default null,
                                            p_sangre jsonb default null, p_notas text default null,
                                            p_sin_protocolo boolean default false, p_clave uuid default null,
                                            p_procedimiento_cie9 text default null, p_procedimiento_texto text default null,
                                            p_diagnostico_cie10 text default null, p_diagnostico_texto text default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_quirofano();
  v_quien uuid := app.personal_actual();
  v_propio uuid;
  p public.programaciones_quirofano;
  m public.solicitudes_material;
  d jsonb;
  v_lugar jsonb;
  v_fin timestamptz;
  v_notas text := nullif(btrim(coalesce(p_notas, '')), '');
  v_avisos jsonb;
  v_lote uuid := gen_random_uuid();
begin
  v_propio := app.quirofano_exigir_programar(v_unidad);
  if p_clave is not null then
    select * into p from public.programaciones_quirofano x where x.servicio_id = v_servicio and x.clave_idempotencia = p_clave;
    if p.id is not null then
      return jsonb_build_object('programacion_id', p.id, 'cirugia_id', p.cirugia_id, 'repetido', true,
                                'estado', p.estado, 'fecha', p.fecha, 'version', p.version, 'avisos', '[]'::jsonb,
                                'nombre', app.nombre_de_programacion(p));
    end if;
  end if;
  if num_nonnulls(p_cirugia, p_estancia) <> 1 then
    raise exception 'Elige al paciente' using errcode = '22023';
  end if;
  if p_duracion_min is null or p_duracion_min < 10 or p_duracion_min > 960 then
    raise exception 'Pon la duración de la cirugía (de 10 minutos a 16 horas)' using errcode = '22023', hint = 'duracion';
  end if;
  if length(coalesce(v_notas, '')) > 500 then
    raise exception 'Las notas caben en 500 letras' using errcode = '22023';
  end if;
  v_fin := p_inicio + make_interval(mins => p_duracion_min);

  -- 1202: el paciente, las reglas de Piso, el código, el cirujano y la sangre (núcleo común).
  d := app.programar_paciente(v_servicio, v_unidad, v_quien, p_cirugia, p_estancia, p_cirujano, p_sangre,
                              p_sin_protocolo, p_estancia is not null, p_procedimiento_cie9, p_procedimiento_texto,
                              p_diagnostico_cie10, p_diagnostico_texto);

  -- El lugar y la regla de oro.
  v_lugar := app.quirofano_lugar(v_unidad, p_sala, p_inicio, v_propio, d ->> 'estancia_id' is not null);
  perform app.quirofano_candados(array[p_sala || '/' || (v_lugar ->> 'fecha')]);
  if not app.quirofano_libre(p_sala, p_inicio, v_fin, null) then
    raise exception 'No alcanza el tiempo quirúrgico para esta cirugía' using errcode = 'P0001', hint = 'no_alcanza';
  end if;
  -- 1138: sin código no se programa (la hoja lo pide antes de dar fecha).
  perform app.programar_exigir_codigo(d ->> 'falta');
  begin
    insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno,
                                                 inicio, fin, cirugia_id, estado, programada_por, clave_idempotencia,
                                                 ciclo_id)
    values (v_unidad, v_servicio, v_propio, p_sala, (v_lugar ->> 'fecha')::date,
            (v_lugar ->> 'turno')::public.turno_quirurgico, p_inicio, v_fin, (d ->> 'cirugia_id')::uuid,
            (v_lugar ->> 'estado')::public.estado_programacion, v_quien, p_clave,
            (v_lugar ->> 'ciclo_id')::uuid)
    returning * into p;
  exception when exclusion_violation then
    raise exception 'Ese horario se acaba de ocupar' using errcode = 'P0001', hint = 'ocupado';
  end;
  -- 1202: los efectos (cirugía programada, material, preparar en Piso, historial).
  m := app.programar_efectos(p, d, v_notas, v_quien, v_lote);

  v_avisos := app.quirofano_avisos(v_unidad, p_sala, v_lugar, p_inicio, v_fin, array[p.id])
              || app.quirofano_aviso_cirujano(v_servicio, (d ->> 'cirujano')::uuid, p.fecha)
              || app.quirofano_aviso_vigencia((d ->> 'cirugia_id')::uuid, p.fecha)
              || case when m.id is not null and m.estado <> 'confirmado'
                      then jsonb_build_array(jsonb_build_object('clave', 'material_sin_confirmar', 'texto',
                             'El material (' || m.nombre || ') aún no está confirmado.'))
                      else '[]'::jsonb end;
  return jsonb_build_object('programacion_id', p.id, 'cirugia_id', (d ->> 'cirugia_id')::uuid, 'repetido', false,
                            'estado', p.estado, 'fecha', p.fecha, 'turno', p.turno, 'version', p.version, 'lote', v_lote,
                            'avisos', v_avisos, 'nombre', app.nombre_de_programacion(p),
                            'estado_paciente', (select x.estado from public.estancias x
                                                 where x.id = (d ->> 'estancia_id')::uuid));
end $$;
revoke all on function app.fn_programar(uuid, uuid, uuid, timestamptz, integer, uuid, jsonb, text, boolean, uuid,
                                        text, text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_programar(uuid, uuid, uuid, timestamptz, integer, uuid, jsonb, text, boolean, uuid,
                                           text, text, text, text)
  to authenticated;

-- ── 3. Piezas de «Mi servicio» (internas) ───────────────────────────────────────────────────────
-- La sesión de «Mi servicio»: {unidad, servicio (Argus), sh (servicio del hospital propio),
-- personal_id, puede (jefe o suplente con servicio en el quirófano)}. No exige la colegiada.
create or replace function app.ms_contexto() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.quirofano_exigir_servicio();
  v_unidad uuid := app.unidad_quirofano();
  v_sh uuid := app.servicio_hospital_propio();
begin
  return jsonb_build_object('unidad', v_unidad, 'servicio', v_servicio, 'sh', v_sh,
                            'personal_id', app.personal_actual(),
                            'puede', coalesce(app.es_jefe(), false) and v_sh is not null);
end $$;
revoke all on function app.ms_contexto() from public, anon, authenticated, service_role;

create or replace function app.ms_exigir_programar(c jsonb) returns void
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if not coalesce(app.es_jefe(), false) then
    raise exception 'Solo el jefe del servicio y su suplente programan' using errcode = '42501';
  end if;
  if c ->> 'sh' is null then
    raise exception 'Tu servicio todavía no está en el quirófano del hospital: pídelo en Configuración'
      using errcode = 'P0001', hint = 'sin_servicio_hospital';
  end if;
  if not coalesce((c ->> 'puede')::boolean, false) then
    raise exception 'Solo el jefe del servicio y su suplente programan' using errcode = '42501';
  end if;
end $$;
revoke all on function app.ms_exigir_programar(jsonb) from public, anon, authenticated, service_role;

-- El destino: sala propia del servicio de la sesión, que abre ese turno, de hoy en adelante.
-- → mesa_turno_abierto del destino. Errores (hint): no_propia, cerrada, pasado.
create or replace function app.ms_validar_destino(c jsonb, p_sala uuid, p_fecha date, p_turno public.turno_quirurgico)
returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := (c ->> 'unidad')::uuid;
  ab jsonb;
begin
  if p_sala is null or p_fecha is null or p_turno is null then
    raise exception 'Elige el lugar' using errcode = '22023', hint = 'lugar';
  end if;
  if not exists (select from public.salas s where s.id = p_sala and s.unidad_id = v_unidad and s.quitada_en is null) then
    raise exception 'Sala no encontrada' using errcode = 'P0002';
  end if;
  if app.sala_propia_de(v_unidad, p_sala) is distinct from (c ->> 'sh')::uuid then
    raise exception 'Esa sala no es propia de tu servicio: se reparte en la mesa de la colegiada'
      using errcode = 'P0001', hint = 'no_propia';
  end if;
  if p_fecha < app.hoy_de_la_unidad(v_unidad) then
    raise exception 'Esa fecha ya pasó' using errcode = 'P0001', hint = 'pasado';
  end if;
  ab := app.mesa_turno_abierto(v_unidad, p_sala, p_fecha, p_turno);
  if not coalesce((ab ->> 'abierto')::boolean, false) then
    raise exception '%', case ab ->> 'asignacion' when 'cerrada' then 'Sala cerrada ese día' else 'La sala no opera en ese turno' end
      using errcode = 'P0001', hint = 'cerrada';
  end if;
  return ab;
end $$;
revoke all on function app.ms_validar_destino(jsonb, uuid, date, public.turno_quirurgico) from public, anon, authenticated, service_role;

-- El festivo de esa fecha (nombre) o nulo.
create or replace function app.ms_festivo(p_unidad uuid, p_fecha date) returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select min(f.nombre) from app.festivos_de_unidad(p_unidad, p_fecha, p_fecha) f
$$;
revoke all on function app.ms_festivo(uuid, date) from public, anon, authenticated, service_role;

-- Festivo: se puede, pero se confirma una vez (hint festivo). → aviso (o vacío).
create or replace function app.ms_exigir_festivo(p_unidad uuid, p_fecha date, p_ok boolean) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_nombre text := app.ms_festivo(p_unidad, p_fecha);
begin
  if v_nombre is null then
    return '[]'::jsonb;
  end if;
  if not coalesce(p_ok, false) then
    raise exception 'Es %: se puede, pero confírmalo', v_nombre using errcode = 'P0001', hint = 'festivo';
  end if;
  return jsonb_build_array(jsonb_build_object('clave', 'festivo', 'texto', 'Es ' || v_nombre || '.'));
end $$;
revoke all on function app.ms_exigir_festivo(uuid, date, boolean) from public, anon, authenticated, service_role;

-- Duración sugerida en «Mi servicio»: la guardada, la del catálogo del servicio o el tiempo de sala
-- de fábrica de la unidad (no 120 fijo).
create or replace function app.ms_duracion_sugerida(p_unidad uuid, p_ref_tipo text, p_ref_id uuid) returns integer
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v integer;
  c public.cirugias;
begin
  select d.duracion_min into v from public.mesa_cirugia_datos d
   where d.unidad_id = p_unidad and d.ref_tipo = p_ref_tipo and d.ref_id = p_ref_id;
  if v is not null then
    return v;
  end if;
  if p_ref_tipo = 'estancia' then
    select * into c from public.cirugias x
     where x.estancia_id = p_ref_id and x.unidad_id = p_unidad and x.estado in ('en_cola', 'programada', 'suspendida')
     order by x.creado_en desc limit 1;
  else
    select * into c from public.cirugias x where x.id = p_ref_id and x.unidad_id = p_unidad;
  end if;
  if c.id is not null then
    select k.duracion_estimada_min into v from public.cat_procedimientos k
     where k.servicio_id = c.servicio_id and (k.id = c.procedimiento_planeado_id
                                              or (c.procedimiento_planeado_id is null and k.cie9mc = c.procedimiento_planeado_cie9))
       and k.duracion_estimada_min between 10 and 960
     order by k.id = c.procedimiento_planeado_id desc limit 1;
  end if;
  return coalesce(v, app.ms_tiempo_sala(p_unidad));
end $$;
revoke all on function app.ms_duracion_sugerida(uuid, text, uuid) from public, anon, authenticated, service_role;

-- Subida a la cola (§10): Piso, la última vez que la estancia quedó «listo para programar» (o su
-- ingreso); consulta externa, cuando entró a la cola; suspendida, su suspensión; pendiente de la
-- colegiada, su creación.
create or replace function app.ms_subida(p_ref_tipo text, p_ref_id uuid) returns timestamptz
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  c public.cirugias;
  v timestamptz;
begin
  if p_ref_tipo = 'pendiente' then
    return (select x.creado_en from public.colegiada_pendientes x where x.id = p_ref_id and x.unidad_id = v_unidad);
  end if;
  if p_ref_tipo = 'cirugia' then
    select * into c from public.cirugias x where x.id = p_ref_id and x.unidad_id = v_unidad;
    if c.id is null then
      return null;
    end if;
    if c.estado = 'suspendida' then
      select s.registrada_en into v from public.cirugia_suspensiones s
       where s.servicio_id = c.servicio_id and s.cirugia_id = c.id and s.tipo = 'suspendida' and s.anulada_en is null
       order by s.registrada_en desc limit 1;
      if v is not null then
        return v;
      end if;
    end if;
    if c.estancia_id is null then
      return coalesce(c.solicitada_en, c.creado_en);
    end if;
    p_ref_id := c.estancia_id;
  end if;
  select max(x.desde) into v from public.estancia_estados x
   where x.estancia_id = p_ref_id and x.unidad_id = v_unidad and x.estado = 'listo_para_programar';
  return coalesce(v, (select e.ingreso_en from public.estancias e where e.id = p_ref_id and e.unidad_id = v_unidad));
end $$;
revoke all on function app.ms_subida(text, uuid) from public, anon, authenticated, service_role;

-- La respuesta de las RPC de «Mi servicio»: la de la mesa + cirugía y estado del paciente.
create or replace function app.ms_respuesta(p public.programaciones_quirofano, p_avisos jsonb, p_repetido boolean)
returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select app.mesa_respuesta(p, p_avisos)
         || jsonb_build_object('cirugia_id', p.cirugia_id, 'repetido', coalesce(p_repetido, false),
                               'colocada_en', p.colocada_en, 'hora_fija', p.hora_fija,
                               'estado_paciente', (select e.estado from public.cirugias c
                                                     join public.estancias e on e.id = c.estancia_id
                                                    where c.id = p.cirugia_id))
$$;
revoke all on function app.ms_respuesta(public.programaciones_quirofano, jsonb, boolean)
  from public, anon, authenticated, service_role;

-- Crea la programación en la sala propia (núcleo común de Piso + lugar de la cadena). Llamar entre
-- mesa_diferir y mesa_terminar, con el destino ya revisado. p_codigos: {procedimiento_cie9,
-- procedimiento_texto, diagnostico_cie10, diagnostico_texto}. → la programación.
create or replace function app.ms_crear_programacion(c jsonb, p_ref_tipo text, p_ref_id uuid, p_sala uuid, p_fecha date,
                                                     p_turno public.turno_quirurgico, p_espacio integer,
                                                     p_completo boolean, p_inicio timestamptz, p_fin timestamptz,
                                                     p_cirujano uuid, p_sangre jsonb, p_notas text,
                                                     p_sin_protocolo boolean, p_codigos jsonb, p_clave uuid)
returns public.programaciones_quirofano
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_servicio uuid := (c ->> 'servicio')::uuid;
  v_quien uuid := (c ->> 'personal_id')::uuid;
  v_notas text := nullif(btrim(coalesce(p_notas, '')), '');
  d jsonb;
  p public.programaciones_quirofano;
begin
  if length(coalesce(v_notas, '')) > 500 then
    raise exception 'Las notas caben en 500 letras' using errcode = '22023';
  end if;
  d := app.programar_paciente(v_servicio, v_unidad, v_quien,
                              case when p_ref_tipo = 'cirugia' then p_ref_id end,
                              case when p_ref_tipo = 'estancia' then p_ref_id end,
                              p_cirujano, p_sangre, p_sin_protocolo, p_ref_tipo = 'estancia',
                              p_codigos ->> 'procedimiento_cie9', p_codigos ->> 'procedimiento_texto',
                              p_codigos ->> 'diagnostico_cie10', p_codigos ->> 'diagnostico_texto');
  perform app.programar_exigir_codigo(d ->> 'falta');
  begin
    insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno,
                                                 inicio, fin, cirugia_id, estado, programada_por, clave_idempotencia,
                                                 ciclo_id, espacio, turno_completo, hora_fija, origen, colocada_en,
                                                 colocada_por)
    values (v_unidad, v_servicio, (c ->> 'sh')::uuid, p_sala, p_fecha, p_turno, p_inicio, p_fin,
            (d ->> 'cirugia_id')::uuid, 'programada', v_quien, p_clave, null, p_espacio, coalesce(p_completo, false),
            false, 'mi_servicio', now(), v_quien)
    returning * into p;
  exception when unique_violation then
    raise exception 'Ese espacio se acaba de ocupar' using errcode = 'P0001', hint = 'ocupado';
  end;
  perform app.programar_efectos(p, d, v_notas, v_quien, gen_random_uuid());
  return p;
end $$;
revoke all on function app.ms_crear_programacion(jsonb, text, uuid, uuid, date, public.turno_quirurgico, integer, boolean,
                                                 timestamptz, timestamptz, uuid, jsonb, text, boolean, jsonb, uuid)
  from public, anon, authenticated, service_role;

-- Toma una programación del servicio de la sesión en SU sala propia (con candado y versión).
create or replace function app.ms_tomar(c jsonb, p_programacion uuid, p_version integer)
returns public.programaciones_quirofano
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.programaciones_quirofano;
begin
  select * into p from public.programaciones_quirofano x
   where x.id = p_programacion and x.unidad_id = (c ->> 'unidad')::uuid and x.servicio_id = (c ->> 'servicio')::uuid
     and x.cirugia_id is not null
     for update;
  if p.id is null then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  if p_version is not null and p.version <> p_version then
    raise exception 'La cirugía cambió mientras la movías; vuelve a cargar' using errcode = '40001', hint = 'conflicto_version';
  end if;
  if p.liberada_en is not null then
    raise exception 'Esa cirugía ya no está programada' using errcode = 'P0001', hint = 'liberada';
  end if;
  if not exists (select from public.cirugias x where x.id = p.cirugia_id and x.estado = 'programada') then
    raise exception 'Esa cirugía ya no se mueve' using errcode = 'P0001', hint = 'estado';
  end if;
  if app.sala_propia_de(p.unidad_id, p.sala_id) is distinct from (c ->> 'sh')::uuid then
    raise exception 'Esa cirugía está en la colegiada: se cambia en la mesa' using errcode = 'P0001', hint = 'no_propia';
  end if;
  return p;
end $$;
revoke all on function app.ms_tomar(jsonb, uuid, integer) from public, anon, authenticated, service_role;

-- ── 4. Programar ────────────────────────────────────────────────────────────────────────────────
-- p_ref_tipo: 'estancia' (cola de Piso) | 'cirugia' (externa o suspendida en cola).
-- → mesa_respuesta + {cirugia_id, repetido, colocada_en, hora_fija, estado_paciente, avisos[]}
create or replace function app.fn_ms_programar(p_ref_tipo text, p_ref_id uuid, p_sala uuid, p_fecha date,
                                               p_turno public.turno_quirurgico, p_espacio smallint,
                                               p_completo boolean default false, p_duracion_min integer default null,
                                               p_cirujano uuid default null, p_sangre jsonb default null,
                                               p_notas text default null, p_sin_protocolo boolean default false,
                                               p_festivo_ok boolean default false, p_codigos jsonb default null,
                                               p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.ms_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_servicio uuid := (c ->> 'servicio')::uuid;
  v_quien uuid := (c ->> 'personal_id')::uuid;
  v_sh uuid := (c ->> 'sh')::uuid;
  r jsonb;
  pr jsonb;
  dst jsonb;
  v_dur integer;
  v_avisos jsonb := '[]'::jsonb;
  v_pres public.mesa_prestamos;
  p public.programaciones_quirofano;
  m public.solicitudes_material;
begin
  perform app.ms_exigir_programar(c);
  if p_clave is not null then
    select * into p from public.programaciones_quirofano x
     where x.unidad_id = v_unidad and x.servicio_id = v_servicio and x.clave_idempotencia = p_clave;
    if p.id is not null then
      return app.ms_respuesta(p, '[]'::jsonb, true);
    end if;
  end if;
  if p_ref_tipo is null or p_ref_tipo not in ('estancia', 'cirugia') or p_ref_id is null then
    raise exception 'Elige la cirugía' using errcode = '22023', hint = 'ref';
  end if;
  if p_codigos is not null and jsonb_typeof(p_codigos) <> 'object' then
    raise exception 'Revisa el código de la operación' using errcode = '22023', hint = 'procedimiento';
  end if;
  perform app.ms_validar_destino(c, p_sala, p_fecha, p_turno);
  v_avisos := v_avisos || app.ms_exigir_festivo(v_unidad, p_fecha, p_festivo_ok);
  r := app.mesa_ref_normal(v_unidad, p_ref_tipo, p_ref_id);
  -- Requisitos de la mesa (VPO/VPA/labs): avisan, no bloquean (las reglas duras de Piso, sí).
  pr := app.mesa_protocolo(v_unidad, r ->> 'tipo', (r ->> 'id')::uuid);
  v_dur := coalesce(p_duracion_min, app.ms_duracion_sugerida(v_unidad, r ->> 'tipo', (r ->> 'id')::uuid));
  perform app.mesa_bloquear_turno(p_sala, p_fecha);
  v_pres := app.ms_prestamo_en(v_unidad, p_sala, p_fecha, p_turno, case when coalesce(p_completo, false) then 1 else p_espacio end);
  if v_pres.id is not null then
    raise exception 'Ese espacio está prestado: recupéralo antes de programar ahí' using errcode = 'P0001', hint = 'prestado';
  end if;
  dst := app.mesa_revisar_destino(v_unidad, p_sala, p_fecha, p_turno, p_espacio, p_completo, v_dur, null, false, false);
  perform app.mesa_diferir();
  p := app.ms_crear_programacion(c, p_ref_tipo, p_ref_id, p_sala, p_fecha, p_turno, (dst ->> 'espacio')::integer,
                                 coalesce(p_completo, false),
                                 app.instante_en_unidad(v_unidad, p_fecha, (dst ->> 'inicio_min')::integer),
                                 app.instante_en_unidad(v_unidad, p_fecha, (dst ->> 'fin_min')::integer),
                                 p_cirujano, p_sangre, p_notas, p_sin_protocolo, p_codigos, p_clave);
  -- La duración que se usó queda como la preferida (igual que la mesa).
  insert into public.mesa_cirugia_datos (unidad_id, servicio_id, ref_tipo, ref_id, servicio_hospital_id, duracion_min,
                                         actualizado_por)
  values (v_unidad, v_servicio, r ->> 'tipo', (r ->> 'id')::uuid, v_sh, v_dur, v_quien)
  on conflict (unidad_id, ref_tipo, ref_id) do update set duracion_min = excluded.duracion_min
   where public.mesa_cirugia_datos.duracion_min is distinct from excluded.duracion_min;
  perform app.mesa_recalcular(v_unidad, p_sala, p_fecha, p_turno, v_quien);
  perform app.mesa_terminar();
  select * into p from public.programaciones_quirofano x where x.id = p.id;
  perform app.mesa_registrar(v_unidad, null, 'programado_ms', p.id, null, v_sh, null,
                             app.mesa_lugar_texto(v_unidad, p_sala, p_fecha, p_turno), v_quien);
  if coalesce((pr ->> 'existe')::boolean, false) and not coalesce((pr ->> 'completo')::boolean, true)
     and r ->> 'tipo' <> 'estancia' then
    v_avisos := v_avisos || jsonb_build_object('clave', 'protocolo_incompleto', 'texto',
                  'Protocolo incompleto: falta ' || (select string_agg(x, ', ') from jsonb_array_elements_text(pr -> 'falta') x)
                  || '. En tu sala propia queda programada con este aviso; para apartar en la colegiada sí se exige completo.');
  end if;
  select * into m from public.solicitudes_material x
   where x.servicio_id = v_servicio and x.cirugia_id = p.cirugia_id and x.anulada_en is null
   order by x.creado_en desc limit 1;
  v_avisos := v_avisos
              || app.quirofano_aviso_cirujano(v_servicio, (select x.cirujano_id from public.cirugias x where x.id = p.cirugia_id), p.fecha)
              || app.quirofano_aviso_vigencia(p.cirugia_id, p.fecha)
              || case when m.id is not null and m.estado <> 'confirmado'
                      then jsonb_build_array(jsonb_build_object('clave', 'material_sin_confirmar', 'texto',
                             'El material (' || m.nombre || ') aún no está confirmado.'))
                      else '[]'::jsonb end;
  return app.ms_respuesta(p, v_avisos, false);
end $$;

-- ── 5. Mover (otro espacio, turno, día o sala propia) ───────────────────────────────────────────
create or replace function app.fn_ms_mover(p_programacion uuid, p_version integer, p_sala uuid, p_fecha date,
                                           p_turno public.turno_quirurgico, p_espacio smallint,
                                           p_completo boolean default false, p_festivo_ok boolean default false)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.ms_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_quien uuid := (c ->> 'personal_id')::uuid;
  p public.programaciones_quirofano;
  antes public.programaciones_quirofano;
  dst jsonb;
  v_avisos jsonb := '[]'::jsonb;
  v_lote uuid := gen_random_uuid();
  v_pres public.mesa_prestamos;
begin
  perform app.ms_exigir_programar(c);
  p := app.ms_tomar(c, p_programacion, p_version);
  antes := p;
  if p.fecha < app.hoy_de_la_unidad(v_unidad) then
    raise exception 'Esa cirugía ya pasó: no se mueve' using errcode = 'P0001', hint = 'pasado';
  end if;
  perform app.ms_validar_destino(c, p_sala, p_fecha, p_turno);
  if (p.sala_id, p.fecha, p.turno, p.espacio, p.turno_completo)
     is not distinct from (p_sala, p_fecha, p_turno, case when coalesce(p_completo, false) then 1 else p_espacio end,
                           coalesce(p_completo, false)) then
    return app.ms_respuesta(p, '[]'::jsonb, true);
  end if;
  if p.fecha <> p_fecha then
    v_avisos := v_avisos || app.ms_exigir_festivo(v_unidad, p_fecha, p_festivo_ok);
  end if;
  perform app.mesa_bloquear_turno(p.sala_id, p.fecha, p_sala, p_fecha);
  v_pres := app.ms_prestamo_en(v_unidad, p_sala, p_fecha, p_turno, case when coalesce(p_completo, false) then 1 else p_espacio end);
  if v_pres.id is not null then
    raise exception 'Ese espacio está prestado: recupéralo antes de programar ahí' using errcode = 'P0001', hint = 'prestado';
  end if;
  dst := app.mesa_revisar_destino(v_unidad, p_sala, p_fecha, p_turno, p_espacio, p_completo, p.duracion_min, p.id,
                                  false, false);
  perform app.mesa_diferir();
  update public.programaciones_quirofano
     set sala_id = p_sala, fecha = p_fecha, turno = p_turno, espacio = (dst ->> 'espacio')::integer,
         turno_completo = coalesce(p_completo, false), hora_fija = false,
         inicio = app.instante_en_unidad(v_unidad, p_fecha, (dst ->> 'inicio_min')::integer),
         fin = app.instante_en_unidad(v_unidad, p_fecha, (dst ->> 'fin_min')::integer),
         forzada = false, colocada_en = now(), colocada_por = v_quien
   where id = p.id and unidad_id = v_unidad
  returning * into p;
  perform app.mesa_recalcular(v_unidad, antes.sala_id, antes.fecha, antes.turno, v_quien, v_lote);
  if (antes.sala_id, antes.fecha, antes.turno) is distinct from (p_sala, p_fecha, p_turno) then
    perform app.mesa_recalcular(v_unidad, p_sala, p_fecha, p_turno, v_quien, v_lote);
  end if;
  perform app.mesa_terminar();
  select * into p from public.programaciones_quirofano x where x.id = p.id;
  insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues, lote, por)
  values (v_unidad, p.servicio_id, p.id, 'movida', app.programacion_foto(antes), app.programacion_foto(p), v_lote, v_quien);
  if p.fecha <> antes.fecha then
    perform app.preparar_cirugia_interna(p.cirugia_id, p.fecha)
       from public.cirugias x where x.id = p.cirugia_id and x.estancia_id is not null;
  end if;
  v_avisos := v_avisos || app.quirofano_cambio_de_dia(p, antes.fecha);
  return app.ms_respuesta(p, v_avisos, false) || jsonb_build_object('lote', v_lote);
end $$;

-- ── 6. Reordenar un turno (arrastrar dentro del mismo turno) ────────────────────────────────────
-- p_orden: [id | {id, arrastrada?}] en el orden final: TODAS las del servicio en ese turno (con
-- espacio). Ocupan los espacios 1..k saltando los préstamos (tomados o no) y lo de otros servicios,
-- que conservan el suyo. Las que cambian de espacio dejan la hora fija; colocada_* solo la arrastrada.
-- p_version: {id: version} (opcional). → {turno: [{programacion_id, espacio, inicio, fin, version}], lote}
create or replace function app.fn_ms_ordenar_turno(p_sala uuid, p_fecha date, p_turno public.turno_quirurgico,
                                                   p_orden jsonb, p_version jsonb default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.ms_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_servicio uuid := (c ->> 'servicio')::uuid;
  v_quien uuid := (c ->> 'personal_id')::uuid;
  v_lote uuid := gen_random_uuid();
  v_ids uuid[];
  v_arrastrada uuid;
  v_fijos integer[];
  v_vivas uuid[];
  v_libres integer[];
  i integer;
  x jsonb;
  p public.programaciones_quirofano;
  antes public.programaciones_quirofano;
  h0 jsonb;
  h1 jsonb;
begin
  perform app.ms_exigir_programar(c);
  perform app.ms_validar_destino(c, p_sala, p_fecha, p_turno);
  if p_orden is null or jsonb_typeof(p_orden) <> 'array' or jsonb_array_length(p_orden) = 0
     or jsonb_array_length(p_orden) > 24
     or (p_version is not null and jsonb_typeof(p_version) <> 'object') then
    raise exception 'Revisa el orden' using errcode = '22023';
  end if;
  begin
    for x in select y from jsonb_array_elements(p_orden) y loop
      if jsonb_typeof(x) = 'string' then
        v_ids := v_ids || (x #>> '{}')::uuid;
      elsif jsonb_typeof(x) = 'object' then
        v_ids := v_ids || (x ->> 'id')::uuid;
        if coalesce((x ->> 'arrastrada')::boolean, false) then
          v_arrastrada := (x ->> 'id')::uuid;
        end if;
      else
        raise exception 'Revisa el orden' using errcode = '22023';
      end if;
    end loop;
  exception when invalid_text_representation then
    raise exception 'Revisa el orden' using errcode = '22023';
  end;
  if (select count(distinct y) from unnest(v_ids) y) <> cardinality(v_ids) then
    raise exception 'Revisa el orden' using errcode = '22023';
  end if;
  perform app.mesa_bloquear_turno(p_sala, p_fecha);
  -- Lo del servicio en ese turno (con espacio), con candado.
  select coalesce(array_agg(y.id order by y.espacio), '{}') into v_vivas
    from (select q.id, q.espacio from public.programaciones_quirofano q
           where q.unidad_id = v_unidad and q.sala_id = p_sala and q.fecha = p_fecha and q.turno = p_turno
             and q.liberada_en is null and q.espacio is not null and q.servicio_id = v_servicio
             and q.cirugia_id is not null
             and not exists (select from public.mesa_prestamos r where r.unidad_id = v_unidad
                                and r.tomado_programacion_id = q.id and r.recuperado_en is null)
           for update) y;
  if not (v_vivas @> v_ids and v_ids @> v_vivas) then
    raise exception 'El turno cambió mientras lo acomodabas; vuelve a cargar' using errcode = '40001', hint = 'conflicto_version';
  end if;
  if exists (select from public.programaciones_quirofano q where q.id = any (v_vivas) and q.turno_completo) then
    raise exception 'Turno completo: no hay nada que reordenar' using errcode = 'P0001', hint = 'no_vacio';
  end if;
  if p_version is not null and exists (
       select from public.programaciones_quirofano q
        where q.id = any (v_vivas) and p_version ? q.id::text and (p_version ->> q.id::text)::integer <> q.version) then
    raise exception 'La cirugía cambió mientras la movías; vuelve a cargar' using errcode = '40001', hint = 'conflicto_version';
  end if;
  -- Espacios que no se tocan: préstamos vivos y lo de otros servicios (p. ej. un préstamo tomado).
  select coalesce(array_agg(distinct z), '{}') into v_fijos from (
    select r.espacio::integer as z from public.mesa_prestamos r
     where r.unidad_id = v_unidad and r.sala_id = p_sala and r.fecha = p_fecha and r.turno = p_turno
       and r.recuperado_en is null
    union
    select q.espacio from public.programaciones_quirofano q
     where q.unidad_id = v_unidad and q.sala_id = p_sala and q.fecha = p_fecha and q.turno = p_turno
       and q.liberada_en is null and q.espacio is not null and not (q.id = any (v_vivas))
    union
    select b.espacio from public.mesa_bloqueos b
     where b.unidad_id = v_unidad and b.sala_id = p_sala and b.fecha = p_fecha and b.turno = p_turno
       and b.liberado_en is null) w;
  select array_agg(e order by e) into v_libres
    from (select e from generate_series(1, 24) e where not (e = any (v_fijos)) order by e limit cardinality(v_ids)) z;
  h0 := app.mesa_horas(v_unidad, p_sala, p_fecha, p_turno, null);
  perform app.mesa_diferir();
  -- Dos pasos (el índice único del espacio vivo): primero sin espacio, luego el final.
  for i in 1 .. cardinality(v_ids) loop
    select * into antes from public.programaciones_quirofano q where q.id = v_ids[i];
    if antes.espacio is distinct from v_libres[i] then
      update public.programaciones_quirofano set espacio = null where id = v_ids[i] and unidad_id = v_unidad;
    end if;
  end loop;
  for i in 1 .. cardinality(v_ids) loop
    select * into antes from public.programaciones_quirofano q where q.id = v_ids[i];
    if antes.espacio is null then
      update public.programaciones_quirofano
         set espacio = v_libres[i], hora_fija = false,
             colocada_en = case when v_ids[i] = v_arrastrada then now() else colocada_en end,
             colocada_por = case when v_ids[i] = v_arrastrada then v_quien else colocada_por end
       where id = v_ids[i] and unidad_id = v_unidad
      returning * into p;
      insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues, lote, por)
      values (v_unidad, p.servicio_id, p.id, 'movida', app.programacion_foto(antes), app.programacion_foto(p), v_lote, v_quien);
    end if;
  end loop;
  perform app.mesa_recalcular(v_unidad, p_sala, p_fecha, p_turno, v_quien, v_lote);
  h1 := app.mesa_horas(v_unidad, p_sala, p_fecha, p_turno, null);
  if (h1 ->> 'fin_cadena')::integer > (h1 ->> 'f')::integer
     and (h1 ->> 'fin_cadena')::integer > (h0 ->> 'fin_cadena')::integer then
    raise exception 'No cabe: terminaría a las % y el turno se aprovecha hasta las %',
      app.mesa_hhmm((h1 ->> 'fin_cadena')::integer - 1), app.mesa_hhmm((h1 ->> 'f')::integer)
      using errcode = 'P0001', hint = 'no_cabe';
  end if;
  perform app.mesa_terminar();
  return jsonb_build_object(
    'lote', v_lote,
    'turno', (select coalesce(jsonb_agg(jsonb_build_object('programacion_id', q.id, 'espacio', q.espacio,
                                                           'inicio', q.inicio, 'fin', q.fin, 'version', q.version,
                                                           'hora_fija', q.hora_fija) order by q.espacio), '[]'::jsonb)
                from public.programaciones_quirofano q where q.id = any (v_vivas)));
end $$;

-- ── 7. Desprogramar (vuelve a la cola) ──────────────────────────────────────────────────────────
create or replace function app.fn_ms_desprogramar(p_programacion uuid, p_version integer default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.ms_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_quien uuid := (c ->> 'personal_id')::uuid;
  p public.programaciones_quirofano;
begin
  perform app.ms_exigir_programar(c);
  p := app.ms_tomar(c, p_programacion, p_version);
  if p.fecha <= app.hoy_de_la_unidad(v_unidad) then
    raise exception 'Solo se desprograma de mañana en adelante' using errcode = 'P0001', hint = 'hoy';
  end if;
  perform app.mesa_bloquear_turno(p.sala_id, p.fecha);
  perform app.mesa_diferir();
  -- El cuerpo de «Desprogramar» (0902) es el de la mesa para una de Argus (1152).
  p := app.mesa_liberar_interno(v_unidad, p, v_quien, null);
  perform app.mesa_recalcular(v_unidad, p.sala_id, p.fecha, p.turno, v_quien);
  perform app.mesa_terminar();
  return jsonb_build_object('programacion_id', p.id, 'cirugia_id', p.cirugia_id, 'liberada', true,
                            'version', p.version,
                            'estado_paciente', (select e.estado from public.cirugias x
                                                  join public.estancias e on e.id = x.estancia_id
                                                 where x.id = p.cirugia_id));
end $$;

-- ── 8. Duración (tiempo de sala) ────────────────────────────────────────────────────────────────
create or replace function app.fn_ms_duracion(p_programacion uuid, p_version integer, p_duracion_min integer)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.ms_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_quien uuid := (c ->> 'personal_id')::uuid;
  p public.programaciones_quirofano;
  h jsonb;
  f jsonb;
  v_ini integer;
begin
  perform app.ms_exigir_programar(c);
  p := app.ms_tomar(c, p_programacion, p_version);
  if p.turno is null or p.espacio is null then
    raise exception 'Esa cirugía no está en un espacio' using errcode = 'P0001';
  end if;
  if p.fecha < app.hoy_de_la_unidad(v_unidad) then
    raise exception 'Esa cirugía ya pasó' using errcode = 'P0001', hint = 'pasado';
  end if;
  if p_duracion_min is null or p_duracion_min < 10 or p_duracion_min > 960 then
    raise exception 'Pon la duración de la cirugía (de 10 minutos a 16 horas)' using errcode = '22023', hint = 'duracion';
  end if;
  perform app.mesa_bloquear_turno(p.sala_id, p.fecha);
  v_ini := app.mesa_minuto_de(v_unidad, p.fecha, p.inicio);
  h := app.mesa_horas(v_unidad, p.sala_id, p.fecha, p.turno,
                      jsonb_build_object('excluir', p.id, 'espacio', p.espacio, 'completo', p.turno_completo,
                                         'duracion_min', p_duracion_min, 'hora_fija', p.hora_fija,
                                         'inicio_min', v_ini, 'fin_min', v_ini + p_duracion_min));
  if (h ->> 'fin_cadena')::integer > (h ->> 'f')::integer then
    raise exception 'No cabe: terminaría a las % y el turno se aprovecha hasta las %',
      app.mesa_hhmm((h ->> 'fin_cadena')::integer - 1), app.mesa_hhmm((h ->> 'f')::integer)
      using errcode = 'P0001', hint = 'no_cabe';
  end if;
  select x into f from jsonb_array_elements(h -> 'filas') x where (x ->> 'nueva')::boolean;
  perform app.mesa_diferir();
  update public.programaciones_quirofano
     set inicio = app.instante_en_unidad(v_unidad, p.fecha, (f ->> 'inicio_min')::integer),
         fin = app.instante_en_unidad(v_unidad, p.fecha, (f ->> 'fin_min')::integer)
   where id = p.id and unidad_id = v_unidad
  returning * into p;
  perform app.mesa_recalcular(v_unidad, p.sala_id, p.fecha, p.turno, v_quien);
  perform app.mesa_terminar();
  select * into p from public.programaciones_quirofano x where x.id = p.id;
  update public.mesa_cirugia_datos d set duracion_min = p_duracion_min
   where d.unidad_id = v_unidad and (d.ref_tipo, d.ref_id) = (select r ->> 'tipo', (r ->> 'id')::uuid
                                                                from app.mesa_ref_de(p) r)
     and d.duracion_min is distinct from p_duracion_min;
  return app.ms_respuesta(p, '[]'::jsonb, false);
end $$;

-- ── 9. Reprogramar una suspendida (sin recapturar) en un espacio de la sala propia ───────────────
-- Semántica de app.fn_reprogramar (0941): la misma cirugía vuelve a la cola y se programa con todas
-- las reglas (aquí, las de app.fn_ms_programar). Todo o nada.
create or replace function app.fn_ms_reprogramar(p_cirugia uuid, p_sala uuid, p_fecha date, p_turno public.turno_quirurgico,
                                                 p_espacio smallint, p_completo boolean default false,
                                                 p_duracion_min integer default null, p_clave uuid default null,
                                                 p_sin_protocolo boolean default false, p_festivo_ok boolean default false)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.ms_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_servicio uuid := (c ->> 'servicio')::uuid;
  x public.cirugias;
  s public.cirugia_suspensiones;
  r jsonb;
begin
  perform app.ms_exigir_programar(c);
  if p_clave is not null and exists (select from public.programaciones_quirofano y
                                      where y.unidad_id = v_unidad and y.servicio_id = v_servicio
                                        and y.clave_idempotencia = p_clave) then
    return app.fn_ms_programar('cirugia', p_cirugia, p_sala, p_fecha, p_turno, p_espacio, p_completo, p_duracion_min,
                               null, null, null, p_sin_protocolo, p_festivo_ok, null, p_clave);
  end if;
  select * into x from public.cirugias y
   where y.id = p_cirugia and y.servicio_id = v_servicio and y.unidad_id = v_unidad for update;
  if x.id is null then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  select * into s from public.cirugia_suspensiones y
   where y.servicio_id = v_servicio and y.cirugia_id = x.id and y.tipo = 'suspendida'
     and y.resuelta_en is null and y.anulada_en is null
   for update;
  if x.estado <> 'suspendida' or s.id is null then
    raise exception 'Esa cirugía no está suspendida' using errcode = 'P0001', hint = 'estado';
  end if;
  update public.cirugias set estado = 'en_cola' where id = x.id;
  update public.cirugia_suspensiones set resuelta_en = now() where id = s.id;
  r := app.fn_ms_programar('cirugia', x.id, p_sala, p_fecha, p_turno, p_espacio, p_completo,
                           coalesce(p_duracion_min, (select y.duracion_min from public.programaciones_quirofano y
                                                      where y.id = s.programacion_id)),
                           x.cirujano_id,
                           case when x.sangre_paquetes is not null
                                then jsonb_build_object('paquetes', x.sangre_paquetes, 'tipo', x.sangre_tipo) end,
                           null, p_sin_protocolo, p_festivo_ok, null, p_clave);
  update public.cirugia_suspensiones set reprogramada_en_id = (r ->> 'programacion_id')::uuid where id = s.id;
  return r || jsonb_build_object('reprogramada', true);
end $$;

-- ── 10. Permisos ────────────────────────────────────────────────────────────────────────────────
do $$
declare
  f text;
begin
  foreach f in array array[
    'app.fn_ms_programar(text, uuid, uuid, date, public.turno_quirurgico, smallint, boolean, integer, uuid, jsonb, text, boolean, boolean, jsonb, uuid)',
    'app.fn_ms_mover(uuid, integer, uuid, date, public.turno_quirurgico, smallint, boolean, boolean)',
    'app.fn_ms_ordenar_turno(uuid, date, public.turno_quirurgico, jsonb, jsonb)',
    'app.fn_ms_desprogramar(uuid, integer)',
    'app.fn_ms_duracion(uuid, integer, integer)',
    'app.fn_ms_reprogramar(uuid, uuid, date, public.turno_quirurgico, smallint, boolean, integer, uuid, boolean, boolean)'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
