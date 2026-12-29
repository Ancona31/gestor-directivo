-- Pruebas de 1479 (Material: claves propias del servicio). Cuatro servicios de dos hospitales (lib/dos_hospitales.sql): «a» es quien
-- agrega; «e» es otro servicio de su hospital; «b» y «f», del otro. Los cuatro traen sembrada su propia ORT-001.
begin;
\ir lib/dos_hospitales.sql

create function pg_temp.error_de(consulta text) returns text language plpgsql as $$
declare
  h text;
begin
  begin
    execute consulta;
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    return sqlstate || ':' || coalesce(h, '') || ': ' || sqlerrm;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create function pg_temp.agregar_clave(c text, d text, vistas text[] default '{}', g uuid default null) returns text
language sql as $$ select app.fn_agregar_clave_propia(c, d, vistas, g) ->> 'clave' $$;
create function pg_temp.motivos(c text, d text) returns text language sql as $$
  select coalesce(string_agg(clave || ' ' || motivo, ', '), '') from app.claves_parecidas_material(c, d) $$;
grant execute on all functions in schema pg_temp to authenticated;

-- ── 1. Quién ─────────────────────────────────────────────────────────────────────────────────────
do $$
begin
  assert not has_table_privilege('authenticated', 'public.claves_material_propias', 'INSERT, UPDATE, DELETE, TRUNCATE');
  assert not has_table_privilege('anon', 'public.claves_material_propias', 'SELECT');
  -- El servicio sale de la sesión: ninguna de las que llama la app lo recibe.
  assert not exists (select from pg_proc p, unnest(p.proargnames) n
                      where p.proname in ('claves_parecidas_material', 'fn_agregar_clave_propia', 'fn_deshacer_clave_propia', 'clave_propia_material')
                        and n in ('p_servicio', 'p_unidad'));
end $$;
set local role authenticated;
do $$
declare
  q text;
  x text;
begin
  foreach q in array array['residente', 'medico_base', 'colegiada', 'proveedor', 'computadora', 'moderador'] loop
    perform pg_temp.entrar('a', q);
    foreach x in array array['select app.fn_agregar_clave_propia(''XX-1'', ''Pieza de prueba nueva'')', 'select app.fn_deshacer_clave_propia(''ORT-001'')',
                             'select * from app.claves_parecidas_material(''XX-1'', ''Pieza'')', 'select * from app.clave_propia_material(''ORT-001'')'] loop
      assert pg_temp.error_de(x) like '42501%', q || ': ' || x;
    end loop;
  end loop;
end $$;

-- ── 2. Agregar, y lo que no deja ─────────────────────────────────────────────────────────────────
do $$
declare
  g uuid := gen_random_uuid();
