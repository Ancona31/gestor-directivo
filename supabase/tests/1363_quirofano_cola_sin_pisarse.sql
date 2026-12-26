-- 1363 · El orden a mano de «Por programar» sin pisarse, con dos hospitales (lib/quirofano_dos_personas.sql).
begin;
\ir lib/quirofano_dos_personas.sql

select pg_temp.guardar('c' || n, pg_temp.externa('a', n, '47.09', 'Operación ' || n)) from generate_series(1, 4) n;
select pg_temp.guardar('b' || n, pg_temp.externa('b', n + 4, '47.09', 'Operación ' || n)) from generate_series(1, 2) n;
-- «321» → los ids de c3, c2 y c1; y el orden que quedó, escrito igual.
create function pg_temp.ids(v text, p text default 'c') returns uuid[] language sql as $$
  select coalesce(array_agg(pg_temp.t(p || x) order by o), '{}') from regexp_split_to_table(nullif(v, ''), '') with ordinality z(x, o) $$;
create function pg_temp.orden(p_servicio text default 'sa') returns text language sql security definer as $$
  select coalesce(string_agg(right(t.n, 1), '' order by o.posicion), '') from public.cola_orden o join t on t.id = o.cirugia_id
   where o.servicio_id = pg_temp.k(p_servicio) and o.cola = 'externa' and o.anulado_en is null $$;
create function pg_temp.mover(nuevo text, visto text, clave uuid default null) returns text language sql as $$
  select format('select app.fn_ordenar_cola(''externa'', %L, %L, %L)', pg_temp.ids(nuevo),
    jsonb_build_object('orden', pg_temp.ids(visto), 'lista', pg_temp.ids('1234')), clave) $$;
