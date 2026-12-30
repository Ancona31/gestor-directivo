-- Pruebas de 0510: «Iniciar protocolo quirúrgico» y el material de osteosíntesis hasta su formato.
--   · La propuesta: lo que falta, marcado; lo que ya tiene (laboratorios vigentes, valoración apta,
--     estudio hecho), desmarcado con su fecha; lo ya pedido no se vuelve a pedir; material opcional.
--   · Iniciar desde «en evolución» (el infectado que no mejora): nacen los pendientes en «pedir»,
--     VPO y VPA con el hilo vivo, el paciente entra a protocolo y vuelve al tramo prequirúrgico; lo
--     desmarcado queda como omitido. Idempotente por clave. Candado de alta de nuevo.
--   · Volver a pedirlo: solo nace lo que falta, nunca un duplicado. Después de «se va sin operarse».
--   · Deshacer: 10 minutos, quien lo hizo o el jefe; lo ya pedido se queda.
--   · Material de osteosíntesis: imprimir su vale y, después, confirmar que llegó.
-- Dos unidades: la vecina no ve ni toca nada. Sin depender de la hora (el plazo de 10 min se
-- prueba moviendo hacia atrás la hora del inicio).
begin;
\ir lib/computadora_del_piso.sql
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.error_de(consulta text) returns text
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return sqlstate || ': ' || sqlerrm;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
-- Ingresa sin protocolo (manejo médico: «en evolución»), con hipertensión (la regla pide VPO y VPA).
create or replace function pg_temp.ingresar(nombre text, nss text, cama text, protocolo boolean default false)
returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1960OR', p_diagnostico_texto => 'Infección de herida',
    p_diagnostico_cie10 => 'T81.4', p_lado => 'derecho', p_cama => cama, p_ingreso_en => now() - interval '2 days',
    p_comorbilidades => '{hipertension}', p_sin_alergias_conocidas => true, p_anticoagulante => false,
    p_requiere_protocolo => protocolo) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.e(id uuid) returns public.estancias
language sql as $$ select * from public.estancias where id = $1 $$;
create or replace function pg_temp.renglon(propuesta jsonb, t text) returns jsonb
language sql as $$ select x from jsonb_array_elements(propuesta -> 'renglones') x where x ->> 'tipo' = t $$;
create or replace function pg_temp.abiertos(estancia uuid, t text) returns integer
language sql as $$
  select count(*)::integer from public.pendientes where estancia_id = estancia and tipo::text = t and estado = 'abierto'
$$;
create or replace function pg_temp.abierto(estancia uuid, t text) returns uuid
language sql as $$ select id from public.pendientes where estancia_id = estancia and tipo::text = t and estado = 'abierto' $$;
create or replace function pg_temp.sol(p uuid) returns public.pendiente_solicitudes
language sql as $$
  select * from public.pendiente_solicitudes where pendiente_id = p and deshecha_en is null order by creado_en desc limit 1
$$;

-- ── Datos: dos unidades ────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000510a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000510a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000510b1', '00000000-0000-0000-0000-0000000510a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000510b2', '00000000-0000-0000-0000-0000000510a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000510b1', '00000000-0000-0000-0000-0000000510a1', 16, '{}'),
  ('00000000-0000-0000-0000-0000000510b2', '00000000-0000-0000-0000-0000000510a2', 10, '{}');
