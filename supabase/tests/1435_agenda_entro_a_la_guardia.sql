-- 1435 · Quién entró a la guardia después de un día que ya pasó. Dos hospitales: el vecino no sale.
-- En el «a» son las 15 y pico; en el «b», las 03 y pico: ahí sigue en curso la guardia de ayer.
begin;
\ir lib/dos_hospitales.sql

set local session_replication_role = replica;
update public.unidades u set zona_horaria = 'Etc/GMT' || case when z.mas > 0 then '-' else '+' end || abs(z.mas)
  from (select h, case when mas > 14 then mas - 24 else mas end as mas
          from (values ('a', 15), ('b', 3)) v (h, hora), lateral (select (hora - extract(hour from now() at time zone 'UTC')::int + 24) % 24 as mas) m) z
 where u.id = (select unidad_id from public.servicios where id = pg_temp.id_de(z.h));
set local session_replication_role = origin;

-- En la guardia única de cada hospital: 20 siempre; 21 desde hace 3 días; 22 estuvo y ya salió; 23 entra mañana; 24, de baja; 25 salió y
-- volvió ayer; 26 terminó su rotación.
do $$
declare
  h text; n int; g uuid; hoy date;
begin
  foreach h in array array['a', 'b'] loop
    hoy := app.dia_de_guardia_de(pg_temp.id_de(h), now());
    assert hoy = (now() at time zone app.zona_horaria_servicio(pg_temp.id_de(h)))::date - case h when 'b' then 1 else 0 end, 'la hora de cada hospital';
    set local session_replication_role = replica;
    delete from public.guardia_asignaciones where servicio_id = pg_temp.id_de(h);
    select id into g from public.guardias where servicio_id = pg_temp.id_de(h) and activa limit 1;
    for n in 20..26 loop
      insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, activo)
      values (pg_temp.id_de(h, n), pg_temp.id_de(h), pg_temp.id_de(h), 'residente', 'Residente ' || n || h, n <> 24);
      insert into public.residentes (personal_id, unidad_id, servicio_id, grado, rotante, fin_rotacion)
      values (pg_temp.id_de(h, n), pg_temp.id_de(h), pg_temp.id_de(h), 'R2', n = 26, case when n = 26 then hoy - 1 end);
    end loop;
    insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde, hasta)
    select pg_temp.id_de(h), pg_temp.id_de(h), pg_temp.id_de(h, x.n), g, hoy + x.desde, hoy + x.hasta
      from (values (20, -40, null), (21, -3, null), (22, -3, -2), (23, 1, null), (24, -3, null), (25, -9, -8), (25, -1, null), (26, -3, null)) x (n, desde, hasta);
    set local session_replication_role = origin;
  end loop;
end $$;

create function pg_temp.hoy() returns date language sql security definer as $$ select app.dia_de_guardia_de(app.servicio_id(), now()) $$;
create function pg_temp.guardia(d int) returns jsonb language sql as $$
  select app.agenda_del_servicio(pg_temp.hoy() + d, pg_temp.hoy() + d) -> 'guardias' -> 0 $$;
create function pg_temp.entraron(d int) returns text language sql as $$
  select string_agg(x ->> 'nombre' || ' ' || ((x ->> 'desde')::date - pg_temp.hoy()), ', ' order by n)
    from jsonb_array_elements(pg_temp.guardia(d) -> 'entraron') with ordinality u (x, n) $$;
grant execute on all functions in schema pg_temp to authenticated;

set local role authenticated;
do $$
declare
  h text;
  q text;
begin
  foreach h in array array['a', 'b'] loop
    foreach q in array array['jefe', 'residente'] loop
      perform pg_temp.entrar(h, q);
      assert pg_temp.guardia(-5) -> 'guardia' <> 'null', 'hay guardia ese día';
      assert pg_temp.entraron(-5) = format('Residente 21%s -3, Residente 25%s -1', h, h), 'hace 5 días: ' || coalesce(pg_temp.entraron(-5), 'nadie');
      assert pg_temp.entraron(-2) = format('Residente 25%s -1', h), 'ya estaba el 21: ' || coalesce(pg_temp.entraron(-2), 'nadie');
      assert pg_temp.entraron(-9) = format('Residente 21%s -3', h), 'el 25 estaba ese día y no se repite: ' || coalesce(pg_temp.entraron(-9), 'nadie');
      assert pg_temp.guardia(0) -> 'entraron' = '[]' and pg_temp.guardia(3) -> 'entraron' = '[]', 'hoy y lo que viene, nadie';
      assert jsonb_array_length(pg_temp.guardia(-5) -> 'cubren') = 1, 'no cuentan como integrantes de ese día: ' || (pg_temp.guardia(-5) -> 'cubren');
    end loop;
  end loop;
end $$;
reset role;

-- Quien suplió ese día y después entró a la guardia sale una sola vez, como suplente.
do $$
declare
  s uuid := pg_temp.id_de('a');
  dia date := app.dia_de_guardia_de(s, now()) - 5;
begin
  set local session_replication_role = replica;
  insert into public.ausentismos (unidad_id, servicio_id, personal_id, tipo, desde, hasta) values (s, s, pg_temp.id_de('a', 20), 'vacaciones', dia, dia);
  insert into public.suplencias_guardia (unidad_id, servicio_id, dia, residente_id) values (s, s, dia, pg_temp.id_de('a', 21));
  set local session_replication_role = origin;
  perform pg_temp.entrar('a', 'jefe');
  assert pg_temp.guardia(-5) -> 'suplente' ->> 'id' = pg_temp.id_de('a', 21)::text and pg_temp.entraron(-5) = 'Residente 25a -1', pg_temp.guardia(-5)::text;
end $$;
do $$ begin raise notice '1435: quién entró después a la guardia ✓'; end $$;
rollback;
