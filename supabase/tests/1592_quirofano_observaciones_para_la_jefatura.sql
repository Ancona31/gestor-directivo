-- 1592 · Observaciones del médico para la jefatura: opcionales, hasta 500 letras, en el detalle de la solicitud y nunca en lo que ve
-- el proveedor. Con dos hospitales (lib/quirofano_dos_personas.sql): Ana en A y Carla, la vecina, en B. Todo ficticio.
begin;
\ir lib/sin_pantalla.sql
\ir lib/quirofano_dos_personas.sql

create function pg_temp.solicita(p_nss text, p_mas jsonb, p_material jsonb default '{"requiere": false}') returns text language sql as $$
  select format('select app.fn_solicitar_externa(%L, %L, %L, %L, %L, %L)',
    jsonb_build_object('nss', p_nss, 'agregado', '1M1985OR', 'nombre', 'Paciente Ficticio', 'edad', 41, 'telefono', '9990000001'),
    '{"diagnostico_cie10": "S52.3", "diagnostico_texto": "Fractura de radio derecho", "procedimiento_cie9": "79.32",
      "procedimiento_texto": "RAFI de radio", "prioritaria": false, "ruta": "ambulatoria"}'::jsonb || p_mas,
    (select jsonb_object_agg(k, jsonb_build_object('ok', true, 'fecha', current_date - 5)) from unnest(array['laboratorios', 'vpo', 'vpa']) k),
    '{"tiene": false}'::jsonb, p_material, gen_random_uuid()) $$;
create function pg_temp.dice(q text) returns text language plpgsql as $$
begin
  execute q;
  return 'guardó';
exception when others then
  return sqlstate || ': ' || sqlerrm;
end $$;
create function pg_temp.en_detalle(p_nss text) returns text language sql as $$
  select f ->> 'observaciones' from jsonb_array_elements(app.concentrado_solicitudes() -> 'filas') f where f ->> 'nss' = p_nss $$;
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
do $$
begin
  perform pg_temp.soy('ana');
  assert pg_temp.dice(pg_temp.solicita('9801592001', jsonb_build_object('observaciones', repeat('a', 501))))
         = '22023: Las observaciones son demasiado largas (500 letras)';
  -- Sin la llave (una pantalla de antes), vacía, solo espacios: se manda sin observaciones.
  assert pg_temp.dice(pg_temp.solicita('9801592001', '{}')) = 'guardó';
  assert pg_temp.dice(pg_temp.solicita('9801592002', jsonb_build_object('observaciones', E' \n '))) = 'guardó';
  assert pg_temp.en_detalle('9801592001') is null and pg_temp.en_detalle('9801592002') is null;
  -- Con ellas, tal como se escribieron: los renglones se quedan.
  assert pg_temp.dice(pg_temp.solicita('9801592003', jsonb_build_object('observaciones', E' Vive lejos.\nSolo lunes. \n'),
                                       '{"requiere": true, "texto": "Placa ficticia"}')) = 'guardó';
  assert pg_temp.en_detalle('9801592003') = E'Vive lejos.\nSolo lunes.';
  assert pg_temp.dice(pg_temp.solicita('9801592004', jsonb_build_object('observaciones', repeat('a', 500)))) = 'guardó';
  -- La vecina, nada.
  perform pg_temp.soy('carla');
  assert pg_temp.en_detalle('9801592003') is null, 'la vecina, en el detalle';
  assert (select count(*) from public.solicitudes_externa where observaciones is not null) = 0, 'la vecina';
  assert pg_temp.dice(pg_temp.solicita('9801592003', '{"observaciones": "De la vecina"}')) = 'guardó';
  assert pg_temp.en_detalle('9801592003') = 'De la vecina';
  perform pg_temp.soy('ana');
  assert pg_temp.en_detalle('9801592003') = E'Vive lejos.\nSolo lunes.';
end $$;
reset role;

-- El pedido de material, que es lo que lee el proveedor, no las lleva; y solo estas tres funciones leen la columna (la hoja del
-- material tiene otras «observaciones», las del pedido).
do $$
declare v text;
begin
  assert (select count(*) from public.solicitudes_material m where m.nombre = 'Placa ficticia' and to_jsonb(m)::text like '%Vive lejos%') = 0
     and exists (select from public.solicitudes_material where nombre = 'Placa ficticia');
  select string_agg(p.oid::regprocedure::text, ', ' order by p.oid::regprocedure::text collate "C") into v from pg_proc p
   where p.pronamespace = 'app'::regnamespace and p.prosrc ~ 'solicitudes_externa' and p.prosrc ~ '\m(se|x|s)\.observaciones|v_observaciones';
  assert v = 'app.concentrado_buscar(text,integer,boolean), app.concentrado_solicitudes(integer,boolean), '
             'app.fn_solicitar_externa(jsonb,jsonb,jsonb,jsonb,jsonb,uuid)', v;
  assert pg_temp.dice('update public.solicitudes_externa set observaciones = '' '' where observaciones is not null') like '23514%';
end $$;
rollback;
