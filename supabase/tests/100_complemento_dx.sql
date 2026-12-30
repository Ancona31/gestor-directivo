-- Pruebas de 0100–0101 (diagnóstico en dos partes: código CIE-10 más complemento diagnóstico,
-- docs/decisiones/2026-11-30-entrevista-3.md):
--  · los tipos de pendiente nuevos y su grupo de "Hoy en el piso";
--  · sin código (pacientes de antes de 1137, cuando cabía "Después") queda el pendiente "Anotar
--    código CIE-10"; desde 1137 el ingreso exige el código, así que esa estancia se simula
--    ingresando con código y quitándoselo como dueño de la base (pg_temp.sin_codigo_de_antes); con código y sin
--    complemento (pacientes de antes), "Escribir complemento diagnóstico". Desde 1127 el ingreso
--    exige el complemento: la estancia "de antes" se simula ingresando con complemento y
--    vaciándolo después como dueño de la base (pg_temp.de_antes);
--  · corregir el diagnóstico desde la ficha: complemento obligatorio, código del catálogo, el
--    lado (escrito, leído del complemento o el que tenía), cierra los pendientes, deja auditoría,
--    sin cambios no escribe; mismos permisos de captura (otro servicio no la ve; sin sesión no);
--  · el texto libre que ya había es el complemento (la fila del censo lo trae en diagnostico.texto).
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
create or replace function pg_temp.abiertos(n text) returns text[]
language sql as $$
  select coalesce(array_agg(p.tipo::text order by p.tipo::text), '{}') from public.pendientes p
   where p.estancia_id = pg_temp.k(n) and p.estado = 'abierto'
     and p.tipo in ('codigo_cie10', 'complemento_diagnostico')
$$;

-- La auditoría no se lee con el rol de la app: ayuda con los privilegios de quien corre la prueba.
create or replace function pg_temp.cambios_estancia(v uuid) returns setof auditoria.cambios
language sql security definer as $$
  select * from auditoria.cambios where tabla = 'public.estancias' and registro_id = v order by id
$$;

-- Estancia "de antes" de 1127 (código sin complemento): ya no se puede ingresar así, así que se
-- le vacía el complemento con los privilegios de quien corre la prueba (los disparadores siguen
-- puestos: sube la versión y queda en la auditoría).
create or replace function pg_temp.de_antes(v uuid) returns void
language sql security definer as $$
  update public.estancias set diagnostico_texto = null where id = v
$$;

-- Estancia "de antes" de 1137 (complemento sin código), igual que la de arriba.
create or replace function pg_temp.sin_codigo_de_antes(v uuid) returns void
language sql security definer as $$
  update public.estancias set diagnostico_cie10 = null, lado = null where id = v
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000100a1', 'Hospital de prueba 100A'),
  ('00000000-0000-0000-0000-0000000100a2', 'Hospital de prueba 100B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000100b1', '00000000-0000-0000-0000-0000000100a1', 'Ortopedia 100A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000100b2', '00000000-0000-0000-0000-0000000100a2', 'Ortopedia 100B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables) values
  ('00000000-0000-0000-0000-0000000100b1', '00000000-0000-0000-0000-0000000100a1', 20),
  ('00000000-0000-0000-0000-0000000100b2', '00000000-0000-0000-0000-0000000100a2', 20);
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000100d' || n)::uuid, true from generate_series(1, 2) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000100c1', '00000000-0000-0000-0000-0000000100a1', '00000000-0000-0000-0000-0000000100b1', 'residente', 'Residente Prueba 100 Uno'),
  ('00000000-0000-0000-0000-0000000100c2', '00000000-0000-0000-0000-0000000100a2', '00000000-0000-0000-0000-0000000100b2', 'residente', 'Residente Prueba 100 Otro');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000100c1', '00000000-0000-0000-0000-0000000100a1', '00000000-0000-0000-0000-0000000100b1', null, 'R2');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000100c2', '00000000-0000-0000-0000-0000000100a2', '00000000-0000-0000-0000-0000000100b2', null, 'R1');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000100e1', '00000000-0000-0000-0000-0000000100a1', '00000000-0000-0000-0000-0000000100b1', 'medico_base', 'Dr. Prueba 100');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol) values
  ('00000000-0000-0000-0000-0000000100e1', '00000000-0000-0000-0000-0000000100a1', '00000000-0000-0000-0000-0000000100b1', '99010001', null, 1);
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000100b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000100b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000100d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000100d2', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000100d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000100c2');
select pg_temp.como('00000000-0000-0000-0000-0000000100d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000100c1');

