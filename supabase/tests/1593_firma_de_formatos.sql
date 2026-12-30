-- 1593 · A nombre de quién sale cada formato y qué conserva la reimpresión. Dos hospitales, cada uno en su día: el «a» siempre
-- va un día o dos adelante del «b». Personas: 1 jefe, 2 suplente de jefatura, 4 tratante, 5 residente (imprime), 9 suplente del
-- tratante, 10 otra médica, 11 suplente de fuera.
begin;
\ir lib/dos_hospitales.sql
set local session_replication_role = replica;
update public.unidades set zona_horaria = case id when pg_temp.id_de('a') then 'Etc/GMT-14' else 'Etc/GMT+12' end
 where id in (pg_temp.id_de('a'), pg_temp.id_de('b'));
select pg_temp.agregar(h, 'personal', jsonb_build_object('id', n, 'tipo', 'medico_base', 'nombre_completo', nombre || h, 'activo', true, 'auth_user_id', null)),
       pg_temp.agregar(h, 'medicos_base', jsonb_build_object('personal_id', n, 'de_fuera', n = 11))
  from unnest(array['a', 'b']) h, (values (9, 'Suplente '), (10, 'Otra '), (11, 'De fuera ')) x (n, nombre);
update public.personal set nombre_completo = 'Tratante ' || case servicio_id when pg_temp.id_de('a') then 'a' else 'b' end
 where id in (pg_temp.id_de('a', 4), pg_temp.id_de('b', 4));
delete from public.ausentismos where servicio_id in (pg_temp.id_de('a'), pg_temp.id_de('b'));
delete from public.suplencias_jefatura where servicio_id in (pg_temp.id_de('a'), pg_temp.id_de('b'));
update public.cirugias set origen = 'piso', solicitante_id = pg_temp.id_de('a', 5), cirujano_id = pg_temp.id_de('a', 10) where id = pg_temp.id_de('a');
update public.medicos_base m set matricula = '9900' || lpad(substr(m.personal_id::text, 33)::text, 4, '0')
 where m.servicio_id in (pg_temp.id_de('a'), pg_temp.id_de('b'));
update public.residentes set matricula = '99005555' where personal_id = pg_temp.id_de('a', 5);
set local session_replication_role = origin;

create function pg_temp.hoy(h text) returns date language sql as $$ select app.hoy_del_servicio(pg_temp.id_de(h)) $$;
-- «persona por»: el número de quien firma, y por qué.
create function pg_temp.f(h text default 'a', cx boolean default false) returns text language sql as $$
  select concat((right(f ->> 'persona', 4))::int, ' ', f ->> 'por', case when (f ->> 'suplente')::boolean then ' encargado' end)
    from app.firma_de_formato(pg_temp.id_de(h), pg_temp.id_de(h), case when cx then pg_temp.id_de(h) end) f $$;
create function pg_temp.falta(h text, quien int, desde int, hasta int, suple int, tipo text default 'vacaciones') returns void language plpgsql as $$
begin
  delete from public.ausentismos where servicio_id = pg_temp.id_de(h) and personal_id = pg_temp.id_de(h, quien);
  insert into public.ausentismos (unidad_id, servicio_id, personal_id, tipo, desde, hasta, suplente_id)
    values (pg_temp.id_de(h), pg_temp.id_de(h), pg_temp.id_de(h, quien), tipo::public.tipo_ausentismo, pg_temp.hoy(h) + desde, pg_temp.hoy(h) + hasta, pg_temp.id_de(h, suple));
end $$;

-- La regla. Sin disparadores: lo que cambia aquí ya tiene sus propias pruebas.
set local session_replication_role = replica;
do $$
declare
  f jsonb;
  t text;
  s uuid := pg_temp.id_de('a');
