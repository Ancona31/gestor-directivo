-- Pruebas de 0143–0144 (cierre de la antigüedad sin falseo): "No aplica" con motivo y reglas;
-- volver a pedir lo que se cerró sin hacerse hereda el nacimiento sin importar el tiempo; lo hecho
-- días atrás o lo anulado por error nace de nuevo; "Requiere protocolo" y deshacer el egreso reabren
-- con su nacimiento. Adversarias y sin depender de la hora: lo viejo se fabrica con fechas relativas.
begin;
\ir lib/computadora_del_piso.sql
set constraints all immediate;
-- Alta de personal en dos sentencias (persona y datos propios): se comprueba al confirmar (0171).
set constraints public.datos_propios deferred;

begin;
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
create or replace function pg_temp.ingresar(nombre text, nss text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1960OR', p_diagnostico_texto => 'Fractura') ->> 'estancia_id')::uuid
$$;
-- Un pendiente "viejo" agregado a mano por alguien (lo inserta el dueño con creado_en en el pasado).
create or replace function pg_temp.viejo(estancia uuid, t public.tipo_pendiente, texto text, hace interval, por uuid)
returns uuid language sql as $$
  -- 0640: lo escrito a mano lleva `escrito` (el origen real); los de la lista de «Agregar pendiente».
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, creado_en, creado_por,
                                 actualizado_en, del_jefe, datos)
  select e.unidad_id, e.servicio_id, e.id, t,
         case when es then coalesce(texto, initcap(replace(t::text, '_', ' '))) else texto end,
         'manual', now() - hace, por, now() - hace,
         exists (select from public.personal m where m.id = por and m.tipo = 'jefe'),
         case when not es then '{}'::jsonb
              when t = 'donadores' then '{"escrito": true, "paquetes": 2}'::jsonb
              else '{"escrito": true}'::jsonb end
    from public.estancias e,
         lateral (select t in ('otro', 'lab_especial', 'rx_control', 'interconsulta', 'otra_unidad', 'hb_posquirurgica',
                               'transfundir', 'curacion', 'material_osteosintesis', 'donadores') as es) x
   where e.id = estancia
  returning id
$$;
-- Envejece los pendientes de una estancia (como si llevaran días): solo el dueño, disparador apagado.
create or replace function pg_temp.envejecer(estancia uuid, hace interval) returns void
language plpgsql as $$
begin
  alter table public.pendientes disable trigger fila_fija;
  update public.pendientes
     set creado_en = creado_en - hace, nacio_en = nacio_en - hace, proceso_desde = proceso_desde - hace
   where estancia_id = estancia;
  alter table public.pendientes enable trigger fila_fija;
end $$;
create or replace function pg_temp.p(id uuid) returns public.pendientes
language sql as $$ select * from public.pendientes where pendientes.id = p.id $$;
create or replace function pg_temp.abierto(estancia uuid, t public.tipo_pendiente) returns public.pendientes
language sql as $$
  select * from public.pendientes x where x.estancia_id = estancia and x.tipo = t and x.estado = 'abierto'
   order by x.creado_en desc limit 1
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000143a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000143a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000143b1', '00000000-0000-0000-0000-0000000143a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000143b2', '00000000-0000-0000-0000-0000000143a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000143b1', '00000000-0000-0000-0000-0000000143a1', 10, '{}'),
  ('00000000-0000-0000-0000-0000000143b2', '00000000-0000-0000-0000-0000000143a2', 10, '{}');
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000143f1', false), ('00000000-0000-0000-0000-0000000143f2', false);
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000143d' || n)::uuid, true from generate_series(1, 4) n where n <> 2;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000143e1', '00000000-0000-0000-0000-0000000143a1',
   '00000000-0000-0000-0000-0000000143b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000143f1'),
  ('00000000-0000-0000-0000-0000000143e2', '00000000-0000-0000-0000-0000000143a2',
   '00000000-0000-0000-0000-0000000143b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000143f2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000143c1', '00000000-0000-0000-0000-0000000143a1', '00000000-0000-0000-0000-0000000143b1', 'residente', 'Residente Prueba Uno'),
  ('00000000-0000-0000-0000-0000000143c2', '00000000-0000-0000-0000-0000000143a1', '00000000-0000-0000-0000-0000000143b1', 'residente', 'Residente Prueba Dos'),
  ('00000000-0000-0000-0000-0000000143c3', '00000000-0000-0000-0000-0000000143a2', '00000000-0000-0000-0000-0000000143b2', 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000143c1', '00000000-0000-0000-0000-0000000143a1', '00000000-0000-0000-0000-0000000143b1', null, 'R2');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000143c2', '00000000-0000-0000-0000-0000000143a1', '00000000-0000-0000-0000-0000000143b1', null, 'R1');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000143c3', '00000000-0000-0000-0000-0000000143a2', '00000000-0000-0000-0000-0000000143b2', null, 'R2');
