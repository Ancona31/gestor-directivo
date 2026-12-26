-- 1322 · Días de quirófano y consulta: una sola operación (entran todos o ninguno). Apagada, queda lo que se manda;
-- encendida, se suma lo de los dos y «Deshacer» solo quita lo propio. Titular y suplente, sí; la vecina no ve ni toca.
begin;
\ir lib/acceso_dos_hospitales.sql
create function pg_temp.pone(p text, dias integer[], visto integer[] default null, clave uuid default null,
                             act public.actividad_semanal default 'quirofano') returns jsonb
language sql as $$ select app.fn_guardar_dias(pg_temp.k(p), act, dias,
  case when visto is not null then jsonb_build_object('dias', visto) end, clave) $$;
create function pg_temp.dias(p text, act text default 'quirofano') returns text language sql as
  $$ select coalesce(string_agg(d ->> 'dia_semana', ',' order by d ->> 'dia_semana'), '') from jsonb_array_elements(
       pg_temp.fila('public.asignaciones_semanales', format('x.personal_id = %L and x.actividad = %L and x.anulado_en is null', pg_temp.k(p), act))) d $$;
grant execute on all functions in schema pg_temp to public;
set local role authenticated;

do $$
declare v jsonb; c constant uuid := gen_random_uuid();
begin
  -- Apagada: queda lo que se manda, con o sin lo visto; las actividades no se mezclan.
  perform pg_temp.soy('ana');
  v := pg_temp.pone('caro', '{3,1,3}');
  assert v = '{"anteriores": [], "quedaron": [1, 3]}', v::text;
  perform pg_temp.pone('caro', '{2}', null, null, 'consulta');
  perform pg_temp.soy('beto');
  perform pg_temp.pone('caro', '{1,2}', '{1}');
  assert pg_temp.dias('caro') = '1,2' and pg_temp.dias('caro', 'consulta') = '2', pg_temp.dias('caro');
  perform pg_temp.pone('caro', '{}');
  assert pg_temp.dias('caro') = '', 'sin días';

  perform pg_temp.proteger(true);
  perform pg_temp.pone('caro', '{1,3}');
  -- Los dos vieron 1 y 3: Ana agrega 5 y Beto cambia 3 por 2. No choca y no se pierde nada.
  perform pg_temp.soy('ana');
  v := pg_temp.pone('caro', '{1,3,5}', '{1,3}');
  perform pg_temp.soy('beto');
  assert pg_temp.pone('caro', '{1,2}', '{1,3}') = '{"anteriores": [1, 3, 5], "quedaron": [1, 2, 5]}';
  assert pg_temp.dias('caro') = '1,2,5', pg_temp.dias('caro');
  -- «Deshacer» de Ana: solo se va su día.
  perform pg_temp.soy('ana');
  perform pg_temp.pone('caro', array(select jsonb_array_elements_text(v -> 'anteriores')::integer),
                       array(select jsonb_array_elements_text(v -> 'quedaron')::integer));
  assert pg_temp.dias('caro') = '1,2', pg_temp.dias('caro');
  -- Pantalla vieja (sin lo visto): como antes.
  perform pg_temp.pone('caro', '{4}');
  assert pg_temp.dias('caro') = '4';
  -- La clave no guarda dos veces; si le quitaron lo suyo, choca (1385).
  v := pg_temp.pone('caro', '{4,6}', '{4}', c);
  assert pg_temp.pone('caro', '{4,6}', '{4}', c) = v, 'repetida';
  perform pg_temp.pone('caro', '{4}', '{4,6}');
  assert pg_temp.falla(format('select pg_temp.pone(%L, %L, %L, %L)', 'caro', '{4,6}', '{4}', c)) ->> 'pista' = 'conflicto_version'
     and pg_temp.dias('caro') = '4';
  -- Días que no existen, o lo visto a medias: nada se guarda.
  assert pg_temp.falla($q$select pg_temp.pone('caro', '{1,8}')$q$) ->> 'codigo' = '22023';
  assert pg_temp.falla($q$select pg_temp.pone('caro', '{1,null}')$q$) ->> 'codigo' = '22023';
  assert pg_temp.falla($q$select pg_temp.pone('caro', null)$q$) ->> 'codigo' = '22023';
  assert pg_temp.falla($q$select app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{1}', '{}')$q$) ->> 'pista' = 'falta_visto';
  assert pg_temp.dias('caro') = '4';
end $$;

do $$
begin
  perform pg_temp.soy('caro');
  assert pg_temp.falla($q$select pg_temp.pone('caro', '{1}')$q$) ->> 'codigo' = '42501', 'sin jefatura';
  perform pg_temp.soy('vera');
  assert pg_temp.falla($q$select pg_temp.pone('caro', '{1}', '{}')$q$) ->> 'codigo' = 'P0002', 'la vecina';
  assert pg_temp.dias('caro') = '4';
  perform pg_temp.pone('med-b', '{1}', '{}');
  assert pg_temp.dias('med-b') = '1' and pg_temp.dias('caro') = '4', 'cada hospital lo suyo';
  assert not has_function_privilege('anon', 'app.fn_guardar_dias(uuid, public.actividad_semanal, integer[], jsonb, uuid)', 'execute')
     and not has_function_privilege('service_role', 'app.fn_guardar_dias(uuid, public.actividad_semanal, integer[], jsonb, uuid)', 'execute');
end $$;

-- Si algo falla a la mitad, no queda nada: ni lo anulado ni lo nuevo.
reset role;
create function pg_temp.truena() returns trigger language plpgsql as $$ begin raise exception 'a la mitad'; end $$;
create trigger truena before insert on public.asignaciones_semanales for each row execute function pg_temp.truena();
set local role authenticated;
do $$
begin
  perform pg_temp.soy('ana');
  assert pg_temp.falla($q$select pg_temp.pone('caro', '{1,2}', '{4}')$q$) ->> 'mensaje' = 'a la mitad';
  assert pg_temp.dias('caro') = '4', 'quedó como estaba';
end $$;
rollback;
