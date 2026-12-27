-- 1453 · Quirófano: decisiones de una vez (fase 1 de guardados, piezas 13 y 14; docs/propuestas/fase-1-guardados.md).
--
--  · Autorizar, responder, cerrar, suspender, iniciar la junta… las gana la primera persona. Eso no cambia: a la segunda ya se
--    le rechazaba, pero sin decirle quién ni cuándo. Ahora el mensaje lo dice, con el nombre y la hora del hospital.
--  · «Abrir la carga ahora» abre la semana que se veía (p_semana). Antes abría «la que sigue»: dos personas a la vez, o repetir
--    un toque cuya respuesta se perdió, abrían también la siguiente.
--  · «Ya no está lista» compara el lugar que se veía (p_visto, como en 1452): si ya la movieron, no se quita del nuevo:
--    se dice quién y cuándo.
--  · Las 20 funciones que ya no llama ninguna pantalla dejan de poder llamarse desde la app; las otras funciones las siguen
--    usando por dentro. No se borran.
--  · Lo que solo agrega, o repetido deja lo mismo, lo dice en su comentario.
--
-- Varias unidades: el nombre se busca en la unidad de la sesión; quién puede qué no cambia.

-- «Ana Pérez ya la autorizó (hoy, 10:15)». Si no se sabe quién, o fue la misma persona, p_si_no.
create function app.ya_lo_hizo(p_unidad uuid, p_por uuid, p_en timestamptz, p_que text, p_si_no text, p_quien uuid default null)
returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((
    select format('%s %s (%s, %s)', x.nombre_completo, p_que,
                  case app.fecha_local(p_en, z.z) when app.fecha_local(now(), z.z) then 'hoy'
                                                  else to_char(p_en at time zone z.z, 'DD/MM') end,
                  to_char(p_en at time zone z.z, 'HH24:MI'))
      from public.personal x, (select app.zona_horaria_unidad(p_unidad)) z (z)
     where x.id = p_por and x.unidad_id = p_unidad and p_en is not null and p_por is distinct from p_quien), p_si_no)
$$;
revoke all on function app.ya_lo_hizo(uuid, uuid, timestamptz, text, text, uuid) from public, anon, authenticated, service_role;

-- Cambia solo esas líneas de la versión vigente; si ya no son las que eran, se detiene.
create function pg_temp.cambiar(p_f regprocedure, variadic p_cambios text[]) returns text
language plpgsql as $f$
declare
  def text := pg_get_functiondef(p_f);
begin
  for i in 1 .. cardinality(p_cambios) by 2 loop
    if (length(def) - length(replace(def, p_cambios[i], ''))) <> length(p_cambios[i]) then
      raise exception '% cambió: revisa 1453 (%)', p_f, p_cambios[i];
    end if;
    def := replace(def, p_cambios[i], p_cambios[i + 1]);
  end loop;
  return def;
end $f$;

do $mig$
declare
  x record;
