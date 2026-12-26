-- Pruebas de 1318 (a un operado no se le pide elegir material). Dos unidades: A (a1/b1), con jefa f1 y
-- residente d6; B (a2/b2), la vecina, con jefe f2 y residente d8. Todo inventado.
-- Todo corre en una transacción (now() no avanza): pg_temp.pasa_una_hora() atrasa lo ya guardado.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.pista_de(consulta text) returns text
language plpgsql as $$
declare
  h text;
begin
  begin
    execute consulta;
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    return sqlstate || ':' || coalesce(h, '');
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001316' || n)::uuid $$;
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
create or replace function pg_temp.ligar(n text, cx text) returns void
language sql security definer as $$
  update public.solicitudes_material set cirugia_id = pg_temp.k(cx) where estancia_id = pg_temp.k(n) and cirugia_id is null
$$;
-- Programada en la sala para hoy, con su hora ya pasada.
create or replace function pg_temp.hoy_en_sala(n text, cx text) returns void
language plpgsql security definer as $$
declare
  p uuid;
begin
  perform pg_temp.programar(n, cx);
  insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno,
                                               inicio, fin, cirugia_id, estado, espacio, origen)
  select c.unidad_id, c.servicio_id, (select h.id from public.servicios_hospital h where h.unidad_id = c.unidad_id and h.quitado_en is null
                                       order by (h.abreviatura = 'ORT') desc limit 1),
         pg_temp.k('sala_' || n), app.hoy_del_servicio(c.servicio_id), 'matutino', now() - interval '1 hour', now() + interval '1 hour',
         c.id, 'propuesta', 1, 'apartado'
    from public.cirugias c where c.id = pg_temp.k(cx)
  returning id into p;
  update public.cirugias set programacion_actual_id = p where id = pg_temp.k(cx);
end $$;
create or replace function pg_temp.paciente_de(s uuid) returns text
language sql security definer as $$
  select pa.nombre_completo from public.solicitudes_material m
    join public.estancias e on e.id = m.estancia_id join public.pacientes pa on pa.id = e.paciente_id where m.id = s
$$;
-- «hoy», «por programar» o «no lo ve»: lo que enseña su página a la empresa que trae la clave.
create or replace function pg_temp.lo_ve_el_proveedor(s uuid) returns text
language plpgsql as $$
declare
  antes text := current_setting('request.jwt.claim.sub', true);
  v text;
begin
  perform pg_temp.como('da');
  v := case when exists (select from jsonb_array_elements(app.solicitudes_del_proveedor()) x where (x ->> 'solicitud_id')::uuid = s) then 'hoy'
            when app.proximos_por_programar()::text like '%' || pg_temp.paciente_de(s) || '%' then 'por programar'
            else 'no lo ve' end;
  perform set_config('request.jwt.claim.sub', antes, true);
  return v;
end $$;
-- Lo que deja app.fn_ligar_cirugia: la de consulta externa, en su internamiento.
create or replace function pg_temp.internar(n text, cx text) returns void
language sql security definer as $$ update public.cirugias set estancia_id = pg_temp.k(n) where id = pg_temp.k(cx) $$;
create or replace function pg_temp.ver(n text) returns jsonb
language sql as $$ select app.pedido_material(null, pg_temp.k(n)) $$;
create or replace function pg_temp.estado(n text) returns text
language sql as $$ select app.pedido_material(null, pg_temp.k(n)) ->> 'estado' $$;
-- Lo que lee la programación de Quirófano, sin RLS.
create or replace function pg_temp.para_programar(n text) returns jsonb
language sql security definer as $$ select app.material_de_estancia(e) from public.estancias e where e.id = pg_temp.k(n) $$;
-- «estado:nota» de sus pendientes de material, en orden, sin RLS.
create or replace function pg_temp.pendientes(n text) returns text[]
language sql security definer as $$
  select array_agg(p.estado || ':' || coalesce(p.cierre_nota, '') order by p.creado_en, p.id)
    from public.pendientes p where p.estancia_id = pg_temp.k(n) and p.tipo = 'material_osteosintesis'
$$;
create or replace function pg_temp.sol(cx text) returns uuid
language sql security definer as $$
  select id from public.solicitudes_material where cirugia_id = pg_temp.k(cx) and anulada_en is null
$$;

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
insert into auth.users (id, is_anonymous) values (pg_temp.u('da'), true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
  values (pg_temp.u('aa'), pg_temp.u('a1'), pg_temp.u('b1'), 'proveedor', 'Proveedor Ficticio');
insert into public.proveedores_miembros (personal_id, unidad_id, servicio_id, empresa_nombre)
  values (pg_temp.u('aa'), pg_temp.u('a1'), pg_temp.u('b1'), 'Ortomédica Ficticia');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado)
  values (pg_temp.u('da'), pg_temp.u('b1'), pg_temp.u('a1'), 'proveedor', pg_temp.u('aa'), true, false, 'pin', true);
