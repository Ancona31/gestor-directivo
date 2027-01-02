-- 1432 · Turnos de la jefatura y la tele: llamar, cerrar, límite de un día, mensaje y dirección fija. Con dos hospitales (a y b)
-- y otro servicio del «a» (e): ninguno ve ni toca lo de los demás.
begin;
\ir lib/dos_hospitales.sql

create function pg_temp.error_de(consulta text) returns text language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return sqlstate;
  end;
  return 'bien';
end $$;
create function pg_temp.numero(p uuid) returns integer language sql as $$ select numero from public.turnos where id = p $$;
create function pg_temp.tele(h text, ip text default '10.0.0.1') returns jsonb language sql as $$ select app.tele_de_turnos(sha256(convert_to('tele ' || h, 'UTF8')), ip) $$;
grant execute on all functions in schema pg_temp to public;

-- Sin los turnos de relleno, y todo el día abierto con cupo de 3.
set local session_replication_role = replica;
delete from public.turnos;
delete from public.turnos_jornadas;
delete from privado.tele_enlaces;
set local session_replication_role = origin;
update public.configuracion_servicio set turnos_atencion = '{"dias":[1,2,3,4,5,6,7],"abre":"00:00","cierra":"24:00","cupo":3}', turnos_mensaje = null;

-- ── El nombre que sale afuera ──────────────────────────────────────────────────
do $$
begin
  assert app.nombre_para_la_tele('María Gaviota Luna') = 'María G.', app.nombre_para_la_tele('María Gaviota Luna');
  assert app.nombre_para_la_tele('  JUAN CARLOS PEÑA LÓPEZ ') = 'Juan P.';
  assert app.nombre_para_la_tele('María del Carmen de la Cruz Ruiz') = 'María C.';
  assert app.nombre_para_la_tele('Rosa Marea') = 'Rosa M.' and app.nombre_para_la_tele('Rosa') = 'Rosa';
end $$;

-- ── Llamar y cerrar ────────────────────────────────────────────────────────────
select pg_temp.entrar('a', 'jefe');
set local role authenticated;
do $$
declare
  t1 uuid := (app.fn_turno_jefe('Uno Gaviota Luna', 'incapacidad')).id;
  t2 uuid := (app.fn_turno_jefe('Dos Brisa Coral', 'piso')).id;
  t3 uuid := (app.fn_turno_jefe('Tres Arena Mar', 'otro')).id;
  t4 uuid := (app.fn_turno_jefe('Cuatro Playa Río', 'otro')).id;
  k uuid := gen_random_uuid();
  r jsonb;
begin
  r := app.atencion_del_dia();
  assert jsonb_array_length(r -> 'turnos') = 4 and r ->> 'dados' = '3' and r ->> 'quedan' = '0', 'el cuarto va fuera de cupo: ' || r;
  assert r -> 'turnos' -> 3 ->> 'fuera_de_cupo' = 'true' and r -> 'turnos' -> 0 ->> 'corto' = 'Uno G.';
  -- En orden de llegada; repetir el mismo toque no pasa a otro.
  assert app.fn_pasar_turno(null, null, k) ->> 'ahora' = t1::text, 'primero, el 1';
  assert app.fn_pasar_turno(null, null, k) ->> 'ahora' = t1::text, 'el mismo toque, lo mismo';
  assert (select count(*) from public.turnos where llamado_en is not null) = 1;
  -- Otro equipo que todavía no veía a nadie: no se toca nada.
  assert app.fn_pasar_turno(null, null) = '{"choque": true}';
  -- Que pase otro, aunque no siga.
  assert app.fn_pasar_turno(t3, t1) ->> 'ahora' = t3::text;
  assert (select cerrado_en is not null from public.turnos where id = t1), 'el anterior se cierra solo';
  assert app.fn_pasar_turno(t1, t3) = '{"choque": true}', 'el que ya pasó no vuelve';
  assert app.fn_pasar_turno(null, t3) ->> 'ahora' = t2::text, 'y luego, el que más lleva';
  assert app.fn_pasar_turno(null, t2) ->> 'ahora' = t4::text;
  assert app.fn_pasar_turno(null, t4) = '{"ahora": null}', 'terminar: ya no hay nadie';
  assert app.atencion_del_dia() -> 'turnos' = '[]';
end $$;

-- ── Límite de un solo día y mensaje ────────────────────────────────────────────
do $$
declare
  v_hoy date := (app.atencion_del_dia() ->> 'hoy')::date;
  r jsonb;
