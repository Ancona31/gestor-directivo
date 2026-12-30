-- Pruebas de 0940–0942 (Quirófano, Q3B: cierre, suspensión y cancelación). Dos unidades: A (Ortopedia
-- A, la que se prueba) y B (Ortopedia B, la vecina, en otra zona horaria).
-- 0. Forma: RLS forzada, sin escritura directa, auditoría, causas oficiales (19 + 5), lo interno sin
--    grant, ninguna función recibe unidad ni servicio.
-- 1. Cerrar (el residente SÍ cierra): sin tipo de herida no se cierra; la Rx de control nace sola
--    (0139); la Hb de control solo con más de 100 ml (con 100, no); la programación viva se queda
--    (el check de 0013 ya no estorba); con material pedido, hay que palomearlo; lo usado se guarda.
--    0964: el internado dice «¿Cómo sale?» (obligatorio; en evolución, por qué; «por petición del
--    médico de base», con su razón) y queda su salida del operado de Piso (app.fn_salida_operado).
-- 2. El QR (tokens impresos antes de 0966, que siguen sirviendo): se canjea con la sesión del mismo
--    servicio, se consume al cerrar y ya no acepta cierre; el de la vecina no abre.
-- 3. Suspender: causa oficial obligatoria (la de cancelación no vale en suspensión); libera la
--    programación; la suspendida vuelve a «Suspendidas» con su causa y sale de la cola de Piso;
--    «Mis solicitudes» muestra la causa; se reprograma sin recapturar (solo el jefe).
-- 4. Cancelar: no vuelve a ninguna cola.
-- 5. «Sin cierre registrado»: fin programado + 6 h, al leer; el cierre tardío queda marcado.
-- 6. La vecina no ve ni toca nada de A (lecturas directas, cada función con ids de A).
-- Sin depender de la hora: lo «de hoy» se programa hoy (de la unidad) y las horas reales del cierre
-- son relativas a now(); lo que necesita otra hora se mueve a mano (como superusuario).
begin;
\ir lib/sin_pantalla.sql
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
-- Un token de cierre como lo emiten la hoja quirúrgica y el paquete de urgencia (0952: la pieza
-- común app.token_cierre_nuevo, interna; aquí como superusuario).
create or replace function pg_temp.token_de(p_cirugia uuid) returns text
language sql as $$
  select app.token_cierre_nuevo(c.id, c.servicio_id, c.unidad_id) from public.cirugias c where c.id = p_cirugia
$$;
-- El QR estable de la cirugía (0966), como lo imprime la hoja.
create or replace function pg_temp.qr(p_cirugia uuid) returns text
language sql security definer as $$ select codigo_qr from public.cirugias where id = p_cirugia $$;
create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000000940' || n)::uuid $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true),
         set_config('request.jwt.claims', '', true)
$$;
create or replace function pg_temp.cuenta(usuario uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', usuario::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true)
$$;
create temp table k (nombre text primary key, id uuid, texto text);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.kt(n text) returns text language sql as $$ select texto from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid, t text default null) returns uuid
language sql as $$
  insert into k values (n, v, t) on conflict (nombre) do update set id = excluded.id, texto = excluded.texto
  returning id
$$;
create temp table dias (unidad text primary key, hoy date, zona text);
create or replace function pg_temp.hoy(unidad text) returns date
language sql stable as $$ select d.hoy from dias d where d.unidad = hoy.unidad $$;
create or replace function pg_temp.t(unidad text, fecha date, minuto integer) returns timestamptz
language sql stable as $$
  select (fecha::timestamp + make_interval(mins => minuto)) at time zone (select d.zona from dias d where d.unidad = t.unidad)
$$;
create or replace function pg_temp.sh(unidad text, abreviatura text) returns uuid
language sql stable security definer as $$
  select h.id from public.servicios_hospital h
   where h.unidad_id = pg_temp.u(unidad) and h.abreviatura = sh.abreviatura and h.quitado_en is null
$$;
create or replace function pg_temp.ingresar(nombre text, nss text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura de prueba',
    p_ingreso_en => now() - interval '1 day', p_comorbilidades => '{}', p_sin_alergias_conocidas => true,
    p_anticoagulante => false, p_requiere_protocolo => true) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.completar(est uuid) returns void
language plpgsql as $$
begin
  perform app.fn_capturar_laboratorios(est, 13, 12, 250000, 100, null, now() - interval '1 hour', 'prequirurgico', null,
                                       gen_random_uuid());
  perform app.fn_resolver_pendiente(p.id, 'Ya está') from public.pendientes p
   where p.estancia_id = est and p.estado = 'abierto' and p.tipo in ('ecg', 'rx_torax', 'rx_lesion');
  perform app.fn_capturar_valoracion(est, 'vpa', 'apto',
    (select d.hoy from dias d where pg_temp.u(d.unidad) = (select e.unidad_id from public.estancias e where e.id = est)),
    null, null, gen_random_uuid(), null);
end $$;
-- Una solicitud de consulta externa completa (Q2B), como en 904.
create or replace function pg_temp.solicitar(unidad text, nss text, nombre text) returns uuid
language sql as $$
  select app.fn_solicitar_externa(
    jsonb_build_object('nss', nss, 'agregado', '1M1985OR', 'nombre', nombre, 'edad', 41, 'telefono', '9990000001'),
    jsonb_build_object('diagnostico_cie10', 'S52.3', 'diagnostico_texto', 'Fractura de radio derecho',
                       'procedimiento_cie9', '79.32', 'procedimiento_texto', 'RAFI de radio',
                       'lado', 'derecho', 'prioritaria', false, 'ruta', 'ambulatoria'),
    jsonb_build_object('laboratorios', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy(unidad) - 20),
                       'vpo', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy(unidad) - 30),
                       'vpa', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy(unidad) - 10)),
    '{"tiene": false}'::jsonb, '{"requiere": false}'::jsonb, gen_random_uuid())
$$;
create or replace function pg_temp.cirugia_de(solicitud uuid) returns uuid
language sql security definer as $$ select cirugia_id from public.solicitudes_externa where id = solicitud $$;
create or replace function pg_temp.cx(id uuid) returns public.cirugias
language sql security definer as $$ select * from public.cirugias c where c.id = cx.id $$;
create or replace function pg_temp.estado(est uuid) returns text
language sql security definer as $$ select estado::text from public.estancias where id = est $$;
create or replace function pg_temp.prog(id uuid) returns public.programaciones_quirofano
language sql security definer as $$ select * from public.programaciones_quirofano p where p.id = prog.id $$;
create or replace function pg_temp.pendiente(est uuid, clave text) returns text
language sql security definer as $$
  select string_agg(p.tipo::text || ':' || p.estado::text, ',') from public.pendientes p
   where p.estancia_id = est and p.regla_clave = clave
