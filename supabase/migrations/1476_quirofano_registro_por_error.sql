-- 1476 · «Retirar por error» y «Anular ingreso» también quitan la cirugía (pedido 2026-12-27-124; docs/especificacion/quirofano.md).
-- Ángel, 27-dic: la que ya venía de consulta externa conserva su fecha, su sala y su material, y solo se separa del ingreso.
--
-- Se usan las mismas piezas del egreso (1424 y 1475), que Piso llama dentro de su guardado, con el ingreso ya invalidado:
--  · app.egreso_quitar_cirugias(estancia, 'registro_error'): la pedida dentro de ese ingreso y la urgencia quedan canceladas con
--    «Registro por error», se libera su sala y se cancela su material. No cuentan como suspendidas y no se detiene porque su hora ya
--    pasó: nunca hubo a quién operar. La de consulta externa solo se separa. Al anular el ingreso también se separa la ya realizada
--    que no se pidió desde Piso, como antes.
--  · app.egreso_regresar_cirugias(estancia): al regresar al censo, vuelve a su lugar si sigue libre y, si no, queda por programar. La
--    que se separó se liga otra vez si sigue suelta y vigente; si mientras tanto le cambiaron la fecha, conserva la nueva.
--  · app.egreso_cirugias(estancia) dice además el origen de cada una, para que la alerta distinga la que se conserva.
-- Todo egreso de verdad sigue igual: también quita la de consulta externa.
--
-- Varias unidades: servicio y unidad salen de la sesión y se filtran en cada búsqueda, como en 1424.

-- El motivo. No se elige en ninguna lista: lo pone la función de Piso.
create or replace function app.causas_de_egreso() returns table (clave text, texto text)
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  values ('egreso_no_quiere', 'Egresó: ya no se quiere operar'), ('egreso_alta_voluntaria', 'Egresó: alta voluntaria'),
         ('egreso_no_necesita', 'Egresó: ya no necesita cirugía'), ('egreso_traslado', 'Egresó: traslado a otra unidad'),
         ('egreso_cambio_servicio', 'Egresó: pasa a otro servicio'), ('egreso_otra', 'Egresó: otra causa'),
         ('egreso_registro_error', 'Registro por error')
$$;

alter table public.cirugia_suspensiones
  add column estado_antes public.estado_cirugia,  -- la urgencia que ya había entrado no tiene lugar, y regresa como estaba
  drop constraint cirugia_suspensiones_check,
  add constraint cirugia_suspensiones_check check (
    case when causa = 'defuncion' or egreso_estancia_id is null then causa = any (app.causas_de(tipo))
         when causa = 'egreso_registro_error' then tipo = 'cancelada'
         else (tipo = 'suspendida' or tipo = 'cancelada' and programacion_id is null)
              and causa in ('egreso_no_quiere', 'egreso_alta_voluntaria', 'egreso_no_necesita',
                            'egreso_traslado', 'egreso_cambio_servicio', 'egreso_otra') end);

-- De qué ingreso retirado se separó, para ligarla otra vez si ese ingreso regresa.
alter table public.cirugias
  add column separada_estancia_id uuid,
  add column separada_en timestamptz,
  add constraint cirugias_separada_estancia_id_servicio_id_fkey
    foreign key (separada_estancia_id, servicio_id) references public.estancias (id, servicio_id),
  add constraint cirugias_separada_junta check ((separada_estancia_id is null) = (separada_en is null));
create index cirugias_separada on public.cirugias (separada_estancia_id) where separada_estancia_id is not null;
comment on column public.cirugias.separada_estancia_id is
  'El ingreso que se retiró por error y del que se separó; si ese ingreso regresa al censo, se liga otra vez (1476)';

do $$
declare
  x record;
  def text;
