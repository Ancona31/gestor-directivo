-- Pruebas de 1350: «Deshacer» una guardia desactivada la regresa a su lugar en la rotación. Dos hospitales; interruptor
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
  select ('00000000-0000-0000-0000-00001350' || lpad(n, 4, '0'))::uuid $$;

-- Hospital A (servicio b1): Ana, titular (f1), y Beto, médico de base y su suplente (f2). Hospital B (b2): Vera (f3).
insert into public.unidades (id, nombre) values (pg_temp.id('a1'), 'Hospital ficticio A'), (pg_temp.id('a2'), 'Hospital ficticio B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.id('b1'), pg_temp.id('a1'), 'Ortopedia A', 'orto-1350'), (pg_temp.id('b2'), pg_temp.id('a2'), 'Ortopedia B', 'orto-1350');
insert into public.configuracion_servicio (servicio_id, unidad_id) values
  (pg_temp.id('b1'), pg_temp.id('a1')), (pg_temp.id('b2'), pg_temp.id('a2'));
insert into auth.users (id, is_anonymous) values (pg_temp.id('f1'), false), (pg_temp.id('f2'), false), (pg_temp.id('f3'), false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.id('e1'), pg_temp.id('a1'), pg_temp.id('b1'), 'jefe', 'Ana Ficticia', pg_temp.id('f1')),
  (pg_temp.id('e2'), pg_temp.id('a1'), pg_temp.id('b1'), 'medico_base', 'Beto Ficticio', pg_temp.id('f2')),
  (pg_temp.id('e3'), pg_temp.id('a2'), pg_temp.id('b2'), 'jefe', 'Vera Ficticia', pg_temp.id('f3'));
insert into public.medicos_base (personal_id, unidad_id, servicio_id) values (pg_temp.id('e2'), pg_temp.id('a1'), pg_temp.id('b1'));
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

-- Quién cubre los próximos seis días, sin hoy.
create function pg_temp.siguen(s text default 'b1') returns text language sql security definer as $$
  select string_agg((select nombre from app.guardia_del_dia(pg_temp.id(s), app.dia_de_guardia(now()) + n)), '' order by n)
    from generate_series(1, 6) n $$;
grant execute on function pg_temp.siguen(text) to public;
create function pg_temp.activa(g text, activa boolean, clave text default null, antes uuid[] default null, s text default 'b1')
returns uuid[] language sql as $$
  select array(select jsonb_array_elements_text(app.fn_guardia_activa(pg_temp.g(g, s), activa,
    jsonb_build_object('activa', not activa), pg_temp.id(clave), antes) -> 'antes'))::uuid[] $$;
grant execute on function pg_temp.activa(text, boolean, text, uuid[], text) to public;

-- Lo mismo con el interruptor apagado (b2, Vera) y encendido (b1, Ana).
select app.proteger_guardados(pg_temp.id('b1'), 'acceso', true);
set local role authenticated;
do $$
declare v uuid[]; v_dias text; s text; q text;
begin
  foreach s in array '{b2,b1}'::text[] loop
    if s = 'b2' then perform pg_temp.vera(); else perform pg_temp.ana(); end if;
    perform app.fn_guardias_iniciar('{A,B,C,D}', '{"guardias": []}');
    v_dias := pg_temp.siguen(s);
    assert v_dias = 'BCDABC', v_dias;
    -- Cada una sale y vuelve a su lugar, también la de hoy; los días quedan como estaban.
    foreach q in array '{A,B,C,D}'::text[] loop
      v := pg_temp.activa(q, false, null, null, s);
      assert pg_temp.rotacion(s) = replace('ABCD', q, '') and position(q in pg_temp.siguen(s)) = 0;
      perform pg_temp.activa(q, true, null, v, s);
      assert pg_temp.rotacion(s) = 'ABCD' and pg_temp.siguen(s) = v_dias, format('%s: %s %s', q, pg_temp.rotacion(s), pg_temp.siguen(s));
    end loop;
    -- «Reactivar» no trae el lugar: entra al final.
    perform pg_temp.activa('B', false, null, null, s);
    perform pg_temp.activa('B', true, null, null, s);
    assert pg_temp.rotacion(s) = 'ACDB', pg_temp.rotacion(s);
    perform app.fn_ordenar_rotacion(pg_temp.l('ABCD', s));
  end loop;
end $$;

-- Encendido, con otra persona de por medio: lo suyo se queda.
do $$
declare v uuid[]; v2 uuid[];
begin
  -- Beto también quitó la que iba antes: queda detrás de la anterior.
  perform pg_temp.ana();
  v := pg_temp.activa('C', false);
  perform pg_temp.beto();
  v2 := pg_temp.activa('B', false);
  perform pg_temp.ana();
  perform pg_temp.activa('C', true, null, v);
  assert pg_temp.rotacion() = 'ACD', pg_temp.rotacion();
  perform pg_temp.beto();
  perform pg_temp.activa('B', true, null, v2);
  assert pg_temp.rotacion() = 'ABCD', pg_temp.rotacion();

  -- Beto movió el orden y agregó otra: la guardia vuelve detrás de la que iba antes que ella, y lo de Beto sigue.
  perform pg_temp.ana();
  v := pg_temp.activa('B', false, 'c1');
  perform pg_temp.beto();
  perform app.fn_guardia_crear('E');
  perform app.fn_ordenar_rotacion(pg_temp.l('ADCE'));
  perform pg_temp.ana();
  perform pg_temp.activa('B', true, 'c2', v);
  assert pg_temp.rotacion() = 'ABDCE', pg_temp.rotacion();
  -- Repetir con la misma clave contesta lo mismo y no la vuelve a mover.
  assert pg_temp.activa('B', false, 'c1') = v and pg_temp.rotacion() = 'ABDCE';
  perform app.fn_ordenar_rotacion(pg_temp.l('ADBCE'));
  perform pg_temp.activa('B', true, 'c2', v);
  assert pg_temp.rotacion() = 'ADBCE', pg_temp.rotacion();

  -- Si otra persona ya la reactivó, se queda donde está.
  v := pg_temp.activa('B', false);
  perform pg_temp.beto();
  perform pg_temp.activa('B', true);
  perform pg_temp.ana();
  perform pg_temp.activa('B', true, null, v);
  assert pg_temp.rotacion() = 'ADCEB', pg_temp.rotacion();
end $$;
reset role;

-- La lista que llega solo dice el lugar: no mete guardias de otro hospital ni las que ya salieron.
create temp table de_b as select pg_temp.l('ABCD', 'b2') o, pg_temp.g('A', 'b2') g;
insert into antes values (pg_temp.huella_b());
grant select on de_b to public;
set local role authenticated;
do $$
declare v uuid[];
begin
  perform pg_temp.ana();
  perform pg_temp.activa('D', false);
  v := pg_temp.activa('E', false);
  assert v = array_remove(v, pg_temp.g('D')), 'lo que contesta es la rotación de ese momento';
  perform pg_temp.activa('E', true, null, (select o from de_b) || pg_temp.g('D') || pg_temp.g('E'));
  assert pg_temp.rotacion() = 'ACBE', pg_temp.rotacion();
  assert pg_temp.intento($q$select app.fn_guardia_activa((select g from de_b), false, '{"activa": true}')$q$) = 'P0002';
  assert pg_temp.intento($q$select app.fn_guardia_activa((select g from de_b), true, '{"activa": false}', null, (select o from de_b))$q$) = 'P0002';
  assert pg_temp.intento($q$select app.orden_con_su_lugar('{}', gen_random_uuid(), '{}')$q$) = '42501';
  perform pg_temp.como(null);
  assert pg_temp.intento($q$select app.fn_guardia_activa((select g from de_b), true)$q$) = '42501';
end $$;
reset role;
do $$ begin assert (select h from antes) = pg_temp.huella_b(), 'B intacto'; end $$;
rollback;
