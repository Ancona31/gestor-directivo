-- Pruebas de 1441: el suplente de fuera entra solo en sus fechas y su acceso se cierra solo. Dos hospitales («a» y «b») y
-- otro servicio del «a» («e»). El reloj no se mueve: se mueven las fechas de la ausencia alrededor de hoy.
begin;
\ir lib/dos_hospitales.sql

do $$
declare h text;
begin
  foreach h in array array['a', 'b', 'e'] loop
    set local session_replication_role = replica;
    delete from public.ausentismos where servicio_id = pg_temp.id_de(h);
    set local session_replication_role = origin;
    perform app.proteger_guardados(pg_temp.id_de(h), 'acceso', true);
  end loop;
end $$;

create temp table memoria (clave text primary key, id uuid) on commit drop;
grant all on memoria to authenticated;
create function pg_temp.m(c text) returns uuid language sql as $$ select id from memoria where clave = c $$;
create function pg_temp.hoy(h text) returns date language sql security definer as $$ select app.hoy_del_servicio(pg_temp.id_de(h)) $$;
create function pg_temp.fin(p uuid) returns date language sql security definer as $$ select app.fin_de_acceso(p) $$;
create function pg_temp.entra(h text, p uuid) returns boolean language sql security definer as $$
  select coalesce(app.fin_de_acceso(p) >= app.hoy_del_servicio(pg_temp.id_de(h)), true) $$;
-- Le deja una sesión abierta en su teléfono.
create function pg_temp.sesion(h text, p uuid) returns void language plpgsql security definer as $$
begin
  set local session_replication_role = replica;
  insert into auth.users (id) values (p);
  insert into public.sesiones_dispositivo (id, unidad_id, servicio_id, ambito, personal_declarado_id, nombre_fijo, origen, recordado)
  values (p, pg_temp.id_de(pg_temp.hospital_de(h)), pg_temp.id_de(h), 'personal', p, true, 'pin', true);
  set local session_replication_role = origin;
end $$;
create function pg_temp.estado(p uuid) returns text language sql security definer as $$
  select app.estado_de_sesion(s) from public.sesiones_dispositivo s where s.id = p $$;
-- La misma sesión, si fuera la de una computadora compartida: su estado y si se le puede declarar.
create function pg_temp.en_compartida(p uuid) returns text language sql security definer as $$
  select app.estado_de_sesion(jsonb_populate_record(s, '{"compartida": true, "nombre_fijo": false}')) || ' ' || app.dentro_de_su_rotacion(p)
    from public.sesiones_dispositivo s where s.id = p $$;
create function pg_temp.codigo(h text, p uuid) returns text language plpgsql security definer as $$
begin
  perform app.persona_para_codigo(p, pg_temp.id_de(h), pg_temp.id_de(pg_temp.hospital_de(h)));
  return 'ok';
exception when insufficient_privilege then
  return 'no';
end $$;
create function pg_temp.pista(q text, out hint text, out detalle text, out codigo text) language plpgsql as $$
begin
  execute q;
exception when others then
  get stacked diagnostics hint = pg_exception_hint, detalle = pg_exception_detail, codigo = returned_sqlstate;
end $$;
-- La ausencia del médico de base de ese servicio, con su suplente de fuera.
create function pg_temp.ausencia(h text, desde int, hasta int, fuera jsonb, id uuid default null, visto jsonb default null, clave uuid default null)
returns jsonb language sql as $$
  select app.fn_guardar_ausencia(id, pg_temp.id_de(h, 4),
    jsonb_build_object('tipo', 'vacaciones', 'desde', pg_temp.hoy(h) + desde, 'hasta', pg_temp.hoy(h) + hasta, 'suplente', null, 'fuera', fuera), '{}', visto, clave) $$;
create function pg_temp.mover(h text, id uuid, desde int, hasta int) returns void language sql as $$
  select app.fn_guardar_ausencia(id, pg_temp.id_de(h, 4),
    jsonb_build_object('desde', pg_temp.hoy(h) + desde, 'hasta', pg_temp.hoy(h) + hasta), '{}',
    (select jsonb_build_object('desde', a.desde, 'hasta', a.hasta) from public.ausentismos a where a.id = mover.id)) $$;
