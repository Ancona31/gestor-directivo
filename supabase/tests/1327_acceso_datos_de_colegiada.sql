-- 1327 · «Cambiar datos» de la colegiada con la regla común: apagada, queda lo último; encendida, cada dato se compara
-- aparte y choca con quién y cuándo, aunque quien guarda o quien cambió sea moderador sin jefatura. La llamada de siempre,
-- sin lo visto (la de Quirófano), sigue igual. La vecina no ve ni toca.
begin;
\ir lib/acceso_dos_hospitales.sql
\ir lib/acceso_colegiada_y_proveedores.sql
create function pg_temp.datos(p text, nombre text, grupo text, origen text, visto jsonb default null, clave uuid default null)
returns void language sql as $$ select app.fn_cambiar_datos_colegiada(pg_temp.k(p), nombre, grupo, origen, visto, clave) $$;
create function pg_temp.esta(p text) returns text language sql as $$
  select concat_ws('|', pg_temp.fila('public.personal', format('x.id = %L', pg_temp.k(p))) #>> '{0,nombre_completo}',
                   pg_temp.fila('public.personal', format('x.id = %L', pg_temp.k(p))) #>> '{0,tipo}',
                   coalesce(pg_temp.fila('public.colegiada_miembros', format('x.personal_id = %L', pg_temp.k(p)))
                              #>> '{0,servicio_origen_nombre}', '-')) $$;
create function pg_temp.eventos(p text) returns integer language sql as $$
  select jsonb_array_length(pg_temp.fila('public.eventos_acceso',
    format('x.personal_id = %L and x.tipo = ''colegiada_cambio''', pg_temp.k(p)))) $$;
grant execute on all functions in schema pg_temp to public;
set local role authenticated;

do $$
declare f jsonb; n integer; c constant uuid := gen_random_uuid(); olga text := pg_temp.esta('olga');
begin
  -- Apagada: queda lo último, con o sin lo visto. Lo que viene nulo no cambia y '' quita el servicio de origen.
  perform pg_temp.soy('mara');
  perform pg_temp.datos('eva', 'Eva  Pérez', null, null);
  assert pg_temp.esta('eva') = 'Eva Pérez|colegiada_medico|Urología', pg_temp.esta('eva');
  perform pg_temp.soy('ana');
  perform pg_temp.datos('eva', 'Eva Paz', null, null, '{"nombre": "Eva Peres"}');
  assert pg_temp.esta('eva') = 'Eva Paz|colegiada_medico|Urología', 'apagada: queda lo último';
  perform pg_temp.datos('eva', null, null, '', '{"servicio_origen": "Otro"}');
  assert pg_temp.esta('eva') = 'Eva Paz|colegiada_medico|-';
  assert pg_temp.falla($q$select pg_temp.datos('eva', 'Eva Pérez', null, null, '{"grupo": "colegiada_medico"}')$q$)
         ->> 'pista' = 'falta_visto', 'también apagada';
  -- La moderadora sin jefatura, como la manda la app: con lo visto y su clave. Repetir choca si ya no está lo suyo (1385).
  perform pg_temp.soy('mara');
  perform pg_temp.datos('eva', 'Eva Mora', null, 'Urología', '{"nombre": "Eva Peres", "servicio_origen": "Otro"}', md5('apagada')::uuid);
  assert pg_temp.esta('eva') = 'Eva Mora|colegiada_medico|Urología', 'moderadora, apagada';
  perform pg_temp.datos('eva', 'Eva Paz', null, '');
  f := pg_temp.falla($q$select pg_temp.datos('eva', 'Eva Mora', null, 'Urología', '{"nombre": "Eva Peres", "servicio_origen": "Otro"}',
    md5('apagada')::uuid)$q$);
  assert jsonb_path_query_array(f, '$.detalle.datos[*].dato') = '["nombre", "servicio_origen"]', f::text;
  assert pg_temp.esta('eva') = 'Eva Paz|colegiada_medico|-', 'moderadora, apagada y repetida';

  perform pg_temp.proteger(true);
  -- Datos distintos no chocan: la moderadora corrige el nombre y Ana, que no lo vio, cambia lo demás.
  perform pg_temp.soy('mara');
  perform pg_temp.datos('eva', 'Eva Pérez', null, null, '{"nombre": "Eva Paz", "grupo": "colegiada_medico", "servicio_origen": null}');
  perform pg_temp.soy('ana');
  perform pg_temp.datos('eva', null, 'colegiada_asistente', 'Anestesiología',
    '{"nombre": "Eva Paz", "grupo": "colegiada_medico", "servicio_origen": null}');
  assert pg_temp.esta('eva') = 'Eva Pérez|colegiada_asistente|Anestesiología', pg_temp.esta('eva');
  -- El mismo dato: choca, dice qué hay, quién (la moderadora, sin jefatura) y cuándo, y no guarda nada de lo suyo.
  f := pg_temp.falla($q$select pg_temp.datos('eva', 'Eva Paz', null, 'Cirugía', '{"nombre": "Eva Paz Díaz", "servicio_origen": "Anestesiología"}')$q$);
  assert f ->> 'codigo' = 'PT409' and f ->> 'pista' = 'dato_cambio' and jsonb_array_length(f #> '{detalle,datos}') = 1, f::text;
  assert f #>> '{detalle,datos,0,dato}' = 'nombre' and f #>> '{detalle,datos,0,ahora}' = 'Eva Pérez'
     and f #>> '{detalle,datos,0,por,nombre}' = 'Mara Ficticia' and f #> '{detalle,datos,0,por,tu}' = 'false'
     and f #>> '{detalle,datos,0,en}' is not null, f::text;
  assert pg_temp.esta('eva') = 'Eva Pérez|colegiada_asistente|Anestesiología', 'nada a medias';
  -- Y al revés: a la moderadora se le dice que fue Ana, los dos datos en el mismo aviso.
  perform pg_temp.soy('mara');
  f := pg_temp.falla($q$select pg_temp.datos('eva', null, 'colegiada_medico', 'Cirugía', '{"grupo": "colegiada_otro", "servicio_origen": null}')$q$);
  assert jsonb_path_query_array(f, '$.detalle.datos[*].dato') = '["grupo", "servicio_origen"]'
     and jsonb_path_query_array(f, '$.detalle.datos[*].por.nombre') = '["Ana Ficticia", "Ana Ficticia"]', f::text;
  -- Lo mismo que ya está: ni escribe ni anota otro cambio.
  n := pg_temp.eventos('eva');
  perform pg_temp.datos('eva', 'Eva Pérez', null, null, '{"nombre": "Eva Paz"}');
  assert pg_temp.eventos('eva') = n;
  -- «Poner lo mío»: lo visto es lo que se acaba de enseñar.
  perform pg_temp.datos('eva', null, null, 'Cirugía', '{"servicio_origen": "Anestesiología"}');
  assert pg_temp.esta('eva') = 'Eva Pérez|colegiada_asistente|Cirugía' and pg_temp.eventos('eva') = n + 1;
  -- Sin lo visto (así la llama Quirófano), como siempre.
  perform app.fn_cambiar_datos_colegiada(pg_temp.k('eva'), null, 'colegiada_medico', 'Urología');
  assert pg_temp.esta('eva') = 'Eva Pérez|colegiada_medico|Urología';

  -- La clave: repetir no guarda otra vez, también para la moderadora; con otros datos o de otra persona no sirve.
  perform pg_temp.datos('raul', 'Raúl Uno', null, null, '{"nombre": "Raúl Ficticio"}', c);
  perform pg_temp.datos('raul', 'Raúl Uno', null, null, '{"nombre": "Raúl Ficticio"}', c);
  perform pg_temp.datos('raul', 'Raúl Dos', null, null, '{"nombre": "Raúl Uno"}');
  assert pg_temp.falla(format('select pg_temp.datos(%L, %L, null, null, %L, %L)', 'raul', 'Raúl Uno', '{"nombre": "Raúl Ficticio"}', c))
         ->> 'pista' = 'dato_cambio';
  assert pg_temp.esta('raul') like 'Raúl Dos|%', 'sin guardar otra vez';
  assert pg_temp.falla(format('select pg_temp.datos(%L, %L, null, null, null, %L)', 'raul', 'Raúl Tres', c)) ->> 'pista' = 'clave_usada';
  perform pg_temp.soy('ana');
  assert pg_temp.falla(format('select pg_temp.datos(%L, %L, null, null, %L, %L)', 'raul', 'Raúl Uno', '{"nombre": "Raúl Ficticio"}', c))
         ->> 'pista' = 'clave_usada';

  -- Quién puede, como hoy. La vecina no toca ni se entera.
  foreach f in array array['"beto"', '"caro"', '"mirna"', '"vera"', '""']::jsonb[] loop
    if f = '""' then perform set_config('request.jwt.claim.sub', '', true); else perform pg_temp.soy(f #>> '{}'); end if;
    assert pg_temp.falla($q$select pg_temp.datos('raul', 'Otro Nombre', null, null, '{"nombre": "Raúl Ficticio"}')$q$)
           @> '{"codigo": "42501", "detalle": null}', f::text;
  end loop;
  assert pg_temp.esta('raul') like 'Raúl Dos|%' and pg_temp.esta('olga') = olga;
  perform pg_temp.soy('mara');
  assert pg_temp.falla($q$select pg_temp.datos('olga', 'Otro Nombre', null, null)$q$) ->> 'codigo' = '42501';
  assert pg_temp.falla($q$select pg_temp.datos('raul', 'X', null, null)$q$) ->> 'codigo' = '22023';
end $$;
reset role;

-- El interruptor es el del servicio de quien guarda: apagado en B, allá queda lo último.
select app.proteger_guardados(pg_temp.k('sb'), 'acceso', false);
set local role authenticated;
do $$
begin
  perform pg_temp.soy('mirna');
  perform pg_temp.datos('olga', 'Olga Uno', null, null, '{"nombre": "Olga Vecina"}');
  perform pg_temp.datos('olga', 'Olga Dos', null, null, '{"nombre": "Olga Vecina"}');
  assert pg_temp.esta('olga') like 'Olga Dos|%';
end $$;
reset role;
-- La cuenta es la de otro hospital: no se da el nombre.
do $$
begin
  assert app.autor_quien((select p from public.personal p where id = pg_temp.k('mara')), pg_temp.k('vera')) is null;
end $$;
rollback;
