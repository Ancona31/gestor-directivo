-- 1447 · Los anuncios de la tele de turnos. Con dos hospitales (a y b) y otro servicio del «a» (e): ni se ven, ni se tocan, ni
-- salen en la tele de los demás; tampoco sus imágenes.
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
create function pg_temp.dice(titulo text, texto text default null, imagen uuid default null, dibujo text default 'aviso') returns jsonb language sql as $$
  select jsonb_build_object('contenido', jsonb_build_object('dibujo', dibujo, 'titulo', titulo, 'texto', texto, 'imagen', imagen)) $$;
create function pg_temp.tele(h text) returns jsonb language sql as $$ select app.tele_de_turnos(sha256(convert_to('tele ' || h, 'UTF8')), '10.0.0.1') $$;
create function pg_temp.foto(h text, imagen uuid) returns text language sql as $$ select pg_temp.id_de(h)::text || '/anuncio-' || imagen::text || '.jpg' $$;
create function pg_temp.subir(ruta text) returns text language sql as $$
  select pg_temp.error_de(format('insert into storage.objects (bucket_id, name, metadata) values (''anuncios'', %L, ''{"size": 9, "mimetype": "image/jpeg"}'')', ruta)) $$;
create temp table visto (que text primary key, id uuid default gen_random_uuid());
insert into visto (que) values ('a1'), ('a2'), ('foto'), ('foto_b');
grant all on visto to public;
grant execute on all functions in schema pg_temp to public;

set local session_replication_role = replica;
delete from public.atencion_anuncios;
delete from privado.tele_enlaces;
set local session_replication_role = origin;
insert into privado.tele_enlaces (id, unidad_id, servicio_id, token_hash, version_clave, creado_por)
select gen_random_uuid(), s.unidad_id, s.id, sha256(convert_to('tele ' || h, 'UTF8')), 1, (select id from public.personal p where p.servicio_id = s.id limit 1) from unnest(array['a', 'b', 'e']) h join public.servicios s on s.id = pg_temp.id_de(h);
-- El almacén: privado, solo JPG y sin nada más que subir y leer.
do $$
begin
  assert (select not public and allowed_mime_types = array['image/jpeg'] and file_size_limit = 2097152 from storage.buckets where id = 'anuncios');
end $$;

-- Las sube el servidor.
do $$ begin assert pg_temp.subir(pg_temp.foto('b', (select id from visto where que = 'foto_b'))) = 'bien'; end $$;

-- ── El jefe ────────────────────────────────────────────────────────────────────
select pg_temp.entrar('a', 'jefe');
set local role authenticated;
do $$
declare
  a1 uuid := (select id from visto where que = 'a1');
  a2 uuid := (select id from visto where que = 'a2');
  f uuid := (select id from visto where que = 'foto');
  k uuid := gen_random_uuid();
  r jsonb;
  malo jsonb;
