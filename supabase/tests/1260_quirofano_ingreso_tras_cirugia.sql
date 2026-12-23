-- Pruebas de 1260 a 1263 (Quirófano: ingreso a la bitácora al cerrar la cirugía y «Anular cierre»;
-- quirofano-dia.md §3 bis y §3 ter). Dos unidades: A (Ortopedia A, la que se prueba, y Medicina Interna
-- A, otro servicio del mismo hospital) y B (Ortopedia B, la vecina, en otra zona horaria).
--  1. Solicitud: el lado se exige si el diagnóstico lo admite.
--  2. Con ingreso: entra completo, en espera de cama en Recuperación; cierre repetido, sin duplicar.
--  3. Ambulatoria: no. «Se quedó internado», «se fue a casa» y otra vez internado.
--  4. Con ingreso que se va a casa.
--  5. Sin lado: queda por completar y se completa con las funciones de Piso.
--  6. Ya internado aquí: se liga, conserva a su tratante; anular lo deja como estaba; volver a cerrar.
--  7. Internado en otro servicio: se cierra sin ingreso.
--  8. Defunción: entra y egresa en el acto. 9. Suspendida: nada.
-- 10. Anular: permisos, motivo, ingreso intacto, clave vieja; con cama o datos se rechaza hasta que el
--     jefe retira el ingreso.
-- 11. Cierre tardío: pregunta a dónde va. 12. Reingreso posterior.
-- 13. Tratante: quien pidió, quien operó, o por elegir; nunca quien cerró.
-- 14. Un error inesperado del ingreso no impide cerrar; se reintenta.
-- 15. Cirujano: ni un residente ni uno de la vecina.
-- 16. Alergias ya conocidas: no se preguntan ni se pierden; crónicas y anticoagulante no pisan nada.
-- 17. Complemento de más de 300 letras o igual al nombre oficial: se pide a mano, sin recortar.
-- 18. Una clave ya usada no es «ya internado». 19. La vecina no ve ni toca nada; sin Quirófano, vacío.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.error_de(consulta text) returns text
language plpgsql as $$
declare
  v_pista text;
begin
  begin
    execute consulta;
  exception when others then
    get stacked diagnostics v_pista = pg_exception_hint;
    return sqlstate || ':' || coalesce(v_pista, '') || ': ' || sqlerrm;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001260' || n)::uuid $$;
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
-- Una solicitud de consulta externa completa (Q2B), como en 904.
create or replace function pg_temp.solicitar(unidad text, nss text, nombre text, ruta text default 'con_ingreso',
                                             lado text default 'derecho', cie10 text default 'S52.3') returns uuid
language sql as $$
  select app.fn_solicitar_externa(
    jsonb_build_object('nss', nss, 'agregado', '1M1985OR', 'nombre', nombre, 'edad', 41),
    jsonb_build_object('diagnostico_cie10', cie10, 'diagnostico_texto', 'Fractura en tres partes', 'lado', lado,
                       'procedimiento_cie9', '79.32', 'procedimiento_texto', 'RAFI de radio',
                       'prioritaria', false, 'ruta', ruta),
    jsonb_build_object('laboratorios', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy(unidad) - 20),
                       'vpo', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy(unidad) - 30),
                       'vpa', jsonb_build_object('ok', true, 'fecha', pg_temp.hoy(unidad) - 10)),
    '{"tiene": false}'::jsonb, '{"requiere": false}'::jsonb, gen_random_uuid())
$$;
create or replace function pg_temp.cirugia_de(solicitud uuid) returns uuid
language sql security definer as $$ select cirugia_id from public.solicitudes_externa where id = solicitud $$;
create or replace function pg_temp.cx(id uuid) returns public.cirugias
language sql security definer as $$ select * from public.cirugias c where c.id = cx.id $$;
create or replace function pg_temp.no_admite() returns text
language sql security definer as $$ select d.cie10 from public.cat_diagnosticos d where not d.admite_lado order by d.cie10 limit 1 $$;
create or replace function pg_temp.est(id uuid) returns public.estancias
language sql security definer as $$ select * from public.estancias e where e.id = est.id $$;
create or replace function pg_temp.n_estancias(cirugia uuid) returns bigint
language sql security definer as $$ select count(*) from public.estancias e where e.ingreso_de_cirugia_id = cirugia $$;
create or replace function pg_temp.abiertos(estancia uuid) returns text[]
language sql security definer as $$
  select coalesce(array_agg(p.tipo::text order by p.tipo::text), '{}') from public.pendientes p
   where p.estancia_id = estancia and p.estado = 'abierto' $$;
-- Un cierre con lo mínimo, más lo que se le agregue. Operó Base Cinco.
create or replace function pg_temp.cierre(mas jsonb default '{}') returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'fue_la_planeada', true, 'complicaciones', false, 'sangrado_ml', 200,
    'entrada', now() - interval '3 hours', 'salida', now() - interval '1 hour', 'mayor', true,
    'herida', 'limpia', 'material', '[]'::jsonb, 'cirujano_id', pg_temp.u('c5')) || mas
$$;
create or replace function pg_temp.cerrar(nombre text, mas jsonb default '{}', clave uuid default null) returns jsonb
language sql as $$ select app.fn_cerrar_cirugia(pg_temp.k(nombre), pg_temp.cierre(mas), 'mano', clave) $$;
create or replace function pg_temp.faltan(nombre text) returns jsonb
language sql as $$
  select x -> 'faltan' from jsonb_array_elements(app.ingresos_por_completar() -> 'por_completar') x
   where (x ->> 'cirugia_id')::uuid = pg_temp.k(nombre) $$;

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
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia'),
  (pg_temp.u('b3'), pg_temp.u('a1'), 'Medicina Interna A', 'medicina-interna');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 40, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
