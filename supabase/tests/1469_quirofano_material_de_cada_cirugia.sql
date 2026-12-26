-- Pruebas de 1469 (el material se decide por el pedido de cada cirugía). Dos unidades: A (a1/b1), con jefa f1 y
-- residente d6; B (a2/b2), la vecina, con jefe f2 y residente d8. Todo inventado.
-- 1. Programada con su pedido y otro material agregado para la siguiente: no dice que falta.
-- 2. Ya operada, con el paciente camino a otra: tampoco; la siguiente sí pide el suyo.
-- 3. Si de verdad falta, lo sigue diciendo: la programada sin pedido, la suspendida sin el suyo aunque otra lo tenga,
--    y el paciente en la cola.
-- 4. El texto no repite «Falta» y lo que no es un faltante va aparte.
-- 5. La vecina no ve nada ni cambia.
-- Todo corre en una transacción (now() no avanza): pg_temp.pasa_una_hora() atrasa lo ya guardado.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001469' || n)::uuid $$;
create or replace function pg_temp.como(n text) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.u(n)::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true)
$$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.ingresar(n text, nss text) returns uuid
language sql as $$
  insert into k values (n, (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Paciente ' || n, p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR',
    p_diagnostico_texto => 'Fractura de prueba', p_ingreso_en => now() - interval '3 days', p_comorbilidades => '{}',
    p_sin_alergias_conocidas => true, p_anticoagulante => false, p_requiere_protocolo => true) ->> 'estancia_id')::uuid)
  returning id
$$;
create or replace function pg_temp.pedir(n text, clave text default '060.725.1642') returns uuid
language sql as $$
  select (app.fn_pedir_material(null, pg_temp.k(n),
            jsonb_build_array(jsonb_build_object('renglones', jsonb_build_array(jsonb_build_object('tipo', 'pieza', 'clave', clave)))))
          ->> 'solicitud_id')::uuid
$$;
-- La cirugía de un paciente, como queda al programarla (con el material que esperaba en Piso).
create or replace function pg_temp.programar(n text, cx text, p_origen text default 'piso') returns void
language plpgsql security definer as $$
declare
  c public.cirugias;
begin
  insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado, diagnostico_texto,
                               procedimiento_planeado_texto, requiere_material, cirujano_id)
  select e.unidad_id, e.servicio_id, e.paciente_id, e.id, p_origen::public.origen_cirugia, 'programada', 'Fractura', 'Osteosíntesis',
         p_origen = 'piso' and (app.material_de_estancia(e) ->> 'requiere')::boolean,
         (select x.id from public.personal x where x.servicio_id = e.servicio_id and x.tipo = 'jefe')
    from public.estancias e where e.id = pg_temp.k(n)
  returning * into c;
  if p_origen = 'piso' then
    perform app.quirofano_material_de_cirugia(c, true);
  end if;
  insert into k values (cx, c.id);
end $$;
-- p_salio: hace cuánto salió de quirófano.
create or replace function pg_temp.cerrar(cx text, p_salio interval default '1 hour') returns void
language sql as $$
  select app.fn_cerrar_cirugia(pg_temp.k(cx), jsonb_build_object(
    'fue_la_planeada', true, 'complicaciones', false, 'sangrado_ml', 50, 'entrada', now() - p_salio - interval '1 hour',
    'salida', now() - p_salio, 'mayor', true, 'herida', 'limpia', 'sale', 'en_evolucion', 'razon', 'se_agravo'),
    'mano', gen_random_uuid())
$$;
-- Lo guardado hasta aquí pasó hace una hora más.
create or replace function pg_temp.pasa_una_hora() returns void
language plpgsql security definer as $$
declare
  h constant interval := interval '1 hour';
