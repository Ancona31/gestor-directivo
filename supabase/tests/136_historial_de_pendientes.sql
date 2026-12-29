-- Pruebas de 0136 (historial de pendientes): app.historial_pendientes(estancia) devuelve el
-- protocolo prequirúrgico en cualquier estado (hecho con fecha y quién, abierto, no aplica) y el
-- historial de los demás pendientes ya cerrados; nunca un cierre deshecho; con sus fotos. Nada se
-- borra (lo cerrado es historia). RLS: otro servicio y quirófano no ven nada; anónimo no ejecuta.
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
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1960OR', p_diagnostico_texto => 'Fractura') ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.subir(archivo uuid) returns void
language sql as $$
  insert into storage.objects (bucket_id, name, owner, metadata)
  select a.bucket, a.ruta, auth.uid(), jsonb_build_object('size', a.bytes, 'mimetype', a.mime)
    from public.archivos a where a.id = archivo
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000136a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000136a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000136b1', '00000000-0000-0000-0000-0000000136a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000136b2', '00000000-0000-0000-0000-0000000136a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000136b1', '00000000-0000-0000-0000-0000000136a1', 10, '{}'),
  ('00000000-0000-0000-0000-0000000136b2', '00000000-0000-0000-0000-0000000136a2', 10, '{}');
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000136d' || n)::uuid, true from generate_series(1, 3) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000136c1', '00000000-0000-0000-0000-0000000136a1', '00000000-0000-0000-0000-0000000136b1', 'residente', 'Residente Prueba A'),
  ('00000000-0000-0000-0000-0000000136c2', '00000000-0000-0000-0000-0000000136a2', '00000000-0000-0000-0000-0000000136b2', 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000136c1', '00000000-0000-0000-0000-0000000136a1', '00000000-0000-0000-0000-0000000136b1', null, 'R2');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000136c2', '00000000-0000-0000-0000-0000000136a2', '00000000-0000-0000-0000-0000000136b2', null, 'R2');
-- d1: residente A · d2: residente B · d3: quirófano A
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000136b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000136b2') as b,
                                pg_temp.enlace_sin_persona('00000000-0000-0000-0000-0000000136b1', 'quirofano') as q;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000136d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000136d2', null, null)).id;