grant execute on all functions in schema pg_temp to public;
grant select, insert on k to authenticated;

-- Quirófano y un contrato de A, con las dos claves que se piden aquí.
set local role authenticated;
do $$
declare
  h date := current_date;  -- solo para una vigencia amplia
begin
  perform pg_temp.como('f1');
  perform app.fn_estrenar_quirofano();
  insert into k select 'sala_' || x, app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala ' || x,
      'turnos', jsonb_build_array('matutino', 'vespertino', 'nocturno'), 'opera_fin_de_semana', true), null)
    from unnest(array['ret', 'ret_no', 'ret_dos']) x;
  perform app.fn_agregar_contrato_material(null, '{"nombre":"Ortomédica Ficticia"}',
    jsonb_build_object('numero', 'LP-PRUEBA-1318', 'anio', extract(year from h)::int, 'vigente_desde', h - 100, 'vigente_hasta', h + 100),
    '[{"nombre":"Grupo 3","claves":["060.725.1642","060.899.0305"]}]');
end $$;
reset role;
update public.proveedores_miembros set referencia_externa = (select id from public.empresas_proveedoras where nombre = 'Ortomédica Ficticia' and servicio_id = pg_temp.u('b1'))
 where personal_id = pg_temp.u('aa');
set local role authenticated;
select pg_temp.como('d8');
select pg_temp.ingresar('vecino', '9000000094');
select pg_temp.pedir('vecino');
select pg_temp.programar('vecino', 'cx_vecina');
select pg_temp.como('d6');
select pg_temp.ingresar(x.n, x.nss) from (values ('operado', '9000000011'), ('urgencia', '9000000029'), ('electiva', '9000000037'),
  ('sin_pedido', '9000000045'), ('externa', '9000000052'), ('cancelada', '9000000060'), ('suspendida', '9000000078'),
  ('anulado', '9000000086'), ('tarde', '9000000128'), ('tarde_sin', '9000000136'), ('nota_abierta', '9000000151'),
  ('nota_sin', '9000000169'), ('dentro_con', '9000000177'), ('dentro_sin', '9000000185'),
  ('urg_papel', '9000000201'), ('urg_tarde', '9000000219'), ('ret', '9000000227'), ('ret_no', '9000000235'),
  ('ret_dos', '9000000243')) x (n, nss);

-- ── 1. Se eligió, se operó: solo lectura, y nadie lo vuelve a pedir ─────────────────────────────
do $$
declare
  s uuid;
  j jsonb;
begin
  perform app.fn_contestar_material(pg_temp.k('operado'), true);
  assert pg_temp.estado('operado') = 'falta_pedir';
  s := pg_temp.pedir('operado');
  perform pg_temp.programar('operado', 'cx1');
  assert pg_temp.sol('cx1') = s and pg_temp.estado('operado') = 'solicitado';
  perform pg_temp.pasa_una_hora();
  perform pg_temp.cerrar('cx1');
  perform pg_temp.pasa_una_hora();
  j := pg_temp.ver('operado');
  assert j ->> 'estado' = 'solicitado' and (j ->> 'solicitud_id')::uuid = s and (j ->> 'cirugia_id')::uuid = pg_temp.k('cx1')
         and jsonb_array_length(j -> 'opciones') = 1, j::text;
  assert (j ->> 'operada')::boolean and not (j ->> 'abierto')::boolean and not (j ->> 'puede_cambiar')::boolean
         and j ->> 'motivo_no_cambia' = 'cerrado', j::text;
  assert (select x.estado from app.estados_material('{}', array[pg_temp.k('operado')]) x) = 'solicitado';
  assert app.vale_material(null, pg_temp.k('operado')) ->> 'folio' = j ->> 'folio', 'su vale se sigue pudiendo ver';
  assert pg_temp.pista_de($q$select pg_temp.pedir('operado')$q$) = 'P0001:estado';
  -- Para programar otra, lo de antes no cuenta ni como pedido ni como requisito.
  j := pg_temp.para_programar('operado');
  assert not (j ->> 'requiere')::boolean and not (j ->> 'solicitado')::boolean and j -> 'respuesta' = 'null', j::text;
end $$;

-- ── 2. Reintervención: esa sí pide el suyo, y no hereda el de la primera ────────────────────────
do $$
declare
  i uuid;
  s uuid;
  j jsonb;
