-- 1568 · El jefe ve qué turnos de hoy son de personas sin expediente en su servicio, y puede quitarlos y deshacerlo.
-- Con dos hospitales (a y b) y otro servicio del «a» (e): cada quien, los suyos.
begin;
\ir lib/dos_hospitales.sql

create function pg_temp.canal(h text) returns bytea language sql as $$ select sha256(convert_to('canal ' || h, 'UTF8')) $$;
create function pg_temp.entra(h text, p_nombre text, p_nss text) returns uuid language plpgsql as $$
declare
  v uuid := (app.atencion_entrar(pg_temp.canal(h), p_nombre, p_nss, (select x || app.digito_verificador_curp(x) from (values ('XAAX900101MYNXXX0')) t(x)),
              '10.0.' || right(p_nss, 1) || '.9', sha256(convert_to(h || p_nss, 'UTF8'))) ->> 'persona')::uuid;
begin
  perform app.atencion_contacto(pg_temp.canal(h), v, '5550000014', null);
  return v;
end $$;
create function pg_temp.saca(h text, p uuid, p_texto text default 'Una duda', p_turno boolean default true) returns int language sql as $$
  select (app.atencion_escribir(pg_temp.canal(h), p, 'otro', p_texto, p_turno, '10.9.9.9') ->> 'turno')::int $$;
create function pg_temp.turno(h text, n int) returns uuid language sql as $$
  select id from public.turnos where servicio_id = pg_temp.id_de(h) and numero = n $$;
create function pg_temp.numeros(x jsonb) returns text language sql as $$
  select coalesce(string_agg(t ->> 'numero', ',' order by (t ->> 'numero')::int), '') from jsonb_array_elements(x) t $$;
create function pg_temp.marcados() returns text language sql as $$
  select coalesce(string_agg(t.numero::text, ',' order by t.numero), '') from jsonb_array_elements_text(app.atencion_del_dia() -> 'sin_expediente') x
    join public.turnos t on t.id = x::uuid $$;
create function pg_temp.error_de(q text) returns text language plpgsql as $$
begin
  execute q;
  return 'sin error';
exception when others then
  return sqlstate;
end $$;

set local session_replication_role = replica;
delete from public.atencion_comprobantes;
delete from public.atencion_casos;
delete from public.atencion_quejas;
delete from public.atencion_personas;
delete from public.turnos;
delete from public.turnos_jornadas;
delete from privado.atencion_enlaces;
delete from privado.tele_enlaces;
delete from privado.limites_intentos;
update public.pacientes set nombre_completo = 'GAVIOTA SOL MARÍA', nss = '1234567890', agregado = '1F1990OR', curp = null where id = pg_temp.id_de('a');
update public.pacientes set nombre_completo = 'GAVIOTA SOL LUIS', nss = '1234567891', agregado = '1M1990OR', curp = null where id = pg_temp.id_de('b');
set local session_replication_role = origin;
update public.configuracion_servicio set turnos_atencion = '{"dias":[1,2,3,4,5,6,7],"abre":"00:00","cierra":"24:00","cupo":4}';
insert into privado.atencion_enlaces (id, unidad_id, servicio_id, token_hash, version_clave)
select gen_random_uuid(), s.unidad_id, s.id, pg_temp.canal(h), 1 from unnest(array['a', 'b']) h join public.servicios s on s.id = pg_temp.id_de(h);
insert into privado.tele_enlaces (id, unidad_id, servicio_id, token_hash, version_clave, creado_por)
select gen_random_uuid(), s.unidad_id, s.id, pg_temp.canal(h), 1, pg_temp.id_de(h) from unnest(array['a', 'b']) h join public.servicios s on s.id = pg_temp.id_de(h);

do $$
declare
  h text;
  otro text;
  k uuid := gen_random_uuid();
  v_maria uuid;
  v_luis uuid;
  v_nora uuid;
  v_t2 uuid;
  v_otro uuid;
  r jsonb;
