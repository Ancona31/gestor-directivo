-- Pruebas de 0154 (docs/decisiones/2026-11-30-prueba-jefe-otro-servicio-labs-programar.md, §2):
-- la fecha de toma la pone quien captura (ninguna función cae a now() ni al ingreso), la batería
-- se guarda en UNA operación atómica e idempotente, cada renglón cuelga de su batería, la foto de
-- la hoja queda ligada a la batería, la lectura agrupa por batería con la vigencia de siempre.
-- Independiente de la hora: todo es relativo a now() (bd-reloj.sh 07:05, 00:10 y fin de mes).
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
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
create or replace function pg_temp.ingresar(nombre text, nss text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1970OR', p_diagnostico_texto => 'Fractura') ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.abiertos(n text) returns text[]
language sql as $$
  select coalesce(array_agg(p.tipo::text order by p.tipo::text), '{}') from public.pendientes p
   where p.estancia_id = pg_temp.k(n) and p.estado = 'abierto'
$$;
create or replace function pg_temp.subir(archivo uuid) returns void
language sql as $$
  insert into storage.objects (bucket_id, name, owner, metadata)
  select a.bucket, a.ruta, auth.uid(), jsonb_build_object('size', a.bytes, 'mimetype', a.mime)
    from public.archivos a where a.id = archivo
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000145a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000145a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000145b1', '00000000-0000-0000-0000-0000000145a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000145b2', '00000000-0000-0000-0000-0000000145a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000145b1', '00000000-0000-0000-0000-0000000145a1', 10, '{}'),
  ('00000000-0000-0000-0000-0000000145b2', '00000000-0000-0000-0000-0000000145a2', 10, '{}');
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000145d' || n)::uuid, true from generate_series(1, 3) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000145c1', '00000000-0000-0000-0000-0000000145a1', '00000000-0000-0000-0000-0000000145b1', 'residente', 'Residente Prueba A'),
  ('00000000-0000-0000-0000-0000000145c2', '00000000-0000-0000-0000-0000000145a2', '00000000-0000-0000-0000-0000000145b2', 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000145c1', '00000000-0000-0000-0000-0000000145a1', '00000000-0000-0000-0000-0000000145b1', null, 'R2');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000145c2', '00000000-0000-0000-0000-0000000145a2', '00000000-0000-0000-0000-0000000145b2', null, 'R2');
-- d1: residente A · d2: residente B · d3: quirófano A
create temp table tok as select app.crear_enlace('00000000-0000-0000-0000-0000000145b1', 'personal') as a,
                                app.crear_enlace('00000000-0000-0000-0000-0000000145b2', 'personal') as b,
                                app.crear_enlace('00000000-0000-0000-0000-0000000145b1', 'quirofano') as q;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000145d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000145d2', null, null)).id;
