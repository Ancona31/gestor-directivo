-- 1468 · La lista de turnos en la tele, «Ya entró» y «Terminó». Con dos hospitales (a y b) y otro servicio del «a» (e): ninguno
-- ve ni toca la lista ni los turnos de los demás.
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
create function pg_temp.tele(h text) returns jsonb language sql as $$ select app.tele_de_turnos(sha256(convert_to('tele ' || h, 'UTF8')), '10.0.0.1') $$;
-- La lista en corto: «1 paso, 2 pasa».
create function pg_temp.lista(h text) returns text language sql as $$
  select string_agg((x ->> 'numero') || ' ' || (x ->> 'estado'), ', ') from jsonb_array_elements(nullif(pg_temp.tele(h) -> 'lista', 'null')) x $$;
grant execute on all functions in schema pg_temp to public;

set local session_replication_role = replica;
delete from public.atencion_casos;
delete from public.turnos;
delete from public.turnos_jornadas;
delete from privado.tele_enlaces;
set local session_replication_role = origin;
update public.configuracion_servicio set turnos_atencion = '{"dias":[1,2,3,4,5,6,7],"abre":"00:00","cierra":"24:00","cupo":20}';
insert into privado.tele_enlaces (id, unidad_id, servicio_id, token_hash, version_clave, creado_por)
select gen_random_uuid(), s.unidad_id, s.id, sha256(convert_to('tele ' || h, 'UTF8')), 1, (select id from public.personal p where p.servicio_id = s.id limit 1) from unnest(array['a', 'b', 'e']) h join public.servicios s on s.id = pg_temp.id_de(h);

do $$ begin assert pg_temp.tele('a') -> 'lista' = '[]', 'de fábrica sale, aunque no haya nadie'; end $$;

-- ── Quien pasa, entra y termina ───────────────────────────────────────────────
create temp table t (n integer primary key, id uuid);
grant all on t to public;
select pg_temp.entrar('b', 'jefe');
set local role authenticated;
insert into t select 9, (app.fn_turno_jefe('Nueve Duna Cala', 'otro')).id;
reset role;
select pg_temp.entrar('a', 'jefe');
set local role authenticated;
insert into t select 1, (app.fn_turno_jefe('Uno Gaviota Luna', 'otro')).id;
insert into t select 2, (app.fn_turno_jefe('Dos Brisa Coral', 'otro')).id;
insert into t select 3, (app.fn_turno_jefe('Tres Arena Mar', 'otro')).id;
reset role;

do $$
declare
  t1 uuid := (select id from t where n = 1);
  t2 uuid := (select id from t where n = 2);
  t3 uuid := (select id from t where n = 3);
  k uuid := gen_random_uuid();
begin
  assert pg_temp.lista('a') = '1 espera, 2 espera, 3 espera', pg_temp.lista('a');
  assert pg_temp.tele('a') -> 'lista' -> 0 = '{"numero": 1, "quien": "Uno G.", "estado": "espera"}', 'solo número, nombre corto y estado';
  assert app.fn_paso_del_turno(t1, 'entro') = '{"choque": true}', 'sin llamarlo no entra';
  perform app.fn_pasar_turno(null, null);
  assert pg_temp.lista('a') = '1 pasa, 2 espera, 3 espera' and pg_temp.tele('a') -> 'ahora' ->> 'dentro' = 'false';
  assert app.fn_paso_del_turno(t1, 'termino') = '{"choque": true}', 'no termina quien no ha entrado';
  assert app.fn_paso_del_turno(t1, 'entro', k) = '{"listo": true}' and app.fn_paso_del_turno(t1, 'entro', k) = '{"listo": true}', 'el mismo toque, lo mismo';
  assert app.fn_paso_del_turno(t1, 'entro') = '{"choque": true}', 'otro equipo ya lo dio';
  assert pg_temp.lista('a') = '1 dentro, 2 espera, 3 espera' and pg_temp.tele('a') -> 'ahora' ->> 'dentro' = 'true';
  assert app.atencion_del_dia() -> 'turnos' -> 0 ->> 'entro_en' is not null and app.atencion_del_dia() -> 'turnos' -> 1 -> 'entro_en' = 'null';
  -- Al terminar, la tele queda libre: nadie más pasa solo.
  assert app.fn_paso_del_turno(t1, 'termino') = '{"listo": true}' and app.fn_paso_del_turno(t1, 'termino') = '{"choque": true}';
  assert pg_temp.lista('a') = '1 paso, 2 espera, 3 espera' and pg_temp.tele('a') -> 'ahora' = 'null';
  -- El que se llama y no llega. El jefe puede llamar a otro: el estado va con cada turno, no con el número.
  perform app.fn_pasar_turno(t3, null);
  perform app.fn_pasar_turno(null, t3);
  assert pg_temp.lista('a') = '1 paso, 2 pasa, 3 no_llego', pg_temp.lista('a');
  -- Quien estaba dentro y se pasa al siguiente sin tocar «Terminó», pasó.
  perform app.fn_paso_del_turno(t2, 'entro');
  perform app.fn_pasar_turno(null, t2);
  assert pg_temp.lista('a') = '1 paso, 2 paso, 3 no_llego';
  assert pg_temp.error_de(format('select app.fn_paso_del_turno(%L, ''otro'')', t1)) = '22023' and pg_temp.error_de('select app.fn_paso_del_turno(null, ''entro'')') = '22023';
end $$;

-- ── El hospital de al lado y el otro servicio ─────────────────────────────────
do $$
declare
  t9 uuid := (select id from t where n = 9);
  h text;