begin
  assert pg_temp.hoy('a') > pg_temp.hoy('b'), 'cada hospital en su día';
  assert pg_temp.f() = '4 titular' and pg_temp.f('b') = '4 titular', pg_temp.f();
  f := app.firma_de_formato(s, s, null);
  assert f = jsonb_build_object('persona', pg_temp.id_de('a', 4), 'nombre', 'Tratante a', 'matricula', '99000004', 'tipo', 'medico_base',
    'grado', null, 'suplente', false, 'por', 'titular', 'falta_matricula', false), f::text;

  -- Cualquier ausencia del calendario.
  foreach t in array enum_range(null::public.tipo_ausentismo)::text[] loop
    perform pg_temp.falta('a', 4, 0, 0, 9, t);
    assert pg_temp.f() = '9 suplente', t;
  end loop;
  -- El primer día y el último sí; el de antes y el de después, no. El vecino no cambia.
  perform pg_temp.falta('a', 4, 0, 3, 9);  assert pg_temp.f() = '9 suplente';
  perform pg_temp.falta('a', 4, -3, 0, 9); assert pg_temp.f() = '9 suplente' and pg_temp.f('b') = '4 titular';
  perform pg_temp.falta('a', 4, 1, 3, 9);  assert pg_temp.f() = '4 titular';
  perform pg_temp.falta('a', 4, -3, -1, 9); assert pg_temp.f() = '4 titular';
  -- Las mismas fechas en el otro hospital: allá todavía no empieza.
  perform pg_temp.falta('a', 4, 0, 0, 9);
  delete from public.ausentismos where servicio_id = pg_temp.id_de('b');
  insert into public.ausentismos (unidad_id, servicio_id, personal_id, tipo, desde, hasta, suplente_id)
    values (pg_temp.id_de('b'), pg_temp.id_de('b'), pg_temp.id_de('b', 4), 'vacaciones', pg_temp.hoy('a'), pg_temp.hoy('a'), pg_temp.id_de('b', 9));
  assert pg_temp.f() = '9 suplente' and pg_temp.f('b') = '4 titular', 'el día es el de su hospital';

  -- El suplente falta, está de baja o no hay: el jefe. No se busca al suplente del suplente.
  perform pg_temp.falta('a', 9, 0, 0, 10);
  assert pg_temp.f() = '1 jefe', pg_temp.f();
  delete from public.ausentismos where personal_id = pg_temp.id_de('a', 9);
  update public.personal set activo = false where id = pg_temp.id_de('a', 9);
  assert pg_temp.f() = '1 jefe';
  update public.personal set activo = true where id = pg_temp.id_de('a', 9);
  update public.ausentismos set suplente_id = null where personal_id = pg_temp.id_de('a', 4);
  assert pg_temp.f() = '1 jefe';
  -- Una ausencia anulada no cuenta.
  perform pg_temp.falta('a', 4, 0, 0, 9);
  update public.ausentismos set anulado_en = now() where personal_id = pg_temp.id_de('a', 4);
  assert pg_temp.f() = '4 titular';
  -- Suplente de fuera: firma mientras suple.
  perform pg_temp.falta('a', 4, 0, 2, 11);
  assert pg_temp.f() = '11 suplente';
  assert app.firma_de_formato(s, s, null) ->> 'matricula' = '99000011', 'con su matrícula';

  -- Tratante de baja: su suplente si su ausencia sigue vigente; si no, el jefe.
  update public.personal set activo = false where id = pg_temp.id_de('a', 4);
  perform pg_temp.falta('a', 4, 0, 0, 9);
  assert pg_temp.f() = '9 suplente';
  delete from public.ausentismos where personal_id = pg_temp.id_de('a', 4);
  assert pg_temp.f() = '1 jefe';
  update public.personal set activo = true where id = pg_temp.id_de('a', 4);
  -- El de fuera que ya terminó, con el paciente todavía a su nombre: igual.
  update public.estancias set medico_tratante_id = pg_temp.id_de('a', 11) where id = s;
  assert pg_temp.f() = '1 jefe';
  perform pg_temp.falta('a', 11, 0, 0, 9);
  assert pg_temp.f() = '9 suplente';
  delete from public.ausentismos where servicio_id = s;
  perform pg_temp.falta('a', 4, 0, 0, 11);
  assert pg_temp.f() = '11 titular', 'mientras suple, el tratante es él';
  delete from public.ausentismos where servicio_id = s;

  -- Sin tratante: el de la cirugía, según de dónde viene. Con la misma regla.
  update public.estancias set medico_tratante_id = null where id = s;
  assert pg_temp.f() = '1 jefe' and pg_temp.f(cx => true) = '1 jefe', 'de piso no tiene a otro';
  update public.cirugias set origen = 'externa', solicitante_id = pg_temp.id_de('a', 9) where id = s;
  assert pg_temp.f() = '9 titular' and pg_temp.f(cx => true) = '9 titular', 'quien la manda';
  perform pg_temp.falta('a', 9, 0, 0, 4);
  assert pg_temp.f() = '4 suplente';
  update public.cirugias set origen = 'urgencia' where id = s;
  assert pg_temp.f() = '10 titular', 'el cirujano de la urgencia';
  perform pg_temp.falta('a', 10, 0, 0, 4);
  assert pg_temp.f() = '4 suplente';
  update public.cirugias set estado = 'cancelada' where id = s;
  assert pg_temp.f() = '1 jefe' and pg_temp.f(cx => true) = '4 suplente';
  -- Una externa que todavía no se interna: solo con la cirugía.
  update public.cirugias set estado = 'en_cola', origen = 'externa', estancia_id = null where id = s;
  delete from public.ausentismos where servicio_id = s;
  assert app.firma_de_formato(s, null, s) ->> 'persona' = pg_temp.id_de('a', 9)::text;
  update public.cirugias set origen = 'piso', estancia_id = s where id = s;

  -- La jefatura: su suplente de hoy; si no hay nadie, el renglón sale en blanco.
  insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta) values (s, s, pg_temp.id_de('a', 2), pg_temp.hoy('a'), pg_temp.hoy('a'));
  assert pg_temp.f() = '2 jefe encargado', pg_temp.f();
  delete from public.suplencias_jefatura where servicio_id = s;
  update public.personal set activo = false where id = pg_temp.id_de('a', 1);
  assert app.firma_de_formato(s, s, null) is null, 'sin quien firme';
  update public.personal set activo = true where id = pg_temp.id_de('a', 1);

  -- Sin matrícula: nula, nunca la de otra persona.
  f := app.firma_de_formato(s, s, null);
  assert f ->> 'persona' = pg_temp.id_de('a', 1)::text and f -> 'matricula' = 'null' and (f ->> 'falta_matricula')::boolean, f::text;
  update public.estancias set medico_tratante_id = pg_temp.id_de('a', 4) where id = s;