begin
  -- De regreso al protocolo, sin decir todavía si lleva material: se pregunta.
  i := (app.fn_iniciar_protocolo(pg_temp.k('operado'), '{ecg}') ->> 'inicio_id')::uuid;
  j := pg_temp.ver('operado');
  assert j ->> 'estado' = 'sin_contestar' and (j ->> 'abierto')::boolean and (j ->> 'puede_cambiar')::boolean
         and not (j ->> 'operada')::boolean and j -> 'solicitud_id' = 'null', j::text;
  -- Se deshizo: vuelve a verse el de la cirugía hecha.
  perform app.fn_deshacer_inicio_protocolo(i);
  assert pg_temp.estado('operado') = 'solicitado' and (pg_temp.ver('operado') ->> 'operada')::boolean;
  -- Con su material marcado: falta elegirlo.
  perform app.fn_iniciar_protocolo(pg_temp.k('operado'), '{ecg,material_osteosintesis}');
  assert pg_temp.estado('operado') = 'falta_pedir', pg_temp.ver('operado')::text;
  j := pg_temp.para_programar('operado');
  assert (j ->> 'requiere')::boolean and not (j ->> 'solicitado')::boolean, j::text;
  s := pg_temp.pedir('operado', '060.899.0305');
  assert s <> pg_temp.sol('cx1');
  assert (pg_temp.ver('operado') ->> 'solicitud_id')::uuid = s and (pg_temp.ver('operado') ->> 'abierto')::boolean;
  assert (pg_temp.para_programar('operado') ->> 'solicitud_id')::uuid = s;
  perform pg_temp.pasa_una_hora();
  perform pg_temp.programar('operado', 'cx2');
  assert pg_temp.sol('cx2') = s, 'la segunda lleva el suyo';
  -- Cada cirugía dice lo suyo.
  assert (app.pedido_material(pg_temp.k('cx1'), null) ->> 'operada')::boolean
         and not (app.pedido_material(pg_temp.k('cx2'), null) ->> 'operada')::boolean;
  perform pg_temp.cerrar('cx2');
  perform pg_temp.pasa_una_hora();
  j := pg_temp.ver('operado');
  assert (j ->> 'solicitud_id')::uuid = s and (j ->> 'operada')::boolean, j::text;
  -- Un pendiente de material agregado a mano también es otra cirugía.
  perform app.fn_crear_pendiente(pg_temp.k('operado'), 'material_osteosintesis', 'Placa de prueba', '{"escrito": true}', gen_random_uuid());
  assert pg_temp.estado('operado') = 'falta_pedir', pg_temp.ver('operado')::text;
end $$;

-- ── 3. Urgencia: el material que esperaba en Piso era para ella ─────────────────────────────────
do $$
declare
  s uuid := pg_temp.pedir('urgencia');
  j jsonb;
begin
  perform pg_temp.programar('urgencia', 'cx_urg', 'urgencia');
  assert (pg_temp.ver('urgencia') ->> 'solicitud_id')::uuid = s, 'viva, ve el que esperaba';
  perform pg_temp.pasa_una_hora();
  perform pg_temp.cerrar('cx_urg');
  perform pg_temp.pasa_una_hora();
  j := pg_temp.ver('urgencia');
  assert (j ->> 'solicitud_id')::uuid = s and (j ->> 'operada')::boolean and not (j ->> 'abierto')::boolean, j::text;
  assert (app.pedido_material(pg_temp.k('cx_urg'), null) ->> 'solicitud_id')::uuid = s;
  assert not (pg_temp.para_programar('urgencia') ->> 'solicitado')::boolean, 'no se hereda a la siguiente';
  -- La siguiente no se lo lleva.
  perform pg_temp.programar('urgencia', 'cx_tras_urg');
  assert pg_temp.sol('cx_tras_urg') is null;
end $$;

-- ── 4. Urgencia de alguien con otra cirugía ya programada: esa conserva el suyo ─────────────────
do $$
declare
  s uuid := pg_temp.pedir('electiva');
begin
  perform pg_temp.programar('electiva', 'cx_elec');
  perform pg_temp.programar('electiva', 'cx_elec_urg', 'urgencia');
  perform pg_temp.pasa_una_hora();
  perform pg_temp.cerrar('cx_elec_urg');
  perform pg_temp.pasa_una_hora();
  assert (pg_temp.ver('electiva') ->> 'solicitud_id')::uuid = s and (pg_temp.ver('electiva') ->> 'cirugia_id')::uuid = pg_temp.k('cx_elec')
         and (pg_temp.ver('electiva') ->> 'abierto')::boolean, pg_temp.ver('electiva')::text;
  assert (pg_temp.para_programar('electiva') ->> 'solicitud_id')::uuid = s;
  assert app.pedido_material(pg_temp.k('cx_elec_urg'), null) -> 'solicitud_id' = 'null', 'no toma el de la otra';
end $$;

-- ── 5. Se operó sin haber elegido material: tampoco se pide ─────────────────────────────────────
do $$
declare
  j jsonb;