$$;
-- Un cierre completo con lo mínimo (el caso normal: «fue la planeada», sin complicaciones).
-- 0964: el internado dice cómo sale (de fábrica aquí, alta; la consulta externa no lo usa).
create or replace function pg_temp.cierre(sangrado integer, herida text default 'limpia',
                                          material jsonb default '[]', sale text default 'alta') returns jsonb
language sql stable as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'fue_la_planeada', true, 'complicaciones', false, 'sangrado_ml', sangrado,
    'entrada', now() - interval '3 hours', 'salida', now() - interval '1 hour', 'mayor', true,
    'herida', herida, 'material', material, 'sale', sale, 'destino', 'casa',
    -- 1241: quién operó es obligatorio (aquí no hay cirujano programado).
    'cirujano_id', pg_temp.u('c5')))
$$;
create or replace function pg_temp.hash(token text) returns bytea
language sql immutable as $$ select pg_catalog.sha256(convert_to(token, 'UTF8')) $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
-- A (a1): Ortopedia A (b1): jefe e1 (cuenta f1), médico de base c5 (equipo d5), residente c6
--         (equipo d6).
-- B (a2): Ortopedia B (b2): jefe e2 (cuenta f2), residente c8 (equipo d8).
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B', 'America/Tijuana');
insert into dias select x, app.hoy_de_la_unidad(pg_temp.u(x)), app.zona_horaria_unidad(pg_temp.u(x))
  from unnest(array['a1', 'a2']) x;
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 40, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), false from unnest(array['f1', 'f2']) x;
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), true from unnest(array['d5', 'd6', 'd8']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Cinco', null),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Seis', null),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Residente Ocho', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '90940005');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'R2'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'R2');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d5'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c5'), true, false, 'pin', true),
  (pg_temp.u('d6'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c6'), true, false, 'pin', true),
  (pg_temp.u('d8'), pg_temp.u('b2'), pg_temp.u('a2'), 'personal', pg_temp.u('c8'), true, false, 'pin', true);
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
grant select on dias to authenticated;

-- ── 0. Forma ───────────────────────────────────────────────────────────────────────────────────
do $$
declare
  t text;
  f text;
begin
  foreach t in array array['cirugia_suspensiones', 'cirugia_material_usado'] loop
    assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = ('public.' || t)::regclass), t;
    assert has_table_privilege('authenticated', 'public.' || t, 'SELECT'), t;
    assert not has_table_privilege('authenticated', 'public.' || t, 'INSERT'), t;
    assert not has_table_privilege('authenticated', 'public.' || t, 'UPDATE'), t;
    assert not has_table_privilege('authenticated', 'public.' || t, 'DELETE'), t;
    assert not has_table_privilege('anon', 'public.' || t, 'SELECT'), t;
    assert exists (select from pg_trigger where tgname = 'auditar' and tgrelid = ('public.' || t)::regclass), t;
  end loop;
  -- Las causas oficiales: 19 de suspensión en 5 grupos y 5 de cancelación.
  assert cardinality(app.causas_de('suspendida')) = 19, 'diecinueve de suspensión';
  assert cardinality(app.causas_de('cancelada')) = 5, 'cinco de cancelación';
  assert (select count(distinct grupo) from app.causas_oficiales() where tipo = 'suspendida') = 5;
  assert app.causa_con_grupo('falta_insumos') = 'Material · falta de insumos', app.causa_con_grupo('falta_insumos');
  assert app.causa_con_grupo('negativa_paciente') = 'Negativa del paciente';
  -- El check de 0013 ya no exige «programada» para tener programación: también la realizada.
  assert not exists (select from pg_constraint c where c.conrelid = 'public.cirugias'::regclass
                        and pg_get_constraintdef(c.oid) ~ 'programacion_actual_id IS NULL\) OR \(estado = ''programada''::estado_cirugia\)\)$');
  assert exists (select from pg_constraint where conname = 'cirugias_programacion_viva');
  -- Lo interno no lo ejecuta la app.
  foreach f in array array['app.token_cierre_nuevo(uuid, uuid, uuid)', 'app.consumir_tokens_cierre(uuid, uuid)',
                           'app.cirugia_para_cerrar(uuid, uuid)', 'app.quirofano_sin_cierre_horas(uuid)',
                           'app.cirugia_tope_cierre(public.cirugias)', 'app.programacion_viva_de(public.cirugias)'] loop
    assert not has_function_privilege('authenticated', f, 'EXECUTE'), f;
  end loop;
  foreach f in array array['app.fn_cerrar_cirugia(uuid, jsonb, text, uuid)',
                           'app.fn_suspender(uuid, text, text, text, text, text, uuid, text[])',
                           'app.fn_ms_reprogramar(uuid, uuid, date, public.turno_quirurgico, smallint, boolean, integer, uuid, boolean, boolean, jsonb)',
                           'app.cirugia_de_qr(text)', 'app.cierre_de_cirugia(uuid)', 'app.cola_suspendidas()',
                           'app.sin_cierre_registrado()'] loop
    assert has_function_privilege('authenticated', f, 'EXECUTE'), f;
    assert not has_function_privilege('anon', f, 'EXECUTE'), f;
  end loop;
  assert not exists (select from pg_proc p
                      where p.pronamespace = 'app'::regnamespace
                        and p.proname in ('fn_cerrar_cirugia', 'fn_suspender', 'fn_ms_reprogramar', 'cirugia_de_qr',
                                          'cierre_de_cirugia', 'cola_suspendidas', 'sin_cierre_registrado')
                        and exists (select from unnest(p.proargnames) a where a in ('p_unidad', 'p_servicio', 'p_servicio_id')));
end $$;

-- Una causa que no es de la lista (o de otro tipo) no entra ni a mano.
do $$
begin
  assert pg_temp.error_de($q$insert into public.cirugia_suspensiones (unidad_id, servicio_id, cirugia_id, tipo, grupo,
      causa, registrada_por, via) values ('00000000-0000-0000-0000-000000094aa1', '00000000-0000-0000-0000-000000094ab1',
      gen_random_uuid(), 'cancelada', null, 'falta_insumos', '00000000-0000-0000-0000-000000094ae1', 'mano')$q$)
    like '23514:%', 'causa de suspensión en una cancelada';
end $$;

-- ── Hospitales: cada jefe estrena el suyo; A con dos salas fijas, B con una. ──
set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert app.fn_estrenar_quirofano() = pg_temp.u('b1');
  perform pg_temp.guardar('s1', app.fn_guardar_sala(null, jsonb_build_object(
    'nombre', 'Sala 1', 'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'),
    'opera_fin_de_semana', true, 'fija', pg_temp.sh('a1', 'TyO')), null));
  perform pg_temp.guardar('s2', app.fn_guardar_sala(null, jsonb_build_object(
    'nombre', 'Sala 2', 'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'),
    'opera_fin_de_semana', true, 'fija', pg_temp.sh('a1', 'TyO')), null));
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert app.fn_estrenar_quirofano() = pg_temp.u('b2');
  perform pg_temp.guardar('sb', app.fn_guardar_sala(null, jsonb_build_object(
    'nombre', 'Sala B', 'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'),
    'opera_fin_de_semana', true, 'fija', pg_temp.sh('a2', 'TyO')), null));
