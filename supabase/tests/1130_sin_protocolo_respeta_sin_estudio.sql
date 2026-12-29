-- Pruebas de 1130: «Sin protocolo prequirúrgico» cancela la radiografía de la lesión que nació del
-- protocolo, pero no la de quien ingresó sin estudio (1129); con «Sí requiere» vuelve lo cancelado
-- sin duplicar la que siguió abierta. Dos unidades: la vecina no ve ni toca nada.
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
    p_ingreso_en => now() - interval '1 day', p_comorbilidades => '{}', p_sin_alergias_conocidas => true,
    p_anticoagulante => false, p_requiere_protocolo => true) ->> 'estancia_id')::uuid
$$;
-- La radiografía de la lesión abierta de una estancia (o null).
create or replace function pg_temp.lesion_abierta(estancia uuid) returns uuid
language sql as $$
  select id from public.pendientes where estancia_id = estancia and tipo = 'rx_lesion' and estado = 'abierto'
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000001130a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000001130a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000001130b1', '00000000-0000-0000-0000-0000001130a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000001130b2', '00000000-0000-0000-0000-0000001130a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000001130b1', '00000000-0000-0000-0000-0000001130a1', 10, '{}'),
  ('00000000-0000-0000-0000-0000001130b2', '00000000-0000-0000-0000-0000001130a2', 10, '{}');
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000001130d' || n)::uuid, true from generate_series(1, 2) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000001130c1', '00000000-0000-0000-0000-0000001130a1', '00000000-0000-0000-0000-0000001130b1', 'residente', 'Residente Prueba A'),
  ('00000000-0000-0000-0000-0000001130c2', '00000000-0000-0000-0000-0000001130a2', '00000000-0000-0000-0000-0000001130b2', 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000001130c1', '00000000-0000-0000-0000-0000001130a1', '00000000-0000-0000-0000-0000001130b1', null, 'R2');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000001130c2', '00000000-0000-0000-0000-0000001130a2', '00000000-0000-0000-0000-0000001130b2', null, 'R2');
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000001130b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000001130b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000001130d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000001130d2', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;

set local role authenticated;
-- La vecina (B): un paciente con protocolo que ingresó sin estudio.
select pg_temp.como('00000000-0000-0000-0000-0000001130d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000001130c2');
do $$
declare p uuid;
begin
  perform pg_temp.guardar('eb', pg_temp.ingresar('Vecino', '1130000009'));
  p := (app.fn_preparar_estudio_de_imagen('rx_lesion', pg_temp.k('eb')) ->> 'pendiente_id')::uuid;
  perform app.fn_cerrar_estudio_de_imagen(p, 'sin_estudio', 'tomando');
  perform pg_temp.guardar('pb', p);
end $$;

select pg_temp.como('00000000-0000-0000-0000-0000001130d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000001130c1');

-- ── 1. «Sin protocolo»: la de «Sin estudio» sigue abierta; la del protocolo se cancela ──
do $$
declare p_sin uuid; p_prot uuid;
begin
  perform pg_temp.guardar('e1', pg_temp.ingresar('Sin estudio', '1130000001'));
  perform pg_temp.guardar('e2', pg_temp.ingresar('Con protocolo', '1130000002'));
  -- Con protocolo la radiografía de la lesión nace sola (0138); al ingresar sin estudio, esa misma
  -- queda abierta con su motivo.
  p_sin := (app.fn_preparar_estudio_de_imagen('rx_lesion', pg_temp.k('e1')) ->> 'pendiente_id')::uuid;
  perform app.fn_cerrar_estudio_de_imagen(p_sin, 'sin_estudio', 'urgencia');
  p_prot := pg_temp.lesion_abierta(pg_temp.k('e2'));
  assert p_prot is not null, 'con protocolo nace la radiografía de la lesión';
  perform pg_temp.guardar('p1', p_sin);
  perform pg_temp.guardar('p2', p_prot);

  perform app.fn_requiere_protocolo(pg_temp.k('e1'), false);
  perform app.fn_requiere_protocolo(pg_temp.k('e2'), false);

  assert (select estado from public.pendientes where id = p_sin) = 'abierto', 'la de «Sin estudio» sigue abierta';
  assert (select datos -> 'sin_estudio' ->> 'motivo' from public.pendientes where id = p_sin) = 'urgencia';
  assert (select estado::text || '|' || cierre_nota from public.pendientes where id = p_prot)
         = 'cancelado|Sin protocolo prequirúrgico', 'la del protocolo se cancela como antes';
  -- El resto del protocolo, cancelado como antes.
  assert not exists (select from public.pendientes where estancia_id = pg_temp.k('e1') and estado = 'abierto'
                       and tipo in ('labs_prequirurgicos', 'ecg', 'rx_torax', 'vpo', 'vpa')),
    'el resto del protocolo se cancela';
  assert not (select requiere_protocolo from public.estancias where id = pg_temp.k('e1'));
end $$;

-- ── 2. «Sí requiere»: vuelve la del protocolo; la de «Sin estudio» no se duplica ────────
do $$
begin
  perform app.fn_requiere_protocolo(pg_temp.k('e1'), true);
  perform app.fn_requiere_protocolo(pg_temp.k('e2'), true);
  assert (select count(*) from public.pendientes
           where estancia_id = pg_temp.k('e1') and tipo = 'rx_lesion' and estado = 'abierto') = 1,
    'una sola radiografía de la lesión abierta (la de «Sin estudio»)';
  assert pg_temp.lesion_abierta(pg_temp.k('e1')) = pg_temp.k('p1');
  assert (select count(*) from public.pendientes
           where estancia_id = pg_temp.k('e2') and tipo = 'rx_lesion' and estado = 'abierto') = 1,
    'la del protocolo vuelve';
end $$;

-- ── 3. La vecina: A no la toca; la suya sigue igual ────────────────────────────────────
do $$
begin
  assert pg_temp.error_de(format('select app.fn_requiere_protocolo(%L, false)', pg_temp.k('eb'))) <> '',
    'A no cambia el protocolo de un paciente de B';
  assert not exists (select from public.pendientes where id = pg_temp.k('pb')), 'A no ve la de B';
end $$;
reset role;
do $$
begin
  assert (select estado from public.pendientes where id = pg_temp.k('pb')) = 'abierto';
  assert (select requiere_protocolo from public.estancias where id = pg_temp.k('eb'));
end $$;

rollback;