begin
  perform app.fn_limite_de_turnos(v_hoy, 6, '{"cupo": null}');
  r := app.atencion_del_dia();
  assert r ->> 'cupo' = '6' and r ->> 'quedan' = '3' and r -> 'dias' = jsonb_build_object(v_hoy, 6), 'solo hoy, 6: ' || r;
  assert not (app.fn_turno_jefe('Cinco Isla Mar', 'otro')).fuera_de_cupo, 'el quinto ya cabe';
  perform app.fn_limite_de_turnos(v_hoy, null, '{"cupo": 6}');
  assert app.atencion_del_dia() ->> 'cupo' = '3' and app.atencion_del_dia() -> 'dias' = '{}', 'sin él, el de siempre';
  perform app.fn_limite_de_turnos(v_hoy + 1, 0);
  r := app.atencion_del_dia();
  assert r ->> 'cupo' = '3' and r -> 'cerrados' = jsonb_build_array(v_hoy + 1), 'mañana no cambia hoy: ' || r;
  assert r ->> 'aviso_min' = '20', 'lo de Configuración';
  assert pg_temp.error_de(format('select app.fn_limite_de_turnos(%L, 5)', v_hoy - 1)) = '22023', 'ayer, no';
  assert pg_temp.error_de(format('select app.fn_limite_de_turnos(%L, 501)', v_hoy)) = '22023';
  assert pg_temp.error_de(format('select app.fn_limite_de_turnos(%L, 5, ''{}'')', v_hoy)) = '22023', 'falta lo que se veía';
  perform app.fn_mensaje_de_turnos('  Regrese   mañana. ', '{"mensaje": null}');
  assert app.atencion_del_dia() ->> 'mensaje' = 'Regrese mañana.';
  assert pg_temp.error_de('select app.fn_mensaje_de_turnos(repeat(''a'', 81))') = '22023';
  perform app.fn_mensaje_de_turnos('  ');
  assert app.atencion_del_dia() -> 'mensaje' = 'null', 'vacío: el de fábrica';
end $$;

-- ── La dirección de la tele ────────────────────────────────────────────────────
do $$
declare
  r jsonb;