end $$;

-- Las tres son la sala propia de su servicio: ahí se reprograma por turno (1200).
reset role;
insert into public.sala_servicios_permitidos (unidad_id, servicio_id, sala_id, servicio_hospital_id)
  select s.unidad_id, s.servicio_id, s.id, s.fija_servicio_hospital_id from public.salas s
   where s.id in (pg_temp.k('s1'), pg_temp.k('s2'), pg_temp.k('sb'));
update public.salas set admite = 'lista' where id in (pg_temp.k('s1'), pg_temp.k('s2'), pg_temp.k('sb'));
set local role authenticated;

-- Pacientes: P1–P4 de Piso en A; X1 y X2 de consulta externa en A (los manda el médico de base);
-- PB de Piso en B.
do $$
begin
  perform pg_temp.como(pg_temp.u('d6'));
  perform pg_temp.guardar('p1', pg_temp.ingresar('Uno', '9000000101'));
  perform pg_temp.completar(pg_temp.k('p1'));
  perform pg_temp.guardar('p2', pg_temp.ingresar('Dos', '9000000102'));
  perform pg_temp.completar(pg_temp.k('p2'));
  perform pg_temp.guardar('p3', pg_temp.ingresar('Tres', '9000000103'));
  perform pg_temp.completar(pg_temp.k('p3'));
  perform pg_temp.guardar('p4', pg_temp.ingresar('Cuatro', '9000000104'));
  perform pg_temp.completar(pg_temp.k('p4'));
  perform pg_temp.guardar('p5', pg_temp.ingresar('Cinco', '9000000108'));
  perform pg_temp.completar(pg_temp.k('p5'));
  perform pg_temp.guardar('p6', pg_temp.ingresar('Seis', '9000000109'));
  perform pg_temp.completar(pg_temp.k('p6'));
  perform pg_temp.como(pg_temp.u('d5'));
  perform pg_temp.guardar('sx1', pg_temp.solicitar('a1', '9000000105', 'Externa Uno'));
  perform pg_temp.guardar('sx2', pg_temp.solicitar('a1', '9000000106', 'Externa Dos'));
  perform pg_temp.como(pg_temp.u('d8'));
  perform pg_temp.guardar('pb', pg_temp.ingresar('Vecino', '9000000107'));
  perform pg_temp.completar(pg_temp.k('pb'));
end $$;
reset role;
do $$
begin
  perform pg_temp.guardar('x1', pg_temp.cirugia_de(pg_temp.k('sx1')));
  perform pg_temp.guardar('x2', pg_temp.cirugia_de(pg_temp.k('sx2')));
  assert pg_temp.estado(pg_temp.k('p1')) = 'listo_para_programar', pg_temp.estado(pg_temp.k('p1'));
  assert pg_temp.estado(pg_temp.k('pb')) = 'listo_para_programar';
end $$;

-- El jefe de A programa todo HOY (Sala 1: 08:00, 10:30, 13:00, 15:00, 17:00; Sala 2: 08:00); el de B,
-- su paciente hoy.
set local role authenticated;
do $$
declare
  h date := pg_temp.hoy('a1');
  r jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := pg_temp.programar_por_hora(null, pg_temp.k('p1'), pg_temp.k('s1'), pg_temp.t('a1', h, 480), 120,
                        p_procedimiento_cie9 => '81.54', p_procedimiento_texto => 'ATR derecha de prueba',
                        p_diagnostico_cie10 => 'M17.1', p_diagnostico_texto => 'Gonartrosis derecha de prueba');
  perform pg_temp.guardar('c1', (r ->> 'cirugia_id')::uuid);
  perform pg_temp.guardar('pr1', (r ->> 'programacion_id')::uuid);
  r := pg_temp.programar_por_hora(null, pg_temp.k('p2'), pg_temp.k('s1'), pg_temp.t('a1', h, 630), 120,
                        p_procedimiento_cie9 => '81.54', p_procedimiento_texto => 'ATR derecha de prueba',
                        p_diagnostico_cie10 => 'M17.1', p_diagnostico_texto => 'Gonartrosis derecha de prueba');
  perform pg_temp.guardar('c2', (r ->> 'cirugia_id')::uuid);
  perform pg_temp.guardar('pr2', (r ->> 'programacion_id')::uuid);
  r := pg_temp.programar_por_hora(pg_temp.k('x1'), null, pg_temp.k('s1'), pg_temp.t('a1', h, 780), 90);
  perform pg_temp.guardar('prx1', (r ->> 'programacion_id')::uuid);
  r := pg_temp.programar_por_hora(null, pg_temp.k('p3'), pg_temp.k('s1'), pg_temp.t('a1', h, 900), 90,
                        p_procedimiento_cie9 => '81.54', p_procedimiento_texto => 'ATR derecha de prueba',
                        p_diagnostico_cie10 => 'M17.1', p_diagnostico_texto => 'Gonartrosis derecha de prueba');
  perform pg_temp.guardar('c3', (r ->> 'cirugia_id')::uuid);
  perform pg_temp.guardar('pr3', (r ->> 'programacion_id')::uuid);
  r := pg_temp.programar_por_hora(pg_temp.k('x2'), null, pg_temp.k('s1'), pg_temp.t('a1', h, 1020), 90);
  perform pg_temp.guardar('prx2', (r ->> 'programacion_id')::uuid);
  r := pg_temp.programar_por_hora(null, pg_temp.k('p4'), pg_temp.k('s2'), pg_temp.t('a1', h, 480), 120,
                        p_procedimiento_cie9 => '81.54', p_procedimiento_texto => 'ATR derecha de prueba',
                        p_diagnostico_cie10 => 'M17.1', p_diagnostico_texto => 'Gonartrosis derecha de prueba');
  perform pg_temp.guardar('c4', (r ->> 'cirugia_id')::uuid);
  perform pg_temp.guardar('pr4', (r ->> 'programacion_id')::uuid);
  -- P5 y P6, mañana en la Sala 2 (no se operan por causas del paciente).
  r := pg_temp.programar_por_hora(null, pg_temp.k('p5'), pg_temp.k('s2'), pg_temp.t('a1', h + 1, 480), 120,
                        p_procedimiento_cie9 => '81.54', p_procedimiento_texto => 'ATR derecha de prueba',
                        p_diagnostico_cie10 => 'M17.1', p_diagnostico_texto => 'Gonartrosis derecha de prueba');
  perform pg_temp.guardar('c5', (r ->> 'cirugia_id')::uuid);
  r := pg_temp.programar_por_hora(null, pg_temp.k('p6'), pg_temp.k('s2'), pg_temp.t('a1', h + 1, 630), 120,
                        p_procedimiento_cie9 => '81.54', p_procedimiento_texto => 'ATR derecha de prueba',
                        p_diagnostico_cie10 => 'M17.1', p_diagnostico_texto => 'Gonartrosis derecha de prueba');
  perform pg_temp.guardar('c6', (r ->> 'cirugia_id')::uuid);
  assert pg_temp.estado(pg_temp.k('p1')) = 'programado';
  perform pg_temp.cuenta(pg_temp.u('f2'));
  r := pg_temp.programar_por_hora(null, pg_temp.k('pb'), pg_temp.k('sb'), pg_temp.t('a2', pg_temp.hoy('a2'), 480), 120,
                        p_procedimiento_cie9 => '81.54', p_procedimiento_texto => 'ATR derecha de prueba',
                        p_diagnostico_cie10 => 'M17.1', p_diagnostico_texto => 'Gonartrosis derecha de prueba');
  perform pg_temp.guardar('cb', (r ->> 'cirugia_id')::uuid);
