-- 1491 · El comprobante de cirugía solicitada: qué dice, quién lo imprime y hasta cuándo. Con dos hospitales (lib/quirofano_dos_personas.sql): en A,
-- Ana (jefa), Dora y Elio (médicos de base); en B, Carla, la vecina. Todo ficticio.
begin;
\ir lib/sin_pantalla.sql
\ir lib/quirofano_dos_personas.sql

insert into auth.users (id, is_anonymous) select pg_temp.k(x), true from unnest(array['dora', 'elio']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
select pg_temp.k('p-' || x), pg_temp.k('ua'), pg_temp.k('sa'), 'medico_base', initcap(x) from unnest(array['dora', 'elio']) x;
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
values (pg_temp.k('p-dora'), pg_temp.k('ua'), pg_temp.k('sa'), '815910001'), (pg_temp.k('p-elio'), pg_temp.k('ua'), pg_temp.k('sa'), '815910002');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, compartida, origen, recordado)
select pg_temp.k(x), pg_temp.k('sa'), pg_temp.k('ua'), 'personal', pg_temp.k('p-' || x), true, false, 'pin', true from unnest(array['dora', 'elio']) x;

create function pg_temp.solicita(p_nss text, p_texto text) returns uuid language sql as $$
  select app.fn_solicitar_externa(
    jsonb_build_object('nss', p_nss, 'agregado', '1M1985OR', 'nombre', 'Paciente Ficticio', 'edad', 41, 'telefono', '9990000001'),
    jsonb_build_object('diagnostico_cie10', 'S52.3', 'diagnostico_texto', 'Fractura de radio derecho', 'procedimiento_cie9', '79.32',
      'procedimiento_texto', p_texto, 'prioritaria', false, 'ruta', 'ambulatoria'),
    (select jsonb_object_agg(k, jsonb_build_object('ok', true, 'fecha', current_date - 5)) from unnest(array['laboratorios', 'vpo', 'vpa']) k),
    '{"tiene": false}', '{"requiere": false}', gen_random_uuid()) $$;
create function pg_temp.pide(n text) returns text language sql immutable as $$
  select format('select app.fn_comprobante_externa(%L)', pg_temp.t(n)) $$;
create function pg_temp.anotadas(n text) returns bigint language sql security definer as $$
  select count(*) from auditoria.lecturas where objeto_tipo = 'comprobante_externa' and objeto_id = pg_temp.t(n) $$;
create function pg_temp.hoy(u text) returns date language sql security definer as $$ select app.hoy_de_la_unidad(pg_temp.k(u)) $$;
create function pg_temp.queda(n text, p_estado text) returns void language sql security definer as $$
  update public.cirugias set estado = p_estado::public.estado_cirugia
   where id = (select cirugia_id from public.solicitudes_externa where id = pg_temp.t(n)) $$;
grant execute on all functions in schema pg_temp to public;
grant select, insert on t to public;

set local role authenticated;
do $$
declare x jsonb;
begin
  perform pg_temp.soy('dora');
  perform pg_temp.guardar('s1', pg_temp.solicita('9801591001', 'RAFI de radio derecho'));
  perform pg_temp.soy('carla');
  perform pg_temp.guardar('s2', pg_temp.solicita('9801591001', 'RAFI de radio izquierdo'));

  -- Quien la mandó y la jefatura: lo mismo, con estos datos y ninguno más.
  foreach x in array array['"dora"', '"ana"', '"beto"']::jsonb[] loop
    perform pg_temp.soy(x #>> '{}');
    assert app.fn_comprobante_externa(pg_temp.t('s1')) = jsonb_build_object('paciente', 'Paciente Ficticio', 'cirugia', 'RAFI de radio derecho',
      'medico', 'Dora', 'solicitada_el', pg_temp.hoy('ua'), 'servicio', 'Ortopedia'), x::text;
  end loop;
  assert pg_temp.anotadas('s1') = 3, 'cada impresión queda anotada';

  -- Otro médico del servicio, no. La vecina y lo que no existe, igual entre sí.
  perform pg_temp.soy('elio');
  assert pg_temp.falla(pg_temp.pide('s1')) ->> 'codigo' = '42501';
  perform pg_temp.soy('carla');
  assert pg_temp.no_la_ve(pg_temp.pide('s1')) and pg_temp.no_la_ve(format('select app.fn_comprobante_externa(%L)', gen_random_uuid()));
  assert app.fn_comprobante_externa(pg_temp.t('s2')) ->> 'cirugia' = 'RAFI de radio izquierdo';
  perform pg_temp.soy('ana');
  assert pg_temp.no_la_ve(pg_temp.pide('s2'));
  assert pg_temp.anotadas('s1') = 3 and pg_temp.anotadas('s2') = 1, 'lo rechazado no se anota';
end $$;
reset role;

-- Mientras siga pendiente: suspendida, sí; ya operada, no.
set local session_replication_role = replica;
select pg_temp.queda('s1', 'suspendida');
set local session_replication_role = origin;
set local role authenticated;
select pg_temp.soy('dora');
do $$ begin assert app.fn_comprobante_externa(pg_temp.t('s1')) ->> 'paciente' = 'Paciente Ficticio'; end $$;
reset role;
set local session_replication_role = replica;
select pg_temp.queda('s1', 'realizada');
set local session_replication_role = origin;
set local role authenticated;
do $$ begin assert pg_temp.falla(pg_temp.pide('s1')) ->> 'codigo' = 'P0001'; end $$;
-- Retirada, tampoco.
select pg_temp.soy('carla');
do $$
declare v uuid := (select cirugia_id from public.solicitudes_externa where id = pg_temp.t('s2'));
begin
  perform app.fn_retirar_externa(v, 'Se resolvió sin cirugía');
  assert pg_temp.falla(pg_temp.pide('s2')) ->> 'codigo' = 'P0001';
end $$;
reset role;
rollback;
