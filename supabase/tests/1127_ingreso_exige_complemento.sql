-- Pruebas de 1127: el complemento diagnóstico es obligatorio al ingresar, también en la base
-- (decisión de Ángel, 17-dic). app.fn_ingresar_paciente rechaza el ingreso sin complemento aunque
-- traiga código CIE-10, con la misma medida que app.fn_corregir_diagnostico (0101): de 3 a 300
-- letras, sin contar espacios de más.
--  · sin texto y con código, texto de 2 letras o de solo espacios: 22023 «complemento»;
--  · 301 letras: 22023 «muy largo»; de 3 y de 300 letras: crea; los espacios repetidos no cuentan;
--  · desde 1137 el código también es obligatorio: sin él no hay ingreso; una estancia «de antes» sin
--    código conserva su pendiente;
--  · repetir con la misma clave de idempotencia un ingreso ya hecho contesta lo mismo aunque ahora
--    se mande sin texto (también el de una estancia «de antes», sin complemento);
--  · dos unidades: la vecina tiene la misma regla y no ve ni toca las estancias de la otra.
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
-- Ingreso por urgencias con el diagnóstico que se indique (código, complemento o ambos).
create or replace function pg_temp.ingresar(clave uuid, nss text, cie10 text, texto text) returns jsonb
language sql as $$
  select app.fn_ingresar_paciente(p_clave_idempotencia => clave, p_nombre_completo => 'Paciente Prueba 1127 ' || nss,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1970OR',
    p_diagnostico_cie10 => cie10, p_diagnostico_texto => texto,
    p_lado => case when cie10 is not null then 'derecho'::public.lado_diagnostico end)
$$;
-- El mismo ingreso, escrito como consulta para pg_temp.error_de.
create or replace function pg_temp.ingreso_sql(nss text, cie10 text, texto text) returns text
language sql as $$
  select format('select pg_temp.ingresar(gen_random_uuid(), %L, %L, %L)', nss, cie10, texto)
$$;
-- Conteos con los privilegios de quien corre la prueba (no los filtra la sesión).
create or replace function pg_temp.estancias_de(servicio uuid) returns bigint
language sql security definer as $$ select count(*) from public.estancias where servicio_id = servicio $$;
create or replace function pg_temp.estancia(v uuid) returns public.estancias
language sql security definer as $$ select * from public.estancias where id = v $$;
-- Estancia «de antes» de 1127 (código sin complemento): se le vacía el complemento con los
-- privilegios de quien corre la prueba (los disparadores siguen puestos).
create or replace function pg_temp.de_antes(v uuid) returns void
language sql security definer as $$
  update public.estancias set diagnostico_texto = null where id = v
$$;

-- Estancia «de antes» de 1137 (complemento sin código): se le quita el código igual.
create or replace function pg_temp.sin_codigo_de_antes(v uuid) returns void
language sql security definer as $$
  update public.estancias set diagnostico_cie10 = null, lado = null where id = v
$$;

-- ── Datos: dos unidades, cada una con su servicio y su residente ───────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-000001127aa1', 'Hospital de prueba 1127 A'),
  ('00000000-0000-0000-0000-000001127aa2', 'Hospital de prueba 1127 B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-000001127bb1', '00000000-0000-0000-0000-000001127aa1', 'Ortopedia 1127 A', 'ortopedia'),
  ('00000000-0000-0000-0000-000001127bb2', '00000000-0000-0000-0000-000001127aa2', 'Ortopedia 1127 B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables)
select id, unidad_id, 10 from public.servicios where id::text like '00000000-0000-0000-0000-000001127bb%';
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-000001127dd' || n)::uuid, true from unnest(array[1, 2]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-000001127cc1', '00000000-0000-0000-0000-000001127aa1', '00000000-0000-0000-0000-000001127bb1', 'residente', 'Residente Prueba 1127 A'),
  ('00000000-0000-0000-0000-000001127cc2', '00000000-0000-0000-0000-000001127aa2', '00000000-0000-0000-0000-000001127bb2', 'residente', 'Residente Prueba 1127 B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-000001127cc%';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-000001127bb1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-000001127bb2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-000001127dd1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-000001127dd2', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-000001127dd2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-000001127cc2');
select pg_temp.como('00000000-0000-0000-0000-000001127dd1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-000001127cc1');

