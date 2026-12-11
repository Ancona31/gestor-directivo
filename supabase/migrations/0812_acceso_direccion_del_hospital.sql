-- 0812 · Acceso, la dirección del hospital para la hoja de códigos de Jefatura › Accesos (plan
-- técnico docs/propuestas/acceso-plan-tecnico.md §3.5 y §4 «HojaCodigos»; especificación
-- docs/especificacion/acceso.md §3.3; maqueta docs/especificacion/origen/maquetas/acceso.html,
-- sección K «Hoja imprimible de códigos»).
--
-- La hoja lleva, en cada tira, la dirección fija del hospital (/h/<código>) y un QR que abre esa
-- dirección con el código de la persona. El jefe o su suplente necesitan saber el código de la
-- dirección de SU hospital; hasta ahora solo lo leía el servidor con la clave de servicio a partir
-- de un código ya conocido (app.unidad_de_codigo, app.hospital_de_codigo).
--
--   app.direccion_del_hospital() → table (codigo text, hospital text, servicio text)
--                                                                           [authenticated]
--     Jefe o suplente del servicio de la sesión (app.es_jefe()); si no, 42501. Una fila: el
--     código vigente de la dirección fija de la unidad de la sesión (nulo si la unidad aún no
--     tiene uno: la hoja sale sin dirección ni QR), el nombre del hospital (public.unidades) y el
--     del servicio (public.servicios). La unidad y el servicio salen de la sesión; no recibe
--     parámetros.
--
-- Reglas de varias unidades: security definer que toma el servicio y la unidad de la sesión en su
-- primera línea y filtra por ellos; sin tablas nuevas; grants mínimos con revoke previo.

create or replace function app.direccion_del_hospital()
returns table (codigo text, hospital text, servicio text)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_servicio uuid := app.servicio_id();
  v_unidad uuid := app.unidad_id();
begin
  if v_servicio is null or v_unidad is null or not app.es_jefe() then
    raise exception 'Solo el jefe del servicio o su suplente' using errcode = '42501';
  end if;
  return query
    select (select c.codigo from privado.codigos_hospital c
             where c.unidad_id = v_unidad and c.revocado_en is null),  -- uno vigente por unidad (0800)
           u.nombre, s.nombre
      from public.servicios s
      join public.unidades u on u.id = s.unidad_id
     where s.id = v_servicio and s.unidad_id = v_unidad;
end $$;

revoke all on function app.direccion_del_hospital() from public, anon, authenticated, service_role;
grant execute on function app.direccion_del_hospital() to authenticated;
