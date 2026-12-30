-- 1516 · Las especialidades de valoración (pedido 142; docs/especificacion/atencion-a-pacientes.md §3.3).
--
--  · Al catálogo de interconsultas se suma Neumología: en los servicios que ya existen y en los nuevos. Para sumar otra después, este
--    mismo bloque con su nombre en `nuevas`.
--  · A la familia no se le nombra Infectología: lee «Valoración por otro servicio». Para no nombrar otra, se agrega en `callar`.

do $$
declare
  nuevas constant text[] := array['Neumología'];
  f constant regprocedure := 'app.sembrar_catalogos_servicio(uuid)';
  antes constant text := $a$'Medicina física y rehabilitación', 'Geriatría'$a$;
  v text := pg_get_functiondef(f);
begin
  if length(v) - length(replace(v, antes, '')) <> length(antes) then
    raise exception '1516: % ya no es la que se esperaba', f;
  end if;
  execute replace(v, antes, antes || (select string_agg(', ' || quote_literal(n), '' order by o) from unnest(nuevas) with ordinality x (n, o)));

  -- Servicio por servicio. Al que no tiene ninguna activa no se le agrega: su lista es la de fábrica completa y dejaría de verse.
  -- La que un servicio ya tenga, aunque la haya apagado o la escriba distinto, se queda como está.
  insert into public.cat_servicios_interconsulta (unidad_id, servicio_id, nombre)
  select s.unidad_id, s.id, n from public.servicios s cross join unnest(nuevas) n
   where exists (select from public.cat_servicios_interconsulta c where c.servicio_id = s.id and c.activo)
  on conflict do nothing;
end $$;

-- Igual que en la 1508; cambia qué especialidades se callan, y se comparan sin acentos ni mayúsculas.
create or replace function app.atencion_valoraciones(e public.estancias, p_motivos jsonb) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with callar as (select app.normalizar_busqueda(n) as n from unnest(array['Infectología']) n)
  select coalesce(jsonb_agg(x.nombre order by x.nombre nulls last), '[]')
    from (select distinct s.nombre
            from jsonb_array_elements(p_motivos) m
            left join public.pendientes q on q.id = (m ->> 'pendiente_id')::uuid and q.servicio_id = e.servicio_id and q.estancia_id = e.id
            left join public.cat_servicios_interconsulta s on s.servicio_id = e.servicio_id
                 and app.normalizar_busqueda(s.nombre) not in (select c.n from callar c)
                 and app.normalizar_busqueda(s.nombre) = app.normalizar_busqueda(trim(coalesce(nullif(trim(q.datos ->> 'servicio'), ''), q.descripcion)))
           where m ->> 'clave' = 'falta_valoracion') x
$$;
comment on function app.atencion_valoraciones(public.estancias, jsonb) is
  'De qué servicios falta valoración, como se le dice a la familia: el nombre del catálogo, o nulo si no está en él o no se nombra (1508, 1516).';
