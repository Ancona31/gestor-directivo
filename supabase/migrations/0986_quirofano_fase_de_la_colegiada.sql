-- 0986 · Quirófano, etapa 4 (Q4B): la fase de la colegiada manda sobre lo que se carga en salas
-- colegiadas y huecos disponibles (costura de Q4A, docs/estado/reportes/q4a-ciclo-colegiada.md:
-- «fn_programar / fn_mover_programacion aún no preguntan la fase»; quirofano-colegiada.md §3 y §5).
--
--  · app.quirofano_lugar (misma firma que 0902): en un tramo colegiado u ofrecido por otro servicio,
--    pregunta la fase con app.colegiada_regla_carga y devuelve el ciclo que reparte esa fecha
--    (`ciclo_id`). Fuera de la carga preliminar solo el moderador carga y mueve; después del cierre
--    nadie lo hace desde «Mi servicio» (el servicio solicita el cambio y el moderador lo hace con
--    motivo desde el tablero colegiado). Los hospitalizados (Piso) no pasan por la junta: quedan
--    «programada» en cualquier fase, con su ciclo si lo hay. La sala propia no cambia: programa directo.
--  · fn_programar, fn_mover_programacion, fn_intercambiar, fn_recorrer y fn_deshacer_cambio (mismas
--    firmas y cuerpos que 0902) ahora guardan ese ciclo en la programación. fn_programar además
--    acepta la llave `labs_alterados` del juicio de Piso (0960) como acepta `sin_protocolo_completo`:
--    con la confirmación de quien programa (p_sin_protocolo); sin ella, hint `labs_alterados`.
--  · app.cola_piso (0980, parche en sitio): cada paciente trae `labs_alterados` (los textos) para el
--    letrero rojo de la hoja de programar.
--  · app.colegiada_sesion(): quién es la sesión dentro de la colegiada (unidad, anfitrión, persona,
--    grupo, moderador, su servicio del hospital y su servicio de Argus). Interna.
--  · app.colegiada_lugar(): el lugar para las funciones del tablero colegiado (0987 y 0988), con
--    las reglas del moderador («a cualquier lugar»: también un tramo de otro servicio que no se
--    ofrece o una sala de lista), el motivo obligatorio después del cierre y sus avisos. Interna.
--
-- Varias unidades: la unidad sale de la sesión en la primera línea de cada función de la app; las
-- internas reciben la unidad de quien ya la tomó de la sesión.

-- ── 1. Quién es la sesión dentro de la colegiada ───────────────────────────────
create or replace function app.colegiada_sesion()
returns table (unidad uuid, anfitrion uuid, personal_id uuid, grupo text, moderador boolean,
               servicio_hospital uuid, servicio_argus uuid)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := app.unidad_quirofano();
  c record;
begin
  if v_unidad is null or not app.ve_colegiada() then
    raise exception 'Sin acceso a la colegiada' using errcode = '42501';
  end if;
  select x.personal_id, x.grupo, x.es_moderador into c from app.contexto_acceso() x;
  unidad := v_unidad;
  anfitrion := app.anfitrion_de(v_unidad);
  personal_id := c.personal_id;
  grupo := c.grupo;
  moderador := coalesce(c.es_moderador, false);
  servicio_argus := case when c.grupo in ('jefe', 'suplente') then app.servicio_id() end;
  servicio_hospital := case
    when c.grupo in ('jefe', 'suplente') then
      (select h.id from public.servicios_hospital h
        where h.id = app.servicio_hospital_propio() and h.unidad_id = v_unidad and h.opera and h.quitado_en is null)
    when c.grupo = 'colegiada_medico' then
      (select h.id from public.servicios_hospital h
        where h.id = app.colegiada_servicio_de_persona(v_unidad, c.personal_id)
          and h.unidad_id = v_unidad and h.opera and h.quitado_en is null)
  end;
  return next;
end $$;
revoke all on function app.colegiada_sesion() from public, anon, authenticated, service_role;

-- ── 2. El lugar en «Mi servicio» (misma firma que 0902) ────────────────────────
create or replace function app.quirofano_lugar(p_unidad uuid, p_sala uuid, p_inicio timestamptz,
                                               p_propio uuid, p_piso boolean) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  u record;
  v_dueno public.turno_quirurgico;
  t record;
  v_estado public.estado_programacion;
  v_regla jsonb;
  v_ciclo uuid;
