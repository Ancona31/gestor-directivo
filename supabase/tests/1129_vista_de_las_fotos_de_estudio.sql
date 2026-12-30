-- Pruebas de 1129: la foto del estudio de imagen con su vista (AP, lateral, corte), el pendiente al
-- que se liga (lesión con o sin protocolo; resultado de la cirugía) y cómo queda: con fotos (una
-- proyección basta), sin estudio (abierto, con motivo), no aplica o en espera. Dos unidades: la
-- vecina no ve ni toca nada.
begin;
\ir lib/computadora_del_piso.sql
set constraints all immediate;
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
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura de prueba',
    p_requiere_protocolo => false) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.subir(archivo uuid) returns void
language sql as $$
  insert into storage.objects (bucket_id, name, owner, metadata)
  select a.bucket, a.ruta, auth.uid(), jsonb_build_object('size', a.bytes, 'mimetype', a.mime)
    from public.archivos a where a.id = archivo
$$;
-- Reserva y sube una foto de estudio con su vista; devuelve el adjunto.
create or replace function pg_temp.foto(estancia uuid, pendiente uuid, modalidad public.modalidad_estudio, vista text)
returns uuid language plpgsql as $$
declare r jsonb;
begin
  r := app.fn_reservar_adjunto(estancia, 'estudio', 'image/jpeg', 50000, p_modalidad => modalidad,
                               p_pendiente => pendiente, p_vista => vista);
  perform pg_temp.subir((r ->> 'archivo_id')::uuid);
  return (r ->> 'adjunto_id')::uuid;
end $$;

-- Confirma (como lo hace el servidor tras la subida) las fotos subidas y aún sin confirmar; vuelve a la sesión de A.
create or replace function pg_temp.confirmar() returns void
language sql as $$
  select count(app.fn_confirmar_archivo(a.id, sha256(convert_to(a.id::text, 'UTF8'))))
    from public.archivos a join public.adjuntos j on j.archivo_id = a.id
   where a.subido_en is null and j.vista is not null
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000001129a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000001129a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000001129b1', '00000000-0000-0000-0000-0000001129a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000001129b2', '00000000-0000-0000-0000-0000001129a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000001129b1', '00000000-0000-0000-0000-0000001129a1', 10, '{}'),
  ('00000000-0000-0000-0000-0000001129b2', '00000000-0000-0000-0000-0000001129a2', 10, '{}');
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000001129d' || n)::uuid, true from generate_series(1, 2) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000001129c1', '00000000-0000-0000-0000-0000001129a1', '00000000-0000-0000-0000-0000001129b1', 'residente', 'Residente Prueba A'),
  ('00000000-0000-0000-0000-0000001129c2', '00000000-0000-0000-0000-0000001129a2', '00000000-0000-0000-0000-0000001129b2', 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000001129c1', '00000000-0000-0000-0000-0000001129a1', '00000000-0000-0000-0000-0000001129b1', null, 'R2');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000001129c2', '00000000-0000-0000-0000-0000001129a2', '00000000-0000-0000-0000-0000001129b2', null, 'R2');
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000001129b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000001129b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000001129d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000001129d2', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;

do $$
begin
  assert has_function_privilege('authenticated', 'app.fn_preparar_estudio_de_imagen(public.tipo_pendiente, uuid, uuid)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_preparar_estudio_de_imagen(public.tipo_pendiente, uuid, uuid)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fn_cerrar_estudio_de_imagen(uuid, text, text, text)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_cerrar_estudio_de_imagen(uuid, text, text, text)', 'EXECUTE');
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000001129d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000001129c2');
select pg_temp.guardar('eb', pg_temp.ingresar('Vecino', '1129000009'));
select pg_temp.como('00000000-0000-0000-0000-0000001129d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000001129c1');

