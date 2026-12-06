-- Pruebas de 0598: la valoración preanestésica (VPA) para todo paciente con protocolo.
--   · La regla: VPO si pasa de la edad de valoración o tiene alguna crónica; VPA siempre.
--   · Todos los caminos: ingreso de urgencias, consulta externa y de otro servicio con protocolo;
--     «¿Requiere protocolo?» contestado después; «Iniciar protocolo quirúrgico» al internado. El
--     posquirúrgico y el de manejo médico, sin VPA.
--   · «Listo para programar»: sin la VPA apta no queda listo, ni con su pendiente cancelado; el «No
--     apto» lo detiene (rojo); con la VPA apta sí queda listo.
--   · Datos existentes: el paciente en protocolo sin ninguna VPA recibe su pendiente (idempotente,
--     servicio por servicio; el operado no).
-- Dos unidades: la vecina no ve ni toca nada, y en la suya rige lo mismo.
begin;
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
-- Agregado 1M2001OR: 25 años; 1M1960OR: 66 años.
create or replace function pg_temp.ingresar(nombre text, nss text, cama text, agregado text default '1M2001OR',
  comorb text[] default '{}', protocolo boolean default true, via public.via_ingreso default 'urgencias',
  detalle text default null)
returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => via, p_nss => nss, p_agregado => agregado, p_diagnostico_texto => 'Fractura de prueba',
    p_diagnostico_cie10 => 'S72.0', p_lado => 'derecho', p_cama => cama, p_comorbilidades => comorb,
    p_sin_alergias_conocidas => true, p_anticoagulante => false, p_via_ingreso_detalle => detalle,
    p_requiere_protocolo => protocolo) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.e(id uuid) returns public.estancias
language sql as $$ select * from public.estancias where id = $1 $$;
-- Valoraciones con pendiente abierto (y cualquiera, en cualquier estado).
create or replace function pg_temp.val(estancia uuid) returns text[]
language sql as $$
  select coalesce(array_agg(tipo::text order by tipo::text), '{}') from public.pendientes
   where estancia_id = estancia and tipo in ('vpo', 'vpa') and estado = 'abierto'
$$;
create or replace function pg_temp.claves(estancia uuid) returns text[]
language sql as $$
  select coalesce(array_agg(m ->> 'clave'), '{}')
    from jsonb_array_elements(app.semaforo_prequirurgico(pg_temp.e(estancia)) -> 'motivos') m
$$;
create or replace function pg_temp.renglon(propuesta jsonb, t text) returns jsonb
language sql as $$ select x from jsonb_array_elements(propuesta -> 'renglones') x where x ->> 'tipo' = t $$;
create or replace function pg_temp.abierto(estancia uuid, t text) returns uuid
language sql as $$ select id from public.pendientes where estancia_id = estancia and tipo::text = t and estado = 'abierto' $$;
-- Protocolo completo menos las valoraciones: laboratorios, ECG, radiografía de la lesión y tele.
create or replace function pg_temp.completar(estancia uuid) returns jsonb
language sql as $$
  select app.fn_completar_ingreso(estancia, p_labs_tomados_en => now(), p_hb => 13.5, p_tp_seg => 12,
                                  p_plaquetas => 230000, p_protocolo => array['ecg', 'rx_lesion', 'rx_torax'])
$$;

-- ── Datos: dos unidades ────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000598a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000598a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000598b1', '00000000-0000-0000-0000-0000000598a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000598b2', '00000000-0000-0000-0000-0000000598a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000598b1', '00000000-0000-0000-0000-0000000598a1', 16, '{}'),
  ('00000000-0000-0000-0000-0000000598b2', '00000000-0000-0000-0000-0000000598a2', 10, '{}');
insert into public.camas (unidad_id, servicio_id, identificador, orden)
  select '00000000-0000-0000-0000-0000000598a1'::uuid, '00000000-0000-0000-0000-0000000598b1'::uuid, (100 + n)::text, n
    from generate_series(1, 16) n
  union all
  select '00000000-0000-0000-0000-0000000598a2'::uuid, '00000000-0000-0000-0000-0000000598b2'::uuid, (200 + n)::text, n
    from generate_series(1, 4) n;
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000598f1', false), ('00000000-0000-0000-0000-0000000598f2', false),
  ('00000000-0000-0000-0000-0000000598d1', true), ('00000000-0000-0000-0000-0000000598d2', true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000598e1', '00000000-0000-0000-0000-0000000598a1',
   '00000000-0000-0000-0000-0000000598b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000598f1'),
  ('00000000-0000-0000-0000-0000000598e2', '00000000-0000-0000-0000-0000000598a2',
   '00000000-0000-0000-0000-0000000598b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000598f2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000598c1', '00000000-0000-0000-0000-0000000598a1', '00000000-0000-0000-0000-0000000598b1', 'residente', 'Residente Prueba Uno');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000598c1', '00000000-0000-0000-0000-0000000598a1', '00000000-0000-0000-0000-0000000598b1', null, 'R2');
