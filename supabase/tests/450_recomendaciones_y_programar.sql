-- Pruebas de 0450–0452: recomendaciones escritas (el «Apto» va sin texto; «Apto con
-- recomendaciones» lo exige, hasta 500 letras, sin recortar), «Deshacer» de la valoración (10 min,
-- quien la capturó o el jefe), «Editar recomendaciones» sin pisar la versión anterior, los avisos
-- que viajan con el paciente, la sección de la entrega con los que se operan hoy (todos, desde 0466), y la clave de
-- idempotencia por servicio. Dos unidades: la vecina no ve ni toca nada.
-- Sin depender de la hora: el plazo de 10 min se prueba moviendo hacia atrás la hora de captura, y
-- la entrega usa la fecha de corte que da app.periodo_de_la_entrega() en ese momento.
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
create or replace function pg_temp.ingresar(nombre text, nss text, cama text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1960OR', p_diagnostico_texto => 'Fractura de cadera',
    p_diagnostico_cie10 => 'S72.0', p_lado => 'derecho', p_cama => cama, p_ingreso_en => now() - interval '1 day',
    p_comorbilidades => '{hipertension}', p_sin_alergias_conocidas => true, p_anticoagulante => false) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.fila(estancia uuid) returns jsonb
language sql as $$ select app.censo_fila(e) from public.estancias e where e.id = estancia $$;
create or replace function pg_temp.vigentes(estancia uuid) returns integer
language sql as $$ select count(*)::integer from public.valoraciones where estancia_id = estancia and anulado_en is null $$;

-- ── Datos: dos unidades ────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000450a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000450a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000450b1', '00000000-0000-0000-0000-0000000450a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000450b2', '00000000-0000-0000-0000-0000000450a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000450b1', '00000000-0000-0000-0000-0000000450a1', 10, '{}'),
  ('00000000-0000-0000-0000-0000000450b2', '00000000-0000-0000-0000-0000000450a2', 10, '{}');
insert into public.camas (unidad_id, servicio_id, identificador, orden)
  select '00000000-0000-0000-0000-0000000450a1'::uuid, '00000000-0000-0000-0000-0000000450b1'::uuid, (100 + n)::text, n
    from generate_series(1, 4) n
  union all
  select '00000000-0000-0000-0000-0000000450a2'::uuid, '00000000-0000-0000-0000-0000000450b2'::uuid, (200 + n)::text, n
    from generate_series(1, 4) n;
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000450f1', false), ('00000000-0000-0000-0000-0000000450f2', false),
  ('00000000-0000-0000-0000-0000000450d1', true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000450e1', '00000000-0000-0000-0000-0000000450a1',
   '00000000-0000-0000-0000-0000000450b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000450f1'),
  ('00000000-0000-0000-0000-0000000450e2', '00000000-0000-0000-0000-0000000450a2',
   '00000000-0000-0000-0000-0000000450b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000450f2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000450c1', '00000000-0000-0000-0000-0000000450a1', '00000000-0000-0000-0000-0000000450b1', 'residente', 'Residente Prueba Uno'),
  ('00000000-0000-0000-0000-0000000450c2', '00000000-0000-0000-0000-0000000450a1', '00000000-0000-0000-0000-0000000450b1', 'residente', 'Residente Prueba Dos');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000450c1', '00000000-0000-0000-0000-0000000450a1', '00000000-0000-0000-0000-0000000450b1', null, 'R2'),
  ('00000000-0000-0000-0000-0000000450c2', '00000000-0000-0000-0000-0000000450a1', '00000000-0000-0000-0000-0000000450b1', null, 'R3');
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000450b1') as a;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000450d1', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;