begin
  if p_inicio is null then
    raise exception 'Falta la hora de inicio' using errcode = '22023';
  end if;
  if not exists (select from public.salas s where s.id = p_sala and s.unidad_id = p_unidad and s.quitada_en is null) then
    raise exception 'Sala no encontrada' using errcode = 'P0002';
  end if;
  select * into u from app.quirofano_ubicar(p_unidad, p_inicio);
  if u.fecha < app.hoy_de_la_unidad(p_unidad) then
    raise exception 'Esa fecha ya pasó' using errcode = '22023', hint = 'pasado';
  end if;
  v_dueno := app.quirofano_turno_dueno(p_unidad, u.turno, u.minuto);
  if v_dueno is null then
    raise exception 'A esa hora la sala no tiene turno' using errcode = 'P0001', hint = 'sin_turno';
  end if;
  select * into t from app.tramos_de_la_unidad(p_unidad, u.fecha, u.fecha, p_sala) x where x.turno = v_dueno;
  v_estado := case
    when t.asignacion = 'servicio' and t.servicio_hospital_id = p_propio then 'programada'
    when t.asignacion = 'colegiada' or (t.asignacion = 'servicio' and t.ofrecido) then
      case when p_piso then 'programada' else 'propuesta' end
  end;
  if v_estado is null then
    raise exception '%', case t.asignacion
        when 'cerrada' then 'La sala está cerrada ese día'
        when 'sin_turno' then 'La sala no opera en ese turno'
        else 'Ese turno es de otro servicio' end
      using errcode = 'P0001', hint = 'tramo';
  end if;
  -- Sala colegiada u hueco disponible: lo que diga la fase del ciclo que reparte esa fecha.
  if not (t.asignacion = 'servicio' and t.servicio_hospital_id = p_propio) then
    v_regla := app.colegiada_regla_carga(p_unidad, u.fecha, coalesce(app.es_moderador(), false));
    v_ciclo := (v_regla ->> 'ciclo_id')::uuid;
    if not coalesce(p_piso, false) then
      -- Después del cierre nadie cambia desde «Mi servicio»: el servicio lo solicita y el moderador
      -- lo hace (con motivo, como «cambio posterior») en el tablero colegiado.
      if v_regla ->> 'fase' = 'cerrada' then
        raise exception 'La colegiada ya se cerró: el cambio se hace desde el tablero colegiado'
          using errcode = 'P0001', hint = 'cerrada';
      elsif not coalesce((v_regla ->> 'puede')::boolean, false) then
        raise exception '%', coalesce(v_regla ->> 'motivo', 'Ahora no se carga en salas colegiadas')
          using errcode = 'P0001', hint = 'fase';
      end if;
    end if;
  end if;
  return jsonb_build_object('fecha', u.fecha, 'turno', u.turno, 'minuto', u.minuto, 'dueno', v_dueno,
                            'estado', v_estado, 'ciclo_id', v_ciclo);
end $$;
revoke all on function app.quirofano_lugar(uuid, uuid, timestamptz, uuid, boolean) from public, anon, authenticated, service_role;

-- ── 3. El lugar en el tablero colegiado ────────────────────────────────────────
-- p_servicio_hospital: quién opera la cirugía; p_piso: hospitalizado (no pasa por la junta);
-- p_moderador: lo dice la sesión; p_motivo: después del cierre es obligatorio.
--   → {fecha, turno, minuto, dueno, estado, tramo, ciclo_id, fase, tras_cierre, avisos[]}
-- tramo: 'propio' (sala del servicio que opera: programa directo), 'colegiada', 'disponible' (hueco
-- ofrecido por otro), 'ajeno' (de otro servicio, no se ofrece) o 'sin_turno' (estos dos, solo el
-- moderador, con aviso).
create or replace function app.colegiada_lugar(p_unidad uuid, p_sala uuid, p_inicio timestamptz,
                                               p_servicio_hospital uuid, p_piso boolean, p_moderador boolean,
                                               p_motivo text) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.salas;
  u record;
  v_dueno public.turno_quirurgico;
  t record;
  v_tramo text;
  v_regla jsonb;
  v_estado public.estado_programacion;
  v_ciclo uuid;
  v_fase text;
  v_tras boolean := false;
  a jsonb := '[]'::jsonb;
  v_mod boolean := coalesce(p_moderador, false);
