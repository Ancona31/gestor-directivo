-- 1539 · Topes de la página del paciente: quien tiene expediente en el servicio no cuenta ni se detiene; los demás, por red y por servicio.
-- Con dos hospitales (a y b): cada uno lleva su cuenta, y el expediente de uno no vale en el otro.
begin;
\ir lib/dos_hospitales.sql

create function pg_temp.canal(h text) returns bytea language sql as $$ select sha256(convert_to('canal ' || h, 'UTF8')) $$;
create function pg_temp.pide(h text, p_nombre text, p_nss text, p_aparato text, p_red text) returns jsonb language sql as $$
  select app.atencion_entrar(pg_temp.canal(h), p_nombre, p_nss, (select x || app.digito_verificador_curp(x) from (values ('XAAX900101MYNXXX0')) t(x)), p_red, sha256(convert_to(p_aparato, 'UTF8'))) $$;
-- Entra desde una red que no se repite y deja su teléfono.
create function pg_temp.entra(h text, p_nombre text, p_nss text) returns uuid language plpgsql as $$
declare
  v uuid := (pg_temp.pide(h, p_nombre, p_nss, h || p_nss, '10.' || right(p_nss, 2)::int || '.' || left(right(p_nss, 4), 2)::int || '.9') ->> 'persona')::uuid;
begin
  perform app.atencion_contacto(pg_temp.canal(h), v, '5550000014', null);
  return v;
end $$;
create function pg_temp.queja(h text, p uuid, p_red text) returns text language sql as $$
  select app.atencion_queja(pg_temp.canal(h), p, pg_temp.id_de(h, 4), 'Me gritó', app.hoy_del_servicio(pg_temp.id_de(h)), p_red) ->> 'estado' $$;
create function pg_temp.mensaje(h text, p uuid, p_red text, p_turno boolean default false) returns text language sql as $$
  select app.atencion_escribir(pg_temp.canal(h), p, 'otro', 'Una duda', p_turno, p_red) ->> 'estado' $$;

set local session_replication_role = replica;
delete from public.atencion_comprobantes;
delete from public.atencion_casos;
delete from public.atencion_quejas;
delete from public.atencion_personas;
delete from public.turnos;
delete from public.turnos_jornadas;
delete from privado.atencion_enlaces;
delete from privado.limites_intentos;
update public.pacientes set nombre_completo = 'GAVIOTA SOL MARÍA', nss = '1234567890', agregado = '1F1990OR', curp = null where id = pg_temp.id_de('a');
update public.pacientes set nombre_completo = 'GAVIOTA SOL LUIS', nss = '1234567891', agregado = '1M1990OR', curp = null where id = pg_temp.id_de('b');
set local session_replication_role = origin;
update public.configuracion_servicio set turnos_atencion = '{"dias":[1,2,3,4,5,6,7],"abre":"00:00","cierra":"24:00","cupo":2}';
insert into privado.atencion_enlaces (id, unidad_id, servicio_id, token_hash, version_clave)
select gen_random_uuid(), s.unidad_id, s.id, pg_temp.canal(h), 1 from unnest(array['a', 'b']) h join public.servicios s on s.id = pg_temp.id_de(h);

create function pg_temp.conocido(h text, p_nombre text, p_nss text) returns boolean language sql as $$
  select app.atencion_conocido(s.unidad_id, s.id, p_nss, p_nombre) from public.servicios s where s.id = pg_temp.id_de(h) $$;
do $$
begin
  assert pg_temp.conocido('a', 'María Gaviota', '1234567890') and not pg_temp.conocido('b', 'María Gaviota', '1234567890'), 'cada hospital, el suyo';
  assert pg_temp.conocido('b', 'Luis Gaviota', '1234567891') and not pg_temp.conocido('a', 'Luis Gaviota', '1234567891');
  assert not pg_temp.conocido('a', 'Pedro Gaviota', '1234567890') and not pg_temp.conocido('a', 'María Gaviota', '1234567899'), 'nombre y afiliación, los dos';
end $$;

-- ── Quejas y mensajes sin turno ──────────────────────────────────────────────
do $$
declare
  q text;
  n int := 0;
  p uuid;
  v text;
  v_red int;
  v_servicio int;
  v_conocida uuid := pg_temp.entra('a', 'María Gaviota Sol', '1234567890');
  v_del_b uuid;
