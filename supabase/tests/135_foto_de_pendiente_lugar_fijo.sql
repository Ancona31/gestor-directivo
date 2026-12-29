-- Pruebas de 0135 (lugar fijo de la foto de un pendiente): la radiografía de un pendiente de
-- imagen (tele de tórax, Rx de control) es un ESTUDIO ligado al pendiente; VPO/VPA/ECG siguen
-- siendo documento. app.fotos_de_pendientes(estancia): abiertos y resueltos (no cancelados), con
-- sus fotos confirmadas; sin anuladas para el personal; otro servicio y quirófano no ven nada.
-- Privilegios: solo EXECUTE a authenticated; nada nuevo de tabla.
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
  ('00000000-0000-0000-0000-0000000135a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000135a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000135b1', '00000000-0000-0000-0000-0000000135a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000135b2', '00000000-0000-0000-0000-0000000135a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000135b1', '00000000-0000-0000-0000-0000000135a1', 10, '{}'),
  ('00000000-0000-0000-0000-0000000135b2', '00000000-0000-0000-0000-0000000135a2', 10, '{}');
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000135d' || n)::uuid, true from generate_series(1, 3) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000135c1', '00000000-0000-0000-0000-0000000135a1', '00000000-0000-0000-0000-0000000135b1', 'residente', 'Residente Prueba A'),
  ('00000000-0000-0000-0000-0000000135c2', '00000000-0000-0000-0000-0000000135a2', '00000000-0000-0000-0000-0000000135b2', 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000135c1', '00000000-0000-0000-0000-0000000135a1', '00000000-0000-0000-0000-0000000135b1', null, 'R2');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000135c2', '00000000-0000-0000-0000-0000000135a2', '00000000-0000-0000-0000-0000000135b2', null, 'R2');
-- d1: residente A · d2: residente B · d3: quirófano A
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000135b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000135b2') as b,
                                pg_temp.enlace_sin_persona('00000000-0000-0000-0000-0000000135b1', 'quirofano') as q;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000135d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000135d2', null, null)).id;
