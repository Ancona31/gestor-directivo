-- 1526 · La jefatura apaga la página de los pacientes: nada de lo que se abre sin cuenta contesta, y al encender todo sigue como estaba.
-- Con dos hospitales (a y b) y otro servicio del «a» (e): apagar uno no toca a los demás.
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
create function pg_temp.hoja(h text, que text) returns bytea language sql as $$ select sha256(convert_to(que || h, 'UTF8')) $$;
create function pg_temp.curp() returns text language sql as $$ select x || app.digito_verificador_curp(x) from (values ('XAAX900101MYNXXX0')) v(x) $$;
create function pg_temp.entra(h text) returns jsonb language sql as $$
  select app.atencion_entrar(pg_temp.canal(h), 'María Gaviota Luna', '1234567890', pg_temp.curp(), '10.0.0.1', sha256('uno')) $$;
create temp table quien (h text primary key, id uuid, queja uuid, medico uuid);
create temp table antes (h text primary key, inicio jsonb, queja jsonb, comprobante jsonb, solicitud jsonb, tele jsonb);
grant all on quien, antes to public;
grant execute on all functions in schema pg_temp to public;

set local session_replication_role = replica;
delete from public.atencion_comprobantes;
delete from public.atencion_casos;
delete from public.atencion_quejas;
delete from public.atencion_personas;
delete from public.turnos;
delete from public.turnos_jornadas;
delete from privado.atencion_enlaces;
delete from privado.atencion_pagina;
delete from privado.tele_enlaces;
update public.estancias set egreso_en = now(), egreso_tipo = (enum_range(null::public.tipo_egreso))[1];
set local session_replication_role = origin;
update public.configuracion_servicio set turnos_atencion = '{"dias":[1,2,3,4,5,6,7],"abre":"00:00","cierra":"24:00","cupo":9}';
insert into privado.atencion_enlaces (id, unidad_id, servicio_id, token_hash, version_clave)
select pg_temp.id_de(h, 40), s.unidad_id, s.id, pg_temp.canal(h), 1 from unnest(array['a', 'b', 'e']) h join public.servicios s on s.id = pg_temp.id_de(h);
insert into privado.tele_enlaces (id, unidad_id, servicio_id, token_hash, version_clave, creado_por)
select pg_temp.id_de(h, 41), s.unidad_id, s.id, pg_temp.hoja(h, 'tele'), 1, pg_temp.id_de(h) from unnest(array['a', 'b', 'e']) h join public.servicios s on s.id = pg_temp.id_de(h);

-- Cada quien con su teléfono, su turno, su comprobante, su queja y su solicitud.
do $$
declare
  quien_va text;
  h text;
  k bytea;
  p uuid;
  m uuid;
  q uuid;
begin
  foreach h in array array['a', 'b', 'e'] loop
    quien_va := h;
    k := pg_temp.canal(h);
    p := (pg_temp.entra(h) ->> 'persona')::uuid;
    m := pg_temp.id_de(h, 4);
    perform app.atencion_contacto(k, p, '5550000014', null);
    q := (app.atencion_queja(k, p, m, 'Me gritó', app.hoy_del_servicio(pg_temp.id_de(h))) ->> 'id')::uuid;
    assert app.atencion_cambio_de_medico(k, p, q, 'Otra opinión', pg_temp.hoja(h, 'solicitud'), 1) ->> 'estado' = 'listo';
    assert app.atencion_comprobante(k, p, 'st2', m, null, null, null, null, gen_random_uuid(), pg_temp.hoja(h, 'comprobante'), 1) ->> 'estado' = 'listo';
    perform app.atencion_escribir(k, p, 'otro', 'Quiero hablar', true);
    insert into quien values (h, p, q, m);
    insert into antes select h, app.atencion_inicio(k, p), app.atencion_su_queja(k, p, q), app.atencion_documento(pg_temp.hoja(h, 'comprobante'), '10.0.0.1'),
      app.atencion_documento(pg_temp.hoja(h, 'solicitud'), '10.0.0.1'), app.tele_de_turnos(pg_temp.hoja(h, 'tele'), '10.0.0.1');
    assert (select a.inicio -> 'turno' ->> 'numero' = '1' and a.comprobante ->> 'estado' = 'abierta' and a.solicitud ->> 'estado' = 'abierta' from antes a where a.queja ->> 'medico' is not null and a.h = quien_va);
  end loop;
