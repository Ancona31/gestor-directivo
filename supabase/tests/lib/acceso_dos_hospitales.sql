-- Para las pruebas de guardados de Acceso (1320–1323 y 1331–1333). Se carga con «\ir» dentro de la transacción de cada prueba.
-- Hospital A: Ana (titular), Beto (suplente vigente) y Caro (médica de base con cuenta, sin jefatura); Hospital B: Vera
-- (titular). Cada uno con dos residentes, un médico y guardias A, B y C. La protección queda apagada.
create function pg_temp.k(n text) returns uuid language sql immutable as $$ select md5('acceso-dos-' || n)::uuid $$;
create function pg_temp.soy(n text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', coalesce(pg_temp.k('c-' || n)::text, ''), true) $$;
create function pg_temp.proteger(p boolean) returns void language sql security definer
  set search_path = pg_catalog, public as $$ select app.proteger_guardados(id, 'acceso', p) from public.servicios
    where clave in ('dos-a', 'dos-b') $$;
create function pg_temp.falla(q text) returns jsonb language plpgsql as $$
declare s text; h text; d text; m text;
begin
  execute q;
  return null;
exception when others then
  get stacked diagnostics s = returned_sqlstate, h = pg_exception_hint, d = pg_exception_detail, m = message_text;
  return jsonb_build_object('codigo', s, 'pista', h, 'mensaje', m, 'detalle', case when d like '{%' then d::jsonb end);
end $$;
-- Lo que se ve de una fila sin pasar por el servicio de quien mira.
create function pg_temp.fila(t text, donde text) returns jsonb language plpgsql security definer
  set search_path = pg_catalog, public as $$
declare v jsonb;
begin
  execute format('select jsonb_agg(to_jsonb(x) order by to_jsonb(x) ->> ''id'') from %s x where %s', t, donde) into v;
  return coalesce(v, '[]');
end $$;
-- El residente Uno en su propio teléfono: tiene sesión, no jefatura.
create function pg_temp.telefono_de_residente() returns void language sql
  set search_path = pg_catalog, public, extensions as $$
  insert into auth.users (id, is_anonymous) values (pg_temp.k('c-res'), true);
  insert into privado.pines (personal_id, hash, version, pimienta_version)
    values (pg_temp.k('res-a1'), crypt(repeat('a', 64), gen_salt('bf', 4)), 2, 1);
  insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, compartida, origen, recordado)
    values (pg_temp.k('c-res'), pg_temp.k('sa'), pg_temp.k('ua'), 'personal', pg_temp.k('res-a1'), true, false, 'pin', false) $$;

insert into public.unidades (id, nombre) values (pg_temp.k('ua'), 'Hospital A'), (pg_temp.k('ub'), 'Hospital B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.k('sa'), pg_temp.k('ua'), 'Servicio A', 'dos-a'), (pg_temp.k('sb'), pg_temp.k('ub'), 'Servicio B', 'dos-b');
insert into public.configuracion_servicio (servicio_id, unidad_id) values
  (pg_temp.k('sa'), pg_temp.k('ua')), (pg_temp.k('sb'), pg_temp.k('ub'));
insert into auth.users (id, is_anonymous) select pg_temp.k('c-' || x), false from unnest(array['ana', 'beto', 'caro', 'vera']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
select pg_temp.k(x.id), pg_temp.k('u' || x.h), pg_temp.k('s' || x.h), x.tipo::public.tipo_personal, x.nombre,
       case when x.cuenta then pg_temp.k('c-' || x.id) end
  from (values ('ana', 'a', 'jefe', 'Ana Ficticia', true), ('beto', 'a', 'medico_base', 'Beto Ficticio', true),
               ('caro', 'a', 'medico_base', 'Caro Ficticia', true), ('vera', 'b', 'jefe', 'Vera Vecina', true),
               ('med-b', 'b', 'medico_base', 'Médico Vecino', false), ('res-a1', 'a', 'residente', 'Residente Uno', false),
               ('res-a2', 'a', 'residente', 'Residente Dos', false), ('res-b1', 'b', 'residente', 'Residente Vecino', false))
       x(id, h, tipo, nombre, cuenta);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
select p.id, p.unidad_id, p.servicio_id, (77100000 + row_number() over (order by p.id))::text from public.personal p
 where p.tipo = 'medico_base' and p.servicio_id in (pg_temp.k('sa'), pg_temp.k('sb'));
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
select p.id, p.unidad_id, p.servicio_id, 'R1' from public.personal p
 where p.tipo = 'residente' and p.servicio_id in (pg_temp.k('sa'), pg_temp.k('sb'));
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta)
  values (pg_temp.k('ua'), pg_temp.k('sa'), pg_temp.k('beto'), current_date - 2, current_date + 2);
insert into public.guardias (id, unidad_id, servicio_id, nombre)
select pg_temp.k('g-' || h || n), pg_temp.k('u' || h), pg_temp.k('s' || h), n
  from unnest(array['a', 'b']) h, unnest(array['A', 'B', 'C']) n;
grant execute on all functions in schema pg_temp to public;