begin
  if p_inicio is null then
    raise exception 'Falta la hora de inicio' using errcode = '22023';
  end if;
  select * into s from public.salas x where x.id = p_sala and x.unidad_id = p_unidad and x.quitada_en is null;
  if s.id is null then
    raise exception 'Sala no encontrada' using errcode = 'P0002';
  end if;
  select * into u from app.quirofano_ubicar(p_unidad, p_inicio);
  if u.fecha < app.hoy_de_la_unidad(p_unidad) then
    raise exception 'Esa fecha ya pasó' using errcode = '22023', hint = 'pasado';
  end if;
  v_dueno := app.quirofano_turno_dueno(p_unidad, u.turno, u.minuto);
  if v_dueno is null then
    raise exception 'A esa hora la sala no tiene turno' using errcode = 'P0001', hint = 'sin_turno';
  end if;
  select * into t from app.tramos_de_la_unidad(p_unidad, u.fecha, u.fecha, p_sala) x where x.turno = v_dueno;
  v_tramo := case
    when t.asignacion = 'cerrada' then 'cerrada'
    when t.asignacion = 'servicio' and t.servicio_hospital_id = p_servicio_hospital then 'propio'
    when t.asignacion = 'colegiada' then 'colegiada'
    when t.asignacion = 'servicio' and t.ofrecido then 'disponible'
    when t.asignacion = 'servicio' then 'ajeno'
    else 'sin_turno'
  end;
  if v_tramo = 'cerrada' then
    raise exception 'La sala está cerrada ese día' using errcode = 'P0001', hint = 'tramo';
  end if;
  if v_tramo in ('ajeno', 'sin_turno') then
    if not v_mod then
      raise exception '%', case v_tramo when 'sin_turno' then 'La sala no opera en ese turno'
                               else 'Ese turno es de otro servicio y no se ofrece' end
        using errcode = 'P0001', hint = 'tramo';
    end if;
    a := a || jsonb_build_object('clave', 'tramo_moderador', 'texto',
           case v_tramo when 'sin_turno' then 'La sala no tiene ese turno ese día; como moderador sí puedes ponerla aquí.'
                else 'Ese turno es de otro servicio y no se ofrece; como moderador sí puedes ponerla aquí.' end);
  end if;
  -- Sala de varios servicios con lista: solo los elegidos (el moderador, con aviso).
  if v_tramo in ('colegiada', 'disponible') and s.admite = 'lista'
     and not exists (select from public.sala_servicios_permitidos x
                      where x.sala_id = s.id and x.unidad_id = p_unidad and x.servicio_hospital_id = p_servicio_hospital) then
    if not v_mod then
      raise exception 'Esa sala solo la usan los servicios que eligió el hospital' using errcode = 'P0001', hint = 'tramo';
    end if;
    a := a || jsonb_build_object('clave', 'sala_de_lista', 'texto',
           'Esa sala solo la usan los servicios que eligió el hospital; como moderador sí puedes ponerla aquí.');
  end if;
  if v_tramo = 'propio' then
    v_estado := 'programada';
    v_fase := null;
  else
    v_regla := app.colegiada_regla_carga(p_unidad, u.fecha, v_mod);
    v_ciclo := (v_regla ->> 'ciclo_id')::uuid;
    v_fase := v_regla ->> 'fase';
    if coalesce(p_piso, false) then
      v_estado := 'programada';
    elsif not coalesce((v_regla ->> 'puede')::boolean, false) then
      raise exception '%', coalesce(v_regla ->> 'motivo', 'Ahora no se carga en salas colegiadas')
        using errcode = 'P0001', hint = 'fase';
    elsif v_fase = 'cerrada' then
      -- Después del cierre solo el moderador, con motivo: queda autorizada y «cambio posterior».
      if nullif(btrim(coalesce(p_motivo, '')), '') is null then
        raise exception 'Después del cierre, el cambio lleva motivo' using errcode = '22023', hint = 'motivo';
      end if;
      v_estado := 'programada';
      v_tras := true;
    else
      v_estado := 'propuesta';
    end if;
  end if;
  return jsonb_build_object('fecha', u.fecha, 'turno', u.turno, 'minuto', u.minuto, 'dueno', v_dueno,
                            'estado', v_estado, 'tramo', v_tramo, 'ciclo_id', v_ciclo, 'fase', v_fase,
                            'tras_cierre', v_tras, 'avisos', a);
end $$;
revoke all on function app.colegiada_lugar(uuid, uuid, timestamptz, uuid, boolean, boolean, text)
  from public, anon, authenticated, service_role;

