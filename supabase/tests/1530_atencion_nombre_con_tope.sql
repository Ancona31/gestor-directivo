-- 1530 · El nombre que escribe el paciente: orden, acentos, segundo nombre y segundo apellido, igual; lo escrito de más, hasta dos palabras.
-- Al día, diez nombres distintos por afiliación; repetir uno no cuenta.
-- Con dos hospitales (a y b), cada uno con su expediente de la misma afiliación.
begin;
\ir lib/dos_hospitales.sql

create function pg_temp.canal(h text) returns bytea language sql as $$ select sha256(convert_to('canal ' || h, 'UTF8')) $$;
create function pg_temp.entra(h text, p_nombre text) returns jsonb language plpgsql as $$
declare
  k bytea := pg_temp.canal(h);
  v uuid;
begin
  delete from privado.limites_intentos;
  v := (app.atencion_entrar(k, p_nombre, '1234567890', (select x || app.digito_verificador_curp(x) from (values ('XAAX900101MYNXXX0')) t(x)), '10.0.0.1', sha256('uno')) ->> 'persona')::uuid;
  perform app.atencion_contacto(k, v, '5550000014', null);
  return app.atencion_inicio(k, v) -> 'cirugia';
end $$;

set local session_replication_role = replica;
delete from public.atencion_comprobantes;
delete from public.atencion_casos;
delete from public.atencion_quejas;
delete from public.atencion_personas;
delete from privado.atencion_enlaces;
update public.pacientes set nombre_completo = case id when pg_temp.id_de('a') then 'GAVIOTA SOL MARÍA' else 'GAVIOTA MARÍA' end, nss = '1234567890', agregado = '1F1990OR', curp = null
 where id = any (array[pg_temp.id_de('a'), pg_temp.id_de('b')]);
update public.cirugias set estado = 'en_cola', programacion_actual_id = null, origen = 'externa', estancia_id = null;
update public.estancias set egreso_en = now(), egreso_tipo = (enum_range(null::public.tipo_egreso))[1];
update public.solicitudes_externa set retirada_en = null;
set local session_replication_role = origin;
insert into privado.atencion_enlaces (id, unidad_id, servicio_id, token_hash, version_clave)
select gen_random_uuid(), s.unidad_id, s.id, pg_temp.canal(h), 1 from unnest(array['a', 'b']) h join public.servicios s on s.id = pg_temp.id_de(h);

do $$
declare
  r record;
  v jsonb;
begin
  -- En el «a», el expediente trae dos apellidos; en el «b», uno. Cada hospital compara con el suyo.
  for r in select * from (values
      ('María Gaviota Sol', true, true), ('sol   gaviota maria', true, true), ('María Gaviota', true, true),
      ('María Luna Gaviota Sol', true, true), ('María de la Luna Gaviota del Sol', true, true),
      ('María Luna Estrella Gaviota Sol', true, false),
      ('María Luna Estrella Nube Gaviota Sol', false, false),
      ('María Luna Estrella Gaviota', false, true),
      ('María Estrella', false, false), ('María María', false, false), ('María G', false, false)) t(nombre, a, b) loop
    v := pg_temp.entra('a', r.nombre);
    assert (v ->> 'estado' is not null) = r.a, 'a: ' || r.nombre;
    v := pg_temp.entra('b', r.nombre);
    assert (v ->> 'estado' is not null) = r.b, 'b: ' || r.nombre;
  end loop;
end $$;

-- Cada entrada, desde otra red: aquí solo se cuentan los nombres.
create function pg_temp.pide(h text, p_nombre text, p_aparato text, p_red int) returns text language sql as $$
  select case when r ? 'persona' then 'entra' else r ->> 'estado' end
    from app.atencion_entrar(pg_temp.canal(h), p_nombre, '1234567890', (select x || app.digito_verificador_curp(x) from (values ('XAAX900101MYNXXX0')) t(x)),
                             '10.1.' || p_red || '.1', sha256(convert_to(p_aparato, 'UTF8'))) r $$;
delete from public.atencion_personas;
delete from privado.limites_intentos;
do $$
begin
  assert pg_temp.pide('a', 'María Gaviota Sol', 'suyo', 0) = 'entra';
  for i in 1 .. 20 loop
    assert pg_temp.pide('a', 'Sol Gaviota María', 'suyo', i) = 'entra', 'volver a entrar desde su teléfono no cuenta';
  end loop;
  for i in 1 .. 5 loop
    assert pg_temp.pide('a', 'María Gaviota Sol', 'otro ' || i, i) = 'entra', 'el mismo nombre en otro teléfono tampoco';
  end loop;
  for i in 1 .. 9 loop
    assert pg_temp.pide('a', 'Nombre ' || repeat('a', i), 'suyo', i) = 'entra', i::text;
  end loop;
  assert pg_temp.pide('a', 'Nombre Once', 'suyo', 30) = 'espera', 'el once ya no';
  assert pg_temp.pide('a', 'María Gaviota Sol', 'nuevo', 31) = 'entra', 'un nombre que ya se escribió sigue entrando';
  -- Lo que no cupo también suma a las treinta entradas nuevas de esa afiliación.
  for i in 1 .. 30 loop
    assert pg_temp.pide('a', 'Nombre Once', 'suyo', 40 + i) = 'espera';
  end loop;
  assert pg_temp.pide('a', 'María Gaviota Sol', 'uno más', 71) = 'espera', 'pasadas las treinta, ninguna nueva';
  assert pg_temp.pide('a', 'María Gaviota Sol', 'suyo', 71) = 'entra', 'desde su teléfono, siempre';
  assert pg_temp.pide('b', 'Nombre Once', 'suyo', 70) = 'entra', 'en el otro hospital, su propia cuenta';
end $$;
rollback;
