-- Pruebas de 1509 («Programar sin protocolo quirúrgico», directo a Quirófano). Dos unidades: A (a1/b1), con jefa f1, médicos de base d4 y
-- d5 y residente d6; B (a2/b2), la vecina, con jefe f2 y médico de base d8. Todo inventado. Sin hora fija.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create function pg_temp.falla(consulta text) returns text language plpgsql as $$
declare
  h text;
begin
  execute consulta;
  return 'sin error';
exception when others then
  get stacked diagnostics h = pg_exception_hint;
  return sqlstate || ':' || coalesce(h, '');
end $$;
create function pg_temp.u(n text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000001509' || n)::uuid $$;
create function pg_temp.como(n text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.u(n)::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true)
$$;
create temp table k (nombre text primary key, id uuid not null);
create function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create function pg_temp.ingresar(n text, nss text, via public.via_ingreso default 'urgencias') returns void language sql as $$
  insert into k values (n, (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Paciente ' || n, p_via_ingreso => via, p_nss => nss, p_agregado => '1M2000OR',
    p_diagnostico_texto => 'Fractura de prueba', p_ingreso_en => now() - interval '3 days', p_comorbilidades => '{}',
    p_sin_alergias_conocidas => true, p_anticoagulante => false, p_requiere_protocolo => via <> 'posquirurgico',
    p_medico_tratante_id => case when via = 'posquirurgico' then pg_temp.u('c4') end,
    p_cirujano_id => case when via = 'posquirurgico' then pg_temp.u('c5') end) ->> 'estancia_id')::uuid)
$$;
create function pg_temp.cirugia(n text, cx text, p_estado text, p_origen text default 'piso') returns void
language plpgsql security definer as $$
declare
  c uuid;
begin
  insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado, diagnostico_texto, procedimiento_planeado_texto, cirujano_id)
  select e.unidad_id, e.servicio_id, e.paciente_id, e.id, p_origen::public.origen_cirugia, p_estado::public.estado_cirugia, 'Fractura', 'Osteosíntesis',
         (select x.id from public.personal x where x.servicio_id = e.servicio_id and x.tipo = 'jefe')
    from public.estancias e where e.id = pg_temp.k(n) returning id into c;
  insert into k values (cx, c);
end $$;
-- Deja la cirugía en un estado sin pasar por Quirófano.
create function pg_temp.pasa_a(cx text, p_estado text) returns void language sql security definer as $$
  update public.cirugias set estado = p_estado::public.estado_cirugia where id = pg_temp.k(cx) $$;
create function pg_temp.estancia(n text) returns public.estancias language sql security definer as $$ select e from public.estancias e where e.id = pg_temp.k(n) $$;
create function pg_temp.vigente(n text) returns jsonb language sql as $$ select app.programar_directo_ver(pg_temp.k(n)) -> 'vigente' $$;
-- Todo lo clínico de la estancia: lo que no debe cambiar por tocar el botón.
create function pg_temp.foto(n text) returns jsonb language sql security definer as $$
  select jsonb_build_object(
    'estancia', (select to_jsonb(e) from public.estancias e where e.id = pg_temp.k(n)),
    'pendientes', (select jsonb_agg(to_jsonb(p) order by p.id) from public.pendientes p where p.estancia_id = pg_temp.k(n)),
    'cirugias', (select jsonb_agg(to_jsonb(c) order by c.id) from public.cirugias c where c.estancia_id = pg_temp.k(n)),
    'inicios', (select count(*) from public.protocolo_inicios i where i.estancia_id = pg_temp.k(n)),
    'excepciones', (select count(*) from public.protocolo_excepciones x where x.estancia_id = pg_temp.k(n)))
$$;

insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A', 'America/Mexico_City'), (pg_temp.u('a2'), 'Hospital de prueba B', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'), (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 40, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous) select pg_temp.u(x), x like 'd%' from unnest(array['f1', 'f2', 'd4', 'd5', 'd6', 'd8']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefa A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe B', pg_temp.u('f2')),
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Cuatro', null),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Cinco', null),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Seis', null),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'medico_base', 'Base Ocho', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  select id, unidad_id, servicio_id, '8146000' || translate(right(id::text, 2), 'c', '0') from public.personal where id in (pg_temp.u('c4'), pg_temp.u('c5'), pg_temp.u('c8'));
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'R2');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, compartida, origen, recordado)
  select pg_temp.u('d' || n), p.servicio_id, p.unidad_id, 'personal', p.id, true, false, 'pin', true
    from unnest(array['4', '5', '6', '8']) n join public.personal p on p.id = pg_temp.u('c' || n);
grant execute on all functions in schema pg_temp to public;
grant select, insert on k to authenticated;

set local role authenticated;
select pg_temp.como('d8');
select pg_temp.ingresar('vecino', '9000000094');
select app.fn_programar_directo(pg_temp.k('vecino'), pg_temp.u('99'));
select pg_temp.como('d6');
select pg_temp.ingresar(x.n, x.nss) from (values ('nuevo', '9000000011'), ('grave', '9000000029'), ('hb', '9000000037'), ('detenido', '9000000045'),
  ('listo', '9000000052')) x (n, nss);
select pg_temp.ingresar(x.n, x.nss, 'posquirurgico') from (values ('operado', '9000000060'), ('suspendido', '9000000078'), ('otro', '9000000086'),
  ('segunda', '9000000102'), ('completo', '9000000110'), ('riesgo', '9000000144')) x (n, nss);

-- ── 1. Quién puede ─────────────────────────────────────────────────────────────
do $$
begin
  assert not (app.programar_directo_ver(pg_temp.k('nuevo')) ->> 'puede')::boolean;
  assert pg_temp.falla($q$ select app.fn_programar_directo(pg_temp.k('nuevo')) $q$) = '42501:solo_jefe_o_base';
  perform pg_temp.como('d4');
  assert (app.programar_directo_ver(pg_temp.k('nuevo')) ->> 'puede')::boolean;
  perform pg_temp.como('f1');
  assert (app.programar_directo_ver(pg_temp.k('nuevo')) ->> 'puede')::boolean;
end $$;

-- ── 2. En protocolo: dice lo que falta, guarda quién, cuándo y qué, y no cambia nada más ───────
do $$
declare
  antes jsonb := pg_temp.foto('nuevo');
  v jsonb;
  r jsonb;
begin
  perform pg_temp.como('d4');
  v := app.programar_directo_ver(pg_temp.k('nuevo'));
  assert jsonb_array_length(v -> 'faltan') > 0 and v -> 'impide' = 'null' and v -> 'vigente' = 'null', v::text;
  assert antes -> 'estancia' ->> 'estado' = 'recien_ingresado';
  r := app.fn_programar_directo(pg_temp.k('nuevo'), pg_temp.u('91'));
  assert not (r ->> 'repetido')::boolean and r ->> 'estado' = 'recien_ingresado', r::text;
  assert pg_temp.foto('nuevo') = antes, 'la estancia, sus pendientes y su protocolo quedan igual';
  -- La misma clave, otra clave y otra persona: sigue siendo una, la primera.
  assert (app.fn_programar_directo(pg_temp.k('nuevo'), pg_temp.u('91')) ->> 'repetido')::boolean;
  perform pg_temp.como('d5');
  assert app.fn_programar_directo(pg_temp.k('nuevo'), pg_temp.u('92')) ->> 'id' = r ->> 'id';
  v := pg_temp.vigente('nuevo');
  assert v ->> 'quien' = 'Base Cuatro' and (v ->> 'cuando')::timestamptz = now() and jsonb_typeof(v -> 'falta' -> 0) = 'string'
         and not (v ->> 'puede_deshacer')::boolean, v::text;
  assert pg_temp.falla($q$ select app.fn_programar_directo(pg_temp.k('operado'), pg_temp.u('91')) $q$) = '22023:clave_usada';
  -- El censo la dice.
  assert (select x -> 'programar_directo' ->> 'id' from jsonb_array_elements(app.censo_del_dia() -> 'pacientes') x
           where x ->> 'estancia_id' = pg_temp.k('nuevo')::text) = r ->> 'id', 'en el censo';
  -- Deshacer: quien la puso o el jefe.
  assert pg_temp.falla(format('select app.fn_deshacer_programar_directo(%L)', r ->> 'id')) = '42501:';
  perform pg_temp.como('d4');
  assert not (app.fn_deshacer_programar_directo((r ->> 'id')::uuid) ->> 'repetido')::boolean;
  assert (app.fn_deshacer_programar_directo((r ->> 'id')::uuid) ->> 'repetido')::boolean;
  assert pg_temp.vigente('nuevo') = 'null' and pg_temp.foto('nuevo') = antes;
  -- Se puede volver a poner, y el jefe deshace la de otro.
  r := app.fn_programar_directo(pg_temp.k('nuevo'), pg_temp.u('93'));
  perform pg_temp.como('f1');
  perform app.fn_deshacer_programar_directo((r ->> 'id')::uuid);
  assert pg_temp.vigente('nuevo') = 'null';
