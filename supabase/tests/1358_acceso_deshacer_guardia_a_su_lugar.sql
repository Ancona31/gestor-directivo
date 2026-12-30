-- Pruebas de 1358: «Deshacer» una guardia desactivada la regresa a su lugar en la rotación. Dos hospitales; interruptor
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
  (pg_temp.id('b1'), pg_temp.id('a1'), 'Ortopedia A', 'orto-1358'), (pg_temp.id('b2'), pg_temp.id('a2'), 'Ortopedia B', 'orto-1358');
insert into public.configuracion_servicio (servicio_id, unidad_id) values
  (pg_temp.id('b1'), pg_temp.id('a1')), (pg_temp.id('b2'), pg_temp.id('a2'));
insert into auth.users (id, is_anonymous) values (pg_temp.id('f1'), false), (pg_temp.id('f2'), false), (pg_temp.id('f3'), false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.id('e1'), pg_temp.id('a1'), pg_temp.id('b1'), 'jefe', 'Ana Ficticia', pg_temp.id('f1')),
  (pg_temp.id('e2'), pg_temp.id('a1'), pg_temp.id('b1'), 'medico_base', 'Beto Ficticio', pg_temp.id('f2')),
  (pg_temp.id('e3'), pg_temp.id('a2'), pg_temp.id('b2'), 'jefe', 'Vera Ficticia', pg_temp.id('f3'));
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values (pg_temp.id('e2'), pg_temp.id('a1'), pg_temp.id('b1'), '13580002');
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
-- Desactiva o reactiva; con a_su_lugar es «Deshacer». Contesta si cambió algo.
create function pg_temp.activa(g text, activa boolean, a_su_lugar boolean default false, clave text default null, s text default 'b1')
returns boolean language sql as $$
  select (app.fn_guardia_activa(pg_temp.g(g, s), activa, jsonb_build_object('activa', not activa), pg_temp.id(clave), a_su_lugar)
          ->> 'cambio')::boolean $$;
grant execute on function pg_temp.activa(text, boolean, boolean, text, text) to public;

-- Lo mismo con el interruptor apagado (b2, Vera) y encendido (b1, Ana).
select app.proteger_guardados(pg_temp.id('b1'), 'acceso', true);
set local role authenticated;
do $$
declare v_dias text; s text; q text;
begin
  foreach s in array '{b2,b1}'::text[] loop
    if s = 'b2' then perform pg_temp.vera(); else perform pg_temp.ana(); end if;
    perform app.fn_guardias_iniciar('{A,B,C,D}', '{"guardias": []}');
    v_dias := pg_temp.siguen(s);
    assert v_dias = 'BCDABC', v_dias;
    -- Cada una sale y vuelve a su lugar, también la de hoy; los días quedan como estaban.
    foreach q in array '{A,B,C,D}'::text[] loop
      assert pg_temp.activa(q, false, false, null, s);
      assert pg_temp.rotacion(s) = replace('ABCD', q, '') and position(q in pg_temp.siguen(s)) = 0;
      assert pg_temp.activa(q, true, true, null, s);
      assert pg_temp.rotacion(s) = 'ABCD' and pg_temp.siguen(s) = v_dias, format('%s: %s %s', q, pg_temp.rotacion(s), pg_temp.siguen(s));
    end loop;
    -- «Reactivar» no pide el lugar: entra al final.
    perform pg_temp.activa('B', false, false, null, s);
    perform pg_temp.activa('B', true, false, null, s);
    assert pg_temp.rotacion(s) = 'ACDB', pg_temp.rotacion(s);
    perform app.fn_ordenar_rotacion(pg_temp.l('ABCD', s));
  end loop;
end $$;

-- Dos personas desactivan distintas guardias y deshacen en cualquier orden; también la misma.
do $$
declare v text; q text;
begin
  foreach v in array '{BC,CB,CD,DC,DA,AD,BD,AC}'::text[] loop
    foreach q in array array[v, reverse(v)] loop
      perform pg_temp.beto();
      perform pg_temp.activa(left(v, 1), false);
      perform pg_temp.ana();
      perform pg_temp.activa(right(v, 1), false);
      perform pg_temp.activa(left(q, 1), true, true);
      perform pg_temp.beto();
      perform pg_temp.activa(right(q, 1), true, true);
      assert pg_temp.rotacion() = 'ABCD', format('salen %s, vuelven %s: %s', v, q, pg_temp.rotacion());
    end loop;
  end loop;
  -- La misma: la segunda no cambia nada, y deshacer una u otra vez la deja en su lugar.
  assert pg_temp.activa('B', false);
  perform pg_temp.ana();
  assert not pg_temp.activa('B', false);
  assert pg_temp.activa('B', true, true);
  perform pg_temp.beto();
  assert not pg_temp.activa('B', true, true);
  assert pg_temp.rotacion() = 'ABCD', pg_temp.rotacion();
