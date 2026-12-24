-- Pruebas de 1303 (Piso: la lista de pendientes dice lo mismo que la tarjeta). Lo que la lista recibe para
-- armar el mismo texto que la tarjeta del paciente (censo + solicitudes + hilos):
--   1. Los mismos pendientes abiertos y los mismos datos. 2. «solicitud_contestada»: igual que si la tarjeta
--   ya no tiene solicitud vigente, en cada vuelta de la valoración. 3. Las fases del hilo son las que la app conoce.
--   4. Prioritarios (todos y del jefe), asignados y más antiguos traen de cada pendiente lo mismo que la tarjeta: datos,
--   solicitud vigente y nodo del hilo; también series y reabiertos. 5. Una entrega ya guardada no cambia.
-- Dos unidades: A (a1/b1): jefa e1, residentes c1 y c2; B (a2/b2), la vecina: residente c8. Todo inventado.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001303' || n)::uuid $$;
create or replace function pg_temp.como(n text) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.u(n)::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true)
$$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) returning id $$;
create temp table foto (vecina jsonb);
-- Un paciente con su valoración preoperatoria escrita a mano (así sale en las dos lecturas).
create or replace function pg_temp.paciente(n text, nss text) returns void
language plpgsql as $$
begin
  perform pg_temp.guardar(n, (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(),
    p_nombre_completo => 'Paciente ' || n, p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1960OR',
    p_diagnostico_texto => 'Fractura de prueba', p_diagnostico_cie10 => 'T14.2', p_ingreso_en => now() - interval '1 day',
    p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false,
    p_requiere_protocolo => false) ->> 'estancia_id')::uuid);
  perform pg_temp.guardar(n || '_vpo', (app.fn_crear_pendiente(pg_temp.k(n), 'vpo')).id);
end $$;
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 40, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous) select pg_temp.u(x), x like 'd%' from unnest(array['f1', 'd1', 'd2', 'd8']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefa A', pg_temp.u('f1')),
  (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Uno', null),
  (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Dos', null),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Residente Ocho', null);
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'R2'),
  (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), 'R3'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'R2');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado)
  select pg_temp.u('d' || n), p.servicio_id, p.unidad_id, 'personal', p.id, true, false, 'pin', true
    from unnest(array['1', '2', '8']) n join public.personal p on p.id = pg_temp.u('c' || n);
grant execute on all functions in schema pg_temp to public;
grant select, insert on k, foto to authenticated;

-- Lo que compara la app: por cada pendiente abierto, los datos y si hay una solicitud que espere respuesta.
create or replace function pg_temp.lista() returns table (id uuid, datos jsonb, espera boolean)
language sql as $$
  select (x ->> 'id')::uuid, x -> 'datos', x -> 'solicitud' <> 'null' and not (x ->> 'solicitud_contestada')::boolean
    from jsonb_array_elements(app.pendientes_del_servicio() -> 'pedidos') x where x ->> 'estado' = 'abierto'
$$;
create or replace function pg_temp.tarjeta() returns table (id uuid, datos jsonb, espera boolean)
language sql as $$
  select (x ->> 'id')::uuid, x -> 'datos',
         exists (select from jsonb_array_elements(app.solicitudes_de_pendientes()) s where s ->> 'pendiente_id' = x ->> 'id')
    from jsonb_array_elements(app.censo_del_dia() -> 'pacientes') p, jsonb_array_elements(p -> 'pendientes') x
$$;
create or replace function pg_temp.coinciden(cuando text) returns void
language plpgsql as $$
begin
  assert exists (select from pg_temp.lista()), cuando || ': vacía';
  assert not exists ((table l except table t) union all (table t except table l)), cuando;
end $$;
create or replace function pg_temp.fase(n text) returns text
language sql as $$
  select x ->> 'fase' from jsonb_array_elements(app.hilos_de_valoracion() -> 'nodos') x where x ->> 'pendiente_id' = pg_temp.k(n)::text
$$;
create or replace function pg_temp.contestada(n text) returns boolean
language sql as $$
  select (x ->> 'solicitud_contestada')::boolean
    from jsonb_array_elements(app.pendientes_del_servicio() -> 'pedidos') x where x ->> 'id' = pg_temp.k(n)::text