end $$;
reset role;
-- P1 pidió material (el vale ya confirmado); el QR de las hojas de P1 y de PB (los imprime Q3A).
insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, estancia_id, nombre, estado,
                                         confirmada_en, confirmada_via)
  values (pg_temp.u('a1'), pg_temp.u('b1'), 'piso', pg_temp.k('c1'), pg_temp.k('p1'), 'DHS', 'confirmado', now(), 'jefe');
do $$
begin
  perform pg_temp.guardar('tok1', null, pg_temp.token_de(pg_temp.k('c1')));
  perform pg_temp.guardar('tok1b', null, pg_temp.token_de(pg_temp.k('c1')));
  perform pg_temp.guardar('tokb', null, pg_temp.token_de(pg_temp.k('cb')));
  -- Sin cierre (P4): su programación se pasa a hace dos días (como si nadie la hubiera cerrado).
  update public.programaciones_quirofano
     set inicio = now() - interval '2 days', fin = now() - interval '2 days' + interval '2 hours',
         fecha = pg_temp.hoy('a1') - 2
   where id = pg_temp.k('pr4');
  -- P2 terminó hace una hora (dentro del tope): en la Sala 2, para no encimarse con nada.
  update public.programaciones_quirofano
     set sala_id = pg_temp.k('s2'), inicio = now() - interval '3 hours', fin = now() - interval '1 hour',
         fecha = app.fecha_local(now() - interval '3 hours', (select d.zona from dias d where d.unidad = 'a1'))
   where id = pg_temp.k('pr2');
end $$;

-- ── 1 y 2. Cerrar con el QR: el residente ──────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  r jsonb;
  f jsonb;
