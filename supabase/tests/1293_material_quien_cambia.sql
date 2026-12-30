-- Pruebas de 1293 (Material: quién puede cambiar un pedido, con y sin fecha quirúrgica). Dos unidades: A
-- (a1/b1): jefa e1, suplente vigente c4, médico de base c5, residente c6 y proveedor aa; B (a2/b2), la vecina:
-- jefe e2 y residente c8. Todo inventado.
begin;
\ir lib/sin_pantalla.sql
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001293' || n)::uuid $$;
create or replace function pg_temp.como(n text) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.u(n)::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true)
$$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.hoy(n text) returns date
language sql stable security definer as $$ select app.hoy_de_la_unidad(pg_temp.u(n)) $$;
create or replace function pg_temp.t(dias integer, minuto integer) returns timestamptz
language sql stable security definer as $$
  select ((pg_temp.hoy('a1') + dias)::timestamp + make_interval(mins => minuto)) at time zone app.zona_horaria_unidad(pg_temp.u('a1'))
$$;
create or replace function pg_temp.sh(unidad text) returns uuid
language sql stable security definer as $$
  select h.id from public.servicios_hospital h where h.unidad_id = pg_temp.u(unidad) and h.abreviatura = 'ORT' and h.quitado_en is null
$$;
-- Un internado listo para programar.
create or replace function pg_temp.ingresar(n text, nss text) returns void
language plpgsql as $$
declare
  v uuid;
begin
  v := (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Paciente ' || n, p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR',
    p_diagnostico_texto => 'Fractura de prueba', p_ingreso_en => now() - interval '1 day', p_comorbilidades => '{}',
    p_sin_alergias_conocidas => true, p_anticoagulante => false, p_requiere_protocolo => true) ->> 'estancia_id')::uuid;
  insert into k values (n, v);
  perform app.fn_capturar_laboratorios(v, 13, 12, 250000, 100, null, now() - interval '1 hour', 'prequirurgico', null, gen_random_uuid());
  perform app.fn_resolver_pendiente(p.id, 'Ya está') from public.pendientes p
   where p.estancia_id = v and p.estado = 'abierto' and p.tipo in ('ecg', 'rx_torax', 'rx_lesion');
  perform app.fn_capturar_valoracion(v, 'vpa', 'apto', pg_temp.hoy('a1'), null, null, gen_random_uuid(), null);
end $$;
create or replace function pg_temp.es_cirugia(n text) returns boolean language sql as $$ select n like 'cx%' $$;
create or replace function pg_temp.leer(n text) returns jsonb
language sql as $$
  select app.pedido_material(case when pg_temp.es_cirugia(n) then pg_temp.k(n) end, case when not pg_temp.es_cirugia(n) then pg_temp.k(n) end)
$$;
-- Pide (o cambia) con esas claves, una opción por clave, sobre la versión que hay ahora.
create or replace function pg_temp.pedir(n text, claves text[], p_clave uuid default null) returns jsonb
language sql as $$
  select app.fn_pedir_material(case when pg_temp.es_cirugia(n) then pg_temp.k(n) end, case when not pg_temp.es_cirugia(n) then pg_temp.k(n) end,
    (select jsonb_agg(jsonb_build_object('renglones', jsonb_build_array(jsonb_build_object('tipo', 'pieza', 'clave', c))) order by o)
       from unnest(claves) with ordinality x (c, o)), null, (pg_temp.leer(n) ->> 'version')::int, p_clave)
$$;
-- Quién puede: «equipo:motivo» de cada quien al leer; y al intentar cambiarlo tiene que pasar lo mismo.
create or replace function pg_temp.revisar(n text, esperado text[]) returns void
language plpgsql as $$
declare
  q text;
  p jsonb;
  h text;
  salida text[] := '{}';
begin
  foreach q in array array['d5', 'd6', 'f4', 'f1'] loop
    perform pg_temp.como(q);
    p := pg_temp.leer(n);
    assert (p ->> 'puede_cambiar')::boolean = (p -> 'motivo_no_cambia' = 'null'), p::text;
    salida := salida || (q || ':' || coalesce(p ->> 'motivo_no_cambia', 'si'));
    h := 'si';
    begin
      perform pg_temp.pedir(n, array['060.725.1642', '060.899.0305']);
      raise exception using errcode = 'ZZ001';
    exception when others then
      if sqlstate <> 'ZZ001' then
        get stacked diagnostics h = pg_exception_hint;
        assert sqlstate = 'P0001', sqlerrm;
      end if;
    end;
    assert h = case when (p ->> 'puede_cambiar')::boolean then 'si' else 'solo_jefatura' end, n || ' ' || q || ': ' || h;
  end loop;
  assert salida = esperado, n || ': ' || salida::text;