-- ── 1. Lesión sin protocolo: AP y lateral, y cierra con fotos ─────────────────────
do $$
declare r jsonb; p uuid; a uuid; j jsonb;
begin
  perform pg_temp.guardar('e1', pg_temp.ingresar('Uno', '1129000001'));
  assert not exists (select from public.pendientes where estancia_id = pg_temp.k('e1') and tipo = 'rx_lesion'),
    'sin protocolo no nace sola';
  r := app.fn_preparar_estudio_de_imagen('rx_lesion', pg_temp.k('e1'));
  p := (r ->> 'pendiente_id')::uuid;
  assert r ->> 'estado' = 'abierto' and r ->> 'momento' = 'lesion', r::text;
  -- Repetir no crea otro.
  assert (app.fn_preparar_estudio_de_imagen('rx_lesion', pg_temp.k('e1')) ->> 'pendiente_id')::uuid = p;
  perform pg_temp.guardar('p1', p);

  -- Sin foto no se cierra con fotos.
  assert pg_temp.error_de(format('select app.fn_cerrar_estudio_de_imagen(%L, %L)', p, 'fotos')) like 'P0001:%';

  a := pg_temp.foto(pg_temp.k('e1'), p, 'rx', 'ap');
  perform pg_temp.foto(pg_temp.k('e1'), p, 'rx', 'lateral');
  assert (select vista from public.adjuntos where id = a) = 'ap';
  -- Vistas incoherentes o fuera de la radiografía.
  assert pg_temp.error_de(format($q$select app.fn_reservar_adjunto(%L, 'estudio', 'image/jpeg', 1000, p_modalidad => 'tac', p_pendiente => %L, p_vista => 'ap')$q$,
                                 pg_temp.k('e1'), p)) like '22023:%';
  assert pg_temp.error_de(format($q$select app.fn_reservar_adjunto(%L, 'estudio', 'image/jpeg', 1000, p_modalidad => 'rx', p_pendiente => %L, p_vista => 'corte')$q$,
                                 pg_temp.k('e1'), p)) like '22023:%';
  assert pg_temp.error_de(format($q$select app.fn_reservar_adjunto(%L, 'estudio', 'image/jpeg', 1000, p_modalidad => 'rx', p_vista => 'ap')$q$,
                                 pg_temp.k('e1'))) like '22023:%';
  assert pg_temp.error_de(format($q$select app.fn_reservar_adjunto(%L, 'estudio', 'image/jpeg', 1000, p_modalidad => 'rx', p_pendiente => %L, p_vista => 'oblicua')$q$,
                                 pg_temp.k('e1'), p)) like '22023:%';
  perform pg_temp.guardar('a1', a);
end $$;
reset role;
select pg_temp.confirmar();
set local role authenticated;
do $$
declare r jsonb; p uuid := pg_temp.k('p1'); a uuid := pg_temp.k('a1'); j jsonb;
begin
  -- La identidad (vista) no cambia.
  reset role;
  assert pg_temp.error_de(format($q$update public.adjuntos set vista = 'lateral' where id = %L$q$, a)) like 'P0001:%';
  set local role authenticated;

  r := app.fn_cerrar_estudio_de_imagen(p, 'fotos');
  assert r ->> 'estado' = 'resuelto' and r ->> 'nota' = 'Con foto: Rx AP y lateral', r::text;
  -- Doble toque: lo que había.
  assert (app.fn_cerrar_estudio_de_imagen(p, 'fotos') ->> 'repetido')::boolean;

  -- Lo que lee la tarjeta: vista y momento.
  select app.adjunto_json(x, f) into j from public.adjuntos x join public.archivos f on f.id = x.archivo_id where x.id = a;
  assert j ->> 'vista' = 'ap' and j ->> 'momento' = 'lesion' and j ->> 'pendiente_tipo' = 'rx_lesion', j::text;

  -- Agregar después (la lateral que faltó, otra toma): al pendiente ya hecho.
  perform pg_temp.foto(pg_temp.k('e1'), p, 'rx', 'lateral');
  assert (select count(*) from public.adjuntos where pendiente_id = p) = 3;
end $$;

-- ── 2. Una sola proyección y cortes de TAC ───────────────────────────────────────
do $$
declare r jsonb; p uuid;
begin
  perform pg_temp.guardar('e2', pg_temp.ingresar('Dos', '1129000002'));
  p := (app.fn_preparar_estudio_de_imagen('rx_lesion', pg_temp.k('e2')) ->> 'pendiente_id')::uuid;
  perform pg_temp.foto(pg_temp.k('e2'), p, 'rx', 'ap');
  perform pg_temp.foto(pg_temp.k('e2'), p, 'tac', 'corte');
  perform pg_temp.foto(pg_temp.k('e2'), p, 'tac', 'corte');
  perform pg_temp.guardar('p2', p);
