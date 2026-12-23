-- 1274 · Material de osteosíntesis: operaciones (prefijos CIE-9) de los sistemas sugeridos.
-- Origen: el jefe de servicio pidió «activas y luego corriges» (12-dic): los prefijos se siembran ya
-- y la jefatura los corrige en el editor del sistema. Plan técnico
-- docs/propuestas/material-plan-tecnico.md §10. ARCHIVO GENERADO por
-- scripts/material/generar-cie9.mjs a partir de docs/referencias/catalogo-nacional/sistemas-cie9.csv:
-- no se edita a mano; su prueba (vitest) falla si no coincide con lo que genera el guion.
--
--  · 141 sistemas sugeridos con sus prefijos CIE-9-MC de procedimientos (20 marcados
--    «revisar» en el CSV: la nota dice por qué). Quirófano los usa para sugerir el sistema según la
--    operación programada; no hay llave a ningún catálogo.
--
-- app.cie9_de_fabrica(p_sistema text) → text[]: los prefijos de un sistema de fábrica (por su
-- nombre de fábrica, de_fabrica); nulo si no es de fábrica. INTERNA (sin grants).
-- app.sembrar_cie9_material(p_servicio uuid) → integer (sistemas que recibieron prefijos). INTERNA:
-- sin grants; la llama esta migración con cada servicio que ya existe (nunca del cliente). Solo
-- toca sistemas de origen «sugerido» de ese servicio, localizados por de_fabrica, y SOLO si sus
-- prefijos están vacíos: lo que la jefatura ya puso no se pisa. Idempotente.
-- Servicio nuevo: el disparador cie9_de_fabrica (BEFORE INSERT en sistemas_material) pone los
-- prefijos a cada sistema sugerido que la siembra de 1272 crea, si llega sin ellos: nace con su
-- versión 1 y respeta el interruptor de pruebas locales de 1272 (sin siembra, no hay filas).
--
-- Varias unidades: servicio por servicio; los que ya existen, uno por uno; los nuevos, fila por
-- fila con el servicio de la fila.
create or replace function app.cie9_de_fabrica(p_sistema text) returns text[]
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select d.prefijos
    from (values
      ('Clavícula placa gancho', '{79.39,79.89,79.19}'::text[]),
      ('Clavícula 3.5', '{79.39,79.19,78.51}'::text[]),
      ('Escápula reconstrucción 3.5', '{79.39,78.51}'::text[]),
      ('Húmero proximal trébol', '{79.31,79.11,78.52}'::text[]),
      ('Húmero proximal en T 4.5', '{79.31,79.11,78.52}'::text[]),
      ('Diáfisis de húmero 4.5', '{79.31,79.11,78.52}'::text[]),
      ('Clavo de húmero', '{79.31,79.11,78.52}'::text[]),
      ('Clavo expansivo de húmero', '{79.31,79.11,78.52}'::text[]),
      ('Húmero distal 3.5', '{79.31,79.11}'::text[]),
      ('Olécranon banda de tensión', '{79.32,79.12,78.53}'::text[]),
      ('Olécranon placa 3.5', '{79.32,79.12,79.82}'::text[]),
      ('Cabeza radial placa 2.0', '{79.32,79.12}'::text[]),
      ('Diáfisis de radio', '{79.32,79.12,78.53}'::text[]),
      ('Diáfisis de cúbito', '{79.32,79.12,78.53}'::text[]),
      ('Antebrazo reconstrucción 3.5', '{79.32,79.12,78.53}'::text[]),
      ('Fijador de mano y antebrazo', '{78.13,78.14,78.19,79.02,79.03,79.04}'::text[]),
      ('Radio distal placa volar', '{79.32,79.12}'::text[]),
      ('Radio distal dorsal 2.4', '{79.32,79.12}'::text[]),
      ('Radio distal palmar 2.4', '{79.32,79.12}'::text[]),
      ('Radio distal en T 3.5', '{79.32,79.12}'::text[]),
      ('Fijador de muñeca', '{78.13,79.02,79.12}'::text[]),
      ('Fijador radiolúcido de muñeca', '{78.13,79.02,79.12}'::text[]),
      ('Minifragmentos 2.0', '{79.33,79.34,79.13,79.14,78.54}'::text[]),
      ('Minifragmentos 2.7', '{79.33,79.37,79.36,79.13,79.17,78.54,78.58}'::text[]),
      ('Prótesis metacarpofalángica', '{81.71}'::text[]),
      ('Pelvis y acetábulo reconstrucción', '{79.39,79.19,78.59}'::text[]),
      ('Iliosacro canulados 7.0', '{79.19,79.39,78.59,79.89}'::text[]),
      ('Fijador externo de pelvis', '{78.19,79.09}'::text[]),
      ('DHS', '{79.35,79.15,78.55}'::text[]),
      ('Clavo cefalomedular (PFN)', '{79.35,79.15,78.55}'::text[]),
      ('Clavo expansivo fémur proximal', '{79.35,79.15,78.55}'::text[]),
      ('Clavo de fémur con bloqueo cefálico', '{79.35,79.15,78.55}'::text[]),
      ('Clavo largo de fémur cefálico', '{79.35,79.15,78.55}'::text[]),
      ('PCCP fémur proximal', '{79.35,79.15,78.55}'::text[]),
      ('Cuello femoral canulados 7.0', '{79.35,79.15,78.55}'::text[]),
      ('Placa angulada infantil', '{77.25,77.35,78.55}'::text[]),
      ('Clavo de fémur anterógrado', '{79.35,79.15,78.55}'::text[]),
      ('Clavo expansivo de fémur', '{79.35,79.15,78.55}'::text[]),
      ('Diáfisis de fémur placa 4.5', '{79.35,78.55}'::text[]),
      ('Periprotésica de fémur', '{79.35,78.55,00.71,81.53}'::text[]),
      ('Fémur distal bloqueada', '{79.35,79.15,78.55}'::text[]),
      ('Placa condílea de sostén', '{79.35,78.55}'::text[]),
      ('DCS', '{79.35,79.15,78.55}'::text[]),
      ('Clavo retrógrado de fémur', '{79.35,79.15,78.55}'::text[]),
      ('Clavo retrógrado expansivo', '{79.35,79.15,78.55}'::text[]),
      ('Rótula banda de tensión', '{79.39,78.56}'::text[]),
      ('Rótula canulados y alambre', '{79.39,78.56}'::text[]),
      ('Tibia proximal bloqueada', '{79.36,79.16,78.57}'::text[]),
      ('Platillo tibial sostén lateral', '{79.36,79.16,78.57}'::text[]),
      ('Platillo tibial en T 4.5', '{79.36,79.16,78.57}'::text[]),
      ('Platillo tibial canulados 7.0', '{79.36,79.16,78.57}'::text[]),
      ('Platillo medial en T 3.5', '{79.36,79.16,78.57}'::text[]),
      ('Clavo de tibia', '{79.36,79.16,78.57}'::text[]),
      ('Clavo de tibia no fresado', '{79.36,79.16,78.57,79.66}'::text[]),
      ('Clavo expansivo de tibia', '{79.36,79.16,78.57}'::text[]),
      ('Diáfisis de tibia 4.5', '{79.36,79.16,78.57}'::text[]),
      ('Tibia distal (pilón)', '{79.36,79.16,78.57}'::text[]),
      ('Tobillo tercio de tubo', '{79.36,79.16,78.57,81.49}'::text[]),
      ('Maléolo medial', '{79.36,79.16,78.57}'::text[]),
      ('Clavo artrodesis de tobillo', '{81.11,81.13}'::text[]),
      ('Fijador articulado de tobillo', '{78.17,79.06,79.26}'::text[]),
      ('Calcáneo placa 3.5', '{79.37,79.17,78.58}'::text[]),
      ('Calcáneo placa 2.0', '{79.37,79.17,78.58}'::text[]),
      ('Artrodesis metatarsofalángica', '{81.16,77.52}'::text[]),
      ('Osteotomía de antepié', '{77.51,77.28,77.38}'::text[]),
      ('Grapas de pie', '{77.28,77.38,81.15,81.17}'::text[]),
      ('Doble compresión 4.0 y 6.5', '{81.12,81.13,81.14,81.15,81.17}'::text[]),
      ('Pie plano endortesis', '{81.18}'::text[]),
      ('Cervical anterior placa y caja', '{81.02,80.51,84.51,81.62}'::text[]),
      ('Corpectomía cervical', '{80.99,77.89,81.02,84.51,03.53}'::text[]),
      ('Odontoides tornillo canulado', '{03.53,81.01}'::text[]),
      ('Cervical posterior tornillos', '{81.03,81.62,03.53}'::text[]),
      ('Occipitocervical', '{81.01,81.03}'::text[]),
      ('Cervical posterior ganchos', '{81.03,81.62,03.53}'::text[]),
      ('Transpedicular poliaxial', '{81.05,81.08,03.53,81.62,81.63}'::text[]),
      ('Transpedicular monoaxial', '{81.05,81.08,03.53,81.62,81.63}'::text[]),
      ('Transpedicular ángulo variable', '{81.05,81.08,03.53,81.62,81.63}'::text[]),
      ('Ganchos toracolumbares laminares', '{81.05,81.08,03.53}'::text[]),
      ('Ganchos transversos y pediculares', '{81.05,81.08,03.53}'::text[]),
      ('Escoliosis pediátrica ganchos', '{81.05,81.08,81.04,81.63,81.64}'::text[]),
      ('Conectores transversales', '{81.05,81.08}'::text[]),
      ('Barra flexible lumbar', '{84.82}'::text[]),
      ('Espaciador interespinoso', '{84.80}'::text[]),
      ('TLIF', '{81.08,84.51,80.51}'::text[]),
      ('Caja lumbar anterior', '{81.06,84.51,80.51}'::text[]),
      ('Toracolumbar anterior placa', '{81.04,81.06,03.53,80.99}'::text[]),
      ('Toracolumbar anterior barra', '{81.04,81.06,03.53}'::text[]),
      ('Hemiartroplastia Thompson', '{81.52}'::text[]),
      ('Hemiartroplastia Austin Moore', '{81.52}'::text[]),
      ('Hemiartroplastia bipolar', '{81.52}'::text[]),
      ('Cadera total cementada', '{81.51}'::text[]),
      ('Cadera cementada vástago con collar', '{81.51,81.52}'::text[]),
      ('Cadera displásica (cabeza 22)', '{81.51}'::text[]),
      ('Cadera total no cementada', '{81.51}'::text[]),
      ('Cadera no cementada cónica', '{81.51}'::text[]),
      ('Cadera cerámica-cerámica', '{81.51,00.76}'::text[]),
      ('Cadera no cementada otras copas', '{81.51}'::text[]),
      ('Cadera total híbrida', '{81.51}'::text[]),
      ('Revisión de cadera vástago largo', '{81.53,00.70,00.71,00.72,00.73}'::text[]),
      ('Revisión de cadera modular', '{81.53,00.70,00.71,00.72,00.73}'::text[]),
      ('Revisión acetabular con anillo', '{81.53,00.70,00.71,81.51}'::text[]),
      ('Espaciador de cadera', '{84.56,80.05}'::text[]),
      ('Cementación al vacío', '{81.51,81.52,81.53,00.70,00.73}'::text[]),
      ('Rodilla total con estabilizador', '{81.54}'::text[]),
      ('Rodilla total sin estabilizador', '{81.54}'::text[]),
      ('Rodilla total universal', '{81.54}'::text[]),
      ('Rodilla bisagra rotatoria', '{81.54,81.55,00.80}'::text[]),
      ('Revisión de rodilla', '{81.55,00.80,00.81,00.82,00.83,00.84}'::text[]),
      ('Revisión de rodilla modular', '{81.55,00.80,00.81,00.82,00.83,00.84}'::text[]),
      ('Unicompartimental de rodilla', '{81.54}'::text[]),
      ('Patelofemoral', '{81.54}'::text[]),
      ('Clavo artrodesis de rodilla', '{81.22,80.06}'::text[]),
      ('Hemiartroplastia de hombro', '{81.81}'::text[]),
      ('Hombro total anatómico', '{81.80}'::text[]),
      ('Hombro reverso', '{81.88}'::text[]),
      ('Codo total', '{81.84}'::text[]),
      ('Prótesis de cabeza radial', '{81.84,81.85}'::text[]),
      ('Tumoral de fémur proximal', '{77.85,77.95,81.51,81.52}'::text[]),
      ('Tumoral de rodilla', '{77.85,77.87,77.95,77.97,81.54}'::text[]),
      ('LCA semitendinoso', '{81.45,80.26}'::text[]),
      ('LCA hueso-tendón-hueso', '{81.45,80.26}'::text[]),
      ('Manguito rotador anclas', '{83.63,80.21}'::text[]),
      ('Inestabilidad de hombro', '{81.82,80.21}'::text[]),
      ('Sutura de menisco', '{81.47,80.26}'::text[]),
      ('Reinserción ligamentaria 6.5', '{81.45,81.46,81.47,83.88}'::text[]),
      ('Clavillos', '{79.1,79.3,78.5}'::text[]),
      ('Cerclaje con alambre', '{79.3,78.5}'::text[]),
      ('Cerclaje con cable', '{79.3,78.5}'::text[]),
      ('Clavos flexibles (Ender)', '{79.1,79.3,78.5}'::text[]),
      ('Cemento óseo', '{81.5,81.8,84.56,77.6}'::text[]),
      ('Fijador externo tubular', '{78.1,79.0,79.2}'::text[]),
      ('Fijador híbrido', '{78.17,79.06,79.26}'::text[]),
      ('Transporte con barra roscada', '{78.1,78.3}'::text[]),
      ('Fijador axial dinámico', '{78.1,79.0,79.2,81.1,81.2}'::text[]),
      ('Alargamiento óseo', '{78.3,78.1,77.3}'::text[]),
      ('Transporte óseo segmentario', '{78.3,78.1,78.4}'::text[]),
      ('Fijador axial pequeño', '{78.3,78.1}'::text[]),
      ('Sustituto óseo en gránulos', '{78.0,77.6}'::text[]),
      ('Sustituto óseo en bloques', '{78.0,77.2,77.3}'::text[]),
      ('Matriz ósea desmineralizada', '{78.0,78.4}'::text[]),
      ('Cerclaje obenque', '{79.32,79.39,78.56}'::text[])
    ) d (sistema, prefijos)
   where d.sistema = p_sistema
