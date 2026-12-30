-- 1452 · Quirófano: mover, quitar la fecha, ordenar, tiempo, programar y prestar en «Mi servicio» sin pisarse (fase 1 de
-- guardados, pieza 9; docs/propuestas/fase-1-guardados.md). Parte de las versiones vigentes; parámetros nuevos, opcionales
-- y al final.
--
-- Antes: Ana mueve una cirugía, Beto la pasa a otro día y Ana toca «Deshacer»: volvía a donde Ana la tenía. Y al revés:
-- Ana cambiaba el tiempo de una y a Beto se le rechazaba mover otra, porque la versión de la fila sube con cualquier cosa.
--
--  · p_visto es el LUGAR que se veía ({"lugar": sala, día, turno, espacio y turno completo}; null: en la cola), el tiempo
--    ({"tiempo": 90}), el orden del turno ({"orden": [ids]}) o el préstamo ({"prestado": …}). La versión ya no cuenta: que
--    una se recorra porque movieron otra no choca. Tampoco si solo cambió de espacio al acomodar el turno sin que nadie la
--    tomara a ella («colocada_en» sigue igual). Tiempo y lugar no se comparan entre sí.
--  · Si otra persona ya la cambió, se rechaza con lo que hay, quién y cuándo. Lo que el turno ya no permite (lleno, cerrado,
--    prestado, ya quitada) se dice antes, con su mensaje de siempre.
--  · Se contesta «antes» (lo que ESTE guardado reemplazó en la base) y «quedo»: con eso se deshace. «cambio» false: ya estaba.
--  · p_deshacer: el «antes» del guardado que se deshace. Con él, lo que tenía hora fija la recupera; lo reprogramado vuelve a
--    Suspendidas, con su causa y su historia; y el material que ya estaba confirmado antes de darle fecha sigue confirmado.
--  · Programar una que ya tiene lugar: choca y dice dónde. Con ese lugar como visto («Poner el mío»), la mueve.
--  · Ordenar: si alguien agregó otra al turno, se conserva en su sitio; choca solo si cambiaron el orden de las que se veían.
--  · p_clave: repetir contesta lo mismo si lo que dejó ese guardado sigue ahí; si otra persona ya lo cambió, choca, también con
--    el interruptor apagado o sin p_visto (app.quirofano_revisar). Con otros datos se rechaza en lugar de decir «guardado».
--  · Sin p_visto o con el interruptor apagado, todo se guarda como antes.
--  · Candados: siempre primero el internamiento (como el egreso, 1424), luego los turnos (en orden) y luego las filas
--    (app.programacion_formar). Antes, mover o recuperar
--    apartaban la fila primero y dos personas a la vez podían quedar esperándose.
--
-- Varias unidades: unidad y servicio salen de la sesión, y la fila se busca en ellos antes de comparar.

create function app.lugar_json(p_sala uuid, p_fecha date, p_turno public.turno_quirurgico, p_espacio integer, p_completo boolean)
returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('sala_id', p_sala, 'fecha', p_fecha, 'turno', p_turno,
                            'espacio', case when coalesce(p_completo, false) then 1 else p_espacio end,
                            'turno_completo', coalesce(p_completo, false))
$$;

-- Una programación como se ve: su lugar, su tiempo de sala, cuándo la puso alguien ahí y su hora, si la tiene fija.
create function app.programacion_vista(p public.programaciones_quirofano) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('lugar', app.lugar_json(p.sala_id, p.fecha, p.turno, p.espacio, p.turno_completo),
                            'tiempo', p.duracion_min, 'colocada_en', p.colocada_en)
         || case when p.hora_fija then jsonb_build_object('hora_fija', p.inicio) else '{}' end
$$;