-- ── 4. Programar, mover, intercambiar, recorrer y deshacer (0902) con su ciclo ─
create or replace function app.fn_programar(p_cirugia uuid, p_estancia uuid, p_sala uuid, p_inicio timestamptz,
                                            p_duracion_min integer, p_cirujano uuid default null,
                                            p_sangre jsonb default null, p_notas text default null,
                                            p_sin_protocolo boolean default false, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_quirofano();
  v_quien uuid := app.personal_actual();
  v_propio uuid;
  e public.estancias;
  c public.cirugias;
  p public.programaciones_quirofano;
  m public.solicitudes_material;
  j jsonb;
  v_mat jsonb;
  v_lugar jsonb;
  v_fin timestamptz;
  v_cirujano uuid;
  v_paquetes smallint;
  v_tipo text;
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

  -- El paciente: de Piso (estancia) o una cirugía en cola (consulta externa, o de Piso ya creada).
  if p_cirugia is not null then
    select * into c from public.cirugias x
     where x.id = p_cirugia and x.servicio_id = v_servicio and x.unidad_id = v_unidad for update;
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
     where x.id = p_estancia and x.servicio_id = v_servicio and x.egreso_en is null and x.invalidada_en is null
     for update;
    if e.id is null then
      raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
    end if;
    if exists (select from public.cirugias x where x.estancia_id = e.id and x.servicio_id = v_servicio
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
    -- Piso 0960: «Programar de todos modos» con laboratorios alterados (Hb menor del corte, glucosa
    -- no operable): el juicio lo trae en `labs_alterados` y se programa igual que el camino 2, con
    -- la misma confirmación de quien programa (la hoja lo muestra en rojo antes de «Programar»).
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
       where x.estancia_id = e.id and x.servicio_id = v_servicio and x.estado = 'en_cola'
       order by x.creado_en, x.id limit 1 for update;
    end if;
    if c.id is null then
      insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, solicitante_id,
                                   diagnostico_cie10, diagnostico_texto, procedimiento_planeado_texto,
                                   requiere_material, modalidad)
      values (e.unidad_id, v_servicio, e.paciente_id, e.id, 'piso', v_quien, e.diagnostico_cie10,
              left(e.diagnostico_texto, 500), left(nullif(btrim(e.tratamiento_requerido), ''), 300),
              (v_mat ->> 'requiere')::boolean, 'hospitalizacion')
      returning * into c;
    end if;
  else
    -- Consulta externa: el material al menos solicitado si lo requiere.
    if c.requiere_material and not exists (select from public.solicitudes_material x
                                            where x.servicio_id = v_servicio and x.cirugia_id = c.id
                                              and x.anulada_en is null) then
      raise exception 'Falta pedir el material' using errcode = 'P0001', hint = 'material';
    end if;
  end if;

  -- Cirujano (de fábrica, el tratante), del servicio.
  v_cirujano := coalesce(p_cirujano, c.cirujano_id, e.medico_tratante_id);
  if v_cirujano is not null and not exists (select from public.personal x
                                             where x.id = v_cirujano and x.servicio_id = v_servicio and x.activo) then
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

  -- El lugar y la regla de oro.
  v_lugar := app.quirofano_lugar(v_unidad, p_sala, p_inicio, v_propio, e.id is not null);
  perform app.quirofano_candados(array[p_sala || '/' || (v_lugar ->> 'fecha')]);
  if not app.quirofano_libre(p_sala, p_inicio, v_fin, null) then
    raise exception 'No alcanza el tiempo quirúrgico para esta cirugía' using errcode = 'P0001', hint = 'no_alcanza';
  end if;
  begin
    insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno,
                                                 inicio, fin, cirugia_id, estado, programada_por, clave_idempotencia,
                                                 ciclo_id)
    values (v_unidad, v_servicio, v_propio, p_sala, (v_lugar ->> 'fecha')::date,
            (v_lugar ->> 'turno')::public.turno_quirurgico, p_inicio, v_fin, c.id,
            (v_lugar ->> 'estado')::public.estado_programacion, v_quien, p_clave,
            (v_lugar ->> 'ciclo_id')::uuid)
    returning * into p;
  exception when exclusion_violation then
    raise exception 'Ese horario se acaba de ocupar' using errcode = 'P0001', hint = 'ocupado';
  end;
  update public.cirugias
     set estado = 'programada', programacion_actual_id = p.id, cirujano_id = v_cirujano,
         sangre_paquetes = v_paquetes, sangre_tipo = v_tipo, notas = coalesce(v_notas, notas)
   where id = c.id
  returning * into c;
  m := app.quirofano_material_de_cirugia(c, true);
  if e.id is not null then
    perform app.preparar_cirugia_interna(c.id, p.fecha);
  end if;
  insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues, lote, por)
  values (v_unidad, v_servicio, p.id, 'programada', null, app.programacion_foto(p), v_lote, v_quien);

  v_avisos := app.quirofano_avisos(v_unidad, p_sala, v_lugar, p_inicio, v_fin, array[p.id])
              || app.quirofano_aviso_cirujano(v_servicio, v_cirujano, p.fecha)
              || app.quirofano_aviso_vigencia(c.id, p.fecha)
              || case when m.id is not null and m.estado <> 'confirmado'
                      then jsonb_build_array(jsonb_build_object('clave', 'material_sin_confirmar', 'texto',
                             'El material (' || m.nombre || ') aún no está confirmado.'))
                      else '[]'::jsonb end;
  return jsonb_build_object('programacion_id', p.id, 'cirugia_id', c.id, 'repetido', false, 'estado', p.estado,
                            'fecha', p.fecha, 'turno', p.turno, 'version', p.version, 'lote', v_lote,
                            'avisos', v_avisos, 'nombre', app.nombre_de_programacion(p),
                            'estado_paciente', (select x.estado from public.estancias x where x.id = e.id));
