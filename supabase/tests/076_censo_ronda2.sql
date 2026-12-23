-- Pruebas de la ronda 2 del censo (0072–0075, docs/decisiones/2026-11-29-ronda-nocturna.md):
-- comentario de VPO/VPA, pendientes libres del jefe y novedad, "sin actualizar hoy", ocupación
-- con espera y sobreocupación, catálogo de camas, modos del médico tratante (y reasignación solo
-- del jefe), anular ingreso, retiro por error y restitución; RLS (propio, otro servicio, anónimo).
begin;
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
create or replace function pg_temp.debe_fallar(consulta text, motivo text) returns void
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return;
  end;
  raise exception 'Debió fallar: %', motivo;
end $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
create or replace function pg_temp.est(n text) returns public.estancias
language sql as $$ select * from public.estancias where id = pg_temp.k(n) $$;
create or replace function pg_temp.ingresar(nombre text, nss text, cama text default null) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1970OR', p_diagnostico_texto => 'Fractura',
    p_cama => cama) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.fila(n text) returns jsonb
language sql as $$
  select f from jsonb_array_elements(app.censo_del_dia() -> 'pacientes') f where f ->> 'estancia_id' = pg_temp.k(n)::text
$$;
-- El puntero del rol solo lo ve el jefe (RLS): la ayuda lo lee como el dueño.
create or replace function pg_temp.puntero() returns smallint
language sql security definer set search_path = pg_catalog, public as $$ select ultimo_orden from public.rol_tratante where servicio_id = '00000000-0000-0000-0000-0000000076b1' $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000076a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000076a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000076b1', '00000000-0000-0000-0000-0000000076a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000076b2', '00000000-0000-0000-0000-0000000076a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables) values
  ('00000000-0000-0000-0000-0000000076b1', '00000000-0000-0000-0000-0000000076a1', 2),
  ('00000000-0000-0000-0000-0000000076b2', '00000000-0000-0000-0000-0000000076a2', null);
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000076f1', false), ('00000000-0000-0000-0000-0000000076f2', false);
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000076d' || n)::uuid, true from generate_series(1, 3) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000076c1', '00000000-0000-0000-0000-0000000076a1',
   '00000000-0000-0000-0000-0000000076b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000076f1'),
  ('00000000-0000-0000-0000-0000000076c2', '00000000-0000-0000-0000-0000000076a2',
   '00000000-0000-0000-0000-0000000076b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000076f2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000076c3', '00000000-0000-0000-0000-0000000076a1', '00000000-0000-0000-0000-0000000076b1', 'residente', 'Residente Prueba A');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000076c3', '00000000-0000-0000-0000-0000000076a1', '00000000-0000-0000-0000-0000000076b1', null, 'R2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
  select ('00000000-0000-0000-0000-00000000761' || n)::uuid, '00000000-0000-0000-0000-0000000076a1', '00000000-0000-0000-0000-0000000076b1', 'medico_base', 'Dr. Prueba M' || n
    from generate_series(1, 3) n;
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, orden_rol)
  select ('00000000-0000-0000-0000-00000000761' || n)::uuid, '00000000-0000-0000-0000-0000000076a1', '00000000-0000-0000-0000-0000000076b1', '9976000' || n, n
    from generate_series(1, 3) n;
-- d1: residente A · d2: médico M1 de A · d3: personal B
create temp table tok as select app.crear_enlace('00000000-0000-0000-0000-0000000076b1', 'personal') as a,
                                app.crear_enlace('00000000-0000-0000-0000-0000000076b2', 'personal') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000076d1', null, null)).id;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000076d2', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000076d3', null, null)).id;
-- 0252: capturar exige persona declarada: el dispositivo de B eligió a su residente.
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000076cb', '00000000-0000-0000-0000-0000000076a2', '00000000-0000-0000-0000-0000000076b2', 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000076cb', '00000000-0000-0000-0000-0000000076a2', '00000000-0000-0000-0000-0000000076b2', null, 'R2');
update public.sesiones_dispositivo set personal_declarado_id = '00000000-0000-0000-0000-0000000076cb' where id = '00000000-0000-0000-0000-0000000076d3';
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
grant select on k to anon;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000076d2');
select app.declarar_personal('00000000-0000-0000-0000-000000007611');
select pg_temp.como('00000000-0000-0000-0000-0000000076d1');
select app.declarar_personal('00000000-0000-0000-0000-0000000076c3');