begin
  perform app.fn_contestar_material(pg_temp.k('sin_pedido'), true);
  perform pg_temp.programar('sin_pedido', 'cx_sin', 'urgencia');
  assert pg_temp.estado('sin_pedido') = 'falta_pedir', 'antes de operarse sí se pide';
  perform pg_temp.pasa_una_hora();
  perform pg_temp.cerrar('cx_sin');
  perform pg_temp.pasa_una_hora();
  j := pg_temp.ver('sin_pedido');
  assert j ->> 'estado' = 'no_requiere' and (j ->> 'operada')::boolean and not (j ->> 'abierto')::boolean, j::text;
  assert app.pedido_material(pg_temp.k('cx_sin'), null) ->> 'estado' = 'no_requiere';
  assert pg_temp.pendientes('sin_pedido') = array['cancelado:Ya se operó'], 'el cierre cierra su pendiente';
end $$;

-- ── 5 bis. La nota se cierra tarde: lo agregado después de salir de quirófano es de la siguiente ─
do $$
declare
  s uuid := pg_temp.pedir('tarde');
  j jsonb;
begin
  perform pg_temp.programar('tarde', 'cx_tar', 'urgencia');
  perform pg_temp.programar('tarde_sin', 'cx_tar_sin', 'urgencia');
  perform app.fn_contestar_material(pg_temp.k('tarde_sin'), true);
  perform pg_temp.pasa_una_hora();
  perform pg_temp.pasa_una_hora();
  perform pg_temp.pasa_una_hora();
  -- Salió de quirófano hace una hora; hace un momento se agregó lo de la reintervención, y la nota sigue abierta.
  perform app.fn_crear_pendiente(pg_temp.k('tarde'), 'material_osteosintesis', 'Placa para la reintervención', '{"escrito": true}', gen_random_uuid());
  perform app.fn_crear_pendiente(pg_temp.k('tarde_sin'), 'material_osteosintesis', 'Placa para la reintervención', '{"escrito": true}', gen_random_uuid());
  perform pg_temp.cerrar('cx_tar');
  perform pg_temp.cerrar('cx_tar_sin');
  perform pg_temp.pasa_una_hora();
  assert pg_temp.pendientes('tarde') @> array['abierto:'], 'no se cancela solo: ' || pg_temp.pendientes('tarde')::text;
  j := pg_temp.ver('tarde');
  assert j ->> 'estado' = 'falta_pedir' and (j ->> 'puede_cambiar')::boolean and not (j ->> 'operada')::boolean, j::text;
  assert (pg_temp.para_programar('tarde') ->> 'requiere')::boolean and not (pg_temp.para_programar('tarde') ->> 'solicitado')::boolean;
  assert (app.pedido_material(pg_temp.k('cx_tar'), null) ->> 'solicitud_id')::uuid = s, 'la hecha conserva el suyo';
  assert pg_temp.pedir('tarde', '060.899.0305') <> s;
  -- Con los dos: se cierra el de la cirugía hecha y queda el de la siguiente.
  assert pg_temp.pendientes('tarde_sin') = array['cancelado:Ya se operó', 'abierto:'], pg_temp.pendientes('tarde_sin')::text;
  assert pg_temp.estado('tarde_sin') = 'falta_pedir';
end $$;

-- ── 5 ter. Se elige antes de cerrar la nota: es un pedido nuevo, no cambia el de la cirugía hecha ─
do $$
declare
  s uuid := pg_temp.pedir('nota_abierta');
  n uuid;
  j jsonb;
  antes jsonb;
