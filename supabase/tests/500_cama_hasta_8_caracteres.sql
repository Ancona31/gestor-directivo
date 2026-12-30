-- Pruebas de 0500: la cama escrita admite hasta 8 caracteres.
--  · Ingreso, cambio de cama y catálogo: 8 caracteres (aun «WWWWWWWW») sí; 9 o más, no, con un
--    mensaje para la persona (22023, hint cama_larga). Los espacios de las orillas no cuentan.
--  · Lo que ya existía más largo se conserva: se lee, el paciente se actualiza y se cambia de
--    cama; solo no se vuelve a escribir.
--  · Dónde espera cama: «otro» hasta 12; el detalle de urgencias o recuperación, hasta 20.
-- Dos unidades: la vecina no ve ni toca nada (y la regla vale igual para ella).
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
create or replace function pg_temp.ingresar(nombre text, nss text, cama text default null) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura',
    p_cama => cama, p_requiere_protocolo => false, p_ingreso_en => now() - interval '2 hours',
    p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false) ->> 'estancia_id')::uuid
$$;

insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000500a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000500a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000500b1', '00000000-0000-0000-0000-0000000500a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000500b2', '00000000-0000-0000-0000-0000000500a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000500b1', '00000000-0000-0000-0000-0000000500a1', 4, '{}'),
  ('00000000-0000-0000-0000-0000000500b2', '00000000-0000-0000-0000-0000000500a2', 4, '{}');
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000500d' || n)::uuid, true from generate_series(1, 2) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000500c1', '00000000-0000-0000-0000-0000000500a1', '00000000-0000-0000-0000-0000000500b1', 'residente', 'Residente Prueba A'),
  ('00000000-0000-0000-0000-0000000500c2', '00000000-0000-0000-0000-0000000500a2', '00000000-0000-0000-0000-0000000500b2', 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000500c1', '00000000-0000-0000-0000-0000000500a1', '00000000-0000-0000-0000-0000000500b1', null, 'R2'),
  ('00000000-0000-0000-0000-0000000500c2', '00000000-0000-0000-0000-0000000500a2', '00000000-0000-0000-0000-0000000500b2', null, 'R2');
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000500b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000500b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000500d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000500d2', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;

-- ── 0. Los disparadores existen y nadie llama sus funciones ─────────────────────
do $$
begin
  assert exists (select from pg_trigger where tgrelid = 'public.estancias'::regclass and tgname = 'cama_hasta_8');
  assert exists (select from pg_trigger where tgrelid = 'public.camas'::regclass and tgname = 'cama_hasta_8');
  assert exists (select from pg_trigger where tgrelid = 'public.esperas_de_cama'::regclass and tgname = 'detalle_corto');
  assert not has_function_privilege('authenticated', 'app.validar_largo_cama()', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.validar_largo_detalle_espera()', 'EXECUTE');
end $$;

-- ── 1. Catálogo: 8 sí, 9 no (el jefe lo da de alta; aquí, directo) ─────────────────
do $$
begin
  insert into public.camas (unidad_id, servicio_id, identificador, orden)
    values ('00000000-0000-0000-0000-0000000500a1', '00000000-0000-0000-0000-0000000500b1', 'WWWWWWWW', 1),
           ('00000000-0000-0000-0000-0000000500a1', '00000000-0000-0000-0000-0000000500b1', '101', 2);
  assert pg_temp.error_de($q$insert into public.camas (unidad_id, servicio_id, identificador, orden)
    values ('00000000-0000-0000-0000-0000000500a1', '00000000-0000-0000-0000-0000000500b1', 'AISLADO-3', 3)$q$)
    like '22023:%hasta 8 caracteres%AISLADO-3%9%';
  assert pg_temp.error_de($q$update public.camas set identificador = 'CAMA LARGA' where identificador = '101'
    and servicio_id = '00000000-0000-0000-0000-0000000500b1'$q$) like '22023:%hasta 8%';
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000500d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000500c1');

-- ── 2. Ingreso y cambio de cama ───────────────────────────────────────────────────
do $$
declare r jsonb;
begin
  perform pg_temp.guardar('w', pg_temp.ingresar('Ancha', '5000000001', 'WWWWWWWW'));
  assert (select cama from public.estancias where id = pg_temp.k('w')) = 'WWWWWWWW';
  -- Los espacios de las orillas no cuentan (la función los quita).
  perform pg_temp.guardar('a', pg_temp.ingresar('Aislado', '5000000002', '  AISLADO3  '));
  assert (select cama from public.estancias where id = pg_temp.k('a')) = 'AISLADO3';
  assert pg_temp.error_de($q$select pg_temp.ingresar('Larga', '5000000003', 'Aislado de tercer piso')$q$)
    like '22023:%La cama admite hasta 8 caracteres%';
  assert pg_temp.error_de(format($q$select app.fn_cambiar_cama(%L, 'AISLADO-3B')$q$, pg_temp.k('a')))
    like '22023:%hasta 8%';
  r := app.fn_cambiar_cama(pg_temp.k('a'), 'AISLADO4');
  assert r ->> 'cama' = 'AISLADO4', r::text;
end $$;

-- ── 3. Lo de antes se conserva: se lee, se actualiza y se cambia de cama ───────────
reset role;
alter table public.estancias disable trigger cama_hasta_8;
update public.estancias set cama = 'AISLADO TERCER PISO' where id = pg_temp.k('w');
alter table public.estancias enable trigger cama_hasta_8;
set local role authenticated;
do $$
declare r jsonb;
begin
  assert (select cama from public.estancias where id = pg_temp.k('w')) = 'AISLADO TERCER PISO';
  -- Cualquier otra cosa del paciente se guarda (el valor viejo no se vuelve a escribir).
  perform app.fn_marcar_grave(pg_temp.k('w'), true, 'Prueba');
  assert (select grave from public.estancias where id = pg_temp.k('w'));
  -- Y se puede mover a una cama corta.
  r := app.fn_cambiar_cama(pg_temp.k('w'), '101');
  assert r ->> 'cama' = '101', r::text;
end $$;

-- ── 4. Dónde espera cama: «otro» hasta 12; detalle de urgencias hasta 20 ────────────
do $$
declare f jsonb;
begin
  perform pg_temp.guardar('e', pg_temp.ingresar('Espera', '5000000004'));
  f := app.fn_espera_cama(pg_temp.k('e'), 'Hemodinamia2', p_lugar => 'otro');
  assert f ->> 'detalle' = 'Hemodinamia2', f::text;
  assert pg_temp.error_de(format($q$select app.fn_espera_cama(%L, 'Hemodinamia 3er', p_lugar => 'otro')$q$, pg_temp.k('e')))
    like '22023:%hasta 12 caracteres%';
  f := app.fn_espera_cama(pg_temp.k('e'), 'Camilla 4 del pasill', p_lugar => 'urgencias');
  assert f ->> 'detalle' = 'Camilla 4 del pasill' and f ->> 'lugar' = 'urgencias', f::text;
  assert pg_temp.error_de(format($q$select app.fn_espera_cama(%L, 'Camilla 4 del pasillo', p_lugar => 'urgencias')$q$,
                                 pg_temp.k('e'))) like '22023:%hasta 20 caracteres%';
end $$;

-- ── 5. La vecina no ve ni toca nada; la regla vale igual para ella ────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000500d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000500c2');
do $$
begin
  assert not exists (select from public.estancias);
  assert not exists (select from public.camas);
  assert pg_temp.error_de(format($q$select app.fn_cambiar_cama(%L, '102')$q$, pg_temp.k('a'))) like 'P0002:%';
  assert pg_temp.error_de($q$select pg_temp.ingresar('Larga B', '5000000099', 'CAMA LARGA B')$q$)
    like '22023:%hasta 8%';
  perform pg_temp.guardar('b', pg_temp.ingresar('Be', '5000000098', 'WWWWWWWW'));
  -- Su «WWWWWWWW» no choca con la del catálogo de A: cada servicio, su cama única.
  assert (select cama from public.estancias where id = pg_temp.k('b')) = 'WWWWWWWW';
end $$;
reset role;
do $$
begin
  -- Nada de A cambió con la sesión de B.
  assert (select cama from public.estancias where id = pg_temp.k('a')) = 'AISLADO4';
  assert (select cama from public.estancias where id = pg_temp.k('w')) = '101';
  assert (select count(*) from public.estancias where servicio_id = '00000000-0000-0000-0000-0000000500b1') = 3;
  assert (select count(*) from public.estancias where servicio_id = '00000000-0000-0000-0000-0000000500b2') = 1;
end $$;
rollback;