begin
  set local session_replication_role = replica;
  update public.cirugias set creado_en = creado_en - h, solicitada_en = solicitada_en - h, cerrada_en = cerrada_en - h, entrada_quirofano = entrada_quirofano - h, salida_quirofano = salida_quirofano - h where unidad_id in (pg_temp.u('a1'), pg_temp.u('a2'));
  update public.cirugia_cierres_anulados set cierre = cierre || jsonb_build_object('cerrada_en', (cierre ->> 'cerrada_en')::timestamptz - h);
  update public.pendientes set creado_en = creado_en - h, nacio_en = nacio_en - h, proceso_desde = proceso_desde - h where unidad_id in (pg_temp.u('a1'), pg_temp.u('a2'));
  update public.pendiente_solicitudes set creado_en = creado_en - h, desde = desde - h where unidad_id in (pg_temp.u('a1'), pg_temp.u('a2'));
  update public.solicitudes_material set creado_en = creado_en - h where unidad_id in (pg_temp.u('a1'), pg_temp.u('a2'));
  update public.protocolo_inicios set iniciado_en = iniciado_en - h where unidad_id in (pg_temp.u('a1'), pg_temp.u('a2'));
  update public.estancias set requiere_material_en = requiere_material_en - h where unidad_id in (pg_temp.u('a1'), pg_temp.u('a2'));
  set local session_replication_role = origin;
end $$;
-- Programada en su sala. p_en: a qué hora le toca, contada desde ahora.
create or replace function pg_temp.en_sala(n text, cx text, p_en interval) returns void
language plpgsql security definer as $$
declare
  p uuid;
begin
  perform pg_temp.programar(n, cx);
  insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno,
                                               inicio, fin, cirugia_id, estado, espacio, origen)
  select c.unidad_id, c.servicio_id, (select h.id from public.servicios_hospital h where h.servicio_argus_id = c.servicio_id and h.quitado_en is null),
         pg_temp.k('sala_' || cx), app.fecha_local(now() + p_en, app.zona_horaria_unidad(c.unidad_id)), 'matutino', now() + p_en, now() + p_en + interval '2 hours',
         c.id, 'propuesta', 1, 'apartado'
    from public.cirugias c where c.id = pg_temp.k(cx)
  returning id into p;
  update public.cirugias set programacion_actual_id = p where id = pg_temp.k(cx);
end $$;
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 40, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous) select pg_temp.u(x), x like 'd%' from unnest(array['f1', 'f2', 'd6', 'd8']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefa A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe B', pg_temp.u('f2')),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Seis', null),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Residente Ocho', null);
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'R2'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'R2');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado)
  select pg_temp.u('d' || n), p.servicio_id, p.unidad_id, 'personal', p.id, true, false, 'pin', true
    from unnest(array['6', '8']) n join public.personal p on p.id = pg_temp.u('c' || n);
-- Lo que se juzga de una cirugía y lo que pinta su espacio («Mi servicio» y la mesa), sin RLS.
create or replace function pg_temp.juicio(cx text) returns jsonb
language sql security definer as $$
  select app.mesa_protocolo(c.unidad_id, 'cirugia', c.id) from public.cirugias c where c.id = pg_temp.k(cx)
$$;
create or replace function pg_temp.del_paciente(n text) returns jsonb
language sql security definer as $$
  select app.mesa_protocolo(e.unidad_id, 'estancia', e.id) from public.estancias e where e.id = pg_temp.k(n)
$$;
create or replace function pg_temp.espacio(cx text) returns jsonb
language sql security definer as $$
  select app.mesa_cirugia_json(p, true) from public.programaciones_quirofano p where p.cirugia_id = pg_temp.k(cx)
$$;
create or replace function pg_temp.material(j jsonb) returns text
language sql immutable as $$
  select case when j -> 'falta' ? 'Falta elegir el material' then 'falta' else j ->> 'material' end
$$;
create or replace function pg_temp.otro_material(n text) returns void
language sql as $$
  select app.fn_crear_pendiente(pg_temp.k(n), 'material_osteosintesis', 'Placa para la siguiente', '{"escrito": true}', gen_random_uuid())