begin
  perform pg_temp.entrar('a', 'jefe');
  assert pg_temp.agregar_clave(' ort-  900 ', '  Botón   especial de prueba 60 mm ', '{}', g) = 'ORT- 900';
  -- El mismo envío otra vez contesta lo mismo y no agrega otra.
  assert pg_temp.agregar_clave(' ort-  900 ', '  Botón   especial de prueba 60 mm ', '{}', g) = 'ORT- 900';
  assert (select count(*) from public.claves_material_propias where comparable = 'ORT900') = 1;
  assert (select descripcion from public.claves_material_propias where comparable = 'ORT900') = 'Botón especial de prueba 60 mm';
  -- La suplente también.
  perform pg_temp.entrar('a', 'suplente');
  assert pg_temp.agregar_clave('SUP-1', 'Grapa rara para prueba') = 'SUP-1';

  perform pg_temp.entrar('a', 'jefe');
  -- La misma clave, escrita de otra forma: propia o nacional.
  assert pg_temp.error_de($q$select app.fn_agregar_clave_propia('ort900', 'Otra cosa distinta')$q$) like '22023:parecidas: Esa clave ya existe%';
  assert pg_temp.error_de($q$select app.fn_agregar_clave_propia('0607220597', 'Otra cosa distinta')$q$) like '22023:parecidas: Esa clave ya existe%';
  -- La misma pieza: sin acentos, en plural o en otro orden. Decir que se vio no la deja pasar.
  assert pg_temp.error_de($q$select app.fn_agregar_clave_propia('XX-2', 'PLACA VOLAR, radio distal', '{060.722.0597}')$q$)
         like '22023:parecidas: Esa pieza ya tiene clave: 060.722.0597%';
  assert pg_temp.error_de($q$select app.fn_agregar_clave_propia('XX-2', 'Botones especiales de prueba 60mm')$q$) like '22023:parecidas: Esa pieza ya tiene clave: ORT- 900%';
  -- Parecida: primero hay que verla.
  assert pg_temp.motivos('XX-3', 'Placa volar radio distal izquierda') like '%060.722.0597 parecida%';
  assert pg_temp.error_de($q$select app.fn_agregar_clave_propia('XX-3', 'Placa volar radio distal izquierda')$q$) like '22023:parecidas: Se parece a%';
  assert pg_temp.agregar_clave('XX-3', 'Placa volar radio distal izquierda',
           array(select clave from app.claves_parecidas_material('XX-3', 'Placa volar radio distal izquierda'))) = 'XX-3';
  -- Su clave cambia en un dígito de una del catálogo.
  assert pg_temp.motivos('060.722.0596', 'Algo sin relación') like '%060.722.0597 parecida%';
  -- Diez dígitos que no están en el catálogo sí se pueden agregar, con la forma de siempre.
  assert pg_temp.agregar_clave('9990000001', 'Pieza fuera del catálogo nacional') = '999.000.0001';
  -- Lo escrito mal.
  assert pg_temp.error_de($q$select app.fn_agregar_clave_propia('', 'Pieza de prueba nueva')$q$) like '22023:clave%';
  assert pg_temp.error_de($q$select app.fn_agregar_clave_propia('A', 'Pieza de prueba nueva')$q$) like '22023:clave%';
  assert pg_temp.error_de($q$select app.fn_agregar_clave_propia('A|B', 'Pieza de prueba nueva')$q$) like '22023:clave%';
  assert pg_temp.error_de($q$select app.fn_agregar_clave_propia(repeat('A', 21), 'Pieza de prueba nueva')$q$) like '22023:clave%';
  assert pg_temp.error_de($q$select app.fn_agregar_clave_propia('XX-4', 'abc')$q$) like '22023:descripcion%';
  assert pg_temp.error_de($q$select app.fn_agregar_clave_propia('XX-4', repeat('a', 201))$q$) like '22023:descripcion%';
end $$;

-- ── 3. Quien pide la encuentra; los vecinos, no ──────────────────────────────────────────────────
do $$
declare
  h text;