create temp table tok as select app.crear_enlace('00000000-0000-0000-0000-0000000598b1', 'personal') as a;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000598d1', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;

-- ── 0. La regla y quién la puede llamar ─────────────────────────────────────────
do $$
declare cfg jsonb := '{"edad_valoracion": 45}';
begin
  assert app.valoraciones_del_protocolo(25, '{}', cfg) = '{vpa}';
  assert app.valoraciones_del_protocolo(45, '{}', cfg) = '{vpa}';
  assert app.valoraciones_del_protocolo(46, '{}', cfg) = '{vpo,vpa}';
  assert app.valoraciones_del_protocolo(19, '{asma}', cfg) = '{vpo,vpa}';
  assert app.valoraciones_del_protocolo(50, '{}', '{"edad_valoracion": 55}') = '{vpa}';
  assert app.valoraciones_del_protocolo(null, null, cfg) = '{vpa}';
  assert not has_function_privilege('authenticated', 'app.valoraciones_del_protocolo(numeric, text[], jsonb)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.vpa_faltante_del_protocolo(uuid)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.vpa_faltante_del_protocolo(uuid)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.protocolo_tipos_regla(public.estancias, boolean)', 'EXECUTE');
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000598d1');
select app.declarar_personal('00000000-0000-0000-0000-0000000598c1');

-- ── 1. Todos los caminos ───────────────────────────────────────────────────────
do $$
declare e uuid; p jsonb; r jsonb;
begin
  -- Joven sano en protocolo: nace con la VPA y sin la VPO (antes no nacía ninguna).
  e := pg_temp.guardar('joven', pg_temp.ingresar('Joven', '5980000001', '101'));
  assert pg_temp.val(e) = '{vpa}', pg_temp.val(e)::text;
  assert (select regla_clave from public.pendientes where id = pg_temp.abierto(e, 'vpa')) = 'vpa';
  -- Mayor de 45 sin crónicas: las dos.
  e := pg_temp.guardar('mayor', pg_temp.ingresar('Mayor', '5980000002', '102', '1M1960OR'));
  assert pg_temp.val(e) = '{vpa,vpo}', pg_temp.val(e)::text;
  -- Joven con una crónica: las dos.
  e := pg_temp.guardar('cronico', pg_temp.ingresar('Cronico', '5980000003', '103', comorb => '{hipertension}'));
  assert pg_temp.val(e) = '{vpa,vpo}', pg_temp.val(e)::text;
  -- Consulta externa con protocolo y de otro servicio con protocolo: la VPA también.
  e := pg_temp.ingresar('Consulta', '5980000004', '104', via => 'consulta_externa');
  assert pg_temp.val(e) = '{vpa}', pg_temp.val(e)::text;
  e := pg_temp.ingresar('Otro', '5980000005', null, via => 'otro_servicio', detalle => 'Medicina interna');
  assert pg_temp.val(e) = '{vpa}', pg_temp.val(e)::text;
  -- Ya operado (posquirúrgico): sin protocolo y sin ninguna valoración.
  e := pg_temp.guardar('posqx', pg_temp.ingresar('Operado', '5980000006', '106', via => 'posquirurgico'));
  assert not (pg_temp.e(e)).requiere_protocolo and pg_temp.val(e) = '{}', pg_temp.val(e)::text;
  -- Manejo médico: sin protocolo, sin VPA; al contestar después que sí requiere protocolo, nace.
  e := pg_temp.guardar('medico', pg_temp.ingresar('Medico', '5980000007', '107', protocolo => false));
  assert pg_temp.val(e) = '{}' and (pg_temp.e(e)).estado = 'en_evolucion';
  perform app.fn_requiere_protocolo(e, true);
  assert pg_temp.val(e) = '{vpa}', pg_temp.val(e)::text;
  -- De otro servicio sin saber si se opera: «Sí va a requerir cirugía» lo mete a protocolo con VPA.
  e := pg_temp.ingresar('OtroDespues', '5980000008', null, protocolo => false, via => 'otro_servicio',
                        detalle => 'Cirugía general');
  assert pg_temp.val(e) = '{}';
  perform app.fn_responder_cirugia(e, true);
  assert pg_temp.val(e) = '{vpa}', pg_temp.val(e)::text;
  -- «Iniciar protocolo quirúrgico» al internado joven: la VPA va marcada («falta»); la VPO, no la pide.
  e := pg_temp.guardar('evol', pg_temp.ingresar('Evolucion', '5980000009', '109', protocolo => false));
  p := app.fn_protocolo_propuesto(e);
  assert pg_temp.renglon(p, 'vpa') ->> 'estado' = 'falta' and (pg_temp.renglon(p, 'vpa') ->> 'marcado')::boolean, p;
  assert pg_temp.renglon(p, 'vpo') ->> 'estado' = 'no_la_pide' and not (pg_temp.renglon(p, 'vpo') ->> 'marcado')::boolean, p;
  r := app.fn_iniciar_protocolo(e, array(select x ->> 'tipo' from jsonb_array_elements(p -> 'renglones') x
                                          where (x ->> 'marcado')::boolean));
  assert r -> 'pedidos' ? 'vpa' and not r -> 'pedidos' ? 'vpo', r;
  assert pg_temp.val(e) = '{vpa}' and (pg_temp.e(e)).requiere_protocolo, pg_temp.val(e)::text;
