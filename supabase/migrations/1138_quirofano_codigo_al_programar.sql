-- 1138 · Quirófano: el código se pide al programar (decisión de Ángel, 18-dic-2026).
--
-- «El código es obligatorio en todos lados.» Toda cirugía guarda CÓDIGO + COMPLEMENTO del
-- diagnóstico y de la operación (1134–1136). Quedaba una vía que creaba cirugías sin código:
-- app.fn_programar, al programar a un paciente de Piso desde la cola, creaba la cirugía con el
-- texto de estancias.tratamiento_requerido y SIN CIE-9. Ángel eligió «Pedirlo al programar»: si al
-- paciente le falta el código, la hoja de programar lo pide (con su complemento) antes de dar fecha.
--
-- 1. app.fn_programar (última definición: 0986) recibe al final, con default null, el código CIE-9
--    y el complemento de la operación y, si faltaran, los del diagnóstico. Cuando se programa a un
--    paciente de la cola de Piso (p_estancia) y a la cirugía que se crea o que estaba en cola le
--    falta el código de la operación (o el del diagnóstico), lo exige: código del catálogo,
--    quirúrgico (app.cie9_quirurgico, la misma regla del buscador de Quirófano) y complemento con
--    la regla común (app.exigir_complemento). Sin él no programa. Lo que ya trae código no se pide
--    otra vez (lo que llegue se ignora). La consulta externa y las suspendidas que se reprograman
--    (p_cirugia, ya traen su código) no cambian. La falta se reporta DESPUÉS de las reglas del
--    lugar (las mismas de siempre, en el mismo orden); un código mal elegido se reporta al llegar.
--    Todo lo demás, intacto: regla de oro, fases de la colegiada y su ciclo, protocolo, «sin
--    protocolo» y laboratorios alterados con confirmación, material al programar.
--    Cambia la firma: drop + create con los mismos permisos (una sobrecarga haría ambiguas las
--    llamadas de siempre). Los llamadores de antes (fn_reprogramar, 0941) siguen igual.
-- 2. Lo ya programado sin código no se inventa: app.cirugias_sin_codigo() lo lista (las vivas de
--    Piso, programadas de hoy en adelante, sin código de operación o de diagnóstico) y
--    app.fn_completar_codigo(...) lo completa con la misma regla (jefe o suplente). No bloquea
--    mover ni publicar. Nada se escribe en la estancia de Piso: solo la cirugía.

-- ── ¿Es una cirugía? (la regla del buscador de Quirófano, procedimientos-quirurgicos.ts) ─────────
-- Código válido (no un título), de los capítulos 00 a 86, tipo Q de la DGIS (salvo 81.98, un
-- diagnóstico) o una biopsia abierta que la DGIS marca D. La lista de biopsias es la de
-- BIOPSIAS_EN_QUIROFANO (una prueba de vitest comprueba que sigan iguales).
create or replace function app.cie9_quirurgico(p_codigo text)
returns boolean
language sql
stable
set search_path = pg_catalog, public, pg_temp
as $$
  select coalesce((
    select x.valido
       and x.codigo ~ '^[0-9]{2}'
       and substr(x.codigo, 1, 2)::integer between 0 and 86
       and x.codigo <> '81.98'
       and (x.tipo = 'Q'
            or (x.tipo = 'D'
                and (substr(x.codigo, 1, 4) in ('77.4', '80.3')
                     or x.codigo in ('83.21', '01.12', '01.14', '04.12', '22.12', '25.02', '26.12', '31.45',
                                     '33.25', '33.28', '34.26', '41.33', '42.25', '44.15', '45.15', '45.26',
                                     '50.12', '51.13', '52.12', '55.24', '56.34', '57.34', '60.12', '60.14',
                                     '62.12', '68.13', '68.14', '85.12'))))
      from public.cat_cie9 x where x.codigo = p_codigo), false)
$$;

comment on function app.cie9_quirurgico(text) is
  '¿El código CIE-9-MC es una cirugía? La regla del buscador de Quirófano (1138).';

revoke all on function app.cie9_quirurgico(text) from public, anon, authenticated, service_role;

-- ── La operación y el diagnóstico capturados al programar o al completar (internas) ─────────────
-- Devuelven {codigo, texto} ya normalizados o rechazan (22023, en llano, con hint para la hoja).
create or replace function app.operacion_capturada(p_cie9 text, p_texto text)
returns jsonb
language plpgsql
stable
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_cie9 text := app.normalizar_cie9(p_cie9);
  v_texto text := nullif(regexp_replace(btrim(coalesce(p_texto, '')), '\s+', ' ', 'g'), '');