$$;
-- Lo que otra lectura trae de cada pendiente frente a la tarjeta; dice cuál no cuadra.
create or replace function pg_temp.avance(cuando text, lectura jsonb, cuantos int) returns void
language plpgsql as $$
declare
  x jsonb;
  t jsonb := (select jsonb_object_agg(z ->> 'id', z -> 'datos') from jsonb_array_elements(app.censo_del_dia() -> 'pacientes') p,
                     jsonb_array_elements(p -> 'pendientes') z);
  sol jsonb := app.solicitudes_de_pendientes();
  hil jsonb := app.hilos_de_valoracion() -> 'nodos';
begin
  assert jsonb_array_length(lectura) = cuantos, format('%s: %s', cuando, jsonb_array_length(lectura));
  for x in select y from jsonb_array_elements(lectura) y loop
    assert x -> 'datos' = t -> (x ->> 'pendiente_id'), cuando || ' datos: ' || x::text;
    if x ? 'solicitud' then
      assert x -> 'solicitud' = coalesce((select s - array['pendiente_id', 'estancia_id', 'registrada_en']
                                            from jsonb_array_elements(sol) s
                                           where s ->> 'pendiente_id' = x ->> 'pendiente_id'), 'null'::jsonb),
        cuando || ' solicitud: ' || x::text;
      assert x -> 'hilos' = coalesce((select jsonb_agg(h.n order by h.o) from jsonb_array_elements(hil) with ordinality h(n, o)
                                       where h.n ->> 'pendiente_id' = x ->> 'pendiente_id'), '[]'::jsonb), cuando || ' hilo: ' || x::text;
    else
      assert cuando like '%antiguos%', cuando || ': sin solicitud ni hilo';
    end if;
  end loop;
end $$;
-- Todo lo abierto de A, asignado a Residente Uno y prioritario (lo hace la jefa).
create or replace function pg_temp.repartir() returns int
language plpgsql as $$
declare v uuid; n int := 0;
begin
  for v in select p.id from public.pendientes p where p.estado = 'abierto' order by p.creado_en, p.id loop
    if not exists (select from public.pendiente_asignaciones a where a.pendiente_id = v and a.retirada_en is null) then
      perform app.fn_asignar_pendiente(v, pg_temp.u('c1'));
    end if;
    if not exists (select from public.pendiente_prioridades a where a.pendiente_id = v and a.retirada_en is null) then
      perform app.fn_prioridad_marcar(v);
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;
create or replace function pg_temp.revisar(cuando text) returns void
language plpgsql as $$
declare n int;
begin
  perform pg_temp.como('f1');
  n := pg_temp.repartir();
  perform pg_temp.avance(cuando || ' · jefa', app.prioritarios_del_jefe() -> 'activos', n);
  perform pg_temp.avance(cuando || ' · antiguos', app.pendientes_antiguos() -> 'pendientes', n);
  perform pg_temp.como('d1');
  perform pg_temp.avance(cuando || ' · prioritarios', app.prioritarios() -> 'activos', n);
  perform pg_temp.avance(cuando || ' · asignados', app.mis_asignados(), n);
  perform pg_temp.coinciden(cuando);
end $$;
create temp view l as select * from pg_temp.lista();
create temp view t as select * from pg_temp.tarjeta();
grant select on l, t to authenticated;
grant execute on all functions in schema pg_temp to public;

do $$
begin
  assert not has_function_privilege('authenticated', 'app.pendientes_del_servicio_en(timestamptz)', 'EXECUTE')
     and not has_function_privilege('anon', 'app.pendientes_del_servicio_en(timestamptz)', 'EXECUTE')
     and not has_function_privilege('authenticated', 'app.hilos_nodos(uuid[])', 'EXECUTE')
     and not has_function_privilege('authenticated', 'app.con_su_avance(jsonb)', 'EXECUTE');
  -- Una fase nueva en la base sin su texto en la app (FASES_HILO en src/lib/dominio/censo/hilo.ts) rompe aquí.
  assert (select array_agg(distinct m[1] order by m[1])
            from regexp_matches(pg_get_functiondef('app.hilo_fase(public.pendientes)'::regprocedure), 'return ''(\w+)''', 'g') m)
       = array['cerrada', 'espera', 'jefatura', 'no_se_pudo', 'pedir', 'revalorar', 'revisar'], 'fases del hilo';
