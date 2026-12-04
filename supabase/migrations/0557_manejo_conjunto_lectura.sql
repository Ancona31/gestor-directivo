-- 0557 · Lectura del manejo conjunto y del egreso por cambio de servicio (0556).
--
--  · app.censo_filas: el renglón deja de traer «a_cargo_otro_servicio» (el pendiente ya no existe
--    como pendiente vivo) y trae «manejo_conjunto»: la marca vigente (servicio, motivo, desde, quién).
--    SECURITY INVOKER como siempre: la RLS de manejos_conjuntos decide (servicio de la sesión).
--  · app.hoy_en_el_piso: «Sin actualizar hoy» lee la marca en lugar del pendiente: el paciente en
--    manejo conjunto pide su actualización de cada guardia (como la pedía el pendiente «a cargo»),
--    con el texto «Manejo conjunto con …»; el resto en evolución, igual que antes. Un renglón por
--    paciente; pendiente_id = la estancia y tipo «otro» (ya no hay pendiente). Lo anulado no cuenta.
--  · app.ocupacion_en (0243): «a cargo de otro» cuenta también la marca vigente en ese instante (la
--    historia de antes sigue saliendo del pendiente de entonces).
--  · app.paciente_por_nss (0440): cada paciente trae cómo salió la última vez de este servicio
--    (tipo, servicio y cama de destino). Así «Vuelve a Ortopedia» (ingreso «De otro servicio» de
--    quien egresó por cambio de servicio) se reconoce como reingreso y precarga servicio y cama.
--  · app.egresos_entre: trae también la cama a donde pasó (egreso por cambio de servicio).
-- Todo con text replace verificado: si la función cambió, la migración falla y lo dice.

-- ── censo_filas ────────────────────────────────────────────────────────────────
do $$
declare
  def text := pg_get_functiondef('app.censo_filas(uuid[])'::regprocedure);
  ini integer := position($v$    'a_cargo_otro_servicio', ($v$ in def);
  fin_txt constant text := $v$and x.tipo = 'a_cargo_otro_servicio'),$v$;
  fin integer;
  nuevo constant text := $v$    'manejo_conjunto', (
      select jsonb_build_object('id', m.id, 'servicio', m.servicio_conjunto, 'motivo', m.motivo,
                                'origen', m.origen, 'desde', m.iniciado_en,
                                'por', (select q.nombre_completo from public.personal q
                                         where q.id = m.iniciado_por and q.servicio_id = m.servicio_id))
        from public.manejos_conjuntos m
       where m.estancia_id = e.id and m.servicio_id = e.servicio_id and m.concluido_en is null),$v$;
begin
  fin := position(fin_txt in substr(def, ini));
  if ini = 0 or fin = 0 then
    raise exception 'app.censo_filas cambió: revisa el bloque a_cargo_otro_servicio';
  end if;
  execute overlay(def placing nuevo from ini for fin - 1 + length(fin_txt));
end $$;

-- ── hoy_en_el_piso ─────────────────────────────────────────────────────────────
do $$
declare
  def text := pg_get_functiondef('app.hoy_en_el_piso()'::regprocedure);
  ini integer := position($v$  select 'sin_actualizar_hoy',$v$ in def);
  fin_txt constant text := $v$u.fecha_bitacora = (select hoy from g))$v$;
  fin integer;
  nuevo constant text := $v$  select 'sin_actualizar_hoy', a.id, 'otro'::public.tipo_pendiente,
         coalesce((select left('Manejo conjunto con ' || m.servicio_conjunto, 300) from public.manejos_conjuntos m
                    where m.estancia_id = a.id and m.concluido_en is null),
                  'En evolución' || coalesce(': ' || a.estado_motivo, '')),
         a.id, a.nombre, a.cama, false, false, null::timestamptz, null::timestamptz, null::timestamptz
    from act a
   where (a.estado = 'en_evolucion' and a.estado_desde < (select desde from g)
          or exists (select from public.manejos_conjuntos m where m.estancia_id = a.id and m.concluido_en is null))
     and not exists (select from public.pendiente_actualizaciones u
                      where u.anulada_en is null and u.estancia_id = a.id and u.fecha_bitacora = (select hoy from g))$v$;
begin
  fin := position(fin_txt in substr(def, ini));
  if ini = 0 or fin = 0 then
    raise exception 'app.hoy_en_el_piso cambió: revisa «Sin actualizar hoy»';
  end if;
  execute overlay(def placing nuevo from ini for fin - 1 + length(fin_txt));
end $$;

-- ── ocupacion_en ───────────────────────────────────────────────────────────────
do $$
declare
  def text := pg_get_functiondef('app.ocupacion_en(uuid, timestamptz)'::regprocedure);
  viejo constant text := $v$                      and q.creado_en < p.t and (q.cerrado_en is null or q.cerrado_en >= p.t)) as de_otro$v$;
  nuevo constant text := $v$                      and q.creado_en < p.t and (q.cerrado_en is null or q.cerrado_en >= p.t))
           or exists (select from public.manejos_conjuntos mc
                       where mc.estancia_id = x.id and mc.servicio_id = x.servicio_id
                         and mc.iniciado_en < p.t and (mc.concluido_en is null or mc.concluido_en >= p.t)
                         and mc.conclusion is distinct from 'deshecho') as de_otro$v$;
begin
  if position(viejo in def) = 0 then
    raise exception 'app.ocupacion_en cambió: revisa de_otro';
  end if;
  execute replace(def, viejo, nuevo);
end $$;

-- ── paciente_por_nss ───────────────────────────────────────────────────────────
do $$
declare
  def text := pg_get_functiondef('app.paciente_por_nss(text, text)'::regprocedure);
  cambios constant text[][] := array[
    array[$v$               'dias', case when u.egreso_en is not null$v$,
          $v$               'egreso_tipo', ul.egreso_tipo, 'egreso_destino', ul.egreso_destino,
               'egreso_cama_destino', ul.egreso_cama_destino,
               'dias', case when u.egreso_en is not null$v$],
    array[$v$        ) u on true
$v$,
          $v$        ) u on true
        left join lateral (
          select e.egreso_tipo, e.egreso_destino, e.egreso_cama_destino
            from public.estancias e
           where e.paciente_id = pa.id and e.servicio_id = v_servicio and e.invalidada_en is null
             and e.egreso_en is not null and e.egreso_tipo is distinct from 'registro_invalido'
           order by e.egreso_en desc limit 1
        ) ul on true
$v$]];
  nueva text := def;
  i integer;
begin
  for i in 1 .. array_length(cambios, 1) loop
    if position(cambios[i][1] in nueva) = 0 then
      raise exception 'app.paciente_por_nss cambió: revisa «%»', cambios[i][1];
    end if;
    nueva := replace(nueva, cambios[i][1], cambios[i][2]);
  end loop;
  execute nueva;
end $$;

-- ── egresos_entre (egresos de hoy, de la guardia, entrega) ──────────────────────
-- El egreso por cambio de servicio trae, además del servicio (egreso_destino), su cama allá.
do $$
declare
  def text := pg_get_functiondef('app.egresos_entre(uuid, timestamptz, timestamptz)'::regprocedure);
  viejo constant text := $v$           'egreso_destino', e.egreso_destino,$v$;
  nuevo constant text := $v$           'egreso_destino', e.egreso_destino,
           'egreso_cama_destino', e.egreso_cama_destino,$v$;
begin
  if position(viejo in def) = 0 then
    raise exception 'app.egresos_entre cambió: revisa egreso_destino';
  end if;
  execute replace(def, viejo, nuevo);
end $$;