begin
  -- El residente escanea: el token lo lleva a la cirugía de su servicio.
  perform pg_temp.como(pg_temp.u('d6'));
  assert app.cirugia_de_qr(pg_temp.kt('tok1')) = pg_temp.k('c1');
  assert pg_temp.error_de(format('select app.cirugia_de_qr(%L)', 'no-existe'))
    like 'P0002:%', 'un token que no existe no abre';
  -- El formulario: viene sin tipo de herida; el material pedido; mayor precargada.
  f := app.cierre_de_cirugia(pg_temp.k('c1'));
  assert f ->> 'paciente' = 'Paciente Uno' and (f ->> 'cerrable')::boolean, f::text;
  assert f -> 'material' -> 0 ->> 'descripcion' = 'DHS', f::text;
  assert f ->> 'herida' is null and f -> 'cierre' = 'null'::jsonb, f::text;
  -- Sin tipo de herida no se cierra (siempre lo elige el médico).
  assert pg_temp.error_de(format('select app.fn_cerrar_cirugia(%L, %L, %L)', pg_temp.k('c1'),
           pg_temp.cierre(200) - 'herida', 'qr')) like '22023: Falta elegir el tipo de herida%';
  assert pg_temp.error_de(format('select app.fn_cerrar_cirugia(%L, %L, %L)', pg_temp.k('c1'),
           pg_temp.cierre(200, 'limpia_o_no'), 'qr')) like '22023: Falta elegir el tipo de herida%';
  -- 1290: con material pedido y sin palomear, el cierre no se detiene por eso (sigue a lo que falta).
  assert pg_temp.error_de(format('select app.fn_cerrar_cirugia(%L, %L, %L)', pg_temp.k('c1'),
           pg_temp.cierre(200) - 'sale', 'qr')) like '22023: Falta decir cómo sale%';
  -- Las horas: la salida no antes que la entrada.
  assert pg_temp.error_de(format('select app.fn_cerrar_cirugia(%L, %L, %L)', pg_temp.k('c1'),
           pg_temp.cierre(200) || jsonb_build_object('salida', now() - interval '4 hours'), 'qr'))
    like '22023: La salida debe ser después de la entrada%';
  -- 0964: internado: «¿Cómo sale?» es obligatorio; en evolución, por qué; por petición del médico de
  -- base, con su razón escrita. El formulario sabe que está internado.
  assert (f ->> 'internado')::boolean, f::text;
  assert pg_temp.error_de(format('select app.fn_cerrar_cirugia(%L, %L, %L)', pg_temp.k('c1'),
           pg_temp.cierre(200, 'contaminada', '[{"descripcion": "DHS", "cantidad": 1}]') - 'sale', 'qr'))
    like '22023: Falta decir cómo sale%';
  assert pg_temp.error_de(format('select app.fn_cerrar_cirugia(%L, %L, %L)', pg_temp.k('c1'),
           pg_temp.cierre(200, 'contaminada', '[{"descripcion": "DHS", "cantidad": 1}]', 'se_va'), 'qr'))
    like '22023: Falta decir cómo sale%';
  assert pg_temp.error_de(format('select app.fn_cerrar_cirugia(%L, %L, %L)', pg_temp.k('c1'),
           pg_temp.cierre(200, 'contaminada', '[{"descripcion": "DHS", "cantidad": 1}]', 'en_evolucion'), 'qr'))
    like '22023: Falta decir por qué sigue en evolución%';
  assert pg_temp.error_de(format('select app.fn_cerrar_cirugia(%L, %L, %L)', pg_temp.k('c1'),
           pg_temp.cierre(200, 'contaminada', '[{"descripcion": "DHS", "cantidad": 1}]', 'en_evolucion')
             || '{"razon": "peticion_base", "razon_texto": "   "}', 'qr'))
    like '22023: Escribe la razón del médico de base%';
  -- Cierra: 200 ml (más de 100: Hb de control), herida contaminada, el DHS usado; sigue en evolución
  -- por petición del médico de base.
  r := app.fn_cerrar_cirugia(pg_temp.k('c1'),
         pg_temp.cierre(200, 'contaminada', '[{"descripcion": "DHS", "cantidad": 1, "de_solicitud": true},
                                             {"clave": "060.200", "descripcion": "Tornillo de compresión", "cantidad": 2}]',
                        'en_evolucion')
           || '{"razon": "peticion_base", "razon_texto": "Vigilar el colgajo dos días"}',
         'qr', pg_temp.u('91'));
  assert r ->> 'sale' = 'en_evolucion'
         and r ->> 'sale_motivo' = 'Por petición del médico de base: Vigilar el colgajo dos días', r::text;
  assert r ->> 'estado' = 'realizada' and (r ->> 'rx_control')::boolean and (r ->> 'hb_control')::boolean, r::text;
  assert (r ->> 'material')::integer = 2, r::text;
  -- Doble toque: no cierra dos veces.
  assert (app.fn_cerrar_cirugia(pg_temp.k('c1'), pg_temp.cierre(200), 'qr', pg_temp.u('91')) ->> 'repetido')::boolean;
  -- El QR ya no sirve (los dos tokens de la cirugía se consumieron).
  assert pg_temp.error_de(format('select app.cirugia_de_qr(%L)', pg_temp.kt('tok1')))
    like 'P0001: Esta cirugía ya se cerró%';
  assert pg_temp.error_de(format('select app.cirugia_de_qr(%L)', pg_temp.kt('tok1b')))
    like 'P0001: Esta cirugía ya se cerró%';
  -- Ya cerrada, no se cierra ni se suspende otra vez.
  assert pg_temp.error_de(format('select app.fn_cerrar_cirugia(%L, %L, %L)', pg_temp.k('c1'),
           pg_temp.cierre(50), 'mano')) like 'P0001: Esta cirugía ya se cerró%';
  assert pg_temp.error_de(format('select app.fn_suspender(%L, %L, %L)', pg_temp.k('c1'), 'suspendida',
           'falta_insumos')) like 'P0001: Esta cirugía ya se cerró%';
  -- Lo que se ve después.
  f := app.cierre_de_cirugia(pg_temp.k('c1'));
  assert f -> 'cierre' ->> 'herida' = 'contaminada' and f -> 'cierre' ->> 'por' = 'Residente Seis'
         and f -> 'cierre' ->> 'via' = 'qr', f::text;
  assert jsonb_array_length(f -> 'cierre' -> 'material') = 2, f::text;
  assert f -> 'cierre' -> 'sale' ->> 'salida' = 'en_evolucion', f::text;
  -- El médico de base cierra el de P2 a mano: 100 ml (no pasa de 100: sin Hb), dentro del tope.
  perform pg_temp.como(pg_temp.u('d5'));
  r := app.fn_cerrar_cirugia(pg_temp.k('c2'), pg_temp.cierre(100, 'limpia', '[]', 'prealta'), 'mano');
  assert (r ->> 'rx_control')::boolean and not (r ->> 'hb_control')::boolean and not (r ->> 'tardio')::boolean, r::text;
end $$;
reset role;
-- 0964: la salida del operado quedó con la función de Piso (fn_salida_operado): Piso ya no pide
-- «Marcar salida del operado» y el paciente queda como si lo hubiera marcado ahí.
do $$
begin
  assert (select string_agg(so.salida || ':' || coalesce(so.motivo, ''), ',') from public.salidas_operado so
           where so.cirugia_id = pg_temp.k('c1'))
         = 'en_evolucion:Por petición del médico de base: Vigilar el colgajo dos días';
  assert (select e.estado::text || '|' || e.estado_motivo from public.estancias e where e.id = pg_temp.k('p1'))
         = 'en_evolucion|Por petición del médico de base: Vigilar el colgajo dos días';
  assert (select count(*) from public.salidas_operado so where so.cirugia_id = pg_temp.k('c2') and so.salida = 'prealta') = 1;
  assert pg_temp.estado(pg_temp.k('p2')) = 'prealta', pg_temp.estado(pg_temp.k('p2'));
end $$;
do $$
declare
  c public.cirugias := pg_temp.cx(pg_temp.k('c1'));
begin
  -- Realizada CON su programación viva (historia): el check de 0013 ya no lo impide.
  assert c.estado = 'realizada' and c.programacion_actual_id = pg_temp.k('pr1'), c::text;
  assert (pg_temp.prog(pg_temp.k('pr1'))).liberada_en is null;
  assert c.cerrada_por = pg_temp.u('c6') and c.cerrada_via = 'qr' and c.herida = 'contaminada' and c.sangrado_ml = 200;
  assert c.fue_la_planeada and not c.complicaciones and c.mayor_medico;
  -- Piso: Rx de control (0139) y Hb de control (> 100 ml) nacieron; P2, solo la Rx.
  assert pg_temp.pendiente(pg_temp.k('p1'), 'rxc_' || replace(c.id::text, '-', '')) = 'rx_control:abierto';
  assert pg_temp.pendiente(pg_temp.k('p1'), 'hbc_' || replace(c.id::text, '-', '')) = 'hb_posquirurgica:abierto';
  assert pg_temp.pendiente(pg_temp.k('p2'), 'rxc_' || replace(pg_temp.k('c2')::text, '-', '')) = 'rx_control:abierto';
  assert pg_temp.pendiente(pg_temp.k('p2'), 'hbc_' || replace(pg_temp.k('c2')::text, '-', '')) is null,
    'con 100 ml no se pide Hb';
  assert not exists (select from public.pendientes p where p.estancia_id = pg_temp.k('p2') and p.tipo = 'hb_posquirurgica');
  assert (select count(*) from public.cirugia_material_usado u where u.cirugia_id = c.id) = 2;
  assert (select count(*) from privado.tokens_recurso t where t.recurso_id = c.id and t.consumido_en is null) = 0;
  -- El token de B sigue vivo.
  assert exists (select from privado.tokens_recurso t where t.recurso_id = pg_temp.k('cb') and t.consumido_en is null);