end $$;

-- ── 3. El operado, en evolución: igual, sin iniciar otra vez el protocolo ──────────────────────
do $$
declare
  antes jsonb;
  r jsonb;
begin
  perform pg_temp.cirugia('operado', 'cx_primera', 'realizada');
  antes := pg_temp.foto('operado');
  perform pg_temp.como('d4');
  assert app.programar_directo_ver(pg_temp.k('operado')) -> 'impide' = 'null', antes::text;
  r := app.fn_programar_directo(pg_temp.k('operado'));
  assert pg_temp.foto('operado') = antes, 'la primera cirugía y sus pendientes, intactos';
  -- Programado sigue vigente, sin deshacerse; de vuelta en la cola o suspendido, igual que antes.
  perform pg_temp.cirugia('operado', 'cx_segunda', 'en_cola');
  assert pg_temp.vigente('operado') ->> 'id' = r ->> 'id';
  perform pg_temp.pasa_a('cx_segunda', 'programada');
  assert pg_temp.vigente('operado') @> '{"programada": true, "puede_deshacer": false}';
  assert pg_temp.falla($q$ select app.fn_programar_directo(pg_temp.k('operado')) $q$) = 'P0001:programado';
  assert pg_temp.falla(format('select app.fn_deshacer_programar_directo(%L)', r ->> 'id')) = 'P0001:programado';
  perform pg_temp.pasa_a('cx_segunda', 'suspendida');
  assert pg_temp.vigente('operado') @> '{"programada": false, "puede_deshacer": true}';
  perform pg_temp.pasa_a('cx_segunda', 'en_cola');
  assert pg_temp.vigente('operado') ->> 'id' = r ->> 'id';
  -- Una urgencia sin cerrar cuenta como programada, y no termina la que se pidió aparte.
  perform pg_temp.cirugia('operado', 'cx_urgencia', 'programada', 'urgencia');
  assert (pg_temp.estancia('operado')).estado = 'en_evolucion', 'programado, sigue en evolución';
  assert app.programar_directo_ver(pg_temp.k('operado')) -> 'impide' ->> 'texto' like '%urgencia sin cerrar%';
  perform pg_temp.pasa_a('cx_urgencia', 'cancelada');
  assert pg_temp.vigente('operado') ->> 'id' = r ->> 'id';
  -- Termina con su cirugía.
  perform pg_temp.pasa_a('cx_segunda', 'cancelada');
  assert pg_temp.vigente('operado') = 'null';
  assert (select cirugia_id = pg_temp.k('cx_segunda') from public.programaciones_directas where id = (r ->> 'id')::uuid);
  assert pg_temp.falla(format('select app.fn_deshacer_programar_directo(%L)', r ->> 'id')) = 'P0001:programado';
  -- Y se puede pedir otra.
  assert not (app.fn_programar_directo(pg_temp.k('operado')) ->> 'repetido')::boolean;
end $$;

-- ── 3 bis. El material de la segunda cirugía: lo contestado para la primera no cuenta ───────────
reset role;
create function pg_temp.materiales(n text) returns text language sql as $$
  select coalesce(string_agg(f ->> 'texto', ' / '), '') from jsonb_array_elements(app.programar_directo_ver(pg_temp.k(n)) -> 'faltan') f
   where f ->> 'clave' like 'material%' $$;
