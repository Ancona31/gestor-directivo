-- Hasta 100 sesiones ficticias (médicos y residentes del servicio con más internados) para
-- gentio.mjs. SOLO LOCAL. Si hay menos personas, se repiten con otro dispositivo.
create schema if not exists medicion;
create table if not exists medicion.sesiones (n int primary key, usuario uuid, sesion uuid);
truncate medicion.sesiones;

do $$
declare
  r record;
  v uuid;
begin
  for r in
    select row_number() over (order by vuelta, id) as n, *
      from (select p.*, vuelta
              from public.personal p, generate_series(1, 50) as vuelta
             where p.tipo in ('residente', 'medico_base')
               and p.activo
               and p.servicio_id = (select servicio_id from public.estancias
                                     where egreso_en is null
                                     group by 1 order by count(*) desc limit 1)) q
     order by vuelta, id
     limit 100
  loop
    v := gen_random_uuid();
    insert into auth.users (id, is_anonymous, instance_id, aud, role)
    values (v, true, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');
    insert into public.sesiones_dispositivo
      (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, origen, recordado)
    values (v, r.servicio_id, r.unidad_id, 'personal', r.id, true, 'codigo', true);
    insert into privado.actividad_sesiones (sesion_id, actividad_en, desbloqueada_en)
    values (v, now(), now())
    on conflict (sesion_id) do update set actividad_en = now(), desbloqueada_en = now();
    insert into medicion.sesiones values (r.n, v, gen_random_uuid());
  end loop;
end $$;