begin
  perform pg_temp.entrar('a', 'residente');
  assert (select array_agg(categoria || '|' || nombre_corto) from app.buscar_claves_material('boton especial') where clave = 'ORT- 900')
         = array['Propias del servicio|Botón especial de prueba 60 mm'];
  -- Por su clave, con guion o sin él.
  assert exists (select from app.buscar_claves_material('ort900') where clave = 'ORT- 900');
  assert exists (select from app.buscar_claves_material('sup-1') where clave = 'SUP-1');
  assert (select claves from app.categorias_claves_material() where categoria = 'Propias del servicio') = 5;
  assert (select count(*) from app.buscar_claves_material('', 'Propias del servicio')) = 5;
  -- Las otras tres: ni otro servicio del mismo hospital, ni el otro hospital.
  foreach h in array array['e', 'b', 'f'] loop
    perform pg_temp.entrar(h, 'residente');
    assert not exists (select from app.buscar_claves_material('boton especial') where clave = 'ORT- 900'), h;
    assert not exists (select from app.clave_material('ORT- 900')), h;
    assert not exists (select from public.claves_material_propias where comparable = 'ORT900'), h;
    assert (select claves from app.categorias_claves_material() where categoria = 'Propias del servicio') = 1, h;
    perform pg_temp.entrar(h, 'jefe');
    assert not exists (select from app.clave_propia_material('ORT- 900')), h;
    assert pg_temp.motivos('ORT-900', 'Botón especial de prueba 60 mm') not like '%ORT%', h;
    assert pg_temp.error_de($q$select app.fn_deshacer_clave_propia('ORT- 900')$q$) like '22023%', h;
    assert pg_temp.error_de($q$select app.fn_editar_clave_material('ORT- 900', null, null, true, 0)$q$) like '22023%', h;
    assert pg_temp.error_de($q$select app.fn_guardar_sistema_material(null, 'Sistema con clave ajena', 'mano', null, '[{"tipo":"pieza","clave":"ORT- 900"}]', '{}', null)$q$)
           like '22023%Esa clave no está en el catálogo%', h;
  end loop;
  -- La vecina puede tener la misma clave para otra pieza.
  perform pg_temp.entrar('b', 'jefe');
  assert pg_temp.agregar_clave('ORT- 900', 'Tapón distinto del otro hospital') = 'ORT- 900';
  assert (select nombre_corto from app.clave_material('ORT- 900')) = 'Tapón distinto del otro hospital';
  perform pg_temp.entrar('a', 'jefe');
  assert (select nombre_corto from app.clave_material('ort- 900')) = 'Botón especial de prueba 60 mm';
  assert (select agregada_por is not null and agregada_en is not null from app.clave_propia_material('ORT- 900'));
  assert not exists (select from app.clave_propia_material('060.722.0597'));
end $$;
reset role;

-- ── 4. Pedirla ───────────────────────────────────────────────────────────────────────────────────
do $$
declare
  o jsonb := '[{"renglones":[{"tipo":"pieza","clave":"ort- 900","cantidad":2},{"tipo":"pieza","clave":"060.722.0597"}]}]';
  v jsonb;
  h text;
begin
  v := app.material_opciones_validas(pg_temp.id_de('a'), pg_temp.id_de('a'), o);
  assert v #>> '{0,renglones,0,clave}' = 'ORT- 900' and v #>> '{0,renglones,0,nombre}' = 'Botón especial de prueba 60 mm', v::text;
  foreach h in array array['e', 'f'] loop
    assert pg_temp.error_de(format('select app.material_opciones_validas(%L, %L, %L)', pg_temp.id_de(h), pg_temp.id_de(pg_temp.hospital_de(h)), o))
           like '22023:material: Esa clave no está en el catálogo%', h;
  end loop;
  assert app.material_nombre_de(pg_temp.id_de('b'), 'ORT- 900') = 'Tapón distinto del otro hospital';
  assert app.material_nombre_de(pg_temp.id_de('e'), 'ORT- 900') is null;
end $$;

-- Aunque alguien se salte las funciones, la tabla no recibe una clave que no es de su servicio.
do $$
declare
  t text;
begin
  assert pg_temp.error_de(format($q$insert into public.claves_material (unidad_id, servicio_id, clave, creado_por, actualizado_por)
    values (%L, %L, 'ORT- 900', %L, %L)$q$, pg_temp.id_de('a'), pg_temp.id_de('e'), pg_temp.id_de('e'), pg_temp.id_de('e'))) like '23503:material%';
  foreach t in array array['claves_material', 'juego_claves', 'sistema_renglones', 'solicitud_material_renglones', 'solicitud_material_claves',
                           'material_usado_renglones'] loop
    assert exists (select from pg_trigger g where g.tgrelid = ('public.' || t)::regclass and g.tgname = 'clave_en_catalogo' and g.tgenabled <> 'D'), t;
  end loop;
end $$;

-- ── 5. En un sistema y en un juego ───────────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  s uuid;
  j uuid;