-- Dijo que sí hace dos días y se operó ayer.
select pg_temp.cirugia('segunda', 'cx_ayer', 'realizada');
set local session_replication_role = replica;
update public.cirugias set creado_en = now() - interval '1 day' where id = pg_temp.k('cx_ayer');
update public.estancias set requiere_material = true, requiere_material_en = now() - interval '2 days' where id = pg_temp.k('segunda');
set local session_replication_role = origin;
grant execute on all functions in schema pg_temp to public;
set local role authenticated;
do $$
begin
  -- El vecino contesta lo suyo; en A sigue sin contestarse.
  perform pg_temp.como('d8');
  assert pg_temp.materiales('vecino') = 'Falta decir si lleva material', pg_temp.materiales('vecino');
  perform app.fn_contestar_material(pg_temp.k('vecino'), false);
  assert pg_temp.materiales('vecino') = '', pg_temp.materiales('vecino');
  assert pg_temp.falla($q$ select app.programar_directo_ver(pg_temp.k('segunda')) $q$) like 'P0002:%';
  perform pg_temp.como('d4');
  assert pg_temp.materiales('segunda') = 'Falta decir si lleva material', pg_temp.materiales('segunda');
  perform app.fn_programar_directo(pg_temp.k('segunda'));
  assert pg_temp.vigente('segunda') -> 'falta' ? 'Falta decir si lleva material', pg_temp.vigente('segunda')::text;
  -- Contestado para esta: «Sí» pide elegirlo; «No», nada.
  perform app.fn_contestar_material(pg_temp.k('segunda'), true);
  assert pg_temp.materiales('segunda') = 'Falta elegir el material', pg_temp.materiales('segunda');
  perform app.fn_requiere_material(pg_temp.k('segunda'), false, '{"material": true}', gen_random_uuid());
  assert pg_temp.materiales('segunda') = '', pg_temp.materiales('segunda');
end $$;

-- ── 3 ter. Lo de la cirugía anterior no cuenta para esta, y la lista nunca sale vacía ──────────
reset role;
create function pg_temp.textos(n text) returns text language sql as $$
  select string_agg(f ->> 'texto', ' / ') from jsonb_array_elements(app.programar_directo_ver(pg_temp.k(n)) -> 'faltan') f $$;
create function pg_temp.opera_ayer(n text, cx text) returns void language plpgsql security definer as $$
begin
  perform pg_temp.cirugia(n, cx, 'realizada');
  perform set_config('session_replication_role', 'replica', true);
  update public.cirugias set creado_en = now() - interval '1 day' where id = pg_temp.k(cx);
  update public.estancias set estado = 'en_evolucion', estado_manual = true, estado_motivo = 'Vigilancia' where id = pg_temp.k(n);
  perform set_config('session_replication_role', 'origin', true);
end $$;
-- Una valoración apta y laboratorios normales, de hace esos días.
create function pg_temp.valora(n text, dias integer) returns void language sql security definer as $$
  insert into public.valoraciones (unidad_id, servicio_id, estancia_id, tipo, resultado, fecha, creado_en)
    select unidad_id, servicio_id, id, 'vpa', 'apto', app.hoy_del_servicio(servicio_id) - dias, now() - make_interval(days => dias)
      from public.estancias where id = pg_temp.k(n);
  insert into public.laboratorios (unidad_id, servicio_id, estancia_id, tomado_en, contexto, hb, tp_seg, plaquetas)
    select unidad_id, servicio_id, id, now() - make_interval(days => dias, mins => 1), 'prequirurgico', 13, 12, 250000
      from public.estancias where id = pg_temp.k(n);
$$;
create function pg_temp.acepta_riesgo(n text, dias integer) returns void language plpgsql security definer as $$
begin
  perform set_config('session_replication_role', 'replica', true);
  insert into public.valoracion_decisiones (unidad_id, servicio_id, estancia_id, tipo, madre_id, sobre, vuelta_id, decision, nota, decidida_en, decidida_por)
    select unidad_id, servicio_id, id, 'vpa', gen_random_uuid(), 'no_candidato', gen_random_uuid(), 'se_opera_con_riesgo', 'Prueba',
           now() - make_interval(days => dias), pg_temp.u('e1') from public.estancias where id = pg_temp.k(n);
  perform set_config('session_replication_role', 'origin', true);