-- «Sin cierre» a las 48 h: que la hora a la que corra la prueba no vuelva tardíos los cierres de hoy.
update public.configuracion_servicio set quirofano = coalesce(quirofano, '{}') || '{"sin_cierre_horas": 48}'
 where servicio_id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), false from unnest(array['f1', 'f2']) x;
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), true from unnest(array['d5', 'd6', 'd8', 'd9']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Cinco', null),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Seis', null),
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Siete', null),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Residente Ocho', null),
  (pg_temp.u('c9'), pg_temp.u('a1'), pg_temp.u('b3'), 'medico_base', 'Internista Nueve', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '91260005'),
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b1'), '91260007');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'R2'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'R2');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d5'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c5'), true, false, 'pin', true),
  (pg_temp.u('d6'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c6'), true, false, 'pin', true),
  (pg_temp.u('d8'), pg_temp.u('b2'), pg_temp.u('a2'), 'personal', pg_temp.u('c8'), true, false, 'pin', true),
  (pg_temp.u('d9'), pg_temp.u('b3'), pg_temp.u('a1'), 'personal', pg_temp.u('c9'), true, false, 'pin', true);
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
grant select on dias to authenticated;

set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_estrenar_quirofano();
  perform pg_temp.guardar('s1', app.fn_guardar_sala(null, jsonb_build_object(
    'nombre', 'Sala 1', 'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'),
    'opera_fin_de_semana', true, 'fija', pg_temp.sh('a1', 'TyO')), null));
  perform pg_temp.cuenta(pg_temp.u('f2'));
  perform app.fn_estrenar_quirofano();
  perform pg_temp.guardar('sb', app.fn_guardar_sala(null, jsonb_build_object(
    'nombre', 'Sala B', 'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'),
    'opera_fin_de_semana', true, 'fija', pg_temp.sh('a2', 'TyO')), null));
  perform pg_temp.cuenta(pg_temp.u('f1'));
  for i in 2..3 loop
    perform pg_temp.guardar('s' || i, app.fn_guardar_sala(null, jsonb_build_object(
      'nombre', 'Sala ' || i, 'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'),
      'opera_fin_de_semana', true, 'fija', pg_temp.sh('a1', 'TyO')), null));
  end loop;
end $$;

-- ── 1. La solicitud pregunta el lado ───────────────────────────────────────────────────────────
do $$
declare
  n text;
begin
  perform pg_temp.como(pg_temp.u('d5'));
  assert pg_temp.error_de($q$select pg_temp.solicitar('a1', '9000012600', 'Sin Lado', 'con_ingreso', null)$q$)
    like '22023:lado:%', 'el código admite lado: se exige';
  assert pg_temp.error_de($q$select pg_temp.solicitar('a1', '9000012600', 'Sin Lado', 'con_ingreso', 'arriba')$q$)
    like '22023:lado:%';
  -- Uno que no lo admite no lo pide ni lo guarda.
  perform pg_temp.guardar('sinlado', pg_temp.cirugia_de(
    pg_temp.solicitar('a1', '9000012600', 'No Admite', 'con_ingreso', 'derecho', pg_temp.no_admite())));
  assert (pg_temp.cx(pg_temp.k('sinlado'))).lado is null;
  -- Las de cada caso.
  foreach n in array array['int', 'cas', 'lad', 'aqui', 'otro', 'def', 'sus', 'anu', 'cama', 'tarde', 'rein', 'err', 'dato', 'alc', 'aln', 'lar', 'ofi', 'rep'] loop
    perform pg_temp.guardar(n, pg_temp.cirugia_de(pg_temp.solicitar('a1',
      '90000126' || lpad((array_position(array['int', 'cas', 'lad', 'aqui', 'otro', 'def', 'sus', 'anu', 'cama', 'tarde', 'rein', 'err', 'dato', 'alc', 'aln', 'lar', 'ofi', 'rep'], n))::text, 2, '0'),
      'Externa ' || n)));
  end loop;
  perform pg_temp.guardar('amb', pg_temp.cirugia_de(pg_temp.solicitar('a1', '9000012620', 'Ambulatoria', 'ambulatoria')));
  assert (pg_temp.cx(pg_temp.k('int'))).lado = 'derecho';
  -- Las que pide el jefe (que no puede ser tratante): 13.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  foreach n in array array['tr1', 'tr2', 'tr3'] loop
    perform pg_temp.guardar(n, pg_temp.cirugia_de(pg_temp.solicitar('a1',
      '900001263' || right(n, 1), 'Externa ' || n)));
  end loop;
end $$;
reset role;
set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f2'));
  perform pg_temp.guardar('xb', pg_temp.cirugia_de(pg_temp.solicitar('a2', '9000012699', 'Externa Vecina')));
  perform app.fn_programar(pg_temp.k('xb'), null, pg_temp.k('sb'), pg_temp.t('a2', pg_temp.hoy('a2'), 480), 60);
end $$;
do $$
declare
  n text;
  i integer := 0;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  foreach n in array array['int', 'cas', 'lad', 'aqui', 'otro', 'def', 'sus', 'anu', 'cama', 'tarde', 'rein', 'err', 'dato', 'alc', 'aln', 'lar', 'ofi', 'rep',
                           'amb', 'tr1', 'tr2', 'tr3', 'sinlado'] loop
    perform app.fn_programar(pg_temp.k(n), null, pg_temp.k('s' || (i % 3 + 1)),
                             pg_temp.t('a1', pg_temp.hoy('a1'), 480 + (i / 3) * 60), 60);
    i := i + 1;
  end loop;
end $$;

-- ── 2. Con ingreso ─────────────────────────────────────────────────────────────────────────────
do $$
declare
  c public.cirugias;
  e public.estancias;
  r jsonb;
  x jsonb;
  v_clave uuid := gen_random_uuid();