$$;
create or replace function pg_temp.sol(cx text) returns uuid
language sql security definer as $$
  select id from public.solicitudes_material where cirugia_id = pg_temp.k(cx) and anulada_en is null
$$;
grant execute on all functions in schema pg_temp to public;
grant select, insert on k to authenticated;

set local role authenticated;
do $$
begin
  perform pg_temp.como('f1');
  perform app.fn_estrenar_quirofano();
  insert into k select 'sala_' || x, app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala ' || x,
      'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'), 'opera_fin_de_semana', true), null)
    from unnest(array['cx_otro', 'cx_oper', 'cx_sig', 'cx_sin', 'cx_susp', 'cx_viva', 'cx_no']) x;
  perform pg_temp.como('f2');
  perform app.fn_estrenar_quirofano();
  insert into k select 'sala_' || x, app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala ' || x,
      'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'), 'opera_fin_de_semana', true), null)
    from unnest(array['cx_vecina', 'cx_vecina_sin']) x;
  -- La vecina: una con su pedido y otra a la que le falta.
  perform pg_temp.como('d8');
  perform pg_temp.ingresar('vecino', '9000000094');
  perform pg_temp.pedir('vecino');
  perform pg_temp.ingresar('vecino_sin', '9000000144');
  perform app.fn_contestar_material(pg_temp.k('vecino_sin'), true);
  perform pg_temp.como('d6');
  perform pg_temp.ingresar(x.n, x.nss) from (values ('otro', '9000000011'), ('oper', '9000000029'), ('sin', '9000000037'),
    ('susp', '9000000045'), ('no', '9000000052'), ('cola', '9000000060')) x (n, nss);
  perform pg_temp.pedir('otro');
  perform pg_temp.pedir('oper');
end $$;
reset role;
-- Salas propias de cada servicio: se ven en su «Mi servicio».
update public.salas set admite = 'lista' where unidad_id in (pg_temp.u('a1'), pg_temp.u('a2'));
insert into public.sala_servicios_permitidos (unidad_id, servicio_id, sala_id, servicio_hospital_id)
select s.unidad_id, s.servicio_id, s.id, h.id
  from public.salas s join public.servicios_hospital h on h.servicio_argus_id = s.servicio_id and h.quitado_en is null
 where s.unidad_id in (pg_temp.u('a1'), pg_temp.u('a2'));
select pg_temp.en_sala('vecino', 'cx_vecina', '1 day'), pg_temp.en_sala('vecino_sin', 'cx_vecina_sin', '1 day');
create temp table antes as
  select x as cx, pg_temp.juicio(x) as juicio, pg_temp.espacio(x) as espacio from unnest(array['cx_vecina', 'cx_vecina_sin']) x;

-- ── 1. Programada, con su pedido, y se agrega material para otra ────────────────────────────────
select pg_temp.en_sala('otro', 'cx_otro', '-1 hour');
set local role authenticated;
select pg_temp.como('d6');
do $$
declare
  s uuid := pg_temp.sol('cx_otro');
begin
  assert s is not null and pg_temp.material(pg_temp.juicio('cx_otro')) = 'sin_confirmar';
  perform pg_temp.pasa_una_hora();
  perform pg_temp.otro_material('otro');
  assert app.pedido_material(null, pg_temp.k('otro')) ->> 'estado' = 'falta_pedir', 'en Piso sí falta: el de la siguiente';
  assert pg_temp.sol('cx_otro') = s, 'y la programada tiene el suyo';
  assert (pg_temp.juicio('cx_otro') ->> 'completo')::boolean and pg_temp.juicio('cx_otro') -> 'falta' = '[]', pg_temp.juicio('cx_otro')::text;
  assert (pg_temp.espacio('cx_otro') -> 'protocolo' ->> 'completo')::boolean
         and pg_temp.espacio('cx_otro') -> 'avisos' = '["Material sin confirmar"]', pg_temp.espacio('cx_otro')::text;
  assert pg_temp.espacio('cx_otro') -> 'ref' = jsonb_build_object('tipo', 'estancia', 'id', pg_temp.k('otro')), 'se identifica igual que antes';
  -- Lo que contesta la mesa al palomear donadores llega con el paciente: dice lo mismo.
  assert pg_temp.material(pg_temp.del_paciente('otro')) = 'sin_confirmar', pg_temp.del_paciente('otro')::text;
