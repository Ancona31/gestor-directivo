-- Pruebas de 1561: quitar una ausencia contesta lo que hace falta para regresarla completa. Dos hospitales.
begin;
\ir lib/dos_hospitales.sql

-- Guardia única de cada hospital: R4 y R1. El R3 no está en ella: es quien suple.
do $$
declare h text; n int;
begin
  foreach h in array array['a', 'b'] loop
    set local session_replication_role = replica;
    delete from public.guardia_asignaciones where servicio_id = pg_temp.id_de(h);
    delete from public.ausentismos where servicio_id = pg_temp.id_de(h);
    for n in 20..22 loop
      insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
      values (pg_temp.id_de(h, n), pg_temp.id_de(h), pg_temp.id_de(h), 'residente', 'Residente ' || n || h);
      insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
      values (pg_temp.id_de(h, n), pg_temp.id_de(h), pg_temp.id_de(h), case n when 20 then 'R4' when 21 then 'R1' else 'R3' end);
      if n < 22 then
        perform pg_temp.agregar(h, 'guardia_asignaciones', jsonb_build_object('id', n, 'residente_id', n, 'hasta', null));
      end if;
    end loop;
    set local session_replication_role = origin;
    perform app.proteger_guardados(pg_temp.id_de(h), 'acceso', true);
  end loop;
end $$;
create function pg_temp.suplente(d date) returns text language sql as $$
  select g #>> '{suplente,id}' from jsonb_array_elements(app.agenda_del_servicio(d, d) -> 'guardias') g $$;
create function pg_temp.dias(evento uuid) returns text language sql as $$
  select string_agg(e ->> 'dia', ' ' order by e ->> 'dia')
    from jsonb_array_elements(app.agenda_del_servicio('2030-01-01', '2030-01-31') -> 'eventos') e where e ->> 'id' = evento::text $$;
create temp table memoria (h text primary key, id uuid) on commit drop;
grant all on memoria to authenticated;
grant execute on all functions in schema pg_temp to authenticated;
set local role authenticated;

-- El mismo dato en los dos hospitales, a la vez.
do $$
declare h text; n uuid;
begin
  foreach h in array array['a', 'b'] loop
    perform pg_temp.entrar(h, 'jefe');
    n := app.fn_guardar_ausencia(null, pg_temp.id_de(h, 20),
      '{"tipo": "vacaciones", "desde": "2030-01-21", "hasta": "2030-01-25", "suplente": null, "cubre": ["2030-01-23"]}',
      jsonb_build_object('2030-01-22', pg_temp.id_de(h, 22), '2030-01-24', pg_temp.id_de(h, 22))) ->> 'id';
    insert into memoria values (h, n);
  end loop;
end $$;

select pg_temp.entrar('a', 'jefe');
do $$
declare
  id uuid := (select m.id from memoria m where h = 'a');
  r3 text := pg_temp.id_de('a', 22);
  k uuid := gen_random_uuid();
  v jsonb;
  de_base uuid;