begin
  if v_cie9 is null or not exists (select from public.cat_cie9 x where x.codigo = v_cie9) then
    raise exception 'Falta la operación: búscala y elígela del catálogo CIE-9'
      using errcode = '22023', hint = 'procedimiento';
  end if;
  if not app.cie9_quirurgico(v_cie9) then
    raise exception 'El código % no es una cirugía: elige la operación del catálogo', v_cie9
      using errcode = '22023', hint = 'procedimiento';
  end if;
  if length(v_texto) > 300 then
    raise exception 'La operación es demasiado larga (300 letras)' using errcode = '22023', hint = 'procedimiento';
  end if;
  perform app.exigir_complemento(v_texto, 'cie9', v_cie9, 'procedimiento');
  return jsonb_build_object('codigo', v_cie9, 'texto', v_texto);
end $$;

create or replace function app.diagnostico_capturado(p_cie10 text, p_texto text)
returns jsonb
language plpgsql
stable
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_cie10 text := app.normalizar_cie10(p_cie10);
  v_texto text := nullif(regexp_replace(btrim(coalesce(p_texto, '')), '\s+', ' ', 'g'), '');
begin
  if v_cie10 is null or not exists (select from public.cat_diagnosticos d where d.cie10 = v_cie10) then
    raise exception 'Falta el diagnóstico: búscalo y elígelo del catálogo CIE-10'
      using errcode = '22023', hint = 'diagnostico';
  end if;
  if length(v_texto) > 500 then
    raise exception 'El diagnóstico es demasiado largo (500 letras)' using errcode = '22023', hint = 'diagnostico';
  end if;
  perform app.exigir_complemento(v_texto, 'cie10', v_cie10, 'diagnostico');
  return jsonb_build_object('codigo', v_cie10, 'texto', v_texto);
end $$;

revoke all on function app.operacion_capturada(text, text) from public, anon, authenticated, service_role;
revoke all on function app.diagnostico_capturado(text, text) from public, anon, authenticated, service_role;

-- ── 1. app.fn_programar (desde 0986) ────────────────────────────────────────────────────────
drop function app.fn_programar(uuid, uuid, uuid, timestamptz, integer, uuid, jsonb, text, boolean, uuid);

create function app.fn_programar(p_cirugia uuid, p_estancia uuid, p_sala uuid, p_inicio timestamptz,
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
  -- 1138: de la cola de Piso (la estancia), no una cirugía ya hecha (externa o suspendida).
  v_de_la_cola boolean := p_estancia is not null;
  v_op jsonb;
  v_dx jsonb;
  v_falta text;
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
    -- 1138: el código y su complemento, solo si le faltan (lo que llegue de más se ignora).
    if v_de_la_cola then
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
      values (e.unidad_id, v_servicio, e.paciente_id, e.id, 'piso', v_quien,
              coalesce(v_dx ->> 'codigo', e.diagnostico_cie10),
              case when v_dx is not null then v_dx ->> 'texto' else left(e.diagnostico_texto, 500) end,
              v_op ->> 'codigo',
              case when v_op is not null then v_op ->> 'texto'
                   else left(nullif(btrim(e.tratamiento_requerido), ''), 300) end,
              (v_mat ->> 'requiere')::boolean, 'hospitalizacion')
      returning * into c;
    elsif v_de_la_cola and (v_op is not null or v_dx is not null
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
  -- 1138: sin código no se programa (la hoja lo pide antes de dar fecha).
  if v_falta = 'procedimiento' then
    raise exception 'Falta la operación: búscala en el catálogo CIE-9 y escribe su complemento'
      using errcode = '22023', hint = 'procedimiento';
  elsif v_falta = 'diagnostico' then
    raise exception 'Falta el diagnóstico: búscalo en el catálogo CIE-10 y escribe su complemento'
      using errcode = '22023', hint = 'diagnostico';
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
revoke all on function app.fn_programar(uuid, uuid, uuid, timestamptz, integer, uuid, jsonb, text, boolean, uuid,
                                        text, text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function app.fn_programar(uuid, uuid, uuid, timestamptz, integer, uuid, jsonb, text, boolean, uuid,
                                           text, text, text, text)
  to authenticated;

-- ── 2. Lo ya programado sin código ─────────────────────────────────────────────────────────
-- Las cirugías de Piso vivas (programadas de hoy en adelante en la unidad) a las que les falta el
-- código de la operación o del diagnóstico. Las lee quien lee el tablero del servicio; la pantalla
-- solo la pide para el jefe y su suplente.
create or replace function app.cirugias_sin_codigo()
returns jsonb
language plpgsql
stable security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_servicio uuid := app.quirofano_exigir_servicio();
  v_unidad uuid := app.unidad_id();
begin
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
             'cirugia_id', c.id, 'paciente', pa.nombre_completo, 'cama', e.cama, 'fecha', p.fecha,
             'nombre', app.nombre_de_programacion(p) ->> 'texto',
             'procedimiento', coalesce(app.quirofano_nombre_cie9(c.procedimiento_planeado_texto,
                                                                 c.procedimiento_planeado_cie9), ''),
             'procedimiento_cie9', coalesce(c.procedimiento_planeado_cie9, ''),
             'diagnostico', coalesce(app.diagnostico_de_cirugia(c.diagnostico_texto, c.diagnostico_cie10), ''),
             'diagnostico_cie10', coalesce(c.diagnostico_cie10, ''))
             order by p.fecha, p.inicio, c.id), '[]')
      from public.cirugias c
      join public.programaciones_quirofano p
        on p.id = c.programacion_actual_id and p.servicio_id = c.servicio_id and p.liberada_en is null
      join public.pacientes pa on pa.id = c.paciente_id
      left join public.estancias e on e.id = c.estancia_id and e.servicio_id = c.servicio_id
     where c.servicio_id = v_servicio and c.unidad_id = v_unidad
       and c.estancia_id is not null and c.origen = 'piso' and c.estado = 'programada'
       and p.fecha >= app.hoy_de_la_unidad(v_unidad)
       and (c.procedimiento_planeado_cie9 is null or c.diagnostico_cie10 is null));