end $$;
grant execute on all functions in schema pg_temp to public;
set local role authenticated;
do $$
declare
  v_caso text;
  v_quien text;
  v_servicio text;
begin
  for v_caso, v_quien, v_servicio in select * from (values ('ya_a', 'd4', 'b1'), ('ya_b', 'd8', 'b2')) x (a, b, c) loop
    perform pg_temp.como(v_quien);
    perform pg_temp.ingresar(v_caso, case v_quien when 'd4' then '9000000128' else '9000000136' end);
    perform app.fn_contestar_material(pg_temp.k(v_caso), false);
    perform pg_temp.valora(v_caso, 2);
    -- Se opera: su VPA pendiente se cierra sola.
    perform pg_temp.opera_ayer(v_caso, 'cx_' || v_caso);
    assert not exists (select from public.pendientes where estancia_id = pg_temp.k(v_caso) and tipo in ('vpo', 'vpa') and estado = 'abierto');
    assert pg_temp.textos(v_caso) like '%No hay valoración para esta cirugía%', pg_temp.textos(v_caso);
    assert pg_temp.textos(v_caso) not like '%(VPA)%', pg_temp.textos(v_caso);
  end loop;
  -- Con lo de esta cirugía capturado en B, solo B deja de decirlo.
  perform pg_temp.valora('ya_b', 0);
  assert pg_temp.textos('ya_b') not like '%valoración%', pg_temp.textos('ya_b');
  assert pg_temp.falla($q$ select app.programar_directo_ver(pg_temp.k('ya_a')) $q$) like 'P0002:%';
  perform pg_temp.como('d4');
  perform app.fn_programar_directo(pg_temp.k('ya_a'));
  assert pg_temp.vigente('ya_a') -> 'falta' ? 'No hay valoración para esta cirugía', pg_temp.vigente('ya_a')::text;
  -- Posquirúrgico: laboratorios de antes de su última cirugía; después, con todo, queda el paso.
  assert pg_temp.textos('completo') like '%Falta hemoglobina%No hay valoración para esta cirugía%Falta decir si lleva material%', pg_temp.textos('completo');
  perform pg_temp.valora('completo', 2);
  perform pg_temp.opera_ayer('completo', 'cx_completo');
  assert pg_temp.textos('completo') = 'No hay valoración para esta cirugía / Laboratorios de antes de la última cirugía: Hb, TP, plaquetas / Falta decir si lleva material',
         pg_temp.textos('completo');
  perform pg_temp.valora('completo', 0);
  perform app.fn_contestar_material(pg_temp.k('completo'), false);
  assert pg_temp.textos('completo') = 'No está «Listo para programar» en Piso', pg_temp.textos('completo');
  perform app.fn_programar_directo(pg_temp.k('completo'));
end $$;
-- «Se opera aceptando el riesgo» de la cirugía anterior no calla lo que falta para esta; el de ahora, sí.
do $$
begin
  perform pg_temp.opera_ayer('riesgo', 'cx_riesgo');
  perform pg_temp.acepta_riesgo('riesgo', 2);
  assert pg_temp.textos('riesgo') like '%Falta hemoglobina%', pg_temp.textos('riesgo');
  perform pg_temp.acepta_riesgo('riesgo', 0);
  assert pg_temp.textos('riesgo') = 'No hay valoración para esta cirugía / Falta decir si lleva material', pg_temp.textos('riesgo');
end $$;

-- ── 3 quáter. Se pone grave con el permiso puesto: solo su urgencia; al dejar de estarlo, vuelve ─
do $$
declare
  v_id text;
