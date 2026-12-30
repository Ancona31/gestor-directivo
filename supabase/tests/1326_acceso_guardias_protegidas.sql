-- Pruebas de 1326: crear, renombrar, activar y la primera configuración de las guardias. Dos hospitales; interruptor
-- encendido y apagado; titular y suplente.
begin;
set constraints public.datos_propios deferred;

-- La respuesta de un guardado: «bien», o el código y la pista con que se rechazó. Lo que hay, quién y cuándo queda en choque.
create temp table choque (datos jsonb);
grant all on choque to public;
create function pg_temp.intento(consulta text) returns text language plpgsql as $$
declare v_pista text; v_detalle text;
begin
  delete from choque;
  execute consulta;
  return 'bien';
exception when others then
  get stacked diagnostics v_pista = pg_exception_hint, v_detalle = pg_exception_detail;
  if sqlstate = 'PT409' then insert into choque values (v_detalle::jsonb -> 'datos' -> 0); end if;
  return rtrim(sqlstate || ' ' || coalesce(v_pista, ''));
end $$;
create function pg_temp.como(usuario uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create function pg_temp.id(n text) returns uuid language sql immutable as $$
  select ('00000000-0000-0000-0000-00001326' || lpad(n, 4, '0'))::uuid $$;

-- Hospital A (servicio b1): Ana, titular (f1), y Beto, médico de base y su suplente (f2). Hospital B (b2): Vera (f3).
insert into public.unidades (id, nombre) values (pg_temp.id('a1'), 'Hospital ficticio A'), (pg_temp.id('a2'), 'Hospital ficticio B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.id('b1'), pg_temp.id('a1'), 'Ortopedia A', 'orto-1326'), (pg_temp.id('b2'), pg_temp.id('a2'), 'Ortopedia B', 'orto-1326');
insert into public.configuracion_servicio (servicio_id, unidad_id) values
  (pg_temp.id('b1'), pg_temp.id('a1')), (pg_temp.id('b2'), pg_temp.id('a2'));
insert into auth.users (id, is_anonymous) values (pg_temp.id('f1'), false), (pg_temp.id('f2'), false), (pg_temp.id('f3'), false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.id('e1'), pg_temp.id('a1'), pg_temp.id('b1'), 'jefe', 'Ana Ficticia', pg_temp.id('f1')),
  (pg_temp.id('e2'), pg_temp.id('a1'), pg_temp.id('b1'), 'medico_base', 'Beto Ficticio', pg_temp.id('f2')),
  (pg_temp.id('e3'), pg_temp.id('a2'), pg_temp.id('b2'), 'jefe', 'Vera Ficticia', pg_temp.id('f3'));
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values (pg_temp.id('e2'), pg_temp.id('a1'), pg_temp.id('b1'), '13260002');
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta) values
  (pg_temp.id('a1'), pg_temp.id('b1'), pg_temp.id('e2'), current_date - 2, current_date + 2);
create function pg_temp.g(n text, s text default 'b1') returns uuid language sql as $$
  select id from public.guardias where servicio_id = pg_temp.id(s) and nombre = n $$;
create function pg_temp.l(t text, s text default 'b1') returns uuid[] language sql as $$
  select array_agg(pg_temp.g(x, s) order by i) from regexp_split_to_table(t, '') with ordinality r(x, i) $$;
-- La rotación vigente, empezando por la guardia menor: 'ABC'.
create function pg_temp.rotacion(s text default 'b1') returns text language sql security definer as $$
  with o as (select g.nombre, u.i from unnest(app.orden_vigente(pg_temp.id(s))) with ordinality u(id, i)
               join public.guardias g on g.id = u.id),
       p as (select i from o order by nombre limit 1)
  select coalesce(string_agg(nombre, '' order by (i < (select i from p)), i), '') from o $$;
create function pg_temp.hoy(s text default 'b1') returns text language sql security definer as $$
  select nombre from app.guardia_del_dia(pg_temp.id(s), app.dia_de_guardia(now())) $$;
-- Lo que ve la pantalla para el arranque.
create function pg_temp.vista(s text default 'b1') returns jsonb language sql security definer as $$
  select jsonb_build_object('rotacion', jsonb_build_object('ancla', coalesce(r.ancla, r.desde), 'orden', r.orden))
    from app.rotacion_vigente(pg_temp.id(s)) r $$;
create function pg_temp.ordenar(nuevo text, visto text default null, clave uuid default null, s text default 'b1') returns text
language sql as $$
  select pg_temp.intento(format('select app.fn_ordenar_rotacion(%L::uuid[], %L::jsonb, %L::uuid)', pg_temp.l(nuevo, s),
    case when visto is not null then jsonb_build_object('orden', pg_temp.l(visto, s)) end, clave)) $$;
create function pg_temp.fijar(nuevo text, visto jsonb default null, clave uuid default null, s text default 'b1') returns text
language sql as $$
  select pg_temp.intento(format('select app.fn_fijar_rotacion(app.dia_de_guardia(now()), %L::uuid[], %L::jsonb, %L::uuid)',
    pg_temp.l(nuevo, s), visto, clave)) $$;
create function pg_temp.ana() returns void language sql as $$ select pg_temp.como(pg_temp.id('f1')) $$;
create function pg_temp.beto() returns void language sql as $$ select pg_temp.como(pg_temp.id('f2')) $$;
create function pg_temp.vera() returns void language sql as $$ select pg_temp.como(pg_temp.id('f3')) $$;
grant execute on all functions in schema pg_temp to public;

create function pg_temp.huella_b() returns text language sql security definer as $$
  select md5(concat((select string_agg(g::text, ',' order by id) from public.guardias g where servicio_id = pg_temp.id('b2')),
                    (select string_agg(r::text, ',' order by id) from public.guardia_rotaciones r where servicio_id = pg_temp.id('b2')))) $$;
grant execute on function pg_temp.huella_b() to public;
create temp table antes (h text);
grant all on antes to public;

create function pg_temp.renombrar(g text, nuevo text, visto text default null, clave uuid default null) returns text language sql as $$
  select pg_temp.intento(format('select app.fn_guardia_renombrar(%L, %L, %L::jsonb, %L::uuid)', pg_temp.g(g), nuevo,
    case when visto is not null then jsonb_build_object('nombre', visto) end, clave)) $$;
create function pg_temp.activar(g text, activa boolean, visto boolean default null, clave uuid default null) returns text language sql as $$
  select pg_temp.intento(format('select app.fn_guardia_activa(%L, %L, %L::jsonb, %L::uuid)', pg_temp.g(g), activa,
    case when visto is not null then jsonb_build_object('activa', visto) end, clave)) $$;
create function pg_temp.iniciar(nombres text, visto text default null, clave uuid default null) returns text language sql as $$
  select pg_temp.intento(format('select app.fn_guardias_iniciar(%L::text[], %L::jsonb, %L::uuid)', string_to_array(nombres, null),
    case when visto is not null then jsonb_build_object('guardias', string_to_array(visto, null)) end, clave)) $$;
create function pg_temp.activas(s text default 'b1') returns text language sql as $$
  select coalesce(string_agg(nombre, '' order by nombre), '') from public.guardias where servicio_id = pg_temp.id(s) and activa $$;
grant execute on all functions in schema pg_temp to public;

-- ── Apagado: como antes; la clave sí cuenta ──────────────────────────────────
set local role authenticated;
do $$
declare v_id uuid;
begin
  perform pg_temp.vera();
  assert pg_temp.iniciar('ABC', '') = 'bien' and pg_temp.rotacion('b2') = 'ABC';
  v_id := app.fn_guardia_crear('X', pg_temp.id('c1'));
  assert app.fn_guardia_crear('X', pg_temp.id('c1')) = v_id, 'repetir contesta la misma guardia';
  assert pg_temp.activas('b2') = 'ABCX' and pg_temp.rotacion('b2') = 'ABCX';
  assert pg_temp.intento($q$select app.fn_guardia_crear('x')$q$) = '23505', 'otra con el mismo nombre no';
  assert pg_temp.intento(format('select app.fn_guardia_renombrar(%L, %L, %L)', v_id, 'Y', '{"nombre": "Z"}')) = 'bien', 'apagado: gana lo último';
  assert pg_temp.intento(format('select app.fn_guardia_renombrar(%L, %L, %L)', v_id, 'Y', '{}')) = '22023 falta_visto';
end $$;
reset role;

-- ── Encendido solo en A ──────────────────────────────────────────────────────
select app.proteger_guardados(pg_temp.id('b1'), 'acceso', true);
insert into antes values (pg_temp.huella_b());
create temp table de_b as select pg_temp.g('A', 'b2') g;
grant select on de_b to public;
set local role authenticated;
do $$
declare c jsonb; v_id uuid; v_ids uuid[];
begin
  -- Primera configuración de los dos: la segunda, distinta, choca; igual, ya quedó.
  perform pg_temp.ana();
  v_ids := app.fn_guardias_iniciar(array['A', 'B', 'C', 'D'], '{"guardias": []}', pg_temp.id('c1'));
  assert app.fn_guardias_iniciar(array['A', 'B', 'C', 'D'], '{"guardias": []}', pg_temp.id('c1')) = v_ids, 'repetida';
  perform pg_temp.beto();
  assert pg_temp.iniciar('ABC', '') = 'PT409 dato_cambio' and pg_temp.activas() = 'ABCD' and pg_temp.rotacion() = 'ABCD';
  select datos into c from choque;
  assert c ->> 'dato' = 'guardias' and c -> 'ahora' = '["A", "B", "C", "D"]' and c #>> '{por,nombre}' = 'Ana Ficticia', c::text;
  assert pg_temp.iniciar('ABCD', '') = 'bien';
  -- «Poner lo mío»: quedan las elegidas y ninguna activa fuera de la rotación.
  assert pg_temp.iniciar('ABC', 'ABCD') = 'bien' and pg_temp.activas() = 'ABC' and pg_temp.rotacion() = 'ABC';
  assert exists (select from public.guardias where id = pg_temp.g('D')), 'nada se borra';
  -- Repetir la primera, con su clave, enseña lo que hay ahora y no la rehace (1385).
  perform pg_temp.ana();
  assert pg_temp.intento($q$select app.fn_guardias_iniciar(array['A', 'B', 'C', 'D'], '{"guardias": []}', pg_temp.id('c1'))$q$)
         = 'PT409 dato_cambio' and pg_temp.activas() = 'ABC';

  -- Crear: solo agrega; repetir con la clave no duplica.
  v_id := app.fn_guardia_crear(' E ', pg_temp.id('c2'));
  perform pg_temp.ana();
  assert app.fn_guardia_crear(' E ', pg_temp.id('c2')) = v_id and pg_temp.rotacion() = 'ABCE';
  assert pg_temp.intento(format('select app.fn_guardia_crear(%L, %L)', 'F', pg_temp.id('c2'))) = '22023 clave_usada';
  perform pg_temp.beto();
  assert pg_temp.intento(format('select app.fn_guardia_crear(%L, %L)', ' E ', pg_temp.id('c2'))) = '22023 clave_usada', 'la clave es de quien la mandó';

  -- Renombrar: el segundo choca con quién y cuándo; igual, no.
  assert pg_temp.renombrar('E', 'E1', 'E') = 'bien';
  perform pg_temp.ana();
  assert pg_temp.renombrar('E1', 'E2', 'E') = 'PT409 dato_cambio';
  select datos into c from choque;
  assert c ->> 'dato' = 'nombre' and c ->> 'ahora' = 'E1' and c #>> '{por,nombre}' = 'Beto Ficticio'
     and (c ->> 'en')::timestamptz > now() - interval '1 minute', c::text;
  assert pg_temp.renombrar('E1', ' E1 ', 'E') = 'bien' and pg_temp.renombrar('E1', 'E2', 'E1') = 'bien';
  -- Deshacer de Beto, cuando Ana ya lo cambió.
  perform pg_temp.beto();
  assert pg_temp.renombrar('E2', 'E', 'E1') = 'PT409 dato_cambio' and pg_temp.g('E2') is not null;
  assert pg_temp.renombrar('E2', 'E') = 'bien', 'sin lo visto se guarda como antes';

  -- Activar y desactivar: si ya está así, ya quedó; repetir con la clave no pisa lo que siguió: choca (1385).
  assert pg_temp.activar('B', false, true, pg_temp.id('c3')) = 'bien' and pg_temp.rotacion() = 'ACE';
  perform pg_temp.ana();
  assert pg_temp.activar('B', false, true) = 'bien' and pg_temp.rotacion() = 'ACE';
  assert pg_temp.activar('B', true, false) = 'bien' and pg_temp.rotacion() = 'ACEB', pg_temp.rotacion();
  perform pg_temp.beto();
  assert pg_temp.activar('B', false, true, pg_temp.id('c3')) = 'PT409 dato_cambio' and pg_temp.rotacion() = 'ACEB';

  -- Las guardias de B no existen para A.
  assert pg_temp.intento($q$select app.fn_guardia_renombrar((select g from de_b), 'Z', '{"nombre": "A"}')$q$) = 'P0002';
  assert pg_temp.intento($q$select app.fn_guardia_activa((select g from de_b), false, '{"activa": true}')$q$) = 'P0002';
  -- La clave de otra unidad no se ve: en B la misma clave es nueva.
  perform pg_temp.como(null);
  assert pg_temp.intento($q$select app.fn_guardia_crear('Z')$q$) = '42501' and pg_temp.iniciar('AB', '') = '42501';
end $$;
reset role;
do $$ begin assert (select h from antes) = pg_temp.huella_b(), 'B intacto'; end $$;
set local role authenticated;
do $$
begin
  perform pg_temp.vera();
  assert app.fn_guardia_crear('E', pg_temp.id('c2')) = pg_temp.g('E', 'b2'), 'la misma clave en otro servicio es otra';
end $$;
reset role;
do $$ begin assert pg_temp.rotacion() = 'ACEB', 'A sigue igual'; end $$;
rollback;
