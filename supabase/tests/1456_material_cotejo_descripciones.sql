-- 1456 · El cotejo del Excel: acepta la misma pieza con otra redacción y marca lo dudoso. Las piezas y los textos son inventados.
-- 1. Cada caso con su tipo y su sugerencia.
-- 2. Mismos permisos y misma forma de las dos funciones.
-- 3. Lo aplicado no cambia: ni con otro cotejo ni al repetir el envío.
-- 4. La vecina no coteja ni aplica en el contrato de otra, y su catálogo no da el nombre corto que puso la otra.
begin;
\ir lib/dos_hospitales.sql

insert into public.claves_material_nacional (clave, seccion, categoria, descripcion, descripcion_completa, pagina, nombre_corto, edicion)
select '060.990.' || c, 'Prueba', 'Placas', t, t, 1, 'Pieza ' || c, date '2025-01-01'
  from (values
    ('0001', 'Placa zafirina curva de bajo contacto con orificios combinados para tornillos ambarinos de 3.5 mm, en titanio pulido'),
    ('0002', 'Placa zafirina curva de bajo contacto con orificios combinados para tornillos ambarinos de 4.5 mm, en titanio pulido'),
    ('0003', 'Placa zafirina recta de bajo contacto con orificios combinados para tornillos ambarinos de 3.5 mm, en titanio pulido'),
    ('0010', 'Barra granate de 200 mm con ángulo de 130° y corte de 1/3 para mordaza jacinto'),
    ('0020', 'Clavillo turmalina roscado con punta trocar y vaina lisa'),
    ('0021', 'Clavillo turmalina roscado con punta trocar y vaina lisa'),
    ('0030', 'Tornillo opalino canulado autorroscante rosca parcial cabeza hexagonal acero esterilizado empaque individual'),
    ('0031', 'Tornillo opalino canulado autorroscante rosca parcial cabeza hexagonal acero esterilizado empaque individual reforzado')) x(c, t);

create temp table casos on commit drop as
select row_number() over ()::int as fila, x.* from (values
  -- La misma pieza.
  ('igual', '0001', 'Placa zafirina curva de bajo contacto con orificios combinados para tornillos ambarinos de 3.5 mm, en titanio pulido', 'cuadra', null, null),
  ('otro orden, plural y coma', '0001', 'PLACAS CURVAS ZAFIRINAS, bajo contacto. Orificios combinados; tornillo ambarino 3,50 mm. Titanio pulido', 'cuadra', null, null),
  ('medida pegada a su unidad', '0001', 'Placa zafirina curva bajo contacto orificios combinados tornillos ambarinos 3.5mm titanio pulido', 'cuadra', null, null),
  ('le faltan palabras', '0001', 'Placa zafirina curva con orificios combinados para tornillos ambarinos de 3.5 mm', 'cuadra', null, null),
  ('frases de más', '0001', 'Placa zafirina curva de bajo contacto con orificios combinados para tornillos ambarinos de 3.5 mm, en titanio pulido. '
     'Empaque sellado con instructivo impreso, garantía del fabricante, entrega programada en almacén general', 'cuadra', null, null),
  -- La misma pieza con otro número, de seis formas.
  ('número: otra medida', '0001', 'Placa zafirina curva de bajo contacto con orificios combinados para tornillos ambarinos de 4.5 mm, en titanio pulido', 'otra', '0002', false),
  ('número: pegado', '0001', 'Placa zafirina curva de bajo contacto con orificios combinados para tornillos ambarinos de 4.5mm, en titanio pulido', 'otra', '0002', false),
  ('número: con coma y nadie lo trae', '0001', 'Placa zafirina curva de bajo contacto con orificios combinados para tornillos ambarinos de 2,7 mm, en titanio pulido', 'otra', null, null),
  ('número: entero', '0010', 'Barra granate de 250 mm con ángulo de 130° y corte de 1/3 para mordaza jacinto', 'otra', null, null),
  ('número: grados', '0010', 'Barra granate de 200 mm con ángulo de 95° y corte de 1/3 para mordaza jacinto', 'otra', null, null),
  ('número: fracción', '0010', 'Barra granate de 200 mm con ángulo de 130° y corte de 1/4 para mordaza jacinto', 'otra', null, null),
  ('número: uno de más', '0010', 'Barra granate de 200 mm con ángulo de 130° y corte de 1/3 para mordaza jacinto, 12 ranuras', 'otra', null, null),
  -- Otra pieza parecida, de tres formas.
  ('otra: cambia una palabra', '0003', 'Placa zafirina curva de bajo contacto con orificios combinados para tornillos ambarinos de 3.5 mm, en titanio pulido', 'otra', '0001', false),
  ('otra: la parecida con frases de más', '0003', 'Placa zafirina curva de bajo contacto con orificios combinados para tornillos ambarinos de 3.5 mm, en titanio pulido, empaque sellado', 'otra', '0001', false),
  ('otra: nada que ver', '0010', 'Tornillo opalino canulado autorroscante rosca parcial cabeza hexagonal acero esterilizado empaque individual reforzado', 'otra', '0031', false),
  -- Empate y casi empate: lo resuelve una persona.
  ('empate: el mismo texto en dos claves', '0020', 'Clavillo turmalina roscado con punta trocar y vaina lisa', 'otra', '0021', true),
  ('empate: no dice en qué se distinguen', '0001', 'Placa zafirina de bajo contacto con orificios combinados para tornillos ambarinos de 3.5 mm, en titanio pulido', 'otra', '0003', true),
  ('casi empate', '0030', 'Tornillo opalino canulado autorroscante rosca parcial cabeza hexagonal acero esterilizado empaque', 'otra', '0031', true),
  ('empate entre dos que no son la del renglón', '0010', 'Clavillo turmalina roscado con punta trocar y vaina lisa', 'otra', '0020', true),
  ('sin descripción', '0001', '', 'otra', null, null),
  -- La clave no existe: a un dígito y a dos vecinos cambiados.
  ('un dígito', '0901', 'Placa zafirina curva de bajo contacto con orificios combinados para tornillos ambarinos de 3.5 mm, en titanio pulido', 'noesta', '0001', false),
  ('dos vecinos', '0003x', 'Barra granate de 200 mm con ángulo de 130° y corte de 1/3 para mordaza jacinto', 'noesta', '0010', false)
) x(caso, clave, descripcion, tipo, sugerida, empate);
update casos set clave = '0100' where clave = '0003x';
grant select on casos to public;