begin
  for x in select * from (values
    ('app.fn_mesa_autorizar(uuid,boolean,text)', array[
      $a$raise exception 'Esa solicitud ya se resolvió' using$a$,
      $d$raise exception '%', case when s.rechazo_texto is not null then  -- la cerró un egreso (1424): nadie dijo que no
        s.rechazo_texto || ': ya no hay nada que autorizar' else
        app.ya_lo_hizo(v_unidad, s.resuelta_por, s.resuelta_en,
          case s.estado when 'aprobada' then 'ya la autorizó' else 'ya dijo que no' end, 'Esa solicitud ya se resolvió', v_quien) end using$d$]),
    ('app.fn_mesa_responder_peticion(uuid,boolean)', array[
      $a$raise exception 'Esa petición ya se respondió' using$a$,
      $d$raise exception '%', case when k.estado = 'caducada' then 'Esa petición ya caducó' else
        app.ya_lo_hizo(v_unidad, k.respondida_por, k.respondida_en,
          case k.estado when 'aceptada' then 'ya la aceptó' else 'ya dijo que no' end, 'Esa petición ya se respondió', v_quien) end using$d$]),
    ('app.fn_mesa_responder_propuesta(uuid,boolean)', array[
      $a$raise exception 'Esa propuesta ya se respondió' using$a$,
      $d$raise exception '%', coalesce((
        select app.ya_lo_hizo(v_unidad, x.por, x.en,
                 case x.tipo when 'aceptado' then 'ya aceptó ese lugar' else 'ya dijo que prefería otro lugar' end,
                 'Esa propuesta ya se respondió', (c ->> 'personal_id')::uuid)
          from public.mesa_registro x
         where x.unidad_id = v_unidad and x.programacion_id = p.id and x.tipo in ('aceptado', 'desacuerdo')
         order by x.orden desc limit 1), 'Esa propuesta ya se respondió') using$d$]),
    ('app.fn_iniciar_junta(uuid,integer)', array[
      $a$c := app.colegiada_ciclo_tomar(v_unidad, p_ciclo, p_version);$a$,
      $d$c := app.colegiada_ciclo_tomar(v_unidad, p_ciclo, null);$d$,
      $a$raise exception 'La junta ya empezó o la colegiada no está en carga' using errcode = 'P0001';
  end if;$a$,
      $d$raise exception '%', case
        when c.cerrada_en is not null then
          app.ya_lo_hizo(v_unidad, c.cerrada_por, c.cerrada_en, 'ya cerró esa colegiada', 'Esa colegiada ya se cerró', m.id)
        when c.junta_movida_en = c.junta_en then
          app.ya_lo_hizo(v_unidad, c.junta_movida_por, c.junta_en, 'ya inició la junta', 'La junta ya empezó', m.id)
        else 'La junta ya empezó o la colegiada no está en carga' end using errcode = 'P0001';
  end if;
  -- Después de decir que ya empezó: la versión sube con cualquier cambio.
  perform app.colegiada_ciclo_tomar(v_unidad, p_ciclo, p_version);$d$]),
    ('app.fn_cerrar_colegiada(uuid,integer)', array[
      $a$c := app.colegiada_ciclo_tomar(v_unidad, p_ciclo, p_version);$a$,
      $d$c := app.colegiada_ciclo_tomar(v_unidad, p_ciclo, null);$d$,
      $a$raise exception 'Esa colegiada ya se cerró' using$a$,
      $d$raise exception '%', app.ya_lo_hizo(v_unidad, c.cerrada_por, c.cerrada_en, 'ya la cerró',
        'Esa colegiada ya se cerró', m.id) using$d$,
      $a$    else null;
  end case;$a$,
      $d$    else null;
  end case;
  perform app.colegiada_ciclo_tomar(v_unidad, p_ciclo, p_version);$d$]),
    ('app.cirugia_para_cerrar(uuid,uuid)', array[
      $a$        when 'realizada' then 'Esta cirugía ya se cerró'
        when 'suspendida' then 'Esta cirugía ya se registró como suspendida'
        when 'cancelada' then 'Esta cirugía ya se registró como cancelada'$a$,
      $d$        when 'realizada' then app.ya_lo_hizo(c.unidad_id, c.cerrada_por, c.cerrada_en, 'ya la cerró', 'Esta cirugía ya se cerró', app.personal_actual())
        when 'suspendida' then coalesce((
          select app.ya_lo_hizo(c.unidad_id, s.registrada_por, s.registrada_en, 'ya la registró como suspendida', null, app.personal_actual())
            from public.cirugia_suspensiones s
           where s.servicio_id = c.servicio_id and s.cirugia_id = c.id and s.tipo = 'suspendida' and s.anulada_en is null
           order by s.registrada_en desc, s.id limit 1), 'Esta cirugía ya se registró como suspendida')
        when 'cancelada' then coalesce((
          select app.ya_lo_hizo(c.unidad_id, s.registrada_por, s.registrada_en, 'ya la registró como cancelada', null, app.personal_actual())
            from public.cirugia_suspensiones s
           where s.servicio_id = c.servicio_id and s.cirugia_id = c.id and s.tipo = 'cancelada' and s.anulada_en is null
           order by s.registrada_en desc, s.id limit 1), 'Esta cirugía ya se registró como cancelada')$d$]),
    ('app.fn_reprogramar(uuid,uuid,timestamptz,integer,boolean,uuid)', array[
      $a$raise exception 'Esa cirugía no está suspendida' using$a$,
      $d$raise exception '%', coalesce((
        select app.ya_lo_hizo(p.unidad_id, p.programada_por, p.programada_en, 'ya le dio fecha', null, app.personal_actual())
          from public.programaciones_quirofano p
         where p.servicio_id = v_servicio and p.cirugia_id = c.id and p.liberada_en is null), 'Esa cirugía no está suspendida') using$d$]),
    ('app.fn_anular_cierre(uuid,text)', array[
      $a$raise exception 'Esta cirugía no está cerrada' using$a$,
      $d$raise exception '%', coalesce((
        select app.ya_lo_hizo(v_unidad, x.anulado_por, x.anulado_en, 'ya anuló ese cierre', null, v_quien)
          from public.cirugia_cierres_anulados x
         where x.servicio_id = v_servicio and x.cirugia_id = c.id
         order by x.anulado_en desc, x.id limit 1), 'Esta cirugía no está cerrada') using$d$]),
    ('app.fn_retirar_externa(uuid,text,integer)', array[
      $a$raise exception 'Esta solicitud ya se retiró' using$a$,
      $d$raise exception '%', app.ya_lo_hizo(v_unidad, se.retirada_por, se.retirada_en, 'ya la retiró',
        'Esta solicitud ya se retiró', v_yo) using$d$]),
    ('app.colegiada_pendiente_libre(public.colegiada_pendientes)', array[
      $a$raise exception 'Esa cirugía ya está en el tablero' using$a$,
      $d$raise exception '%', app.ya_lo_hizo(x.unidad_id, x.programada_por, x.programada_en, 'ya la programó',
        'Esa cirugía ya está en el tablero', (select y.personal_id from app.colegiada_sesion() y)) using$d$,
      $a$raise exception 'Esa cirugía ya se quitó de tus pendientes' using$a$,
      $d$raise exception '%', app.ya_lo_hizo(x.unidad_id, x.quitada_por, x.quitada_en, 'ya la quitó de sus pendientes',
        'Esa cirugía ya se quitó de tus pendientes', (select y.personal_id from app.colegiada_sesion() y)) using$d$])
    ) z (f, cambios) loop
    execute pg_temp.cambiar(x.f::regprocedure, variadic x.cambios);
  end loop;
