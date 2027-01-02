-- 1440 · Incapacidad: los comprobantes del paciente, su código, el turno por no haberse resuelto y los textos del jefe. Con dos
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
create function pg_temp.medico(h text) returns uuid language sql as $$
  select id from public.personal where servicio_id = pg_temp.id_de(h) and tipo = 'medico_base' and activo order by id limit 1 $$;
create function pg_temp.hacer(h text, persona uuid, tipo text, medico uuid, detalle text, empresa text, de date, a date, id uuid) returns text language sql as $$
  select app.atencion_comprobante(pg_temp.canal(h), persona, tipo, medico, detalle, empresa, de, a, id, sha256(convert_to(id::text, 'UTF8')), 1) ->> 'estado' $$;
create temp table visto (que text primary key, id uuid);
grant all on visto to public;
grant execute on all functions in schema pg_temp to public;

set local session_replication_role = replica;
delete from public.atencion_comprobantes;
delete from public.atencion_casos;
delete from public.atencion_personas;
delete from public.turnos;
delete from public.turnos_jornadas;
delete from privado.atencion_enlaces;
set local session_replication_role = origin;
update public.configuracion_servicio set turnos_atencion = '{"dias":[1,2,3,4,5,6,7],"abre":"00:00","cierra":"24:00","cupo":1}';
insert into privado.atencion_enlaces (id, unidad_id, servicio_id, token_hash, version_clave)
select gen_random_uuid(), s.unidad_id, s.id, pg_temp.canal(h), 1 from unnest(array['a', 'b', 'e']) h join public.servicios s on s.id = pg_temp.id_de(h);
insert into visto
select que, (app.atencion_entrar(pg_temp.canal(h), nombre, '1234567890', x || app.digito_verificador_curp(x), '10.0.0.1') ->> 'persona')::uuid
  from (values ('maria', 'a', 'María Gaviota Luna', 'XAAX900101HYNXXX0'), ('hijo', 'a', 'Beto Gaviota Luna', 'XABX900101HYNXXX0'),
               ('maria_b', 'b', 'María Gaviota Luna', 'XAAX900101HYNXXX0')) v(que, h, nombre, x);

-- ── El comprobante ─────────────────────────────────────────────────────────────
do $$
declare
  k bytea := pg_temp.canal('a');
  m uuid := (select id from visto where que = 'maria');
  h uuid := (select id from visto where que = 'hijo');
  d uuid := pg_temp.medico('a');
  c1 uuid := gen_random_uuid();
  c2 uuid := gen_random_uuid();
  r jsonb;
  malo text;
