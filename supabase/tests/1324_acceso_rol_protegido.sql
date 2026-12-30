-- Pruebas de 1324: el rol guarda con lo que se vio. Dos hospitales; interruptor encendido y apagado; titular y suplente.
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
  select ('00000000-0000-0000-0000-00001324' || lpad(n, 4, '0'))::uuid $$;

-- Hospital A (servicio b1): Ana, titular (f1), y Beto, médico de base y su suplente (f2). Hospital B (b2): Vera (f3).
insert into public.unidades (id, nombre) values (pg_temp.id('a1'), 'Hospital ficticio A'), (pg_temp.id('a2'), 'Hospital ficticio B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.id('b1'), pg_temp.id('a1'), 'Ortopedia A', 'orto-1324'), (pg_temp.id('b2'), pg_temp.id('a2'), 'Ortopedia B', 'orto-1324');
insert into public.configuracion_servicio (servicio_id, unidad_id) values
  (pg_temp.id('b1'), pg_temp.id('a1')), (pg_temp.id('b2'), pg_temp.id('a2'));
insert into auth.users (id, is_anonymous) values (pg_temp.id('f1'), false), (pg_temp.id('f2'), false), (pg_temp.id('f3'), false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.id('e1'), pg_temp.id('a1'), pg_temp.id('b1'), 'jefe', 'Ana Ficticia', pg_temp.id('f1')),
  (pg_temp.id('e2'), pg_temp.id('a1'), pg_temp.id('b1'), 'medico_base', 'Beto Ficticio', pg_temp.id('f2')),
  (pg_temp.id('e3'), pg_temp.id('a2'), pg_temp.id('b2'), 'jefe', 'Vera Ficticia', pg_temp.id('f3'));
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values (pg_temp.id('e2'), pg_temp.id('a1'), pg_temp.id('b1'), '13240002');
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta) values
  (pg_temp.id('a1'), pg_temp.id('b1'), pg_temp.id('e2'), current_date - 2, current_date + 2);
-- Médicos 1 a 5 de A y 6 a 8 de B.
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
  select pg_temp.id(n::text), pg_temp.id(case when n < 6 then 'a1' else 'a2' end),
         pg_temp.id(case when n < 6 then 'b1' else 'b2' end), 'medico_base', 'Doctor Ficticio ' || chr(64 + n)
    from generate_series(1, 8) n;
insert into public.medicos_base (personal_id, unidad_id, servicio_id, orden_rol, matricula)
  select pg_temp.id(n::text), pg_temp.id(case when n < 6 then 'a1' else 'a2' end),
         pg_temp.id(case when n < 6 then 'b1' else 'b2' end), case when n > 5 then n - 5 end, (13241000 + n)::text
    from generate_series(1, 8) n;
-- Las listas de la prueba se escriben con los números: '1,2,3'.
create function pg_temp.l(t text) returns uuid[] language sql immutable as $$
  select coalesce(array_agg(pg_temp.id(x) order by i), '{}') from regexp_split_to_table(nullif(t, ''), ',') with ordinality r(x, i) $$;
create function pg_temp.rol(s text default 'b1') returns text language sql as $$
  select coalesce(string_agg(ltrim(right(personal_id::text, 4), '0'), ',' order by orden_rol), '')
    from public.medicos_base where servicio_id = pg_temp.id(s) and orden_rol is not null $$;
create function pg_temp.ordenar(nuevo text, visto text default null, clave uuid default null) returns text language sql as $$
  select pg_temp.intento(format('select app.fn_ordenar_rol(%L::uuid[], %L::jsonb, %L::uuid)', pg_temp.l(nuevo),
    case when visto is not null then jsonb_build_object('orden', pg_temp.l(visto)) end, clave)) $$;
create function pg_temp.ana() returns void language sql as $$ select pg_temp.como(pg_temp.id('f1')) $$;
create function pg_temp.beto() returns void language sql as $$ select pg_temp.como(pg_temp.id('f2')) $$;
create function pg_temp.vera() returns void language sql as $$ select pg_temp.como(pg_temp.id('f3')) $$;
grant execute on all functions in schema pg_temp to public;

-- ── Juntar dos listas, sin base ──────────────────────────────────────────────
do $$
declare
  t record;