end $$;

comment on function app.cirugias_sin_codigo() is
  'Cirugías de Piso programadas (de hoy en adelante) sin código de operación o de diagnóstico (1138).';

revoke all on function app.cirugias_sin_codigo() from public, anon, authenticated, service_role;
grant execute on function app.cirugias_sin_codigo() to authenticated;

-- Completa el código (y su complemento) de una cirugía viva que no lo tiene. Jefe o suplente. Solo
-- lo que falta; lo que ya tiene código no cambia (lo que llegue de más se ignora).
create or replace function app.fn_completar_codigo(p_cirugia uuid, p_procedimiento_cie9 text default null,
                                                   p_procedimiento_texto text default null,
                                                   p_diagnostico_cie10 text default null,
                                                   p_diagnostico_texto text default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.exigir_captura();
  v_unidad uuid := app.unidad_quirofano();
  c public.cirugias;
  v_op jsonb;
  v_dx jsonb;
begin
  perform app.quirofano_exigir_programar(v_unidad);
  select * into c from public.cirugias x
   where x.id = p_cirugia and x.servicio_id = v_servicio and x.unidad_id = v_unidad for update;
  if c.id is null then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  if c.estado not in ('en_cola', 'programada', 'suspendida') then
    raise exception 'Esa cirugía ya se cerró: su código se pone en el cierre' using errcode = 'P0001', hint = 'estado';
  end if;
  if c.procedimiento_planeado_cie9 is null then
    v_op := app.operacion_capturada(p_procedimiento_cie9, p_procedimiento_texto);
  end if;
  if c.diagnostico_cie10 is null then
    v_dx := app.diagnostico_capturado(p_diagnostico_cie10, p_diagnostico_texto);
  end if;
  if v_op is null and v_dx is null then
    return jsonb_build_object('cirugia_id', c.id, 'cambio', false);
  end if;
  update public.cirugias x
     set procedimiento_planeado_cie9 = coalesce(v_op ->> 'codigo', x.procedimiento_planeado_cie9),
         procedimiento_planeado_texto = case when v_op is not null then v_op ->> 'texto'
                                             else x.procedimiento_planeado_texto end,
         diagnostico_cie10 = coalesce(v_dx ->> 'codigo', x.diagnostico_cie10),
         diagnostico_texto = case when v_dx is not null then v_dx ->> 'texto' else x.diagnostico_texto end
   where x.id = c.id;
  return jsonb_build_object('cirugia_id', c.id, 'cambio', true);
end $$;

comment on function app.fn_completar_codigo(uuid, text, text, text, text) is
  'Completa el código CIE-9 (y el CIE-10 si falta) con su complemento de una cirugía viva sin código (1138).';

revoke all on function app.fn_completar_codigo(uuid, text, text, text, text) from public, anon, authenticated, service_role;
grant execute on function app.fn_completar_codigo(uuid, text, text, text, text) to authenticated;
