-- Para las pruebas de mover sin pisarse (1472 y 1473); después de lib/quirofano_dos_personas.sql. En A, un segundo servicio
-- de Argus, Cirugía General, con su jefe, Dani. pg_temp.v: lo que la pantalla sabe de una programación. Todo ficticio.
insert into public.servicios (id, unidad_id, nombre, clave) values (pg_temp.k('sc'), pg_temp.k('ua'), 'Cirugía', 'qx-dos-c');
insert into public.configuracion_servicio (servicio_id, unidad_id) values (pg_temp.k('sc'), pg_temp.k('ua'));
update public.servicios_hospital set servicio_argus_id = pg_temp.k('sc')
 where unidad_id = pg_temp.k('ua') and upper(abreviatura) = 'CG' and quitado_en is null;
insert into auth.users (id, is_anonymous) values (pg_temp.k('dani'), false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
  values (pg_temp.k('p-dani'), pg_temp.k('ua'), pg_temp.k('sc'), 'jefe', 'Dani', pg_temp.k('dani'));
select app.proteger_guardados(pg_temp.k('sc'), 'quirofano', true);

create function pg_temp.v(p uuid) returns jsonb language sql security definer as $$
  select app.programacion_vista(x) - 'tiempo' from public.programaciones_quirofano x where x.id = p $$;
-- Dónde está: «+1 vespertino 2», «cola» o «no hay».
create function pg_temp.lugar(l jsonb, u text default 'ua') returns text language sql stable security definer as $$
  select case when jsonb_typeof(l) is distinct from 'object' then 'cola' else
    format('+%s %s %s', (l ->> 'fecha')::date - pg_temp.dia(u), l ->> 'turno',
           case when (l ->> 'turno_completo')::boolean then 'completo' else l ->> 'espacio' end) end $$;
create function pg_temp.esta(p uuid, u text default 'ua') returns text language sql security definer as $$
  select case when x.liberada_en is null then pg_temp.lugar(app.programacion_vista(x) -> 'lugar', u) else 'cola' end
    from public.programaciones_quirofano x where x.id = p $$;
create function pg_temp.min(p uuid) returns integer language sql security definer as
  $$ select duracion_min from public.programaciones_quirofano where id = p $$;
create function pg_temp.vivas(c uuid) returns integer language sql security definer as
  $$ select count(*)::integer from public.programaciones_quirofano where cirugia_id = c and liberada_en is null $$;
-- El choque de un lugar: «+1 vespertino 2|Beto», o el código y la pista si no fue un choque.
create function pg_temp.choca(q text) returns text language plpgsql as $$
declare f jsonb := pg_temp.falla(q); d jsonb := f #> '{detalle,datos,0}';
begin
  if f is null then return 'guardó'; end if;
  if f ->> 'pista' is distinct from 'dato_cambio' then return concat_ws('|', f ->> 'codigo', nullif(f ->> 'pista', '')); end if;
  assert f ->> 'codigo' = 'PT409' and jsonb_array_length(f #> '{detalle,datos}') = 1 and d ->> 'en' is not null, f::text;
  return concat_ws('|', case when d ->> 'dato' = 'lugar' then pg_temp.lugar(d -> 'ahora') else d ->> 'dato' || ' ' || (d ->> 'ahora') end,
                   d #>> '{por,nombre}');
end $$;
grant execute on all functions in schema pg_temp to public;