begin
  perform pg_temp.como('d8');
  perform app.fn_programar_directo(pg_temp.k('ya_b'));
  perform pg_temp.como('d4');
  v_id := pg_temp.vigente('ya_a') ->> 'id';
  perform app.fn_marcar_grave(pg_temp.k('ya_a'), true, 'Choque');
  assert app.programar_directo_ver(pg_temp.k('ya_a')) -> 'impide' ->> 'clave' = 'grave' and pg_temp.vigente('ya_a') ->> 'id' = v_id;
  perform pg_temp.como('d8');
  assert app.programar_directo_ver(pg_temp.k('ya_b')) -> 'impide' = 'null', 'el grave de A no toca a B';
  perform pg_temp.como('d4');
  perform app.fn_marcar_grave(pg_temp.k('ya_a'), false);
  assert app.programar_directo_ver(pg_temp.k('ya_a')) -> 'impide' = 'null' and pg_temp.vigente('ya_a') ->> 'id' = v_id;
end $$;

-- ── 4. Lo que lo impide, y lo que solo se dice ─────────────────────────────────
do $$
declare
  v_caso text;
  v_estado text;
begin
  perform pg_temp.como('d4');
  -- Grave: se pide como urgencia; no se guarda nada.
  perform app.fn_marcar_grave(pg_temp.k('grave'), true, 'Choque');
  assert pg_temp.falla($q$ select app.fn_programar_directo(pg_temp.k('grave')) $q$) = 'P0001:grave';
  -- Hemoglobina para transfundir, en protocolo: conserva «Programar de todos modos», con su motivo.
  perform app.fn_capturar_laboratorios(pg_temp.k('hb'), 6, 12, 250000, 100, null, now() - interval '1 hour', 'prequirurgico', null, gen_random_uuid());
  assert pg_temp.falla($q$ select app.fn_programar_directo(pg_temp.k('hb')) $q$) = 'P0001:labs_alterados';
  assert app.programar_directo_ver(pg_temp.k('hb')) -> 'faltan' -> 0 ->> 'texto' like '%6%', app.programar_directo_ver(pg_temp.k('hb'))::text;
  -- El mismo valor en un operado se dice y no detiene.
  perform app.fn_capturar_laboratorios(pg_temp.k('otro'), 6, 12, 250000, 100, null, now() - interval '1 hour', 'posquirurgico', null, gen_random_uuid());
  assert app.programar_directo_ver(pg_temp.k('otro')) -> 'impide' = 'null';
  -- Material que falta elegir: se dice, no detiene.
  perform app.fn_contestar_material(pg_temp.k('nuevo'), true);
  assert app.programar_directo_ver(pg_temp.k('nuevo')) -> 'faltan' @> '[{"clave": "material", "texto": "Falta elegir el material"}]';
  assert app.programar_directo_ver(pg_temp.k('nuevo')) -> 'impide' = 'null';
  -- La valoración de otra especialidad (1507) se dice una sola vez, en protocolo y en el ya operado; contestada o cancelada, ya no.
  for v_caso, v_estado in select * from (values ('nuevo', 'recien_ingresado'), ('otro', 'en_evolucion')) x (caso, estado) loop
    assert (pg_temp.estancia(v_caso)).estado::text = v_estado, v_caso;
    perform app.fn_crear_pendiente(pg_temp.k(v_caso), 'interconsulta', 'Cardiología', '{"servicio": "Cardiología", "ambito": "dentro"}', gen_random_uuid());
    assert (select count(*) from jsonb_array_elements(app.programar_directo_ver(pg_temp.k(v_caso)) -> 'faltan') f
             where f ->> 'texto' = 'Falta valoración de Cardiología') = 1, app.programar_directo_ver(pg_temp.k(v_caso))::text;
    assert app.programar_directo_ver(pg_temp.k(v_caso)) -> 'impide' = 'null', 'se dice, no detiene';
    perform app.fn_cancelar_pendiente((select p.id from public.pendientes p where p.estancia_id = pg_temp.k(v_caso)
                                        and p.tipo = 'interconsulta' and p.estado = 'abierto'), 'Ya no hace falta');
    assert app.programar_directo_ver(pg_temp.k(v_caso))::text not like '%valoración de Cardiología%';
  end loop;
  -- Con su cirugía suspendida también se puede.
  perform pg_temp.cirugia('suspendido', 'cx_susp', 'suspendida');
  assert not (app.fn_programar_directo(pg_temp.k('suspendido')) ->> 'repetido')::boolean;
