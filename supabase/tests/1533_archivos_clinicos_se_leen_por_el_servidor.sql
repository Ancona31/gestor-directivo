-- 1533 · Un archivo clínico se lee solo por el servidor: ninguna cuenta, de ningún servicio, lee de Storage. Abrirlo con la sesión sigue
-- igual (y queda en la bitácora), y el hospital vecino no lo abre.
begin;
\ir lib/dos_hospitales.sql

create function pg_temp.error_de(que text) returns text language plpgsql as $$
begin
  execute que;
  return null;
exception when others then
  return sqlstate;
end $$;
create function pg_temp.leidas(h text) returns bigint language sql security definer as $$
  select count(*) from auditoria.lecturas where objeto_tipo = 'archivo' and objeto_id = pg_temp.id_de(h, 2) $$;
grant execute on all functions in schema pg_temp to public;

-- Una foto confirmada por servicio y un objeto en cada almacén.
set local session_replication_role = replica;
insert into public.archivos (id, unidad_id, servicio_id, tipo, bucket, ruta, mime, bytes, sha256, subido_en)
select pg_temp.id_de(h, 2), pg_temp.id_de(pg_temp.hospital_de(h)), pg_temp.id_de(h), 'estudio', 'evidencia',
       format('%s/estudio/2026/12/%s.jpg', pg_temp.id_de(h), pg_temp.id_de(h, 2)), 'image/jpeg', 10, sha256('foto'), now()
  from unnest(array['a', 'b', 'e', 'f']) h;
set local session_replication_role = origin;
insert into storage.objects (bucket_id, name, metadata)
select bucket, ruta, '{"size": 10, "mimetype": "image/jpeg"}' from public.archivos on conflict do nothing;

set local role authenticated;
do $$
declare
  h text;
  otro text;
  p record;
  v_antes bigint;
begin
  foreach h in array array['a', 'b', 'e', 'f'] loop
    for p in select quien from personas loop
      perform pg_temp.entrar(h, p.quien);
      assert not exists (select from storage.objects where bucket_id in ('evidencia', 'snapshots', 'temporal', 'respaldos')), h || ' ' || p.quien;
    end loop;
    perform pg_temp.entrar(h, 'residente');
    v_antes := pg_temp.leidas(h);
    assert (select ruta from app.fn_abrir_archivo(pg_temp.id_de(h, 2))) like pg_temp.id_de(h) || '/%', h || ': abre la suya';
    assert pg_temp.leidas(h) = v_antes + 1, h || ': queda en la bitácora';
    foreach otro in array array['a', 'b', 'e', 'f'] loop
      continue when otro = h;
      assert pg_temp.error_de(format('select * from app.fn_abrir_archivo(%L)', pg_temp.id_de(otro, 2))) = 'P0002', h || ' no abre la de ' || otro;
    end loop;
  end loop;
end $$;
reset role;

-- Volver a preparar los almacenes no la devuelve.
call app.configurar_almacenamiento();
do $$
begin
  assert (select array_agg(polname::text) from pg_policy where polrelid = 'storage.objects'::regclass and polname like 'gestor\_archivos\_%') = array['gestor_archivos_subir'];
end $$;
rollback;
