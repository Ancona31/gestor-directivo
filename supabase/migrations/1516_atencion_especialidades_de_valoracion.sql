-- 1516 · A la familia se le dice de qué especialidad es la valoración que falta, la que sea (Ángel, 30-dic: «que salga que tiene
-- pendiente valoración por infectologia neumologia o la especialidad que sea»; docs/especificacion/atencion-a-pacientes.md §3.3).
--
--  · Al catálogo de interconsultas se suma Neumología: en los servicios que ya existen y en los nuevos. Para sumar otra después, este
--    mismo bloque con su nombre en `nuevas`.
--  · app.especialidades_conocidas(): las que la app reconoce además del catálogo de cada servicio, con otras formas de decirlas.
--  · app.especialidad_de(servicio, texto): el nombre de la especialidad con la que empieza lo que se escribió, o nulo. Contesta el
--    nombre de la lista, nunca lo escrito: ahí puede venir un médico, el motivo o el diagnóstico.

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

-- Las palabras que no distinguen («de», «y», «la»…), los acentos y las mayúsculas no cuentan (app.normalizar_busqueda).
create function app.especialidades_conocidas() returns table (nombre text, otras text[])
language sql immutable set search_path = pg_catalog, pg_temp as $$
  values
    ('Alergología', '{}'),
    ('Anestesiología', array['Anestesia']),
    ('Angiología y cirugía vascular', array['Angiología', 'Cirugía vascular']),
    ('Audiología', '{}'),
    ('Cardiología', array['Cardio']),
    ('Cirugía bariátrica', '{}'),
    ('Cirugía cardiovascular', array['Cirugía cardiaca', 'Cirugía cardiotorácica']),
    ('Cirugía de tórax', array['Cirugía torácica']),
    ('Cirugía general', '{}'),
    ('Cirugía maxilofacial', array['Maxilofacial']),
    ('Cirugía oncológica', array['Oncología quirúrgica']),
    ('Cirugía pediátrica', '{}'),
    ('Cirugía plástica', '{}'),
    ('Clínica de heridas', '{}'),
    ('Clínica del dolor', array['Algología']),
    ('Coloproctología', array['Proctología']),
    ('Cuidados paliativos', array['Medicina paliativa']),
    ('Dermatología', '{}'),
    ('Endocrinología', array['Endocrino']),
    ('Epidemiología', '{}'),
    ('Estomatología', array['Odontología']),
    ('Gastroenterología', array['Gastro']),
    ('Genética', '{}'),
    ('Geriatría', '{}'),
    ('Ginecología y obstetricia', array['Ginecología', 'Gineco', 'Obstetricia']),
    ('Hematología', '{}'),
    ('Hepatología', '{}'),
    ('Infectología', array['Infecto']),
    ('Inmunología', '{}'),
    ('Medicina familiar', '{}'),
    ('Medicina física y rehabilitación', array['Medicina física', 'Rehabilitación']),
    ('Medicina interna', '{}'),
    ('Medicina nuclear', '{}'),
    ('Medicina preventiva', '{}'),
    ('Nefrología', array['Nefro']),
    ('Neumología', array['Neumo']),
    ('Neurocirugía', '{}'),
    ('Neurología', '{}'),
    ('Nutrición', array['Nutriología']),
    ('Oftalmología', '{}'),
    ('Oncología', '{}'),
    ('Otorrinolaringología', array['Otorrino']),
    ('Pediatría', '{}'),
    ('Psicología', '{}'),
    ('Psiquiatría', '{}'),
    ('Radiología', array['Imagenología']),
    ('Radioterapia', '{}'),
    ('Reumatología', '{}'),
    ('Terapia intensiva', array['Cuidados intensivos', 'Medicina crítica', 'UCI']),
    ('Toxicología', '{}'),
    ('Trabajo social', '{}'),
    ('Traumatología y ortopedia', array['Traumatología', 'Ortopedia']),
    ('Urgencias', '{}'),
    ('Urología', '{}')
$$;
comment on function app.especialidades_conocidas() is
  'Las especialidades que la app reconoce además del catálogo de cada servicio, y otras formas de decirlas (1516).';

create function app.especialidad_de(p_servicio uuid, p_texto text) returns text
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  with t as (select regexp_replace(app.normalizar_busqueda(p_texto), '^((solicitar|interconsulta|ic|i c|valorar|valoracion|revaloracion|urgente|servicio) )*', '') as x),
  formas as (
    select c.nombre, app.normalizar_busqueda(c.nombre) as forma, 1 as orden from public.cat_servicios_interconsulta c where c.servicio_id = p_servicio
    union all
    -- Si el servicio la tiene en su catálogo, se dice como él la escribe.
    select coalesce(c.nombre, k.nombre), app.normalizar_busqueda(f), 2
      from app.especialidades_conocidas() k cross join lateral unnest(k.nombre || k.otras) f
      left join public.cat_servicios_interconsulta c on c.servicio_id = p_servicio and app.normalizar_busqueda(c.nombre) = app.normalizar_busqueda(k.nombre))
  select f.nombre from formas f, t
   where f.forma <> '' and starts_with(t.x || ' ', f.forma || ' ')
     -- «Por cirugía cardiaca previa» es un antecedente, no a quién se le pide.
     and not starts_with(t.x, f.forma || ' previ')
   order by length(f.forma) desc, f.orden limit 1
$$;
comment on function app.especialidad_de(uuid, text) is
  'La especialidad con la que empieza un texto, con el nombre del catálogo o de las conocidas; nulo si no se reconoce (1516).';
revoke all on function app.especialidades_conocidas(), app.especialidad_de(uuid, text) from public, anon, authenticated, service_role;

create or replace function app.atencion_valoraciones(e public.estancias, p_motivos jsonb) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(x.nombre order by x.nombre nulls last), '[]')
    from (select distinct app.especialidad_de(e.servicio_id, coalesce(nullif(trim(q.datos ->> 'servicio'), ''), q.descripcion)) as nombre
            from jsonb_array_elements(p_motivos) m
            left join public.pendientes q on q.id = (m ->> 'pendiente_id')::uuid and q.servicio_id = e.servicio_id and q.estancia_id = e.id
           where m ->> 'clave' = 'falta_valoracion') x
$$;
comment on function app.atencion_valoraciones(public.estancias, jsonb) is
  'De qué especialidades falta valoración, como se le dice a la familia; nulo si no se reconoce cuál es (1508, 1516).';