-- ── 6. Médico tratante: modo por omisión "quien ingresa" ───────────────────────
do $$
begin
  assert app.tratante_modo('00000000-0000-0000-0000-0000000076b1') = 'quien_ingresa';
  -- El residente ingresa: por rol (M1), el rol avanza
  perform pg_temp.guardar('res', pg_temp.ingresar('Residente', '7600000001', 'A1'));
  assert (pg_temp.est('res')).medico_tratante_id = '00000000-0000-0000-0000-000000007611'
     and (pg_temp.est('res')).ingresado_por = '00000000-0000-0000-0000-0000000076c3';
  assert pg_temp.puntero() = 1;
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000076d2');
do $$
begin
  -- El médico de base M1 ingresa: se lo queda; el rol no avanza
  perform pg_temp.guardar('m1', pg_temp.ingresar('DeM1', '7600000002'));
  assert (pg_temp.est('m1')).medico_tratante_id = '00000000-0000-0000-0000-000000007611'
     and not (pg_temp.est('m1')).tratante_temporal and (pg_temp.est('m1')).rol_consumido_orden is null;
  assert pg_temp.puntero() = 1, 'el rol no avanza';
  -- Personal no cambia el modo ni reasigna
  assert pg_temp.error_de($q$select app.fn_configurar_tratante_modo('rol_al_ingresar')$q$) like '42501:%';
  assert pg_temp.error_de(format($q$select app.fn_reasignar_medico_tratante(%L, %L)$q$, pg_temp.k('m1'),
    '00000000-0000-0000-0000-000000007612')) = 'P0001: Ya tiene médico tratante: solo el jefe puede cambiarlo',
    'el personal no cambia a uno ya puesto (1243)';
  assert pg_temp.error_de($q$select app.carga_por_medico()$q$) like '42501:%';
end $$;

-- Jefe: modo B (rol al asignar cama), carga y reasignación
select pg_temp.como('00000000-0000-0000-0000-0000000076f1');
do $$
declare c jsonb; antes smallint := pg_temp.puntero();
begin
  assert app.fn_configurar_tratante_modo('rol_al_asignar_cama') = 'rol_al_asignar_cama';
  assert pg_temp.error_de($q$select app.fn_configurar_tratante_modo('al_azar')$q$) like '22023:%';
  c := app.carga_por_medico();
  assert c ->> 'modo' = 'rol_al_asignar_cama';
  assert (select (m ->> 'pacientes')::int from jsonb_array_elements(c -> 'medicos') m
           where m ->> 'id' = '00000000-0000-0000-0000-000000007611') = 2, c::text;
  -- Cambiar a uno ya puesto: solo el jefe; no mueve el rol; queda en la auditoría
  perform app.fn_reasignar_medico_tratante(pg_temp.k('m1'), '00000000-0000-0000-0000-000000007613');
  assert (pg_temp.est('m1')).medico_tratante_id = '00000000-0000-0000-0000-000000007613';
  assert pg_temp.puntero() is not distinct from antes, 'la reasignación no mueve el rol';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000076f2');
do $$
begin
  perform pg_temp.debe_fallar(format($q$select app.fn_reasignar_medico_tratante(%L, %L)$q$, pg_temp.k('m1'),
    '00000000-0000-0000-0000-000000007612'), 'jefe de otro servicio');
  perform pg_temp.debe_fallar(format($q$select app.fn_reasignar_medico_tratante(%L, %L)$q$, pg_temp.k('m1'),
    '00000000-0000-0000-0000-0000000076c2'), 'jefe de otro servicio, con su propio médico');