select (pg_temp.abrir_sin_persona((select q from tok), '00000000-0000-0000-0000-0000000136d3', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;

-- ── 0. Privilegios ─────────────────────────────────────────────────────────────
do $$
begin
  assert has_function_privilege('authenticated', 'app.historial_pendientes(uuid)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.historial_pendientes(uuid)', 'EXECUTE');
  assert not has_table_privilege('authenticated', 'public.pendientes', 'INSERT, UPDATE, DELETE');
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000136d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000136c2');
select pg_temp.como('00000000-0000-0000-0000-0000000136d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000136c1');

do $$
declare h jsonb; f jsonb; r jsonb;
begin
  perform pg_temp.guardar('p1', pg_temp.ingresar('Uno', '1360000001'));
  -- El ingreso por urgencias abre el protocolo por regla.
  perform pg_temp.guardar('ecg', (select id from public.pendientes where estancia_id = pg_temp.k('p1') and tipo = 'ecg'));
  perform pg_temp.guardar('labs', (select id from public.pendientes where estancia_id = pg_temp.k('p1') and tipo = 'labs_prequirurgicos'));
  perform pg_temp.guardar('vpo', (select id from public.pendientes where estancia_id = pg_temp.k('p1') and tipo = 'vpo'));
  perform pg_temp.guardar('otro1', (app.fn_crear_pendiente(pg_temp.k('p1'), 'otro', 'Llamar a familiar')).id);
  perform pg_temp.guardar('otro2', (app.fn_crear_pendiente(pg_temp.k('p1'), 'otro', 'Pedir cita de rehabilitación')).id);

  perform app.fn_resolver_pendiente(pg_temp.k('ecg'), 'Ritmo sinusal');
  perform app.fn_resolver_pendiente(pg_temp.k('labs'));             -- pasa a «recabar» (0401)
  perform app.fn_resolver_pendiente(pg_temp.k('labs'), 'Resultados en el expediente'); -- se cierra
  perform app.fn_resolver_pendiente(pg_temp.k('otro1'), 'Se habló con el familiar');
  -- La VPO no se cierra con «Ya está» (0672): «consulta externa» y se deshace igual.
  perform app.fn_decidir_pendiente(pg_temp.k('vpo'), 'consulta_externa', null);
  perform app.fn_deshacer_pendiente(pg_temp.k('vpo'));               -- vuelve a abrir uno nuevo

  -- Foto del ECG, después de resuelto.
  r := app.fn_reservar_adjunto(pg_temp.k('p1'), 'documento', 'application/pdf', 1000,
                               p_titulo => 'Electrocardiograma', p_pendiente => pg_temp.k('ecg'));
  perform pg_temp.guardar('foto_ecg', (r ->> 'archivo_id')::uuid);
  perform pg_temp.subir(pg_temp.k('foto_ecg'));

  h := app.historial_pendientes(pg_temp.k('p1'));
  -- Protocolo: todos sus renglones, hechos y abiertos.
  select x into f from jsonb_array_elements(h -> 'protocolo') x where x ->> 'id' = pg_temp.k('ecg')::text;
  assert f ->> 'estado' = 'resuelto' and f ->> 'cerrado_en' is not null
     and f -> 'cerrado_por' ->> 'nombre' = 'Residente Prueba A' and f ->> 'cierre_nota' = 'Ritmo sinusal', h::text;
  assert jsonb_array_length(f -> 'fotos') = 0, 'la foto aún no se confirma';
  assert exists (select from jsonb_array_elements(h -> 'protocolo') x
                  where x ->> 'id' = pg_temp.k('labs')::text and x ->> 'estado' = 'resuelto');
  assert not exists (select from jsonb_array_elements(h -> 'protocolo') x
                      where x ->> 'tipo' = 'labs_tomados'), 'ya no nace «¿ya se tomaron?» (0401)';
  -- VPO deshecho: una sola fila, la nueva y abierta.
  assert (select count(*) from jsonb_array_elements(h -> 'protocolo') x where x ->> 'tipo' = 'vpo') = 1, h::text;
  assert not exists (select from jsonb_array_elements(h -> 'protocolo') x where x ->> 'id' = pg_temp.k('vpo')::text);
  -- Orden del protocolo: labs antes que ECG.
  assert (select min(o) from jsonb_array_elements(h -> 'protocolo') with ordinality t(x, o) where x ->> 'tipo' = 'labs_prequirurgicos')
       < (select min(o) from jsonb_array_elements(h -> 'protocolo') with ordinality t(x, o) where x ->> 'tipo' = 'ecg');
  -- Otros: solo los cerrados (el abierto sigue en la lista activa de la ficha).
  assert jsonb_array_length(h -> 'otros') = 1 and h -> 'otros' -> 0 ->> 'id' = pg_temp.k('otro1')::text, h::text;
  assert h -> 'otros' -> 0 ->> 'descripcion' = 'Llamar a familiar';
  -- Nada se borró.
  assert (select count(*) from public.pendientes where estancia_id = pg_temp.k('p1') and estado <> 'abierto') >= 4;
end $$;
reset role;
set local role service_role;
select app.fn_confirmar_archivo(pg_temp.k('foto_ecg'), sha256('pdf sintético')) is not null;
reset role;
set local role authenticated;
do $$
declare f jsonb;
begin
  select x into f from jsonb_array_elements(app.historial_pendientes(pg_temp.k('p1')) -> 'protocolo') x
   where x ->> 'id' = pg_temp.k('ecg')::text;
  assert jsonb_array_length(f -> 'fotos') = 1 and f -> 'fotos' -> 0 ->> 'pendiente_tipo' = 'ecg', f::text;
end $$;

-- "Sin protocolo": los renglones que cerró esa decisión no aparecen; lo hecho sigue.
do $$
begin
  perform app.fn_requiere_protocolo(pg_temp.k('p1'), false);
  assert not exists (select from jsonb_array_elements(app.historial_pendientes(pg_temp.k('p1')) -> 'protocolo') x
                      where x ->> 'cierre_nota' = 'Sin protocolo prequirúrgico');
  assert exists (select from jsonb_array_elements(app.historial_pendientes(pg_temp.k('p1')) -> 'protocolo') x
                  where x ->> 'id' = pg_temp.k('ecg')::text);
end $$;

-- Otro servicio y quirófano no ven nada.
select pg_temp.como('00000000-0000-0000-0000-0000000136d2');
do $$ begin assert app.historial_pendientes(pg_temp.k('p1')) = '{"otros": [], "anulados": [], "protocolo": [], "ultimo_pase": null}'::jsonb; end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000136d3');
do $$ begin assert app.historial_pendientes(pg_temp.k('p1')) = '{"otros": [], "anulados": [], "protocolo": [], "ultimo_pase": null}'::jsonb; end $$;
reset role;

rollback;