end $$;
revoke all on function app.fn_programar(uuid, uuid, uuid, timestamptz, integer, uuid, jsonb, text, boolean, uuid)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_programar(uuid, uuid, uuid, timestamptz, integer, uuid, jsonb, text, boolean, uuid)
  to authenticated;

create or replace function app.fn_mover_programacion(p_programacion uuid, p_sala uuid, p_inicio timestamptz,
                                                     p_version integer default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_quirofano();
  v_quien uuid := app.personal_actual();
  v_propio uuid;
  p public.programaciones_quirofano;
  antes public.programaciones_quirofano;
  v_lugar jsonb;
  v_fin timestamptz;
  v_lote uuid := gen_random_uuid();
  v_avisos jsonb;
begin
  v_propio := app.quirofano_exigir_programar(v_unidad);
  antes := app.quirofano_tomar_propia(p_programacion, p_version, v_servicio);
  v_lugar := app.quirofano_lugar(v_unidad, p_sala, p_inicio, v_propio, app.quirofano_es_piso(antes));
  perform app.quirofano_puede_mover(v_unidad, antes.fecha, (v_lugar ->> 'fecha')::date);
  v_fin := p_inicio + (antes.fin - antes.inicio);
  if antes.sala_id = p_sala and antes.inicio = p_inicio then
    return jsonb_build_object('programacion_id', antes.id, 'lote', null, 'version', antes.version, 'avisos', '[]'::jsonb,
                              'fecha', antes.fecha, 'nombre', app.nombre_de_programacion(antes));
  end if;
  perform app.quirofano_candados(array[antes.sala_id || '/' || antes.fecha, p_sala || '/' || (v_lugar ->> 'fecha')]);
  if not app.quirofano_libre(p_sala, p_inicio, v_fin, array[antes.id]) then
    raise exception 'No alcanza el tiempo quirúrgico para esta cirugía' using errcode = 'P0001', hint = 'no_alcanza';
  end if;
  begin
    update public.programaciones_quirofano
       set sala_id = p_sala, fecha = (v_lugar ->> 'fecha')::date, turno = (v_lugar ->> 'turno')::public.turno_quirurgico,
           inicio = p_inicio, fin = v_fin, estado = (v_lugar ->> 'estado')::public.estado_programacion,
           ciclo_id = (v_lugar ->> 'ciclo_id')::uuid
     where id = antes.id
    returning * into p;
  exception when exclusion_violation then
    raise exception 'Ese horario se acaba de ocupar' using errcode = 'P0001', hint = 'ocupado';
  end;
  v_avisos := app.quirofano_cambio_de_dia(p, antes.fecha);
  insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues, lote, por)
  values (v_unidad, v_servicio, p.id, 'movida', app.programacion_foto(antes), app.programacion_foto(p), v_lote, v_quien);
  v_avisos := app.quirofano_avisos(v_unidad, p_sala, v_lugar, p_inicio, v_fin, array[p.id]) || v_avisos
              || app.quirofano_aviso_cirujano(v_servicio, (select c.cirujano_id from public.cirugias c where c.id = p.cirugia_id), p.fecha)
              || app.quirofano_aviso_vigencia(p.cirugia_id, p.fecha);
  return jsonb_build_object('programacion_id', p.id, 'lote', v_lote, 'version', p.version, 'fecha', p.fecha,
                            'turno', p.turno, 'estado', p.estado, 'avisos', v_avisos,
                            'nombre', app.nombre_de_programacion(p));
end $$;
revoke all on function app.fn_mover_programacion(uuid, uuid, timestamptz, integer) from public, anon, authenticated, service_role;
grant execute on function app.fn_mover_programacion(uuid, uuid, timestamptz, integer) to authenticated;

