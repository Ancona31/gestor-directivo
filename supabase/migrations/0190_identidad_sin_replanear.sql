-- 0190 · Las funciones de identidad de la sesión dejan de re-planearse en cada llamada
--
-- Hallazgo (f1-siembra-demo, docs/estado/reportes/f1-siembra-demo.md §Rendimiento): con un servicio
-- lleno (37 internados) el tablero del jefe salía «No se pudo cargar el tablero». Lo tumba
-- app.censo_del_dia() (el tablero la lee junto con Hoy en el piso, sin `.catch`): 2.5 s sin carga y
-- 4–6 s por PostgREST con la máquina ocupada, cerca del tope de 8 s del rol authenticated; la
-- primera carga en frío lo pasa. Medido con track_functions: de 2.4 s, 1.6 s eran app.jefe() (4 659
-- llamadas, 0.23 ms cada una) y app.sesion() (4 356). Cada consulta anidada de censo_fila lleva las
-- políticas RLS «servicio_id = (select app.servicio_id()) and (select app.ambito()) …»; esas
-- funciones son LANGUAGE sql con SET search_path, que Postgres no puede incrustar: cada llamada
-- desde una sentencia nueva PLANEA otra vez su consulta. En plpgsql el plan se guarda en la sesión
-- y se reutiliza.
--
-- Cambio: las mismas seis funciones (jefe, sesion, servicio_id, unidad_id, es_jefe, ambito) con el
-- MISMO cuerpo, en plpgsql. Mismas firmas, mismo tipo de retorno, STABLE, SECURITY DEFINER y el
-- mismo search_path; `create or replace` conserva los grants. Sin coincidencia devuelven NULL igual
-- que antes (no una fila de nulos). Resultado medido: censo_del_dia 2.5 s → 0.7 s; prueba de
-- equivalencia contra los cuerpos anteriores en supabase/tests/190_identidad_sin_replanear.sql.

create or replace function app.jefe() returns public.personal
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  r public.personal;
begin
  select p.* into r
    from public.personal p
   where p.auth_user_id = auth.uid() and p.activo
     and (p.tipo = 'jefe'
          or exists (select from public.suplencias_jefatura s
                      where s.personal_id = p.id and s.anulado_en is null
                        and app.fecha_merida(now()) between s.desde and s.hasta))
     and (not p.requiere_segundo_factor
          or exists (select from privado.segundo_factor_sesiones v
                      where v.user_id = auth.uid() and v.sesion_auth = app.sesion_auth_id()
                        and v.verificado_en > now() - interval '12 hours'));
  if not found then
    return null;
  end if;
  return r;
end $$;

create or replace function app.sesion() returns public.sesiones_dispositivo
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  r public.sesiones_dispositivo;
begin
  select s.* into r
    from public.sesiones_dispositivo s
    join public.servicios sv on sv.id = s.servicio_id and sv.activo
   where s.id = auth.uid() and s.revocada_en is null
     and app.estado_de_sesion(s) = 'vigente';
  if not found then
    return null;
  end if;
  return r;
end $$;

create or replace function app.servicio_id() returns uuid
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
begin
  return coalesce((app.sesion()).servicio_id, (app.jefe()).servicio_id);
end $$;

create or replace function app.unidad_id() returns uuid
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
begin
  return coalesce((app.sesion()).unidad_id, (app.jefe()).unidad_id);
end $$;

create or replace function app.es_jefe() returns boolean
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
begin
  return auth.uid() is not null and (app.jefe()).id is not null;
end $$;

create or replace function app.ambito() returns text
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
begin
  return coalesce((app.sesion()).ambito::text, case when app.es_jefe() then 'jefe' end);
end $$;
