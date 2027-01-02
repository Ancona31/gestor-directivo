-- 1439 · La entrada del paciente: identificarse, contacto, «Otro asunto», el turno con el QR y lo que contesta el jefe. Con dos
-- hospitales (a y b) y otro servicio del «a» (e): por la dirección de uno no se lee ni se toca nada de los demás.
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
create function pg_temp.canal(h text) returns bytea language sql as $$ select sha256(convert_to('canal ' || h, 'UTF8')) $$;
create function pg_temp.entra(h text, nombre text, nss text, curp text, ip text default '10.0.0.1', aparato bytea default sha256('uno')) returns uuid language sql as $$
  select (app.atencion_entrar(pg_temp.canal(h), nombre, nss, curp, ip, aparato) ->> 'persona')::uuid $$;
-- CURP ficticias con su dígito.
create function pg_temp.curp(letra text) returns text language sql as $$
  select x || app.digito_verificador_curp(x) from (select 'X' || 'A' || letra || 'X900101HYNXXX0' as x) y $$;
create temp table visto (que text primary key, id uuid);
grant all on visto to public;
grant execute on all functions in schema pg_temp to public;

set local session_replication_role = replica;
delete from public.atencion_casos;
delete from public.atencion_personas;
delete from public.turnos;
delete from public.turnos_jornadas;
delete from privado.atencion_enlaces;
delete from privado.tele_enlaces;
set local session_replication_role = origin;
update public.configuracion_servicio set turnos_atencion = '{"dias":[1,2,3,4,5,6,7],"abre":"00:00","cierra":"24:00","cupo":3}', turnos_mensaje = null;

-- ── La dirección sale de la tele del servicio, una sola vez ────────────────────
insert into privado.tele_enlaces (id, unidad_id, servicio_id, token_hash, version_clave, creado_por)
select gen_random_uuid(), p.unidad_id, p.servicio_id, sha256(convert_to('tele ' || h, 'UTF8')), 1, p.id
  from unnest(array['a', 'b', 'e']) h
 cross join lateral (select x.* from public.personal x where x.servicio_id = pg_temp.id_de(h) limit 1) p;
do $$
declare
  r jsonb;