insert into public.camas (unidad_id, servicio_id, identificador, orden)
  select '00000000-0000-0000-0000-0000000510a1'::uuid, '00000000-0000-0000-0000-0000000510b1'::uuid, (100 + n)::text, n
    from generate_series(1, 16) n
  union all
  select '00000000-0000-0000-0000-0000000510a2'::uuid, '00000000-0000-0000-0000-0000000510b2'::uuid, (200 + n)::text, n
    from generate_series(1, 4) n;
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000510f1', false), ('00000000-0000-0000-0000-0000000510f2', false),
  ('00000000-0000-0000-0000-0000000510d1', true), ('00000000-0000-0000-0000-0000000510d2', true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000510e1', '00000000-0000-0000-0000-0000000510a1',
   '00000000-0000-0000-0000-0000000510b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000510f1'),
  ('00000000-0000-0000-0000-0000000510e2', '00000000-0000-0000-0000-0000000510a2',
   '00000000-0000-0000-0000-0000000510b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000510f2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000510c1', '00000000-0000-0000-0000-0000000510a1', '00000000-0000-0000-0000-0000000510b1', 'residente', 'Residente Prueba Uno'),
  ('00000000-0000-0000-0000-0000000510c2', '00000000-0000-0000-0000-0000000510a1', '00000000-0000-0000-0000-0000000510b1', 'residente', 'Residente Prueba Dos');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000510c1', '00000000-0000-0000-0000-0000000510a1', '00000000-0000-0000-0000-0000000510b1', null, 'R2'),
  ('00000000-0000-0000-0000-0000000510c2', '00000000-0000-0000-0000-0000000510a1', '00000000-0000-0000-0000-0000000510b1', null, 'R3');
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000510b1') as a;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000510d1', null, null)).id;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000510d2', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;

-- ── 0. Estructura ──────────────────────────────────────────────────────────────
do $$
declare t text := 'public.protocolo_inicios'; f text;
begin
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = t::regclass), t;
  assert has_table_privilege('authenticated', t, 'SELECT'), t;
  assert not has_table_privilege('authenticated', t, 'INSERT') and not has_table_privilege('authenticated', t, 'UPDATE')
     and not has_table_privilege('authenticated', t, 'DELETE') and not has_table_privilege('anon', t, 'SELECT'), t;
  assert (select count(*) from information_schema.columns c
           where c.table_schema = 'public' and c.table_name = 'protocolo_inicios'
             and c.column_name in ('unidad_id', 'servicio_id') and c.is_nullable = 'NO') = 2;
  foreach f in array array['app.fn_protocolo_propuesto(uuid)', 'app.fn_iniciar_protocolo(uuid, text[], text, uuid, boolean, jsonb)',
                           'app.fn_deshacer_inicio_protocolo(uuid)'] loop
    assert has_function_privilege('authenticated', f, 'EXECUTE') and not has_function_privilege('anon', f, 'EXECUTE'), f;
  end loop;
  foreach f in array array['app.protocolo_tipos_regla(public.estancias, boolean)', 'app.protocolo_renglones()',
                           'app.protocolo_propuesto_de(public.estancias)', 'app.protocolo_inicio_fijo()'] loop
    assert not has_function_privilege('authenticated', f, 'EXECUTE'), f;
  end loop;
  -- El material de osteosíntesis es una solicitud en dos tiempos con su vale.
  assert app.pendiente_de_solicitud('material_osteosintesis') and app.formatos_de_pendiente('material_osteosintesis') = '{material}';
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000510d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000510c1');