end $$;

set local role authenticated;
select pg_temp.como('d8');
select pg_temp.paciente('vecino', '9100000098');
select app.fn_pendiente_solicitar(pg_temp.k('vecino_vpo'));
insert into foto select app.pendientes_del_servicio() -> 'pedidos';

-- ── 1. Lo escrito a mano y lo que lleva sus datos ──────────────────────────────
select pg_temp.como('d1');
select pg_temp.paciente('uno', '9100000015');
select app.fn_crear_pendiente(pg_temp.k('uno'), 'curacion', 'Curación de herida cada 24 h', '{"escrito": true}');
select app.fn_crear_pendiente(pg_temp.k('uno'), 'donadores', 'Donadores para el jueves', '{"escrito": true, "paquetes": 2}');
select app.fn_crear_pendiente(pg_temp.k('uno'), 'interconsulta', 'Valorar disnea',
  '{"escrito": true, "servicio": "Neumología", "ambito": "fuera", "formato": "referencia"}');
do $$
begin
  perform pg_temp.revisar('sin pedir');
  assert (select datos ->> 'escrito' = 'true' and datos ->> 'paquetes' = '2' from l where datos ? 'paquetes');
  assert pg_temp.fase('uno_vpo') = 'pedir' and not pg_temp.contestada('uno_vpo');
  -- Una serie (su vuelta de hoy) y uno reabierto con «Deshacer»: siguen siendo lo mismo en todas.
  perform app.fn_serie_crear(pg_temp.k('uno'), 'curacion', 'Curación diaria del talón', '{"escrito": true}', 'diario', 'alta');
  perform app.fn_resolver_pendiente(id, 'Hecho') from l where datos ? 'paquetes';
  perform app.fn_deshacer_pendiente(p.id) from public.pendientes p where p.estado = 'resuelto' and p.tipo = 'donadores';
  assert (select count(*) from l where datos ? 'paquetes') = 1 and (select count(*) from l where datos ? 'serie') = 1,
    (select string_agg(datos::text, ' ') from l);
  perform pg_temp.revisar('serie y reabierto');
end $$;

-- La entrega guarda la lista de este momento.
reset role;
insert into public.entregas_guardia (unidad_id, servicio_id, clave_idempotencia, guardia_desde, pacientes, cierre)
  values (pg_temp.u('a1'), pg_temp.u('b1'), gen_random_uuid(), now(), 1, 'jefe');
create temp table entrega as select pendientes_dejados as j from public.entregas_guardia where servicio_id = pg_temp.u('b1');
do $$ begin assert (select jsonb_array_length(j) from entrega) > 4; end $$;
set local role authenticated;
select pg_temp.como('d1');

-- ── 2. Las vueltas de la valoración ────────────────────────────────────────────
do $$
begin
  perform app.fn_pendiente_solicitar(pg_temp.k('uno_vpo'));
  perform pg_temp.revisar('pedida');
  assert pg_temp.fase('uno_vpo') = 'revisar' and not pg_temp.contestada('uno_vpo');

  -- «No apto»: la solicitud sigue a la vista, pero ya no espera a nadie.
  perform app.fn_valoracion_no_apta(pg_temp.k('uno_vpo'), 'Potasio bajo', 'revalora', null, '[{"que":"otro","texto":"Reponer potasio"}]');
  perform pg_temp.revisar('no apto');
  assert pg_temp.fase('uno_vpo') = 'espera' and pg_temp.contestada('uno_vpo');

  -- Con todo lo pedido, toca pedir la revaloración.
  perform app.fn_resolver_pendiente(d.hijo_id, 'Hecho') from public.valoracion_pedidos d where d.madre_id = pg_temp.k('uno_vpo');
  perform pg_temp.revisar('con todo lo pedido');
  assert pg_temp.fase('uno_vpo') = 'revalorar' and pg_temp.contestada('uno_vpo');

  -- Pedida otra vez: vuelve a esperar.
  perform app.fn_pendiente_solicitar(pg_temp.k('uno_vpo'));
  perform pg_temp.revisar('revaloración pedida');
  assert pg_temp.fase('uno_vpo') = 'revisar' and not pg_temp.contestada('uno_vpo');

  -- Apta: cerrada, con su última solicitud y sin «contestada» (eso es solo de lo abierto).
  perform pg_temp.como('d1');
  perform app.fn_capturar_valoracion(pg_temp.k('uno'), 'vpo', 'apto');
  perform pg_temp.coinciden('apta');
  assert not pg_temp.contestada('uno_vpo');