select (pg_temp.abrir_sin_persona((select q from tok), '00000000-0000-0000-0000-0000000135d3', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;

-- ── 0. Privilegios ─────────────────────────────────────────────────────────────
do $$
begin
  assert has_function_privilege('authenticated', 'app.fotos_de_pendientes(uuid)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fotos_de_pendientes(uuid)', 'EXECUTE');
  assert not has_table_privilege('authenticated', 'public.adjuntos', 'INSERT, UPDATE, DELETE');
  assert app.pendientes_con_foto('estudio') = array['rx_lesion', 'rx_torax', 'rx_control']::public.tipo_pendiente[];
  -- 0650 (u1): también la curación suelta y el laboratorio especial (foto del reporte).
  -- 0979 (p9): cualquier pendiente menos las radiografías (esas siguen como estudio).
  assert app.pendientes_con_foto('documento')
         @> array['vpo', 'vpa', 'ecg', 'otro', 'curacion', 'lab_especial', 'labs_prequirurgicos']::public.tipo_pendiente[];
  assert not app.pendientes_con_foto('documento') && array['rx_lesion', 'rx_torax', 'rx_control']::public.tipo_pendiente[];
  assert app.pendientes_con_foto('cartilla') = '{}';
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000135d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000135c2');
select pg_temp.como('00000000-0000-0000-0000-0000000135d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000135c1');

-- ── 1. Estudio ligado a un pendiente de imagen ─────────────────────────────────
do $$
declare r jsonb; j public.adjuntos; lista jsonb;
begin
  perform pg_temp.guardar('p1', pg_temp.ingresar('Uno', '1350000001'));
  perform pg_temp.guardar('p2', pg_temp.ingresar('Dos', '1350000002'));
  perform pg_temp.guardar('rx', (app.fn_crear_pendiente(pg_temp.k('p1'), 'rx_control')).id);
  perform pg_temp.guardar('vpa', (app.fn_crear_pendiente(pg_temp.k('p1'), 'vpa')).id);
  perform pg_temp.guardar('vpo', (app.fn_crear_pendiente(pg_temp.k('p1'), 'vpo')).id);
  perform pg_temp.guardar('otro', (app.fn_crear_pendiente(pg_temp.k('p1'), 'otro', 'Llamar a familiar')).id);
  perform pg_temp.guardar('rx2', (app.fn_crear_pendiente(pg_temp.k('p2'), 'rx_control')).id);

  r := app.fn_reservar_adjunto(pg_temp.k('p1'), 'estudio', 'image/jpeg', 300000, p_modalidad => 'rx',
                               p_descripcion => 'Radiografía de control', p_pendiente => pg_temp.k('rx'));
  perform pg_temp.guardar('foto_rx', (r ->> 'archivo_id')::uuid);
  select * into j from public.adjuntos where id = (r ->> 'adjunto_id')::uuid;
  assert j.tipo = 'estudio' and j.modalidad = 'rx' and j.pendiente_id = pg_temp.k('rx'), j::text;
  -- Modalidad editable: una TAC también se liga.
  perform app.fn_reservar_adjunto(pg_temp.k('p1'), 'estudio', 'image/jpeg', 300000, p_modalidad => 'tac',
                                  p_pendiente => pg_temp.k('rx'));
  -- VPA: documento.
  r := app.fn_reservar_adjunto(pg_temp.k('p1'), 'documento', 'application/pdf', 200000,
                               p_titulo => 'Valoración preanestésica (VPA)', p_pendiente => pg_temp.k('vpa'));
  perform pg_temp.guardar('foto_vpa', (r ->> 'archivo_id')::uuid);

  -- Parejas que no van
  assert pg_temp.error_de(format($q$select app.fn_reservar_adjunto('%s', 'documento', 'application/pdf', 1000, p_titulo => 'X', p_pendiente => '%s')$q$,
                                 pg_temp.k('p1'), pg_temp.k('rx'))) like '22023:%radiografía (estudio)%', 'Rx: estudio, no documento';
  assert pg_temp.error_de(format($q$select app.fn_reservar_adjunto('%s', 'estudio', 'image/jpeg', 1000, p_modalidad => 'rx', p_pendiente => '%s')$q$,
                                 pg_temp.k('p1'), pg_temp.k('vpa'))) like '22023:%', 'VPA: documento, no estudio';
  assert pg_temp.error_de(format($q$select app.fn_reservar_adjunto('%s', 'estudio', 'image/jpeg', 1000, p_modalidad => 'rx', p_pendiente => '%s')$q$,
                                 pg_temp.k('p1'), pg_temp.k('otro'))) like '22023:%', 'otro pendiente no lleva foto';
  assert pg_temp.error_de(format($q$select app.fn_reservar_adjunto('%s', 'estudio', 'image/jpeg', 1000, p_modalidad => 'rx', p_pendiente => '%s')$q$,
                                 pg_temp.k('p1'), pg_temp.k('rx2'))) like '22023:%', 'de otra estancia';

  -- Lugar fijo, antes de confirmar: los pendientes aparecen, sin fotos.
  lista := app.fotos_de_pendientes(pg_temp.k('p1'));
  -- (El ingreso por urgencias ya abre ECG, tele, VPO y VPA por regla: aparecen todos.)
  assert (select count(*) from jsonb_array_elements(lista) x
           where x ->> 'pendiente_id' in (pg_temp.k('rx')::text, pg_temp.k('vpa')::text, pg_temp.k('vpo')::text)) = 3,
         lista::text;
  assert not exists (select from jsonb_array_elements(lista) x where jsonb_array_length(x -> 'fotos') > 0), lista::text;
  assert not exists (select from jsonb_array_elements(lista) x where x ->> 'tipo' = 'otro');

  -- Resuelto sigue; cancelado sale.
  perform app.fn_resolver_pendiente(pg_temp.k('rx'));
  perform app.fn_cancelar_pendiente(pg_temp.k('vpo'), 'No aplica');
end $$;
do $$ begin perform pg_temp.subir(pg_temp.k('foto_rx')); perform pg_temp.subir(pg_temp.k('foto_vpa')); end $$;
reset role;
set local role service_role;
select app.fn_confirmar_archivo(pg_temp.k('foto_rx'), sha256('rx sintética')) is not null;
select app.fn_confirmar_archivo(pg_temp.k('foto_vpa'), sha256('pdf sintético')) is not null;
reset role;
set local role authenticated;
do $$
declare lista jsonb := app.fotos_de_pendientes(pg_temp.k('p1')); rx jsonb; vpa jsonb;
begin
  assert not exists (select from jsonb_array_elements(lista) x where x ->> 'pendiente_id' = pg_temp.k('vpo')::text),
         'sin el cancelado: ' || lista::text;
  select x into rx from jsonb_array_elements(lista) x where x ->> 'pendiente_id' = pg_temp.k('rx')::text;
  select x into vpa from jsonb_array_elements(lista) x where x ->> 'pendiente_id' = pg_temp.k('vpa')::text;
  assert rx ->> 'estado' = 'resuelto' and rx ->> 'cerrado_en' is not null, rx::text;
  assert jsonb_array_length(rx -> 'fotos') = 1 and rx -> 'fotos' -> 0 ->> 'tipo' = 'estudio'
     and rx -> 'fotos' -> 0 ->> 'pendiente_tipo' = 'rx_control', 'solo la confirmada: ' || rx::text;
  assert jsonb_array_length(vpa -> 'fotos') = 1 and vpa -> 'fotos' -> 0 ->> 'mime' = 'application/pdf';
  -- Otra estancia: sus pendientes, sin fotos.
  assert exists (select from jsonb_array_elements(app.fotos_de_pendientes(pg_temp.k('p2'))) x
                  where x ->> 'pendiente_id' = pg_temp.k('rx2')::text and jsonb_array_length(x -> 'fotos') = 0);
end $$;

-- Otro servicio no ve nada.
select pg_temp.como('00000000-0000-0000-0000-0000000135d2');
do $$ begin assert app.fotos_de_pendientes(pg_temp.k('p1')) = '[]'::jsonb; end $$;
-- Quirófano tampoco (pendientes y adjuntos son de captura).
select pg_temp.como('00000000-0000-0000-0000-0000000135d3');
do $$ begin assert app.fotos_de_pendientes(pg_temp.k('p1')) = '[]'::jsonb; end $$;
reset role;

rollback;