begin
  perform pg_temp.programar('nota_abierta', 'cx_na', 'urgencia');
  perform pg_temp.programar('nota_sin', 'cx_ns', 'urgencia');
  -- El que esperaba queda en su cirugía, como si se hubiera pedido con ella.
  perform pg_temp.ligar('nota_abierta', 'cx_na');
  assert pg_temp.sol('cx_na') = s;
  for i in 1..4 loop perform pg_temp.pasa_una_hora(); end loop;
  assert (pg_temp.ver('nota_abierta') ->> 'solicitud_id')::uuid = s, 'sin nada nuevo, la suya';
  antes := app.pedido_material(pg_temp.k('cx_na'), null);
  -- Ya salió (hace una hora), la nota sigue abierta y se agrega lo de la reintervención.
  perform app.fn_crear_pendiente(pg_temp.k(x), 'material_osteosintesis', 'Placa para la reintervención', '{"escrito": true}', gen_random_uuid())
    from unnest(array['nota_abierta', 'nota_sin']) x;
  j := pg_temp.ver('nota_abierta');
  assert j ->> 'estado' = 'falta_pedir' and (j ->> 'puede_cambiar')::boolean and j -> 'solicitud_id' = 'null'
         and j -> 'opciones' = '[]', 'el panel abre vacío: ' || j::text;
  n := pg_temp.pedir('nota_abierta', '060.899.0305');
  assert n <> s, 'un pedido nuevo';
  assert app.pedido_material(pg_temp.k('cx_na'), null) = antes, 'el de la cirugía hecha no cambia';
  assert (pg_temp.ver('nota_abierta') ->> 'solicitud_id')::uuid = n, 'la ficha enseña el nuevo';
  -- La que se operó sin material: igual.
  j := pg_temp.ver('nota_sin');
  assert j ->> 'estado' = 'falta_pedir' and (j ->> 'cirugia_id')::uuid = pg_temp.k('cx_ns'), 'sin pedido, es de esa cirugía: ' || j::text;
  assert app.fn_material_no_requiere(pg_temp.k('nota_sin')) ->> 'estado' = 'no_requiere', 'al primer toque';
  assert pg_temp.estado('nota_sin') = 'no_requiere';
  perform app.fn_crear_pendiente(pg_temp.k('nota_sin'), 'material_osteosintesis', 'Placa, ahora sí', '{"escrito": true}', gen_random_uuid());
  perform pg_temp.pasa_una_hora();
  perform pg_temp.pedir('nota_sin');
  assert pg_temp.sol('cx_ns') is not null, 'mientras no se sepa la salida, es de esa cirugía';
  -- Al cerrar, cada quien con lo suyo: salió antes de que se agregara, y ese pedido pasa a la siguiente.
  perform pg_temp.cerrar('cx_na', '2 hours');
  perform pg_temp.cerrar('cx_ns', '2 hours');
  assert pg_temp.sol('cx_na') = s and pg_temp.sol('cx_ns') is null;
  assert (pg_temp.ver('nota_abierta') ->> 'solicitud_id')::uuid = n and (pg_temp.ver('nota_abierta') ->> 'abierto')::boolean,
         pg_temp.ver('nota_abierta')::text;
  assert pg_temp.estado('nota_sin') = 'solicitado' and not (pg_temp.ver('nota_sin') ->> 'operada')::boolean, pg_temp.ver('nota_sin')::text;
  perform pg_temp.programar('nota_abierta', 'cx_na2');
  assert pg_temp.sol('cx_na2') = n, 'la reintervención lleva el suyo';
end $$;
-- Retrasada: ya pasó su hora y no ha entrado. Lo que se contesta y se elige es de ella: con su día, a la vista
-- del proveedor, y «No requiere» quita el aviso al primer toque. Igual en una urgencia recién registrada.
reset role;
select pg_temp.hoy_en_sala('ret', 'cx_ret'), pg_temp.hoy_en_sala('ret_no', 'cx_ret_no'), pg_temp.hoy_en_sala('ret_dos', 'cx_ret_dos');
set local role authenticated;
do $$
declare
  s uuid;
  n uuid;
  j jsonb;
begin
  assert pg_temp.ver('ret') ->> 'estado' = 'sin_contestar', pg_temp.ver('ret')::text;
  perform app.fn_contestar_material(pg_temp.k('ret'), true);
  j := pg_temp.ver('ret');
  assert j ->> 'estado' = 'falta_pedir' and (j ->> 'cirugia_id')::uuid = pg_temp.k('cx_ret'), j::text;
  s := pg_temp.pedir('ret');
  assert pg_temp.sol('cx_ret') = s, 'se liga a su cirugía';
  assert app.vale_material(null, pg_temp.k('ret')) -> 'dia' <> 'null', 'el vale lleva su día';
  assert pg_temp.lo_ve_el_proveedor(s) = 'hoy', pg_temp.lo_ve_el_proveedor(s);
  perform app.fn_contestar_material(pg_temp.k('ret_no'), true);
  assert app.fn_material_no_requiere(pg_temp.k('ret_no')) ->> 'estado' = 'no_requiere';
  assert pg_temp.estado('ret_no') = 'no_requiere';
  -- Salió después de elegirse: se queda en su cirugía.
  perform pg_temp.pasa_una_hora();
  perform pg_temp.pasa_una_hora();
  perform pg_temp.cerrar('cx_ret');
  assert pg_temp.sol('cx_ret') = s and (pg_temp.ver('ret') ->> 'operada')::boolean, pg_temp.ver('ret')::text;
  -- Ya con pedido y pasada su hora, otro pendiente es un pedido aparte: a la vista, como «Por programar».
  s := pg_temp.pedir('ret_dos');
  perform pg_temp.pasa_una_hora();
  perform app.fn_crear_pendiente(pg_temp.k('ret_dos'), 'material_osteosintesis', 'Otra placa', '{"escrito": true}', gen_random_uuid());
  n := pg_temp.pedir('ret_dos', '060.899.0305');
  assert n <> s and pg_temp.sol('cx_ret_dos') = s and (pg_temp.ver('ret_dos') ->> 'solicitud_id')::uuid = n;
  assert app.vale_material(null, pg_temp.k('ret_dos')) -> 'dia' = 'null', '«Por programar»';
  assert pg_temp.lo_ve_el_proveedor(n) = 'por programar' and pg_temp.lo_ve_el_proveedor(s) = 'hoy';