begin
  r := app.atencion_del_dia();
  assert r -> 'anuncios' = '[]' and r -> 'anuncio_del_dia' = 'true', 'de fábrica, solo el que se escribe solo';
  perform app.fn_anuncio(a1, pg_temp.dice('Hoy se atiende hasta las 12'), null, k);
  perform app.fn_anuncio(a1, pg_temp.dice('Hoy se atiende hasta las 12'), null, k);
  assert (select count(*) from public.atencion_anuncios) = 1, 'repetido, es el mismo';
  foreach malo in array array['{}', '[]', '{"otro": 1}', '{"contenido": {"titulo": "Uno"}}', '{"contenido": "x"}', '{"sale": true}', pg_temp.dice(null), pg_temp.dice(''),
    pg_temp.dice(' Uno'), pg_temp.dice(repeat('x', 61)), pg_temp.dice('Uno', repeat('x', 81)), pg_temp.dice('Uno', ''), pg_temp.dice('Uno', dibujo => 'gato'),
    pg_temp.dice(null) || '{"sale": null}']::jsonb[] loop
    assert pg_temp.error_de(format('select app.fn_anuncio(gen_random_uuid(), %L)', malo)) = '22023', malo::text;
  end loop;

  -- La imagen: sin subirla no se guarda, y va sola. Subirla directo, sin pasar por el servidor, no se puede ni en su carpeta.
  assert pg_temp.error_de(format('select app.fn_anuncio(%L, %L)', a2, pg_temp.dice(null, null, f))) = 'P0002', 'primero se sube';
  assert pg_temp.subir(pg_temp.foto('a', f)) = '42501' and pg_temp.subir(pg_temp.foto('b', gen_random_uuid())) = '42501';
  execute 'reset role';
  assert pg_temp.subir(pg_temp.foto('a', f)) = 'bien' and pg_temp.subir(pg_temp.foto('a', gen_random_uuid())) = 'bien' and pg_temp.subir(pg_temp.foto('e', gen_random_uuid())) = 'bien';
  execute 'set local role authenticated';
  assert (select count(*) from storage.objects where bucket_id = 'anuncios') = 0, 'la que ningún anuncio usa no se lee';
  assert pg_temp.error_de(format('select app.fn_anuncio(%L, %L)', a2, pg_temp.dice('Uno', null, f))) = '22023', 'con imagen no lleva letras';
  assert pg_temp.error_de(format('select app.fn_anuncio(%L, %L)', a2, pg_temp.dice(null, null, (select id from visto where que = 'foto_b')))) = 'P0002', 'la imagen de otro hospital, no';
  perform app.fn_anuncio(a2, pg_temp.dice(null, null, f));
  assert (select count(*) from storage.objects where bucket_id = 'anuncios') = 1, 'solo ve las suyas';
  perform app.fn_anuncio(a2, '{"retirado": true}', '{"retirado": false}');
  assert (select count(*) from storage.objects where bucket_id = 'anuncios') = 0, 'borrado el anuncio, tampoco su imagen';
  perform app.fn_anuncio(a2, '{"retirado": false}', '{"retirado": true}');

  -- Cambia, apaga y borra; y se puede regresar.
  perform app.fn_anuncio(a1, pg_temp.dice('Hoy se atiende hasta la 1', 'Llegue antes', dibujo => 'reloj'), pg_temp.dice('Hoy se atiende hasta las 12'));
  perform app.fn_anuncio(a1, '{"sale": false}', '{"sale": true}');
  r := app.atencion_del_dia() -> 'anuncios';
  assert jsonb_array_length(r) = 2 and exists (select from jsonb_array_elements(r) x
    where x = jsonb_build_object('id', a1, 'dibujo', 'reloj', 'titulo', 'Hoy se atiende hasta la 1', 'texto', 'Llegue antes', 'imagen', null, 'sale', false)), r::text;
  perform app.fn_anuncio(a1, '{"retirado": true}', '{"retirado": false}');
  assert jsonb_array_length(app.atencion_del_dia() -> 'anuncios') = 1;
  assert pg_temp.error_de(format('select app.fn_anuncio(%L, ''{"sale": true}'', ''{"sale": false}'')', a1)) = 'P0002', 'borrado ya no se cambia';
  perform app.fn_anuncio(a1, '{"retirado": false}', '{"retirado": true}');
  perform app.fn_anuncio(a1, '{"sale": true}', '{"sale": false}');
  assert pg_temp.error_de(format('select app.fn_anuncio(%L, ''{"sale": true}'')', a1)) = 'P0002', 'ese id ya existe';
  assert pg_temp.error_de('insert into public.atencion_anuncios default values') = '42501' and pg_temp.error_de('update public.atencion_anuncios set sale = false') = '42501';
  perform app.fn_anuncio_del_dia(false, '{"sale": true}');
  assert app.atencion_del_dia() -> 'anuncio_del_dia' = 'false';
  assert pg_temp.error_de('select app.fn_anuncio_del_dia(null)') = '22023';
end $$;
reset role;

-- ── La tele: los que salen en ese servicio, y nada más ─────────────────────────
do $$
declare
  r jsonb := pg_temp.tele('a');
  f uuid := (select id from visto where que = 'foto');
begin
  assert r -> 'anuncio_del_dia' = 'false' and jsonb_array_length(r -> 'anuncios') = 2;
  assert exists (select from jsonb_array_elements(r -> 'anuncios') x
    where x = jsonb_build_object('dibujo', 'aviso', 'titulo', null, 'texto', null, 'imagen', f, 'ruta', pg_temp.foto('a', f))), 'la imagen y dónde está: ' || r;
  assert pg_temp.tele('b') -> 'anuncios' = '[]' and pg_temp.tele('b') -> 'anuncio_del_dia' = 'true';
  assert pg_temp.tele('e') -> 'anuncios' = '[]' and pg_temp.tele('e') -> 'anuncio_del_dia' = 'true';
  update public.atencion_anuncios set sale = false where imagen = f;
  assert jsonb_array_length(pg_temp.tele('a') -> 'anuncios') = 1, 'apagado no sale';
  update public.atencion_anuncios set retirado = true where imagen is null;
  assert pg_temp.tele('a') -> 'anuncios' = '[]', 'borrado tampoco';
