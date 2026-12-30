-- Pruebas de 1403 (pedido 2026-12-26-75): la entrega enseña todo lo que se operó en la guardia.
-- Dos hospitales, A (Mérida) y B (Tijuana), y C, otro servicio del hospital de A, que no ve ni cuenta nada de A.
-- 1. Todas las cirugías del mismo paciente; quien no se internó; la urgencia que no se ligó; la que se cerró después de
--    que su guardia entregara; el posquirúrgico que se captura cuando ya entró a otra cirugía.
-- 2. Con cientos de casos mezclados: la entrega, «Cómo va la guardia» y «Cirugías hoy» del tablero del jefe cuentan lo
--    mismo, y ninguna cirugía sale dos veces.
-- La entrega tardía y «Recibido» se prueban en 1403_dos_entregas.sql.
-- Vale a cualquier hora: las 07:00 de en medio son las de ayer (de guardia) de cada unidad.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001371' || n)::uuid $$;
create or replace function pg_temp.cuenta(usuario uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true)
$$;
-- El día de las 07:00 de en medio, y un instante contado desde ellas.
create or replace function pg_temp.dia(s text) returns date
language sql stable security definer as $$ select app.dia_de_guardia_de(pg_temp.u(s), now()) - 1 $$;
create or replace function pg_temp.t(s text, corrimiento interval) returns timestamptz
language sql stable security definer as $$ select app.inicio_de_guardia(pg_temp.u(s), pg_temp.dia(s)) + corrimiento $$;
-- Lo que pasó hoy, después de las 07:00: a esa hora o, si todavía no llega, `antes` de ahora. Nada queda registrado en el futuro.
create or replace function pg_temp.hoy(s text, corrimiento interval, antes interval) returns timestamptz
language sql stable security definer as $$ select least(pg_temp.t(s, '24 hours') + corrimiento, now() - antes) $$;
-- Cuál relevo se lee: 0, la primera entrega (hasta las 07:00 de en medio); 1, la segunda (desde ellas); 2, la de hoy.
create or replace function app.periodo_de_la_entrega()
returns table (corte date, desde timestamptz, hasta timestamptz)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select d, app.inicio_de_guardia(app.servicio_id(), d - 1), app.inicio_de_guardia(app.servicio_id(), d)
    from (select app.dia_de_guardia_de(app.servicio_id(), now()) - 1 + current_setting('prueba.relevo')::int) x (d)
$$;

create temp table k (s text, nombre text, id uuid, primary key (s, nombre));
create or replace function pg_temp.k(s text, n text) returns uuid
language sql stable as $$ select id from k where k.s = $1 and nombre = n $$;
create or replace function pg_temp.guardar(s text, n text, v uuid) returns uuid
language sql as $$ insert into k values (s, n, v) returning id $$;

insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A 1403', 'America/Merida'),
  (pg_temp.u('a2'), 'Hospital de prueba B 1403', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia'),
  (pg_temp.u('b3'), pg_temp.u('a1'), 'Cirugía C', 'cirugia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 30, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'), pg_temp.u('b3'));