-- ── 1. La propuesta del infectado en evolución ──────────────────────────────────
do $$
declare e uuid; p jsonb;
begin
  e := pg_temp.guardar('a', pg_temp.ingresar('Infectado', '5100000001', '101'));
  assert (pg_temp.e(e)).estado = 'en_evolucion' and not (pg_temp.e(e)).requiere_protocolo, (pg_temp.e(e))::text;
  assert pg_temp.abiertos(e, 'vpo') = 0 and pg_temp.abiertos(e, 'labs_prequirurgicos') = 0;
  -- Ya tiene laboratorios del día (de su manejo médico).
  perform app.fn_capturar_laboratorios(e, 12.5, 12, 250000, null, null, now() - interval '3 hours');
  p := app.fn_protocolo_propuesto(e);
  assert not (p ->> 'en_protocolo')::boolean and p ->> 'estado' = 'en_evolucion' and not (p ->> 'operado')::boolean, p;
  assert pg_temp.renglon(p, 'labs_prequirurgicos') ->> 'estado' = 'ya_tiene'
     and not (pg_temp.renglon(p, 'labs_prequirurgicos') ->> 'marcado')::boolean
     and pg_temp.renglon(p, 'labs_prequirurgicos') ->> 'desde' is not null, p;
  assert pg_temp.renglon(p, 'ecg') ->> 'estado' = 'falta' and (pg_temp.renglon(p, 'ecg') ->> 'marcado')::boolean;
  assert pg_temp.renglon(p, 'rx_torax') ->> 'estado' = 'falta' and (pg_temp.renglon(p, 'rx_lesion') ->> 'marcado')::boolean;
  assert pg_temp.renglon(p, 'vpo') ->> 'estado' = 'falta' and (pg_temp.renglon(p, 'vpa') ->> 'marcado')::boolean, p;
  assert pg_temp.renglon(p, 'material_osteosintesis') ->> 'estado' = 'opcional'
     and not (pg_temp.renglon(p, 'material_osteosintesis') ->> 'marcado')::boolean;
  assert pg_temp.renglon(p, 'tomar_tsh') is null, 'TSH solo para el tiroideo';
  -- Renglón desconocido, paciente inexistente.
  assert pg_temp.error_de(format($q$select app.fn_iniciar_protocolo(%L, '{cafe}')$q$, e)) like '22023:%';
  assert pg_temp.error_de(format($q$select app.fn_protocolo_propuesto(%L)$q$, gen_random_uuid())) like 'P0002:%';
end $$;

-- ── 2. Iniciar: desmarca la radiografía de la lesión ─────────────────────────────
do $$
declare e uuid := pg_temp.k('a'); r jsonb; r2 jsonb; i public.protocolo_inicios; vpo public.pendientes;
begin
  r := app.fn_iniciar_protocolo(e, '{ecg,rx_torax,vpo,vpa}', null, '00000000-0000-0000-0000-0000000510aa');
  assert not (r ->> 'repetido')::boolean and jsonb_array_length(r -> 'creados') = 4, r;
  assert r -> 'omitidos' = '["rx_lesion"]'::jsonb and r -> 'pedidos' = '["ecg", "rx_torax", "vpo", "vpa"]'::jsonb, r;
  perform pg_temp.guardar('a_inicio', (r ->> 'inicio_id')::uuid);
  assert (pg_temp.e(e)).requiere_protocolo and (pg_temp.e(e)).estado = 'recien_ingresado'
     and not (pg_temp.e(e)).estado_manual and (pg_temp.e(e)).estado_motivo is null, (pg_temp.e(e))::text;
  assert r ->> 'estado' = 'recien_ingresado';
  -- Nacen en su primer tiempo («pedir»: sin solicitud) y nadie duplica nada.
  assert pg_temp.abiertos(e, 'ecg') = 1 and pg_temp.abiertos(e, 'rx_torax') = 1 and pg_temp.abiertos(e, 'vpo') = 1
     and pg_temp.abiertos(e, 'vpa') = 1 and pg_temp.abiertos(e, 'rx_lesion') = 0
     and pg_temp.abiertos(e, 'labs_prequirurgicos') = 0;
  assert (pg_temp.sol(pg_temp.abierto(e, 'ecg'))).id is null;
  select * into vpo from public.pendientes where id = pg_temp.abierto(e, 'vpo');
  assert vpo.datos ->> 'protocolo_inicio' = r ->> 'inicio_id' and vpo.creado_por = '00000000-0000-0000-0000-0000000510c1'
     and not vpo.del_jefe, vpo::text;
  -- La VPO entra al hilo vivo (pelota con nosotros: falta pedirla).
  assert exists (select from public.valoracion_pelotas x where x.madre_id = vpo.id and x.hasta is null);
  select * into i from public.protocolo_inicios where id = (r ->> 'inicio_id')::uuid;
  assert i.estado_previo = 'en_evolucion' and not i.requeria_protocolo and i.omitidos = '{rx_lesion}'
     and i.iniciado_por = '00000000-0000-0000-0000-0000000510c1', i::text;
  -- Misma clave: la misma respuesta, nada nuevo.
  r2 := app.fn_iniciar_protocolo(e, '{ecg,rx_torax,vpo,vpa}', null, '00000000-0000-0000-0000-0000000510aa');
  assert (r2 ->> 'repetido')::boolean and r2 ->> 'inicio_id' = r ->> 'inicio_id', r2;
  assert (select count(*) from public.protocolo_inicios where estancia_id = e) = 1;
  -- La propuesta ahora dice «ya pedido».
  assert pg_temp.renglon(app.fn_protocolo_propuesto(e), 'ecg') ->> 'estado' = 'abierto';
  -- Candado de alta: con el protocolo abierto no se da de alta.
  assert pg_temp.error_de(format($q$select app.fn_cambiar_estado(%L, 'alta_demorada', 'Papeleo')$q$, e))
    like 'P0001:%protocolo prequirúrgico abierto%';
  -- Sin escritura directa.
  assert pg_temp.error_de(format($q$update public.protocolo_inicios set omitidos = '{}' where id = %L$q$, i.id))
    like '42501:%';