end $$;
reset role;
do $$
begin
  assert (pg_temp.est('m1')).medico_tratante_id = '00000000-0000-0000-0000-000000007613', 'sin cambios del jefe ajeno';
  assert exists (select from auditoria.cambios where tabla = 'public.estancias' and registro_id = pg_temp.k('m1')
                    and campos @> array['medico_tratante_id'] and ambito = 'jefe');
end $$;
set local role authenticated;

-- Modo B: el residente ingresa sin cama → temporal; con cama → rol al asignar
select pg_temp.como('00000000-0000-0000-0000-0000000076d1');
do $$
declare antes smallint := pg_temp.puntero(); r jsonb;
begin
  perform pg_temp.guardar('temp', pg_temp.ingresar('Temporal', '7600000003'));
  assert (pg_temp.est('temp')).tratante_temporal
     and (pg_temp.est('temp')).medico_tratante_id = '00000000-0000-0000-0000-0000000076c3';
  assert pg_temp.puntero() = antes, 'sin cama no avanza el rol';
  assert (pg_temp.fila('temp') #>> '{medico_tratante,temporal}')::boolean;
  r := app.fn_cambiar_cama(pg_temp.k('temp'), 'B7');
  assert not (pg_temp.est('temp')).tratante_temporal
     and (pg_temp.est('temp')).medico_tratante_id = '00000000-0000-0000-0000-000000007612', 'al asignar cama: rol';
  assert pg_temp.puntero() = 2;
  -- Con cama desde el ingreso: rol al ingresar
  perform pg_temp.guardar('concama', pg_temp.ingresar('ConCama', '7600000004', 'B8'));
  assert not (pg_temp.est('concama')).tratante_temporal and pg_temp.puntero() = 3;
end $$;

-- ── 7. Anular ingreso ──────────────────────────────────────────────────────────
do $$
declare r jsonb; antes smallint;
begin
  -- 'concama' consumió el turno 3: anularlo lo devuelve
  antes := (pg_temp.est('concama')).rol_previo_orden;
  r := app.fn_anular_ingreso(pg_temp.k('concama'), 'Paciente equivocado');
  assert (r ->> 'anulada')::boolean and (r ->> 'rol_devuelto')::boolean and pg_temp.puntero() = antes, r::text;
  assert (pg_temp.est('concama')).invalidada_tipo = 'anulado' and (pg_temp.est('concama')).egreso_tipo = 'registro_invalido';
  assert not exists (select from public.pendientes where estancia_id = pg_temp.k('concama') and estado = 'abierto'),
    'pendientes cerrados';
  assert pg_temp.fila('concama') is null, 'fuera del censo';
  assert ((app.fn_anular_ingreso(pg_temp.k('concama'))) ->> 'repetida')::boolean;
  -- La cama B8 quedó libre: el siguiente toma el turno devuelto y no es reingreso
  r := app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ConCama',
    p_via_ingreso => 'urgencias', p_nss => '7600000004', p_agregado => '1M1970OR', p_diagnostico_texto => 'Fractura de prueba',
    p_cama => 'B8');
  assert r ->> 'reingreso_de_id' is null, 'un ingreso anulado no es estancia previa';
  assert pg_temp.puntero() = 3;
  perform pg_temp.guardar('concama2', (r ->> 'estancia_id')::uuid);
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000076d2');
do $$
begin
  assert pg_temp.error_de(format($q$select app.fn_anular_ingreso(%L)$q$, pg_temp.k('concama2'))) like '42501:%',
    'otra persona no anula';
end $$;
reset role;
set local session_replication_role = replica;
update public.estancias set creado_en = now() - interval '20 minutes' where id = pg_temp.k('concama2');
set local session_replication_role = origin;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000076d1');
do $$
begin
  assert pg_temp.error_de(format($q$select app.fn_anular_ingreso(%L)$q$, pg_temp.k('concama2'))) like 'P0001:%minutos%';
end $$;

-- ── 8. Retiro por error y restitución (solo el jefe) ───────────────────────────
do $$
begin
  assert pg_temp.error_de(format($q$select app.fn_retirar_por_error(%L, 'x')$q$, pg_temp.k('concama2'))) like '42501:%';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000076f1');
