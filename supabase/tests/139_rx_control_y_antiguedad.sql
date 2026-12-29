-- Pruebas de 0139: la radiografía de control nace sola al quedar realizada una cirugía de una
-- estancia activa (una por cirugía, sin duplicar si ya hay una abierta, también por UPDATE), y
-- "Hoy en el piso" trae la fecha de nacimiento (creado_en) de cada pendiente, que no se pisa.
-- Sin depender de la hora: solo compara con la propia fila.
begin;
\ir lib/computadora_del_piso.sql
set constraints all immediate;
-- Alta de personal en dos sentencias (persona y datos propios): se comprueba al confirmar (0171).
set constraints public.datos_propios deferred;

create or replace function pg_temp.error_de(consulta text) returns text
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return sqlstate || ': ' || sqlerrm;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
create or replace function pg_temp.ingresar(nombre text, nss text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura') ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.subir(archivo uuid) returns void
language sql as $$
  insert into storage.objects (bucket_id, name, owner, metadata)
  select a.bucket, a.ruta, auth.uid(), jsonb_build_object('size', a.bytes, 'mimetype', a.mime)
    from public.archivos a where a.id = archivo
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000139a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000139a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000139b1', '00000000-0000-0000-0000-0000000139a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000139b2', '00000000-0000-0000-0000-0000000139a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000139b1', '00000000-0000-0000-0000-0000000139a1', 10, '{}'),
  ('00000000-0000-0000-0000-0000000139b2', '00000000-0000-0000-0000-0000000139a2', 10, '{}');
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000139d' || n)::uuid, true from generate_series(1, 3) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000139c1', '00000000-0000-0000-0000-0000000139a1', '00000000-0000-0000-0000-0000000139b1', 'residente', 'Residente Prueba A'),
  ('00000000-0000-0000-0000-0000000139c2', '00000000-0000-0000-0000-0000000139a2', '00000000-0000-0000-0000-0000000139b2', 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000139c1', '00000000-0000-0000-0000-0000000139a1', '00000000-0000-0000-0000-0000000139b1', null, 'R2');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000139c2', '00000000-0000-0000-0000-0000000139a2', '00000000-0000-0000-0000-0000000139b2', null, 'R2');
-- d1: residente A · d2: residente B · d3: quirófano A
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000139b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000139b2') as b,
                                pg_temp.enlace_sin_persona('00000000-0000-0000-0000-0000000139b1', 'quirofano') as q;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000139d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000139d2', null, null)).id;