begin
  for x in select * from (values
    -- ── Leer ──
    ('app.egreso_cirugias(uuid)', $a$'urgencia', c.origen = 'urgencia',$a$, $d$'urgencia', c.origen = 'urgencia', 'origen', c.origen,$d$),

    -- ── Quitar ──
    ('app.egreso_quitar_cirugias(uuid, text, text)', $a$  v_salieron boolean := false;$a$,
     $d$  v_salieron boolean := false;
  v_error boolean := coalesce(p_motivo = 'registro_error', false);  -- 1476
  v_separadas jsonb := '[]';
  v_estado public.estado_cirugia;$d$),
    ('app.egreso_quitar_cirugias(uuid, text, text)', $a$  if e.egreso_en is null or e.invalidada_en is not null then$a$,
     $d$  -- 1476 · «Registro por error» es solo del ingreso retirado, y a él no le toca otro motivo.
  if e.egreso_en is null or v_error <> (e.invalidada_en is not null) then$d$),
    ('app.egreso_quitar_cirugias(uuid, text, text)', $a$  v_abiertas := array(select x.id$a$,
     $d$  if v_error then
    -- 1476 · La que no nació en este ingreso conserva todo y solo se separa. El material que se pidió en Piso y todavía esperaba
    -- cirugía cuelga del ingreso: antes de separarla, se le pone el que le toca.
    for c in select * from public.cirugias x
              where x.estancia_id = e.id and x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.origen = 'externa'
                and x.estado in ('en_cola', 'programada', 'suspendida')
              order by (x.estado = 'programada') desc, x.creado_en desc, x.id loop
      m := (app.material_destino(v_servicio, v_unidad, c.id, null)).m;
      update public.solicitudes_material x set cirugia_id = c.id
       where x.id = m.id and x.servicio_id = v_servicio and x.unidad_id = v_unidad and x.cirugia_id is null and x.anulada_en is null;
    end loop;
    update public.cirugias x set estancia_id = null, separada_estancia_id = e.id, separada_en = now()
     where x.estancia_id = e.id and x.servicio_id = v_servicio and x.unidad_id = v_unidad
       and (x.origen = 'externa' and x.estado in ('en_cola', 'programada', 'suspendida')
            or e.invalidada_tipo = 'anulado' and x.origen <> 'piso' and x.estado = 'realizada');
    if found then
      perform app.quirofano_enviar(v_unidad, null, null, null);
    end if;
    select coalesce(jsonb_agg(app.egreso_cirugia_json(x, app.programacion_viva_de(x)) order by x.id), '[]') into v_separadas
      from public.cirugias x where x.separada_estancia_id = e.id and x.servicio_id = v_servicio and x.unidad_id = v_unidad;
  end if;
  v_abiertas := array(select x.id$d$),
    ('app.egreso_quitar_cirugias(uuid, text, text)', $a$'repetido', v_quitadas <> '[]', 'ya_suspendidas', v_ya);$a$,
     $d$'repetido', v_quitadas <> '[]', 'ya_suspendidas', v_ya, 'separadas', v_separadas);$d$),
    ('app.egreso_quitar_cirugias(uuid, text, text)', $a$'repetido', false, 'ya_suspendidas', v_ya);$a$,
     $d$'repetido', false, 'ya_suspendidas', v_ya, 'separadas', v_separadas);$d$),
    ('app.egreso_quitar_cirugias(uuid, text, text)', $a$  if v_por_cerrar is not null then$a$,
     $d$  if v_por_cerrar is not null and not v_error then$d$),
    ('app.egreso_quitar_cirugias(uuid, text, text)', $a$p_motivo = 'defuncion' or p.id is null then$a$,
     $d$p_motivo = 'defuncion' or v_error or p.id is null then$d$),
    ('app.egreso_quitar_cirugias(uuid, text, text)', $a$    v_antes := app.programacion_foto(p);$a$,
     $d$    v_antes := app.programacion_foto(p);
    v_estado := c.estado;$d$),
    ('app.egreso_quitar_cirugias(uuid, text, text)', $a$rechazo_texto = 'La cirugía se suspendió'$a$,
     $d$rechazo_texto = case when v_error then 'La cirugía se registró por error' else 'La cirugía se suspendió' end$d$),
    ('app.egreso_quitar_cirugias(uuid, text, text)', $a$registrada_por, via, egreso_estancia_id)$a$,
     $d$registrada_por, via, egreso_estancia_id, estado_antes)$d$),
    ('app.egreso_quitar_cirugias(uuid, text, text)', $a$v_quien, 'mano', e.id)$a$, $d$v_quien, 'mano', e.id, v_estado)$d$),
    ('app.egreso_quitar_cirugias(uuid, text, text)', $a$    v_primera := coalesce(v_primera, v_susp);$a$,
     $d$    if v_error and c.origen = 'urgencia' then
      -- 1476 · No hubo urgencia: sale de la guardia y de la entrega (0972). Ya que Material apartó su pedido, que mira su día.
      update public.cirugia_urgencias set anulada_en = now(), anulada_motivo = 'ingreso_anulado'
       where cirugia_id = c.id and servicio_id = v_servicio and unidad_id = v_unidad and anulada_en is null;
    end if;
    v_primera := coalesce(v_primera, v_susp);$d$),

    -- ── Regresar ──
    -- Si su hora ya había pasado cuando se quitó, tener la hora pasada no es un cambio: vuelve si nadie más ocupó ese rato.
    ('app.egreso_volver_al_lugar(public.programaciones_quirofano, uuid)', $a$  elsif p.inicio <= now() then$a$,
     $d$  elsif p.inicio <= now() and p.inicio > p.liberada_en then$d$),
    ('app.egreso_volver_al_lugar(public.programaciones_quirofano, uuid)', $a$  if not v_libre and (p.hora_fija or p.espacio is null) then$a$,
     $d$  if p.inicio <= now() and v_libre then  -- 1476
    perform set_config('app.programacion_regresa', p.id::text, true);
    update public.programaciones_quirofano set liberada_en = null, liberada_motivo = null
     where id = p.id and unidad_id = p.unidad_id and servicio_id = p.servicio_id;
    perform set_config('app.programacion_regresa', '', true);
    return null;
  elsif not v_libre and (p.hora_fija or p.espacio is null or p.inicio <= now()) then$d$),
    ('app.egreso_regresar_cirugias(uuid)', $a$  v_leido boolean;$a$,
     $d$  v_leido boolean;
  v_error boolean := false;  -- 1476
  v_liga boolean;
  v_ligadas jsonb := '[]';$d$),
    ('app.egreso_regresar_cirugias(uuid)', $a$    v_primera := coalesce(v_primera, s.id);$a$,
     $d$    v_primera := coalesce(v_primera, s.id);
    v_error := v_error or s.causa = 'egreso_registro_error';$d$),
    ('app.egreso_regresar_cirugias(uuid)', $a$      v_motivo := app.egreso_volver_al_lugar(p, v_quien);$a$,
     $d$      -- 1476 · La urgencia que ya había entrado no tenía lugar: regresa como estaba.
      v_motivo := case when p.id is not null or s.estado_antes is distinct from 'programada' then app.egreso_volver_al_lugar(p, v_quien) end;$d$),
    ('app.egreso_regresar_cirugias(uuid)', $a$anulada_motivo = 'Se deshizo el egreso'$a$,
     $d$anulada_motivo = case when s.causa = 'egreso_registro_error' then 'Regresó al censo' else 'Se deshizo el egreso' end$d$),
    ('app.egreso_regresar_cirugias(uuid)', $a$      if v_motivo is null then
        select * into p$a$, $d$      if c.origen = 'urgencia' then
        perform set_config('app.urgencia_regresa', c.id::text, true);
        update public.cirugia_urgencias set anulada_en = null, anulada_motivo = null
         where cirugia_id = c.id and servicio_id = v_servicio and unidad_id = v_unidad and anulada_en is not null;
        perform set_config('app.urgencia_regresa', '', true);
      end if;
      if v_motivo is null and p.id is not null then
        select * into p$d$),
    ('app.egreso_regresar_cirugias(uuid)', $a$      else
        perform app.soltar_programado(e.id);$a$, $d$      elsif v_motivo is not null then
        perform app.soltar_programado(e.id);$d$),
    ('app.egreso_regresar_cirugias(uuid)', $a$      else 'Regresó a su lugar' end ||$a$,
     $d$      else case when p.id is null then 'Regresó como estaba' else 'Regresó a su lugar' end end ||$d$),
    ('app.egreso_regresar_cirugias(uuid)', $a$  v_ya := app.egreso_ya_suspendidas($a$,
     $d$  -- 1476 · Las que se separaron: se ligan otra vez si siguen sueltas y vigentes. Una marca sirve una sola vez.
  for c in select * from public.cirugias x where x.separada_estancia_id = e.id and x.servicio_id = v_servicio and x.unidad_id = v_unidad
            order by x.id for update loop
    v_liga := c.estancia_id is null
      and (c.estado in ('en_cola', 'programada', 'suspendida') or c.estado = 'realizada' and c.cerrada_en <= c.separada_en);
    update public.cirugias x
       set separada_estancia_id = null, separada_en = null, estancia_id = case when v_liga then e.id else x.estancia_id end
     where x.id = c.id and x.servicio_id = v_servicio;
    v_ligadas := v_ligadas || (app.egreso_cirugia_json(c, app.programacion_viva_de(c)) || jsonb_build_object(
      'resultado', case when v_liga then 'ligada' else 'sin_cambio' end,
      'texto', case when v_liga then 'Se ligó otra vez a su ingreso' else 'Otra persona ya la cambió: se quedó como está' end));
  end loop;
  if v_ligadas <> '[]' then
    perform app.quirofano_enviar(v_unidad, null, null, null);
  end if;
  v_ya := app.egreso_ya_suspendidas($d$),
    ('app.egreso_regresar_cirugias(uuid)', $a$  if v_primera is null then
    return jsonb_build_object('cirugias', v_lista, 'ya_suspendidas', v_ya);$a$, $d$  if v_primera is null then
    return jsonb_build_object('cirugias', v_lista, 'ya_suspendidas', v_ya, 'ligadas', v_ligadas);$d$),
    ('app.egreso_regresar_cirugias(uuid)', $a$  return jsonb_build_object('cirugias', v_lista, 'ya_suspendidas', v_ya);
end$a$, $d$  return jsonb_build_object('cirugias', v_lista, 'ya_suspendidas', v_ya, 'ligadas', v_ligadas);
end$d$),
    ('app.egreso_regresar_cirugias(uuid)', $a$left('Egreso deshecho: ' ||$a$,
     $d$left(case when v_error then 'Regresó al censo: ' else 'Egreso deshecho: ' end ||$d$),

    -- La anulación de la urgencia solo se deshace al regresar su ingreso.
    ('app.cirugia_urgencia_fija()', $a$  if old.anulada_en is not null
$a$, $d$  if old.anulada_en is not null
     and not (new.anulada_en is null and coalesce(current_setting('app.urgencia_regresa', true), '') = old.cirugia_id::text)  -- 1476
$d$),
    -- Ligada a otro ingreso, su preparación (ayuno, indicaciones, antibiótico) empieza de cero y es de ese ingreso.
    ('app.censo_fila_fija()', $a$'antibiotico_en', 'antibiotico_por', 'fecha_cirugia', 'version',$a$,
     $d$'antibiotico_en', 'antibiotico_por', 'fecha_cirugia', 'estancia_id', 'version',$d$),
    ('app.preparar_cirugia_interna(uuid, date)', $a$       set fecha_cirugia = p_fecha,$a$,
     $d$       set fecha_cirugia = p_fecha, estancia_id = e.id,$d$),
    ('app.preparar_cirugia_interna(uuid, date)', $a$     where cirugia_id = c.id and fecha_cirugia <> p_fecha;$a$,
     $d$     where cirugia_id = c.id and servicio_id = c.servicio_id and (fecha_cirugia <> p_fecha or estancia_id <> e.id);  -- 1476$d$),
    -- Lo que se contesta a quien intenta programar la que se quitó.
    ('app.egreso_no_se_reprograma()', $a$    raise exception 'El paciente ya egresó:$a$,
     $d$    if exists (select from public.estancias e where e.id = new.estancia_id and e.servicio_id = new.servicio_id and e.invalidada_en is not null) then
      raise exception 'El paciente se retiró del censo por error: esta cirugía no se programa. Si no fue un error, primero regrésalo al censo'
        using errcode = 'P0001', hint = 'paciente_egresado';
    end if;
    raise exception 'El paciente ya egresó:$d$)
  ) v (f, antes, despues)
  loop
    def := pg_get_functiondef(x.f::regprocedure);
    if (length(def) - length(replace(def, x.antes, ''))) / length(x.antes) <> 1 then
      raise exception '1476: % cambió: %', x.f, x.antes;
    end if;
    execute replace(def, x.antes, x.despues);
  end loop;
end $$;
