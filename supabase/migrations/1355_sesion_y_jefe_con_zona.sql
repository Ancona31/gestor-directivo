-- 1355 · Base: la sesión y la cuenta del jefe, junto con la zona de su unidad.
-- Origen: docs/propuestas/fase-2-hospitales-y-hora.md §2 (Hora, regla 4). La app las llama EN LUGAR de app.sesion() y
-- app.jefe(), no además: la zona llega sin un viaje más. Las dos de antes siguen igual: en ellas se apoya la RLS.
-- Sin sesión o sin jefe vigente, cero renglones.
--
-- Varias unidades: la zona es la de la unidad de la propia sesión o cuenta.

create function app.sesion_con_zona() returns table (sesion public.sesiones_dispositivo, zona_horaria text)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s public.sesiones_dispositivo := app.sesion();
begin
  return query select s, u.zona_horaria from public.unidades u where u.id = s.unidad_id;
end $$;
revoke all on function app.sesion_con_zona() from public, anon, authenticated, service_role;
grant execute on function app.sesion_con_zona() to authenticated;

create function app.jefe_con_zona() returns table (jefe public.personal, zona_horaria text)
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  j public.personal := app.jefe();
begin
  return query select j, u.zona_horaria from public.unidades u where u.id = j.unidad_id;
end $$;
revoke all on function app.jefe_con_zona() from public, anon, authenticated, service_role;
grant execute on function app.jefe_con_zona() to authenticated;