end $$;
create or replace function pg_temp.programar(n text, minuto integer) returns uuid
language sql as $$
  select (pg_temp.programar_por_hora(case when pg_temp.es_cirugia(n) then pg_temp.k(n) end, case when not pg_temp.es_cirugia(n) then pg_temp.k(n) end,
    pg_temp.k('sala'), pg_temp.t(3, minuto), 60, p_procedimiento_cie9 => '79.36', p_procedimiento_texto => 'RAFI de prueba',
    p_diagnostico_cie10 => 'S82.2', p_diagnostico_texto => 'Fractura de prueba')
    ->> 'programacion_id')::uuid
$$;

insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 40, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous) select pg_temp.u(x), x like 'd%'
  from unnest(array['f1', 'f2', 'f4', 'd5', 'd6', 'd8', 'da']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefa A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe B', pg_temp.u('f2')),
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Suplente Cuatro', pg_temp.u('f4')),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Cinco', null),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Seis', null),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Residente Ocho', null),
  (pg_temp.u('aa'), pg_temp.u('a1'), pg_temp.u('b1'), 'proveedor', 'Proveedor Ficticio', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), '12930004'), (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '12930005');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'R2'), (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'R2');
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta)
  values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c4'), pg_temp.hoy('a1') - 1, pg_temp.hoy('a1') + 5);
insert into public.proveedores_miembros (personal_id, unidad_id, servicio_id, empresa_nombre)
  values (pg_temp.u('aa'), pg_temp.u('a1'), pg_temp.u('b1'), 'Ortomédica Ficticia');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado)
  select pg_temp.u('d' || x.n), p.servicio_id, p.unidad_id, x.ambito::public.ambito_acceso, p.id, true, false, 'pin', true
    from (values ('5', 'c5', 'personal'), ('6', 'c6', 'personal'), ('8', 'c8', 'personal'), ('a', 'aa', 'proveedor')) x (n, persona, ambito)
    join public.personal p on p.id = pg_temp.u(x.persona);
-- Una de consulta externa recién enviada, como la deja el formulario: su nombre escrito y el pedido por completar.
insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo)
  values (pg_temp.u('71'), pg_temp.u('a1'), pg_temp.u('b1'), app.normalizar_nss('9000000094'), '1M1990OR', 'Externa Uno');
insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, origen, estado, diagnostico_cie10, diagnostico_texto,
                             procedimiento_planeado_cie9, procedimiento_planeado_texto, requiere_material)
  values (pg_temp.u('81'), pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('71'), 'externa', 'en_cola', 'S82.2', 'Fractura de tibia',
          '79.36', 'Osteosíntesis', true);
insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, nombre, estado, solicitada_por)
  values (pg_temp.u('a1'), pg_temp.u('b1'), 'externa', pg_temp.u('81'), 'Placa de prueba', 'solicitado', pg_temp.u('c5'));
insert into k values ('cx_externa', pg_temp.u('81'));
grant execute on all functions in schema pg_temp to public;
grant select, insert on k to authenticated;

set local role authenticated;
do $$
begin
  perform pg_temp.como('f1');
  assert app.fn_estrenar_quirofano() = pg_temp.u('b1');
  insert into k values ('sala', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala 1',
    'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'), 'opera_fin_de_semana', true, 'fija', pg_temp.sh('a1')), null));
  perform app.fn_agregar_contrato_material(null, '{"nombre":"Ortomédica Ficticia"}',
    jsonb_build_object('numero', 'LP-PRUEBA-1293', 'anio', extract(year from pg_temp.hoy('a1'))::int,
                       'vigente_desde', pg_temp.hoy('a1') - 100, 'vigente_hasta', pg_temp.hoy('a1') + 100),
    '[{"nombre":"Grupo 3","claves":["060.725.1642","060.899.0305"]}]');
end $$;
reset role;
update public.proveedores_miembros set referencia_externa = (select id from public.empresas_proveedoras where nombre = 'Ortomédica Ficticia' and servicio_id = pg_temp.u('b1'))
 where personal_id = pg_temp.u('aa');
set local role authenticated;
select pg_temp.como('d6');
select pg_temp.ingresar(x.n, x.nss) from (values ('piso', '9000000011'), ('texto', '9000000029'), ('sin_pedir', '9000000037')) x (n, nss);