-- ── 0. Estructura ──────────────────────────────────────────────────────────────
do $$
begin
  assert (select array_agg(e.enumlabel::text order by e.enumsortorder) from pg_enum e
           where e.enumtypid = 'public.resultado_valoracion'::regtype)
         = array['apto', 'no_apto', 'apto_con_recomendaciones'];
  assert has_function_privilege('authenticated', 'app.fn_deshacer_valoracion(uuid)', 'EXECUTE')
     and not has_function_privilege('anon', 'app.fn_deshacer_valoracion(uuid)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fn_corregir_recomendaciones(uuid, text, uuid)', 'EXECUTE')
     and not has_function_privilege('anon', 'app.fn_corregir_recomendaciones(uuid, text, uuid)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_quitar_detencion(uuid)', 'EXECUTE');
  -- La tabla nueva: RLS activo y forzado, sin escritura directa.
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.programar_detenciones'::regclass);
  assert not has_table_privilege('authenticated', 'public.programar_detenciones', 'INSERT')
     and not has_table_privilege('authenticated', 'public.programar_detenciones', 'UPDATE')
     and not has_table_privilege('authenticated', 'public.programar_detenciones', 'DELETE');
  -- Ninguna función viva habla de «condicionado» ni de la confirmación.
  assert not exists (select from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                      where n.nspname = 'app' and p.prokind = 'f'
                        and p.proname in ('fn_confirmar_programar', 'fn_condicionar_programar', 'fn_deshacer_condicion',
                                          'programar_condicion_viva', 'programacion_servicio'));
end $$;

-- ── 1. Capturar: «Apto» sin texto; con recomendaciones, texto obligatorio ──────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000450d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000450c1');
do $$
declare v public.valoraciones; f jsonb;
begin
  perform pg_temp.guardar('a1', pg_temp.ingresar('Uno', '4500000001', '101'));
  perform pg_temp.guardar('a2', pg_temp.ingresar('Dos', '4500000002', '102'));
  assert pg_temp.error_de(format($q$select app.fn_capturar_valoracion('%s', 'vpo', 'apto', p_nota => 'Medias')$q$,
                                 pg_temp.k('a1'))) like '22023:%Apto con recomendaciones%';
  assert pg_temp.error_de(format($q$select app.fn_capturar_valoracion('%s', 'vpo', 'apto_con_recomendaciones')$q$,
                                 pg_temp.k('a1'))) like '22023:%recomendaciones%';
  assert pg_temp.error_de(format($q$select app.fn_capturar_valoracion('%s', 'vpo', 'apto_con_recomendaciones', p_nota => '   ')$q$,
                                 pg_temp.k('a1'))) like '22023:%';
  assert pg_temp.error_de(format($q$select app.fn_capturar_valoracion('%s', 'vpo', 'apto_con_recomendaciones', p_nota => '%s')$q$,
                                 pg_temp.k('a1'), repeat('x', 501))) like '22023:%500%';
  -- Un texto largo (hasta 500) se guarda completo: ya no se recorta a 300.
  v := app.fn_capturar_valoracion(pg_temp.k('a1'), 'vpo', 'apto_con_recomendaciones',
                                  p_nota => '  Tomar antihipertensivo la mañana de la cirugía. ' || repeat('Medias compresivas. ', 20));
  assert length(v.nota) > 300 and v.nota like 'Tomar antihipertensivo%' and v.resultado = 'apto_con_recomendaciones', v::text;
  perform pg_temp.guardar('vpo_a1', v.id);
  -- Idempotente con su clave (en el servicio).
  v := app.fn_capturar_valoracion(pg_temp.k('a1'), 'vpa', 'apto_con_recomendaciones', p_nota => '2 paquetes globulares',
                                  p_clave_idempotencia => '00000000-0000-0000-0000-00000045aa01');
  assert (app.fn_capturar_valoracion(pg_temp.k('a1'), 'vpa', 'apto_con_recomendaciones', p_nota => 'otra',
                                     p_clave_idempotencia => '00000000-0000-0000-0000-00000045aa01')).id = v.id;
  perform pg_temp.guardar('vpa_a1', v.id);
  -- Lo que viaja con el paciente.
  f := pg_temp.fila(pg_temp.k('a1'));
  assert f #>> '{valoraciones,vpa,resultado}' = 'apto_con_recomendaciones'
     and f #>> '{valoraciones,vpa,nota}' = '2 paquetes globulares', f -> 'valoraciones';
  assert f -> 'avisos_programacion' ->> 1 = 'VPA con recomendaciones: 2 paquetes globulares', f -> 'avisos_programacion';
  assert f -> 'avisos_programacion' ->> 0 like 'VPO con recomendaciones: Tomar antihipertensivo%';
  -- «Apto» sin texto no da aviso.
  perform app.fn_capturar_valoracion(pg_temp.k('a2'), 'vpo', 'apto');
  assert pg_temp.fila(pg_temp.k('a2')) -> 'avisos_programacion' = '[]'::jsonb;