do $$
declare c jsonb; h jsonb; e public.estancias;
begin
  assert pg_temp.error_de(format($q$select app.fn_retirar_por_error(%L, ' ')$q$, pg_temp.k('concama2'))) like '22023:%';
  e := app.fn_retirar_por_error(pg_temp.k('concama2'), 'Duplicado de captura');
  assert e.invalidada_tipo = 'error' and e.egreso_tipo = 'registro_invalido';
  c := app.censo_del_dia();
  -- «Ingresos» del censo cuenta el día de guardia anterior (0580), con las mismas reglas que
  -- «Ingresos nuevos»; los de la guardia en curso se cuentan en el Resumen de piso.
  assert (c #>> '{contadores_base,ingresos}')::int = (app.hoy_en_el_piso() #>> '{guardia_anterior,ingresos,total}')::int,
    'el censo y el Resumen de piso cuentan lo mismo: ' || (c ->> 'contadores_base');
  assert (c #>> '{contadores_base,egresos}')::int = 0 and jsonb_array_length(c -> 'egresos_del_dia') = 0;
  h := app.hoy_en_el_piso();
  assert (h #>> '{ingresos,total}')::int = 3, 'ni el anulado ni el retirado cuentan';
  assert pg_temp.error_de(format($q$select app.fn_deshacer_egreso(%L)$q$, pg_temp.k('concama2'))) like 'P0001:%';
  e := app.fn_restituir_estancia(pg_temp.k('concama2'), 'No era duplicado');
  assert e.egreso_en is null and e.invalidada_en is null and e.cama = 'B8';
  assert (app.hoy_en_el_piso() #>> '{ingresos,total}')::int = 4;
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000076d1');
do $$
begin
  assert pg_temp.error_de(format($q$select app.fn_restituir_estancia(%L)$q$, pg_temp.k('concama'))) like '42501:%';
end $$;

-- ── 4. Ocupación: el que espera no ocupa cama propia, sí la carga real (0243) ───
do $$
declare o record;
begin
  -- 4 activos (res A1, m1 sin cama, temp B7, concama2 B8), 2 censables: 3 camas propias (150 %),
  -- carga real 4 (200 %), sobreocupación real +100.
  select * into o from app.ocupacion_servicio('00000000-0000-0000-0000-0000000076b1');
  assert o.estancias_activas = 3 and o.en_espera_cama = 1 and o.camas_censables = 2 and o.camas_fuente = 'parametro';
  assert o.porcentaje = 150 and o.carga_real = 4 and o.carga_real_pct = 200 and o.sobreocupacion = 100, o::text;
end $$;

-- ── 5. Catálogo de camas ───────────────────────────────────────────────────────
do $$
begin
  assert pg_temp.error_de($q$select app.fn_alta_cama('101')$q$) like '42501:%', 'el personal no da de alta camas';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000076f1');
do $$
declare c public.camas; o record; d jsonb;
begin
  assert app.fn_alta_camas(array['A1', 'B7', 'B8', 'C1', 'C2', ' ', 'a1']) = 6;
  assert (select count(*) from public.camas where servicio_id = '00000000-0000-0000-0000-0000000076b1') = 5,
    'a1 = A1 (sin repetir)';
  select * into o from app.ocupacion_servicio('00000000-0000-0000-0000-0000000076b1');
  -- (0243) 3 camas propias de 5 (60 %); carga real 4 de 5 (80 %, el que espera cuenta).
  assert o.camas_censables = 5 and o.camas_fuente = 'catalogo' and o.porcentaje = 60 and o.carga_real_pct = 80
         and o.sobreocupacion = 0, o::text;
  assert app.camas_libres('00000000-0000-0000-0000-0000000076b1') = '["C1", "C2"]'::jsonb;
  d := app.datos_para_ingreso();
  assert d -> 'camas_libres' = '["C1", "C2"]'::jsonb and (d ->> 'camas_catalogo')::boolean
     and d ->> 'tratante_modo' = 'rol_al_asignar_cama';
  select * into c from public.camas where identificador = 'C2' and servicio_id = '00000000-0000-0000-0000-0000000076b1';
  c := app.fn_activar_cama(c.id, false);
  assert app.camas_libres('00000000-0000-0000-0000-0000000076b1') = '["C1"]'::jsonb;
  assert (app.fn_alta_cama('c2')).activa, 'dar de alta otra vez la reactiva';
  select * into c from public.camas where identificador = 'A1' and servicio_id = '00000000-0000-0000-0000-0000000076b1';
  assert pg_temp.error_de(format($q$select app.fn_editar_cama(%L, 'A9')$q$, c.id)) like 'P0001:%ocupada%';
  select * into c from public.camas where identificador = 'C1' and servicio_id = '00000000-0000-0000-0000-0000000076b1';
  c := app.fn_editar_cama(c.id, 'C9', 3);
  assert c.identificador = 'C9';
  -- Cama escrita a mano (no censable) sigue aceptándose
  perform app.fn_cambiar_cama(pg_temp.k('m1'), 'URG-3');
  assert (pg_temp.fila('m1') ->> 'cama_censable')::boolean = false and (pg_temp.fila('res') ->> 'cama_censable')::boolean;
  assert pg_temp.error_de($q$update public.camas set activa = false$q$) like '42501:%', 'sin escritura directa';
end $$;
reset role;
do $$
begin
  assert (select count(*) from auditoria.cambios where tabla = 'public.camas') >= 7, 'camas auditadas';
end $$;
set local role authenticated;

-- ── 1. Comentario de VPO y VPA ─────────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000076d1');
do $$
declare f jsonb;
begin
  perform app.fn_capturar_valoracion(pg_temp.k('res'), 'vpo', 'apto_con_recomendaciones', p_nota => 'Corregir Hb antes de cirugía');
  perform app.fn_capturar_valoracion(pg_temp.k('res'), 'vpa', 'apto_con_recomendaciones', p_nota => 'Continuar antihipertensivo');
  f := pg_temp.fila('res');
  assert f #>> '{valoraciones,vpo,nota}' = 'Corregir Hb antes de cirugía';
  assert f -> 'avisos_programacion' = '["VPO con recomendaciones: Corregir Hb antes de cirugía", "VPA con recomendaciones: Continuar antihipertensivo"]'::jsonb,
    f -> 'avisos_programacion';
  perform app.fn_capturar_valoracion(pg_temp.k('res'), 'vpa', 'no_apto', p_nota => 'TSH elevada; control tiroideo');
  f := pg_temp.fila('res');
  assert exists (select from jsonb_array_elements(f #> '{semaforo,motivos}') m
                  where m ->> 'texto' = 'VPA: no apto · TSH elevada; control tiroideo'), f -> 'semaforo';
  assert f -> 'avisos_programacion' @> '["VPA no apto: TSH elevada; control tiroideo"]'::jsonb;
  -- 0331: ingresó ahora; es de la guardia que se entrega solo antes de las 07:00 del corte.
  assert coalesce((select bool_or(x #>> '{valoraciones,vpa,nota}' = 'TSH elevada; control tiroideo')
            from jsonb_array_elements(app.entrega_de_guardia() -> 'secciones') s,
                 jsonb_array_elements(s -> 'pacientes') x
           where s ->> 'clave' in ('graves', 'ingresos')), false)
         = (now() < (select hasta from app.periodo_de_la_entrega())), 'en la entrega';
end $$;

-- ── 2. Pendientes libres, del jefe y novedad ───────────────────────────────────
do $$
declare p public.pendientes;
begin
  p := app.fn_crear_pendiente(pg_temp.k('res'), 'otro', 'Solicitar interconsulta a Hematología');
  assert not p.del_jefe and p.visto_en is null and p.creado_por = '00000000-0000-0000-0000-0000000076c3';
  -- Quien lo creó abre la ficha: sigue nuevo para los demás
  assert app.fn_marcar_pendientes_vistos(pg_temp.k('res')) = 0;
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000076f1');
do $$
declare p public.pendientes; h jsonb; g jsonb;
begin
  p := app.fn_crear_pendiente(pg_temp.k('temp'), 'otro', 'Revisar placas con el jefe');
  assert p.del_jefe and p.creado_por = '00000000-0000-0000-0000-0000000076c1';
  h := app.hoy_en_el_piso();
  select x into g from jsonb_array_elements(h -> 'pendientes_por_tipo') x where x ->> 'grupo' = 'otros';
  -- "Nuevo" es por persona (0090): para el jefe, su propia tarea no es nueva; la del residente sí.
  assert (g ->> 'conteo')::int = 2 and (g ->> 'nuevos')::int = 1 and (g ->> 'del_jefe')::int = 1, g::text;
  assert (h #>> '{pendientes_resumen,del_jefe}')::int = 1 and (h #>> '{pendientes_resumen,nuevos}')::int >= 1;
  assert not (select bool_or((x ->> 'nuevo')::boolean)
                from jsonb_array_elements(pg_temp.fila('temp') -> 'pendientes') x where x ->> 'tipo' = 'otro');
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000076d1');
do $$
begin
  assert (select bool_or((x ->> 'nuevo')::boolean and (x ->> 'del_jefe')::boolean)
            from jsonb_array_elements(pg_temp.fila('temp') -> 'pendientes') x), 'nueva y del jefe para el residente';
  assert app.fn_marcar_pendientes_vistos(pg_temp.k('temp')) = 1, 'el residente abre la ficha: visto';
  assert not (select bool_or((x ->> 'nuevo')::boolean) from jsonb_array_elements(pg_temp.fila('temp') -> 'pendientes') x
               where x ->> 'tipo' = 'otro');
end $$;

-- ── 3. "Sin actualizar hoy" incluye a los en evolución ─────────────────────────
do $$
declare h jsonb;
begin
  perform app.fn_cambiar_estado(pg_temp.k('m1'), 'en_evolucion', 'Manejo médico');
end $$;
reset role;
set local session_replication_role = replica;
update public.estancias set estado_desde = now() - interval '2 days' where id = pg_temp.k('m1');
set local session_replication_role = origin;
set local role authenticated;
do $$
declare h jsonb := app.hoy_en_el_piso();
begin
  assert exists (select from jsonb_array_elements(h -> 'pendientes_por_tipo') x
                  cross join jsonb_array_elements(x -> 'pacientes') p
                  where x ->> 'grupo' = 'sin_actualizar_hoy' and p ->> 'estancia_id' = pg_temp.k('m1')::text), h::text;
  perform app.fn_actualizacion_diaria(pg_temp.k('m1'), 'sigue_igual');
  h := app.hoy_en_el_piso();
  assert not exists (select from jsonb_array_elements(h -> 'pendientes_por_tipo') x
                      cross join jsonb_array_elements(x -> 'pacientes') p
                      where x ->> 'grupo' = 'sin_actualizar_hoy' and p ->> 'estancia_id' = pg_temp.k('m1')::text);
end $$;

-- ── RLS ────────────────────────────────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000076d3');
do $$
begin
  assert (select count(*) from public.camas) = 0, 'otro servicio no ve las camas';
  assert app.camas_libres('00000000-0000-0000-0000-0000000076b1') = '[]'::jsonb;
  assert pg_temp.error_de(format($q$select app.fn_anular_ingreso(%L)$q$, pg_temp.k('res'))) like 'P0002:%';
  assert app.fn_marcar_pendientes_vistos(pg_temp.k('res')) = 0, 'no toca lo de otro servicio';
end $$;
reset role;
set local role anon;
select pg_temp.debe_fallar($q$select count(*) from public.camas$q$, 'anon');
select pg_temp.debe_fallar($q$select app.carga_por_medico()$q$, 'anon');
select pg_temp.debe_fallar(format($q$select app.fn_anular_ingreso(%L)$q$, pg_temp.k('res')), 'anon');
reset role;

do $$
begin
  assert auditoria.verificar_cadena('00000000-0000-0000-0000-0000000076b1') is null, 'cadena íntegra';
end $$;

rollback;
