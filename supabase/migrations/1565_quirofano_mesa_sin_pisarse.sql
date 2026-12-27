-- 1565 · Quirófano: apartar, mover, regresar a la cola, tiempo, subir y adelantar en la mesa sin pisarse (fase 1 de
-- guardados, pieza 10; docs/propuestas/fase-1-guardados.md). Parte de las versiones vigentes (la de regresar a la cola, con
-- lo de 1471); la misma regla y las mismas piezas que «Mi servicio» (1564).
--
-- Antes: «Deshacer» un movimiento o un tiempo regresaba lo de antes aunque otra persona ya lo hubiera cambiado, y cambiar
-- el tiempo de una le rechazaba a otra persona mover la de junto.
--
--  · p_visto: el lugar o el tiempo que se veía, como en 1564; en apartar, null (estaba en la cola). En el lote va en cada
--    cirugía («visto»). Se contesta «antes», «quedo», «cambio» y «protegido» (si se comparó): con eso, la pantalla sabe
--    si al deshacer puede dejarle la comparación a la base.
--  · p_deshacer: el «antes» de lo que se deshace; la que tenía hora fija la recupera.
--  · Primero lo de hoy (por autorizar, junta, turno lleno, prestado, protocolo); después se compara, justo antes de guardar.
--  · Quién ve qué no cambia: cada servicio solo toca lo suyo y el moderador, lo de todos. De quien la cambió se dice su
--    nombre y cuándo; nada de otra cirugía.
--  · Subir y adelantar: si ya estaba así no se vuelve a escribir (sigue a nombre de quien lo hizo primero).
--  · Candados: primero los internamientos (como el egreso, 1424), luego los turnos (todos los del lote, en orden) y luego
--    las filas.
--  · Sin p_visto o con el interruptor apagado, todo se guarda como antes.
--
-- Varias unidades: la unidad sale de la sesión y la fila se busca en ella antes de comparar.

drop function app.mesa_mover_interno(jsonb, public.programaciones_quirofano, uuid, date, public.turno_quirurgico, integer, boolean, boolean, boolean);
create function app.mesa_mover_interno(
  c jsonb, p public.programaciones_quirofano, p_sala uuid, p_fecha date, p_turno public.turno_quirurgico,
  p_espacio integer, p_completo boolean, p_forzar boolean, p_reglas boolean, p_visto jsonb default null)
returns jsonb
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
  v_esp integer := case when coalesce(p_completo, false) then 1 else p_espacio end;
  k public.mesa_prestamos;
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
  -- 1203: el permiso es por espacio (prestado libre: cualquiera; ofrecido: según la fase).
  v_no := app.mesa_no_permitido(ab1, p.servicio_hospital_id, v_esp, v_mod);
  if v_no is null and coalesce(p_completo, false) then
    v_no := app.mesa_no_completo(ab1);
  end if;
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
  -- 1203: el préstamo del destino deja de reservar (lo ocupa la que llega).
  if v_esp is not null then
    k := app.ms_tomar_prestamo(v_unidad, p_sala, p_fecha, p_turno, v_esp, p.id);
  end if;
  dst := app.mesa_revisar_destino(v_unidad, p_sala, p_fecha, p_turno, p_espacio, p_completo, p.duracion_min, p.id,
                                  v_mod or not p_reglas, p_forzar);
  -- Lo visto (app.lugar_visto), solo cuando lo mueve una persona y quirófano está protegido.
  if p_visto is not null then
    perform app.revisar_guardado('quirofano', 'public.programaciones_quirofano', p.id, p_visto, app.lugar_ahora(p, p_visto),
      jsonb_build_object('lugar', app.lugar_json(p_sala, p_fecha, p_turno, p_espacio, p_completo)),
      '{"lugar": ["sala_id", "fecha", "turno", "espacio", "turno_completo"]}');
  end if;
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
         ciclo_id = coalesce(ciclo_id, v_ciclo),
         colocada_en = case when (sala_id, fecha, turno, espacio) is distinct from (p_sala, p_fecha, p_turno, (dst ->> 'espacio')::smallint)
                            then now() else colocada_en end,
         colocada_por = case when (sala_id, fecha, turno, espacio) is distinct from (p_sala, p_fecha, p_turno, (dst ->> 'espacio')::smallint)
                             then v_quien else colocada_por end
   where id = p.id and unidad_id = v_unidad
  returning * into p;
  if k.id is not null and k.tomado_programacion_id is distinct from p.id then
    update public.mesa_prestamos set tomado_programacion_id = p.id where id = k.id and unidad_id = v_unidad;
  end if;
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
end
$$;
revoke all on function app.mesa_mover_interno(jsonb, public.programaciones_quirofano, uuid, date, public.turno_quirurgico, integer, boolean, boolean, boolean, jsonb) from public, anon, authenticated, service_role;