create function pg_temp.renglones() returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('fila', fila, 'clave_excel', '060.990.' || clave, 'clave', '060.990.' || clave,
                                      'grupo', 'Grupo de prueba', 'descripcion', descripcion, 'precio', 10 + fila) order by fila)
    from casos $$;
create function pg_temp.error_de(consulta text) returns text language plpgsql as $$
begin
  execute consulta;
  return 'pasó';
exception when others then
  return sqlstate;
end $$;
grant execute on all functions in schema pg_temp to public;
-- Un contrato vacío de cada servicio, para aplicarle el Excel.
select pg_temp.agregar(h, 'contratos_material', jsonb_build_object('id', 2, 'anio', 2026, 'numero', 'LP-PRUEBA-2',
                         'vigente_desde', current_date - 5, 'vigente_hasta', current_date + 300))
  from unnest(array['a', 'b', 'e', 'f']) h;

-- ── 1. Cada caso ─────────────────────────────────────────────────────────────────────────────────
select pg_temp.entrar('a', 'jefe');
set local role authenticated;
do $$
declare
  mal text;
begin
  select string_agg(format('%s: %s, sugiere %s, empate %s', c.caso, e.tipo, coalesce(e.sugerencia ->> 'clave', 'nada'),
                           coalesce(e.sugerencia ->> 'empate', '-')), E'\n' order by c.fila) into mal
    from casos c
    left join app.cotejo_excel_material(pg_temp.id_de('a', 2), pg_temp.renglones(), '{}') e on e.id = 'r' || c.fila
   where e.tipo is distinct from c.tipo
      or e.sugerencia ->> 'clave' is distinct from '060.990.' || c.sugerida
      or (e.sugerencia ->> 'empate')::boolean is distinct from c.empate
      or e.pendiente is distinct from (c.tipo <> 'cuadra');
  assert mal is null, E'\n' || mal;
end $$;
reset role;

-- ── 2. Permisos y forma ──────────────────────────────────────────────────────────────────────────
do $$
declare
  f regprocedure;
  r text;
begin
  assert app.fichas_material('Tornillo de 3.5mm x40, 1/3 y 135°') = array['1/3', '135', '3.5', '40', 'grado', 'tornillo', 'x'],
         app.fichas_material('Tornillo de 3.5mm x40, 1/3 y 135°')::text;
  foreach f in array array['app.cotejar_excel_material(public.personal, public.contratos_material, jsonb, jsonb)',
                           'app.fichas_material(text)', 'app.medidas_faltantes_material(text[], text[])']::regprocedure[] loop
    foreach r in array array['anon', 'authenticated', 'service_role'] loop
      assert not has_function_privilege(r, f, 'execute'), f || ' ' || r;
    end loop;
  end loop;
  assert (select prosecdef and proconfig = array['search_path=pg_catalog, public, pg_temp'] from pg_proc
           where oid = 'app.cotejar_excel_material(public.personal, public.contratos_material, jsonb, jsonb)'::regprocedure);
