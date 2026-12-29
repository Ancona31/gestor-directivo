-- Pruebas de la ronda de correcciones del ingreso (2 dic; 0300 y lo que el embudo manda a la base):
--  · punto 20: laboratorios de consulta externa de tres meses o más se aceptan (batería y
--    personalizados); solo se rechaza lo futuro y lo de más de dos años antes del ingreso;
--  · punto 21: «ya tiene radiografía de la lesión» al ingresar cierra su pendiente (p_protocolo);
--  · punto 25: «Pedir Hb posquirúrgica» deja el pendiente con lo que se pidió (descripción y datos).
-- Dos unidades: la vecina no ve ni toca nada. Independiente de la hora: todo es relativo a now().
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
create or replace function pg_temp.ingresar(nombre text, nss text, via text default 'urgencias') returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => via::public.via_ingreso, p_nss => nss, p_agregado => '1M1970OR',
    p_diagnostico_texto => 'Fractura de prueba') ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.abierto(n text, t text) returns boolean
language sql as $$
  select exists (select from public.pendientes p
                  where p.estancia_id = pg_temp.k(n) and p.tipo::text = t and p.estado = 'abierto')
$$;

-- ── Datos: dos unidades, un residente en cada una ──────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000300a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000300a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000300b1', '00000000-0000-0000-0000-0000000300a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000300b2', '00000000-0000-0000-0000-0000000300a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000300b1', '00000000-0000-0000-0000-0000000300a1', 10, '{}'),
  ('00000000-0000-0000-0000-0000000300b2', '00000000-0000-0000-0000-0000000300a2', 10, '{}');
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000300d' || n)::uuid, true from generate_series(1, 2) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000300c1', '00000000-0000-0000-0000-0000000300a1', '00000000-0000-0000-0000-0000000300b1', 'residente', 'Residente Prueba A'),
  ('00000000-0000-0000-0000-0000000300c2', '00000000-0000-0000-0000-0000000300a2', '00000000-0000-0000-0000-0000000300b2', 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000300c1', '00000000-0000-0000-0000-0000000300a1', '00000000-0000-0000-0000-0000000300b1', null, 'R2');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000300c2', '00000000-0000-0000-0000-0000000300a2', '00000000-0000-0000-0000-0000000300b2', null, 'R2');
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000300b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000300b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000300d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000300d2', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

-- Las funciones que se reemplazan conservan sus privilegios (internas, sin ejecución directa).
do $$
begin
  assert not has_function_privilege('authenticated', 'app.censo_validar_toma(timestamptz, timestamptz)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.censo_validar_toma(timestamptz, timestamptz)', 'EXECUTE');
  assert not has_function_privilege('anon',
    'app.lab_personalizado_validar(text, text, text, timestamptz, timestamptz)', 'EXECUTE');
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000300d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000300c2');
select pg_temp.como('00000000-0000-0000-0000-0000000300d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000300c1');

-- ── Punto 20: laboratorios de consulta externa de meses atrás ──────────────────
do $$
declare r jsonb;
begin
  perform pg_temp.guardar('ce', pg_temp.ingresar('Consulta', '3000000001', 'consulta_externa'));
  -- Tres meses antes: se acepta (antes: «no corresponde a este internamiento»).
  r := app.fn_capturar_bateria(pg_temp.k('ce'), now() - interval '92 days', gen_random_uuid(),
         p_fijos => '{"hb": 13.2, "tp_seg": 12, "plaquetas": 250000}',
         p_otros => '[{"nombre": "VSG", "valor": "18"}]');
  perform pg_temp.guardar('b_ce', (r ->> 'bateria_id')::uuid);
  assert (select tomado_en < now() - interval '91 days' from public.baterias_laboratorio
           where id = pg_temp.k('b_ce')), 'la fecha elegida se guarda tal cual';
  -- Casi dos años: también.
  perform app.fn_capturar_bateria(pg_temp.k('ce'), now() - interval '700 days', gen_random_uuid(),
            p_fijos => '{"glucosa": 98}');
  -- Personalizado suelto de hace 100 días: se acepta.
  perform app.fn_agregar_laboratorio(pg_temp.k('ce'), 'Ferritina', '120', p_tomado_en => now() - interval '100 days');
  -- Más de dos años antes del ingreso o en el futuro: no.
  assert pg_temp.error_de(format($q$select app.fn_capturar_bateria(%L, now() - interval '731 days', gen_random_uuid(), '{"hb": 9}')$q$,
                                 pg_temp.k('ce'))) like '22023:%dos años%';
  assert pg_temp.error_de(format($q$select app.fn_agregar_laboratorio(%L, 'Lactato', '2', p_tomado_en => now() - interval '731 days')$q$,
                                 pg_temp.k('ce'))) like '22023:%dos años%';
  assert pg_temp.error_de(format($q$select app.fn_capturar_bateria(%L, now() + interval '1 hour', gen_random_uuid(), '{"hb": 9}')$q$,
                                 pg_temp.k('ce'))) like '22023:%futura%';
