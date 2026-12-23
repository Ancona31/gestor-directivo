-- 1152 · Mesa de la colegiada (P0): apartar, mover, liberar, duración, propuestas, «no listo» y
-- «Pedir este lugar» (mesa-decisiones.md §2, §4–§7; mesa-plan.md §3.3–§3.4).
--
-- Reglas que cada escritura aplica, en este orden: sesión → rol; ciclo que reparte la fecha y su fase
-- (permiso por fase y rol; fecha pasada no); candado del turno; sala abierta, servicio permitido y
-- tramo de un solo servicio; protocolo completo (duro para todos); espacio libre (o el extra que toca;
-- turno completo solo con el turno vacío); suma (jefe: no cabe; moderador: confirma y queda forzada);
-- crear o cambiar, recalcular los turnos tocados, registro y programacion_cambios.
--
-- Fases (mesa-decisiones §7; aclaración 6): en la carga el jefe aparta lo suyo (apartado); durante la
-- junta (en sesión o congelada) solo acomoda el moderador (propuesto, con aceptación pendiente del
-- jefe); después del cierre lo del jefe queda «por autorizar» (extemporáneo) y lo del moderador se
-- autoriza solo. En el tramo de su propio servicio (sala fija) el jefe aparta directo siempre.
--
-- Varias unidades: la unidad, el servicio del hospital y la persona salen de la sesión en la primera
-- línea (app.mesa_contexto()); todo id se busca dentro de esa unidad (uno de la vecina = no existe).

-- ── 1. Piezas internas ─────────────────────────────────────────────────────────
-- La sesión que escribe en la mesa (con el quirófano estrenado). → {unidad, anfitrion, personal_id,
-- rol, moderador, sh, argus}
create or replace function app.mesa_contexto() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s record;
begin
  select * into s from app.mesa_sesion();
  perform app.colegiada_exigir(s.unidad);
  return jsonb_build_object('unidad', s.unidad, 'anfitrion', s.anfitrion, 'personal_id', s.personal_id, 'rol', s.rol,
                            'moderador', s.moderador, 'sh', s.servicio_hospital, 'argus', s.servicio_argus);
end $$;
revoke all on function app.mesa_contexto() from public, anon, authenticated, service_role;

-- Duración sugerida de una cirugía de la cola: la guardada, la del catálogo del servicio o 120.
create or replace function app.mesa_duracion_sugerida(p_unidad uuid, p_ref_tipo text, p_ref_id uuid) returns integer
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
  if p_ref_tipo = 'pendiente' then
    select x.duracion_min into v from public.colegiada_pendientes x where x.id = p_ref_id and x.unidad_id = p_unidad;
    return coalesce(v, 120);
  end if;
  if p_ref_tipo = 'estancia' then
    select * into c from public.cirugias x
     where x.estancia_id = p_ref_id and x.unidad_id = p_unidad and x.estado in ('en_cola', 'programada')
     order by x.creado_en limit 1;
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
  return coalesce(v, 120);
end $$;
revoke all on function app.mesa_duracion_sugerida(uuid, text, uuid) from public, anon, authenticated, service_role;

