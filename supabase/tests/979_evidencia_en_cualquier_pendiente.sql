-- Pruebas de 0979 (p9): la foto como documento se liga a cualquier pendiente (menos las
-- radiografías, que siguen como estudio) y la nota agregada después vale para cualquier pendiente
-- hecho. Dos unidades: la vecina no liga fotos ni agrega notas a lo de A, ni lo ve.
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
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura') ->> 'estancia_id')::uuid
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000979a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000979a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000979b1', '00000000-0000-0000-0000-0000000979a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000979b2', '00000000-0000-0000-0000-0000000979a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000979b1', '00000000-0000-0000-0000-0000000979a1', 10, '{}'),
  ('00000000-0000-0000-0000-0000000979b2', '00000000-0000-0000-0000-0000000979a2', 10, '{}');
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000979d' || n)::uuid, true from generate_series(1, 2) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000979c1', '00000000-0000-0000-0000-0000000979a1', '00000000-0000-0000-0000-0000000979b1', 'residente', 'Residente Prueba A'),
  ('00000000-0000-0000-0000-0000000979c2', '00000000-0000-0000-0000-0000000979a2', '00000000-0000-0000-0000-0000000979b2', 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000979c1', '00000000-0000-0000-0000-0000000979a1', '00000000-0000-0000-0000-0000000979b1', null, 'R2');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000979c2', '00000000-0000-0000-0000-0000000979a2', '00000000-0000-0000-0000-0000000979b2', null, 'R2');
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000979b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000979b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000979d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000979d2', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;

-- ── 0. Qué se liga como qué ─────────────────────────────────────────────────────
do $$
begin
  assert app.pendientes_con_foto('estudio') = array['rx_lesion', 'rx_torax', 'rx_control']::public.tipo_pendiente[];
  assert app.pendientes_con_foto('documento')
         @> array['otro', 'labs_prequirurgicos', 'interconsulta', 'vpa', 'curacion', 'transfundir']::public.tipo_pendiente[];
  assert not app.pendientes_con_foto('documento') && array['rx_lesion', 'rx_torax', 'rx_control']::public.tipo_pendiente[];
  assert app.pendientes_con_foto('cartilla') = '{}';
  assert has_function_privilege('authenticated', 'app.fn_agregar_resultado_pendiente(uuid, text, uuid)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_agregar_resultado_pendiente(uuid, text, uuid)', 'EXECUTE');
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000979d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000979c2');
select pg_temp.como('00000000-0000-0000-0000-0000000979d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000979c1');

