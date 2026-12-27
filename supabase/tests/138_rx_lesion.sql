-- Pruebas de 0137–0138: la radiografía de la lesión es renglón del protocolo prequirúrgico.
-- Nace al ingresar con protocolo, SIEMPRE abierta (ninguna radiografía se da por hecha), pinta amarillo
-- mientras falta, va en "Rayos X", "ya la tenía" la cierra, "Sin protocolo" la cancela, su foto
-- es un estudio ligado y el historial la pone entre ECG y tele de tórax. Posquirúrgico: no nace.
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
  ('00000000-0000-0000-0000-0000000138a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000138a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000138b1', '00000000-0000-0000-0000-0000000138a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000138b2', '00000000-0000-0000-0000-0000000138a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000138b1', '00000000-0000-0000-0000-0000000138a1', 10, '{}'),
  ('00000000-0000-0000-0000-0000000138b2', '00000000-0000-0000-0000-0000000138a2', 10, '{}');
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000138d' || n)::uuid, true from generate_series(1, 3) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000138c1', '00000000-0000-0000-0000-0000000138a1', '00000000-0000-0000-0000-0000000138b1', 'residente', 'Residente Prueba A'),
  ('00000000-0000-0000-0000-0000000138c2', '00000000-0000-0000-0000-0000000138a2', '00000000-0000-0000-0000-0000000138b2', 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000138c1', '00000000-0000-0000-0000-0000000138a1', '00000000-0000-0000-0000-0000000138b1', null, 'R2');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000138c2', '00000000-0000-0000-0000-0000000138a2', '00000000-0000-0000-0000-0000000138b2', null, 'R2');
-- d1: residente A · d2: residente B · d3: quirófano A
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000138b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000138b2') as b,
                                pg_temp.enlace_sin_persona('00000000-0000-0000-0000-0000000138b1', 'quirofano') as q;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000138d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000138d2', null, null)).id;