$$;
revoke all on function app.cie9_de_fabrica(text) from public, anon, authenticated, service_role;

create or replace function app.sembrar_cie9_material(p_servicio uuid) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_unidad uuid;
  v_puestos integer;
begin
  select s.unidad_id into v_unidad from public.servicios s where s.id = p_servicio;
  if v_unidad is null then
    raise exception 'Servicio desconocido' using errcode = '22023';
  end if;
  update public.sistemas_material s
     set cie9_prefijos = app.cie9_de_fabrica(s.de_fabrica)
   where s.servicio_id = p_servicio and s.unidad_id = v_unidad
     and s.origen = 'sugerido' and app.cie9_de_fabrica(s.de_fabrica) is not null
     and cardinality(s.cie9_prefijos) = 0;
  get diagnostics v_puestos = row_count;
  return v_puestos;
end $$;
revoke all on function app.sembrar_cie9_material(uuid) from public, anon, authenticated, service_role;

-- Los servicios que ya existen, uno por uno.
do $$
declare
  s uuid;
begin
  for s in select id from public.servicios order by creado_en, id loop
    perform app.sembrar_cie9_material(s);
  end loop;
end $$;

-- Servicio nuevo: cada sistema sugerido nace con sus prefijos.
create or replace function app.cie9_de_sistema_sugerido() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.origen = 'sugerido' and cardinality(new.cie9_prefijos) = 0 then
    new.cie9_prefijos := coalesce(app.cie9_de_fabrica(new.de_fabrica), '{}');
  end if;
  return new;
end $$;
revoke all on function app.cie9_de_sistema_sugerido() from public, anon, authenticated, service_role;
create trigger cie9_de_fabrica
  before insert on public.sistemas_material
  for each row execute function app.cie9_de_sistema_sugerido();
