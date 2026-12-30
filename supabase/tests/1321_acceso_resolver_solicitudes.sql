-- 1321 · Solicitudes de acceso: con lo visto y la protección encendida, lo que otra persona ya resolvió distinto no se
-- cambia y se dice quién y cuándo; lo ya hecho igual cuenta como hecho; autorizar una no autorizada a propósito sirve; en
-- una lista, lo que sigue como se vio se hace. Apagada, como antes. Jefatura y moderador; la vecina no ve ni toca.
begin;
\ir lib/acceso_dos_hospitales.sql
-- Moderadora de la colegiada de A (con cuenta y sin jefatura).
insert into auth.users (id, is_anonymous) values (pg_temp.k('c-mode'), false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
  values (pg_temp.k('mode'), pg_temp.k('ua'), pg_temp.k('sa'), 'moderador', 'Moderadora Ficticia', pg_temp.k('c-mode'));
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values (pg_temp.k('ua'), pg_temp.k('sa'));
insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id)
  values (pg_temp.k('ua'), pg_temp.k('sa'), pg_temp.k('mode'), pg_temp.k('sa'));
insert into public.servicios_hospital (id, unidad_id, servicio_id, nombre, abreviatura, color, opera)
  values (pg_temp.k('sh'), pg_temp.k('ua'), pg_temp.k('sa'), 'Anestesiología Ficticia', 'ANEF', 1, false);
insert into privado.solicitudes_acceso
  (id, unidad_id, servicio_id, invitacion_id, nombre, nombre_buscable, categoria, equipo, servicio_hospital_id, matricula)
select pg_temp.k(h || n), i.unidad_id, i.servicio_id, i.id, 'Solicita Ficticia ' || n, md5(n::text), -- ninguna se parece a otra (1478)
       case when n > 20 then 'colegiada_asistente' else 'medico_base' end, sha256(convert_to(h || n, 'UTF8')),
       case when n > 20 then pg_temp.k('sh') end, case when n <= 20 then (13210000 + n)::text end
  from privado.invitaciones_registro i
  join (values ('a', 'sa'), ('b', 'sb')) x(h, s) on i.servicio_id = pg_temp.k(x.s), generate_series(1, 26) n
 where i.revocado_en is null and (h = 'a' or n < 3);
create function pg_temp.resuelve(que text, ids text[], visto text default null) returns integer language plpgsql as $$
declare v integer;
begin
  execute format('select app.fn_%s($1, $2)', que) into v using array(select pg_temp.k(x) from unnest(ids) x),
    case when visto is not null then (select jsonb_object_agg(pg_temp.k(x), visto) from unnest(ids) x) end;
  return v;
end $$;
create function pg_temp.esta(x text) returns text language sql as
  $$ select pg_temp.fila('privado.solicitudes_acceso', format('x.id = %L', pg_temp.k(x))) #>> '{0,estado}' $$;
grant execute on all functions in schema pg_temp to public;
set local role authenticated;

-- La jefatura y el moderador, con las mismas reglas: `una` y `otra` son quienes resuelven a la vez.
create function pg_temp.probar(suf text, una text, otra text, nombre text, base integer) returns void language plpgsql as $$
declare
  f jsonb;
  s text[] := array(select 'a' || (base + i) from generate_series(1, 6) i);
  aut text := 'autorizar_solicitudes' || suf;
  rec text := 'rechazar_solicitudes' || suf;