-- ── 1. Sin complemento no hay ingreso (unidad A) ───────────────────────────────────────
do $$
declare e text;
begin
  -- (a) Con código y sin texto: ya no basta.
  e := pg_temp.error_de(pg_temp.ingreso_sql('1127000001', 'S72.0', null));
  assert e like '22023:%complemento%', e;
  assert e = '22023: Falta el complemento diagnóstico', e;
  e := pg_temp.error_de(pg_temp.ingreso_sql('1127000001', 'S72.0', ''));
  assert e like '22023:%complemento%', e;
  -- Sin código y sin texto, igual.
  e := pg_temp.error_de(pg_temp.ingreso_sql('1127000001', null, null));
  assert e like '22023:%complemento%', e;
  -- (b) Dos letras, solo espacios, y dos letras infladas con espacios.
  e := pg_temp.error_de(pg_temp.ingreso_sql('1127000001', 'S72.0', 'Fx'));
  assert e like '22023:%complemento%', e;
  e := pg_temp.error_de(pg_temp.ingreso_sql('1127000001', 'S72.0', '      '));
  assert e like '22023:%complemento%', e;
  e := pg_temp.error_de(pg_temp.ingreso_sql('1127000001', 'S72.0', E'  \t\n  '));
  assert e like '22023:%complemento%', e;
  e := pg_temp.error_de(pg_temp.ingreso_sql('1127000001', 'S72.0', '   Fx    '));
  assert e like '22023:%complemento%', e;
  e := pg_temp.error_de(pg_temp.ingreso_sql('1127000001', null, 'a     '));
  assert e like '22023:%complemento%', e;
  -- (c) 301 letras: muy largo.
  e := pg_temp.error_de(pg_temp.ingreso_sql('1127000001', 'S72.0', repeat('x', 301)));
  assert e like '22023:%complemento%muy largo%', e;
  e := pg_temp.error_de(pg_temp.ingreso_sql('1127000001', null, repeat('x', 301)));
  assert e like '22023:%muy largo%', e;
  -- Ningún rechazo dejó paciente ni estancia.
  assert pg_temp.estancias_de('00000000-0000-0000-0000-000001127bb1') = 0, 'los rechazos no crean nada';
  assert not exists (select from public.pacientes where nss = '1127000001');
end $$;

-- ── 2. Con complemento válido sí (unidad A) ────────────────────────────────────────────
do $$
declare r jsonb;
begin
  -- (d) Tres letras, con código.
  r := pg_temp.ingresar('00000000-0000-0000-0000-000001127e01', '1127000011', 'S72.0', 'Fxs');
  assert r ->> 'resultado' = 'creada', r::text;
  perform pg_temp.guardar('tres', (r ->> 'estancia_id')::uuid);
  assert (pg_temp.estancia(pg_temp.k('tres'))).diagnostico_texto = 'Fxs'
     and (pg_temp.estancia(pg_temp.k('tres'))).diagnostico_cie10 = 'S72.0';
  -- Trescientas letras exactas.
  r := pg_temp.ingresar('00000000-0000-0000-0000-000001127e02', '1127000012', 'S72.0', repeat('x', 300));
  assert r ->> 'resultado' = 'creada', r::text;
  assert length((pg_temp.estancia((r ->> 'estancia_id')::uuid)).diagnostico_texto) = 300;
  -- Los espacios de más no cuentan: 300 letras rodeadas de espacios siguen cabiendo…
  r := pg_temp.ingresar('00000000-0000-0000-0000-000001127e03', '1127000013', 'S72.0', '    ' || repeat('y', 300) || '   ');
  assert r ->> 'resultado' = 'creada', r::text;
  -- …y «a b» con espacios repetidos en medio mide 3.
  r := pg_temp.ingresar('00000000-0000-0000-0000-000001127e04', '1127000014', 'S72.0', '  a     b  ');
  assert r ->> 'resultado' = 'creada', r::text;
  assert (pg_temp.estancia((r ->> 'estancia_id')::uuid)).diagnostico_texto = 'a b', 'se guarda como se mide';
  -- Muchos espacios en medio: cabe en 300 letras y no choca con el tope de la columna.
  r := pg_temp.ingresar('00000000-0000-0000-0000-000001127e06', '1127000016', 'S72.0', rtrim(repeat('ab      ', 80)));
  assert r ->> 'resultado' = 'creada', r::text;
  assert length((pg_temp.estancia((r ->> 'estancia_id')::uuid)).diagnostico_texto) = 239;
  -- Desde 1137 el código ya no puede quedar para después: solo el complemento no basta.
  assert pg_temp.error_de(pg_temp.ingreso_sql('1127000015', null, 'Fractura de olécranon derecho'))
    like '22023:%código CIE-10%';
  -- Una estancia «de antes» sin código conserva su pendiente de escribirlo.
  r := pg_temp.ingresar('00000000-0000-0000-0000-000001127e05', '1127000015', 'S72.0', 'Fractura de olécranon derecho');
  assert r ->> 'resultado' = 'creada', r::text;
  perform pg_temp.guardar('sin_codigo', (r ->> 'estancia_id')::uuid);
  perform pg_temp.sin_codigo_de_antes(pg_temp.k('sin_codigo'));
  assert (pg_temp.estancia(pg_temp.k('sin_codigo'))).diagnostico_cie10 is null;
  r := app.fn_pendientes_diagnostico(pg_temp.k('sin_codigo'));
  assert r -> 'pendientes' = '["codigo_cie10"]'::jsonb, r::text;
  -- Con ambas partes no queda nada pendiente del diagnóstico.
  r := app.fn_pendientes_diagnostico(pg_temp.k('tres'));
  assert r -> 'pendientes' = '[]'::jsonb, r::text;
  assert pg_temp.estancias_de('00000000-0000-0000-0000-000001127bb1') = 6;
