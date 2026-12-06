\echo '=== Consultas de detección (como postgres, sin RLS)'
reset role;
\echo '-- (A) estado guardado distinto del derivado (desfasado)'
select e.id, e.estado, app.estado_derivado(e) from public.estancias e
 where e.egreso_en is null and e.invalidada_en is null and e.estado is distinct from app.estado_derivado(e);
\echo '-- (B) «Completar protocolo» con la página diciendo «no falta nada»'
select e.id, e.estado, (select jsonb_agg(m->>'clave') from jsonb_array_elements(app.semaforo_prequirurgico(e)->'motivos') m) motivos
  from public.estancias e
 where e.egreso_en is null and e.invalidada_en is null and e.estado = 'recien_ingresado'
   and not e.estado_manual and e.requiere_protocolo is distinct from false
   and not exists (select from jsonb_array_elements(app.semaforo_prequirurgico(e)->'motivos') m
                    where m->>'clave' in ('falta_hb','falta_tp','falta_plaquetas','falta_glucosa','falta_tsh','labs_vencidos',
                                          'falta_ecg','falta_rx_lesion','falta_rx_torax','falta_vpo')
                       or (m->>'clave' = 'falta_vpa' and exists (select from public.pendientes p where p.estancia_id=e.id
                                                                  and p.estado='abierto' and p.tipo='vpa')));
\echo '-- (C) pendientes abiertos que nadie puede anular desde la ficha (escritos a mano de un tipo «nace solo»)'
select p.estancia_id, p.tipo, p.origen, p.descripcion from public.pendientes p
 where p.estado='abierto' and p.origen='manual' and app.pendiente_nace_solo(p);
\echo '-- (D) Hb posquirúrgica abierta sin cirugía realizada de la estancia'
select p.estancia_id, e.via_ingreso, p.origen, p.datos ? 'escrito' escrito from public.pendientes p join public.estancias e on e.id=p.estancia_id
 where p.estado='abierto' and p.tipo='hb_posquirurgica' and e.egreso_en is null
   and not exists (select from public.cirugias c where c.estancia_id=e.id and c.estado='realizada');
\echo '-- (E) «Listo para programar» ⇔ el juez (0606): estado y juicio que no coinciden'
select e.id, e.estado, app.protocolo_juicio(e, app.semaforo_prequirurgico(e)) juicio from public.estancias e
 where e.egreso_en is null and e.invalidada_en is null and not e.estado_manual
   and e.estado in ('recien_ingresado', 'listo_para_programar') and e.requiere_protocolo
   and (e.estado = 'listo_para_programar')
       is distinct from (app.protocolo_juicio(e, app.semaforo_prequirurgico(e)) ->> 'listo')::boolean;
\echo '-- (F) programados con algo serio (la app sugiere reprogramar; el estado no cambia)'
select e.id, (select jsonb_agg(m->>'clave') from jsonb_array_elements(app.semaforo_prequirurgico(e)->'motivos') m
               where m->>'clave' in ('grave','vpo_no_apto','vpa_no_apto','glucosa_alta','tsh_critica')) serios
  from public.estancias e
 where e.egreso_en is null and e.invalidada_en is null and e.estado = 'programado'
   and exists (select from jsonb_array_elements(app.semaforo_prequirurgico(e)->'motivos') m
                where m->>'clave' in ('grave','vpo_no_apto','vpa_no_apto','glucosa_alta','tsh_critica'));
rollback;