end $$;

-- ── 3. Suspender: X1 (consulta externa) y P3 (Piso) ─────────────────────────────────────────────
set local role authenticated;
do $$
declare
  r jsonb;
  q jsonb;
  m record;
begin
  perform pg_temp.como(pg_temp.u('d6'));
  -- Causa obligatoria y de la lista de su tipo.
  assert pg_temp.error_de(format('select app.fn_suspender(%L, %L, %L)', pg_temp.k('x1'), 'suspendida', null))
    like '22023: Falta la causa%';
  assert pg_temp.error_de(format('select app.fn_suspender(%L, %L, %L)', pg_temp.k('x1'), 'suspendida',
           'negativa_paciente')) like '22023: Falta la causa%', 'la de cancelación no vale al suspender';
  assert pg_temp.error_de(format('select app.fn_suspender(%L, %L, %L)', pg_temp.k('x1'), 'pospuesta',
           'falta_insumos')) like '22023:%';
  r := app.fn_suspender(pg_temp.k('x1'), 'suspendida', 'falta_insumos', null, 'Llegan las brocas el lunes', 'qr',
                        pg_temp.u('92'));
  assert r ->> 'causa_texto' = 'Material · falta de insumos', r::text;
  assert (app.fn_suspender(pg_temp.k('x1'), 'suspendida', 'falta_insumos', null, null, 'qr', pg_temp.u('92'))
          ->> 'repetido')::boolean, 'doble toque';
  -- Causa NO inherente al paciente: vuelve listo (y reprogramable en «Suspendidas»).
  r := app.fn_suspender(pg_temp.k('c3'), 'suspendida', 'falta_tiempo_quirurgico', null, null, 'mano');
  assert r ->> 'estado_paciente' = 'listo_para_programar' and not (r ->> 'inherente')::boolean, r::text;
  -- Causa INHERENTE al paciente: queda detenido (no listo) hasta rehacer lo que falte.
  r := app.fn_suspender(pg_temp.k('c5'), 'suspendida', 'patologia_agregada', 'Fiebre de 38.5', null, 'mano');
  assert (r ->> 'inherente')::boolean and r ->> 'estado_paciente' <> 'listo_para_programar', r::text;
  -- La pestaña «Suspendidas»: las dos, con su causa; P3 ya no está en la cola de Piso.
  q := app.cola_suspendidas();
  assert jsonb_array_length(q) = 3, q::text;
  assert exists (select from jsonb_array_elements(q) x where (x ->> 'cirugia_id')::uuid = pg_temp.k('c5')
                   and not (x -> 'suspension' ->> 'reprogramable')::boolean and (x -> 'suspension' ->> 'inherente')::boolean
                   and x -> 'suspension' ->> 'motivo' like 'Todavía no está listo%'), q::text;
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.error_de(format('select app.fn_ms_reprogramar(%L, %L, %L, ''matutino'', 1::smallint, p_duracion_min => 90, p_festivo_ok => true)', pg_temp.k('c5'), pg_temp.k('s1'),
           pg_temp.hoy('a1') + 2)) like 'P0001: Todavía no está listo%';
  perform pg_temp.como(pg_temp.u('d6'));
  select * into m from jsonb_to_record((select x from jsonb_array_elements(q) x
                                         where (x ->> 'cirugia_id')::uuid = pg_temp.k('x1'))) as (origen text, suspension jsonb);
  assert m.origen = 'externa' and m.suspension ->> 'causa_texto' = 'Material · falta de insumos'
         and m.suspension ->> 'que_falta' = 'Llegan las brocas el lunes' and (m.suspension ->> 'reprogramable')::boolean,
    m::text;
  assert exists (select from jsonb_array_elements(q) x where (x ->> 'cirugia_id')::uuid = pg_temp.k('c3')
                   and x ->> 'origen' = 'piso'
                   and x -> 'suspension' ->> 'causa_texto' = 'Recursos del hospital · falta de tiempo quirúrgico'
                   and (x -> 'suspension' ->> 'reprogramable')::boolean), q::text;
  assert not exists (select from jsonb_array_elements(app.cola_piso()) x
                      where (x ->> 'estancia_id')::uuid = pg_temp.k('p3')), 'la suspendida no está en la cola de Piso';
  assert not exists (select from app.cola_externa() x where x.id = pg_temp.k('x1')), 'ni en la de consulta externa';
  -- Ya suspendida: no se cierra; su QR lo dice en llano (0966).
  assert pg_temp.error_de(format('select app.fn_cerrar_cirugia(%L, %L, %L)', pg_temp.k('x1'), pg_temp.cierre(50), 'mano'))
    like 'P0001: Esta cirugía ya se registró como suspendida%';
  assert pg_temp.error_de(format('select app.cirugia_de_qr(%L)', pg_temp.qr(pg_temp.k('x1'))))
    like 'P0001: Esta cirugía se suspendió%';
  -- «Mis solicitudes» del médico que la mandó dice la causa.
  perform pg_temp.como(pg_temp.u('d5'));
  assert (select s.estado = 'suspendida' and s.suspension ->> 'causa_texto' = 'Material · falta de insumos'
                 and s.suspension ->> 'que_falta' = 'Llegan las brocas el lunes'
            from app.mis_solicitudes() s where s.cirugia_id = pg_temp.k('x1')), 'mis solicitudes con la causa';
  -- Reprogramar: el residente no; el jefe sí, sin recapturar (la misma cirugía), mañana.
  perform pg_temp.como(pg_temp.u('d6'));
  assert pg_temp.error_de(format('select app.fn_ms_reprogramar(%L, %L, %L, ''matutino'', 1::smallint, p_duracion_min => 90, p_festivo_ok => true)', pg_temp.k('x1'), pg_temp.k('s1'),
           pg_temp.hoy('a1') + 1)) like '42501:%';
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := app.fn_ms_reprogramar(pg_temp.k('x1'), pg_temp.k('s1'), pg_temp.hoy('a1') + 1, 'matutino', 1::smallint, p_duracion_min => 90,
                             p_clave => pg_temp.u('93'), p_festivo_ok => true);
  assert (r ->> 'cirugia_id')::uuid = pg_temp.k('x1') and r ->> 'estado' = 'programada'
         and (r ->> 'reprogramada')::boolean, r::text;
  assert (app.fn_ms_reprogramar(pg_temp.k('x1'), pg_temp.k('s1'), pg_temp.hoy('a1') + 1, 'matutino', 1::smallint, p_duracion_min => 90,
                             p_clave => pg_temp.u('93'), p_festivo_ok => true) ->> 'repetido')::boolean, 'doble toque al reprogramar';
  -- 0966: reprogramada, el mismo QR vuelve a abrirla.
  assert app.cirugia_de_qr(pg_temp.qr(pg_temp.k('x1'))) = pg_temp.k('x1');
  r := app.fn_ms_reprogramar(pg_temp.k('c3'), pg_temp.k('s1'), pg_temp.hoy('a1') + 1, 'matutino', 2::smallint, p_duracion_min => 90,
                             p_festivo_ok => true);
  assert (r ->> 'cirugia_id')::uuid = pg_temp.k('c3') and r ->> 'estado_paciente' = 'programado', r::text;
  assert jsonb_array_length(app.cola_suspendidas()) = 1, 'reprogramadas, salen de «Suspendidas» (queda la detenida)';
  -- Ya no está suspendida: no se reprograma otra vez.
  assert pg_temp.error_de(format('select app.fn_ms_reprogramar(%L, %L, %L, ''matutino'', 1::smallint, p_duracion_min => 90, p_festivo_ok => true)', pg_temp.k('x1'), pg_temp.k('s1'),
           pg_temp.hoy('a1') + 2)) like 'P0001: Esa cirugía no está suspendida%';
  -- Mañana no se cierra todavía (sí se suspende o cancela).
  perform pg_temp.como(pg_temp.u('d6'));
  assert pg_temp.error_de(format('select app.fn_cerrar_cirugia(%L, %L, %L)', pg_temp.k('x1'), pg_temp.cierre(50), 'mano'))
    like 'P0001: Todavía no es el día%';
