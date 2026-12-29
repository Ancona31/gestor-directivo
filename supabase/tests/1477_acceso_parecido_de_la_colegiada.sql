-- 1477 · «Se parece a», en las dos bandejas y con dos hospitales (a y b). «e» es otro servicio del hospital «a».
begin;
\ir lib/dos_hospitales.sql

-- En «e», que recibe las solicitudes, y en la colegiada de cada hospital, alguien con un nombre parecido.
set local session_replication_role = replica;
update public.personal set nombre_completo = 'Luis Cámara Ruiz Primero', activo = true where id = pg_temp.id_de('e', 5);
update public.personal set nombre_completo = 'Marta Solís Vera Primera', activo = true where id = pg_temp.id_de('a', 6);
update public.personal set nombre_completo = 'Marta Solís Vera Vecina', activo = true where id = pg_temp.id_de('b', 6);
delete from privado.solicitudes_acceso;
create function pg_temp.solicita(h text, n int, nombre text, categoria text) returns void language sql as $$
  select pg_temp.agregar(h, 'privado.solicitudes_acceso', jsonb_build_object('id', n, 'nombre', solicita.nombre, 'categoria', solicita.categoria,
    'grado', case when categoria = 'residente' then 'R2' end, 'rotante', false, 'estado', 'pendiente', 'resuelta_en', null, 'resuelta_por', null,
    'personal_id', null, 'servicio_hospital_id', case when categoria <> 'residente' then 1 end, 'nombre_buscable', app.nombre_normalizado(solicita.nombre),
    'equipo', sha256(convert_to(h || n, 'UTF8'))), h) $$;
do $$ begin
  perform pg_temp.solicita('e', 21, 'Luis Cámara Ruiz', 'colegiada_medico');
  perform pg_temp.solicita('e', 22, 'Marta Solís Vera', 'colegiada_medico');
  perform pg_temp.solicita('e', 23, 'Rosa Pérez Luna Mayor', 'residente');
  perform pg_temp.solicita('e', 24, 'Rosa Pérez Luna', 'colegiada_medico');
  perform pg_temp.solicita('e', 25, 'Tomás Ibarra Nieto', 'colegiada_medico');
  perform pg_temp.solicita('e', 26, 'Tomás Ibarra Nieto Hijo', 'colegiada_asistente');
end $$;
set local session_replication_role = origin;

create function pg_temp.parecidos(funcion text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  execute format('select jsonb_object_agg(right(id::text, 2), parecido_nombre) from app.%I()', funcion) into r;
  return r;
end $$;
grant execute on function pg_temp.parecidos(text) to public;

select pg_temp.entrar('a', 'moderador');
set local role authenticated;
do $$
declare r jsonb := pg_temp.parecidos('solicitudes_de_mi_colegiada');
begin
  assert r = '{"21": null, "22": "Marta Solís Vera Primera", "24": null, "25": "Tomás Ibarra Nieto Hijo", "26": "Tomás Ibarra Nieto"}', r::text;
end $$;
reset role;
select pg_temp.entrar('b', 'moderador');
set local role authenticated;
do $$ begin assert pg_temp.parecidos('solicitudes_de_mi_colegiada') is null, 'nada del otro hospital'; end $$;
-- La jefatura del servicio, como antes.
reset role;
select pg_temp.entrar('e', 'jefe');
set local role authenticated;
do $$
declare r jsonb := pg_temp.parecidos('solicitudes_de_mi_servicio');
begin
  assert r ->> '21' = 'Luis Cámara Ruiz Primero' and r ->> '22' = 'Marta Solís Vera Primera' and r ->> '24' = 'Rosa Pérez Luna Mayor'
     and r ->> '25' = 'Tomás Ibarra Nieto Hijo', r::text;
end $$;
reset role;
rollback;