end $$;

-- Lo de otro servicio no se encuentra, ni la cirugía de otro paciente.
create function pg_temp.codigo(q text) returns text language plpgsql as $$
begin execute q; return null; exception when others then return sqlstate; end $$;
do $$ declare a uuid := pg_temp.id_de('a'); b uuid := pg_temp.id_de('b'); begin
  assert pg_temp.codigo(format('select app.firma_de_formato(%L, %L, null)', a, b)) = 'P0002';
  assert pg_temp.codigo(format('select app.firma_de_formato(%L, null, %L)', a, b)) = 'P0002';
  assert pg_temp.codigo(format('select app.firma_de_formato(%L, %L, %L)', a, a, b)) = 'P0002';
  assert pg_temp.codigo(format('select app.firma_de_formato(%L, null, null)', a)) = '22023';
  assert pg_temp.codigo(format('select app.firma_de_hoja(%L, %L)', a, b)) = 'P0002';
end $$;
set local session_replication_role = origin;

-- ── Emitir y reimprimir, con la sesión del residente ───────────────────────────
grant execute on all functions in schema pg_temp to public;
create temp table hoja (n text primary key, id uuid, firma jsonb) on commit drop;
grant all on hoja to authenticated;
create function pg_temp.emite(nombre text, clave uuid default gen_random_uuid()) returns text language sql as $$
  insert into hoja select nombre, x.id, x.firma from app.fn_emitir_formato(pg_temp.id_de('a'), 'consentimiento', '{}', null, clave) x
  returning concat((right(firma ->> 'persona', 4))::int, ' ', firma ->> 'por') $$;
create function pg_temp.reimprime(nombre text, de text) returns text language sql as $$
  insert into hoja select nombre, x.id, x.firma from hoja h, app.fn_reimprimir_formato(h.id, gen_random_uuid()) x where h.n = de
  returning concat((right(firma ->> 'persona', 4))::int, ' ', firma ->> 'por') $$;
grant execute on all functions in schema pg_temp to public;
create function pg_temp.tratante_falta(si boolean) returns void language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  perform set_config('session_replication_role', 'replica', true);
  if si then perform pg_temp.falta('a', 4, 0, 0, 9); else delete from public.ausentismos where servicio_id = pg_temp.id_de('a'); end if;
  perform set_config('session_replication_role', 'origin', true);
end $$;

select pg_temp.entrar('a', 'residente');
set local role authenticated;
do $$
declare
  d jsonb;
  v jsonb;
