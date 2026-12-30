-- 1590 · La solicitud de consulta externa lleva dos teléfonos de contacto: el primero obligatorio y el segundo no. Con dos hospitales
-- (lib/quirofano_dos_personas.sql): Ana en A y Carla, la vecina, en B. Todo ficticio.
begin;
\ir lib/sin_pantalla.sql
\ir lib/quirofano_dos_personas.sql

do $$
declare x text[];
begin
  foreach x slice 1 in array array[['9990000001', '9990000001'], ['999 000 0001', '9990000001'], ['(999) 000-0001', '9990000001'],
      ['+52 999 000 0001', '9990000001'], ['5219990000001', '9990000001'], ['999000000', null], ['99900000011', null],
      ['539990000001', null], ['', null], [null, null]] loop
    assert app.telefono_diez(x[1]) is not distinct from x[2], format('%s: %s', x[1], app.telefono_diez(x[1]));
  end loop;
end $$;

create function pg_temp.solicita(p_nss text, p_telefonos jsonb) returns text language sql as $$
  select format('select app.fn_solicitar_externa(%L, %L, %L, %L, %L, %L)',
    jsonb_build_object('nss', p_nss, 'agregado', '1M1985OR', 'nombre', 'Paciente Ficticio', 'edad', 41) || p_telefonos,
    '{"diagnostico_cie10": "S52.3", "diagnostico_texto": "Fractura de radio derecho", "procedimiento_cie9": "79.32",
      "procedimiento_texto": "RAFI de radio", "prioritaria": false, "ruta": "ambulatoria"}'::jsonb,
    (select jsonb_object_agg(k, jsonb_build_object('ok', true, 'fecha', current_date - 5)) from unnest(array['laboratorios', 'vpo', 'vpa']) k),
    '{"tiene": false}'::jsonb, '{"requiere": false}'::jsonb, gen_random_uuid()) $$;
create function pg_temp.dice(q text) returns text language plpgsql as $$
begin
  execute q;
  return 'guardó';
exception when others then
  return sqlstate || ': ' || sqlerrm;
end $$;
create function pg_temp.tels(p_nss text) returns text language sql as $$
  select concat_ws('|', coalesce(s.telefono_contacto, '-'), coalesce(s.telefono_contacto_2, '-'))
    from public.solicitudes_externa s join public.cirugias c on c.id = s.cirugia_id join public.pacientes p on p.id = c.paciente_id
   where p.nss = p_nss $$;
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
do $$
begin
  perform pg_temp.soy('ana');
  assert pg_temp.dice(pg_temp.solicita('9801590001', '{}')) = '22023: Falta un teléfono de contacto';
  assert pg_temp.dice(pg_temp.solicita('9801590001', '{"telefono": " ", "telefono_2": "9990000002"}')) = '22023: Falta un teléfono de contacto';
  assert pg_temp.dice(pg_temp.solicita('9801590001', '{"telefono": "999"}')) = '22023: El teléfono 1 lleva 10 dígitos';
  assert pg_temp.dice(pg_temp.solicita('9801590001', '{"telefono": "9990000001", "telefono_2": "12"}'))
         = '22023: El teléfono 2 lleva 10 dígitos, o déjalo vacío';
  assert pg_temp.tels('9801590001') is null, 'lo rechazado no deja nada';
  -- Uno, dos y el mismo dos veces.
  assert pg_temp.dice(pg_temp.solicita('9801590001', '{"telefono": "9990000001", "telefono_2": null}')) = 'guardó';
  assert pg_temp.dice(pg_temp.solicita('9801590002', '{"telefono": "999 000 0001", "telefono_2": "+52 999 000 0002"}')) = 'guardó';
  assert pg_temp.dice(pg_temp.solicita('9801590003', '{"telefono": "9990000001", "telefono_2": "999 000 0001"}')) = 'guardó';
  assert pg_temp.tels('9801590001') = '9990000001|-' and pg_temp.tels('9801590002') = '9990000001|9990000002'
     and pg_temp.tels('9801590003') = '9990000001|-';
  -- La vecina no ve los de A; los suyos, sí.
  perform pg_temp.soy('carla');
  assert (select count(*) from public.solicitudes_externa where telefono_contacto is not null) = 0, 'la vecina';
  assert pg_temp.dice(pg_temp.solicita('9801590001', '{"telefono": "9990000009"}')) = 'guardó';
  assert pg_temp.tels('9801590001') = '9990000009|-';
  perform pg_temp.soy('ana');
  assert pg_temp.tels('9801590001') = '9990000001|-';
end $$;
reset role;

-- La tabla tampoco admite otra cosa.
do $$
declare v uuid := (select id from public.solicitudes_externa where telefono_contacto_2 is not null);
begin
  assert v is not null;
  assert pg_temp.dice(format('update public.solicitudes_externa set telefono_contacto = null where id = %L', v)) like '23514%';
  assert pg_temp.dice(format('update public.solicitudes_externa set telefono_contacto_2 = telefono_contacto where id = %L', v)) like '23514%';
  assert pg_temp.dice(format('update public.solicitudes_externa set telefono_contacto = ''12'' where id = %L', v)) like '23514%';
end $$;
rollback;