insert into auth.users (id, is_anonymous) select pg_temp.u(x), false from unnest(array['f1', 'f2', 'f3']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ficticio A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ficticio B', pg_temp.u('f2')),
  (pg_temp.u('e3'), pg_temp.u('a1'), pg_temp.u('b3'), 'jefe', 'Jefe Ficticio C', pg_temp.u('f3'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Dra. Base Ficticia A'),
  (pg_temp.u('c2'), pg_temp.u('a2'), pg_temp.u('b2'), 'medico_base', 'Dra. Base Ficticia B');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  select p.id, p.unidad_id, p.servicio_id, '9913710' || right(p.id::text, 1) from public.personal p
   where p.id in (pg_temp.u('c1'), pg_temp.u('c2'));

-- El NSS sale del hospital y del número del caso.
create or replace function pg_temp.nss(s text, n integer) returns text
language sql immutable as $$ select '1389' || right(s, 1) || lpad(n::text, 5, '0') $$;
create or replace function pg_temp.ingresar(s text, n integer, caso text, cuando interval, via public.via_ingreso default 'urgencias',
                                            cirugia uuid default null, es_grave boolean default false) returns uuid
language sql as $$
  select pg_temp.guardar(s, caso, (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Ficticio ' || caso, p_via_ingreso => via, p_nss => pg_temp.nss(s, n), p_agregado => '1M1980OR',
    p_diagnostico_texto => 'Fractura de prueba', p_requiere_protocolo => false, p_comorbilidades => '{}',
    p_sin_alergias_conocidas => true, p_anticoagulante => false, p_cama => '4' || lpad(n::text, 2, '0'),
    p_ingreso_en => pg_temp.t(s, cuando), p_medico_tratante_id => case when via = 'posquirurgico' then pg_temp.u('c' || right(s, 1)) end,
    p_cirugia_id => cirugia, p_grave => es_grave, p_grave_motivo => case when es_grave then 'Choque' end) ->> 'estancia_id')::uuid)
$$;
create or replace function pg_temp.urgencia(s text, paciente jsonb, entrada interval) returns uuid
language sql as $$
  select app.fn_solicitar_urgencia(paciente, jsonb_build_object('entrada_en', pg_temp.t(s, entrada),
    'diagnostico_cie10', 'S82.2', 'diagnostico_texto', 'Fractura expuesta de tibia', 'procedimiento_cie9', '78.17',
    'procedimiento_texto', 'Lavado y fijación externa de tibia', 'motivo', 'fractura_expuesta',
    'cirujano_id', pg_temp.u('c' || right(s, 1))), gen_random_uuid())
$$;
create or replace function pg_temp.fuera(s text, n integer, caso text) returns jsonb
language sql immutable as $$
  select jsonb_build_object('nombre', 'Ficticio ' || caso, 'edad', '46', 'sexo', 'M', 'nss', pg_temp.nss(s, n), 'agregado', '1M1980OR')
$$;
create or replace function pg_temp.cerrar(s text, c uuid, entrada interval, salida interval, mas jsonb default '{}') returns void
language sql as $$
  select app.fn_cerrar_cirugia(c, jsonb_build_object('fue_la_planeada', true, 'complicaciones', false, 'sangrado_ml', 50,
    'entrada', pg_temp.t(s, entrada), 'salida', pg_temp.t(s, salida), 'mayor', true, 'herida', 'limpia',
    'sale', 'en_evolucion', 'razon', 'se_agravo') || mas)
$$;
create or replace function pg_temp.entrega(relevo integer) returns jsonb
language sql as $$
  select set_config('prueba.relevo', relevo::text, true);
  select app.entrega_de_guardia()
$$;
-- La tarjeta del caso en esa entrega (la de graves o la de posoperados), y su renglón aparte.
create or replace function pg_temp.tarjeta(relevo integer, s text, caso text) returns jsonb
language sql as $$
  select p from jsonb_array_elements(pg_temp.entrega(relevo) -> 'secciones') x, jsonb_array_elements(x -> 'pacientes') p
   where (p ->> 'estancia_id')::uuid = pg_temp.k(s, caso) and p ? 'cirugias_guardia'
$$;
create or replace function pg_temp.aparte(relevo integer, caso text) returns jsonb
language sql as $$
  select coalesce(jsonb_agg(p), '[]') from jsonb_array_elements(pg_temp.entrega(relevo) -> 'cirugias_aparte') p where p ->> 'nombre' = 'Ficticio ' || caso
$$;
create or replace function pg_temp.sale(relevo integer, s text, caso text) returns text
language sql as $$
  select coalesce(string_agg(x ->> 'clave', ',' order by x ->> 'clave'), '')
    from jsonb_array_elements(pg_temp.entrega(relevo) -> 'secciones') x, jsonb_array_elements(x -> 'pacientes') p
   where (p ->> 'estancia_id')::uuid = pg_temp.k(s, caso)
$$;
-- Todas las cirugías que enseña una entrega como de su guardia: en tarjetas y aparte.
create or replace function pg_temp.ensena(relevo integer) returns uuid[]
language sql as $$
  with e as (select pg_temp.entrega(relevo) as j)
  select coalesce(array_agg(id), '{}') from (
    select (c ->> 'cirugia_id')::uuid as id
      from e, jsonb_array_elements(e.j -> 'secciones') x, jsonb_array_elements(x -> 'pacientes') p, jsonb_array_elements(p -> 'cirugias_guardia') c
     where x ->> 'clave' in ('graves', 'posoperados')
    union all
    select (p ->> 'cirugia_id')::uuid from e, jsonb_array_elements(e.j -> 'cirugias_aparte') p where p ->> 'guardia' is null) y
$$;
grant execute on all functions in schema pg_temp to public;
grant select, insert on k to authenticated;

-- ── 1. Los casos, con las funciones de la app ───────────────────────────────────
set local role authenticated;
do $$
declare s text; c uuid;
begin
  foreach s in array array['b1', 'b2'] loop
    perform pg_temp.cuenta(pg_temp.u('f' || right(s, 1)));
    -- El mismo paciente entra dos veces en la guardia; y otro, grave, también. La primera se registra después.
    perform pg_temp.ingresar(s, 1, 'dos', '-40 hours');
    perform pg_temp.ingresar(s, 2, 'dos grave', '-40 hours', es_grave => true);
    for i in 1..2 loop
      c := pg_temp.guardar(s, 'cx segunda ' || i, pg_temp.urgencia(s, jsonb_build_object('estancia_id', pg_temp.k(s, (array['dos', 'dos grave'])[i])), '9 hours'));
      perform pg_temp.cerrar(s, c, '9 hours', '10 hours', '{"complicaciones": true, "complicaciones_texto": "Sangrado del trayecto", "sangrado_ml": 90}');
      c := pg_temp.guardar(s, 'cx primera ' || i, pg_temp.urgencia(s, jsonb_build_object('estancia_id', pg_temp.k(s, (array['dos', 'dos grave'])[i])), '2 hours'));
      perform pg_temp.cerrar(s, c, '2 hours', '3 hours');
    end loop;
    -- De fuera del censo: una se va a su casa y otra sigue abierta.
    c := pg_temp.guardar(s, 'cx casa', pg_temp.urgencia(s, pg_temp.fuera(s, 3, 'casa'), '4 hours'));
    perform pg_temp.cerrar(s, c, '4 hours', '5 hours', '{"destino": "casa"}');
    perform pg_temp.guardar(s, 'cx abierta', pg_temp.urgencia(s, pg_temp.fuera(s, 4, 'sin internar'), '6 hours'));
    -- Se internó después, con el mismo NSS, y su cirugía nunca se ligó a ese ingreso.
    c := pg_temp.guardar(s, 'cx suelta', pg_temp.urgencia(s, pg_temp.fuera(s, 5, 'suelta'), '7 hours'));
    perform pg_temp.cerrar(s, c, '7 hours', '8 hours', '{"destino": "casa"}');
    perform pg_temp.ingresar(s, 5, 'suelta', '9 hours');
    -- Entraron antes de las 07:00 y se cerraron después: internado, grave con otra de esta guardia y sin internar.
    c := pg_temp.guardar(s, 'cx cruza', pg_temp.urgencia(s, jsonb_build_object('estancia_id', pg_temp.ingresar(s, 6, 'cruza', '-40 hours')), '-30 minutes'));
    perform pg_temp.cerrar(s, c, '-30 minutes', '1 hour');
    c := pg_temp.guardar(s, 'cx cruza fuera', pg_temp.urgencia(s, pg_temp.fuera(s, 7, 'cruza fuera'), '-1 hour'));
    perform pg_temp.cerrar(s, c, '-1 hour', '1 hour', '{"destino": "casa"}');
    c := pg_temp.guardar(s, 'cx cruza primera', pg_temp.urgencia(s, jsonb_build_object('estancia_id', pg_temp.ingresar(s, 8, 'cruza y otra', '-40 hours')), '-2 hours'));
    perform pg_temp.cerrar(s, c, '-2 hours', '-1 hour');
    c := pg_temp.guardar(s, 'cx cruza segunda', pg_temp.urgencia(s, jsonb_build_object('estancia_id', pg_temp.k(s, 'cruza y otra')), '11 hours'));
    perform pg_temp.cerrar(s, c, '11 hours', '12 hours');
    c := pg_temp.guardar(s, 'cx muy tarde', pg_temp.urgencia(s, pg_temp.fuera(s, 10, 'muy tarde'), '-2 hours'));
    perform pg_temp.cerrar(s, c, '-2 hours', '-1 hour', '{"destino": "casa"}');
    -- Operado en otra parte, sin cirugía registrada: ingresó 06:50, lo capturaron 12:30, ya en una reoperación (12:00).
    c := pg_temp.guardar(s, 'cx reoperación', pg_temp.urgencia(s, jsonb_build_object('estancia_id',
      pg_temp.ingresar(s, 9, 'capturado tarde', '-10 minutes', 'posquirurgico')), '5 hours'));
    perform pg_temp.cerrar(s, c, '5 hours', '6 hours');
    -- Cierres que el jefe anula. Todas entraron 02:00 en la primera guardia; una se corrige a la segunda.
    for i in 1..6 loop
      c := pg_temp.guardar(s, 'cx ' || (array['igual', 'cambió', 'cambió dos', 'antes de entregar', 'otra guardia', 'sigue anulada'])[i],
             pg_temp.urgencia(s, pg_temp.fuera(s, 20 + i, (array['igual', 'cambió', 'cambió dos', 'antes de entregar', 'otra guardia', 'sigue anulada'])[i]), '-5 hours'));
      perform pg_temp.cerrar(s, c, '-5 hours', '-4 hours', '{"destino": "casa"}');
      perform app.fn_anular_cierre(c, 'Prueba de anular');
      if i < 6 then
        perform pg_temp.cerrar(s, c, case i when 5 then '1 hour' else '-5 hours' end::interval, case i when 5 then '2 hours' else '-4 hours' end::interval,
                               case when i in (2, 3) then '{"destino": "casa", "sangrado_ml": 400}' else '{"destino": "casa"}' end::jsonb);
      end if;
      if i = 3 then
        perform app.fn_anular_cierre(c, 'Prueba de anular otra vez');
        perform pg_temp.cerrar(s, c, '-5 hours', '-4 hours', '{"destino": "casa", "sangrado_ml": 600}');
      end if;
    end loop;
  end loop;
end $$;
reset role;

-- La hora en que de verdad se registró cada cosa (en esta transacción todo es del mismo instante) y la sala de una.
set local session_replication_role = replica;
update public.estancias e set creado_en = e.ingreso_en from k where k.id = e.id;
update public.estancias e set creado_en = pg_temp.t(k.s, '5 hours 30 minutes') from k where k.id = e.id and k.nombre = 'capturado tarde';
update public.cirugia_urgencias u set solicitada_en = u.entrada_en from k where k.id = u.cirugia_id;
update public.cirugia_urgencias u set solicitada_en = pg_temp.t(k.s, '5 hours 40 minutes') from k where k.id = u.cirugia_id and k.nombre = 'cx reoperación';
update public.cirugias c set cerrada_en = c.salida_quirofano + interval '10 minutes' from k where k.id = c.id and c.estado = 'realizada';
update public.cirugias c set cerrada_en = pg_temp.hoy(k.s, '3 hours', '0') from k where k.id = c.id and k.nombre = 'cx muy tarde';
-- Se cerraron 03:10, antes de entregar (07:20); se anularon 09:00 y se volvieron a cerrar 10:00. «cambió dos», otra vez al día
-- siguiente. «antes de entregar» se anuló 04:00: la primera la entregó sin cerrar.
update public.cirugia_cierres_anulados x
   set anulado_en = case when x.cierre ->> 'sangrado_ml' = '400' then pg_temp.hoy(k.s, '2 hours', '1 minute')
                         else pg_temp.t(k.s, case k.nombre when 'cx antes de entregar' then '-3 hours' else '2 hours' end::interval) end,
       cierre = x.cierre || jsonb_build_object('cerrada_en', pg_temp.t(k.s, case x.cierre ->> 'sangrado_ml' when '400' then '3 hours' else '-3 hours -50 minutes' end::interval))
  from k where k.id = x.cirugia_id;
update public.cirugias c set cerrada_en = case c.sangrado_ml when 600 then pg_temp.hoy(k.s, '3 hours', '0') else pg_temp.t(k.s, '3 hours') end
  from k where k.id = c.id and c.estado = 'realizada' and exists (select from public.cirugia_cierres_anulados x where x.cirugia_id = c.id);
-- La unidad de quirófano y su sala, para la primera de «dos».
insert into public.salas (id, unidad_id, servicio_id, nombre)
select pg_temp.u('9' || right(v.id::text, 1)), v.unidad_id, v.id, 'Sala de prueba ' || right(v.id::text, 1)
  from public.servicios v where v.id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, inicio, fin, cirugia_id, estado)
select c.unidad_id, c.servicio_id, c.servicio_id, pg_temp.u('9' || right(c.servicio_id::text, 1)), pg_temp.dia(k.s), c.entrada_quirofano,
       c.salida_quirofano, c.id, 'propuesta'
  from k join public.cirugias c on c.id = k.id where k.nombre = 'cx primera 1';
-- La primera guardia entregó a las 07:20; «cruza» y «cruza fuera» se cerraron 08:10.
insert into public.guardias (unidad_id, servicio_id, nombre)
select v.unidad_id, v.id, n from public.servicios v, unnest(array['P', 'Q']) n where v.id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into public.guardia_rotaciones (unidad_id, servicio_id, desde, ancla, orden)
select v.unidad_id, v.id, pg_temp.dia(s) - 30, pg_temp.dia(s) - 1, array(select g.id from public.guardias g where g.servicio_id = v.id order by g.nombre)
  from unnest(array['b1', 'b2']) s join public.servicios v on v.id = pg_temp.u(s);
insert into public.entregas_guardia (id, unidad_id, servicio_id, clave_idempotencia, guardia_desde, pacientes, entregada_en, relevo,
                                     guardia_entrega_id, guardia_recibe_id)
select pg_temp.u('8' || right(s, 1)), v.unidad_id, v.id, gen_random_uuid(), pg_temp.t(s, '-24 hours'), 3, pg_temp.t(s, '20 minutes'), pg_temp.dia(s),
       (select id from public.guardias where servicio_id = v.id and nombre = 'P'), (select id from public.guardias where servicio_id = v.id and nombre = 'Q')
  from unnest(array['b1', 'b2']) s join public.servicios v on v.id = pg_temp.u(s)
union all
-- La segunda entregó hoy a las 07:20 o, si todavía no son, hace dos minutos.
select pg_temp.u('7' || right(s, 1)), v.unidad_id, v.id, gen_random_uuid(), pg_temp.t(s, '0'), 3, pg_temp.hoy(s, '20 minutes', '2 minutes'), pg_temp.dia(s) + 1,
       (select id from public.guardias where servicio_id = v.id and nombre = 'Q'), (select id from public.guardias where servicio_id = v.id and nombre = 'P')
  from unnest(array['b1', 'b2']) s join public.servicios v on v.id = pg_temp.u(s);
set local session_replication_role = origin;
-- Con cualquier reloj: nada de lo registrado hasta aquí es del futuro.
do $$
begin
  assert not exists (select from k join public.cirugias c on c.id = k.id where greatest(c.cerrada_en, c.salida_quirofano) > now())
     and not exists (select from k join public.cirugia_cierres_anulados x on x.cirugia_id = k.id where x.anulado_en > now())
     and not exists (select from public.entregas_guardia e where e.servicio_id in (pg_temp.u('b1'), pg_temp.u('b2')) and e.entregada_en > now()), 'del futuro';
end $$;

create or replace function pg_temp.comprobar(s text) returns void
language plpgsql as $$
declare f jsonb; caso text; i integer := 0;
begin
  -- Las dos, cada una con lo suyo, en orden de entrada; un solo renglón y la última en «cirugia_guardia».
  foreach caso in array array['dos', 'dos grave'] loop
    i := i + 1;
    f := pg_temp.tarjeta(1, s, caso);
    assert jsonb_path_query_array(f, '$.cirugias_guardia[*].cirugia_id') = to_jsonb(array[pg_temp.k(s, 'cx primera ' || i), pg_temp.k(s, 'cx segunda ' || i)]), f ->> 'cirugias_guardia';
    assert (f #>> '{cirugias_guardia,0,entrada_quirofano}')::timestamptz = pg_temp.t(s, '2 hours')
       and (f #>> '{cirugias_guardia,1,entrada_quirofano}')::timestamptz = pg_temp.t(s, '9 hours')
       and (f #>> '{cirugias_guardia,1,salida_quirofano}')::timestamptz = pg_temp.t(s, '10 hours'), f ->> 'cirugias_guardia';
    assert f #> '{cirugias_guardia,0,sangrado_ml}' = '50' and f #> '{cirugias_guardia,1,sangrado_ml}' = '90';
    assert f #> '{cirugias_guardia,0,complicaciones}' = 'false' and f #>> '{cirugias_guardia,1,complicaciones_texto}' = 'Sangrado del trayecto';
    assert f #>> '{cirugias_guardia,0,procedimiento}' = 'Lavado y fijación externa de tibia'
       and f #>> '{cirugias_guardia,0,cirujano}' = 'Dra. Base Ficticia ' || case right(s, 1) when '1' then 'A' else 'B' end;
    assert f #>> '{cirugia_guardia,cirugia_id}' = pg_temp.k(s, 'cx segunda ' || i)::text
       and (select array_agg(x order by x) from jsonb_object_keys(f -> 'cirugia_guardia') x)
         = array['cirugia_id', 'cirujano', 'fue_la_planeada', 'paciente_estable', 'procedimiento', 'procedimiento_cie9', 'sangrado_ml'], f ->> 'cirugia_guardia';
    assert pg_temp.tarjeta(0, s, caso) is null and pg_temp.aparte(1, caso) = '[]';
  end loop;
  assert pg_temp.tarjeta(1, s, 'dos') #>> '{cirugias_guardia,0,sala}' = 'Sala de prueba ' || right(s, 1)
     and pg_temp.tarjeta(1, s, 'dos') #> '{cirugias_guardia,1,sala}' = 'null';
  assert pg_temp.tarjeta(1, s, 'dos grave') -> 'tambien' ? 'posoperados';
  -- Quien no se internó: aparte, con los datos de su cirugía, y sin decir otra guardia.
  f := pg_temp.aparte(1, 'casa');
  assert jsonb_array_length(f) = 1 and f #>> '{0,cirugia_id}' = pg_temp.k(s, 'cx casa')::text and f #> '{0,guardia}' = 'null'
     and f #>> '{0,procedimiento}' = 'Lavado y fijación externa de tibia' and f #>> '{0,cirujano}' like 'Dra. Base%'
     and (f #>> '{0,entrada_quirofano}')::timestamptz = pg_temp.t(s, '4 hours') and f #> '{0,sangrado_ml}' = '50' and f #> '{0,cama}' = 'null', f::text;
  f := pg_temp.aparte(1, 'sin internar');
  assert jsonb_array_length(f) = 1 and f #> '{0,sin_cerrar}' = 'true' and (f #>> '{0,entrada_quirofano}')::timestamptz = pg_temp.t(s, '6 hours'), f::text;
  assert pg_temp.aparte(0, 'casa') = '[]' and pg_temp.aparte(2, 'casa') = '[]';
  -- La que no se ligó sale en la tarjeta de su paciente, y ahí nada más.
  assert (select estancia_id is null from public.cirugias where id = pg_temp.k(s, 'cx suelta')), 'nunca se ligó';
  f := pg_temp.tarjeta(1, s, 'suelta');
  assert jsonb_path_query_array(f, '$.cirugias_guardia[*].cirugia_id') = to_jsonb(array[pg_temp.k(s, 'cx suelta')]) and pg_temp.aparte(1, 'suelta') = '[]', f::text;
  -- Entró antes de las 07:00 y se cerró cuando su guardia ya había entregado: la siguiente la enseña y dice de quién es.
  foreach caso in array array['cruza', 'cruza fuera'] loop
    f := pg_temp.aparte(1, caso);
    assert jsonb_array_length(f) = 1 and f #> '{0,guardia}' = jsonb_build_object('dia', pg_temp.dia(s) - 1, 'nombre', 'P')
       and f #> '{0,sangrado_ml}' = '50', format('%s %s: %s', s, caso, f);
    assert pg_temp.k(s, 'cx ' || caso) = any (pg_temp.ensena(0)) and not pg_temp.k(s, 'cx ' || caso) = any (pg_temp.ensena(1)), 'cuenta en la suya';
  end loop;
  -- Dos guardias después: entró 05:00, nadie la cerró en la siguiente y se cerró cuando esa ya había entregado.
  assert (pg_temp.aparte(2, 'muy tarde') #>> '{0,cirugia_id}')::uuid = pg_temp.k(s, 'cx muy tarde')
     and pg_temp.aparte(2, 'muy tarde') #> '{0,guardia}' = jsonb_build_object('dia', pg_temp.dia(s) - 1, 'nombre', 'P'), pg_temp.aparte(2, 'muy tarde')::text;
  foreach caso in array array['cruza', 'cruza fuera', 'casa', 'dos'] loop
    assert pg_temp.aparte(2, caso) = '[]', 'lo que ya dijo la entrega de en medio no se repite';
  end loop;
  assert pg_temp.aparte(1, 'cruza y otra') = '[]' and jsonb_array_length(pg_temp.tarjeta(1, s, 'cruza y otra') -> 'cirugias_guardia') = 1
     and jsonb_array_length(pg_temp.tarjeta(0, s, 'cruza y otra') -> 'cirugias_guardia') = 1, 'cerrada antes de entregar: ya se dijo';
  -- Ya entregada, se anula su cierre y se cierra otra vez: igual, no sale; con algo distinto, una vez por cambio y como corregida.
  assert pg_temp.aparte(1, 'igual') = '[]' and pg_temp.aparte(2, 'igual') = '[]', 'igual';
  f := pg_temp.aparte(1, 'cambió');
  assert jsonb_array_length(f) = 1 and f #> '{0,corregida}' = 'true' and f #> '{0,sangrado_ml}' = '400'
     and f #> '{0,guardia}' = jsonb_build_object('dia', pg_temp.dia(s) - 1, 'nombre', 'P') and pg_temp.aparte(2, 'cambió') = '[]', f::text;
  assert jsonb_array_length(pg_temp.aparte(1, 'cambió dos')) = 1 and jsonb_array_length(pg_temp.aparte(2, 'cambió dos')) = 1
     and pg_temp.aparte(2, 'cambió dos') #> '{0,corregida}' = 'true' and pg_temp.aparte(2, 'cambió dos') #> '{0,sangrado_ml}' = '600', 'dos cambios';
  -- La que se entregó sin cerrar no se corrige: apenas se cierra. La que sigue anulada es «por operar» en su guardia y no sale otra vez.
  assert jsonb_array_length(pg_temp.aparte(1, 'antes de entregar')) = 1 and pg_temp.aparte(1, 'antes de entregar') #> '{0,corregida}' = 'false'
     and pg_temp.aparte(2, 'antes de entregar') = '[]', 'antes de entregar';
  assert pg_temp.aparte(1, 'sigue anulada') = '[]' and pg_temp.aparte(2, 'sigue anulada') = '[]'
     and pg_temp.aparte(0, 'sigue anulada') #> '{0,sin_cerrar}' = 'true', 'sigue anulada';
  -- Se corrigió a qué hora entró y ahora es de la segunda: sale como suya, y como corregida.
  f := pg_temp.aparte(1, 'otra guardia');
  assert jsonb_array_length(f) = 1 and f #> '{0,corregida}' = 'true' and f #> '{0,guardia}' = 'null' and pg_temp.aparte(2, 'otra guardia') = '[]', f::text;
  assert pg_temp.aparte(1, 'casa') #> '{0,corregida}' = 'false' and pg_temp.aparte(1, 'cruza') #> '{0,corregida}' = 'false';
  -- Capturado tarde: operado en la primera, por su ingreso, y en la segunda por su reoperación.
  assert (pg_temp.sale(0, s, 'capturado tarde'), pg_temp.sale(1, s, 'capturado tarde')) = ('ingresos,posoperados', 'posoperados'),
    format('%s y %s', pg_temp.sale(0, s, 'capturado tarde'), pg_temp.sale(1, s, 'capturado tarde'));
  -- La cuenta que enseña es la de «Cómo va la guardia».
  for r in 0..1 loop
    f := app.cirugias_de_la_guardia(pg_temp.dia(s) - 1 + r);
    assert cardinality(pg_temp.ensena(r)) = (pg_temp.entrega(r) #>> '{cirugias,total}')::integer, 'la cuenta es la de lo que enseña';
    assert pg_temp.entrega(r) -> 'cirugias' = f - array['lista', 'programadas', 'suspendidas'], f ->> 'total';
    -- La urgencia abierta es «por operar» en las tres, nunca realizada, y sigue saliendo.
    assert r = 0 or (f #>> '{por_operar}')::integer = 1 and (f ->> 'realizadas')::integer = (f ->> 'total')::integer - 1
       and pg_temp.k(s, 'cx abierta') = any (pg_temp.ensena(1)), 'la abierta';
  end loop;
end $$;
grant execute on function pg_temp.comprobar(text) to public;
do $$
declare s text; quien integer;
begin
  -- Si nadie de la anterior entregó y ya no puede, TODO lo suyo pasa a la siguiente, también lo que cerró antes de sus
  -- 07:00; si la dio por entregada el jefe, igual. Mientras todavía pueda entregarla, la enseña ella.
  foreach s in array array['b1', 'b2'] loop
    perform pg_temp.cuenta(pg_temp.u('f' || right(s, 1)));
    perform set_config('role', 'authenticated', true);
    perform pg_temp.comprobar(s);
    perform set_config('role', 'postgres', true);
    set local session_replication_role = replica;
    update public.entregas_guardia set cierre = 'jefe', entregada_en = pg_temp.t(s, '3 hours') where id = pg_temp.u('8' || right(s, 1));
    perform set_config('role', 'authenticated', true);
    assert jsonb_array_length(pg_temp.aparte(1, 'cruza')) = 1 and jsonb_array_length(pg_temp.aparte(1, 'cruza y otra')) = 1
       and pg_temp.aparte(1, 'cruza y otra') #> '{0,guardia}' = jsonb_build_object('dia', pg_temp.dia(s) - 1, 'nombre', 'P'), 'dada por entregada';
    perform set_config('role', 'postgres', true);
    delete from public.entregas_guardia where id = pg_temp.u('8' || right(s, 1));
    perform set_config('role', 'authenticated', true);
    -- Si la segunda entregó antes de las 07:00, la primera todavía podía: entonces no las trae ella, sino la siguiente.
    quien := case when pg_temp.hoy(s, '20 minutes', '2 minutes') < pg_temp.t(s, '24 hours') then 2 else 1 end;
    assert jsonb_array_length(pg_temp.aparte(quien, 'cruza')) = 1 and jsonb_array_length(pg_temp.aparte(quien, 'cruza y otra')) = 1
       and pg_temp.aparte(3 - quien, 'cruza') = '[]' and pg_temp.aparte(3 - quien, 'cruza y otra') = '[]', 'no entregada';
    perform set_config('role', 'postgres', true);
    -- La misma cirugía, un día después: su guardia todavía puede entregar.
    delete from public.entregas_guardia where id = pg_temp.u('7' || right(s, 1));
    update public.cirugias set entrada_quirofano = entrada_quirofano + interval '1 day', salida_quirofano = least(salida_quirofano + interval '1 day', now()), cerrada_en = now() where id = pg_temp.k(s, 'cx cruza');
    perform set_config('role', 'authenticated', true);
    assert pg_temp.k(s, 'cx cruza') = any (pg_temp.ensena(1)) and pg_temp.aparte(2, 'cruza') = '[]', 'la enseña ella';
    perform set_config('role', 'postgres', true);
    update public.cirugias set entrada_quirofano = entrada_quirofano - interval '1 day', salida_quirofano = pg_temp.t(s, '1 hour') where id = pg_temp.k(s, 'cx cruza');
    set local session_replication_role = origin;
  end loop;
end $$;
-- C no ve nada de A; A, nada de B; y sin sesión o desde quirófano, nada.
set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f3'));
  for r in 0..2 loop
    assert pg_temp.entrega(r)::text not like '%Ficticio%' and pg_temp.entrega(r) #> '{cirugias,total}' = '0', 'otro servicio del mismo hospital';
  end loop;
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert not pg_temp.ensena(1) && array(select id from k where s = 'b2') and pg_temp.entrega(1)::text not like '%Ficticia B%', 'el otro hospital';
  perform pg_temp.cuenta(null);
  assert pg_temp.entrega(1) -> 'cirugias_aparte' = '[]';
  assert not exists (select from app.cirugias_de_la_entrega(current_date));
end $$;
reset role;
do $$
declare f text;
begin
  foreach f in array array['app.entrega_de_guardia()', 'app.entrega_de_guardia_en(date)', 'app.cirugias_de_la_entrega(date)', 'app.vigilar_del_corte(date)',
                           'app.entrega_por_recibir()', 'app.datos_por_recibir()', 'app.inicio_del_dia_de_guardia(date)'] loop
    assert has_function_privilege('authenticated', f, 'EXECUTE') and not has_function_privilege('anon', f, 'EXECUTE'), f;
  end loop;
  foreach f in array array['app.relevo_por_recibir(uuid, uuid, timestamptz)', 'app.estado_por_recibir(uuid, uuid, timestamptz)'] loop
    assert not has_function_privilege('authenticated', f, 'EXECUTE') and not has_function_privilege('anon', f, 'EXECUTE'), f;
  end loop;
end $$;

-- ── 2. Muchas a la vez: las tres cuentas son la misma ───────────────────────────────────────────────
-- Cuatro maneras de estar en el censo: 1 y 2, la primera y la segunda cirugía de un mismo paciente internado; 3, sin
-- internarse; 4, internado pero sin ligar. En las tres guardias: la de antier, la de ayer y la de hoy.
create temp table muchas as
select s, n, clase, forma, gen_random_uuid() as id,
       pg_temp.t(s, o + case forma when 2 then interval '40 minutes' else interval '0' end) as hora,
       pg_temp.t(s, o) + case n % 4 when 0 then '-90 minutes' when 1 then '0' when 2 then '45 minutes' else '10 hours' end::interval as otra,
       md5('pac' || s || clase || o || case forma when 2 then 1 else forma end)::uuid as pac,
       md5('est' || s || clase || o || case forma when 2 then 1 else forma end)::uuid as est
  from (select s, clase, forma, o, row_number() over (partition by s order by clase, forma, o)::int as n
          from unnest(array['b1', 'b2']) s, generate_series(1, 12) clase, generate_series(1, 4) forma,
               unnest(array['-20 hours', '-30 minutes', '-1 second', '0', '30 minutes', '5 hours', '23 hours', '24 hours', '26 hours',
                            '40 hours']::interval[]) o) x;
-- clase: 1 realizada con entrada; 2 urgencia cerrada con otra entrada; 3 urgencia abierta; 4 suspendida; 5 suspendida y
-- reprogramada; 6 suspendida, reprogramada y operada; 7 realizada solo con salida; 8 programada con lugar en quirófano;
-- 9 programada por su fecha; 10 urgencia cerrada solo con salida; 11 cancelada; 12 realizada sin ninguna hora.
set local session_replication_role = replica;
insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo, sexo)
select m.pac, v.unidad_id, v.id, '16' || right(m.s, 1) || lpad(min(m.n)::text, 7, '0'), '1M1980OR', 'Ficticio ' || min(m.n), 'M'
  from muchas m join public.servicios v on v.id = pg_temp.u(m.s) group by m.pac, v.unidad_id, v.id, m.s;
insert into public.estancias (id, unidad_id, servicio_id, paciente_id, clave_idempotencia, via_ingreso, ingreso_en, creado_en, edad_al_ingreso,
                              diagnostico_cie10, diagnostico_texto, requiere_protocolo, estado, estado_manual, estado_motivo, ingresado_por, grave, grave_motivo, grave_desde)
select m.est, v.unidad_id, v.id, m.pac, gen_random_uuid(), 'urgencias', min(m.hora) - interval '48 hours', min(m.hora) - interval '48 hours', 46,
       'T14.2', 'Fractura de prueba', false, 'en_evolucion', true, 'Vigilancia posquirúrgica', pg_temp.u('e' || right(m.s, 1)),
       min(m.n) % 5 = 0, case when min(m.n) % 5 = 0 then 'Choque' end, case when min(m.n) % 5 = 0 then now() end
  from muchas m join public.servicios v on v.id = pg_temp.u(m.s) where forma <> 3 group by m.est, v.unidad_id, v.id, m.pac, m.s;
insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, estancia_id, origen, estado, procedimiento_planeado_texto,
                             entrada_quirofano, salida_quirofano, cerrada_en)
select m.id, v.unidad_id, v.id, m.pac, case when forma < 3 then m.est end,
       case when clase in (1, 7, 8, 9, 12) or clase = 4 and forma = 4 then 'externa' else 'urgencia' end::public.origen_cirugia,
       case when clase in (1, 2, 6, 7, 10, 12) then 'realizada' when clase in (3, 5, 8, 9) then 'programada'
            when clase = 4 then 'suspendida' else 'cancelada' end::public.estado_cirugia,
       'Osteosíntesis de prueba',
       case clase when 1 then hora when 2 then otra when 6 then otra end,
       case clase when 1 then hora when 2 then otra when 6 then otra when 7 then hora - interval '40 minutes' when 10 then otra end + interval '40 minutes',
       case when clase in (1, 2, 6, 7, 10, 12) then greatest(hora, otra) + interval '2 hours' end
  from muchas m join public.servicios v on v.id = pg_temp.u(m.s);
insert into public.cirugia_urgencias (unidad_id, servicio_id, cirugia_id, motivo, entrada_en, guardia, solicitada_por, solicitada_en, folio_texto, clave_idempotencia)
select v.unidad_id, v.id, m.id, 'fractura_expuesta', m.hora, app.dia_de_guardia_de(v.id, m.hora), pg_temp.u('e' || right(m.s, 1)), m.hora, 'UR-000000-' || m.n, gen_random_uuid()
  from muchas m join public.servicios v on v.id = pg_temp.u(m.s) where clase in (2, 3, 4, 5, 6, 10, 11) and not (clase = 4 and forma = 4);
-- 1529: solo cuenta la programada, en la guardia del lugar que tenía. La urgencia suspendida no sale en la cuenta.
insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, inicio, fin, cirugia_id, estado, liberada_en, liberada_motivo)
select v.unidad_id, v.id, v.id, pg_temp.u('9' || right(m.s, 1)), pg_temp.dia(m.s), m.hora, m.hora + interval '1 hour', m.id, 'propuesta', m.hora + interval '10 minutes', 'suspendida'
  from muchas m join public.servicios v on v.id = pg_temp.u(m.s) where clase = 4 and forma = 4;
insert into public.cirugia_suspensiones (unidad_id, servicio_id, cirugia_id, programacion_id, cuenta_en_estadistica, tipo, grupo, causa, registrada_por, registrada_en, via, resuelta_en)
select v.unidad_id, v.id, m.id, (select p.id from public.programaciones_quirofano p where p.cirugia_id = m.id), clase = 4 and forma = 4, 'suspendida', app.causa_grupo('falta_personal'), 'falta_personal', pg_temp.u('e' || right(m.s, 1)),
       m.hora + interval '10 minutes', 'mano', case when clase <> 4 then m.hora + interval '15 minutes' end
  from muchas m join public.servicios v on v.id = pg_temp.u(m.s) where clase in (4, 5, 6);
-- Con lugar: las programadas, las suspendidas que se reprogramaron y una parte de las realizadas y de las abiertas.
insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, inicio, fin, cirugia_id, estado)
select v.unidad_id, v.id, v.id, pg_temp.u('9' || right(m.s, 1)), pg_temp.dia(m.s), i, i + interval '300 milliseconds', m.id, 'propuesta'
  from muchas m join public.servicios v on v.id = pg_temp.u(m.s)
 cross join lateral (select m.otra + m.n * interval '1500 milliseconds' as i) l
 where clase in (5, 8) or (clase in (1, 2, 3) and n % 3 = 0);
insert into public.cirugia_preparacion (cirugia_id, unidad_id, servicio_id, estancia_id, fecha_cirugia)
select m.id, v.unidad_id, v.id, m.est, app.dia_de_guardia_de(v.id, m.hora) from muchas m join public.servicios v on v.id = pg_temp.u(m.s) where clase in (8, 9) and forma <> 3;
set local session_replication_role = origin;
grant select on muchas to authenticated;
-- Lo que lee el tablero del jefe: app.hoy_en_el_piso() para hoy, y su guardia anterior.
set local role authenticated;
do $$
#variable_conflict use_variable
declare s text; entrega uuid[]; va jsonb; entraron uuid[]; antes uuid[]; total integer; dif text; hoy jsonb; tablero jsonb;
begin
  foreach s in array array['b1', 'b2'] loop
    perform pg_temp.cuenta(pg_temp.u('f' || right(s, 1)));
    antes := '{}'; total := 0; hoy := app.hoy_en_el_piso();
    for r in 0..2 loop
      entrega := pg_temp.ensena(r);
      va := app.cirugias_de_la_guardia(pg_temp.dia(s) - 1 + r);
      -- Lo que ya entró: lo realizado y la urgencia sin cerrar (clase 3). La realizada sin ninguna hora, fuera (clase 12).
      select coalesce(array_agg((c ->> 'cirugia_id')::uuid), '{}') into entraron
        from jsonb_array_elements(va -> 'lista') c left join muchas m on m.id = (c ->> 'cirugia_id')::uuid
       where m.clase is distinct from 12 and (c ->> 'estado' = 'realizada' or (c ->> 'estado' = 'programada' and coalesce(m.clase, 3) = 3));
      select string_agg(format('clase %s, forma %s, %s → %s', m.clase, m.forma, m.hora, m.otra), E'\n') into dif
        from muchas m where (m.id = any (entrega)) <> (m.id = any (entraron));
      assert dif is null, format(E'%s, entrega %s: no coincide con «Cómo va la guardia»\n%s', s, r + 1, dif);
      assert cardinality(entrega) = cardinality(entraron) and pg_temp.entrega(r) -> 'cirugias' = va - array['lista', 'programadas', 'suspendidas'];
      assert cardinality(entrega) = (select count(distinct y) from unnest(entrega) y) and not entrega && antes, 'una sola vez';
      -- «Cirugías hoy»: las mismas, con las suspendidas aparte.
      tablero := case r when 1 then hoy #> '{guardia_anterior,cirugias}' when 2 then hoy -> 'cirugias_hoy' end;
      if r > 0 then
        assert (tablero ->> 'realizadas')::integer
             = (select count(*) from jsonb_array_elements(va -> 'lista') c left join muchas m on m.id = (c ->> 'cirugia_id')::uuid
                 where c ->> 'estado' = 'realizada' and (m.clase = 12 or (c ->> 'cirugia_id')::uuid = any (entrega))), 'las realizadas';
        assert (tablero ->> 'total')::integer = (tablero ->> 'realizadas')::integer + (tablero ->> 'por_operar')::integer
           and jsonb_array_length(tablero -> 'lista') = (tablero ->> 'total')::integer + (tablero ->> 'suspendidas')::integer
           and (tablero ->> 'suspendidas')::integer > 0, tablero ->> 'total';
      end if;
      -- Aparte y con su guardia, solo de antes, y ninguna que ya salga como de esta.
      select string_agg(p ->> 'cirugia_id', ', ') into dif from jsonb_array_elements(pg_temp.entrega(r) -> 'cirugias_aparte') p
       where p ->> 'guardia' is not null and ((p ->> 'cirugia_id')::uuid = any (entrega) or (p #>> '{guardia,dia}')::date > pg_temp.dia(s) - 2 + r);
      assert dif is null, dif;
      antes := antes || entrega; total := total + cardinality(entrega);
    end loop;
    assert total > 180, format('la siembra cubre: %s', total);
    assert exists (select from muchas m where m.s = s and m.forma = 2 and m.id = any (antes)) and exists (select from muchas m where m.s = s and m.forma = 3 and m.id = any (antes));
  end loop;
end $$;

rollback;
