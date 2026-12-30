-- 1483 · La dirección para un papel del servicio. Con dos hospitales (a y b) y otro servicio del «a» (e): cada quien ve solo la suya.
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
create temp table dir (hospital text, id uuid, vigente boolean);
grant select on dir to public;
grant execute on all functions in schema pg_temp to public;

set local session_replication_role = replica;
delete from privado.atencion_enlaces;
set local session_replication_role = origin;
do $$
begin
  perform pg_temp.entrar('a', 'jefe');
  assert app.fn_direccion_para_el_paciente() is null, 'sin dirección, null; mirarla no la crea';
  assert not exists (select from privado.atencion_enlaces);
end $$;
insert into dir select h, gen_random_uuid(), v from unnest(array['a', 'b', 'e']) h cross join unnest(array[true, false]) v;
insert into privado.atencion_enlaces (id, unidad_id, servicio_id, token_hash, version_clave, creado_en, cambiado_en, cambiado_por)
select d.id, s.unidad_id, s.id, sha256(convert_to(d.id::text, 'UTF8')), 1, now(), case when not d.vigente then now() end,
       case when not d.vigente then (select p.id from public.personal p where p.servicio_id = s.id limit 1) end
  from dir d join public.servicios s on s.id = pg_temp.id_de(d.hospital);

do $$
declare
  h text;
  quien text;
begin
  foreach h in array array['a', 'b', 'e'] loop
    foreach quien in array array['jefe', 'residente', 'medico_base'] loop
      perform pg_temp.entrar(h, quien);
      assert app.fn_direccion_para_el_paciente() = jsonb_build_object('id', (select d.id from dir d where d.hospital = h and d.vigente), 'version_clave', 1),
        h || ' ' || quien || ': la vigente de su servicio';
    end loop;
  end loop;
  foreach quien in array array['colegiada', 'proveedor', 'moderador'] loop
    perform pg_temp.entrar('a', quien);
    assert pg_temp.error_de('select app.fn_direccion_para_el_paciente()') = '42501', quien || ' no puede';
  end loop;
end $$;
do $$ begin raise notice '1483: dirección para el paciente ✓'; end $$;
rollback;