select (app.canjear_enlace((select q from tok), '00000000-0000-0000-0000-0000000145d3', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;
grant select on k to anon;

-- ── 0. Privilegios: solo lectura de tabla; escritura solo por función ──────────
do $$
begin
  assert has_table_privilege('authenticated', 'public.baterias_laboratorio', 'SELECT');
  assert not has_table_privilege('authenticated', 'public.baterias_laboratorio', 'INSERT, UPDATE, DELETE, TRUNCATE');
  assert not has_any_column_privilege('anon', 'public.baterias_laboratorio', 'SELECT, INSERT, UPDATE');
  assert not has_any_column_privilege('service_role', 'public.baterias_laboratorio', 'SELECT, INSERT, UPDATE');
  assert not has_table_privilege('service_role', 'public.baterias_laboratorio', 'DELETE, TRUNCATE');
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.baterias_laboratorio'::regclass);
  assert has_function_privilege('authenticated',
    'app.fn_capturar_bateria(uuid, timestamptz, uuid, jsonb, jsonb, boolean, public.contexto_laboratorio, uuid, uuid, jsonb)', 'EXECUTE');
  assert not has_function_privilege('anon',
    'app.fn_capturar_bateria(uuid, timestamptz, uuid, jsonb, jsonb, boolean, public.contexto_laboratorio, uuid, uuid, jsonb)', 'EXECUTE');
  assert not has_function_privilege('authenticated',
    'app.censo_nueva_bateria(public.estancias, timestamptz, boolean, public.contexto_laboratorio, uuid, uuid)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.censo_validar_toma(timestamptz, timestamptz)', 'EXECUTE');
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000145d2');
select app.declarar_personal('00000000-0000-0000-0000-0000000145c2');
select pg_temp.como('00000000-0000-0000-0000-0000000145d1');
select app.declarar_personal('00000000-0000-0000-0000-0000000145c1');

-- ── 1. Sin fecha no se guarda (en ninguna vía) ─────────────────────────────────
do $$
begin
  perform pg_temp.guardar('p1', pg_temp.ingresar('Uno', '1450000001'));
  perform pg_temp.guardar('p2', pg_temp.ingresar('Dos', '1450000002'));
  assert pg_temp.error_de(format($q$select app.fn_capturar_laboratorios(%L, p_hb => 12)$q$, pg_temp.k('p1')))
         like '22023:%fecha de toma%', 'fn_capturar_laboratorios no cae a now()';
  assert pg_temp.error_de(format($q$select app.fn_agregar_laboratorio(%L, 'Lactato', '2')$q$, pg_temp.k('p1')))
         like '22023:%fecha de toma%', 'fn_agregar_laboratorio no cae a now()';
  assert pg_temp.error_de(format($q$select app.fn_completar_ingreso(%L, p_hb => 12, p_tp_seg => 12, p_plaquetas => 200000)$q$,
                                 pg_temp.k('p1'))) like '22023:%fecha de toma%', 'fn_completar_ingreso no cae al ingreso';
  assert pg_temp.error_de(format($q$select app.fn_capturar_bateria(%L, null, gen_random_uuid(), '{"hb": 12}')$q$,
                                 pg_temp.k('p1'))) like '22023:%fecha de toma%', 'la batería tampoco';
  assert (select count(*) from public.laboratorios) + (select count(*) from public.laboratorios_personalizados)
       + (select count(*) from public.baterias_laboratorio) = 0, 'nada quedó a medias';
  -- Sin laboratorios, completar el ingreso no pide fecha.
  perform app.fn_completar_ingreso(pg_temp.k('p1'), p_protocolo => array['ecg']);
end $$;

-- ── 2. Batería: atómica, idempotente, con fecha y hora elegidas ────────────────
do $$
declare
  r jsonb;
  r2 jsonb;
  clave uuid := gen_random_uuid();
  b public.baterias_laboratorio;
  ayer timestamptz := now() - interval '1 day';
begin
  r := app.fn_capturar_bateria(pg_temp.k('p1'), ayer, clave,
         p_fijos => '{"hb": 12.4, "tp_seg": 13.1, "plaquetas": 245000, "glucosa": 104}',
         p_otros => '[{"nombre": " NT-proBNP ", "valor": "1450", "unidad": "pg/mL"}, {"nombre": "Lactato", "valor": "1.8"}]',
         p_con_hora => true);
  assert not (r ->> 'repetido')::boolean and r ->> 'contexto' = 'prequirurgico', r::text;
  perform pg_temp.guardar('b1', (r ->> 'bateria_id')::uuid);
  select * into b from public.baterias_laboratorio where id = pg_temp.k('b1');
  assert b.tomado_en = ayer and b.con_hora and b.clave_idempotencia = clave
     and b.capturado_por = '00000000-0000-0000-0000-0000000145c1', b::text;
  assert (select count(*) from public.laboratorios l where l.bateria_id = b.id and l.tomado_en = ayer and l.hb = 12.4
            and l.tp_seg = 13.1 and l.plaquetas = 245000 and l.glucosa = 104 and l.tsh is null) = 1;
  assert (select array_agg(l.nombre order by l.nombre) from public.laboratorios_personalizados l
           where l.bateria_id = b.id and l.tomado_en = ayer) = array['Lactato', 'NT-proBNP'];
  -- Efectos de siempre: Hb del censo y pendientes de laboratorio cerrados.
  assert (select hb_ultima from public.estancias where id = pg_temp.k('p1')) = 12.4;
  assert not ('labs_prequirurgicos' = any (pg_temp.abiertos('p1'))), pg_temp.abiertos('p1')::text;
  -- Repetir con la misma clave: la misma batería, sin duplicar (aunque cambien los valores).
  r2 := app.fn_capturar_bateria(pg_temp.k('p1'), now(), clave, '{"hb": 7}');
  assert (r2 ->> 'repetido')::boolean and r2 ->> 'bateria_id' = r ->> 'bateria_id'
     and r2 ->> 'laboratorio_id' = r ->> 'laboratorio_id' and jsonb_array_length(r2 -> 'otros') = 2, r2::text;
  assert (select count(*) from public.baterias_laboratorio) = 1 and (select count(*) from public.laboratorios) = 1;
  assert pg_temp.error_de(format($q$select app.fn_capturar_bateria(%L, now(), %L, '{"hb": 7}')$q$,
                                 pg_temp.k('p2'), clave)) like '22023:%idempotencia%', 'clave de otra estancia';

  -- Solo el día (sin hora) y solo agregados: batería de un renglón.
  r := app.fn_capturar_bateria(pg_temp.k('p1'), now() - interval '2 days', gen_random_uuid(),
         p_otros => '[{"nombre": "Ferritina", "valor": "< 5", "unidad": "ng/mL"}]');
  perform pg_temp.guardar('b0', (r ->> 'bateria_id')::uuid);
  assert r ->> 'laboratorio_id' is null and jsonb_array_length(r -> 'otros') = 1;
  assert not (select con_hora from public.baterias_laboratorio where id = pg_temp.k('b0'));

  -- Hoy, más reciente: Hb nueva; la de ayer deja de ser la vigente.
  r := app.fn_capturar_bateria(pg_temp.k('p1'), now() - interval '10 minutes', gen_random_uuid(),
         p_fijos => '{"hb": 11.0, "tsh": 2.35}', p_otros => '[{"nombre": "nt-probnp", "valor": "1200", "unidad": "pg/mL"}]');
  perform pg_temp.guardar('b2', (r ->> 'bateria_id')::uuid);
  assert (select hb_ultima from public.estancias where id = pg_temp.k('p1')) = 11.0;

  -- Rechazos (nada se guarda: la batería es todo o nada).
  assert pg_temp.error_de(format($q$select app.fn_capturar_bateria(%L, now() + interval '1 hour', gen_random_uuid(), '{"hb": 9}')$q$,
                                 pg_temp.k('p1'))) like '22023:%futura%';
  assert pg_temp.error_de(format($q$select app.fn_capturar_bateria(%L, now() - interval '800 days', gen_random_uuid(), '{"hb": 9}')$q$,
                                 pg_temp.k('p1'))) like '22023:%dos años%';
  assert pg_temp.error_de(format($q$select app.fn_capturar_bateria(%L, now(), null, '{"hb": 9}')$q$,
                                 pg_temp.k('p1'))) like '22023:%clave%';
  assert pg_temp.error_de(format($q$select app.fn_capturar_bateria(%L, now(), gen_random_uuid())$q$,
                                 pg_temp.k('p1'))) like '22023:%al menos un valor%', 'vacía';
  assert pg_temp.error_de(format($q$select app.fn_capturar_bateria(%L, now(), gen_random_uuid(), '{"ldh": 300}')$q$,
                                 pg_temp.k('p1'))) like '22023:%desconocido%';
  assert pg_temp.error_de(format($q$select app.fn_capturar_bateria(%L, now(), gen_random_uuid(), '{"hb": "12"}')$q$,
                                 pg_temp.k('p1'))) like '22023:%números%';
  assert pg_temp.error_de(format($q$select app.fn_capturar_bateria(%L, now(), gen_random_uuid(), '{"plaquetas": 150.5}')$q$,
                                 pg_temp.k('p1'))) like '22023:%entero%';
  assert pg_temp.error_de(format($q$select app.fn_capturar_bateria(%L, now(), gen_random_uuid(), '{"hb": 99}')$q$,
                                 pg_temp.k('p1'))) like '23514:%', 'fuera de rango: lo frena la tabla';
  assert pg_temp.error_de(format($q$select app.fn_capturar_bateria(%L, now(), gen_random_uuid(), '{"hb": 9}', '[{"nombre": "Hb", "valor": "9"}]')$q$,
                                 pg_temp.k('p1'))) like '22023:%laboratorio fijo%';
  assert pg_temp.error_de(format($q$select app.fn_capturar_bateria(%L, now(), gen_random_uuid(), '{}', '[{"nombre": "LDH", "valor": "1"}, {"nombre": "ldh", "valor": "2"}]')$q$,
                                 pg_temp.k('p1'))) like '22023:%dos veces%';
  assert pg_temp.error_de(format($q$select app.fn_capturar_bateria(%L, now(), gen_random_uuid(), '{"hb": 9}', '[{"nombre": "LDH", "valor": ""}]')$q$,
                                 pg_temp.k('p1'))) like '22023:%';
  assert (select count(*) from public.baterias_laboratorio) = 3, 'los rechazos no dejaron baterías';
  assert (select count(*) from public.laboratorios) = 2;
end $$;

-- ── 3. Laboratorio suelto = batería de un renglón; correcciones ─────────────────
do $$
declare r jsonb; l public.laboratorios_personalizados;
begin
  r := app.fn_capturar_laboratorios(pg_temp.k('p2'), p_hb => 10.2, p_tomado_en => now() - interval '3 hours');
  assert r ->> 'bateria_id' is not null and (select tomado_en from public.laboratorios where id = (r ->> 'laboratorio_id')::uuid)
         = now() - interval '3 hours';
  l := app.fn_agregar_laboratorio(pg_temp.k('p2'), 'Ferritina', '120', 'ng/mL', p_tomado_en => now() - interval '3 hours');
  assert l.bateria_id is not null and l.bateria_id <> (r ->> 'bateria_id')::uuid;
  -- Corregir la fecha de un agregado: la batería no cambia (identidad).
  l := app.fn_corregir_laboratorio_personalizado(l.id, 'Ferritina', '125', 'ng/mL');
  assert l.tomado_en = now() - interval '3 hours', 'corregir sin fecha conserva la elegida';
end $$;

-- ── 4. Contexto posquirúrgico y avisos (como con fn_capturar_laboratorios) ─────
reset role;
insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, estancia_id, origen, estado,
                             procedimiento_planeado_texto, entrada_quirofano, salida_quirofano, sangrado_ml)
select '00000000-0000-0000-0000-0000000145e1', e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', 'realizada',
       'Osteosíntesis', now() - interval '6 hours', now() - interval '4 hours', 300
  from public.estancias e where e.id = pg_temp.k('p2');
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000145d1');
do $$
declare r jsonb;
begin
  perform app.fn_crear_pendiente(pg_temp.k('p2'), 'hb_posquirurgica');
  r := app.fn_capturar_bateria(pg_temp.k('p2'), now() - interval '1 hour', gen_random_uuid(), '{"hb": 7.6}');
  assert r ->> 'contexto' = 'posquirurgico' and r ->> 'cirugia_id' = '00000000-0000-0000-0000-0000000145e1', r::text;
  assert r -> 'alertas' @> '[{"clave": "hb_posquirurgica_baja", "nueva": true}, {"clave": "valorar_transfusion", "nueva": true}]', r::text;
  assert not ('hb_posquirurgica' = any (pg_temp.abiertos('p2')));
  -- Antes de la cirugía: prequirúrgico.
  r := app.fn_capturar_bateria(pg_temp.k('p2'), now() - interval '8 hours', gen_random_uuid(), '{"glucosa": 120}');
  assert r ->> 'contexto' = 'prequirurgico' and r ->> 'cirugia_id' is null, r::text;
end $$;

-- ── 5. Foto de la hoja ligada a la batería ─────────────────────────────────────
do $$
declare r jsonb; j public.adjuntos;
begin
  r := app.fn_reservar_hoja_laboratorio(pg_temp.k('b1'), 300000);
  perform pg_temp.guardar('hoja', (r ->> 'archivo_id')::uuid);
  select * into j from public.adjuntos where id = (r ->> 'adjunto_id')::uuid;
  assert j.bateria_id = pg_temp.k('b1') and j.tipo = 'documento' and j.titulo = 'Hoja de laboratorio'
     and j.fecha = app.fecha_merida(now() - interval '1 day') and j.paginas = 1, j::text;
  assert pg_temp.error_de(format($q$select app.fn_reservar_hoja_laboratorio(%L, 1000)$q$, gen_random_uuid()))
         like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_reservar_hoja_laboratorio(%L, 1000, 0)$q$, pg_temp.k('b1')))
         like '22023:%';
  assert pg_temp.error_de(format($q$select app.fn_reservar_hoja_laboratorio(%L, 20000000)$q$, pg_temp.k('b1')))
         is not null, 'más de 10 MB: el tope del documento';
  perform pg_temp.subir(pg_temp.k('hoja'));