-- ── 1. Tipos y grupo ───────────────────────────────────────────────────────────
do $$
begin
  assert 'codigo_cie10' = any (enum_range(null::public.tipo_pendiente)::text[]);
  assert 'complemento_diagnostico' = any (enum_range(null::public.tipo_pendiente)::text[]);
  assert app.grupo_pendiente('codigo_cie10') = 'preguntas';
  assert app.grupo_pendiente('complemento_diagnostico') = 'preguntas';
  assert app.grupo_pendiente('otro') = 'otros', 'lo demás no cambia';
end $$;

-- ── 2. Paciente de antes de 1137: complemento sin código ──────────────────────
do $$
declare r jsonb;
begin
  -- Desde 1137 ya no se puede ingresar sin código.
  assert pg_temp.error_de($q$select app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Paciente Prueba 100', p_via_ingreso => 'urgencias', p_nss => '1000000001',
    p_agregado => '1M1970OR', p_diagnostico_texto => 'Fractura de olécranon derecho', p_cama => '101')$q$)
    like '22023:%código CIE-10%';
  r := app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente Prueba 100',
    p_via_ingreso => 'urgencias', p_nss => '1000000001', p_agregado => '1M1970OR',
    p_diagnostico_texto => 'Fractura de olécranon derecho', p_cama => '101');
  perform pg_temp.guardar('sin_codigo', (r ->> 'estancia_id')::uuid);
  perform pg_temp.sin_codigo_de_antes(pg_temp.k('sin_codigo'));
  assert pg_temp.abiertos('sin_codigo') = '{}', 'el ingreso no crea el pendiente por sí solo';
  r := app.fn_pendientes_diagnostico(pg_temp.k('sin_codigo'));
  assert r -> 'pendientes' = '["codigo_cie10"]'::jsonb, r::text;
  assert pg_temp.abiertos('sin_codigo') = '{codigo_cie10}';
  -- Idempotente: no duplica.
  perform app.fn_pendientes_diagnostico(pg_temp.k('sin_codigo'));
  assert (select count(*) from public.pendientes where estancia_id = pg_temp.k('sin_codigo')
            and tipo = 'codigo_cie10') = 1;
  assert (select origen from public.pendientes where estancia_id = pg_temp.k('sin_codigo')
            and tipo = 'codigo_cie10') = 'regla';
  -- La fila del censo trae el complemento en diagnostico.texto.
  assert (select app.censo_fila(e) -> 'diagnostico' ->> 'texto' from public.estancias e
           where e.id = pg_temp.k('sin_codigo')) = 'Fractura de olécranon derecho';
end $$;