end $$;

-- ── 2. Deshacer: 10 min, quien la capturó o el jefe ────────────────────────────
do $$
declare v public.valoraciones;
begin
  v := app.fn_capturar_valoracion(pg_temp.k('a2'), 'vpa', 'apto');
  perform pg_temp.guardar('vpa_a2', v.id);
  assert (select count(*) from public.pendientes where estancia_id = pg_temp.k('a2') and tipo = 'vpa' and estado = 'abierto') = 0;
end $$;
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000450c2');
do $$
begin
  assert pg_temp.error_de(format($q$select app.fn_deshacer_valoracion('%s')$q$, pg_temp.k('vpa_a2'))) like '42501:%';
end $$;
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000450c1');
do $$
declare v public.valoraciones;
begin
  v := app.fn_deshacer_valoracion(pg_temp.k('vpa_a2'));
  assert v.anulado_en is not null and v.anulado_motivo = 'Se deshizo', v::text;
  -- Reabre el pendiente de la valoración (no queda otra vigente).
  assert (select count(*) from public.pendientes where estancia_id = pg_temp.k('a2') and tipo = 'vpa' and estado = 'abierto') = 1;
  -- Repetirlo no hace nada.
  assert (app.fn_deshacer_valoracion(pg_temp.k('vpa_a2'))).anulado_motivo = 'Se deshizo';
  v := app.fn_capturar_valoracion(pg_temp.k('a2'), 'vpa', 'apto');
  perform pg_temp.guardar('vpa_a2', v.id);
end $$;
reset role;
alter table public.valoraciones disable trigger user;
update public.valoraciones set creado_en = creado_en - interval '11 minutes' where id = pg_temp.k('vpa_a2');
alter table public.valoraciones enable trigger user;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000450d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000450c1');
do $$
begin
  assert pg_temp.error_de(format($q$select app.fn_deshacer_valoracion('%s')$q$, pg_temp.k('vpa_a2'))) like 'P0001:%';
end $$;

-- ── 3. Editar recomendaciones: la anterior queda anulada, la nueva vigente ─────
do $$
declare v public.valoraciones; f jsonb;
begin
  assert pg_temp.error_de(format($q$select app.fn_corregir_recomendaciones('%s', ' ')$q$, pg_temp.k('vpa_a1'))) like '22023:%';
  assert pg_temp.error_de(format($q$select app.fn_corregir_recomendaciones('%s', 'Algo')$q$, pg_temp.k('vpa_a2')))
         like '22023:%Solo%';
  v := app.fn_corregir_recomendaciones(pg_temp.k('vpa_a1'), '2 paquetes globulares cruzados y disponibles',
                                       '00000000-0000-0000-0000-00000045aa02');
  assert v.id <> pg_temp.k('vpa_a1') and v.resultado = 'apto_con_recomendaciones' and v.anulado_en is null
     and v.fecha = (select fecha from public.valoraciones where id = pg_temp.k('vpa_a1')), v::text;
  assert (select anulado_motivo from public.valoraciones where id = pg_temp.k('vpa_a1')) = 'Recomendaciones corregidas';
  assert (app.fn_corregir_recomendaciones(pg_temp.k('vpa_a1'), 'otra', '00000000-0000-0000-0000-00000045aa02')).id = v.id;
  -- La versión anterior ya no es la vigente.
  assert pg_temp.error_de(format($q$select app.fn_corregir_recomendaciones('%s', 'otra más')$q$, pg_temp.k('vpa_a1')))
         like 'PT409:%';
  f := pg_temp.fila(pg_temp.k('a1'));
  assert f #>> '{valoraciones,vpa,nota}' = '2 paquetes globulares cruzados y disponibles', f -> 'valoraciones';
  assert pg_temp.vigentes(pg_temp.k('a1')) = 2;
  -- Lo capturado no se edita ni se borra.
  assert pg_temp.error_de(format($q$update public.valoraciones set nota = 'x' where id = '%s'$q$, v.id)) like '42501:%';
