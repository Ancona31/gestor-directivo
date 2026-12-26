-- Se suma a acceso_dos_hospitales.sql para las pruebas de datos y teléfonos (1428–1430). Hospital A: Mara (moderadora con
-- cuenta y sin jefatura), Eva y Raúl (colegiada) y Luis (proveedor). Hospital B: Mirna (moderadora), Olga (colegiada) y
-- Pepe (proveedor).
insert into auth.users (id, is_anonymous) select pg_temp.k('c-' || x), false from unnest(array['mara', 'mirna']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
select pg_temp.k(x.id), pg_temp.k('u' || x.h), pg_temp.k('s' || x.h), x.tipo::public.tipo_personal, x.nombre,
       case when x.tipo = 'moderador' then pg_temp.k('c-' || x.id) end
  from (values ('mara', 'a', 'moderador', 'Mara Ficticia'), ('mirna', 'b', 'moderador', 'Mirna Vecina'),
               ('eva', 'a', 'colegiada_medico', 'Eva Peres'), ('raul', 'a', 'colegiada_asistente', 'Raúl Ficticio'),
               ('olga', 'b', 'colegiada_medico', 'Olga Vecina'), ('luis', 'a', 'proveedor', 'Luis Ficticio'),
               ('pepe', 'b', 'proveedor', 'Pepe Vecino')) x(id, h, tipo, nombre);
insert into privado.colegiada_anfitrion (unidad_id, servicio_id)
  values (pg_temp.k('ua'), pg_temp.k('sa')), (pg_temp.k('ub'), pg_temp.k('sb'));
insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id)
  values (pg_temp.k('ua'), pg_temp.k('sa'), pg_temp.k('mara'), pg_temp.k('sa')),
         (pg_temp.k('ub'), pg_temp.k('sb'), pg_temp.k('mirna'), pg_temp.k('sb'));
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
select p.id, p.unidad_id, p.servicio_id, p.tipo, 'Urología' from public.personal p
 where p.tipo in ('colegiada_medico', 'colegiada_asistente') and p.servicio_id in (pg_temp.k('sa'), pg_temp.k('sb'));
insert into public.proveedores_miembros (personal_id, unidad_id, servicio_id, empresa_nombre)
select p.id, p.unidad_id, p.servicio_id, 'Empresa Vieja' from public.personal p
 where p.tipo = 'proveedor' and p.servicio_id in (pg_temp.k('sa'), pg_temp.k('sb'));
grant execute on all functions in schema pg_temp to public;