begin
  for t in select * from (values
    -- visto, ahora, nuevo, queda
    ('1,2,3', '1,2,3', '2,1,3', '2,1,3'),        -- nadie más lo tocó
    ('1,3,4', '1,3,4', '1,2,3,4', '1,2,3,4'),    -- nadie más lo tocó y yo agregué en medio
    ('1,2,3', '1,2,3,4', '2,1,3', '2,1,3,4'),    -- otro agregó: sigue
    ('1,2,3', '1,2', '2,1,3', '2,1'),            -- otro quitó: no vuelve
    ('1,2,3', '2,1,3', '1,2,3,5', '2,1,3,5'),    -- otro ordenó y yo agregué
    ('1,2,3,4', '2,1,3,4', '1,2,3', '2,1,3'),    -- otro ordenó y yo quité
    ('1,2,3', '1,2,3,4', '1,2,3,5', '1,2,3,4,5'),
    ('1,2,3', '2,1,3', '2,1,3', '2,1,3'),        -- los dos, lo mismo
    ('1,2,3', '2,1,3', '3,1,2', null),           -- los dos, distinto
    ('', '1', '2', '1,2'),
    ('1,2', '1,2', '', '')) v(visto, ahora, nuevo, queda)
  loop
    assert app.mezclar_orden(pg_temp.l(t.visto), pg_temp.l(t.ahora), pg_temp.l(t.nuevo)) is not distinct from
           case when t.queda is not null then pg_temp.l(t.queda) end, t::text;
  end loop;
  -- Moví solo a quien ya no está: no hay nada que guardar y se dice.
  assert pg_temp.intento($q$select app.mezclar_orden(pg_temp.l('1,2,3'), pg_temp.l('1,2'), pg_temp.l('3,1,2'))$q$) = '22023';
  -- En un ciclo, empezar en otro lugar no es otro orden.
  assert app.mezclar_orden(pg_temp.l('1,2,3'), pg_temp.l('3,1,2'), pg_temp.l('1,3,2')) is null;
  assert app.mezclar_orden(pg_temp.l('1,2,3'), pg_temp.l('3,1,2'), pg_temp.l('1,3,2'), true) = pg_temp.l('1,3,2');
end $$;

create temp table huella as select md5(string_agg(m::text, ',' order by personal_id)) h from public.medicos_base m where servicio_id = pg_temp.id('b2');
grant select on huella to public;

-- ── Apagado: gana lo último, como antes; la clave sí cuenta ──────────────────
set local role authenticated;
do $$
begin
  perform pg_temp.ana();
  assert pg_temp.ordenar('1,2,3') = 'bien';
  assert pg_temp.ordenar('1,2,3,4', '1,2,3') = 'bien';
  perform pg_temp.beto();
  assert pg_temp.ordenar('2,1,3', '1,2,3') = 'bien';
  assert pg_temp.rol() = '2,1,3', 'apagado: queda lo último';
  assert pg_temp.ordenar('1,2,3', '2,1,3', pg_temp.id('c1')) = 'bien';
  assert pg_temp.ordenar('3,2,1') = 'bien';
  assert pg_temp.ordenar('1,2,3', '2,1,3', pg_temp.id('c1')) = 'PT409 dato_cambio' and pg_temp.rol() = '3,2,1', 'repetido: choca (1385)';
  assert pg_temp.ordenar('1,3,2', '2,1,3', pg_temp.id('c1')) = '22023 clave_usada';
  assert pg_temp.intento($q$select app.fn_ordenar_rol(pg_temp.l('1'), '{}')$q$) = '22023 falta_visto';
  -- Sin lista no se guarda nada; vaciar el rol es mandar la lista vacía.
  assert pg_temp.intento('select app.fn_ordenar_rol(null)') like '22023%' and pg_temp.rol() <> '', 'sin lista';
end $$;
reset role;