-- d1: dispositivo del piso A (declara a Uno o a Dos) · d3: quirófano A · d4: residente B
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000143b1') as a1,
                                pg_temp.enlace_sin_persona('00000000-0000-0000-0000-0000000143b1', 'quirofano') as q,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000143b2') as b;
select (app.canjear_enlace((select a1 from tok), '00000000-0000-0000-0000-0000000143d1', null, null)).id;
select (pg_temp.abrir_sin_persona((select q from tok), '00000000-0000-0000-0000-0000000143d3', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000143d4', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;

-- Cierra un pendiente con fecha en el pasado (como si se hubiera cerrado hace `hace`): solo el dueño.
create or replace function pg_temp.cerrado_hace(id uuid, hace interval) returns void
language plpgsql as $$
begin
  alter table public.pendientes disable trigger fila_fija;
  update public.pendientes set cerrado_en = cerrado_en - hace where pendientes.id = cerrado_hace.id;
  alter table public.pendientes enable trigger fila_fija;
end $$;
grant execute on all functions in schema pg_temp to public;

-- ── 0. Privilegios ─────────────────────────────────────────────────────────────
do $$
begin
  assert not has_function_privilege('authenticated', 'app.texto_pendiente_normalizado(text)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fn_decidir_pendiente(uuid, public.decision_pendiente, text, jsonb)', 'EXECUTE');
end $$;

-- Pacientes.
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000143d4');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000143c3');
select pg_temp.como('00000000-0000-0000-0000-0000000143d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000143c1');
do $$
begin
  perform pg_temp.guardar('p1', pg_temp.ingresar('Uno', '1430000001'));
  perform pg_temp.guardar('p2', pg_temp.ingresar('Dos', '1430000002'));
  perform pg_temp.guardar('p3', pg_temp.ingresar('Tres', '1430000003'));
end $$;
reset role;
-- El protocolo de p1 y p2 lleva 5 días; una interconsulta de Uno de hace 4 días en p1.
select pg_temp.envejecer(pg_temp.k('p1'), interval '5 days');
select pg_temp.envejecer(pg_temp.k('p2'), interval '5 days');
select pg_temp.guardar('inter', pg_temp.viejo(pg_temp.k('p1'), 'otro', 'Interconsulta a Cardiología', interval '4 days',
                                              '00000000-0000-0000-0000-0000000143c1'));
select pg_temp.guardar('curacion', pg_temp.viejo(pg_temp.k('p1'), 'curacion', null, interval '4 days',
                                                 '00000000-0000-0000-0000-0000000143c1'));

-- ── 1. "No aplica": motivo obligatorio y quién puede ────────────────────────────
set local role authenticated;
-- Dos (no lo agregó, pasaron 10 min): no.
select pg_temp.como('00000000-0000-0000-0000-0000000143d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000143c2');
do $$
begin
  assert pg_temp.error_de(format($q$select app.fn_decidir_pendiente(%L, 'no_aplica', 'Ya no lo necesita')$q$,
                                 pg_temp.k('inter'))) like '42501:%';
  assert pg_temp.error_de(format($q$select app.fn_cancelar_pendiente(%L, 'Ya no lo necesita')$q$,
                                 pg_temp.k('inter'))) like '42501:%';
  -- Un renglón del protocolo (nació solo, hace 5 días): 0640, «No aplica» con motivo lo marca
  -- cualquiera (Ángel, 6 dic); se prueba en 606_fondo_protocolo_anular_posquirurgico.sql.
  assert app.pendiente_no_aplica_libre(pg_temp.abierto(pg_temp.k('p1'), 'vpo'));
  -- La decisión 'anulado' no entra por aquí.
  assert pg_temp.error_de(format($q$select app.fn_decidir_pendiente(%L, 'anulado', 'x')$q$,
                                 pg_temp.k('inter'))) like '22023:%';
end $$;
-- Uno (lo agregó): sí, pero con motivo.
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000143c1');
do $$
declare x public.pendientes;
begin
  assert pg_temp.error_de(format($q$select app.fn_decidir_pendiente(%L, 'no_aplica')$q$, pg_temp.k('inter')))
    like '22023:%';
  assert pg_temp.error_de(format($q$select app.fn_cancelar_pendiente(%L, '   ')$q$, pg_temp.k('inter')))
    like '22023:%';
  assert pg_temp.error_de(format($q$select app.fn_decidir_pendiente(%L, 'no_aplica', %L)$q$, pg_temp.k('inter'),
                                 repeat('x', 121))) like '22023:%';
  perform app.fn_decidir_pendiente(pg_temp.k('inter'), 'no_aplica', 'Ya no lo necesita');
  x := pg_temp.p(pg_temp.k('inter'));
  assert x.estado = 'cancelado' and x.cierre_decision = 'no_aplica' and x.cierre_nota = 'Ya no lo necesita'
     and x.cerrado_por = '00000000-0000-0000-0000-0000000143c1' and x.cerrado_en = now(), to_jsonb(x)::text;
  -- Visible en el historial con quién y cuándo.
  assert exists (select from jsonb_array_elements(app.historial_pendientes(pg_temp.k('p1')) -> 'otros') y
                  where y ->> 'id' = x.id::text and y ->> 'cierre_decision' = 'no_aplica'
                    and y ->> 'cierre_nota' = 'Ya no lo necesita'
                    and y -> 'cerrado_por' ->> 'nombre' = 'Residente Prueba Uno' and y ->> 'cerrado_en' is not null);
  -- Uno pendiente recién nacido de otro (dentro de 10 min): sí se puede.
  x := app.fn_crear_pendiente(pg_temp.k('p3'), 'donadores');
  perform pg_temp.guardar('donadores3', x.id);
end $$;
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000143c2');
do $$
begin
  perform app.fn_cancelar_pendiente(pg_temp.k('donadores3'), 'Cambió el plan');
  assert (pg_temp.p(pg_temp.k('donadores3'))).cierre_nota = 'Cambió el plan';
end $$;
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000143c1');
reset role;

-- Como si "No aplica" hubiera sido hace 3 días.
select pg_temp.cerrado_hace(pg_temp.k('inter'), interval '3 days');

-- ── 2. "No aplica" y volver a pedirlo días después: hereda, sin importar el tiempo ─
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000143d1');
do $$
declare o public.pendientes := pg_temp.p(pg_temp.k('inter')); n public.pendientes;
begin
  -- El mismo texto, con otras mayúsculas, sin acento y con espacios de más: es el mismo.
  n := app.fn_crear_pendiente(pg_temp.k('p1'), 'otro', '  INTERCONSULTA   a cardiologia ');
  assert n.nacio_en = o.nacio_en and n.nacio_de = o.id, to_jsonb(n)::text;
  assert n.nacio_en < now() - interval '3 days';
  -- Otro texto es otro pendiente: nace hoy.
  n := app.fn_crear_pendiente(pg_temp.k('p1'), 'otro', 'Interconsulta a Neumología');
  assert n.nacio_en = now() and n.nacio_de is null;
end $$;

-- ── 3. Hecho días atrás: uno nuevo del mismo tipo es legítimamente nuevo ────────
do $$
declare c public.pendientes := pg_temp.p(pg_temp.k('curacion')); n public.pendientes;
begin
  perform app.fn_resolver_pendiente(c.id);
end $$;
reset role;
select pg_temp.cerrado_hace(pg_temp.k('curacion'), interval '2 days');
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000143d1');
do $$
declare n public.pendientes;
begin
  n := app.fn_crear_pendiente(pg_temp.k('p1'), 'curacion');
  assert n.nacio_en = now() and n.nacio_de is null, 'una curación nueva días después nace hoy';
end $$;

-- ── 4. Lo que nace solo: el jefe marca "No aplica"; volver a pedirlo hereda ─────
select pg_temp.como('00000000-0000-0000-0000-0000000143f1');
do $$
declare v public.pendientes := pg_temp.abierto(pg_temp.k('p1'), 'vpo');
begin
  perform pg_temp.guardar('vpo1', v.id);
  perform app.fn_decidir_pendiente(v.id, 'no_aplica', 'Valorado en otra unidad');
  assert (pg_temp.p(v.id)).cerrado_por = '00000000-0000-0000-0000-0000000143e1';
  -- En el protocolo se ve "No aplica" con motivo y quién.
  assert exists (select from jsonb_array_elements(app.historial_pendientes(pg_temp.k('p1')) -> 'protocolo') y
                  where y ->> 'id' = v.id::text and y ->> 'cierre_nota' = 'Valorado en otra unidad'
                    and y -> 'cerrado_por' ->> 'nombre' = 'Jefe Prueba A');
end $$;
reset role;
select pg_temp.cerrado_hace(pg_temp.k('vpo1'), interval '2 days');
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000143d1');
do $$
declare v public.pendientes := pg_temp.p(pg_temp.k('vpo1')); n public.pendientes;
begin
  n := app.fn_crear_pendiente(pg_temp.k('p1'), 'vpo');
  assert n.nacio_en = v.nacio_en and n.nacio_de = v.id, 'la VPO vuelve con sus 5 días';
end $$;

-- ── 5. Anulado por error hace días: una petición legítima nace hoy ──────────────
do $$
declare x public.pendientes;
begin
  x := app.fn_crear_pendiente(pg_temp.k('p3'), 'otro', 'Pedir silla de ruedas', '{"escrito": true}');
  perform pg_temp.guardar('silla', x.id);
  perform app.fn_anular_pendiente(x.id, 'no_se_pidio');
end $$;
reset role;
select pg_temp.cerrado_hace(pg_temp.k('silla'), interval '2 days');
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000143d1');
do $$
declare n public.pendientes;
begin
  n := app.fn_crear_pendiente(pg_temp.k('p3'), 'otro', 'Pedir silla de ruedas', '{"escrito": true}');
  assert n.nacio_en = now() and n.nacio_de is null, 'lo anulado por error no hereda días';
end $$;

-- ── 6. "Sin protocolo" y de vuelta "Requiere protocolo": los renglones vuelven ──
do $$
declare antes jsonb; despues jsonb; x record;
begin
  select jsonb_object_agg(tipo, nacio_en) into antes
    from public.pendientes where estancia_id = pg_temp.k('p2') and estado = 'abierto';
  assert antes ? 'ecg' and antes ? 'labs_prequirurgicos', antes::text;
  perform app.fn_requiere_protocolo(pg_temp.k('p2'), false);
  assert not exists (select from public.pendientes where estancia_id = pg_temp.k('p2') and estado = 'abierto'
                       and tipo in ('ecg', 'labs_prequirurgicos', 'rx_lesion', 'rx_torax', 'vpo', 'vpa'));
  perform app.fn_requiere_protocolo(pg_temp.k('p2'), true);
  select jsonb_object_agg(tipo, nacio_en) into despues
    from public.pendientes where estancia_id = pg_temp.k('p2') and estado = 'abierto';
  -- Los mismos renglones, abiertos y con su nacimiento original (5 días).
  assert despues = antes, format('antes %s · después %s', antes, despues);
  for x in select * from public.pendientes where estancia_id = pg_temp.k('p2') and estado = 'abierto' loop
    assert x.nacio_de is not null and x.origen = 'cadena', to_jsonb(x)::text;
  end loop;
  -- El protocolo del historial: un renglón por tipo, abierto.
  assert (select count(*) from jsonb_array_elements(app.historial_pendientes(pg_temp.k('p2')) -> 'protocolo') y
           where y ->> 'estado' = 'abierto') = (select count(*) from jsonb_object_keys(antes));
  -- Repetir el cambio: idempotente, no duplica.
  perform app.fn_requiere_protocolo(pg_temp.k('p2'), true);
  assert (select count(*) from public.pendientes where estancia_id = pg_temp.k('p2') and estado = 'abierto')
       = (select count(*) from jsonb_object_keys(antes));
end $$;

-- ── 7. Egresar con "ya se resolvieron" y deshacer: vuelven con su nacimiento ────
do $$
declare antes jsonb; despues jsonb;
begin
  select jsonb_object_agg(tipo, nacio_en) into antes
    from public.pendientes where estancia_id = pg_temp.k('p2') and estado = 'abierto';
  perform app.fn_egresar_censo(pg_temp.k('p2'), 'alta', 'propios_medios', p_pendientes => 'resueltos');
  assert not exists (select from public.pendientes where estancia_id = pg_temp.k('p2') and estado = 'abierto');
  perform app.fn_deshacer_egreso(pg_temp.k('p2'));
  select jsonb_object_agg(tipo, nacio_en) into despues
    from public.pendientes where estancia_id = pg_temp.k('p2') and estado = 'abierto';
  assert despues = antes, format('antes %s · después %s', antes, despues);
end $$;
reset role;

rollback;