end $mig$;

-- ───────────── La semana que se ve y el lugar que se ve ─────────────
do $mig$
declare
  abrir text := pg_temp.cambiar('app.fn_abrir_ciclo(uuid)',
    'p_junta uuid DEFAULT NULL::uuid)', 'p_junta uuid DEFAULT NULL::uuid, p_semana date DEFAULT NULL::date)',
    $a$  select * into x from app.colegiada_proximo(v_unidad, p_junta, now());$a$,
    $d$  if p_semana is not null then
    select * into c from public.colegiada_ciclos y
     where y.unidad_id = v_unidad and y.semana = p_semana and (p_junta is null or y.junta_id = p_junta)
     order by y.creado_en, y.id limit 1;
    if c.id is not null then
      raise exception '%', app.ya_lo_hizo(v_unidad, c.abierta_por, c.creado_en, 'ya abrió esa semana', 'Esa semana ya se abrió', m.id)
        using errcode = 'P0001', hint = 'abierta';
    end if;
  end if;
  select * into x from app.colegiada_proximo(v_unidad, p_junta, now());
  if p_semana is not null and x.semana is distinct from p_semana then
    raise exception 'La semana que sigue ya es otra: revísala antes de abrirla' using errcode = 'P0001', hint = 'otra_semana';
  end if;$d$);
  no_lista text := pg_temp.cambiar('app.fn_mesa_no_listo(uuid,text,text,uuid)',
    'p_ref_id uuid DEFAULT NULL::uuid)', 'p_ref_id uuid DEFAULT NULL::uuid, p_visto jsonb DEFAULT NULL::jsonb)',
    $a$  r jsonb;
begin$a$,
    $d$  r jsonb;
  v_visto jsonb := app.lugar_visto(p_visto);
begin$d$,
    $a$  p := app.mesa_tomar(c, p_programacion, null);$a$,
    $d$  p := app.mesa_tomar(c, p_programacion, null);
  if p_visto is not null and app.lugar_ahora(p, v_visto) -> 'lugar' is distinct from v_visto -> 'lugar' then
    raise exception '%', app.ya_lo_hizo(v_unidad, p.colocada_por, p.colocada_en, 'ya la cambió de lugar',
      'Esa cirugía ya cambió de lugar', v_quien) using errcode = 'P0001', hint = 'otro_lugar';
  end if;$d$);
begin
  drop function app.fn_abrir_ciclo(uuid);
  execute abrir;
  drop function app.fn_mesa_no_listo(uuid, text, text, uuid);
  execute no_lista;