-- ── 3. Paciente de antes: código sin complemento ──────────────────────────────
do $$
declare r jsonb;
begin
  r := app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente Prueba 100 Dos',
    p_via_ingreso => 'urgencias', p_nss => '1000000002', p_agregado => '2F1950OR',
    p_diagnostico_cie10 => 'S72.0', p_diagnostico_texto => 'Fractura de cadera', p_lado => 'izquierdo',
    p_cama => '102');
  perform pg_temp.guardar('sin_complemento', (r ->> 'estancia_id')::uuid);
  perform pg_temp.de_antes(pg_temp.k('sin_complemento'));
  assert (select diagnostico_texto is null and diagnostico_cie10 = 'S72.0' from public.estancias
           where id = pg_temp.k('sin_complemento')), 'quedó como las de antes: código sin complemento';
  perform app.fn_pendientes_diagnostico(pg_temp.k('sin_complemento'));
  assert pg_temp.abiertos('sin_complemento') = '{complemento_diagnostico}';
  -- Con ambas partes no hay nada pendiente.
  r := app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente Prueba 100 Tres',
    p_via_ingreso => 'urgencias', p_nss => '1000000003', p_agregado => '1M1980OR',
    p_diagnostico_cie10 => 'S52.0', p_diagnostico_texto => 'Fractura de olécranon izquierdo',
    p_lado => 'izquierdo', p_cama => '103');
  perform pg_temp.guardar('completo', (r ->> 'estancia_id')::uuid);
  perform app.fn_pendientes_diagnostico(pg_temp.k('completo'));
  assert pg_temp.abiertos('completo') = '{}';
  -- Uno más con solo código, para egresarlo abajo.
  r := app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente Prueba 100 Cuatro',
    p_via_ingreso => 'urgencias', p_nss => '1000000004', p_agregado => '1M1985OR',
    p_diagnostico_cie10 => 'T81.4', p_diagnostico_texto => 'Infección de herida quirúrgica', p_cama => '104');
  perform pg_temp.guardar('egresado', (r ->> 'estancia_id')::uuid);
  perform pg_temp.de_antes(pg_temp.k('egresado'));
end $$;

-- ── 4. Corregir desde la ficha ─────────────────────────────────────────────────
do $$
declare
  r jsonb;
  e public.estancias;
  n bigint;