end $$;

-- ── 3. Volver a pedirlo: solo lo que falta ───────────────────────────────────────
do $$
declare e uuid := pg_temp.k('a'); r jsonb;
begin
  r := app.fn_iniciar_protocolo(e, '{labs_prequirurgicos,ecg,rx_torax,rx_lesion,vpo,vpa}');
  assert r -> 'pedidos' = '["labs_prequirurgicos", "rx_lesion"]'::jsonb, r;
  assert pg_temp.abiertos(e, 'ecg') = 1 and pg_temp.abiertos(e, 'vpo') = 1 and pg_temp.abiertos(e, 'rx_lesion') = 1
     and pg_temp.abiertos(e, 'labs_prequirurgicos') = 1;
  -- Una vez más: ya todo está pedido, no nace nada.
  r := app.fn_iniciar_protocolo(e, '{labs_prequirurgicos,ecg,rx_torax,rx_lesion,vpo,vpa}');
  assert r -> 'creados' = '[]'::jsonb and r -> 'pedidos' = '[]'::jsonb, r;
end $$;

-- ── 4. Valoración vigente apta: se vuelve a pedir como revaloración ──────────────
do $$
declare e uuid; p jsonb; r jsonb; m public.pendientes;
begin
  e := pg_temp.guardar('b', pg_temp.ingresar('Valorado', '5100000002', '102'));
  perform app.fn_capturar_valoracion(e, 'vpo', 'apto');
  p := app.fn_protocolo_propuesto(e);
  assert pg_temp.renglon(p, 'vpo') ->> 'estado' = 'ya_tiene' and not (pg_temp.renglon(p, 'vpo') ->> 'marcado')::boolean
     and pg_temp.renglon(p, 'vpo') #>> '{detalle,resultado}' = 'apto', p;
  -- El residente la vuelve a marcar.
  r := app.fn_iniciar_protocolo(e, '{vpo}');
  select * into m from public.pendientes where id = pg_temp.abierto(e, 'vpo');
  assert m.datos ? 'revaloracion' and m.datos #>> '{revaloracion,motivo}' = 'Se inició el protocolo quirúrgico'
     and m.datos #>> '{revaloracion,resultado_previo}' = 'apto', m.datos;
  -- Lo desmarcado de la propuesta queda como omitido.
  assert r -> 'omitidos' @> '["ecg", "rx_torax", "rx_lesion", "labs_prequirurgicos", "vpa"]'::jsonb, r;
end $$;