end $$;
reset role;
do $$
declare
  s public.cirugia_suspensiones;
begin
  select * into s from public.cirugia_suspensiones x where x.cirugia_id = pg_temp.k('x1');
  assert s.tipo = 'suspendida' and s.grupo = 'material' and s.via = 'qr' and s.registrada_por = pg_temp.u('c6')
         and s.resuelta_en is not null and s.reprogramada_en_id is not null and s.programacion_id = pg_temp.k('prx1'), s::text;
  assert (pg_temp.prog(pg_temp.k('prx1'))).liberada_motivo = 'suspendida';
  assert (pg_temp.cx(pg_temp.k('x1'))).veces_suspendida = 1;
  assert exists (select from public.programacion_cambios c where c.programacion_id = pg_temp.k('prx1') and c.tipo = 'suspendida'
                    and c.motivo = 'Material · falta de insumos');
  -- Lo registrado no se edita.
  assert pg_temp.error_de(format('update public.cirugia_suspensiones set causa = %L where id = %L', 'falta_camas', s.id))
    like 'P0001: La suspensión registrada no se edita%';
end $$;

-- ── 4. Cancelar: X2 no vuelve a ninguna cola ───────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  r jsonb;
begin
  perform pg_temp.como(pg_temp.u('d5'));
  assert pg_temp.error_de(format('select app.fn_suspender(%L, %L, %L)', pg_temp.k('x2'), 'cancelada',
           'falta_insumos')) like '22023: Falta la causa%', 'la de suspensión no vale al cancelar';
  r := app.fn_suspender(pg_temp.k('x2'), 'cancelada', 'negativa_paciente', null, null, 'mano');
  assert r ->> 'causa_texto' = 'Negativa del paciente', r::text;
  assert pg_temp.error_de(format('select app.cirugia_de_qr(%L)', pg_temp.qr(pg_temp.k('x2'))))
    like 'P0001: Esta cirugía se canceló%', 'el QR de la cancelada ya no sirve';
  assert not exists (select from jsonb_array_elements(app.cola_suspendidas()) x
                      where (x ->> 'cirugia_id')::uuid = pg_temp.k('x2')), 'la cancelada no vuelve a Suspendidas';
  assert not exists (select from app.cola_externa() x where x.id = pg_temp.k('x2')), 'ni a la cola externa';
  assert (select s.estado = 'cancelada' and s.suspension ->> 'causa_texto' = 'Negativa del paciente'
            from app.mis_solicitudes() s where s.cirugia_id = pg_temp.k('x2'));
  -- Internado cancelado por negativa (0953, el jefe 11-dic: la cancelación es DEFINITIVA): no vuelve a
  -- la cola de Piso ni queda detenido; queda «En evolución», sin protocolo ni «Programar» abiertos
  -- (Piso lo reabre con «Requiere protocolo» si después se decide operar).
  r := app.fn_suspender(pg_temp.k('c6'), 'cancelada', 'negativa_paciente', null, null, 'mano');
  assert (r ->> 'inherente')::boolean and r ->> 'estado_paciente' = 'en_evolucion', r::text;
  assert not exists (select from jsonb_array_elements(app.cola_piso()) x
                      where (x ->> 'estancia_id')::uuid = pg_temp.k('p6')), app.cola_piso()::text;
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.error_de(format('select app.fn_ms_reprogramar(%L, %L, %L, ''matutino'', 1::smallint, p_duracion_min => 90, p_festivo_ok => true)', pg_temp.k('x2'), pg_temp.k('s1'),
           pg_temp.hoy('a1') + 3)) like 'P0001: Esa cirugía no está suspendida%';
end $$;
reset role;
do $$
begin
  assert (pg_temp.prog(pg_temp.k('prx2'))).liberada_motivo = 'cancelada';
  assert (pg_temp.cx(pg_temp.k('x2'))).estado = 'cancelada' and (pg_temp.cx(pg_temp.k('x2'))).programacion_actual_id is null;
  -- 0953: la cancelada de Piso, sin detención ni «Programar» abierto; el motivo lo dice.
  assert not exists (select from public.programar_detenciones d
                      where d.estancia_id = pg_temp.k('p6') and d.terminada_en is null), 'sin detención';
  assert not exists (select from public.pendientes x
                      where x.estancia_id = pg_temp.k('p6') and x.tipo = 'programar_cirugia' and x.estado = 'abierto'),
    'sin «Programar» abierto';
  assert (select e.estado = 'en_evolucion' and not e.requiere_protocolo
                 and e.estado_motivo = 'Cirugía cancelada: Negativa del paciente'
            from public.estancias e where e.id = pg_temp.k('p6'));
  -- Correr la regla de Piso no lo regresa a la cola.
  perform app.sincronizar_programar_todos();
  assert not exists (select from public.pendientes x
                      where x.estancia_id = pg_temp.k('p6') and x.tipo = 'programar_cirugia' and x.estado = 'abierto');
end $$;