begin
  -- Complemento obligatorio y código del catálogo.
  assert pg_temp.error_de(format($q$select app.fn_corregir_diagnostico(%L, 'S52.0', '  ')$q$,
    pg_temp.k('sin_codigo'))) like '22023:%complemento%';
  assert pg_temp.error_de(format($q$select app.fn_corregir_diagnostico(%L, 'A00.5', 'Fractura de olécranon')$q$,
    pg_temp.k('sin_codigo'))) like '22023:%catálogo%';
  assert pg_temp.error_de(format($q$select app.fn_corregir_diagnostico(%L, 'S52.0', %L)$q$,
    pg_temp.k('sin_codigo'), repeat('x', 301))) like '22023:%largo%';
  -- El código admite lado y no se dice ni se lee del texto: lo pide.
  assert pg_temp.error_de(format($q$select app.fn_corregir_diagnostico(%L, 'S52.0', 'Fractura de olécranon')$q$,
    pg_temp.k('sin_codigo'))) like '22023:%lado%';

  -- Con el lado escrito en el complemento basta; cierra "Anotar código CIE-10" y queda en la auditoría.
  select count(*) into n from pg_temp.cambios_estancia(pg_temp.k('sin_codigo'));
  r := app.fn_corregir_diagnostico(pg_temp.k('sin_codigo'), 's520', '  Fractura de   olécranon derecho ');
  assert (r ->> 'cambio')::boolean;
  select * into e from public.estancias where id = pg_temp.k('sin_codigo');
  assert e.diagnostico_cie10 = 'S52.0' and e.diagnostico_texto = 'Fractura de olécranon derecho'
         and e.lado = 'derecho', row_to_json(e)::text;
  assert pg_temp.abiertos('sin_codigo') = '{}';
  assert (select cierre_nota from public.pendientes where estancia_id = e.id and tipo = 'codigo_cie10')
         = 'Código CIE-10 anotado';
  assert (select count(*) from pg_temp.cambios_estancia(e.id)) = n + 1;
  assert (select c.antes ->> 'diagnostico_cie10' is null and c.despues ->> 'diagnostico_cie10' = 'S52.0'
            and c.personal_declarado_id = '00000000-0000-0000-0000-0000000100c1'
            from pg_temp.cambios_estancia(e.id) c order by c.id desc limit 1), 'la auditoría dice quién y qué cambió';

  -- Sin cambios no escribe nada.
  r := app.fn_corregir_diagnostico(pg_temp.k('sin_codigo'), 'S52.0', 'Fractura de olécranon derecho');
  assert not (r ->> 'cambio')::boolean;
  assert (select count(*) from pg_temp.cambios_estancia(e.id)) = n + 1;

  -- Un código ya anotado se cambia, no se quita.
  assert pg_temp.error_de(format($q$select app.fn_corregir_diagnostico(%L, null, 'Fractura de olécranon derecho')$q$,
    pg_temp.k('sin_codigo'))) like '22023:%no se quita%';

  -- Mismo código: conserva el lado que tenía si el texto no lo dice; el lado escrito manda.
  r := app.fn_corregir_diagnostico(pg_temp.k('sin_codigo'), 'S52.0', 'Fractura de olécranon, Mayo IIA');
  assert (select lado from public.estancias where id = e.id) = 'derecho';
  r := app.fn_corregir_diagnostico(pg_temp.k('sin_codigo'), 'S52.0', 'Fractura de olécranon, Mayo IIA', 'no_aplica');
  assert (select lado from public.estancias where id = e.id) = 'no_aplica';

  -- Código que no admite lado: no lo exige.
  r := app.fn_corregir_diagnostico(pg_temp.k('completo'), 'T81.4', 'Infección de herida quirúrgica');
  assert (select diagnostico_cie10 from public.estancias where id = pg_temp.k('completo')) = 'T81.4';

  -- Paciente de antes: escribir el complemento cierra su pendiente y conserva el lado.
  r := app.fn_corregir_diagnostico(pg_temp.k('sin_complemento'), 'S72.0', 'Fractura subcapital de cadera');
  assert pg_temp.abiertos('sin_complemento') = '{}';
  assert (select lado from public.estancias where id = pg_temp.k('sin_complemento')) = 'izquierdo';

  -- Versión leída vieja: conflicto.
  assert pg_temp.error_de(format($q$select app.fn_corregir_diagnostico(%L, 'S72.0', 'Otra cosa', null, 1)$q$,
    pg_temp.k('sin_complemento'))) like 'PT409:%';
end $$;

-- ── 5. Permisos: otro servicio no la ve; sin sesión de captura, nada ──────────
select pg_temp.como('00000000-0000-0000-0000-0000000100d2');
do $$
begin
  assert pg_temp.error_de(format($q$select app.fn_corregir_diagnostico(%L, 'S72.0', 'Fractura de cadera derecha')$q$,
    pg_temp.k('completo'))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_pendientes_diagnostico(%L)', pg_temp.k('completo'))) like 'P0002:%';
end $$;
select pg_temp.como(null);
do $$
begin
  assert pg_temp.error_de(format($q$select app.fn_corregir_diagnostico(%L, 'S72.0', 'Fractura de cadera derecha')$q$,
    pg_temp.k('completo'))) like '42501:%';
end $$;
reset role;
do $$
begin
  assert not has_function_privilege('authenticated', 'app.sincronizar_pendientes_diagnostico(uuid)', 'execute'),
    'la sincronización interna no se llama directo';
  assert not has_function_privilege('anon', 'app.fn_corregir_diagnostico(uuid, text, text, public.lado_diagnostico, integer)', 'execute');
end $$;

-- ── 6. Egresado: la sincronización no le abre nada ────────────────────────────
do $$
declare v uuid;
begin
  v := pg_temp.k('egresado');
  update public.estancias set egreso_en = now(), egreso_tipo = 'alta', egreso_medio = 'propios_medios' where id = v;
  perform app.sincronizar_pendientes_diagnostico(v);
  assert pg_temp.abiertos('egresado') = '{}';
end $$;

rollback;
