-- Lee lo que leen las pantallas (censo, Hoy en el piso, tablero del jefe, entrega de guardia) como
-- el jefe con su sesión, rol authenticated y RLS, y mide cada lectura. Transacción que se deshace:
-- no deja nada. Lo usan scripts/probar-demo.sh y `npm run bd:demo` para reportar tiempos.
begin;
select s.id as servicio, j.auth_user_id as usuario, md5(random()::text)::uuid as sesion
  from public.servicios s join public.personal j on j.servicio_id = s.id and j.tipo = 'jefe' and j.activo
 limit 1 \gset
insert into privado.segundo_factor_sesiones (sesion_auth, user_id) values (:'sesion', :'usuario');
select set_config('request.jwt.claim.sub', :'usuario', true) as x,
       set_config('request.jwt.claims', jsonb_build_object('sub', :'usuario'::uuid, 'session_id', :'sesion'::uuid)::text, true) as y \gset
set local role authenticated;

create temp table lecturas (orden int, lectura text, ms numeric, tam int, detalle text) on commit drop;
grant all on lecturas to authenticated;

do $$
declare
  t0 timestamptz;
  r jsonb;
  o int := 0;
  q text;
  nombres text[] := array['censo_del_dia', 'hoy_en_el_piso', 'programacion_servicio', 'pendientes_antiguos',
                          'entrega_de_guardia', 'guardia_en', 'asignaciones_de_pendientes', 'prioritarios',
                          'prioritarios_del_jefe', 'prioritarios_version', 'solicitudes_de_pendientes'];
begin
  foreach q in array nombres loop
    o := o + 1;
    -- Dos veces: la primera calienta el caché de planes; se reporta la segunda.
    for i in 1..2 loop
      t0 := clock_timestamp();
      execute format('select to_jsonb(app.%I(%s))', q, case when q = 'guardia_en' then 'now()' else '' end) into r;
    end loop;
    insert into lecturas values (o, q, round(extract(epoch from clock_timestamp() - t0) * 1000, 1),
                                 length(r::text),
                                 case q
                                   when 'censo_del_dia' then (select count(*) from jsonb_array_elements(
                                     case when jsonb_typeof(r) = 'array' then r else coalesce(r -> 'pacientes', '[]') end))::text || ' renglones'
                                   when 'hoy_en_el_piso' then (r -> 'pendientes_resumen')::text
                                   when 'programacion_servicio' then jsonb_array_length(r -> 'programar')::text || ' por programar'
                                   when 'pendientes_antiguos' then jsonb_array_length(
                                     case when jsonb_typeof(r) = 'array' then r else coalesce(r -> 'pendientes', '[]') end)::text || ' pendientes'
                                   when 'entrega_de_guardia' then (select string_agg(x ->> 'clave' || ' ' || coalesce(jsonb_array_length(x -> 'pacientes'), 0), ', ')
                                                                     from jsonb_array_elements(r -> 'secciones') x)
                                   when 'prioritarios' then jsonb_array_length(r -> 'activos')::text || ' activos'
                                   when 'solicitudes_de_pendientes' then jsonb_array_length(r)::text || ' en recabar'
                                   when 'prioritarios_del_jefe' then jsonb_array_length(r -> 'activos')::text || ' activos, '
                                     || jsonb_array_length(r -> 'del_dia')::text || ' del día'
                                   else null end);
  end loop;
end $$;
reset role;
select format('%-22s %8s ms  %7s car.  %s', lectura, ms, tam, coalesce(detalle, '')) from lecturas order by orden;
rollback;