create or replace function app.fn_intercambiar(p_a uuid, p_b uuid, p_version_a integer default null,
                                               p_version_b integer default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_quirofano();
  v_quien uuid := app.personal_actual();
  v_propio uuid;
  a0 public.programaciones_quirofano;
  b0 public.programaciones_quirofano;
  a1 public.programaciones_quirofano;
  b1 public.programaciones_quirofano;
  la jsonb;
  lb jsonb;
  v_lote uuid := gen_random_uuid();
  v_avisos jsonb := '[]'::jsonb;
begin
  v_propio := app.quirofano_exigir_programar(v_unidad);
  if p_a is null or p_b is null or p_a = p_b then
    raise exception 'Elige dos cirugías distintas' using errcode = '22023';
  end if;
  -- En orden de id: dos intercambios cruzados no se interbloquean.
  if p_a < p_b then
    a0 := app.quirofano_tomar_propia(p_a, p_version_a, v_servicio);
    b0 := app.quirofano_tomar_propia(p_b, p_version_b, v_servicio);
  else
    b0 := app.quirofano_tomar_propia(p_b, p_version_b, v_servicio);
    a0 := app.quirofano_tomar_propia(p_a, p_version_a, v_servicio);
  end if;
  la := app.quirofano_lugar(v_unidad, b0.sala_id, b0.inicio, v_propio, app.quirofano_es_piso(a0));
  lb := app.quirofano_lugar(v_unidad, a0.sala_id, a0.inicio, v_propio, app.quirofano_es_piso(b0));
  perform app.quirofano_puede_mover(v_unidad, a0.fecha, (la ->> 'fecha')::date);
  perform app.quirofano_puede_mover(v_unidad, b0.fecha, (lb ->> 'fecha')::date);
  perform app.quirofano_candados(array[a0.sala_id || '/' || a0.fecha, b0.sala_id || '/' || b0.fecha]);
  begin
    set constraints public.programaciones_sin_traslape deferred;
    update public.programaciones_quirofano
       set sala_id = b0.sala_id, fecha = (la ->> 'fecha')::date, turno = (la ->> 'turno')::public.turno_quirurgico,
           inicio = b0.inicio, fin = b0.inicio + (a0.fin - a0.inicio),
           estado = (la ->> 'estado')::public.estado_programacion, ciclo_id = (la ->> 'ciclo_id')::uuid
     where id = a0.id returning * into a1;
    update public.programaciones_quirofano
       set sala_id = a0.sala_id, fecha = (lb ->> 'fecha')::date, turno = (lb ->> 'turno')::public.turno_quirurgico,
           inicio = a0.inicio, fin = a0.inicio + (b0.fin - b0.inicio),
           estado = (lb ->> 'estado')::public.estado_programacion, ciclo_id = (lb ->> 'ciclo_id')::uuid
     where id = b0.id returning * into b1;
    set constraints public.programaciones_sin_traslape immediate;
  exception when exclusion_violation then
    raise exception 'No alcanza el tiempo quirúrgico para esta cirugía' using errcode = 'P0001', hint = 'no_alcanza';
  end;
  v_avisos := app.quirofano_cambio_de_dia(a1, a0.fecha) || app.quirofano_cambio_de_dia(b1, b0.fecha);
  insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues, lote, por)
  values (v_unidad, v_servicio, a1.id, 'intercambiada', app.programacion_foto(a0), app.programacion_foto(a1), v_lote, v_quien),
         (v_unidad, v_servicio, b1.id, 'intercambiada', app.programacion_foto(b0), app.programacion_foto(b1), v_lote, v_quien);
  return jsonb_build_object('lote', v_lote, 'avisos', v_avisos,
                            'programaciones', jsonb_build_array(
                              jsonb_build_object('programacion_id', a1.id, 'version', a1.version, 'fecha', a1.fecha),
                              jsonb_build_object('programacion_id', b1.id, 'version', b1.version, 'fecha', b1.fecha)));
end $$;
revoke all on function app.fn_intercambiar(uuid, uuid, integer, integer) from public, anon, authenticated, service_role;
grant execute on function app.fn_intercambiar(uuid, uuid, integer, integer) to authenticated;