-- ── 1. En A: foto de evidencia en cualquier pendiente y nota después ──────────────
do $$
declare r jsonb; j public.adjuntos; labs uuid; manual uuid;
begin
  perform pg_temp.guardar('e', pg_temp.ingresar('Uno', '9790000001'));
  labs := (app.fn_crear_pendiente(pg_temp.k('e'), 'labs_prequirurgicos')).id;
  manual := (app.fn_crear_pendiente(pg_temp.k('e'), 'otro', 'Hablar con la familia')).id;
  perform pg_temp.guardar('labs', labs);
  perform pg_temp.guardar('manual', manual);
  perform pg_temp.guardar('rx', (app.fn_crear_pendiente(pg_temp.k('e'), 'rx_control')).id);

  -- Abierto: la foto se liga como documento.
  r := app.fn_reservar_adjunto(pg_temp.k('e'), 'documento', 'application/pdf', 200000,
                               p_titulo => 'Evidencia: Laboratorios', p_paginas => 3, p_pendiente => labs);
  select * into j from public.adjuntos where id = (r ->> 'adjunto_id')::uuid;
  assert j.pendiente_id = labs and j.tipo = 'documento' and j.paginas = 3, j::text;

  -- Hecho con un toque; después, la foto y la nota.
  perform app.fn_resolver_pendiente(manual);
  r := app.fn_reservar_adjunto(pg_temp.k('e'), 'documento', 'application/pdf', 100000,
                               p_titulo => 'Evidencia: Hablar con la familia', p_pendiente => manual);
  assert (select pendiente_id from public.adjuntos where id = (r ->> 'adjunto_id')::uuid) = manual;
  r := app.fn_agregar_resultado_pendiente(manual, '  Se habló con la hija  ', null);
  assert r -> 'agregado' ->> 'texto' = 'Se habló con la hija', r::text;
  assert (select cierre_nota from public.pendientes where id = manual) is null, 'el cierre no se reescribe';

  -- Las radiografías siguen como estudio, no como documento.
  assert pg_temp.error_de(format($q$select app.fn_reservar_adjunto('%s', 'documento', 'application/pdf', 1000, p_titulo => 'X', p_pendiente => '%s')$q$,
                                 pg_temp.k('e'), pg_temp.k('rx'))) like '22023:%';
  -- Abierto o «No aplica»: sin nota agregada.
  assert pg_temp.error_de(format('select app.fn_agregar_resultado_pendiente(%L, %L)', labs, 'x')) like 'P0001:%';
  perform app.fn_decidir_pendiente(labs, 'no_aplica', 'Ya no se requiere');
  assert pg_temp.error_de(format('select app.fn_agregar_resultado_pendiente(%L, %L)', labs, 'x')) like 'P0001:%';
  assert pg_temp.error_de(format('select app.fn_agregar_resultado_pendiente(%L, %L)', manual, '   ')) like '22023:%';
end $$;

-- ── 2. La vecina (B) no ve ni toca nada de A ────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000979d2');
do $$
declare b uuid; propio uuid;
begin
  assert not exists (select from public.pendientes where estancia_id = pg_temp.k('e'));
  assert not exists (select from public.adjuntos where estancia_id = pg_temp.k('e'));
  assert not exists (select from public.pendiente_resultados_agregados);
  assert pg_temp.error_de(format('select app.fn_agregar_resultado_pendiente(%L, %L)', pg_temp.k('manual'), 'Ajeno'))
         like 'P0002:%';
  -- Ni una foto en el internamiento de A (no lo encuentra en su servicio).
  perform pg_temp.error_de(format($q$select app.fn_reservar_adjunto('%s', 'documento', 'application/pdf', 1000, p_titulo => 'X', p_pendiente => '%s')$q$,
                                  pg_temp.k('e'), pg_temp.k('manual')));
  -- En su propio piso rige lo mismo.
  b := pg_temp.ingresar('Vecino', '9790000099');
  propio := (app.fn_crear_pendiente(b, 'curacion')).id;
  perform app.fn_reservar_adjunto(b, 'documento', 'application/pdf', 1000, p_titulo => 'Evidencia', p_pendiente => propio);
  -- Una foto de B no se liga a un pendiente de A.
  assert pg_temp.error_de(format($q$select app.fn_reservar_adjunto('%s', 'documento', 'application/pdf', 1000, p_titulo => 'X', p_pendiente => '%s')$q$,
                                 b, pg_temp.k('manual'))) like '22023:%';
  perform app.fn_resolver_pendiente(propio);
  perform app.fn_agregar_resultado_pendiente(propio, 'Herida limpia', null);
  assert (select count(*) from public.pendiente_resultados_agregados) = 1;
end $$;
reset role;
do $$
begin
  -- En A nada cambió por la vecina.
  assert (select count(*) from public.pendiente_resultados_agregados
           where servicio_id = '00000000-0000-0000-0000-0000000979b1') = 1;
  assert (select count(*) from public.adjuntos
           where servicio_id = '00000000-0000-0000-0000-0000000979b1' and pendiente_id is not null) = 2;
  assert not exists (select from public.adjuntos
                      where servicio_id = '00000000-0000-0000-0000-0000000979b1'
                        and creado_por = '00000000-0000-0000-0000-0000000979c2');
end $$;

rollback;