-- Una cirugía de Argus de Piso se nombra por su estancia (la cola de Piso es por paciente).
create or replace function app.mesa_ref_normal(p_unidad uuid, p_ref_tipo text, p_ref_id uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_estancia uuid;
begin
  if p_ref_tipo is null or p_ref_tipo not in ('cirugia', 'estancia', 'pendiente') or p_ref_id is null then
    raise exception 'Elige la cirugía' using errcode = '22023', hint = 'ref';
  end if;
  if p_ref_tipo = 'cirugia' then
    select x.estancia_id into v_estancia from public.cirugias x where x.id = p_ref_id and x.unidad_id = p_unidad;
    if v_estancia is not null then
      return jsonb_build_object('tipo', 'estancia', 'id', v_estancia);
    end if;
  end if;
  return jsonb_build_object('tipo', p_ref_tipo, 'id', p_ref_id);
end $$;
revoke all on function app.mesa_ref_normal(uuid, text, uuid) from public, anon, authenticated, service_role;

-- El ref de una programación viva: la pendiente (si vino de una), la estancia (Piso) o la cirugía.
create or replace function app.mesa_ref_de(p public.programaciones_quirofano) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case
    when p.cirugia_otro_id is not null then
      jsonb_build_object('tipo', 'pendiente',
                         'id', (select x.id from public.colegiada_pendientes x
                                 where x.unidad_id = p.unidad_id and x.programacion_id = p.id))
    else
      coalesce((select jsonb_build_object('tipo', 'estancia', 'id', c.estancia_id) from public.cirugias c
                 where c.id = p.cirugia_id and c.estancia_id is not null),
               jsonb_build_object('tipo', 'cirugia', 'id', p.cirugia_id))
  end
$$;
revoke all on function app.mesa_ref_de(public.programaciones_quirofano) from public, anon, authenticated, service_role;

-- ¿Puede esta sesión tocar lo de ese servicio del hospital (y de ese servicio de Argus)?
create or replace function app.mesa_es_suyo(c jsonb, p_sh uuid, p_servicio_argus uuid) returns boolean
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select c ->> 'rol' = 'jefe' and p_sh is not null and p_sh::text = c ->> 'sh'
     and (p_servicio_argus is null or p_servicio_argus::text = c ->> 'argus')
$$;
revoke all on function app.mesa_es_suyo(jsonb, uuid, uuid) from public, anon, authenticated, service_role;

-- El lugar según la fase (§7). p_abierto: el de app.mesa_turno_abierto; p_sh: quién opera.
--   → {ciclo_id, fase, propio, estado, origen, autorizacion, aceptacion, extemporaneo}
--   extemporaneo: un jefe después del cierre (queda por autorizar).
create or replace function app.mesa_lugar(c jsonb, p_fecha date, p_abierto jsonb, p_sh uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_mod boolean := coalesce((c ->> 'moderador')::boolean, false);
  v_regla jsonb;
  v_fase text;
  v_propio boolean := p_abierto ->> 'solo_servicio_hospital_id' is not null
                      and p_abierto ->> 'solo_servicio_hospital_id' = p_sh::text;
  v_ajeno boolean := v_mod and p_sh::text is distinct from c ->> 'sh';
begin
  if p_fecha < app.hoy_de_la_unidad(v_unidad) then
    raise exception 'Esa fecha ya pasó' using errcode = 'P0001', hint = 'pasado';
  end if;
  v_regla := app.colegiada_regla_carga(v_unidad, p_fecha, true);
  v_fase := coalesce(v_regla ->> 'fase', 'por_abrir');
  if not v_mod and c ->> 'rol' <> 'jefe' then
    raise exception 'Ves la mesa; no apartas lugares' using errcode = '42501';
  end if;
  if v_fase = 'carga' or (v_propio and not v_mod and v_fase not in ('en_sesion', 'congelada'))
     or (v_propio and v_mod and v_fase in ('por_abrir', 'pausada')) then
    return jsonb_build_object('ciclo_id', v_regla ->> 'ciclo_id', 'fase', v_fase, 'propio', v_propio,
                              'estado', case when v_propio then 'programada' else 'propuesta' end,
                              'origen', 'apartado', 'autorizacion', null, 'aceptacion', null, 'extemporaneo', false);
  end if;
  if v_fase in ('en_sesion', 'congelada') then
    if not v_mod then
      raise exception 'Durante la junta acomoda el moderador; tú aceptas o no lo que te propone'
        using errcode = 'P0001', hint = 'fase';
    end if;
    return jsonb_build_object('ciclo_id', v_regla ->> 'ciclo_id', 'fase', v_fase, 'propio', v_propio,
                              'estado', 'propuesta', 'origen', 'junta', 'autorizacion', null,
                              'aceptacion', case when v_ajeno then 'pendiente' end, 'extemporaneo', false);
  end if;
  if v_fase = 'cerrada' then
    return jsonb_build_object('ciclo_id', v_regla ->> 'ciclo_id', 'fase', v_fase, 'propio', v_propio,
                              'estado', case when v_mod then 'programada' else 'propuesta' end,
                              'origen', 'extemporaneo',
                              'autorizacion', case when v_mod then 'autorizada' else 'por_autorizar' end,
                              'aceptacion', null, 'extemporaneo', not v_mod);
  end if;
  raise exception '%', case when v_regla ->> 'ciclo_id' is null and v_fase = 'por_abrir'
                            then 'Esa semana todavía no se reparte en la colegiada'
                            else coalesce(app.colegiada_motivo_fase(v_fase::public.fase_ciclo), 'Ahora no se aparta') end
    using errcode = 'P0001', hint = 'fase';
end $$;
revoke all on function app.mesa_lugar(jsonb, date, jsonb, uuid) from public, anon, authenticated, service_role;

-- «Sala 3 · mié 6 · TM» (espejo: lugarTexto de textos.ts, sin el espacio).
create or replace function app.mesa_lugar_texto(p_unidad uuid, p_sala uuid, p_fecha date, p_turno public.turno_quirurgico)
returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select concat_ws(' · ', (select s.nombre from public.salas s where s.id = p_sala and s.unidad_id = p_unidad),
                   (array['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'])[extract(isodow from p_fecha)::integer]
                     || ' ' || extract(day from p_fecha)::integer,
                   case when app.mesa_jornada(p_fecha) = 'acumulada'
                        then (case p_turno when 'matutino' then 'Mañana' when 'vespertino' then 'Tarde' else 'Noche' end)
                        else (case p_turno when 'matutino' then 'TM' when 'vespertino' then 'TV' else 'TN' end) end)
$$;
revoke all on function app.mesa_lugar_texto(uuid, uuid, date, public.turno_quirurgico) from public, anon, authenticated, service_role;

-- Revisa el espacio destino (§4.4, §4.5) y la suma (§4.3). Devuelve la cadena con la nueva y si
-- quedó forzada. p_forzar: el moderador ya confirmó; p_puede_forzar: es moderador.
--   → {horas (mesa_horas con la nueva), forzada, inicio_min, fin_min, espacio}
create or replace function app.mesa_revisar_destino(p_unidad uuid, p_sala uuid, p_fecha date, p_turno public.turno_quirurgico,
                                                    p_espacio integer, p_completo boolean, p_duracion integer,
                                                    p_excluir uuid, p_puede_forzar boolean, p_forzar boolean)
returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  h0 jsonb;
  h jsonb;
  f jsonb;
  v_espacio integer := case when coalesce(p_completo, false) then 1 else p_espacio end;
begin
  if p_duracion is null or p_duracion < 10 or p_duracion > 960 then
    raise exception 'Pon la duración de la cirugía (de 10 minutos a 16 horas)' using errcode = '22023', hint = 'duracion';
  end if;
  h0 := app.mesa_horas(p_unidad, p_sala, p_fecha, p_turno, jsonb_build_object('excluir', p_excluir));
  if coalesce(p_completo, false) then
    if jsonb_array_length(h0 -> 'filas') > 0 then
      raise exception 'Turno completo solo con el turno vacío' using errcode = 'P0001', hint = 'no_vacio';
    end if;
  else
    if v_espacio is null or v_espacio < 1 or v_espacio > 24 then
      raise exception 'Elige el espacio' using errcode = '22023', hint = 'espacio';
    end if;
    if (h0 ->> 'completo')::boolean or (h0 -> 'ocupados') @> to_jsonb(v_espacio) then
      raise exception 'Ese espacio se acaba de ocupar' using errcode = 'P0001', hint = 'ocupado';
    end if;
    if v_espacio > (h0 ->> 'n')::integer and v_espacio is distinct from (h0 ->> 'extra_libre')::integer then
      raise exception 'Ese espacio ya no está disponible' using errcode = 'P0001', hint = 'ocupado';
    end if;
  end if;
  h := app.mesa_horas(p_unidad, p_sala, p_fecha, p_turno,
                      jsonb_build_object('excluir', p_excluir, 'espacio', v_espacio, 'completo', coalesce(p_completo, false),
                                         'duracion_min', p_duracion));
  select x into f from jsonb_array_elements(h -> 'filas') x where (x ->> 'nueva')::boolean;
  if (h ->> 'fin_cadena')::integer > (h ->> 'f')::integer then
    if not coalesce(p_puede_forzar, false) then
      raise exception 'No cabe: terminaría a las % y el turno se aprovecha hasta las %',
        app.mesa_hhmm((h ->> 'fin_cadena')::integer - 1), app.mesa_hhmm((h ->> 'f')::integer)
        using errcode = 'P0001', hint = 'no_cabe';
    end if;
    if not coalesce(p_forzar, false) then
      raise exception 'Terminaría a las %', app.mesa_hhmm((h ->> 'fin_cadena')::integer - 1)
        using errcode = 'P0001', hint = 'confirmar_forzar';
    end if;
    return jsonb_build_object('horas', h, 'forzada', true, 'inicio_min', (f ->> 'inicio_min')::integer,
                              'fin_min', (f ->> 'fin_min')::integer, 'espacio', v_espacio);
  end if;
  return jsonb_build_object('horas', h, 'forzada', false, 'inicio_min', (f ->> 'inicio_min')::integer,
                            'fin_min', (f ->> 'fin_min')::integer, 'espacio', v_espacio);
end $$;
revoke all on function app.mesa_revisar_destino(uuid, uuid, date, public.turno_quirurgico, integer, boolean, integer, uuid, boolean, boolean)
  from public, anon, authenticated, service_role;

-- Crea la cirugía (si hace falta) y su programación en un lugar ya revisado, con inicio y fin ya
-- calculados. Mismos efectos que hoy: Piso (estancia «Programado», preparación, material) y
-- pendientes (cirugía corta, material, pendiente «programada»). Llamar entre mesa_diferir y
-- mesa_terminar. Interna.
create or replace function app.mesa_crear_programacion(p_unidad uuid, p_ref_tipo text, p_ref_id uuid, p_sh uuid,
                                                       p_sala uuid, p_fecha date, p_turno public.turno_quirurgico,
                                                       p_espacio integer, p_completo boolean, p_inicio timestamptz,
                                                       p_fin timestamptz, p_estado public.estado_programacion,
                                                       p_origen text, p_autorizacion text, p_aceptacion text,
                                                       p_forzada boolean, p_quien uuid, p_clave uuid, p_ciclo uuid)
returns public.programaciones_quirofano
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  x public.colegiada_pendientes;
  e public.estancias;
  c public.cirugias;
  o public.cirugias_otros_servicios;
  p public.programaciones_quirofano;
  d jsonb;
  v_mat jsonb;
  v_dur integer := (extract(epoch from p_fin - p_inicio) / 60)::integer;
  v_serv uuid;
begin
  if p_ref_tipo = 'pendiente' then
    select * into x from public.colegiada_pendientes y where y.id = p_ref_id and y.unidad_id = p_unidad for update;
    if x.id is null then
      raise exception 'Cirugía pendiente no encontrada' using errcode = 'P0002';
    end if;
    perform app.colegiada_pendiente_libre(x);
    d := app.colegiada_cirugia_corta(app.colegiada_pendiente_corta(x, v_dur));
    insert into public.cirugias_otros_servicios (unidad_id, servicio_id, servicio_hospital_id, paciente_nombre, nss,
                                                 agregado, edad, diagnostico_cie10, diagnostico_texto,
                                                 procedimiento_cie9, procedimiento_texto, cirujano_nombre,
                                                 requiere_material, material_texto, sangre_paquetes, sangre_tipo,
                                                 capturada_por, clave_idempotencia)
    values (p_unidad, x.servicio_id, x.servicio_hospital_id, d ->> 'paciente', d ->> 'nss', d ->> 'agregado',
            (d ->> 'edad')::smallint, d ->> 'diagnostico_cie10', left(d ->> 'diagnostico', 500),
            d ->> 'procedimiento_cie9', left(d ->> 'procedimiento', 300), d ->> 'cirujano',
            (d ->> 'material')::boolean, d ->> 'material_texto', (d ->> 'sangre_paquetes')::smallint,
            d ->> 'sangre_tipo', p_quien, p_clave)
    returning * into o;
    begin
      insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno,
                                                   inicio, fin, cirugia_otro_id, estado, ciclo_id, programada_por,
                                                   clave_idempotencia, espacio, turno_completo, hora_fija, origen,
                                                   autorizacion, aceptacion, forzada)
      values (p_unidad, x.servicio_id, x.servicio_hospital_id, p_sala, p_fecha, p_turno, p_inicio, p_fin, o.id,
              p_estado, p_ciclo, p_quien, p_clave, p_espacio, coalesce(p_completo, false), false, p_origen,
              p_autorizacion, p_aceptacion, coalesce(p_forzada, false))
      returning * into p;
    exception when unique_violation then
      raise exception 'Ese espacio se acaba de ocupar' using errcode = 'P0001', hint = 'ocupado';
    end;
    if o.requiere_material then
      insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_otro_id, nombre, estado,
                                               solicitada_por)
      values (p_unidad, x.servicio_id, 'colegiada', o.id, left(o.material_texto, 200), 'solicitado', p_quien);
    end if;
    update public.colegiada_pendientes
       set estado = 'programada', programacion_id = p.id, programada_en = now(), programada_por = p_quien,
           duracion_min = v_dur
     where id = x.id and unidad_id = p_unidad;
    v_serv := x.servicio_id;
  else
    if p_ref_tipo = 'estancia' then
      select * into e from public.estancias y
       where y.id = p_ref_id and y.unidad_id = p_unidad and y.egreso_en is null and y.invalidada_en is null
         for update;
      if e.id is null then
        raise exception 'Paciente no encontrado en el censo' using errcode = 'P0002';
      end if;
      if exists (select from public.cirugias y where y.estancia_id = e.id and y.servicio_id = e.servicio_id
                                                 and y.estado = 'programada') then
        raise exception 'Ya está programado' using errcode = 'P0001', hint = 'estado';
      end if;
      select * into c from public.cirugias y
       where y.estancia_id = e.id and y.servicio_id = e.servicio_id and y.estado = 'en_cola'
       order by y.creado_en, y.id limit 1 for update;
      if c.id is null then
        v_mat := app.material_de_estancia(e);
        insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, solicitante_id,
                                     diagnostico_cie10, diagnostico_texto, procedimiento_planeado_texto,
                                     requiere_material, modalidad)
        values (e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso',
                (select y.id from public.personal y where y.id = p_quien and y.servicio_id = e.servicio_id),
                e.diagnostico_cie10, left(e.diagnostico_texto, 500), left(nullif(btrim(e.tratamiento_requerido), ''), 300),
                coalesce((v_mat ->> 'requiere')::boolean, false), 'hospitalizacion')
        returning * into c;
      end if;
    else
      select * into c from public.cirugias y where y.id = p_ref_id and y.unidad_id = p_unidad for update;
      if c.id is null then
        raise exception 'Cirugía no encontrada' using errcode = 'P0002';
      end if;
      if c.estado <> 'en_cola' or c.estancia_id is not null then
        raise exception 'Esa cirugía ya tiene fecha o ya no está en la cola' using errcode = 'P0001', hint = 'estado';
      end if;
    end if;
    begin
      insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno,
                                                   inicio, fin, cirugia_id, estado, ciclo_id, programada_por,
                                                   clave_idempotencia, espacio, turno_completo, hora_fija, origen,
                                                   autorizacion, aceptacion, forzada)
      values (p_unidad, c.servicio_id, p_sh, p_sala, p_fecha, p_turno, p_inicio, p_fin, c.id, p_estado, p_ciclo,
              p_quien, p_clave, p_espacio, coalesce(p_completo, false), false, p_origen, p_autorizacion, p_aceptacion,
              coalesce(p_forzada, false))
      returning * into p;
    exception when unique_violation then
      raise exception 'Ese espacio se acaba de ocupar' using errcode = 'P0001', hint = 'ocupado';
    end;
    update public.cirugias
       set estado = 'programada', programacion_actual_id = p.id,
           cirujano_id = coalesce(c.cirujano_id, (select y.id from public.personal y
                                                   where y.id = e.medico_tratante_id and y.servicio_id = c.servicio_id and y.activo))
     where id = c.id
    returning * into c;
    perform app.quirofano_material_de_cirugia(c, true);
    if c.estancia_id is not null then
      perform app.preparar_cirugia_interna(c.id, p.fecha);
    end if;
    v_serv := c.servicio_id;
  end if;
  insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues,
                                           tras_cierre_colegiada, lote, por)
  values (p_unidad, v_serv, p.id, 'programada', null, app.programacion_foto(p), p_origen = 'extemporaneo',
          gen_random_uuid(), p_quien);
  return p;