-- ── 5. Sin cierre registrado ───────────────────────────────────────────────────────────────────
-- La tarea programada (servicio por servicio) vuelve la de P4 un pendiente prioritario de la guardia
-- en que se hizo; las de dentro del tope no; correrla otra vez no duplica.
do $$
declare
  p public.pendientes;
begin
  perform app.quirofano_pendientes_sin_cierre_todos();
  perform app.quirofano_pendientes_sin_cierre_todos();
  select * into p from public.pendientes x
   where x.estancia_id = pg_temp.k('p4') and x.regla_clave = 'cierre_' || replace(pg_temp.k('c4')::text, '-', '');
  assert p.id is not null and p.estado = 'abierto' and p.tipo = 'otro' and p.origen = 'regla', p::text;
  assert p.descripcion like 'Cerrar la cirugía del %', p.descripcion;
  assert (p.datos ->> 'guardia_dia')::date
         = app.dia_de_guardia_de(pg_temp.u('b1'), (pg_temp.prog(pg_temp.k('pr4'))).inicio), p.datos::text;
  assert (select count(*) from public.pendientes x where x.regla_clave like 'cierre_%' and x.estancia_id = pg_temp.k('p4')) = 1;
  assert exists (select from public.pendiente_prioridades x
                  where x.pendiente_id = p.id and x.retirada_en is null and x.marcada_por = pg_temp.u('e1'));
  assert not exists (select from public.pendientes x where x.estancia_id = pg_temp.k('p2') and x.regla_clave like 'cierre_%'),
    'dentro del tope no hay pendiente';
  insert into k values ('pend4', p.id, null);
end $$;
set local role authenticated;
do $$
declare
  l jsonb;
  r jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  l := app.sin_cierre_registrado();
  assert exists (select from jsonb_array_elements(l) x where (x ->> 'cirugia_id')::uuid = pg_temp.k('c4')), l::text;
  assert not exists (select from jsonb_array_elements(l) x
                      where (x ->> 'cirugia_id')::uuid in (pg_temp.k('c1'), pg_temp.k('c2'), pg_temp.k('x1'), pg_temp.k('x2'))), l::text;
  assert (app.cierre_de_cirugia(pg_temp.k('c4')) ->> 'sin_cierre')::boolean;
  -- Se cierra tarde: queda marcado; la hora es la que se captura.
  perform pg_temp.como(pg_temp.u('d6'));
  r := app.fn_cerrar_cirugia(pg_temp.k('c4'), pg_temp.cierre(80, 'limpia_contaminada'), 'mano');
  assert (r ->> 'tardio')::boolean, r::text;
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert not exists (select from jsonb_array_elements(app.sin_cierre_registrado()) x
                      where (x ->> 'cirugia_id')::uuid = pg_temp.k('c4'));
end $$;
reset role;
do $$
begin
  assert (pg_temp.cx(pg_temp.k('c4'))).cierre_tardio and not (pg_temp.cx(pg_temp.k('c2'))).cierre_tardio;
  -- El cierre cumplió el pendiente (y con él se apaga el prioritario).
  assert (select x.estado = 'resuelto' and x.cerrado_por = pg_temp.u('c6')
            from public.pendientes x where x.id = pg_temp.k('pend4'));
end $$;

-- ── 6. La vecina no ve ni toca nada de A ───────────────────────────────────────────────────────
set local role authenticated;
do $$
begin
  perform pg_temp.como(pg_temp.u('d8'));
  -- Lecturas directas.
  assert (select count(*) from public.cirugia_suspensiones) = 0, 'B no ve las suspensiones de A';
  assert (select count(*) from public.cirugia_material_usado) = 0, 'B no ve el material de A';
  -- Funciones con ids de A.
  assert pg_temp.error_de(format('select app.cierre_de_cirugia(%L)', pg_temp.k('c3'))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_cerrar_cirugia(%L, %L, %L)', pg_temp.k('c3'), pg_temp.cierre(50),
           'mano')) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_suspender(%L, %L, %L)', pg_temp.k('c3'), 'suspendida',
           'falta_camas')) like 'P0002:%';
  assert pg_temp.error_de(format('select app.cirugia_de_qr(%L)', pg_temp.kt('tok1')))
    like 'P0002:%', 'el token de A no abre en B (ni dice que ya se usó)';
  -- Las listas de B no traen nada de A (lo suyo puede estar, según la hora: su cirugía es de hoy).
  assert jsonb_array_length(app.cola_suspendidas()) = 0;
  assert not exists (select from jsonb_array_elements(app.sin_cierre_registrado()) x
                      where (x ->> 'cirugia_id')::uuid <> pg_temp.k('cb')), 'B no ve las de A sin cierre';
  -- Lo suyo sí: su token abre su cirugía; suspende la suya.
  assert app.cirugia_de_qr(pg_temp.kt('tokb')) = pg_temp.k('cb');
  perform app.fn_suspender(pg_temp.k('cb'), 'suspendida', 'falta_camas', null, null, 'qr');
  assert jsonb_array_length(app.cola_suspendidas()) = 1;
  assert (select count(*) from public.cirugia_suspensiones) = 1;
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert pg_temp.error_de(format('select app.fn_ms_reprogramar(%L, %L, %L, ''matutino'', 1::smallint, p_duracion_min => 90, p_festivo_ok => true)', pg_temp.k('c3'), pg_temp.k('sb'),
           pg_temp.hoy('a2') + 1)) like 'P0002:%';
  -- A tampoco ve la de B; el token de B no abre en A.
  perform pg_temp.como(pg_temp.u('d6'));
  assert not exists (select from public.cirugia_suspensiones x where x.cirugia_id = pg_temp.k('cb'));
  assert not exists (select from jsonb_array_elements(app.cola_suspendidas()) x
                      where (x ->> 'cirugia_id')::uuid = pg_temp.k('cb'));
  assert pg_temp.error_de(format('select app.cirugia_de_qr(%L)', pg_temp.kt('tokb')))
    like 'P0002:%';
  -- Sin escritura directa.
  assert pg_temp.error_de(format($q$insert into public.cirugia_suspensiones (unidad_id, servicio_id, cirugia_id, tipo,
           grupo, causa, registrada_por, via) values (%L, %L, %L, 'suspendida', 'recursos', 'falta_camas', %L, 'mano')$q$,
           pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.k('c3'), pg_temp.u('c6'))) like '42501:%';
  assert pg_temp.error_de(format($q$insert into public.cirugia_material_usado (unidad_id, servicio_id, cirugia_id,
           descripcion, cantidad, registrado_por) values (%L, %L, %L, 'x', 1, %L)$q$,
           pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.k('c1'), pg_temp.u('c6'))) like '42501:%';
end $$;
reset role;

rollback;
