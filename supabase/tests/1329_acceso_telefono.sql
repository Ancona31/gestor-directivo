-- 1329 · El teléfono con la regla común: apagada, queda lo último; encendida, choca con quién y cuándo, también si lo
-- quitaron o si lo cambió la moderadora. El aviso y los registros lo llevan tapado. La vecina no ve ni toca.
begin;
\ir lib/acceso_dos_hospitales.sql
\ir lib/acceso_colegiada_y_proveedores.sql
create function pg_temp.tel(p text, tel text, visto text default 'sin', clave uuid default null) returns text language sql as $$
  select app.fn_poner_telefono(pg_temp.k(p), tel,
    case when visto <> 'sin' then jsonb_build_object('telefono', nullif(visto, '')) end, clave) $$;
create function pg_temp.esta(p text) returns text language sql as $$
  select coalesce(pg_temp.fila('privado.telefonos_personal', format('x.personal_id = %L', pg_temp.k(p))) #>> '{0,telefono}', '-') $$;
create function pg_temp.eventos(p text) returns jsonb language sql as $$
  select pg_temp.fila('public.eventos_acceso', format('x.personal_id = %L', pg_temp.k(p))) $$;
grant execute on all functions in schema pg_temp to public;
set local role authenticated;

do $$
declare f jsonb; n integer; q text; c constant uuid := gen_random_uuid();
begin
  -- Apagada: queda lo último, con o sin lo visto.
  perform pg_temp.soy('ana');
  assert pg_temp.tel('res-a1', '999 555 0101') = '···· 0101';
  perform pg_temp.soy('beto');
  assert pg_temp.tel('res-a1', '9995550102', '') = '···· 0102' and pg_temp.esta('res-a1') = '9995550102';
  assert pg_temp.falla(format('select app.fn_poner_telefono(%L, %L, %L)', pg_temp.k('res-a1'), '9995550101', '{"otro": 1}'))
         ->> 'pista' = 'falta_visto', 'también apagada';
  -- La moderadora sin jefatura, con su gente: pone, corrige y quita, sin lo visto y como la manda la app.
  perform pg_temp.soy('mara');
  assert pg_temp.tel('eva', '9995550190') = '···· 0190' and pg_temp.esta('eva') = '9995550190';
  assert pg_temp.tel('eva', '9995550191', '9995550100', md5('apagada')::uuid) = '···· 0191' and pg_temp.esta('eva') = '9995550191';
  assert pg_temp.tel('eva', '', '9995550191', gen_random_uuid()) is null and pg_temp.esta('eva') = '-';
  f := pg_temp.falla($q$select pg_temp.tel('eva', '9995550191', '9995550100', md5('apagada')::uuid)$q$);
  assert f ->> 'pista' = 'dato_cambio' and f #> '{detalle,datos,0,ahora}' = 'null' and pg_temp.esta('eva') = '-', f::text;

  perform pg_temp.proteger(true);
  perform pg_temp.soy('ana');
  perform pg_temp.tel('res-a1', '9995550103', '999 555 0102');
  assert pg_temp.esta('res-a1') = '9995550103', 'lo visto se compara sin importar los espacios';
  -- Otra persona, con el de antes: choca, dice quién y cuándo, y el número va tapado.
  perform pg_temp.soy('beto');
  f := pg_temp.falla($q$select pg_temp.tel('res-a1', '9995550104', '9995550102')$q$);
  assert f ->> 'codigo' = 'PT409' and f ->> 'pista' = 'dato_cambio' and f #>> '{detalle,datos,0,ahora}' = '···· 0103'
     and f #>> '{detalle,datos,0,por,nombre}' = 'Ana Ficticia' and f #>> '{detalle,datos,0,en}' is not null, f::text;
  assert f::text !~ '9995550' and pg_temp.eventos('res-a1')::text !~ '9995550', 'nunca completo';
  assert pg_temp.esta('res-a1') = '9995550103';
  -- El completo, con el permiso de siempre; con él se pone lo propio.
  perform pg_temp.tel('res-a1', '9995550104', app.telefono_de(pg_temp.k('res-a1')));
  assert pg_temp.esta('res-a1') = '9995550104';
  -- El mismo que ya está: contesta bien, sin anotar ni cambiar de quién es.
  n := jsonb_array_length(pg_temp.eventos('res-a1'));
  perform pg_temp.soy('ana');
  assert pg_temp.tel('res-a1', '9995550104', '9995550103') = '···· 0104';
  assert jsonb_array_length(pg_temp.eventos('res-a1')) = n
     and pg_temp.fila('privado.telefonos_personal', format('x.personal_id = %L', pg_temp.k('res-a1'))) #>> '{0,actualizado_por}'
         = pg_temp.k('beto')::text;
  -- Lo quitaron: también choca, con quién y cuándo.
  assert pg_temp.tel('res-a1', '', '9995550104') is null and pg_temp.esta('res-a1') = '-';
  perform pg_temp.soy('beto');
  f := pg_temp.falla($q$select pg_temp.tel('res-a1', '9995550105', '9995550104')$q$);
  assert f #> '{detalle,datos,0,ahora}' = 'null' and f #>> '{detalle,datos,0,por,nombre}' = 'Ana Ficticia'
     and f #>> '{detalle,datos,0,en}' is not null, f::text;
  -- Se abrió sin teléfono y alguien ya lo puso.
  perform pg_temp.tel('res-a1', '9995550105', '');
  perform pg_temp.soy('ana');
  assert pg_temp.falla($q$select pg_temp.tel('res-a1', '9995550106', '')$q$) ->> 'pista' = 'dato_cambio';

  -- La moderadora sin jefatura, con su gente: la misma regla en los dos sentidos.
  perform pg_temp.soy('mara');
  perform pg_temp.tel('eva', '9995550201', '');
  perform pg_temp.soy('ana');
  f := pg_temp.falla($q$select pg_temp.tel('eva', '9995550202', '')$q$);
  assert f #>> '{detalle,datos,0,por,nombre}' = 'Mara Ficticia', f::text;
  perform pg_temp.tel('eva', null, '9995550201');
  perform pg_temp.soy('mara');
  f := pg_temp.falla($q$select pg_temp.tel('eva', '9995550202', '9995550201')$q$);
  assert f ->> 'pista' = 'dato_cambio' and f #>> '{detalle,datos,0,por,nombre}' = 'Ana Ficticia', f::text;
  -- La clave: contesta lo mismo sin guardar otra vez; si ya no está lo suyo, choca (1385).
  assert pg_temp.tel('eva', '9995550203', '', c) = '···· 0203';
  assert pg_temp.tel('eva', '9995550203', '', c) = '···· 0203', 'repetida';
  perform pg_temp.tel('eva', '9995550204', '9995550203');
  f := pg_temp.falla(format('select pg_temp.tel(%L, %L, %L, %L)', 'eva', '9995550203', '', c));
  assert f #>> '{detalle,datos,0,ahora}' = '···· 0204' and f::text !~ '9995550' and pg_temp.esta('eva') = '9995550204', f::text;
  assert pg_temp.falla(format('select pg_temp.tel(%L, %L, %L, %L)', 'eva', '9995550205', '', c)) ->> 'pista' = 'clave_usada';
  assert pg_temp.fila('privado.guardados_recibidos', format('x.clave = %L', c))::text !~ '9995550', 'la clave no guarda el número';

  -- Las reglas de siempre.
  assert pg_temp.falla($q$select pg_temp.tel('eva', '123', '9995550204')$q$) ->> 'codigo' = '22023';
  assert pg_temp.falla($q$select pg_temp.tel('raul', '9995550204', '')$q$) ->> 'codigo' = '23505';
  assert pg_temp.falla($q$select pg_temp.tel('res-a1', '9995550301', '')$q$) ->> 'codigo' = '42501', 'la moderadora, solo los suyos';
  foreach q in array array['caro', 'vera', 'mirna', ''] loop
    if q = '' then perform set_config('request.jwt.claim.sub', '', true); else perform pg_temp.soy(q); end if;
    f := pg_temp.falla($q$select pg_temp.tel('eva', '9995550301', '')$q$);
    assert f @> '{"codigo": "42501", "detalle": null}', q || f::text;
  end loop;
  assert pg_temp.esta('eva') = '9995550204' and pg_temp.esta('res-a1') = '9995550105';
end $$;
rollback;