end $$;

-- ── 3. Repetir un ingreso ya hecho contesta lo mismo, aunque ahora venga sin texto ─────
do $$
declare r jsonb; v integer;
begin
  -- (e) Misma clave, sin complemento (y con uno de 2 letras, y con uno muy largo): repetida.
  v := (pg_temp.estancia(pg_temp.k('tres'))).version;
  r := pg_temp.ingresar('00000000-0000-0000-0000-000001127e01', '1127000011', 'S72.0', null);
  assert r ->> 'resultado' = 'repetida' and (r ->> 'estancia_id')::uuid = pg_temp.k('tres'), r::text;
  r := pg_temp.ingresar('00000000-0000-0000-0000-000001127e01', '1127000011', 'S72.0', 'Fx');
  assert r ->> 'resultado' = 'repetida' and (r ->> 'estancia_id')::uuid = pg_temp.k('tres'), r::text;
  r := pg_temp.ingresar('00000000-0000-0000-0000-000001127e01', '1127000011', 'S72.0', repeat('x', 301));
  assert r ->> 'resultado' = 'repetida' and (r ->> 'estancia_id')::uuid = pg_temp.k('tres'), r::text;
  assert (pg_temp.estancia(pg_temp.k('tres'))).diagnostico_texto = 'Fxs'
     and (pg_temp.estancia(pg_temp.k('tres'))).version = v, 'la repetición no escribe nada';
  assert pg_temp.estancias_de('00000000-0000-0000-0000-000001127bb1') = 6, 'ni crea otra estancia';
  -- La misma persona con OTRA clave y sin complemento: la regla va primero.
  assert pg_temp.error_de(pg_temp.ingreso_sql('1127000011', 'S72.0', null)) like '22023:%complemento%';

  -- Estancia «de antes» de la regla (código sin complemento): conserva su pendiente de
  -- escribirlo y el reintento de su ingreso también contesta lo mismo.
  perform pg_temp.de_antes(pg_temp.k('tres'));
  r := app.fn_pendientes_diagnostico(pg_temp.k('tres'));
  assert r -> 'pendientes' = '["complemento_diagnostico"]'::jsonb, r::text;
  r := pg_temp.ingresar('00000000-0000-0000-0000-000001127e01', '1127000011', 'S72.0', null);
  assert r ->> 'resultado' = 'repetida' and (r ->> 'estancia_id')::uuid = pg_temp.k('tres'), r::text;
  assert (pg_temp.estancia(pg_temp.k('tres'))).diagnostico_texto is null, 'no toca las estancias de antes';
end $$;

