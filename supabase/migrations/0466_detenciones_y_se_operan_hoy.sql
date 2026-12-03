-- 0466 · Respuestas sobre las entregas 1 y 2 (docs/decisiones/2026-12-03-flujo-valoraciones-y-reingreso.md).
--
--  1. «Sin tiempo quirúrgico» deja de ser un motivo de «Algo lo detiene»: no es algo del paciente.
--     Las detenciones guardadas con ese motivo se dan por terminadas (sin borrar nada) y el paciente
--     queda en Listos sin leyenda. La fila queda en la historia; la tabla ya no acepta una viva.
--     fn_detener_programar ya no la ofrece, fn_quitar_detencion ya no tiene «Ya hay tiempo
--     quirúrgico» (solo «Deshacer» en 10 min) y la lectura ya no dice «puede_quitar».
--  2. «Se operan hoy» en la entrega clínica trae a TODOS los programados para la fecha del corte
--     (también los graves: la lista de quién se opera hoy va completa). Al que tiene recomendaciones
--     se le muestran ahí mismo: las de la VPO/VPA (en su fila) y las de los otros servicios que
--     dijeron «por mi parte se puede operar» (otras_recomendaciones, de 0463).
--  3. El anexo de recomendaciones del censo impreso ya viene encendido de fábrica (opción de la app,
--     no de la base): no cambia nada aquí.

-- ── 1. Sin «Sin tiempo quirúrgico» ─────────────────────────────────────────────
update public.programar_detenciones
   set terminada_en = now(), terminada_nota = 'Ya no es un motivo de «Algo lo detiene»'
 where motivo = 'tiempo_quirurgico' and terminada_en is null;

alter table public.programar_detenciones
  add constraint programar_detenciones_sin_tiempo_vivo
  check (motivo <> 'tiempo_quirurgico' or terminada_en is not null);

do $$
declare
  d text;
  antes text;
  f text;
begin
  -- fn_detener_programar
  f := 'app.fn_detener_programar(uuid, text, text, uuid)';
  d := pg_get_functiondef(f::regprocedure);
  antes := d;
  d := replace(d, $a$p_motivo not in ('material', 'tiempo_quirurgico', 'piel_infeccion', 'otro')$a$,
                  $a$p_motivo not in ('material', 'piel_infeccion', 'otro')$a$);
  d := replace(d, $a$'Qué lo detiene: material, tiempo quirúrgico, piel o infección, u otro'$a$,
                  $a$'Qué lo detiene: material, piel o infección, u otro'$a$);
  d := replace(d, $a$'sigue_en_listos', d.motivo in ('material', 'tiempo_quirurgico')$a$,
                  $a$'sigue_en_listos', d.motivo = 'material'$a$);
  if d = antes or d like '%tiempo_quirurgico%' then
    raise exception '0466: fn_detener_programar cambió; revisa el parche';
  end if;
  execute d;

  -- fn_quitar_detencion
  f := 'app.fn_quitar_detencion(uuid)';
  d := pg_get_functiondef(f::regprocedure);
  antes := d;
  d := replace(d, $a$  elsif d.motivo = 'tiempo_quirurgico' then
    v_nota := 'Ya hay tiempo quirúrgico';
  else
    raise exception 'Se quita al cerrar su pendiente' using errcode = 'P0001';$a$,
                  $a$  else
    raise exception 'Se quita al cerrar su pendiente' using errcode = 'P0001';$a$);
  if d = antes or d like '%tiempo_quirurgico%' then
    raise exception '0466: fn_quitar_detencion cambió; revisa el parche';
  end if;
  execute d;

  -- programar_json_de (sin SET: se incrusta en app.censo_filas)
  f := 'app.programar_json_de(public.estancias, jsonb)';
  d := pg_get_functiondef(f::regprocedure);
  antes := d;
  d := replace(d, $a$,
               'puede_quitar', d.motivo = 'tiempo_quirurgico')$a$, ')');
  if d = antes or d like '%tiempo_quirurgico%' then
    raise exception '0466: programar_json_de cambió; revisa el parche';
  end if;
  execute d;

  -- ── 2. «Se operan hoy»: todos los programados para la fecha del corte ──────────
  f := 'app.entrega_de_guardia()';
  d := pg_get_functiondef(f::regprocedure);
  antes := d;
  d := replace(d, $a$  -- Se operan el día que empieza (la fecha del corte) y su valoración vigente dejó recomendaciones:
  -- el texto llega ya escrito, como «qué vigilar» (0452).
  select e.* from act e$a$,
                  $a$  -- Todos los que se operan el día que empieza (la fecha del corte); las recomendaciones llegan
  -- ya escritas, como «qué vigilar» (0452, 0466).
  select e.* from act e$a$);
  d := replace(d, $a$
     and exists (select from unnest(array['vpo', 'vpa']::public.tipo_valoracion[]) t
                  where app.censo_valoracion_vigente(e.id, t) ->> 'resultado' = 'apto_con_recomendaciones')
), filas$a$, $a$
), filas$a$);
  d := replace(d, $a$'titulo', 'Se operan hoy · con recomendaciones', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id) order by e.cama nulls last, e.ingreso_en)
        from programados e where not e.grave), '[]'::jsonb)),$a$,
                  $a$'titulo', 'Se operan hoy', 'pacientes', coalesce((
      select jsonb_agg((select f.fila from filas f where f.estancia_id = e.id)
                       || jsonb_build_object('otras_recomendaciones', coalesce((
                            select jsonb_agg(jsonb_build_object('quien', u.quien, 'texto', u.motivo)
                                             order by u.orden)
                              from public.valoracion_vueltas u
                             where u.estancia_id = e.id and u.servicio_id = e.servicio_id
                               and u.respuesta = 'sin_pendientes' and u.anulada_en is null), '[]'::jsonb))
                       order by e.cama nulls last, e.ingreso_en)
        from programados e), '[]'::jsonb)),$a$);
  if d = antes or d like '%Se operan hoy · con recomendaciones%' or d like '%apto_con_recomendaciones%' then
    raise exception '0466: entrega_de_guardia cambió; revisa el parche';
  end if;
  execute d;
end $$;