begin
  -- Sale a nombre del tratante, no del residente que la imprime; él sigue como quien imprime.
  assert pg_temp.emite('antes') = '4 titular';
  d := app.fn_datos_formato(pg_temp.id_de('a'));
  assert d #>> '{firma,persona}' = pg_temp.id_de('a', 4)::text and d #>> '{quien,matricula}' = '99005555' and d ->> 'firma' = (select firma::text from hoja where n = 'antes'), d::text;
  -- En la ausencia: las nuevas, el suplente; las de antes, el mismo nombre. Y al volver, al revés.
  perform pg_temp.tratante_falta(true);
  assert pg_temp.emite('durante') = '9 suplente';
  assert pg_temp.reimprime('antes-1', 'antes') = '4 titular' and pg_temp.reimprime('antes-2', 'antes-1') = '4 titular';
  perform pg_temp.tratante_falta(false);
  assert pg_temp.emite('despues') = '4 titular';
  assert pg_temp.reimprime('durante-1', 'durante') = '9 suplente';
  -- La vista previa enseña la misma.
  assert app.fn_firma_de_hoja((select id from hoja where n = 'durante')) = (select firma from hoja where n = 'durante-1');
  -- La misma clave: la misma hoja, aunque la regla ya diga otra cosa.
  v := to_jsonb(app.fn_emitir_formato(pg_temp.id_de('a'), 'consentimiento', '{}', null, pg_temp.id_de('c', 77)));
  perform pg_temp.tratante_falta(true);
  assert to_jsonb(app.fn_emitir_formato(pg_temp.id_de('a'), 'consentimiento', '{}', null, pg_temp.id_de('c', 77))) = v;
end $$;
reset role;

-- La matrícula que faltaba y ya se capturó: la de esa misma persona. Si ya la llevaba, se queda como salió.
set local session_replication_role = replica;
delete from public.ausentismos where servicio_id = pg_temp.id_de('a');
update public.medicos_base set matricula = null where personal_id = pg_temp.id_de('a', 4);
set local session_replication_role = origin;
set local role authenticated;
do $$ begin
  assert pg_temp.emite('sin') = '4 titular' and (select firma -> 'matricula' = 'null' and (firma ->> 'falta_matricula')::boolean from hoja where n = 'sin');
  assert pg_temp.reimprime('sin-1', 'sin') = '4 titular' and (select firma -> 'matricula' = 'null' from hoja where n = 'sin-1');
  perform pg_temp.reimprime('antes-3', 'antes');
  assert (select firma ->> 'matricula' from hoja where n = 'antes-3') = '99000004';
end $$;
reset role;
set local session_replication_role = replica;
update public.medicos_base set matricula = '99007777' where personal_id = pg_temp.id_de('a', 4);
set local session_replication_role = origin;
set local role authenticated;
do $$ begin
  perform pg_temp.reimprime('sin-2', 'sin');
  assert (select firma ->> 'matricula' = '99007777' and not (firma ->> 'falta_matricula')::boolean from hoja where n = 'sin-2');
end $$;
reset role;

-- Una hoja de antes, sin firma: la primera reimpresión pone la de ese día y las siguientes la conservan.
insert into hoja values ('vieja', pg_temp.id_de('a'));
do $$ begin assert (select firma is null and reimpresion_de is null from public.formatos_emitidos where id = pg_temp.id_de('a')), 'la sembrada no la trae'; end $$;
select pg_temp.tratante_falta(true);
set local role authenticated;
do $$ begin
  assert pg_temp.reimprime('vieja-1', 'vieja') = '9 suplente';
  perform pg_temp.tratante_falta(false);
  assert pg_temp.reimprime('vieja-2', 'vieja') = '9 suplente';
end $$;

-- ── La vecina ──────────────────────────────────────────────────────────────────
select pg_temp.entrar('b', 'residente');
do $$ begin
  assert not exists (select from public.formatos_emitidos f join hoja h using (id)), 'no ve las hojas ni sus firmas';
  assert pg_temp.codigo(format('select app.fn_firma_de_hoja(%L)', (select id from hoja where n = 'antes'))) = 'P0002';
  assert pg_temp.codigo(format('select app.fn_reimprimir_formato(%L, gen_random_uuid())', (select id from hoja where n = 'antes'))) = 'P0002';
  assert app.fn_datos_formato(pg_temp.id_de('b')) #>> '{firma,nombre}' = 'Tratante b';
end $$;
-- Nadie llama directo a las internas; sin sesión del servicio, tampoco a la otra.
select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '{}', true);
do $$ declare q text; begin
  assert pg_temp.codigo(format('select app.fn_firma_de_hoja(%L)', pg_temp.id_de('a'))) = '42501';
  foreach q in array array['app.firma_de_formato(uuid, uuid, uuid)', 'app.firma_de_hoja(uuid, uuid)', 'app.firma_ese_dia(uuid, uuid, date)',
                           'app.jefatura_de_hoy(uuid)', 'app.persona_de_formato(uuid, uuid)'] loop
    assert not has_function_privilege('authenticated', q, 'execute') and not has_function_privilege('anon', q, 'execute')
       and not has_function_privilege('service_role', q, 'execute'), q;
  end loop;
end $$;
reset role;
rollback;