-- ── 1. Internado sin fecha: todos piden y cambian; el proveedor lo ve desde que se guarda ───────
do $$
declare
  r jsonb;
  v_clave uuid;
  v_prog uuid;
begin
  perform pg_temp.revisar('piso', array['d5:si', 'd6:si', 'f4:si', 'f1:si']);
  perform pg_temp.como('d6');
  perform pg_temp.pedir('piso', array['060.725.1642']);
  perform pg_temp.revisar('piso', array['d5:si', 'd6:si', 'f4:si', 'f1:si']);
  perform pg_temp.como('da');
  assert (select array_agg((x ->> 'paciente') || ' · ' || (x ->> 'texto')) from jsonb_array_elements(app.proximos_por_programar()) x)
       = array['Paciente piso · Paciente hospitalizado, esperando cirugía. Todavía no está programado. Solo informativo.'],
         app.proximos_por_programar()::text;
  assert app.solicitudes_del_proveedor() = '[]'::jsonb;
  -- Ya confirmado: igual lo cambia el médico de base, y vuelve a «Solicitado».
  perform pg_temp.como('f1');
  perform app.fn_marcar_opcion_material((pg_temp.leer('piso') #>> '{opciones,0,id}')::uuid, 'confirmada');
  assert pg_temp.leer('piso') ->> 'estado' = 'confirmado';
  perform pg_temp.revisar('piso', array['d5:si', 'd6:si', 'f4:si', 'f1:si']);
  perform pg_temp.como('d5');
  v_clave := gen_random_uuid();
  r := pg_temp.pedir('piso', array['060.899.0305'], v_clave);
  assert r ->> 'estado' = 'solicitado' and r ->> 'folio' = '1', r::text;

  -- ── 2. Con fecha: solo la jefa y su suplente ──
  perform pg_temp.como('f1');
  v_prog := pg_temp.programar('piso', 480);
  perform pg_temp.revisar('piso', array['d5:con_fecha', 'd6:con_fecha', 'f4:si', 'f1:si']);
  insert into k values ('cx_piso', (pg_temp.leer('piso') ->> 'cirugia_id')::uuid);
  perform pg_temp.revisar('cx_piso', array['d5:con_fecha', 'd6:con_fecha', 'f4:si', 'f1:si']);
  -- El reintento de lo que ya había guardado contesta igual, aunque entre tanto se le haya dado fecha.
  perform pg_temp.como('d5');
  assert (pg_temp.pedir('piso', array['060.899.0305'], v_clave) ->> 'repetido')::boolean;
  -- Ver e imprimir siguen siendo de todos.
  assert app.vale_material(null, pg_temp.k('piso')) ->> 'folio' = '1';
  perform app.fn_marcar_vale_impreso(null, pg_temp.k('piso'));
  perform pg_temp.como('da');
  assert app.proximos_por_programar() = '[]'::jsonb and jsonb_array_length(app.solicitudes_del_proveedor()) = 1;
  perform pg_temp.como('f4');
  assert pg_temp.pedir('piso', array['060.725.1642']) ->> 'estado' = 'solicitado', 'el suplente sí';

  -- ── 3. Se le quita la fecha: vuelve a poder cambiarse ──
  perform pg_temp.como('f1');
  perform app.fn_desprogramar(v_prog, 'Prueba');
  perform pg_temp.revisar('piso', array['d5:si', 'd6:si', 'f4:si', 'f1:si']);
  perform pg_temp.como('da');
  assert jsonb_array_length(app.proximos_por_programar()) = 1;
  perform pg_temp.como('d6');
  assert pg_temp.pedir('piso', array['060.899.0305']) ->> 'estado' = 'solicitado';
end $$;

-- ── 4. Con fecha y nunca se pidió: el primero, cualquiera; después, la jefatura ─────────────────
do $$
begin
  perform pg_temp.como('f1');
  perform pg_temp.programar('sin_pedir', 600);
  perform pg_temp.revisar('sin_pedir', array['d5:si', 'd6:si', 'f4:si', 'f1:si']);
  perform pg_temp.como('d6');
  assert pg_temp.pedir('sin_pedir', array['060.725.1642']) ->> 'folio' = '2';
  perform pg_temp.revisar('sin_pedir', array['d5:con_fecha', 'd6:con_fecha', 'f4:si', 'f1:si']);
  -- Pedido solo escrito (el vale de Piso): sin fecha lo completa cualquiera; con fecha ya es un cambio.
  perform app.fn_pendiente_solicitar((app.fn_contestar_material(pg_temp.k('texto'), true) ->> 'pendiente_id')::uuid, gen_random_uuid());
  assert (pg_temp.leer('texto') ->> 'en_texto')::boolean;
  perform pg_temp.revisar('texto', array['d5:si', 'd6:si', 'f4:si', 'f1:si']);
  perform pg_temp.como('f1');
  perform pg_temp.programar('texto', 720);
  perform pg_temp.revisar('texto', array['d5:con_fecha', 'd6:con_fecha', 'f4:si', 'f1:si']);
end $$;

-- ── 5. Consulta externa: completar el recién enviado (y su reintento); después, la jefatura ──────
do $$
declare
  v_clave uuid := gen_random_uuid();
begin
  perform pg_temp.revisar('cx_externa', array['d5:si', 'd6:si', 'f4:si', 'f1:si']);
  perform pg_temp.como('d5');
  perform pg_temp.pedir('cx_externa', array['060.725.1642'], v_clave);
  assert (pg_temp.pedir('cx_externa', array['060.725.1642'], v_clave) ->> 'repetido')::boolean, 'su reintento';
  perform pg_temp.revisar('cx_externa', array['d5:externa', 'd6:externa', 'f4:si', 'f1:si']);
  perform pg_temp.como('f1');
  perform pg_temp.programar('cx_externa', 840);
  perform pg_temp.revisar('cx_externa', array['d5:externa', 'd6:externa', 'f4:si', 'f1:si']);
end $$;

-- ── 6. Urgencia: el primero, cualquiera; después, la jefatura ───────────────────────────────────
do $$
begin
  perform pg_temp.como('d6');
  insert into k values ('cx_urgencia', app.fn_solicitar_urgencia('{"nombre":"Urgencia Uno","edad":30,"sexo":"M"}',
    '{"motivo":"fractura_expuesta","diagnostico_cie10":"S82.2","diagnostico_texto":"Fractura expuesta de tibia","procedimiento_cie9":"79.36","procedimiento_texto":"RAFI de tibia","material":{"requiere":true,"texto":"Clavo de tibia"}}'::jsonb
      || jsonb_build_object('cirujano_id', pg_temp.u('c5')), gen_random_uuid()));
  perform pg_temp.revisar('cx_urgencia', array['d5:si', 'd6:si', 'f4:si', 'f1:si']);
  perform pg_temp.como('d5');
  perform pg_temp.pedir('cx_urgencia', array['060.725.1642']);
  perform pg_temp.revisar('cx_urgencia', array['d5:urgencia', 'd6:urgencia', 'f4:si', 'f1:si']);
end $$;

-- ── 7. Egresado: nadie, tampoco la jefa ─────────────────────────────────────────────────────────
reset role;
-- Sin sus cirugías vivas y fuera del censo, como queda al egresar; la regla se mira directo.
do $$
declare
  c public.cirugias;
  e public.estancias;
  m public.solicitudes_material;
begin
  perform pg_temp.como('f1');
  select * into e from public.estancias where id = pg_temp.k('piso');
  e.egreso_en := now();
  assert app.material_motivo_no_cambia(pg_temp.u('b1'), null, e, null) = 'cerrado';
  select * into c from public.cirugias where id = pg_temp.k('cx_externa');
  c.estado := 'realizada';
  assert app.material_motivo_no_cambia(pg_temp.u('b1'), c, null, null) = 'cerrado';
  assert not has_function_privilege('authenticated', 'app.material_motivo_no_cambia(uuid, public.cirugias, public.estancias, public.solicitudes_material)', 'EXECUTE');
end $$;
set local role authenticated;

-- ── 8. La unidad vecina: ni la jefatura de otro hospital lo ve ni lo cambia ─────────────────────
do $$
declare
  q text;
  n text;
begin
  foreach q in array array['f2', 'd8'] loop
    perform pg_temp.como(q);
    foreach n in array array['piso', 'sin_pedir', 'cx_piso', 'cx_externa', 'cx_urgencia'] loop
      begin
        perform app.pedido_material(case when pg_temp.es_cirugia(n) then pg_temp.k(n) end, case when not pg_temp.es_cirugia(n) then pg_temp.k(n) end);
        raise exception 'la vecina leyó %', n;
      exception when no_data_found then null;
      end;
      begin
        perform app.fn_pedir_material(case when pg_temp.es_cirugia(n) then pg_temp.k(n) end, case when not pg_temp.es_cirugia(n) then pg_temp.k(n) end,
                                      '[{"renglones":[{"tipo":"pieza","clave":"060.725.1642"}]}]');
        raise exception 'la vecina cambió %', n;
      exception when no_data_found then null;
      end;
    end loop;
  end loop;
end $$;

reset role;
rollback;