begin
  perform pg_temp.como(pg_temp.u('d6'));
  x := app.cierre_de_cirugia(pg_temp.k('int'));
  assert x #>> '{externa,sugerido}' = 'interna' and x #> '{externa,situacion}' = 'null' and not (x ->> 'puede_anular')::boolean;
  -- Sin decir a dónde va: lo de la solicitud (cero toques).
  r := pg_temp.cerrar('int', '{}', v_clave);
  assert r ->> 'destino' = 'interna' and r ->> 'ingreso' = 'creado' and (r ->> 'rx_control')::boolean
     and (r ->> 'hb_control')::boolean and r -> 'sale' = 'null', r::text;
  c := pg_temp.cx(pg_temp.k('int'));
  e := pg_temp.est((r ->> 'estancia_id')::uuid);
  assert c.estancia_id = e.id and c.modalidad = 'hospitalizacion' and e.ingreso_de_cirugia_id = c.id;
  assert e.via_ingreso = 'consulta_externa' and e.ingreso_en = c.salida_quirofano and e.cama is null
     and not e.requiere_protocolo and e.tratamiento_requerido = 'Posoperado' and e.lado = 'derecho'
     and e.diagnostico_cie10 = 'S52.3' and e.edad_al_ingreso = 41, to_jsonb(e)::text;
  assert e.medico_tratante_id = pg_temp.u('c5') and e.ingresado_por = pg_temp.u('c6'), 'tratante, quien la pidió';
  assert e.estado = 'en_evolucion' and e.estado_motivo = 'Vigilancia posquirúrgica';
  assert pg_temp.abiertos(e.id) = array['hb_posquirurgica', 'preguntar_alergias', 'preguntar_anticoagulante',
                                        'preguntar_cronicas', 'rx_control', 'rx_lesion'], pg_temp.abiertos(e.id)::text;
  assert (select jsonb_build_array(w.lugar, w.desde = c.salida_quirofano, w.hasta is null) from public.esperas_de_cama w
           where w.estancia_id = e.id) = '["recuperacion", true, true]', 'espera cama en Recuperación desde que salió';
  assert pg_temp.faltan('int') = '["cronicas", "alergias", "anticoagulante", "imagen"]', pg_temp.faltan('int')::text;
  assert exists (select from jsonb_array_elements(app.censo_del_dia() -> 'pacientes') f where (f ->> 'estancia_id')::uuid = e.id)
      or app.censo_del_dia()::text like '%' || e.id || '%', 'está en el censo';
  x := app.cierre_de_cirugia(c.id);
  assert x #>> '{externa,resultado}' = 'creado' and x #> '{externa,tocado}' = 'null' and x #>> '{cierre,sale,salida}' = 'en_evolucion'
     and (x #>> '{externa,puede_retirar}')::boolean, x::text;
  -- Repetido: con la misma clave contesta igual; con otra, ya está cerrada. Un solo ingreso.
  r := pg_temp.cerrar('int', '{}', v_clave);
  assert (r ->> 'repetido')::boolean and (r ->> 'estancia_id')::uuid = e.id and r ->> 'ingreso' = 'creado';
  assert pg_temp.error_de(format('select pg_temp.cerrar(''int'', ''{}'', %L)', gen_random_uuid())) like 'P0001:estado:%';
  assert pg_temp.n_estancias(c.id) = 1;
end $$;

-- ── 3 y 4. Ambulatoria y a casa ────────────────────────────────────────────────────────────────
do $$
declare
  c public.cirugias;
  e uuid;
  r jsonb;
begin
  perform pg_temp.como(pg_temp.u('d6'));
  r := pg_temp.cerrar('amb');
  assert r ->> 'destino' = 'casa' and r -> 'ingreso' = 'null' and r -> 'estancia_id' = 'null';
  assert pg_temp.n_estancias(pg_temp.k('amb')) = 0, 'la ambulatoria no entra';
  -- Se quedó internado.
  r := app.fn_destino_tras_cirugia(pg_temp.k('amb'), 'interna');
  assert r ->> 'ingreso' = 'creado';
  e := (r ->> 'estancia_id')::uuid;
  assert (app.fn_destino_tras_cirugia(pg_temp.k('amb'), 'interna') ->> 'repetido')::boolean;
  assert pg_temp.error_de(format('select app.fn_destino_tras_cirugia(%L, ''defuncion'')', pg_temp.k('amb'))) like 'P0001:defuncion:%';
  -- Otro médico no lo retira; quien cerró, sí.
  perform pg_temp.como(pg_temp.u('d5'));
  assert pg_temp.error_de(format('select app.fn_destino_tras_cirugia(%L, ''casa'')', pg_temp.k('amb'))) like 'P0001:ingreso_ajeno:%';
  perform pg_temp.como(pg_temp.u('d6'));
  r := app.fn_destino_tras_cirugia(pg_temp.k('amb'), 'casa');
  c := pg_temp.cx(pg_temp.k('amb'));
  assert c.destino_tras_cirugia = 'casa' and c.estancia_id is null and c.ingreso_resultado = 'retirado';
  assert (pg_temp.est(e)).invalidada_tipo = 'anulado' and pg_temp.abiertos(e) = '{}', 'el ingreso se retiró';
  assert app.cierre_de_cirugia(c.id) #> '{cierre,sale}' = 'null', 'no enseña la salida del ingreso retirado';
  -- Y otra vez: es otro ingreso.
  r := app.fn_destino_tras_cirugia(pg_temp.k('amb'), 'interna');
  assert r ->> 'ingreso' = 'creado' and (r ->> 'estancia_id')::uuid <> e;
  -- Era con ingreso y se va.
  r := pg_temp.cerrar('cas', '{"destino": "casa"}');
  c := pg_temp.cx(pg_temp.k('cas'));
  assert c.destino_tras_cirugia = 'casa' and c.modalidad = 'hospitalizacion' and c.estancia_id is null
     and pg_temp.n_estancias(c.id) = 0;
  -- Un destino que no existe.
  assert pg_temp.error_de($q$select pg_temp.cerrar('lad', '{"destino": "otro"}')$q$) like '22023:destino:%';
end $$;

-- ── 5. Sin lado (solicitud de antes) ───────────────────────────────────────────────────────────
reset role;
update public.cirugias set lado = null where id = pg_temp.k('lad');
set local role authenticated;
do $$
declare
  e public.estancias;
  r jsonb;
  v uuid;
begin
  perform pg_temp.como(pg_temp.u('d6'));
  r := pg_temp.cerrar('lad', '{"como": "prealta", "sangrado_ml": 50}');
  e := pg_temp.est((r ->> 'estancia_id')::uuid);
  assert e.lado is null and e.estado = 'prealta' and e.prealta_hasta is not null, 'en blanco, no adivinado';
  assert not (r ->> 'hb_control')::boolean, 'Hb solo con más de 100 ml';
  assert pg_temp.faltan('lad') = '["lado", "cronicas", "alergias", "anticoagulante", "imagen"]';
  perform app.fn_corregir_diagnostico(e.id, e.diagnostico_cie10, e.diagnostico_texto, 'izquierdo');
  perform app.fn_contestar_antecedente(e.id, 'cronicas', '{}');
  perform app.fn_contestar_antecedente(e.id, 'alergias', '{}');
  perform app.fn_contestar_antecedente(e.id, 'anticoagulante', '{}');
  assert pg_temp.faltan('lad') = '["imagen"]', pg_temp.faltan('lad')::text;
  v := (app.fn_preparar_estudio_de_imagen('rx_lesion', e.id) ->> 'pendiente_id')::uuid;
  perform app.fn_cerrar_estudio_de_imagen(v, 'sin_estudio', 'urgencia');
  assert pg_temp.faltan('lad') is null, 'completo: desaparece solo';
  -- El que no admite lado no lo echa de menos.
  r := pg_temp.cerrar('sinlado');
  assert r ->> 'ingreso' = 'creado' and not pg_temp.faltan('sinlado') ? 'lado';
end $$;

-- ── 6. Ya internado aquí ───────────────────────────────────────────────────────────────────────
do $$
declare
  c public.cirugias;
  e public.estancias;
  r jsonb;
  x jsonb;
  v_antes public.estancias;
begin
  -- Lo ingresó el jefe a mano, con otro tratante, sin ligar la cirugía.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := app.fn_ingresar_paciente(gen_random_uuid(), 'Externa aqui', 'consulta_externa', '9000012604', '1M1985OR', 'S52.3',
    'Fractura en tres partes', p_cama => '308', p_medico_tratante_id => pg_temp.u('c7'), p_lado => 'derecho',
    p_requiere_protocolo => false, p_ingreso_en => now() - interval '5 hours');
  assert r ->> 'resultado' = 'creada', r::text;
  v_antes := pg_temp.est((r ->> 'estancia_id')::uuid);
  perform pg_temp.como(pg_temp.u('d6'));
  x := app.cierre_de_cirugia(pg_temp.k('aqui'));
  assert x #>> '{externa,situacion}' = 'aqui' and (x ->> 'internado')::boolean and x ->> 'cama' = '308', x::text;
  assert pg_temp.error_de($q$select pg_temp.cerrar('aqui', '{"sale": null}')$q$) like '22023:sale:%';
  r := pg_temp.cerrar('aqui', '{"sale": "prealta"}');
  c := pg_temp.cx(pg_temp.k('aqui'));
  e := pg_temp.est(c.estancia_id);
  assert r ->> 'ingreso' = 'ligado' and r -> 'destino' = 'null' and e.id = v_antes.id, r::text;
  assert e.medico_tratante_id = pg_temp.u('c7') and e.ingreso_de_cirugia_id is null and e.cama = '308' and e.estado = 'prealta';
  assert pg_temp.abiertos(e.id) = array['hb_posquirurgica', 'rx_control'];
  -- Anular: su internamiento se queda, como estaba.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := app.fn_anular_cierre(c.id, 'Se cerró la de otro paciente');
  assert not (r ->> 'ingreso_retirado')::boolean;
  e := pg_temp.est(v_antes.id);
  assert e.egreso_en is null and e.estado = v_antes.estado and e.estado_motivo is not distinct from v_antes.estado_motivo
     and pg_temp.abiertos(e.id) = '{}', to_jsonb(e)::text;
  c := pg_temp.cx(c.id);
  assert c.estado = 'programada' and c.estancia_id is null and c.cerrada_en is null and c.programacion_actual_id is not null;
  -- Se cierra bien: vuelven la Rx y la Hb de control.
  perform pg_temp.como(pg_temp.u('d6'));
  r := pg_temp.cerrar('aqui', '{"sale": "en_evolucion", "razon": "se_agravo"}');
  assert (r ->> 'rx_control')::boolean and (r ->> 'hb_control')::boolean;
  assert pg_temp.abiertos(e.id) = array['hb_posquirurgica', 'rx_control'], pg_temp.abiertos(e.id)::text;
end $$;

-- ── 7 a 9. Otro servicio, defunción y suspendida ───────────────────────────────────────────────
reset role;
insert into public.estancias (unidad_id, servicio_id, paciente_id, clave_idempotencia, via_ingreso, edad_al_ingreso, cama,
                              diagnostico_cie10, diagnostico_texto)
  select pg_temp.u('a1'), pg_temp.u('b3'), (pg_temp.cx(pg_temp.k('otro'))).paciente_id, gen_random_uuid(), 'urgencias', 41,
         '214', 'S52.3', 'De Medicina Interna';
set local role authenticated;
do $$
declare
  c public.cirugias;
  e public.estancias;
  r jsonb;
begin
  perform pg_temp.como(pg_temp.u('d6'));
  assert app.cierre_de_cirugia(pg_temp.k('otro')) #>> '{externa,situacion}' = 'otro_servicio';
  r := pg_temp.cerrar('otro');
  assert r ->> 'estado' = 'realizada' and r ->> 'ingreso' = 'otro_servicio' and r -> 'estancia_id' = 'null';
  assert exists (select from jsonb_array_elements(app.ingresos_por_completar() -> 'sin_ingresar') x
                  where (x ->> 'cirugia_id')::uuid = pg_temp.k('otro') and x ->> 'motivo' = 'otro_servicio'), 'Piso se entera';

  assert pg_temp.error_de($q$select pg_temp.cerrar('def', '{"destino": "defuncion"}')$q$) like '22023:defuncion:%', 'pide la hora';
  assert pg_temp.error_de(format('select pg_temp.cerrar(''def'', %L)', jsonb_build_object('destino', 'defuncion',
    'defuncion_en', now() - interval '4 hours'))) like '22023:defuncion:%', 'no antes de entrar';
  assert pg_temp.error_de(format('select pg_temp.cerrar(''def'', %L)', jsonb_build_object('destino', 'defuncion',
    'defuncion_en', now() + interval '1 hour'))) like '22023:defuncion:%', 'no futura';
  r := pg_temp.cerrar('def', jsonb_build_object('destino', 'defuncion', 'defuncion_en', now() - interval '90 minutes'));
  assert r ->> 'ingreso' = 'creado' and not (r ->> 'rx_control')::boolean and not (r ->> 'hb_control')::boolean, r::text;
  c := pg_temp.cx(pg_temp.k('def'));
  e := pg_temp.est(c.estancia_id);
  assert e.egreso_tipo = 'defuncion' and e.egreso_en = c.defuncion_en and e.ingreso_en = e.egreso_en and e.cama is null
     and e.invalidada_en is null, to_jsonb(e)::text;
  assert not exists (select from public.pendientes p where p.estancia_id = e.id), 'sin pendientes';
  assert (select w.hasta = w.desde and w.cierre = 'egreso' from public.esperas_de_cama w where w.estancia_id = e.id), 'no esperó cama';
  assert app.egresos_de_hoy()::text like '%' || e.id || '%', 'cuenta en los egresos';
  -- Anularla quita el ingreso y el egreso de toda cuenta.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  r := app.fn_anular_cierre(c.id, 'No falleció');
  assert (r ->> 'ingreso_retirado')::boolean;
  e := pg_temp.est(e.id);
  assert e.egreso_tipo = 'registro_invalido' and e.invalidada_tipo = 'anulado';
  c := pg_temp.cx(c.id);
  assert c.destino_tras_cirugia is null and c.defuncion_en is null and c.estado = 'programada';

  perform pg_temp.como(pg_temp.u('d6'));
  perform app.fn_suspender(pg_temp.k('sus'), 'suspendida', 'falta_insumos');
  c := pg_temp.cx(pg_temp.k('sus'));
  assert c.estancia_id is null and c.destino_tras_cirugia is null and pg_temp.n_estancias(c.id) = 0;
end $$;

-- ── 10. Anular ─────────────────────────────────────────────────────────────────────────────────
do $$
declare
  c public.cirugias;
  e uuid;
  e2 uuid;
  r jsonb;
  v_clave uuid := gen_random_uuid();
begin
  perform pg_temp.como(pg_temp.u('d6'));
  e := (pg_temp.cerrar('anu', '{}', v_clave) ->> 'estancia_id')::uuid;
  assert pg_temp.error_de(format('select app.fn_anular_cierre(%L, ''Me equivoqué'')', pg_temp.k('anu'))) like '42501:%', 'ni quien cerró';
  perform pg_temp.como(pg_temp.u('d5'));
  assert pg_temp.error_de(format('select app.fn_anular_cierre(%L, ''Me equivoqué'')', pg_temp.k('anu'))) like '42501:%', 'ni un médico de base';
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert (app.cierre_de_cirugia(pg_temp.k('anu')) ->> 'puede_anular')::boolean;
  assert pg_temp.error_de(format('select app.fn_anular_cierre(%L, '' '')', pg_temp.k('anu'))) like '22023:motivo:%';
  r := app.fn_anular_cierre(pg_temp.k('anu'), 'Era de otro paciente');
  assert (r ->> 'ingreso_retirado')::boolean and r ->> 'estado' = 'programada';
  c := pg_temp.cx(pg_temp.k('anu'));
  assert c.estancia_id is null and c.cerrada_en is null and c.salida_quirofano is null and c.herida is null
     and c.programacion_actual_id is not null and c.cirujano_id = pg_temp.u('c5');
  assert (pg_temp.est(e)).invalidada_en is not null and pg_temp.abiertos(e) = '{}';
  assert (select x.motivo = 'Era de otro paciente' and x.anulado_por = pg_temp.u('e1') and x.ingreso_retirado
                 and (x.cierre ->> 'sangrado_ml')::int = 200 and x.estancia_id = e
            from public.cirugia_cierres_anulados x where x.cirugia_id = c.id), 'queda dicho';
  assert pg_temp.error_de(format('select app.fn_anular_cierre(%L, ''Otra vez'')', c.id)) like 'P0001:estado:%';
  -- El envío viejo que llega tarde no la vuelve a cerrar; un cierre nuevo, sí, con otro ingreso.
  perform pg_temp.como(pg_temp.u('d6'));
  assert pg_temp.error_de(format('select pg_temp.cerrar(''anu'', ''{}'', %L)', v_clave)) like 'P0001:estado: Ese cierre se anuló%';
  e2 := (pg_temp.cerrar('anu') ->> 'estancia_id')::uuid;
  assert e2 is not null and e2 <> e;

  -- Con cama: ni anular ni «a casa», hasta que el jefe retire el ingreso.
  e := (pg_temp.cerrar('cama') ->> 'estancia_id')::uuid;
  perform app.fn_cambiar_cama(e, '312');
  assert pg_temp.error_de(format('select app.fn_destino_tras_cirugia(%L, ''casa'')', pg_temp.k('cama'))) like 'P0001:ingreso_tocado: Piso ya le puso cama%';
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert app.cierre_de_cirugia(pg_temp.k('cama')) #>> '{externa,tocado}' = 'cama';
  assert pg_temp.error_de(format('select app.fn_anular_cierre(%L, ''Por error'')', pg_temp.k('cama'))) like 'P0001:ingreso_tocado: Piso ya le puso cama%';
  assert (pg_temp.cx(pg_temp.k('cama'))).estado = 'realizada' and (pg_temp.est(e)).egreso_en is null, 'nada cambió';
  perform app.fn_retirar_por_error(e, 'Paciente equivocado');
  r := app.fn_anular_cierre(pg_temp.k('cama'), 'Paciente equivocado');
  assert not (r ->> 'ingreso_retirado')::boolean and (pg_temp.cx(pg_temp.k('cama'))).estancia_id is null;

  -- Con un dato contestado, igual.
  perform pg_temp.como(pg_temp.u('d6'));
  e := (pg_temp.cerrar('dato') ->> 'estancia_id')::uuid;
  perform app.fn_contestar_antecedente(e, 'alergias', '{Penicilina}');
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.error_de(format('select app.fn_anular_cierre(%L, ''Por error'')', pg_temp.k('dato'))) like 'P0001:ingreso_tocado: Piso ya trabajó%';
end $$;

-- ── 11 y 12. Tardío y reingreso posterior ──────────────────────────────────────────────────────
reset role;
update public.configuracion_servicio set quirofano = quirofano || '{"sin_cierre_horas": 1}' where servicio_id = pg_temp.u('b1');
alter table public.programaciones_quirofano disable trigger user;
update public.programaciones_quirofano set fecha = fecha - 3, inicio = inicio - interval '3 days', fin = fin - interval '3 days'
 where cirugia_id = pg_temp.k('tarde');
alter table public.programaciones_quirofano enable trigger user;
set local role authenticated;
do $$
declare
  r jsonb;
begin
  perform pg_temp.como(pg_temp.u('d6'));
  assert app.cierre_de_cirugia(pg_temp.k('tarde')) #> '{externa,sugerido}' = 'null', 'no viene contestado';
  assert pg_temp.error_de($q$select pg_temp.cerrar('tarde')$q$) like '22023:destino:%';
  r := pg_temp.cerrar('tarde', jsonb_build_object('destino', 'interna', 'entrada', now() - interval '80 hours', 'salida', now() - interval '78 hours'));
  assert r ->> 'ingreso' = 'creado' and (r ->> 'tardio')::boolean, r::text;
  assert (pg_temp.est((r ->> 'estancia_id')::uuid)).ingreso_en = now() - interval '78 hours', 'desde que salió, aunque sea de hace días';
end $$;
reset role;
update public.configuracion_servicio set quirofano = quirofano || '{"sin_cierre_horas": 48}' where servicio_id = pg_temp.u('b1');
set local role authenticated;
do $$
declare
  r jsonb;
  e uuid;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  e := (app.fn_ingresar_paciente(gen_random_uuid(), 'Externa rein', 'consulta_externa', '9000012611', '1M1985OR', 'S52.3',
    'Fractura en tres partes', p_medico_tratante_id => pg_temp.u('c5'), p_lado => 'derecho', p_requiere_protocolo => false,
    p_ingreso_en => now() - interval '50 minutes') ->> 'estancia_id')::uuid;
  perform app.fn_egresar_censo(e, 'alta', 'propios_medios', p_pendientes => 'no_aplican');
  perform pg_temp.como(pg_temp.u('d6'));
  r := pg_temp.cerrar('rein');
  assert r ->> 'estado' = 'realizada' and r ->> 'ingreso' = 'egreso_posterior' and r -> 'estancia_id' = 'null', r::text;
end $$;

-- ── 13. El tratante ────────────────────────────────────────────────────────────────────────────
do $$
declare
  e public.estancias;
  r jsonb;
begin
  -- La pidió el jefe (no puede ser tratante): quien operó, si puede.
  perform pg_temp.como(pg_temp.u('d6'));
  r := pg_temp.cerrar('tr1', jsonb_build_object('cirujano_id', pg_temp.u('c7')));
  assert (pg_temp.est((r ->> 'estancia_id')::uuid)).medico_tratante_id = pg_temp.u('c7');
  -- La pidió y la operó el jefe: entra con el tratante por elegir, nunca quien cerró.
  r := pg_temp.cerrar('tr2', jsonb_build_object('cirujano_id', pg_temp.u('e1')));
  e := pg_temp.est((r ->> 'estancia_id')::uuid);
  assert r ->> 'ingreso' = 'creado' and e.medico_tratante_id is null, r::text;
  assert pg_temp.faltan('tr2') ? 'tratante';
  -- Igual, pero cierra un médico de base. Mientras Piso no lea la marca app.ingreso_sin_tratante, la
  -- cirugía se cierra y queda «Falta ingresarlo» para elegirlo; después, entra con el tratante vacío.
  perform pg_temp.como(pg_temp.u('d5'));
  r := pg_temp.cerrar('tr3', jsonb_build_object('cirujano_id', pg_temp.u('e1')));
  assert r ->> 'estado' = 'realizada' and r ->> 'ingreso' in ('falta_tratante', 'creado'), r::text;
  if r ->> 'ingreso' = 'falta_tratante' then
    assert pg_temp.n_estancias(pg_temp.k('tr3')) = 0 and r -> 'estancia_id' = 'null';
    assert (app.cierre_de_cirugia(pg_temp.k('tr3')) #>> '{externa,falta_ingresar}')::boolean
       and app.cierre_de_cirugia(pg_temp.k('tr3')) #> '{externa,tratantes}' @> jsonb_build_array(jsonb_build_object('id', pg_temp.u('c7')));
    assert pg_temp.error_de(format('select app.fn_destino_tras_cirugia(%L, ''interna'', %L)', pg_temp.k('tr3'), pg_temp.u('c6')))
      like '22023:tratante:%', 'un residente no es tratante';
    r := app.fn_destino_tras_cirugia(pg_temp.k('tr3'), 'interna', pg_temp.u('c7'));
    assert r ->> 'ingreso' = 'creado' and (pg_temp.est((r ->> 'estancia_id')::uuid)).medico_tratante_id = pg_temp.u('c7');
  else
    assert (pg_temp.est((r ->> 'estancia_id')::uuid)).medico_tratante_id is null, 'nunca quien cerró';
  end if;
  assert coalesce(current_setting('app.ingreso_sin_tratante', true), '') = '', 'la marca se borra';
end $$;

-- ── 14 y 15. Error inesperado y cirujano ───────────────────────────────────────────────────────
reset role;
create function pg_temp.romper() returns trigger language plpgsql as $$
begin
  if new.ingreso_de_cirugia_id is not null then raise exception 'falla de prueba'; end if;
  return new;
end $$;
create trigger romper before update on public.estancias for each row execute function pg_temp.romper();
grant execute on function pg_temp.romper() to public;
set local role authenticated;
do $$
declare
  r jsonb;
begin
  perform pg_temp.como(pg_temp.u('d6'));
  assert pg_temp.error_de(format('select pg_temp.cerrar(''err'', %L)', jsonb_build_object('cirujano_id', pg_temp.u('c6'))))
    like '22023:cirujano:%médico responsable%', 'un residente no es el cirujano';
  assert pg_temp.error_de(format('select pg_temp.cerrar(''err'', %L)', jsonb_build_object('cirujano_id', pg_temp.u('e2'))))
    like '22023:%no es del servicio%';
  r := pg_temp.cerrar('err');
  assert r ->> 'estado' = 'realizada' and r ->> 'ingreso' = 'error' and pg_temp.n_estancias(pg_temp.k('err')) = 0, r::text;
end $$;
reset role;
drop trigger romper on public.estancias;
set local role authenticated;
do $$
begin
  perform pg_temp.como(pg_temp.u('d6'));
  -- Elegir tratante a mano solo vale si la regla no tiene a nadie: a esta la pidió Base Cinco.
  assert app.fn_destino_tras_cirugia(pg_temp.k('err'), 'interna', pg_temp.u('c7')) ->> 'ingreso' = 'creado', 'el reintento entra';
  assert (pg_temp.est((pg_temp.cx(pg_temp.k('err'))).estancia_id)).medico_tratante_id = pg_temp.u('c5'),
    'quien captura no le gana a la regla';
end $$;

-- ── 16 a 18 ────────────────────────────────────────────────────────────────────────────────────
reset role;
update public.pacientes set alergias = '{Penicilina}' where id = (pg_temp.cx(pg_temp.k('alc'))).paciente_id;
update public.pacientes set sin_alergias_conocidas = true where id = (pg_temp.cx(pg_temp.k('aln'))).paciente_id;
-- El de alergias conocidas ya estuvo internado, con diabetes y anticoagulante.
insert into public.estancias (unidad_id, servicio_id, paciente_id, clave_idempotencia, via_ingreso, edad_al_ingreso,
                              diagnostico_cie10, diagnostico_texto, comorbilidades, anticoagulante, anticoagulante_detalle,
                              ingreso_en, egreso_en, egreso_tipo, egreso_medio)
  select pg_temp.u('a1'), pg_temp.u('b1'), (pg_temp.cx(pg_temp.k('alc'))).paciente_id, gen_random_uuid(), 'urgencias', 41,
         'S52.3', 'La de antes', '{diabetes}', true, 'Warfarina', now() - interval '40 days', now() - interval '30 days', 'alta', 'propios_medios';
-- Solicitudes de antes de 1260: un complemento de 420 letras y uno que era solo el nombre oficial (vacío).
update public.cirugias set diagnostico_texto = rpad('Fractura en tres partes ', 420, 'con trazo largo ') where id = pg_temp.k('lar');
update public.cirugias set diagnostico_texto = null where id = pg_temp.k('ofi');
-- La clave del primer ingreso de «rep», ya usada por otro.
insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo)
  values (pg_temp.u('cc'), pg_temp.u('a1'), pg_temp.u('b1'), app.nss_canonico('9000012677'), '1M1985OR', 'Otro Paciente');
insert into public.estancias (unidad_id, servicio_id, paciente_id, clave_idempotencia, via_ingreso, edad_al_ingreso,
                              diagnostico_cie10, diagnostico_texto)
  values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('cc'), md5('ingreso_tras_cirugia:' || pg_temp.k('rep') || ':0')::uuid,
          'urgencias', 41, 'S52.3', 'De otro');
