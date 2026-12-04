-- 0559 · Los pacientes «a cargo de otro servicio» pasan a manejo conjunto (0556).
--
-- Ángel aceptó (4 dic) que el pendiente «a cargo de Medicina Interna» —que dejaba al paciente
-- colgado en el censo— se vuelva la pregunta «¿Manejo conjunto o pasa a su cargo?». Para lo que ya
-- existe se elige lo que conserva el censo: quien hoy tiene ese pendiente abierto queda en MANEJO
-- CONJUNTO con ese servicio y ese motivo, desde el mismo momento (iniciado_en = cuando se abrió el
-- pendiente, iniciado_por = quien lo abrió). Si en realidad ya pasó a su cargo, se egresa desde la
-- marca («Ortopedia termina: pasa a cargo de …»).
--
-- El pendiente deja de existir como pendiente vivo: se cierra (resuelto, con la nota de por qué y
-- sin persona: lo cerró la migración). Nada se borra. Los de estancias ya egresadas solo se cierran.
-- Su estado y su motivo no cambian, salvo el texto «A cargo de X: motivo», que pasa a «Manejo
-- conjunto con X: motivo».

insert into public.manejos_conjuntos
  (unidad_id, servicio_id, estancia_id, servicio_conjunto, motivo, origen, pendiente_origen_id,
   iniciado_en, iniciado_por)
select p.unidad_id, p.servicio_id, p.estancia_id,
       left(coalesce(nullif(trim(p.datos ->> 'servicio'), ''),
                     case when e.via_ingreso = 'otro_servicio' then nullif(trim(e.via_ingreso_detalle), '') end,
                     'Otro servicio'), 100),
       left(nullif(trim(p.descripcion), ''), 300), 'migrado', p.id, p.creado_en, p.creado_por
  from public.pendientes p
  join public.estancias e on e.id = p.estancia_id and e.servicio_id = p.servicio_id
 where p.tipo = 'a_cargo_otro_servicio' and p.estado = 'abierto'
   and e.egreso_en is null and e.invalidada_en is null
on conflict do nothing;

update public.estancias e
   set estado_motivo = app.texto_manejo_conjunto(m.servicio_conjunto, m.motivo)
  from public.manejos_conjuntos m
  join public.pendientes p on p.id = m.pendiente_origen_id
 where m.origen = 'migrado' and m.estancia_id = e.id and m.servicio_id = e.servicio_id
   and m.concluido_en is null and e.estado = 'en_evolucion'
   and e.estado_motivo is not distinct from
       left(coalesce('A cargo de ' || nullif(trim(p.datos ->> 'servicio'), ''), 'A cargo de otro servicio')
            || ': ' || trim(p.descripcion), 300);

update public.pendientes
   set estado = 'resuelto', cerrado_en = now(), cerrado_por = null, cierre_decision = 'hecho',
       cierre_nota = 'Pasó a manejo conjunto: ya no es un pendiente vivo (0559)'
 where tipo = 'a_cargo_otro_servicio' and estado = 'abierto';
