-- Registro de cambios, PR 6 (fase 3, docs/propuestas/fase-3-registro-de-cambios.md): con qué se pinta una pantalla de Quirófano.
--
--  · Con «quirofano» y «piso» encendidos en el servicio de la sesión, el cursor de la libreta. Hacen falta los dos: esas pantallas
--    enseñan también lo de sus pacientes, y una sola parte de la pantalla debe leer las dos cosas para no hacerlo dos veces.
--  · Si no, la huella de siempre de esos días (app.quirofano_version).
--  · Quien no entra a Quirófano, o pide un rango no válido, recibe el mismo rechazo de antes en los dos casos.
create function app.huella_de_quirofano(p_desde date, p_hasta date) returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v jsonb := app.cambios_de_la_sesion();
begin
  if app.unidad_quirofano() is not null and p_hasta >= p_desde and p_hasta - p_desde <= 62 and (v -> 'modulos') @> '["piso", "quirofano"]' then
    return v ->> 'cursor';
  end if;
  return app.quirofano_version(p_desde, p_hasta);
end $$;

revoke all on function app.huella_de_quirofano(date, date) from public, anon, authenticated, service_role;
grant execute on function app.huella_de_quirofano(date, date) to authenticated;

-- ── Lo que un paciente arrastra en Quirófano, con su propia clase ────────────────
--
-- Hasta hoy se anotaba como «cirugia», que toda pantalla de Quirófano del hospital tiene que releer. «operado» dice que lo que cambió
-- es el paciente (su cama, su nombre, su estado), no su cirugía: lo oyen las que enseñan pacientes de otros servicios (la mesa y la
-- programación oficial). Mi servicio ya sabe de los suyos por «paciente», y solo lee lo de ellos.
alter table privado.registro_cambios drop constraint registro_cambios_clase_check;
alter table privado.registro_cambios add constraint registro_cambios_clase_check check (clase in ('paciente', 'pendiente', 'pase', 'estudio', 'cirugia', 'operado', 'sala', 'junta', 'guardia', 'material', 'catalogo_material', 'persona', 'acceso', 'ajuste', 'atencion', 'aviso', 'asignado', 'serie'));

-- El sujeto es su cirugía o, si subió a la junta sin ella, su internamiento. De las cerradas, solo las de los últimos dos días.
create or replace function app.anotar_en_quirofano(p_estancias uuid[]) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select c.unidad_id, c.servicio_id, 'hospital', 'operado', c.id from public.cirugias c
   where c.estancia_id = any (p_estancias) and c.estado <> 'cancelada' and (c.cerrada_en is null or c.cerrada_en > now() - interval '2 days')
  on conflict do nothing;
  insert into privado.registro_cambios (unidad_id, servicio_id, alcance, clase, sujeto)
  select e.unidad_id, e.servicio_id, 'hospital', 'operado', e.id
    from public.estancias e join public.mesa_cirugia_datos d on d.unidad_id = e.unidad_id and d.ref_tipo = 'estancia' and d.ref_id = e.id
   where e.id = any (p_estancias) and d.subida_en is not null
  on conflict do nothing;
end $$;