end $$;
-- Lo que piden las dos valoraciones a la vez es un solo pendiente con dos madres: todas traen las dos.
do $$
declare h uuid;
begin
  perform pg_temp.guardar('dos_vpo', (app.fn_crear_pendiente(pg_temp.k('uno'), 'vpo')).id);
  perform pg_temp.guardar('dos_vpa', (app.fn_crear_pendiente(pg_temp.k('uno'), 'vpa')).id);
  perform app.fn_pendiente_solicitar(pg_temp.k('dos_vpo'));
  perform app.fn_pendiente_solicitar(pg_temp.k('dos_vpa'));
  perform app.fn_valoracion_no_apta(pg_temp.k('dos_vpo'), 'Anemia', 'revalora', null, '[{"que":"laboratorios","texto":"Biometría"}]');
  select d.hijo_id into strict h from public.valoracion_pedidos d where d.madre_id = pg_temp.k('dos_vpo');
  perform app.fn_valoracion_no_apta(pg_temp.k('dos_vpa'), 'Anemia', 'revalora', null,
                                    jsonb_build_array(jsonb_build_object('que', 'existente', 'pendiente', h)));
  assert (select count(*) from jsonb_array_elements(app.hilos_de_valoracion() -> 'nodos') n where n ->> 'pendiente_id' = h::text) = 2;
  perform pg_temp.revisar('compartido');
  assert (select jsonb_array_length(x -> 'hilos') from jsonb_array_elements(app.mis_asignados()) x
           where x ->> 'pendiente_id' = h::text) = 2;
end $$;
-- Quien mira no cambia lo que se lee.
select pg_temp.como('f1');
select pg_temp.coinciden('la jefa');

-- ── La vecina: lo suyo, igual que antes, y nada de A ───────────────────────────
select pg_temp.como('d8');
do $$
begin
  perform pg_temp.coinciden('la vecina');
  assert app.pendientes_del_servicio() -> 'pedidos' = (select vecina from foto), 'la lista de la vecina cambió';
  assert (select bool_and(y ->> 'estancia_id' = pg_temp.k('vecino')::text) from foto, jsonb_array_elements(vecina) y);
  -- Las demás lecturas: nada de A, y lo suyo completo.
  assert app.prioritarios() -> 'activos' = '[]' and app.mis_asignados() = '[]';
  perform pg_temp.avance('la vecina · antiguos', app.pendientes_antiguos() -> 'pendientes', 1);
  assert (select count(*) from jsonb_array_elements(app.hilos_de_valoracion() -> 'nodos')) = 1;
end $$;
reset role;
-- La entrega guardada quedó como estaba, aunque sus pendientes cambiaron.
do $$
begin
  assert (select e.pendientes_dejados = f.j from public.entregas_guardia e, entrega f where e.servicio_id = pg_temp.u('b1'));
end $$;
-- Un id de otra unidad colado en la lista no trae nada (la función es interna: se llama aquí sin la sesión de la app).
select pg_temp.como('d1');
do $$
declare r jsonb := app.con_su_avance(jsonb_build_array(jsonb_build_object('pendiente_id', pg_temp.k('vecino_vpo'))));
begin
  assert r -> 0 -> 'solicitud' = 'null' and r -> 0 -> 'hilos' = '[]', r::text;
end $$;
rollback;