end $$;

-- ── 2. «Listo para programar» exige la VPA apta ──────────────────────────────────
do $$
declare e uuid := pg_temp.k('joven'); r jsonb; v public.valoraciones;
begin
  r := pg_temp.completar(e);
  -- Todo lo demás completo: lo único que falta es la VPA.
  assert r ->> 'estado' = 'recien_ingresado' and pg_temp.claves(e) = '{falta_vpa}', r::text || pg_temp.claves(e)::text;
  assert not (app.protocolo_para_programar(pg_temp.e(e)) ->> 'cumple')::boolean;
  -- No apto: rojo, no queda listo (detiene la programación) y el pendiente sigue abierto.
  v := app.fn_capturar_valoracion(e, 'vpa', 'no_apto', p_nota => 'Vía aérea difícil: valorar en tercer nivel');
  assert (pg_temp.e(e)).estado = 'recien_ingresado' and pg_temp.claves(e) = '{vpa_no_apto}', pg_temp.claves(e)::text;
  assert pg_temp.val(e) = '{vpa}';
  perform app.fn_anular_valoracion(v.id, 'Capturada en el paciente equivocado');
  -- Apta: listo.
  perform app.fn_capturar_valoracion(e, 'vpa', 'apto');
  assert (pg_temp.e(e)).estado = 'listo_para_programar' and pg_temp.val(e) = '{}', (pg_temp.e(e)).estado::text;
  assert (app.protocolo_para_programar(pg_temp.e(e)) ->> 'cumple')::boolean;
end $$;

-- Cancelar el pendiente de la VPA sin capturarla no la da por hecha. 0631: y la regla la reabre
-- (encadenada a la cancelada), para que «Falta VPA» siempre tenga su pendiente que capturar.
do $$
declare e uuid; r jsonb; c uuid;
begin
  e := pg_temp.guardar('cancelada', pg_temp.ingresar('Cancelada', '5980000010', '110'));
  c := pg_temp.abierto(e, 'vpa');
  perform app.fn_cancelar_pendiente(c, 'No la quiso pedir');
  assert pg_temp.val(e) = '{vpa}', pg_temp.val(e)::text;
  assert (select origen = 'cadena' and anterior_id = c and nacio_de = c from public.pendientes
           where id = pg_temp.abierto(e, 'vpa'));
  assert (select estado = 'cancelado' and cierre_nota = 'No la quiso pedir' from public.pendientes where id = c);
  r := pg_temp.completar(e);
  assert r ->> 'estado' = 'recien_ingresado' and pg_temp.claves(e) = '{falta_vpa}', r::text || pg_temp.claves(e)::text;
  -- Con recomendaciones cuenta como hecha.
  perform app.fn_capturar_valoracion(e, 'vpa', 'apto_con_recomendaciones', p_nota => 'Reserva de 2 paquetes');
  assert (pg_temp.e(e)).estado = 'listo_para_programar', (pg_temp.e(e)).estado::text;