end $$;
revoke all on function app.mesa_crear_programacion(uuid, text, uuid, uuid, uuid, date, public.turno_quirurgico, integer,
                                                   boolean, timestamptz, timestamptz, public.estado_programacion, text,
                                                   text, text, boolean, uuid, uuid, uuid)
  from public, anon, authenticated, service_role;

-- Toma una programación viva de la mesa de la unidad (con candado y versión) y revisa que la
-- sesión la pueda tocar: el moderador cualquiera; el jefe, las de su servicio. Interna.
create or replace function app.mesa_tomar(c jsonb, p_programacion uuid, p_version integer)
returns public.programaciones_quirofano
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.programaciones_quirofano;
begin
  select * into p from public.programaciones_quirofano x
   where x.id = p_programacion and x.unidad_id = (c ->> 'unidad')::uuid
     for update;
  if p.id is null then
    raise exception 'Cirugía no encontrada en la mesa' using errcode = 'P0002';
  end if;
  if not coalesce((c ->> 'moderador')::boolean, false)
     and not app.mesa_es_suyo(c, p.servicio_hospital_id, case when p.cirugia_id is not null then p.servicio_id end) then
    raise exception 'Solo tocas las cirugías de tu servicio' using errcode = '42501';
  end if;
  if p_version is not null and p.version <> p_version then
    raise exception 'La cirugía cambió mientras la movías; vuelve a cargar' using errcode = '40001', hint = 'conflicto_version';
  end if;
  if p.liberada_en is not null then
    raise exception 'Esa cirugía ya no está en la mesa' using errcode = 'P0001', hint = 'liberada';
  end if;
  if p.cirugia_id is not null and not exists (select from public.cirugias x where x.id = p.cirugia_id and x.estado = 'programada') then
    raise exception 'Esa cirugía ya no se mueve' using errcode = 'P0001', hint = 'estado';
  end if;
  return p;
end $$;
revoke all on function app.mesa_tomar(jsonb, uuid, integer) from public, anon, authenticated, service_role;

-- ¿Tiene un cambio por autorizar? (uno a la vez)
create or replace function app.mesa_por_autorizar(p public.programaciones_quirofano) returns uuid
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select s.id from public.colegiada_solicitudes_cambio s
   where s.unidad_id = p.unidad_id and s.programacion_id = p.id and s.estado = 'pendiente' and s.mesa
$$;
revoke all on function app.mesa_por_autorizar(public.programaciones_quirofano) from public, anon, authenticated, service_role;

-- Solicitud extemporánea (apartar | mover | liberar) y aviso a los moderadores. → id
create or replace function app.mesa_solicitar(c jsonb, p public.programaciones_quirofano, p_tipo text, p_ciclo uuid,
                                              p_propuesta jsonb) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_id uuid;
  v_abrev text := (select h.abreviatura from public.servicios_hospital h where h.id = p.servicio_hospital_id);
begin
  insert into public.colegiada_solicitudes_cambio (unidad_id, servicio_id, ciclo_id, tipo, programacion_id,
                                                   servicio_hospital_id, propuesta, motivo, solicitada_por, mesa)
  values (p.unidad_id, app.anfitrion_de(p.unidad_id), p_ciclo, p_tipo, p.id, p.servicio_hospital_id,
          coalesce(p_propuesta, '{}'::jsonb), null, (c ->> 'personal_id')::uuid, true)
  returning id into v_id;
  perform app.mesa_avisar_moderadores(p.unidad_id,
    format('%s pide %s después del cierre', coalesce(v_abrev, 'Un servicio'),
           case p_tipo when 'apartar' then 'apartar un lugar' when 'mover' then 'mover una cirugía' else 'liberar un lugar' end),
    'Está en «Por autorizar» de la mesa de la colegiada.', v_id);
  perform app.mesa_registrar(p.unidad_id, p_ciclo, 'extemporaneo_pedido', p.id, null, p.servicio_hospital_id, null,
                             p_tipo, (c ->> 'personal_id')::uuid);
  return v_id;
end $$;
revoke all on function app.mesa_solicitar(jsonb, public.programaciones_quirofano, text, uuid, jsonb)
  from public, anon, authenticated, service_role;