select (pg_temp.abrir_sin_persona((select q from tok), '00000000-0000-0000-0000-0000000139d3', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;

-- ── Rx de control al operar y antigüedad en Hoy ────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000139d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000139c1');
do $$
begin
  perform pg_temp.guardar('p1', pg_temp.ingresar('Uno', '1390000001'));
  perform pg_temp.guardar('p2', pg_temp.ingresar('Dos', '1390000002'));
end $$;
reset role;

-- Cirugías (como dueño: lo que hacen las operaciones de quirófano y de salida).
create or replace function pg_temp.operar(estancia uuid, est public.estado_cirugia) returns uuid
language sql as $$
  insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, solicitante_id, estado,
                               diagnostico_cie10, cerrada_por, entrada_quirofano, salida_quirofano, sangrado_ml)
  select e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', '00000000-0000-0000-0000-0000000139c1', est,
         'S72.0',
         case when est = 'realizada' then '00000000-0000-0000-0000-0000000139c1'::uuid end,
         case when est = 'realizada' then now() - interval '2 hours' end,
         case when est = 'realizada' then now() - interval '1 hour' end,
         case when est = 'realizada' then 50 end
    from public.estancias e where e.id = estancia
  returning id
$$;
create or replace function pg_temp.rx_control(estancia uuid) returns text
language sql as $$
  -- Desempate estable: en una misma transacción todos tienen el mismo creado_en (now()).
  select coalesce(string_agg(p.estado::text || ':' || p.origen::text || ':' || (p.datos ->> 'cirugia_id'), ',' order by p.creado_en, p.estado = 'abierto'), '')
    from public.pendientes p where p.estancia_id = estancia and p.tipo = 'rx_control'
$$;

do $$
declare c1 uuid; c2 uuid; c3 uuid; h jsonb;
begin
  -- Programada: aún nada.
  c1 := pg_temp.operar(pg_temp.k('p1'), 'en_cola');
  assert pg_temp.rx_control(pg_temp.k('p1')) = '', pg_temp.rx_control(pg_temp.k('p1'));
  -- Realizada (insertada ya realizada): nace sola, de regla, ligada a la cirugía.
  c2 := pg_temp.operar(pg_temp.k('p1'), 'realizada');
  assert pg_temp.rx_control(pg_temp.k('p1')) = 'abierto:regla:' || c2, pg_temp.rx_control(pg_temp.k('p1'));
  -- Repetir el disparo (otra actualización de la misma cirugía): no duplica.
  update public.cirugias set sangrado_ml = 60 where id = c2;
  update public.cirugias set estado = 'realizada' where id = c2;
  assert (select count(*) from public.pendientes where estancia_id = pg_temp.k('p1') and tipo = 'rx_control') = 1;
  -- Otra cirugía con la anterior abierta: no se abre una segunda.
  c3 := pg_temp.operar(pg_temp.k('p1'), 'realizada');
  assert (select count(*) from public.pendientes where estancia_id = pg_temp.k('p1') and tipo = 'rx_control') = 1;
  -- Una vez resuelta, la siguiente cirugía sí trae la suya.
  update public.pendientes set estado = 'resuelto', cerrado_en = now()
   where estancia_id = pg_temp.k('p1') and tipo = 'rx_control';
  c3 := pg_temp.operar(pg_temp.k('p1'), 'realizada');
  assert pg_temp.rx_control(pg_temp.k('p1')) like 'resuelto:regla:%,abierto:regla:' || c3, pg_temp.rx_control(pg_temp.k('p1'));
  -- Pasar de en cola a realizada (UPDATE) también la crea.
  c1 := pg_temp.operar(pg_temp.k('p2'), 'en_cola');
  update public.cirugias set estado = 'realizada', cerrada_por = '00000000-0000-0000-0000-0000000139c1',
         entrada_quirofano = now() - interval '2 hours', salida_quirofano = now() - interval '1 hour', sangrado_ml = 50
   where id = c1;
  assert pg_temp.rx_control(pg_temp.k('p2')) = 'abierto:regla:' || c1, pg_temp.rx_control(pg_temp.k('p2'));
  -- creado_en no se puede pisar.
  assert pg_temp.error_de(format($q$update public.pendientes set creado_en = now() - interval '3 days'
                                    where estancia_id = '%s' and tipo = 'rx_control' and estado = 'abierto'$q$,
                                 pg_temp.k('p2'))) like 'P0001:%';
end $$;

-- Hoy en el piso: cada renglón trae creado_en (antigüedad), igual al del pendiente.
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000139d1');
do $$
declare h jsonb := app.hoy_en_el_piso(); fila jsonb;
begin
  select x into fila
    from jsonb_array_elements(h -> 'pendientes_por_tipo') g, jsonb_array_elements(g -> 'pacientes') x
   where x ->> 'estancia_id' = pg_temp.k('p2')::text and x ->> 'tipo' = 'rx_control';
  assert fila is not null, h::text;
  assert (fila ->> 'creado_en')::timestamptz =
         (select creado_en from public.pendientes where id = (fila ->> 'pendiente_id')::uuid), fila::text;
  -- Todos los renglones de pendientes reales la traen.
  assert not exists (select from jsonb_array_elements(h -> 'pendientes_por_tipo') g, jsonb_array_elements(g -> 'pacientes') x
                      where g ->> 'grupo' <> 'sin_actualizar_hoy' and x ->> 'creado_en' is null);
end $$;
reset role;

rollback;