end $$;

-- Todo lo que contesta un servicio, como estaba.
create function pg_temp.igual(p_h text) returns boolean language sql as $$
  select app.atencion_canal(pg_temp.canal(p_h), '10.0.0.2') ->> 'estado' = 'abierta' and app.atencion_inicio(pg_temp.canal(p_h), q.id) = a.inicio
     and app.atencion_su_queja(pg_temp.canal(p_h), q.id, q.queja) = a.queja and pg_temp.entra(p_h) ->> 'persona' = q.id::text
     and app.atencion_documento(pg_temp.hoja(p_h, 'comprobante'), '10.0.0.2') = a.comprobante and app.atencion_documento(pg_temp.hoja(p_h, 'solicitud'), '10.0.0.2') = a.solicitud
     and app.tele_de_turnos(pg_temp.hoja(p_h, 'tele'), '10.0.0.2') = a.tele and app.atencion_canal_de_la_tele(pg_temp.hoja(p_h, 'tele'), 1) ->> 'id' = pg_temp.id_de(p_h, 40)::text
    from quien q join antes a using (h) where q.h = p_h $$;
-- Todo lo guardado de un servicio.
create function pg_temp.guardado(p_h text) returns text language plpgsql as $$
declare
  t text;
  uno text;
  todo text := '';