-- Programación para responder (lo que la pantalla necesita para seguir).
create or replace function app.mesa_respuesta(p public.programaciones_quirofano, p_avisos jsonb) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('programacion_id', p.id, 'version', p.version, 'estado', p.estado, 'origen', p.origen,
                            'autorizacion', p.autorizacion, 'aceptacion', p.aceptacion, 'inicio', p.inicio, 'fin', p.fin,
                            'sala_id', p.sala_id, 'fecha', p.fecha, 'turno', p.turno, 'espacio', p.espacio,
                            'turno_completo', p.turno_completo, 'forzada', p.forzada,
                            'avisos', coalesce(p_avisos, '[]'::jsonb))
$$;
revoke all on function app.mesa_respuesta(public.programaciones_quirofano, jsonb) from public, anon, authenticated, service_role;

-- ── 2. Apartar ─────────────────────────────────────────────────────────────────
-- El cuerpo de apartar (también lo usan el lote, «cambiar por otra» y la cesión). c: el contexto.
create or replace function app.mesa_apartar_interno(c jsonb, p_ref_tipo text, p_ref_id uuid, p_sala uuid, p_fecha date,
                                                    p_turno public.turno_quirurgico, p_espacio integer,
                                                    p_completo boolean, p_duracion_min integer, p_forzar boolean,
                                                    p_clave uuid) returns jsonb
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
  p public.programaciones_quirofano;
  v_avisos jsonb := '[]'::jsonb;
begin
  if not v_mod and c ->> 'rol' <> 'jefe' then
    raise exception 'Ves la mesa; no apartas lugares' using errcode = '42501';
  end if;
  if p_clave is not null then
    select * into p from public.programaciones_quirofano x where x.unidad_id = v_unidad and x.clave_idempotencia = p_clave;
    if p.id is not null then
      return app.mesa_respuesta(p, '[]'::jsonb) || jsonb_build_object('repetido', true);
    end if;
  end if;
  if p_sala is null or p_fecha is null or p_turno is null then
    raise exception 'Elige el lugar' using errcode = '22023', hint = 'lugar';
  end if;
  r := app.mesa_ref_normal(v_unidad, p_ref_tipo, p_ref_id);
  pr := app.mesa_protocolo(v_unidad, r ->> 'tipo', (r ->> 'id')::uuid);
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
  if pr ->> 'estado' <> 'pendiente' then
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
  perform app.mesa_bloquear_turno(p_sala, p_fecha);
  v_no := app.mesa_no_permitido(ab, v_sh);
  if v_no is not null then
    raise exception '%', v_no using errcode = 'P0001', hint = 'tramo';
  end if;
  if not coalesce((pr ->> 'completo')::boolean, false) then
    raise exception 'Falta: %', (select string_agg(x, ', ') from jsonb_array_elements_text(pr -> 'falta') x)
      using errcode = 'P0001', hint = 'protocolo';
  end if;
  v_dur := coalesce(p_duracion_min, (pr ->> 'duracion_min')::integer,
                    app.mesa_duracion_sugerida(v_unidad, r ->> 'tipo', (r ->> 'id')::uuid));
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
  return app.mesa_respuesta(p, v_avisos) || jsonb_build_object('repetido', false);
end $$;
revoke all on function app.mesa_apartar_interno(jsonb, text, uuid, uuid, date, public.turno_quirurgico, integer, boolean,
                                                integer, boolean, uuid)
  from public, anon, authenticated, service_role;