-- El lugar que mandó la pantalla, escrito como el de la base. Acepta entero el «quedo» de un guardado.
create function app.lugar_visto(p_visto jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare
  l jsonb := p_visto -> 'lugar';
begin
  if p_visto is null then
    return null;
  end if;
  if jsonb_typeof(p_visto) <> 'object' or p_visto - '{lugar,colocada_en,tiempo,hora_fija}'::text[] <> '{}' or l is null
     or jsonb_typeof(l) not in ('object', 'null') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  begin
    return jsonb_build_object('colocada_en', (p_visto ->> 'colocada_en')::timestamptz,
      'lugar', case when l <> 'null' then app.lugar_json((l ->> 'sala_id')::uuid, (l ->> 'fecha')::date,
        (l ->> 'turno')::public.turno_quirurgico, (l ->> 'espacio')::integer, (l ->> 'turno_completo')::boolean) end);
  exception when data_exception then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end;
end $$;

-- Dónde está ahora, para comparar con lo visto (app.lugar_visto). Si solo cambió de espacio en su turno porque acomodaron
-- otra, nadie la tocó a ella: cuenta como la vieron.
create function app.lugar_ahora(p public.programaciones_quirofano, p_visto jsonb) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('lugar', case
           when p.id is null then null
           when jsonb_typeof(p_visto -> 'lugar') = 'object' then
             case when p.colocada_en = (p_visto ->> 'colocada_en')::timestamptz
                       and v.lugar - 'espacio' = (p_visto -> 'lugar') - 'espacio' then p_visto -> 'lugar' else v.lugar end
           else v.lugar end)
    from (select app.programacion_vista(p) -> 'lugar') v (lugar)
$$;

-- Lo que mandó quien la programa y no se pone, porque otra persona ya la programó con lo suyo: se dice, no se pierde callado.
create function app.aviso_se_queda(p public.programaciones_quirofano, p_duracion_min integer, p_codigos jsonb default null)
returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select case when cardinality(q.que) = 0 then '[]'::jsonb else jsonb_build_array(jsonb_build_object('clave', 'se_queda', 'texto',
           case when cardinality(q.que) = 1 then 'Se queda ' else 'Se quedan ' end
           || regexp_replace(array_to_string(q.que, ', '), ', ([^,]*)$', ' y \1') || ' que ya tenía.')) end
    from (select array_remove(array[
             case when o.op is not null and (o.op ->> 'codigo', o.op ->> 'texto')
                         is distinct from (c.procedimiento_planeado_cie9, c.procedimiento_planeado_texto) then 'la operación' end,
             case when nullif(btrim(p_codigos ->> 'diagnostico_cie10'), '') <> c.diagnostico_cie10 then 'el diagnóstico' end,
             case when p_duracion_min <> p.duracion_min then 'el tiempo de sala' end], null)
            from (select case when nullif(btrim(p_codigos ->> 'procedimiento_cie9'), '') is not null
                              then app.operacion_capturada(p_codigos ->> 'procedimiento_cie9', p_codigos ->> 'procedimiento_texto') end) o (op)
            left join public.cirugias c on c.id = p.cirugia_id and c.servicio_id = p.servicio_id) q (que)
$$;

-- La programación viva de una cirugía, un paciente de Piso o una pendiente de la colegiada (app.mesa_ref_normal). Con
-- p_apartar espera a quien la esté programando en ese momento.
create function app.programacion_de_ref(p_unidad uuid, p_tipo text, p_id uuid, p_apartar boolean)
returns public.programaciones_quirofano
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.programaciones_quirofano;
begin
  if p_apartar then
    case p_tipo
      when 'pendiente' then perform from public.colegiada_pendientes x where x.id = p_id and x.unidad_id = p_unidad for update;
      when 'estancia' then perform from public.estancias x where x.id = p_id and x.unidad_id = p_unidad for update;
      else perform from public.cirugias x where x.id = p_id and x.unidad_id = p_unidad for update;
    end case;
  end if;
  if p_tipo = 'pendiente' then
    select y.* into p from public.colegiada_pendientes x join public.programaciones_quirofano y on y.id = x.programacion_id
     where x.id = p_id and x.unidad_id = p_unidad and y.unidad_id = p_unidad and y.liberada_en is null;
  else
    select y.* into p from public.cirugias x join public.programaciones_quirofano y on y.cirugia_id = x.id
     where x.unidad_id = p_unidad and y.unidad_id = p_unidad and y.liberada_en is null and x.estado = 'programada'
       and case when p_tipo = 'estancia' then x.estancia_id = p_id else x.id = p_id end
     order by y.creado_en desc, y.id limit 1;
  end if;
  return p;
end $$;

-- Cómo sigue la cirugía de un guardado que se repite (se perdió la respuesta): esa programación o, si la quitaron, la que
-- tenga ahora; vacía, si está en la cola. `ref`: a quién se le guardó (la pendiente deja de decirlo al quitarle el lugar).
create function app.programacion_viva(p_unidad uuid, p_programacion uuid, p_repetido jsonb)
returns public.programaciones_quirofano
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.programaciones_quirofano;
begin
  select * into p from public.programaciones_quirofano x where x.id = p_programacion and x.unidad_id = p_unidad;
  if p.liberada_en is null then
    return p;
  end if;
  return app.programacion_de_ref(p_unidad, case when p.cirugia_id is not null then 'cirugia' else 'pendiente' end,
                                 coalesce(p.cirugia_id, (p_repetido #>> '{ref,id}')::uuid), false);
end $$;

-- Repetir un guardado del lugar: contesta lo mismo si sigue como la dejó (`quedo`) o como se pidió (`pedido`, si la
-- autorizaron después); que se recorra porque acomodaron otra no cuenta. Si otra persona la cambió, choca, encendido o apagado.
create function app.programacion_repetida(p_unidad uuid, p_programacion uuid, p_visto jsonb, p_repetido jsonb, p_mas jsonb default '{}')
returns public.programaciones_quirofano
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.programaciones_quirofano;
  viva public.programaciones_quirofano := app.programacion_viva(p_unidad, p_programacion, p_repetido);
  v_ahora jsonb := app.lugar_ahora(viva, p_repetido -> 'quedo');
  v_dejo jsonb := jsonb_build_object('lugar', p_repetido #> '{quedo,lugar}');
begin
  select * into p from public.programaciones_quirofano x where x.id = p_programacion and x.unidad_id = p_unidad;
  if v_ahora <> v_dejo
     and not (p_repetido ? 'pedido' and v_ahora = jsonb_build_object('lugar', p_repetido -> 'pedido')) then
    if p_mas <> '{}' then
      v_ahora := jsonb_build_object('lugar', case when viva.id is null then p_mas else (v_ahora -> 'lugar') || p_mas end);
    end if;
    if p_visto is null then
      -- Sin lo visto no se puede poner lo suyo encima: primero hay que volver a leer.
      raise exception 'La cirugía cambió mientras la movías; vuelve a cargar' using errcode = 'PT409', hint = 'conflicto_version';
    end if;
    perform app.quirofano_revisar(p_repetido, 'public.programaciones_quirofano', coalesce(viva.id, p.id), p_visto, v_ahora, v_dejo,
      case when viva.id is null then '{"lugar": ["liberada_en"]}'::jsonb
           else '{"lugar": ["sala_id", "fecha", "turno", "espacio", "turno_completo"]}' end,
      true);
  end if;
  return case when viva.id is null then p else viva end;
end $$;

-- Candados de los turnos de una programación (donde está) y de su destino, siempre en el mismo orden y antes de apartar
-- la fila. Si la movieron mientras esperaba, los suelta y vuelve a formarse donde quedó.
create function app.programacion_formar(p_unidad uuid, p_programacion uuid, p_sala uuid default null, p_fecha date default null)
returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_sala uuid;
  v_fecha date;
begin
  perform app.apartar_internamiento(p_unidad, 'programacion', p_programacion);
  if not exists (select from public.salas s where s.id = p_sala and s.unidad_id = p_unidad) then
    p_sala := null;
  end if;
  loop
    select x.sala_id, x.fecha into v_sala, v_fecha from public.programaciones_quirofano x
     where x.id = p_programacion and x.unidad_id = p_unidad;
    begin
      perform app.mesa_bloquear_turno(v_sala, v_fecha, p_sala, p_fecha);
      if not exists (select from public.programaciones_quirofano x where x.id = p_programacion and x.unidad_id = p_unidad
                       and (x.sala_id, x.fecha) is distinct from (v_sala, v_fecha)) then
        return;
      end if;
      raise exception 'Se movió mientras esperaba' using errcode = 'QX001';
    exception when sqlstate 'QX001' then null;
    end;
  end loop;
end $$;

-- El «antes» de lo que se deshace; nada, si quirófano no está protegido (se deshace como antes).
create function app.deshacer_visto(p_deshacer jsonb, p_protegido boolean) returns jsonb
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_deshacer is null or not coalesce(p_protegido, false) then
    return null;
  end if;
  if jsonb_typeof(p_deshacer) <> 'object' or p_deshacer - '{lugar,tiempo,colocada_en,hora_fija,suspension_id}'::text[] <> '{}' then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'deshacer';
  end if;
  begin
    return jsonb_build_object('hora_fija', (p_deshacer ->> 'hora_fija')::timestamptz,
                              'suspension_id', (p_deshacer ->> 'suspension_id')::uuid);
  exception when data_exception then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'deshacer';
  end;
end $$;

-- Al deshacer, la hora fija que esa cirugía ya tuvo en ese mismo turno (sale de su historia: no se puede poner otra).
create function app.programacion_fijar_hora(p_unidad uuid, p_programacion uuid, p_hora timestamptz, p_quien uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p public.programaciones_quirofano;
begin
  if p_hora is null then
    return;
  end if;
  select * into p from public.programaciones_quirofano x where x.id = p_programacion and x.unidad_id = p_unidad;
  if not exists (select from public.programacion_cambios k
                   join public.programaciones_quirofano o on o.id = k.programacion_id and o.unidad_id = p_unidad
                  where k.unidad_id = p_unidad and (o.id = p.id or o.cirugia_id = p.cirugia_id)
                    and (k.antes ->> 'inicio')::timestamptz = p_hora and (k.antes ->> 'sala_id')::uuid = p.sala_id
                    and (k.antes ->> 'fecha')::date = p.fecha and k.antes ->> 'turno' = p.turno::text) then
    return;
  end if;
  perform app.mesa_diferir();
  update public.programaciones_quirofano
     set hora_fija = true, inicio = p_hora, fin = p_hora + make_interval(mins => p.duracion_min)
   where id = p.id and unidad_id = p_unidad;
  perform app.mesa_recalcular(p_unidad, p.sala_id, p.fecha, p.turno, p_quien);
  perform app.mesa_terminar();
end $$;

-- Una suspensión resuelta solo se reabre al deshacer su reprogramación (app.fn_ms_desprogramar); lo registrado no cambia.
create or replace function app.suspension_fija() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if (new.unidad_id, new.servicio_id, new.cirugia_id, new.programacion_id, new.tipo, new.grupo, new.causa,
      new.detalle, new.que_falta, new.registrada_por, new.registrada_en, new.via, new.clave_idempotencia,
      new.creado_en)
     is distinct from (old.unidad_id, old.servicio_id, old.cirugia_id, old.programacion_id, old.tipo, old.grupo,
                       old.causa, old.detalle, old.que_falta, old.registrada_por, old.registrada_en, old.via,
                       old.clave_idempotencia, old.creado_en)
     or old.anulada_en is not null
     or (old.resuelta_en is not null and new.resuelta_en is distinct from old.resuelta_en
         and not (new.resuelta_en is null and new.reprogramada_en_id is null
                  and coalesce(current_setting('app.suspension_regresa', true), '') = old.id::text)) then
    raise exception 'La suspensión registrada no se edita' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function app.lugar_json(uuid, date, public.turno_quirurgico, integer, boolean),
  app.deshacer_visto(jsonb, boolean), app.programacion_fijar_hora(uuid, uuid, timestamptz, uuid),
  app.programacion_vista(public.programaciones_quirofano), app.lugar_visto(jsonb),
  app.lugar_ahora(public.programaciones_quirofano, jsonb), app.aviso_se_queda(public.programaciones_quirofano, integer, jsonb),
  app.programacion_de_ref(uuid, text, uuid, boolean),
  app.programacion_formar(uuid, uuid, uuid, date), app.programacion_viva(uuid, uuid, jsonb),
  app.programacion_repetida(uuid, uuid, jsonb, jsonb, jsonb) from public, anon, authenticated, service_role;

-- Al deshacer, el material que ya estaba confirmado antes de darle fecha se queda confirmado.
drop function app.mesa_liberar_interno(uuid, public.programaciones_quirofano, uuid, text);
create function app.mesa_liberar_interno(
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
  return p;
end
$$;
revoke all on function app.mesa_liberar_interno(uuid, public.programaciones_quirofano, uuid, text, boolean) from public, anon, authenticated, service_role;

drop function app.fn_ms_mover(uuid, integer, uuid, date, public.turno_quirurgico, smallint, boolean, boolean);
create function app.fn_ms_mover(
  p_programacion uuid, p_version integer, p_sala uuid, p_fecha date, p_turno public.turno_quirurgico,
  p_espacio smallint, p_completo boolean default false, p_festivo_ok boolean default false,
  p_visto jsonb default null, p_clave uuid default null, p_deshacer jsonb default null)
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
  v_visto jsonb := app.lugar_visto(p_visto);
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('quirofano');
  v_deshacer jsonb := app.deshacer_visto(p_deshacer, v_protegido);
  v_repetido jsonb;
begin
  perform app.ms_exigir_programar(c);
  v_repetido := app.guardado_repetido(p_clave, 'ms_mover', jsonb_build_array(p_programacion, p_sala, p_fecha, p_turno, p_espacio,
                    coalesce(p_completo, false), p_visto, p_deshacer));
  if v_repetido is not null then
    p := app.programacion_repetida(v_unidad, p_programacion, p_visto, v_repetido);
    return app.ms_respuesta(p, '[]'::jsonb, true) || v_repetido;
  end if;
  perform app.programacion_formar(v_unidad, p_programacion, p_sala, p_fecha);
  p := app.ms_tomar(c, p_programacion, case when not v_protegido then p_version end);
  antes := p;
  if p.fecha < app.hoy_de_la_unidad(v_unidad) then
    raise exception 'Esa cirugía ya pasó: no se mueve' using errcode = 'P0001', hint = 'pasado';
  end if;
  perform app.ms_validar_destino(c, p_sala, p_fecha, p_turno);
  if (p.sala_id, p.fecha, p.turno, p.espacio, p.turno_completo)
     is not distinct from (p_sala, p_fecha, p_turno, case when coalesce(p_completo, false) then 1 else p_espacio end,
                           coalesce(p_completo, false)) then
    return app.ms_respuesta(p, '[]'::jsonb, true) || app.guardado_listo(p_clave, jsonb_build_object('cambio', false, 'quedo', app.programacion_vista(p)));
  end if;
  if p.fecha <> p_fecha then
    v_avisos := v_avisos || app.ms_exigir_festivo(v_unidad, p_fecha, p_festivo_ok);
  end if;
  v_pres := app.ms_prestamo_en(v_unidad, p_sala, p_fecha, p_turno, case when coalesce(p_completo, false) then 1 else p_espacio end);
  if v_pres.id is not null then
    raise exception 'Ese espacio está prestado: recupéralo antes de programar ahí' using errcode = 'P0001', hint = 'prestado';
  end if;
  dst := app.mesa_revisar_destino(v_unidad, p_sala, p_fecha, p_turno, p_espacio, p_completo, p.duracion_min, p.id,
                                  false, false);
  if v_protegido then
    perform app.revisar_guardado('quirofano', 'public.programaciones_quirofano', p.id, v_visto, app.lugar_ahora(p, v_visto),
      jsonb_build_object('lugar', app.lugar_json(p_sala, p_fecha, p_turno, p_espacio, p_completo)),
      '{"lugar": ["sala_id", "fecha", "turno", "espacio", "turno_completo"]}');
  end if;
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
  perform app.programacion_fijar_hora(v_unidad, p.id, (v_deshacer ->> 'hora_fija')::timestamptz, v_quien);
  select * into p from public.programaciones_quirofano x where x.id = p.id;
  insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues, lote, por)
  values (v_unidad, p.servicio_id, p.id, 'movida', app.programacion_foto(antes), app.programacion_foto(p), v_lote, v_quien);
  if p.fecha <> antes.fecha then
    perform app.preparar_cirugia_interna(p.cirugia_id, p.fecha)
       from public.cirugias x where x.id = p.cirugia_id and x.estancia_id is not null;
  end if;
  v_avisos := v_avisos || app.quirofano_cambio_de_dia(p, antes.fecha);
  return app.ms_respuesta(p, v_avisos, false) || app.guardado_listo(p_clave, jsonb_build_object(
    'lote', v_lote, 'cambio', true, 'antes', app.programacion_vista(antes), 'quedo', app.programacion_vista(p)));
end
$$;
revoke all on function app.fn_ms_mover(uuid, integer, uuid, date, public.turno_quirurgico, smallint, boolean, boolean, jsonb, uuid, jsonb) from public, anon, service_role;
grant execute on function app.fn_ms_mover(uuid, integer, uuid, date, public.turno_quirurgico, smallint, boolean, boolean, jsonb, uuid, jsonb) to authenticated;

drop function app.fn_ms_desprogramar(uuid, integer);
create function app.fn_ms_desprogramar(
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
  if v_deshacer ->> 'suspension_id' is not null then
    -- Se deshace «Reprogramar»: tiene que ser la última suspensión de esta cirugía, y ya resuelta.
    select * into s from public.cirugia_suspensiones x
     where x.servicio_id = p.servicio_id and x.cirugia_id = p.cirugia_id and x.tipo = 'suspendida' and x.anulada_en is null
     order by x.registrada_en desc, x.id limit 1 for update;
    -- La que quitó un egreso solo la regresa deshacer el egreso (1424).
    if s.id is distinct from (v_deshacer ->> 'suspension_id')::uuid or s.resuelta_en is null or s.egreso_estancia_id is not null then
      raise exception 'Esa suspensión ya no es la última de la cirugía' using errcode = 'P0001', hint = 'estado';
    end if;
  end if;
  perform app.mesa_diferir();
  -- El cuerpo de «Desprogramar» (0902) es el de la mesa para una de Argus (1152).
  p := app.mesa_liberar_interno(v_unidad, p, v_quien, null, v_deshacer is not null);
  perform app.mesa_recalcular(v_unidad, p.sala_id, p.fecha, p.turno, v_quien);
  perform app.mesa_terminar();
  if s.id is not null then
    update public.cirugias set estado = 'suspendida' where servicio_id = p.servicio_id and id = p.cirugia_id;
    perform set_config('app.suspension_regresa', s.id::text, true);
    update public.cirugia_suspensiones set resuelta_en = null, reprogramada_en_id = null where servicio_id = p.servicio_id and id = s.id;
    perform set_config('app.suspension_regresa', '', true);
  end if;
  return app.guardado_listo(p_clave, jsonb_build_object('programacion_id', p.id, 'cirugia_id', p.cirugia_id, 'liberada', true,
                            'cambio', true, 'antes', app.programacion_vista(antes), 'suspendida', s.id is not null,
                            'version', p.version,
                            'estado_paciente', (select e.estado from public.cirugias x
                                                  join public.estancias e on e.servicio_id = x.servicio_id and e.id = x.estancia_id
                                                 where x.servicio_id = p.servicio_id and x.id = p.cirugia_id)));
end
$$;
revoke all on function app.fn_ms_desprogramar(uuid, integer, jsonb, uuid, jsonb) from public, anon, service_role;
grant execute on function app.fn_ms_desprogramar(uuid, integer, jsonb, uuid, jsonb) to authenticated;

-- Cómo quedó el turno: las del servicio, en su orden.
create function app.ms_turno_ordenado(p_unidad uuid, p_servicio uuid, p_sala uuid, p_fecha date, p_turno public.turno_quirurgico)
returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('programacion_id', q.id, 'espacio', q.espacio, 'inicio', q.inicio, 'fin', q.fin,
                                               'version', q.version, 'hora_fija', q.hora_fija) order by q.espacio), '[]')
    from public.programaciones_quirofano q
   where q.unidad_id = p_unidad and q.sala_id = p_sala and q.fecha = p_fecha and q.turno = p_turno and q.liberada_en is null
     and q.espacio is not null and q.servicio_id = p_servicio and q.cirugia_id is not null
     and not exists (select from public.mesa_prestamos r where r.unidad_id = p_unidad and r.tomado_programacion_id = q.id
                                                           and r.recuperado_en is null)
$$;
revoke all on function app.ms_turno_ordenado(uuid, uuid, uuid, date, public.turno_quirurgico)
  from public, anon, authenticated, service_role;

drop function app.fn_ms_ordenar_turno(uuid, date, public.turno_quirurgico, jsonb, jsonb);
create function app.fn_ms_ordenar_turno(
  p_sala uuid, p_fecha date, p_turno public.turno_quirurgico, p_orden jsonb, p_version jsonb default null,
  p_visto jsonb default null, p_clave uuid default null)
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
  v_espacios jsonb := '{}';
  v_horas jsonb := '{}';
  v_comunes uuid[];
  v_antes jsonb;
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('quirofano');
  v_repetido jsonb;
begin
  perform app.ms_exigir_programar(c);
  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object' or p_visto - 'orden' <> '{}'
       or jsonb_typeof(p_visto -> 'orden') is distinct from 'array') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'ms_ordenar_turno', jsonb_build_array(p_sala, p_fecha, p_turno, p_orden, p_visto));
  if v_repetido is not null then
    if p_visto is not null then
      select coalesce(array_agg(coalesce(pedida ->> 'id', pedida #>> '{}')::uuid order by lugar_n), '{}'),
             (array_agg((pedida ->> 'id')::uuid) filter (where (pedida ->> 'arrastrada')::boolean))[1]
        into v_ids, v_arrastrada from jsonb_array_elements(p_orden) with ordinality z (pedida, lugar_n);
      v_comunes := array(select q.id from public.programaciones_quirofano q
                          where q.unidad_id = v_unidad and q.sala_id = p_sala and q.fecha = p_fecha and q.turno = p_turno
                            and q.liberada_en is null and q.id = any (v_ids) order by q.espacio, q.id);
      -- La que se tomó ya no está en este turno: se dice dónde quedó.
      if not v_arrastrada = any (v_comunes) then
        p := app.programacion_viva(v_unidad, v_arrastrada, v_repetido);
        perform app.quirofano_revisar(v_repetido, 'public.programaciones_quirofano', coalesce(p.id, v_arrastrada), p_visto,
          app.lugar_ahora(p, null), '{"lugar": false}',
          case when p.id is null then '{"lugar": ["liberada_en"]}'::jsonb
               else '{"lugar": ["sala_id", "fecha", "turno", "espacio", "turno_completo"]}' end,
          true);
      end if;
      v_ids := array(select y from unnest(v_ids) with ordinality z (y, n) where y = any (v_comunes) order by n);
      perform app.quirofano_revisar(v_repetido, 'public.programaciones_quirofano',
        (select k.programacion_id from public.programacion_cambios k
          where k.unidad_id = v_unidad and k.programacion_id = any (v_comunes) and k.tipo = 'movida' order by k.orden desc limit 1),
        p_visto, jsonb_build_object('orden', to_jsonb(v_comunes)), jsonb_build_object('orden', to_jsonb(v_ids)),
        '{"orden": ["espacio"]}', true);
    end if;
    return v_repetido || jsonb_build_object('turno', app.ms_turno_ordenado(v_unidad, v_servicio, p_sala, p_fecha, p_turno));
  end if;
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
        if x ? 'espacio' then
          v_espacios := v_espacios || jsonb_build_object(v_ids[cardinality(v_ids)]::text, (x ->> 'espacio')::integer);
        end if;
        if v_protegido and x ? 'hora_fija' then
          v_horas := v_horas || jsonb_build_object(v_ids[cardinality(v_ids)]::text, (x ->> 'hora_fija')::timestamptz);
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
  perform app.apartar_internamiento(v_unidad, 'programacion', v_arrastrada);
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
  if v_protegido then
    -- La que se tomó ya no está en este turno: no se vuelve a traer; se dice dónde quedó.
    if v_arrastrada is not null and not v_arrastrada = any (v_vivas) then
      p := app.ms_tomar(c, v_arrastrada, null);
      perform app.revisar_guardado('quirofano', 'public.programaciones_quirofano', p.id, '{"lugar": false}',
        jsonb_build_object('lugar', app.programacion_vista(p) -> 'lugar'), '{"lugar": null}',
        '{"lugar": ["sala_id", "fecha", "turno", "espacio", "turno_completo"]}');
    end if;
    -- Se compara solo el orden, entre las que se veían y siguen aquí. Quién: el último que lo movió.
    v_comunes := array(select y from unnest(v_vivas) with ordinality z (y, n) where y = any (v_ids) order by n);
    v_ids := array(select y from unnest(v_ids) with ordinality z (y, n) where y = any (v_comunes) order by n);
    if app.revisar_guardado('quirofano', 'public.programaciones_quirofano',
         (select k.programacion_id from public.programacion_cambios k
           where k.unidad_id = v_unidad and k.programacion_id = any (v_comunes) and k.tipo = 'movida'
           order by k.orden desc limit 1),
         jsonb_build_object('orden', coalesce((select jsonb_agg(y order by n) from jsonb_array_elements(p_visto -> 'orden')
                                                 with ordinality z (y, n) where y in (select to_jsonb(w) from unnest(v_comunes) w)), '[]')),
         jsonb_build_object('orden', to_jsonb(v_comunes)), jsonb_build_object('orden', to_jsonb(v_ids)),
         '{"orden": ["espacio"]}') = 'igual' then
      return jsonb_build_object('turno', app.ms_turno_ordenado(v_unidad, v_servicio, p_sala, p_fecha, p_turno))
        || app.guardado_listo(p_clave, jsonb_build_object('lote', v_lote, 'cambio', false));
    end if;
    -- Las que alguien agregó se quedan en su sitio; las demás, en el orden que se pidió.
    v_ids := array(select case when y = any (v_comunes)
                               then v_ids[(count(*) filter (where y = any (v_comunes)) over (order by n))::integer] else y end
                     from unnest(v_vivas) with ordinality z (y, n) order by n);
  end if;
  if not (v_vivas @> v_ids and v_ids @> v_vivas) then
    raise exception 'El turno cambió mientras lo acomodabas; vuelve a cargar' using errcode = 'PT409', hint = 'conflicto_version';
  end if;
  if exists (select from public.programaciones_quirofano q where q.id = any (v_vivas) and q.turno_completo) then
    raise exception 'Turno completo: no hay nada que reordenar' using errcode = 'P0001', hint = 'no_vacio';
  end if;
  if not v_protegido and p_version is not null and exists (
       select from public.programaciones_quirofano q
        where q.id = any (v_vivas) and p_version ? q.id::text and (p_version ->> q.id::text)::integer <> q.version) then
    raise exception 'La cirugía cambió mientras la movías; vuelve a cargar' using errcode = 'PT409', hint = 'conflicto_version';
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
  -- Al deshacer, cada una vuelve al espacio exacto que tenía, si siguen libres.
  if (select count(distinct value) from jsonb_each_text(v_espacios)) = cardinality(v_ids)
     and not exists (select from unnest(v_ids) y where not v_espacios ? y::text or (v_espacios ->> y::text)::integer = any (v_fijos)
                       or (v_espacios ->> y::text)::integer not between 1 and 24) then
    v_libres := array(select (v_espacios ->> y::text)::integer from unnest(v_ids) with ordinality z (y, n) order by n);
  end if;
  v_antes := (select jsonb_agg(jsonb_build_object('id', q.id, 'espacio', q.espacio)
                                  || case when q.hora_fija then jsonb_build_object('hora_fija', q.inicio) else '{}' end order by q.espacio)
                from public.programaciones_quirofano q where q.id = any (v_vivas));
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
  perform app.programacion_fijar_hora(v_unidad, k.key::uuid, k.value::timestamptz, v_quien) from jsonb_each_text(v_horas) k
    where k.key::uuid = any (v_vivas);
  return jsonb_build_object('turno', app.ms_turno_ordenado(v_unidad, v_servicio, p_sala, p_fecha, p_turno))
    || app.guardado_listo(p_clave, jsonb_build_object('lote', v_lote, 'cambio', true, 'antes', v_antes));
end
$$;
revoke all on function app.fn_ms_ordenar_turno(uuid, date, public.turno_quirurgico, jsonb, jsonb, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_ms_ordenar_turno(uuid, date, public.turno_quirurgico, jsonb, jsonb, jsonb, uuid) to authenticated;

drop function app.fn_ms_duracion(uuid, integer, integer);
create function app.fn_ms_duracion(
  p_programacion uuid, p_version integer, p_duracion_min integer, p_visto jsonb default null,
  p_clave uuid default null)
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
  antes public.programaciones_quirofano;
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('quirofano');
  v_repetido jsonb;
begin
  perform app.ms_exigir_programar(c);
  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object' or p_visto - 'tiempo' <> '{}') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'ms_duracion', jsonb_build_array(p_programacion, p_duracion_min, p_visto));
  if v_repetido is not null then
    p := app.programacion_viva(v_unidad, p_programacion, v_repetido);
    if p.id is null then
      select * into p from public.programaciones_quirofano x where x.id = p_programacion and x.unidad_id = v_unidad;
    end if;
    if p_visto is not null then
      perform app.quirofano_revisar(v_repetido, 'public.mesa_cirugia_datos',
        (select d.id from public.mesa_cirugia_datos d, app.mesa_ref_de(p) r
          where d.unidad_id = v_unidad and d.ref_tipo = r ->> 'tipo' and d.ref_id = (r ->> 'id')::uuid),
        p_visto, jsonb_build_object('tiempo', p.duracion_min), jsonb_build_object('tiempo', p_duracion_min),
        '{"tiempo": ["duracion_min"]}', true);
    end if;
    return app.ms_respuesta(p, '[]'::jsonb, true) || v_repetido;
  end if;
  perform app.programacion_formar(v_unidad, p_programacion);
  p := app.ms_tomar(c, p_programacion, case when not v_protegido then p_version end);
  antes := p;
  if p.turno is null or p.espacio is null then
    raise exception 'Esa cirugía no está en un espacio' using errcode = 'P0001';
  end if;
  if p.fecha < app.hoy_de_la_unidad(v_unidad) then
    raise exception 'Esa cirugía ya pasó' using errcode = 'P0001', hint = 'pasado';
  end if;
  if p_duracion_min is null or p_duracion_min < 10 or p_duracion_min > 960 then
    raise exception 'Pon la duración de la cirugía (de 10 minutos a 16 horas)' using errcode = '22023', hint = 'duracion';
  end if;
  if v_protegido and p.duracion_min = p_duracion_min then
    return app.ms_respuesta(p, '[]'::jsonb, true) || app.guardado_listo(p_clave, '{"cambio": false}');
  end if;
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
  if v_protegido then
    -- Las horas también cambian al recorrerse; quién puso el tiempo está en los datos de la cirugía.
    perform app.revisar_guardado('quirofano', 'public.mesa_cirugia_datos',
      (select d.id from public.mesa_cirugia_datos d, app.mesa_ref_de(p) r
        where d.unidad_id = v_unidad and d.ref_tipo = r ->> 'tipo' and d.ref_id = (r ->> 'id')::uuid),
      p_visto, jsonb_build_object('tiempo', p.duracion_min), jsonb_build_object('tiempo', p_duracion_min),
      '{"tiempo": ["duracion_min"]}');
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
  return app.ms_respuesta(p, '[]'::jsonb, false) || app.guardado_listo(p_clave, jsonb_build_object(
    'cambio', true, 'antes', app.programacion_vista(antes), 'quedo', app.programacion_vista(p)));
end
$$;
revoke all on function app.fn_ms_duracion(uuid, integer, integer, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_ms_duracion(uuid, integer, integer, jsonb, uuid) to authenticated;

drop function app.fn_ms_programar(text, uuid, uuid, date, public.turno_quirurgico, smallint, boolean, integer, uuid, jsonb, text, boolean, boolean, jsonb, uuid);
create function app.fn_ms_programar(
  p_ref_tipo text, p_ref_id uuid, p_sala uuid, p_fecha date, p_turno public.turno_quirurgico, p_espacio smallint,
  p_completo boolean default false, p_duracion_min integer default null, p_cirujano uuid default null,
  p_sangre jsonb default null, p_notas text default null, p_sin_protocolo boolean default false,
  p_festivo_ok boolean default false, p_codigos jsonb default null, p_clave uuid default null,
  p_visto jsonb default null, p_deshacer jsonb default null)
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
  viva public.programaciones_quirofano;
  v_ahora jsonb;
  v_visto jsonb := app.lugar_visto(p_visto);
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('quirofano');
  v_deshacer jsonb := app.deshacer_visto(p_deshacer, v_protegido);
  v_repetido jsonb;
begin
  perform app.ms_exigir_programar(c);
  if p_visto is not null then
    v_repetido := app.guardado_repetido(p_clave, 'ms_programar', jsonb_build_array(p_ref_tipo, p_ref_id, p_sala, p_fecha, p_turno,
                    p_espacio, coalesce(p_completo, false), p_duracion_min, p_visto, p_deshacer));
    if v_repetido is not null then
      p := app.programacion_repetida(v_unidad, (v_repetido ->> 'programacion_id')::uuid, p_visto, v_repetido);
      return app.ms_respuesta(p, '[]'::jsonb, true) || (v_repetido - 'programacion_id');
    end if;
  elsif p_clave is not null then
    select * into p from public.programaciones_quirofano x
     where x.unidad_id = v_unidad and x.servicio_id = v_servicio and x.clave_idempotencia = p_clave;
    if p.id is not null then
      p := app.programacion_repetida(v_unidad, p.id, null, jsonb_build_object('quedo', jsonb_build_object('colocada_en', p.creado_en,
             'lugar', app.lugar_json(p_sala, p_fecha, p_turno, p_espacio, p_completo))));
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
  perform app.apartar_internamiento(v_unidad, r ->> 'tipo', (r ->> 'id')::uuid);  -- 1424
  if v_protegido then
    viva := app.programacion_de_ref(v_unidad, r ->> 'tipo', (r ->> 'id')::uuid, false);
    perform app.programacion_formar(v_unidad, viva.id, p_sala, p_fecha);
    viva := app.programacion_de_ref(v_unidad, r ->> 'tipo', (r ->> 'id')::uuid, true);
    -- La de otro servicio, u otra cirugía del mismo paciente, no es esta.
    if viva.servicio_id <> v_servicio or p_ref_tipo = 'cirugia' and viva.cirugia_id is distinct from p_ref_id then
      viva := null;
    end if;
  else
    perform app.mesa_bloquear_turno(p_sala, p_fecha);
  end if;
  if viva.id is not null and app.programacion_vista(viva) -> 'lugar' = app.lugar_json(p_sala, p_fecha, p_turno, p_espacio, p_completo) then
    return app.ms_respuesta(viva, app.aviso_se_queda(viva, p_duracion_min, p_codigos), true) || app.guardado_listo(p_clave,
      jsonb_build_object('programacion_id', viva.id, 'cambio', false, 'quedo', app.programacion_vista(viva)));
  end if;
  v_pres := app.ms_prestamo_en(v_unidad, p_sala, p_fecha, p_turno, case when coalesce(p_completo, false) then 1 else p_espacio end);
  if v_pres.id is not null then
    raise exception 'Ese espacio está prestado: recupéralo antes de programar ahí' using errcode = 'P0001', hint = 'prestado';
  end if;
  dst := app.mesa_revisar_destino(v_unidad, p_sala, p_fecha, p_turno, p_espacio, p_completo, coalesce(viva.duracion_min, v_dur), viva.id, false, false);
  if v_protegido then
    v_ahora := app.lugar_ahora(viva, v_visto);
    if viva.id is not null and v_ahora -> 'lugar' <> v_visto -> 'lugar' then
      v_ahora := jsonb_set(v_ahora, '{lugar,programacion_id}', to_jsonb(viva.id));
    end if;
    perform app.revisar_guardado('quirofano', 'public.programaciones_quirofano', viva.id, v_visto, v_ahora,
        jsonb_build_object('lugar', app.lugar_json(p_sala, p_fecha, p_turno, p_espacio, p_completo)),
        '{"lugar": ["sala_id", "fecha", "turno", "espacio", "turno_completo"]}');
    if viva.id is not null then
      -- «Poner el mío»: ya se vio dónde está; se mueve de ahí.
      v_repetido := app.fn_ms_mover(viva.id, null, p_sala, p_fecha, p_turno, p_espacio, p_completo, p_festivo_ok,
                                    app.programacion_vista(viva));
      perform app.guardado_listo(p_clave, jsonb_build_object('programacion_id', viva.id, 'cambio', true,
                                                             'antes', v_repetido -> 'antes', 'quedo', v_repetido -> 'quedo'));
      return v_repetido || jsonb_build_object('avisos', (v_repetido -> 'avisos') || app.aviso_se_queda(viva, p_duracion_min, p_codigos));
    end if;
  end if;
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
  perform app.programacion_fijar_hora(v_unidad, p.id, (v_deshacer ->> 'hora_fija')::timestamptz, v_quien);
  select * into p from public.programaciones_quirofano x where x.id = p.id;
  perform app.mesa_registrar(v_unidad, null, 'programado_ms', p.id, null, v_sh, null,
                             app.mesa_lugar_texto(v_unidad, p_sala, p_fecha, p_turno), v_quien);
  if coalesce((pr ->> 'existe')::boolean, false) and not coalesce((pr ->> 'completo')::boolean, true)
     and r ->> 'tipo' <> 'estancia' then
    v_avisos := v_avisos || jsonb_build_object('clave', 'protocolo_incompleto', 'texto',
                  'Protocolo incompleto: ' || app.mesa_texto_falta('falta ', pr -> 'falta')
                  || '. En tu sala propia queda programada con este aviso; para apartar en la colegiada sí se exige completo.');
  end if;
  select * into m from public.solicitudes_material x
   where x.servicio_id = v_servicio and x.cirugia_id = p.cirugia_id and x.anulada_en is null
   order by x.creado_en desc limit 1;
  v_avisos := v_avisos
              || app.quirofano_aviso_cirujano(v_servicio, (select coalesce(x.cirujano_id, (select e.medico_tratante_id from public.estancias e where e.id = x.estancia_id and e.servicio_id = v_servicio)) from public.cirugias x where x.id = p.cirugia_id), p.fecha)
              || app.quirofano_aviso_vigencia(p.cirugia_id, p.fecha)
              || case when m.id is not null and m.estado <> 'confirmado'
                      then jsonb_build_array(jsonb_build_object('clave', 'material_sin_confirmar', 'texto',
                             'El material (' || m.nombre || ') aún no está confirmado.'))
                      else '[]'::jsonb end;
  return app.ms_respuesta(p, v_avisos, false) || app.guardado_listo(p_clave, jsonb_build_object('programacion_id', p.id,
    'cambio', true, 'antes', '{"lugar": null}'::jsonb, 'quedo', app.programacion_vista(p)));
end
$$;
revoke all on function app.fn_ms_programar(text, uuid, uuid, date, public.turno_quirurgico, smallint, boolean, integer, uuid, jsonb, text, boolean, boolean, jsonb, uuid, jsonb, jsonb) from public, anon, service_role;
grant execute on function app.fn_ms_programar(text, uuid, uuid, date, public.turno_quirurgico, smallint, boolean, integer, uuid, jsonb, text, boolean, boolean, jsonb, uuid, jsonb, jsonb) to authenticated;

drop function app.fn_ms_reprogramar(uuid, uuid, date, public.turno_quirurgico, smallint, boolean, integer, uuid, boolean, boolean);
create function app.fn_ms_reprogramar(
  p_cirugia uuid, p_sala uuid, p_fecha date, p_turno public.turno_quirurgico, p_espacio smallint,
  p_completo boolean default false, p_duracion_min integer default null, p_clave uuid default null,
  p_sin_protocolo boolean default false, p_festivo_ok boolean default false, p_visto jsonb default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.ms_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_servicio uuid := (c ->> 'servicio')::uuid;
  x public.cirugias;
  s public.cirugia_suspensiones;
  r jsonb;
  p public.programaciones_quirofano;
  viva public.programaciones_quirofano;
  v_ahora jsonb;
  v_visto jsonb := app.lugar_visto(p_visto);
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('quirofano');
  v_repetido jsonb;
begin
  perform app.ms_exigir_programar(c);
  if p_visto is not null then
    v_repetido := app.guardado_repetido(p_clave, 'ms_reprogramar', jsonb_build_array(p_cirugia, p_sala, p_fecha, p_turno, p_espacio,
                    coalesce(p_completo, false), p_duracion_min, p_visto));
    if v_repetido is not null then
      p := app.programacion_repetida(v_unidad, (v_repetido ->> 'programacion_id')::uuid, p_visto, v_repetido);
      return app.ms_respuesta(p, '[]'::jsonb, true) || (v_repetido - 'programacion_id') || jsonb_build_object('reprogramada', true);
    end if;
  elsif p_clave is not null and exists (select from public.programaciones_quirofano y
                                      where y.unidad_id = v_unidad and y.servicio_id = v_servicio
                                        and y.clave_idempotencia = p_clave) then
    return app.fn_ms_programar('cirugia', p_cirugia, p_sala, p_fecha, p_turno, p_espacio, p_completo, p_duracion_min,
                               null, null, null, p_sin_protocolo, p_festivo_ok, null, p_clave);
  end if;
  perform app.apartar_internamiento(v_unidad, 'cirugia', p_cirugia);
  if v_protegido then
    viva := app.programacion_de_ref(v_unidad, 'cirugia', p_cirugia, false);
  end if;
  perform app.programacion_formar(v_unidad, viva.id, p_sala, p_fecha);
  select * into x from public.cirugias y
   where y.id = p_cirugia and y.servicio_id = v_servicio and y.unidad_id = v_unidad for update;
  if x.id is null then
    raise exception 'Cirugía no encontrada' using errcode = 'P0002';
  end if;
  if v_protegido and x.estado = 'programada' then
    -- Otra persona ya la reprogramó: en el mismo lugar, no hay nada que hacer; en otro, se dice dónde.
    viva := app.programacion_de_ref(v_unidad, 'cirugia', x.id, false);
    if viva.id is not null and app.programacion_vista(viva) -> 'lugar' = app.lugar_json(p_sala, p_fecha, p_turno, p_espacio, p_completo) then
      return app.ms_respuesta(viva, app.aviso_se_queda(viva, p_duracion_min), true) || app.guardado_listo(p_clave,
        jsonb_build_object('programacion_id', viva.id, 'cambio', false, 'quedo', app.programacion_vista(viva)));
    end if;
    perform app.ms_validar_destino(c, p_sala, p_fecha, p_turno);
    perform app.mesa_revisar_destino(v_unidad, p_sala, p_fecha, p_turno, p_espacio, p_completo,
                                     coalesce(viva.duracion_min, p_duracion_min), viva.id, false, false);
    v_ahora := app.lugar_ahora(viva, v_visto);
    if viva.id is not null and v_ahora -> 'lugar' <> v_visto -> 'lugar' then
      v_ahora := jsonb_set(v_ahora, '{lugar,programacion_id}', to_jsonb(viva.id));
    end if;
    perform app.revisar_guardado('quirofano', 'public.programaciones_quirofano', viva.id, v_visto, v_ahora,
        jsonb_build_object('lugar', app.lugar_json(p_sala, p_fecha, p_turno, p_espacio, p_completo)),
        '{"lugar": ["sala_id", "fecha", "turno", "espacio", "turno_completo"]}');
    if viva.id is not null then
      -- «Poner el mío»: ya se vio dónde está; se mueve de ahí.
      v_repetido := app.fn_ms_mover(viva.id, null, p_sala, p_fecha, p_turno, p_espacio, p_completo, p_festivo_ok,
                                    app.programacion_vista(viva));
      perform app.guardado_listo(p_clave, jsonb_build_object('programacion_id', viva.id, 'cambio', true,
                                                             'antes', v_repetido -> 'antes', 'quedo', v_repetido -> 'quedo'));
      return v_repetido || jsonb_build_object('avisos', (v_repetido -> 'avisos') || app.aviso_se_queda(viva, p_duracion_min));
    end if;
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
  perform app.guardado_listo(p_clave, jsonb_build_object('programacion_id', r -> 'programacion_id', 'cambio', true, 'quedo', r -> 'quedo',
    'antes', jsonb_build_object('lugar', null, 'suspension_id', s.id)));
  return r || jsonb_build_object('reprogramada', true, 'antes', jsonb_build_object('lugar', null, 'suspension_id', s.id));
end
$$;
revoke all on function app.fn_ms_reprogramar(uuid, uuid, date, public.turno_quirurgico, smallint, boolean, integer, uuid, boolean, boolean, jsonb) from public, anon, service_role;
grant execute on function app.fn_ms_reprogramar(uuid, uuid, date, public.turno_quirurgico, smallint, boolean, integer, uuid, boolean, boolean, jsonb) to authenticated;

drop function app.fn_ms_prestar(uuid, date, public.turno_quirurgico, boolean, uuid, integer);
create function app.fn_ms_prestar(
  p_sala uuid, p_fecha date, p_turno public.turno_quirurgico, p_completo boolean default false,
  p_clave uuid default null, p_espacio integer default null, p_visto jsonb default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.ms_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_quien uuid := (c ->> 'personal_id')::uuid;
  v_regla jsonb;
  h0 jsonb;
  h jsonb;
  v_esp integer;
  k public.mesa_prestamos;
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('quirofano');
  v_repetido jsonb;
begin
  perform app.ms_exigir_programar(c);
  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object' or p_visto - 'prestado' <> '{}') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  if p_visto is not null then
    v_repetido := app.guardado_repetido(p_clave, 'ms_prestar', jsonb_build_array(p_sala, p_fecha, p_turno,
                    coalesce(p_completo, false), p_espacio, p_visto));
    if v_repetido is not null then
      select * into k from public.mesa_prestamos x where x.id = (v_repetido ->> 'prestamo_id')::uuid and x.unidad_id = v_unidad;
      perform app.quirofano_revisar(v_repetido, 'public.mesa_prestamos', k.id, p_visto, jsonb_build_object('prestado',
          k.recuperado_en is null or (app.ms_prestamo_en(v_unidad, k.sala_id, k.fecha, k.turno, k.espacio)).id is not null),
        '{"prestado": true}', '{"prestado": ["recuperado_en"]}', true);
      return app.ms_prestamo_respuesta(k, true) || v_repetido;
    end if;
  elsif p_clave is not null then
    select * into k from public.mesa_prestamos x
     where x.unidad_id = v_unidad and x.clave_idempotencia = p_clave and x.servicio_id = (c ->> 'servicio')::uuid;
    if k.id is not null then
      if k.recuperado_en is not null and (app.ms_prestamo_en(v_unidad, k.sala_id, k.fecha, k.turno, k.espacio)).id is null then
        raise exception 'El préstamo cambió; vuelve a cargar' using errcode = 'PT409', hint = 'conflicto_version';
      end if;
      return app.ms_prestamo_respuesta(k, true);
    end if;
  end if;
  perform app.ms_validar_destino(c, p_sala, p_fecha, p_turno);
  v_regla := app.ms_exigir_sin_junta(v_unidad, p_fecha);
  perform app.mesa_bloquear_turno(p_sala, p_fecha);
  if v_protegido then
    k := app.ms_prestamo_en(v_unidad, p_sala, p_fecha, p_turno, case when coalesce(p_completo, false) then 1 else p_espacio end);
    if k.turno_completo = coalesce(p_completo, false) and k.tomado_en is null
       and app.revisar_guardado('quirofano', 'public.mesa_prestamos', k.id, p_visto, '{"prestado": true}', '{"prestado": true}') = 'igual' then
      return app.ms_prestamo_respuesta(k, true) || app.guardado_listo(p_clave,
        jsonb_build_object('prestamo_id', k.id, 'cambio', false));
    end if;
  end if;
  h0 := app.mesa_horas(v_unidad, p_sala, p_fecha, p_turno, null);
  if coalesce(p_completo, false) then
    if jsonb_array_length(h0 -> 'filas') > 0 then
      raise exception 'El turno completo solo se presta con el turno vacío' using errcode = 'P0001', hint = 'no_vacio';
    end if;
    v_esp := 1;
  else
    if (h0 ->> 'completo')::boolean then
      raise exception 'Ese turno ya está completo' using errcode = 'P0001', hint = 'ocupado';
    end if;
    if p_espacio is not null and p_espacio not between 1 and (h0 ->> 'n')::integer then
      raise exception 'Solo se prestan los espacios del turno' using errcode = '22023', hint = 'espacio';
    end if;
    if (h0 -> 'ocupados') @> to_jsonb(p_espacio) then
      raise exception 'Ese espacio se acaba de ocupar' using errcode = 'P0001', hint = 'ocupado';
    end if;
    -- El que se tocó; sin decir cuál, el último base libre (N, o N-1…).
    v_esp := coalesce(p_espacio, (select max(e) from generate_series(1, (h0 ->> 'n')::integer) e
                                   where not ((h0 -> 'ocupados') @> to_jsonb(e))));
    if v_esp is null then
      raise exception 'No queda un espacio libre para prestar en ese turno' using errcode = 'P0001', hint = 'ocupado';
    end if;
    h := app.mesa_horas(v_unidad, p_sala, p_fecha, p_turno,
                        jsonb_build_object('espacio', v_esp, 'duracion_min', app.ms_tiempo_sala(v_unidad)));
    if (h ->> 'fin_cadena')::integer > (h ->> 'f')::integer then
      raise exception 'No cabe: terminaría a las % y el turno se aprovecha hasta las %',
        app.mesa_hhmm((h ->> 'fin_cadena')::integer - 1), app.mesa_hhmm((h ->> 'f')::integer)
        using errcode = 'P0001', hint = 'no_cabe';
    end if;
  end if;
  begin
    insert into public.mesa_prestamos (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, espacio,
                                       turno_completo, prestado_por, clave_idempotencia)
    values (v_unidad, (c ->> 'servicio')::uuid, (c ->> 'sh')::uuid, p_sala, p_fecha, p_turno, v_esp,
            coalesce(p_completo, false), v_quien, p_clave)
    returning * into k;
  exception when unique_violation then
    raise exception 'Ese espacio se acaba de ocupar' using errcode = 'P0001', hint = 'ocupado';
  end;
  -- Lo que ya estaba en el turno se recorre a la cadena con (o sin) la reserva.
  perform app.mesa_diferir();
  perform app.mesa_recalcular(v_unidad, k.sala_id, k.fecha, k.turno, v_quien);
  perform app.mesa_terminar();
  perform app.mesa_registrar(v_unidad, (v_regla ->> 'ciclo_id')::uuid, 'prestado', null, null, (c ->> 'sh')::uuid, null,
                             app.mesa_lugar_texto(v_unidad, p_sala, p_fecha, p_turno)
                             || case when k.turno_completo then ' · turno completo' else ' · espacio ' || k.espacio end,
                             v_quien, p_fecha);
  perform app.ms_avisar_prestamo(v_unidad, k);
  return app.ms_prestamo_respuesta(k, false) || app.guardado_listo(p_clave, jsonb_build_object('prestamo_id', k.id, 'cambio', true));
end
$$;
revoke all on function app.fn_ms_prestar(uuid, date, public.turno_quirurgico, boolean, uuid, integer, jsonb) from public, anon, service_role;
grant execute on function app.fn_ms_prestar(uuid, date, public.turno_quirurgico, boolean, uuid, integer, jsonb) to authenticated;

drop function app.fn_ms_recuperar(uuid, integer);
create function app.fn_ms_recuperar(
  p_prestamo uuid, p_version integer default null, p_visto jsonb default null, p_clave uuid default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  c jsonb := app.ms_contexto();
  v_unidad uuid := (c ->> 'unidad')::uuid;
  v_quien uuid := (c ->> 'personal_id')::uuid;
  v_regla jsonb;
  k public.mesa_prestamos;
  otro public.mesa_prestamos;
  v_protegido boolean := p_visto is not null and app.guardados_protegidos('quirofano');
  v_repetido jsonb;
begin
  perform app.ms_exigir_programar(c);
  select * into k from public.mesa_prestamos x
   where x.id = p_prestamo and x.unidad_id = v_unidad and x.servicio_id = (c ->> 'servicio')::uuid
     and x.servicio_hospital_id = (c ->> 'sh')::uuid;
  if k.id is null then
    raise exception 'Préstamo no encontrado' using errcode = 'P0002';
  end if;
  if p_visto is not null and (jsonb_typeof(p_visto) <> 'object' or p_visto - 'prestado' <> '{}') then
    raise exception 'Revisa los datos' using errcode = '22023', hint = 'visto';
  end if;
  v_repetido := app.guardado_repetido(p_clave, 'ms_recuperar', jsonb_build_array(p_prestamo, p_visto));
  if v_repetido is not null then
    if p_visto is not null then
      otro := app.ms_prestamo_en(v_unidad, k.sala_id, k.fecha, k.turno, k.espacio);
      perform app.quirofano_revisar(v_repetido, 'public.mesa_prestamos', otro.id, p_visto, jsonb_build_object('prestado', otro.id),
        '{"prestado": null}', '{"prestado": ["prestado_por"]}', true);
    end if;
    return app.ms_prestamo_respuesta(k, true) || v_repetido;
  end if;
  -- Primero el turno y luego la fila, como quien lo aparta en la mesa.
  perform app.mesa_bloquear_turno(k.sala_id, k.fecha);
  select * into k from public.mesa_prestamos x where x.id = k.id for update;
  if v_protegido and k.recuperado_en is not null then
    -- Ya se recuperó: es lo mismo, salvo que alguien lo haya vuelto a prestar.
    otro := app.ms_prestamo_en(v_unidad, k.sala_id, k.fecha, k.turno, k.espacio);
    if app.revisar_guardado('quirofano', 'public.mesa_prestamos', otro.id, p_visto, jsonb_build_object('prestado', otro.id),
         '{"prestado": null}', '{"prestado": ["prestado_por"]}') = 'igual' then
      return app.ms_prestamo_respuesta(k, true) || app.guardado_listo(p_clave, '{"cambio": false}');
    end if;
  end if;
  if k.recuperado_en is not null then
    raise exception 'Ese préstamo ya se recuperó' using errcode = 'P0001', hint = 'recuperado';
  end if;
  if not v_protegido and p_version is not null and k.version <> p_version then
    raise exception 'El préstamo cambió; vuelve a cargar' using errcode = 'PT409', hint = 'conflicto_version';
  end if;
  if k.fecha < app.hoy_de_la_unidad(v_unidad) then
    raise exception 'Esa fecha ya pasó' using errcode = 'P0001', hint = 'pasado';
  end if;
  v_regla := app.ms_exigir_sin_junta(v_unidad, k.fecha);
  if k.tomado_en is not null then
    raise exception 'Ya lo apartó otro servicio: no se recupera' using errcode = 'P0001', hint = 'tomado';
  end if;
  update public.mesa_prestamos set recuperado_en = now(), recuperado_por = v_quien
   where id = k.id and unidad_id = v_unidad returning * into k;
  -- Lo que ya estaba en el turno se recorre a la cadena con (o sin) la reserva.
  perform app.mesa_diferir();
  perform app.mesa_recalcular(v_unidad, k.sala_id, k.fecha, k.turno, v_quien);
  perform app.mesa_terminar();
  perform app.mesa_registrar(v_unidad, (v_regla ->> 'ciclo_id')::uuid, 'recuperado', null, null, k.servicio_hospital_id,
                             null, app.mesa_lugar_texto(v_unidad, k.sala_id, k.fecha, k.turno), v_quien, k.fecha);
  return app.ms_prestamo_respuesta(k, false) || app.guardado_listo(p_clave, '{"cambio": true}');
end
$$;
revoke all on function app.fn_ms_recuperar(uuid, integer, jsonb, uuid) from public, anon, service_role;
grant execute on function app.fn_ms_recuperar(uuid, integer, jsonb, uuid) to authenticated;