end $$;

-- En una urgencia el material se elige ya empezada, o hasta después de salir: ese papel tampoco es de la siguiente.
do $$
declare
  s uuid;
  j jsonb;
begin
  perform pg_temp.programar('urg_papel', 'cx_up', 'urgencia');
  perform pg_temp.programar('urg_tarde', 'cx_ut', 'urgencia');
  for i in 1..3 loop perform pg_temp.pasa_una_hora(); end loop;
  -- Dos pendientes que cumplió el mismo pedido.
  perform app.fn_crear_pendiente(pg_temp.k('urg_papel'), 'material_osteosintesis', x, '{"escrito": true}', gen_random_uuid())
    from unnest(array['Clavo', 'Pernos']) x;
  perform pg_temp.pedir('urg_papel');
  perform pg_temp.ligar('urg_papel', 'cx_up');
  s := pg_temp.sol('cx_up');
  -- Después de salir (hace dos horas) y con la nota abierta, jefatura elige desde la cirugía.
  perform app.fn_pedir_material(pg_temp.k('cx_ut'), null, '[{"renglones":[{"tipo":"pieza","clave":"060.725.1642"}]}]');
  perform pg_temp.pasa_una_hora();
  perform app.fn_crear_pendiente(pg_temp.k('urg_papel'), 'material_osteosintesis', 'Placa para la reintervención', '{"escrito": true}', gen_random_uuid());
  j := pg_temp.ver('urg_papel');
  assert j ->> 'estado' = 'falta_pedir' and not (j ->> 'en_texto')::boolean and j -> 'nombre' = 'null', 'sin el papel de la primera: ' || j::text;
  assert not (pg_temp.para_programar('urg_papel') ->> 'solicitado')::boolean;
  assert pg_temp.pedir('urg_papel', '060.899.0305') <> s;
  perform pg_temp.cerrar('cx_ut', '3 hours');
  assert (pg_temp.ver('urg_tarde') ->> 'operada')::boolean, pg_temp.ver('urg_tarde')::text;
  j := pg_temp.para_programar('urg_tarde');
  assert not (j ->> 'solicitado')::boolean and not (j ->> 'requiere')::boolean, 'la siguiente no lo hereda: ' || j::text;
end $$;
-- Lo que se eligió ya empezada pero antes de salir es de esa cirugía, si no tenía; si ya tenía, no se pierde.
do $$
declare
  a uuid;
  b uuid := pg_temp.pedir('dentro_con');
begin
  perform pg_temp.programar('dentro_con', 'cx_dc', 'urgencia');
  perform pg_temp.ligar('dentro_con', 'cx_dc');
  perform pg_temp.programar('dentro_sin', 'cx_ds', 'urgencia');
  perform pg_temp.pasa_una_hora();
  perform app.fn_crear_pendiente(pg_temp.k(x), 'material_osteosintesis', 'Placa', '{"escrito": true}', gen_random_uuid())
    from unnest(array['dentro_con', 'dentro_sin']) x;
  a := pg_temp.pedir('dentro_sin');
  assert (app.pedido_material(pg_temp.k('cx_ds'), null) ->> 'solicitud_id')::uuid = a, 'mientras, la cirugía también lo enseña';
  perform pg_temp.pedir('dentro_con', '060.899.0305');
  perform pg_temp.pasa_una_hora();
  perform pg_temp.pasa_una_hora();
  perform pg_temp.cerrar('cx_ds');
  perform pg_temp.cerrar('cx_dc');
  assert pg_temp.sol('cx_ds') = a and (pg_temp.ver('dentro_sin') ->> 'operada')::boolean, pg_temp.ver('dentro_sin')::text;
  assert pg_temp.sol('cx_dc') = b and pg_temp.ver('dentro_con') ->> 'estado' = 'solicitado'
         and (pg_temp.ver('dentro_con') ->> 'solicitud_id')::uuid <> b, 'el segundo pedido sigue a la vista';
end $$;

-- ── 6. Externa que pidió su material antes de internarse ────────────────────────────────────────
reset role;
insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, origen, estado, diagnostico_texto,
                             procedimiento_planeado_texto, requiere_material, cirujano_id)
  select pg_temp.u('81'), e.unidad_id, e.servicio_id, e.paciente_id, 'externa', 'programada', 'Fractura', 'Osteosíntesis', true, pg_temp.u('e1')
    from public.estancias e where e.id = pg_temp.k('externa');