end $$;
reset role;
select pg_temp.confirmar();
set local role authenticated;
do $$
declare r jsonb; p uuid := pg_temp.k('p2');
begin
  r := app.fn_cerrar_estudio_de_imagen(p, 'fotos');
  assert r ->> 'estado' = 'resuelto' and r ->> 'nota' = 'Con foto: Rx AP · TAC, 2 cortes', r::text;
  -- Cerrado el de la lesión, preparar da uno nuevo (otra lesión, otro estudio) sin chocar de clave.
  r := app.fn_preparar_estudio_de_imagen('rx_lesion', pg_temp.k('e2'));
  assert (r ->> 'pendiente_id')::uuid <> p and r ->> 'estado' = 'abierto', r::text;
  assert (select regla_clave from public.pendientes where id = (r ->> 'pendiente_id')::uuid) = 'rx_lesion_1';
end $$;

-- ── 3. Sin estudio (queda abierto con motivo) y no aplica ─────────────────────────
do $$
declare r jsonb; p uuid;
begin
  perform pg_temp.guardar('e3', pg_temp.ingresar('Tres', '1129000003'));
  p := (app.fn_preparar_estudio_de_imagen('rx_lesion', pg_temp.k('e3')) ->> 'pendiente_id')::uuid;
  assert pg_temp.error_de(format('select app.fn_cerrar_estudio_de_imagen(%L, %L)', p, 'sin_estudio')) like '22023:%';
  assert pg_temp.error_de(format('select app.fn_cerrar_estudio_de_imagen(%L, %L, %L)', p, 'sin_estudio', 'otro')) like '22023:%';
  assert pg_temp.error_de(format('select app.fn_cerrar_estudio_de_imagen(%L, %L)', p, 'en_espera')) like '22023:%';
  r := app.fn_cerrar_estudio_de_imagen(p, 'sin_estudio', 'otro', '  Se fue la luz   en rayos X ');
  assert r ->> 'estado' = 'abierto', r::text;
  assert (select datos -> 'sin_estudio' ->> 'texto' from public.pendientes where id = p) = 'Se fue la luz en rayos X';
  assert (select datos -> 'sin_estudio' ->> 'motivo' from public.pendientes where id = p) = 'otro';

  perform pg_temp.guardar('e4', pg_temp.ingresar('Cuatro', '1129000004'));
  p := (app.fn_preparar_estudio_de_imagen('rx_lesion', pg_temp.k('e4')) ->> 'pendiente_id')::uuid;
  r := app.fn_cerrar_estudio_de_imagen(p, 'no_aplica');
  assert r ->> 'estado' = 'cancelado', r::text;
  assert (select cierre_decision from public.pendientes where id = p) = 'no_aplica';
end $$;

-- ── 4. Resultado de la cirugía: el rx_control que nació al operar ─────────────────
reset role;
create or replace function pg_temp.operar(estancia uuid) returns uuid
language sql as $$
  insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, solicitante_id, estado,
                               diagnostico_cie10, cerrada_por, entrada_quirofano, salida_quirofano, sangrado_ml)
  select e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', '00000000-0000-0000-0000-0000001129c1', 'realizada',
         'S72.0', '00000000-0000-0000-0000-0000001129c1', now() - interval '2 hours', now() - interval '1 hour', 50
    from public.estancias e where e.id = estancia
  returning id
$$;
grant execute on all functions in schema pg_temp to public;
select pg_temp.guardar('c5', pg_temp.operar(pg_temp.k('e1')));
select pg_temp.guardar('c6', pg_temp.operar(pg_temp.k('e2')));
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000001129d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000001129c1');

do $$
declare r jsonb; p uuid; a uuid; j jsonb;
begin
  r := app.fn_preparar_estudio_de_imagen('rx_control', p_cirugia => pg_temp.k('c5'));
  p := (r ->> 'pendiente_id')::uuid;
  assert r ->> 'momento' = 'resultado' and (r ->> 'estancia_id')::uuid = pg_temp.k('e1'), r::text;
  assert (select regla_clave from public.pendientes where id = p) = 'rxc_' || replace(pg_temp.k('c5')::text, '-', ''),
    'es el que nació al operar';
  a := pg_temp.foto(pg_temp.k('e1'), p, 'rx', 'ap');
  assert (select cirugia_id from public.adjuntos where id = a) = pg_temp.k('c5');
  perform pg_temp.guardar('a5', a);
  perform pg_temp.guardar('p5', p);