begin
  perform pg_temp.entrar('a', 'jefe');
  j := app.fn_guardar_juego_material(null, 'Juego con clave propia', array['SUP-1', '060.722.0597'], null);
  s := app.fn_guardar_sistema_material(null, 'Sistema con clave propia', 'mano', null, jsonb_build_array(
         jsonb_build_object('tipo', 'pieza', 'clave', 'ORT- 900'), jsonb_build_object('tipo', 'pieza', 'clave', '999.000.0001'),
         jsonb_build_object('tipo', 'juego', 'juego_id', j)), '{}', null);
  perform pg_temp.entrar('a', 'residente');
  assert (select jsonb_path_query_array(renglones, '$[*].nombre_corto') from app.sistema_material(s))
         = '["Botón especial de prueba 60 mm", "Pieza fuera del catálogo nacional"]';
  assert (select jsonb_path_query_array(renglones, '$[*].claves[*].nombre_corto') @> '["Grapa rara para prueba"]' from app.sistema_material(s));
  assert exists (select from app.sistemas_material('boton especial') x where x.id = s);
end $$;

-- ── 6. «Ya no ofrecerla» y «Deshacer» ────────────────────────────────────────────────────────────
do $$
begin
  perform pg_temp.entrar('a', 'jefe');
  perform app.fn_editar_clave_material('SUP-1', null, null, true, 0);
  assert (select oculta from app.clave_material('SUP-1'));
  -- Oculta sigue contando: no se agrega otra vez la misma pieza.
  assert pg_temp.motivos('XX-9', 'Grapa rara para prueba') = 'SUP-1 misma';
  perform pg_temp.entrar('a', 'residente');
  assert not exists (select from app.buscar_claves_material('grapa rara') where clave = 'SUP-1');
  assert not exists (select from app.clave_material('SUP-1'));
  perform pg_temp.entrar('a', 'jefe');
  perform app.fn_editar_clave_material('SUP-1', null, null, false, (select version from app.clave_material('SUP-1')));
  perform pg_temp.entrar('a', 'residente');
  assert exists (select from app.buscar_claves_material('grapa rara') where clave = 'SUP-1');

  perform pg_temp.entrar('a', 'jefe');
  -- Usada en un sistema: se queda.
  assert pg_temp.error_de($q$select app.fn_deshacer_clave_propia('ORT- 900')$q$) like '22023%Ya se usó%';
  -- Sin usar: se va, repetirlo no estorba, y la clave se puede volver a agregar.
  perform app.fn_deshacer_clave_propia('XX-3');
  perform app.fn_deshacer_clave_propia('XX-3');
  assert not exists (select from app.clave_material('XX-3'));
  assert pg_temp.agregar_clave('XX-3', 'Pieza totalmente nueva') = 'XX-3';
end $$;
reset role;

do $$
begin
  -- Dos propias en el mismo sistema no se confunden al mezclar lo de dos personas.
  assert (select jsonb_array_length(m.final) from app.mezclar_renglones_material(
            '[{"clave":"ORT- 900"},{"clave":"SUP-1"}]', '[{"clave":"ORT- 900"},{"clave":"SUP-1"}]', '[{"clave":"ORT- 900"},{"clave":"SUP-1"},{"clave":"XX-3"}]') m) = 3;
end $$;

-- ── 7. Si el nacional llega a traerla, cuenta la nacional ────────────────────────────────────────
insert into public.claves_material_nacional (clave, seccion, categoria, descripcion, descripcion_completa, pagina, nombre_corto, edicion)
values ('999.000.0001', 'Placas', 'Placas', 'Ya en el nacional', 'Ya en el nacional', 1, 'Ya en el nacional', current_date);
do $$
begin
  assert (select array_agg(nombre_corto) from app.catalogo_material(pg_temp.id_de('a')) where clave = '999.000.0001') = array['Ya en el nacional'];
end $$;
rollback;