end $$;

-- El mayor de 45 sigue necesitando las dos (la VPO no cambia).
do $$
declare e uuid := pg_temp.k('mayor');
begin
  perform pg_temp.completar(e);
  perform app.fn_capturar_valoracion(e, 'vpa', 'apto');
  assert (pg_temp.e(e)).estado = 'recien_ingresado' and pg_temp.claves(e) = '{falta_vpo}', pg_temp.claves(e)::text;
  perform app.fn_capturar_valoracion(e, 'vpo', 'apto');
  assert (pg_temp.e(e)).estado = 'listo_para_programar';
end $$;

-- El posquirúrgico y el de manejo médico: su semáforo no pide VPA (no están en protocolo).
do $$
begin
  assert not ('falta_vpa' = any (pg_temp.claves(pg_temp.k('posqx'))));
end $$;

-- ── 3. Datos existentes ────────────────────────────────────────────────────────
-- Un paciente de antes de 0598 (joven sano, listo sin VPA): se simula quitando su pendiente como
-- dueño, con los disparadores apagados (dentro de esta transacción, que se deshace).
select pg_temp.completar(pg_temp.guardar('viejo', pg_temp.ingresar('Viejo', '5980000011', '111')));
reset role;
do $$
declare e uuid := pg_temp.k('viejo');
begin
  set local session_replication_role = replica;
  delete from public.valoracion_pelotas where madre_id in (select id from public.pendientes where estancia_id = e and tipo = 'vpa');
  delete from public.pendientes where estancia_id = e and tipo = 'vpa';
  update public.estancias set estado = 'listo_para_programar' where id = e;
  set local session_replication_role = origin;
  assert pg_temp.val(e) = '{}' and (pg_temp.e(e)).estado = 'listo_para_programar';
  -- Servicio por servicio: el de la vecina no tiene a quién.
  assert app.vpa_faltante_del_protocolo('00000000-0000-0000-0000-0000000598b2') = 0;
  assert app.vpa_faltante_del_protocolo('00000000-0000-0000-0000-0000000598b1') = 1;
  assert pg_temp.val(e) = '{vpa}' and (pg_temp.e(e)).estado = 'recien_ingresado', (pg_temp.e(e)).estado::text;
  -- 0631: la misma regla que la reabre al vuelo (app.protocolo_vpa_abierta).
  assert (select datos ->> 'reabre' = 'vpa_del_protocolo' and origen = 'regla'
            from public.pendientes where id = pg_temp.abierto(e, 'vpa'));
  -- Idempotente: a nadie más (los demás ya la tienen, capturada o pedida; el posquirúrgico no).
  assert app.vpa_faltante_del_protocolo('00000000-0000-0000-0000-0000000598b1') = 0;
  assert pg_temp.val(pg_temp.k('posqx')) = '{}';
end $$;

-- ── 4. La vecina no ve ni toca nada; en la suya rige lo mismo ────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000598f2');
do $$
declare b uuid;
begin
  assert not exists (select from public.pendientes where estancia_id = pg_temp.k('joven'));
  assert not exists (select from public.valoraciones where estancia_id = pg_temp.k('joven'));
  assert pg_temp.error_de(format($q$select app.fn_capturar_valoracion(%L, 'vpa', 'apto')$q$, pg_temp.k('viejo')))
    like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_protocolo_propuesto(%L)$q$, pg_temp.k('evol'))) like 'P0002:%';
  b := (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente Vecina',
         p_via_ingreso => 'urgencias', p_nss => '5980000099', p_agregado => '1F2003OR',
         p_diagnostico_texto => 'Fractura de prueba', p_cama => '201', p_comorbilidades => '{}',
         p_sin_alergias_conocidas => true, p_anticoagulante => false, p_requiere_protocolo => true) ->> 'estancia_id')::uuid;
  assert pg_temp.val(b) = '{vpa}', pg_temp.val(b)::text;
  assert (select count(*) from public.pendientes where tipo = 'vpa') = 1;
end $$;
-- La de A no cambió por nada de B.
reset role;
do $$
begin
  assert (pg_temp.e(pg_temp.k('joven'))).estado = 'listo_para_programar';
  assert (select count(*) from public.pendientes p join public.estancias e on e.id = p.estancia_id
           where p.tipo = 'vpa' and e.servicio_id = '00000000-0000-0000-0000-0000000598b2') = 1;
end $$;

rollback;