end $$;

-- ── 4. La regla en la tabla: también para quien escribe por fuera de la función ──
reset role;
do $$
begin
  assert pg_temp.error_de(format($q$insert into public.valoraciones (unidad_id, servicio_id, estancia_id, tipo, resultado, fecha)
    values ('00000000-0000-0000-0000-0000000450a1', '00000000-0000-0000-0000-0000000450b1', '%s', 'vpo',
            'apto_con_recomendaciones', current_date)$q$, pg_temp.k('a2'))) like '23514:%';
  assert pg_temp.error_de(format($q$insert into public.valoraciones (unidad_id, servicio_id, estancia_id, tipo, resultado, fecha, nota)
    values ('00000000-0000-0000-0000-0000000450a1', '00000000-0000-0000-0000-0000000450b1', '%s', 'vpo',
            'apto', current_date, 'texto')$q$, pg_temp.k('a2'))) like '23514:%';
end $$;

-- ── 5. Entrega: los que se operan el día del corte con recomendaciones ──────────
do $$
declare c uuid; v_corte date := (select corte from app.periodo_de_la_entrega());
begin
  insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, solicitante_id, estado,
                               diagnostico_cie10)
  select e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', '00000000-0000-0000-0000-0000000450c1', 'programada',
         'S72.0'
    from public.estancias e where e.id in (pg_temp.k('a1'), pg_temp.k('a2'));
  insert into public.cirugia_preparacion (unidad_id, servicio_id, cirugia_id, estancia_id, fecha_cirugia)
  select c.unidad_id, c.servicio_id, c.id, c.estancia_id, v_corte
    from public.cirugias c where c.estancia_id in (pg_temp.k('a1'), pg_temp.k('a2'));
end $$;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000450d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000450c1');
do $$
declare g jsonb := app.entrega_de_guardia(); sec jsonb;
begin
  select x into sec from jsonb_array_elements(g -> 'secciones') x where x ->> 'clave' = 'programados';
  -- 0466: trae a todos los programados del corte; las recomendaciones van en su fila.
  assert sec ->> 'titulo' = 'Se operan hoy', sec::text;
  assert jsonb_array_length(sec -> 'pacientes') = 2, sec::text;
  assert (select x #>> '{valoraciones,vpa,nota}' from jsonb_array_elements(sec -> 'pacientes') x
           where x ->> 'estancia_id' = pg_temp.k('a1')::text) = '2 paquetes globulares cruzados y disponibles';
  assert (select x #>> '{valoraciones,vpo,resultado}' from jsonb_array_elements(sec -> 'pacientes') x
           where x ->> 'estancia_id' = pg_temp.k('a2')::text) = 'apto';
end $$;

-- ── 6. La vecina no ve ni toca nada ────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000450f2');
do $$
declare v public.valoraciones; b uuid;
begin
  assert not exists (select from public.valoraciones);
  assert not exists (select from public.programar_detenciones);
  assert pg_temp.error_de(format($q$select app.fn_deshacer_valoracion('%s')$q$, pg_temp.k('vpo_a1'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_corregir_recomendaciones('%s', 'x')$q$, pg_temp.k('vpo_a1'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_capturar_valoracion('%s', 'vpo', 'apto')$q$, pg_temp.k('a1'))) like 'P0002:%';
  assert not exists (select from jsonb_array_elements(app.entrega_de_guardia() -> 'secciones') s,
                                 jsonb_array_elements(s -> 'pacientes') p);
  -- La misma clave de idempotencia de A sirve en B: es por servicio.
  b := pg_temp.ingresar('Vecina', '4500000003', '201');
  v := app.fn_capturar_valoracion(b, 'vpa', 'apto_con_recomendaciones', p_nota => 'Ayuno de 8 horas',
                                  p_clave_idempotencia => '00000000-0000-0000-0000-00000045aa01');
  assert v.estancia_id = b and v.servicio_id = '00000000-0000-0000-0000-0000000450b2', v::text;
  assert (select count(*) from public.valoraciones) = 1;
end $$;
reset role;
do $$
begin
  assert (select count(*) from public.valoraciones where clave_idempotencia = '00000000-0000-0000-0000-00000045aa01') = 2;
end $$;

rollback;