grant execute on all functions in schema pg_temp to authenticated;
set local role authenticated;

-- El alta, igual en los dos hospitales: la misma matrícula en cada uno es otra persona.
do $$
declare h text; k uuid; v jsonb; w jsonb;
begin
  foreach h in array array['a', 'b'] loop
    perform pg_temp.entrar(h, 'jefe');
    k := gen_random_uuid();
    v := pg_temp.ausencia(h, 0, 4, '{"nombre": "  Dr.  Prueba   Uno ", "matricula": "9900-1122"}', clave => k);
    w := pg_temp.ausencia(h, 0, 4, '{"nombre": "  Dr.  Prueba   Uno ", "matricula": "9900-1122"}', clave => k);
    assert v = w and v ->> 'suplente' is not null, 'repetir por mala señal contesta lo mismo';
    insert into memoria values (h, (v ->> 'suplente')::uuid), (h || '_aus', (v ->> 'id')::uuid);
    assert (select count(*) = 1 from public.medicos_base x where x.matricula = '99001122' and x.de_fuera and x.orden_rol is null), 'se da de alta una sola vez y sin rol';
    assert (select p.nombre_completo = 'Dr. Prueba Uno' and p.tipo = 'medico_base' and p.activo from public.personal p where p.id = pg_temp.m(h)), 'con su nombre, activo';
    assert (select a.suplente_id = pg_temp.m(h) from public.ausentismos a where a.id = pg_temp.m(h || '_aus')), 'suple esa ausencia';
  end loop;
  assert pg_temp.m('a') <> pg_temp.m('b'), 'cada hospital tiene el suyo';
end $$;

-- Sus fechas: primer día, en medio, último, antes y después; con su sesión abierta.
do $$
declare s uuid := pg_temp.m('a'); a uuid := pg_temp.m('a_aus'); otra uuid; v jsonb;
begin
  perform pg_temp.entrar('a', 'jefe');
  perform pg_temp.sesion('a', s);
  assert pg_temp.fin(s) = pg_temp.hoy('a') + 4 and pg_temp.estado(s) = 'vigente', 'primer día';
  assert pg_temp.en_compartida(s) like '% true', 'en sus días se le puede declarar';
  perform pg_temp.mover('a', a, -2, 0);
  assert pg_temp.fin(s) = pg_temp.hoy('a') and pg_temp.estado(s) = 'vigente' and pg_temp.codigo('a', s) = 'ok', 'último día';
  perform pg_temp.mover('a', a, -4, -1);
  assert pg_temp.fin(s) = pg_temp.hoy('a') - 1 and pg_temp.estado(s) = 'cerrada' and pg_temp.codigo('a', s) = 'no', 'acortada: se cierra solo';
  assert pg_temp.en_compartida(s) = 'bloqueada false', 'tampoco en la computadora compartida';
  perform pg_temp.mover('a', a, 1, 5);
  assert pg_temp.fin(s) = pg_temp.hoy('a') - 1 and pg_temp.estado(s) = 'cerrada' and pg_temp.codigo('a', s) = 'ok', 'antes no entra, pero su código ya se le puede dar';
  assert pg_temp.en_compartida(s) = 'bloqueada false', 'antes de su primer día, igual';
  perform pg_temp.mover('a', a, 6, 9);
  assert pg_temp.codigo('a', s) = 'ok', 'seis días antes';
  perform pg_temp.mover('a', a, 7, 9);
  assert pg_temp.codigo('a', s) = 'no', 'siete días antes, todavía no: el código vencería el primer día';

  -- En medio de dos ausencias.
  otra := (pg_temp.ausencia('a', -9, -3, jsonb_build_object('nombre', 'Otro nombre', 'matricula', '99001122', 'misma', s)) ->> 'id')::uuid;
  assert pg_temp.fin(s) = pg_temp.hoy('a') - 3 and pg_temp.estado(s) = 'cerrada', 'entre dos ausencias no entra';
  assert (select p.nombre_completo = 'Dr. Prueba Uno' from public.personal p where p.id = s), 'reusarlo no le cambia el nombre';

  -- Quitar y deshacer, con su sesión abierta.
  perform pg_temp.mover('a', a, 0, 3);
  assert pg_temp.estado(s) = 'vigente';
  v := app.fn_quitar_ausencia(a);
  assert pg_temp.estado(s) = 'cerrada', 'quitar la ausencia lo cierra';
  perform app.fn_guardar_ausencia(null, (v ->> 'persona')::uuid, v -> 'datos', v -> 'guardias');
  assert pg_temp.estado(s) = 'vigente' and pg_temp.fin(s) = pg_temp.hoy('a') + 3, '«Deshacer» lo regresa';
  -- El del vecino no se movió.
  assert pg_temp.fin(pg_temp.m('b')) = pg_temp.hoy('b') + 4;