begin
  assert d is not null and pg_temp.medico('b') is not null, 'hay médicos';
  assert pg_temp.hacer('a', m, 'error', d, ' Dice 3 y debe decir 5 ', ' Empresa   Ficticia ', '2026-01-01', '2026-01-02', c1) = 'listo';
  assert (select detalle = 'Dice 3 y debe decir 5' and empresa = 'Empresa Ficticia' and de is null and numero = 1 and vence = fecha + 30
            from public.atencion_comprobantes where id = c1), 'solo lo que ese tipo pide';
  assert pg_temp.hacer('a', m, 'error', d, 'Dice 3 y debe decir 6', 'Empresa Ficticia', null, null, c1) = 'listo', 'se corrige';
  assert pg_temp.hacer('a', m, 'error', d, 'Otro', 'Empresa Ficticia', null, null, c2) = 'otro', 'uno vigente de cada tipo';
  assert (select count(*) = 1 and min(numero) = 1 and min(detalle) like '%6' from public.atencion_comprobantes where persona_id = m), 'mismo folio';
  assert pg_temp.hacer('a', m, 'dias', d, null, 'Empresa Ficticia', '2026-12-10', '2026-12-10', c2) = 'listo', 'un solo día vale';
  assert pg_temp.hacer('a', h, 'st2', d, 'x', 'x', null, null, gen_random_uuid()) = 'listo';
  assert (select numero = 3 and empresa is null from public.atencion_comprobantes where persona_id = h), 'el folio es del servicio';
  -- Lo que falta, o un médico de otro servicio u otro hospital.
  foreach malo in array array[
    format('%L, ''error'', %L, ''a'', ''Empresa'', null, null', m, d), format('%L, ''error'', %L, ''Dice mal'', '''', null, null', m, d),
    format('%L, ''dias'', %L, null, ''Empresa'', ''2026-12-10'', ''2026-12-09''', m, d), format('%L, ''dias'', %L, null, ''Empresa'', ''2026-12-10'', null', m, d),
    format('%L, ''queja'', %L, null, null, null, null', m, d), format('%L, ''st2'', null, null, null, null, null', m),
    format('%L, ''st2'', %L, null, null, null, null', m, pg_temp.medico('b')), format('%L, ''st2'', %L, null, null, null, null', m, (select id from public.personal where servicio_id = pg_temp.id_de('a') and tipo = 'residente' limit 1))] loop
    assert pg_temp.error_de(format('select pg_temp.hacer(''a'', %s, gen_random_uuid())', malo)) = '22023', malo;
  end loop;
  -- Por la dirección de otro servicio no es nadie.
  assert pg_temp.hacer('b', m, 'st2', pg_temp.medico('b'), null, null, null, null, gen_random_uuid()) is null;
  assert app.atencion_turno_incapacidad(pg_temp.canal('e'), m, 'pago') is null;

  -- Lo que lee el paciente: lo suyo, los médicos de ese servicio y los textos.
  r := app.atencion_inicio(k, m);
  assert (select array_agg(x order by x) from jsonb_object_keys(r) x)
    = '{abre,cerrados,cirugia,comprobantes,config,conocido,cupo,dados,hoy,medicos,mensaje,nombre,paso,piso,quedan,quitado,respuesta,telefono,textos,turno}', r::text;
  assert jsonb_array_length(r -> 'comprobantes') = 2 and r -> 'comprobantes' -> 0 ->> 'tipo' = 'dias' and r -> 'textos' = 'null';
  assert (select bool_and(p.servicio_id = pg_temp.id_de('a') and p.tipo = 'medico_base' and p.activo) and count(*) > 0
            from jsonb_array_elements(r -> 'medicos') x join public.personal p on p.id = (x ->> 'id')::uuid), 'médicos de ese servicio';
  assert app.atencion_inicio(pg_temp.canal('b'), (select id from visto where que = 'maria_b')) -> 'comprobantes' = '[]', 'la misma persona en el otro hospital, no';

  -- El código abre solo esa hoja, con lo permitido y con quien la firma.
  r := app.atencion_documento(sha256(convert_to(c1::text, 'UTF8')), '10.0.0.1');
  assert (select array_agg(x order by x) from jsonb_object_keys(r -> 'documento') x)
    = '{a,agregado,anio,de,detalle,empresa,fecha,medico,nss,numero,paciente,tipo,vence}', r::text;
  assert (select array_agg(x order by x) from jsonb_object_keys(r -> 'identidad') x) = '{instituciones,logo,logo_secundario,servicio,unidad}';
  assert r -> 'documento' ->> 'paciente' = 'María Gaviota Luna' and r -> 'identidad' ->> 'servicio' = (select nombre from public.servicios where id = pg_temp.id_de('a'));
  assert app.atencion_documento(sha256('inventada'), '10.0.0.1') = '{"estado": "no_disponible"}';
  -- Vencido: ni el código ni la lista, y puede hacer otro con otro folio.
  update public.atencion_comprobantes set fecha = fecha - 40, vence = vence - 40 where id = c1;
  assert app.atencion_documento(sha256(convert_to(c1::text, 'UTF8')), '10.0.0.1') = '{"estado": "no_disponible"}';
  assert jsonb_array_length(app.atencion_inicio(k, m) -> 'comprobantes') = 1;
  c1 := gen_random_uuid();
  assert pg_temp.hacer('a', m, 'error', d, 'Dice mal', 'Empresa Ficticia', null, null, c1) = 'listo';
  assert (select numero = 4 from public.atencion_comprobantes where id = c1);

  -- «¿Ya fue y no se resolvió?»
  assert pg_temp.error_de(format('select app.atencion_turno_incapacidad(%L, %L, ''error'')', k, m)) = '22023', 'primero, el teléfono';
  perform app.atencion_contacto(k, m, '5550000014', null);
  perform app.atencion_contacto(k, h, '5550000077', null);
  assert pg_temp.error_de(format('select app.atencion_turno_incapacidad(%L, %L, ''otra'')', k, m)) = '22023';
  assert app.atencion_turno_incapacidad(k, m, 'error') ->> 'turno' = '1' and app.atencion_turno_incapacidad(k, m, 'error') ->> 'turno' = '1';
  assert app.atencion_turno_incapacidad(k, h, 'pago') = '{"estado": "listo", "turno": null}', 'ya no hay turnos';
  assert (select count(*) from public.atencion_casos) = 1, 'sin turno no queda nada en la lista del jefe';
end $$;

-- ── El jefe ────────────────────────────────────────────────────────────────────
select pg_temp.entrar('a', 'jefe');
set local role authenticated;
do $$
declare
  r jsonb := app.atencion_del_dia();
  c jsonb := r -> 'turnos' -> 0 -> 'caso';
  t constant jsonb := '{"error": {"donde": "Su médico", "lleva": "Una copia", "mas": ""}}';
  k uuid := gen_random_uuid();
  malo jsonb;