-- ── 5. Después de «se va sin operarse»: se vuelve a pedir ───────────────────────
do $$
declare e uuid; r jsonb;
begin
  e := pg_temp.guardar('c', pg_temp.ingresar('Conservador', '5100000003', '103', true));
  assert (pg_temp.e(e)).requiere_protocolo and pg_temp.abiertos(e, 'ecg') = 1;
  perform app.fn_se_va_sin_operarse(e, 'manejo_conservador');
  assert (pg_temp.e(e)).estado = 'en_evolucion' and pg_temp.abiertos(e, 'ecg') = 0;
  r := app.fn_iniciar_protocolo(e, '{ecg,rx_torax}');
  assert jsonb_array_length(r -> 'creados') = 2 and pg_temp.abiertos(e, 'ecg') = 1, r;
  assert (pg_temp.e(e)).estado = 'recien_ingresado' and not (pg_temp.e(e)).estado_manual, (pg_temp.e(e))::text;
end $$;

-- ── 6. Deshacer ─────────────────────────────────────────────────────────────────
-- Otro residente no lo deshace; quien lo hizo sí, y el paciente vuelve a como estaba.
select pg_temp.como('00000000-0000-0000-0000-0000000510d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000510c2');
do $$ begin
  assert pg_temp.error_de(format($q$select app.fn_deshacer_inicio_protocolo(%L)$q$, pg_temp.k('a_inicio')))
    like '42501:%';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000510d1');
do $$
declare e uuid; r jsonb; ecg uuid; ini uuid;
begin
  -- Todo sin pedir: se cancela todo y vuelve a «en evolución», sin protocolo.
  e := pg_temp.guardar('d', pg_temp.ingresar('Deshecho', '5100000004', '104'));
  ini := (app.fn_iniciar_protocolo(e, '{ecg,rx_torax,vpo}') ->> 'inicio_id')::uuid;
  r := app.fn_deshacer_inicio_protocolo(ini);
  assert (r ->> 'cancelados')::integer = 3 and r -> 'quedan' = '[]'::jsonb, r;
  assert (pg_temp.e(e)).estado = 'en_evolucion' and not (pg_temp.e(e)).requiere_protocolo, (pg_temp.e(e))::text;
  assert pg_temp.abiertos(e, 'ecg') = 0 and pg_temp.abiertos(e, 'vpo') = 0;
  assert (select cierre_decision from public.pendientes where estancia_id = e and tipo = 'ecg') = 'anulado';
  assert (app.fn_deshacer_inicio_protocolo(ini) ->> 'repetido')::boolean;
  -- Se puede volver a iniciar después de deshacer (nace a mano: la regla ya nació y se canceló).
  r := app.fn_iniciar_protocolo(e, '{ecg}');
  assert pg_temp.abiertos(e, 'ecg') = 1 and (pg_temp.e(e)).requiere_protocolo, r;

  -- Algo ya se pidió (hoja en mano): eso se queda y el paciente sigue en protocolo.
  e := pg_temp.guardar('f', pg_temp.ingresar('Pedido', '5100000005', '105'));
  ini := (app.fn_iniciar_protocolo(e, '{ecg,rx_torax}') ->> 'inicio_id')::uuid;
  ecg := pg_temp.abierto(e, 'ecg');
  perform app.fn_pendiente_solicitar(ecg);
  r := app.fn_deshacer_inicio_protocolo(ini);
  assert (r ->> 'cancelados')::integer = 1 and r -> 'quedan' = jsonb_build_array(ecg), r;
  assert pg_temp.abiertos(e, 'ecg') = 1 and pg_temp.abiertos(e, 'rx_torax') = 0 and (pg_temp.e(e)).requiere_protocolo;

  -- Pasados 10 minutos ya no se deshace.
  e := pg_temp.guardar('g', pg_temp.ingresar('Tarde', '5100000006', '106'));
  ini := pg_temp.guardar('g_inicio', (app.fn_iniciar_protocolo(e, '{ecg}') ->> 'inicio_id')::uuid);