begin
  assert app.fn_enlace_de_la_tele('leer') = '{"enlace": null}';
  r := app.fn_enlace_de_la_tele('abrir', pg_temp.id_de('d', 1), sha256('tele vieja'), 1);
  assert r -> 'enlace' ->> 'id' = pg_temp.id_de('d', 1)::text;
  assert app.fn_enlace_de_la_tele('abrir', pg_temp.id_de('d', 2), sha256('otra'), 1) = r, 'si ya hay, la misma';
  assert app.fn_enlace_de_la_tele('cambiar', pg_temp.id_de('d', 3), sha256(convert_to('tele a', 'UTF8')), 1, pg_temp.id_de('d', 9)) ? 'choque', 'no es la que se veía';
  r := app.fn_enlace_de_la_tele('cambiar', pg_temp.id_de('d', 3), sha256(convert_to('tele a', 'UTF8')), 1, pg_temp.id_de('d', 1));
  assert r = jsonb_build_object('enlace', jsonb_build_object('id', pg_temp.id_de('d', 3), 'version_clave', 1));
  assert pg_temp.error_de('select app.tele_de_turnos(sha256(''x''), '''')') = '42501', 'la app no lee la tele: solo el servidor';
  perform app.fn_pasar_turno((app.fn_turno_jefe('Seis Costa Vela', 'conflicto')).id, null);
end $$;
reset role;

-- El otro hospital, con lo suyo.
select pg_temp.entrar('b', 'jefe');
set local role authenticated;
do $$
begin
  assert app.fn_enlace_de_la_tele('leer') = '{"enlace": null}', 'no ve la del vecino';
  perform app.fn_enlace_de_la_tele('abrir', pg_temp.id_de('d', 4), sha256(convert_to('tele b', 'UTF8')), 1);
  assert app.atencion_del_dia() -> 'turnos' = '[]' and app.atencion_del_dia() ->> 'dados' = '0' and app.atencion_del_dia() -> 'dias' = '{}';
  perform app.fn_turno_jefe('Siete Duna Cala', 'otro');
end $$;
reset role;
select pg_temp.entrar('e', 'jefe');
set local role authenticated;
do $$
begin
  assert app.fn_enlace_de_la_tele('leer') = '{"enlace": null}' and app.atencion_del_dia() -> 'turnos' = '[]', 'el otro servicio del mismo hospital tampoco';
  assert (select count(*) from public.turnos) = 0;
end $$;
reset role;

do $$
declare
  a uuid := (select id from public.turnos where servicio_id = pg_temp.id_de('a') and llamado_en is null and cerrado_en is null limit 1);
  r jsonb;
begin
  r := pg_temp.tele('a');
  assert r ->> 'estado' = 'abierta' and r -> 'ahora' = '{"numero": 6, "quien": "Seis C.", "dentro": false}' and r -> 'siguen' = '[{"numero": 5, "quien": "Cinco I."}]', format('tele del a: %s', r);
  -- Nada más que lo de la lista: ni a qué viene, ni la afiliación, ni el nombre completo.
  assert (select array_agg(k order by k) from jsonb_object_keys(r) k) = '{abre,ahora,anuncio_del_dia,anuncios,cerrada,cerrados,config,cupo,dados,estado,hoy,lista,mensaje,quedan,siguen,siguiente}';
  assert r::text !~* 'conflicto|costa|nss|curp|motivo';
  r := pg_temp.tele('b');
  assert r -> 'ahora' = 'null' and r -> 'siguen' = '[{"numero": 1, "quien": "Siete D."}]', format('tele del b: %s', r);
  assert app.tele_de_turnos(sha256('tele vieja'), '10.0.0.1') = '{"estado": "no_disponible"}', 'cambiada: la anterior ya no enseña';
  assert app.tele_de_turnos(sha256('inventada'), '10.0.0.1') = '{"estado": "no_disponible"}';
  assert (select count(*) from privado.tele_enlaces where cambiado_en is null) = 2;
  -- Pasada la hora, mientras el jefe sigue con alguien la tele sigue; al quedar solo, ya no enseña a nadie.
  update public.configuracion_servicio set turnos_atencion = turnos_atencion || '{"cierra": "00:01"}';
  assert pg_temp.tele('a') -> 'ahora' ->> 'numero' = '6' and jsonb_array_length(pg_temp.tele('a') -> 'siguen') = 1;
  r := pg_temp.tele('b');
  -- En el primer minuto del día todavía no cierra.
  assert r ->> 'estado' = 'abierta' and r -> 'ahora' = 'null' and r ? 'config'
     and (r -> 'siguen' = '[]' or (now() at time zone app.zona_horaria_servicio(pg_temp.id_de('b')))::time < '00:01'), 'cerrado el día: ' || r;
  update public.configuracion_servicio set turnos_atencion = turnos_atencion || '{"cierra": "24:00"}';
  assert jsonb_array_length(pg_temp.tele('b') -> 'siguen') = 1;
  -- El jefe del b no pasa ni ve al paciente del a.
  perform pg_temp.entrar('b', 'jefe');
  assert app.fn_pasar_turno(a, null) = '{"choque": true}';
  assert (select llamado_en is null from public.turnos where id = a), 'el del a sigue esperando';
end $$;

-- Quien prueba direcciones inventadas espera; la buena pasa siempre.
do $$
declare
  r jsonb;
begin
  for i in 1..200 loop
    r := app.tele_de_turnos(sha256(('inventada ' || i)::bytea), '10.9.9.9');
    exit when r ->> 'estado' = 'espera';
  end loop;
  assert r ->> 'estado' = 'espera', 'el freno';
  assert pg_temp.tele('a', '10.9.9.9') ->> 'estado' = 'abierta', 'la vigente no se frena';
end $$;

-- ── Fuera de la hora y del día ─────────────────────────────────────────────────
do $$
declare
  v_dia integer := extract(isodow from now() at time zone app.zona_horaria_servicio(pg_temp.id_de('a')));
begin
  update public.configuracion_servicio set turnos_atencion = jsonb_build_object('dias', jsonb_build_array(v_dia % 7 + 1), 'abre', '08:00', 'cierra', '12:00', 'cupo', 9)
   where servicio_id = pg_temp.id_de('a');
  assert pg_temp.tele('a') ->> 'quedan' = '0' and pg_temp.tele('a') ->> 'cupo' = '0', 'hoy no se atiende';
  update public.configuracion_servicio set turnos_atencion = '{}' where servicio_id = pg_temp.id_de('a');
  assert pg_temp.tele('a') ->> 'quedan' = '0', 'sin horario';
end $$;

-- ── Solo la jefatura ───────────────────────────────────────────────────────────
do $$
declare
  q text;
  f text;
begin
  foreach q in array array['residente', 'medico_base', 'computadora', 'colegiada', 'proveedor', 'moderador'] loop
    perform pg_temp.entrar('a', q);
    set local role authenticated;
    foreach f in array array['app.atencion_del_dia()', 'app.fn_pasar_turno()', 'app.fn_limite_de_turnos(current_date, 5)',
                             'app.fn_mensaje_de_turnos(''Hola a todos'')', 'app.fn_enlace_de_la_tele(''leer'')'] loop
      assert pg_temp.error_de('select ' || f) = '42501', q || ' no puede ' || f;
    end loop;
    reset role;
  end loop;
end $$;
select pg_temp.entrar('a', 'suplente');
set local role authenticated;
do $$ begin assert app.atencion_del_dia() ? 'turnos', 'el suplente, sí'; end $$;
reset role;

rollback;
\echo '1432: turnos y tele ✓'
