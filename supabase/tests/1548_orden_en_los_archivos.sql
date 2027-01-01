-- 1548 · Topes de archivos en 24 horas, por persona y por servicio; lo que no se confirma a tiempo ya no se confirma y queda en la lista de
-- lo que borra el servidor. Cada hospital y cada servicio, con su propia cuenta.
begin;
\ir lib/dos_hospitales.sql

-- Reservar un PDF con la sesión puesta, como lo hacen las funciones de cada documento. 'pasa', o el código y la pista.
create function pg_temp.reserva(p_bytes bigint default 1000) returns text language plpgsql security definer as $$
declare v_pista text;
begin
  perform app.fn_reservar_archivo('otro', 'application/pdf', p_bytes);
  return 'pasa';
exception when others then
  get stacked diagnostics v_pista = pg_exception_hint;
  return sqlstate || ' ' || v_pista;
end $$;
-- Archivos ya reservados: de qué servicio, de quién, cuántos, qué tan pesados, hace cuánto y si se terminaron de subir.
create function pg_temp.hay(h text, quien int, cuantos int, p_bytes bigint, hace interval, subidos boolean) returns void language sql security definer as $$
  insert into public.archivos (id, unidad_id, servicio_id, tipo, bucket, ruta, mime, bytes, sha256, subido_en, creado_en, creado_por, creado_por_sesion)
  select i, pg_temp.id_de(pg_temp.hospital_de(h)), pg_temp.id_de(h), 'otro', 'evidencia', format('%s/otro/2026/12/%s.pdf', pg_temp.id_de(h), i), 'application/pdf',
         p_bytes, case when subidos then sha256('x') end, case when subidos then now() - hace end, now() - hace, pg_temp.id_de(h, quien), pg_temp.id_de(h, quien)
    from (select gen_random_uuid() as i from generate_series(1, cuantos)) x $$;
create function pg_temp.vaciar() returns void language plpgsql security definer as $$
begin
  set local session_replication_role = replica;
  delete from public.archivos;
  set local session_replication_role = origin;
end $$;
grant execute on all functions in schema pg_temp to public;
select pg_temp.vaciar();

-- ── Por persona ───────────────────────────────────────────────────────────────
do $$
declare
  h text;
  caso record;
begin
  foreach h in array array['a', 'b', 'e', 'f'] loop
    for caso in select * from (values
        ('299 en el día', 299, 10::bigint, interval '1 hour', true, 'pasa'),
        ('300 en el día', 300, 10, '1 hour', true, '54000 tope_archivos'),
        ('300 de antier', 300, 10, '25 hours', true, 'pasa'),
        ('1 GB', 103, 10485760, '1 hour', true, '54000 tope_archivos'),
        ('59 sin terminar', 59, 10, '1 hour', false, 'pasa'),
        ('60 sin terminar', 60, 10, '1 hour', false, '54000 tope_archivos'),
        -- 1553: cuando ya no se pueden subir, dejan de contar como sin terminar, pero siguen en los topes del día.
        ('299 sin terminar de hace 2 horas', 299, 10, '2 hours', false, 'pasa'),
        ('300 sin terminar de hace 2 horas', 300, 10, '2 hours', false, '54000 tope_archivos')) t(que, cuantos, bytes, hace, subidos, sale) loop
      perform pg_temp.vaciar();
      perform pg_temp.hay(h, 5, caso.cuantos, caso.bytes, caso.hace, caso.subidos);
      perform pg_temp.entrar(h, 'residente');
      assert pg_temp.reserva() = caso.sale, format('%s, %s: %s', h, caso.que, pg_temp.reserva());
      -- Lo de una persona no detiene a otra del mismo servicio ni a la vecina.
      perform pg_temp.entrar(h, 'medico_base');
      assert pg_temp.reserva() = 'pasa', format('%s, %s: otra persona', h, caso.que);
      perform pg_temp.entrar(case h when 'a' then 'b' else 'a' end, 'residente');
      assert pg_temp.reserva() = 'pasa', format('%s, %s: la vecina', h, caso.que);
    end loop;
  end loop;
end $$;

-- ── Por servicio ──────────────────────────────────────────────────────────────
do $$
begin
  perform pg_temp.vaciar();
  for n in 1 .. 15 loop
    perform pg_temp.hay('a', 1 + n % 4, 200, 10, '2 hours', true);
  end loop;
  perform pg_temp.entrar('a', 'residente');
  assert pg_temp.reserva() = '54000 tope_archivos', 'el servicio llegó a su tope';
  perform pg_temp.entrar('e', 'residente');
  assert pg_temp.reserva() = 'pasa', 'el otro servicio del mismo hospital, no';
  perform pg_temp.entrar('b', 'residente');
  assert pg_temp.reserva() = 'pasa', 'el otro hospital, tampoco';
  -- Lo que genera el servidor no cuenta ni se detiene.
  perform set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true);
  perform app.fn_reservar_archivo_servidor(pg_temp.id_de('a'), 'pdf_snapshot', 'application/pdf', 10);
end $$;

-- ── Sin confirmar ─────────────────────────────────────────────────────────────
do $$
declare
  h text;
  v_viejo uuid;
  v_reciente uuid;
begin
  perform pg_temp.vaciar();
  delete from storage.objects where bucket_id = 'evidencia';
  foreach h in array array['a', 'b', 'e', 'f'] loop
    perform pg_temp.hay(h, 5, 2, 10, '26 hours', false);   -- uno con objeto y otro que nunca se subió
    perform pg_temp.hay(h, 5, 1, 10, '23 hours', false);
    perform pg_temp.hay(h, 5, 1, 10, '30 hours', true);
  end loop;
  insert into storage.objects (bucket_id, name, metadata)
  select bucket, ruta, '{"size": 10, "mimetype": "application/pdf"}' from public.archivos a
   where subido_en is not null or creado_en > now() - interval '24 hours'
      or id = (select min(id::text)::uuid from public.archivos x where x.servicio_id = a.servicio_id and x.subido_en is null and x.creado_en < now() - interval '25 hours');

  foreach h in array array['a', 'b', 'e', 'f'] loop
    select min(id::text)::uuid into v_viejo from public.archivos where servicio_id = pg_temp.id_de(h) and subido_en is null and creado_en < now() - interval '25 hours';
    select id into v_reciente from public.archivos where servicio_id = pg_temp.id_de(h) and subido_en is null and creado_en > now() - interval '24 hours';
    assert (select array_agg(o.ruta) from app.objetos_sin_confirmar(v_reciente) o) = array[(select ruta from public.archivos where id = v_viejo)],
      h || ': solo lo suyo, subido y sin confirmar a tiempo';
    begin
      perform app.fn_confirmar_archivo(v_viejo, sha256('x'));
      assert false, 'ya venció';
    exception when no_data_found then null; end;
    assert (app.fn_confirmar_archivo(v_reciente, sha256('x'))).subido_en is not null, h || ': a tiempo sí';
  end loop;
  assert not exists (select from app.objetos_sin_confirmar(gen_random_uuid())), 'un archivo que no existe';
  assert not has_function_privilege('authenticated', 'app.objetos_sin_confirmar(uuid)', 'execute')
     and not has_function_privilege('authenticated', 'app.fn_reservar_archivo(public.tipo_archivo, text, bigint, text, uuid)', 'execute')
     and not has_function_privilege('authenticated', 'app.revisar_tope_de_archivos(uuid, uuid, bigint)', 'execute'), 'internas';
end $$;
rollback;