end $$;

-- ── 3. Lo aplicado no cambia ─────────────────────────────────────────────────────────────────────
create function pg_temp.guardado() returns text language sql security definer set search_path = pg_catalog, public as $$
  select md5(string_agg(x, ',' order by x)) from (
    select t::text as x from public.importaciones_contrato t union all select t::text from public.importacion_renglones t
    union all select t::text from public.contrato_discrepancias t union all select t::text from public.contrato_claves t) y $$;
create function pg_temp.version_de(h text) returns int language sql security definer set search_path = pg_catalog, public as $$
  select version from public.contratos_material where id = pg_temp.id_de(h, 2) $$;
grant execute on all functions in schema pg_temp to public;
set local role authenticated;
do $$
declare
  archivo constant jsonb := '{"nombre":"prueba.xlsx","hoja":"Hoja","fila_encabezado":1,"acomodo":{"clave":"A"}}';
  -- Las que cuadran se repiten en la 0001: se queda la primera. Lo demás, fuera.
  fuera constant jsonb := (select jsonb_object_agg('r' || fila, '{"decision":"fuera"}'::jsonb) filter (where tipo <> 'cuadra')
                                  || jsonb_object_agg('d' || fila, '{"decision":"fuera"}'::jsonb) from casos);
  envio constant uuid := gen_random_uuid();
  a record;
  b record;
  antes text;
begin
  assert pg_temp.error_de(format('select * from app.fn_aplicar_excel_material(%L, %s, gen_random_uuid(), %L, %L, %L)',
           pg_temp.id_de('a', 2), pg_temp.version_de('a'), archivo, pg_temp.renglones(), '{}')) = '22023', 'nada se acepta solo';
  select * into a from app.fn_aplicar_excel_material(pg_temp.id_de('a', 2), pg_temp.version_de('a'), envio, archivo, pg_temp.renglones(), fuera);
  assert not a.repetido;
  assert (select count(*) from public.importacion_renglones where importacion_id = a.importacion_id and resultado = 'aplicada') = 1;
  antes := pg_temp.guardado();
  perform * from app.cotejo_excel_material(pg_temp.id_de('a', 2), pg_temp.renglones(), '{}');
  -- El mismo envío, aunque hoy cotejaría distinto, contesta lo guardado.
  select * into b from app.fn_aplicar_excel_material(pg_temp.id_de('a', 2), 1, envio, archivo, pg_temp.renglones(), '{}');
  assert b.repetido and b.importacion_id = a.importacion_id;
  assert pg_temp.guardado() = antes, 'cambió lo guardado';
end $$;
reset role;

-- ── 4. La vecina ─────────────────────────────────────────────────────────────────────────────────
-- «a» le puso su nombre a una pieza; «b» no lo ve en su sugerencia, y no puede cotejar en el contrato de «a».
select pg_temp.agregar('a', 'claves_material', '{"id": 77, "clave": "060.990.0002", "nombre_corto": "Nombre de la vecina"}');
create temp table foto on commit drop as select pg_temp.guardado() as antes;
grant select on foto to public;
do $$
declare
  h text;
  nombre text;
begin
  foreach h in array array['a', 'b', 'e'] loop
    perform pg_temp.entrar(h, 'jefe');
    set local role authenticated;
    select e.sugerencia ->> 'nombre_corto' into nombre
      from app.cotejo_excel_material(pg_temp.id_de(h, 2), pg_temp.renglones(), '{}') e
     where e.id = (select 'r' || fila from casos where caso = 'número: otra medida');
    assert nombre = case when h = 'a' then 'Nombre de la vecina' else 'Pieza 0002' end, h || ': ' || nombre;
    if h <> 'a' then
      assert pg_temp.error_de(format('select * from app.cotejo_excel_material(%L, %L, %L)', pg_temp.id_de('a', 2), pg_temp.renglones(), '{}')) = '42501', h;
      assert pg_temp.error_de(format('select * from app.fn_aplicar_excel_material(%L, %s, gen_random_uuid(), %L, %L, %L)', pg_temp.id_de('a', 2),
               pg_temp.version_de('a'), '{"nombre":"x","hoja":"y","fila_encabezado":1,"acomodo":{}}', pg_temp.renglones(), '{}')) = '42501', h;
    end if;
    reset role;
  end loop;
  assert pg_temp.guardado() = (select antes from foto), 'la vecina cambió algo';
end $$;
rollback;