begin
  assert pg_temp.lista('b') = '1 espera' and pg_temp.tele('b')::text !~ 'Uno G|Dos B|Tres A', 'cada tele, lo suyo';
  assert pg_temp.tele('e') -> 'lista' = '[]', 'el otro servicio del mismo hospital tampoco ve nada';
  perform pg_temp.entrar('b', 'jefe');
  perform app.fn_pasar_turno(t9, null);
  foreach h in array array['a', 'e'] loop
    perform pg_temp.entrar(h, 'jefe');
    assert app.fn_paso_del_turno(t9, 'entro') = '{"choque": true}', 'el turno de otro no se toca';
  end loop;
  assert pg_temp.lista('b') = '1 pasa';
end $$;

-- ── Lo que escribió queda por atender si no llegó ─────────────────────────────
do $$
declare
  v public.servicios := (select s from public.servicios s where s.id = pg_temp.id_de('a'));
  v_persona uuid := (select id from public.atencion_personas where servicio_id = v.id limit 1);
  v_turno uuid;
  v_caso uuid;
  v_entra boolean;
begin
  foreach v_entra in array array[false, true] loop
    perform pg_temp.entrar('a', 'jefe');
    v_turno := (app.fn_turno_jefe('Cuatro Playa Río', 'otro')).id;
    insert into public.atencion_casos (unidad_id, servicio_id, persona_id, motivo, texto, turno_id)
      values (v.unidad_id, v.id, v_persona, 'otro', 'Una carta', v_turno) returning id into v_caso;
    perform app.fn_pasar_turno(v_turno, null);
    if v_entra then
      perform app.fn_paso_del_turno(v_turno, 'entro');
    end if;
    perform app.fn_pasar_turno(null, v_turno);
    assert (select cerrado_en is not null from public.turnos where id = v_turno);
    assert (select atendido_en is not null from public.atencion_casos where id = v_caso) = v_entra, 'atendido solo si entró';
    update public.atencion_casos set atendido_en = now() where id = v_caso;
  end loop;
  assert pg_temp.error_de(format('update public.turnos set llamado_en = null where id = %L', v_turno)) = '23514', 'sin llamarlo no pudo entrar';
end $$;

-- ── Encender y apagar la lista ────────────────────────────────────────────────
do $$
declare
  k uuid := gen_random_uuid();
begin
  perform app.proteger_guardados(pg_temp.id_de('a'), 'acceso', true);
  perform pg_temp.entrar('a', 'jefe');
  assert app.atencion_del_dia() -> 'lista_en_tele' = 'true';
  assert app.fn_lista_en_tele(false, '{"sale": true}', k) = '{"antes": {"sale": true}}' and app.fn_lista_en_tele(false, '{"sale": true}', k) = '{"antes": {"sale": true}}';
  assert app.atencion_del_dia() -> 'lista_en_tele' = 'false' and pg_temp.tele('a') -> 'lista' = 'null' and pg_temp.tele('a')::text !~ 'Dos B|Tres A', 'apagada, no viajan los nombres';
  assert pg_temp.error_de($q$select app.fn_lista_en_tele(true, '{"sale": true}')$q$) = 'PT409', 'ya no es lo que se veía';
  assert pg_temp.error_de('select app.fn_lista_en_tele(null)') = '22023';
  assert pg_temp.lista('b') = '1 pasa' and pg_temp.tele('e') -> 'lista' = '[]', 'las de los demás siguen';
  perform app.fn_lista_en_tele(true, '{"sale": false}');
  assert pg_temp.lista('a') is not null;
end $$;

-- Solo la jefatura.
select pg_temp.entrar('a', 'residente');
set local role authenticated;
do $$
begin
  assert pg_temp.error_de('select app.fn_lista_en_tele(false)') = '42501';
  assert pg_temp.error_de(format('select app.fn_paso_del_turno(%L, ''entro'')', (select id from t where n = 2))) = '42501';
end $$;
reset role;

-- ── Cerrado el día: ni lista ni nombres ───────────────────
do $$
begin
  assert pg_temp.tele('a') -> 'cerrada' = 'false';
  update public.configuracion_servicio set turnos_atencion = turnos_atencion || '{"cierra": "00:01"}';
  assert pg_temp.tele('b') -> 'cerrada' = 'false', 'mientras el jefe sigue con alguien, sigue';
  -- En el primer minuto del día todavía no cierra.
  if (now() at time zone app.zona_horaria_servicio(pg_temp.id_de('a')))::time < '00:01' then
    return;
  end if;
  assert pg_temp.tele('a') -> 'cerrada' = 'true' and pg_temp.tele('a') -> 'lista' = '[]', 'ya no espera nadie';
  -- El jefe acaba de terminar con uno y otro espera: sigue. Si pasa el rato sin llamarlo, se cerró el día.
  perform pg_temp.entrar('a', 'jefe');
  perform app.fn_turno_jefe('Cinco Isla Mar', 'otro');
  assert pg_temp.tele('a') -> 'cerrada' = 'false' and pg_temp.tele('a')::text ~ 'Cinco I', 'entre uno y otro no se cierra';
  assert pg_temp.tele('e') -> 'cerrada' = 'true', 'lo que pasa en un servicio no abre el de al lado';
  update public.turnos set tomado_en = tomado_en - interval '2 hours', cerrado_en = cerrado_en - interval '1 hour' where cerrado_en is not null;
  assert pg_temp.tele('a') -> 'cerrada' = 'true' and pg_temp.tele('a')::text !~ 'Cinco I|Dos B', 'ni nombres';
end $$;

rollback;