insert into k values ('cx_ext', pg_temp.u('81'));
set local role authenticated;
do $$
declare
  s uuid;
  j jsonb;
begin
  s := (app.fn_pedir_material(pg_temp.k('cx_ext'), null, '[{"renglones":[{"tipo":"pieza","clave":"060.725.1642"}]}]') ->> 'solicitud_id')::uuid;
  perform pg_temp.internar('externa', 'cx_ext');
  assert (pg_temp.ver('externa') ->> 'solicitud_id')::uuid = s;
  j := pg_temp.para_programar('externa');
  assert (j ->> 'solicitado')::boolean and (j ->> 'solicitud_id')::uuid = s, 'ya internado, sigue pedido: ' || j::text;
  perform pg_temp.pasa_una_hora();
  perform pg_temp.cerrar('cx_ext');
  perform pg_temp.pasa_una_hora();
  j := pg_temp.ver('externa');
  assert (j ->> 'solicitud_id')::uuid = s and (j ->> 'operada')::boolean, j::text;
end $$;

-- ── 7. Cancelada y suspendida ───────────────────────────────────────────────────────────────────
do $$
declare
  s uuid;
begin
  -- Cancelada sin haberse operado: como siempre, se vuelve a elegir para la que siga.
  perform pg_temp.pedir('cancelada');
  perform pg_temp.programar('cancelada', 'cx_can');
  perform pg_temp.pasa_una_hora();
  perform app.fn_suspender(pg_temp.k('cx_can'), 'cancelada', 'negativa_paciente');
  assert pg_temp.sol('cx_can') is null and not (pg_temp.ver('cancelada') ->> 'operada')::boolean
         and (pg_temp.ver('cancelada') ->> 'puede_cambiar')::boolean, pg_temp.ver('cancelada')::text;
  s := pg_temp.pedir('cancelada');
  perform pg_temp.programar('cancelada', 'cx_can2');
  assert pg_temp.sol('cx_can2') = s, 'vuelta a programar, con el nuevo';
  perform pg_temp.pasa_una_hora();
  perform pg_temp.cerrar('cx_can2');
  perform pg_temp.pasa_una_hora();
  assert (pg_temp.ver('cancelada') ->> 'solicitud_id')::uuid = s and (pg_temp.ver('cancelada') ->> 'operada')::boolean;
  -- Suspendida: sigue por hacer, con el mismo pedido.
  s := pg_temp.pedir('suspendida');
  perform pg_temp.programar('suspendida', 'cx_sus');
  perform app.fn_suspender(pg_temp.k('cx_sus'), 'suspendida', 'falta_insumos');
  assert (pg_temp.ver('suspendida') ->> 'solicitud_id')::uuid = s and (pg_temp.ver('suspendida') ->> 'abierto')::boolean,
         pg_temp.ver('suspendida')::text;
end $$;

-- ── 8. Cierre anulado y vuelto a cerrar: no se lleva lo de la reintervención ────────────────────
do $$
begin
  perform pg_temp.pedir('anulado');
  perform pg_temp.programar('anulado', 'cx_anu');
  perform pg_temp.pasa_una_hora();
  perform pg_temp.cerrar('cx_anu');
  perform pg_temp.pasa_una_hora();
  perform app.fn_iniciar_protocolo(pg_temp.k('anulado'), '{material_osteosintesis}');
  perform pg_temp.pasa_una_hora();
  perform pg_temp.como('f1');
  perform app.fn_anular_cierre(pg_temp.k('cx_anu'), 'Se capturó mal la hora');
  assert (pg_temp.ver('anulado') ->> 'cirugia_id')::uuid = pg_temp.k('cx_anu') and (pg_temp.ver('anulado') ->> 'abierto')::boolean,
         'reabierta, vuelve a ser la que está por hacer';
  perform pg_temp.pasa_una_hora();
  perform pg_temp.cerrar('cx_anu', '4 hours');  -- la misma salida de antes
  perform pg_temp.pasa_una_hora();
  assert pg_temp.estado('anulado') = 'falta_pedir', 'la reintervención sigue pidiendo el suyo: ' || pg_temp.ver('anulado')::text;
  perform pg_temp.como('d6');
end $$;

-- ── 9. Lo que el cierre le pide a Material: liga lo que esperaba y cierra lo pendiente ──────────
do $$
begin
  perform pg_temp.ingresar('cierre', '9000000102');
  perform pg_temp.ingresar('cierre_otra', '9000000110');
  perform app.fn_contestar_material(pg_temp.k('cierre'), true);
  perform pg_temp.programar('cierre', 'cx_cie', 'urgencia');
  -- Otra persona con su pendiente, una urgencia hecha y otra cirugía por hacer.
  perform app.fn_contestar_material(pg_temp.k('cierre_otra'), true);
  perform pg_temp.programar('cierre_otra', 'cx_otra');
  perform pg_temp.programar('cierre_otra', 'cx_otra_urg', 'urgencia');