end $$;
reset role;
-- «Listo» y detenido por una infección: como los deja Piso.
update public.estancias set estado = 'listo_para_programar' where id = pg_temp.k('listo');
insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, descripcion)
  select unidad_id, servicio_id, id, 'programar_cirugia', 'manual', 'Programar cirugía' from public.estancias
   where id = pg_temp.k('detenido') and not exists (select from public.pendientes p where p.estancia_id = pg_temp.k('detenido')
                                                       and p.tipo = 'programar_cirugia' and p.estado = 'abierto');
set local role authenticated;
do $$
begin
  perform pg_temp.como('d4');
  assert pg_temp.falla($q$ select app.fn_programar_directo(pg_temp.k('listo')) $q$) = 'P0001:listo';
  -- Lo detienen después de ponerla: sigue puesta y lo dice.
  perform app.fn_programar_directo(pg_temp.k('detenido'));
  assert pg_temp.vigente('detenido') -> 'detenido' = 'null';
  perform app.fn_detener_programar((select id from public.pendientes where estancia_id = pg_temp.k('detenido') and tipo = 'programar_cirugia' and estado = 'abierto'),
                                   'piel_infeccion', 'Curación diaria', gen_random_uuid());
  assert pg_temp.falla($q$ select app.fn_programar_directo(pg_temp.k('detenido')) $q$) = 'P0001:detenido';
  assert app.programar_directo_ver(pg_temp.k('detenido')) -> 'impide' ->> 'texto' like '%Piel o infección%';
  assert pg_temp.vigente('detenido') ->> 'detenido' like 'Piel o infección%';
  assert not exists (select from public.programaciones_directas
                      where estancia_id in (pg_temp.k('grave'), pg_temp.k('hb'), pg_temp.k('listo')));
  perform app.fn_programar_directo(pg_temp.k('otro'));
end $$;
-- Al egresar deja de valer.
do $$
declare
  e public.estancias := pg_temp.estancia('otro');
begin
  assert app.programar_directo_vigente(e) is not null;
  e.egreso_en := now();
  assert app.programar_directo_vigente(e) is null, 'al egresar';
end $$;

-- ── 5. La vecina no ve ni toca nada, y nadie escribe por fuera ─────────────────
do $$
declare
  de_a uuid;
  e public.estancias := pg_temp.estancia('operado');
begin
  select id into de_a from public.programaciones_directas where estancia_id = pg_temp.k('operado') and terminada_en is null;
  assert de_a is not null and not exists (select from public.programaciones_directas where estancia_id = pg_temp.k('vecino'));
  -- La misma clave en otro hospital guarda lo suyo.
  assert not (app.fn_programar_directo(pg_temp.k('nuevo'), pg_temp.u('99')) ->> 'repetido')::boolean;
  assert pg_temp.falla('insert into public.programaciones_directas default values') like '42501:%';
  assert pg_temp.falla('update public.programaciones_directas set deshecha_en = now()') like '42501:%';
  assert pg_temp.falla('delete from public.programaciones_directas') like '42501:%';
  perform pg_temp.como('f2');
  assert (select count(*) from public.programaciones_directas) = 2, 'solo las suyas';
  assert app.programar_directo_vigente(e) is null, 'ni con el renglón del otro hospital en la mano';
  assert pg_temp.falla($q$ select app.programar_directo_ver(pg_temp.k('operado')) $q$) like 'P0002:%';
  assert pg_temp.falla($q$ select app.fn_programar_directo(pg_temp.k('operado')) $q$) like 'P0002:%';
  assert pg_temp.falla(format('select app.fn_deshacer_programar_directo(%L)', de_a)) like 'P0002:%';
  perform pg_temp.como('d4');
  assert (select deshecha_en is null from public.programaciones_directas where id = de_a);
end $$;
reset role;
-- Ni la base la edita una vez puesta.
do $$
begin
  assert pg_temp.falla($q$ update public.programaciones_directas set faltaba = '[]', puesta_en = now() - interval '1 day' $q$) = 'P0001:';
end $$;
rollback;