begin
  foreach t in array array['public.atencion_personas', 'public.atencion_casos', 'public.atencion_quejas', 'public.atencion_comprobantes', 'public.atencion_fechas_vistas',
                           'public.turnos', 'public.turnos_jornadas', 'privado.atencion_enlaces', 'privado.atencion_piso_dicho'] loop
    execute format('select md5(coalesce(string_agg(x::text, ''|'' order by x::text), '''')) from %s x where x.servicio_id = $1', t) into uno using pg_temp.id_de(p_h);
    todo := todo || uno;
  end loop;
  return todo;
end $$;
do $$ begin assert (select bool_and(pg_temp.igual(q.h)) from quien q), 'la prueba empieza con todo abierto'; end $$;

-- ── Quién la apaga ──
do $$
declare
  r text;
begin
  foreach r in array array['residente', 'medico_base', 'computadora', 'colegiada', 'proveedor', 'moderador'] loop
    perform pg_temp.entrar('a', r);
    assert pg_temp.error_de('select app.fn_pagina_de_pacientes(false, 0)') = '42501', r || ' no la apaga';
    assert pg_temp.error_de('select app.fn_hoja_del_paciente(''\x00'')') = '42501', r || ' no abre hojas';
  end loop;
  assert not has_function_privilege('anon', 'app.fn_pagina_de_pacientes(boolean, integer, uuid)', 'execute');
  assert not has_table_privilege('authenticated', 'privado.atencion_pagina', 'select, insert, update, delete');
  perform pg_temp.entrar('a', 'jefe');
  assert app.atencion_del_dia() -> 'pagina' = 'null', 'nunca se ha movido: encendida';
  assert pg_temp.error_de('select app.fn_pagina_de_pacientes(null, 0)') = '22023' and pg_temp.error_de('select app.fn_pagina_de_pacientes(false, null)') = '22023';
  assert app.fn_pagina_de_pacientes(true, 0) = '{"cambio": 0}' and not exists (select from privado.atencion_pagina), 'ya estaba encendida: no se anota';
end $$;

-- ── Apagada ──
do $$
declare
  k bytea := pg_temp.canal('a');
  q quien := (select x from quien x where x.h = 'a');
  hoy date := app.hoy_del_servicio(pg_temp.id_de('a'));
  v_antes text := pg_temp.guardado('a');
  v_clave uuid := gen_random_uuid();
  v_huella text;
  r jsonb;
  f text;
  n integer;
begin
  perform pg_temp.entrar('a', 'suplente');
  v_huella := app.en_vivo_version();
  assert app.fn_pagina_de_pacientes(false, 0, v_clave) = '{"cambio": 1}' and app.fn_pagina_de_pacientes(false, 0, v_clave) = '{"cambio": 1}', 'el suplente, sí; repetido, una vez';
  assert app.en_vivo_version() <> v_huella, 'la otra pantalla de la jefatura se entera';
  r := app.atencion_del_dia() -> 'pagina';
  assert r ->> 'encendida' = 'false' and r ->> 'cambio' = '1' and r ->> 'por' = (select p.nombre_completo from public.personal p where p.id = pg_temp.id_de('a', 2)), 'dice quién: ' || r::text;

  assert app.atencion_canal(k, '10.0.0.3') = '{"estado": "apagada"}' and pg_temp.entra('a') = '{"estado": "apagada"}', 'ni el nombre del hospital';
  -- Volver a intentar no frena a nadie.
  select count(*) into n from generate_series(1, 25) i where app.atencion_canal(k, '10.0.0.3') ->> 'estado' = 'apagada'
     and app.atencion_documento(pg_temp.hoja('a', 'comprobante'), '10.0.0.3') ->> 'estado' = 'apagada';
  assert n = 25 and app.atencion_canal(pg_temp.canal('b'), '10.0.0.3') ->> 'estado' = 'abierta' and app.atencion_canal(sha256('nadie'), '10.0.0.3') = '{"estado": "no_disponible"}';
  -- Con la página ya abierta, tampoco: ni leer ni escribir.
  foreach f in array array[
    format('atencion_inicio(%L, %L)', k, q.id), format('atencion_su_queja(%L, %L, %L)', k, q.id, q.queja),
    format('atencion_contacto(%L, %L, ''5550000099'', null)', k, q.id), format('atencion_escribir(%L, %L, ''otro'', ''Otra cosa'', true)', k, q.id),
    format('atencion_comprobante(%L, %L, ''st2'', %L, null, null, null, null, %L, %L, 1)', k, q.id, q.medico, gen_random_uuid(), sha256('otro')),
    format('atencion_turno_incapacidad(%L, %L, ''pago'')', k, q.id), format('atencion_turno_queja(%L, %L, %L)', k, q.id, q.queja), format('atencion_turno_piso(%L, %L)', k, q.id),
    format('atencion_queja(%L, %L, %L, ''Otra'', %L)', k, q.id, q.medico, hoy), format('atencion_cambio_de_medico(%L, %L, %L, ''Otra'', %L, 1)', k, q.id, q.queja, sha256('otra')),
    format('atencion_vio_fecha(%L, %L)', k, q.id), format('atencion_quiere_fecha(%L, %L)', k, q.id)] loop
    execute 'select app.' || f into r;
    assert r is null, 'apagada no contesta: ' || f || ' → ' || r::text;
  end loop;
  -- Una función nueva del paciente se anota arriba.
  assert (select count(*) from pg_proc p where p.pronamespace = 'app'::regnamespace and has_function_privilege('service_role', p.oid, 'execute')
             and pg_get_function_identity_arguments(p.oid) ~ '^p_canal bytea, p_persona uuid') = 12, 'hay otra puerta del paciente';
  -- Las hojas ya hechas.
  assert app.atencion_documento(pg_temp.hoja('a', 'comprobante'), '10.0.0.3') = '{"estado": "apagada"}' and app.atencion_documento(pg_temp.hoja('a', 'solicitud'), '10.0.0.3') = '{"estado": "apagada"}';
  assert app.atencion_documento(sha256('inventada'), '10.0.0.3') = '{"estado": "no_disponible"}';
  -- La tele sigue igual, sin QR y sin crear otra dirección.
  assert app.tele_de_turnos(pg_temp.hoja('a', 'tele'), '10.0.0.3') = (select a.tele from antes a where a.h = 'a');
  assert app.atencion_canal_de_la_tele(pg_temp.hoja('a', 'tele'), 1) is null and app.atencion_canal_de_la_tele(pg_temp.hoja('a', 'tele'), 2, gen_random_uuid(), sha256('nueva')) is null;
  assert pg_temp.guardado('a') = v_antes, 'no se borró ni se guardó nada';

  -- El personal: el papel sale sin dirección; la jefatura sigue abriendo la solicitud, atendiendo y viendo su cola.
  perform pg_temp.entrar('a', 'residente');
  assert app.fn_direccion_para_el_paciente() is null;
  perform pg_temp.entrar('a', 'jefe');
  assert app.fn_direccion_para_el_paciente() is null and app.fn_hoja_del_paciente(pg_temp.hoja('a', 'solicitud')) = (select a.solicitud from antes a where a.h = 'a');
  assert app.fn_hoja_del_paciente(pg_temp.hoja('b', 'solicitud')) = '{"estado": "no_disponible"}' and app.fn_hoja_del_paciente(pg_temp.hoja('e', 'solicitud')) = '{"estado": "no_disponible"}', 'solo las de su servicio';
  assert jsonb_array_length(app.atencion_del_dia() -> 'turnos') = 1;

  -- Los demás, sin cambio.
  assert pg_temp.igual('b') and pg_temp.igual('e'), 'apagar uno no toca a los otros';
  foreach f in array array['b', 'e'] loop
    perform pg_temp.entrar(f, 'jefe');
    assert app.atencion_del_dia() -> 'pagina' = 'null' and app.fn_direccion_para_el_paciente() ->> 'id' = pg_temp.id_de(f, 40)::text;
  end loop;
end $$;

-- ── Renovar no la enciende, y encender no cambia la dirección ──
do $$
begin
  perform pg_temp.entrar('a', 'jefe');
  assert app.fn_enlace_del_paciente('cambiar', pg_temp.id_de('a', 50), sha256('canal nuevo'), 1, pg_temp.id_de('a', 40)) -> 'enlace' ->> 'id' = pg_temp.id_de('a', 50)::text;
  assert app.atencion_canal(sha256('canal nuevo'), '10.0.0.4') = '{"estado": "apagada"}' and app.atencion_canal(pg_temp.canal('a'), '10.0.0.4') = '{"estado": "no_disponible"}';
  assert app.fn_direccion_para_el_paciente() is null;
  -- Otra persona la apagó después de lo que se veía: se avisa.
  assert pg_temp.error_de('select app.fn_pagina_de_pacientes(true, 0)') = 'PT409' and app.atencion_apagada(pg_temp.id_de('a'));
  assert app.fn_pagina_de_pacientes(false, 0) = '{"cambio": 1}', 'ya estaba apagada: no se anota otra vez';
  assert app.fn_pagina_de_pacientes(true, 1) = '{"cambio": 2}';
  assert app.atencion_canal(sha256('canal nuevo'), '10.0.0.4') ->> 'id' = pg_temp.id_de('a', 50)::text and app.atencion_canal(pg_temp.canal('a'), '10.0.0.4') = '{"estado": "no_disponible"}';
  assert app.fn_direccion_para_el_paciente() ->> 'id' = pg_temp.id_de('a', 50)::text;
  assert (select array_agg(x.encendida order by x.numero) from privado.atencion_pagina x where x.servicio_id = pg_temp.id_de('a')) = '{f,t}';
  assert (select count(*) from privado.atencion_pagina x where x.servicio_id <> pg_temp.id_de('a')) = 0;
end $$;

-- ── Encendida, todo como estaba ──
do $$
begin
  perform pg_temp.entrar('b', 'jefe');
  perform app.fn_pagina_de_pacientes(false, 0);
  assert not coalesce(pg_temp.igual('b'), false) and pg_temp.igual('e');
  perform app.fn_pagina_de_pacientes(true, 1);
  assert pg_temp.igual('b'), 'regresa igual';
  -- Los 30 días de la hoja siguieron corriendo.
  set local session_replication_role = replica;
  update public.atencion_comprobantes set fecha = current_date - 32, vence = current_date - 2 where servicio_id = pg_temp.id_de('b');
  set local session_replication_role = origin;
  assert app.atencion_documento(pg_temp.hoja('b', 'comprobante'), '10.0.0.5') = '{"estado": "no_disponible"}';
  perform app.fn_pagina_de_pacientes(false, 2);
  assert app.atencion_documento(pg_temp.hoja('b', 'comprobante'), '10.0.0.5') = '{"estado": "no_disponible"}', 'vencida, lo de siempre';
end $$;
do $$ begin raise notice '1526: apagar la página de los pacientes ✓'; end $$;
rollback;
