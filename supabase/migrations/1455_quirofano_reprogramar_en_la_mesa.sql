-- 1455 · Quirófano: «Reprogramar» desde la mesa de la colegiada.
--
--  · La cola de la mesa trae también las suspendidas por reprogramar, de la misma lista de «Mi servicio» (app.suspendidas_de).
--    Quien modera ve las de otro servicio solo si su jefe las subió, como las demás, y sin la causa.
--  · Apartar una suspendida la reprograma: es la misma cirugía, y su suspensión queda resuelta con el lugar nuevo.
--    Quitarle ese lugar, aquí o en «Mi servicio», la regresa a suspendida: la misma suspensión, sin contarla de nuevo.
--  · Si algo la detiene, sale con lo que falta y no se aparta.
--  · app.cola_suspendidas dice si estaba en una sala de la colegiada: ahí se reprograma en la mesa.

-- Las suspendidas por reprogramar de un servicio (antes, el cuerpo de app.cola_suspendidas).
create function app.suspendidas_de(p_unidad uuid, p_servicio uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_zona text := app.zona_horaria_unidad(p_unidad);
  v_sh uuid := (select h.id from public.servicios_hospital h
                 where h.unidad_id = p_unidad and h.servicio_argus_id = p_servicio and h.quitado_en is null);
  r record;
  e public.estancias;
  j jsonb;
  m public.solicitudes_material;
  v_motivo text;
  out jsonb := '[]'::jsonb;
begin
  for r in
    select s.id as suspension_id, s.causa, s.grupo, s.detalle, s.que_falta, s.registrada_en,
           (select x.nombre_completo from public.personal x where x.id = s.registrada_por) as por,
           c.*, pq.sala_id as antes_sala, pq.inicio as antes_inicio, pq.duracion_min as antes_duracion,
           pa.nombre_completo as paciente_nombre, pa.nss as paciente_nss, pa.agregado as paciente_agregado,
           pa.tipo_sangre as paciente_tipo_sangre
      from public.cirugia_suspensiones s
      join public.cirugias c on c.id = s.cirugia_id and c.servicio_id = p_servicio
      join public.pacientes pa on pa.id = c.paciente_id
      left join public.programaciones_quirofano pq on pq.id = s.programacion_id and pq.servicio_id = p_servicio
     where s.servicio_id = p_servicio and s.unidad_id = p_unidad and s.tipo = 'suspendida'
       and s.resuelta_en is null and s.anulada_en is null and c.estado = 'suspendida'
       and coalesce(s.egreso_estancia_id, s.salida_estancia_id) is null  -- 1424
     order by s.registrada_en, s.id
  loop
    e := null;
    v_motivo := null;
    if r.estancia_id is not null then
      select * into e from public.estancias x
       where x.id = r.estancia_id and x.servicio_id = p_servicio;
      if e.egreso_en is not null or e.invalidada_en is not null then
        v_motivo := 'Ya salió del censo';
      else
        j := app.protocolo_juicio(e, app.semaforo_prequirurgico(e));
        if e.estado <> 'listo_para_programar' or not coalesce((j ->> 'listo')::boolean, false) then
          v_motivo := coalesce('Todavía no está listo para programar: '
                               || (select string_agg(x ->> 'texto', '; ') from jsonb_array_elements(j -> 'motivos') x),
                               'Todavía no está listo para programar');
        end if;
      end if;
    end if;
    select * into m from public.solicitudes_material x
     where x.servicio_id = p_servicio and x.cirugia_id = r.id and x.anulada_en is null;
    out := out || jsonb_build_object(
      'cirugia_id', r.id, 'suspension_id', r.suspension_id, 'version', r.version,
      'origen', case when r.estancia_id is not null then 'piso' else 'externa' end,
      'estancia_id', r.estancia_id,
      'paciente', r.paciente_nombre, 'nss', r.paciente_nss, 'agregado', r.paciente_agregado,
      'edad', app.quirofano_edad(r.paciente_id, app.hoy_de_la_unidad(p_unidad), e.edad_al_ingreso),
      'cama', e.cama, 'dias_estancia', case when e.id is not null then app.dias_estancia(e) end,
      'diagnostico', coalesce(app.diagnostico_de_cirugia(r.diagnostico_texto, r.diagnostico_cie10), ''),
      'diagnostico_cie10', coalesce(r.diagnostico_cie10, ''),
      'procedimiento', coalesce(app.quirofano_nombre_cie9(r.procedimiento_planeado_texto, r.procedimiento_planeado_cie9), ''),
      'procedimiento_cie9', coalesce(r.procedimiento_planeado_cie9, ''),
      'cirujano', coalesce((select x.nombre_completo from public.personal x where x.id = r.cirujano_id), ''),
      'material', case when m.id is not null then jsonb_build_object('nombre', m.nombre, 'estado', m.estado) end,
      'sangre', case when r.sangre_paquetes is not null
                     then jsonb_build_object('paquetes', r.sangre_paquetes, 'tipo', r.sangre_tipo) end,
      'tipo_sangre', r.paciente_tipo_sangre,
      'duracion_min', r.antes_duracion,
      'colegiada', r.antes_sala is not null and app.sala_propia_de(p_unidad, r.antes_sala) is distinct from v_sh,
      'suspension', jsonb_build_object(
        'fecha', app.fecha_local(r.registrada_en, v_zona),
        'lugar', case when r.antes_inicio is not null then
                   coalesce((select x.nombre from public.salas x where x.id = r.antes_sala), '') || ' · '
                   || app.fecha_dia_mes(app.fecha_local(r.antes_inicio, v_zona)) || ' · '
                   || to_char(r.antes_inicio at time zone v_zona, 'HH24:MI') else '' end,
        'grupo', r.grupo, 'causa', r.causa, 'causa_texto', app.causa_con_grupo(r.causa),
        'inherente', app.causa_inherente(r.causa),
        'detalle', r.detalle, 'que_falta', r.que_falta, 'por', r.por,
        'reprogramable', v_motivo is null, 'motivo', v_motivo));
  end loop;
  return out;
end $$;

create or replace function app.cola_suspendidas() returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select app.suspendidas_de(app.unidad_id(), app.quirofano_exigir_servicio())
$$;

-- Una de esas como renglón de la cola de la mesa. p_propia: es del servicio de quien mira; solo entonces lleva la causa.
create function app.mesa_item_suspendida(p_unidad uuid, x jsonb, p_ver boolean, p_propia boolean) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_ref jsonb := jsonb_build_object('tipo', 'cirugia', 'id', x -> 'cirugia_id');
  pr jsonb := app.mesa_protocolo(p_unidad, 'cirugia', (x ->> 'cirugia_id')::uuid);
  i jsonb;
  v_no text := case when pr ->> 'estado' = 'programada' then 'Ya tiene otra cirugía programada'
                    when x ->> 'estancia_id' is not null and not exists (
                           select from public.estancias e where e.id = (x ->> 'estancia_id')::uuid and e.unidad_id = p_unidad
                             and e.egreso_en is null and e.invalidada_en is null) then 'Ya salió del censo'
                    when x ->> 'procedimiento_cie9' = '' then 'Falta el código de la operación' end;
begin
  i := app.mesa_item_json(p_unidad, case when x ->> 'estancia_id' is null then 'cirugia' else 'estancia' end,
                          coalesce(x ->> 'estancia_id', x ->> 'cirugia_id')::uuid, p_ver);
  if v_no is not null then
    pr := pr || jsonb_build_object('completo', false, 'falta', jsonb_build_array(v_no));
  end if;
  return i || jsonb_build_object(
    'ref', v_ref, 'version', x -> 'version',
    'codigo', nullif(x ->> 'procedimiento_cie9', ''), 'complemento', x -> 'procedimiento', 'cirujano', nullif(x ->> 'cirujano', ''),
    'duracionMin', coalesce(x -> 'duracion_min', i -> 'duracionMin'),
    'protocolo', app.mesa_protocolo_json(pr), 'faltaCodigo', '{"operacion": false, "diagnostico": false}'::jsonb,
    'suspendida', jsonb_build_object('fecha', x -> 'suspension' -> 'fecha',
                                     'causa', case when p_propia then x -> 'suspension' ->> 'causa_texto' end,
                                     'falta', case when p_propia then x -> 'suspension' ->> 'que_falta' end));
end $$;

create or replace function app.mesa_cola(p_servicio_hospital uuid default null) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s jsonb := app.mesa_sesion_json();
  v_unidad uuid := (s ->> 'unidad')::uuid;
  v_mod boolean := coalesce((s ->> 'moderador')::boolean, false);
  h record;
  v_propia boolean;
  out jsonb := '[]'::jsonb;
  v_ver boolean;
  r jsonb;
begin
  if not v_mod and s ->> 'rol' <> 'jefe' then
    raise exception 'Solo el jefe de un servicio y el moderador ven la cola' using errcode = '42501';
  end if;
  if not v_mod then
    p_servicio_hospital := (s ->> 'sh')::uuid;
  end if;
  for h in select x.id, x.servicio_argus_id from public.servicios_hospital x
            where x.unidad_id = v_unidad and x.quitado_en is null and x.opera
              and (p_servicio_hospital is null or x.id = p_servicio_hospital)
            order by x.orden, x.nombre loop
    v_propia := h.id::text = s ->> 'sh';
    v_ver := v_mod or v_propia;
    -- Pendientes de la colegiada (lo que el servicio subió).
    out := out || coalesce((select jsonb_agg(app.mesa_item_json(v_unidad, 'pendiente', x.id, v_ver) order by x.creado_en)
                              from public.colegiada_pendientes x
                             where x.unidad_id = v_unidad and x.servicio_hospital_id = h.id and x.estado = 'pendiente'
                               and x.solicitud_id is null), '[]'::jsonb);
    if h.servicio_argus_id is not null then
      -- Piso: los del censo con protocolo, sin cirugía programada ni suspensión abierta.
      out := out || coalesce((select jsonb_agg(app.mesa_item_json(v_unidad, 'estancia', e.id, v_ver) order by e.ingreso_en)
                                from public.estancias e
                               where e.servicio_id = h.servicio_argus_id and e.unidad_id = v_unidad
                                 and e.egreso_en is null and e.invalidada_en is null and e.requiere_protocolo
                                 and e.estado in ('recien_ingresado', 'listo_para_programar')
                                 and not exists (select from public.cirugias c2 where c2.estancia_id = e.id
                                                   and c2.servicio_id = e.servicio_id and c2.estado = 'programada')
                                 and not exists (select from public.cirugia_suspensiones s2
                                                  join public.cirugias c3 on c3.id = s2.cirugia_id
                                                 where s2.servicio_id = e.servicio_id and c3.estancia_id = e.id
                                                   and s2.tipo = 'suspendida' and s2.resuelta_en is null
                                                   and s2.anulada_en is null and c3.estado = 'suspendida')
                                 and (v_propia or exists (select from public.mesa_cirugia_datos d
                                                           where d.unidad_id = v_unidad and d.ref_tipo = 'estancia'
                                                             and d.ref_id = e.id and d.subida_en is not null))), '[]'::jsonb);
      -- Consulta externa: las cirugías en cola.
      out := out || coalesce((select jsonb_agg(app.mesa_item_json(v_unidad, 'cirugia', c.id, v_ver) order by c.solicitada_en)
                                from public.cirugias c
                               where c.servicio_id = h.servicio_argus_id and c.unidad_id = v_unidad
                                 and c.origen = 'externa' and c.estado = 'en_cola' and c.estancia_id is null
                                 and (v_propia or exists (select from public.mesa_cirugia_datos d
                                                           where d.unidad_id = v_unidad and d.ref_tipo = 'cirugia'
                                                             and d.ref_id = c.id and d.subida_en is not null))), '[]'::jsonb);
      -- 1455: las suspendidas por reprogramar, de la misma lista de «Mi servicio».
      for r in select x from jsonb_array_elements(app.suspendidas_de(v_unidad, h.servicio_argus_id)) with ordinality z (x, o) order by o loop
        if v_propia or exists (select from public.mesa_cirugia_datos d
                                where d.unidad_id = v_unidad and d.subida_en is not null
                                  and (d.ref_tipo, d.ref_id) = (case when r ->> 'estancia_id' is null then 'cirugia' else 'estancia' end,
                                                                coalesce(r ->> 'estancia_id', r ->> 'cirugia_id')::uuid)) then
          out := out || app.mesa_item_suspendida(v_unidad, r, v_ver, v_propia);
        end if;
      end loop;
    end if;
  end loop;
  return out;
end $$;

-- La suspensión abierta de una cirugía (nula si no está suspendida). La que quitó un egreso no se reprograma (1424).
create function app.suspension_abierta(p_unidad uuid, p_ref_tipo text, p_ref_id uuid) returns public.cirugia_suspensiones
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select s.* from public.cirugia_suspensiones s join public.cirugias c on c.id = s.cirugia_id and c.servicio_id = s.servicio_id
   where p_ref_tipo = 'cirugia' and s.cirugia_id = p_ref_id and s.unidad_id = p_unidad and s.tipo = 'suspendida'
     and s.resuelta_en is null and s.anulada_en is null and c.estado = 'suspendida'
     and coalesce(s.egreso_estancia_id, s.salida_estancia_id) is null
$$;

-- Vuelve a la cola para darle lugar en ese mismo guardado (como app.fn_ms_reprogramar). Nula: no estaba suspendida.
create function app.suspension_resolver(p_unidad uuid, p_ref_tipo text, p_ref_id uuid) returns public.cirugia_suspensiones
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.cirugia_suspensiones;
begin
  if p_ref_tipo <> 'cirugia' then
    return null;
  end if;
  perform from public.cirugias c where c.id = p_ref_id and c.unidad_id = p_unidad for update;
  s := app.suspension_abierta(p_unidad, p_ref_tipo, p_ref_id);
  if s.id is not null then
    update public.cirugias set estado = 'en_cola' where id = p_ref_id and unidad_id = p_unidad;
    update public.cirugia_suspensiones set resuelta_en = now() where id = s.id and unidad_id = p_unidad;
  end if;
  return s;
end $$;

-- Al quitarle el lugar con el que se reprogramó, vuelve a estar suspendida: es la misma suspensión, con su fecha y su causa.
-- La que quitó un egreso solo la regresa deshacer el egreso (1424).
create function app.suspension_regresar(p public.programaciones_quirofano) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.cirugia_suspensiones;
begin
  -- La que se resolvió con este lugar: si después hubo otra, este lugar ya se había soltado.
  select * into s from public.cirugia_suspensiones x
   where x.unidad_id = p.unidad_id and x.cirugia_id = p.cirugia_id and x.reprogramada_en_id = p.id and x.tipo = 'suspendida'
     and x.resuelta_en is not null and x.anulada_en is null and coalesce(x.egreso_estancia_id, x.salida_estancia_id) is null
     for update;
  if s.id is null then
    return;
  end if;
  update public.cirugias set estado = 'suspendida' where unidad_id = p.unidad_id and id = p.cirugia_id;
  perform set_config('app.suspension_regresa', s.id::text, true);
  update public.cirugia_suspensiones set resuelta_en = null, reprogramada_en_id = null where unidad_id = p.unidad_id and id = s.id;
  perform set_config('app.suspension_regresa', '', true);
end $$;

-- Al deshacer «Reprogramar», la que regresó tiene que ser esa.
create function app.suspension_exigir(p_abierta uuid, p_deshacer jsonb) returns void
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
begin
  if p_deshacer ->> 'suspension_id' is not null and p_abierta is distinct from (p_deshacer ->> 'suspension_id')::uuid then
    raise exception 'Esa suspensión ya no es la última de la cirugía' using errcode = 'P0001', hint = 'estado';
  end if;
end $$;

-- Igual que en la 1453, y con las suspendidas.
create or replace function app.mesa_apartar_interno(
  c jsonb, p_ref_tipo text, p_ref_id uuid, p_sala uuid, p_fecha date, p_turno public.turno_quirurgico, p_espacio integer,
  p_completo boolean, p_duracion_min integer, p_forzar boolean, p_clave uuid, p_visto jsonb default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_quien uuid := (c ->> 'personal_id')::uuid;
  v_mod boolean := coalesce((c ->> 'moderador')::boolean, false);
  r jsonb;
  pr jsonb;
  ab jsonb;
  lu jsonb;
  dst jsonb;
  v_no text;
  v_dur integer;
  v_sh uuid;
  v_esp integer := case when coalesce(p_completo, false) then 1 else p_espacio end;
  k public.mesa_prestamos;
  p public.programaciones_quirofano;
  v_avisos jsonb := '[]'::jsonb;
  viva public.programaciones_quirofano;
  v_ahora jsonb;
  sus public.cirugia_suspensiones;
begin
  if not v_mod and c ->> 'rol' <> 'jefe' then
    raise exception 'Ves la mesa; no apartas lugares' using errcode = '42501';
  end if;
  if p_clave is not null then
    select * into p from public.programaciones_quirofano x where x.unidad_id = v_unidad and x.clave_idempotencia = p_clave;
    if p.id is not null then
      p := app.programacion_repetida(v_unidad, p.id, null, jsonb_build_object('quedo', jsonb_build_object('colocada_en', p.creado_en,
             'lugar', app.lugar_json(p_sala, p_fecha, p_turno, p_espacio, p_completo))));
      return app.mesa_respuesta(p, '[]'::jsonb) || jsonb_build_object('repetido', true);
    end if;
  end if;
  if p_sala is null or p_fecha is null or p_turno is null then
    raise exception 'Elige el lugar' using errcode = '22023', hint = 'lugar';
  end if;
  r := app.mesa_ref_normal(v_unidad, p_ref_tipo, p_ref_id);
  -- 1455: apartar una suspendida la reprograma. Lo que le falta se juzga por esa cirugía, no por el paciente.
  sus := app.suspension_abierta(v_unidad, p_ref_tipo, p_ref_id);
  if sus.id is null then
    pr := app.mesa_protocolo(v_unidad, r ->> 'tipo', (r ->> 'id')::uuid);
  else
    pr := app.mesa_protocolo(v_unidad, 'cirugia', p_ref_id);
    if pr ->> 'estado' = 'suspendida' then
      pr := pr || '{"estado": "pendiente"}';
    end if;
  end if;
  if not coalesce((pr ->> 'existe')::boolean, false) then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  v_sh := (pr ->> 'servicio_hospital_id')::uuid;
  if v_sh is null then
    raise exception 'Ese servicio no está en el quirófano del hospital' using errcode = 'P0001';
  end if;
  -- Quién: el jefe, lo de su servicio; el moderador, cualquiera (de otro servicio de Argus, solo lo
  -- que su jefe subió a la colegiada).
  if v_mod then
    if r ->> 'tipo' <> 'pendiente' and v_sh::text is distinct from c ->> 'sh'
       and not exists (select from public.mesa_cirugia_datos d
                        where d.unidad_id = v_unidad and d.ref_tipo = r ->> 'tipo' and d.ref_id = (r ->> 'id')::uuid
                          and d.subida_en is not null) then
      raise exception 'Cirugía no encontrada' using errcode = 'P0002';
    end if;
  elsif not app.mesa_es_suyo(c, v_sh, case when r ->> 'tipo' <> 'pendiente' then (pr ->> 'servicio_id')::uuid end) then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  -- Con lo visto (app.lugar_visto; solo con quirófano protegido) se dice dónde está, quién la puso y cuándo.
  if p_visto is null and pr ->> 'estado' <> 'pendiente' then
    raise exception 'Esa cirugía ya tiene lugar' using errcode = 'P0001', hint = 'estado';
  end if;
  if r ->> 'tipo' = 'pendiente' and exists (select from public.colegiada_pendientes x
                                             where x.id = (r ->> 'id')::uuid and x.unidad_id = v_unidad
                                               and x.solicitud_id is not null) then
    raise exception 'Esa cirugía ya tiene una solicitud por resolver' using errcode = 'P0001', hint = 'solicitada';
  end if;
  ab := app.mesa_turno_abierto(v_unidad, p_sala, p_fecha, p_turno);
  if not exists (select from public.salas s where s.id = p_sala and s.unidad_id = v_unidad and s.quitada_en is null) then
    raise exception 'Sala no encontrada' using errcode = 'P0002';
  end if;
  lu := app.mesa_lugar(c, p_fecha, ab, v_sh);
  perform app.apartar_internamiento(v_unidad, r ->> 'tipo', (r ->> 'id')::uuid);
  if p_visto is not null then
    viva := app.programacion_de_ref(v_unidad, r ->> 'tipo', (r ->> 'id')::uuid, false);
    perform app.programacion_formar(v_unidad, viva.id, p_sala, p_fecha);
    viva := app.programacion_de_ref(v_unidad, r ->> 'tipo', (r ->> 'id')::uuid, true);
    if p_ref_tipo = 'cirugia' and viva.cirugia_id is distinct from p_ref_id then
      viva := null;  -- Otra cirugía del mismo paciente.
    end if;
    if viva.id is null then
      sus := app.suspension_resolver(v_unidad, p_ref_tipo, p_ref_id);
    end if;
    if viva.id is null and app.mesa_protocolo(v_unidad, r ->> 'tipo', (r ->> 'id')::uuid) ->> 'estado' <> 'pendiente' then
      raise exception 'Esa cirugía ya tiene lugar' using errcode = 'P0001', hint = 'estado';
    end if;
    if viva.id is not null and app.programacion_vista(viva) -> 'lugar' = app.lugar_json(p_sala, p_fecha, p_turno, p_espacio, p_completo) then
      return app.mesa_respuesta(viva, app.aviso_se_queda(viva, p_duracion_min)) || jsonb_build_object('repetido', true, 'cambio', false,
        'quedo', app.programacion_vista(viva));
    end if;
  else
    perform app.mesa_bloquear_turno(p_sala, p_fecha);
    sus := app.suspension_resolver(v_unidad, p_ref_tipo, p_ref_id);
  end if;
  -- 1203: el permiso es por espacio (prestado libre: cualquiera; ofrecido: según la fase).
  v_no := app.mesa_no_permitido(ab, v_sh, v_esp, v_mod);
  if v_no is null and coalesce(p_completo, false) then
    v_no := app.mesa_no_completo(ab);
  end if;
  if v_no is not null then
    raise exception '%', v_no using errcode = 'P0001', hint = 'tramo';
  end if;
  if p_visto is not null then
    if viva.id is not null then
      -- El destino se revisa como al apartar, sin quedarse con el préstamo: si no se puede, se dice eso primero.
      begin
        if v_esp is not null then
          k := app.ms_tomar_prestamo(v_unidad, p_sala, p_fecha, p_turno, v_esp);
        end if;
        perform app.mesa_revisar_destino(v_unidad, p_sala, p_fecha, p_turno, p_espacio, p_completo, viva.duracion_min, viva.id,
                                         v_mod, p_forzar);
        raise exception 'Destino revisado' using errcode = 'QX002';
      exception when sqlstate 'QX002' then null;
      end;
    end if;
    v_ahora := app.lugar_ahora(viva, p_visto);
    if viva.id is not null and v_ahora -> 'lugar' <> p_visto -> 'lugar' then
      v_ahora := jsonb_build_object('lugar', v_ahora -> 'lugar' || jsonb_build_object('programacion_id', viva.id, 'ref_id', p_ref_id));
    end if;
    perform app.revisar_guardado('quirofano', 'public.programaciones_quirofano', viva.id, p_visto, v_ahora,
      jsonb_build_object('lugar', app.lugar_json(p_sala, p_fecha, p_turno, p_espacio, p_completo)),
      '{"lugar": ["sala_id", "fecha", "turno", "espacio", "turno_completo"]}');
    if viva.id is not null then
      -- «Poner el mío»: ya se vio dónde está; se mueve de ahí.
      r := app.fn_mesa_mover(viva.id, null, p_sala, p_fecha, p_turno, p_espacio::smallint, p_completo, p_forzar,
                             app.programacion_vista(viva));
      return r || jsonb_build_object('repetido', false, 'avisos', (r -> 'avisos') || app.aviso_se_queda(viva, p_duracion_min));
    end if;
  end if;
  if not coalesce((pr ->> 'completo')::boolean, false) then
    raise exception '%', app.mesa_texto_falta('Falta: ', pr -> 'falta')
      using errcode = 'P0001', hint = 'protocolo';
  end if;
  v_dur := coalesce(p_duracion_min,
                    (select y.duracion_min from public.programaciones_quirofano y where y.id = sus.programacion_id and y.unidad_id = v_unidad),
                    (pr ->> 'duracion_min')::integer,
                    app.mesa_duracion_sugerida(v_unidad, r ->> 'tipo', (r ->> 'id')::uuid));
  -- 1203: el préstamo de ese espacio deja de reservar (lo ocupa la que se aparta).
  if v_esp is not null then
    k := app.ms_tomar_prestamo(v_unidad, p_sala, p_fecha, p_turno, v_esp);
  end if;
  dst := app.mesa_revisar_destino(v_unidad, p_sala, p_fecha, p_turno, p_espacio, p_completo, v_dur, null,
                                  v_mod, p_forzar);
  perform app.mesa_diferir();
  p := app.mesa_crear_programacion(v_unidad, r ->> 'tipo', (r ->> 'id')::uuid, v_sh, p_sala, p_fecha, p_turno,
                                   (dst ->> 'espacio')::integer, coalesce(p_completo, false),
                                   app.instante_en_unidad(v_unidad, p_fecha, (dst ->> 'inicio_min')::integer),
                                   app.instante_en_unidad(v_unidad, p_fecha, (dst ->> 'fin_min')::integer),
                                   (lu ->> 'estado')::public.estado_programacion, lu ->> 'origen', lu ->> 'autorizacion',
                                   lu ->> 'aceptacion', (dst ->> 'forzada')::boolean, v_quien, p_clave,
                                   (lu ->> 'ciclo_id')::uuid);
  if sus.id is not null then
    if p.cirugia_id is distinct from sus.cirugia_id then
      raise exception 'El paciente ya tiene otra cirugía en la cola: apártala primero' using errcode = 'P0001', hint = 'estado';
    end if;
    update public.cirugia_suspensiones set reprogramada_en_id = p.id where id = sus.id and servicio_id = sus.servicio_id;
  end if;
  if k.id is not null then
    update public.mesa_prestamos set tomado_programacion_id = p.id where id = k.id and unidad_id = v_unidad;
  end if;
  -- La duración que se usó queda como la preferida.
  insert into public.mesa_cirugia_datos (unidad_id, servicio_id, ref_tipo, ref_id, servicio_hospital_id, duracion_min,
                                         actualizado_por)
  values (v_unidad, (pr ->> 'servicio_id')::uuid, r ->> 'tipo', (r ->> 'id')::uuid, v_sh, v_dur, v_quien)
  on conflict (unidad_id, ref_tipo, ref_id) do update set duracion_min = excluded.duracion_min
   where public.mesa_cirugia_datos.duracion_min is distinct from excluded.duracion_min;
  perform app.mesa_recalcular(v_unidad, p_sala, p_fecha, p_turno, v_quien);
  perform app.mesa_terminar();
  select * into p from public.programaciones_quirofano x where x.id = p.id;
  perform app.mesa_registrar(v_unidad, (lu ->> 'ciclo_id')::uuid,
                             case when coalesce(p_completo, false) then 'turno_completo'
                                  when lu ->> 'origen' = 'junta' then 'propuesto'
                                  when lu ->> 'origen' = 'extemporaneo' and v_mod then 'extemporaneo_moderador'
                                  else 'apartado' end,
                             p.id, null, v_sh, null, null, v_quien);
  if k.id is not null then
    perform app.mesa_registrar(v_unidad, (lu ->> 'ciclo_id')::uuid, 'prestado_tomado', p.id, null, v_sh,
                               k.servicio_hospital_id, null, v_quien);
  end if;
  if (dst ->> 'forzada')::boolean then
    perform app.mesa_registrar(v_unidad, (lu ->> 'ciclo_id')::uuid, 'forzado', p.id, null, v_sh, null,
                               'Terminaría a las ' || app.mesa_hhmm(app.mesa_minuto_de(v_unidad, p.fecha, p.fin) - 1), v_quien);
    v_avisos := v_avisos || jsonb_build_object('clave', 'forzada', 'texto',
                  'Terminaría a las ' || app.mesa_hhmm(app.mesa_minuto_de(v_unidad, p.fecha, p.fin) - 1)
                  || ': se pasa del fin aprovechable.');
  end if;
  if (lu ->> 'extemporaneo')::boolean then
    perform app.mesa_solicitar(c, p, 'apartar', (lu ->> 'ciclo_id')::uuid, '{}'::jsonb);
  end if;
  if pr ->> 'material' = 'sin_confirmar' then
    v_avisos := v_avisos || jsonb_build_object('clave', 'material_sin_confirmar', 'texto', 'El material aún no está confirmado.');
  end if;
  return app.mesa_respuesta(p, v_avisos) || jsonb_build_object('repetido', false, 'cambio', true, 
    'antes', jsonb_strip_nulls(jsonb_build_object('suspension_id', sus.id)) || '{"lugar": null}', 'quedo', app.programacion_vista(p));
end
$$;

-- Todo lo que quita un lugar pasa por aquí: Mi servicio, la mesa, y lo que se autoriza o no.
create or replace function app.mesa_liberar_interno(
  p_unidad uuid, antes public.programaciones_quirofano, p_quien uuid, p_motivo text, p_deshacer boolean default false)
returns public.programaciones_quirofano
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.programaciones_quirofano;
  c public.cirugias;
begin
  perform set_config('app.mesa_escribe', '1', true);
  if antes.cirugia_otro_id is not null then
    update public.programaciones_quirofano set liberada_en = now(), liberada_motivo = 'cancelada'
     where id = antes.id and unidad_id = p_unidad returning * into p;
    update public.cirugias_otros_servicios
       set cancelada_en = now(), cancelada_motivo = coalesce(left(p_motivo, 300), 'Se liberó en la mesa de la colegiada')
     where id = antes.cirugia_otro_id and unidad_id = p_unidad;
    update public.solicitudes_material set anulada_en = now()
     where unidad_id = p_unidad and cirugia_otro_id = antes.cirugia_otro_id and anulada_en is null;
    update public.colegiada_pendientes
       set estado = 'pendiente', programacion_id = null, programada_en = null, programada_por = null
     where unidad_id = p_unidad and programacion_id = antes.id;
  else
    update public.programaciones_quirofano set liberada_en = now(), liberada_motivo = 'desprogramada'
     where id = antes.id and unidad_id = p_unidad returning * into p;
    begin
      update public.cirugias set estado = 'en_cola', programacion_actual_id = null
       where id = antes.cirugia_id returning * into c;
      update public.solicitudes_material
         set estado = 'solicitado', confirmada_por = null, confirmada_en = null, confirmada_via = null, opcion_confirmada = null
       where servicio_id = c.servicio_id and cirugia_id = c.id and anulada_en is null and estado = 'confirmado'
         and not (p_deshacer and coalesce(confirmada_en < antes.programada_en, false));
      if c.estancia_id is not null then
        perform app.soltar_programado(c.estancia_id);
      end if;
    exception when foreign_key_violation then
      perform app.colegiada_otro_servicio(antes);
      raise;
    end;
  end if;
  update public.mesa_bloqueos set liberado_en = now()
   where unidad_id = p_unidad and programacion_id = antes.id and liberado_en is null;
  insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues, motivo, lote, por)
  values (p_unidad, p.servicio_id, p.id, case when p.cirugia_otro_id is not null then 'cancelada' else 'desprogramada' end,
          app.programacion_foto(antes), null, left(p_motivo, 300), gen_random_uuid(), p_quien);
  if p.cirugia_id is not null then
    perform app.suspension_regresar(p);  -- 1455
  end if;
  return p;
end
$$;

-- Igual que en la 1452; quien regresa la suspensión es app.mesa_liberar_interno.
create or replace function app.fn_ms_desprogramar(
  p_programacion uuid, p_version integer default null, p_visto jsonb default null, p_clave uuid default null,
  p_deshacer jsonb default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.ms_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_quien uuid := (c ->> 'personal_id')::uuid;
  p public.programaciones_quirofano;
  antes public.programaciones_quirofano;
  s public.cirugia_suspensiones;
  v_visto jsonb := app.lugar_visto(p_visto);
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('quirofano');
  v_deshacer jsonb := app.deshacer_visto(p_deshacer, v_protegido);
  v_repetido jsonb;
begin
  perform app.ms_exigir_programar(c);
  v_repetido := app.guardado_repetido(p_clave, 'ms_desprogramar', jsonb_build_array(p_programacion, p_visto, p_deshacer));
  if v_repetido is not null then
    perform app.programacion_repetida(v_unidad, p_programacion, p_visto, v_repetido);
    return v_repetido;
  end if;
  perform app.programacion_formar(v_unidad, p_programacion);
  p := app.ms_tomar(c, p_programacion, case when not v_protegido then p_version end);
  antes := p;
  if p.fecha <= app.hoy_de_la_unidad(v_unidad) then
    raise exception 'Solo se desprograma de mañana en adelante' using errcode = 'P0001', hint = 'hoy';
  end if;
  if v_protegido then
    perform app.revisar_guardado('quirofano', 'public.programaciones_quirofano', p.id, v_visto, app.lugar_ahora(p, v_visto),
      '{"lugar": null}',
      '{"lugar": ["sala_id", "fecha", "turno", "espacio", "turno_completo"]}');
  end if;
  perform app.mesa_diferir();
  -- El cuerpo de «Desprogramar» (0902) es el de la mesa para una de Argus (1152).
  p := app.mesa_liberar_interno(v_unidad, p, v_quien, null, v_deshacer is not null);
  perform app.mesa_recalcular(v_unidad, p.sala_id, p.fecha, p.turno, v_quien);
  perform app.mesa_terminar();
  -- 1455: si se le quitó el lugar con el que se reprogramó, volvió a suspendida.
  s := app.suspension_abierta(v_unidad, 'cirugia', p.cirugia_id);
  perform app.suspension_exigir(s.id, v_deshacer);
  return app.guardado_listo(p_clave, jsonb_build_object('programacion_id', p.id, 'cirugia_id', p.cirugia_id, 'liberada', true,
                            'cambio', true, 'antes', app.programacion_vista(antes), 'suspendida', s.id is not null,
                            'version', p.version,
                            'estado_paciente', (select e.estado from public.cirugias x
                                                  join public.estancias e on e.servicio_id = x.servicio_id and e.id = x.estancia_id
                                                 where x.servicio_id = p.servicio_id and x.id = p.cirugia_id)));
end
$$;

-- Igual que en la 1453, y dice si volvió a suspendida.
create or replace function app.fn_mesa_liberar(
  p_programacion uuid, p_version integer default null, p_visto jsonb default null, p_clave uuid default null,
  p_deshacer jsonb default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.mesa_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_quien uuid := (c ->> 'personal_id')::uuid;
  p public.programaciones_quirofano;
  lu jsonb;
  v_antes text;
  antes public.programaciones_quirofano;
  v_visto jsonb := app.lugar_visto(p_visto);
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('quirofano');
  v_deshacer jsonb := app.deshacer_visto(p_deshacer, v_protegido);
  v_repetido jsonb;
  v_suspendida uuid;
begin
  v_repetido := app.guardado_repetido(p_clave, 'mesa_liberar', jsonb_build_array(p_programacion, p_visto, p_deshacer));
  if v_repetido is not null then
    perform app.programacion_repetida(v_unidad, p_programacion, p_visto, v_repetido || '{"pedido": null}');
    return v_repetido;
  end if;
  perform app.programacion_formar(v_unidad, p_programacion);
  p := app.mesa_tomar(c, p_programacion, case when not v_protegido then p_version end);
  antes := p;
  if app.mesa_por_autorizar(p) is not null then
    raise exception 'Ya tiene un cambio por autorizar' using errcode = 'P0001', hint = 'por_autorizar';
  end if;
  if p.fecha <= app.hoy_de_la_unidad(v_unidad) then
    raise exception 'Solo se libera de mañana en adelante; la de hoy se suspende' using errcode = 'P0001', hint = 'hoy';
  end if;
  lu := app.mesa_lugar(c, p.fecha, app.mesa_turno_abierto(v_unidad, p.sala_id, p.fecha, p.turno), p.servicio_hospital_id);
  if v_protegido then
    perform app.revisar_guardado('quirofano', 'public.programaciones_quirofano', p.id, v_visto, app.lugar_ahora(p, v_visto),
      '{"lugar": null}',
      '{"lugar": ["sala_id", "fecha", "turno", "espacio", "turno_completo"]}');
  end if;
  if (lu ->> 'extemporaneo')::boolean then
    v_antes := p.autorizacion;
    perform set_config('app.mesa_escribe', '1', true);
    update public.programaciones_quirofano set autorizacion = 'por_autorizar'
     where id = p.id and unidad_id = v_unidad returning * into p;
    perform set_config('app.mesa_escribe', '', true);
    perform app.mesa_solicitar(c, p, 'liberar', (lu ->> 'ciclo_id')::uuid,
                               jsonb_build_object('autorizacion_antes', v_antes));
    return app.guardado_listo(p_clave, jsonb_build_object('programacion_id', p.id, 'liberada', false, 'por_autorizar', true,
      'protegido', v_protegido, 'version', p.version, 'cambio', true, 'antes', app.programacion_vista(antes), 'quedo', app.programacion_vista(p),
      'ref', app.mesa_ref_de(antes)));
  end if;
  perform app.mesa_diferir();
  p := app.mesa_liberar_interno(v_unidad, p, v_quien, null, v_deshacer is not null);
  v_suspendida := (app.suspension_abierta(v_unidad, 'cirugia', p.cirugia_id)).id;  -- 1455
  perform app.suspension_exigir(v_suspendida, p_deshacer);
  perform app.mesa_recalcular(v_unidad, p.sala_id, p.fecha, p.turno, v_quien);
  perform app.mesa_terminar();
  perform app.mesa_registrar(v_unidad, (lu ->> 'ciclo_id')::uuid,
                             case when lu ->> 'origen' = 'extemporaneo' then 'extemporaneo_moderador' else 'liberado' end,
                             p.id, null, p.servicio_hospital_id, null, 'liberar', v_quien);
  return app.guardado_listo(p_clave, jsonb_build_object('programacion_id', p.id, 'liberada', true, 'por_autorizar', false,
    'suspendida', v_suspendida is not null, 'protegido', v_protegido, 'cambio', true, 'antes', app.programacion_vista(antes),
    -- Suspendida, volver a apartarla es reprogramar esa cirugía, no la estancia.
    'ref', case when v_suspendida is null then app.mesa_ref_de(antes)
                else jsonb_build_object('tipo', 'cirugia', 'id', antes.cirugia_id) end));
end
$$;

revoke all on function app.suspendidas_de(uuid, uuid), app.mesa_item_suspendida(uuid, jsonb, boolean, boolean),
  app.suspension_abierta(uuid, text, uuid), app.suspension_resolver(uuid, text, uuid),
  app.suspension_regresar(public.programaciones_quirofano), app.suspension_exigir(uuid, jsonb) from public, anon, authenticated, service_role;