end $$;

-- ── Los demás ──────────────────────────────────────────────────────────────────
do $$
declare
  h text;
  a2 uuid := (select id from visto where que = 'a2');
begin
  foreach h in array array['b', 'e'] loop
    perform pg_temp.entrar(h, 'jefe');
    execute 'set local role authenticated';
    assert (select count(*) from public.atencion_anuncios) = 0 and app.atencion_del_dia() -> 'anuncios' = '[]';
    assert not exists (select from storage.objects where bucket_id = 'anuncios' and name like pg_temp.id_de('a') || '/%');
    assert pg_temp.error_de(format('select app.fn_anuncio(%L, ''{"sale": true}'', ''{"sale": false}'')', a2)) = 'P0002', 'no lo encuentra';
    assert pg_temp.error_de(format('select app.fn_anuncio(%L, %L)', a2, pg_temp.dice('Otro'))) = 'P0002', 'ni lo pisa';
    execute 'reset role';
  end loop;
  perform pg_temp.entrar('a', 'residente');
  execute 'set local role authenticated';
  assert (select count(*) from public.atencion_anuncios) = 0 and (select count(*) from storage.objects where bucket_id = 'anuncios') = 0, 'solo el jefe';
  assert pg_temp.subir(pg_temp.foto('a', gen_random_uuid())) = '42501';
  assert pg_temp.error_de(format('select app.fn_anuncio(gen_random_uuid(), %L)', pg_temp.dice('Uno'))) = '42501' and pg_temp.error_de('select app.fn_anuncio_del_dia(true)') = '42501';
  execute 'reset role';
end $$;

-- Dos personas: lo que dice, si sale y si se borró chocan cada uno por su lado.
do $$
declare
  a2 uuid := (select id from visto where que = 'a2');
  f uuid := (select id from visto where que = 'foto');
begin
  perform app.proteger_guardados(pg_temp.id_de('a'), 'acceso', true);
  perform pg_temp.entrar('a', 'jefe');
  perform app.fn_anuncio(a2, pg_temp.dice('Uno'), pg_temp.dice(null, null, f));
  assert pg_temp.error_de(format('select app.fn_anuncio(%L, %L, %L)', a2, pg_temp.dice('Dos'), pg_temp.dice(null, null, f))) = 'PT409', 'ya no es lo que se veía';
  assert pg_temp.error_de(format('select app.fn_anuncio(%L, ''{"sale": true}'', ''{"sale": false}'')', a2)) = 'bien';
  assert pg_temp.error_de('select app.fn_anuncio_del_dia(true, ''{"sale": false}'')') = 'bien';
  assert pg_temp.error_de('select app.fn_anuncio_del_dia(false, ''{"sale": false}'')') = 'PT409';
  -- Hasta 20.
  insert into public.atencion_anuncios (id, unidad_id, servicio_id, dibujo, titulo)
  select gen_random_uuid(), s.unidad_id, s.id, 'aviso', 'Uno' from public.servicios s, generate_series(1, 19) where s.id = pg_temp.id_de('a');
  assert pg_temp.error_de(format('select app.fn_anuncio(gen_random_uuid(), %L)', pg_temp.dice('Uno'))) = 'P0001';
  assert pg_temp.error_de(format('select app.fn_anuncio(%L, ''{"retirado": false}'', ''{"retirado": true}'')', (select id from visto where que = 'a1'))) = 'P0001';
  perform pg_temp.entrar('b', 'jefe');
  assert pg_temp.error_de(format('select app.fn_anuncio(gen_random_uuid(), %L)', pg_temp.dice('Uno'))) = 'bien', 'la cuenta es de cada servicio';
end $$;

-- El jefe los ve en vivo, y el vecino no recibe nada.
create function pg_temp.version(h text) returns text language plpgsql as $$
begin
  perform pg_temp.entrar(h, 'jefe');
  return app.en_vivo_version();
end $$;
select pg_temp.version('a') as antes_a, pg_temp.version('b') as antes_b \gset
savepoint cambia;
update public.atencion_anuncios set titulo = 'Otro' where id = (select id from visto where que = 'a2');
release cambia;
select pg_temp.version('a') <> :'antes_a' and pg_temp.version('b') = :'antes_b' as en_vivo \gset
\if :en_vivo
\else
  \echo 'Cambiar un anuncio no se ve en vivo'
  select 1/0;
\endif
rollback;