begin
  assert c ->> 'opcion' = 'error' and c -> 'texto' = 'null' and c ->> 'medico' is not null and r -> 'textos' = 'null', 'el caso: ' || c;
  perform app.fn_textos_de_incapacidad(t, '{"error": null}', k);
  perform app.fn_textos_de_incapacidad(t, '{"error": null}', k);
  perform app.fn_textos_de_incapacidad('{"st2": {"donde": "Su médico", "obligatorio": "La ST-7"}}', '{"st2": null}');
  assert app.atencion_del_dia() -> 'textos' = t || '{"st2": {"donde": "Su médico", "obligatorio": "La ST-7"}}', 'cada opción por su lado';
  foreach malo in array array['{}', '[]', '{"otra": {"donde": "Aquí"}}', '{"pago": {"donde": ""}}', '{"pago": {"donde": "Aquí", "obligatorio": "x"}}',
    '{"st2": {"donde": "Aquí"}}', '{"pago": {"donde": " Aquí"}}', '{"pago": {"donde": "Aquí", "nota": "x"}}', '{"pago": "Aquí"}',
    jsonb_build_object('error', jsonb_build_object('donde', 'Aquí', 'mas', repeat('x', 161)))]::jsonb[] loop
    assert pg_temp.error_de(format('select app.fn_textos_de_incapacidad(%L)', malo)) = '22023', malo::text;
  end loop;
  assert (select count(*) from public.atencion_comprobantes) = 4;
  assert pg_temp.error_de('insert into public.atencion_comprobantes default values') = '42501';
  assert pg_temp.error_de('select app.atencion_documento(''\x00'', null)') = '42501', 'lo público solo lo llama el servidor';
end $$;
reset role;
do $$
begin
  assert app.atencion_inicio(pg_temp.canal('a'), (select id from visto where que = 'maria')) -> 'textos' -> 'error' ->> 'donde' = 'Su médico', 'lo lee el paciente';
  assert app.atencion_inicio(pg_temp.canal('b'), (select id from visto where que = 'maria_b')) -> 'textos' = 'null', 'el otro hospital, no';
  perform app.proteger_guardados(pg_temp.id_de('a'), 'acceso', true);
  perform pg_temp.entrar('a', 'jefe');
  assert pg_temp.error_de($q$select app.fn_textos_de_incapacidad('{"error": {"donde": "Otro lado"}}', '{"error": null}')$q$) = 'PT409', 'ya no es lo que se veía';
  assert pg_temp.error_de($q$select app.fn_textos_de_incapacidad('{"dias": {"donde": "Otro lado"}}', '{"dias": null}')$q$) = 'bien', 'otra opción sí';
end $$;

-- El otro hospital, el otro servicio y quien no es jefe: no ven los comprobantes.
do $$
declare
  h text;
begin
  foreach h in array array['b', 'e'] loop
    perform pg_temp.entrar(h, 'jefe');
    execute 'set local role authenticated';
    assert (select count(*) from public.atencion_comprobantes) = 0 and app.atencion_del_dia() -> 'textos' = 'null';
    execute 'reset role';
  end loop;
  perform pg_temp.entrar('a', 'residente');
  execute 'set local role authenticated';
  assert (select count(*) from public.atencion_comprobantes) = 0, 'solo el jefe';
  assert pg_temp.error_de($q$select app.fn_textos_de_incapacidad('{"pago": {"donde": "Aquí"}}')$q$) = '42501';
  execute 'reset role';
end $$;

-- Corrige su comprobante: el jefe lo ve en vivo, y el vecino no recibe nada. Vencido, ya no dice con quién iba.
create function pg_temp.version(h text) returns text language plpgsql as $$
begin
  perform pg_temp.entrar(h, 'jefe');
  return app.en_vivo_version();
end $$;
select pg_temp.version('a') as antes_a, pg_temp.version('b') as antes_b \gset
savepoint corrige;
update public.atencion_comprobantes set detalle = 'Dice otra cosa'
 where persona_id = (select id from visto where que = 'maria') and tipo = 'error' and vence >= current_date;
release corrige;
select pg_temp.version('a') <> :'antes_a' and pg_temp.version('b') = :'antes_b' as en_vivo \gset
\if :en_vivo
\else
  \echo 'Corregir un comprobante no se ve en vivo'
  select 1/0;
\endif
do $$
begin
  perform pg_temp.entrar('a', 'jefe');
  assert app.atencion_del_dia() -> 'turnos' -> 0 -> 'caso' ->> 'medico' is not null;
  update public.atencion_comprobantes set fecha = fecha - 40, vence = vence - 40 where tipo = 'error' and vence >= current_date;
  assert app.atencion_del_dia() -> 'turnos' -> 0 -> 'caso' -> 'medico' = 'null', 'el de hace meses no cuenta';
end $$;

-- Con turno de Incapacidad pide otra cosa: es el mismo turno, y lo otro queda en la lista del jefe.
do $$
declare
  r jsonb;
begin
  assert app.atencion_escribir(pg_temp.canal('a'), (select id from visto where que = 'maria'), 'otro', 'Una carta', true) ->> 'turno' = '1';
  perform pg_temp.entrar('a', 'jefe');
  r := app.atencion_del_dia();
  assert r -> 'turnos' -> 0 -> 'caso' ->> 'motivo' = 'incapacidad' and r -> 'casa' -> 0 ->> 'texto' = 'Una carta', 'nada se esconde: ' || r;
end $$;
rollback;
