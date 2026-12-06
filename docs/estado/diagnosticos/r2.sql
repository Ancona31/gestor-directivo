\pset pager off
-- Síntoma 2 y 3. Residente c1 (sesión d1) captura.
create or replace function pg_temp.nuevo(nss text, grave boolean default false) returns uuid language sql as $$
  select (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(),
  p_nombre_completo => 'Paciente ' || nss, p_via_ingreso => 'urgencias', p_nss => nss,
  p_agregado => '1M1980OR', p_diagnostico_texto => 'Fractura de prueba',
  p_ingreso_en => now() - interval '1 day', p_comorbilidades => '{}', p_sin_alergias_conocidas => true,
  p_anticoagulante => false, p_requiere_protocolo => true, p_grave => grave,
  p_grave_motivo => case when grave then 'Choque' end) ->> 'estancia_id')::uuid $$;
-- Lo que la página /protocolo calcula (faltaDelProtocolo, flujo-ingreso.ts:1606) traducido a SQL.
create or replace function pg_temp.falta_ts(est uuid) returns text[] language sql as $$
  with e as (select * from public.estancias where id = est),
       l as (select app.censo_labs_vigentes(est) j),
       v as (select app.vigencia_labs_de(e, app.config_censo(e.servicio_id), l.j, app.vigencia_aplica(e)) g from e, l)
  select array(
    select k from unnest(array['hb','tp','plaquetas']) k, l, v
     where l.j -> k = 'null'::jsonb or ((v.g->>'aplica')::boolean and v.g->'vencidos' ? k)
    union all
    select p.tipo::text from public.pendientes p where p.estancia_id = est and p.estado='abierto'
       and p.tipo in ('ecg','rx_lesion','rx_torax','vpo','vpa')) $$;
create or replace function pg_temp.completar(est uuid, hb numeric, vpa boolean default true) returns void language plpgsql as $$
begin
  perform app.fn_capturar_laboratorios(est, hb, 12, 250000, null, null, now() - interval '1 hour', 'prequirurgico', null, gen_random_uuid());
  perform app.fn_resolver_pendiente(p.id, 'Ya está') from public.pendientes p where estancia_id=est and estado='abierto' and tipo in ('ecg','rx_torax','rx_lesion');
  perform app.fn_capturar_valoracion(est, 'vpo', 'apto', current_date, null, null, gen_random_uuid(), null);
  if vpa then
    perform app.fn_capturar_valoracion(est, 'vpa', 'apto', current_date, null, null, gen_random_uuid(), null);
  end if;
end $$;
create or replace function pg_temp.ver(nombre text, est uuid) returns table(caso text, estado text, visible_sql text, falta_ts text[], semaforo jsonb, programar jsonb) language sql as $$
  select nombre, e.estado::text, app.estado_derivado(e)::text, pg_temp.falta_ts(est), app.semaforo_prequirurgico(e) -> 'motivos',
         (select p.datos from public.pendientes p where p.estancia_id=est and p.tipo='programar_cirugia' and p.estado='abierto')
    from public.estancias e where e.id = est $$;

\echo '=== S2: Hb posquirúrgica escrita a mano por el residente; él mismo intenta anularla al minuto'
select pg_temp.guardar('hb', (app.fn_crear_pendiente(pg_temp.nuevo('1000000001'), 'hb_posquirurgica', 'Hb de control',
  '{"escrito": true}'::jsonb)).id);
select tipo, origen, app.pendiente_nace_solo(p) nace_solo,
       app.puede_anular_pendiente_de(p, false, '00000000-0000-0000-0000-0000000604c1') puede_anular_autor
  from public.pendientes p where id = pg_temp.k('hb');
select pg_temp.error_de(format('select app.fn_anular_pendiente(%L, ''repetido'')', pg_temp.k('hb'))) as anular_autor;
\echo '--- igual con «Estudio de imagen» (rx_control, desde u2/0565)'
select pg_temp.guardar('rx', (app.fn_crear_pendiente(pg_temp.nuevo('1000000002'), 'rx_control', 'Rx de pelvis',
  '{"escrito": true}'::jsonb)).id);
select pg_temp.error_de(format('select app.fn_anular_pendiente(%L, ''repetido'')', pg_temp.k('rx'))) as anular_autor_rx;
\echo '--- Pendiente simple (otro): sí se anula'
select pg_temp.guardar('otro', (app.fn_crear_pendiente(pg_temp.nuevo('1000000003'), 'otro', 'Algo')).id);
select (app.fn_anular_pendiente(pg_temp.k('otro'), 'repetido') -> 'pendiente' ->> 'estado') anular_otro;

\echo '=== S3: casos donde la base deja «Completar protocolo» y la página dice «no falta nada»'
select pg_temp.guardar('a', pg_temp.nuevo('1000000011', true));
select app.fn_marcar_grave(pg_temp.k('a'), false, null) is not null;
select app.fn_cambiar_cama(pg_temp.k('a'), '3', false, (select version from public.estancias where id = pg_temp.k('a'))) is not null;
select pg_temp.completar(pg_temp.k('a'), 13);
select pg_temp.guardar('b', pg_temp.nuevo('1000000012'));
select pg_temp.completar(pg_temp.k('b'), 9.1);
select pg_temp.guardar('c', pg_temp.nuevo('1000000013'));
-- VPA cerrada «no aplica» (o anulada por el jefe, o cerrada sin valoración) y sin valoración capturada
select app.fn_decidir_pendiente(p.id, 'no_aplica', 'Ya la traía') is not null from public.pendientes p where estancia_id = pg_temp.k('c') and tipo='vpa' and estado='abierto';
select pg_temp.completar(pg_temp.k('c'), 13, false);
select pg_temp.guardar('d', pg_temp.nuevo('1000000014'));
select app.fn_crear_pendiente(pg_temp.k('d'), 'hb_posquirurgica', 'Hb de control', '{"escrito": true}'::jsonb) is not null;
select pg_temp.completar(pg_temp.k('d'), 13);
select * from pg_temp.ver('a grave→no, cama, completo', pg_temp.k('a'))
union all select * from pg_temp.ver('b Hb 9.1', pg_temp.k('b'))
union all select * from pg_temp.ver('c VPA no_aplica sin valoración', pg_temp.k('c'))
union all select * from pg_temp.ver('d Hb posqx abierta + completo', pg_temp.k('d'));
select p.tipo, p.estado, p.cierre_nota from public.pendientes p where estancia_id = pg_temp.k('d') and tipo in ('hb_posquirurgica');
rollback;