drop function app.fn_mesa_mover(uuid, integer, uuid, date, public.turno_quirurgico, smallint, boolean, boolean);
create function app.fn_mesa_mover(
  p_programacion uuid, p_version integer, p_sala uuid, p_fecha date, p_turno public.turno_quirurgico,
  p_espacio smallint, p_completo boolean default false, p_forzar boolean default false, p_visto jsonb default null,
  p_clave uuid default null, p_deshacer jsonb default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.mesa_contexto();
  p public.programaciones_quirofano;
  v_unidad uuid := (c ->> 'unidad')::uuid;
  antes public.programaciones_quirofano;
  r jsonb;
  v_visto jsonb := app.lugar_visto(p_visto);
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('quirofano');
  v_deshacer jsonb := app.deshacer_visto(p_deshacer, v_protegido);
  v_repetido jsonb;
begin
  v_repetido := app.guardado_repetido(p_clave, 'mesa_mover', jsonb_build_array(p_programacion, p_sala, p_fecha, p_turno, p_espacio,
                    coalesce(p_completo, false), p_visto, p_deshacer));
  if v_repetido is not null then
    p := app.programacion_repetida(v_unidad, p_programacion, p_visto,
           v_repetido || jsonb_build_object('pedido', app.lugar_json(p_sala, p_fecha, p_turno, p_espacio, p_completo)));
    return app.mesa_respuesta(p, '[]'::jsonb) || v_repetido || '{"repetido": true}';
  end if;
  perform app.programacion_formar(v_unidad, p_programacion, p_sala, p_fecha);
  p := app.mesa_tomar(c, p_programacion, case when not v_protegido then p_version end);
  antes := p;
  if v_protegido and app.mesa_por_autorizar(p) is null
     and app.programacion_vista(p) -> 'lugar' = app.lugar_json(p_sala, p_fecha, p_turno, p_espacio, p_completo) then
    return app.mesa_respuesta(p, '[]'::jsonb) || app.guardado_listo(p_clave, jsonb_build_object(
      'por_autorizar', false, 'cambio', false, 'quedo', app.programacion_vista(p), 'ref', app.mesa_ref_de(p)));
  end if;
  r := app.mesa_mover_interno(c, p, p_sala, p_fecha, p_turno, p_espacio, p_completo, coalesce(p_forzar, false), true,
                              case when v_protegido then v_visto end);
  perform app.programacion_fijar_hora(v_unidad, p.id, (v_deshacer ->> 'hora_fija')::timestamptz, (c ->> 'personal_id')::uuid);
  select * into p from public.programaciones_quirofano x where x.id = antes.id and x.unidad_id = v_unidad;
  return r || app.mesa_respuesta(p, r -> 'avisos') || app.guardado_listo(p_clave, jsonb_build_object('por_autorizar', r -> 'por_autorizar', 'protegido', v_protegido, 'cambio', true,
    'antes', app.programacion_vista(antes), 'quedo', app.programacion_vista(p), 'ref', app.mesa_ref_de(antes)));
end
$$;
revoke all on function app.fn_mesa_mover(uuid, integer, uuid, date, public.turno_quirurgico, smallint, boolean, boolean, jsonb, uuid, jsonb) from public, anon, service_role;
grant execute on function app.fn_mesa_mover(uuid, integer, uuid, date, public.turno_quirurgico, smallint, boolean, boolean, jsonb, uuid, jsonb) to authenticated;
comment on function app.fn_mesa_mover(uuid, integer, uuid, date, public.turno_quirurgico, smallint, boolean, boolean, jsonb, uuid, jsonb) is
  'guardado: compara el lugar visto en app.mesa_mover_interno, después de revisar el destino';

drop function app.fn_mesa_liberar(uuid, integer);
create function app.fn_mesa_liberar(
  p_programacion uuid, p_version integer default null, p_visto jsonb default null, p_clave uuid default null,
  p_deshacer jsonb default null)
returns jsonb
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
  perform app.mesa_recalcular(v_unidad, p.sala_id, p.fecha, p.turno, v_quien);
  perform app.mesa_terminar();
  perform app.mesa_registrar(v_unidad, (lu ->> 'ciclo_id')::uuid,
                             case when lu ->> 'origen' = 'extemporaneo' then 'extemporaneo_moderador' else 'liberado' end,
                             p.id, null, p.servicio_hospital_id, null, 'liberar', v_quien);
  return app.guardado_listo(p_clave, jsonb_build_object('programacion_id', p.id, 'liberada', true, 'por_autorizar', false,
    'protegido', v_protegido, 'cambio', true, 'antes', app.programacion_vista(antes), 'ref', app.mesa_ref_de(antes)));
end
$$;
revoke all on function app.fn_mesa_liberar(uuid, integer, jsonb, uuid, jsonb) from public, anon, service_role;
grant execute on function app.fn_mesa_liberar(uuid, integer, jsonb, uuid, jsonb) to authenticated;

drop function app.fn_mesa_duracion(uuid, integer, integer, boolean);
create function app.fn_mesa_duracion(
  p_programacion uuid, p_version integer, p_duracion_min integer, p_forzar boolean default false,
  p_visto jsonb default null, p_clave uuid default null)
returns jsonb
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
  antes public.programaciones_quirofano;
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('quirofano');
  v_repetido jsonb;
begin
  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object' or p_visto - 'tiempo' <> '{}') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'mesa_duracion', jsonb_build_array(p_programacion, p_duracion_min, p_visto));
  if v_repetido is not null then
    p := app.programacion_viva(v_unidad, p_programacion, v_repetido);
    if p.id is null then
      select * into p from public.programaciones_quirofano x where x.id = p_programacion and x.unidad_id = v_unidad;
    end if;
    if p_visto is not null then
      perform app.quirofano_revisar(v_repetido, 'public.mesa_registro',
        (select x.id from public.mesa_registro x where x.unidad_id = v_unidad and x.programacion_id = p.id and x.tipo = 'duracion'
          order by x.orden desc limit 1),
        p_visto, jsonb_build_object('tiempo', p.duracion_min), jsonb_build_object('tiempo', p_duracion_min),
        '{"tiempo": ["tipo"]}', true);
    end if;
    return app.mesa_respuesta(p, '[]'::jsonb) || v_repetido || '{"repetido": true}';
  end if;
  perform app.programacion_formar(v_unidad, p_programacion);
  p := app.mesa_tomar(c, p_programacion, case when not v_protegido then p_version end);
  antes := p;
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
  if v_protegido and p.duracion_min = p_duracion_min then
    return app.mesa_respuesta(p, '[]'::jsonb) || app.guardado_listo(p_clave, '{"cambio": false}');
  end if;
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
  if v_protegido then
    -- Las horas también cambian al recorrerse; quién puso el tiempo está en el registro de la mesa.
    perform app.revisar_guardado('quirofano', 'public.mesa_registro',
      (select x.id from public.mesa_registro x where x.unidad_id = v_unidad and x.programacion_id = p.id and x.tipo = 'duracion'
        order by x.orden desc limit 1),
      p_visto, jsonb_build_object('tiempo', p.duracion_min), jsonb_build_object('tiempo', p_duracion_min), '{"tiempo": ["tipo"]}');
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
  return app.mesa_respuesta(p, '[]'::jsonb) || app.guardado_listo(p_clave, jsonb_build_object(
    'protegido', v_protegido, 'cambio', true, 'antes', app.programacion_vista(antes), 'quedo', app.programacion_vista(p)));
end
$$;
revoke all on function app.fn_mesa_duracion(uuid, integer, integer, boolean, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_mesa_duracion(uuid, integer, integer, boolean, jsonb, uuid) to authenticated;

drop function app.mesa_apartar_interno(jsonb, text, uuid, uuid, date, public.turno_quirurgico, integer, boolean, integer, boolean, uuid);
create function app.mesa_apartar_interno(
  c jsonb, p_ref_tipo text, p_ref_id uuid, p_sala uuid, p_fecha date, p_turno public.turno_quirurgico,
  p_espacio integer, p_completo boolean, p_duracion_min integer, p_forzar boolean, p_clave uuid,
  p_visto jsonb default null)
returns jsonb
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
    if viva.id is null and app.mesa_protocolo(v_unidad, r ->> 'tipo', (r ->> 'id')::uuid) ->> 'estado' <> 'pendiente' then
      raise exception 'Esa cirugía ya tiene lugar' using errcode = 'P0001', hint = 'estado';
    end if;
    if viva.id is not null and app.programacion_vista(viva) -> 'lugar' = app.lugar_json(p_sala, p_fecha, p_turno, p_espacio, p_completo) then
      return app.mesa_respuesta(viva, app.aviso_se_queda(viva, p_duracion_min)) || jsonb_build_object('repetido', true, 'cambio', false,
        'quedo', app.programacion_vista(viva));
    end if;
  else
    perform app.mesa_bloquear_turno(p_sala, p_fecha);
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
  v_dur := coalesce(p_duracion_min, (pr ->> 'duracion_min')::integer,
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
  return app.mesa_respuesta(p, v_avisos) || jsonb_build_object('repetido', false, 'cambio', true, 'antes', '{"lugar": null}'::jsonb,
                                                               'quedo', app.programacion_vista(p));
end
$$;
revoke all on function app.mesa_apartar_interno(jsonb, text, uuid, uuid, date, public.turno_quirurgico, integer, boolean, integer, boolean, uuid, jsonb) from public, anon, authenticated, service_role;

drop function app.fn_mesa_apartar(text, uuid, uuid, date, public.turno_quirurgico, smallint, boolean, integer, boolean, uuid);
create function app.fn_mesa_apartar(
  p_ref_tipo text, p_ref_id uuid, p_sala uuid, p_fecha date, p_turno public.turno_quirurgico, p_espacio smallint,
  p_completo boolean default false, p_duracion_min integer default null, p_forzar boolean default false,
  p_clave uuid default null, p_visto jsonb default null, p_deshacer jsonb default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.mesa_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  p public.programaciones_quirofano;
  r jsonb;
  v_visto jsonb := app.lugar_visto(p_visto);
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('quirofano');
  v_deshacer jsonb := app.deshacer_visto(p_deshacer, v_protegido);
  v_repetido jsonb;
begin
  if p_visto is not null then
    v_repetido := app.guardado_repetido(p_clave, 'mesa_apartar', jsonb_build_array(p_ref_tipo, p_ref_id, p_sala, p_fecha, p_turno,
                    p_espacio, coalesce(p_completo, false), p_duracion_min, p_visto, p_deshacer));
    if v_repetido is not null then
      p := app.programacion_repetida(v_unidad, (v_repetido ->> 'programacion_id')::uuid, p_visto, v_repetido
             || jsonb_build_object('pedido', app.lugar_json(p_sala, p_fecha, p_turno, p_espacio, p_completo)));
      return app.mesa_respuesta(p, '[]'::jsonb) || (v_repetido - 'programacion_id') || '{"repetido": true}';
    end if;
  end if;
  r := app.mesa_apartar_interno(c, p_ref_tipo, p_ref_id, p_sala, p_fecha, p_turno, p_espacio, p_completo,
                                p_duracion_min, p_forzar, p_clave, case when v_protegido then v_visto end);
  if v_deshacer ->> 'hora_fija' is not null then
    perform app.programacion_fijar_hora(v_unidad, (r ->> 'programacion_id')::uuid, (v_deshacer ->> 'hora_fija')::timestamptz,
                                        (c ->> 'personal_id')::uuid);
    select * into p from public.programaciones_quirofano x where x.id = (r ->> 'programacion_id')::uuid and x.unidad_id = v_unidad;
    r := r || app.mesa_respuesta(p, r -> 'avisos') || jsonb_build_object('quedo', app.programacion_vista(p));
  end if;
  r := r || jsonb_build_object('protegido', v_protegido);
  perform app.guardado_listo(p_clave, jsonb_build_object('programacion_id', r -> 'programacion_id', 'cambio', r -> 'cambio',
                                                         'protegido', v_protegido,
                                                         'antes', r -> 'antes', 'quedo', r -> 'quedo',
                                                         'ref', app.mesa_ref_normal(v_unidad, p_ref_tipo, p_ref_id)));
  return r;
end
$$;
revoke all on function app.fn_mesa_apartar(text, uuid, uuid, date, public.turno_quirurgico, smallint, boolean, integer, boolean, uuid, jsonb, jsonb) from public, anon, service_role;
grant execute on function app.fn_mesa_apartar(text, uuid, uuid, date, public.turno_quirurgico, smallint, boolean, integer, boolean, uuid, jsonb, jsonb) to authenticated;
comment on function app.fn_mesa_apartar(text, uuid, uuid, date, public.turno_quirurgico, smallint, boolean, integer, boolean, uuid, jsonb, jsonb) is
  'guardado: compara el lugar visto en app.mesa_apartar_interno, después de revisar el destino';

create or replace function app.fn_mesa_apartar_lote(
  p_items jsonb, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.mesa_contexto();
  i jsonb;
  n integer := 0;
  out jsonb := '[]'::jsonb;
  r jsonb;
  v_rep boolean := false;
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_con_visto boolean := false;
  v_protegido boolean;
  v_turnos text[];
  v_repetido jsonb;
begin
  if not coalesce((c ->> 'moderador')::boolean, false) then
    raise exception 'Solo el moderador propone espacios' using errcode = '42501';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0
     or jsonb_array_length(p_items) > 200 then
    raise exception 'No hay nada que enviar' using errcode = '22023';
  end if;
  select bool_or(x ? 'visto') into v_con_visto from jsonb_array_elements(p_items) x;
  v_protegido := v_con_visto and app.guardados_protegidos('quirofano');
  if v_con_visto then
    v_repetido := app.guardado_repetido(p_clave, 'mesa_apartar_lote', p_items);
  end if;
  if v_repetido is not null then
    -- Cada una sigue donde la dejó el lote; si otra persona cambió alguna, se dice cuál.
    perform app.programacion_repetida(v_unidad, (x ->> 'programacion_id')::uuid, '{}', x,
        jsonb_build_object('programacion_id', x -> 'programacion_id', 'ref_id', x -> 'ref_id'))
       from jsonb_array_elements(v_repetido -> 'hechas') x;
    select jsonb_agg(app.mesa_respuesta(app.programacion_de_ref(v_unidad, z.ref ->> 'tipo', (z.ref ->> 'id')::uuid, false), '[]') order by z.i)
      into out from (select app.mesa_ref_normal(v_unidad, x ->> 'ref_tipo', (x ->> 'ref_id')::uuid), o
                       from jsonb_array_elements(p_items) with ordinality w (x, o)) z (ref, i);
    return jsonb_build_object('programaciones', out, 'repetido', true);
  end if;
  -- Todos los internamientos y luego todos los turnos del lote, de una vez y en orden: los del destino y los de las que ya
  -- tienen lugar.
  begin
    perform app.apartar_internamiento(v_unidad, z.ref ->> 'tipo', (z.ref ->> 'id')::uuid) from (
      select distinct app.mesa_ref_normal(v_unidad, x ->> 'ref_tipo', (x ->> 'ref_id')::uuid) from jsonb_array_elements(p_items) x
       order by 1) z (ref);
    select array_agg(distinct t) into v_turnos from (
      select s.id || '/' || (x ->> 'fecha')::date from jsonb_array_elements(p_items) x
        join public.salas s on s.id = (x ->> 'sala_id')::uuid and s.unidad_id = v_unidad
      union
      select y.sala_id || '/' || y.fecha from jsonb_array_elements(p_items) x
        cross join lateral app.mesa_ref_normal(v_unidad, x ->> 'ref_tipo', (x ->> 'ref_id')::uuid) z (ref)
        cross join lateral app.programacion_de_ref(v_unidad, z.ref ->> 'tipo', (z.ref ->> 'id')::uuid, false) y
       where v_protegido) w (t);
  exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
    raise exception 'Revisa los lugares propuestos' using errcode = '22023';
  end;
  perform app.quirofano_candados(v_turnos);
  for i in select x from jsonb_array_elements(p_items) x loop
    n := n + 1;
    begin
      r := app.mesa_apartar_interno(c, i ->> 'ref_tipo', (i ->> 'ref_id')::uuid, (i ->> 'sala_id')::uuid,
                                    (i ->> 'fecha')::date, (i ->> 'turno')::public.turno_quirurgico,
                                    (i ->> 'espacio')::integer, coalesce((i ->> 'completo')::boolean, false),
                                    (i ->> 'duracion_min')::integer, false,
                                    case when p_clave is not null then md5(p_clave::text || ':' || n)::uuid end,
                                    case when v_protegido then app.lugar_visto(i -> 'visto') end);
    exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
      raise exception 'Revisa los lugares propuestos' using errcode = '22023';
    end;
    v_rep := v_rep or coalesce((r ->> 'repetido')::boolean, false);
    out := out || r;
  end loop;
  if v_con_visto then
    perform app.guardado_listo(p_clave, jsonb_build_object('hechas', (select jsonb_agg(jsonb_build_object(
      'programacion_id', o -> 'programacion_id', 'quedo', o -> 'quedo', 'ref_id', x -> 'ref_id',
      'ref', app.mesa_ref_normal(v_unidad, x ->> 'ref_tipo', (x ->> 'ref_id')::uuid)))
      from jsonb_array_elements(p_items) with ordinality a (x, i) join jsonb_array_elements(out) with ordinality b (o, i) using (i))));
  end if;
  return jsonb_build_object('programaciones', out, 'repetido', v_rep);
end
$$;
comment on function app.fn_mesa_apartar_lote(jsonb, uuid) is
  'guardado: compara el lugar visto de cada cirugía en app.mesa_apartar_interno; si una choca, no se aparta ninguna';

drop function app.fn_mesa_subir(text, uuid, boolean);
create function app.fn_mesa_subir(
  p_ref_tipo text, p_ref_id uuid, p_subir boolean, p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.mesa_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_quien uuid := (c ->> 'personal_id')::uuid;
  r jsonb;
  pr jsonb;
  d public.mesa_cirugia_datos;
  v_nuevo boolean := coalesce(p_subir, false);
  v_cambio boolean;
  v_repetido jsonb;
begin
  r := app.mesa_ref_normal(v_unidad, p_ref_tipo, p_ref_id);
  if r ->> 'tipo' = 'pendiente' then
    raise exception 'Las pendientes de la colegiada ya están a la vista del moderador' using errcode = 'P0001';
  end if;
  pr := app.mesa_protocolo(v_unidad, r ->> 'tipo', (r ->> 'id')::uuid);
  if not coalesce((pr ->> 'existe')::boolean, false)
     or not app.mesa_es_suyo(c, (pr ->> 'servicio_hospital_id')::uuid, (pr ->> 'servicio_id')::uuid) then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object' or p_visto - 'subida' <> '{}') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'mesa_subir', jsonb_build_array(r, v_nuevo, p_visto));
  if v_repetido is not null then
    if p_visto is not null then
      select * into d from public.mesa_cirugia_datos x
       where x.unidad_id = v_unidad and x.ref_tipo = r ->> 'tipo' and x.ref_id = (r ->> 'id')::uuid;
      perform app.quirofano_revisar(v_repetido, 'public.mesa_cirugia_datos', d.id, p_visto,
        jsonb_build_object('subida', d.subida_en is not null), jsonb_build_object('subida', v_nuevo), '{"subida": ["subida_en"]}');
    end if;
    return v_repetido;
  end if;
  d := app.mesa_datos_tomar(v_unidad, r, pr, v_quien);
  v_cambio := app.revisar_guardado('quirofano', 'public.mesa_cirugia_datos', d.id, p_visto,
    jsonb_build_object('subida', d.subida_en is not null), jsonb_build_object('subida', v_nuevo), '{"subida": ["subida_en"]}') <> 'igual';
  if not v_cambio then
    return app.guardado_listo(p_clave, jsonb_build_object('subida', v_nuevo, 'version', d.version, 'cambio', false));
  end if;
  update public.mesa_cirugia_datos
     set subida_en = case when coalesce(p_subir, false) then coalesce(subida_en, now()) end,
         subida_por = case when coalesce(p_subir, false) then coalesce(subida_por, v_quien) end
   where id = d.id and unidad_id = v_unidad
  returning * into d;
  return app.guardado_listo(p_clave, jsonb_build_object('subida', d.subida_en is not null, 'version', d.version, 'cambio', true));
end
$$;
revoke all on function app.fn_mesa_subir(text, uuid, boolean, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_mesa_subir(text, uuid, boolean, jsonb, uuid) to authenticated;

drop function app.fn_mesa_adelantar(text, uuid, boolean);
create function app.fn_mesa_adelantar(
  p_ref_tipo text, p_ref_id uuid, p_adelantar boolean, p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.mesa_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_quien uuid := (c ->> 'personal_id')::uuid;
  r jsonb;
  pr jsonb;
  d public.mesa_cirugia_datos;
  v_nuevo boolean := coalesce(p_adelantar, false);
  v_cambio boolean;
  v_repetido jsonb;
begin
  if not coalesce((c ->> 'moderador')::boolean, false) then
    raise exception 'Solo el moderador adelanta' using errcode = '42501';
  end if;
  r := app.mesa_ref_normal(v_unidad, p_ref_tipo, p_ref_id);
  pr := app.mesa_protocolo(v_unidad, r ->> 'tipo', (r ->> 'id')::uuid);
  if not coalesce((pr ->> 'existe')::boolean, false) or pr ->> 'servicio_hospital_id' is null then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object' or p_visto - 'adelantada' <> '{}') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'mesa_adelantar', jsonb_build_array(r, v_nuevo, p_visto));
  if v_repetido is not null then
    if p_visto is not null then
      select * into d from public.mesa_cirugia_datos x
       where x.unidad_id = v_unidad and x.ref_tipo = r ->> 'tipo' and x.ref_id = (r ->> 'id')::uuid;
      perform app.quirofano_revisar(v_repetido, 'public.mesa_cirugia_datos', d.id, p_visto,
        jsonb_build_object('adelantada', d.adelantada_en is not null), jsonb_build_object('adelantada', v_nuevo), '{"adelantada": ["adelantada_en"]}');
    end if;
    return v_repetido;
  end if;
  d := app.mesa_datos_tomar(v_unidad, r, pr, v_quien);
  v_cambio := app.revisar_guardado('quirofano', 'public.mesa_cirugia_datos', d.id, p_visto,
    jsonb_build_object('adelantada', d.adelantada_en is not null), jsonb_build_object('adelantada', v_nuevo), '{"adelantada": ["adelantada_en"]}') <> 'igual';
  if not v_cambio then
    return app.guardado_listo(p_clave, jsonb_build_object('adelantada', v_nuevo, 'version', d.version, 'cambio', false));
  end if;
  update public.mesa_cirugia_datos
     set adelantada_en = case when coalesce(p_adelantar, false) then coalesce(adelantada_en, now()) end,
         adelantada_por = case when coalesce(p_adelantar, false) then coalesce(adelantada_por, v_quien) end
   where id = d.id and unidad_id = v_unidad
  returning * into d;
  perform app.mesa_registrar(v_unidad, null, 'adelantado', null, null, (pr ->> 'servicio_hospital_id')::uuid, null,
                             case when coalesce(p_adelantar, false) then 'adelantada' else 'ya no adelantada' end, v_quien,
                             app.hoy_de_la_unidad(v_unidad));
  return app.guardado_listo(p_clave, jsonb_build_object('adelantada', d.adelantada_en is not null, 'version', d.version, 'cambio', true));
end
$$;
revoke all on function app.fn_mesa_adelantar(text, uuid, boolean, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_mesa_adelantar(text, uuid, boolean, jsonb, uuid) to authenticated;
