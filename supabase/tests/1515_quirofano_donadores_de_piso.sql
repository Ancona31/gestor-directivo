-- 1515 · Los donadores que cuenta Piso, en la cola de «Mi servicio» y en la mesa: lo mismo que lee Piso. Con dos hospitales
-- (lib/quirofano_dos_personas.sql): Ana en A y Carla, la vecina, en B. Todo ficticio.
begin;
\ir lib/sin_pantalla.sql
\ir lib/quirofano_dos_personas.sql

create function pg_temp.ingresa(nss text) returns uuid language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'S72.0', p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Piso Ficticio ' || right(nss, 1), p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1980OR',
    p_diagnostico_texto => 'Fractura de prueba', p_lado => 'derecho', p_ingreso_en => now() - interval '1 day', p_comorbilidades => '{}',
    p_sin_alergias_conocidas => true, p_anticoagulante => false, p_requiere_protocolo => true) ->> 'estancia_id')::uuid $$;
create function pg_temp.ficha(n text) returns jsonb language sql as $$
  select i -> 'ficha' from (select app.ms_cola() as c) y cross join lateral jsonb_array_elements(c -> 'piso') i
   where (i #>> '{ref,id}')::uuid = pg_temp.t(n) $$;
-- Por dentro, con la sesión de quien mira: así la llama la mesa.
create function pg_temp.en_la_mesa(n text) returns jsonb language sql security definer as $$
  select coalesce(app.mesa_protocolo_json(app.mesa_protocolo(pg_temp.k('ua'), 'estancia', pg_temp.t(n))) -> 'donadoresPiso', 'null') $$;
create function pg_temp.pide(n text, paquetes integer) returns void language sql as $$
  select app.fn_crear_pendiente(pg_temp.t(n), 'donadores', 'Donadores ficticios ' || gen_random_uuid(),
                                jsonb_build_object('escrito', true, 'paquetes', paquetes)) $$;
create function pg_temp.llegan(n text, cuantos integer) returns void language sql as $$
  select app.fn_registrar_donadores(p.id, cuantos) from public.pendientes p
   where p.estancia_id = pg_temp.t(n) and p.tipo = 'donadores' and p.estado = 'abierto' order by p.creado_en limit 1 $$;
-- Pasa una hora: en la prueba todo ocurre en el mismo instante, y la cuenta depende del orden.
create function pg_temp.pasa_una_hora() returns void language plpgsql security definer as $$
begin
  set local session_replication_role = replica;
  update public.pendientes set creado_en = creado_en - interval '1 hour', cerrado_en = cerrado_en - interval '1 hour',
                               nacio_en = nacio_en - interval '1 hour', proceso_desde = proceso_desde - interval '1 hour' where tipo = 'donadores';
  set local session_replication_role = origin;
end $$;
-- La cola, la mesa y Piso dicen lo mismo.
create function pg_temp.dicen(n text, pedidos integer, llegaron integer, contestado boolean, lista boolean) returns void language plpgsql as $$
declare
  esperado jsonb := jsonb_build_object('pedidos', pedidos, 'llegaron', llegaron, 'contestado', contestado, 'sinNumero', false);
  f jsonb := pg_temp.ficha(n);
  piso jsonb := app.donadores_de_pacientes(array[pg_temp.t(n)]) -> 0;
begin
  assert f -> 'donadoresPiso' = esperado and (f ->> 'sangre')::integer = pedidos and (f ->> 'sangreLista')::boolean = lista, f::text;
  assert pg_temp.en_la_mesa(n) = esperado, pg_temp.en_la_mesa(n)::text;
  assert (piso ->> 'pedidos')::integer = pedidos and (piso ->> 'llegaron')::integer = llegaron, piso::text;
end $$;
grant execute on all functions in schema pg_temp to public;
grant select on t to public;

set local role authenticated;
do $$
begin
  perform pg_temp.soy('ana');
  perform pg_temp.guardar('p1', pg_temp.ingresa('9815940011')), pg_temp.guardar('p2', pg_temp.ingresa('9815940022'));
  perform app.fn_programar_sin_protocolo(pg_temp.t(n), 'indicacion', null, gen_random_uuid()) from unnest(array['p1', 'p2']) n;
  -- Nadie los ha pedido.
  assert pg_temp.ficha('p1') @> '{"sangre": null, "sangreLista": false, "donadoresPiso": null}', pg_temp.ficha('p1')::text;
  assert pg_temp.en_la_mesa('p1') = 'null', pg_temp.en_la_mesa('p1')::text;
  -- Se piden 2; dicen que llegaron 0: siguen faltando.
  perform pg_temp.pide('p1', 2);
  perform pg_temp.dicen('p1', 2, 0, false, false);
  perform pg_temp.llegan('p1', 0);
  perform pg_temp.dicen('p1', 2, 0, true, false);
  -- Llega 1 de 2: ya hay uno. Lo que se pide después cubre el que faltó: no se vuelve a decir «falta» ni se pierde el que llegó.
  perform pg_temp.llegan('p1', 1);
  perform pg_temp.dicen('p1', 2, 1, true, true);
  perform pg_temp.pasa_una_hora();
  perform pg_temp.pide('p1', 1);
  perform pg_temp.dicen('p1', 2, 1, true, true);
  perform pg_temp.llegan('p1', 1);
  perform pg_temp.dicen('p1', 2, 2, true, true);
  -- El otro paciente no se entera.
  assert pg_temp.ficha('p2') @> '{"sangre": null, "sangreLista": false, "donadoresPiso": null}', pg_temp.ficha('p2')::text;
  perform pg_temp.pide('p2', 2);
end $$;
reset role;

-- Confirmados antes de que se preguntara cuántos: están, sin número.
set local session_replication_role = replica;
update public.pendientes set estado = 'resuelto', cerrado_en = now(), cerrado_por = pg_temp.k('p-ana'), cierre_decision = 'hecho'
 where estancia_id = pg_temp.t('p2') and tipo = 'donadores';
set local session_replication_role = origin;
do $$
begin
  perform pg_temp.soy('ana');
  assert pg_temp.ficha('p2') @> '{"sangreLista": true, "donadoresPiso": {"sinNumero": true, "contestado": true}}', pg_temp.ficha('p2')::text;
  -- La vecina no la recibe ni llamándola por dentro.
  perform pg_temp.soy('carla');
  assert app.quirofano_donadores_de_piso(pg_temp.t('p1')) is null and pg_temp.en_la_mesa('p1') = 'null'
         and app.ms_sangre_de(pg_temp.t('p1'), null) = '{"sangre": null, "sangreLista": false, "donadoresPiso": null}';
end $$;
rollback;