set local role authenticated;
do $$
declare
  c public.cirugias;
  e public.estancias;
  r jsonb;
  n text;
begin
  perform pg_temp.como(pg_temp.u('d6'));
  -- Alergias conocidas: no se preguntan y siguen ahí.
  e := pg_temp.est((pg_temp.cerrar('alc') ->> 'estancia_id')::uuid);
  assert pg_temp.faltan('alc') = '["cronicas", "anticoagulante", "imagen"]', pg_temp.faltan('alc')::text;
  assert (select p.alergias = '{Penicilina}' and not p.sin_alergias_conocidas from public.pacientes p where p.id = e.paciente_id);
  -- Crónicas y anticoagulante son de este internamiento: contestar «ninguna» no toca el de antes.
  assert e.comorbilidades = '{}' and not e.anticoagulante;
  perform app.fn_contestar_antecedente(e.id, 'cronicas', '{}');
  perform app.fn_contestar_antecedente(e.id, 'anticoagulante', '{}');
  assert (select x.comorbilidades = '{diabetes}' and x.anticoagulante and x.anticoagulante_detalle = 'Warfarina'
            from public.estancias x where x.id = e.reingreso_de_id), 'el internamiento de antes, intacto';
  assert (select p.alergias = '{Penicilina}' from public.pacientes p where p.id = e.paciente_id);
  -- Ya consta que no tiene: tampoco se pregunta.
  e := pg_temp.est((pg_temp.cerrar('aln') ->> 'estancia_id')::uuid);
  assert pg_temp.faltan('aln') = '["cronicas", "anticoagulante", "imagen"]';
  assert (select p.sin_alergias_conocidas from public.pacientes p where p.id = e.paciente_id);

  -- Complemento largo y complemento que falta: se cierra, se pide y se escribe a mano.
  foreach n in array array['lar', 'ofi'] loop
    c := pg_temp.cx(pg_temp.k(n));
    r := pg_temp.cerrar(n);
    assert r ->> 'estado' = 'realizada' and r ->> 'ingreso' = 'falta_complemento' and r -> 'estancia_id' = 'null', r::text;
    assert app.cierre_de_cirugia(c.id) #>> '{externa,complemento}' = coalesce(c.diagnostico_texto, ''), 'se ve entero';
    assert app.fn_destino_tras_cirugia(c.id, 'interna') ->> 'ingreso' = 'falta_complemento', 'reintentar sin escribirlo no basta';
    assert pg_temp.error_de(format('select app.fn_destino_tras_cirugia(%L, ''interna'', null, %L)', c.id, repeat('a', 301))) like '22023:complemento:%';
    r := app.fn_destino_tras_cirugia(c.id, 'interna', null, '  Fractura en tres   partes, diáfisis ');
    assert r ->> 'ingreso' = 'creado', r::text;
    assert (pg_temp.est((r ->> 'estancia_id')::uuid)).diagnostico_texto = 'Fractura en tres partes, diáfisis';
    assert (pg_temp.cx(c.id)).diagnostico_texto is not distinct from c.diagnostico_texto, 'el de la cirugía no se recorta';
  end loop;
  -- Lo nuevo no pasa de 300.
  perform pg_temp.como(pg_temp.u('d5'));
  assert pg_temp.error_de(format($q$select app.fn_solicitar_externa('{"nss": "9000012688", "agregado": "1M1985OR", "nombre": "Largo", "edad": 41}',
    jsonb_build_object('diagnostico_cie10', 'S52.3', 'procedimiento_cie9', '79.32', 'procedimiento_texto', 'RAFI', 'diagnostico_texto', %L::text), '{}', '{}', '{}', gen_random_uuid())$q$, repeat('a', 301)))
    like '22023:diagnostico:%300 letras%';

  -- La clave ya usada: error (con reintento), nunca «ya internado» ni el paciente de otro.
  perform pg_temp.como(pg_temp.u('d6'));
  r := pg_temp.cerrar('rep');
  assert r ->> 'ingreso' = 'error' and r -> 'estancia_id' = 'null', r::text;