end $$;

-- Matrícula repetida.
do $$
declare s uuid := pg_temp.m('a'); r record; q text := 'select pg_temp.ausencia(%L, 20, 22, %L)'; antes int; n uuid;
begin
  perform pg_temp.entrar('a', 'jefe');
  antes := (select count(*) from public.personal);
  r := pg_temp.pista(format(q, 'a', '{"nombre": "Dr. Prueba Dos", "matricula": "99001122"}'));
  assert r.hint = 'confirmar_suplente' and r.detalle::jsonb = jsonb_build_object('id', s, 'nombre', 'Dr. Prueba Uno'), 'pide confirmar y dice quién es';
  r := pg_temp.pista(format(q, 'a', jsonb_build_object('nombre', 'Dr. Prueba Dos', 'matricula', '99001122', 'misma', pg_temp.m('b'))));
  assert r.hint = 'confirmar_suplente', 'confirmar otra persona no sirve';
  assert (select count(*) from public.personal) = antes, 'nada a medias';
  -- Un médico de base del servicio.
  n := app.fn_alta_medico_base('Dr. Prueba Tres', '88001122');
  r := pg_temp.pista(format(q, 'a', '{"nombre": "Dr. Prueba Tres", "matricula": "88001122"}'));
  assert r.hint = 'ya_es_del_servicio' and r.detalle = 'Dr. Prueba Tres', 'se elige de la lista';
  perform app.fn_baja_persona(n);
  r := pg_temp.pista(format(q, 'a', '{"nombre": "Dr. Prueba Tres", "matricula": "88001122"}'));
  assert r.hint = 'suplente_de_baja', 'de baja: se reactiva en Personal';
  -- Otro servicio del mismo hospital: ni quién ni de cuál. En el hospital vecino la misma matrícula no estorba.
  perform pg_temp.entrar('e', 'jefe');
  r := pg_temp.pista(format(q, 'e', jsonb_build_object('nombre', 'Dr. Prueba Uno', 'matricula', '99001122', 'misma', s)));
  assert r.codigo = '23505' and r.hint = '' and r.detalle = '', 'la de otro servicio se rechaza sin decir de quién es: ' || r;
  perform pg_temp.entrar('b', 'jefe');
  assert pg_temp.ausencia('b', 20, 22, '{"nombre": "Dr. Prueba Tres", "matricula": "88001122"}') ->> 'suplente' <> n::text;
  -- Datos incompletos, y a un residente no lo suple.
  perform pg_temp.entrar('a', 'jefe');
  foreach q in array array['{"nombre": "Dr", "matricula": "77001122"}', '{"nombre": "Dr. Prueba", "matricula": "12"}',
                           '{"matricula": "77001122"}', '{"nombre": "Dr. Prueba", "matricula": "77001122", "rol": 1}'] loop
    r := pg_temp.pista(format('select pg_temp.ausencia(%L, 30, 31, %L)', 'a', q));
    assert r.hint = 'fuera_incompleto', q;
  end loop;
  r := pg_temp.pista(format('select app.fn_guardar_ausencia(null, %L, %L)', pg_temp.id_de('a', 5),
    '{"tipo": "vacaciones", "desde": "2030-01-07", "hasta": "2030-01-08", "suplente": null, "fuera": {"nombre": "Dr. Prueba", "matricula": "77001122"}}'));
  assert r.hint = 'suplente_no_valido', 'un residente no lleva suplente de fuera';
  r := pg_temp.pista(format('select app.fn_guardar_ausencia(null, %L, %L)', pg_temp.id_de('a', 4),
    jsonb_build_object('tipo', 'vacaciones', 'desde', '2030-01-07', 'hasta', '2030-01-08', 'suplente', s, 'fuera', '{"nombre": "Dr. Prueba", "matricula": "77001122"}'::jsonb)));
  assert r.codigo = '22023', 'uno u otro';