begin
  foreach h in array array['a', 'b'] loop
    -- María tiene expediente en el «a» y Luis en el «b»; Nora, en ninguno. El cuarto lo agrega el jefe.
    v_maria := pg_temp.entra(h, 'María Gaviota Sol', '1234567890');
    v_luis := pg_temp.entra(h, 'Luis Gaviota Sol', '1234567891');
    v_nora := pg_temp.entra(h, 'Nora Duna Campo', '1234567892');
    assert pg_temp.saca(h, v_maria) = 1 and pg_temp.saca(h, v_luis) = 2 and pg_temp.saca(h, v_nora) = 3;
    perform pg_temp.entrar(h, 'jefe');
    perform app.fn_turno_jefe('Raúl Cerro Luna', 'otro');
    assert pg_temp.marcados() = case h when 'a' then '2,3' else '1,3' end, h || ': ' || pg_temp.marcados();
    assert (app.atencion_del_dia() ->> 'quedan')::int = 0;
  end loop;

  -- El del «a» quita el 3: su lugar queda libre y el número no se vuelve a dar.
  perform pg_temp.entrar('a', 'jefe');
  v_nora := (select id from public.atencion_personas where servicio_id = pg_temp.id_de('a') and nss = '1234567892');
  assert app.atencion_inicio(pg_temp.canal('a'), v_nora) -> 'turno' ->> 'numero' = '3' and not (app.atencion_inicio(pg_temp.canal('a'), v_nora) ->> 'quitado')::boolean;
  assert app.fn_quitar_turno(pg_temp.turno('a', 3), true, k) = '{"listo": true}' and app.fn_quitar_turno(pg_temp.turno('a', 3), true, k) = '{"listo": true}', 'el mismo toque, lo mismo';
  assert app.fn_quitar_turno(pg_temp.turno('a', 3), true) = '{"choque": true}', 'ya estaba quitado';
  r := app.atencion_del_dia();
  assert pg_temp.numeros(r -> 'turnos') = '1,2,4' and pg_temp.numeros(r -> 'pasaron') = '' and pg_temp.marcados() = '2', 'ni afuera ni entre los que pasaron';
  assert r ->> 'quedan' = '1' and r ->> 'dados' = '3' and r ->> 'siguiente' = '5', r::text;
  assert r -> 'casa' = '[]', 'lo que escribió se va con su turno';
  r := app.tele_de_turnos(pg_temp.canal('a'), null);
  assert pg_temp.numeros(r -> 'lista') = '1,2,4' and pg_temp.numeros(r -> 'siguen') = '1,2,4', 'la tele';
  r := app.atencion_inicio(pg_temp.canal('a'), v_nora);
  assert (r ->> 'quitado')::boolean and r -> 'turno' = 'null' and not (r ->> 'paso')::boolean, 'la persona lee que se canceló';
  assert exists (select from public.turnos where id = pg_temp.turno('a', 3)), 'no se borra';

  -- Deshacer lo regresa como estaba, con lo que escribió.
  assert app.fn_quitar_turno(pg_temp.turno('a', 3), false) = '{"listo": true}' and app.fn_quitar_turno(pg_temp.turno('a', 3), false) = '{"choque": true}';
  r := app.atencion_del_dia();
  assert pg_temp.numeros(r -> 'turnos') = '1,2,3,4' and r ->> 'quedan' = '0' and r -> 'turnos' -> 2 -> 'caso' ->> 'texto' = 'Una duda';
  assert app.atencion_inicio(pg_temp.canal('a'), v_nora) -> 'turno' ->> 'numero' = '3';

  -- Quitado, y otro toma el lugar: recibe el 5. Al deshacer, regresa con su número y hay uno más del límite.
  perform app.fn_quitar_turno(pg_temp.turno('a', 3), true);
  v_otro := pg_temp.entra('a', 'Iván Costa Peña', '1234567893');
  assert pg_temp.saca('a', v_otro) = 5 and pg_temp.saca('a', pg_temp.entra('a', 'Inés Lirio Roca', '1234567894')) is null, 'un lugar, uno';
  assert app.fn_quitar_turno(pg_temp.turno('a', 3), false) = '{"listo": true}';
  r := app.atencion_del_dia();
  assert pg_temp.numeros(r -> 'turnos') = '1,2,3,4,5' and r ->> 'quedan' = '0' and r ->> 'dados' = '5';

  -- Después de quitado escribe otra vez: sale. Si sacó otro turno, se queda con ese.
  perform app.fn_quitar_turno(pg_temp.turno('a', 5), true);
  update public.turnos set quitado_en = quitado_en - interval '1 minute', tomado_en = tomado_en - interval '1 hour', cerrado_en = cerrado_en - interval '1 minute'
   where id = pg_temp.turno('a', 5);
  perform app.fn_quitar_turno(pg_temp.turno('a', 3), true);
  assert not exists (select from jsonb_array_elements(app.atencion_del_dia() -> 'casa') c where c ->> 'texto' = 'Otra duda');
  perform pg_temp.saca('a', v_otro, 'Otra duda', false);
  assert exists (select from jsonb_array_elements(app.atencion_del_dia() -> 'casa') c where c ->> 'texto' = 'Otra duda'), 'lo nuevo no se pierde';
  assert pg_temp.saca('a', v_otro, 'Otra duda') = 6;
  assert app.fn_quitar_turno(pg_temp.turno('a', 5), false) = '{"choque": true}', 'ya tiene otro';
  assert not (app.atencion_inicio(pg_temp.canal('a'), v_otro) ->> 'quitado')::boolean;

  -- Solo los marcados: ni con expediente, ni los del jefe, ni a quien ya llamó.
  assert app.fn_quitar_turno(pg_temp.turno('a', 1), true) = '{"choque": true}', 'tiene expediente';
  assert app.fn_quitar_turno(pg_temp.turno('a', 4), true) = '{"choque": true}', 'lo agregó el jefe';
  v_t2 := pg_temp.turno('a', 2);
  perform app.fn_pasar_turno(v_t2, null);
  assert pg_temp.marcados() = '6' and app.fn_quitar_turno(v_t2, true) = '{"choque": true}', 'ya está con el jefe';
  perform app.fn_pasar_turno(null, v_t2);
  assert app.fn_quitar_turno(v_t2, false) = '{"choque": true}', 'el que no llegó no se regresa por aquí';
  assert pg_temp.error_de('select app.fn_quitar_turno(null, true)') = '22023' and pg_temp.error_de(format('select app.fn_quitar_turno(%L, null)', v_t2)) = '22023';

  -- El vecino no ve ni toca nada, ni el otro servicio del mismo hospital.
  foreach otro in array array['b', 'e'] loop
    perform pg_temp.entrar(otro, 'jefe');
    assert app.fn_quitar_turno(pg_temp.turno('a', 6), true) = '{"choque": true}' and app.fn_quitar_turno(pg_temp.turno('a', 3), false) = '{"choque": true}', otro;
    assert pg_temp.marcados() = case otro when 'b' then '1,3' else '' end, otro;
  end loop;
  assert (select count(*) from public.turnos where servicio_id = pg_temp.id_de('b') and quitado_en is not null) = 0;
  assert (select cerrado_en is null from public.turnos where id = pg_temp.turno('a', 6)) and (select quitado_en is not null from public.turnos where id = pg_temp.turno('a', 3));

  -- Ayer ya no se quita ni se deshace, y nadie lo lee como de hoy.
  perform pg_temp.entrar('a', 'jefe');
  set local session_replication_role = replica;
  update public.turnos_jornadas set fecha = fecha - 1 where servicio_id = pg_temp.id_de('a');
  set local session_replication_role = origin;
  assert pg_temp.marcados() = '' and app.fn_quitar_turno(pg_temp.turno('a', 6), true) = '{"choque": true}' and app.fn_quitar_turno(pg_temp.turno('a', 3), false) = '{"choque": true}';
  assert not (app.atencion_inicio(pg_temp.canal('a'), v_nora) ->> 'quitado')::boolean;

  -- Solo el jefe o su suplente.
  perform pg_temp.entrar('b', 'residente');
  assert pg_temp.error_de(format('select app.fn_quitar_turno(%L, true)', pg_temp.turno('b', 3))) = '42501';
end $$;

-- Ni sin sesión ni con la tabla en la mano.
do $$
begin
  assert not has_function_privilege('anon', 'app.fn_quitar_turno(uuid, boolean, uuid)', 'execute')
     and not has_function_privilege('authenticated', 'app.turno_sin_expediente(public.turnos)', 'execute')
     and not has_column_privilege('authenticated', 'public.turnos', 'quitado_en', 'update');
end $$;
rollback;