end $$;

-- «Reactivar» una que ya estaba fuera la lleva al final, y no se lleva con ella a la que otra persona deshace.
do $$
begin
  perform pg_temp.ana();
  perform pg_temp.activa('B', false);
  perform pg_temp.beto();
  perform pg_temp.activa('C', false);
  perform pg_temp.ana();
  perform pg_temp.activa('B', true);
  perform pg_temp.beto();
  perform pg_temp.activa('C', true, true);
  assert pg_temp.rotacion() = 'ACDB', pg_temp.rotacion();
  perform app.fn_ordenar_rotacion(pg_temp.l('ABCD'));
end $$;

-- Con más guardias y muchas salidas y regresos revueltos, nunca se voltea nada.
do $$
declare q text; v_fuera text := '';
begin
  perform pg_temp.vera();
  perform app.fn_guardia_crear('E'), app.fn_guardia_crear('F');
  perform setseed(0.1358);
  for i in 1..300 loop
    q := substr('ABCDEF', 1 + floor(random() * 6)::integer, 1);
    if position(q in v_fuera) > 0 then
      assert pg_temp.activa(q, true, true, null, 'b2');
      v_fuera := replace(v_fuera, q, '');
    elsif length(v_fuera) < 5 then
      assert pg_temp.activa(q, false, false, null, 'b2');
      v_fuera := v_fuera || q;
    end if;
    assert pg_temp.rotacion('b2') = translate('ABCDEF', v_fuera, ''), format('paso %s, sin %s: %s', i, v_fuera, pg_temp.rotacion('b2'));
  end loop;
end $$;

-- Si otra persona movió la rotación, lo suyo se queda.
do $$
begin
  perform pg_temp.ana();
  perform pg_temp.activa('B', false, false, 'c1');
  perform pg_temp.beto();
  perform app.fn_guardia_crear('E');
  perform app.fn_ordenar_rotacion(pg_temp.l('ADCE'));
  perform pg_temp.ana();
  perform pg_temp.activa('B', true, true, 'c2');
  assert pg_temp.rotacion() = 'ABDCE', pg_temp.rotacion();
  -- Repetir con la misma clave lo que ya no está, choca (1385); si sigue, contesta lo mismo. Ninguna la vuelve a mover.
  begin
    perform pg_temp.activa('B', false, false, 'c1');
    assert false, 'debió chocar';
  exception when sqlstate 'PT409' then null;
  end;
  assert pg_temp.rotacion() = 'ABDCE';
  perform app.fn_ordenar_rotacion(pg_temp.l('ADBCE'));
  assert pg_temp.activa('B', true, true, 'c2') and pg_temp.rotacion() = 'ADBCE', pg_temp.rotacion();

  -- Si otra persona ya la reactivó, se queda donde está.
  perform pg_temp.activa('B', false);
  perform pg_temp.beto();
  perform pg_temp.activa('B', true);
  perform pg_temp.ana();
  assert not pg_temp.activa('B', true, true);
  assert pg_temp.rotacion() = 'ADCEB', pg_temp.rotacion();
end $$;
reset role;

-- Lo desactivado antes de 1358 no trae lugar: vuelve al final. Y una guardia de otro hospital no se toca.
create temp table de_b as select pg_temp.g('A', 'b2') g;
insert into antes values (pg_temp.huella_b());
grant select on de_b to public;
set local role authenticated;
do $$ begin
  perform pg_temp.ana();
  perform pg_temp.activa('D', false);
end $$;
reset role;
update public.guardias set salio_de = null where id = pg_temp.g('D');
set local role authenticated;
do $$
begin
  perform pg_temp.activa('D', true, true);
  assert pg_temp.rotacion() = 'ACEBD', pg_temp.rotacion();
  assert pg_temp.intento($q$select app.fn_guardia_activa((select g from de_b), false, '{"activa": true}')$q$) = 'P0002';
  assert pg_temp.intento($q$select app.fn_guardia_activa((select g from de_b), true, '{"activa": false}', null, true)$q$) = 'P0002';
  assert pg_temp.intento($q$select app.orden_con_su_lugar('{}', gen_random_uuid(), '{}')$q$) = '42501';
  assert pg_temp.intento($q$select app.orden_con_las_de_fuera(gen_random_uuid(), '{}')$q$) = '42501';
  assert pg_temp.intento($q$update public.guardias set salio_de = null$q$) like '42501%'; -- Supabase le agrega un consejo
  perform pg_temp.como(null);
  assert pg_temp.intento($q$select app.fn_guardia_activa((select g from de_b), true)$q$) = '42501';
end $$;
reset role;
do $$ begin assert (select h from antes) = pg_temp.huella_b(), 'B intacto'; end $$;
rollback;
