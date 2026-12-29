-- 1471 · Los eventos de la agenda dicen cuánto duran y pueden llevar nombre. Dos hospitales: el vecino no ve ni toca nada.
begin;
\ir lib/dos_hospitales.sql

create function pg_temp.rechaza(consulta text, codigo text) returns void language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    assert sqlstate = codigo, format('se esperaba %s y fue %s (%s): %s', codigo, sqlstate, sqlerrm, consulta);
    return;
  end;
  raise exception 'Debió fallar con %: %', codigo, consulta;
end $$;
create function pg_temp.evento(p_id uuid) returns jsonb language sql as $$
  select e from jsonb_array_elements(app.agenda_del_servicio('2030-01-01', '2030-02-15') -> 'eventos') e where e ->> 'id' = p_id::text limit 1 $$;
select app.proteger_guardados(pg_temp.id_de(h), 'acceso', true) from unnest(array['a', 'b']) h;
create temp table memoria (id uuid, visto jsonb) on commit drop;
grant all on memoria to authenticated;
grant execute on all functions in schema pg_temp to authenticated;
set local role authenticated;

select pg_temp.entrar('a', 'jefe');
do $$
declare
  datos jsonb := '{"tipo": "sesion", "nombre": " Casos  difíciles ", "dia": "2030-01-09", "hora": "08:00", "duracion": 90, "semanal": false}';
  visto jsonb := datos || '{"nombre": "Casos difíciles"}';
  viejo jsonb := '{"tipo": "junta", "nombre": null, "dia": "2030-01-10", "hora": "09:00", "semanal": false}';
  v_id uuid;
  v_viejo uuid;
begin
  v_id := app.fn_guardar_evento(null, datos) ->> 'id';
  assert pg_temp.evento(v_id) @> '{"tipo": "sesion", "nombre": "Casos difíciles", "hora": "08:00", "duracion": 90}', pg_temp.evento(v_id)::text;
  -- Cambiarlos por separado, y chocar con lo que ya cambió otro.
  perform app.fn_guardar_evento(v_id, '{"duracion": 30}', null, visto);
  perform pg_temp.rechaza(format('select app.fn_guardar_evento(%L, %L, null, %L)', v_id, '{"duracion": 120}', visto), 'PT409');
  visto := visto || '{"duracion": 30}';
  perform app.fn_guardar_evento(v_id, '{"nombre": "Repaso"}', null, visto);
  visto := visto || '{"nombre": "Repaso"}';
  assert pg_temp.evento(v_id) @> '{"nombre": "Repaso", "duracion": 30}';
  perform pg_temp.rechaza(format('select app.fn_quitar_evento(%L, null, %L)', v_id, visto || '{"duracion": 60}'), 'PT409');
  -- Sin nombre se llama como su tipo; «Otro» no puede.
  perform app.fn_guardar_evento(v_id, '{"nombre": null}', null, visto);
  visto := visto || '{"nombre": null}';
  perform pg_temp.rechaza(format('select app.fn_guardar_evento(%L, %L, null, %L)', v_id, '{"tipo": "otro"}', visto), '22023');
  perform pg_temp.rechaza(format('select app.fn_guardar_evento(null, %L)', datos || jsonb_build_object('nombre', repeat('x', 81))), '22023');
  -- Termina el mismo día: hasta las 24:00, y ni un minuto más.
  perform app.fn_guardar_evento(null, datos || '{"hora": "23:00", "duracion": 60}');
  perform pg_temp.rechaza(format('select app.fn_guardar_evento(null, %L)', datos || x), '22023')
     from unnest(array['{"hora": "23:00", "duracion": 61}', '{"duracion": 4}', '{"duracion": 1441}', '{"duracion": -30}', '{"duracion": null}', '{"duracion": "hola"}', '{"duracion": 30.5}']::jsonb[]) x;
  perform pg_temp.rechaza(format('select app.fn_guardar_evento(%L, %L, null, %L)', v_id, '{"hora": "23:45"}', visto), '22023');

  -- Una pantalla abierta desde antes no manda la duración: al crear, una hora; al cambiar, la que tenía; al quitar, no se le pide.
  v_viejo := app.fn_guardar_evento(null, viejo) ->> 'id';
  assert pg_temp.evento(v_viejo) ->> 'duracion' = '60';
  perform app.fn_guardar_evento(v_viejo, '{"duracion": 120}', null, viejo || '{"duracion": 60}');
  perform app.fn_guardar_evento(v_viejo, '{"hora": "10:00"}', null, viejo);
  assert pg_temp.evento(v_viejo) @> '{"hora": "10:00", "duracion": 120}', pg_temp.evento(v_viejo)::text;
  perform app.fn_quitar_evento(v_viejo, null, viejo || '{"hora": "10:00"}');
  assert pg_temp.evento(v_viejo) is null;
  insert into memoria values (v_id, visto);
end $$;

-- El vecino, y quien no es jefe.
select pg_temp.entrar('b', 'jefe');
do $$
declare
  m record;
begin
  select * into m from memoria;
  assert pg_temp.evento(m.id) is null, 'no lo ve';
  perform pg_temp.rechaza(format('select app.fn_guardar_evento(%L, %L, null, %L)', m.id, '{"duracion": 120}', m.visto), 'P0002');
  perform pg_temp.rechaza(format('select app.fn_quitar_evento(%L, null, %L)', m.id, m.visto), 'P0002');
end $$;
select pg_temp.entrar('a', 'residente');
do $$
declare
  m record;
begin
  select * into m from memoria;
  assert pg_temp.evento(m.id) @> '{"duracion": 30}', 'lo lee y no lo tocó nadie';
  perform pg_temp.rechaza(format('select app.fn_guardar_evento(%L, %L, null, %L)', m.id, '{"duracion": 120}', m.visto), '42501');
end $$;
do $$ begin raise notice '1471: eventos con nombre y duración ✓'; end $$;
rollback;