end $$;
reset role;
update public.solicitudes_material set estado = 'confirmado', confirmada_en = now(), confirmada_por = pg_temp.u('e1'), confirmada_via = 'jefe' where id = pg_temp.sol('cx_otro');
do $$
begin
  assert pg_temp.material(pg_temp.juicio('cx_otro')) = 'confirmado' and pg_temp.espacio('cx_otro') -> 'avisos' = '[]', pg_temp.espacio('cx_otro')::text;
end $$;

-- ── 2. Ya operada, y el paciente va a otra ──────────────────────────────────────────────────────
select pg_temp.en_sala('oper', 'cx_oper', '-1 hour');
set local role authenticated;
do $$
begin
  perform pg_temp.pasa_una_hora();
  perform pg_temp.cerrar('cx_oper');
  perform pg_temp.pasa_una_hora();
  assert pg_temp.material(pg_temp.juicio('cx_oper')) = 'no_requiere', pg_temp.juicio('cx_oper')::text;
  perform app.fn_iniciar_protocolo(pg_temp.k('oper'), '{ecg,material_osteosintesis}');
  assert app.pedido_material(null, pg_temp.k('oper')) ->> 'estado' = 'falta_pedir';
  assert pg_temp.material(pg_temp.juicio('cx_oper')) = 'no_requiere', 'a la operada no se le pide: ' || pg_temp.juicio('cx_oper')::text;
  assert pg_temp.material(pg_temp.espacio('cx_oper') -> 'protocolo') = 'no_requiere', pg_temp.espacio('cx_oper')::text;
  assert pg_temp.material(pg_temp.del_paciente('oper')) = 'falta', 'en la cola, a la siguiente sí';
end $$;
reset role;
select pg_temp.en_sala('oper', 'cx_sig', '1 day');
do $$
begin
  assert pg_temp.material(pg_temp.juicio('cx_sig')) = 'falta', 'la siguiente ya programada, también: ' || pg_temp.juicio('cx_sig')::text;
  assert pg_temp.material(pg_temp.juicio('cx_oper')) = 'no_requiere';
end $$;
set local role authenticated;
do $$
begin
  perform pg_temp.pedir('oper', '060.899.0305');
  assert pg_temp.material(pg_temp.juicio('cx_sig')) = 'sin_confirmar', pg_temp.juicio('cx_sig')::text;
end $$;

-- ── 3. Si de verdad falta, lo dice y detiene ────────────────────────────────────────────────────
do $$
begin
  perform app.fn_contestar_material(pg_temp.k(x), true) from unnest(array['sin', 'susp', 'cola']) x;
end $$;
reset role;
select pg_temp.en_sala('sin', 'cx_sin', '1 day'), pg_temp.en_sala('no', 'cx_no', '1 day'), pg_temp.en_sala('susp', 'cx_susp', '-1 hour');
do $$
declare
  j jsonb := pg_temp.espacio('cx_sin');
begin
  assert not (j -> 'protocolo' ->> 'completo')::boolean and j -> 'protocolo' -> 'falta' = '["Falta elegir el material"]'
         and j -> 'avisos' @> '["Ya no está lista: falta elegir el material", "Material sin confirmar"]', j::text;
  assert pg_temp.material(pg_temp.juicio('cx_no')) = 'no_requiere' and (pg_temp.juicio('cx_no') ->> 'completo')::boolean;
  assert pg_temp.material(pg_temp.del_paciente('cola')) = 'falta', 'en la cola, sin cirugía todavía';
  assert not (pg_temp.del_paciente('cola') ->> 'completo')::boolean;