end $$;
reset role;
select pg_temp.confirmar();
set local role authenticated;
do $$
declare r jsonb; p uuid := pg_temp.k('p5'); a uuid := pg_temp.k('a5'); j jsonb;
begin
  select app.adjunto_json(x, f) into j from public.adjuntos x join public.archivos f on f.id = x.archivo_id where x.id = a;
  assert j ->> 'momento' = 'resultado' and (j ->> 'cirugia_id')::uuid = pg_temp.k('c5'), j::text;
  -- Una proyección basta.
  assert app.fn_cerrar_estudio_de_imagen(p, 'fotos') ->> 'nota' = 'Con foto: Rx AP';

  -- En espera: queda abierto.
  p := (app.fn_preparar_estudio_de_imagen('rx_control', pg_temp.k('e2'), pg_temp.k('c6')) ->> 'pendiente_id')::uuid;
  r := app.fn_cerrar_estudio_de_imagen(p, 'en_espera');
  assert r ->> 'estado' = 'abierto' and (select datos ? 'en_espera' from public.pendientes where id = p), r::text;
  -- La cirugía es de otro internamiento.
  assert pg_temp.error_de(format('select app.fn_preparar_estudio_de_imagen(%L, %L, %L)', 'rx_control', pg_temp.k('e3'), pg_temp.k('c6')))
         like '22023:%';
  -- Resultado sin cirugía registrada (posquirúrgico de urgencia): uno nuevo, marcado.
  r := app.fn_preparar_estudio_de_imagen('rx_control', pg_temp.k('e3'));
  assert r ->> 'momento' = 'resultado', r::text;
  r := app.fn_cerrar_estudio_de_imagen((r ->> 'pendiente_id')::uuid, 'no_aplica');
  assert r ->> 'estado' = 'cancelado', r::text;
  -- Un rx_control escrito a mano es de control, no resultado.
  p := (app.fn_crear_pendiente(pg_temp.k('e4'), 'rx_control')).id;
  assert app.momento_de_estudio((select x from public.pendientes x where x.id = p)) = 'control';
end $$;

-- ── 5. La vecina (B) no ve ni toca nada de A ────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000001129d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000001129c2');
do $$
begin
  assert not exists (select from public.adjuntos where estancia_id = pg_temp.k('e1'));
  assert not exists (select from public.pendientes where estancia_id = pg_temp.k('e3'));
  assert pg_temp.error_de(format('select app.fn_preparar_estudio_de_imagen(%L, %L)', 'rx_lesion', pg_temp.k('e3')))
         like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_preparar_estudio_de_imagen(%L, p_cirugia => %L)', 'rx_control', pg_temp.k('c6')))
         like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_cerrar_estudio_de_imagen(%L, %L, %L)', pg_temp.k('p1'), 'no_aplica', null))
         like 'P0002:%';
  -- Ni una foto en el internamiento de A, ni ligada a su pendiente desde el propio.
  assert pg_temp.error_de(format($q$select app.fn_reservar_adjunto(%L, 'estudio', 'image/jpeg', 1000, p_modalidad => 'rx', p_pendiente => %L, p_vista => 'ap')$q$,
                                 pg_temp.k('e1'), pg_temp.k('p1'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_reservar_adjunto(%L, 'estudio', 'image/jpeg', 1000, p_modalidad => 'rx', p_pendiente => %L, p_vista => 'ap')$q$,
                                 pg_temp.k('eb'), pg_temp.k('p1'))) like '22023:%';
  -- Lo suyo sí.
  assert (app.fn_preparar_estudio_de_imagen('rx_lesion', pg_temp.k('eb')) ->> 'estado') = 'abierto';
end $$;
reset role;

-- La A sigue intacta.
do $$
begin
  assert (select estado from public.pendientes where id = pg_temp.k('p1')) = 'resuelto';
  assert (select count(*) from public.adjuntos where pendiente_id = pg_temp.k('p1')) = 3;
end $$;

rollback;