begin
  foreach r in array array['"a"', '"b"', '"e"']::jsonb[] loop
    assert app.atencion_canal_de_la_tele(sha256(convert_to('tele ' || (r #>> '{}'), 'UTF8')), 1) is null, 'aún no hay';
    perform app.atencion_canal_de_la_tele(sha256(convert_to('tele ' || (r #>> '{}'), 'UTF8')), 1, gen_random_uuid(), pg_temp.canal(r #>> '{}'));
  end loop;
  r := app.atencion_canal_de_la_tele(sha256('tele a'), 1);
  assert app.atencion_canal_de_la_tele(sha256('tele a'), 1, gen_random_uuid(), sha256('otra')) = r, 'si ya hay, la misma';
  assert app.atencion_canal_de_la_tele(sha256('inventada'), 1, gen_random_uuid(), sha256('otra')) is null, 'sin tele, ninguna';
  r := app.atencion_canal(pg_temp.canal('a'), '10.0.0.1');
  assert r ->> 'estado' = 'abierta' and r ->> 'quedan' = '3' and r ->> 'servicio' = (select nombre from public.servicios where id = pg_temp.id_de('a')), 'canal: ' || r;
  assert app.atencion_canal(sha256('inventada'), '10.0.0.1') = '{"estado": "no_disponible"}';
end $$;

-- ── Identificarse ──────────────────────────────────────────────────────────────
do $$
declare
  c text := pg_temp.curp('A');
  m uuid := pg_temp.entra('a', 'María Gaviota Luna', '1234567890', c);
begin
  assert app.curp_valida(c), 'la CURP de prueba vale: ' || c;
  assert m is not null and pg_temp.entra('a', '  MARIA  gaviota luna ', '1234 56 7890 1F1990OR', lower(c)) = m and pg_temp.entra('a', 'Gaviota Luna María', '1234567890', c) = m, 'es la misma aunque lo escriba distinto';
  assert (select agregado from public.atencion_personas where id = m) = '1F1990OR';
  assert pg_temp.entra('a', 'Otra Gaviota Luna', '1234567890', c) <> m, 'con otro nombre es otra';
  assert pg_temp.entra('b', 'María Gaviota Luna', '1234567890', c) <> m and pg_temp.entra('e', 'María Gaviota Luna', '1234567890', c) <> m, 'cada servicio, lo suyo';
  assert pg_temp.error_de($q$select pg_temp.entra('a', 'María Gaviota', '123', pg_temp.curp('A'))$q$) = '22023', 'afiliación';
  assert pg_temp.error_de($q$select pg_temp.entra('a', 'María Gaviota', '1234567890', 'XXXX')$q$) = '22023', 'CURP';
  assert pg_temp.error_de($q$select pg_temp.entra('a', 'María', '1234567890', pg_temp.curp('A'))$q$) = '22023', 'nombre completo';
  insert into visto values ('maria', m), ('maria_b', pg_temp.entra('b', 'María Gaviota Luna', '1234567890', c)),
    ('hijo', pg_temp.entra('a', 'Beto Gaviota Luna', '1234567890', pg_temp.curp('B')));
end $$;

-- ── Contacto y «Otro asunto» ───────────────────────────────────────────────────
do $$
declare
  k bytea := pg_temp.canal('a');
  m uuid := (select id from visto where que = 'maria');
  h uuid := (select id from visto where que = 'hijo');
  r jsonb;
begin
  assert pg_temp.error_de(format('select app.atencion_escribir(%L, %L, ''otro'', ''Una carta'', false)', k, m)) = '22023', 'primero, el teléfono';
  assert pg_temp.error_de(format('select app.atencion_contacto(%L, %L, ''555000001'', null)', k, m)) = '22023', 'nueve números';
  assert pg_temp.error_de(format('select app.atencion_contacto(%L, %L, ''55500000111'', null)', k, m)) = '22023', 'once';
  assert pg_temp.error_de(format('select app.atencion_contacto(%L, %L, ''5550000014'', ''maria'')', k, m)) = '22023', 'correo sin @';
  assert pg_temp.error_de(format('select app.atencion_contacto(%L, %L, ''5550000014'', ''maria@ejemplo'')', k, m)) = '22023', 'sin dominio';
  perform app.atencion_contacto(k, m, '5550000014', ' Maria@Ejemplo.mx ');
  perform app.atencion_contacto(k, m, '5550000014', '');
  assert (select correo = 'maria@ejemplo.mx' and telefono_antes is null from public.atencion_personas where id = m), 'vacío no lo borra; el mismo teléfono no es cambio';
  perform app.atencion_contacto(k, m, '5550000099', null);
  perform app.atencion_contacto(k, h, '5550000077', null);
  -- Desde su casa: sin turno.
  assert app.atencion_escribir(k, m, 'otro', 'Necesito una carta', false) = '{"estado": "listo", "turno": null}';
  assert app.atencion_escribir(k, m, 'otro', 'Necesito una carta para mi trabajo', false) ->> 'estado' = 'listo';
  assert (select count(*) = 1 and min(texto) like '%trabajo' from public.atencion_casos where persona_id = m), 'uno abierto: queda lo último';
  assert pg_temp.error_de(format('select app.atencion_escribir(%L, %L, ''conflicto'', ''Una queja'', false)', k, m)) = '22023', 'las quejas todavía no';
  -- Lo que lee el paciente, completo.
  r := app.atencion_inicio(k, m);
  assert (select array_agg(x order by x) from jsonb_object_keys(r) x) = '{abre,cerrados,cirugia,comprobantes,config,conocido,cupo,dados,hoy,medicos,mensaje,nombre,paso,piso,quedan,quitado,respuesta,telefono,textos,turno}';
  assert r ->> 'telefono' = '0099' and r::text !~ '5550000|ejemplo\.mx|1234567890' and r -> 'turno' = 'null', 'solo los últimos 4: ' || r;
  -- Por la dirección de otro servicio no es nadie.
  assert app.atencion_inicio(pg_temp.canal('b'), m) is null and app.atencion_inicio(pg_temp.canal('e'), m) is null;
  assert app.atencion_contacto(pg_temp.canal('b'), m, '5550000000', null) is null and app.atencion_escribir(pg_temp.canal('b'), m, 'otro', 'Hola', true) is null;
  -- Con el QR: turno; la hija y la madre comparten afiliación y cada quien tiene el suyo.
  assert app.atencion_escribir(k, m, 'otro', 'Necesito una carta para mi trabajo', true) ->> 'turno' = '1';
  assert app.atencion_escribir(k, m, 'otro', 'Necesito una carta para mi trabajo', true) ->> 'turno' = '1', 'repetirlo no da otro';
  assert app.atencion_escribir(k, h, 'otro', 'Otra carta', true) ->> 'turno' = '2';
  r := app.atencion_inicio(k, h) -> 'turno';
  assert r = '{"numero": 2, "quien": "Beto G.", "pasa": false, "antes": 1}', 'hay una antes: ' || r;
end $$;

-- ── El jefe ────────────────────────────────────────────────────────────────────
select pg_temp.entrar('a', 'jefe');
set local role authenticated;
do $$
declare
  r jsonb := app.atencion_del_dia();
  c jsonb := r -> 'turnos' -> 0 -> 'caso';
  t1 uuid := (r -> 'turnos' -> 0 ->> 'id')::uuid;
  t2 uuid := (r -> 'turnos' -> 1 ->> 'id')::uuid;
  v_caso2 uuid := (r -> 'turnos' -> 1 -> 'caso' ->> 'id')::uuid;
  k uuid := gen_random_uuid();
begin
  assert c ->> 'texto' like 'Necesito%' and c ->> 'telefono' = '5550000099' and c ->> 'telefono_antes' = '5550000014' and c ->> 'correo' = 'maria@ejemplo.mx', 'el caso: ' || c;
  assert r -> 'casa' = '[]' and r -> 'respuestas' = 'null', 'con turno de hoy no sale abajo';
  assert app.fn_contestar_caso((c ->> 'id')::uuid, ' Venga el lunes. ', null, k) = '{"listo": true}';
  assert app.fn_contestar_caso((c ->> 'id')::uuid, ' Venga el lunes. ', null, k) = '{"listo": true}', 'el mismo toque';
  assert app.fn_contestar_caso((c ->> 'id')::uuid, 'Otra cosa', null) = '{"choque": true}', 'otro equipo que no la veía no la pisa';
  assert app.fn_contestar_caso((c ->> 'id')::uuid, 'Venga el martes.', 'Venga el lunes.') = '{"listo": true}';
  assert pg_temp.error_de(format('select app.fn_contestar_caso(%L, ''a'')', c ->> 'id')) = '22023';
  perform app.fn_pasar_turno(null, null);
  perform app.fn_paso_del_turno(t1, 'entro');
  perform app.fn_pasar_turno(null, t1);
  perform app.fn_paso_del_turno(t2, 'entro');
  perform app.fn_pasar_turno(null, t2);
  assert (select bool_and(atendido_en is not null) from public.atencion_casos), 'al terminar, los dos quedan atendidos';
  r := app.atencion_del_dia();
  assert r -> 'turnos' = '[]' and r -> 'casa' = '[]';
  perform app.fn_respuestas_de_atencion('["Venga el lunes."]', '{"respuestas": null}');
  assert app.atencion_del_dia() -> 'respuestas' = '["Venga el lunes."]';
  assert pg_temp.error_de($q$select app.fn_respuestas_de_atencion('["Mía."]', '{}')$q$) = '22023', 'falta lo que se veía';
  assert pg_temp.error_de($q$select app.fn_respuestas_de_atencion('["a"]')$q$) = '22023';
  assert pg_temp.error_de('select app.atencion_inicio(''\x00'', gen_random_uuid())') = '42501', 'lo público solo lo llama el servidor';
  assert pg_temp.error_de('insert into public.atencion_casos default values') = '42501';
end $$;
reset role;
-- «Gracias por venir», solo a quien entró hoy; a quien no llegó, o si es de otro día, no.
do $$
declare
  m uuid := (select id from visto where que = 'maria');
  k bytea := pg_temp.canal('a');
  t uuid := (select turno_id from public.atencion_personas where id = m);
begin
  assert app.atencion_inicio(k, m) -> 'paso' = 'true' and app.atencion_inicio(k, m) -> 'turno' = 'null', 'entró';
  set local session_replication_role = replica;
  update public.turnos_jornadas set fecha = fecha - 1 where id = (select jornada_id from public.turnos where id = t);
  assert app.atencion_inicio(k, m) -> 'paso' = 'false', 'de otro día';
  update public.turnos_jornadas set fecha = fecha + 1 where id = (select jornada_id from public.turnos where id = t);
  update public.turnos set entro_en = null where id = t;
  assert app.atencion_inicio(k, m) -> 'paso' = 'false', 'no llegó';
  raise exception 'deshace' using errcode = 'GT999';
exception when sqlstate 'GT999' then null;
end $$;
-- Con la protección encendida, dos equipos no se pisan las respuestas.
do $$
begin
  perform app.proteger_guardados(pg_temp.id_de('a'), 'acceso', true);
  perform pg_temp.entrar('a', 'jefe');
  assert pg_temp.error_de($q$select app.fn_respuestas_de_atencion('["Mía."]', '{"respuestas": null}')$q$) = 'PT409', 'ya no es lo que se veía';
  assert app.atencion_del_dia() -> 'respuestas' = '["Venga el lunes."]';
end $$;
do $$
declare
  k bytea := pg_temp.canal('a');
  m uuid := (select id from visto where que = 'maria');
  r jsonb := app.atencion_inicio(k, m);
begin
  assert r -> 'respuesta' ->> 'texto' = 'Venga el martes.' and r -> 'turno' = 'null', 'lee lo que le contestaron';
  assert app.atencion_inicio(k, (select id from visto where que = 'hijo')) -> 'respuesta' = 'null', 'solo lo suyo';
  assert app.atencion_inicio(pg_temp.canal('b'), (select id from visto where que = 'maria_b')) -> 'respuesta' = 'null', 'la misma persona en el otro hospital, tampoco';
  -- Escribe otra vez: otro caso, con lo de antes a la vista del jefe. Cupo de 3: el tercero entra y el cuarto ya no.
  assert app.atencion_escribir(k, m, 'otro', 'Otra carta', true) ->> 'turno' = '3';
  perform app.atencion_contacto(k, (select id from visto where que = 'hijo'), '5550000077', null);
  assert app.atencion_escribir(k, (select id from visto where que = 'hijo'), 'otro', 'Llegué tarde', true) = '{"estado": "listo", "turno": null}', 'sin turno, queda escrito';
end $$;

select pg_temp.entrar('a', 'jefe');
set local role authenticated;
do $$
declare
  r jsonb := app.atencion_del_dia();
begin
  assert r -> 'turnos' -> 0 -> 'caso' -> 'antes' -> 0 ->> 'acuerdo' = 'Venga el martes.', 'antes: ' || r;
  assert jsonb_array_length(r -> 'casa') = 1 and r -> 'casa' -> 0 ->> 'texto' = 'Llegué tarde';
end $$;
reset role;

-- El otro hospital y el otro servicio: ni ven ni contestan.
do $$
declare
  c uuid := (select id from public.atencion_casos where texto = 'Llegué tarde');
  h text;
begin
  foreach h in array array['b', 'e'] loop
    perform pg_temp.entrar(h, 'jefe');
    execute 'set local role authenticated';
    assert app.atencion_del_dia() -> 'casa' = '[]' and app.atencion_del_dia() -> 'respuestas' = 'null';
    assert (select count(*) from public.atencion_casos) = 0;
    assert not exists (select from public.atencion_personas where servicio_id = pg_temp.id_de('a'));
    assert pg_temp.error_de(format('select app.fn_contestar_caso(%L, ''No es mío'')', c)) = 'P0002';
    execute 'reset role';
  end loop;
  assert (select respuesta is null from public.atencion_casos where id = c);
end $$;

-- Un turno que ese día no pasó: al otro día, a la lista de quienes escribieron.
do $$
begin
  update public.turnos_jornadas set fecha = fecha - 1 where servicio_id = pg_temp.id_de('a');
  perform pg_temp.entrar('a', 'jefe');
  assert jsonb_array_length(app.atencion_del_dia() -> 'casa') = 2;
end $$;

-- Probar combinaciones se frena; quien ya entró pasa siempre.
do $$
declare
  r jsonb;
begin
  for i in 1..20 loop
    r := app.atencion_entrar(pg_temp.canal('a'), 'Prueba ' || chr(64 + i) || 'x', '1234567890', pg_temp.curp('A'), '10.7.7.7', sha256('uno'));
    exit when r ? 'estado';
  end loop;
  assert r = '{"estado": "espera"}', 'el freno: ' || r;
  assert not exists (select from privado.limites_intentos where clave like '%1234567890%')
     and exists (select from privado.limites_intentos where clave ~ '^atencion:[0-9a-f]{64}$'), 'la cuenta no guarda de quién es';
  assert pg_temp.entra('a', 'María Gaviota Luna', '1234567890', pg_temp.curp('A'), '10.7.7.7') = (select id from visto where que = 'maria');
end $$;

-- ── La dirección, para el jefe: la mira, la crea si falta y la cambia ──────────
select pg_temp.entrar('a', 'jefe');
set local role authenticated;
do $$
declare
  r jsonb := app.fn_enlace_del_paciente('leer');
  v uuid := (r -> 'enlace' ->> 'id')::uuid;
begin
  assert (select array_agg(x order by x) from jsonb_object_keys(r) x) = '{enlace,hospital,servicio}' and r ->> 'servicio' <> '', 'leer: ' || r;
  assert app.fn_enlace_del_paciente('abrir', gen_random_uuid(), sha256('otra'), 1) = r, 'si ya hay, la misma que trae la tele';
  assert app.fn_enlace_del_paciente('cambiar', gen_random_uuid(), sha256('otra'), 1, gen_random_uuid()) ? 'choque', 'no es la que se veía';
  assert pg_temp.error_de(format('select app.fn_enlace_del_paciente(''cambiar'', null, null, 1, %L)', v)) = '22023';
  assert pg_temp.error_de('select app.fn_enlace_del_paciente(''borrar'')') = '22023';
  r := app.fn_enlace_del_paciente('cambiar', gen_random_uuid(), sha256('canal nueva'), 1, v);
  assert (r -> 'enlace' ->> 'id')::uuid <> v and not r ? 'choque';
end $$;
reset role;
do $$
declare
  m uuid := (select id from visto where que = 'maria');
  h text;
begin
  assert app.atencion_canal(pg_temp.canal('a'), '10.0.0.2') = '{"estado": "no_disponible"}' and app.atencion_inicio(pg_temp.canal('a'), m) is null, 'la anterior ya no abre';
  assert app.atencion_escribir(pg_temp.canal('a'), m, 'otro', 'Hola', true) is null, 'ni escribe';
  assert app.atencion_inicio(sha256('canal nueva'), m) ->> 'nombre' is not null, 'lo suyo sigue, con la nueva';
  assert app.atencion_canal_de_la_tele(sha256('tele a'), 1) ->> 'id' = (app.atencion_canal(sha256('canal nueva'), '10.0.0.2') ->> 'id'), 'el QR de la tele trae la nueva';
  foreach h in array array['b', 'e'] loop
    assert app.atencion_canal(pg_temp.canal(h), '10.0.0.2') ->> 'estado' = 'abierta', 'la del vecino no se tocó';
    perform pg_temp.entrar(h, 'jefe');
    assert app.fn_enlace_del_paciente('cambiar', gen_random_uuid(), sha256('x'), 1, (app.atencion_canal(sha256('canal nueva'), '10.0.0.2') ->> 'id')::uuid) ? 'choque', 'ni la cambia él';
  end loop;
  foreach h in array array['residente', 'medico_base', 'computadora', 'colegiada', 'proveedor', 'moderador'] loop
    perform pg_temp.entrar('a', h);
    assert pg_temp.error_de('select app.fn_enlace_del_paciente(''leer'')') = '42501', h || ' no puede';
  end loop;
end $$;
do $$ begin raise notice '1439: entrada del paciente ✓'; end $$;
rollback;