end $$;

-- Cambiar el suplente de una ausencia que ya existe, y quien no es jefe.
do $$
declare a uuid; r record;
begin
  perform pg_temp.entrar('a', 'jefe');
  a := app.fn_guardar_ausencia(null, pg_temp.id_de('a', 4), '{"tipo": "curso", "desde": "2030-02-04", "hasta": "2030-02-08", "suplente": null}') ->> 'id';
  perform app.fn_guardar_ausencia(a, pg_temp.id_de('a', 4), '{"fuera": {"nombre": "Dr. Prueba Cuatro", "matricula": "66001122"}}', '{}', '{"suplente": null}');
  assert exists (select from public.ausentismos x join public.medicos_base m on m.personal_id = x.suplente_id
                  where x.id = a and m.matricula = '66001122' and m.de_fuera), 'también al cambiarla';
  perform pg_temp.entrar('a', 'residente');
  r := pg_temp.pista('select pg_temp.ausencia(''a'', 40, 41, ''{"nombre": "Dr. Prueba", "matricula": "55001122"}'')');
  assert r.codigo = '42501', 'solo el jefe';
end $$;

-- Lo que no puede ser: del rol, suplente de la jefatura, moderador, ni marcado a mano.
do $$
declare s uuid := pg_temp.m('a'); r record;
begin
  perform pg_temp.entrar('a', 'jefe');
  r := pg_temp.pista(format('select app.fn_ordenar_rol(array[%L]::uuid[])', s));
  assert r.codigo = '23514', 'no entra al rol';
  r := pg_temp.pista(format('update public.medicos_base set de_fuera = false where personal_id = %L', s));
  assert r.codigo = '42501', 'la marca no se escribe desde la app';
  r := pg_temp.pista(format('select app.fn_nombrar_suplente(%L, %L, %L)', s, pg_temp.hoy('a'), pg_temp.hoy('a') + 1));
  assert r.codigo is not null, 'no suple a la jefatura';
  perform pg_temp.entrar('a', 'moderador');
  assert not exists (select from app.candidatos_a_moderador('Prueba') c where c.personal_id = s), 'no se ofrece de moderador';
  r := pg_temp.pista(format('select app.fn_nombrar_moderador(%L, %L)', s, pg_temp.id_de('a')));
  assert r.codigo = '42501', 'ni se nombra';
end $$;

-- En «X de Y con PIN» cuenta mientras entra.
do $$ begin
  perform pg_temp.entrar('a', 'jefe');
  assert pg_temp.fin(pg_temp.m('a')) >= pg_temp.hoy('a'), 'aquí todavía entra';
  perform set_config('prueba.total', (select r.total from app.resumen_accesos_del_servicio() r)::text, true);
end $$;

-- El mantenimiento cierra su sesión vencida y no avisa que «se le vence».
reset role;
do $$
declare s uuid := pg_temp.m('a');
begin
  perform app.mantener_accesos_servicio(pg_temp.id_de('a'));
  assert not exists (select from public.notificaciones n where n.servicio_id = pg_temp.id_de('a') and n.clave_dedupe like 'rotante_por_vencer:' || s || '%'), 'sin aviso';
  update public.ausentismos set anulado_en = now() where suplente_id = s and anulado_en is null;
  perform app.mantener_accesos_servicio(pg_temp.id_de('a'));
  assert (select x.revocada_en is not null from public.sesiones_dispositivo x where x.id = s), 'su sesión queda cerrada';
  assert (select p.activo from public.personal p where p.id = s), 'sigue en el servicio: lo que hizo se queda';
end $$;
do $$ begin
  perform pg_temp.entrar('a', 'jefe');
  assert (select r.total from app.resumen_accesos_del_servicio() r) = current_setting('prueba.total')::integer - 1, 'al terminar ya no cuenta';
end $$;
rollback;
