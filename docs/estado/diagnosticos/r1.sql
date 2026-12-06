\pset pager off
-- Escenario: paciente urgencias, requiere protocolo, grave; se quita grave, se cambia de cama,
-- se completa lo que falta.
create temp table est as select (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(),
  p_nombre_completo => 'Paciente Ficticio', p_via_ingreso => 'urgencias', p_nss => '1234567890',
  p_agregado => '1M1980OR', p_diagnostico_texto => 'Fractura de prueba', p_cama => '1',
  p_ingreso_en => now() - interval '1 day', p_comorbilidades => '{}', p_sin_alergias_conocidas => true,
  p_anticoagulante => false, p_requiere_protocolo => true, p_grave => true, p_grave_motivo => 'Choque') ->> 'estancia_id')::uuid id;
\echo '== tras ingreso'
select estado, grave, requiere_protocolo, app.semaforo_prequirurgico(e)->>'color' color from public.estancias e where id=(select id from est);
select tipo, estado, origen from public.pendientes where estancia_id=(select id from est) order by creado_en, tipo;
select app.fn_marcar_grave((select id from est), false, null) is not null as quitar_grave;
select app.fn_cambiar_cama((select id from est), '2', false, (select version from public.estancias where id=(select id from est))) as cama;
select app.fn_capturar_laboratorios((select id from est), 13, 12, 250000, null, null, now() - interval '1 hour', 'prequirurgico', null, gen_random_uuid()) is not null labs;
select app.fn_resolver_pendiente(p.id, 'Ya está') is not null, p.tipo from public.pendientes p where estancia_id=(select id from est) and estado='abierto' and tipo in ('ecg','rx_torax','rx_lesion');
select app.fn_capturar_valoracion((select id from est), t::public.tipo_valoracion, 'apto', current_date, null, null, gen_random_uuid(), null) is not null, t from unnest(array['vpo','vpa']) t;
\echo '== final'
select estado, estado_manual, grave, cama, requiere_protocolo, app.estado_derivado(e) derivado, app.semaforo_prequirurgico(e) sem from public.estancias e where id=(select id from est);
select tipo, estado, origen, descripcion, datos from public.pendientes where estancia_id=(select id from est) order by creado_en, tipo;
rollback;