end $$;
reset role;
set local session_replication_role = replica;
update public.protocolo_inicios set iniciado_en = now() - interval '11 minutes' where id = pg_temp.k('g_inicio');
set local session_replication_role = origin;
set local role authenticated;
do $$ begin
  assert pg_temp.error_de(format($q$select app.fn_deshacer_inicio_protocolo(%L)$q$, pg_temp.k('g_inicio')))
    like 'P0001:%10 minutos%';
end $$;
-- El jefe sí deshace lo de otro.
select pg_temp.como('00000000-0000-0000-0000-0000000510f1');
do $$
declare e uuid; ini uuid; r jsonb;
begin
  e := pg_temp.k('b');
  ini := (select id from public.protocolo_inicios where estancia_id = e);
  r := app.fn_deshacer_inicio_protocolo(ini);
  assert not (r ->> 'repetido')::boolean and pg_temp.abiertos(e, 'vpo') = 0, r;
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000510d1');

-- ── 7. Material de osteosíntesis: su vale y luego confirmar que llegó ────────────
do $$
declare e uuid := pg_temp.k('a'); m uuid; r jsonb;
begin
  -- Desde «Iniciar protocolo», renglón opcional con el material en texto libre.
  r := app.fn_iniciar_protocolo(e, '{material_osteosintesis}', '  Placa DCP   4.5 de 8 orificios ');
  m := pg_temp.abierto(e, 'material_osteosintesis');
  assert r -> 'pedidos' = '["material_osteosintesis"]'::jsonb
     and (select descripcion from public.pendientes where id = m) = 'Placa DCP 4.5 de 8 orificios', r;
  assert (select material from public.protocolo_inicios where id = (r ->> 'inicio_id')::uuid) = 'Placa DCP 4.5 de 8 orificios';
  -- Primer tiempo: imprimir el vale (con folio) y entregarlo.
  assert (pg_temp.sol(m)).id is null;
  perform app.fn_emitir_formato(e, 'material', '{"material": [{"descripcion": "Placa DCP 4.5 de 8 orificios", "cantidad": 1}]}',
                                m, gen_random_uuid());
  assert (pg_temp.sol(m)).modo = 'impresa' and (pg_temp.sol(m)).folio is not null, (pg_temp.sol(m))::text;
  -- Segundo tiempo: llegó el material.
  r := app.fn_decidir_pendiente(m, 'hecho', 'Ya llegó el material');
  assert r #>> '{pendiente,estado}' = 'resuelto', r;
  -- Agregado a mano (ficha, pase, jefe).
  assert (app.fn_crear_pendiente(e, 'material_osteosintesis', 'Clavo centromedular')).estado = 'abierto';
end $$;

-- ── 8. La vecina no ve ni toca nada ──────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000510f2');
do $$
declare b uuid; r jsonb;
begin
  assert not exists (select from public.protocolo_inicios);
  assert pg_temp.error_de(format($q$select app.fn_protocolo_propuesto(%L)$q$, pg_temp.k('a'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_iniciar_protocolo(%L, '{ecg}')$q$, pg_temp.k('a'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_deshacer_inicio_protocolo(%L)$q$, pg_temp.k('a_inicio')))
    like 'P0002:%';
  -- Su propio inicio, con la misma clave que usó A: la clave es por servicio.
  b := (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente Vecina',
         p_via_ingreso => 'urgencias', p_nss => '5100000009', p_agregado => '1M1960OR',
         p_diagnostico_texto => 'Infección de herida', p_cama => '201', p_comorbilidades => '{}',
         p_sin_alergias_conocidas => true, p_anticoagulante => false, p_requiere_protocolo => false) ->> 'estancia_id')::uuid;
  r := app.fn_iniciar_protocolo(b, '{ecg}', null, '00000000-0000-0000-0000-0000000510aa');
  assert not (r ->> 'repetido')::boolean and jsonb_array_length(r -> 'creados') = 1, r;
  assert (select count(*) from public.protocolo_inicios) = 1;
end $$;

rollback;
