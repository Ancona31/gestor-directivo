-- 1328 · «Cambiar datos» de un proveedor con la regla común: apagada, queda lo último; encendida, el nombre y la empresa
-- (con su liga) se comparan aparte y chocan con quién y cuándo. La llamada de Material, sin lo visto, sigue igual. Titular y
-- suplente, sí; nadie más, y la vecina no ve ni toca.
begin;
\ir lib/acceso_dos_hospitales.sql
\ir lib/acceso_colegiada_y_proveedores.sql
create function pg_temp.datos(p text, nombre text, empresa text, ref text, visto jsonb default null, clave uuid default null)
returns void language sql as $$ select app.fn_cambiar_datos_proveedor(pg_temp.k(p), nombre, empresa, ref, visto, clave) $$;
create function pg_temp.ve(nombre text, ref text default null) returns jsonb language sql as
  $$ select jsonb_build_object('empresa', jsonb_build_object('nombre', nombre, 'referencia', ref)) $$;
create function pg_temp.esta(p text) returns text language sql as $$
  select concat_ws('|', pg_temp.fila('public.personal', format('x.id = %L', pg_temp.k(p))) #>> '{0,nombre_completo}',
                   m #>> '{0,empresa_nombre}', coalesce(m #>> '{0,referencia_externa}', '-'))
    from pg_temp.fila('public.proveedores_miembros', format('x.personal_id = %L', pg_temp.k(p))) m $$;
create function pg_temp.eventos(p text) returns integer language sql as $$
  select jsonb_array_length(pg_temp.fila('public.eventos_acceso',
    format('x.personal_id = %L and x.tipo = ''proveedor_cambio''', pg_temp.k(p)))) $$;
grant execute on all functions in schema pg_temp to public;
set local role authenticated;

do $$
declare f jsonb; n integer; q text; c constant uuid := gen_random_uuid(); r constant text := gen_random_uuid()::text; pepe text := pg_temp.esta('pepe');
begin
  -- Apagada: queda lo último, con o sin lo visto.
  perform pg_temp.soy('ana');
  perform pg_temp.datos('luis', null, 'Empresa  Uno', '');
  perform pg_temp.soy('beto');
  perform pg_temp.datos('luis', null, 'Empresa Dos', '', pg_temp.ve('Empresa Vieja'));
  assert pg_temp.esta('luis') = 'Luis Ficticio|Empresa Dos|-', pg_temp.esta('luis');
  -- El suplente, como lo manda la app: con lo visto y su clave.
  perform pg_temp.datos('luis', 'Luis Cero', 'Empresa Tres', '', pg_temp.ve('Empresa Vieja') || '{"nombre": "Otro"}', gen_random_uuid());
  assert pg_temp.esta('luis') = 'Luis Cero|Empresa Tres|-', 'suplente, apagada';
  perform pg_temp.datos('luis', 'Luis Ficticio', 'Empresa Dos', '');

  perform pg_temp.proteger(true);
  -- Datos distintos: los dos quedan.
  perform pg_temp.soy('ana');
  perform pg_temp.datos('luis', null, 'Empresa de Ana', '', pg_temp.ve('Empresa Dos'));
  perform pg_temp.soy('beto');
  perform pg_temp.datos('luis', 'Luis Dos', null, null, pg_temp.ve('Empresa Dos') || '{"nombre": "Luis Ficticio"}');
  assert pg_temp.esta('luis') = 'Luis Dos|Empresa de Ana|-';
  -- El mismo: choca y no guarda nada de lo suyo, tampoco el nombre.
  f := pg_temp.falla(format('select pg_temp.datos(%L, %L, %L, %L, %L)', 'luis', 'Luis Tres', 'Empresa de Beto', '',
    pg_temp.ve('Empresa Dos') || '{"nombre": "Luis Dos"}'));
  assert f ->> 'codigo' = 'PT409' and f #>> '{detalle,datos,0,dato}' = 'empresa'
     and f #> '{detalle,datos,0,ahora}' = '{"nombre": "Empresa de Ana", "referencia": null}'
     and f #>> '{detalle,datos,0,por,nombre}' = 'Ana Ficticia' and f #>> '{detalle,datos,0,en}' is not null, f::text;
  f := pg_temp.falla($q$select pg_temp.datos('luis', 'Luis Tres', null, null, '{"nombre": "Luis Ficticio"}')$q$);
  assert f #>> '{detalle,datos,0,ahora}' = 'Luis Dos' and f #> '{detalle,datos,0,por,tu}' = 'true', f::text;
  assert pg_temp.esta('luis') = 'Luis Dos|Empresa de Ana|-';
  -- Lo mismo que ya está no se anota otra vez. «Poner lo mío» sí guarda.
  n := pg_temp.eventos('luis');
  perform pg_temp.datos('luis', 'Luis Dos', 'Empresa de Ana', '', pg_temp.ve('Empresa Dos') || '{"nombre": "Luis Ficticio"}');
  assert pg_temp.eventos('luis') = n;
  perform pg_temp.datos('luis', null, 'Empresa de Beto', '', pg_temp.ve('Empresa de Ana'));
  assert pg_temp.esta('luis') = 'Luis Dos|Empresa de Beto|-' and pg_temp.eventos('luis') = n + 1;
  -- Material solo liga la cuenta, como siempre; quien elegía empresa sin ver la liga se entera.
  perform pg_temp.datos('luis', null, null, r);
  assert pg_temp.esta('luis') = 'Luis Dos|Empresa de Beto|' || r;
  f := pg_temp.falla(format('select pg_temp.datos(%L, null, %L, %L, %L)', 'luis', 'Otra Empresa', '', pg_temp.ve('Empresa de Beto')));
  assert f #>> '{detalle,datos,0,ahora,referencia}' = r, f::text;
  perform pg_temp.datos('luis', null, 'Otra Empresa', '', pg_temp.ve('Empresa de Beto', r));
  assert pg_temp.esta('luis') = 'Luis Dos|Otra Empresa|-';
  assert pg_temp.falla($q$select pg_temp.datos('luis', null, 'X', '', '{"nombre": "Luis Dos"}')$q$) ->> 'pista' = 'falta_visto';

  -- La clave.
  perform pg_temp.datos('luis', 'Luis Uno', null, null, '{"nombre": "Luis Dos"}', c);
  perform pg_temp.datos('luis', 'Luis Uno', null, null, '{"nombre": "Luis Dos"}', c);
  perform pg_temp.datos('luis', 'Luis Dos', null, null, '{"nombre": "Luis Uno"}');
  assert pg_temp.falla(format('select pg_temp.datos(%L, %L, null, null, %L, %L)', 'luis', 'Luis Uno', '{"nombre": "Luis Dos"}', c))
         ->> 'pista' = 'dato_cambio';
  assert pg_temp.esta('luis') like 'Luis Dos|%', 'sin guardar otra vez';
  assert pg_temp.falla(format('select pg_temp.datos(%L, %L, null, null, null, %L)', 'luis', 'Luis Cinco', c)) ->> 'pista' = 'clave_usada';

  -- Quién puede, como hoy.
  foreach q in array array['caro', 'mara', 'vera', ''] loop
    if q = '' then perform set_config('request.jwt.claim.sub', '', true); else perform pg_temp.soy(q); end if;
    assert pg_temp.falla($q$select pg_temp.datos('luis', 'Otro Nombre', null, null, '{"nombre": "Luis Ficticio"}')$q$)
           @> '{"codigo": "42501", "detalle": null}', q;
  end loop;
  assert pg_temp.esta('luis') like 'Luis Dos|%' and pg_temp.esta('pepe') = pepe;
end $$;
rollback;