-- ── Encendido solo en A ──────────────────────────────────────────────────────
select app.proteger_guardados(pg_temp.id('b1'), 'acceso', true);
set local role authenticated;
do $$
declare v jsonb; v_total integer;
begin
  perform pg_temp.ana();
  assert pg_temp.ordenar('1,2,3') = 'bien' and pg_temp.rol() = '1,2,3', 'sin lo visto se guarda como antes';
  -- Datos distintos: los dos quedan, y nadie sale.
  assert pg_temp.ordenar('1,2,3,4', '1,2,3') = 'bien';
  perform pg_temp.beto();
  assert pg_temp.ordenar('2,1,3', '1,2,3') = 'bien';
  assert pg_temp.rol() = '2,1,3,4', pg_temp.rol();
  -- Deshacer de Ana: quita a quien agregó y respeta lo que Beto movió.
  perform pg_temp.ana();
  assert pg_temp.ordenar('1,2,3', '1,2,3,4') = 'bien' and pg_temp.rol() = '2,1,3', pg_temp.rol();
  -- Deshacer una salida: vuelve a su lugar, no al final.
  assert pg_temp.ordenar('1,2,3,4', '2,1,3') = 'bien' and pg_temp.rol() = '1,2,3,4', pg_temp.rol();
  assert pg_temp.ordenar('1,3,4', '1,2,3,4') = 'bien' and pg_temp.rol() = '1,3,4', pg_temp.rol();
  assert pg_temp.ordenar('1,2,3,4', '1,3,4') = 'bien' and pg_temp.rol() = '1,2,3,4', pg_temp.rol();
  perform pg_temp.beto();
  assert pg_temp.ordenar('2,1,3', '1,2,3,4') = 'bien' and pg_temp.rol() = '2,1,3', pg_temp.rol();
  perform pg_temp.ana();
  -- El orden movido por los dos choca, con quién y cuándo.
  assert pg_temp.ordenar('3,1,2', '1,2,3') = 'PT409 dato_cambio';
  assert pg_temp.rol() = '2,1,3', 'no guarda nada';
  select datos into v from choque;
  assert v ->> 'dato' = 'orden' and v -> 'ahora' = to_jsonb(pg_temp.l('2,1,3')) and v #>> '{por,nombre}' = 'Beto Ficticio'
     and not (v #>> '{por,tu}')::boolean and (v ->> 'en')::timestamptz > now() - interval '1 minute', v::text;
  -- Lo mismo que ya está no choca.
  assert pg_temp.ordenar('2,1,3', '1,2,3') = 'bien' and pg_temp.rol() = '2,1,3';
  -- «Poner lo mío», con lo que se acaba de enseñar.
  assert pg_temp.ordenar('3,1,2', '2,1,3') = 'bien' and pg_temp.rol() = '3,1,2';
  -- Repetir con la clave, después de que otra persona sumó, contesta lo mismo y no pisa.
  v_total := app.fn_ordenar_rol(pg_temp.l('1,2,3'), jsonb_build_object('orden', pg_temp.l('3,1,2')), pg_temp.id('c2'));
  assert v_total = 3;
  assert pg_temp.ordenar('1,2,3,5', '1,2,3') = 'bien';
  v_total := app.fn_ordenar_rol(pg_temp.l('1,2,3'), jsonb_build_object('orden', pg_temp.l('3,1,2')), pg_temp.id('c2'));
  assert v_total = 3 and pg_temp.rol() = '1,2,3,5';
  -- Las reglas de siempre: solo médicos de base activos del servicio, sin repetir.
  assert pg_temp.ordenar('1,2,3,5,6', '1,2,3,5') = '22023';
  assert pg_temp.ordenar('1,1', '1,2,3,5') = '22023';
  -- Quien se dio de baja sale del rol, aunque la pantalla vieja lo traiga.
  update public.personal set activo = false where id = pg_temp.id('5');
  assert pg_temp.ordenar('2,1,3,5', '1,2,3,5') = 'bien' and pg_temp.rol() = '2,1,3', pg_temp.rol();

  -- La vecina: no toca lo de A, no ve quién, y su servicio sigue apagado.
  perform pg_temp.vera();
  assert pg_temp.ordenar('1,2,3', '2,1,3') = '22023' and pg_temp.ordenar('2,1,3', '2,1,3') = '22023';
  perform pg_temp.como(null);
  assert pg_temp.ordenar('1,2,3') = '42501';
end $$;
reset role;
do $$
begin
  assert pg_temp.rol() = '2,1,3', 'A sigue igual';
  assert (select h from huella) = (select md5(string_agg(m::text, ',' order by personal_id)) from public.medicos_base m
                                    where servicio_id = pg_temp.id('b2')), 'B intacto';
end $$;
set local role authenticated;
do $$
begin
  perform pg_temp.vera();
  assert pg_temp.ordenar('7,6,8', '6,7,8') = 'bien' and pg_temp.ordenar('8,6,7', '6,7,8') = 'bien', 'apagado en B';
  assert pg_temp.rol('b2') = '8,6,7';
end $$;
reset role;
-- Un médico de base sin suplencia no ordena el rol.
update public.suplencias_jefatura set anulado_en = now() where servicio_id = pg_temp.id('b1');
set local role authenticated;
do $$
begin
  perform pg_temp.beto();
  assert pg_temp.ordenar('1,2,3', '2,1,3') = '42501';
end $$;
rollback;