begin
  -- Una no la autoriza; la otra, que la veía en espera, no la autoriza sin saberlo.
  perform pg_temp.soy(una);
  assert pg_temp.resuelve(rec, s[1:1], 'pendiente') = 1;
  perform pg_temp.soy(otra);
  f := pg_temp.falla(format('select pg_temp.resuelve(%L, %L, %L)', aut, s[1:1], 'pendiente'));
  assert f ->> 'codigo' = 'PT409' and f ->> 'pista' = 'dato_cambio', f::text;
  assert f #>> '{detalle,datos,0,dato}' = pg_temp.k(s[1])::text and f #>> '{detalle,datos,0,ahora}' = 'rechazada'
     and f #>> '{detalle,datos,0,por,nombre}' = nombre and f #> '{detalle,datos,0,por,tu}' = 'false'
     and f #>> '{detalle,datos,0,en}' is not null, f::text;
  assert pg_temp.esta(s[1]) = 'rechazada';
  -- La misma respuesta de las dos: cuenta como hecha.
  assert pg_temp.resuelve(rec, s[1:1], 'pendiente') = 1;
  -- A propósito, desde las no autorizadas: sí. Y ya autorizada, la otra no la quita.
  assert pg_temp.resuelve(aut, s[1:1], 'rechazada') = 1 and pg_temp.esta(s[1]) = 'autorizada';
  perform pg_temp.soy(una);
  f := pg_temp.falla(format('select pg_temp.resuelve(%L, %L, %L)', rec, s[1:1], 'pendiente'));
  assert f ->> 'pista' = 'dato_cambio' and f #>> '{detalle,datos,0,ahora}' = 'autorizada', f::text;
  assert pg_temp.esta(s[1]) = 'autorizada';
  assert pg_temp.resuelve(aut, s[1:1], 'pendiente') = 1, 'repetir contesta lo mismo';
  -- En una lista, lo que cambió se queda y lo demás se hace.
  assert pg_temp.resuelve(rec, s[2:2], 'pendiente') = 1;
  perform pg_temp.soy(otra);
  assert pg_temp.resuelve(aut, s[2:4], 'pendiente') = 2;
  assert pg_temp.esta(s[2]) = 'rechazada' and pg_temp.esta(s[3]) = 'autorizada' and pg_temp.esta(s[4]) = 'autorizada';
  -- Pantalla vieja (sin lo visto): como antes.
  perform pg_temp.soy(una);
  assert pg_temp.resuelve(rec, s[5:5]) = 1 and pg_temp.resuelve(aut, s[5:5]) = 1 and pg_temp.resuelve(rec, s[5:5]) = 0;
  -- Falta lo visto de alguna: se nota y no se hace ninguna.
  assert pg_temp.falla(format('select app.fn_%s(array[%L, %L]::uuid[], %L)', aut, pg_temp.k(s[5]), pg_temp.k(s[6]),
    jsonb_build_object(pg_temp.k(s[5]), 'pendiente'))) ->> 'pista' = 'falta_visto';
  assert pg_temp.esta(s[6]) = 'pendiente';
end $$;
do $$
begin
  -- Apagada: como antes.
  perform pg_temp.soy('ana');
  assert pg_temp.resuelve('rechazar_solicitudes', '{a13}', 'pendiente') = 1;
  perform pg_temp.soy('beto');
  assert pg_temp.resuelve('autorizar_solicitudes', '{a13}', 'pendiente') = 1 and pg_temp.esta('a13') = 'autorizada';
  assert pg_temp.resuelve('rechazar_solicitudes', '{a13}', 'pendiente') = 0, 'lo autorizado no se toca';
  perform pg_temp.proteger(true);
  perform pg_temp.probar('', 'ana', 'beto', 'Ana Ficticia', 0);
  perform pg_temp.probar('', 'beto', 'ana', 'Beto Ficticio', 6);
  -- El moderador y la titular del servicio que hospeda la colegiada.
  perform pg_temp.probar('_colegiada', 'mode', 'ana', 'Moderadora Ficticia', 20);
end $$;

-- La vecina, quien no tiene jefatura y los permisos.
do $$
declare v text;
begin
  perform pg_temp.soy('vera');
  assert pg_temp.resuelve('autorizar_solicitudes', '{a14,b1}', 'pendiente') = 1, 'solo la suya';
  assert pg_temp.esta('a14') = 'pendiente' and pg_temp.esta('b1') = 'autorizada';
  assert pg_temp.resuelve('autorizar_solicitudes', '{a2}', 'pendiente') = 0
     and pg_temp.resuelve('rechazar_solicitudes', '{a1,a2}', 'pendiente') = 0, 'ni le dice cómo están las de otro hospital';
  assert pg_temp.falla($q$select pg_temp.resuelve('autorizar_solicitudes_colegiada', '{a21}', 'pendiente')$q$) ->> 'codigo' = '42501';
  perform pg_temp.soy('mode');
  assert pg_temp.resuelve('rechazar_solicitudes_colegiada', '{a14}', 'pendiente') = 0, 'solo las de la colegiada';
  perform pg_temp.soy('caro');
  assert pg_temp.falla($q$select pg_temp.resuelve('rechazar_solicitudes', '{a14}', 'pendiente')$q$) ->> 'codigo' = '42501';
  assert pg_temp.esta('a14') = 'pendiente' and pg_temp.esta('b2') = 'pendiente';
  select string_agg(p.oid::regprocedure::text, ', ') into v from pg_proc p
   where p.pronamespace = 'app'::regnamespace and p.proname ~ '^(fn_(autorizar|rechazar)_solicitudes|solicitudes_por_comparar|solicitud_como_esta|avisar_solicitudes)'
     and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('service_role', p.oid, 'execute')
          or has_function_privilege('authenticated', p.oid, 'execute') <> (p.proname like 'fn%'));
  assert v is null, v;
  assert (select count(*) from pg_proc where pronamespace = 'app'::regnamespace
           and proname ~ '^fn_(autorizar|rechazar)_solicitudes') = 4, 'una sola versión de cada una';
end $$;
rollback;
