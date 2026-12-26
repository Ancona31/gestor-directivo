-- 1323 · Guardia de un residente con la regla común: apagada, queda la última; encendida, choca con quién y cuándo, la
-- misma guardia no choca ni se repite, «Deshacer» respeta lo de otra persona. La anterior sigue en su historia.
begin;
\ir lib/acceso_dos_hospitales.sql
create function pg_temp.pasa(r text, g text, visto text default null, clave uuid default null) returns jsonb
language sql as $$ select app.fn_asignar_guardia(pg_temp.k(r), pg_temp.k('g-' || g), p_clave => clave,
  p_visto => case when visto = '' then '{"guardia": null}' when visto is not null
                  then jsonb_build_object('guardia', pg_temp.k('g-' || visto)) end) $$;
create function pg_temp.de(r text) returns jsonb language sql as
  $$ select pg_temp.fila('public.guardia_asignaciones', format('x.residente_id = %L and x.anulado_en is null and x.hasta is null', pg_temp.k(r))) $$;
create function pg_temp.esta(r text, g text) returns boolean language sql as
  $$ select jsonb_array_length(pg_temp.de(r)) = 1 and pg_temp.de(r) #>> '{0,guardia_id}' = pg_temp.k('g-' || g)::text $$;
grant execute on all functions in schema pg_temp to public;
insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
  values (pg_temp.k('ua'), pg_temp.k('sa'), pg_temp.k('res-a1'), pg_temp.k('g-aA'), current_date - 30);
set local role authenticated;

do $$
declare f jsonb; v jsonb; c constant uuid := gen_random_uuid();
begin
  -- Apagada: queda la última, con o sin lo visto.
  perform pg_temp.soy('ana');
  perform pg_temp.pasa('res-a1', 'aB', 'aA');
  perform pg_temp.soy('beto');
  perform pg_temp.pasa('res-a1', 'aC', 'aA');
  assert pg_temp.esta('res-a1', 'aC'), 'apagada: queda la última';
  assert (pg_temp.pasa('res-a1', 'aC', 'aA') ->> 'igual')::boolean, 'apagada: también dice si ya estaba';
  assert jsonb_array_length(pg_temp.fila('public.guardia_asignaciones',
    format('x.residente_id = %L and x.hasta is not null and x.anulado_en is null', pg_temp.k('res-a1')))) = 1, 'su historia';

  perform pg_temp.proteger(true);
  perform pg_temp.soy('ana');
  perform pg_temp.pasa('res-a1', 'aB', 'aC');
  perform pg_temp.soy('beto');
  f := pg_temp.falla($q$select pg_temp.pasa('res-a1', 'aA', 'aC')$q$);
  assert f ->> 'codigo' = 'PT409' and f ->> 'pista' = 'dato_cambio', f::text;
  assert f #>> '{detalle,datos,0,ahora}' = pg_temp.k('g-aB')::text and f #>> '{detalle,datos,0,por,nombre}' = 'Ana Ficticia'
     and f #>> '{detalle,datos,0,en}' is not null, f::text;
  assert pg_temp.esta('res-a1', 'aB');
  -- La misma guardia: contesta la que hay y no agrega otra.
  v := pg_temp.pasa('res-a1', 'aB', 'aC');
  assert v ->> 'id' = pg_temp.de('res-a1') #>> '{0,id}' and (v ->> 'igual')::boolean and pg_temp.esta('res-a1', 'aB'), 'ya estaba';
  -- «Poner lo mío», y el «Deshacer» de Ana ya no la quita; el de Beto sí regresa la que había.
  perform pg_temp.pasa('res-a1', 'aA', 'aB');
  perform pg_temp.soy('ana');
  assert pg_temp.falla($q$select pg_temp.pasa('res-a1', 'aC', 'aB')$q$) #>> '{detalle,datos,0,por,nombre}' = 'Beto Ficticio';
  perform pg_temp.soy('beto');
  perform pg_temp.pasa('res-a1', 'aB', 'aA');
  assert pg_temp.esta('res-a1', 'aB');
  -- Sin guardia al abrir: si alguien ya le puso una, choca.
  perform pg_temp.pasa('res-a2', 'aA', '');
  perform pg_temp.soy('ana');
  assert pg_temp.falla($q$select pg_temp.pasa('res-a2', 'aB', '')$q$) ->> 'pista' = 'dato_cambio';
  -- Pantalla vieja, como antes; y lo visto a medias se nota.
  perform pg_temp.pasa('res-a2', 'aC');
  assert pg_temp.esta('res-a2', 'aC');
  assert pg_temp.falla($q$select app.fn_asignar_guardia(pg_temp.k('res-a2'), pg_temp.k('g-aA'), null, '{}')$q$) ->> 'pista' = 'falta_visto';
  -- La clave no guarda dos veces; si otra persona la cambió, choca (1385).
  v := pg_temp.pasa('res-a2', 'aB', 'aC', c);
  assert not (v ->> 'igual')::boolean, 'esta sí la puso';
  assert pg_temp.pasa('res-a2', 'aB', 'aC', c) = v, 'repetida';
  perform pg_temp.pasa('res-a2', 'aA', 'aB');
  assert pg_temp.falla(format('select pg_temp.pasa(%L, %L, %L, %L)', 'res-a2', 'aB', 'aC', c)) ->> 'pista' = 'dato_cambio'
     and pg_temp.esta('res-a2', 'aA');
end $$;

do $$
begin
  perform pg_temp.soy('caro');
  assert pg_temp.falla($q$select pg_temp.pasa('res-a1', 'aA')$q$) ->> 'codigo' = '42501', 'sin jefatura';
  perform pg_temp.soy('vera');
  assert pg_temp.falla($q$select pg_temp.pasa('res-a1', 'bA', '')$q$) ->> 'codigo' = '22023', 'residente ajeno';
  assert pg_temp.falla($q$select pg_temp.pasa('res-b1', 'aA', '')$q$) ->> 'codigo' = '22023', 'guardia ajena';
  perform pg_temp.pasa('res-b1', 'bA', '');
  assert pg_temp.esta('res-b1', 'bA') and pg_temp.esta('res-a1', 'aB'), 'cada hospital lo suyo';
  assert to_regprocedure('app.fn_asignar_guardia(uuid, uuid, date)') is null, 'una sola versión';
  assert not has_function_privilege('anon', 'app.fn_asignar_guardia(uuid, uuid, date, jsonb, uuid)', 'execute')
     and not has_function_privilege('service_role', 'app.fn_asignar_guardia(uuid, uuid, date, jsonb, uuid)', 'execute');
end $$;
rollback;