end $$;
-- Se suspendió sin pedido; la otra del mismo paciente sí tiene el suyo.
update public.programaciones_quirofano set liberada_en = now(), liberada_motivo = 'suspendida' where cirugia_id = pg_temp.k('cx_susp');
update public.cirugias set estado = 'suspendida', programacion_actual_id = null where id = pg_temp.k('cx_susp');
select pg_temp.en_sala('susp', 'cx_viva', '1 day');
set local role authenticated;
do $$
begin
  perform pg_temp.pedir('susp');
  assert pg_temp.sol('cx_viva') is not null and pg_temp.sol('cx_susp') is null;
  assert pg_temp.material(pg_temp.juicio('cx_viva')) = 'sin_confirmar';
  assert pg_temp.material(pg_temp.juicio('cx_susp')) = 'falta', 'el pedido de la otra no es suyo: ' || pg_temp.juicio('cx_susp')::text;
end $$;
reset role;

-- ── 4. El texto ─────────────────────────────────────────────────────────────────────────────────
do $$
begin
  assert app.mesa_texto_falta('falta ', '["Falta elegir el material"]') = 'falta elegir el material';
  assert app.mesa_texto_falta('Falta: ', '["Valoración preoperatoria", "Falta VPA", "Faltan plaquetas"]')
         = 'Falta: Valoración preoperatoria, VPA, plaquetas';
  assert app.mesa_texto_falta('falta ', '["Laboratorios alterados en Piso", "Falta TSH", "Marcado «Sin protocolo completo» en Piso"]')
         = 'falta TSH. Laboratorios alterados en Piso. Marcado «Sin protocolo completo» en Piso';
  assert app.mesa_texto_falta('Falta: ', '["Laboratorios alterados en Piso"]') = 'Laboratorios alterados en Piso';
end $$;

-- ── 5. La vecina ────────────────────────────────────────────────────────────────────────────────
do $$
declare
  a record;
begin
  for a in select * from antes loop
    assert pg_temp.juicio(a.cx) = a.juicio and pg_temp.espacio(a.cx) = a.espacio, a.cx || ' cambió con lo de A';
  end loop;
  assert pg_temp.material(pg_temp.juicio('cx_vecina')) = 'sin_confirmar' and pg_temp.material(pg_temp.juicio('cx_vecina_sin')) = 'falta';
  -- Con la unidad de una no se juzga nada de la otra.
  assert app.mesa_protocolo(pg_temp.u('a1'), 'cirugia', pg_temp.k('cx_vecina')) = '{"existe": false}'
         and app.mesa_protocolo(pg_temp.u('a1'), 'estancia', pg_temp.k('vecino')) = '{"existe": false}'
         and app.mesa_protocolo(pg_temp.u('a2'), 'cirugia', pg_temp.k('cx_otro')) = '{"existe": false}'
         and app.mesa_protocolo(pg_temp.u('a2'), 'estancia', pg_temp.k('otro')) = '{"existe": false}';
end $$;
set local role authenticated;
do $$
declare
  f text;
begin
  -- «Mi servicio» de cada quien, de la semana pasada a la que sigue: lo suyo y nada de la otra.
  perform pg_temp.como('f1');
  f := (select string_agg(app.ms_semana(date_trunc('week', current_date)::date + 7 * n)::text, '') from generate_series(-1, 1) n);
  assert f like '%' || pg_temp.k('cx_otro') || '%' and f not like '%' || pg_temp.k('cx_vecina') || '%', 'A solo ve lo suyo';
  perform pg_temp.como('f2');
  f := (select string_agg(app.ms_semana(date_trunc('week', current_date)::date + 7 * n)::text, '') from generate_series(-1, 1) n);
  assert f like '%' || pg_temp.k('cx_vecina') || '%' and f not like '%' || pg_temp.k('cx_otro') || '%', 'B solo ve lo suyo';
end $$;
reset role;
rollback;