end $$;

-- ── Punto 21: «ya tiene radiografía de la lesión» la cierra al ingresar ────────
do $$
begin
  perform pg_temp.guardar('rx', pg_temp.ingresar('ConRx', '3000000002'));
  perform pg_temp.guardar('sin', pg_temp.ingresar('SinRx', '3000000003'));
  assert pg_temp.abierto('rx', 'rx_lesion') and pg_temp.abierto('sin', 'rx_lesion'), 'urgencias: nace con protocolo';
  -- Lo que manda el embudo cuando se marca «Radiografía» de la lesión (planDeIngreso).
  perform app.fn_completar_ingreso(pg_temp.k('rx'), p_protocolo => array['rx_lesion']);
  assert not pg_temp.abierto('rx', 'rx_lesion'), 'marcada en el embudo: ya no queda pendiente';
  assert exists (select from public.pendientes p
                  where p.estancia_id = pg_temp.k('rx') and p.tipo = 'rx_lesion' and p.estado = 'resuelto'),
         'queda resuelta, no borrada';
  assert pg_temp.abierto('rx', 'ecg') and pg_temp.abierto('rx', 'rx_torax'), 'lo demás del protocolo sigue';
  -- Sin marcarla, sigue abierta.
  perform app.fn_completar_ingreso(pg_temp.k('sin'), p_protocolo => array['ecg']);
  assert pg_temp.abierto('sin', 'rx_lesion');
end $$;

-- ── Punto 25: «Pedir Hb posquirúrgica» con lo que se pidió ─────────────────────
do $$
declare p public.pendientes;
begin
  perform pg_temp.guardar('pq', pg_temp.ingresar('Operado', '3000000004', 'posquirurgico'));
  p := app.fn_crear_pendiente(pg_temp.k('pq'), 'hb_posquirurgica',
         'biometría hemática, química sanguínea y electrolitos',
         '{"pedido": ["Biometría hemática", "Química sanguínea", "Electrolitos"]}');
  perform pg_temp.guardar('p_hb', p.id);
  assert p.estado = 'abierto' and p.descripcion = 'biometría hemática, química sanguínea y electrolitos', p::text;
  assert p.datos -> 'pedido' = '["Biometría hemática", "Química sanguínea", "Electrolitos"]'::jsonb, 'qué se pidió';
  assert p.creado_en is not null and p.creado_por = '00000000-0000-0000-0000-0000000300c1', 'cuándo y quién';
  -- Repetir (reintento) no duplica.
  perform app.fn_crear_pendiente(pg_temp.k('pq'), 'hb_posquirurgica', 'biometría hemática');
  assert (select count(*) from public.pendientes x
           where x.estancia_id = pg_temp.k('pq') and x.tipo = 'hb_posquirurgica') = 1;
end $$;

-- ── La unidad vecina no ve ni toca nada ────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000300d2');
do $$
begin
  assert (select count(*) from public.estancias where id in (pg_temp.k('ce'), pg_temp.k('rx'), pg_temp.k('pq'))) = 0;
  assert (select count(*) from public.baterias_laboratorio where id = pg_temp.k('b_ce')) = 0;
  assert (select count(*) from public.laboratorios_personalizados) = 0;
  assert (select count(*) from public.pendientes where id = pg_temp.k('p_hb')) = 0;
  assert pg_temp.error_de(format($q$select app.fn_capturar_bateria(%L, now() - interval '90 days', gen_random_uuid(), '{"hb": 9}')$q$,
                                 pg_temp.k('ce'))) not like '%dos años%', 'la vecina no captura en la estancia ajena';
  assert pg_temp.error_de(format($q$select app.fn_crear_pendiente(%L, 'hb_posquirurgica', 'biometría hemática')$q$,
                                 pg_temp.k('pq'))) is not null;
  assert pg_temp.error_de(format($q$select app.fn_completar_ingreso(%L, p_protocolo => array['rx_lesion'])$q$,
                                 pg_temp.k('sin'))) is not null;
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000300d1');
do $$
begin
  assert pg_temp.abierto('sin', 'rx_lesion'), 'la vecina no cerró nada';
  assert (select count(*) from public.pendientes where id = pg_temp.k('p_hb') and estado = 'abierto') = 1;
end $$;
reset role;

rollback;