end $$;
reset role;
set local role service_role;
select app.fn_confirmar_archivo(pg_temp.k('hoja'), sha256('pdf sintético de la hoja')) is not null;
reset role;
set local role authenticated;

-- ── 6. Lectura por batería con la vigencia de siempre ──────────────────────────
do $$
declare lista jsonb := app.baterias_de(pg_temp.k('p1')); b1 jsonb; b2 jsonb; b0 jsonb;
begin
  assert jsonb_array_length(lista) = 3, lista::text;
  assert lista -> 0 ->> 'id' = pg_temp.k('b2')::text and lista -> 1 ->> 'id' = pg_temp.k('b1')::text
     and lista -> 2 ->> 'id' = pg_temp.k('b0')::text, 'la toma más reciente primero';
  b2 := lista -> 0; b1 := lista -> 1; b0 := lista -> 2;
  assert not (b1 ->> 'legado')::boolean and (b1 ->> 'con_hora')::boolean and not (b0 ->> 'con_hora')::boolean;
  -- Hb: la vigente es la de hoy; TP, plaquetas y glucosa siguen vigentes en la de ayer.
  assert (b2 #>> '{fijos,hb,vigente}')::boolean and not (b1 #>> '{fijos,hb,vigente}')::boolean, lista::text;
  assert (b1 #>> '{fijos,tp,vigente}')::boolean and (b1 #>> '{fijos,plaquetas,valor}')::int = 245000;
  assert b2 #>> '{fijos,tsh,valor}' = '2.350' and b2 -> 'fijos' -> 'tp' is null;
  -- Agregados: el último de cada nombre es el vigente.
  assert (select (x ->> 'vigente')::boolean from jsonb_array_elements(b2 -> 'otros') x where x ->> 'nombre' = 'nt-probnp');
  assert not (select (x ->> 'vigente')::boolean from jsonb_array_elements(b1 -> 'otros') x where x ->> 'nombre' = 'NT-proBNP');
  assert (select (x ->> 'vigente')::boolean from jsonb_array_elements(b1 -> 'otros') x where x ->> 'nombre' = 'Lactato');
  -- La foto, junto a su batería (y fuera de las demás).
  assert jsonb_array_length(b1 -> 'fotos') = 1 and b1 #>> '{fotos,0,bateria_id}' = pg_temp.k('b1')::text
     and b1 #>> '{fotos,0,titulo}' = 'Hoja de laboratorio', b1 -> 'fotos';
  assert jsonb_array_length(b2 -> 'fotos') = 0;
  assert b1 #>> '{capturado_por,nombre}' = 'Residente Prueba A';
  -- La lista general de adjuntos también la trae, marcada con su batería.
  assert (select x ->> 'bateria_id' from jsonb_array_elements(app.adjuntos_de_estancia(pg_temp.k('p1'))) x)
         = pg_temp.k('b1')::text;
  -- Anular un renglón lo saca de su batería; la batería sin renglones vivos desaparece.
  perform app.fn_anular_laboratorio_personalizado(
    (select id from public.laboratorios_personalizados where bateria_id = pg_temp.k('b0')), 'Era de otro paciente');
  assert jsonb_array_length(app.baterias_de(pg_temp.k('p1'))) = 2;
end $$;

-- Quirófano lee las baterías (como los laboratorios) pero no captura ni ve fotos.
select pg_temp.como('00000000-0000-0000-0000-0000000145d3');
do $$
begin
  assert jsonb_array_length(app.baterias_de(pg_temp.k('p1'))) = 2;
  assert jsonb_array_length(app.baterias_de(pg_temp.k('p1')) -> 1 -> 'fotos') = 0, 'quirófano no ve adjuntos';
  assert pg_temp.error_de(format($q$select app.fn_capturar_bateria(%L, now(), gen_random_uuid(), '{"hb": 9}')$q$,
                                 pg_temp.k('p1'))) like '42501:%';
  assert pg_temp.error_de(format($q$select app.fn_reservar_hoja_laboratorio(%L, 1000)$q$, pg_temp.k('b1'))) like '42501:%';
end $$;
-- Otro servicio no ve ni captura nada de A.
select pg_temp.como('00000000-0000-0000-0000-0000000145d2');
do $$
begin
  assert app.baterias_de(pg_temp.k('p1')) = '[]'::jsonb;
  assert (select count(*) from public.baterias_laboratorio) = 0;
  assert pg_temp.error_de(format($q$select app.fn_capturar_bateria(%L, now(), gen_random_uuid(), '{"hb": 9}')$q$,
                                 pg_temp.k('p1'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_reservar_hoja_laboratorio(%L, 1000)$q$, pg_temp.k('b1'))) like 'P0002:%';
end $$;
reset role;
set local role anon;
select pg_temp.como(null);
do $$
begin
  assert pg_temp.error_de($q$select count(*) from public.baterias_laboratorio$q$) like '42501:%';
  assert pg_temp.error_de(format($q$select app.fn_capturar_bateria(%L, now(), gen_random_uuid(), '{"hb": 9}')$q$,
                                 pg_temp.k('p1'))) like '42501:%';
end $$;
reset role;

-- ── 7. Renglones viejos (sin batería) se agrupan por su fecha; identidad fija ──
do $$
declare lista jsonb; e public.estancias;
begin
  select * into e from public.estancias where id = pg_temp.k('p2');
  insert into public.laboratorios (unidad_id, servicio_id, estancia_id, tomado_en, contexto, hb, tp_seg)
  values (e.unidad_id, e.servicio_id, e.id, e.ingreso_en, 'prequirurgico', 13, 12);
  insert into public.laboratorios_personalizados (unidad_id, servicio_id, estancia_id, nombre, valor, tomado_en)
  values (e.unidad_id, e.servicio_id, e.id, 'VSG', '20', e.ingreso_en);
  lista := app.baterias_de(e.id);
  assert (select count(*) from jsonb_array_elements(lista) x where (x ->> 'legado')::boolean) = 1, lista::text;
  assert (select x #>> '{fijos,hb,valor}' from jsonb_array_elements(lista) x where (x ->> 'legado')::boolean) = '13.0'
     and (select jsonb_array_length(x -> 'otros') from jsonb_array_elements(lista) x where (x ->> 'legado')::boolean) = 1;
  -- La batería no se edita ni se borra; los renglones no cambian de batería.
  assert pg_temp.error_de(format($q$update public.baterias_laboratorio set con_hora = false where id = %L$q$, pg_temp.k('b1')))
         like 'P0001:%inmutable%';
  assert pg_temp.error_de(format($q$delete from public.baterias_laboratorio where id = %L$q$, pg_temp.k('b1')))
         like 'P0001:%inmutable%';
  assert pg_temp.error_de(format($q$update public.laboratorios set bateria_id = null where bateria_id = %L$q$, pg_temp.k('b1')))
         like 'P0001:%';
  assert pg_temp.error_de(format($q$update public.laboratorios_personalizados set bateria_id = null where bateria_id = %L$q$,
                                 pg_temp.k('b1'))) like 'P0001:%identidad%';
  assert pg_temp.error_de(format($q$update public.adjuntos set bateria_id = null where bateria_id = %L$q$, pg_temp.k('b1')))
         like 'P0001:%identidad%';
  -- Misma estancia por llave compuesta.
  assert pg_temp.error_de(format(
    $q$insert into public.laboratorios (unidad_id, servicio_id, estancia_id, tomado_en, contexto, hb, bateria_id)
       values (%L, %L, %L, now(), 'prequirurgico', 10, %L)$q$, e.unidad_id, e.servicio_id, e.id, pg_temp.k('b1')))
    like '23503:%laboratorios_bateria_misma_estancia%';
end $$;

rollback;