create or replace function app.fn_recorrer(p_programacion uuid, p_sala uuid, p_inicio timestamptz,
                                           p_version integer default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_quirofano();
  v_quien uuid := app.personal_actual();
  v_propio uuid;
  antes public.programaciones_quirofano;
  p public.programaciones_quirofano;
  x public.programaciones_quirofano;
  v_lugar jsonb;
  lx jsonb;
  v_fin timestamptz;
  v_cursor timestamptz;
  v_lote uuid := gen_random_uuid();
  v_avisos jsonb := '[]'::jsonb;
  v_movidas jsonb := '[]'::jsonb;
  v_antes jsonb := '{}'::jsonb;
begin
  v_propio := app.quirofano_exigir_programar(v_unidad);
  antes := app.quirofano_tomar_propia(p_programacion, p_version, v_servicio);
  v_lugar := app.quirofano_lugar(v_unidad, p_sala, p_inicio, v_propio, app.quirofano_es_piso(antes));
  perform app.quirofano_puede_mover(v_unidad, antes.fecha, (v_lugar ->> 'fecha')::date);
  v_fin := p_inicio + (antes.fin - antes.inicio);
  perform app.quirofano_candados(array[antes.sala_id || '/' || antes.fecha, p_sala || '/' || (v_lugar ->> 'fecha')]);
  -- Una que empieza antes y se encimaría no se recorre hacia atrás.
  if exists (select from public.programaciones_quirofano y
              where y.sala_id = p_sala and y.liberada_en is null and y.id <> antes.id
                and y.inicio < p_inicio and y.fin > p_inicio) then
    raise exception 'No alcanza el tiempo quirúrgico para esta cirugía' using errcode = 'P0001', hint = 'no_alcanza';
  end if;
  begin
    set constraints public.programaciones_sin_traslape deferred;
    update public.programaciones_quirofano
       set sala_id = p_sala, fecha = (v_lugar ->> 'fecha')::date, turno = (v_lugar ->> 'turno')::public.turno_quirurgico,
           inicio = p_inicio, fin = v_fin, estado = (v_lugar ->> 'estado')::public.estado_programacion,
           ciclo_id = (v_lugar ->> 'ciclo_id')::uuid
     where id = antes.id returning * into p;
    v_movidas := v_movidas || jsonb_build_object('id', p.id, 'fecha_antes', antes.fecha);
    v_antes := v_antes || jsonb_build_object(p.id::text, app.programacion_foto(antes));
    v_cursor := v_fin;
    for x in select * from public.programaciones_quirofano y
              where y.sala_id = p_sala and y.liberada_en is null and y.id <> antes.id
                and y.servicio_id = v_servicio and y.fecha = p.fecha and y.inicio >= p_inicio
              order by y.inicio, y.id
              for update loop
      exit when x.inicio >= v_cursor;
      v_antes := v_antes || jsonb_build_object(x.id::text, app.programacion_foto(x));
      lx := app.quirofano_lugar(v_unidad, p_sala, v_cursor, v_propio, app.quirofano_es_piso(x));
      perform app.quirofano_puede_mover(v_unidad, x.fecha, (lx ->> 'fecha')::date);
      perform app.quirofano_candados(array[p_sala || '/' || (lx ->> 'fecha')]);
      update public.programaciones_quirofano
         set fecha = (lx ->> 'fecha')::date, turno = (lx ->> 'turno')::public.turno_quirurgico,
             inicio = v_cursor, fin = v_cursor + (x.fin - x.inicio),
             estado = (lx ->> 'estado')::public.estado_programacion, ciclo_id = (lx ->> 'ciclo_id')::uuid
       where id = x.id;
      v_movidas := v_movidas || jsonb_build_object('id', x.id, 'fecha_antes', x.fecha);
      v_cursor := v_cursor + (x.fin - x.inicio);
    end loop;
    set constraints public.programaciones_sin_traslape immediate;
  exception when exclusion_violation then
    raise exception 'No alcanza el tiempo quirúrgico para esta cirugía' using errcode = 'P0001', hint = 'no_alcanza';
  end;
  for x in select y.* from public.programaciones_quirofano y
            join jsonb_array_elements(v_movidas) mv on (mv ->> 'id')::uuid = y.id loop
    v_avisos := v_avisos || app.quirofano_cambio_de_dia(x, (select (mv ->> 'fecha_antes')::date
                                                           from jsonb_array_elements(v_movidas) mv
                                                          where (mv ->> 'id')::uuid = x.id));
    insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues, lote, por)
    values (v_unidad, v_servicio, x.id, 'recorrida', v_antes -> x.id::text, app.programacion_foto(x), v_lote, v_quien);
  end loop;
  return jsonb_build_object('lote', v_lote, 'avisos', v_avisos, 'recorridas', jsonb_array_length(v_movidas) - 1,
                            'programacion_id', p.id, 'version', p.version);
end $$;
revoke all on function app.fn_recorrer(uuid, uuid, timestamptz, integer) from public, anon, authenticated, service_role;
grant execute on function app.fn_recorrer(uuid, uuid, timestamptz, integer) to authenticated;