begin
  -- El vecino no la quita.
  perform pg_temp.entrar('b', 'jefe');
  begin
    perform app.fn_quitar_ausencia(id);
    raise exception 'el vecino la quitó';
  exception when no_data_found then null;
  end;
  perform pg_temp.entrar('a', 'jefe');

  -- El R1 también falta el 24: ese día el suplente se queda, y no se contesta como soltado.
  perform app.fn_guardar_ausencia(null, pg_temp.id_de('a', 21), '{"tipo": "curso", "desde": "2030-01-24", "hasta": "2030-01-24", "suplente": null}');
  v := app.fn_quitar_ausencia(id, null, k);
  assert v = jsonb_build_object('id', id, 'persona', pg_temp.id_de('a', 20),
    'datos', '{"tipo": "vacaciones", "desde": "2030-01-21", "hasta": "2030-01-25", "suplente": null, "cubre": ["2030-01-23"]}'::jsonb,
    'guardias', jsonb_build_object('2030-01-22', r3)), 'contesta todo lo que había: ' || v;
  assert app.fn_quitar_ausencia(id, null, k) = v, 'repetir por mala señal contesta lo mismo';
  assert app.fn_quitar_ausencia(id) = jsonb_build_object('id', id), 'si ya estaba quitada, no hay nada que deshacer';
  assert pg_temp.suplente('2030-01-22') is null and pg_temp.suplente('2030-01-24') = r3, 'solo se suelta donde ya nadie falta';

  -- Deshacer: con esa respuesta vuelve igual.
  perform app.fn_guardar_ausencia(null, (v ->> 'persona')::uuid, v -> 'datos', v -> 'guardias', '{"guardias": {"2030-01-22": null}}');
  assert pg_temp.suplente('2030-01-22') = r3, 'regresa el suplente de guardia';
  assert exists (select from jsonb_array_elements(app.agenda_del_servicio('2030-01-21', '2030-01-25') -> 'ausencias') x
                  where x #>> '{persona,id}' = pg_temp.id_de('a', 20)::text and x -> 'cubre' = '["2030-01-23"]'), 'regresa el día que cubre';

  -- Médico de base: regresa su suplente.
  de_base := app.fn_guardar_ausencia(null, pg_temp.id_de('a', 4),
    jsonb_build_object('tipo', 'vacaciones', 'desde', '2030-01-07', 'hasta', '2030-01-11', 'suplente', pg_temp.id_de('a', 2))) ->> 'id';
  assert app.fn_quitar_ausencia(de_base) #>> '{datos,suplente}' = pg_temp.id_de('a', 2)::text, 'contesta el suplente';
end $$;

-- Eventos: quitar todo, quitar un día y «Solo este día» se deshacen; los días que ya faltaban siguen faltando.
do $$
declare
  dato jsonb := '{"tipo": "clase", "nombre": null, "dia": "2030-01-02", "hora": "13:00", "semanal": true}';
  suelto jsonb := '{"tipo": "junta", "nombre": null, "dia": "2030-01-17", "hora": "09:00", "semanal": false}';
  e uuid := app.fn_guardar_evento(null, dato) ->> 'id';
  otro uuid;
  de_quien uuid;
  k uuid := gen_random_uuid();
  dias text := '2030-01-02 2030-01-16 2030-01-23 2030-01-30';
begin
  perform app.fn_quitar_evento(e, '2030-01-09');
  assert app.fn_quitar_evento(e, null, null, k) = jsonb_build_object('id', e, 'quitado', true), 'dice que lo quitó';
  assert app.fn_quitar_evento(e, null, null, k) ->> 'quitado' = 'true', 'repetir por mala señal contesta lo mismo';
  assert app.fn_quitar_evento(e) = jsonb_build_object('id', e), 'ya quitado por otra persona: nada que deshacer';
  assert pg_temp.dias(e) is null, 'quitado';
  perform app.fn_regresar_evento(e);
  perform app.fn_regresar_evento(e);
  assert pg_temp.dias(e) = dias, 'regresa sin el día que ya faltaba: ' || pg_temp.dias(e);
  assert app.fn_quitar_evento(e, '2030-01-23') ->> 'quitado' = 'true', 'dice que quitó ese día';
  assert app.fn_quitar_evento(e, '2030-01-23') = jsonb_build_object('id', e), 'el día ya no estaba: nada que deshacer';
  perform app.fn_regresar_evento(e, '2030-01-23');
  assert pg_temp.dias(e) = dias, 'regresa ese día';
  otro := app.fn_guardar_evento(e, suelto, '2030-01-16') ->> 'id';
  assert pg_temp.dias(otro) = '2030-01-17', 'queda aparte';
  -- Otra persona cambió el aparte: no se le quita.
  perform app.fn_guardar_evento(otro, '{"hora": "10:00"}');
  begin
    perform app.fn_regresar_evento(e, '2030-01-16', otro, suelto);
    raise exception 'lo quitó sin avisar';
  exception when sqlstate 'PT409' then null;
  end;
  perform app.fn_regresar_evento(e, '2030-01-16', otro, suelto || '{"hora": "10:00"}');
  assert pg_temp.dias(e) = dias and pg_temp.dias(otro) is null, 'vuelve a la serie y se quita el aparte';
  perform app.fn_regresar_evento(e, '2030-01-16', otro, suelto);
  assert pg_temp.dias(e) = dias and pg_temp.dias(otro) is null, 'repetirlo por mala señal deja lo mismo';

  -- Otra persona ya quitó el aparte: el día no regresa a la serie.
  otro := app.fn_guardar_evento(e, suelto, '2030-01-16') ->> 'id';
  perform app.fn_quitar_evento(otro);
  begin
    perform app.fn_regresar_evento(e, '2030-01-16', otro, suelto);
    raise exception 'regresó un día que otra persona quitó';
  exception when no_data_found then null;
  end;
  assert pg_temp.dias(e) = '2030-01-02 2030-01-23 2030-01-30', 'ese día sigue sin evento: ' || pg_temp.dias(e);
  perform app.fn_regresar_evento(e, '2030-01-16');

  -- Otra persona movió la serie al jueves: no se quita el aparte ni se pierde la semana. Con y sin aparte.
  otro := app.fn_guardar_evento(e, suelto, '2030-01-16') ->> 'id';
  perform app.fn_guardar_evento(e, '{"dia": "2030-01-03"}');
  foreach de_quien in array array[otro, null] loop
    begin
      perform app.fn_regresar_evento(e, '2030-01-16', de_quien, suelto);
      raise exception 'lo dio por regresado';
    exception when no_data_found then null;
    end;
  end loop;
  assert pg_temp.dias(otro) = '2030-01-17' and pg_temp.dias(e) = '2030-01-03 2030-01-24 2030-01-31', 'todo sigue igual: ' || pg_temp.dias(e);

  -- Ni el vecino, ni quien no es jefe.
  perform app.fn_quitar_evento(e);
  perform pg_temp.entrar('b', 'jefe');
  begin
    perform app.fn_regresar_evento(e);
    raise exception 'el vecino lo regresó';
  exception when no_data_found then null;
  end;
  perform pg_temp.entrar('a', 'residente');
  begin
    perform app.fn_regresar_evento(e);
    raise exception 'lo regresó un residente';
  exception when insufficient_privilege then null;
  end;
  perform pg_temp.entrar('a', 'jefe');
  assert pg_temp.dias(e) is null, 'sigue quitado';
end $$;

-- Nada de lo anterior movió al vecino.
select pg_temp.entrar('b', 'jefe');
do $$ begin
  assert pg_temp.suplente('2030-01-22') = pg_temp.id_de('b', 22)::text and pg_temp.suplente('2030-01-24') = pg_temp.id_de('b', 22)::text,
    'los suplentes del vecino siguen';
end $$;
rollback;