-- → {programacion_id, version, estado, origen, autorizacion, aceptacion, inicio, fin, sala_id, fecha,
--    turno, espacio, turno_completo, forzada, repetido, avisos[]}
create or replace function app.fn_mesa_apartar(p_ref_tipo text, p_ref_id uuid, p_sala uuid, p_fecha date,
                                               p_turno public.turno_quirurgico, p_espacio smallint,
                                               p_completo boolean default false, p_duracion_min integer default null,
                                               p_forzar boolean default false, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.mesa_contexto();
begin
  return app.mesa_apartar_interno(c, p_ref_tipo, p_ref_id, p_sala, p_fecha, p_turno, p_espacio, p_completo,
                                  p_duracion_min, p_forzar, p_clave);
end $$;

-- «Enviar» de «Proponer espacios» (moderador): todo o nada, nunca forzado.
-- p_items: [{ref_tipo, ref_id, sala_id, fecha, turno, espacio, completo, duracion_min}]
--   → {programaciones: [respuesta…], repetido}
create or replace function app.fn_mesa_apartar_lote(p_items jsonb, p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.mesa_contexto();
  i jsonb;
  n integer := 0;
  out jsonb := '[]'::jsonb;
  r jsonb;
  v_rep boolean := false;
begin
  if not coalesce((c ->> 'moderador')::boolean, false) then
    raise exception 'Solo el moderador propone espacios' using errcode = '42501';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0
     or jsonb_array_length(p_items) > 200 then
    raise exception 'No hay nada que enviar' using errcode = '22023';
  end if;
  for i in select x from jsonb_array_elements(p_items) x loop
    n := n + 1;
    begin
      r := app.mesa_apartar_interno(c, i ->> 'ref_tipo', (i ->> 'ref_id')::uuid, (i ->> 'sala_id')::uuid,
                                    (i ->> 'fecha')::date, (i ->> 'turno')::public.turno_quirurgico,
                                    (i ->> 'espacio')::integer, coalesce((i ->> 'completo')::boolean, false),
                                    (i ->> 'duracion_min')::integer, false,
                                    case when p_clave is not null then md5(p_clave::text || ':' || n)::uuid end);
    exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
      raise exception 'Revisa los lugares propuestos' using errcode = '22023';
    end;
    v_rep := v_rep or coalesce((r ->> 'repetido')::boolean, false);
    out := out || r;
  end loop;
  return jsonb_build_object('programaciones', out, 'repetido', v_rep);
end $$;

-- ── 3. Liberar ─────────────────────────────────────────────────────────────────
-- Saca una programación de la mesa: la de Argus vuelve a su cola (como «Desprogramar»); la de otro
-- servicio vuelve a las pendientes de la colegiada de su servicio (la cirugía corta se cancela).
-- Libera también su bloqueo si lo tenía. No recalcula. Interna.
create or replace function app.mesa_liberar_interno(p_unidad uuid, antes public.programaciones_quirofano, p_quien uuid,
                                                    p_motivo text) returns public.programaciones_quirofano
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
    update public.cirugias set estado = 'en_cola', programacion_actual_id = null
     where id = antes.cirugia_id returning * into c;
    update public.solicitudes_material
       set estado = 'solicitado', confirmada_por = null, confirmada_en = null, confirmada_via = null, opcion_confirmada = null
     where servicio_id = c.servicio_id and cirugia_id = c.id and anulada_en is null and estado = 'confirmado';
    if c.estancia_id is not null then
      perform app.soltar_programado(c.estancia_id);
    end if;
  end if;
  update public.mesa_bloqueos set liberado_en = now()
   where unidad_id = p_unidad and programacion_id = antes.id and liberado_en is null;
  insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues, motivo, lote, por)
  values (p_unidad, p.servicio_id, p.id, case when p.cirugia_otro_id is not null then 'cancelada' else 'desprogramada' end,
          app.programacion_foto(antes), null, left(p_motivo, 300), gen_random_uuid(), p_quien);
  return p;
end $$;
revoke all on function app.mesa_liberar_interno(uuid, public.programaciones_quirofano, uuid, text)
  from public, anon, authenticated, service_role;

-- → {programacion_id, liberada (true) | por_autorizar (true)}
create or replace function app.fn_mesa_liberar(p_programacion uuid, p_version integer default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.mesa_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_quien uuid := (c ->> 'personal_id')::uuid;
  p public.programaciones_quirofano;
  lu jsonb;
  v_antes text;
begin
  p := app.mesa_tomar(c, p_programacion, p_version);
  if app.mesa_por_autorizar(p) is not null then
    raise exception 'Ya tiene un cambio por autorizar' using errcode = 'P0001', hint = 'por_autorizar';
  end if;
  if p.fecha <= app.hoy_de_la_unidad(v_unidad) then
    raise exception 'Solo se libera de mañana en adelante; la de hoy se suspende' using errcode = 'P0001', hint = 'hoy';
  end if;
  lu := app.mesa_lugar(c, p.fecha, app.mesa_turno_abierto(v_unidad, p.sala_id, p.fecha, p.turno), p.servicio_hospital_id);
  perform app.mesa_bloquear_turno(p.sala_id, p.fecha);
  if (lu ->> 'extemporaneo')::boolean then
    v_antes := p.autorizacion;
    perform set_config('app.mesa_escribe', '1', true);
    update public.programaciones_quirofano set autorizacion = 'por_autorizar'
     where id = p.id and unidad_id = v_unidad returning * into p;
    perform set_config('app.mesa_escribe', '', true);
    perform app.mesa_solicitar(c, p, 'liberar', (lu ->> 'ciclo_id')::uuid,
                               jsonb_build_object('autorizacion_antes', v_antes));
    return jsonb_build_object('programacion_id', p.id, 'liberada', false, 'por_autorizar', true, 'version', p.version);
  end if;
  perform app.mesa_diferir();
  p := app.mesa_liberar_interno(v_unidad, p, v_quien, null);
  perform app.mesa_recalcular(v_unidad, p.sala_id, p.fecha, p.turno, v_quien);
  perform app.mesa_terminar();
  perform app.mesa_registrar(v_unidad, (lu ->> 'ciclo_id')::uuid,
                             case when lu ->> 'origen' = 'extemporaneo' then 'extemporaneo_moderador' else 'liberado' end,
                             p.id, null, p.servicio_hospital_id, null, 'liberar', v_quien);
  return jsonb_build_object('programacion_id', p.id, 'liberada', true, 'por_autorizar', false);
end $$;

-- ── 4. Mover ───────────────────────────────────────────────────────────────────
-- El cuerpo de mover. p_reglas = false: movimiento de la propia base (cesión, regreso de un «no
-- autorizar»): sin fase ni permisos; la suma solo se revisa si no p_forzar. Interna.
create or replace function app.mesa_mover_interno(c jsonb, p public.programaciones_quirofano, p_sala uuid, p_fecha date,
                                                  p_turno public.turno_quirurgico, p_espacio integer, p_completo boolean,
                                                  p_forzar boolean, p_reglas boolean) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_quien uuid := (c ->> 'personal_id')::uuid;
  v_mod boolean := coalesce((c ->> 'moderador')::boolean, false);
  antes public.programaciones_quirofano := p;
  ab0 jsonb;
  ab1 jsonb;
  lu0 jsonb;
  lu1 jsonb;
  dst jsonb;
  v_no text;
  v_ext boolean := false;
  v_sol uuid;
  v_ciclo uuid;
  v_hoy date := app.hoy_de_la_unidad(v_unidad);
  v_avisos jsonb := '[]'::jsonb;
  v_lote uuid := gen_random_uuid();
begin
  if p_sala is null or p_fecha is null or p_turno is null then
    raise exception 'Elige el lugar' using errcode = '22023', hint = 'lugar';
  end if;
  if not exists (select from public.salas s where s.id = p_sala and s.unidad_id = v_unidad and s.quitada_en is null) then
    raise exception 'Sala no encontrada' using errcode = 'P0002';
  end if;
  ab1 := app.mesa_turno_abierto(v_unidad, p_sala, p_fecha, p_turno);
  if p_reglas then
    if app.mesa_por_autorizar(p) is not null then
      raise exception 'Ya tiene un cambio por autorizar' using errcode = 'P0001', hint = 'por_autorizar';
    end if;
    if p.fecha < v_hoy then
      raise exception 'Esa cirugía ya pasó: no se mueve' using errcode = 'P0001', hint = 'pasado';
    end if;
    if p.fecha = v_hoy and p_fecha <> v_hoy then
      raise exception 'Hoy solo se cambia la sala o el turno' using errcode = 'P0001', hint = 'hoy';
    end if;
    ab0 := app.mesa_turno_abierto(v_unidad, p.sala_id, p.fecha, p.turno);
    lu0 := app.mesa_lugar(c, p.fecha, ab0, p.servicio_hospital_id);
    lu1 := app.mesa_lugar(c, p_fecha, ab1, p.servicio_hospital_id);
    v_ext := coalesce((lu0 ->> 'extemporaneo')::boolean, false) or coalesce((lu1 ->> 'extemporaneo')::boolean, false);
    v_ciclo := coalesce((lu1 ->> 'ciclo_id')::uuid, (lu0 ->> 'ciclo_id')::uuid);
  end if;
  perform app.mesa_bloquear_turno(p.sala_id, p.fecha, p_sala, p_fecha);
  v_no := app.mesa_no_permitido(ab1, p.servicio_hospital_id);
  if v_no is not null and p_reglas then
    raise exception '%', v_no using errcode = 'P0001', hint = 'tramo';
  end if;
  perform app.mesa_diferir();
  -- Extemporáneo de un jefe: su lugar viejo queda bloqueado mientras el moderador decide.
  if v_ext then
    v_sol := app.mesa_solicitar(c, p, 'mover', v_ciclo, jsonb_build_object(
               'de', jsonb_build_object('sala_id', p.sala_id, 'fecha', p.fecha, 'turno', p.turno, 'espacio', p.espacio,
                                        'turno_completo', p.turno_completo, 'inicio', p.inicio, 'fin', p.fin),
               'a', jsonb_build_object('sala_id', p_sala, 'fecha', p_fecha, 'turno', p_turno, 'espacio', p_espacio,
                                       'turno_completo', coalesce(p_completo, false)),
               'autorizacion_antes', p.autorizacion, 'estado_antes', p.estado, 'origen_antes', p.origen));
    insert into public.mesa_bloqueos (unidad_id, servicio_id, sala_id, fecha, turno, espacio, turno_completo,
                                      duracion_min, programacion_id, solicitud_id)
    values (v_unidad, app.anfitrion_de(v_unidad), p.sala_id, p.fecha, p.turno, coalesce(p.espacio, 1), p.turno_completo,
            greatest(10, least(960, p.duracion_min)), p.id, v_sol);
  end if;
  dst := app.mesa_revisar_destino(v_unidad, p_sala, p_fecha, p_turno, p_espacio, p_completo, p.duracion_min, p.id,
                                  v_mod or not p_reglas, p_forzar);
  update public.programaciones_quirofano
     set sala_id = p_sala, fecha = p_fecha, turno = p_turno, espacio = (dst ->> 'espacio')::integer,
         turno_completo = coalesce(p_completo, false), hora_fija = false,
         inicio = app.instante_en_unidad(v_unidad, p_fecha, (dst ->> 'inicio_min')::integer),
         fin = app.instante_en_unidad(v_unidad, p_fecha, (dst ->> 'fin_min')::integer),
         forzada = (dst ->> 'forzada')::boolean,
         estado = case when not v_ext and p_reglas then (lu1 ->> 'estado')::public.estado_programacion else estado end,
         autorizacion = case when v_ext then 'por_autorizar'
                             when p_reglas and lu1 ->> 'fase' = 'cerrada' and v_mod then 'autorizada'
                             else autorizacion end,
         origen = case when p_reglas and lu1 ->> 'origen' = 'junta' then 'junta' else origen end,
         aceptacion = case when p_reglas and lu1 ->> 'origen' = 'junta' then lu1 ->> 'aceptacion' else aceptacion end,
         ciclo_id = coalesce(ciclo_id, v_ciclo)
   where id = p.id and unidad_id = v_unidad
  returning * into p;
  perform app.mesa_recalcular(v_unidad, antes.sala_id, antes.fecha, antes.turno, v_quien, v_lote);
  if (antes.sala_id, antes.fecha, antes.turno) is distinct from (p_sala, p_fecha, p_turno) then
    perform app.mesa_recalcular(v_unidad, p_sala, p_fecha, p_turno, v_quien, v_lote);
  end if;
  perform app.mesa_terminar();
  select * into p from public.programaciones_quirofano x where x.id = p.id;
  insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues,
                                           tras_cierre_colegiada, lote, por)
  values (v_unidad, p.servicio_id, p.id, 'movida', app.programacion_foto(antes), app.programacion_foto(p),
          coalesce(lu1 ->> 'fase', '') = 'cerrada', v_lote, v_quien);
  v_avisos := v_avisos || app.quirofano_cambio_de_dia(p, antes.fecha);
  if p_reglas then
    perform app.mesa_registrar(v_unidad, v_ciclo,
                               case when v_mod and lu1 ->> 'fase' = 'cerrada' then 'extemporaneo_moderador' else 'movido' end,
                               p.id, null, p.servicio_hospital_id, null,
                               app.mesa_lugar_texto(v_unidad, antes.sala_id, antes.fecha, antes.turno) || ' → '
                               || app.mesa_lugar_texto(v_unidad, p_sala, p_fecha, p_turno), v_quien);
    if (dst ->> 'forzada')::boolean then
      perform app.mesa_registrar(v_unidad, v_ciclo, 'forzado', p.id, null, p.servicio_hospital_id, null,
                                 'Terminaría a las ' || app.mesa_hhmm(app.mesa_minuto_de(v_unidad, p.fecha, p.fin) - 1), v_quien);
    end if;
  end if;
  return app.mesa_respuesta(p, v_avisos) || jsonb_build_object('por_autorizar', v_ext);
end $$;
revoke all on function app.mesa_mover_interno(jsonb, public.programaciones_quirofano, uuid, date, public.turno_quirurgico,
                                              integer, boolean, boolean, boolean)
  from public, anon, authenticated, service_role;

create or replace function app.fn_mesa_mover(p_programacion uuid, p_version integer, p_sala uuid, p_fecha date,
                                             p_turno public.turno_quirurgico, p_espacio smallint,
                                             p_completo boolean default false, p_forzar boolean default false)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.mesa_contexto();
  p public.programaciones_quirofano;
begin
  p := app.mesa_tomar(c, p_programacion, p_version);
  return app.mesa_mover_interno(c, p, p_sala, p_fecha, p_turno, p_espacio, p_completo, coalesce(p_forzar, false), true);
end $$;

-- ── 5. Duración ────────────────────────────────────────────────────────────────
create or replace function app.fn_mesa_duracion(p_programacion uuid, p_version integer, p_duracion_min integer,
                                                p_forzar boolean default false) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.mesa_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_quien uuid := (c ->> 'personal_id')::uuid;
  v_mod boolean := coalesce((c ->> 'moderador')::boolean, false);
  p public.programaciones_quirofano;
  lu jsonb;
  h jsonb;
  v_ini integer;
  v_fin integer;
begin
  p := app.mesa_tomar(c, p_programacion, p_version);
  if p.turno is null or p.espacio is null then
    raise exception 'Esa cirugía no está en un espacio de la mesa' using errcode = 'P0001';
  end if;
  if app.mesa_por_autorizar(p) is not null then
    raise exception 'Ya tiene un cambio por autorizar' using errcode = 'P0001', hint = 'por_autorizar';
  end if;
  if p_duracion_min is null or p_duracion_min < 10 or p_duracion_min > 960 then
    raise exception 'Pon la duración de la cirugía (de 10 minutos a 16 horas)' using errcode = '22023', hint = 'duracion';
  end if;
  lu := app.mesa_lugar(c, p.fecha, app.mesa_turno_abierto(v_unidad, p.sala_id, p.fecha, p.turno), p.servicio_hospital_id);
  if (lu ->> 'extemporaneo')::boolean then
    raise exception 'Después del cierre la duración la cambia el moderador' using errcode = 'P0001', hint = 'fase';
  end if;
  perform app.mesa_bloquear_turno(p.sala_id, p.fecha);
  v_ini := app.mesa_minuto_de(v_unidad, p.fecha, p.inicio);
  h := app.mesa_horas(v_unidad, p.sala_id, p.fecha, p.turno,
                      jsonb_build_object('excluir', p.id, 'espacio', p.espacio, 'completo', p.turno_completo,
                                         'duracion_min', p_duracion_min, 'hora_fija', p.hora_fija,
                                         'inicio_min', v_ini, 'fin_min', v_ini + p_duracion_min));
  if (h ->> 'fin_cadena')::integer > (h ->> 'f')::integer then
    if not v_mod then
      raise exception 'No cabe: terminaría a las % y el turno se aprovecha hasta las %',
        app.mesa_hhmm((h ->> 'fin_cadena')::integer - 1), app.mesa_hhmm((h ->> 'f')::integer)
        using errcode = 'P0001', hint = 'no_cabe';
    elsif not coalesce(p_forzar, false) then
      raise exception 'Terminaría a las %', app.mesa_hhmm((h ->> 'fin_cadena')::integer - 1)
        using errcode = 'P0001', hint = 'confirmar_forzar';
    end if;
  end if;
  select (x ->> 'fin_min')::integer into v_fin from jsonb_array_elements(h -> 'filas') x where (x ->> 'nueva')::boolean;
  perform app.mesa_diferir();
  update public.programaciones_quirofano
     set inicio = app.instante_en_unidad(v_unidad, p.fecha, (select (x ->> 'inicio_min')::integer
                                                             from jsonb_array_elements(h -> 'filas') x
                                                            where (x ->> 'nueva')::boolean)),
         fin = app.instante_en_unidad(v_unidad, p.fecha, v_fin),
         forzada = (h ->> 'fin_cadena')::integer > (h ->> 'f')::integer
   where id = p.id and unidad_id = v_unidad
  returning * into p;
  perform app.mesa_recalcular(v_unidad, p.sala_id, p.fecha, p.turno, v_quien);
  perform app.mesa_terminar();
  select * into p from public.programaciones_quirofano x where x.id = p.id;
  perform app.mesa_registrar(v_unidad, (lu ->> 'ciclo_id')::uuid, 'duracion', p.id, null, p.servicio_hospital_id, null,
                             p_duracion_min || ' min', v_quien);
  return app.mesa_respuesta(p, '[]'::jsonb);
end $$;

-- ── 6. Propuestas del moderador: aceptar o no; desacuerdo ──────────────────────
create or replace function app.fn_mesa_responder_propuesta(p_programacion uuid, p_acepta boolean) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.mesa_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  p public.programaciones_quirofano;
begin
  if p_acepta is null then
    raise exception 'Di si aceptas' using errcode = '22023';
  end if;
  select * into p from public.programaciones_quirofano x
   where x.id = p_programacion and x.unidad_id = v_unidad and x.liberada_en is null for update;
  if p.id is null or not app.mesa_es_suyo(c, p.servicio_hospital_id, case when p.cirugia_id is not null then p.servicio_id end) then
    raise exception 'Cirugía no encontrada en la mesa' using errcode = 'P0002';
  end if;
  if p.aceptacion is distinct from 'pendiente' then
    raise exception 'Esa propuesta ya se respondió' using errcode = 'P0001', hint = 'respondida';
  end if;
  update public.programaciones_quirofano set aceptacion = case when p_acepta then 'aceptada' else 'desacuerdo' end
   where id = p.id and unidad_id = v_unidad returning * into p;
  perform app.mesa_registrar(v_unidad, p.ciclo_id, case when p_acepta then 'aceptado' else 'desacuerdo' end, p.id, null,
                             p.servicio_hospital_id, null,
                             case when not p_acepta then format('%s prefería otro lugar',
                               (select h.abreviatura from public.servicios_hospital h where h.id = p.servicio_hospital_id)) end,
                             (c ->> 'personal_id')::uuid);
  return jsonb_build_object('programacion_id', p.id, 'version', p.version, 'aceptacion', p.aceptacion);
end $$;

-- El moderador decide que se queda ahí (el acta registra el desacuerdo).
create or replace function app.fn_mesa_decidir(p_programacion uuid, p_texto text default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.mesa_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  p public.programaciones_quirofano;
begin
  if not coalesce((c ->> 'moderador')::boolean, false) then
    raise exception 'Solo el moderador decide' using errcode = '42501';
  end if;
  if length(coalesce(p_texto, '')) > 300 then
    raise exception 'El texto cabe en 300 letras' using errcode = '22023';
  end if;
  select * into p from public.programaciones_quirofano x
   where x.id = p_programacion and x.unidad_id = v_unidad and x.liberada_en is null;
  if p.id is null then
    raise exception 'Cirugía no encontrada en la mesa' using errcode = 'P0002';
  end if;
  perform app.mesa_registrar(v_unidad, p.ciclo_id, 'desacuerdo', p.id, null, p.servicio_hospital_id, null,
                             coalesce(nullif(btrim(p_texto), ''),
                                      format('Desacuerdo: %s prefería otro lugar; decidió el moderador',
                                             (select h.abreviatura from public.servicios_hospital h
                                               where h.id = p.servicio_hospital_id))),
                             (c ->> 'personal_id')::uuid);
  return jsonb_build_object('programacion_id', p.id, 'version', p.version, 'aceptacion', p.aceptacion);
end $$;

-- ── 7. Apartado que dejó de estar listo (moderador) ────────────────────────────
-- p_decision: 'se_queda' | 'cambiar' (libera y pone la otra, del mismo servicio, en el mismo lugar) | 'liberar'
create or replace function app.fn_mesa_no_listo(p_programacion uuid, p_decision text, p_ref_tipo text default null,
                                                p_ref_id uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.mesa_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_quien uuid := (c ->> 'personal_id')::uuid;
  p public.programaciones_quirofano;
  pr jsonb;
  r jsonb;
begin
  if not coalesce((c ->> 'moderador')::boolean, false) then
    raise exception 'Solo el moderador decide' using errcode = '42501';
  end if;
  if p_decision is null or p_decision not in ('se_queda', 'cambiar', 'liberar') then
    raise exception 'Elige qué hacer' using errcode = '22023';
  end if;
  p := app.mesa_tomar(c, p_programacion, null);
  if p_decision = 'se_queda' then
    perform app.mesa_registrar(v_unidad, p.ciclo_id, 'no_listo_se_queda', p.id, null, p.servicio_hospital_id, null, null, v_quien);
    return jsonb_build_object('programacion_id', p.id, 'decision', p_decision);
  end if;
  if p_decision = 'cambiar' then
    r := app.mesa_ref_normal(v_unidad, p_ref_tipo, p_ref_id);
    pr := app.mesa_protocolo(v_unidad, r ->> 'tipo', (r ->> 'id')::uuid);
    if not coalesce((pr ->> 'existe')::boolean, false)
       or (pr ->> 'servicio_hospital_id')::uuid is distinct from p.servicio_hospital_id then
      raise exception 'Elige otra cirugía del mismo servicio' using errcode = 'P0002';
    end if;
  end if;
  perform app.mesa_bloquear_turno(p.sala_id, p.fecha);
  perform app.mesa_diferir();
  perform app.mesa_liberar_interno(v_unidad, p, v_quien, 'Ya no estaba lista');
  perform app.mesa_recalcular(v_unidad, p.sala_id, p.fecha, p.turno, v_quien);
  perform app.mesa_terminar();
  if p_decision = 'liberar' then
    perform app.mesa_registrar(v_unidad, p.ciclo_id, 'liberado', p.id, null, p.servicio_hospital_id, null, 'Ya no estaba lista', v_quien);
    return jsonb_build_object('programacion_id', p.id, 'decision', p_decision);
  end if;
  r := app.mesa_apartar_interno(c, r ->> 'tipo', (r ->> 'id')::uuid, p.sala_id, p.fecha, p.turno, p.espacio,
                                p.turno_completo, null, true, null);
  perform app.mesa_registrar(v_unidad, p.ciclo_id, 'no_listo_cambiada', p.id, (r ->> 'programacion_id')::uuid,
                             p.servicio_hospital_id, null, null, v_quien);
  return jsonb_build_object('programacion_id', p.id, 'decision', p_decision, 'nueva', r);
end $$;

-- ── 8. «Pedir este lugar» ──────────────────────────────────────────────────────
-- El primer lugar (días del rango desde hoy, salas en su orden, turnos) donde cabe una cirugía de
-- ese servicio sin pasarse. → {sala_id, fecha, turno, espacio, completo, texto} | null
create or replace function app.mesa_primer_lugar(p_unidad uuid, p_sh uuid, p_duracion integer, p_desde date, p_hasta date)
returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  d date;
  s record;
  t public.turno_quirurgico;
  ab jsonb;
  h0 jsonb;
  h jsonb;
  e integer;
begin
  for d in select x::date from generate_series(greatest(p_desde, app.hoy_de_la_unidad(p_unidad) + 1), p_hasta,
                                               interval '1 day') x loop
    for s in select x.id from public.salas x where x.unidad_id = p_unidad and x.quitada_en is null
              order by x.orden, x.nombre, x.id loop
      foreach t in array enum_range(null::public.turno_quirurgico) loop
        ab := app.mesa_turno_abierto(p_unidad, s.id, d, t);
        if app.mesa_no_permitido(ab, p_sh) is not null then
          continue;
        end if;
        h0 := app.mesa_horas(p_unidad, s.id, d, t, null);
        if (h0 ->> 'completo')::boolean then
          continue;
        end if;
        for e in select x from generate_series(1, (h0 ->> 'n')::integer) x
                  where not ((h0 -> 'ocupados') @> to_jsonb(x))
                 union all
                 select (h0 ->> 'extra_libre')::integer where h0 ->> 'extra_libre' is not null
                 order by 1 loop
          h := app.mesa_horas(p_unidad, s.id, d, t, jsonb_build_object('espacio', e, 'duracion_min', p_duracion));
          if (h ->> 'fin_cadena')::integer <= (h ->> 'f')::integer then
            return jsonb_build_object('sala_id', s.id, 'fecha', d, 'turno', t, 'espacio', e, 'completo', false,
                                      'texto', app.mesa_lugar_texto(p_unidad, s.id, d, t));
          end if;
        end loop;
      end loop;
    end loop;
  end loop;
  return null;
end $$;
revoke all on function app.mesa_primer_lugar(uuid, uuid, integer, date, date) from public, anon, authenticated, service_role;

-- → {peticion_id, destino_texto, repetido}
create or replace function app.fn_mesa_pedir_lugar(p_programacion uuid, p_ref_tipo text, p_ref_id uuid,
                                                   p_clave uuid default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.mesa_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  p public.programaciones_quirofano;
  k public.mesa_peticiones;
  cy public.colegiada_ciclos;
  r jsonb;
  pr jsonb;
  h jsonb;
  v_dur integer;
  v_destino jsonb;
begin
  if c ->> 'rol' <> 'jefe' then
    raise exception 'Solo el jefe de un servicio pide lugar' using errcode = '42501';
  end if;
  if p_clave is not null then
    select * into k from public.mesa_peticiones x where x.unidad_id = v_unidad and x.clave_idempotencia = p_clave;
    if k.id is not null then
      return jsonb_build_object('peticion_id', k.id, 'destino_texto', k.destino ->> 'texto', 'repetido', true);
    end if;
  end if;
  select * into p from public.programaciones_quirofano x
   where x.id = p_programacion and x.unidad_id = v_unidad and x.liberada_en is null and x.espacio is not null;
  if p.id is null then
    raise exception 'Cirugía no encontrada en la mesa' using errcode = 'P0002';
  end if;
  if p.servicio_hospital_id::text = c ->> 'sh' then
    raise exception 'Ese lugar ya es de tu servicio' using errcode = 'P0001';
  end if;
  select * into cy from public.colegiada_ciclos x where x.unidad_id = v_unidad and x.rango @> p.fecha;
  if cy.id is null or app.fase_ciclo(cy.carga_desde, cy.junta_en, cy.limite_en, cy.cerrada_en,
                                     app.colegiada_pausada(v_unidad), now()) <> 'carga' then
    raise exception 'Solo se pide lugar durante la carga' using errcode = 'P0001', hint = 'fase';
  end if;
  r := app.mesa_ref_normal(v_unidad, p_ref_tipo, p_ref_id);
  pr := app.mesa_protocolo(v_unidad, r ->> 'tipo', (r ->> 'id')::uuid);
  if not coalesce((pr ->> 'existe')::boolean, false)
     or not app.mesa_es_suyo(c, (pr ->> 'servicio_hospital_id')::uuid,
                             case when r ->> 'tipo' <> 'pendiente' then (pr ->> 'servicio_id')::uuid end) then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  if pr ->> 'estado' <> 'pendiente' then
    raise exception 'Esa cirugía ya tiene lugar' using errcode = 'P0001', hint = 'estado';
  end if;
  if not coalesce((pr ->> 'completo')::boolean, false) then
    raise exception 'Falta: %', (select string_agg(x, ', ') from jsonb_array_elements_text(pr -> 'falta') x)
      using errcode = 'P0001', hint = 'protocolo';
  end if;
  if app.mesa_no_permitido(app.mesa_turno_abierto(v_unidad, p.sala_id, p.fecha, p.turno), (c ->> 'sh')::uuid) is not null then
    raise exception 'Esa sala no la usa tu servicio' using errcode = 'P0001', hint = 'tramo';
  end if;
  v_dur := coalesce((pr ->> 'duracion_min')::integer, app.mesa_duracion_sugerida(v_unidad, r ->> 'tipo', (r ->> 'id')::uuid));
  h := app.mesa_horas(v_unidad, p.sala_id, p.fecha, p.turno,
                      jsonb_build_object('excluir', p.id, 'espacio', p.espacio, 'completo', p.turno_completo,
                                         'duracion_min', v_dur));
  if (h ->> 'fin_cadena')::integer > (h ->> 'f')::integer then
    raise exception 'La tuya no cabe en ese lugar: terminaría a las %', app.mesa_hhmm((h ->> 'fin_cadena')::integer - 1)
      using errcode = 'P0001', hint = 'no_cabe';
  end if;
  v_destino := app.mesa_primer_lugar(v_unidad, p.servicio_hospital_id, p.duracion_min, lower(cy.rango), upper(cy.rango) - 1);
  if v_destino is null then
    raise exception 'No hay otro lugar donde quepa la cirugía de ese servicio' using errcode = 'P0001', hint = 'sin_destino';
  end if;
  begin
    insert into public.mesa_peticiones (unidad_id, servicio_id, ciclo_id, programacion_id, pide_servicio_hospital_id,
                                        ref_tipo, ref_id, duracion_min, destino, pedida_por, clave_idempotencia)
    values (v_unidad, app.anfitrion_de(v_unidad), cy.id, p.id, (c ->> 'sh')::uuid, r ->> 'tipo', (r ->> 'id')::uuid, v_dur,
            v_destino, (c ->> 'personal_id')::uuid, p_clave)
    returning * into k;
  exception when unique_violation then
    raise exception 'Ese lugar ya tiene una petición pendiente' using errcode = 'P0001', hint = 'ocupado';
  end;
  return jsonb_build_object('peticion_id', k.id, 'destino_texto', v_destino ->> 'texto', 'repetido', false);
end $$;

-- El jefe del lugar pedido responde. Aceptar: la suya pasa al primer lugar donde cabe (calculado
-- ahora) y la del que pide toma el lugar. Si ya no hay otro lugar, la petición queda rechazada
-- sola (sin error: se responde con el aviso). → {peticion_id, estado, aviso, programacion_id}
create or replace function app.fn_mesa_responder_peticion(p_peticion uuid, p_acepta boolean) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.mesa_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_quien uuid := (c ->> 'personal_id')::uuid;
  k public.mesa_peticiones;
  p public.programaciones_quirofano;
  cy public.colegiada_ciclos;
  v_destino jsonb;
  v_viejo record;
  v_pide jsonb;
  r jsonb;
begin
  if p_acepta is null then
    raise exception 'Di si aceptas' using errcode = '22023';
  end if;
  select * into k from public.mesa_peticiones x where x.id = p_peticion and x.unidad_id = v_unidad for update;
  if k.id is null then
    raise exception 'Esa petición no existe' using errcode = 'P0002';
  end if;
  select * into p from public.programaciones_quirofano x where x.id = k.programacion_id and x.unidad_id = v_unidad for update;
  if not app.mesa_es_suyo(c, p.servicio_hospital_id, case when p.cirugia_id is not null then p.servicio_id end) then
    raise exception 'Esa petición no existe' using errcode = 'P0002';
  end if;
  if k.estado <> 'pendiente' then
    raise exception 'Esa petición ya se respondió' using errcode = 'P0001', hint = 'respondida';
  end if;
  select * into cy from public.colegiada_ciclos x where x.id = k.ciclo_id and x.unidad_id = v_unidad;
  if p.liberada_en is not null
     or app.fase_ciclo(cy.carga_desde, cy.junta_en, cy.limite_en, cy.cerrada_en, app.colegiada_pausada(v_unidad), now()) <> 'carga' then
    update public.mesa_peticiones set estado = 'caducada', respondida_en = now(), respondida_por = v_quien,
                                      aviso = 'La petición caducó'
     where id = k.id and unidad_id = v_unidad returning * into k;
    return jsonb_build_object('peticion_id', k.id, 'estado', k.estado, 'aviso', k.aviso);
  end if;
  if not p_acepta then
    update public.mesa_peticiones set estado = 'rechazada', respondida_en = now(), respondida_por = v_quien
     where id = k.id and unidad_id = v_unidad returning * into k;
    return jsonb_build_object('peticion_id', k.id, 'estado', k.estado, 'aviso', null);
  end if;
  v_destino := app.mesa_primer_lugar(v_unidad, p.servicio_hospital_id, p.duracion_min, lower(cy.rango), upper(cy.rango) - 1);
  if v_destino is null then
    update public.mesa_peticiones set estado = 'rechazada', respondida_en = now(), respondida_por = v_quien,
                                      aviso = 'Ya no hay otro lugar donde quepa la tuya'
     where id = k.id and unidad_id = v_unidad returning * into k;
    return jsonb_build_object('peticion_id', k.id, 'estado', k.estado, 'aviso', k.aviso);
  end if;
  select p.sala_id, p.fecha, p.turno, p.espacio, p.turno_completo into v_viejo;
  perform app.mesa_mover_interno(c, p, (v_destino ->> 'sala_id')::uuid, (v_destino ->> 'fecha')::date,
                                 (v_destino ->> 'turno')::public.turno_quirurgico, (v_destino ->> 'espacio')::integer,
                                 false, false, false);
  -- La del que pide, a nombre de quien pidió (con las reglas de siempre: protocolo y suma).
  v_pide := jsonb_build_object('unidad', v_unidad, 'anfitrion', c ->> 'anfitrion', 'personal_id', k.pedida_por,
                               'rol', 'jefe', 'moderador', false, 'sh', k.pide_servicio_hospital_id,
                               'argus', (select h.servicio_argus_id from public.servicios_hospital h
                                          where h.id = k.pide_servicio_hospital_id and h.unidad_id = v_unidad));
  r := app.mesa_apartar_interno(v_pide, k.ref_tipo, k.ref_id, v_viejo.sala_id, v_viejo.fecha, v_viejo.turno,
                                v_viejo.espacio, v_viejo.turno_completo, k.duracion_min, false, null);
  update public.mesa_peticiones set estado = 'aceptada', respondida_en = now(), respondida_por = v_quien
   where id = k.id and unidad_id = v_unidad returning * into k;
  perform app.mesa_registrar(v_unidad, k.ciclo_id, 'cedio', p.id, (r ->> 'programacion_id')::uuid, p.servicio_hospital_id,
                             k.pide_servicio_hospital_id,
                             format('%s cedió a %s',
                                    (select h.abreviatura from public.servicios_hospital h where h.id = p.servicio_hospital_id),
                                    (select h.abreviatura from public.servicios_hospital h where h.id = k.pide_servicio_hospital_id)),
                             v_quien);
  insert into public.notificaciones (unidad_id, servicio_id, destinatario_id, tipo, severidad, titulo, cuerpo,
                                     recurso_tipo, recurso_id, clave_dedupe)
  select v_unidad, x.servicio_id, x.id, 'mesa_peticion', 'info', 'Te cedieron el lugar que pediste',
         'Tu cirugía quedó en ' || app.mesa_lugar_texto(v_unidad, v_viejo.sala_id, v_viejo.fecha, v_viejo.turno) || '.',
         'programacion_quirofano', (r ->> 'programacion_id')::uuid, 'mesa_peticion:' || k.id
    from public.personal x where x.id = k.pedida_por and x.unidad_id = v_unidad
  on conflict (servicio_id, clave_dedupe) do nothing;
  return jsonb_build_object('peticion_id', k.id, 'estado', k.estado, 'aviso', null,
                            'programacion_id', r ->> 'programacion_id', 'destino_texto', v_destino ->> 'texto');
end $$;

-- ── 9. Permisos ────────────────────────────────────────────────────────────────
do $$
declare
  f text;
begin
  foreach f in array array[
    'app.fn_mesa_apartar(text, uuid, uuid, date, public.turno_quirurgico, smallint, boolean, integer, boolean, uuid)',
    'app.fn_mesa_apartar_lote(jsonb, uuid)',
    'app.fn_mesa_liberar(uuid, integer)',
    'app.fn_mesa_mover(uuid, integer, uuid, date, public.turno_quirurgico, smallint, boolean, boolean)',
    'app.fn_mesa_duracion(uuid, integer, integer, boolean)',
    'app.fn_mesa_responder_propuesta(uuid, boolean)',
    'app.fn_mesa_decidir(uuid, text)',
    'app.fn_mesa_no_listo(uuid, text, text, uuid)',
    'app.fn_mesa_pedir_lugar(uuid, text, uuid, uuid)',
    'app.fn_mesa_responder_peticion(uuid, boolean)'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