create or replace function app.fn_deshacer_cambio(p_lote uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_quirofano();
  v_quien uuid := app.personal_actual();
  v_propio uuid;
  v_titular boolean;
  r public.programacion_cambios;
  p public.programaciones_quirofano;
  q public.programaciones_quirofano;
  v_antes jsonb;
  v_lugar jsonb;
  v_lote uuid := gen_random_uuid();
  v_avisos jsonb := '[]'::jsonb;
  v_claves text[] := '{}';
  n integer := 0;
begin
  v_propio := app.quirofano_exigir_programar(v_unidad);
  v_titular := exists (select from public.personal x where x.id = (app.jefe()).id and x.tipo = 'jefe'
                                                    and x.servicio_id = v_servicio);
  if not exists (select from public.programacion_cambios c where c.servicio_id = v_servicio and c.lote = p_lote) then
    raise exception 'No hay nada que deshacer' using errcode = 'P0002';
  end if;
  if exists (select from public.programacion_cambios c
              where c.servicio_id = v_servicio and c.lote = p_lote
                and c.tipo not in ('movida', 'intercambiada', 'recorrida')) then
    raise exception 'Eso no se deshace aquí' using errcode = 'P0001', hint = 'tipo';
  end if;
  if exists (select from public.programacion_cambios c where c.servicio_id = v_servicio and c.deshace_lote = p_lote) then
    raise exception 'Ya se deshizo' using errcode = 'P0001', hint = 'deshecho';
  end if;
  -- Quien lo hizo, en sus primeros 10 minutos; después (o de otro), solo el jefe titular.
  if not v_titular and exists (select from public.programacion_cambios c
                                where c.servicio_id = v_servicio and c.lote = p_lote
                                  and (c.por is distinct from v_quien or now() > c.en + interval '10 minutes')) then
    raise exception 'Pasaron más de 10 minutos: pídele al jefe que la regrese' using errcode = '42501', hint = 'deshacer_vencido';
  end if;
  -- Tomar todas (en orden de id) y comprobar que siguen donde las dejó ese cambio.
  for r in select * from public.programacion_cambios c
            where c.servicio_id = v_servicio and c.lote = p_lote order by c.programacion_id loop
    p := app.quirofano_tomar_propia(r.programacion_id, null, v_servicio);
    if p.sala_id is distinct from (r.despues ->> 'sala_id')::uuid or p.inicio <> (r.despues ->> 'inicio')::timestamptz
       or p.fin <> (r.despues ->> 'fin')::timestamptz
       or exists (select from public.programacion_cambios c2
                   where c2.programacion_id = p.id and c2.servicio_id = v_servicio and c2.orden > r.orden and c2.lote <> p_lote) then
      raise exception 'Esa cirugía cambió después; muévela de nuevo' using errcode = 'P0001', hint = 'cambio_posterior';
    end if;
    perform app.quirofano_puede_mover(v_unidad, p.fecha, (r.antes ->> 'fecha')::date);
    v_claves := v_claves || (p.sala_id || '/' || p.fecha) || ((r.antes ->> 'sala_id') || '/' || (r.antes ->> 'fecha'));
  end loop;
  perform app.quirofano_candados(v_claves);
  begin
    set constraints public.programaciones_sin_traslape deferred;
    for r in select * from public.programacion_cambios c
              where c.servicio_id = v_servicio and c.lote = p_lote order by c.programacion_id loop
      v_lugar := app.quirofano_lugar(v_unidad, (r.antes ->> 'sala_id')::uuid, (r.antes ->> 'inicio')::timestamptz,
                                     v_propio, (select app.quirofano_es_piso(x) from public.programaciones_quirofano x
                                                 where x.id = r.programacion_id));
      update public.programaciones_quirofano
         set sala_id = (r.antes ->> 'sala_id')::uuid, fecha = (v_lugar ->> 'fecha')::date,
             turno = (v_lugar ->> 'turno')::public.turno_quirurgico,
             inicio = (r.antes ->> 'inicio')::timestamptz, fin = (r.antes ->> 'fin')::timestamptz,
             estado = (v_lugar ->> 'estado')::public.estado_programacion, ciclo_id = (v_lugar ->> 'ciclo_id')::uuid
       where id = r.programacion_id;
    end loop;
    set constraints public.programaciones_sin_traslape immediate;
  exception when exclusion_violation then
    raise exception 'Ese lugar ya se ocupó; no se puede regresar' using errcode = 'P0001', hint = 'no_alcanza';
  end;
  for r in select * from public.programacion_cambios c
            where c.servicio_id = v_servicio and c.lote = p_lote order by c.programacion_id loop
    select * into q from public.programaciones_quirofano where id = r.programacion_id;
    v_avisos := v_avisos || app.quirofano_cambio_de_dia(q, (r.despues ->> 'fecha')::date);
    insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues, lote,
                                             deshace_lote, por)
    values (v_unidad, v_servicio, q.id, 'deshecha', r.despues, app.programacion_foto(q), v_lote, p_lote, v_quien);
    n := n + 1;
  end loop;
  return jsonb_build_object('lote', v_lote, 'deshechas', n, 'avisos', v_avisos);
end $$;
revoke all on function app.fn_deshacer_cambio(uuid) from public, anon, authenticated, service_role;
grant execute on function app.fn_deshacer_cambio(uuid) to authenticated;


-- ── 5. Cola de Piso: el letrero de laboratorios alterados (parche en sitio de 0980) ─────────────
-- El paciente que Piso dejó «Programar de todos modos» con laboratorios alterados lleva sus textos
-- («Hb 9.9, menor de 10»): la hoja de programar los pinta en rojo y manda la confirmación.
do $$
declare
  d text := pg_get_functiondef('app.cola_piso()'::regprocedure);
  viejo text := $v$'detenido', v_det,$v$;
begin
  if (length(d) - length(replace(d, viejo, ''))) / length(viejo) <> 1 then
    raise exception '0986: app.cola_piso cambió; revisa el parche de labs_alterados';
  end if;
  execute replace(d, viejo, viejo || $v$
      'labs_alterados', case when j ? 'labs_alterados' then
                          coalesce((select jsonb_agg(x ->> 'texto') from jsonb_array_elements(j -> 'labs_alterados' -> 'valores') x), '[]'::jsonb)
                        end,$v$);
end $$;
