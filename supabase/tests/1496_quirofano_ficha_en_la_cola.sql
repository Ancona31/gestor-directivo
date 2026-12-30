-- 1496 · Los detalles de una cirugía desde la cola: agregado, diagnóstico, protocolo punto por punto y sangre pedida, para lo de
-- consulta externa, lo de Piso y lo suspendido. Lo que falta aquí es lo mismo que dice app.mesa_protocolo. Con dos hospitales
-- (lib/quirofano_dos_personas.sql): Ana en A y Carla, la vecina, en B. Todo ficticio.
begin;
\ir lib/sin_pantalla.sql
\ir lib/quirofano_dos_personas.sql

select pg_temp.guardar('x' || n, pg_temp.externa('a', n, '79.35', 'RAFI ficticia')) from generate_series(1, 3) n;
select pg_temp.guardar('v', pg_temp.externa('b', 4, '79.35', 'RAFI ficticia'));
set local session_replication_role = replica;
update public.solicitudes_externa set labs_fecha = current_date - 400 where cirugia_id = pg_temp.t('x2');
update public.cirugias set sangre_paquetes = 2, sangre_tipo = 'O+' where id = pg_temp.t('x2');
-- La tercera, suspendida: le pidieron otra valoración de anestesia.
update public.cirugias set estado = 'suspendida' where id = pg_temp.t('x3');
insert into public.cirugia_suspensiones (unidad_id, servicio_id, cirugia_id, tipo, causa, grupo, faltan, registrada_por, via)
  select pg_temp.k('ua'), pg_temp.k('sa'), pg_temp.t('x3'), 'suspendida', c.clave, c.grupo, '{vpa}', pg_temp.k('p-ana'), 'mano'
    from app.causas_oficiales() c where c.clave = 'falta_insumos';
set local session_replication_role = origin;

create function pg_temp.ficha(n text) returns jsonb language sql as $$
  select i -> 'ficha' from (select app.ms_cola() as c) y
   cross join lateral jsonb_array_elements((c -> 'piso') || (c -> 'externa') || (c -> 'suspendidas')) i
   where (i #>> '{ref,id}')::uuid = pg_temp.t(n) $$;
create function pg_temp.puntos(n text) returns text language sql as $$
  select string_agg((p ->> 'punto') || ':' || (p ->> 'estado'), ' ' order by o)
    from jsonb_array_elements(pg_temp.ficha(n) -> 'puntos') with ordinality z (p, o) $$;
create function pg_temp.hoy() returns date language sql security definer as $$ select app.hoy_de_la_unidad(pg_temp.k('ua')) $$;
-- Uno de Piso, sin protocolo todavía.
create function pg_temp.ingresa(nss text, agregado text) returns uuid language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'S72.0', p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Piso Ficticio ' || right(nss, 1), p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => agregado,
    p_diagnostico_texto => 'Fractura de prueba', p_lado => 'derecho', p_ingreso_en => now() - interval '1 day', p_comorbilidades => '{}',
    p_sin_alergias_conocidas => true, p_anticoagulante => false, p_requiere_protocolo => true) ->> 'estancia_id')::uuid $$;
grant execute on all functions in schema pg_temp to public;
grant select on t to public;