end $mig$;
revoke all on function app.fn_abrir_ciclo(uuid, date), app.fn_mesa_no_listo(uuid, text, text, uuid, jsonb)
  from public, anon, service_role;
grant execute on function app.fn_abrir_ciclo(uuid, date), app.fn_mesa_no_listo(uuid, text, text, uuid, jsonb) to authenticated;

-- ───────────── Sin pantalla que las llame: solo por dentro ─────────────
-- fn_reprogramar, fn_solicitar_pendiente y fn_regresar_a_pendientes usan tres de ellas y siguen igual: corren con sus permisos.
do $mig$
declare
  f regprocedure;
  n integer := 0;
begin
  for f in select p.oid from pg_proc p
            where p.pronamespace = 'app'::regnamespace
              and p.proname = any (array['fn_programar', 'fn_mover_programacion', 'fn_recorrer', 'fn_intercambiar', 'fn_desprogramar',
                    'fn_deshacer_cambio', 'fn_guardar_excepcion', 'fn_anular_excepcion', 'fn_guardar_semana_tipo', 'fn_guardar_turnos',
                    'fn_marcar_asistencia', 'fn_anotar_suspendida', 'fn_anular_suspendida', 'fn_cancelar_colegiada', 'fn_cargar_colegiada',
                    'fn_mover_colegiada', 'fn_recorrer_colegiada', 'fn_intercambiar_colegiada', 'fn_solicitar_cambio', 'fn_resolver_cambio']) loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    n := n + 1;
  end loop;
  if n <> 20 then
    raise exception 'Se esperaban 20 funciones y hay %: revisa 1453', n;
  end if;
end $mig$;

-- ───────────── Por qué las demás no comparan lo visto ─────────────
do $mig$
declare
  x record;
  f regprocedure[];
begin
  for x in select n, dice from (values
    ('la gana la primera persona; a la segunda se le dice quién y cuándo', array['fn_mesa_autorizar', 'fn_mesa_responder_peticion',
      'fn_mesa_responder_propuesta', 'fn_iniciar_junta', 'fn_cerrar_colegiada', 'fn_cerrar_cirugia', 'fn_suspender', 'fn_reprogramar',
      'fn_anular_cierre', 'fn_retirar_externa', 'fn_programar_pendiente', 'fn_solicitar_pendiente']),
    ('compara el lugar que se veía (p_visto); si ya cambió, dice quién y cuándo', array['fn_mesa_no_listo']),
    ('abre la semana que se veía; si otra persona ya la abrió, dice quién y cuándo', array['fn_abrir_ciclo']),
    ('lo hace la primera persona; con una versión que ya no es la última, se rechaza', array['fn_mesa_version_oficial', 'fn_regresar_a_pendientes',
      'fn_ligar_cirugia']),
    ('el día ya liberado se queda como está; repetirla contesta su versión', array['fn_mesa_liberar_oficial']),
    ('un lugar tiene una sola petición pendiente; la segunda se rechaza', array['fn_mesa_pedir_lugar']),
    ('cada toque dice a dónde fue; si alguien ya tocó su ingreso en Piso, se rechaza', array['fn_destino_tras_cirugia']),
    ('cada toque dice si está; la hora en que entró no se cambia y todo queda en el registro', array['fn_mesa_presente']),
    ('repetirla deja lo mismo', array['fn_mesa_llegue', 'fn_mesa_avisos_vistos', 'fn_estrenar_quirofano', 'fn_mesa_servicio_otro']),
    ('solo agrega un renglón nuevo', array['fn_mesa_decidir', 'fn_mesa_agregar_apoyo', 'fn_agregar_personas_colegiada', 'fn_reservar_archivo_externa',
      'fn_anotar_pendiente', 'fn_solicitar_externa', 'fn_solicitar_urgencia', 'fn_generar_anexo', 'fn_emitir_hoja_del_dia',
      'fn_emitir_hojas_quirurgicas', 'fn_reimprimir_hoja_quirurgica', 'fn_paquete_urgencia'])
    ) z (dice, nombres), unnest(z.nombres) n loop
    f := array(select p.oid::regprocedure from pg_proc p where p.pronamespace = 'app'::regnamespace and p.proname = x.n);
    if cardinality(f) <> 1 then
      raise exception 'app.%: se esperaba una y hay %; revisa 1453', x.n, cardinality(f);
    end if;
    execute format('comment on function %s is %L', f[1], 'guardado: ' || x.dice);
  end loop;
end $mig$;
