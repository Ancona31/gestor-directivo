-- 1572 · Dos compromisos con la misma fecha, anotados a la vez, salen siempre en el mismo orden. Dos hospitales.
begin;
\ir lib/dos_hospitales.sql
-- Cinco más en cada hospital, guardados del id más alto al más bajo: sin desempate saldrían así.
do $$
declare h text; n int;
begin
  foreach h in array array['a', 'b'] loop
    foreach n in array array[75, 74, 73, 72, 71] loop
      perform pg_temp.agregar(h, 'colegiada_compromisos', jsonb_build_object('id', n, 'clave_idempotencia', gen_random_uuid(), 'revisado_en_ciclo_id', null, 'para_fecha', current_date + 3, 'anotado_en', now()));
    end loop;
  end loop;
end $$;
create function pg_temp.ids(cual text) returns uuid[] language sql as $$
  select array_agg((x ->> 'id')::uuid order by n) from jsonb_array_elements(app.mesa_compromisos() -> cual) with ordinality t(x, n)
   where x ->> 'id' like '%-00000000007_' $$;
create function pg_temp.suyos(h text) returns uuid[] language sql as $$ select array_agg(pg_temp.id_de(h, n) order by n) from generate_series(71, 75) n $$;
grant execute on all functions in schema pg_temp to authenticated;

set local role authenticated;
do $$
declare h text; v uuid[];
begin
  foreach h in array array['a', 'b'] loop
    perform pg_temp.entrar(h, 'moderador');
    v := pg_temp.ids('actuales');
    assert v = pg_temp.suyos(h), format('%s: los de esta junta, por id y solo los suyos: %s', h, v);
  end loop;
end $$;
reset role;

-- Ya son de una junta pasada.
do $$
declare h text;
begin
  foreach h in array array['a', 'b'] loop
    update public.colegiada_ciclos set cerrada_en = now(), cerrada_por = pg_temp.id_de(h, 3) where id = pg_temp.id_de(h);
    perform pg_temp.agregar(h, 'colegiada_ciclos', (select jsonb_build_object('id', 77, 'semana', semana + 7, 'rango', daterange(semana + 7, semana + 14), 'dia_junta', dia_junta + 7, 'cerrada_en', null,
      'carga_desde', carga_desde + interval '7 days', 'junta_en', junta_en + interval '7 days', 'limite_en', limite_en + interval '7 days') from public.colegiada_ciclos where id = pg_temp.id_de(h)));
  end loop;
end $$;
set local role authenticated;
do $$
declare h text; v uuid[];
begin
  foreach h in array array['a', 'b'] loop
    perform pg_temp.entrar(h, 'moderador');
    v := pg_temp.ids('pasados');
    assert v = pg_temp.suyos(h), format('%s: los de una junta pasada, por id y solo los suyos: %s', h, v);
  end loop;
end $$;
reset role;
rollback;