end $$;

-- ── 19. La vecina ──────────────────────────────────────────────────────────────────────────────
do $$
declare
  r jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert pg_temp.error_de(format('select app.fn_anular_cierre(%L, ''No es mía'')', pg_temp.k('int'))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_destino_tras_cirugia(%L, ''casa'')', pg_temp.k('int'))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.cierre_de_cirugia(%L)', pg_temp.k('int'))) like 'P0002:%';
  assert app.ingresos_por_completar() = '{"por_completar": [], "sin_ingresar": []}';
  assert not exists (select from public.cirugia_cierres_anulados);
  assert pg_temp.error_de(format('select app.fn_destino_tras_cirugia(%L, ''interna'', %L)', pg_temp.k('xb'), pg_temp.u('c5'))) like '22023:tratante:%';
  perform pg_temp.como(pg_temp.u('d8'));
  r := app.fn_cerrar_cirugia(pg_temp.k('xb'), pg_temp.cierre() || jsonb_build_object('cirujano_id', pg_temp.u('e2')));
  assert r ->> 'ingreso' = 'creado' and (pg_temp.est((r ->> 'estancia_id')::uuid)).servicio_id = pg_temp.u('b2');
  assert jsonb_array_length(app.ingresos_por_completar() -> 'por_completar') = 1;
  -- Y A no ve el de B. Nadie escribe la tabla de anulados ni las piezas internas desde la app.
  perform pg_temp.como(pg_temp.u('d6'));
  assert app.ingresos_por_completar()::text not like '%Externa Vecina%';
  assert exists (select from public.cirugia_cierres_anulados);
  -- Medicina Interna A no ha estrenado Quirófano: vacío, no 42501.
  perform pg_temp.como(pg_temp.u('d9'));
  assert app.ingresos_por_completar() = '{"por_completar": [], "sin_ingresar": []}';
  perform pg_temp.como(pg_temp.u('d6'));
  assert pg_temp.error_de('delete from public.cirugia_cierres_anulados') like '42501:%';
  assert pg_temp.error_de(format('select app.ingreso_tras_cirugia(c) from public.cirugias c where id = %L', pg_temp.k('int'))) like '42501:%';
end $$;
reset role;
rollback;