-- ── 4. La vecina (unidad B): misma regla, y no ve ni toca lo de A ──────────────────────
select pg_temp.como('00000000-0000-0000-0000-000001127dd2');
do $$
declare r jsonb; e text;
begin
  -- No ve las estancias ni los pacientes de A, ni en la tabla ni en su censo.
  assert (select count(*) from public.estancias) = 0, 'la vecina no ve estancias ajenas';
  assert (select count(*) from public.pacientes) = 0, 'ni pacientes ajenos';
  assert not exists (select from public.pendientes where estancia_id in (pg_temp.k('tres'), pg_temp.k('sin_codigo')));
  assert jsonb_array_length(app.censo_del_dia() -> 'pacientes') = 0;
  -- No las toca: ni corrige su diagnóstico, ni les sincroniza pendientes, ni las escribe directo.
  assert pg_temp.error_de(format($q$select app.fn_corregir_diagnostico(%L, 'S72.0', 'Fractura de cadera derecha')$q$,
    pg_temp.k('tres'))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_pendientes_diagnostico(%L)', pg_temp.k('tres'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$update public.estancias set diagnostico_texto = 'Otra cosa' where id = %L$q$,
    pg_temp.k('tres'))) like '42501:%';
  -- La clave de idempotencia de un ingreso de A no le contesta nada de A.
  e := pg_temp.error_de($q$select pg_temp.ingresar('00000000-0000-0000-0000-000001127e01', '1127000011', 'S72.0', 'Fractura de cadera')$q$);
  assert e like '22023:%idempotencia%', e;
  -- …ni siquiera sin texto (la repetición se mira antes que el complemento): no filtra la estancia.
  e := pg_temp.error_de($q$select pg_temp.ingresar('00000000-0000-0000-0000-000001127e01', '1127000011', 'S72.0', null)$q$);
  assert e like '22023:%idempotencia%' and e not like '%' || pg_temp.k('tres')::text || '%', e;

  -- La misma regla en su servicio.
  e := pg_temp.error_de(pg_temp.ingreso_sql('1127000021', 'S72.0', null));
  assert e like '22023:%complemento%', e;
  e := pg_temp.error_de(pg_temp.ingreso_sql('1127000021', 'S72.0', 'Fx'));
  assert e like '22023:%complemento%', e;
  e := pg_temp.error_de(pg_temp.ingreso_sql('1127000021', 'S72.0', repeat('x', 301)));
  assert e like '22023:%muy largo%', e;
  -- El mismo NSS que un paciente de A, en B: es otra persona de otra unidad.
  r := pg_temp.ingresar('00000000-0000-0000-0000-000001127e21', '1127000011', 'S72.0', 'Fractura de cadera derecha');
  assert r ->> 'resultado' = 'creada', r::text;
  perform pg_temp.guardar('vecina', (r ->> 'estancia_id')::uuid);
  assert (select count(*) from public.estancias) = 1 and (select count(*) from public.pacientes) = 1;
  r := pg_temp.ingresar('00000000-0000-0000-0000-000001127e21', '1127000011', 'S72.0', null);
  assert r ->> 'resultado' = 'repetida' and (r ->> 'estancia_id')::uuid = pg_temp.k('vecina'), r::text;
end $$;

-- De vuelta en A: lo de la vecina tampoco se ve ni se toca, y lo de A sigue como estaba.
select pg_temp.como('00000000-0000-0000-0000-000001127dd1');
do $$
begin
  assert (select count(*) from public.estancias) = 6 and not exists (select from public.estancias where id = pg_temp.k('vecina'));
  assert pg_temp.error_de(format($q$select app.fn_corregir_diagnostico(%L, 'S72.0', 'Fractura de cadera derecha')$q$,
    pg_temp.k('vecina'))) like 'P0002:%';
  assert pg_temp.error_de($q$select pg_temp.ingresar('00000000-0000-0000-0000-000001127e21', '1127000099', null, 'Fractura de prueba')$q$)
    like '22023:%idempotencia%';
end $$;
reset role;
do $$
begin
  assert pg_temp.estancias_de('00000000-0000-0000-0000-000001127bb1') = 6
     and pg_temp.estancias_de('00000000-0000-0000-0000-000001127bb2') = 1;
  assert (select count(*) from public.estancias where servicio_id = '00000000-0000-0000-0000-000001127bb1'
            and diagnostico_texto is null) = 1, 'solo la que se dejó como las de antes';
  assert (pg_temp.estancia(pg_temp.k('vecina'))).diagnostico_texto = 'Fractura de cadera derecha';
end $$;

rollback;