select (pg_temp.abrir_sin_persona((select q from tok), '00000000-0000-0000-0000-0000000138d3', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;

-- ── Radiografía de la lesión en el protocolo ───────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000138d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000138c2');
select pg_temp.como('00000000-0000-0000-0000-0000000138d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000138c1');

create or replace function pg_temp.ingresar_via(nombre text, nss text, via public.via_ingreso, estudios text[])
returns uuid language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => via, p_nss => nss, p_agregado => '1M1960OR', p_diagnostico_texto => 'Fractura',
    p_estudios_imagen => estudios) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.estado_de(estancia uuid, t public.tipo_pendiente) returns text
language sql as $$
  select string_agg(p.estado::text || coalesce(':' || p.cierre_nota, ''), ',' order by p.creado_en)
    from public.pendientes p where p.estancia_id = estancia and p.tipo = t
$$;

do $$
declare h jsonb; s jsonb; r jsonb;
begin
  -- Urgencias sin radiografía: nace abierta, de regla, y pinta amarillo.
  perform pg_temp.guardar('sin', pg_temp.ingresar_via('Sin', '1380000001', 'urgencias', '{}'));
  assert pg_temp.estado_de(pg_temp.k('sin'), 'rx_lesion') = 'abierto', pg_temp.estado_de(pg_temp.k('sin'), 'rx_lesion');
  assert (select origen from public.pendientes where estancia_id = pg_temp.k('sin') and tipo = 'rx_lesion') = 'regla';
  s := app.semaforo_prequirurgico((select e from public.estancias e where e.id = pg_temp.k('sin')));
  assert exists (select from jsonb_array_elements(s -> 'motivos') m
                  where m ->> 'clave' = 'falta_rx_lesion' and m ->> 'texto' = 'Falta radiografía de la lesión'), s::text;
  assert app.grupo_pendiente('rx_lesion') = 'rayos_x';

  -- Aunque el ingreso anote que trae radiografía, NO se da por hecha: solo cuenta si alguien la marca.
  perform pg_temp.guardar('con', pg_temp.ingresar_via('Con', '1380000002', 'urgencias', array['radiografia']));
  assert pg_temp.estado_de(pg_temp.k('con'), 'rx_lesion') = 'abierto', pg_temp.estado_de(pg_temp.k('con'), 'rx_lesion');
  s := app.semaforo_prequirurgico((select e from public.estancias e where e.id = pg_temp.k('con')));
  assert exists (select from jsonb_array_elements(s -> 'motivos') m where m ->> 'clave' = 'falta_rx_lesion');
  -- Ninguna radiografía hecha por la vía: tampoco la tele de tórax.
  assert pg_temp.estado_de(pg_temp.k('con'), 'rx_torax') = 'abierto', pg_temp.estado_de(pg_temp.k('con'), 'rx_torax');

  -- Posquirúrgico: sin protocolo, sin renglón.
  perform pg_temp.guardar('posqx', pg_temp.ingresar_via('Posqx', '1380000003', 'posquirurgico', '{}'));
  assert pg_temp.estado_de(pg_temp.k('posqx'), 'rx_lesion') is null;

  -- "Ya la tenía" desde completar el ingreso.
  perform app.fn_completar_ingreso(pg_temp.k('sin'), p_protocolo => array['rx_lesion']);
  assert pg_temp.estado_de(pg_temp.k('sin'), 'rx_lesion') like 'resuelto:%';

  -- Historial: renglón del protocolo, entre ECG y tele de tórax, con su foto como estudio.
  r := app.fn_reservar_adjunto(pg_temp.k('con'), 'estudio', 'image/jpeg', 1000, p_modalidad => 'rx',
         p_pendiente => (select id from public.pendientes where estancia_id = pg_temp.k('con') and tipo = 'rx_lesion'));
  assert r ->> 'pendiente_id' is not null;
  assert pg_temp.error_de(format($q$select app.fn_reservar_adjunto('%s', 'documento', 'application/pdf', 1000, p_titulo => 'X', p_pendiente => '%s')$q$,
           pg_temp.k('con'), (select id from public.pendientes where estancia_id = pg_temp.k('con') and tipo = 'rx_lesion')))
         like '22023:%', 'la Rx de la lesión es estudio, no documento';
  h := app.historial_pendientes(pg_temp.k('con'));
  assert (select min(o) from jsonb_array_elements(h -> 'protocolo') with ordinality t(x, o) where x ->> 'tipo' = 'ecg')
       < (select min(o) from jsonb_array_elements(h -> 'protocolo') with ordinality t(x, o) where x ->> 'tipo' = 'rx_lesion')
     and (select min(o) from jsonb_array_elements(h -> 'protocolo') with ordinality t(x, o) where x ->> 'tipo' = 'rx_lesion')
       < (select min(o) from jsonb_array_elements(h -> 'protocolo') with ordinality t(x, o) where x ->> 'tipo' = 'rx_torax'), h::text;
  assert exists (select from jsonb_array_elements(app.fotos_de_pendientes(pg_temp.k('con'))) x where x ->> 'tipo' = 'rx_lesion');

  -- "Sin protocolo" la cancela con los demás (y sale del historial del protocolo).
  perform app.fn_requiere_protocolo(pg_temp.k('con'), false);
  perform app.fn_requiere_protocolo(pg_temp.k('posqx'), false);
  perform pg_temp.guardar('cancela', pg_temp.ingresar_via('Cancela', '1380000004', 'urgencias', '{}'));
  perform app.fn_requiere_protocolo(pg_temp.k('cancela'), false);
  assert pg_temp.estado_de(pg_temp.k('cancela'), 'rx_lesion') = 'cancelado:Sin protocolo prequirúrgico';
  assert not exists (select from jsonb_array_elements(app.historial_pendientes(pg_temp.k('cancela')) -> 'protocolo') x
                      where x ->> 'tipo' = 'rx_lesion');
end $$;
reset role;

rollback;
