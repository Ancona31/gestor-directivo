-- 1505 · Los turnos de hoy que ya se cerraron. Con dos hospitales (a y b) y otro servicio del «a» (e): cada quien, los suyos.
begin;
\ir lib/dos_hospitales.sql
set local session_replication_role = replica;
delete from public.atencion_casos;
delete from public.turnos;
delete from public.turnos_jornadas;
set local session_replication_role = origin;
update public.configuracion_servicio set turnos_atencion = '{"dias":[1,2,3,4,5,6,7],"abre":"00:00","cierra":"24:00","cupo":20}';

do $$
declare
  h text;
  t1 uuid;
  t2 uuid;
  v_persona uuid;
  r jsonb;
begin
  foreach h in array array['a', 'b'] loop
    perform pg_temp.entrar(h, 'jefe');
    t1 := (app.fn_turno_jefe('Uno Gaviota ' || h, 'otro')).id;
    t2 := (app.fn_turno_jefe('Dos Brisa ' || h, 'otro')).id;
    perform app.fn_turno_jefe('Tres Arena ' || h, 'otro');
    assert app.atencion_del_dia() -> 'pasaron' = '[]', 'nadie ha pasado';
    select id into v_persona from public.atencion_personas where servicio_id = pg_temp.id_de(h) limit 1;
    insert into public.atencion_casos (unidad_id, servicio_id, persona_id, motivo, texto, turno_id)
      select s.unidad_id, s.id, v_persona, 'otro', 'Una carta ' || h, t1 from public.servicios s where s.id = pg_temp.id_de(h) and v_persona is not null;
    -- El primero entra y termina; el segundo no llega y se pasa al que sigue.
    perform app.fn_pasar_turno(null, null);
    perform app.fn_paso_del_turno(t1, 'entro');
    perform app.fn_pasar_turno(null, t1);
    perform app.fn_pasar_turno(null, t2);
  end loop;
  foreach h in array array['a', 'b'] loop
    perform pg_temp.entrar(h, 'jefe');
    r := app.atencion_del_dia();
    assert jsonb_array_length(r -> 'pasaron') = 2 and jsonb_array_length(r -> 'turnos') = 1, r ->> 'pasaron';
    assert r -> 'pasaron' -> 0 ->> 'nombre' = 'Uno Gaviota ' || h and r -> 'pasaron' -> 0 ->> 'entro_en' is not null, 'pasó';
    assert r -> 'pasaron' -> 1 ->> 'nombre' = 'Dos Brisa ' || h and r -> 'pasaron' -> 1 -> 'entro_en' = 'null', 'no llegó';
    assert r -> 'turnos' -> 0 ->> 'nombre' = 'Tres Arena ' || h, 'el que sigue afuera no sale dos veces';
    assert h <> 'a' or r -> 'pasaron' -> 0 -> 'caso' ->> 'texto' = 'Una carta a', 'con lo que escribió';
  end loop;
  perform pg_temp.entrar('e', 'jefe');
  assert app.atencion_del_dia() -> 'pasaron' = '[]', 'el otro servicio del mismo hospital no ve nada';
  -- Los de ayer ya no son de hoy.
  perform pg_temp.entrar('a', 'jefe');
  set local session_replication_role = replica;
  update public.turnos_jornadas set fecha = fecha - 1 where servicio_id = pg_temp.id_de('a');
  set local session_replication_role = origin;
  assert app.atencion_del_dia() -> 'pasaron' = '[]' and app.atencion_del_dia() -> 'turnos' = '[]';
end $$;
rollback;