create function pg_temp.ahora(q text) returns text language sql security definer as $$
  select string_agg(right(t.n, 1), '' order by o) || '|' || (f #>> '{detalle,datos,0,por,nombre}')
    from pg_temp.falla(q) f, jsonb_array_elements_text(f #> '{detalle,datos,0,ahora}') with ordinality z(x, o) join t on t.id = x::uuid
   where f ->> 'pista' = 'dato_cambio' group by f $$;
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
do $$
declare
  n integer;
begin
  perform pg_temp.soy('ana');
  execute pg_temp.mover('3124', '', pg_temp.k('o1'));
  execute pg_temp.mover('3124', '', pg_temp.k('o1')) into n;
  assert n = 4 and pg_temp.orden() = '3124', pg_temp.orden();
  -- Beto veía el sugerido y sube la 2: se le dice cómo quedó y de quién.
  perform pg_temp.soy('beto');
  assert pg_temp.ahora(pg_temp.mover('2134', '')) = '3124|Ana', pg_temp.ahora(pg_temp.mover('2134', ''));
  assert pg_temp.orden() = '3124', pg_temp.orden();
  -- El mismo orden: nada que decir ni que guardar.
  assert pg_temp.falla(pg_temp.mover('3124', '')) is null;
  -- Tras enseñárselo, el suyo.
  execute pg_temp.mover('2134', '3124');
  assert pg_temp.orden() = '2134', pg_temp.orden();
  -- Ana vuelve al sugerido sin haber visto lo de Beto; y repetida, su clave se lo dice y no lo pisa (1478).
  perform pg_temp.soy('ana');
  assert pg_temp.ahora(pg_temp.mover('', '3124')) = '2134|Beto';
  assert pg_temp.ahora(pg_temp.mover('3124', '', pg_temp.k('o1'))) = '2134|Beto' and pg_temp.orden() = '2134', pg_temp.orden();
  execute pg_temp.mover('', '2134');
  assert pg_temp.orden() = '', pg_temp.orden();
  -- Beto veía 2-1-3-4; ahora no hay orden a mano: también se dice.
  perform pg_temp.soy('beto');
  assert pg_temp.falla(pg_temp.mover('4213', '2134')) #> '{detalle,datos,0,ahora}' = '[]';
  execute pg_temp.mover('4213', '');
  assert pg_temp.orden() = '4213', pg_temp.orden();
end $$;

-- La que salió de la cola no cuenta; la que otra persona acomodó y no se veía, sí.
do $$
declare
  q text;
begin
  perform pg_temp.soy('ana');
  perform app.fn_ms_programar('cirugia', pg_temp.t('c2'), pg_temp.t('propia-a'), pg_temp.dia('ua'), 'matutino', 1::smallint, false, 60);
  q := format('select app.fn_ordenar_cola(''externa'', %L, %L)', pg_temp.ids('143'),
              jsonb_build_object('orden', pg_temp.ids('413'), 'lista', pg_temp.ids('413')));
  assert pg_temp.falla(q) is null and pg_temp.orden() = '143', pg_temp.orden();
  q := format('select app.fn_ordenar_cola(''externa'', %L, %L)', pg_temp.ids('41'),
              jsonb_build_object('orden', pg_temp.ids('14'), 'lista', pg_temp.ids('14')));
  assert pg_temp.ahora(q) = '143|Ana', 'la 3 llegó después de abrir';
  -- Sin lo visto, queda el último, como antes; y lo que no se acepta.
  perform app.fn_ordenar_cola('externa', pg_temp.ids('341'));
  assert pg_temp.orden() = '341', pg_temp.orden();
  assert pg_temp.falla(format('select app.fn_ordenar_cola(''externa'', %L, ''{"lista": []}'')', pg_temp.ids('1'))) ->> 'codigo' = '22023';
end $$;

-- Repetir después de que una salió de la cola, otra llegó y Beto acomodó esa: la que salió no cuenta; la acomodada, sí.
do $$
declare
  q text;
  n integer;
begin
  perform pg_temp.soy('ana');
  perform app.fn_ordenar_cola('externa', '{}');
  q := pg_temp.mover('341', '', pg_temp.k('o2'));
  execute q;
  perform app.fn_ms_programar('cirugia', pg_temp.t('c3'), pg_temp.t('propia-a'), pg_temp.dia('ua'), 'matutino', 2::smallint, false, 60);
  perform pg_temp.guardar('c5', pg_temp.externa('a', 9, '47.09', 'Operación 5'));
  execute q into n;
  assert n = 3 and pg_temp.orden() = '341', pg_temp.orden();
  perform pg_temp.soy('beto');
  perform app.fn_ordenar_cola('externa', pg_temp.ids('415'), jsonb_build_object('orden', pg_temp.ids('41'), 'lista', pg_temp.ids('415')));
  perform pg_temp.soy('ana');
  assert pg_temp.ahora(q) = '415|Beto', pg_temp.ahora(q);
  -- Ana la regresa: es el mismo orden, menos la que salió.
  perform app.fn_ordenar_cola('externa', pg_temp.ids('41'));
  execute q into n;
  assert n = 3 and pg_temp.orden() = '41', pg_temp.orden();
end $$;

-- La vecina: no la encuentra; en lo suyo, apagado, queda el último.
do $$
begin
  perform pg_temp.soy('carla');
  assert pg_temp.no_la_ve(pg_temp.mover('134', ''));
  perform app.fn_ordenar_cola('externa', pg_temp.ids('12', 'b'), '{"orden": []}');
  perform app.fn_ordenar_cola('externa', pg_temp.ids('21', 'b'), '{"orden": []}');
  assert pg_temp.orden('sb') = '21' and pg_temp.orden() = '41', pg_temp.orden('sb');
end $$;
reset role;

-- Quien modera sin ser jefa ni suplente no ordena la cola del servicio, apagado ni encendido.
insert into auth.users (id, is_anonymous) values (pg_temp.k('dora'), false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
  values (pg_temp.k('p-dora'), pg_temp.k('ua'), pg_temp.k('sa'), 'medico_base', 'Dora', pg_temp.k('dora'));
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  values (pg_temp.k('p-dora'), pg_temp.k('ua'), pg_temp.k('sa'), '814600009');
select pg_temp.soy('ana');
select app.fn_nombrar_moderador(pg_temp.k('p-dora'), pg_temp.k('sa'));
do $$
declare
  si boolean;
begin
  foreach si in array array[true, false] loop
    perform app.proteger_guardados(pg_temp.k('sa'), 'quirofano', si);
    perform pg_temp.soy('dora');
    assert pg_temp.falla(pg_temp.mover('14', '41')) ->> 'codigo' = '42501' and pg_temp.orden() = '41', pg_temp.orden();
  end loop;
end $$;

rollback;
