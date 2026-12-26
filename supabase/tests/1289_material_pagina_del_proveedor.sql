-- Pruebas de 1289 (Material, etapa D: la página del proveedor) y de cómo se liga su cuenta con su
-- empresa desde Configuración › Material › Proveedores (app.fn_cambiar_datos_proveedor, de Acceso).
-- Dos unidades: A (a1/b1): jefa e1 (cuenta f1), proveedor aa (equipo da). B (a2/b2), la vecina: jefe e2
-- (cuenta f2), proveedor ee (equipo de). Todo inventado.
begin;
-- Las unidades de esta prueba viven en zonas lejanas, fuera de las de México (1480).
alter table public.unidades drop constraint if exists unidades_zona_de_mexico;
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
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001346' || n)::uuid $$;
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
create or replace function pg_temp.empresa(n text) returns uuid
language sql security definer as $$ select id from public.empresas_proveedoras where nombre = n $$;

insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A', 'Pacific/Kiritimati'),
  (pg_temp.u('a2'), 'Hospital de prueba B', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 40, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous) select pg_temp.u(x), false from unnest(array['f1', 'f2']) x;
insert into auth.users (id, is_anonymous) select pg_temp.u(x), true from unnest(array['da', 'de']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefa Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('aa'), pg_temp.u('a1'), pg_temp.u('b1'), 'proveedor', 'Proveedor Ficticio', null),
  (pg_temp.u('ee'), pg_temp.u('a2'), pg_temp.u('b2'), 'proveedor', 'Proveedor Vecino', null);
insert into public.proveedores_miembros (personal_id, unidad_id, servicio_id, empresa_nombre) values
  (pg_temp.u('aa'), pg_temp.u('a1'), pg_temp.u('b1'), 'Como la escribieron en Accesos'),
  (pg_temp.u('ee'), pg_temp.u('a2'), pg_temp.u('b2'), 'Vecina Ficticia');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('da'), pg_temp.u('b1'), pg_temp.u('a1'), 'proveedor', pg_temp.u('aa'), true, false, 'pin', true),
  (pg_temp.u('de'), pg_temp.u('b2'), pg_temp.u('a2'), 'proveedor', pg_temp.u('ee'), true, false, 'pin', true);
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
do $$
declare
  d record;
  v_ligar text := 'select app.fn_cambiar_datos_proveedor(%L, null, null, %L)';
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_agregar_contrato_material(null, '{"nombre":"Ortopédica Ficticia A"}',
    '{"numero":"LP-PRUEBA-1346-A","anio":2026,"vigente_desde":"2026-01-01","vigente_hasta":"2026-12-31"}', '[]');
  perform pg_temp.cuenta(pg_temp.u('f2'));
  perform app.fn_agregar_contrato_material(null, '{"nombre":"Ortopédica Ficticia B"}',
    '{"numero":"LP-PRUEBA-1346-B","anio":2026,"vigente_desde":"2026-01-01","vigente_hasta":"2026-12-31"}', '[]');

  -- Sin ligar: nada, y se dice por qué.
  perform pg_temp.como(pg_temp.u('da'));
  assert pg_temp.pista_de('select * from app.dia_del_proveedor()') = '42501:sin_empresa';

  -- La jefa la liga: queda en la ficha de la empresa y en la lista, con su nombre de Accesos intacto.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_cambiar_datos_proveedor(pg_temp.u('aa'), null, null, pg_temp.empresa('Ortopédica Ficticia A')::text);
  select * into d from app.proveedores_del_servicio();
  assert d.referencia = pg_temp.empresa('Ortopédica Ficticia A') and d.nombre = 'Proveedor Ficticio'
     and d.empresa_nombre = 'Como la escribieron en Accesos', d::text;
  select * into d from app.empresa_proveedora(pg_temp.empresa('Ortopédica Ficticia A'));
  assert d.personas::text like '%Proveedor Ficticio%', d::text;

  -- Entra: el día y la zona de SU hospital, no los de fábrica.
  perform pg_temp.como(pg_temp.u('da'));
  select * into d from app.dia_del_proveedor();
  assert d.zona = 'Pacific/Kiritimati' and d.hoy = (now() at time zone 'Pacific/Kiritimati')::date
     and d.tope = (d.hoy + interval '1 month')::date, d::text;
  assert app.solicitudes_del_proveedor() = '[]'::jsonb and app.proximos_por_programar() = '[]'::jsonb;

  -- La vecina: su jefe no liga a la persona de A; y ligada a una empresa de A, su proveedor no ve nada.
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert pg_temp.pista_de(format(v_ligar, pg_temp.u('aa'), pg_temp.empresa('Ortopédica Ficticia B'))) = '42501:';
  assert not exists (select from app.proveedores_del_servicio() x where x.personal_id = pg_temp.u('aa'));
  assert not exists (select from app.empresa_proveedora(pg_temp.empresa('Ortopédica Ficticia A')));
  perform app.fn_cambiar_datos_proveedor(pg_temp.u('ee'), null, null, pg_temp.empresa('Ortopédica Ficticia A')::text);
  perform pg_temp.como(pg_temp.u('de'));
  assert pg_temp.pista_de('select * from app.dia_del_proveedor()') = '42501:sin_empresa';
  perform pg_temp.cuenta(pg_temp.u('f2'));
  perform app.fn_cambiar_datos_proveedor(pg_temp.u('ee'), null, null, pg_temp.empresa('Ortopédica Ficticia B')::text);
  perform pg_temp.como(pg_temp.u('de'));
  select * into d from app.dia_del_proveedor();
  assert d.zona = 'America/Tijuana' and d.hoy = (now() at time zone 'America/Tijuana')::date, d::text;

  -- Desligarla: vuelve a no ver nada. Nadie más que un proveedor.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_cambiar_datos_proveedor(pg_temp.u('aa'), null, null, '');
  assert pg_temp.pista_de('select * from app.dia_del_proveedor()') = '42501:';
  perform pg_temp.como(pg_temp.u('da'));
  assert pg_temp.pista_de('select * from app.dia_del_proveedor()') = '42501:sin_empresa';
end $$;
reset role;
do $$
begin
  assert not has_function_privilege('anon', 'app.dia_del_proveedor()', 'EXECUTE');
end $$;
rollback;
