-- Pruebas de 1401: con dos cirugías del mismo paciente en una guardia, la entrega trae las dos en «cirugias_guardia», en
-- orden de entrada; «cirugia_guardia» sigue siendo la última y el paciente sale una sola vez. Con la cirugía de otra
-- guardia no se mezclan. Dos hospitales (Mérida y Tijuana) y C, otro servicio del hospital de A. Vale a cualquier hora:
-- las 07:00 del final de la guardia leída son las de hoy (de guardia) de cada unidad, siempre pasadas.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;
create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001401' || n)::uuid $$;
create or replace function pg_temp.t(s text, corrimiento interval) returns timestamptz
language sql stable security definer as $$
  select app.inicio_de_guardia(pg_temp.u(s), app.dia_de_guardia_de(pg_temp.u(s), now()) - 1) + corrimiento
$$;
-- Se lee la entrega de la guardia que terminó hoy a las 07:00 (cuál relevo toca es lo único que se fija).
create or replace function app.periodo_de_la_entrega()
returns table (corte date, desde timestamptz, hasta timestamptz)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select d, app.inicio_de_guardia(app.servicio_id(), d - 1), app.inicio_de_guardia(app.servicio_id(), d)
    from (select app.dia_de_guardia_de(app.servicio_id(), now())) x (d)
$$;
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A 1401', 'America/Merida'), (pg_temp.u('a2'), 'Hospital de prueba B 1401', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'), (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia'),
  (pg_temp.u('b3'), pg_temp.u('a1'), 'Cirugía C', 'cirugia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 10, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'), pg_temp.u('b3'));
insert into auth.users (id, is_anonymous) select pg_temp.u('f' || n), false from generate_series(1, 3) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
select pg_temp.u('e' || right(v.id::text, 1)), v.unidad_id, v.id, 'jefe', 'Jefe Ficticio ' || v.nombre, pg_temp.u('f' || right(v.id::text, 1))
  from public.servicios v where v.id in (pg_temp.u('b1'), pg_temp.u('b2'), pg_temp.u('b3'));
create or replace function pg_temp.cuenta(usuario uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', usuario::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true)
$$;
create or replace function pg_temp.operar(s text, e uuid, que text, entrada interval) returns uuid
language plpgsql as $$
declare c uuid;
begin
  c := app.fn_solicitar_urgencia(jsonb_build_object('estancia_id', e), jsonb_build_object('entrada_en', pg_temp.t(s, entrada),
    'diagnostico_cie10', 'S82.2', 'diagnostico_texto', 'Fractura expuesta de tibia', 'procedimiento_cie9', '78.17',
    'procedimiento_texto', que, 'motivo', 'fractura_expuesta', 'cirujano_id', pg_temp.u('e' || right(s, 1))), gen_random_uuid());
  perform app.fn_cerrar_cirugia(c, jsonb_build_object('fue_la_planeada', true, 'complicaciones', false, 'sangrado_ml', 50,
    'entrada', pg_temp.t(s, entrada), 'salida', pg_temp.t(s, entrada + interval '1 hour'), 'mayor', true, 'herida', 'limpia',
    'sale', 'en_evolucion', 'razon', 'se_agravo'));
  return c;
end $$;
create or replace function pg_temp.fila(e uuid, seccion text) returns setof jsonb
language sql as $$
  select p from jsonb_array_elements(app.entrega_de_guardia() -> 'secciones') x, jsonb_array_elements(x -> 'pacientes') p
   where x ->> 'clave' = seccion and (p ->> 'estancia_id')::uuid = e
$$;
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
do $$
declare s text; g boolean; e uuid; c1 uuid; c2 uuid; f jsonb; v_seccion text;
begin
  foreach s in array array['b1', 'b2'] loop
    perform pg_temp.cuenta(pg_temp.u('f' || right(s, 1)));
    foreach g in array array[false, true] loop
      v_seccion := case when g then 'graves' else 'posoperados' end;
      e := (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(),
        p_nombre_completo => 'Ficticio Dos Cirugías', p_via_ingreso => 'urgencias', p_nss => '14010000' || right(s, 1) || g::int,
        p_agregado => '1M1980OR', p_diagnostico_texto => 'Fractura de prueba', p_requiere_protocolo => false, p_comorbilidades => '{}',
        p_sin_alergias_conocidas => true, p_anticoagulante => false, p_ingreso_en => pg_temp.t(s, '-12 hours'),
        p_grave => g, p_grave_motivo => case when g then 'Choque' end) ->> 'estancia_id')::uuid;
      perform pg_temp.operar(s, e, 'Lavado de la guardia anterior', '-3 hours');
      -- Una sola en la guardia: la lista trae esa.
      c2 := pg_temp.operar(s, e, 'Segundo lavado de tibia', '20 hours');
      select x into strict f from pg_temp.fila(e, v_seccion) x;
      assert jsonb_array_length(f -> 'cirugias_guardia') = 1 and (f #>> '{cirugias_guardia,0,cirugia_id}')::uuid = c2, f ->> 'cirugias_guardia';
      -- La primera se registra después: el orden es el de entrada, no el de captura.
      c1 := pg_temp.operar(s, e, 'Primer lavado de tibia', '2 hours');
      select x into strict f from pg_temp.fila(e, v_seccion) x;  -- un solo renglón
      assert jsonb_path_query_array(f, '$.cirugias_guardia[*].cirugia_id') = to_jsonb(array[c1, c2]), f ->> 'cirugias_guardia';
      assert jsonb_path_query_array(f, '$.cirugias_guardia[*].procedimiento') = '["Primer lavado de tibia", "Segundo lavado de tibia"]',
        f ->> 'cirugias_guardia';
      assert f -> 'cirugia_guardia' = (f #> '{cirugias_guardia,1}') - 'entrada_quirofano', 'cirugia_guardia, la última, como siempre';
      assert (f #>> '{cirugias_guardia,0,entrada_quirofano}')::timestamptz = pg_temp.t(s, '2 hours');
    end loop;
  end loop;
  -- C no ve nada; A, nada de B.
  perform pg_temp.cuenta(pg_temp.u('f3'));
  assert app.entrega_de_guardia()::text not like '%Ficticio%', 'el otro servicio no ve nada';
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert not exists (select from pg_temp.fila(e, 'graves')), 'A no ve al de B';
end $$;
reset role;
rollback;
