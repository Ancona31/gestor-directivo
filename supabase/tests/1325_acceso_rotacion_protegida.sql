-- Pruebas de 1325: el orden de la rotación y su arranque guardan con lo que se vio. Dos hospitales; interruptor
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
  select ('00000000-0000-0000-0000-00001325' || lpad(n, 4, '0'))::uuid $$;

-- Hospital A (servicio b1): Ana, titular (f1), y Beto, médico de base y su suplente (f2). Hospital B (b2): Vera (f3).
insert into public.unidades (id, nombre) values (pg_temp.id('a1'), 'Hospital ficticio A'), (pg_temp.id('a2'), 'Hospital ficticio B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.id('b1'), pg_temp.id('a1'), 'Ortopedia A', 'orto-1325'), (pg_temp.id('b2'), pg_temp.id('a2'), 'Ortopedia B', 'orto-1325');
insert into public.configuracion_servicio (servicio_id, unidad_id) values
  (pg_temp.id('b1'), pg_temp.id('a1')), (pg_temp.id('b2'), pg_temp.id('a2'));
insert into auth.users (id, is_anonymous) values (pg_temp.id('f1'), false), (pg_temp.id('f2'), false), (pg_temp.id('f3'), false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.id('e1'), pg_temp.id('a1'), pg_temp.id('b1'), 'jefe', 'Ana Ficticia', pg_temp.id('f1')),
  (pg_temp.id('e2'), pg_temp.id('a1'), pg_temp.id('b1'), 'medico_base', 'Beto Ficticio', pg_temp.id('f2')),
  (pg_temp.id('e3'), pg_temp.id('a2'), pg_temp.id('b2'), 'jefe', 'Vera Ficticia', pg_temp.id('f3'));
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values (pg_temp.id('e2'), pg_temp.id('a1'), pg_temp.id('b1'), '13250002');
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

-- ── Apagado: gana lo último, como antes ──────────────────────────────────────
set local role authenticated;
do $$
declare v jsonb;
begin
  perform pg_temp.vera();
  perform app.fn_guardias_iniciar(array['A', 'B', 'C']);
  perform pg_temp.ana();
  perform app.fn_guardias_iniciar(array['A', 'B', 'C', 'D']);
  assert pg_temp.ordenar('ACBD', 'ABCD') = 'bien';
  perform pg_temp.beto();
  assert pg_temp.ordenar('ADCB', 'ABCD') = 'bien' and pg_temp.rotacion() = 'ADCB', 'apagado: queda lo último';
  v := pg_temp.vista();
  assert pg_temp.fijar('BCDA', v) = 'bien' and pg_temp.fijar('CDAB', v) = 'bien' and pg_temp.hoy() = 'C';
  -- La clave sí cuenta.
  assert pg_temp.ordenar('ACBD', null, pg_temp.id('c1')) = 'bien' and pg_temp.ordenar('ABCD') = 'bien';
  assert pg_temp.ordenar('ACBD', null, pg_temp.id('c1')) = 'PT409 dato_cambio' and pg_temp.rotacion() = 'ABCD', 'repetido: choca (1385)';
  assert pg_temp.intento($q$select app.fn_ordenar_rotacion(pg_temp.l('ABCD'), '{}')$q$) = '22023 falta_visto';
  assert pg_temp.intento($q$select app.fn_fijar_rotacion(current_date, pg_temp.l('ABCD'), '{}')$q$) = '22023 falta_visto';
end $$;
reset role;

-- ── Encendido solo en A ──────────────────────────────────────────────────────
select app.proteger_guardados(pg_temp.id('b1'), 'acceso', true);
insert into antes values (pg_temp.huella_b());
set local role authenticated;
do $$
declare v jsonb; c jsonb; v_id uuid;
begin
  perform pg_temp.ana();
  assert pg_temp.fijar('ABCD') = 'bien' and pg_temp.hoy() = 'A', 'sin lo visto se guarda como antes';
  -- Ana crea otra; Beto, que no la veía, ordena: las dos cosas quedan.
  perform app.fn_guardia_crear('E');
  perform pg_temp.beto();
  assert pg_temp.ordenar('ACBD', 'ABCD') = 'bien' and pg_temp.rotacion() = 'ACBDE', pg_temp.rotacion();
  assert pg_temp.hoy() = 'A', 'hoy no cambia';
  -- Ana ordena distinto sobre lo que veía: choca, con quién y cuándo.
  perform pg_temp.ana();
  assert pg_temp.ordenar('ABDCE', 'ABCDE') = 'PT409 dato_cambio' and pg_temp.rotacion() = 'ACBDE';
  select datos into c from choque;
  assert c ->> 'dato' = 'orden' and jsonb_array_length(c -> 'ahora') = 5 and c #>> '{por,nombre}' = 'Beto Ficticio'
     and (c ->> 'en')::timestamptz > now() - interval '1 minute', c::text;
  -- Lo mismo que hay, aunque la lista empiece en otra, no choca.
  assert pg_temp.ordenar('BDEAC', 'ABCDE') = 'bien' and pg_temp.rotacion() = 'ACBDE';
  -- «Poner lo mío».
  assert pg_temp.ordenar('ABDCE', 'ACBDE') = 'bien' and pg_temp.rotacion() = 'ABDCE';
  -- Quien ya salió no vuelve, y ordenar nunca saca a nadie.
  perform app.fn_guardia_activa(pg_temp.g('E'), false);
  assert pg_temp.ordenar('ADBCE', 'ABDCE') = 'bien' and pg_temp.rotacion() = 'ADBC', pg_temp.rotacion();
  assert pg_temp.ordenar('ABD', 'ADBC') = 'bien' and pg_temp.rotacion() = 'ABDC', pg_temp.rotacion();

  -- Contesta el orden que quedó, también al repetir con la clave.
  assert app.fn_ordenar_rotacion(pg_temp.l('ABD'), jsonb_build_object('orden', pg_temp.l('ABD')), pg_temp.id('c4')) @> pg_temp.l('ABCD');
  assert app.fn_ordenar_rotacion(pg_temp.l('ABD'), jsonb_build_object('orden', pg_temp.l('ABD')), pg_temp.id('c4')) @> pg_temp.l('ABCD');

  -- El arranque: igual que lo visto, guarda; si otra persona cambió la rotación, choca.
  v := pg_temp.vista();
  assert pg_temp.fijar('BDCA', v) = 'bien' and pg_temp.hoy() = 'B';
  perform pg_temp.beto();
  assert pg_temp.fijar('CABD', v) = 'PT409 dato_cambio' and pg_temp.hoy() = 'B';
  select datos into c from choque;
  assert c ->> 'dato' = 'rotacion' and c #>> '{ahora,ancla}' = app.dia_de_guardia(now())::text
     and c #> '{ahora,orden}' = to_jsonb(pg_temp.l('BDCA')) and c #>> '{por,nombre}' = 'Ana Ficticia', c::text;
  assert pg_temp.fijar('BDCA', v) = 'bien', 'lo mismo que ya está no choca';
  v := pg_temp.vista();
  perform pg_temp.ana();
  perform app.fn_guardia_crear('F');
  perform pg_temp.beto();
  assert pg_temp.fijar('CABD', v) = 'PT409 dato_cambio' and position('F' in pg_temp.rotacion()) > 0, 'la nueva sigue en la rotación';
  assert pg_temp.fijar('CAFBD', pg_temp.vista(), pg_temp.id('c2')) = 'bien' and pg_temp.hoy() = 'C';
  -- Repetir con la clave contesta el mismo renglón sin volver a fijar; si otra persona la cambió, choca (1385).
  v_id := app.fn_fijar_rotacion(app.dia_de_guardia(now()), pg_temp.l('AFBDC'), null, pg_temp.id('c3'));
  assert app.fn_fijar_rotacion(app.dia_de_guardia(now()), pg_temp.l('AFBDC'), null, pg_temp.id('c3')) = v_id and pg_temp.hoy() = 'A';
  assert pg_temp.fijar('CAFBD') = 'bien';
  assert pg_temp.fijar('AFBDC', null, pg_temp.id('c3')) = 'PT409 dato_cambio' and pg_temp.hoy() = 'C';

  -- La vecina no ordena ni fija con guardias ajenas.
  perform pg_temp.vera();
  assert pg_temp.intento(format('select app.fn_ordenar_rotacion(%L::uuid[], %L)', (select array[(c -> 'ahora' -> 'orden' ->> 0)::uuid]),
    '{"orden": []}')) = '22023';
  assert pg_temp.intento(format('select app.fn_fijar_rotacion(current_date, %L::uuid[], %L)',
    (select array[(c -> 'ahora' -> 'orden' ->> 0)::uuid]), '{"rotacion": null}')) = '22023';
end $$;
reset role;
select app.proteger_guardados(pg_temp.id('b2'), 'acceso', true);
do $$ begin assert (select h from antes) = pg_temp.huella_b(), 'B intacto'; end $$;
-- Encendida también en B: sigue sin poder usar guardias de A.
create temp table de_a as select pg_temp.g('A') g;
grant select on de_a to public;
set local role authenticated;
do $$
begin
  perform pg_temp.vera();
  assert pg_temp.intento($q$select app.fn_ordenar_rotacion(array[(select g from de_a)], jsonb_build_object('orden', array[(select g from de_a)]))$q$) = '22023';
  assert pg_temp.ordenar('ACB', 'ABC', null, 'b2') = 'bien' and pg_temp.rotacion('b2') = 'ACB';
  perform pg_temp.como(null);
  assert pg_temp.intento($q$select app.fn_ordenar_rotacion(array[gen_random_uuid()])$q$) = '42501';
  assert pg_temp.intento($q$select app.fn_fijar_rotacion(current_date, array[gen_random_uuid()])$q$) = '42501';
end $$;
rollback;