set local role authenticated;
do $$
declare f jsonb;
begin
  perform pg_temp.soy('ana');
  f := pg_temp.ficha('x1');
  assert f ->> 'agregado' = '1M1990OR' and f ->> 'cie10' = 'S72.0' and f ->> 'diagnostico' = 'Fractura ficticia Garden IV'
         and f -> 'sangre' = 'null', f::text;
  assert pg_temp.puntos('x1') = 'laboratorios:si vpo:si vpa:si', pg_temp.puntos('x1');
  assert (f #>> '{puntos,0,vence}')::date > current_date and (f #>> '{puntos,0,fecha}')::date = current_date - 3, f::text;
  assert pg_temp.puntos('x2') = 'laboratorios:falta vpo:si vpa:si' and (pg_temp.ficha('x2') ->> 'sangre')::integer = 2, pg_temp.puntos('x2');
  assert pg_temp.puntos('x3') = 'laboratorios:si vpo:si vpa:falta'
         and pg_temp.ficha('x3') #>> '{puntos,2,textos,0}' = 'Le pidieron otro al suspenderla', pg_temp.puntos('x3');
  -- De Piso: completo, dice de cuándo es cada uno; lo que su edad no pide no cuenta como falta.
  perform pg_temp.guardar('p1', pg_temp.ingresa('9815940011', '1M2000OR')), pg_temp.guardar('p2', pg_temp.ingresa('9815940022', '1M1980OR'));
  perform app.fn_capturar_laboratorios(pg_temp.t('p1'), 13, 12, 250000, 100, null, now() - interval '1 hour', 'prequirurgico', null, gen_random_uuid());
  perform app.fn_resolver_pendiente(p.id, 'Ya está') from public.pendientes p
   where p.estancia_id in (pg_temp.t('p1'), pg_temp.t('p2')) and p.estado = 'abierto' and p.tipo in ('ecg', 'rx_torax', 'rx_lesion');
  perform app.fn_capturar_valoracion(pg_temp.t('p1'), 'vpa', 'apto', pg_temp.hoy(), null, null, gen_random_uuid(), null);
  f := pg_temp.ficha('p1');
  assert pg_temp.puntos('p1') = 'laboratorios:si vpo:no_pide vpa:si', coalesce(pg_temp.puntos('p1'), 'no está');
  assert f ->> 'agregado' = '1M2000OR' and f ->> 'cie10' = 'S72.0' and (f #>> '{puntos,0,vence}')::date > current_date
         and (f #>> '{puntos,0,fecha}')::date between current_date - 1 and current_date, f::text;
  -- «Programar sin protocolo completo»: cada falta, con las palabras de Piso y en su punto.
  perform app.fn_programar_sin_protocolo(pg_temp.t('p2'), 'indicacion', null, gen_random_uuid());
  assert pg_temp.puntos('p2') = 'laboratorios:falta vpo:falta vpa:falta', coalesce(pg_temp.puntos('p2'), 'no está');
  assert (select array_agg(x order by x) from jsonb_array_elements(pg_temp.ficha('p2') -> 'puntos') p, jsonb_array_elements_text(p -> 'textos') x)
         = (select array_agg(x order by x) from jsonb_array_elements(app.ms_cola() -> 'piso') i,
                   jsonb_array_elements_text(i #> '{sinProtocolo,falta}') x where (i #>> '{ref,id}')::uuid = pg_temp.t('p2')),
         pg_temp.ficha('p2')::text;
  -- Los donadores que pidió Piso: faltan mientras no digan que ya están.
  assert pg_temp.ficha('p1') @> '{"sangre": null, "sangreLista": false}', pg_temp.ficha('p1')::text;
  perform app.fn_crear_pendiente(pg_temp.t('p1'), 'donadores', 'Donadores ficticios', '{"escrito": true, "paquetes": 2}');
  assert pg_temp.ficha('p1') @> '{"sangre": 2, "sangreLista": false}', pg_temp.ficha('p1')::text;
  perform app.fn_registrar_donadores(p.id, 2) from public.pendientes p
   where p.estancia_id = pg_temp.t('p1') and p.tipo = 'donadores' and p.estado = 'abierto';
  assert pg_temp.ficha('p1') @> '{"sangre": 2, "sangreLista": true}', pg_temp.ficha('p1')::text;
  -- La vecina no la ve; la suya, sí.
  assert pg_temp.ficha('v') is null;
  perform pg_temp.soy('carla');
  assert pg_temp.ficha('x1') is null and pg_temp.ficha('p1') is null and pg_temp.puntos('v') = 'laboratorios:si vpo:si vpa:si';
end $$;
reset role;

-- Ni llamadas por dentro contestan de otro hospital.
do $$
begin
  perform pg_temp.soy('carla');
  assert app.ms_puntos_externa(pg_temp.t('x1')) is null and app.ms_sangre_de(null, pg_temp.t('x2')) = '{"sangre": null, "sangreLista": false, "donadoresPiso": null}'
         and app.ms_puntos_piso(pg_temp.t('p1')) is null;
end $$;
rollback;