end $$;
reset role;
do $$
declare
  c public.cirugias;
begin
  update public.cirugias set estado = 'realizada', cerrada_en = now() where id in (pg_temp.k('cx_cie'), pg_temp.k('cx_otra_urg'));
  select * into c from public.cirugias where id = pg_temp.k('cx_cie');
  assert app.material_al_operar(c, pg_temp.u('c6')) = 1;
  assert app.material_al_operar(c, pg_temp.u('c6')) = 0, 'repetirlo no hace nada';
  assert (select array_agg(p.estado || ':' || p.cierre_nota) from public.pendientes p
           where p.estancia_id = pg_temp.k('cierre') and p.tipo = 'material_osteosintesis') = array['cancelado:Ya se operó'];
  select * into c from public.cirugias where id = pg_temp.k('cx_otra_urg');
  assert app.material_al_operar(c, pg_temp.u('c6')) = 0, 'el pendiente es de la que falta';
  select * into c from public.cirugias where id = pg_temp.k('cx_anu');
  assert app.material_al_operar(c, pg_temp.u('c6')) = 0, 'volver a cerrar no toca el pendiente de la reintervención';
  -- La urgencia que se cerró sin ligar el que esperaba.
  select * into c from public.cirugias where id = pg_temp.k('cx_urg');
  update public.cirugias set estado = 'cancelada' where id = pg_temp.k('cx_tras_urg');
  perform app.material_al_operar(c, pg_temp.u('c6'));
  assert pg_temp.sol('cx_urg') is not null;
  assert not has_function_privilege('authenticated', 'app.material_al_operar(public.cirugias, uuid)', 'EXECUTE');
end $$;
set local role authenticated;

-- ── 10. La unidad vecina no ve ni toca nada, y le funciona igual ────────────────────────────────
do $$
declare
  j jsonb;
begin
  perform pg_temp.como('d8');
  assert pg_temp.pista_de($q$select pg_temp.ver('operado')$q$) like 'P0002:%';
  assert pg_temp.pista_de($q$select app.pedido_material(pg_temp.k('cx1'), null)$q$) like 'P0002:%';
  assert not exists (select from app.estados_material(array[pg_temp.k('cx1')], array[pg_temp.k('operado')]));
  assert pg_temp.pista_de($q$select pg_temp.pedir('operado')$q$) like 'P0002:%';
  j := pg_temp.ver('vecino');
  assert j ->> 'estado' = 'solicitado' and (j ->> 'abierto')::boolean, j::text;
  perform pg_temp.cerrar('cx_vecina');
  perform pg_temp.pasa_una_hora();
  j := pg_temp.ver('vecino');
  assert j ->> 'estado' = 'solicitado' and (j ->> 'operada')::boolean, j::text;
  assert not (j ->> 'puede_cambiar')::boolean;
  -- Sus pendientes los cierra su cierre; los de la vecina siguen como estaban.
  perform pg_temp.ingresar('vecino_sin', '9000000144');
  perform app.fn_contestar_material(pg_temp.k('vecino_sin'), true);
  perform pg_temp.programar('vecino_sin', 'cx_vecina_sin', 'urgencia');
  perform pg_temp.pasa_una_hora();
  perform pg_temp.pasa_una_hora();
  perform app.fn_crear_pendiente(pg_temp.k('vecino_sin'), 'material_osteosintesis', 'Placa vecina', '{"escrito": true}', gen_random_uuid());
  perform pg_temp.cerrar('cx_vecina_sin');
  assert pg_temp.pendientes('vecino_sin') = array['cancelado:Ya se operó', 'abierto:'], pg_temp.pendientes('vecino_sin')::text;
  assert pg_temp.pendientes('tarde_sin') = array['cancelado:Ya se operó', 'abierto:'], 'la vecina no se toca';
  -- Y la nota abierta, igual que en A.
  perform pg_temp.ingresar('vecino_na', '9000000193');
  perform pg_temp.pedir('vecino_na');
  perform pg_temp.programar('vecino_na', 'cx_vecina_na', 'urgencia');
  perform pg_temp.ligar('vecino_na', 'cx_vecina_na');
  perform pg_temp.pasa_una_hora();
  perform app.fn_crear_pendiente(pg_temp.k('vecino_na'), 'material_osteosintesis', 'Placa vecina', '{"escrito": true}', gen_random_uuid());
  assert pg_temp.pedir('vecino_na', '060.899.0305') <> pg_temp.sol('cx_vecina_na');
  perform pg_temp.como('d6');
  assert pg_temp.pista_de($q$select pg_temp.ver('vecino')$q$) like 'P0002:%';
end $$;
reset role;
rollback;