begin
  foreach q in array array['queja', 'mensaje'] loop
    -- Una de más por red, y otra red más.
    v_red := case q when 'queja' then 10 else 20 end;
    v_servicio := case q when 'queja' then 20 else 30 end;
    for i in 1 .. 2 * (v_red + 1) + 2 loop
      n := n + 1;
      p := pg_temp.entra('a', 'Nadie Conocido', '30000' || lpad(n::text, 5, '0'));
      v := case q when 'queja' then pg_temp.queja('a', p, '10.0.0.' || (1 + (i - 1) / (v_red + 1))) else pg_temp.mensaje('a', p, '10.0.0.' || (1 + (i - 1) / (v_red + 1))) end;
      assert v = case when i % (v_red + 1) = 0 or i - i / (v_red + 1) > v_servicio then 'espera' else 'listo' end, q || ' ' || i;
    end loop;
    assert case q when 'queja' then pg_temp.queja('a', p, null) else pg_temp.mensaje('a', p, null) end = 'espera', 'sin red, el tope del servicio';
  end loop;
  assert pg_temp.queja('a', v_conocida, '10.0.0.1') = 'listo' and pg_temp.mensaje('a', v_conocida, '10.0.0.1') = 'listo', 'a quien tiene expediente no la detiene nadie';
  assert (select count(*) from public.atencion_quejas where servicio_id = pg_temp.id_de('a')) = 21
     and (select count(*) from public.atencion_casos where servicio_id = pg_temp.id_de('a') and motivo = 'otro') = 31, 'lo que no cupo no se guardó';
  -- Corregir el que ya mandó no cuenta otra vez.
  assert pg_temp.mensaje('a', (select c.persona_id from public.atencion_casos c join public.atencion_personas x on x.id = c.persona_id
                                where c.motivo = 'otro' and x.nombre = 'Nadie Conocido' limit 1), '10.0.0.1') = 'listo';
  -- El «b» no se entera, y allá la del «a» es una más.
  v_del_b := pg_temp.entra('b', 'María Gaviota Sol', '1234567890');
  assert pg_temp.queja('b', v_del_b, '10.0.0.1') = 'listo' and pg_temp.mensaje('b', v_del_b, '10.0.0.1') = 'listo';
end $$;

-- ── Con turno: el lugar no cuenta; sin lugar, es un mensaje más ───────────────
do $$
begin
  assert pg_temp.mensaje('a', pg_temp.entra('a', 'Nadie Conocido', '3000000101'), '10.0.0.1', true) = 'listo';
  assert pg_temp.mensaje('a', pg_temp.entra('a', 'Nadie Conocido', '3000000102'), '10.0.0.1', true) = 'listo';
  assert (select count(*) from public.turnos where servicio_id = pg_temp.id_de('a')) = 2
     and (select count(*) from public.atencion_casos c where c.servicio_id = pg_temp.id_de('a') and c.turno_id is not null) = 2;
  assert pg_temp.mensaje('a', pg_temp.entra('a', 'Nadie Conocido', '3000000103'), '10.0.0.1', true) = 'espera';
end $$;

-- ── Entrar ────────────────────────────────────────────────────────────────────
delete from privado.limites_intentos;
do $$
declare
  c_red constant text := '10.200.0.1';
begin
  assert pg_temp.pide('a', 'Ya Entró Antes', '4000000000', 'antes', c_red) ? 'persona';
  for i in 1 .. 30 loop
    assert pg_temp.pide('a', 'María Gaviota Sol', '1234567890', 'a1234567890', c_red) ? 'persona', 'quien vuelve no cuenta';
  end loop;
  for i in 1 .. 119 loop
    assert pg_temp.pide('a', 'Nadie Conocido', (4000000000 + i)::text, 'n' || i, c_red) ? 'persona', i::text;
  end loop;
  assert pg_temp.pide('a', 'Nadie Conocido', '4000000200', 'x', c_red) = '{"estado": "espera"}', 'ya no cabe';
  assert pg_temp.pide('a', 'Nadie Conocido', '4000000200', 'x', '10.200.0.2') ? 'persona', 'desde otra red, sí';
  assert pg_temp.pide('a', 'Ya Entró Antes', '4000000000', 'antes', c_red) ? 'persona', 'quien ya había entrado, sí';
  assert pg_temp.pide('a', 'Gaviota María', '1234567890', 'su teléfono', c_red) ? 'persona', 'con expediente, sí';
  assert pg_temp.pide('b', 'Nadie Conocido', '4000000200', 'x', c_red) ? 'persona', 'en el otro hospital, su propia cuenta';
  -- Con la red llena, también se cuentan los intentos por afiliación.
  for i in 1 .. 10 loop
    assert pg_temp.pide('a', 'Nadie ' || repeat('b', i), '1234567890', 'x', c_red) = '{"estado": "espera"}';
  end loop;
  assert pg_temp.pide('a', 'María Sol', '1234567890', 'otro teléfono', c_red) = '{"estado": "espera"}';
  assert pg_temp.pide('a', 'María Sol', '1234567890', 'otro teléfono', '10.200.0.3') ? 'persona', 'y desde otra red entra';
end $$;
rollback;
