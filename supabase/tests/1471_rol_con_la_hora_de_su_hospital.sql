-- 1471 · El rol de tratantes de la jefatura se calcula con el día de su hospital. Uno a cada lado de la línea del cambio de
-- fecha: a cualquier hora, el día de al menos uno no es el de Mérida.
begin;
\ir lib/dos_hospitales.sql

set local session_replication_role = replica;
update public.unidades set zona_horaria = 'Etc/GMT+12' where id = pg_temp.id_de('a');
update public.unidades set zona_horaria = 'Etc/GMT-14' where id = pg_temp.id_de('b');
delete from public.ausentismos where servicio_id in (pg_temp.id_de('a'), pg_temp.id_de('b'), pg_temp.id_de('e'));
delete from public.rol_tratante where servicio_id in (pg_temp.id_de('a'), pg_temp.id_de('b'), pg_temp.id_de('e'));
update public.medicos_base set orden_rol = null where servicio_id in (pg_temp.id_de('a'), pg_temp.id_de('b'), pg_temp.id_de('e'));
update public.medicos_base set orden_rol = case when personal_id = pg_temp.id_de('a', 4) or personal_id = pg_temp.id_de('b', 4) or personal_id = pg_temp.id_de('e', 4) then 1 else 2 end
 where personal_id in (select pg_temp.id_de(h, n) from unnest(array['a', 'b', 'e']) h, unnest(array[2, 4]) n);
-- El primero del rol falta solo hoy, el hoy de cada hospital. En «e», el otro servicio del «a», nadie falta.
insert into public.ausentismos (unidad_id, servicio_id, personal_id, tipo, desde, hasta)
select pg_temp.id_de(h), pg_temp.id_de(h), pg_temp.id_de(h, 4), 'vacaciones', app.hoy_del_servicio(pg_temp.id_de(h)), app.hoy_del_servicio(pg_temp.id_de(h))
  from unnest(array['a', 'b']) h;
set local session_replication_role = origin;

do $$ begin
  assert (select count(*) > 0 from unnest(array['a', 'b']) h where app.hoy_del_servicio(pg_temp.id_de(h)) <> app.fecha_merida(now())), 'la prueba distingue los días';
end $$;
grant execute on function pg_temp.entrar(text, text) to authenticated;
set local role authenticated;

do $$
declare h text; r record;
begin
  foreach h in array array['a', 'b'] loop
    perform pg_temp.entrar(h, 'jefe');
    select * into r from app.rol_del_servicio() x where x.personal_id = pg_temp.id_de(h, 4);
    assert r.ausente and not r.siguiente, h || ': falta hoy, con el día de su hospital';
    assert (select x.personal_id = pg_temp.id_de(h, 2) from app.rol_del_servicio() x where x.siguiente), h || ': sigue el segundo';
    assert not exists (select from app.rol_del_servicio() x where x.personal_id::text !~ ('^' || h)), h || ': solo los suyos';
    assert not (select x.ausente from app.rol_del_servicio(r.ausente_hasta + 1) x where x.personal_id = pg_temp.id_de(h, 4)), h || ': con otro día, ese día';
  end loop;
  perform pg_temp.entrar('e', 'jefe');
  assert (select x.personal_id = pg_temp.id_de('e', 4) and not x.ausente from app.rol_del_servicio() x where x.siguiente), 'el otro servicio, el suyo';
end $$;
rollback;
